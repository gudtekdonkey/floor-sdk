// SPDX-License-Identifier: Apache-2.0
mod fixture;

use std::time::Instant;

use assert_no_alloc::assert_no_alloc;
use floor_amm_solana::quote::QuoteState;
use floor_amm_solana::quote_mint::QuoteMint;
use titan_integration_template::your_venue::FloorVenue;
use rand::{Rng, SeedableRng};
use solana_pubkey::Pubkey;
use titan_integration_template::trading_venue::{QuoteRequest, SwapType, TradingVenue};

#[cfg(debug_assertions)]
#[global_allocator]
static A: assert_no_alloc::AllocDisabler = assert_no_alloc::AllocDisabler;

fn exact_in(input_mint: Pubkey, output_mint: Pubkey, amount: u64) -> QuoteRequest {
    QuoteRequest { input_mint, output_mint, amount, swap_type: SwapType::ExactIn }
}

fn rng() -> rand::rngs::StdRng {
    rand::rngs::StdRng::seed_from_u64(0x7174_616e_5345_4544)
}

fn log_uniform(rng: &mut rand::rngs::StdRng, lo: u64, hi: u64) -> u64 {
    let r: f64 = rng.random();
    (((lo as f64).ln() + r * ((hi as f64).ln() - (lo as f64).ln())).exp() as u64).clamp(lo, hi)
}

fn geometric_grid(lb: u64, ub: u64, n: usize) -> Vec<u64> {
    let mut p: Vec<u64> = (0..n).map(|i| (((lb as f64).ln() + i as f64 / (n - 1) as f64 * ((ub as f64).ln() - (lb as f64).ln())).exp() as u64).clamp(lb, ub)).collect();
    p.sort();
    p.dedup();
    p
}

async fn each(mut f: impl FnMut(&str, &FloorVenue, &floor_amm_solana::layout::LaunchV2Account, Pubkey, Pubkey, u64, u64)) {
    for s in fixture::states() {
        let (v, l) = fixture::venue(&s).await;
        assert!(v.initialized(), "{}: a live launch quoted in a plain mint is routable", s.name);
        assert_eq!(v.get_token_info().len(), 2);
        for (i, o) in v.directions_num() {
            let (lb, ub) = v.bounds(i, o).unwrap_or_else(|e| panic!("{}: bounds {i}->{o}: {e}", s.name));
            let im = v.get_token(i as usize).unwrap().pubkey;
            let om = v.get_token(o as usize).unwrap().pubkey;
            f(&format!("{} {}", s.name, if i == 0 { "sell" } else { "buy" }), &v, &l, im, om, lb, ub);
        }
    }
}

#[tokio::test]
async fn construction_and_bounds_allocate_nothing() {
    let mut bad = vec![];
    each(|name, v, _, im, om, _, _| {
        let (i, o) = if v.is_buy(&im, &om).unwrap() { (1, 0) } else { (0, 1) };
        let (lower, upper) = assert_no_alloc(|| v.bounds(i, o)).expect("bounds");
        assert!(lower < upper, "{name}: lower < upper");
        for (edge, amount) in [("lower", lower), ("upper", upper)] {
            let q = assert_no_alloc(|| v.quote(exact_in(im, om, amount))).expect("quote");
            if q.not_enough_liquidity || q.expected_output == 0 || q.price <= 0.0 {
                bad.push(format!("{name}: {edge} bound {amount}: nel {} out {} price {}", q.not_enough_liquidity, q.expected_output, q.price));
            }
        }
        println!("{name}: bounds [{lower}, {upper}]");
    })
    .await;
    assert!(bad.is_empty(), "bounds:\n{}", bad.join("\n"));
}

#[tokio::test]
async fn quotable_directions() {
    for s in fixture::states() {
        let (v, _) = fixture::venue(&s).await;
        let d = v.directions_num();
        if s.name == "P3/USDC/window-half" {
            assert!(!d.contains(&(1, 0)), "{}: no buy size clears the rounding floor", s.name);
            let e = v.bounds(1, 0).expect_err("bounds refuse a cap under min_size");
            println!("{}: {e:?}", s.name);
            assert!(format!("{e:?}").contains("no size clears the rounding floor"), "{}: refused for the rounding floor", s.name);
        } else {
            assert!(d.contains(&(1, 0)), "{}: the buy is quotable", s.name);
        }
        let sell_expected = !s.name.ends_with("/open") && s.name != "P3/USDC/window-half";
        assert_eq!(d.contains(&(0, 1)), sell_expected, "{}: the sell is quotable once a buy funds the bid", s.name);
    }
}

