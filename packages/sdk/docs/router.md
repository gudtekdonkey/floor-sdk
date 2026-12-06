# FloorRouter on EVM

This page is the one place that says which FloorRouter to call, what FloorAmm's `Trade` event names after a routed trade, and how to find the person behind it. The other guides link here.

## Words on this page

- **A launch**: a token created on FLOOR. FloorAmm, the FLOOR Program on EVM, buys and sells it, and its id is the `launchId` in every event on this page (`Trade`, `Bought`, `Sold`, `Zapped`).
- **A hop**: one step of a route. A FLOOR hop is one trade on one launch, made through FloorAmm. An outside leg is a swap on another exchange (see "The DEX router" below).
- **A quote chain**: a launch can trade against another launch's token (its quote coin), so launches form chains. A multi-hop buy goes up a chain: each hop buys a launch with the token the hop before it paid out, ending at the launch you want. A multi-hop sell goes down a chain: each hop sells a launch for its quote coin, toward the coin at the bottom of the chain (the quote coin that is not a launch).
- **FloorRouter**: the FLOOR contract that runs a whole route in one transaction (`@floorlaunchpad/sdk/evm/router`). `buy` takes any coin in and pays a launch token out. `sell` takes a launch token in and pays any coin out. `sellWithPermit` is a `sell` with the seller's EIP-2612 permit, so no approval is needed first. `swap` sells down one quote chain, then buys up another (the sell's output is the buy's input). Each of these calls FloorAmm once per FLOOR hop.
- **The router's caller**: the address that calls the FloorRouter (its `msg.sender`). It can be a wallet, a smart account, or a contract such as a multicall or an aggregator's executor. It is the direct caller, never read from `tx.origin`.
- **The newer build (`forCaller: true`)** and **the earlier build** (`forCaller: false`): the two FloorRouter builds the SDK lists. They differ in who the `Trade` event names.
- **A slot** and **an instance**: a slot is the name of the outside exchange router a FloorRouter wraps, such as `"uniswap-ur"` (Uniswap's Universal Router); a chain's slot names are in `EVM_CHAINS[chain].zapRouters[].slot`. An instance is one deployed FloorRouter: each build has one instance per slot.
- **The DEX router**: the outside exchange router that one FloorRouter instance wraps (its `router()`, such as a Universal Router). A route the SDK builds (`evmRouteCallV2`) has at most one outside leg, and it runs there.
- **`Trade.trader`** and **`Trade.recipient`**: fields of FloorAmm's `Trade` event, emitted once per FLOOR hop: who traded, as FloorAmm saw it, and the address FloorAmm paid in that hop.
- **`Bought.sender` / `Bought.to`** and **`Sold.sender` / `Sold.to`**: fields of the FloorRouter's own events, one `Bought` or `Sold` per router call (`swap` emits both).
- **A pass-through hop**: any hop of a multi-hop route except a buy's last hop and a sell's first hop. Its token only passes through the FloorRouter (a buy's earlier hop pays the router what the next hop spends; a sell's later hop spends what an earlier hop paid the router), so it is not the router's caller's own trade.
- **FloorZap**: an earlier FLOOR routing contract that new routes no longer use. It stays on chain, and its `Zapped` event is the proof (below) for its trades.
- **A proof**: the router or zap event that follows a `Trade` in the same transaction: FloorRouter's `Bought` / `Sold`, or FloorZap's `Zapped`. It names the caller of that router or zap (`sender`), the receiver (`to`) and one launch.

## Which build, and its address

Both builds are deployed on every EVM chain the SDK lists (`ethereum`, `base`, `bsc` (BNB Chain), `arbitrum`, `hyperevm` (HyperEVM), `robinhood` (Robinhood Chain), `arc`, `elysium`), and both are live. Route every new trade through the newer build (`forCaller: true`).

`FLOOR_ROUTER_ADDRESSES[chain]` (`@floorlaunchpad/sdk/evm/chains`) has two rows per slot, and the earlier build's row comes first. Never take the first row of a slot: filter on `forCaller`.

```ts
import { FLOOR_ROUTER_ADDRESSES } from "@floorlaunchpad/sdk/evm/chains";

// each row: { slot, address, forCaller, deployer }
const router = FLOOR_ROUTER_ADDRESSES.base.find((r) => r.forCaller && r.slot === "uniswap-ur")!.address;
```

- Each build's instance for a slot has the same address on every chain that has the slot. `FLOOR_ROUTER_ADDRESSES` is the source; the table below copies it for allowlists.
- To derive an instance yourself, with `name` the slot name (such as `"uniswap-ur"`) and every other name from `@floorlaunchpad/sdk/evm/chains`:
  - the newer build: `floorRouterAddressV2({ deployer: FLOOR_ROUTER_DEPLOYER_FOR, slot: FLOOR_ROUTER_SLOTS_FOR[name] })`. Its `slot` argument is the 32-byte value `FLOOR_ROUTER_SLOTS_FOR[name]`, never the slot name itself: the name gives an address with no router at it.
  - the earlier build: `floorRouterAddressV2({ deployer: FLOOR_ROUTER_DEPLOYER_EARLIER, slot: name })`.

| Slot | DEX router | Chains | The newer build (`forCaller: true`) | The earlier build |
|---|---|---|---|---|
| `uniswap-ur` | Uniswap's Universal Router | `ethereum`, `base`, `bsc`, `arbitrum`, `robinhood`, `arc`, `elysium` | `0xF100e263e30aeb5A356558Cd685C41Ac2c652341` | `0xB7aCc822eb51226277B1aC3814e90bA6c71fCFde` |
| `aerodrome-ur` | Aerodrome's Universal Router | `base` | `0xF100e2D2C74861b59DE8b2137a9Be0cD7119Eb22` | `0xc662617d009fdeD9eA074Ba9e4fAfDcCFFbB7e12` |
| `pancake-ur` | PancakeSwap's Universal Router | `base`, `bsc` | `0xF100e202888Ee79d13C6c740eE40c747201450e7` | `0xD862571B9027df6Dfadda6C17786D70329E26982` |
| `ramses-ur` | Ramses' Universal Router | `hyperevm`, `robinhood` | `0xF100e26b1780c98fF769EA39367870Fb54898fA6` | `0x119265957BcAdC4EE9c2AaeC01008Cd9D018c293` |
| `prjx` | Project X | `hyperevm` | `0xF100e218Bbfc3301bd82f548109e0b9cFc7cA204` | `0x34C41C05eD27fc8ab0AC21c74c1d4640756563E7` |
| `nest` | nest | `hyperevm` | `0xF100e24dA2D7190A6e4819Beb4B12d4A81145e46` | `0x58dA2a3f4ee02373C2fF130914aA99d987917c8a` |
| `hyperswap` | HyperSwap | `hyperevm` | `0xF100e24E8742838e1632b140025c5238ABbE1E33` | `0x8C2b426b19456D6a15e607C9063544Df6A33d119` |

## Build the call

`evmRouteCallV2(q, { router, to, deadline, swapData })` (`@floorlaunchpad/sdk/v2/route`) turns a quoted route into one FloorRouter call: buys only become `buy`, sells only become `sell`, and sells then buys become `swap`. `q` is the quote from `quoteRouteV2`, or `quoteRouteEdgeV2` with an outside leg (step 2 of the [aggregator guide](aggregator.md)); it carries the `chainId` it was quoted with. `encodeRouterBuy`, `encodeRouterSell`, `encodeRouterSellWithPermit` and `encodeRouterSwap` build a call by hand. The SDK returns calldata; it never signs or sends.

- `router` is the newer build's instance. With an outside leg, pick the slot whose DEX router runs that leg. With no outside leg, any newer-build instance on the chain runs the route; omit `swapData`.
- Except for the sell leg inside `swap` (below), `to` receives the route's output, becomes `Bought.to` / `Sold.to`, and may not be address(0), the FloorRouter itself, FloorAmm, the DEX router or a HyperCore system address (`BadValue`).
- Approvals: the FloorRouter pulls an ERC-20 input (a buy) or the launch token (a sell) from the router's caller with `transferFrom`, so approve the router instance, or sell with `sellWithPermit`. A native input rides `msg.value` (`tokenIn` address(0), `amountIn` 0).
- The permit for `sellWithPermit` is an EIP-2612 permit on the sell's first launch token (`launchToken(path[0])`), signed by the router's caller, the holder: spender = the FloorRouter instance, value = exactly the sell's `tokensIn`, nonce = the token's `nonces` for the holder, deadline = `permitDeadline` (its own, apart from the sell's `deadline`). `sellPermitTypedData` (`@floorlaunchpad/sdk/v2/press`) builds the typed data: pass the FloorRouter instance as `floorAmm` (despite the name), and a `tokensIn` that is a whole multiple of 10^12, because the builder rounds `tokensIn` down and the router permits exactly `tokensIn`. The router ignores a permit that fails. A permit someone else submitted first (a front-run) already set the allowance, so the sell still fills. A bad, expired or other-value signature, or a permit whose allowance an earlier sell already spent, leaves no allowance unless you approved the instance yourself: the call then reverts with `TransferFailed`.
- Refunds: whatever the call does not spend (the input coin, a quote coin, a launch token left between hops, native change) goes back to the router's caller, never to `to`. A contract that calls the router for a user receives these refunds itself and must send them on to that user. On a route with a native input, a native quote or a native outside leg it must accept the native coin: a refused native refund reverts the whole call (`RefundFailed`).
- The outside leg: `swapData` is the DEX router's calldata; the leg must pay its output to the FloorRouter instance. `evmRouteCallV2` takes it as a one-item array (`swapData: [data]`); the `encodeRouter*` structs take the string. `dexSwapData(raw, { amountIn, minOut, recipient, deadline })` (`@floorlaunchpad/sdk/evm/venues`) builds it for the exact amount the router pays, with `recipient` = the instance. Its `raw` is the leg's quote (`q.hops[i].edge.raw`) when the route was quoted with `edge` = `dexEdgeQuoter(row, reads)`: that call builds the outside-leg quoter `quoteRouteEdgeV2` takes for one DEX router (`row` = `{ chainId, router, family }`), pricing the leg through your node reads (`reads`). `zapSwapData` (`@floorlaunchpad/sdk/evm/zap`; despite the name, pass the FloorRouter instance as `zap`) builds it too. With a native input, the Universal Router calldata that `zapSwapData` builds ends with `SWEEP(address(0), MSG_SENDER, 0)`: the Universal Router returns any native coin the leg did not spend to the FloorRouter instance (its `MSG_SENDER`), and the FloorRouter refunds it to the router's caller. Keep that SWEEP whenever the FloorRouter may send the leg more native coin than the leg spends: native coin left in the DEX router fails the call (`BadValue`). `dexSwapData` adds no sweep, except on Elysium's v4 leg (`ur-v4`), which `zapSwapData` builds, sweep included.
- Inside `swap`, pass the sell's `to` as address(0): its output stays in the router for the buy. The router then emits that `Sold` with `to` = the FloorRouter itself. `evmRouteCallV2` sets this; `encodeRouterSwap` does not check it, and the router refuses anything else (`BadValue`).
- `chainId`: every EVM quote and every `encodeRouter*` call needs the chain id, as a number; `evmRouteCallV2` reads it from `q`. HyperEVM carries at most 2 FLOOR hops per route (an outside leg does not count). A longer route fails closed with `NoRouteError` (`reason` `"TooManyHops"`).
- `evmHopCallsV2` is the other EVM builder: direct FloorAmm calls, with no FloorRouter and no outside leg. Per hop it builds an `approve` of the hop's input (none for a buy in the native coin, and none at all with `approve: false`), then a `buy` or `sell`. Approve FloorAmm, not a router. The sending wallet is `Trade.trader` on every hop, and `to` is `Trade.recipient`.

## Reverts

`decodeEvmProgramError(err)` (`@floorlaunchpad/sdk/errors`) names a FloorRouter revert as it names FloorAmm's: a `FloorError` with `errorName`, the shared `code` and, for `SwapFailed`, the DEX router's own revert data as `args.reason`.

A router call also reverts with FloorAmm's errors, passed up unchanged: from a hop (its minimum, `NothingToDo` for a sell under one whole token unit of 10^12, `SellTooLarge`, `MathFailed`) or from the router's own reads of the path (`UnknownLaunch` for a launch id that does not exist). `decodeEvmProgramError` names these too. `FLOOR_ROUTER_ABI` carries only the errors the router itself raises (the table below), so a decoder of your own built from it alone misses FloorAmm's. `SlippageExceeded`, `Expired`, `BadValue`, `Reentrancy` and `NotRouter` have the same selector on both contracts, so the decoded name does not say which of the two refused.

| Error | `code` | When |
|---|---|---|
| `Expired` | `DeadlineExpired` | past the call's `deadline` (0 = no deadline) |
| `BadPath` | `BadArgument` | an empty path, a path that is not a quote chain, `minQuoteOut` / `minTokensOut` not one per hop, or `swap`'s buy input not the sell's output |
| `BadValue` | `BadArgument` | a `to` the router refuses (above), a zero amount or an ERC-20 input of which nothing arrived, the input amount in the wrong place (a native input takes `msg.value` with `amountIn` 0; an ERC-20 input takes `amountIn` with no `msg.value`; inside `swap` the buy's `amountIn` must be 0, since the buy spends the sell's output), an input or output token that stands for the native coin (Arc's USDC ERC-20, the OP Stack's legacy ETH token), or a pay-first outside leg that left part of its input in the DEX router |
| `SwapDataNotEmpty` | `BadArgument` | `swapData` on a route with no outside leg |
| `QuoteShort` | `SlippageExceeded` | a sell's `swapIn` 0 or over what its last hop paid, or a buy's first quote (what the outside leg paid, or the input itself) 0 or under `minQuoteIn` |
| `SlippageExceeded` | `SlippageExceeded` | a hop under its minimum, or the output 0 or under `minOut` |
| `SwapFailed(bytes reason)` | `TransferFailed` | the outside leg reverted; `reason` is the DEX router's revert data |
| `TransferFailed` | `TransferFailed` | pulling the input from the router's caller failed (no allowance, a short balance, or a permit that failed with no allowance), or a payment out of the router failed (an ERC-20 transfer, or the native coin to `to`) |
| `ApproveFailed` | `TransferFailed` | the router's approval of the DEX router for the outside leg failed |
| `RefundFailed` | `TransferFailed` | the router's caller refused a native refund |
| `Reentrancy` | `TransferFailed` | a call into the router while one of its calls runs |
| `NotRouter` | `NotAuthorized` | from FloorAmm, passed up: the router is not an instance of FloorAmm's `routerDeployer()` (the newer build only; for example a FloorRouter deployed from source, or a testnet's instance), so every hop is refused. From the router itself: the native coin sent to it by anyone but FloorAmm or its DEX router |
| `NoRouterCode` | `NotConfigured` | at deploy only: the DEX router has no code |

## What a routed `Trade` names

FloorAmm emits one `Trade` per FLOOR hop. After a call's hops, the FloorRouter emits one `Bought` (a buy) or one `Sold` (a sell); `swap` emits both: `Sold` after its sell hops, then `Bought` after its buy hops. Through the newer build:

- `Trade.trader` is the router's caller, on every hop, buys and sells. On a pass-through hop the router's caller is still `Trade.trader`, but the hop is not its trade: the token only passed through the router. `routedPerson` and the indexer name the FloorRouter for that hop (see "The person behind a routed `Trade`" below).
- `Trade.recipient` is the address FloorAmm paid in that hop: `to` on a buy's last hop, and the FloorRouter on every other hop (a buy's hops before the last, every hop of a sell). The router forwards what it was paid. On a sell the router is paid on every hop, a one-hop sell included: it runs any next hop or outside leg, then pays `Sold.to` itself and checks the sell's minimum at `to`.
- `Bought.sender` / `Sold.sender` is the router's caller. `Bought.to` / `Sold.to` is the final receiver (inside `swap`, `Sold.to` is the FloorRouter itself and `Bought.to` is the final receiver). `Bought` names the buy's last launch; `Sold` names the sell's first launch.

