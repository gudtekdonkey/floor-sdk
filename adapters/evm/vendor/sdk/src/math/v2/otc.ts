

import { DOWN, UP, U128_MAX, divW, mulDiv, shrW } from "./wide.ts";
import type { Sqrt } from "./sqrt.ts";
import { flatMoneyForTokens } from "./sqrt.ts";
import type { SplitRow } from "./split.ts";
import { shareSplit } from "./split.ts";
import { dealFee } from "./team.ts";
import { DEAL_ESCROW_FEE_BPS } from "./escrow.ts";
import { teamMinLockSecs } from "./otc-locks.ts";

export const OTC_MODE_FIXED = 0;
export const OTC_MODE_DISCOUNT = 1;
export const OTC_MODE_FLOOR = 2;
export const OTC_MAX_DISCOUNT_BPS = 9_999;

export const OTC_MAX_FLOOR_BPS = 50_000;

export const OTC_MAX_LOCK_SECS = 157_788_000n;

export const OTC_ERRORS = ["Zero", "Overflow", "Mode", "Discount", "PriceZero", "Lock", "MinFill", "Expiry", "Expired", "FillSmall", "FillBig", "Cost", "NotDue", "TradedNow", "BelowFloorCost", "LockShort", "AllowanceShort", "Paused", "StackShort", "NotStack", "NoFloor"] as const;
export type OtcError = (typeof OTC_ERRORS)[number];
export type OtcResult<T> = { ok: true; value: T } | { ok: false; err: OtcError };

export interface OtcTerms { mode: number; priceX64: bigint; discountBps: number; lockSecs: bigint; minFill: bigint; expiresAt: bigint }
export interface OtcFill { tokens: bigint; cost: bigint; priceX64: bigint; unlockAt: bigint; remaining: bigint }

const I64_MAX = (1n << 63n) - 1n;
const ok = <T>(value: T): OtcResult<T> => ({ ok: true, value });
const no = <T>(err: OtcError): OtcResult<T> => ({ ok: false, err });

export function checkOffer(t: OtcTerms, amount: bigint, now: bigint): OtcResult<null> {
  if (amount === 0n) return no("Zero");
  if (t.mode !== OTC_MODE_FIXED && t.mode !== OTC_MODE_DISCOUNT && t.mode !== OTC_MODE_FLOOR) return no("Mode");
  if ((t.mode === OTC_MODE_FIXED && t.discountBps !== 0) || (t.mode === OTC_MODE_DISCOUNT && t.discountBps > OTC_MAX_DISCOUNT_BPS) || (t.mode === OTC_MODE_FLOOR && t.discountBps > OTC_MAX_FLOOR_BPS)) return no("Discount");
  if (t.mode === OTC_MODE_FIXED && t.priceX64 === 0n) return no("PriceZero");
  if (t.lockSecs > OTC_MAX_LOCK_SECS) return no("Lock");
  if (t.minFill === 0n || t.minFill > amount) return no("MinFill");
  if (t.expiresAt !== 0n && t.expiresAt <= now) return no("Expiry");
  return ok(null);
}

export const otcExpired = (expiresAt: bigint, now: bigint): boolean => expiresAt !== 0n && now >= expiresAt;

export function otcFillPriceX64(t: OtcTerms, sqrtP: bigint, sqrtF: bigint): OtcResult<bigint> {
  let p: bigint;
  if (t.mode === OTC_MODE_FIXED) p = t.priceX64;
  else if (t.mode === OTC_MODE_FLOOR) {
    if (t.discountBps > OTC_MAX_FLOOR_BPS) return no("Discount");
    if (sqrtF === 0n) return no("PriceZero");
    const w = shrW(sqrtF * sqrtF * BigInt(10_000 + t.discountBps), 80, UP);
    const q = divW(w, 10_000n, UP);
    if (q === null || q > U128_MAX) return no("Overflow");
    p = q > t.priceX64 ? q : t.priceX64;
  } else if (t.mode !== OTC_MODE_DISCOUNT) return no("Mode");
  else {
    if (t.discountBps > OTC_MAX_DISCOUNT_BPS) return no("Discount");
    const w = shrW(sqrtP * sqrtP * BigInt(10_000 - t.discountBps), 80, UP);
    const q = divW(w, 10_000n, UP);
    if (q === null || q > U128_MAX) return no("Overflow");
    p = q > t.priceX64 ? q : t.priceX64;
  }
  return p === 0n ? no("PriceZero") : ok(p);
}

