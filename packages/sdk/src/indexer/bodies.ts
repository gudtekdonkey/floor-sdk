

import { ShapeError, array, big, bool, decimal, int, nullable, object, oneOf, optional, record, str } from "./decode.ts";
import type { Decoder, Infer } from "./decode.ts";
import type { DevBuy, DevBuyRole } from "../v2/devbuy.ts";

export const INDEXED = object({ block: int, timestamp: int });
export type Indexed = Infer<typeof INDEXED>;
const indexed = nullable(INDEXED);

export const FEES = object({ backing: big, team: big, platform: big, floorFee: big, holder: big });
export type Fees = Infer<typeof FEES>;

export const MILESTONE_CLASSES = ["team", "holder", "platform", "floor"] as const;
export const MILESTONES = object({ team: big, holder: big, platform: big, floor: big });
export type Milestones = Infer<typeof MILESTONES>;

export const DEV_BUY_ROLE: Decoder<DevBuyRole> = oneOf("creator", "team_member", "team_share_buy", "team_buy");

export const DEV_BUY = object({
  role: DEV_BUY_ROLE,
  trader: str,
  quoteIn: big,
  tokens: big,
  priceBeforeX64: big,
  priceAfterX64: big,
  impactBps: big,
  priceNowX64: big,
  changeSinceBps: big,
  block: int,
  timestamp: int,
  tx: str,
  id: str,
});

export type DevBuyItem = Infer<typeof DEV_BUY>;

type Assert<T extends true> = T;
type _DevBuyItemIsSdk = Assert<DevBuyItem extends Omit<DevBuy, "launch" | "slot"> ? true : false>;

export const BONDING = object({ tokens: big, sold: big, left: big, priceX64: big });

const BURN_FIELDS = {
  timestamp: int,
  block: int,
  txnId: nullable(str),
  source: oneOf("program", "dead", "wallet"),
  wallet: nullable(str),
  role: nullable(int),
  place: nullable(int),
  burned: big,
  fromTeamBuy: nullable(big),
  fromShareBought: nullable(big),
  fromWallet: nullable(big),
  balanceBefore: nullable(big),
  pctBps: nullable(int),
  supplyAfter: nullable(big),
  sOutAfter: nullable(big),
  floorAfterX64: nullable(big),
  sOutBefore: nullable(big),
  floorBeforeX64: nullable(big),
  scene: bool,

  floorRiseBps: nullable(int),
};
export const BURN = object(BURN_FIELDS);
export type Burn = Infer<typeof BURN>;
export type Bonding = Infer<typeof BONDING>;

const LAUNCH_FIELDS = {
  id: str,

  pair: str,
  chain: str,
  token: str,
  quote: str,
  creator: str,
  name: nullable(str),
  symbol: nullable(str),
  tokenDecimals: nullable(int),
  preset: int,
  presetHash: str,
  graduated: bool,

  graduation: nullable(object({ block: int, timestamp: int, tx: str })),

  teamSlot: array(object({ wallet: str, place: int, shareBps: optional(nullable(int)), owed: optional(nullable(big)), claimed: optional(nullable(big)), teamBuy: optional(nullable(big)), teamBuyLocked: optional(nullable(big)), unlockAt: optional(nullable(int)) })),
  phase: oneOf("bonding", "stacks", "tail"),
  floorX64: big,
  sqrtF: big,

  floorMoney: big,
  cushionMoney: big,
  vault: big,
  bidMoney: big,
  liquidity: big,
  liquidityMode: oneOf("all", "bid"),
  priceX64: big,
  sqrtPrice: big,
  sqrtLMax: big,
  circulating: object({ sCirc: big, dead: big }),
  marketCap: big,
  supply: big,
  unlisted: bool,
  quoteDecimals: nullable(int),
  teamSlotRateBps: nullable(int),

  nextBuyPriceX64: optional(nullable(big)),
  stackEndX64: optional(nullable(big)),
  stackLeft: optional(nullable(big)),
  stackSold: optional(nullable(big)),
  stackSoldBps: optional(nullable(int)),
  bidTopX64: nullable(big),
  teamBuyUnlockAt: nullable(int),
  teamBuyUnlocked: bool,
  teamBuyUnlockedTs: nullable(int),
  milestones: object({ booked: MILESTONES, paid: MILESTONES }),
  holderIndex: object({ index: big, wMatured: big, wPending: big, carry: big, rolls: int }),
  volumeGross: big,
  trades: int,
  feesOut: FEES,
  conservation: nullable(object({ inBook: big, held: big, delta: big })),
  devBuy: nullable(object({ count: int, teamBuyUnlocked: bool, quoteIn: big, tokens: big, latest: DEV_BUY })),

  created: object({ block: int, timestamp: int, sqrtP0: nullable(big), teamBuy: big }),
  bonding: nullable(BONDING),

  burns: object({ count: int, burned: big, teamBuyBurned: big, shareBoughtBurned: big, walletBurned: big, last: nullable(BURN), lastScene: nullable(BURN) }),
};
export const LAUNCH = object(LAUNCH_FIELDS);
export type Launch = Infer<typeof LAUNCH>;

const LISTED_FIELDS = {
  ...LAUNCH_FIELDS,
  volume24hGross: nullable(big),
  holders: int,

  holdersChange1h: nullable(int),

  holdersChange24h: nullable(int),

  volume1h: nullable(big),

  volumePrev1h: nullable(big),

  maxLossPpm: optional(nullable(int)),

  backedPpm: nullable(int),
  volume24hUsd: nullable(decimal),

  volume1hUsd: nullable(decimal),
  volumePrev1hUsd: nullable(decimal),
  marketCapUsd: nullable(decimal),

  athPriceX64: nullable(big),

  athPriceUsd: nullable(decimal),

  athMarketCap: optional(nullable(big)),

  athMarketCapUsd: optional(nullable(decimal)),

  floorPriceUsd: optional(nullable(decimal)),

  floorMarketCap: optional(big),

  floorMarketCapUsd: optional(nullable(decimal)),

  trendingScore: nullable(big),

  change24hBps: optional(nullable(int)),
};
export const LISTED_LAUNCH = object(LISTED_FIELDS);
export type ListedLaunch = Infer<typeof LISTED_LAUNCH>;

