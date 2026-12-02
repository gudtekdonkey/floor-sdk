

import { hex } from "../codec.ts";
import { EVENT_IX_TAG_LE, eventDiscriminator } from "../solana/instruction.ts";
import { Reader, Writer } from "../solana/floor/borsh.ts";
import { base58Encode } from "../codec.ts";
import { decodeAbi, eventTopic, hexToBytes } from "../evm/abi.ts";

type K = "id" | "addr" | "launch" | "bool" | "u16" | "amt" | "amt64" | "tok" | "toks" | "launches" | "toksV";
const S = (...f: [string, K][]): [string, K][] => f;

export const OFFICE_EVENTS: Record<string, [string, K][]> = {
  OfficeOpened: S(["officeId", "id"], ["controller", "addr"], ["quote", "addr"]),
  OfficeMemberAdded: S(["officeId", "id"], ["member", "addr"]),
  OfficeMemberLeft: S(["officeId", "id"], ["member", "addr"], ["byController", "bool"], ["units", "amt"], ["cashOut", "amt64"], ["launches", "launches"], ["tokensOut", "toksV"]),
  OfficeDeposit: S(["officeId", "id"], ["member", "addr"], ["amount", "amt64"], ["units", "amt"], ["valueBefore", "amt"], ["unitsTotal", "amt"]),
  OfficeShareSet: S(["officeId", "id"], ["member", "addr"], ["shareBps", "u16"], ["shareSum", "u16"]),
  OfficeBuy: S(["officeId", "id"], ["buyer", "addr"], ["launch", "launch"], ["gross", "amt64"], ["tokens", "tok"], ["refund", "amt64"]),
  OfficeSell: S(["officeId", "id"], ["seller", "addr"], ["buyer", "addr"], ["launch", "launch"], ["tokens", "tok"], ["out", "amt64"], ["unfilled", "tok"]),
  OfficeControllerProposed: S(["officeId", "id"], ["member", "addr"]),
  OfficeControllerSet: S(["officeId", "id"], ["controller", "addr"]),
  OfficeMergeProposed: S(["officeId", "id"], ["other", "id"], ["newController", "addr"]),
  OfficeMergeCancelled: S(["officeId", "id"]),
  OfficeMerged: S(["officeId", "id"], ["other", "id"], ["newController", "addr"], ["unitsFrom", "amt"], ["unitsTo", "amt"], ["valueFrom", "amt"], ["valueTo", "amt"]),

  OfficeMergeStarted: S(["officeId", "id"], ["other", "id"], ["newController", "addr"], ["unitsFrom", "amt"], ["valueFrom", "amt"], ["valueTo", "amt"], ["members", "u16"]),

  OfficeMergeStep: S(["officeId", "id"], ["other", "id"], ["moved", "u16"], ["left", "u16"], ["unitsTo", "amt"]),

  OfficePayoutOwed: S(["officeId", "id"], ["member", "addr"], ["amount", "amt64"]),
};
export const OFFICE_EVENT_NAMES = Object.keys(OFFICE_EVENTS);

export const OFFICE_UNFILLED_LEN = 6;

export interface OfficeEvent {
  name: string;
  fields: Record<string, any>;
}

function solRead(r: Reader, k: K): unknown {
  switch (k) {
    case "id": return hex(r.bytes(32));
    case "addr":
    case "launch": return base58Encode(r.bytes(32));
    case "bool": return r.bool();
    case "u16": return r.u16();
    case "amt": return r.u128();
    case "amt64": return r.u64();
    case "tok": return r.u64();
    case "toks": return Array.from({ length: OFFICE_UNFILLED_LEN }, () => r.u64());
    case "launches": return Array.from({ length: r.u32() }, () => base58Encode(r.bytes(32)));
    case "toksV": return Array.from({ length: r.u32() }, () => r.u64());
  }
}
function solWrite(w: Writer, k: K, v: any): void {
  switch (k) {
    case "id": w.bytes(hexToBytes(v)); break;
    case "addr":
    case "launch": w.pubkey(v); break;
    case "bool": w.bool(v); break;
    case "u16": w.u16(v); break;
    case "amt": w.u128(v); break;
    case "amt64": w.u64(v); break;
    case "tok": w.u64(v); break;
    case "toks":
      if (v.length !== OFFICE_UNFILLED_LEN) throw new RangeError(`tokensUnfilled: ${OFFICE_UNFILLED_LEN} values`);
      for (const x of v) w.u64(x);
      break;
    case "launches": w.u32(v.length); for (const x of v) w.pubkey(x); break;
    case "toksV": w.u32(v.length); for (const x of v) w.u64(x); break;
  }
}