export function otcFillCost(tokens: bigint, priceX64: bigint): OtcResult<bigint> {
  const c = shrW(tokens * priceX64, 64, UP);
  return c > U128_MAX ? no("Overflow") : ok(c);
}

export function otcFill(t: OtcTerms, remaining: bigint, tokens: bigint, sqrtP: bigint, sqrtF: bigint, lastTradeTs: bigint, now: bigint, maxCost: bigint): OtcResult<OtcFill> {
  if (otcExpired(t.expiresAt, now)) return no("Expired");
  if (tokens === 0n) return no("Zero");
  if (tokens > remaining) return no("FillBig");
  if (tokens < (t.minFill < remaining ? t.minFill : remaining)) return no("FillSmall");
  if (t.mode === OTC_MODE_DISCOUNT && lastTradeTs === now) return no("TradedNow");
  const price = otcFillPriceX64(t, sqrtP, sqrtF);
  if (!price.ok) return price;
  const cost = otcFillCost(tokens, price.value);
  if (!cost.ok) return cost;
  if (cost.value > maxCost) return no("Cost");
  const unlockAt = now + t.lockSecs;
  if (unlockAt > I64_MAX) return no("Overflow");
  return ok({ tokens, cost: cost.value, priceX64: price.value, unlockAt, remaining: remaining - tokens });
}

export const otcClaimDue = (unlockAt: bigint, now: bigint): OtcResult<null> => (now < unlockAt ? no("NotDue") : ok(null));

export interface FloorCost { f: bigint; c: bigint; k: bigint }

export interface PaySplit { f: bigint; c: bigint; k: bigint; platform: bigint; seller: bigint }

export function floorCostTotal(k: FloorCost): OtcResult<bigint> {
  const t = k.f + k.c + k.k;
  return t > U128_MAX ? no("Overflow") : ok(t);
}

const satOk = (x: bigint | null): x is bigint => x !== null && x < U128_MAX;

export function coverRow<R extends Pick<SplitRow, "phiBps" | "ckBps" | "cShareBps">>(row: R, accelerated: boolean): R {
  return accelerated ? { ...row, ckBps: 0 } : row;
}

export function stackFloorCost(row: Pick<SplitRow, "phiBps" | "ckBps" | "cShareBps">, sqrtF: Sqrt, sqrtT: Sqrt, tokens: bigint): OtcResult<FloorCost> {
  if (tokens === 0n) return no("Zero");
  if (sqrtF === 0n) return no("NoFloor");
  const atF = flatMoneyForTokens(sqrtF, tokens, UP);
  const tT = flatMoneyForTokens(sqrtT, tokens, UP);
  const atPhi = tT === null ? null : mulDiv(tT, BigInt(row.phiBps), 10_000n, UP);
  if (atF === null || atPhi === null) return no("Overflow");
  const f = atF > atPhi ? atF : atPhi;
  if (!satOk(f)) return no("Overflow");
  const ck = tT === null ? null : mulDiv(tT, BigInt(row.ckBps), 10_000n, UP);
  if (!satOk(ck)) return no("Overflow");
  const [c, k] = shareSplit(ck, row.cShareBps);
  const cost = { f, c, k };
  const t = floorCostTotal(cost);
  return t.ok ? ok(cost) : t;
}

export function lotFloorCost(sqrtF: Sqrt, tokens: bigint): OtcResult<FloorCost> {
  if (tokens === 0n) return no("Zero");
  if (sqrtF === 0n) return no("NoFloor");
  const f = flatMoneyForTokens(sqrtF, tokens, UP);
  return f === null ? no("Overflow") : ok({ f, c: 0n, k: 0n });
}

export function maxDiscountBps(cost: FloorCost, sqrtP: Sqrt, sqrtF: Sqrt, tokens: bigint): OtcResult<number> {
  if (tokens === 0n) return no("Zero");
  if (sqrtF === 0n) return no("NoFloor");
  const total = floorCostTotal(cost);
  if (!total.ok) return total;
  const pDn = flatMoneyForTokens(sqrtP, tokens, DOWN);
  const pUp = flatMoneyForTokens(sqrtP, tokens, UP);
  const fDn = flatMoneyForTokens(sqrtF, tokens, DOWN);
  if (pDn === null || pUp === null || fDn === null) return no("Overflow");
  if (total.value > pDn) return no("BelowFloorCost");
  const den = pUp > fDn ? pUp - fDn : 0n;
  if (den === 0n) return ok(0);
  const d = mulDiv(pDn - total.value, 10_000n, den, DOWN);
  if (d === null) return no("Overflow");
  return ok(Number(d < 10_000n ? d : 10_000n));
}

