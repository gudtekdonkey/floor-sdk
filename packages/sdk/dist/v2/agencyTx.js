

import { addressBytes } from "../codec.js";
import { R, RS, W, WS } from "../solana/instruction.js";

import { ADDRESS_LOOKUP_TABLE_PROGRAM_ID, SYSTEM_PROGRAM_ID, findProgramAddress } from "../solana/pda.js";
import { PACKET_DATA_SIZE, compileV0Message, transactionSize } from "../solana/tx.js";

import { PLACE_AGENCY } from "../math/v2/escrowAgency.js";
import { agencyDealPreview } from "./agency.js";

import { agencyDealPayInstruction, agencyDealReleaseInstruction, agencyDealSetRosterInstruction } from "./agencySolana.js";

import { openRefVolumeInstruction } from "./solana.js";

const DUMMY_BLOCKHASH = "1".repeat(32);

export function agencyTxSize(payer        , instructions               , lookupTables                = [])         {
  return transactionSize(compileV0Message({ payer, instructions, recentBlockhash: DUMMY_BLOCKHASH, lookupTables }));
}
const fits = (payer        , ixs               , lt               )          => agencyTxSize(payer, ixs, lt) <= PACKET_DATA_SIZE;
const rank = (p        )         => (p === PLACE_AGENCY ? 10 : p);

function owedPlaces(deal            , extra                             )           {
  const out           = [];
  deal.kols.forEach((payee, k) => {
    const amount = (deal.kolOwed[k] ?? 0n) + (extra.get(k) ?? 0n);
    if (amount > 0n) out.push({ place: k, payee, amount });
  });
  const a = deal.agencyOwed + (extra.get(PLACE_AGENCY) ?? 0n);
  if (a > 0n) out.push({ place: PLACE_AGENCY, payee: deal.agency, amount: a });
  return out;
}

function planPays(payer        , lead               , owed          , frozen                     , skip                     , mkPay                                     , lt               )               {
  const unpaid                = [];
  const payable           = [];
  for (const o of owed) {
    if (frozen.has(o.payee)) unpaid.push({ ...o, why: "frozen" });
    else if (skip.has(o.place)) unpaid.push({ ...o, why: "skipped" });
    else payable.push(o);
  }
  payable.sort((a, b) => rank(a.place) - rank(b.place));
  const asPlaces = (xs          )             => xs.map((x) => ({ place: x.place, payee: x.payee }));
  if (lead.length > 0 && !fits(payer, lead, lt)) throw new RangeError("the lead instruction does not fit one transaction");
  const txs                  = [];
  let rest = payable;
  if (lead.length > 0) {

    let n = payable.length;
    while (n > 0 && !fits(payer, [...lead, mkPay(asPlaces(payable.slice(0, n)))], lt)) n--;
    txs.push(n > 0 ? [...lead, mkPay(asPlaces(payable.slice(0, n)))] : [...lead]);
    rest = payable.slice(n);
  }
  while (rest.length > 0) {
    let n = rest.length;
    while (n > 0 && !fits(payer, [mkPay(asPlaces(rest.slice(0, n)))], lt)) n--;
    if (n === 0) throw new RangeError("one pay instruction does not fit a transaction");
    txs.push([mkPay(asPlaces(rest.slice(0, n)))]);
    rest = rest.slice(n);
  }
  return { txs, paid: payable.map((x) => x.place), unpaid };
}

export function agencyDealReleaseTxs(p                                                                                                               )               {
  const tiers = p.release.agencyTiers ?? [];
  const prev = agencyDealPreview(p.state, p.step, { present: [tiers.length > 0, tiers.length > 1, tiers.length > 2] });
  const extra = new Map                (prev.parts.map((x, k) => [k, x]                    ));
  extra.set(PLACE_AGENCY, prev.agencyTotal);
  const release = agencyDealReleaseInstruction(p);
  const mkPay = (places            )              => agencyDealPayInstruction({ ...p, places });
  return planPays(p.caller, [release], owedPlaces(p.state, extra), p.frozen ?? new Set(), p.skip ?? new Set(), mkPay, p.lookupTables ?? []);
}

