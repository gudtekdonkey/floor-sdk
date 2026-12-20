

import { U128_MAX, U64_MAX } from "./wide.ts";

export const STAKE_BPS = 10_000;

export const DAY_SECS = 86_400n;

export const TERMS_SECS: readonly bigint[] = [7n * DAY_SECS, 14n * DAY_SECS, 30n * DAY_SECS, 90n * DAY_SECS, 180n * DAY_SECS, 365n * DAY_SECS];

export const REWARD_X100_DEFAULT: readonly number[] = [100, 110, 120, 140, 170, 200];

export const HOLDER_OPEN_HRR_BPS = 3_300;

export const HSR_DEST_HOLDERS = 0;

export const HSR_DEST_BACKING = 1;

export const LAR_X100_MIN = 300;
export const LAR_X100_MAX = 1_000;

export const LAR_UNSET = 0;

export const STAKE_ERRORS = [
  "StakeExists", "StakeTermBad", "StakeLocked", "StakeZero", "Overflow", "HrrRange", "HrrBackNeedsHolders", "HsrBelowPreset", "LarRange", "LarAfterAccelerate",
] as const;
export type StakeError = (typeof STAKE_ERRORS)[number];
export type StakeResult<T> = { ok: true; value: T } | { ok: false; err: StakeError };
const ok = <T>(value: T): StakeResult<T> => ({ ok: true, value });
const fail = (err: StakeError): { ok: false; err: StakeError } => ({ ok: false, err });

export interface Stake {
  amount: bigint;
  termSecs: bigint;
  stakedAt: bigint;
  until: bigint;
}

const satAdd = (a: bigint, b: bigint): bigint => (a + b > U64_MAX ? U64_MAX : a + b);

export function termIndex(termSecs: bigint): number | null {
  const i = TERMS_SECS.indexOf(termSecs);
  return i < 0 ? null : i;
}

export function open(exists: boolean, amount: bigint, termSecs: bigint, now: bigint): StakeResult<Stake> {
  if (exists) return fail("StakeExists");
  if (amount === 0n) return fail("StakeZero");
  if (termIndex(termSecs) === null) return fail("StakeTermBad");
  return ok({ amount, termSecs, stakedAt: now, until: satAdd(now, termSecs) });
}

export function extend(s: Stake, add: bigint, termSecs: bigint, now: bigint): StakeResult<Stake> {
  if (termIndex(termSecs) === null) return fail("StakeTermBad");
  if (termSecs < s.termSecs) return fail("StakeTermBad");
  if (add === 0n && termSecs === s.termSecs && satAdd(now, termSecs) <= s.until) return fail("StakeZero");
  const amount = s.amount + add;
  if (amount > U64_MAX) return fail("Overflow");
  const end = satAdd(now, termSecs);
  return ok({ amount, termSecs, stakedAt: s.stakedAt, until: s.until > end ? s.until : end });
}

export function closeOk(s: Stake, now: bigint): StakeResult<null> {
  return now < s.until ? fail("StakeLocked") : ok(null);
}

export function voteWeight(s: Stake, now: bigint): bigint {
  return now < s.until ? s.amount : 0n;
}

export function rewardWeight(s: Stake, x100: readonly number[]): bigint | null {
  const i = termIndex(s.termSecs);
  return i === null ? null : (s.amount * BigInt(x100[i]!)) / 100n;
}

export function hrrMove(oldBps: number, newBps: number, holderSideYes: boolean): StakeResult<number> {
  if (newBps > STAKE_BPS) return fail("HrrRange");
  if (newBps < oldBps && !holderSideYes) return fail("HrrBackNeedsHolders");
  return ok(newBps);
}

export const holdersOpen = (hrrBps: number): boolean => hrrBps > HOLDER_OPEN_HRR_BPS;

export function hsrOk(hsrBps: number, dest: number, presetHolderBps: number): StakeResult<null> {
  if (hsrBps > STAKE_BPS || hsrBps < presetHolderBps || (dest !== HSR_DEST_HOLDERS && dest !== HSR_DEST_BACKING)) return fail("HsrBelowPreset");
  return ok(null);
}

export function hsrTake(stream: bigint, refs: bigint, hsrBps: number): [bigint, bigint] | null {
  if (refs > stream) return null;
  const base = stream - refs;
  const h = BigInt(Math.min(hsrBps, STAKE_BPS));
  const p = base * h;
  const red = p > U128_MAX ? (base / BigInt(STAKE_BPS)) * h : p / BigInt(STAKE_BPS);
  return [red, base - red];
}

export function larOk(larX100: number, accelerated: boolean): StakeResult<number> {
  if (accelerated) return fail("LarAfterAccelerate");
  if (larX100 < LAR_X100_MIN || larX100 > LAR_X100_MAX) return fail("LarRange");
  return ok(larX100);
}

export function larDepth(larp: bigint, larX100: number): bigint | null {
  if (larX100 === LAR_UNSET) return null;
  const p = larp * BigInt(larX100);
  return p > U128_MAX ? null : p / 100n;
}
