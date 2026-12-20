// SPDX-License-Identifier: Apache-2.0
use super::split::share_split;
use super::sqrt::{liquidity_for_tokens, money_between, tokens_between, Sqrt, SQRT_TAIL_END};
use super::wide::{mul_div, Round};

pub const TS_TEAM_MAX_BPS: u16 = 500;
pub const TS_HOLDERS_MIN_BPS: u16 = 2_000;
pub const TS_PPM: u32 = 1_000_000;

const BPS: u128 = 10_000;

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TsError {
    Zero = 0,
    Overflow = 1,
    Terms = 2,
    Locked = 3,
    Range = 4,
    OutsideTail = 5,
    BelowPrice = 6,
    BelowFloorCost = 7,
    Rate = 8,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Terms {
    pub team_bps: u16,
    pub holders_bps: u16,
    pub f_bps: u16,
    pub ck_bps: u16,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Range {
    pub sqrt_lo: Sqrt,
    pub sqrt_hi: Sqrt,
    pub l: u128,
    pub placed: u64,
    pub sold: u64,
    pub sqrt_sold: Sqrt,
    pub terms: Terms,
}

impl Range {
    pub fn unsold(&self) -> u64 {
        self.placed - self.sold
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Sale {
    pub tokens: u64,
    pub money: u128,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Proceeds {
    pub f: u128,
    pub c: u128,
    pub k: u128,
    pub platform: u128,
    pub floor: u128,
    pub team: u128,
    pub holders: u128,
}

impl Proceeds {
    pub fn total(&self) -> Result<u128, TsError> {
        [self.c, self.k, self.platform, self.floor, self.team, self.holders]
            .iter()
            .try_fold(self.f, |a, x| a.checked_add(*x))
            .ok_or(TsError::Overflow)
    }
}

pub fn check_terms(t: &Terms) -> Result<(), TsError> {
    let sum = t.team_bps as u32 + t.holders_bps as u32 + t.f_bps as u32 + t.ck_bps as u32;
    if t.team_bps > TS_TEAM_MAX_BPS || t.holders_bps < TS_HOLDERS_MIN_BPS || sum != BPS as u32 {
        return Err(TsError::Terms);
    }
    Ok(())
}

pub fn place(
    sqrt_lo: Sqrt,
    sqrt_hi: Sqrt,
    tokens: u64,
    terms: Terms,
    sqrt_p: Sqrt,
    sqrt_t0: Sqrt,
    unlocked_free: u64,
) -> Result<Range, TsError> {
    if tokens == 0 {
        return Err(TsError::Zero);
    }
    check_terms(&terms)?;
    if tokens > unlocked_free {
        return Err(TsError::Locked);
    }
    if sqrt_lo >= sqrt_hi || sqrt_hi > SQRT_TAIL_END {
        return Err(TsError::Range);
    }
    if sqrt_lo < sqrt_t0 {
        return Err(TsError::OutsideTail);
    }
    if sqrt_lo <= sqrt_p {
        return Err(TsError::BelowPrice);
    }
    let l = liquidity_for_tokens(sqrt_lo, sqrt_hi, tokens as u128).ok_or(TsError::Overflow)?;
    if l == 0 {
        return Err(TsError::Zero);
    }
    Ok(Range { sqrt_lo, sqrt_hi, l, placed: tokens, sold: 0, sqrt_sold: sqrt_lo, terms })
}

pub fn fill(r: &Range, from: Sqrt, to: Sqrt) -> Result<(Sale, Range), TsError> {
    if from > to {
        return Err(TsError::Range);
    }
    let x = from.max(r.sqrt_sold);
    let y = to.min(r.sqrt_hi);
    if y <= x {
        return Ok((Sale::default(), *r));
    }
    let t = tokens_between(r.l, x, y, Round::Down).ok_or(TsError::Overflow)?;
    let tokens = t.min(r.unsold() as u128) as u64;
    let money = money_between(r.l, x, y, Round::Up).ok_or(TsError::Overflow)?;
    let mut after = *r;
    after.sold += tokens;
    after.sqrt_sold = y;
    Ok((Sale { tokens, money }, after))
}

pub fn pull(r: &Range) -> u64 {
    r.unsold()
}

fn ppm_up(x: u128, ppm: u32) -> Result<u128, TsError> {
    mul_div(x, ppm as u128, TS_PPM as u128, Round::Up).ok_or(TsError::Overflow)
}

fn bps_down(x: u128, bps: u16) -> Result<u128, TsError> {
    mul_div(x, bps as u128, BPS, Round::Down).ok_or(TsError::Overflow)
}

pub fn split(
    money: u128,
    floor_cost: u128,
    platform_ppm: u32,
    floor_ppm: u32,
    terms: &Terms,
    c_share_bps: u16,
) -> Result<Proceeds, TsError> {
    if platform_ppm as u64 + floor_ppm as u64 > TS_PPM as u64 {
        return Err(TsError::Rate);
    }
    let mut left = money.checked_sub(floor_cost).ok_or(TsError::BelowFloorCost)?;
    let platform = ppm_up(money, platform_ppm)?.min(left);
    left -= platform;
    let floor = ppm_up(money, floor_ppm)?.min(left);
    left -= floor;
    let team = bps_down(left, terms.team_bps)?;
    let f_more = bps_down(left, terms.f_bps)?;
    let ck = bps_down(left, terms.ck_bps)?;
    let (c, k) = share_split(ck, c_share_bps);
    let holders = left - team - f_more - ck;
    Ok(Proceeds { f: floor_cost + f_more, c, k, platform, floor, team, holders })
}

pub const TS_MAX: usize = 4;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Overlay {
    pub n: u8,
    pub platform_ppm: u32,
    pub floor_ppm: u32,
    pub ranges: [Range; TS_MAX],
    pub sold: [Sale; TS_MAX],
    pub proceeds: [Proceeds; TS_MAX],
}

const RANGE0: Range = Range { sqrt_lo: 0, sqrt_hi: 0, l: 0, placed: 0, sold: 0, sqrt_sold: 0, terms: Terms { team_bps: 0, holders_bps: 0, f_bps: 0, ck_bps: 0 } };
const PROCEEDS0: Proceeds = Proceeds { f: 0, c: 0, k: 0, platform: 0, floor: 0, team: 0, holders: 0 };

impl Overlay {
    pub const EMPTY: Overlay = Overlay {
        n: 0,
        platform_ppm: 0,
        floor_ppm: 0,
        ranges: [RANGE0; TS_MAX],
        sold: [Sale { tokens: 0, money: 0 }; TS_MAX],
        proceeds: [PROCEEDS0; TS_MAX],
    };

    pub fn slots(&self) -> &[Range] {
        &self.ranges[..(self.n as usize).min(TS_MAX)]
    }

    pub fn any_above(&self, p: Sqrt) -> bool {
        self.slots().iter().any(|r| is_live(r) && r.sqrt_hi > p)
    }

    pub fn next_edge_above(&self, p: Sqrt) -> Option<Sqrt> {
        self.slots()
            .iter()
            .filter(|r| is_live(r))
            .filter_map(|r| {
                let a = r.sqrt_lo.max(r.sqrt_sold);
                if a > p {
                    Some(a)
                } else if r.sqrt_hi > p {
                    Some(r.sqrt_hi)
                } else {
                    None
                }
            })
            .min()
    }

    pub fn live_at(&self, i: usize, p: Sqrt) -> bool {
        let r = &self.ranges[i];
        i < (self.n as usize).min(TS_MAX) && is_live(r) && r.sqrt_lo.max(r.sqrt_sold) <= p && p < r.sqrt_hi
    }

    pub fn start_buy(&mut self) {
        self.sold = [Sale { tokens: 0, money: 0 }; TS_MAX];
        self.proceeds = [PROCEEDS0; TS_MAX];
    }

    pub fn sold_tokens(&self) -> Result<u64, TsError> {
        self.sold.iter().try_fold(0u64, |a, s| a.checked_add(s.tokens)).ok_or(TsError::Overflow)
    }

    pub fn sold_money(&self) -> Result<u128, TsError> {
        self.sold.iter().try_fold(0u128, |a, s| a.checked_add(s.money)).ok_or(TsError::Overflow)
    }
}

pub fn is_live(r: &Range) -> bool {
    r.placed > 0 && r.sold < r.placed && r.sqrt_sold < r.sqrt_hi
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::u256::U256;
    use crate::v2::sqrt::{flat_money_for_tokens, ONE};
    use crate::v2::wide::{mul_w, shl_w, w3, W3};

    const T: Terms = Terms { team_bps: 500, holders_bps: 5_000, f_bps: 2_500, ck_bps: 2_000 };

    fn lot_cost(sqrt_f: Sqrt, t: u64) -> u128 {
        flat_money_for_tokens(sqrt_f, t as u128, Round::Up).unwrap()
    }

    struct Lcg(u64);
    impl Lcg {
        fn next(&mut self) -> u64 {
            self.0 = self.0.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            self.0 >> 11
        }
        fn upto(&mut self, n: u64) -> u64 {
            self.next() % n.max(1)
        }
    }

    fn sqrt_of(num: u128, den: u128) -> Sqrt {
        crate::v2::sqrt::sqrt_of_ratio(num, den).unwrap()
    }

    fn le3(a: W3, b: W3) -> bool {
        a.iter().rev().cmp(b.iter().rev()) != core::cmp::Ordering::Greater
    }

    fn exact_rounding(l: u128, x: Sqrt, y: Sqrt, s: Sale) {
        if y <= x {
            assert_eq!(s, Sale::default());
            return;
        }
        let curve = shl_w(w3(U256::mul_u128(l, y - x)), 72).unwrap();
        let xy = |t: u64| mul_w(U256::mul_u128(t as u128, x), y);
        assert!(le3(xy(s.tokens), curve), "tokens rounded for the buyer");
        assert!(!le3(xy(s.tokens + 1), curve), "tokens rounded twice");
        let lm = w3(U256::mul_u128(l, y - x));
        let m = |v: u128| shl_w(w3(U256::from_u128(v)), 72).unwrap();
        assert!(le3(lm, m(s.money)), "money rounded for the buyer");
        assert!(s.money == 0 || !le3(lm, m(s.money - 1)), "money rounded twice");
    }

    #[test]
    fn terms_bounds() {
        assert_eq!(check_terms(&T), Ok(()));
        let over = Terms { team_bps: 501, holders_bps: 4_999, ..T };
        assert_eq!(check_terms(&over), Err(TsError::Terms));
        let thin = Terms { team_bps: 0, holders_bps: 1_999, f_bps: 4_001, ck_bps: 4_000 };
        assert_eq!(check_terms(&thin), Err(TsError::Terms));
        let short = Terms { f_bps: 2_499, ..T };
        assert_eq!(check_terms(&short), Err(TsError::Terms));
        let all_holders = Terms { team_bps: 0, holders_bps: 10_000, f_bps: 0, ck_bps: 0 };
        assert_eq!(check_terms(&all_holders), Ok(()));
    }

    #[test]
    fn place_refuses_in_order() {
        let (p, t0) = (ONE, ONE / 2);
        let (lo, hi) = (ONE * 2, ONE * 3);
        assert_eq!(place(lo, hi, 0, Terms::default(), p, t0, 0), Err(TsError::Zero));
        assert_eq!(place(lo, hi, 10, Terms::default(), p, t0, 0), Err(TsError::Terms));
        assert_eq!(place(lo, hi, 10, T, p, t0, 9), Err(TsError::Locked));
        assert_eq!(place(hi, lo, 10, T, p, t0, 10), Err(TsError::Range));
        assert_eq!(place(lo, SQRT_TAIL_END + 1, 10, T, p, t0, 10), Err(TsError::Range));
        assert_eq!(place(lo, hi, 10, T, p, lo + 1, 10), Err(TsError::OutsideTail));
        assert_eq!(place(lo, hi, 10, T, lo, t0, 10), Err(TsError::BelowPrice));
        assert_eq!(place(1, 2, 1, T, 0, 0, 10), Err(TsError::Zero));
        let r = place(lo, hi, 10, T, p, t0, 10).unwrap();
        assert_eq!((r.placed, r.sold, r.sqrt_sold, r.terms), (10, 0, lo, T));
    }

    #[test]
    fn fills_never_oversell_and_pull_returns_the_rest() {
        let mut g = Lcg(7);
        let mut ran = 0;
        for _ in 0..2_000 {
            let p = sqrt_of(1 + g.upto(1_000_000) as u128, 1_000_000_000);
            let lo = p + 1 + (g.upto(1 << 40) as u128) * (p >> 40).max(1);
            let hi = lo + 1 + (g.upto(1 << 40) as u128) * (lo >> 38).max(1);
            let tokens = 1 + g.upto(100_000_000_000_000);
            let Ok(mut r) = place(lo, hi, tokens, T, p, p, tokens) else { continue };
            ran += 1;
            let whole = fill(&r, p, hi).unwrap().0;
            assert!(whole.tokens <= tokens);
            let mut at = p;
            let mut sold = 0u64;
            let mut paid = 0u128;
            while at < hi && g.upto(5) != 0 {
                let to = (at + 1 + g.upto(1 << 60) as u128 * ((hi - lo) >> 60).max(1)).min(hi);
                let (s, after) = fill(&r, at, to).unwrap();
                exact_rounding(r.l, at.max(r.sqrt_sold), to.min(hi), s);
                assert!(after.sqrt_sold >= r.sqrt_sold);
                sold += s.tokens;
                paid += s.money;
                r = after;
                at = to;
                let back = r.sqrt_sold.saturating_sub(1 + g.upto(1 << 50) as u128).max(p);
                assert_eq!(fill(&r, back, r.sqrt_sold).unwrap().0, Sale::default());
            }
            assert_eq!(r.sold, sold);
            assert!(sold <= tokens);
            if r.sqrt_sold == hi {
                assert!(sold <= whole.tokens && paid >= whole.money);
            }
            assert_eq!(pull(&r) + r.sold, tokens);
        }
        assert!(ran > 1_000, "only {ran} cases ran");
    }

    #[test]
    fn a_sale_covers_the_floors_cost() {
        let mut g = Lcg(11);
        let mut ran = 0;
        for _ in 0..5_000 {
            let p = sqrt_of(1 + g.upto(1_000_000_000) as u128, 1_000_000_000);
            let lo = p + 1 + g.upto(1 << 50) as u128 * (p >> 50).max(1);
            let hi = lo + 1 + g.upto(1 << 50) as u128 * (lo >> 46).max(1);
            let tokens = 1 + g.upto(1_000_000_000_000_000);
            let Ok(r) = place(lo, hi, tokens, T, p, p, tokens) else { continue };
            ran += 1;
            let x = lo + g.upto(1 << 50) as u128 * ((hi - lo) >> 50);
            let y = x + g.upto(1 << 50) as u128 * ((hi - x) >> 50).max(1);
            let r2 = Range { sqrt_sold: x.min(hi), ..r };
            let (s, _) = fill(&r2, x.min(hi), y.min(hi)).unwrap();
            let sqrt_f = x.min(hi) - g.upto(1 << 40) as u128 * (x.min(hi) >> 42);
            assert!(s.money >= lot_cost(sqrt_f, s.tokens), "sale under the floor's cost");
            assert!(s.tokens == 0 || s.money > 0);
        }
        assert!(ran > 1_000, "only {ran} cases ran");
    }

    #[test]
    fn the_split_is_exact() {
        let mut g = Lcg(3);
        for _ in 0..20_000 {
            let team = g.upto(501) as u16;
            let holders = 2_000 + g.upto(8_001 - team as u64) as u16;
            let f = g.upto(10_001 - (team + holders) as u64) as u16;
            let t = Terms { team_bps: team, holders_bps: holders, f_bps: f, ck_bps: 10_000 - team - holders - f };
            assert_eq!(check_terms(&t), Ok(()));
            let money = g.upto(1 << 50) as u128 * (1 + g.upto(1 << 20) as u128);
            let cost = money - money * g.upto(1_001) as u128 / 1_000;
            let pp = g.upto(40_000) as u32;
            let fp = g.upto(40_000) as u32;
            let s = split(money, cost, pp, fp, &t, 5_000).unwrap();
            assert_eq!(s.total().unwrap(), money);
            assert!(s.f >= cost);
            let wanted = mul_div(money, pp as u128, 1_000_000, Round::Up).unwrap();
            if money - cost >= 2 * wanted + 2 {
                assert_eq!(s.platform, wanted);
            }
            let rest = money - cost - s.platform - s.floor;
            assert!(s.team * 10_000 <= rest * TS_TEAM_MAX_BPS as u128);
            assert!(s.holders * 10_000 >= rest * holders as u128);
            assert!(s.c + s.k == bps_down(rest, t.ck_bps).unwrap());
        }
    }

    #[test]
    fn split_refuses() {
        assert_eq!(split(100, 101, 0, 0, &T, 5_000), Err(TsError::BelowFloorCost));
        assert_eq!(split(100, 0, 600_000, 400_001, &T, 5_000), Err(TsError::Rate));
        let all = split(100, 100, 14_950, 14_950, &T, 5_000).unwrap();
        assert_eq!((all.f, all.total().unwrap()), (100, 100));
    }

    #[test]
    fn the_floor_holds_through_a_fill() {
        let mut g = Lcg(5);
        let mut ran = 0;
        for _ in 0..5_000 {
            let s = 1_000_000 + g.upto(1_000_000_000_000_000) as u128;
            let sqrt_f = sqrt_of(1 + g.upto(1_000_000) as u128, 1_000_000_000);
            let big_f = flat_money_for_tokens(sqrt_f, s, Round::Up).unwrap() + g.upto(1_000_000) as u128;
            let p = sqrt_f + g.upto(1 << 40) as u128 * (sqrt_f >> 40);
            let lo = p + 1 + g.upto(1 << 40) as u128 * (p >> 42).max(1);
            let hi = lo + 1 + g.upto(1 << 40) as u128 * (lo >> 40).max(1);
            let tokens = 1 + g.upto(10_000_000_000_000);
            let Ok(r) = place(lo, hi, tokens, T, p, p, tokens) else { continue };
            ran += 1;
            let (sale, _) = fill(&r, p, hi).unwrap();
            if sale.tokens == 0 {
                continue;
            }
            let pr = split(sale.money, lot_cost(sqrt_f, sale.tokens), 26_720, 26_720, &T, 5_000).unwrap();
            let f2 = big_f + pr.f;
            assert!(f2 >= flat_money_for_tokens(sqrt_f, s + sale.tokens as u128, Round::Up).unwrap());
            assert!(f2 >= big_f);
        }
        assert!(ran > 1_000, "only {ran} cases ran");
    }
}
