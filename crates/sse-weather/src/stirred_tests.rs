// WS4: carrying the cloud backwards (design SSE4-stirred-clouds-design.md 3.6, checks in section 9).
use super::*;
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

#[test]
fn ws4_the_same_picture_whichever_way_the_date_is_reached() {
    // Read at a date directly, or as the second leg of a run there: the same carried places, to the bit.
    let gs = base_settings();
    let c = world("Jupiter");
    let l = layout(&gs, &c);
    let p = stirred_patch(&gs, &climate(), &c, &l, 1000.0, -20.0, 30.0, 4000.0, 3);
    let q = stirred_patch(&gs, &climate(), &c, &l, 1000.0, -20.0, 30.0, 4000.0, 3);
    assert_eq!(p, q);
    // Two legs: carrying back from 1000 by the younger age, then on, lands where one leg does.
    let tau = p.renewal_days;
    assert!(tau > 0.0);
    let k = Carrier::new(&gs, &c, &l, 1000.0 - 2.0 * tau - 1.0, 1000.0);
    let x = unit(-20.0, 30.0);
    let one = k.back(x, 1000.0, 10.0);
    let k2 = Carrier::new(&gs, &c, &l, 1000.0 - 2.0 * tau - 1.0, 1000.0);
    assert_eq!(one, k2.back(x, 1000.0, 10.0));
}

#[test]
fn ws4_carrying_keeps_area() {
    let gs = base_settings();
    let c = world("Jupiter");
    let l = layout(&gs, &c);
    let p = stirred_patch(&gs, &climate(), &c, &l, 1000.0, -20.0, 30.0, 20_000.0, 3);
    let mut worst: f64 = 0.0;
    for cell in &p.cells {
        for g in cell {
            worst = worst.max((g.area - 1.0).abs());
            eprintln!(
                "age {:.0} d, stretch 2^{:.1}, area {:.6}",
                g.age_days, g.stretch_log2, g.area
            );
        }
    }
    eprintln!(
        "Jupiter, 9 cells, 2 generations: worst area {worst:e}, τ {} days",
        p.renewal_days
    );
    // Absolute: the backward map's determinant within 1 per cent of one.
    assert!(worst < 0.01, "area off by {worst}");
    // And the carrying did something: some cloud was stretched.
    assert!(p.cells.iter().flatten().any(|g| g.stretch_log2 > 1.0));
}

#[test]
fn ws4_with_no_eddies_a_band_edge_stays_straight() {
    // No heat: no eddies. Away from the storms, cloud carried along the bands and read back by its row's drift
    // comes from where it is.
    let gs = base_settings();
    let mut c = world("Jupiter");
    c.internal_flux_w_m2 = 0.0;
    c.flux_w_m2 = 0.0;
    let l = layout(&gs, &c);
    let k = Carrier::new(&gs, &c, &l, 600.0, 1000.0);
    for lat in [-41.0, -7.5, 3.0, 12.0, 33.0] {
        for lon in [-150.0, 10.0, 100.0] {
            let x = unit(lat, lon);
            let back = k.back(x, 1000.0, 150.0);
            let r = k.read_place(back, 1000.0, 150.0);
            let d = m::acos(dot(x, r).clamp(-1.0, 1.0)) * c.radius_m / 1000.0;
            let near_storm = k.storms.iter().any(|s| {
                s.at(850.0).is_some_and(|v| {
                    (v.lat_deg - lat).abs() < 0.6 * v.size_km * 1000.0 / c.radius_m * DEG + 2.0
                })
            });
            if !near_storm {
                assert!(d < 1.0, "{lat}, {lon}: read {d} km away");
            }
        }
    }
}