export function splitPayment(cost: FloorCost, pay: bigint): OtcResult<PaySplit> {
  const total = floorCostTotal(cost);
  if (!total.ok) return total;
  if (pay < total.value) return no("BelowFloorCost");
  const { fee, rest } = dealFee(pay - total.value, Number(DEAL_ESCROW_FEE_BPS));
  return ok({ f: cost.f, c: cost.c, k: cost.k, platform: fee, seller: rest });
}

export const OTC_TEAM_MAX_LOCK_SECS = 604_800n;

export const OTC_TEAM_LEVEL_TOP = 30;

export const OTC_ALLOWANCE_START_BPS = 100n;

export const OTC_ALLOWANCE_STEP_BPS = 10n;
const U64_MAX = (1n << 64n) - 1n;

export function minLockSecs(level: number): bigint {
  const left = BigInt(OTC_TEAM_LEVEL_TOP - Math.min(level, OTC_TEAM_LEVEL_TOP));
  return (OTC_TEAM_MAX_LOCK_SECS * left + 29n) / 30n;
}

export function teamLockSecs(deskLockSecs: bigint, level: number): bigint {
  const m = teamMinLockSecs(level);
  return deskLockSecs > m ? deskLockSecs : m;
}

export function athSteps(sqrtAccelerate: bigint, sqrtAth: bigint): number {
  if (sqrtAccelerate === 0n) return 0;
  const sq = sqrtAccelerate * sqrtAccelerate, d = 1n << 80n;
  const asc = (sq + d - 1n) / d, ath = (sqrtAth * sqrtAth) / d;
  if (asc > U128_MAX || ath > U128_MAX) return 0;
  let thr = asc, n = 0;
  for (;;) {
    const next = (thr * 5n + 3n) / 4n;
    if (next > U128_MAX || next > ath || next === thr) return n;
    thr = next;
    n++;
  }
}

export function teamAllowance(total: bigint, steps: number): bigint {
  let bps = OTC_ALLOWANCE_START_BPS + OTC_ALLOWANCE_STEP_BPS * BigInt(steps);
  if (bps > U64_MAX) bps = U64_MAX;
  if (bps > 10_000n) bps = 10_000n;
  return (total * bps) / 10_000n;
}

export function allowanceCutPpm(members: ReadonlyArray<readonly [number, number]>): number {
  let sum = 0n;
  for (const [share, sold] of members) sum += BigInt(Math.min(share, 10_000)) * BigInt(Math.min(sold, 10_000));
  const p = (sum + 99n) / 100n;
  return Number(p < 1_000_000n ? p : 1_000_000n);
}

export function allowanceLeft(allowance: bigint, cutPpm: number | bigint, drawn: bigint): bigint {
  const c = BigInt(cutPpm);
  const cut = c > 1_000_000n ? 1_000_000n : c;
  const kept = (allowance * (1_000_000n - cut)) / 1_000_000n;
  return kept > drawn ? kept - drawn : 0n;
}

export function teamFillCheck(paused: boolean, level: number, lockSecs: bigint, priceX64: bigint, sqrtF: Sqrt, tokens: bigint, allowance: bigint, cutPpm: number, drawn: bigint): OtcResult<bigint> {
  if (paused) return no("Paused");
  if (tokens === 0n) return no("Zero");
  if (lockSecs < teamMinLockSecs(level)) return no("LockShort");
  const floor = lotFloorCost(sqrtF, tokens);
  if (!floor.ok) return floor;
  const pay = (tokens * priceX64) >> 64n;
  if (pay > U128_MAX) return no("Overflow");
  if (pay < floor.value.f) return no("BelowFloorCost");
  if (tokens > allowanceLeft(allowance, cutPpm, drawn)) return no("AllowanceShort");
  return ok(drawn + tokens);
}

export const OTC_FILL_FEE_BPS = 100;

export interface OtcFillFee { platform: bigint; seller: bigint }

export function otcFillFee(cost: bigint): OtcFillFee {
  const { fee, rest } = dealFee(cost, OTC_FILL_FEE_BPS);
  return { platform: fee, seller: rest };
}
