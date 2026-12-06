

import { checksumAddress, decodeAbi, encodeAbi, encodeCall, eventTopic, hexToBytes, bytesToHex } from "../evm/abi.ts";
import { keccak256 } from "../evm/keccak.ts";
import type { AbiValue } from "../evm/abi.ts";
import type { EvmCall } from "../evm/floor/calls.ts";
import { AGENCY_DEAL_BPS_MAX, AGENCY_KOLS_MAX, checkOpenAgency } from "../math/v2/escrowAgency.ts";

const NATIVE = "0x0000000000000000000000000000000000000000";
const call = (to: string, sig: string, args: AbiValue[], value = 0n): EvmCall => ({ to, data: bytesToHex(encodeCall(sig, args)), value });
const b32 = (a: string): Uint8Array => {
  const h = a.toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{40}$/.test(h)) throw new RangeError(`not an address: ${a}`);
  const out = new Uint8Array(32);
  out.set(hexToBytes(h), 12);
  return out;
};

export function agencyDealId(launchId: bigint, agency: string, ref32: Uint8Array): string {
  if (ref32.length !== 32) throw new RangeError("agencyDealId: ref32 is 32 bytes");
  return bytesToHex(keccak256(encodeAbi(["uint256", "address", "bytes32"], [launchId, agency, ref32])));
}

export const AGENCY_TERMS = "(uint8[],uint256[],uint256[],uint8,uint16,bytes32,uint8,int64)";
export const AGENCY_CALLS = {
  agencyDealOpen: `agencyDealOpen(uint256,address,bytes32,bool,${AGENCY_TERMS})`,
  agencyDealWithdraw: "agencyDealWithdraw(bytes32)",
  agencyDealSetRoster: "agencyDealSetRoster(bytes32,address[],uint16[],uint16)",
  agencyDealArm: "agencyDealArm(bytes32,uint8)",
  agencyDealRelease: "agencyDealRelease(bytes32,uint8)",
  agencyDealRefund: "agencyDealRefund(bytes32)",
  agencyDealCancel: "agencyDealCancel(bytes32)",
  agencyDealSubmitProof: "agencyDealSubmitProof(bytes32,uint8,bytes32)",
  agencyDealObject: "agencyDealObject(bytes32,uint8)",
  agencyDealLeave: "agencyDealLeave(bytes32)",
} as const;
const VIEW_TUPLE = "(uint256,address,address,address,bool,uint8,uint8,uint8,uint8,uint8,uint16,uint16,uint8,uint8,uint16,int64,int64,bytes32,bytes32,uint256[8],uint256[8],uint8[8],int64[8],uint8[8],int64[8],bytes32[8],uint256,address[10],uint16[10],uint8)";
export const AGENCY_VIEWS = {
  agencyDealOf: { sig: "agencyDealOf(bytes32)", ret: [VIEW_TUPLE] },
  agencyDealSplit: { sig: "agencyDealSplit(bytes32,uint8)", ret: ["uint256", "uint256[3]", "uint256", "uint256", "uint256[10]"] },
} as const;

const stepOk = (name: string, step: number): bigint => {
  if (!Number.isInteger(step) || step < 0 || step > 7) throw new RangeError(`${name}: step in 0..8 (DealEscrowSteps)`);
  return BigInt(step);
};
const idArg = (id: string): Uint8Array => {
  const b = hexToBytes(id);
  if (b.length !== 32) throw new RangeError("the deal id is 32 bytes");
  return b;
};

export interface AgencyTermsInput {

  kinds: readonly number[];
  targets: readonly bigint[];
  amounts: readonly bigint[];

  proofMask: number;

  agencyBps: number;

  requiredHash: Uint8Array;
  nRequired: number;
  expiry: bigint;
}

export function agencyDealOpenCall(p: { floorAmm: string; launchId: bigint; launcher: string; agency: string; ref32: Uint8Array; assetIsToken: boolean; quote: string; terms: AgencyTermsInput; now: bigint }): EvmCall {
  const t = p.terms;
  const n = t.kinds.length;
  if (n < 1 || n > 8 || t.targets.length !== n || t.amounts.length !== n) throw new RangeError("agencyDealOpen: 1..=8 steps, one target and amount each (DealEscrowSteps)");
  if (!Number.isInteger(t.proofMask) || t.proofMask < 0 || t.proofMask >> n !== 0) throw new RangeError("agencyDealOpen: proofMask bits only below n (DealEscrowSteps)");
  if (p.ref32.length !== 32 || t.requiredHash.length !== 32) throw new RangeError("agencyDealOpen: ref32 and requiredHash are 32 bytes");
  if (t.agencyBps < 0 || t.agencyBps > AGENCY_DEAL_BPS_MAX) throw new RangeError("agencyDealOpen: agencyBps 0..=3000 (DealEscrowAgency)");
  const c = checkOpenAgency(t.kinds, t.targets, t.amounts, t.agencyBps, b32(p.agency), b32(p.launcher), t.nRequired, t.requiredHash, p.now, t.expiry);
  if (!c.ok) throw new RangeError(`agencyDealOpen: refused (${c.err})`);
  const total = c.value;
  const value = !p.assetIsToken && p.quote.toLowerCase() === NATIVE ? total : 0n;
  const terms: AbiValue[] = [t.kinds.map(BigInt), [...t.targets], [...t.amounts], BigInt(t.proofMask), BigInt(t.agencyBps), t.requiredHash, BigInt(t.nRequired), t.expiry];
  return call(p.floorAmm, AGENCY_CALLS.agencyDealOpen, [p.launchId, p.agency, p.ref32, p.assetIsToken, terms], value);
}
export const agencyDealWithdrawCall = (floorAmm: string, id: string): EvmCall => call(floorAmm, AGENCY_CALLS.agencyDealWithdraw, [idArg(id)]);

