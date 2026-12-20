

import { fail } from "../index.ts";
import { U128_MAX, U64_MAX, UP } from "./wide.ts";
import {
  Undo, accelerated, cMoney, ckHeld, cloneBook, kMoney, fClaims, fOwn, feesAt, feesNow, MAX_WALK_STEPS, moneyHeld, tokensHeld, walkDownAcc, walkUpFrom,
} from "./book.ts";
import type { Book } from "./book.ts";
import { FeeAcc, LEG_BACKING, cheaper, feeTotal, netFromGross } from "./fees.ts";
import { kpotUpgrade, relayPots, relayPotsWalked } from "./relay.ts";
import type { Relay } from "./relay.ts";
import { recycle, RECYCLE_STACKS } from "./recycle.ts";
import { accelerateMove, backedSqrt, stackSoldOut } from "./release.ts";
import { shareSplit, split, splitAccelerated } from "./split.ts";
import { TS_MAX, assignOverlay, cloneOverlay, split as tsSplit, startBuy } from "./tail_stack.ts";
import type { Overlay } from "./tail_stack.ts";
import { flatMoneyForTokens } from "./sqrt.ts";
import type { Split, SplitRow } from "./split.ts";
import type { Sqrt } from "./sqrt.ts";
import { sCirc } from "./supply.ts";
import type { Supply } from "./supply.ts";

export interface BookBuy {
  gross: bigint; net: bigint; refund: bigint; tokens: bigint; fees: bigint[]; fromResale: bigint; fromFirst: bigint;
  steps: number; budgetHit: boolean; accumulatingNow: boolean; sqrtBefore: Sqrt; sqrtAfter: Sqrt;

  split: Split;

  relay: Relay;

  acceleratedNow: bigint | null;
}
export interface BookSell {
  tokensIn: bigint; unfilled: bigint; gross: bigint; fees: bigint[]; out: bigint; steps: number; sqrtBefore: Sqrt; sqrtAfter: Sqrt;
  fromF: bigint; fromK: bigint; fromC: bigint;

  relay: Relay;

  recycled: bigint; recycleKept: bigint;
}

const noSplit = (): Split => ({ dF: 0n, ckAdd: 0n, ckTake: 0n, cAdd: 0n, kAdd: 0n, cTake: 0n, kTake: 0n, ms: 0n, booked: [0n, 0n, 0n, 0n], sqrtFNew: 0n });
const noRelay = (): Relay => ({ nC: 0, nK: 0, laidC: 0n, laidK: 0n, atF: 0n, kAtF: 0n, merges: 0, tiers: 0, tail: false, kept: 0 });
const add = (a: bigint, b: bigint): bigint => (a + b > U128_MAX ? fail("Overflow") : a + b);

function upgrade(b: Book, row: SplitRow, sup: Supply): void {
  if (b.kpot) return;
  kpotUpgrade(b, row, b.accumulating ? sCirc(b, sup) : 0n);
}

function commit(dst: Book, src: Book): void {
  Object.assign(dst, src);

  if (src.kKept === undefined) delete dst.kKept;
}

type Side = { row: SplitRow; sup: Supply } | null;

