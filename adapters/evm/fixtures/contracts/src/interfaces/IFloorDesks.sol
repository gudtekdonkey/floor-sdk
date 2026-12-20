// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;








library FloorDeskIds {

    uint8 internal constant DESK_MANAGEMENT = 1;
    uint8 internal constant DESK_TRADING = 2;
    uint8 internal constant DESK_OTC = 3;
    uint8 internal constant DESK_LENDING = 4;
    uint8 internal constant DESK_MARKETING = 5;
    uint8 internal constant DESK_LAUNCH = 6;
    uint8 internal constant DESK_LAUNCHPAD = 7;
    uint8 internal constant DESK_MARKET_MAKING = 8;
    uint8 internal constant DESK_REFERRAL = 9;
    uint8 internal constant DESK_CEX = 10;
    uint8 internal constant DESK_KIND_MAX = 10;

    uint8 internal constant OFFICE_MODULAR = 1;
    uint8 internal constant OFFICE_LAUNCH = 2;
    uint8 internal constant OFFICE_TEAM = 3;

    uint8 internal constant STREAM_LAUNCH = 1;
    uint8 internal constant STREAM_MARKET_MAKING_PAYOUT = 6;
    uint8 internal constant STREAM_REFERRAL_RESERVED = 7;

    uint16 internal constant RIGHT_READ = 1 << 0;
    uint16 internal constant RIGHT_BURN = 1 << 7;

    uint8 internal constant FEE_LIQUIDITY = 1;
    uint8 internal constant FEE_MARKET_MAKING = 8;
    uint8 internal constant FEE_KIND_REFUSED = 9;

    uint8 internal constant RIGHTS_VOTER = 1;
    uint8 internal constant RIGHTS_EARNING_STREAM = 2;
    uint8 internal constant DELEGATIONS_MAX = 10;

    uint8 internal constant VOTE_ACTION_FIRST_DESKS = 15;
    uint8 internal constant VOTE_ACTION_MAX = 38;

    uint8 internal constant VOTE_ACTION_REMOVE = 38;

    uint8 internal constant VOTE_ACTION_EXPENSE_ADD = 33;
    uint8 internal constant VOTE_ACTION_EXPENSE_REMOVE = 34;
    uint8 internal constant VOTE_ACTION_EXPENSE_PAY = 35;
    uint8 internal constant VOTE_ACTION_FLOAT_SET = 36;
    uint8 internal constant VOTE_ACTION_FLOAT_RELEASE = 37;
    uint8 internal constant EXPENSE_ITEMS_MAX = 16;
    uint32 internal constant EXPENSE_PERIOD_MIN = 86_400;
    uint16 internal constant FLOAT_BPS_MAX = 10_000;
    uint8 internal constant EXPENSE_GONE_VOTE = 0;
    uint8 internal constant EXPENSE_GONE_ONE_OFF_PAID = 1;

    uint8 internal constant BOOK_OTC_OFFER = 1;
    uint8 internal constant BOOK_OTC_POOL = 2;
    uint8 internal constant BOOK_LOAN = 3;
    uint8 internal constant BOOK_ESCROW = 4;
    uint8 internal constant BOOK_DEAL_LEG = 5;
    uint8 internal constant BOOK_OPEN_MAX = 16;
    uint8 internal constant BOOK_HELD_MAX = 8;
    uint8 internal constant UNBOOK_FILLED = 1;
    uint8 internal constant UNBOOK_CANCELLED = 2;
    uint8 internal constant UNBOOK_DEFAULTED = 3;
    uint8 internal constant DEAL_KIND_SEAT = 1;
    uint8 internal constant DEAL_KIND_MM = 2;
    uint8 internal constant DEAL_END_FINISHED = 1;
    uint8 internal constant DEAL_END_CANCELLED = 2;
    uint8 internal constant DEAL_END_BROKEN = 3;

    uint8 internal constant REMOVAL_CONTROLLER = 1;
    uint8 internal constant REMOVAL_VOTE = 2;
    uint8 internal constant REMOVAL_NOBODY = 3;
    uint8 internal constant COUNTER_ROUNDS_MAX = 8;
}

