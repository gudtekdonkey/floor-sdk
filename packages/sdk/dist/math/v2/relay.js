

import { fail } from "../index.js";
import { BIDS_MAX, KIND_BONDING, isK as isKSeg, rangeIsFlat, rangeLiquidity } from "./book.js";

import { FRAC, flatMoneyForTokens, flatTokensForMoney, liquidityForMoney, liquidityForTokens, moneyBetween, sqrtAfterTokens, tokensBetween } from "./sqrt.js";

import { DOWN, UP, U128_MAX, U64_MAX, divW, isqrt, mulDiv, shlDiv } from "./wide.js";

const CUT_NUDGES = 8;

const ov =    (x          )    => (x === null ? fail("Overflow") : x);
const isOverflow = (e         )          => e instanceof Error && (e                     ).code === "Overflow";
const u128 = (x        )         => (x > U128_MAX ? fail("Overflow") : x);
const u64 = (x        )         => (x > U64_MAX ? fail("Overflow") : x);

function slice(l        , a      , hi      , sqrtF      )                                              {
  const money = ov(moneyBetween(l, a, hi, DOWN));
  const tok = ov(tokensBetween(l, a, hi, UP));
  const f = ov(flatMoneyForTokens(sqrtF, tok, UP));
  return { money, tok, fIn: f < money ? f : money };
}

