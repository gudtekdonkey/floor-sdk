

import { bytesToHex, checksumAddress, decodeAbi, encodeAbi, encodeCall } from "./abi.ts";
import { chainById } from "./chains.ts";
import { AERODROME_SLIPSTREAM_KEY, UR_ADDRESS_THIS, UR_MSG_SENDER, UR_UNWRAP_WETH, UR_V3_SWAP_EXACT_IN, UR_WRAP_ETH, V4_NATIVE, v3Path, v4PoolKey, zapSwapData } from "./zap.ts";
import type { EdgeQuote, EdgeQuoter } from "../route/quote.ts";
import { EVM_NATIVE, coinKey } from "../route/graph.ts";

export const DEX_FAMILY = { v2: 1, v3: 2, universal: 3, solidly: 4, algebra: 5 } as const;

export type DexVenue = "uniswap" | "aerodrome" | "pancake" | "project-x" | "nest" | "ramses" | "hyperswap";
export type LegKind = "ur" | "ur-v4" | "v3-router" | "router02" | "algebra";

export type QuoteKind = "fee" | "tick" | "algebra" | "v4";

export interface VenueLeg {
  readonly chainId: number;
  readonly venue: DexVenue;
  readonly router: string;
  readonly quoter: string;
  readonly quoteKind: QuoteKind;
  readonly legKind: LegKind;

  readonly weth: string | null;

  readonly nativeView?: { readonly token: string; readonly scale: bigint };

  readonly keys: readonly number[];

  readonly urTail?: "minHop" | "isUni" | "none";

  readonly pathKey?: (key: number) => number;

  readonly v4TickOf?: Readonly<Record<number, number>>;
}

export interface VenueReads {

  simulate(a: { to: string; data: string }): Promise<string>;

  call(a: { to: string; data: string }): Promise<string>;
}

const SLOT_OF: Readonly<Record<DexVenue, string>> = {
  uniswap: "uniswap-ur", aerodrome: "aerodrome-ur", pancake: "pancake-ur", "project-x": "prjx", nest: "nest", ramses: "ramses-ur", hyperswap: "hyperswap",
};
const FEES_UNI = [100, 500, 3000, 10000] as const;
const FEES_PANCAKE = [100, 500, 2500, 10000] as const;
const WETH_OP = "0x4200000000000000000000000000000000000006";
const WHYPE = "0x5555555555555555555555555555555555555555";

const routerOf = (chainId: number, venue: DexVenue): string => {
  const r = chainById(chainId)?.zapRouters.find((z) => z.slot === SLOT_OF[venue]);
  if (!r) throw new Error(`no router row ${venue} on ${chainId}`);
  return checksumAddress(r.router);
};
const wethOf = (chainId: number): string => checksumAddress(chainById(chainId)?.wrappedNative ?? WETH_OP);

export const UNISWAP_V3_QUOTER: Readonly<Record<number, string>> = Object.freeze({
  1: "0x61fFE014bA17989E743c5F6cB21bF9697530B21e",
  8453: "0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a",
  56: "0x78D78E420Da98ad378D7799bE8f4AF69033EB077",
  42161: "0x61fFE014bA17989E743c5F6cB21bF9697530B21e",
  4663: "0x33e885eD0Ec9bF04EcfB19341582aADCb4c8A9E7",
  5042: "0x7DfD4F31be6814D2906BDE155c3e1B146EAc1468",
  99901: "0x204FAca1764B154221e35c0d20aBb3c525710498",
});

export const UNISWAP_V3_FEES: readonly number[] = Object.freeze([...FEES_UNI]);

function leg(chainId: number, venue: DexVenue, l: Omit<VenueLeg, "chainId" | "venue" | "router">): VenueLeg {
  return Object.freeze({ chainId, venue, router: routerOf(chainId, venue), ...l, quoter: checksumAddress(l.quoter) });
}
const uniswap = (chainId: number): VenueLeg =>
  leg(chainId, "uniswap", { quoter: UNISWAP_V3_QUOTER[chainId], quoteKind: "fee", legKind: "ur", weth: wethOf(chainId), keys: FEES_UNI, urTail: "minHop" });
