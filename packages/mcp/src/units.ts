// Whole-unit decimal strings <-> base-unit bigints, and price formatting. Never through floating point.

export function parseUnits(amount: string, decimals: number): bigint {
  const s = amount.trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(`amount "${amount}": a plain decimal number such as 1.5`);
  const [whole, frac = ""] = s.split(".");
  if (frac.length > decimals) throw new Error(`amount "${amount}": at most ${decimals} decimals`);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, "0") || "0");
}

export function formatUnits(v: bigint, decimals: number): string {
  const neg = v < 0n;
  const a = neg ? -v : v;
  const d = 10n ** BigInt(decimals);
  const whole = a / d;
  const frac = (a % d).toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
}

/** A Q64.64 price in quote base units per token base unit, as whole quote per whole token. */
export function priceFromX64(x64: bigint, quoteDecimals: number, tokenDecimals: number): string {
  if (x64 === 0n) return "0";
  const scaled = (x64 * 10n ** BigInt(tokenDecimals) * 10n ** 18n) >> 64n; // whole-token price in quote base units, 18 extra digits
  return sig(formatUnits(scaled, quoteDecimals + 18));
}

/** A Q?.72 square-root price (sqrtP / sqrtF) as whole quote per whole token. 0 = none yet. */
export function priceFromSqrt(sqrt: bigint, quoteDecimals: number): string {
  if (sqrt === 0n) return "0";
  const scaled = (sqrt * sqrt * 10n ** 6n * 10n ** 18n) >> 144n;
  return sig(formatUnits(scaled, quoteDecimals + 18));
}

/**
 * Where a launch stands. Bonding is the opening window; then it trades in the Accumulation Phase and has a Floor price.
 * A launch past Bonding with no Floor price has left that phase.
 */
export function phaseOf(bonded: boolean, sqrtFloor: bigint): string {
  return !bonded ? "bonding" : sqrtFloor > 0n ? "accumulation" : "after accumulation (no Floor price)";
}

/** The SDK's fee rates (parts per million of the quote amount) as percentages, with their total. */
export function feePercents(r: { backing: number; team: number; platform: number; floorToken: number; holder: number }): Record<string, string> {
  const ppm = { backing: r.backing, team: r.team, platform: r.platform, floor: r.floorToken, holder: r.holder };
  const total = Object.values(ppm).reduce((a, x) => a + x, 0);
  return Object.fromEntries(Object.entries({ ...ppm, total }).map(([k, x]) => [k, `${formatUnits(BigInt(x), 4)}%`]));
}

/** Trim to 10 significant digits, enough for display. */
function sig(s: string): string {
  const [w, f = ""] = s.split(".");
  const keep = w !== "0" ? Math.max(0, 10 - w.length) : f.match(/^0*/)![0].length + 10;
  const frac = f.slice(0, keep).replace(/0+$/, "");
  return frac ? `${w}.${frac}` : w;
}

/** JSON with bigints as strings. */
export function json(v: unknown): string {
  return JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x instanceof Uint8Array ? Buffer.from(x).toString("hex") : x), 2);
}
