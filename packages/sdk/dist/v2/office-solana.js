

import { R, RS, W, WS, instructionDiscriminator } from "../solana/instruction.js";

import { Writer } from "../solana/floor/borsh.js";
import { ASSOCIATED_TOKEN_PROGRAM_ID, SYSTEM_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, associatedTokenAddress, findProgramAddress } from "../solana/pda.js";

import { FLOOR_AMM_PROGRAM_ID, floorEventAuthorityPda, quoteEntryPda } from "../solana/floor/program.js";
import { hexToBytes } from "../evm/abi.js";

const pid = (c      )         => c?.programId ?? FLOOR_AMM_PROGRAM_ID;

export const officePda = (officeId                     , p = FLOOR_AMM_PROGRAM_ID)      => findProgramAddress(["office", idBytes(officeId)], p);

export const officeQuoteVault = (office        , quoteMint        , quoteTokenProgram = TOKEN_PROGRAM_ID)         => associatedTokenAddress(office, quoteMint, quoteTokenProgram);

export const officeBaseVault = (office        , baseMint        )         => associatedTokenAddress(office, baseMint, TOKEN_2022_PROGRAM_ID);

function idBytes(id                     )             {
  const b = typeof id === "string" ? hexToBytes(id) : id;
  if (b.length !== 32) throw new RangeError("office_id is 32 bytes");
  if (b.every((x) => x === 0)) throw new RangeError("office_id is non-zero (OfficeExists)");
  return b;
}

                                                                                               

const HOOK_EXTRAS = 6;
const six = (x               , what        )                => {
  if (x.length !== HOOK_EXTRAS) throw new RangeError(`${what}: the hook takes exactly ${HOOK_EXTRAS} extra accounts`);
  return x;
};
const valueBlock = (ps                                 = [])                => ps.flatMap((l) => [R(l.launch), R(l.baseMint)]);

const quoteTail = (q                )                => (q === undefined ? [] : six(q, "quoteExtra"));

function ix(name        , accounts               , args                       , rest               , c      )              {
  const w = args(new Writer().bytes(instructionDiscriminator(name)));
  return { programAddress: pid(c), accounts: [...accounts, R(floorEventAuthorityPda(pid(c))[0]), R(pid(c)), ...rest], data: w.done() };
}
const none = (w        )         => w;
const idArg = (id                     ) => (w        )         => w.bytes(idBytes(id));

const officeOf = (p            )         => p.office ?? officePda(p.officeId, pid(p))[0];

export function officeOpenInstruction(p                                                                                )              {
  const office = officeOf(p);
  const tp = p.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  return ix("office_open", [WS(p.signer), W(office), R(p.quoteMint), R(quoteEntryPda(p.quoteMint, pid(p))[0]), W(officeQuoteVault(office, p.quoteMint, tp)), R(tp), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID)],
    (w) => idArg(p.officeId)(w), [], p);
}
export function officeAddMemberInstruction(p                                                     )              {
  return ix("office_add_member", [RS(p.controller), W(officeOf(p))], (w) => w.pubkey(p.member), [], p);
}
export function officeSetShareInstruction(p                                                                       )              {
  if (!Number.isInteger(p.shareBps) || p.shareBps < 0 || p.shareBps > 10_000) throw new RangeError("shareBps is 0..=10000 (ShareSum)");
  return ix("office_set_share", [RS(p.controller), W(officeOf(p))], (w) => w.pubkey(p.member).u16(p.shareBps), [], p);
}
function leaveAccounts(signer        , member        , office        , memberQuoteAta        , q          )                {
  const tp = q.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  return [WS(signer), W(office), R(member), R(q.quoteMint), W(officeQuoteVault(office, q.quoteMint, tp)), W(memberQuoteAta), R(tp), R(TOKEN_2022_PROGRAM_ID), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID)];
}