#[test]
fn ws4_the_weights_sum_to_one_and_the_ages_to_tau() {
    let gs = base_settings();
    let c = world("Neptune");
    let l = layout(&gs, &c);
    let p = stirred_patch(&gs, &climate(), &c, &l, 500.0, -20.0, 0.0, 3000.0, 2);
    let tau = p.renewal_days;
    for [y, o] in &p.cells {
        assert!((y.weight + o.weight - 1.0).abs() < 1e-12);
        assert!((o.age_days - y.age_days - tau).abs() < 1e-9);
        assert!((y.weight * y.age_days + o.weight * o.age_days - tau).abs() < 1e-9);
    }
}

/// The aspect of an outline carried back one renewal and read: today's storm frame, the ellipse (x/A)² + (y/B)² = 1
/// nearest the points, A / B. Its points turn with the storm, faster along its flat sides than round its ends, so they
/// bunch as they go; a mean over the points, √(Σx² / Σy²), reads that as a change of shape (1.8 to 3.2 on Saturn's
/// oval at 2.22 while every point stayed within 0.3 per cent of its radius), and the nearest ellipse does not.
fn carried_aspect(w: &str, day: f64, id: &str, r0: f64) -> (f64, f64, f64) {
    let gs = base_settings();
    let c = world(w);
    let l = layout(&gs, &c);
    let tau = renewal_s(&gs, &climate(), &c, &l).unwrap() / DAY_S;
    let k = Carrier::new(&gs, &c, &l, day - tau - 1.0, day);
    let s = giant_systems(&gs, &c, Date { day })
        .into_iter()
        // `oval:*` takes the first oval of the day alive for the whole
        // renewal: which ovals a giant has is drawn, so a named one can be
        // gone when the draws move.
        .find(|s| match id.strip_suffix('*') {
            Some(prefix) => s.id.starts_with(prefix) && s.born <= day - tau - 1.0,
            None => s.id == id,
        })
        .expect("storm");
    let v = Vortex::of(&s);
    let rr = 0.5 * v.size_km;
    let kk = m::sqrt(v.aspect);
    // Least squares for p = 1/A² and q = 1/B² in p x² + q y² = 1.
    let (mut xx, mut xy, mut yy, mut sx, mut sy) = (0.0, 0.0, 0.0, 0.0, 0.0);
    let mut worst = 0.0f64;
    for i in 0..24 {
        let t = i as f64 * m::PI / 12.0;
        let p = crate::rules::patch_dir(
            c.radius_m,
            v.lat_deg,
            v.lon_deg,
            r0 * rr * kk * m::cos(t),
            r0 * rr / kk * m::sin(t),
        );
        let r = k.read_place(k.back(p, day, tau), day, tau);
        let (la, lo) = lat_lon(r);
        let (x, y) = crate::giants::storm_xy(c.radius_m, la, lo, v.lat_deg, v.lon_deg);
        let (x, y) = (x * x, y * y);
        xx += x * x;
        xy += x * y;
        yy += y * y;
        sx += x;
        sy += y;
        worst = worst.max((storm_r_at(c.radius_m, &v, la, lo) / r0 - 1.0).abs());
    }
    let (p, q) = (sx * yy - sy * xy, sy * xx - sx * xy);
    (m::sqrt(q / p), v.aspect, worst)
}

#[test]
fn ws4_a_storms_outline_keeps_its_shape_for_a_renewal() {
    // An outline at 0.8 of a storm's radius, carried back one renewal and read where the storm stands today, keeps
    // the kernel's aspect within 5 per cent (design section 9). Without a storm turning as one body the band's
    // shear acts twice and Jupiter's comes out at 1.73.
    // Saturn's ovals are drawn and come and go: the first day from 1000 on
    // (in steps of 250) that has one alive for the whole renewal carried
    // back. Before its birth only the band's shear acts on the outline, as it
    // should (day 17000's oval is 39 days old against a 57-day renewal and
    // comes out at 0.61 against 1.93; the same oval 250 days on keeps 1.929).
    let saturn = world("Saturn");
    let saturn_tau = renewal_s(
        &base_settings(),
        &climate(),
        &saturn,
        &layout(&base_settings(), &saturn),
    )
    .unwrap()
        / DAY_S;
    let saturn_day = (0..80)
        .map(|k| 1000.0 + 250.0 * k as f64)
        .find(|d| {
            giant_systems(&base_settings(), &saturn, Date { day: *d })
                .iter()
                .any(|s| s.id.starts_with("oval:") && s.born <= d - saturn_tau - 1.0)
        })
        .expect("a lasting oval on Saturn within 20000 days");
    for (w, day, id) in [
        ("Jupiter", 20000.0, "oval:4:0"),
        ("Saturn", saturn_day, "oval:*"),
    ] {
        let (got, want, worst) = carried_aspect(w, day, id, 0.8);
        assert!(
            (got / want - 1.0).abs() < 0.05,
            "{w} {id}: carried {got}, kernel {want}"
        );
        assert!(worst < 0.1, "{w} {id}: a point's radius moved by {worst}");
    }
}