#[tokio::test]
async fn zero_input_spot_price() {
    each(|name, v, _, im, om, _, _| {
        let q = v.quote(exact_in(im, om, 0)).expect("a zero-input quote does not error");
        assert_eq!(q.expected_output, 0, "{name}");
        assert!(q.price > 0.0, "{name}: spot price {}", q.price);
    })
    .await;
}

#[tokio::test]
async fn output_monotone() {
    let mut r = rng();
    each(|name, v, _, im, om, lb, ub| {
        let mut a: Vec<u64> = (0..50).map(|_| log_uniform(&mut r, lb, ub)).collect();
        a.sort();
        let mut prev = 0;
        for x in a {
            let out = v.quote(exact_in(im, om, x)).unwrap().expected_output;
            assert!(prev <= out, "{name}: output not monotone: {prev} > {out} at {x}");
            prev = out;
        }
    })
    .await;
}

#[tokio::test]
async fn price_monotone() {
    const REL_TOL: f64 = 1e-3;
    let mut r = rng();
    each(|name, v, _, im, om, lb, ub| {
        let mut a: Vec<u64> = (0..200).map(|_| log_uniform(&mut r, lb, ub)).collect();
        a.sort();
        let mut prev = f64::INFINITY;
        for x in a {
            let p = v.quote(exact_in(im, om, x)).unwrap().price;
            assert!(p > 0.0, "{name}: price {p} at {x}");
            assert!(p <= prev * (1.0 + REL_TOL), "{name}: price not non-increasing: {prev} -> {p} at {x}");
            prev = p;
        }
    })
    .await;
}

#[tokio::test]
async fn mean_value_theorem() {
    const REL_TOL: f64 = 1e-5;
    const OUT_QUANTUM: f64 = 2.0;
    let (mut pairs, mut worst, mut bad) = (0usize, 0f64, vec![]);
    each(|name, v, _, im, om, lb, ub| {
        let mut first = None;
        let mut n_bad = 0;
        for w in geometric_grid(lb, ub, 64).windows(2) {
            let (a, b) = (w[0], w[1]);
            let qa = v.quote(exact_in(im, om, a)).unwrap();
            let qb = v.quote(exact_in(im, om, b)).unwrap();
            if qb.expected_output <= qa.expected_output {
                continue;
            }
            pairs += 1;
            let chord = (qb.expected_output - qa.expected_output) as f64 / (b - a) as f64;
            let atol = OUT_QUANTUM / (b - a) as f64;
            worst = f64::max(worst, f64::max(chord / qa.price - 1.0, 1.0 - chord / qb.price));
            let ok = qb.price <= qa.price * (1.0 + REL_TOL) && chord <= qa.price * (1.0 + REL_TOL) + atol && chord >= qb.price * (1.0 - REL_TOL) - atol;
            if !ok {
                n_bad += 1;
                first.get_or_insert(format!("[{a}, {b}]: f'(a)={} chord={chord} f'(b)={}", qa.price, qb.price));
                if std::env::var("MVT_ALL").is_ok() { println!("BAD {name} [{a}, {b}] out {}..{} f'(a)={} chord={chord} f'(b)={}", qa.expected_output, qb.expected_output, qa.price, qb.price); }
            }
        }
        if let Some(f) = first {
            bad.push(format!("{name}: {n_bad} intervals, first {f}"));
        }
    })
    .await;
    println!("mean value: {pairs} chords, worst excess {worst:e} (positive = outside before slack)");
    assert!(bad.is_empty(), "mean value bracket broken:\n{}", bad.join("\n"));
}

