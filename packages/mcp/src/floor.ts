// The server's working parts: one adapter per chain (made on first use), quotes in whole units, and the
// trade path (quote -> safety checks -> build -> preview, unsigned transaction, or sign and send).

import { CLAIM_BITS } from "@floorlaunchpad/sdk/generated";
import { minOutAt } from "@floorlaunchpad/sdk/v2/press";
import type { EvmTx, SolanaTx } from "@floorlaunchpad/sdk/client";
import { chainInfo, chainInfos } from "./config.ts";
import type { ChainInfo, ServerConfig } from "./config.ts";
import { EvmChainAdapter, NATIVE, TOKEN_DECIMALS, TOKEN_SCALE, isEvmAddress } from "./evm.ts";
import { PartnerApi } from "./partner.ts";
import { SolanaChain, isSolanaAddress } from "./solana.ts";
import { formatUnits, parseUnits, priceFromX64 } from "./units.ts";

export type Side = "buy" | "sell";

/** The Partner API names Solana "sol"; every other network id is the chain's own name. */
export const partnerChainId = (chain: string): string => (chain === "solana" ? "sol" : chain);

/** A deadline 10 minutes out, for EVM trades. */
const deadline = (): bigint => BigInt(Math.floor(Date.now() / 1000) + 600);

export interface Quoted {
  chain: string;
  side: Side;
  launch: string;
  token: string;
  quote: string;
  quoteSymbol: string;
  quoteDecimals: number;
  tokenDecimals: number;
  /** Base units. */
  amountIn: bigint;
  amountOut: bigint;
  minOut: bigint;
  slippageBps: number;
  refund: bigint;
  graduates: boolean;
  fees: Record<string, string> | null;
  priceImpactBps: number | null;
  priceAfterQuote: string | null;
  warnings: string[];
  /** What the builder needs: the EVM launch id or the Solana mint. */
  key: bigint | string;
}

export class Floor {
  readonly cfg: ServerConfig;
  readonly infos: ChainInfo[];
  readonly api: PartnerApi;
  private readonly evm = new Map<string, EvmChainAdapter>();
  private sol: SolanaChain | null = null;

  constructor(cfg: ServerConfig, env: NodeJS.ProcessEnv) {
    this.cfg = cfg;
    this.infos = chainInfos(env, cfg);
    this.api = new PartnerApi(cfg.apiBase, cfg.apiKey);
  }

  family(chain: string): "solana" | "evm" {
    const f = chainInfo(this.infos, chain).row.family;
    if (f !== "solana" && f !== "evm") throw new Error(`chain ${chain}: family ${f} is not supported`);
    return f;
  }

  solana(): SolanaChain {
    if (!this.sol) this.sol = new SolanaChain(chainInfo(this.infos, "solana").rpc!, this.cfg.solanaSecretKey, this.cfg.solanaPriorityMicroLamports);
    return this.sol;
  }

  evmChain(chain: string): EvmChainAdapter {
    let a = this.evm.get(chain);
    if (!a) {
      const info = chainInfo(this.infos, chain);
      if (info.row.family !== "evm" || !info.floorAmm) throw new Error(`${chain} is not an EVM chain with FloorAmm`);
      a = new EvmChainAdapter(info.row, info.rpc!, info.floorAmm, this.cfg.evmPrivateKey);
      this.evm.set(chain, a);
    }
    return a;
  }

  /** The configured wallet for a chain, or null. */
  walletOf(chain: string): string | null {
    return this.family(chain) === "solana" ? this.solana().wallet : this.evmChain(chain).address;
  }

  quoteSymbolOf(chain: string, address: string): string | null {
    const row = chainInfo(this.infos, chain).row;
    if (row.family === "evm" && address.toLowerCase() === NATIVE) return row.native;
    return row.quotes.find((q) => q.address.toLowerCase() === address.toLowerCase())?.symbol ?? null;
  }

  async launchSummary(chain: string, launch: string): Promise<Record<string, unknown>> {
    if (this.family(chain) === "solana") {
      const s = await this.solana().launchSummary(launch);
      return { ...s, quoteSymbol: this.quoteSymbolOf(chain, s.quote as string) };
    }
    return this.evmChain(chain).launchSummary(launch);
  }

