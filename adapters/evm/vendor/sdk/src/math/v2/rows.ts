

import { v2Fail } from "./error.ts";
import { pow } from "./pow.ts";
import { build } from "./ask.ts";
import { DEFAULT_FEE_PPM } from "./fees.ts";
import { BPS } from "../index.ts";

export const MAX_STACKS = 9;
export const MAX_BANDS = 4;

export { BPS } from "../index.ts";

export const CLASS_TEAM = 0;
export const CLASS_HOLDER = 1;
export type MilestoneClass = 0 | 1;

export interface StackRow {

  level: bigint;

  milestone: bigint;

  spreadBps: number | null;

  thetaBps: number | null;
}

export interface Row {

  id: number;
  name: string;
  phiBps: number;

  wBps: number;

  bands: number[];
  thetaBps: number;

  depthX100: number;

  climbStepX100: number;

  spreadBps: number;
  tailBps: number;
  psiTBps: number;
  bondingRaise: bigint;
  launchCap: bigint;
  stacks: StackRow[];
  class: MilestoneClass;

  platformMsBps: number;
  floorMsBps: number;

  holderMsBps: number;

  teamBuyBps: number;
  teamSlotMaxBps: number;

  ckBps: number;

  feeCurve: FeeCurveRow | null;

  tsPlatformPpm: number;
  tsFloorPpm: number;
}

export interface FeeCurveRow {
  startPpm: number[];
  endPpm: number[];
  fromUsd: bigint;
  toUsd: bigint;
}

export const FEE_FROM_GRAD = 0n;

export const FEE_TO_TAIL = 0n;

export const FEE_REL_ONE = 1n << 32n;

export function feeCurve(startPpm: readonly number[], endPpm: readonly number[]): FeeCurveRow {
  return { startPpm: [...startPpm], endPpm: [...endPpm], fromUsd: FEE_FROM_GRAD, toUsd: FEE_TO_TAIL };
}

const WAGMI_FEES = [[10_000, 0, 2_000, 500, 1_000], [2_000, 0, 500, 100, 1_000]] as const;
const HODL_FEES = [[2_000, 0, 2_000, 500, 9_000], [1_000, 0, 500, 100, 2_000]] as const;
const MOONSHOT_FEES = [[2_000, 9_000, 2_000, 500, 0], [1_000, 2_000, 500, 100, 0]] as const;

export const TEAM_FEES_1214 = [[2_000, 7_000, 2_000, 500, 2_000], [1_000, 1_556, 500, 100, 444]] as const;

const CHAD_FEES = [[2_000, 9_000, 2_000, 500, 0], [1_000, 2_000, 500, 100, 0]] as const;

const FLOOR_GENESIS_FEES_1030 = [[3_000, 0, 2_000, 0, 0], [2_000, 0, 500, 0, 0]] as const;

export const FLOOR_GENESIS_FEES = [[2_000, 7_000, 2_000, 500, 2_000], [1_000, 1_556, 500, 100, 444]] as const;

export function feeKnotRel(usd: bigint, launchCap: bigint): bigint {
  const x = Math.sqrt(Number(usd) / Number(launchCap)) * Number(FEE_REL_ONE);
  if (!Number.isFinite(x) || x < 1 || x >= 2 ** 64) v2Fail("RowInvalid");
  return f64ToU128(x);
}

export function rowFeeFields(r: Row): { feePpm: number[]; feeStartPpm: number[]; feeARel: bigint; feeBRel: bigint } {
  if (!r.feeCurve) return { feePpm: [...DEFAULT_FEE_PPM], feeStartPpm: [0, 0, 0, 0, 0], feeARel: 0n, feeBRel: 0n };
  const c = r.feeCurve;
  const from = c.fromUsd === FEE_FROM_GRAD ? r.launchCap : c.fromUsd;
  const to = c.toUsd === FEE_TO_TAIL ? BigInt(Math.round(build(r).tailStart)) : c.toUsd;
  return { feePpm: [...c.endPpm], feeStartPpm: [...c.startPpm], feeARel: feeKnotRel(from, r.launchCap), feeBRel: feeKnotRel(to, r.launchCap) };
}

