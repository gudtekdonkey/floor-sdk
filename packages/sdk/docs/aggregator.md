# Aggregator quickstart

You want to route a swap through a FLOOR Program launch: find the path, price it, and get something to sign. The SDK does the routing and building. You supply the list of launches (`pools`, one `PoolV2` per launch; the type keeps its old name), the per-launch quote and the signing.

A launch trades against the program from its first block. There is no separate pool to deploy, so a launch token is a route hop like any other coin.

## 1. Find a path

```ts
import { findRouteV2 } from "@floorlaunchpad/sdk/v2/route";

const path = findRouteV2(pools, fromCoin, toCoin);
```

`pools` is a list of `PoolV2` entries, one per launch (the type keeps its name, but a launch has no pool: each entry is a launch that trades against the program). Each has its chain (`"solana"` or `"evm"`), the launch token, the coin it trades against (its quote coin, such as SOL or USDC), and the launch state your quoter reads. On EVM each pool also carries its `launchId`. An outside leg, such as a swap on another venue between two coins, is an "edge" hop that you price yourself.

## 2. Quote it

```ts
import { quoteRouteV2 } from "@floorlaunchpad/sdk/v2/route";

const q = quoteRouteV2({
  path,
  amountIn: 1_000_000n,
  slippageBps: 50,
  chainId: 8453, // EVM routes only: the chain id, as a number (Base here)
  quote: (launch, side, amountIn) => myQuoter(launch, side, amountIn), // returns { out, ... } for one hop
});
// q.amountOut, and q.hops[i].minOut for each hop
```

The hop quoter is yours: it runs the program's math on a copy of the launch state and returns what one hop pays. `slippageBps` is 0 to 10,000 (100 % is allowed; every minimum is still at least 1). A path that trades the same launch token twice, or has no hop on a FLOOR launch, is refused with a `RangeError`. `findRouteV2` throws a `NoRouteError` (exported from `@floorlaunchpad/sdk/route`) when there is no path. When the path includes an outside leg, use `quoteRouteEdgeV2` and pass an `edge` function that prices it. An EVM route needs its `chainId`; without it the quote throws a `RangeError`. HyperEVM carries at most 2 FLOOR hops per route, and a longer one throws a `NoRouteError` (`reason` `"TooManyHops"`).

## 3. Build the transaction

Solana returns instructions. You give the trader, the quote, and the trader's balance of every coin on the path before the trade. Use `0n` for a coin the trader holds none of. A missing entry throws, so a route never spends a balance you did not mean to:

```ts
import { routeInstructionsV2, routeTransactionsV2 } from "@floorlaunchpad/sdk/v2/route";

const ixs = routeInstructionsV2({ trader, quote: q, balances });
// or, split across transactions when one will not fit:
const txs = routeTransactionsV2({ trader, quote: q, balances, lookupTables });
```

EVM returns calldata. `evmRouteCallV2` builds one call to FloorRouter, the any-coin path below; `router` is the newer FloorRouter build's instance (`forCaller: true`; the earlier build is still live but is booked only to read past trades; do not route new trades through it, see [router.md](router.md)). `evmHopCallsV2` builds direct FloorAmm calls instead: per hop, an approve (none for a buy in the native coin) and a trade, for a wallet that sends them in turn (no outside leg):

```ts
import { evmRouteCallV2 } from "@floorlaunchpad/sdk/v2/route";

const call = evmRouteCallV2(q, { router, to: receiver, deadline }); // with an outside leg, add `swapData: [legCalldata]` (a one-item array: a route the SDK builds has at most one outside leg)
// { to, data, value }: send it from the wallet that pays, which approved the router instance for an ERC-20 input (a launch token on a sell included); that wallet is the router's caller, which FloorAmm's `Trade` event names as `trader` on every hop
```

## Any coin in, any coin out on EVM: FloorRouter

The any-coin path on EVM is `FloorRouter` (`@floorlaunchpad/sdk/evm/router`): `buy` (any input coin to a launch token), `sell` (a launch token to any output coin), `sellWithPermit` (a sell with no approval first) and `swap` (down one quote chain, up another). One instance wraps one DEX router, and runs the route's outside leg there inside the same transaction (a route the SDK builds has at most one).

```ts
import { encodeRouterBuy } from "@floorlaunchpad/sdk/evm/router";
import { FLOOR_ROUTER_ADDRESSES } from "@floorlaunchpad/sdk/evm/chains";

// two rows per DEX slot, the earlier build first: filter on forCaller, never take the first row
const router = FLOOR_ROUTER_ADDRESSES.base.find((r) => r.forCaller && r.slot === "uniswap-ur")!.address;
// launchIds: bigint[], the launch ids in hop order (not findRouteV2's path)
const data = encodeRouterBuy({ path: launchIds, tokenIn, amountIn, swapData, minQuoteIn, minTokensOut, to, deadline }, chainId);
```

- Use the newer build (`forCaller: true`). The earlier build is still live, but is booked only to read trades already made; do not route new trades through it.
- [docs/router.md](router.md) is the one page on FloorRouter: how to get an instance's address, approvals, refunds, the outside leg's `swapData`, what `Trade.trader` and `Trade.recipient` name for each call shape, and how to find the person behind a routed `Trade`.
- `FloorZap` stays on chain and its past trades still read, but the FLOOR site no longer uses it: start new integrations on `FloorRouter`.

## Things to know

- The SDK never sends or signs. It returns instructions or calldata.
- Fees are added on top of the amount in and come out of the quote you build the call from. Do not subtract them again.
- Every launch trades from its first block and neither buys nor sells can be paused. A hop that fails does so because of the amount or the slippage bound, not a switch.
- Amounts are `bigint` in the coin's smallest unit on both chains.

See also: [README](../README.md), [bot guide](bot.md) for reading launches to build your pool list, [FloorRouter on EVM](router.md).
