

export const INDEXER_ROUTES = {
  head: { pattern: "/floor-amm/head", keys: [] },
  latestBlock: { pattern: "/floor-amm/latest-block", keys: [] },
  stream: { pattern: "/floor-amm/stream", keys: ["launch", "state", "lastEventId", "seat", "compress", "refs"] },
  quotes: { pattern: "/floor-amm/quotes", keys: [] },
  summary: { pattern: "/floor-amm/summary", keys: [] },
  floorRouted: { pattern: "/floor-amm/floor-routed", keys: ["limit", "cursor"] },
  events: { pattern: "/floor-amm/events", keys: ["fromBlock", "toBlock"] },
  launches: { pattern: "/floor-amm/launches", keys: ["sort", "order", "q", "ids", "quote", "creator", "rankable", "graduated", "preset", "limit", "cursor", "offset"] },
  launchLists: { pattern: "/floor-amm/launch-lists", keys: ["quotes", "cursors", "sort", "order", "creator", "rankable", "graduated", "preset", "limit"] },
  search: { pattern: "/floor-amm/search", keys: ["q", "limit", "cursor", "rankable", "graduated", "quote", "preset"] },
  launch: { pattern: "/floor-amm/launches/<launch>", keys: [] },
  launchState: { pattern: "/floor-amm/launches/<launch>/state", keys: [] },
  milestones: { pattern: "/floor-amm/launches/<launch>/milestones", keys: [] },
  holders: { pattern: "/floor-amm/launches/<launch>/holders", keys: ["limit"] },
  trades: { pattern: "/floor-amm/launches/<launch>/trades", keys: ["limit", "before", "traders"] },
  launchClaims: { pattern: "/floor-amm/launches/<launch>/claims", keys: ["limit", "before", "claimer"] },
  devBuys: { pattern: "/floor-amm/launches/<launch>/dev-buys", keys: ["limit", "before"] },
  memberSold: { pattern: "/floor-amm/launches/<launch>/member-sold", keys: ["limit", "before"] },
  launchAccount: { pattern: "/floor-amm/launches/<launch>/account", keys: [] },
  traders: { pattern: "/floor-amm/launches/<launch>/traders", keys: ["window", "limit"] },
  quoteChain: { pattern: "/floor-amm/launches/<launch>/chain", keys: [] },
  devTrades: { pattern: "/floor-amm/launches/<launch>/dev", keys: ["limit"] },
  burns: { pattern: "/floor-amm/launches/<launch>/burns", keys: ["limit", "before", "wallet"] },
  deals: { pattern: "/floor-amm/launches/<launch>/deals", keys: [] },
  agencyDeals: { pattern: "/floor-amm/launches/<launch>/agency-deals", keys: [] },
  agencyDeal: { pattern: "/floor-amm/agency-deals/<deal>", keys: [] },
  agencyInbox: { pattern: "/floor-amm/agencies/<wallet>/deals", keys: [] },
  kolAgencyDeals: { pattern: "/floor-amm/kols/<wallet>/agency-deals", keys: [] },
  launchLocks: { pattern: "/floor-amm/launches/<launch>/locks", keys: [] },
  marks: { pattern: "/floor-amm/launches/<launch>/marks", keys: ["limit", "before"] },
  price: { pattern: "/floor-amm/launches/<launch>/price", keys: [] },
  raiseSeries: { pattern: "/floor-amm/launches/<launch>/raise-series", keys: ["step", "from", "to"] },
  floorSteps: { pattern: "/floor-amm/launches/<launch>/floor-steps", keys: ["from", "to", "points"] },
  launchTraded: { pattern: "/floor-amm/launches/<launch>/traded", keys: ["wallets"] },
  launchTies: { pattern: "/floor-amm/launches/<launch>/ties", keys: ["wallets", "at", "from", "to"] },
  highs: { pattern: "/floor-amm/launches/<launch>/highs", keys: ["atLeast", "limit"] },
  mcap: { pattern: "/floor-amm/launches/<launch>/mcap", keys: ["interval", "from", "to", "limit", "before"] },
  held: { pattern: "/floor-amm/launches/<launch>/held", keys: ["wallets", "at", "interval", "from", "to", "limit", "before"] },
  candleBundle: { pattern: "/floor-amm/launches/<launch>/candle-bundle", keys: ["intervals", "limit"] },
  candles: { pattern: "/floor-amm/candles", keys: ["launch", "interval", "from", "to", "before", "limit"] },
  candlesMany: { pattern: "/floor-amm/candles/many", keys: ["ids", "interval", "before", "limit"] },
  walletTrades: { pattern: "/floor-amm/wallets/<wallet>/trades", keys: ["limit", "before", "launch"] },
  tonActivity: { pattern: "/floor-amm/wallets/<wallet>/ton-activity", keys: ["limit", "before"] },
  tonOutcome: { pattern: "/floor-amm/wallets/<wallet>/ton-outcome", keys: ["queryId"] },
  positions: { pattern: "/floor-amm/wallets/<wallet>/positions", keys: ["limit", "cursor"] },
  positionTotals: { pattern: "/floor-amm/wallets/<wallet>/position-totals", keys: ["launch", "limit", "cursor"] },
  inbox: { pattern: "/floor-amm/wallets/<wallet>/inbox", keys: ["limit", "before"] },
  walletLocks: { pattern: "/floor-amm/wallets/<wallet>/locks", keys: ["limit", "cursor"] },
  claimHistory: { pattern: "/floor-amm/wallets/<wallet>/claims", keys: ["limit", "cursor"] },
  firsts: { pattern: "/floor-amm/wallets/<wallet>/firsts", keys: [] },
  walletStats: { pattern: "/floor-amm/wallets/<wallet>/stats", keys: [] },
  freshLauncher: { pattern: "/floor-amm/wallets/<wallet>/fresh-launcher", keys: [] },
  freshBuyers: { pattern: "/floor-amm/launches/<launch>/fresh-buyers", keys: [] },
  cobuys: { pattern: "/floor-amm/wallets/<wallet>/cobuys", keys: ["limit"] },
  firstsMany: { pattern: "/floor-amm/wallets/firsts", keys: ["wallets", "fields"] },
  positionsMany: { pattern: "/floor-amm/wallets/positions", keys: ["wallets"] },
  claimView: { pattern: "/floor-amm/claims/<wallet>", keys: ["limit", "cursor"] },
  people: { pattern: "/floor-amm/referrals/<wallet>/people", keys: ["limit", "cursor", "person"] },
  referralLaunches: { pattern: "/floor-amm/referrals/<wallet>/launches", keys: ["launch", "limit", "cursor"] },
  roles: { pattern: "/floor-amm/roles/<wallet>", keys: ["limit", "cursor"] },
  handlePlaces: { pattern: "/floor-amm/handles/<handle>/places", keys: ["limit", "cursor"] },
  traderBoard: { pattern: "/floor-amm/leaderboards/traders", keys: ["window", "limit"] },
  launcherBoard: { pattern: "/floor-amm/leaderboards/launchers", keys: ["limit"] },
}                                                ;

