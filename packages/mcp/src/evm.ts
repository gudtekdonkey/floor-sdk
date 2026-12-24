// EVM: reads and exact on-chain quotes (FloorAmm's quoteBuy / quoteSell views), the SDK's FloorClient
// for calldata, and viem for signing and sending.

import { createPublicClient, defineChain, erc20Abi, http, keccak256 } from "viem";
import type { Chain, Hex, PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { PrivateKeyAccount } from "viem/accounts";
import { createEvmClient } from "@floorlaunchpad/sdk/client";
import type { EvmFloorClient, EvmTx, Quote } from "@floorlaunchpad/sdk/client";
import { decodeEvmProgramError } from "@floorlaunchpad/sdk/errors";
import { decodeFloorAmmResult, floorAmmCall } from "@floorlaunchpad/sdk/evm/floor/calls";
import { findQuote } from "@floorlaunchpad/sdk/config";
import type { ChainRow } from "@floorlaunchpad/sdk/config";
import { splitRowOfRowV2 } from "@floorlaunchpad/sdk/math/v2/split";
import { decodeRowV2 } from "@floorlaunchpad/sdk/v2/layouts";
import { decodePresetRowEvmV2, presetRowCallV2 } from "@floorlaunchpad/sdk/v2/presetRowEvm";
import { evmOwedReaderOfClaimsViewV2 } from "@floorlaunchpad/sdk/v2/claimAllEvm";
import { decodeLaunchStateV2, launchStateCallV2 } from "@floorlaunchpad/sdk/v2/evmReads";
import type { EvmOwedViewV2 } from "@floorlaunchpad/sdk/v2/claimAllEvm";
import type { Budget, TxStatus } from "./floor.ts";
import { inTime } from "./trades.ts";
import { feePercents, formatUnits, phaseOf, priceFromSqrt } from "./units.ts";

export const NATIVE = "0x0000000000000000000000000000000000000000";
/** EVM launch tokens have 18 decimals; the program counts in millionths, so a sell is a multiple of 10^12. */
export const TOKEN_DECIMALS = 18;
export const TOKEN_SCALE = 10n ** 12n;
const HEX_ADDRESS = /^0x[0-9a-fA-F]{40}$/;
/** What a node says when it did not take a transaction. Anything else may mean that it did. */
const REFUSED = /insufficient funds|nonce too low|intrinsic gas too low|underpriced|fee cap less than block base fee|max fee per gas less than block base fee/i;

export interface EvmLaunchRef {
  launchId: bigint;
  token: string;
  quote: string;
}

export class EvmChainAdapter {
  readonly client: EvmFloorClient;
  readonly pub: PublicClient;
  private readonly account: PrivateKeyAccount | null;
  private readonly viemChain: Chain;
  /** The most one transaction may cost in network fee, in wei. */
  private readonly maxFee: bigint;
  private sending = false;
  private chainChecked: Promise<void> | null = null;
  /** Launches whose preset row the SDK client has been given (it needs it to quote with fees). */
  private readonly rowsLoaded = new Map<bigint, Promise<boolean>>();
  readonly row: ChainRow;
  readonly floorAmm: string;

  constructor(row: ChainRow, rpcUrl: string, floorAmm: string, key: Hex | null, maxFee: bigint) {
    this.row = row;
    this.floorAmm = floorAmm;
    this.maxFee = maxFee;
    if (row.chainId === undefined) throw new Error(`${row.name}: no chain id`);
    this.viemChain = defineChain({
      id: row.chainId, name: row.label, nativeCurrency: { name: row.nativeName, symbol: row.native, decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } },
    });
    this.pub = createPublicClient({ chain: this.viemChain, transport: http(rpcUrl, { timeout: 8_000, retryCount: 1 }) }) as PublicClient;
    this.account = key ? accountOf(key) : null;
    this.client = createEvmClient({
      chain: { family: "evm", chainId: row.chainId, floorAmm },
      transport: { rpc: { call: (c) => this.ethCall(c) } },
    });
  }

  get address(): string | null {
    return this.account?.address ?? null;
  }

  /** Refuse an RPC of another chain: FloorAmm has one address on all of them, so its launches would pass for this chain's. */
  private rightChain(): Promise<void> {
    this.chainChecked ??= this.pub.getChainId().then((id) => {
      if (id !== this.row.chainId) throw new Error(`${this.row.rpcEnv} is an RPC of chain ${id}, not of ${this.row.name} (${this.row.chainId})`);
    }).catch((e) => {
      this.chainChecked = null; // read again next time
      throw evmError(e);
    });
    return this.chainChecked;
  }

  async ethCall(c: { to: string; data: string; value?: bigint }, from?: string): Promise<string> {
    const r = await this.pub.call({ to: c.to as Hex, data: c.data as Hex, ...(c.value ? { value: c.value } : {}), ...(from ? { account: from as Hex } : {}) });
    return r.data ?? "0x";
  }

  private async amm<T>(name: string, args: Record<string, unknown>, from?: string): Promise<T> {
    const c = floorAmmCall(this.floorAmm, name as never, args as never);
    try {
      return decodeFloorAmmResult(name as never, await this.ethCall(c, from)) as T;
    } catch (e) {
      throw evmError(e);
    }
  }

  /** A launch id (decimal) or the launch token's address. */
  async resolveLaunch(id: string): Promise<EvmLaunchRef> {
    await this.rightChain();
    let launchId: bigint;
    if (/^\d+$/.test(id)) launchId = BigInt(id);
    else if (HEX_ADDRESS.test(id)) launchId = first(await this.amm<unknown>("launchOf", { token: id }));
    else throw new Error(`${id}: an EVM launch is its launch id (a number) or its token address`);
    const none = `no FLOOR launch for ${id} on ${this.row.name}`;
    if (launchId <= 0n) throw new Error(none);
    const s = await this.client.launchState(launchId).catch((e: { errorName?: string }) => {
      throw e.errorName === "UnknownLaunch" ? new Error(none) : evmError(e);
    });
    if (/^0x0{40}$/i.test(s.token)) throw new Error(none);
    return { launchId, token: s.token, quote: s.quote };
  }

  /**
   * The symbol and decimals of a quote coin, from FLOOR's own list: the caps count with them, so neither the RPC nor
   * the coin itself decides. A coin off the list goes by its address, with the decimals the chain says.
   */
  async quoteCoin(token: string): Promise<{ symbol: string; decimals: number; listed: boolean }> {
    const q = findQuote(this.row.name, token);
    if (q) return { symbol: q.symbol, decimals: q.decimals, listed: true };
    try {
      return { symbol: token, decimals: await this.pub.readContract({ address: token as Hex, abi: erc20Abi, functionName: "decimals" }), listed: false };
    } catch (e) {
      throw evmError(e, `decimals of ${token}`);
    }
  }

  /** The launch token's name and symbol, as its creator wrote them. */
  async tokenText(token: string): Promise<{ name: string | null; symbol: string | null }> {
    const read = (functionName: "name" | "symbol"): Promise<string | null> => this.pub.readContract({ address: token as Hex, abi: erc20Abi, functionName }).catch(() => null);
    const [name, symbol] = await Promise.all([read("name"), read("symbol")]);
    return { name, symbol };
  }

  async launchCount(): Promise<bigint> {
    await this.rightChain();
    return first(await this.amm<unknown>("launchCount", {}));
  }

  async launchSummary(id: string): Promise<Record<string, unknown>> {
    const { launchId } = await this.resolveLaunch(id);
    // A fresh launchState (the client caches its own for the token and quote, which never change; its phase does).
    const [s, l] = await Promise.all([this.ethCall({ to: this.floorAmm, data: launchStateCallV2(launchId) }).then(decodeLaunchStateV2), this.client.readLaunch(launchId)]).catch((e) => {
      throw evmError(e);
    });
    const [text, qm] = await Promise.all([this.tokenText(s.token), this.quoteCoin(s.quote)]);
    return {
      chain: this.row.name, launchId: launchId.toString(), token: s.token, untrustedCreatorText: text, tokenDecimals: TOKEN_DECIMALS,
      quote: s.quote, quoteSymbol: qm.symbol, quoteDecimals: qm.decimals, creator: s.creator, phase: phaseOf(s.graduated, l.book.sqrtF),
      createdAt: new Date(Number(s.createdAt) * 1000).toISOString(),
      priceQuote: priceFromSqrt(l.book.sqrtP, qm.decimals),
      floorPriceQuote: l.book.sqrtF === 0n ? null : priceFromSqrt(l.book.sqrtF, qm.decimals),
      circulatingTokens: l.circulating === null ? null : formatUnits(l.circulating.sCirc * TOKEN_SCALE, TOKEN_DECIMALS),
      marketCapQuote: l.display.marketCap === null ? null : formatUnits(l.display.marketCap, qm.decimals),
      liquidityQuote: formatUnits(l.display.dexLiquidity, qm.decimals), feesNow: feePercents(l.display.curve.rates),
      totalSupply: formatUnits(s.supply, TOKEN_DECIMALS), presetId: s.presetId,
    };
  }

  /** FloorAmm.quoteBuy by eth_call: the same code path as the trade. */
  async quoteBuy(launchId: bigint, amountIn: bigint, to: string): Promise<{ tokensOut: bigint; spent: bigint; refund: bigint; priceAfterX64: bigint; graduatedNow: boolean; budgetHit: boolean }> {
    const r = await this.amm<Record<string, unknown>>("quoteBuy", { launchId, amountIn, to });
    const t = (r.r ?? r["0"] ?? r) as Record<string, unknown>;
    return { tokensOut: t.tokensOut as bigint, spent: t.spent as bigint, refund: t.refund as bigint, priceAfterX64: t.priceAfterX64 as bigint, graduatedNow: t.graduatedNow as boolean, budgetHit: t.budgetHit as boolean };
  }

  async quoteSell(launchId: bigint, tokensIn: bigint, to: string): Promise<bigint> {
    return first(await this.amm<unknown>("quoteSell", { launchId, tokensIn, to }));
  }

  /**
   * Hand the SDK client the launch's preset row (no EVM view returns a launch's split row, so it is read from
   * presetRow(presetId)), so client.quoteBuy / quoteSell can price the fee legs and the price impact.
   * Answers false when the row cannot be read.
   */
  private loadRow(launchId: bigint): Promise<boolean> {
    let p = this.rowsLoaded.get(launchId);
    if (!p) {
      p = (async () => {
        const s = await this.client.launchState(launchId);
        const acc = decodePresetRowEvmV2(await this.ethCall({ to: this.floorAmm, data: presetRowCallV2(Number(s.presetId)) }));
        if (!acc) return false;
        const row = decodeRowV2(acc.row);
        await this.client.readLaunch(launchId, { row: splitRowOfRowV2(row), msCapPpm: row.ranges.map((r) => r.msCapPpm) });
        return true;
      })().catch(() => {
        this.rowsLoaded.delete(launchId); // a failed read is tried again next time
        return false;
      });
      this.rowsLoaded.set(launchId, p);
    }
    return p;
  }

  /**
   * The SDK's own quote (fee legs, price impact), from the launch's preset row. Null when the row cannot be read
   * or the SDK cannot price this trade; the caller checks it against the on-chain quote before showing it.
   */
  async sdkQuote(side: "buy" | "sell", launchId: bigint, amountIn: bigint): Promise<Quote | null> {
    if (!(await this.loadRow(launchId))) return null;
    try {
      return side === "buy"
        ? await this.client.quoteBuy({ launch: launchId, amountIn, slippageBps: 0 })
        : await this.client.quoteSell({ launch: launchId, tokensIn: amountIn, slippageBps: 0 });
    } catch {
      return null;
    }
  }

  /** FloorAmm.owedV2: what a wallet is owed on these launches and in these quote coins (teamBuy / shareBought in millionths of a token). */
  async owed(wallet: string, launchIds: readonly bigint[], quotes: readonly string[]): Promise<EvmOwedViewV2> {
    try {
      return await evmOwedReaderOfClaimsViewV2({ floorAmm: this.floorAmm, ethCall: (to, data) => this.ethCall({ to, data }) }).owed(wallet, launchIds, quotes);
    } catch (e) {
      throw evmError(e, "owedV2");
    }
  }

  async balance(owner: string, token: string): Promise<bigint> {
    await this.rightChain();
    try {
      if (token.toLowerCase() === NATIVE) return await this.pub.getBalance({ address: owner as Hex });
      return await this.pub.readContract({ address: token as Hex, abi: erc20Abi, functionName: "balanceOf", args: [owner as Hex] });
    } catch (e) {
      throw evmError(e, "balance");
    }
  }

  /** Run one call on the RPC with nothing signed or sent; answers the gas it needs. */
  async simulate(c: EvmTx["calls"][number], from: string): Promise<bigint> {
    return this.pub.estimateGas({ account: from as Hex, to: c.to as Hex, data: c.data as Hex, value: c.value });
  }

  /**
   * For each call in order: simulate, sign, send, and wait for its receipt until `budget.answerBy`. The hash is known
   * before a call is sent, so once one may have gone out the answer names it, and says when its end was not seen.
   */
  async signAndSend(tx: EvmTx, budget: Budget): Promise<{ sent: SentCall[]; note?: string }> {
    if (!this.account) throw new Error("no EVM key: set FLOOR_EVM_PRIVATE_KEY");
    // Two sends at once would take the same nonce.
    if (this.sending) throw new Error(`another transaction is being sent on ${this.row.name}: wait for its answer. Nothing was sent`);
    this.sending = true;
    try {
      return await this.sendCalls(this.account, tx, budget);
    } finally {
      this.sending = false;
    }
  }

  private async sendCalls(account: PrivateKeyAccount, tx: EvmTx, budget: Budget): Promise<{ sent: SentCall[]; note?: string }> {
    const sent: SentCall[] = [];
    const already = (): string => (sent.length ? ` (already sent: ${sent.map((s) => `${s.hash} ${s.status}`).join(", ")}; do not send those again)` : "");
    for (const [i, c] of tx.calls.entries()) {
      const nth = `call ${i + 1} of ${tx.calls.length}`;
      const raw = await inTime(budget.sendBy, `no time was left to send it. Ask for a new preview; your own RPC (${this.row.rpcEnv}) can be faster`, async () => {
        const gas = ((await this.simulate(c, account.address)) * 12n) / 10n; // what the call uses, plus room
        const [nonce, fees] = await Promise.all([this.pub.getTransactionCount({ address: account.address, blockTag: "pending" }), this.pub.estimateFeesPerGas()]);
        const cost = gas * fees.maxFeePerGas;
        if (cost > this.maxFee) throw new Error(`the network fee could be ${formatUnits(cost, 18)} ${this.row.native}, over this server's limit of ${formatUnits(this.maxFee, 18)} (FLOOR_MAX_NETWORK_FEE)`);
        return account.signTransaction({ type: "eip1559", chainId: this.viemChain.id, nonce, to: c.to as Hex, data: c.data as Hex, value: c.value, gas, ...fees });
      }).catch((e) => {
        throw evmError(e, `${nth} was not sent${already()}`);
      });
      const hash = keccak256(raw);
      let why = "no receipt was seen yet";
      try {
        await this.pub.sendRawTransaction({ serializedTransaction: raw });
      } catch (e) {
        const err = evmError(e);
        if (REFUSED.test(err.message)) throw new Error(`the node refused ${nth}, it was not sent${already()}: ${err.message}`);
        why = `the send call failed: ${err.message}`; // the node may have taken it all the same: look for it
      }
      const rc = await this.receiptBy(hash, budget.answerBy);
      if (rc === null) {
        sent.push({ hash, status: `sent, not confirmed (${why})` });
        return { sent, note: `do not send this trade again: check floor_tx_status, ${nth} can still land${i + 1 < tx.calls.length ? ". The calls after it were not sent: once it has landed, ask for a new preview" : ""}` };
      }
      sent.push({ hash, status: rc.status, gasUsed: rc.gasUsed.toString() });
      if (rc.status !== "success") throw new Error(`transaction ${hash} reverted (${nth})${sent.length > 1 ? already() : ""}`);
    }
    return { sent };
  }

  /** The receipt, or null when none was seen in time. A read that fails or hangs is not an answer. */
  private async receiptBy(hash: Hex, by: number): Promise<{ status: string; gasUsed: bigint } | null> {
    while (Date.now() < by) {
      const rc = await inTime(by, "", () => this.pub.getTransactionReceipt({ hash })).catch(() => null);
      if (rc) return rc;
      await new Promise((r) => setTimeout(r, Math.min(1_000, Math.max(0, by - Date.now()))));
    }
    return null;
  }

  isTxId(id: string): boolean {
    return /^0x[0-9a-fA-F]{64}$/.test(id);
  }

  async txStatus(hash: string): Promise<TxStatus> {
    try {
      const rc = await this.pub.getTransactionReceipt({ hash: hash as Hex });
      return { hash, status: rc.status, settled: true, block: rc.blockNumber.toString(), gasUsed: rc.gasUsed.toString() };
    } catch (e) {
      if ((e as Error).name !== "TransactionReceiptNotFoundError") throw evmError(e);
      return { hash, status: "not found yet", settled: false, note: "it can still land: do not send it again. A trade of this server can no longer go through 5 minutes after it was sent" };
    }
  }
}