struct LockTier {
    uint64 termSecs;
    uint16 discountBps;
}

struct FeeRow {
    uint16 rateBps;
    uint16 minBps;
    uint16 maxBps;
}

struct OfficeLock {
    uint128 amount;
    uint64 termSecs;
    uint64 lockedAt;
    uint64 lockedUntil;
    uint128 deskUsdCents;
    address payer;
    address asset;
}

struct Desk {
    uint8 flags;
    uint16 dealOfficeSplitBps;
    uint32 openItems;
    uint64 openedAt;
    uint128 lockAmount;
    address lockPayer;
    address scopeToken;
    address lockAsset;
}

struct DeskPart {
    bool accepted;
    uint16 spendBps;
    uint16 dealShareBps;
    uint32 options;
    uint16 pendingSpendBps;
    uint16 pendingDealShareBps;
    uint64 setAt;
}

struct ExtRights {
    uint16 rights;
    uint8 receiverKind;
    uint64 grantedAt;
    uint16[8] spendBps;
    uint256 mmDealId;
}



struct Stake {
    uint128 amount;
    uint64 termSecs;
    uint64 until;
}


struct Delegation {
    uint8 n;
    uint64 since;
    bytes32[10] to;
    uint16[10] bps;
}




struct ExpenseItem {
    address wallet;
    uint64 nextDue;
    uint32 periodSecs;
    address asset;
    uint32 itemId;
    uint32 nPaid;
    uint8 state;
    bool needsVote;
    uint128 amount;
    uint128 owed;
    uint128 held;
    uint128 paidTotal;
    bytes32 label;
}

struct KolDealArgs {
    address kol;
    address asset;
    uint256 amount;
    uint64 startAt;
    uint64 endAt;
    uint16 dealShareBps;
    bytes32 termsHash;
}

struct MmDealArgs {
    bool risksAck;
    uint16 rights;
    uint16 shareBps;
    uint64 answerBy;
    uint64 endAt;
    uint32 returnSecs;
    uint16[8] spendBps;
    address[] assets;
    uint256[] amounts;
    bytes32[] sourceOffices;
    uint16[] sourceBps;
}

struct MmDeal {
    uint8 state;
    bool risksAck;
    uint16 rights;
    uint16 shareBps;
    uint8 nSources;
    uint64 answerBy;
    uint64 endAt;
    uint32 returnSecs;
    uint256 launchId;
    bytes32 launchOffice;
    bytes32 mmOffice;
    uint256 usdRateX64;
    uint256 v0;
    uint256 v1;
    uint128 payout;
    uint128 fee;
    uint128 shortfall;
    uint32 nWallets;
    uint16[8] spendBps;
    uint256[2] escrowIds;
}

struct LaunchpadPreset {
    uint8 state;
    uint16 placeBps;
    uint64 requestedAt;
    bytes32 officeId;
    bytes32 name;
    bytes32 imageHash;
}



struct LaunchOfficeCfg {
    uint16 hrrBps;
    uint16 hsrBps;
    uint8 hsrDest;
    uint16 larX100;
    uint32 quorumPpm;
    uint8 flags;
    uint8 nestDepth;
    address upgradePayer;
}



struct BookedItem {
    bytes32 item;
    address token;
    uint8 kind;
    uint128 amount;
    uint128 booked;
}


struct HeldToken {
    address token;
    uint128 amount;
    uint128 booked;
}



struct DealPlace {
    address holder;
    uint64 officeShare;
    uint64 openedAt;
    uint64 endedAt;
    uint8 dealKind;
    uint8 endReason;
    uint8 place;
}


struct InviteTerms {
    uint8 removalRule;
    uint8 delegationRule;
    uint8 turn;
    uint8 rounds;
}


struct MemberRules {
    uint8 removalRule;
    uint8 delegationRule;
    uint8 removalPending;
}

interface IFloorDesksEvents {


    event FloorFeeCharged(uint8 indexed kind, uint256 indexed launchId, address indexed payer, bytes32 officeId, address asset, uint256 base, uint32 rate, uint16 discountBps, uint256 fee, uint256 floorPart, uint256[3] refParts, address refWallet, bytes32 dealRef);