| Call shape | `Trade.trader` | `Trade.recipient` | Router event |
|---|---|---|---|
| A wallet calls the router: a one-hop buy | the wallet | `to` | `Bought`: sender = the wallet, to = `to` |
| A wallet: a multi-hop buy | the wallet, every hop | the FloorRouter on each hop before the last; `to` on the last | `Bought`: sender = the wallet, to = `to` |
| A wallet: a sell, one hop or more | the wallet, every hop | the FloorRouter, every hop | `Sold`: sender = the wallet, to = `to` |
| A wallet: `swap` | the wallet, every hop | the sell leg: the FloorRouter; the buy leg: as a multi-hop buy | `Sold` (to = the FloorRouter itself), then `Bought` (to = `to`) |
| A contract calls the router (a multicall, an aggregator's executor) | the contract | as for a wallet | sender = the contract; to = the receiver it named |
| An ERC-4337 smart account or an EIP-7702 account calls the router | the account | as for a wallet | sender = the account |
| A direct FloorAmm call, with no FloorRouter | FloorAmm's caller | the call's `to` | none |
| Any call through the earlier build | the FloorRouter | the FloorRouter, except `to` on a buy's last hop | sender = the router's caller |

**Example: an executor buys for a user.** An executor contract E, which is not a trading app the indexer recognises, calls `buy` on the newer build for user U, with `to` = U. The route buys launch A, then launch B with the A tokens.

| | Hop 1: launch A, a pass-through hop | Hop 2: launch B, the last hop |
|---|---|---|
| `Trade.trader` | E | E |
| `Trade.recipient` | the FloorRouter | U |
| What `routedPerson` returns | the FloorRouter (the proof names B, not A) | E (the proof names B) |
| The indexer body (see "Indexer trade bodies") | `trader` and `recipient` the FloorRouter; `via` null | `trader` E, `recipient` U; `via` null |
| Trader referrers paid (see "Referrals") | `tx.origin`'s (the FloorRouter has none linked) | U's, or `tx.origin`'s when U has none linked |

After hop 2 the FloorRouter emits one `Bought`: sender = E, to = U, launch = B. It is the proof of both hops. U is never a `trader` and never what `routedPerson` returns. U shows only as a receiver: `Bought.to`, hop 2's `Trade.recipient`, and the `to` of the move of B's tokens (B's `Transfer`, and FloorAmm's `HolderMoved` for a launch whose token reports its moves). Refunds go to E.

A contract that calls the router for someone is the `trader`. FloorRouter takes no "on behalf of" address, by design: any caller could put any address in such a field, so FLOOR would have nothing it could trust. (FloorAmm accepts a trader passed in by its caller only from its own FloorRouter instances, much as a Uniswap v4 hook reads `msgSender()` only from a router it trusts.) When your contract sets `to` = the user, FLOOR's events show the user only as a receiver: `Bought.to` / `Sold.to`, on a buy the last hop's `Trade.recipient`, and the `to` of the launch token's move (its `Transfer`, and FloorAmm's `HolderMoved` for a launch whose token reports its moves). That shows who received, not who paid. If your contract names itself as `to` and forwards the output, the user is in no `Trade`, `Bought` or `Sold` (a forwarded launch token still shows the user as the receiver of that move): name the user in your own contract's event.

