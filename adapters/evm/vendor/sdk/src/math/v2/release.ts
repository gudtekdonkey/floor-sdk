

import { fail } from "../index.ts";
import { KIND_BONDING, KIND_TAIL, checkBook, rangeIsFlat, rangeLiquidity, sqrtT0 } from "./book.ts";
import { N0 } from "./create.ts";
import { kpotUpgrade, relayPotsAtAccelerate } from "./relay.ts";
import { shareSplit } from "./split.ts";
import type { SplitRow } from "./split.ts";
import type { Book } from "./book.ts";
import { SQRT_TAIL_END, liquidityForTokens, sqrtOfRatio, tokensBetween } from "./sqrt.ts";
import { ath } from "./stackLot.ts";
import type { Sqrt } from "./sqrt.ts";
import { U128_MAX, U64_MAX, UP, isqrt } from "./wide.ts";

export interface Released {
  burned: bigint;
  sqrtCut: Sqrt;
  sqrtT0Before: Sqrt;

  toTail: bigint;

  trimmed: bigint;

  toTeam: bigint;
}

export interface Accelerated {

  fMoney: bigint;
  toC: bigint;
  toK: bigint;

  toTeam: bigint;

  ckToTeam: bigint;
}

export const PUMP_K_CENTS_TOKENS = 30n * 150n * 100n * 1_073_000_000n;

export const TAIL_PUMP_MULT_BPS = 60_000;

export const TAIL_PUMP_MIN_BPS = 25_000;

export const TAIL_TOPUP_MAX_BPS = 1_000n;

export function tailLCap(quoteDecimals: number, quoteUsdCentsX64: bigint, tokenDecimals: number, multBps: number): bigint {
  const e = quoteDecimals + tokenDecimals;
  if (quoteUsdCentsX64 === 0n || e > 38) fail("Overflow");
  const m = BigInt(multBps);
  const a = PUMP_K_CENTS_TOKENS * m * m;
  if (a > U128_MAX) fail("Overflow");
  const n0 = a * 10n ** BigInt(e);
  if (n0 >= 1n << 192n) fail("Overflow");
  return isqrt(((n0 << 64n) / quoteUsdCentsX64) / 100_000_000n);
}

export function lAsk(b: Book, c: Sqrt): bigint {
  let l = 0n;
  for (let i = 0; i < b.nRanges - 1; i++) {
    const r = b.ranges[i];
    if (!rangeIsFlat(r) && r.sqrtA <= c && c <= r.sqrtB) {
      const x = rangeLiquidity(r);
      if (x === null) fail("Overflow");
      if (x > l) l = x;
    }
  }
  return l;
}

export const RELEASE_MIN_SOLD_OF_SUPPLY_BPS = 100n;

export const RELEASE_MIN_SOLD_OF_STACK_BPS = 0n;

export function stackSold(b: Book): [bigint, bigint] {
  let sold = 0n, total = 0n;
  for (let i = 0; i < b.nRanges; i++) {
    const r = b.ranges[i];
    if (r.kind === KIND_BONDING || r.kind === KIND_TAIL) continue;
    if (r.askLeft > r.tokens) fail("Overflow");
    sold += r.tokens - r.askLeft;
    total += r.tokens;
  }
  return [sold, total];
}

export function releaseOpen(sold: bigint, total: bigint): boolean {
  return sold * 10_000n >= RELEASE_MIN_SOLD_OF_SUPPLY_BPS * N0 && sold * 10_000n >= RELEASE_MIN_SOLD_OF_STACK_BPS * total;
}

export function releasePlan(b: Book): Released {
  return plan(b, null);
}

export function releasePlanTrim(b: Book, lCap: bigint, lMin: bigint): Released {
  return plan(b, [lCap, lMin]);
}

const ov = (x: bigint | null): bigint => (x === null ? fail("Overflow") : x);

