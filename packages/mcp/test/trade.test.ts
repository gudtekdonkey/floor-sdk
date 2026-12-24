// What a trade may and may not do, through the tools, against stand-in RPCs.

import { test } from "node:test";
import assert from "node:assert/strict";
import { recoverTransactionAddress } from "viem";
import { base58Encode } from "@floorlaunchpad/sdk/codec";
import { BSC_AMM, BSC_TOKEN, LAUNCH, MINT, connect, evmRpc, evmWallet, solanaRpc, solanaWallet } from "./stand-ins.ts";
import type { EvmState, SolanaState } from "./stand-ins.ts";

const SOL = { chain: "solana", launch: MINT };
const BSC = { chain: "bsc", launch: "2" };

/** A live server on a stand-in Solana RPC. */
async function solana(state: Partial<SolanaState> = {}, env: Record<string, string> = {}, waitMs?: number) {
  const wallet = solanaWallet();
  const s: SolanaState = { wallet, tokens: 1_000_000_000n, ...state }; // 1000 tokens
  const rpc = await solanaRpc(s);
  const m = await connect({ FLOOR_RPC_SOLANA: rpc.url, FLOOR_SOLANA_PRIVATE_KEY: wallet.secret, FLOOR_TRADING: "live", FLOOR_MAX_BUY: "SOL=0.25", ...env }, waitMs);
  return { wallet, s, rpc, ...m, close: async () => (await m.close(), rpc.close()) };
}
/** A live server on a stand-in BNB Chain RPC. */
async function bsc(state: EvmState = {}, env: Record<string, string> = {}, waitMs?: number) {
  const wallet = evmWallet();
  const s: EvmState = { tokens: 1000n * 10n ** 18n, allowance: 10n ** 40n, ...state };
  const rpc = await evmRpc(s);
  const m = await connect({ FLOOR_RPC_BSC: rpc.url, FLOOR_EVM_PRIVATE_KEY: wallet.key, FLOOR_TRADING: "live", FLOOR_MAX_BUY: "BNB=0.01", ...env }, waitMs);
  return { wallet, s, rpc, ...m, close: async () => (await m.close(), rpc.close()) };
}

test("a key alone signs nothing: the server answers unsigned transactions", async () => {
  const t = await solana({}, { FLOOR_TRADING: "", FLOOR_MAX_BUY: "" });
  const info = await t.call("floor_server_info");
  assert.equal(info.body.trading, "unsigned");
  assert.equal(info.body.wallets.solana, t.wallet.address);
  const r = await t.call("floor_buy", { ...SOL, amount: "1", confirm: true });
  assert.equal(r.body.status, "unsigned");
  assert.equal(r.body.simulation, "passed");
  assert.equal(t.rpc.signature(Buffer.from(r.body.transaction.transactionBase64, "base64")), "none");
  assert.equal(t.rpc.sent.length, 0);
  await t.close();
});

test("live without FLOOR_MAX_BUY: buys are refused, sells are not", async () => {
  const t = await solana({}, { FLOOR_MAX_BUY: "" });
  const buy = await t.call("floor_buy", { ...SOL, amount: "0.000001" });
  assert.match(buy.text, /live buys need a cap[\s\S]*FLOOR_MAX_BUY/);
  assert.equal((await t.call("floor_sell", { ...SOL, amount: "1" })).body.status, "preview");
  await t.close();
  const none = await solana({}, { FLOOR_MAX_BUY: "none" });
  assert.equal((await none.call("floor_buy", { ...SOL, amount: "4" })).body.status, "preview");
  await none.close();
});

