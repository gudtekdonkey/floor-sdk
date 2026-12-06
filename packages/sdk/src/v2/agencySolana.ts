

import { addressBytes, hex } from "../codec.ts";
import { R, RS, W, WS, EVENT_IX_TAG_LE, accountDiscriminator, eventDiscriminator, instructionDiscriminator } from "../solana/instruction.ts";
import type { AccountMeta, Instruction } from "../solana/instruction.ts";
import { ASSOCIATED_TOKEN_PROGRAM_ID, SYSTEM_PROGRAM_ID, associatedTokenAddress, findProgramAddress } from "../solana/pda.ts";
import type { Pda } from "../solana/pda.ts";
import { FLOOR_AMM_PROGRAM_ID, configPda, floorEventAuthorityPda, refOwedPda, traderLinkPda } from "../solana/floor/program.ts";
import { Reader, Writer } from "../solana/floor/borsh.ts";
import { hookAccountsFor, refVolumeBookPda, extraAccountMetasPda, holderBookPda, holderPositionPda, FLOOR_HOOK_PROGRAM_ID } from "./solana.ts";
import { AGENCY_KOLS_MAX, PAY_BIT_AGENCY, PLACE_AGENCY } from "../math/v2/escrowAgency.ts";
import { DEAL_ESCROW_STEPS_MAX } from "../math/v2/escrow.ts";

export const AGENCY_DEAL_SIZE = 1_408;
export const AGENCY_DEAL_VERSION = 1;
const k = addressBytes;
export interface AgencyCtx { programId?: string; hookProgramId?: string }
const pid = (c?: AgencyCtx): string => c?.programId ?? FLOOR_AMM_PROGRAM_ID;
const hid = (c?: AgencyCtx): string => c?.hookProgramId ?? FLOOR_HOOK_PROGRAM_ID;

export function agencyDealPda(launch: string, agency: string, ref32: Uint8Array, programId = FLOOR_AMM_PROGRAM_ID): Pda {
  if (ref32.length !== 32) throw new RangeError("agency_deal: ref32 is 32 bytes");
  return findProgramAddress(["agency_deal", k(launch), k(agency), ref32], programId);
}

export interface AgencyDealAccount {
  version: number; bump: number; n: number; kind: number; released: number; end: number; decimals: number; status: number;
  feeBps: number; agencyBps: number; cancel: number; nKols: number; requiredMask: number; volSrcMask: number; nRequired: number;
  expiry: bigint; openedAt: bigint; lockedAt: bigint;
  launch: string; launcher: string; agency: string; assetMint: string; assetTokenProgram: string; vault: string;
  ref32: Uint8Array; requiredHash: Uint8Array;
  targets: bigint[]; volAtLock: bigint; amounts: bigint[]; armedAt: bigint[]; armedSlot: bigint[]; proofEnds: bigint[];
  kolOwed: bigint[]; agencyOwed: bigint; proofHash: Uint8Array[]; kols: string[]; kolBps: number[]; kinds: number[]; proof: number[];
}

export const agencyDealDiscriminator = (): Uint8Array => accountDiscriminator("AgencyDeal");

