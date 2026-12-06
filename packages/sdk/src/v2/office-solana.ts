

import { R, RS, W, WS, instructionDiscriminator } from "../solana/instruction.ts";
import type { AccountMeta, Instruction } from "../solana/instruction.ts";
import { Writer } from "../solana/floor/borsh.ts";
import { ASSOCIATED_TOKEN_PROGRAM_ID, SYSTEM_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, associatedTokenAddress, findProgramAddress } from "../solana/pda.ts";
import type { Pda } from "../solana/pda.ts";
import { FLOOR_AMM_PROGRAM_ID, floorEventAuthorityPda, quoteEntryPda } from "../solana/floor/program.ts";
import { hexToBytes } from "../evm/abi.ts";
import { addressBytes, base58Encode, concatBytes } from "../codec.ts";
import { isOnCurve } from "../ed25519.ts";
import { sha256 } from "../sha256.ts";
import type { Ctx } from "./solana.ts";

const pid = (c?: Ctx): string => c?.programId ?? FLOOR_AMM_PROGRAM_ID;

export const officePda = (officeId: Uint8Array | string, p = FLOOR_AMM_PROGRAM_ID): Pda => findProgramAddress(["office", idBytes(officeId)], p);

export const officeQuoteVault = (office: string, quoteMint: string, quoteTokenProgram = TOKEN_PROGRAM_ID): string => associatedTokenAddress(office, quoteMint, quoteTokenProgram);

export const officeBaseVault = (office: string, baseMint: string): string => associatedTokenAddress(office, baseMint, TOKEN_2022_PROGRAM_ID);

function idBytes(id: Uint8Array | string): Uint8Array {
  const b = typeof id === "string" ? hexToBytes(id) : id;
  if (b.length !== 32) throw new RangeError("office_id is 32 bytes");
  if (b.every((x) => x === 0)) throw new RangeError("office_id is non-zero (OfficeExists)");
  return b;
}

export interface OfficeValuePosition { launch: string; baseMint: string }

export interface OfficeLeavePosition extends OfficeValuePosition {

  memberBaseAta?: string;

  poolBaseAta?: string;

  hookExtra: AccountMeta[];
}

export interface OfficeLaunchAccounts extends OfficeValuePosition {
  tokenVault: string;
  quoteVault: string;
  poolBaseAta?: string;

  hookExtra: AccountMeta[];
}
const HOOK_EXTRAS = 6;
const six = (x: AccountMeta[], what: string): AccountMeta[] => {
  if (x.length !== HOOK_EXTRAS) throw new RangeError(`${what}: the hook takes exactly ${HOOK_EXTRAS} extra accounts`);
  return x;
};
const valueBlock = (ps: readonly OfficeValuePosition[] = []): AccountMeta[] => ps.flatMap((l) => [R(l.launch), R(l.baseMint)]);

const quoteTail = (q?: AccountMeta[]): AccountMeta[] => (q === undefined ? [] : six(q, "quoteExtra"));

function ix(name: string, accounts: AccountMeta[], args: (w: Writer) => Writer, rest: AccountMeta[], c?: Ctx): Instruction {
  const w = args(new Writer().bytes(instructionDiscriminator(name)));
  return { programAddress: pid(c), accounts: [...accounts, R(floorEventAuthorityPda(pid(c))[0]), R(pid(c)), ...rest], data: w.done() };
}
const none = (w: Writer): Writer => w;
const idArg = (id: Uint8Array | string) => (w: Writer): Writer => w.bytes(idBytes(id));

export interface OfficeBase extends Ctx {
  officeId: Uint8Array | string;

  office?: string;
}
const officeOf = (p: OfficeBase): string => p.office ?? officePda(p.officeId, pid(p))[0];
interface QuoteCtx { quoteMint: string; quoteTokenProgram?: string;  quoteExtra?: AccountMeta[] }