export function cloneRow(r: Row): Row {
  return {
    ...r,
    bands: [...r.bands],
    ckBps: r.ckBps,
    feeCurve: r.feeCurve ? { ...r.feeCurve, startPpm: [...r.feeCurve.startPpm], endPpm: [...r.feeCurve.endPpm] } : null,
    stacks: r.stacks.map((s) => ({ ...s })),
  };
}

export const rowWcBps = (r: Row): number => r.bands.reduce((a, b) => a + b, 0);

export const rowDepth = (r: Row): number => r.depthX100 / 100.0;

export const rowTeamBuyBounds = (r: Row): [bigint, bigint] => [0n, (r.bondingRaise * BigInt(r.teamBuyBps)) / BPS];

export function rowValidate(r: Row): void {
  const bad = r.id === 0
    || r.id === 2
    || r.phiBps === 0
    || r.phiBps >= 10_000
    || r.wBps >= 10_000
    || r.thetaBps > 10_000
    || r.tailBps >= 10_000
    || r.psiTBps === 0
    || r.psiTBps > 10_000
    || r.depthX100 < 100
    || r.climbStepX100 <= 100
    || r.spreadBps > 10_000
    || r.bands.length === 0
    || r.bands.length > MAX_BANDS
    || rowWcBps(r) >= 10_000
    || r.stacks.length === 0
    || r.stacks.length > MAX_STACKS
    || r.bondingRaise === 0n
    || r.launchCap <= r.bondingRaise
    || r.platformMsBps + r.floorMsBps + r.holderMsBps > 10_000
    || (r.holderMsBps > 0 && r.class !== CLASS_TEAM)
    || r.teamBuyBps > 10_000
    || r.teamSlotMaxBps > 9_500
    || r.stacks.some((s) => s.level === 0n || (s.spreadBps !== null && s.spreadBps > 10_000) || (s.thetaBps != null && s.thetaBps > 10_000))
    || r.stacks.some((s, i) => i > 0 && s.level <= r.stacks[i - 1]!.level);
  if (bad) v2Fail("RowInvalid");
}

export const DEPTH_X100 = 101;
export const STEP_PHI10_X100 = 150;
export const STEP_PHI50_X100 = 120;

export const MOONSHOT_PHI_BPS = 2_500;

export function r1DepthX100(phiBps: number, stepX100: number): number | null {
  const phi = phiBps / 1e4;
  const r = stepX100 / 100.0;
  const u = Math.sqrt(r);
  if (phi * u >= 1.0) return null;

  const need = (phi * (r - 1.0)) / (u * (1.0 - phi * u));
  for (let d = 100; d <= 400; d++) {
    if (pow(r, d / 100.0 / (1.0 / phi - 1.0)) - 1.0 >= need) return d;
  }
  return null;
}

const st = (level: bigint, milestone: bigint): StackRow => ({ level, milestone, spreadBps: null, thetaBps: null });
const stT = (level: bigint, milestone: bigint, thetaBps: number): StackRow => ({ level, milestone, spreadBps: null, thetaBps });

function base(id: number, name: string): Row {
  return {
    id,
    name,
    phiBps: 1_000,

    wBps: 2_500,
    bands: [300],
    thetaBps: 0,
    depthX100: DEPTH_X100,
    climbStepX100: STEP_PHI10_X100,
    spreadBps: 0,
    tailBps: 4_000,
    psiTBps: 8_000,
    bondingRaise: 0n,
    launchCap: 0n,
    stacks: [],
    class: CLASS_TEAM,
    platformMsBps: 0,
    floorMsBps: 0,
    holderMsBps: 0,
    teamBuyBps: 10_000,
    teamSlotMaxBps: 0,
    ckBps: 0,
    feeCurve: null,
    tsPlatformPpm: 0,
    tsFloorPpm: 0,
  };
}

export const CK_TARGET_CIRC_BPS = 500;

export const CK_TARGET_DEFAULT = CK_TARGET_CIRC_BPS;

export const MOONSHOT_CK_TARGET = 700;

export const MOONSHOT_THETA_BPS = 1_709;
export const MOONSHOT_LAST_THETA_BPS = 2_291;