test("confirm needs the previewId of a preview, and one preview is one send", async () => {
  const t = await solana();
  for (const [name, a] of [["floor_buy", { ...SOL, amount: "0.1" }], ["floor_sell", { ...SOL, amount: "100%" }], ["floor_claim", { chain: "solana", launches: [MINT] }]] as const) {
    assert.match((await t.call(name, { ...a, confirm: true })).text, /needs a previewId[\s\S]*Nothing was sent/);
    assert.match((await t.call(name, { ...a, confirm: true, previewId: "aaaaaaaa" })).text, /Nothing was sent/);
  }
  const p = await t.call("floor_buy", { ...SOL, amount: "0.1" });
  assert.equal(p.body.status, "preview");
  assert.equal(t.rpc.sent.length, 0);
  assert.match((await t.call("floor_sell", { ...SOL, amount: "0.1", confirm: true, previewId: p.body.previewId })).text, /Nothing was sent/); // a buy's preview is no sell's
  const again = { ...SOL, amount: "0.1", confirm: true, previewId: p.body.previewId };
  const [a, b] = await Promise.all([t.call("floor_buy", again), t.call("floor_buy", again)]);
  const c = await t.call("floor_buy", again);
  assert.equal(a.body.status, "sent");
  for (const x of [b, c]) {
    assert.equal(x.body.result.signature, a.body.result.signature);
    assert.match(x.body.note, /already used[\s\S]*nothing new was sent/);
  }
  assert.equal(t.rpc.sent.length, 1);
  await t.close();
});

test("a confirm that is not what the preview showed sends nothing", async () => {
  const t = await solana({}, { FLOOR_RECIPIENTS: "FBSYEcQAVDoJn2bD8pGeaHY9DwwmBMW2nr9VgJFNea9V" });
  const p = await t.call("floor_buy", { ...SOL, amount: "0.1" });
  const base = { ...SOL, amount: "0.1", confirm: true, previewId: p.body.previewId };
  for (const [what, over] of Object.entries({ amount: { amount: "0.2" }, launch: { launch: t.wallet.address }, slippageBps: { slippageBps: 500 }, minOut: { minOut: "1" }, recipient: { recipient: "FBSYEcQAVDoJn2bD8pGeaHY9DwwmBMW2nr9VgJFNea9V" } })) {
    assert.match((await t.call("floor_buy", { ...base, ...over })).text, new RegExp(`${what} is not what preview [\\s\\S]*Nothing was sent`));
  }
  assert.equal(t.rpc.sent.length, 0);
  // the same trade in the preview's own words goes through
  const same = await t.call("floor_buy", { ...base, launch: LAUNCH, amount: "0.10", slippageBps: 100, minOut: p.body.quote.minOut.split(" ")[0], recipient: t.wallet.address });
  assert.equal(same.body.status, "sent");
  await t.close();
});

test("a percentage is worked out once: the confirm sells what the preview showed", async () => {
  const t = await solana();
  const p = await t.call("floor_sell", { ...SOL, amount: "50%" });
  assert.equal(p.body.quote.amountIn, "500 tokens");
  t.s.tokens = 1_000_000_000_000n; // the wallet has received a million since
  const c = await t.call("floor_sell", { ...SOL, amount: "50%", confirm: true, previewId: p.body.previewId });
  assert.equal(c.body.status, "sent");
  assert.equal(c.body.quote.amountIn, "500 tokens");
  await t.close();
});

test("a percentage never rounds up", async () => {
  const t = await solana({ tokens: 1_000_000_000_000n });
  const q = (amount: string) => t.call("floor_quote", { ...SOL, side: "sell", amount });
  assert.equal((await q("33.339%")).body.amountIn, "333390 tokens");
  assert.equal((await q("0.001%")).body.amountIn, "10 tokens");
  assert.match((await q("100.001%")).text, /at most 100%/);
  await t.close();
});

