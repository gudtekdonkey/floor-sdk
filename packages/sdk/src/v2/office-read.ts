

import { decodeAbi, encodeAbi, bytesToHex, hexToBytes } from "../evm/abi.ts";
import type { AbiValue } from "../evm/abi.ts";
import { FLOOR_AMM_ABI } from "../evm/floor/abi.gen.ts";
import { decodeOfficeMemberOf, decodeOfficeValue } from "./office-evm.ts";
import { base58Encode } from "../codec.ts";
import { FLOOR_AMM_PROGRAM_ID } from "../solana/floor/program.ts";
import { officePda } from "./office-solana.ts";

export { officePda };

export const officeAddress = (officeId: Uint8Array | string, programId = FLOOR_AMM_PROGRAM_ID): string => officePda(officeId, programId)[0];

interface AbiItem { type: string; name?: string; components?: AbiItem[]; outputs?: AbiItem[] }
const typeOf = (i: AbiItem): string => (i.type.startsWith("tuple") ? `(${(i.components ?? []).map(typeOf).join(",")})${i.type.slice(5)}` : i.type);
const officeOfAbi = (FLOOR_AMM_ABI as readonly AbiItem[]).find((x) => x.type === "function" && x.name === "officeOf");
if (!officeOfAbi?.outputs?.[0]) throw new Error("officeOf is not in the generated ABI");
const OUT = officeOfAbi.outputs[0];
const VIEW_TYPE = typeOf(OUT);
const VIEW_FIELDS = (OUT.components ?? []) as Required<AbiItem>[];
const POSITION_FIELDS = (VIEW_FIELDS.find((c) => c.name === "positions")?.components ?? []) as Required<AbiItem>[];

export interface OfficePositionView { launchId: bigint; buyer: string; tokens: bigint; cost: bigint }

export interface OfficeView {
  opened: boolean;
  controller: string;
  pendingController: string;
  quote: string;
  cash: bigint;
  unitsTotal: bigint;
  shareSum: number;
  cap: number;
  mergeable: boolean;
  merged: boolean;
  mergeWith: string;
  mergeController: string;
  mergedFrom: string;
  members: string[];
  positions: OfficePositionView[];
  merging: string;
}

const bool = (v: AbiValue): boolean => v as boolean;
const big = (v: AbiValue): bigint => v as bigint;
const str = (v: AbiValue): string => v as string;
const hex32 = (v: AbiValue): string => (typeof v === "string" ? v : bytesToHex(v as Uint8Array));

export function decodeOfficeView(ret: Uint8Array | string): OfficeView {
  const b = typeof ret === "string" ? hexToBytes(ret) : ret;
  const [t] = decodeAbi([VIEW_TYPE], b) as [AbiValue[]];
  if (!Array.isArray(t) || t.length !== VIEW_FIELDS.length) throw new RangeError("officeOf: not an OfficeView");
  if (encodeAbi([VIEW_TYPE], [t]).length !== b.length) throw new RangeError("officeOf: trailing bytes after the OfficeView");
  const f = (name: string): AbiValue => t[VIEW_FIELDS.findIndex((c) => c.name === name)];
  const ps = f("positions") as AbiValue[][];
  const pf = (p: AbiValue[], name: string): AbiValue => p[POSITION_FIELDS.findIndex((c) => c.name === name)];
  return {
    opened: bool(f("opened")),
    controller: str(f("controller")),
    pendingController: str(f("pendingController")),
    quote: str(f("quote")),
    cash: big(f("cash")),
    unitsTotal: big(f("unitsTotal")),
    shareSum: Number(big(f("shareSum"))),
    cap: Number(big(f("cap"))),
    mergeable: bool(f("mergeable")),
    merged: bool(f("merged")),
    mergeWith: hex32(f("mergeWith")),
    mergeController: str(f("mergeController")),
    mergedFrom: hex32(f("mergedFrom")),
    members: (f("members") as AbiValue[]).map(str),
    positions: ps.map((p) => ({ launchId: big(pf(p, "launchId")), buyer: str(pf(p, "buyer")), tokens: big(pf(p, "tokens")), cost: big(pf(p, "cost")) })),
    merging: hex32(f("merging")),
  };
}

