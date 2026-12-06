

import { addressBytes } from "../codec.js";
import { isOnCurve } from "../ed25519.js";
import { R, RS, W, WS, instructionDiscriminator } from "../solana/instruction.js";

import { ASSOCIATED_TOKEN_PROGRAM_ID, SYSTEM_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, WSOL_MINT, associatedTokenAddress, findProgramAddress } from "../solana/pda.js";

import { FLOOR_AMM_ERRORS, FLOOR_AMM_PROGRAM_ID, INSTRUCTIONS_SYSVAR_ID, METADATA_PROGRAM_ID, configPda, floorEventAuthorityPda, genesisConvertBandPda, genesisRaisePda, launchPda, refOwedPda, teamSlotPda, traderLinkPda, traderRefPda, unwrapPda } from "../solana/floor/program.js";
import { Writer } from "../solana/floor/borsh.js";
import { CLAIM_CREATOR, CLAIM_CREATOR_REF, CLAIM_EXTRA, CLAIM_KNOWN_WIDE, CLAIM_TEAM_BUY, CLAIM_TEAM_SLOT, CLAIM_TRADER_REF, CLAIM_SHARE_BOUGHT, MAX_NAME_LEN, MAX_SYMBOL_LEN, createMintAccounts, withdrawPlatformManyInstruction } from "../solana/floor/instructions.js";

import { MEMBERS_MAX, ROW_LEN } from "./layouts.js";
import { freshRegistryPrice } from "../registryPrice.js";

import { CLAIM_BITS, CLAIM_KNOWN_MASKS, PROGRAM_IDS } from "../generated/index.js";
import { DEAL_ESCROW_STEPS_MAX, STEP_VOLUME, releasesAtLock } from "../math/v2/escrow.js";

export const FLOOR_HOOK_PROGRAM_ID         = PROGRAM_IDS.floorHook;

export const FLOOR_HOOK_PLACEHOLDER_ID = "824TastyTFiKGJ8HteV5NHDkqcAcGVAn4L9JT8ZSdAE4";
export function isFloorHookPlaceholder(id        )          {
  return id === FLOOR_HOOK_PLACEHOLDER_ID;
}

const pid = (c      )         => c?.programId ?? FLOOR_AMM_PROGRAM_ID;
const hid = (c      )         => c?.hookProgramId ?? FLOOR_HOOK_PROGRAM_ID;
const k = addressBytes;

export const holderBookPda = (launch        , hook = FLOOR_HOOK_PROGRAM_ID)      => findProgramAddress(["holder_book", k(launch)], hook);
export const holderPositionPda = (launch        , owner        , hook = FLOOR_HOOK_PROGRAM_ID)      => findProgramAddress(["holder", k(launch), k(owner)], hook);
export const deadMarkPda = (launch        , tokenAccount        , p = FLOOR_AMM_PROGRAM_ID)      => findProgramAddress(["dead", k(launch), k(tokenAccount)], p);

export const extraAccountMetasPda = (baseMint        , hook = FLOOR_HOOK_PROGRAM_ID)      => findProgramAddress(["extra-account-metas", k(baseMint)], hook);

const V2_ERROR_NAMES = [
  "NothingToSettle", "HolderPositionExists", "HolderPositionNotEmpty", "HolderBookMismatch", "DeadAccountNotDead",
  "HookAccountsMissing", "RowTooManyRanges", "RowNotFeasible", "OgFull", "DealFeeOverCap", "DealFeeFixed",
  "DealEscrowSteps", "DealEscrowExpiry", "DealEscrowTarget", "DealEscrowNotArmed", "DealEscrowTooSoon", "DealEscrowDone", "DealEscrowExpired", "DealEscrowNotExpired", "DealEscrowFunding", "DealEscrowNotParty",

  "DealEscrowAgency", "DealEscrowProofNotRequired", "DealEscrowProofState", "DealEscrowWindowClosed", "DealEscrowNoObjectionLeft", "DealEscrowNotProven", "DealEscrowVersion",

  "RefVolumeBookFull",

  "OfficeNotMember", "OfficeNotController", "OfficeFull", "OfficeAlreadyMember", "OfficeShareSum", "OfficeOverShare", "OfficeNoCash", "OfficePositions", "OfficeZeroAmount", "OfficeZeroUnits", "OfficeZeroValue", "OfficeNotHeld", "OfficeMergeSize", "OfficeNotMergeable", "OfficeMergeMismatch", "OfficeNotSeller", "OfficeWrongQuote", "OfficeControllerLeaves", "OfficeSlippage", "OfficeOverflow", "OfficeExists", "OfficeMergeLocked", "OfficeNoMerge", "AgencyDealRoster", "AgencyDealState", "AgencyDealRequired",
]         ;

export const V2_ERROR_BASE = FLOOR_AMM_ERRORS.BurnTooLarge + 1;
export const FLOOR_AMM_ERRORS_V2                                                            = Object.freeze(
  Object.fromEntries(V2_ERROR_NAMES.map((n, i) => [n, V2_ERROR_BASE + i]))                                                   ,
);

export const FLOOR_HOOK_ERRORS = Object.freeze({
  NotTransferring: 0, WrongMint: 1, WrongProgram: 2, WrongAccount: 3, PositionNotWritable: 4, AlreadyOpen: 5, NotEmpty: 6, MetasExist: 7,
  NotLaunchSigner: 8, HookAuthoritySet: 9, Math: 10, OwnerNotImmutable: 11,

  NotTheOwnersAta: 12,

  OffCurveOwner: 13,
}         );

export const canHoldPosition = (owner        )          => isOnCurve(k(owner));

export const TRANSFER_HOOK_EXECUTE_DISCRIMINATOR = Uint8Array.from([105, 37, 101, 197, 75, 251, 102, 26]);

export function hookAccountsFor(p                                                                )                {
  const hook = hid(p);
  const launch = launchPda(p.baseMint, pid(p))[0];
  return [
    R(extraAccountMetasPda(p.baseMint, hook)[0]),
    R(launch),
    W(holderBookPda(launch, hook)[0]),
    W(holderPositionPda(launch, p.srcOwner, hook)[0]),
    W(holderPositionPda(launch, p.dstOwner, hook)[0]),
    R(hook),
  ];
}

