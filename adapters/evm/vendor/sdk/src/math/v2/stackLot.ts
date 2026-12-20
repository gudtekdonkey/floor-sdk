

import { mulDiv, UP, U64_MAX } from "./wide.ts";
import { N0 } from "./create.ts";
import { allowanceCutPpm, allowanceLeft, athSteps } from "./otc.ts";
import type { Supply } from "./supply.ts";

export const ALLOWANCE_TOP_LEVEL = 99;

export const ALLOWANCE_START_PPM: readonly bigint[] = [
  500n, 531n, 565n, 600n, 638n, 678n, 721n, 767n, 815n, 866n, 921n, 979n,
  1041n, 1106n, 1176n, 1250n, 1329n, 1413n, 1502n, 1597n, 1698n, 1805n, 1919n, 2040n,
  2168n, 2305n, 2450n, 2605n, 2769n, 2944n, 3129n, 3327n, 3536n, 3759n, 3996n, 4248n,
  4516n, 4801n, 5104n, 5426n, 5768n, 6131n, 6518n, 6929n, 7366n, 7830n, 8324n, 8849n,
  9406n, 10000n, 10630n, 11300n, 12013n, 12770n, 13575n, 14431n, 15341n, 16308n, 17336n, 18429n,
  19591n, 20826n, 22139n, 23535n, 25019n, 26596n, 28273n, 30055n, 31950n, 33965n, 36106n, 38382n,
  40802n, 43374n, 46109n, 49016n, 52106n, 55391n, 58884n, 62596n, 66542n, 70737n, 75197n, 79938n,
  84978n, 90335n, 96030n, 102085n, 108520n, 115362n, 122635n, 130367n, 138586n, 147323n, 156611n, 166484n,
  176981n, 188138n, 200000n,
];

export const ALLOWANCE_STEP_PPM: readonly bigint[] = [
  100n, 102n, 104n, 107n, 109n, 112n, 115n, 117n, 120n, 123n, 126n, 129n,
  132n, 135n, 138n, 142n, 145n, 149n, 152n, 156n, 159n, 163n, 167n, 171n,
  175n, 179n, 184n, 188n, 193n, 197n, 202n, 207n, 212n, 217n, 222n, 227n,
  232n, 238n, 244n, 250n, 255n, 262n, 268n, 274n, 281n, 287n, 294n, 301n,
  308n, 316n, 323n, 331n, 339n, 347n, 355n, 364n, 372n, 381n, 390n, 399n,
  409n, 419n, 429n, 439n, 449n, 460n, 471n, 482n, 494n, 505n, 517n, 530n,
  542n, 555n, 568n, 582n, 596n, 610n, 625n, 639n, 655n, 670n, 686n, 702n,
  719n, 736n, 754n, 772n, 790n, 809n, 828n, 848n, 868n, 889n, 910n, 931n,
  954n, 976n, 1000n,
];
const BPS = 10_000n;
const PPM = 1_000_000n;

export type LotErrorCode = "Zero" | "Overflow" | "Locked" | "Allowance" | "NoTokens" | "Released";
export class LotMathError extends Error {
  readonly code: LotErrorCode;
  constructor(code: LotErrorCode) {
    super(`floor-math stack_lot: ${code}`);
    this.name = "LotMathError";
    this.code = code;
  }
}
const fail = (c: LotErrorCode): never => {
  throw new LotMathError(c);
};

export interface Lot {
  sqrtAth0: bigint;
  lot: bigint;
  locked: bigint;
  releasedAt: bigint;
  drawn: bigint;
  filled: bigint;
  lent: bigint;
  allowUsed: bigint;
  allowCutPpm: bigint;
  allowLevel: bigint;
}
export const emptyLot = (): Lot => ({ sqrtAth0: 0n, lot: 0n, locked: 0n, releasedAt: 0n, drawn: 0n, filled: 0n, lent: 0n, allowUsed: 0n, allowCutPpm: 0n, allowLevel: 0n });

const sat = (a: bigint, b: bigint): bigint => (a > b ? a - b : 0n);
const u64 = (x: bigint): bigint => (x > U64_MAX ? fail("Overflow") : x);

export const lotHeld = (l: Lot): bigint => { const s = l.locked + l.lent; return s > U64_MAX ? U64_MAX : s; };

export const lotPlaced = (l: Lot): bigint => sat(l.drawn, l.filled);

export const lotLeft = (l: Lot): bigint => sat(l.locked, lotPlaced(l));

export const ath = (sqrtP: bigint, sqrtLMax: bigint): bigint => (sqrtP > sqrtLMax ? sqrtP : sqrtLMax);

export const withLot = (sup: Supply, held: bigint): Supply => ({ live: sat(sup.live, held), dead: sup.dead });

export function lotRelease(l: Lot, tokens: bigint, sqrtCut: bigint, now: bigint): Lot {
  if (l.sqrtAth0 !== 0n || l.lot !== 0n) return fail("Released");
  return { ...l, sqrtAth0: sqrtCut, lot: tokens, locked: tokens, releasedAt: now };
}