A smart account (ERC-4337) or an account with EIP-7702 code is named itself, which is the right person. The bundler or sponsor that sent the transaction (`tx.origin`) is never the trader.

## The earlier build

The earlier build calls FloorAmm's plain entry points (`buy`, `buyFromBalance`, `sellFromBalance`), not the `For` variants (`buyFor`, `buyFromBalanceFor`, `sellFromBalanceFor`) that the newer build uses to name its caller as the trader. So `Trade.trader` is the FloorRouter itself on every hop. It is still live, and it stays in `FLOOR_ROUTER_ADDRESSES` because past trades went through it: read those trades with `routedPerson` (next section). Do not route new trades through it. FloorZap is read the same way, with its `Zapped` event as the proof.

## The person behind a routed `Trade`

Through the newer build, `Trade.trader` already names the router's caller. Two cases need the `Trade`'s proof (the router's or zap's own event: `Bought`, `Sold` or `Zapped`): a pass-through hop, and any trade through the earlier build or FloorZap. `ownProofOf` and `routedPerson` (`@floorlaunchpad/sdk/v2/devbuy`) read them.

1. Decode the transaction's logs. FloorAmm's `Trade`: `decodeLogV2` (`@floorlaunchpad/sdk/v2/evm`). The FloorRouter's `Bought` / `Sold`: `decodeEventLog` (`@floorlaunchpad/sdk/evm/items`) with `FLOOR_ROUTER_ABI` (`@floorlaunchpad/sdk/evm/router`). FloorZap's `Zapped`: `decodeFloorLog(log, zaps)` (`@floorlaunchpad/sdk/evm/floor/events`), with `zaps` = `Object.values(FLOOR_ZAP_ADDRESSES[chain])` (`@floorlaunchpad/sdk/evm/chains`); it returns null for a log from any other address.
2. Keep only `Trade` logs from FloorAmm (`FLOOR_AMM_ADDRESS` in `@floorlaunchpad/sdk/evm/chains`, one address on every chain), and proofs emitted by an address the SDK lists (`FLOOR_ROUTER_ADDRESSES`, both builds; `FLOOR_ZAP_ADDRESSES`). `decodeLogV2` and `decodeEventLog` do not check the emitter. Drop the rest before step 4: a stray event would stand in for the real proof.
3. Turn each proof into a `RoutedProof`: `{ name, logIndex, emitter, sender, to, launch }`. `name`, `sender` and `to` are the event's own (`Bought`, `Sold` and `Zapped` all carry `sender`, `to` and `launchId`), `emitter` is the log's address, and `launch` is the `launchId` in decimal, spelled the same way as the `launch` of the trade you pass to `routedPerson` (`String(launchId)`).
4. `ownProofOf(tradeLogIndex, proofs)` takes all the transaction's proofs and returns the first one after the `Trade` (a router call emits its Trades, then its event), or null.
5. `routedPerson(trade, own, same)` returns the person. On EVM, pass a case-blind `same`.

