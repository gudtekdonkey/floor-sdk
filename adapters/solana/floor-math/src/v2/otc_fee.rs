// SPDX-License-Identifier: Apache-2.0
use super::team::deal_fee;

pub const OTC_FILL_FEE_BPS: u16 = 100;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct FillFee {
    pub platform: u128,
    pub seller: u128,
}

pub fn fill_fee(cost: u128) -> FillFee {
    match deal_fee(cost, OTC_FILL_FEE_BPS) {
        Ok((platform, seller)) => FillFee { platform, seller },
        Err(_) => unreachable!("100 bps is under DEAL_FEE_CAP_MAX_BPS"),
    }
}