function buyOn(book: Book, side: Side, gross: bigint, minTokens: bigint, walkSteps: number, keep = true, ts?: Overlay): BookBuy {
  const ppm = feesNow(book);
  const budget = netFromGross(gross, ppm);
  if (budget === 0n) fail("NothingToDo");
  const w = cloneBook(book);

  if (side !== null) upgrade(w, side.row, side.sup);
  const p0 = w.sqrtP;
  const lmax0 = w.sqrtLMax;
  const u = new Undo();

  const acc = new FeeAcc(ppm);

  const f0 = accelerated(w) && ts !== undefined && side !== null ? backedSqrt(w, sCirc(w, side.sup)) : w.sqrtF;
  if (ts !== undefined) startBuy(ts);
  let walked = walkUpFrom(w, budget, { money: 0n, tokens: 0n, fromResale: 0n, fromFirst: 0n, steps: 0, budgetHit: false, accumulatingNow: false }, acc, walkSteps, u, ts);
  const c = cheaper(ppm, feesAt(w, w.sqrtP));
  if (c.some((x, i) => x !== ppm[i]) && walked.tokens > 0n) {
    const spent = walked.money + feeTotal(acc.legs());
    if (spent > U128_MAX || spent > gross) fail("Overflow");
    const budget2 = netFromGross(gross - spent, c);
    if (budget2 > 0n) walked = walkUpFrom(w, budget2, walked, acc, walkSteps, u, ts);
  }
  if (walked.tokens === 0n) fail(tokensHeld(w) === 0n ? "BookEmpty" : "NothingToDo");
  if (walked.tokens < minTokens) fail("SlippageExceeded");
  const fees = acc.legs();
  const paid = walked.money + feeTotal(fees);
  if (paid > U128_MAX || paid > gross) fail("Overflow");

  const asc = accelerated(w) && side !== null;
  const ascFee = asc ? shareSplit(fees[LEG_BACKING], side.row.cShareBps) : ([0n, 0n] as [bigint, bigint]);
  if (!asc) w.floor = add(w.floor, fees[LEG_BACKING]);
  let sp = noSplit();
  let acceleratedNow: bigint | null = null;
  let rl = noRelay();

  const tsSum = ts !== undefined ? tsProceeds(ts, f0, side?.row.cShareBps ?? 0, asc) : null;
  if (tsSum !== null && tsSum.any && !w.accumulating) fail("Overflow");
  if (w.accumulating && side !== null) {

    const sNew = sCirc(w, side.sup) + (tsSum?.tokens ?? 0n);

    if (u.bought.length > 0) {
      sp = accelerated(w)
        ? splitAccelerated(side.row, u.bought)
        : split(side.row, w.ranges.slice(0, w.nRanges), {
            sqrtF: w.sqrtF, sqrtP1: w.sqrtP, fTotal: fOwn(w) + (tsSum?.f ?? 0n), fClaims: fClaims(w), c0: cMoney(w), k0: kMoney(w), held: ckHeld(w), sNew,
            fees: feeTotal(fees),
          }, u.bought);
      w.floor = add(w.floor, sp.dF);
      w.sqrtF = sp.sqrtFNew;
    }
    if (tsSum !== null && tsSum.any) {
      w.floor = add(w.floor, tsSum.f);
      sp = fold(sp, tsSum);
    }

    rl = relayPotsWalked(w, side.row, { c: sp.cAdd + ascFee[0], k: sp.kAdd + ascFee[1] }, { c: sp.cTake, k: sp.kTake }, sNew, p0, lmax0);

    if (stackSoldOut(w)) {

      const toTeam = accelerateMove(w, side.row, sCirc(w, side.sup)).toTeam;
      acceleratedNow = toTeam;
    }
  }
  const r: BookBuy = {
    gross, net: walked.money, refund: gross - paid, tokens: walked.tokens, fees, fromResale: walked.fromResale, fromFirst: walked.fromFirst,
    steps: walked.steps, budgetHit: walked.budgetHit, accumulatingNow: walked.accumulatingNow, sqrtBefore: book.sqrtP, sqrtAfter: w.sqrtP,
    split: sp, relay: rl, acceleratedNow,
  };
  if (keep) commit(book, w);
  return r;
}

interface TsSum { any: boolean; tokens: bigint; f: bigint; c: bigint; k: bigint; booked: bigint[] }

function tsProceeds(o: Overlay, sqrtF0: bigint, cShareBps: number, asc = false): TsSum {
  const t: TsSum = { any: false, tokens: 0n, f: 0n, c: 0n, k: 0n, booked: [0n, 0n, 0n, 0n] };
  for (let k = 0; k < TS_MAX; k++) {
    const s = o.sold[k];
    if (s.tokens === 0n && s.money === 0n) continue;
    const flat = flatMoneyForTokens(sqrtF0, s.tokens, UP);
    if (flat === null) fail("Overflow");

    const cost = asc && sqrtF0 === 0n ? s.money : asc && (flat as bigint) > s.money ? s.money : (flat as bigint);
    let pr;
    try {
      pr = tsSplit(s.money, cost, o.platformPpm, o.floorPpm, o.ranges[k].terms, cShareBps);
    } catch {
      return fail("Overflow");
    }
    if (asc) {

      const [c, kk] = shareSplit(pr.f, cShareBps);
      pr = { ...pr, c: add(pr.c, c), k: add(pr.k, kk), f: 0n };
    }
    o.proceeds[k] = pr;
    t.any = true;
    t.tokens += s.tokens;
    if (t.tokens > U64_MAX) fail("Overflow");
    t.f = add(t.f, pr.f); t.c = add(t.c, pr.c); t.k = add(t.k, pr.k);
    [pr.team, pr.holders, pr.platform, pr.floor].forEach((x, i) => { t.booked[i] = add(t.booked[i], x); });
  }
  return t;
}

function fold(sp: Split, t: TsSum): Split {
  const r: Split = { ...sp, booked: [...sp.booked] };
  r.dF = add(r.dF, t.f);
  r.cAdd = add(r.cAdd, t.c);
  r.kAdd = add(r.kAdd, t.k);
  r.ckAdd = add(r.ckAdd, add(t.c, t.k));
  t.booked.forEach((x, i) => {
    r.booked[i] = add(r.booked[i], x);
    r.ms = add(r.ms, x);
  });
  return r;
}

