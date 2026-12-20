

import { U64_MAX } from "./wide.ts";
import { STAKE_BPS } from "./stake.ts";

export const BAR_PCT = 66n;

export const PROPOSAL_SECS = 604_800n;

export const PPM = 1_000_000n;

export const QUORUM_PPM = 10_000;

export const DILUTE_SEAT_PCT = 51n;

export const DELEGATES_MAX = 4;

export const PAGE_SIZE = 200;

export const NEST_DEPTH_DEFAULT = 4;

export const VOTE_ERRORS = ["BadWeight", "Overflow", "DelegateBad", "NestLoop", "NestDepth"] as const;
export type VoteError = (typeof VOTE_ERRORS)[number];
export type VoteResult<T> = { ok: true; value: T } | { ok: false; err: VoteError };
const ok = <T>(value: T): VoteResult<T> => ({ ok: true, value });
const fail = (err: VoteError): { ok: false; err: VoteError } => ({ ok: false, err });

export interface Tally {
  yes: bigint;
  no: bigint;
  total: bigint;
}

export const Outcome = { Open: 0, Passed: 1, Failed: 2 } as const;
export type Outcome = (typeof Outcome)[keyof typeof Outcome];

export const Cast = { Pending: 0, Yes: 1, No: 2, Abstain: 3 } as const;
export type Cast = (typeof Cast)[keyof typeof Cast];

const satSub = (a: bigint, b: bigint): bigint => (a > b ? a - b : 0n);

export const overBar = (part: bigint, whole: bigint): boolean => whole !== 0n && part * 100n > BAR_PCT * whole;

export const passesNow = (t: Tally): boolean => overBar(t.yes, t.total);

export function passesAtEnd(t: Tally): boolean {
  const cast = t.yes + t.no;
  return cast !== 0n && t.yes * 100n > BAR_PCT * cast && t.yes * 3n >= t.total;
}

export const cannotPass = (t: Tally): boolean => !overBar(satSub(t.total, t.no), t.total);

export const actsAlone = (w: bigint, total: bigint): boolean => overBar(w, total);

export const expiresAt = (openedAt: bigint): bigint => (openedAt + PROPOSAL_SECS > U64_MAX ? U64_MAX : openedAt + PROPOSAL_SECS);

export const live = (expires: bigint, now: bigint): boolean => now <= expires;

export function decide(t: Tally, expires: bigint, now: bigint): Outcome {
  if (passesNow(t)) return Outcome.Passed;
  if (cannotPass(t)) return Outcome.Failed;
  if (live(expires, now)) return Outcome.Open;
  return passesAtEnd(t) ? Outcome.Passed : Outcome.Failed;
}

export function abstain(t: Tally, w: bigint): VoteResult<Tally> {
  const left = satSub(satSub(t.total, t.yes), t.no);
  if (w > left) return fail("BadWeight");
  return ok({ yes: t.yes, no: t.no, total: t.total - w });
}

export function cast(t: Tally, c: Cast, w: bigint): VoteResult<Tally> {
  const left = satSub(satSub(t.total, t.yes), t.no);
  if (c === Cast.Pending) return ok(t);
  if (c === Cast.Abstain) return abstain(t, w);
  if (w > left) return fail("BadWeight");
  if (c === Cast.Yes) {
    const yes = t.yes + w;
    return yes > U64_MAX ? fail("Overflow") : ok({ yes, no: t.no, total: t.total });
  }
  const no = t.no + w;
  return no > U64_MAX ? fail("Overflow") : ok({ yes: t.yes, no, total: t.total });
}

export const quorumMet = (voted: bigint, circ: bigint, quorumPpm: number): boolean => voted !== 0n && voted * PPM > BigInt(quorumPpm) * circ;

export function groupCast(inner: Tally, quorumOk: boolean, ended: boolean): Cast {
  if (quorumOk) {
    if (overBar(inner.yes, inner.total)) return Cast.Yes;
    if (overBar(inner.no, inner.total)) return Cast.No;
  }
  if (!ended) return Cast.Pending;
  if (!quorumOk) return Cast.Abstain;
  if (passesAtEnd(inner)) return Cast.Yes;
  if (passesAtEnd({ yes: inner.no, no: inner.yes, total: inner.total })) return Cast.No;
  return Cast.Abstain;
}

export function castFor(inner: Cast, sideYes: boolean): Cast {
  if ((inner === Cast.Yes && sideYes) || (inner === Cast.No && !sideYes)) return Cast.Yes;
  if ((inner === Cast.Yes && !sideYes) || (inner === Cast.No && sideYes)) return Cast.No;
  return inner;
}

export function sideWeights(hrrBps: number): [bigint, bigint] {
  const h = BigInt(Math.min(hrrBps, STAKE_BPS));
  return [BigInt(STAKE_BPS) - h, h];
}

export function launchOfficeTally(team: Cast, holders: Cast, hrrBps: number): Tally {
  const [wt, wh] = sideWeights(hrrBps);
  let t: Tally = { yes: 0n, no: 0n, total: wt + wh };
  for (const [c, w] of [[team, wt], [holders, wh]] as const) {
    if (w !== 0n) {
      const r = cast(t, c, w);
      if (r.ok) t = r.value;
    }
  }
  return t;
}

export const launchOfficeDecide = (team: Cast, holders: Cast, hrrBps: number, expires: bigint, now: bigint): Outcome =>
  decide(launchOfficeTally(team, holders, hrrBps), expires, now);

export function dilutionPasses(t: Tally, ended: boolean, proposerAlone: boolean, seatsYes: number, seats: number): boolean {
  const bar = passesNow(t) || (ended && passesAtEnd(t));
  const seatsOk = !proposerAlone || (seats !== 0 && BigInt(seatsYes) * 100n >= DILUTE_SEAT_PCT * BigInt(seats));
  return bar && seatsOk;
}

export function delegationOk(n: number, bps: readonly number[], toSelf: boolean, secondHop: boolean): VoteResult<null> {
  if (n === 0) return ok(null);
  if (n > DELEGATES_MAX || toSelf || secondHop || bps.slice(0, n).some((b) => b === 0) || bps.slice(n).some((b) => b !== 0)) return fail("DelegateBad");
  if (bps.slice(0, n).reduce((a, b) => a + b, 0) !== STAKE_BPS) return fail("DelegateBad");
  return ok(null);
}

export function delegateSplit(power: bigint, n: number, bps: readonly number[]): bigint[] {
  const m = Math.min(n, DELEGATES_MAX);
  const out: bigint[] = [0n, 0n, 0n, 0n];
  if (m === 0) return out;
  let given = 0n;
  for (let i = 0; i < m - 1; i++) {
    out[i] = (power * BigInt(bps[i]!)) / BigInt(STAKE_BPS);
    given += out[i]!;
  }
  out[m - 1] = power - given;
  return out;
}

export function power(own: bigint, delegatedOut: boolean, received: bigint): bigint | null {
  const s = (delegatedOut ? 0n : own) + received;
  return s > U64_MAX ? null : s;
}

export const pages = (n: number): number => (n === 0 ? 1 : Math.ceil(n / PAGE_SIZE));

export function nestCheck<K>(child: K, parent: K, childHeight: number, cap: number, parentOf: (k: K) => K | null): VoteResult<number> {
  if (child === parent) return fail("NestLoop");
  let depth = childHeight + 1;
  let at = parent;
  for (;;) {
    if (depth > cap) return fail("NestDepth");
    const up = parentOf(at);
    if (up === null) return ok(depth);
    if (up === child) return fail("NestLoop");
    at = up;
    depth += 1;
  }
}
