// SPDX-License-Identifier: Apache-2.0
use super::create::N0;
use super::otc::{allowance_cut_ppm, allowance_left, ath_steps};
use super::sqrt::Sqrt;
use super::wide::{mul_div, Round};

pub const ALLOWANCE_TOP_LEVEL: u32 = 99;
pub const ALLOWANCE_START_PPM: [u32; 99] = [
    500, 531, 565, 600, 638, 678, 721, 767, 815, 866, 921, 979,
    1041, 1106, 1176, 1250, 1329, 1413, 1502, 1597, 1698, 1805, 1919, 2040,
    2168, 2305, 2450, 2605, 2769, 2944, 3129, 3327, 3536, 3759, 3996, 4248,
    4516, 4801, 5104, 5426, 5768, 6131, 6518, 6929, 7366, 7830, 8324, 8849,
    9406, 10_000, 10_630, 11_300, 12_013, 12_770, 13_575, 14_431, 15_341, 16_308, 17_336, 18_429,
    19_591, 20_826, 22_139, 23_535, 25_019, 26_596, 28_273, 30_055, 31_950, 33_965, 36_106, 38_382,
    40_802, 43_374, 46_109, 49_016, 52_106, 55_391, 58_884, 62_596, 66_542, 70_737, 75_197, 79_938,
    84_978, 90_335, 96_030, 102_085, 108_520, 115_362, 122_635, 130_367, 138_586, 147_323, 156_611, 166_484,
    176_981, 188_138, 200_000,
];
pub const ALLOWANCE_STEP_PPM: [u32; 99] = [
    100, 102, 104, 107, 109, 112, 115, 117, 120, 123, 126, 129,
    132, 135, 138, 142, 145, 149, 152, 156, 159, 163, 167, 171,
    175, 179, 184, 188, 193, 197, 202, 207, 212, 217, 222, 227,
    232, 238, 244, 250, 255, 262, 268, 274, 281, 287, 294, 301,
    308, 316, 323, 331, 339, 347, 355, 364, 372, 381, 390, 399,
    409, 419, 429, 439, 449, 460, 471, 482, 494, 505, 517, 530,
    542, 555, 568, 582, 596, 610, 625, 639, 655, 670, 686, 702,
    719, 736, 754, 772, 790, 809, 828, 848, 868, 889, 910, 931,
    954, 976, 1000,
];
const BPS: u128 = 10_000;
const PPM: u128 = 1_000_000;

#[repr(u8)]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LotError {
    Zero = 0,
    Overflow = 1,
    Locked = 2,
    Allowance = 3,
    NoTokens = 4,
    Released = 5,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Lot {
    pub sqrt_ath0: Sqrt,
    pub lot: u64,
    pub locked: u64,
    pub released_at: i64,
    pub drawn: u64,
    pub filled: u64,
    pub lent: u64,
    pub allow_used: u64,
    pub allow_cut_ppm: u32,
    pub allow_level: u16,
}

impl Lot {
    pub fn held(&self) -> u64 {
        self.locked.saturating_add(self.lent)
    }
    pub fn placed(&self) -> u64 {
        self.drawn.saturating_sub(self.filled)
    }
    pub fn left(&self) -> u64 {
        self.locked.saturating_sub(self.placed())
    }
}

#[inline]
pub fn ath(sqrt_p: Sqrt, sqrt_l_max: Sqrt) -> Sqrt {
    sqrt_p.max(sqrt_l_max)
}

pub fn lot_release(l: &Lot, tokens: u64, sqrt_cut: Sqrt, now: i64) -> Result<Lot, LotError> {
    if l.sqrt_ath0 != 0 || l.lot != 0 {
        return Err(LotError::Released);
    }
    Ok(Lot { sqrt_ath0: sqrt_cut, lot: tokens, locked: tokens, released_at: now, ..*l })
}

pub fn lot_add(l: &Lot, tokens: u64) -> Result<Lot, LotError> {
    if tokens == 0 {
        return Err(LotError::Zero);
    }
    if l.sqrt_ath0 == 0 && l.lot == 0 {
        return Err(LotError::NoTokens);
    }
    let lot = l.lot.checked_add(tokens).ok_or(LotError::Overflow)?;
    let locked = l.locked.checked_add(tokens).ok_or(LotError::Overflow)?;
    Ok(Lot { lot, locked, ..*l })
}

