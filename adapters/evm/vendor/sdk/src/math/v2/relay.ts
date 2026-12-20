

import { fail } from "../index.ts";
import { BIDS_MAX, KIND_BONDING, accelerated, isK as isKSeg, rangeIsFlat, rangeLiquidity, sqrtT0 } from "./book.ts";
import type { Book, Range } from "./book.ts";
import type { SplitRow } from "./split.ts";
import { FRAC, flatMoneyForTokens, flatTokensForMoney, liquidityForMoney, liquidityForTokens, moneyBetween, sqrtAfterTokens, sqrtScaleDownBps, tokensBetween } from "./sqrt.ts";
import type { Sqrt } from "./sqrt.ts";
import { DOWN, UP, U128_MAX, U64_MAX, divW, isqrt, mulDiv, shlDiv } from "./wide.ts";

const CUT_NUDGES = 8;

const ov = <T>(x: T | null): T => (x === null ? fail("Overflow") : x);
const isOverflow = (e: unknown): boolean => e instanceof Error && (e as { code?: string }).code === "Overflow";
const u128 = (x: bigint): bigint => (x > U128_MAX ? fail("Overflow") : x);
const u64 = (x: bigint): bigint => (x > U64_MAX ? fail("Overflow") : x);

function slice(l: bigint, a: Sqrt, hi: Sqrt, sqrtF: Sqrt): { money: bigint; tok: bigint; fIn: bigint } {
  const money = ov(moneyBetween(l, a, hi, DOWN));
  const tok = ov(tokensBetween(l, a, hi, UP));
  const f = ov(flatMoneyForTokens(sqrtF, tok, UP));
  return { money, tok, fIn: f < money ? f : money };
}

function cutRoot(l: bigint, hi: Sqrt, sqrtF: Sqrt, left: bigint): Sqrt | null {
  const f2 = sqrtF * sqrtF;
  const fHi = divW(f2, hi, UP);
  if (fHi === null || fHi > U128_MAX) return null;
  const lt = shlDiv(left, FRAC, l, DOWN);
  if (lt === null || lt > U128_MAX) return null;
  const sum = hi + fHi;
  if (sum > U128_MAX) return null;
  const beta = sum - lt;
  if (beta < 0n) return null;
  const disc = beta * beta - 4n * f2;
  const sq = beta + isqrt(disc < 0n ? 0n : disc);
  if (sq > U128_MAX) return null;
  return sq / 2n + (sq & 1n);
}

export interface RelaySeg {
  lo: Sqrt;
  hi: Sqrt;
  money: bigint;
  fIn: bigint;
}

function absorb(sqrtF: Sqrt, edge: Sqrt, left: bigint): RelaySeg {
  if (edge <= sqrtF) return { lo: 0n, hi: 0n, money: 0n, fIn: 0n };
  const money = ov(mulDiv(left, edge, edge - sqrtF, DOWN));
  const f = ov(mulDiv(money, sqrtF, edge, UP));
  return { lo: sqrtF, hi: edge, money, fIn: f < money ? f : money };
}

function cutSlice(l: bigint, lo: Sqrt, hi: Sqrt, sqrtF: Sqrt, left: bigint, tokLeft: bigint, tok: bigint): { seg: RelaySeg; tok: bigint } | null {
  const at = tok > tokLeft ? (sqrtAfterTokens(l, hi, tokLeft) ?? lo) : lo;
  const ap = cutRoot(l, hi, sqrtF, left) ?? lo;
  let a = ap > at ? ap : at;
  if (a < lo) a = lo;
  if (a > hi) a = hi;
  for (let k = 0; k < CUT_NUDGES + 1 && a < hi; k++, a++) {
    const c = slice(l, a, hi, sqrtF);
    if (c.money - c.fIn <= left && c.tok <= tokLeft) return { seg: { lo: a, hi, money: c.money, fIn: c.fIn }, tok: c.tok };
  }
  return null;
}

function segTokens(g: RelaySeg): bigint {
  return g.money === 0n ? 0n : ov(tokensBetween(ov(liquidityForMoney(g.lo, g.hi, g.money)), g.lo, g.hi, UP));
}

function cTail(sqrtF: Sqrt, top: Sqrt, left: bigint, kpool: bigint, tokLeft: bigint): { seg: RelaySeg; tok: bigint } | null {
  try {
    return cTailIn(sqrtF, top, left, kpool, tokLeft);
  } catch (e) {

    if (isOverflow(e)) return null;
    throw e;
  }
}
function cTailIn(sqrtF: Sqrt, top: Sqrt, left: bigint, kpool: bigint, tokLeft: bigint): { seg: RelaySeg; tok: bigint } | null {
  if (kpool === 0n) {

    const s = absorb(sqrtF, top, left);
    const t = segTokens(s);
    if (s.money > 0n && t <= tokLeft) return { seg: s, tok: t };
  }
  const m = absorb(sqrtF, top, u128(left + kpool)).money;
  if (m === 0n) return null;
  const ls = ov(liquidityForMoney(sqrtF, top, m));
  if (ls === 0n) return null;
  const tok = ov(tokensBetween(ls, sqrtF, top, UP));
  return cutSlice(ls, sqrtF, top, sqrtF, left, tokLeft, tok);
}

