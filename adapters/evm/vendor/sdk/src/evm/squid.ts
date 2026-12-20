

import { bytesToHex, encodeAbi, encodeCall } from "./abi.ts";
import { FLOOR_ROUTER_ADDRESSES, chainById } from "./chains.ts";
import { encodeRouterBuy } from "./router.ts";

export const SQUID_CALL = { Default: 0, FullTokenBalance: 1, FullNativeBalance: 2, CollectTokenBalance: 3 } as const;

export const SQUID_FULL = 0n;

const SOLANA_CHAINS: readonly (number | string)[] = [101, 1151111081099710, "solana", "solana-mainnet-beta"];

export type SquidHookCode = "SOLANA" | "RECIPIENT_IS_MULTICALL" | "BAD_RECIPIENT" | "NO_MINIMUM" | "NATIVE_QUOTE" | "NOT_WHOLE_UNITS" | "BAD_ADDRESS" | "BAD_ROUTER" | "BAD_PATH";

export class SquidHookError extends Error {
  readonly code: SquidHookCode;
  constructor(code: SquidHookCode, detail: string) {
    super(`squid: ${code}: ${detail}`);
    this.code = code;
    this.name = "SquidHookError";
  }
}

export type SquidHookCall = {
  chainType: "evm";
  callType: number;
  target: string;
  value: string;
  callData: string;
  payload: string;
  estimatedGas: string;
};

export type SquidHook = {
  provider: "FLOOR";
  description: string;
  calls: SquidHookCall[];
  fundToken?: string;
  fundAmount?: string;
};

export const SQUID_TOKEN_SCALE = 10n ** 12n;

export const SQUID_GAS = { transfer: 100_000, buy: 1_100_000, sell: 850_000, routerBuy: 1_300_000, passOn: 30_000 } as const;

type Common = {
  chainId: number | string;

  multicall: string;
  floorAmm: string;
  launchId: bigint;

  user: string;
  deadline: bigint;
};

const ZERO = "0x" + "0".repeat(40);
const lc = (a: string, what: string): string => {
  if (!/^0x[0-9a-fA-F]{40}$/.test(a)) throw new SquidHookError("BAD_ADDRESS", `${what} ${a}`);
  return a.toLowerCase();
};

function checkCommon(p: Common): void {
  if (SOLANA_CHAINS.includes(p.chainId)) throw new SquidHookError("SOLANA", `chain ${p.chainId}: hooks run on EVM chains only`);
}

function checkUser(p: Common): string {
  const user = lc(p.user, "user");
  if (user === lc(p.multicall, "multicall")) throw new SquidHookError("RECIPIENT_IS_MULTICALL", "the tokens would stay on SquidMulticall");
  if (user === ZERO || user === lc(p.floorAmm, "floorAmm")) throw new SquidHookError("BAD_RECIPIENT", user);
  return user;
}

const call = (callType: number, target: string, value: bigint, callData: string, payload: string, gas: number): SquidHookCall => ({
  chainType: "evm",
  callType,
  target,
  value: value.toString(),
  callData,
  payload,
  estimatedGas: String(gas),
});

export function buyHookErc20(p: Common & { quote: string; minTokensOut: bigint }): SquidHook {
  checkCommon(p);
  const user = checkUser(p);
  const quote = lc(p.quote, "quote");
  if (quote === ZERO) throw new SquidHookError("NATIVE_QUOTE", "buyFromBalance refuses a native quote: use buyHookNative");
  if (p.minTokensOut <= 0n) throw new SquidHookError("NO_MINIMUM", "minTokensOut must be > 0");
  const amm = lc(p.floorAmm, "floorAmm");
  return {
    provider: "FLOOR",
    description: "Buy a FLOOR launch token",
    calls: [
      call(SQUID_CALL.FullTokenBalance, quote, 0n, bytesToHex(encodeCall("transfer(address,uint256)", [amm, SQUID_FULL])), bytesToHex(encodeAbi(["address", "uint256"], [quote, 1n])), SQUID_GAS.transfer),
      call(SQUID_CALL.Default, amm, 0n, bytesToHex(encodeCall("buyFromBalance(uint256,uint256,address,address,uint256)", [p.launchId, p.minTokensOut, user, user, p.deadline])), "0x", SQUID_GAS.buy),
    ],
  };
}

export function squidRouterFor(chainId: number, slot: string): string | null {
  const chain = chainById(chainId);
  return chain === null ? null : (FLOOR_ROUTER_ADDRESSES[chain.key].find((r) => r.forCaller && r.slot === slot)?.address ?? null);
}

