

export const STOCK_REFRESH_URL = "https://floor.supply/api/quote-refresh";

export const STOCK_FRESH_S = 43_200n;

export const STOCK_WAIT_MS = 45_000;
export const STOCK_POLL_MS = 3_000;

export const STOCK_ASK_TIMEOUT_MS = 100_000;

export const STOCK_REFRESH_STATUSES = ["fresh", "within", "written", "cooldown", "no_price", "not_stock", "unavailable", "limited"]         ;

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
}                                          ;

export function decodeStockRefreshAnswer(j         )                            {
  if (j === null || typeof j !== "object") return null;
  const o = j                           ;
  if (typeof o.status !== "string" || !(STOCK_REFRESH_STATUSES                     ).includes(o.status)) return null;
  const at = o.updatedAt;
  const updatedAt = typeof at === "number" && Number.isSafeInteger(at) && at >= 0 ? BigInt(at) : null;
  const priceUsd = typeof o.priceUsd === "string" && o.priceUsd.length <= 40 ? o.priceUsd : null;
  return { status: o.status                      , updatedAt, priceUsd };
}

export async function askStockRefresh(p                                                                                               )                                     {
  const network = (FLOOR_SITE_NETWORK                          )[p.chain];
  const f = p.fetch ?? (globalThis.fetch                                            );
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

                     

const LATE                = Symbol("late");

async function settled   (f                  , ms        )                                  {
  let timer                                           ;
  try {
    const late = new Promise             ((r) => (timer = setTimeout(() => r(LATE), Math.max(0, ms))));
    return await Promise.race([Promise.resolve().then(f), late]);
  } catch {
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function refreshStockPrice(p

 )                               {
  const nowMs = p.nowMs ?? (() => Date.now());
  const sleep = p.sleep ?? ((ms        ) => new Promise      ((r) => setTimeout(r, ms)));
  const given = p.entry;
  const keep = (status                               )                      => ({ entry: given, status, moved: false });
  const nowS = BigInt(Math.floor(nowMs() / 1000));
  if (nowS <= given.updatedAt + STOCK_FRESH_S) return keep("skip");
  const ask = p.ask ?? (() => askStockRefresh({ chain: p.chain, quote: p.quote, url: p.url, fetch: p.fetch }));
  const a = await settled(ask, STOCK_ASK_TIMEOUT_MS);
  if (a === null || a === undefined || a === LATE) return keep("none");
  let target               ;
  if (a.status === "written") target = a.updatedAt;
  else if (a.status === "cooldown") target = null;
  else if ((a.status === "fresh" || a.status === "within") && a.updatedAt !== null && a.updatedAt > given.updatedAt) target = a.updatedAt;
  else return keep(a.status);
  const until = nowMs() + STOCK_WAIT_MS;
  let seen                       = null;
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
