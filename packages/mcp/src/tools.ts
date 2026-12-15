// The MCP tools. Every tool answers JSON text; amounts are whole-unit decimal strings unless named raw.

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { CLAIM_BITS } from "@floorlaunchpad/sdk/generated";
import { FLOOR_AMM_PROGRAM_ID } from "@floorlaunchpad/sdk/solana/floor/program";
import { NATIVE, TOKEN_DECIMALS } from "./evm.ts";
import { Floor, partnerChainId } from "./floor.ts";
import type { Side } from "./floor.ts";
import { formatUnits, json } from "./units.ts";

type Result = { content: { type: "text"; text: string }[]; isError?: boolean };
const ok = (v: unknown): Result => ({ content: [{ type: "text", text: json(v) }] });
const HINTS: Record<string, string> = {
  NothingToDo: "the trade fills nothing at the current state (for a sell: the program has no buy-back money for it yet; for a buy: nothing left to sell)",
  BookEmpty: "the launch has nothing to fill this trade with",
  SlippageExceeded: "the price moved past the slippage allowed: quote again, or allow more slippage",
};
const fail = (e: unknown): Result => {
  const msg = e instanceof Error ? e.message : String(e);
  const hint = Object.entries(HINTS).find(([k]) => msg.includes(k))?.[1];
  return { content: [{ type: "text", text: `Error: ${msg}${hint ? ` -- ${hint}` : ""}` }], isError: true };
};
const run = <A>(f: (a: A) => Promise<unknown>) => async (a: A): Promise<Result> => {
  try {
    return ok(await f(a));
  } catch (e) {
    return fail(e);
  }
};

const chain = z.string().describe('The chain: "solana", or an EVM chain such as "base", "ethereum", "bsc", "arbitrum", "hyperevm" (see floor_chains)');
const launch = z.string().describe("The launch: on Solana its token mint (or LaunchV2 account); on EVM its launch id (e.g. \"2\") or its token address");
const slippageBps = z.number().int().min(0).max(10_000).optional().describe("Slippage tolerance in basis points (100 = 1%). Default 100");
const READ = { readOnlyHint: true, openWorldHint: true } as const;