function plan(b: Book, shape: [bigint, bigint] | null): Released {
  checkBook(b);
  const n = b.nRanges;
  const tail = b.ranges[n - 1];

  const t0 = sqrtT0(b);
  const tailTokens = tail.tokens;
  if (tail.kind !== KIND_TAIL || rangeIsFlat(tail)) fail("SqrtRange");
  if (!b.accumulating || b.ownFees) fail("NothingToRelease");
  const c = b.sqrtP > b.sqrtLMax ? b.sqrtP : b.sqrtLMax;
  if (c > t0) fail("NothingToRelease");
  let unsold = 0n;
  for (let i = 0; i < n - 1; i++) {
    const r = b.ranges[i];
    if (r.askLeft > r.tokens) fail("Overflow");
    unsold += r.askLeft;
    if (unsold > U64_MAX) fail("Overflow");
  }
  if (unsold === 0n) fail("NothingToRelease");

  const [sold, total] = stackSold(b);
  if (!releaseOpen(sold, total)) fail("ReleaseTooEarly");

  let lCap = U128_MAX, lMin = 0n;
  if (shape !== null) {
    const at = lAsk(b, c);
    lCap = at === 0n ? shape[0] : shape[0] < at ? shape[0] : at;
    lMin = shape[1];
    if (lCap < lMin) lCap = lMin;
  }
  const lt = ov(liquidityForTokens(c, SQRT_TAIL_END, tailTokens));
  let toTail = 0n;
  if (lt < lMin) {
    const need = ov(tokensBetween(lMin, c, SQRT_TAIL_END, UP));
    const most = (N0 * TAIL_TOPUP_MAX_BPS) / 10_000n;
    let x = need > tailTokens ? need - tailTokens : 0n;
    if (x > unsold) x = unsold;
    if (x > most) x = most;
    toTail = x;
  }
  if (tailTokens + toTail > U64_MAX) fail("Overflow");
  let trimmed = 0n;
  if (lt > lCap) {
    let keep = ov(tokensBetween(lCap + 1n, c, SQRT_TAIL_END, UP)) - 1n;
    if (lMin !== 0n) {
      const k2 = ov(tokensBetween(lMin, c, SQRT_TAIL_END, UP));
      if (k2 > keep) keep = k2;
    }
    let k = keep < tailTokens ? keep : tailTokens;
    if (k < 1n) k = 1n;
    if (k > tailTokens) k = tailTokens;
    trimmed = tailTokens - k;
  }
  const burned = unsold - toTail + trimmed;
  if (burned > U64_MAX) fail("Overflow");
  if (burned === 0n && toTail === 0n) fail("ReleaseTooLate");
  return { burned, sqrtCut: c, sqrtT0Before: t0, toTail, trimmed, toTeam: 0n };
}

export function releaseStack(b: Book): Released {
  return apply(b, null);
}

export function releaseStackTrim(b: Book, lCap: bigint, lMin: bigint): Released {
  return apply(b, [lCap, lMin]);
}

export function releaseStackKpot(b: Book, row: SplitRow, circ: bigint, lCap: bigint, lMin: bigint): Released {
  plan(b, [lCap, lMin]);
  kpotUpgrade(b, row, circ);
  const out = apply(b, [lCap, lMin]);

  out.toTeam = accelerateMove(b, row, circ).toTeam;
  return out;
}

export function accelerateMove(b: Book, row: SplitRow, circ: bigint): Accelerated {
  if (!b.accumulating || b.sqrtF === 0n) fail("NothingToDo");
  kpotUpgrade(b, row, circ);
  const nb = b.nBands;
  let fMoney = b.floor - b.ckAtF;
  for (let i = 0; i < nb; i++) {
    const fi = b.bandF[i] < b.bandMoney[i] ? b.bandF[i] : b.bandMoney[i];
    b.bandMoney[i] -= fi;
    b.bandF[i] = 0n;
    b.bandFClaim[i] = 0n;
    fMoney += fi;
    if (fMoney > U128_MAX) fail("Overflow");
  }
  const [toC, toK] = shareSplit(fMoney, row.cShareBps);
  b.ckAtF += fMoney;
  b.kAtF += toK;
  if (b.ckAtF > U128_MAX) fail("Overflow");
  b.floor = b.ckAtF;
  const toTeam = b.floorTokens;
  const ckToTeam = b.ckFloorTokens;
  b.floorTokens = 0n;
  b.ckFloorTokens = 0n;
  b.kFloorTokens = 0n;
  b.sqrtF = 0n;
  relayPotsAtAccelerate(b, row, circ);
  return { fMoney, toC, toK, toTeam, ckToTeam };
}

export const lotTokens = (r: Pick<Released, "burned" | "toTeam">): bigint | null => (r.burned + r.toTeam > U64_MAX ? null : r.burned + r.toTeam);