export { decodeOfficeMemberOf, decodeOfficeValue };

export const OFFICE_HEAD = 960;
export const OFFICE_MEMBER_SIZE = 64;
export const OFFICE_POSITION_SIZE = 96;
export const OFFICE_POSITION_SLOTS = 6;

export const MERGE_NONE = 0;
export const MERGE_KEPT = 1;
export const MERGE_AWAY = 2;

export const MERGE_KEPT_ALONE = 3;
export const MERGE_KEPT_NEW = 4;

export interface OfficeAccountMember { wallet: string; units: bigint; shareBps: number }
export interface OfficeAccountPosition { baseMint: string; buyer: string; tokens: bigint; cost: bigint }

export interface OfficeAccount {
  officeId: string;
  controller: string;
  pendingController: string;
  quoteMint: string;
  cash: bigint;
  unitsTotal: bigint;
  shareSum: number;
  nMembers: number;
  cap: number;

  slots: number;
  mergeable: boolean;
  merged: boolean;
  bump: number;

  mergeRole: number;

  mergeInto: boolean;

  mergeLeft: number;
  mergeWith: string;
  mergeController: string;
  mergedFrom: string;

  merging: string;

  mergeUnitsFrom: bigint;
  mergeValueFrom: bigint;
  mergeUnitsTo: bigint;
  mergeValueTo: bigint;
  mergeUnitsMoved: bigint;
  members: OfficeAccountMember[];
  positions: OfficeAccountPosition[];
}

import { sha256 } from "../sha256.ts";
const DISC = sha256(new TextEncoder().encode("account:Office")).slice(0, 8);

const u16 = (d: DataView, o: number): number => d.getUint16(o, true);
const u128 = (d: DataView, o: number): bigint => d.getBigUint64(o, true) | (d.getBigUint64(o + 8, true) << 64n);
const key = (b: Uint8Array, o: number): string => base58Encode(b.subarray(o, o + 32));
const id32 = (b: Uint8Array, o: number): string => bytesToHex(b.subarray(o, o + 32));

export function decodeOffice(data: Uint8Array): OfficeAccount {
  if (data.length < 8 + OFFICE_HEAD || (data.length - 8 - OFFICE_HEAD) % OFFICE_MEMBER_SIZE !== 0) throw new RangeError(`Office: ${data.length} bytes is not 8 + ${OFFICE_HEAD} + ${OFFICE_MEMBER_SIZE} × slots`);
  for (let i = 0; i < 8; i++) if (data[i] !== DISC[i]) throw new RangeError("Office: wrong account discriminator");
  const b = data.subarray(8);
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const slots = (b.length - OFFICE_HEAD) / OFFICE_MEMBER_SIZE;
  const nMembers = u16(d, 162);
  const nPositions = b[166];
  if (nMembers > slots) throw new RangeError(`Office: ${nMembers} members in ${slots} slots`);
  if (nPositions > OFFICE_POSITION_SLOTS) throw new RangeError(`Office: ${nPositions} positions (at most ${OFFICE_POSITION_SLOTS})`);
  const members: OfficeAccountMember[] = [];
  for (let i = 0; i < nMembers; i++) {
    const o = OFFICE_HEAD + OFFICE_MEMBER_SIZE * i;
    members.push({ wallet: key(b, o), units: u128(d, o + 32), shareBps: u16(d, o + 48) });
  }
  const positions: OfficeAccountPosition[] = [];
  for (let i = 0; i < nPositions; i++) {
    const o = 384 + OFFICE_POSITION_SIZE * i;
    positions.push({ baseMint: key(b, o), buyer: key(b, o + 32), tokens: d.getBigUint64(o + 64, true), cost: u128(d, o + 80) });
  }
  return {
    officeId: id32(b, 0),
    controller: key(b, 32),
    pendingController: key(b, 64),
    quoteMint: key(b, 96),
    cash: u128(d, 128),
    unitsTotal: u128(d, 144),
    shareSum: u16(d, 160),
    nMembers,
    cap: u16(d, 164),
    slots,
    mergeable: b[167] !== 0,
    merged: b[168] !== 0,
    bump: b[169],
    mergeRole: b[170],
    mergeInto: b[171] !== 0,
    mergeLeft: u16(d, 172),
    mergeWith: id32(b, 176),
    mergeController: key(b, 208),
    mergedFrom: id32(b, 240),
    merging: id32(b, 272),
    mergeUnitsFrom: u128(d, 304),
    mergeValueFrom: u128(d, 320),
    mergeUnitsTo: u128(d, 336),
    mergeValueTo: u128(d, 352),
    mergeUnitsMoved: u128(d, 368),
    members,
    positions,
  };
}