```ts
import { decodeLogV2 } from "@floorlaunchpad/sdk/v2/evm";
import { decodeEventLog } from "@floorlaunchpad/sdk/evm/items";
import { FLOOR_ROUTER_ABI } from "@floorlaunchpad/sdk/evm/router";
import { decodeFloorLog } from "@floorlaunchpad/sdk/evm/floor/events";
import { FLOOR_AMM_ADDRESS, FLOOR_ROUTER_ADDRESSES, FLOOR_ZAP_ADDRESSES } from "@floorlaunchpad/sdk/evm/chains";
import { ownProofOf, routedPerson, type RoutedProof } from "@floorlaunchpad/sdk/v2/devbuy";

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const routers = FLOOR_ROUTER_ADDRESSES.base.map((r) => r.address); // both builds
const zaps = Object.values(FLOOR_ZAP_ADDRESSES.base);

const proofs: RoutedProof[] = [];
for (const log of receipt.logs) {
  // a router's Bought / Sold, or a zap's Zapped (decodeFloorLog returns null for any address not in `zaps`)
  const ev = routers.some((a) => same(a, log.address)) ? decodeEventLog(FLOOR_ROUTER_ABI, log) : decodeFloorLog(log, zaps);
  if (ev?.name !== "Bought" && ev?.name !== "Sold" && ev?.name !== "Zapped") continue;
  proofs.push({ name: ev.name, logIndex: Number(log.logIndex), emitter: log.address, sender: ev.args.sender, to: ev.args.to, launch: String(ev.args.launchId) });
}

for (const log of receipt.logs) {
  if (!same(log.address, FLOOR_AMM_ADDRESS!)) continue; // FloorAmm: one address on every chain
  const ev = decodeLogV2(log);
  if (ev?.name !== "Trade") continue;
  const f = ev.fields;
  const trade = { launch: String(f.launchId), trader: String(f.trader), recipient: String(f.recipient), isBuy: f.isBuy === true };
  const person = routedPerson(trade, ownProofOf(Number(log.logIndex), proofs), same); // whose trade this hop is
}
```