export function mirror(ranges: readonly Range[], nRanges: number, sqrtF: Sqrt, top0: Sqrt, premium: bigint, tokCap: bigint, segMax: number = BIDS_MAX, absorbLast: boolean = false, tail: bigint | null = null, walked: Caps | null = null): { segs: RelaySeg[]; tokens: bigint; left: bigint; tailed: boolean } {
  const segs: RelaySeg[] = [];
  let tailed = false;
  let left = premium;
  let tokLeft = tokCap;
  let top = top0;
  if (left === 0n || tokLeft === 0n || segMax <= 0 || top <= sqrtF) return { segs, tokens: 0n, left, tailed };
  let cutDone = false;
  let skipped: { seg: RelaySeg; tok: bigint } | null = null;
  ranges: for (let i = nRanges - 1; i >= 0; i--) {
    const r = ranges[i];
    if (r.kind === KIND_BONDING || rangeIsFlat(r) || r.sqrtA >= top) continue;
    const rlo = r.sqrtA > sqrtF ? r.sqrtA : sqrtF;
    if ((top < r.sqrtB ? top : r.sqrtB) <= rlo) continue;
    const lr = ov(rangeLiquidity(r));
    if (lr === 0n) continue;

    for (;;) {
      const hi = top < r.sqrtB ? top : r.sqrtB;
      const [l, lo] = walked !== null ? capsSlice(walked, hi, rlo, lr) : [lr, rlo];
      if (hi <= lo) continue ranges;
      if (absorbLast && segs.length + 1 === segMax) break ranges;
      if (l === 0n && walked !== null && walked.w.gapLo <= sqrtF && walked.w.gapLo < walked.w.gapHi && hi <= walked.w.gapHi) {

        break ranges;
      }
      if (l === 0n) {

        const last = segs[segs.length - 1];
        if (last !== undefined && last.money === 0n && last.lo === hi) {
          last.lo = lo;
          top = lo;
          continue;
        }
        segs.push({ lo, hi, money: 0n, fIn: 0n });
        top = lo;
        if (segs.length === segMax) break ranges;
        continue;
      }
      const w = slice(l, lo, hi, sqrtF);
      const kp = walked !== null ? capsKept(walked, hi, lo) : null;
      if (kp !== null) {
        w.money = kp[0];
        w.fIn = kp[1];
      } else if (walked !== null && l === lr && lo > rlo && (w.money - w.fIn >= left || w.tok >= tokLeft)) {

        const t2 = slice(l, rlo, hi, sqrtF).tok;
        const c = cutSlice(l, rlo, hi, sqrtF, left, tokLeft, t2);
        if (c !== null) {
          segs.push(c.seg);
          left -= c.seg.money - c.seg.fIn;
          tokLeft -= c.tok;
        }
        cutDone = true;
        break ranges;
      }
      if (w.money - w.fIn <= left && w.tok <= tokLeft) {

        if (tail !== null && segs.length + 1 === segMax && w.money - w.fIn < left && w.tok < tokLeft) {
          skipped = { seg: { lo, hi, money: w.money, fIn: w.fIn }, tok: w.tok };
          break ranges;
        }
        segs.push({ lo, hi, money: w.money, fIn: w.fIn });
        left -= w.money - w.fIn;
        tokLeft -= w.tok;
        top = lo;
        if (left === 0n || tokLeft === 0n || segs.length === segMax) break ranges;
        continue;
      }
      let c = cutSlice(l, lo, hi, sqrtF, left, tokLeft, w.tok);
      if (c !== null && l < lr && !readsCapped(c.seg.lo, c.seg.hi, c.seg.money, lr)) {

        const t2 = slice(lr, rlo, hi, sqrtF).tok;
        c = cutSlice(lr, rlo, hi, sqrtF, left, tokLeft, t2);
      }
      if (c !== null) {
        segs.push(c.seg);
        left -= c.seg.money - c.seg.fIn;
        tokLeft -= c.tok;
        top = c.seg.lo;
      }
      cutDone = true;
      break ranges;
    }
  }

  if (tail !== null && !cutDone && left > 0n && tokLeft > 0n && top > sqrtF && segs.length < segMax) {
    let ct = cTail(sqrtF, top, left, tail, tokLeft);

    if (walked !== null) {
      if (ct !== null && segL(ct.seg) > capsMinOver(walked, ct.seg.lo, ct.seg.hi)) ct = null;
      if (skipped !== null && segL(skipped.seg) > capsMinOver(walked, skipped.seg.lo, skipped.seg.hi)) skipped = null;
    }
    tailed = ct !== null;
    const t = ct ?? skipped;
    if (t !== null) {
      segs.push(t.seg);
      left -= t.seg.money - t.seg.fIn;
      tokLeft -= t.tok;
    }
  }

  if (absorbLast && !cutDone && left > 0n && tokLeft > 0n && segs.length + 1 === segMax && top > sqrtF) {
    const g = absorb(sqrtF, top, left);

    const tok = segTokens(g);
    if (g.money > 0n && tok <= tokLeft) {
      tokLeft -= tok;
      left -= g.money - g.fIn;
      segs.push(g);
    }
  }
  return { segs, tokens: tokCap - tokLeft, left, tailed };
}

export interface WalkCap {
  cap: bigint[];
  gapLo: Sqrt;
  gapHi: Sqrt;
  keep: [bigint, bigint][];
}

export interface Caps {
  w: WalkCap;
  edge: Sqrt[];
}

export const CAP_SLACK_LOG2 = 20n;

export const CAP_SET_LOG2 = 16n;

function rangeLAt(b: Book, lo: Sqrt, hi: Sqrt): bigint | null {
  for (let i = 0; i < b.nRanges; i++) {
    const r = b.ranges[i];
    if (r.kind === KIND_BONDING || rangeIsFlat(r)) continue;
    if (r.sqrtA <= lo && hi <= r.sqrtB) return ov(rangeLiquidity(r));
  }
  return null;
}

function thinL(b: Book, lo: Sqrt, top: Sqrt, money: bigint, old: boolean): bigint {
  if (top <= lo) fail("Overflow");
  const d = top - lo;
  const m = old ? money : u128(money + 1n);
  const l = ov(shlDiv(m, FRAC, d, UP));
  if (l > U128_MAX) fail("Overflow");
  const lr = rangeLAt(b, lo, top);
  if (lr === null) return old ? U128_MAX : l;
  const up = ov(liquidityForMoney(lo, top, u128(money + 2n)));
  const sl = old ? CAP_SLACK_LOG2 : CAP_SET_LOG2;
  return up * (1n << sl) < lr * ((1n << sl) - 1n) ? l : U128_MAX;
}

function readsCapped(lo: Sqrt, top: Sqrt, money: bigint, lr: bigint): boolean {
  if (top <= lo) return false;
  const up = ov(liquidityForMoney(lo, top, u128(money + 2n)));
  return up * (1n << CAP_SLACK_LOG2) < lr * ((1n << CAP_SLACK_LOG2) - 1n);
}