export function decodeAgencyDeal(data: Uint8Array): AgencyDealAccount {
  if (data.length !== 8 + AGENCY_DEAL_SIZE) throw new RangeError(`AgencyDeal: ${data.length} bytes, want ${8 + AGENCY_DEAL_SIZE}`);
  const d = agencyDealDiscriminator();
  for (let i = 0; i < 8; i++) if (data[i] !== d[i]) throw new RangeError("AgencyDeal: bad discriminator");
  const b = data.slice(8);
  const at = (o: number): Reader => { const r = new Reader(b); r.o = o; return r; };
  const arr = <T>(o: number, n: number, _sz: number, f: (r: Reader) => T): T[] => { const r = at(o); const out: T[] = []; for (let i = 0; i < n; i++) out.push(f(r)); return out; };
  const version = b[0];
  if (version !== AGENCY_DEAL_VERSION) throw new RangeError(`AgencyDeal: version ${version}`);
  return {
    version, bump: b[1], n: b[2], kind: b[3], released: b[4], end: b[5], decimals: b[6], status: b[7],
    feeBps: at(8).u16(), agencyBps: at(10).u16(), cancel: b[12], nKols: b[13], requiredMask: at(14).u16(), volSrcMask: at(16).u16(), nRequired: b[18],
    expiry: at(24).i64(), openedAt: at(32).i64(), lockedAt: at(40).i64(),
    launch: at(48).pubkey(), launcher: at(80).pubkey(), agency: at(112).pubkey(), assetMint: at(144).pubkey(), assetTokenProgram: at(176).pubkey(), vault: at(208).pubkey(),
    ref32: b.slice(240, 272), requiredHash: b.slice(272, 304),
    targets: arr(304, 8, 16, (x) => x.u128()), volAtLock: at(432).u128(), amounts: arr(448, 8, 8, (x) => x.u64()),
    armedAt: arr(512, 8, 8, (x) => x.i64()), armedSlot: arr(576, 8, 8, (x) => x.u64()), proofEnds: arr(640, 8, 8, (x) => x.i64()),
    kolOwed: arr(704, 10, 8, (x) => x.u64()), agencyOwed: at(784).u64(),
    proofHash: Array.from({ length: 8 }, (_, i) => b.slice(792 + 32 * i, 824 + 32 * i)),
    kols: arr(1048, 10, 32, (x) => x.pubkey()), kolBps: arr(1368, 10, 2, (x) => x.u16()),
    kinds: Array.from(b.slice(1388, 1396)), proof: Array.from(b.slice(1396, 1404)),
  };
}

const evPair = (c?: AgencyCtx): AccountMeta[] => [R(floorEventAuthorityPda(pid(c))[0]), R(pid(c))];
function ix(name: string, accounts: AccountMeta[], args: (w: Writer) => Writer, c?: AgencyCtx, events = true): Instruction {
  return { programAddress: pid(c), accounts: [...accounts, ...(events ? evPair(c) : [])], data: args(new Writer().bytes(instructionDiscriminator(name))).done() };
}
const i64le = (w: Writer, v: bigint): Writer => {
  if (v < -(1n << 63n) || v >= 1n << 63n) throw new RangeError("an i64 out of range");
  return w.uint(BigInt.asUintN(64, v), 8);
};
const step8 = (step: number, what: string): number => {
  if (!Number.isInteger(step) || step < 0 || step >= DEAL_ESCROW_STEPS_MAX) throw new RangeError(`${what}: step in 0..8`);
  return step;
};
const tokenProgramOf = (p: { assetTokenProgram: string }): string => p.assetTokenProgram;

export interface AgencyAsset { assetMint: string; assetTokenProgram: string; hooked?: boolean }
const hooks = (p: { assetMint: string; hooked?: boolean } & AgencyCtx, src: string, dst: string): AccountMeta[] =>
  p.hooked ? hookAccountsFor({ baseMint: p.assetMint, srcOwner: src, dstOwner: dst, programId: p.programId, hookProgramId: p.hookProgramId }) : [];