  slippage(bps: number | undefined): number {
    const s = bps ?? 100;
    if (!Number.isInteger(s) || s < 0) throw new Error("slippageBps: a whole number of basis points");
    if (s > this.cfg.maxSlippageBps) throw new Error(`slippageBps ${s} is over this server's limit of ${this.cfg.maxSlippageBps} (FLOOR_MAX_SLIPPAGE_BPS)`);
    return s;
  }

  /**
   * Quote a trade. `amount` is in whole units: the quote coin for a buy, the launch token for a sell; a sell
   * also takes a percentage of the wallet's balance ("50%", "100%").
   */
  async quote(p: { chain: string; launch: string; side: Side; amount: string; slippageBps?: number; wallet?: string }): Promise<Quoted> {
    const slippageBps = this.slippage(p.slippageBps);
    const wallet = p.wallet ?? this.walletOf(p.chain) ?? undefined;
    const warnings: string[] = [];

    if (this.family(p.chain) === "solana") {
      const sol = this.solana();
      const { mint, address, launch: l } = await sol.resolveLaunch(p.launch);
      const quoteSymbol = this.quoteSymbolOf(p.chain, l.quoteMint) ?? l.quoteMint;
      const amountIn = await this.amountOf(p, l.decimals, l.quoteDecimals, wallet, () => sol.tokenBalance(wallet!, mint));
      const q = p.side === "buy"
        ? await sol.client.quoteBuy({ launch: mint, amountIn, slippageBps, ...(wallet ? { wallet } : {}) })
        : await sol.client.quoteSell({ launch: mint, tokensIn: amountIn, slippageBps });
      if (q.refund > 0n) warnings.push(p.side === "buy" ? `only part of the buy fills: ${formatUnits(q.refund, l.quoteDecimals)} ${quoteSymbol} would be refunded` : `only part of the sell fills: ${formatUnits(q.refund, l.decimals)} tokens would be returned`);
      if (q.graduates) warnings.push("this buy graduates the launch");
      return {
        chain: p.chain, side: p.side, launch: address, token: mint, quote: l.quoteMint, quoteSymbol, quoteDecimals: l.quoteDecimals, tokenDecimals: l.decimals,
        amountIn: q.amountIn, amountOut: q.amountOut, minOut: q.minOut, slippageBps, refund: q.refund, graduates: q.graduates,
        fees: Object.fromEntries(Object.entries(q.fees).map(([k, v]) => [k, formatUnits(v, l.quoteDecimals)])), priceImpactBps: q.priceImpactBps, priceAfterQuote: null, warnings, key: mint,
      };
    }

    const evm = this.evmChain(p.chain);
    const ref = await evm.resolveLaunch(p.launch);
    const qm = await evm.tokenMeta(ref.quote);
    const to = wallet ?? "0x000000000000000000000000000000000000dEaD";
    let amountIn = await this.amountOf(p, TOKEN_DECIMALS, qm.decimals, wallet, () => evm.balance(wallet!, ref.token));
    let amountOut: bigint;
    let refund = 0n;
    let graduates = false;
    let priceAfterQuote: string | null = null;
    if (p.side === "buy") {
      const r = await evm.quoteBuy(ref.launchId, amountIn, to);
      amountOut = r.tokensOut;
      refund = r.refund;
      graduates = r.graduatedNow;
      priceAfterQuote = priceFromX64(r.priceAfterX64, qm.decimals, TOKEN_DECIMALS);
      if (r.budgetHit) warnings.push("the buy hits the program's step budget: split it into smaller buys");
      // A refund of a few base units is rounding dust; flag anything larger.
      if (refund * 10_000n > amountIn) warnings.push(`only part of the buy fills: ${formatUnits(refund, qm.decimals)} ${qm.symbol} would be refunded`);
      if (graduates) warnings.push("this buy graduates the launch");
    } else {
      const whole = amountIn - (amountIn % TOKEN_SCALE);
      if (whole !== amountIn) warnings.push(`sell rounded down to ${formatUnits(whole, TOKEN_DECIMALS)} tokens (a sell is in millionths of a token)`);
      amountIn = whole;
      if (amountIn === 0n) throw new Error("the sell amount is below one millionth of a token");
      amountOut = await evm.quoteSell(ref.launchId, amountIn, to);
    }
    if (amountOut <= 0n) throw new Error("this trade fills nothing at the current state");
    return {
      chain: p.chain, side: p.side, launch: ref.launchId.toString(), token: ref.token, quote: ref.quote, quoteSymbol: qm.symbol, quoteDecimals: qm.decimals, tokenDecimals: TOKEN_DECIMALS,
      amountIn, amountOut, minOut: minOutAt(amountOut, slippageBps), slippageBps, refund, graduates, fees: null, priceImpactBps: null, priceAfterQuote, warnings, key: ref.launchId,
    };
  }

