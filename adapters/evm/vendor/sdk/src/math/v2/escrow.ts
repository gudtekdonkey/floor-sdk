

import { TRADER_REF_BPS, floorSlices } from "./fees.ts";

export const DEAL_ESCROW_STEPS_MAX = 8;

export const DEAL_ESCROW_ARM_SECS = 3_600n;

export const DEAL_ESCROW_MIN_LIFE_SECS = 86_400n;

export const DEAL_ESCROW_FEE_BPS = 1_000n;

export type EscrowError = "Steps" | "Expiry" | "Target" | "NotArmed" | "TooSoon" | "Done" | "Expired" | "NotExpired" | "Overflow";
export type EscrowResult<T> = { ok: true; value: T } | { ok: false; err: EscrowError };

const U128_MAX = (1n << 128n) - 1n;
const I64_MAX = (1n << 63n) - 1n;
const ok = <T>(value: T): EscrowResult<T> => ({ ok: true, value });
const no = <T>(err: EscrowError): EscrowResult<T> => ({ ok: false, err });

export function marketCapV2Escrow(sqrtP: bigint, supply: bigint): bigint | null {
  const v = (sqrtP * sqrtP * supply) >> 144n;
  return v > U128_MAX ? null : v;
}

export function checkOpen(targets: readonly bigint[], amounts: readonly bigint[], now: bigint, expiry: bigint): EscrowResult<bigint> {
  const n = targets.length;
  if (n === 0 || n > DEAL_ESCROW_STEPS_MAX || amounts.length !== n) return no("Steps");
  let total = 0n;
  for (let i = 0; i < n; i++) {
    if (targets[i] === 0n || amounts[i] === 0n || (i > 0 && targets[i] <= targets[i - 1])) return no("Steps");
    total += amounts[i];
    if (total > U128_MAX) return no("Steps");
  }
  if (now > I64_MAX - DEAL_ESCROW_MIN_LIFE_SECS || expiry < now + DEAL_ESCROW_MIN_LIFE_SECS) return no("Expiry");
  return ok(total);
}

export function checkArm(released: boolean, armedAt: bigint, now: bigint, expiry: bigint, mcap: bigint, target: bigint): EscrowResult<null> {
  if (released || armedAt !== 0n) return no("Done");
  if (now >= expiry) return no("Expired");
  if (mcap < target) return no("Target");
  return ok(null);
}

export function checkRelease(released: boolean, armedAt: bigint, now: bigint, expiry: bigint, mcap: bigint, target: bigint, amount: bigint): EscrowResult<{ fee: bigint; kol: bigint }> {
  if (released) return no("Done");
  if (now >= expiry) return no("Expired");
  if (armedAt === 0n) return no("NotArmed");
  const due = armedAt > I64_MAX - DEAL_ESCROW_ARM_SECS ? I64_MAX : armedAt + DEAL_ESCROW_ARM_SECS;
  if (now < due) return no("TooSoon");
  if (mcap < target) return no("Target");
  const fee = (amount * DEAL_ESCROW_FEE_BPS) / 10_000n;
  return ok({ fee, kol: amount - fee });
}

export function checkRefund(released: number, refunded: boolean, amounts: readonly bigint[], now: bigint, expiry: bigint): EscrowResult<bigint> {
  if (refunded) return no("Done");
  if (now < expiry) return no("NotExpired");
  let back = 0n;
  for (let i = 0; i < Math.min(amounts.length, DEAL_ESCROW_STEPS_MAX); i++) {
    if ((released & (1 << i)) === 0) {
      back += amounts[i];
      if (back > U128_MAX) return no("Overflow");
    }
  }
  if (back === 0n) return no("Done");
  return ok(back);
}

export const CANCEL_BY_LAUNCHER = 1;

export const CANCEL_BY_KOL = 2;

export function checkCancel(agreed: number, by: number, released: number, refunded: boolean, amounts: readonly bigint[]): EscrowResult<{ agreed: number; back: bigint }> {
  if (by !== CANCEL_BY_LAUNCHER && by !== CANCEL_BY_KOL) return no("Steps");
  if (refunded || (agreed & by) !== 0) return no("Done");
  const a = agreed | by;
  if (a !== (CANCEL_BY_LAUNCHER | CANCEL_BY_KOL)) return ok({ agreed: a, back: 0n });
  let back = 0n;
  for (let i = 0; i < Math.min(amounts.length, DEAL_ESCROW_STEPS_MAX); i++) {
    if ((released & (1 << i)) === 0) {
      back += amounts[i];
      if (back > U128_MAX) return no("Overflow");
    }
  }
  if (back === 0n) return no("Done");
  return ok({ agreed: a, back });
}