export function agencyDealOpenInstruction(p: { launcher: string; launch: string; baseMint: string; agency: string; ref32: Uint8Array; kind: number; stepKinds: readonly number[]; targets: readonly bigint[]; amounts: readonly bigint[]; proofMask?: number; agencyBps: number; requiredHash?: Uint8Array; nRequired?: number; expiry: bigint; deal?: string; launcherAsset?: string; vault?: string } & AgencyAsset & AgencyCtx): Instruction {
  const n = p.targets.length;
  if (n < 1 || n > DEAL_ESCROW_STEPS_MAX || p.amounts.length !== n || p.stepKinds.length !== n) throw new RangeError(`agency_deal_open: 1..=${DEAL_ESCROW_STEPS_MAX} steps, one amount and one kind each (DealEscrowSteps)`);
  const mask = p.proofMask ?? 0;
  if (!Number.isInteger(mask) || mask < 0 || mask >> n !== 0) throw new RangeError("agency_deal_open: proofMask bits only below n (DealEscrowSteps)");
  if (p.kind !== 0 && p.kind !== 1) throw new RangeError("agency_deal_open: kind is 0 (quote) or 1 (the launch's token)");
  const rh = p.requiredHash ?? new Uint8Array(32);
  if (rh.length !== 32) throw new RangeError("agency_deal_open: requiredHash is 32 bytes");
  const deal = p.deal ?? agencyDealPda(p.launch, p.agency, p.ref32, pid(p))[0];
  const tp = tokenProgramOf(p);
  const accounts = [WS(p.launcher), R(p.launch), R(p.baseMint), W(deal), R(p.assetMint), W(p.launcherAsset ?? associatedTokenAddress(p.launcher, p.assetMint, tp)), W(p.vault ?? associatedTokenAddress(deal, p.assetMint, tp)), R(tp), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID)];
  const base = ix("agency_deal_open", accounts, (w) => {
    w.pubkey(p.agency).bytes(p.ref32).u8(p.kind);
    for (let i = 0; i < DEAL_ESCROW_STEPS_MAX; i++) w.u8(i < n ? p.stepKinds[i] : 0);
    for (let i = 0; i < DEAL_ESCROW_STEPS_MAX; i++) w.u128(i < n ? p.targets[i] : 0n);
    for (let i = 0; i < DEAL_ESCROW_STEPS_MAX; i++) w.u64(i < n ? p.amounts[i] : 0n);
    w.u8(n).u8(mask).u16(p.agencyBps).bytes(rh).u8(p.nRequired ?? 0);
    return i64le(w, p.expiry);
  }, p);
  return { ...base, accounts: [...base.accounts, ...hooks(p, p.launcher, deal)] };
}

function backInstruction(name: string, p: { signer: string; launch: string; agency: string; ref32: Uint8Array; launcher: string; deal?: string; vault?: string; launcherAsset?: string } & AgencyAsset & AgencyCtx): Instruction {
  const deal = p.deal ?? agencyDealPda(p.launch, p.agency, p.ref32, pid(p))[0];
  const tp = tokenProgramOf(p);
  const base = ix(name, [WS(p.signer), W(deal), R(p.assetMint), W(p.vault ?? associatedTokenAddress(deal, p.assetMint, tp)), R(p.launcher), W(p.launcherAsset ?? associatedTokenAddress(p.launcher, p.assetMint, tp)), R(tp), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID)], (w) => w, p);
  return { ...base, accounts: [...base.accounts, ...hooks(p, deal, p.launcher)] };
}
export const agencyDealWithdrawInstruction = (p: Parameters<typeof backInstruction>[1]): Instruction => backInstruction("agency_deal_withdraw", p);
export const agencyDealRefundInstruction = (p: Parameters<typeof backInstruction>[1]): Instruction => backInstruction("agency_deal_refund", p);
export const agencyDealCancelInstruction = (p: Parameters<typeof backInstruction>[1]): Instruction => backInstruction("agency_deal_cancel", p);

export interface AgencyReleaseAccounts { treasury: string; feeDest?: string; quoteVault?: string; isToken?: boolean; agencyTiers?: readonly string[] }

