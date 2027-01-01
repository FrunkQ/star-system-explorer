// WS2: a giant's eddies from the heat it sends out (design SSE4-stirred-clouds-design.md 3.2, 3.3).
use super::*;
use crate::giants::{base_settings, fixtures, layout};

fn world(name: &str) -> Conditions {
    fixtures()
        .into_iter()
        .find(|f| f.conditions.label == name)
        .expect("fixture")
        .conditions
}

/// The speed of an eddy as wide as the band holding 45°N.
fn band_speed(name: &str) -> f64 {
    let gs = base_settings();
    let c = world(name);
    let l = layout(&gs, &c);
    let b = bands(&l)
        .into_iter()
        .find(|b| b.north && b.lat_lo_deg <= 45.0 && b.lat_hi_deg > 45.0)
        .unwrap();
    eddy_speed(&c, eddy_power(&gs, &c), b.width_m(c.radius_m))
}

#[test]
fn ws2_eddies_run_at_the_speed_their_heat_gives() {
    // Jupiter's eddy power is what Cassini measured, 0.5 to 1.0e-5 W/kg (Galperin et al. 2014; absolute, EP1).
    let gs0 = base_settings();
    let eps = eddy_power(&gs0, &world("Jupiter"));
    assert!(
        (0.5e-5..=1.0e-5).contains(&eps),
        "Jupiter's eddy power {eps} W/kg"
    );
    // At band width that is about 12 m/s on Jupiter (17 m/s when the efficiency was fitted to it, WS2), and
    // Saturn follows from its own heat, gravity and band width at about 5.5 m/s.
    let j = band_speed("Jupiter");
    assert!((j / 11.7 - 1.0).abs() < 0.05, "Jupiter {j}");
    let s = band_speed("Saturn");
    assert!((s / 5.5 - 1.0).abs() < 0.1, "Saturn {s}");
    // Every world follows the cube-root law in its heat, gravity and band width, from Jupiter's fit. (The ice
    // giants' three bands are about 21,000 km wide, so their eddies come out at 6 to 7 m/s, not the design's
    // "about 3": still sixty times slower than their 400 m/s jets.)
    let gs = base_settings();
    let fgl = |w: &str| {
        let c = world(w);
        let l = layout(&gs, &c);
        let b = bands(&l)
            .into_iter()
            .find(|b| b.north && b.lat_lo_deg <= 45.0 && b.lat_hi_deg > 45.0)
            .unwrap();
        heat_out_w_m2(&c) * c.gravity_m_s2 * b.width_m(c.radius_m)
    };
    for w in ["Saturn", "Uranus", "Neptune"] {
        let want = j * m::cbrt(fgl(w) / fgl("Jupiter"));
        let u = band_speed(w);
        assert!(
            (u / want - 1.0).abs() < 0.02,
            "{w}: {u} m/s, the law gives {want}"
        );
    }
}

#[test]
fn ws2_an_eddy_against_the_shear_is_gone_in_one_shear_time() {
    let gs = base_settings();
    let c = world("Jupiter");
    let l = layout(&gs, &c);
    let es = eddies_between(&gs, &c, &l, 100.0, 100.0);
    assert!(es.len() > 1000, "{} eddies", es.len());
    let torn: Vec<&Eddy> = es.iter().filter(|e| e.torn).collect();
    let held: Vec<&Eddy> = es.iter().filter(|e| !e.torn).collect();
    assert!(
        !torn.is_empty() && !held.is_empty(),
        "{} torn, {} held",
        torn.len(),
        held.len()
    );
    for e in &torn {
        let zeta = zonal_vorticity(&gs, &l, c.radius_m, e.lat_deg).abs();
        let life_s = (e.ends - e.born) * DAY_S;
        assert!(
            life_s <= 1.0 / zeta * (1.0 + 1e-9),
            "lived {life_s} s against a shear time {}",
            1.0 / zeta
        );
    }
    // A torn eddy has no steady shape (held at the limit, sqrt 2 - 1); a held one has its own.
    for e in &torn {
        assert!((e.aspect - (m::sqrt(2.0) - 1.0)).abs() < 1e-12, "{e:?}");
    }
    for e in &held {
        assert!(e.aspect > m::sqrt(2.0) - 1.0, "{e:?}");
    }
    eprintln!("Jupiter day 100: {} eddies, {} torn", es.len(), torn.len());
}

#[test]
fn ws2_the_same_eddies_whichever_date_asks() {
    let gs = base_settings();
    let c = world("Saturn");
    let l = layout(&gs, &c);
    let span = eddies_between(&gs, &c, &l, 990.0, 1010.0);
    let at = eddies_between(&gs, &c, &l, 1000.0, 1000.0);
    let alive = |e: &&Eddy| e.born <= 1000.0 && e.ends >= 1000.0;
    let a: Vec<&Eddy> = span.iter().filter(alive).collect();
    let b: Vec<&Eddy> = at.iter().filter(alive).collect();
    assert!(!b.is_empty());
    assert_eq!(a, b);
}