What `routedPerson` returns:

| The `Trade` and its proof | Returns |
|---|---|
| No proof | `Trade.trader` |
| The newer build, the proof names the `Trade`'s launch (a buy's last hop, a sell's first hop) | `Trade.trader`, the router's caller |
| The newer build, a pass-through hop: the proof names another launch, `Trade.recipient` is the proof's emitter and `Trade.trader` is the proof's `sender` | the FloorRouter (the proof's emitter) |
| The earlier build's last buy hop, or FloorZap: the proof has `sender == to`, and `Trade.recipient == to` | the proof's `sender` |
| The earlier build's last buy hop, for another wallet (`sender != to`) | `Trade.trader`, the FloorRouter |
| The earlier build: a sell's first hop (the proof names the `Trade`'s launch; `Trade.recipient` is the router) | `Sold.sender` |
| The earlier build: a pass-through hop (a buy's hop before the last, a sell's hop after the first) | `Trade.trader`, the FloorRouter |
| Any other case, such as a proof from another emitter on the `Trade`'s own launch | `Trade.trader` |

- `routedPerson` does not check who emitted the proof. If an unlisted contract emitted the proof and the proof names another launch, `routedPerson` returns that contract on a pass-through-shaped hop, so drop unlisted emitters in step 2.
- `routedPerson` never swaps a contract caller for `Bought.to` / `Sold.to`. Through the newer build, a multicall that called the router stays the multicall (the FloorRouter on a pass-through hop). Through the earlier build, a multicall's buy for another wallet and a pass-through hop stay the FloorRouter's.
- Never take the person from `Trade.recipient` alone. Anyone can buy with `to` set to someone else's wallet, so a receiver is not a buyer. `routedPerson` names a receiver as the person only when the proof shows the caller sent to itself (`sender == to`). It reads `Trade.recipient` otherwise only to tell the hop's shape (a pass-through hop, an earlier-build sell).
- Two more readers in `@floorlaunchpad/sdk/v2/devbuy` take the proof: `devBuyFromTrade` (whether a buy is by the launch's creator or Team) as `ctx.own`, and `memberSoldFromTrade` (whether a sell is by a Team member) as its fourth argument. So a pass-through hop never counts as the router's caller's own trade.

## Squid hooks

Squid is a cross-chain router. Squid's hooks are calls Squid's multicall runs: on the destination chain, to buy a launch with what the bridge delivered, or on the source chain, to sell a launch and bridge the proceeds. This SDK's hooks are in the package source (`src/evm/squid.ts`), not a package export. Squid's multicall runs them, so it is the caller in every case:

- `buyHookNative` (a buy paid in the native coin the bridge delivered) calls `FloorRouter.buy` at the newer build. `squidRouterFor(chainId, slot)` returns that instance, and an earlier-build router is refused (`BAD_ROUTER`). `Trade.trader` is the multicall on every hop; the user is `Bought.to` and the last hop's `Trade.recipient`.
- `buyHookErc20` and `sellHook` call FloorAmm directly (`buyFromBalance`, `sellFromBalance`), with no FloorRouter, so there is no `Bought` / `Sold`. `Trade.trader` is the multicall. The buy's `Trade.recipient` is the user; the sell's is `proceedsTo`, a `sellHook` parameter that defaults to the multicall (it bridges the proceeds on).
- So `routedPerson` returns the multicall for every Squid trade, except the hops before the last on a multi-hop `buyHookNative` path (pass-through hops), where it returns the FloorRouter. On a buy, the user shows only as the receiver (`Bought.to`, or the last hop's `Trade.recipient`). On a sell with the default `proceedsTo` (the multicall), neither the `Trade` nor a router event names the user.

## Referrals

A trade pays the trader referrers linked to one address; when that address has none linked, it pays those of `tx.origin`. The address is:

- on a buy hop: the hop's `Trade.recipient`. So a buy with `to` set to another wallet credits that wallet's referrers when it has one linked, else `tx.origin`'s. A buy's hops before the last pay the FloorRouter, which has no referrers linked, so they credit `tx.origin`'s.
- on a sell straight to FloorAmm, with no FloorRouter: the sell's `to`.
- on a sell through the earlier build: the FloorRouter, since that build sells with `to` = itself, so the sell credits `tx.origin`'s referrers.
- on a sell through the newer build: the router's caller.

## Indexer trade bodies

An indexer trade body (the `TRADE`, `PAGED_TRADE` and `STREAM_TRADE` shapes in `@floorlaunchpad/sdk/indexer/read`) is the indexer's reading of the trade, not the raw log. Three optional fields name a trading app:

- `via`: the trading app that sent the trade, or null. The indexer names only the apps it recognises (`"gmgn"`, `"fomo"`, `"terminal"`, `"okx"`). A trade from any other contract, an unlisted aggregator's executor included, has `via` null.
- `viaSigner`: the person who put an app trade's input in (the tokens a sell sold, the money a buy paid), named only where the transaction proves it; null when no app or no person is proven.
- `viaRoute`: the app whose router carried the trade, where that is another app's (`"gmgn"` for a `"fomo"` trade sent through GMGN's router); null where the app routed its own trade, and for a trade with no app.

For a trade with `via` null, the body applies the rules on this page:

- `trader` is what `routedPerson` returns: through the newer build or straight to FloorAmm, the address that called (the FloorRouter on a pass-through hop).
- On a sell's first hop, through either build, `recipient` is `Sold.to`, the person paid. Inside `swap`, where `Sold.to` is the FloorRouter itself, the body's `recipient` is the router's caller. The other hops of a sell keep the FloorRouter as `recipient`.

For an app trade (`via` set), the body reads as a direct trade does. Its `trader` is `viaSigner` where that is set, else the app's router or adapter. Its `recipient` is who got the trade's output (a buy's tokens, a sell's proceeds): where the program wrote the app's router there and the transaction shows the one wallet it passed all of it to, that wallet; else what the program wrote. A recipient alone never names the `trader`. The program's own trade kinds are the exception: a Team Buy, a Team Share buy and a genesis trade (`kind` 1 to 6) keep the `trader` and `recipient` the program wrote, even with `viaSigner` set.

See also: [aggregator guide](aggregator.md), [bot guide](bot.md), [README](../README.md).
