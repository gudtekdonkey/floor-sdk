

import { checksumAddress, decodeAbi, encodeAbi, encodeCall, eventTopic, functionSelector, hexToBytes, bytesToHex } from "../evm/abi.ts";
import { keccak256 } from "../evm/keccak.ts";
import type { AbiValue } from "../evm/abi.ts";
import { claimCall } from "../evm/floor/calls.ts";
import type { EvmCall } from "../evm/floor/calls.ts";
import { BIDS_MAX, RANGES_MAX, cloneBook, emptyRange } from "../math/v2/book.ts";
import type { Book, Range } from "../math/v2/book.ts";
import { buy, buyTs } from "../math/v2/trade.ts";
import { TS_MAX, cloneOverlay, emptyOverlay } from "../math/v2/tail_stack.ts";
import type { Overlay } from "../math/v2/tail_stack.ts";
import type { BookBuy } from "../math/v2/trade.ts";
import type { SplitRow } from "../math/v2/split.ts";
import type { Supply } from "../math/v2/supply.ts";
import { evmSignature } from "../generated/index.ts";
import { CLAIM_BITS, CLAIM_KNOWN_MASKS } from "../generated/index.ts";
import { slotMemberKeyEvm } from "./tx/evm.ts";
import type { SlotMemberEvm } from "./tx/evm.ts";
import { EVM_EVENT_SCHEMAS } from "../abi/evm.gen.ts";
import { V2_EVENT_FIELD_NAMES } from "../abi/evm-event-names.ts";
import { INVITE_LOG_EVENTS, OFFER_LOG_EVENTS, decodeLogBy } from "./offerEvm.ts";
import type { HopLogSchema } from "./offerEvm.ts";
import { TEAM_VOTE_EVM_EVENTS } from "./teamVoteEvm.ts";

export const CLAIM_HOLDER_EVM = CLAIM_BITS.evm.holder;

export const CLAIM_KNOWN_V2_EVM = CLAIM_KNOWN_MASKS.evm.v2;

const CLAIM_PER_LAUNCH_V2 = CLAIM_HOLDER_EVM | CLAIM_BITS.evm.agency;

const BOOK_RANGE = "(uint128,uint128,uint64,uint64,uint64,uint128,uint16,uint16,uint8,uint8)";

const LAUNCH_BOOK = `(uint128,uint128,uint128,uint128[],uint8,${BOOK_RANGE}[48],uint128,uint64,uint64[],uint128[],uint8,uint8,uint128[],uint128[],uint128,uint64,bool,uint32[5],uint128,uint64,bool,uint32)`;

const BUY_OUT = "(uint256,uint256,uint256,uint128,uint8,bool,bool)";

const TS_TERMS = "(uint256,uint256,uint256,uint256)";
const TS_OVERLAY = `(uint256,uint256,uint256,(uint256,uint256,uint256,uint256,uint256,uint256,${TS_TERMS})[4],(uint256,uint256)[4],(uint256,uint256,uint256,uint256,uint256,uint256,uint256)[4])`;

export const V2_VIEWS = {
  launchBook: { sig: evmSignature("launchBook"), ret: [LAUNCH_BOOK] },

  tailStacks: { sig: evmSignature("tailStacks"), ret: [TS_OVERLAY] },
  launchMilestones: { sig: evmSignature("launchMilestones"), ret: ["(uint128[4],uint128[4])"] },

  simBuy: { sig: evmSignature("simBuy"), ret: [BUY_OUT] },
  holderPositionOf: { sig: "holderPositionOf(uint256,address)", ret: ["(bool,uint64,uint64,uint128,uint128,bool)"] },
  holderBook: { sig: evmSignature("holderBook"), ret: ["(uint128,uint64,uint64,uint128,uint128)"] },
  circulatingOf: { sig: evmSignature("circulatingOf"), ret: ["uint256", "uint256", "uint256"] },

  launchState: { sig: evmSignature("launchState"), ret: ["(address,address,address,uint8,uint32,bytes32,bool,uint64,uint64,uint64,uint256,uint256,uint256,uint256,uint256,uint256,uint256,uint256,uint16)"] },

  launchPricesE36: { sig: evmSignature("launchPricesE36"), ret: ["uint256", "uint256", "uint256"] },

  bidMoney: { sig: evmSignature("bidMoney"), ret: ["uint256"] },

  teamShareOf: { sig: evmSignature("teamShareOf"), ret: ["uint256", "uint256", "uint64"] },

  launchFeeCurve: { sig: evmSignature("launchFeeCurve"), ret: ["(uint32[5],uint128,uint128)"] },

  teamSlotOf: { sig: evmSignature("teamSlotOf"), ret: ["(uint64[10],uint32[10],uint64[10],address[10],bytes32[10],uint128[10],uint64[10],address[10])"] },

  pairIdOf: { sig: evmSignature("pairIdOf"), ret: ["bytes32"] },

  launchOfPair: { sig: evmSignature("launchOfPair"), ret: ["uint256"] },
} as const;

export function evmPairId(floorAmm: string, launchId: bigint): string {
  return bytesToHex(keccak256(encodeAbi(["address", "uint256"], [floorAmm, launchId])));
}

export const V2_TOKEN_VIEWS = {

  positionOf: { sig: evmSignature("positionOf"), ret: ["uint64", "uint64", "uint128", "bool", "uint128"] },

  bookState: { sig: evmSignature("bookState"), ret: ["uint128", "uint64", "uint64", "uint128", "uint128"] },
  bookTotals: { sig: evmSignature("bookTotals"), ret: ["uint128", "uint128"] },

  optedIn: { sig: evmSignature("optedIn"), ret: ["bool"] },
} as const;

export const V2_CALLS = {
  creditBacking: evmSignature("creditBacking"),

  creditPlatform: evmSignature("creditPlatform"),

  placeTailStack: evmSignature("placeTailStack"),
  pullTailStack: evmSignature("pullTailStack"),
} as const;