const pancake = (chainId: number, weth: string): VenueLeg =>
  leg(chainId, "pancake", { quoter: "0xB048Bbc1Ee6b733FFfCFb9e9CeF7375518e25997", quoteKind: "fee", legKind: "ur", weth: checksumAddress(weth), keys: FEES_PANCAKE, urTail: "none" });
const ramsesKeys = [1, 5, 10, 50, 100, 200];

export const VENUE_LEGS: Readonly<Record<number, readonly VenueLeg[]>> = Object.freeze({
  1: [uniswap(1)],
  8453: [
    leg(8453, "aerodrome", { quoter: "0x254cF9E1E6e233aa1AC962CB9B05b2cfeAaE15b0", quoteKind: "tick", legKind: "ur", weth: checksumAddress(WETH_OP), keys: [1, 10, 50, 100, 200, 2000], urTail: "isUni", pathKey: (ts) => AERODROME_SLIPSTREAM_KEY | ts }),
    uniswap(8453),
    pancake(8453, WETH_OP),
  ],
  56: [pancake(56, "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c"), uniswap(56)],
  42161: [uniswap(42161)],
  999: [
    leg(999, "project-x", { quoter: "0x239F11a7A3E08f2B8110D4CA9F6B95d4c8865258", quoteKind: "fee", legKind: "v3-router", weth: checksumAddress(WHYPE), keys: FEES_UNI }),
    leg(999, "hyperswap", { quoter: "0x03A918028f22D9E1473B7959C927AD7425A45C7C", quoteKind: "fee", legKind: "router02", weth: checksumAddress(WHYPE), keys: FEES_UNI }),
    leg(999, "nest", { quoter: "0xBea20609A4772311c5b81F814Cd4f9ECaEF5DFAd", quoteKind: "algebra", legKind: "algebra", weth: checksumAddress(WHYPE), keys: [0] }),
    leg(999, "ramses", { quoter: "0x403Bf94fe505cA0F0b1563C350B57dCeC8303ECd", quoteKind: "tick", legKind: "ur", weth: checksumAddress(WHYPE), keys: ramsesKeys, urTail: "none" }),
  ],
  4663: [
    uniswap(4663),
    leg(4663, "ramses", { quoter: "0x4730e03EB4a58A5e20244062D5f9A99bCf5770a6", quoteKind: "tick", legKind: "ur", weth: checksumAddress("0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73"), keys: ramsesKeys, urTail: "none" }),
  ],

  99901: [
    leg(99901, "uniswap", { quoter: "0x379F556c5a748BD7Cc9baF0F7A344094Ac1814f5", quoteKind: "v4", legKind: "ur-v4", weth: checksumAddress(V4_NATIVE), keys: [3000, 10000], v4TickOf: { 3000: 60, 10000: 200 } }),
  ],

  5042: [
    leg(5042, "uniswap", { quoter: "0x7DfD4F31be6814D2906BDE155c3e1B146EAc1468", quoteKind: "fee", legKind: "ur", weth: null, nativeView: { token: checksumAddress("0x3600000000000000000000000000000000000000"), scale: 10n ** 12n }, keys: FEES_UNI, urTail: "minHop" }),
  ],
});

export function venueLegOf(chainId: number, router: string): VenueLeg | null {
  return (VENUE_LEGS[chainId] ?? []).find((l) => l.router.toLowerCase() === router.toLowerCase()) ?? null;
}

const FAMILY_OF_LEG: Readonly<Record<LegKind, number>> = { ur: DEX_FAMILY.universal, "ur-v4": DEX_FAMILY.universal, "v3-router": DEX_FAMILY.v3, router02: DEX_FAMILY.v3, algebra: DEX_FAMILY.algebra };

export const WIRED_DEX_FAMILIES: readonly number[] = Object.freeze([DEX_FAMILY.v2, DEX_FAMILY.universal, DEX_FAMILY.v3, DEX_FAMILY.algebra]);
export const dexFamilyWired = (family: number): boolean => WIRED_DEX_FAMILIES.includes(family);

