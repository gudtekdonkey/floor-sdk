// Solana: JSON-RPC reads, the SDK's FloorClient, and signing and sending with node:crypto (ed25519).

import { createPrivateKey, createPublicKey, sign as edSign } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { base58Decode, base58Encode, readUintLE } from "@floorlaunchpad/sdk/codec";
import { createSolanaClient } from "@floorlaunchpad/sdk/client";
import type { FloorClient, SolanaAccount, SolanaTx } from "@floorlaunchpad/sdk/client";
import { decodeSolanaProgramError } from "@floorlaunchpad/sdk/errors";
import { FLOOR_AMM_PROGRAM_ID, METADATA_PROGRAM_ID, launchPda, metadataPda, refOwedPda, teamSlotPda } from "@floorlaunchpad/sdk/solana/floor/program";
import { decodeRefOwed } from "@floorlaunchpad/sdk/solana/floor/accounts";
import { holderOwedNowV2, launchOwedV2 } from "@floorlaunchpad/sdk/v2/claims";
import { holderBookPda, holderPositionPda } from "@floorlaunchpad/sdk/v2/solana";
import { COMPUTE_BUDGET_PROGRAM_ID, accountDiscriminator, computeUnitLimitInstruction, computeUnitPriceInstruction } from "@floorlaunchpad/sdk/solana/instruction";
import { TOKEN_PROGRAM_ID, WSOL_MINT, associatedTokenAddress } from "@floorlaunchpad/sdk/solana/pda";
import { PACKET_DATA_SIZE, compileV0Message } from "@floorlaunchpad/sdk/solana/tx";
import { launchDisplayV2 } from "@floorlaunchpad/sdk/math/v2/display";
import { sCirc } from "@floorlaunchpad/sdk/math/v2/supply";
import { V2_VERSION } from "@floorlaunchpad/sdk/v2/layouts";
import { solanaSettleInputsV2 } from "@floorlaunchpad/sdk/v2/solanaSettle";
import { decodeLaunchV2Typed } from "@floorlaunchpad/sdk/v2/types";
import type { LaunchV2Account } from "@floorlaunchpad/sdk/v2/types";
import { isSolanaAddress } from "./config.ts";
import type { Budget, TxStatus } from "./floor.ts";
import { TOO_SLOW, inTime } from "./trades.ts";
import { feePercents, formatUnits, phaseOf, priceFromSqrt } from "./units.ts";

const soon = (ms = 10_000): number => Date.now() + ms;
const LAUNCH_DISCRIMINATOR = accountDiscriminator("LaunchV2");
const isLaunch = (data: Uint8Array): boolean => LAUNCH_DISCRIMINATOR.every((x, i) => data[i] === x);

/** Decode a launch account; one written by a later program version is named as that, not as a decoding fault. */
function decodeLaunch(data: Uint8Array): LaunchV2Account {
  let l: LaunchV2Account | null = null;
  try {
    l = decodeLaunchV2Typed(data);
  } catch {
    // another size or layout
  }
  if (l?.version !== V2_VERSION) throw new Error("this launch runs on a newer FLOOR program than this server knows: update @floorlaunchpad/mcp, or trade it on floor.supply");
  return l;
}

export class SolanaChain {
  readonly client: FloorClient<"solana">;
  private readonly key: { priv: KeyObject; address: string } | null;
  readonly rpcUrl: string;
  private readonly priorityMicroLamports: bigint;
  /** The last block each transaction of this server can land in, by signature. */
  private readonly sent = new Map<string, number>();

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

