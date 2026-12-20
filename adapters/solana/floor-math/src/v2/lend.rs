// SPDX-License-Identifier: Apache-2.0
use super::wide::{div_u256, div_w_wide, mul_div, mul_w, shl_w, shr_w, w_u256, Round, W3};
use crate::u256::U256;
pub use super::team_split::{TeamSplit, TeamSplitShares};
use super::team_split::{self, TeamSplitError};
use super::book::Book;
use super::split::share_split;

pub const LEND_YEAR_SECS: u64 = 31_557_600;
pub const LEND_MIN_TERM_SECS: u64 = 86_400;
pub const LEND_MAX_TERM_SECS: u64 = 157_788_000;
pub const LEND_MAX_RATE_BPS: u32 = 100_000;
pub const LEND_MAX_LTV_BPS: u32 = 10_000;
pub const LEND_STACK_MIN_LTV_BPS: u32 = 11_000;
pub const LEND_STACK_MAX_LTV_BPS: u32 = 50_000;
pub const LEND_COVERED_LTV_BPS: u32 = 10_000 - LEND_SELL_FEE_BPS as u32;
pub const LEND_FEE_PRINCIPAL_BPS: u32 = 100;
pub const LEND_FEE_INTEREST_BPS: u32 = 1_000;

const _: () = assert!(LEND_FEE_PRINCIPAL_BPS <= 10_000 && LEND_FEE_INTEREST_BPS <= 10_000);

pub const LEND_MODE_LTV: u8 = 0;
pub const LEND_MODE_PRICE: u8 = 1;
pub const LEND_KIND_WALLET: u8 = 1;
pub const LEND_KIND_STACK: u8 = 2;
pub const LOAN_KIND_WALLET: u8 = 0;
pub const LOAN_KIND_REQUEST: u8 = 1;
pub const LOAN_KIND_STACK: u8 = 2;
pub const LEND_SELL_FEE_BPS: u16 = 200;

const _: () = assert!(LEND_SELL_FEE_BPS as u32 * 100 == super::preset::FEE_SUM_MAX_PPM);

pub const LEND_PLVR_BPS: u32 = 500;
pub const LEND_ASC_LTV_BPS: u32 = 7_700;

const _: () = assert!(LEND_PLVR_BPS <= 10_000 && LEND_ASC_LTV_BPS <= LEND_MAX_LTV_BPS);

const RATE_DEN: u128 = 10_000 * LEND_YEAR_SECS as u128;

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LendError {
    Zero = 0,
    Overflow = 1,
    Rate = 2,
    Term = 3,
    MinTake = 4,
    Expiry = 5,
    Expired = 6,
    TakeSmall = 7,
    TakeBig = 8,
    NotBacked = 9,
    NoFloor = 10,
    NotDue = 11,
    Due = 12,
    Ltv = 13,
    Kind = 14,
    Above = 15,
    StackLtv = 16,
    StackCover = 17,
    Mode = 18,
    Fee = 19,
    Plvr = 20,
}

impl LendError {
    pub const ALL: [LendError; 21] = [
        LendError::Zero,
        LendError::Overflow,
        LendError::Rate,
        LendError::Term,
        LendError::MinTake,
        LendError::Expiry,
        LendError::Expired,
        LendError::TakeSmall,
        LendError::TakeBig,
        LendError::NotBacked,
        LendError::NoFloor,
        LendError::NotDue,
        LendError::Due,
        LendError::Ltv,
        LendError::Kind,
        LendError::Above,
        LendError::StackLtv,
        LendError::StackCover,
        LendError::Mode,
        LendError::Fee,
        LendError::Plvr,
    ];

