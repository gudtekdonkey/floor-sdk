import { test } from "node:test";
import assert from "node:assert/strict";
import { verify, createPublicKey } from "node:crypto";
import { base58Encode } from "@floorlaunchpad/sdk/codec";
import { loadConfig, partnerChainId } from "../src/config.ts";
import { Floor } from "../src/floor.ts";
import type { Quoted } from "../src/floor.ts";
import { SolanaChain } from "../src/solana.ts";
import { solanaWallet } from "./stand-ins.ts";

test("config: nothing is signed unless FLOOR_TRADING says live, key or not", () => {
  const k = solanaWallet();
  assert.equal(loadConfig({}).trading, "unsigned");
  assert.equal(loadConfig({ FLOOR_SOLANA_PRIVATE_KEY: JSON.stringify([...k.bytes]) }).trading, "unsigned");
  assert.equal(loadConfig({ FLOOR_SOLANA_PRIVATE_KEY: k.secret, FLOOR_TRADING: "Live" }).trading, "live");
  assert.deepEqual(loadConfig({ FLOOR_SOLANA_PRIVATE_KEY: ` ${k.secret}\n` }).solanaSecretKey, k.bytes);
});

test("config: a blank variable is a variable that is not set", () => {
  const blank = Object.fromEntries(["FLOOR_API_KEY", "FLOOR_API_BASE", "FLOOR_EVM_PRIVATE_KEY", "FLOOR_SOLANA_PRIVATE_KEY", "FLOOR_TRADING", "FLOOR_MAX_BUY", "FLOOR_CHAINS", "FLOOR_MAX_SLIPPAGE_BPS", "FLOOR_RPC_BASE"].map((k) => [k, " "]));
  assert.deepEqual(loadConfig(blank), loadConfig({}));
  assert.equal(new Floor(loadConfig(blank), blank).infos.find((c) => c.row.name === "base")?.rpc, "https://mainnet.base.org");
});

test("config: refuses malformed keys, modes, caps and names", () => {
  for (const [env, why] of [
    [{ FLOOR_EVM_PRIVATE_KEY: "0x1234" }, /64 hex/],
    [{ FLOOR_SOLANA_PRIVATE_KEY: "[1,2,3]" }, /64 bytes/],
    [{ FLOOR_TRADING: "yolo" }, /off, unsigned or live/],
    [{ FLOOR_MAX_BUY: "SOL" }, /COIN=amount/],
    [{ FLOOR_MAX_SLIPPAGE_BPS: "20000" }, /0 to 10000/],
    [{ FLOOR_CHAINS: "solana,bsae" }, /entry 2 is not one of solana/],
    [{ FLOOR_RECIPIENTS: "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAee" }, /entry 1 is not a Solana address/],
  ] as [Record<string, string>, RegExp][]) assert.throws(() => loadConfig(env), why);
  assert.deepEqual(loadConfig({ FLOOR_MAX_BUY: "sol=1, ETH=0.05" }).maxBuy, { SOL: "1", ETH: "0.05" });
  assert.equal(loadConfig({}).maxBuy, null);
  assert.equal(loadConfig({ FLOOR_MAX_BUY: "None" }).maxBuy, "none");
});

test("config: the API key and every RPC go over https, but for this computer", () => {
  for (const name of ["FLOOR_API_BASE", "FLOOR_RPC_BASE", "FLOOR_RPC_SOLANA"]) {
    for (const bad of ["http://example.com", "ftp://example.com", "example.com", "http://localhost.example.com"]) assert.throws(() => loadConfig({ [name]: bad }), new RegExp(`${name}: want an https`), bad);
    for (const good of ["https://example.com/x", "http://localhost:8545", "http://127.0.0.1:8545", "http://[::1]:8545"]) loadConfig({ [name]: good });
  }
});

test("config: FLOOR_CHAINS limits the chains", () => {
  const f = new Floor(loadConfig({ FLOOR_CHAINS: "solana,base" }), { FLOOR_CHAINS: "solana,base" });
  assert.deepEqual(f.infos.map((c) => c.row.name), ["solana", "base"]);
  assert.throws(() => f.family("ethereum"), /not enabled/);
  assert.throws(() => f.family("nowhere"), /unknown chain/);
});

test("solana key: the address is derived, and a wrong public half is refused", () => {
  const k = solanaWallet();
  assert.equal(new SolanaChain("http://localhost:1", k.bytes, 0n).wallet, k.address);
  const bad = k.bytes.slice();
  bad[40] ^= 1;
  assert.throws(() => new SolanaChain("http://localhost:1", bad, 0n), /does not match/);
});

test("solana wire format: one signature then the message, signature verifies", () => {
  const k = solanaWallet();
  const s = new SolanaChain("http://localhost:1", k.bytes, 0n);
  const message = Uint8Array.from([0x80, 1, 0, 0, 7, 7, 7]);
  const unsigned = Buffer.from(s.serialize(message, null), "base64");
  assert.equal(unsigned[0], 1);
  assert.ok(unsigned.subarray(1, 65).every((b) => b === 0));
  assert.deepEqual(new Uint8Array(unsigned.subarray(65)), message);
  assert.throws(() => s.serialize(Uint8Array.from([0x80, 2, 0, 0]), null), /2 signers/);
  const signed = Buffer.from(s.serialize(message, s.signMessage(message)), "base64");
  const pub = createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(k.bytes.slice(32))]), format: "der", type: "spki" });
  assert.ok(verify(null, message, pub, signed.subarray(1, 65)));
});