#[test]
fn ws2_no_heat_no_eddies() {
    let gs = base_settings();
    let mut c = world("Uranus");
    c.internal_flux_w_m2 = 0.0;
    c.flux_w_m2 = 0.0;
    let l = layout(&gs, &c);
    assert!(eddies_between(&gs, &c, &l, 0.0, 10.0).is_empty());
}

// WS3: plumes from the heat below, and how fast the deck is renewed (design 3.4, 3.5).

#[test]
fn ws3_plumes_alive_average_the_count_their_heat_gives() {
    let gs = base_settings();
    let c = world("Jupiter");
    let l = layout(&gs, &c);
    let (want, _) = plume_count(&gs, &c);
    assert!(want > 10.0, "Jupiter {want} plumes");
    // Over a long run of dates the plumes alive average the block's count.
    let ps = plumes_between(&gs, &c, &l, 0.0, 400.0);
    let mut sum = 0.0;
    let n = 200;
    for k in 0..n {
        let day = 100.0 + k as f64;
        sum += ps.iter().filter(|p| p.born <= day && p.ends > day).count() as f64;
    }
    let mean = sum / n as f64;
    assert!(
        (mean / want - 1.0).abs() < 0.2,
        "{mean} alive on average, the block gives {want}"
    );
    // The same plumes whichever date asks.
    let alive = |p: &&Plume| p.born <= 250.0 && p.ends > 250.0;
    let one = plumes_between(&gs, &c, &l, 250.0, 250.0);
    let at: Vec<&Plume> = one.iter().filter(alive).collect();
    let span: Vec<&Plume> = ps.iter().filter(alive).collect();
    assert!(!at.is_empty());
    assert_eq!(at, span);
}

#[test]
fn ws3_no_heat_from_below_no_plumes() {
    let gs = base_settings();
    let mut c = world("Saturn");
    c.internal_flux_w_m2 = 0.0;
    let l = layout(&gs, &c);
    assert!(plumes_between(&gs, &c, &l, 0.0, 100.0).is_empty());
}

#[test]
fn ws3_a_deck_is_renewed_in_months() {
    let gs = base_settings();
    let cs = &crate::scenario::settings().climate;
    let c = world("Jupiter");
    let l = layout(&gs, &c);
    let d = renewal_s(&gs, cs, &c, &l).expect("Jupiter's deck renews") / DAY_S;
    // Micron ammonia grains falling through a scale height of deck: weeks to a year (unverified).
    assert!(d > 10.0 && d < 1000.0, "{d} days");
    eprintln!("Jupiter's deck renewed in {d:.0} days");
}

/// The renewal time, its fall-out half, and the decks, for a fixture world.
fn renewal_parts(c: &Conditions) -> (f64, f64, String) {
    let gs = base_settings();
    let cs = &crate::scenario::settings().climate;
    let l = layout(&gs, c);
    let tau = renewal_s(&gs, cs, c, &l).expect("the deck renews") / DAY_S;
    let fall = fall_out_s(&gs, cs, c, &l).expect("the deck falls out") / DAY_S;
    (tau, fall, l.layers.join(", "))
}

#[test]
fn ws3b_rising_air_renews_jupiters_deck_in_one_to_three_months() {
    // Note SSE4-cloud-renewal-rising-air-note.md section 3: about 40 to 70 days (absolute, unverified).
    let (tau, fall, deep) = renewal_parts(&world("Jupiter"));
    eprintln!("Jupiter: renewed in {tau:.1} days, fall-out alone {fall:.1} days, decks {deep}");
    assert!(tau > 30.0 && tau < 100.0, "{tau} days");
    assert!(
        tau < 0.8 * fall,
        "overturning should matter on Jupiter: {tau} against {fall}"
    );
}

#[test]
fn ws3b_no_heat_from_below_renews_by_fall_out_alone() {
    let mut c = world("Jupiter");
    c.internal_flux_w_m2 = 0.0;
    let (tau, fall, _) = renewal_parts(&c);
    assert_eq!(tau, fall);
}

#[test]
fn ws3b_uranus_barely_overturns() {
    // Little heat from inside: its deck is renewed almost only by fall-out (note section 3).
    let (tau, fall, deep) = renewal_parts(&world("Uranus"));
    eprintln!("Uranus: renewed in {tau:.2} days, fall-out alone {fall:.1} days, decks {deep}");
    assert!(tau > 0.95 * fall, "{tau} against {fall}");
    assert!(
        tau < fall,
        "Uranus's small heat should still overturn a little: {tau} against {fall}"
    );
}