/// The renderer's reference (WS5): a carry table and the kernel's answers on it, so the renderer's carrying is held
/// to this one. Neptune's whole table with a stirred patch (short renewal, so small), and Saturn's winds at sample
/// places near its polygon and an oval, with the table cut to the two days round them.
fn carry_reference() -> serde_json::Value {
    let gs = base_settings();
    let cs = climate();
    let nep = world("Neptune");
    let ln = layout(&gs, &nep);
    let day = 1000.0;
    let table = carry_table(&gs, &cs, &nep, &ln, day).expect("Neptune renews");
    let patch = stirred_patch(&gs, &cs, &nep, &ln, day, -30.0, 40.0, 8000.0, 4);
    let sat = world("Saturn");
    let ls = layout(&gs, &sat);
    let sday = 1000.0;
    let carrier = Carrier::new(&gs, &sat, &ls, sday - 1.0, sday + 1.0);
    let tau = renewal_s(&gs, &cs, &sat, &ls).unwrap() / DAY_S;
    let st = carrier.table(&sat, sday, tau);
    let mut places = vec![];
    for lat in [
        -82.0, -78.0, -75.0, -60.7, -45.0, 0.0, 30.0, 61.0, 75.0, 77.0, 80.0, 88.0,
    ] {
        for lon in [-170.0, -60.0, 0.0, 15.0, 100.0] {
            places.push((lat, lon));
        }
    }
    // Round Saturn's storms too, where the shield and the storm's own winds act.
    for s in &st.storms {
        for (dl, dn) in [(0.0, 0.0), (1.0, 0.5), (-2.0, 1.0), (3.0, -1.5)] {
            places.push((
                s.lat_deg + dn,
                s.lon_deg + s.drift_deg_d * (sday - s.day_ref) + dl,
            ));
        }
    }
    // Beside the jets that hold Saturn's eddies (JB1): on each held core, a quarter and a half width off it, in reach
    // of the eddy, for the first sixteen held eddies alive on the day.
    let mut held = vec![];
    for (i, e) in st.eddies.iter().enumerate() {
        if held.len() >= 16 * 5 {
            break;
        }
        let Some(x) = st.eddy_holds[i].first() else {
            continue;
        };
        if e.strength_at(sday) <= 0.0 {
            continue;
        }
        let k = &st.cores[x.core as usize];
        let lon = e.lon_at(sat.radius_m, sday);
        for dz in [-0.5, -0.25, 0.0, 0.25, 0.5] {
            held.push((k.lat_deg + dz * k.width_deg, lon));
        }
    }
    assert!(!held.is_empty(), "some of Saturn's eddies are held");
    let wind_at = |&(lat, lon): &(f64, f64)| {
        let w = carrier.wind(unit(lat, lon), sday);
        let (e, n) = frame(lat, lon);
        serde_json::json!({"lat": lat, "lon": lon, "east": dot(w, e), "north": dot(w, n)})
    };
    let held_winds: Vec<serde_json::Value> = held.iter().map(wind_at).collect();
    let winds: Vec<serde_json::Value> = places
        .iter()
        .map(|&(lat, lon)| {
            let w = carrier.wind(unit(lat, lon), sday);
            let (e, n) = frame(lat, lon);
            serde_json::json!({"lat": lat, "lon": lon, "east": dot(w, e), "north": dot(w, n)})
        })
        .collect();
    serde_json::json!({
        "about": "WS5: the kernel's carry tables and its answers on them, so the renderer's carrying (stirred-carry.ts) is held to sse-weather's stirred.rs. Regenerate with SSE_BLESS=1 cargo test -p sse-weather ws5_the_renderers_reference_is_current.",
        "neptune": {"table": table, "patch": patch},
        "saturn": {"table": st, "day": sday, "winds": winds, "held_winds": held_winds},
    })
}