function leaveRest(office        , member        , positions                                 = [], q          )                {
  return [
    ...positions.flatMap((l) => [R(l.launch), R(l.baseMint), W(l.poolBaseAta ?? officeBaseVault(office, l.baseMint)), W(l.memberBaseAta ?? associatedTokenAddress(member, l.baseMint, TOKEN_2022_PROGRAM_ID)), ...six(l.hookExtra, "hookExtra")]),
    ...quoteTail(q.quoteExtra),
  ];
}

export function officeRemoveMemberInstruction(p                                                                                                                           )              {
  const office = officeOf(p);
  return ix("office_remove_member", leaveAccounts(p.controller, p.member, office, p.memberQuoteAta, p), (w) => w.pubkey(p.member), leaveRest(office, p.member, p.positions, p), p);
}
export function officeLeaveInstruction(p                                                                                                       )              {
  const office = officeOf(p);
  return ix("office_leave", leaveAccounts(p.member, p.member, office, p.memberQuoteAta, p), none, leaveRest(office, p.member, p.positions, p), p);
}

export function officeDepositInstruction(p                                                                                                                       )              {
  const office = officeOf(p);
  const tp = p.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  return ix("office_deposit", [RS(p.member), W(office), R(p.quoteMint), W(p.memberQuoteAta), W(officeQuoteVault(office, p.quoteMint, tp)), R(tp)], (w) => w.u64(p.amount),
    [...valueBlock(p.positions), ...quoteTail(p.quoteExtra)], p);
}
function tradeAccounts(signer        , office        , l                      , q          )                {
  const tp = q.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  return [WS(signer), W(office), W(l.launch), R(l.baseMint), R(q.quoteMint), W(l.tokenVault), W(l.quoteVault), W(l.poolBaseAta ?? officeBaseVault(office, l.baseMint)), W(officeQuoteVault(office, q.quoteMint, tp)),
    R(TOKEN_2022_PROGRAM_ID), R(tp), R(ASSOCIATED_TOKEN_PROGRAM_ID), R(SYSTEM_PROGRAM_ID)];
}

export function officeBuyInstruction(p                                                                                                                                               )              {
  const office = officeOf(p);
  return ix("office_buy", tradeAccounts(p.member, office, p.launch, p), (w) => w.u64(p.gross).u64(p.minTokens),
    [...valueBlock(p.positions), ...six(p.launch.hookExtra, "hookExtra"), ...quoteTail(p.quoteExtra)], p);
}

export function officeSellInstruction(p                                                                                                                         )              {
  const office = officeOf(p);
  return ix("office_sell", tradeAccounts(p.signer, office, p.launch, p), (w) => w.pubkey(p.buyer).u64(p.tokens).u64(p.minOut),
    [...six(p.launch.hookExtra, "hookExtra"), ...quoteTail(p.quoteExtra)], p);
}

export function officeProposeControllerInstruction(p                                                      )              {
  return ix("office_propose_controller", [RS(p.controller), W(officeOf(p))], (w) => w.pubkey(p.member ?? SYSTEM_PROGRAM_ID), [], p);
}
export function officeAcceptControllerInstruction(p                                 )              {
  return ix("office_accept_controller", [RS(p.member), W(officeOf(p))], none, [], p);
}
export function officeProposeMergeInstruction(p                                                                                                )              {
  return ix("office_propose_merge", [RS(p.controller), W(officeOf(p))], (w) => idArg(p.otherOfficeId)(w).pubkey(p.newController), [], p);
}

export function officeAcceptMergeInstruction(p                                                                                                                                                                                                                                            )              {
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

export function officeMergeStepInstruction(p                                                                                           )              {
  const a = officeOf(p);
  const b = p.otherOffice ?? officePda(p.otherOfficeId, pid(p))[0];
  return ix("office_merge_step", [WS(p.signer), W(a), W(b), R(SYSTEM_PROGRAM_ID)], none, [], p);
}
export function officeCancelMergeInstruction(p                                     )              {
  return ix("office_cancel_merge", [RS(p.controller), W(officeOf(p))], none, [], p);
}