export const V2_TOKEN_CALLS = {
  optIn: evmSignature("optIn"),
  releaseSkipped: evmSignature("releaseSkipped"),
} as const;

export const V2_DROPPED_EVM = ["setTraderListBps", "TraderListSet", "listBps"] as const;

export const V2_PENDING_EVM: Record<string, string> = {
  holderPositionOf: "not built: read the token's `positionOf` + `optedIn` (`readHolderV2`)",
  RowBands: "row error, not decoded yet", RowShares: "row error, not decoded yet", RowLength: "row error, not decoded yet",
  RowVersion: "row error, not decoded yet", RowEdges: "row error, not decoded yet", RowTail: "row error, not decoded yet",
  RowBounds: "row error, not decoded yet", RowFees: "row error, not decoded yet", RowTeam: "row error, not decoded yet",
  RowFlags: "row error, not decoded yet", RowMsClass: "row error, not decoded yet", RowNonCanonical: "row error, not decoded yet",
};

export type { EvmCall } from "../evm/floor/calls.ts";
const call = (to: string, sig: string, args: AbiValue[], value = 0n): EvmCall => ({ to, data: bytesToHex(encodeCall(sig, args)), value });

const NATIVE = "0x0000000000000000000000000000000000000000";

export function creditBackingCall(amm: string, launchId: bigint, quote: string, amount: bigint): EvmCall {
  if (amount <= 0n) throw new RangeError("creditBacking: amount must be > 0 (NothingToDo)");
  return call(amm, V2_CALLS.creditBacking, [launchId, amount], quote.toLowerCase() === NATIVE ? amount : 0n);
}

export function creditPlatformCall(amm: string, launchId: bigint, quote: string, amount: bigint, memo: Uint8Array = new Uint8Array(32)): EvmCall {
  if (amount <= 0n) throw new RangeError("creditPlatform: amount must be > 0 (NothingToDo)");
  if (memo.length !== 32) throw new RangeError("creditPlatform: the memo is 32 bytes");
  return call(amm, V2_CALLS.creditPlatform, [launchId, amount, memo], quote.toLowerCase() === NATIVE ? amount : 0n);
}

export function setDealFeeCapCall(amm: string, capBps: number): EvmCall {
  if (!Number.isInteger(capBps) || capBps < 0 || capBps > 5000) throw new RangeError("setDealFeeCap: capBps in 0..=5000");
  return call(amm, evmSignature("setDealFeeCap"), [BigInt(capBps)]);
}

export function claimV2Call(p: { floorAmm: string; wallet: string; types: number; quotes: readonly string[]; launchIds?: readonly bigint[] }): EvmCall {
  if (!Number.isInteger(p.types) || p.types <= 0 || (p.types & ~CLAIM_KNOWN_V2_EVM) !== 0) throw new RangeError("UnknownClaimType: the v2 claim takes bits 1, 2, 4, 8, 64, 128, 256, 512, 1024, 4096 (16 and 32 are reserved)");
  if ((p.types & CLAIM_PER_LAUNCH_V2) === 0) return claimCall(p);
  if ((p.launchIds ?? []).length === 0) throw new RangeError("bits 512 (holder) / 1024 (agency places) claim per launch: name the launchIds");
  if ((p.types & CLAIM_HOLDER_EVM) !== 0 && p.quotes.length === 0) throw new RangeError("bit 512 (holder) pays in each launch's quote: list them in quotes (an unlisted one is skipped)");
  const rest = p.types & ~CLAIM_PER_LAUNCH_V2;
  if (rest !== 0) claimCall({ ...p, types: rest });
  return call(p.floorAmm, evmSignature("claim"), [p.wallet, BigInt(p.types), [...(p.launchIds ?? [])], [...p.quotes]]);
}
export const optInCall = (token: string): EvmCall => call(token, V2_TOKEN_CALLS.optIn, []);
export const releaseSkippedCall = (token: string, a: string): EvmCall => call(token, V2_TOKEN_CALLS.releaseSkipped, [a]);

export function viewCall(name: keyof typeof V2_VIEWS, args: AbiValue[]): string {
  return bytesToHex(encodeCall(V2_VIEWS[name].sig, args));
}
export function tokenViewCall(name: keyof typeof V2_TOKEN_VIEWS, args: AbiValue[]): string {
  return bytesToHex(encodeCall(V2_TOKEN_VIEWS[name].sig, args));
}

const n = (v: AbiValue): number => Number(v as bigint);
const big = (v: AbiValue): bigint => v as bigint;
const bigs = (v: AbiValue): bigint[] => (v as AbiValue[]).map(big);
const nums = (v: AbiValue): number[] => (v as AbiValue[]).map(n);

export interface BookRangeV2 { sqrtA: bigint; sqrtB: bigint; tokens: bigint; askLeft: bigint; back: bigint; place: bigint; thetaBps: number; psiBps: number; kind: number; class: number }

export interface LaunchBookV2 {
  sqrtP: bigint; sqrtF: bigint; f: bigint; bandMoney: bigint[]; nRanges: number; ranges: BookRangeV2[];
  sqrtLMax: bigint; floorTokens: bigint; bandTokens: bigint[]; bandEdge: bigint[];

  nBands: number; nC: number;

  bandF: bigint[]; bandFClaim: bigint[];

  ckAtF: bigint; ckFloorTokens: bigint;

  kpot: boolean; kAtF: bigint; kFloorTokens: bigint;

  kKept?: number;
  accumulating: boolean;

  feePpm: number[];
}

export interface LaunchMsV2 { booked: bigint[]; paid: bigint[] }

export interface SimBuyV2 { tokensOut: bigint; spent: bigint; refund: bigint; sqrtAfter: bigint; steps: number; budgetHit: boolean; accumulatingNow: boolean }

export interface HolderPosV2 { matured: boolean; amount: bigint; avgTs: bigint; owed: bigint; indexSnap: bigint; skipped: boolean }
export interface HolderBookV2 { index: bigint; wMatured: bigint; wPending: bigint; carry: bigint; dust: bigint }

