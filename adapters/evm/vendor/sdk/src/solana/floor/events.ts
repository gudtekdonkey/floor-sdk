

import { hex } from "../../codec.ts";
import { EVENT_IX_TAG_LE, eventDiscriminator } from "../instruction.ts";
import { Reader, Writer } from "./borsh.ts";

type B = "pubkey" | "bool" | "u8" | "u16" | "u32" | "u64" | "i64" | "u128" | `bytes:${number}` | `u16[${number}]` | `u64[${number}]` | `u128[${number}]` | `i64[${number}]` | `pubkey[${number}]`;
type T = B | `${B}?`;
const S = (...f: [string, T][]): [string, T][] => f;

export const EVENTS: Record<string, [string, T][]> = {
  LaunchCreated: S(["launch", "pubkey"], ["mint", "pubkey"], ["quoteMint", "pubkey"], ["creator", "pubkey"], ["id", "u64"], ["presetId", "u8"], ["presetVersion", "u32"], ["presetHash", "bytes:32"], ["p0X64", "u128"], ["raise", "u64"], ["windowTokens", "u64"], ["creatorBuyTokens", "u64"], ["createFee", "u64"], ["name", "bytes:32"], ["symbol", "bytes:10"], ["slot", "u64"], ["ts", "i64"], ["listed", "bool"], ["quoteUsdCentsX64", "u128"], ["nativeCreateFee", "u64"]),

  Graduated: S(["launch", "pubkey"], ["windowPriceX64", "u128"], ["windowRaised", "u64"], ["windowTokens", "u64"], ["slot", "u64"], ["ts", "i64"], ["priceX64", "u128"]),
  PotsSwept: S(["launch", "pubkey"], ["amount", "u64"], ["reason", "u8"]),
  Claimed: S(["wallet", "pubkey"], ["sender", "pubkey"], ["launch", "pubkey"], ["quoteMint", "pubkey"], ["types", "u8"], ["creator", "u64"], ["creatorRef", "u64"], ["teamSlot", "u64"], ["traderRef", "u64"], ["extra", "u64"], ["amount", "u64"], ["teamBuy", "u64?"], ["shareBought", "u64?"], ["typesHi", "u8?"]),

  TeamShareBought: S(["launch", "pubkey"], ["member", "pubkey"], ["place", "u8"], ["spent", "u64"], ["refund", "u64"], ["tokens", "u64"], ["shareLeft", "u64"], ["boughtOwed", "u64"], ["day", "u64"], ["firstToday", "bool"], ["ts", "i64"]),
  PlatformWithdrawn: S(["launch", "pubkey"], ["quoteMint", "pubkey"], ["destination", "pubkey"], ["amount", "u64"], ["owedAfter", "u64"]),

  HolderWithdrawn: S(["launch", "pubkey"], ["quoteMint", "pubkey"], ["destination", "pubkey"], ["amount", "u64"], ["owedAfter", "u64"]),
  PresetWritten: S(["id", "u8"], ["rowVersion", "u32"], ["enabled", "bool"], ["deleted", "bool"]),
  QuoteWritten: S(["mint", "pubkey"], ["enabled", "bool"], ["createFee", "u64"], ["usdCentsX64", "u128"], ["admittedCaps", "u32"]),
  ConfigWritten: S(["authority", "pubkey"], ["pendingAuthority", "pubkey"], ["timelock", "pubkey"], ["referralAuthority", "pubkey"], ["createPaused", "bool"], ["holderDest", "pubkey"], ["nativeCreateFee", "u64"], ["treasury", "pubkey?"], ["priceUpdater", "pubkey?"], ["acceleratePaused", "bool?"]),

  MetadataBaseSet: S(["base", "bytes:72"], ["len", "u8"]),
  TeamSlotOpened: S(["launch", "pubkey"], ["rateBps", "u16"], ["price", "u64"]),
  TeamSlotMember: S(["launch", "pubkey"], ["index", "u8"], ["key", "bytes:32"], ["kind", "u8"], ["state", "u8"], ["paid", "u64"], ["requested", "u64"], ["bought", "u64"], ["boughtPpm", "u32"]),
  TraderRefOpened: S(["trader", "pubkey"], ["quoteMint", "pubkey"], ["tiers", "pubkey[3]"]),

  TraderLinkOpened: S(["trader", "pubkey"], ["tiers", "pubkey[3]"]),

  TraderRefCleared: S(["trader", "pubkey"], ["records", "u16"]),

  OgUserSet: S(["referrer", "pubkey"], ["from", "i64"], ["until", "i64"], ["count", "u16"]),

  OgUserRevoked: S(["referrer", "pubkey"], ["until", "i64"], ["count", "u16"]),

  OgSynced: S(["referrer", "pubkey"], ["records", "u16"]),
  CreatorBuyUnlocked: S(["launch", "pubkey"], ["creator", "pubkey"], ["tokens", "u64"], ["members", "u64[10]?"], ["paid", "u64?"]),
  RefOwedOpened: S(["referrer", "pubkey"], ["quoteMint", "pubkey"]),
  RefsRolled: S(["quoteMint", "pubkey"], ["traderRefs", "u16"], ["amount", "u64"]),
  GenesisAccepted: S(["oldSale", "pubkey"], ["count", "u16"], ["totalMigrated", "u64"], ["donation", "u64"]),
  HandleBound: S(["launch", "pubkey"], ["index", "u8"], ["handle", "bytes:32"], ["wallet", "pubkey"]),

  QuoteShort: S(["launch", "pubkey"], ["quoteVault", "u64"], ["quoteBooked", "u64"], ["short", "u64"], ["slot", "u64"]),
  BackingCredited: S(["launch", "pubkey"], ["donor", "pubkey"], ["amount", "u64"], ["fAfter", "u64"], ["slot", "u64"]),
  CutWithdrawn: S(["launch", "pubkey"], ["amount", "u64"], ["cutOwedAfter", "u64"]),

  RoleRegistered: S(["wallet", "pubkey"], ["page", "u16"], ["launch", "pubkey"], ["roles", "u8"]),
  ClaimsLutSet: S(["wallet", "pubkey"], ["lookupTable", "pubkey"]),

  NativeFeesWithdrawn: S(["destination", "pubkey"], ["amount", "u64"], ["owedAfter", "u64"]),

  GenesisContributed: S(["wallet", "pubkey"], ["amount", "u64"], ["walletTotal", "u64"], ["liveTotal", "u64"]),
  GenesisMigratedRefunded: S(["wallet", "pubkey"], ["amount", "u64"], ["liveTotal", "u64"]),

  GenesisOpened: S(["launch", "pubkey"], ["mint", "pubkey"], ["raised", "u64"], ["tokens", "u64"], ["donation", "u64"], ["p0X64", "u128"], ["weightTotal", "u64"], ["slotRateBps", "u16"], ["quoteMint", "pubkey?"], ["floorUsdcIn", "u64?"], ["refund", "u64?"], ["usdcExcess", "u64?"], ["solConverted", "u64?"], ["usdcConverted", "u64?"], ["solUnconverted", "u64?"], ["usdcRefund", "u64?"]),

  GenesisClaimed: S(["wallet", "pubkey"], ["migratedCredit", "u64"], ["phase3Credit", "u64"], ["tokens", "u64"], ["refund", "u64?"], ["listedCredit", "u64?"], ["usdcRefund", "u64?"]),

  GenesisRefundOwed: S(["wallet", "pubkey"], ["amount", "u64"], ["usdc", "u64?"]),

  GenesisRefundPaid: S(["wallet", "pubkey"], ["to", "pubkey"], ["amount", "u64"], ["usdc", "u64?"], ["usdcTo", "pubkey?"]),
  GenesisDustSwept: S(["launch", "pubkey"], ["amount", "u64"], ["usdc", "u64?"]),

  GenesisSolConverted: S(["caller", "pubkey"], ["lamports", "u64"], ["usdc", "u64"], ["solUsdCentsX64", "u128"], ["usdcUsdCentsX64", "u128"], ["discountBps", "u16"], ["solConverted", "u64"], ["usdcConverted", "u64"], ["usdcCaps", "u64"]),

  GenesisWagmiBought: S(["floorLaunch", "pubkey"], ["usdcIn", "u64"], ["floorOut", "u64"]),
  GenesisWagmiOpened: S(["launch", "pubkey"], ["mint", "pubkey"], ["floorIn", "u64"], ["tokens", "u64"], ["floorRefund", "u64"], ["p0X64", "u128"],

    ["quoteUsdCentsX64", "u128?"], ["capTokens", "u64?"], ["overCapFloor", "u64?"], ["overCapTokens", "u64?"]),
  GenesisWagmiClaimed: S(["wallet", "pubkey"], ["tokens", "u64"], ["floorBack", "u64"]),

  GenesisWagmiDustSwept: S(["launch", "pubkey"], ["floor", "u64"]),

  GenesisListedContributed: S(["wallet", "pubkey"], ["amount", "u64"], ["walletListed", "u64"], ["allowanceLeft", "u64"], ["liveTotal", "u64"]),

  GenesisListRootSet: S(["signer", "pubkey"], ["oldRoot", "bytes:32"], ["newRoot", "bytes:32"]),

  BurnsSynced: S(["launch", "pubkey"], ["incinerated", "u64"], ["supply", "u64"], ["sOut", "u64"], ["floorAfterX64", "u128"], ["slot", "u64"]),

  TokensBurned: S(["launch", "pubkey"], ["wallet", "pubkey"], ["role", "u8"], ["place", "u8"], ["fromTeamBuy", "u64"], ["fromWallet", "u64"], ["balanceBefore", "u64"], ["owedAfter", "u64"], ["split", "u64[10]"], ["supply", "u64"], ["sOut", "u64"], ["floorAfterX64", "u128"], ["slot", "u64"], ["fromShareBought", "u64?"]),

  DealFeePaid: S(["launch", "pubkey"], ["place", "u8"], ["member", "pubkey"], ["owed", "u64"], ["fee", "u64"],

    ["agencyPart", "u64"]),
  PlatformCredited: S(["launch", "pubkey"], ["payer", "pubkey"], ["quoteMint", "pubkey"], ["amount", "u64"], ["memo", "bytes:32"]),
  TeamSlotDealFee: S(["launch", "pubkey"], ["index", "u8"], ["key", "bytes:32"], ["dealFeeBps", "u16"]),

  TeamSlotAgency: S(["launch", "pubkey"], ["index", "u8"], ["key", "bytes:32"], ["agency", "pubkey"], ["agencyBps", "u16"]),
  DealFeeCapSet: S(["capBps", "u16"]),

  DealEscrowOpened: S(["launch", "pubkey"], ["escrow", "pubkey"], ["launcher", "pubkey"], ["kol", "pubkey"], ["ref32", "bytes:32"], ["assetMint", "pubkey"], ["kind", "u8"], ["n", "u8"], ["targets", "u128[8]"], ["amounts", "u64[8]"], ["total", "u64"], ["expiry", "i64"]),
  DealEscrowArmed: S(["launch", "pubkey"], ["escrow", "pubkey"], ["ref32", "bytes:32"], ["step", "u8"], ["marketCap", "u128"], ["armedAt", "i64"], ["armedSlot", "u64"]),
  DealEscrowReleased: S(["launch", "pubkey"], ["escrow", "pubkey"], ["ref32", "bytes:32"], ["step", "u8"], ["kol", "pubkey"], ["amount", "u64"], ["fee", "u64"], ["marketCap", "u128"]),
  DealEscrowRefunded: S(["launch", "pubkey"], ["escrow", "pubkey"], ["ref32", "bytes:32"], ["launcher", "pubkey"], ["amount", "u64"]),
  DealEscrowCancelAgreed: S(["launch", "pubkey"], ["escrow", "pubkey"], ["ref32", "bytes:32"], ["by", "pubkey"], ["party", "u8"], ["agreed", "u8"]),
  DealEscrowCancelled: S(["launch", "pubkey"], ["escrow", "pubkey"], ["ref32", "bytes:32"], ["launcher", "pubkey"], ["amount", "u64"]),

  RefVolumeOpened: S(["launch", "pubkey"], ["referrer", "pubkey"]),
  DealEscrowTermsV3: S(["launch", "pubkey"], ["escrow", "pubkey"], ["ref32", "bytes:32"], ["kinds", "bytes:8"], ["proofMask", "u8"], ["agency", "pubkey"], ["agencyBps", "u16"], ["volAtLock", "u128"]),
  DealEscrowSplit: S(["launch", "pubkey"], ["escrow", "pubkey"], ["ref32", "bytes:32"], ["step", "u8"], ["kind", "u8"], ["kol", "pubkey"], ["kolPart", "u64"], ["agency", "pubkey"], ["agencyPart", "u64"], ["tiers", "pubkey[3]"], ["refs", "u64[3]"], ["feeRest", "u64"]),
  DealEscrowProofSubmitted: S(["launch", "pubkey"], ["escrow", "pubkey"], ["ref32", "bytes:32"], ["step", "u8"], ["proofHash", "bytes:32"], ["state", "u8"], ["windowEnds", "i64"]),
  DealEscrowProofObjected: S(["launch", "pubkey"], ["escrow", "pubkey"], ["ref32", "bytes:32"], ["step", "u8"]),

  GenesisPublicStarted: S(["signer", "pubkey"], ["at", "i64"]),

  GenesisEndSet: S(["signer", "pubkey"], ["oldEndsAt", "i64"], ["newEndsAt", "i64"]),

  AgencyPlaceOffered: S(["launch", "pubkey"], ["agency", "pubkey"], ["creator", "pubkey"], ["shares", "u64"], ["dealFeeBps", "u16"], ["agencyBpsMax", "u16"], ["expiry", "i64"], ["ref32", "bytes:32"]),
  AgencyPlaceOfferClosed: S(["launch", "pubkey"], ["agency", "pubkey"], ["by", "pubkey"], ["reason", "u8"]),
  AgencyPlaceAccepted: S(["launch", "pubkey"], ["place", "u8"], ["agency", "pubkey"], ["agencyBps", "u16"], ["sharesAdded", "u64"], ["unitsMinted", "u128"], ["unitsTotal", "u128"], ["reserve", "u128"], ["topup", "u8"], ["ref32", "bytes:32"]),
  AgencyPoolSettled: S(["pool", "pubkey"], ["gross", "u64"], ["fee", "u64"], ["agencyPart", "u64"], ["kolPool", "u64"], ["units", "u128"], ["acc", "u64[4]"], ["bookedAfter", "u64"], ["agencyOwedAfter", "u64"]),
  AgencyDeal2Released: S(["pool", "pubkey"], ["step", "u8"], ["kind", "u8"], ["amount", "u64"], ["fee", "u64"], ["refs", "u64[3]"], ["feeRest", "u64"], ["agencyPart", "u64"], ["kolPool", "u64"], ["value", "u128"]),
  AgencyPosChanged: S(["pool", "pubkey"], ["kol", "pubkey"], ["op", "u8"], ["unitsBefore", "u128"], ["unitsAfter", "u128"], ["unitsTotal", "u128"], ["reserve", "u128"], ["agencyBps", "u16"], ["owedAfter", "u64"], ["by", "pubkey"], ["volSrc", "u8"]),
  AgencyPosClosed: S(["pool", "pubkey"], ["kol", "pubkey"], ["rentPayer", "pubkey"], ["lamports", "u64"]),
  AgencyCutLowered: S(["pool", "pubkey"], ["from", "u16"], ["to", "u16"]),
  AgencyReserveDropped: S(["pool", "pubkey"], ["units", "u128"], ["amount", "u64"]),
  AgencyPaid: S(["pool", "pubkey"], ["payee", "pubkey"], ["role", "u8"], ["asset", "pubkey"], ["amount", "u64"], ["owed", "bool"]),
  AgencyVolumePoked: S(["pool", "pubkey"], ["kol", "pubkey"], ["delta", "u128"], ["volSum", "u128"]),
  AgencyDeal2Opened: S(["launch", "pubkey"], ["deal", "pubkey"], ["launcher", "pubkey"], ["agency", "pubkey"], ["ref32", "bytes:32"], ["assetMint", "pubkey"], ["kind", "u8"], ["n", "u8"], ["targets", "u128[8]"], ["amounts", "u64[8]"], ["total", "u64"], ["expiry", "i64"]),
  AgencyDeal2Terms: S(["launch", "pubkey"], ["deal", "pubkey"], ["kinds", "bytes:8"], ["proofMask", "u8"], ["agencyBps", "u16"], ["feeBps", "u16"], ["requiredHash", "bytes:32"], ["nRequired", "u8"]),
  AgencyDeal2Locked: S(["launch", "pubkey"], ["deal", "pubkey"], ["nKols", "u32"], ["unitsTotal", "u128"], ["reserve", "u128"], ["lockedAt", "i64"], ["volAtLock", "u128"]),
  AgencyDeal2Armed: S(["launch", "pubkey"], ["deal", "pubkey"], ["step", "u8"], ["value", "u128"], ["armedAt", "i64"]),
  AgencyDeal2Proof: S(["launch", "pubkey"], ["deal", "pubkey"], ["step", "u8"], ["state", "u8"], ["by", "pubkey"], ["proofHash", "bytes:32"], ["ends", "i64"]),
  AgencyDeal2Cancel: S(["launch", "pubkey"], ["deal", "pubkey"], ["by", "pubkey"], ["agreed", "u8"]),
  AgencyDeal2Ended: S(["launch", "pubkey"], ["deal", "pubkey"], ["end", "u8"], ["back", "u64"]),
  AgencyDeal2Closed: S(["launch", "pubkey"], ["deal", "pubkey"], ["agency", "pubkey"], ["delta", "u64"]),

  TeamShareGiven: S(["launch", "pubkey"], ["fromIndex", "u8"], ["toIndex", "u8"], ["toKind", "u8"], ["toKey", "pubkey"], ["units", "u64"], ["fromPaid", "u64"], ["toPaid", "u64"]),
  TeamSharePushed: S(["launch", "pubkey"], ["index", "u8"], ["toKind", "u8"], ["to", "pubkey"], ["amount", "u64"]),
  TeamShareReceived: S(["launch", "pubkey"], ["from", "pubkey"], ["fromIndex", "u8"], ["amount", "u64"], ["creatorRef", "u64[3]"]),
  TeamProposalOpened: S(["launch", "pubkey"], ["action", "u8"], ["proposer", "pubkey"], ["nonce", "u64"], ["expiresAt", "i64"], ["voting", "u64"]),
  TeamVoteCast: S(["launch", "pubkey"], ["action", "u8"], ["nonce", "u64"], ["voter", "pubkey"], ["index", "u8"], ["yes", "bool"], ["weight", "u64"], ["yesTotal", "u64"], ["noTotal", "u64"]),

  TeamVoteAbstained: S(["launch", "pubkey"], ["action", "u8"], ["nonce", "u64"], ["voter", "pubkey"], ["index", "u8"], ["weight", "u64"], ["voting", "u64"]),
  TeamHolderVote: S(["launch", "pubkey"], ["action", "u8"], ["nonce", "u64"], ["wallet", "pubkey"], ["yes", "bool"], ["amount", "u64"], ["lockUntil", "i64"], ["yesTotal", "u64"], ["noTotal", "u64"]),
  TeamProposalPassed: S(["launch", "pubkey"], ["action", "u8"], ["nonce", "u64"]),
  TeamProposalFailed: S(["launch", "pubkey"], ["action", "u8"], ["nonce", "u64"]),
  TeamProposalWithdrawn: S(["launch", "pubkey"], ["action", "u8"], ["nonce", "u64"]),
  TeamProposalSpent: S(["launch", "pubkey"], ["action", "u8"], ["nonce", "u64"]),

  TeamAddProposed: S(["launch", "pubkey"], ["action", "u8"], ["nonce", "u64"], ["key", "pubkey"], ["kind", "u8"], ["amount", "u64"], ["dealFeeBps", "u16"], ["agency", "pubkey"], ["agencyBps", "u16"]),

  TeamSetupClosed: S(["launch", "pubkey"], ["by", "pubkey"]),

  TeamLaunchVoteProposed: S(["launch", "pubkey"], ["nonce", "u64"], ["target", "pubkey"], ["targetAction", "u8"], ["targetNonce", "u64"], ["yes", "bool"]),

  TeamRecycleSet: S(["launch", "pubkey"], ["on", "bool"]),
  TeamBurnProposed: S(["launch", "pubkey"], ["nonce", "u64"], ["bps", "u16"]),
  TeamStackOfferProposed: S(["launch", "pubkey"], ["nonce", "u64"], ["offerNonce", "u64"], ["amount", "u64"], ["mode", "u8"], ["priceX64", "u128"], ["discountBps", "u16"], ["lockSecs", "u32"], ["minFill", "u64"], ["expiresAt", "i64"], ["buyer", "pubkey"]),
  TeamTailPlaceProposed: S(["launch", "pubkey"], ["nonce", "u64"], ["lo", "u128"], ["hi", "u128"], ["tokens", "u64"], ["terms", "u16[4]"]),
  TeamTailPullProposed: S(["launch", "pubkey"], ["nonce", "u64"], ["id", "u8"]),

  EscrowOpened: S(["escrow", "pubkey"], ["depositor", "pubkey"], ["nonce", "u64"], ["payee", "pubkey"], ["fallback", "pubkey"], ["assetMint", "pubkey"], ["amount", "u64"], ["launch", "pubkey"], ["askMint", "pubkey"], ["askFrom", "pubkey"], ["askTo", "pubkey"], ["deadline", "i64"], ["feeBps", "u16"], ["volAtOpen", "u128"], ["n", "u8"], ["kinds", "bytes:8"], ["targets", "u128[8]"], ["amounts", "u64[8]"], ["holds", "u64[8]"], ["proofMask", "u8"], ["volSrc", "u8"], ["partyKinds", "bytes:3?"]),
  EscrowArmed: S(["escrow", "pubkey"], ["step", "u8"], ["value", "u128"], ["metAt", "i64"]),
  EscrowPaid: S(["escrow", "pubkey"], ["step", "u8"], ["payer", "pubkey"], ["askAmount", "u64"], ["received", "u64"], ["paidAt", "i64"]),
  EscrowReleased: S(["escrow", "pubkey"], ["step", "u8"], ["to", "pubkey"], ["amount", "u64"], ["fee", "u64"], ["partyKind", "u8?"]),
  EscrowCollected: S(["escrow", "pubkey"], ["to", "pubkey"], ["amount", "u64"], ["partyKind", "u8?"]),
  EscrowRefunded: S(["escrow", "pubkey"], ["to", "pubkey"], ["steps", "u8"], ["amount", "u64"], ["partyKind", "u8?"]),
  EscrowConceded: S(["escrow", "pubkey"], ["step", "u8"], ["direction", "u8"], ["by", "pubkey"], ["to", "pubkey"], ["amount", "u64"], ["fee", "u64"]),
  EscrowStepCancelled: S(["escrow", "pubkey"], ["step", "u8"], ["to", "pubkey"], ["amount", "u64"]),
  EscrowProofSubmitted: S(["escrow", "pubkey"], ["step", "u8"], ["proofHash", "bytes:32"], ["state", "u8"], ["windowEnds", "i64"]),
  EscrowObjected: S(["escrow", "pubkey"], ["step", "u8"]),
  EscrowOpenSet: S(["bits", "u64"], ["open", "bool"]),
  EscrowClosed: S(["escrow", "pubkey"], ["depositor", "pubkey"], ["stray", "u64"]),
};