export const wiredLegOf = (chainId: number, family: number, dex: string): VenueLeg | null => {
  const l = venueLegOf(chainId, dex);
  return l !== null && FAMILY_OF_LEG[l.legKind] === family ? l : null;
};

export const dexLegWired = (chainId: number, family: number, dex: string): boolean =>
  family === DEX_FAMILY.v2 || (dexFamilyWired(family) && wiredLegOf(chainId, family, dex) !== null);

export const legTokenOf = (l: VenueLeg, native: boolean, token: string): string =>
  native ? (l.weth ?? (l.nativeView as { token: string }).token) : checksumAddress(token);

const QUOTE_SIG: Readonly<Record<QuoteKind, string>> = {
  fee: "quoteExactInputSingle((address,address,uint256,uint24,uint160))",
  tick: "quoteExactInputSingle((address,address,uint256,int24,uint160))",
  algebra: "quoteExactInputSingle((address,address,uint256,uint160))",
  v4: "quoteExactInputSingle(((address,address,uint24,int24,address),bool,uint128,bytes))",
};

const v4PoolAt = (l: VenueLeg, key: number): { fee: number; tickSpacing: number } | null => {
  const tickSpacing = l.v4TickOf?.[key];
  return tickSpacing === undefined ? null : { fee: key, tickSpacing };
};

const firstWord = (hex: string): bigint | null => {
  const h = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (h.length < 64) return null;
  const out = BigInt("0x" + h.slice(0, 64));
  return out > 0n ? out : null;
};

async function quoteAt(reads: VenueReads, l: VenueLeg, tokenIn: string, tokenOut: string, amountIn: bigint, key: number): Promise<bigint | null> {
  try {
    let data: string;
    if (l.quoteKind === "v4") {
      const pool = v4PoolAt(l, key);
      if (pool === null || amountIn >= 1n << 128n) return null;
      const { key: k, zeroForOne } = v4PoolKey(tokenIn, tokenOut, pool);
      data = bytesToHex(encodeCall(QUOTE_SIG.v4, [[[k.currency0, k.currency1, BigInt(k.fee), BigInt(k.tickSpacing), k.hooks], zeroForOne, amountIn, "0x"]]));
    } else {
      const tail = l.quoteKind === "algebra" ? [] : [BigInt(key)];
      data = bytesToHex(encodeCall(QUOTE_SIG[l.quoteKind], [[tokenIn, tokenOut, amountIn, ...tail, 0n]]));
    }
    return firstWord(await reads.simulate({ to: l.quoter, data }));
  } catch {
    return null;
  }
}

export async function bestVenueHop(reads: VenueReads, l: VenueLeg, a: { fromNative: boolean; from: string; toNative: boolean; to: string; amountIn: bigint }): Promise<{ key: number; out: bigint } | null> {
  if (a.fromNative && a.toNative) return null;
  const tokenIn = legTokenOf(l, a.fromNative, a.from);
  const tokenOut = legTokenOf(l, a.toNative, a.to);
  if (tokenIn === tokenOut) return null;
  const scale = l.nativeView?.scale ?? 1n;
  if (a.fromNative && a.amountIn % scale !== 0n) return null;
  const amountIn = a.fromNative ? a.amountIn / scale : a.amountIn;
  if (amountIn <= 0n) return null;
  const outs = await Promise.all(l.keys.map(async (key) => ({ key, out: await quoteAt(reads, l, tokenIn, tokenOut, amountIn, key) })));
  let best: { key: number; out: bigint } | null = null;
  for (const o of outs) if (o.out !== null && (best === null || o.out > best.out)) best = { key: o.key, out: o.out };
  return best === null ? null : { key: best.key, out: a.toNative ? best.out * scale : best.out };
}

const UR_EXECUTE = "execute(bytes,bytes[],uint256)";
const SWAP_HEAD = ["address", "uint256", "uint256", "bytes", "bool"];
const cmdsHex = (cs: readonly number[]): string => "0x" + cs.map((c) => c.toString(16).padStart(2, "0")).join("");
const enc = (types: string[], values: unknown[]): string => bytesToHex(encodeAbi(types, values as never));
const call = (sig: string, values: unknown[]): string => bytesToHex(encodeCall(sig, values as never));