function one(name: keyof typeof V2_VIEWS, data: string | Uint8Array): AbiValue[] {
  return decodeAbi(V2_VIEWS[name].ret, data);
}

export function decodeLaunchBook(data: string | Uint8Array): LaunchBookV2 {

  const [t] = (() => {
    try {
      return one("launchBook", data) as AbiValue[][];
    } catch {
      return decodeAbi([LAUNCH_BOOK.replace(/,uint32\)$/, ")")], data) as AbiValue[][];
    }
  })();
  const nR = n(t[4]);
  const ranges = (t[5] as AbiValue[][]).slice(0, nR).map((r) => ({
    sqrtA: big(r[0]), sqrtB: big(r[1]), tokens: big(r[2]), askLeft: big(r[3]), back: big(r[4]), place: big(r[5]),
    thetaBps: n(r[6]), psiBps: n(r[7]), kind: n(r[8]), class: n(r[9]),
  }));
  return {
    sqrtP: big(t[0]), sqrtF: big(t[1]), f: big(t[2]), bandMoney: bigs(t[3]), nRanges: nR, ranges,
    sqrtLMax: big(t[6]), floorTokens: big(t[7]), bandTokens: bigs(t[8]), bandEdge: bigs(t[9]), nBands: n(t[10]), nC: n(t[11]),
    bandF: bigs(t[12]), bandFClaim: bigs(t[13]), ckAtF: big(t[14]), ckFloorTokens: big(t[15]), accumulating: t[16] as boolean, feePpm: nums(t[17]),
    kAtF: big(t[18]), kFloorTokens: big(t[19]), kpot: t[20] as boolean,
    ...(t.length > 21 && n(t[21]) !== 0 && { kKept: n(t[21]) }),
  };
}
export function decodeSimBuy(data: string | Uint8Array): SimBuyV2 {
  const [t] = one("simBuy", data) as AbiValue[][];
  return { tokensOut: big(t[0]), spent: big(t[1]), refund: big(t[2]), sqrtAfter: big(t[3]), steps: n(t[4]), budgetHit: t[5] as boolean, accumulatingNow: t[6] as boolean };
}

export function decodeLaunchStateSupply(data: string | Uint8Array): { accumulating: boolean; supply: bigint; sOut: bigint } {
  const [t] = one("launchState", data) as AbiValue[][];
  return { accumulating: t[6] as boolean, supply: big(t[10]), sOut: big(t[11]) };
}
export const decodeBidMoney = (data: string | Uint8Array): bigint => big(one("bidMoney", data)[0]);
export const decodeOptedIn = (data: string | Uint8Array): boolean => decodeAbi(V2_TOKEN_VIEWS.optedIn.ret, data)[0] as boolean;
export function decodeLaunchMilestones(data: string | Uint8Array): LaunchMsV2 {
  const [t] = one("launchMilestones", data) as AbiValue[][];
  return { booked: bigs(t[0]), paid: bigs(t[1]) };
}
export interface TeamShareV2 { claimable: bigint; boughtOwed: bigint; lastDay: bigint }

export interface FeeCurveViewV2 { feeStartPpm: number[]; sqrtFeeA: bigint; sqrtFeeB: bigint }
export function decodeLaunchFeeCurve(data: string | Uint8Array): FeeCurveViewV2 {
  const [t] = one("launchFeeCurve", data) as AbiValue[][];
  return { feeStartPpm: nums(t[0]), sqrtFeeA: big(t[1]), sqrtFeeB: big(t[2]) };
}

export interface TeamSlotV2 {
  members: string[];
  handles: string[];
  share: bigint[];
  weightPpb: number[];
  teamBuyPart: bigint[];
  slotOwed: bigint[];
  slotBoughtOwed: bigint[];

  wallets: string[];
}
export function decodeTeamSlotOf(data: string | Uint8Array): TeamSlotV2 {
  const [t] = one("teamSlotOf", data) as AbiValue[][];
  const strs = (v: AbiValue): string[] => (v as AbiValue[]).map((x) => x as string);
  return { teamBuyPart: bigs(t[0]), weightPpb: nums(t[1]), share: bigs(t[2]), members: strs(t[3]), handles: strs(t[4]), slotOwed: bigs(t[5]), slotBoughtOwed: bigs(t[6]), wallets: strs(t[7]) };
}
export function decodeTeamShareOf(data: string | Uint8Array): TeamShareV2 {
  const [claimable, boughtOwed, lastDay] = one("teamShareOf", data);
  return { claimable: big(claimable), boughtOwed: big(boughtOwed), lastDay: big(lastDay) };
}

export interface LaunchPricesE36 { p0E36: bigint; priceE36: bigint; floorE36: bigint }

export const launchPricesE36Call = (launchId: bigint): string => viewCall("launchPricesE36", [launchId]);
export function decodeLaunchPricesE36(data: string | Uint8Array): LaunchPricesE36 {
  const [p0, price, floor] = one("launchPricesE36", data);
  return { p0E36: big(p0), priceE36: big(price), floorE36: big(floor) };
}

export const sqrtPriceE36 = (sqrt: bigint): bigint => (sqrt * sqrt * 10n ** 42n) >> 144n;

export function launchPricesE36(b: { sqrtP: bigint; sqrtF: bigint; ranges: readonly { sqrtA: bigint }[] }): LaunchPricesE36 {
  return { p0E36: sqrtPriceE36(b.ranges[0]?.sqrtA ?? 0n), priceE36: sqrtPriceE36(b.sqrtP), floorE36: sqrtPriceE36(b.sqrtF) };
}