export function agencyDealSetRosterInstruction(p: { agency: string; launch: string; baseMint: string; launcher: string; ref32: Uint8Array; kols: readonly string[]; kolBps: readonly number[]; requiredMask: number; withVolume?: boolean; volumeFallback?: readonly string[]; release?: AgencyReleaseAccounts; deal?: string; vault?: string } & AgencyAsset & AgencyCtx): Instruction {
  if (p.kols.length < 1 || p.kols.length > AGENCY_KOLS_MAX || p.kolBps.length !== p.kols.length) throw new RangeError("agency_deal_set_roster: 1..=10 places, one share each (AgencyDealRoster)");
  const deal = p.deal ?? agencyDealPda(p.launch, p.agency, p.ref32, pid(p))[0];
  const tp = tokenProgramOf(p);
  const book = p.withVolume ? W(refVolumeBookPda(p.launch, pid(p))[0]) : R(pid(p));
  const rel = p.release;
  const tail: AccountMeta[] = [];
  if (rel) {
    const feeDest = rel.feeDest ?? (rel.isToken ? associatedTokenAddress(rel.treasury, p.assetMint, tp) : rel.quoteVault ?? associatedTokenAddress(p.launch, p.assetMint, tp));
    tail.push(R(configPda(pid(p))[0]), R(p.assetMint), W(p.vault ?? associatedTokenAddress(deal, p.assetMint, tp)), W(feeDest), R(rel.treasury), R(traderLinkPda(p.agency, pid(p))[0]), R(tp), R(ASSOCIATED_TOKEN_PROGRAM_ID));
  } else tail.push(R(pid(p)), R(pid(p)), R(pid(p)), R(pid(p)), R(pid(p)), R(pid(p)), R(pid(p)), R(pid(p)));
  const base = ix("agency_deal_set_roster", [WS(p.agency), W(p.launch), R(p.baseMint), W(deal), R(SYSTEM_PROGRAM_ID), book, ...tail], (w) => {
    w.u32(p.kols.length);
    for (const x of p.kols) w.pubkey(x);
    w.u32(p.kolBps.length);
    for (const b of p.kolBps) w.u16(b);
    return w.u16(p.requiredMask);
  }, p);
  const rem: AccountMeta[] = (p.volumeFallback ?? []).map((a) => R(a));
  if (rel) rem.push(...releaseRemaining(p, deal, rel));
  return { ...base, accounts: [...base.accounts, ...rem] };
}

function releaseRemaining(p: { assetMint: string; assetTokenProgram: string; hooked?: boolean; launch: string } & AgencyCtx, deal: string, rel: AgencyReleaseAccounts): AccountMeta[] {
  const out: AccountMeta[] = [];
  const feeOwner = rel.isToken ? rel.treasury : p.launch;
  if (p.hooked) out.push(...hooks(p, deal, feeOwner));
  const tiers = rel.agencyTiers ?? [];
  if (tiers.length > 3) throw new RangeError("agency_deal_release: at most 3 tiers");
  for (const t of tiers) {
    const owed = refOwedPda(t, p.assetMint, pid(p))[0];
    out.push(W(owed), W(associatedTokenAddress(owed, p.assetMint, p.assetTokenProgram)), ...hooks(p, deal, owed));
  }
  return out;
}

export function agencyDealArmInstruction(p: { launch: string; baseMint: string; agency: string; ref32: Uint8Array; step: number; volumeStep?: boolean; volumeFallback?: readonly string[]; deal?: string } & AgencyCtx): Instruction {
  const step = step8(p.step, "agency_deal_arm");
  const deal = p.deal ?? agencyDealPda(p.launch, p.agency, p.ref32, pid(p))[0];
  const base = ix("agency_deal_arm", [R(p.launch), R(p.baseMint), W(deal), p.volumeStep ? R(refVolumeBookPda(p.launch, pid(p))[0]) : R(pid(p))], (w) => w.u8(step), p);
  return { ...base, accounts: [...base.accounts, ...(p.volumeFallback ?? []).map((a) => R(a))] };
}

