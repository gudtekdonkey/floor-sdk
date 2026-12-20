

import { DOWN, UP, U64_MAX, U128_MAX, mulDiv } from "./wide.ts";
import { SQRT_TAIL_END, liquidityForTokens, moneyBetween, tokensBetween } from "./sqrt.ts";
import type { Sqrt } from "./sqrt.ts";
import { shareSplit } from "./split.ts";

export const TS_TEAM_MAX_BPS = 500;
export const TS_HOLDERS_MIN_BPS = 2_000;
export const TS_PPM = 1_000_000;

export const TS_MAX = 4;

export const TS_ERRORS = ["Zero", "Overflow", "Terms", "Locked", "Range", "OutsideTail", "BelowPrice", "BelowFloorCost", "Rate"] as const;
export type TsErrorName = (typeof TS_ERRORS)[number] | "Full";

export class TsError extends Error {
  readonly tsError: TsErrorName;
  constructor(name: TsErrorName) {
    super(`TailStack: ${name}`);
    this.name = "TsError";
    this.tsError = name;
  }
}
const err = (n: TsErrorName): never => {
  throw new TsError(n);
};

export interface Terms { teamBps: number; holdersBps: number; fBps: number; ckBps: number }
export const noTerms = (): Terms => ({ teamBps: 0, holdersBps: 0, fBps: 0, ckBps: 0 });

export interface TsRange {
  sqrtLo: Sqrt;
  sqrtHi: Sqrt;
  l: bigint;
  placed: bigint;
  sold: bigint;
  sqrtSold: Sqrt;
  terms: Terms;
}
export const emptyTsRange = (): TsRange => ({ sqrtLo: 0n, sqrtHi: 0n, l: 0n, placed: 0n, sold: 0n, sqrtSold: 0n, terms: noTerms() });
export const unsold = (r: TsRange): bigint => r.placed - r.sold;

export interface Sale { tokens: bigint; money: bigint }
export interface Proceeds { f: bigint; c: bigint; k: bigint; platform: bigint; floor: bigint; team: bigint; holders: bigint }
export const noSale = (): Sale => ({ tokens: 0n, money: 0n });
export const noProceeds = (): Proceeds => ({ f: 0n, c: 0n, k: 0n, platform: 0n, floor: 0n, team: 0n, holders: 0n });

export function proceedsTotal(p: Proceeds): bigint {
  const t = p.f + p.c + p.k + p.platform + p.floor + p.team + p.holders;
  return t > U128_MAX ? err("Overflow") : t;
}

export function checkTerms(t: Terms): void {
  const sum = t.teamBps + t.holdersBps + t.fBps + t.ckBps;
  if (t.teamBps > TS_TEAM_MAX_BPS || t.holdersBps < TS_HOLDERS_MIN_BPS || sum !== 10_000) err("Terms");
}

export function place(sqrtLo: Sqrt, sqrtHi: Sqrt, tokens: bigint, terms: Terms, sqrtP: Sqrt, sqrtT0: Sqrt, unlockedFree: bigint): TsRange {
  if (tokens === 0n) err("Zero");
  checkTerms(terms);
  if (tokens > unlockedFree) err("Locked");
  if (sqrtLo >= sqrtHi || sqrtHi > SQRT_TAIL_END) err("Range");
  if (sqrtLo < sqrtT0) err("OutsideTail");
  if (sqrtLo <= sqrtP) err("BelowPrice");
  const l = liquidityForTokens(sqrtLo, sqrtHi, tokens);
  if (l === null) err("Overflow");
  if (l === 0n) err("Zero");
  return { sqrtLo, sqrtHi, l: l as bigint, placed: tokens, sold: 0n, sqrtSold: sqrtLo, terms: { ...terms } };
}

export function fill(r: TsRange, from: Sqrt, to: Sqrt): [Sale, TsRange] {
  if (from > to) err("Range");
  const x = from > r.sqrtSold ? from : r.sqrtSold;
  const y = to < r.sqrtHi ? to : r.sqrtHi;
  if (y <= x) return [noSale(), { ...r, terms: { ...r.terms } }];
  const t = tokensBetween(r.l, x, y, DOWN);
  if (t === null) return err("Overflow");
  const left = unsold(r);
  const tokens = t < left ? t : left;
  const money = moneyBetween(r.l, x, y, UP);
  if (money === null) return err("Overflow");
  return [{ tokens, money }, { ...r, terms: { ...r.terms }, sold: r.sold + tokens, sqrtSold: y }];
}