export function buyTs(book: Book, row: SplitRow, sup: Supply, gross: bigint, minTokens: bigint, ov: Overlay, opts: { walkSteps?: number } = {}): BookBuy {
  const keep = cloneOverlay(ov);
  try {
    return buyOn(book, { row, sup }, gross, minTokens, opts.walkSteps ?? MAX_WALK_STEPS, true, ov);
  } catch (e) {
    assignOverlay(ov, keep);
    throw e;
  }
}

export function quoteBuyTs(book: Book, row: SplitRow, sup: Supply, gross: bigint, ov: Overlay, walkSteps: number = MAX_WALK_STEPS): { buy: BookBuy; overlay: Overlay } {
  const o = cloneOverlay(ov);
  const buy = buyOn(book, { row, sup }, gross, 0n, walkSteps, false, o);
  return { buy, overlay: o };
}

function sellOn(book: Book, side: Side, tokens: bigint, minOut: bigint, keep = true): BookSell {
  if (tokens === 0n) fail("NothingToDo");
  const w = cloneBook(book);
  if (side !== null) upgrade(w, side.row, side.sup);
  const ppm = feesNow(w);

  const acc = new FeeAcc(ppm);
  const walked = walkDownAcc(w, tokens, acc);
  const fees = acc.legs();
  const total = feeTotal(fees);
  if (walked.tokens === 0n || walked.money <= total) fail(walked.money === 0n && moneyHeld(w) === 0n ? "BookEmpty" : "NothingToDo");
  const out = walked.money - total;
  if (out < minOut) fail("SlippageExceeded");

  const asc = accelerated(w) && side !== null;
  const ascFee = asc ? shareSplit(fees[LEG_BACKING], side.row.cShareBps) : ([0n, 0n] as [bigint, bigint]);
  if (!asc) w.floor = add(w.floor, fees[LEG_BACKING]);

  const rl = w.accumulating && side !== null ? relayPots(w, side.row, { c: ascFee[0], k: ascFee[1] }, { c: 0n, k: 0n }, sCirc(w, side.sup)) : noRelay();

  const rc = w.accumulating && side !== null && side.row.recycle === RECYCLE_STACKS ? recycle(w, RECYCLE_STACKS) : { tokens: 0n, kept: 0n };
  const r: BookSell = {
    tokensIn: tokens, unfilled: tokens - walked.tokens, gross: walked.money, fees, out, steps: walked.steps, sqrtBefore: book.sqrtP, sqrtAfter: w.sqrtP,
    fromF: walked.fromF, fromK: walked.fromK, fromC: walked.fromC, relay: rl, recycled: rc.tokens, recycleKept: rc.kept,
  };
  if (keep) commit(book, w);
  return r;
}

export function buy(book: Book, row: SplitRow, sup: Supply, gross: bigint, minTokens: bigint, opts: { walkSteps?: number } = {}): BookBuy {
  return buyOn(book, { row, sup }, gross, minTokens, opts.walkSteps ?? MAX_WALK_STEPS);
}

export function sell(book: Book, row: SplitRow, sup: Supply, tokens: bigint, minOut: bigint): BookSell {
  return sellOn(book, { row, sup }, tokens, minOut);
}

export const quoteBuy = (book: Book, row: SplitRow, sup: Supply, gross: bigint, walkSteps: number = MAX_WALK_STEPS): BookBuy =>
  buyOn(book, { row, sup }, gross, 0n, walkSteps, false);
export const quoteSell = (book: Book, row: SplitRow, sup: Supply, tokens: bigint): BookSell => sellOn(book, { row, sup }, tokens, 0n, false);

export function buyMinTokens(b: Book, row: SplitRow, sup: Supply, gross: bigint, slippageBps: number, walkSteps: number = MAX_WALK_STEPS): bigint {
  const less = buyLessIn(gross, slippageBps);

  return slippageBps === 10_000 ? 0n : buy(cloneBook(b), row, sup, less, 0n, { walkSteps }).tokens;
}

export function buyLessIn(gross: bigint, slippageBps: number): bigint {

  if (!Number.isInteger(slippageBps) || slippageBps < 0 || slippageBps > 10_000) fail("VaultShareOutOfRange");
  return (gross * BigInt(10_000 - slippageBps)) / 10_000n;
}

export function bookBuy(book: Book, gross: bigint, minTokens: bigint, walkSteps: number = MAX_WALK_STEPS): BookBuy {
  return buyOn(book, null, gross, minTokens, walkSteps);
}

export function bookSell(book: Book, tokens: bigint, minOut: bigint): BookSell {
  return sellOn(book, null, tokens, minOut);
}

export const quoteBookBuy = (book: Book, gross: bigint, walkSteps: number = MAX_WALK_STEPS): BookBuy => buyOn(book, null, gross, 0n, walkSteps, false);
export const quoteBookSell = (book: Book, tokens: bigint): BookSell => sellOn(book, null, tokens, 0n, false);