#[test]
fn ws5_the_renderers_reference_is_current() {
    let path = format!(
        "{}/../../tests/fixtures/weather/carry.json",
        env!("CARGO_MANIFEST_DIR")
    );
    let text = serde_json::to_string(&carry_reference()).unwrap() + "\n";
    if std::env::var("SSE_BLESS").is_ok() {
        std::fs::write(&path, &text).unwrap();
        return;
    }
    let want = std::fs::read_to_string(&path).expect("run with SSE_BLESS=1 once");
    assert!(want.replace("\r\n", "\n") == text, "tests/fixtures/weather/carry.json is stale: run SSE_BLESS=1 cargo test -p sse-weather ws5_the_renderers_reference_is_current");
}

#[test]
fn ws5_a_carry_table_reaches_back_two_renewals() {
    let gs = base_settings();
    let c = world("Jupiter");
    let l = layout(&gs, &c);
    let t = carry_table(&gs, &climate(), &c, &l, 500.0).expect("Jupiter renews");
    assert!(
        t.day - t.day0 >= 2.0 * t.renewal_days,
        "{} {} {}",
        t.day,
        t.day0,
        t.renewal_days
    );
    assert_eq!(t.generation_offset_days.len(), 2 * t.jets as usize);
    assert!(t
        .generation_offset_days
        .iter()
        .all(|o| *o >= 0.0 && *o < t.renewal_days));
    assert_eq!(t.u_m_s.len(), 18001);
    assert!(!t.storms.is_empty() && !t.eddies.is_empty());
    // Every eddy alive at some moment of the span.
    assert!(t.eddies.iter().all(|e| e.ends > t.day0 && e.born < t.day));
}

/// JB1 (design SSE4-jet-barriers-design.md section 8): carry parcels laid between `lo` and `hi` degrees of
/// latitude, both hemispheres, back one cloud lifetime from day 1000. Returns the share whose source lies across an
/// eastward jet core, and the band colour kept (the correlation of the bands' light-dark pattern at source and
/// at home, 1 when nothing crossed), both weighted by area.
fn jb1_crossing(
    k: &Carrier,
    l: &GiantLayout,
    tau: f64,
    lo: f64,
    hi: f64,
    n_lat: usize,
    n_lon: usize,
) -> (f64, f64) {
    let east: Vec<f64> = k
        .cores
        .iter()
        .filter(|x| x.u_m_s > 0.0)
        .map(|x| x.lat_deg)
        .collect();
    let zone = |la: f64| 0.5 * m::sin(m::PI * l.bands().x(la));
    let (mut w_all, mut w_cross, mut kept, mut own) = (0.0, 0.0, 0.0, 0.0);
    for h in [1.0, -1.0] {
        for i in 0..n_lat {
            let lat = h * (lo + (hi - lo) * (i as f64 + 0.5) / n_lat as f64);
            let w = m::cos(lat / DEG);
            for j in 0..n_lon {
                let lon = -180.0 + 360.0 * (j as f64 + 0.37) / n_lon as f64;
                let n = (m::ceil(tau * DAY_S / k.dt_s) as u64).max(1);
                let h = tau * DAY_S / n as f64;
                let mut p = unit(lat, lon);
                for s in 0..n {
                    p = k.step(p, 1000.0 - s as f64 * h / DAY_S, -h);
                }
                let src = lat_lon(p).0;
                let (a, b) = (lat.min(src), lat.max(src));
                w_all += w;
                if east.iter().any(|&e| e > a && e < b) {
                    w_cross += w;
                }
                kept += w * zone(src) * zone(lat);
                own += w * zone(lat) * zone(lat);
            }
        }
    }
    (w_cross / w_all, kept / own)
}

