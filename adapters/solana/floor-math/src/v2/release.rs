// SPDX-License-Identifier: Apache-2.0
use super::book::{Book, KIND_BONDING, KIND_TAIL};
use super::create::N0;
use super::relay::{kpot_upgrade, relay_pots_at_accelerate};
use super::split::{share_split, SplitRow};
use super::sqrt::{liquidity_for_tokens, sqrt_of_ratio, tokens_between, Sqrt, SQRT_TAIL_END};
use super::wide::{isqrt, Round};
use crate::u256::U256;
use crate::MathError;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Released {
    pub burned: u64,
    pub sqrt_cut: Sqrt,
    pub sqrt_t0_before: Sqrt,
    pub to_tail: u64,
    pub trimmed: u64,
    pub to_team: u64,
}

impl Released {
    pub fn lot_tokens(&self) -> Option<u64> {
        self.burned.checked_add(self.to_team)
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Accelerated {
    pub f_money: u128,
    pub to_c: u128,
    pub to_k: u128,
    pub to_team: u64,
    pub ck_to_team: u64,
}

#[inline(never)]
pub fn accelerate_move(b: &mut Book, row: &SplitRow, circ: u64) -> Result<Accelerated, MathError> {
    if !b.accumulating || b.sqrt_f == 0 {
        return Err(MathError::NothingToDo);
    }
    kpot_upgrade(b, row, circ)?;
    let nb = b.n_bands as usize;
    let mut f_money = b.floor - b.ck_at_f;
    for i in 0..nb {
        let fi = b.band_f[i].min(b.band_money[i]);
        b.band_money[i] -= fi;
        b.band_f[i] = 0;
        b.band_f_claim[i] = 0;
        f_money = f_money.checked_add(fi).ok_or(MathError::Overflow)?;
    }
    let (to_c, to_k) = share_split(f_money, row.c_share_bps);
    b.ck_at_f = b.ck_at_f.checked_add(f_money).ok_or(MathError::Overflow)?;
    b.k_at_f = b.k_at_f.checked_add(to_k).ok_or(MathError::Overflow)?;
    b.floor = b.ck_at_f;
    let to_team = b.floor_tokens;
    let ck_to_team = b.ck_floor_tokens;
    b.floor_tokens = 0;
    b.ck_floor_tokens = 0;
    b.k_floor_tokens = 0;
    b.sqrt_f = 0;
    relay_pots_at_accelerate(b, row, circ)?;
    Ok(Accelerated { f_money, to_c, to_k, to_team, ck_to_team })
}

pub fn sold_out_sqrt_cut(b: &Book) -> Sqrt {
    super::stack_lot::ath(b.sqrt_p, b.sqrt_l_max)
}

pub fn backed_sqrt(b: &Book, circ: u64) -> Sqrt {
    if !b.accelerated() {
        return b.sqrt_f;
    }
    let laid: u128 = b.band_money[..b.n_bands as usize].iter().sum();
    sqrt_of_ratio(laid, circ as u128).unwrap_or(0)
}

pub fn asc_add_pots(b: &mut Book, row: &SplitRow, money: u128) -> Result<(u128, u128), MathError> {
    if !b.accelerated() {
        return Err(MathError::NothingToDo);
    }
    let (to_c, to_k) = share_split(money, row.c_share_bps);
    let ck = b.ck_at_f.checked_add(money).ok_or(MathError::Overflow)?;
    let k = b.k_at_f.checked_add(to_k).ok_or(MathError::Overflow)?;
    let f = b.floor.checked_add(money).ok_or(MathError::Overflow)?;
    (b.ck_at_f, b.k_at_f, b.floor) = (ck, k, f);
    Ok((to_c, to_k))
}

pub const SOLD_OUT_DUST: u64 = 1_000;

pub fn stack_sold_out(b: &Book) -> Result<bool, MathError> {
    if !b.accumulating || b.sqrt_f == 0 || b.sqrt_p < b.sqrt_t0() {
        return Ok(false);
    }
    let (_, total) = stack_sold(b)?;
    let n = (b.n_ranges as usize).min(b.ranges.len());
    let dusty = b.ranges[..n].iter().all(|r| r.kind == KIND_BONDING || r.kind == KIND_TAIL || r.ask_left <= SOLD_OUT_DUST);
    Ok(total > 0 && dusty)
}

pub const RELEASE_MIN_SOLD_OF_SUPPLY_BPS: u32 = 100;

pub const RELEASE_MIN_SOLD_OF_STACK_BPS: u32 = 0;

#[inline]
pub fn release_open(sold: u128, total: u128) -> bool {
    sold * 10_000 >= RELEASE_MIN_SOLD_OF_SUPPLY_BPS as u128 * N0 as u128
        && sold * 10_000 >= RELEASE_MIN_SOLD_OF_STACK_BPS as u128 * total
}

pub const PUMP_K_CENTS_TOKENS: u128 = 30 * 150 * 100 * 1_073_000_000;

pub const TAIL_PUMP_MULT_BPS: u32 = 60_000;

pub const TAIL_PUMP_MIN_BPS: u32 = 25_000;

pub const TAIL_TOPUP_MAX_BPS: u32 = 1_000;

pub fn tail_l_cap(quote_decimals: u8, quote_usd_cents_x64: u128, token_decimals: u8, mult_bps: u32) -> Result<u128, MathError> {
    let e = quote_decimals as u32 + token_decimals as u32;
    if quote_usd_cents_x64 == 0 || e > 38 {
        return Err(MathError::Overflow);
    }
    let m = mult_bps as u128;
    let a = PUMP_K_CENTS_TOKENS.checked_mul(m * m).ok_or(MathError::Overflow)?;
    let n = U256::mul_u128(a, 10u128.pow(e)).checked_shl64().ok_or(MathError::Overflow)?;
    let (n, _) = n.div_rem_u128(quote_usd_cents_x64);
    let (n, _) = n.div_rem_u128(100_000_000);
    Ok(isqrt(n))
}

pub fn stack_sold(b: &Book) -> Result<(u128, u128), MathError> {
    let n = (b.n_ranges as usize).min(b.ranges.len());
    let (mut sold, mut total) = (0u128, 0u128);
    for r in &b.ranges[..n] {
        if r.kind == KIND_BONDING || r.kind == KIND_TAIL {
            continue;
        }
        if r.ask_left > r.tokens {
            return Err(MathError::Overflow);
        }
        sold += (r.tokens - r.ask_left) as u128;
        total += r.tokens as u128;
    }
    Ok((sold, total))
}

pub fn l_ask(b: &Book, c: Sqrt) -> Result<u128, MathError> {
    let n = b.n_ranges as usize;
    let mut l = 0u128;
    for r in &b.ranges[..n.saturating_sub(1)] {
        if !r.is_flat() && r.sqrt_a <= c && c <= r.sqrt_b {
            l = l.max(r.liquidity().ok_or(MathError::Overflow)?);
        }
    }
    Ok(l)
}

#[inline(never)]
pub fn release_plan(b: &Book) -> Result<Released, MathError> {
    plan(b, None)
}

#[inline(never)]
pub fn release_plan_trim(b: &Book, l_cap: u128, l_min: u128) -> Result<Released, MathError> {
    plan(b, Some((l_cap, l_min)))
}

#[inline(never)]
fn plan(b: &Book, shape: Option<(u128, u128)>) -> Result<Released, MathError> {
    b.check()?;
    let n = b.n_ranges as usize;
    let t = &b.ranges[n - 1];
    let (t0, tail_tokens) = (b.sqrt_t0(), t.tokens);
    if t.kind != KIND_TAIL || t.is_flat() {
        return Err(MathError::SqrtRange);
    }
    if !b.accumulating || b.own_fees {
        return Err(MathError::NothingToRelease);
    }
    let c = b.sqrt_p.max(b.sqrt_l_max);
    if c > t0 {
        return Err(MathError::NothingToRelease);
    }
    let mut unsold: u64 = 0;
    for r in &b.ranges[..n - 1] {
        if r.ask_left > r.tokens {
            return Err(MathError::Overflow);
        }
        unsold = unsold.checked_add(r.ask_left).ok_or(MathError::Overflow)?;
    }
    if unsold == 0 {
        return Err(MathError::NothingToRelease);
    }
    let (sold, total) = stack_sold(b)?;
    if !release_open(sold, total) {
        return Err(MathError::ReleaseTooEarly);
    }
    let (l_cap, l_min) = match shape {
        None => (u128::MAX, 0),
        Some((cap, min)) => (
            match l_ask(b, c)? {
                0 => cap,
                at => cap.min(at),
            }
            .max(min),
            min,
        ),
    };
    let lt = liquidity_for_tokens(c, SQRT_TAIL_END, tail_tokens as u128).ok_or(MathError::Overflow)?;
    let to_tail = if lt < l_min {
        let need = tokens_between(l_min, c, SQRT_TAIL_END, Round::Up).ok_or(MathError::Overflow)?;
        let most = N0 as u128 * TAIL_TOPUP_MAX_BPS as u128 / 10_000;
        (need.saturating_sub(tail_tokens as u128)).min(unsold as u128).min(most) as u64
    } else {
        0
    };
    tail_tokens.checked_add(to_tail).ok_or(MathError::Overflow)?;
    let trimmed = if lt > l_cap {
        let keep = tokens_between(l_cap + 1, c, SQRT_TAIL_END, Round::Up).ok_or(MathError::Overflow)? - 1;
        let keep = if l_min == 0 { keep } else { keep.max(tokens_between(l_min, c, SQRT_TAIL_END, Round::Up).ok_or(MathError::Overflow)?) };
        tail_tokens - (keep.min(tail_tokens as u128) as u64).max(1).min(tail_tokens)
    } else {
        0
    };
    let burned = (unsold - to_tail).checked_add(trimmed).ok_or(MathError::Overflow)?;
    if burned == 0 && to_tail == 0 {
        return Err(MathError::ReleaseTooLate);
    }
    Ok(Released { burned, sqrt_cut: c, sqrt_t0_before: t0, to_tail, trimmed, to_team: 0 })
}

#[inline(never)]
pub fn release_stack(b: &mut Book) -> Result<Released, MathError> {
    apply(b, None)
}

#[inline(never)]
pub fn release_stack_trim(b: &mut Book, l_cap: u128, l_min: u128) -> Result<Released, MathError> {
    apply(b, Some((l_cap, l_min)))
}

#[inline(never)]
pub fn release_stack_kpot(b: &mut Book, row: &SplitRow, circ: u64, l_cap: u128, l_min: u128) -> Result<Released, MathError> {
    plan(b, Some((l_cap, l_min)))?;
    kpot_upgrade(b, row, circ)?;
    let mut out = apply(b, Some((l_cap, l_min)))?;
    out.to_team = accelerate_move(b, row, circ)?.to_team;
    Ok(out)
}

#[inline(never)]
pub fn tail_reserve(sqrt_lower: Sqrt, unsold: u64, l_min: u128) -> Result<u64, MathError> {
    if l_min == 0 {
        return Ok(0);
    }
    let need = tokens_between(l_min, sqrt_lower, SQRT_TAIL_END, Round::Up).ok_or(MathError::Overflow)?;
    Ok(need.saturating_sub(unsold as u128).min(u64::MAX as u128) as u64)
}

#[inline(never)]
pub fn tail_reserve_of(b: &Book, l_min: u128) -> Result<u64, MathError> {
    let n = b.n_ranges as usize;
    if n == 0 {
        return Err(MathError::SqrtRange);
    }
    let t = &b.ranges[n - 1];
    if t.kind != KIND_TAIL || t.is_flat() {
        return Err(MathError::SqrtRange);
    }
    tail_reserve(t.sqrt_a.max(b.sqrt_l_max), t.held(), l_min)
}

#[inline(never)]
pub fn burn_cap_of(r: &Released, tail_unsold: u64, l_min: u128) -> Result<u64, MathError> {
    let reserve = tail_reserve(r.sqrt_cut, tail_unsold, l_min)?;
    Ok(r.burned - reserve.min(r.burned))
}

#[inline(never)]
pub fn accelerate_burn_cap(b: &Book) -> Result<u64, MathError> {
    plan(b, None).map(|r| r.burned)
}

#[inline(never)]
pub fn accelerate_burn_cap_trim(b: &Book, l_cap: u128, l_min: u128) -> Result<u64, MathError> {
    let r = plan(b, Some((l_cap, l_min)))?;
    let t = b.ranges[b.n_ranges as usize - 1].tokens + r.to_tail - r.trimmed;
    burn_cap_of(&r, t, l_min)
}

#[inline]
pub fn accelerate_split(r: &Released, cap: u64, burn: u64) -> Option<(u64, u64)> {
    if burn > cap.min(r.burned) {
        return None;
    }
    Some((burn, r.burned - burn))
}

#[inline]
pub fn lot_burn_cap(lot_left: u64, otc_locked: u64, reserve: u64) -> u64 {
    lot_left.saturating_sub(otc_locked).saturating_sub(reserve)
}

#[inline(never)]
fn apply(b: &mut Book, shape: Option<(u128, u128)>) -> Result<Released, MathError> {
    let out = plan(b, shape)?;
    let (n, c) = (b.n_ranges as usize, out.sqrt_cut);
    for r in &mut b.ranges[..n - 1] {
        r.tokens -= r.ask_left;
        r.ask_left = 0;
        r.sqrt_a = r.sqrt_a.min(c);
        r.sqrt_b = r.sqrt_b.min(c);
    }
    let t = &mut b.ranges[n - 1];
    t.sqrt_a = c;
    t.tokens = t.tokens + out.to_tail - out.trimmed;
    t.ask_left = t.ask_left + out.to_tail - out.trimmed;
    b.sqrt_fee_a = 0;
    b.sqrt_fee_b = 0;
    b.check()?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::v2::sqrt::SQRT_TAIL_END;
    use crate::v2::book::{KIND_BONDING, KIND_CLIMB, KIND_UNUSED};
    use crate::v2::create::{create, Clock, CreateCtx, Launch};
    use crate::v2::preset::from_design;
    use crate::v2::relay::relay;
    use crate::v2::rows;
    use crate::v2::split::THETA_NONE;
    use crate::v2::sqrt::flat_money_for_tokens;
    use crate::v2::supply::{s_circ, Supply};
    use crate::v2::trade;
    use crate::v2::wide::Round;

    const USDC: CreateCtx = CreateCtx { quote_decimals: 6, quote_usd_cents_x64: 100 << 64, token_decimals: 6, clock: Clock { now: 1_700_000_000, slot: 1 } };

    fn launch(r: rows::Row) -> Launch {
        create(&from_design(&r).unwrap(), &USDC).unwrap()
    }

    fn climbed(r: rows::Row, k: usize) -> Launch {
        let mut l = launch(r);
        let g = l.raise + l.raise / 50;
        trade::buy(&mut l.book, &l.split, l.supply, g, 0).unwrap();
        assert!(l.book.accumulating);
        let mut g = l.raise / 4;
        for _ in 0..k {
            trade::buy(&mut l.book, &l.split, l.supply, g, 0).unwrap();
            g = g * 3 / 2;
        }
        l
    }

    fn accumulating(r: rows::Row) -> Launch {
        let mut l = launch(r);
        let g = crate::v2::fees::gross_for_net(l.raise, &crate::v2::fees::PREGRAD_PPM).unwrap();
        trade::buy(&mut l.book, &l.split, l.supply, g, 0).unwrap();
        assert!(l.book.accumulating);
        l
    }

    fn reach(l: &Launch, target: Sqrt) -> Launch {
        let mut l = *l;
        let (mut g, least) = ((l.raise / 64).max(1), (l.raise >> 30).max(1));
        for _ in 0..400 {
            if g < least || l.book.sqrt_p >= target {
                break;
            }
            let mut m = l;
            match trade::buy(&mut m.book, &m.split, m.supply, g, 0) {
                Ok(_) if m.book.sqrt_p <= target => {
                    l = m;
                    g = g.saturating_mul(2);
                }
                _ => g /= 2,
            }
        }
        l
    }

    fn grid(r: rows::Row) -> Vec<Launch> {
        let g = accumulating(r);
        let n = g.book.n_ranges as usize;
        let mut out = Vec::new();
        let mut l = g;
        for i in 1..n - 1 {
            let x = g.book.ranges[i];
            if x.is_flat() {
                continue;
            }
            for f in 0u128..8 {
                l = reach(&l, x.sqrt_a + (x.sqrt_b - x.sqrt_a) / 8 * f);
                out.push(l);
            }
        }
        out
    }

    fn open(r: rows::Row) -> Vec<Launch> {
        grid(r).into_iter().filter(|l| release_plan(&l.book).is_ok()).collect()
    }

    fn sold_total(b: &Book) -> (u128, u128) {
        let n = b.n_ranges as usize;
        let st = b.ranges[..n].iter().filter(|x| x.kind != KIND_BONDING && x.kind != KIND_TAIL);
        st.fold((0, 0), |(s, t), x| (s + (x.tokens - x.ask_left) as u128, t + x.tokens as u128))
    }

    fn holds(before: &Book, after: &Book, r: &Released, sup: Supply) {
        let n = before.n_ranges as usize;
        assert_eq!(after.n_ranges, before.n_ranges);
        after.check().unwrap();
        assert_eq!(r.sqrt_cut, before.sqrt_p.max(before.sqrt_l_max));
        assert_eq!(r.sqrt_t0_before, before.sqrt_t0());
        assert_eq!(after.sqrt_t0(), r.sqrt_cut);
        let unsold: u64 = before.ranges[..n - 1].iter().map(|x| x.ask_left).sum();
        assert_eq!(r.burned + r.to_tail, unsold);
        for i in 0..n {
            let (x, y) = (before.ranges[i], after.ranges[i]);
            assert_eq!(x.tokens - x.held(), y.tokens - y.held(), "range {i}: tokens − held moved");
            assert_eq!((x.kind, x.class, x.theta_bps, x.psi_bps, x.ms_cap_ppm, x.back, x.place), (y.kind, y.class, y.theta_bps, y.psi_bps, y.ms_cap_ppm, y.back, y.place));
            if i + 1 < n {
                assert_eq!(y.ask_left, 0);
                assert!(y.sqrt_b <= r.sqrt_cut);
                if x.sqrt_b <= r.sqrt_cut {
                    assert_eq!((x.sqrt_a, x.sqrt_b), (y.sqrt_a, y.sqrt_b), "range {i} under c moved");
                    if !x.is_flat() && x.ask_left == 0 {
                        assert_eq!(x.liquidity(), y.liquidity(), "range {i}: L moved without dust");
                    }
                } else if !y.is_flat() {
                    assert!(y.liquidity().unwrap() <= x.liquidity().unwrap(), "range {i}: L rose at the cut");
                }
            } else {
                assert_eq!((y.sqrt_a, y.sqrt_b, y.tokens, y.ask_left), (r.sqrt_cut, SQRT_TAIL_END, x.tokens + r.to_tail, x.ask_left + r.to_tail));
                tail_depth(before, after, r);
            }
        }
        assert_eq!((after.floor, after.floor_tokens, after.sqrt_f, after.sqrt_p, after.sqrt_l_max), (before.floor, before.floor_tokens, before.sqrt_f, before.sqrt_p, before.sqrt_l_max));
        assert_eq!((after.n_bands, after.n_c, after.band_edge, after.band_money, after.band_tokens), (before.n_bands, before.n_c, before.band_edge, before.band_money, before.band_tokens));
        assert_eq!((after.band_f, after.band_f_claim, after.ck_at_f, after.ck_floor_tokens), (before.band_f, before.band_f_claim, before.ck_at_f, before.ck_floor_tokens));
        assert_eq!((after.kpot, after.k_at_f, after.k_floor_tokens, after.k_kept), (before.kpot, before.k_at_f, before.k_floor_tokens, before.k_kept));
        assert_eq!((after.bid_money(), after.f_own(), after.f_claims(), after.ck_money()), (before.bid_money(), before.f_own(), before.f_claims(), before.ck_money()));
        assert_eq!(after.tokens_held() + r.burned as u128, before.tokens_held());
        let sup2 = Supply { live: sup.live - r.burned, dead: sup.dead };
        assert_eq!(s_circ(after, sup2), s_circ(before, sup));
        assert_eq!(after.fees_now(), after.fee_ppm);
        assert_eq!((after.fee_ppm, after.fee_start_ppm, after.accumulating, after.own_fees), (before.fee_ppm, before.fee_start_ppm, before.accumulating, before.own_fees));
        assert_eq!((after.sqrt_fee_a, after.sqrt_fee_b), (0, 0));
        for x in [before.sqrt_f, r.sqrt_cut, r.sqrt_t0_before, SQRT_TAIL_END / 2] {
            assert_eq!(after.fees_at(x), after.fee_ppm);
        }
    }

    fn tail_depth(before: &Book, after: &Book, r: &Released) {
        let n = before.n_ranges as usize;
        let (x, y, c) = (before.ranges[n - 1], after.ranges[n - 1], r.sqrt_cut);
        assert_eq!(r.to_tail, 0, "a top-up");
        assert!(r.burned > 0, "a 0-burn release");
        assert_eq!((y.tokens, y.ask_left), (x.tokens, x.ask_left), "the Tail's tokens moved");
        if c == r.sqrt_t0_before {
            assert_eq!(y.liquidity(), x.liquidity());
        } else {
            assert!(y.liquidity().unwrap() <= x.liquidity().unwrap(), "the re-based Tail's L rose");
        }
    }

    #[test]
    fn refusals_change_nothing() {
        let mut l = launch(rows::wagmi());
        trade::buy(&mut l.book, &l.split, l.supply, l.raise / 3, 0).unwrap();
        let b0 = l.book;
        assert_eq!(release_stack(&mut l.book), Err(MathError::NothingToRelease));
        assert_eq!(l.book, b0);
        let mut g = create(&from_design(&rows::floor_genesis()).unwrap(), &USDC).unwrap();
        g.book.own_fees = true;
        trade::buy(&mut g.book, &g.split, g.supply, g.raise * 2, 0).unwrap();
        assert!(g.book.accumulating);
        let b0 = g.book;
        assert_eq!(release_stack(&mut g.book), Err(MathError::NothingToRelease));
        assert_eq!(g.book, b0);
        let mut l = open(rows::moonshot())[0];
        release_stack(&mut l.book).unwrap();
        let b0 = l.book;
        assert_eq!(release_stack(&mut l.book), Err(MathError::NothingToRelease));
        assert_eq!(l.book, b0);
        let mut l = climbed(rows::moonshot(), 0);
        let t0 = l.book.sqrt_t0();
        let mut gross = l.raise;
        while l.book.sqrt_p <= t0 {
            trade::buy(&mut l.book, &l.split, l.supply, gross, 0).unwrap();
            gross *= 2;
        }
        let b0 = l.book;
        assert_eq!(release_stack(&mut l.book), Err(MathError::NothingToRelease));
        assert_eq!(l.book, b0);
        let mut l = climbed(rows::moonshot(), 2);
        let n = l.book.n_ranges as usize;
        l.book.ranges[n - 1].kind = KIND_CLIMB;
        let b0 = l.book;
        assert_eq!(release_stack(&mut l.book), Err(MathError::SqrtRange));
        assert_eq!(l.book, b0);
        let mut l = climbed(rows::moonshot(), 2);
        l.book.ranges[3].sqrt_a += 1;
        let b0 = l.book;
        assert_eq!(release_stack(&mut l.book), Err(MathError::SqrtRange));
        assert_eq!(l.book, b0);
        let mut l = climbed(rows::moonshot(), 2);
        l.book.ranges[n - 2].ask_left = l.book.ranges[n - 2].tokens + 1;
        let b0 = l.book;
        assert_eq!(release_stack(&mut l.book), Err(MathError::Overflow));
        assert_eq!(l.book, b0);
    }

    #[test]
    fn the_shape_on_every_row() {
        let mut rows_released = 0;
        for (name, r) in presets() {
            let pts = open(r);
            if pts.is_empty() {
                continue;
            }
            rows_released += 1;
            for l in [pts[0], pts[pts.len() / 2], pts[pts.len() - 1]] {
                let mut l = l;
                let before = l.book;
                let out = release_stack(&mut l.book).unwrap_or_else(|e| panic!("{name}: {e:?}"));
                assert!(out.burned > 0 && out.sqrt_cut <= out.sqrt_t0_before, "{name}");
                holds(&before, &l.book, &out, l.supply);
                let n = before.n_ranges as usize;
                assert_eq!(before.ranges[n - 2].kind, KIND_UNUSED, "{name}");
                assert_eq!(l.book.ranges[n - 2].ask_left, 0);
                assert_eq!(l.book.ranges[0].kind, KIND_BONDING);
                let sup = Supply { live: l.supply.live - out.burned, dead: l.supply.dead };
                let b = trade::buy(&mut l.book, &l.split, sup, l.raise * 4, 0).unwrap();
                assert_eq!(b.split.ms, 0, "{name}: a Milestone after the release");
                assert_eq!(b.split.booked, [0; 4], "{name}");
                assert!(b.sqrt_after > out.sqrt_cut, "{name}: the buy never reached the Tail");
                let t = l.book.ranges[n - 1];
                assert!(t.ask_left < t.tokens, "{name}: the Tail sold nothing");
                for (i, x) in l.book.ranges[..n - 1].iter().enumerate() {
                    assert_eq!(x.ask_left, 0, "{name}: range {i} sold after the release");
                }
                l.book.check().unwrap();
                let s = trade::sell(&mut l.book, &l.split, sup, b.tokens / 2, 0).unwrap();
                assert!(s.out > 0 && s.unfilled == 0, "{name}");
                l.book.check().unwrap();
            }
        }
        assert!(rows_released >= 2, "Moonshot and HODL have open points");
    }

    #[test]
    fn the_floor_backs_circulating_after_the_release() {
        let pts = open(rows::moonshot());
        let mut l = pts[pts.len() / 2];
        let circ = s_circ(&l.book, l.supply).unwrap();
        trade::sell(&mut l.book, &l.split, l.supply, circ / 10, 0).unwrap();
        assert!(l.book.sqrt_p < l.book.sqrt_l_max && l.book.bought_back() > 0);
        let before = l.book;
        let out = release_stack(&mut l.book).unwrap();
        assert_eq!(out.sqrt_cut, before.sqrt_l_max);
        holds(&before, &l.book, &out, l.supply);
        let sup = Supply { live: l.supply.live - out.burned, dead: l.supply.dead };
        let need = |b: &Book| flat_money_for_tokens(b.sqrt_f, s_circ(b, sup).unwrap() as u128 + b.ck_held() as u128, Round::Up).unwrap();
        assert!(l.book.f_own() + l.book.f_claims() >= need(&l.book));
        let resale = l.book.bought_back();
        let mut g = l.raise * 8;
        while trade::buy(&mut l.clone().book, &l.split, sup, g, 0).unwrap().from_first == 0 {
            g *= 2;
        }
        let b = trade::buy(&mut l.book, &l.split, sup, g, 0).unwrap();
        assert!(b.from_resale > 0 && b.from_resale <= resale && b.from_first > 0);
        assert_eq!(b.split.ms, 0);
        assert!(l.book.f_own() + l.book.f_claims() >= need(&l.book));
    }

    fn presets() -> [(&'static str, rows::Row); 5] {
        [("wagmi", rows::wagmi()), ("moonshot", rows::moonshot()), ("hodl", rows::hodl()), ("wagmi70", rows::wagmi70()), ("chad", rows::chad())]
    }

    fn trades_after(l: &mut Launch, out: &Released, name: &str) {
        let n = l.book.n_ranges as usize;
        let sup = Supply { live: l.supply.live - out.burned, dead: l.supply.dead };
        let b = trade::buy(&mut l.book, &l.split, sup, l.raise * 4, 0).unwrap_or_else(|e| panic!("{name}: buy {e:?}"));
        assert_eq!((b.split.ms, b.split.booked), (0, [0; 4]), "{name}: a Milestone after the release");
        assert!(b.sqrt_after > out.sqrt_cut, "{name}: the buy never reached the Tail");
        assert!(l.book.sqrt_l_max > out.sqrt_cut, "{name}: no issuance from c");
        assert!(l.book.ranges[..n - 1].iter().all(|x| x.ask_left == 0), "{name}: the Stack sold after the release");
        l.book.check().unwrap();
        let s = trade::sell(&mut l.book, &l.split, sup, b.tokens / 2, 0).unwrap_or_else(|e| panic!("{name}: sell {e:?}"));
        assert!(s.out > 0 && s.unfilled == 0, "{name}");
        l.book.check().unwrap();
    }

    #[test]
    fn the_cut_takes_the_price_over_l_max() {
        for (name, r) in presets() {
            let Some(&l) = open(r).first() else { continue };
            let mut l = l;
            let (lm, n) = (l.book.sqrt_l_max, l.book.n_ranges as usize);
            let i = (0..n - 1).find(|&i| !l.book.ranges[i].is_flat() && l.book.ranges[i].sqrt_a <= lm && lm < l.book.ranges[i].sqrt_b).unwrap();
            l.book.sqrt_p = lm + (l.book.ranges[i].sqrt_b - lm) / 2;
            l.book.check().unwrap();
            let before = l.book;
            let out = release_stack(&mut l.book).unwrap_or_else(|e| panic!("{name}: {e:?}"));
            assert!(out.sqrt_cut == before.sqrt_p && out.sqrt_cut > lm, "{name}: the cut is not the price");
            holds(&before, &l.book, &out, l.supply);
            assert_eq!(l.book.ranges[i].sqrt_b, out.sqrt_cut, "{name}: the range under the price not cut at it");
            assert!(l.book.ranges[i].liquidity().unwrap() < before.ranges[i].liquidity().unwrap(), "{name}");
            trades_after(&mut l, &out, name);
        }
    }

    #[test]
    fn a_pre_upgrade_book_releases() {
        for (name, r) in presets() {
            let Some(&l) = open(r).first() else { continue };
            let mut l = l;
            let circ = s_circ(&l.book, l.supply).unwrap();
            (l.book.kpot, l.book.k_at_f, l.book.k_floor_tokens, l.book.k_kept) = (false, 0, 0, 0);
            relay(&mut l.book, &l.split, 0, 0, circ).unwrap();
            l.book.check().unwrap();
            let before = l.book;
            let out = release_stack(&mut l.book).unwrap_or_else(|e| panic!("{name}: {e:?}"));
            holds(&before, &l.book, &out, l.supply);
            assert!(!l.book.kpot, "{name}: the release upgraded the book");
            trades_after(&mut l, &out, name);
            assert!(l.book.kpot, "{name}: the first trade did not upgrade the book");
        }
    }

    #[test]
    fn every_row_tail_books_no_milestones() {
        for (name, r) in presets() {
            let row = from_design(&r).unwrap();
            let rs = row.ranges();
            let t = rs[rs.len() - 1];
            assert_eq!((t.kind, t.theta_bps), (KIND_TAIL, THETA_NONE), "{name}: the row's Tail books Milestones");
            let l = launch(r);
            let n = l.book.n_ranges as usize;
            assert_eq!((l.book.ranges[n - 1].kind, l.book.ranges[n - 1].theta_bps), (KIND_TAIL, THETA_NONE), "{name}");
        }
    }

    #[test]
    fn the_window_opens_at_1_percent_of_supply() {
        let line = RELEASE_MIN_SOLD_OF_SUPPLY_BPS as u128 * N0 as u128 / 10_000;
        assert_eq!(line, 10_000_000_000_000, "1 % of 1,000,000,000 tokens, in math units");
        for (name, r) in [("moonshot", rows::moonshot()), ("hodl", rows::hodl()), ("wagmi", rows::wagmi())] {
            let l = open(r)[0];
            let n = l.book.n_ranges as usize;
            let (sold, total) = stack_sold(&l.book).unwrap();
            assert_eq!((sold, total), sold_total(&l.book), "{name}");
            assert!(release_open(sold, total) && sold >= line, "{name}: the first open point under 1 % of supply");
            let excess = sold - line;
            let k = (0..n - 1)
                .find(|&i| {
                    let x = &l.book.ranges[i];
                    x.kind != KIND_BONDING && (x.tokens - x.ask_left) as u128 > excess
                })
                .unwrap_or_else(|| panic!("{name}: no range sold the excess"));
            let with = |d: u128| {
                let mut b = l.book;
                b.ranges[k].ask_left += d as u64;
                b
            };
            let at = with(excess);
            assert_eq!(stack_sold(&at).unwrap(), (line, total));
            let mut x = at;
            let out = release_stack(&mut x).unwrap_or_else(|e| panic!("{name}: exactly 1 % of supply refused {e:?}"));
            assert!(out.burned > 0, "{name}");
            assert_eq!(release_plan(&at), Ok(out));
            for d in [excess + 1, excess + 1_000_000] {
                let under = with(d);
                let mut x = under;
                assert_eq!(release_stack(&mut x), Err(MathError::ReleaseTooEarly), "{name}: under 1 % of supply released");
                assert_eq!(x, under, "{name}: a refusal moved the book");
                assert_eq!(release_plan(&under), Err(MathError::ReleaseTooEarly));
            }
        }
    }

    #[test]
    fn nothing_is_refused_too_late() {
        for (name, r) in presets() {
            for l in grid(r) {
                let (s, t) = sold_total(&l.book);
                let plan = release_plan(&l.book);
                assert_ne!(plan, Err(MathError::ReleaseTooLate), "{name}");
                if release_open(s, t) {
                    let out = plan.unwrap_or_else(|e| panic!("{name}: {e:?} at {s} of {t} sold"));
                    assert_eq!((out.to_tail, out.burned), (0, l.book.ranges[..l.book.n_ranges as usize - 1].iter().map(|x| x.ask_left).sum::<u64>()), "{name}");
                }
            }
        }
    }

    #[test]
    fn the_refusal_order() {
        let refuse = |b: &Book, e: MathError, what: &str| {
            let mut x = *b;
            assert_eq!(release_stack(&mut x), Err(e), "{what}");
            assert_eq!(&x, b, "{what}: a refusal moved the book");
            assert_eq!(release_plan(b), Err(e), "{what}: the plan");
        };
        let mut l = launch(rows::moonshot());
        trade::buy(&mut l.book, &l.split, l.supply, l.raise / 3, 0).unwrap();
        refuse(&l.book, MathError::NothingToRelease, "not accumulating");
        let g = accumulating(rows::moonshot());
        refuse(&g.book, MathError::ReleaseTooEarly, "at accumulation");
        let mut b = g.book;
        let n = b.n_ranges as usize;
        b.ranges[n - 2].ask_left = b.ranges[n - 2].tokens + 1;
        refuse(&b, MathError::Overflow, "ask_left over tokens");
        let mut b = g.book;
        b.ranges[n - 1].kind = KIND_CLIMB;
        refuse(&b, MathError::SqrtRange, "last range not the Tail");
        let early = grid(rows::wagmi()).into_iter().rfind(|l| {
            let (s, t) = sold_total(&l.book);
            !release_open(s, t) && l.book.sqrt_p.max(l.book.sqrt_l_max) < l.book.sqrt_t0()
        });
        let early = early.expect("wagmi: a point under 1 % of supply");
        refuse(&early.book, MathError::ReleaseTooEarly, "early");
        let mut b = early.book;
        let (s, t) = sold_total(&b);
        let n = b.n_ranges as usize;
        let k = (1..n - 1).find(|&i| b.ranges[i].sqrt_b < b.sqrt_l_max && !b.ranges[i].is_flat()).unwrap();
        let _ = t;
        b.ranges[k].tokens += (RELEASE_MIN_SOLD_OF_SUPPLY_BPS as u128 * N0 as u128 / 10_000 - s) as u64;
        assert!(release_plan(&b).is_ok_and(|r| r.to_tail == 0 && r.burned > 0), "at 1 % of supply: not open");
        let mut l = accumulating(rows::moonshot());
        let t0 = l.book.sqrt_t0();
        let mut gross = l.raise;
        while l.book.sqrt_p <= t0 {
            trade::buy(&mut l.book, &l.split, l.supply, gross, 0).unwrap();
            gross *= 2;
        }
        refuse(&l.book, MathError::NothingToRelease, "the Tail begun");
    }

    #[test]
    fn release_plan_is_release_stack() {
        for (name, r) in presets() {
            for l in grid(r) {
                let plan = release_plan(&l.book);
                let mut x = l.book;
                let done = release_stack(&mut x);
                assert_eq!(plan, done, "{name}");
                let (s, t) = sold_total(&l.book);
                let want = if !release_open(s, t) { Err(MathError::ReleaseTooEarly) } else { Ok(()) };
                assert_eq!(done.map(|_| ()), want, "{name}: the window's rule");
                match done {
                    Ok(out) => holds(&l.book, &x, &out, l.supply),
                    Err(_) => assert_eq!(x, l.book, "{name}: a refusal moved the book"),
                }
            }
        }
    }

    #[test]
    fn the_window_on_every_row() {
        for (name, r) in presets() {
            let (mut early, mut late, mut ok) = (0, 0, 0);
            let (mut lo, mut hi) = (u128::MAX, 0u128);
            for l in grid(r) {
                let (s, t) = stack_sold(&l.book).unwrap();
                match release_plan(&l.book) {
                    Ok(_) => {
                        ok += 1;
                        lo = lo.min(s * 10_000 / t);
                        hi = hi.max(s * 10_000 / t);
                    }
                    Err(MathError::ReleaseTooEarly) => early += 1,
                    Err(MathError::ReleaseTooLate) => late += 1,
                    Err(e) => panic!("{name}: {e:?}"),
                }
            }
            println!("{name}: grid early {early}, late {late}, release {ok}; open from {lo} to {hi} bps sold");
            assert!(early > 0 && ok > 0 && late == 0, "{name}");
        }
    }

    #[test]
    fn the_tail_cap_is_pump_funs_l_times_the_multiple() {
        let l_pump_usd = (30.0f64 * 150.0 * 1_073_000_000.0).sqrt();
        for (qd, cents, m) in [(6u8, 100u128 << 64, 10_000u32), (6, 100 << 64, 30_000), (18, (100u128 << 64) / 10_000, 15_000), (9, 15_000u128 << 64, 20_000)] {
            let units_per_usd = 10f64.powi(qd as i32) * 100.0 * 2f64.powi(64) / cents as f64;
            let want = m as f64 / 1e4 * l_pump_usd * (units_per_usd * 1e6).sqrt();
            let got = tail_l_cap(qd, cents, 6, m).unwrap() as f64;
            assert!((got / want - 1.0).abs() < 1e-9, "{qd} {cents} {m}: {got} vs {want}");
        }
        assert_eq!(tail_l_cap(6, 0, 6, 30_000), Err(MathError::Overflow));
        assert_eq!(tail_l_cap(30, 100 << 64, 9, 30_000), Err(MathError::Overflow));
    }

    #[test]
    fn the_trim_keeps_the_caps_tokens() {
        for r in [rows::wagmi(), rows::moonshot(), rows::hodl(), rows::wagmi70(), rows::chad()] {
            for k in [6usize, 12] {
                let l = climbed(r.clone(), k);
                let Ok(plain) = release_plan(&l.book) else { continue };
                assert_eq!(plain.trimmed, 0, "the plain release never trims");
                let mut x = l.book;
                assert_eq!(release_stack(&mut x), Ok(plain));
                let n = l.book.n_ranges as usize;
                let tail = l.book.ranges[n - 1].tokens;
                let lt = liquidity_for_tokens(plain.sqrt_cut, SQRT_TAIL_END, tail as u128).unwrap();
                let at = l_ask(&l.book, plain.sqrt_cut).unwrap();
                let eff = |cap: u128| if at == 0 { cap } else { cap.min(at) };
                assert_eq!(release_plan_trim(&l.book, lt, 0).unwrap().trimmed == 0, eff(lt) >= lt, "a cap at the Tail's L trims only to the Stack's");
                for cap in [lt / 2, lt / 3, lt / 1_000, 1] {
                    let mut b = l.book;
                    let t = release_stack_trim(&mut b, cap, 0).unwrap();
                    assert_eq!(release_plan_trim(&l.book, cap, 0), Ok(t));
                    assert_eq!(t.burned, plain.burned + t.trimmed);
                    let x = b.ranges[n - 1];
                    assert_eq!((x.tokens, x.ask_left), (tail - t.trimmed, tail - t.trimmed));
                    assert!(x.tokens >= 1 && x.sqrt_a == plain.sqrt_cut);
                    let cap = eff(cap);
                    assert!(x.liquidity().unwrap() <= cap.max(liquidity_for_tokens(x.sqrt_a, SQRT_TAIL_END, 1).unwrap()));
                    let over = liquidity_for_tokens(x.sqrt_a, SQRT_TAIL_END, x.tokens as u128 + 1).unwrap();
                    assert!(x.tokens == 1 || over > cap, "the trim takes no token more than the cap needs");
                    assert_eq!(b.tokens_held() + t.burned as u128, l.book.tokens_held());
                    assert_eq!(release_stack_trim(&mut b, 1, 0), Err(MathError::NothingToRelease), "once");
                }
            }
        }
    }

    #[test]
    fn the_floor_tops_the_tail_up() {
        for r in [rows::wagmi(), rows::moonshot(), rows::hodl(), rows::wagmi70(), rows::chad()] {
            for k in [6usize, 12] {
                let l = climbed(r.clone(), k);
                let Ok(plain) = release_plan(&l.book) else { continue };
                let n = l.book.n_ranges as usize;
                let (c, tail) = (plain.sqrt_cut, l.book.ranges[n - 1].tokens);
                let lt = liquidity_for_tokens(c, SQRT_TAIL_END, tail as u128).unwrap();
                for mult in [2u128, 10, 1_000_000] {
                    let min = lt * mult;
                    let mut b = l.book;
                    let t = release_stack_trim(&mut b, u128::MAX, min).unwrap();
                    assert_eq!(release_plan_trim(&l.book, 1, min), Ok(t), "the floor wins over a lower cap");
                    assert_eq!((t.trimmed, t.burned + t.to_tail), (0, plain.burned));
                    assert!(t.to_tail > 0);
                    let most = (N0 as u128 * TAIL_TOPUP_MAX_BPS as u128 / 10_000) as u64;
                    let need = tokens_between(min, c, SQRT_TAIL_END, Round::Up).unwrap() as u64 - tail;
                    assert_eq!(t.to_tail, need.min(plain.burned).min(most), "the fewest, within the unsold and the cap");
                    let x = b.ranges[n - 1];
                    assert_eq!((x.tokens, x.ask_left, x.sqrt_a), (tail + t.to_tail, tail + t.to_tail, c));
                    if t.to_tail == need {
                        assert!(x.liquidity().unwrap() >= min, "lifted to the floor");
                        assert!(liquidity_for_tokens(c, SQRT_TAIL_END, x.tokens as u128 - 1).unwrap() < min, "no token over it");
                    }
                    assert_eq!(b.tokens_held() + t.burned as u128, l.book.tokens_held());
                    assert_eq!(release_stack_trim(&mut b, u128::MAX, min), Err(MathError::NothingToRelease), "once");
                }
            }
        }
    }

    fn band() -> (u128, u128) {
        (tail_l_cap(6, 100 << 64, 6, TAIL_PUMP_MULT_BPS).unwrap(), tail_l_cap(6, 100 << 64, 6, TAIL_PUMP_MIN_BPS).unwrap())
    }

    #[test]
    fn the_burn_cap_is_what_leaves_less_the_tails_need() {
        let (cap, min) = band();
        let mut short_seen = 0;
        for r in [rows::wagmi(), rows::moonshot(), rows::hodl(), rows::wagmi70(), rows::chad()] {
            for k in [0usize, 3, 6, 12] {
                let l = climbed(r.clone(), k);
                let Ok(plain) = release_plan(&l.book) else { continue };
                assert_eq!(accelerate_burn_cap(&l.book), Ok(plain.burned), "no band: everything that leaves may burn");
                let pre = accelerate_burn_cap_trim(&l.book, cap, min).unwrap();
                let mut b = l.book;
                let t = release_stack_trim(&mut b, cap, min).unwrap();
                let n = b.n_ranges as usize;
                let tail = b.ranges[n - 1].tokens;
                let need = tokens_between(min, t.sqrt_cut, SQRT_TAIL_END, Round::Up).unwrap();
                let short = need.saturating_sub(tail as u128).min(t.burned as u128) as u64;
                assert_eq!(burn_cap_of(&t, tail, min), Ok(t.burned - short));
                assert_eq!(pre, t.burned - short, "the preview is the chain's read after the release");
                assert!(pre <= t.burned);
                if short == 0 {
                    assert_eq!(pre, t.burned, "a Tail at its floor needs nothing more");
                    assert!(b.ranges[n - 1].liquidity().unwrap() >= min);
                } else {
                    short_seen += 1;
                    assert_eq!(t.to_tail as u128, (N0 as u128 * TAIL_TOPUP_MAX_BPS as u128 / 10_000).min(t.to_tail as u128 + t.burned as u128), "short only where the 10 % top-up (or the unsold) binds");
                }
            }
        }
        assert!(short_seen > 0, "no row kept a reserve back: the reserve rule is untested");
    }

    #[test]
    fn one_reserve_rule_for_every_burn() {
        let (cap, min) = band();
        let mut kept_back = 0;
        for r in [rows::wagmi(), rows::moonshot(), rows::hodl(), rows::wagmi70(), rows::chad()] {
            for k in [0usize, 3, 6, 12] {
                let l = climbed(r.clone(), k);
                let mut b = l.book;
                let Ok(t) = release_stack_trim(&mut b, cap, min) else { continue };
                let tail = b.ranges[b.n_ranges as usize - 1];
                let need = tokens_between(min, t.sqrt_cut, SQRT_TAIL_END, Round::Up).unwrap();
                let short = need.saturating_sub(tail.tokens as u128).min(t.burned as u128) as u64;
                let res = tail_reserve(tail.sqrt_a, tail.held(), min).unwrap();
                assert_eq!(tail.sqrt_a, t.sqrt_cut, "the Tail starts at the cut after Accelerate");
                assert_eq!(tail_reserve_of(&b, min), Ok(res), "the book's read is the pure rule");
                assert_eq!(burn_cap_of(&t, tail.held(), min), Ok(t.burned - short), "equal to the burn cap");
                assert_eq!(burn_cap_of(&t, tail.held(), min), Ok(t.burned - res.min(t.burned)));
                assert_eq!(tail_reserve(tail.sqrt_a, tail.held(), 0), Ok(0), "no band: nothing kept back");
                if res > 0 {
                    kept_back += 1;
                }
                assert_eq!(lot_burn_cap(t.burned, 0, res), t.burned - res.min(t.burned));
            }
        }
        assert!(kept_back > 0, "no case kept a reserve back: the rule is untested");
        let (a, e) = (SQRT_TAIL_END / 4, SQRT_TAIL_END);
        let need = tokens_between(min, a, e, Round::Up).unwrap() as u64;
        assert_eq!(tail_reserve(a, need, min), Ok(0));
        assert_eq!(tail_reserve(a, need + 5, min), Ok(0));
        assert_eq!(tail_reserve(a, need - 1, min), Ok(1));
        assert_eq!(tail_reserve(a, 0, min), Ok(need));
        assert_eq!(tail_reserve(SQRT_TAIL_END / 4, 0, 100_000_000_000_000_000_000), Ok(8_327));
    }

    #[test]
    fn a_burn_over_the_cap_is_refused() {
        let (cap, min) = band();
        for r in [rows::wagmi(), rows::moonshot(), rows::chad()] {
            let l = climbed(r, 6);
            let Ok(t) = release_plan_trim(&l.book, cap, min) else { continue };
            let c = accelerate_burn_cap_trim(&l.book, cap, min).unwrap();
            assert_eq!(accelerate_split(&t, c, 0), Some((0, t.burned)), "burn 0 keeps everything");
            assert_eq!(accelerate_split(&t, c, c), Some((c, t.burned - c)), "burn at the cap");
            assert_eq!(accelerate_split(&t, c, c + 1), None, "over the cap");
            assert_eq!(accelerate_split(&t, c, u64::MAX), None);
            if c > 1 {
                assert_eq!(accelerate_split(&t, c, c / 2), Some((c / 2, t.burned - c / 2)));
            }
        }
        let r = Released { burned: 10, ..Default::default() };
        assert_eq!(accelerate_split(&r, 20, 11), None);
        assert_eq!(accelerate_split(&r, 20, 10), Some((10, 0)));
    }

    #[test]
    fn a_lot_burn_takes_only_free_lot_tokens() {
        assert_eq!(lot_burn_cap(1_000, 0, 0), 1_000);
        assert_eq!(lot_burn_cap(1_000, 300, 0), 700);
        assert_eq!(lot_burn_cap(1_000, 300, 200), 500);
        assert_eq!(lot_burn_cap(1_000, 900, 200), 0, "never under 0");
        assert_eq!(lot_burn_cap(0, 0, 0), 0);
    }
}
