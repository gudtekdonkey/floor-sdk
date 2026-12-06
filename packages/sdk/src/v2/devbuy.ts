

import { base58Encode } from "../codec.ts";
import { SLOT_ACTIVE } from "../solana/floor/accounts.ts";
import { TEAM_SLOT_WALLET } from "../solana/floor/instructions.ts";
import { exactPriceX64 } from "../math/v2/display.ts";
import { TRADE_KIND_TEAM_BUY, TRADE_KIND_TEAM_SHARE_BUY } from "./events.ts";
import type { TradeEventV2 } from "./types.ts";

export type DevBuyRole = "creator" | "team_member" | "team_share_buy" | "team_buy";

export interface DevBuy {
  launch: string;
  trader: string;
  role: DevBuyRole;

  quoteIn: bigint;

  tokens: bigint;

  priceBeforeX64: bigint;
  priceAfterX64: bigint;

  impactBps: bigint;
  slot: bigint;
}

export interface DevTeam {
  creator: string;
  teamSlot?: { members: { key: Uint8Array; kind: number; state: number }[] } | null;
}

export function teamSlotWallets(slot: DevTeam["teamSlot"]): string[] {
  return (slot?.members ?? []).filter((m) => m.kind === TEAM_SLOT_WALLET && m.state === SLOT_ACTIVE).map((m) => base58Encode(m.key));
}

export interface RoutedProof {
  name: "Sold" | "Bought" | "Zapped";

  logIndex: number;
  emitter: string;
  sender: string;
  to: string;
  launch: string;
}

export function ownProofOf(tradeLogIndex: number, proofs: readonly RoutedProof[]): RoutedProof | null {
  let own: RoutedProof | null = null;
  for (const p of proofs) if (p.logIndex > tradeLogIndex && (own === null || p.logIndex < own.logIndex)) own = p;
  return own;
}

export function routedPerson(
  t: Pick<TradeEventV2, "launch" | "trader" | "isBuy"> & { recipient?: string },
  own: RoutedProof | null,
  same: (a: string, b: string) => boolean = (a, b) => a === b,
): string {
  if (own === null) return t.trader;
  if (own.name !== "Zapped" && own.launch !== t.launch) {
    if (t.recipient !== undefined && same(t.recipient, own.emitter) && same(t.trader, own.sender) && !same(t.trader, own.emitter)) return own.emitter;
    return t.trader;
  }
  if (!same(own.emitter, t.trader)) return t.trader;
  if (t.isBuy && own.name !== "Sold" && t.recipient !== undefined && same(t.recipient, own.to) && same(own.sender, own.to)) return own.sender;
  if (!t.isBuy && own.name === "Sold" && t.recipient !== undefined && same(t.recipient, t.trader)) return own.sender;
  return t.trader;
}

export const impactBps = (before: bigint, after: bigint): bigint => (before === 0n ? 0n : ((after - before) * 10_000n) / before);

export function devBuyFromTrade(t: TradeEventV2, team: DevTeam, ctx: { teamBuy?: boolean; teamShareBuy?: boolean; buyer?: string; own?: RoutedProof | null; same?: (a: string, b: string) => boolean } = {}): DevBuy | null {
  if (!t.isBuy) return null;

  const person = ctx.buyer ?? (ctx.own === undefined ? t.trader : routedPerson(t, ctx.own, ctx.same));
  let role: DevBuyRole | null = null;
  if (t.kind === TRADE_KIND_TEAM_BUY || ctx.teamBuy) role = "team_buy";
  else if (t.kind === TRADE_KIND_TEAM_SHARE_BUY || ctx.teamShareBuy) role = "team_share_buy";
  else if (person === team.creator) role = "creator";
  else if (teamSlotWallets(team.teamSlot).includes(person)) role = "team_member";
  if (role === null) return null;
  const priceBeforeX64 = exactPriceX64(t.sqrtBefore);
  const priceAfterX64 = exactPriceX64(t.sqrtAfter);
  return {
    launch: t.launch, trader: person, role, quoteIn: t.quoteGross - t.refund, tokens: t.tokens, priceBeforeX64, priceAfterX64,
    impactBps: impactBps(priceBeforeX64, priceAfterX64), slot: t.slot,
  };
}

export const devBuyChangeSinceBps = (d: DevBuy, sqrtNow: bigint): bigint => impactBps(d.priceAfterX64, exactPriceX64(sqrtNow));

export interface TeamSeat {
  place: number;
  wallet: string;
}

export interface MemberSold {
  launch: string;

  member: string;

  place: number;

  amount: bigint;

  quoteOut: bigint;
  slot?: bigint;
}

export function memberSoldFromTrade(
  t: Pick<TradeEventV2, "launch" | "trader" | "isBuy" | "tokens" | "quoteNet"> & { recipient?: string; slot?: bigint },
  seats: readonly TeamSeat[],
  same: (a: string, b: string) => boolean = (a, b) => a === b,
  own?: RoutedProof | null,
  sold?: (wallet: string) => boolean,
): MemberSold | null {
  if (t.isBuy) return null;

  const seller = own === undefined ? t.trader : routedPerson({ ...t, isBuy: false }, own, same);
  let held = seats.filter((s) => same(s.wallet, seller));
  if (held.length === 0 && typeof sold === "function") held = seats.filter((s) => sold(s.wallet));
  if (held.length === 0) return null;
  const seat = held.reduce((lo, s) => (s.place < lo.place ? s : lo));
  return { launch: t.launch, member: seat.wallet, place: seat.place, amount: t.tokens, quoteOut: t.quoteNet, ...(t.slot === undefined ? {} : { slot: t.slot }) };
}