export function decodeHolderPositionOf(data: string | Uint8Array): HolderPosV2 {
  const [t] = one("holderPositionOf", data) as AbiValue[][];
  return { matured: t[0] as boolean, amount: big(t[1]), avgTs: big(t[2]), owed: big(t[3]), indexSnap: big(t[4]), skipped: t[5] as boolean };
}
export function decodeHolderBook(data: string | Uint8Array): HolderBookV2 {
  const [t] = one("holderBook", data) as AbiValue[][];
  return { index: big(t[0]), wMatured: big(t[1]), wPending: big(t[2]), carry: big(t[3]), dust: big(t[4]) };
}
export function decodeCirculatingOf(data: string | Uint8Array): { sCirc: bigint; sBelow: bigint; dead: bigint } {
  const [a, b, c] = one("circulatingOf", data);
  return { sCirc: big(a), sBelow: big(b), dead: big(c) };
}
export function decodeTokenPosition(data: string | Uint8Array): Omit<HolderPosV2, "skipped"> {
  const [amount, avgTs, owed, matured, indexSnap] = decodeAbi(V2_TOKEN_VIEWS.positionOf.ret, data);
  return { amount: big(amount), avgTs: big(avgTs), owed: big(owed), matured: matured as boolean, indexSnap: big(indexSnap) };
}
export function decodeTokenBookState(data: string | Uint8Array): HolderBookV2 {
  const [index, wMatured, wPending, carry, dust] = decodeAbi(V2_TOKEN_VIEWS.bookState.ret, data);
  return { index: big(index), wMatured: big(wMatured), wPending: big(wPending), carry: big(carry), dust: big(dust) };
}

type V2EventName = keyof typeof V2_EVENT_FIELD_NAMES;

export const V2_EVENTS = Object.fromEntries(
  (Object.keys(V2_EVENT_FIELD_NAMES) as V2EventName[]).map((n) => {
    const e = EVM_EVENT_SCHEMAS.find((x) => x.name === n);
    if (!e) throw new Error(`no generated schema for ${n}`);
    return [n, { sig: e.signature, indexed: e.params.filter((p) => p.indexed).length, names: V2_EVENT_FIELD_NAMES[n] }];
  }),
) as { readonly [N in V2EventName]: { readonly sig: string; readonly indexed: number; readonly names: (typeof V2_EVENT_FIELD_NAMES)[N] } };

export const V2_EVENTS_ELSEWHERE = [
  "Initialized", "LaunchCreated", "PayoutOwed", "TeamSlotOpened", "Upgraded", "Approval", "Transfer", "EIP712DomainChanged", "Claimed", "ClaimSkipped",
  "HolderWithdrawn", "PlatformWithdrawn", "PayoutClaimed", "PotsSwept", "BookRelayed" , "TeamBuyClaimed", "TeamShareBoughtClaimed", "CreatorBuyUnlocked",
  "TeamSlotMember",
  "DealFeePaid", "PlatformCredited", "TeamSlotDealFee",
  "DealEscrowOpened", "DealEscrowArmed", "DealEscrowReleased", "DealEscrowRefunded", "DealEscrowCancelAgreed", "DealEscrowCancelled",
  "DealEscrowTermsV3", "DealEscrowSplit", "DealEscrowProofSubmitted", "DealEscrowProofObjected",
  "TeamSlotAgency", "TeamSlotAgencyPaid",

  "ConfigWritten", "HandleBound", "HandleOwedMoved", "MetadataBaseSet", "NativeCreateFeeSet", "PriceUpdaterSet", "QuoteCapSet",
  "QuoteWritten", "TraderRefCleared", "TraderRefOpened", "TreasurySet",
  "DealFeeCapSet",
  "TeamProposalSpent",
  "RecycleSet", "Recycled",
  "TeamSplitSet",
  "AcceleratePausedSet",
  "AgencyPoolSettled",
] as const;

const HOP_TEAM_VOTE = ["TeamProposalOpened", "TeamProposalPassed", "TeamProposalFailed", "TeamProposalSpent", "TeamSetupClosed", "TeamShareGiven", "TeamVoteCast", "TeamVoteAbstained"] as const;
export const DEAL_HOP_EVENTS: { readonly [hop in "floorAmmOfferV2" | "floorAmmKolDealV2"]: Readonly<Record<string, HopLogSchema>> } = {
  floorAmmOfferV2: { ...INVITE_LOG_EVENTS, ...OFFER_LOG_EVENTS, ...Object.fromEntries(HOP_TEAM_VOTE.map((n) => [n, TEAM_VOTE_EVM_EVENTS[n]])) },
  floorAmmKolDealV2: { ...INVITE_LOG_EVENTS, ...OFFER_LOG_EVENTS, TeamProposalSpent: TEAM_VOTE_EVM_EVENTS.TeamProposalSpent },
};
const hopTopics = new Map<string, Map<string, string>>();

export function decodeDealHopLog(hop: keyof typeof DEAL_HOP_EVENTS, log: { topics: readonly string[]; data: string }): { name: string; fields: Record<string, AbiValue> } | null {
  const table = DEAL_HOP_EVENTS[hop];
  const topicsOf = (): Map<string, string> => {
    let m = hopTopics.get(hop);
    if (!m) hopTopics.set(hop, (m = new Map(Object.keys(table).map((n) => [eventTopic(table[n].sig), n]))));
    return m;
  };
  return decodeLogBy(table, topicsOf, log);
}

let topics: Map<string, keyof typeof V2_EVENTS> | undefined;
const TOPICS = (): Map<string, keyof typeof V2_EVENTS> =>
  (topics ??= new Map((Object.keys(V2_EVENTS) as (keyof typeof V2_EVENTS)[]).map((k) => [eventTopic(V2_EVENTS[k].sig), k])));

export const v2EventTopic = (name: keyof typeof V2_EVENTS): string => eventTopic(V2_EVENTS[name].sig);

