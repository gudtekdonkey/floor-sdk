// Solana: JSON-RPC reads, the SDK's FloorClient, and signing and sending with node:crypto (ed25519).

import { createPrivateKey, createPublicKey, sign as edSign } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { base58Decode, base58Encode, readUintLE } from "@floorlaunchpad/sdk/codec";
import { createSolanaClient } from "@floorlaunchpad/sdk/client";
import type { FloorClient, SolanaAccount, SolanaTx } from "@floorlaunchpad/sdk/client";
import { decodeSolanaProgramError } from "@floorlaunchpad/sdk/errors";
import { FLOOR_AMM_PROGRAM_ID, launchPda } from "@floorlaunchpad/sdk/solana/floor/program";
import { computeUnitPriceInstruction } from "@floorlaunchpad/sdk/solana/instruction";
import { TOKEN_2022_PROGRAM_ID, WSOL_MINT, associatedTokenAddress } from "@floorlaunchpad/sdk/solana/pda";
import { PACKET_DATA_SIZE, compileV0Message } from "@floorlaunchpad/sdk/solana/tx";
import { decodeLaunchV2Typed } from "@floorlaunchpad/sdk/v2/types";
import type { LaunchV2Account } from "@floorlaunchpad/sdk/v2/types";
import { priceFromSqrt } from "./units.ts";

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
/** A LaunchV2 account's size (docs/integrators.md). */
const LAUNCH_V2_SIZE = 6_024;
export const isSolanaAddress = (a: string): boolean => {
  if (!ADDRESS.test(a)) return false;
  try {
    return base58Decode(a).length === 32;
  } catch {
    return false;
  }
};

export class SolanaChain {
  readonly client: FloorClient<"solana">;
  private readonly key: { priv: KeyObject; address: string } | null;
  readonly rpcUrl: string;
  private readonly priorityMicroLamports: bigint;

  constructor(rpcUrl: string, secret: Uint8Array | null, priorityMicroLamports: bigint) {
    this.rpcUrl = rpcUrl;
    this.priorityMicroLamports = priorityMicroLamports;
    this.key = secret ? keyOf(secret) : null;
    this.client = createSolanaClient({
      chain: { family: "solana" },
      transport: { rpc: { getAccount: (a) => this.getAccount(a), getEpoch: async () => BigInt((await this.rpc<{ epoch: number }>("getEpochInfo", [])).epoch) } },
    });
  }

  get wallet(): string | null {
    return this.key?.address ?? null;
  }

