import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { chainName, loadConfig } from "../src/config.ts";
import { Floor } from "../src/floor.ts";
import type { Owed } from "../src/floor.ts";
import { connect } from "./stand-ins.ts";

/** A stand-in Partner API that records each request and answers { data, meta }. */
async function fakeApi(): Promise<{ base: string; seen: { url: string; auth: string | undefined }[]; close: () => void }> {
  const seen: { url: string; auth: string | undefined }[] = [];
  const srv = createServer((req, res) => {
    seen.push({ url: req.url!, auth: req.headers.authorization });
    if (req.headers.authorization !== "Bearer flr_test_key") {
      res.writeHead(401, { "content-type": "application/json" }).end(JSON.stringify({ error: { code: "invalid_key", message: "The API key is not valid." }, meta: { requestId: "r" } }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: [], meta: { requestId: "r", nextCursor: null } }));
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  return { base: `http://127.0.0.1:${(srv.address() as AddressInfo).port}/api/v1`, seen, close: () => srv.close() };
}

test("chain names: the Partner API's ids resolve to the chain names", () => {
  assert.equal(chainName("sol"), "solana");
  assert.equal(chainName("ETH"), "ethereum");
  assert.equal(chainName("hyper"), "hyperevm");
  assert.equal(chainName("base"), "base");
  const f = new Floor(loadConfig({}), {});
  assert.equal(f.family("sol"), "solana");
  assert.equal(f.name("arb"), "arbitrum");
});

test("tools: every tool is listed, reads are marked read-only", async () => {
  const c = await connect({});
  const tools = (await c.client.listTools()).tools;
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    "floor_buy", "floor_chains", "floor_claim", "floor_get_balances", "floor_get_candles", "floor_get_holders", "floor_get_launch",
    "floor_get_owed", "floor_get_trades", "floor_list_launches", "floor_quote", "floor_sell", "floor_server_info", "floor_tx_status",
  ]);
  for (const t of tools) assert.equal(t.annotations?.readOnlyHint === true, !["floor_buy", "floor_sell", "floor_claim"].includes(t.name), t.name);
  const chains = (await c.call("floor_chains", { chain: "eth" })).body;
  assert.equal(chains.length, 1);
  assert.equal(chains[0].chain, "ethereum");
  assert.equal(chains[0].partnerId, "eth");
  await c.close();
});

test("tools: the words an agent reads", async () => {
  const c = await connect({});
  const tools = (await c.client.listTools()).tools;
  assert.doesNotMatch(JSON.stringify(tools) + readFileSync(new URL("../src/index.ts", import.meta.url), "utf8"), /graduat|guarantee|only rises|never falls/i);
  for (const name of ["floor_list_launches", "floor_get_launch"]) assert.match(tools.find((t) => t.name === name)!.description!, /written by whoever launched the token, a stranger/);
  for (const name of ["floor_buy", "floor_sell", "floor_claim"]) {
    const t = tools.find((x) => x.name === name)!;
    assert.equal(t.annotations?.destructiveHint, true); // so a client asks before it calls
    assert.ok("previewId" in t.inputSchema.properties!);
  }
  const list = await c.call("floor_list_launches", { chain: "solana", status: "accumulation" });
  assert.match(list.text, /need the Partner API/); // not answered as if the filter had been used
  await c.close();
});

test("README: every tool and every setting stands in it, and none that is not there", async () => {
  const read = (path: string): string => readFileSync(new URL(path, import.meta.url), "utf8");
  const readme = read("../README.md");
  const names = (text: string, re: RegExp): string[] => [...new Set(text.match(re))].sort();
  const c = await connect({});
  assert.deepEqual(names(readme, /\bfloor_[a-z_]+/g), (await c.client.listTools()).tools.map((t) => t.name).sort());
  await c.close();
  const settings = names(read("../src/config.ts"), /"FLOOR_[A-Z_]+"/g).map((x) => x.slice(1, -1));
  assert.deepEqual(names(readme, /\bFLOOR_[A-Z_]+/g).filter((x) => !x.startsWith("FLOOR_RPC_") && x !== "FLOOR_MCP_ENTRY"), settings);
  assert.doesNotMatch(readme, /graduat/i);
  const pkg = JSON.parse(read("../package.json"));
  for (const v of Object.values(pkg.dependencies)) assert.match(v as string, /^\d+\.\d+\.\d+$/); // exact: no surprise release next to a key
  assert.ok(readme.includes(`npx -y ${pkg.name}@${pkg.version}`));
});

