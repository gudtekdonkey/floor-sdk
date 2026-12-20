

import { decodeAbi, encodeCall, eventTopic, hexToBytes, bytesToHex } from "../evm/abi.ts";
import type { AbiValue } from "../evm/abi.ts";
import type { EvmCall } from "../evm/floor/calls.ts";
import { ACTION_ADD, ACTION_ADD_DEAL, ACTION_ADD_DEAL_V3, ACTION_AGENCY_OFFER, ACTION_BURN_RELEASE_LOCKED, ACTION_LAUNCH_VOTE, ACTION_STACK_OFFER, ACTION_PLACE_TAIL_STACK, ACTION_PULL_TAIL_STACK, PLACE_KIND_HOLDERS, PLACE_KIND_LAUNCH, burnLocked, isAdd, tailSlotOk, tailTermsOk } from "../math/v2/teamVote.ts";
export { ACTION_ADD, ACTION_ADD_DEAL, ACTION_ADD_DEAL_V3, ACTION_AGENCY_OFFER, ACTION_BURN_RELEASE_LOCKED, ACTION_LAUNCH_VOTE, ACTION_STACK_OFFER, ACTION_PLACE_TAIL_STACK, ACTION_PULL_TAIL_STACK, isAdd };
import type { ProposalStatus, TeamProposalView } from "./teamVote.ts";

const call = (to: string, sig: string, args: AbiValue[]): EvmCall => ({ to, data: bytesToHex(encodeCall(sig, args)), value: 0n });

export const TEAM_VOTE_CALLS = {
  teamShareGive: "teamShareGive(uint256,uint8,uint8,bytes32,uint64)",
  teamPlacePush: "teamPlacePush(uint256,uint8)",
  teamVoteOpen: "teamVoteOpen(uint256,uint8)",

  teamVoteOpenAdd: "teamVoteOpenAdd(uint256,uint8,bytes32,uint8,uint256,uint16,address,uint16)",

  teamSetupClose: "teamSetupClose(uint256)",

  teamVoteOpenLaunch: "teamVoteOpenLaunch(uint256,uint256,uint8,uint64,bool)",

  teamVoteCastLaunch: "teamVoteCastLaunch(uint256,uint8,uint256)",
  teamVoteCast: "teamVoteCast(uint256,uint8,bool)",

  teamVoteAbstain: "teamVoteAbstain(uint256,uint8)",
  teamVoteHold: "teamVoteHold(uint256,uint8,bool,uint256)",
  teamVoteWithdraw: "teamVoteWithdraw(uint256,uint8)",
  teamVoteClose: "teamVoteClose(uint256,uint8)",

  teamVoteOpenBurn: "teamVoteOpenBurn(uint256,uint16)",

  teamVoteOpenOffer: "teamVoteOpenOffer(uint256,(uint64,uint64,uint8,uint16,uint32,uint64,int64,uint128,address))",

  teamVoteOpenTail: "teamVoteOpenTail(uint256,uint8,(uint128,uint128,uint64,uint16,uint16,uint16,uint16),uint8)",

  teamSetRecycle: "teamSetRecycle(uint256,bool)",
} as const;

export const PROPOSAL_VIEW_TUPLE = "(uint64,uint8,bool,address,uint64,uint64,uint64,uint64,uint64,uint64,uint64,uint64,uint64,uint16,address[10],uint32[10])";
export const TEAM_VOTE_VIEWS = {
  teamProposal: { sig: "teamProposal(uint256,uint8)", ret: [PROPOSAL_VIEW_TUPLE] },
  teamPlaces: { sig: "teamPlaces(uint256)", ret: ["uint8[10]", "uint256[10]"] },
  teamLockOf: { sig: "teamLockOf(uint256,address)", ret: ["uint128", "uint64"] },
  teamHolderVoted: { sig: "teamHolderVoted(uint256,uint8,address)", ret: ["bool"] },
  teamGateOf: { sig: "teamGateOf(uint256,address,uint8)", ret: ["uint8"] },
  teamHolderVoteOffered: { sig: "teamHolderVoteOffered(uint256)", ret: ["bool"] },

  teamRecycleOn: { sig: "teamRecycleOn(uint256)", ret: ["bool"] },
  teamBurnBps: { sig: "teamBurnBps(uint256)", ret: ["uint16"] },
  teamStackOffer: { sig: "teamStackOffer(uint256)", ret: ["(uint64,uint64,uint8,uint16,uint32,uint64,int64,uint128,address)"] },

  teamTailArgs: { sig: "teamTailArgs(uint256,uint8)", ret: ["bytes32"] },
} as const;

