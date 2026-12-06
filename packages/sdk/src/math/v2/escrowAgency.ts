

import { keccak256 } from "../../evm/keccak.ts";
import { AGENCY_BPS_MAX, DEAL_ESCROW_MIN_LIFE_SECS, DEAL_ESCROW_STEPS_MAX, DEAL_FEE_CAP_MAX_BPS, DEAL_REF_BPS as KOL_REF_BPS, STEP_MCAP, STEP_UPFRONT, STEP_VOLUME, checkCancel, checkOpenV3, checkRefund } from "./escrow.ts";

export { DEAL_ESCROW_STEPS_MAX, STEP_MCAP, STEP_VOLUME, STEP_UPFRONT };

export const AGENCY_KOLS_MAX = 10;

export const AGENCY_DEAL_BPS_MAX = AGENCY_BPS_MAX;

export const KOL_BPS_TOTAL = 10_000;

export const PLACE_AGENCY = 255;

export const PAY_BIT_AGENCY = 1 << 10;
export const STATUS_OFFERED = 1;
export const STATUS_LOCKED = 2;
export const END_LIVE = 0;
export const END_WITHDRAWN = 1;
export const END_REFUNDED = 2;
export const END_CANCELLED = 3;
export const AGENCY_CANCEL_BY_LAUNCHER = 1;
export const CANCEL_BY_AGENCY = 2;

export const EVM_NATIVE_PUSH_GAS = 50_000n;
export const EVM_TOKEN_PUSH_GAS = 100_000n;

export const AGENCY_ERRORS = ["Steps", "Expiry", "Target", "NotArmed", "TooSoon", "Done", "Expired", "NotExpired", "Overflow", "Agency", "ProofNotRequired", "ProofState", "WindowClosed", "NoObjectionLeft", "NotProven", "Roster", "State", "Required"] as const;
export type AgencyError = (typeof AGENCY_ERRORS)[number];
export type AgencyResult<T> = { ok: true; value: T } | { ok: false; err: AgencyError };
const yes = <T>(value: T): AgencyResult<T> => ({ ok: true, value });
const nay = <T>(err: AgencyError): AgencyResult<T> => ({ ok: false, err });

