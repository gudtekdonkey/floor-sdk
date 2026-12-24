// The server's working parts: one adapter per chain (made on first use), quotes in whole units, and the
// trade path (quote -> safety checks -> build -> preview, unsigned transaction, or sign and send).

import { CLAIM_BITS } from "@floorlaunchpad/sdk/generated";
import { FLOOR_AMM_PROGRAM_ID } from "@floorlaunchpad/sdk/solana/floor/program";
import { isEvmDead, isSolanaDeadOwner } from "@floorlaunchpad/sdk/v2/dead";
import { minOutAt } from "@floorlaunchpad/sdk/v2/press";
import type { LaunchV2Account } from "@floorlaunchpad/sdk/v2/types";
import type { EvmTx, SolanaTx } from "@floorlaunchpad/sdk/client";
import { DEFAULT_RPCS, chainInfo, chainInfos, isEvmAddress, isLocal, isSolanaAddress } from "./config.ts";
import type { ChainInfo, ServerConfig } from "./config.ts";
import { EvmChainAdapter, NATIVE, TOKEN_DECIMALS, TOKEN_SCALE, evmError } from "./evm.ts";
import { PartnerApi } from "./partner.ts";
import { SolanaChain } from "./solana.ts";
import { TOO_SLOW, Trades, inTime } from "./trades.ts";
import { formatUnits, parseUnits, priceFromX64 } from "./units.ts";

export type Side = "buy" | "sell";

/** An EVM trade reverts when it lands later than this, so one that was lost sight of ends by itself. */
const DEADLINE_S = 300;
/** Above this, a quote warns about its price impact. */
const IMPACT_WARN_BPS = 300;

/** When a tool call must stop sending, and when it must answer (ms). MCP clients give a call up after 60 s. */
export interface Budget {
  sendBy: number;
  answerBy: number;
}

export interface TxStatus {
  status: string;
  /** The chain is done with it: it landed, failed, or can no longer land. */
  settled: boolean;
  [detail: string]: unknown;
}

export interface Quoted {
  chain: string;
  side: Side;
  launch: string;
  token: string;
  /** The token's name and symbol, written by its creator. */
  text: { name: string | null; symbol: string | null };
  quote: string;
  quoteSymbol: string;
  quoteDecimals: number;
  tokenDecimals: number;
  /** Base units. */
  amountIn: bigint;
  amountOut: bigint;
  minOut: bigint;
  slippageBps: number;
  /** What the trade does not take, in base units of what is paid; null = not known. */
  refund: bigint | null;
  endsBonding: boolean;
  fees: Record<string, string> | null;
  priceImpactBps: number | null;
  priceAfterQuote: string | null;
  warnings: string[];
  /** What the builder needs: the EVM launch id or the Solana mint. */
  key: bigint | string;
}

export interface TradeArgs {
  chain: string;
  launch: string;
  amount: string;
  slippageBps?: number;
  minOut?: string;
  confirm?: boolean;
  previewId?: string;
  wallet?: string;
  recipient?: string;
}

export interface ClaimArgs {
  chain: string;
  launches: string[];
  quote?: string;
  types?: string[];
  confirm?: boolean;
  previewId?: string;
  wallet?: string;
}

/** What the user saw in a preview: a confirm sends this and nothing else. */
interface PreviewedTrade {
  given: TradeArgs;
  q: Quoted;
  trader: string;
  recipient: string;
}
interface PreviewedClaim {
  given: ClaimArgs;
  owed: Owed;
  types: string[];
}

export class Floor {
  readonly cfg: ServerConfig;
  readonly infos: ChainInfo[];
  readonly api: PartnerApi;
  /** How long a call may take, in ms; nothing is sent in the last 40% of it. */
  waitMs = 40_000;
  private readonly trades = new Trades();
  private readonly evm = new Map<string, EvmChainAdapter>();
  private readonly secrets: string[];
  private sol: SolanaChain | null = null;

  constructor(cfg: ServerConfig, env: NodeJS.ProcessEnv) {
    this.cfg = cfg;
    this.infos = chainInfos(env, cfg);
    this.api = new PartnerApi(cfg.apiBase, cfg.apiKey);
    this.secrets = [cfg.apiKey, cfg.evmPrivateKey, env.FLOOR_SOLANA_PRIVATE_KEY?.trim(), ...this.infos.flatMap((c) => urlSecrets(c))]
      .filter((x): x is string => !!x && x.length >= 6).sort((x, y) => y.length - x.length);
  }

  /** Text without this server's keys and its own RPCs' addresses (they often hold a key). */
  redact(text: string): string {
    return this.secrets.reduce((t, x) => t.replaceAll(x, "[hidden]"), text);
  }

  budget(): Budget {
    const now = Date.now();
    return { sendBy: now + this.waitMs * 0.6, answerBy: now + this.waitMs };
  }

  family(chain: string): "solana" | "evm" {
    return chainInfo(this.infos, chain).row.family === "solana" ? "solana" : "evm";
  }

  solana(): SolanaChain {
    this.sol ??= new SolanaChain(chainInfo(this.infos, "solana").rpc, this.cfg.solanaSecretKey, this.cfg.solanaPriorityMicroLamports);
    return this.sol;
  }

