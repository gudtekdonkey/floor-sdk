

import { KIND_SALE_BAND, KIND_TAIL, RANGES_MAX, rangeIsFlat } from "./book.ts";
import type { Book, Range } from "./book.ts";
import { moneyBetween, liquidityForTokens, tokensBetween } from "./sqrt.ts";
import type { Sqrt } from "./sqrt.ts";
import { UP, DOWN, U64_MAX, mulDiv } from "./wide.ts";

export const RECYCLE_TAIL_PIECES_MAX = 8;

export const RECYCLE_OFF = 0;

export const RECYCLE_STACKS = 2;

export const RECYCLE_MIN_ASK = 1_000_000n;

export interface Recycled { tokens: bigint; kept: bigint; ranges: number }

export const fOwnTokens = (b: Book): bigint => b.floorTokens - b.ckFloorTokens;

export const recycleModeOf = (byte: number): number => (byte === RECYCLE_STACKS ? RECYCLE_STACKS : RECYCLE_OFF);

function eligible(b: Book, i: number): boolean {
  const r = b.ranges[i];
  return r.kind === KIND_SALE_BAND && r.askLeft >= RECYCLE_MIN_ASK && r.askLeft === r.tokens && r.sqrtA >= b.sqrtLMax;
}

export function tailPieces(b: Book): number {
  let n = 0;
  for (let i = b.nRanges - 1; i >= 0 && b.ranges[i].kind === KIND_TAIL; i--) n++;
  return n;
}

const tailUntouched = (b: Book, i: number): boolean => {
  const r = b.ranges[i];
  return r.kind === KIND_TAIL && r.askLeft >= RECYCLE_MIN_ASK && r.askLeft === r.tokens && r.sqrtA >= b.sqrtLMax;
};

export function splitTail(b: Book, i: number, d: bigint): boolean {
  const n = b.nRanges;
  const r = b.ranges[i];
  const lm = b.sqrtLMax;
  if (i + 1 !== n || n >= RANGES_MAX || tailPieces(b) >= RECYCLE_TAIL_PIECES_MAX || r.kind !== KIND_TAIL || r.back !== 0n || r.place !== 0n) return false;
  if (!(r.sqrtA < lm && lm < r.sqrtB) || r.askLeft < RECYCLE_MIN_ASK || d < RECYCLE_MIN_ASK) return false;
  const l = liquidityForTokens(r.sqrtA, r.sqrtB, r.tokens);
  if (l === null) return false;
  const lo = tokensBetween(l, r.sqrtA, lm, DOWN);
  if (lo === null || lo > U64_MAX || lo === 0n) return false;
  const up = r.askLeft + d;
  if (up > U64_MAX) return false;
  const lUp = liquidityForTokens(lm, r.sqrtB, up);
  if (lUp === null || moneyBetween(lUp, lm, r.sqrtB, UP) === null) return false;
  const lLo = liquidityForTokens(r.sqrtA, lm, lo);
  if (lLo === null || lLo > l) return false;
  b.ranges[i] = { ...r, sqrtB: lm, tokens: lo, askLeft: 0n };
  b.ranges[n] = { ...r, sqrtA: lm, tokens: up, askLeft: up };
  b.nRanges++;
  return true;
}

function toTail(b: Book, own: bigint): Recycled {
  const n = b.nRanges;
  let found = -1;
  for (let i = 0; i < n; i++) if (tailUntouched(b, i)) { found = i; break; }
  if (found >= 0) {
    const g = deepen(b.ranges[found], b.sqrtLMax, own);
    if (g !== null) {
      b.ranges[found].tokens = g[0];
      b.ranges[found].askLeft = g[1];
      b.floorTokens -= own;
      return { tokens: own, kept: 0n, ranges: 1 };
    }
  } else if (n > 0 && splitTail(b, n - 1, own)) {
    b.floorTokens -= own;
    return { tokens: own, kept: 0n, ranges: 1 };
  }
  return { tokens: 0n, kept: own, ranges: 0 };
}

export function deepen(r: Range, lMax: Sqrt, d: bigint): [bigint, bigint] | null {
  if (d === 0n) return [r.tokens, r.askLeft];
  if (r.askLeft === 0n) return null;
  const ask = r.askLeft + d;
  if (ask > U64_MAX) return null;
  if (rangeIsFlat(r)) {
    const t = r.tokens + d;
    return t > U64_MAX ? null : [t, ask];
  }
  const grow = mulDiv(r.tokens, d, r.askLeft, UP);
  if (grow === null) return null;
  const tokens = r.tokens + grow;
  if (tokens > U64_MAX) return null;
  const l = liquidityForTokens(r.sqrtA, r.sqrtB, tokens);
  if (l === null) return null;
  const lo = r.sqrtA > lMax ? r.sqrtA : lMax;
  if (moneyBetween(l, lo < r.sqrtB ? lo : r.sqrtB, r.sqrtB, UP) === null) return null;
  return [tokens, ask];
}

export function recycle(b: Book, mode: number): Recycled {
  const none: Recycled = { tokens: 0n, kept: 0n, ranges: 0 };
  if (mode !== RECYCLE_STACKS || !b.accumulating) return none;
  const own = fOwnTokens(b);
  if (own === 0n) return none;
  const n = b.nRanges;
  let total = 0n;
  for (let i = 0; i < n; i++) if (eligible(b, i)) total += b.ranges[i].askLeft;
  if (total === 0n) return toTail(b, own);
  const share = (i: number): bigint => mulDiv(own, b.ranges[i].askLeft, total, DOWN) ?? 0n;
  let floored = 0n;
  for (let i = 0; i < n; i++) if (eligible(b, i)) floored += share(i);
  let rest = own - floored;
  let placed = 0n;
  let ranges = 0;
  for (let i = 0; i < n; i++) {
    if (!eligible(b, i)) continue;
    const d = share(i) + rest;
    rest = 0n;
    if (d === 0n) continue;
    const g = deepen(b.ranges[i], b.sqrtLMax, d);
    if (g !== null) {
      b.ranges[i].tokens = g[0];
      b.ranges[i].askLeft = g[1];
      placed += d;
      ranges++;
    }
  }
  b.floorTokens -= placed;
  return { tokens: placed, kept: own - placed, ranges };
}