test("a live trade pays to the server's own wallet, or to an address its owner listed", async () => {
  const friend = solanaWallet().address;
  const stranger = solanaWallet().address;
  const t = await solana({}, { FLOOR_RECIPIENTS: friend });
  for (const [name, amount] of [["floor_sell", "100%"], ["floor_buy", "0.1"]] as const) {
    assert.match((await t.call(name, { ...SOL, amount, recipient: stranger })).text, /not in FLOOR_RECIPIENTS: refused/);
    assert.equal((await t.call(name, { ...SOL, amount, recipient: friend })).body.quote.recipient, friend);
  }
  await t.close();
  const u = await solana({}, { FLOOR_TRADING: "unsigned" });
  assert.equal((await u.call("floor_sell", { ...SOL, amount: "100%", recipient: stranger })).body.status, "unsigned"); // the wallet's owner signs it
  await u.close();
});

test("a coin, a program or a dead address is no recipient, and a mistyped address no wallet", async () => {
  const t = await solana({}, { FLOOR_TRADING: "unsigned" });
  for (const recipient of [MINT, LAUNCH, "So11111111111111111111111111111111111111112", "GUhcaRccPyjdXtXmRWWopvsERfTEweqSS1Sa1FsFLooR", "1nc1nerator11111111111111111111111111111111", "11111111111111111111111111111111"]) {
    assert.match((await t.call("floor_sell", { ...SOL, amount: "1", recipient })).text, /not a wallet|nobody holds/, recipient);
  }
  await t.close();
  const e = await bsc({}, { FLOOR_TRADING: "unsigned" });
  const typo = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAee"; // one digit off its checksum
  for (const recipient of [BSC_TOKEN, BSC_AMM, "0x0000000000000000000000000000000000000000", "0x000000000000000000000000000000000000dEaD", typo]) {
    assert.match((await e.call("floor_buy", { ...BSC, amount: "0.01", recipient })).text, /not a wallet|nobody holds|checksum/, recipient);
  }
  for (const wallet of [typo, "bob"]) for (const name of ["floor_buy", "floor_quote", "floor_get_balances"]) {
    assert.match((await e.call(name, { ...BSC, amount: "0.01", side: "buy", wallet })).text, /checksum/, name);
  }
  await e.close();
});

test("the RPC is never given a signature before the send, and one trade gets one signature", async () => {
  const failing = await solana({ simErr: { InstructionError: [0, { Custom: 1 }] }, logs: ["Program 11111111111111111111111111111111 failed: custom program error: 0x1"] });
  const f = await failing.call("floor_buy", { ...SOL, amount: "0.1" });
  assert.match(f.body.simulation, /failed[\s\S]*too little SOL/); // the preview says so already
  const sent = await failing.call("floor_buy", { ...SOL, amount: "0.1", confirm: true, previewId: f.body.previewId });
  assert.match(sent.text, /simulation failed/);
  assert.equal(failing.rpc.sent.length, 0);
  assert.ok(failing.rpc.simulated.length > 1 && failing.rpc.simulated.every((w) => failing.rpc.signature(w) === "none"));
  await failing.close();
  const t = await solana({}, { FLOOR_SOLANA_PRIORITY_FEE: "1000" });
  const p = await t.call("floor_buy", { ...SOL, amount: "0.1" });
  await t.call("floor_buy", { ...SOL, amount: "0.1", confirm: true, previewId: p.body.previewId });
  assert.ok(t.rpc.simulated.every((w) => t.rpc.signature(w) === "none"));
  assert.deepEqual(t.rpc.sent.map(t.rpc.signature), ["valid"]);
  await t.close();
});