export function walkedCap(b: Book, p0: Sqrt, lmax0: Sqrt): WalkCap | null {
  const p = b.sqrtP;
  if (!b.kpot || b.sqrtF === 0n) return null;
  const nb = b.nBands;
  const nc = b.nC;
  const w: WalkCap = { cap: Array(BIDS_MAX).fill(U128_MAX), gapLo: 0n, gapHi: 0n, keep: Array.from({ length: BIDS_MAX }, () => [0n, 0n] as [bigint, bigint]) };
  let any = false;

  let cLow: number | null = null;
  for (let i = nc - 1; i >= 0; i--) if (b.bandMoney[i] > 0n) { cLow = i; break; }
  for (let i = 0; i < nb; i++) {
    const lo = b.bandEdge[i + 1];
    const hi = b.bandEdge[i];
    if (hi <= lo) continue;
    if (p > p0 && lo >= p0 && lo < p) {

      const top = hi < p ? hi : p;
      w.cap[i] = b.bandMoney[i] > 0n ? thinL(b, lo, top, b.bandMoney[i], false) : 0n;
      any ||= w.cap[i] !== U128_MAX;
    } else if (lo < p0 && lo < p && i < nc && !isKSeg(b, i)) {

      const top = hi < p ? hi : p;
      if (b.bandMoney[i] === 0n) {
        if (cLow !== null && cLow > i) {
          w.cap[i] = 0n;
          any = true;
        }
      } else {
        w.cap[i] = thinL(b, lo, top, b.bandMoney[i], true);
        any ||= w.cap[i] !== U128_MAX;
        if (w.cap[i] !== U128_MAX && hi <= p) w.keep[i] = [b.bandMoney[i], b.bandF[i]];
      }
    }
  }

  const top = nb > 0 ? b.bandEdge[0] : p0;
  const glo = top > p0 ? top : p0;
  const ghi = lmax0 < p ? lmax0 : p;
  if (p > p0 && ghi > glo) {
    w.gapLo = glo;
    w.gapHi = ghi;
    any = true;
  } else if (p <= p0 && any) {

    if (cLow !== null) {
      const bot = b.bandEdge[cLow + 1];
      if (bot > b.sqrtF) {
        w.gapLo = b.sqrtF;
        w.gapHi = bot;
      }
    }
  }
  return any ? w : null;
}

function capsAt(c: Caps, hi: Sqrt): [bigint, Sqrt] {
  const w = c.w;
  const nb = Math.max(c.edge.length - 1, 0);
  if (w.gapHi > w.gapLo && hi > w.gapLo && hi <= w.gapHi) return [0n, w.gapLo];
  for (let i = 0; i < nb; i++) {
    const lo = c.edge[i + 1];
    const top = c.edge[i];
    if (lo < hi && hi <= top) return [w.cap[i], lo];
  }
  let next = 0n;
  if (w.gapHi > w.gapLo && w.gapHi < hi) next = w.gapHi;
  if (nb > 0 && c.edge[0] < hi && c.edge[0] > next) next = c.edge[0];
  return [U128_MAX, next];
}

function capsSlice(c: Caps, hi: Sqrt, lo: Sqrt, lr: bigint): [bigint, Sqrt] {
  const [cp, bot0] = capsAt(c, hi);
  let bot = bot0;
  if (cp < lr) return [cp, bot > lo ? bot : lo];
  while (bot > lo) {
    const [c2, b2] = capsAt(c, bot);
    if (c2 < lr) break;
    if (b2 >= bot) break;
    bot = b2;
  }
  return [lr, bot > lo ? bot : lo];
}

function capsKept(c: Caps, hi: Sqrt, lo: Sqrt): [bigint, bigint] | null {
  const nb = Math.max(c.edge.length - 1, 0);
  for (let i = 0; i < nb; i++) if (c.edge[i] === hi && c.edge[i + 1] === lo && c.w.keep[i][0] > 0n) return c.w.keep[i];
  return null;
}

function capsMinOver(c: Caps, lo: Sqrt, hi: Sqrt): bigint {
  let m = U128_MAX;
  let x = hi;
  while (x > lo) {
    const [cp, bot] = capsAt(c, x);
    if (cp < m) m = cp;
    if (bot >= x) break;
    x = bot;
  }
  return m;
}

function segL(g: RelaySeg): bigint {
  if (g.money === 0n || g.hi <= g.lo) return 0n;
  return liquidityForMoney(g.lo, g.hi, g.money) ?? U128_MAX;
}

export interface Relay {
  nC: number;
  nK: number;
  laidC: bigint;
  laidK: bigint;
  atF: bigint;

  kAtF: bigint;

  merges: number;

  tiers: number;

  tail: boolean;

  kept: number;
}