export const LIVE_LAUNCH = object({ ...LAUNCH_FIELDS, volume24hGross: nullable(big), holders: int, change24hBps: optional(nullable(int)) });
export type LiveLaunch = Infer<typeof LIVE_LAUNCH>;

const TRADE_FIELDS = {
  launch: str,
  trader: str,
  side: oneOf("buy", "sell"),
  tokens: big,
  quoteGross: big,
  quoteNet: big,
  fees: FEES,
  traderRef: big,
  creatorRef: nullable(big),
  recipient: str,
  refund: big,
  fromResale: big,
  fromFirst: big,
  unfilled: big,
  steps: int,
  budgetHit: bool,
  kind: nullable(int),
  credits: object({ backing: big, team: big, platform: big, floorFee: big, holder: big, traderRef: big, creatorRef: nullable(big), teamSlot: nullable(big), teamMilestone: big }),
  priceX64: big,
  floorX64: big,
  circulating: big,

  floorMoney: nullable(big),

  bidMoney: nullable(big),
  liquidity: big,
  block: int,
  timestamp: int,
  tx: str,
  txnIndex: int,
  eventIndex: int,

  via: optional(nullable(str)),

  viaSigner: optional(nullable(str)),

  viaRoute: optional(nullable(str)),
};
export const TRADE = object(TRADE_FIELDS);
export type Trade = Infer<typeof TRADE>;

export const TRADE_REFS = object({ tp: optional(str), t: optional(array(str)), cp: optional(str), c: optional(array(str)) });
export type TradeRefs = Infer<typeof TRADE_REFS>;

export const STREAM_TRADE = object({ ...TRADE_FIELDS, refs: optional(TRADE_REFS) });
export type StreamTrade = Infer<typeof STREAM_TRADE>;

export const PAGED_TRADE = object({ id: str, ...TRADE_FIELDS });
export type PagedTrade = Infer<typeof PAGED_TRADE>;

export const HEAD = object({
  chain: str,
  indexed,
  safe: nullable(int),
  chainHead: nullable(int),
  lag: nullable(int),
  ready: bool,
  servesUnsafe: bool,
  rollbacks: int,
  startBlock: int,
  stalled: optional(nullable(object({ slot: int, signature: str, cycles: int, error: str, ok: bool }))),
});
export type Head = Infer<typeof HEAD>;

export const LATEST_BLOCK = object({ indexed, block: object({ blockNumber: int, blockTimestamp: int }) });
export type LatestBlock = Infer<typeof LATEST_BLOCK>;

export const QUOTES = object({
  indexed,
  priceUpdater: nullable(str),
  priceUpdaterReported: bool,
  maxAgeS: int,
  quotes: array(object({ mint: str, enabled: bool, createFee: big, usdCentsX64: big, updatedAt: int, ageS: int, fresh: bool, symbol: nullable(str), name: nullable(str), decimals: nullable(int) })),
});
export type Quotes = Infer<typeof QUOTES>;

export const SUMMARY = object({
  indexed,
  liquidityMode: oneOf("all", "bid"),
  quotes: array(object({
    quote: str,
    launches: int,
    graduated: int,
    backing: big,
    liquidity: big,
    volume: big,
    marketCap: big,
    liquidityUsd: nullable(decimal),
    volumeUsd: nullable(decimal),
    marketCapUsd: nullable(decimal),
    usdSource: nullable(str),
  })),
});
export type Summary = Infer<typeof SUMMARY>;

export const FLOOR_ROUTED = object({
  indexed,
  launches: array(object({ launch: str, quote: str, floorFee: big, floorMilestone: big })),
  pending: array(object({ quote: str, amount: big })),

  next: optional(nullable(str)),
});
export type FloorRouted = Infer<typeof FLOOR_ROUTED>;

export const EVENTS = object({
  events: array(object({
    block: object({ blockNumber: int, blockTimestamp: int }),
    eventType: oneOf("swap"),
    txnId: str,
    txnIndex: int,
    eventIndex: int,
    maker: str,
    pairId: str,

    asset0In: optional(decimal),
    asset1In: optional(decimal),
    asset0Out: optional(decimal),
    asset1Out: optional(decimal),
    priceNative: decimal,
    reserves: object({ asset0: decimal, asset1: decimal }),
  })),
});
export type Events = Infer<typeof EVENTS>;

const nextCursor: Decoder<string | null> = (v, p) => (v === undefined || v === null ? null : str(v, p));

const perRow = <T>(d: Decoder<T>): Decoder<T[]> => (v, p) => (v === undefined ? [] : array(d)(v, p));

export const LAUNCHES = object({
  indexed, total: int, offset: int, launches: array(LISTED_LAUNCH), missing: array(str),
  cursors: perRow(str), keys: perRow(nullable(str)), next: optional(nullable(str)),
});
export type Launches = Infer<typeof LAUNCHES>;

export const LAUNCH_LIST = object({ quote: str, total: int, launches: array(LISTED_LAUNCH), cursors: array(str), keys: array(nullable(str)), next: nullable(str) });
export const LAUNCH_LISTS = object({ indexed, lists: array(LAUNCH_LIST) });
export type LaunchLists = Infer<typeof LAUNCH_LISTS>;

const SEARCH_SERVED_TIER: Decoder<0 | 1 | 2 | 3 | 4> = (v, p) => {
  const n = int(v, p);
  if (n < 0 || n > 4) throw new ShapeError(p, "a tier 0..4", v);
  return n as 0 | 1 | 2 | 3 | 4;
};