export function withCkTarget(row: Row, ckBps: number): Row {
  return { ...cloneRow(row), ckBps };
}

export const TEAM_ROW_HOLDER_MS_BPS = 1_500;

export const MOONSHOT_LAUNCH_CAP_USD = 100_000n;

export const MOONSHOT_ROW_LAUNCH_CAP_USD = 100_000n;

export const MOONSHOT_ROW_RAISE_USD = 200n;

export const MOONSHOT_ROW_STEP_X100 = 120;

export const MOONSHOT_ROW_STACKS: readonly (readonly [bigint, bigint])[] = [
  [150_000n, 51n],
  [240_000n, 210n],
  [360_000n, 712n],
  [550_000n, 2_541n],
  [840_000n, 9_057n],
  [1_300_000n, 33_574n],
  [2_000_000n, 122_256n],
  [3_100_000n, 455_267n],
  [4_800_000n, 1_690_073n],
];

export function moonshot(): Row {
  const m = moonshot1214();
  const n = MOONSHOT_ROW_STACKS.length;
  return {
    ...m,

    tsPlatformPpm: 43_554,
    tsFloorPpm: 43_554,
    launchCap: MOONSHOT_ROW_LAUNCH_CAP_USD,
    bondingRaise: MOONSHOT_ROW_RAISE_USD,
    climbStepX100: MOONSHOT_ROW_STEP_X100,
    depthX100: Math.max(r1DepthX100(m.phiBps, MOONSHOT_ROW_STEP_X100) ?? 400, DEPTH_X100),
    stacks: MOONSHOT_ROW_STACKS.map(([level, milestone], i) =>
      i + 1 === n ? { level, milestone, spreadBps: 10_000, thetaBps: null } : st(level, milestone),
    ),
  };
}

export function moonshot1214(): Row {
  const m = moonshot1213();
  return {
    ...hodl1218(),

    tsPlatformPpm: 33_482,
    tsFloorPpm: 33_482,
    id: m.id,
    name: m.name,
    phiBps: MOONSHOT_PHI_BPS,
    launchCap: MOONSHOT_LAUNCH_CAP_USD,
    bondingRaise: m.bondingRaise,
    tailBps: m.tailBps,
    stacks: [
      st(100_000n, 63n),
      st(250_000n, 717n),
      st(500_000n, 2_157n),
      st(1_000_000n, 9_250n),
      st(2_500_000n, 39_662n),
      st(5_000_000n, 170_071n),
      st(10_000_000n, 729_254n),
      st(25_000_000n, 3_127_014n),

      { level: 50_000_000n, milestone: 13_408_199n, spreadBps: 10_000, thetaBps: null },
    ],
    class: CLASS_TEAM,
    platformMsBps: m.platformMsBps,
    floorMsBps: m.floorMsBps,
    teamBuyBps: m.teamBuyBps,
    teamSlotMaxBps: m.teamSlotMaxBps,

    holderMsBps: TEAM_ROW_HOLDER_MS_BPS,

    feeCurve: feeCurve(...TEAM_FEES_1214),
  };
}

export function moonshot1213(): Row {
  return {
    ...moonshot15m(),

    phiBps: MOONSHOT_PHI_BPS,
    depthX100: Math.max(r1DepthX100(MOONSHOT_PHI_BPS, STEP_PHI10_X100) ?? 400, DEPTH_X100),

    thetaBps: MOONSHOT_LAST_THETA_BPS,

    spreadBps: 10_000,

    tailBps: 200,
    ckBps: MOONSHOT_CK_TARGET,
    stacks: [

      { level: 250_000n, milestone: 0n, spreadBps: 0, thetaBps: MOONSHOT_THETA_BPS },
      { level: 500_000n, milestone: 0n, spreadBps: 0, thetaBps: MOONSHOT_THETA_BPS },
      stT(750_000n, 32_462n, MOONSHOT_THETA_BPS),
      stT(1_500_000n, 73_509n, MOONSHOT_THETA_BPS),
      stT(2_500_000n, 155_935n, MOONSHOT_THETA_BPS),
      stT(4_750_000n, 339_090n, MOONSHOT_THETA_BPS),
      stT(8_500_000n, 730_396n, MOONSHOT_THETA_BPS),
      stT(15_500_000n, 1_038_787n, MOONSHOT_THETA_BPS),
      { level: 24_000_000n, milestone: 1_095_434n, spreadBps: 3_219, thetaBps: null },
    ],
  };
}

