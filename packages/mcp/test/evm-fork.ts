// End-to-end, live mode, against a local fork of Base (no real funds). Start the fork first:
//   anvil --fork-url https://base-rpc.publicnode.com --chain-id 8453 --port 8547
// then: npm run fork -- [launch id, default 1]
// It signs and sends with anvil's first test account: a buy over the cap (refused), a confirm without a preview
// (refused), a preview and its buy, the same confirm again (nothing new sent), a 50% sell (approve, then sell), and a
// claim, checking each answer.
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { toHex } from "viem";
import { mnemonicToAccount } from "viem/accounts";

// anvil's first funded account, from its public test mnemonic (no real funds anywhere)
const hd = mnemonicToAccount("test test test test test test test test test test test junk").getHdKey();
const ANVIL_KEY_0 = toHex(hd.privateKey!);
const rpc = process.env.FLOOR_FORK_RPC ?? "http://127.0.0.1:8547";
const launch = process.argv[2] ?? "1";
const t = new StdioClientTransport({
  command: "node", args: [process.env.FLOOR_MCP_ENTRY ?? "src/index.ts"],
  env: { ...process.env, FLOOR_RPC_BASE: rpc, FLOOR_CHAINS: "base", FLOOR_TRADING: "live", FLOOR_MAX_BUY: "ETH=0.01", FLOOR_EVM_PRIVATE_KEY: ANVIL_KEY_0 } as Record<string, string>,
});
const c = new Client({ name: "fork", version: "0" });
await c.connect(t);
const call = async (name: string, args: Record<string, unknown>): Promise<{ error: boolean; body: any }> => {
  const r = await c.callTool({ name, arguments: args });
  const text = (r.content as { text: string }[])[0].text;
  console.log(`--- ${name} ${JSON.stringify(args)}${r.isError ? " [ERROR]" : ""}\n${text.slice(0, 600)}`);
  return { error: r.isError === true, body: r.isError ? text : JSON.parse(text) };
};
const base = { chain: "base", launch };
const units = (s: string): number => Number(s.split(" ")[0]);

/** A preview, then its confirm. */
const agreed = async (name: string, args: Record<string, unknown>) => {
  const preview = await call(name, args);
  assert.equal(preview.body.status, "preview");
  const confirm = { ...args, confirm: true, previewId: preview.body.previewId };
  return { preview, confirm, sent: await call(name, confirm) };
};
const landed = (r: { body: any }, calls: number): void => {
  assert.equal(r.body.status, "sent");
  assert.deepEqual(r.body.result.sent.map((x: { status: string }) => x.status), Array(calls).fill("success"));
};

const over = await call("floor_buy", { ...base, amount: "0.02" });
assert.ok(over.error && /over this server's cap/.test(over.body));
const blind = await call("floor_buy", { ...base, amount: "0.001", confirm: true });
assert.ok(blind.error && /needs a previewId[\s\S]*Nothing was sent/.test(blind.body));
const before = await call("floor_get_balances", base);
const buy = await agreed("floor_buy", { ...base, amount: "0.001" });
landed(buy.sent, 1);
const mid = await call("floor_get_balances", base);
const got = units(mid.body.token.balance) - units(before.body.token.balance);
assert.ok(got >= units(buy.preview.body.quote.minOut), `bought ${got}, min ${buy.preview.body.quote.minOut}`);
const again = await call("floor_buy", buy.confirm);
assert.match(again.body.note, /nothing new was sent/);
assert.equal((await call("floor_get_balances", base)).body.token.balance, mid.body.token.balance);
const sell = await agreed("floor_sell", { ...base, amount: "50%" });
landed(sell.sent, 2); // approve, then sell
const after = await call("floor_get_balances", base);
assert.ok(units(after.body.token.balance) < units(mid.body.token.balance));
const status = await call("floor_tx_status", { chain: "base", id: sell.sent.body.result.sent[1].hash });
assert.equal(status.body.settled, true);
const claim = await call("floor_claim", { chain: "base", launches: [launch], types: ["holder"] });
assert.ok(["nothing owed", "preview"].includes(claim.body.status));
await c.close();
console.log("\nfork e2e: OK");
