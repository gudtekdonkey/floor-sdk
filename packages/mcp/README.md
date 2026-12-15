# @floorlaunchpad/mcp

An [MCP](https://modelcontextprotocol.io) server that lets AI agents (Claude, Cursor, any MCP client) read, quote,
trade and claim on the FLOOR Program, on Solana and on the EVM chains. It is built on `@floorlaunchpad/sdk`: the quotes
are the program's own math (Solana) or the contract's own `quoteBuy` / `quoteSell` views (EVM), so a quote equals the fill.

Node 22.18 or newer. Apache-2.0.

## Tools

| Tool | What it does | Needs |
|---|---|---|
| `floor_server_info` | Trading mode, the wallet on each chain, caps, slippage limit, which chains have an RPC | — |
| `floor_chains` | The chains, the program / FloorAmm address on each, the quote coins with addresses and decimals | — |
| `floor_list_launches` | Launches, ranked (Partner API), or the newest on one chain read from the chain | RPC, or `FLOOR_API_KEY` |
| `floor_get_launch` | One launch, live: token, quote, price, FLOOR price, graduation, market cap, liquidity | RPC |
| `floor_get_trades` | Trades, newest first, with the floor after each | `FLOOR_API_KEY` |
| `floor_get_candles` | OHLCV candles in the quote coin | `FLOOR_API_KEY` |
| `floor_get_holders` | Holders, largest first, protocol addresses labelled | `FLOOR_API_KEY` |
| `floor_get_balances` | A wallet's native, launch-token and quote-coin balances | RPC |
| `floor_quote` | Price a buy or sell: expected and minimum out, average price, fees (Solana), warnings | RPC |
| `floor_buy` / `floor_sell` | Quote, check caps, build; preview, or sign and send with `confirm: true`; or an unsigned transaction | RPC, a key for live |
| `floor_claim` | Claim Holder Fee rewards, referral, creator and Team Slot earnings, Team Buy tokens | RPC, a key for live |
| `floor_tx_status` | Whether a signature / hash landed | RPC |

Amounts are whole units as decimal strings: `"0.05"` SOL to spend, `"1000"` tokens to sell, or `"50%"` of the wallet's
balance for a sell. A launch is its token mint on Solana, and its launch id (`"2"`) or token address on EVM.

## Modes and safety

`FLOOR_TRADING` decides what the trade tools may do:

| Mode | Trade tools | Default when |
|---|---|---|
| `off` | Refused; quotes and reads only | — |
| `unsigned` | Answer an unsigned transaction (EVM calls in order; a Solana v0 transaction in base64) for a wallet to sign | no key is set |
| `live` | Sign and send with the configured key, only when called with `confirm: true` | a key is set |

Every live trade goes: fresh quote → `FLOOR_MAX_SLIPPAGE_BPS` and `FLOOR_MAX_BUY` checks → build → **preview**
(nothing sent) → the agent calls again with `confirm: true` → simulate (Solana `simulateTransaction`, EVM
`eth_estimateGas`) → sign → send → wait for confirmation. A simulation that fails sends nothing, and FLOOR program
errors come back decoded (`SlippageExceeded`, `NothingToDo`, ...). The minimum out is set from the quote and the
slippage, so the program refuses a fill worse than that.

Give the server a **dedicated hot wallet** holding only what the agent may trade, and set `FLOOR_MAX_BUY`. The keys stay
in the server process: they never appear in a tool's answer.

## Configure

| Variable | Meaning |
|---|---|
| `FLOOR_SOLANA_PRIVATE_KEY` | Solana secret key: base58, or the JSON array in a `solana-keygen` file (64 bytes) |
| `FLOOR_EVM_PRIVATE_KEY` | EVM private key, `0x` + 64 hex; one key for every EVM chain |
| `FLOOR_TRADING` | `off`, `unsigned` or `live` (see above) |
| `FLOOR_MAX_BUY` | Per-trade caps by quote symbol, e.g. `SOL=0.5,ETH=0.05,USDC=100`. Once set, a buy in a coin without a cap is refused |
| `FLOOR_MAX_SLIPPAGE_BPS` | The most slippage a call may ask for, default `500` (5 %). The default slippage is 100 bps |
| `FLOOR_CHAINS` | Only these chains, e.g. `solana,base` |
| `FLOOR_RPC_SOLANA`, `FLOOR_RPC_BASE`, `FLOOR_RPC_ETHEREUM`, `FLOOR_RPC_BSC`, `FLOOR_RPC_ARBITRUM`, `FLOOR_RPC_HYPEREVM`, `FLOOR_RPC_ARC`, `FLOOR_RPC_ROBINHOOD`, `FLOOR_RPC_ELYSIUM` | RPC URLs. Public RPCs are used for Solana, Ethereum, Base, BSC, Arbitrum and HyperEVM when unset; they are rate limited, so set your own for real use |
| `FLOOR_SOLANA_PRIORITY_FEE` | Solana priority fee in micro-lamports per compute unit, default `0` |
| `FLOOR_API_KEY` | FLOOR Partner API key (contact@floor.supply): unlocks ranked listings, trades, candles and holders |
| `FLOOR_API_BASE` | Partner API base, default `https://floor.supply/api/v1` |

### Claude Code

```sh
claude mcp add floor -e FLOOR_TRADING=unsigned -- npx -y @floorlaunchpad/mcp
```

### Claude Desktop, Cursor and other clients

```json
{
  "mcpServers": {
    "floor": {
      "command": "npx",
      "args": ["-y", "@floorlaunchpad/mcp"],
      "env": {
        "FLOOR_SOLANA_PRIVATE_KEY": "<base58 secret of a dedicated hot wallet>",
        "FLOOR_RPC_SOLANA": "https://your-rpc.example",
        "FLOOR_MAX_BUY": "SOL=0.25",
        "FLOOR_CHAINS": "solana"
      }
    }
  }
}
```

From this repository: `cd packages/mcp && npm install && npm run build`, then use `node /path/to/packages/mcp/dist/index.js`
as the command (or `node src/index.ts` while developing).

## Example session

> Buy 0.05 SOL of the newest FLOOR launch on Solana if its price is within 20 % of its floor.

1. `floor_list_launches { chain: "solana", limit: 5 }`
2. `floor_get_launch { chain: "solana", launch: "<mint>" }` → `priceQuote`, `floorPriceQuote`
3. `floor_quote { chain: "solana", launch: "<mint>", side: "buy", amount: "0.05" }`
4. `floor_buy { ..., amount: "0.05" }` → preview; the user approves
5. `floor_buy { ..., amount: "0.05", confirm: true }` → signature
6. `floor_tx_status` / `floor_get_balances`

## Notes

- EVM quotes come from FloorAmm's `quoteBuy` / `quoteSell` views, which give no fee breakdown: `fees` is `null` there and
  the amounts already include them. Solana quotes run the SDK's math and list the five fee legs.
- An EVM sell is in millionths of a token; a sell amount is rounded down to that and the answer says so.
- An ERC-20 input (a sell, or a buy in a token quote) adds an `approve` for exactly the amount before the trade.
- `floor_claim` claims `holder` (the Holder Fee) unless told otherwise. A claim with nothing owed fails in simulation and
  costs nothing.
- TON is not served: the SDK does not export its TON module.

## Develop

```sh
npm install
npm test          # offline unit tests
npm run typecheck
npm run smoke -- '[["floor_server_info",{}],["floor_quote",{"chain":"base","launch":"2","side":"buy","amount":"0.001"}]]'
```

`npm run smoke` starts the server over stdio with an MCP client and calls the tools given (it reads live chains).