export function transferCheckedWithHookInstruction(p                                                                                                                                                           )              {
  return {
    programAddress: TOKEN_2022_PROGRAM_ID,
    accounts: [W(p.source), R(p.baseMint), W(p.destination), RS(p.authority), ...hookAccountsFor({ baseMint: p.baseMint, srcOwner: p.srcOwner ?? p.authority, dstOwner: p.dstOwner, programId: p.programId, hookProgramId: p.hookProgramId })],
    data: new Writer().u8(12).u64(p.amount).u8(p.decimals).done(),
  };
}

export const HOOK_IX_RESYNC = new TextEncoder().encode("resync__");

export function resyncInstruction(p                                                               )              {
  const hook = hid(p);
  const launch = launchPda(p.baseMint, pid(p))[0];
  return {
    programAddress: hook,
    accounts: [W(holderBookPda(launch, hook)[0]), W(holderPositionPda(launch, p.owner, hook)[0]), R(p.ownerBase ?? associatedTokenAddress(p.owner, p.baseMint, TOKEN_2022_PROGRAM_ID))],
    data: HOOK_IX_RESYNC.slice(),
  };
}

export function burnCheckedInstruction(p                                                                                        )              {
  if (p.amount <= 0n) throw new RangeError("burn: the amount must be > 0");
  return { programAddress: TOKEN_2022_PROGRAM_ID, accounts: [W(p.account), W(p.baseMint), RS(p.owner)], data: new Writer().u8(15).u64(p.amount).u8(p.decimals).done() };
}

const evPair = (c      )                => [R(floorEventAuthorityPda(pid(c))[0]), R(pid(c))];

const hookProg = (c      )              => R(hid(c));
const opt = (a                           , c                 , role                            )              => (a ? role(a) : R(pid(c)));
function ix(name        , accounts               , args                       , c      , events = true)              {
  return { programAddress: pid(c), accounts: [...accounts, ...(events ? evPair(c) : [])], data: args(new Writer().bytes(instructionDiscriminator(name))).done() };
}

export function creditBackingInstructionV2(p                                                                                                                                                                                          )              {
  if (p.amount <= 0n) throw new RangeError("credit_backing: the amount must be > 0");
  const base = ix("credit_backing", [RS(p.donor), W(p.launch), R(p.baseMint), R(p.quoteMint), W(p.donorQuote), W(p.quoteVault), R(p.quoteTokenProgram)], (w) => w.u64(p.amount), p);
  if (!p.quoteIsLaunch) return base;
  return { ...base, accounts: [...base.accounts, ...hookAccountsFor({ baseMint: p.quoteMint, srcOwner: p.donor, dstOwner: p.launch, programId: p.programId, hookProgramId: p.hookProgramId })] };
}

export function creditPlatformInstruction(p                                                                                                                                                                                                             )              {
  if (p.amount <= 0n) throw new RangeError("credit_platform: the amount must be > 0 (NothingToDo)");
  const memo = p.memo ?? new Uint8Array(32);
  if (memo.length !== 32) throw new RangeError("credit_platform: the memo is 32 bytes");
  const base = ix("credit_platform", [RS(p.payer), W(p.launch), R(p.baseMint), R(p.quoteMint), W(p.payerQuote), W(p.quoteVault), R(p.quoteTokenProgram)], (w) => w.u64(p.amount).bytes(memo), p);
  if (!p.quoteIsLaunch) return base;
  return { ...base, accounts: [...base.accounts, ...hookAccountsFor({ baseMint: p.quoteMint, srcOwner: p.payer, dstOwner: p.launch, programId: p.programId, hookProgramId: p.hookProgramId })] };
}

export const ESCROW_KIND_QUOTE = 0;

export const ESCROW_KIND_TOKEN = 1;

export function dealEscrowPda(launch        , kol        , ref32            , programId = FLOOR_AMM_PROGRAM_ID)      {
  if (ref32.length !== 32) throw new RangeError("deal_escrow: ref32 is 32 bytes");
  return findProgramAddress(["deal_escrow", k(launch), k(kol), ref32], programId);
}

const i64le = (w        , v        )         => {
  if (v < -(1n << 63n) || v >= 1n << 63n) throw new RangeError("an i64 out of range");
  return w.uint(BigInt.asUintN(64, v), 8);
};

function escrowAsset(p                                                                                    )                                       {
  if (p.kind === ESCROW_KIND_TOKEN) return [p.baseMint, TOKEN_2022_PROGRAM_ID];
  if (p.kind !== ESCROW_KIND_QUOTE) throw new RangeError("deal_escrow: kind is 0 (quote) or 1 (the launch's token)");
  if (!p.quoteMint || !p.quoteTokenProgram) throw new RangeError("deal_escrow: a quote escrow names quoteMint and quoteTokenProgram");
  return [p.quoteMint, p.quoteTokenProgram];
}

export function dealEscrowOpenInstruction(p                                                                                                                                                                                                                           )              {
  const n = p.targets.length;
  if (n < 1 || n > DEAL_ESCROW_STEPS_MAX || p.amounts.length !== n) throw new RangeError(`deal_escrow_open: 1..=${DEAL_ESCROW_STEPS_MAX} steps, one amount each (DealEscrowSteps)`);
  const [mint, tp] = escrowAsset(p);
  const escrow = p.escrow ?? dealEscrowPda(p.launch, p.kol, p.ref32, pid(p))[0];
  const accounts = [WS(p.launcher), R(p.launch), R(p.baseMint), W(escrow), R(mint), W(p.launcherAsset ?? associatedTokenAddress(p.launcher, mint, tp)), W(p.vault ?? associatedTokenAddress(escrow, mint, tp)), R(tp), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID)];
  const base = ix("deal_escrow_open", accounts, (w) => {
    w.pubkey(p.kol).bytes(p.ref32).u8(p.kind);
    for (let i = 0; i < DEAL_ESCROW_STEPS_MAX; i++) w.u128(i < n ? p.targets[i] : 0n);
    for (let i = 0; i < DEAL_ESCROW_STEPS_MAX; i++) w.u64(i < n ? p.amounts[i] : 0n);
    return i64le(w.u8(n), p.expiry);
  }, p);
  if (!p.hooked) return base;
  return { ...base, accounts: [...base.accounts, ...hookAccountsFor({ baseMint: mint, srcOwner: p.launcher, dstOwner: escrow, programId: p.programId, hookProgramId: p.hookProgramId })] };
}