    pub const fn code(self) -> u8 {
        self as u8 + 1
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Loan {
    pub owed: u128,
    pub interest: u128,
    pub due_at: i64,
    pub cover: u128,
    pub fee: u128,
}

pub fn interest(principal: u128, rate_bps: u32, term_secs: u64) -> Result<u128, LendError> {
    let m = rate_bps as u128 * term_secs as u128;
    mul_div(principal, m, RATE_DEN, Round::Up).ok_or(LendError::Overflow)
}

pub fn owed(principal: u128, rate_bps: u32, term_secs: u64) -> Result<u128, LendError> {
    principal.checked_add(interest(principal, rate_bps, term_secs)?).ok_or(LendError::Overflow)
}

fn tokens_sq(tokens: u64, sqrt_f: u128) -> W3 {
    mul_w(U256::sqr_u128(sqrt_f), tokens as u128)
}

pub fn floor_value(tokens: u64, sqrt_f: u128) -> Result<u128, LendError> {
    w_u256(shr_w(tokens_sq(tokens, sqrt_f), 144, Round::Down))
        .and_then(U256::to_u128)
        .ok_or(LendError::Overflow)
}

fn ltv_w(tokens: u64, sqrt_f: u128, ltv_bps: u32) -> U256 {
    let n = mul_w(U256::sqr_u128(sqrt_f), tokens as u128 * ltv_bps as u128);
    let s = w_u256(shr_w(n, 144, Round::Down)).expect("≤ 352 − 144 bits");
    div_u256(s, 10_000, Round::Down).expect("divisor nonzero, quotient ≤ 256 bits")
}

pub fn ltv_value(tokens: u64, sqrt_f: u128, ltv_bps: u32) -> Result<u128, LendError> {
    ltv_w(tokens, sqrt_f, ltv_bps).to_u128().ok_or(LendError::Overflow)
}

pub fn backed_value(tokens: u64, sqrt_f: u128) -> Result<u128, LendError> {
    ltv_value(tokens, sqrt_f, LEND_COVERED_LTV_BPS)
}

fn le_w(a: W3, b: W3) -> bool {
    (a[2], a[1], a[0]) <= (b[2], b[1], b[0])
}

fn price_le(sqrt_price: u128, sqrt_f: u128, bps: u32) -> bool {
    le_w(mul_w(U256::sqr_u128(sqrt_price), 10_000), mul_w(U256::sqr_u128(sqrt_f), bps as u128))
}

fn price_in_ceiling(sqrt_price: u128, sqrt_f: u128) -> bool {
    price_le(sqrt_price, sqrt_f, LEND_STACK_MAX_LTV_BPS)
}

fn price_ge(sqrt_price: u128, sqrt_f: u128, bps: u32) -> bool {
    le_w(mul_w(U256::sqr_u128(sqrt_f), bps as u128), mul_w(U256::sqr_u128(sqrt_price), 10_000))
}

fn pool_cap_w(tokens: u64, sqrt_f: u128, mode: u8, ltv_bps: u32, sqrt_price: u128) -> Result<U256, LendError> {
    if mode > LEND_MODE_PRICE {
        return Err(LendError::Mode);
    }
    if sqrt_f == 0 {
        return Err(LendError::NoFloor);
    }
    if mode == LEND_MODE_LTV {
        if ltv_bps == 0 || ltv_bps > LEND_STACK_MAX_LTV_BPS {
            return Err(LendError::Ltv);
        }
        return Ok(ltv_w(tokens, sqrt_f, ltv_bps));
    }
    if sqrt_price == 0 || !price_in_ceiling(sqrt_price, sqrt_f) {
        return Err(LendError::Ltv);
    }
    Ok(ltv_w(tokens, sqrt_price, 10_000))
}

pub fn pool_cap(tokens: u64, sqrt_f: u128, mode: u8, ltv_bps: u32, sqrt_price: u128) -> Result<u128, LendError> {
    pool_cap_w(tokens, sqrt_f, mode, ltv_bps, sqrt_price)?.to_u128().ok_or(LendError::Overflow)
}

fn check_ltv(ltv_bps: u32) -> Result<(), LendError> {
    if ltv_bps == 0 || ltv_bps > LEND_STACK_MAX_LTV_BPS {
        return Err(LendError::Ltv);
    }
    Ok(())
}

pub fn min_collateral(owed: u128, sqrt_f: u128, ltv_bps: u32) -> Result<u64, LendError> {
    check_ltv(ltv_bps)?;
    if sqrt_f == 0 {
        return Err(LendError::NoFloor);
    }
    let n = shl_w(mul_w(U256::from_u128(owed), 10_000), 144).ok_or(LendError::Overflow)?;
    let q = div_w_wide(n, U256::sqr_u128(sqrt_f), Round::Up).ok_or(LendError::Overflow)?;
    let t = div_u256(q, ltv_bps as u128, Round::Up).ok_or(LendError::Overflow)?;
    if t.hi != 0 || t.lo > u64::MAX as u128 {
        return Err(LendError::Overflow);
    }
    let mut t = t.lo as u64;
    while t > 0 && U256::from_u128(owed) <= ltv_w(t - 1, sqrt_f, ltv_bps) {
        t -= 1;
    }
    Ok(t)
}

pub fn max_principal(tokens: u64, sqrt_f: u128, ltv_bps: u32, rate_bps: u32, term_secs: u64) -> Result<u128, LendError> {
    check_ltv(ltv_bps)?;
    if sqrt_f == 0 {
        return Err(LendError::NoFloor);
    }
    let b = ltv_value(tokens, sqrt_f, ltv_bps)?;
    let m = rate_bps as u128 * term_secs as u128;
    let mut p = mul_div(b, RATE_DEN, RATE_DEN + m, Round::Down).ok_or(LendError::Overflow)?;
    while p > 0 && owed(p, rate_bps, term_secs).map_or(true, |o| o > b) {
        p -= 1;
    }
    Ok(p)
}

pub fn expired(expires_at: i64, now: i64) -> bool {
    expires_at != 0 && now >= expires_at
}

fn check_rate(rate_bps: u32) -> Result<(), LendError> {
    if rate_bps > LEND_MAX_RATE_BPS {
        return Err(LendError::Rate);
    }
    Ok(())
}

fn check_term(term_secs: u64) -> Result<(), LendError> {
    if !(LEND_MIN_TERM_SECS..=LEND_MAX_TERM_SECS).contains(&term_secs) {
        return Err(LendError::Term);
    }
    Ok(())
}

fn check_expiry(expires_at: i64, now: i64) -> Result<(), LendError> {
    if expires_at != 0 && expires_at <= now {
        return Err(LendError::Expiry);
    }
    Ok(())
}

fn due_at(now: i64, term_secs: u64) -> Result<i64, LendError> {
    i64::try_from(term_secs).ok().and_then(|t| now.checked_add(t)).ok_or(LendError::Overflow)
}

#[allow(clippy::too_many_arguments)]
pub fn check_pool(
    mode: u8,
    ltv_bps: u32,
    sqrt_price: u128,
    rate_bps: u32,
    term_secs: u64,
    min_principal: u128,
    max_principal: u128,
    kinds: u8,
    expires_at: i64,
    now: i64,
) -> Result<(), LendError> {
    pool_core(mode, ltv_bps, sqrt_price, rate_bps, term_secs, min_principal, max_principal, kinds, expires_at, now, LEND_MAX_LTV_BPS)
}

#[allow(clippy::too_many_arguments)]
fn pool_core(
    mode: u8,
    ltv_bps: u32,
    sqrt_price: u128,
    rate_bps: u32,
    term_secs: u64,
    min_principal: u128,
    max_principal: u128,
    kinds: u8,
    expires_at: i64,
    now: i64,
    wallet_max: u32,
) -> Result<(), LendError> {
    if mode > LEND_MODE_PRICE {
        return Err(LendError::Mode);
    }
    let ltv_ok = if mode == LEND_MODE_LTV {
        ltv_bps != 0 && ltv_bps <= LEND_STACK_MAX_LTV_BPS && sqrt_price == 0
    } else {
        sqrt_price != 0 && ltv_bps == 0
    };
    if !ltv_ok {
        return Err(LendError::Ltv);
    }
    check_rate(rate_bps)?;
    check_term(term_secs)?;
    if min_principal == 0 || (max_principal != 0 && min_principal > max_principal) {
        return Err(LendError::MinTake);
    }
    if kinds == 0 || kinds & !(LEND_KIND_WALLET | LEND_KIND_STACK) != 0 {
        return Err(LendError::Kind);
    }
    if kinds & LEND_KIND_WALLET != 0 && mode == LEND_MODE_LTV && ltv_bps > wallet_max {
        return Err(LendError::Ltv);
    }
    if kinds & LEND_KIND_STACK != 0 && mode == LEND_MODE_LTV && ltv_bps < LEND_STACK_MIN_LTV_BPS {
        return Err(LendError::StackLtv);
    }
    check_expiry(expires_at, now)
}

fn kind_bit(kind: u8) -> u8 {
    match kind {
        LOAN_KIND_WALLET => LEND_KIND_WALLET,
        LOAN_KIND_STACK => LEND_KIND_STACK,
        _ => 0,
    }
}

#[allow(clippy::too_many_arguments)]
pub fn take_pool(
    balance: u128,
    min_principal: u128,
    max_principal: u128,
    principal: u128,
    tokens: u64,
    kinds: u8,
    kind: u8,
    mode: u8,
    ltv_bps: u32,
    sqrt_price: u128,
    rate_bps: u32,
    term_secs: u64,
    expires_at: i64,
    sqrt_f: u128,
    cover: u128,
    now: i64,
) -> Result<Loan, LendError> {
    let t = Take {
        balance,
        min_principal,
        max_principal,
        principal,
        tokens,
        kinds,
        kind,
        mode,
        ltv_bps,
        sqrt_price,
        rate_bps,
        term_secs,
        expires_at,
        sqrt_f,
        cover,
        now,
        max_ltv_bps: LEND_STACK_MAX_LTV_BPS,
        auto_cover: true,
        fees: LEND_FEES_DEFAULT,
    };
    take_core(&t, LEND_MAX_LTV_BPS).map(|l| l.loan)
}

fn take_core(t: &Take, wallet_max: u32) -> Result<Loan3, LendError> {
    if expired(t.expires_at, t.now) {
        return Err(LendError::Expired);
    }
    if t.principal == 0 || t.tokens == 0 {
        return Err(LendError::Zero);
    }
    let bit = kind_bit(t.kind);
    if bit == 0 || t.kinds & bit == 0 {
        return Err(LendError::Kind);
    }
    let (mode, ltv_bps, sqrt_price, sqrt_f) = (t.mode, t.ltv_bps, t.sqrt_price, t.sqrt_f);
    let stack = t.kind == LOAN_KIND_STACK;
    if stack {
        let below = match mode {
            LEND_MODE_LTV => ltv_bps < LEND_STACK_MIN_LTV_BPS,
            LEND_MODE_PRICE => !price_ge(sqrt_price, sqrt_f, LEND_STACK_MIN_LTV_BPS),
            _ => false,
        };
        if below {
            return Err(LendError::StackLtv);
        }
    } else {
        let above = match mode {
            LEND_MODE_LTV => ltv_bps > wallet_max,
            LEND_MODE_PRICE => sqrt_f != 0 && !price_le(sqrt_price, sqrt_f, wallet_max),
            _ => false,
        };
        if above {
            return Err(LendError::Ltv);
        }
    }
    if t.principal > t.balance {
        return Err(LendError::TakeBig);
    }
    if t.max_principal != 0 && t.principal > t.max_principal {
        return Err(LendError::Above);
    }
    if t.principal < t.min_principal.min(t.balance) {
        return Err(LendError::TakeSmall);
    }
    let cap = pool_cap_w(t.tokens, sqrt_f, mode, ltv_bps, sqrt_price)?.min(ltv_w(t.tokens, sqrt_f, t.max_ltv_bps));
    let interest = interest(t.principal, t.rate_bps, t.term_secs)?;
    let whole = t.principal.checked_add(interest).ok_or(LendError::Overflow)?;
    if U256::from_u128(whole) > cap {
        return Err(LendError::NotBacked);
    }
    let (cover, auto_cover) = if stack { (t.cover, t.auto_cover) } else { (0, true) };
    let parts = take_parts(auto_cover, t.principal, cover, t.fees.principal_bps)?;
    let owed = repay_owed(auto_cover, t.principal, cover, interest)?;
    let loan = Loan { owed, interest, due_at: due_at(t.now, t.term_secs)?, cover, fee: parts.fee };
    Ok(Loan3 { loan, sent: parts.sent, auto_cover, fees: t.fees })
}

fn fee_of(v: u128, bps: u32) -> u128 {
    mul_div(v, bps as u128, 10_000, Round::Down).expect("bps ≤ 10⁴: the fee fits")
}

pub fn principal_fee(principal: u128) -> u128 {
    fee_of(principal, LEND_FEE_PRINCIPAL_BPS)
}

pub fn interest_fee(interest: u128) -> u128 {
    fee_of(interest, LEND_FEE_INTEREST_BPS)
}

pub fn borrower_part(principal: u128) -> u128 {
    principal - principal_fee(principal)
}

pub fn collect_split(owed: u128, interest: u128) -> Result<(u128, u128), LendError> {
    if interest > owed {
        return Err(LendError::Overflow);
    }
    let fee = interest_fee(interest);
    Ok((owed - fee, fee))
}

pub fn stack_team_part(principal: u128, cover: u128) -> Result<u128, LendError> {
    principal
        .checked_sub(cover)
        .and_then(|r| r.checked_sub(principal_fee(principal)))
        .ok_or(LendError::StackCover)
}

pub fn stack_take_split(principal: u128, cover: u128, shares: &TeamSplitShares) -> Result<TeamSplit, LendError> {
    stack_split_of(principal - principal_fee(principal), cover, shares)
}

pub fn stack_split_of(net: u128, cover: u128, shares: &TeamSplitShares) -> Result<TeamSplit, LendError> {
    team_split::split(net, cover, 0, shares).map_err(split_err)
}

fn split_err(e: TeamSplitError) -> LendError {
    match e {
        TeamSplitError::BelowCover => LendError::StackCover,
        TeamSplitError::Shares | TeamSplitError::Fee => LendError::Overflow,
    }
}

pub fn check_borrow_request(
    tokens: u64,
    principal: u128,
    rate_bps: u32,
    term_secs: u64,
    expires_at: i64,
    sqrt_f: u128,
    now: i64,
) -> Result<(), LendError> {
    if tokens == 0 || principal == 0 {
        return Err(LendError::Zero);
    }
    check_rate(rate_bps)?;
    check_term(term_secs)?;
    check_expiry(expires_at, now)?;
    request_loan(tokens, principal, rate_bps, term_secs, sqrt_f, now, LEND_MAX_LTV_BPS).map(|_| ())
}

pub fn fund(
    tokens: u64,
    principal: u128,
    rate_bps: u32,
    term_secs: u64,
    expires_at: i64,
    sqrt_f: u128,
    now: i64,
) -> Result<Loan, LendError> {
    if expired(expires_at, now) {
        return Err(LendError::Expired);
    }
    request_loan(tokens, principal, rate_bps, term_secs, sqrt_f, now, LEND_MAX_LTV_BPS)
}

fn request_loan(tokens: u64, principal: u128, rate_bps: u32, term_secs: u64, sqrt_f: u128, now: i64, ceiling: u32) -> Result<Loan, LendError> {
    if sqrt_f == 0 {
        return Err(LendError::NoFloor);
    }
    let interest = interest(principal, rate_bps, term_secs)?;
    let owed = principal.checked_add(interest).ok_or(LendError::Overflow)?;
    if U256::from_u128(owed) > ltv_w(tokens, sqrt_f, ceiling) {
        return Err(LendError::NotBacked);
    }
    Ok(Loan { owed, interest, due_at: due_at(now, term_secs)?, cover: 0, fee: principal_fee(principal) })
}

pub fn repay_open(due_at: i64, now: i64) -> Result<(), LendError> {
    if now >= due_at {
        return Err(LendError::Due);
    }
    Ok(())
}

pub fn claim_due(due_at: i64, now: i64) -> Result<(), LendError> {
    if now < due_at {
        return Err(LendError::NotDue);
    }
    Ok(())
}

pub const LEND_BASE_LTV_BPS: u32 = 12_000;
pub const LEND_LEVEL_MIN: u32 = 20;
pub const LEND_LEVEL_TOP: u32 = 99;
pub const LEND_LTV_TABLE: [u32; 80] = [
    12_000, 12_218, 12_441, 12_668, 12_899, 13_134, 13_373, 13_617, 13_865, 14_118,
    14_375, 14_637, 14_904, 15_176, 15_453, 15_734, 16_021, 16_313, 16_611, 16_913,
    17_222, 17_536, 17_855, 18_181, 18_512, 18_850, 19_193, 19_543, 19_900, 20_262,
    20_632, 21_008, 21_391, 21_781, 22_178, 22_582, 22_994, 23_413, 23_840, 24_274,
    24_717, 25_167, 25_626, 26_093, 26_569, 27_053, 27_546, 28_048, 28_560, 29_080,
    29_610, 30_150, 30_700, 31_259, 31_829, 32_410, 33_000, 33_602, 34_214, 34_838,
    35_473, 36_120, 36_778, 37_449, 38_131, 38_827, 39_534, 40_255, 40_989, 41_736,
    42_497, 43_271, 44_060, 44_863, 45_681, 46_514, 47_362, 48_225, 49_104, 50_000,
];

const _: () = {
    assert!(LEND_LTV_TABLE[0] == LEND_BASE_LTV_BPS && LEND_LTV_TABLE[79] == LEND_STACK_MAX_LTV_BPS);
    let mut i = 1;
    while i < 80 {
        assert!(LEND_LTV_TABLE[i] >= LEND_LTV_TABLE[i - 1]);
        i += 1;
    }
};

pub const fn max_ltv_bps(level: Option<u32>) -> u32 {
    match level {
        None => LEND_BASE_LTV_BPS,
        Some(l) if l < LEND_LEVEL_MIN => LEND_BASE_LTV_BPS,
        Some(l) if l > LEND_LEVEL_TOP => LEND_LTV_TABLE[(LEND_LEVEL_TOP - LEND_LEVEL_MIN) as usize],
        Some(l) => LEND_LTV_TABLE[(l - LEND_LEVEL_MIN) as usize],
    }
}

pub const LEND_FEE_PRINCIPAL_MIN_BPS: u32 = 100;
pub const LEND_FEE_PRINCIPAL_MAX_BPS: u32 = 500;
pub const LEND_FEE_INTEREST_MIN_BPS: u32 = 100;
pub const LEND_FEE_INTEREST_MAX_BPS: u32 = 2_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct LendFees {
    pub principal_bps: u32,
    pub interest_bps: u32,
}

pub const LEND_FEES_DEFAULT: LendFees = LendFees { principal_bps: LEND_FEE_PRINCIPAL_BPS, interest_bps: LEND_FEE_INTEREST_BPS };

const _: () = assert!(LEND_FEE_PRINCIPAL_MIN_BPS <= LEND_FEE_PRINCIPAL_BPS && LEND_FEE_PRINCIPAL_BPS <= LEND_FEE_PRINCIPAL_MAX_BPS);
const _: () = assert!(LEND_FEE_INTEREST_MIN_BPS <= LEND_FEE_INTEREST_BPS && LEND_FEE_INTEREST_BPS <= LEND_FEE_INTEREST_MAX_BPS);

pub fn check_fees(fees: &LendFees) -> Result<(), LendError> {
    let p = (LEND_FEE_PRINCIPAL_MIN_BPS..=LEND_FEE_PRINCIPAL_MAX_BPS).contains(&fees.principal_bps);
    let i = (LEND_FEE_INTEREST_MIN_BPS..=LEND_FEE_INTEREST_MAX_BPS).contains(&fees.interest_bps);
    if p && i { Ok(()) } else { Err(LendError::Fee) }
}

fn fee_at(v: u128, bps: u32) -> Result<u128, LendError> {
    if bps > 10_000 {
        return Err(LendError::Fee);
    }
    Ok(fee_of(v, bps))
}

pub fn principal_fee_at(principal: u128, bps: u32) -> Result<u128, LendError> {
    fee_at(principal, bps)
}

pub fn interest_fee_at(interest: u128, bps: u32) -> Result<u128, LendError> {
    fee_at(interest, bps)
}

pub fn collect_split_at(owed: u128, interest: u128, bps: u32) -> Result<(u128, u128), LendError> {
    if interest > owed {
        return Err(LendError::Overflow);
    }
    let fee = interest_fee_at(interest, bps)?;
    Ok((owed - fee, fee))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TakeParts {
    pub sent: u128,
    pub fee: u128,
    pub cover_paid: u128,
    pub p: u128,
}

pub fn take_parts(auto_cover: bool, principal: u128, cover: u128, principal_bps: u32) -> Result<TakeParts, LendError> {
    let fee = principal_fee_at(principal, principal_bps)?;
    let p = principal.checked_sub(cover).and_then(|r| r.checked_sub(fee)).ok_or(LendError::StackCover)?;
    Ok(if auto_cover {
        TakeParts { sent: principal, fee, cover_paid: cover, p }
    } else {
        TakeParts { sent: principal - cover, fee, cover_paid: 0, p }
    })
}

pub fn take_split(auto_cover: bool, principal: u128, cover: u128, principal_bps: u32, shares: &TeamSplitShares) -> Result<TeamSplit, LendError> {
    let t = take_parts(auto_cover, principal, cover, principal_bps)?;
    stack_split_of(t.sent - t.fee, t.cover_paid, shares)
}

pub fn repay_owed(auto_cover: bool, principal: u128, cover: u128, interest: u128) -> Result<u128, LendError> {
    let base = if auto_cover { principal } else { principal.checked_sub(cover).ok_or(LendError::StackCover)? };
    base.checked_add(interest).ok_or(LendError::Overflow)
}

pub fn unlock_cover(tokens: u64, sqrt_f_now: u128) -> Result<u128, LendError> {
    if sqrt_f_now == 0 {
        return Err(LendError::NoFloor);
    }
    super::sqrt::flat_money_for_tokens(sqrt_f_now, tokens as u128, Round::Up).ok_or(LendError::Overflow)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Take {
    pub balance: u128,
    pub min_principal: u128,
    pub max_principal: u128,
    pub principal: u128,
    pub tokens: u64,
    pub kinds: u8,
    pub kind: u8,
    pub mode: u8,
    pub ltv_bps: u32,
    pub sqrt_price: u128,
    pub rate_bps: u32,
    pub term_secs: u64,
    pub expires_at: i64,
    pub sqrt_f: u128,
    pub cover: u128,
    pub now: i64,
    pub max_ltv_bps: u32,
    pub auto_cover: bool,
    pub fees: LendFees,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Loan3 {
    pub loan: Loan,
    pub sent: u128,
    pub auto_cover: bool,
    pub fees: LendFees,
}

fn check_max_ltv(max_ltv_bps: u32) -> Result<(), LendError> {
    if !(LEND_BASE_LTV_BPS..=LEND_STACK_MAX_LTV_BPS).contains(&max_ltv_bps) {
        return Err(LendError::Ltv);
    }
    Ok(())
}

pub fn take_pool_v3(t: &Take) -> Result<Loan3, LendError> {
    check_max_ltv(t.max_ltv_bps)?;
    check_fees(&t.fees)?;
    take_core(t, t.max_ltv_bps)
}

#[allow(clippy::too_many_arguments)]
pub fn check_pool_v3(
    mode: u8,
    ltv_bps: u32,
    sqrt_price: u128,
    rate_bps: u32,
    term_secs: u64,
    min_principal: u128,
    max_principal: u128,
    kinds: u8,
    expires_at: i64,
    now: i64,
    max_ltv_bps: u32,
) -> Result<(), LendError> {
    check_max_ltv(max_ltv_bps)?;
    pool_core(mode, ltv_bps, sqrt_price, rate_bps, term_secs, min_principal, max_principal, kinds, expires_at, now, max_ltv_bps)
}

pub fn check_borrow_request_v3(
    tokens: u64,
    principal: u128,
    rate_bps: u32,
    term_secs: u64,
    expires_at: i64,
    sqrt_f: u128,
    now: i64,
) -> Result<(), LendError> {
    if tokens == 0 || principal == 0 {
        return Err(LendError::Zero);
    }
    check_rate(rate_bps)?;
    check_term(term_secs)?;
    check_expiry(expires_at, now)?;
    request_loan(tokens, principal, rate_bps, term_secs, sqrt_f, now, LEND_STACK_MAX_LTV_BPS).map(|_| ())
}

#[allow(clippy::too_many_arguments)]
pub fn fund_v3(
    tokens: u64,
    principal: u128,
    rate_bps: u32,
    term_secs: u64,
    expires_at: i64,
    sqrt_f: u128,
    now: i64,
    max_ltv_bps: u32,
    fees: LendFees,
) -> Result<Loan3, LendError> {
    check_max_ltv(max_ltv_bps)?;
    check_fees(&fees)?;
    if expired(expires_at, now) {
        return Err(LendError::Expired);
    }
    let mut loan = request_loan(tokens, principal, rate_bps, term_secs, sqrt_f, now, max_ltv_bps)?;
    loan.fee = principal_fee_at(principal, fees.principal_bps)?;
    Ok(Loan3 { loan, sent: principal, auto_cover: true, fees })
}

fn share_of(ck_money: u128, bps: u32) -> u128 {
    mul_div(ck_money, bps as u128, 10_000, Round::Down).expect("bps ≤ 10⁴: the share fits")
}

pub fn plvr_cap(ck_money: u128) -> u128 {
    share_of(ck_money, LEND_PLVR_BPS)
}

pub fn plvr_room(open_principal: u128, ck_money: u128) -> u128 {
    plvr_cap(ck_money).saturating_sub(open_principal)
}

pub fn check_plvr(open_principal: u128, principal: u128, ck_money: u128) -> Result<u128, LendError> {
    if principal == 0 {
        return Err(LendError::Zero);
    }
    match open_principal.checked_add(principal) {
        Some(n) if n <= plvr_cap(ck_money) => Ok(n),
        _ => Err(LendError::Plvr),
    }
}

pub fn plvr_close(open_principal: u128, principal: u128) -> u128 {
    open_principal.saturating_sub(principal)
}

#[cfg(not(target_os = "solana"))]
pub fn asc_sell_value(b: &Book, row: &super::split::SplitRow, sup: super::supply::Supply, tokens: u64) -> Result<u128, crate::MathError> {
    Ok(super::trade::quote_sell(b, row, sup, tokens)?.out)
}

pub fn asc_value(sell_value: u128, tokens: u64, sqrt_b: u128) -> u128 {
    match backed_value(tokens, sqrt_b) {
        Ok(b) => b.min(sell_value),
        Err(_) => sell_value,
    }
}

pub fn asc_value_cap(sell_value: u128) -> u128 {
    share_of(sell_value, LEND_ASC_LTV_BPS)
}

pub fn check_asc_value(owed: u128, sell_value: u128, kind: u8, accelerated: bool) -> Result<(), LendError> {
    if !accelerated || kind == LOAN_KIND_STACK {
        return Ok(());
    }
    if owed > asc_value_cap(sell_value) {
        return Err(LendError::NotBacked);
    }
    Ok(())
}

pub fn plvr_ck_money(b: &Book) -> u128 {
    b.ck_money()
}

pub fn lend_sqrt(b: &Book, circ: u64) -> u128 {
    super::release::backed_sqrt(b, circ)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CoverTo {
    pub f: u128,
    pub c: u128,
    pub k: u128,
}

pub fn cover_to(cover: u128, accelerated: bool, c_share_bps: u16) -> CoverTo {
    if !accelerated {
        return CoverTo { f: cover, c: 0, k: 0 };
    }
    let (c, k) = share_split(cover, c_share_bps);
    CoverTo { f: 0, c, k }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sell_fee_is_spec_oks_cap() {
        assert_eq!(LEND_SELL_FEE_BPS as u32 * 100, crate::v2::preset::FEE_SUM_MAX_PPM);
    }

    #[test]
    fn error_order_is_pinned() {
        for (i, e) in LendError::ALL.iter().enumerate() {
            assert_eq!(*e as u8 as usize, i);
            assert_eq!(e.code() as usize, i + 1);
        }
    }

    #[test]
    fn backed_is_one_rounding() {
        let sf: u128 = 1u128 << 72;
        assert_eq!(floor_value(10_000, sf), Ok(10_000));
        assert_eq!(backed_value(10_000, sf), Ok(9_800));
        assert_eq!(backed_value(1, sf), Ok(0));
        assert_eq!(backed_value(51, sf), Ok(49));
    }
}
