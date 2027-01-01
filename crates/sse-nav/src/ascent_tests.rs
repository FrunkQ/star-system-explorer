use crate::ascent::{ascend, lit, AirAt, Ascent, Engines, Rocket, Site, Stage};
use crate::scenario::settings;
use sse_core::math as m;

/// Earth's standard air: (base height km, temperature K, lapse K/km) to 86 km
/// (US Standard Atmosphere 1976, NOAA-S/T 76-1562), then its tabled density,
/// joined in the logarithm.
fn earth_air(z: f64) -> AirAt {
    const LAYERS: [(f64, f64, f64); 7] = [
        (0.0, 288.15, -6.5),
        (11.0, 216.65, 0.0),
        (20.0, 216.65, 1.0),
        (32.0, 228.65, 2.8),
        (47.0, 270.65, 0.0),
        (51.0, 270.65, -2.8),
        (71.0, 214.65, -2.0),
    ];
    // km, kg/m³, K
    const HIGH: [(f64, f64, f64); 8] = [
        (86.0, 6.958e-6, 186.9),
        (100.0, 5.604e-7, 195.1),
        (120.0, 2.222e-8, 360.0),
        (140.0, 3.831e-9, 559.6),
        (160.0, 1.233e-9, 696.3),
        (180.0, 5.194e-10, 790.1),
        (200.0, 2.541e-10, 854.6),
        (250.0, 6.073e-11, 941.3),
    ];
    let r = sse_core::sheet::R_GAS / 0.028_964_4;
    let km = z.max(0.0) / 1000.0;
    let at = |rho: f64, t: f64| AirAt {
        density_kg_m3: rho,
        sound_m_s: m::sqrt(1.4 * r * t),
        pressure_pa: rho * r * t,
    };
    if km < 86.0 {
        let h = 6356.766 * km / (6356.766 + km);
        let g = 9.80665 / r * 1000.0;
        let mut p = 101_325.0;
        for (k, (b, tb, l)) in LAYERS.iter().enumerate() {
            let top = LAYERS.get(k + 1).map_or(84.852, |x| x.0);
            let d = h.min(top) - b;
            let t = tb + l * d;
            p *= if *l == 0.0 {
                m::exp(-g * d / tb)
            } else {
                m::exp(-g / l * m::ln(t / tb))
            };
            if h <= top {
                return at(p / (r * t), t);
            }
        }
    }
    let k = HIGH
        .iter()
        .rposition(|x| x.0 <= km)
        .unwrap_or(0)
        .min(HIGH.len() - 2);
    let (a, b) = (HIGH[k], HIGH[k + 1]);
    let f = (km - a.0) / (b.0 - a.0);
    at(
        a.1 * m::exp(f * m::ln(b.1 / a.1)),
        a.2 + f.min(1.0) * (b.2 - a.2),
    )
}

/// The Cape, heading 72 degrees east of north.
fn cape() -> Site<'static> {
    Site {
        name: "Earth".into(),
        radius_m: 6_371_000.0,
        gravity_m_s2: 9.82,
        ground_m: 0.0,
        spin_m_s: 465.1 * m::cos(28.6_f64.to_radians()) * m::sin(72.06_f64.to_radians()),
        air: &earth_air,
    }
}

/// Apollo 11's rocket as it flew (the file says where each figure is from).
fn apollo_11() -> Rocket {
    let text = include_str!("../../../tests/launch/apollo-11.json");
    let doc: serde_json::Value = serde_json::from_str(text).unwrap();
    serde_json::from_value(doc["rocket"].clone()).unwrap()
}

fn when(a: &Ascent, kind: &str) -> f64 {
    a.events
        .iter()
        .find(|e| e.kind == kind)
        .map_or(f64::NAN, |e| e.t)
}

#[track_caller]
fn near(what: &str, got: f64, want: f64, by: f64) {
    assert!(
        (got - want).abs() <= by,
        "{what}: {got} against {want} within {by}"
    );
}