export function registerTools(server: McpServer, floor: Floor): void {
  const { cfg } = floor;

  server.registerTool("floor_server_info", {
    title: "FLOOR server info",
    description: "What this FLOOR MCP server is set up to do: the trading mode (off / unsigned / live), the wallet address on each chain, the per-trade caps, the slippage limit, and whether the Partner API (listings, trades, candles, holders) is available. Call this first.",
    inputSchema: {},
    annotations: READ,
  }, run(async () => ({
    trading: cfg.trading,
    tradingMeans: { off: "quotes and reads only", unsigned: "trade tools return unsigned transactions for a wallet to sign", live: "trade tools sign and send with the configured keys when called with confirm: true" }[cfg.trading],
    wallets: Object.fromEntries(floor.infos.filter((c) => c.rpc).map((c) => {
      try {
        return [c.row.name, floor.walletOf(c.row.name)];
      } catch {
        return [c.row.name, null];
      }
    })),
    maxSlippageBps: cfg.maxSlippageBps,
    maxBuyPerTrade: Object.keys(cfg.maxBuy).length ? cfg.maxBuy : "no caps set (FLOOR_MAX_BUY)",
    partnerApi: floor.api.enabled ? cfg.apiBase : "not configured (FLOOR_API_KEY): listing, trades, candles and holders tools are unavailable; on-chain reads and quotes still work",
    chainsWithRpc: floor.infos.filter((c) => c.rpc).map((c) => c.row.name),
    chainsWithoutRpc: floor.infos.filter((c) => !c.rpc).map((c) => `${c.row.name} (set ${c.row.rpcEnv})`),
  })));

  server.registerTool("floor_chains", {
    title: "FLOOR chains and quote coins",
    description: "The chains FLOOR runs on, the program/contract address on each, and the quote coins (the coins launches trade against, e.g. SOL, USDC, ETH) with their addresses and decimals.",
    inputSchema: { chain: chain.optional() },
    annotations: READ,
  }, run(async (a: { chain?: string }) => floor.infos.filter((c) => !a.chain || c.row.name === a.chain).map((c) => ({
    chain: c.row.name, label: c.row.label, family: c.row.family, chainId: c.row.chainId ?? null, native: c.row.native,
    program: c.row.family === "solana" ? FLOOR_AMM_PROGRAM_ID : c.floorAmm, rpcConfigured: c.rpc !== null, explorer: c.row.explorer.url,
    quotes: c.row.quotes.filter((q) => !q.deferred).map((q) => ({ symbol: q.symbol, address: q.address, decimals: q.decimals })),
  }))));

  server.registerTool("floor_list_launches", {
    title: "List FLOOR launches",
    description: "List launches, ranked. With the Partner API: across chains, sorted by volume, market cap, age, max loss or newest graduation, paged by cursor. Without it: one chain at a time, the newest launches read from the chain.",
    inputSchema: {
      chain: chain.optional().describe("Only this chain (required without the Partner API)"),
      sort: z.enum(["volume", "mcap", "age", "maxloss", "graduated"]).optional(),
      status: z.enum(["all", "bonding", "graduated"]).optional(),
      cursor: z.string().optional().describe("meta.nextCursor from the previous page"),
      limit: z.number().int().min(1).max(25).optional().describe("Without the Partner API: how many of the newest launches to read (default 10)"),
    },
    annotations: READ,
  }, run(async (a: { chain?: string; sort?: string; status?: string; cursor?: string; limit?: number }) => {
    if (floor.api.enabled) return floor.api.get("/launches", { sort: a.sort, status: a.status, chain: a.chain ? partnerChainId(a.chain) : undefined, cursor: a.cursor });
    if (!a.chain) throw new Error("without FLOOR_API_KEY, listing reads one chain at a time: pass chain (e.g. \"solana\" or \"base\")");
    if (floor.family(a.chain) === "solana") {
      const r = await floor.solana().listLaunches(a.limit ?? 10);
      return { chain: a.chain, launchCount: r.total, newestFirst: r.launches.map((l) => ({ ...l, quoteSymbol: floor.quoteSymbolOf(a.chain!, l.quote as string) })) };
    }
    const evm = floor.evmChain(a.chain);
    const count = await evm.launchCount();
    const n = BigInt(a.limit ?? 10);
    const ids: bigint[] = [];
    for (let id = count; id >= 1n && BigInt(ids.length) < n; id--) ids.push(id);
    const launches = await Promise.all(ids.map((id) => evm.launchSummary(id.toString()).catch((e: Error) => ({ launchId: id.toString(), error: e.message }))));
    return { chain: a.chain, launchCount: count.toString(), newestFirst: launches };
  }));

  server.registerTool("floor_get_launch", {
    title: "Get a FLOOR launch",
    description: "One launch, read live from the chain: token, quote coin, price and FLOOR price (whole quote per whole token; the floor is null before graduation), graduation, market cap and liquidity where known. With the Partner API, its market data is added under partner.",
    inputSchema: { chain, launch },
    annotations: READ,
  }, run(async (a: { chain: string; launch: string }) => {
    const onchain = await floor.launchSummary(a.chain, a.launch);
    if (!floor.api.enabled) return onchain;
    const partner = await floor.api.get(`/launches/${partnerChainId(a.chain)}/${onchain.token as string}`).catch((e: Error) => ({ error: e.message }));
    return { ...onchain, partner };
  }));

  server.registerTool("floor_get_trades", {
    title: "Recent trades of a launch",
    description: "Trades of a launch, newest first, each with the FLOOR price after it (Partner API).",
    inputSchema: { chain, token: z.string().describe("The launch token address"), limit: z.number().int().min(1).max(100).optional(), before: z.string().optional().describe("meta.nextBefore of the previous page") },
    annotations: READ,
  }, run(async (a: { chain: string; token: string; limit?: number; before?: string }) => floor.api.get(`/launches/${partnerChainId(a.chain)}/${a.token}/trades`, { limit: a.limit, before: a.before })));

  server.registerTool("floor_get_candles", {
    title: "Price candles of a launch",
    description: "OHLCV candles in the quote coin, oldest first (Partner API). bucket is seconds: 60, 300, 900, 3600, 14400 or 86400.",
    inputSchema: {
      chain, token: z.string().describe("The launch token address"), bucket: z.enum(["60", "300", "900", "3600", "14400", "86400"]).optional(),
      limit: z.number().int().min(1).max(300).optional(), before: z.number().int().optional().describe("Unix seconds"),
    },
    annotations: READ,
  }, run(async (a: { chain: string; token: string; bucket?: string; limit?: number; before?: number }) => floor.api.get(`/launches/${partnerChainId(a.chain)}/${a.token}/candles`, { bucket: a.bucket, limit: a.limit, before: a.before })));

  server.registerTool("floor_get_holders", {
    title: "Holders of a launch",
    description: "Holders, largest first, with the program's own addresses labelled (Partner API).",
    inputSchema: { chain, token: z.string().describe("The launch token address"), limit: z.number().int().min(1).max(100).optional(), offset: z.number().int().min(0).max(10_000).optional() },
    annotations: READ,
  }, run(async (a: { chain: string; token: string; limit?: number; offset?: number }) => floor.api.get(`/launches/${partnerChainId(a.chain)}/${a.token}/holders`, { limit: a.limit, offset: a.offset })));

  server.registerTool("floor_get_balances", {
    title: "Wallet balances",
    description: "A wallet's native balance on a chain and, given a launch, its balance of the launch token and of the launch's quote coin. Defaults to this server's wallet.",
    inputSchema: { chain, launch: launch.optional(), wallet: z.string().optional().describe("Defaults to the configured wallet") },
    annotations: READ,
  }, run(async (a: { chain: string; launch?: string; wallet?: string }) => {
    const wallet = a.wallet ?? floor.walletOf(a.chain);
    if (!wallet) throw new Error("no wallet configured for this chain: pass wallet");
    if (floor.family(a.chain) === "solana") {
      const sol = floor.solana();
      const out: Record<string, unknown> = { chain: a.chain, wallet, SOL: formatUnits(await sol.nativeBalance(wallet), 9) };
      if (a.launch) {
        const { mint, launch: l } = await sol.resolveLaunch(a.launch);
        out.token = { mint, balance: formatUnits(await sol.tokenBalance(wallet, mint), l.decimals) };
        out.quote = { mint: l.quoteMint, symbol: floor.quoteSymbolOf(a.chain, l.quoteMint), balance: formatUnits(await sol.tokenBalance(wallet, l.quoteMint), l.quoteDecimals) };
      }
      return out;
    }
    const evm = floor.evmChain(a.chain);
    const out: Record<string, unknown> = { chain: a.chain, wallet, [evm.row.native]: formatUnits(await evm.balance(wallet, NATIVE), 18) };
    if (a.launch) {
      const ref = await evm.resolveLaunch(a.launch);
      const [tm, qm] = await Promise.all([evm.tokenMeta(ref.token), evm.tokenMeta(ref.quote)]);
      out.token = { address: ref.token, symbol: tm.symbol, balance: formatUnits(await evm.balance(wallet, ref.token), TOKEN_DECIMALS) };
      out.quote = { address: ref.quote, symbol: qm.symbol, balance: formatUnits(await evm.balance(wallet, ref.quote), qm.decimals) };
    }
    return out;
  }));

  server.registerTool("floor_quote", {
    title: "Quote a FLOOR trade",
    description: "Price a buy or a sell against the live launch state, exactly as the program would fill it: expected amount out, the minimum out at the slippage asked, the average price, fees (Solana) and warnings such as a partial fill or graduation. Sends nothing.",
    inputSchema: {
      chain, launch, side: z.enum(["buy", "sell"]),
      amount: z.string().describe('Whole units. buy: the quote coin to spend (e.g. "0.05" SOL). sell: launch tokens (e.g. "1000"), or a percentage of the wallet\'s balance ("50%")'),
      slippageBps, wallet: z.string().optional().describe("The trading wallet, if not this server's"),
    },
    annotations: READ,
  }, run(async (a: { chain: string; launch: string; side: Side; amount: string; slippageBps?: number; wallet?: string }) => floor.view(await floor.quote(a))));

  const trade = (side: Side) => run(async (a: { chain: string; launch: string; amount: string; slippageBps?: number; confirm?: boolean; wallet?: string; recipient?: string }) => {
    if (cfg.trading === "off") throw new Error("trading is off on this server (FLOOR_TRADING=off): use floor_quote");
    const own = floor.walletOf(a.chain);
    const trader = a.wallet ?? own;
    if (!trader) throw new Error("no wallet: configure a key for this chain, or pass wallet to get an unsigned transaction");
    const q = await floor.quote({ ...a, side, wallet: trader });
    floor.checkCap(q);
    const view = floor.view(q);
    const tx = await floor.build(q, trader, a.recipient);
    const canSign = cfg.trading === "live" && own !== null && trader.toLowerCase() === own.toLowerCase();
    if (!canSign) return { status: "unsigned", quote: view, transaction: await floor.unsigned(a.chain, tx, trader), why: cfg.trading !== "live" ? "FLOOR_TRADING is unsigned" : "the wallet is not this server's" };
    if (!a.confirm) return { status: "preview", quote: view, next: `call ${side === "buy" ? "floor_buy" : "floor_sell"} again with the same arguments and confirm: true to sign and send` };
    const sent = await floor.send(a.chain, tx);
    return { status: "sent", quote: view, result: sent };
  });
  const tradeSchema = (side: Side) => ({
    chain, launch,
    amount: z.string().describe(side === "buy" ? 'The quote coin to spend, in whole units (e.g. "0.05" for 0.05 SOL or ETH)' : 'Launch tokens to sell, in whole units (e.g. "1000"), or a percentage of the wallet\'s balance ("50%", "100%")'),
    slippageBps,
    confirm: z.boolean().optional().describe("false or absent: answer a preview and send nothing. true: sign and send (live mode only)"),
    wallet: z.string().optional().describe("Trade for another wallet: answers an unsigned transaction for it to sign"),
    recipient: z.string().optional().describe(side === "buy" ? "Where the tokens go (default: the trader)" : "Where the quote coin goes (default: the trader)"),
  });
  server.registerTool("floor_buy", {
    title: "Buy a FLOOR launch token",
    description: "Buy a launch token with its quote coin. Quotes fresh, checks this server's caps, and builds the transaction. Without confirm it answers a preview; with confirm: true (and a key in live mode) it simulates, signs, sends and waits for confirmation. Without a key it answers an unsigned transaction.",
    inputSchema: tradeSchema("buy"),
    annotations: { destructiveHint: true, openWorldHint: true },
  }, trade("buy"));
  server.registerTool("floor_sell", {
    title: "Sell a FLOOR launch token",
    description: "Sell a launch token back to the program for its quote coin. Same flow as floor_buy: preview, then confirm: true to simulate, sign and send.",
    inputSchema: tradeSchema("sell"),
    annotations: { destructiveHint: true, openWorldHint: true },
  }, trade("sell"));

  const claimTypes = [...new Set([...Object.keys(CLAIM_BITS.solana), ...Object.keys(CLAIM_BITS.evm)])] as [string, ...string[]];
  server.registerTool("floor_claim", {
    title: "Claim FLOOR earnings",
    description: "Claim what a wallet is owed in one quote coin: Holder Fee rewards (holder), trader referral earnings (traderRef), creator fees (creator, creatorRef), Team Slot earnings (teamSlot), Team Buy tokens (teamBuy, shareBought), EVM payouts (payout). The transaction is simulated first, so a claim with nothing owed fails without cost. Same preview / confirm flow as floor_buy.",
    inputSchema: {
      chain,
      quote: z.string().describe('The quote coin the earnings are in: a Solana mint, an EVM token address, or "native" on EVM'),
      launches: z.array(z.string()).min(1).max(25).describe("The launches to claim from (as in launch)"),
      types: z.array(z.enum(claimTypes)).min(1).optional().describe('What to claim. Default ["holder"]'),
      confirm: z.boolean().optional(),
      wallet: z.string().optional().describe("Claim for another wallet: answers an unsigned transaction"),
    },
    annotations: { destructiveHint: false, openWorldHint: true },
  }, run(async (a: { chain: string; quote: string; launches: string[]; types?: string[]; confirm?: boolean; wallet?: string }) => {
    if (cfg.trading === "off") throw new Error("transactions are off on this server (FLOOR_TRADING=off)");
    const own = floor.walletOf(a.chain);
    const wallet = a.wallet ?? own;
    if (!wallet) throw new Error("no wallet: configure a key for this chain, or pass wallet");
    const types = a.types ?? ["holder"];
    const tx = await floor.buildClaim({ chain: a.chain, wallet, quote: a.quote, launches: a.launches, types });
    const summary = { chain: a.chain, wallet, quote: a.quote, launches: a.launches, types };
    if (!(cfg.trading === "live" && own !== null && wallet.toLowerCase() === own.toLowerCase())) return { status: "unsigned", claim: summary, transaction: await floor.unsigned(a.chain, tx, wallet) };
    if (!a.confirm) return { status: "preview", claim: summary, next: "call floor_claim again with confirm: true to sign and send" };
    return { status: "sent", claim: summary, result: await floor.send(a.chain, tx) };
  }));

  server.registerTool("floor_tx_status", {
    title: "Transaction status",
    description: "Whether a transaction landed: a Solana signature or an EVM transaction hash.",
    inputSchema: { chain, id: z.string().describe("The Solana signature or EVM transaction hash") },
    annotations: READ,
  }, run(async (a: { chain: string; id: string }) => (floor.family(a.chain) === "solana" ? floor.solana().txStatus(a.id) : floor.evmChain(a.chain).txStatus(a.id))));
}
