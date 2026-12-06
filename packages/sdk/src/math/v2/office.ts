

export const OFFICE_MEMBERS_MAX = 50;

export const OFFICE_MEMBERS_CEIL = 10_000;

export const OFFICE_MERGE_PAGE = 25;
export const OFFICE_POSITIONS_MAX = 6;
export const OFFICE_SHARE_MAX_BPS = 10_000;

export const OFFICE_ERRORS = [
  "NotMember", "NotController", "Full", "AlreadyMember", "ShareSum", "OverShare", "NoCash", "Positions", "ZeroAmount", "ZeroUnits",
  "ZeroValue", "NotHeld", "MergeSize", "NotMergeable", "MergeMismatch", "NotSeller", "WrongQuote", "ControllerLeaves", "Slippage",
  "Overflow", "OfficeExists", "MergeLocked", "NoMerge",
] as const;
export type OfficeError = (typeof OFFICE_ERRORS)[number];
export type OfficeResult<T> = { ok: true; value: T } | { ok: false; err: OfficeError };

const U128_MAX = (1n << 128n) - 1n;
const ok = <T>(value: T): OfficeResult<T> => ({ ok: true, value });
const no = <T>(err: OfficeError): OfficeResult<T> => ({ ok: false, err });
const fit = (v: bigint): OfficeResult<bigint> => (v > U128_MAX ? no("Overflow") : ok(v));

export function poolValue(cash: bigint, values: readonly bigint[]): OfficeResult<bigint> {
  let v = cash;
  for (const x of values) v += x;
  return fit(v);
}

export function mintUnits(d: bigint, U: bigint, V: bigint): OfficeResult<bigint> {
  if (d === 0n) return no("ZeroAmount");
  if (U === 0n) return ok(d);
  if (V === 0n) return no("ZeroValue");
  const m = (d * U) / V;
  if (m === 0n) return no("ZeroUnits");
  return fit(m);
}

export function slice(x: bigint, u: bigint, U: bigint): OfficeResult<bigint> {
  if (U === 0n) return no("ZeroUnits");
  if (u > U) return no("NotHeld");
  if (u === U) return ok(x);
  return ok((x * u) / U);
}

export function leaveSlices(cash: bigint, tokens: readonly bigint[], u: bigint, U: bigint): OfficeResult<{ cash: bigint; tokens: bigint[] }> {
  if (tokens.length > OFFICE_POSITIONS_MAX) return no("Positions");
  const c = slice(cash, u, U);
  if (!c.ok) return c;
  const out: bigint[] = [];
  for (const t of tokens) {
    const s = slice(t, u, U);
    if (!s.ok) return s;
    out.push(s.value);
  }
  return ok({ cash: c.value, tokens: out });
}

export function costRelease(cost: bigint, tokens: bigint, part: bigint): OfficeResult<bigint> {
  if (part > tokens) return no("NotHeld");
  if (part === tokens) return ok(tokens === 0n ? 0n : cost);
  return ok((cost * part) / tokens);
}

export function checkSetShare(sum: bigint, old: bigint, next: bigint): OfficeResult<bigint> {
  if (old > sum) return no("Overflow");
  if (next > BigInt(OFFICE_SHARE_MAX_BPS)) return no("ShareSum");
  const s = sum - old + next;
  if (s > BigInt(OFFICE_SHARE_MAX_BPS)) return no("ShareSum");
  return ok(s);
}

export const spendLimit = (shareBps: bigint, V: bigint): bigint => (shareBps * V) / 10_000n;

export function checkBuy(shareBps: bigint, openCost: bigint, gross: bigint, cash: bigint, V: bigint): OfficeResult<null> {
  if (gross === 0n) return no("ZeroAmount");
  if (gross > cash) return no("NoCash");
  if (openCost + gross > spendLimit(shareBps, V)) return no("OverShare");
  return ok(null);
}

export function checkPositions(n: number, isNew: boolean): OfficeResult<null> {
  return isNew && n >= OFFICE_POSITIONS_MAX ? no("Positions") : ok(null);
}

export const checkAddMember = (n: number, cap: number): OfficeResult<null> => (n >= cap ? no("Full") : ok(null));

export function mergeUnits(u: bigint, uFrom: bigint, vFrom: bigint, uTo: bigint, vTo: bigint): OfficeResult<bigint> {
  if (u > uFrom) return no("NotHeld");
  if (uTo === 0n) return ok(u);
  if (vTo === 0n) return no("ZeroValue");
  if (u === 0n || vFrom === 0n) return ok(0n);
  return fit((u * vFrom * uTo) / (uFrom * vTo));
}

export function checkMerge(nA: number, capA: number, nB: number, capB: number, posA: number, posB: number): OfficeResult<number> {
  if (capA === 0 || capA !== capB || nA !== capA || nB !== capB) return no("MergeSize");
  const cap = capA + capB;
  if (cap > OFFICE_MEMBERS_CEIL) return no("NotMergeable");
  if (posA + posB > OFFICE_POSITIONS_MAX) return no("Positions");
  return ok(cap);
}

export function checkMergeValue(uFrom: bigint, vFrom: bigint, uTo: bigint, vTo: bigint): OfficeResult<null> {
  if (uTo > 0n && vTo === 0n) return no("ZeroValue");
  const all = mergeUnits(uFrom, uFrom, vFrom, uTo, vTo);
  if (!all.ok) return no(all.err);
  return uTo + all.value > U128_MAX ? no("Overflow") : ok(null);
}

export const checkUnlocked = (merging: boolean): OfficeResult<null> => (merging ? no("MergeLocked") : ok(null));

export type MergePage = { moved: number; shareFrom: number; leftAfter: number; last: boolean };

export function mergeStep(capB: number, left: number): OfficeResult<MergePage> {
  if (left === 0 || left > capB) return no("NoMerge");
  const moved = Math.min(left, OFFICE_MERGE_PAGE);
  return ok({ moved, shareFrom: capB - left, leftAfter: left - moved, last: left === moved });
}

export const mergeSteps = (nB: number): number => Math.ceil(nB / OFFICE_MERGE_PAGE);
