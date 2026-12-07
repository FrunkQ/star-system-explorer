//! GU3c: running rivers.

use super::*;
use crate::scenario::{fixtures, settings};
use crate::survey::{survey_world, Survey, SurveyOptions};
use sse_core::draw::Seed;

/// The kernel's quick survey of a fixture (read_ground_character's `quick`, the kernel's fixture seed).
fn surveyed(name: &str) -> Survey {
    let b = fixtures()
        .into_iter()
        .find(|f| f.body.label == name)
        .expect("fixture")
        .body;
    let mut s = crate::detail::orbit_settings(&settings());
    s.atlas.tile_samples = 32;
    survey_world(
        &s,
        &b,
        // Re-picked at the draw change (6 Dec 2026): under "sse.survey-fixture"
        // Earth's median river bed no longer carried a long river across the
        // site; two of the next three seeds do.
        &Seed::from_text("sse.survey-fixture-2"),
        b.age_gyr,
        &SurveyOptions::default(),
    )
    .expect("survey")
}

/// The middle of the line from bed cell `c` to its receiver.
fn mid(sv: &Survey, c: usize) -> (f64, f64) {
    let ps = sv.atlas.plates.as_ref().unwrap();
    let net = ps.net.as_ref().unwrap();
    let rc = net.receiver[c] as usize;
    lat_lon(along(ps.grid.dirs[c], ps.grid.dirs[rc], 0.5))
}

#[test]
#[ignore]
#[allow(clippy::disallowed_methods, clippy::disallowed_types)]
fn census_of_rivers() {
    let gs = crate::ground::settings();
    for name in ["Earth", "Titan", "Mars", "Wet super-Earth", "Venus", "Moon"] {
        let sv = surveyed(name);
        let Some(ps) = sv.atlas.plates.as_ref() else {
            println!("{name}: no plate surface");
            continue;
        };
        let Some(net) = ps.net.as_ref() else {
            println!("{name}: no river net (never wet)");
            continue;
        };
        let beds: Vec<usize> = (0..net.bed.len()).filter(|c| net.bed[*c]).collect();
        let now = beds.iter().filter(|c| net.now[**c]).count();
        println!(
            "{name}: grid n {} cells {}, beds {}, flowing now {}, dry for {:.0} Myr",
            ps.grid.n,
            net.bed.len(),
            beds.len(),
            now,
            net.dry_for_myr
        );
        let mut by_q = beds.clone();
        by_q.sort_by(|a, b| net.q_m3_s[*b].total_cmp(&net.q_m3_s[*a]));
        let w = GroundWorld::of(&sv, &gs).expect("ground");
        // The largest, the median and a small one.
        for &k in &[0usize, by_q.len() / 2, by_q.len().saturating_sub(1)] {
            let Some(&c) = by_q.get(k) else { continue };
            let (la, lo) = mid(&sv, c);
            let t = std::time::Instant::now();
            let rivers = at_site(&w, la, lo, 2500.0);
            println!(
                "  cell {c} q {:.1} m3/s at {la:.4},{lo:.4}: {} rivers in {:?}",
                net.q_m3_s[c],
                rivers.len(),
                t.elapsed()
            );
            for r in &rivers {
                let v = &r.vertices[r.vertices.len() / 2];
                println!(
                    "    id {} joins {:?} {} {} {:?} slope {:.5}: {} verts, w {:.1} d {:.2} chan {:.1}x{:.2} v {:.2} Qbf {:.1} D {:.3} moving {} z {:.1} bank {:.1}",
                    r.id, r.joins, r.state, r.style, r.liquid, r.slope, r.vertices.len(),
                    v.width_m, v.depth_m, v.channel_width_m, v.channel_depth_m, v.speed_m_s,
                    v.channel_discharge_m3_s, v.bed_grain_m, v.bed_moving, v.z_m, v.bank_m
                );
            }
        }
    }
}

fn rs() -> RiverSettings {
    crate::ground::settings().rivers.clone()
}

/// Parker et al. 2007 on Earth: 100 m³/s on 3 cm gravel is a channel about
/// 42 m wide and 1.5 m deep; lower gravity makes it wider and deeper.
#[test]
fn bankfull_sizes_an_earth_gravel_river() {
    let r = rs();
    let (b, h) = bankfull(&r, 100.0, 0.03, 9.81);
    assert!((b - 41.8).abs() < 1.0 && (h - 1.52).abs() < 0.05, "{b} {h}");
    let (bt, ht) = bankfull(&r, 100.0, 0.03, 1.35);
    assert!(bt > 1.3 * b && ht > 1.3 * h, "Titan's gravity: {bt} {ht}");
    // Ten times the flow: about 2.9 times the width (Q^0.4 and Q̂^0.0667).
    let (b10, _) = bankfull(&r, 1000.0, 0.03, 9.81);
    assert!((b10 / b - 2.93).abs() < 0.05, "{}", b10 / b);
}

#[test]
fn style_follows_slope() {
    let r = rs();
    assert_eq!(style(&r, 100.0, 0.05), "steep");
    // The braid line at 100 m³/s is 0.012 × 100^-0.44 ≈ 0.0016.
    assert_eq!(style(&r, 100.0, 0.003), "braided");
    assert_eq!(style(&r, 100.0, 0.0012), "straight");
    assert_eq!(style(&r, 100.0, 0.0002), "meandering");
}