const place = (n: number, what: string): bigint => {
  if (!Number.isInteger(n) || n < 0 || n > 9) throw new RangeError(`${what}: place 0..9 (GiveRefused)`);
  return BigInt(n);
};

const action = (a: number, what: string): bigint => {
  if (a !== 1 && a !== 2 && a !== 3 && a !== ACTION_BURN_RELEASE_LOCKED && !isAdd(a) && a !== ACTION_LAUNCH_VOTE && a !== ACTION_STACK_OFFER && a !== ACTION_PLACE_TAIL_STACK && a !== ACTION_PULL_TAIL_STACK) throw new RangeError(`${what}: action 1 ..= 12 (BadAction)`);
  return BigInt(a);
};

const openAction = (a: number, what: string): bigint => {
  if (a !== 1 && a !== 2 && a !== 3) throw new RangeError(`${what}: action 1, 2 or 3 (BadAction: an add opens with teamVoteOpenAdd)`);
  return BigInt(a);
};

function key32(k: string | bigint): string {
  if (typeof k === "bigint") return "0x" + k.toString(16).padStart(64, "0");
  const h = k.toLowerCase().replace(/^0x/, "");
  if (h.length !== 40 && h.length !== 64) throw new RangeError("teamShareGive: toKey is an address, a 32-byte hex or a launch id");
  return "0x" + h.padStart(64, "0");
}

export function teamShareGiveCall(p: { floorAmm: string; launchId: bigint; fromPlace: number; toKind: number; toKey?: string | bigint; units: bigint }): EvmCall {
  if (![0, PLACE_KIND_HOLDERS, PLACE_KIND_LAUNCH].includes(p.toKind)) throw new RangeError("teamShareGive: toKind 0, 2 or 3");
  if (p.units <= 0n) throw new RangeError("teamShareGive: units > 0 (BadUnits)");
  if (p.toKind !== PLACE_KIND_HOLDERS && p.toKey === undefined) throw new RangeError("teamShareGive: toKey needed for a wallet or Launch place");
  const key = p.toKind === PLACE_KIND_HOLDERS ? "0x" + "00".repeat(32) : key32(p.toKey as string | bigint);
  return call(p.floorAmm, TEAM_VOTE_CALLS.teamShareGive, [p.launchId, place(p.fromPlace, "teamShareGive"), BigInt(p.toKind), key, p.units]);
}
export const teamPlacePushCall = (p: { floorAmm: string; launchId: bigint; place: number }): EvmCall => call(p.floorAmm, TEAM_VOTE_CALLS.teamPlacePush, [p.launchId, place(p.place, "teamPlacePush")]);
export const teamVoteOpenCall = (p: { floorAmm: string; launchId: bigint; action: number }): EvmCall => call(p.floorAmm, TEAM_VOTE_CALLS.teamVoteOpen, [p.launchId, openAction(p.action, "teamVoteOpen")]);

