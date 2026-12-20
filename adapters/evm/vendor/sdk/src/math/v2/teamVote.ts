

import { fail } from "../index.ts";
import { creatorLegsOg } from "./fees.ts";
import { MAX_MEMBERS, WEIGHT_ONE, splitMembersV2 } from "./team.ts";
import { U64_MAX, U128_MAX } from "./wide.ts";

export { BAR_PCT } from "./vote.ts";
import { BAR_PCT } from "./vote.ts";
export const HOLDER_QUORUM_PCT = 10n;
export const LOCK_SECS = 604_800n;
export { PROPOSAL_SECS, expiresAt, live } from "./vote.ts";
import { PROPOSAL_SECS, expiresAt, live } from "./vote.ts";
export const UNITS_WHOLE = WEIGHT_ONE;

export const MEMBER_IN = 2;
export const KIND_WALLET = 0;
export const PLACE_KIND_WALLET = 0;
export const PLACE_KIND_AGENCY = 1;
export const PLACE_KIND_HOLDERS = 2;
export const PLACE_KIND_LAUNCH = 3;
export const PLACE_KIND_OFFICE = 4;

export const ACTION_RELEASE_STACK = 1;
export const ACTION_RECYCLE_ON = 2;
export const ACTION_RECYCLE_OFF = 3;

export const ACTION_BURN_RELEASE_LOCKED = 4;

export const ACTION_STACK_OFFER = 10;

export const ACTION_PLACE_TAIL_STACK = 11;

export const ACTION_PULL_TAIL_STACK = 12;

export const ACTION_KOL_DEAL = 13;

export const ACTION_OFFER_ANSWER = 14;

export const perSubject = (action: number): boolean => action === ACTION_KOL_DEAL;

export const proposalSubject = (action: number, dealId: bigint): bigint => (perSubject(action) ? U64_MAX & dealId : 0n);
export const TAIL_SLOT_MAX = 3;
export const TAIL_TERMS_SUM = 10_000;

export const tailTermsOk = (terms: readonly number[]): boolean =>
  terms.length === 4 && terms.every((t) => Number.isInteger(t) && t >= 0 && t <= 0xffff) && terms.reduce((a, b) => a + b, 0) === TAIL_TERMS_SUM;

export const tailSlotOk = (id: number): boolean => Number.isInteger(id) && id >= 0 && id <= TAIL_SLOT_MAX;
export const BURN_BPS_MAX = 10_000;

export function burnLocked(locked: bigint, bps: number): bigint | null {
  if (!Number.isInteger(bps) || bps <= 0 || bps > BURN_BPS_MAX) return null;
  if (locked < 0n || locked >= 1n << 64n) throw new RangeError("burnLocked: locked is u64");
  return (locked * BigInt(bps)) / BigInt(BURN_BPS_MAX);
}
const sat = (a: bigint, b: bigint): bigint => (a > b ? a - b : 0n);

export const quorumCirc = (circ: bigint, lockedLot: bigint, lockedForBuyers: bigint): bigint => sat(sat(circ, lockedLot), lockedForBuyers);

export const RECYCLE_TEAM_ON = 0x80;

export const sellRecycle = (byte: number): number => ((byte & RECYCLE_TEAM_ON) !== 0 && (byte & 0x7f) === 2 ? 2 : 0);

export const withChainSwitch = (byte: number, chain: number): number => (byte & RECYCLE_TEAM_ON) | (chain & 0x7f);
export const withTeamBit = (byte: number, on: boolean): number => (on ? byte | RECYCLE_TEAM_ON : byte & 0x7f);

export const ACTION_ADD = 5;
export const ACTION_ADD_DEAL = 6;
export const ACTION_ADD_DEAL_V3 = 7;

export const ACTION_AGENCY_OFFER = 8;

export const ACTION_LAUNCH_VOTE = 9;

export const TEAM_SETUP_SECS = 900n;

export const setupOpen = (done: boolean, openedAt: bigint, now: bigint): boolean => !done && now < openedAt + TEAM_SETUP_SECS;

export const isAdd = (action: number): boolean => action === ACTION_ADD || action === ACTION_ADD_DEAL || action === ACTION_ADD_DEAL_V3 || action === ACTION_AGENCY_OFFER;

export type TeamVoteErrorCode = "BadPlace" | "BadUnits" | "Overflow";

export class TeamVoteError extends Error {
  readonly code: TeamVoteErrorCode;
  constructor(code: TeamVoteErrorCode) {
    super(`team_vote: ${code}`);
    this.name = "TeamVoteError";
    this.code = code;
  }
}
const refuse = (code: TeamVoteErrorCode): never => {
  throw new TeamVoteError(code);
};
export interface Place { state: number; kind: number; placeKind: number }
export interface Members { yes: bigint; no: bigint; total: bigint }
export interface HoldersSide { counts: boolean; yes: bigint; no: bigint; weight: bigint }
export interface TeamTally { yes: bigint; no: bigint; total: bigint }
export type TeamOutcome = "open" | "passed" | "failed";
export interface Received { refs: bigint[]; parts: bigint[]; creator: bigint; dust: bigint }