/// Flown on nothing but its masses, engines and shape, the climb falls on the
/// one Apollo 11 flew (its flight evaluation report, tables 4-1 to 4-4; report
/// times are 0.3 s later than ours, which count from the release). Ours spends
/// least propellant and so goes through the air a little harder; the real one
/// was held to a push its body was cleared for.
#[test]
fn a_saturn_v_climbs_as_apollo_11_did() {
    let s = settings();
    let a = ascend(&s.ascent, &cape(), &apollo_11(), Some(189_000.0)).unwrap();
    let o = &a.outcome;
    assert_eq!(o.result, "orbit", "{o:#?} {:#?}", a.events);
    near("faster than sound, s", when(&a, "mach-1"), 66.0, 4.0);
    near("hardest push, s", o.max_q_s, 82.7, 6.0);
    near("hardest push, Pa", o.max_q_pa, 35_200.0, 5500.0);
    near("most push felt, g", o.peak_g, 3.94, 0.1);
    let first = &a.dropped[0];
    near("first stage let go, s", first.t, 162.0, 2.0);
    near("first stage let go, m", first.track[0][1], 66_700.0, 5000.0);
    near("first stage let go, km", first.track[0][2], 95.1, 12.0);
    let at = a.telemetry.iter().rfind(|t| t.t <= first.t).unwrap();
    near("speed over the ground, m/s", at.speed_m_s, 2402.7, 75.0);
    let down = first.impact.unwrap();
    near("first stage down, s", down[0], 543.4, 20.0);
    // The flatter path lets it go some 11 km further along, and it falls as
    // much further again: 6 in 100 past the real one.
    near("first stage down, km", down[1], 661.4, 40.0);
    let second = &a.dropped[1];
    near(
        "second stage let go, m",
        second.track[0][1],
        187_400.0,
        5000.0,
    );
    near("second stage let go, km", second.track[0][2], 1623.4, 30.0);
    let down = second.impact.unwrap();
    near("second stage down, s", down[0], 1213.4, 30.0);
    near("second stage down, km", down[1], 4392.5, 110.0);
    near("in orbit, s", o.duration_s, 699.0, 10.0);
    near("in orbit, km", o.downrange_km, 2634.0, 40.0);
    near(
        "left for the Moon, kg",
        o.propellant_left_kg,
        73_550.0,
        3000.0,
    );
    assert!(a.telemetry.len() < 600, "{}", a.telemetry.len());
    // The jet: held in near the ground, wide open high up.
    let low = a.telemetry.iter().find(|t| t.t > 1.0).unwrap();
    let high = a
        .telemetry
        .iter()
        .rfind(|t| t.stage == 0 && t.engines > 0)
        .unwrap();
    assert!(
        low.jet_m < 3.53 && high.jet_m > 25.0,
        "{} {}",
        low.jet_m,
        high.jet_m
    );
}

/// The same rocket on a world that pulls half as hard again never leaves.
#[test]
fn a_rocket_too_heavy_for_the_world_stays_on_its_pad() {
    let s = settings();
    let heavy = Site {
        gravity_m_s2: 14.0,
        ..cape()
    };
    let a = ascend(&s.ascent, &heavy, &apollo_11(), None).unwrap();
    assert_eq!(a.outcome.result, "stays-on-the-pad");
    assert!(a.outcome.thrust_to_weight < 1.0);
    assert!(a
        .telemetry
        .iter()
        .all(|t| t.altitude_m == 0.0 && t.t <= 0.0));
    assert!(a.telemetry.iter().any(|t| t.engines == 5));
    assert!(!a.outcome.why.is_empty());
    // Under air as thick as Venus's its great nozzles cannot push at all.
    let deep = |z: f64| AirAt {
        density_kg_m3: 65.0 * m::exp(-z / 15_900.0),
        sound_m_s: 410.0,
        pressure_pa: 9.2e6 * m::exp(-z / 15_900.0),
    };
    let venus = Site {
        name: "Venus".into(),
        radius_m: 6_051_800.0,
        gravity_m_s2: 8.87,
        ground_m: 0.0,
        spin_m_s: 0.0,
        air: &deep,
    };
    let a = ascend(&s.ascent, &venus, &apollo_11(), None).unwrap();
    assert_eq!(a.outcome.result, "stays-on-the-pad");
}

/// Without its upper stages' propellant it leaves, falls short and says so.
#[test]
fn a_rocket_short_of_propellant_falls_short_of_orbit() {
    let s = settings();
    let mut v = apollo_11();
    v.stages[1].propellant_kg -= 350_000.0;
    v.stages[2].propellant_kg = 1000.0;
    let a = ascend(&s.ascent, &cape(), &v, Some(189_000.0)).unwrap();
    assert_eq!(
        a.outcome.result, "short-of-orbit",
        "{:#?} {:#?}",
        a.outcome, a.events
    );
    assert!(
        a.outcome.why[0].contains("short of orbit"),
        "{:?}",
        a.outcome.why
    );
}