/// A belt's storms trail the great oval leaning on it, on the side the belt's wind blows to, and nowhere near evenly
/// round the planet (Li et al. 2004: most of Jupiter's rise beside and behind the Great Red Spot).
#[test]
fn a_great_oval_gathers_its_belts_storms_in_its_wake() {
    let (gs, c) = (base_settings(), crate::giants::fixture("Jupiter"));
    let l = layout(&gs, &c);
    let a = c.radius_m;
    let (mut near, mut round) = (0.0, 0.0);
    for span in 0..12 {
        let day = 400.0 * (10 * span) as f64;
        let wakes = Wakes::on(&gs, &c, &l, 10 * span);
        let Some(o) = wakes.ovals.first() else {
            continue;
        };
        for p in plumes_between(&gs, &c, &l, day, day + 20.0) {
            let off = (p.lat_deg - o.lat_deg).abs() / DEG * a / o.half_m[0];
            if !(1.0..WAKE_LEANS_R).contains(&off) {
                continue;
            }
            let slip = zonal_wind(&gs, &l, a, p.lat_deg) - o.wind_m_s;
            let at = drift_lon(o.wind_m_s, a, o.lat_deg, o.lon_deg, o.day, p.born);
            let behind = crate::giants::wrap(p.lon_deg - at) * slip.signum();
            // The quarter of the circle behind it, against the same quarter ahead.
            if (0.0..90.0).contains(&behind) {
                near += 1.0;
            } else if (-90.0..0.0).contains(&behind) {
                round += 1.0;
            }
        }
    }
    assert!(
        near > 20.0 && near > 2.0 * round,
        "behind {near}, ahead {round}"
    );
    // With no heat from inside nothing recharges, so nothing gathers.
    let mut cold = c.clone();
    cold.internal_flux_w_m2 = 0.0;
    let w = Wakes::on(&gs, &cold, &l, 0);
    assert!(w.lon(&cold, |_| 50.0, -20.0, 0.0, 0.5, 0.0).is_none());
}

/// A belt holds a few long barges turning with its own winds, as Jupiter's northern belt does (Rogers 2017,
/// arXiv:1707.03343: 12 to 14 barges and white ovals together round the planet, 6 barges in 1999), and the cloud
/// inside them is thinner than the belt's own average.
#[test]
fn belts_hold_long_barges_with_thinner_cloud_inside() {
    let (gs, c) = (base_settings(), crate::giants::fixture("Jupiter"));
    let l = layout(&gs, &c);
    let a = c.radius_m;
    let (mut n, mut long, mut dates) = (0.0, 0.0, 0.0);
    for i in 0..20 {
        let day = 4000.0 * i as f64;
        dates += 1.0;
        for e in spots_between(&gs, &c, &l, day, day) {
            if e.sense < 0.0 || !(8.0..16.0).contains(&e.lat_deg) {
                continue;
            }
            n += 1.0;
            long += e.aspect;
            // Turning as the belt does, no longer than its next outbreak.
            assert!(
                zonal_vorticity(&gs, &l, a, e.lat_deg) * spin_sign(&l) > 0.0,
                "{e:?}"
            );
            assert!(e.ends - e.born <= 12.0 * 365.25, "{e:?}");
        }
    }
    let each = n / dates;
    assert!((2.0..=12.0).contains(&each), "{each} barges at once");
    assert!(long / n > 1.5, "length over width {}", long / n);

    // Inside the widest one in its prime, against its own row.
    let (day, e) = (0..40)
        .flat_map(|i| {
            let day = 1000.0 * i as f64;
            spots_between(&gs, &c, &l, day, day)
                .into_iter()
                .filter(|e| e.sense > 0.0 && (8.0..16.0).contains(&e.lat_deg))
                .map(move |e| (day, e))
        })
        .filter(|(day, e)| ((day - e.born) / (e.ends - e.born) - 0.5).abs() < 0.2)
        .max_by(|p, q| p.1.size_km.total_cmp(&q.1.size_km))
        .expect("a barge in its prime");
    let p = crate::giants::prepare(&gs, &c, crate::contract::Date { day });
    let depth = |lon: f64| {
        crate::giants::giant_cell(&gs, &c, &p, e.lat_deg, lon)
            .layers
            .iter()
            .map(|k| k.optical_depth * k.cloud_cover)
            .sum::<f64>()
    };
    let row = (0..180).map(|i| depth(2.0 * i as f64 - 180.0)).sum::<f64>() / 180.0;
    let inside = depth(e.lon_at(a, day));
    assert!(inside < 0.85 * row, "{inside} inside, {row} round the row");
}
