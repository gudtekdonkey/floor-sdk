

import { bytesToHex, checksumAddress, create2Address, encodeAbi, hexToBytes } from "./abi.ts";
import { keccak256 } from "./keccak.ts";
import type { ZapFamily, ZapUrFork } from "./zap.ts";
import { CHAIN_REGISTRY, EVM_CHAIN_SLUGS } from "../config/registry.gen.ts";

export type ChainKey = (typeof EVM_CHAIN_SLUGS)[number];

export interface ZapRouter {

  slot: string;
  amm: string;
  router: string;
  family: ZapFamily;
  confidence: "HIGH" | "MEDIUM" | "MEDIUM–HIGH";

  optional: boolean;

  forkEncoding?: boolean;

  urFork?: ZapUrFork;

  zap: string | null;
}

export interface EvmChain {
  key: ChainKey;
  chainId: number;
  name: string;
  nativeSymbol: string;

  wrappedNative: string | null;
  zapRouters: readonly ZapRouter[];

  maxFloorHops?: number;

  v2DayOne?: false;
  notes: readonly string[];
}

function strict(a: string): string {
  const c = checksumAddress(a);
  const body = a.slice(2);
  if (body !== body.toLowerCase() && body !== body.toUpperCase() && a !== c) throw new RangeError(`${a} is not its EIP-55 checksum ${c}`);
  return c;
}

type ZapRouterSpec = Omit<ZapRouter, "zap">;

const UR_FORK_OF_SLOT: Readonly<Record<string, ZapUrFork>> = { "aerodrome-ur": "aerodrome", "pancake-ur": "pancake", "ramses-ur": "ramses" };
function urForkOf(slot: string): ZapUrFork {
  const f = UR_FORK_OF_SLOT[slot];
  if (!f) throw new RangeError(`the UR fork row ${slot} names no fork`);
  return f;
}

const r = (slot: string, amm: string, router: string, family: ZapFamily, confidence: ZapRouter["confidence"], optional = false, forkEncoding = false): ZapRouterSpec => ({
  slot,
  amm,
  router: strict(router),
  family,
  confidence,
  optional,
  ...(forkEncoding ? { forkEncoding, urFork: urForkOf(slot) } : {}),
});

export const FLOOR_ZAP_ADDRESSES: Readonly<Record<ChainKey, Readonly<Record<string, string>>>> = {
  ethereum: { "uniswap-ur": strict("0x56F22be922Ffc9e955169E0673D3Ae42B1151995") },
  base: {
    "aerodrome-ur": strict("0xD8329A195F26c27A911B5CE697B11947984dc0d1"),
    "uniswap-ur": strict("0x56F22be922Ffc9e955169E0673D3Ae42B1151995"),
    "pancake-ur": strict("0xE4335AaC829a788bb6988A372edfe3Cda41B0931"),
  },
  bsc: {
    "pancake-ur": strict("0xE4335AaC829a788bb6988A372edfe3Cda41B0931"),
    "uniswap-ur": strict("0x56F22be922Ffc9e955169E0673D3Ae42B1151995"),
  },
  arbitrum: { "uniswap-ur": strict("0x56F22be922Ffc9e955169E0673D3Ae42B1151995") },
  hyperevm: {
    prjx: strict("0x02E658B2B205F76850Cf6d584477A58cD797e46a"),
    nest: strict("0x93aC608AA016271BBB92924C3838a0b550c34ce1"),
    "ramses-ur": strict("0x4b22d4b3F104D76aB92A2CA4E5E4A08A27F18f52"),
    hyperswap: strict("0x782DB7e687E16Bfe00C9a0CE41A76A7cC507566F"),
  },
  robinhood: {
    "uniswap-ur": strict("0x56F22be922Ffc9e955169E0673D3Ae42B1151995"),
    "ramses-ur": strict("0x4b22d4b3F104D76aB92A2CA4E5E4A08A27F18f52"),
  },
  arc: { "uniswap-ur": strict("0x56F22be922Ffc9e955169E0673D3Ae42B1151995") },
  elysium: { "uniswap-ur": strict("0x56F22be922Ffc9e955169E0673D3Ae42B1151995") },
};

