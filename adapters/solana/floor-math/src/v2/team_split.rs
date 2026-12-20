// SPDX-License-Identifier: Apache-2.0
const BPS: u128 = 10_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TeamSplitShares {
    pub holders_bps: u16,
    pub f_bps: u16,
    pub team_bps: u16,
    pub floor_token_bps: u16,
    pub platform_bps: u16,
}

pub const TEAM_SPLIT_DEFAULT: TeamSplitShares =
    TeamSplitShares { holders_bps: 5_500, f_bps: 500, team_bps: 2_000, floor_token_bps: 1_000, platform_bps: 1_000 };

pub const TEAM_SPLIT_HOLDERS_MIN_BPS: u16 = 2_000;
pub const TEAM_SPLIT_HOLDERS_MAX_BPS: u16 = 6_000;
pub const TEAM_SPLIT_F_MIN_BPS: u16 = 500;
pub const TEAM_SPLIT_F_MAX_BPS: u16 = 3_000;
pub const TEAM_SPLIT_TEAM_MIN_BPS: u16 = 500;
pub const TEAM_SPLIT_TEAM_MAX_BPS: u16 = 2_000;
pub const TEAM_SPLIT_FLOOR_TOKEN_MIN_BPS: u16 = 500;
pub const TEAM_SPLIT_FLOOR_TOKEN_MAX_BPS: u16 = 2_000;
pub const TEAM_SPLIT_PLATFORM_MIN_BPS: u16 = 500;
pub const TEAM_SPLIT_PLATFORM_MAX_BPS: u16 = 2_000;

pub const TEAM_SPLIT_OTC_FEE_BPS: u16 = 100;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct TeamSplit {
    pub fee: u128,
    pub cover: u128,
    pub f: u128,
    pub holders: u128,
    pub team: u128,
    pub floor_token: u128,
    pub platform: u128,
}

impl TeamSplit {
    pub fn to_f(&self) -> u128 {
        self.cover + self.f
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum TeamSplitError {
    Shares = 0,
    Fee = 1,
    BelowCover = 2,
}

pub fn split_ok(s: &TeamSplitShares) -> bool {
    let r = |v: u16, lo: u16, hi: u16| v >= lo && v <= hi;
    r(s.holders_bps, TEAM_SPLIT_HOLDERS_MIN_BPS, TEAM_SPLIT_HOLDERS_MAX_BPS)
        && r(s.f_bps, TEAM_SPLIT_F_MIN_BPS, TEAM_SPLIT_F_MAX_BPS)
        && r(s.team_bps, TEAM_SPLIT_TEAM_MIN_BPS, TEAM_SPLIT_TEAM_MAX_BPS)
        && r(s.floor_token_bps, TEAM_SPLIT_FLOOR_TOKEN_MIN_BPS, TEAM_SPLIT_FLOOR_TOKEN_MAX_BPS)
        && r(s.platform_bps, TEAM_SPLIT_PLATFORM_MIN_BPS, TEAM_SPLIT_PLATFORM_MAX_BPS)
        && s.holders_bps as u32 + s.f_bps as u32 + s.team_bps as u32 + s.floor_token_bps as u32 + s.platform_bps as u32
            == BPS as u32
}

pub fn bps_of(x: u128, b: u16) -> u128 {
    let b = b as u128;
    x / BPS * b + x % BPS * b / BPS
}

pub fn split(proceeds: u128, cover: u128, fee_bps: u16, shares: &TeamSplitShares) -> Result<TeamSplit, TeamSplitError> {
    if !split_ok(shares) {
        return Err(TeamSplitError::Shares);
    }
    if fee_bps as u128 > BPS {
        return Err(TeamSplitError::Fee);
    }
    let fee = bps_of(proceeds, fee_bps);
    let net = proceeds - fee;
    let profit = net.checked_sub(cover).ok_or(TeamSplitError::BelowCover)?;
    let holders = bps_of(profit, shares.holders_bps);
    let team = bps_of(profit, shares.team_bps);
    let floor_token = bps_of(profit, shares.floor_token_bps);
    let platform = bps_of(profit, shares.platform_bps);
    let f = profit - holders - team - floor_token - platform;
    Ok(TeamSplit { fee, cover, f, holders, team, floor_token, platform })
}
