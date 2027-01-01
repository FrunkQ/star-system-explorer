//! TS1: seas and lakes that are landforms stand at one level each.
use super::*;
use crate::atlas::{face_of, TileKey};
use crate::survey::{orbit_world, survey_world, Survey};

fn grown(name: &str, survey: bool) -> Survey {
    let all = crate::scenario::fixtures().into_iter();
    let b = all.map(|f| f.body).find(|b| b.label == name).unwrap();
    let s = crate::scenario::settings();
    let seed = sse_core::draw::Seed::from_text("sse4-pools-tests");
    let run = if survey { survey_world } else { orbit_world };
    run(&s, &b, &seed, b.age_gyr, &Default::default()).expect("a world")
}

#[test]
fn a_pool_meets_its_shore_at_its_own_level() {
    for (name, survey) in [("Titan", true), ("Titan", false), ("Carbon world", true)] {
        let sv = grown(name, survey);
        let a = &sv.atlas;
        assert!(a.pools.len() > 3, "{name}: {} pools", a.pools.len());
        let mut bodies: Vec<u32> = a.pools.iter().map(|p| p.body).collect();
        bodies.sort_unstable();
        bodies.dedup();
        let (mut shores, mut worst_bank, mut wet_all, mut deepest) = (0, 0.0f64, 0, 0.0f64);
        for p in a.pools.iter().step_by(1 + a.pools.len() / 6) {
            // A tile about as wide as the pool, and one on its rim far finer.
            for (out, fine) in [(0.0, 0), (0.95, 4)] {
                let d = round_at(p.dir, out * p.half_km * 1000.0 / a.radius_m, 0.3);
                let (f, u, v) = face_of(d);
                let wide = a.settings.tile_samples as f64;
                let mut level = 0u8;
                while a.spacing_m(level) * wide > 3.0 * p.half_km * 1000.0 {
                    level += 1;
                }
                let level = (level + fine).min(a.level_for(a.settings.fact_floor_m));
                let n = (1u64 << level) as f64;
                let at = |u: f64| ((u + 1.0) / 2.0 * n) as u32;
                let t = a.build(TileKey::new(f, level, at(u), at(v)).unwrap());
                let s = t.samples as usize;
                let wet = |k: usize| t.cover[k] == p.cover;
                let top = |k: usize| t.elevation_dm[k] + t.lake_dm[k] as i32;
                for k in 0..s * s {
                    if !wet(k) {
                        continue;
                    }
                    wet_all += 1;
                    assert!(t.lake_dm[k] > 0, "{name}: liquid with no depth");
                    deepest = deepest.max(t.lake_dm[k] as f64 / 10.0);
                    let level_dm = |l: f64| sse_core::math::round(l * 10.0) as i32;
                    assert!(
                        a.pools.iter().any(|q| level_dm(q.level_m) == top(k)),
                        "{name}: {} stands at {} over {}, its own {} {:?}",
                        p.level_m,
                        top(k),
                        t.elevation_dm[k],
                        t.lake_dm[k],
                        t.tags
                    );
                    for q in [
                        (k % s + 1 < s).then_some(k + 1),
                        (k + s < s * s).then_some(k + s),
                    ] {
                        let Some(q) = q else { continue };
                        if wet(q) {
                            assert_eq!(top(k), top(q), "{name}: one body, one level");
                        } else {
                            shores += 1;
                            let bank = t.elevation_dm[q] - top(k);
                            assert!(
                                bank >= -1,
                                "{name}: land {bank} dm from the liquid beside it"
                            );
                            worst_bank = worst_bank.max(bank as f64 / 10.0 / t.spacing_m);
                        }
                    }
                }
            }
        }
        let liquid = a.pools.iter().map(|p| p.cover).max().unwrap();
        let (mut hit, mut all) = (0, 0);
        for f in 0..6 {
            for (x, y) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
                let t = a.build(TileKey::new(f, 1, x, y).unwrap());
                hit += t.cover.iter().filter(|c| **c == liquid).count();
                all += t.cover.len();
            }
        }
        let share = hit as f64 / all as f64;
        eprintln!(
            "{name}: {} pools, {} bodies, {shores} shores, steepest bank {worst_bank:.2}, deepest {deepest:.0} m, {:.2}% of the world",
            a.pools.len(),
            bodies.len(),
            100.0 * share
        );
        assert!(shores > 100 && wet_all > 1000);
    }
}

/// TS2: with no sea on record the datum is only a mark to measure from: ground below it is dry, unless a lake holds it.
/// (Once Titan's climate named its methane, half of Titan read as under a methane sea.)
#[test]
fn low_ground_by_methane_lakes_is_dry() {
    let all = crate::scenario::fixtures().into_iter();
    let b = all.map(|f| f.body).find(|b| b.label == "Titan").unwrap();
    let air = [("n2", 0.9435), ("ch4", 0.0565)];
    let opts = crate::survey::SurveyOptions {
        gases: Some(air.map(|(g, x)| (g.to_string(), x)).into()),
        star_distance_au: Some(9.58),
        ..Default::default()
    };
    let seed = sse_core::draw::Seed::from_text("sse4-pools-tests");
    let sv = orbit_world(&crate::scenario::settings(), &b, &seed, b.age_gyr, &opts).unwrap();
    let a = &sv.atlas;
    let named = a.layers().unwrap().climate.liquid.clone();
    assert_eq!(named.as_deref(), Some("methane"), "the climate names it");
    assert!(!a.has_sea());
    let lim = crate::site::SiteLimits {
        slope_limit_deg: 90.0,
        roughness_limit_m: 1e9,
        site_radius_m: 100.0,
    };
    let (mut low, mut wet) = (0, 0);
    for i in 0..400 {
        let lat = m::asin((i as f64 + 0.5) / 200.0 - 1.0).to_degrees();
        let lon = (i as f64 * 137.507_764) % 360.0 - 180.0;
        let r = crate::site::site(a, lat, lon, &lim);
        if r.height_m < 0.0 {
            low += 1;
            wet += usize::from(r.under_liquid.is_some());
        }
        assert!(r.under_liquid.is_some() || r.surface_m == r.height_m);
    }
    assert!(low > 50, "{low} low places");
    assert!(wet * 10 < low, "{wet} of {low} low places read as wet");
    // Out in its greatest lake a craft is in the methane.
    let big = a
        .pools
        .iter()
        .max_by(|p, q| p.half_km.total_cmp(&q.half_km));
    let (lat, lon) = sse_core::sphere::lat_lon(big.unwrap().dir);
    let r = crate::site::site(a, lat, lon, &lim);
    assert_eq!(r.under_liquid.as_deref(), Some("methane"));
}
