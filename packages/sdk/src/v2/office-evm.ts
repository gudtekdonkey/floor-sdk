

import { decodeAbi, encodeCall } from "../evm/abi.ts";
import type { AbiValue } from "../evm/abi.ts";

export interface OfficeCall {

  data: Uint8Array;

  value: bigint;
}

export const OFFICE_SIGNATURES = {
  officeOpen: "officeOpen(bytes32,address)",
  officeAddMember: "officeAddMember(bytes32,address)",
  officeRemoveMember: "officeRemoveMember(bytes32,address)",
  officeLeave: "officeLeave(bytes32)",
  officeDeposit: "officeDeposit(bytes32,uint256)",
  officeSetShare: "officeSetShare(bytes32,address,uint16)",
  officeBuy: "officeBuy(bytes32,uint256,uint256,uint256)",
  officeSell: "officeSell(bytes32,uint256,address,uint256,uint256)",
  officeProposeController: "officeProposeController(bytes32,address)",
  officeAcceptController: "officeAcceptController(bytes32)",
  officeProposeMerge: "officeProposeMerge(bytes32,bytes32,address)",
  officeAcceptMerge: "officeAcceptMerge(bytes32,bytes32,address)",
  officeProposeMergeInto: "officeProposeMergeInto(bytes32,bytes32,address)",
  officeMergeAbsentB: "officeMergeAbsentB(bytes32,bytes32)",
  officeMergeAbsentA: "officeMergeAbsentA(bytes32,bytes32)",
  officeCancelMerge: "officeCancelMerge(bytes32)",
  officeMergeStep: "officeMergeStep(bytes32)",
  officeOf: "officeOf(bytes32)",
  officeMemberOf: "officeMemberOf(bytes32,address)",
  officeValue: "officeValue(bytes32)",
} as const;

const ZERO_ADDRESS = "0x" + "00".repeat(20);
const call = (sig: keyof typeof OFFICE_SIGNATURES, v: AbiValue[], value = 0n): OfficeCall => ({ data: encodeCall(OFFICE_SIGNATURES[sig], v), value });
const u = (name: string, x: bigint, bits: number): bigint => {
  if (x < 0n || x >= 1n << BigInt(bits)) throw new RangeError(`${name} is a u${bits}`);
  return x;
};
const id = (officeId: string): string => {
  if (!/^0x[0-9a-fA-F]{64}$/.test(officeId) || /^0x0+$/.test(officeId)) throw new RangeError("officeId is 32 non-zero bytes (0x hex)");
  return officeId;
};

export const officeOpenCall = (p: { officeId: string; quote: string }): OfficeCall => call("officeOpen", [id(p.officeId), p.quote]);
export const officeAddMemberCall = (p: { officeId: string; member: string }): OfficeCall => call("officeAddMember", [id(p.officeId), p.member]);
export const officeRemoveMemberCall = (p: { officeId: string; member: string }): OfficeCall => call("officeRemoveMember", [id(p.officeId), p.member]);
export const officeLeaveCall = (p: { officeId: string }): OfficeCall => call("officeLeave", [id(p.officeId)]);

export const officeDepositCall = (p: { officeId: string; amount: bigint; nativeQuote?: boolean }): OfficeCall =>
  call("officeDeposit", [id(p.officeId), u("amount", p.amount, 256)], p.nativeQuote ? p.amount : 0n);
export const officeSetShareCall = (p: { officeId: string; member: string; shareBps: number }): OfficeCall => {
  if (!Number.isInteger(p.shareBps) || p.shareBps < 0 || p.shareBps > 10_000) throw new RangeError("shareBps is 0..=10000 (ShareSum)");
  return call("officeSetShare", [id(p.officeId), p.member, BigInt(p.shareBps)]);
};
export const officeBuyCall = (p: { officeId: string; launchId: bigint; gross: bigint; minTokens: bigint }): OfficeCall =>
  call("officeBuy", [id(p.officeId), u("launchId", p.launchId, 256), u("gross", p.gross, 256), u("minTokens", p.minTokens, 256)]);
export const officeSellCall = (p: { officeId: string; launchId: bigint; buyer: string; tokens: bigint; minOut: bigint }): OfficeCall =>
  call("officeSell", [id(p.officeId), u("launchId", p.launchId, 256), p.buyer, u("tokens", p.tokens, 256), u("minOut", p.minOut, 256)]);

export const officeProposeControllerCall = (p: { officeId: string; member?: string }): OfficeCall => call("officeProposeController", [id(p.officeId), p.member ?? ZERO_ADDRESS]);
export const officeAcceptControllerCall = (p: { officeId: string }): OfficeCall => call("officeAcceptController", [id(p.officeId)]);
export const officeProposeMergeCall = (p: { officeId: string; other: string; newController: string }): OfficeCall => call("officeProposeMerge", [id(p.officeId), id(p.other), p.newController]);
export const officeAcceptMergeCall = (p: { officeId: string; other: string; newController: string }): OfficeCall => call("officeAcceptMerge", [id(p.officeId), id(p.other), p.newController]);
export const officeCancelMergeCall = (p: { officeId: string }): OfficeCall => call("officeCancelMerge", [id(p.officeId)]);

export const officeMergeStepCall = (p: { officeId: string }): OfficeCall => call("officeMergeStep", [id(p.officeId)]);
const nonZeroAddress = (name: string, a: string): string => {
  if (!/^0x[0-9a-fA-F]{40}$/.test(a) || /^0x0+$/.test(a)) throw new RangeError(`${name} is a non-zero address (OfficeMergeMismatch)`);
  return a;
};

export const officeProposeMergeIntoCall = (p: { officeId: string; other: string; newController: string }): OfficeCall =>
  call("officeProposeMergeInto", [id(p.officeId), id(p.other), nonZeroAddress("newController", p.newController)]);

export const officeMergeAbsentBCall = (p: { officeId: string; other: string }): OfficeCall => call("officeMergeAbsentB", [id(p.officeId), id(p.other)]);

export const officeMergeAbsentACall = (p: { officeId: string; other: string }): OfficeCall => call("officeMergeAbsentA", [id(p.officeId), id(p.other)]);
export const officeOfCall = (p: { officeId: string }): OfficeCall => call("officeOf", [id(p.officeId)]);
export const officeMemberOfCall = (p: { officeId: string; member: string }): OfficeCall => call("officeMemberOf", [id(p.officeId), p.member]);
export const officeValueCall = (p: { officeId: string }): OfficeCall => call("officeValue", [id(p.officeId)]);

export function decodeOfficeMemberOf(ret: Uint8Array | string): { units: bigint; shareBps: number } {
  const [units, shareBps] = decodeAbi(["uint256", "uint16"], ret) as [bigint, bigint];
  return { units, shareBps: Number(shareBps) };
}

export const decodeOfficeValue = (ret: Uint8Array | string): bigint => decodeAbi(["uint256"], ret)[0] as bigint;