export function teamVoteOpenAddCall(p: { floorAmm: string; launchId: bigint; action: number; key: string; kind: number; amount: bigint; dealFeeBps?: number; agency?: string; agencyBps?: number }): EvmCall {
  const w = "teamVoteOpenAdd";

  if (!isAdd(p.action) || p.action === ACTION_ADD || p.action === ACTION_ADD_DEAL) throw new RangeError(`${w}: action 7 or 8 (BadAction; 5 and 6 reserved)`);
  if (p.kind !== 0 && p.kind !== 1) throw new RangeError(`${w}: kind 0 or 1 (BadArgument)`);
  if (p.amount <= 0n) throw new RangeError(`${w}: amount > 0 (NothingToDo)`);
  const fee = p.dealFeeBps ?? 0, bps = p.agencyBps ?? 0, agency = p.agency ?? "0x" + "00".repeat(20);
  if (!Number.isInteger(fee) || fee < 0 || fee > 0xffff || !Number.isInteger(bps) || bps < 0 || bps > 0xffff) throw new RangeError(`${w}: deal fee and agency bps are uint16 (BadArgument)`);
  const hasAgency = !/^0x0{40}$/i.test(agency);
  if (p.action === ACTION_AGENCY_OFFER && (p.kind !== 0 || hasAgency || bps > 3_000)) throw new RangeError(`${w}: action 8: key the agency, kind 0, agency 0, agencyBps (the cut cap) <= 3,000 (BadArgument)`);
  if (p.action === ACTION_ADD_DEAL_V3 && (bps > 3_000 || hasAgency !== bps > 0)) throw new RangeError(`${w}: action 7: agencyBps <= 3,000 and an agency iff agencyBps > 0 (BadArgument)`);
  const key = key32(p.key);
  if (/^0x0{64}$/.test(key)) throw new RangeError(`${w}: key is not 0 (BadMember)`);
  return call(p.floorAmm, TEAM_VOTE_CALLS.teamVoteOpenAdd, [p.launchId, BigInt(p.action), key, BigInt(p.kind), p.amount, BigInt(fee), agency, BigInt(bps)]);
}

export const teamSetupCloseCall = (p: { floorAmm: string; launchId: bigint }): EvmCall => call(p.floorAmm, TEAM_VOTE_CALLS.teamSetupClose, [p.launchId]);

export function teamVoteOpenLaunchCall(p: { floorAmm: string; launchId: bigint; targetId: bigint; targetAction: number; targetNonce: bigint; yes: boolean }): EvmCall {
  const w = "teamVoteOpenLaunch";
  if (p.targetId === p.launchId) throw new RangeError(`${w}: the target is another launch (BadArgument)`);
  if (!Number.isInteger(p.targetAction) || p.targetAction < 1 || p.targetAction > 255) throw new RangeError(`${w}: targetAction 1..255 (BadArgument)`);
  if (p.targetNonce <= 0n || p.targetNonce >= 1n << 64n) throw new RangeError(`${w}: targetNonce a non-zero uint64 (BadArgument)`);
  return call(p.floorAmm, TEAM_VOTE_CALLS.teamVoteOpenLaunch, [p.launchId, p.targetId, BigInt(p.targetAction), p.targetNonce, p.yes]);
}

export const teamVoteCastLaunchCall = (p: { floorAmm: string; targetId: bigint; action: number; voterId: bigint }): EvmCall =>
  call(p.floorAmm, TEAM_VOTE_CALLS.teamVoteCastLaunch, [p.targetId, action(p.action, "teamVoteCastLaunch"), p.voterId]);
export const teamVoteCastCall = (p: { floorAmm: string; launchId: bigint; action: number; yes: boolean }): EvmCall => call(p.floorAmm, TEAM_VOTE_CALLS.teamVoteCast, [p.launchId, action(p.action, "teamVoteCast"), p.yes]);

export const teamVoteAbstainCall = (p: { floorAmm: string; launchId: bigint; action: number }): EvmCall => call(p.floorAmm, TEAM_VOTE_CALLS.teamVoteAbstain, [p.launchId, action(p.action, "teamVoteAbstain")]);

export function teamVoteHoldCall(p: { floorAmm: string; launchId: bigint; action: number; yes: boolean; amount: bigint }): EvmCall {
  if (p.amount <= 0n) throw new RangeError("teamVoteHold: amount > 0 (NothingToDo)");
  return call(p.floorAmm, TEAM_VOTE_CALLS.teamVoteHold, [p.launchId, action(p.action, "teamVoteHold"), p.yes, p.amount]);
}
export const teamVoteWithdrawCall = (p: { floorAmm: string; launchId: bigint; action: number }): EvmCall => call(p.floorAmm, TEAM_VOTE_CALLS.teamVoteWithdraw, [p.launchId, action(p.action, "teamVoteWithdraw")]);
export const teamVoteCloseCall = (p: { floorAmm: string; launchId: bigint; action: number }): EvmCall => call(p.floorAmm, TEAM_VOTE_CALLS.teamVoteClose, [p.launchId, action(p.action, "teamVoteClose")]);

