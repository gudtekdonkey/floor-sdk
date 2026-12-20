// SPDX-License-Identifier: Apache-2.0
pub mod ask;
pub mod book;
pub mod create;
pub mod escrow;
pub mod escrow_v3;
pub mod feasibility;
pub mod fees;
pub mod lend;
pub mod marginal;
pub mod otc;
pub mod otc_fee;
pub mod preset;
pub mod quote;
pub mod recycle;
pub mod relay;
pub mod release;
pub mod rows;
pub mod split;
pub mod stack_lot;
pub mod tail_stack;
pub mod sqrt;
pub mod team;
pub mod team_split;
pub mod supply;
pub mod trade;
pub mod wide;
pub mod escrow_gen;
pub mod floor_fee;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum V2Error {
    RowInvalid,
    Zero,
    Overflow,
    SupplyShort,
    TargetUnreachable(u8),
    NotHolder,
    WExceedsSupply,
    NotHeld,
}