export const LAUNCH_SORTS = ["created", "newest", "volume1h", "volume24h", "volume7d", "volume", "marketCap", "liquidity", "backed", "trades24h", "holders", "change1h", "change24h", "lastTrade", "nearFloor", "trending", "holdersChange24h", "standingVolume", "standingMarketCap", "standingBacked", "maxloss"]         ;

export const IDS_MAX = 100;

export const LAUNCHES_PAGE_MAX = 1_000;

export const LAUNCHES_PAGE_DEFAULT = 100;

export const LAUNCH_LISTS_QUOTES_MAX = 16;
export const LAUNCH_LISTS_ROWS_MAX = 1_000;

export const LAUNCH_LISTS_FIRST = "-";

export const CANDLES_MANY_IDS_MAX = 40;
export const CANDLES_MANY_LIMIT_DEFAULT = 1_000;
export const CANDLES_MANY_ROWS_MAX = 40_000;

export const LAUNCH_CURSOR_MAX = 512;

export const WALLET_PAGE_DEFAULT = 100;
export const WALLET_PAGE_MAX = 500;

export const WALLET_CURSOR_MAX = 256;
export const INBOX_PAGE_DEFAULT = 100;
export const INBOX_PAGE_MAX = 500;

export const PRESET_FILTER_MAX = 16;

export const FIRSTS_MAX = 100;

export const POSITIONS_WALLETS_MAX = 100;

export const TRADED_WALLETS_MAX = 100;

export const POSITION_TOTALS_PAGE_MAX = 100;

export const HELD_WALLETS_MAX = 100;
export const HELD_AT_MAX = 200;

export const STREAM_STATE_MAX = 16;

export const PEOPLE_PERSON_MAX = 8;

export const TIES_WALLETS_MAX = 100;