const u64 = (x: bigint): bigint => (x < 0n || x > U64_MAX ? refuse("Overflow") : x);
const arr10 = (n: number, what: string): void => {
  if (n !== MAX_MEMBERS) throw new RangeError(`${what}: ${n} entries, want ${MAX_MEMBERS}`);
};

export const clearsBar = (yes: bigint, voting: bigint): boolean => voting > 0n && yes * 100n > BAR_PCT * voting;

export const teamCannotPass = (no: bigint, voting: bigint): boolean => (voting > no ? voting - no : 0n) * 100n <= BAR_PCT * voting;

export const teamActsAlone = (w: bigint, voting: bigint): boolean => clearsBar(w, voting);

export const votes = (p: Place): boolean =>
  p.state === MEMBER_IN && p.kind === KIND_WALLET && (p.placeKind === PLACE_KIND_WALLET || p.placeKind === PLACE_KIND_AGENCY || p.placeKind === PLACE_KIND_LAUNCH || p.placeKind === PLACE_KIND_OFFICE);

export function votingWeights(places: readonly Place[], weights: readonly number[]): { weights: number[]; total: bigint } {
  arr10(places.length, "places");
  arr10(weights.length, "weights");
  const out = places.map((p, i) => (votes(p) ? weights[i] : 0));
  return { weights: out, total: out.reduce((a, w) => a + BigInt(w), 0n) };
}

export function holdersWeight(places: readonly Place[], weights: readonly number[]): bigint {
  arr10(places.length, "places");
  arr10(weights.length, "weights");
  const i = places.findIndex((p) => p.state === MEMBER_IN && p.placeKind === PLACE_KIND_HOLDERS);
  return i < 0 ? 0n : BigInt(weights[i]);
}

export const holdersCount = (yes: bigint, no: bigint, circ: bigint): boolean => yes + no > 0n && (yes + no) * 100n >= HOLDER_QUORUM_PCT * circ;

export function holdersSide(wH: bigint, yes: bigint, no: bigint, circ: bigint): HoldersSide {
  if (!holdersCount(yes, no, circ)) return { counts: false, yes: 0n, no: 0n, weight: 0n };
  const y = (wH * yes) / (yes + no);
  return { counts: true, yes: y, no: wH - y, weight: wH };
}

export function tally(m: Members, h: HoldersSide): TeamTally {
  const yes = u64(m.yes + h.yes);
  const no = u64(m.no + h.no);
  const total = u64(m.total + h.weight);
  return { yes, no, total };
}

export function teamDecide(m: Members, h: HoldersSide, wH: bigint): TeamOutcome {
  const t = tally(m, h);
  if (clearsBar(t.yes, t.total)) return "passed";

  const bestYes = (m.total > m.no ? m.total - m.no : 0n) + wH;
  const bestTotal = m.total + wH;
  return bestTotal !== 0n && bestYes * 100n > BAR_PCT * bestTotal ? "open" : "failed";
}

export function give(paid: readonly bigint[], from: number, to: number, units: bigint): bigint[] {
  arr10(paid.length, "paid");
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= MAX_MEMBERS || to >= MAX_MEMBERS || from === to) refuse("BadPlace");
  const p = paid.slice();
  if (p.every((x): boolean => x === 0n)) p[0] = UNITS_WHOLE;
  if (units <= 0n || units > p[from]) refuse("BadUnits");
  const after = p[to] + units;
  if (after > U64_MAX) refuse("Overflow");
  p[from] -= units;
  p[to] = after;
  return p;
}

export function receiveSplit(amount: bigint, weights: readonly number[], creatorPresent: readonly boolean[], og: readonly boolean[]): Received {
  arr10(weights.length, "weights");
  if (amount < 0n || amount > U128_MAX) fail("Overflow");
  const [refs, rest] = creatorLegsOg(amount, creatorPresent, og);
  if (weights.every((w) => w === 0)) return { refs, parts: Array(MAX_MEMBERS).fill(0n), creator: rest, dust: 0n };
  const [parts, dust] = splitMembersV2(rest, weights);
  return { refs, parts, creator: 0n, dust };
}

export type GroupCast = "yes" | "no" | "abstain";

export const isGroupPlace = (placeKind: number): boolean => placeKind === PLACE_KIND_LAUNCH;

export const groupLead = (inner: TeamTally): GroupCast => (inner.yes > inner.no ? "yes" : inner.yes < inner.no ? "no" : "abstain");

export const teamGroupCast = (lead: GroupCast, sideYes: boolean): GroupCast => (lead === "abstain" ? "abstain" : (lead === "yes") === sideYes ? "yes" : "no");

export function teamAbstain(m: Members, w: bigint): Members {
  const cast = m.yes + m.no;
  const left = m.total > cast ? m.total - cast : 0n;
  if (w < 0n || w > left) refuse("BadUnits");
  return { yes: m.yes, no: m.no, total: m.total - w };
}
export function lockAfterVote(locked: bigint, until: bigint, amount: bigint, now: bigint): [bigint, bigint] {
  const cur = until > now ? locked : 0n;
  const end = now + LOCK_SECS > U64_MAX ? U64_MAX : now + LOCK_SECS;
  return [cur > amount ? cur : amount, until > end ? until : end];
}

export const liveLocked = (locked: bigint, until: bigint, now: bigint): bigint => (until > now ? locked : 0n);
