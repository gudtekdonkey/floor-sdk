// SPDX-License-Identifier: Apache-2.0
use super::book::{Book, Undo};
use super::book::{WalkUp, MAX_WALK_STEPS};
use super::marginal::Point;
use super::fees::{cheaper, fee_total, net_from_gross, FeeAcc, Lg, FEE_LEGS, LEG_BACKING};
use super::relay::{kpot_upgrade, relay_pots, relay_pots_walked, Pots, Relay};
use super::split::{split, split_accelerated, Split, SplitIn, SplitRow};
use super::sqrt::flat_money_for_tokens;
use super::tail_stack::{self, Overlay, TS_MAX};
use super::wide::Round;
use super::sqrt::Sqrt;
use super::supply::{s_circ, Supply};
use crate::MathError;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct BookBuy {
    pub gross: u128,
    pub net: u128,
    pub refund: u128,
    pub tokens: u64,
    pub fees: [u128; FEE_LEGS],
    pub from_resale: u64,
    pub from_first: u64,
    pub steps: u8,
    pub budget_hit: bool,
    pub accumulating_now: bool,
    pub bonding_money: u128,
    pub sqrt_before: Sqrt,
    pub sqrt_after: Sqrt,
    pub split: Split,
    pub relay: Relay,
    pub accelerated_now: Option<u64>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct BookSell {
    pub tokens_in: u64,
    pub unfilled: u64,
    pub gross: u128,
    pub fees: [u128; FEE_LEGS],
    pub out: u128,
    pub steps: u8,
    pub sqrt_before: Sqrt,
    pub sqrt_after: Sqrt,
    pub from_f: u128,
    pub from_k: u128,
    pub from_c: u128,
    pub relay: Relay,
    pub recycled: u64,
    pub recycle_kept: u64,
}

#[inline(never)]
pub fn buy_with(book: &mut Book, row: &SplitRow, sup: Supply, gross: u128, min_tokens: u64, u: &mut Undo) -> Result<BookBuy, MathError> {
    buy_steps_with(book, row, sup, gross, min_tokens, MAX_WALK_STEPS, u)
}

#[inline(never)]
#[allow(clippy::too_many_arguments)]
pub fn buy_steps_with(book: &mut Book, row: &SplitRow, sup: Supply, gross: u128, min_tokens: u64, walk_steps: u8, u: &mut Undo) -> Result<BookBuy, MathError> {
    let acc = book.fee_acc();
    buy_acc(book, row, sup, gross, min_tokens, walk_steps, u, acc, None)
}

#[inline(never)]
#[allow(clippy::too_many_arguments)]
pub fn buy_steps_with_ts(book: &mut Book, row: &SplitRow, sup: Supply, gross: u128, min_tokens: u64, walk_steps: u8, u: &mut Undo, ov: &mut Overlay) -> Result<BookBuy, MathError> {
    let keep = *ov;
    let acc = book.fee_acc();
    let r = buy_acc(book, row, sup, gross, min_tokens, walk_steps, u, acc, Some(ov));
    if r.is_err() {
        *ov = keep;
    }
    r
}

#[inline(never)]
pub fn buy_with_ts(book: &mut Book, row: &SplitRow, sup: Supply, gross: u128, min_tokens: u64, u: &mut Undo, ov: &mut Overlay) -> Result<BookBuy, MathError> {
    buy_steps_with_ts(book, row, sup, gross, min_tokens, MAX_WALK_STEPS, u, ov)
}

#[cfg(not(target_os = "solana"))]
pub fn buy_ts(book: &mut Book, row: &SplitRow, sup: Supply, gross: u128, min_tokens: u64, ov: &mut Overlay) -> Result<BookBuy, MathError> {
    let mut u = Undo::EMPTY;
    buy_with_ts(book, row, sup, gross, min_tokens, &mut u, ov)
}

#[cfg(not(target_os = "solana"))]
pub fn quote_buy_ts(book: &Book, row: &SplitRow, sup: Supply, gross: u128, ov: &Overlay) -> Result<(BookBuy, Overlay), MathError> {
    let (mut c, mut o) = (*book, *ov);
    let r = buy_ts(&mut c, row, sup, gross, 0, &mut o)?;
    Ok((r, o))
}

#[allow(clippy::too_many_arguments)]
pub fn buy_steps_with_memo<M: Lg + ?Sized>(book: &mut Book, row: &SplitRow, sup: Supply, gross: u128, min_tokens: u64, walk_steps: u8, u: &mut Undo, memo: &mut M) -> Result<BookBuy, MathError> {
    let acc = book.fee_acc_with(memo);
    buy_acc(book, row, sup, gross, min_tokens, walk_steps, u, acc, None)
}

#[inline(always)]
#[allow(clippy::too_many_arguments)]
fn buy_acc<M: Lg>(book: &mut Book, row: &SplitRow, sup: Supply, gross: u128, min_tokens: u64, walk_steps: u8, u: &mut Undo, acc: FeeAcc<M>, ts: Option<&mut Overlay>) -> Result<BookBuy, MathError> {
    let ppm = acc.pre;
    let budget = net_from_gross(gross, &ppm);
    if budget == 0 {
        return Err(MathError::NothingToDo);
    }
    let before = book.sqrt_p;
    u.start(book);
    let r = buy_inner(book, row, sup, gross, min_tokens, budget, acc, before, walk_steps, u, ts);
    if r.is_err() {
        u.rollback(book);
    }
    r
}

fn pots_of(sp: &Split) -> (Pots, Pots) {
    (Pots { c: sp.c_add, k: sp.k_add }, Pots { c: sp.c_take, k: sp.k_take })
}

fn upgrade(b: &mut Book, row: &SplitRow, sup: Supply) -> Result<(), MathError> {
    if b.kpot {
        return Ok(());
    }
    let circ = if b.accumulating { s_circ(b, sup)? } else { 0 };
    kpot_upgrade(b, row, circ)
}

#[allow(clippy::too_many_arguments)]
fn buy_inner<M: Lg>(b: &mut Book, row: &SplitRow, sup: Supply, gross: u128, min: u64, budget: u128, mut acc: FeeAcc<M>, before: Sqrt, walk_steps: u8, u: &mut Undo, mut ts: Option<&mut Overlay>) -> Result<BookBuy, MathError> {
    let ppm = acc.pre;
    upgrade(b, row, sup)?;
    let (p0, lmax0) = (b.sqrt_p, b.sqrt_l_max);
    let f0 = if b.accelerated() && ts.is_some() { super::release::backed_sqrt(b, s_circ(b, sup)?) } else { b.sqrt_f };
    if let Some(o) = ts.as_deref_mut() {
        o.start_buy();
    }
    let mut walked = b.walk_up_opt(budget, WalkUp::default(), &mut acc, walk_steps, u, ts.as_deref_mut())?;
    let c = cheaper(&ppm, &b.fees_at_memo(b.sqrt_p, &mut acc.memo));
    if c != ppm && walked.tokens > 0 {
        let spent = walked.money.checked_add(fee_total(&acc.legs())).ok_or(MathError::Overflow)?;
        let budget2 = net_from_gross(gross.checked_sub(spent).ok_or(MathError::Overflow)?, &c);
        if budget2 > 0 {
            walked = b.walk_up_opt(budget2, walked, &mut acc, walk_steps, u, ts.as_deref_mut())?;
        }
    }
    if walked.tokens == 0 {
        return Err(if b.tokens_held() == 0 { MathError::BookEmpty } else { MathError::NothingToDo });
    }
    if walked.tokens < min {
        return Err(MathError::SlippageExceeded);
    }
    let fees = acc.legs();
    let paid = walked.money.checked_add(fee_total(&fees)).ok_or(MathError::Overflow)?;
    let refund = gross.checked_sub(paid).ok_or(MathError::Overflow)?;
    let asc_fee = if b.accelerated() { share_pots(fees[LEG_BACKING], row) } else { Pots::default() };
    if !b.accelerated() {
        b.floor = add(b.floor, fees[LEG_BACKING])?;
    }
    let (mut sp, mut rl) = (Split::default(), Relay::default());
    let mut accelerated_now = None;
    let ts_sum = match ts.as_deref_mut() {
        Some(o) => ts_proceeds(o, f0, row.c_share_bps, b.accelerated())?,
        None => TsSum::default(),
    };
    if ts_sum.any && !b.accumulating {
        return Err(MathError::Overflow);
    }
    if b.accumulating {
        let s_new = s_circ(b, sup)?.checked_add(ts_sum.tokens).ok_or(MathError::Overflow)?;
        let inp = SplitIn {
            sqrt_f: b.sqrt_f,
            sqrt_p1: b.sqrt_p,
            f_total: add(b.f_own(), ts_sum.f)?,
            f_claims: b.f_claims(),
            c0: b.c_money(),
            k0: b.k_money(),
            held: b.ck_held(),
            s_new,
            fees: fee_total(&fees),
        };
        if !u.bought().is_empty() {
            sp = if b.accelerated() { split_accelerated(row, u.bought())? } else { split(row, &b.ranges[..b.n_ranges as usize], &inp, u.bought())? };
            b.floor = add(b.floor, sp.d_f)?;
            b.sqrt_f = sp.sqrt_f_new;
        }
        if ts_sum.any {
            b.floor = add(b.floor, ts_sum.f)?;
            fold(&mut sp, &ts_sum)?;
        }
        let (mut add, take) = pots_of(&sp);
        add.c += asc_fee.c;
        add.k += asc_fee.k;
        rl = relay_pots_walked(b, row, add, take, s_new, p0, lmax0)?;
        if super::release::stack_sold_out(b)? {
            let c = s_circ(b, sup)?;
            accelerated_now = Some(super::release::accelerate_move(b, row, c)?.to_team);
        }
    }
    Ok(BookBuy {
        gross,
        net: walked.money,
        refund,
        tokens: walked.tokens,
        fees,
        from_resale: walked.from_resale,
        from_first: walked.from_first,
        steps: walked.steps,
        budget_hit: walked.budget_hit,
        accumulating_now: walked.accumulating_now,
        bonding_money: walked.bonding_money,
        sqrt_before: before,
        sqrt_after: b.sqrt_p,
        split: sp,
        relay: rl,
        accelerated_now,
    })
}

fn share_pots(x: u128, row: &SplitRow) -> Pots {
    let (c, k) = super::split::share_split(x, row.c_share_bps);
    Pots { c, k }
}

fn add(a: u128, b: u128) -> Result<u128, MathError> {
    a.checked_add(b).ok_or(MathError::Overflow)
}

#[derive(Clone, Copy, Debug, Default)]
struct TsSum {
    any: bool,
    tokens: u64,
    f: u128,
    c: u128,
    k: u128,
    booked: [u128; 4],
}

#[inline(never)]
fn ts_proceeds(o: &mut Overlay, sqrt_f0: Sqrt, c_share_bps: u16, accelerated: bool) -> Result<TsSum, MathError> {
    let mut t = TsSum::default();
    for k in 0..TS_MAX {
        let s = o.sold[k];
        if s.tokens == 0 && s.money == 0 {
            continue;
        }
        let cost = flat_money_for_tokens(sqrt_f0, s.tokens as u128, Round::Up).ok_or(MathError::Overflow)?;
        let cost = if accelerated && sqrt_f0 == 0 { s.money } else if accelerated { cost.min(s.money) } else { cost };
        let mut pr = tail_stack::split(s.money, cost, o.platform_ppm, o.floor_ppm, &o.ranges[k].terms, c_share_bps)
            .map_err(|_| MathError::Overflow)?;
        if accelerated {
            let (c, kk) = super::split::share_split(pr.f, c_share_bps);
            pr.c = add(pr.c, c)?;
            pr.k = add(pr.k, kk)?;
            pr.f = 0;
        }
        o.proceeds[k] = pr;
        t.any = true;
        t.tokens = t.tokens.checked_add(s.tokens).ok_or(MathError::Overflow)?;
        t.f = add(t.f, pr.f)?;
        t.c = add(t.c, pr.c)?;
        t.k = add(t.k, pr.k)?;
        for (b, x) in t.booked.iter_mut().zip([pr.team, pr.holders, pr.platform, pr.floor]) {
            *b = add(*b, x)?;
        }
    }
    Ok(t)
}

fn fold(sp: &mut Split, t: &TsSum) -> Result<(), MathError> {
    sp.d_f = add(sp.d_f, t.f)?;
    sp.c_add = add(sp.c_add, t.c)?;
    sp.k_add = add(sp.k_add, t.k)?;
    sp.ck_add = add(sp.ck_add, add(t.c, t.k)?)?;
    for (b, x) in sp.booked.iter_mut().zip(t.booked) {
        *b = add(*b, x)?;
        sp.ms = add(sp.ms, x)?;
    }
    Ok(())
}

#[inline(never)]
pub fn sell_with(book: &mut Book, row: &SplitRow, sup: Supply, tokens: u64, min_out: u128, u: &mut Undo) -> Result<BookSell, MathError> {
    sell_memo(book, row, sup, tokens, min_out, u, super::fees::LgMemo::default())
}

pub fn sell_with_memo<M: Lg + ?Sized>(book: &mut Book, row: &SplitRow, sup: Supply, tokens: u64, min_out: u128, u: &mut Undo, memo: &mut M) -> Result<BookSell, MathError> {
    sell_memo(book, row, sup, tokens, min_out, u, memo)
}

#[inline(always)]
fn sell_memo<M: Lg>(book: &mut Book, row: &SplitRow, sup: Supply, tokens: u64, min_out: u128, u: &mut Undo, memo: M) -> Result<BookSell, MathError> {
    if tokens == 0 {
        return Err(MathError::NothingToDo);
    }
    let before = book.sqrt_p;
    u.start(book);
    let r = sell_inner(book, row, sup, tokens, min_out, before, u, memo);
    if r.is_err() {
        u.rollback(book);
    }
    r
}

#[allow(clippy::too_many_arguments)]
fn sell_inner<M: Lg>(b: &mut Book, row: &SplitRow, sup: Supply, tokens: u64, min: u128, before: Sqrt, u: &mut Undo, memo: M) -> Result<BookSell, MathError> {
    let mut acc = b.fee_acc_with(memo);
    upgrade(b, row, sup)?;
    let walked = b.walk_down_acc(tokens, &mut acc, u)?;
    let fees = acc.legs();
    let total = fee_total(&fees);
    if walked.tokens == 0 || walked.money <= total {
        return Err(if walked.money == 0 && b.money_held() == 0 {
            MathError::BookEmpty
        } else {
            MathError::NothingToDo
        });
    }
    let out = walked.money - total;
    if out < min {
        return Err(MathError::SlippageExceeded);
    }
    let asc_fee = if b.accelerated() { share_pots(fees[LEG_BACKING], row) } else { Pots::default() };
    if !b.accelerated() {
        b.floor = add(b.floor, fees[LEG_BACKING])?;
    }
    let rl = if b.accumulating { relay_pots(b, row, asc_fee, Pots::default(), s_circ(b, sup)?)? } else { Relay::default() };
    let rc = super::recycle::recycle(b, row.recycle);
    Ok(BookSell {
        tokens_in: tokens,
        unfilled: tokens - walked.tokens,
        gross: walked.money,
        fees,
        out,
        steps: walked.steps,
        sqrt_before: before,
        sqrt_after: b.sqrt_p,
        from_f: walked.from_f,
        from_k: walked.from_k,
        from_c: walked.from_c,
        relay: rl,
        recycled: rc.tokens,
        recycle_kept: rc.kept,
    })
}

#[cfg(not(target_os = "solana"))]
pub fn buy(book: &mut Book, row: &SplitRow, sup: Supply, gross: u128, min_tokens: u64) -> Result<BookBuy, MathError> {
    let mut u = Undo::EMPTY;
    buy_with(book, row, sup, gross, min_tokens, &mut u)
}

#[cfg(not(target_os = "solana"))]
pub fn sell(book: &mut Book, row: &SplitRow, sup: Supply, tokens: u64, min_out: u128) -> Result<BookSell, MathError> {
    let mut u = Undo::EMPTY;
    sell_with(book, row, sup, tokens, min_out, &mut u)
}

pub fn quote_buy_mut(book: &mut Book, row: &SplitRow, sup: Supply, gross: u128, u: &mut Undo) -> Result<BookBuy, MathError> {
    let r = buy_with(book, row, sup, gross, 0, u);
    if r.is_ok() {
        u.rollback(book);
    }
    r
}

pub fn quote_sell_mut(book: &mut Book, row: &SplitRow, sup: Supply, tokens: u64, u: &mut Undo) -> Result<BookSell, MathError> {
    let row = &no_recycle(row);
    let r = sell_with(book, row, sup, tokens, 0, u);
    if r.is_ok() {
        u.rollback(book);
    }
    r
}

fn no_recycle(row: &SplitRow) -> SplitRow {
    SplitRow { recycle: super::recycle::RECYCLE_OFF, ..*row }
}

#[cfg(not(target_os = "solana"))]
pub fn quote_buy(book: &Book, row: &SplitRow, sup: Supply, gross: u128) -> Result<BookBuy, MathError> {
    let mut c = *book;
    buy(&mut c, row, sup, gross, 0)
}

#[cfg(not(target_os = "solana"))]
pub fn quote_sell(book: &Book, row: &SplitRow, sup: Supply, tokens: u64) -> Result<BookSell, MathError> {
    let mut c = *book;
    sell(&mut c, row, sup, tokens, 0)
}

#[cfg(not(target_os = "solana"))]
pub fn quote_buy_with_memo<M: Lg + ?Sized>(book: &Book, row: &SplitRow, sup: Supply, gross: u128, memo: &mut M) -> Result<BookBuy, MathError> {
    let mut c = *book;
    let mut u = Undo::EMPTY;
    buy_steps_with_memo(&mut c, row, sup, gross, 0, MAX_WALK_STEPS, &mut u, memo)
}

#[cfg(not(target_os = "solana"))]
pub fn quote_sell_with_memo<M: Lg + ?Sized>(book: &Book, row: &SplitRow, sup: Supply, tokens: u64, memo: &mut M) -> Result<BookSell, MathError> {
    let mut c = *book;
    let mut u = Undo::EMPTY;
    sell_with_memo(&mut c, row, sup, tokens, 0, &mut u, memo)
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct BuyQuote {
    pub gross: u128,
    pub net: u128,
    pub refund: u128,
    pub tokens: u64,
    pub fees: [u128; FEE_LEGS],
    pub from_resale: u64,
    pub from_first: u64,
    pub steps: u8,
    pub budget_hit: bool,
    pub accumulating_now: bool,
    pub bonding_money: u128,
    pub sqrt_before: Sqrt,
    pub sqrt_after: Sqrt,
    pub next: Option<Point>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct SellQuote {
    pub tokens_in: u64,
    pub unfilled: u64,
    pub gross: u128,
    pub fees: [u128; FEE_LEGS],
    pub out: u128,
    pub steps: u8,
    pub sqrt_before: Sqrt,
    pub sqrt_after: Sqrt,
    pub from_f: u128,
    pub from_k: u128,
    pub from_c: u128,
    pub next: Option<Point>,
}

#[cfg(not(target_os = "solana"))]
std::thread_local! {
    static QUOTE_UNDO: core::cell::RefCell<Undo> = const { core::cell::RefCell::new(Undo::EMPTY) };
}

#[cfg(not(target_os = "solana"))]
#[inline(always)]
fn with_quote_undo<R>(f: impl FnOnce(&mut Undo) -> R) -> R {
    QUOTE_UNDO.with(|c| match c.try_borrow_mut() {
        Ok(mut u) => f(&mut u),
        Err(_) => {
            let mut fresh = Undo::EMPTY;
            f(&mut fresh)
        }
    })
}

#[cfg(not(target_os = "solana"))]
struct QuoteBook {
    book: Book,
    id: u64,
    clean: bool,
    hint: Option<super::book::ScanHint>,
}

#[cfg(not(target_os = "solana"))]
std::thread_local! {
    static QUOTE_BOOK: core::cell::RefCell<Option<Box<QuoteBook>>> = const { core::cell::RefCell::new(None) };
}

#[cfg(not(target_os = "solana"))]
#[inline(always)]
fn with_quote_book(cps: &super::book::WalkCheckpoints, f: impl FnOnce(&mut Book, &mut Undo, &mut bool)) {
    with_quote_undo(|u| {
        QUOTE_BOOK.with(|c| match c.try_borrow_mut() {
            Ok(mut slot) => {
                let base = cps.book();
                let s = match &mut *slot {
                    Some(s) => {
                        if s.id != cps.id() || !s.clean {
                            s.book = *base;
                            s.id = cps.id();
                            s.hint = super::book::ScanHint::of(&s.book);
                        }
                        s
                    }
                    None => {
                        let s = slot.insert(Box::new(QuoteBook { book: *base, id: cps.id(), clean: true, hint: None }));
                        s.hint = super::book::ScanHint::of(&s.book);
                        s
                    }
                };
                s.clean = false;
                let mut dirty = false;
                super::book::ScanHint::with(s.hint, || f(&mut s.book, u, &mut dirty));
                if !dirty {
                    u.reset_quote_book(&mut s.book, base);
                    s.clean = true;
                }
            }
            Err(_) => f(&mut cps.book().clone(), u, &mut false),
        })
    })
}

#[cfg(not(target_os = "solana"))]
#[doc(hidden)]
pub fn quote_scratch_is_base(cps: &super::book::WalkCheckpoints) -> Option<bool> {
    QUOTE_BOOK.with(|c| {
        let slot = c.borrow();
        let s = slot.as_ref()?;
        (s.clean && s.id == cps.id()).then(|| s.book == *cps.book())
    })
}

#[cfg(not(target_os = "solana"))]
pub fn quote_buy_lite<M: Lg + ?Sized>(book: &Book, row: &SplitRow, sup: Supply, gross: u128, walk_steps: u8, point: bool, memo: &mut M) -> Result<BuyQuote, MathError> {
    with_quote_undo(|u| quote_buy_lite_in(&mut book.clone(), None, row, sup, gross, walk_steps, point, memo, u, &mut false))
}

#[cfg(not(target_os = "solana"))]
pub fn quote_buy_cp<M: Lg + ?Sized>(cps: &super::book::WalkCheckpoints, row: &SplitRow, sup: Supply, gross: u128, walk_steps: u8, point: bool, memo: &mut M) -> Result<BuyQuote, MathError> {
    let mut out = None;
    with_quote_book(cps, |b, u, dirty| out = Some(quote_buy_lite_in(b, Some(cps), row, sup, gross, walk_steps, point, memo, u, dirty)));
    out.unwrap_or(Err(MathError::Overflow))
}

#[cfg(not(target_os = "solana"))]
#[allow(clippy::too_many_arguments)]
fn quote_buy_lite_in<M: Lg + ?Sized>(b: &mut Book, cps: Option<&super::book::WalkCheckpoints>, row: &SplitRow, sup: Supply, gross: u128, walk_steps: u8, point: bool, memo: &mut M, u: &mut Undo, dirty: &mut bool) -> Result<BuyQuote, MathError> {
    let cps = if b.kpot { cps } else { None };
    *dirty |= !b.kpot;
    upgrade(b, row, sup)?;
    let mut acc = match cps {
        Some(cps) => FeeAcc::with_memo(cps.pre(), memo),
        None => b.fee_acc_with(memo),
    };
    let ppm = acc.pre;
    let budget = net_from_gross(gross, &ppm);
    if budget == 0 {
        return Err(MathError::NothingToDo);
    }
    let before = b.sqrt_p;
    let lmax0 = b.sqrt_l_max;
    u.start_quote();
    let mut walked = match cps {
        Some(cps) => cps.walk_up(b, budget, &mut acc, walk_steps, u)?,
        None => b.walk_up_from(budget, WalkUp::default(), &mut acc, walk_steps, u)?,
    };
    let c = cheaper(&ppm, &b.fees_at_memo(b.sqrt_p, &mut acc.memo));
    if c != ppm && walked.tokens > 0 {
        let spent = walked.money.checked_add(fee_total(&acc.legs())).ok_or(MathError::Overflow)?;
        let budget2 = net_from_gross(gross.checked_sub(spent).ok_or(MathError::Overflow)?, &c);
        if budget2 > 0 {
            walked = b.walk_up_from(budget2, walked, &mut acc, walk_steps, u)?;
        }
    }
    if walked.tokens == 0 {
        return Err(if b.tokens_held() == 0 { MathError::BookEmpty } else { MathError::NothingToDo });
    }
    let fees = acc.legs();
    let paid = walked.money.checked_add(fee_total(&fees)).ok_or(MathError::Overflow)?;
    let refund = gross.checked_sub(paid).ok_or(MathError::Overflow)?;
    let asc_fee = if b.accelerated() { share_pots(fees[LEG_BACKING], row) } else { Pots::default() };
    if !b.accelerated() {
        b.floor = add(b.floor, fees[LEG_BACKING])?;
    }
    if b.accumulating {
        let s_new = s_circ(b, sup)?;
        if point && !super::marginal::range_sells_at(b, b.sqrt_p) {
            let inp = SplitIn {
                sqrt_f: b.sqrt_f,
                sqrt_p1: b.sqrt_p,
                f_total: b.f_own(),
                f_claims: b.f_claims(),
                c0: b.c_money(),
                k0: b.k_money(),
                held: b.ck_held(),
                s_new,
                fees: fee_total(&fees),
            };
            let mut sp = Split::default();
            if !u.bought().is_empty() {
                sp = if b.accelerated() { split_accelerated(row, u.bought())? } else { split(row, &b.ranges[..b.n_ranges as usize], &inp, u.bought())? };
                b.floor = add(b.floor, sp.d_f)?;
                b.sqrt_f = sp.sqrt_f_new;
            }
            let (mut add, take) = pots_of(&sp);
            add.c += asc_fee.c;
            add.k += asc_fee.k;
            if !super::relay::relay_keeps_the_ask(b, add, take) || super::release::stack_sold_out(b)? {
                *dirty = true;
                relay_pots_walked(b, row, add, take, s_new, before, lmax0)?;
                if super::release::stack_sold_out(b)? {
                    let c = s_circ(b, sup)?;
                    super::release::accelerate_move(b, row, c)?;
                }
            }
        }
    }
    let next = if point { super::marginal::buy_point_with(b, &mut acc.memo) } else { None };
    Ok(BuyQuote {
        gross,
        net: walked.money,
        refund,
        tokens: walked.tokens,
        fees,
        from_resale: walked.from_resale,
        from_first: walked.from_first,
        steps: walked.steps,
        budget_hit: walked.budget_hit,
        accumulating_now: walked.accumulating_now,
        bonding_money: walked.bonding_money,
        sqrt_before: before,
        sqrt_after: b.sqrt_p,
        next,
    })
}

#[cfg(not(target_os = "solana"))]
pub fn quote_sell_lite<M: Lg + ?Sized>(book: &Book, row: &SplitRow, sup: Supply, tokens: u64, point: bool, memo: &mut M) -> Result<SellQuote, MathError> {
    if tokens == 0 {
        return Err(MathError::NothingToDo);
    }
    let next = if point { SellNext::Relaid } else { SellNext::None };
    with_quote_undo(|u| quote_sell_lite_in(&mut book.clone(), None, row, sup, tokens, next, memo, u, &mut false))
}

#[cfg(not(target_os = "solana"))]
pub fn quote_sell_cp<M: Lg + ?Sized>(cps: &super::book::WalkCheckpoints, row: &SplitRow, sup: Supply, tokens: u64, point: bool, memo: &mut M) -> Result<SellQuote, MathError> {
    if tokens == 0 {
        return Err(MathError::NothingToDo);
    }
    let next = if point { SellNext::Relaid } else { SellNext::None };
    let mut out = None;
    with_quote_book(cps, |b, u, dirty| out = Some(quote_sell_lite_in(b, Some(cps), row, sup, tokens, next, memo, u, dirty)));
    out.unwrap_or(Err(MathError::Overflow))
}

#[cfg(not(target_os = "solana"))]
pub fn quote_sell_lite_end<M: Lg + ?Sized>(book: &Book, row: &SplitRow, sup: Supply, tokens: u64, memo: &mut M) -> Result<SellQuote, MathError> {
    if tokens == 0 {
        return Err(MathError::NothingToDo);
    }
    with_quote_undo(|u| quote_sell_lite_in(&mut book.clone(), None, row, sup, tokens, SellNext::WalkEnd, memo, u, &mut false))
}

#[cfg(not(target_os = "solana"))]
pub fn quote_sell_cp_end<M: Lg + ?Sized>(cps: &super::book::WalkCheckpoints, row: &SplitRow, sup: Supply, tokens: u64, memo: &mut M) -> Result<SellQuote, MathError> {
    if tokens == 0 {
        return Err(MathError::NothingToDo);
    }
    let mut out = None;
    with_quote_book(cps, |b, u, dirty| out = Some(quote_sell_lite_in(b, Some(cps), row, sup, tokens, SellNext::WalkEnd, memo, u, dirty)));
    out.unwrap_or(Err(MathError::Overflow))
}

#[cfg(not(target_os = "solana"))]
#[derive(Clone, Copy, PartialEq, Eq)]
enum SellNext {
    None,
    Relaid,
    WalkEnd,
}

#[cfg(not(target_os = "solana"))]
#[allow(clippy::too_many_arguments)]
fn quote_sell_lite_in<M: Lg + ?Sized>(b: &mut Book, cps: Option<&super::book::WalkCheckpoints>, row: &SplitRow, sup: Supply, tokens: u64, want: SellNext, memo: &mut M, u: &mut Undo, dirty: &mut bool) -> Result<SellQuote, MathError> {
    let cps = if b.kpot { cps } else { None };
    *dirty |= !b.kpot;
    upgrade(b, row, sup)?;
    let before = b.sqrt_p;
    u.start_quote();
    let mut acc = match cps {
        Some(cps) => FeeAcc::with_memo(cps.pre(), memo),
        None => b.fee_acc_with(memo),
    };
    let walked = match cps {
        Some(cps) => cps.walk_down(b, tokens, &mut acc, u)?,
        None => b.walk_down_acc(tokens, &mut acc, u)?,
    };
    let fees = acc.legs();
    let total = fee_total(&fees);
    if walked.tokens == 0 || walked.money <= total {
        return Err(if walked.money == 0 && b.money_held() == 0 { MathError::BookEmpty } else { MathError::NothingToDo });
    }
    let out = walked.money - total;
    let end = if want == SellNext::WalkEnd { super::marginal::sell_point_with(b, &mut acc.memo) } else { None };
    let asc_fee = if b.accelerated() { share_pots(fees[LEG_BACKING], row) } else { Pots::default() };
    if !b.accelerated() {
        b.floor = add(b.floor, fees[LEG_BACKING])?;
    }
    if b.accumulating {
        let circ = s_circ(b, sup)?;
        if want == SellNext::Relaid {
            *dirty = true;
            relay_pots(b, row, asc_fee, Pots::default(), circ)?;
            super::recycle::recycle(b, row.recycle);
        }
    }
    let next = match want {
        SellNext::Relaid => super::marginal::sell_point_with(b, &mut acc.memo),
        SellNext::WalkEnd => end,
        SellNext::None => None,
    };
    Ok(SellQuote {
        tokens_in: tokens,
        unfilled: tokens - walked.tokens,
        gross: walked.money,
        fees,
        out,
        steps: walked.steps,
        sqrt_before: before,
        sqrt_after: b.sqrt_p,
        from_f: walked.from_f,
        from_k: walked.from_k,
        from_c: walked.from_c,
        next,
    })
}

#[cfg(not(target_os = "solana"))]
pub fn buy_min_tokens(b: &Book, row: &SplitRow, sup: Supply, gross: u128, slippage_bps: u16) -> Result<u64, MathError> {
    buy_min_tokens_steps(b, row, sup, gross, slippage_bps, MAX_WALK_STEPS)
}

#[cfg(not(target_os = "solana"))]
pub fn buy_min_tokens_steps(b: &Book, row: &SplitRow, sup: Supply, gross: u128, slippage_bps: u16, walk_steps: u8) -> Result<u64, MathError> {
    if slippage_bps > 10_000 {
        return Err(MathError::VaultShareOutOfRange);
    }
    if slippage_bps == 10_000 {
        return Ok(0);
    }
    let less = gross.checked_mul(10_000 - slippage_bps as u128).ok_or(MathError::Overflow)? / 10_000;
    let mut b = *b;
    let mut u = Undo::EMPTY;
    Ok(buy_steps_with(&mut b, row, sup, less, 0, walk_steps, &mut u)?.tokens)
}