fn single(name: &str, dry_kg: f64, propellant_kg: f64, count: u32, vac: f64, isp: f64) -> Rocket {
    Rocket {
        name: name.into(),
        stages: vec![Stage {
            name: name.into(),
            dry_kg,
            propellant_kg,
            engines: vec![Engines {
                count,
                vacuum_thrust_n: Some(vac),
                vacuum_isp_s: Some(isp),
                exit_width_m: 1.3,
                ..Default::default()
            }],
            length_m: 50.0,
            width_m: 9.0,
            ..Default::default()
        }],
        length_m: 50.0,
        width_m: 9.0,
        ..Default::default()
    }
}

/// One big ship leaves Mars alone; Apollo's ascent stage leaves the Moon on
/// about the 1850 m/s its crews spent (Apollo by the Numbers, NASA SP-4029).
#[test]
fn single_ships_leave_mars_and_the_moon() {
    let s = settings();
    let thin = |z: f64| AirAt {
        density_kg_m3: 0.016 * m::exp(-z / 11_100.0),
        sound_m_s: 230.0,
        pressure_pa: 610.0 * m::exp(-z / 11_100.0),
    };
    let mars = Site {
        name: "Mars".into(),
        radius_m: 3_389_500.0,
        gravity_m_s2: 3.73,
        ground_m: 0.0,
        spin_m_s: 240.0,
        air: &thin,
    };
    let a = ascend(
        &s.ascent,
        &mars,
        &single("ship", 130e3, 600e3, 6, 2.4e6, 370.0),
        None,
    )
    .unwrap();
    let o = &a.outcome;
    assert_eq!(o.result, "orbit", "{o:#?}");
    assert!((3400.0..4300.0).contains(&o.ideal_m_s), "{o:#?}");
    assert!(o.lowest_m > 80_000.0, "{o:#?}");
    let none = |_: f64| AirAt::default();
    let moon = Site {
        name: "Moon".into(),
        radius_m: 1_737_400.0,
        gravity_m_s2: 1.625,
        ground_m: 0.0,
        spin_m_s: 0.0,
        air: &none,
    };
    let mut lm = single("ascent stage", 2450.0, 2375.0, 1, 15_600.0, 311.0);
    lm.length_m = 3.0;
    let a = ascend(&s.ascent, &moon, &lm, None).unwrap();
    let o = &a.outcome;
    assert_eq!(o.result, "orbit", "{o:#?}");
    near("speed spent, m/s", o.ideal_m_s, 1850.0, 60.0);
    assert_eq!(o.max_q_pa, 0.0);
}

/// The same climb twice is the same to the last bit.
#[test]
fn a_climb_is_flown_the_same_every_time() {
    let s = settings();
    let fly = || ascend(&s.ascent, &cape(), &apollo_11(), None).unwrap();
    assert_eq!(fly(), fly());
}

/// An engine quoted only on the ground still gains the air's push on its mouth
/// as it climbs: the F-1's 6.86 MN and 264.7 s come to within 2% and 3% of the
/// 7.88 MN and 304 s its own report gives with no air. A mouth too wide for the
/// ground gains no more than the widest that works there.
#[test]
fn ground_figures_give_the_thrust_with_no_air() {
    let s = settings();
    let mut e = Engines {
        count: 1,
        thrust_n: Some(6.86e6),
        isp_s: Some(264.7),
        exit_width_m: 3.53,
        ..Default::default()
    };
    let f1 = lit(&s.ascent, &e);
    assert!((f1.vacuum_n / 7.88e6 - 1.0).abs() < 0.02, "{f1:?}");
    let isp = f1.vacuum_n / (f1.flow * sse_core::sheet::G0);
    assert!((isp / 304.0 - 1.0).abs() < 0.03, "{isp}");
    assert_eq!(f1.ground_n, 6.86e6);
    e.exit_width_m = 20.0;
    let wide = lit(&s.ascent, &e).vacuum_n / 6.86e6;
    assert!(wide > 1.2 && wide < 1.4, "{wide}");
}