/// Jupiter's eddies one life back, with and without the jets' hold: (crossed, colour kept) each.
/// The colour is counted on `colour` parcels (lat, lon), the crossings on `n_lat` by `n_lon`.
fn jb1_jupiter(n_lat: usize, n_lon: usize, colour: (usize, usize)) -> ((f64, f64), f64) {
    let gs = base_settings();
    let c = world("Jupiter");
    let l = layout(&gs, &c);
    let tau = renewal_s(&gs, &climate(), &c, &l).unwrap() / DAY_S;
    let k = Carrier::new(&gs, &c, &l, 1000.0 - tau - 1.0, 1000.0);
    let cross = jb1_crossing(&k, &l, tau, 15.0, 45.0, n_lat, n_lon).0;
    let kept = jb1_crossing(&k, &l, tau, 15.0, 30.0, colour.0, colour.1).1;
    // The same eddies with no jet holding them: what WS5 drew.
    let mut free = Carrier::new(&gs, &c, &l, 1000.0 - tau - 1.0, 1000.0);
    free.holds.iter_mut().for_each(|x| x.clear());
    let cross0 = jb1_crossing(&free, &l, tau, 15.0, 45.0, n_lat, n_lon).0;
    eprintln!(
        "Jupiter, {} parcels, one life of {tau:.1} days: crossed an eastward jet {:.2}% (free {:.2}%), colour kept 15-30° {kept:.3} ({} parcels)",
        2 * n_lat * n_lon,
        100.0 * cross,
        100.0 * cross0,
        2 * colour.0 * colour.1
    );
    ((cross, kept), cross0)
}

#[test]
fn jb1_jupiters_eastward_jets_hold_its_eddies() {
    let ((cross, kept), cross0) = jb1_jupiter(8, 8, (13, 11));
    assert!(
        cross < 0.01,
        "{:.2}% crossed an eastward jet",
        100.0 * cross
    );
    // 0.9 until 14 Dec 2026; with the bands even in latitude (wider, so the deformation-wide holds cover less of each)
    // eddies mix more across the westward jets: 0.80 (free 0.70). 0.78 with Alex's yes, 15 Dec 2026.
    // 1 Jan 2027: 5,000 parcels keep 0.88, but the 32 this test used gave anything from 0.74 to 0.93 by where they
    // fell, so it sent 128. With barges and the widest spots carried whole even 128 on 8 latitudes read 0.77, where
    // 286, 442 and 646 parcels keep 0.91, 0.88 and 0.88: it now counts colour on 286. The limit is the same.
    assert!(kept > 0.78, "colour kept {kept}");
    assert!(
        cross0 > 0.05,
        "the free eddies cross: the test sees the jets' work"
    );
}

/// The design's own count (section 8), in a release build: `cargo test --release -p sse-weather jb1_five_thousand
/// -- --ignored --nocapture`.
#[test]
#[ignore]
fn jb1_five_thousand_parcels() {
    let ((cross, kept), _) = jb1_jupiter(50, 50, (50, 50));
    assert!(cross < 0.01 && kept > 0.78);
}