export function dealEscrowArmInstruction(p                                                                          )              {
  if (!Number.isInteger(p.step) || p.step < 0 || p.step >= DEAL_ESCROW_STEPS_MAX) throw new RangeError("deal_escrow_arm: step in 0..8");
  return ix("deal_escrow_arm", [R(p.launch), R(p.baseMint), W(p.escrow)], (w) => w.u8(p.step), p);
}

export function dealEscrowReleaseInstruction(p                                                                                                                                                                                                                                    )              {
  if (!Number.isInteger(p.step) || p.step < 0 || p.step >= DEAL_ESCROW_STEPS_MAX) throw new RangeError("deal_escrow_release: step in 0..8");
  const [mint, tp] = escrowAsset(p);
  const escrow = p.escrow ?? dealEscrowPda(p.launch, p.kol, p.ref32, pid(p))[0];
  const isToken = p.kind === ESCROW_KIND_TOKEN;
  const feeOwner = isToken ? p.treasury : p.launch;
  const feeDest = p.feeDest ?? (isToken ? associatedTokenAddress(p.treasury, mint, tp) : p.quoteVault ?? associatedTokenAddress(p.launch, mint, tp));
  const accounts = [WS(p.caller), R(p.config ?? configPda(pid(p))[0]), W(p.launch), R(p.baseMint), W(escrow), R(mint), W(p.vault ?? associatedTokenAddress(escrow, mint, tp)), R(p.kol), W(p.kolAsset ?? associatedTokenAddress(p.kol, mint, tp)), W(feeDest), R(p.treasury), R(tp), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID)];
  const base = ix("deal_escrow_release", accounts, (w) => w.u8(p.step), p);
  if (!p.hooked) return base;
  const h = (dst        ) => hookAccountsFor({ baseMint: mint, srcOwner: escrow, dstOwner: dst, programId: p.programId, hookProgramId: p.hookProgramId });
  return { ...base, accounts: [...base.accounts, ...h(p.kol), ...h(feeOwner)] };
}

export function dealEscrowRefundInstruction(p                                                                                                                                                                   )              {
  const [mint, tp] = escrowAsset(p);
  const escrow = p.escrow ?? dealEscrowPda(p.launch, p.kol, p.ref32, pid(p))[0];
  const accounts = [WS(p.caller), W(escrow), R(mint), W(p.vault ?? associatedTokenAddress(escrow, mint, tp)), R(p.launcher), W(p.launcherAsset ?? associatedTokenAddress(p.launcher, mint, tp)), R(tp), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID)];
  const base = ix("deal_escrow_refund", accounts, (w) => w, p);
  if (!p.hooked) return base;
  return { ...base, accounts: [...base.accounts, ...hookAccountsFor({ baseMint: mint, srcOwner: escrow, dstOwner: p.launcher, programId: p.programId, hookProgramId: p.hookProgramId })] };
}

export function dealEscrowCancelInstruction(p                                                                                                                                                                  )              {
  const [mint, tp] = escrowAsset(p);
  const escrow = p.escrow ?? dealEscrowPda(p.launch, p.kol, p.ref32, pid(p))[0];
  const accounts = [WS(p.party), W(escrow), R(mint), W(p.vault ?? associatedTokenAddress(escrow, mint, tp)), R(p.launcher), W(p.launcherAsset ?? associatedTokenAddress(p.launcher, mint, tp)), R(tp), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID)];
  const base = ix("deal_escrow_cancel", accounts, (w) => w, p);
  if (!p.hooked) return base;
  return { ...base, accounts: [...base.accounts, ...hookAccountsFor({ baseMint: mint, srcOwner: escrow, dstOwner: p.launcher, programId: p.programId, hookProgramId: p.hookProgramId })] };
}

export function refVolumePda(launch        , referrer        , programId = FLOOR_AMM_PROGRAM_ID)      {
  return findProgramAddress(["ref_volume", k(launch), k(referrer)], programId);
}

export function refVolumeBookPda(launch        , programId = FLOOR_AMM_PROGRAM_ID)      {
  return findProgramAddress(["ref_volume_book", k(launch)], programId);
}

const stepArg = (step        , what        )         => {
  if (!Number.isInteger(step) || step < 0 || step >= DEAL_ESCROW_STEPS_MAX) throw new RangeError(`${what}: step in 0..8`);
  return step;
};

export function openRefVolumeInstruction(p                                                                             )              {
  return ix("open_ref_volume", [WS(p.payer), R(p.launch), R(p.baseMint), W(refVolumePda(p.launch, p.referrer, pid(p))[0]), R(SYSTEM_PROGRAM_ID)], (w) => w.pubkey(p.referrer), p);
}