export function moonshot15m(): Row {
  return {
    ...base(3, "moonshot-10"),

    phiBps: 3_500,
    climbStepX100: STEP_PHI10_X100,
    depthX100: Math.max(r1DepthX100(3_500, STEP_PHI10_X100) ?? 400, DEPTH_X100),

    thetaBps: 2_682,
    spreadBps: 5_000,

    bondingRaise: 206n,
    launchCap: 50_000n,

    tailBps: 1_000,
    stacks: [

      stT(75_000n, 22n, 9_000),
      stT(250_000n, 74n, 9_000),
      stT(450_000n, 134n, 9_000),
      stT(500_000n, 26n, 9_000),
      stT(1_000_000n, 517n, 9_000),
      stT(2_500_000n, 2_248n, 9_000),
      stT(5_000_000n, 6_082n, 9_000),
      stT(9_000_000n, 10_030n, 9_000),
      { level: 12_000_000n, milestone: 3_602_285n, spreadBps: 3_219, thetaBps: null },
    ],
    platformMsBps: 1_000,
    floorMsBps: 1_000,
    teamSlotMaxBps: 6_000,

    ckBps: 1_280,
    feeCurve: feeCurve(...MOONSHOT_FEES),
  };
}

export const WAGMI_SPEC_MILESTONES: readonly bigint[] = [11_550_000n];

export const WAGMI_END_USD = 177_730_000n;

export const WAGMI_THETA_OPTIONS: readonly (readonly [number, bigint])[] = [
  [250, 1_000_000n],
  [100, 1_000_000n],
  [50, 1_000_000n],
  [0, 1_000_000n],
];

export const WAGMI_THETA_BPS = 250;

export function wagmiMsScalePpm(thetaBps: number): bigint | null {
  const o = WAGMI_THETA_OPTIONS.find(([t]) => t === thetaBps);
  return o ? o[1] : null;
}

export const WAGMI_MS_SCALE_PPM: bigint = wagmiMsScalePpm(WAGMI_THETA_BPS)!;

export const STEP_WAGMI_X100 = 109;

function wagmiBase(): Row {
  return {
    ...base(1, "wagmi-75"),

    tsPlatformPpm: 14_953,
    tsFloorPpm: 14_953,
    phiBps: 7_500,

    wBps: 2_000,
    climbStepX100: STEP_WAGMI_X100,

    tailBps: 1_000,
    bondingRaise: 1_000n,
    launchCap: 10_000_000n,
    stacks: [st(WAGMI_END_USD, WAGMI_SPEC_MILESTONES[0])],

    spreadBps: 144,
    class: CLASS_HOLDER,

    platformMsBps: 5_000,
    floorMsBps: 5_000,
    ckBps: CK_TARGET_DEFAULT,
    feeCurve: feeCurve(...WAGMI_FEES),
  };
}

export function wagmiAt(thetaBps: number): Row | null {
  const k = wagmiMsScalePpm(thetaBps);
  if (k === null) return null;
  const r = wagmiBase();
  r.thetaBps = thetaBps;
  r.stacks = r.stacks.map((s, i) => ({ ...s, milestone: (WAGMI_SPEC_MILESTONES[i] * k) / 1_000_000n }));
  return r;
}

export function wagmi(): Row {
  return wagmiAt(WAGMI_THETA_BPS)!;
}

export const WAGMI70_ID = 7;
export const WAGMI70_PHI_BPS = 5_100;
export const STEP_WAGMI70_X100 = 111;
export const WAGMI70_THETA_BPS = 8_000;
export const WAGMI70_DEPTH_X100 = 128;

