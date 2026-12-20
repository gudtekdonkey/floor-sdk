// SPDX-License-Identifier: Apache-2.0
use super::escrow::DEAL_ESCROW_FEE_BPS;
use super::marginal::price_x64;
use super::split::{ck_target, f_need, share_split, SplitRow};
use super::sqrt::flat_money_for_tokens;
use super::team::deal_fee;
use super::wide::{mul_div, mul_shr, Round};

pub const OTC_MODE_FIXED: u8 = 0;
pub const OTC_MODE_DISCOUNT: u8 = 1;
pub const OTC_MODE_FLOOR: u8 = 2;
pub const OTC_MAX_DISCOUNT_BPS: u16 = 9_999;
pub const OTC_MAX_FLOOR_BPS: u16 = 50_000;
pub const OTC_MAX_LOCK_SECS: u64 = 157_788_000;

const BPS: u128 = 10_000;

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum OtcError {
    Zero = 0,
    Overflow = 1,
    Mode = 2,
    Discount = 3,
    PriceZero = 4,
    Lock = 5,
    MinFill = 6,
    Expiry = 7,
    Expired = 8,
    FillSmall = 9,
    FillBig = 10,
    Cost = 11,
    NotDue = 12,
    TradedNow = 13,
    BelowFloorCost = 14,
    LockShort = 15,
    AllowanceShort = 16,
    Paused = 17,
    StackShort = 18,
    NotStack = 19,
    NoFloor = 20,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Terms {
    pub mode: u8,
    pub price_x64: u128,
    pub discount_bps: u16,
    pub lock_secs: u64,
    pub min_fill: u64,
    pub expires_at: i64,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Fill {
    pub tokens: u64,
    pub cost: u128,
    pub price_x64: u128,
    pub unlock_at: i64,
    pub remaining: u64,
}

pub fn check_offer(t: &Terms, amount: u64, now: i64) -> Result<(), OtcError> {
    if amount == 0 {
        return Err(OtcError::Zero);
    }
    let bps_ok = match t.mode {
        OTC_MODE_FIXED => t.discount_bps == 0,
        OTC_MODE_DISCOUNT => t.discount_bps <= OTC_MAX_DISCOUNT_BPS,
        OTC_MODE_FLOOR => t.discount_bps <= OTC_MAX_FLOOR_BPS,
        _ => return Err(OtcError::Mode),
    };
    if !bps_ok {
        return Err(OtcError::Discount);
    }
    if t.mode == OTC_MODE_FIXED && t.price_x64 == 0 {
        return Err(OtcError::PriceZero);
    }
    if t.lock_secs > OTC_MAX_LOCK_SECS {
        return Err(OtcError::Lock);
    }
    if t.min_fill == 0 || t.min_fill > amount {
        return Err(OtcError::MinFill);
    }
    if t.expires_at != 0 && t.expires_at <= now {
        return Err(OtcError::Expiry);
    }
    Ok(())
}

pub fn expired(expires_at: i64, now: i64) -> bool {
    expires_at != 0 && now >= expires_at
}

pub fn fill_price_x64(t: &Terms, sqrt_p: u128, sqrt_f: u128) -> Result<u128, OtcError> {
    let p = match t.mode {
        OTC_MODE_FIXED => t.price_x64,
        OTC_MODE_DISCOUNT => {
            if t.discount_bps > OTC_MAX_DISCOUNT_BPS {
                return Err(OtcError::Discount);
            }
            scaled_up(sqrt_p, BPS - t.discount_bps as u128)?.max(t.price_x64)
        }
        OTC_MODE_FLOOR => {
            if t.discount_bps > OTC_MAX_FLOOR_BPS {
                return Err(OtcError::Discount);
            }
            if sqrt_f == 0 {
                return Err(OtcError::PriceZero);
            }
            scaled_up(sqrt_f, BPS + t.discount_bps as u128)?.max(t.price_x64)
        }
        _ => return Err(OtcError::Mode),
    };
    if p == 0 {
        return Err(OtcError::PriceZero);
    }
    Ok(p)
}

fn scaled_up(s: u128, m: u128) -> Result<u128, OtcError> {
    price_x64(s, m * 100, Round::Up).map_err(|_| OtcError::Overflow)
}

pub fn fill_cost(tokens: u64, price_x64: u128) -> Result<u128, OtcError> {
    mul_shr(tokens as u128, price_x64, 64, Round::Up).ok_or(OtcError::Overflow)
}

pub fn fill(
    t: &Terms,
    remaining: u64,
    tokens: u64,
    sqrt_p: u128,
    sqrt_f: u128,
    last_trade_ts: i64,
    now: i64,
    max_cost: u128,
) -> Result<Fill, OtcError> {
    if expired(t.expires_at, now) {
        return Err(OtcError::Expired);
    }
    if tokens == 0 {
        return Err(OtcError::Zero);
    }
    if tokens > remaining {
        return Err(OtcError::FillBig);
    }
    if tokens < t.min_fill.min(remaining) {
        return Err(OtcError::FillSmall);
    }
    if t.mode == OTC_MODE_DISCOUNT && last_trade_ts == now {
        return Err(OtcError::TradedNow);
    }
    let price_x64 = fill_price_x64(t, sqrt_p, sqrt_f)?;
    let cost = fill_cost(tokens, price_x64)?;
    if cost > max_cost {
        return Err(OtcError::Cost);
    }
    let lock = i64::try_from(t.lock_secs).map_err(|_| OtcError::Overflow)?;
    let unlock_at = now.checked_add(lock).ok_or(OtcError::Overflow)?;
    Ok(Fill { tokens, cost, price_x64, unlock_at, remaining: remaining - tokens })
}

pub fn claim_due(unlock_at: i64, now: i64) -> Result<(), OtcError> {
    if now < unlock_at {
        return Err(OtcError::NotDue);
    }
    Ok(())
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct FloorCost {
    pub f: u128,
    pub c: u128,
    pub k: u128,
}

impl FloorCost {
    pub fn total(&self) -> Result<u128, OtcError> {
        self.f.checked_add(self.c).and_then(|x| x.checked_add(self.k)).ok_or(OtcError::Overflow)
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct PaySplit {
    pub f: u128,
    pub c: u128,
    pub k: u128,
    pub platform: u128,
    pub seller: u128,
}

fn sat(x: u128) -> Result<u128, OtcError> {
    if x == u128::MAX {
        Err(OtcError::Overflow)
    } else {
        Ok(x)
    }
}

pub fn stack_floor_cost(row: &SplitRow, sqrt_f: u128, sqrt_t: u128, tokens: u64) -> Result<FloorCost, OtcError> {
    if tokens == 0 {
        return Err(OtcError::Zero);
    }
    if sqrt_f == 0 {
        return Err(OtcError::NoFloor);
    }
    let f = sat(f_need(row, sqrt_f, sqrt_t, tokens as u128).map_err(|_| OtcError::Overflow)?)?;
    let ck = sat(ck_target(row, sqrt_t, tokens).map_err(|_| OtcError::Overflow)?)?;
    let (c, k) = share_split(ck, row.c_share_bps);
    let cost = FloorCost { f, c, k };
    cost.total()?;
    Ok(cost)
}

pub fn cover_row(row: &SplitRow, accelerated: bool) -> SplitRow {
    if accelerated {
        SplitRow { ck_bps: 0, ..*row }
    } else {
        *row
    }
}

pub fn lot_floor_cost(sqrt_f: u128, tokens: u64) -> Result<FloorCost, OtcError> {
    if tokens == 0 {
        return Err(OtcError::Zero);
    }
    if sqrt_f == 0 {
        return Err(OtcError::NoFloor);
    }
    let f = flat_money_for_tokens(sqrt_f, tokens as u128, Round::Up).ok_or(OtcError::Overflow)?;
    Ok(FloorCost { f, c: 0, k: 0 })
}

pub fn max_discount_bps(cost: &FloorCost, sqrt_p: u128, sqrt_f: u128, tokens: u64) -> Result<u16, OtcError> {
    if tokens == 0 {
        return Err(OtcError::Zero);
    }
    if sqrt_f == 0 {
        return Err(OtcError::NoFloor);
    }
    let t = tokens as u128;
    let total = cost.total()?;
    let p_dn = flat_money_for_tokens(sqrt_p, t, Round::Down).ok_or(OtcError::Overflow)?;
    let p_up = flat_money_for_tokens(sqrt_p, t, Round::Up).ok_or(OtcError::Overflow)?;
    let f_dn = flat_money_for_tokens(sqrt_f, t, Round::Down).ok_or(OtcError::Overflow)?;
    if total > p_dn {
        return Err(OtcError::BelowFloorCost);
    }
    let den = p_up.saturating_sub(f_dn);
    if den == 0 {
        return Ok(0);
    }
    let d = mul_div(p_dn - total, BPS, den, Round::Down).ok_or(OtcError::Overflow)?;
    Ok(d.min(BPS) as u16)
}

pub fn split_payment(cost: &FloorCost, pay: u128) -> Result<PaySplit, OtcError> {
    let total = cost.total()?;
    let rest = pay.checked_sub(total).ok_or(OtcError::BelowFloorCost)?;
    let (platform, seller) = deal_fee(rest, DEAL_ESCROW_FEE_BPS).map_err(|_| OtcError::Overflow)?;
    Ok(PaySplit { f: cost.f, c: cost.c, k: cost.k, platform, seller })
}

pub const OTC_TEAM_MAX_LOCK_SECS: u64 = 604_800;
pub const OTC_TEAM_LEVEL_TOP: u32 = 30;
pub const OTC_ALLOWANCE_START_BPS: u64 = 100;
pub const OTC_ALLOWANCE_STEP_BPS: u64 = 10;
const PPM: u128 = 1_000_000;

pub fn min_lock_secs(level: u32) -> u64 {
    let left = (OTC_TEAM_LEVEL_TOP - level.min(OTC_TEAM_LEVEL_TOP)) as u64;
    (OTC_TEAM_MAX_LOCK_SECS * left).div_ceil(OTC_TEAM_LEVEL_TOP as u64)
}

pub fn team_lock_secs(desk_lock_secs: u64, level: u32) -> u64 {
    desk_lock_secs.max(team_min_lock_secs(level))
}

pub fn ath_steps(sqrt_accelerate: u128, sqrt_ath: u128) -> u32 {
    if sqrt_accelerate == 0 {
        return 0;
    }
    let (Ok(asc), Ok(ath)) = (scaled_up(sqrt_accelerate, BPS), price_x64(sqrt_ath, PPM, Round::Down)) else {
        return 0;
    };
    let (mut thr, mut n) = (asc, 0u32);
    loop {
        let Some(next) = mul_div(thr, 5, 4, Round::Up) else { return n };
        if next > ath || next == thr {
            return n;
        }
        thr = next;
        n += 1;
    }
}

pub fn team_allowance(total: u64, steps: u32) -> u64 {
    let bps = OTC_ALLOWANCE_START_BPS.saturating_add(OTC_ALLOWANCE_STEP_BPS.saturating_mul(steps as u64)).min(BPS as u64);
    (total as u128 * bps as u128 / BPS) as u64
}

pub fn allowance_cut_ppm(members: &[(u16, u16)]) -> u32 {
    let mut sum: u128 = 0;
    for &(share, sold) in members {
        sum += (share.min(10_000) as u128) * (sold.min(10_000) as u128);
    }
    (sum.div_ceil(100).min(PPM)) as u32
}

pub fn allowance_left(allowance: u64, cut_ppm: u32, drawn: u64) -> u64 {
    let cut = (cut_ppm as u128).min(PPM);
    let kept = (allowance as u128 * (PPM - cut) / PPM) as u64;
    kept.saturating_sub(drawn)
}

#[allow(clippy::too_many_arguments)]
pub fn team_fill_check(
    paused: bool,
    level: u32,
    lock_secs: u64,
    price_x64: u128,
    sqrt_f: u128,
    tokens: u64,
    allowance: u64,
    cut_ppm: u32,
    drawn: u64,
) -> Result<u64, OtcError> {
    if paused {
        return Err(OtcError::Paused);
    }
    if tokens == 0 {
        return Err(OtcError::Zero);
    }
    if lock_secs < team_min_lock_secs(level) {
        return Err(OtcError::LockShort);
    }
    let floor = lot_floor_cost(sqrt_f, tokens)?.f;
    let pay = mul_shr(tokens as u128, price_x64, 64, Round::Down).ok_or(OtcError::Overflow)?;
    if pay < floor {
        return Err(OtcError::BelowFloorCost);
    }
    if tokens > allowance_left(allowance, cut_ppm, drawn) {
        return Err(OtcError::AllowanceShort);
    }
    Ok(drawn + tokens)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct LockLine {
    pub end_secs: u64,
    pub end_bps: u16,
}

pub const LOCK_LINE_START_SECS: u64 = 86_400;
pub const LOCK_SCALE: LockLine = LockLine { end_secs: 31_536_000, end_bps: 7_500 };
pub const OTC_DEV_SOLD_LOCK_SECS: u64 = 259_200;

pub const LOCK_LINE_MAX_BPS: u16 = 7_500;

pub fn lock_line_ok(l: &LockLine) -> bool {
    l.end_secs > LOCK_LINE_START_SECS && l.end_secs <= OTC_MAX_LOCK_SECS && l.end_bps <= LOCK_LINE_MAX_BPS
}

pub fn line_discount_bps(l: &LockLine, secs: u64) -> u16 {
    if secs <= LOCK_LINE_START_SECS {
        return 0;
    }
    if secs >= l.end_secs {
        return l.end_bps;
    }
    let span = (l.end_secs - LOCK_LINE_START_SECS) as u128;
    ((l.end_bps as u128 * (secs - LOCK_LINE_START_SECS) as u128) / span) as u16
}

pub fn lock_discount_bps(team_min_secs: u64, added_secs: u64) -> Result<u16, OtcError> {
    match team_min_secs.checked_add(added_secs) {
        Some(w) if w <= OTC_MAX_LOCK_SECS => Ok(line_discount_bps(&LOCK_SCALE, added_secs)),
        _ => Err(OtcError::Lock),
    }
}

pub fn sold_by_dev(is_deployer: bool, lock_secs: u64) -> bool {
    is_deployer && lock_secs < OTC_DEV_SOLD_LOCK_SECS
}

pub const OTC_TEAM_MIN_LOCK_FLOOR_SECS: u64 = 86_400;

pub fn team_min_lock_secs(level: u32) -> u64 {
    let l = level.min(OTC_TEAM_LEVEL_TOP) as u64;
    OTC_TEAM_MAX_LOCK_SECS - (OTC_TEAM_MAX_LOCK_SECS - OTC_TEAM_MIN_LOCK_FLOOR_SECS) * l / OTC_TEAM_LEVEL_TOP as u64
}

pub fn default_team_lock_secs(level: u32) -> u64 {
    team_min_lock_secs(level).max(OTC_DEV_SOLD_LOCK_SECS)
}