function withBookedZaps(key: ChainKey, rows: readonly ZapRouterSpec[]): ZapRouter[] {
  const book = FLOOR_ZAP_ADDRESSES[key];
  return rows.map((row) => ({ ...row, zap: book[row.slot] ?? null }));
}

const ROUTER_PROXY_INITCODE = "0x67363d3d37363d34f03d5260086018f3";

export function floorRouterAddressV2(p: { deployer: string; slot: string }): string {
  let slot32: Uint8Array = new Uint8Array(32);
  if (/^0x[0-9a-fA-F]{64}$/.test(p.slot)) slot32 = hexToBytes(p.slot);
  else {
    const name = new TextEncoder().encode(p.slot);
    if (name.length === 0 || name.length > 32) throw new RangeError("a slot name is 1 to 32 bytes");
    slot32.set(name);
  }
  const proxySalt = bytesToHex(keccak256(encodeAbi(["string", "bytes32"], ["floor-router.v1.FloorRouter", bytesToHex(slot32)])));
  const proxy = create2Address({ deployer: p.deployer, salt: proxySalt, initCode: ROUTER_PROXY_INITCODE });
  return checksumAddress(bytesToHex(keccak256(hexToBytes("0xd694" + proxy.slice(2) + "01")).slice(12)));
}

export const FLOOR_ROUTER_DEPLOYER_EARLIER = "0x3e70158e54E91d2984c0F3B66ce2cE730d1E0e11";

export const FLOOR_ROUTER_DEPLOYER_FOR = "0xF100d298F684d86612c06484dFcdF67Be50FBe54";

export const FLOOR_ROUTER_SLOTS_FOR: Readonly<Record<string, string>> = {
  "uniswap-ur": "0x756e69737761702d757200000000000000000000000000000000000001ad3b9e",
  "aerodrome-ur": "0x6165726f64726f6d652d75720000000000000000000000000000000005132a9d",
  "pancake-ur": "0x70616e63616b652d7572000000000000000000000000000000000000009e7fe0",
  prjx: "0x70726a7800000000000000000000000000000000000000000000000001e7f80d",
  nest: "0x6e65737400000000000000000000000000000000000000000000000002201db1",
  "ramses-ur": "0x72616d7365732d7572000000000000000000000000000000000000000186a9db",
  hyperswap: "0x6879706572737761700000000000000000000000000000000000000004539830",
};

const ROUTER_EARLIER: Readonly<Record<string, string>> = {
  "aerodrome-ur": "0xc662617d009fded9ea074ba9e4fafdccffbb7e12",
  "uniswap-ur": "0xb7acc822eb51226277b1ac3814e90ba6c71fcfde",
  "pancake-ur": "0xd862571b9027df6dfadda6c17786d70329e26982",
  prjx: "0x34c41c05ed27fc8ab0ac21c74c1d4640756563e7",
  nest: "0x58da2a3f4ee02373c2ff130914aa99d987917c8a",
  "ramses-ur": "0x119265957bcadc4ee9c2aaec01008cd9d018c293",
  hyperswap: "0x8c2b426b19456d6a15e607c9063544df6a33d119",
};

export interface FloorRouterInstance {
  slot: string;
  address: string;

  forCaller: boolean;

  deployer: string;
}

const routerBook = (key: ChainKey): readonly FloorRouterInstance[] =>
  Object.keys(FLOOR_ZAP_ADDRESSES[key]).flatMap((slot) => [
    { slot, address: strict(ROUTER_EARLIER[slot]!), forCaller: false, deployer: FLOOR_ROUTER_DEPLOYER_EARLIER },
    { slot, address: floorRouterAddressV2({ deployer: FLOOR_ROUTER_DEPLOYER_FOR, slot: FLOOR_ROUTER_SLOTS_FOR[slot]! }), forCaller: true, deployer: FLOOR_ROUTER_DEPLOYER_FOR },
  ]);