export function agencyDealSetRosterCall(floorAmm: string, id: string, kols: readonly string[], kolBps: readonly number[], requiredMask: number): EvmCall {
  if (kols.length < 1 || kols.length > AGENCY_KOLS_MAX || kolBps.length !== kols.length) throw new RangeError("agencyDealSetRoster: 1..=10 places, one share each (AgencyRoster)");
  return call(floorAmm, AGENCY_CALLS.agencyDealSetRoster, [idArg(id), [...kols], kolBps.map(BigInt), BigInt(requiredMask)]);
}
export const agencyDealArmCall = (floorAmm: string, id: string, step: number): EvmCall => call(floorAmm, AGENCY_CALLS.agencyDealArm, [idArg(id), stepOk("agencyDealArm", step)]);

export const agencyDealReleaseCall = (floorAmm: string, id: string, step: number): EvmCall => call(floorAmm, AGENCY_CALLS.agencyDealRelease, [idArg(id), stepOk("agencyDealRelease", step)]);
export const agencyDealRefundCall = (floorAmm: string, id: string): EvmCall => call(floorAmm, AGENCY_CALLS.agencyDealRefund, [idArg(id)]);
export const agencyDealCancelCall = (floorAmm: string, id: string): EvmCall => call(floorAmm, AGENCY_CALLS.agencyDealCancel, [idArg(id)]);
export function agencyDealSubmitProofCall(floorAmm: string, id: string, step: number, proofHash: Uint8Array): EvmCall {
  if (proofHash.length !== 32) throw new RangeError("agencyDealSubmitProof: the hash is 32 bytes");
  return call(floorAmm, AGENCY_CALLS.agencyDealSubmitProof, [idArg(id), stepOk("agencyDealSubmitProof", step), proofHash]);
}
export const agencyDealObjectCall = (floorAmm: string, id: string, step: number): EvmCall => call(floorAmm, AGENCY_CALLS.agencyDealObject, [idArg(id), stepOk("agencyDealObject", step)]);

export const agencyDealLeaveCall = (floorAmm: string, id: string): EvmCall => call(floorAmm, AGENCY_CALLS.agencyDealLeave, [idArg(id)]);

export const agencyDealOfData = (id: string): string => bytesToHex(encodeCall(AGENCY_VIEWS.agencyDealOf.sig, [idArg(id)]));
export const agencyDealSplitData = (id: string, step: number): string => bytesToHex(encodeCall(AGENCY_VIEWS.agencyDealSplit.sig, [idArg(id), stepOk("agencyDealSplit", step)]));

export interface AgencyDealEvmRead {
  launchId: bigint; launcher: string; agency: string; asset: string; isToken: boolean;
  n: number; released: number; status: number; end: number; cancel: number; feeBps: number; agencyBps: number; nKols: number; nRequired: number; requiredMask: number;
  expiry: bigint; lockedAt: bigint; ref32: string; requiredHash: string;
  targets: bigint[]; amounts: bigint[]; kinds: number[]; armedAt: bigint[]; proof: number[]; proofEnds: bigint[]; proofHash: string[];
  volAtLock: bigint; kols: string[]; kolBps: number[]; state: number;
}
export function decodeAgencyDealOf(data: string | Uint8Array): AgencyDealEvmRead {
  const v = decodeAbi(AGENCY_VIEWS.agencyDealOf.ret, data)[0] as AbiValue[];
  const num = (x: AbiValue): number => Number(x as bigint);
  const nums = (x: AbiValue): number[] => (x as bigint[]).map(Number);
  const hex32 = (x: AbiValue): string => (typeof x === "string" ? x : bytesToHex(x as Uint8Array));
  return {
    launchId: v[0] as bigint, launcher: checksumAddress(v[1] as string), agency: checksumAddress(v[2] as string), asset: checksumAddress(v[3] as string), isToken: v[4] as boolean,
    n: num(v[5]), released: num(v[6]), status: num(v[7]), end: num(v[8]), cancel: num(v[9]), feeBps: num(v[10]), agencyBps: num(v[11]), nKols: num(v[12]), nRequired: num(v[13]), requiredMask: num(v[14]),
    expiry: v[15] as bigint, lockedAt: v[16] as bigint, ref32: hex32(v[17]), requiredHash: hex32(v[18]),
    targets: v[19] as bigint[], amounts: v[20] as bigint[], kinds: nums(v[21]), armedAt: v[22] as bigint[], proof: nums(v[23]), proofEnds: v[24] as bigint[], proofHash: (v[25] as AbiValue[]).map(hex32),
    volAtLock: v[26] as bigint, kols: (v[27] as string[]).map(checksumAddress), kolBps: nums(v[28]), state: num(v[29]),
  };
}