test("solana: after a send whose end was not seen, a trade like it waits until the chain settled the first", async () => {
  const t = await solana({ seen: null, send: "refuse" }, {}, 1500);
  const p = await t.call("floor_buy", { ...SOL, amount: "0.1" });
  const c = await t.call("floor_buy", { ...SOL, amount: "0.1", confirm: true, previewId: p.body.previewId });
  assert.match(c.body.status, /sent, not confirmed/);
  assert.match(c.body.result.note, /do not send this trade again/);
  const signature = c.body.result.signature;
  assert.equal(signature, base58Encode(new Uint8Array(t.rpc.sent[0].subarray(1, 65))));
  const again = await t.call("floor_buy", { ...SOL, amount: "0.2" });
  assert.ok(again.error && again.text.includes(signature), again.text);
  assert.equal((await t.call("floor_sell", { ...SOL, amount: "1" })).body.status, "preview"); // another trade is free
  const open = await t.call("floor_tx_status", { chain: "solana", id: signature });
  assert.equal(open.body.settled, false);
  assert.match(open.body.note, /can still land until block height 100/);
  t.s.height = 101; // its last block is final, and it is in none
  const over = await t.call("floor_tx_status", { chain: "solana", id: signature });
  assert.equal(over.body.status, "expired");
  assert.equal(over.body.settled, true);
  assert.equal((await t.call("floor_buy", { ...SOL, amount: "0.2" })).body.status, "preview");
  assert.equal(t.rpc.sent.length, 1);
  await t.close();
});

test("evm: when the answer to a send is lost, the hash is named and nothing like it is sent again", async () => {
  for (const send of ["502", "hang"] as const) {
    const t = await bsc({ send, noReceiptFrom: 0 }, {}, send === "hang" ? 9_500 : 2_500);
    const p = await t.call("floor_buy", { ...BSC, amount: "0.01" });
    assert.equal(p.body?.status, "preview", p.text);
    const c = await t.call("floor_buy", { ...BSC, amount: "0.01", confirm: true, previewId: p.body.previewId });
    assert.match(c.body?.status ?? c.text, /sent, not confirmed/);
    const hash = c.body.result.sent[0].hash;
    assert.match(hash, /^0x[0-9a-f]{64}$/);
    assert.match(c.body.result.note, /do not send this trade again/);
    const again = await t.call("floor_buy", { ...BSC, amount: "0.01" });
    assert.ok(again.error && again.text.includes(hash), again.text);
    assert.equal(t.rpc.raw.length, 1);
    t.s.noReceiptFrom = undefined; // it landed after all
    assert.equal((await t.call("floor_tx_status", { chain: "bsc", id: hash })).body.settled, true);
    assert.equal((await t.call("floor_buy", { ...BSC, amount: "0.01" })).body.status, "preview");
    await t.close();
  }
});

test("evm: a send that the node refused is an error, and nothing waits for it", async () => {
  const t = await bsc({ send: "refuse" });
  const p = await t.call("floor_buy", { ...BSC, amount: "0.01" });
  const c = await t.call("floor_buy", { ...BSC, amount: "0.01", confirm: true, previewId: p.body.previewId });
  assert.ok(c.error);
  assert.match(c.text, /was not sent[\s\S]*insufficient funds/);
  assert.equal((await t.call("floor_buy", { ...BSC, amount: "0.01" })).body.status, "preview");
  await t.close();
});

test("evm: a sell approves the exact amount, then sells, both signed by the wallet for this chain", async () => {
  const t = await bsc({ allowance: 0n });
  const p = await t.call("floor_sell", { ...BSC, amount: "100%" });
  assert.match(p.body.simulation, /first call \(an approve\) passed/);
  const c = await t.call("floor_sell", { ...BSC, amount: "100%", confirm: true, previewId: p.body.previewId });
  assert.equal(c.body?.status, "sent", c.text);
  assert.deepEqual(c.body.result.sent.map((x: { status: string }) => x.status), ["success", "success"]);
  const [approve, sell] = t.rpc.txs();
  assert.equal(approve.to?.toLowerCase(), BSC_TOKEN.toLowerCase());
  assert.equal(BigInt(`0x${approve.data!.slice(-64)}`), 1000n * 10n ** 18n);
  assert.equal(sell.to?.toLowerCase(), BSC_AMM.toLowerCase());
  assert.ok(approve.chainId === 56 && sell.chainId === 56 && !approve.nonce && sell.nonce === 1);
  assert.equal(await recoverTransactionAddress({ serializedTransaction: t.rpc.raw[1] as never }), t.wallet.address);
  await t.close();
});