export const SWEPT_BURN = 0;
export const SWEPT_EXIT = 1;

export const SWEPT_DUST = 3;

let disc: Map<string, string> | undefined;
const DISC = (): Map<string, string> => (disc ??= new Map(Object.keys(EVENTS).map((n) => [hex(eventDiscriminator(n)), n])));

function readField(r: Reader, t: B): unknown {
  switch (t) {
    case "pubkey":
      return r.pubkey();
    case "bool":
      return r.bool();
    case "u8":
      return r.u8();
    case "u16":
      return r.u16();
    case "u32":
      return r.u32();
    case "u64":
      return r.u64();
    case "i64":
      return r.i64();
    case "u128":
      return r.u128();
  }
  const m = /^(\w+)[:[](\d+)\]?$/.exec(t)!;
  const n = Number(m[2]);
  if (m[1] === "bytes") return r.bytes(n);
  if (m[1] === "u64") return Array.from({ length: n }, () => r.u64());
  if (m[1] === "u128") return Array.from({ length: n }, () => r.u128());
  if (m[1] === "i64") return Array.from({ length: n }, () => r.i64());
  if (m[1] === "u16") return Array.from({ length: n }, () => r.u16());
  return Array.from({ length: n }, () => r.pubkey());
}

export interface FloorEvent {
  name: string;
  fields: Record<string, any>;
}

