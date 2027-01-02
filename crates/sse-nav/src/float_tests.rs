use crate::float::*;
use crate::scenario::settings;

fn sea() -> Liquid {
    Liquid {
        name: "water".into(),
        density_kg_m3: 1025.0,
        gravity_m_s2: 9.81,
        depth_m: None,
    }
}
/// Titan's: methane with ethane and nitrogen in it, about half as heavy as water.
fn methane() -> Liquid {
    Liquid {
        name: "methane".into(),
        density_kg_m3: 550.0,
        gravity_m_s2: 1.35,
        depth_m: None,
    }
}
fn at(at_m: f64, width_m: f64) -> Station {
    Station {
        at_m,
        width_m,
        depth_m: None,
        up_m: 0.0,
    }
}
fn rod(long: f64, wide: f64, density: f64) -> Hull {
    Hull {
        mass_kg: density * long * core::f64::consts::PI * wide * wide / 4.0,
        mass_at_m: long / 2.0,
        stations: vec![at(0.0, wide), at(long, wide)],
        ..Default::default()
    }
}
/// A blunt cone about Apollo's size: a curved shield of 4.69 m radius, 3.91 m across, its mass low.
pub(crate) fn capsule() -> Hull {
    let r = 4.69_f64;
    let deep = r - (r * r - 1.955_f64 * 1.955).sqrt();
    let mut s: Vec<Station> = (0..=12)
        .map(|i| {
            let f = f64::from(i) / 12.0;
            let x = deep * f * f;
            at(x, 2.0 * (2.0 * r * x - x * x).max(0.0).sqrt())
        })
        .collect();
    s.push(at(3.2, 0.8));
    Hull {
        name: "capsule".into(),
        mass_kg: 5000.0,
        mass_at_m: 1.05,
        spread_m: Some(1.15),
        stations: s,
        ..Default::default()
    }
}
/// A rocket the size of Sea Dragon, full: 150 m by 23 m and 18,850 t, open at its bell.
fn dragon() -> Hull {
    Hull {
        name: "Sea Dragon".into(),
        mass_kg: 1.885e7,
        mass_at_m: 62.0,
        stations: vec![at(12.0, 23.0), at(136.0, 23.0), at(150.0, 6.0)],
        ..Default::default()
    }
}

#[test]
fn a_disc_lies_flat_a_log_lies_down_and_iron_sinks() {
    let p = &settings().float;
    let disc = afloat(p, &rod(1.0, 6.0, 500.0), &sea()).unwrap();
    assert!(disc.rests[0].way == "upright" || disc.rests[0].way == "nose-down");
    // It pushes aside its own weight: under = density ratio of its height.
    assert!(
        (disc.rests[0].under_m - 500.0 / 1025.0).abs() < 0.01,
        "{disc:?}"
    );
    let log = afloat(p, &rod(20.0, 1.0, 500.0), &sea()).unwrap();
    assert_eq!(log.rests.len(), 1, "{log:?}");
    assert_eq!(log.rests[0].way, "level");
    assert!(log.rests[0].rolls_freely, "{log:?}");
    let iron = afloat(p, &rod(2.0, 1.0, 7800.0), &sea()).unwrap();
    assert_eq!(iron.result, "sinks");
    assert!(iron.rests.is_empty());
}

#[test]
fn a_block_that_floats_on_water_sinks_in_methane_and_gravity_only_slows_the_bob() {
    let p = &settings().float;
    let h = rod(1.0, 6.0, 700.0);
    assert_eq!(afloat(p, &h, &sea()).unwrap().result, "floats");
    assert_eq!(afloat(p, &h, &methane()).unwrap().result, "sinks");
    let light = Liquid {
        gravity_m_s2: 9.81 / 4.0,
        ..sea()
    };
    let (a, b) = (
        afloat(p, &h, &sea()).unwrap().rests[0].clone(),
        afloat(p, &h, &light).unwrap().rests[0].clone(),
    );
    assert!((a.under_m - b.under_m).abs() < 1e-9);
    assert!((b.bob_s / a.bob_s - 2.0).abs() < 1e-9);
}

#[test]
fn a_capsule_rests_either_way_up_as_apollos_did() {
    let a = afloat(&settings().float, &capsule(), &sea()).unwrap();
    let ways: Vec<&str> = a.rests.iter().map(|r| r.way.as_str()).collect();
    // Stable one, on its shield, and stable two, hanging nose down.
    assert_eq!(ways, ["upright", "leaning-nose-down"]);
}

