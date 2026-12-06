

import { decodeAbi, encodeCall } from "../evm/abi.js";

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
}         ;

const ZERO_ADDRESS = "0x" + "00".repeat(20);
const call = (sig                                , v            , value = 0n)             => ({ data: encodeCall(OFFICE_SIGNATURES[sig], v), value });
const u = (name        , x        , bits        )         => {
  if (x < 0n || x >= 1n << BigInt(bits)) throw new RangeError(`${name} is a u${bits}`);
  return x;
};
const id = (officeId        )         => {
  if (!/^0x[0-9a-fA-F]{64}$/.test(officeId) || /^0x0+$/.test(officeId)) throw new RangeError("officeId is 32 non-zero bytes (0x hex)");
  return officeId;
};

export const officeOpenCall = (p                                     )             => call("officeOpen", [id(p.officeId), p.quote]);
export const officeAddMemberCall = (p                                      )             => call("officeAddMember", [id(p.officeId), p.member]);
export const officeRemoveMemberCall = (p                                      )             => call("officeRemoveMember", [id(p.officeId), p.member]);
export const officeLeaveCall = (p                      )             => call("officeLeave", [id(p.officeId)]);

export const officeDepositCall = (p                                                             )             =>
  call("officeDeposit", [id(p.officeId), u("amount", p.amount, 256)], p.nativeQuote ? p.amount : 0n);
export const officeSetShareCall = (p                                                        )             => {
  if (!Number.isInteger(p.shareBps) || p.shareBps < 0 || p.shareBps > 10_000) throw new RangeError("shareBps is 0..=10000 (ShareSum)");
  return call("officeSetShare", [id(p.officeId), p.member, BigInt(p.shareBps)]);
};
export const officeBuyCall = (p                                                                          )             =>
  call("officeBuy", [id(p.officeId), u("launchId", p.launchId, 256), u("gross", p.gross, 256), u("minTokens", p.minTokens, 256)]);
export const officeSellCall = (p                                                                                       )             =>
  call("officeSell", [id(p.officeId), u("launchId", p.launchId, 256), p.buyer, u("tokens", p.tokens, 256), u("minOut", p.minOut, 256)]);

export const officeProposeControllerCall = (p                                       )             => call("officeProposeController", [id(p.officeId), p.member ?? ZERO_ADDRESS]);
export const officeAcceptControllerCall = (p                      )             => call("officeAcceptController", [id(p.officeId)]);
export const officeProposeMergeCall = (p                                                            )             => call("officeProposeMerge", [id(p.officeId), id(p.other), p.newController]);
export const officeAcceptMergeCall = (p                                                            )             => call("officeAcceptMerge", [id(p.officeId), id(p.other), p.newController]);
export const officeCancelMergeCall = (p                      )             => call("officeCancelMerge", [id(p.officeId)]);

export const officeMergeStepCall = (p                      )             => call("officeMergeStep", [id(p.officeId)]);
const nonZeroAddress = (name        , a        )         => {
  if (!/^0x[0-9a-fA-F]{40}$/.test(a) || /^0x0+$/.test(a)) throw new RangeError(`${name} is a non-zero address (OfficeMergeMismatch)`);
  return a;
};

export const officeProposeMergeIntoCall = (p                                                            )             =>
  call("officeProposeMergeInto", [id(p.officeId), id(p.other), nonZeroAddress("newController", p.newController)]);

export const officeMergeAbsentBCall = (p                                     )             => call("officeMergeAbsentB", [id(p.officeId), id(p.other)]);

export const officeMergeAbsentACall = (p                                     )             => call("officeMergeAbsentA", [id(p.officeId), id(p.other)]);
export const officeOfCall = (p                      )             => call("officeOf", [id(p.officeId)]);
export const officeMemberOfCall = (p                                      )             => call("officeMemberOf", [id(p.officeId), p.member]);
export const officeValueCall = (p                      )             => call("officeValue", [id(p.officeId)]);

export function decodeOfficeMemberOf(ret                     )                                      {
  const [units, shareBps] = decodeAbi(["uint256", "uint16"], ret)                    ;
  return { units, shareBps: Number(shareBps) };
}

export const decodeOfficeValue = (ret                     )         => decodeAbi(["uint256"], ret)[0]          ;
