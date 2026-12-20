

import { fail } from "../index.ts";
import { KIND_BONDING, KIND_TAIL, PIECES_MAX } from "./book.ts";
import type { Range } from "./book.ts";
import { flatMoneyForTokens, sqrtOfRatio, sqrtScaleDownBps } from "./sqrt.ts";
import type { Sqrt } from "./sqrt.ts";
import { U128_MAX, UP } from "./wide.ts";

export const tailFShare = (m: bigint, sqrtF: Sqrt, tokens: bigint): bigint => min(m, flatUp(sqrtF, tokens));

export interface Accelerate {
  f: bigint;
  c: bigint;
  k: bigint;
  rest: bigint;
}

export const acceleratesplit = (m: bigint, sqrtF: Sqrt, tokens: bigint, t: bigint, cHave: bigint, kHave: bigint, cShareBps: number): Accelerate => {
  const f = tailFShare(m, sqrtF, tokens);
  const rem = m - f;
  const [tc] = shareSplit(t, cShareBps);
  const gapC = sat(tc, cHave);
  const gapK = sat(t - tc, kHave);
  const x = min(rem, gapC + gapK);
  const [c, k] = potsSplit(x, cShareBps, gapC, gapK);
  return { f, c, k, rest: rem - x };
};

export const MS_TEAM = 1;
export const MS_HOLDER = 2;

export { PIECES_MAX };

const ov = <T>(x: T | null): T => (x === null ? fail("Overflow") : x);
const u128 = (x: bigint): bigint => (x > U128_MAX ? fail("Overflow") : x);
const min = (a: bigint, b: bigint): bigint => (a < b ? a : b);
const max = (a: bigint, b: bigint): bigint => (a > b ? a : b);
const sat = (a: bigint, b: bigint): bigint => (a > b ? a - b : 0n);
const cdiv = (a: bigint, d: bigint): bigint => (a + d - 1n) / d;

export const shareSplit = (x: bigint, cShareBps: number): [bigint, bigint] => {
  const c = cdiv(x * BigInt(cShareBps), 10_000n);
  return [c, x - c];
};

export const potsSplit = (x: bigint, cShareBps: number, _gapC: bigint, _gapK: bigint): [bigint, bigint] => shareSplit(x, cShareBps);

const takeHalves = (x: bigint, a: bigint, b: bigint): [bigint, bigint] => {
  let [ta, tb] = shareSplit(x, 5_000);
  if (ta > a) {
    tb += ta - a;
    ta = a;
  } else if (tb > b) {
    ta += tb - b;
    tb = b;
  }
  return [ta, tb];
};

export const splitAccelerated = (row: SplitRow, pieces: readonly { money: bigint }[]): Split => {
  let cAdd = 0n, kAdd = 0n;
  for (const p of pieces) {
    const [c, k] = shareSplit(p.money, row.cShareBps);
    cAdd = u128(cAdd + c);
    kAdd = u128(kAdd + k);
  }
  return { dF: 0n, ckAdd: u128(cAdd + kAdd), ckTake: 0n, cAdd, kAdd, cTake: 0n, kTake: 0n, ms: 0n, booked: [0n, 0n, 0n, 0n], sqrtFNew: 0n };
};

const flatUp = (s: Sqrt, n: bigint): bigint => ov(flatMoneyForTokens(s, n, UP));

export interface SplitRow {
  phiBps: number;

  ckBps: number;

  wcBps: number;

  cShareBps: number;
  msClass: number;
  platformMsBps: number;
  floorMsBps: number;

  holderMsBps?: number;

  recycle?: number;
}

