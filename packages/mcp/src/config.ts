// Configuration for the FLOOR MCP server, read once from the environment. A blank variable counts as not set. No
// message here repeats a value: a key typed into the wrong field must not end up in a client's log.

import { isAddress } from "viem";
import { base58Decode } from "@floorlaunchpad/sdk/codec";
import { chainByName, CHAINS } from "@floorlaunchpad/sdk/config";
import type { ChainRow } from "@floorlaunchpad/sdk/config";
import { FLOOR_AMM_ADDRESS } from "@floorlaunchpad/sdk/evm/chains";

/** The public RPC of every chain this server serves, used when no FLOOR_RPC_<CHAIN> is set. Rate limited: set your own for real use. */
export const DEFAULT_RPCS: Readonly<Record<string, string>> = {
  solana: "https://api.mainnet-beta.solana.com",
  ethereum: "https://ethereum-rpc.publicnode.com",
  base: "https://mainnet.base.org",
  bsc: "https://bsc-rpc.publicnode.com",
  arbitrum: "https://arb1.arbitrum.io/rpc",
  hyperevm: "https://rpc.hyperliquid.xyz/evm",
  arc: "https://rpc.mainnet.arc.io",
  robinhood: "https://rpc.mainnet.chain.robinhood.com",
  elysium: "https://rpc.elysium.kinetiq.xyz",
};

/** The most a network may charge for one EVM transaction, by native coin, unless FLOOR_MAX_NETWORK_FEE says otherwise. */
export const DEFAULT_MAX_NETWORK_FEE: Readonly<Record<string, string>> = { ETH: "0.02", BNB: "0.05", HYPE: "0.5", USDC: "5" };

/**
 * The Partner API's network id for each chain (its own short ids: floor.supply/api/v1/openapi.json). Tools take
 * either the chain's name ("ethereum") or this id ("eth").
 */
export const PARTNER_IDS: Readonly<Record<string, string>> = {
  solana: "sol", ethereum: "eth", base: "base", bsc: "bsc", arbitrum: "arb", arc: "arc", robinhood: "rh", hyperevm: "hyper", elysium: "elysium",
};

/** A chain's name from its name, its Partner API id or "bnb", case ignored; unknown names pass through unchanged. */
export function chainName(chain: string): string {
  const c = chain.trim().toLowerCase();
  if (c === "bnb") return "bsc";
  return Object.entries(PARTNER_IDS).find(([, id]) => id === c)?.[0] ?? c;
}

/** The Partner API's network id for a chain (given by name or id). */
export function partnerChainId(chain: string): string {
  const id = PARTNER_IDS[chainName(chain)];
  if (!id) throw new Error(`chain ${chain} is not served by the Partner API`);
  return id;
}

export const isSolanaAddress = (a: string): boolean => {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)) return false;
  return base58Decode(a).length === 32;
};
/** A 0x address; a mixed-case one must fit its checksum, so a mistyped digit is refused. */
export const isEvmAddress = (a: string): boolean => isAddress(a);

export type TradingMode = "off" | "unsigned" | "live";
/** Amounts by coin symbol (upper case) or coin address, in whole units. */
export type Caps = Readonly<Record<string, string>>;

export interface ServerConfig {
  /** Partner API base URL and key (optional: unlocks ranked listing, trades, candles and holders). */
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
  /** The highest price impact a trade may have, in basis points; null = a warning only. */
  maxPriceImpactBps: number | null;
  /** Spend caps for each buy, by quote coin. "none": the owner wants no cap. null: not set, so live buys are refused. */
  maxBuy: Caps | "none" | null;
  /** The most one EVM transaction may cost in network fee, by native coin. */
  maxNetworkFee: Caps;
  /** Addresses besides the server's own wallet that a live trade may pay to. */
  recipients: readonly string[];
  /** Chains a tool may touch; empty = every chain this server serves. */
  allowedChains: readonly string[];
  /** Solana priority fee, micro-lamports per compute unit (0 = none). */
  solanaPriorityMicroLamports: bigint;
}

const list = (s: string | undefined): string[] => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);

function parseCaps(name: string, s: string | undefined): Record<string, string> {
  return Object.fromEntries(list(s).map((part, i) => {
    const m = /^([^=\s]+)\s*=\s*(\d+(?:\.\d+)?)$/.exec(part);
    if (!m) throw new Error(`${name}: entry ${i + 1} is not COIN=amount, such as SOL=0.25`);
    return [m[1].toUpperCase(), m[2]];
  }));
}

function parseSolanaKey(s: string | undefined): Uint8Array | null {
  if (!s) return null;
  let bytes: unknown;
  try {
    bytes = s.startsWith("[") ? JSON.parse(s) : [...base58Decode(s)];
  } catch {
    bytes = null; // the parser's own message quotes the key
  }
  if (!Array.isArray(bytes) || bytes.length !== 64 || !bytes.every((b) => Number.isInteger(b) && b >= 0 && b <= 255)) {
    throw new Error("FLOOR_SOLANA_PRIVATE_KEY: not a base58 secret key of 64 bytes, nor a JSON array of 64 numbers from 0 to 255");
  }
  return Uint8Array.from(bytes as number[]);
}