export function dealEscrowOpenV3Instruction(p                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  )              {
  const n = p.targets.length;
  if (n < 1 || n > DEAL_ESCROW_STEPS_MAX || p.amounts.length !== n || p.stepKinds.length !== n) throw new RangeError(`deal_escrow_open_v3: 1..=${DEAL_ESCROW_STEPS_MAX} steps, one amount and one kind each (DealEscrowSteps)`);
  const mask = p.proofMask ?? 0;
  if (!Number.isInteger(mask) || mask < 0 || mask >> n !== 0) throw new RangeError("deal_escrow_open_v3: proofMask bits only below n (DealEscrowSteps)");
  const [mint, tp] = escrowAsset(p);
  const escrow = p.escrow ?? dealEscrowPda(p.launch, p.kol, p.ref32, pid(p))[0];
  const wantsVolume = p.refVolume ?? (p.stepKinds.includes(STEP_VOLUME) ? "book" : false);
  const rv = wantsVolume === "book" ? refVolumeBookPda(p.launch, pid(p))[0] : typeof wantsVolume === "string" ? wantsVolume : wantsVolume ? refVolumePda(p.launch, p.kol, pid(p))[0] : null;
  const atLock = p.stepKinds.findIndex((kind, step) => releasesAtLock(kind, ((mask >> step) & 1) === 1));
  let rel                = Array.from({ length: 8 }, () => opt(null, p, R));
  let relRem                = [];
  if (atLock >= 0) {
    if (!p.treasury) throw new RangeError("deal_escrow_open_v3: an up front released at the lock needs `treasury` (Config.treasury) and the KOL's `kolTiers`");
    const r = dealEscrowReleaseV3Instruction({ ...p, caller: p.launcher, step: atLock, treasury: p.treasury, refVolume: undefined, escrow });

    rel = [1, 7, 8, 9, 10, 14, 15, 17].map((i) => r.accounts[i]);
    relRem = r.accounts.slice(20);
  }
  const accounts = [WS(p.launcher), W(p.launch), R(p.baseMint), W(escrow), R(mint), W(p.launcherAsset ?? associatedTokenAddress(p.launcher, mint, tp)), W(p.vault ?? associatedTokenAddress(escrow, mint, tp)), R(tp), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID), opt(rv, p, W), ...rel];
  const base = ix("deal_escrow_open_v3", accounts, (w) => {
    w.pubkey(p.kol).bytes(p.ref32).u8(p.kind);
    for (let i = 0; i < DEAL_ESCROW_STEPS_MAX; i++) w.u128(i < n ? p.targets[i] : 0n);
    for (let i = 0; i < DEAL_ESCROW_STEPS_MAX; i++) w.u64(i < n ? p.amounts[i] : 0n);
    i64le(w.u8(n), p.expiry);
    for (let i = 0; i < DEAL_ESCROW_STEPS_MAX; i++) w.u8(i < n ? p.stepKinds[i] : 0);
    return w.u8(mask).pubkey(p.agency ?? SYSTEM_PROGRAM_ID).u16(p.agencyBps ?? 0);
  }, p);
  const own = p.hooked ? hookAccountsFor({ baseMint: mint, srcOwner: p.launcher, dstOwner: escrow, programId: p.programId, hookProgramId: p.hookProgramId }) : [];
  return { ...base, accounts: [...base.accounts, ...own, ...relRem] };
}

const volumeCounter = (rv                              , launch        , kol                    , p     )                     => {
  if (rv === undefined || rv === false) return undefined;
  if (rv === "book") return refVolumeBookPda(launch, pid(p))[0];
  if (rv === true) {
    if (!kol) throw new RangeError("refVolume: true derives PDA(launch, kol): name the kol");
    return refVolumePda(launch, kol, pid(p))[0];
  }
  return rv;
};

export function dealEscrowArmV3Instruction(p                                                                                                                      )              {
  const step = stepArg(p.step, "deal_escrow_arm_v3");
  return ix("deal_escrow_arm_v3", [R(p.launch), R(p.baseMint), W(p.escrow), opt(volumeCounter(p.refVolume, p.launch, p.kol, p), p, R)], (w) => w.u8(step), p);
}

export function dealEscrowReleaseV3Instruction(p                                                                                                                                                                                                                                                                                                                                       )              {
  const step = stepArg(p.step, "deal_escrow_release_v3");
  const [mint, tp] = escrowAsset(p);
  const escrow = p.escrow ?? dealEscrowPda(p.launch, p.kol, p.ref32, pid(p))[0];
  const isToken = p.kind === ESCROW_KIND_TOKEN;
  const feeOwner = isToken ? p.treasury : p.launch;
  const feeDest = p.feeDest ?? (isToken ? associatedTokenAddress(p.treasury, mint, tp) : p.quoteVault ?? associatedTokenAddress(p.launch, mint, tp));
  const agencyAsset = p.agency ? (p.agencyAsset ?? associatedTokenAddress(p.agency, mint, tp)) : null;
  const accounts = [WS(p.caller), R(p.config ?? configPda(pid(p))[0]), W(p.launch), R(p.baseMint), W(escrow), R(mint), W(p.vault ?? associatedTokenAddress(escrow, mint, tp)), R(p.kol), W(p.kolAsset ?? associatedTokenAddress(p.kol, mint, tp)), W(feeDest), R(p.treasury), R(tp), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID),
    opt(p.agency, p, R), opt(agencyAsset, p, W), opt(volumeCounter(p.refVolume, p.launch, p.kol, p), p, R), R(traderLinkPda(p.kol, pid(p))[0])];
  const base = ix("deal_escrow_release_v3", accounts, (w) => w.u8(step), p);
  const tiers = p.kolTiers ?? [];
  if (tiers.length > 3) throw new RangeError("deal_escrow_release_v3: at most 3 tiers");
  const h = (dst        ) => hookAccountsFor({ baseMint: mint, srcOwner: escrow, dstOwner: dst, programId: p.programId, hookProgramId: p.hookProgramId });
  const groups                = p.hooked ? [...h(p.kol), ...h(feeOwner), ...(p.agency ? h(p.agency) : [])] : [];
  for (const t of tiers) {
    const owed = refOwedPda(t, mint, pid(p))[0];
    groups.push(W(owed), W(associatedTokenAddress(owed, mint, tp)), ...(p.hooked ? h(owed) : []));
  }
  return { ...base, accounts: [...base.accounts, ...groups] };
}

export function dealEscrowSubmitProofInstruction(p                                                                            )              {
  const step = stepArg(p.step, "deal_escrow_submit_proof");
  if (p.proofHash.length !== 32) throw new RangeError("deal_escrow_submit_proof: the proof hash is 32 bytes");
  return ix("deal_escrow_submit_proof", [RS(p.kol), W(p.escrow)], (w) => w.u8(step).bytes(p.proofHash), p);
}

export function dealEscrowObjectInstruction(p                                                          )              {
  const step = stepArg(p.step, "deal_escrow_object");
  return ix("deal_escrow_object", [RS(p.launcher), W(p.escrow)], (w) => w.u8(step), p);
}

