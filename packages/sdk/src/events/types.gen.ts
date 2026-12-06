

export interface SolLaunchCreatedFields {
  launch: string;
  mint: string;
  quoteMint: string;
  creator: string;
  id: bigint;
  presetId: number;
  presetVersion: number;
  presetHash: Uint8Array;
  p0X64: bigint;
  raise: bigint;
  windowTokens: bigint;
  creatorBuyTokens: bigint;
  createFee: bigint;
  name: Uint8Array;
  symbol: Uint8Array;
  slot: bigint;
  ts: bigint;
  listed: boolean;
  quoteUsdCentsX64: bigint;
  nativeCreateFee: bigint;
}
export interface SolGraduatedFields {
  launch: string;
  windowPriceX64: bigint;
  windowRaised: bigint;
  windowTokens: bigint;
  slot: bigint;
  ts: bigint;
  priceX64: bigint;
}
export interface SolPotsSweptFields {
  launch: string;
  amount: bigint;
  reason: number;
}
export interface SolClaimedFields {
  wallet: string;
  sender: string;
  launch: string;
  quoteMint: string;
  types: number;
  creator: bigint;
  creatorRef: bigint;
  teamSlot: bigint;
  traderRef: bigint;
  extra: bigint;
  amount: bigint;
  teamBuy: bigint | null;
  shareBought: bigint | null;
  typesHi: number | null;
}
export interface SolTeamShareBoughtFields {
  launch: string;
  member: string;
  place: number;
  spent: bigint;
  refund: bigint;
  tokens: bigint;
  shareLeft: bigint;
  boughtOwed: bigint;
  day: bigint;
  firstToday: boolean;
  ts: bigint;
}
export interface SolPlatformWithdrawnFields {
  launch: string;
  quoteMint: string;
  destination: string;
  amount: bigint;
  owedAfter: bigint;
}
export interface SolHolderWithdrawnFields {
  launch: string;
  quoteMint: string;
  destination: string;
  amount: bigint;
  owedAfter: bigint;
}
export interface SolPresetWrittenFields {
  id: number;
  rowVersion: number;
  enabled: boolean;
  deleted: boolean;
}
export interface SolQuoteWrittenFields {
  mint: string;
  enabled: boolean;
  createFee: bigint;
  usdCentsX64: bigint;
  admittedCaps: number;
}
export interface SolConfigWrittenFields {
  authority: string;
  pendingAuthority: string;
  timelock: string;
  referralAuthority: string;
  createPaused: boolean;
  holderDest: string;
  nativeCreateFee: bigint;
  treasury: string | null;
  priceUpdater: string | null;
}
export interface SolMetadataBaseSetFields {
  base: Uint8Array;
  len: number;
}
export interface SolTeamSlotOpenedFields {
  launch: string;
  rateBps: number;
  price: bigint;
}
export interface SolTeamSlotMemberFields {
  launch: string;
  index: number;
  key: Uint8Array;
  kind: number;
  state: number;
  paid: bigint;
  requested: bigint;
  bought: bigint;
  boughtPpm: number;
}
export interface SolTraderRefOpenedFields {
  trader: string;
  quoteMint: string;
  tiers: string[];
}
export interface SolTraderLinkOpenedFields {
  trader: string;
  tiers: string[];
}
export interface SolTraderRefClearedFields {
  trader: string;
  records: number;
}
export interface SolOgUserSetFields {
  referrer: string;
  from: bigint;
  until: bigint;
  count: number;
}
export interface SolOgUserRevokedFields {
  referrer: string;
  until: bigint;
  count: number;
}
export interface SolOgSyncedFields {
  referrer: string;
  records: number;
}
export interface SolCreatorBuyUnlockedFields {
  launch: string;
  creator: string;
  tokens: bigint;
  members: bigint[] | null;
  paid: bigint | null;
}
export interface SolRefOwedOpenedFields {
  referrer: string;
  quoteMint: string;
}
export interface SolRefsRolledFields {
  quoteMint: string;
  traderRefs: number;
  amount: bigint;
}
export interface SolGenesisAcceptedFields {
  oldSale: string;
  count: number;
  totalMigrated: bigint;
  donation: bigint;
}
export interface SolHandleBoundFields {
  launch: string;
  index: number;
  handle: Uint8Array;
  wallet: string;
}
export interface SolQuoteShortFields {
  launch: string;
  quoteVault: bigint;
  quoteBooked: bigint;
  short: bigint;
  slot: bigint;
}
export interface SolBackingCreditedFields {
  launch: string;
  donor: string;
  amount: bigint;
  fAfter: bigint;
  slot: bigint;
}
export interface SolCutWithdrawnFields {
  launch: string;
  amount: bigint;
  cutOwedAfter: bigint;
}
export interface SolRoleRegisteredFields {
  wallet: string;
  page: number;
  launch: string;
  roles: number;
}
export interface SolClaimsLutSetFields {
  wallet: string;
  lookupTable: string;
}
export interface SolNativeFeesWithdrawnFields {
  destination: string;
  amount: bigint;
  owedAfter: bigint;
}
export interface SolGenesisContributedFields {
  wallet: string;
  amount: bigint;
  walletTotal: bigint;
  liveTotal: bigint;
}
export interface SolGenesisMigratedRefundedFields {
  wallet: string;
  amount: bigint;
  liveTotal: bigint;
}
export interface SolGenesisOpenedFields {
  launch: string;
  mint: string;
  raised: bigint;
  tokens: bigint;
  donation: bigint;
  p0X64: bigint;
  weightTotal: bigint;
  slotRateBps: number;
  quoteMint: string | null;
  floorUsdcIn: bigint | null;
  refund: bigint | null;
  usdcExcess: bigint | null;
  solConverted: bigint | null;
  usdcConverted: bigint | null;
  solUnconverted: bigint | null;
  usdcRefund: bigint | null;
}
export interface SolGenesisClaimedFields {
  wallet: string;
  migratedCredit: bigint;
  phase3Credit: bigint;
  tokens: bigint;
  refund: bigint | null;
  listedCredit: bigint | null;
  usdcRefund: bigint | null;
}
export interface SolGenesisRefundOwedFields {
  wallet: string;
  amount: bigint;
  usdc: bigint | null;
}
export interface SolGenesisRefundPaidFields {
  wallet: string;
  to: string;
  amount: bigint;
  usdc: bigint | null;
  usdcTo: string | null;
}
export interface SolGenesisDustSweptFields {
  launch: string;
  amount: bigint;
  usdc: bigint | null;
}
export interface SolGenesisSolConvertedFields {
  caller: string;
  lamports: bigint;
  usdc: bigint;
  solUsdCentsX64: bigint;
  usdcUsdCentsX64: bigint;
  discountBps: number;
  solConverted: bigint;
  usdcConverted: bigint;
  usdcCaps: bigint;
}
export interface SolGenesisWagmiBoughtFields {
  floorLaunch: string;
  usdcIn: bigint;
  floorOut: bigint;
}
export interface SolGenesisWagmiOpenedFields {
  launch: string;
  mint: string;
  floorIn: bigint;
  tokens: bigint;
  floorRefund: bigint;
  p0X64: bigint;
  quoteUsdCentsX64: bigint | null;
  capTokens: bigint | null;
  overCapFloor: bigint | null;
  overCapTokens: bigint | null;
}
export interface SolGenesisWagmiClaimedFields {
  wallet: string;
  tokens: bigint;
  floorBack: bigint;
}
export interface SolGenesisWagmiDustSweptFields {
  launch: string;
  floor: bigint;
}
export interface SolGenesisListedContributedFields {
  wallet: string;
  amount: bigint;
  walletListed: bigint;
  allowanceLeft: bigint;
  liveTotal: bigint;
}
export interface SolGenesisListRootSetFields {
  signer: string;
  oldRoot: Uint8Array;
  newRoot: Uint8Array;
}
export interface SolBurnsSyncedFields {
  launch: string;
  incinerated: bigint;
  supply: bigint;
  sOut: bigint;
  floorAfterX64: bigint;
  slot: bigint;
}
export interface SolTokensBurnedFields {
  launch: string;
  wallet: string;
  role: number;
  place: number;
  fromTeamBuy: bigint;
  fromWallet: bigint;
  balanceBefore: bigint;
  owedAfter: bigint;
  split: bigint[];
  supply: bigint;
  sOut: bigint;
  floorAfterX64: bigint;
  slot: bigint;
  fromShareBought: bigint | null;
}
export interface SolDealFeePaidFields {
  launch: string;
  place: number;
  member: string;
  owed: bigint;
  fee: bigint;
  agencyPart: bigint;
}
export interface SolPlatformCreditedFields {
  launch: string;
  payer: string;
  quoteMint: string;
  amount: bigint;
  memo: Uint8Array;
}
export interface SolTeamSlotDealFeeFields {
  launch: string;
  index: number;
  key: Uint8Array;
  dealFeeBps: number;
}
export interface SolTeamSlotAgencyFields {
  launch: string;
  index: number;
  key: Uint8Array;
  agency: string;
  agencyBps: number;
}
export interface SolDealFeeCapSetFields {
  capBps: number;
}
export interface SolDealEscrowOpenedFields {
  launch: string;
  escrow: string;
  launcher: string;
  kol: string;
  ref32: Uint8Array;
  assetMint: string;
  kind: number;
  n: number;
  targets: bigint[];
  amounts: bigint[];
  total: bigint;
  expiry: bigint;
}
export interface SolDealEscrowArmedFields {
  launch: string;
  escrow: string;
  ref32: Uint8Array;
  step: number;
  marketCap: bigint;
  armedAt: bigint;
  armedSlot: bigint;
}
export interface SolDealEscrowReleasedFields {
  launch: string;
  escrow: string;
  ref32: Uint8Array;
  step: number;
  kol: string;
  amount: bigint;
  fee: bigint;
  marketCap: bigint;
}
export interface SolDealEscrowRefundedFields {
  launch: string;
  escrow: string;
  ref32: Uint8Array;
  launcher: string;
  amount: bigint;
}
export interface SolDealEscrowCancelAgreedFields {
  launch: string;
  escrow: string;
  ref32: Uint8Array;
  by: string;
  party: number;
  agreed: number;
}
export interface SolDealEscrowCancelledFields {
  launch: string;
  escrow: string;
  ref32: Uint8Array;
  launcher: string;
  amount: bigint;
}
export interface SolRefVolumeOpenedFields {
  launch: string;
  referrer: string;
}
export interface SolDealEscrowTermsV3Fields {
  launch: string;
  escrow: string;
  ref32: Uint8Array;
  kinds: Uint8Array;
  proofMask: number;
  agency: string;
  agencyBps: number;
  volAtLock: bigint;
}
export interface SolDealEscrowSplitFields {
  launch: string;
  escrow: string;
  ref32: Uint8Array;
  step: number;
  kind: number;
  kol: string;
  kolPart: bigint;
  agency: string;
  agencyPart: bigint;
  tiers: string[];
  refs: bigint[];
  feeRest: bigint;
}
export interface SolDealEscrowProofSubmittedFields {
  launch: string;
  escrow: string;
  ref32: Uint8Array;
  step: number;
  proofHash: Uint8Array;
  state: number;
  windowEnds: bigint;
}
export interface SolDealEscrowProofObjectedFields {
  launch: string;
  escrow: string;
  ref32: Uint8Array;
  step: number;
}
export interface SolGenesisPublicStartedFields {
  signer: string;
  at: bigint;
}
export interface SolGenesisEndSetFields {
  signer: string;
  oldEndsAt: bigint;
  newEndsAt: bigint;
}
export interface SolLaunchCreatedV2Fields {
  launch: string;
  mint: string;
  quoteMint: string;
  creator: string;
  id: bigint;
  presetId: number;
  presetVersion: number;
  presetHash: Uint8Array;
  p0X64: bigint;
  raise: bigint;
  windowTokens: bigint;
  creatorBuyTokens: bigint;
  createFee: bigint;
  name: Uint8Array;
  symbol: Uint8Array;
  slot: bigint;
  ts: bigint;
  listed: boolean;
  quoteUsdCentsX64: bigint;
  nativeCreateFee: bigint;
  rowVersion: number;
  sqrtP0: bigint;
}
export interface SolTradeFields {
  launch: string;
  trader: string;
  isBuy: boolean;
  quoteGross: bigint;
  quoteNet: bigint;
  refund: bigint;
  tokens: bigint;
  fees: bigint[];
  traderRef: bigint;
  fromResale: bigint;
  fromFirst: bigint;
  unfilled: bigint;
  sqrtBefore: bigint;
  sqrtAfter: bigint;
  sqrtF: bigint;
  floor: bigint;
  cushion: bigint;
  sCirc: bigint;
  steps: number;
  budgetHit: boolean;
  slot: bigint;
  ts: bigint;
  kind: number;
  creatorRef: bigint;
  recipient: string;
  bidMoney: bigint;
  msPaid: bigint[];
}
export interface SolHolderPositionOpenedFields {
  launch: string;
  owner: string;
  amount: bigint;
}
export interface SolHolderPositionClosedFields {
  launch: string;
  owner: string;
  amount: bigint;
  paid: bigint;
}
export interface SolHolderIndexRolledFields {
  launch: string;
  index: bigint;
  wMatured: bigint;
  wPending: bigint;
  carry: bigint;
}
export interface SolDeadSyncedFields {
  launch: string;
  added: bigint;
  deadTokens: bigint;
  sCirc: bigint;
}
export interface SolRefSlicesFields {
  launch: string;
  trader: string;
  traderParts: bigint[];
  creatorParts: bigint[];
  og: number;
  refWallet: string | null;
}
export interface SolGenesisRaiseBoughtFields {
  launch: string;
  trader: string;
  isBuy: boolean;
  quoteGross: bigint;
  quoteNet: bigint;
  refund: bigint;
  tokens: bigint;
  fees: bigint[];
  traderRef: bigint;
  fromResale: bigint;
  fromFirst: bigint;
  unfilled: bigint;
  sqrtBefore: bigint;
  sqrtAfter: bigint;
  sqrtF: bigint;
  floor: bigint;
  cushion: bigint;
  sCirc: bigint;
  steps: number;
  budgetHit: boolean;
  slot: bigint;
  ts: bigint;
  kind: number;
  creatorRef: bigint;
  recipient: string;
  bidMoney: bigint;
  msPaid: bigint[];
}