#[test]
fn the_liquid_hits_a_flat_capsule_harder_than_a_hanging_one() {
    let p = &settings().float;
    let f = |lean: f64, q: &Liquid| hit(p, &capsule(), q, lean, 9.5).unwrap();
    let (flat, hung) = (f(0.0, &sea()), f(27.5, &sea()));
    // von Karman's own answer for this shield: 19 g; tests of the real one flat on read tens of g.
    assert!((13.0..40.0).contains(&flat.peak_g));
    assert!(hung.peak_g < 0.8 * flat.peak_g);
    assert!(f(0.0, &methane()).peak_g < flat.peak_g);
    // Twice as fast, four times as hard.
    let twice = hit(p, &capsule(), &sea(), 0.0, 19.0).unwrap();
    assert!((twice.peak_g / flat.peak_g - 4.0).abs() < 1e-6);
}

#[test]
fn sea_dragon_falls_over_without_ballast_and_stands_with_it() {
    let p = &settings().float;
    let h = dragon();
    let bare = afloat(p, &h, &sea()).unwrap();
    assert!(bare.rests.iter().all(|r| r.way != "upright"), "{bare:?}");
    let b = ballast(p, &h, &sea())
        .unwrap()
        .expect("some ballast does it");
    let stood = afloat(p, &h.with(b.wet_kg, b.at_m, 0.0), &sea()).unwrap();
    let r = stood.from(0.0).unwrap();
    assert_eq!(r.way, "upright");
    // The study's picture: the second stage clear of the water, the first mostly in it.
    assert!((60.0..95.0).contains(&r.under_m), "{r:?}");
}

#[test]
fn it_settles_where_it_rests() {
    let p = &settings().float;
    let h = capsule();
    let a = afloat(p, &h, &sea()).unwrap();
    let r = a.from(20.0).unwrap();
    let t = settle(p, &h, &sea(), r, 20.0, 8.0).unwrap();
    let (first, last) = (t[0], t[t.len() - 1]);
    assert!(first.mass_over_m > 0.0);
    assert!(
        (last.mass_over_m - r.mass_over_m).abs() < 0.1,
        "{last:?} {r:?}"
    );
    assert!((last.lean_deg - r.lean_deg).abs() < 3.0, "{last:?}");
    // A log stood on end falls over onto its side.
    let log = rod(20.0, 1.0, 500.0);
    let a = afloat(p, &log, &sea()).unwrap();
    let t = settle(p, &log, &sea(), a.from(0.0).unwrap(), 0.0, 1.0).unwrap();
    assert!(
        (t[t.len() - 1].lean_deg - 90.0).abs() < 8.0,
        "{:?}",
        t[t.len() - 1]
    );
}

/// What stands on a barge lifts its weight past the middle of its depth, and it still floats deck up.
#[test]
fn a_loaded_barge_floats_deck_up() {
    for mass_up_m in [2.0, 2.9, 3.0, 3.02, 3.15, 4.0, 6.0] {
        let end = |at_m: f64| Station {
            at_m,
            width_m: 30.0,
            depth_m: Some(6.0),
            up_m: 3.0,
        };
        let h = Hull {
            name: "barge".into(),
            mass_kg: 4.0e6,
            mass_at_m: 45.0,
            mass_up_m,
            stations: vec![end(0.0), end(90.0)],
            square: true,
            ..Hull::default()
        };
        let f = afloat(&settings().float, &h, &sea()).unwrap();
        let r = f.from(90.0).unwrap();
        assert!((r.lean_deg - 90.0).abs() < 1.0, "{mass_up_m}: {r:?}");
        // No lean belongs to two rests.
        let all: f64 = f.rests.iter().map(|r| r.from_deg[1] - r.from_deg[0]).sum();
        assert!(all < 360.1, "{mass_up_m}: {:?}", f.rests);
    }
}

#[test]
fn a_boat_keeps_its_deck_up_and_a_long_hull_hardly_feels_short_waves() {
    let p = &settings().float;
    let boat = Hull {
        name: "boat".into(),
        mass_kg: 20_000.0,
        mass_at_m: 6.0,
        mass_up_m: 0.2,
        stations: vec![
            Station {
                at_m: 0.0,
                width_m: 3.6,
                depth_m: Some(1.8),
                up_m: 0.0,
            },
            Station {
                at_m: 12.0,
                width_m: 3.6,
                depth_m: Some(1.8),
                up_m: 0.0,
            },
        ],
        square: true,
        ..Default::default()
    };
    let a = afloat(p, &boat, &sea()).unwrap();
    let r = a.from(90.0).unwrap();
    assert!((r.lean_deg - 90.0).abs() < 1.0);
    // Mass over density and the surface it covers, as the boats' own sum has it.
    assert!(
        (r.under_m - 20_000.0 / 1025.0 / (3.6 * 12.0)).abs() < 0.01,
        "{r:?}"
    );
    assert!(r.side_metacentre_m > 0.0);
    let short = Wave {
        wavelength_m: 6.0,
        amplitude_m: 0.2,
        period_s: 1.96,
    };
    let long = Wave {
        wavelength_m: 200.0,
        amplitude_m: 1.0,
        period_s: 11.3,
    };
    let x = rides(p, &boat, r, &[(short, 0.0), (long, 0.0)]).unwrap();
    assert!(x[0].rise_m.abs() < 0.03);
    assert!((x[1].rise_m - 1.0).abs() < 0.15);
}