    event FeeRowSet(uint8 indexed kind, uint16 rateBps, uint16 minBps, uint16 maxBps);
    event LockTiersSet(uint64[] termSecs, uint16[] discountBps);
    event LockAssetSet(address indexed token, bool ok);
    event DeskOpenSet(uint8 indexed kind, bool open);
    event DeskAdded(bytes32 indexed officeId, uint8 indexed kind, uint256 lockAmount, address lockPayer, address scopeToken, uint8 flags);
    event DeskRemoved(bytes32 indexed officeId, uint8 indexed kind, uint256 returned, address to);
    event OfficeLockTermSet(bytes32 indexed officeId, uint64 termSecs, uint64 lockedUntil);
    event DeskPartSet(bytes32 indexed officeId, uint8 kind, address indexed participant, uint16 spendBps, uint16 dealShareBps, uint32 options, bool pending);
    event DeskSplitSet(bytes32 indexed officeId, uint8 kind, uint16 dealOfficeSplitBps);
    event StreamPaidIn(bytes32 indexed officeId, uint8 indexed stream, address asset, uint256 amount, address from);
    event StreamClaimed(bytes32 indexed officeId, address indexed participant, address asset, uint256 amount);
    event OfficeDiluted(bytes32 indexed officeId, address participant, uint64 share);
    event OfficeShareGiven(bytes32 indexed officeId, address indexed from, address indexed to, uint64 share);
    event ControllerRecovered(bytes32 indexed officeId, address oldController, address newController);

    event OfficeRemovalRuleSet(bytes32 indexed officeId, address indexed participant, uint8 rule, bool pending);

    event OfficeLocked(bytes32 indexed officeId, address asset, uint256 amount, address indexed payer, uint64 lockedUntil);
    event ExtRightsSet(bytes32 indexed giver, bytes32 indexed receiver, uint16 rights, uint16[8] spendBps, uint256 mmDealId);
    event ExtRightsAssigned(bytes32 indexed giver, bytes32 indexed receiver, address indexed participant, uint16 rights);
    event OfficeDeskAct(bytes32 indexed officeId, uint8 kind, address indexed actor, uint8 action, bytes32 record);
    event StakeSet(uint256 indexed launchId, address indexed wallet, uint256 amount, uint64 termSecs, uint64 until);
    event StakeClosed(uint256 indexed launchId, address indexed wallet, uint256 amount);
    event DelegateSet(bytes32 indexed officeId, address indexed delegator, uint8 rightsKind, bytes32[] receivers, uint16[] bps);
    event DelegateTakenBack(bytes32 indexed officeId, address indexed delegator, uint8 rightsKind, bytes32 receiver);
    event VoteOpened(bytes32 indexed officeId, uint256 indexed proposalId, uint8 action, address indexed proposer, uint64 endsAt, bytes32 argsHash);
    event VoteCast(uint256 indexed proposalId, address indexed voter, uint8 side, uint256 weight);
    event VoteClosed(uint256 indexed proposalId, bool passed, uint256 yes, uint256 no, uint256 abstain);
    event HrrSet(uint256 indexed launchId, uint16 hrrBps);
    event HsrSet(uint256 indexed launchId, uint16 hsrBps, uint8 dest);
    event LarSet(uint256 indexed launchId, uint16 larX100);
    event MmDealOpened(uint256 indexed dealId, uint256 indexed launchId, bytes32 launchOffice, bytes32 mmOffice, uint16 rights, uint16 shareBps, uint64 answerBy, uint64 endAt);
    event MmDealAccepted(uint256 indexed dealId, bool accepted, address by);
    event MmDealEnded(uint256 indexed dealId, uint8 reason);
    event MmRightSet(uint256 indexed dealId, uint16 rights, uint16[8] spendBps);
    event MmRecalled(uint256 indexed dealId, address asset, uint256 amount);
    event MmToppedUp(uint256 indexed dealId, address asset, uint256 amount);
    event MmWalletAdded(uint256 indexed dealId, address indexed wallet);
    event MmReturned(uint256 indexed dealId, address asset, uint256 amount, address from);
    event MmSettled(uint256 indexed dealId, uint256 v0, uint256 v1, uint256 payout, uint256 fee, uint256 shortfall);
    event MmBondClaimed(uint256 indexed dealId, address asset, uint256 amount);
    event LaunchpadRequested(uint8 indexed presetId, bytes32 indexed officeId, bytes32 name, bytes32 imageHash, uint16 placeBps);
    event LaunchpadPresetSet(uint8 indexed presetId, bytes32 indexed officeId);
    event LaunchpadClosed(uint8 indexed presetId, bytes32 indexed officeId);