export function relay(b: Book, row: SplitRow, extraCk: bigint, circ: bigint, ckOut = 0n): Relay {
  const p = b.sqrtP;
  const f = b.sqrtF;
  const zero = (): RelaySeg => ({ lo: 0n, hi: 0n, money: 0n, fIn: 0n });

  let pool = u128(b.ckAtF + extraCk);
  let floor = b.floor - b.ckAtF;
  const edge: Sqrt[] = Array(BIDS_MAX + 1).fill(0n);
  const segs: RelaySeg[] = Array.from({ length: BIDS_MAX }, zero);
  const tok: bigint[] = Array(BIDS_MAX).fill(0n);
  const claim: bigint[] = Array(BIDS_MAX).fill(0n);
  const cflag: boolean[] = Array(BIDS_MAX).fill(false);
  let n = 0;
  let kept = 0;
  for (let i = 0; i < b.nBands; i++) {
    const lo = b.bandEdge[i + 1];
    const hi = b.bandEdge[i];

    const fi = b.bandF[i] < b.bandMoney[i] ? b.bandF[i] : b.bandMoney[i];
    pool = u128(pool + b.bandMoney[i] - fi);
    floor = u128(floor + fi);
    const klo = lo > p ? lo : p;
    if (hi > klo && (b.bandTokens[i] > 0n || b.bandFClaim[i] > 0n)) {

      if (n > 0 && edge[n] !== hi) {
        segs[n] = { lo: hi, hi: edge[n], money: 0n, fIn: 0n };
        edge[n + 1] = hi;
        n++;
      }
      edge[n] = hi;
      segs[n] = { lo: klo, hi, money: 0n, fIn: 0n };
      tok[n] = b.bandTokens[i];
      claim[n] = b.bandFClaim[i];
      cflag[n] = b.bandC !== undefined ? b.bandC[i] === true : i < b.nC;
      edge[n + 1] = klo;
      n++;
      kept++;
    } else if (b.bandTokens[i] > 0n) {

      const t = b.bandTokens[i];
      let mine = t;
      if (f !== 0n) {
        const c = ov(flatTokensForMoney(f, b.bandFClaim[i], UP));
        mine = c < t ? c : t;
      }
      b.floorTokens = u64(b.floorTokens + t);
      b.ckFloorTokens = u64(b.ckFloorTokens + t - mine);
    }
  }
  if (ckOut > pool) fail("Overflow");
  pool -= ckOut;
  const room = p > f && f > 0n;
  if (room && n > 0 && edge[n] > p) {
    segs[n] = { lo: p, hi: edge[n], money: 0n, fIn: 0n };
    edge[n + 1] = p;
    n++;
  }
  const nTop = n;
  const r: Relay = { nC: 0, nK: 0, laidC: 0n, laidK: 0n, atF: 0n, kAtF: 0n, merges: 0, tiers: 0, tail: false, kept };
  let lk = pool;
  if (room && n + 1 < BIDS_MAX) {

    const cp = ov(mulDiv(pool, BigInt(row.cShareBps), 10_000n, DOWN));
    const backed = ov(flatTokensForMoney(f, floor, DOWN));
    let cap = circ;
    let laid: RelaySeg[];
    let nc: number;
    for (;;) {
      const c = mirror(b.ranges, b.nRanges, f, p, cp, cap, BIDS_MAX - 1 - n, false);
      nc = c.segs.length;
      const ktop = nc > 0 ? c.segs[nc - 1].lo : p;
      const k = mirror(b.ranges, b.nRanges, f, ktop, pool - cp + c.left, cap - c.tokens, BIDS_MAX - n - nc, true);
      laid = [...c.segs, ...k.segs];
      let fi = 0n;
      for (const g of laid) fi += g.fIn;
      if (fi <= floor || cap === 0n) {
        lk = k.left;
        break;
      }

      if (cap > backed) cap = backed;
      else {
        const short = ov(flatTokensForMoney(f, fi - floor, UP));
        const dropped = short + BigInt(laid.length) + 1n;
        cap = cap > dropped ? cap - dropped : 0n;
      }
    }
    r.nC = nc;
    r.nK = laid.length - nc;
    if (n === 0 && laid.length > 0) edge[0] = p;
    laid.forEach((g, j) => {
      segs[n + j] = g;
      edge[n + j + 1] = g.lo;
      cflag[n + j] = j < nc;
      if (j < nc) r.laidC += g.money - g.fIn;
      else r.laidK += g.money - g.fIn;
    });
    n += laid.length;
  }

  let fIn = 0n;
  for (let i = nTop; i < n; i++) fIn += segs[i].fIn;
  if (floor < fIn) fail("Overflow");
  b.floor = floor - fIn + lk;
  b.ckAtF = lk;
  b.nBands = n;
  b.nC = cflag.slice(0, n).filter((c) => c).length;
  b.bandEdge = Array.from({ length: BIDS_MAX + 1 }, (_, i) => (n > 0 && i <= n ? edge[i] : 0n));
  b.bandMoney = segs.map((g, i) => (i < n ? g.money : 0n));
  b.bandF = segs.map((g, i) => (i < n ? g.fIn : 0n));
  b.bandTokens = tok.map((t, i) => (i < n ? t : 0n));
  b.bandFClaim = claim.map((c, i) => (i < n ? c : 0n));
  r.atF = lk;
  return r;
}

export interface Pots {
  c: bigint;
  k: bigint;
}

function pieceTokens(g: RelaySeg): bigint {
  return g.money === 0n ? 0n : ov(tokensBetween(ov(liquidityForMoney(g.lo, g.hi, g.money)), g.lo, g.hi, UP));
}

export function kPiece(sqrtF: Sqrt, top: Sqrt, left: bigint, cap: bigint): RelaySeg {
  try {
    return kPieceIn(sqrtF, top, left, cap);
  } catch (e) {

    if (isOverflow(e)) return { lo: 0n, hi: 0n, money: 0n, fIn: 0n };
    throw e;
  }
}
function kPieceIn(sqrtF: Sqrt, top: Sqrt, left: bigint, cap: bigint): RelaySeg {
  const none: RelaySeg = { lo: 0n, hi: 0n, money: 0n, fIn: 0n };
  if (left === 0n || cap === 0n || top <= sqrtF) return none;
  const s0 = absorb(sqrtF, top, left);
  const t = pieceTokens(s0);
  if (t <= cap) return s0;
  let l2 = ov(mulDiv(left, cap, t, DOWN));

  let bad = left;
  for (let k = 0; k <= CUT_NUDGES; k++) {
    if (l2 === 0n) break;
    const s1 = absorb(sqrtF, top, l2);
    if (pieceTokens(s1) <= cap) return s1;
    bad = l2;
    l2--;
  }
  return kPieceSearch(sqrtF, top, bad, cap);
}

function kPieceSearch(sqrtF: Sqrt, top: Sqrt, bad: bigint, cap: bigint): RelaySeg {
  const none: RelaySeg = { lo: 0n, hi: 0n, money: 0n, fIn: 0n };
  const d = top - sqrtF;
  let l = ov(liquidityForTokens(sqrtF, top, cap));
  let nudges = 0;
  while (l > 0n && ov(tokensBetween(l, sqrtF, top, UP)) > cap) {
    if (nudges === CUT_NUDGES) return none;
    l--;
    nudges++;
  }
  if (l === 0n) return none;
  const money = ov(moneyBetween(ov(addU128(l, 1n)), sqrtF, top, UP)) - 1n;
  const m0 = ov(mulDiv(ov(addU128(money, 1n)), d, top, UP)) - 1n;
  const m = m0 < bad - 1n ? m0 : bad - 1n;
  const s = absorb(sqrtF, top, m);
  if (s.money === 0n || pieceTokens(s) > cap) return none;
  return s;
}