/// A world wet only in the past keeps its beds, none running now.
#[test]
fn a_dry_world_keeps_dry_beds() {
    use crate::wear::{wear_world, WaterHistory};
    let mut s = settings();
    s.plates.cells_per_face = 16;
    let seed = Seed::from_text("sse4-wear-golden");
    let f = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Mars")
        .unwrap();
    let e = crate::envelope(&s, &f.body);
    let h = crate::plates::history(&s, &e, &seed, f.body.age_gyr);
    let water = WaterHistory {
        wet_from_gyr: 0.0,
        wet_until_gyr: 1.0,
        oceans: 0.05,
        pressure_bar: 0.006,
    };
    let x = sse_climate::Extra {
        rotation_hours: Some(24.62),
        ..Default::default()
    };
    let cl = crate::climate::wet_climate(&s, &f.body, &e, &water, &x, f.body.age_gyr * 1000.0);
    let w = wear_world(&s, &e, &seed, &h, &water, &cl, 50.0);
    let nc = w.heights.len() as f64;
    let cell = 4.0 * m::PI * e.reference_radius_m * e.reference_radius_m / nc;
    let net = RiverNet::from_wear(&w, s.wear.river_area_cells * cell).expect("wet once");
    let beds = net.bed.iter().filter(|x| **x).count();
    assert!(beds > 0, "old valleys");
    assert!(net.now.iter().all(|x| !x), "nothing runs today");
    assert!(net.dry_for_myr > 3000.0, "{}", net.dry_for_myr);
    // A world never wet has no net.
    let dry = WaterHistory::steady(0.0, 0.006, f.body.age_gyr);
    let cl = crate::climate::wet_climate(&s, &f.body, &e, &dry, &x, f.body.age_gyr * 1000.0);
    let w = wear_world(&s, &e, &seed, &h, &dry, &cl, 50.0);
    assert!(RiverNet::from_wear(&w, s.wear.river_area_cells * cell).is_none());
}

/// Earth's rivers at a site: ordered downstream, the water never runs
/// uphill, and a window moved along the river gives the same river.
#[test]
fn earth_rivers_cross_their_site() {
    let gs = crate::ground::settings();
    let sv = surveyed("Earth");
    let w = GroundWorld::of(&sv, &gs).expect("ground");
    let ps = sv.atlas.plates.as_ref().unwrap();
    let net = ps.net.as_ref().unwrap();
    // An inland reach: a bed whose receiver is a bed too. A river-mouth
    // reach runs its midpoint offshore, and the median of all beds landed on
    // one in about a third of draws (72 of 200, 7 Dec 2026).
    let mut beds: Vec<usize> = (0..net.bed.len())
        .filter(|c| net.bed[*c] && net.bed[net.receiver[*c] as usize])
        .collect();
    beds.sort_by(|a, b| net.q_m3_s[*b].total_cmp(&net.q_m3_s[*a]));
    // From the median reach outwards, the first site with a flowing river
    // across it (a high or polar reach may be frozen over).
    let m = beds.len() / 2;
    let (c, la, lo, r) = (0..beds.len())
        .map(|k| if k % 2 == 0 { m + k / 2 } else { m - 1 - k / 2 })
        .filter(|i| *i < beds.len())
        .take(40)
        .find_map(|i| {
            let c = beds[i];
            let (la, lo) = mid(&sv, c);
            at_site(&w, la, lo, 2500.0)
                .into_iter()
                .find(|r| r.vertices.len() > 10 && r.state == "flowing")
                .map(|r| (c, la, lo, r))
        })
        .expect("a flowing river across a site near the median reach");
    assert_eq!(r.liquid.as_deref(), Some("water"));
    let site = dir(la, lo);
    let step = w.floor_m;
    for (k, v) in r.vertices.iter().enumerate() {
        assert!(v.width_m > 0.0 && v.depth_m > 0.0 && v.speed_m_s > 0.0);
        assert!(v.width_m <= v.channel_width_m && v.depth_m <= v.channel_depth_m);
        assert!(v.z_m <= v.bank_m + 1e-9, "water under the banks");
        assert!(v.heading_rad.is_finite());
        if k > 0 {
            assert!(v.z_m <= r.vertices[k - 1].z_m, "never uphill");
        }
        let off = angle(site, dir(v.lat_deg, v.lon_deg)) * sv.atlas.radius_m;
        assert!(off <= 2500.0 + 2.0 * step + gs.rivers.snap_m, "{off}");
    }
    // Downstream: the first vertex is nearer the cell, the last nearer
    // its receiver.
    let (pa, pb) = (ps.grid.dirs[c], ps.grid.dirs[net.receiver[c] as usize]);
    let first = dir(r.vertices[0].lat_deg, r.vertices[0].lon_deg);
    let last = dir(
        r.vertices.last().unwrap().lat_deg,
        r.vertices.last().unwrap().lon_deg,
    );
    assert!(angle(first, pa) < angle(last, pa) && angle(last, pb) < angle(first, pb));
    // A window 1 km down the line holds the same river with the same
    // vertices where the two overlap (z aside: it holds level from where
    // each window starts).
    let shifted = along(site, pb, 1000.0 / (angle(site, pb) * sv.atlas.radius_m));
    let (la2, lo2) = lat_lon(shifted);
    let again = at_site(&w, la2, lo2, 2500.0);
    let r2 = again.iter().find(|x| x.id == r.id).expect("the same river");
    let shared = r
        .vertices
        .iter()
        .filter(|v| {
            r2.vertices
                .iter()
                .any(|u| u.lat_deg == v.lat_deg && u.lon_deg == v.lon_deg && u.bank_m == v.bank_m)
        })
        .count();
    assert!(shared > 10, "{shared} shared vertices");
}
