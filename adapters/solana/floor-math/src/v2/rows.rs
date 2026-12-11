// SPDX-License-Identifier: Apache-2.0
use super::V2Error;

pub const MAX_STACKS: usize = 9;
pub const MAX_BANDS: usize = 4;
pub const BPS: u128 = 10_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum MilestoneClass {
    Team = 0,
    Holder = 1,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct StackRow {
    pub level: u128,
    pub milestone: u128,
    pub spread_bps: Option<u16>,
    pub theta_bps: Option<u16>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Row {
    pub id: u8,
    pub name: &'static str,
    pub phi_bps: u16,
    pub w_bps: u16,
    pub bands: Vec<u16>,
    pub theta_bps: u16,
    pub depth_x100: u16,
    pub climb_step_x100: u16,
    pub spread_bps: u16,
    pub tail_bps: u16,
    pub psi_t_bps: u16,
    pub bonding_raise: u128,
    pub launch_cap: u128,
    pub stacks: Vec<StackRow>,
    pub class: MilestoneClass,
    pub platform_ms_bps: u16,
    pub floor_ms_bps: u16,
    pub team_buy_bps: u16,
    pub team_slot_max_bps: u16,
    pub ck_bps: u16,
    pub fee_curve: Option<FeeCurveRow>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct FeeCurveRow {
    pub start_ppm: [u32; 5],
    pub end_ppm: [u32; 5],
    pub from_usd: u128,
    pub to_usd: u128,
}

pub const FEE_FROM_GRAD: u128 = 0;
pub const FEE_TO_TAIL: u128 = 0;

pub fn fee_curve(start_ppm: [u32; 5], end_ppm: [u32; 5]) -> Option<FeeCurveRow> {
    Some(FeeCurveRow { start_ppm, end_ppm, from_usd: FEE_FROM_GRAD, to_usd: FEE_TO_TAIL })
}

const WAGMI_FEES: ([u32; 5], [u32; 5]) = ([10_000, 0, 2_000, 500, 1_000], [2_000, 0, 500, 100, 1_000]);
const HODL_FEES: ([u32; 5], [u32; 5]) = ([2_000, 0, 2_000, 500, 9_000], [1_000, 0, 500, 100, 2_000]);
const WAGMI_GENESIS_FEES: ([u32; 5], [u32; 5]) = ([6_000, 0, 2_000, 500, 0], [6_000, 0, 500, 100, 0]);
const MOONSHOT_FEES: ([u32; 5], [u32; 5]) = ([2_000, 9_000, 2_000, 500, 0], [1_000, 2_000, 500, 100, 0]);
const CHAD_FEES: ([u32; 5], [u32; 5]) = ([2_000, 9_000, 2_000, 500, 0], [1_000, 2_000, 500, 100, 0]);
const FLOOR_GENESIS_FEES: ([u32; 5], [u32; 5]) = ([3_000, 0, 2_000, 0, 0], [2_000, 0, 500, 0, 0]);

impl Row {
    pub fn wc_bps(&self) -> u32 {
        self.bands.iter().map(|b| *b as u32).sum()
    }

    pub fn depth(&self) -> f64 {
        self.depth_x100 as f64 / 100.0
    }

    pub fn team_buy_bounds(&self) -> (u128, u128) {
        (0, self.bonding_raise * self.team_buy_bps as u128 / BPS)
    }

    pub fn validate(&self) -> Result<(), V2Error> {
        let bad = self.id == 0
            || self.id == 2
            || self.phi_bps == 0
            || self.phi_bps >= 10_000
            || self.w_bps >= 10_000
            || self.theta_bps > 10_000
            || self.tail_bps >= 10_000
            || self.psi_t_bps == 0
            || self.psi_t_bps > 10_000
            || self.depth_x100 < 100
            || self.climb_step_x100 <= 100
            || self.spread_bps > 10_000
            || self.bands.is_empty()
            || self.bands.len() > MAX_BANDS
            || self.wc_bps() >= 10_000
            || self.stacks.is_empty()
            || self.stacks.len() > MAX_STACKS
            || self.bonding_raise == 0
            || self.launch_cap <= self.bonding_raise
            || self.platform_ms_bps as u32 + self.floor_ms_bps as u32 > 10_000
            || self.team_buy_bps > 10_000
            || self.team_slot_max_bps > 9_500
            || self.stacks.iter().any(|s| s.level == 0 || s.spread_bps.map_or(false, |x| x > 10_000) || s.theta_bps.map_or(false, |x| x > 10_000))
            || self.stacks.windows(2).any(|w| w[1].level <= w[0].level);
        if bad {
            Err(V2Error::RowInvalid)
        } else {
            Ok(())
        }
    }
}

pub const DEPTH_X100: u16 = 101;
pub const MOONSHOT_PHI_BPS: u16 = 3_500;
pub const STEP_PHI10_X100: u16 = 150;
pub const STEP_PHI50_X100: u16 = 120;

pub fn r1_depth_x100(phi_bps: u16, step_x100: u16) -> Option<u16> {
    let phi = phi_bps as f64 / 1e4;
    let r = step_x100 as f64 / 100.0;
    let u = r.sqrt();
    if phi * u >= 1.0 {
        return None;
    }
    let need = phi * (r - 1.0) / (u * (1.0 - phi * u));
    (100..=400u16).find(|d| r.powf(*d as f64 / 100.0 / (1.0 / phi - 1.0)) - 1.0 >= need)
}

const fn st(level: u128, milestone: u128) -> StackRow {
    StackRow { level, milestone, spread_bps: None, theta_bps: None }
}

const fn st_t(level: u128, milestone: u128, theta_bps: u16) -> StackRow {
    StackRow { level, milestone, spread_bps: None, theta_bps: Some(theta_bps) }
}

fn base(id: u8, name: &'static str) -> Row {
    Row {
        id,
        name,
        phi_bps: 1_000,
        w_bps: 2_500,
        bands: vec![300],
        theta_bps: 0,
        depth_x100: DEPTH_X100,
        climb_step_x100: STEP_PHI10_X100,
        spread_bps: 0,
        tail_bps: 4_000,
        psi_t_bps: 8_000,
        bonding_raise: 0,
        launch_cap: 0,
        stacks: vec![],
        class: MilestoneClass::Team,
        platform_ms_bps: 0,
        floor_ms_bps: 0,
        team_buy_bps: 10_000,
        team_slot_max_bps: 0,
        ck_bps: 0,
        fee_curve: None,
    }
}

pub const CK_TARGET_CIRC_BPS: u16 = 500;
pub const CK_TARGET_DEFAULT: u16 = CK_TARGET_CIRC_BPS;
pub const MOONSHOT_CK_TARGET: u16 = 1_280;

pub fn with_ck_target(row: &Row, ck_bps: u16) -> Row {
    Row { ck_bps, ..row.clone() }
}

pub fn moonshot() -> Row {
    Row {
        theta_bps: 2_682,
        tail_bps: 1_000,
        stacks: vec![
            st_t(75_000, 22, 9_000),
            st_t(250_000, 74, 9_000),
            st_t(450_000, 134, 9_000),
            st_t(500_000, 26, 9_000),
            st_t(1_000_000, 517, 9_000),
            st_t(2_500_000, 2_248, 9_000),
            st_t(5_000_000, 6_082, 9_000),
            st_t(9_000_000, 10_030, 9_000),
            StackRow { level: 12_000_000, milestone: 3_602_285, spread_bps: Some(3_219), theta_bps: None },
        ],
        ..moonshot_35()
    }
}

pub fn moonshot_35() -> Row {
    Row {
        phi_bps: MOONSHOT_PHI_BPS,
        climb_step_x100: STEP_PHI10_X100,
        depth_x100: r1_depth_x100(MOONSHOT_PHI_BPS, STEP_PHI10_X100).unwrap_or(400).max(DEPTH_X100),
        theta_bps: 3_393,
        spread_bps: 5_000,
        bonding_raise: 206,
        launch_cap: 50_000,
        tail_bps: 2_000,
        stacks: vec![
            st_t(75_000, 11, 9_000),
            st_t(250_000, 9, 9_000),
            st_t(450_000, 17, 9_000),
            st_t(500_000, 39, 9_000),
            st_t(1_000_000, 228, 9_000),
            st_t(2_500_000, 836, 9_000),
            st_t(5_000_000, 2_194, 9_000),
            st_t(9_000_000, 7_328, 9_000),
            st(20_000_000, 5_312_312),
        ],
        platform_ms_bps: 1_000,
        floor_ms_bps: 1_000,
        team_slot_max_bps: 6_000,
        ck_bps: MOONSHOT_CK_TARGET,
        fee_curve: fee_curve(MOONSHOT_FEES.0, MOONSHOT_FEES.1),
        ..base(3, "moonshot-10")
    }
}

pub fn moonshot_75k() -> Row {
    Row {
        phi_bps: 1_000,
        depth_x100: DEPTH_X100,
        theta_bps: 1_240,
        spread_bps: 10_000,
        tail_bps: 100,
        stacks: vec![
            st(75_000, 500),
            st(250_000, 8_000),
            st(450_000, 16_000),
            st(500_000, 50_000),
            st(1_000_000, 125_000),
            st(2_500_000, 200_000),
            st(5_000_000, 310_345),
            st(9_000_000, 1_550_014),
            st(20_000_000, 4_943_996),
        ],
        ..moonshot_35()
    }
}

pub const WAGMI_SPEC_MILESTONES: [u128; 1] = [11_550_000];
pub const WAGMI_END_USD: u128 = 177_730_000;
pub const WAGMI_THETA_OPTIONS: [(u16, u128); 4] = [(250, 1_000_000), (100, 1_000_000), (50, 1_000_000), (0, 1_000_000)];
pub const WAGMI_THETA_BPS: u16 = 250;
pub const WAGMI_MS_SCALE_PPM: u128 = match wagmi_ms_scale_ppm(WAGMI_THETA_BPS) {
    Some(k) => k,
    None => panic!("WAGMI_THETA_BPS is not a Q-100 option"),
};

pub const fn wagmi_ms_scale_ppm(theta_bps: u16) -> Option<u128> {
    let mut i = 0;
    while i < WAGMI_THETA_OPTIONS.len() {
        if WAGMI_THETA_OPTIONS[i].0 == theta_bps {
            return Some(WAGMI_THETA_OPTIONS[i].1);
        }
        i += 1;
    }
    None
}

pub fn wagmi_at(theta_bps: u16) -> Option<Row> {
    let k = wagmi_ms_scale_ppm(theta_bps)?;
    let mut r = wagmi_base();
    r.theta_bps = theta_bps;
    for (s, m) in r.stacks.iter_mut().zip(WAGMI_SPEC_MILESTONES) {
        s.milestone = m * k / 1_000_000;
    }
    Some(r)
}

pub fn wagmi() -> Row {
    wagmi_at(WAGMI_THETA_BPS).expect("WAGMI_THETA_BPS is a Q-100 option")
}

pub const STEP_WAGMI_X100: u16 = 109;

fn wagmi_base() -> Row {
    Row {
        phi_bps: 7_500,
        w_bps: 2_000,
        climb_step_x100: STEP_WAGMI_X100,
        tail_bps: 1_000,
        bonding_raise: 1_000,
        launch_cap: 10_000_000,
        stacks: vec![st(WAGMI_END_USD, WAGMI_SPEC_MILESTONES[0])],
        spread_bps: 144,
        class: MilestoneClass::Holder,
        platform_ms_bps: 5_000,
        floor_ms_bps: 5_000,
        ck_bps: CK_TARGET_DEFAULT,
        fee_curve: fee_curve(WAGMI_FEES.0, WAGMI_FEES.1),
        ..base(1, "wagmi-75")
    }
}

pub const WAGMI70_ID: u8 = 7;
pub const WAGMI70_PHI_BPS: u16 = 7_000;
pub const STEP_WAGMI70_X100: u16 = 111;
pub const WAGMI70_THETA_BPS: u16 = 9_000;
pub const WAGMI70_DEPTH_X100: u16 = 131;
pub const WAGMI70_END_USD: u128 = 99_010_000;
pub const WAGMI70_MILESTONE_USD: u128 = 2_074_000;
pub const WAGMI70_LAUNCH_CAP_USD: u128 = 8_250_000;
pub const WAGMI70_RAISE_USD: u128 = 1_000;
pub const WAGMI70_TAIL_BPS: u16 = 500;
pub const WAGMI70_FEE_TO_USD: u128 = 100_100_000;

pub fn wagmi70() -> Row {
    let mut r = Row {
        phi_bps: WAGMI70_PHI_BPS,
        climb_step_x100: STEP_WAGMI70_X100,
        depth_x100: WAGMI70_DEPTH_X100,
        theta_bps: WAGMI70_THETA_BPS,
        tail_bps: WAGMI70_TAIL_BPS,
        bonding_raise: WAGMI70_RAISE_USD,
        launch_cap: WAGMI70_LAUNCH_CAP_USD,
        stacks: vec![st(WAGMI70_END_USD, WAGMI70_MILESTONE_USD)],
        ..wagmi_base()
    };
    r.fee_curve = r.fee_curve.map(|c| FeeCurveRow { to_usd: WAGMI70_FEE_TO_USD, ..c });
    r.id = WAGMI70_ID;
    r.name = "wagmi-70";
    r
}

pub const WAGMI_SPEC_MILESTONES_BEFORE_FINAL: [u128; 6] = [18_000, 30_000, 60_000, 120_000, 300_000, 110_000_000];
pub fn wagmi_spec_before_final() -> Row {
    let levels = [20_000_000, 40_000_000, 60_000_000, 80_000_000, 100_000_000, 1_000_000_000];
    Row {
        phi_bps: 5_000,
        climb_step_x100: STEP_PHI50_X100,
        bonding_raise: 10_000,
        launch_cap: 10_000_000,
        stacks: levels.iter().zip(WAGMI_SPEC_MILESTONES_BEFORE_FINAL).map(|(l, m)| st(*l, m)).collect(),
        class: MilestoneClass::Holder,
        ck_bps: CK_TARGET_DEFAULT,
        ..base(1, "wagmi-75")
    }
}
pub fn wagmi_a139_before_final() -> Row {
    let mut r = wagmi_spec_before_final();
    r.theta_bps = 250;
    for s in &mut r.stacks {
        s.milestone = s.milestone * 992_700 / 1_000_000;
    }
    r
}

pub const FLOOR_GENESIS_PHI_BPS: u16 = 5_000;

pub fn floor_genesis() -> Row {
    let phi_bps = FLOOR_GENESIS_PHI_BPS;
    let band = |level, milestone| StackRow { level, milestone, spread_bps: Some(1_000), theta_bps: None };
    Row {
        phi_bps,
        climb_step_x100: STEP_PHI50_X100,
        depth_x100: r1_depth_x100(phi_bps, STEP_PHI50_X100).unwrap_or(400).max(DEPTH_X100),
        theta_bps: 1_000,
        spread_bps: 10_000,
        tail_bps: 200,
        bonding_raise: 2_000,
        launch_cap: 5_000_000,
        stacks: vec![
            band(20_000_000, 125_000),
            band(90_000_000, 1_125_000),
            band(500_000_000, 102_400_000),
        ],
        platform_ms_bps: 1_000,
        floor_ms_bps: 1_000,
        team_buy_bps: 0,
        team_slot_max_bps: 0,
        ck_bps: CK_TARGET_DEFAULT,
        fee_curve: fee_curve(FLOOR_GENESIS_FEES.0, FLOOR_GENESIS_FEES.1),
        ..base(4, "floor-genesis")
    }
}

pub fn floor_genesis_phi_study(phi_bps: u16) -> Row {
    Row {
        phi_bps,
        climb_step_x100: if phi_bps <= 1_000 { STEP_PHI10_X100 } else { STEP_PHI50_X100 },
        depth_x100: r1_depth_x100(phi_bps, if phi_bps <= 1_000 { STEP_PHI10_X100 } else { STEP_PHI50_X100 })
            .unwrap_or(400)
            .max(DEPTH_X100),
        bonding_raise: 20_000,
        launch_cap: 800_000,
        stacks: vec![
            st(1_000_000, 10_000),
            st(5_000_000, 50_000),
            st(10_000_000, 100_000),
            st(50_000_000, 500_000),
            st(100_000_000, 1_000_000),
            st(1_000_000_000, 10_000_000),
        ],
        team_buy_bps: 0,
        team_slot_max_bps: 0,
        ck_bps: CK_TARGET_DEFAULT,
        ..base(4, "floor-genesis")
    }
}

pub fn hodl() -> Row {
    Row {
        phi_bps: 3_000,
        climb_step_x100: STEP_PHI50_X100,
        depth_x100: 125,
        theta_bps: 0,
        spread_bps: 10_000,
        tail_bps: 200,
        launch_cap: 1_000_000,
        bonding_raise: 1_000,
        stacks: vec![
            st(1_000_000, 259),
            st(1_995_000, 2_895),
            st(3_979_000, 8_695),
            st(7_937_000, 37_283),
            st(15_832_000, 159_852),
            st(31_581_000, 685_439),
            st(62_996_000, 2_939_096),
            st(125_661_000, 12_602_712),
            StackRow { level: 250_660_000, milestone: 54_038_658, spread_bps: Some(9_962), theta_bps: None },
        ],
        class: MilestoneClass::Holder,
        platform_ms_bps: 1_000,
        floor_ms_bps: 1_000,
        team_slot_max_bps: 0,
        ck_bps: CK_TARGET_DEFAULT,
        fee_curve: fee_curve(HODL_FEES.0, HODL_FEES.1),
        ..base(6, "hodl")
    }
}

pub const CHAD_ID: u8 = 8;
pub const CHAD_PHI_BPS: u16 = 4_000;
pub const CHAD_CK_TARGET: u16 = 1_000;
pub const CHAD_THETA_BPS: u16 = 7_000;
pub const CHAD_LAST_THETA_BPS: u16 = 2_000;

pub fn chad() -> Row {
    Row {
        phi_bps: CHAD_PHI_BPS,
        climb_step_x100: STEP_PHI50_X100,
        depth_x100: DEPTH_X100,
        theta_bps: CHAD_THETA_BPS,
        spread_bps: 10_000,
        tail_bps: 100,
        bonding_raise: 1_000,
        launch_cap: 500_000,
        stacks: vec![
            st(500_000, 87),
            st(841_000, 523),
            st(1_414_000, 1_088),
            st(2_378_000, 3_597),
            st(4_000_000, 11_889),
            st(6_727_000, 39_309),
            st(11_314_000, 129_929),
            st(19_027_000, 429_545),
            StackRow { level: 32_000_000, milestone: 7_423_000, spread_bps: Some(3_219), theta_bps: Some(CHAD_LAST_THETA_BPS) },
        ],
        class: MilestoneClass::Team,
        platform_ms_bps: 1_000,
        floor_ms_bps: 1_000,
        team_buy_bps: 10_000,
        team_slot_max_bps: 6_000,
        ck_bps: CHAD_CK_TARGET,
        fee_curve: fee_curve(CHAD_FEES.0, CHAD_FEES.1),
        ..base(CHAD_ID, "chad")
    }
}

pub const WAGMI_GENESIS_CAP_USD: u128 = 75_530_000;
pub const WAGMI_GENESIS_KEEP_USD: u128 = 1_711_410;
pub const WAGMI_GENESIS_UNUSED_MAX: f64 = 1e-4;

pub fn wagmi_genesis_at(raise: u128, target: u128) -> Row {
    let mut r = Row {
        launch_cap: WAGMI_GENESIS_CAP_USD,
        bonding_raise: raise,
        team_buy_bps: 0,
        team_slot_max_bps: 0,
        ..wagmi()
    };
    r.id = 5;
    r.name = "wagmi-genesis";
    r.fee_curve = fee_curve(WAGMI_GENESIS_FEES.0, WAGMI_GENESIS_FEES.1);
    r.stacks[0].milestone = target;
    r
}

pub fn wagmi_genesis_target(raise: u128) -> u128 {
    let unused = |t: u128| crate::v2::ask::build(&wagmi_genesis_at(raise, t)).ok().map(|a| (a.unused_share, a.supply_excess, a.stacks[0].skipped));
    match unused(0) {
        Some((_, excess, skipped)) if excess <= 0.0 && !skipped => {}
        _ => return 0,
    }
    let (mut lo, mut hi) = (0u128, 1_000_000_000u128);
    while hi - lo > 1 {
        let m = (lo + hi) / 2;
        match unused(m) {
            Some((u, _, _)) if u > WAGMI_GENESIS_UNUSED_MAX => lo = m,
            _ => hi = m,
        }
    }
    lo / 1_000 * 1_000
}

pub fn wagmi_genesis(overflow: u128) -> Row {
    let raise = overflow.min(WAGMI_GENESIS_KEEP_USD);
    wagmi_genesis_at(raise, wagmi_genesis_target(raise))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ListedKind {
    Traded,
    Genesis,
}

#[derive(Clone, Copy, Debug)]
pub struct Listed {
    pub id: u8,
    pub golden_name: &'static str,
    pub label: &'static str,
    pub kind: ListedKind,
    pub row: fn() -> Row,
}

fn wagmi_genesis_10k() -> Row {
    wagmi_genesis(10_000)
}
fn wagmi_genesis_1m() -> Row {
    wagmi_genesis(1_000_000)
}
fn wagmi_genesis_30m() -> Row {
    wagmi_genesis(30_000_000)
}
fn wagmi_genesis_100m() -> Row {
    wagmi_genesis(100_000_000)
}

pub fn listed() -> Vec<Listed> {
    use ListedKind::*;
    vec![
        Listed { id: 1, golden_name: "wagmi", label: "wagmi", kind: Traded, row: wagmi },
        Listed { id: 3, golden_name: "moonshot", label: "moonshot", kind: Traded, row: moonshot },
        Listed { id: 4, golden_name: "floor_genesis", label: "floor_genesis", kind: Genesis, row: floor_genesis },
        Listed { id: 5, golden_name: "wagmi_genesis_10k", label: "wagmi_genesis_10k", kind: Genesis, row: wagmi_genesis_10k },
        Listed { id: 6, golden_name: "hodl", label: "hodl", kind: Traded, row: hodl },
        Listed { id: 7, golden_name: "wagmi_70", label: "wagmi_70", kind: Traded, row: wagmi70 },
        Listed { id: 8, golden_name: "chad", label: "chad", kind: Traded, row: chad },
    ]
}

pub fn traded() -> Vec<Listed> {
    listed().into_iter().filter(|l| l.kind == ListedKind::Traded).collect()
}

pub fn by_id(id: u8) -> Option<Listed> {
    listed().into_iter().find(|l| l.id == id)
}

pub fn genesis_variants() -> Vec<(&'static str, Row)> {
    vec![
        ("wagmi_genesis_10k", wagmi_genesis_10k()),
        ("wagmi_genesis_1m", wagmi_genesis_1m()),
        ("wagmi_genesis_30m", wagmi_genesis_30m()),
        ("wagmi_genesis_100m", wagmi_genesis_100m()),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::v2::ask::build;
    use crate::v2::feasibility::check;

    #[test]
    fn moonshot_is_the_built_row_and_feasible() {
        let r = moonshot();
        assert_eq!((r.id, r.name, r.theta_bps, r.spread_bps), (3, "moonshot-10", 2_682, 5_000));
        assert_eq!((r.phi_bps, r.climb_step_x100, r.depth_x100), (3_500, 150, 103));
        assert_eq!((r.launch_cap, r.bonding_raise, r.tail_bps, r.ck_bps), (50_000, 206, 1_000, 1_280));
        assert_eq!((r.platform_ms_bps, r.floor_ms_bps, r.team_slot_max_bps), (1_000, 1_000, 6_000));
        assert_eq!(r.team_buy_bps, 10_000);
        let want = [
            (75_000, 22, None, Some(9_000)),
            (250_000, 74, None, Some(9_000)),
            (450_000, 134, None, Some(9_000)),
            (500_000, 26, None, Some(9_000)),
            (1_000_000, 517, None, Some(9_000)),
            (2_500_000, 2_248, None, Some(9_000)),
            (5_000_000, 6_082, None, Some(9_000)),
            (9_000_000, 10_030, None, Some(9_000)),
            (12_000_000, 3_602_285, Some(3_219), None),
        ];
        assert_eq!(r.stacks.iter().map(|s| (s.level, s.milestone, s.spread_bps, s.theta_bps)).collect::<Vec<_>>(), want);
        r.validate().unwrap();
        let rep = check(&r);
        assert!(rep.ok, "{rep:?}");
        assert!((rep.sold - 0.899351319).abs() < 1e-6 && (rep.allowed - 0.90).abs() < 1e-9, "{rep:?}");
        assert_eq!(rep.room_top_level, Some(43_223_904));
        let a = build(&r).unwrap();
        assert!((a.tail_start / 14_999_707.894 - 1.0).abs() < 1e-6, "{}", a.tail_start);
        assert!((a.milestones_stacks / 3.621418e6 - 1.0).abs() < 1e-6, "{}", a.milestones_stacks);
        assert!((a.milestones_total() / 3.6277425e6 - 1.0).abs() < 1e-6, "{}", a.milestones_total());
        assert!((a.ck_at_tail / (0.10 * a.tail_start) - 1.0).abs() < 1e-3, "{}", a.ck_at_tail);
        assert!((a.f_end / a.tail_start - 0.35).abs() < 1e-4, "{}", a.f_end);
        assert_eq!(crate::v2::preset::from_design(&r).unwrap().n_ranges, 23);
    }

    #[test]
    fn moonshot_35_is_the_frozen_row_and_feasible() {
        let r = moonshot_35();
        assert_eq!((r.id, r.name, r.theta_bps, r.spread_bps), (3, "moonshot-10", 3_393, 5_000));
        assert_eq!((r.phi_bps, r.climb_step_x100, r.depth_x100), (3_500, 150, 103));
        assert_eq!((r.launch_cap, r.bonding_raise, r.tail_bps, r.ck_bps), (50_000, 206, 2_000, 1_280));
        assert_eq!((r.platform_ms_bps, r.floor_ms_bps, r.team_slot_max_bps), (1_000, 1_000, 6_000));
        let want = [
            (75_000, 11, Some(9_000)),
            (250_000, 9, Some(9_000)),
            (450_000, 17, Some(9_000)),
            (500_000, 39, Some(9_000)),
            (1_000_000, 228, Some(9_000)),
            (2_500_000, 836, Some(9_000)),
            (5_000_000, 2_194, Some(9_000)),
            (9_000_000, 7_328, Some(9_000)),
            (20_000_000, 5_312_312, None),
        ];
        assert_eq!(r.stacks.iter().map(|s| (s.level, s.milestone, s.theta_bps)).collect::<Vec<_>>(), want);
        assert!(r.stacks.iter().all(|s| s.spread_bps.is_none()));
        r.validate().unwrap();
        let rep = check(&r);
        assert!(rep.ok, "{rep:?}");
        assert!((rep.sold - 0.79999995).abs() < 1e-6 && (rep.allowed - 0.80).abs() < 1e-9, "{rep:?}");
        assert_eq!(rep.room_top_level, Some(53_069_882));
        let a = build(&r).unwrap();
        assert!((a.tail_start / 28_284_271.247 - 1.0).abs() < 1e-6, "{}", a.tail_start);
        assert!((a.milestones_stacks / 5.322974e6 - 1.0).abs() < 1e-6, "{}", a.milestones_stacks);
        assert!((a.milestones_total() / 5.322975e6 - 1.0).abs() < 1e-6, "{}", a.milestones_total());
        assert!((a.ck_at_tail / (0.10 * a.tail_start) - 1.0).abs() < 1e-3, "{}", a.ck_at_tail);
    }

    #[test]
    fn fees_ramp_from_graduation_to_the_tail() {
        let want: [(Row, [u32; 5], [u32; 5]); 7] = [
            (wagmi(), [10_000, 0, 2_000, 500, 1_000], [2_000, 0, 500, 100, 1_000]),
            (wagmi70(), [10_000, 0, 2_000, 500, 1_000], [2_000, 0, 500, 100, 1_000]),
            (chad(), [2_000, 9_000, 2_000, 500, 0], [1_000, 2_000, 500, 100, 0]),
            (hodl(), [2_000, 0, 2_000, 500, 9_000], [1_000, 0, 500, 100, 2_000]),
            (wagmi_genesis(1_000_000), [6_000, 0, 2_000, 500, 0], [6_000, 0, 500, 100, 0]),
            (moonshot(), [2_000, 9_000, 2_000, 500, 0], [1_000, 2_000, 500, 100, 0]),
            (floor_genesis(), [3_000, 0, 2_000, 0, 0], [2_000, 0, 500, 0, 0]),
        ];
        for (r, start, end) in want {
            let v = crate::v2::preset::from_design(&r).unwrap();
            assert_eq!((v.fee_start_ppm, v.fee_ppm), (start, end), "{}", r.name);
            let usd = |rel: u64| (rel as f64 / crate::v2::preset::FEE_REL_ONE as f64).powi(2) * r.launch_cap as f64;
            assert!((usd(v.fee_a_rel) / r.launch_cap as f64 - 1.0).abs() < 1e-6, "{}: {}", r.name, usd(v.fee_a_rel));
            let to = if r.id == WAGMI70_ID { WAGMI70_FEE_TO_USD as f64 } else { build(&r).unwrap().tail_start };
            assert!((usd(v.fee_b_rel) / to - 1.0).abs() < 1e-6, "{}: {}", r.name, usd(v.fee_b_rel));
            let ok = if matches!(r.id, 4 | 5) { crate::v2::preset::spec_ok_genesis(&v) } else { crate::v2::preset::spec_ok(&v) };
            assert!(ok.is_ok(), "{}", r.name);
        }
    }

    #[test]
    fn hodl_is_the_built_row_and_feasible() {
        let r = hodl();
        assert_eq!((r.id, r.name, r.phi_bps, r.climb_step_x100, r.depth_x100, r.class), (6, "hodl", 3_000, 120, 125, MilestoneClass::Holder));
        assert_eq!((r.launch_cap, r.bonding_raise, r.team_buy_bps, r.team_slot_max_bps), (1_000_000, 1_000, 10_000, 0));
        assert_eq!((r.theta_bps, r.spread_bps, r.tail_bps, r.platform_ms_bps, r.floor_ms_bps), (0, 10_000, 200, 1_000, 1_000));
        assert_eq!(r.ck_bps, CK_TARGET_DEFAULT);
        assert_eq!(r.fee_curve, fee_curve(HODL_FEES.0, HODL_FEES.1));
        let want = [
            (1_000_000, 259),
            (1_995_000, 2_895),
            (3_979_000, 8_695),
            (7_937_000, 37_283),
            (15_832_000, 159_852),
            (31_581_000, 685_439),
            (62_996_000, 2_939_096),
            (125_661_000, 12_602_712),
            (250_660_000, 54_038_658),
        ];
        assert_eq!(r.stacks.iter().map(|s| (s.level, s.milestone)).collect::<Vec<_>>(), want);
        assert_eq!(r.stacks.iter().map(|s| s.spread_bps).collect::<Vec<_>>(), [None, None, None, None, None, None, None, None, Some(9_962)]);
        assert!(r.stacks.iter().all(|s| s.theta_bps.is_none()));
        assert_eq!(r.stacks.len(), MAX_STACKS);
        r.validate().unwrap();
        let rep = check(&r);
        assert!(rep.ok, "{rep:?}");
        assert!((rep.sold - 0.728766).abs() < 1e-6 && (rep.allowed - 0.98).abs() < 1e-12, "{rep:?}");
        let a = build(&r).unwrap();
        assert_eq!(a.segs.len(), 12);
        assert!((a.milestones_stacks / 70.474889e6 - 1.0).abs() < 1e-9, "{}", a.milestones_stacks);
        assert!((a.tail_start / 500.001281e6 - 1.0).abs() < 1e-8, "{}", a.tail_start);
        assert!((a.floor_at_tail / 147.000377e6 - 1.0).abs() < 1e-6, "{}", a.floor_at_tail);
        let running = [259.0, 3_154.0, 11_849.0, 49_132.0, 208_984.0, 894_423.0, 3_833_519.0, 16_436_231.0, 70_474_889.0];
        for (s, want) in a.stacks.iter().zip(running) {
            assert!((s.milestone_running / want - 1.0).abs() < 1e-9 && s.short < 0.5, "{}: {} short {}", s.level, s.milestone_running, s.short);
        }
        let k = crate::v2::ask::build_keeping_targets(&r).unwrap();
        assert!(k.supply_after_stacks <= 0.98 && k.supply_after_stacks > 0.98 - 1e-6, "{}", k.supply_after_stacks);
        assert!((k.milestones_total() / 70.475e6 - 1.0).abs() < 1e-5, "{}", k.milestones_total());
        assert!((k.ck_at_tail / 24.5e6 - 1.0).abs() < 1e-4, "{}", k.ck_at_tail);
        for s in &k.stacks[2..] {
            assert!((s.milestone / s.money_in - 0.291).abs() < 0.001, "{}: {}", s.level, s.milestone / s.money_in);
        }
        let mut more = r.clone();
        more.stacks[8].milestone += 1_000;
        assert!(crate::v2::ask::build_keeping_targets(&more).unwrap().supply_after_stacks > 0.98);
        let v = crate::v2::preset::from_design(&r).unwrap();
        assert_eq!(v.n_ranges, 12);
        assert_eq!(crate::v2::preset::spec_ok(&v), Ok(()));
    }

    #[test]
    fn floor_genesis_is_the_built_row_and_feasible() {
        let r = floor_genesis();
        assert_eq!((r.id, r.name, r.phi_bps, r.climb_step_x100), (4, "floor-genesis", 5_000, 120));
        assert_eq!(r.depth_x100, r1_depth_x100(5_000, 120).unwrap().max(DEPTH_X100));
        assert_eq!((r.launch_cap, r.bonding_raise, r.team_buy_bps, r.team_slot_max_bps), (5_000_000, 2_000, 0, 0));
        assert_eq!((r.theta_bps, r.spread_bps, r.tail_bps, r.class), (1_000, 10_000, 200, MilestoneClass::Team));
        assert_eq!((r.platform_ms_bps, r.floor_ms_bps, r.ck_bps), (1_000, 1_000, 500));
        let want = [(20_000_000, 125_000), (90_000_000, 1_125_000), (500_000_000, 102_400_000)];
        assert_eq!(r.stacks.iter().map(|s| (s.level, s.milestone)).collect::<Vec<_>>(), want);
        assert!(r.stacks.iter().all(|s| s.spread_bps == Some(1_000)));
        r.validate().unwrap();
        let rep = check(&r);
        assert!(rep.ok, "{rep:?}");
        let mut more = r.clone();
        more.stacks[2].milestone += 1_100_000;
        assert!(!check(&more).ok);
        assert!((rep.allowed - 0.98).abs() < 1e-12 && (rep.sold - 0.975240).abs() < 1e-5, "{rep:?}");
        assert_eq!(rep.room_top_level, Some(529_186_122));
        let a = build(&r).unwrap();
        assert_eq!(a.segs.len(), 31);
        assert!((a.milestones_stacks / 103.65e6 - 1.0).abs() < 1e-9, "{}", a.milestones_stacks);
        assert!((a.milestones_total() / 104.925461e6 - 1.0).abs() < 1e-6, "{}", a.milestones_total());
        assert!((a.unused_share - 0.004760).abs() < 1e-6, "{}", a.unused_share);
        assert!((a.tail_start / 535.886731e6 - 1.0).abs() < 1e-8, "{}", a.tail_start);
        assert!((a.floor_at_tail / 262.584498e6 - 1.0).abs() < 1e-6, "{}", a.floor_at_tail);
        for (s, want) in a.stacks.iter().zip([125e3, 1.25e6, 103.65e6]) {
            assert!((s.milestone_running / want - 1.0).abs() < 1e-12, "{}: {}", s.level, s.milestone_running);
        }
        let (mut f, mut x) = (0.0, 0.0);
        for g in a.segs.iter().filter(|g| g.kind != crate::v2::ask::Kind::Tail) {
            f += g.to_floor;
            x += g.tokens;
            assert!(f / (x * g.b) >= 0.5 - 1e-9, "floor ÷ price at {}: {}", g.b, f / (x * g.b));
        }
        let v = crate::v2::preset::from_design(&r).unwrap();
        assert_eq!(crate::v2::preset::spec_ok(&v), Ok(()));
    }

    #[test]
    fn wagmi_is_the_built_row_and_feasible() {
        let r = wagmi();
        assert_eq!((r.id, r.name, r.theta_bps, r.spread_bps), (1, "wagmi-75", WAGMI_THETA_BPS, 144));
        assert_eq!((r.phi_bps, r.w_bps, r.climb_step_x100, r.depth_x100), (7_500, 2_000, 109, DEPTH_X100));
        assert_eq!((r.launch_cap, r.bonding_raise, r.tail_bps), (10_000_000, 1_000, 1_000));
        assert_eq!((r.class, r.platform_ms_bps, r.floor_ms_bps), (MilestoneClass::Holder, 5_000, 5_000));
        assert_eq!(r.stacks, vec![st(177_730_000, 11_550_000)]);
        assert_eq!(r.fee_curve, fee_curve(WAGMI_FEES.0, WAGMI_FEES.1));
        assert_eq!(r.ck_bps, 500);
        r.validate().unwrap();
        let rep = check(&r);
        assert!(rep.ok, "{rep:?}");
        assert!((rep.sold - 0.899965).abs() < 0.0001 && (rep.allowed - 0.9).abs() < 1e-9, "{rep:?}");
        assert_eq!(rep.room_top_level, Some(177_733_831));
        let mut up = r.clone();
        up.stacks[0].level += 10_000;
        assert!(!check(&up).ok, "the $177.73M level is the highest $10K step that fits");
        let a = build(&r).unwrap();
        assert_eq!(a.segs.len(), 38);
        assert!((a.tail_start / 179.512863e6 - 1.0).abs() < 1e-8, "{}", a.tail_start);
        assert!((a.milestones_stacks / 11.55e6 - 1.0).abs() < 1e-9, "{}", a.milestones_stacks);
        assert!((a.milestones_total() / 11.5516e6 - 1.0).abs() < 0.001, "{}", a.milestones_total());
        assert!(a.unused_share < 1e-4, "{}", a.unused_share);
        let v = crate::v2::preset::from_design(&r).unwrap();
        assert_eq!(crate::v2::preset::spec_ok(&v), Ok(()));
    }

    #[test]
    fn wagmi70_is_the_built_row_and_feasible() {
        let r = wagmi70();
        assert_eq!((r.id, r.name, r.theta_bps, r.spread_bps), (7, "wagmi-70", 9_000, 144));
        assert_eq!((r.phi_bps, r.w_bps, r.climb_step_x100, r.depth_x100), (7_000, 2_000, 111, 131));
        assert!(r1_depth_x100(7_000, 111).unwrap() <= 131);
        assert_eq!((r.launch_cap, r.bonding_raise, r.tail_bps), (8_250_000, 1_000, 500));
        let w = wagmi();
        assert_eq!(r.ck_bps, w.ck_bps);
        assert_eq!((r.class, r.platform_ms_bps, r.floor_ms_bps), (w.class, w.platform_ms_bps, w.floor_ms_bps));
        assert_eq!(r.fee_curve, w.fee_curve.map(|c| FeeCurveRow { to_usd: WAGMI70_FEE_TO_USD, ..c }));
        assert_eq!(r.stacks, vec![st(99_010_000, 2_074_000)]);
        r.validate().unwrap();
        let rep = check(&r);
        assert!(rep.ok, "{rep:?}");
        println!("wagmi70 rep {rep:?}");
        assert!((rep.sold - 0.949860).abs() < 1e-5 && (rep.allowed - 0.95).abs() < 1e-9, "{rep:?}");
        let mut up = r.clone();
        up.stacks[0].milestone += 1_000;
        assert!(!check(&up).ok, "$1K more at $99.01M does not fit (the Stack is the most that fits)");
        let a = build(&r).unwrap();
        assert!((a.tail_start / 100.0e6 - 1.0).abs() < 1e-4, "{}", a.tail_start);
        assert_eq!(a.segs.len(), 28);
        assert!(a.milestones_total() / 2.0 >= 1.0e6, "≥ $1M each to Platform and $FLOOR: {}", a.milestones_total());
        assert!((a.f_end / a.tail_start - 0.7).abs() < 1e-6);
        assert!(a.ck_at_tail / a.tail_start > 0.05, "C + K ends over its 5 % target");
        let v = crate::v2::preset::from_design(&r).unwrap();
        assert_eq!(crate::v2::preset::spec_ok(&v), Ok(()));
        let caps: Vec<u32> = v.ranges[..v.n_ranges as usize].iter().filter(|g| g.ms_cap_ppm > 0).map(|g| g.ms_cap_ppm).collect();
        println!("wagmi70: {} ranges ({} segs), band caps {caps:?}, tail {} ck {} ms {} stacks {}", v.n_ranges, a.segs.len(), a.tail_start, a.ck_at_tail, a.milestones_total(), a.milestones_stacks);
        assert!(!caps.is_empty());
    }

    #[test]
    fn chad_is_the_built_row_and_feasible() {
        let r = chad();
        assert_eq!((r.id, r.name, r.phi_bps, r.climb_step_x100, r.depth_x100, r.class), (8, "chad", 4_000, 120, DEPTH_X100, MilestoneClass::Team));
        assert_eq!(r1_depth_x100(4_000, 120), Some(DEPTH_X100));
        assert_eq!((r.launch_cap, r.bonding_raise, r.team_buy_bps, r.team_slot_max_bps), (500_000, 1_000, 10_000, 6_000));
        assert_eq!((r.theta_bps, r.spread_bps, r.tail_bps, r.platform_ms_bps, r.floor_ms_bps), (7_000, 10_000, 100, 1_000, 1_000));
        assert_eq!((r.ck_bps, r.w_bps, r.bands.clone(), r.psi_t_bps), (1_000, 2_500, vec![300], 8_000));
        assert_eq!(r.fee_curve, fee_curve(CHAD_FEES.0, CHAD_FEES.1));
        let want = [
            (500_000, 87),
            (841_000, 523),
            (1_414_000, 1_088),
            (2_378_000, 3_597),
            (4_000_000, 11_889),
            (6_727_000, 39_309),
            (11_314_000, 129_929),
            (19_027_000, 429_545),
            (32_000_000, 7_423_000),
        ];
        assert_eq!(r.stacks.iter().map(|s| (s.level, s.milestone)).collect::<Vec<_>>(), want);
        let mut spreads = [None; 9];
        spreads[8] = Some(3_219);
        assert_eq!(r.stacks.iter().map(|s| s.spread_bps).collect::<Vec<_>>(), spreads);
        let mut thetas = [None; 9];
        thetas[8] = Some(2_000);
        assert_eq!(r.stacks.iter().map(|s| s.theta_bps).collect::<Vec<_>>(), thetas);
        assert_eq!(r.stacks.len(), MAX_STACKS);
        r.validate().unwrap();
        let rep = check(&r);
        assert!(rep.ok, "{rep:?}");
        let mut more = r.clone();
        more.stacks[8].milestone += 1_000;
        assert!(!check(&more).ok);
        let mut th = r.clone();
        th.stacks[8].theta_bps = Some(CHAD_LAST_THETA_BPS + 1);
        assert!(!check(&th).ok);
        th.stacks[8].theta_bps = None;
        assert!(!check(&th).ok);
        assert!((rep.sold - 0.9899717).abs() < 1e-6 && (rep.allowed - 0.99).abs() < 1e-12, "{rep:?}");
        assert_eq!(rep.room_top_level, Some(50_790_775));
        let a = build(&r).unwrap();
        assert_eq!(a.segs.len(), 12);
        assert!((a.milestones_stacks / 8.038967e6 - 1.0).abs() < 1e-9, "{}", a.milestones_stacks);
        assert!((a.milestones_total() / 8.0396464e6 - 1.0).abs() < 1e-6, "{}", a.milestones_total());
        assert!(a.unused_share < 1e-4, "{}", a.unused_share);
        assert!((a.tail_start / 39.999221e6 - 1.0).abs() < 1e-8, "{}", a.tail_start);
        assert!((a.ck_at_tail / 3.293006e6 - 1.0).abs() < 1e-6, "{}", a.ck_at_tail);
        assert!((a.floor_at_tail / 15.839692e6 - 1.0).abs() < 1e-6, "{}", a.floor_at_tail);
        let supply = [0.00395, 0.00777, 0.01527, 0.03003, 0.05902, 0.11603, 0.22805, 0.44828, 0.98997];
        let running = [87.0, 610.0, 1_698.0, 5_295.0, 17_184.0, 56_493.0, 186_422.0, 615_967.0, 8_038_967.0];
        for ((s, sup), run) in a.stacks.iter().zip(supply).zip(running) {
            assert!((s.supply_after - sup).abs() < 1e-5, "{}: supply {}", s.level, s.supply_after);
            assert!((s.milestone_running / run - 1.0).abs() < 1e-9 && s.short < 0.5, "{}: {} short {}", s.level, s.milestone_running, s.short);
        }
        let v = crate::v2::preset::from_design(&r).unwrap();
        assert_eq!(v.n_ranges, 12);
        assert_eq!(crate::v2::preset::spec_ok(&v), Ok(()));
        let range_thetas: Vec<u16> = v.ranges[..12].iter().map(|g| g.theta_bps).collect();
        assert_eq!(range_thetas, [0, 7_000, 7_000, 7_000, 7_000, 7_000, 7_000, 7_000, 7_000, 2_000, 0, 10_000]);
    }

    fn shipped() -> Vec<Row> {
        listed().iter().map(|l| (l.row)()).chain(genesis_variants().into_iter().skip(1).map(|(_, r)| r)).collect()
    }

    #[test]
    fn the_listed_ids_are_append_only() {
        let ids = |v: Vec<Listed>| v.iter().map(|l| l.id).collect::<Vec<_>>();
        assert_eq!(ids(listed()), [1, 3, 4, 5, 6, 7, 8]);
        assert_eq!(ids(traded()), [1, 3, 6, 7, 8]);
        for l in listed() {
            assert_eq!((l.row)().id, l.id, "{}", l.golden_name);
            assert_eq!(by_id(l.id).unwrap().golden_name, l.golden_name);
        }
        assert!(by_id(2).is_none() && by_id(0).is_none());
        assert_eq!(by_id(5).unwrap().golden_name, "wagmi_genesis_10k");
        let g: Vec<_> = genesis_variants().into_iter().map(|(n, r)| (n, r.id)).collect();
        assert_eq!(g, [("wagmi_genesis_10k", 5), ("wagmi_genesis_1m", 5), ("wagmi_genesis_30m", 5), ("wagmi_genesis_100m", 5)]);
    }

    #[test]
    fn a_stack_theta_equal_to_the_rows_changes_nothing() {
        for r in shipped() {
            let mut same = r.clone();
            for s in same.stacks.iter_mut() {
                s.theta_bps = Some(s.theta_bps.unwrap_or(r.theta_bps));
            }
            if same == r {
                continue;
            }
            assert_eq!(format!("{:?}", build(&same).unwrap()), format!("{:?}", build(&r).unwrap()), "{}", r.name);
            assert_eq!(crate::v2::preset::from_design(&same).unwrap(), crate::v2::preset::from_design(&r).unwrap(), "{}", r.name);
        }
        let mut a = chad();
        let mut b = chad();
        a.stacks[8].theta_bps = None;
        a.theta_bps = CHAD_LAST_THETA_BPS;
        for s in a.stacks[..8].iter_mut() {
            s.theta_bps = Some(CHAD_THETA_BPS);
        }
        b.theta_bps = CHAD_LAST_THETA_BPS;
        for s in b.stacks.iter_mut() {
            s.theta_bps = Some(s.theta_bps.unwrap_or(CHAD_THETA_BPS));
        }
        assert_eq!(format!("{:?}", build(&a).unwrap()), format!("{:?}", build(&chad()).unwrap()));
        assert_eq!(format!("{:?}", build(&b).unwrap()), format!("{:?}", build(&chad()).unwrap()));
    }

    #[test]
    fn a_stack_theta_acts_on_its_own_stack_only() {
        let r = chad();
        let mut flat = r.clone();
        flat.stacks[8].theta_bps = None;
        flat.stacks[8].milestone = 1_000_000;
        let (a, b) = (build(&r).unwrap(), build(&flat).unwrap());
        let first = |x: &crate::v2::ask::Ask| x.segs.iter().filter(|s| s.stack < 8).map(|s| format!("{s:?}")).collect::<Vec<_>>();
        assert_eq!(first(&a), first(&b));
        assert!(!first(&a).is_empty());
        for i in 0..8 {
            assert_eq!(format!("{:?}", a.stacks[i]), format!("{:?}", b.stacks[i]), "Stack {i}");
        }
    }

    #[test]
    fn a_stack_theta_is_bounded_and_full_leaves_no_milestone() {
        let mut r = moonshot();
        r.stacks[3].theta_bps = Some(10_001);
        assert_eq!(r.validate(), Err(V2Error::RowInvalid));
        r.stacks[3].theta_bps = Some(10_000);
        r.validate().unwrap();
        assert_eq!(build(&r).unwrap_err(), V2Error::TargetUnreachable(3));
        assert!(check(&r).violations.contains(&crate::v2::feasibility::Violation::TargetUnreachable { stack: 3 }));
    }
}