export function agencyDealPayTxs(p                                                         )               {
  const mkPay = (places            )              => agencyDealPayInstruction({ ...p, places });
  return planPays(p.caller, [], owedPlaces(p.state, new Map()), p.frozen ?? new Set(), p.skip ?? new Set(), mkPay, p.lookupTables ?? []);
}

export function agencyDealRosterTxs(p                                                                                                                                                                   )               {
  const payer = p.agency;
  const lt = p.lookupTables ?? [];
  const opens = (p.openVolumeFor ?? []).map((referrer) => openRefVolumeInstruction({ payer, launch: p.launch, baseMint: p.baseMint, referrer }));
  const set = agencyDealSetRosterInstruction(p);
  const txs                  = [];
  let at = 0;
  while (at < opens.length) {
    let n = opens.length - at;
    while (n > 0 && !fits(payer, opens.slice(at, at + n), lt)) n--;
    if (n === 0) throw new RangeError("one open_ref_volume does not fit a transaction");
    txs.push(opens.slice(at, at + n));
    at += n;
  }
  if (p.release === undefined || p.upfrontStep === undefined) {
    if (!fits(payer, [set], lt)) throw new RangeError("set_roster does not fit one transaction: put the payee accounts in a lookup table (`agencyDealAltCreate`)");
    txs.push([set]);
    return { txs, paid: [], unpaid: [] };
  }

  const tiers = p.release.agencyTiers ?? [];
  const prev = agencyDealPreview(p.state, p.upfrontStep, { present: [tiers.length > 0, tiers.length > 1, tiers.length > 2], kolBps: p.kolBps });
  const extra = new Map                (prev.parts.map((x, k) => [k, x]                    ));
  extra.set(PLACE_AGENCY, prev.agencyTotal);
  const after             = { ...p.state, kols: [...p.kols], kolBps: [...p.kolBps], nKols: p.kols.length, kolOwed: p.kols.map(() => 0n), agencyOwed: 0n };
  const mkPay = (places            )              => agencyDealPayInstruction({ ...p, caller: payer, places });
  const plan = planPays(payer, [set], owedPlaces(after, extra), p.frozen ?? new Set(), p.skip ?? new Set(), mkPay, lt);
  return { txs: [...txs, ...plan.txs], paid: plan.paid, unpaid: plan.unpaid };
}

const u32 = (n        )           => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
const u64 = (n        )           => Array.from({ length: 8 }, (_, i) => Number((n >> BigInt(8 * i)) & 0xffn));
const cat = (...parts                           )             => Uint8Array.from(parts.flatMap((x) => Array.from(x)));

export function agencyDealAltCreate(p                                                          )                                              {
  const [table, bump] = findProgramAddress([addressBytes(p.authority), Uint8Array.from(u64(p.recentSlot))], ADDRESS_LOOKUP_TABLE_PROGRAM_ID);
  return { table, instruction: { programAddress: ADDRESS_LOOKUP_TABLE_PROGRAM_ID, accounts: [W(table), RS(p.authority), WS(p.payer), R(SYSTEM_PROGRAM_ID)], data: cat(u32(0), u64(p.recentSlot), [bump]) } };
}

export function agencyDealAltExtend(p                                                                                   )              {
  return { programAddress: ADDRESS_LOOKUP_TABLE_PROGRAM_ID, accounts: [W(p.table), RS(p.authority), WS(p.payer), R(SYSTEM_PROGRAM_ID)], data: cat(u32(2), u64(BigInt(p.addresses.length)), ...p.addresses.map((a) => addressBytes(a))) };
}

export function agencyDealAltCloseTxs(p                                                         )                                                      {
  return {
    deactivate: [{ programAddress: ADDRESS_LOOKUP_TABLE_PROGRAM_ID, accounts: [W(p.table), RS(p.authority)], data: cat(u32(3)) }],
    close: [{ programAddress: ADDRESS_LOOKUP_TABLE_PROGRAM_ID, accounts: [W(p.table), RS(p.authority), W(p.recipient)], data: cat(u32(4)) }],
  };
}