export const SYNC_DEAD_MAX_PAIRS = 8;

export function syncDeadInstruction(p                                                                                                 )              {
  const n = p.deadTokenAccounts.length;
  if (n < 1 || n > SYNC_DEAD_MAX_PAIRS) throw new RangeError(`sync_dead takes 1..=${SYNC_DEAD_MAX_PAIRS} dead token accounts`);
  const base = ix("sync_dead", [WS(p.payer), W(p.launch), R(p.baseMint), R(SYSTEM_PROGRAM_ID)], (w) => w, p);
  const pairs = p.deadTokenAccounts.flatMap((a) => [R(a), W(deadMarkPda(p.launch, a, pid(p))[0])]);
  return { ...base, accounts: [...base.accounts, ...pairs] };
}

export function openHolderPositionInstruction(p                                                            )              {
  if (!canHoldPosition(p.owner)) throw new RangeError("open_holder_position: the owner is off the ed25519 curve (OffCurveOwner 13): a PDA or vault holds no position");
  const hook = hid(p);
  return ix("open_holder_position", [WS(p.owner), R(p.launch), W(holderBookPda(p.launch, hook)[0]), W(holderPositionPda(p.launch, p.owner, hook)[0]), R(p.ownerBase), R(SYSTEM_PROGRAM_ID), hookProg(p)], (w) => w, p);
}

export function holderAccountWarning(p                                                                                               )                                                                                              {
  const ata = associatedTokenAddress(p.owner, p.baseMint, TOKEN_2022_PROGRAM_ID);
  const idle = p.accounts.filter((a) => a.address !== ata && a.amount > 0n);
  const idleAmount = idle.reduce((s, a) => s + a.amount, 0n);
  return {
    idle,
    idleAmount,
    message: idle.length
      ? "Only your main token account earns Holder Fees and Holder Milestones. Tokens in another account of this wallet earn nothing until they move back."
      : null,
  };
}

export function closeHolderPositionInstruction(p                                                                                                                                                                           )              {
  const hook = hid(p);

  const base = ix(
    "close_holder_position",
    [WS(p.owner), W(p.launch), W(holderBookPda(p.launch, hook)[0]), W(holderPositionPda(p.launch, p.owner, hook)[0]), R(p.ownerBase), W(p.quoteVault), W(p.ownerQuote), R(p.quoteMint), R(p.quoteTokenProgram), hookProg(p)],
    (w) => w,
    p,
  );
  if (!p.quoteIsLaunch) return base;
  return { ...base, accounts: [...base.accounts, ...hookAccountsFor({ baseMint: p.quoteMint, srcOwner: p.launch, dstOwner: p.owner, programId: p.programId, hookProgramId: p.hookProgramId })] };
}

export const PRESET_CHUNK_MAX = 900;

export function writePresetChunkInstruction(p                                                                                                           )              {
  if (p.offset < 0 || p.data.length === 0 || p.offset + p.data.length > ROW_LEN) throw new RangeError(`a chunk lies inside the ${ROW_LEN}-byte row`);
  return ix("write_preset_chunk", [WS(p.authority), R(p.config), W(p.preset), R(SYSTEM_PROGRAM_ID)], (w) => w.u8(p.id).u16(p.offset).u32(p.data.length).bytes(p.data), p, false);
}

export function presetV2Instruction(p                                                                                                                                      )              {

  const accts = p.name === "update_preset" ? [RS(p.authority), R(p.config), W(p.preset)] : [WS(p.authority), W(p.config), W(p.preset), R(SYSTEM_PROGRAM_ID)];
  return ix(p.name, accts, (w) => w.u8(p.id), p);
}

export function presetV2Instructions(p                                                                                                                                                                       )                {
  if (p.row.length !== ROW_LEN) throw new RangeError(`a v2 row is ${ROW_LEN} bytes`);
  const n = p.chunk ?? PRESET_CHUNK_MAX;
  if (n < 1) throw new RangeError("chunk must be > 0");
  const out                = [];
  for (let o = 0; o < ROW_LEN; o += n) out.push(writePresetChunkInstruction({ ...p, offset: o, data: p.row.slice(o, Math.min(o + n, ROW_LEN)) }));
  out.push(presetV2Instruction(p));
  return out;
}

       

                                                   

export function teamShareBuyInstructionV2(p                                                                                        )              {
  if (!p.traderRef !== !p.escrow) throw new RangeError("team_share_buy: traderRef and escrow go together");
  const referred = Boolean(p.traderRef);
  if (referred && !p.quoteTokenProgram) throw new RangeError("team_share_buy: a referred buyback needs quoteTokenProgram");
  const base = ix(
    "team_share_buy",

    [WS(p.member), W(p.launch), R(p.baseMint), R(p.quoteMint), W(p.tokenVault), referred || p.seatAgency ? W(p.quoteVault) : R(p.quoteVault), R(p.teamSlot ?? teamSlotPda(p.launch, pid(p))[0]), W(p.memberBase), R(TOKEN_2022_PROGRAM_ID)],
    (w) => w.u64(p.amountIn).u64(minOut(p.minOut, "minOut")),
    p,
  );
  const accounts = [...base.accounts, ...hookAccountsFor({ baseMint: p.baseMint, srcOwner: p.launch, dstOwner: p.member, programId: p.programId, hookProgramId: p.hookProgramId })];
  if (p.seatAgency) accounts.push(...shareBuyAgencyBlock(p.launch, p.quoteMint, p.seatAgency, p));
  if (!referred) return { ...base, accounts };
  accounts.push(W(p.traderRef ), W(p.escrow ), R(p.quoteTokenProgram ));
  if (p.quoteIsLaunch) {
    accounts.push(...hookAccountsFor({ baseMint: p.quoteMint, srcOwner: p.launch, dstOwner: p.traderRef , programId: p.programId, hookProgramId: p.hookProgramId }));
    accounts.push(W(holderPositionPda(launchPda(p.quoteMint, pid(p))[0], p.traderRef , hid(p))[0]));
  }
  return { ...base, accounts };
}

