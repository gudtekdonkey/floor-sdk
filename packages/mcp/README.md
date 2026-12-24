# @floorlaunchpad/mcp

This program connects your AI agent (Claude, Cursor or any other [MCP](https://modelcontextprotocol.io) client) to
[FLOOR](https://floor.supply). Your agent can then look up launches, quote a trade, and prepare a buy, a sell or a claim,
on Solana and on the EVM chains. It runs on your own computer. As it comes, it signs nothing and sends nothing.

> **Before you give it a wallet key**
>
> - Make a new wallet for it. Never use the key of your main wallet.
> - Only put in this wallet what you can lose. An AI agent can make mistakes, and it can be tricked by text it reads.
> - The key stands as plain text in your client's settings file. Never paste it into a chat, a screenshot or a report,
>   and never type it in a command: your shell keeps a history.

Node 22.18 or newer. Apache-2.0.

## Install

Start without a key. Build it from this repository:

```sh
git clone https://github.com/gudtekdonkey/floor-sdk
cd floor-sdk/packages/mcp
npm install && npm run build
```

Then tell your client where it is. In Claude Code:

```sh
claude mcp add floor -e FLOOR_TRADING=off -- node /full/path/to/floor-sdk/packages/mcp/dist/index.js
```

In Claude Desktop, Cursor and other clients, in the client's MCP settings:

```json
{
  "mcpServers": {
    "floor": {
      "command": "node",
      "args": ["/full/path/to/floor-sdk/packages/mcp/dist/index.js"],
      "env": { "FLOOR_TRADING": "off" }
    }
  }
}
```

Once the package is on npm, `npx -y @floorlaunchpad/mcp@0.1.0` does the same with no clone and no build. Keep the
version in the command, so a new release never runs with your key before you have looked at it.

Now ask your agent: "Which FLOOR launches on Solana are the newest?"

## The three modes

You choose the mode with `FLOOR_TRADING`. Your agent cannot change it.

| Mode | What the trade tools do |
|---|---|
| `off` | Nothing. Your agent can read and quote |
| `unsigned` (the default) | They prepare a transaction, try it on the chain without sending it, and hand it over. You sign it in your own wallet, or you don't |
| `live` | They show a preview, then sign and send with the key you gave, once the agent confirms that preview |

A key alone changes nothing: the server signs only when you set `FLOOR_TRADING=live`.

## Let it trade

Live mode needs three things: a key, `FLOOR_TRADING=live` and a cap for each buy. Without the cap every buy is refused.

```json
"env": {
  "FLOOR_TRADING": "live",
  "FLOOR_MAX_BUY": "SOL=0.25",
  "FLOOR_CHAINS": "solana",
  "FLOOR_SOLANA_PRIVATE_KEY": "<the secret key of a new wallet made for this>",
  "FLOOR_RPC_SOLANA": "https://your-rpc.example"
}
```

A live trade goes like this:

1. The agent asks for the trade. The server answers a **preview**: the token's address, the expected and the minimum out,
   the fees, the price impact, warnings and a `previewId`. Nothing is sent.
2. The agent shows it to you, and you agree or not.
3. The agent calls again with `confirm: true` and that `previewId`. The server quotes again, tries the transaction on the
   chain without sending it, signs it and sends it. If the price now gives less than the preview's minimum, if anything
   differs from the preview, or if the try fails, nothing is sent.

One preview is good for five minutes and for one send. If the server cannot see how a send ended, it says so and gives
the transaction's id, and it refuses a trade like it until the chain has settled the first one. It keeps this in memory:
after a restart of your client, look that id up (`floor_tx_status`) before you trade again.

### What protects you, and what does not

- **The agent sets `confirm` itself.** The server cannot see whether you agreed. It tells the agent to ask you, and it
  marks the trade tools so that your client asks before each call. Do not choose "always allow" for `floor_buy`,
  `floor_sell` and `floor_claim`.
- **The cap is for each buy.** An agent can buy again and again. Only put in this wallet what you can lose.
- **A sell has no cap.** An agent can sell every FLOOR token in this wallet.
- **Money stays in the wallet.** A live trade or claim pays to the server's own wallet. It pays to another address only if
  you list that address in `FLOOR_RECIPIENTS`. There is no tool that sends coins to somebody.
- **In `unsigned` mode, read before you sign.** There the agent may name any wallet as the one that gets the coins or
  tokens. Check it in your own wallet first.
- **Two clients are two servers.** If two of them use the same key, neither knows what the other one sent.
- **Names mean nothing.** Anyone can launch a token under any name. The name, the symbol, the text and the links of a
  launch are written by strangers, and the server marks them so. Go by the token's address.
- **A quote is not a promise.** It is the price at that moment. If others trade first, you can get less, but never less
  than the minimum out. The Floor price is a reading too: this is no advice, and you can lose money.
- **Your RPC sees your addresses and trades,** and every number here comes from it. Use one you trust.

## Settings

All of them are environment variables. A blank one counts as not set. If one is wrong, the server stops and says which.

| Variable | What it does |
|---|---|
| `FLOOR_TRADING` | `off`, `unsigned` or `live`. Default `unsigned` |
| `FLOOR_SOLANA_PRIVATE_KEY` | The wallet's secret key on Solana: base58, or the list of 64 numbers in a `solana-keygen` file |
| `FLOOR_EVM_PRIVATE_KEY` | The wallet's private key on the EVM chains: `0x` and 64 hex digits. One key for all of them |
| `FLOOR_MAX_BUY` | The most one buy may spend, for each coin: `SOL=0.25,ETH=0.05,USDC=100`. A buy in any other coin is refused. A coin that is not on FLOOR's list goes by its address. `none` means no cap. Needed for live buys |
| `FLOOR_MAX_SLIPPAGE_BPS` | The most slippage the agent may ask for, in hundredths of a percent. Default `500` (5%). A trade that names none uses 1% |
| `FLOOR_MAX_PRICE_IMPACT_BPS` | Refuse a trade that moves the price by more than this, in hundredths of a percent. Not set: only a warning, over 3% |
| `FLOOR_MAX_NETWORK_FEE` | The most the network may charge for one EVM transaction, by the chain's coin. Default `ETH=0.02,BNB=0.05,HYPE=0.5,USDC=5` |
| `FLOOR_RECIPIENTS` | Addresses a live trade may pay to besides the server's own wallet, with commas between them |
| `FLOOR_CHAINS` | Only these chains, such as `solana,base`. Default: every chain below |
| `FLOOR_RPC_<CHAIN>` | Your own RPC for a chain, such as `FLOOR_RPC_SOLANA` or `FLOOR_RPC_BASE`: an `https://` address. Not set: a public one, which is slow and limited. Set your own for real use |
| `FLOOR_SOLANA_PRIORITY_FEE` | A priority fee on Solana, in micro-lamports per compute unit. Default `0` |
| `FLOOR_API_KEY` | A key for FLOOR's Partner API: ranked lists, trades, candles and holders. Keys are given to listing platforms (contact@floor.supply). Everything else works without one |
| `FLOOR_API_BASE` | Another address of the Partner API. Default `https://floor.supply/api/v1` |

Chains: `solana`, `ethereum`, `base`, `bsc`, `arbitrum`, `hyperevm`, `arc`, `robinhood`, `elysium`. The Partner API's short
names work too (`sol`, `eth`, `arb`, `hyper`, `rh`).

## Tools

| Tool | What it does |
|---|---|
| `floor_server_info` | The mode, the wallets, the caps and the limits you set |
| `floor_chains` | The chains, the program's address on each, and the coins launches trade in |
| `floor_list_launches` | The newest launches of a chain. With an API key: across chains, by volume, market cap, age or phase |
| `floor_get_launch` | One launch as it is now: token, price, Floor price, phase (Bonding, then the Accumulation Phase), market cap, liquidity, fees |
| `floor_quote` | A buy or a sell at the price now: expected and minimum out, average price, every fee, price impact, warnings |
| `floor_get_balances` | What a wallet holds: the chain's coin and, for a launch, its token and the coin it trades in |
| `floor_buy`, `floor_sell` | A trade, by the mode above |
| `floor_get_owed` | What a wallet can claim: Holder Fee rewards, the Team Share of a Deployer or a team, referral earnings, Team Buy tokens |
| `floor_claim` | Claims what is owed and nothing else, by the mode above. With nothing owed, nothing is sent |
| `floor_tx_status` | Whether a transaction landed, failed, can still land or no longer can |
| `floor_get_trades`, `floor_get_candles`, `floor_get_holders` | A launch's trades, price candles and holders. These need `FLOOR_API_KEY` |

Amounts are whole units in text: `"0.05"` is 0.05 SOL, `"1000"` is 1,000 tokens, and a sell also takes `"50%"` of what the
wallet holds. A launch is named by its token's address, or on an EVM chain by its launch number.

## An example

> You: What would I get for 0.05 SOL of the token `<its address>`?

The agent calls `floor_get_launch` and `floor_quote`, and tells you the price, the minimum out, the fees and the warnings.

> You: Okay, buy it.

The agent calls `floor_buy` and shows you the preview: 0.05 SOL in, this many tokens expected, never fewer than that many.

> You: Yes, go.

The agent calls `floor_buy` again with `confirm: true` and the `previewId`, and gives you the transaction's signature.

## Notes

- On an EVM chain the amounts of a quote come from the contract itself. The fees and the price impact come from the SDK's
  math, and are shown only when that math gives the same amount as the contract. On Solana the SDK's math gives all of it.
- An EVM sell, and a buy in a token such as USDC, first approves exactly the amount it needs. If the
  trade stops after that, the approval stays, for that amount only.
- On Base, `FLOOR_MAX_NETWORK_FEE` does not count the small extra fee the network takes for its data on Ethereum.
- On Solana the priority fee is 0 unless you set one. In busy times a trade may then not land. The answer says "sent, not
  confirmed", and the trade can no longer land after about a minute.
- On Solana a sell for SOL can pay into the wallet's wrapped SOL account, if it has one. `floor_get_balances` shows it apart.
- On an EVM chain a holder must opt in to a token before it earns Holder Fee rewards. This server has no tool for that.
- On Solana, a launch that runs on a newer version of the program than this server knows is not quoted. The answer says so:
  update the server.
- TON is not served.

## Develop

```sh
npm test            # no network: local stand-ins for the chains, throwaway keys
npm run typecheck
npm run smoke -- '[["floor_server_info",{}],["floor_quote",{"chain":"base","launch":"2","side":"buy","amount":"0.001"}]]'
```

`npm run smoke` starts the server and calls the tools you name; it reads the live chains. Set `FLOOR_MCP_ENTRY=dist/index.js`
to try the build. `npm run fork` runs live mode from preview to claim on a local copy of Base with no real funds. Start the
copy first, with [Foundry](https://getfoundry.sh): `anvil --fork-url https://mainnet.base.org --chain-id 8453 --port 8547`.

Found something that could expose a key or send a trade nobody asked for? Please report it privately:
[SECURITY.md](https://github.com/gudtekdonkey/floor-sdk/blob/HEAD/SECURITY.md).
