

import { addressBytes } from "../codec.ts";
import { launchPda } from "../solana/floor/program.ts";
import { TOKEN_2022_PROGRAM_ID } from "../solana/pda.ts";
import type { AccountMeta, Instruction } from "../solana/instruction.ts";
import { decodeLaunchV2 } from "./layouts.ts";
import { mintTlvV2 } from "./quoteMint.ts";
import { FLOOR_HOOK_PROGRAM_ID, hookAccountsFor } from "./solana.ts";
import type { Ctx } from "./solana.ts";
import { officeBuyInstruction, officePda, officeSellInstruction } from "./office-solana.ts";
import type { OfficeLaunchAccounts, OfficeValuePosition } from "./office-solana.ts";
import { decodeOffice, officeAccountToRead } from "./office-read.ts";
import type { OfficeRead } from "./office-read.ts";

const EXT_TRANSFER_HOOK = 14;

export function isHookedQuoteMint(mintData: Uint8Array, hookProgramId: string = FLOOR_HOOK_PROGRAM_ID): boolean {
  const hook = addressBytes(hookProgramId);
  return mintTlvV2(mintData).some((e) => e.type === EXT_TRANSFER_HOOK && e.value.length >= 64 && e.value.subarray(32, 64).every((b, i) => b === hook[i]));
}

export interface OfficeQuoteSide { quoteMint: string; quoteTokenProgram: string; quoteExtra?: AccountMeta[] }

export interface OfficeTradeSetup {

  launch: string;
  baseMint: string;
  quoteMint: string;
  quoteTokenProgram: string;

  quoteHooked: boolean;

  buy: { launch: OfficeLaunchAccounts } & OfficeQuoteSide;

  sell: { launch: OfficeLaunchAccounts } & OfficeQuoteSide;
}

export function officeLaunchAccounts(p: { launchData: Uint8Array; officeId: Uint8Array | string; office?: string; launch?: string; quoteMintData?: Uint8Array } & Ctx): OfficeTradeSetup {
  const l = decodeLaunchV2(p.launchData);
  const baseMint: string = l.baseMint;
  const quoteMint: string = l.quoteMint;
  const quoteTokenProgram: string = l.quoteTokenProgram;
  const launch = launchPda(baseMint, p.programId)[0];
  if (p.launch !== undefined && p.launch !== launch) throw new RangeError(`launch ${p.launch} is not the launch PDA of base mint ${baseMint} (${launch})`);
  const office = p.office ?? officePda(p.officeId, p.programId)[0];
  const hooked = quoteTokenProgram === TOKEN_2022_PROGRAM_ID && p.quoteMintData !== undefined && isHookedQuoteMint(p.quoteMintData, p.hookProgramId);
  const ctx = { programId: p.programId, hookProgramId: p.hookProgramId };
  const accounts = (isBuy: boolean): OfficeLaunchAccounts => ({
    launch, baseMint, tokenVault: l.tokenVault, quoteVault: l.quoteVault,
    hookExtra: hookAccountsFor({ baseMint, srcOwner: isBuy ? launch : office, dstOwner: isBuy ? office : launch, ...ctx }),
  });
  const side = (isBuy: boolean): OfficeQuoteSide => ({
    quoteMint, quoteTokenProgram,
    ...(hooked ? { quoteExtra: hookAccountsFor({ baseMint: quoteMint, srcOwner: isBuy ? office : launch, dstOwner: isBuy ? launch : office, ...ctx }) } : {}),
  });
  return { launch, baseMint, quoteMint, quoteTokenProgram, quoteHooked: hooked, buy: { launch: accounts(true), ...side(true) }, sell: { launch: accounts(false), ...side(false) } };
}

export interface OfficeTradeRead {
  officeId: string;
  office: OfficeRead;

  positions: OfficeValuePosition[];
  trade: OfficeTradeSetup;

  ctx: Ctx;
}

export async function readOfficeTrade(p: { officeId: Uint8Array | string; baseMint: string; fetch: (address: string) => Promise<Uint8Array | null> } & Ctx): Promise<OfficeTradeRead> {
  const ctx = { programId: p.programId, hookProgramId: p.hookProgramId };
  const officeAddr = officePda(p.officeId, p.programId)[0];
  const launchAddr = launchPda(p.baseMint, p.programId)[0];
  const [officeData, launchData] = await Promise.all([p.fetch(officeAddr), p.fetch(launchAddr)]);
  if (!officeData) throw new Error(`Office ${officeAddr} does not exist`);
  const acc = decodeOffice(officeData);
  const office = officeAccountToRead(acc);
  if (!office.opened) throw new Error(`Office ${officeAddr} is not opened (merged away)`);
  if (!launchData) throw new Error(`launch ${launchAddr} does not exist`);
  const l = decodeLaunchV2(launchData);
  if (l.baseMint !== p.baseMint) throw new Error(`launch ${launchAddr} holds base mint ${l.baseMint}, not ${p.baseMint}`);
  if (l.quoteMint !== acc.quoteMint) throw new Error(`launch quote ${l.quoteMint} is not the Office's quote ${acc.quoteMint} (OfficeWrongQuote)`);
  const quoteMintData = l.quoteTokenProgram === TOKEN_2022_PROGRAM_ID ? (await p.fetch(l.quoteMint)) ?? undefined : undefined;
  if (l.quoteTokenProgram === TOKEN_2022_PROGRAM_ID && !quoteMintData) throw new Error(`quote mint ${l.quoteMint} does not exist`);
  const trade = officeLaunchAccounts({ launchData, officeId: p.officeId, office: officeAddr, quoteMintData, ...ctx });
  const positions = office.positions.map((x) => ({ launch: launchPda(x.launch, p.programId)[0], baseMint: x.launch }));
  return { officeId: typeof p.officeId === "string" ? p.officeId : "0x" + [...p.officeId].map((b) => b.toString(16).padStart(2, "0")).join(""), office, positions, trade, ctx };
}

export function officeBuyFromRead(r: OfficeTradeRead, a: { member: string; gross: bigint; minTokens: bigint }): Instruction {
  return officeBuyInstruction({ ...r.ctx, officeId: r.officeId, member: a.member, gross: a.gross, minTokens: a.minTokens, positions: r.positions, ...r.trade.buy });
}

export function officeSellFromRead(r: OfficeTradeRead, a: { signer: string; buyer: string; tokens: bigint; minOut: bigint }): Instruction {
  return officeSellInstruction({ ...r.ctx, officeId: r.officeId, signer: a.signer, buyer: a.buyer, tokens: a.tokens, minOut: a.minOut, ...r.trade.sell });
}