export function shareBuyAgencyBlock(launch        , quoteMint        , a                , p      = {})                {
  const b = [R(seatAgencyPda(launch, a.index, pid(p))[0]), R(a.agency), W(associatedTokenAddress(a.agency, quoteMint, a.quoteTokenProgram)), R(a.quoteTokenProgram)];
  if (a.quoteIsLaunch) b.push(...hookAccountsFor({ baseMint: quoteMint, srcOwner: launch, dstOwner: a.agency, programId: p.programId, hookProgramId: p.hookProgramId }));
  return b;
}

const REM_HOOK_AT = 5;

export const REM_QUOTE_HOOK_AT = 11;

export const REM_REF_POSITION_AT = 17;

function tradeMetas(a                 , c      )                {
  return [
    WS(a.trader), W(a.launch), R(a.baseMint), R(a.quoteMint), W(a.tokenVault), W(a.quoteVault), W(a.traderBase), W(a.traderQuote), R(TOKEN_2022_PROGRAM_ID), R(a.quoteTokenProgram),
    opt(a.traderRef, c, W), opt(a.escrow, c, W),

  ];
}

function remMetas(a                 , isBuy         , c      )                {
  const rem                = [];
  if (a.user) {
    const wallet = a.linkWallet ?? a.user;
    rem.push(WS(a.user), R(traderLinkPda(wallet, c?.programId)[0]), R(SYSTEM_PROGRAM_ID), R(ASSOCIATED_TOKEN_PROGRAM_ID));
    if (a.recipient && a.recipient !== wallet) rem.push(R(traderLinkPda(a.recipient, c?.programId)[0]));
  }
  while (rem.length < REM_HOOK_AT) rem.push(R(pid(c)));
  const holder = a.baseOwner ?? a.trader;

  const [srcOwner, dstOwner] = isBuy ? [a.launch, holder] : [holder, a.launch];
  const out = [...rem, ...hookAccountsFor({ baseMint: a.baseMint, srcOwner, dstOwner, programId: c?.programId, hookProgramId: c?.hookProgramId })];
  if (!a.quoteIsLaunch) return out;

  const payer = a.quoteOwner ?? a.trader;
  const [qSrc, qDst] = isBuy ? [payer, a.launch] : [a.launch, payer];
  const q = [...out, ...hookAccountsFor({ baseMint: a.quoteMint, srcOwner: qSrc, dstOwner: qDst, programId: c?.programId, hookProgramId: c?.hookProgramId })];

  if (!a.traderRef || !a.escrow) return q;
  return [...q, W(holderPositionPda(launchPda(a.quoteMint, pid(c))[0], a.traderRef, hid(c))[0])];
}

const remWithVolume = (a                 , isBuy         , c      )                => {
  if (!isBuy) return remMetas(a, isBuy, c);
  const book = a.refVolumeBook === true ? refVolumeBookPda(a.launch, pid(c))[0] : a.refVolumeBook || null;
  return [...remMetas(a, isBuy, c), ...(a.refVolume ? [W(a.refVolume)] : []), ...(book ? [W(book)] : [])];
};

const minOut = (v        , what        )         => {
  if (v <= 0n) throw new RangeError(`${what} must be > 0 (the NO_MINIMUM rule)`);
  return v;
};
function trade(name        , a                       , isBuy         , x        , m        , what        )              {
  const base = ix(name, tradeMetas(a, a), (w) => w.u64(x).u64(minOut(m, what)), a);
  return { ...base, accounts: [...base.accounts, ...remWithVolume(a, isBuy, a)] };
}

export const buyInstructionV2 = (p           )              => trade("buy", p, true, p.amountIn, p.minOut, "minOut");
export const buyFromBalanceInstructionV2 = (p                                                          )              => trade("buy_from_balance", p, true, p.keep, p.minOut, "minOut");

export const sellInstructionV2 = (p            )              => trade("sell", p, false, p.tokensIn, p.minOut, "minOut");
export const sellFromBalanceInstructionV2 = (p                                                          )              => trade("sell_from_balance", p, false, p.keep, p.minOut, "minOut");

export function buyWithPositionInstructions(p                                      )                {
  const buy = buyInstructionV2(p);
  if (p.hasPosition) return [buy];
  const owner = p.baseOwner ?? p.trader;
  if (owner !== p.trader) return [buy];
  if (!canHoldPosition(owner)) return [buy];
  return [buy, openHolderPositionInstruction({ owner, launch: p.launch, ownerBase: p.traderBase, programId: p.programId, hookProgramId: p.hookProgramId })];
}

export function createLaunchInstructionV2(p

                                                                                        

       

       )              {
  const enc = new TextEncoder();
  if (p.registry && p.args.quoteUsdCentsX64 === 0n) freshRegistryPrice(p.registry.entry, p.registry.now);
  if (enc.encode(p.args.name).length > MAX_NAME_LEN || enc.encode(p.args.symbol).length > MAX_SYMBOL_LEN) throw new RangeError("name ≤ 32, symbol ≤ 10 bytes");
  const buy = p.args.creatorBuy ?? 0n;
  const minTok = p.args.creatorBuyMinTokens ?? 0n;
  if (buy < 0n || minTok < 0n) throw new RangeError("the Team Buy and its minimum are ≥ 0");
  if (buy === 0n && minTok > 0n) throw new RangeError("a minimum without a Team Buy");
  if (p.teamBuyMax !== undefined && buy > p.teamBuyMax) throw new RangeError(`the Team Buy ${buy} is over the row's share ${p.teamBuyMax} (CreatorBuyTooLarge)`);
  const rate = p.teamSlotMaxBps;
  if (!Number.isInteger(rate) || rate < 0 || rate > 0xffff) throw new RangeError(`the row's Team Slot max is a u16: ${rate}`);
  if (p.args.teamSlotRateBps !== undefined && p.args.teamSlotRateBps !== rate) {
    throw new RangeError(`the Team Slot opens at the row's max ${rate}, never ${p.args.teamSlotRateBps} (TeamSlotRateOverMax)`);
  }
  const prog = pid(p);
  const m = createMintAccounts({ ...p, programId: prog });
  const base = ix(
    "create_launch",
    [
      WS(p.creator), W(p.config), R(p.preset), W(p.quote), R(p.quoteMint), W(m.baseMint), W(m.launch), W(m.tokenVault), W(m.quoteVault), W(p.creatorQuote),
      W(m.metadata), R(p.metadataProgram ?? METADATA_PROGRAM_ID), R(p.creatorRef ?? traderRefPda(p.creator, p.quoteMint, prog)[0]),
      R(p.creatorLink ?? traderLinkPda(p.creator, prog)[0]), R(TOKEN_2022_PROGRAM_ID), R(p.quoteTokenProgram), R(ASSOCIATED_TOKEN_PROGRAM_ID),
      R(SYSTEM_PROGRAM_ID), R(INSTRUCTIONS_SYSVAR_ID), W(teamSlotPda(m.launch, prog)[0]),
      W(holderBookPda(m.launch, hid(p))[0]), W(extraAccountMetasPda(m.baseMint, hid(p))[0]), hookProg(p),
    ],
    (w) => w.string(p.args.name).string(p.args.symbol).u64(buy).u64(minTok).u128(p.args.quoteUsdCentsX64).u16(rate).u64(m.mintNonce),
    p,
  );
  if (!p.quoteIsLaunch) return base;
  const quoteHook = hookAccountsFor({ baseMint: p.quoteMint, srcOwner: p.creator, dstOwner: m.launch, programId: p.programId, hookProgramId: p.hookProgramId });
  return { ...base, accounts: [...base.accounts, ...quoteHook] };
}