    event LaunchpadPlaceForfeited(uint256 indexed launchId, uint8 indexed presetId, uint256 units);

    event RecycleCleared(uint256 indexed launchId);

    event DelegateClaimed(bytes32 indexed officeId, address indexed delegate, address indexed delegator, address asset, uint256 amount);

    event ExpenseItemAdded(bytes32 indexed officeId, uint32 indexed itemId, address wallet, address asset, uint256 amount, uint32 periodSecs, uint64 firstDue, bool needsVote, bytes32 label);

    event ExpenseItemRemoved(bytes32 indexed officeId, uint32 indexed itemId, bool payOwed, uint256 paid, uint256 fromFloat, uint256 toFloat, uint256 dropped, uint8 why);

    event ExpenseHeld(bytes32 indexed officeId, uint32 indexed itemId, address asset, uint256 amount, uint256 owedAfter, bool carried);
    event ExpensePaid(bytes32 indexed officeId, uint32 indexed itemId, address wallet, address asset, uint256 amount, uint256 fromFloat, bool byVote, address caller);

    event StreamSplit(bytes32 indexed officeId, address asset, uint8 stream, uint256 gross, uint256 expenses, uint256 floatAmount, uint256 officeShare);
    event FloatSet(bytes32 indexed officeId, uint16 floatBps);
    event FloatReleased(bytes32 indexed officeId, address asset, uint256 amount);

    event KolDealAccepted(uint256 indexed dealId, address indexed kol);

    event ItemBooked(bytes32 indexed officeId, bytes32 indexed item, uint8 kind, address token, uint256 amount, uint256 booked);

    event ItemUnbooked(bytes32 indexed officeId, bytes32 indexed item, uint256 booked, uint8 why);
    event DealPlaceAdded(bytes32 indexed launchOffice, bytes32 indexed deal, address holder, uint8 place, uint8 dealKind, uint64 officeShare);

    event DealPlaceEnded(bytes32 indexed launchOffice, bytes32 indexed deal, address holder, uint8 place, uint8 endReason, uint64 officeShare);
    event InviteCountered(bytes32 indexed invite, bytes32 indexed host, uint8 hostKind, address by, uint8 turn, uint8 rounds, uint256 amount, uint64 answerBy, uint8 removalRule, uint8 delegationRule);
}

interface IFloorDesksErrors {
    error Unimplemented();
    error DeskKindUnknown();
    error DeskOff();
    error DeskExists();
    error DeskMissing();
    error DeskNotForKind();
    error DeskOpenItems();
    error DeskScope();
    error DeskLockShort();
    error DeskNotParticipant();
    error DeskSpendOver();
    error DeskPartPending();
    error DealSplitOver();
    error LockTermShort();
    error LockTermRange();
    error LockTiersBad();
    error FeeKindUnknown();
    error FeeKindReserved();
    error FeeRateRange();
    error OfficeAlreadyLocked();
    error NotController();
    error ExtRightNever();
    error ExtRightMissing();
    error NestLoop();
    error NestDepth();
    error StreamNothing();
    error StakeExists();
    error StakeTermBad();
    error StakeLocked();
    error DelegateBad();
    error HrrBackNeedsHolders();
    error HsrBelowPreset();
    error LarRange();
    error LarAfterAccelerate();
    error LaunchOfficeOwnToken();
    error CoverShort();
    error MoneyAllocated();
    error MmRisksUnticked();
    error MmNotMarketMaker();
    error MmState();
    error MmRightOff();
    error MmOwnDeal();
    error MmWindowOpen();
    error MmBondLocked();
    error LaunchpadNotBound();
    error LaunchpadSeatShort();