export const DEAL_ERRORS = ["Steps", "Expiry", "Target", "NotArmed", "TooSoon", "Done", "Expired", "NotExpired", "Overflow", "Agency", "ProofNotRequired", "ProofState", "WindowClosed", "NoObjectionLeft", "NotProven"] as const;
export type DealError = (typeof DEAL_ERRORS)[number];
export type DealResult<T> = { ok: true; value: T } | { ok: false; err: DealError };
const yes = <T>(value: T): DealResult<T> => ({ ok: true, value });
const nay = <T>(err: DealError): DealResult<T> => ({ ok: false, err });

export const STEP_MCAP = 0;
export const STEP_VOLUME = 1;
export const STEP_UPFRONT = 2;

export const AGENCY_BPS_MAX = 3_000;

export const PROOF_WINDOW_SECS = 86_400n;

export const PROOF_NONE = 0;
export const PROOF_WAITING = 1;
export const PROOF_SUBMITTED = 2;
export const PROOF_OBJECTED = 3;
export const PROOF_RESUBMITTED = 4;

export const DEAL_REF_BPS: readonly [number, number, number] = TRADER_REF_BPS;

export const DEAL_FEE_CAP_MAX_BPS = 5_000;

export type ProofView = "None" | "Waiting" | "Open" | "Objected" | "Armed";

const sat64 = (x: bigint): bigint => (x > I64_MAX ? I64_MAX : x);
const part = (leg: bigint, bps: number): bigint => (bps === 0 || leg === 0n ? 0n : (leg * BigInt(bps)) / 10_000n);

export const proofInitial = (needsProof: boolean): number => (needsProof ? PROOF_WAITING : PROOF_NONE);

export const releasesAtLock = (kind: number, needsProof: boolean): boolean => kind === STEP_UPFRONT && !needsProof;

export function proofView(state: number, ends: bigint, now: bigint): ProofView {
  if (state === PROOF_NONE) return "None";
  if (state === PROOF_SUBMITTED || state === PROOF_RESUBMITTED) return now >= ends ? "Armed" : "Open";
  if (state === PROOF_OBJECTED) return "Objected";
  return "Waiting";
}

export function checkSubmit(state: number, released: boolean, now: bigint, expiry: bigint): DealResult<{ state: number; ends: bigint }> {
  if (released) return nay("Done");
  if (now >= expiry) return nay("Expired");
  let next: number;
  if (state === PROOF_NONE) return nay("ProofNotRequired");
  else if (state === PROOF_WAITING) next = PROOF_SUBMITTED;
  else if (state === PROOF_OBJECTED) next = PROOF_RESUBMITTED;
  else return nay("ProofState");
  return yes({ state: next, ends: sat64(now + PROOF_WINDOW_SECS) });
}

export function checkObject(state: number, ends: bigint, released: boolean, now: bigint): DealResult<number> {
  if (released) return nay("Done");
  if (state === PROOF_NONE) return nay("ProofNotRequired");
  if (state === PROOF_RESUBMITTED) return nay("NoObjectionLeft");
  if (state === PROOF_SUBMITTED) return now < ends ? yes(PROOF_OBJECTED) : nay("WindowClosed");
  return nay("ProofState");
}

export interface DealRelease { fee: bigint; refs: [bigint, bigint, bigint]; feeRest: bigint; agency: bigint; kol: bigint }

export const refPresent = (bound: readonly boolean[]): [boolean, boolean, boolean] => (bound[0] ? [!!bound[0], !!bound[1], !!bound[2]] : [false, false, false]);