export const LAUNCH_SEARCH = object({ indexed, q: str, launches: array(object({ ...LISTED_FIELDS, tier: SEARCH_SERVED_TIER })), next: nextCursor });
export type LaunchSearch = Infer<typeof LAUNCH_SEARCH>;

export const LAUNCH_ONE = object({ indexed, launch: LISTED_LAUNCH });

export const LAUNCH_STATE = object({ launch: str, mint: str, block: nullable(int), ts: nullable(int), seq: int, state: LIVE_LAUNCH });
export type LaunchState = Infer<typeof LAUNCH_STATE>;

export const LAUNCH_MILESTONES = object({ indexed, classes: array(str), booked: MILESTONES, paid: MILESTONES });
export type LaunchMilestones = Infer<typeof LAUNCH_MILESTONES>;

export const HOLDERS = object({ indexed, source: oneOf("positions", "trades"), total: int, holders: array(object({ holder: str, amount: big, openedTs: int })) });
export type Holders = Infer<typeof HOLDERS>;

export const TRADES = object({ indexed, trades: array(PAGED_TRADE), next: nullable(str) });
export type Trades = Infer<typeof TRADES>;

export const LAUNCH_CLAIM = object({ launch: str, claimer: str, types: int, quote: str, amount: big, holder: big, teamBuy: optional(big), block: int, ts: int, tx: str, id: optional(str) });
export type LaunchClaim = Infer<typeof LAUNCH_CLAIM>;
export const LAUNCH_CLAIMS = object({ indexed, claims: array(LAUNCH_CLAIM), next: optional(nullable(str)) });
export type LaunchClaims = Infer<typeof LAUNCH_CLAIMS>;

export const DEV_BUYS = object({ indexed, teamBuyUnlocked: bool, teamBuyUnlockedTs: nullable(int), devBuys: array(DEV_BUY), next: optional(nullable(str)), totals: object({ count: int, tokens: big, quote: big }), asOf: nullable(str) });
export type DevBuys = Infer<typeof DEV_BUYS>;

export const MEMBER_SOLD_ROW = object({ launch: str, member: str, place: int, amount: big, quoteOut: big, block: int, timestamp: int, tx: str, id: str });
export type MemberSoldRow = Infer<typeof MEMBER_SOLD_ROW>;
export const MEMBER_SOLD = object({ indexed, memberSold: array(MEMBER_SOLD_ROW), next: optional(nullable(str)) });
export type MemberSoldBody = Infer<typeof MEMBER_SOLD>;

export const LAUNCH_ACCOUNT = object({ indexed, launch: str, mint: str, slot: int, data: str });
export type LaunchAccountBody = Infer<typeof LAUNCH_ACCOUNT>;

export const CANDLE_INTERVALS = ["1s", "5s", "1m", "5m", "15m", "1h", "4h", "1d"] as const;
export type CandleInterval = (typeof CANDLE_INTERVALS)[number];

export const CANDLE_INTERVAL_SECS: Readonly<Record<CandleInterval, number>> = { "1s": 1, "5s": 5, "1m": 60, "5m": 300, "15m": 900, "1h": 3_600, "4h": 14_400, "1d": 86_400 };

export const CANDLES_MAX = 5_000;

export const CANDLE_BUNDLE_LIMIT = 300;

export const CANDLE = object({
  time: int,
  open: nullable(decimal),
  high: nullable(decimal),
  low: nullable(decimal),
  close: nullable(decimal),
  openX64: big,
  highX64: big,
  lowX64: big,
  closeX64: big,
  openUsd: nullable(decimal),
  highUsd: nullable(decimal),
  lowUsd: nullable(decimal),
  closeUsd: nullable(decimal),
  volumeQuoteRaw: big,
  volumeUsd: nullable(decimal),
  volumeTokensRaw: big,
  volumeBuyQuoteRaw: big,
  volumeSellQuoteRaw: big,
  buys: int,
  sells: int,

  floorX64: optional(nullable(big)),

  circulating: optional(nullable(big)),

  marketCapHigh: optional(nullable(big)),
  marketCapLow: optional(nullable(big)),
});
export type Candle = Infer<typeof CANDLE>;

export const MCAP_INTERVALS = ["1h", "1d"] as const;

export const MCAP_PAGE_MAX = 2_000;

export const MCAP_POINT = object({ time: int, marketCap: big, circulating: big, priceX64: big });
export type McapPoint = Infer<typeof MCAP_POINT>;

export const MCAP = object({ indexed, launch: str, interval: oneOf(...MCAP_INTERVALS), points: array(MCAP_POINT), next: nullable(int) });
export type Mcap = Infer<typeof MCAP>;

export const HELD_ROW = object({ at: int, wallets: int, tokens: big });
export type HeldRow = Infer<typeof HELD_ROW>;

export const HELD = object({ indexed, launch: str, interval: nullable(oneOf(...MCAP_INTERVALS)), rows: array(HELD_ROW), next: nullable(int) });
export type Held = Infer<typeof HELD>;

const USD_RATE = object({ centsX64: nullable(big), source: nullable(str), ageS: nullable(int) });

export const CANDLES = object({
  indexed,
  launch: str,
  token: str,
  quote: str,
  interval: str,
  seconds: int,
  from: int,
  to: int,
  quietBuckets: oneOf("absent"),
  usd: USD_RATE,
  candles: array(CANDLE),
});
export type Candles = Infer<typeof CANDLES>;

export const CANDLES_MANY = object({ indexed, interval: str, series: array(CANDLES), missing: array(str) });
export type CandlesMany = Infer<typeof CANDLES_MANY>;

export const CANDLE_BUNDLE = object({
  indexed,
  launch: str,
  token: str,
  quote: str,
  quietBuckets: oneOf("absent"),
  usd: USD_RATE,
  limit: int,
  pages: record(object({ interval: str, seconds: int, from: int, to: int, candles: array(CANDLE) })),
});
export type CandleBundle = Infer<typeof CANDLE_BUNDLE>;