    error PlaceAlreadyForfeited();
    error OfficeKindWrong();

    error LockAssetRefused();


    error Accelerated();

    error ExpenseItemsFull();
    error ExpenseItemMissing();
    error ExpenseArgs();
    error ExpenseNeedsVote();
    error ExpensePayOver();
    error ExpensePayee();
    error ExpensesNothing();
    error FloatRange();
    error FloatShort();
    error ExpensesOpen();
    error ExpensesAccount();

    error FloatNotTradable();

    error NotKol();
    error KolDealNotAccepted();


    error CoverPriceZero();

    error RemovalRuleLocked();

    error RemovalRuleBad();

    error StakeZero();
    error HrrRange();

    error BookFull();
    error BookItemMissing();
    error DealPlaceOver();
    error DealNotEnded();
    error CounterNotYourTurn();
    error CounterRoundsSpent();
    error RemovalRuleFixed();
    error InviteTermBad();
}


interface IFloorDeskHop is IFloorDesksEvents, IFloorDesksErrors {
    function setDeskOpen(uint8 kind, bool open) external;
    function setFeeRow(uint8 kind, uint16 rateBps) external;
    function setLockTiers(LockTier[] calldata tiers) external;
    function setLockAsset(address token, bool ok) external;
    function deskAdd(bytes32 officeId, uint8 kind, address lockAsset, uint256 maxIn, address scopeToken) external payable;
    function deskRemove(bytes32 officeId, uint8 kind) external;
    function deskPartSet(bytes32 officeId, uint8 kind, address participant, uint16 spendBps, uint16 dealShareBps, uint32 options) external;
    function deskPartAccept(bytes32 officeId, uint8 kind) external;
    function deskSplitSet(bytes32 officeId, uint8 kind, uint16 dealOfficeSplitBps) external;

    function officeRemovalRuleSet(bytes32 officeId, address participant, uint8 rule) external;
    function officeRemovalRuleOf(bytes32 officeId, address participant) external view returns (uint8);

    function officeSetSiphon(bytes32 officeId, address member, bool on) external;

    function officeOpen(bytes32 officeId, address quote, address lockAsset, uint256 maxIn, uint64 termSecs) external payable;

    function officeNestBind(bytes32 parentId, bytes32 childId) external;
    function officeParentOf(bytes32 childId) external view returns (bytes32);
    function deskOpenMask() external view returns (uint16);
    function feeRow(uint8 kind) external view returns (FeeRow memory);
    function lockTiers() external view returns (LockTier[] memory);
    function lockAssetOk(address token) external view returns (bool);
    function floorRatePpm(bytes32 officeId, uint8 kind) external view returns (uint32);
    function deskOf(bytes32 officeId, uint8 kind) external view returns (Desk memory);
    function deskPartOf(bytes32 officeId, uint8 kind, address participant) external view returns (DeskPart memory);
}


interface IFloorOfficeLockHop is IFloorDesksEvents, IFloorDesksErrors {
    function officeLockExtend(bytes32 officeId, uint64 termSecs) external;
    function officeLockLate(bytes32 officeId, address lockAsset, uint256 maxIn, uint64 termSecs) external payable;
    function officeLockOf(bytes32 officeId) external view returns (OfficeLock memory);
    function officeDiscountBps(bytes32 officeId) external view returns (uint16);
}




interface IFloorTeamOfficeHop is IFloorDesksEvents, IFloorDesksErrors {
    function launchOfficeBuy(uint256 launchId, uint256 quoteIn, uint256 minTokensOut) external;
    function launchOfficeSell(uint256 launchId, uint256 tokens, uint256 minQuoteOut) external;
    function officeStreamPush(bytes32 officeId, uint256 launchId, uint8 stream) external;
    function officeStreamClaim(bytes32 officeId, address asset) external returns (uint256 amount);
    function officeDilute(bytes32 officeId, address participant, uint64 share) external;
    function controllerRecover(bytes32 officeId, address newController) external;
    function officeShareGive(bytes32 officeId, address to, uint64 share) external;
    function launchOfficeOf(uint256 launchId) external view returns (bytes32 officeId);
    function streamOwed(bytes32 officeId, address participant, address asset) external view returns (uint256);
    function officeKey(bytes32 officeId) external pure returns (address);

