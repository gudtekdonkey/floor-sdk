// SPDX-License-Identifier: Apache-2.0
use super::book::{Book, Range, KIND_BONDING, KIND_SALE_BAND, KIND_TAIL};
use super::sqrt::{liquidity_for_tokens, money_between};
use super::wide::{mul_div, Round};

pub const RECYCLE_OFF: u8 = 0;
pub const RECYCLE_NEXT: u8 = 1;
pub const RECYCLE_STACKS: u8 = 2;
pub const RECYCLE_NEXT_STACK: u8 = 3;
pub const RECYCLE_ALL: u8 = 4;
pub const RECYCLE_MAX: u8 = RECYCLE_ALL;
pub const RECYCLE_TAIL_PIECES_MAX: usize = 8;

pub fn tail_pieces(b: &Book) -> usize {
    b.ranges[..b.n_ranges as usize].iter().rev().take_while(|r| r.kind == KIND_TAIL).count()
}

fn mode_runs(mode: u8) -> bool {
    if cfg!(target_os = "solana") {
        mode == RECYCLE_STACKS
    } else {
        mode != RECYCLE_OFF && mode <= RECYCLE_MAX
    }
}
pub const RECYCLE_MIN_ASK: u64 = 1_000_000;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Recycled {
    pub tokens: u64,
    pub kept: u64,
    pub ranges: u8,
}

pub fn f_own_tokens(b: &Book) -> u64 {
    b.floor_tokens - b.ck_floor_tokens
}

fn eligible(b: &Book, i: usize, mode: u8) -> bool {
    let r = &b.ranges[i];
    let kind_ok = match mode {
        RECYCLE_STACKS | RECYCLE_NEXT_STACK => r.kind == KIND_SALE_BAND,
        RECYCLE_NEXT | RECYCLE_ALL => r.kind != KIND_BONDING && r.kind != KIND_TAIL,
        _ => false,
    };
    kind_ok && r.ask_left >= RECYCLE_MIN_ASK && r.ask_left == r.tokens && r.sqrt_a >= b.sqrt_l_max
}

fn tail_untouched(b: &Book, i: usize) -> bool {
    let r = &b.ranges[i];
    r.kind == KIND_TAIL && r.ask_left >= RECYCLE_MIN_ASK && r.ask_left == r.tokens && r.sqrt_a >= b.sqrt_l_max
}

fn to_tail(b: &mut Book, own: u64) -> Recycled {
    let n = b.n_ranges as usize;
    if let Some(i) = (0..n).find(|&i| tail_untouched(b, i)) {
        if let Some((t, a)) = deepen(&b.ranges[i], b.sqrt_l_max, own) {
            b.ranges[i].tokens = t;
            b.ranges[i].ask_left = a;
            b.floor_tokens -= own;
            return Recycled { tokens: own, kept: 0, ranges: 1 };
        }
    } else if n > 0 && split_tail(b, n - 1, own) {
        b.floor_tokens -= own;
        return Recycled { tokens: own, kept: 0, ranges: 1 };
    }
    Recycled { kept: own, ..Recycled::default() }
}

pub fn split_tail(b: &mut Book, i: usize, d: u64) -> bool {
    let n = b.n_ranges as usize;
    let r = b.ranges[i];
    let lm = b.sqrt_l_max;
    if i + 1 != n || n >= super::book::RANGES_MAX || tail_pieces(b) >= RECYCLE_TAIL_PIECES_MAX || r.kind != KIND_TAIL || r.back != 0 || r.place != 0 {
        return false;
    }
    if !(r.sqrt_a < lm && lm < r.sqrt_b) || r.ask_left < RECYCLE_MIN_ASK || d < RECYCLE_MIN_ASK {
        return false;
    }
    let Some(l) = r.liquidity() else { return false };
    let Some(lo) = super::sqrt::tokens_between(l, r.sqrt_a, lm, Round::Down).and_then(|t| u64::try_from(t).ok()) else { return false };
    let Some(up) = r.ask_left.checked_add(d) else { return false };
    let Some(l_up) = liquidity_for_tokens(lm, r.sqrt_b, up as u128) else { return false };
    if lo == 0 || money_between(l_up, lm, r.sqrt_b, Round::Up).is_none() {
        return false;
    }
    if liquidity_for_tokens(r.sqrt_a, lm, lo as u128).is_none_or(|x| x > l) {
        return false;
    }
    b.ranges[i] = Range { sqrt_b: lm, tokens: lo, ask_left: 0, ..r };
    b.ranges[n] = Range { sqrt_a: lm, tokens: up, ask_left: up, ..r };
    b.n_ranges += 1;
    true
}

