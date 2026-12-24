// Stand-in RPCs for the tests, over accounts and call answers recorded from the live chains (test/fixtures), and an
// MCP client on a server in memory. No test talks to a network, and every key is made for one test.

import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { encodeAbiParameters, keccak256, parseTransaction } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { base58Encode } from "@floorlaunchpad/sdk/codec";
import { WSOL_MINT, associatedTokenAddress } from "@floorlaunchpad/sdk/solana/pda";
import { decodeAccountV2, encodeAccountV2 } from "@floorlaunchpad/sdk/v2/layouts";
import { loadConfig } from "../src/config.ts";
import { Floor } from "../src/floor.ts";
import { registerTools } from "../src/tools.ts";

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`fixtures/${name}.json`, import.meta.url), "utf8"));
const SOL = fixture("solana").accounts as Record<string, { data: string; owner: string }>;
const BSC = fixture("bsc").calls as Record<string, string>;

/** CEILING on Solana, in the Accumulation Phase. */
export const MINT = "BotfADgu3QofP4ksxnrMtXuGJWtggjX4HW4JYzuZuB1D";
export const LAUNCH = "FSWdHPhj2d411cX6WTb95sGzLnJBU2vzZmzeP8qXxjnq";
/** Launch 2 on BNB Chain, in the Accumulation Phase; the program can buy 4,682,151.92 of its tokens back. */
export const BSC_TOKEN = "0x09313f1499078d7D74409879935586a8dd78dB1D";
export const BSC_AMM = "0xf10000BD05c2C01793C6D55f027346469683D225";

export function solanaWallet() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const seed = privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32);
  const pub = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  const bytes = Uint8Array.from([...seed, ...pub]);
  return { bytes, secret: base58Encode(bytes), pub: Buffer.from(pub), address: base58Encode(new Uint8Array(pub)) };
}
export function evmWallet() {
  const key = generatePrivateKey();
  return { key, address: privateKeyToAccount(key).address };
}

type Answer = { result: unknown } | { error: { code: number; message: string; data?: string } } | { status: number } | "hang";

/** A JSON-RPC server on this computer. */
async function rpcServer(answer: (method: string, params: any[]) => Answer | Promise<Answer>) {
  const srv = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", async () => {
      const { id, method, params } = JSON.parse(body || "{}") as { id: number; method: string; params: any[] };
      const a = await answer(method, params);
      if (a === "hang") return;
      if ("status" in a) return res.writeHead(a.status).end("no");
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id, ...a }));
    });
  });
  srv.on("connection", (c) => c.unref()).unref(); // a failed test does not hold the run open
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const close = (): void => {
    srv.close();
    srv.closeAllConnections();
  };
  return { url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, close };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface SolanaState {
  wallet: ReturnType<typeof solanaWallet>;
  /** Launch tokens the wallet holds (base units), and its wrapped SOL. */
  tokens?: bigint;
  wrapped?: bigint;
  /** Change the launch account before it is served. */
  launch?: (l: Record<string, any>) => void;
  /** More launch accounts, as getProgramAccounts would list them. */
  others?: Uint8Array[];
  simErr?: unknown;
  logs?: string[];
  send?: "refuse";
  /** What getSignatureStatuses says of what was sent: null = not seen. */
  seen?: { err: unknown; confirmationStatus: string } | null;
  /** The finalized block height (a transaction can land until 100). */
  height?: number;
  slowMs?: number;
}

export async function solanaRpc(s: SolanaState) {
  const methods: string[] = [];
  const params: Record<string, any[]> = {};
  const simulated: Buffer[] = [];
  const sent: Buffer[] = [];
  let blockhashes = 0;
  const launchData = (): Uint8Array => {
    const l = decodeAccountV2("LaunchV2", new Uint8Array(Buffer.from(SOL[LAUNCH].data, "base64")));
    s.launch?.(l);
    return encodeAccountV2("LaunchV2", l);
  };
  const token = (amount: bigint, owner: string) => {
    const d = Buffer.alloc(165);
    d.writeBigUInt64LE(amount, 64);
    return { data: [d.toString("base64"), "base64"], owner };
  };
  const account = (a: string) => {
    const t22 = SOL[MINT].owner;
    if (a === associatedTokenAddress(s.wallet.address, MINT, t22)) return s.tokens === undefined ? null : token(s.tokens, t22);
    if (a === associatedTokenAddress(s.wallet.address, WSOL_MINT, "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA")) return s.wrapped === undefined ? null : token(s.wrapped, t22);
    if (a === LAUNCH) return { data: [Buffer.from(launchData()).toString("base64"), "base64"], owner: SOL[LAUNCH].owner };
    return SOL[a] ? { data: [SOL[a].data, "base64"], owner: SOL[a].owner } : null;
  };
  const srv = await rpcServer(async (method, p) => {
    methods.push(method);
    params[method] = p;
    if (s.slowMs) await sleep(s.slowMs);
    switch (method) {
      case "getAccountInfo": return { result: { value: account(p[0]) } };
      case "getMultipleAccounts": return { result: { value: p[0].map(account) } };
      case "getProgramAccounts": return { result: [{ pubkey: LAUNCH, account: account(LAUNCH) }, ...(s.others ?? []).map((d, i) => ({ pubkey: base58Encode(new Uint8Array(32).fill(i + 1)), account: { data: [Buffer.from(d).toString("base64"), "base64"], owner: SOL[LAUNCH].owner } }))] };
      case "getBalance": return { result: { value: 5_000_000_000 } };
      case "getBlockHeight": return { result: s.height ?? 50 };
      case "getLatestBlockhash": return { result: { value: { blockhash: base58Encode(new Uint8Array(32).fill(++blockhashes)), lastValidBlockHeight: 100 } } };
      case "simulateTransaction": {
        simulated.push(Buffer.from(p[0], "base64"));
        return { result: { value: { err: s.simErr ?? null, logs: s.logs ?? [], unitsConsumed: 1234 } } };
      }
      case "sendTransaction": {
        sent.push(Buffer.from(p[0], "base64"));
        return s.send === "refuse" ? { status: 503 } : { result: "x" };
      }
      case "getSignatureStatuses": return { result: { value: [s.seen === undefined ? { slot: 2, err: null, confirmationStatus: "confirmed" } : s.seen] } };
      default: return { error: { code: -32601, message: `no ${method}` } };
    }
  });
  /** The wallet's signature on a transaction: "none" (zeroes), "valid" or "wrong". */
  const signature = (wire: Buffer): string => {
    const sig = wire.subarray(1, 65);
    if (sig.every((b) => b === 0)) return "none";
    const key = createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), s.wallet.pub]), format: "der", type: "spki" });
    return verify(null, wire.subarray(65), key, sig) ? "valid" : "wrong";
  };
  return { ...srv, methods, params, simulated, sent, signature, launchData };
}

