// JB3: the stir horizon, ages as they are, and the mixed face (design SSE4-jet-barriers-design.md 5.2 to 5.4, 8).
use super::*;
use crate::barriers::jet_cores;
use crate::giants::{base_settings, fixtures, layout};

fn world(name: &str) -> Conditions {
    fixtures()
        .into_iter()
        .find(|f| f.conditions.label == name)
        .expect("fixture")
        .conditions
}

fn climate() -> sse_climate::settings::ClimateSettings {
    crate::scenario::settings().climate.clone()
}

/// A profile with every edge's rate `k`, nought at the poles.
fn flat(k: f64, tau_days: f64) -> MixingProfile {
    let lat_edges_deg: Vec<f64> = (0..=MIX_ROWS)
        .map(|i| -90.0 + 180.0 * i as f64 / MIX_ROWS as f64)
        .collect();
    let k_m2_s = lat_edges_deg
        .iter()
        .map(|l| if l.abs() >= 90.0 { 0.0 } else { k })
        .collect();
    MixingProfile {
        radius_m: 7.0e7,
        lat_edges_deg,
        k_m2_s,
        renewal_days: tau_days,
        stir_horizon_days: 0.0,
        doubling_days: 0.0,
        free_k_m2_s: vec![],
        read_ages_days: vec![],
        read_weights: vec![],
        old_weight: 1.0,
    }
}

#[test]
fn jb3_the_ages_shares_sum_to_one() {
    let (ages, w, old) = read_ages(24.0, 64.5, 3);
    assert_eq!(ages, vec![4.0, 12.0, 20.0]);
    assert!((w.iter().sum::<f64>() + old - 1.0).abs() < 1e-12);
    // Young cloud outweighs old by its exact share: e^(−24/64.5) of the cloud is older than the horizon.
    assert!((old - m::exp(-24.0 / 64.5)).abs() < 1e-15);
    assert!(w[0] > w[1] && w[1] > w[2], "younger slices hold more cloud");
}

#[test]
fn jb3_with_no_spreading_the_mixed_face_is_the_face_and_spreading_keeps_its_mean() {
    let a = 7.0e7;
    let src: Vec<f64> = (0..MIX_ROWS)
        .map(|i| if (i / 16) % 2 == 0 { 0.2 } else { 0.8 })
        .collect();
    assert_eq!(
        mixed_rows(&flat(0.0, 60.0), a, &src),
        src,
        "no eddies: each row its own mean, to the bit"
    );
    let p = mixed_rows(&flat(1.0e7, 60.0), a, &src);
    // Spread: the stripes soften toward each other.
    let swing = |v: &[f64]| {
        v.iter().cloned().fold(f64::MIN, f64::max) - v.iter().cloned().fold(f64::MAX, f64::min)
    };
    assert!(
        swing(&p) < 0.5 * swing(&src),
        "stripes {} after spreading",
        swing(&p)
    );
    // Kept: the area-weighted mean is the face's (the spreading only moves cloud).
    let w: Vec<f64> = (0..MIX_ROWS)
        .map(|i| m::cos((-90.0 + 180.0 * (i as f64 + 0.5) / MIX_ROWS as f64) / DEG))
        .collect();
    let mean =
        |v: &[f64]| v.iter().zip(&w).map(|(x, y)| x * y).sum::<f64>() / w.iter().sum::<f64>();
    assert!(
        (mean(&p) - mean(&src)).abs() < 1e-9,
        "{} {}",
        mean(&p),
        mean(&src)
    );
}

#[test]
fn jb3_nothing_crosses_a_fully_held_edge() {
    let a = 7.0e7;
    let mut p = flat(1.0e7, 60.0);
    let wall = MIX_ROWS / 2 + 40;
    p.k_m2_s[wall] = 0.0;
    let src: Vec<f64> = (0..MIX_ROWS)
        .map(|i| if i < wall { 0.2 } else { 0.8 })
        .collect();
    let out = mixed_rows(&p, a, &src);
    // Each side keeps its own colour exactly: a held jet is a wall for old cloud too.
    assert!(out[..wall].iter().all(|x| (x - 0.2).abs() < 1e-12));
    assert!(out[wall..].iter().all(|x| (x - 0.8).abs() < 1e-12));
}