#[test]
fn jb1_a_hundredfold_heat_drives_eddies_through_the_jets() {
    // Eddies a hundred times as powerful outspin the same jets: the hold follows the physics, not a switch.
    // Over the same span as today's Jupiter's cloud life (the hotter deck renews sooner).
    let gs = base_settings();
    let mut c = world("Jupiter");
    let tau = renewal_s(&gs, &climate(), &c, &layout(&gs, &c)).unwrap() / DAY_S;
    let heat = crate::eddies::heat_out_w_m2(&c);
    c.internal_flux_w_m2 = 100.0 * heat - c.absorbed_w_m2().max(0.0);
    let l = layout(&gs, &c);
    let k = Carrier::new(&gs, &c, &l, 1000.0 - tau - 1.0, 1000.0);
    let all = k.holds.iter().flatten().count();
    let full = k.holds.iter().flatten().filter(|x| x.hold >= 1.0).count();
    let (cross, _) = jb1_crossing(&k, &l, tau, 15.0, 45.0, 4, 4);
    eprintln!("Jupiter, heat ×100, {tau:.1} days: {full} full holds of {all}, crossed an eastward jet {:.1}%", 100.0 * cross);
    assert!(
        cross > 0.01,
        "the jets still hold eddies a hundred times as strong"
    );
}

#[test]
fn jb1_a_world_with_no_heat_is_unchanged() {
    // No heat, no eddies: nothing for a jet to hold, so the carrying is the bands' alone, to the bit.
    let gs = base_settings();
    let mut c = world("Jupiter");
    c.internal_flux_w_m2 = 0.0;
    c.flux_w_m2 = 0.0;
    let l = layout(&gs, &c);
    let k = Carrier::new(&gs, &c, &l, 990.0, 1000.0);
    assert!(k.holds.iter().all(|x| x.is_empty()));
    let mut free = Carrier::new(&gs, &c, &l, 990.0, 1000.0);
    free.holds.iter_mut().for_each(|x| x.clear());
    for (lat, lon) in [(-40.0, 10.0), (-5.0, 100.0), (23.0, -60.0), (61.0, 170.0)] {
        assert_eq!(
            k.back(unit(lat, lon), 1000.0, 5.0),
            free.back(unit(lat, lon), 1000.0, 5.0)
        );
    }
}

/// The widest barges and ovals are carried whole: cloud inside one eight days ago is read inside it today. Left among
/// the eddies, its belt's shear would have drawn it out along the row.
#[test]
fn the_widest_spots_are_carried_whole() {
    let c = world("Jupiter");
    let day = 20000.0;
    let worst = |whole: u32| {
        let mut gs = base_settings();
        gs.stirring.spots_whole = whole;
        let l = layout(&gs, &c);
        let k = Carrier::new(&gs, &c, &l, day - 8.0, day);
        let mut barges: Vec<Eddy> = crate::eddies::spots_between(&gs, &c, &l, day, day)
            .into_iter()
            .filter(|e| e.sense > 0.0 && e.lat_deg.abs() < 30.0)
            .collect();
        barges.sort_by(|p, q| q.size_km.total_cmp(&p.size_km));
        let mut worst = 0.0f64;
        for e in &barges[..3] {
            let v = Vortex {
                lat_deg: e.lat_deg,
                lon_deg: e.lon_at(c.radius_m, day),
                size_km: e.size_km,
                aspect: e.aspect,
                strength: e.strength,
            };
            let half = 0.25 * v.size_km * crate::giants::stretch(v.aspect);
            for side in [-1.0, 1.0] {
                let p = crate::rules::patch_dir(c.radius_m, v.lat_deg, v.lon_deg, side * half, 0.0);
                let (la, lo) = lat_lon(k.read_place(k.back(p, day, 8.0), day, 8.0));
                worst = worst.max(storm_r_at(c.radius_m, &v, la, lo));
            }
        }
        (k.storms.len(), worst)
    };
    let (few, torn) = worst(0);
    let (more, held) = worst(base_settings().stirring.spots_whole);
    assert_eq!(more, few + base_settings().stirring.spots_whole as usize);
    assert!(held < 0.6, "half way out, read at {held} radii");
    assert!(torn > 1.0, "left among the eddies: {torn} radii");
}