export function decodeAgencyDealSplit(data: string | Uint8Array): { fee: bigint; refs: bigint[]; feeRest: bigint; agencyTotal: bigint; parts: bigint[] } {
  const [fee, refs, feeRest, agencyTotal, parts] = decodeAbi(AGENCY_VIEWS.agencyDealSplit.ret, data) as [bigint, bigint[], bigint, bigint, bigint[]];
  return { fee, refs, feeRest, agencyTotal, parts };
}

export const AGENCY_EVM_EVENTS = {
  AgencyDealOpened: { sig: "AgencyDealOpened(uint256,bytes32,address,address,bytes32,address,bool,uint8,uint256[8],uint256[8],uint256,int64)", indexed: ["launchId", "deal", "launcher"], names: ["launchId", "deal", "launcher", "agency", "ref32", "asset", "isToken", "n", "targets", "amounts", "total", "expiry"] },
  AgencyDealTerms: { sig: "AgencyDealTerms(uint256,bytes32,uint8[8],uint8,uint16,uint16,bytes32,uint8)", indexed: ["launchId", "deal"], names: ["launchId", "deal", "kinds", "proofMask", "agencyBps", "feeBps", "requiredHash", "nRequired"] },
  AgencyDealRoster: { sig: "AgencyDealRoster(uint256,bytes32,uint8,address[10],uint16[10],uint16,int64,uint256)", indexed: ["launchId", "deal"], names: ["launchId", "deal", "nKols", "kols", "kolBps", "requiredMask", "lockedAt", "volAtLock"] },
  AgencyDealArmed: { sig: "AgencyDealArmed(uint256,bytes32,uint8,uint256,int64)", indexed: ["launchId", "deal"], names: ["launchId", "deal", "step", "value", "armedAt"] },
  AgencyDealReleased: { sig: "AgencyDealReleased(uint256,bytes32,uint8,uint8,uint256,uint256,address[3],uint256[3],uint256,uint256,uint256[10],uint256,uint256)", indexed: ["launchId", "deal"], names: ["launchId", "deal", "step", "kind", "amount", "fee", "tiers", "refs", "feeRest", "agencyTotal", "parts", "dust", "value"] },
  AgencyDealPaid: { sig: "AgencyDealPaid(uint256,bytes32,uint8,address,uint256,bool)", indexed: ["launchId", "deal", "payee"], names: ["launchId", "deal", "place", "payee", "amount", "owed"] },
  AgencyDealProof: { sig: "AgencyDealProof(uint256,bytes32,uint8,uint8,address,bytes32,int64)", indexed: ["launchId", "deal"], names: ["launchId", "deal", "step", "state", "by", "proofHash", "ends"] },
  AgencyDealCancel: { sig: "AgencyDealCancel(uint256,bytes32,uint8,uint8)", indexed: ["launchId", "deal"], names: ["launchId", "deal", "by", "agreed"] },
  AgencyDealEnded: { sig: "AgencyDealEnded(uint256,bytes32,uint8,uint256)", indexed: ["launchId", "deal"], names: ["launchId", "deal", "end", "back"] },
  AgencyDealLeft: { sig: "AgencyDealLeft(uint256,bytes32,uint8,address,uint16[10])", indexed: ["launchId", "deal"], names: ["launchId", "deal", "place", "kol", "kolBps"] },
} as const;
export type AgencyEvmEventName = keyof typeof AGENCY_EVM_EVENTS;

let topics: Map<string, AgencyEvmEventName> | undefined;
const TOPICS = (): Map<string, AgencyEvmEventName> => (topics ??= new Map((Object.keys(AGENCY_EVM_EVENTS) as AgencyEvmEventName[]).map((k) => [eventTopic(AGENCY_EVM_EVENTS[k].sig), k])));
export const agencyEvmEventTopic = (name: AgencyEvmEventName): string => eventTopic(AGENCY_EVM_EVENTS[name].sig);

const typesOf = (sig: string): string[] => sig.slice(sig.indexOf("(") + 1, -1).split(",");

export function decodeAgencyEvmLog(log: { topics: readonly string[]; data: string }): { name: AgencyEvmEventName; fields: Record<string, AbiValue> } | null {
  const name = TOPICS().get((log.topics[0] ?? "").toLowerCase());
  if (!name) return null;
  const ev = AGENCY_EVM_EVENTS[name];
  const types = typesOf(ev.sig);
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