function cutRoot(l        , hi      , sqrtF      , left        )              {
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

function absorb(sqrtF      , edge      , left        )           {
  if (edge <= sqrtF) return { lo: 0n, hi: 0n, money: 0n, fIn: 0n };
  const money = ov(mulDiv(left, edge, edge - sqrtF, DOWN));
  const f = ov(mulDiv(money, sqrtF, edge, UP));
  return { lo: sqrtF, hi: edge, money, fIn: f < money ? f : money };
}

function cutSlice(l        , lo      , hi      , sqrtF      , left        , tokLeft        , tok        )                                        {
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

function segTokens(g          )         {
  return g.money === 0n ? 0n : ov(tokensBetween(ov(liquidityForMoney(g.lo, g.hi, g.money)), g.lo, g.hi, UP));
}

function cTail(sqrtF      , top      , left        , kpool        , tokLeft        )                                        {
  try {
    return cTailIn(sqrtF, top, left, kpool, tokLeft);
  } catch (e) {

    if (isOverflow(e)) return null;
    throw e;
  }
}
function cTailIn(sqrtF      , top      , left        , kpool        , tokLeft        )                                        {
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

export function mirror(ranges                  , nRanges        , sqrtF      , top0      , premium        , tokCap        , segMax         = BIDS_MAX, absorbLast          = false, tail                = null)                                                                      {
  const segs             = [];
  let tailed = false;
  let left = premium;
  let tokLeft = tokCap;
  let top = top0;
  if (left === 0n || tokLeft === 0n || segMax <= 0 || top <= sqrtF) return { segs, tokens: 0n, left, tailed };
  let cutDone = false;
  let skipped                                        = null;
  for (let i = nRanges - 1; i >= 0; i--) {
    const r = ranges[i];
    if (r.kind === KIND_BONDING || rangeIsFlat(r) || r.sqrtA >= top) continue;
    const hi = top < r.sqrtB ? top : r.sqrtB;
    const lo = r.sqrtA > sqrtF ? r.sqrtA : sqrtF;
    if (hi <= lo) continue;
    const l = ov(rangeLiquidity(r));
    if (l === 0n) continue;
    if (absorbLast && segs.length + 1 === segMax) break;
    const w = slice(l, lo, hi, sqrtF);
    if (w.money - w.fIn <= left && w.tok <= tokLeft) {

      if (tail !== null && segs.length + 1 === segMax && w.money - w.fIn < left && w.tok < tokLeft) {
        skipped = { seg: { lo, hi, money: w.money, fIn: w.fIn }, tok: w.tok };
        break;
      }
      segs.push({ lo, hi, money: w.money, fIn: w.fIn });
      left -= w.money - w.fIn;
      tokLeft -= w.tok;
      top = lo;
      if (left === 0n || tokLeft === 0n || segs.length === segMax) break;
      continue;
    }
    const c = cutSlice(l, lo, hi, sqrtF, left, tokLeft, w.tok);
    if (c !== null) {
      segs.push(c.seg);
      left -= c.seg.money - c.seg.fIn;
      tokLeft -= c.tok;
      top = c.seg.lo;
    }
    cutDone = true;
    break;
  }

  if (tail !== null && !cutDone && left > 0n && tokLeft > 0n && top > sqrtF && segs.length < segMax) {
    const ct = cTail(sqrtF, top, left, tail, tokLeft);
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

                                                     

export function relay(b      , row          , extraCk        , circ        , ckOut = 0n)        {
  const p = b.sqrtP;
  const f = b.sqrtF;
  const zero = ()           => ({ lo: 0n, hi: 0n, money: 0n, fIn: 0n });

  let pool = u128(b.ckAtF + extraCk);
  let floor = b.floor - b.ckAtF;
  const edge         = Array(BIDS_MAX + 1).fill(0n);
  const segs             = Array.from({ length: BIDS_MAX }, zero);
  const tok           = Array(BIDS_MAX).fill(0n);
  const claim           = Array(BIDS_MAX).fill(0n);
  const cflag            = Array(BIDS_MAX).fill(false);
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
      cflag[n] = i < b.nC;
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
  const r        = { nC: 0, nK: 0, laidC: 0n, laidK: 0n, atF: 0n, kAtF: 0n, merges: 0, tiers: 0, tail: false, kept };
  let lk = pool;
  if (room && n + 1 < BIDS_MAX) {

    const cp = ov(mulDiv(pool, BigInt(row.cShareBps), 10_000n, DOWN));
    const backed = ov(flatTokensForMoney(f, floor, DOWN));
    let cap = circ;
    let laid            ;
    let nc        ;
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

function pieceTokens(g          )         {
  return g.money === 0n ? 0n : ov(tokensBetween(ov(liquidityForMoney(g.lo, g.hi, g.money)), g.lo, g.hi, UP));
}

export function kPiece(sqrtF      , top      , left        , cap        )           {
  try {
    return kPieceIn(sqrtF, top, left, cap);
  } catch (e) {

    if (isOverflow(e)) return { lo: 0n, hi: 0n, money: 0n, fIn: 0n };
    throw e;
  }
}
function kPieceIn(sqrtF      , top      , left        , cap        )           {
  const none           = { lo: 0n, hi: 0n, money: 0n, fIn: 0n };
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

function kPieceSearch(sqrtF      , top      , bad        , cap        )           {
  const none           = { lo: 0n, hi: 0n, money: 0n, fIn: 0n };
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

const addU128 = (a        , b        )                => (a + b > U128_MAX ? null : a + b);

export const ROOM_MIN_SHARE_LOG2 = 20n;

export function worthLaying(f      , p      , m        , circ        )          {
  if (circ === 0n || m === 0n || p <= f) return false;

  let s          ;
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

export function relayBook(b      , row          , circ        )        {
  if (!b.kpot || !b.graduated) return { nC: 0, nK: 0, laidC: 0n, laidK: 0n, atF: 0n, kAtF: 0n, merges: 0, tiers: 0, tail: false, kept: 0 };
  return relayPots(b, row, { c: 0n, k: 0n }, { c: 0n, k: 0n }, circ);
}

function keyBeats(x      , o      )          {
  const w = x.b * o.c;
  const wo = o.b * x.c;
  if (w !== wo) return w < wo;
  return x.d > o.d;
}
const sat1 = (x        )         => (x > 0n ? x - 1n : 0n);

function vsPair(a      , b      , c      , dh      , tU        , tD        )          {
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

function settleValue(t        , claim        , lo      , hi      )         {
  const l = ov(liquidityForTokens(lo, hi, t));
  const m = ov(moneyBetween(l, lo, hi, UP));
  return m > claim ? m - claim : 0n;
}

function dropEntries(edge        , segs            , tok          , claim          , kmask        , n        , at        , w        )                               {
  for (let k = at; k < n - w; k++) { segs[k] = segs[k + w]; tok[k] = tok[k + w]; claim[k] = claim[k + w]; }
  for (let k = at; k <= n - w; k++) edge[k] = edge[k + w];
  for (let k = n - w; k < n; k++) { segs[k] = { lo: 0n, hi: 0n, money: 0n, fIn: 0n }; tok[k] = 0n; claim[k] = 0n; edge[k + 1] = 0n; }
  return { n: n - w, kmask: (kmask & ((1 << at) - 1)) | ((kmask >>> (at + w)) << at) };
}

function makeRoom(edge        , segs            , tok          , claim          , kmask0        , n0        , target        , pools                  )                                                              {
  let n = n0;
  let tiers = 0;
  let kmask = kmask0;
  const kept = (i        )          => tok[i] > 0n || claim[i] > 0n;
  let merges = 0;
  let i = 0;
  while (i < n && n > target) {
    if (!kept(i) && segs[i].lo === segs[i].hi) ({ n, kmask } = dropEntries(edge, segs, tok, claim, kmask, n, i, 1));
    else i++;
  }
  while (n > target) {
    let best              = null;
    let up                = null;
    const beats = (c      , b      )          => c.tier < b.tier || (c.tier === b.tier && keyBeats(c, b));
    for (let j = 0; j < n; j++) {
      if (!kept(j)) continue;
      if (up !== null && j - up <= 2) {
        const u = up;
        const same = ((kmask >>> u) & 1) === ((kmask >>> j) & 1);
        const c       = { u, d: j, tier: same ? 0 : 1, b: segs[u].hi, c: segs[j].lo };
        if (best === null || beats(c, best)) {
          if (!vsPair(segs[u].lo, segs[u].hi, segs[j].lo, segs[j].hi, tok[u], tok[j])) c.tier += 2;
          if (best === null || beats(c, best)) best = c;
        }
      }
      up = j;
    }
    if (best === null) break;
    const u = best.u;
    const d = best.d;
    tiers |= 1 << best.tier;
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

export function relayPots(b      , row          , add      , take      , circ        )        {
  if (!b.kpot) return relay(b, row, u128(add.c + add.k), circ, u128(take.c + take.k));
  const p = b.sqrtP;
  const f = b.sqrtF;
  const nc0 = b.nC;
  const nb0 = b.nBands;
  if (nb0 > nc0 + 1) fail("SqrtRange");
  let floor = b.floor - b.ckAtF;
  let cpool = u128(b.ckAtF - b.kAtF + add.c);
  let kpool = u128(b.kAtF + add.k);
  const zero = ()           => ({ lo: 0n, hi: 0n, money: 0n, fIn: 0n });
  const edge         = Array(BIDS_MAX + 1).fill(0n);
  const segs             = Array.from({ length: BIDS_MAX }, zero);
  const tok           = Array(BIDS_MAX).fill(0n);
  const claim           = Array(BIDS_MAX).fill(0n);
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
  const r        = { nC: 0, nK: 0, laidC: 0n, laidK: 0n, atF: 0n, kAtF: 0n, merges: 0, tiers: 0, tail: false, kept };
  const room = p > f && f > 0n;

  const pf = room && n > 0 && edge[n] > p ? 1 : 0;
  const target = BIDS_MAX - 3 - pf;
  if (room && n > target && worthLaying(f, p, u128(cpool + kpool), circ)) {
    const pools                   = [cpool, kpool];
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
    let backed                = null;
    let cap = circ;
    let cs            ;
    let ks          ;
    let lc        ;
    for (;;) {

      const c = mirror(b.ranges, b.nRanges, f, p, cpool, cap, BIDS_MAX - 1 - n, false, kpool);
      cs = c.segs;
      r.tail = c.tailed;
      const ktop = cs.length > 0 ? cs[cs.length - 1].lo : p;

      ks = kPiece(f, ktop, kpool, cap - c.tokens);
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
        const d = short + BigInt(cs.length + 1) + 1n;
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

export function kpotUpgrade(b      , row          , circ        )       {
  if (b.kpot) return;
  b.kpot = true;
  if (!b.graduated) return;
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