export function officeOpenInstruction(p: OfficeBase & { signer: string; quoteMint: string; quoteTokenProgram?: string }): Instruction {
  const office = officeOf(p);
  const tp = p.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  return ix("office_open", [WS(p.signer), W(office), R(p.quoteMint), R(quoteEntryPda(p.quoteMint, pid(p))[0]), W(officeQuoteVault(office, p.quoteMint, tp)), R(tp), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID)],
    (w) => idArg(p.officeId)(w), [], p);
}
export function officeAddMemberInstruction(p: OfficeBase & { controller: string; member: string }): Instruction {
  return ix("office_add_member", [RS(p.controller), W(officeOf(p))], (w) => w.pubkey(p.member), [], p);
}
export function officeSetShareInstruction(p: OfficeBase & { controller: string; member: string; shareBps: number }): Instruction {
  if (!Number.isInteger(p.shareBps) || p.shareBps < 0 || p.shareBps > 10_000) throw new RangeError("shareBps is 0..=10000 (ShareSum)");
  return ix("office_set_share", [RS(p.controller), W(officeOf(p))], (w) => w.pubkey(p.member).u16(p.shareBps), [], p);
}
function leaveAccounts(signer: string, member: string, office: string, memberQuoteAta: string, q: QuoteCtx): AccountMeta[] {
  const tp = q.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  return [WS(signer), W(office), R(member), R(q.quoteMint), W(officeQuoteVault(office, q.quoteMint, tp)), W(memberQuoteAta), R(tp), R(TOKEN_2022_PROGRAM_ID), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID)];
}

function leaveRest(office: string, member: string, positions: readonly OfficeLeavePosition[] = [], q: QuoteCtx): AccountMeta[] {
  return [
    ...positions.flatMap((l) => [R(l.launch), R(l.baseMint), W(l.poolBaseAta ?? officeBaseVault(office, l.baseMint)), W(l.memberBaseAta ?? associatedTokenAddress(member, l.baseMint, TOKEN_2022_PROGRAM_ID)), ...six(l.hookExtra, "hookExtra")]),
    ...quoteTail(q.quoteExtra),
  ];
}

export function officeRemoveMemberInstruction(p: OfficeBase & QuoteCtx & { controller: string; member: string; memberQuoteAta: string; positions?: OfficeLeavePosition[] }): Instruction {
  const office = officeOf(p);
  return ix("office_remove_member", leaveAccounts(p.controller, p.member, office, p.memberQuoteAta, p), (w) => w.pubkey(p.member), leaveRest(office, p.member, p.positions, p), p);
}
export function officeLeaveInstruction(p: OfficeBase & QuoteCtx & { member: string; memberQuoteAta: string; positions?: OfficeLeavePosition[] }): Instruction {
  const office = officeOf(p);
  return ix("office_leave", leaveAccounts(p.member, p.member, office, p.memberQuoteAta, p), none, leaveRest(office, p.member, p.positions, p), p);
}

export function officeDepositInstruction(p: OfficeBase & QuoteCtx & { member: string; memberQuoteAta: string; amount: bigint; positions?: OfficeValuePosition[] }): Instruction {
  const office = officeOf(p);
  const tp = p.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  return ix("office_deposit", [RS(p.member), W(office), R(p.quoteMint), W(p.memberQuoteAta), W(officeQuoteVault(office, p.quoteMint, tp)), R(tp)], (w) => w.u64(p.amount),
    [...valueBlock(p.positions), ...quoteTail(p.quoteExtra)], p);
}
function tradeAccounts(signer: string, office: string, l: OfficeLaunchAccounts, q: QuoteCtx): AccountMeta[] {
  const tp = q.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  return [WS(signer), W(office), W(l.launch), R(l.baseMint), R(q.quoteMint), W(l.tokenVault), W(l.quoteVault), W(l.poolBaseAta ?? officeBaseVault(office, l.baseMint)), W(officeQuoteVault(office, q.quoteMint, tp)),
    R(TOKEN_2022_PROGRAM_ID), R(tp), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID)];
}

export function officeBuyInstruction(p: OfficeBase & QuoteCtx & { member: string; launch: OfficeLaunchAccounts; gross: bigint; minTokens: bigint; positions?: OfficeValuePosition[] }): Instruction {
  const office = officeOf(p);
  return ix("office_buy", tradeAccounts(p.member, office, p.launch, p), (w) => w.u64(p.gross).u64(p.minTokens),
    [...valueBlock(p.positions), ...six(p.launch.hookExtra, "hookExtra"), ...quoteTail(p.quoteExtra)], p);
}

