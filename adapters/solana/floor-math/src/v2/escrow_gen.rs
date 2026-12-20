// SPDX-License-Identifier: Apache-2.0
use super::escrow::{check_arm, check_release, EscrowError, DEAL_ESCROW_ARM_SECS, DEAL_ESCROW_MIN_LIFE_SECS, DEAL_ESCROW_STEPS_MAX};
use super::escrow_v3::{check_object, check_submit, proof_initial, proof_view, releases_at_lock, volume_since, DealError, ProofView, STEP_MCAP, STEP_UPFRONT, STEP_VOLUME};
use super::team::deal_fee;
use super::floor_fee::FeeKind;

pub const KIND_MCAP: u8 = STEP_MCAP;
pub const KIND_VOLUME: u8 = STEP_VOLUME;
pub const KIND_UPFRONT: u8 = STEP_UPFRONT;
pub const KIND_TIME: u8 = 3;
pub const KIND_FLOOR: u8 = 4;
pub const KIND_PAYMENT: u8 = 5;
pub const KIND_MAX: u8 = KIND_PAYMENT;

pub const ESCROW_STEPS_MAX: usize = DEAL_ESCROW_STEPS_MAX;
pub const ESCROW_MIN_LIFE_SECS: i64 = DEAL_ESCROW_MIN_LIFE_SECS;
pub const ESCROW_MAX_LIFE_SECS: i64 = 157_788_000;
pub const ESCROW_HOLD_MAX_SECS: u32 = 157_788_000;
pub const ESCROW_ARM_SECS: i64 = DEAL_ESCROW_ARM_SECS;

pub const STATE_OPEN: u8 = 0;
pub const STATE_MET: u8 = 1;
pub const STATE_RELEASED: u8 = 2;
pub const STATE_REFUNDED: u8 = 3;

pub const CONCEDE_TO_PAYEE: u8 = 1;
pub const CONCEDE_TO_FALLBACK: u8 = 2;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum EscrowGenError {
    Switch = 0,
    Exists = 1,
    Steps = 2,
    Parties = 3,
    Asset = 4,
    Launch = 5,
    Deadline = 6,
    NotFound = 7,
    Kind = 8,
    Target = 9,
    NotArmed = 10,
    TooSoon = 11,
    Done = 12,
    Expired = 13,
    NotExpired = 14,
    Overflow = 15,
    Party = 16,
    ProofNotRequired = 17,
    ProofState = 18,
    WindowClosed = 19,
    NoObjectionLeft = 20,
    NotProven = 21,
}

impl From<EscrowError> for EscrowGenError {
    fn from(e: EscrowError) -> EscrowGenError {
        match e {
            EscrowError::Steps => EscrowGenError::Steps,
            EscrowError::Expiry => EscrowGenError::Deadline,
            EscrowError::Target => EscrowGenError::Target,
            EscrowError::NotArmed => EscrowGenError::NotArmed,
            EscrowError::TooSoon => EscrowGenError::TooSoon,
            EscrowError::Done => EscrowGenError::Done,
            EscrowError::Expired => EscrowGenError::Expired,
            EscrowError::NotExpired => EscrowGenError::NotExpired,
            EscrowError::Overflow => EscrowGenError::Overflow,
        }
    }
}