const vaultPayoutHook = (baseMint        , launch        , wallet        , c      )                =>
  hookAccountsFor({ baseMint, srcOwner: launch, dstOwner: wallet, programId: c?.programId, hookProgramId: c?.hookProgramId });

export function unlockCreatorBuyInstructionV2(p                                                                                                                       )              {
  const dest = p.destination ?? associatedTokenAddress(p.creator, p.baseMint, TOKEN_2022_PROGRAM_ID);
  const base = ix(
    "unlock_creator_buy",
    [WS(p.sender), W(p.launch), R(p.creator), R(p.baseMint), W(p.tokenVault), W(dest), R(TOKEN_2022_PROGRAM_ID), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID)],
    (w) => w,
    p,
  );
  return { ...base, accounts: [...base.accounts, ...vaultPayoutHook(p.baseMint, p.launch, p.creator, p)] };
}

export function burnTokensInstructionV2(p                                                                                                                                                                   )              {
  if (!Number.isInteger(p.place) || p.place < 0 || p.place >= MEMBERS_MAX) throw new RangeError(`burn_tokens: place is 0..${MEMBERS_MAX}`);
  if (p.teamAmount < 0n || p.walletAmount < 0n || (p.teamAmount === 0n && p.walletAmount === 0n)) throw new RangeError("burn_tokens: nothing to burn");
  const hook = hid(p);
  return ix(
    "burn_tokens",
    [
      RS(p.holder), W(p.launch), R(p.teamSlot ?? p.launch), W(p.baseMint), W(p.tokenVault), W(associatedTokenAddress(p.holder, p.baseMint, TOKEN_2022_PROGRAM_ID)), R(TOKEN_2022_PROGRAM_ID),
      W(holderBookPda(p.launch, hook)[0]), W(holderPositionPda(p.launch, p.holder, hook)[0]), hookProg(p),
    ],
    (w) => w.u8(p.place).u64(p.teamAmount).u64(p.walletAmount),
    p,
  );
}

export function quoteHookBlock(quoteMint        , receiver        , payers                   , p      = {})                {
  const hook = hid(p);
  const ql = launchPda(quoteMint, pid(p))[0];
  return [
    R(extraAccountMetasPda(quoteMint, hook)[0]),
    R(ql),
    W(holderBookPda(ql, hook)[0]),
    W(holderPositionPda(ql, receiver, hook)[0]),
    R(hook),
    ...payers.map((x) => W(holderPositionPda(ql, x, hook)[0])),
  ];
}

export function withdrawPlatformManyInstructionV2(p                                                                                                        )              {
  if (!p.quoteIsLaunch || p.launches.length === 0) return withdrawPlatformManyInstruction(p);
  if (!p.treasury) throw new RangeError("withdraw_platform_many: a launch-token quote needs the treasury (its position receives)");
  return withdrawPlatformManyInstruction({ ...p, quoteHook: quoteHookBlock(p.quoteMint, p.treasury, p.launches.map((l) => l.launch), p) });
}

export const CLAIM_HOLDER = CLAIM_BITS.solana.holder;

const CLAIM_QUOTE_BITS = CLAIM_CREATOR | CLAIM_CREATOR_REF | CLAIM_TEAM_SLOT | CLAIM_TRADER_REF;

export const CLAIM_KNOWN_WIDE_V2 = CLAIM_KNOWN_MASKS.solana.v2;

