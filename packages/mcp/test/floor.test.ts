import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, verify, createPublicKey } from "node:crypto";
import { base58Decode, base58Encode } from "@floorlaunchpad/sdk/codec";
import { loadConfig } from "../src/config.ts";
import { Floor, partnerChainId } from "../src/floor.ts";
import type { Quoted } from "../src/floor.ts";
import { SolanaChain } from "../src/solana.ts";

const solKey = (): { bytes: Uint8Array; address: string } => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const seed = privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32);
  const pub = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  return { bytes: Uint8Array.from([...seed, ...pub]), address: base58Encode(new Uint8Array(pub)) };
};

test("config: defaults to unsigned without keys, live with one", () => {
  assert.equal(loadConfig({}, base58Decode).trading, "unsigned");
  const k = solKey();
  assert.equal(loadConfig({ FLOOR_SOLANA_PRIVATE_KEY: JSON.stringify([...k.bytes]) }, base58Decode).trading, "live");
  assert.equal(loadConfig({ FLOOR_SOLANA_PRIVATE_KEY: base58Encode(k.bytes), FLOOR_TRADING: "off" }, base58Decode).trading, "off");
});

test("config: refuses malformed keys, modes and caps", () => {
  assert.throws(() => loadConfig({ FLOOR_EVM_PRIVATE_KEY: "0x1234" }, base58Decode), /64 hex/);
  assert.throws(() => loadConfig({ FLOOR_SOLANA_PRIVATE_KEY: "[1,2,3]" }, base58Decode), /want 64/);
  assert.throws(() => loadConfig({ FLOOR_TRADING: "yolo" }, base58Decode), /off, unsigned or live/);
  assert.throws(() => loadConfig({ FLOOR_MAX_BUY: "SOL" }, base58Decode), /SYMBOL=amount/);
  assert.throws(() => loadConfig({ FLOOR_MAX_SLIPPAGE_BPS: "20000" }, base58Decode), /0..10000/);
  assert.deepEqual(loadConfig({ FLOOR_MAX_BUY: "sol=1, ETH=0.05" }, base58Decode).maxBuy, { SOL: "1", ETH: "0.05" });
});

test("config: FLOOR_CHAINS limits the chains", () => {
  const f = new Floor(loadConfig({ FLOOR_CHAINS: "solana,base" }, base58Decode), { FLOOR_CHAINS: "solana,base" });
  assert.deepEqual(f.infos.map((c) => c.row.name), ["solana", "base"]);
  assert.throws(() => f.family("ethereum"), /not enabled/);
  assert.throws(() => f.family("nowhere"), /unknown chain/);
});

test("solana key: the address is derived, and a wrong public half is refused", () => {
  const k = solKey();
  assert.equal(new SolanaChain("http://localhost:1", k.bytes, 0n).wallet, k.address);
  const bad = k.bytes.slice();
  bad[40] ^= 1;
  assert.throws(() => new SolanaChain("http://localhost:1", bad, 0n), /does not match/);
});

test("solana wire format: one signature then the message, signature verifies", () => {
  const k = solKey();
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
  chain: "solana", side: "buy", launch: "L", token: "T", quote: "Q", quoteSymbol: "SOL", quoteDecimals: 9, tokenDecimals: 6,
  amountIn: 1_000_000_000n, amountOut: 1n, minOut: 1n, slippageBps: 100, refund: 0n, graduates: false, fees: null, priceImpactBps: null,
  priceAfterQuote: null, warnings: [], key: "T", ...over,
});

test("caps: a buy over its quote coin's cap, or in a coin without a cap, is refused", () => {
  const f = new Floor(loadConfig({ FLOOR_MAX_BUY: "SOL=1,USDC=50" }, base58Decode), {});
  f.checkCap(quoted({ amountIn: 1_000_000_000n }));
  assert.throws(() => f.checkCap(quoted({ amountIn: 1_000_000_001n })), /over the per-trade cap of 1/);
  assert.throws(() => f.checkCap(quoted({ quoteSymbol: "BONK", quoteDecimals: 5 })), /no FLOOR_MAX_BUY cap for BONK/);
  f.checkCap(quoted({ side: "sell", amountIn: 10n ** 30n })); // sells are not capped
  new Floor(loadConfig({}, base58Decode), {}).checkCap(quoted({ amountIn: 10n ** 30n })); // no caps set
});

test("slippage: capped by FLOOR_MAX_SLIPPAGE_BPS", () => {
  const f = new Floor(loadConfig({ FLOOR_MAX_SLIPPAGE_BPS: "300" }, base58Decode), {});
  assert.equal(f.slippage(undefined), 100);
  assert.equal(f.slippage(300), 300);
  assert.throws(() => f.slippage(301), /over this server's limit/);
  assert.throws(() => f.slippage(1.5), /whole number/);
});

test("claim types map to the program's bits per family", () => {
  const f = new Floor(loadConfig({}, base58Decode), {});
  assert.equal(f.claimBits("solana", ["holder"]), 512);
  assert.equal(f.claimBits("base", ["holder", "traderRef", "payout"]), 512 | 8 | 64);
  assert.throws(() => f.claimBits("solana", ["payout"]), /not one of/);
});

test("partner chain ids", () => {
  assert.equal(partnerChainId("solana"), "sol");
  assert.equal(partnerChainId("base"), "base");
});