export function decodeLogV2(log: { topics: readonly string[]; data: string }): { name: string; fields: Record<string, AbiValue> } | null {
  const name = TOPICS().get((log.topics[0] ?? "").toLowerCase());
  if (!name) return null;
  const ev = V2_EVENTS[name];
  const types = ev.sig.slice(ev.sig.indexOf("(") + 1, -1).split(/,(?![^[]*\])/);
  if (log.topics.length !== 1 + ev.indexed) throw new RangeError(`${name}: ${log.topics.length - 1} indexed topics, want ${ev.indexed}`);
  const fields: Record<string, AbiValue> = {};
  for (let i = 0; i < ev.indexed; i++) fields[ev.names[i]] = decodeAbi([types[i]], hexToBytes(log.topics[1 + i]))[0];
  const body = decodeAbi(types.slice(ev.indexed), log.data);
  body.forEach((v, i) => (fields[ev.names[ev.indexed + i]] = v));
  return { name, fields };
}

export const V2_ERRORS_EVM = [
  "RowTooManyRanges", "RowNotFeasible", "NotToken",

  "NotProgram",

  "BadMember",

  "OgFull", "OgAlreadySet",

  "AgencyCutUp", "AgencyKey", "AgencyLastKol", "AgencyNoKols", "AgencyOp", "AgencyReserve", "AgencyTeamBuyLocked", "AgencyUnits", "AgencyPlace", "AgencySeatRetired",

  "TeamVoteLocked",

  "TeamVoteNeeded", "TeamAddMismatch",

  "NothingToRelease",

  "ReleaseTooEarly", "ReleaseTooLate",

  "TeamSplitInvalid",

  "OfferWaiting", "OfferNotWaiting", "OfferWrongParty", "OfferWindow", "OfferBadWindow", "OfferLoop", "OfferPaidOut",
  "DealWaiting", "DealNotWaiting", "DealSeat", "GiveWaiting", "GiveRefused", "BadUnits", "SlotFull",

  "AlreadyVoted", "NotVoter", "ProposalExpired", "ProposalLive", "ProposalNotOpen", "TeamLaunchRefused",

  "AccelerateBurnOverCap", "AcceleratePaused",

  "LaunchpadNotBound", "OfficeKindWrong",
] as const;

export const V2_ERRORS_ARGS_EVM = ["UnknownClaimType(uint256)", "TsError(uint8)"] as const;
let errs: Map<string, string> | undefined;

export function decodeErrorV2(data: string): string | null {
  errs ??= new Map([...V2_ERRORS_EVM.map((n) => `${n}()`), ...V2_ERRORS_ARGS_EVM].map((sig) => [bytesToHex(functionSelector(sig)), sig.slice(0, sig.indexOf("("))]));
  return errs.get(data.slice(0, 10).toLowerCase()) ?? null;
}

export function bookFromEvmLaunchBook(view: LaunchBookV2, opts: { msCapPpm?: readonly number[]; curve?: FeeCurveViewV2 } = {}): Book {
  const noRow: SplitRow = { phiBps: 0, ckBps: 0, wcBps: 0, cShareBps: 0, msClass: 0, platformMsBps: 0, floorMsBps: 0 };
  return evmSettleInputsV2(view, noRow, { live: 0n, dead: 0n }, opts.msCapPpm, opts.curve).book;
}

export function evmSettleInputsV2(b: LaunchBookV2, row: SplitRow, sup: Supply, msCapPpm: readonly number[] = [], curve?: FeeCurveViewV2): { book: Book; row: SplitRow; sup: Supply } {
  if (curve && curve.feeStartPpm.length !== 5) throw new RangeError("a fee curve has 5 legs");
  const fits = (xs: readonly (bigint | number)[], what: string): void => {
    for (let i = BIDS_MAX; i < xs.length; i++) if (BigInt(xs[i]) !== 0n) throw new RangeError(`${what}[${i}] is set: the SDK's v2 math carries ${BIDS_MAX} bid segments`);
  };
  if (b.nBands > BIDS_MAX) throw new RangeError(`${b.nBands} bid segments: the SDK's v2 math carries ${BIDS_MAX}`);
  fits(b.bandMoney, "bandMoney");
  fits(b.bandTokens, "bandTokens");
  fits(b.bandF, "bandF");
  fits(b.bandFClaim, "bandFClaim");
  const pad = <T>(xs: readonly T[], len: number, z: T): T[] => Array.from({ length: len }, (_, i) => xs[i] ?? z);
  const ranges: Range[] = Array.from({ length: RANGES_MAX }, (_, i) => (b.ranges[i] ? { ...b.ranges[i], msCapPpm: msCapPpm[i] ?? 0 } : emptyRange()));
  const book: Book = {
    sqrtP: b.sqrtP, sqrtF: b.sqrtF, sqrtLMax: b.sqrtLMax, floor: b.f, floorTokens: b.floorTokens, nBands: b.nBands, nC: b.nC,
    bandEdge: pad(b.bandEdge, BIDS_MAX + 1, 0n).slice(0, BIDS_MAX + 1), bandMoney: pad(b.bandMoney, BIDS_MAX, 0n).slice(0, BIDS_MAX),
    bandTokens: pad(b.bandTokens, BIDS_MAX, 0n).slice(0, BIDS_MAX), bandF: pad(b.bandF, BIDS_MAX, 0n).slice(0, BIDS_MAX),
    bandFClaim: pad(b.bandFClaim, BIDS_MAX, 0n).slice(0, BIDS_MAX), ckAtF: b.ckAtF, ckFloorTokens: b.ckFloorTokens,
    kpot: b.kpot, kAtF: b.kAtF, kFloorTokens: b.kFloorTokens, ...(b.kKept ? { kKept: b.kKept } : {}),
    feePpm: [...b.feePpm], accumulating: b.accumulating,

    feeStartPpm: curve ? [...curve.feeStartPpm] : [0, 0, 0, 0, 0], sqrtFeeA: curve?.sqrtFeeA ?? 0n, sqrtFeeB: curve?.sqrtFeeB ?? 0n,
    nRanges: b.nRanges, ranges,
  };
  return { book, row: { ...row }, sup: { ...sup } };
}

