# Changelog

All notable changes to `@floorlaunchpad/sdk`. The version follows semver; while the major number is 0, a minor bump may rename or remove an export and a patch bump never does.

## 0.8.3

0.8.3 follows 0.8.2 and runs against the same programs. It changes what a reported market cap means: the price × the
circulating supply, no longer × the live supply. Nothing in the programs moves.

Breaking (market cap = price × the CIRCULATING supply; was × the live supply N): `marketCapV2(b, circulating)`,
`feesAtMarketCapV2(b, marketCap, circulating)` and `launchDisplayV2(b, circulating | null)` keep their signatures but the
supply argument is now the circulating supply (`circulatingOf().sCirc` on EVM); a caller still passing N gets the old figure.
`LaunchDisplayV2.marketCap` is nullable (null where the circulating supply was not read). `MCAP_POINT.supply` is RENAMED
`circulating`. Every served market cap (`marketCap`, `athMarketCap*`, `floorMarketCap*`, partner `marketCapQuote`, the
`highs` route's `marketCap` and its `atLeast`, wallet stats' entry / peak / current) is × the circulating supply then.
Added: `feesAtDesignCap(b, designCap)` (a preset level, a price × the 1B minted); `HIGH.circulating`; on `CANDLE`
(optional) `circulating`, `marketCapHigh`, `marketCapLow`. Unchanged: the deal escrow's `marketCapV2Escrow` (√p² × N) and
the preset rows' design levels, which are prices written as price × 1B tokens.

Breaking (the launch rows): `LISTED_LAUNCH` / `LAUNCH_SEARCH` read `athPriceX64` (renamed from `athPrice`, the Q64.64 suffix
the other prices carry); `athPrice` is no longer served or decoded. Added (optional): `athMarketCap`, `athMarketCapUsd`,
`floorPriceUsd`, `floorMarketCap`, `floorMarketCapUsd` on the rows; `athPriceNative`, `athMarketCapQuote`, `athMarketCapUsd`,
`floorPriceUsd`, `floorMarketCapQuote`, `floorMarketCapUsd` on `DEX_SUMMARY`. The floor market cap is the floor × the
circulating supply: never above the market cap, and it falls when holders sell into the program or burn.

Added (optional, wallet stats): `WALLET_STATS.trader` `avgFirstSellS`, `firstSell`, `entryMcap`, `exitMultiple`;
`WALLET_STATS.creator` `peakMcap.avgUsd`, `currentMcap`, `uniqueHolders`, `snipers`, `teamSold24h`, `retention`,
`teamShareParts`. `FIRSTS` / `FIRSTS_ROW` `txs` and `fresh` (fewer than 3 transactions OR a first transaction under 180 days
old). New routes `freshBuyers` (`launches/<id>/fresh-buyers`, `FRESH_BUYERS`, `readFreshBuyers`) and `freshLauncher`
(`wallets/<w>/fresh-launcher`, `FRESH_LAUNCHER`, `readFreshLauncher`).

Publish only after the indexer serving the site runs this build: an older one serves the market cap × N and none of the
new fields, which this SDK reads as absent.

## 0.8.2

0.8.2 carries the Agency Deal; a trade names the trading app that sent it; `RefSlices` names the wallet whose trader referrers
a trade paid; the dev burn on EVM in one call, with the wallet part; and the price of a TON `bind_handle`. The trade naming
changes nothing in the program. The Agency Deal needs the program build that carries it, and `burnV2` the FloorAmm upgrade that
adds it (a timelocked upgrade of every EVM chain); until it runs, the call reverts and `burnTeamV2` stays. `RefSlices.refWallet`
needs the upgrade it ships with, on Solana and every EVM chain; until it runs, and for every event emitted before it,
`RefSlices` has its earlier shape, which this SDK still decodes (`refWallet` null). Everything in 0.8.1 holds.

One-sided Office merge (needs the same timelocked upgrade as the Office hop). Added: `findOfficeIdWithPrefix` (an `office_id` whose Office address starts with a prefix, default `CLAN`; injectable id source,
`maxTries` bound, `seededOfficeIdSource` for tests; `office_open` takes any non-zero id, so the program is unchanged) and
`OFFICE_VANITY_PREFIX`; `officeProposeMergeIntoCall`, `officeMergeAbsentBCall`, `officeMergeAbsentACall` (EVM calldata) and
`officeProposeMergeIntoInstruction`, `officeMergeAbsentBInstruction`, `officeMergeAbsentAInstruction` (Solana; A absent takes a
`bPositions` group list and no value blocks); `OfficeAccount.mergeInto` / `mergeLeft` and `MERGE_KEPT_ALONE` / `MERGE_KEPT_NEW`
(merge roles 3 and 4). `decodeOffice` reads the two fields from bytes that are zero in every account written before. The recorded
IDL / ABI prints are re-recorded after the chain lanes merge. A merge's absent Office on Solana now refuses `OfficeNotMember` where it
refused `BadAccount`.

Added:

- The Agency Deal (one agency, up to 10 KOLs, each with its own share): `math/v2/escrowAgency` (the money order, the roster and
  state checks), `v2/agencySolana` and `v2/agencyEvm` (account and view decoders, event decoders, builders on both chains),
  `v2/agency` (`agencyDealStatus`, `agencyDealPreview`, the offer's per-KOL split).

- `via` and `viaSigner` on every indexer trade body (`TRADE`, `PAGED_TRADE`, the stream's trade frame). `via` is the trading
  app that sent the trade, read from the transaction (`"gmgn"`, `"fomo"`, `"terminal"`, `"okx"`), or null for a direct
  trade. `viaSigner` is the person who put the app trade's input in (the tokens a sell sold, the money a buy paid), named
  only where the transaction proves it, else null; it is spelled as the body's own addresses are (EVM: checksummed). Both
  chains. Both are optional, so this SDK still reads an indexer that serves neither.
- `viaRoute` on the same bodies: the app whose router carried the trade where it is another app's (`"gmgn"` for a fomo
  trade sent through GMGN's router, which is then `via: "fomo"`), else null. Optional, as `via` is.
- An app trade reads as a direct trade does, on every indexer route: its `trader` is `viaSigner` where one is proven (else
  the app's router or adapter stays), and its `recipient` is who got the trade's output where the program wrote the app's
  router there and the transaction shows the one wallet it passed all of it to (else what the program wrote). Trade lists,
  wallet pages, boards and partner `maker`s count that trader.
- `burnCall({ floorAmm, launchId, place?, teamAmount?, walletAmount?, permit? })` (`@floorlaunchpad/sdk/v2/tx`, `evm`
  namespace): FloorAmm `burnV2(launchId, place, teamAmount, walletAmount, permitDeadline, v, r, s)`, Solana `burn_tokens`'
  twin. `teamAmount` burns the place's team part (its Team Buy part first, then its Team Share bought) and must be a whole
  math unit (a multiple of 10^12 chain units, as before). `walletAmount` burns the sender's own tokens and may be any
  amount: it has no whole-unit rule. `place` is sent 0 when there is no team part. One `TokensBurnedV2` per call (`role` 0 for
  a holder with no place, `fromWallet` the wallet part). Named without `V2`.
- `burnPermitTypedData(...)` (`@floorlaunchpad/sdk/v2/press`): the EIP-2612 permit of exactly `walletAmount` to FloorAmm that
  `burnCall`'s `permit` carries, so a first burn needs no approve transaction. Without `permit`, the sender's allowance to
  FloorAmm must already cover the wallet part.
- TON (`@floorlaunchpad/sdk/ton`): `fanEach`, `factoryGas`, `bindHandleMinValue(n)` (`n x fanEach + factoryGas`, n from 1 to
  250, else `RangeError`) and `defaultBindHandleValue(n)` (the same with a x11/10 margin, as `push_child_code`). The factory
  keeps any surplus of a `bind_handle`, so the margin stays small.
- `FLOOR_ROUTER_ERRORS` (`@floorlaunchpad/sdk/errors`): every FloorRouter error signature, the interface's and the
  implementation's own, held to the router's compiled ABI.
- `@floorlaunchpad/sdk-evm` re-exports `v2Devbuy` (`ownProofOf`, `routedPerson`, `devBuyFromTrade`, `memberSoldFromTrade`),
  the readers of a routed EVM trade. Only `@floorlaunchpad/sdk-solana` re-exported it before; both chain packages do now.
- `refWallet`, the last field of `RefSlices` on both chains: the wallet whose trader referrers the trade's `traderParts` paid
  (EVM: the trade's beneficiary when it has a trader referrer, else the transaction's origin; Solana: the `trader` of the
  `TraderRef` the program accepted); the zero address (Solana: the default key) when every `traderParts` word is 0. Credit
  a trade's trader referrals to it; no transaction read is needed. Typed `string | null` (`RefSlicesEvent`,
  `SolRefSlicesFields`, `EvmRefSlicesFields`): null on the earlier event.
- `launchPrices(book)` (`LaunchPrices`, `@floorlaunchpad/sdk/math/v2/display`): a launch's opening price, price and floor,
  exact on both chains for a quote of any decimals, from the math `Book` or EVM's `decodeLaunchBook`. `LaunchDisplayV2.prices`
  carries it. Read it instead of the `p0X64` / `priceX64` / `floorX64` of EVM's `launchState`, `LaunchCreated` and
  `Graduated`: those are whole steps, so a Moonshot token in WBTC reads 3 where its price is 3.84. Trades always used the
  exact price.
- EVM contracts publish a launch's exact prices themselves: the new view `launchPricesE36(uint256 launchId)` returns
  `(p0E36, priceE36, floorE36)`, the opening price, the price and the floor, for a quote of any decimals. Quote coins per token =
  value / 10^(36 + the quote's decimals). `launchPricesE36Call(id)` and `decodeLaunchPricesE36(data)`
  (`@floorlaunchpad/sdk/v2/evm`). It needs the same timelocked upgrade as `burnV2`; until a chain has run it the call reverts
  there, and `launchPricesE36(decodeLaunchBook(...))` gives the same three values on every build. `sqrtPriceE36(sqrt)` gives the
  same unit for a `Trade`'s `sqrtAfter` and `sqrtF`. `launchState`, `launchBook` and every event are unchanged by it.
- `exactPriceX64(sqrt)` (same module): a square-root price as a Q64.64 price with no upper limit.
  `priceX64` stays as the program computes it, limited to 128 bits.
- BTC and ETH quotes in the quote lists (`CHAIN_ROWS`, `quotesOf`, `findQuote`, `quoteDecimals`), with the new row kind
  `"crypto"`: cbBTC, WBTC and WETH on Solana (WBTC and WETH are Wormhole's), WBTC on Ethereum and Arbitrum, cbBTC on Base, BTCB
  on BNB Chain, UBTC on HyperEVM, cirBTC on Arc. BTCB has 18 decimals, the others 8: read `decimals` from the row. A quote here
  is not yet a listed one: governance lists each in its chain's registry after this release, so read the registry
  (`readQuotes`) before a create.

Changed:

- `buildBindHandle`'s `value` is optional and defaults to `defaultBindHandleValue(launches.length)`.
- `burnTeamV2` and `TokensBurnedV2` are unchanged in ABI and topic; on chain they move to FloorAmm's last module with the
  upgrade (the decoders read the same topic).
- EVM `RefSlices` has a new topic: `RefSlices(uint256,address,uint256[3],uint256[3],uint8,address)`, `0x2a60e61c…b109`
  (`v2EventTopic("RefSlices")`, `decodeLogV2`). The earlier event, `RefSlices(uint256,address,uint256[3],uint256[3],uint8)`
  (`0x70230bb5…02f2`, `FLOOR_LEGACY_EVENT_TOPICS.RefSlices`), still decodes by its own topic: `decodeFloorLog` gives
  `RefSlices` with `refWallet: null` and `legacy: true`, and `decodeEvmLog` names it `RefSlices` too (never `RefSlicesV1`).
  A log filter for `RefSlices` takes both topics until every log it reads comes after the upgrade.
- Solana `RefSlices` grows from 113 to 145 body bytes. `decodeEventDataV2` reads a body of exactly 113 bytes as the earlier
  event (`legacy: true`, `refWallet: null`) and still throws on any other length; `encodeEventDataV2` writes it when
  `refWallet` is null or absent. `APPENDED_FIELDS` (`@floorlaunchpad/sdk/v2/events`) lists each field a shorter body lacks.

Fixed:

- `evm/chains.ts` type-checks under `tsc --strict` (TypeScript 5.8): `floorRouterAddressV2`'s slot is a plain `Uint8Array`
  and the router book casts through `unknown`. No change at run time.
- `decodeEvmProgramError` names every FloorRouter revert (`FLOOR_ROUTER_ERRORS`, `@floorlaunchpad/sdk/errors`). `BadPath`,
  `ApproveFailed`, `TransferFailed`, `RefundFailed` and `NoRouterCode` decoded to null before. `FLOOR_ROUTER_ABI` carries the
  implementation's own four errors as well (`NoRouterCode`, `ApproveFailed`, `TransferFailed`, `RefundFailed`).
- `encodeRouterSwap` refuses a buy `amountIn` other than 0 with a `BadValue` message, the contract's own error for it
  (it said `BadPath`); a buy `tokenIn` other than the sell's `tokenOut` stays `BadPath`.
- `nextBuyPriceX64`, `bestBidPriceX64V2`, the burn preview's floor and the dev buy's price no longer stop at 128 bits, which
  understated them for a very cheap quote with 18 or more decimals.
- The indexer's `/v2/dex/summary` gives the price of a launch quoted in another FLOOR token at that token's decimals, and
  answers `not_indexed` while a quote's decimals are unread. It read them as 0.

Changed:

- `memberSoldFromTrade` never takes the quote's `recipient` as the seller: anyone can sell their own tokens with the proceeds
  sent to a Team member. The `trader` (the program's caller, whose tokens the program takes) counts first. A new optional
  fifth argument, `sold(wallet)` (`memberSoldFromTrade(t, seats, same?, own?, sold?)`), is the caller's proof of whose own
  tokens the sell sold: where the `trader` holds no place, the Team members it names count, the lowest place first, so a
  member's sell through a router or an aggregator is still seen. Without it, only the `trader` counts; a `sold` that is not
  a function is ignored. The indexer's `launches/<id>/member-sold` uses the proof.
- The FloorRouter build that trades for its caller (`forCaller: true` in `FLOOR_ROUTER_ADDRESSES`) is deployed on every
  EVM chain. Route new trades through it: its `Trade` names the caller as the `trader` on buys and sells. The earlier build
  names itself as the `trader`; it stays booked for trades already made. The docs no longer say to check for code at the
  newer build's address first.
- Docs: `docs/router.md` is the one page on FloorRouter: which build to call and how to get its address
  (`FLOOR_ROUTER_SLOTS_FOR` for the newer build), what `Trade.trader`, `Trade.recipient`, `Bought.to` and `Sold.to` name for
  each call shape (a contract caller and a smart account too), how to read the person behind a routed `Trade` (`ownProofOf`,
  `routedPerson`), the router's reverts, the `sellWithPermit` permit, the Squid hooks, referrals and the indexer's `via` /
  `viaSigner` / `viaRoute`. The README, `docs/aggregator.md`,
  `docs/frontend.md`, `docs/bot.md` and `docs/wallet.md` point to it. `docs/aggregator.md` no longer says a multi-hop route's
  pass-through hops (every hop but a buy's last and a sell's first) are under the router's name in the raw logs: through the
  newer build their raw `Trade.trader` is the router's caller, and only `Trade.recipient` is the router (through the earlier
  build both are the router). `routedPerson` and the indexer still count a pass-through hop as the FloorRouter's.
  Its quote example passes `chainId`, which every EVM route needs. `memberSoldFromTrade` takes the proof as its fourth argument
  (the 0.8.1 entry said fifth). `docs/bot.md` no longer calls a launch id a pool's id.
- The stream's reset generation: `resetGen` on the `hello` and `reset` frames (optional), and the `id` of a history-wide
  `reset` frame (`<tip>:-2:<resetGen>`, resumable; a per-connection reset has none). `HEALTH.stream` (optional):
  `{ oldest, epoch, resetGen }`, the values a hello written at that moment carries. All optional, so this SDK still reads an
  indexer that serves none of them.
- Many wallets' positions in one read: `positionsMany(wallets)` (path `floor-amm/wallets/positions?wallets=`, at most
  `POSITIONS_WALLETS_MAX` = 100 wallets, 1 at least, else a `RangeError`), `readPositionsMany`, the body `POSITIONS_MANY`
  (`{ indexed, wallets: { <wallet as asked>: [{ launch, token, quote, tokens }] } }`): each wallet's rows are its
  `wallets/<w>/positions` rows; a wallet asked twice (or in another case on EVM) is answered once, under its first spelling.
- `firstsMany(wallets, { fields: "floorTrade" })` (path `floor-amm/wallets/firsts?wallets=…&fields=floorTrade`), and the same
  `fields` on the client's `firstsMany` and on `readFirstsMany`: the indexer answers each wallet's first FLOOR trade from its
  own rows and asks no node, so `firstActivityAt` is null (not read). Any other `fields` value is a 400. Without `fields` the
  path and the answer are unchanged.

## 0.8.1

FloorRouter is the any-coin path on EVM, and the SDK books its instances. Nothing in the program changes; use it against the same
program as 0.8.0. The FloorZap book stays (the zaps stay on chain and past trades still read), but FloorZap is retired from the
FLOOR site.

Timelock:

The upgrade timelock is on its first step: a 1-hour delay between scheduling an upgrade and running it. It stays at 1 hour for 3 days, then moves to 6 hours for a week, then to 1 day, then to 1 week. The dates are not set yet.

| Step | Upgrade delay |
|---|---|
| 1 | 1 hour |
| 2 | 6 hours |
| 3 | 1 day |
| 4 | 1 week |

Added:

- `FLOOR_ROUTER_ADDRESSES` (`@floorlaunchpad/sdk/evm/chains`): the FloorRouter instances per chain per DEX slot, both builds. The
  earlier build is live; the build that trades for its caller is marked `forCaller: true` and is deployed after each chain's
  FloorAmm upgrade (read the code at the address first). `floorRouterAddressV2({ deployer, slot })` derives an instance
  (`FloorRouterDeployer.instanceOf(slot)`); the newer build's instances are derived from `FLOOR_ROUTER_DEPLOYER_FOR`, never
  hard-coded. `FLOOR_ROUTER_DEPLOYER_EARLIER` names the earlier deployer.
- `ownProofOf(tradeLogIndex, proofs)` and `routedPerson` (`@floorlaunchpad/sdk/v2/devbuy`): the person a routed `Trade` is for,
  read from the first `Sold` / `Bought` / `Zapped` after it in the same transaction. `devBuyFromTrade` takes it as `ctx.own` and
  `memberSoldFromTrade` as a fifth argument, so a pass-through hop of a multi-hop route is the router's, not the caller's: a
  creator or member is no longer badged for a launch they never held.
- `@floorlaunchpad/sdk/evm/venues`: `VENUE_LEGS` (15 proven DEX legs), `dexEdgeQuoter(row, reads)` (V2 `getAmountsOut` and every venue quoter, host-free), `bestVenueHop`, `venueLegData`, `dexSwapData`, `uniswapLegData`, `legMinOut`, `UNISWAP_V3_QUOTER`.
- `bestEdgeQuoter(quoters)` in the routing core (`route/quote.ts`): every quoter is asked at once, a failure or zero is skipped, the largest out wins, ties go to the earliest.
- The Cushion always has a slot. When the book is full, `relayPots` merges the closest used segments (same pot first, value-safe pairs first) and re-sells a merged part on one constant-product curve; K's piece is split at the price with C laid right under it; C's tail goes down toward the floor when slots run out.
- `kKept` on the book (bit i = segment i is a kept part K owns), length-tolerant: `kKept` is 0 on an old view or old pad. Solana reads it from `LaunchV2.k_kept` (formerly `pad_og`); the EVM decoder reads an optional extra tuple word.
- New exports: `relayBook` (the one-time heal at the upgrade), `worthLaying`, `ROOM_MIN_SHARE_LOG2`, `isK`, `kKeptOf`. `Relay` gains `merges`, `tiers`, `tail`.
- Needs the upgraded program on each chain: the walk is exact against an old program for one trade, but multi-trade simulation follows the new relay.
- A re-lay near f never throws; C's tail with no K money is cut to the token cap instead of dropped.
- `HolderIndexRolled` is emitted on every trade that steps the holder index (EVM topic changed: carry is `uint128`); the SDK ABI carries the new topic.
- Indexer launch body: `teamSlot` per-place `shareBps`, `owed`, `claimed`, `teamBuy`, `teamBuyLocked`, `unlockAt`; the SDK `teamSlot` decoder reads them as optional fields.
- Indexer stream: `claim` and `burn` frames.

Changed:

- Base's Coinbase tokenized stocks are listed quotes, no longer `deferred`: `quotesOf("base")` returns them without
  `withDeferred`. ANTc (`0xb20000000000000000000016e38fd364d271ba28`, 8 decimals) joins them, eleven in all.
- `buyHookNative` (the Squid native buy hook) moves to FloorRouter: its postHook is `FullNativeBalance FloorRouter.buy({ tokenIn: native, amountIn: 0, path, swapData, minQuoteIn, minTokensOut, to: user, deadline })` at the chain's `forCaller` router, with the native and quote refunds passed on to the user as before. It takes `router` (not `zap`), an optional multi-hop `path` and one `minTokensOut` a hop, and refuses an earlier-build router (`BAD_ROUTER`) and a path that does not end at the launch (`BAD_PATH`). `squidRouterFor(chainId, slot)` returns the booked router; `SQUID_GAS.zapBuy` is `SQUID_GAS.routerBuy`. ERC-20 buys and the sell preHook are unchanged.
- `FLOOR_ZAP_ADDRESSES` is marked retired from the site in its comment; the book is unchanged.
- The generated ABI selectors and `interface.gen.ts` are regenerated (the FloorAmm `…For` functions).
- The README and `docs/aggregator.md` teach FloorRouter (`buy` / `sell` / `swap`) as the any-coin path on EVM; `zapSwapData` stays as
  the DEX-leg encoder both use.

## 0.8.0

Added the reprice rule, the one rule every tool uses to decide which registry rows of a tokenized stock need their price
and create fee set again, and three indexer reads about the wallets around a launch. Nothing in the program changes; use it
against the same program as 0.7.0. 0.7.1 was not published: 0.8.0 is the first release after 0.7.0 and carries every change
listed under 0.7.1 below.

Added:

- Solana Office buy / sell from reads (`v2OfficeTrade`, `src/v2/office-trade.ts`): `officeLaunchAccounts` (a `LaunchV2` account → the whole `OfficeLaunchAccounts` for a buy and for a sell, plus a hooked quote's six extras), `readOfficeTrade` (fetch callback → the Office, its positions as the value block, the launch accounts), `officeBuyFromRead` / `officeSellFromRead`, `isHookedQuoteMint`. No encoding change.
- Office reads, both chains, one shape (`v2OfficeRead`, `src/v2/office-read.ts`): `decodeOfficeView` (EVM `officeOf`, typed from the generated ABI; exact),
  `decodeOffice` (the Solana `Office` account, exact: 8 + 960 + 64 × slots bytes, the member and merge-in-flight fields of the paged merge), `officeAddress`,
  and `readOffice` / `readOfficeView` returning `OfficeRead` (V's inputs, cash, units, each member's units and Spending Share, the cap, the merge state).
  `decodeOfficeMemberOf` and `decodeOfficeValue` (the two other Office reads the SDK builds) are re-exported there.
  Held against real prints: `test/fixtures/solana/office_accounts.json` (the program's own structs), `test/fixtures/evm/office_view.json` (the FloorAmm hop).
- `@floorlaunchpad/sdk/reprice` (also `reprice` on the root entry). `repriceRows({ quotes, prices, sources, read,
  multiplier, feeUsdCents, keyOf })` takes a fresh price per RAW whole token for each stock and the chain's registry row
  (passed in by `read`; nothing here reads a network or signs) and returns `{ update, skipped }`. A row is in `update` when
  its price or its create fee is more than 2 % (`minDriftBps` 200) from the fresh reading; each update carries the new
  `usd_cents_x64`, the new `create_fee` (base units, rounded up) and the row's `enabled`, unchanged. A move over 25 %
  (`maxMoveBps` 2500) is planned only when the token's share multiplier explains it (`basis: "multiplier"`, within
  `explainBps` 1500) or when Pyth and CoinGecko both priced it and agree within 3 % (`basis: "two sources"`, `agreeBps`
  300; `twoSourcesAgree`). Anything else is in `skipped` with the reason, for a person to check. One source alone never
  carries a big move.
- Indexer: three reads about the wallets around a launch. Each needs an indexer on this build; an older one answers
  `unknown route`.
  - `GET /floor-amm/launches/<launch>/ties` (`INDEXER_CONTRACT.launchTies`, `indexerPath.launchTies`, `readLaunchTies`,
    decoder `LAUNCH_TIES`, query `LaunchTiesQuery`): 1 to `TIES_WALLETS_MAX` (100) wallets read around a time `at`, in a
    window of `TIES_WINDOW_S` (7 days) either side unless `from` / `to` are given, with the chain's base rate in that window.
    Per wallet: active or not (a trade in the 30 days before), on the Team Slot or not, its first buy and how far it was
    from `at`, its buys and sells in the window, and what it held at `TIES_HOLD_DAYS` (7 and 30 days) after `at`; plus
    the chain's base rate (active wallets, how many bought).
  - `GET /floor-amm/wallets/<wallet>/cobuys` (`cobuys`, `readCobuys`, `COBUYS`): the wallets that bought the same launch
    within `COBUY_WINDOW_S` (600 s) of this wallet's buys, on at least `COBUY_MIN_LAUNCHES` (3) launches, most launches first;
    `limit` up to `COBUYS_PAGE_MAX` (500).
  - `GET /floor-amm/referrals/<wallet>/launches` (`referralLaunches`, `readReferralLaunches`, `REFERRAL_LAUNCHES`, query
    `ReferralLaunchesQuery`): the launches the wallet's referred people bought, in create order, a page of up to
    `REFERRAL_LAUNCHES_PAGE_MAX` (100) with `cursor`, or one launch's row with `launch`; each row has what the launch's
    trades paid the referrer by tier (`TIE_EARNED`).
- `noteScaledUi` takes an optional fourth argument, `lastReadS`, the time of the previous read, so a backdated multiplier
  change is dated after it. Calls with three arguments behave as before.
- The unit helpers it uses: `usdToCentsX64` (a decimal USD string → US cents per raw whole token, Q64.64), `createFeeFor`
  (the create fee in quote base units, rounded up), `moveBps`, `centsX64ToUsd`, `skippedTally`, `REPRICE_DEFAULTS`,
  `REPRICE_WAD`.

No export removed or renamed, no signature changed.

## 0.7.1

The approved quote lists lose every tokenized stock that cannot trade. Added: one indexer read, a listed stock's fresh
price before a create, and the display-scaled quote helper. Nothing in the program changes; use it against the same
program as 0.7.0.

Changed:

- The quote lists (`CHAIN_ROWS`, `quotesOf`, `findQuote`, `quoteDecimals`) no longer hold the 3,510 stocks with no route:
  Solana 998, Ethereum 401, BNB Chain 424, Arbitrum 1,488, Robinhood Chain 160, HyperEVM 28, Elysium 11. A stock stays
  only when it reaches the chain's native coin or a stable within 3 hops through pools of at least $50,000 each, or an
  aggregator sells $10,000 of it for at least $7,143, as measured before this cut. Left listed: Solana 28, Ethereum 48,
  BNB Chain 26, Robinhood Chain 43, HyperEVM 5, Arbitrum and Elysium none; Base's 10 stay `deferred` (returned only with
  `withDeferred`). The removed rows are gone, not `deferred`: `findQuote` returns `undefined` for one and
  `quoteDecimals` throws, so read an existing launch's quote decimals from the chain or the indexer's launch rows
  (`quoteDecimals`), not from these lists.
- The program still lists these stocks: the indexer's `quotes` route (`readQuotes`) and the program's registry serve
  every quote the chain holds, with its `enabled` flag. To offer only the quotes that can trade, keep the ones in
  `quotesOf`.

Added:

- Indexer: the route `GET /floor-amm/wallets/<wallet>/stats` (`INDEXER_CONTRACT.walletStats`, `indexerPath.walletStats`,
  reader `walletStats`, `readWalletStats`, decoder `WALLET_STATS`, type `WalletStats`): one wallet's lifetime figures as a
  trader, a Team Slot member (its own part of each Team Buy too), a creator and a referrer. Money comes as exact base
  units per quote plus USD at each row's time (`STATS_MONEY`: `byQuote`, `usd`, `usdMissing`); `owed` fields are the
  claim reader's, null on a chain without one. Needs an indexer on this build: an older one answers `unknown route`.

- `@floorlaunchpad/sdk/stockRefresh`: the price updater writes a listed stock's registry price only when asked, at most once
  in 12 h per stock. The ask needs a secret, which floor.supply's route `POST /api/quote-refresh` holds. Before a create
  on a stock quote, call `refreshStockPrice({ chain, quote, entry, readEntry })` (it reads no quote list; the route
  answers `not_stock` for any other quote). When the row is older
  than 12 h (`STOCK_FRESH_S`), it asks the route (`askStockRefresh`, `STOCK_REFRESH_URL`; pass `url`, `fetch` or your own
  `ask`). After a `written` answer it reads the row every 3 s, for at most 45 s, until the row moves. It returns `entry`,
  the row to size the create with, plus `status` and `moved`. It never throws and applies no age rule: pass
  `{ entry, now }` as a create builder's `registry` (the 24 h rule) or apply your own. The route is rate-limited per caller
  (3 calls, then one every 20 s). A `written` answer can take up to 90 s.
- `@floorlaunchpad/sdk/scaledUi`: a Solana xStock (Token-2022 scaled UI amount) or a Robinhood stock (ERC-8056
  `uiMultiplier()`) shows users raw × a multiplier (NFLXx: 10). The programs, the registry and every SDK amount count raw
  tokens. `decodeScaledUiConfig` (a mint's data) and `decodeUiMultiplier` (an `eth_call` of `UI_MULTIPLIER_SELECTOR`)
  read the multiplier. `multiplierAt` and `multiplierIn` give the one in force at a time. `quoteToDisplayed` and
  `quoteToRaw` convert an amount for display and back; send the program raw amounts only.
- The indexer contract: every route states `quoteUnit` (`raw`, `displayed` or `none`). CoinGecko's tickers and historical
  trades count a scaled quote per displayed token; every other route counts raw.

No export removed or renamed, no signature changed.

## 0.7.0

The referral rates change, and up to 100 referrers a chain can be OG Users, paid more for a while. This version splits a
trade's referral parts at the new rates and builds the OG Users' instructions and calls. ⚠ Use it against a program
that has the referral upgrade; 0.6.0 splits at the old rates (see "Which version to use" below). Several indexer reads
need an indexer on this build: deploy the indexer first. This version also carries the preset row and the indexer routes
that were listed under 0.6.0 by mistake: they were added after 0.6.0 was built and are not in the 0.6.0 package.

What changed in the program, for an integrator:

- One ratio, 80 / 14 / 6, across the three referrer tiers. The trader's referrers take 30 % of the Platform fee: 24 %,
  4.2 % and 1.8 % (was 30 %, 20 % and 10 %, 60 % in all). The creator's referrers take 10 % of the whole Team Share
  (the Team Fee and the Team Marketcap Milestone): 8 %, 1.4 % and 0.6 % (was 9 %, 0.9 % and 0.1 %). A tier with no
  referrer leaves its part where it went before. Prices, quotes and what a trader pays or gets are unchanged; only who
  is paid inside those two parts changes.
- OG Users. The referral authority can mark a referrer an OG User once; from that moment, for 183 days
  (`OG_WINDOW_SECS`, 15,811,200 s), the referrer's tiers are paid the OG rates, the same ratio: the trader side 50 % of
  the Platform fee (40 %, 7 %, 3 %), and the creator side 30 % of the Team Share (24 %, 4.2 %, 1.8 %) on a launch
  created inside the window only. Each tier follows its own referrer. At most `OG_MAX` (100) windows are live on a chain;
  governance may end one early, which frees its place. On Solana a trade reads the window from copies in the records it
  already reads (`TraderRef`, `TraderLink`, `LaunchV2`); `sync_og` (anyone may send it) writes them, and a record not yet
  synced pays the standard rate. On EVM a trade reads the window itself.
- A trade that paid a referrer is followed, in the same transaction, by `RefSlices` (both chains): each tier's part,
  `traderParts` of the Platform fee and `creatorParts` of the Team Share, and `og`, one bit a tier paid at the OG rate
  (bits 0 to 2 the trader's tiers, 3 to 5 the creator's). It is sent only when a part is not zero. The governance events
  `OgUserSet` and `OgUserRevoked` (both chains) and `OgSynced` (Solana) report the windows.
- Bytes that were zero now hold the windows: Solana `LaunchV2`'s last 15 bytes (`pad_end`) are `pad_og` (3 bytes) and
  `creator_ref_og_until` (three u32, unix seconds, 0 = standard); `TraderRef.reserved` is `og_until` (three u64);
  `TraderLink.reserved` is `og_until` (24 bytes: three little-endian u64, unaligned). Every size and every other offset
  is unchanged, and no instruction's account list changes. Two new Solana accounts: `["og_user", referrer]` (88 bytes +
  8) and `["og_count"]` (32 bytes + 8). EVM storage only appends.
- New errors: Solana `OgFull` (6071); EVM `OgFull()` and `OgAlreadySet()`.

Added:

- Referral math (`mathV2Fees`, `mathV2Team`): `TRADER_REF_OG_BPS` (4,000 / 700 / 300), `CREATOR_REF_OG_BPS` (2,400 /
  420 / 180), `OG_WINDOW_SECS`, `OG_MAX`, `ogUntil` (a window's end), `ogLive` (a trader tier's status at `now`),
  `ogLaunch` (a creator tier's status for a launch's create time), `tierBps`, `platformLegsOg` / `creatorLegsOg` (and
  `platformLegsOgV2` / `creatorLegsOgV2`): each tier at its own referrer's rate. `feePartsV2` takes `traderOg` and
  `creatorOg` (absent: every tier standard).
- Solana: `setOgUserInstruction` (signed by the referral authority; anyone pays; a second set for the same wallet fails),
  `revokeOgUserInstruction` (governance), `syncOgInstruction` (any mix of `TraderRef`, `TraderLink` and `LaunchV2`
  records, each writable), `ogUserPda`, `ogCountPda`, the `OG_USER` and `OG_COUNT` layouts with `decodeOgUser` /
  `decodeOgCount`, and `traderLinkOgUntil` (reads `TraderLink.ogUntil`'s three u64).
- EVM (`v2Tx.evm`): `setOgUserCall({ floorAmm, referrer, deadline, authSig })` with `ogUserAuthDigest` (the referral
  authority's EIP-191 attestation over `"floor.amm.ogUser.auth.v1"`, the chain id, FloorAmm, the referrer and the
  deadline; anyone sends the call), `revokeOgUserCall`, `EVM_V2_TX.setOgUser` / `revokeOgUser`, and the views
  `EVM_V2_TX_VIEWS.ogUserOf` (`from`, `until`, `revoked`) and `ogCount` (`count`, `total`).
- Events in every decoder: `RefSlices` (Solana `EVENTS_V2`, `RefSlicesEvent`; EVM `decodeLogV2`), `OgUserSet`,
  `OgUserRevoked` (both chains) and `OgSynced` (Solana); the generated schemas, `SolanaEventMap` / `EvmEventMap` and
  `SHARED_EVENT_NAMES` list them. The EVM function print (`FLOOR_AMM_V2_FUNCTIONS`, `EVM_FUNCTION_SELECTORS`) gains the
  governance module `floorAmmGovV2`, and `V2_EVENTS_ELSEWHERE` names its events.
- HolderMoved (EVM; every EVM chain runs it): the EVM upgrade clones new launch tokens from a second implementation,
  `FloorTokenIndexedV2`, which reports every move but the mint as FloorAmm's `HolderMoved` event (`launchId`, `from`,
  `to` (0 for a burn), `value`, `fromBalance`, `toBalance`). Launches created before it keep the first implementation for
  life. `evmChains.LAUNCH_TOKEN_IMPLS` (`live`, `holderMoved`), `HOLDER_MOVED_FIRST_LAUNCH_ID` (per chain; null = not
  upgraded there, so every launch is `live`), `tokenImplForLaunch({ chain, id, firstId? })`, `tokenImplOfCode`,
  `isLaunchTokenImpl`, `launchTokenCodeKind`, and the `HolderMoved` decoder. Every EVM chain upgraded before its first
  launch, so every row of the table is 1: every EVM launch clones the HolderMoved implementation.
- Preset id 7, `wagmi-70` (`mathV2Rows.wagmi70()`, `mathV2Rows.WAGMI70_ID`): WAGMI with the floor at 70 % of the price
  (id 1 is 75 %), a 1.11 ladder and the Stack to $417.66M, 40 ranges. A new governance row: id 1 is unchanged and
  launches made on it keep their row. A chain offers id 7 once governance adds it; the preset menu reads it like any
  other row.
- Two indexer routes, the running totals thinned to at most 720 points beside one exact totals row: `raiseSeries`
  (`launches/<id>/raise-series?step&from&to`, `step` one of `RAISE_STEPS`) and `floorSteps`
  (`launches/<id>/floor-steps?from&to&points`, `points` 1 to `RT_POINTS_MAX`): `INDEXER_CONTRACT`, `INDEXER_ROUTES`,
  `indexerPath`, `routePath`, the strict decoders `RAISE_SERIES` / `FLOOR_STEPS` and `readRaiseSeries` /
  `readFloorSteps`. A span over 720 points is refused (`spanRefusal`, whose range span may now be counted in seconds).
- Two more indexer routes: `positionTotals` (`wallets/<w>/position-totals?launch&limit&cursor`: per launch the exact
  sums and the average-cost fold state as round-trip double strings (`roundTrip`), one row with `launch`, else a page;
  in `DRAIN_NAMES`) and `launchTraded` (`launches/<id>/traded?wallets`, at most `TRADED_WALLETS_MAX` = 100 wallets): the
  strict decoders `POSITION_TOTALS` / `LAUNCH_TRADED` and `readPositionTotals` / `readLaunchTraded`. `burns` takes
  `wallet` (only that wallet's burns; EVM case-blind).
- `referrals/<w>/people` (`PEOPLE`, `PEOPLE_ROLE`): each role gains `via`, the wallet that brought the person to the
  referrer on that link (`null` at tier 1; every wallet a `via` names is listed in the same body, with `earned` empty
  when it never earned the referrer anything). Each person gains `unclaimed`, per quote: of the referrer's claimable
  referral balance, the part this person's trades earned and the referrer has not claimed yet (EVM; on Solana the parts
  held per launch and per trader escrow). The body gains `pooled`, per quote: the claimable part that names nobody
  (Solana's pooled referral balance; `[]` on EVM), the same on every page of a paged read; `accountsAt` (Solana: the slot
  the accounts behind `unclaimed` and `pooled` count to); and `og`, the wallet's OG User window (`from`, `until`,
  `revoked`; null: never set).
- `people` takes `person` (`PeopleQuery`): only those referred wallets' rows, 1 to `PEOPLE_PERSON_MAX` (8) distinct
  wallets, never with `limit` or `cursor`, no `next`; a wallet the referrer's book does not hold is absent. A drain with
  `person` reads once.
- The stream's trade frame (`STREAM_TRADE`, `StreamTrade`) carries `refs` (`TRADE_REFS`: `tp` the person the trader's
  tiers paid and `t` their referrers in tier order, `cp` the creator and `c` the creator's referrers) when its
  transaction credited a referrer, and only to a stream that asks `refs` (`StreamQuery.refs`). A REST trade never
  carries it. `StreamQuery` also takes `seat: "relay"` and `compress`.
- The launch rows (`launches`, `launches/<id>`, `launch-lists`, `search`) gain `volume1h` and `volumePrev1h` (the hour
  to the indexed head and the hour before it, quote base units) with `volume1hUsd` / `volumePrev1hUsd`, and `athPrice`
  (the all-time high in `priceX64`'s units, never below the price) with `athPriceUsd`; each null with no head or no
  price.

Changed (breaking for code that relies on these):

- The referral rates: `TRADER_REF_BPS` is 2,400 / 420 / 180 (was 3,000 / 2,000 / 1,000) and `CREATOR_REF_BPS` 800 / 140 /
  60 (was 900 / 90 / 10), so `platformLegs` / `platformLegsV2`, `creatorLegs` / `creatorLegsV2` and `feePartsV2` return
  the new parts, and `teamSplit` splits the Team Marketcap Milestone's tenth 80 / 14 / 6 (was 90 / 9 / 1). `teamSplit`
  has no OG case: for an OG tier use `creatorLegsOg`.
- The launch rows: `holdersChange1h` and `holdersChange24h` (holders at the indexed head minus holders an hour / a day
  before, SIGNED) replace `newHolders1h` and `newHolders24h`, and the sort key `newHolders24h` is now `holdersChange24h`
  (`LAUNCH_SORTS`, `LaunchSort`). The new figures, the hour volumes and `athPrice` are required in the decoders, so this
  version refuses a launch body from an older indexer.
- `PEOPLE` requires `via`, `unclaimed` and `pooled`, and `DEV_BUYS` requires `totals` (every dev buy of the launch:
  count, Σ tokens, Σ quote) and `asOf`: both refuse a body from an older indexer. An indexer that predates
  `burns?wallet=` ignores the key and answers every wallet's burns: filter `wallet` again on the client, or read it only
  from an indexer on this build.
- Solana layouts (`v2Layouts.LAUNCH_V2`, the `LaunchV2` type; `TRADER_REF`, `TRADER_LINK`): `LaunchV2` loses `padEnd`
  and gains `padOg` and `creatorRefOgUntil`; `TraderRef` and `TraderLink` lose `reserved` and gain `ogUntil`. On an
  account written before the upgrade they read zero (no window).
- `ROUTE_NAMES` gains `raiseSeries`, `floorSteps`, `launchTraded` and `positionTotals`, and `DRAIN_NAMES` gains
  `positionTotals`: a map keyed by every route name needs them. `queryRefusal` refuses a list key with fewer items than
  its `min` (a list of only commas: `quotes` on `launch-lists`, `ids` on `candles/many`, `wallets` on `wallets/firsts`
  and `traded`, `person` on `people`).
- `SQUID_GAS.transfer` is 100,000 (was 65,000): a launch token sent by the Squid multicall, measured at 90,973 on the
  HolderMoved token and 76,976 on the token live today.

TON: still switched off, as in 0.6.0 (no TON program is deployed; `ton.tonChainOf()` throws on the placeholder). The
mirrored `LAUNCH_STATE_BITS` / `LAUNCH_STATE_CELLS` follow the TON contract: 844,700 / 1,305 (was 843,700 / 1,303).
OG Users are not built for TON yet.

Which version to use:

- The referral upgrade runs on Solana and on every EVM chain (Ethereum, Base, BNB Chain, Arbitrum, Arc, Robinhood Chain,
  HyperEVM, Elysium) as this version ships, and HolderMoved runs on every EVM chain. TON is not deployed.
- Against a program with the referral upgrade, use 0.7.0. Its referral parts are what the chain pays.
- 0.7.0 against a program NOT yet upgraded: quotes, trades and every decoder still match (the reused bytes are zero, so
  no tier reads as OG), but the referral parts it computes are the new rates and the chain pays the old ones; the OG
  instructions, calls and views fail there.
- 0.6.0 against an upgraded program: quotes and trades still match, and its decoders return null for `RefSlices` and the
  OG events, but its referral parts are the old rates and do not match what the chain pays. Move to 0.7.0.
- The indexer: 0.7.0's launch-row, `people` and `DEV_BUYS` decoders refuse an older indexer's bodies, and an older
  indexer refuses `sort=holdersChange24h`; an indexer on this build refuses `sort=newHolders24h`. Deploy the indexer
  first, then move readers to 0.7.0. 0.6.0's decoders read the new indexer's bodies (they ignore keys they do not know,
  and `newHolders1h` / `newHolders24h` were optional), but a 0.6.0 caller that sorts by `newHolders24h` is refused.

## 0.6.0

The Cushion's bid is now two pots, C and K, each with its own money and its own tokens. This version quotes a launch on a
program that runs the two pots. ⚠ Use it only against a chain whose program has been upgraded to the two pots; 0.4.3 and
older quote the one-pot program (see "Which version to use" below). 0.5.0 was never published: its entries (below) ship
in this version.

What changed in the program, for an integrator:

- Two pots under the price. C (the Cushion) is re-laid after every trade from the price down, as the mirror of the ask,
  with C's money only. K is ONE constant-product piece from C's bottom down to the floor price `f`. While K holds no
  tokens it is re-shaped to `[f, C's bottom]` with all its money; once a sell walks into it, it moves only along its own
  curve until a buy takes back all its tokens. While K holds tokens, any C money waits at `f`; C is never laid over K.
- The sell path is C, then K (sliding down to `f`), then F's flat bid at `f`. `fromC`, `fromK` and `fromF` on a sell keep
  their meaning.
- New money is split between the pots by the launch row's `c_share_bps` (5,000 on every row today: half each). Each pot
  has its own target (`T_C = ceil(T × c_share_bps ÷ 10,000)`, `T_K = T − T_C`, `T` the one C + K target of before); the
  share for C rounds up; a pot at its target passes the rest of its part to the other pot; the rest goes on as before. The
  money above a piece's Marketcap Milestone cap is split the same way.
- F's top-up takes half from each pot: first this buy's C and K parts, half each (the half for C rounds up; a part short of
  its half passes the rest to the other), then this buy's Marketcap Milestones, then C's and K's pots, half each.
- Resale: what a buy pays for tokens a pot holds returns to that pot (`f` to F, the premium to the pot). The money parked
  at `f` is kept per pot.
- A launch created before the program upgrade moves to the two pots on its first trade after it: C's pot from its C
  segments' money, K's from its K segments', the money parked at `f` half each (the half for C rounds up), F's backing in
  those segments back to F, tokens held before the upgrade resell into C. Then the normal re-lay runs. Nothing else is
  needed; trading never pauses.
- Reads that keep their meaning: vault and bid money (`vaultV2`, `dexLiquidityV2`, an indexer's `bidMoney`) are F + C + K;
  `ckMoney`, `ckHeld` and a receipt's `cushion` are C + K; `Book.ckAtF` / `ckFloorTokens` are the money and tokens parked
  at `f` for both pots together.

Added:

- Reads per pot on a `Book`: `cMoney`, `kMoney`, `cHeld`, `kHeld`, `kHolds` (K holds tokens) and `kSeg` (K's segment
  index, or null).
- `Book.kpot` (true once the book runs two pots), `Book.kAtF` and `Book.kFloorTokens` (K's part of the money and tokens
  parked at `f`; C's part is `ckAtF − kAtF`, `ckFloorTokens − kFloorTokens`).
- The split's per-pot amounts: `Split.cAdd`, `kAdd`, `cTake`, `kTake` (their sums are `ckAdd`, `ckTake`, as before), and
  `Relay.kAtF`.
- `Pots`, `relayPots`, `kpotUpgrade` (the first-trade move of a pre-upgrade book; `buy` / `sell` run it themselves on a
  book whose `kpot` is false), `shareSplit` and `potsSplit`.

Changed (breaking for code that builds these types itself):

- `Book` has the three new required fields above. A `Book` built by hand needs them (`kpot: true`, `kAtF: 0n`,
  `kFloorTokens: 0n` for a new launch); the SDK's decoders fill them.
- `SplitIn.ck0` is replaced by `c0` and `k0` (C's and K's money before the buy).
- Solana `LaunchV2` (`v2Layouts`, `LaunchV2` type): the last 32 bytes, `book_hash` (never written; zero on every launch),
  are now `k_at_f` (u64, offset 5984), `k_floor_tokens` (u64, 5992), `kpot` (u8, 6000) and `pad_end` (15 bytes). The
  account's size (6,016 bytes) and every other offset are unchanged; no instruction's account list changes. The type
  loses `bookHash` and gains `kAtF`, `kFloorTokens`, `kpot`, `padEnd`. `kpot` 0 is a launch not yet moved to two pots.
- EVM `launchBook` (`v2Evm`): the returned struct gains `uint128 kAtF`, `uint64 kFloorTokens` and `bool kpot`, appended
  after its last field (the selector is unchanged). Storage only appends.

TON: the `@floorlaunchpad/sdk/ton` module (from the 0.5.0 entries) is in this package and its math runs the two pots, but
no TON program is deployed: the TON chain row has `v2DayOne` false and `tonFactoryAddress` null, `dayOneChains()` leaves
it out, `TON_MAINNET.placeholder` is true and `ton.tonChainOf()` with no book throws `TonBookError` ("placeholder (no
deploy yet)"), so no TON address or quote can be built from the built-in constants. `CHAINS` and `CHAIN_SLUGS` still
list the TON row as data: a caller that shows chains filters on `v2DayOne` (or uses `dayOneChains()`). TON is wired and
switched off until its factory is deployed and the constants are regenerated.

Which version to use:

- Against an upgraded program use 0.6.0. A book read before its first trade after the upgrade (`kpot` false) is quoted as
  that trade will run it: the SDK moves it to two pots first, as the program does.
- 0.6.0 against a program NOT yet upgraded: on Solana the bytes it reads as `kpot` are zero, so it quotes the two-pot move
  the old program never makes, and its quotes do not match the trade; on EVM the `launchBook` view returns the shorter
  struct and the decode fails. Do not use it there.
- 0.4.3 or older against an upgraded program reads `book_hash` / the shorter struct and quotes the one-pot bid: buys
  that reach the split and sells below the price are mis-quoted. Move to 0.6.0 when the program on your chain is upgraded.

## 0.5.0

Fixed:

- `zapSwapData` appends `SWEEP(address(0), MSG_SENDER, 0)` to a native-input Universal Router swap (Uniswap, Aerodrome, Pancake and Ramses forks, V2 / V3 and v4). A Squid hook forwards the whole bridged amount as the zap's value, the plan spent only `amountIn`, and the surplus stayed on the router for anyone to sweep (ZR-2); it now returns to the zap, which refunds it. Token-in and native-out routes, and every non-Universal-Router family, encode the same bytes as before.
- `buyHookNative` (the Squid hook) passes the zap's quote refund on to the user. The zap refunds what the buy did not spend in the native coin and, for a launch quoted in an ERC-20, in that quote; the hook passed on only the native refund, so the quote refund stayed on the multicall. It now takes `quote` (the launch's quote coin, required; address(0) for a native quote) and, for an ERC-20 quote, adds a `transfer` of the multicall's whole quote balance to the user.
- `devBuyFromTrade` credits a buy through FloorZap or FloorRouter to the person that contract's own event names. Such a trade's `trader` is the contract; the new optional `ctx.buyer` (the sender a known zap's `Zapped` or router's `Bought` event proves in the same transaction, with sender = recipient) is the person matched against the creator and the Team Slot. The trade's recipient alone never counts.
- The EVM error table (`EVM_ERRORS`, and so `decodeEvmProgramError`) names the errors a v2 contract reverts with from its math libraries: `PriceOrder()`, `ZeroLiquidity()`, `SqrtRange()`, `Zero()` and `VaultShareOutOfRange()`. The contracts' ABI omits them, so such a revert decoded to no name.
- `zapSwapData` encodes a zap whose input is an ERC-20 (`buyWithToken`) and whose output is the native coin (a launch quoted in the native coin). Before, every route began with `WRAP_ETH` (or a native-only call) and paid the router's output in its wrapped form, so an ERC-20 → native-coin zap through a Universal Router, a V3 SwapRouter, SwapRouter02 or Algebra router reverted (`QuoteShort`; measured on forks of every zap row). New optional params: `input` ("native", the default, or "token"), `output` ("token", the default, or "native": the router unwraps and pays the zap, which accepts the native coin only from its router), and `router` (a SwapRouter v1 native output is paid to the router, then unwrapped). The defaults encode the same bytes as before.
- The Universal Router forks' swap input: `urFork` ("uniswap", the default, "aerodrome", "pancake" or "ramses"; each fork row in `EVM_CHAINS` names its own as `urFork`). Aerodrome's router reads a sixth `bool isUni` (sent false: its Slipstream pools, each key `0x100000 | tickSpacing`, `AERODROME_SLIPSTREAM_KEY`); PancakeSwap's and Ramses' read five fields. Before, every fork got Uniswap's sixth `uint256[]`, which Aerodrome's router reads as `isUni = true` and routes through Uniswap's pools instead of its own. A V2 leg through a fork's router is refused (its input is its own).

Added:

- TON: the `@floorlaunchpad/sdk/ton` module is in the published package (the `./ton` export): message builders for a wallet, the program's `get` methods as quotes (`simBuy`, `simSell`), the launch's jetton content (`src/ton/content.ts`: what `get_jetton_data` publishes, the uri / image derived from the factory's `metadata_base`, and the token data JSON body), the generated TON constants (`src/ton/consts.generated.ts`) and `docs/ton.md`. TON is not deployed yet, so its chain row stays off until the factory is live.
- Indexer (TON): a launch's developer buys are walked by the TON follower and served through the v2 routes and views (the TON fix of the unbounded-routes batch).
- Indexer: the launch rows gain `newHolders1h` and `newHolders24h` (`LISTED_FIELDS`: the `launches`, `launches/<id>` and `search` rows; not `launches/<id>/state` or the stream's frames): the current holders that first held within the hour / the 24 h to the indexed head, null with no head. `newHolders24h` is the number `sort=newHolders24h` ranks by. Both are optional in the decoder, so an indexer without them still decodes.
- HyperEVM stock quotes (EQX): the config now lists the stock quotes of HyperEVM, in `deploy/config/quotes/hyperevm.json` and the generated config, as it lists Elysium's.
- Elysium's zap row: `EVM_CHAINS.elysium.zapRouters` holds Uniswap's Universal Router 2.1.2 (`0xA13f7611115752DEB2B13813BDDE16A5073e4b45`, slot `uniswap-ur`, as the contracts' zap config lists it), and `wrappedNative` is WHYPE (`0xbA876237B0F021A6c6D852d6c26E107997cC5E81`, 18 decimals). Elysium's depth is in Uniswap v4 only (native HYPE / USDC pools), so its zap routes through the v4 route below, never through WRAP_ETH.
- `zapSwapData` encodes Uniswap v4 through the Universal Router: one pool, exact in, given as `route.v4` (`ZapV4Pool`: fee, tick spacing, hooks, hook data) with `route.tokens` = [currency in, currency out] and `V4_NATIVE` (address(0)) for the native coin. The calldata is `V4_SWAP` with `SWAP_EXACT_IN_SINGLE`, `SETTLE` (paid by the router: the zap pays an ERC-20 input to it first; a native input rides as the call's value) and `TAKE`; a native output is taken to the router and then swept to the zap (`SWEEP`, at the same minimum), since the zap accepts the native coin only from its router. New beside it: `v4PoolKey` (the sorted pool key and the swap's direction), the type `V4PoolKey`, and the constants `UR_V4_SWAP`, `V4_SWAP_EXACT_IN_SINGLE`, `V4_SETTLE`, `V4_TAKE`, `V4_OPEN_DELTA` and `V4_NATIVE`. A route without `v4` encodes as before.
- The deployed FloorZap instances: `FLOOR_ZAP_ADDRESSES` (per chain, per zap slot) and a `zap` field on each `EVM_CHAINS` zap row (the instance, or null where that slot is not deployed). 14 instances on Ethereum, Base, BNB Chain, Arbitrum, HyperEVM, Robinhood Chain and Arc, each read back on chain, and Elysium's `uniswap-ur` instance (`0x56F22be922Ffc9e955169E0673D3Ae42B1151995`).
- Batched reads. The indexer client gains `launchLists` (`/floor-amm/launch-lists`: one list per quote coin, each with its own cursor, in one request) and `candlesMany` (`/floor-amm/candles/many`: many launches' newest candles at one interval in one request). `readPresetMenuEvmV2` reads the preset rows through one Multicall3 `aggregate3` call per 100 ids (`PRESET_MENU_BATCH`), was one call per id; `opts.multicall: null` keeps one call per id for a chain without Multicall3, and a failed row throws.

## 0.4.0

Removed:

- `LAUNCHES_ALL` (the body of `floor-amm/launches` with no query key). No request answers every launch any more: a bare
  `floor-amm/launches` is one page, decoded by `LAUNCHES`.

Changed:

- `INDEXER_CONTRACT.launches`: the default `limit` is `LAUNCHES_PAGE_DEFAULT` (100, was 1000); the page kind is the new
  `keyset` (`Pagination` gains `{ kind: "keyset", limit, cursor: "cursor", next: "next" }`); the keys gain `preset` and
  `cursor` (`cursor` not with `offset` or `ids`).
- `LAUNCHES` (the list body) gains `cursors` (the cursor after each row), `keys` (each row's ranked key as a decimal
  string, null in the unread tail) and `next` (the last cursor while rows remain, else null). `cursors` and `keys` are []
  with `ids` or `offset`; an indexer without them decodes with `cursors` / `keys` [] and `next` absent.
- A `string` query key's `max` bounds the raw length as sent; a `list` key may bound each item (`item`); `required` is
  refused by the table on `search` only.
- `drain("launches")` follows `next` as `cursor` (by `total` with `offset`).

- The six wallet routes page on request: `positions`, `walletLocks`, `claimHistory`, `people` and `roles` take `limit`
  (default `WALLET_PAGE_DEFAULT` 100, at most `WALLET_PAGE_MAX` 500) and `cursor` (opaque, at most `WALLET_CURSOR_MAX`
  characters) and answer `next`; `inbox` takes `before` (`""` the newest; default `INBOX_PAGE_DEFAULT` 100, at most
  `INBOX_PAGE_MAX` 500) and answers `next`. With neither key each answers every row, as before. Their decoders
  (`POSITIONS`, `WALLET_LOCKS`, `CLAIM_HISTORY`, `PEOPLE`, `ROLES`, `INBOX`) gain an optional `next`; the readers
  (`readPositions`, `readWalletLocks`, `readClaimHistory`, `readPeople`, `readRoles`, `readInbox`) take the page keys.
- Four more routes page, with a page of 100 rows when no key is sent: `floorRouted` (`limit` up to `LAUNCHES_PAGE_MAX`
  1,000, `cursor` the last launch id, create order; `pending` stays the whole per-quote sum on every page), `devBuys`
  (`limit` up to 500, `before` a block or a row id, newest first), `claimView` (`limit` up to `WALLET_PAGE_MAX` 500,
  `cursor` the last row key: `l:<launch>`, `r:<account>`, `p:<traderRef>` or `o:<quote>`; `quotes` and `totals` stay
  whole) and `handlePlaces` (`limit` up to 500, `cursor` `<launch>:<place>`). Each body (`FLOOR_ROUTED`, `DEV_BUYS`,
  `CLAIM_VIEW`, `HANDLE_PLACES`) gains an optional `next`, null on the last page; `indexerPath`, `routePath` and the readers
  (`readDevBuys`, `readClaimView`, `readHandlePlaces`) take the page keys, and `DRAIN_NAMES` gains the four.
- **Breaking:** a `DEV_BUY` row carries a required `id` (`<block>:<txnIndex>:<eventIndex>`, the `before` cursor). This
  build's decoder refuses a dev-buys body from an indexer older than it, which sends rows without `id`.
- A candle (`readCandles`, `floor-amm/candles` and the candle bundle) gains `floorX64`: the floor at the bucket's close, a
  Q64.64 price as a launch's own `floorX64`. It is absent from an indexer older than this build and null where the bucket
  has none.
- `DEX_PAIR`: the pair gains `dexKey`, `createdAtTxnId` (optional) and `creator`; the body gains an optional `launch`
  (`{ id, token }`), so a pair resolves to its launch in one read.
- **Breaking:** `roles.traderRefOf[].tier` is 1-based (1..3), as `creatorRefOf`'s; it was 0-based. A client that
  added 1 to show a tier must stop.

Added:

- Indexer: the route `GET /floor-amm/search?q=` (also under `/floor-amm/v2/`; `INDEXER_CONTRACT.search`,
  `indexerPath.search`, reader `search`, `readLaunchSearch`, decoder `LAUNCH_SEARCH`, type `LaunchSearch`): launches whose
  symbol, name or token match, best first, each row with its `tier` (0..4), keyset pages by `next`; keys `q`, `limit`
  (default `SEARCH_PAGE_DEFAULT` 12, at most `SEARCH_PAGE_MAX` 100), `cursor`, `rankable`, `graduated`, `quote`, `preset`.
- `src/indexer/search.ts`: `searchFold`, `searchNeedle`, `searchNeedles` (a query with a leading `$` has two readings,
  without and with it; its tier is the better), `searchTier`, `searchTierFolded`, `searchServed`, `searchServedTier`,
  `SEARCH_PARITY_CORPUS`, `SEARCH_Q_MAX`, `SEARCH_PAGE_DEFAULT`, `SEARCH_PAGE_MAX`, `ADDRESS_PREFIX_MIN`,
  `SEARCH_SUBSTRING_MIN`; `paths.ts`: `LAUNCHES_PAGE_DEFAULT`, `LAUNCH_CURSOR_MAX`, `PRESET_FILTER_MAX`, the `preset` and
  `cursor` keys of `LaunchesQuery`, `LaunchSearchQuery`.
- `cursorPage` / `CursorPage` (one `{ rows, next }` off any page body), `pageAsked`, `pageLimit`, the type `WalletPage`.
- Indexer (TON only): `GET /floor-amm/wallets/<wallet>/ton-activity` (`limit` ≤ 200, `before`; `INDEXER_CONTRACT.tonActivity`, `indexerPath.tonActivity`, reader `readTonActivity`, decoder `TON_ACTIVITY` / `TON_ACTIVITY_ROW`) and `GET /floor-amm/wallets/<wallet>/ton-outcome?queryId=` (`tonOutcome`, `readTonOutcome`, `TON_OUTCOME`): a TON wallet's recent FLOOR events, and one pending / landed / failed outcome with its fill by the message's query id. Other chains answer `unknown route`.
- TON (repository source only, not in the published package): `getTeamSlot` (`get_team_slot`, places decoded and ordered), `getPresetRow` (`get_preset_row`, typed result), `parseRefMap` / `decodeTonSlotPlace`, and `defaultClaimValue` exported from the barrel.
- TON (repository source only, not in the published package): the price write: `tonPriceCell`, `tonPriceDigest`, `tonSetQuotePriceBody`, `buildTonSetQuotePrice`, `tonQuotePriceFresh` (`TON_PRICE_WINDOW_S`, `TON_PRICE_AHEAD_CAP_S`, `TON_PRICE_WRITE_VALUE`, type `TonPriceArgs`), `getTonQuotePrice` (type `TonQuotePrice`); `addressItem` and `getQuote` take `null` (the GRAM quote).
- Chains: `elysium` (Elysium, chain 99901, native HYPE; Kinetiq's Arbitrum Orbit L2 on HyperEVM) in the chain registry,
  `EVM_CHAINS` and the config rows, marked `v2DayOne: false` (an added chain, not v2 day one): `v2DayOneChains()` still
  returns the seven, `FLOOR_AMM_FROM_BLOCK.elysium` is 6058368 (no code at block 6058367; the live proxy has code from 6058368), no zap routers and no wrapped native yet.
- Elysium is live: FLOOR is deployed on Elysium 99901 at the same address as the other EVM chains, and the config now lists stock quotes (`deploy/config/quotes/elysium.json`).

Fixed:

- TON `fromBoc`: a BoC whose data ends in a zero completion byte no longer loops forever, and a truncated, oversized-count or out-of-range one throws a `RangeError` (never `undefined`, never a partial cell).

## 0.3.2

Added:

- Indexer: the route `GET /floor-amm/launches/<launch>/member-sold` (also under `/floor-amm/v2/`; `INDEXER_CONTRACT.memberSold`,
  `indexerPath.memberSold`, reader `memberSold`, `readMemberSold`, decoder `MEMBER_SOLD` / `MEMBER_SOLD_ROW`, types
  `MemberSoldBody` / `MemberSoldRow`): every sell by a wallet that held a Team Slot place at that moment, oldest first, as
  `{ indexed, memberSold: [{ launch, member, place, amount, quoteOut, block, timestamp, tx, id }] }`; `place` the lowest place
  the member held, `amount` the tokens sold in the SDK's 6-decimal token units, `quoteOut` the quote paid out in base units,
  `id` `<block>:<txnIndex>:<eventIndex>`. Derived from the trades and the Team Slot; a member who moves the tokens to another
  wallet before selling is not seen.
- Indexer: the route `GET /floor-amm/launches/<launch>/account` (also under `/floor-amm/v2/`; `INDEXER_CONTRACT.launchAccount`,
  `indexerPath.launchAccount`, reader `launchAccount`, `readLaunchAccount`, decoder `LAUNCH_ACCOUNT`, type `LaunchAccountBody`,
  helper `launchAccountBytes`): a launch's whole `LaunchV2` account read live from the node at the ask (Solana only; EVM answers
  `unknown route`), as `{ indexed, launch, mint, slot, data }` with `slot` the RPC context slot and `data` the account bytes in
  base64. `launchAccountBytes(body)` returns them as a `Uint8Array` (browser and Node) for `decodeLaunchV2`. An account that is
  absent, not owned by the program or not a `LaunchV2` answers `unknown launch`; a failed node read is a 502.
- `v2Devbuy.memberSoldFromTrade` (with `MemberSold`, `TeamSeat`): the member sale of one v2 `Trade` against a launch's
  Team Slot places, or null. The indexer serves the route above from it.

Changed:

- `FLOOR_AMM_FROM_BLOCK.hyperevm` (`evm/chains.ts`) is `50398055`, the block FloorAmm was deployed at on HyperEVM (chain 999),
  no longer `null`. FloorAmm is now deployed on all seven EVM chains at `FLOOR_AMM_ADDRESS`
  (`0xF10000bd05c2C01793C6d55F027346469683d225`).

No export removed or renamed, no signature changed.

## 0.3.1

Added:

- Solana genesis: `startGenesisPublicInstruction`, `setGenesisEndInstruction`, `GENESIS_NO_END`.
- Events: `GenesisPublicStarted` and `GenesisEndSet` on Solana (`SolGenesisPublicStartedFields`, `SolGenesisEndSetFields`);
  `SolanaEvent`, `SolanaEventMap` and `FloorEvent` gain them. A `switch` over `name` that checks it is exhaustive needs the
  two new cases.

- Config: `ExplorerRow.alt` (optional): a chain's other explorers (Blockscout). Arc and Robinhood Chain now link to Etherscan
  (`arc.etherscan.io`, `robin.etherscan.io`), with Blockscout in `alt`; HyperEVM's test network links to Hyperliquid's
  testnet explorer. The old Arc, Robinhood Chain and HyperEVM test links did not load.

- Router helpers on the root entry: `isDustRefund`, `carriesNoRefund`, `gasFor`, `GAS_FLAT`, `GAS_PER_STEP`, `GAS_FLAT_STEPS`, `GAS_MAX`.
- Indexer decoder: `CG_TICKERS` rows carry `depthUp2` and `depthDown2` (nullable decimals; the indexer serves them always).
- Indexer: the route `GET /floor-amm/holders/<token>` (`INDEXER_CONTRACT.tokenHolders`, reader `tokenHolders`): a token's
  holders, balance descending, `limit` 1..500 (default 100) and `offset`; balances in the SDK's 6-decimal token units on
  both chains.
- Indexer: the route `GET /floor-amm/handles/<handleId>/places` (`INDEXER_CONTRACT.handlePlaces`, reader `handlePlaces`,
  `readHandlePlaces`, decoder `HANDLE_PLACES`): the Team Slot places a social handle holds now, bound to a wallet or not, as
  `{ indexed, handle, places: [{ launch, place }] }`; `handleId` is 0x + 64 hex. `PathParam` gains `"handle"`.
- Config: `FLOOR_AMM_FROM_BLOCK` (`evm/chains.ts`): the block each EVM chain's FloorAmm was deployed at, `null` where it is
  not deployed yet.
- Docs: `docs/floor-line.md`, a request to integrators to draw the floor line, and `examples/floor-line.html`, a page that draws it from a run of the SDK's math (`examples/gen-floor-line.mjs` makes its data). The npm package ships the page, not the script.

Changed:

- `FLOOR_AMM_ADDRESS` (`evm/chains.ts`) is `0xF10000bd05c2C01793C6d55F027346469683d225`, the FloorAmm proxy on every v2 EVM chain
  (one CREATE2 address), no longer `null`. Deployed on Ethereum, Base, BNB Chain, Arbitrum, Arc and Robinhood Chain;
  HyperEVM gets the same address at its deploy.

No export removed or renamed, no signature changed.

## 0.3.0

The first public build, in three packages under the Apache License 2.0. `@floorlaunchpad/sdk` is the whole SDK.
`@floorlaunchpad/sdk-evm` and `@floorlaunchpad/sdk-solana` are chain-scoped entries over it. Each re-exports, from `@floorlaunchpad/sdk` at the
same version, the namespaces for its chain and the shared ones.

Removed (0.x minor):

- `displayFloorV2` (`display.ts`): it served f as `b.floor` and c / k as the summed band money, not the live
  rule. Read the single functions instead: `floorX64`, `bestBidPriceX64V2`, `nextBuyPriceX64`, `dexLiquidityV2`, `sCirc`.

Renamed (0.x minor: no alias is kept, the old spelling throws or fails the type check):

- The v2 trade builders take `amountIn` (was `amount`), `tokensIn` (was `tokens`) and `minOut` (was `minTokensOut` /
  `minQuoteOut`): `buyInstructionV2`, `buyFromBalanceInstructionV2`, `sellInstructionV2`, `sellFromBalanceInstructionV2`,
  `teamShareBuyInstructionV2`, `teamShareBuyAndClaimInstructionsV2`, `teamShareBuyCallV2`, `teamShareBuyAndClaimCallV2`;
  `solPaidBuyInstructionsV2` (the routed buy, `RoutedBuyV2`) takes `minOut`. The EVM call encoders keep the contract's own
  argument names.
- `setCreatePausedInstruction` takes `authority` (required); the `timelock` signer name is gone.

Changed:

- Slippage 0 to 10,000 bps on both chains (`MAX_SLIPPAGE_BPS` was 9,999). At 10,000 (100 %) `minOutAt` signs the least
  minimum, 1; `buyLessIn` keeps no money and `buyMinTokens` returns 0, and the client and route quotes sign 1 for it.
  Above 10,000 is still refused.
- `createFloorClient` on Solana: a quote's `minOut` is never 0, as on EVM. A buy whose input less the slippage buys nothing
  (100 %, or a buy of a few base units) quotes `minOut` 1 instead of rejecting, and a sell that pays nothing quotes 1; a
  sell of 0 tokens is refused with `BadArgument`.
- `createFloorClient` on Solana nets a Token-2022 quote mint's transfer fee as the program does: a buy quotes on
  `amountIn` less the fee (its minimum on the slippage-less input less the fee, its refund as it arrives), a sell's
  `amountOut` is what arrives (`minOut` stays the program's bound, before the fee). `SolanaTransport.rpc.getEpoch`
  (optional) picks the mint's older or newer fee; without it the higher one is used.
- `v2/circulating.ts` `circulating` runs the math's `circulatingV2`, one formula with `sCirc`; same results.
- `buyLessIn` (so `buyMinTokens` and the route's buy minimum) refuses a slippage that is negative, not a whole number of
  bps, or above 10,000 with `VaultShareOutOfRange`, as the Rust helper's `u16` bound does; before, -1 gave a minimum
  above the quote and 0.5 threw a bare `RangeError`.
- `splitRowOfRowV2` reads a decoded `RowV2`'s `ckTargetBps`, as the math crate's `split_row` does (it read a `ckBps` that
  `decodeRowV2` does not set).
- `solanaSettleInputsV2` / `quoteBuySolanaV2` take `opts.mintSupply` (the base mint's live `supply`): the program syncs
  the supply before every trade (only a fall applies), so a quote after a burn the launch has not yet seen matches it.
- EVM: `readLaunchV2` reads `launchState`'s supply in chain units and divides it by 10¹² (`launchStateSupplyMath`); before,
  the live supply and the market cap were 10¹² too large and a live launch could not be read. `decodeLaunchStateSupply`
  still returns the view's raw chain numbers.
- EVM: `planEvmClaimAll` and `evmOwedReaderOfClaimsViewV2` read the deployed `owedV2` (token columns ÷ 10¹²), the one
  claims read; the undeployed claims view's call (`OWED_V2_OF_SIG`, its call builder and decoder) and the `view` option are removed.

Added:

- Subpath exports `./v2/burnPreview`, `./v2/evmReads`, `./v2/presetRowEvm` and `./v2/claimAllEvm`, each also a root
  namespace (`v2BurnPreview`, `v2EvmReads`, `v2PresetRowEvm`, `v2ClaimAllEvm`). Their names stay exported flat from the root too.

- A root entry. `import { v2Route, indexerRead } from "@floorlaunchpad/sdk"` reaches every subpath module as a namespace named after its path. Importing it runs no code.
- Guides for four readers in `docs/`: aggregator, wallet, bot and frontend.
- This changelog and the version plan below.
- New subpath exports, each also a root namespace: `./client` (`createFloorClient`), `./errors` (`FloorError`,
  `decodeProgramError`), `./config` (chain and program ids, quotes), `./generated` (the generated interface constants),
  `./v2/press` (`minOutAt`, `deadlineFrom`, the EVM first-sell permit), `./v2/receipt-tx` (`fillOf`, `paidOf`, `createdOf`,
  `burnedOf` over a landed transaction), `./fixtures` (small synthetic accounts for your own tests; the recorded prints stay
  out of the package).
- `CG_TICKERS` carries the indexer's `high` and `low` (nullable whole-unit prices, rolling 24 h).
- Claims: `teamBuyDueV2`, `holderOwedNowV2` and `claimLaunchesPerTxV2` beside `planClaimAllV2`.
- `U64_MAX`, `U128_MAX`, `toU128`, `BPS` and `RANGES_MAX` each have one definition; the old import paths still work.
- One definition each, the old import paths still work: `PROGRAM_IDS` (`generated`; `config` re-exports), the claim bits both
  chains share (`CLAIM_CREATOR`, `CLAIM_CREATOR_REF`, `CLAIM_TEAM_SLOT`, `CLAIM_TRADER_REF`, `CLAIM_RESERVED_HOLDER`,
  `CLAIM_EXTRA`, `CLAIM_TEAM_BUY`, `CLAIM_SHARE_BOUGHT`; `CLAIM_KNOWN` stays per chain), `SWEPT_*`, `MAX_NAME_LEN` /
  `MAX_SYMBOL_LEN` / `MAX_URI_LEN`, `Ctx`, `EvmCall`. (A `floorLive` planned for this release was dropped before it: read
  the floor from a `Book`'s `sqrtF`.)
  `creatorLegsV2` / `platformLegsV2` are the same functions as `creatorLegs` / `platformLegs`.
- The indexer's dev-buy body decodes to the SDK's `DevBuyRole`; its item type is `DevBuyItem` (was `DevBuy` in
  `indexer/bodies`, a second type of that name; the SDK's `DevBuy` is `v2/devbuy`'s).

## Version plan

- 0.3.x: patch fixes only. No export is removed or renamed.
- 0.4.0: the next rename or removal, each listed here with its replacement.
- 1.0.0: when the surface has gone one release with no rename. From then on a breaking change takes a major bump.

## 0.2.0

The first version of the package. It has the v2 math (bit for bit with the math crate), the quoter and route finder, Solana and EVM decoders, instruction and call builders, and the indexer readers. Private; not published.