#[tokio::test]
async fn sell_price_is_the_walk_end_point() {
    use floor_math::v2::book::Undo;
    use floor_math::v2::fees::LgMemo;
    use floor_math::v2::marginal;
    let mut r = rng();
    let mut n = 0usize;
    each(|name, v, _, im, om, lb, ub| {
        if v.is_buy(&im, &om).unwrap() {
            return;
        }
        let c = v.cached().unwrap();
        let mut a = geometric_grid(lb, ub, 64);
        a.extend((0..100).map(|_| log_uniform(&mut r, lb, ub)));
        for x in a {
            let q = v.quote(exact_in(im, om, x)).unwrap();
            let mut b = c.book;
            let mut u = Undo::EMPTY;
            let mut acc = b.fee_acc_with(LgMemo::default());
            let w = b.walk_down_acc(x, &mut acc, &mut u).expect("the walk");
            assert!(w.tokens > 0, "{name}: {x} fills");
            let want = c.rate_at(false, marginal::sell_point_with(&b, &mut LgMemo::default()));
            assert_eq!(q.price.to_bits(), want.to_bits(), "{name}: sell {x}: price {} vs the walk-end point {want}", q.price);
            n += 1;
        }
    })
    .await;
    println!("{n} sell prices are the walk-end point");
    assert!(n > 1000);
}

#[tokio::test]
async fn quoting_speed() {
    let mut r = rng();
    let (mut worst, mut slow) = (0f64, vec![]);
    each(|name, v, _, im, om, lb, ub| {
        let a: Vec<u64> = (0..10_000).map(|_| log_uniform(&mut r, lb, ub)).collect();
        let t = Instant::now();
        for x in a {
            let _ = std::hint::black_box(v.quote(exact_in(im, om, x)).unwrap());
        }
        let avg = t.elapsed().as_secs_f64() / 10_000.0;
        worst = worst.max(avg);
        println!("{name}: {:.0} ns per quote", avg * 1e9);
        if avg >= 0.000_001 {
            slow.push(format!("{name}: {:.0} ns", avg * 1e9));
        }
    })
    .await;
    if !cfg!(debug_assertions) {
        assert!(slow.is_empty(), "quoting too slow (template: under 1 µs average):\n{}", slow.join("\n"));
    }
    println!("quoting speed: worst {:.0} ns (debug_assertions {})", worst * 1e9, cfg!(debug_assertions));
}

#[tokio::test]
async fn amounts_equal_the_shared_quote() {
    let mut r = rng();
    let (mut n, mut drained, mut dusty, mut worst_dust) = (0, 0, 0, 0f64);
    each(|name, v, l, im, om, lb, ub| {
        let is_buy = v.is_buy(&im, &om).unwrap();
        let qs = QuoteState::new(l, QuoteMint::default());
        let mut a: Vec<u64> = (0..100).map(|_| log_uniform(&mut r, lb, ub.saturating_mul(4))).collect();
        a.extend([1, lb, ub, ub + 1]);
        for x in a {
            let t = v.quote(exact_in(im, om, x)).unwrap();
            match qs.quote(is_buy, x, 800) {
                Ok(s) => {
                    assert_eq!((t.amount, t.expected_output), (s.in_amount, s.out_amount), "{name}: at {x}");
                    let drains = !is_buy && t.price == 0.0;
                    let dust = is_buy && s.not_enough_liquidity && !t.not_enough_liquidity && t.price > 0.0;
                    if dust {
                        worst_dust = worst_dust.max((x - t.amount) as f64 / x as f64);
                    }
                    assert_eq!(t.not_enough_liquidity, (s.not_enough_liquidity && !dust) || drains, "{name}: at {x}");
                    drained += drains as usize;
                    dusty += dust as usize;
                }
                Err(_) => assert!(t.not_enough_liquidity, "{name}: the shared quote refuses {x}; the venue says not enough liquidity"),
            }
            n += 1;
        }
    })
    .await;
    println!("{n} quotes equal the shared quote ({drained} sells that take the last bid not routed, {dusty} buys refunding rounding, at most {worst_dust:e} of the input)");
    assert!(worst_dust < 1e-5, "a whole fill refunds under the template's REL_TOL (1e-5) of its input");
}

#[tokio::test]
async fn chad_reaches_stack_nine_and_quotes_there() {
    let all: Vec<_> = fixture::states().into_iter().filter(|s| s.name.ends_with("/stack9")).collect();
    assert_eq!(all.len(), 2, "P8 stack9 on USDC and SOL");
    for s in all {
        assert_eq!(s.preset, 8);
        assert!(fixture::reached_last_stack(&s.l), "{}", s.name);
        let (v, _) = fixture::venue(&s).await;
        assert!(v.directions_num().contains(&(0, 1)) && v.directions_num().contains(&(1, 0)), "{}", s.name);
    }
}