export function quoteBuyEvmV2(
  v: { book: LaunchBookV2; row: SplitRow; sup: Supply },
  gross: bigint,
  opts: { recipient?: HolderStandingV2; msCapPpm?: readonly number[]; curve?: FeeCurveViewV2; tailStacks?: Overlay | null } = {},
): { buy: BookBuy; after: Book; holder: HolderStandingV2 | null; overlay?: Overlay } {
  const { book, row, sup } = evmSettleInputsV2(v.book, v.row, v.sup, opts.msCapPpm, opts.curve);
  const after = cloneBook(book);

  const overlay = opts.tailStacks && opts.tailStacks.n > 0 ? cloneOverlay(opts.tailStacks) : undefined;
  const r = overlay ? buyTs(after, row, sup, gross, 0n, overlay) : buy(after, row, sup, gross, 0n);
  return { buy: r, after, holder: opts.recipient ?? null, ...(overlay ? { overlay } : {}) };
}

const NEVER_COUNTED = new Set(["0x0000000000000000000000000000000000000000", "0x0000000000000000000000000000000000000001", "0x000000000000000000000000000000000000dead", "0xdead000000000000000042069420694206942069"]);

export type HolderWeightV2 = "counted" | "contract-not-opted-in" | "never-counted";
export interface HolderStandingV2 {
  weight: HolderWeightV2;

  earns: boolean;

  note: string | null;
}

export function holderStandingV2(p: { address: string; code: string; optedIn: boolean; program: string }): HolderStandingV2 {
  const a = p.address.toLowerCase();
  if (NEVER_COUNTED.has(a) || a === p.program.toLowerCase()) return { weight: "never-counted", earns: false, note: "This address never holds a holder position." };
  const hasCode = p.code !== "" && p.code !== "0x" && !/^0x0*$/.test(p.code);
  if (hasCode && !p.optedIn) {
    return { weight: "contract-not-opted-in", earns: false, note: "A contract (or a delegated wallet) earns no Holder Fee and no Holder Milestones until it calls the token's optIn() once." };
  }
  return { weight: "counted", earns: true, note: null };
}

export async function readHolderV2(
  rpc: { ethCall: (to: string, data: string) => Promise<string>; getCode: (address: string) => Promise<string> },
  p: { token: string; program: string; address: string },
): Promise<{ amount: bigint; owed: bigint; indexSnap: bigint; standing: HolderStandingV2; optIn: EvmCall | null }> {
  const [pos, opted, code] = await Promise.all([
    rpc.ethCall(p.token, tokenViewCall("positionOf", [p.address])),
    rpc.ethCall(p.token, tokenViewCall("optedIn", [p.address])),
    rpc.getCode(p.address),
  ]);
  const x = decodeTokenPosition(pos);
  const standing = holderStandingV2({ address: p.address, code, optedIn: decodeOptedIn(opted), program: p.program });
  return { amount: x.amount, owed: x.owed, indexSnap: x.indexSnap, standing, optIn: standing.weight === "contract-not-opted-in" ? optInCall(p.token) : null };
}

export const DEAL_V3_STEP = { mcap: 0, volume: 1, upfront: 2 } as const;

export const DEAL_V3_PROOF = { none: 0, waiting: 1, submitted: 2, objected: 3, resubmitted: 4 } as const;
export const DEAL_AGENCY_BPS_MAX = 3_000;
export const DEAL_PROOF_WINDOW_SECS = 86_400n;

const DEAL_TERMS_V3 = "(uint8[],uint256[],uint256[],uint8,address,uint16,int64)";
export const DEAL_V3_CALLS = {
  dealEscrowOpenV3: `dealEscrowOpenV3(uint256,address,bytes32,bool,${DEAL_TERMS_V3})`,
  dealEscrowArmV3: "dealEscrowArmV3(bytes32,uint8)",
  dealEscrowReleaseV3: "dealEscrowReleaseV3(bytes32,uint8)",
  dealEscrowSubmitProof: "dealEscrowSubmitProof(bytes32,uint8,bytes32)",
  dealEscrowObject: "dealEscrowObject(bytes32,uint8)",
  teamSlotAddDealV3: "teamSlotAddDealV3(uint256,bytes32,uint8,uint256,uint16,address,uint16)",
} as const;
export const DEAL_V3_VIEWS = {
  refVolume: { sig: "refVolume(uint256,address)", ret: ["uint256"] },
  teamSlotAgencyOf: { sig: "teamSlotAgencyOf(uint256,uint8)", ret: ["address", "uint16"] },
  dealEscrowV3Of: {
    sig: "dealEscrowV3Of(bytes32)",
    ret: ["(uint8,uint8[8],uint8[8],int64[8],bytes32[8],address,uint16,uint256,uint256)"],
  },
} as const;

export interface DealTermsV3Input {
  kinds: readonly number[];
  targets: readonly bigint[];
  amounts: readonly bigint[];

  proofMask: number;

  agency: string;
  agencyBps: number;
  expiry: bigint;
}

const stepOk = (name: string, step: number): bigint => {
  if (!Number.isInteger(step) || step < 0 || step > 7) throw new RangeError(`${name}: step in 0..8 (DealEscrowSteps)`);
  return BigInt(step);
};

