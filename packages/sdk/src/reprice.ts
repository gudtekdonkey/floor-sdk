

export const REPRICE_WAD = 10n ** 18n;

export interface RepriceKnobs { minDriftBps: number; maxMoveBps: number; explainBps: number; agreeBps: number }
export const REPRICE_DEFAULTS: Readonly<RepriceKnobs> = Object.freeze({ minDriftBps: 200, maxMoveBps: 2500, explainBps: 1500, agreeBps: 300 });

export interface PriceSources { from: string[]; spread_bps?: number | string }

export interface RepriceEntry { enabled: boolean; decimals: number; usdCentsX64: bigint; createFee: bigint }

export interface RepriceQuote { symbol: string; address: string }

export type RepriceBasis = "small move" | "multiplier" | "two sources";

export interface RepriceUpdate {
  symbol: string; address: string; enabled: boolean; decimals: number;
  usd_cents_x64: string; create_fee: string;
  from_usd: number; to_usd: number; drift_bps: number; from_fee: string;
  multiplier: number | null; basis: RepriceBasis;
}
export interface RepriceSkipped { symbol: string; address: string; why: string }

export interface RepriceArgs extends Partial<RepriceKnobs> {
  quotes: readonly RepriceQuote[];

  prices: Readonly<Record<string, string | number | null | undefined>>;

  sources?: Readonly<Record<string, PriceSources | undefined>> | null;

  read: (address: string) => Promise<RepriceEntry | null>;

  multiplier?: (address: string) => Promise<bigint | null>;

  feeUsdCents: number | bigint;

  keyOf?: (address: string) => string;
}

export function usdToCentsX64(usd: string): bigint {
  if (!/^\d+(\.\d+)?$/.test(usd)) throw new RangeError(`usd price "${usd}" is not a decimal number`);
  const [i, f = ""] = usd.split(".");
  const x = ((BigInt(i! + f) * 100n) << 64n) / 10n ** BigInt(f.length);
  if (x === 0n) throw new RangeError(`usd price "${usd}" rounds to 0`);
  if (x >= 1n << 128n) throw new RangeError(`usd price "${usd}" overflows u128`);
  return x;
}

export function createFeeFor(usdCents: number | bigint, usdCentsX64: bigint, decimals: number): bigint {
  if (usdCentsX64 <= 0n) throw new RangeError("usdCentsX64 must be positive");
  const n = (BigInt(usdCents) * 10n ** BigInt(decimals)) << 64n;
  return (n + usdCentsX64 - 1n) / usdCentsX64;
}

export function moveBps(from: bigint, to: bigint): number {
  if (from === 0n) return 0;
  const d = to > from ? to - from : from - to;
  return Number((d * 10_000n) / from);
}

export const centsX64ToUsd = (x: bigint): number => Number((x * 1_000_000n) >> 64n) / 100_000_000;

export function twoSourcesAgree(src: PriceSources | null | undefined, agreeBps: number = REPRICE_DEFAULTS.agreeBps): boolean {
  if (!src || !Array.isArray(src.from)) return false;
  const spread = Number(src.spread_bps);
  return src.from.includes("pyth") && src.from.includes("coingecko") && Number.isFinite(spread) && spread >= 0 && spread <= agreeBps;
}

export async function repriceRows(a: RepriceArgs): Promise<{ update: RepriceUpdate[]; skipped: RepriceSkipped[] }> {
  const { minDriftBps, maxMoveBps, explainBps, agreeBps } = {
    ...REPRICE_DEFAULTS,
    ...Object.fromEntries(Object.entries({ minDriftBps: a.minDriftBps, maxMoveBps: a.maxMoveBps, explainBps: a.explainBps, agreeBps: a.agreeBps }).filter(([, v]) => v !== undefined)),
  } as RepriceKnobs;
  const keyOf = a.keyOf ?? ((x: string) => x);
  const multiplier = a.multiplier ?? (async () => null);
  const update: RepriceUpdate[] = []; const skipped: RepriceSkipped[] = [];
  for (const q of a.quotes) {
    const { symbol, address } = q;
    const k = keyOf(address);
    const usd = a.prices[k];
    if (usd === undefined || usd === null) { skipped.push({ symbol, address, why: "no price now (run again later)" }); continue; }
    let x64: bigint;
    try { x64 = usdToCentsX64(String(usd)); } catch (e) { skipped.push({ symbol, address, why: `bad price: ${(e as Error).message}` }); continue; }
    const e = await a.read(address);
    if (!e) { skipped.push({ symbol, address, why: "not listed" }); continue; }
    const fee = createFeeFor(a.feeUsdCents, x64, e.decimals);
    const drift = moveBps(e.usdCentsX64, x64);
    if (drift <= minDriftBps && moveBps(e.createFee, fee) <= minDriftBps) { skipped.push({ symbol, address, why: "within" }); continue; }
    let m: bigint | null = null; let basis: RepriceBasis = "small move";
    if (drift > maxMoveBps) {
      m = await multiplier(address);
      const explained = m !== null && e.usdCentsX64 > 0n && moveBps((e.usdCentsX64 * m) / REPRICE_WAD, x64) <= explainBps;
      const src = a.sources?.[k] ?? null;
      if (explained) basis = "multiplier";
      else if (twoSourcesAgree(src, agreeBps)) basis = "two sources";
      else {
        const one = src && Array.isArray(src.from)
          ? ` (sources: ${src.from.join(" + ") || "none"}${src.spread_bps !== undefined ? `, ${(Number(src.spread_bps) / 100).toFixed(2)} % apart` : ""})`
          : a.sources ? " (no source record)" : " (no sources file)";
        skipped.push({ symbol, address, why: `moved ${(drift / 100).toFixed(2)} %; the multiplier ${m === null ? "(unread)" : (Number(m) / 1e18).toString()} does not explain it and Pyth + CoinGecko do not both confirm it${one}: check by hand` });
        continue;
      }
    }
    update.push({
      symbol, address, enabled: e.enabled, decimals: e.decimals,
      usd_cents_x64: x64.toString(), create_fee: fee.toString(),
      from_usd: centsX64ToUsd(e.usdCentsX64), to_usd: centsX64ToUsd(x64), drift_bps: drift,
      from_fee: e.createFee.toString(), multiplier: m === null ? null : Number(m) / 1e18, basis,
    });
  }
  return { update, skipped };
}

export function skippedTally(skipped: readonly RepriceSkipped[]): Record<string, number> {
  const t: Record<string, number> = {};
  for (const s of skipped) {
    const why = s.why.startsWith("moved") ? "a big move neither the multiplier nor two sources confirm" : s.why;
    t[why] = (t[why] ?? 0) + 1;
  }
  return t;
}
