

import { checksumAddress, decodeAbi, encodeAbi, encodeCall, eventTopic, hexToBytes, bytesToHex } from "../evm/abi.js";
import { keccak256 } from "../evm/keccak.js";

import { AGENCY_DEAL_BPS_MAX, AGENCY_KOLS_MAX, checkOpenAgency } from "../math/v2/escrowAgency.js";

const NATIVE = "0x0000000000000000000000000000000000000000";
const call = (to        , sig        , args            , value = 0n)          => ({ to, data: bytesToHex(encodeCall(sig, args)), value });
const b32 = (a        )             => {
  const h = a.toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{40}$/.test(h)) throw new RangeError(`not an address: ${a}`);
  const out = new Uint8Array(32);
  out.set(hexToBytes(h), 12);
  return out;
};

export function agencyDealId(launchId        , agency        , ref32            )         {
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
}         ;
const VIEW_TUPLE = "(uint256,address,address,address,bool,uint8,uint8,uint8,uint8,uint8,uint16,uint16,uint8,uint8,uint16,int64,int64,bytes32,bytes32,uint256[8],uint256[8],uint8[8],int64[8],uint8[8],int64[8],bytes32[8],uint256,address[10],uint16[10],uint8)";
export const AGENCY_VIEWS = {
  agencyDealOf: { sig: "agencyDealOf(bytes32)", ret: [VIEW_TUPLE] },
  agencyDealSplit: { sig: "agencyDealSplit(bytes32,uint8)", ret: ["uint256", "uint256[3]", "uint256", "uint256", "uint256[10]"] },
}         ;

const stepOk = (name        , step        )         => {
  if (!Number.isInteger(step) || step < 0 || step > 7) throw new RangeError(`${name}: step in 0..8 (DealEscrowSteps)`);
  return BigInt(step);
};
const idArg = (id        )             => {
  const b = hexToBytes(id);
  if (b.length !== 32) throw new RangeError("the deal id is 32 bytes");
  return b;
};

export function agencyDealOpenCall(p                                                                                                                                                                         )          {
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
  const terms             = [t.kinds.map(BigInt), [...t.targets], [...t.amounts], BigInt(t.proofMask), BigInt(t.agencyBps), t.requiredHash, BigInt(t.nRequired), t.expiry];
  return call(p.floorAmm, AGENCY_CALLS.agencyDealOpen, [p.launchId, p.agency, p.ref32, p.assetIsToken, terms], value);
}
export const agencyDealWithdrawCall = (floorAmm        , id        )          => call(floorAmm, AGENCY_CALLS.agencyDealWithdraw, [idArg(id)]);

export function agencyDealSetRosterCall(floorAmm        , id        , kols                   , kolBps                   , requiredMask        )          {
  if (kols.length < 1 || kols.length > AGENCY_KOLS_MAX || kolBps.length !== kols.length) throw new RangeError("agencyDealSetRoster: 1..=10 places, one share each (AgencyRoster)");
  return call(floorAmm, AGENCY_CALLS.agencyDealSetRoster, [idArg(id), [...kols], kolBps.map(BigInt), BigInt(requiredMask)]);
}
export const agencyDealArmCall = (floorAmm        , id        , step        )          => call(floorAmm, AGENCY_CALLS.agencyDealArm, [idArg(id), stepOk("agencyDealArm", step)]);

export const agencyDealReleaseCall = (floorAmm        , id        , step        )          => call(floorAmm, AGENCY_CALLS.agencyDealRelease, [idArg(id), stepOk("agencyDealRelease", step)]);
export const agencyDealRefundCall = (floorAmm        , id        )          => call(floorAmm, AGENCY_CALLS.agencyDealRefund, [idArg(id)]);
export const agencyDealCancelCall = (floorAmm        , id        )          => call(floorAmm, AGENCY_CALLS.agencyDealCancel, [idArg(id)]);
export function agencyDealSubmitProofCall(floorAmm        , id        , step        , proofHash            )          {
  if (proofHash.length !== 32) throw new RangeError("agencyDealSubmitProof: the hash is 32 bytes");
  return call(floorAmm, AGENCY_CALLS.agencyDealSubmitProof, [idArg(id), stepOk("agencyDealSubmitProof", step), proofHash]);
}
export const agencyDealObjectCall = (floorAmm        , id        , step        )          => call(floorAmm, AGENCY_CALLS.agencyDealObject, [idArg(id), stepOk("agencyDealObject", step)]);

