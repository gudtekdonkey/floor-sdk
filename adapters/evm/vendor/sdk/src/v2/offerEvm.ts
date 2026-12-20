

import { decodeAbi, eventTopic, hexToBytes } from "../evm/abi.ts";
import type { AbiValue } from "../evm/abi.ts";

export interface HopLogSchema {
  readonly sig: string;
  readonly indexed: readonly string[];
  readonly names: readonly string[];
}

export const INVITE_LOG_EVENTS = {
  InviteSent: { sig: "InviteSent(bytes32,bytes32,uint8,bytes32,uint8,address,uint8,uint256,uint64,uint8)", indexed: ["invite", "host"], names: ["invite", "host", "hostKind", "invitee", "inviteeKind", "inviter", "payer", "amount", "answerBy", "source"] },
  InviteAccepted: { sig: "InviteAccepted(bytes32,bytes32,uint8,bytes32,uint8)", indexed: ["invite", "host"], names: ["invite", "host", "hostKind", "invitee", "via"] },
  InviteDeclined: { sig: "InviteDeclined(bytes32,bytes32,uint8,bytes32,uint8)", indexed: ["invite", "host"], names: ["invite", "host", "hostKind", "invitee", "via"] },
  InviteEnded: { sig: "InviteEnded(bytes32,bytes32,bytes32,uint8)", indexed: ["invite", "host"], names: ["invite", "host", "invitee", "why"] },
} as const;

export const OFFER_LOG_EVENTS = {
  OfferOpened: { sig: "OfferOpened(uint8,bytes32,bytes32,bytes32,uint64,uint8)", indexed: ["subject", "target"], names: ["kind", "subject", "target", "to", "answerBy", "source"] },
  OfferAnswered: { sig: "OfferAnswered(uint8,bytes32,bytes32,address,uint8,bool)", indexed: ["subject", "target"], names: ["kind", "subject", "target", "by", "via", "answer"] },
  OfferEnded: { sig: "OfferEnded(uint8,bytes32,bytes32,uint8)", indexed: ["subject", "target"], names: ["kind", "subject", "target", "why"] },
  TeamKolDealProposed: { sig: "TeamKolDealProposed(uint256,uint64,bytes32,bytes32)", indexed: ["launchId", "deal"], names: ["launchId", "nonce", "deal", "terms"] },
} as const;
export type OfferLogName = keyof typeof OFFER_LOG_EVENTS;

export function decodeLogBy<T extends Record<string, HopLogSchema>>(table: T, topicsOf: () => Map<string, keyof T & string>, log: { topics: readonly string[]; data: string }): { name: keyof T & string; fields: Record<string, AbiValue> } | null {
  const name = topicsOf().get((log.topics[0] ?? "").toLowerCase());
  if (!name) return null;
  const ev = table[name];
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
const topicMap = <T extends Record<string, HopLogSchema>>(table: T): Map<string, keyof T & string> => new Map((Object.keys(table) as (keyof T & string)[]).map((n) => [eventTopic(table[n].sig), n]));

let offerTopics: Map<string, OfferLogName> | undefined;
export const offerLogTopic = (name: OfferLogName): string => eventTopic(OFFER_LOG_EVENTS[name].sig);

export const decodeOfferLog = (log: { topics: readonly string[]; data: string }): { name: OfferLogName; fields: Record<string, AbiValue> } | null =>
  decodeLogBy(OFFER_LOG_EVENTS, () => (offerTopics ??= topicMap(OFFER_LOG_EVENTS)), log);

export type InviteLogName = keyof typeof INVITE_LOG_EVENTS;
let topics: Map<string, InviteLogName> | undefined;
const TOPICS = (): Map<string, InviteLogName> => (topics ??= topicMap(INVITE_LOG_EVENTS));
export const inviteLogTopic = (name: InviteLogName): string => eventTopic(INVITE_LOG_EVENTS[name].sig);

export const decodeInviteLog = (log: { topics: readonly string[]; data: string }): { name: InviteLogName; fields: Record<string, AbiValue> } | null =>
  decodeLogBy(INVITE_LOG_EVENTS, TOPICS, log);
