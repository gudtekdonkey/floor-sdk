

import { bytesToHex } from "../evm/abi.js";
import { PROOF_NONE, PROOF_OBJECTED, PROOF_RESUBMITTED, PROOF_SUBMITTED, PROOF_WAITING, STEP_MCAP, STEP_UPFRONT, STEP_VOLUME, checkArmV3, checkReleaseV3, checkSubmit, proofView } from "../math/v2/escrow.js";

import { AGENCY_STATES, END_LIVE, PLACE_AGENCY, STATUS_LOCKED, STATUS_OFFERED, agencyState, agencyTotal, allReleased, splitAgencyRelease } from "../math/v2/escrowAgency.js";

const hex = (b            )         => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export function fromSolanaAccount(id        , a                   )             {
  return {
    chain: "solana", id, launch: a.launch, launcher: a.launcher, agency: a.agency, assetMint: a.assetMint, kind: a.kind, n: a.n, released: a.released, status: a.status, end: a.end, cancel: a.cancel,
    feeBps: a.feeBps, agencyBps: a.agencyBps, nKols: a.nKols, nRequired: a.nRequired, requiredMask: a.requiredMask, volSrcMask: a.volSrcMask, expiry: a.expiry, openedAt: a.openedAt, lockedAt: a.lockedAt,
    ref32: hex(a.ref32), requiredHash: hex(a.requiredHash), targets: a.targets.slice(0, a.n), amounts: a.amounts.slice(0, a.n), kinds: a.kinds.slice(0, a.n), armedAt: a.armedAt.slice(0, a.n),
    proof: a.proof.slice(0, a.n), proofEnds: a.proofEnds.slice(0, a.n), proofHash: a.proofHash.slice(0, a.n).map(hex), volAtLock: a.volAtLock,
    kols: a.kols.slice(0, a.nKols), kolBps: a.kolBps.slice(0, a.nKols), kolOwed: a.kolOwed.slice(0, a.nKols), agencyOwed: a.agencyOwed,
  };
}

export function fromEvmRead(id        , r                   )             {
  const strip = (h        )         => h.replace(/^0x/, "").toLowerCase();
  return {
    chain: "evm", id, launch: r.launchId.toString(), launcher: r.launcher, agency: r.agency, assetMint: r.asset, kind: r.isToken ? 1 : 0, n: r.n, released: r.released, status: r.status, end: r.end, cancel: r.cancel,
    feeBps: r.feeBps, agencyBps: r.agencyBps, nKols: r.nKols, nRequired: r.nRequired, requiredMask: r.requiredMask, volSrcMask: 0, expiry: r.expiry, openedAt: 0n, lockedAt: r.lockedAt,
    ref32: strip(r.ref32), requiredHash: strip(r.requiredHash), targets: r.targets.slice(0, r.n), amounts: r.amounts.slice(0, r.n), kinds: r.kinds.slice(0, r.n), armedAt: r.armedAt.slice(0, r.n),
    proof: r.proof.slice(0, r.n), proofEnds: r.proofEnds.slice(0, r.n), proofHash: r.proofHash.slice(0, r.n).map(strip), volAtLock: r.volAtLock,
    kols: r.kols.slice(0, r.nKols), kolBps: r.kolBps.slice(0, r.nKols), kolOwed: new Array        (r.nKols).fill(0n), agencyOwed: 0n,
  };
}

                                                                       

const needsProof = (p        )          => p !== PROOF_NONE;