#[test]
fn jb3_jupiters_mixing() {
    let gs = base_settings();
    let c = world("Jupiter");
    let l = layout(&gs, &c);
    let p = mixing_profile(&gs, &climate(), &c, &l).expect("Jupiter renews");
    // Like for like with the measured bulk rate: the jets' hold off, every latitude, weighted by area.
    let (mut s, mut w) = (0.0, 0.0);
    for i in 0..MIX_ROWS {
        let lat = 0.5 * (p.lat_edges_deg[i] + p.lat_edges_deg[i + 1]);
        let cw = m::cos(lat / DEG);
        s += cw * 0.5 * (p.free_k_m2_s[i] + p.free_k_m2_s[i + 1]);
        w += cw;
    }
    let bulk = s / w;
    let most = p.free_k_m2_s.iter().cloned().fold(0.0, f64::max);
    // On each eastward jet (a peak of the wind, not the dip between two) below 60°, the held rate against the free
    // one at the same latitude.
    let cores = jet_cores(&gs, &c, &l);
    let ratios: Vec<f64> = (1..cores.len().saturating_sub(1))
        .filter(|&i| {
            let j = &cores[i];
            j.u_m_s > cores[i - 1].u_m_s && j.u_m_s > cores[i + 1].u_m_s && j.lat_deg.abs() < 60.0
        })
        .map(|i| {
            let (h, f) = edge_mixing(&gs, &c, &l, &cores, cores[i].lat_deg);
            h / f.max(1e-30)
        })
        .collect();
    let worst = ratios.iter().cloned().fold(0.0, f64::max);
    eprintln!(
        "Jupiter: bulk K {bulk:.2e} m2/s (most {most:.2e}); doubling {:.1} d; horizon {:.1} d of tau {:.1} d; old share {:.2}; {} eastward jets, held over free at most {worst:.2e}",
        p.doubling_days, p.stir_horizon_days, p.renewal_days, p.old_weight, ratios.len()
    );
    // Absolute, round Cabanes et al. 2020's 1 to 7e6 (the design's bound).
    assert!((0.3e6..=20.0e6).contains(&bulk), "bulk K {bulk:e}");
    // The horizon is the eddies' doing, well short of two lifetimes, and some young cloud shows.
    assert!(p.stir_horizon_days > 1.0 && p.stir_horizon_days < 2.0 * p.renewal_days);
    assert!(p.old_weight > 0.0 && p.old_weight < 1.0);
    // Held jets (absolute): on every eastward jet below 60° the hold cuts the rate to a hundredth of its free value.
    // Jupiter's eastward jets below 60°: four a hemisphere with bands even in latitude (5 to 6 before 14 Dec 2026,
    // when the bands were even in sin(latitude)); 8 with Alex's yes, 15 Dec 2026.
    assert!(ratios.len() >= 8, "eastward jets {}", ratios.len());
    assert!(worst < 0.01, "held over free on a core {worst:e}");
    // Not every edge is held: the eddies still mix inside their bands.
    assert!(p.k_m2_s.iter().filter(|k| **k > 0.1 * most).count() > MIX_ROWS / 4);
}

/// The kernel's mixing profiles and old-cloud rows on a striped face, so the renderer's mixed face is held to them.
fn mixing_reference() -> serde_json::Value {
    let gs = base_settings();
    let src: Vec<f64> = (0..MIX_ROWS)
        .map(|i| 0.5 + 0.4 * m::sin(i as f64 * 0.37) * m::cos(i as f64 * 0.051))
        .collect();
    let mut worlds = serde_json::Map::new();
    for name in ["Jupiter", "Saturn", "Neptune"] {
        let c = world(name);
        let l = layout(&gs, &c);
        let p = mixing_profile(&gs, &climate(), &c, &l).expect("renews");
        let rows = mixed_rows(&p, c.radius_m, &src);
        eprintln!(
            "{name}: doubling {:.1} d, horizon {:.1} d of tau {:.1} d, old share {:.2}, most K {:.2e}",
            p.doubling_days,
            p.stir_horizon_days,
            p.renewal_days,
            p.old_weight,
            p.k_m2_s.iter().cloned().fold(0.0, f64::max)
        );
        worlds.insert(
            name.to_lowercase(),
            serde_json::json!({"radius_m": c.radius_m, "mixing": p, "rows": rows}),
        );
    }
    serde_json::json!({
        "about": "JB3: the kernel's mixing profiles and the old cloud's rows it solves for a striped face, so the renderer's mixed face (mixed-face.ts) is held to sse-weather's mixing.rs. Regenerate with SSE_BLESS=1 cargo test -p sse-weather jb3_the_renderers_reference_is_current.",
        "source_rows": src,
        "worlds": worlds,
    })
}

#[test]
fn jb3_the_renderers_reference_is_current() {
    let path = format!(
        "{}/../../tests/fixtures/weather/mixing.json",
        env!("CARGO_MANIFEST_DIR")
    );
    let text = serde_json::to_string(&mixing_reference()).unwrap() + "\n";
    if std::env::var("SSE_BLESS").is_ok() {
        std::fs::write(&path, &text).unwrap();
        return;
    }
    let want = std::fs::read_to_string(&path).expect("run with SSE_BLESS=1 once");
    assert!(
        want.replace("\r\n", "\n") == text,
        "tests/fixtures/weather/mixing.json is stale: run SSE_BLESS=1 cargo test -p sse-weather jb3_the_renderers_reference_is_current"
    );
}

#[test]
fn jb6_the_rolling_rate_is_a_day_or_so_a_second() {
    let gs = base_settings();
    let mut out = vec![];
    for name in ["Jupiter", "Saturn", "Neptune"] {
        let c = world(name);
        let l = layout(&gs, &c);
        let r = roll_days_per_second(&gs, &c, &l);
        eprintln!("{name}: {r:.3} days a second");
        out.push(r);
    }
    // Absolute: the design's hand sums are half a day to a day and a half a second; within a factor of four.
    for r in &out {
        assert!((0.12..=6.0).contains(r), "{r}");
    }
}