export const WAGMI70_STACKS: ReadonlyArray<readonly [bigint, bigint]> = [
  [50_000_000n, 514_000n],
  [60_000_000n, 612_000n],
  [70_000_000n, 728_000n],
  [84_000_000n, 866_000n],
];
export const WAGMI70_LAST_SPREAD_BPS = 2_515;
export const WAGMI70_LAUNCH_CAP_USD = 1_000_000n;
export const WAGMI70_RAISE_USD = 1_000n;
export const WAGMI70_TAIL_BPS = 500;
export const WAGMI70_CK_BPS = 800;

export const WAGMI70_FEE_TO_USD = 100_100_000n;
export function wagmi70(): Row {
  return {
    ...wagmiBase(),

    tsPlatformPpm: 21_493,
    tsFloorPpm: 21_493,
    id: WAGMI70_ID,
    name: "wagmi-70",
    phiBps: WAGMI70_PHI_BPS,
    climbStepX100: STEP_WAGMI70_X100,
    depthX100: WAGMI70_DEPTH_X100,
    thetaBps: WAGMI70_THETA_BPS,
    tailBps: WAGMI70_TAIL_BPS,
    bondingRaise: WAGMI70_RAISE_USD,
    launchCap: WAGMI70_LAUNCH_CAP_USD,

    spreadBps: 10_000,
    ckBps: WAGMI70_CK_BPS,
    stacks: WAGMI70_STACKS.map(([l, m], i) =>
      i + 1 === WAGMI70_STACKS.length ? { ...st(l, m), spreadBps: WAGMI70_LAST_SPREAD_BPS } : st(l, m),
    ),
    feeCurve: { ...wagmiBase().feeCurve!, toUsd: WAGMI70_FEE_TO_USD },
  };
}

export const FLOOR_GENESIS_PHI_BPS = 3_000;

export const FLOOR_GENESIS_RAISE_USD = 10_000n;
export const FLOOR_GENESIS_CAP_USD = 10_000_000n;

export const FLOOR_GENESIS_HOLDER_MS_BPS = 1_500;

export function floorGenesis(): Row {
  return {
    ...base(4, "floor-genesis"),

    tsPlatformPpm: 25_683,
    tsFloorPpm: 25_683,
    thetaBps: HODL_THETA_BPS,
    spreadBps: 10_000,
    tailBps: 200,
    platformMsBps: 1_000,
    floorMsBps: 1_000,
    ckBps: HODL_CK_TARGET,
    phiBps: FLOOR_GENESIS_PHI_BPS,
    climbStepX100: STEP_PHI50_X100,
    depthX100: 125,
    bondingRaise: FLOOR_GENESIS_RAISE_USD,
    launchCap: FLOOR_GENESIS_CAP_USD,
    class: CLASS_TEAM,
    teamBuyBps: 0,
    teamSlotMaxBps: 6_000,
    feeCurve: feeCurve(...FLOOR_GENESIS_FEES),
    stacks: [
      st(10_000_000n, 71_271n),
      st(25_000_000n, 305_582n),
      st(50_000_000n, 1_310_325n),
      st(100_000_000n, 5_618_549n),
      st(250_000_000n, 24_092_090n),

      { level: 500_000_000n, milestone: 103_303_505n, spreadBps: 10_000, thetaBps: null },
    ],
  };
}

export const FLOOR_GENESIS_1030_PHI_BPS = 5_000;

export function floorGenesis1030(): Row {
  const phiBps = FLOOR_GENESIS_1030_PHI_BPS;
  return {
    ...base(4, "floor-genesis"),

    thetaBps: 1_000,
    spreadBps: 10_000,
    tailBps: 200,
    platformMsBps: 1_000,
    floorMsBps: 1_000,

    ckBps: CK_TARGET_DEFAULT,
    phiBps,
    climbStepX100: STEP_PHI50_X100,
    depthX100: Math.max(r1DepthX100(phiBps, STEP_PHI50_X100) ?? 400, DEPTH_X100),
    bondingRaise: 2_000n,
    launchCap: 5_000_000n,
    teamBuyBps: 0,
    teamSlotMaxBps: 0,
    feeCurve: feeCurve(...FLOOR_GENESIS_FEES_1030),

    stacks: [
      { level: 20_000_000n, milestone: 125_000n, spreadBps: 1_000, thetaBps: null },
      { level: 90_000_000n, milestone: 1_125_000n, spreadBps: 1_000, thetaBps: null },
      { level: 500_000_000n, milestone: 102_400_000n, spreadBps: 1_000, thetaBps: null },
    ],
  };
}