impl From<DealError> for EscrowGenError {
    fn from(e: DealError) -> EscrowGenError {
        match e {
            DealError::Steps | DealError::Agency => EscrowGenError::Steps,
            DealError::Expiry => EscrowGenError::Deadline,
            DealError::Target => EscrowGenError::Target,
            DealError::NotArmed => EscrowGenError::NotArmed,
            DealError::TooSoon => EscrowGenError::TooSoon,
            DealError::Done => EscrowGenError::Done,
            DealError::Expired => EscrowGenError::Expired,
            DealError::NotExpired => EscrowGenError::NotExpired,
            DealError::Overflow => EscrowGenError::Overflow,
            DealError::ProofNotRequired => EscrowGenError::ProofNotRequired,
            DealError::ProofState => EscrowGenError::ProofState,
            DealError::WindowClosed => EscrowGenError::WindowClosed,
            DealError::NoObjectionLeft => EscrowGenError::NoObjectionLeft,
            DealError::NotProven => EscrowGenError::NotProven,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct StepIn {
    pub kind: u8,
    pub target: u128,
    pub amount: u128,
    pub hold_secs: u32,
    pub proof: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Step {
    pub kind: u8,
    pub target: u128,
    pub amount: u128,
    pub hold_secs: u32,
    pub proof: u8,
    pub proof_ends: i64,
    pub state: u8,
    pub met_at: i64,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct StepView {
    pub met: bool,
    pub armed: bool,
    pub releasable: bool,
    pub refundable: bool,
    pub release_at: i64,
}

pub const fn is_live(kind: u8) -> bool {
    kind == KIND_MCAP || kind == KIND_VOLUME
}

pub const fn is_sticky(kind: u8) -> bool {
    kind == KIND_UPFRONT || kind == KIND_TIME || kind == KIND_FLOOR || kind == KIND_PAYMENT
}

pub const fn pays_fee(kind: u8) -> bool {
    kind == KIND_MCAP || kind == KIND_VOLUME || kind == KIND_UPFRONT
}

pub const fn needs_launch(kind: u8) -> bool {
    kind == KIND_MCAP || kind == KIND_VOLUME || kind == KIND_FLOOR
}

pub const fn is_final(state: u8) -> bool {
    state == STATE_RELEASED || state == STATE_REFUNDED
}

pub const fn volume_value(counter_now: u128, vol_at_open: u128) -> u128 {
    volume_since(counter_now, vol_at_open)
}

#[allow(clippy::too_many_arguments)]
pub fn check_open(
    switch_open: bool,
    exists: bool,
    steps: &[StepIn],
    payee_set: bool,
    ask_is_asset: bool,
    asset_ok: bool,
    launch_ok: bool,
    now: i64,
    deadline: i64,
) -> Result<u128, EscrowGenError> {
    if !switch_open {
        return Err(EscrowGenError::Switch);
    }
    if exists {
        return Err(EscrowGenError::Exists);
    }
    let n = steps.len();
    if n == 0 || n > ESCROW_STEPS_MAX {
        return Err(EscrowGenError::Steps);
    }
    let (mut last_m, mut last_v, mut upfront) = (0u128, 0u128, false);
    let (mut any_payment, mut non_payment, mut any_launch) = (false, false, false);
    let mut total: u128 = 0;
    for s in steps {
        if s.amount == 0 || s.hold_secs > ESCROW_HOLD_MAX_SECS {
            return Err(EscrowGenError::Steps);
        }
        let t = s.target;
        let ok = match s.kind {
            KIND_MCAP if t > last_m => {
                last_m = t;
                true
            }
            KIND_VOLUME if t > last_v => {
                last_v = t;
                true
            }
            KIND_UPFRONT if t == 0 && s.hold_secs == 0 && !upfront => {
                upfront = true;
                true
            }
            KIND_TIME => !s.proof && deadline > 0 && t < deadline as u128,
            KIND_FLOOR => true,
            KIND_PAYMENT => t > 0,
            _ => false,
        };
        if !ok {
            return Err(EscrowGenError::Steps);
        }
        if s.kind == KIND_PAYMENT {
            any_payment = true;
        } else {
            non_payment = true;
        }
        any_launch |= needs_launch(s.kind);
        total = total.checked_add(s.amount).ok_or(EscrowGenError::Steps)?;
    }
    if (!payee_set && non_payment) || (ask_is_asset && any_payment) {
        return Err(EscrowGenError::Parties);
    }
    if !asset_ok {
        return Err(EscrowGenError::Asset);
    }
    if any_launch && !launch_ok {
        return Err(EscrowGenError::Launch);
    }
    match now.checked_add(ESCROW_MIN_LIFE_SECS) {
        Some(min) if deadline >= min && deadline <= now.saturating_add(ESCROW_MAX_LIFE_SECS) => Ok(total),
        _ => Err(EscrowGenError::Deadline),
    }
}

pub fn open_step(s: &StepIn, now: i64) -> Step {
    let (state, met_at) = match s.kind {
        KIND_UPFRONT => (STATE_MET, now),
        KIND_TIME => (STATE_OPEN, now),
        _ => (STATE_OPEN, 0),
    };
    Step { kind: s.kind, target: s.target, amount: s.amount, hold_secs: s.hold_secs, proof: proof_initial(s.proof), proof_ends: 0, state, met_at }
}

pub const fn releases_at_open(kind: u8, proof: bool) -> bool {
    releases_at_lock(kind, proof)
}

pub fn check_arm_step(s: &Step, value: u128, now: i64, deadline: i64) -> Result<(), EscrowGenError> {
    match s.kind {
        KIND_MCAP | KIND_VOLUME => {
            if s.state != STATE_OPEN {
                return Err(EscrowGenError::Done);
            }
            check_arm(false, 0, now, deadline, value, s.target).map_err(EscrowGenError::from)
        }
        KIND_FLOOR => {
            if s.state != STATE_OPEN {
                return Err(EscrowGenError::Done);
            }
            if now >= deadline {
                return Err(EscrowGenError::Expired);
            }
            if value < s.target {
                return Err(EscrowGenError::Target);
            }
            Ok(())
        }
        KIND_UPFRONT | KIND_TIME | KIND_PAYMENT => Err(EscrowGenError::Kind),
        _ => Err(EscrowGenError::Steps),
    }
}

pub fn check_pay(s: &Step, payer_ok: bool, now: i64, deadline: i64) -> Result<(), EscrowGenError> {
    if s.kind > KIND_MAX {
        return Err(EscrowGenError::Steps);
    }
    if s.kind != KIND_PAYMENT {
        return Err(EscrowGenError::Kind);
    }
    if s.state != STATE_OPEN {
        return Err(EscrowGenError::Done);
    }
    if now >= deadline {
        return Err(EscrowGenError::Expired);
    }
    if !payer_ok {
        return Err(EscrowGenError::Party);
    }
    Ok(())
}

pub fn check_release_step(s: &Step, value: u128, now: i64, deadline: i64, fee_bps: u16) -> Result<(u128, u128), EscrowGenError> {
    if is_final(s.state) {
        return Err(EscrowGenError::Done);
    }
    if s.kind > KIND_MAX {
        return Err(EscrowGenError::Steps);
    }
    let live = is_live(s.kind);
    if live && now >= deadline {
        return Err(EscrowGenError::Expired);
    }
    if !matches!(proof_view(s.proof, s.proof_ends, now), ProofView::None | ProofView::Armed) {
        return Err(EscrowGenError::NotProven);
    }
    if live {
        let armed_at = if s.state == STATE_MET { s.met_at.saturating_add((s.hold_secs as i64 - ESCROW_ARM_SECS).max(0)) } else { 0 };
        check_release(false, armed_at, now, deadline, value, s.target, 0).map_err(EscrowGenError::from)?;
    } else {
        if s.kind != KIND_TIME && s.state != STATE_MET {
            return Err(EscrowGenError::NotArmed);
        }
        if now < release_at(s) {
            return Err(EscrowGenError::TooSoon);
        }
    }
    release_split(s.kind, s.amount, fee_bps)
}

pub fn release_split(kind: u8, amount: u128, fee_bps: u16) -> Result<(u128, u128), EscrowGenError> {
    if kind > KIND_MAX {
        return Err(EscrowGenError::Steps);
    }
    if !pays_fee(kind) {
        return Ok((0, amount));
    }
    deal_fee(amount, fee_bps).map_err(|_| EscrowGenError::Overflow)
}

pub fn step_refundable(s: &Step, now: i64, deadline: i64) -> bool {
    if is_final(s.state) || now < deadline || s.kind > KIND_MAX {
        return false;
    }
    if is_live(s.kind) {
        return true;
    }
    let met = match s.kind {
        KIND_UPFRONT => true,
        KIND_TIME => now >= 0 && (now as u128) >= s.target,
        _ => s.state == STATE_MET,
    };
    !met || matches!(proof_view(s.proof, s.proof_ends, now), ProofView::Waiting | ProofView::Objected)
}

pub fn refund_set(steps: &[Step], now: i64, deadline: i64) -> Result<(u8, u128), EscrowGenError> {
    if now < deadline {
        return Err(EscrowGenError::NotExpired);
    }
    if steps.len() > ESCROW_STEPS_MAX {
        return Err(EscrowGenError::Steps);
    }
    let (mut mask, mut total) = (0u8, 0u128);
    for (i, s) in steps.iter().enumerate() {
        if step_refundable(s, now, deadline) {
            mask |= 1 << i;
            total = total.checked_add(s.amount).ok_or(EscrowGenError::Overflow)?;
        }
    }
    if mask == 0 {
        return Err(EscrowGenError::Done);
    }
    Ok((mask, total))
}

pub fn step_state(s: &Step, value: u128, now: i64, deadline: i64) -> StepView {
    if s.kind > KIND_MAX {
        return StepView::default();
    }
    let met = match s.kind {
        KIND_MCAP | KIND_VOLUME => value >= s.target,
        KIND_FLOOR => s.state != STATE_OPEN || value >= s.target,
        KIND_TIME => now >= 0 && (now as u128) >= s.target,
        KIND_UPFRONT => true,
        _ => s.state != STATE_OPEN,
    };
    StepView {
        met,
        armed: s.state == STATE_MET,
        releasable: check_release_step(s, value, now, deadline, 0).is_ok(),
        refundable: step_refundable(s, now, deadline),
        release_at: if is_final(s.state) || (s.kind != KIND_TIME && s.state != STATE_MET) { 0 } else { release_at(s) },
    }
}

pub fn concede_ok(s: &Step, by: u8, payee_zero: bool) -> Result<u8, EscrowGenError> {
    let to = match by {
        CONCEDE_TO_PAYEE => STATE_RELEASED,
        CONCEDE_TO_FALLBACK => STATE_REFUNDED,
        _ => return Err(EscrowGenError::Party),
    };
    if is_final(s.state) {
        return Err(EscrowGenError::Done);
    }
    if s.kind > KIND_MAX {
        return Err(EscrowGenError::Steps);
    }
    if to == STATE_RELEASED && s.kind == KIND_PAYMENT && payee_zero && s.state == STATE_OPEN {
        return Err(EscrowGenError::Party);
    }
    Ok(to)
}

pub fn cancel_ok(s: &Step, payee_zero: bool) -> Result<(), EscrowGenError> {
    if is_final(s.state) {
        return Err(EscrowGenError::Done);
    }
    if s.kind != KIND_PAYMENT {
        return Err(EscrowGenError::Kind);
    }
    if !payee_zero {
        return Err(EscrowGenError::Party);
    }
    if s.state != STATE_OPEN {
        return Err(EscrowGenError::Done);
    }
    Ok(())
}

pub fn check_submit_step(s: &Step, now: i64, deadline: i64) -> Result<(u8, i64), EscrowGenError> {
    check_submit(s.proof, is_final(s.state), now, deadline).map_err(EscrowGenError::from)
}

pub fn check_object_step(s: &Step, now: i64) -> Result<u8, EscrowGenError> {
    check_object(s.proof, s.proof_ends, is_final(s.state), now).map_err(EscrowGenError::from)
}

fn release_at(s: &Step) -> i64 {
    let hold = s.hold_secs as i64;
    match s.kind {
        KIND_MCAP | KIND_VOLUME => s.met_at.saturating_add(hold.max(ESCROW_ARM_SECS)),
        KIND_TIME => s.met_at.saturating_add(hold).max(s.target.min(i64::MAX as u128) as i64),
        _ => s.met_at.saturating_add(hold),
    }
}

pub const KIND_RETURN: u8 = 6;
pub const KIND_MAX_CORE: u8 = KIND_RETURN;

pub const PARTY_WALLET: u8 = 0;
pub const PARTY_OFFICE: u8 = 1;
pub const PARTY_LAUNCH_OFFICE: u8 = 2;
pub const PARTY_TEAM: u8 = 3;
pub const PARTY_MAX: u8 = PARTY_TEAM;

pub const DEAL_OPEN: u8 = 0;
pub const DEAL_FUNDED: u8 = 1;
pub const DEAL_RELEASED: u8 = 2;
pub const DEAL_REFUNDED: u8 = 3;
pub const DEAL_DEFAULTED: u8 = 4;
pub const DEAL_CLAIMED: u8 = 5;
pub const DEAL_MAX: u8 = DEAL_CLAIMED;

pub const DESK_OTC: u8 = 3;
pub const DESK_LENDING: u8 = 4;
pub const DESK_MARKETING: u8 = 5;
pub const DESK_MARKET_MAKING: u8 = 8;
pub const DESK_REFERRAL: u8 = 9;
pub const DESK_CEX: u8 = 10;

pub const FEE_NONE: u8 = FeeKind::None as u8;
pub const FEE_MARKETING: u8 = FeeKind::Marketing as u8;
pub const FEE_OTC: u8 = FeeKind::Otc as u8;
pub const FEE_LENDING_PRINCIPAL: u8 = FeeKind::LendingPrincipal as u8;
pub const FEE_LENDING_INTEREST: u8 = FeeKind::LendingInterest as u8;
pub const FEE_MARKET_MAKING: u8 = FeeKind::MarketMaking as u8;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CoreOp {
    Open = 0,
    Accept = 1,
    Add = 2,
    Arm = 3,
    Release = 4,
    Pay = 5,
    Collect = 6,
    Return = 7,
    Settle = 8,
    Refund = 9,
    Concede = 10,
    Cancel = 11,
    Claim = 12,
    Repay = 13,
    Leave = 14,
    Close = 15,
    Proof = 16,
}

pub const fn op_is_new(op: CoreOp) -> bool {
    matches!(op, CoreOp::Open | CoreOp::Accept | CoreOp::Add)
}

pub const fn desk_open(open_mask: u16, desk: u8) -> bool {
    if desk == 0 || desk >= DESK_REFERRAL {
        return false;
    }
    open_mask & (1u16 << (desk - 1)) != 0
}

pub const fn check_switch(op: CoreOp, escrow_open: bool, open_mask: u16, desk: u8, launch_office_own: bool) -> Result<(), EscrowGenError> {
    if !op_is_new(op) {
        return Ok(());
    }
    if !escrow_open {
        return Err(EscrowGenError::Switch);
    }
    if desk == DESK_MARKETING && launch_office_own {
        return Ok(());
    }
    if desk_open(open_mask, desk) {
        Ok(())
    } else {
        Err(EscrowGenError::Switch)
    }
}

pub const fn check_party_kinds(desk: u8, kinds: [u8; 3]) -> Result<(), EscrowGenError> {
    if kinds[0] > PARTY_MAX || kinds[1] > PARTY_MAX || kinds[2] > PARTY_MAX {
        return Err(EscrowGenError::Parties);
    }
    let ok = match desk {
        DESK_OTC | DESK_LENDING => true,
        DESK_MARKETING => kinds[0] == PARTY_OFFICE || kinds[0] == PARTY_LAUNCH_OFFICE,
        DESK_MARKET_MAKING => kinds[0] == PARTY_LAUNCH_OFFICE && kinds[1] == PARTY_OFFICE && kinds[2] == PARTY_LAUNCH_OFFICE,
        _ => return Err(EscrowGenError::Steps),
    };
    if ok {
        Ok(())
    } else {
        Err(EscrowGenError::Parties)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Book {
    Wallet = 0,
    OfficeCash = 1,
    OfficeHeld = 2,
}

pub const fn payout_book(party_kind: u8, is_quote: bool) -> Result<Book, EscrowGenError> {
    match party_kind {
        PARTY_WALLET => Ok(Book::Wallet),
        PARTY_OFFICE | PARTY_LAUNCH_OFFICE | PARTY_TEAM => Ok(if is_quote { Book::OfficeCash } else { Book::OfficeHeld }),
        _ => Err(EscrowGenError::Parties),
    }
}

pub const fn check_presser(party_kind: u8, signer_is_key: bool, office_rule_ok: bool) -> Result<(), EscrowGenError> {
    let ok = match party_kind {
        PARTY_WALLET => signer_is_key,
        PARTY_OFFICE | PARTY_LAUNCH_OFFICE | PARTY_TEAM => office_rule_ok,
        _ => false,
    };
    if ok {
        Ok(())
    } else {
        Err(EscrowGenError::Party)
    }
}

pub const fn check_deadline(now: i64, deadline: i64) -> Result<(), EscrowGenError> {
    match now.checked_add(ESCROW_MIN_LIFE_SECS) {
        Some(min) if deadline >= min && deadline <= now.saturating_add(ESCROW_MAX_LIFE_SECS) => Ok(()),
        _ => Err(EscrowGenError::Deadline),
    }
}

#[allow(clippy::too_many_arguments)]
pub fn check_open_core(
    escrow_open: bool,
    open_mask: u16,
    desk: u8,
    launch_office_own: bool,
    exists: bool,
    party_kinds: [u8; 3],
    steps: &[StepIn],
    payee_set: bool,
    ask_is_asset: bool,
    asset_ok: bool,
    launch_ok: bool,
    now: i64,
    deadline: i64,
) -> Result<u128, EscrowGenError> {
    check_switch(CoreOp::Open, escrow_open, open_mask, desk, launch_office_own)?;
    if exists {
        return Err(EscrowGenError::Exists);
    }
    check_party_kinds(desk, party_kinds)?;
    if steps.is_empty() || steps.len() > ESCROW_STEPS_MAX {
        return Err(EscrowGenError::Steps);
    }
    let mut rest = [StepIn::default(); ESCROW_STEPS_MAX];
    let (mut n, mut returned, mut ret_n) = (0usize, 0u128, 0u8);
    for s in steps {
        if s.kind == KIND_RETURN {
            if desk != DESK_MARKET_MAKING || s.target != 0 || s.hold_secs != 0 || s.proof || s.amount == 0 || ret_n > 0 {
                return Err(EscrowGenError::Steps);
            }
            ret_n += 1;
            returned = s.amount;
        } else {
            rest[n] = *s;
            n += 1;
        }
    }
    if n > 0 {
        let t = check_open(true, false, &rest[..n], payee_set, ask_is_asset, asset_ok, launch_ok, now, deadline)?;
        return t.checked_add(returned).ok_or(EscrowGenError::Steps);
    }
    if !payee_set {
        return Err(EscrowGenError::Parties);
    }
    if !asset_ok {
        return Err(EscrowGenError::Asset);
    }
    check_deadline(now, deadline)?;
    Ok(returned)
}

pub fn core_refundable(s: &Step, now: i64, deadline: i64) -> bool {
    s.kind != KIND_RETURN && step_refundable(s, now, deadline)
}

pub fn refund_set_core(steps: &[Step], now: i64, deadline: i64) -> Result<(u8, u128), EscrowGenError> {
    if now < deadline {
        return Err(EscrowGenError::NotExpired);
    }
    if steps.len() > ESCROW_STEPS_MAX {
        return Err(EscrowGenError::Steps);
    }
    let (mut mask, mut total) = (0u8, 0u128);
    for (i, s) in steps.iter().enumerate() {
        if core_refundable(s, now, deadline) {
            mask |= 1 << i;
            total = total.checked_add(s.amount).ok_or(EscrowGenError::Overflow)?;
        }
    }
    if mask == 0 {
        return Err(EscrowGenError::Done);
    }
    Ok((mask, total))
}

pub const fn check_settle_step(s: &Step) -> Result<u8, EscrowGenError> {
    if s.kind != KIND_RETURN {
        return Err(EscrowGenError::Kind);
    }
    if is_final(s.state) {
        return Err(EscrowGenError::Done);
    }
    Ok(STATE_RELEASED)
}

pub const fn check_deal_move(desk: u8, from: u8, to: u8) -> Result<(), EscrowGenError> {
    if deal_final(from) {
        return Err(EscrowGenError::Done);
    }
    let can_default = desk == DESK_LENDING || desk == DESK_MARKET_MAKING;
    let ok = match (from, to) {
        (DEAL_OPEN, DEAL_FUNDED) | (DEAL_OPEN, DEAL_REFUNDED) => true,
        (DEAL_FUNDED, DEAL_RELEASED) | (DEAL_FUNDED, DEAL_REFUNDED) => true,
        (DEAL_FUNDED, DEAL_DEFAULTED) | (DEAL_DEFAULTED, DEAL_CLAIMED) => can_default,
        _ => false,
    };
    if ok {
        Ok(())
    } else {
        Err(EscrowGenError::Kind)
    }
}

pub const fn deal_final(state: u8) -> bool {
    state == DEAL_RELEASED || state == DEAL_REFUNDED || state == DEAL_CLAIMED
}

pub fn deal_state_of_steps(steps: &[Step], accepted: bool) -> u8 {
    let (mut all_final, mut any_paid) = (true, false);
    for s in steps.iter().take(ESCROW_STEPS_MAX) {
        all_final &= is_final(s.state);
        any_paid |= s.state == STATE_RELEASED;
    }
    match (all_final && !steps.is_empty(), any_paid, accepted) {
        (true, true, _) => DEAL_RELEASED,
        (true, false, _) => DEAL_REFUNDED,
        (false, _, true) => DEAL_FUNDED,
        (false, _, false) => DEAL_OPEN,
    }
}

pub const fn deal_place_live(deal_state: u8) -> bool {
    deal_state == DEAL_FUNDED
}

pub const fn check_accept(state: u8, answer_by: i64, now: i64) -> Result<(), EscrowGenError> {
    if state != DEAL_OPEN {
        return Err(EscrowGenError::Done);
    }
    if now >= answer_by {
        return Err(EscrowGenError::Expired);
    }
    Ok(())
}

pub const fn check_take_back(state: u8, by_sender: bool, answer_by: i64, now: i64) -> Result<u8, EscrowGenError> {
    if state != DEAL_OPEN {
        return Err(EscrowGenError::Done);
    }
    if !by_sender && now < answer_by {
        return Err(EscrowGenError::Party);
    }
    Ok(DEAL_REFUNDED)
}

pub const fn fee_kind(desk: u8, op: CoreOp, step_kind: u8) -> u8 {
    match (desk, op) {
        (DESK_OTC, CoreOp::Pay) => FEE_OTC,
        (DESK_LENDING, CoreOp::Pay) => FEE_LENDING_PRINCIPAL,
        (DESK_LENDING, CoreOp::Collect) => FEE_LENDING_INTEREST,
        (DESK_MARKETING, CoreOp::Release) | (DESK_MARKETING, CoreOp::Concede) if pays_fee(step_kind) => FEE_MARKETING,
        (DESK_MARKET_MAKING, CoreOp::Settle) => FEE_MARKET_MAKING,
        (DESK_MARKET_MAKING, CoreOp::Release) if step_kind == KIND_MCAP => FEE_MARKET_MAKING,
        _ => FEE_NONE,
    }
}

pub fn pool_value(cash: u128, held: u128, open_items: &[u128], debt: u128) -> Option<u128> {
    let mut v = cash.checked_add(held)?;
    for x in open_items {
        v = v.checked_add(*x)?;
    }
    Some(v.saturating_sub(debt))
}

pub const fn check_desk_remove(open_items: u32, bond_claims: u32) -> Result<(), EscrowGenError> {
    if open_items > 0 || bond_claims > 0 {
        Err(EscrowGenError::NotExpired)
    } else {
        Ok(())
    }
}

pub const fn check_office_close(open_deals: u32, bond_claims: u32) -> Result<(), EscrowGenError> {
    check_desk_remove(open_deals, bond_claims)
}

pub const fn open_items_after(open_items: u32, opened: bool) -> Result<u32, EscrowGenError> {
    let r = if opened { open_items.checked_add(1) } else { open_items.checked_sub(1) };
    match r {
        Some(n) => Ok(n),
        None => Err(EscrowGenError::Overflow),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_live_step_is_never_paid_from_the_deadline() {
        let s = Step { kind: KIND_MCAP, target: 1, amount: 100, state: STATE_MET, met_at: 10, ..Step::default() };
        assert_eq!(check_release_step(&s, 1, 3_610, 3_611, 1_000), Ok((10, 90)));
        assert_eq!(check_release_step(&s, 1, 3_611, 3_611, 1_000), Err(EscrowGenError::Expired));
        assert!(step_refundable(&s, 3_611, 3_611));
    }

    #[test]
    fn a_met_sticky_step_is_never_refunded() {
        for kind in [KIND_UPFRONT, KIND_FLOOR, KIND_PAYMENT] {
            let s = Step { kind, amount: 100, state: STATE_MET, met_at: 10, ..Step::default() };
            assert!(!step_refundable(&s, 1_000, 1_000));
            assert!(check_release_step(&s, 0, 1_000_000, 1_000, 1_000).is_ok());
        }
        let t = Step { kind: KIND_TIME, target: 999, amount: 100, met_at: 10, ..Step::default() };
        assert!(!step_refundable(&t, 1_000, 1_000));
        assert_eq!(check_release_step(&t, 0, 1_000, 1_000, 1_000), Ok((0, 100)));
    }

    #[test]
    fn a_closed_switch_refuses_new_deals_only() {
        let all = 0x00ffu16 & !(1 << (DESK_MARKET_MAKING - 1));
        assert_eq!(check_switch(CoreOp::Open, true, all, DESK_MARKET_MAKING, false), Err(EscrowGenError::Switch));
        for op in [CoreOp::Settle, CoreOp::Return, CoreOp::Claim, CoreOp::Refund, CoreOp::Pay, CoreOp::Close] {
            assert_eq!(check_switch(op, false, 0, DESK_MARKET_MAKING, false), Ok(()));
        }
        assert_eq!(check_switch(CoreOp::Open, true, 0, DESK_MARKETING, true), Ok(()));
        assert!(!desk_open(u16::MAX, DESK_REFERRAL) && !desk_open(u16::MAX, DESK_CEX));
    }

    #[test]
    fn return_steps_open_only_for_market_making_and_never_refund() {
        let r = StepIn { kind: KIND_RETURN, amount: 500, ..StepIn::default() };
        let m = StepIn { kind: KIND_MCAP, target: 10, amount: 20, ..StepIn::default() };
        let mm = [PARTY_LAUNCH_OFFICE, PARTY_OFFICE, PARTY_LAUNCH_OFFICE];
        let mask = 1u16 << (DESK_MARKET_MAKING - 1);
        assert_eq!(check_open_core(true, mask, DESK_MARKET_MAKING, false, false, mm, &[r, m], true, false, true, true, 0, 86_400), Ok(520));
        assert_eq!(check_open_core(true, mask, DESK_MARKET_MAKING, false, false, mm, &[r], true, false, true, true, 0, 86_400), Ok(500));
        assert_eq!(check_open_core(true, mask, DESK_MARKET_MAKING, false, false, mm, &[r, r], true, false, true, true, 0, 86_400), Err(EscrowGenError::Steps));
        let otc = 1u16 << (DESK_OTC - 1);
        assert_eq!(check_open_core(true, otc, DESK_OTC, false, false, [0, 0, 0], &[r], true, false, true, true, 0, 86_400), Err(EscrowGenError::Steps));
        let s = Step { kind: KIND_RETURN, amount: 500, ..Step::default() };
        assert!(!core_refundable(&s, 100, 100));
        assert_eq!(check_settle_step(&s), Ok(STATE_RELEASED));
    }

    #[test]
    fn deal_states_move_one_way() {
        assert_eq!(check_deal_move(DESK_OTC, DEAL_FUNDED, DEAL_DEFAULTED), Err(EscrowGenError::Kind));
        assert_eq!(check_deal_move(DESK_LENDING, DEAL_FUNDED, DEAL_DEFAULTED), Ok(()));
        assert_eq!(check_deal_move(DESK_LENDING, DEAL_DEFAULTED, DEAL_CLAIMED), Ok(()));
        assert_eq!(check_deal_move(DESK_LENDING, DEAL_CLAIMED, DEAL_OPEN), Err(EscrowGenError::Done));
        assert_eq!(check_take_back(DEAL_OPEN, false, 10, 9), Err(EscrowGenError::Party));
        assert_eq!(check_take_back(DEAL_OPEN, false, 10, 10), Ok(DEAL_REFUNDED));
        assert_eq!(pool_value(10, 5, &[7, 3], 30), Some(0));
        assert_eq!(payout_book(PARTY_TEAM, false), Ok(Book::OfficeHeld));
        assert!(deal_place_live(DEAL_FUNDED) && !deal_place_live(DEAL_DEFAULTED) && !deal_place_live(DEAL_RELEASED));
    }
}