pub fn lot_unlocked_free(l: &Lot, sqrt_ath: Sqrt) -> u64 {
    l.left().min(allowance_remaining(l, sqrt_ath))
}

pub fn lot_draw(l: &Lot, sqrt_ath: Sqrt, tokens: u64) -> Result<Lot, LotError> {
    if tokens == 0 {
        return Err(LotError::Zero);
    }
    if tokens > lot_unlocked_free(l, sqrt_ath) {
        return Err(LotError::Locked);
    }
    Ok(Lot { drawn: l.drawn + tokens, allow_used: l.allow_used.saturating_add(tokens), ..*l })
}

pub fn lot_return(l: &Lot, tokens: u64) -> Result<Lot, LotError> {
    if tokens > l.placed() {
        return Err(LotError::Locked);
    }
    Ok(Lot { drawn: l.drawn - tokens, allow_used: l.allow_used.saturating_sub(tokens), ..*l })
}

pub fn lot_sold(l: &Lot, tokens: u64) -> Result<Lot, LotError> {
    if tokens > l.placed() || tokens > l.locked {
        return Err(LotError::Locked);
    }
    Ok(Lot { filled: l.filled + tokens, locked: l.locked - tokens, ..*l })
}

fn level_row(table: &[u32; 99], level: u32) -> u64 {
    if level == 0 {
        return 0;
    }
    table[(level.min(ALLOWANCE_TOP_LEVEL) - 1) as usize] as u64
}

pub fn allowance_start_ppm(level: u32) -> u64 {
    level_row(&ALLOWANCE_START_PPM, level)
}

pub fn allowance_step_ppm(level: u32) -> u64 {
    level_row(&ALLOWANCE_STEP_PPM, level)
}

pub fn allowance_start(l: &Lot, level: u32) -> Lot {
    Lot { allow_level: level.min(u16::MAX as u32) as u16, ..*l }
}

pub fn allowance_cap(l: &Lot, sqrt_ath: Sqrt) -> u64 {
    let lv = l.allow_level as u32;
    let start = N0 as u128 * allowance_start_ppm(lv) as u128 / PPM;
    let step = N0 as u128 * allowance_step_ppm(lv) as u128 / PPM;
    let cap = start.saturating_add(step.saturating_mul(ath_steps(l.sqrt_ath0, sqrt_ath) as u128));
    cap.min(N0 as u128) as u64
}

pub fn allowance_remaining(l: &Lot, sqrt_ath: Sqrt) -> u64 {
    allowance_left(allowance_cap(l, sqrt_ath), l.allow_cut_ppm, l.allow_used)
}

pub fn allowance_reserve(l: &Lot, sqrt_ath: Sqrt, tokens: u64) -> Result<Lot, LotError> {
    if tokens == 0 {
        return Err(LotError::Zero);
    }
    if tokens > allowance_remaining(l, sqrt_ath) {
        return Err(LotError::Allowance);
    }
    Ok(Lot { allow_used: l.allow_used + tokens, ..*l })
}

pub fn allowance_release(l: &Lot, tokens: u64) -> Result<Lot, LotError> {
    let u = l.allow_used.checked_sub(tokens).ok_or(LotError::Overflow)?;
    Ok(Lot { allow_used: u, ..*l })
}

pub fn allowance_cut(l: &Lot, share_bps: u16, sold: u64, held_before: u64) -> Lot {
    if held_before == 0 || sold == 0 {
        return *l;
    }
    let sold_bps = mul_div(sold.min(held_before) as u128, BPS, held_before as u128, Round::Up).unwrap_or(BPS) as u16;
    let add = allowance_cut_ppm(&[(share_bps, sold_bps)]) as u128;
    Lot { allow_cut_ppm: (l.allow_cut_ppm as u128 + add).min(PPM) as u32, ..*l }
}