export const HODL_CK_TARGET = 600;

export const HODL_THETA_BPS = 1_689;

export function hodl1218(): Row {
  return {
    ...base(6, "hodl"),

    tsPlatformPpm: 22_840,
    tsFloorPpm: 22_840,

    thetaBps: HODL_THETA_BPS,
    spreadBps: 10_000,
    tailBps: 200,
    platformMsBps: 1_000,
    floorMsBps: 1_000,

    ckBps: HODL_CK_TARGET,
    phiBps: 3_000,
    climbStepX100: STEP_PHI50_X100,
    depthX100: 125,
    launchCap: 1_000_000n,
    bondingRaise: 1_000n,
    class: CLASS_HOLDER,
    teamSlotMaxBps: 0,
    feeCurve: feeCurve(...HODL_FEES),
    stacks: [

      st(1_000_000n, 494n),
      st(2_500_000n, 5_533n),
      st(5_000_000n, 16_621n),
      st(10_000_000n, 71_271n),
      st(25_000_000n, 305_582n),
      st(50_000_000n, 1_310_325n),
      st(100_000_000n, 5_618_549n),
      st(250_000_000n, 24_092_090n),

      { level: 500_000_000n, milestone: 103_303_505n, spreadBps: 10_000, thetaBps: null },
    ],
  };
}

export const HODL_STACKS_090: ReadonlyArray<readonly [bigint, bigint]> = [
  [2_000_000n, 2_020n],
  [4_000_000n, 8_087n],
  [8_000_000n, 32_349n],
  [16_000_000n, 129_401n],
  [32_000_000n, 517_609n],
  [63_000_000n, 2_006_240n],
  [130_000_000n, 8_542_572n],
  [250_000_000n, 31_592_359n],
  [500_000_000n, 126_369_439n],
];

export const HODL_DEPTH_X100_090 = 101;

export const HODL_TS_PPM_090 = 27_903;

export function hodl(): Row {
  return {
    ...hodl1218(),
    depthX100: HODL_DEPTH_X100_090,
    tsPlatformPpm: HODL_TS_PPM_090,
    tsFloorPpm: HODL_TS_PPM_090,
    stacks: HODL_STACKS_090.map(([level, milestone], i) => (i === 8 ? { level, milestone, spreadBps: 10_000, thetaBps: null } : st(level, milestone))),
  };
}

export const CHAD_ID = 8;

export const CHAD_PHI_BPS = 3_000;

export const CHAD_CK_TARGET = 700;

export const CHAD_THETA_BPS = 1_949;
export const CHAD_LAST_THETA_BPS = 1_300;

export function chad1218(): Row {
  const c = chad1209();

  return { ...hodl1218(), id: c.id, name: c.name, class: CLASS_TEAM, teamBuyBps: c.teamBuyBps, teamSlotMaxBps: c.teamSlotMaxBps, holderMsBps: TEAM_ROW_HOLDER_MS_BPS, feeCurve: feeCurve(...TEAM_FEES_1214) };
}

export const CHAD_STACKS_090: ReadonlyArray<readonly [bigint, bigint]> = [
  [1_500_000n, 2_491n],
  [3_100_000n, 10_640n],
  [6_400_000n, 45_353n],
  [13_000_000n, 187_129n],
  [27_000_000n, 807_209n],
  [56_000_000n, 3_472_446n],
  [120_000_000n, 15_944_912n],
  [240_000_000n, 63_779_657n],
  [500_000_000n, 276_821_438n],
];

export const CHAD_DEPTH_X100_090 = 101;

export const CHAD_TS_PPM_090 = 28_808;