const addU128 = (a: bigint, b: bigint): bigint | null => (a + b > U128_MAX ? null : a + b);

export const ROOM_MIN_SHARE_LOG2 = 20n;

export function worthLaying(f: Sqrt, p: Sqrt, m: bigint, circ: bigint): boolean {
  if (circ === 0n || m === 0n || p <= f) return false;

  let s: RelaySeg;
  try {
    s = absorb(f, p, m);
  } catch (e) {
    if (isOverflow(e)) return false;
    throw e;
  }
  if (s.money === 0n) return false;
  const l = liquidityForMoney(f, p, s.money);
  if (l === null) return false;
  const tUb = tokensBetween(l, f, p, DOWN);
  if (tUb === null) return true;
  return tUb >= (circ + (1n << ROOM_MIN_SHARE_LOG2) - 1n) >> ROOM_MIN_SHARE_LOG2;
}

export function relayBook(b: Book, row: SplitRow, circ: bigint): Relay {
  if (!b.kpot || !b.accumulating) return { nC: 0, nK: 0, laidC: 0n, laidK: 0n, atF: 0n, kAtF: 0n, merges: 0, tiers: 0, tail: false, kept: 0 };
  return relayPots(b, row, { c: 0n, k: 0n }, { c: 0n, k: 0n }, circ);
}

interface Pair { u: number; d: number; tier: number; b: Sqrt; c: Sqrt; rep: number }

function pairL(segs: RelaySeg[], tok: bigint[], u: number, d: number): [bigint, bigint] {
  const l = (i: number): bigint => (segs[i].hi > segs[i].lo ? (liquidityForTokens(segs[i].lo, segs[i].hi, tok[i]) ?? U128_MAX) : 0n);
  const a = l(u);
  const b = l(d);
  return a > b ? [a, b] : [b, a];
}

function keyBeats(x: Pair, o: Pair): boolean {
  const w = x.b * o.c;
  const wo = o.b * x.c;
  if (w !== wo) return w < wo;
  return x.d > o.d;
}
const sat1 = (x: bigint): bigint => (x > 0n ? x - 1n : 0n);

function vsPair(a: Sqrt, b: Sqrt, c: Sqrt, dh: Sqrt, tU: bigint, tD: bigint): boolean {
  const t = sat1(tU + tD) << 32n;
  const td = tD << 32n;
  const x1 = mulDiv(t, dh - c, dh, UP);
  const y1 = mulDiv(td, b - c, b, DOWN);
  const vs1 = x1 !== null && y1 !== null && x1 <= y1;
  const x2 = mulDiv(sat1(tU) << 32n, a - c, c, UP);
  const y2 = mulDiv(td, b - dh, b, DOWN);
  const vs2 = x2 !== null && y2 !== null && x2 <= y2;
  return vs1 && vs2;
}

function settleValue(t: bigint, claim: bigint, lo: Sqrt, hi: Sqrt): bigint {
  const l = ov(liquidityForTokens(lo, hi, t));
  const m = ov(moneyBetween(l, lo, hi, UP));
  return m > claim ? m - claim : 0n;
}

function dropEntries(edge: Sqrt[], segs: RelaySeg[], tok: bigint[], claim: bigint[], kmask: number, n: number, at: number, w: number): { n: number; kmask: number } {
  for (let k = at; k < n - w; k++) { segs[k] = segs[k + w]; tok[k] = tok[k + w]; claim[k] = claim[k + w]; }
  for (let k = at; k <= n - w; k++) edge[k] = edge[k + w];
  for (let k = n - w; k < n; k++) { segs[k] = { lo: 0n, hi: 0n, money: 0n, fIn: 0n }; tok[k] = 0n; claim[k] = 0n; edge[k + 1] = 0n; }
  return { n: n - w, kmask: (kmask & ((1 << at) - 1)) | ((kmask >>> (at + w)) << at) };
}

function makeRoom(edge: Sqrt[], segs: RelaySeg[], tok: bigint[], claim: bigint[], kmask0: number, n0: number, target: number, pools: [bigint, bigint]): { merges: number; tiers: number; n: number; kmask: number } {
  let n = n0;
  let tiers = 0;
  let kmask = kmask0;
  const kept = (i: number): boolean => tok[i] > 0n || claim[i] > 0n;
  let merges = 0;
  let i = 0;
  while (i < n && n > target) {
    if (!kept(i) && segs[i].lo === segs[i].hi) ({ n, kmask } = dropEntries(edge, segs, tok, claim, kmask, n, i, 1));
    else i++;
  }
  while (n > target) {
    let best: Pair | null = null;
    let up: number | null = null;
    const beats = (c: Pair, b: Pair): boolean => c.tier < b.tier || (c.tier === b.tier && keyBeats(c, b));
    for (let j = 0; j < n; j++) {
      if (!kept(j)) continue;
      if (up !== null && j - up <= 2) {
        const u = up;
        const same = ((kmask >>> u) & 1) === ((kmask >>> j) & 1);
        const c: Pair = { u, d: j, tier: same ? 0 : 1, b: segs[u].hi, c: segs[j].lo, rep: same ? 0 : 1 };

        const l = pairL(segs, tok, u, j);
        if (l[0] > l[1] * 2n) c.tier += 2;
        if (best === null || beats(c, best)) {
          if (!vsPair(segs[u].lo, segs[u].hi, segs[j].lo, segs[j].hi, tok[u], tok[j])) {
            c.tier += 4;
            c.rep += 2;
          }
          if (best === null || beats(c, best)) best = c;
        }
      }
      up = j;
    }
    if (best === null) break;
    const u = best.u;
    const d = best.d;
    tiers |= 1 << best.rep;
    const bu = (kmask >>> u) & 1;
    const bd = (kmask >>> d) & 1;
    const owner = bu === bd || tok[u] > tok[d] ? bu : tok[d] > tok[u] ? bd : 0;
    if (bu !== bd) {
      const x = owner === bu ? d : u;
      let v = settleValue(tok[x], claim[x], segs[x].lo, segs[x].hi);
      const pi = owner === 1 ? 1 : 0;
      if (v > pools[pi]) v = pools[pi];
      pools[pi] -= v;
      pools[1 - pi] = u128(pools[1 - pi] + v);
    }
    segs[u] = { lo: segs[d].lo, hi: segs[u].hi, money: 0n, fIn: 0n };
    tok[u] = u64(tok[u] + tok[d]);
    claim[u] = u128(claim[u] + claim[d]);
    kmask = (kmask & ~(1 << u)) | (owner << u);
    ({ n, kmask } = dropEntries(edge, segs, tok, claim, kmask, n, u + 1, d - u));
    merges++;
  }
  return { merges, tiers, n, kmask };
}