interface SentCall {
  hash: string;
  status: string;
  gasUsed?: string;
}

function accountOf(key: Hex): PrivateKeyAccount {
  try {
    return privateKeyToAccount(key);
  } catch {
    throw new Error("FLOOR_EVM_PRIVATE_KEY: not a valid private key"); // the library's own message may quote it
  }
}

const first = (r: unknown): bigint => {
  if (typeof r === "bigint") return r;
  const o = r as Record<string, unknown>;
  const v = o["0"] ?? Object.values(o)[0];
  if (typeof v !== "bigint") throw new Error(`unexpected view result ${String(r)}`);
  return v;
};

/**
 * An error to show: a FLOOR error decoded from revert data anywhere in a viem error chain, else the node's own words,
 * else viem's short message. Never viem's full message: it holds the RPC's address, which can hold a key.
 */
export function evmError(e: unknown, what?: string): Error {
  const named = (s: string): Error => new Error(`${what ? `${what}: ` : ""}${s}`);
  let node: string | null = null;
  let x: unknown = e;
  for (let i = 0; i < 8 && x && typeof x === "object"; i++) {
    const o = x as { name?: string; data?: unknown; details?: string; status?: number; cause?: unknown };
    const d = typeof o.data === "string" ? o.data : typeof (o.data as { data?: unknown } | undefined)?.data === "string" ? (o.data as { data: string }).data : null;
    if (d && /^0x[0-9a-fA-F]{8,}$/.test(d)) {
      const fe = decodeEvmProgramError({ data: d }) ?? decodeEvmProgramError(d);
      if (fe) return named(`${fe.code}${fe.errorName ? ` (${fe.errorName})` : ""}${fe.args ? ` ${JSON.stringify(fe.args, (_k, v) => (typeof v === "bigint" ? v.toString() : v))}` : ""}`);
    }
    if (o.name === "RpcRequestError") node ??= o.details ?? null;
    if (o.name === "HttpRequestError") node ??= `the RPC did not answer${o.status ? ` (HTTP ${o.status})` : ""}`;
    x = o.cause;
  }
  return named(node ?? (e instanceof Error ? ((e as { shortMessage?: string }).shortMessage ?? e.message) : String(e)));
}
