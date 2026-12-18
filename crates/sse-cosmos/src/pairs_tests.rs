//! The one starting table for star pairs (`crate::pairs`).

use crate::pairs::{base, PairStarts, DRAWS};
use sse_core::math as m;
use sse_core::{Address, Draws, Seed, Stream};

fn draws(tag: &str) -> Draws {
    Draws::new(
        Seed::from_text(tag),
        "u:t".parse::<Address>().unwrap(),
        Stream::new("test.pairs.v1").unwrap(),
    )
}

/// Companions of `n` primaries of mass `m1`.
fn sample(t: &PairStarts, m1: f64, n: u64) -> Vec<Vec<crate::pairs::Drawn>> {
    let d = draws("pairs");
    (0..n)
        .map(|k| t.draw(m1, None, &|j| d.unit(k * DRAWS + j)))
        .collect()
}

#[test]
fn the_pack_table_reads_and_checks() {
    let t = &*base();
    t.check().expect("base table is whole");
    assert_eq!(*t, PairStarts::default());
    // The galaxy fill's settings carry the same table.
    assert_eq!(crate::stars::StarParams::default().pairs, *t);
}

#[test]
fn shares_follow_moe_and_di_stefano_by_mass() {
    let t = &*base();
    // Table 13: 40 percent of Sun-like and 94 percent of O-type primaries
    // have a companion; Clark et al. 2026: 22.7 percent of M dwarfs.
    assert!((t.multiple_share(1.0) - 0.40).abs() < 1e-9);
    assert!((t.multiple_share(28.0) - 0.94).abs() < 1e-9);
    assert!((t.multiple_share(0.3) - 0.227).abs() < 1e-9);
    let drawn = sample(t, 1.0, 20_000);
    let multiple = drawn.iter().filter(|c| !c.is_empty()).count() as f64 / 20_000.0;
    assert!((multiple - 0.40).abs() < 0.015, "{multiple}");
}

#[test]
fn massive_stars_have_low_mass_companions() {
    // The Gaia black holes' partners are Sun-like stars round what were
    // 20 to 40 solar-mass stars: mass ratios near 0.03. A flat ratio from
    // 0.1 (the old rule) never makes one; the table's slopes, falling to
    // small q at long periods, and the tail below 0.1 do.
    let t = &*base();
    let drawn: Vec<_> = sample(t, 30.0, 20_000).into_iter().flatten().collect();
    let sunlike = drawn
        .iter()
        .filter(|c| c.mass_msun < 1.5 && c.inner_mass_msun == 30.0)
        .count();
    // Absolute: hundreds of 20,000 O stars hold one (the old rule: none).
    assert!(
        sunlike > 400,
        "{sunlike} Sun-like partners of 30 solar-mass stars"
    );
    assert!(drawn.iter().all(|c| c.mass_msun >= t.smallest_msun));
}

#[test]
fn periods_have_each_masses_shape() {
    let t = &*base();
    let mean_log_p = |m1: f64| {
        let all: Vec<f64> = sample(t, m1, 8_000)
            .into_iter()
            .flatten()
            .filter(|c| c.inner_mass_msun == m1)
            .map(|c| m::log10(c.period_days))
            .collect();
        all.iter().sum::<f64>() / all.len() as f64
    };
    // M dwarfs peak near log P 4 (Clark et al. 2026); Sun-like stars near
    // log P 5 (their per-decade frequency peaks there); O stars are flatter
    // and closer in.
    let (md, sun, o) = (mean_log_p(0.3), mean_log_p(1.0), mean_log_p(28.0));
    assert!((3.6..4.6).contains(&md), "{md}");
    assert!((4.4..5.4).contains(&sun), "{sun}");
    assert!(o < sun, "{o} {sun}");
}

#[test]
fn orbits_are_born_detached_and_hierarchical() {
    let t = &*base();
    for m1 in [0.3, 1.0, 5.0, 30.0] {
        for cs in sample(t, m1, 3_000) {
            for (k, c) in cs.iter().enumerate() {
                assert!((0.0..0.95 + 1e-12).contains(&c.e), "{c:?}");
                if c.period_days <= t.circular_days {
                    assert_eq!(c.e, 0.0, "{c:?}");
                }
                if k == 1 {
                    let inner = &cs[0];
                    assert!(c.a_au >= t.stable_ratio * inner.a_au * (1.0 + inner.e) * (1.0 - 1e-9));
                    assert!((c.inner_mass_msun - (m1 + inner.mass_msun)).abs() < 1e-9);
                } else {
                    // Periastron outside both stars' lobes times the fill.
                    let peri = c.a_au * (1.0 - c.e);
                    let big = c.mass_msun.max(m1);
                    let r = sse_atoms::hurley::Fits::new(sse_atoms::hurley::Z_SUN).r_zams(big)
                        * sse_core::sheet::R_SUN
                        / sse_core::sheet::AU;
                    assert!(peri > r, "{m1} {c:?}");
                }
            }
        }
    }
}

#[test]
fn shared_core_mass_is_kept() {
    let t = &*base();
    let d = draws("shared");
    for k in 0..500 {
        let (m1, cs) = t.draw_shared(2.0, None, &|j| d.unit(k * DRAWS + j));
        let total = m1 + cs.iter().map(|c| c.mass_msun).sum::<f64>();
        // Dropped sub-stellar companions are the only loss.
        assert!(total <= 2.0 + 1e-9 && total > 2.0 - 0.1 * 2.0, "{total}");
        assert!(cs.iter().all(|c| c.mass_msun <= m1 * (1.0 + 1e-9)));
    }
}