const V3_SWAP = "exactInputSingle((address,address,uint24,address,uint256,uint256,uint256,uint160))";
const R02_SWAP = "exactInputSingle((address,address,uint24,address,uint256,uint256,uint160))";
const ALG_SWAP = "exactInputSingle((address,address,address,uint256,uint256,uint256,uint160))";

export interface LegCall { fromNative: boolean; from: string; toNative: boolean; to: string; key: number; amountIn: bigint; minOut: bigint; recipient: string; deadline: bigint }

export function venueLegData(l: VenueLeg, a: LegCall): string {
  if (a.amountIn <= 0n || a.minOut <= 0n) throw new RangeError("a leg needs an amount and a minimum");
  if (a.fromNative && a.toNative) throw new RangeError("a leg swaps the coin into itself");
  const tokenIn = legTokenOf(l, a.fromNative, a.from);
  const tokenOut = legTokenOf(l, a.toNative, a.to);
  if (tokenIn === tokenOut) throw new RangeError("a leg swaps a coin into itself");
  if (!l.keys.includes(a.key)) throw new RangeError("a leg at a key its venue does not ask");
  const recipient = checksumAddress(a.recipient);
  if (l.legKind === "ur-v4") {

    const pool = v4PoolAt(l, a.key);
    if (pool === null) throw new RangeError("a v4 leg at a key with no pool");
    return zapSwapData({ family: "uniswap-ur", route: { tokens: [tokenIn, tokenOut], v4: pool }, amountIn: a.amountIn, minQuoteOut: a.minOut, zap: recipient, deadline: a.deadline });
  }
  if (l.legKind === "ur") {
    const scale = l.nativeView?.scale ?? 1n;
    if (a.fromNative && a.amountIn % scale !== 0n) throw new RangeError("a native amount the view cannot carry");
    const amountIn = a.fromNative ? a.amountIn / scale : a.amountIn;

    const minOut = a.toNative && l.nativeView ? (a.minOut + scale - 1n) / scale : a.minOut;
    const wrap = l.weth !== null;
    const path = v3Path([tokenIn, tokenOut], [(l.pathKey ?? ((k: number) => k))(a.key)]);
    const swapTo = a.toNative && wrap ? UR_ADDRESS_THIS : UR_MSG_SENDER;
    const head = [swapTo, amountIn, minOut, path, false];
    const swap = l.urTail === "minHop" ? enc([...SWAP_HEAD, "uint256[]"], [...head, []]) : l.urTail === "isUni" ? enc([...SWAP_HEAD, "bool"], [...head, false]) : enc(SWAP_HEAD, head);
    const cmds: number[] = [];
    const inputs: string[] = [];
    if (a.fromNative && wrap) { cmds.push(UR_WRAP_ETH); inputs.push(enc(["address", "uint256"], [UR_ADDRESS_THIS, amountIn])); }
    cmds.push(UR_V3_SWAP_EXACT_IN); inputs.push(swap);
    if (a.toNative && wrap) { cmds.push(UR_UNWRAP_WETH); inputs.push(enc(["address", "uint256"], [UR_MSG_SENDER, minOut])); }
    return call(UR_EXECUTE, [cmdsHex(cmds), inputs, a.deadline]);
  }

  if (l.legKind === "algebra") {
    const swap = (to: string): string => call(ALG_SWAP, [[tokenIn, tokenOut, to, a.deadline, a.amountIn, a.minOut, 0n]]);
    if (!a.toNative) return swap(recipient);

    return call("multicall(bytes[])", [[swap(V4_NATIVE), call("unwrapWNativeToken(uint256,address)", [a.minOut, recipient])]]);
  }
  if (l.legKind === "v3-router") {
    const swap = (to: string): string => call(V3_SWAP, [[tokenIn, tokenOut, BigInt(a.key), to, a.deadline, a.amountIn, a.minOut, 0n]]);
    if (!a.toNative) return swap(recipient);
    return call("multicall(bytes[])", [[swap(l.router), call("unwrapWETH9(uint256,address)", [a.minOut, recipient])]]);
  }
  const swap = (to: string): string => call(R02_SWAP, [[tokenIn, tokenOut, BigInt(a.key), to, a.amountIn, a.minOut, 0n]]);
  const calls = a.toNative ? [swap(UR_ADDRESS_THIS), call("unwrapWETH9(uint256,address)", [a.minOut, recipient])] : [swap(recipient)];
  return call("multicall(uint256,bytes[])", [a.deadline, calls]);
}