export const FLOOR_ROUTER_ADDRESSES: Readonly<Record<ChainKey, readonly FloorRouterInstance[]>> = Object.fromEntries(
  (Object.keys(FLOOR_ZAP_ADDRESSES) as ChainKey[]).map((k) => [k, routerBook(k)]),
) as unknown as Record<ChainKey, readonly FloorRouterInstance[]>;

const UNISWAP_UR = "uniswap-ur";

const ROUTES: Record<ChainKey, Omit<EvmChain, "key" | "chainId" | "name" | "nativeSymbol">> = {
  ethereum: {
    wrappedNative: strict("0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2"),
    zapRouters: withBookedZaps("ethereum", [r(UNISWAP_UR, "Uniswap v2/v3/v4", "0x4C82D1fBFe28C977cBB58D8C7FF8FCF9F70a2cCA", "uniswap-ur", "HIGH")]),
    notes: [],
  },
  base: {
    wrappedNative: strict("0x4200000000000000000000000000000000000006"),
    zapRouters: withBookedZaps("base", [
      r("aerodrome-ur", "Aerodrome V1 + Slipstream", "0xC5b6786D7B64767D775877b0B6A319AD946B11B5", "uniswap-ur", "HIGH", false, true),
      r(UNISWAP_UR, "Uniswap v2/v3/v4", "0xFdf682F51FE81Aa4898F0AE2163d8A55c127fbC7", "uniswap-ur", "HIGH"),
      r("pancake-ur", "PancakeSwap V3 / Infinity", "0xd9C500DfF816a1Da21A48A732d3498Bf09dc9AEB", "uniswap-ur", "HIGH", true, true),
    ]),
    notes: [],
  },
  bsc: {
    wrappedNative: strict("0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c"),
    zapRouters: withBookedZaps("bsc", [
      r("pancake-ur", "PancakeSwap V2 / V3 / Infinity", "0xd9C500DfF816a1Da21A48A732d3498Bf09dc9AEB", "uniswap-ur", "HIGH", false, true),
      r(UNISWAP_UR, "Uniswap v2/v3/v4", "0x8B844f885672f333Bc0042cB669255f93a4C1E6b", "uniswap-ur", "HIGH"),
    ]),
    notes: ["⚠ 0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD is Uniswap's UR v1.2, NOT PancakeSwap's: never use it as Pancake's."],
  },
  arbitrum: {
    wrappedNative: strict("0x82aF49447D8a07e3bd95BD0d56f35241523fBab1"),
    zapRouters: withBookedZaps("arbitrum", [r(UNISWAP_UR, "Uniswap v2/v3/v4", "0x8B844f885672f333Bc0042cB669255f93a4C1E6b", "uniswap-ur", "HIGH")]),
    notes: [],
  },
  hyperevm: {
    maxFloorHops: 2,
    wrappedNative: strict("0x5555555555555555555555555555555555555555"),
    zapRouters: withBookedZaps("hyperevm", [
      r("prjx", "Project X", "0x1EbDFC75FfE3ba3de61E7138a3E8706aC841Af9B", "v3-router", "MEDIUM–HIGH"),
      r("nest", "nest (CL)", "0xaA26B8e5Cadd04430c32787eCC3AA325e99681e9", "algebra", "HIGH"),
      r("ramses-ur", "Ramses CL V2", "0xc43b33b5DF826A48DAE764817647824ED4f476a7", "uniswap-ur", "MEDIUM", false, true),
      r("hyperswap", "HyperSwap V3", "0x6D99e7f6747AF2cDbB5164b6DD50e40D4fDe1e77", "v3-router02", "HIGH", true),
    ]),
    notes: ["⚠ Small blocks cap a transaction at 3M gas: a buy that accumulates a launch may need a big block."],
  },
  robinhood: {
    wrappedNative: strict("0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73"),
    zapRouters: withBookedZaps("robinhood", [
      r(UNISWAP_UR, "Uniswap v2/v3/v4 (+ Fables v4 pools)", "0x8876789976dEcBfCbBbe364623C63652db8C0904", "uniswap-ur", "HIGH"),
      r("ramses-ur", "Ramses", "0xbFbb2BCBc9dfFA029C27A249ae9BE031E1d83b1C", "uniswap-ur", "HIGH", true, true),
    ]),
    notes: [],
  },
  arc: {
    wrappedNative: null,
    zapRouters: withBookedZaps("arc", [r(UNISWAP_UR, "Uniswap v4 (native-USDC pools)", "0x4fcA4a51Ab4F23A7447b3284fBd7D73289A89Fb1", "uniswap-ur", "HIGH")]),
    notes: [
      "⚠ The native coin is USDC (18 dp at the EVM level; its ERC-20 view 0x3600000000000000000000000000000000000000 has 6 dp and no deposit()).",
      "⚠ No WETH9: WRAP_ETH does not apply; only v4 pools in address(0) take the native coin. The zap is for third-token quotes only.",
    ],
  },
  elysium: {

    wrappedNative: strict("0xbA876237B0F021A6c6D852d6c26E107997cC5E81"),

    zapRouters: withBookedZaps("elysium", [r(UNISWAP_UR, "Uniswap v4 (native HYPE / USDC pools)", "0xA13f7611115752DEB2B13813BDDE16A5073e4b45", "uniswap-ur", "HIGH")]),
    notes: [
      "⚠ Arbitrum Orbit on HyperEVM: in a contract block.number is HyperEVM's block; the receipt's block is Elysium's.",
      "⚠ Depth is Uniswap v4 only (native HYPE / USDC pools, no hooks): route the zap through V4_SWAP (route.v4), never WRAP_ETH; the v3 and V2 pools hold no depth.",
    ],
  },
};

