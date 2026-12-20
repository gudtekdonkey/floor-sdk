// SPDX-License-Identifier: Apache-2.0
use super::escrow_v3::KOL_REF_BPS;
use super::lend::LEND_YEAR_SECS;
use super::team::{floor_slices, platform_legs_og, DEAL_FEE_CAP_MAX_BPS};
use super::wide::{mul_div, Round};
use crate::MathError;

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FeeKind {
    None = 0,
    Liquidity = 1,
    Token = 2,
    Marketing = 3,
    Otc = 4,
    LendingPrincipal = 5,
    LendingInterest = 6,
    Launch = 7,
    MarketMaking = 8,
    Tag = 9,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RefSet {
    None,
    Trader { present: [bool; 3], og: [bool; 3] },
    Kol { present: [bool; 3] },
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct FeeSplit {
    pub fee: u128,
    pub floor: u128,
    pub refs: [u128; 3],
    pub rest: u128,
}

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FeeError {
    UnknownKind = 1,
    Reserved = 2,
    Discount = 3,
    Rate = 4,
    Refs = 5,
    Overflow = 6,
}

pub const LOCK_TIERS_MAX: usize = 8;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct LockTiers {
    pub len: u8,
    pub tiers: [(u64, u16); LOCK_TIERS_MAX],
}

const BPS: u16 = 10_000;
pub const FEE_KIND_LAST: u8 = 9;

pub const MONTH_SECS: u64 = LEND_YEAR_SECS / 12;
pub const DEFAULT_LOCK_TERM_SECS: u64 = 3 * MONTH_SECS;

pub const LOCK_TIERS_DA132: LockTiers = LockTiers {
    len: 4,
    tiers: [
        (DEFAULT_LOCK_TERM_SECS, 0),
        (6 * MONTH_SECS, 1_000),
        (12 * MONTH_SECS, 2_500),
        (24 * MONTH_SECS, 4_000),
        (0, 0),
        (0, 0),
        (0, 0),
        (0, 0),
    ],
};

pub const MARKETING_FEE_BPS: u16 = super::escrow::DEAL_ESCROW_FEE_BPS;
pub const OTC_FEE_BPS: u16 = super::otc_fee::OTC_FILL_FEE_BPS;
pub const LENDING_PRINCIPAL_FEE_BPS: u16 = super::lend::LEND_FEE_PRINCIPAL_BPS as u16;
pub const LENDING_PRINCIPAL_FEE_MAX_BPS: u16 = 500;
pub const LENDING_INTEREST_FEE_BPS: u16 = super::lend::LEND_FEE_INTEREST_BPS as u16;
pub const LENDING_INTEREST_FEE_MIN_BPS: u16 = 100;
pub const LENDING_INTEREST_FEE_MAX_BPS: u16 = 2_000;
pub const MARKET_MAKING_FEE_BPS: u16 = 1_000;

pub fn rate_bounds(kind: FeeKind) -> Option<(u16, u16)> {
    match kind {
        FeeKind::Marketing => Some((0, DEAL_FEE_CAP_MAX_BPS)),
        FeeKind::Otc => Some((0, OTC_FEE_BPS)),
        FeeKind::LendingPrincipal => Some((LENDING_PRINCIPAL_FEE_BPS, LENDING_PRINCIPAL_FEE_MAX_BPS)),
        FeeKind::LendingInterest => Some((LENDING_INTEREST_FEE_MIN_BPS, LENDING_INTEREST_FEE_MAX_BPS)),
        FeeKind::MarketMaking => Some((0, MARKET_MAKING_FEE_BPS)),
        FeeKind::None | FeeKind::Liquidity | FeeKind::Token | FeeKind::Launch | FeeKind::Tag => None,
    }
}

pub fn fee_kind(id: u8) -> Result<FeeKind, FeeError> {
    Ok(match id {
        1 => FeeKind::Liquidity,
        2 => FeeKind::Token,
        3 => FeeKind::Marketing,
        4 => FeeKind::Otc,
        5 => FeeKind::LendingPrincipal,
        6 => FeeKind::LendingInterest,
        7 => FeeKind::Launch,
        8 => FeeKind::MarketMaking,
        9 => FeeKind::Tag,
        _ => return Err(FeeError::UnknownKind),
    })
}

pub const fn discountable(kind: FeeKind) -> bool {
    matches!(
        kind,
        FeeKind::Liquidity | FeeKind::Marketing | FeeKind::Otc | FeeKind::LendingPrincipal | FeeKind::LendingInterest | FeeKind::MarketMaking
    )
}

pub fn fee_row_ok(kind: FeeKind, rate_bps: u16) -> Result<(), FeeError> {
    match kind {
        FeeKind::None => return Err(FeeError::UnknownKind),
        FeeKind::Tag => return Err(FeeError::Reserved),
        _ => {}
    }
    match rate_bounds(kind) {
        Some((lo, hi)) if lo <= rate_bps && rate_bps <= hi => Ok(()),
        _ => Err(FeeError::Rate),
    }
}

fn refs_none(refs: RefSet) -> Result<(), FeeError> {
    match refs {
        RefSet::None => Ok(()),
        _ => Err(FeeError::Refs),
    }
}

pub fn floor_fee(kind: FeeKind, base: u128, rate_bps: u16, discount_bps: u16, refs: RefSet) -> Result<FeeSplit, FeeError> {
    if discount_bps > BPS {
        return Err(FeeError::Discount);
    }
    let d = if discountable(kind) { discount_bps } else { 0 };
    match kind {
        FeeKind::None => Err(FeeError::UnknownKind),
        FeeKind::Tag => Err(FeeError::Reserved),
        FeeKind::Liquidity => {
            let (refs, floor) = match refs {
                RefSet::None => ([0; 3], base),
                RefSet::Trader { present, og } => platform_legs_og(base, present, og)?,
                RefSet::Kol { .. } => return Err(FeeError::Refs),
            };
            Ok(FeeSplit { fee: base, floor, refs, rest: 0 })
        }
        FeeKind::Token | FeeKind::Launch => {
            refs_none(refs)?;
            Ok(FeeSplit { fee: base, floor: base, refs: [0; 3], rest: 0 })
        }
        FeeKind::Marketing | FeeKind::Otc | FeeKind::MarketMaking | FeeKind::LendingPrincipal | FeeKind::LendingInterest => {
            let (_, hi) = rate_bounds(kind).ok_or(FeeError::Rate)?;
            if rate_bps > hi {
                return Err(FeeError::Rate);
            }
            let keep = (BPS - d) as u128;
            let fee = mul_div(base, rate_bps as u128 * keep, BPS as u128 * BPS as u128, Round::Down).ok_or(FeeError::Overflow)?;
            let (refs, floor) = match (kind, refs) {
                (_, RefSet::None) => ([0; 3], fee),
                (FeeKind::Marketing, RefSet::Kol { present }) => floor_slices(fee, present, KOL_REF_BPS)?,
                _ => return Err(FeeError::Refs),
            };
            Ok(FeeSplit { fee, floor, refs, rest: base - fee })
        }
    }
}

pub fn floor_rate_ppm(kind: FeeKind, ppm: u32, discount_bps: u16) -> u32 {
    if !matches!(kind, FeeKind::Liquidity) || discount_bps == 0 || discount_bps > BPS {
        return ppm;
    }
    ((ppm as u64 * (BPS - discount_bps) as u64) / BPS as u64) as u32
}

pub fn tiers_ok(t: &LockTiers) -> bool {
    let n = t.len as usize;
    if n > LOCK_TIERS_MAX {
        return false;
    }
    let mut i = 0;
    while i < n {
        let (term, d) = t.tiers[i];
        if d > BPS {
            return false;
        }
        if i > 0 {
            let (pt, pd) = t.tiers[i - 1];
            if term <= pt || d < pd {
                return false;
            }
        }
        i += 1;
    }
    true
}

pub fn lock_discount_bps(term_left_secs: u64, tiers: &LockTiers) -> u16 {
    if !tiers_ok(tiers) {
        return 0;
    }
    let mut out = 0;
    for &(term, d) in &tiers.tiers[..tiers.len as usize] {
        if term <= term_left_secs {
            out = d;
        }
    }
    out
}

pub fn lock_discount_at(locked_until: Option<u64>, now: u64, tiers: Option<&LockTiers>) -> u16 {
    match (locked_until, tiers) {
        (Some(until), Some(t)) => lock_discount_bps(until.saturating_sub(now), t),
        _ => 0,
    }
}

impl From<MathError> for FeeError {
    fn from(_: MathError) -> FeeError {
        FeeError::Overflow
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::v2::{lend, otc_fee, team, team_split};

    const USD: u128 = 1_000_000;

    #[test]
    fn discount_zero_is_today() {
        for &base in &[0u128, 1, 99, 1_234_567, 5_000 * USD, u64::MAX as u128, u128::MAX / 3] {
            let m = floor_fee(FeeKind::Marketing, base, MARKETING_FEE_BPS, 0, RefSet::None).unwrap();
            assert_eq!((m.fee, m.rest), team::deal_fee(base, MARKETING_FEE_BPS).unwrap());
            let o = floor_fee(FeeKind::Otc, base, OTC_FEE_BPS, 0, RefSet::None).unwrap();
            let t = otc_fee::fill_fee(base);
            assert_eq!((o.floor, o.rest), (t.platform, t.seller));
            assert_eq!(o.fee, team_split::bps_of(base, OTC_FEE_BPS));
            if base <= u64::MAX as u128 {
                let p = floor_fee(FeeKind::LendingPrincipal, base, LENDING_PRINCIPAL_FEE_BPS, 0, RefSet::None).unwrap();
                assert_eq!(p.fee, lend::principal_fee(base));
                let i = floor_fee(FeeKind::LendingInterest, base, LENDING_INTEREST_FEE_BPS, 0, RefSet::None).unwrap();
                assert_eq!(i.fee, lend::interest_fee(base));
            }
            let l = floor_fee(FeeKind::Liquidity, base, 0, 0, RefSet::Trader { present: [true, true, false], og: [false, true, false] }).unwrap();
            let (r, rest) = team::platform_legs_og(base, [true, true, false], [false, true, false]).unwrap();
            assert_eq!((l.refs, l.floor, l.fee, l.rest), (r, rest, base, 0));
        }
        assert_eq!(floor_rate_ppm(FeeKind::Liquidity, 4_000, 0), 4_000);
    }

    #[test]
    fn spec_examples() {
        let l = floor_fee(FeeKind::Liquidity, 4 * USD, 0, 0, RefSet::Trader { present: [true; 3], og: [false; 3] }).unwrap();
        assert_eq!(l.refs, [960_000, 168_000, 72_000]);
        assert_eq!(l.floor, 2_800_000);
        let m = floor_fee(FeeKind::Marketing, 1_000 * USD, 1_000, 0, RefSet::Kol { present: [true; 3] }).unwrap();
        assert_eq!((m.fee, m.refs, m.floor, m.rest), (100 * USD, [24 * USD, 4_200_000, 1_800_000], 70 * USD, 900 * USD));
        assert_eq!(floor_fee(FeeKind::Otc, 5_000 * USD, 100, 0, RefSet::None).unwrap().fee, 50 * USD);
        assert_eq!(floor_fee(FeeKind::LendingPrincipal, 1_234_567, 100, 0, RefSet::None).unwrap().fee, 12_345);
        assert_eq!(floor_fee(FeeKind::LendingInterest, 150 * USD, 1_000, 0, RefSet::None).unwrap().rest, 135 * USD);
        assert_eq!(floor_fee(FeeKind::MarketMaking, 8_000 * USD, 1_000, 0, RefSet::None).unwrap().fee, 800 * USD);
        assert_eq!(floor_fee(FeeKind::Launch, 10 * USD, 0, 4_000, RefSet::None).unwrap().fee, 10 * USD);
    }

    #[test]
    fn discount_lowers_only_floor_fees() {
        let m = floor_fee(FeeKind::Marketing, 1_000 * USD, 1_000, 2_500, RefSet::Kol { present: [true; 3] }).unwrap();
        assert_eq!(m.fee, 75 * USD);
        assert_eq!(m.fee, m.floor + m.refs.iter().sum::<u128>());
        assert_eq!(m.rest, 925 * USD);
        assert_eq!(floor_fee(FeeKind::Otc, 333, 100, 1_000, RefSet::None).unwrap().fee, 2);
        assert_eq!(floor_fee(FeeKind::Token, 7, 0, 4_000, RefSet::None).unwrap().fee, 7);
        assert_eq!(floor_rate_ppm(FeeKind::Liquidity, 4_000, 4_000), 2_400);
        assert_eq!(floor_rate_ppm(FeeKind::Token, 1_000, 4_000), 1_000);
        assert_eq!(floor_rate_ppm(FeeKind::Liquidity, 4_000, 10_001), 4_000);
        assert_eq!(floor_fee(FeeKind::LendingPrincipal, 1_234_567, 100, 1_000, RefSet::None).unwrap().fee, 11_111);
    }

    #[test]
    fn da322_every_floor_fee_rounds_down() {
        let p = floor_fee(FeeKind::LendingPrincipal, 199, 100, 0, RefSet::None).unwrap();
        assert_eq!((p.fee, p.floor, p.rest), (1, 1, 198));
        assert_eq!(lend::principal_fee(199), 1);
        assert_eq!(floor_fee(FeeKind::LendingInterest, 19, 1_000, 0, RefSet::None).unwrap().rest, 18);
        assert_eq!(lend::interest_fee(19), 1);
        assert_eq!(floor_fee(FeeKind::Otc, 199, 100, 0, RefSet::None).unwrap().fee, 1);
        assert_eq!(floor_fee(FeeKind::Marketing, 19, 1_000, 0, RefSet::None).unwrap().fee, 1);
        assert_eq!(floor_fee(FeeKind::MarketMaking, 19, 1_000, 0, RefSet::None).unwrap().fee, 1);
        let l = floor_fee(FeeKind::Liquidity, 7, 0, 0, RefSet::Trader { present: [true; 3], og: [false; 3] }).unwrap();
        assert_eq!((l.refs, l.floor), ([3, 0, 0], 4));
        let l = floor_fee(FeeKind::Liquidity, 7, 0, 0, RefSet::Trader { present: [true, false, false], og: [false; 3] }).unwrap();
        assert_eq!((l.refs, l.floor), ([2, 0, 0], 5));
        let m = floor_fee(FeeKind::Marketing, 19, 1_000, 0, RefSet::Kol { present: [true; 3] }).unwrap();
        assert_eq!((m.fee, m.refs, m.floor), (1, [1, 0, 0], 0));
        for base in 0..5_000u128 {
            let l = floor_fee(FeeKind::Liquidity, base, 0, 0, RefSet::Trader { present: [true; 3], og: [false; 3] }).unwrap();
            assert_eq!(l.floor, base * 7_000 / 10_000, "{base}");
            assert_eq!(l.floor + l.refs.iter().sum::<u128>(), base);
        }
    }

    #[test]
    fn refusals() {
        assert_eq!(floor_fee(FeeKind::Tag, 1, 0, 0, RefSet::None), Err(FeeError::Reserved));
        assert_eq!(floor_fee(FeeKind::None, 1, 0, 0, RefSet::None), Err(FeeError::UnknownKind));
        assert_eq!(floor_fee(FeeKind::Otc, 1, 101, 0, RefSet::None), Err(FeeError::Rate));
        assert_eq!(floor_fee(FeeKind::Otc, 1, 100, 10_001, RefSet::None), Err(FeeError::Discount));
        assert_eq!(floor_fee(FeeKind::Otc, 1, 100, 0, RefSet::Kol { present: [true; 3] }), Err(FeeError::Refs));
        assert_eq!(floor_fee(FeeKind::Token, 1, 0, 0, RefSet::Trader { present: [true; 3], og: [false; 3] }), Err(FeeError::Refs));
        assert_eq!(fee_row_ok(FeeKind::LendingPrincipal, 99), Err(FeeError::Rate));
        assert_eq!(fee_row_ok(FeeKind::LendingInterest, 2_000), Ok(()));
        assert_eq!(fee_row_ok(FeeKind::Liquidity, 0), Err(FeeError::Rate));
        assert_eq!(fee_row_ok(FeeKind::Tag, 0), Err(FeeError::Reserved));
        for id in 0..=255u8 {
            assert_eq!(fee_kind(id).is_ok(), (1..=FEE_KIND_LAST).contains(&id));
            if let Ok(k) = fee_kind(id) {
                assert_eq!(k as u8, id);
            }
        }
    }

    #[test]
    fn tiers() {
        let t = &LOCK_TIERS_DA132;
        assert!(tiers_ok(t));
        assert_eq!(lock_discount_bps(0, t), 0);
        assert_eq!(lock_discount_bps(DEFAULT_LOCK_TERM_SECS, t), 0);
        assert_eq!(lock_discount_bps(6 * MONTH_SECS - 1, t), 0);
        assert_eq!(lock_discount_bps(6 * MONTH_SECS, t), 1_000);
        assert_eq!(lock_discount_bps(12 * MONTH_SECS, t), 2_500);
        assert_eq!(lock_discount_bps(u64::MAX, t), 4_000);
        assert_eq!(lock_discount_at(None, 0, Some(t)), 0);
        assert_eq!(lock_discount_at(Some(100), 0, None), 0);
        assert_eq!(lock_discount_at(Some(100), 200, Some(t)), 0);
        assert_eq!(lock_discount_at(Some(13 * MONTH_SECS), MONTH_SECS, Some(t)), 2_500);
        let mut bad = *t;
        bad.tiers[1].1 = 5_000;
        assert!(!tiers_ok(&bad));
        assert_eq!(lock_discount_bps(u64::MAX, &bad), 0);
        bad = *t;
        bad.len = 9;
        assert_eq!(lock_discount_bps(u64::MAX, &bad), 0);
    }
}
