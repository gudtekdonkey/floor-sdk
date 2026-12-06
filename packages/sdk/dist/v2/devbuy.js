

import { base58Encode } from "../codec.js";
import { SLOT_ACTIVE } from "../solana/floor/accounts.js";
import { TEAM_SLOT_WALLET } from "../solana/floor/instructions.js";
import { exactPriceX64 } from "../math/v2/display.js";
import { TRADE_KIND_TEAM_BUY, TRADE_KIND_TEAM_SHARE_BUY } from "./events.js";

                                             

                                   

                                        

export function teamSlotWallets(slot                     )           {
  return (slot?.members ?? []).filter((m) => m.kind === TEAM_SLOT_WALLET && m.state === SLOT_ACTIVE).map((m) => base58Encode(m.key));
}

export function ownProofOf(tradeLogIndex        , proofs                        )                     {
  let own                     = null;
  for (const p of proofs) if (p.logIndex > tradeLogIndex && (own === null || p.logIndex < own.logIndex)) own = p;
  return own;
}

export function routedPerson(
  t                                                                            ,
  own                    ,
  same                                    = (a, b) => a === b,
)         {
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

export const impactBps = (before        , after        )         => (before === 0n ? 0n : ((after - before) * 10_000n) / before);

export function devBuyFromTrade(t              , team         , ctx                                                                                                                                    = {})                {
  if (!t.isBuy) return null;

  const person = ctx.buyer ?? (ctx.own === undefined ? t.trader : routedPerson(t, ctx.own, ctx.same));
  let role                    = null;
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

export const devBuyChangeSinceBps = (d        , sqrtNow        )         => impactBps(d.priceAfterX64, exactPriceX64(sqrtNow));

export function memberSoldFromTrade(
  t                                                                                                                   ,
  seats                     ,
  same                                    = (a, b) => a === b,
  own                     ,
  sold                              ,
)                    {
  if (t.isBuy) return null;

  const seller = own === undefined ? t.trader : routedPerson({ ...t, isBuy: false }, own, same);
  let held = seats.filter((s) => same(s.wallet, seller));
  if (held.length === 0 && typeof sold === "function") held = seats.filter((s) => sold(s.wallet));
  if (held.length === 0) return null;
  const seat = held.reduce((lo, s) => (s.place < lo.place ? s : lo));
  return { launch: t.launch, member: seat.wallet, place: seat.place, amount: t.tokens, quoteOut: t.quoteNet, ...(t.slot === undefined ? {} : { slot: t.slot }) };
}
