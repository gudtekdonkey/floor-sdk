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
    pub holder_ms_bps: u16,
    pub team_buy_bps: u16,
    pub team_slot_max_bps: u16,
    pub ck_bps: u16,
    pub fee_curve: Option<FeeCurveRow>,
    pub ts_platform_ppm: u16,
    pub ts_floor_ppm: u16,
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
const MOONSHOT_FEES: ([u32; 5], [u32; 5]) = ([2_000, 9_000, 2_000, 500, 0], [1_000, 2_000, 500, 100, 0]);
const CHAD_FEES: ([u32; 5], [u32; 5]) = ([2_000, 9_000, 2_000, 500, 0], [1_000, 2_000, 500, 100, 0]);
pub const MOONSHOT_FEES_1214: ([u32; 5], [u32; 5]) = ([2_000, 7_000, 2_000, 500, 2_000], [1_000, 1_556, 500, 100, 444]);
pub const CHAD_FEES_1214: ([u32; 5], [u32; 5]) = ([2_000, 7_000, 2_000, 500, 2_000], [1_000, 1_556, 500, 100, 444]);
pub const FLOOR_GENESIS_FEES_1030: ([u32; 5], [u32; 5]) = ([3_000, 0, 2_000, 0, 0], [2_000, 0, 500, 0, 0]);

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
            || self.platform_ms_bps as u32 + self.floor_ms_bps as u32 + self.holder_ms_bps as u32 > 10_000
            || (self.holder_ms_bps > 0 && self.class != MilestoneClass::Team)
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
pub const MOONSHOT_PHI_BPS: u16 = 2_500;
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
        holder_ms_bps: 0,
        team_buy_bps: 10_000,
        team_slot_max_bps: 0,
        ck_bps: 0,
        fee_curve: None,
        ts_platform_ppm: 0,
        ts_floor_ppm: 0,
    }
}

pub const TEAM_ROW_HOLDER_MS_BPS: u16 = 1_500;
pub const MOONSHOT_LAUNCH_CAP_USD: u128 = 100_000;

pub const CK_TARGET_CIRC_BPS: u16 = 500;
pub const CK_TARGET_DEFAULT: u16 = CK_TARGET_CIRC_BPS;
pub const MOONSHOT_CK_TARGET: u16 = 700;
pub const MOONSHOT_THETA_BPS: u16 = 1_709;
pub const MOONSHOT_LAST_THETA_BPS: u16 = 2_291;

pub fn with_ck_target(row: &Row, ck_bps: u16) -> Row {
    Row { ck_bps, ..row.clone() }
}

pub fn moonshot_1213() -> Row {
    Row {
        phi_bps: MOONSHOT_PHI_BPS,
        depth_x100: r1_depth_x100(MOONSHOT_PHI_BPS, STEP_PHI10_X100).unwrap_or(400).max(DEPTH_X100),
        theta_bps: MOONSHOT_LAST_THETA_BPS,
        spread_bps: 10_000,
        tail_bps: 200,
        ck_bps: MOONSHOT_CK_TARGET,
        stacks: vec![
            StackRow { level: 250_000, milestone: 0, spread_bps: Some(0), theta_bps: Some(MOONSHOT_THETA_BPS) },
            StackRow { level: 500_000, milestone: 0, spread_bps: Some(0), theta_bps: Some(MOONSHOT_THETA_BPS) },
            st_t(750_000, 32_462, MOONSHOT_THETA_BPS),
            st_t(1_500_000, 73_509, MOONSHOT_THETA_BPS),
            st_t(2_500_000, 155_935, MOONSHOT_THETA_BPS),
            st_t(4_750_000, 339_090, MOONSHOT_THETA_BPS),
            st_t(8_500_000, 730_396, MOONSHOT_THETA_BPS),
            st_t(15_500_000, 1_038_787, MOONSHOT_THETA_BPS),
            StackRow { level: 24_000_000, milestone: 1_095_434, spread_bps: Some(3_219), theta_bps: None },
        ],
        ..moonshot_15m()
    }
}

pub const MOONSHOT_ROW_LAUNCH_CAP_USD: u128 = 100_000;
pub const MOONSHOT_ROW_RAISE_USD: u128 = 200;
pub const MOONSHOT_ROW_STEP_X100: u16 = 120;
pub const MOONSHOT_ROW_STACKS: [(u128, u128); 9] = [
    (150_000, 51),
    (240_000, 210),
    (360_000, 712),
    (550_000, 2_541),
    (840_000, 9_057),
    (1_300_000, 33_574),
    (2_000_000, 122_256),
    (3_100_000, 455_267),
    (4_800_000, 1_690_073),
];

pub fn moonshot() -> Row {
    let m = moonshot_1214();
    let n = MOONSHOT_ROW_STACKS.len();
    Row {
        launch_cap: MOONSHOT_ROW_LAUNCH_CAP_USD,
        bonding_raise: MOONSHOT_ROW_RAISE_USD,
        climb_step_x100: MOONSHOT_ROW_STEP_X100,
        depth_x100: r1_depth_x100(m.phi_bps, MOONSHOT_ROW_STEP_X100).unwrap_or(400).max(DEPTH_X100),
        ts_platform_ppm: 43_554,
        ts_floor_ppm: 43_554,
        stacks: MOONSHOT_ROW_STACKS
            .iter()
            .enumerate()
            .map(|(i, &(level, milestone))| if i + 1 == n { StackRow { level, milestone, spread_bps: Some(10_000), theta_bps: None } } else { st(level, milestone) })
            .collect(),
        ..m
    }
}