const U128_MAX = (1n << 128n) - 1n;
const I64_MAX = (1n << 63n) - 1n;
const ZERO32 = new Uint8Array(32);
const eq32 = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
const isZero = (a: Uint8Array): boolean => eq32(a, ZERO32);
const cmp32 = (a: Uint8Array, b: Uint8Array): number => {
  for (let i = 0; i < 32; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
};

export function requiredHash(keys: readonly Uint8Array[]): AgencyResult<Uint8Array> {
  if (keys.length > AGENCY_KOLS_MAX) return nay("Required");
  if (keys.length === 0) return yes(new Uint8Array(32));
  const sorted = keys.map((k) => Uint8Array.from(k)).sort(cmp32);
  const buf = new Uint8Array(32 * sorted.length);
  sorted.forEach((k, i) => buf.set(k, 32 * i));
  return yes(keccak256(buf));
}

export function checkOpenAgency(kinds: readonly number[], targets: readonly bigint[], amounts: readonly bigint[], agencyBps: number, agency: Uint8Array, launcher: Uint8Array, nRequired: number, required: Uint8Array, now: bigint, expiry: bigint): AgencyResult<bigint> {
  const t = checkOpenV3(kinds, targets, amounts, agencyBps, agencyBps !== 0, now, expiry);
  if (!t.ok) return nay(t.err);
  if (isZero(agency) || eq32(agency, launcher)) return nay("Agency");
  if (nRequired > AGENCY_KOLS_MAX || isZero(required) !== (nRequired === 0)) return nay("Required");
  return yes(t.value);
}

const sharesOk = (bps: readonly number[]): boolean => bps.length >= 1 && bps.length <= AGENCY_KOLS_MAX && bps.reduce((a, b) => a + b, 0) === KOL_BPS_TOTAL;

export function checkOffered(status: number, end: number): AgencyResult<null> {
  return status !== STATUS_OFFERED || end !== END_LIVE ? nay("State") : yes(null);
}

export function checkLocked(status: number, end: number): AgencyResult<null> {
  return status !== STATUS_LOCKED || end !== END_LIVE ? nay("State") : yes(null);
}

export function checkRoster(status: number, end: number, now: bigint, expiry: bigint, agency: Uint8Array, launcher: Uint8Array, kols: readonly Uint8Array[], kolBps: readonly number[], requiredMask: number, nRequired: number, required: Uint8Array): AgencyResult<null> {
  const o = checkOffered(status, end);
  if (!o.ok) return o;
  if (now > I64_MAX - DEAL_ESCROW_MIN_LIFE_SECS || now + DEAL_ESCROW_MIN_LIFE_SECS > expiry) return nay("Expiry");
  const n = kols.length;
  if (n === 0 || n > AGENCY_KOLS_MAX || kolBps.length !== n || !sharesOk(kolBps) || kolBps.includes(0)) return nay("Roster");
  for (let i = 0; i < n; i++) {
    const k = kols[i];
    if (isZero(k) || eq32(k, agency) || eq32(k, launcher)) return nay("Roster");
    for (let j = 0; j < i; j++) if (eq32(kols[j], k)) return nay("Roster");
  }
  const bits = (m: number): number => { let c = 0; for (; m; m &= m - 1) c++; return c; };
  if (requiredMask >> n !== 0 || bits(requiredMask) !== nRequired) return nay("Roster");
  const req = kols.filter((_, k) => (requiredMask & (1 << k)) !== 0);
  const h = requiredHash(req);
  if (!h.ok || !eq32(h.value, required)) return nay("Roster");
  return yes(null);
}

export interface AgencyRelease { fee: bigint; refs: [bigint, bigint, bigint]; feeRest: bigint; agency: bigint; dust: bigint; parts: bigint[]; n: number }

export const agencyTotal = (r: AgencyRelease): bigint => r.agency + r.dust;

const part = (x: bigint, bps: number): bigint => (x === 0n || bps === 0 ? 0n : (x * BigInt(bps)) / 10_000n);

export function splitAgencyRelease(amount: bigint, feeBps: number, agencyBps: number, present: readonly boolean[], kolBps: readonly number[]): AgencyResult<AgencyRelease> {
  if (!sharesOk(kolBps)) return nay("Roster");
  if (agencyBps > AGENCY_DEAL_BPS_MAX) return nay("Agency");
  if (feeBps > DEAL_FEE_CAP_MAX_BPS || amount > U128_MAX) return nay("Overflow");
  const fee = part(amount, feeBps);
  const rest = amount - fee;
  const refs: [bigint, bigint, bigint] = [0n, 0n, 0n];
  let left = fee;
  for (let i = 0; i < 3; i++) {
    if (!present[i] || KOL_REF_BPS[i] === 0) continue;
    let s = part(fee, KOL_REF_BPS[i]);
    if (s > left) s = left;
    refs[i] = s;
    left -= s;
  }
  const agency = part(rest, agencyBps);
  const pool = rest - agency;
  const parts = kolBps.map((b) => part(pool, b));
  const dust = pool - parts.reduce((a, b) => a + b, 0n);
  return yes({ fee, refs, feeRest: left, agency, dust, parts, n: kolBps.length });
}

export function leaveRoster(kolBps: readonly number[], place: number): AgencyResult<number[]> {
  if (!sharesOk(kolBps) || place >= kolBps.length || kolBps[place] === 0) return nay("Roster");
  const b = kolBps[place];
  const s = KOL_BPS_TOTAL - b;
  if (s === 0) return nay("Roster");
  const out = new Array<number>(kolBps.length).fill(0);
  let given = 0;
  kolBps.forEach((old, k) => {
    if (k !== place && old > 0) {
      const add = Math.floor((b * old) / s);
      out[k] = old + add;
      given += add;
    }
  });
  let rest = b - given;
  for (let k = 0; k < kolBps.length && rest > 0; k++) {
    if (k !== place && out[k] > 0) { out[k] += 1; rest--; }
  }
  return yes(out);
}

export function allReleased(released: number, n: number): boolean {
  const c = Math.min(n, DEAL_ESCROW_STEPS_MAX);
  const mask = c >= 8 ? 0xff : (1 << c) - 1;
  return (released & mask) === mask;
}

export function checkLeave(status: number, end: number, released: number, n: number): AgencyResult<null> {
  const l = checkLocked(status, end);
  if (!l.ok) return l;
  return allReleased(released, n) ? nay("Done") : yes(null);
}
export function checkWithdraw(status: number, end: number, amounts: readonly bigint[]): AgencyResult<bigint> {
  const o = checkOffered(status, end);
  if (!o.ok) return o as AgencyResult<never>;
  let t = 0n;
  for (const a of amounts) { t += a; if (t > U128_MAX) return nay("Overflow"); }
  return yes(t);
}
export function checkRefundAgency(status: number, end: number, released: number, amounts: readonly bigint[], now: bigint, expiry: bigint): AgencyResult<bigint> {
  if ((status !== STATUS_OFFERED && status !== STATUS_LOCKED) || end !== END_LIVE) return nay("State");
  const r = checkRefund(released, false, amounts, now, expiry);
  return r.ok ? yes(r.value) : nay(r.err);
}
export function checkCancelAgency(status: number, end: number, agreed: number, by: number, released: number, amounts: readonly bigint[]): AgencyResult<{ agreed: number; back: bigint }> {
  const l = checkLocked(status, end);
  if (!l.ok) return l as AgencyResult<never>;
  const r = checkCancel(agreed, by, released, false, amounts);
  return r.ok ? yes(r.value) : nay(r.err);
}
export function checkClose(end: number, released: number, n: number, owedAny: boolean): AgencyResult<null> {
  return (end === END_LIVE && !allReleased(released, n)) || owedAny ? nay("State") : yes(null);
}

export function rosterVolume(vols: readonly bigint[]): bigint {
  return vols.reduce((a, v) => (a + v > U128_MAX ? U128_MAX : a + v), 0n);
}

export const AGENCY_STATES = ["Offered", "Withdrawn", "ExpiredOffer", "Locked", "ExpiredLocked", "ReleasedAll", "Settled", "Cancelled", "Refunded", "Closed", "Unknown"] as const;
export type AgencyState = (typeof AGENCY_STATES)[number];
export function agencyState(status: number, end: number, released: number, n: number, now: bigint, expiry: bigint, owedAny: boolean): AgencyState {
  if (status === STATUS_OFFERED) {
    if (end === END_WITHDRAWN) return "Withdrawn";
    if (end === END_REFUNDED) return "ExpiredOffer";
    if (end === END_LIVE) return now < expiry ? "Offered" : "ExpiredOffer";
  } else if (status === STATUS_LOCKED) {
    if (end === END_CANCELLED) return "Cancelled";
    if (end === END_REFUNDED) return "Refunded";
    if (end === END_LIVE) {
      if (allReleased(released, n)) return owedAny ? "ReleasedAll" : "Settled";
      return now < expiry ? "Locked" : "ExpiredLocked";
    }
  }
  return "Unknown";
}