export interface EvmStackOffer { nonce: bigint; amount: bigint; mode: number; discountBps: number; lockSecs: number; minFill: bigint; expiresAt: bigint; priceX64: bigint; buyer: string }
const offerTuple = (o: EvmStackOffer): AbiValue[] => [o.nonce, o.amount, BigInt(o.mode), BigInt(o.discountBps), BigInt(o.lockSecs), o.minFill, o.expiresAt, o.priceX64, o.buyer];

export function teamVoteOpenBurnCall(p: { floorAmm: string; launchId: bigint; bps: number }): EvmCall {
  if (burnLocked(0n, p.bps) === null) throw new RangeError("teamVoteOpenBurn: bps 1 ..= 10,000 (BadAction)");
  return call(p.floorAmm, TEAM_VOTE_CALLS.teamVoteOpenBurn, [p.launchId, BigInt(p.bps)]);
}

export function teamVoteOpenOfferCall(p: { floorAmm: string; launchId: bigint; offer: EvmStackOffer }): EvmCall {
  if (p.offer.amount <= 0n) throw new RangeError("teamVoteOpenOffer: amount > 0 (BadAction)");
  if (/^0x0{40}$/i.test(p.offer.buyer)) throw new RangeError("teamVoteOpenOffer: buyer is not 0 (BadAction)");
  return call(p.floorAmm, TEAM_VOTE_CALLS.teamVoteOpenOffer, [p.launchId, offerTuple(p.offer)]);
}

export interface EvmTailPlace { lo: bigint; hi: bigint; tokens: bigint; teamBps: number; holdersBps: number; fBps: number; ckBps: number }
const tailTuple = (a: EvmTailPlace): AbiValue[] => [a.lo, a.hi, a.tokens, BigInt(a.teamBps), BigInt(a.holdersBps), BigInt(a.fBps), BigInt(a.ckBps)];
const ZERO_TAIL: EvmTailPlace = { lo: 0n, hi: 0n, tokens: 0n, teamBps: 0, holdersBps: 0, fBps: 0, ckBps: 0 };

export function teamVoteOpenPlaceTailCall(p: { floorAmm: string; launchId: bigint; tail: EvmTailPlace }): EvmCall {
  const t = p.tail;
  if (!tailTermsOk([t.teamBps, t.holdersBps, t.fBps, t.ckBps])) throw new RangeError("teamVoteOpenTail: terms sum to 10,000 (BadAction)");
  return call(p.floorAmm, TEAM_VOTE_CALLS.teamVoteOpenTail, [p.launchId, BigInt(ACTION_PLACE_TAIL_STACK), tailTuple(t), 0n]);
}

export function teamVoteOpenPullTailCall(p: { floorAmm: string; launchId: bigint; id: number }): EvmCall {
  if (!tailSlotOk(p.id)) throw new RangeError("teamVoteOpenTail: slot 0 ..= 3 (BadAction)");
  return call(p.floorAmm, TEAM_VOTE_CALLS.teamVoteOpenTail, [p.launchId, BigInt(ACTION_PULL_TAIL_STACK), tailTuple(ZERO_TAIL), BigInt(p.id)]);
}

export const teamSetRecycleCall = (p: { floorAmm: string; launchId: bigint; on: boolean }): EvmCall => call(p.floorAmm, TEAM_VOTE_CALLS.teamSetRecycle, [p.launchId, p.on]);
export const teamRecycleOnCall = (floorAmm: string, launchId: bigint): EvmCall => call(floorAmm, TEAM_VOTE_VIEWS.teamRecycleOn.sig, [launchId]);
export const decodeTeamRecycleOn = (data: string | Uint8Array): boolean => decodeAbi(["bool"], typeof data === "string" ? hexToBytes(data) : data)[0] as boolean;