pub fn moonshot_1214() -> Row {
    let m = moonshot_1213();
    Row {
        ts_platform_ppm: 33_482,
        ts_floor_ppm: 33_482,
        id: m.id,
        name: m.name,
        phi_bps: MOONSHOT_PHI_BPS,
        launch_cap: MOONSHOT_LAUNCH_CAP_USD,
        bonding_raise: m.bonding_raise,
        tail_bps: m.tail_bps,
        stacks: vec![
            st(100_000, 63),
            st(250_000, 717),
            st(500_000, 2_157),
            st(1_000_000, 9_250),
            st(2_500_000, 39_662),
            st(5_000_000, 170_071),
            st(10_000_000, 729_254),
            st(25_000_000, 3_127_014),
            StackRow { level: 50_000_000, milestone: 13_408_199, spread_bps: Some(10_000), theta_bps: None },
        ],
        class: MilestoneClass::Team,
        platform_ms_bps: m.platform_ms_bps,
        floor_ms_bps: m.floor_ms_bps,
        team_buy_bps: m.team_buy_bps,
        team_slot_max_bps: m.team_slot_max_bps,
        holder_ms_bps: TEAM_ROW_HOLDER_MS_BPS,
        fee_curve: fee_curve(MOONSHOT_FEES_1214.0, MOONSHOT_FEES_1214.1),
        ..hodl_1218()
    }
}

pub fn moonshot_15m() -> Row {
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
        phi_bps: 3_500,
        climb_step_x100: STEP_PHI10_X100,
        depth_x100: r1_depth_x100(3_500, STEP_PHI10_X100).unwrap_or(400).max(DEPTH_X100),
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
        ck_bps: 1_280,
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
    None => panic!("WAGMI_THETA_BPS is not a listed option"),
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
    wagmi_at(WAGMI_THETA_BPS).expect("WAGMI_THETA_BPS is a listed option")
}

pub const STEP_WAGMI_X100: u16 = 109;