export function relayPots(b: Book, row: SplitRow, add: Pots, take: Pots, circ: bigint): Relay {
  return relayPotsWalked(b, row, add, take, circ, b.sqrtP, b.sqrtLMax);
}

export function relayPotsWalked(b: Book, row: SplitRow, add: Pots, take: Pots, circ: bigint, p0: Sqrt, lmax0: Sqrt): Relay {
  if (b.kpot && accelerated(b)) return relayAsc(b, add, take, circ);
  const wc = b.kpot ? walkedCap(b, p0, lmax0) : null;
  const walked: Caps | null = wc === null ? null : { w: wc, edge: b.bandEdge.slice(0, b.nBands + 1) };
  if (!b.kpot) return relay(b, row, u128(add.c + add.k), circ, u128(take.c + take.k));
  const p = b.sqrtP;
  const f = b.sqrtF;
  const nc0 = b.nC;
  const nb0 = b.nBands;
  if (nb0 > nc0 + 1) fail("SqrtRange");
  let floor = b.floor - b.ckAtF;
  let cpool = u128(b.ckAtF - b.kAtF + add.c);
  let kpool = u128(b.kAtF + add.k);
  const zero = (): RelaySeg => ({ lo: 0n, hi: 0n, money: 0n, fIn: 0n });
  const edge: Sqrt[] = Array(BIDS_MAX + 1).fill(0n);
  const segs: RelaySeg[] = Array.from({ length: BIDS_MAX }, zero);
  const tok: bigint[] = Array(BIDS_MAX).fill(0n);
  const claim: bigint[] = Array(BIDS_MAX).fill(0n);
  let kmask = 0;
  let n = 0;
  let kept = 0;

  for (let i = 0; i < nb0; i++) {
    const isK = isKSeg(b, i);
    const lo = b.bandEdge[i + 1];
    const hi = b.bandEdge[i];
    const fi = b.bandF[i] < b.bandMoney[i] ? b.bandF[i] : b.bandMoney[i];
    const prem = b.bandMoney[i] - fi;
    if (isK) kpool = u128(kpool + prem);
    else cpool = u128(cpool + prem);
    floor = u128(floor + fi);
    const klo = lo > p ? lo : p;
    if (hi > klo && (b.bandTokens[i] > 0n || b.bandFClaim[i] > 0n)) {
      if (n > 0 && edge[n] !== hi) {
        segs[n] = { lo: hi, hi: edge[n], money: 0n, fIn: 0n };
        edge[n + 1] = hi;
        n++;
      }
      edge[n] = hi;
      segs[n] = { lo: klo, hi, money: 0n, fIn: 0n };
      tok[n] = b.bandTokens[i];
      claim[n] = b.bandFClaim[i];
      edge[n + 1] = klo;
      if (isK) kmask |= 1 << n;
      n++;
      kept++;
    } else if (b.bandTokens[i] > 0n) {

      const t = b.bandTokens[i];
      let mine = t;
      if (f !== 0n) {
        const c = ov(flatTokensForMoney(f, b.bandFClaim[i], UP));
        mine = c < t ? c : t;
      }
      b.floorTokens = u64(b.floorTokens + t);
      b.ckFloorTokens = u64(b.ckFloorTokens + t - mine);
      if (isK) b.kFloorTokens = u64(b.kFloorTokens + t - mine);
    }
  }
  if (take.c > cpool || take.k > kpool) fail("Overflow");
  cpool -= take.c;
  kpool -= take.k;
  const r: Relay = { nC: 0, nK: 0, laidC: 0n, laidK: 0n, atF: 0n, kAtF: 0n, merges: 0, tiers: 0, tail: false, kept };
  const room = p > f && f > 0n;

  const pf = room && n > 0 && edge[n] > p ? 1 : 0;
  const target = BIDS_MAX - 3 - pf;
  if (room && n > target && worthLaying(f, p, u128(cpool + kpool), circ)) {
    const pools: [bigint, bigint] = [cpool, kpool];
    const m = makeRoom(edge, segs, tok, claim, kmask, n, target, pools);
    r.merges = m.merges;
    r.tiers = m.tiers;
    n = m.n;
    kmask = m.kmask;
    [cpool, kpool] = pools;
  }
  if (room && pf === 1 && n < BIDS_MAX) {
    segs[n] = { lo: p, hi: edge[n], money: 0n, fIn: 0n };
    edge[n + 1] = p;
    n++;
  }
  const nTop = n;
  let nC = n;
  let kOut = false;
  if (room && n + 1 < BIDS_MAX) {
    if (floor * (1n << 16n) >= f * f) fail("Overflow");
    let backed: bigint | null = null;
    let cap = circ;
    let cs: RelaySeg[];
    let ks: RelaySeg;
    let lc: bigint;
    let fill = false;

    const t0 = sqrtT0(b);

    let cEnd = BIDS_MAX - 1;
    for (;;) {

      const c = mirror(b.ranges, b.nRanges, f, p, cpool, cap, cEnd - n, false, kpool, walked);
      cs = c.segs;
      r.tail = c.tailed;
      const cbot = cs.length > 0 ? cs[cs.length - 1].lo : p;

      ks = kPiece(f, cbot < t0 ? cbot : t0, kpool, cap - c.tokens);

      fill = ks.money > 0n && ks.hi < cbot;
      if (fill && n + cs.length + 2 > BIDS_MAX && cEnd > n) {
        cEnd--;
        continue;
      }
      let fi = ks.fIn;
      for (const g of cs) fi += g.fIn;
      if (fi <= floor || cap === 0n) {
        lc = c.left;
        break;
      }
      if (backed === null) backed = ov(flatTokensForMoney(f, floor, DOWN));
      if (cap > backed) cap = backed;
      else {
        const short = ov(flatTokensForMoney(f, fi - floor, UP));
        const d = short + BigInt(cs.length + 1 + (fill ? 1 : 0)) + 1n;
        cap = cap > d ? cap - d : 0n;
      }
    }
    if (n === 0 && (cs.length > 0 || ks.money > 0n)) edge[0] = p;
    cs.forEach((g, j) => {
      segs[n + j] = g;
      edge[n + j + 1] = g.lo;
      r.laidC += g.money - g.fIn;
    });
    n += cs.length;
    if (fill) {

      segs[n] = { lo: ks.hi, hi: edge[n], money: 0n, fIn: 0n };
      edge[n + 1] = ks.hi;
      n++;
    }
    nC = n;
    cpool = lc;
    if (ks.money > 0n) {
      segs[n] = ks;
      edge[n + 1] = ks.lo;
      r.laidK = ks.money - ks.fIn;
      kpool -= r.laidK;
      n++;
      kOut = true;
    }
  }

  let fIn = 0n;
  for (let i = nTop; i < n; i++) fIn += segs[i].fIn;
  const atF = u128(cpool + kpool);
  if (floor < fIn) fail("Overflow");
  b.floor = u128(floor - fIn + atF);
  b.ckAtF = atF;
  b.kAtF = kpool;
  b.nBands = n;
  b.nC = kOut ? n - 1 : nC;
  if (kmask !== 0) b.kKept = kmask;
  else delete b.kKept;
  b.bandEdge = Array.from({ length: BIDS_MAX + 1 }, (_, i) => (n > 0 && i <= n ? edge[i] : 0n));
  b.bandMoney = segs.map((g, i) => (i < n ? g.money : 0n));
  b.bandF = segs.map((g, i) => (i < n ? g.fIn : 0n));
  b.bandTokens = tok.map((t, i) => (i < n ? t : 0n));
  b.bandFClaim = claim.map((c, i) => (i < n ? c : 0n));
  r.nC = b.nC;
  r.nK = kOut ? 1 : 0;
  r.atF = atF;
  r.kAtF = kpool;
  return r;
}