export function dealEscrowOpenV3Call(p: { floorAmm: string; launchId: bigint; kol: string; ref32: Uint8Array; assetIsToken: boolean; quote: string; terms: DealTermsV3Input }): EvmCall {
  const t = p.terms;
  const n = t.kinds.length;
  if (n < 1 || n > 8 || t.targets.length !== n || t.amounts.length !== n) throw new RangeError("dealEscrowOpenV3: 1..=8 steps, one target and amount each (DealEscrowSteps)");
  if (!Number.isInteger(t.proofMask) || t.proofMask < 0 || t.proofMask >> n !== 0) throw new RangeError("dealEscrowOpenV3: proofMask bits only below n (DealEscrowSteps)");
  if (t.kinds.some((k) => k !== 0 && k !== 1 && k !== 2)) throw new RangeError("dealEscrowOpenV3: kinds are 0 (market cap), 1 (volume), 2 (up front)");
  const hasAgency = t.agency.toLowerCase() !== NATIVE;
  if (hasAgency !== (t.agencyBps !== 0) || t.agencyBps < 0 || t.agencyBps > DEAL_AGENCY_BPS_MAX) throw new RangeError("dealEscrowOpenV3: an agency needs 1..=3000 bps, none needs 0 (DealEscrowAgency)");
  if (p.ref32.length !== 32) throw new RangeError("dealEscrowOpenV3: ref32 is 32 bytes");
  const total = t.amounts.reduce((a, b) => a + b, 0n);
  const value = !p.assetIsToken && p.quote.toLowerCase() === NATIVE ? total : 0n;
  const terms: AbiValue[] = [t.kinds.map(BigInt), [...t.targets], [...t.amounts], BigInt(t.proofMask), t.agency, BigInt(t.agencyBps), t.expiry];
  return call(p.floorAmm, DEAL_V3_CALLS.dealEscrowOpenV3, [p.launchId, p.kol, p.ref32, p.assetIsToken, terms], value);
}

export const dealEscrowArmV3Call = (floorAmm: string, escrow: string, step: number): EvmCall =>
  call(floorAmm, DEAL_V3_CALLS.dealEscrowArmV3, [hexToBytes(escrow), stepOk("dealEscrowArmV3", step)]);

export const dealEscrowReleaseV3Call = (floorAmm: string, escrow: string, step: number): EvmCall =>
  call(floorAmm, DEAL_V3_CALLS.dealEscrowReleaseV3, [hexToBytes(escrow), stepOk("dealEscrowReleaseV3", step)]);

export function dealEscrowSubmitProofCall(floorAmm: string, escrow: string, step: number, proofHash: Uint8Array): EvmCall {
  if (proofHash.length !== 32) throw new RangeError("dealEscrowSubmitProof: the hash is 32 bytes");
  return call(floorAmm, DEAL_V3_CALLS.dealEscrowSubmitProof, [hexToBytes(escrow), stepOk("dealEscrowSubmitProof", step), proofHash]);
}

export const dealEscrowObjectCall = (floorAmm: string, escrow: string, step: number): EvmCall =>
  call(floorAmm, DEAL_V3_CALLS.dealEscrowObject, [hexToBytes(escrow), stepOk("dealEscrowObject", step)]);

export function teamSlotAddDealV3Call(p: { floorAmm: string; launchId: bigint; member: SlotMemberEvm; shares: bigint; dealFeeBps: number; agency: string; agencyBps: number }): EvmCall {
  if (p.shares <= 0n) throw new RangeError("teamSlotAddDealV3: shares > 0 (NothingToDo)");
  if (!Number.isInteger(p.dealFeeBps) || p.dealFeeBps < 0 || p.dealFeeBps > 0xffff) throw new RangeError("teamSlotAddDealV3: dealFeeBps is a uint16");
  const hasAgency = p.agency.toLowerCase() !== NATIVE;
  if (!Number.isInteger(p.agencyBps) || hasAgency !== (p.agencyBps !== 0) || p.agencyBps < 0 || p.agencyBps > DEAL_AGENCY_BPS_MAX) {
    throw new RangeError("teamSlotAddDealV3: an agency needs 1..=3000 bps, none needs 0 (DealEscrowAgency)");
  }
  const { key, kind } = slotMemberKeyEvm(p.member);
  return call(p.floorAmm, DEAL_V3_CALLS.teamSlotAddDealV3, [p.launchId, hexToBytes(key), BigInt(kind), p.shares, BigInt(p.dealFeeBps), p.agency, BigInt(p.agencyBps)]);
}

export const teamSlotAgencyOfData = (launchId: bigint, place: number): string => {
  if (!Number.isInteger(place) || place < 0 || place > 9) throw new RangeError("teamSlotAgencyOf: place in 0..10 (BadArgument)");
  return bytesToHex(encodeCall(DEAL_V3_VIEWS.teamSlotAgencyOf.sig, [launchId, BigInt(place)]));
};
export function decodeTeamSlotAgencyOf(data: string | Uint8Array): { agency: string; agencyBps: number } | null {
  const [a, bps] = decodeAbi(DEAL_V3_VIEWS.teamSlotAgencyOf.ret, data) as [string, bigint];
  return a.toLowerCase() === NATIVE && bps === 0n ? null : { agency: checksumAddress(a), agencyBps: Number(bps) };
}

export const refVolumeData = (launchId: bigint, referrer: string): string => bytesToHex(encodeCall(DEAL_V3_VIEWS.refVolume.sig, [launchId, referrer]));
export const dealEscrowV3OfData = (escrow: string): string => bytesToHex(encodeCall(DEAL_V3_VIEWS.dealEscrowV3Of.sig, [hexToBytes(escrow)]));
export const decodeRefVolume = (data: string | Uint8Array): bigint => decodeAbi(DEAL_V3_VIEWS.refVolume.ret, data)[0] as bigint;

export interface DealEscrowV3Read {
  version: number;
  kinds: number[];
  proof: number[];
  proofEnds: bigint[];
  proofHash: string[];
  agency: string;
  agencyBps: number;
  volAtLock: bigint;
  volumeNow: bigint;
}
export function decodeDealEscrowV3Of(data: string | Uint8Array): DealEscrowV3Read {
  const v = decodeAbi(DEAL_V3_VIEWS.dealEscrowV3Of.ret, data)[0] as AbiValue[];
  const nums = (x: AbiValue): number[] => (x as bigint[]).map(Number);
  return {
    version: Number(v[0]),
    kinds: nums(v[1]),
    proof: nums(v[2]),
    proofEnds: v[3] as bigint[],
    proofHash: (v[4] as Uint8Array[]).map((b) => (typeof b === "string" ? b : bytesToHex(b))),
    agency: checksumAddress(v[5] as string),
    agencyBps: Number(v[6]),
    volAtLock: v[7] as bigint,
    volumeNow: v[8] as bigint,
  };
}