pub fn lot_lend_out(l: &Lot, tokens: u64) -> Result<Lot, LotError> {
    if tokens == 0 {
        return Err(LotError::Zero);
    }
    if tokens > l.left() {
        return Err(LotError::NoTokens);
    }
    Ok(Lot { locked: l.locked - tokens, lent: l.lent + tokens, ..*l })
}

pub fn lot_lend_in(l: &Lot, tokens: u64) -> Result<Lot, LotError> {
    let lent = l.lent.checked_sub(tokens).ok_or(LotError::NoTokens)?;
    Ok(Lot { lent, locked: l.locked + tokens, ..*l })
}

pub fn lot_lend_released(l: &Lot, tokens: u64) -> Result<Lot, LotError> {
    let lent = l.lent.checked_sub(tokens).ok_or(LotError::NoTokens)?;
    Ok(Lot { lent, ..*l })
}

#[cfg(test)]
mod tests {
    use super::*;

    const ONE: u128 = 1 << 72;
    const STEP: u64 = N0 / 100;

    fn sq(x: f64) -> Sqrt {
        (x.sqrt() * ONE as f64) as u128
    }

    #[test]
    fn start_and_step_by_level() {
        assert_eq!([0, 1, 10, 40, 60, 80, 99, 500].map(allowance_start_ppm), [0, 500, 866, 5_426, 18_429, 62_596, 200_000, 200_000]);
        assert_eq!([0, 1, 10, 40, 60, 80, 99, 500].map(allowance_step_ppm), [0, 100, 123, 250, 399, 639, 1_000, 1_000]);
        for l in 1..99 {
            assert!(allowance_start_ppm(l) <= allowance_start_ppm(l + 1) && allowance_step_ppm(l) <= allowance_step_ppm(l + 1));
        }
        let l = Lot::default();
        assert_eq!(allowance_cap(&l, ONE), 0);
        assert_eq!(allowance_cap(&allowance_start(&l, 1), ONE), STEP / 20);
        assert_eq!(allowance_cap(&allowance_start(&l, 99), ONE), 20 * STEP);
    }

    #[test]
    fn draw_return_sold() {
        let l = lot_release(&allowance_start(&Lot::default(), 99), 30 * STEP, ONE, 7).unwrap();
        assert_eq!(lot_release(&l, 1, ONE, 8), Err(LotError::Released));
        assert_eq!(lot_unlocked_free(&l, ONE), 20 * STEP);
        assert_eq!(lot_draw(&l, ONE, 20 * STEP + 1), Err(LotError::Locked));
        let a = sq(1.5626);
        assert_eq!(lot_unlocked_free(&l, a), 20 * STEP + STEP / 5);
        let l = lot_draw(&l, a, STEP).unwrap();
        assert_eq!(lot_unlocked_free(&l, a), 19 * STEP + STEP / 5);
        let l = lot_sold(&l, STEP / 2).unwrap();
        assert_eq!((l.locked, l.held()), (30 * STEP - STEP / 2, 30 * STEP - STEP / 2));
        assert_eq!(lot_return(&l, STEP / 2 + 1), Err(LotError::Locked));
        let l = lot_return(&l, STEP / 2).unwrap();
        assert_eq!(lot_unlocked_free(&l, a), 20 * STEP + STEP / 5 - STEP / 2);
        let small = lot_release(&allowance_start(&Lot::default(), 99), 7, ONE, 7).unwrap();
        assert_eq!(lot_unlocked_free(&small, sq(100.0)), 7);
    }

    #[test]
    fn allowance() {
        let l = allowance_start(&Lot::default(), 99);
        assert_eq!(allowance_remaining(&l, ONE), 20 * STEP);
        let l = allowance_reserve(&l, ONE, 20 * STEP).unwrap();
        assert_eq!(allowance_reserve(&l, ONE, 1), Err(LotError::Allowance));
        let l = allowance_release(&l, 20 * STEP).unwrap();
        assert_eq!(allowance_release(&l, 1), Err(LotError::Overflow));
        let l = allowance_cut(&l, 5_000, 1, 2);
        assert_eq!(l.allow_cut_ppm, 250_000);
        assert_eq!(allowance_remaining(&l, ONE), 20 * STEP / 4 * 3);
    }
}