pub fn deepen(r: &Range, l_max: super::sqrt::Sqrt, d: u64) -> Option<(u64, u64)> {
    if d == 0 {
        return Some((r.tokens, r.ask_left));
    }
    if r.ask_left == 0 {
        return None;
    }
    let ask = r.ask_left.checked_add(d)?;
    if r.is_flat() {
        return Some((r.tokens.checked_add(d)?, ask));
    }
    let grow = mul_div(r.tokens as u128, d as u128, r.ask_left as u128, Round::Up)?;
    let tokens = u64::try_from((r.tokens as u128).checked_add(grow)?).ok()?;
    let l = liquidity_for_tokens(r.sqrt_a, r.sqrt_b, tokens as u128)?;
    money_between(l, r.sqrt_a.max(l_max).min(r.sqrt_b), r.sqrt_b, Round::Up)?;
    Some((tokens, ask))
}

#[inline(never)]
pub fn recycle(b: &mut Book, mode: u8) -> Recycled {
    if !mode_runs(mode) || !b.accumulating {
        return Recycled::default();
    }
    let own = f_own_tokens(b);
    if own == 0 {
        return Recycled::default();
    }
    let n = b.n_ranges as usize;
    let mut out = Recycled::default();
    match mode {
        RECYCLE_NEXT | RECYCLE_NEXT_STACK => {
            for i in 0..n {
                if !eligible(b, i, mode) {
                    continue;
                }
                if let Some((t, a)) = deepen(&b.ranges[i], b.sqrt_l_max, own) {
                    b.ranges[i].tokens = t;
                    b.ranges[i].ask_left = a;
                    out.tokens = own;
                    out.ranges = 1;
                    break;
                }
            }
        }
        _ => {
            let total: u128 = (0..n).filter(|&i| eligible(b, i, mode)).map(|i| b.ranges[i].ask_left as u128).sum();
            if total == 0 {
                if mode == RECYCLE_STACKS {
                    return to_tail(b, own);
                }
                return Recycled { kept: own, ..Recycled::default() };
            }
            let share = |b: &Book, i: usize| mul_div(own as u128, b.ranges[i].ask_left as u128, total, Round::Down).unwrap_or(0) as u64;
            let floored: u64 = (0..n).filter(|&i| eligible(b, i, mode)).map(|i| share(b, i)).sum();
            let mut rest = own - floored;
            let mut placed: u64 = 0;
            for i in 0..n {
                if !eligible(b, i, mode) {
                    continue;
                }
                let d = share(b, i) + core::mem::take(&mut rest);
                if d == 0 {
                    continue;
                }
                if let Some((t, a)) = deepen(&b.ranges[i], b.sqrt_l_max, d) {
                    b.ranges[i].tokens = t;
                    b.ranges[i].ask_left = a;
                    placed += d;
                    out.ranges += 1;
                }
            }
            out.tokens = placed;
        }
    }
    b.floor_tokens -= out.tokens;
    out.kept = own - out.tokens;
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::v2::book::{KIND_CLIMB, KIND_UNUSED};
    use crate::v2::sqrt::{tokens_between, ONE, SQRT_TAIL_END};

    fn sq(p: f64) -> u128 {
        (p.sqrt() * ONE as f64) as u128
    }

    fn book() -> Book {
        let mut b = Book::empty(sq(1.0), [0; crate::v2::fees::FEE_LEGS]);
        b.push_range(sq(1.0), sq(1.0), 1_000, KIND_BONDING, 0).unwrap();
        b.push_range(sq(1.0), sq(1.5), 2_000_000, KIND_CLIMB, 0).unwrap();
        b.push_range(sq(1.5), sq(1.8), 1_200_000, KIND_CLIMB, 0).unwrap();
        b.push_range(sq(1.8), sq(2.0), 3_000_000, KIND_SALE_BAND, 0).unwrap();
        b.push_range(sq(2.0), sq(3.0), 5_000_000, KIND_SALE_BAND, 0).unwrap();
        b.push_range(sq(3.0), sq(3.0), 1_500_000, KIND_UNUSED, 0).unwrap();
        b.push_range(sq(3.0), SQRT_TAIL_END, 9_000_000, KIND_TAIL, 0).unwrap();
        b.ranges[0].ask_left = 0;
        b.accumulating = true;
        b.sqrt_f = sq(0.5);
        b.sqrt_p = sq(0.5);
        b.sqrt_l_max = sq(1.2);
        let r = b.ranges[1];
        let l = r.liquidity().unwrap();
        b.ranges[1].ask_left = tokens_between(l, sq(1.2), r.sqrt_b, Round::Down).unwrap() as u64;
        b.floor_tokens = 700_000;
        b.ck_floor_tokens = 100_000;
        b.floor = 1_000_000;
        b
    }

    fn held(b: &Book) -> u128 {
        b.floor_tokens as u128 + b.ranges[..b.n_ranges as usize].iter().map(|r| r.ask_left as u128).sum::<u128>()
    }

    #[test]
    fn off_and_before_accumulation_move_nothing() {
        let b0 = book();
        let mut b = b0;
        assert_eq!(recycle(&mut b, RECYCLE_OFF), Recycled::default(), "OFF reads nothing");
        assert_eq!(b, b0);
        let mut b = b0;
        b.accumulating = false;
        let g = b;
        assert_eq!(recycle(&mut b, RECYCLE_STACKS).tokens, 0);
        assert_eq!(b, g);
        let mut b = b0;
        assert_eq!(recycle(&mut b, RECYCLE_MAX + 1).tokens, 0);
        assert_eq!(b, b0);
    }

    #[test]
    fn every_mode_conserves_tokens_and_leaves_c_k_parked_tokens() {
        for mode in 1..=RECYCLE_MAX {
            let b0 = book();
            let mut b = b0;
            let r = recycle(&mut b, mode);
            assert_eq!(r.tokens + r.kept, 600_000, "mode {mode}");
            assert_eq!(r.kept, 0, "mode {mode}: every target fits");
            assert_eq!(held(&b), held(&b0), "mode {mode}: tokens conserved");
            assert_eq!(b.floor_tokens, b.ck_floor_tokens, "mode {mode}: only C + K's parked tokens stay at f");
            assert_eq!(b.bought_back() + b.for_sale(), b0.bought_back() + b0.for_sale(), "circulating unchanged");
            assert_eq!(b.ranges[0], b0.ranges[0]);
            assert_eq!(b.ranges[1], b0.ranges[1]);
            assert_eq!(b.ranges[6], b0.ranges[6]);
            b.check().unwrap();
            for i in 2..6 {
                let (r, r0) = (b.ranges[i], b0.ranges[i]);
                assert_eq!((r.sqrt_a, r.sqrt_b, r.kind), (r0.sqrt_a, r0.sqrt_b, r0.kind));
                assert!(r.tokens >= r0.tokens && r.ask_left >= r0.ask_left);
                if !r.is_flat() && r.ask_left > r0.ask_left {
                    let lo = r.sqrt_a.max(b.sqrt_l_max);
                    let curve = tokens_between(r.liquidity().unwrap(), lo, r.sqrt_b, Round::Down).unwrap();
                    assert!(curve + 1 >= r.ask_left as u128, "mode {mode} range {i}: curve {curve} < ask {}", r.ask_left);
                }
            }
            let gained: Vec<u64> = (0..7).map(|i| b.ranges[i].ask_left - b0.ranges[i].ask_left).collect();
            match mode {
                RECYCLE_NEXT => assert_eq!(gained, vec![0, 0, 600_000, 0, 0, 0, 0]),
                RECYCLE_NEXT_STACK => assert_eq!(gained, vec![0, 0, 0, 600_000, 0, 0, 0]),
                RECYCLE_STACKS => {
                    assert_eq!(gained[2] + gained[5], 0);
                    assert_eq!(gained[3] + gained[4], 600_000);
                    assert!(gained[3].abs_diff(225_000) <= 1 && gained[4].abs_diff(375_000) <= 1, "{gained:?}");
                }
                _ => assert!(gained[2..6].iter().all(|g| *g > 0) && gained[2..6].iter().sum::<u64>() == 600_000),
            }
        }
    }

    #[test]
    fn a_range_that_cannot_deepen_keeps_its_share_at_f() {
        let mut b = book();
        b.ranges[2].tokens = u64::MAX - 10;
        b.ranges[2].ask_left = u64::MAX - 10;
        let before = b;
        let r = recycle(&mut b, RECYCLE_NEXT);
        assert_eq!((r.tokens, r.kept, r.ranges), (600_000, 0, 1), "the next range up takes it");
        assert_eq!(b.ranges[2], before.ranges[2]);
        assert_eq!(b.ranges[3].ask_left, before.ranges[3].ask_left + 600_000);
        let mut b = book();
        b.ranges[2].ask_left = RECYCLE_MIN_ASK - 1;
        b.ranges[2].tokens = RECYCLE_MIN_ASK - 1;
        let before = b;
        recycle(&mut b, RECYCLE_NEXT);
        assert_eq!(b.ranges[2], before.ranges[2]);
        assert_eq!(b.ranges[3].ask_left, before.ranges[3].ask_left + 600_000);
        let mut b = book();
        b.sqrt_l_max = sq(2.5);
        b.sqrt_p = sq(2.5);
        for mode in 1..=RECYCLE_MAX {
            let mut c = b;
            let r = recycle(&mut c, mode);
            assert_eq!((r.tokens, r.kept), if mode == RECYCLE_NEXT_STACK { (0, 600_000) } else { (600_000, 0) }, "mode {mode}");
            assert_eq!(c.ranges[4], b.ranges[4], "mode {mode}");
            let to = if mode == RECYCLE_STACKS { 6 } else { 5 };
            assert_eq!(c.ranges[to].ask_left - b.ranges[to].ask_left, r.tokens, "mode {mode}");
            assert_eq!(c.ranges[to].tokens - b.ranges[to].tokens, r.tokens, "mode {mode}");
            assert_eq!(held(&c), held(&b), "mode {mode}");
        }
        let mut b = book();
        b.sqrt_l_max = sq(3.5);
        b.sqrt_p = sq(3.5);
        for mode in [RECYCLE_NEXT_STACK, RECYCLE_NEXT, RECYCLE_ALL] {
            let mut c = b;
            let r = recycle(&mut c, mode);
            assert_eq!((r.tokens, r.kept), (0, 600_000), "mode {mode}");
            assert_eq!(c, b);
        }
    }

    #[test]
    fn a_flat_issuance_entered_is_never_a_target() {
        let mut b = book();
        b.sqrt_l_max = sq(3.0);
        b.sqrt_p = sq(3.0);
        for mode in 1..=RECYCLE_MAX {
            let mut c = b;
            let r = recycle(&mut c, mode);
            let none = mode == RECYCLE_NEXT_STACK;
            assert_eq!((r.tokens, r.kept), if none { (0, 600_000) } else { (600_000, 0) }, "untouched, mode {mode}");
            if mode == RECYCLE_STACKS {
                assert_eq!(c.ranges[6].ask_left - b.ranges[6].ask_left, 600_000);
            } else if !none {
                assert_eq!((c.ranges[5].tokens, c.ranges[5].ask_left), (2_100_000, 2_100_000), "mode {mode}");
            }
        }
        b.ranges[5].ask_left = 1_000_000;
        let mut c = b;
        assert_eq!(recycle(&mut c, RECYCLE_STACKS), Recycled { tokens: 600_000, kept: 0, ranges: 1 });
        for mode in [RECYCLE_NEXT, RECYCLE_NEXT_STACK, RECYCLE_ALL] {
            let mut c = b;
            let r = recycle(&mut c, mode);
            assert_eq!((r.tokens, r.kept, r.ranges), (0, 600_000, 0), "entered, mode {mode}");
            assert_eq!(c, b, "entered, mode {mode}");
        }
    }

    #[test]
    fn the_switch_falls_back_to_an_untouched_tail_only() {
        let mut b = book();
        b.sqrt_l_max = sq(3.0);
        b.sqrt_p = sq(3.0);
        b.ranges[5].ask_left = 0;
        let b0 = b;
        let r = recycle(&mut b, RECYCLE_STACKS);
        assert_eq!(r, Recycled { tokens: 600_000, kept: 0, ranges: 1 });
        assert_eq!((b.ranges[6].tokens, b.ranges[6].ask_left), (9_600_000, 9_600_000));
        assert_eq!((b.ranges[6].sqrt_a, b.ranges[6].sqrt_b, b.ranges[6].kind), (b0.ranges[6].sqrt_a, b0.ranges[6].sqrt_b, KIND_TAIL));
        assert_eq!(held(&b), held(&b0));
        assert_eq!(b.floor_tokens, b.ck_floor_tokens);
        b.check().unwrap();
        let mut c = book();
        recycle(&mut c, RECYCLE_STACKS);
        assert_eq!(c.ranges[6], book().ranges[6]);
        let mut c = b0;
        c.ranges[6].ask_left -= 1;
        let c0 = c;
        assert_eq!(recycle(&mut c, RECYCLE_STACKS), Recycled { tokens: 0, kept: 600_000, ranges: 0 });
        assert_eq!(c, c0);
        let mut c = b0;
        c.ranges[6].ask_left = RECYCLE_MIN_ASK - 1;
        c.ranges[6].tokens = RECYCLE_MIN_ASK - 1;
        let c0 = c;
        assert_eq!(recycle(&mut c, RECYCLE_STACKS).kept, 600_000);
        assert_eq!(c, c0);
        let mut c = b0;
        c.ranges[6].tokens = u64::MAX - 10;
        c.ranges[6].ask_left = u64::MAX - 10;
        let c0 = c;
        assert_eq!(recycle(&mut c, RECYCLE_STACKS).kept, 600_000);
        assert_eq!(c, c0);
    }

    #[test]
    fn the_switch_cuts_the_tail_at_l_max_never_deeper_under_the_price() {
        let mut b = book();
        b.sqrt_l_max = sq(3.5);
        b.sqrt_p = sq(3.2);
        let r = b.ranges[6];
        let l = r.liquidity().unwrap();
        b.ranges[6].ask_left = tokens_between(l, sq(3.5), r.sqrt_b, Round::Down).unwrap() as u64;
        b.floor_tokens += 2_000_000 - f_own_tokens(&b);
        let b0 = b;
        let rc = recycle(&mut b, RECYCLE_STACKS);
        assert_eq!(rc, Recycled { tokens: 2_000_000, kept: 0, ranges: 1 });
        assert_eq!(b.n_ranges, 8);
        let (lo, up) = (b.ranges[6], b.ranges[7]);
        assert_eq!((lo.sqrt_a, lo.sqrt_b, lo.ask_left, lo.kind), (r.sqrt_a, sq(3.5), 0, KIND_TAIL));
        assert_eq!((up.sqrt_a, up.sqrt_b, up.kind), (sq(3.5), r.sqrt_b, KIND_TAIL));
        assert_eq!((up.tokens, up.ask_left), (b0.ranges[6].ask_left + 2_000_000, b0.ranges[6].ask_left + 2_000_000));
        let l_lo = lo.liquidity().unwrap();
        assert!(l_lo <= l && l - l_lo < l / 1_000_000, "L under the price {l_lo} vs {l}");
        assert!(up.liquidity().unwrap() > l, "deeper above l_max");
        assert_eq!(held(&b), held(&b0));
        assert_eq!(b.sqrt_t0(), b0.sqrt_t0(), "T0 stays");
        b.check().unwrap();
        let b1 = b;
        b.floor_tokens += 50_000;
        let rc = recycle(&mut b, RECYCLE_STACKS);
        assert_eq!((rc.tokens, b.n_ranges), (50_000, 8));
        assert_eq!(b.ranges[7].ask_left, b1.ranges[7].ask_left + 50_000);
        assert_eq!(b.ranges[6], b1.ranges[6]);
        let mut c = b0;
        let full = 6 + RECYCLE_TAIL_PIECES_MAX;
        c.n_ranges = full as u8;
        c.ranges[full - 1] = c.ranges[6];
        for i in 6..full - 1 {
            c.ranges[i] = c.ranges[6];
        }
        let c0 = c;
        assert_eq!(recycle(&mut c, RECYCLE_STACKS).kept, 2_000_000);
        assert_eq!(c, c0);
        assert_eq!(tail_pieces(&c0), RECYCLE_TAIL_PIECES_MAX);
        let mut c = c0;
        c.n_ranges -= 1;
        assert_eq!(recycle(&mut c, RECYCLE_STACKS).tokens, 2_000_000);
        assert_eq!(c.n_ranges as usize, full);
        let mut c = b0;
        c.n_ranges = crate::v2::book::RANGES_MAX as u8;
        for i in 7..crate::v2::book::RANGES_MAX {
            c.ranges[i] = c.ranges[6];
            c.ranges[i].kind = KIND_CLIMB;
        }
        c.ranges[crate::v2::book::RANGES_MAX - 1] = c.ranges[6];
        let c0 = c;
        assert_eq!(recycle(&mut c, RECYCLE_STACKS).kept, 2_000_000);
        assert_eq!(c, c0);
        let mut c = b0;
        c.floor_tokens -= 2_000_000 - (RECYCLE_MIN_ASK - 1);
        let c0 = c;
        assert_eq!(recycle(&mut c, RECYCLE_STACKS), Recycled { tokens: 0, kept: RECYCLE_MIN_ASK - 1, ranges: 0 });
        assert_eq!(c, c0);
        c.floor_tokens += 1;
        assert_eq!(recycle(&mut c, RECYCLE_STACKS).tokens, RECYCLE_MIN_ASK);
        assert_eq!(c.n_ranges, 8);
    }
}