export const HIGH = object({ timestamp: int, block: int, txnId: nullable(str), txnIndex: int, eventIndex: int, priceX64: big, supply: big, circulating: big, marketCap: big });
export type High = Infer<typeof HIGH>;

export const HIGHS = object({ indexed, launch: str, first: nullable(HIGH), highs: array(HIGH), more: bool });
export type Highs = Infer<typeof HIGHS>;

export const TRADER_WINDOWS = ["1h", "24h", "7d", "all"] as const;
export type TraderWindow = (typeof TRADER_WINDOWS)[number];

export const LAUNCH_TRADERS = object({
  indexed,
  launch: str,
  window: oneOf(...TRADER_WINDOWS),
  traders: array(object({ trader: str, volume: big, bought: big, sold: big, spent: big, received: big, buys: int, sells: int, lastTimestamp: int })),
});
export type LaunchTraders = Infer<typeof LAUNCH_TRADERS>;

export const QUOTE_CHAIN = object({ indexed, launch: str, chain: array(object({ launch: str, token: str, quote: str })) });
export type QuoteChain = Infer<typeof QUOTE_CHAIN>;

export const DEV_TRADES = object({ indexed, launch: str, creator: str, trades: array(TRADE) });
export type DevTrades = Infer<typeof DEV_TRADES>;

export const BURNS = object({ indexed, launch: str, burns: array(object({ id: optional(str), amount: big, block: int, timestamp: int })), program: array(object({ ...BURN_FIELDS, id: optional(str) })), wallet: array(object({ ...BURN_FIELDS, id: optional(str) })), next: optional(nullable(str)) });
export type Burns = Infer<typeof BURNS>;

export const RT_POINTS_MAX = 720;

export const RAISE_STEPS = [60, 300, 900, 3_600, 14_400, 86_400] as const;

function checked<T>(d: Decoder<T>, ok: (v: T) => string | null): Decoder<T> {
  return (v, p) => {
    const x = d(v, p);
    const why = ok(x);
    if (why !== null) throw new ShapeError(p, why, v);
    return x;
  };
}
const ascending = (xs: readonly { time: number }[], strict: boolean): boolean => xs.every((x, i) => i === 0 || (strict ? x.time > xs[i - 1]!.time : x.time >= xs[i - 1]!.time));

export const RAISE_COUNTS = object({
  buys: int,
  sells: int,

  last: nullable(int),

  largest: nullable(object({ time: int, amount: big, id: str })),

  raised: big,
});

export const RAISE_SERIES = checked(
  object({
    indexed,
    launch: str,
    from: int,
    to: int,
    step: int,
    points: array(object({ time: int, liveTotal: big })),
    pace: array(object({ time: int, bought: big, sold: big })),
    counts: RAISE_COUNTS,
    total: int,
    first: nullable(str),
    asOf: nullable(str),
  }),
  (b) => (b.points.length > RT_POINTS_MAX ? `at most ${RT_POINTS_MAX} points` : !b.points.every((x, i) => i === 0 || x.time === b.points[i - 1]!.time + b.step) ? "points on the grid, oldest first" : !ascending(b.pace, true) ? "pace oldest first" : null),
);
export type RaiseSeries = Infer<typeof RAISE_SERIES>;

export const FLOOR_STEP = object({ id: str, block: int, timestamp: int, floorX64: big, floorMoney: nullable(big) });

export const FLOOR_STEPS = checked(
  object({
    indexed,
    launch: str,
    from: int,
    to: int,
    points: int,
    steps: array(FLOOR_STEP),
    totals: object({ steps: int, first: nullable(str), last: nullable(str), firstFloorX64: nullable(big), lastFloorX64: nullable(big) }),
    asOf: nullable(str),
  }),
  (b) => (b.points > RT_POINTS_MAX || b.steps.length > b.points ? `at most ${Math.min(b.points, RT_POINTS_MAX)} steps` : !b.steps.every((x, i) => i === 0 || x.timestamp > b.steps[i - 1]!.timestamp) ? "steps oldest first" : b.steps.length > b.totals.steps ? "no more steps than the totals count" : null),
);
export type FloorSteps = Infer<typeof FLOOR_STEPS>;

export const roundTrip: Decoder<number> = (v, p) => {
  if (typeof v !== "string") throw new ShapeError(p, "a round-trip number string", v);
  const n = Number(v);
  if (!Number.isFinite(n) || String(n) !== v) throw new ShapeError(p, "a round-trip number string", v);
  return n;
};

export const POSITION_FOLD = object({

  held: roundTrip,

  cost: roundTrip,

  realised: roundTrip,

  costSold: roundTrip,

  uncoveredSold: roundTrip,
});

export const POSITION_TOTALS_ROW = object({
  wallet: str,
  launch: str,
  token: str,
  quote: str,
  fills: int,
  buys: int,
  sells: int,
  bought: big,
  sold: big,
  spent: big,
  received: big,
  teamBuy: big,
  firstTs: nullable(int),
  lastTs: nullable(int),
  asOf: nullable(str),
  quoteDecimals: nullable(int),
  fold: nullable(POSITION_FOLD),
  foldReason: nullable(str),
});
export type PositionTotalsRow = Infer<typeof POSITION_TOTALS_ROW>;

export const POSITION_TOTALS = checked(
  object({ indexed, wallet: str, positions: array(POSITION_TOTALS_ROW), next: nullable(str) }),
  (b) => (b.positions.some((r) => (r.fold === null) === (r.foldReason === null)) ? "fold or its reason, one of them" : b.positions.some((r) => r.fills !== r.buys + r.sells) ? "fills = buys + sells" : null),
);
export type PositionTotals = Infer<typeof POSITION_TOTALS>;