export const DEAL_V3_EVENTS = {
  DealEscrowTermsV3: {
    sig: "DealEscrowTermsV3(uint256,bytes32,bytes32,uint8[],uint8,address,uint16,uint256)",
    indexed: ["launchId", "escrow"],
    names: ["launchId", "escrow", "ref32", "kinds", "proofMask", "agency", "agencyBps", "volAtLock"],
  },
  DealEscrowSplit: {
    sig: "DealEscrowSplit(uint256,bytes32,bytes32,uint8,uint8,address,uint256,address,uint256,address[3],uint256[3],uint256)",
    indexed: ["launchId", "escrow", "kol"],
    names: ["launchId", "escrow", "ref32", "step", "kind", "kol", "kolPart", "agency", "agencyPart", "tiers", "refs", "feeRest"],
  },
  DealEscrowProofSubmitted: {
    sig: "DealEscrowProofSubmitted(uint256,bytes32,bytes32,uint8,bytes32,uint8,int64)",
    indexed: ["launchId", "escrow"],
    names: ["launchId", "escrow", "ref32", "step", "proofHash", "state", "windowEnds"],
  },
  DealEscrowProofObjected: {
    sig: "DealEscrowProofObjected(uint256,bytes32,bytes32,uint8)",
    indexed: ["launchId", "escrow"],
    names: ["launchId", "escrow", "ref32", "step"],
  },
} as const;
export type DealV3EventName = keyof typeof DEAL_V3_EVENTS;

let dealTopics: Map<string, DealV3EventName> | undefined;
const DEAL_TOPICS = (): Map<string, DealV3EventName> =>
  (dealTopics ??= new Map((Object.keys(DEAL_V3_EVENTS) as DealV3EventName[]).map((k) => [eventTopic(DEAL_V3_EVENTS[k].sig), k])));
export const dealV3EventTopic = (name: DealV3EventName): string => eventTopic(DEAL_V3_EVENTS[name].sig);

export function decodeDealV3Log(log: { topics: readonly string[]; data: string }): { name: DealV3EventName; fields: Record<string, AbiValue> } | null {
  const name = DEAL_TOPICS().get((log.topics[0] ?? "").toLowerCase());
  if (!name) return null;
  const ev = DEAL_V3_EVENTS[name];
  const types = ev.sig.slice(ev.sig.indexOf("(") + 1, -1).split(",");
  const idx = new Set<string>(ev.indexed);
  if (log.topics.length !== 1 + idx.size) throw new RangeError(`${name}: ${log.topics.length - 1} indexed topics, want ${idx.size}`);
  const fields: Record<string, AbiValue> = {};
  let t = 1;
  const bodyTypes: string[] = [];
  const bodyNames: string[] = [];
  ev.names.forEach((n, i) => {
    if (idx.has(n)) fields[n] = decodeAbi([types[i]], hexToBytes(log.topics[t++]))[0];
    else (bodyTypes.push(types[i]), bodyNames.push(n));
  });
  decodeAbi(bodyTypes, log.data).forEach((v, i) => (fields[bodyNames[i]] = v));
  return { name, fields };
}

export function placeTailStackCall(p: { floorAmm: string; launchId: bigint; lo: bigint; hi: bigint; tokens: bigint; terms: readonly [number, number, number, number] }): EvmCall {
  if (p.launchId < 0n) throw new RangeError("placeTailStack: launchId is a uint256");
  if (p.lo < 0n || p.lo >= 1n << 128n || p.hi < 0n || p.hi >= 1n << 128n) throw new RangeError("placeTailStack: lo and hi are uint128");
  if (p.tokens <= 0n || p.tokens >= 1n << 64n) throw new RangeError("placeTailStack: tokens is a uint64 above 0 (TsError Zero)");
  for (const t of p.terms) if (!Number.isInteger(t) || t < 0 || t > 0xffff) throw new RangeError("placeTailStack: a term is a uint16 bps");
  return call(p.floorAmm, V2_CALLS.placeTailStack, [p.launchId, p.lo, p.hi, p.tokens, p.terms.map((t) => BigInt(t))]);
}

export function pullTailStackCall(p: { floorAmm: string; launchId: bigint; id: number }): EvmCall {
  if (p.launchId < 0n) throw new RangeError("pullTailStack: launchId is a uint256");
  if (!Number.isInteger(p.id) || p.id < 0 || p.id > 255) throw new RangeError("pullTailStack: id is a uint8 (the program refuses one over 3: BadArgument)");
  return call(p.floorAmm, V2_CALLS.pullTailStack, [p.launchId, BigInt(p.id)]);
}

export const EVM_TS_ERROR_NAMES = ["Zero", "Overflow", "Terms", "Locked", "Range", "OutsideTail", "BelowPrice", "BelowFloorCost", "Rate", "Full"] as const;
export const evmTsErrorName = (code: number): (typeof EVM_TS_ERROR_NAMES)[number] | null => EVM_TS_ERROR_NAMES[code - 1] ?? null;

export function decodeTailStacksEvm(data: string | Uint8Array): Overlay {
  const [t] = one("tailStacks", data) as AbiValue[][];
  const o = emptyOverlay();
  o.n = Math.min(Number(big(t[0])), TS_MAX);
  o.platformPpm = Number(big(t[1]));
  o.floorPpm = Number(big(t[2]));
  (t[3] as AbiValue[][]).forEach((r, i) => {
    const w = r[6] as AbiValue[];
    o.ranges[i] = { sqrtLo: big(r[0]), sqrtHi: big(r[1]), l: big(r[2]), placed: big(r[3]), sold: big(r[4]), sqrtSold: big(r[5]), terms: { teamBps: Number(big(w[0])), holdersBps: Number(big(w[1])), fBps: Number(big(w[2])), ckBps: Number(big(w[3])) } };
  });
  return o;
}
