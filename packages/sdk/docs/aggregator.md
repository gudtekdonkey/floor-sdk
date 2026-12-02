# Aggregator quickstart

You want to route a swap through a FLOOR Program launch: find the path, price it, and get something to sign. The SDK does the routing and building. You supply the pool list, the per-launch quote and the signing.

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
  quote: (launch, side, amountIn) => myQuoter(launch, side, amountIn), // returns { out, ... } for one hop
});
// q.amountOut, and q.hops[i].minOut for each hop
```

The hop quoter is yours: it runs the program's math on a copy of the launch state and returns what one hop pays. `slippageBps` is 0 to 10,000 (100 % is allowed; every minimum is still at least 1). A path that trades the same launch token twice, or has no hop on a FLOOR launch, is refused with a `RangeError`. `findRouteV2` throws a `NoRouteError` (exported from `@floorlaunchpad/sdk/route`) when there is no path. When the path includes an outside leg, use `quoteRouteEdgeV2` and pass an `edge` function that prices it.

## 3. Build the transaction

Solana returns instructions. You give the trader, the quote, and the trader's balance of every coin on the path before the trade. Use `0n` for a coin the trader holds none of. A missing entry throws, so a route never spends a balance you did not mean to:

```ts
import { routeInstructionsV2, routeTransactionsV2 } from "@floorlaunchpad/sdk/v2/route";

const ixs = routeInstructionsV2({ trader, quote: q, balances });
// or, split across transactions when one will not fit:
const txs = routeTransactionsV2({ trader, quote: q, balances, lookupTables });
```

EVM returns calldata. `evmRouteCallV2` builds one call to the router; `evmHopCallsV2` builds one call per hop for a caller that sends them in turn:

```ts
import { evmRouteCallV2 } from "@floorlaunchpad/sdk/v2/route";

const call = evmRouteCallV2(q, { router, to: recipient, deadline });
// { to, data, ... }: send it from the trader's wallet
```

## Any coin in, any coin out on EVM: FloorRouter

The any-coin path on EVM is `FloorRouter` (`@floorlaunchpad/sdk/evm/router`): `buy` (any input coin to a launch token), `sell` (a launch token to any output coin) and `swap` (up one quote chain, down another). One router instance wraps one DEX router; the outside leg is a call you encode with `zapSwapData` (`@floorlaunchpad/sdk/evm/zap`, the DEX-leg encoder), and the router runs it for you inside the same transaction.

```ts
import { encodeRouterBuy, encodeRouterSell, encodeRouterSwap } from "@floorlaunchpad/sdk/evm/router";
import { FLOOR_ROUTER_ADDRESSES, floorRouterAddressV2 } from "@floorlaunchpad/sdk/evm/chains";
import { zapSwapData } from "@floorlaunchpad/sdk/evm/zap";

// the router instances of a chain, one per DEX slot, both builds
const books = FLOOR_ROUTER_ADDRESSES.base; // [{ slot, address, forCaller, deployer }, ...]
const router = books.find((b) => b.forCaller && b.slot === "uniswap-ur")!.address;
const data = encodeRouterBuy({ path, tokenIn, amountIn, swapData, minQuoteIn, minTokensOut, to, deadline }, chainId);
```

- Two builds are booked. The earlier one is live. The newer one (`forCaller: true`) names the CALLER on every trade it makes, so a person's trade is theirs in the logs; it is deployed after each chain's FloorAmm upgrade, so read `getCode` at the address before you rely on it. `floorRouterAddressV2({ deployer, slot })` derives an instance from its deployer and slot; the SDK derives the newer build's instances and never hard-codes them.
- A multi-hop route through the newer build leaves the middle hops under the router's name in the raw logs. To read which person a `Trade` belongs to, pass the first `Sold` / `Bought` / `Zapped` after it to `ownProofOf` and `routedPerson` (`@floorlaunchpad/sdk/v2/devbuy`).
- `FloorZap` stays on chain and its past trades still read, but the FLOOR site no longer uses it: start new integrations on `FloorRouter`.

## Things to know

- The SDK never sends or signs. It returns instructions or calldata.
- Fees are added on top of the amount in and come out of the quote you build the call from. Do not subtract them again.
- Every launch trades from its first block and neither buys nor sells can be paused. A hop that fails does so because of the amount or the slippage bound, not a switch.
- Amounts are `bigint` in the coin's smallest unit on both chains.

See also: [README](../README.md), [bot guide](bot.md) for reading launches to build your pool list.