export interface OfficeMemberRead { wallet: string; units: bigint | null; shareBps: number | null }

export interface OfficePositionRead { launch: string; buyer: string; tokens: bigint; cost: bigint }

export interface OfficeRead {
  chain: "evm" | "solana";
  opened: boolean;
  controller: string;
  pendingController: string;
  quote: string;
  cash: bigint;
  unitsTotal: bigint;
  shareSum: number;
  cap: number;
  mergeable: boolean;
  merged: boolean;
  mergeWith: string;
  mergeController: string;
  mergedFrom: string;
  merging: string;
  mergeInFlight: boolean;
  members: OfficeMemberRead[];
  positions: OfficePositionRead[];
}

const ZERO32 = "0x" + "00".repeat(32);
const isZero = (h: string): boolean => /^0x0*$/.test(h);

export function officeViewToRead(view: OfficeView, memberRets?: readonly (Uint8Array | string)[]): OfficeRead {
  if (memberRets !== undefined && memberRets.length !== view.members.length) throw new RangeError("memberRets is one return per member");
  return {
    chain: "evm",
    opened: view.opened,
    controller: view.controller,
    pendingController: view.pendingController,
    quote: view.quote,
    cash: view.cash,
    unitsTotal: view.unitsTotal,
    shareSum: view.shareSum,
    cap: view.cap,
    mergeable: view.mergeable,
    merged: view.merged,
    mergeWith: view.mergeWith,
    mergeController: view.mergeController,
    mergedFrom: view.mergedFrom,
    merging: view.merging,
    mergeInFlight: !isZero(view.merging),
    members: view.members.map((wallet, i) => {
      if (memberRets === undefined) return { wallet, units: null, shareBps: null };
      const m = decodeOfficeMemberOf(memberRets[i]);
      return { wallet, units: m.units, shareBps: m.shareBps };
    }),
    positions: view.positions.map((p) => ({ launch: p.launchId.toString(), buyer: p.buyer, tokens: p.tokens, cost: p.cost })),
  };
}

export const readOfficeView = (ret: Uint8Array | string, memberRets?: readonly (Uint8Array | string)[]): OfficeRead => officeViewToRead(decodeOfficeView(ret), memberRets);

export function officeAccountToRead(a: OfficeAccount): OfficeRead {
  return {
    chain: "solana",
    opened: a.cap > 0,
    controller: a.controller,
    pendingController: a.pendingController,
    quote: a.quoteMint,
    cash: a.cash,
    unitsTotal: a.unitsTotal,
    shareSum: a.shareSum,
    cap: a.cap,
    mergeable: a.mergeable,
    merged: a.merged,
    mergeWith: a.mergeWith,
    mergeController: a.mergeController,
    mergedFrom: a.mergedFrom,
    merging: a.merging,
    mergeInFlight: !isZero(a.merging),
    members: a.members.map((m) => ({ wallet: m.wallet, units: m.units, shareBps: m.shareBps })),
    positions: a.positions.map((p) => ({ launch: p.baseMint, buyer: p.buyer, tokens: p.tokens, cost: p.cost })),
  };
}

export const readOffice = (data: Uint8Array): OfficeRead => officeAccountToRead(decodeOffice(data));

export const OFFICE_ZERO_ID = ZERO32;