export function officeSellInstruction(p: OfficeBase & QuoteCtx & { signer: string; launch: OfficeLaunchAccounts; buyer: string; tokens: bigint; minOut: bigint }): Instruction {
  const office = officeOf(p);
  return ix("office_sell", tradeAccounts(p.signer, office, p.launch, p), (w) => w.pubkey(p.buyer).u64(p.tokens).u64(p.minOut),
    [...six(p.launch.hookExtra, "hookExtra"), ...quoteTail(p.quoteExtra)], p);
}

export function officeProposeControllerInstruction(p: OfficeBase & { controller: string; member?: string }): Instruction {
  return ix("office_propose_controller", [RS(p.controller), W(officeOf(p))], (w) => w.pubkey(p.member ?? SYSTEM_PROGRAM_ID), [], p);
}
export function officeAcceptControllerInstruction(p: OfficeBase & { member: string }): Instruction {
  return ix("office_accept_controller", [RS(p.member), W(officeOf(p))], none, [], p);
}
export function officeProposeMergeInstruction(p: OfficeBase & { controller: string; otherOfficeId: Uint8Array | string; newController: string }): Instruction {
  return ix("office_propose_merge", [RS(p.controller), W(officeOf(p))], (w) => idArg(p.otherOfficeId)(w).pubkey(p.newController), [], p);
}

export function officeProposeMergeIntoInstruction(p: OfficeBase & { controller: string; otherOfficeId: Uint8Array | string; newController: string }): Instruction {
  return ix("office_propose_merge_into", [RS(p.controller), W(officeOf(p))], (w) => idArg(p.otherOfficeId)(w).pubkey(p.newController), [], p);
}

export function officeMergeAbsentBInstruction(p: OfficeBase & { signer: string; otherOfficeId: Uint8Array | string; otherOffice?: string }): Instruction {
  const a = officeOf(p);
  const b = p.otherOffice ?? officePda(p.otherOfficeId, pid(p))[0];
  return ix("office_merge_absent_b", [WS(p.signer), W(a), W(b), R(SYSTEM_PROGRAM_ID)], idArg(p.otherOfficeId), [], p);
}

export function officeMergeAbsentAInstruction(p: OfficeBase & QuoteCtx & { signer: string; otherOfficeId: Uint8Array | string; otherOffice?: string; bPositions?: OfficeMergePosition[] }): Instruction {
  const b = officeOf(p);
  const a = p.otherOffice ?? officePda(p.otherOfficeId, pid(p))[0];
  const tp = p.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  return ix("office_merge_absent_a", [WS(p.signer), W(a), W(b), R(p.quoteMint), W(officeQuoteVault(a, p.quoteMint, tp)), W(officeQuoteVault(b, p.quoteMint, tp)), R(tp), R(TOKEN_2022_PROGRAM_ID), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID)],
    idArg(p.otherOfficeId),
    [...quoteTail(p.quoteExtra), ...(p.bPositions ?? []).flatMap((g) => [R(g.baseMint), W(g.bAta ?? officeBaseVault(b, g.baseMint)), W(g.aAta ?? officeBaseVault(a, g.baseMint)), ...six(g.hookExtra, "hookExtra")])], p);
}

export interface OfficeMergePosition { baseMint: string; bAta?: string; aAta?: string; hookExtra: AccountMeta[] }

export function officeAcceptMergeInstruction(p: OfficeBase & QuoteCtx & { controller: string; otherOfficeId: Uint8Array | string; newController: string; otherOffice?: string; aPositions?: OfficeValuePosition[]; bPositions?: OfficeMergePosition[]; bLaunches?: OfficeValuePosition[] }): Instruction {
  const b = officeOf(p);
  const a = p.otherOffice ?? officePda(p.otherOfficeId, pid(p))[0];
  const tp = p.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  const bPos = p.bPositions ?? [];
  const bVal = p.bLaunches ?? [];
  if (bVal.length !== bPos.length) throw new RangeError("bLaunches (B's value block) and bPositions (B's transfer groups) are one per B position");
  return ix("office_accept_merge", [WS(p.controller), W(a), W(b), R(p.quoteMint), W(officeQuoteVault(a, p.quoteMint, tp)), W(officeQuoteVault(b, p.quoteMint, tp)), R(tp), R(TOKEN_2022_PROGRAM_ID), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID)],
    (w) => idArg(p.otherOfficeId)(w).pubkey(p.newController),
    [...valueBlock(p.aPositions), ...valueBlock(bVal), ...quoteTail(p.quoteExtra),
      ...bPos.flatMap((g) => [R(g.baseMint), W(g.bAta ?? officeBaseVault(b, g.baseMint)), W(g.aAta ?? officeBaseVault(a, g.baseMint)), ...six(g.hookExtra, "hookExtra")])], p);
}