export const ASC_C_BAND_BPS = 1_500;

export function ascCBandBps(c: bigint, k: bigint): number {
  if (k === 0n || c >= k) return ASC_C_BAND_BPS;
  const x = (BigInt(ASC_C_BAND_BPS) * c + k - 1n) / k;
  return Number(x > 1n ? x : 1n);
}

const toU128 = (x: bigint | null): bigint | null => (x !== null && x <= U128_MAX ? x : null);

export const cBand = (top: Sqrt, money: bigint, cap: bigint): { seg: RelaySeg; tok: bigint } | null => cBandW(top, money, cap, ASC_C_BAND_BPS);

export function cBandW(top: Sqrt, money: bigint, cap: bigint, bps: number): { seg: RelaySeg; tok: bigint } | null {
  if (top === 0n) return null;
  const lo = ov(sqrtScaleDownBps(top, bps));
  if (lo === 0n || lo >= top) return null;
  const empty: RelaySeg = { lo, hi: top, money: 0n, fIn: 0n };
  if (money === 0n || cap === 0n) return { seg: empty, tok: 0n };
  let l = liquidityForMoney(lo, top, money) ?? 0n;
  const lt = liquidityForTokens(lo, top, cap);
  if (lt !== null && lt < l) l = lt;
  for (let i = 0; i <= CUT_NUDGES; i++) {
    if (l === 0n) break;
    const s = slice(l, lo, top, 0n);
    if (s.money <= money && s.tok <= cap) return { seg: { lo, hi: top, money: s.money, fIn: 0n }, tok: s.tok };
    const d = l >> 24n;
    l -= d > 1n ? d : 1n;
  }
  return { seg: empty, tok: 0n };
}

export function kZero(top: Sqrt, left: bigint, cap: bigint): RelaySeg {
  const none: RelaySeg = { lo: 0n, hi: 0n, money: 0n, fIn: 0n };
  if (left === 0n || cap === 0n || top === 0n) return none;
  const l = toU128(shlDiv(left, FRAC, top, DOWN));
  if (l === null || l === 0n) return none;
  const lo0 = sqrtAfterTokens(l, top, cap);
  if (lo0 === null) return none;
  let lo = lo0 > 1n ? lo0 : 1n;
  for (let i = 0; i <= CUT_NUDGES; i++) {
    if (lo >= top) return none;
    const s = slice(l, lo, top, 0n);
    if (s.tok <= cap && s.money <= left) return { lo, hi: top, money: s.money, fIn: 0n };
    lo++;
  }
  return none;
}

export function kBottom(top: Sqrt, left: bigint, cap: bigint): RelaySeg {
  const none: RelaySeg = { lo: 0n, hi: 0n, money: 0n, fIn: 0n };
  if (left === 0n || cap === 0n || top === 0n) return none;
  const v = toU128(shlDiv(left, FRAC, top, UP));
  const x = v === null ? null : toU128(shlDiv(v, FRAC, cap, UP));
  const lo = x !== null && x < top ? (x > 1n ? x : 1n) : ov(sqrtScaleDownBps(top, ASC_C_BAND_BPS));
  if (lo === 0n || lo >= top) return none;
  let l = liquidityForMoney(lo, top, left) ?? 0n;
  const lt = liquidityForTokens(lo, top, cap);
  if (lt !== null && lt < l) l = lt;
  for (let i = 0; i <= CUT_NUDGES; i++) {
    if (l === 0n) break;
    const s = slice(l, lo, top, 0n);
    if (s.money <= left && s.tok <= cap) return { lo, hi: top, money: s.money, fIn: 0n };
    const d = l >> 24n;
    l -= d > 1n ? d : 1n;
  }
  return none;
}

