// EVM: reads and exact on-chain quotes (FloorAmm's quoteBuy / quoteSell views), the SDK's FloorClient
// for calldata, and viem for signing and sending.

import { createPublicClient, createWalletClient, defineChain, erc20Abi, http } from "viem";
import type { Chain, Hex, PublicClient, WalletClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { PrivateKeyAccount } from "viem/accounts";
import { createEvmClient } from "@floorlaunchpad/sdk/client";
import type { EvmFloorClient, EvmTx } from "@floorlaunchpad/sdk/client";
import { decodeEvmProgramError } from "@floorlaunchpad/sdk/errors";
import { decodeFloorAmmResult, floorAmmCall } from "@floorlaunchpad/sdk/evm/floor/calls";
import type { EvmCall } from "@floorlaunchpad/sdk/evm/floor/calls";
import type { ChainRow } from "@floorlaunchpad/sdk/config";
import { formatUnits, priceFromSqrt } from "./units.ts";

export const NATIVE = "0x0000000000000000000000000000000000000000";
/** EVM launch tokens have 18 decimals; the program counts in millionths, so a sell is a multiple of 10^12. */
export const TOKEN_DECIMALS = 18;
export const TOKEN_SCALE = 10n ** 12n;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
export const isEvmAddress = (a: string): boolean => ADDRESS.test(a);

export interface EvmLaunchRef {
  launchId: bigint;
  token: string;
  quote: string;
}

export class EvmChainAdapter {
  readonly client: EvmFloorClient;
  readonly pub: PublicClient;
  private readonly wallet: WalletClient | null;
  private readonly account: PrivateKeyAccount | null;
  private readonly viemChain: Chain;
  private readonly meta = new Map<string, { symbol: string; decimals: number }>();
  readonly row: ChainRow;
  readonly floorAmm: string;

  constructor(row: ChainRow, rpcUrl: string, floorAmm: string, key: Hex | null) {
    this.row = row;
    this.floorAmm = floorAmm;
    if (row.chainId === undefined) throw new Error(`${row.name}: no chain id`);
    this.viemChain = defineChain({
      id: row.chainId, name: row.label, nativeCurrency: { name: row.nativeName, symbol: row.native, decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } },
    });
    this.pub = createPublicClient({ chain: this.viemChain, transport: http(rpcUrl) }) as PublicClient;
    this.account = key ? privateKeyToAccount(key) : null;
    this.wallet = this.account ? createWalletClient({ account: this.account, chain: this.viemChain, transport: http(rpcUrl) }) : null;
    this.client = createEvmClient({
      chain: { family: "evm", chainId: row.chainId, floorAmm },
      transport: { rpc: { call: (c) => this.ethCall(c) } },
    });
  }

  get address(): string | null {
    return this.account?.address ?? null;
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
    let launchId: bigint;
    if (/^\d+$/.test(id)) launchId = BigInt(id);
    else if (isEvmAddress(id)) launchId = first(await this.amm<unknown>("launchOf", { token: id }));
    else throw new Error(`${id}: an EVM launch is its launch id (a number) or its token address`);
    if (launchId <= 0n) throw new Error(`no FLOOR launch for ${id} on ${this.row.name}`);
    const s = await this.client.launchState(launchId);
    if (/^0x0{40}$/i.test(s.token)) throw new Error(`no FLOOR launch ${launchId} on ${this.row.name}`);
    return { launchId, token: s.token, quote: s.quote };
  }

  async tokenMeta(token: string): Promise<{ symbol: string; decimals: number }> {
    const k = token.toLowerCase();
    if (k === NATIVE) return { symbol: this.row.native, decimals: 18 };
    let m = this.meta.get(k);
    if (!m) {
      const [symbol, decimals] = await Promise.all([
        this.pub.readContract({ address: token as Hex, abi: erc20Abi, functionName: "symbol" }).catch(() => "?"),
        this.pub.readContract({ address: token as Hex, abi: erc20Abi, functionName: "decimals" }),
      ]);
      m = { symbol, decimals };
      this.meta.set(k, m);
    }
    return m;
  }

  async launchCount(): Promise<bigint> {
    return first(await this.amm<unknown>("launchCount", {}));
  }

  async launchSummary(id: string): Promise<Record<string, unknown>> {
    const { launchId } = await this.resolveLaunch(id);
    const [s, l] = await Promise.all([this.client.launchState(launchId), this.client.readLaunch(launchId)]);
    const [tm, qm] = await Promise.all([this.tokenMeta(s.token), this.tokenMeta(s.quote)]);
    return {
      chain: this.row.name, launchId: launchId.toString(), token: s.token, tokenSymbol: tm.symbol, tokenDecimals: TOKEN_DECIMALS,
      quote: s.quote, quoteSymbol: qm.symbol, quoteDecimals: qm.decimals, creator: s.creator, graduated: s.graduated,
      createdAt: new Date(Number(s.createdAt) * 1000).toISOString(),
      priceQuote: priceFromSqrt(l.book.sqrtP, qm.decimals),
      floorPriceQuote: l.book.sqrtF === 0n ? null : priceFromSqrt(l.book.sqrtF, qm.decimals),
      marketCapQuote: l.display.marketCap === null ? null : formatUnits(l.display.marketCap, qm.decimals),
      liquidityQuote: l.bidMoney === null ? null : formatUnits(l.bidMoney, qm.decimals),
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

  async balance(owner: string, token: string): Promise<bigint> {
    if (token.toLowerCase() === NATIVE) return this.pub.getBalance({ address: owner as Hex });
    return this.pub.readContract({ address: token as Hex, abi: erc20Abi, functionName: "balanceOf", args: [owner as Hex] });
  }

  /** Simulate each call (eth_estimateGas), then sign, send and wait for its receipt, in order. */
  async signAndSend(tx: EvmTx): Promise<{ hash: string; status: string; gasUsed: string }[]> {
    if (!this.wallet || !this.account) throw new Error("no EVM key: set FLOOR_EVM_PRIVATE_KEY");
    const out: { hash: string; status: string; gasUsed: string }[] = [];
    for (const c of tx.calls) {
      let gas: bigint;
      try {
        gas = await this.pub.estimateGas({ account: this.account.address, to: c.to as Hex, data: c.data as Hex, value: c.value });
      } catch (e) {
        throw evmError(e, `simulation of the call to ${c.to} failed`);
      }
      const hash = await this.wallet.sendTransaction({ account: this.account, chain: this.viemChain, to: c.to as Hex, data: c.data as Hex, value: c.value, gas: (gas * 12n) / 10n });
      const rc = await this.pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
      out.push({ hash, status: rc.status, gasUsed: rc.gasUsed.toString() });
      if (rc.status !== "success") throw new Error(`transaction ${hash} reverted (${out.length} of ${tx.calls.length} sent)`);
    }
    return out;
  }

  async txStatus(hash: string): Promise<Record<string, unknown>> {
    try {
      const rc = await this.pub.getTransactionReceipt({ hash: hash as Hex });
      return { hash, status: rc.status, block: rc.blockNumber.toString(), gasUsed: rc.gasUsed.toString() };
    } catch {
      return { hash, status: "pending or unknown" };
    }
  }
}

const first = (r: unknown): bigint => {
  if (typeof r === "bigint") return r;
  const o = r as Record<string, unknown>;
  const v = o["0"] ?? Object.values(o)[0];
  if (typeof v !== "bigint") throw new Error(`unexpected view result ${String(r)}`);
  return v;
};

/** Find revert data anywhere in a viem error chain and decode it as a FLOOR error. */
export function evmError(e: unknown, what?: string): Error {
  let x: unknown = e;
  for (let i = 0; i < 8 && x && typeof x === "object"; i++) {
    const o = x as { data?: unknown; cause?: unknown };
    const d = typeof o.data === "string" ? o.data : typeof (o.data as { data?: unknown } | undefined)?.data === "string" ? (o.data as { data: string }).data : null;
    if (d && /^0x[0-9a-fA-F]{8,}$/.test(d)) {
      const fe = decodeEvmProgramError({ data: d }) ?? decodeEvmProgramError(d);
      if (fe) return new Error(`${what ? `${what}: ` : ""}${fe.code}${fe.errorName ? ` (${fe.errorName})` : ""}${fe.args ? ` ${JSON.stringify(fe.args, (_k, v) => (typeof v === "bigint" ? v.toString() : v))}` : ""}`);
    }
    x = o.cause;
  }
  const msg = e instanceof Error ? ((e as { shortMessage?: string }).shortMessage ?? e.message) : String(e);
  return new Error(`${what ? `${what}: ` : ""}${msg}`);
}

export type { EvmCall };