export function agencyDealReleaseInstruction(p: { caller: string; launch: string; baseMint: string; agency: string; ref32: Uint8Array; step: number; release: AgencyReleaseAccounts; volumeStep?: boolean; volumeFallback?: readonly string[]; deal?: string; vault?: string } & AgencyAsset & AgencyCtx): Instruction {
  const step = step8(p.step, "agency_deal_release");
  const deal = p.deal ?? agencyDealPda(p.launch, p.agency, p.ref32, pid(p))[0];
  const tp = tokenProgramOf(p);
  const rel = p.release;
  const feeDest = rel.feeDest ?? (rel.isToken ? associatedTokenAddress(rel.treasury, p.assetMint, tp) : rel.quoteVault ?? associatedTokenAddress(p.launch, p.assetMint, tp));
  const accounts = [WS(p.caller), R(configPda(pid(p))[0]), W(p.launch), R(p.baseMint), W(deal), R(p.assetMint), W(p.vault ?? associatedTokenAddress(deal, p.assetMint, tp)), W(feeDest), R(rel.treasury), R(traderLinkPda(p.agency, pid(p))[0]), R(tp), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID), p.volumeStep ? R(refVolumeBookPda(p.launch, pid(p))[0]) : R(pid(p))];
  const base = ix("agency_deal_release", accounts, (w) => w.u8(step), p);
  return { ...base, accounts: [...base.accounts, ...(p.volumeFallback ?? []).map((a) => R(a)), ...releaseRemaining(p, deal, rel)] };
}

export interface PayPlace { place: number; payee: string }

export function agencyDealPayInstruction(p: { caller: string; launch: string; baseMint: string; agency: string; ref32: Uint8Array; places: readonly PayPlace[]; deal?: string; vault?: string } & AgencyAsset & AgencyCtx): Instruction {
  const deal = p.deal ?? agencyDealPda(p.launch, p.agency, p.ref32, pid(p))[0];
  const tp = tokenProgramOf(p);
  const seen = new Set<number>();
  let bits = 0;
  for (const pl of p.places) {
    if (seen.has(pl.place)) throw new RangeError("agency_deal_pay: a place twice");
    seen.add(pl.place);
    if (pl.place === PLACE_AGENCY) bits |= PAY_BIT_AGENCY;
    else if (pl.place >= 0 && pl.place < AGENCY_KOLS_MAX) bits |= 1 << pl.place;
    else throw new RangeError("agency_deal_pay: place 0..9 or 255 (AgencyDealRoster)");
  }
  const ordered = [...p.places].sort((a, b) => (a.place === PLACE_AGENCY ? 10 : a.place) - (b.place === PLACE_AGENCY ? 10 : b.place));
  const base = ix("agency_deal_pay", [WS(p.caller), W(deal), R(p.assetMint), W(p.vault ?? associatedTokenAddress(deal, p.assetMint, tp)), R(tp), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID)], (w) => w.u16(bits), p);
  const rem: AccountMeta[] = [];
  const hook = hid(p);
  if (p.hooked) {
    const l = p.launch;
    rem.push(R(extraAccountMetasPda(p.assetMint, hook)[0]), R(l), W(holderBookPda(l, hook)[0]), W(holderPositionPda(l, deal, hook)[0]), R(hook));
  }
  for (const pl of ordered) {
    rem.push(R(pl.payee), W(associatedTokenAddress(pl.payee, p.assetMint, tp)));
    if (p.hooked) rem.push(W(holderPositionPda(p.launch, pl.payee, hook)[0]));
  }
  return { ...base, accounts: [...base.accounts, ...rem] };
}

export function agencyDealClaimInstruction(p: { payee: string; launch: string; agency: string; ref32: Uint8Array; place: number; dest?: string; destOwner?: string; deal?: string; vault?: string } & AgencyAsset & AgencyCtx): Instruction {
  if (!(p.place === PLACE_AGENCY || (Number.isInteger(p.place) && p.place >= 0 && p.place < AGENCY_KOLS_MAX))) throw new RangeError("agency_deal_claim: place 0..9 or 255");
  const deal = p.deal ?? agencyDealPda(p.launch, p.agency, p.ref32, pid(p))[0];
  const tp = tokenProgramOf(p);
  const owner = p.destOwner ?? p.payee;
  const base = ix("agency_deal_claim", [RS(p.payee), W(deal), R(p.assetMint), W(p.vault ?? associatedTokenAddress(deal, p.assetMint, tp)), W(p.dest ?? associatedTokenAddress(owner, p.assetMint, tp)), R(tp)], (w) => w.u8(p.place), p);
  return { ...base, accounts: [...base.accounts, ...hooks(p, deal, owner)] };
}