export function chad(): Row {
  return {
    ...chad1218(),
    depthX100: CHAD_DEPTH_X100_090,
    tsPlatformPpm: CHAD_TS_PPM_090,
    tsFloorPpm: CHAD_TS_PPM_090,
    stacks: CHAD_STACKS_090.map(([level, milestone], i) => (i === 8 ? { level, milestone, spreadBps: 10_000, thetaBps: null } : st(level, milestone))),
  };
}

export function chad1209(): Row {
  return {
    ...base(CHAD_ID, "chad"),
    phiBps: 4_000,
    climbStepX100: STEP_PHI50_X100,
    depthX100: DEPTH_X100,
    thetaBps: 7_000,
    spreadBps: 10_000,
    tailBps: 100,
    bondingRaise: 1_000n,
    launchCap: 500_000n,
    platformMsBps: 1_000,
    floorMsBps: 1_000,
    teamBuyBps: 10_000,
    teamSlotMaxBps: 6_000,
    ckBps: 1_000,
    feeCurve: feeCurve(...CHAD_FEES),
    stacks: [
      st(500_000n, 87n),
      st(841_000n, 523n),
      st(1_414_000n, 1_088n),
      st(2_378_000n, 3_597n),
      st(4_000_000n, 11_889n),
      st(6_727_000n, 39_309n),
      st(11_314_000n, 129_929n),
      st(19_027_000n, 429_545n),
      { level: 32_000_000n, milestone: 7_423_000n, spreadBps: 3_219, thetaBps: 2_000 },
    ],
  };
}

export function floorGenesisPhiStudy(phiBps: number): Row {
  return {
    ...base(4, "floor-genesis"),
    phiBps,
    climbStepX100: phiBps <= 1_000 ? STEP_PHI10_X100 : STEP_PHI50_X100,
    depthX100: Math.max(r1DepthX100(phiBps, phiBps <= 1_000 ? STEP_PHI10_X100 : STEP_PHI50_X100) ?? 400, DEPTH_X100),
    bondingRaise: 20_000n,
    launchCap: 800_000n,
    stacks: [
      st(1_000_000n, 10_000n),
      st(5_000_000n, 50_000n),
      st(10_000_000n, 100_000n),
      st(50_000_000n, 500_000n),
      st(100_000_000n, 1_000_000n),
      st(1_000_000_000n, 10_000_000n),
    ],
    teamBuyBps: 0,
    teamSlotMaxBps: 0,
    ckBps: CK_TARGET_DEFAULT,
  };
}

export function f64ToU128(x: number): bigint {
  if (!(x > 0)) return 0n;
  if (x >= 2 ** 128) return (1n << 128n) - 1n;
  return BigInt(Math.trunc(x));
}

export const WAGMI_GENESIS_CAP_USD = 175_720_000n;

export const WAGMI_GENESIS_KEEP_USD = 1_711_410n;

export const WAGMI_GENESIS_UNUSED_MAX = 1e-4;

export const WAGMI_GENESIS_PHI_BPS = 7_000;
export const WAGMI_GENESIS_STEP_X100 = 111;
export const WAGMI_GENESIS_THETA_BPS = 6_092;
export const WAGMI_GENESIS_STACK_USD = 413_510_000n;

export function wagmiGenesisAt(raise: bigint, target: bigint): Row {
  return {
    ...wagmiBase(),
    id: 5,
    name: "wagmi-genesis",
    phiBps: WAGMI_GENESIS_PHI_BPS,
    climbStepX100: WAGMI_GENESIS_STEP_X100,
    thetaBps: WAGMI_GENESIS_THETA_BPS,
    stacks: [st(WAGMI_GENESIS_STACK_USD, target)],
    launchCap: WAGMI_GENESIS_CAP_USD,
    bondingRaise: raise,
    teamBuyBps: 0,
    teamSlotMaxBps: 0,

    platformMsBps: 1_000,
    floorMsBps: 1_000,
  };
}

export function wagmiGenesisTarget(raise: bigint): bigint {
  const unused = (t: bigint) => {
    try {
      const a = build(wagmiGenesisAt(raise, t));
      return a;
    } catch {
      return undefined;
    }
  };
  const a0 = unused(0n);
  if (!a0 || !(a0.supplyExcess <= 0) || a0.stacks[0].skipped) return 0n;
  let lo = 0n;
  let hi = 1_000_000_000n;
  while (hi - lo > 1n) {
    const m = (lo + hi) / 2n;
    const a = unused(m);
    if (a && a.unusedShare > WAGMI_GENESIS_UNUSED_MAX) lo = m;
    else hi = m;
  }
  return (lo / 1_000n) * 1_000n;
}