export type SolanaEventMap = {
  LaunchCreated: SolLaunchCreatedFields;
  Graduated: SolGraduatedFields;
  PotsSwept: SolPotsSweptFields;
  Claimed: SolClaimedFields;
  TeamShareBought: SolTeamShareBoughtFields;
  PlatformWithdrawn: SolPlatformWithdrawnFields;
  HolderWithdrawn: SolHolderWithdrawnFields;
  PresetWritten: SolPresetWrittenFields;
  QuoteWritten: SolQuoteWrittenFields;
  ConfigWritten: SolConfigWrittenFields;
  MetadataBaseSet: SolMetadataBaseSetFields;
  TeamSlotOpened: SolTeamSlotOpenedFields;
  TeamSlotMember: SolTeamSlotMemberFields;
  TraderRefOpened: SolTraderRefOpenedFields;
  TraderLinkOpened: SolTraderLinkOpenedFields;
  TraderRefCleared: SolTraderRefClearedFields;
  OgUserSet: SolOgUserSetFields;
  OgUserRevoked: SolOgUserRevokedFields;
  OgSynced: SolOgSyncedFields;
  CreatorBuyUnlocked: SolCreatorBuyUnlockedFields;
  RefOwedOpened: SolRefOwedOpenedFields;
  RefsRolled: SolRefsRolledFields;
  GenesisAccepted: SolGenesisAcceptedFields;
  HandleBound: SolHandleBoundFields;
  QuoteShort: SolQuoteShortFields;
  BackingCredited: SolBackingCreditedFields;
  CutWithdrawn: SolCutWithdrawnFields;
  RoleRegistered: SolRoleRegisteredFields;
  ClaimsLutSet: SolClaimsLutSetFields;
  NativeFeesWithdrawn: SolNativeFeesWithdrawnFields;
  GenesisContributed: SolGenesisContributedFields;
  GenesisMigratedRefunded: SolGenesisMigratedRefundedFields;
  GenesisOpened: SolGenesisOpenedFields;
  GenesisClaimed: SolGenesisClaimedFields;
  GenesisRefundOwed: SolGenesisRefundOwedFields;
  GenesisRefundPaid: SolGenesisRefundPaidFields;
  GenesisDustSwept: SolGenesisDustSweptFields;
  GenesisSolConverted: SolGenesisSolConvertedFields;
  GenesisWagmiBought: SolGenesisWagmiBoughtFields;
  GenesisWagmiOpened: SolGenesisWagmiOpenedFields;
  GenesisWagmiClaimed: SolGenesisWagmiClaimedFields;
  GenesisWagmiDustSwept: SolGenesisWagmiDustSweptFields;
  GenesisListedContributed: SolGenesisListedContributedFields;
  GenesisListRootSet: SolGenesisListRootSetFields;
  BurnsSynced: SolBurnsSyncedFields;
  TokensBurned: SolTokensBurnedFields;
  DealFeePaid: SolDealFeePaidFields;
  PlatformCredited: SolPlatformCreditedFields;
  TeamSlotDealFee: SolTeamSlotDealFeeFields;
  TeamSlotAgency: SolTeamSlotAgencyFields;
  DealFeeCapSet: SolDealFeeCapSetFields;
  DealEscrowOpened: SolDealEscrowOpenedFields;
  DealEscrowArmed: SolDealEscrowArmedFields;
  DealEscrowReleased: SolDealEscrowReleasedFields;
  DealEscrowRefunded: SolDealEscrowRefundedFields;
  DealEscrowCancelAgreed: SolDealEscrowCancelAgreedFields;
  DealEscrowCancelled: SolDealEscrowCancelledFields;
  RefVolumeOpened: SolRefVolumeOpenedFields;
  DealEscrowTermsV3: SolDealEscrowTermsV3Fields;
  DealEscrowSplit: SolDealEscrowSplitFields;
  DealEscrowProofSubmitted: SolDealEscrowProofSubmittedFields;
  DealEscrowProofObjected: SolDealEscrowProofObjectedFields;
  GenesisPublicStarted: SolGenesisPublicStartedFields;
  GenesisEndSet: SolGenesisEndSetFields;
  LaunchCreatedV2: SolLaunchCreatedV2Fields;
  Trade: SolTradeFields;
  HolderPositionOpened: SolHolderPositionOpenedFields;
  HolderPositionClosed: SolHolderPositionClosedFields;
  HolderIndexRolled: SolHolderIndexRolledFields;
  DeadSynced: SolDeadSyncedFields;
  RefSlices: SolRefSlicesFields;
  GenesisRaiseBought: SolGenesisRaiseBoughtFields;
};
export type SolanaEvent = { [N in keyof SolanaEventMap]: { chain: "solana"; name: N; fields: SolanaEventMap[N] } }[keyof SolanaEventMap];