export const pull = (r: TsRange): bigint => unsold(r);

const ppmUp = (x: bigint, ppm: number): bigint => mulDiv(x, BigInt(ppm), BigInt(TS_PPM), UP) ?? err("Overflow");
const bpsDown = (x: bigint, bps: number): bigint => mulDiv(x, BigInt(bps), 10_000n, DOWN) ?? err("Overflow");

export function split(money: bigint, floorCost: bigint, platformPpm: number, floorPpm: number, terms: Terms, cShareBps: number): Proceeds {
  if (platformPpm + floorPpm > TS_PPM) err("Rate");
  if (money < floorCost) err("BelowFloorCost");
  let left = money - floorCost;
  const mn = (a: bigint, b: bigint) => (a < b ? a : b);
  const platform = mn(ppmUp(money, platformPpm), left);
  left -= platform;
  const floor = mn(ppmUp(money, floorPpm), left);
  left -= floor;
  const team = bpsDown(left, terms.teamBps);
  const fMore = bpsDown(left, terms.fBps);
  const ck = bpsDown(left, terms.ckBps);
  const [c, k] = shareSplit(ck, cShareBps);
  const holders = left - team - fMore - ck;
  return { f: floorCost + fMore, c, k, platform, floor, team, holders };
}

export interface Overlay {
  n: number;
  platformPpm: number;
  floorPpm: number;
  ranges: TsRange[];
  sold: Sale[];
  proceeds: Proceeds[];
}
export const emptyOverlay = (): Overlay => ({
  n: 0, platformPpm: 0, floorPpm: 0,
  ranges: Array.from({ length: TS_MAX }, emptyTsRange), sold: Array.from({ length: TS_MAX }, noSale), proceeds: Array.from({ length: TS_MAX }, noProceeds),
});
export const cloneOverlay = (o: Overlay): Overlay => ({
  ...o,
  ranges: o.ranges.map((r) => ({ ...r, terms: { ...r.terms } })),
  sold: o.sold.map((s) => ({ ...s })),
  proceeds: o.proceeds.map((p) => ({ ...p })),
});

export function assignOverlay(dst: Overlay, src: Overlay): void {
  const c = cloneOverlay(src);
  dst.n = c.n; dst.platformPpm = c.platformPpm; dst.floorPpm = c.floorPpm;
  dst.ranges = c.ranges; dst.sold = c.sold; dst.proceeds = c.proceeds;
}

export const isLive = (r: TsRange): boolean => r.placed > 0n && r.sold < r.placed && r.sqrtSold < r.sqrtHi;

const slots = (o: Overlay): number => Math.min(o.n, TS_MAX);

export function liveAt(o: Overlay, i: number, p: Sqrt): boolean {
  const r = o.ranges[i];
  const a = r.sqrtLo > r.sqrtSold ? r.sqrtLo : r.sqrtSold;
  return i < slots(o) && isLive(r) && a <= p && p < r.sqrtHi;
}

export function nextEdgeAbove(o: Overlay, p: Sqrt): Sqrt | null {
  let best: Sqrt | null = null;
  for (let i = 0; i < slots(o); i++) {
    const r = o.ranges[i];
    if (!isLive(r)) continue;
    const a = r.sqrtLo > r.sqrtSold ? r.sqrtLo : r.sqrtSold;
    const e = a > p ? a : r.sqrtHi > p ? r.sqrtHi : null;
    if (e !== null && (best === null || e < best)) best = e;
  }
  return best;
}

export function startBuy(o: Overlay): void {
  o.sold = Array.from({ length: TS_MAX }, noSale);
  o.proceeds = Array.from({ length: TS_MAX }, noProceeds);
}
export function soldTokens(o: Overlay): bigint {
  const t = o.sold.reduce((a, s) => a + s.tokens, 0n);
  return t > U64_MAX ? err("Overflow") : t;
}
