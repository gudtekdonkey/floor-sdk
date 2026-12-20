

import { OTC_MAX_LOCK_SECS, OTC_TEAM_LEVEL_TOP, OTC_TEAM_MAX_LOCK_SECS, type OtcResult } from "./otc.ts";
import { CREATOR_BUY_LOCK_SECS } from "./team.ts";

export const OTC_DEV_SOLD_LOCK_SECS = 259_200n;

export interface LockLine { endSecs: bigint; endBps: number }

export const LOCK_LINE_START_SECS = 86_400n;

export const LOCK_SCALE: Readonly<LockLine> = Object.freeze({ endSecs: 31_536_000n, endBps: 7_500 });

export const TEAM_BUY_LOCK_LEVEL_TOP = 10;

const U64_MAX = (1n << 64n) - 1n;

export const LOCK_LINE_MAX_BPS = 7_500;

export const lockLineOk = (l: LockLine): boolean => l.endSecs > LOCK_LINE_START_SECS && l.endSecs <= OTC_MAX_LOCK_SECS && l.endBps <= LOCK_LINE_MAX_BPS;

export function lineDiscountBps(l: LockLine, secs: bigint): number {
  if (secs <= LOCK_LINE_START_SECS) return 0;
  if (secs >= l.endSecs) return l.endBps;
  return Number((BigInt(l.endBps) * (secs - LOCK_LINE_START_SECS)) / (l.endSecs - LOCK_LINE_START_SECS));
}

export function otcLockDiscountBps(teamMinSecs: bigint, addedSecs: bigint): OtcResult<number> {
  const w = teamMinSecs + addedSecs;
  if (w > U64_MAX || w > OTC_MAX_LOCK_SECS) return { ok: false, err: "Lock" };
  return { ok: true, value: lineDiscountBps(LOCK_SCALE, addedSecs) };
}

export const soldByDev = (isDeployer: boolean, lockSecs: bigint): boolean => isDeployer && lockSecs < OTC_DEV_SOLD_LOCK_SECS;

export const OTC_TEAM_MIN_LOCK_FLOOR_SECS = 86_400n;

export function teamMinLockSecs(level: number): bigint {
  const l = BigInt(Math.min(level, OTC_TEAM_LEVEL_TOP));
  return OTC_TEAM_MAX_LOCK_SECS - ((OTC_TEAM_MAX_LOCK_SECS - OTC_TEAM_MIN_LOCK_FLOOR_SECS) * l) / BigInt(OTC_TEAM_LEVEL_TOP);
}

export function defaultTeamLockSecs(level: number): bigint {
  const m = teamMinLockSecs(level);
  return m > OTC_DEV_SOLD_LOCK_SECS ? m : OTC_DEV_SOLD_LOCK_SECS;
}

export function teamBuyLockSecs(level: number): bigint {
  const l = BigInt(Math.min(Math.max(level, 1), TEAM_BUY_LOCK_LEVEL_TOP));
  const top = BigInt(TEAM_BUY_LOCK_LEVEL_TOP);
  return (CREATOR_BUY_LOCK_SECS * (top - l) + top - 2n) / (top - 1n);
}