/** Only https, so nobody on the way can read the API key or change a balance or a price; http is for this computer. */
function url(name: string, s: string): string {
  let u: URL | null = null;
  try {
    u = new URL(s);
  } catch {
    // not a URL: refused below
  }
  if (!u || (u.protocol !== "https:" && !(u.protocol === "http:" && isLocal(u.hostname)))) throw new Error(`${name}: want an https:// address (http:// only for localhost)`);
  return s;
}
export const isLocal = (hostname: string): boolean => ["localhost", "127.0.0.1", "[::1]"].includes(hostname);

function whole(name: string, s: string | undefined, max: number): number | null {
  if (s === undefined) return null;
  if (!/^\d+$/.test(s) || Number(s) > max) throw new Error(`${name}: a whole number, 0 to ${max}`);
  return Number(s);
}

export function loadConfig(env: NodeJS.ProcessEnv): ServerConfig {
  const v = (name: string): string | undefined => env[name]?.trim() || undefined;
  const evm = v("FLOOR_EVM_PRIVATE_KEY") ?? null;
  if (evm !== null && !/^0x[0-9a-fA-F]{64}$/.test(evm)) throw new Error("FLOOR_EVM_PRIVATE_KEY: want 0x and 64 hex digits");
  const trading = (v("FLOOR_TRADING")?.toLowerCase() ?? "unsigned") as TradingMode;
  if (!["off", "unsigned", "live"].includes(trading)) throw new Error("FLOOR_TRADING: off, unsigned or live");
  const caps = v("FLOOR_MAX_BUY");
  const recipients = list(v("FLOOR_RECIPIENTS"));
  recipients.forEach((r, i) => {
    if (!isSolanaAddress(r) && !isEvmAddress(r)) throw new Error(`FLOOR_RECIPIENTS: entry ${i + 1} is not a Solana address or a 0x address with the right checksum`);
  });
  const allowedChains = list(v("FLOOR_CHAINS")).map(chainName);
  allowedChains.forEach((c, i) => {
    if (!served(chainByName(c))) throw new Error(`FLOOR_CHAINS: entry ${i + 1} is not one of ${CHAINS.filter(served).map((x) => x.name).join(", ")}`);
  });
  for (const c of CHAINS) if (v(c.rpcEnv)) url(c.rpcEnv, v(c.rpcEnv)!);
  return {
    apiBase: url("FLOOR_API_BASE", v("FLOOR_API_BASE") ?? "https://floor.supply/api/v1").replace(/\/$/, ""),
    apiKey: v("FLOOR_API_KEY") ?? null,
    evmPrivateKey: evm as `0x${string}` | null,
    solanaSecretKey: parseSolanaKey(v("FLOOR_SOLANA_PRIVATE_KEY")),
    trading,
    maxSlippageBps: whole("FLOOR_MAX_SLIPPAGE_BPS", v("FLOOR_MAX_SLIPPAGE_BPS"), 10_000) ?? 500,
    maxPriceImpactBps: whole("FLOOR_MAX_PRICE_IMPACT_BPS", v("FLOOR_MAX_PRICE_IMPACT_BPS"), 1_000_000),
    maxBuy: caps === undefined ? null : caps.toLowerCase() === "none" ? "none" : parseCaps("FLOOR_MAX_BUY", caps),
    maxNetworkFee: { ...DEFAULT_MAX_NETWORK_FEE, ...parseCaps("FLOOR_MAX_NETWORK_FEE", v("FLOOR_MAX_NETWORK_FEE")) },
    recipients,
    allowedChains,
    solanaPriorityMicroLamports: BigInt(whole("FLOOR_SOLANA_PRIORITY_FEE", v("FLOOR_SOLANA_PRIORITY_FEE"), 100_000_000) ?? 0),
  };
}

/** The buy caps in one line, for floor_server_info and the start-up line. */
export function capsText(cfg: ServerConfig): string {
  if (cfg.maxBuy === "none") return "no cap on a buy (FLOOR_MAX_BUY=none)";
  if (cfg.maxBuy === null) return cfg.trading === "live" ? "FLOOR_MAX_BUY is not set: every buy is refused until it is" : "no cap set (FLOOR_MAX_BUY)";
  return `each buy at most ${Object.entries(cfg.maxBuy).map(([k, x]) => `${x} ${k}`).join(", ")}; a buy in any other coin is refused`;
}

export interface ChainInfo {
  row: ChainRow;
  rpc: string;
  floorAmm: string | null;
}

/** TON is left out: the SDK does not export its TON module. */
const served = (c: ChainRow | undefined): boolean => c !== undefined && c.family !== "ton";

/** Every chain this server serves, with its RPC. */
export function chainInfos(env: NodeJS.ProcessEnv, cfg: ServerConfig): ChainInfo[] {
  return CHAINS.filter(served)
    .filter((c) => cfg.allowedChains.length === 0 || cfg.allowedChains.includes(c.name))
    .map((row) => ({
      row,
      rpc: env[row.rpcEnv]?.trim() || DEFAULT_RPCS[row.name],
      floorAmm: row.family === "evm" ? (row.floorAmmAddress ?? FLOOR_AMM_ADDRESS) : null,
    }));
}

export function chainInfo(infos: readonly ChainInfo[], chain: string): ChainInfo {
  const name = chainName(chain);
  const info = infos.find((c) => c.row.name === name);
  if (!info) {
    const row = chainByName(name);
    const known = !row ? `unknown chain ${name}` : served(row) ? `${name} is not enabled (FLOOR_CHAINS)` : `${name} is not served by this server`;
    throw new Error(`${known}; chains: ${infos.map((c) => c.row.name).join(", ")}`);
  }
  return info;
}