export const agencyDealLeaveCall = (floorAmm        , id        )          => call(floorAmm, AGENCY_CALLS.agencyDealLeave, [idArg(id)]);

export const agencyDealOfData = (id        )         => bytesToHex(encodeCall(AGENCY_VIEWS.agencyDealOf.sig, [idArg(id)]));
export const agencyDealSplitData = (id        , step        )         => bytesToHex(encodeCall(AGENCY_VIEWS.agencyDealSplit.sig, [idArg(id), stepOk("agencyDealSplit", step)]));

export function decodeAgencyDealOf(data                     )                    {
  const v = decodeAbi(AGENCY_VIEWS.agencyDealOf.ret, data)[0]              ;
  const num = (x          )         => Number(x          );
  const nums = (x          )           => (x            ).map(Number);
  const hex32 = (x          )         => (typeof x === "string" ? x : bytesToHex(x              ));
  return {
    launchId: v[0]          , launcher: checksumAddress(v[1]          ), agency: checksumAddress(v[2]          ), asset: checksumAddress(v[3]          ), isToken: v[4]           ,
    n: num(v[5]), released: num(v[6]), status: num(v[7]), end: num(v[8]), cancel: num(v[9]), feeBps: num(v[10]), agencyBps: num(v[11]), nKols: num(v[12]), nRequired: num(v[13]), requiredMask: num(v[14]),
    expiry: v[15]          , lockedAt: v[16]          , ref32: hex32(v[17]), requiredHash: hex32(v[18]),
    targets: v[19]            , amounts: v[20]            , kinds: nums(v[21]), armedAt: v[22]            , proof: nums(v[23]), proofEnds: v[24]            , proofHash: (v[25]              ).map(hex32),
    volAtLock: v[26]          , kols: (v[27]            ).map(checksumAddress), kolBps: nums(v[28]), state: num(v[29]),
  };
}

export function decodeAgencyDealSplit(data                     )                                                                                         {
  const [fee, refs, feeRest, agencyTotal, parts] = decodeAbi(AGENCY_VIEWS.agencyDealSplit.ret, data)                                                ;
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
}         ;

let topics                                             ;
const TOPICS = ()                                  => (topics ??= new Map((Object.keys(AGENCY_EVM_EVENTS)                        ).map((k) => [eventTopic(AGENCY_EVM_EVENTS[k].sig), k])));
export const agencyEvmEventTopic = (name                    )         => eventTopic(AGENCY_EVM_EVENTS[name].sig);

const typesOf = (sig        )           => sig.slice(sig.indexOf("(") + 1, -1).split(",");

export function decodeAgencyEvmLog(log                                             )                                                                        {
  const name = TOPICS().get((log.topics[0] ?? "").toLowerCase());
  if (!name) return null;
  const ev = AGENCY_EVM_EVENTS[name];
  const types = typesOf(ev.sig);
  const idx = new Set        (ev.indexed);
  if (log.topics.length !== 1 + idx.size) throw new RangeError(`${name}: ${log.topics.length - 1} indexed topics, want ${idx.size}`);
  const fields                           = {};
  let t = 1;
  const bodyTypes           = [];
  const bodyNames           = [];
  ev.names.forEach((n, i) => {
    if (idx.has(n)) fields[n] = decodeAbi([types[i]], hexToBytes(log.topics[t++]))[0];
    else (bodyTypes.push(types[i]), bodyNames.push(n));
  });
  decodeAbi(bodyTypes, log.data).forEach((v, i) => (fields[bodyNames[i]] = v));
  return { name, fields };
}