#[tokio::test]
async fn update_state_rewarms_after_a_release() {
    use floor_math::v2::release::release_stack;
    use titan_integration_template::trading_venue::{FromAccount, TradingVenue};
    let (mut released_states, mut compared) = (0, 0);
    for s in fixture::states() {
        let mut l = fixture::launch_account(&s);
        let mut book = l.book();
        let Ok(rel) = release_stack(&mut book) else { continue };
        released_states += 1;
        let quote_acc = fixture::mint_account(titan_integration_template::your_venue::to_titan(&floor_amm_solana::keys::TOKEN_PROGRAM_ID), 1 << 60, s.quote.decimals);
        let (key, mut cache) = fixture::cache_for(&l, quote_acc);
        let mut v = FloorVenue::from_account(&key, &cache.0[&key]).unwrap();
        v.update_state(&cache).await.unwrap();
        let Some((i, o)) = v.directions_num().into_iter().find(|&(i, _)| i == 1) else { continue };
        let (im, om) = (v.get_token(i as usize).unwrap().pubkey, v.get_token(o as usize).unwrap().pubkey);
        let (lb, ub) = v.bounds(i, o).unwrap();
        let amount = lb + (ub - lb) / 3;
        let before = v.quote(exact_in(im, om, amount)).unwrap();
        l.set_book(&book).unwrap();
        l.supply -= rel.burned;
        let base = titan_integration_template::your_venue::to_titan(&l.base_mint);
        let program = titan_integration_template::your_venue::to_titan(&floor_amm_solana::keys::TOKEN_2022_PROGRAM_ID);
        let mut acc = cache.0[&key].clone();
        acc.data = l.encode();
        cache.0.insert(key, acc);
        cache.0.insert(base, fixture::mint_account(program, l.supply, 6));
        v.update_state(&cache).await.unwrap();
        let mut fresh = FloorVenue::from_account(&key, &cache.0[&key]).unwrap();
        fresh.update_state(&cache).await.unwrap();
        assert!(v.initialized() && fresh.initialized(), "{}", s.name);
        assert_eq!(v.directions_num(), fresh.directions_num(), "{}: the directions are re-derived", s.name);
        let Ok(bounds) = v.bounds(i, o) else { continue };
        assert_eq!(Some(bounds), fresh.bounds(i, o).ok(), "{}: the bounds are re-derived", s.name);
        let (a, b) = (v.quote(exact_in(im, om, amount)).unwrap(), fresh.quote(exact_in(im, om, amount)).unwrap());
        assert_eq!((a.amount, a.expected_output, a.not_enough_liquidity), (b.amount, b.expected_output, b.not_enough_liquidity), "{}: the updated venue quotes like a fresh one", s.name);
        assert_ne!((a.amount, a.expected_output), (before.amount, before.expected_output), "{}: the release changed the quote (the Tail's rates)", s.name);
        compared += 1;
    }
    assert!(released_states > 0 && compared > 0, "a fixture state that can be released and quoted ({released_states} released, {compared} compared)");
}

#[tokio::test]
async fn moonshot_accumulating_buys_at_the_open_fill_whole() {
    let s = fixture::states().into_iter().find(|s| s.name == "P3/USDC/open").expect("P3/USDC/open");
    let (v, l) = fixture::venue(&s).await;
    let qs = QuoteState::new(&l, QuoteMint::default());
    let (quote, base) = (v.get_token(1).unwrap().pubkey, v.get_token(0).unwrap().pubkey);
    for usd in [250u64, 1_000, 2_500, 5_000] {
        let x = usd * 1_000_000;
        let t = v.quote(exact_in(quote, base, x)).unwrap();
        assert!(!t.not_enough_liquidity && t.expected_output > 0, "P3 open: a ${usd} buy is a whole fill to the venue");
        let sim = qs.simulate_buy(x).unwrap();
        let dust = (x - t.amount) as u128;
        assert_eq!(dust, sim.refund, "P3 open: the ${usd} buy refunds floor-math's own refund");
        assert!(dust > 0 && dust <= 64, "P3 open: the ${usd} buy refunds the fee re-fill's rounding only ({dust} units)");
        let cap = floor_math::v2::book::SOL_BUY_WALK_STEPS;
        assert!(sim.accumulating_now && !sim.budget_hit && sim.steps <= cap, "P3 open: ${usd} accumulates inside the {cap} pieces ({} steps)", sim.steps);
        assert!(qs.quote(true, x, 0).unwrap().not_enough_liquidity, "P3 open: the shared quote flags the ${usd} dust refund");
    }
}