export const STATS_MONEY = object({ byQuote: record(big), usd: decimal, usdMissing: int });

export const WALLET_STATS = object({
  indexed: nullable(INDEXED),
  wallet: str,
  trader: object({
    trades: int, buys: int, sells: int, launches: int,
    volume: STATS_MONEY,
    realised: object({ byQuote: record(roundTrip), usd: decimal, usdMissing: int }),
    closed: int, wins: int, winRateBps: nullable(int),
    biggestWin: nullable(object({ usd: decimal, launch: str })),
    biggestLoss: nullable(object({ usd: decimal, launch: str })),
    early: object({ firstBuyers: int, firstMinutes: int, buyersN: int, windowS: int }),
    avgHoldS: nullable(int),

    avgFirstSellS: optional(nullable(int)),
    firstSell: optional(object({ launches: int, sold: int, unsold: int, avgSoldOnlyS: nullable(int) })),

    entryMcap: optional(object({ avgUsd: nullable(decimal), medianUsd: nullable(decimal), launches: int, usdMissing: int })),

    exitMultiple: optional(object({ meanBps: nullable(int), medianBps: nullable(int), positions: int })),
    resaleBps: nullable(int),
  }),
  member: object({
    places: int, launches: int,
    buybacks: object({ count: int, spent: STATS_MONEY, tokens: big, weightedBps: nullable(int), weightedBpsByQuote: record(int), meanBps: nullable(int), firstTs: nullable(int), lastTs: nullable(int) }),
    buybackDays: object({ days: int, streak: int, bestStreak: int, lastDay: nullable(int) }),
    teamShare: object({ withdrawn: STATS_MONEY, boughtBack: STATS_MONEY, owed: nullable(STATS_MONEY), owedShareBoughtTokens: nullable(big) }),
    burns: object({ count: int, tokens: big, supplyBps: int, usd: decimal, usdMissing: int }),
    sold: object({ count: int, tokens: big, quote: STATS_MONEY, boughtTokens: big, soldBps: nullable(int) }),
    teamBuy: object({
      launches: int, tokens: big, burned: big, sold: big, kept: big, locked: big, unsplit: int,
      launchesSold: int, launchesKept: int, firstSoldTs: nullable(int), avgHeldAfterLockS: nullable(int),
      owedTokens: nullable(big), lockedTokens: nullable(big),
    }),
  }),
  creator: object({
    launches: int, graduated: int, graduationBps: nullable(int), medianGraduateS: nullable(int),
    peakMcap: object({ bestUsd: nullable(decimal), bestLaunch: nullable(str), medianUsd: nullable(decimal), avgUsd: optional(nullable(decimal)) }),

    currentMcap: optional(object({ avgUsd: nullable(decimal), medianUsd: nullable(decimal), launches: int, usdMissing: int })),
    volume: STATS_MONEY, holders: int, activeLaunches: int, activeWindowS: int,

    uniqueHolders: optional(object({ allTime: int, current: int, repeat: int, repeatBps: nullable(int), windowS: int })),

    snipers: optional(object({ launches: int, wallets: int, avgSupplyBps: nullable(int), maxSupplyBps: nullable(int), windowS: int })),

    teamSold24h: optional(object({ launches: int, launchesSold: int, maxTeamSold24hBps: nullable(int), maxSupplyBps: nullable(int), windowS: int })),

    retention: optional(array(object({ day: int, launches: int, avgBps: int }))),

    teamShareParts: optional(object({ teamFee: STATS_MONEY, teamMilestone: STATS_MONEY })),
    teamBuy: object({ launches: int, tokens: big, cost: STATS_MONEY, unsplit: int, toOtherPlaces: big }),
    teamSlot: object({ launches: int, members: int, maxMembers: int }),
    refs: object({ takenFromTeamShare: STATS_MONEY }),
  }),
  referrer: object({ referred: int, earned: STATS_MONEY, owed: nullable(STATS_MONEY) }),
});
export type WalletStats = Infer<typeof WALLET_STATS>;

export const LAUNCH_TRADED = checked(
  object({ indexed, launch: str, traded: array(object({ wallet: str, traded: bool, firstTs: nullable(int) })), asOf: nullable(str) }),
  (b) => (b.traded.some((r) => r.traded === (r.firstTs === null)) ? "firstTs exactly where traded" : null),
);
export type LaunchTraded = Infer<typeof LAUNCH_TRADED>;

export const DEAL_PROOF = object({ state: int, hash: nullable(str), windowEnds: nullable(big), objected: bool });

export const DEAL_SPLIT = object({ kind: int, kol: str, kolPart: big, agency: nullable(str), agencyPart: big, tiers: array(nullable(str)), refs: array(big), feeRest: big });

export const DEAL_UPFRONT = object({ amount: big, fee: big, token: str, timestamp: int, tx: str });
export type DealUpfront = Infer<typeof DEAL_UPFRONT>;

export const DEAL = object({
  escrow: str, launcher: str, kol: str, ref32: str, asset: str, isToken: bool, version: int,
  targets: array(big), amounts: array(big), total: big, expiry: big, armedAt: array(big),
  released: array(nullable(object({ amount: big, fee: big, marketCap: big }))),

  upfront: array(DEAL_UPFRONT),
  refunded: nullable(big), cancelAgreed: int, cancelled: bool,
  kinds: array(int), proofMask: int, agency: nullable(str), agencyBps: int, volAtLock: big,
  proof: array(nullable(DEAL_PROOF)), split: array(nullable(DEAL_SPLIT)),
});
export type Deal = Infer<typeof DEAL>;

export const SEAT_AGENCY = object({ place: int, key: str, agency: str, agencyBps: int, paid: big });
export const DEALS = object({ indexed, launch: str, deals: array(DEAL), seatAgencies: array(SEAT_AGENCY) });
export type Deals = Infer<typeof DEALS>;

