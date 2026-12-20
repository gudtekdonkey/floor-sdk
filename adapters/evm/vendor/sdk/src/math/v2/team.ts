

import { fail } from "../index.ts";
import { U64_MAX, U128_MAX } from "./wide.ts";
import { DEAL_FEE_CAP_MAX_BPS } from "./escrow.ts";
import { teamBuyLockSecs } from "./otc-locks.ts";

export const MAX_MEMBERS = 10;
export const WEIGHT_ONE = 1_000_000_000n;

export const CREATOR_BUY_LOCK_SECS = 86_400n;

export {
  CREATOR_REF_BPS,
  CREATOR_REF_OG_BPS,
  OG_MAX,
  OG_WINDOW_SECS,
  TRADER_HOLDER_REF_BPS,
  TRADER_HOLDER_REF_OG_BPS,
  TRADER_REF_BPS,
  TRADER_REF_OG_BPS,
  ogLaunch,
  ogLive,
  ogUntil,
  tierBps,
} from "./fees.ts";

export { platformLegs as platformLegsV2, creatorLegs as creatorLegsV2 } from "./fees.ts";

export { platformLegsOg as platformLegsOgV2, creatorLegsOg as creatorLegsOgV2 } from "./fees.ts";

export { holderLegsOg as holderLegsOgV2 } from "./fees.ts";

const u128 = (x: bigint): bigint => (x < 0n || x > U128_MAX ? fail("Overflow") : x);

const dealPart = (leg: bigint, bps: number): bigint => (bps === 0 || leg === 0n ? 0n : (leg * BigInt(bps)) / 10_000n);
const members = (n: number, what: string): void => {
  if (n !== MAX_MEMBERS) throw new RangeError(`${what}: ${n} entries, want ${MAX_MEMBERS}`);
};

export function weightsV2(paid: readonly bigint[], bought: bigint): number[] {
  members(paid.length, "paid");
  const w: number[] = Array(MAX_MEMBERS).fill(0);
  if (bought === 0n) return w;

  const t = paid.reduce((a, p) => a + p, 0n);
  if (t > U128_MAX || t > bought) fail("Overflow");
  for (let i = 0; i < MAX_MEMBERS; i++) w[i] = Number(((paid[i] < bought ? paid[i] : bought) * WEIGHT_ONE) / bought);
  return w;
}

export function slotWeightsV2(shares: readonly bigint[]): number[] {
  members(shares.length, "shares");
  const total = u128(shares.reduce((a, x) => a + x, 0n));
  if (total === 0n) {
    const w: number[] = Array(MAX_MEMBERS).fill(0);
    w[0] = Number(WEIGHT_ONE);
    return w;
  }
  return weightsV2(shares, total);
}

export function splitMembersV2(amount: bigint, w: readonly number[]): [bigint[], bigint] {
  members(w.length, "weights");
  u128(amount);
  const parts: bigint[] = Array(MAX_MEMBERS).fill(0n);
  let given = 0n;
  for (let i = 0; i < MAX_MEMBERS; i++) {
    const wi = BigInt(w[i]) < WEIGHT_ONE ? BigInt(w[i]) : WEIGHT_ONE;
    let p = (amount * wi) / WEIGHT_ONE;

    if (p > amount - given) p = amount - given;
    parts[i] = p;
    given += p;
  }
  return [parts, amount > given ? amount - given : 0n];
}

export function splitReleaseV2(tokens: bigint, w: readonly number[]): bigint[] {
  members(w.length, "weights");
  if (w.every((x) => x === 0)) {
    const parts: bigint[] = Array(MAX_MEMBERS).fill(0n);
    parts[0] = u128(tokens);
    return parts;
  }
  const [parts, dust] = splitMembersV2(tokens, w);
  parts[0] = u128(parts[0] + dust);
  return parts;
}

export { teamBuyLockSecs };

export function splitTeamBuyV2(tokens: bigint, w: readonly number[], createdAt: bigint, now: bigint, level = 0): bigint[] {
  const lock = teamBuyLockSecs(level);
  const due = createdAt + lock > U64_MAX ? U64_MAX : createdAt + lock;
  if (now < due) fail("NotDue");
  return splitReleaseV2(tokens, w);
}

export function dealFee(owed: bigint, bps: number): { fee: bigint; rest: bigint } {
  if (bps > DEAL_FEE_CAP_MAX_BPS) fail("VaultShareOutOfRange");
  const fee = dealPart(u128(owed), bps);
  return { fee, rest: owed - fee };
}

export function dealFeeDebit(spent: bigint, bps: number): bigint {
  if (bps > DEAL_FEE_CAP_MAX_BPS) fail("VaultShareOutOfRange");
  u128(spent);
  if (bps === 0) return spent;
  const net = (x: bigint): bigint => x - dealPart(x, bps);

  const target = u128(spent + 1n);
  let x = u128((target * 10_000n) / BigInt(10_000 - bps));
  while (x > 0n && net(x - 1n) >= target) x -= 1n;
  while (net(x) < target) x = u128(x + 1n);

  return x - 1n;
}

export function seatNet(owed: bigint, dealFeeBps: number, agencyBps: number): bigint {
  const { rest } = dealFee(owed, dealFeeBps);
  return rest - dealPart(rest, agencyBps);
}
