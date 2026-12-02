

export const WAD = 10n ** 18n;

export const SCALED_UI_AMOUNT_EXTENSION = 25;

export interface ScaledUiConfig {
  multiplierWad: bigint;
  newMultiplierWad: bigint;
  newMultiplierEffectiveTs: bigint;
}

export type QuoteUnit = "raw" | "displayed";

export const PARTNER_QUOTE_UNIT = {
  coingecko: "displayed",
  dexscreener: "raw",
  geckoterminal: "raw",
  defillama: "raw",
  jupiter: "raw",
  kyberswap: "raw",
  velora: "raw",
} as const satisfies Record<string, QuoteUnit>;

export const COINGECKO_RAW_SCALED_CHAINS: ReadonlySet<string> = new Set(["base"]);

export function coinGeckoQuoteUnit(chain: string): QuoteUnit {
  return COINGECKO_RAW_SCALED_CHAINS.has(chain) ? "raw" : PARTNER_QUOTE_UNIT.coingecko;
}

export function f64ToWad(data: Uint8Array, off: number): bigint | null {
  if (off < 0 || off + 8 > data.length) return null;
  const bits = new DataView(data.buffer, data.byteOffset, data.byteLength).getBigUint64(off, true);
  if (bits >> 63n) return null;
  const exp = (bits >> 52n) & 0x7ffn;
  if (exp === 0n || exp === 0x7ffn) return null;
  const m = (bits & ((1n << 52n) - 1n)) | (1n << 52n);
  const e = exp - 1075n;
  const v = e >= 0n ? (m * WAD) << e : (m * WAD) >> -e;
  return v > 0n ? v : null;
}

export function decodeScaledUiConfig(data: Uint8Array | null | undefined): ScaledUiConfig | null {
  if (!data || data.length < 166 || data[165] !== 1) return null;
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let o = 166; o + 4 <= data.length; ) {
    const type = dv.getUint16(o, true);
    const len = dv.getUint16(o + 2, true);
    if (type === 0 && len === 0) break;
    if (type === SCALED_UI_AMOUNT_EXTENSION && len >= 56 && o + 4 + 56 <= data.length) {
      const v = o + 4;
      const multiplierWad = f64ToWad(data, v + 32);
      const newMultiplierWad = f64ToWad(data, v + 48);
      if (multiplierWad === null || newMultiplierWad === null) return null;
      return { multiplierWad, newMultiplierWad, newMultiplierEffectiveTs: dv.getBigInt64(v + 40, true) };
    }
    o += 4 + len;
  }
  return null;
}

export const uiMultiplierConfig = (wad: bigint): ScaledUiConfig | null => (wad > 0n ? { multiplierWad: wad, newMultiplierWad: wad, newMultiplierEffectiveTs: 0n } : null);

export const UI_MULTIPLIER_SELECTOR = "0xa60bf13d";

export function decodeUiMultiplier(hex: string | null | undefined): ScaledUiConfig | null {
  const m = /^0x([0-9a-fA-F]{64})/.exec(String(hex ?? ""));
  return m === null ? null : uiMultiplierConfig(BigInt("0x" + m[1]));
}

export const multiplierAt = (c: ScaledUiConfig, ts: bigint): bigint => (ts >= c.newMultiplierEffectiveTs ? c.newMultiplierWad : c.multiplierWad);

export type ScaledUiHistory = readonly ScaledUiConfig[];

export function multiplierIn(h: ScaledUiHistory, ts: bigint): bigint | null {
  if (h.length === 0) return null;
  for (const c of h) if (ts < c.newMultiplierEffectiveTs) return c.multiplierWad;
  return h[h.length - 1]!.newMultiplierWad;
}

const sameConfig = (a: ScaledUiConfig, b: ScaledUiConfig): boolean =>
  a.multiplierWad === b.multiplierWad && a.newMultiplierWad === b.newMultiplierWad && a.newMultiplierEffectiveTs === b.newMultiplierEffectiveTs;

export function noteScaledUi(h: ScaledUiHistory, c: ScaledUiConfig | null, nowS: bigint, lastReadS?: bigint): ScaledUiHistory {
  if (c === null) return h;
  if (h.length === 0) return [c];
  if (sameConfig(h[h.length - 1]!, c)) return h;
  const { multiplierWad: m, newMultiplierWad: n } = c;
  const at = c.newMultiplierEffectiveTs;
  const scheduled = m !== n && at > 0n;

  let cut = at > 0n && at < nowS ? at : nowS;

  if (lastReadS !== undefined && cut <= lastReadS && lastReadS < nowS) cut = lastReadS + 1n;
  const kept = h.filter((x) => x.newMultiplierEffectiveTs < cut);
  const last = kept[kept.length - 1];
  const was = last === undefined ? h[0]!.multiplierWad : last.newMultiplierWad;
  const out: ScaledUiConfig[] = [...kept];
  const after = (t: bigint): bigint => (last !== undefined && t < last.newMultiplierEffectiveTs ? last.newMultiplierEffectiveTs : t);
  if (scheduled) {
    if (was !== m) out.push({ multiplierWad: was, newMultiplierWad: m, newMultiplierEffectiveTs: after(cut) });
    out.push(at < cut ? { ...c, newMultiplierEffectiveTs: cut } : c);
  } else if (was !== n) {
    out.push({ multiplierWad: was, newMultiplierWad: n, newMultiplierEffectiveTs: after(cut) });
  } else if (out.length === 0) {
    out.push(c);
  }
  return out.length === h.length && out.every((x, i) => sameConfig(x, h[i]!)) ? h : out;
}

export const quoteToDisplayed = (raw: bigint, wad: bigint): bigint => (raw * wad) / WAD;

export function quoteToRaw(displayed: bigint, wad: bigint): bigint {
  if (wad <= 0n) throw new RangeError("a multiplier must be > 0");
  return (displayed * WAD) / wad;
}

export const usdPerRawFromDisplayed = (usdPerDisplayed: bigint, wad: bigint): bigint => (usdPerDisplayed * wad) / WAD;

export function usdPerDisplayedFromRaw(usdPerRaw: bigint, wad: bigint): bigint {
  if (wad <= 0n) throw new RangeError("a multiplier must be > 0");
  return (usdPerRaw * WAD) / wad;
}