export const teamProposalCall = (floorAmm: string, launchId: bigint, a: number): EvmCall => call(floorAmm, TEAM_VOTE_VIEWS.teamProposal.sig, [launchId, action(a, "teamProposal")]);
export const teamGateOfCall = (floorAmm: string, launchId: bigint, wallet: string, a: number): EvmCall => call(floorAmm, TEAM_VOTE_VIEWS.teamGateOf.sig, [launchId, wallet, action(a, "teamGateOf")]);

const STATUS: readonly ProposalStatus[] = ["none", "open", "passed", "failed", "withdrawn", "spent"];

export function decodeTeamProposalReturn(launchId: bigint, actionN: number, data: string | Uint8Array): TeamProposalView {
  const [t] = decodeAbi([...TEAM_VOTE_VIEWS.teamProposal.ret], typeof data === "string" ? hexToBytes(data) : data) as AbiValue[][];
  const cast = Number(t[13]);
  const state = Number(t[1]);
  if (state > 5) throw new RangeError(`teamProposal: state ${state}`);
  return {
    id: `${launchId}:${actionN}`, action: actionN, nonce: t[0] as bigint, status: STATUS[state], proposer: t[3] as string,
    openedAt: t[4] as bigint, expiresAt: t[5] as bigint, keys: (t[14] as AbiValue[]).map((x) => x as string), weights: (t[15] as AbiValue[]).map((x) => Number(x)),
    cast: Array.from({ length: 10 }, (_, i) => (cast >> i & 1) === 1), yesCast: null,
    membersYes: t[8] as bigint, membersNo: t[9] as bigint, membersTotal: t[10] as bigint,
    holdersWeight: t[7] as bigint, circ: t[6] as bigint, holdersYes: t[11] as bigint, holdersNo: t[12] as bigint,
  };
}

export const TEAM_VOTE_HOP_ERRORS = {

  TeamAddMismatch: "TeamAddMismatch()",
} as const;