export function officeMergeStepInstruction(p: OfficeBase & { signer: string; otherOfficeId: Uint8Array | string; otherOffice?: string }): Instruction {
  const a = officeOf(p);
  const b = p.otherOffice ?? officePda(p.otherOfficeId, pid(p))[0];
  return ix("office_merge_step", [WS(p.signer), W(a), W(b), R(SYSTEM_PROGRAM_ID)], none, [], p);
}
export function officeCancelMergeInstruction(p: OfficeBase & { controller: string }): Instruction {
  return ix("office_cancel_merge", [RS(p.controller), W(officeOf(p))], none, [], p);
}

export const OFFICE_VANITY_PREFIX = "CLAN";
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const PDA_MARKER = new TextEncoder().encode("ProgramDerivedAddress");
const OFFICE_SEED = new TextEncoder().encode("office");
const MAX_ADDRESS_CHARS = 44;

export function seededOfficeIdSource(seed: string): (n: number) => Uint8Array {
  const s = new TextEncoder().encode(seed);
  let counter = 0n;
  return (n) => {
    if (n > 32) throw new RangeError("at most 32 bytes at a time");
    const c = new Uint8Array(8);
    new DataView(c.buffer).setBigUint64(0, counter++, true);
    return sha256(concatBytes(s, c)).slice(0, n);
  };
}
const cryptoRandom = (n: number): Uint8Array => globalThis.crypto.getRandomValues(new Uint8Array(n));

function prefixIntervals(prefix: string): [bigint, bigint][] {
  if (prefix[0] === "1") return [];
  const top = 1n << 256n;
  const val = (t: string): bigint => [...t].reduce((n, c) => n * 58n + BigInt(B58.indexOf(c)), 0n);
  const out: [bigint, bigint][] = [];
  for (let len = prefix.length; len <= MAX_ADDRESS_CHARS; len++) {
    const lo = val(prefix + "1".repeat(len - prefix.length));
    const hi = val(prefix + "z".repeat(len - prefix.length));
    if (lo < top) out.push([lo, hi < top ? hi : top - 1n]);
  }
  return out;
}

export interface OfficeVanityResult {

  officeId: Uint8Array;

  office: string;
  bump: number;

  tries: number;
}

export function findOfficeIdWithPrefix(o: { prefix?: string; random?: (bytes: number) => Uint8Array; maxTries?: number; programId?: string } = {}): OfficeVanityResult {
  const prefix = o.prefix ?? OFFICE_VANITY_PREFIX;
  if (prefix.length < 1 || prefix.length > 8 || [...prefix].some((c) => !B58.includes(c))) throw new RangeError("prefix is 1..=8 base58 characters (no 0, O, I, l)");
  const maxTries = o.maxTries ?? 100_000_000;
  if (!Number.isInteger(maxTries) || maxTries < 1) throw new RangeError("maxTries is a positive integer");
  const random = o.random ?? cryptoRandom;
  const program = o.programId ?? FLOOR_AMM_PROGRAM_ID;
  const tail = concatBytes(Uint8Array.of(255), addressBytes(program), PDA_MARKER);
  const intervals = prefixIntervals(prefix);
  for (let tries = 1; tries <= maxTries; tries++) {
    const id = random(32);
    if (id.length !== 32 || id.every((x) => x === 0)) continue;
    const h = sha256(concatBytes(OFFICE_SEED, id, tail));
    if (intervals.length > 0) {
      let n = 0n;
      for (const b of h) n = (n << 8n) | BigInt(b);
      if (!intervals.some(([lo, hi]) => n >= lo && n <= hi)) continue;
    }
    if (isOnCurve(h)) continue;
    const address = base58Encode(h);
    if (!address.startsWith(prefix)) continue;
    const [pda, bump] = officePda(id, program);
    if (pda !== address || bump !== 255) throw new Error("internal: the searched address is not the Office PDA");
    return { officeId: Uint8Array.from(id), office: pda, bump, tries };
  }
  throw new Error(`no office_id found for prefix ${prefix} within maxTries (${maxTries})`);
}