  evmChain(chain: string): EvmChainAdapter {
    const info = chainInfo(this.infos, chain);
    let a = this.evm.get(info.row.name);
    if (!a) {
      if (info.row.family !== "evm" || !info.floorAmm) throw new Error(`${chain} is not an EVM chain with FloorAmm`);
      a = new EvmChainAdapter(info.row, info.rpc, info.floorAmm, this.cfg.evmPrivateKey, parseUnits(this.cfg.maxNetworkFee[info.row.native] ?? "0", 18));
      this.evm.set(info.row.name, a);
    }
    return a;
  }

  /** A chain's name ("ethereum"), from its name or its Partner API id ("eth"). Throws for a chain not enabled. */
  name(chain: string): string {
    return chainInfo(this.infos, chain).row.name;
  }

  /** The launch token's address (Solana: the mint) from anything a launch is given as. */
  async tokenOf(chain: string, launch: string): Promise<string> {
    if (this.family(chain) === "solana") return (await this.solana().resolveLaunch(launch)).mint;
    if (isEvmAddress(launch)) return launch;
    return (await this.evmChain(chain).resolveLaunch(launch)).token;
  }

  /** The configured wallet for a chain, or null. */
  walletOf(chain: string): string | null {
    return this.family(chain) === "solana" ? this.solana().wallet : this.evmChain(chain).address;
  }

  /** A Solana launch's quote coin from FLOOR's own list. A coin off the list goes by its mint. */
  private solanaQuote(l: LaunchV2Account): { symbol: string; decimals: number; listed: boolean } {
    const q = chainInfo(this.infos, "solana").row.quotes.find((x) => x.address === l.quoteMint);
    if (q && q.decimals !== l.quoteDecimals) throw new Error(`the RPC says ${q.symbol} has ${l.quoteDecimals} decimals, it has ${q.decimals}: do not trust this RPC (FLOOR_RPC_SOLANA)`);
    return { symbol: q?.symbol ?? l.quoteMint, decimals: l.quoteDecimals, listed: q !== undefined };
  }

  async launchSummary(chain: string, launch: string): Promise<Record<string, unknown>> {
    return this.family(chain) === "solana" ? this.withSymbol(await this.solana().launchSummary(launch)) : this.evmChain(chain).launchSummary(launch);
  }

  /** The newest launches of a chain, read from the chain. */
  async listLaunches(chain: string, limit: number): Promise<Record<string, unknown>> {
    if (this.family(chain) === "solana") {
      const r = await this.solana().listLaunches(limit);
      return {
        chain: "solana", launchCount: r.total,
        ...(r.unreadable ? { unreadable: r.unreadable, note: `${r.unreadable} launches run on a newer FLOOR program than this server knows and are not listed: update @floorlaunchpad/mcp` } : {}),
        newestFirst: r.launches.map((l) => this.withSymbol(l)),
      };
    }
    const evm = this.evmChain(chain);
    const count = await evm.launchCount();
    const ids: string[] = [];
    for (let id = count; id >= 1n && ids.length < limit; id--) ids.push(id.toString());
    const newestFirst = await Promise.all(ids.map((launchId) => evm.launchSummary(launchId).catch((e: Error) => ({ launchId, error: e.message }))));
    return { chain: evm.row.name, launchCount: count.toString(), newestFirst };
  }

  private withSymbol(l: Record<string, unknown>): Record<string, unknown> {
    return { ...l, quoteSymbol: chainInfo(this.infos, "solana").row.quotes.find((q) => q.address === l.quote)?.symbol ?? null };
  }

  /** A wallet's native balance and, given a launch, its launch tokens and quote coin. */
  async balances(chain: string, wallet: string, launch?: string): Promise<Record<string, unknown>> {
    if (this.family(chain) === "solana") {
      const sol = this.solana();
      const [lamports, wrapped] = await Promise.all([sol.nativeBalance(wallet), sol.wrappedSol(wallet)]);
      const out: Record<string, unknown> = { chain: "solana", wallet, SOL: formatUnits(lamports, 9), wrappedSOL: formatUnits(wrapped, 9) };
      if (launch !== undefined) {
        const { mint, launch: l } = await sol.resolveLaunch(launch);
        const [t, q] = await Promise.all([sol.tokenBalance(wallet, mint), sol.tokenBalance(wallet, l.quoteMint)]);
        out.token = { mint, balance: formatUnits(t, l.decimals) };
        out.quote = { mint: l.quoteMint, symbol: this.solanaQuote(l).symbol, balance: formatUnits(q, l.quoteDecimals) };
      }
      return out;
    }
    const evm = this.evmChain(chain);
    const out: Record<string, unknown> = { chain: evm.row.name, wallet, [evm.row.native]: formatUnits(await evm.balance(wallet, NATIVE), 18) };
    if (launch !== undefined) {
      const ref = await evm.resolveLaunch(launch);
      const [qm, t, q] = await Promise.all([evm.quoteCoin(ref.quote), evm.balance(wallet, ref.token), evm.balance(wallet, ref.quote)]);
      out.token = { address: ref.token, balance: formatUnits(t, TOKEN_DECIMALS) };
      out.quote = { address: ref.quote, symbol: qm.symbol, balance: formatUnits(q, qm.decimals) };
    }
    return out;
  }

