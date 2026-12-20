

import {
  ACTION_RELEASE_STACK, ACTION_RECYCLE_ON, ACTION_RECYCLE_OFF, ACTION_ADD, ACTION_ADD_DEAL, ACTION_ADD_DEAL_V3, ACTION_AGENCY_OFFER, ACTION_LAUNCH_VOTE, MEMBER_IN, PLACE_KIND_HOLDERS, PLACE_KIND_LAUNCH, PLACE_KIND_OFFICE,
  teamActsAlone, teamDecide, isAdd, holdersSide, holdersWeight, live, tally, votingWeights,
} from "../math/v2/teamVote.ts";
import type { Members, TeamOutcome, Place } from "../math/v2/teamVote.ts";

export type TeamAction = typeof ACTION_RELEASE_STACK | typeof ACTION_RECYCLE_ON | typeof ACTION_RECYCLE_OFF | typeof ACTION_ADD | typeof ACTION_ADD_DEAL | typeof ACTION_ADD_DEAL_V3 | typeof ACTION_AGENCY_OFFER | typeof ACTION_LAUNCH_VOTE;
export type ProposalStatus = "none" | "open" | "passed" | "failed" | "withdrawn" | "spent";

export interface TeamPlaceView extends Place {
  key: string;

  weight: number;
}

export interface TeamAddView {
  key: string;
  kind: number;
  amount: bigint;
  dealFeeBps: number;
  agency: string | null;
  agencyBps: number;
}

export interface TeamProposalView {
  id: string;
  action: number;
  nonce: bigint;
  status: ProposalStatus;
  proposer: string;
  openedAt: bigint;
  expiresAt: bigint;

  keys: string[];
  weights: number[];

  cast: boolean[];
  yesCast: boolean[] | null;

  membersYes: bigint;
  membersNo: bigint;
  membersTotal: bigint;

  holdersWeight: bigint;
  circ: bigint;
  holdersYes: bigint;
  holdersNo: bigint;

  add?: TeamAddView | null;
}

export function proposalCount(p: TeamProposalView): { members: Members; holders: ReturnType<typeof holdersSide>; tally: ReturnType<typeof tally>; outcome: TeamOutcome } {
  const members = { yes: p.membersYes, no: p.membersNo, total: p.membersTotal };
  const holders = holdersSide(p.holdersWeight, p.holdersYes, p.holdersNo, p.circ);
  return { members, holders, tally: tally(members, holders), outcome: teamDecide(members, holders, p.holdersWeight) };
}

export const proposalLive = (p: TeamProposalView, now: bigint): boolean => p.status === "open" && live(p.expiresAt, now);

export function votingOf(places: readonly TeamPlaceView[]): { weights: number[]; total: bigint } {
  return votingWeights(places, places.map((p) => p.weight));
}

export function walletWeight(places: readonly TeamPlaceView[], wallet: string): { indexes: number[]; weight: bigint } {
  const { weights } = votingOf(places);
  const indexes = places.flatMap((p, i) => (p.key === wallet && weights[i] > 0 ? [i] : []));
  return { indexes, weight: indexes.reduce((a, i) => a + BigInt(weights[i]), 0n) };
}

export function pendingVotes(proposals: readonly TeamProposalView[], wallet: string, now: bigint): TeamProposalView[] {
  return proposals.filter((p) => proposalLive(p, now) && p.keys.some((k, i) => k === wallet && p.weights[i] > 0 && !p.cast[i]));
}

export type TeamGate = { kind: "alone" } | { kind: "proposal"; proposal: string; nonce: bigint } | { kind: "mismatch"; proposal: string; nonce: bigint } | { kind: "needs-vote" };
const zeroAgency = (a: string | null): string | null => (a === null || /^(1{32}|0x0{40})$/.test(a) ? null : a.toLowerCase());
const sameAdd = (a: TeamAddView, b: TeamAddView): boolean =>
  a.key.toLowerCase() === b.key.toLowerCase() && a.kind === b.kind && a.amount === b.amount && a.dealFeeBps === b.dealFeeBps && zeroAgency(a.agency) === zeroAgency(b.agency) && a.agencyBps === b.agencyBps;
export function teamGate(places: readonly TeamPlaceView[], proposals: readonly TeamProposalView[], wallet: string, action: number, now: bigint, add?: TeamAddView): TeamGate {
  const { total, weights } = votingOf(places);
  const { weight } = walletWeight(places, wallet);

  const barTotal = total + holdersWeight(places, weights.map((_, i) => places[i].weight));
  if (weight > 0n && teamActsAlone(weight, barTotal)) return { kind: "alone" };
  const p = proposals.find((q) => q.action === action && q.status === "passed" && live(q.expiresAt, now));
  if (!p) return { kind: "needs-vote" };
  if (add !== undefined && isAdd(action) && p.add != null && !sameAdd(p.add, add)) return { kind: "mismatch", proposal: p.id, nonce: p.nonce };
  return { kind: "proposal", proposal: p.id, nonce: p.nonce };
}

export { PLACE_KIND_OFFICE };

export function placeKindName(p: Place): "wallet" | "agency" | "holders" | "launch" | "office" | "empty" {
  if (p.state !== MEMBER_IN) return "empty";
  if (p.placeKind === PLACE_KIND_OFFICE) return "office";
  return p.placeKind === PLACE_KIND_HOLDERS ? "holders" : p.placeKind === PLACE_KIND_LAUNCH ? "launch" : p.placeKind === 1 ? "agency" : "wallet";
}