    function dealPlaceAdd(uint256 launchId, bytes32 deal, address holder, uint64 officeShare, uint8 dealKind) external;

    function dealPlaceEnd(uint256 launchId, bytes32 deal) external;

    function inviteCounter(bytes32 inviteId, uint64 answerBy, uint256 amount, uint8 removalRule, uint8 delegationRule) external;
    function dealPlaceOf(uint256 launchId, bytes32 deal) external view returns (DealPlace memory);
}


interface IFloorOfficeDesksHop is IFloorDesksEvents, IFloorDesksErrors {
    function extRightsGrant(bytes32 giver, bytes32 receiver, uint16 rights, uint16[8] calldata spendBps, address scopeToken) external;
    function extRightsSet(bytes32 giver, bytes32 receiver, uint16 rights, uint16[8] calldata spendBps) external;
    function extRightsAssign(bytes32 giver, bytes32 receiver, address participant, uint16 rights) external;
    function officeOtcOffer(bytes32 officeId, address sellToken, uint256 sellAmount, address quote, uint256 priceX64, uint64 expiresAt) external returns (uint256 offerId);
    function officeOtcCancel(bytes32 officeId, uint256 offerId) external;
    function officeOtcFill(bytes32 officeId, uint256 offerId, uint256 amount, uint256 maxIn) external payable;
    function officeOtcPoolOpen(bytes32 officeId, uint256 launchId, address quote, uint256 amount, uint256 priceX64) external payable returns (uint256 poolId);
    function officeOtcPoolMove(bytes32 officeId, uint256 poolId, int256 delta) external payable;
    function officeOtcPoolClose(bytes32 officeId, uint256 poolId) external;
    function officeLendPoolOpen(bytes32 officeId, address asset, uint256 amount, uint16 ltvBps, uint32 rateBps, uint64 termSecs) external payable returns (uint256 poolId);
    function officeLendPoolMove(bytes32 officeId, uint256 poolId, int256 delta) external payable;
    function officeLendPoolClose(bytes32 officeId, uint256 poolId) external;
    function officeLoanTake(bytes32 officeId, uint256 poolId, uint256 launchId, uint256 collateral, uint256 borrow) external returns (uint256 loanId);
    function officeLoanRepay(bytes32 officeId, uint256 loanId, uint256 amount) external payable;
    function officeLoanCollect(bytes32 officeId, uint256 loanId) external;
    function officeKolDealOpen(bytes32 officeId, KolDealArgs calldata args) external payable returns (uint256 dealId);

    function officeKolDealAccept(uint256 dealId) external;
    function officeDealAccept(bytes32 officeId, uint8 kind, uint256 dealId) external;
    function extRightsOf(bytes32 giver, bytes32 receiver) external view returns (ExtRights memory);

    function officeBookOf(bytes32 officeId) external view returns (BookedItem[] memory open, HeldToken[] memory held);
}


interface IFloorVotingHop is IFloorDesksEvents, IFloorDesksErrors {

    function stakeOpen(uint256 launchId, uint256 amount, uint64 termSecs) external;
    function stakeExtend(uint256 launchId, uint256 add, uint64 termSecs) external;
    function stakeClose(uint256 launchId) external;
    function delegateSet(bytes32 officeId, uint8 rightsKind, bytes32[] calldata receivers, uint16[] calldata bps) external;
    function delegateTakeBack(bytes32 officeId, uint8 rightsKind, bytes32 receiver) external;