export interface EvmTradeFields {
  launchId: bigint;
  trader: string;
  recipient: string;
  isBuy: boolean;
  quoteGross: bigint;
  quoteNet: bigint;
  refund: bigint;
  tokens: bigint;
  fees: bigint[];
  traderRef: bigint;
  fromResale: bigint;
  fromFirst: bigint;
  unfilled: bigint;
  sqrtBefore: bigint;
  sqrtAfter: bigint;
  sqrtF: bigint;
  floor: bigint;
  cushion: bigint;
  sCirc: bigint;
  steps: bigint;
  budgetHit: boolean;
  slot: bigint;
  ts: bigint;
  kind: bigint;
  creatorRef: bigint;
  bidMoney: bigint;
  msPaid: bigint[];
}
export interface EvmHolderIndexRolledFields {
  launchId: bigint;
  index: bigint;
  wMatured: bigint;
  wPending: bigint;
  carry: bigint;
}
export interface EvmDeadSyncedFields {
  launchId: bigint;
  added: bigint;
  deadTokens: bigint;
  sCirc: bigint;
}
export interface EvmHolderMovedFields {
  launchId: bigint;
  from: string;
  to: string;
  value: bigint;
  fromBalance: bigint;
  toBalance: bigint;
}
export interface EvmBackingCreditedFields {
  launchId: bigint;
  donor: string;
  amount: bigint;
  fAfter: bigint;
  slot: bigint;
}
export interface EvmTokensBurnedV2Fields {
  launchId: bigint;
  wallet: string;
  role: bigint;
  place: bigint;
  fromTeamBuy: bigint;
  fromWallet: bigint;
  balanceBefore: bigint;
  owedAfter: bigint;
  split: bigint[];
  supply: bigint;
  sOut: bigint;
  floorAfterX64: bigint;
  fromShareBought: bigint;
}
export interface EvmRefSlicesFields {
  launchId: bigint;
  trader: string;
  traderParts: bigint[];
  creatorParts: bigint[];
  og: bigint;
  refWallet: string | null;
}
export interface EvmOgUserSetFields {
  referrer: string;
  from: bigint;
  until: bigint;
  count: bigint;
}
export interface EvmOgUserRevokedFields {
  referrer: string;
  until: bigint;
  count: bigint;
}
export interface EvmOptedInFields {
  a: string;
}
export interface EvmAgencyDealArmedFields {
  launchId: bigint;
  deal: string;
  step: bigint;
  value: bigint;
  armedAt: bigint;
}
export interface EvmAgencyDealCancelFields {
  launchId: bigint;
  deal: string;
  by: bigint;
  agreed: bigint;
}
export interface EvmAgencyDealEndedFields {
  launchId: bigint;
  deal: string;
  end: bigint;
  back: bigint;
}
export interface EvmAgencyDealLeftFields {
  launchId: bigint;
  deal: string;
  place: bigint;
  kol: string;
  kolBps: bigint[];
}
export interface EvmAgencyDealOpenedFields {
  launchId: bigint;
  deal: string;
  launcher: string;
  agency: string;
  ref32: string;
  asset: string;
  isToken: boolean;
  n: bigint;
  targets: bigint[];
  amounts: bigint[];
  total: bigint;
  expiry: bigint;
}
export interface EvmAgencyDealPaidFields {
  launchId: bigint;
  deal: string;
  place: bigint;
  payee: string;
  amount: bigint;
  owed: boolean;
}
export interface EvmAgencyDealProofFields {
  launchId: bigint;
  deal: string;
  step: bigint;
  state: bigint;
  by: string;
  proofHash: string;
  ends: bigint;
}
export interface EvmAgencyDealReleasedFields {
  launchId: bigint;
  deal: string;
  step: bigint;
  kind: bigint;
  amount: bigint;
  fee: bigint;
  tiers: string[];
  refs: bigint[];
  feeRest: bigint;
  agencyTotal: bigint;
  parts: bigint[];
  dust: bigint;
  value: bigint;
}
export interface EvmAgencyDealRosterFields {
  launchId: bigint;
  deal: string;
  nKols: bigint;
  kols: string[];
  kolBps: bigint[];
  requiredMask: bigint;
  lockedAt: bigint;
  volAtLock: bigint;
}
export interface EvmAgencyDealTermsFields {
  launchId: bigint;
  deal: string;
  kinds: bigint[];
  proofMask: bigint;
  agencyBps: bigint;
  feeBps: bigint;
  requiredHash: string;
  nRequired: bigint;
}
export interface EvmClaimSkippedFields {
  wallet: string;
  quote: string;
  amount: bigint;
}
export interface EvmClaimedFields {
  wallet: string;
  sender: string;
  quote: string;
  types: bigint;
  creator: bigint;
  creatorRef: bigint;
  teamSlot: bigint;
  traderRef: bigint;
  holder: bigint;
  extra: bigint;
  amount: bigint;
}
export interface EvmConfigWrittenFields {
  authority: string;
  pendingAuthority: string;
  timelock: string;
  referralAuthority: string;
  createPaused: boolean;
  holderDest: string;
}
export interface EvmCreatorBuyUnlockedFields {
  launchId: bigint;
  creator: string;
  tokens: bigint;
  members: bigint[];
  paid: bigint;
}
export interface EvmDealEscrowArmedFields {
  launchId: bigint;
  escrow: string;
  ref32: string;
  step: bigint;
  marketCap: bigint;
  armedAt: bigint;
  armedBlock: bigint;
}
export interface EvmDealEscrowCancelAgreedFields {
  launchId: bigint;
  escrow: string;
  ref32: string;
  by: string;
  party: bigint;
  agreed: bigint;
}
export interface EvmDealEscrowCancelledFields {
  launchId: bigint;
  escrow: string;
  ref32: string;
  launcher: string;
  amount: bigint;
}
export interface EvmDealEscrowOpenedFields {
  launchId: bigint;
  escrow: string;
  launcher: string;
  kol: string;
  ref32: string;
  asset: string;
  isToken: boolean;
  targets: bigint[];
  amounts: bigint[];
  total: bigint;
  expiry: bigint;
}
export interface EvmDealEscrowProofObjectedFields {
  launchId: bigint;
  escrow: string;
  ref32: string;
  step: bigint;
}
export interface EvmDealEscrowProofSubmittedFields {
  launchId: bigint;
  escrow: string;
  ref32: string;
  step: bigint;
  proofHash: string;
  state: bigint;
  windowEnds: bigint;
}
export interface EvmDealEscrowRefundedFields {
  launchId: bigint;
  escrow: string;
  ref32: string;
  launcher: string;
  amount: bigint;
}
export interface EvmDealEscrowReleasedFields {
  launchId: bigint;
  escrow: string;
  ref32: string;
  step: bigint;
  kol: string;
  amount: bigint;
  fee: bigint;
  marketCap: bigint;
}
export interface EvmDealEscrowSplitFields {
  launchId: bigint;
  escrow: string;
  ref32: string;
  step: bigint;
  kind: bigint;
  kol: string;
  kolPart: bigint;
  agency: string;
  agencyPart: bigint;
  tiers: string[];
  refs: bigint[];
  feeRest: bigint;
}
export interface EvmDealEscrowTermsV3Fields {
  launchId: bigint;
  escrow: string;
  ref32: string;
  kinds: bigint[];
  proofMask: bigint;
  agency: string;
  agencyBps: bigint;
  volAtLock: bigint;
}
export interface EvmDealFeeCapSetFields {
  capBps: bigint;
}
export interface EvmDealFeePaidFields {
  launchId: bigint;
  place: bigint;
  member: string;
  owed: bigint;
  fee: bigint;
}
export interface EvmGraduatedFields {
  launchId: bigint;
  windowPriceX64: bigint;
  priceX64: bigint;
  windowRaised: bigint;
  windowTokens: bigint;
}
export interface EvmHandleBoundFields {
  handleId: string;
  wallet: string;
  moved: bigint;
}
export interface EvmHandleOwedMovedFields {
  handleId: string;
  wallet: string;
  moved: bigint;
}
export interface EvmHolderWithdrawnFields {
  quote: string;
  to: string;
  amount: bigint;
  owedAfter: bigint;
}
export interface EvmLaunchCreatedFields {
  launchId: bigint;
  token: string;
  quote: string;
  creator: string;
  presetId: bigint;
  presetVersion: bigint;
  presetHash: string;
  p0X64: bigint;
  raise: bigint;
  windowTokens: bigint;
  creatorBuyTokens: bigint;
  createFee: bigint;
  name: string;
  symbol: string;
  uri: string;
  listed: boolean;
  quoteUsdCentsX64: bigint;
  nativeCreateFee: bigint;
}
export interface EvmMetadataBaseSetFields {
  base: string;
}
export interface EvmNativeCreateFeeSetFields {
  fee: bigint;
}
export interface EvmOfficeBuyFields {
  officeId: string;
  buyer: string;
  launchId: bigint;
  gross: bigint;
  tokens: bigint;
  refund: bigint;
}
export interface EvmOfficeControllerProposedFields {
  officeId: string;
  member: string;
}
export interface EvmOfficeControllerSetFields {
  officeId: string;
  controller: string;
}
export interface EvmOfficeDepositFields {
  officeId: string;
  member: string;
  amount: bigint;
  units: bigint;
  valueBefore: bigint;
  unitsTotal: bigint;
}
export interface EvmOfficeMemberAddedFields {
  officeId: string;
  member: string;
}
export interface EvmOfficeMemberLeftFields {
  officeId: string;
  member: string;
  byController: boolean;
  units: bigint;
  cashOut: bigint;
  launchIds: bigint[];
  tokensOut: bigint[];
}
export interface EvmOfficeMergeCancelledFields {
  officeId: string;
}
export interface EvmOfficeMergeProposedFields {
  officeId: string;
  other: string;
  newController: string;
}
export interface EvmOfficeMergeStartedFields {
  officeId: string;
  other: string;
  newController: string;
  unitsFrom: bigint;
  valueFrom: bigint;
  valueTo: bigint;
  members: bigint;
}
export interface EvmOfficeMergeStepFields {
  officeId: string;
  other: string;
  moved: bigint;
  left: bigint;
  unitsTo: bigint;
}
export interface EvmOfficeMergedFields {
  officeId: string;
  other: string;
  newController: string;
  unitsFrom: bigint;
  unitsTo: bigint;
  valueFrom: bigint;
  valueTo: bigint;
}
export interface EvmOfficeOpenedFields {
  officeId: string;
  controller: string;
  quote: string;
}
export interface EvmOfficePayoutOwedFields {
  officeId: string;
  member: string;
  amount: bigint;
}
export interface EvmOfficeSellFields {
  officeId: string;
  seller: string;
  buyer: string;
  launchId: bigint;
  tokens: bigint;
  out: bigint;
  unfilled: bigint;
}
export interface EvmOfficeShareSetFields {
  officeId: string;
  member: string;
  shareBps: bigint;
  shareSum: bigint;
}
export interface EvmPayoutClaimedFields {
  wallet: string;
  sender: string;
  quote: string;
  to: string;
  amount: bigint;
}
export interface EvmPayoutOwedFields {
  wallet: string;
  quote: string;
  amount: bigint;
}
export interface EvmPlatformCreditedFields {
  launchId: bigint;
  payer: string;
  quote: string;
  amount: bigint;
  memo: string;
}
export interface EvmPlatformWithdrawnFields {
  quote: string;
  to: string;
  amount: bigint;
  owedAfter: bigint;
}
export interface EvmPotsSweptFields {
  launchId: bigint;
  amount: bigint;
  reason: bigint;
}
export interface EvmPresetWrittenFields {
  id: bigint;
  rowVersion: bigint;
  enabled: boolean;
  deleted: boolean;
}
export interface EvmPriceUpdaterSetFields {
  previous: string;
  updater: string;
}
export interface EvmQuoteCapSetFields {
  token: string;
  cap: bigint;
}
export interface EvmQuoteWrittenFields {
  token: string;
  enabled: boolean;
  createFee: bigint;
  usdCentsX64: bigint;
}
export interface EvmTeamBuyClaimedFields {
  launchId: bigint;
  wallet: string;
  place: bigint;
  tokens: bigint;
}
export interface EvmTeamShareBoughtFields {
  launchId: bigint;
  member: string;
  place: bigint;
  spent: bigint;
  refund: bigint;
  tokens: bigint;
  shareLeft: bigint;
  boughtOwed: bigint;
  day: bigint;
  firstToday: boolean;
}
export interface EvmTeamShareBoughtClaimedFields {
  launchId: bigint;
  wallet: string;
  tokens: bigint;
}
export interface EvmTeamSlotAgencyFields {
  launchId: bigint;
  index: bigint;
  key: string;
  agency: string;
  agencyBps: bigint;
}
export interface EvmTeamSlotAgencyPaidFields {
  launchId: bigint;
  place: bigint;
  member: string;
  agency: string;
  agencyPart: bigint;
}
export interface EvmTeamSlotDealFeeFields {
  launchId: bigint;
  index: bigint;
  key: string;
  dealFeeBps: bigint;
}
export interface EvmTeamSlotMemberFields {
  launchId: bigint;
  index: bigint;
  key: string;
  kind: bigint;
  state: bigint;
  paid: bigint;
  requested: bigint;
  bought: bigint;
  boughtPpm: bigint;
}
export interface EvmTeamSlotOpenedFields {
  launchId: bigint;
  rateBps: bigint;
  price: bigint;
}
export interface EvmTradeV1Fields {
  launchId: bigint;
  trader: string;
  recipient: string;
  isBuy: boolean;
  quoteGross: bigint;
  quoteNet: bigint;
  refund: bigint;
  tokens: bigint;
  fees: bigint[];
  traderRef: bigint;
  split: bigint[];
  credits: bigint[];
  priceBeforeX64: bigint;
  priceAfterX64: bigint;
  floorAfterX64: bigint;
  floor: bigint;
  cushion: bigint;
  reserveTokens: bigint;
  sOut: bigint;
  floorToken: bigint;
  msPlatform: bigint;
  msFloor: bigint;
  tailPay: bigint;
  tailToFloor: bigint;
  tailTokens: bigint;
  tailFromFloor: bigint;
  tailFromMoney: bigint;
  msHolder: bigint;
  polOut: bigint;
  polPay: bigint;
  polTokens: bigint;
  polGross: bigint;
  holderFee: bigint;
  liveBuyPriceX64: bigint;
  polMoney: bigint;
}
export interface EvmTraderRefClearedFields {
  trader: string;
}
export interface EvmTraderRefOpenedFields {
  trader: string;
  tiers: string[];
}
export interface EvmTreasurySetFields {
  previous: string;
  treasury: string;
}
export interface EvmZappedFields {
  sender: string;
  to: string;
  launchId: bigint;
  tokenIn: string;
  amountIn: bigint;
  quoteIn: bigint;
  tokensOut: bigint;
  refundIn: bigint;
  refundQuote: bigint;
}
export interface EvmApprovalFields {
  owner: string;
  spender: string;
  value: bigint;
}
export interface EvmTransferFields {
  from: string;
  to: string;
  value: bigint;
}