export const TEAM_VOTE_EVM_EVENTS = {

  TeamAddProposed: { sig: "TeamAddProposed(uint256,uint8,uint64,bytes32,uint8,uint256,uint16,address,uint16)", indexed: ["launchId"], names: ["launchId", "action", "nonce", "key", "kind", "amount", "dealFeeBps", "agency", "agencyBps"] },
  TeamShareGiven: { sig: "TeamShareGiven(uint256,uint8,uint8,uint8,bytes32,uint64,uint64,uint64)", indexed: ["launchId"], names: ["launchId", "fromIndex", "toIndex", "toKind", "toKey", "units", "fromPaid", "toPaid"] },
  TeamSharePushed: { sig: "TeamSharePushed(uint256,uint8,uint8,uint256,uint256)", indexed: ["launchId"], names: ["launchId", "index", "toKind", "to", "amount"] },
  TeamShareReceived: { sig: "TeamShareReceived(uint256,uint256,uint8,uint256,uint256)", indexed: ["launchId", "fromLaunch"], names: ["launchId", "fromLaunch", "fromIndex", "amount", "creatorRef"] },
  TeamProposalOpened: { sig: "TeamProposalOpened(uint256,uint8,address,uint64,uint64,uint64)", indexed: ["launchId", "proposer"], names: ["launchId", "action", "proposer", "nonce", "expiresAt", "voting"] },
  TeamVoteCast: { sig: "TeamVoteCast(uint256,uint8,uint64,address,uint8,bool,uint64,uint64,uint64)", indexed: ["launchId", "voter"], names: ["launchId", "action", "nonce", "voter", "index", "yes", "weight", "yesTotal", "noTotal"] },
  TeamHolderVote: { sig: "TeamHolderVote(uint256,uint8,uint64,address,bool,uint256,uint64,uint64,uint64)", indexed: ["launchId", "wallet"], names: ["launchId", "action", "nonce", "wallet", "yes", "amount", "lockUntil", "yesTotal", "noTotal"] },
  TeamProposalPassed: { sig: "TeamProposalPassed(uint256,uint8,uint64)", indexed: ["launchId"], names: ["launchId", "action", "nonce"] },
  TeamProposalFailed: { sig: "TeamProposalFailed(uint256,uint8,uint64)", indexed: ["launchId"], names: ["launchId", "action", "nonce"] },
  TeamProposalWithdrawn: { sig: "TeamProposalWithdrawn(uint256,uint8,uint64)", indexed: ["launchId"], names: ["launchId", "action", "nonce"] },
  TeamProposalSpent: { sig: "TeamProposalSpent(uint256,uint8,uint64)", indexed: ["launchId"], names: ["launchId", "action", "nonce"] },

  TeamSetupClosed: { sig: "TeamSetupClosed(uint256,address)", indexed: ["launchId"], names: ["launchId", "by"] },

  TeamLaunchVoteProposed: { sig: "TeamLaunchVoteProposed(uint256,uint64,uint256,uint8,uint64,bool)", indexed: ["launchId"], names: ["launchId", "nonce", "target", "targetAction", "targetNonce", "yes"] },

  TeamBurnProposed: { sig: "TeamBurnProposed(uint256,uint64,uint16)", indexed: ["launchId"], names: ["launchId", "nonce", "bps"] },
  TeamStackOfferProposed: { sig: "TeamStackOfferProposed(uint256,uint64,uint64,uint64,uint8,uint128,uint16,uint32,uint64,int64,address)", indexed: ["launchId"], names: ["launchId", "nonce", "offerNonce", "amount", "mode", "priceX64", "discountBps", "lockSecs", "minFill", "expiresAt", "buyer"] },

  TeamTailPlaceProposed: { sig: "TeamTailPlaceProposed(uint256,uint64,uint128,uint128,uint64,uint16,uint16,uint16,uint16)", indexed: ["launchId"], names: ["launchId", "nonce", "lo", "hi", "tokens", "teamBps", "holdersBps", "fBps", "ckBps"] },
  TeamTailPullProposed: { sig: "TeamTailPullProposed(uint256,uint64,uint8)", indexed: ["launchId"], names: ["launchId", "nonce", "id"] },

  TeamVoteAbstained: { sig: "TeamVoteAbstained(uint256,uint8,uint64,address,uint8,uint64,uint64)", indexed: ["launchId", "voter"], names: ["launchId", "action", "nonce", "voter", "index", "weight", "voting"] },

  TeamRecycleSet: { sig: "TeamRecycleSet(uint256,bool)", indexed: ["launchId"], names: ["launchId", "on"] },
} as const;
export type TeamVoteEvmEventName = keyof typeof TEAM_VOTE_EVM_EVENTS;
let topics: Map<string, TeamVoteEvmEventName> | undefined;
const TOPICS = (): Map<string, TeamVoteEvmEventName> => (topics ??= new Map((Object.keys(TEAM_VOTE_EVM_EVENTS) as TeamVoteEvmEventName[]).map((k) => [eventTopic(TEAM_VOTE_EVM_EVENTS[k].sig), k])));
export const teamVoteEvmEventTopic = (name: TeamVoteEvmEventName): string => eventTopic(TEAM_VOTE_EVM_EVENTS[name].sig);

export function decodeTeamVoteEvmLog(log: { topics: readonly string[]; data: string }): { name: TeamVoteEvmEventName; fields: Record<string, AbiValue> } | null {
  const name = TOPICS().get((log.topics[0] ?? "").toLowerCase());
  if (!name) return null;
  const ev = TEAM_VOTE_EVM_EVENTS[name];
  const types = ev.sig.slice(ev.sig.indexOf("(") + 1, -1).split(",");
  const idx = new Set<string>(ev.indexed);
  if (log.topics.length !== 1 + idx.size) throw new RangeError(`${name}: ${log.topics.length - 1} indexed topics, want ${idx.size}`);
  const fields: Record<string, AbiValue> = {};
  let t = 1;
  const bt: string[] = [], bn: string[] = [];
  ev.names.forEach((n, i) => {
    if (idx.has(n)) fields[n] = decodeAbi([types[i]], hexToBytes(log.topics[t++]))[0];
    else (bt.push(types[i]), bn.push(n));
  });
  decodeAbi(bt, log.data).forEach((v, i) => (fields[bn[i]] = v));
  return { name, fields };
}