export function uniswapLegData(top: { weth: string }, a: { tokenIn: string; tokenOut: string; nativeIn: boolean; nativeOut: boolean; fee: number; amountIn: bigint; minOut: bigint; deadline: bigint }): string {
  if (a.amountIn <= 0n || a.minOut <= 0n) throw new RangeError("a Uniswap leg needs an amount and a minimum");
  if (a.nativeIn && a.nativeOut) throw new RangeError("a Uniswap leg swaps the coin into itself");
  const tokenIn = a.nativeIn ? checksumAddress(top.weth) : checksumAddress(a.tokenIn);
  const tokenOut = a.nativeOut ? checksumAddress(top.weth) : checksumAddress(a.tokenOut);
  if (tokenIn === tokenOut) throw new RangeError("a Uniswap leg swaps a coin into itself");
  const swapTo = a.nativeOut ? UR_ADDRESS_THIS : UR_MSG_SENDER;
  const swap = enc([...SWAP_HEAD, "uint256[]"], [swapTo, a.amountIn, a.minOut, v3Path([tokenIn, tokenOut], [a.fee]), false, []]);
  const cmds: number[] = [];
  const inputs: string[] = [];
  if (a.nativeIn) { cmds.push(UR_WRAP_ETH); inputs.push(enc(["address", "uint256"], [UR_ADDRESS_THIS, a.amountIn])); }
  cmds.push(UR_V3_SWAP_EXACT_IN); inputs.push(swap);
  if (a.nativeOut) { cmds.push(UR_UNWRAP_WETH); inputs.push(enc(["address", "uint256"], [UR_MSG_SENDER, a.minOut])); }
  return call(UR_EXECUTE, [cmdsHex(cmds), inputs, a.deadline]);
}

export interface DexEdgeRaw { readonly provider: "dex"; readonly family: number; readonly dex: string; readonly path: readonly string[]; readonly from: string; readonly to: string; readonly chainId?: number; readonly key?: number }
export const isDexEdgeRaw = (raw: unknown): raw is DexEdgeRaw =>
  typeof raw === "object" && raw !== null && (raw as { provider?: unknown }).provider === "dex";

export interface DexEdgeRow { chainId: number; router: string; family: number }

const isNative = (coin: string): boolean => coinKey(coin) === EVM_NATIVE;

export function legMinOut(out: bigint, slippageBps: number): bigint {
  const m = (out * BigInt(10_000 - slippageBps)) / 10_000n;
  return m > 0n ? m : 1n;
}

const WETH_CACHE = new WeakMap<object, Map<string, Promise<string>>>();

function v2WethOf(reads: VenueReads, dex: string): Promise<string> {
  let m = WETH_CACHE.get(reads);
  if (m === undefined) { m = new Map(); WETH_CACHE.set(reads, m); }
  const k = dex.toLowerCase();
  let hit = m.get(k);
  if (hit === undefined) {
    hit = reads.call({ to: dex, data: call("WETH()", []) }).then((h) => checksumAddress(decodeAbi(["address"], h)[0] as string));
    m.set(k, hit);
    const mm = m;
    hit.catch(() => { mm.delete(k); });
  }
  return hit;
}

async function v2PathOf(reads: VenueReads, dex: string, from: string, to: string): Promise<string[]> {
  const weth = isNative(from) || isNative(to) ? await v2WethOf(reads, dex) : null;
  const tok = (c: string): string => (isNative(c) ? (weth as string) : checksumAddress(c));
  const path = [tok(from), tok(to)];
  if (path[0] === path[1]) throw new RangeError("the edge leg swaps a coin into itself");
  return path;
}