const AGENCY_SPLIT = object({ fee: big, refs: array(big), tiers: array(nullable(str)), feeRest: big, agencyTotal: big, parts: array(big), dust: big });
export const AGENCY_STEP = object({
  step: int, kind: int, amount: big, target: big, armedAt: big, armedValue: nullable(big), released: bool, releasedAt: nullable(int), releasedTx: nullable(str), value: nullable(big),
  split: nullable(AGENCY_SPLIT), proof: nullable(object({ state: int, by: str, hash: str, ends: big })),
});
export const AGENCY_PLACE = object({ place: int, payee: str, bps: int, required: bool, paid: big, owed: big, last: nullable(object({ name: str, timestamp: int, tx: str })) });

export const AGENCY_DEAL = object({
  deal: str, launch: str, launcher: str, agency: str, asset: str, isToken: bool, ref32: str, n: int, kinds: array(int), proofMask: int, agencyBps: int, feeBps: int,
  requiredHash: str, nRequired: int, targets: array(big), amounts: array(big), total: big, expiry: big, openedAt: int,
  status: int, end: int, back: nullable(big), cancelBy: int, cancelAgreed: int, state: str, stateCode: int,
  roster: object({ locked: bool, nKols: int, kols: array(str), kolBps: array(int), requiredMask: int, lockedAt: big, volAtLock: big }),
  steps: array(AGENCY_STEP), places: array(AGENCY_PLACE),
});
export type AgencyDealRow = Infer<typeof AGENCY_DEAL>;
export const AGENCY_DEALS = object({ indexed, launch: str, deals: array(AGENCY_DEAL) });
export type AgencyDeals = Infer<typeof AGENCY_DEALS>;
export const AGENCY_DEAL_BODY = object({ indexed, deal: AGENCY_DEAL });
export type AgencyDealBody = Infer<typeof AGENCY_DEAL_BODY>;
export const AGENCY_WALLET_DEALS = object({ indexed, wallet: str, deals: array(AGENCY_DEAL) });
export type AgencyWalletDeals = Infer<typeof AGENCY_WALLET_DEALS>;

const LOCK_HOLDER = object({ wallet: str, place: nullable(int) });

export const TEAM_BUY_LOCK = object({ kind: oneOf("teamBuy"), tokens: big, createdAt: int, unlocked: bool, unlockedAt: nullable(int), unlockAt: nullable(int), locked: big, claimed: big, holders: array(LOCK_HOLDER) });
export type TeamBuyLock = Infer<typeof TEAM_BUY_LOCK>;
export const LAUNCH_LOCKS = object({ indexed, launch: str, locks: array(TEAM_BUY_LOCK) });
export type LaunchLocks = Infer<typeof LAUNCH_LOCKS>;

export const MARK_ROLES = ["creator", "teamSlot", "creatorRef", "top10"] as const;
export type MarkRole = (typeof MARK_ROLES)[number];

export const MARK = object({ id: str, ...TRADE_FIELDS, who: array(oneOf(...MARK_ROLES)) });
export type Mark = Infer<typeof MARK>;

export const MARKS = object({ indexed, launch: str, trades: array(MARK), next: nullable(str) });
export type Marks = Infer<typeof MARKS>;

export const PRICE = object({
  indexed,
  launch: str,
  phase: oneOf("bonding", "stacks", "tail"),
  priceX64: big,
  livePriceX64: big,
  floorX64: big,

  maxLossPpm: optional(nullable(int)),

  backedPpm: int,
  bidTopX64: nullable(big),
  lastTrade: nullable(object({ priceAfterX64: big, timestamp: int, block: int })),
  headTimestamp: nullable(int),
  ageS: nullable(int),
  quoteUsd: USD_RATE,
  priceUsd: nullable(decimal),
});
export type Price = Infer<typeof PRICE>;

export const WALLET_TRADES = object({ indexed, wallet: str, trades: array(PAGED_TRADE), next: nullable(str) });
export type WalletTrades = Infer<typeof WALLET_TRADES>;

export const TON_ACTIVITY_KINDS = ["buy", "sell", "claim", "team_slot_add", "team_share_buy", "burn", "withdraw", "create", "unlock_team_buy", "backing", "refused", "aborted"] as const;

export const TON_FILL = object({ tokensIn: nullable(big), tokensOut: nullable(big), quoteIn: nullable(big), quoteOut: nullable(big), refund: nullable(big) });
export type TonFill = Infer<typeof TON_FILL>;

export const TON_REASON = object({ code: oneOf("aborted", "refused"), op: nullable(int), class: nullable(int), refunded: nullable(big) });
export type TonReason = Infer<typeof TON_REASON>;

export const TON_ACTIVITY_ROW = object({
  id: str,
  txnId: str,
  block: int,
  timestamp: int,
  kind: oneOf(...TON_ACTIVITY_KINDS),
  status: oneOf("landed", "failed"),
  final: bool,
  launch: nullable(str),
  quote: nullable(str),
  queryId: nullable(str),
  types: nullable(int),
  fill: TON_FILL,
  reason: nullable(TON_REASON),
});
export type TonActivityRow = Infer<typeof TON_ACTIVITY_ROW>;

export const TON_ACTIVITY = object({ indexed, wallet: str, activity: array(TON_ACTIVITY_ROW), next: nullable(str) });
export type TonActivity = Infer<typeof TON_ACTIVITY>;

export const TON_OUTCOME = object({ indexed, wallet: str, queryId: str, outcome: oneOf("pending", "landed", "failed"), seen: bool, row: nullable(TON_ACTIVITY_ROW) });
export type TonOutcome = Infer<typeof TON_OUTCOME>;

export const POSITIONS = object({ indexed, wallet: str, positions: array(object({ launch: str, token: str, quote: str, tokens: big })), next: optional(nullable(str)) });
export type Positions = Infer<typeof POSITIONS>;

