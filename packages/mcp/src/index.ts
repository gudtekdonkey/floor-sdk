#!/usr/bin/env node
// floor-mcp: an MCP server (stdio) for AI agents to read, quote, trade and claim on the FLOOR Program.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { base58Decode } from "@floorlaunchpad/sdk/codec";
import { loadConfig } from "./config.ts";
import { Floor } from "./floor.ts";
import { registerTools } from "./tools.ts";

const INSTRUCTIONS = `FLOOR is a token launchpad where every token trades directly against one program per chain (no pool), and the program's own money buys back every sell at a price floor that only rises.
Start with floor_server_info to see the trading mode and wallets. Amounts are whole units (e.g. "0.05" SOL). A buy spends the launch's quote coin; a sell returns it.
Always floor_quote before trading and tell the user the expected and minimum out. floor_buy / floor_sell answer a preview first; only pass confirm: true when the user has approved that exact trade.
Prices are whole quote per whole token. floorPriceQuote is the price the program bids for the token; null before graduation.`;

const cfg = loadConfig(process.env, base58Decode);
const floor = new Floor(cfg, process.env);
const server = new McpServer({ name: "floor", version: "0.1.0" }, { instructions: INSTRUCTIONS });
registerTools(server, floor);
await server.connect(new StdioServerTransport());
process.stderr.write(`floor-mcp: trading ${cfg.trading}; chains ${floor.infos.filter((c) => c.rpc).map((c) => c.row.name).join(", ")}\n`);