export interface EvmState {
  chainId?: number;
  /** Launch tokens the wallet holds, and what it lets FloorAmm take. */
  tokens?: bigint;
  allowance?: bigint;
  /** What becomes of a sent transaction: the node answers 502, never answers, or refuses it. */
  send?: "502" | "hang" | "refuse";
  /** No receipt is served for the sends from this one on (0 = the first). */
  noReceiptFrom?: number;
  /** Every request answers this HTTP status. */
  status?: number;
  /** Every request but sends hangs. */
  hang?: boolean;
  priorityFee?: bigint;
  estimateError?: string;
  /** What a call that is not in the recording reverts with. */
  revert?: string;
}

const word = (v: bigint): string => encodeAbiParameters([{ type: "uint256" }], [v]);
const QUOTES = ["0xec7a34c9", "0x0cff08d1"]; // quoteBuy, quoteSell: the receiver, the last word, is left out of the key

export async function evmRpc(s: EvmState = {}) {
  const raw: `0x${string}`[] = [];
  const methods: string[] = [];
  const srv = await rpcServer((method, p) => {
    methods.push(method);
    if (s.status) return { status: s.status };
    if (s.hang) return "hang";
    switch (method) {
      case "eth_chainId": return { result: `0x${(s.chainId ?? 56).toString(16)}` };
      case "eth_getBalance": return { result: "0x4563918244f40000" }; // 5
      case "eth_getTransactionCount": return { result: `0x${raw.length.toString(16)}` };
      case "eth_estimateGas": return s.estimateError ? { error: { code: -32000, message: s.estimateError } } : { result: "0x30d40" }; // 200,000
      case "eth_maxPriorityFeePerGas": return { result: `0x${(s.priorityFee ?? 1_000_000n).toString(16)}` };
      case "eth_getBlockByNumber": return { result: { baseFeePerGas: "0x5f5e100", number: "0x1", timestamp: "0x1", hash: `0x${"11".repeat(32)}`, transactions: [], gasLimit: "0x1", gasUsed: "0x1" } };
      case "eth_sendRawTransaction": {
        if (s.send === "refuse") return { error: { code: -32000, message: "insufficient funds for gas * price + value" } };
        raw.push(p[0]);
        return s.send === "502" ? { status: 502 } : s.send === "hang" ? "hang" : { result: keccak256(p[0]) };
      }
      case "eth_getTransactionReceipt": {
        const i = raw.findIndex((t) => keccak256(t) === p[0]);
        if (i < 0 || i >= (s.noReceiptFrom ?? Infinity)) return { result: null };
        return { result: { status: "0x1", blockNumber: "0x1", gasUsed: "0x1", logs: [], transactionHash: p[0], effectiveGasPrice: "0x1", cumulativeGasUsed: "0x1", type: "0x2" } };
      }
      case "eth_call": {
        const { to, data } = p[0] as { to: string; data: string };
        const sel = data.slice(0, 10);
        if (sel === "0x70a08231") return { result: word(s.tokens ?? 0n) }; // balanceOf
        if (sel === "0xdd62ed3e") return { result: word(s.allowance ?? 0n) }; // allowance
        const result = BSC[`${to.toLowerCase()}:${QUOTES.includes(sel) ? data.slice(0, -64) : data}`];
        return result ? { result } : { error: { code: 3, message: `execution reverted: not recorded ${sel}`, data: s.revert } };
      }
      default: return { error: { code: -32601, message: `no ${method}` } };
    }
  });
  return { ...srv, raw, methods, txs: () => raw.map((t) => parseTransaction(t)) };
}

export interface Answered {
  error: boolean;
  text: string;
  body: any;
}

/** An MCP client on a server with this environment. `waitMs` shortens the time a call may take. */
export async function connect(env: Record<string, string>, waitMs?: number) {
  const floor = new Floor(loadConfig(env), env);
  if (waitMs !== undefined) floor.waitMs = waitMs;
  const server = new McpServer({ name: "floor", version: "0" });
  registerTools(server, floor);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "t", version: "0" });
  await client.connect(b);
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<Answered> => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    const text = r.content[0].text;
    let body: any = null;
    try {
      body = JSON.parse(text);
    } catch {
      // an error in words
    }
    return { error: r.isError === true, text, body };
  };
  return { floor, client, call, close: () => client.close() };
}