    function delegateClaim(bytes32 officeId, address delegator, address asset) external returns (uint256 amount);
    function launchOfficeSetHrr(uint256 launchId, uint16 hrrBps) external;
    function launchOfficeSetHsr(uint256 launchId, uint16 hsrBps, uint8 dest) external;
    function launchOfficeSetLar(uint256 launchId, uint16 larX100) external;
    function voteOpen(bytes32 officeId, uint8 action, bytes calldata args, uint64 endsAt) external returns (uint256 proposalId);
    function voteCast(uint256 proposalId, bool yes) external;
    function voteAbstain(uint256 proposalId) external;
    function voteWithdraw(uint256 proposalId) external;
    function voteClose(uint256 proposalId) external;
    function voteCastChild(uint256 proposalId, bytes32 childOfficeId, bool yes) external;
    function voteAnswer(uint256 proposalId, uint256 inviteId) external;
    function stakeOf(uint256 launchId, address wallet) external view returns (Stake memory);
    function delegationOf(bytes32 officeId, address delegator, uint8 rightsKind) external view returns (Delegation memory);
}


interface IFloorHolderSeatHop is IFloorDesksEvents, IFloorDesksErrors {
    function launchOfficeCfgOf(uint256 launchId) external view returns (LaunchOfficeCfg memory);
    function holderWeightOf(uint256 launchId, address wallet) external view returns (uint256);
    function holderSeatOf(uint256 launchId) external view returns (bytes32 officeId, uint256 totalWeight, uint16 hrrBps, uint16 hsrBps);
}


interface IFloorMarketMakingHop is IFloorDesksEvents, IFloorDesksErrors {
    function mmDealOffer(uint256 launchId, bytes32 mmOffice, MmDealArgs calldata args) external payable returns (uint256 dealId);
    function mmDealAnswer(uint256 dealId, bool accept) external;
    function mmDealLapse(uint256 dealId) external;
    function mmRightsSet(uint256 dealId, uint16 rights, uint16[8] calldata spendBps) external;
    function mmRecall(uint256 dealId, address asset, uint256 amount) external;
    function mmTopUp(uint256 dealId, address asset, uint256 amount) external payable;
    function mmEndEarly(uint256 dealId) external;
    function mmWalletAdd(uint256 dealId, address[] calldata wallets) external;
    function mmReturn(uint256 dealId, address asset, uint256 amount) external payable;
    function mmSettle(uint256 dealId) external;
    function mmBondClaim(uint256 dealId) external;
    function mmDealOf(uint256 dealId) external view returns (MmDeal memory);
}


interface IFloorLaunchpadHop is IFloorDesksEvents, IFloorDesksErrors {
    function launchpadRequest(bytes32 officeId, bytes32 name, bytes32 imageHash, uint16 placeBps) external returns (uint8 presetId);
    function setLaunchpadPreset(uint8 presetId, bytes32 officeId) external;
    function launchpadClose(uint8 presetId) external;

    function launchpadSeat(uint256 launchId) external;

    function launchpadForfeit(uint256 launchId) external;
    function launchpadPresetOf(uint8 presetId) external view returns (LaunchpadPreset memory);
}






interface IFloorExpensesHop is IFloorDesksEvents, IFloorDesksErrors {
    function expenseAdd(bytes32 officeId, address wallet, address asset, uint128 amount, uint32 periodSecs, uint64 firstDue, bool needsVote, bytes32 label) external returns (uint32 itemId);
    function expenseRemove(bytes32 officeId, uint32 itemId, bool payOwed) external;
    function expensePay(bytes32 officeId, uint32 itemId, uint128 amount, uint128 fromFloat) external;

    function payExpenses(bytes32 officeId, uint16 mask) external;
    function floatSet(bytes32 officeId, uint16 floatBps) external;
    function floatRelease(bytes32 officeId, address asset, uint128 amount) external;
    function expensesOf(bytes32 officeId) external view returns (uint16 floatBps, ExpenseItem[] memory items);
    function floatOf(bytes32 officeId, address asset) external view returns (uint256 floatHeld, uint256 heldForExpenses, uint256 grossTotal);
}

interface IFloorDesks is
    IFloorDeskHop,
    IFloorOfficeLockHop,
    IFloorTeamOfficeHop,
    IFloorOfficeDesksHop,
    IFloorVotingHop,
    IFloorHolderSeatHop,
    IFloorExpensesHop,
    IFloorMarketMakingHop,
    IFloorLaunchpadHop
{}