test("evm: when the approve lands too late, the sell is not sent and the answer says so", async () => {
  const t = await bsc({ allowance: 0n, noReceiptFrom: 0 }, {}, 2_500);
  const p = await t.call("floor_sell", { ...BSC, amount: "100%" });
  const c = await t.call("floor_sell", { ...BSC, amount: "100%", confirm: true, previewId: p.body.previewId });
  assert.match(c.body.status, /not confirmed/);
  assert.match(c.body.result.note, /calls after it were not sent/);
  assert.equal(t.rpc.raw.length, 1);
  await t.close();
});

test("a slow RPC: nothing is sent late, and the answer comes in time", async () => {
  const t = await solana();
  const p = await t.call("floor_buy", { ...SOL, amount: "0.1" });
  t.s.slowMs = 200; // each read
  t.floor.waitMs = 1_000;
  const started = Date.now();
  const c = await t.call("floor_buy", { ...SOL, amount: "0.1", confirm: true, previewId: p.body.previewId });
  assert.match(c.text, /too slow[\s\S]*nothing was sent/);
  assert.ok(Date.now() - started < 1_000);
  await new Promise((r) => setTimeout(r, 1_500));
  assert.equal(t.rpc.sent.length, 0);
  await t.close();
  const e = await bsc();
  const q = await e.call("floor_buy", { ...BSC, amount: "0.01" });
  e.s.hang = true;
  e.floor.waitMs = 1_000;
  assert.match((await e.call("floor_buy", { ...BSC, amount: "0.01", confirm: true, previewId: q.body.previewId })).text, /too slow[\s\S]*nothing was sent/);
  assert.match((await e.call("floor_get_launch", BSC)).text, /too slow/);
  assert.equal(e.rpc.raw.length, 0);
  await e.close();
});

