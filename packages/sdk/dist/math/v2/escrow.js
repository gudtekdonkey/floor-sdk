

import { TRADER_REF_BPS } from "./fees.js";

export const DEAL_ESCROW_STEPS_MAX = 8;

export const DEAL_ESCROW_ARM_SECS = 3_600n;

export const DEAL_ESCROW_MIN_LIFE_SECS = 86_400n;

export const DEAL_ESCROW_FEE_BPS = 1_000n;

const U128_MAX = (1n << 128n) - 1n;
const I64_MAX = (1n << 63n) - 1n;
const ok =    (value   )                  => ({ ok: true, value });
const no =    (err             )                  => ({ ok: false, err });

export function marketCapV2Escrow(sqrtP        , supply        )                {
  const v = (sqrtP * sqrtP * supply) >> 144n;
  return v > U128_MAX ? null : v;
}

export function checkOpen(targets                   , amounts                   , now        , expiry        )                       {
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

export function checkArm(released         , armedAt        , now        , expiry        , mcap        , target        )                     {
  if (released || armedAt !== 0n) return no("Done");
  if (now >= expiry) return no("Expired");
  if (mcap < target) return no("Target");
  return ok(null);
}

export function checkRelease(released         , armedAt        , now        , expiry        , mcap        , target        , amount        )                                             {
  if (released) return no("Done");
  if (now >= expiry) return no("Expired");
  if (armedAt === 0n) return no("NotArmed");
  const due = armedAt > I64_MAX - DEAL_ESCROW_ARM_SECS ? I64_MAX : armedAt + DEAL_ESCROW_ARM_SECS;
  if (now < due) return no("TooSoon");
  if (mcap < target) return no("Target");
  const fee = (amount * DEAL_ESCROW_FEE_BPS) / 10_000n;
  return ok({ fee, kol: amount - fee });
}

export function checkRefund(released        , refunded         , amounts                   , now        , expiry        )                       {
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

export function checkCancel(agreed        , by        , released        , refunded         , amounts                   )                                                 {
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

export const DEAL_ERRORS = ["Steps", "Expiry", "Target", "NotArmed", "TooSoon", "Done", "Expired", "NotExpired", "Overflow", "Agency", "ProofNotRequired", "ProofState", "WindowClosed", "NoObjectionLeft", "NotProven"]         ;

const yes =    (value   )                => ({ ok: true, value });
const nay =    (err           )                => ({ ok: false, err });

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

export const DEAL_REF_BPS                                    = TRADER_REF_BPS;

export const DEAL_FEE_CAP_MAX_BPS = 5_000;

const sat64 = (x        )         => (x > I64_MAX ? I64_MAX : x);
const part = (leg        , bps        )         => (bps === 0 || leg === 0n ? 0n : (leg * BigInt(bps)) / 10_000n);

export const proofInitial = (needsProof         )         => (needsProof ? PROOF_WAITING : PROOF_NONE);

export const releasesAtLock = (kind        , needsProof         )          => kind === STEP_UPFRONT && !needsProof;

export function proofView(state        , ends        , now        )            {
  if (state === PROOF_NONE) return "None";
  if (state === PROOF_SUBMITTED || state === PROOF_RESUBMITTED) return now >= ends ? "Armed" : "Open";
  if (state === PROOF_OBJECTED) return "Objected";
  return "Waiting";
}

export function checkSubmit(state        , released         , now        , expiry        )                                              {
  if (released) return nay("Done");
  if (now >= expiry) return nay("Expired");
  let next        ;
  if (state === PROOF_NONE) return nay("ProofNotRequired");
  else if (state === PROOF_WAITING) next = PROOF_SUBMITTED;
  else if (state === PROOF_OBJECTED) next = PROOF_RESUBMITTED;
  else return nay("ProofState");
  return yes({ state: next, ends: sat64(now + PROOF_WINDOW_SECS) });
}

export function checkObject(state        , ends        , released         , now        )                     {
  if (released) return nay("Done");
  if (state === PROOF_NONE) return nay("ProofNotRequired");
  if (state === PROOF_RESUBMITTED) return nay("NoObjectionLeft");
  if (state === PROOF_SUBMITTED) return now < ends ? yes(PROOF_OBJECTED) : nay("WindowClosed");
  return nay("ProofState");
}

export const refPresent = (bound                    )                              => (bound[0] ? [!!bound[0], !!bound[1], !!bound[2]] : [false, false, false]);

export function splitDealRelease(amount        , feeBps        , agencyBps        , present                    )                          {
  if (agencyBps > AGENCY_BPS_MAX) return nay("Agency");
  if (feeBps > DEAL_FEE_CAP_MAX_BPS) return nay("Overflow");
  const fee = part(amount, feeBps);
  const rest = amount - fee;
  const agency = part(rest, agencyBps);
  const refs                           = [0n, 0n, 0n];
  const bps = DEAL_REF_BPS;
  let left = fee;
  for (let i = 0; i < 3; i++) {
    if (!present[i] || bps[i] === 0) continue;
    let s = part(fee, bps[i]);
    if (s > left) s = left;
    refs[i] = s;
    left -= s;
  }
  return yes({ fee, refs, feeRest: left, agency, kol: rest - agency });
}

export const buyVolume = (gross        , refund        )         => (gross > refund ? gross - refund : 0n);

export const refVolumeAdd = (counter        , volume        )         => (counter + volume > U128_MAX ? U128_MAX : counter + volume);

export const volumeSince = (now        , atLock        )         => (now > atLock ? now - atLock : 0n);

export function checkOpenV3(kinds                   , targets                   , amounts                   , agencyBps        , hasAgency         , now        , expiry        )                     {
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

export function checkArmV3(kind        , released         , armedAt        , now        , expiry        , value        , target        )                   {
  if (kind !== STEP_MCAP && kind !== STEP_VOLUME) return nay("Steps");
  return checkArm(released, armedAt, now, expiry, value, target)                    ;
}

export function checkReleaseV3(kind        , released         , armedAt        , proof        , proofEnds        , now        , expiry        , value        , target        , amount        , feeBps        , agencyBps        , present                    )                          {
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