export function decodeEventData(data: Uint8Array): FloorEvent | null {
  const name = DISC().get(hex(data.slice(0, 8)));
  if (!name) return null;
  const r = new Reader(data.slice(8));
  const fields: Record<string, any> = {};
  let ended = false;
  for (const [f, t] of EVENTS[name]) {
    if (t.endsWith("?")) {

      if (ended || r.o === r.b.length) {
        ended = true;
        fields[f] = null;
        continue;
      }
      fields[f] = readField(r, t.slice(0, -1) as B);
      continue;
    }
    if (ended) throw new RangeError(`${name}: a required field ${f} after an absent appended one`);
    fields[f] = readField(r, t as B);
  }

  if (r.o !== r.b.length) throw new RangeError(`${name}: ${r.b.length} body bytes, the schema reads ${r.o}`);
  return { name, fields };
}

export function decodeEventCpi(ixData: Uint8Array): FloorEvent | null {
  if (ixData.length < 16 || hex(ixData.slice(0, 8)) !== hex(EVENT_IX_TAG_LE)) return null;
  return decodeEventData(ixData.slice(8));
}

function writeField(w: Writer, t: B, v: any): void {
  const m = /^(\w+)[:[](\d+)\]?$/.exec(t);
  if (m && !["u8", "u16", "u32", "u64", "u128"].includes(t)) {
    const n = Number(m[2]);
    if (v.length !== n) throw new RangeError(`${t}: ${v.length} values`);
    if (m[1] === "bytes") w.bytes(v);
    else for (const x of v) writeField(w, m[1] as B, x);
    return;
  }
  if (t === "i64") w.uint(BigInt.asUintN(64, v), 8);
  else (w as any)[t](v);
}

export function encodeFloorEventData(e: FloorEvent): Uint8Array {
  const sch = EVENTS[e.name];
  if (!sch) throw new RangeError(`not a floor_amm event: ${e.name}`);
  const w = new Writer().bytes(eventDiscriminator(e.name));
  let ended = false;
  for (const [f, t] of sch) {
    const v = e.fields[f];
    if (t.endsWith("?")) {
      if (ended || v === null || v === undefined) ended = true;
      else writeField(w, t.slice(0, -1) as B, v);
      continue;
    }
    if (ended) throw new RangeError(`${e.name}: a required field ${f} after an absent appended one`);
    writeField(w, t as B, v);
  }
  return w.done();
}