export function agencyDealStatus(deal            , now        , opts                   = {})                      {
  const kolOwed = opts.owed?.kols ?? deal.kolOwed;
  const agOwed = opts.owed?.agency ?? deal.agencyOwed;

  const owedAny = deal.chain === "solana" && (agOwed > 0n || kolOwed.some((x) => x > 0n));
  const state = agencyState(deal.status, deal.end, deal.released, deal.n, now, deal.expiry, owedAny);
  const live = deal.status === STATUS_LOCKED && deal.end === END_LIVE;
  const steps                     = [];
  for (let i = 0; i < deal.n; i++) {
    const kind = deal.kinds[i];
    const released = (deal.released & (1 << i)) !== 0;
    const armed = deal.armedAt[i] > 0n;
    const proof = deal.proof[i];
    const value = opts.values?.[i];
    const sub = checkSubmit(proof, released, now, deal.expiry);
    let reason                             = null;
    let releasable = false;
    let armable = false;
    if (!released) {
      if (!live) reason = "NotLocked";
      else if (kind !== STEP_UPFRONT && value === undefined) reason = "NeedsValue";
      else {
        const v = value ?? 0n;
        const r = checkReleaseV3(kind, released, deal.armedAt[i], proof, deal.proofEnds[i], now, deal.expiry, v, deal.targets[i], deal.amounts[i], deal.feeBps, deal.agencyBps, [false, false, false]);
        if (r.ok) releasable = true;
        else reason = r.err;
        if (kind === STEP_MCAP || kind === STEP_VOLUME) armable = checkArmV3(kind, released, deal.armedAt[i], now, deal.expiry, v, deal.targets[i]).ok;
      }
    }
    steps.push({ step: i, kind, amount: deal.amounts[i], released, armed, provable: live && needsProof(proof) && sub.ok, proof: proofView(proof, deal.proofEnds[i], now), armable, releasable, reason });
  }
  const places                      = deal.kols.map((payee, k) => ({
    place: k, payee, bps: deal.kolBps[k], required: (deal.requiredMask & (1 << k)) !== 0, left: deal.status === STATUS_LOCKED && deal.kolBps[k] === 0, owed: kolOwed[k] ?? 0n, paid: opts.paid?.kols?.[k] ?? 0n,
  }));
  places.push({ place: PLACE_AGENCY, payee: deal.agency, bps: deal.agencyBps, required: false, left: false, owed: agOwed, paid: opts.paid?.agency ?? 0n });
  return { state, stateCode: AGENCY_STATES.indexOf(state), steps, places };
}

                                                                                                          

export function agencyDealPreview(deal            , step        , opts              = {})                {
  if (!Number.isInteger(step) || step < 0 || step >= deal.n) throw new RangeError("agencyDealPreview: step out of range");
  const bps = opts.kolBps ?? deal.kolBps;
  const r = splitAgencyRelease(deal.amounts[step], deal.feeBps, deal.agencyBps, opts.present ?? [false, false, false], bps);
  if (!r.ok) throw new RangeError(`agencyDealPreview: ${r.err}`);
  return previewOf(step, deal.amounts[step], r.value);
}
function previewOf(step        , amount        , r               )                {
  return { step, amount, fee: r.fee, refs: r.refs, feeRest: r.feeRest, agencyTotal: agencyTotal(r), agencyShare: r.agency, dust: r.dust, parts: r.parts };
}

export function agreedOfferSplit(offer             , present                     = [false, false, false])                    {
  const bps = offer.kols.map((k) => k.bps);
  return offer.steps.map((s, i) => {
    const r = splitAgencyRelease(s.amount, offer.feeBps, offer.agencyBps, present, bps);
    if (!r.ok) throw new RangeError(`agreedOfferSplit: step ${i}: ${r.err}`);
    const p = previewOf(i, s.amount, r.value);
    return { ...p, kind: s.kind, kols: offer.kols.map((k, j) => ({ key: k.key, bps: k.bps, part: p.parts[j] })) };
  });
}

export function openedMatchesAgreed(deal            , offer             )           {
  const diff           = [];
  if (deal.n !== offer.steps.length) diff.push("steps");
  else {
    offer.steps.forEach((s, i) => {
      if (deal.kinds[i] !== s.kind) diff.push(`kind[${i}]`);
      if (deal.amounts[i] !== s.amount) diff.push(`amount[${i}]`);
    });
  }
  if (deal.agencyBps !== offer.agencyBps) diff.push("agencyBps");
  if (deal.feeBps !== offer.feeBps) diff.push("feeBps");
  return diff;
}

export { allReleased, bytesToHex, PROOF_OBJECTED, PROOF_RESUBMITTED, PROOF_SUBMITTED, PROOF_WAITING, STATUS_OFFERED };