  async txStatus(chain: string, id: string): Promise<TxStatus> {
    const c = this.family(chain) === "solana" ? this.solana() : this.evmChain(chain);
    if (!c.isTxId(id)) throw new Error(this.family(chain) === "solana" ? "id: a Solana signature (64 bytes in base58)" : "id: a transaction hash (0x and 64 hex digits)");
    try {
      return await c.txStatus(id);
    } catch (e) {
      throw new Error(`could not read the chain, so the status is unknown (${(e as Error).message}): do not send the transaction again, ask again later`);
    }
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
    p = { ...p, chain: this.name(p.chain) };
    const slippageBps = this.slippage(p.slippageBps);
    const wallet = p.wallet ?? this.walletOf(p.chain) ?? undefined;
    const warnings: string[] = [];

    if (this.family(p.chain) === "solana") {
      const sol = this.solana();
      const { mint, address, launch: l } = await sol.resolveLaunch(p.launch);
      const qm = this.solanaQuote(l);
      const amountIn = await this.amountOf(p, l.decimals, l.quoteDecimals, wallet, () => sol.tokenBalance(wallet!, mint));
      const [text, q] = await Promise.all([
        sol.tokenText(mint),
        p.side === "buy"
          ? sol.client.quoteBuy({ launch: mint, amountIn, slippageBps, ...(wallet ? { wallet } : {}) })
          : sol.client.quoteSell({ launch: mint, tokensIn: amountIn, slippageBps }),
      ]);
      return this.warned({
        chain: p.chain, side: p.side, launch: address, token: mint, text, quote: l.quoteMint, quoteSymbol: qm.symbol, quoteDecimals: l.quoteDecimals, tokenDecimals: l.decimals,
        amountIn: q.amountIn, amountOut: q.amountOut, minOut: q.minOut, slippageBps, refund: q.refund, endsBonding: q.graduates,
        fees: feeView(q.fees, l.quoteDecimals), priceImpactBps: q.priceImpactBps, priceAfterQuote: null, warnings, key: mint,
      }, qm.listed);
    }

    const evm = this.evmChain(p.chain);
    const ref = await evm.resolveLaunch(p.launch);
    const [qm, text] = await Promise.all([evm.quoteCoin(ref.quote), evm.tokenText(ref.token)]);
    const to = wallet ?? "0x000000000000000000000000000000000000dEaD";
    let amountIn = await this.amountOf(p, TOKEN_DECIMALS, qm.decimals, wallet, () => evm.balance(wallet!, ref.token));
    let amountOut: bigint;
    let refund: bigint | null = null;
    let endsBonding = false;
    let priceAfterQuote: string | null = null;
    if (p.side === "buy") {
      const r = await evm.quoteBuy(ref.launchId, amountIn, to);
      amountOut = r.tokensOut;
      refund = r.refund;
      endsBonding = r.graduatedNow;
      priceAfterQuote = priceFromX64(r.priceAfterX64, qm.decimals, TOKEN_DECIMALS);
      if (r.budgetHit) warnings.push("the buy hits the program's step budget: split it into smaller buys");
    } else {
      const whole = amountIn - (amountIn % TOKEN_SCALE);
      if (whole !== amountIn) warnings.push(`sell rounded down to ${formatUnits(whole, TOKEN_DECIMALS)} tokens (a sell is in millionths of a token)`);
      amountIn = whole;
      if (amountIn === 0n) throw new Error("the sell amount is below one millionth of a token");
      amountOut = await evm.quoteSell(ref.launchId, amountIn, to);
    }
    if (amountOut <= 0n) throw new Error("this trade fills nothing at the current state");
    // Fee legs, price impact and the unfilled part of a sell come from the SDK's math on the launch's preset row;
    // they are shown only when that math agrees with the chain's own quote to the base unit.
    const sdk = await evm.sdkQuote(p.side, ref.launchId, amountIn);
    const agrees = sdk !== null && sdk.amountOut === amountOut;
    if (agrees) refund ??= sdk.refund;
    else warnings.push(`the fees and the price impact of this trade are not known${refund === null ? ", nor whether the whole sell fills" : ""} (the amounts above are the chain's own quote)`);
    return this.warned({
      chain: p.chain, side: p.side, launch: ref.launchId.toString(), token: ref.token, text, quote: ref.quote, quoteSymbol: qm.symbol, quoteDecimals: qm.decimals, tokenDecimals: TOKEN_DECIMALS,
      amountIn, amountOut, minOut: minOutAt(amountOut, slippageBps), slippageBps, refund, endsBonding,
      fees: agrees ? feeView(sdk.fees, qm.decimals) : null, priceImpactBps: agrees ? sdk.priceImpactBps : null, priceAfterQuote, warnings, key: ref.launchId,
    }, qm.listed);
  }

  /** The warnings every quote shares. */
  private warned(q: Quoted, listed: boolean): Quoted {
    // A refund of a few base units is rounding dust; flag anything larger.
    if (q.refund !== null && q.refund * 10_000n > q.amountIn) {
      q.warnings.push(q.side === "buy" ? `only part of the buy fills: ${formatUnits(q.refund, q.quoteDecimals)} ${q.quoteSymbol} is not spent` : `only part of the sell fills: ${formatUnits(q.refund, q.tokenDecimals)} tokens are not sold`);
    }
    if (q.priceImpactBps !== null && q.priceImpactBps > IMPACT_WARN_BPS) q.warnings.push(`this trade moves the price against itself by ${q.priceImpactBps / 100}%: a smaller one fills nearer to the price now`);
    if (q.endsBonding) q.warnings.push("this buy ends Bonding: the launch moves to the Accumulation Phase");
    if (!listed) q.warnings.push(`the quote coin ${q.quote} is not on FLOOR's list of quote coins: check what it is and what it is worth`);
    return q;
  }

