import { test } from "node:test";
import assert from "node:assert/strict";
import { SolanaChain } from "../src/solana.ts";
import { solanaRpc, solanaWallet } from "./stand-ins.ts";
import type { SolanaState } from "./stand-ins.ts";

const SYSTEM = "11111111111111111111111111111111";

/** Send one System instruction through a stand-in RPC. */
async function send(state: Partial<SolanaState>, priority = 0n, ms = 1_800) {
  const wallet = solanaWallet();
  const rpc = await solanaRpc({ wallet, ...state });
  const tx = { family: "solana" as const, instructions: [{ programAddress: SYSTEM, accounts: [{ address: wallet.address, role: 3 as const }], data: new Uint8Array(4) }] };
  const now = Date.now();
  const r = await new SolanaChain(rpc.url, wallet.bytes, priority).signAndSend(tx, { sendBy: now + ms * 0.6, answerBy: now + ms }).catch((e: Error) => e);
  rpc.close();
  return { rpc, r };
}

/** The compute-unit limit a transaction asks for (ComputeBudget, tag 2 and a u32), or null. */
const limitOf = (wire: Buffer): number | null => {
  for (let i = 65; i + 5 <= wire.length; i++) if (wire[i] === 5 && wire[i + 1] === 2 && wire.readUInt32LE(i + 2) > 1000) return wire.readUInt32LE(i + 2);
  return null;
};

test("solana send: simulate unsigned, sign once, send, then poll until confirmed", async () => {
  const { rpc, r } = await send({}, 5n);
  assert.ok(!(r instanceof Error));
  assert.equal(r.status, "confirmed");
  assert.equal(r.unitsConsumed, 1234);
  assert.match(r.signature, /^[1-9A-HJ-NP-Za-km-z]{80,90}$/);
  assert.equal(r.note, undefined);
  // with a priority fee: simulate, then again with the unit limit cut to what was used plus room (1234 * 1.2 + 20000)
  assert.deepEqual(rpc.methods, ["getLatestBlockhash", "simulateTransaction", "getLatestBlockhash", "simulateTransaction", "sendTransaction", "getSignatureStatuses"]);
  assert.deepEqual([...rpc.simulated, ...rpc.sent].map(limitOf), [null, 21_481, 21_481]);
  assert.deepEqual([...rpc.simulated, ...rpc.sent].map(rpc.signature), ["none", "none", "valid"]);
});

test("solana send: a failed simulation sends nothing and says why", async () => {
  const { rpc, r } = await send({ simErr: { InstructionError: [0, { Custom: 1 }] }, logs: [`Program ${SYSTEM} failed: custom program error: 0x1`] });
  assert.match(String(r), /simulation failed[\s\S]*custom program error: 0x1/);
  assert.deepEqual(rpc.sent, []);
});

test("solana send: a send call that fails still answers the signature, and says not to resend", async () => {
  const { r } = await send({ send: "refuse", seen: null });
  assert.ok(!(r instanceof Error));
  assert.match(r.status, /not confirmed \(the send call failed/);
  assert.match(r.note ?? "", /do not send this trade again/);
  assert.equal(r.lastValidBlockHeight, 100);
});

test("solana send: a transaction that failed on chain is an error that names it", async () => {
  const { r } = await send({ seen: { err: { InstructionError: [0, { Custom: 1 }] }, confirmationStatus: "confirmed" } });
  assert.match(String(r), /transaction [1-9A-HJ-NP-Za-km-z]{80,90} failed on chain/);
});
