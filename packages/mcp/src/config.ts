// Configuration for the FLOOR MCP server, read once from the environment.

import { chainByName, CHAINS } from "@floorlaunchpad/sdk/config";
import type { ChainRow } from "@floorlaunchpad/sdk/config";
import { FLOOR_AMM_ADDRESS } from "@floorlaunchpad/sdk/evm/chains";

/** Public RPCs used when no FLOOR_RPC_<CHAIN> is set. Rate limited: set your own for real use. */
export const DEFAULT_RPCS: Readonly<Record<string, string>> = {
  solana: "https://api.mainnet-beta.solana.com",
  ethereum: "https://ethereum-rpc.publicnode.com",
  base: "https://mainnet.base.org",
  bsc: "https://bsc-rpc.publicnode.com",
  arbitrum: "https://arb1.arbitrum.io/rpc",
  hyperevm: "https://rpc.hyperliquid.xyz/evm",
};

export type TradingMode = "off" | "unsigned" | "live";

export interface ServerConfig {
  /** Partner API base URL and key (optional: unlocks listing, trades, candles and holders). */
  apiBase: string;
  apiKey: string | null;
  /** EVM private key (0x + 64 hex) used to sign on every EVM chain. */
  evmPrivateKey: `0x${string}` | null;
  /** Solana secret key: 64 bytes, as base58 or a JSON array (a `solana-keygen` file's contents). */
  solanaSecretKey: Uint8Array | null;
  /** off: quotes and reads only. unsigned: also return unsigned transactions. live: also sign and send. */
  trading: TradingMode;
  /** The highest slippage a tool call may ask for, in basis points. */
  maxSlippageBps: number;
  /** Per-trade spend caps by quote symbol, in whole units (e.g. SOL=1, ETH=0.05, USDC=100). */
  maxBuy: Readonly<Record<string, string>>;
  /** Chains a tool may touch; empty = every chain FLOOR runs on that has an RPC. */
  allowedChains: readonly string[];
  /** Solana priority fee, micro-lamports per compute unit (0 = none). */
  solanaPriorityMicroLamports: bigint;
}

function parseCaps(s: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (s ?? "").split(",").map((x) => x.trim()).filter(Boolean)) {
    const [k, v] = part.split("=").map((x) => x.trim());
    if (!k || !v || !/^\d+(\.\d+)?$/.test(v)) throw new Error(`FLOOR_MAX_BUY: "${part}" is not SYMBOL=amount`);
    out[k.toUpperCase()] = v;
  }
  return out;
}

function parseSolanaKey(s: string | undefined, base58Decode: (s: string) => Uint8Array): Uint8Array | null {
  if (!s) return null;
  const t = s.trim();
  const bytes = t.startsWith("[") ? Uint8Array.from(JSON.parse(t) as number[]) : base58Decode(t);
  if (bytes.length !== 64) throw new Error(`FLOOR_SOLANA_PRIVATE_KEY: ${bytes.length} bytes, want 64 (secret + public key)`);
  return bytes;
}

export function loadConfig(env: NodeJS.ProcessEnv, base58Decode: (s: string) => Uint8Array): ServerConfig {
  const evm = env.FLOOR_EVM_PRIVATE_KEY?.trim() || null;
  if (evm !== null && !/^0x[0-9a-fA-F]{64}$/.test(evm)) throw new Error("FLOOR_EVM_PRIVATE_KEY: want 0x and 64 hex digits");
  const solanaSecretKey = parseSolanaKey(env.FLOOR_SOLANA_PRIVATE_KEY, base58Decode);
  const hasKey = evm !== null || solanaSecretKey !== null;
  const trading = (env.FLOOR_TRADING?.trim() || (hasKey ? "live" : "unsigned")) as TradingMode;
  if (!["off", "unsigned", "live"].includes(trading)) throw new Error("FLOOR_TRADING: off, unsigned or live");
  const maxSlippageBps = Number(env.FLOOR_MAX_SLIPPAGE_BPS ?? 500);
  if (!Number.isInteger(maxSlippageBps) || maxSlippageBps < 0 || maxSlippageBps > 10_000) throw new Error("FLOOR_MAX_SLIPPAGE_BPS: 0..10000");
  return {
    apiBase: (env.FLOOR_API_BASE?.trim() || "https://floor.supply/api/v1").replace(/\/$/, ""),
    apiKey: env.FLOOR_API_KEY?.trim() || null,
    evmPrivateKey: evm as `0x${string}` | null,
    solanaSecretKey,
    trading,
    maxSlippageBps,
    maxBuy: parseCaps(env.FLOOR_MAX_BUY),
    allowedChains: (env.FLOOR_CHAINS ?? "").split(",").map((x) => x.trim()).filter(Boolean),
    solanaPriorityMicroLamports: BigInt(env.FLOOR_SOLANA_PRIORITY_FEE ?? 0),
  };
}

export interface ChainInfo {
  row: ChainRow;
  rpc: string | null;
  floorAmm: string | null;
}

/** Every chain the program runs on (TON excluded: the SDK does not export it), with its RPC if one is known. */
export function chainInfos(env: NodeJS.ProcessEnv, cfg: ServerConfig): ChainInfo[] {
  return CHAINS.filter((c) => c.family !== "ton")
    .filter((c) => cfg.allowedChains.length === 0 || cfg.allowedChains.includes(c.name))
    .map((row) => ({
      row,
      rpc: env[row.rpcEnv]?.trim() || DEFAULT_RPCS[row.name] || null,
      floorAmm: row.family === "evm" ? (row.floorAmmAddress ?? FLOOR_AMM_ADDRESS) : null,
    }));
}

export function chainInfo(infos: readonly ChainInfo[], name: string): ChainInfo {
  const info = infos.find((c) => c.row.name === name);
  if (!info) {
    const known = chainByName(name) ? `${name} is not enabled (FLOOR_CHAINS)` : `unknown chain ${name}`;
    throw new Error(`${known}; chains: ${infos.map((c) => c.row.name).join(", ")}`);
  }
  if (!info.rpc) throw new Error(`chain ${name} has no RPC: set ${info.row.rpcEnv}`);
  return info;
}