  /** One JSON-RPC call, waiting out a rate limit; answered or given up by `by` (10 s from now when not said). */
  async rpc<T>(method: string, params: unknown[], by = soon()): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      let status: number;
      let body: { result?: T; error?: { message: string } } = {};
      try {
        const r = await fetch(this.rpcUrl, {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          signal: AbortSignal.timeout(Math.max(1, by - Date.now())),
        });
        status = r.status;
        if (r.ok) body = (await r.json()) as typeof body;
      } catch {
        throw new Error(`solana ${method}: the RPC did not answer`);
      }
      const wait = 500 * 2 ** attempt;
      if (status === 429 && Date.now() + wait < by) {
        await new Promise((res) => setTimeout(res, wait));
        continue;
      }
      if (status >= 300) throw new Error(`solana ${method}: HTTP ${status}${status === 429 ? " (rate limited: set FLOOR_RPC_SOLANA to your own RPC)" : ""}`);
      if (body.error) throw new Error(`solana ${method}: ${body.error.message}`);
      return body.result as T;
    }
  }

  async getAccount(address: string): Promise<SolanaAccount | null> {
    return accountOf((await this.rpc<{ value: RawAccount | null }>("getAccountInfo", [address, { encoding: "base64", commitment: "confirmed" }])).value);
  }

  /** Accept a launch's base mint or its LaunchV2 account address; answer the mint and the decoded launch. */
  async resolveLaunch(id: string): Promise<{ mint: string; address: string; launch: LaunchV2Account }> {
    if (!isSolanaAddress(id)) throw new Error(`${id} is not a Solana address`);
    let mint = id;
    const direct = await this.getAccount(id);
    if (direct !== null && direct.owner === FLOOR_AMM_PROGRAM_ID && isLaunch(direct.data)) mint = decodeLaunch(direct.data).baseMint;
    const address = launchPda(mint)[0];
    const a = mint === id ? await this.getAccount(address) : direct;
    if (a === null || a.owner !== FLOOR_AMM_PROGRAM_ID) throw new Error(`no FLOOR launch for ${id} on Solana`);
    return { mint, address, launch: decodeLaunch(a.data) };
  }

  /**
   * What `wallet` is owed on one launch, as the program would pay it now (the SDK's launchOwedV2): creator,
   * creatorRef, teamSlot and holder in the quote's base units; teamBuy and shareBought in the launch token's.
   */
  async launchOwed(wallet: string, id: string): Promise<{ mint: string; address: string; launch: LaunchV2Account; owed: Record<"creator" | "creatorRef" | "teamSlot" | "holder" | "teamBuy" | "shareBought", bigint> }> {
    const { mint, address, launch } = await this.resolveLaunch(id);
    const [launchAcc, team, position, book, balance] = await Promise.all([
      this.getAccount(address),
      this.getAccount(teamSlotPda(address)[0]),
      this.getAccount(holderPositionPda(address, wallet)[0]),
      this.getAccount(holderBookPda(address)[0]),
      this.tokenBalance(wallet, mint),
    ]);
    const holderOwed = book === null ? 0n : holderOwedNowV2({ positionData: position?.data ?? null, bookData: book.data, balance });
    const r = launchOwedV2({
      wallet, launch: address, launchData: launchAcc!.data, teamSlot: team === null ? null : { address: teamSlotPda(address)[0], data: team.data },
      now: BigInt(Math.floor(Date.now() / 1000)), holderOwed,
    });
    return { mint, address, launch, owed: r.owed };
  }

  /** The wallet's trader-referral earnings waiting in one quote coin (its RefOwed account), in base units. */
  async traderRefOwed(wallet: string, quoteMint: string): Promise<bigint> {
    const a = await this.getAccount(refOwedPda(wallet, quoteMint)[0]);
    return a === null ? 0n : (decodeRefOwed(a.data) as { owed: bigint }).owed;
  }

  /**
   * A launch as the tools show it. Supply and name come from the mint and its metadata account; market cap is the
   * price times the circulating supply, liquidity the quote coin the program holds for the token.
   */
  private async summaries(rows: readonly { address: string; l: LaunchV2Account }[]): Promise<Record<string, unknown>[]> {
    if (rows.length === 0) return [];
    const r = await this.rpc<{ value: (RawAccount | null)[] }>("getMultipleAccounts", [rows.flatMap(({ l }) => [l.baseMint, metadataPda(l.baseMint)[0]]), { encoding: "base64", commitment: "confirmed" }]);
    return rows.map(({ address, l }, i) => {
      const mint = accountOf(r.value[2 * i]);
      const s = solanaSettleInputsV2(l, mint ? { mintSupply: readUintLE(mint.data, 36, 8) } : {});
      const circulating = sCirc(s.book, s.sup);
      const d = launchDisplayV2(s.book, circulating);
      return {
        chain: "solana", launch: address, token: l.baseMint, untrustedCreatorText: metadataOf(accountOf(r.value[2 * i + 1])), quote: l.quoteMint, quoteDecimals: l.quoteDecimals, tokenDecimals: l.decimals,
        creator: l.creator, phase: phaseOf(l.graduated !== 0, l.sqrtF), createdAt: new Date(Number(l.createdAt) * 1000).toISOString(),
        priceQuote: priceFromSqrt(l.sqrtP, l.quoteDecimals), floorPriceQuote: l.sqrtF === 0n ? null : priceFromSqrt(l.sqrtF, l.quoteDecimals),
        circulatingTokens: formatUnits(circulating, l.decimals), marketCapQuote: formatUnits(d.marketCap!, l.quoteDecimals), liquidityQuote: formatUnits(d.dexLiquidity, l.quoteDecimals),
        feesNow: feePercents(d.curve.rates), presetId: l.presetId,
      };
    });
  }

  async launchSummary(id: string): Promise<Record<string, unknown>> {
    const { address, launch: l } = await this.resolveLaunch(id);
    return (await this.summaries([{ address, l }]))[0];
  }

  /** The token's name and symbol, as its creator wrote them. */
  async tokenText(mint: string): Promise<{ name: string | null; symbol: string | null }> {
    return metadataOf(await this.getAccount(metadataPda(mint)[0]));
  }

  /**
   * The newest launches, and how many there are (getProgramAccounts: needs an RPC that serves it). Launches are found
   * by their account's tag, not its size, so one this version cannot read is counted and not left out in silence.
   */
  async listLaunches(limit: number): Promise<{ total: number; unreadable: number; launches: Record<string, unknown>[] }> {
    const all = await this.rpc<{ pubkey: string; account: RawAccount }[]>("getProgramAccounts", [
      FLOOR_AMM_PROGRAM_ID, { encoding: "base64", commitment: "confirmed", filters: [{ memcmp: { offset: 0, bytes: base58Encode(LAUNCH_DISCRIMINATOR) } }] },
    ], soon(30_000));
    const rows = all.flatMap((a) => {
      try {
        return [{ address: a.pubkey, l: decodeLaunch(accountOf(a.account)!.data) }];
      } catch {
        return [];
      }
    });
    rows.sort((x, y) => Number(y.l.createdAt - x.l.createdAt));
    return { total: all.length, unreadable: all.length - rows.length, launches: await this.summaries(rows.slice(0, limit)) };
  }

  async nativeBalance(owner: string): Promise<bigint> {
    return BigInt((await this.rpc<{ value: number }>("getBalance", [owner, { commitment: "confirmed" }])).value);
  }

  /** SOL the owner holds as wrapped SOL. A sell pays into that account when the wallet already has one. */
  async wrappedSol(owner: string): Promise<bigint> {
    const a = await this.getAccount(associatedTokenAddress(owner, WSOL_MINT, TOKEN_PROGRAM_ID));
    return a === null ? 0n : readUintLE(a.data, 64, 8);
  }

  /** The owner's balance of a mint, in base units (its associated token account; SOL counts native lamports). */
  async tokenBalance(owner: string, mint: string): Promise<bigint> {
    if (mint === WSOL_MINT) return this.nativeBalance(owner);
    const m = await this.getAccount(mint);
    if (m === null) throw new Error(`no mint ${mint}`);
    const ata = associatedTokenAddress(owner, mint, m.owner);
    const a = await this.getAccount(ata);
    return a === null ? 0n : readUintLE(a.data, 64, 8);
  }

  /**
   * Compile a v0 transaction for the wallet (payer). The signature slot is zeroed when unsigned. `unitLimit` replaces
   * the transaction's compute-unit limit (the SDK asks for the most, 1.4M), so a priority fee is paid on what it uses.
   */
  async compile(tx: SolanaTx, payer: string, unitLimit?: number): Promise<{ message: Uint8Array; blockhash: string; lastValidBlockHeight: number }> {
    const { value } = await this.rpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>("getLatestBlockhash", [{ commitment: "confirmed" }]);
    const isLimit = (ix: SolanaTx["instructions"][number]): boolean => ix.programAddress === COMPUTE_BUDGET_PROGRAM_ID && ix.data[0] === 2;
    let body = tx.instructions;
    if (unitLimit !== undefined) body = [computeUnitLimitInstruction(unitLimit), ...body.filter((ix) => !isLimit(ix))];
    const instructions = this.priorityMicroLamports > 0n ? [computeUnitPriceInstruction(this.priorityMicroLamports), ...body] : body;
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

  /** Run a transaction on the RPC without a signature on it, so nobody can send what was only simulated. Answers the compute units used. */
  async simulate(message: Uint8Array): Promise<number | undefined> {
    const sim = await this.rpc<{ value: { err: unknown; logs: string[] | null; unitsConsumed?: number } }>("simulateTransaction", [this.serialize(message, null), { encoding: "base64", commitment: "confirmed", sigVerify: false }]);
    if (sim.value.err !== null) {
      const e = decodeSolanaProgramError({ err: sim.value.err, logs: sim.value.logs ?? [] }) ?? decodeSolanaProgramError(sim.value.logs ?? []);
      throw new Error(`simulation failed: ${e ? `${e.code}${e.errorName ? ` (${e.errorName})` : ""}: ${e.message}` : JSON.stringify(sim.value.err)}\n${(sim.value.logs ?? []).slice(-8).join("\n")}`);
    }
    return sim.value.unitsConsumed;
  }

  /**
   * Simulate unsigned, then sign once, send, and wait for the confirmation until `budget.answerBy`. Once the
   * transaction may have gone out, this never throws a bare error: it answers the signature (known before sending)
   * and says whether it was seen, so a caller does not send the trade twice.
   */
  async signAndSend(tx: SolanaTx, budget: Budget): Promise<{ signature: string; status: string; unitsConsumed?: number; lastValidBlockHeight?: number; note?: string }> {
    if (!this.key) throw new Error("no Solana key: set FLOOR_SOLANA_PRIVATE_KEY");
    const payer = this.key.address;
    const { c, units } = await inTime(budget.sendBy, TOO_SLOW, async () => {
      const c = await this.compile(tx, payer);
      const units = await this.simulate(c.message);
      if (this.priorityMicroLamports === 0n || !units) return { c, units };
      // A priority fee is paid on the limit, not on what is used: ask for what the simulation used, plus room.
      const less = await this.compile(tx, payer, Math.min(1_400_000, Math.ceil(units * 1.2) + 20_000));
      return { c: less, units: await this.simulate(less.message) };
    });
    const sig = this.signMessage(c.message);
    const signature = base58Encode(sig);
    this.sent.set(signature, c.lastValidBlockHeight);
    let why = "not seen yet";
    try {
      await this.rpc<string>("sendTransaction", [this.serialize(c.message, sig), { encoding: "base64", skipPreflight: true, maxRetries: 5 }], Math.min(soon(), budget.answerBy));
    } catch (e) {
      why = `the send call failed: ${(e as Error).message}`; // the RPC may have passed it on all the same: look for it
    }
    while (Date.now() < budget.answerBy) {
      await new Promise((r) => setTimeout(r, Math.min(1500, budget.answerBy - Date.now())));
      let s: { err: unknown; confirmationStatus: string } | null;
      try {
        s = (await this.rpc<{ value: ({ err: unknown; confirmationStatus: string } | null)[] }>("getSignatureStatuses", [[signature]], Math.min(soon(), budget.answerBy))).value[0];
      } catch {
        continue; // a status read that fails is read again
      }
      if (s?.err) {
        const e = decodeSolanaProgramError(s.err);
        throw new Error(`transaction ${signature} failed on chain: ${e ? `${e.code}: ${e.message}` : JSON.stringify(s.err)}`);
      }
      if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return { signature, status: s.confirmationStatus, unitsConsumed: units };
    }
    return {
      signature, status: `sent, not confirmed (${why})`, unitsConsumed: units, lastValidBlockHeight: c.lastValidBlockHeight,
      note: `do not send this trade again: check floor_tx_status; it can still land until block height ${c.lastValidBlockHeight}`,
    };
  }

  isTxId(id: string): boolean {
    return /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(id) && base58Decode(id).length === 64;
  }

  async txStatus(signature: string): Promise<TxStatus> {
    // The height first: a signature not seen after its last block was final can no longer land.
    const until = this.sent.get(signature);
    const height = until === undefined ? null : await this.rpc<number>("getBlockHeight", [{ commitment: "finalized" }]);
    const st = await this.rpc<{ value: ({ err: unknown; confirmationStatus: string; slot: number } | null)[] }>("getSignatureStatuses", [[signature], { searchTransactionHistory: true }]);
    const s = st.value[0];
    if (!s && until !== undefined && height! > until) return { signature, status: "expired", settled: true, note: "it did not land and can no longer land" };
    if (!s) {
      return {
        signature, status: "not found yet", settled: false,
        note: until === undefined ? "a transaction sent in the last 2 minutes can still land: do not send it again before then" : `it can still land until block height ${until} (now ${height}): do not send it again`,
      };
    }
    const e = s.err ? decodeSolanaProgramError(s.err) : null;
    return { signature, status: s.err ? "failed" : s.confirmationStatus, settled: s.err !== null || s.confirmationStatus !== "processed", slot: s.slot, error: s.err ? (e ? `${e.code}: ${e.message}` : s.err) : null };
  }
}