export const REFERRAL_LAUNCHES_PAGE_MAX = 100;

export const TIES_WINDOW_S = 7 * 86_400;

export const TIES_ACTIVE_S = 30 * 86_400;

export const TIES_HOLD_DAYS = [7, 30]         ;

export const COBUY_WINDOW_S = 600;
export const COBUY_MIN_LAUNCHES = 3;

export const COBUYS_PAGE_DEFAULT = 100;
export const COBUYS_PAGE_MAX = 500;

export function query(q                            )         {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) {
    if (v === undefined || v === null) continue;
    p.set(k, Array.isArray(v) ? v.join(",") : String(v));
  }
  const s = p.toString();
  return s === "" ? "" : `?${s}`;
}

const need = (s        )         => {
  if (s === "") throw new RangeError("an empty id or wallet");
  return s;
};
const seg = (s        )         => encodeURIComponent(need(s));

const presets = (p                               )                                => (p === undefined || p.length === 0 ? undefined : p.map(String));

const launchPath = (id        , tail = "")         => `/floor-amm/launches/${seg(id)}${tail}`;
const walletPath = (w        , tail        )         => `/floor-amm/wallets/${seg(w)}${tail}`;

                                       

                                                            

export const indexerPath = {
  head: ()         => "/floor-amm/head",
  latestBlock: ()         => "/floor-amm/latest-block",
  stream: (q              = {})         => {
    if ((q.state?.length ?? 0) > STREAM_STATE_MAX) throw new RangeError(`at most ${STREAM_STATE_MAX} state ids`);
    return `/floor-amm/stream${query({ launch: q.launch?.length ? q.launch : undefined, state: q.state?.length ? q.state : undefined, lastEventId: q.lastEventId, seat: q.seat, compress: q.compress === true ? 1 : undefined, refs: q.refs === true ? 1 : undefined })}`;
  },
  quotes: ()         => "/floor-amm/quotes",
  summary: ()         => "/floor-amm/summary",
  floorRouted: (q                                      = {})         => `/floor-amm/floor-routed${query({ limit: q.limit, cursor: q.cursor })}`,
  events: (fromBlock        , toBlock        )         => `/floor-amm/events${query({ fromBlock, toBlock })}`,

  launches: (q                = {})         => {
    if (q.ids !== undefined && q.ids.length > IDS_MAX) throw new RangeError(`at most ${IDS_MAX} ids`);
    const sort = q.sort ?? (q.ids === undefined ? "created" : undefined);
    if (q.preset !== undefined && q.preset.length > PRESET_FILTER_MAX) throw new RangeError(`at most ${PRESET_FILTER_MAX} presets`);
    return `/floor-amm/launches${query({ sort, order: q.order, q: q.q, ids: q.ids, quote: q.quote, creator: q.creator, rankable: q.rankable, graduated: q.graduated, preset: presets(q.preset), limit: q.limit, cursor: q.cursor, offset: q.offset })}`;
  },
  search: (q                   )         => {
    if (q.q.trim() === "") throw new RangeError("an empty search");
    if (q.preset !== undefined && q.preset.length > PRESET_FILTER_MAX) throw new RangeError(`at most ${PRESET_FILTER_MAX} presets`);
    return `/floor-amm/search${query({ q: q.q, limit: q.limit, cursor: q.cursor, rankable: q.rankable, graduated: q.graduated, quote: q.quote, preset: presets(q.preset) })}`;
  },
  launchLists: (q                  )         => {
    if (q.quotes.length < 1 || q.quotes.length > LAUNCH_LISTS_QUOTES_MAX) throw new RangeError(`1..${LAUNCH_LISTS_QUOTES_MAX} quotes`);
    if (q.cursors !== undefined && q.cursors.length !== q.quotes.length) throw new RangeError("one cursor per quote");
    if (q.preset !== undefined && q.preset.length > PRESET_FILTER_MAX) throw new RangeError(`at most ${PRESET_FILTER_MAX} presets`);
    const cursors = q.cursors?.some((c) => c !== null && c !== "") ? q.cursors.map((c) => (c === null || c === "" ? LAUNCH_LISTS_FIRST : c)) : undefined;
    return `/floor-amm/launch-lists${query({ quotes: q.quotes, cursors, sort: q.sort, order: q.order, creator: q.creator, rankable: q.rankable, graduated: q.graduated, preset: presets(q.preset), limit: q.limit })}`;
  },
  launch: (id        )         => launchPath(id),
  launchState: (id        )         => launchPath(id, "/state"),
  milestones: (id        )         => launchPath(id, "/milestones"),
  holders: (id        , q                     = {})         => launchPath(id, `/holders${query({ limit: q.limit })}`),
  trades: (id        , q              = {})         => launchPath(id, `/trades${query({ limit: q.limit, before: q.before, traders: q.traders?.length ? q.traders : undefined })}`),
  launchClaims: (id        , q                              = {})         => launchPath(id, `/claims${query({ limit: q.limit, before: q.before, claimer: q.claimer })}`),
  devBuys: (id        , q       = {})         => launchPath(id, `/dev-buys${query({ limit: q.limit, before: q.before })}`),
  memberSold: (id        , q       = {})         => launchPath(id, `/member-sold${query({ limit: q.limit, before: q.before })}`),
  launchAccount: (id        )         => launchPath(id, "/account"),
  traders: (id        , q                                                           = {})         => launchPath(id, `/traders${query({ window: q.window, limit: q.limit })}`),
  quoteChain: (id        )         => launchPath(id, "/chain"),
  devTrades: (id        , q                     = {})         => launchPath(id, `/dev${query({ limit: q.limit })}`),

  burns: (id        , q                             = {})         => launchPath(id, `/burns${query({ limit: q.limit, before: q.before, wallet: q.wallet })}`),
  deals: (id        )         => launchPath(id, "/deals"),
  agencyDeals: (id        )         => launchPath(id, "/agency-deals"),
  agencyDeal: (deal        )         => `/floor-amm/agency-deals/${seg(deal)}`,
  agencyInbox: (agency        )         => `/floor-amm/agencies/${seg(agency)}/deals`,
  kolAgencyDeals: (kol        )         => `/floor-amm/kols/${seg(kol)}/agency-deals`,
  launchLocks: (id        )         => launchPath(id, "/locks"),
  marks: (id        , q       = {})         => launchPath(id, `/marks${query({ limit: q.limit, before: q.before })}`),
  price: (id        )         => launchPath(id, "/price"),
  raiseSeries: (id        , q                  )         => launchPath(id, `/raise-series${query({ step: q.step, from: q.from, to: q.to })}`),
  floorSteps: (id        , q                  = {})         => launchPath(id, `/floor-steps${query({ from: q.from, to: q.to, points: q.points })}`),

  launchTraded: (id        , wallets                   )         => {
    if (wallets.length === 0 || wallets.length > TRADED_WALLETS_MAX) throw new RangeError(`1..${TRADED_WALLETS_MAX} wallets`);
    return launchPath(id, `/traded${query({ wallets })}`);
  },

  launchTies: (id        , q                 )         => {
    if (q.wallets.length === 0 || q.wallets.length > TIES_WALLETS_MAX) throw new RangeError(`1..${TIES_WALLETS_MAX} wallets`);
    if (q.from !== undefined && q.to !== undefined && q.from > q.to) throw new RangeError("from > to");
    return launchPath(id, `/ties${query({ wallets: q.wallets, at: q.at, from: q.from, to: q.to })}`);
  },

  highs: (id        , q                                                = {})         => launchPath(id, `/highs${query({ atLeast: q.atLeast === undefined ? undefined : String(q.atLeast), limit: q.limit })}`),

  candleBundle: (id        , q                                                    = {})         => launchPath(id, `/candle-bundle${query({ intervals: q.intervals?.length ? q.intervals : undefined, limit: q.limit })}`),
  mcap: (id        , q            = {})         => launchPath(id, `/mcap${query({ interval: q.interval, from: q.from, to: q.to, limit: q.limit, before: q.before })}`),
  held: (id        , q           )         => {
    if (q.wallets.length === 0 || q.wallets.length > HELD_WALLETS_MAX) throw new RangeError(`1..${HELD_WALLETS_MAX} wallets`);
    if (q.at !== undefined) {
      if (q.at.length === 0 || q.at.length > HELD_AT_MAX) throw new RangeError(`1..${HELD_AT_MAX} times`);
    }
    return launchPath(id, `/held${query({ wallets: q.wallets.join(","), at: q.at?.join(","), interval: q.interval, from: q.from, to: q.to, limit: q.limit, before: q.before })}`);
  },
  candles: (q              )         => {
    if (q.before !== undefined && (q.from !== undefined || q.to !== undefined)) throw new RangeError("before cannot be given with from / to");
    if (q.limit !== undefined && q.before === undefined) throw new RangeError("limit is read only with before");
    return `/floor-amm/candles${query({ launch: need(q.launch), interval: q.interval, from: q.from, to: q.to, before: q.before, limit: q.limit })}`;
  },
  candlesMany: (q                  )         => {
    if (q.ids.length < 1 || q.ids.length > CANDLES_MANY_IDS_MAX) throw new RangeError(`1..${CANDLES_MANY_IDS_MAX} ids`);
    return `/floor-amm/candles/many${query({ ids: q.ids, interval: q.interval, before: q.before, limit: q.limit })}`;
  },
  walletTrades: (w        , q                    = {})         => walletPath(w, `/trades${query({ limit: q.limit, before: q.before, launch: q.launch })}`),

  tonActivity: (w        , q       = {})         => walletPath(w, `/ton-activity${query({ limit: q.limit, before: q.before })}`),
  tonOutcome: (w        , queryId                 )         => walletPath(w, `/ton-outcome${query({ queryId: String(queryId) })}`),

  positions: (w        , q             = {})         => walletPath(w, `/positions${query({ limit: q.limit, cursor: q.cursor })}`),
  positionTotals: (w        , q                      = {})         => walletPath(w, `/position-totals${query({ launch: q.launch, limit: q.limit, cursor: q.cursor })}`),

  inbox: (w        , q                                      = {})         => walletPath(w, `/inbox${query({ limit: q.limit, before: q.before })}`),
  walletLocks: (w        , q             = {})         => walletPath(w, `/locks${query({ limit: q.limit, cursor: q.cursor })}`),

  claimHistory: (w        , q             = {})         => walletPath(w, `/claims${query({ limit: q.limit, cursor: q.cursor })}`),
  firsts: (w        )         => walletPath(w, "/firsts"),
  walletStats: (w        )         => walletPath(w, "/stats"),
  freshLauncher: (w        )         => walletPath(w, "/fresh-launcher"),
  freshBuyers: (id        )         => launchPath(id, "/fresh-buyers"),

  cobuys: (w        , q                     = {})         => walletPath(w, `/cobuys${query({ limit: q.limit })}`),

  firstsMany: (wallets                   , q                            = {})         => {
    if (wallets.length === 0 || wallets.length > FIRSTS_MAX) throw new RangeError(`1..${FIRSTS_MAX} wallets`);
    return `/floor-amm/wallets/firsts${query({ wallets, fields: q.fields })}`;
  },

  positionsMany: (wallets                   )         => {
    if (wallets.length === 0 || wallets.length > POSITIONS_WALLETS_MAX) throw new RangeError(`1..${POSITIONS_WALLETS_MAX} wallets`);
    return `/floor-amm/wallets/positions${query({ wallets })}`;
  },
  claimView: (w        , q             = {})         => `/floor-amm/claims/${seg(w)}${query({ limit: q.limit, cursor: q.cursor })}`,

  people: (w        , q              = {})         => {
    if (q.person !== undefined) {

      const canon = q.person.map((w) => (/^0x[0-9a-fA-F]{40}$/.test(w) ? w.toLowerCase() : w));
      if (q.person.length < 1 || q.person.length > PEOPLE_PERSON_MAX || new Set(canon).size !== canon.length) throw new RangeError(`1..${PEOPLE_PERSON_MAX} distinct person wallets`);
      if (q.limit !== undefined || q.cursor !== undefined) throw new RangeError("person cannot be given with limit / cursor");
    }
    return `/floor-amm/referrals/${seg(w)}/people${query({ limit: q.limit, cursor: q.cursor, person: q.person })}`;
  },

  referralLaunches: (w        , q                        = {})         => `/floor-amm/referrals/${seg(w)}/launches${query({ launch: q.launch, limit: q.limit, cursor: q.cursor })}`,

  roles: (w        , q             = {})         => `/floor-amm/roles/${seg(w)}${query({ limit: q.limit, cursor: q.cursor })}`,
  handlePlaces: (handle        , q             = {})         => `/floor-amm/handles/${seg(handle)}/places${query({ limit: q.limit, cursor: q.cursor })}`,
  traderBoard: (q                                                           = {})         => `/floor-amm/leaderboards/traders${query({ window: q.window, limit: q.limit })}`,
  launcherBoard: (q                     = {})         => `/floor-amm/leaderboards/launchers${query({ limit: q.limit })}`,
}                                                                       ;