mod launch {
    use super::*;
    use crate::ascent::{ascend, ascend_from, AirAt, Engines, Rocket, Site, Stage, Wet};
    use sse_core::math as m;

    /// The 1962 study's rocket: 11,600 t and 5,900 t of stages (the pack's own split was wrong), 81 and 260 s of burning.
    fn sea_dragon(first_thrust_n: f64) -> Rocket {
        let stage = |name: &str, dry_kg, propellant_kg, length_m, e: Engines| Stage {
            name: name.into(),
            dry_kg,
            propellant_kg,
            length_m,
            width_m: 23.0,
            engines: vec![e],
            ..Default::default()
        };
        Rocket {
            name: "Sea Dragon".into(),
            stages: vec![
                stage(
                    "first stage",
                    1.3e6,
                    1.03e7,
                    68.0,
                    Engines {
                        count: 1,
                        thrust_n: Some(first_thrust_n),
                        isp_s: Some(265.0),
                        exit_width_m: 12.0,
                        ..Default::default()
                    },
                ),
                stage(
                    "second stage",
                    5.3e5,
                    5.37e6,
                    55.0,
                    Engines {
                        count: 1,
                        vacuum_thrust_n: Some(6.28e7),
                        vacuum_isp_s: Some(409.0),
                        exit_width_m: 16.0,
                        ..Default::default()
                    },
                ),
            ],
            payload_kg: 5.5e5,
            length_m: 150.0,
            width_m: 23.0,
            ..Default::default()
        }
    }
    fn air(z: f64) -> AirAt {
        let p = 101_325.0 * m::exp(-z / 7_600.0);
        AirAt {
            density_kg_m3: p / (287.0 * 260.0),
            sound_m_s: 323.0,
            pressure_pa: p,
        }
    }
    fn site() -> Site<'static> {
        Site {
            name: "sea".into(),
            radius_m: 6.371e6,
            gravity_m_s2: 9.81,
            ground_m: 0.0,
            spin_m_s: 408.0,
            air: &air,
        }
    }

    #[test]
    fn sea_dragon_lights_under_the_sea_and_reaches_orbit() {
        let s = settings();
        let v = sea_dragon(3.558e8);
        let hull = v.hull();
        let b = ballast(&s.float, &hull, &sea()).unwrap().unwrap();
        let a = afloat(&s.float, &hull.with(b.wet_kg, b.at_m, 0.0), &sea()).unwrap();
        let r = a.from(0.0).unwrap();
        // Its mouths are the zero of its hull's frame, under its foot.
        let mouth_m = hull.with(b.wet_kg, b.at_m, 0.0).mass_at_m - r.mass_over_m;
        let wet = Wet {
            liquid: &sea(),
            hull: &hull,
            mouth_m,
            float: &s.float,
        };
        let up = ascend_from(&s.ascent, &site(), Some(&wet), &v, None).unwrap();
        assert_eq!(up.outcome.result, "orbit", "{:?}", up.outcome.why);
        // Some seconds under, as the study's readers put it at about five.
        let out = up.outcome.left_liquid_s.unwrap();
        assert!((3.0..8.0).contains(&out), "{out}");
        let dry = ascend(&s.ascent, &site(), &v, None).unwrap();
        assert!(dry.outcome.result == "orbit");
    }

    #[test]
    fn one_too_weak_to_fly_stays_afloat() {
        let s = settings();
        let v = sea_dragon(1.5e8);
        let hull = v.hull();
        let wet = Wet {
            liquid: &sea(),
            hull: &hull,
            mouth_m: 60.0,
            float: &s.float,
        };
        let up = ascend_from(&s.ascent, &site(), Some(&wet), &v, None).unwrap();
        assert_eq!(up.outcome.result, "stays-afloat", "{:?}", up.outcome);
        assert!(up.outcome.thrust_to_weight < 1.0, "{:?}", up.outcome);
    }
}