export function wagmiGenesis(overflow: bigint): Row {
  const raise = overflow < WAGMI_GENESIS_KEEP_USD ? overflow : WAGMI_GENESIS_KEEP_USD;
  return wagmiGenesisAt(raise, wagmiGenesisTarget(raise));
}

export type ListedKind = "traded" | "genesis";
export interface Listed {
  id: number;

  goldenName: string;
  label: string;
  kind: ListedKind;
  row: () => Row;

  ask: readonly string[];

  samples?: readonly bigint[];
}

export const TRADED: readonly Listed[] = [
  { id: 1, goldenName: "wagmi", label: "WAGMI", kind: "traded", row: wagmi, ask: ["wagmi"] },
  { id: 3, goldenName: "moonshot", label: "Moonshot", kind: "traded", row: moonshot, ask: ["moonshot"] },
  { id: 6, goldenName: "hodl", label: "HODL", kind: "traded", row: hodl, ask: ["hodl"] },
  { id: WAGMI70_ID, goldenName: "wagmi_70", label: "WAGMI 70", kind: "traded", row: wagmi70, ask: ["wagmi70"] },
  { id: CHAD_ID, goldenName: "chad", label: "Chad", kind: "traded", row: chad, ask: ["chad"] },
];

export const GENESIS_VARIANTS: readonly { overflow: bigint; goldenName: string; label: string; ask?: true }[] = [
  { overflow: 10_000n, goldenName: "wagmi_genesis_10k", label: "$10K" },
  { overflow: 1_000_000n, goldenName: "wagmi_genesis_1m", label: "$1M", ask: true },
  { overflow: 30_000_000n, goldenName: "wagmi_genesis_30m", label: "$30M", ask: true },
  { overflow: 100_000_000n, goldenName: "wagmi_genesis_100m", label: "$100M" },
];

export const LISTED: readonly Listed[] = [
  ...TRADED.filter((l) => l.id < 4),
  { id: 4, goldenName: "floor_genesis", label: "$FLOOR genesis", kind: "genesis" as const, row: floorGenesis, ask: ["floorGenesis"] },
  { id: 5, goldenName: GENESIS_VARIANTS[0].goldenName, label: "$WAGMI genesis", kind: "genesis" as const, row: () => wagmiGenesis(GENESIS_VARIANTS[0].overflow),
    ask: GENESIS_VARIANTS.filter((v) => v.ask).map((v) => `wagmiGenesis:${v.overflow}`), samples: GENESIS_VARIANTS.map((v) => v.overflow) },
  ...TRADED.filter((l) => l.id > 5),
].sort((a, b) => a.id - b.id);

export const askRows = (): { key: string; row: Row }[] =>
  LISTED.flatMap((l) => (l.kind === "genesis" && l.id === 5 ? l.ask.map((k) => ({ key: k, row: wagmiGenesis(BigInt(k.split(":")[1]!)) })) : l.ask.map((k) => ({ key: k, row: l.row() }))));

export const listedRows = (): Row[] => LISTED.flatMap((l) => (l.samples ? l.samples.map((o) => wagmiGenesis(o)) : [l.row()]));

export const byId = (id: number): Listed | null => LISTED.find((l) => l.id === id) ?? null;

export const genesisVariants = (): { goldenName: string; label: string; row: Row }[] =>
  GENESIS_VARIANTS.map((v) => ({ goldenName: v.goldenName, label: v.label, row: wagmiGenesis(v.overflow) }));

export function holderShareRows(): Array<[string, Row]> {
  return [
    ['chad_holder', { ...chad(), holderMsBps: TEAM_ROW_HOLDER_MS_BPS }],
    ['moonshot_holder', { ...moonshot(), holderMsBps: TEAM_ROW_HOLDER_MS_BPS }],
  ];
}