/// A stage's own flight starts from how the climb was moving as it let go.
#[test]
fn a_dropped_stage_says_how_it_was_moving_and_what_it_weighed() {
    let s = settings();
    let v = apollo_11();
    let a = ascend(&s.ascent, &cape(), &v, Some(189_000.0)).unwrap();
    let first = &a.dropped[0];
    let g = &first.let_go;
    near("empty", g.mass_kg, v.stages[0].dry_kg, 1.0);
    near("nothing kept", g.propellant_kg, 0.0, 1e-9);
    // The climb's own lines before and after it hold the same moment.
    let k = a.telemetry.iter().position(|x| x.t >= first.t).unwrap();
    let (b, c) = (&a.telemetry[k - 1], &a.telemetry[k]);
    let f = (first.t - b.t) / (c.t - b.t);
    let mix = |x: f64, y: f64| x + f * (y - x);
    near(
        "height",
        g.altitude_m,
        mix(b.altitude_m, c.altitude_m),
        200.0,
    );
    near(
        "way",
        g.downrange_km,
        mix(b.downrange_km, c.downrange_km),
        0.5,
    );
    near(
        "up",
        g.vertical_m_s,
        mix(b.vertical_m_s, c.vertical_m_s),
        20.0,
    );
    let speed = m::hypot(g.level_m_s, g.vertical_m_s);
    near("speed", speed, b.speed_m_s.max(c.speed_m_s), 40.0);
    // The track begins there too.
    near("track", first.track[0][1], g.altitude_m, 1e-6);
}

/// A stage that means to fly home stops with that much aboard, and the rest of
/// the rocket pays for it.
#[test]
fn a_stage_keeps_propellant_back_and_the_load_pays_for_it() {
    let s = settings();
    let fly = |v: &Rocket| ascend(&s.ascent, &cape(), v, Some(189_000.0)).unwrap();
    let plain = fly(&apollo_11());
    let mut v = apollo_11();
    v.stages[0].keep_kg = 150_000.0;
    let kept = fly(&v);
    let g = &kept.dropped[0].let_go;
    near("kept", g.propellant_kg, 150_000.0, 1.0);
    near("falls", g.mass_kg, v.stages[0].dry_kg + 150_000.0, 1.0);
    // It stops sooner and slower.
    assert!(kept.dropped[0].t < plain.dropped[0].t - 5.0);
    assert!(g.level_m_s < plain.dropped[0].let_go.level_m_s - 100.0);
    let (a, b) = (&plain.outcome, &kept.outcome);
    assert!(b.propellant_left_kg < a.propellant_left_kg - 5000.0 || b.result != "orbit");
    // Everything aboard at the start is burned, left or let go.
    let all: f64 = v.stages.iter().map(|x| x.propellant_kg).sum();
    near(
        "all",
        b.propellant_used_kg + b.propellant_left_kg + g.propellant_kg,
        all,
        1.0,
    );
    // More than it has is refused.
    v.stages[0].keep_kg = 1.0e9;
    assert!(v.check().is_err());
}

/// A rocket far too strong for the world it leaves, and so long that its nose
/// swings slowly, still gets to orbit: it stops its engines, turns level while
/// it drifts, and only then lights them again.
#[test]
fn a_saturn_v_leaves_the_moon_and_mercury() {
    let s = settings();
    let none = |_: f64| AirAt::default();
    for (name, radius_m, gravity_m_s2) in
        [("Moon", 1_737_400.0, 1.625), ("Mercury", 2_439_700.0, 3.7)]
    {
        let site = Site {
            name: name.into(),
            radius_m,
            gravity_m_s2,
            ground_m: 0.0,
            spin_m_s: 3.0,
            air: &none,
        };
        for target in [None, Some(100_000.0)] {
            let a = ascend(&s.ascent, &site, &apollo_11(), target).unwrap();
            assert_eq!(a.outcome.result, "orbit", "{name} {:#?}", a.outcome);
            let lit = a.telemetry.iter().find(|t| t.t > when(&a, "lit")).unwrap();
            assert!(lit.pitch_deg < 20.0, "{name} {lit:#?}");
        }
    }
}