function partyInstruction(name: string, p: { party: string; launch: string; agency: string; ref32: Uint8Array; deal?: string } & AgencyCtx, args: (w: Writer) => Writer): Instruction {
  const deal = p.deal ?? agencyDealPda(p.launch, p.agency, p.ref32, pid(p))[0];
  return ix(name, [RS(p.party), W(deal)], args, p);
}

export function agencyDealSubmitProofInstruction(p: { party: string; launch: string; agency: string; ref32: Uint8Array; step: number; proofHash: Uint8Array; deal?: string } & AgencyCtx): Instruction {
  const step = step8(p.step, "agency_deal_submit_proof");
  if (p.proofHash.length !== 32) throw new RangeError("agency_deal_submit_proof: the proof hash is 32 bytes");
  return partyInstruction("agency_deal_submit_proof", p, (w) => w.u8(step).bytes(p.proofHash));
}

export function agencyDealObjectInstruction(p: { party: string; launch: string; agency: string; ref32: Uint8Array; step: number; deal?: string } & AgencyCtx): Instruction {
  const step = step8(p.step, "agency_deal_object");
  return partyInstruction("agency_deal_object", p, (w) => w.u8(step));
}

export function agencyDealLeaveInstruction(p: { party: string; launch: string; agency: string; ref32: Uint8Array; place: number; deal?: string } & AgencyCtx): Instruction {
  if (!Number.isInteger(p.place) || p.place < 0 || p.place >= AGENCY_KOLS_MAX) throw new RangeError("agency_deal_leave: place 0..9 (AgencyDealRoster)");
  return partyInstruction("agency_deal_leave", p, (w) => w.u8(p.place));
}

export function agencyDealCloseInstruction(p: { caller: string; launch: string; agency: string; ref32: Uint8Array; launcher: string; deal?: string; vault?: string; launcherAsset?: string } & AgencyAsset & AgencyCtx): Instruction {
  const deal = p.deal ?? agencyDealPda(p.launch, p.agency, p.ref32, pid(p))[0];
  const tp = tokenProgramOf(p);
  const base = ix("agency_deal_close", [WS(p.caller), W(deal), W(p.assetMint), W(p.vault ?? associatedTokenAddress(deal, p.assetMint, tp)), W(p.launcher), W(p.launcherAsset ?? associatedTokenAddress(p.launcher, p.assetMint, tp)), R(tp), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID)], (w) => w, p, false);
  return { ...base, accounts: [...base.accounts, ...hooks(p, deal, p.launcher)] };
}