let disc: Map<string, string> | undefined;
const DISC = (): Map<string, string> => (disc ??= new Map(OFFICE_EVENT_NAMES.map((n) => [hex(eventDiscriminator(n)), n])));

export function decodeOfficeEventData(data: Uint8Array): OfficeEvent | null {
  const name = DISC().get(hex(data.slice(0, 8)));
  if (!name) return null;
  const r = new Reader(data.slice(8));
  const fields: Record<string, any> = {};
  for (const [f, k] of OFFICE_EVENTS[name]) fields[f] = solRead(r, k);
  if (r.o !== r.b.length) throw new RangeError(`${name}: ${r.b.length} body bytes, the schema reads ${r.o}`);
  return { name, fields };
}

export function encodeOfficeEventData(e: OfficeEvent): Uint8Array {
  const w = new Writer().bytes(eventDiscriminator(e.name));
  for (const [f, k] of OFFICE_EVENTS[e.name] ?? []) solWrite(w, k, e.fields[f]);
  return w.done();
}

export function decodeOfficeEventCpi(ixData: Uint8Array): OfficeEvent | null {
  if (ixData.length < 16 || hex(ixData.slice(0, 8)) !== hex(EVENT_IX_TAG_LE)) return null;
  return decodeOfficeEventData(ixData.slice(8));
}

const EVM_TYPE: Record<K, string> = { id: "bytes32", addr: "address", launch: "uint256", bool: "bool", u16: "uint16", amt: "uint256", amt64: "uint256", tok: "uint256", toks: "uint256[]", launches: "uint256[]", toksV: "uint256[]" };

export const officeEventSignature = (name: string): string => `${name}(${OFFICE_EVENTS[name].map(([, k]) => EVM_TYPE[k]).join(",")})`;

export const OFFICE_LOG_TOPICS: ReadonlyMap<string, string> = new Map(OFFICE_EVENT_NAMES.map((n) => [eventTopic(officeEventSignature(n)), n]));

const EVM_INDEXED: Record<string, readonly string[]> = {
  OfficeOpened: ["officeId", "controller"], OfficeMemberAdded: ["officeId", "member"], OfficeMemberLeft: ["officeId", "member"],
  OfficeDeposit: ["officeId", "member"], OfficeShareSet: ["officeId", "member"], OfficeBuy: ["officeId", "buyer", "launch"],
  OfficeSell: ["officeId", "seller", "launch"], OfficeControllerProposed: ["officeId", "member"], OfficeControllerSet: ["officeId", "controller"],
  OfficeMergeProposed: ["officeId", "other"], OfficeMergeCancelled: ["officeId"], OfficeMerged: ["officeId", "other"], OfficeMergeStarted: ["officeId", "other"], OfficeMergeStep: ["officeId", "other"], OfficePayoutOwed: ["officeId", "member"],
};
const topicWord = (t: string, k: K): any => {
  const h = t.toLowerCase();
  return k === "addr" ? "0x" + h.slice(-40) : k === "launch" ? String(BigInt(h)) : h;
};

export function decodeOfficeLog(log: { topics: readonly string[]; data: string }): OfficeEvent | null {
  const name = OFFICE_LOG_TOPICS.get(log.topics[0]?.toLowerCase() ?? "");
  if (!name) return null;
  const spec = OFFICE_EVENTS[name];
  const n = log.topics.length - 1;
  const table = EVM_INDEXED[name] ?? [];
  const idx = n === table.length ? table : spec.slice(0, n).map(([f]) => f);
  const dataSpec = spec.filter(([f]) => !idx.includes(f));
  const vals = dataSpec.length === 0 ? [] : decodeAbi(dataSpec.map(([, k]) => EVM_TYPE[k]), log.data);
  const fields: Record<string, any> = {};
  let ti = 1;
  for (const [f, k] of spec.filter(([f]) => idx.includes(f))) fields[f] = topicWord(log.topics[ti++], k);
  dataSpec.forEach(([f, k], i) => {
    const v: any = vals[i];
    fields[f] = k === "launch" ? String(v) : k === "launches" ? (v as bigint[]).map(String) : k === "id" || k === "addr" ? String(v).toLowerCase() : v;
  });
  return { name, fields };
}
