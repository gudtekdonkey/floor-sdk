# @floorlaunchpad/sdk

The FLOOR Program in TypeScript. It holds the program's math (bit for bit with the Rust crate), quoting, account and event decoders, and transaction builders for Solana and for EVM chains. It has no dependencies and opens no connection: you pass in your own RPC, indexer `get` and send functions.

> **One ask: show the FLOOR.** If you chart, list, route or hold FLOOR tokens, please show the FLOOR line on the token's
> price chart and the FLOOR price on the token's page. That is the minimum we ask for; anything more is a bonus. It is not
> a requirement, and it is highly appreciated. The field is `floorPriceQuote` in the Partner API (or `sqrtF` on every
> trade event); the guide, with drop-in chart code, is [docs/floor-line.md](docs/floor-line.md).

`npm install @floorlaunchpad/sdk`. Chain-scoped entries over it: `@floorlaunchpad/sdk-evm` and `@floorlaunchpad/sdk-solana`. Apache-2.0.

## Install and import

```ts
import { quote, solanaPda, v2Route } from "@floorlaunchpad/sdk";        // the root entry: one namespace per module
import { findRouteV2, quoteRouteV2 } from "@floorlaunchpad/sdk/v2/route"; // or one module by its path
```

The root entry re-exports every subpath as a namespace named after its path: `./solana/floor/events` is `solanaFloorEvents`, `./v2/route` is `v2Route`. Importing the package runs no code (`"sideEffects": false`), so a bundler drops the namespaces you never read. Subpath imports stay valid and are the smallest option for a server script.

Node 22.18 or newer. The package ships compiled JavaScript in `dist/` with the types pointing at `src/`.

## Pick your guide

| You are | Start here |
|---|---|
| An aggregator or router | [docs/aggregator.md](docs/aggregator.md): find a route, quote it, build the Solana instructions or the EVM call; on EVM, any coin in or out through `FloorRouter` (`buy` / `sell` / `sellWithPermit` / `swap`): use the newer build (`forCaller: true` in `FLOOR_ROUTER_ADDRESSES`) |
| Anyone who routes through FloorRouter on EVM, or reads its trades | [docs/router.md](docs/router.md): which build to call and its address, what `Trade.trader` and `Trade.recipient` name for each call shape, the person behind a routed trade |
| A wallet | [docs/wallet.md](docs/wallet.md): decode what a transaction does, read errors, build a claim |
| A bot or indexer | [docs/bot.md](docs/bot.md): read launches, follow the stream, decode logs |
| Anyone paging an indexer list | [docs/cursor-pages.md](docs/cursor-pages.md): which key each route pages by, the defaults and the limits |
| A frontend | [docs/frontend.md](docs/frontend.md): the root entry, the indexer readers, the math for display |
| Anyone who shows a FLOOR token: chart, screener, terminal, wallet | [docs/floor-line.md](docs/floor-line.md): show the FLOOR line and the FLOOR price (the one ask) |

## Show the floor on your chart

A launch's floor is the price the program's own money stands behind. Drawing it under the price line shows holders what backs them. [docs/floor-line.md](docs/floor-line.md) says what we ask, which field to read (the Partner API, a trade event or the SDK), how to draw the line in Lightweight Charts, TradingView or plain SVG, and what to watch for (units, burns, the gap between floor and price, graduation). [examples/floor-line.html](examples/floor-line.html) is a working token page with the line, the FLOOR price and every snippet.

## Timelock

The upgrade timelock is on its first step: a 1-hour delay between scheduling an upgrade and running it. It stays at 1 hour for 3 days, then moves to 6 hours for a week, then to 1 day, then to 1 week. The dates are not set yet.

| Step | Upgrade delay |
|---|---|
| 1 | 1 hour |
| 2 | 6 hours |
| 3 | 1 day |
| 4 | 1 week |

## Versions

The version follows semver. While the major number is 0, a minor bump (0.2 to 0.3) may rename or remove an export and a patch bump never does. The plan and the history are in [CHANGELOG.md](CHANGELOG.md).

**Fees in a quote.** A quote's `fees` has the five fee legs, each added on top of the trade, buys and sells alike: the
Backing Fee (`backing`), the Team Fee (`team`), the Platform fee (`platform`), the $FLOOR fee (`floor`) and the Holder Fee
(`holder`), with their `total`. Any leg can be 0. Before graduation a preset launch pays only the Platform fee and the
$FLOOR fee; the other three start at graduation. The rates are the launch's own, read from its state, so take them from
the quote rather than from a table. Marketcap Milestones are not fees: they sit inside the price, are paid only by buys on
the way up and never appear in `fees`.

**TON.** The TON module (`src/ton`, see `docs/ton.md`) builds the messages for the FLOOR program on TON, reads its state (`getTeamSlot`, `getPresetRow`, `simBuy`, `simSell`) and parses the book file. It is repository source only: the published package does not export `/ton`.

**Governance actions on TON.** `src/ton/governance.ts` decodes the body of every governance message on TON (the
timelock's `schedule` / `execute` / `cancel`, and every authority, timelock and upgrade op of the factory and a launch) into
the op, its target, every field (amounts with their decimals, code hashes, a scheduled action decoded too) and plain text
lines, so a multisig shows exactly what is signed before anyone signs. It refuses an unknown op, a truncated body, or a bit
or a reference left over, rather than show part of a body. `buildTonGovBody` builds the same bodies; neither signs nor sends.

**Reading an indexer.** `@floorlaunchpad/sdk/indexer/read` has one reader per indexer route and a decoder for each body. The SDK opens no connection and names no host. You pass a `Get`, a function from a path such as `/floor-amm/launches/<id>` to `{ status, body }`, and it can be `fetch` against your own indexer, a proxy, or a cache:

```ts
import { readLaunch, readTrades, IndexerError, type Get } from "@floorlaunchpad/sdk/indexer/read";

const get: Get = async (path) => {
  const r = await fetch(`https://indexer.example/chains/base${path}`);
  return { status: r.status, body: await r.json() };
};

const { launch } = await readLaunch(get, "42");
const page = await readTrades(get, launch.id, { limit: 50 });
const older = page.next === null ? null : await readTrades(get, launch.id, { limit: 50, before: page.next });
```

Lists come in pages. `readLaunches` answers 100 launches a page, and no request answers them all. `readLaunchSearch`
finds launches by symbol, name or token. The wallet lists, such as `readPositions` and `readClaimHistory`, page when you
ask with `limit` or `cursor`. Each page carries `next`, and [docs/cursor-pages.md](docs/cursor-pages.md) says which key
takes it back on each route. `readCandles` returns each candle with `floorX64`, the floor at that candle's close.

Amounts come back as `bigint`. A non-200 answer throws an `IndexerError`: `notReady` while the indexer is still catching up to the chain, `unknownLaunch` for an id it does not know. A body of the wrong shape throws a `ShapeError` naming the field. `@floorlaunchpad/sdk/indexer/stream` parses the live stream's frames in the same way, and `indexerPath` builds any route's path if you want to do the request yourself.

**Launch ids.** FLOOR has no pool: a launch trades against the program. On EVM it is FloorAmm's `launchId` (a uint256, written as its decimal string); on Solana it is the address of the `Launch` account. Every launch read (the `LaunchId` type) takes either that id or the launch's token address, and both name the same launch. The answer names the launch by its id: `launch.id` on a launch read, `launch` on each row elsewhere. The transaction builders take the id itself, so look a token up with `readLaunch` before you build a trade.