test("tools: Partner API tools say how to get a key, and send no request without one", async () => {
  const c = await connect({});
  const r = await c.call("floor_get_trades", { chain: "base", launch: "0x15eD254948832A516D91a8eDE7758DD9F0F69b3c" });
  assert.equal(r.error, true);
  assert.match(r.text, /FLOOR_API_KEY/);
  await c.close();
});

test("partner API: Bearer key, the API's chain ids, and a cursor sent alone", async () => {
  const api = await fakeApi();
  try {
    const c = await connect({ FLOOR_API_KEY: "flr_test_key", FLOOR_API_BASE: api.base });
    await c.call("floor_list_launches", { chain: "hyperevm", sort: "mcap", status: "accumulation" });
    await c.call("floor_list_launches", { chain: "hyperevm", sort: "mcap", cursor: "fp_abc" });
    await c.call("floor_get_holders", { chain: "ethereum", launch: "0x15eD254948832A516D91a8eDE7758DD9F0F69b3c", limit: 5 });
    await c.call("floor_get_candles", { chain: "arb", launch: "0x15eD254948832A516D91a8eDE7758DD9F0F69b3c", bucket: "300" });
    assert.deepEqual(api.seen.map((s) => s.url), [
      "/api/v1/launches?sort=mcap&status=accumulation&chain=hyper",
      "/api/v1/launches?cursor=fp_abc",
      "/api/v1/launches/eth/0x15eD254948832A516D91a8eDE7758DD9F0F69b3c/holders?limit=5",
      "/api/v1/launches/arb/0x15eD254948832A516D91a8eDE7758DD9F0F69b3c/candles?bucket=300",
    ]);
    assert.ok(api.seen.every((s) => s.auth === "Bearer flr_test_key"));
    await c.close();

    const bad = await connect({ FLOOR_API_KEY: "flr_wrong", FLOOR_API_BASE: api.base });
    const r = await bad.call("floor_list_launches", {});
    assert.equal(r.error, true);
    assert.match(r.text, /401 invalid_key: The API key is not valid/);
    await bad.close();
  } finally {
    api.close();
  }
});

test("claim: types with nothing owed are dropped, and only launches owing a claimed type are sent", async () => {
  const f = new Floor(loadConfig({}), {});
  const zero = { creator: 0n, creatorRef: 0n, teamSlot: 0n, holder: 0n, teamBuy: 0n, shareBought: 0n };
  const o: Owed = {
    chain: "base", family: "evm", wallet: "0x1111111111111111111111111111111111111111", quote: "0x0000000000000000000000000000000000000000", quoteSymbol: "ETH", quoteDecimals: 18,
    quoteTypes: { creator: 0n, creatorRef: 0n, teamSlot: 0n, holder: 5n, traderRef: 7n, payout: 0n },
    launches: [
      { launch: "1", key: 1n, tokenDecimals: 18, owed: { ...zero } },
      { launch: "2", key: 2n, tokenDecimals: 18, owed: { ...zero, holder: 5n } },
      { launch: "3", key: 3n, tokenDecimals: 18, owed: { ...zero, teamBuy: 10n ** 12n } },
    ],
  };
  assert.deepEqual(f.owedTypes(o), ["holder", "traderRef", "teamBuy"]);
  const v = f.owedView(o) as { inQuote: Record<string, string> };
  assert.equal(v.inQuote.traderRef, "0.000000000000000007 ETH");
  const evm = f.evmChain("base");
  const ids = (tx: { calls: { data: string }[] }): string => tx.calls[0].data;
  const holderOnly = await f.buildClaim(o, ["holder"]);
  const refOnly = await f.buildClaim(o, ["traderRef"]);
  assert.equal(holderOnly.family, "evm");
  // the holder claim carries launch 2 only; a quote-level claim keeps the first launch
  assert.equal(ids(holderOnly as never), (await evm.client.claim({ wallet: o.wallet, types: 512, quote: o.quote, launches: [2n] })).calls[0].data);
  assert.equal(ids(refOnly as never), (await evm.client.claim({ wallet: o.wallet, types: 8, quote: o.quote, launches: [1n] })).calls[0].data);
});