export const soldOutSqrtCut = (b: Book): bigint => ath(b.sqrtP, b.sqrtLMax);

export function backedSqrt(b: Book, circ: bigint): bigint {
  if (!(b.accumulating && b.sqrtF === 0n)) return b.sqrtF;
  let laid = 0n;
  for (let i = 0; i < b.nBands; i++) laid += b.bandMoney[i];
  return sqrtOfRatio(laid, circ) ?? 0n;
}

export function ascAddPots(b: Book, row: SplitRow, money: bigint): [bigint, bigint] {
  if (!(b.accumulating && b.sqrtF === 0n)) fail("NothingToDo");
  const [toC, toK] = shareSplit(money, row.cShareBps);
  const ck = b.ckAtF + money, k = b.kAtF + toK, f = b.floor + money;
  if (ck > U128_MAX || k > U128_MAX || f > U128_MAX) fail("Overflow");
  b.ckAtF = ck; b.kAtF = k; b.floor = f;
  return [toC, toK];
}

export function stackSoldOut(b: Book): boolean {
  if (!b.accumulating || b.sqrtF === 0n || b.sqrtP < sqrtT0(b)) return false;
  const [, total] = stackSold(b);
  let dusty = true;
  for (let i = 0; i < b.nRanges; i++) {
    const r = b.ranges[i];
    if (r.kind !== KIND_BONDING && r.kind !== KIND_TAIL && r.askLeft > SOLD_OUT_DUST) dusty = false;
  }
  return total > 0n && dusty;
}

export const SOLD_OUT_DUST = 1_000n;

export function tailReserve(sqrtLower: Sqrt, unsold: bigint, lMin: bigint): bigint {
  if (lMin === 0n) return 0n;
  const need = tokensBetween(lMin, sqrtLower, SQRT_TAIL_END, UP);
  if (need === null) fail("Overflow");
  const r = need > unsold ? need - unsold : 0n;
  return r > U64_MAX ? U64_MAX : r;
}

export function tailReserveOf(b: Book, lMin: bigint): bigint {
  const n = b.nRanges;
  if (n === 0) fail("SqrtRange");
  const t = b.ranges[n - 1];
  if (t.kind !== KIND_TAIL || t.sqrtA === t.sqrtB) fail("SqrtRange");
  const lower = t.sqrtA > b.sqrtLMax ? t.sqrtA : b.sqrtLMax;
  return tailReserve(lower, t.askLeft + t.back, lMin);
}

export function burnCapOf(r: Released, tailTokens: bigint, lMin: bigint): bigint {
  const res = tailReserve(r.sqrtCut, tailTokens, lMin);
  return r.burned - (res < r.burned ? res : r.burned);
}

export function accelerateBurnCap(b: Book): bigint {
  return plan(b, null).burned;
}

export function accelerateBurnCapTrim(b: Book, lCap: bigint, lMin: bigint): bigint {
  const r = plan(b, [lCap, lMin]);
  const t = b.ranges[b.nRanges - 1].tokens + r.toTail - r.trimmed;
  return burnCapOf(r, t, lMin);
}

export function acceleratesplit(r: Released, cap: bigint, burn: bigint): [bigint, bigint] | null {
  if (burn < 0n || burn > (cap < r.burned ? cap : r.burned)) return null;
  return [burn, r.burned - burn];
}

export function lotBurnCap(lotLeft: bigint, otcLocked: bigint, reserve: bigint): bigint {
  const x = lotLeft - otcLocked - reserve;
  return x > 0n ? x : 0n;
}

function apply(b: Book, shape: [bigint, bigint] | null): Released {
  const out = plan(b, shape);
  const n = b.nRanges, c = out.sqrtCut;
  for (let i = 0; i < n - 1; i++) {
    const r = b.ranges[i];
    r.tokens -= r.askLeft;
    r.askLeft = 0n;
    if (r.sqrtA > c) r.sqrtA = c;
    if (r.sqrtB > c) r.sqrtB = c;
  }
  const tail = b.ranges[n - 1];
  tail.sqrtA = c;
  tail.tokens = tail.tokens + out.toTail - out.trimmed;
  tail.askLeft = tail.askLeft + out.toTail - out.trimmed;
  b.sqrtFeeA = 0n;
  b.sqrtFeeB = 0n;
  checkBook(b);
  return out;
}