export function buyHookNative(p: Common & { router: string; swapData: string; minQuoteIn: bigint; minTokensOut: bigint | readonly bigint[]; quote: string; path?: readonly bigint[] }): SquidHook {
  checkCommon(p);
  const user = checkUser(p);
  const router = lc(p.router, "router");
  if (router === ZERO || router === lc(p.floorAmm, "floorAmm")) throw new SquidHookError("BAD_ROUTER", router);
  const chain = chainById(Number(p.chainId));
  if (chain !== null && FLOOR_ROUTER_ADDRESSES[chain.key].some((r) => !r.forCaller && r.address.toLowerCase() === router)) {
    throw new SquidHookError("BAD_ROUTER", `${router} is the earlier router build: use the newer build (forCaller: true)`);
  }
  const path = [...(p.path ?? [p.launchId])];
  const mins = typeof p.minTokensOut === "bigint" ? [p.minTokensOut] : [...p.minTokensOut];
  if (path.length === 0 || path[path.length - 1] !== p.launchId || mins.length !== path.length) throw new SquidHookError("BAD_PATH", "one minimum a hop, the path ends at launchId");
  if (p.minQuoteIn <= 0n || mins.some((m) => m <= 0n)) throw new SquidHookError("NO_MINIMUM", "minQuoteIn and every minTokensOut must be > 0");
  const quote = lc(p.quote, "quote");
  const buy = encodeRouterBuy({ path, tokenIn: ZERO, amountIn: 0n, swapData: p.swapData, minQuoteIn: p.minQuoteIn, minTokensOut: mins, to: user, deadline: p.deadline }, Number(p.chainId));
  const calls = [
    call(SQUID_CALL.FullNativeBalance, router, 0n, buy, "0x", SQUID_GAS.routerBuy),
    call(SQUID_CALL.FullNativeBalance, user, 0n, "0x", "0x", SQUID_GAS.passOn),
  ];

  if (quote !== ZERO) calls.push(call(SQUID_CALL.FullTokenBalance, quote, 0n, bytesToHex(encodeCall("transfer(address,uint256)", [user, SQUID_FULL])), bytesToHex(encodeAbi(["address", "uint256"], [quote, 1n])), SQUID_GAS.transfer));
  return { provider: "FLOOR", description: "Buy a FLOOR launch token with the native coin", calls };
}

export function sellHook(p: Common & { token: string; tokensIn: bigint; minQuoteOut: bigint; proceedsTo?: string }): SquidHook {
  checkCommon(p);
  lc(p.user, "user");
  if (p.tokensIn <= 0n || p.tokensIn % SQUID_TOKEN_SCALE !== 0n) throw new SquidHookError("NOT_WHOLE_UNITS", `${p.tokensIn} is not a positive multiple of ${SQUID_TOKEN_SCALE}`);
  if (p.minQuoteOut <= 0n) throw new SquidHookError("NO_MINIMUM", "minQuoteOut must be > 0");
  const to = lc(p.proceedsTo ?? p.multicall, "proceedsTo");
  if (to === ZERO) throw new SquidHookError("BAD_RECIPIENT", "proceedsTo");
  const token = lc(p.token, "token");
  const amm = lc(p.floorAmm, "floorAmm");
  const onMulticall = to === lc(p.multicall, "multicall");

  const user = onMulticall ? checkUser(p) : null;
  const calls = [
    call(SQUID_CALL.Default, token, 0n, bytesToHex(encodeCall("transfer(address,uint256)", [amm, p.tokensIn])), "0x", SQUID_GAS.transfer),
    call(SQUID_CALL.Default, amm, 0n, bytesToHex(encodeCall("sellFromBalance(uint256,uint256,address,uint256)", [p.launchId, p.minQuoteOut, to, p.deadline])), "0x", SQUID_GAS.sell),
  ];
  if (user !== null) calls.push(call(SQUID_CALL.FullTokenBalance, token, 0n, bytesToHex(encodeCall("transfer(address,uint256)", [user, SQUID_FULL])), bytesToHex(encodeAbi(["address", "uint256"], [token, 1n])), SQUID_GAS.transfer));
  return {
    provider: "FLOOR",
    description: "Sell a FLOOR launch token",
    calls,
    fundToken: token,
    fundAmount: p.tokensIn.toString(),
  };
}

export function encodeMulticallRun(calls: readonly SquidHookCall[]): string {
  const tuples = calls.map((c) => [BigInt(c.callType), c.target, BigInt(c.value), c.callData, c.payload]);
  return bytesToHex(encodeCall("run((uint8,address,uint256,bytes,bytes)[])", [tuples]));
}