export function splitRowOfRowV2(r: { phiBps: number; ckTargetBps?: number; ckBps?: number; wcBps?: number; msClass: number; flags: number; platformMsBps: number; floorMsBps: number; holderMsBps?: number }): SplitRow {
  const ck = r.ckTargetBps ?? r.ckBps;
  if (!Number.isInteger(ck)) throw new RangeError("splitRowOfRowV2: the row has no C + K share (`ckTargetBps`)");
  if (r.ckTargetBps !== undefined && r.ckBps !== undefined && r.ckTargetBps !== r.ckBps) {
    throw new RangeError(`splitRowOfRowV2: ckTargetBps ${r.ckTargetBps} and ckBps ${r.ckBps} disagree`);
  }
  return {
    phiBps: r.phiBps,
    ckBps: ck as number,

    wcBps: r.wcBps ?? 300,
    cShareBps: 5_000,
    msClass: r.msClass,
    platformMsBps: (r.flags & 1) !== 0 ? r.platformMsBps : 0,
    floorMsBps: (r.flags & 2) !== 0 ? r.floorMsBps : 0,
    holderMsBps: (r.flags & 8) !== 0 ? (r.holderMsBps ?? 0) : 0,
  };
}

export interface Piece {
  sqrtLo: Sqrt;
  sqrtHi: Sqrt;

  money: bigint;
  tokens: bigint;

  range: number;
}

export interface SplitIn {

  sqrtF: Sqrt;

  sqrtP1: Sqrt;

  fTotal: bigint;

  fClaims: bigint;

  c0: bigint;

  k0: bigint;

  held: bigint;

  sNew: bigint;

  fees: bigint;
}

export interface Split {

  dF: bigint;

  ckAdd: bigint;

  ckTake: bigint;

  cAdd: bigint;
  kAdd: bigint;

  cTake: bigint;
  kTake: bigint;
  ms: bigint;
  booked: [bigint, bigint, bigint, bigint];
  sqrtFNew: Sqrt;
}

export function surplus(sqrtF: Sqrt, back: bigint, n: bigint): bigint {
  const base = flatMoneyForTokens(sqrtF, n, UP);
  return base === null || base === undefined ? 0n : sat(back, base);
}