  private async amountOf(p: { side: Side; amount: string }, tokenDecimals: number, quoteDecimals: number, wallet: string | undefined, balance: () => Promise<bigint>): Promise<bigint> {
    const pct = /^(\d+(?:\.\d+)?)%$/.exec(p.amount.trim());
    if (pct) {
      if (p.side !== "sell") throw new Error("a percentage amount is for sells (of the wallet's token balance)");
      if (!wallet) throw new Error("a percentage sell needs a wallet: configure a key or pass wallet");
      const bps = BigInt(Math.round(Number(pct[1]) * 100));
      if (bps <= 0n || bps > 10_000n) throw new Error("percentage: more than 0% and at most 100%");
      const v = ((await balance()) * bps) / 10_000n;
      if (v === 0n) throw new Error("the wallet holds none of this token");
      return v;
    }
    const v = parseUnits(p.amount, p.side === "buy" ? quoteDecimals : tokenDecimals);
    if (v <= 0n) throw new Error("amount must be more than 0");
    return v;
  }

  view(q: Quoted): Record<string, unknown> {
    const inDec = q.side === "buy" ? q.quoteDecimals : q.tokenDecimals;
    const outDec = q.side === "buy" ? q.tokenDecimals : q.quoteDecimals;
    const inSym = q.side === "buy" ? q.quoteSymbol : "tokens";
    const outSym = q.side === "buy" ? "tokens" : q.quoteSymbol;
    return {
      chain: q.chain, side: q.side, launch: q.launch, token: q.token, quote: q.quote,
      amountIn: `${formatUnits(q.amountIn, inDec)} ${inSym}`, expectedOut: `${formatUnits(q.amountOut, outDec)} ${outSym}`, minOut: `${formatUnits(q.minOut, outDec)} ${outSym}`,
      averagePriceQuote: q.side === "buy" ? ratio(q.amountIn - q.refund, q.quoteDecimals, q.amountOut, q.tokenDecimals) : ratio(q.amountOut, q.quoteDecimals, q.amountIn, q.tokenDecimals),
      slippageBps: q.slippageBps, priceImpactBps: q.priceImpactBps, priceAfterQuote: q.priceAfterQuote, fees: q.fees, graduates: q.graduates, warnings: q.warnings,
      raw: { amountIn: q.amountIn.toString(), amountOut: q.amountOut.toString(), minOut: q.minOut.toString(), refund: q.refund.toString() },
    };
  }

  /** Refuse a buy over the configured per-trade cap for its quote coin. */
  checkCap(q: Quoted): void {
    if (q.side !== "buy" || Object.keys(this.cfg.maxBuy).length === 0) return;
    const cap = this.cfg.maxBuy[q.quoteSymbol.toUpperCase()];
    if (cap === undefined) throw new Error(`no FLOOR_MAX_BUY cap for ${q.quoteSymbol}: buys in it are refused (caps: ${Object.entries(this.cfg.maxBuy).map(([k, v]) => `${k}=${v}`).join(", ")})`);
    if (q.amountIn > parseUnits(cap, q.quoteDecimals)) throw new Error(`buy of ${formatUnits(q.amountIn, q.quoteDecimals)} ${q.quoteSymbol} is over the per-trade cap of ${cap} (FLOOR_MAX_BUY)`);
  }