const quoted = (over: Partial<Quoted>): Quoted => ({
  chain: "solana", side: "buy", launch: "L", token: "T", text: { name: null, symbol: null }, quote: "Q", quoteSymbol: "SOL", quoteDecimals: 9, tokenDecimals: 6,
  amountIn: 1_000_000_000n, amountOut: 1n, minOut: 1n, slippageBps: 100, refund: 0n, endsBonding: false, fees: null, priceImpactBps: null,
  priceAfterQuote: null, warnings: [], key: "T", ...over,
});

test("caps: a buy over its quote coin's cap, or in a coin without a cap, is refused", () => {
  const f = new Floor(loadConfig({ FLOOR_MAX_BUY: "SOL=1,USDC=50" }), {});
  f.checkLimits(quoted({ amountIn: 1_000_000_000n }));
  assert.throws(() => f.checkLimits(quoted({ amountIn: 1_000_000_001n })), /over this server's cap of 1/);
  assert.throws(() => f.checkLimits(quoted({ quoteSymbol: "BONK", quoteDecimals: 5 })), /no FLOOR_MAX_BUY cap for BONK/);
  // A coin off FLOOR's list goes by its address: a cap for USDC is no cap for a stranger's coin of that name.
  const coin = "0x00000000000000000000000000000000C0FFee01";
  assert.throws(() => f.checkLimits(quoted({ quote: coin, quoteSymbol: coin, quoteDecimals: 6 })), /no FLOOR_MAX_BUY cap for 0x/);
  new Floor(loadConfig({ FLOOR_MAX_BUY: `${coin}=2` }), {}).checkLimits(quoted({ quote: coin.toLowerCase(), quoteSymbol: coin.toLowerCase(), amountIn: 2_000_000_000n }));
  f.checkLimits(quoted({ side: "sell", amountIn: 10n ** 30n })); // sells are not capped
  new Floor(loadConfig({}), {}).checkLimits(quoted({ amountIn: 10n ** 30n })); // no caps set
});

test("slippage: capped by FLOOR_MAX_SLIPPAGE_BPS", () => {
  const f = new Floor(loadConfig({ FLOOR_MAX_SLIPPAGE_BPS: "300" }), {});
  assert.equal(f.slippage(undefined), 100);
  assert.equal(f.slippage(300), 300);
  assert.throws(() => f.slippage(301), /over this server's limit/);
  assert.throws(() => f.slippage(1.5), /whole number/);
});

test("claim types map to the program's bits per family", () => {
  const f = new Floor(loadConfig({}), {});
  assert.equal(f.claimBits("solana", ["holder"]), 512);
  assert.equal(f.claimBits("base", ["holder", "traderRef", "payout"]), 512 | 8 | 64);
  assert.throws(() => f.claimBits("solana", ["payout"]), /not one of/);
});

test("partner chain ids", () => {
  assert.equal(partnerChainId("solana"), "sol");
  assert.equal(partnerChainId("base"), "base");
  assert.equal(partnerChainId("ethereum"), "eth");
  assert.equal(partnerChainId("arbitrum"), "arb");
  assert.equal(partnerChainId("hyperevm"), "hyper");
  assert.equal(partnerChainId("robinhood"), "rh");
  assert.equal(partnerChainId("eth"), "eth");
  assert.throws(() => partnerChainId("ton"), /not served/);
});

test("minOut: the preview's minimum binds the confirmed trade", () => {
  const f = new Floor(loadConfig({}), {});
  const q = quoted({ amountOut: 1_000_000_000n, minOut: 990_000_000n }); // 1000 tokens out (6 decimals), min 990
  assert.equal(f.bindMinOut(q, 995_000_000n).minOut, 995_000_000n); // a tighter approved minimum is used
  assert.equal(f.bindMinOut(q, 900_000_000n).minOut, 990_000_000n); // never looser than the fresh quote's
  assert.throws(() => f.bindMinOut(q, 1_000_000_001n), /the price moved[\s\S]*Nothing was sent/);
  assert.throws(() => f.bindMinOut(q, 0n), /more than 0/);
});

test("wallets and recipients: Solana compares exactly, EVM ignores case; bad recipients are refused", () => {
  const f = new Floor(loadConfig({}), {});
  assert.equal(f.sameWallet("base", "0xAbCd000000000000000000000000000000000001", "0xabcd000000000000000000000000000000000001"), true);
  assert.equal(f.sameWallet("solana", "So11111111111111111111111111111111111111112", "so11111111111111111111111111111111111111112"), false);
  assert.throws(() => f.checkAddress("base", "0x0000000000000000000000000000000000000000", "recipient"), /nobody holds/);
  assert.throws(() => f.checkAddress("solana", "0x1111111111111111111111111111111111111111", "recipient"), /a Solana address/);
  f.checkAddress("solana", "So11111111111111111111111111111111111111112", "recipient");
});