export function splitDealRelease(amount: bigint, feeBps: number, agencyBps: number, present: readonly boolean[]): DealResult<DealRelease> {
  if (agencyBps > AGENCY_BPS_MAX) return nay("Agency");
  if (feeBps > DEAL_FEE_CAP_MAX_BPS) return nay("Overflow");
  const fee = part(amount, feeBps);
  const rest = amount - fee;
  const agency = part(rest, agencyBps);
  const refs: [bigint, bigint, bigint] = [0n, 0n, 0n];
  const bps = DEAL_REF_BPS;

  const [r, left] = floorSlices(fee, present, bps);
  refs[0] = r[0]!;
  refs[1] = r[1]!;
  refs[2] = r[2]!;
  return yes({ fee, refs, feeRest: left, agency, kol: rest - agency });
}

export const buyVolume = (gross: bigint, refund: bigint): bigint => (gross > refund ? gross - refund : 0n);

export const refVolumeAdd = (counter: bigint, volume: bigint): bigint => (counter + volume > U128_MAX ? U128_MAX : counter + volume);

export const volumeSince = (now: bigint, atLock: bigint): bigint => (now > atLock ? now - atLock : 0n);

export function checkOpenV3(kinds: readonly number[], targets: readonly bigint[], amounts: readonly bigint[], agencyBps: number, hasAgency: boolean, now: bigint, expiry: bigint): DealResult<bigint> {
  const n = kinds.length;
  if (n === 0 || n > DEAL_ESCROW_STEPS_MAX || targets.length !== n || amounts.length !== n) return nay("Steps");
  let lastM = 0n, lastV = 0n, upfront = false, total = 0n;
  for (let i = 0; i < n; i++) {
    const t = targets[i];
    if (amounts[i] === 0n) return nay("Steps");
    if (kinds[i] === STEP_MCAP && t > lastM) lastM = t;
    else if (kinds[i] === STEP_VOLUME && t > lastV) lastV = t;
    else if (kinds[i] === STEP_UPFRONT && t === 0n && !upfront) upfront = true;
    else return nay("Steps");
    total += amounts[i];
    if (total > U128_MAX) return nay("Steps");
  }
  if (hasAgency !== (agencyBps !== 0) || agencyBps > AGENCY_BPS_MAX) return nay("Agency");
  if (now + DEAL_ESCROW_MIN_LIFE_SECS > I64_MAX || expiry < now + DEAL_ESCROW_MIN_LIFE_SECS) return nay("Expiry");
  return yes(total);
}

export function checkArmV3(kind: number, released: boolean, armedAt: bigint, now: bigint, expiry: bigint, value: bigint, target: bigint): DealResult<null> {
  if (kind !== STEP_MCAP && kind !== STEP_VOLUME) return nay("Steps");
  return checkArm(released, armedAt, now, expiry, value, target) as DealResult<null>;
}

export function checkReleaseV3(kind: number, released: boolean, armedAt: bigint, proof: number, proofEnds: bigint, now: bigint, expiry: bigint, value: bigint, target: bigint, amount: bigint, feeBps: number, agencyBps: number, present: readonly boolean[]): DealResult<DealRelease> {
  if (released) return nay("Done");
  if (now >= expiry) return nay("Expired");
  if (kind !== STEP_MCAP && kind !== STEP_VOLUME && kind !== STEP_UPFRONT) return nay("Steps");
  const v = proofView(proof, proofEnds, now);
  if (v !== "None" && v !== "Armed") return nay("NotProven");
  if (kind !== STEP_UPFRONT) {
    if (armedAt === 0n) return nay("NotArmed");
    if (now < sat64(armedAt + DEAL_ESCROW_ARM_SECS)) return nay("TooSoon");
    if (value < target) return nay("Target");
  }
  return splitDealRelease(amount, feeBps, agencyBps, present);
}

export const DEAL_OPEN = 0;

export const DEAL_FUNDED = 1;

export const DEAL_RELEASED = 2;

export const DEAL_REFUNDED = 3;

export const DEAL_DEFAULTED = 4;

export const DEAL_CLAIMED = 5;

export const DEAL_MAX = DEAL_CLAIMED;

export function kolDealState(released: number, n: number, refunded: boolean): number {
  const nn = Math.min(n, DEAL_ESCROW_STEPS_MAX);
  const mask = nn >= 8 ? 0xff : ((1 << nn) - 1) & 0xff;
  const paid = released & 0xff & mask;
  if (nn > 0 && paid === mask) return DEAL_RELEASED;
  if (refunded) return paid !== 0 ? DEAL_RELEASED : DEAL_REFUNDED;
  return DEAL_FUNDED;
}