type F = "pubkey" | "bool" | "u8" | "u16" | "u64" | "i64" | "u128" | `bytes:${number}` | `${"u8" | "u16" | "u64" | "u128" | "pubkey"}[${number}]`;
const S = (...f: [string, F][]): [string, F][] => f;
export const AGENCY_EVENTS: Record<string, [string, F][]> = {
  AgencyDealOpened: S(["launch", "pubkey"], ["deal", "pubkey"], ["launcher", "pubkey"], ["agency", "pubkey"], ["ref32", "bytes:32"], ["assetMint", "pubkey"], ["kind", "u8"], ["n", "u8"], ["targets", "u128[8]"], ["amounts", "u64[8]"], ["total", "u64"], ["expiry", "i64"]),
  AgencyDealTerms: S(["launch", "pubkey"], ["deal", "pubkey"], ["kinds", "u8[8]"], ["proofMask", "u8"], ["agencyBps", "u16"], ["feeBps", "u16"], ["requiredHash", "bytes:32"], ["nRequired", "u8"]),
  AgencyDealRoster: S(["launch", "pubkey"], ["deal", "pubkey"], ["nKols", "u8"], ["kols", "pubkey[10]"], ["kolBps", "u16[10]"], ["requiredMask", "u16"], ["volSrcMask", "u16"], ["lockedAt", "i64"], ["volAtLock", "u128"]),
  AgencyDealArmed: S(["launch", "pubkey"], ["deal", "pubkey"], ["step", "u8"], ["value", "u128"], ["armedAt", "i64"]),
  AgencyDealReleased: S(["launch", "pubkey"], ["deal", "pubkey"], ["step", "u8"], ["kind", "u8"], ["amount", "u64"], ["fee", "u64"], ["tiers", "pubkey[3]"], ["refs", "u64[3]"], ["feeRest", "u64"], ["agencyTotal", "u64"], ["parts", "u64[10]"], ["dust", "u64"], ["value", "u128"]),
  AgencyDealPaid: S(["launch", "pubkey"], ["deal", "pubkey"], ["place", "u8"], ["payee", "pubkey"], ["amount", "u64"], ["owed", "bool"]),
  AgencyDealProof: S(["launch", "pubkey"], ["deal", "pubkey"], ["step", "u8"], ["state", "u8"], ["by", "pubkey"], ["proofHash", "bytes:32"], ["ends", "i64"]),
  AgencyDealCancel: S(["launch", "pubkey"], ["deal", "pubkey"], ["by", "u8"], ["agreed", "u8"]),
  AgencyDealEnded: S(["launch", "pubkey"], ["deal", "pubkey"], ["end", "u8"], ["back", "u64"]),
  AgencyDealLeft: S(["launch", "pubkey"], ["deal", "pubkey"], ["place", "u8"], ["kol", "pubkey"], ["kolBps", "u16[10]"]),
};
export type AgencyEventName = keyof typeof AGENCY_EVENTS;
export interface AgencyEvent { name: string; fields: Record<string, any> }

let discMap: Map<string, string> | undefined;
const DISC = (): Map<string, string> => (discMap ??= new Map(Object.keys(AGENCY_EVENTS).map((n) => [hex(eventDiscriminator(n)), n])));

function readF(r: Reader, t: F): unknown {
  switch (t) {
    case "pubkey": return r.pubkey();
    case "bool": return r.bool();
    case "u8": return r.u8();
    case "u16": return r.u16();
    case "u64": return r.u64();
    case "i64": return r.i64();
    case "u128": return r.u128();
  }
  const m = /^(\w+)[:[](\d+)\]?$/.exec(t)!;
  const n = Number(m[2]);
  if (m[1] === "bytes") return r.bytes(n);
  return Array.from({ length: n }, () => readF(r, m[1] as F));
}
function writeF(w: Writer, t: F, v: any): void {
  const m = /^(\w+)[:[](\d+)\]?$/.exec(t);
  if (m) {
    if (v.length !== Number(m[2])) throw new RangeError(`${t}: ${v.length} values`);
    if (m[1] === "bytes") w.bytes(v);
    else for (const x of v) writeF(w, m[1] as F, x);
    return;
  }
  if (t === "i64") w.uint(BigInt.asUintN(64, v), 8);
  else (w as any)[t](v);
}

export function decodeAgencyEventData(data: Uint8Array): AgencyEvent | null {
  const name = DISC().get(hex(data.slice(0, 8)));
  if (!name) return null;
  const r = new Reader(data.slice(8));
  const fields: Record<string, any> = {};
  for (const [f, t] of AGENCY_EVENTS[name]) fields[f] = readF(r, t);
  if (r.o !== r.b.length) throw new RangeError(`${name}: ${r.b.length} body bytes, the schema reads ${r.o}`);
  return { name, fields };
}

export function decodeAgencyEventCpi(ixData: Uint8Array): AgencyEvent | null {
  if (ixData.length < 16 || hex(ixData.slice(0, 8)) !== hex(EVENT_IX_TAG_LE)) return null;
  return decodeAgencyEventData(ixData.slice(8));
}

export function encodeAgencyEventData(e: AgencyEvent): Uint8Array {
  const sch = AGENCY_EVENTS[e.name];
  if (!sch) throw new RangeError(`not an Agency Deal event: ${e.name}`);
  const w = new Writer().bytes(eventDiscriminator(e.name));
  for (const [f, t] of sch) writeF(w, t, e.fields[f]);
  return w.done();
}