export const WALLET_LOCKS = object({
  indexed,
  wallet: str,
  locks: array(object({ launch: str, token: str, kind: oneOf("teamBuy"), direction: oneOf("incoming", "outgoing"), tokens: big, place: nullable(int), createdAt: int, unlocked: bool, unlockedAt: nullable(int), unlockAt: nullable(int), locked: big, claimed: big, holders: array(LOCK_HOLDER) })),

  next: optional(nullable(str)),
});
export type WalletLocks = Infer<typeof WALLET_LOCKS>;

const AT = { timestamp: int, block: int, id: optional(str) };

export const INBOX_CLAIMED = object({ ...AT, kind: oneOf("claimed"), launch: str, quote: str, types: int, amount: big, holder: big, txnId: nullable(str) });

export const INBOX_GRADUATED = object({ ...AT, kind: oneOf("graduated"), launch: str, priceX64: big, txnId: nullable(str) });

export const INBOX_SLOT = object({ ...AT, kind: oneOf("slot"), launch: str, place: int });

export const INBOX_DEV_BURN = object({ ...BURN_FIELDS, id: optional(str), kind: oneOf("devBurn"), launch: str });

export const INBOX_DEV_BUY = object({ ...AT, kind: oneOf("devBuy"), launch: str, wallet: str, role: DEV_BUY_ROLE, count: int, quoteIn: big, tokens: big, txnId: nullable(str) });

export type InboxItem = Infer<typeof INBOX_CLAIMED> | Infer<typeof INBOX_GRADUATED> | Infer<typeof INBOX_SLOT> | Infer<typeof INBOX_DEV_BURN> | Infer<typeof INBOX_DEV_BUY>;
export const INBOX_KINDS = ["claimed", "graduated", "slot", "devBurn", "devBuy"] as const;

const INBOX_BY_KIND = { claimed: INBOX_CLAIMED, graduated: INBOX_GRADUATED, slot: INBOX_SLOT, devBurn: INBOX_DEV_BURN, devBuy: INBOX_DEV_BUY };

export function inboxItem(v: unknown, p: string): InboxItem | null {
  const kind = typeof v === "object" && v !== null ? (v as { kind?: unknown }).kind : undefined;
  const d = typeof kind === "string" && Object.hasOwn(INBOX_BY_KIND, kind) ? INBOX_BY_KIND[kind as keyof typeof INBOX_BY_KIND] : null;
  if (d === null) {
    str(kind, `${p}.kind`);
    return null;
  }
  return d(v, p) as InboxItem;
}

export const INBOX = object({ indexed, wallet: str, items: (v: unknown, p: string) => array(inboxItem)(v, p).filter((x): x is InboxItem => x !== null), next: optional(nullable(str)) });
export type Inbox = Infer<typeof INBOX>;

export const CLAIM_ROW = object({
  block: int,
  timestamp: int,
  txnId: nullable(str),
  sender: str,
  launch: nullable(str),
  quote: str,
  types: int,
  creator: big,
  creatorRef: big,
  teamSlot: big,
  traderRef: big,
  holder: big,
  extra: big,
  amount: big,
  teamBuy: big,
});
export type ClaimRow = Infer<typeof CLAIM_ROW>;

export const CLAIM_HISTORY = object({ indexed, wallet: str, claims: array(CLAIM_ROW), next: optional(nullable(str)) });
export type ClaimHistory = Infer<typeof CLAIM_HISTORY>;

const QUOTE_TOTAL = object({ quote: str, total: big, types: int });

export const CLAIM_VIEW = object({
  indexed,
  claims: object({
    wallet: str,
    atBlock: nullable(int),
    quotes: array(QUOTE_TOTAL),
    totals: record(big),
    launches: optional(array(object({
      launch: str,
      quoteMint: str,
      places: array(int),
      types: int,
      owed: object({ creator: big, creatorRef: big, teamSlot: big }),
      tokens: object({ teamBuy: big, shareBought: big, teamBuyLockedLot: big }),
    }))),
    refOwed: optional(array(object({ account: str, quoteMint: str, owed: big }))),
    pendingRollUp: optional(array(object({ traderRef: str, quoteMint: str, amount: big }))),
    owed: optional(array(object({ quote: str, creator: big, creatorRef: big, teamSlot: big, traderRef: big, holder: big, teamBuy: big }))),

    next: optional(nullable(str)),
  }),
});
export type ClaimView = Infer<typeof CLAIM_VIEW>;

export const FIRSTS_ROW = object({ firstActivityAt: nullable(int), firstFloorTradeAt: nullable(int), txs: optional(nullable(int)), fresh: optional(nullable(bool)) });
export type Firsts = Infer<typeof FIRSTS_ROW>;
export const FIRSTS = object({ indexed, wallet: str, firstActivityAt: nullable(int), firstFloorTradeAt: nullable(int), txs: optional(nullable(int)), fresh: optional(nullable(bool)) });
export const FIRSTS_MANY = object({ indexed, wallets: record(FIRSTS_ROW) });

export const FRESH_SHARE = object({ launch: str, buyers: int, fresh: int, unknown: int, freshBps: nullable(int) });
export type FreshShare = Infer<typeof FRESH_SHARE>;
export const FRESH_BUYERS = object({ indexed, launch: str, buyers: int, fresh: int, unknown: int, freshBps: nullable(int), buyersN: int });

export const FRESH_LAUNCHER = object({
  indexed, wallet: str, launches: array(FRESH_SHARE), launchesOwned: int, avgFreshBps: nullable(int), mark: bool,
  buyersN: int, launchesN: int, minLaunches: int, markBps: int,
});
export type FreshLauncher = Infer<typeof FRESH_LAUNCHER>;
export type FreshBuyers = Infer<typeof FRESH_BUYERS>;

export const POSITIONS_MANY = object({ indexed, wallets: record(array(object({ launch: str, token: str, quote: str, tokens: big }))) });
export type PositionsMany = Infer<typeof POSITIONS_MANY>;

