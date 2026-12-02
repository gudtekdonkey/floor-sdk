

export const REPRICE_WAD = 10n ** 18n;

export const REPRICE_DEFAULTS                         = Object.freeze({ minDriftBps: 200, maxMoveBps: 2500, explainBps: 1500, agreeBps: 300 });

export function usdToCentsX64(usd        )         {
  if (!/^\d+(\.\d+)?$/.test(usd)) throw new RangeError(`usd price "${usd}" is not a decimal number`);
  const [i, f = ""] = usd.split(".");
  const x = ((BigInt(i  + f) * 100n) << 64n) / 10n ** BigInt(f.length);
  if (x === 0n) throw new RangeError(`usd price "${usd}" rounds to 0`);
  if (x >= 1n << 128n) throw new RangeError(`usd price "${usd}" overflows u128`);
  return x;
}

export function createFeeFor(usdCents                 , usdCentsX64        , decimals        )         {
  if (usdCentsX64 <= 0n) throw new RangeError("usdCentsX64 must be positive");
  const n = (BigInt(usdCents) * 10n ** BigInt(decimals)) << 64n;
  return (n + usdCentsX64 - 1n) / usdCentsX64;
}

export function moveBps(from        , to        )         {
  if (from === 0n) return 0;
  const d = to > from ? to - from : from - to;
  return Number((d * 10_000n) / from);
}

export const centsX64ToUsd = (x        )         => Number((x * 1_000_000n) >> 64n) / 100_000_000;

export function twoSourcesAgree(src                                 , agreeBps         = REPRICE_DEFAULTS.agreeBps)          {
  if (!src || !Array.isArray(src.from)) return false;
  const spread = Number(src.spread_bps);
  return src.from.includes("pyth") && src.from.includes("coingecko") && Number.isFinite(spread) && spread >= 0 && spread <= agreeBps;
}

export async function repriceRows(a             )                                                                  {
  const { minDriftBps, maxMoveBps, explainBps, agreeBps } = {
    ...REPRICE_DEFAULTS,
    ...Object.fromEntries(Object.entries({ minDriftBps: a.minDriftBps, maxMoveBps: a.maxMoveBps, explainBps: a.explainBps, agreeBps: a.agreeBps }).filter(([, v]) => v !== undefined)),
  }                ;
  const keyOf = a.keyOf ?? ((x        ) => x);
  const multiplier = a.multiplier ?? (async () => null);
  const update                  = []; const skipped                   = [];
  for (const q of a.quotes) {
    const { symbol, address } = q;
    const k = keyOf(address);
    const usd = a.prices[k];
    if (usd === undefined || usd === null) { skipped.push({ symbol, address, why: "no price now (run again later)" }); continue; }
    let x64        ;
    try { x64 = usdToCentsX64(String(usd)); } catch (e) { skipped.push({ symbol, address, why: `bad price: ${(e         ).message}` }); continue; }
    const e = await a.read(address);
    if (!e) { skipped.push({ symbol, address, why: "not listed" }); continue; }
    const fee = createFeeFor(a.feeUsdCents, x64, e.decimals);
    const drift = moveBps(e.usdCentsX64, x64);
    if (drift <= minDriftBps && moveBps(e.createFee, fee) <= minDriftBps) { skipped.push({ symbol, address, why: "within" }); continue; }
    let m                = null; let basis               = "small move";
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

export function skippedTally(skipped                           )                         {
  const t                         = {};
  for (const s of skipped) {
    const why = s.why.startsWith("moved") ? "a big move neither the multiplier nor two sources confirm" : s.why;
    t[why] = (t[why] ?? 0) + 1;
  }
  return t;
}