export const EVM_CHAINS: Record<ChainKey, EvmChain> = Object.fromEntries(
  CHAIN_REGISTRY.flatMap((c) => (c.family === "evm" ? [[c.slug, { key: c.slug, chainId: c.chainId, name: c.label, nativeSymbol: c.native.symbol, ...ROUTES[c.slug], ...((c.v2DayOne as boolean) === false ? { v2DayOne: false as const } : {}) }]] : [])),
) as Record<ChainKey, EvmChain>;

export const v2DayOneChains = (): EvmChain[] => Object.values(EVM_CHAINS).filter((c) => c.v2DayOne !== false);
export const chainById = (chainId: number): EvmChain | null => Object.values(EVM_CHAINS).find((c) => c.chainId === chainId) ?? null;

export const CREATE2_FACTORY = "0x4e59b44847b379578588920cA78FbF26c0B4956C";
const salt = (s: string): string => bytesToHex(keccak256(new TextEncoder().encode(s)));

export const FLOOR_SALTS = {

  proxyBootstrap: salt("floor-amm.v2.proxy-bootstrap"),

  zapDeployer: salt("floor-amm.v2.zap-deployer"),

  routerDeployer: salt("floor-router.v2.router-deployer"),
} as const;

export const FLOOR_AMM_ADDRESS: string | null = "0xF10000bd05c2C01793C6d55F027346469683d225";

export const FLOOR_AMM_FROM_BLOCK: Readonly<Record<ChainKey, number | null>> = {
  ethereum: 26327910, base: 53421827, bsc: 131270813, arbitrum: 520655168, arc: 29205598, robinhood: 104455459, hyperevm: 50398055, elysium: 6058368,
};

const cat = (...h: string[]): string => "0x" + h.map((x) => bytesToHex(hexToBytes(x)).slice(2)).join("");
const at = (s: string, init: string): string => create2Address({ deployer: CREATE2_FACTORY, salt: s, initCode: init });