const PER_QUOTE = array(object({ quote: str, amount: big }));

export const PEOPLE_ROLE = object({ kind: oneOf("trader", "creator"), tier: int, via: nullable(str) });

export const PEOPLE = object({
  indexed,
  wallet: str,
  people: array(object({ wallet: str, chain: str, boundAt: optional(int), roles: array(PEOPLE_ROLE), earned: PER_QUOTE, teamMilestone: PER_QUOTE, unclaimed: PER_QUOTE })),
  pooled: PER_QUOTE,

  accountsAt: optional(nullable(int)),

  og: optional(nullable(object({ from: int, until: int, revoked: bool }))),

  next: optional(nullable(str)),
});
export type People = Infer<typeof PEOPLE>;

export const TIE_FIRST_BUY = object({ ts: int, quote: big, usd: nullable(decimal) });
export type TieFirstBuy = Infer<typeof TIE_FIRST_BUY>;

const TIE_FLOW = { buys: int, buyQuote: big, buyUsd: decimal, sells: int, sellQuote: big, sellUsd: decimal, usdMissing: int } as const;

const TIE_EARNED_TIER = object({ quote: big, usd: decimal });

export const TIE_EARNED = object({ tier1: TIE_EARNED_TIER, tier2: TIE_EARNED_TIER, tier3: TIE_EARNED_TIER, usdMissing: int });
export type TieEarned = Infer<typeof TIE_EARNED>;

export const REFERRAL_LAUNCH_ROW = object({
  launch: str,
  token: str,
  quote: str,
  createdTs: int,
  self: nullable(TIE_FIRST_BUY),
  creator: bool,
  teamSlot: bool,
  buyers: int,
  before: int,
  after: int,
  medianLeadS: nullable(int),
  medianLagS: nullable(int),
  earned: TIE_EARNED,
  teamMilestone: TIE_EARNED,
  referees: array(object({
    wallet: str,
    linked: array(object({ quote: str, tier: int })),
    credited: array(object({ kind: oneOf("trader", "creator"), tier: int })),
    teamSlot: bool,
    firstBuy: TIE_FIRST_BUY,
    offsetS: nullable(int),
    ...TIE_FLOW,
    followed: nullable(object(TIE_FLOW)),
  })),
});
export type ReferralLaunchRow = Infer<typeof REFERRAL_LAUNCH_ROW>;
export const REFERRAL_LAUNCHES = object({
  indexed,
  wallet: str,
  membership: oneOf("linkedNowOrEverCredited"),

  people: int,
  launches: array(REFERRAL_LAUNCH_ROW),

  next: nullable(str),
});
export type ReferralLaunches = Infer<typeof REFERRAL_LAUNCHES>;

export const LAUNCH_TIES = object({
  indexed,
  launch: str,
  quote: str,
  at: int,
  from: int,
  to: int,
  activeFrom: int,
  activeTo: int,
  holdingSource: oneOf("trades"),
  wallets: array(object({
    wallet: str,
    active: bool,
    firstFloorTradeAt: nullable(int),
    teamSlot: bool,
    firstBuy: nullable(TIE_FIRST_BUY),
    offsetS: nullable(int),
    inWindow: bool,
    ...TIE_FLOW,
    holding: array(object({ days: int, at: int, peak: nullable(big), held: nullable(big) })),
  })),
  base: object({ active: int, bought: int, ratePpm: nullable(int) }),
});
export type LaunchTies = Infer<typeof LAUNCH_TIES>;

export const COBUYS = object({
  indexed,
  wallet: str,
  windowS: int,
  minLaunches: int,
  launches: int,
  total: int,
  cobuys: array(object({ wallet: str, launches: int, firstTs: int, lastTs: int })),
});
export type Cobuys = Infer<typeof COBUYS>;

export const ROLES = object({
  indexed,
  wallet: str,
  roles: object({
    traderRefOf: array(object({ quote: str, trader: str, tier: int })),
    registered: array(object({ launch: str, roles: int })),
    refOwedIn: array(str),
    payoutOwedIn: array(str),
    creatorOf: array(str),
    creatorRefOf: array(object({ launch: str, tier: int })),
    teamSlotOf: array(object({ launch: str, place: int })),

    handleSlotOf: array(object({ launch: str, place: int, handle: str })),
    holdings: array(object({ launch: str, token: str, amount: big })),
  }),
  claimed: record(big),

  next: optional(nullable(str)),
});
export type Roles = Infer<typeof ROLES>;

export const HANDLE_PLACES = object({
  indexed,
  handle: str,
  places: array(object({ launch: str, place: int })),

  next: optional(nullable(str)),
});
export type HandlePlaces = Infer<typeof HANDLE_PLACES>;

export const TRADER_BOARD = object({
  indexed,
  window: oneOf(...TRADER_WINDOWS),
  traders: array(object({ trader: str, volumeUsd: decimal, trades: int, launches: int, volumeByQuote: record(big), tradesByQuote: record(int) })),
});
export type TraderBoard = Infer<typeof TRADER_BOARD>;

export const LAUNCHER_BOARD = object({
  indexed,
  launchers: array(object({ creator: str, launches: int, graduated: int, volumeUsd: decimal, liquidityUsd: decimal, bestLaunch: nullable(str), byQuote: record(object({ volume: big, liquidity: big, launches: int })) })),
});
export type LauncherBoard = Infer<typeof LAUNCHER_BOARD>;

export function maxLossPct(b: { maxLossPpm?: number | null; backedPpm?: number | null; graduated?: boolean }): number | null {
  if (b.maxLossPpm != null) return b.maxLossPpm / 10_000;
  if (b.maxLossPpm === undefined && b.graduated === true && b.backedPpm != null) return Math.max(0, 1_000_000 - b.backedPpm) / 10_000;
  return null;
}