interface RawAccount {
  data: [string, string];
  owner: string;
}
const accountOf = (a: RawAccount | null | undefined): SolanaAccount | null => (a ? { data: new Uint8Array(Buffer.from(a.data[0], "base64")), owner: a.owner } : null);

/** Name and symbol from a Metaplex metadata account: two length-prefixed strings after a tag and two addresses. */
function metadataOf(a: SolanaAccount | null): { name: string | null; symbol: string | null } {
  const b = Buffer.from(a?.data ?? []);
  const text = (at: number): string => b.subarray(at + 4, at + 4 + b.readUInt32LE(at)).toString("utf8").replace(/\0+$/, "");
  try {
    if (a?.owner === METADATA_PROGRAM_ID) return { name: text(65), symbol: text(69 + b.readUInt32LE(65)) };
  } catch {
    // shorter than its own lengths say
  }
  return { name: null, symbol: null };
}

function keyOf(secret: Uint8Array): { priv: KeyObject; address: string } {
  const seed = secret.slice(0, 32);
  const priv = createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]), format: "der", type: "pkcs8" });
  const pub = createPublicKey(priv).export({ format: "der", type: "spki" }).subarray(-32);
  if (!Buffer.from(pub).equals(Buffer.from(secret.slice(32)))) throw new Error("FLOOR_SOLANA_PRIVATE_KEY: the public half does not match the secret");
  return { priv, address: base58Encode(new Uint8Array(pub)) };
}