/// A giant's air from a pressure deep in it up: warm as it is stirred, never colder than `skin`, as heights over
/// its one bar level, and the height of `bar`.
pub(crate) fn giant_air(
    g: f64,
    t1: f64,
    skin: f64,
    molar: f64,
    kappa: f64,
    bar: f64,
) -> (f64, impl Fn(f64) -> AirAt) {
    let rg = 8.314 / molar;
    let warm = move |lp: f64| (t1 * m::exp(kappa * lp)).max(skin);
    let mut rows = vec![];
    let (mut lp, mut z) = (m::ln(30.0), 0.0);
    while lp > -32.0 {
        rows.push((z, lp, warm(lp)));
        z += rg * warm(lp) / g * 0.02;
        lp -= 0.02;
    }
    let level = |bar: f64| rows.iter().find(|x| x.1 <= m::ln(bar)).unwrap().0;
    let (one, from) = (level(1.0), level(bar));
    let air = move |z: f64| {
        let z = z + one;
        let i = rows.partition_point(|x| x.0 < z).clamp(1, rows.len() - 1);
        let (a, b) = (rows[i - 1], rows[i]);
        let f = (z - a.0) / (b.0 - a.0);
        let pa = m::exp(a.1 + f * (b.1 - a.1)) * 1e5;
        let t = a.2 + f.clamp(0.0, 1.0) * (b.2 - a.2);
        AirAt {
            density_kg_m3: pa / (rg * t),
            sound_m_s: m::sqrt(rg * t / (1.0 - kappa)),
            pressure_pa: pa,
        }
    };
    (from - one, air)
}

/// From deep in a giant's air a ship with a modest push goes straight up until the air is thin, then turns (LA9).
#[test]
fn a_strong_ship_climbs_out_of_deep_air() {
    let p = crate::settings().ascent.clone();
    for (name, r, gm, day, t1, skin, mol, bar) in [
        (
            "Jupiter", 7.1492e7, 1.26687e17, 9.925, 165.0, 110.0, 0.00231, 5.0,
        ),
        (
            "Jupiter", 7.1492e7, 1.26687e17, 9.925, 165.0, 110.0, 0.00231, 10.0,
        ),
        (
            "Saturn", 6.0268e7, 3.7931e16, 10.656, 134.0, 84.0, 0.00207, 10.0,
        ),
    ] {
        let g = gm / (r * r);
        let (from, air) = giant_air(g, t1, skin, mol, 0.3, bar);
        let site = Site {
            name: name.into(),
            radius_m: r,
            gravity_m_s2: g,
            ground_m: from,
            spin_m_s: crate::ascent::spin_along(r, day * 3600.0, 0.0, 90.0),
            air: &air,
        };
        let mut v = single("trial", 1e5, 1e5, 1, 2e5 * 1.6 * g, 10_000.0);
        (v.length_m, v.width_m, v.g_limit) = (40.0, 8.0, Some(6.0));
        (v.stages[0].length_m, v.stages[0].width_m) = (40.0, 8.0);
        v.stages[0].engines[0].exit_width_m = 0.0;
        let o = ascend(&p, &site, &v, None).unwrap().outcome;
        assert_eq!(o.result, "orbit", "{name} from {bar} bar: {o:?}");
        // Weight and air take their share, not the most of it.
        assert!(
            o.drag_loss_m_s + o.gravity_loss_m_s < 0.15 * o.ideal_m_s,
            "{o:?}"
        );
    }
}

/// A ship with push to spare eases off in Titan's thick air instead of spending itself on it, and comes up with about
/// as much left as one with less push; flat out, ten times its weight fell short of orbit.
#[test]
fn a_very_strong_ship_eases_off_in_thick_air() {
    let p = crate::settings().ascent.clone();
    let (r, gm) = (2.5747e6, 8.978e12);
    let g = gm / (r * r);
    let (_, air) = giant_air(g, 94.0, 71.0, 0.028, 0.2, 1.4);
    let site = Site {
        name: "Titan".into(),
        radius_m: r,
        gravity_m_s2: g,
        ground_m: 0.0,
        spin_m_s: 11.7,
        air: &air,
    };
    let left = [3.0, 10.0].map(|push| {
        let mut v = single("trial", 28e3, 83e3, 1, 111e3 * push * g, 1000.0);
        (v.length_m, v.width_m, v.g_limit) = (40.0, 8.0, Some(6.0));
        v.stages[0].engines[0].exit_width_m = 0.0;
        let o = ascend(&p, &site, &v, None).unwrap().outcome;
        assert_eq!(o.result, "orbit", "{push}: {o:?}");
        assert!(o.drag_loss_m_s < 1000.0, "{push}: {o:?}");
        o.propellant_left_kg
    });
    near("propellant left", left[1], left[0], 3000.0);
}