  async build(q: Quoted, trader: string, recipient?: string): Promise<EvmTx | SolanaTx> {
    if (this.family(q.chain) === "solana") {
      const c = this.solana().client;
      const base = { launch: q.key as string, trader, minOut: q.minOut, ...(recipient ? { recipient } : {}) };
      return q.side === "buy" ? c.buildBuy({ ...base, amountIn: q.amountIn }) : c.buildSell({ ...base, tokensIn: q.amountIn });
    }
    const c = this.evmChain(q.chain).client;
    const base = { launch: q.key as bigint, trader, minOut: q.minOut, deadline: deadline(), ...(recipient ? { recipient } : {}) };
    return q.side === "buy" ? c.buildBuy({ ...base, amountIn: q.amountIn }) : c.buildSell({ ...base, tokensIn: q.amountIn });
  }

  /** An unsigned transaction a wallet can sign: EVM calls in order, or a Solana v0 transaction in base64. */
  async unsigned(chain: string, tx: EvmTx | SolanaTx, payer: string): Promise<Record<string, unknown>> {
    if (tx.family === "evm") {
      return { family: "evm", chainId: tx.chainId, from: payer, calls: tx.calls.map((c) => ({ to: c.to, data: c.data, value: c.value.toString() })), note: "send each call in order from the trader's wallet; an approve comes before its trade" };
    }
    const sol = this.solana();
    const { message, blockhash, lastValidBlockHeight } = await sol.compile(tx, payer);
    return { family: "solana", payer, transactionBase64: sol.serialize(message, null), blockhash, lastValidBlockHeight, note: `one signature (the payer's) in slot 0; the blockhash expires within ~1 minute (${chain})` };
  }

  async send(chain: string, tx: EvmTx | SolanaTx): Promise<unknown> {
    if (tx.family === "evm") return this.evmChain(chain).signAndSend(tx);
    return this.solana().signAndSend(tx);
  }

  claimBits(chain: string, types: readonly string[]): number {
    const fam = this.family(chain);
    const table = CLAIM_BITS[fam] as Record<string, number | null>;
    let bits = 0;
    for (const t of types) {
      const b = table[t];
      if (typeof b !== "number") throw new Error(`claim type ${t} is not one of ${Object.entries(table).filter(([, v]) => typeof v === "number").map(([k]) => k).join(", ")} on ${fam}`);
      bits |= b;
    }
    return bits;
  }

  async buildClaim(p: { chain: string; wallet: string; quote: string; launches: string[]; types: string[] }): Promise<EvmTx | SolanaTx> {
    const types = this.claimBits(p.chain, p.types);
    if (this.family(p.chain) === "solana") {
      if (!isSolanaAddress(p.quote)) throw new Error(`quote ${p.quote}: a Solana mint`);
      const mints = await Promise.all(p.launches.map(async (l) => (await this.solana().resolveLaunch(l)).mint));
      return this.solana().client.claim({ wallet: p.wallet, types, quote: p.quote, launches: mints });
    }
    const evm = this.evmChain(p.chain);
    const quote = p.quote.toLowerCase() === "native" ? NATIVE : p.quote;
    if (!isEvmAddress(quote)) throw new Error(`quote ${p.quote}: a 0x address, or "native"`);
    const ids = await Promise.all(p.launches.map(async (l) => (await evm.resolveLaunch(l)).launchId));
    return evm.client.claim({ wallet: p.wallet, types, quote, launches: ids });
  }
}

function ratio(quote: bigint, qd: number, tokens: bigint, td: number): string | null {
  if (tokens === 0n) return null;
  // whole quote per whole token, 18 digits
  const v = (quote * 10n ** BigInt(td) * 10n ** 18n) / (tokens * 10n ** BigInt(qd));
  const s = formatUnits(v, 18);
  const [w, f = ""] = s.split(".");
  const keep = w !== "0" ? Math.max(2, 10 - w.length) : (f.match(/^0*/)?.[0].length ?? 0) + 6;
  const frac = f.slice(0, keep).replace(/0+$/, "");
  return frac ? `${w}.${frac}` : w;
}