export function floorAmmAddressV2(p: { deployer: string; proxySalt: string; code: { bootstrap: string; proxy: string } }): { bootstrap: string; floorAmm: string } {
  const bootstrap = at(FLOOR_SALTS.proxyBootstrap, cat(p.code.bootstrap, bytesToHex(encodeAbi(["address"], [p.deployer]))));
  const floorAmm = at(p.proxySalt, cat(p.code.proxy, bytesToHex(encodeAbi(["address", "bytes"], [bootstrap, "0x"]))));
  return { bootstrap, floorAmm };
}

export const tokenImplAddressV2 = (p: { salt: string; code: string }): string => at(p.salt, p.code);

export const LAUNCH_TOKEN_IMPLS = {
  live: "0xF1009235c447fcA25e8792784772EDA720e2b822",
  holderMoved: "0x91E2311c9c77a56945c082dd8d9ff7bF0eC2B79B",
} as const;

export const HOLDER_MOVED_FIRST_LAUNCH_ID: Readonly<Record<ChainKey, number | null>> = {
  ethereum: 1, base: 1, bsc: 1, arbitrum: 1, arc: 1, robinhood: 1, hyperevm: 1, elysium: 1,
};

export function tokenImplForLaunch(p: { chain: ChainKey; id: bigint | number; firstId?: number | null }): string {
  const first = p.firstId !== undefined ? p.firstId : HOLDER_MOVED_FIRST_LAUNCH_ID[p.chain];
  return first !== null && BigInt(p.id) >= BigInt(first) ? LAUNCH_TOKEN_IMPLS.holderMoved : LAUNCH_TOKEN_IMPLS.live;
}

export function tokenImplOfCode(code: string): string | null {
  const c = code.toLowerCase().replace(/^0x/, "");
  const m = /^363d3d373d3d3d363d73([0-9a-f]{40})5af43d82803e903d91602b57fd5bf3$/.exec(c);
  return m ? "0x" + m[1] : null;
}

export const isLaunchTokenImpl = (impl: string | null): boolean =>
  impl !== null && Object.values(LAUNCH_TOKEN_IMPLS).some((a) => a.toLowerCase() === impl.toLowerCase());

export function launchTokenCodeKind(code: string): "live" | "holderMoved" | null {
  const i = tokenImplOfCode(code);
  if (i === null) return null;
  if (i === LAUNCH_TOKEN_IMPLS.live.toLowerCase()) return "live";
  if (i === LAUNCH_TOKEN_IMPLS.holderMoved.toLowerCase()) return "holderMoved";
  return null;
}

export function zapDeployerAddressV2(p: { floorAmm: string; authority: string; code: string }): string {
  return at(FLOOR_SALTS.zapDeployer, cat(p.code, bytesToHex(encodeAbi(["address", "address"], [p.floorAmm, p.authority]))));
}
export function routerDeployerAddressV2(p: { floorAmm: string; authority: string; code: string }): string {
  return at(FLOOR_SALTS.routerDeployer, cat(p.code, bytesToHex(encodeAbi(["address", "address"], [p.floorAmm, p.authority]))));
}

export function eip1167CreationCode(impl: string): string {
  const a = impl.toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{40}$/.test(a)) throw new RangeError("an implementation is a 20-byte address");
  return `0x3d602d80600a3d3981f3363d3d373d3d3d363d73${a}5af43d82803e903d91602b57fd5bf3`;
}

export function launchTokenSalt(p: { sameAddressEverywhere: false; chainId: bigint; id: bigint } | { sameAddressEverywhere: true; creator: string; creatorSalt: string }): string {
  return p.sameAddressEverywhere
    ? bytesToHex(keccak256(encodeAbi(["address", "bytes32"], [p.creator, p.creatorSalt])))
    : bytesToHex(keccak256(encodeAbi(["uint256", "uint256"], [p.chainId, p.id])));
}

export function launchTokenAddress(p: { floorAmm: string; tokenImpl: string } & Parameters<typeof launchTokenSalt>[0]): string {
  return create2Address({ deployer: p.floorAmm, salt: launchTokenSalt(p), initCode: eip1167CreationCode(p.tokenImpl) });
}
