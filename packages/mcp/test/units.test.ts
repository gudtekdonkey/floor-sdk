import { test } from "node:test";
import assert from "node:assert/strict";
import { formatUnits, parseUnits, priceFromSqrt, priceFromX64 } from "../src/units.ts";

test("parseUnits and formatUnits round trip, no floats", () => {
  assert.equal(parseUnits("1.5", 9), 1_500_000_000n);
  assert.equal(parseUnits("0.000000001", 9), 1n);
  assert.equal(parseUnits("12", 6), 12_000_000n);
  assert.equal(formatUnits(1_500_000_000n, 9), "1.5");
  assert.equal(formatUnits(1n, 18), "0.000000000000000001");
  assert.equal(formatUnits(5_000_000n, 6), "5");
  assert.equal(parseUnits(formatUnits(123456789012345678n, 18), 18), 123456789012345678n);
});

test("parseUnits refuses junk and excess precision", () => {
  for (const bad of ["", "-1", "1e5", "abc", "1.2.3", " ", "0x10"]) assert.throws(() => parseUnits(bad, 9), bad);
  assert.throws(() => parseUnits("0.0000000001", 9), /at most 9 decimals/);
});

test("priceFromSqrt follows floor = sqrt^2 * 10^6 / (2^144 * 10^quoteDecimals)", () => {
  // sqrt = 2^72 means price 1 quote base unit per millionth of a token => 10^6 base units per token
  assert.equal(priceFromSqrt(1n << 72n, 6), "1");
  assert.equal(priceFromSqrt(1n << 72n, 9), "0.001");
  assert.equal(priceFromSqrt(0n, 9), "0");
  // a live Solana launch: sqrtP from chain, SDK display price 31281262960626645 (Q64.64 per base unit)
  const sqrt = 194465232016564618476n;
  assert.equal(priceFromSqrt(sqrt, 9), priceFromX64(31281262960626645n, 9, 6));
});

test("priceFromX64 scales by token decimals", () => {
  assert.equal(priceFromX64(1n << 64n, 6, 6), "1");
  assert.equal(priceFromX64(1n << 64n, 18, 18), "1");
  assert.equal(priceFromX64(1n << 64n, 18, 6), "0.000000000001");
});