  async rpc<T>(method: string, params: unknown[]): Promise<T> {
    let r: Response;
    for (let attempt = 0; ; attempt++) {
      r = await fetch(this.rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      if (r.status !== 429 || attempt >= 4) break;
      await new Promise((res) => setTimeout(res, 500 * 2 ** attempt));
    }
    if (!r.ok) throw new Error(`solana ${method}: HTTP ${r.status}${r.status === 429 ? " (rate limited: set FLOOR_RPC_SOLANA to your own RPC)" : ""}`);
    const body = (await r.json()) as { result?: T; error?: { message: string; data?: unknown } };
    if (body.error) throw Object.assign(new Error(`solana ${method}: ${body.error.message}`), { data: body.error.data });
    return body.result as T;
  }

  async getAccount(address: string): Promise<SolanaAccount | null> {
    const r = await this.rpc<{ value: { data: [string, string]; owner: string } | null }>("getAccountInfo", [address, { encoding: "base64", commitment: "confirmed" }]);
    return r.value === null ? null : { data: new Uint8Array(Buffer.from(r.value.data[0], "base64")), owner: r.value.owner };
  }

  async mintDecimals(mint: string): Promise<number> {
    if (mint === WSOL_MINT) return 9;
    const a = await this.getAccount(mint);
    if (a === null || a.data.length < 45) throw new Error(`no mint ${mint}`);
    return a.data[44];
  }

  /** Accept a launch's base mint or its LaunchV2 account address; answer the mint and the decoded launch. */
  async resolveLaunch(id: string): Promise<{ mint: string; address: string; launch: LaunchV2Account }> {
    if (!isSolanaAddress(id)) throw new Error(`${id} is not a Solana address`);
    let mint = id;
    const direct = await this.getAccount(id);
    if (direct !== null && direct.owner === FLOOR_AMM_PROGRAM_ID) mint = decodeLaunchV2Typed(direct.data).baseMint;
    const address = launchPda(mint)[0];
    const a = mint === id ? await this.getAccount(address) : direct;
    if (a === null || a.owner !== FLOOR_AMM_PROGRAM_ID) throw new Error(`no FLOOR launch for ${id} on Solana`);
    return { mint, address, launch: decodeLaunchV2Typed(a.data) };
  }

  async launchSummary(id: string): Promise<Record<string, unknown>> {
    const { mint, address, launch: l } = await this.resolveLaunch(id);
    return {
      chain: "solana", launch: address, token: mint, quote: l.quoteMint, quoteDecimals: l.quoteDecimals, tokenDecimals: l.decimals, creator: l.creator,
      graduated: l.graduated !== 0, createdAt: new Date(Number(l.createdAt) * 1000).toISOString(),
      priceQuote: priceFromSqrt(l.sqrtP, l.quoteDecimals), floorPriceQuote: l.sqrtF === 0n ? null : priceFromSqrt(l.sqrtF, l.quoteDecimals),
      feePpm: l.feePpm, presetId: l.presetId,
    };
  }

  /** Every launch on the program, newest first (getProgramAccounts: needs an RPC that serves it). */
  async listLaunches(limit: number): Promise<{ total: number; launches: Record<string, unknown>[] }> {
    const all = await this.rpc<{ pubkey: string; account: { data: [string, string] } }[]>("getProgramAccounts", [
      FLOOR_AMM_PROGRAM_ID, { encoding: "base64", commitment: "confirmed", filters: [{ dataSize: LAUNCH_V2_SIZE }] },
    ]);
    const rows: { address: string; l: LaunchV2Account }[] = [];
    for (const a of all) {
      try {
        rows.push({ address: a.pubkey, l: decodeLaunchV2Typed(new Uint8Array(Buffer.from(a.account.data[0], "base64"))) });
      } catch {
        // not a LaunchV2 account of this layout
      }
    }
    rows.sort((x, y) => Number(y.l.createdAt - x.l.createdAt));
    return {
      total: rows.length,
      launches: rows.slice(0, limit).map(({ address, l }) => ({
        launch: address, token: l.baseMint, quote: l.quoteMint, graduated: l.graduated !== 0, createdAt: new Date(Number(l.createdAt) * 1000).toISOString(),
        priceQuote: priceFromSqrt(l.sqrtP, l.quoteDecimals), floorPriceQuote: l.sqrtF === 0n ? null : priceFromSqrt(l.sqrtF, l.quoteDecimals),
      })),
    };
  }

  async nativeBalance(owner: string): Promise<bigint> {
    return BigInt((await this.rpc<{ value: number }>("getBalance", [owner, { commitment: "confirmed" }])).value);
  }

  /** The owner's balance of a mint, in base units (its associated token account; SOL counts native lamports). */
  async tokenBalance(owner: string, mint: string): Promise<bigint> {
    if (mint === WSOL_MINT) return this.nativeBalance(owner);
    const m = await this.getAccount(mint);
    if (m === null) throw new Error(`no mint ${mint}`);
    const ata = associatedTokenAddress(owner, mint, m.owner === TOKEN_2022_PROGRAM_ID ? TOKEN_2022_PROGRAM_ID : m.owner);
    const a = await this.getAccount(ata);
    return a === null ? 0n : readUintLE(a.data, 64, 8);
  }

  /** Compile a v0 transaction for the wallet (payer). The signature slot is zeroed when unsigned. */
  async compile(tx: SolanaTx, payer: string): Promise<{ message: Uint8Array; blockhash: string; lastValidBlockHeight: number }> {
    const { value } = await this.rpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>("getLatestBlockhash", [{ commitment: "confirmed" }]);
    const instructions = this.priorityMicroLamports > 0n ? [computeUnitPriceInstruction(this.priorityMicroLamports), ...tx.instructions] : tx.instructions;
    const message = compileV0Message({ payer, instructions, recentBlockhash: value.blockhash });
    if (message.length + 1 + 64 > PACKET_DATA_SIZE) throw new Error(`transaction is ${message.length + 65} bytes, over the ${PACKET_DATA_SIZE}-byte limit`);
    return { message, blockhash: value.blockhash, lastValidBlockHeight: value.lastValidBlockHeight };
  }

  serialize(message: Uint8Array, signature: Uint8Array | null): string {
    if (message[1] !== 1) throw new Error(`transaction wants ${message[1]} signers; this server signs for one`);
    return Buffer.concat([Uint8Array.of(1), signature ?? new Uint8Array(64), message]).toString("base64");
  }

  /** The wallet's ed25519 signature over a compiled message. */
  signMessage(message: Uint8Array): Uint8Array {
    if (!this.key) throw new Error("no Solana key: set FLOOR_SOLANA_PRIVATE_KEY");
    return new Uint8Array(edSign(null, message, this.key.priv));
  }

  /** Simulate, then sign and send; wait for confirmation (up to ~45 s). */
  async signAndSend(tx: SolanaTx): Promise<{ signature: string; status: string; unitsConsumed?: number }> {
    if (!this.key) throw new Error("no Solana key: set FLOOR_SOLANA_PRIVATE_KEY");
    const { message } = await this.compile(tx, this.key.address);
    const wire = this.serialize(message, this.signMessage(message));

    const sim = await this.rpc<{ value: { err: unknown; logs: string[] | null; unitsConsumed?: number } }>("simulateTransaction", [wire, { encoding: "base64", commitment: "confirmed", sigVerify: false }]);
    if (sim.value.err !== null) {
      const e = decodeSolanaProgramError({ err: sim.value.err, logs: sim.value.logs ?? [] }) ?? decodeSolanaProgramError(sim.value.logs ?? []);
      throw new Error(`simulation failed: ${e ? `${e.code}${e.errorName ? ` (${e.errorName})` : ""}: ${e.message}` : JSON.stringify(sim.value.err)}\n${(sim.value.logs ?? []).slice(-8).join("\n")}`);
    }
    const signature = await this.rpc<string>("sendTransaction", [wire, { encoding: "base64", skipPreflight: true, maxRetries: 5 }]);
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const st = await this.rpc<{ value: ({ err: unknown; confirmationStatus: string } | null)[] }>("getSignatureStatuses", [[signature]]);
      const s = st.value[0];
      if (s?.err) {
        const e = decodeSolanaProgramError(s.err);
        throw new Error(`transaction ${signature} failed: ${e ? `${e.code}: ${e.message}` : JSON.stringify(s.err)}`);
      }
      if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return { signature, status: s.confirmationStatus, unitsConsumed: sim.value.unitsConsumed };
    }
    return { signature, status: "sent, not yet confirmed", unitsConsumed: sim.value.unitsConsumed };
  }

  async txStatus(signature: string): Promise<Record<string, unknown>> {
    const st = await this.rpc<{ value: ({ err: unknown; confirmationStatus: string; slot: number } | null)[] }>("getSignatureStatuses", [[signature], { searchTransactionHistory: true }]);
    const s = st.value[0];
    if (!s) return { signature, status: "unknown (not found)" };
    const e = s.err ? decodeSolanaProgramError(s.err) : null;
    return { signature, status: s.err ? "failed" : s.confirmationStatus, slot: s.slot, error: s.err ? (e ? `${e.code}: ${e.message}` : s.err) : null };
  }
}

function keyOf(secret: Uint8Array): { priv: KeyObject; address: string } {
  const seed = secret.slice(0, 32);
  const priv = createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]), format: "der", type: "pkcs8" });
  const pub = createPublicKey(priv).export({ format: "der", type: "spki" }).subarray(-32);
  if (!Buffer.from(pub).equals(Buffer.from(secret.slice(32)))) throw new Error("FLOOR_SOLANA_PRIVATE_KEY: the public half does not match the secret");
  return { priv, address: base58Encode(new Uint8Array(pub)) };
}