export type EvmEventMap = {
  Trade: EvmTradeFields;
  HolderIndexRolled: EvmHolderIndexRolledFields;
  DeadSynced: EvmDeadSyncedFields;
  HolderMoved: EvmHolderMovedFields;
  BackingCredited: EvmBackingCreditedFields;
  TokensBurnedV2: EvmTokensBurnedV2Fields;
  RefSlices: EvmRefSlicesFields;
  OgUserSet: EvmOgUserSetFields;
  OgUserRevoked: EvmOgUserRevokedFields;
  OptedIn: EvmOptedInFields;
  AgencyDealArmed: EvmAgencyDealArmedFields;
  AgencyDealCancel: EvmAgencyDealCancelFields;
  AgencyDealEnded: EvmAgencyDealEndedFields;
  AgencyDealLeft: EvmAgencyDealLeftFields;
  AgencyDealOpened: EvmAgencyDealOpenedFields;
  AgencyDealPaid: EvmAgencyDealPaidFields;
  AgencyDealProof: EvmAgencyDealProofFields;
  AgencyDealReleased: EvmAgencyDealReleasedFields;
  AgencyDealRoster: EvmAgencyDealRosterFields;
  AgencyDealTerms: EvmAgencyDealTermsFields;
  ClaimSkipped: EvmClaimSkippedFields;
  Claimed: EvmClaimedFields;
  ConfigWritten: EvmConfigWrittenFields;
  CreatorBuyUnlocked: EvmCreatorBuyUnlockedFields;
  DealEscrowArmed: EvmDealEscrowArmedFields;
  DealEscrowCancelAgreed: EvmDealEscrowCancelAgreedFields;
  DealEscrowCancelled: EvmDealEscrowCancelledFields;
  DealEscrowOpened: EvmDealEscrowOpenedFields;
  DealEscrowProofObjected: EvmDealEscrowProofObjectedFields;
  DealEscrowProofSubmitted: EvmDealEscrowProofSubmittedFields;
  DealEscrowRefunded: EvmDealEscrowRefundedFields;
  DealEscrowReleased: EvmDealEscrowReleasedFields;
  DealEscrowSplit: EvmDealEscrowSplitFields;
  DealEscrowTermsV3: EvmDealEscrowTermsV3Fields;
  DealFeeCapSet: EvmDealFeeCapSetFields;
  DealFeePaid: EvmDealFeePaidFields;
  Graduated: EvmGraduatedFields;
  HandleBound: EvmHandleBoundFields;
  HandleOwedMoved: EvmHandleOwedMovedFields;
  HolderWithdrawn: EvmHolderWithdrawnFields;
  LaunchCreated: EvmLaunchCreatedFields;
  MetadataBaseSet: EvmMetadataBaseSetFields;
  NativeCreateFeeSet: EvmNativeCreateFeeSetFields;
  OfficeBuy: EvmOfficeBuyFields;
  OfficeControllerProposed: EvmOfficeControllerProposedFields;
  OfficeControllerSet: EvmOfficeControllerSetFields;
  OfficeDeposit: EvmOfficeDepositFields;
  OfficeMemberAdded: EvmOfficeMemberAddedFields;
  OfficeMemberLeft: EvmOfficeMemberLeftFields;
  OfficeMergeCancelled: EvmOfficeMergeCancelledFields;
  OfficeMergeProposed: EvmOfficeMergeProposedFields;
  OfficeMergeStarted: EvmOfficeMergeStartedFields;
  OfficeMergeStep: EvmOfficeMergeStepFields;
  OfficeMerged: EvmOfficeMergedFields;
  OfficeOpened: EvmOfficeOpenedFields;
  OfficePayoutOwed: EvmOfficePayoutOwedFields;
  OfficeSell: EvmOfficeSellFields;
  OfficeShareSet: EvmOfficeShareSetFields;
  PayoutClaimed: EvmPayoutClaimedFields;
  PayoutOwed: EvmPayoutOwedFields;
  PlatformCredited: EvmPlatformCreditedFields;
  PlatformWithdrawn: EvmPlatformWithdrawnFields;
  PotsSwept: EvmPotsSweptFields;
  PresetWritten: EvmPresetWrittenFields;
  PriceUpdaterSet: EvmPriceUpdaterSetFields;
  QuoteCapSet: EvmQuoteCapSetFields;
  QuoteWritten: EvmQuoteWrittenFields;
  TeamBuyClaimed: EvmTeamBuyClaimedFields;
  TeamShareBought: EvmTeamShareBoughtFields;
  TeamShareBoughtClaimed: EvmTeamShareBoughtClaimedFields;
  TeamSlotAgency: EvmTeamSlotAgencyFields;
  TeamSlotAgencyPaid: EvmTeamSlotAgencyPaidFields;
  TeamSlotDealFee: EvmTeamSlotDealFeeFields;
  TeamSlotMember: EvmTeamSlotMemberFields;
  TeamSlotOpened: EvmTeamSlotOpenedFields;
  TradeV1: EvmTradeV1Fields;
  TraderRefCleared: EvmTraderRefClearedFields;
  TraderRefOpened: EvmTraderRefOpenedFields;
  TreasurySet: EvmTreasurySetFields;
  Zapped: EvmZappedFields;
  Approval: EvmApprovalFields;
  Transfer: EvmTransferFields;
};
export type EvmEvent = { [N in keyof EvmEventMap]: { chain: "evm"; name: N; fields: EvmEventMap[N]; address?: string } }[keyof EvmEventMap];

export const SHARED_EVENT_NAMES = ["BackingCredited","Claimed","ConfigWritten","CreatorBuyUnlocked","DeadSynced","DealEscrowArmed","DealEscrowCancelAgreed","DealEscrowCancelled","DealEscrowOpened","DealEscrowProofObjected","DealEscrowProofSubmitted","DealEscrowRefunded","DealEscrowReleased","DealEscrowSplit","DealEscrowTermsV3","DealFeeCapSet","DealFeePaid","Graduated","HandleBound","HolderIndexRolled","HolderWithdrawn","LaunchCreated","MetadataBaseSet","OgUserRevoked","OgUserSet","PlatformCredited","PlatformWithdrawn","PotsSwept","PresetWritten","QuoteWritten","RefSlices","TeamShareBought","TeamSlotAgency","TeamSlotDealFee","TeamSlotMember","TeamSlotOpened","Trade","TraderRefCleared","TraderRefOpened"] as const;