  private async amountOf(p: { side: Side; amount: string }, tokenDecimals: number, quoteDecimals: number, wallet: string | undefined, balance: () => Promise<bigint>): Promise<bigint> {
    const pct = /^(\d+)(?:\.(\d+))?%$/.exec(p.amount.trim());
    if (pct) {
      if (p.side !== "sell") throw new Error("a percentage amount is for sells (of the wallet's token balance)");
      if (!wallet) throw new Error("a percentage sell needs a wallet: configure a key or pass wallet");
      // The digits as they are, so the part never comes out above what was asked.
      const part = BigInt(pct[1] + (pct[2] ?? ""));
      const whole = 100n * 10n ** BigInt((pct[2] ?? "").length);
      if (part <= 0n || part > whole) throw new Error("percentage: more than 0% and at most 100%");
      const v = ((await balance()) * part) / whole;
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
    const taken = q.amountIn - (q.refund ?? 0n); // what the trade takes
    return {
      chain: q.chain, side: q.side, launch: q.launch, token: q.token, untrustedCreatorText: q.text, quote: q.quote, quoteSymbol: q.quoteSymbol,
      amountIn: `${formatUnits(q.amountIn, inDec)} ${inSym}`, expectedOut: `${formatUnits(q.amountOut, outDec)} ${outSym}`, minOut: `${formatUnits(q.minOut, outDec)} ${outSym}`,
      averagePriceQuote: q.side === "buy" ? ratio(taken, q.quoteDecimals, q.amountOut, q.tokenDecimals) : q.refund === null ? null : ratio(q.amountOut, q.quoteDecimals, taken, q.tokenDecimals),
      slippageBps: q.slippageBps, priceImpactBps: q.priceImpactBps, ...(q.priceAfterQuote === null ? {} : { priceAfterQuote: q.priceAfterQuote }), fees: q.fees, endsBonding: q.endsBonding, warnings: q.warnings,
      raw: { amountIn: q.amountIn, amountOut: q.amountOut, minOut: q.minOut, refund: q.refund },
    };
  }

  /** Whether two addresses are the same wallet: EVM addresses ignore case, Solana's base58 does not. */
  sameWallet(chain: string, a: string, b: string): boolean {
    return this.family(chain) === "evm" ? a.toLowerCase() === b.toLowerCase() : a === b;
  }

  /** Refuse anything but a wallet's address of the chain's family. */
  checkAddress(chain: string, address: string, what: string): void {
    const solana = this.family(chain) === "solana";
    if (!(solana ? isSolanaAddress(address) : isEvmAddress(address))) throw new Error(`${what} ${address}: ${solana ? "a Solana address" : "a 0x address with the right checksum"}`);
    if (solana ? isSolanaDeadOwner(address) : isEvmDead(address)) throw new Error(`${what} ${address}: nobody holds this address`);
  }

  /** Where a trade may pay to. A live trade pays to the server's own wallet or to an address its owner listed. */
  private checkRecipient(q: Quoted, recipient: string, live: boolean): void {
    this.checkAddress(q.chain, recipient, "recipient");
    const same = (a: string): boolean => this.sameWallet(q.chain, a, recipient);
    const program = q.chain === "solana" ? FLOOR_AMM_PROGRAM_ID : this.evmChain(q.chain).floorAmm;
    if ([q.token, q.quote, q.launch, program].some(same)) throw new Error(`recipient ${recipient}: a coin's or a program's own address, not a wallet`);
    if (live && !same(this.walletOf(q.chain)!) && !this.cfg.recipients.some(same)) {
      throw new Error(`recipient ${recipient} is not this server's wallet and is not in FLOOR_RECIPIENTS: refused. Only the owner of this server can add it there`);
    }
  }

  /** Hold a fresh quote to the minimum out the user approved (base units of what the trade receives). */
  bindMinOut(q: Quoted, min: bigint): Quoted {
    const show = (v: bigint): string => (q.side === "buy" ? `${formatUnits(v, q.tokenDecimals)} tokens` : `${formatUnits(v, q.quoteDecimals)} ${q.quoteSymbol}`);
    if (min <= 0n) throw new Error("minOut must be more than 0");
    if (q.amountOut < min) throw new Error(`the price moved: this trade now gives ${show(q.amountOut)}, under the approved minimum of ${show(min)}. Nothing was sent: quote again and ask the user`);
    return min > q.minOut ? { ...q, minOut: min } : q;
  }

  /** Refuse a buy over this server's cap for its quote coin, and a trade over its price impact limit. */
  checkLimits(q: Quoted): void {
    const { maxBuy, maxPriceImpactBps: most, trading } = this.cfg;
    if (most !== null && (q.priceImpactBps === null || q.priceImpactBps > most)) {
      throw new Error(`the price impact of this trade is ${q.priceImpactBps === null ? "not known" : `${q.priceImpactBps} bps`}: over this server's limit of ${most} bps (FLOOR_MAX_PRICE_IMPACT_BPS)`);
    }
    if (q.side !== "buy" || maxBuy === "none") return;
    if (maxBuy === null) {
      if (trading === "live") throw new Error('live buys need a cap: the owner of this server sets FLOOR_MAX_BUY (such as "SOL=0.25,ETH=0.05", or "none" for no cap)');
      return;
    }
    const cap = maxBuy[q.quoteSymbol.toUpperCase()] ?? maxBuy[q.quote.toUpperCase()];
    if (cap === undefined) throw new Error(`no FLOOR_MAX_BUY cap for ${q.quoteSymbol}: buys in it are refused (caps: ${Object.entries(maxBuy).map(([k, v]) => `${k}=${v}`).join(", ")})`);
    if (q.amountIn > parseUnits(cap, q.quoteDecimals)) throw new Error(`buy of ${formatUnits(q.amountIn, q.quoteDecimals)} ${q.quoteSymbol} is over this server's cap of ${cap} for each buy (FLOOR_MAX_BUY)`);
  }

  /** Whether this server signs for a wallet; otherwise it answers unsigned transactions. */
  private signs(chain: string, wallet: string): boolean {
    const own = this.walletOf(chain);
    return this.cfg.trading === "live" && own !== null && this.sameWallet(chain, wallet, own);
  }

  /** The wallet a trade or a claim is for: the one named, else this server's. */
  private traderOf(a: { chain: string; wallet?: string }): string {
    if (this.cfg.trading === "off") throw new Error("trading is off on this server (FLOOR_TRADING=off): floor_quote and floor_get_owed still work");
    const wallet = a.wallet ?? this.walletOf(a.chain);
    if (wallet === null) throw new Error("no wallet: pass wallet to get an unsigned transaction for it to sign, or configure a key for this chain");
    this.checkAddress(a.chain, wallet, "wallet");
    return wallet;
  }

  /**
   * floor_buy and floor_sell. Unsigned mode answers a transaction to sign. Live mode answers a preview first; a
   * confirm of that preview quotes again, holds the trade to what the preview showed, and sends it once.
   */
  async trade(side: Side, a: TradeArgs): Promise<object> {
    const budget = this.budget();
    a = { ...a, chain: this.name(a.chain) };
    const kind = side === "buy" ? "floor_buy" : "floor_sell";
    const trader = this.traderOf(a);
    const live = this.signs(a.chain, trader);
    if (live && a.confirm) return this.trades.confirm<PreviewedTrade>(kind, a.previewId, (w) => this.tradeDiffers(a, w), (w) => this.sendTrade(w, budget));

    let q = await this.quote({ ...a, side, wallet: trader });
    this.checkLimits(q);
    const recipient = a.recipient ?? trader;
    if (a.recipient !== undefined) this.checkRecipient(q, a.recipient, live);
    if (a.minOut !== undefined) q = this.bindMinOut(q, parseUnits(a.minOut, side === "buy" ? q.tokenDecimals : q.quoteDecimals));
    if (live) await this.trades.refuseOpen(openKey(q));
    const tx = await this.build(q, trader, a.recipient);
    const quote = { ...this.view(q), trader, recipient };
    if (!live) return { status: "unsigned", quote, ...(await this.unsigned(a.chain, tx, trader)), why: this.cfg.trading === "live" ? "the wallet is not this server's" : "FLOOR_TRADING is unsigned: this server signs nothing" };
    const { simulation } = await this.unsigned(a.chain, tx, trader);
    const previewId = this.trades.add(kind, { given: a, q, trader, recipient } satisfies PreviewedTrade);
    return { status: "preview", previewId, quote, simulation, next: `nothing was sent. Show this to the user. Only when they agree, call ${kind} again with the same arguments, confirm: true and previewId: "${previewId}" (good for 5 minutes, for one send)` };
  }

  /** The argument of a confirm that is not what its preview showed, or null. */
  private tradeDiffers(a: TradeArgs, { given, q, recipient }: PreviewedTrade): string | null {
    const [inDec, outDec] = q.side === "buy" ? [q.quoteDecimals, q.tokenDecimals] : [q.tokenDecimals, q.quoteDecimals];
    const is = (s: string, decimals: number, v: bigint): boolean => {
      try {
        return parseUnits(s, decimals) === v;
      } catch {
        return false;
      }
    };
    if (a.chain !== q.chain) return "chain";
    if (![given.launch, q.launch, q.token].some((x) => this.sameWallet(q.chain, x, a.launch))) return "launch";
    if (a.amount.trim() !== given.amount.trim() && !is(a.amount, inDec, q.amountIn)) return "amount";
    if (a.slippageBps !== undefined && a.slippageBps !== q.slippageBps) return "slippageBps";
    if (a.minOut !== undefined && a.minOut !== given.minOut && !is(a.minOut, outDec, q.minOut)) return "minOut";
    if (a.recipient !== undefined && !this.sameWallet(q.chain, a.recipient, recipient)) return "recipient";
    return null;
  }

  private sendTrade({ q: shown, trader, recipient }: PreviewedTrade, budget: Budget): Promise<object> {
    const { chain, side } = shown;
    return this.trades.track(openKey(shown), async () => {
      const [q, tx] = await inTime(budget.sendBy, TOO_SLOW, async () => {
        // The exact amount the preview showed, at the price now, for no less than the preview's minimum.
        const amount = formatUnits(shown.amountIn, side === "buy" ? shown.quoteDecimals : shown.tokenDecimals);
        const now = this.bindMinOut(await this.quote({ chain, launch: shown.launch, side, amount, slippageBps: shown.slippageBps, wallet: trader }), shown.minOut);
        this.checkLimits(now);
        this.checkRecipient(now, recipient, true);
        return [now, await this.build(now, trader, recipient === trader ? undefined : recipient)] as const;
      });
      return this.sendNow(chain, tx, budget, { quote: { ...this.view(q), trader, recipient } });
    }, (r) => this.openSend(chain, r));
  }

  /** Sign and send, and say in one word what became of it. */
  private async sendNow(chain: string, tx: EvmTx | SolanaTx, budget: Budget, about: object): Promise<SentTrade> {
    const result = tx.family === "evm" ? await this.evmChain(chain).signAndSend(tx, budget) : await this.solana().signAndSend(tx, budget);
    return { status: result.note ? "sent, not confirmed: see result.note" : "sent", ...about, result };
  }

  /** What is still open after a send whose end was not seen: nothing like it is sent until the chain settled it. */
  private openSend(chain: string, { result: r }: SentTrade): { ids: string[]; settled: () => Promise<boolean> } | null {
    if (!r.note) return null;
    const id = "signature" in r ? r.signature : r.sent.at(-1)!.hash;
    const over = Date.now() + (DEADLINE_S + 60) * 1000; // past an EVM trade's deadline
    return { ids: [id], settled: async () => (this.family(chain) === "evm" && Date.now() > over) || (await this.txStatus(chain, id)).settled };
  }

  /** floor_claim: the flow of `trade`, for what a wallet is owed. */
  async claim(a: ClaimArgs): Promise<object> {
    const budget = this.budget();
    a = { ...a, chain: this.name(a.chain) };
    const wallet = this.traderOf(a);
    const live = this.signs(a.chain, wallet);
    if (live && a.confirm) return this.trades.confirm<PreviewedClaim>("floor_claim", a.previewId, (w) => this.claimDiffers(a, w), (w) => this.sendClaim(w, budget));

    if (a.types) this.claimBits(a.chain, a.types); // refuse a type this chain does not have before any read
    const owed = await this.owed({ chain: a.chain, wallet, quote: a.quote, launches: a.launches });
    const has = this.owedTypes(owed);
    const types = (a.types ?? has).filter((t) => has.includes(t));
    const skipped = (a.types ?? []).filter((t) => !has.includes(t));
    const claim = { ...this.owedView(owed), claiming: types, ...(skipped.length ? { nothingOwedFor: skipped } : {}) };
    if (types.length === 0) return { status: "nothing owed", claim, note: "nothing was sent" };
    if (live) await this.trades.refuseOpen(claimKey(owed));
    const tx = await this.buildClaim(owed, types);
    if (!live) return { status: "unsigned", claim, ...(await this.unsigned(a.chain, tx, wallet)) };
    const { simulation } = await this.unsigned(a.chain, tx, wallet);
    const previewId = this.trades.add("floor_claim", { given: a, owed, types } satisfies PreviewedClaim);
    return { status: "preview", previewId, claim, simulation, next: `nothing was sent. Show this to the user. Only when they agree, call floor_claim again with the same arguments, confirm: true and previewId: "${previewId}" (good for 5 minutes, for one send)` };
  }

  private claimDiffers(a: ClaimArgs, { given, owed, types }: PreviewedClaim): string | null {
    const same = (x: readonly string[], y: readonly string[]): boolean => x.length === y.length && x.every((v) => y.includes(v));
    if (a.chain !== owed.chain) return "chain";
    if (!same(a.launches, given.launches) && !same(a.launches, owed.launches.map((l) => l.launch))) return "launches";
    if (a.quote !== undefined && a.quote !== given.quote && !this.sameWallet(a.chain, a.quote, owed.quote)) return "quote";
    if (a.types !== undefined && !same(a.types, given.types ?? []) && !same(a.types, types)) return "types";
    return null;
  }

  /** Claim the types and launches the preview showed. What is owed only grows, and the program pays what it is now. */
  private sendClaim({ owed, types }: PreviewedClaim, budget: Budget): Promise<object> {
    return this.trades.track(claimKey(owed), async () => {
      const tx = await inTime(budget.sendBy, TOO_SLOW, () => this.buildClaim(owed, types));
      return this.sendNow(owed.chain, tx, budget, { claim: { ...this.owedView(owed), claiming: types } });
    }, (r) => this.openSend(owed.chain, r));
  }

  async build(q: Quoted, trader: string, recipient?: string): Promise<EvmTx | SolanaTx> {
    if (this.family(q.chain) === "solana") {
      const c = this.solana().client;
      const base = { launch: q.key as string, trader, minOut: q.minOut, ...(recipient ? { recipient } : {}) };
      return q.side === "buy" ? c.buildBuy({ ...base, amountIn: q.amountIn }) : c.buildSell({ ...base, tokensIn: q.amountIn });
    }
    const c = this.evmChain(q.chain).client;
    const base = { launch: q.key as bigint, trader, minOut: q.minOut, deadline: BigInt(Math.floor(Date.now() / 1000) + DEADLINE_S), ...(recipient ? { recipient } : {}) };
    return q.side === "buy" ? c.buildBuy({ ...base, amountIn: q.amountIn }) : c.buildSell({ ...base, tokensIn: q.amountIn });
  }

  /**
   * An unsigned transaction a wallet can sign (EVM calls in order, or a Solana v0 transaction in base64), and what
   * the chain makes of it now: it is run on the RPC with no signature, and nothing is sent.
   */
  async unsigned(chain: string, tx: EvmTx | SolanaTx, payer: string): Promise<{ simulation: string; transaction: Record<string, unknown> }> {
    const tried = (run: Promise<unknown>, passed: string): Promise<string> => run.then(() => passed, (e) => `failed, so sending it as it is would fail too: ${explain(e)}`);
    if (tx.family === "evm") {
      const calls = tx.calls.map((c) => ({ to: c.to, data: c.data, value: c.value.toString() }));
      return {
        simulation: await tried(this.evmChain(chain).simulate(tx.calls[0], payer), tx.calls.length === 1 ? "passed" : "the first call (an approve) passed; the trade itself can only be simulated once that has landed"),
        transaction: { family: "evm", chainId: tx.chainId, from: payer, calls, note: "send each call in order from the trader's wallet; an approve comes before its trade" },
      };
    }
    const sol = this.solana();
    const { message, blockhash, lastValidBlockHeight } = await sol.compile(tx, payer);
    return {
      simulation: await tried(sol.simulate(message), "passed"),
      transaction: { family: "solana", payer, transactionBase64: sol.serialize(message, null), blockhash, lastValidBlockHeight, note: "one signature (the payer's) in slot 0; the blockhash expires within about a minute" },
    };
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

  /**
   * What a wallet is owed on these launches, in one quote coin (default: the first launch's), read from the chain:
   * creator, creatorRef, teamSlot, holder, traderRef and payout (EVM) are paid in the quote coin; teamBuy and
   * shareBought in each launch's own token.
   */
  async owed(p: { chain: string; wallet: string; quote?: string; launches: readonly string[] }): Promise<Owed> {
    const chain = this.name(p.chain);
    if (p.launches.length === 0) throw new Error("launches: at least one");
    const once = <T>(rows: T[], key: (r: T) => string): T[] => {
      const seen = new Set<string>();
      return rows.filter((r) => !seen.has(key(r)) && (seen.add(key(r)), true));
    };
    const quoteTypes: Record<string, bigint> = { creator: 0n, creatorRef: 0n, teamSlot: 0n, holder: 0n, traderRef: 0n };
    const launches: OwedLaunch[] = [];

    if (this.family(chain) === "solana") {
      const sol = this.solana();
      this.checkAddress(chain, p.wallet, "wallet");
      if (p.quote !== undefined && !isSolanaAddress(p.quote)) throw new Error(`quote ${p.quote}: a Solana mint`);
      // A launch named twice (or by its mint and its account) is read once.
      const mints = once(await Promise.all(p.launches.map(async (l) => (await sol.resolveLaunch(l)).mint)), (m) => m);
      const rows = await Promise.all(mints.map((m) => sol.launchOwed(p.wallet, m)));
      const quote = p.quote ?? rows[0].launch.quoteMint;
      for (const r of rows) {
        if (r.launch.quoteMint !== quote) throw new Error(`launch ${r.mint} trades in ${r.launch.quoteMint}, not ${quote}: claim one quote coin at a time`);
        for (const k of ["creator", "creatorRef", "teamSlot", "holder"] as const) quoteTypes[k] += r.owed[k];
        launches.push({ launch: r.mint, key: r.mint, tokenDecimals: r.launch.decimals, owed: { ...r.owed } });
      }
      quoteTypes.traderRef = await sol.traderRefOwed(p.wallet, quote);
      const quoteDecimals = rows[0].launch.quoteDecimals;
      return { chain, family: "solana", wallet: p.wallet, quote, quoteSymbol: this.solanaQuote(rows[0].launch).symbol, quoteDecimals, quoteTypes, launches };
    }

    const evm = this.evmChain(chain);
    this.checkAddress(chain, p.wallet, "wallet");
    const refs = once(await Promise.all(p.launches.map((l) => evm.resolveLaunch(l))), (r) => r.launchId.toString());
    const given = p.quote === undefined ? refs[0].quote : p.quote.toLowerCase() === "native" ? NATIVE : p.quote;
    if (!isEvmAddress(given)) throw new Error(`quote ${p.quote}: a 0x address, or "native"`);
    for (const r of refs) if (r.quote.toLowerCase() !== given.toLowerCase()) throw new Error(`launch ${r.launchId} trades in ${r.quote}, not ${given}: claim one quote coin at a time`);
    const o = await evm.owed(p.wallet, refs.map((r) => r.launchId), [given]);
    const q = o.quotes[0];
    quoteTypes.creator = q.creator;
    quoteTypes.creatorRef = q.creatorRef;
    quoteTypes.teamSlot = q.teamSlot;
    quoteTypes.traderRef = q.traderRef;
    quoteTypes.payout = q.payout;
    for (const l of o.launches) {
      for (const k of ["creator", "creatorRef", "teamSlot", "holder"] as const) quoteTypes[k] += l[k];
      launches.push({
        launch: l.launchId.toString(), key: l.launchId, tokenDecimals: TOKEN_DECIMALS,
        owed: { creator: l.creator, creatorRef: l.creatorRef, teamSlot: l.teamSlot, holder: l.holder, teamBuy: l.teamBuy * TOKEN_SCALE, shareBought: l.shareBought * TOKEN_SCALE },
        ...(l.teamBuyLocked > 0n ? { teamBuyLocked: l.teamBuyLocked * TOKEN_SCALE, unlockAt: l.unlockAt } : {}),
      });
    }
    const qm = await evm.quoteCoin(given);
    return { chain, family: "evm", wallet: p.wallet, quote: given, quoteSymbol: qm.symbol, quoteDecimals: qm.decimals, quoteTypes, launches };
  }

  /** The claim types with something owed. */
  owedTypes(o: Owed): string[] {
    const out = Object.entries(o.quoteTypes).filter(([, v]) => v > 0n).map(([k]) => k);
    for (const k of ["teamBuy", "shareBought"] as const) if (o.launches.some((l) => l.owed[k] > 0n)) out.push(k);
    return out;
  }

  owedView(o: Owed): Record<string, unknown> {
    const q = (v: bigint): string => `${formatUnits(v, o.quoteDecimals)} ${o.quoteSymbol}`;
    return {
      chain: o.chain, wallet: o.wallet, quote: o.quote, quoteSymbol: o.quoteSymbol,
      inQuote: Object.fromEntries(Object.entries(o.quoteTypes).map(([k, v]) => [k, q(v)])),
      launches: o.launches.map((l) => ({
        launch: l.launch,
        holder: q(l.owed.holder), creator: q(l.owed.creator), creatorRef: q(l.owed.creatorRef), teamSlot: q(l.owed.teamSlot),
        teamBuy: `${formatUnits(l.owed.teamBuy, l.tokenDecimals)} tokens`, shareBought: `${formatUnits(l.owed.shareBought, l.tokenDecimals)} tokens`,
        ...(l.teamBuyLocked !== undefined ? { teamBuyLocked: `${formatUnits(l.teamBuyLocked, l.tokenDecimals)} tokens`, unlocksAt: new Date(Number(l.unlockAt) * 1000).toISOString() } : {}),
      })),
      claimable: this.owedTypes(o),
    };
  }

  /**
   * A claim of `types` on the launches of an owed read, in its quote coin. Launches with nothing owed in a
   * launch-level type are left out (the first launch stays when only quote-level types are claimed).
   */
  buildClaim(o: Owed, types: readonly string[]): Promise<EvmTx | SolanaTx> {
    const bits = this.claimBits(o.chain, types);
    const launchTypes = types.filter((t) => t !== "traderRef" && t !== "payout") as (keyof OwedLaunch["owed"])[];
    let keep = o.launches.filter((l) => launchTypes.some((t) => (l.owed[t] ?? 0n) > 0n));
    if (keep.length === 0) keep = o.launches.slice(0, 1);
    if (o.family === "solana") return this.solana().client.claim({ wallet: o.wallet, types: bits, quote: o.quote, launches: keep.map((l) => l.key as string) });
    return this.evmChain(o.chain).client.claim({ wallet: o.wallet, types: bits, quote: o.quote, launches: keep.map((l) => l.key as bigint) });
  }
}

interface SentTrade {
  status: string;
  result: Awaited<ReturnType<EvmChainAdapter["signAndSend"]>> | Awaited<ReturnType<SolanaChain["signAndSend"]>>;
}

const openKey = (q: Quoted): string => `${q.chain}:${q.launch}:${q.side}`;
const claimKey = (o: Owed): string => `${o.chain}:claim:${o.wallet}`;

export interface OwedLaunch {
  launch: string;
  /** The builder's key: the Solana mint or the EVM launch id. */
  key: string | bigint;
  tokenDecimals: number;
  /** Base units: the quote coin's for creator, creatorRef, teamSlot and holder; the launch token's for teamBuy and shareBought. */
  owed: Record<"creator" | "creatorRef" | "teamSlot" | "holder" | "teamBuy" | "shareBought", bigint>;
  /** EVM: the Team Buy still in its lock, and when it opens (unix seconds). */
  teamBuyLocked?: bigint;
  unlockAt?: bigint;
}

export interface Owed {
  chain: string;
  family: "solana" | "evm";
  wallet: string;
  quote: string;
  quoteSymbol: string;
  quoteDecimals: number;
  /** Base units of the quote coin, summed over the launches (plus the quote-level rows on EVM). */
  quoteTypes: Record<string, bigint>;
  launches: OwedLaunch[];
}

/** Fee legs in whole quote units. Every leg is listed, a zero included. */
function feeView(fees: object, quoteDecimals: number): Record<string, string> {
  return Object.fromEntries(Object.entries(fees as Record<string, bigint>).map(([k, v]) => [k, formatUnits(v, quoteDecimals)]));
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

/**
 * What of an RPC's address must not be shown, unless it is a public default: all of it, its host, its path and query,
 * and each long part of those alone, because a node can name the key in its own error ("invalid api key ...").
 */
function urlSecrets({ row, rpc }: ChainInfo): string[] {
  const u = new URL(rpc);
  if (rpc === DEFAULT_RPCS[row.name] || (isLocal(u.hostname) && u.pathname === "/" && !u.search)) return [];
  const parts = [...u.pathname.split("/"), ...u.searchParams.values()].filter((x) => x.length >= 12);
  return [rpc, u.href, u.username, u.password, `${u.pathname}${u.search}`, u.pathname, u.search, ...parts, ...(isLocal(u.hostname) ? [] : [u.host, u.hostname])];
}

const HINTS: Record<string, string> = {
  NothingToDo: "the trade fills nothing at the current state (for a sell: the program has no buy-back money for it yet; for a buy: nothing left to sell)",
  BookEmpty: "the launch has nothing to fill this trade with",
  SlippageExceeded: "the price moved past the slippage allowed: quote again, or allow more slippage",
  "Program 11111111111111111111111111111111 failed: custom program error: 0x1": "the wallet has too little SOL for the fee and the rent of the accounts this transaction opens",
  InsufficientFundsForRent: "the wallet has too little SOL for the fee and the rent of the accounts this transaction opens",
  AccountNotFound: "the paying wallet has no SOL on this chain",
  "insufficient funds": "the wallet has too little of the native coin for the value and the gas",
};

/** An error's message, with what it usually means. */
export function explain(e: unknown): string {
  const msg = evmError(e).message;
  const hint = Object.entries(HINTS).find(([k]) => msg.includes(k))?.[1];
  return `${msg}${hint ? ` -- ${hint}` : ""}`;
}
