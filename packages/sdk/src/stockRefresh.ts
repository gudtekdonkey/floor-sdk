

import type { RegistryPrice } from "./registryPrice.ts";

export const STOCK_REFRESH_URL = "https://floor.supply/api/quote-refresh";

export const STOCK_FRESH_S = 43_200n;

export const STOCK_WAIT_MS = 45_000;
export const STOCK_POLL_MS = 3_000;

export const STOCK_ASK_TIMEOUT_MS = 100_000;

export const STOCK_REFRESH_STATUSES = ["fresh", "within", "written", "cooldown", "no_price", "not_stock", "unavailable", "limited"] as const;
export type StockRefreshStatus = (typeof STOCK_REFRESH_STATUSES)[number];

export interface StockRefreshAnswer {
  status: StockRefreshStatus;
  updatedAt: bigint | null;
  priceUsd: string | null;
}

export const FLOOR_SITE_NETWORK = {
  solana: "sol",
  ethereum: "eth",
  base: "base",
  bsc: "bsc",
  arbitrum: "arb",
  arc: "arc",
  robinhood: "rh",
  hyperevm: "hyper",
  elysium: "elysium",
} as const satisfies Record<string, string>;

export function decodeStockRefreshAnswer(j: unknown): StockRefreshAnswer | null {
  if (j === null || typeof j !== "object") return null;
  const o = j as Record<string, unknown>;
  if (typeof o.status !== "string" || !(STOCK_REFRESH_STATUSES as readonly string[]).includes(o.status)) return null;
  const at = o.updatedAt;
  const updatedAt = typeof at === "number" && Number.isSafeInteger(at) && at >= 0 ? BigInt(at) : null;
  const priceUsd = typeof o.priceUsd === "string" && o.priceUsd.length <= 40 ? o.priceUsd : null;
  return { status: o.status as StockRefreshStatus, updatedAt, priceUsd };
}

export type StockRefreshFetch = (
  url: string,
  init: { method: "POST"; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<{ status: number; json(): Promise<unknown> }>;

export async function askStockRefresh(p: { chain: string; quote: string; url?: string; fetch?: StockRefreshFetch; timeoutMs?: number }): Promise<StockRefreshAnswer | null> {
  const network = (FLOOR_SITE_NETWORK as Record<string, string>)[p.chain];
  const f = p.fetch ?? (globalThis.fetch as unknown as StockRefreshFetch | undefined);
  if (network === undefined || typeof f !== "function") return null;
  try {
    const signal = typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(p.timeoutMs ?? STOCK_ASK_TIMEOUT_MS) : undefined;
    const res = await f(p.url ?? STOCK_REFRESH_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chain: network, quote: p.quote }),
      ...(signal ? { signal } : {}),
    });
    if (res.status !== 200) return null;
    return decodeStockRefreshAnswer(await res.json());
  } catch {
    return null;
  }
}

export interface StockRefreshOutcome {
  entry: RegistryPrice;

  status: StockRefreshStatus | "skip" | "none";

  moved: boolean;
}

const LATE: unique symbol = Symbol("late");

async function settled<T>(f: () => Promise<T>, ms: number): Promise<T | null | typeof LATE> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<typeof LATE>((r) => (timer = setTimeout(() => r(LATE), Math.max(0, ms))));
    return await Promise.race([Promise.resolve().then(f), late]);
  } catch {
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function refreshStockPrice(p: {
  chain: string;
  quote: string;

  entry: RegistryPrice;

  readEntry: () => Promise<RegistryPrice | null>;

  ask?: () => Promise<StockRefreshAnswer | null>;
  url?: string;
  fetch?: StockRefreshFetch;

  nowMs?: () => number;
  sleep?: (ms: number) => Promise<void>;
}): Promise<StockRefreshOutcome> {
  const nowMs = p.nowMs ?? (() => Date.now());
  const sleep = p.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const given = p.entry;
  const keep = (status: StockRefreshOutcome["status"]): StockRefreshOutcome => ({ entry: given, status, moved: false });
  const nowS = BigInt(Math.floor(nowMs() / 1000));
  if (nowS <= given.updatedAt + STOCK_FRESH_S) return keep("skip");
  const ask = p.ask ?? (() => askStockRefresh({ chain: p.chain, quote: p.quote, url: p.url, fetch: p.fetch }));
  const a = await settled(ask, STOCK_ASK_TIMEOUT_MS);
  if (a === null || a === undefined || a === LATE) return keep("none");
  let target: bigint | null;
  if (a.status === "written") target = a.updatedAt;
  else if (a.status === "cooldown") target = null;
  else if ((a.status === "fresh" || a.status === "within") && a.updatedAt !== null && a.updatedAt > given.updatedAt) target = a.updatedAt;
  else return keep(a.status);
  const until = nowMs() + STOCK_WAIT_MS;
  let seen: RegistryPrice | null = null;
  for (let reads = 0; reads <= Math.ceil(STOCK_WAIT_MS / STOCK_POLL_MS); reads++) {
    const e = await settled(p.readEntry, until - nowMs());
    if (e === LATE) break;
    if (e !== null && e !== undefined && e.usdCentsX64 > 0n && e.updatedAt > given.updatedAt && (seen === null || e.updatedAt >= seen.updatedAt)) seen = e;
    if (seen !== null && (target === null || seen.updatedAt >= target)) break;
    if (nowMs() >= until) break;
    await sleep(STOCK_POLL_MS);
  }
  return seen === null ? keep(a.status) : { entry: seen, status: a.status, moved: true };
}