export function split(row: SplitRow, ranges: readonly Range[], inp: SplitIn, pieces: readonly Piece[]): Split {
  let tokensSum = 0n;
  for (const p of pieces) tokensSum += p.tokens;
  let sr = inp.sNew - tokensSum;
  if (sr < 0n) fail("Overflow");
  let fr = inp.fTotal;

  const s0 = surplus(inp.sqrtF, fr + inp.fClaims, sr + inp.held);
  const phi = BigInt(row.phiBps);
  let cAdd = 0n;
  let kAdd = 0n;
  let ms = 0n;
  const cs = BigInt(row.cShareBps);

  const force = (x: bigint): void => {
    const xc = cdiv(x * cs, 10_000n);
    cAdd += xc;
    kAdd += x - xc;
  };
  let tailRest = 0n;
  let topNeed = 0n;
  const booked: [bigint, bigint, bigint, bigint] = [0n, 0n, 0n, 0n];

  for (const pc of pieces) {
    const r = ranges[pc.range];
    sr += pc.tokens;
    if (r.kind === KIND_TAIL) {

      const v = flatMoneyForTokens(pc.sqrtHi, sr, UP);
      const t = v === null ? U128_MAX : min(cdiv(v * BigInt(row.ckBps), 10_000n), U128_MAX);
      const a = acceleratesplit(pc.money, inp.sqrtF, pc.tokens, t, inp.c0 + cAdd, inp.k0 + kAdd, row.cShareBps);
      fr += a.f + a.rest;
      cAdd += a.c;
      kAdd += a.k;
      tailRest += a.rest;
      continue;
    }

    const lo = pc.sqrtLo;
    const capA = cdiv(pc.money * BigInt(r.psiBps), 10_000n);
    const capB = cdiv(cdiv(pc.money * inp.sqrtF, lo) * inp.sqrtF, lo);
    const cap = min(max(capA, capB), pc.money);
    const n = sr + inp.held;
    const needAll = max(flatUp(inp.sqrtF, n) + s0, cdiv(flatUp(pc.sqrtHi, n) * phi, 10_000n));
    topNeed = needAll;
    const need = sat(needAll, fr + inp.fClaims);
    const dF = min(cap, need);
    fr += dF;
    const rem = pc.money - dF;
    if (r.thetaBps >= 10_000) {

      force(rem);
      continue;
    }

    const t = cdiv(flatUp(pc.sqrtHi, sr) * BigInt(row.ckBps), 10_000n);
    const tc = cdiv(t * cs, 10_000n);
    const gapC = sat(tc, inp.c0 + cAdd);
    const gapK = sat(t - tc, inp.k0 + kAdd);
    const m = min(rem, gapC + gapK);

    const [mc, mk] = potsSplit(m, row.cShareBps, gapC, gapK);
    cAdd += mc;
    kAdd += mk;
    let mm = rem - m;
    if (r.msCapPpm > 0) {
      const capm = (pc.money * BigInt(r.msCapPpm)) / 1_000_000n;
      if (mm > capm) {
        force(mm - capm);
        mm = capm;
      }
    }
    ms += mm;
  }

  let cTake = 0n;
  let kTake = 0n;
  const short = sat(topNeed, fr + inp.fClaims);
  if (short > 0n && inp.c0 + inp.k0 + cAdd + kAdd > 0n) {
    const x = min(short, cAdd + kAdd);
    const [ac, ak] = takeHalves(x, cAdd, kAdd);
    let left = short - x;
    const m2 = min(left, ms);
    left -= m2;
    const y = min(left, inp.c0 + inp.k0);
    [cTake, kTake] = takeHalves(y, inp.c0, inp.k0);
    cAdd -= ac;
    kAdd -= ak;
    ms -= m2;
    fr += ac + ak + m2 + cTake + kTake;
  }

  booked[2] = (ms * BigInt(row.platformMsBps)) / 10_000n;
  booked[3] = (ms * BigInt(row.floorMsBps)) / 10_000n;

  const hBps = row.holderMsBps ?? 0;
  const holder = row.msClass === MS_TEAM ? (ms * BigInt(hBps)) / 10_000n : 0n;
  const cls = ms - booked[2] - booked[3] - holder;
  if (cls < 0n) fail("Overflow");

  if (row.platformMsBps + row.floorMsBps + hBps === 10_000) booked[2] += cls;
  else booked[row.msClass === MS_TEAM ? 0 : 1] += cls;
  booked[1] += holder;

  let back = fr + inp.fClaims;
  {
    const pacedBack = sat(back, sat(s0 + tailRest, inp.fees));
    let hi: Sqrt | null = null;
    for (const pc of pieces) {
      const r = ranges[pc.range];
      if (r !== undefined && r.kind !== KIND_TAIL && (hi === null || pc.sqrtHi > hi)) hi = pc.sqrtHi;
    }
    const nUnits = inp.sNew + inp.held;
    let atPhi = 0n;
    if (hi !== null) {
      const v = flatMoneyForTokens(hi, nUnits, UP);
      atPhi = v === null || v === undefined ? U128_MAX : cdiv(v * phi, 10_000n);
      if (atPhi > U128_MAX) atPhi = U128_MAX;
    }
    back = max(pacedBack, min(atPhi, back));
  }
  const ratio = sqrtOfRatio(back, inp.sNew + inp.held);
  const capSqrt = ov(sqrtScaleDownBps(inp.sqrtP1, row.wcBps));
  const sqrtFNew = max(inp.sqrtF, ratio === null ? inp.sqrtF : min(ratio, capSqrt));
  return { dF: fr - inp.fTotal, ckAdd: u128(cAdd + kAdd), ckTake: cTake + kTake, cAdd: u128(cAdd), kAdd: u128(kAdd), cTake, kTake, ms: u128(ms), booked, sqrtFNew };
}

export const pieceEntersSplit = (r: Range): boolean => r.kind !== KIND_BONDING;