fn wagmi_base() -> Row {
    Row {
        ts_platform_ppm: 14_953,
        ts_floor_ppm: 14_953,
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
pub const WAGMI70_PHI_BPS: u16 = 5_100;
pub const STEP_WAGMI70_X100: u16 = 111;
pub const WAGMI70_THETA_BPS: u16 = 8_000;
pub const WAGMI70_DEPTH_X100: u16 = 128;
pub const WAGMI70_STACKS: [(u128, u128); 4] = [(50_000_000, 514_000), (60_000_000, 612_000), (70_000_000, 728_000), (84_000_000, 866_000)];
pub const WAGMI70_LAST_SPREAD_BPS: u16 = 2_515;
pub const WAGMI70_LAUNCH_CAP_USD: u128 = 1_000_000;
pub const WAGMI70_RAISE_USD: u128 = 1_000;
pub const WAGMI70_TAIL_BPS: u16 = 500;
pub const WAGMI70_CK_BPS: u16 = 800;
pub const WAGMI70_FEE_TO_USD: u128 = 100_100_000;

pub fn wagmi70() -> Row {
    let mut r = Row {
        ts_platform_ppm: 21_493,
        ts_floor_ppm: 21_493,
        phi_bps: WAGMI70_PHI_BPS,
        climb_step_x100: STEP_WAGMI70_X100,
        depth_x100: WAGMI70_DEPTH_X100,
        theta_bps: WAGMI70_THETA_BPS,
        tail_bps: WAGMI70_TAIL_BPS,
        bonding_raise: WAGMI70_RAISE_USD,
        launch_cap: WAGMI70_LAUNCH_CAP_USD,
        stacks: WAGMI70_STACKS
            .iter()
            .enumerate()
            .map(|(i, &(l, m))| StackRow { spread_bps: (i + 1 == WAGMI70_STACKS.len()).then_some(WAGMI70_LAST_SPREAD_BPS), ..st(l, m) })
            .collect(),
        spread_bps: 10_000,
        ck_bps: WAGMI70_CK_BPS,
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

pub const FLOOR_GENESIS_PHI_BPS: u16 = 3_000;
pub const FLOOR_GENESIS_RAISE_USD: u128 = 10_000;
pub const FLOOR_GENESIS_CAP_USD: u128 = 10_000_000;
pub const FLOOR_GENESIS_FEES: ([u32; 5], [u32; 5]) = ([2_000, 7_000, 2_000, 500, 2_000], [1_000, 1_556, 500, 100, 444]);
pub const FLOOR_GENESIS_HOLDER_MS_BPS: u16 = TEAM_ROW_HOLDER_MS_BPS;

pub fn floor_genesis() -> Row {
    Row {
        ts_platform_ppm: 25_683,
        ts_floor_ppm: 25_683,
        phi_bps: FLOOR_GENESIS_PHI_BPS,
        climb_step_x100: STEP_PHI50_X100,
        depth_x100: 125,
        theta_bps: 1_689,
        spread_bps: 10_000,
        tail_bps: 200,
        bonding_raise: FLOOR_GENESIS_RAISE_USD,
        launch_cap: FLOOR_GENESIS_CAP_USD,
        stacks: vec![
            st(10_000_000, 71_271),
            st(25_000_000, 305_582),
            st(50_000_000, 1_310_325),
            st(100_000_000, 5_618_549),
            st(250_000_000, 24_092_090),
            StackRow { level: 500_000_000, milestone: 103_303_505, spread_bps: Some(10_000), theta_bps: None },
        ],
        class: MilestoneClass::Team,
        platform_ms_bps: 1_000,
        floor_ms_bps: 1_000,
        holder_ms_bps: 0,
        team_buy_bps: 0,
        team_slot_max_bps: 6_000,
        ck_bps: 600,
        fee_curve: fee_curve(FLOOR_GENESIS_FEES.0, FLOOR_GENESIS_FEES.1),
        ..base(4, "floor-genesis")
    }
}

pub const FLOOR_GENESIS_1030_PHI_BPS: u16 = 5_000;

pub fn floor_genesis_1030() -> Row {
    let phi_bps = FLOOR_GENESIS_1030_PHI_BPS;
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
        fee_curve: fee_curve(FLOOR_GENESIS_FEES_1030.0, FLOOR_GENESIS_FEES_1030.1),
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

pub const HODL_CK_TARGET: u16 = 600;
pub const HODL_THETA_BPS: u16 = 1_689;

pub fn hodl_1218() -> Row {
    Row {
        ts_platform_ppm: 22_840,
        ts_floor_ppm: 22_840,
        phi_bps: 3_000,
        climb_step_x100: STEP_PHI50_X100,
        depth_x100: 125,
        theta_bps: HODL_THETA_BPS,
        spread_bps: 10_000,
        tail_bps: 200,
        launch_cap: 1_000_000,
        bonding_raise: 1_000,
        stacks: vec![
            st(1_000_000, 494),
            st(2_500_000, 5_533),
            st(5_000_000, 16_621),
            st(10_000_000, 71_271),
            st(25_000_000, 305_582),
            st(50_000_000, 1_310_325),
            st(100_000_000, 5_618_549),
            st(250_000_000, 24_092_090),
            StackRow { level: 500_000_000, milestone: 103_303_505, spread_bps: Some(10_000), theta_bps: None },
        ],
        class: MilestoneClass::Holder,
        platform_ms_bps: 1_000,
        floor_ms_bps: 1_000,
        team_slot_max_bps: 0,
        ck_bps: HODL_CK_TARGET,
        fee_curve: fee_curve(HODL_FEES.0, HODL_FEES.1),
        ..base(6, "hodl")
    }
}

pub const HODL_STACKS_090: [(u128, u128); 9] = [
    (2_000_000, 2_020),
    (4_000_000, 8_087),
    (8_000_000, 32_349),
    (16_000_000, 129_401),
    (32_000_000, 517_609),
    (63_000_000, 2_006_240),
    (130_000_000, 8_542_572),
    (250_000_000, 31_592_359),
    (500_000_000, 126_369_439),
];
pub const HODL_DEPTH_X100_090: u16 = 101;

pub const CHAD_TS_PPM_090: u16 = 28_808;
pub const HODL_TS_PPM_090: u16 = 27_903;

pub fn hodl() -> Row {
    let mut r = hodl_1218();
    r.depth_x100 = HODL_DEPTH_X100_090;
    (r.ts_platform_ppm, r.ts_floor_ppm) = (HODL_TS_PPM_090, HODL_TS_PPM_090);
    r.stacks = HODL_STACKS_090
        .iter()
        .enumerate()
        .map(|(i, &(level, milestone))| StackRow { level, milestone, spread_bps: if i == 8 { Some(10_000) } else { None }, theta_bps: None })
        .collect();
    r
}

pub const CHAD_ID: u8 = 8;
pub const CHAD_PHI_BPS: u16 = 3_000;
pub const CHAD_CK_TARGET: u16 = 700;
pub const CHAD_THETA_BPS: u16 = 1_949;
pub const CHAD_LAST_THETA_BPS: u16 = 1_300;

pub const CHAD_STACKS_090: [(u128, u128); 9] = [
    (1_500_000, 2_491),
    (3_100_000, 10_640),
    (6_400_000, 45_353),
    (13_000_000, 187_129),
    (27_000_000, 807_209),
    (56_000_000, 3_472_446),
    (120_000_000, 15_944_912),
    (240_000_000, 63_779_657),
    (500_000_000, 276_821_438),
];
pub const CHAD_DEPTH_X100_090: u16 = 101;

pub fn chad() -> Row {
    let mut r = chad_1218();
    r.depth_x100 = CHAD_DEPTH_X100_090;
    (r.ts_platform_ppm, r.ts_floor_ppm) = (CHAD_TS_PPM_090, CHAD_TS_PPM_090);
    r.stacks = CHAD_STACKS_090
        .iter()
        .enumerate()
        .map(|(i, &(level, milestone))| StackRow { level, milestone, spread_bps: if i == 8 { Some(10_000) } else { None }, theta_bps: None })
        .collect();
    r
}

pub fn chad_1218() -> Row {
    Row {
        ts_platform_ppm: 22_840,
        ts_floor_ppm: 22_840,
        id: CHAD_ID,
        name: "chad",
        class: MilestoneClass::Team,
        team_buy_bps: 10_000,
        team_slot_max_bps: 6_000,
        holder_ms_bps: TEAM_ROW_HOLDER_MS_BPS,
        fee_curve: fee_curve(CHAD_FEES_1214.0, CHAD_FEES_1214.1),
        ..hodl_1218()
    }
}

pub fn wagmi70_1210() -> Row {
    let mut r = Row {
        phi_bps: 7_000,
        climb_step_x100: 111,
        depth_x100: 131,
        theta_bps: 9_000,
        tail_bps: 500,
        bonding_raise: 1_000,
        launch_cap: 8_250_000,
        stacks: vec![st(99_010_000, 2_074_000)],
        ..wagmi_base()
    };
    r.fee_curve = r.fee_curve.map(|c| FeeCurveRow { to_usd: WAGMI70_FEE_TO_USD, ..c });
    r.id = WAGMI70_ID;
    r.name = "wagmi-70";
    r
}

pub fn chad_1209() -> Row {
    Row {
        phi_bps: 4_000,
        climb_step_x100: STEP_PHI50_X100,
        depth_x100: DEPTH_X100,
        theta_bps: 7_000,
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
            StackRow { level: 32_000_000, milestone: 7_423_000, spread_bps: Some(3_219), theta_bps: Some(2_000) },
        ],
        class: MilestoneClass::Team,
        platform_ms_bps: 1_000,
        floor_ms_bps: 1_000,
        team_buy_bps: 10_000,
        team_slot_max_bps: 6_000,
        ck_bps: 1_000,
        fee_curve: fee_curve(CHAD_FEES.0, CHAD_FEES.1),
        ..base(CHAD_ID, "chad")
    }
}

pub const WAGMI_GENESIS_CAP_USD: u128 = 175_720_000;
pub const WAGMI_GENESIS_KEEP_USD: u128 = 1_711_410;
pub const WAGMI_GENESIS_UNUSED_MAX: f64 = 1e-4;

pub const WAGMI_GENESIS_PHI_BPS: u16 = 7_000;
pub const WAGMI_GENESIS_STEP_X100: u16 = 111;
pub const WAGMI_GENESIS_THETA_BPS: u16 = 6_092;
pub const WAGMI_GENESIS_STACK_USD: u128 = 413_510_000;

pub fn wagmi_genesis_at(raise: u128, target: u128) -> Row {
    let mut r = Row {
        phi_bps: WAGMI_GENESIS_PHI_BPS,
        climb_step_x100: WAGMI_GENESIS_STEP_X100,
        theta_bps: WAGMI_GENESIS_THETA_BPS,
        stacks: vec![st(WAGMI_GENESIS_STACK_USD, target)],
        launch_cap: WAGMI_GENESIS_CAP_USD,
        bonding_raise: raise,
        team_buy_bps: 0,
        team_slot_max_bps: 0,
        platform_ms_bps: 1_000,
        floor_ms_bps: 1_000,
        ..wagmi_base()
    };
    r.id = 5;
    r.name = "wagmi-genesis";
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

pub fn holder_share_rows() -> Vec<(&'static str, Row)> {
    vec![("chad_holder", Row { holder_ms_bps: TEAM_ROW_HOLDER_MS_BPS, ..chad() }), ("moonshot_holder", Row { holder_ms_bps: TEAM_ROW_HOLDER_MS_BPS, ..moonshot() })]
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
        let (r, m) = (moonshot(), moonshot_1214());
        assert_eq!((r.id, r.name, r.theta_bps, r.spread_bps), (3, "moonshot-10", 1_689, 10_000));
        assert_eq!((r.phi_bps, r.climb_step_x100, r.depth_x100), (2_500, 120, 101));
        assert_eq!((r.launch_cap, r.bonding_raise, r.tail_bps, r.ck_bps), (100_000, 200, 200, 600));
        assert_eq!((r.platform_ms_bps, r.floor_ms_bps, r.team_slot_max_bps, r.holder_ms_bps), (1_000, 1_000, 6_000, m.holder_ms_bps));
        assert_eq!((r.team_buy_bps, &r.fee_curve, r.class), (10_000, &m.fee_curve, m.class));
        assert_eq!(Row { launch_cap: m.launch_cap, bonding_raise: m.bonding_raise, climb_step_x100: m.climb_step_x100, depth_x100: m.depth_x100, stacks: m.stacks.clone(), ts_platform_ppm: m.ts_platform_ppm, ts_floor_ppm: m.ts_floor_ppm, ..r.clone() }, m);
        assert_eq!((r.ts_platform_ppm, r.ts_floor_ppm), (43_554, 43_554));
        let want = [
            (150_000, 51, None, None),
            (240_000, 210, None, None),
            (360_000, 712, None, None),
            (550_000, 2_541, None, None),
            (840_000, 9_057, None, None),
            (1_300_000, 33_574, None, None),
            (2_000_000, 122_256, None, None),
            (3_100_000, 455_267, None, None),
            (4_800_000, 1_690_073, Some(10_000), None),
        ];
        assert_eq!(r.stacks.iter().map(|s| (s.level, s.milestone, s.spread_bps, s.theta_bps)).collect::<Vec<_>>(), want);
        r.validate().unwrap();
        let rep = check(&r);
        assert!(rep.ok, "{rep:?}");
        let a = build(&r).unwrap();
        assert!((rep.sold - 0.97999436691).abs() < 1e-6 && (rep.allowed - 0.98).abs() < 1e-9, "{rep:?}");
        assert_eq!(rep.room_top_level, Some(28_901_727));
        assert_eq!(a.segs.len(), 15);
        assert!((a.milestones_stacks / 2_313_741.0 - 1.0).abs() < 1e-6, "{}", a.milestones_stacks);
        assert!((a.milestones_total() / 2_313_781.56 - 1.0).abs() < 1e-6, "{}", a.milestones_total());
        assert!((a.ck_at_tail / 470_216.13 - 1.0).abs() < 1e-6, "{}", a.ck_at_tail);
        assert!((a.tail_start / 9_600_000.0 - 1.0).abs() < 1e-6, "{}", a.tail_start);
        assert!((a.f_end / a.tail_start - 0.25).abs() < 1e-4, "{}", a.f_end);
        let short = a.stacks.iter().map(|s| s.short).collect::<Vec<_>>();
        assert!(short.iter().all(|&x| x < 0.5) && a.stacks.iter().all(|s| !s.skipped), "{short:?}");
        let v = crate::v2::preset::from_design(&r).unwrap();
        assert_eq!(v.n_ranges, 15);
        assert_eq!(crate::v2::preset::spec_ok(&v), Ok(()));
    }

    #[test]
    fn moonshot_1214_is_the_frozen_row_and_feasible() {
        let r = moonshot_1214();
        assert_eq!((r.id, r.name, r.theta_bps, r.spread_bps), (3, "moonshot-10", 1_689, 10_000));
        assert_eq!((r.phi_bps, r.climb_step_x100, r.depth_x100), (2_500, 120, 125));
        assert_eq!((r.launch_cap, r.bonding_raise, r.tail_bps, r.ck_bps), (100_000, 206, 200, 600));
        assert_eq!((r.platform_ms_bps, r.floor_ms_bps, r.team_slot_max_bps), (1_000, 1_000, 6_000));
        assert_eq!(r.team_buy_bps, 10_000);
        assert_eq!(r.fee_curve, fee_curve(MOONSHOT_FEES_1214.0, MOONSHOT_FEES_1214.1));
        let want = [
            (100_000, 63, None, None),
            (250_000, 717, None, None),
            (500_000, 2_157, None, None),
            (1_000_000, 9_250, None, None),
            (2_500_000, 39_662, None, None),
            (5_000_000, 170_071, None, None),
            (10_000_000, 729_254, None, None),
            (25_000_000, 3_127_014, None, None),
            (50_000_000, 13_408_199, Some(10_000), None),
        ];
        assert_eq!(r.stacks.iter().map(|s| (s.level, s.milestone, s.spread_bps, s.theta_bps)).collect::<Vec<_>>(), want);
        r.validate().unwrap();
        let rep = check(&r);
        assert!(rep.ok, "{rep:?}");
        assert!((rep.sold - 0.97999997667).abs() < 1e-6 && (rep.allowed - 0.98).abs() < 1e-9, "{rep:?}");
        assert_eq!(rep.room_top_level, Some(185_782_136));
        let a = build(&r).unwrap();
        assert_eq!(a.segs.len(), 15);
        assert!((a.tail_start / 100_000_000.0 - 1.0).abs() < 1e-6, "{}", a.tail_start);
        assert!((a.milestones_stacks / 17_486_387.0 - 1.0).abs() < 1e-6, "{}", a.milestones_stacks);
        assert!((a.milestones_total() / 17_486_388.75 - 1.0).abs() < 1e-6, "{}", a.milestones_total());
        assert!((a.ck_at_tail / 3_553_664.74 - 1.0).abs() < 1e-6, "{}", a.ck_at_tail);
        assert!((a.f_end / a.tail_start - 0.25).abs() < 1e-4, "{}", a.f_end);
        assert!(a.stacks.iter().all(|s| s.short < 0.5));
        let v = crate::v2::preset::from_design(&r).unwrap();
        assert_eq!(v.n_ranges, 15);
        assert_eq!(crate::v2::preset::spec_ok(&v), Ok(()));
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
    fn fees_ramp_from_accumulation_to_the_tail() {
        let want: [(Row, [u32; 5], [u32; 5]); 7] = [
            (wagmi(), [10_000, 0, 2_000, 500, 1_000], [2_000, 0, 500, 100, 1_000]),
            (wagmi70(), [10_000, 0, 2_000, 500, 1_000], [2_000, 0, 500, 100, 1_000]),
            (chad(), [2_000, 7_000, 2_000, 500, 2_000], [1_000, 1_556, 500, 100, 444]),
            (hodl(), [2_000, 0, 2_000, 500, 9_000], [1_000, 0, 500, 100, 2_000]),
            (wagmi_genesis(1_000_000), [10_000, 0, 2_000, 500, 1_000], [2_000, 0, 500, 100, 1_000]),
            (moonshot(), [2_000, 7_000, 2_000, 500, 2_000], [1_000, 1_556, 500, 100, 444]),
            (floor_genesis(), [2_000, 7_000, 2_000, 500, 2_000], [1_000, 1_556, 500, 100, 444]),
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
    fn hodl_1218_is_the_frozen_row_and_feasible() {
        let r = hodl_1218();
        assert_eq!((r.id, r.name, r.phi_bps, r.climb_step_x100, r.depth_x100, r.class), (6, "hodl", 3_000, 120, 125, MilestoneClass::Holder));
        assert_eq!((r.launch_cap, r.bonding_raise, r.team_buy_bps, r.team_slot_max_bps), (1_000_000, 1_000, 10_000, 0));
        assert_eq!((r.theta_bps, r.spread_bps, r.tail_bps, r.platform_ms_bps, r.floor_ms_bps), (1_689, 10_000, 200, 1_000, 1_000));
        assert_eq!(r.ck_bps, 600);
        assert_eq!(r.fee_curve, fee_curve(HODL_FEES.0, HODL_FEES.1));
        let want = [
            (1_000_000, 494),
            (2_500_000, 5_533),
            (5_000_000, 16_621),
            (10_000_000, 71_271),
            (25_000_000, 305_582),
            (50_000_000, 1_310_325),
            (100_000_000, 5_618_549),
            (250_000_000, 24_092_090),
            (500_000_000, 103_303_505),
        ];
        assert_eq!(r.stacks.iter().map(|s| (s.level, s.milestone)).collect::<Vec<_>>(), want);
        assert_eq!(r.stacks.iter().map(|s| s.spread_bps).collect::<Vec<_>>(), [None, None, None, None, None, None, None, None, Some(10_000)]);
        assert!(r.stacks.iter().all(|s| s.theta_bps.is_none()));
        assert_eq!(r.stacks.len(), MAX_STACKS);
        r.validate().unwrap();
        let rep = check(&r);
        assert!(rep.ok, "{rep:?}");
        assert!((rep.sold - 0.979999994).abs() < 1e-6 && (rep.allowed - 0.98).abs() < 1e-12, "{rep:?}");
        let a = build(&r).unwrap();
        assert_eq!(a.segs.len(), 15);
        assert!((a.milestones_stacks / 134.72397e6 - 1.0).abs() < 1e-6, "{}", a.milestones_stacks);
        assert!((a.tail_start / 1.0e9 - 1.0).abs() < 1e-6, "{}", a.tail_start);
        assert!((a.ck_at_tail / 27.37923e6 - 1.0).abs() < 1e-6, "{}", a.ck_at_tail);
        assert!((a.f_end / a.tail_start - 0.30).abs() < 1e-4, "{}", a.f_end);
        assert!(a.stacks.iter().all(|s| s.short < 0.5));
        let v = crate::v2::preset::from_design(&r).unwrap();
        assert_eq!(v.n_ranges, 15);
        assert_eq!(crate::v2::preset::spec_ok(&v), Ok(()));
    }

    #[test]
    fn hodl_is_j1_and_feasible() {
        let (r, h) = (hodl(), hodl_1218());
        assert_eq!(Row { stacks: h.stacks.clone(), depth_x100: h.depth_x100, ts_platform_ppm: h.ts_platform_ppm, ts_floor_ppm: h.ts_floor_ppm, ..r.clone() }, h);
        assert_eq!((r.ts_platform_ppm, r.ts_floor_ppm), (27_903, 27_903), "measured: `v2_ascend_tail stack_milestone_rate`");
        assert_eq!(r.depth_x100, 101);
        assert_eq!(r.stacks.iter().map(|s| (s.level, s.milestone)).collect::<Vec<_>>(), HODL_STACKS_090);
        assert_eq!(r.stacks.iter().map(|s| s.spread_bps).collect::<Vec<_>>(), [None, None, None, None, None, None, None, None, Some(10_000)]);
        assert!(r.stacks.iter().all(|s| s.theta_bps.is_none()));
        r.validate().unwrap();
        let rep = check(&r);
        assert!(rep.ok, "{rep:?}");
        let a = build(&r).unwrap();
        let v = crate::v2::preset::from_design(&r).unwrap();
        println!("HODL090|sold {:.9}|allowed {}|segs {}|ms {:.2}|tail {:.2}|ck {:.2}|f_end {:.6}|unused {:e}|n_ranges {}", rep.sold, rep.allowed, a.segs.len(), a.milestones_stacks, a.tail_start, a.ck_at_tail, a.f_end / a.tail_start, a.unused_share, v.n_ranges);
        assert!((rep.sold - 0.979999971).abs() < 1e-6 && (rep.allowed - 0.98).abs() < 1e-12, "{rep:?}");
        assert_eq!((a.segs.len(), v.n_ranges), (20, 20));
        assert!((a.milestones_stacks / 160_657_504.0 - 1.0).abs() < 1e-6, "{}", a.milestones_stacks);
        assert!((a.tail_start / 1.0e9 - 1.0).abs() < 1e-6, "{}", a.tail_start);
        assert!((a.ck_at_tail / 32_691_529.83 - 1.0).abs() < 1e-6, "{}", a.ck_at_tail);
        assert!((a.f_end / a.tail_start - 0.30).abs() < 1e-4, "{}", a.f_end);
        assert!(a.unused_share < 1e-4, "{}", a.unused_share);
        assert_eq!(crate::v2::preset::spec_ok(&v), Ok(()));
    }

    #[test]
    fn floor_genesis_is_chad_with_the_holder_share_at_a_10k_raise() {
        let r = floor_genesis();
        let c = chad_1218();
        assert_eq!((r.id, r.name, r.class, r.holder_ms_bps, r.team_buy_bps, r.team_slot_max_bps), (4, "floor-genesis", MilestoneClass::Team, 0, 0, 6_000));
        assert_eq!(FLOOR_GENESIS_HOLDER_MS_BPS, 1_500, "the share governance sets before the open (the row carries 0 until the program reads it)");
        assert_eq!((r.bonding_raise, r.launch_cap), (10_000, 10_000_000));
        let stacks_from_10m: Vec<StackRow> = c.stacks.iter().copied().filter(|s| s.level >= r.launch_cap).collect();
        assert_eq!(
            Row { id: c.id, name: c.name, holder_ms_bps: c.holder_ms_bps, team_buy_bps: c.team_buy_bps, bonding_raise: c.bonding_raise, launch_cap: c.launch_cap, stacks: c.stacks.clone(), ts_platform_ppm: c.ts_platform_ppm, ts_floor_ppm: c.ts_floor_ppm, ..r.clone() },
            c,
            "Chad's row in every other field (its fees included) as of its previous row; its Tail Stack rate is its own"
        );
        assert_eq!(r.stacks, stacks_from_10m);
        assert_eq!((r.ts_platform_ppm, r.ts_floor_ppm), (25_683, 25_683), "measured: `v2_ascend_tail stack_milestone_rate`");
        let set = Row { holder_ms_bps: FLOOR_GENESIS_HOLDER_MS_BPS, ..r.clone() };
        set.validate().unwrap();
        assert_eq!(10_000 - set.platform_ms_bps - set.floor_ms_bps - set.holder_ms_bps, 6_500);
        assert_eq!(r.team_slot_max_bps.min(800), 800, "the genesis open's Team Slot rate min(8 %, max)");
        r.validate().unwrap();
        let rep = check(&r);
        assert!(rep.ok, "{rep:?}");
        let a = build(&r).unwrap();
        assert!((rep.allowed - 0.98).abs() < 1e-12 && (rep.sold - 0.896773).abs() < 1e-6, "{rep:?}");
        assert_eq!(rep.room_top_level, Some(1_341_571_023));
        assert_eq!(a.segs.len(), 11);
        assert!((a.milestones_stacks / 134.701322e6 - 1.0).abs() < 1e-8, "{}", a.milestones_stacks);
        assert!((a.milestones_total() / 192.960196e6 - 1.0).abs() < 1e-6, "{}", a.milestones_total());
        assert!((a.unused_share - 0.083227).abs() < 1e-6, "{}", a.unused_share);
        assert!((a.tail_start / 1.0e9 - 1.0).abs() < 1e-8, "{}", a.tail_start);
        assert!((a.floor_at_tail / 294.0e6 - 1.0).abs() < 1e-6, "{}", a.floor_at_tail);
        let (mut f, mut x) = (0.0, 0.0);
        for g in a.segs.iter().filter(|g| g.kind != crate::v2::ask::Kind::Tail) {
            f += g.to_floor;
            x += g.tokens;
            assert!(f / (x * g.b) >= 0.3 - 1e-9, "floor ÷ price at {}: {}", g.b, f / (x * g.b));
        }
        let v = crate::v2::preset::from_design(&r).unwrap();
        assert_eq!(crate::v2::preset::spec_ok_genesis(&v), Ok(()));
        assert_eq!(v.holder_ms_bps, 0);
        let vs = crate::v2::preset::from_design(&set).unwrap();
        assert_eq!((crate::v2::preset::spec_ok_genesis(&vs), vs.holder_ms_bps), (Ok(()), 1_500), "the row with the share set passes too");
    }

    #[test]
    fn floor_genesis_1030_is_the_frozen_row() {
        let r = floor_genesis_1030();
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
        assert_eq!((r.id, r.name, r.theta_bps, r.spread_bps), (7, "wagmi-70", 8_000, 10_000));
        assert_eq!((r.phi_bps, r.w_bps, r.climb_step_x100, r.depth_x100), (5_100, 2_000, 111, 128));
        assert!(r1_depth_x100(5_100, 111).unwrap() <= 128);
        assert_eq!((r.launch_cap, r.bonding_raise, r.tail_bps, r.ck_bps), (1_000_000, 1_000, 500, 800));
        let w = wagmi();
        assert_eq!((r.class, r.platform_ms_bps, r.floor_ms_bps), (w.class, w.platform_ms_bps, w.floor_ms_bps));
        assert_eq!(r.fee_curve, w.fee_curve.map(|c| FeeCurveRow { to_usd: WAGMI70_FEE_TO_USD, ..c }));
        assert_eq!(r.stacks.iter().map(|s| (s.level, s.milestone, s.spread_bps)).collect::<Vec<_>>(),
            vec![(50_000_000, 514_000, None), (60_000_000, 612_000, None), (70_000_000, 728_000, None), (84_000_000, 866_000, Some(2_515))]);
        r.validate().unwrap();
        let rep = check(&r);
        assert!(rep.ok, "{rep:?}");
        println!("wagmi70 rep {rep:?}");
        assert!((rep.sold - 0.949753379).abs() < 1e-5 && (rep.allowed - 0.95).abs() < 1e-9, "{rep:?}");
        let mut up = r.clone();
        up.stacks.iter_mut().for_each(|s| s.milestone = s.milestone * 1_005 / 1_000);
        assert!(!check(&up).ok || build(&up).map_or(true, |a| a.segs.len() > crate::v2::book::RANGES_MAX), "0.5 % more on every Stack does not fit");
        let a = build(&r).unwrap();
        assert!((a.tail_start / 100.0e6 - 1.0).abs() < 1e-4, "{}", a.tail_start);
        assert_eq!(a.segs.len(), 45);
        assert!((a.f_end / a.tail_start - 0.51).abs() < 1e-6);
        assert!(a.ck_at_tail / a.tail_start > 0.05, "C + K ends over 5 %");
        let v = crate::v2::preset::from_design(&r).unwrap();
        assert_eq!(crate::v2::preset::spec_ok(&v), Ok(()));
        let caps: Vec<u32> = v.ranges[..v.n_ranges as usize].iter().filter(|g| g.ms_cap_ppm > 0).map(|g| g.ms_cap_ppm).collect();
        println!("wagmi70: {} ranges ({} segs), band caps {caps:?}, tail {} ck {} ms {} stacks {}", v.n_ranges, a.segs.len(), a.tail_start, a.ck_at_tail, a.milestones_total(), a.milestones_stacks);
        assert!(!caps.is_empty());
    }

    #[test]
    fn holder_share_rows_are_chad_and_moonshot_plus_the_share() {
        use crate::v2::preset::{from_design, off, row_to_bytes, spec_ok, FLAG_HOLDER_MS};
        let rs = holder_share_rows();
        assert_eq!(rs.iter().map(|(n, r)| (*n, r.id)).collect::<Vec<_>>(), [("chad_holder", 8), ("moonshot_holder", 3)]);
        assert_eq!((&rs[0].1, &rs[1].1), (&chad(), &moonshot()), "the update rows are the listed rows");
        for ((name, r), base) in rs.iter().zip([Row { holder_ms_bps: 0, ..chad() }, Row { holder_ms_bps: 0, ..moonshot() }]) {
            assert_eq!(Row { holder_ms_bps: 0, ..r.clone() }, base, "{name}: the listed row but the share");
            assert_eq!((r.class, r.holder_ms_bps, r.platform_ms_bps, r.floor_ms_bps), (MilestoneClass::Team, 1_500, 1_000, 1_000), "{name}: Team 65 / Holders 15 / Platform 10 / $FLOOR 10");
            r.validate().unwrap();
            assert!(check(r).ok, "{name}: feasible");
            let (v, b) = (from_design(r).unwrap(), from_design(&base).unwrap());
            spec_ok(&v).unwrap();
            assert_eq!((v.holder_ms_bps, v.flags & FLAG_HOLDER_MS), (1_500, FLAG_HOLDER_MS));
            let (x, y) = (row_to_bytes(&v), row_to_bytes(&b));
            let diff: Vec<usize> = (0..x.len()).filter(|&i| x[i] != y[i]).collect();
            assert_eq!(diff, [off::FLAGS, off::HOLDER_MS, off::HOLDER_MS + 1], "{name}: only the flags byte and 72..73 (1,500 LE) move");
        }
    }

    #[test]
    fn chad_is_the_built_row_and_feasible() {
        let r = chad();
        let old = chad_1218();
        assert_eq!((r.id, r.name, r.class, r.team_buy_bps, r.team_slot_max_bps), (8, "chad", MilestoneClass::Team, 10_000, 6_000));
        assert_eq!(Row { stacks: old.stacks.clone(), depth_x100: old.depth_x100, ts_platform_ppm: old.ts_platform_ppm, ts_floor_ppm: old.ts_floor_ppm, ..r.clone() }, old, "Chad 0.9.0 is the current row but its ladder, depth and Tail Stack rates");
        assert_eq!((r.ts_platform_ppm, r.ts_floor_ppm), (28_808, 28_808), "measured: `v2_ascend_tail stack_milestone_rate`");
        assert_eq!(r.holder_ms_bps, TEAM_ROW_HOLDER_MS_BPS, "the Holder's 15 % of each Team Milestone");
        assert_eq!((r.phi_bps, r.climb_step_x100, r.depth_x100, r.theta_bps, r.spread_bps, r.tail_bps, r.ck_bps), (3_000, 120, 101, 1_689, 10_000, 200, 600));
        assert_eq!((r.launch_cap, r.bonding_raise, r.platform_ms_bps, r.floor_ms_bps), (1_000_000, 1_000, 1_000, 1_000));
        assert_eq!(r.fee_curve, fee_curve(CHAD_FEES_1214.0, CHAD_FEES_1214.1));
        assert_eq!(r.stacks.iter().map(|s| (s.level, s.milestone)).collect::<Vec<_>>(), CHAD_STACKS_090.to_vec());
        assert_ne!(r.stacks, hodl().stacks, "HODL keeps its own ladder");
        r.validate().unwrap();
        let rep = check(&r);
        assert!(rep.ok, "{rep:?}");
        let a = build(&r).unwrap();
        let v = crate::v2::preset::from_design(&r).unwrap();
        println!("CHAD090|sold {:.9}|allowed {}|segs {}|ms {:.2}|tail {:.2}|unused {:e}|n_ranges {}", rep.sold, rep.allowed, a.segs.len(), a.milestones_stacks, a.tail_start, a.unused_share, v.n_ranges);
        assert!((rep.sold - 0.979999959).abs() < 1e-6 && (rep.allowed - 0.98).abs() < 1e-12, "{rep:?}");
        assert_eq!((a.segs.len(), v.n_ranges), (26, 26));
        assert!((a.milestones_stacks / 83_431_988.0 - 1.0).abs() < 1e-6, "{}", a.milestones_stacks);
        assert!((a.tail_start / 500e6 - 1.0).abs() < 1e-6, "{}", a.tail_start);
        assert!(a.unused_share < 1e-4, "{}", a.unused_share);
        assert_eq!(crate::v2::preset::spec_ok(&v), Ok(()));
    }

    fn shipped() -> Vec<Row> {
        listed().iter().map(|l| (l.row)()).chain(genesis_variants().into_iter().skip(1).map(|(_, r)| r)).collect()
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
        let mut a = moonshot();
        for s in a.stacks.iter_mut() {
            s.theta_bps = Some(a.theta_bps);
        }
        assert_eq!(format!("{:?}", build(&a).unwrap()), format!("{:?}", build(&moonshot()).unwrap()));
    }

    #[test]
    fn a_stack_theta_acts_on_its_own_stack_only() {
        let r = moonshot();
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