function v2EdgeQuoter(reads: VenueReads, dex: string): EdgeQuoter {
  return async (req): Promise<EdgeQuote> => {
    const path = await v2PathOf(reads, dex, req.from, req.to);
    const amounts = decodeAbi(["uint256[]"], await reads.call({ to: dex, data: call("getAmountsOut(uint256,address[])", [req.amountIn, path]) }))[0] as bigint[];
    const out = amounts[amounts.length - 1] ?? 0n;
    if (amounts.length !== path.length || amounts[0] !== req.amountIn || out <= 0n) throw new RangeError("no edge route");
    const raw: DexEdgeRaw = { provider: "dex", family: DEX_FAMILY.v2, dex, path, from: req.from, to: req.to };
    return { inAmount: req.amountIn, outAmount: out, minOut: legMinOut(out, req.slippageBps), raw };
  };
}

function venueEdgeQuoter(reads: VenueReads, row: DexEdgeRow): EdgeQuoter {
  return async (req): Promise<EdgeQuote> => {
    const l = wiredLegOf(row.chainId, row.family, row.router);
    if (l === null) throw new RangeError("no edge route");
    const fromNative = isNative(req.from), toNative = isNative(req.to);
    const path = [legTokenOf(l, fromNative, req.from), legTokenOf(l, toNative, req.to)];
    if (path[0] === path[1]) throw new RangeError("the edge leg swaps a coin into itself");
    const hop = await bestVenueHop(reads, l, { fromNative, from: path[0], toNative, to: path[1], amountIn: req.amountIn });
    if (hop === null) throw new RangeError("no edge route");
    const raw: DexEdgeRaw = { provider: "dex", family: row.family, dex: l.router, path, from: req.from, to: req.to, chainId: row.chainId, key: hop.key };
    return { inAmount: req.amountIn, outAmount: hop.out, minOut: legMinOut(hop.out, req.slippageBps), raw };
  };
}

export function dexEdgeQuoter(row: DexEdgeRow, reads: VenueReads): EdgeQuoter {
  return row.family === DEX_FAMILY.v2 ? v2EdgeQuoter(reads, row.router) : venueEdgeQuoter(reads, row);
}

const V2_ETH_FOR_TOKENS = "swapExactETHForTokens(uint256,address[],address,uint256)";
const V2_TOKENS_FOR_TOKENS = "swapExactTokensForTokens(uint256,uint256,address[],address,uint256)";
const V2_TOKENS_FOR_ETH = "swapExactTokensForETH(uint256,uint256,address[],address,uint256)";

export function dexSwapData(raw: unknown, p: { amountIn: bigint; minOut: bigint; recipient: string; deadline: bigint }): string {
  if (!isDexEdgeRaw(raw) || !dexFamilyWired(raw.family)) throw new RangeError("edge build refused");
  if (p.amountIn <= 0n || p.minOut <= 0n) throw new RangeError("edge build refused");
  if (raw.family !== DEX_FAMILY.v2) {
    const l = raw.chainId === undefined ? null : wiredLegOf(raw.chainId, raw.family, raw.dex);
    if (l === null || raw.key === undefined || raw.path.length !== 2) throw new RangeError("edge build refused");
    return venueLegData(l, { fromNative: isNative(raw.from), from: raw.path[0], toNative: isNative(raw.to), to: raw.path[1], key: raw.key, amountIn: p.amountIn, minOut: p.minOut, recipient: p.recipient, deadline: p.deadline });
  }
  const path = [...raw.path];
  if (isNative(raw.from)) return call(V2_ETH_FOR_TOKENS, [p.minOut, path, p.recipient, p.deadline]);
  if (isNative(raw.to)) return call(V2_TOKENS_FOR_ETH, [p.amountIn, p.minOut, path, p.recipient, p.deadline]);
  return call(V2_TOKENS_FOR_TOKENS, [p.amountIn, p.minOut, path, p.recipient, p.deadline]);
}