export function claimInstructionV2(p

       )              {
  if (p.unwrap && p.quoteIsLaunch) throw new RangeError("unwrap: a launch-token quote is never wSOL");
  if (p.unwrap && (p.quoteMint !== WSOL_MINT || p.quoteTokenProgram !== TOKEN_PROGRAM_ID)) throw new RangeError("unwrap: only a wSOL claim");
  if (!Number.isInteger(p.types) || p.types <= 0 || (p.types & ~CLAIM_KNOWN_WIDE_V2) !== 0) throw new RangeError("UnknownClaimType: bits 1, 2, 4, 8, 128, 256, 512 (16, 32 and 64 are reserved)");
  if (p.launches.length > 255) throw new RangeError("at most 255 launches a claim");
  const tok = (p.types & (CLAIM_TEAM_BUY | CLAIM_SHARE_BOUGHT)) !== 0;
  if (tok && p.launches.some((l) => !l.teamBuy)) throw new RangeError("bits 128 / 256: every launch needs its teamBuy accounts");
  const holder = (p.types & CLAIM_HOLDER) !== 0;
  const wide = p.types > 0xff;
  const prog = pid(p);
  const base = ix(
    wide ? "claim_wide" : "claim",
    [WS(p.sender), p.unwrap ? W(p.wallet) : R(p.wallet), R(p.quoteMint), R(p.quoteTokenProgram), W(p.destination), R(p.config), opt(p.refOwed, p, W), opt(p.refOwedVault, p, W), R(SYSTEM_PROGRAM_ID), R(ASSOCIATED_TOKEN_PROGRAM_ID)],
    (w) => (wide ? w.pubkey(p.wallet).u16(p.types) : w.pubkey(p.wallet).u8(p.types)).u8(p.launches.length),
    p,
  );
  const rest                = [];
  for (const l of p.launches) {
    rest.push(W(l.launch));
    if (holder) {
      const owner = l.holderOwner ?? p.wallet;
      const mint = l.baseMint ?? l.teamBuy?.baseMint;
      if (!l.holderBase && !mint) throw new RangeError("bit 512: every launch needs its holderBase or baseMint (Take's owner_base)");
      rest.push(W(holderBookPda(l.launch, hid(p))[0]), W(holderPositionPda(l.launch, owner, hid(p))[0]), R(l.holderBase ?? associatedTokenAddress(owner, mint , TOKEN_2022_PROGRAM_ID)));
    }
    rest.push(W(l.quoteVault), W(l.teamSlot ?? l.launch));
    if (tok) rest.push(R(l.teamBuy .baseMint), W(l.teamBuy .tokenVault), W(l.teamBuy .walletBase), ...vaultPayoutHook(l.teamBuy .baseMint, l.launch, p.wallet, p));
  }
  if (tok) rest.push(R(TOKEN_2022_PROGRAM_ID));
  if (holder) rest.push(hookProg(p));
  if (p.unwrap) rest.push(W(unwrapPda(p.wallet, prog)[0]));
  if (p.quoteIsLaunch && (p.types & (CLAIM_QUOTE_BITS | CLAIM_HOLDER)) !== 0) {
    const payers = p.launches.map((l) => l.launch);
    if ((p.types & CLAIM_TRADER_REF) !== 0 && p.refOwed) payers.push(p.refOwed);
    rest.push(...quoteHookBlock(p.quoteMint, p.wallet, payers, p));
  }

  if ((p.types & CLAIM_TEAM_SLOT) !== 0) {
    for (const l of p.launches) if (l.seatAgency && l.teamSlot) rest.push(...seatAgencyBlock(l.launch, l.seatAgency.index, l.seatAgency.agency, p.quoteMint, p.quoteTokenProgram, !!p.quoteIsLaunch, p));
  }
  return { ...base, accounts: [...base.accounts, ...rest] };
}

export function seatAgencyPda(launch        , index        , programId = FLOOR_AMM_PROGRAM_ID)      {
  if (!Number.isInteger(index) || index < 0 || index >= MEMBERS_MAX) throw new RangeError(`seat index in 0..${MEMBERS_MAX}`);
  return findProgramAddress(["seat_agency", k(launch), Uint8Array.of(index)], programId);
}

export function seatAgencyBlock(launch        , index        , agency        , quoteMint        , quoteTokenProgram        , quoteIsLaunch         , p      = {})                {
  const b = [R(seatAgencyPda(launch, index, pid(p))[0]), R(agency), W(associatedTokenAddress(agency, quoteMint, quoteTokenProgram))];
  if (quoteIsLaunch) b.push(W(holderPositionPda(launchPda(quoteMint, pid(p))[0], agency, hid(p))[0]));
  return b;
}

export const SEAT_AGENCY_BPS_MAX = 3_000;

export function teamSlotAddDealV3Instruction(p                                                                                                                                                                                                                                            )              {
  if (!Number.isInteger(p.dealFeeBps) || p.dealFeeBps < 0 || p.dealFeeBps > 0xffff) throw new RangeError("team_slot_add_deal_v3: deal_fee_bps is a u16");
  const agency = p.agency ?? SYSTEM_PROGRAM_ID;
  if (!Number.isInteger(p.agencyBps) || p.agencyBps < 0 || p.agencyBps > SEAT_AGENCY_BPS_MAX || (agency !== SYSTEM_PROGRAM_ID) !== p.agencyBps > 0) throw new RangeError("team_slot_add_deal_v3: an agency needs 1..=3000 bps, none needs 0 (DealEscrowAgency)");
  if (p.amount <= 0n) throw new RangeError("team_slot_add_deal_v3: amount > 0 (NothingToDo)");
  const g = pid(p);
  const accounts = [WS(p.creator), W(p.launch), W(p.teamSlot ?? teamSlotPda(p.launch, g)[0]), R(p.config ?? configPda(g)[0]), W(p.seatAgency ?? seatAgencyPda(p.launch, p.index, g)[0]), R(SYSTEM_PROGRAM_ID)];
  const base = ix("team_slot_add_deal_v3", accounts, (w) => w.pubkey(p.key).u8(p.kind).u64(p.amount).u16(p.dealFeeBps).pubkey(agency).u16(p.agencyBps), p);
  return { ...base, accounts: [...base.accounts, ...(p.rest ?? [])] };
}

export function setGenesisConvertBandInstruction(p                                                                                                                                                                     )              {
  for (const v of [p.solPxMin, p.solPxMax, p.usdcPxMin, p.usdcPxMax]) if (v <= 0n || v >> 128n !== 0n) throw new RangeError("set_genesis_convert_band: each price is a u128 > 0");
  if (p.solPxMin > p.solPxMax || p.usdcPxMin > p.usdcPxMax) throw new RangeError("set_genesis_convert_band: min ≤ max");
  const g = pid(p);
  return ix(
    "set_genesis_convert_band",
    [WS(p.authority), R(p.config ?? configPda(g)[0]), R(p.genesisRaise ?? genesisRaisePda(g)[0]), W(p.convertBand ?? genesisConvertBandPda(g)[0]), R(SYSTEM_PROGRAM_ID)],
    (w) => w.u128(p.solPxMin).u128(p.solPxMax).u128(p.usdcPxMin).u128(p.usdcPxMax),
    p,
    false,
  );
}