export function relayPotsAtAccelerate(b: Book, _row: SplitRow, circ: bigint): Relay {
  return relayAsc(b, { c: 0n, k: 0n }, { c: 0n, k: 0n }, circ);
}

function relayAsc(b: Book, add: Pots, take: Pots, circ: bigint): Relay {
  const p = b.sqrtP;
  const nc0 = b.nC;
  const nb0 = b.nBands;
  if (nb0 > nc0 + 1) fail("SqrtRange");
  const floorOwn = b.floor - b.ckAtF;
  let cpool = u128(b.ckAtF - b.kAtF + add.c);
  let kpool = u128(b.kAtF + add.k);
  const zero = (): RelaySeg => ({ lo: 0n, hi: 0n, money: 0n, fIn: 0n });
  const edge: Sqrt[] = Array(BIDS_MAX + 1).fill(0n);
  const segs: RelaySeg[] = Array.from({ length: BIDS_MAX }, zero);
  const tok: bigint[] = Array(BIDS_MAX).fill(0n);
  const claim: bigint[] = Array(BIDS_MAX).fill(0n);
  let kmask = 0;
  let n = 0;
  let kept = 0;
  for (let i = 0; i < nb0; i++) {
    const isK = isKSeg(b, i);
    const lo = b.bandEdge[i + 1];
    const hi = b.bandEdge[i];
    const m = b.bandMoney[i];
    if (isK) kpool = u128(kpool + m);
    else cpool = u128(cpool + m);
    const klo = lo > p ? lo : p;
    if (hi > klo && (b.bandTokens[i] > 0n || b.bandFClaim[i] > 0n)) {
      if (n > 0 && edge[n] !== hi) {
        segs[n] = { lo: hi, hi: edge[n], money: 0n, fIn: 0n };
        edge[n + 1] = hi;
        n++;
      }
      edge[n] = hi;
      segs[n] = { lo: klo, hi, money: 0n, fIn: 0n };
      tok[n] = b.bandTokens[i];
      claim[n] = b.bandFClaim[i];
      edge[n + 1] = klo;
      if (isK) kmask |= 1 << n;
      n++;
      kept++;
    } else if (b.bandTokens[i] > 0n) {

      const t = b.bandTokens[i];
      b.floorTokens = u64(b.floorTokens + t);
      b.ckFloorTokens = u64(b.ckFloorTokens + t);
      if (isK) b.kFloorTokens = u64(b.kFloorTokens + t);
    }
  }
  if (take.c > cpool || take.k > kpool) fail("Overflow");
  cpool -= take.c;
  kpool -= take.k;
  const r: Relay = { nC: 0, nK: 0, laidC: 0n, laidK: 0n, atF: 0n, kAtF: 0n, merges: 0, tiers: 0, tail: false, kept };

  const pf = n > 0 && edge[n] > p ? 1 : 0;
  const target = BIDS_MAX - 2 - pf;
  if (n > target) {
    const pools: [bigint, bigint] = [cpool, kpool];
    const m = makeRoom(edge, segs, tok, claim, kmask, n, target, pools);
    r.merges = m.merges;
    r.tiers = m.tiers;
    n = m.n;
    kmask = m.kmask;
    [cpool, kpool] = pools;
  }
  if (pf === 1 && n < BIDS_MAX) {
    segs[n] = { lo: p, hi: edge[n], money: 0n, fIn: 0n };
    edge[n + 1] = p;
    n++;
  }
  if (n === 0) edge[0] = p;
  let cap = circ;
  let kt = edge[n];
  if (n < BIDS_MAX) {
    const cb = cBandW(edge[n], cpool, circ, ascCBandBps(cpool, kpool));
    if (cb !== null && cb.seg.money > 0n) {
      segs[n] = cb.seg;
      edge[n + 1] = cb.seg.lo;
      r.laidC = cb.seg.money;
      cpool -= cb.seg.money;
      cap -= cb.tok < cap ? cb.tok : cap;
      n++;
      kt = cb.seg.lo;
    }
  }
  const nCount = n;
  let kOut = false;
  const ks = kBottom(kt, kpool, cap < U64_MAX ? cap : U64_MAX);
  if (ks.money > 0n && n < BIDS_MAX) {
    segs[n] = ks;
    edge[n + 1] = ks.lo;
    r.laidK = ks.money;
    kpool -= ks.money;
    n++;
    kOut = true;
  }
  const atF = u128(cpool + kpool);
  b.floor = u128(floorOwn + atF);
  b.ckAtF = atF;
  b.kAtF = kpool;
  b.nBands = n;
  b.nC = kOut ? n - 1 : nCount;
  if (kmask !== 0) b.kKept = kmask;
  else delete b.kKept;
  b.bandEdge = Array.from({ length: BIDS_MAX + 1 }, (_, i) => (n > 0 && i <= n ? edge[i] : 0n));
  b.bandMoney = segs.map((g, i) => (i < n ? g.money : 0n));
  b.bandF = segs.map(() => 0n);
  b.bandTokens = tok.map((t, i) => (i < n ? t : 0n));
  b.bandFClaim = claim.map((c, i) => (i < n ? c : 0n));
  r.nC = b.nC;
  r.nK = kOut ? 1 : 0;
  r.atF = atF;
  r.kAtF = kpool;
  return r;
}

export function kpotUpgrade(b: Book, row: SplitRow, circ: bigint): void {
  if (b.kpot) return;
  b.kpot = true;
  if (!b.accumulating) return;
  let kAt = b.ckAtF / 2n;
  for (let i = b.nC; i < b.nBands; i++) {
    const fi = b.bandF[i] < b.bandMoney[i] ? b.bandF[i] : b.bandMoney[i];
    const prem = b.bandMoney[i] - fi;

    b.floor = u128(b.floor + b.bandMoney[i]);
    b.ckAtF = u128(b.ckAtF + prem);
    kAt = u128(kAt + prem);
    b.bandMoney[i] = 0n;
    b.bandF[i] = 0n;
  }
  b.kAtF = kAt;
  b.kFloorTokens = 0n;
  b.nC = b.nBands;
  relayPots(b, row, { c: 0n, k: 0n }, { c: 0n, k: 0n }, circ);
}