test("caps hold at the preview: the amount, and a coin without a cap", async () => {
  const t = await solana();
  assert.match((await t.call("floor_buy", { ...SOL, amount: "0.250000001" })).text, /over this server's cap of 0.25/);
  assert.equal((await t.call("floor_buy", { ...SOL, amount: "0.25" })).body.status, "preview");
  await t.close();
  const e = await bsc({}, { FLOOR_MAX_BUY: "ETH=1" });
  assert.match((await e.call("floor_buy", { ...BSC, amount: "0.01" })).text, /no FLOOR_MAX_BUY cap for BNB/);
  await e.close();
});

test("the RPC does not decide what a quote coin is: FLOOR's list does", async () => {
  const t = await solana({ launch: (l) => (l.quoteDecimals = 6) }); // "0.25 SOL" would then count as 0.00025
  assert.match((await t.call("floor_buy", { ...SOL, amount: "0.25" })).text, /SOL has 6 decimals, it has 9/);
  await t.close();
  const stranger = solanaWallet().address;
  const u = await solana({ launch: (l) => (l.quoteMint = stranger) });
  assert.match((await u.call("floor_get_launch", SOL)).text, new RegExp(`"quoteSymbol": null`));
  await u.close();
  const e = await bsc();
  const usdc = e.floor.infos.find((c) => c.row.name === "bsc")!.row.quotes.find((q) => q.symbol === "USDC")!;
  assert.deepEqual(await e.floor.evmChain("bsc").quoteCoin(usdc.address.toLowerCase()), { symbol: "USDC", decimals: usdc.decimals, listed: true });
  await e.close();
});

test("FLOOR_MAX_PRICE_IMPACT_BPS refuses, and a high price impact is always a warning", async () => {
  const t = await solana({}, { FLOOR_MAX_BUY: "none" });
  const q = await t.call("floor_quote", { ...SOL, side: "buy", amount: "30" });
  assert.equal(q.body.priceImpactBps, 1586);
  assert.match(q.body.warnings.join(), /against itself by 15.86%/);
  await t.close();
  const u = await solana({}, { FLOOR_MAX_BUY: "none", FLOOR_MAX_PRICE_IMPACT_BPS: "100" });
  assert.match((await u.call("floor_buy", { ...SOL, amount: "30" })).text, /price impact of this trade is 1586 bps: over/);
  assert.equal((await u.call("floor_buy", { ...SOL, amount: "0.1" })).body.status, "preview");
  await u.close();
});

test("evm: a network fee over FLOOR_MAX_NETWORK_FEE is not signed", async () => {
  const t = await bsc({ priorityFee: 10n ** 13n }); // 200,000 gas at 10,000 gwei
  const p = await t.call("floor_buy", { ...BSC, amount: "0.01" });
  const c = await t.call("floor_buy", { ...BSC, amount: "0.01", confirm: true, previewId: p.body.previewId });
  assert.match(c.text, /was not sent[\s\S]*network fee could be 2.4\S* BNB, over this server's limit of 0.05/);
  assert.equal(t.rpc.raw.length, 0);
  await t.close();
});

test("evm: an RPC of another chain is refused", async () => {
  const t = await bsc({ chainId: 97 });
  assert.match((await t.call("floor_get_launch", BSC)).text, /FLOOR_RPC_BSC is an RPC of chain 97, not of bsc \(56\)/);
  await t.close();
});

test("evm: a sell that fills in part says so, and prices only what is sold", async () => {
  const t = await bsc({ tokens: 5_000_000n * 10n ** 18n });
  const q = await t.call("floor_quote", { ...BSC, side: "sell", amount: "100%" });
  assert.match(q.body.warnings.join(), /only part of the sell fills: 317848.075679 tokens are not sold/);
  assert.equal(q.body.averagePriceQuote, "0.000000183629"); // what a small sell gets too
  assert.equal((await t.call("floor_quote", { ...BSC, side: "sell", amount: "1000" })).body.warnings.length, 0);
  await t.close();
});

test("solana: rounding dust is no partial fill, an unfilled sell is", async () => {
  const t = await solana();
  assert.deepEqual((await t.call("floor_quote", { ...SOL, side: "buy", amount: "0.050000007" })).body.warnings, []); // 3 lamports come back
  assert.match((await t.call("floor_quote", { ...SOL, side: "sell", amount: "400000000" })).body.warnings.join(), /only part of the sell fills: 232748961.995067 tokens/);
  await t.close();
});

test("unsigned: a transaction that would fail is answered with the reason", async () => {
  const t = await bsc({ estimateError: "insufficient funds for transfer" }, { FLOOR_TRADING: "unsigned" });
  const r = await t.call("floor_buy", { ...BSC, amount: "0.01" });
  assert.equal(r.body.status, "unsigned");
  assert.match(r.body.simulation, /^failed[\s\S]*too little of the native coin/);
  await t.close();
});

test("claim: a preview, then one send of what it showed", async () => {
  const t = await solana({});
  t.s.launch = (l) => Object.assign(l, { creator: t.wallet.address, creatorOwed: 123_000_000n });
  const a = { chain: "solana", launches: [MINT] };
  const p = await t.call("floor_claim", a);
  assert.equal(p.body?.status, "preview", p.text);
  assert.equal(p.body.claim.inQuote.creator, "0.123 SOL");
  assert.deepEqual(p.body.claim.claiming, ["creator"]);
  assert.match((await t.call("floor_claim", { ...a, types: ["holder"], confirm: true, previewId: p.body.previewId })).text, /types is not what preview/);
  assert.equal(t.rpc.sent.length, 0);
  const c = await t.call("floor_claim", { ...a, confirm: true, previewId: p.body.previewId });
  assert.equal(c.body.status, "sent");
  assert.deepEqual(t.rpc.sent.map(t.rpc.signature), ["valid"]);
  await t.close();
  const none = await solana();
  assert.equal((await none.call("floor_claim", a)).body.status, "nothing owed");
  await none.close();
});