const levelRow = (t: readonly bigint[], level: number): bigint => (level === 0 ? 0n : t[Math.min(level, ALLOWANCE_TOP_LEVEL) - 1]);
export const allowanceStartPpm = (level: number): bigint => levelRow(ALLOWANCE_START_PPM, level);
export const allowanceStepPpm = (level: number): bigint => levelRow(ALLOWANCE_STEP_PPM, level);

export const allowanceStart = (l: Lot, level: number): Lot => ({ ...l, allowLevel: BigInt(Math.min(level, 0xffff)) });

export function allowanceCap(l: Lot, sqrtAth: bigint): bigint {
  const lv = Number(l.allowLevel);
  const start = (N0 * allowanceStartPpm(lv)) / PPM;
  const step = (N0 * allowanceStepPpm(lv)) / PPM;
  const cap = start + step * BigInt(athSteps(l.sqrtAth0, sqrtAth));
  return cap > N0 ? N0 : cap;
}
export const allowanceRemaining = (l: Lot, sqrtAth: bigint): bigint => allowanceLeft(allowanceCap(l, sqrtAth), l.allowCutPpm, l.allowUsed);

export function lotUnlockedFree(l: Lot, sqrtAth: bigint): bigint {
  const a = lotLeft(l);
  const b = allowanceRemaining(l, sqrtAth);
  return a < b ? a : b;
}

export function lotDraw(l: Lot, sqrtAth: bigint, tokens: bigint): Lot {
  if (tokens === 0n) return fail("Zero");
  if (tokens > lotUnlockedFree(l, sqrtAth)) return fail("Locked");
  return { ...l, drawn: u64(l.drawn + tokens), allowUsed: l.allowUsed + tokens > U64_MAX ? U64_MAX : l.allowUsed + tokens };
}
export function lotReturn(l: Lot, tokens: bigint): Lot {
  if (tokens > lotPlaced(l)) return fail("Locked");
  return { ...l, drawn: l.drawn - tokens, allowUsed: sat(l.allowUsed, tokens) };
}
export function lotSold(l: Lot, tokens: bigint): Lot {
  if (tokens > lotPlaced(l) || tokens > l.locked) return fail("Locked");
  return { ...l, filled: l.filled + tokens, locked: l.locked - tokens };
}

export function allowanceReserve(l: Lot, sqrtAth: bigint, tokens: bigint): Lot {
  if (tokens === 0n) return fail("Zero");
  if (tokens > allowanceRemaining(l, sqrtAth)) return fail("Allowance");
  return { ...l, allowUsed: l.allowUsed + tokens };
}
export function allowanceRelease(l: Lot, tokens: bigint): Lot {
  if (tokens > l.allowUsed) return fail("Overflow");
  return { ...l, allowUsed: l.allowUsed - tokens };
}

export function allowanceCut(l: Lot, shareBps: number, sold: bigint, heldBefore: bigint): Lot {
  if (heldBefore === 0n || sold === 0n) return l;
  const soldBps = mulDiv(sold < heldBefore ? sold : heldBefore, BPS, heldBefore, UP) ?? BPS;
  const add = BigInt(allowanceCutPpm([[shareBps, Number(soldBps & 0xffffn)]]));
  const v = l.allowCutPpm + add;
  return { ...l, allowCutPpm: v > PPM ? PPM : v };
}

export function lotLendOut(l: Lot, tokens: bigint): Lot {
  if (tokens === 0n) return fail("Zero");
  if (tokens > lotLeft(l)) return fail("NoTokens");
  return { ...l, locked: l.locked - tokens, lent: l.lent + tokens };
}
export function lotLendIn(l: Lot, tokens: bigint): Lot {
  if (tokens > l.lent) return fail("NoTokens");
  return { ...l, lent: l.lent - tokens, locked: l.locked + tokens };
}
export function lotLendReleased(l: Lot, tokens: bigint): Lot {
  if (tokens > l.lent) return fail("NoTokens");
  return { ...l, lent: l.lent - tokens };
}

export interface LaunchLotFields {
  sqrtAthAccelerate: bigint; otcLot: bigint; otcLocked: bigint; releasedAt: bigint; lotDrawn: bigint; lotFilled: bigint; lotLent: bigint;
  allowUsed: bigint; allowCutPpm: number; allowLevel: number; sqrtP: bigint; sqrtLMax: bigint;
}

export const lotOfLaunch = (l: LaunchLotFields): Lot => ({
  sqrtAth0: l.sqrtAthAccelerate, lot: l.otcLot, locked: l.otcLocked, releasedAt: l.releasedAt, drawn: l.lotDrawn, filled: l.lotFilled,
  lent: l.lotLent, allowUsed: l.allowUsed, allowCutPpm: BigInt(l.allowCutPpm), allowLevel: BigInt(l.allowLevel),
});

export const launchUnlockedFree = (l: LaunchLotFields): bigint => lotUnlockedFree(lotOfLaunch(l), ath(l.sqrtP, l.sqrtLMax));
