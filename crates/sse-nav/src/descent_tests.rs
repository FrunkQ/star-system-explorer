use crate::descent::{descend, plan_down, plan_from_orbit, with_last_blast, EntryState, World};
use crate::scenario::settings;
use sse_core::math as m;

use crate::scenario::iso_air as iso;

fn world<'a>(
    name: &str,
    radius_km: f64,
    g: f64,
    air: &'a dyn Fn(f64) -> (f64, f64),
    k: f64,
) -> World<'a> {
    World {
        name: name.into(),
        radius_m: radius_km * 1000.0,
        gravity_m_s2: g,
        ground_m: 0.0,
        air,
        sutton_graves_k: k,
        surface_wind_m_s: 0.0,
        spin_m_s: 0.0,
    }
}

#[test]
fn earth_capsules_land_on_parachutes() {
    let s = settings();
    let d = &s.descent;
    let air = iso(1.225, 250.0, 0.029, 1.4, 9.81);
    let w = world("Earth", 6371.0, 9.81, &air, d.sutton_graves["N2-O2"]);
    let e = EntryState {
        altitude_m: 120_000.0,
        speed_m_s: 7600.0,
        flight_path_deg: -1.5,
    };
    let out = descend(&d.run, &w, &d.landers["capsule"], &e);
    let o = &out.outcome;
    assert_eq!(o.result, "landed", "{o:?}");
    assert_eq!(o.method, "chute");
    assert!(!o.needs_engines);
    assert!(
        o.touchdown_m_s < 10.0 && o.touchdown_m_s > 4.0,
        "{}",
        o.touchdown_m_s
    );
    assert!(o.peak_g > 2.0 && o.peak_g < 10.0, "{}", o.peak_g);
    assert!(
        o.peak_heat_w_cm2 > 20.0 && o.peak_heat_w_cm2 < 400.0,
        "{}",
        o.peak_heat_w_cm2
    );
    assert!(out.events.iter().any(|e| e.kind == "chute"));
    assert!(out.events.windows(2).all(|p| p[0].t_s <= p[1].t_s));
}

#[test]
fn thin_air_on_mars_needs_engines() {
    let s = settings();
    let d = &s.descent;
    let air = iso(0.020, 210.0, 0.044, 1.29, 3.71);
    let w = world("Mars", 3389.5, 3.71, &air, d.sutton_graves["CO2"]);
    // From a low orbit, lift up (a direct hyperbolic entry needs bank
    // guidance, which is not modelled).
    let e = EntryState {
        altitude_m: 150_000.0,
        speed_m_s: 3460.0,
        flight_path_deg: -2.0,
    };
    let mut chute_only = d.landers["mars-lander"].clone();
    chute_only.engine = None;
    let out = descend(&d.run, &w, &chute_only, &e);
    assert!(out.outcome.needs_engines);
    assert!(
        out.outcome.chute_terminal_m_s.unwrap() > 40.0,
        "{:?}",
        out.outcome
    );
    assert_eq!(out.outcome.result, "crash");
    let out = descend(&d.run, &w, &d.landers["mars-lander"], &e);
    assert_eq!(out.outcome.method, "chute-and-engines", "{:?}", out.outcome);
    assert!(
        matches!(out.outcome.result.as_str(), "landed" | "hard-landing"),
        "{:?}",
        out.outcome
    );
    assert!(out.outcome.propellant_used_kg > 0.0);
}

#[test]
fn titan_parachute_descent_is_long() {
    let s = settings();
    let d = &s.descent;
    let air = iso(5.4, 94.0, 0.028, 1.4, 1.352);
    let w = world("Titan", 2574.7, 1.352, &air, d.sutton_graves["N2-CH4"]);
    let e = EntryState {
        altitude_m: 400_000.0,
        speed_m_s: 6000.0,
        flight_path_deg: -65.0,
    };
    let out = descend(&d.run, &w, &d.landers["titan-probe"], &e);
    let o = &out.outcome;
    assert_eq!(o.result, "landed", "{o:?}");
    assert!(!o.needs_engines);
    assert!(o.duration_s > 1.5 * 3600.0, "{} h", o.duration_s / 3600.0);
    assert!(o.touchdown_m_s < 7.0, "{}", o.touchdown_m_s);
}

#[test]
fn airless_worlds_land_on_engines() {
    let s = settings();
    let d = &s.descent;
    let air = |_h: f64| (0.0, 1.0);
    let w = world("Moon", 1737.4, 1.62, &air, d.sutton_graves_default);
    let v_orb = m::sqrt(4.9048e12 / (1737.4e3 + 15_000.0));
    let e = EntryState {
        altitude_m: 15_000.0,
        speed_m_s: v_orb,
        flight_path_deg: 0.0,
    };
    let out = descend(&d.run, &w, &d.landers["moon-lander"], &e);
    let o = &out.outcome;
    assert_eq!(o.result, "landed", "{o:?}");
    assert_eq!(o.method, "engines");
    assert!(o.needs_engines);
    assert!(o.why.iter().any(|w| w.contains("no air")));
    // Δv at least the orbital speed (gravity losses on top).
    let lm = &d.landers["moon-lander"];
    let e = lm.engine.as_ref().unwrap();
    let dv = e.isp_s * crate::G0 * m::ln(lm.mass_kg / (lm.mass_kg - o.propellant_used_kg));
    assert!(dv > v_orb && dv < 1.5 * v_orb, "{dv} against {v_orb}");
}

/// The craft suggested where there is no air (packs/base-parts `designs`): it lands on the Moon with enough left to fly
/// back to orbit, and on Mercury, whose harder pull the plain Moon lander does not survive.
#[test]
fn the_open_lander_lands_on_the_moon_and_can_leave_again() {
    let pack: serde_json::Value =
        serde_json::from_str(include_str!("../../../packs/base-parts/pack.json")).unwrap();
    let designs = pack["provides"]["other"]["designs"].as_array().unwrap();
    let design = designs.iter().find(|d| d["id"] == "turnstone").unwrap();
    let ship: crate::descent::Lander = serde_json::from_value(design["lander"].clone()).unwrap();
    let engine = ship.engine.as_ref().unwrap();
    let s = settings();
    let air = |_h: f64| (0.0, 1.0);
    for (name, radius_km, g, returns) in [
        ("Moon", 1737.4, 1.62, true),
        ("Mercury", 2439.7, 3.70, false),
    ] {
        let w = world(name, radius_km, g, &air, s.descent.sutton_graves_default);
        let radius_m = radius_km * 1000.0;
        let v_orb = m::sqrt(g * radius_m * radius_m / (radius_m + 15_000.0));
        let e = EntryState {
            altitude_m: 15_000.0,
            speed_m_s: v_orb,
            flight_path_deg: 0.0,
        };
        let o = descend(&s.descent.run, &w, &ship, &e).outcome;
        assert_eq!(o.result, "landed", "{name}: {o:?}");
        let dry = ship.mass_kg - engine.propellant_kg;
        let left = engine.isp_s * crate::G0 * m::ln((ship.mass_kg - o.propellant_used_kg) / dry);
        // A tenth over the orbit's own speed for the climb.
        assert_eq!(left > 1.1 * v_orb, returns, "{name}: {left} m/s left");
    }
}

/// LR1 (landing run-through): a ship with a torch drive and a bare hull (a
/// Traveller far trader: 1 g, 3000 km/s exhaust, a hull good for 1 W/cm²)
/// burns up if it enters Mars's air at orbital speed, so plan_down flies it
/// down on its engines from the top of the air instead, as ship_at_world's
/// powered landing reckons. A capsule that enters well keeps its entry, and a
/// lander too weak to hover keeps its honest verdict.
#[test]
fn a_torch_ship_flies_down_from_orbit() {
    let s = settings();
    let d = &s.descent;
    let air = iso(0.020, 210.0, 0.044, 1.29, 3.71);
    let w = world("Mars", 3389.5, 3.71, &air, d.sutton_graves["CO2"]);
    let e = EntryState {
        altitude_m: 150_000.0,
        speed_m_s: 3460.0,
        flight_path_deg: -2.0,
    };
    let mass = 840_000.0;
    let mut ship = d.landers["mars-lander"].clone();
    ship.name = "Far trader".into();
    ship.mass_kg = mass;
    ship.chute = None;
    ship.heat_limit_w_cm2 = 1.0;
    ship.touchdown_m_s = 1.0;
    ship.jettison_kg = 0.0;
    ship.lift_to_drag = 0.0;
    ship.engine = Some(crate::descent::Engine {
        thrust_n: 1.0 * crate::G0 * mass,
        isp_s: 3.0e6 / crate::G0,
        propellant_kg: 40_000.0,
        vacuum_thrust_n: None,
        vacuum_isp_s: None,
        on_air: false,
        over_push: None,
        over_s: None,
    });
    let entry = descend(&d.run, &w, &ship, &e);
    assert_eq!(entry.outcome.result, "burned-up", "{:?}", entry.outcome);
    let out = plan_down(&d.run, &w, &ship, &e);
    let o = &out.outcome;
    assert_eq!(o.result, "landed", "{o:?}");
    assert_eq!(o.method, "engines-from-orbit");
    assert!(o.peak_heat_w_cm2 <= 1.0, "{}", o.peak_heat_w_cm2);
    assert!(o.why[0].contains("burned up"), "{:?}", o.why);
    // A lander that enters well keeps the entry.
    let ml = plan_down(&d.run, &w, &d.landers["mars-lander"], &e);
    assert_eq!(ml, descend(&d.run, &w, &d.landers["mars-lander"], &e));
    // Under its weight the drive cannot hold it up: the entry stands.
    let mut weak = ship.clone();
    weak.engine.as_mut().unwrap().thrust_n = 0.3 * crate::G0 * mass;
    assert_eq!(plan_down(&d.run, &w, &weak, &e).outcome.result, "burned-up");
}

#[test]
fn an_armoured_drop_ship_lands_on_its_engines_and_can_leave_again() {
    // The app's own drop ship (packs/base-parts `designs`), with lift, no parachute: the engines used to light high up,
    // where lift levels it off and a stopping distance along its path looks like the height left, and it fell out of
    // propellant. Air that will do the braking is left to do it.
    let pack: serde_json::Value =
        serde_json::from_str(include_str!("../../../packs/base-parts/pack.json")).unwrap();
    let design = pack["provides"]["other"]["designs"]
        .as_array()
        .unwrap()
        .iter()
        .find(|d| d["id"] == "kittiwake")
        .unwrap();
    let ship: crate::descent::Lander = serde_json::from_value(design["lander"].clone()).unwrap();
    let s = settings();
    let air = iso(1.5, 290.0, 0.029, 1.4, 9.5);
    let w = world(
        "Jungle",
        6148.0,
        9.5,
        &air,
        s.descent.sutton_graves["N2-O2"],
    );
    let e = EntryState {
        altitude_m: 122_000.0,
        speed_m_s: 7570.0,
        flight_path_deg: -2.0,
    };
    let d = descend(&s.descent.run, &w, &ship, &e);
    assert_eq!(d.outcome.result, "landed", "{:?} {:?}", d.outcome, d.events);
    // It keeps what it needs to leave: an engine that works in vacuum, and hydrogen enough to fly back to orbit.
    let e = ship.engine.as_ref().unwrap();
    let used = d.outcome.propellant_used_kg;
    assert!(used < 0.05 * e.propellant_kg, "{:?}", d.outcome);
    // The tiles stay inside what they are used again at.
    assert!(d.outcome.peak_heat_w_cm2 < 0.9 * ship.heat_limit_w_cm2);
    let wet_t = (ship.mass_kg - used) / 1000.0;
    let climber: crate::Ship = serde_json::from_value(serde_json::json!({
        "name": "Kittiwake", "wet_t": wet_t, "dry_t": (ship.mass_kg - e.propellant_kg) / 1000.0, "crew": 4, "reserve": 0.0,
        "accel_g": e.vacuum_thrust_n.unwrap() / (wet_t * 1000.0) / crate::G0,
        "exhaust_km_s": e.vacuum_isp_s.unwrap() * crate::G0 / 1000.0,
    }))
    .unwrap();
    // Earth's own pull and orbit are a little harder than the jungle world's.
    let sys = crate::scenario::sol();
    let earth = sys.body("Earth").unwrap();
    let at = crate::entry::at_world(
        &s.entry,
        &s.descent,
        &climber,
        earth,
        earth.air.as_ref(),
        0.0,
        String::new(),
    );
    let up = at.checks.iter().find(|c| c.id == "take-off").unwrap();
    assert!(
        up.figures["delta_v_m_s"] < up.figures["usable_delta_v_m_s"],
        "{:?} {:?}",
        up.figures,
        d.outcome
    );
}

/// A big ship that falls belly first and turns upright to land, tonnes aboard
/// and engines given: about SpaceX's published third Starship.
fn belly_ship(dry_t: f64, propellant_t: f64, steered: bool) -> crate::descent::Lander {
    serde_json::from_value(serde_json::json!({
        "name": "ship", "mass_kg": (dry_t + propellant_t) * 1000.0, "area_m2": 500.0, "cd": 1.5,
        "nose_radius_m": 4.5, "lift_to_drag": 0.35, "steered": steered,
        "flip": {"s": 6.0, "area_m2": 64.0, "cd": 1.0},
        "heat_limit_w_cm2": 150.0, "g_limit": 6.0, "touchdown_m_s": 3.0,
        // A light ship lands on two of its engines.
        "engine": {"thrust_n": if dry_t > 200.0 { 7.87e6 } else { 5.25e6 }, "isp_s": 350.0, "propellant_kg": propellant_t * 1000.0}
    }))
    .unwrap()
}

#[test]
fn a_ship_that_rolls_lands_on_mars_straight_from_earth() {
    let s = settings();
    let d = &s.descent;
    let air = iso(0.017, 215.0, 0.044, 1.29, 3.73);
    let w = world("Mars", 3389.5, 3.73, &air, d.sutton_graves["CO2"]);
    let e = |speed_m_s: f64, flight_path_deg: f64| EntryState {
        altitude_m: 125_000.0,
        speed_m_s,
        flight_path_deg,
    };
    // A hundred tonnes of cargo or twenty, on a slow course or a quick one.
    for (dry, fuel, v, path) in [
        (220.0, 60.0, 5800.0, -11.0),
        (220.0, 60.0, 5800.0, -13.0),
        (220.0, 60.0, 7000.0, -13.0),
        (140.0, 40.0, 5800.0, -11.0),
        (140.0, 40.0, 7000.0, -13.0),
    ] {
        let o = descend(&d.run, &w, &belly_ship(dry, fuel, true), &e(v, path)).outcome;
        assert_eq!(o.result, "landed", "{dry} t at {v} m/s, {path}: {o:?}");
        // A little over a quarter of its weight, the turn on its engines paid for.
        assert!(o.propellant_used_kg < 0.26 * dry * 1000.0, "{o:?}");
        // The same ship held at one bank does not get down.
        let o = descend(&d.run, &w, &belly_ship(dry, fuel, false), &e(v, path)).outcome;
        assert_ne!(o.result, "landed", "{dry} t at {v} m/s, {path}: {o:?}");
    }
    // Too shallow, and no roll can hold it down: it leaves again.
    let o = descend(&d.run, &w, &belly_ship(220.0, 60.0, true), &e(7000.0, -8.0)).outcome;
    assert_eq!(o.result, "still-descending", "{o:?}");
}

#[test]
fn a_tanker_comes_home_belly_first() {
    let s = settings();
    let d = &s.descent;
    let air = iso(1.225, 250.0, 0.029, 1.4, 9.81);
    let w = world("Earth", 6371.0, 9.81, &air, d.sutton_graves["N2-O2"]);
    let e = EntryState {
        altitude_m: 120_000.0,
        speed_m_s: 7800.0,
        flight_path_deg: -1.2,
    };
    let o = descend(&d.run, &w, &belly_ship(120.0, 30.0, true), &e).outcome;
    assert_eq!(o.result, "landed", "{o:?}");
    // Thick air does nearly all of it: a few tonnes stop what is left.
    assert!(o.propellant_used_kg < 12_000.0, "{o:?}");
    assert!(o.peak_g < 4.0, "{o:?}");
}

/// On a small world whose air reaches far up, the usual entry's low point is over a hundred kilometres high and in air far
/// too thin to brake: every craft went round until its time ran out, and one with a strong engine never lit it (its
/// stopping distance is short). It comes in steeper instead, down to the ground.
#[test]
fn small_worlds_with_almost_no_air_are_landed_on() {
    let pack: serde_json::Value =
        serde_json::from_str(include_str!("../../../packs/base-parts/pack.json")).unwrap();
    let designs = pack["provides"]["other"]["designs"].as_array().unwrap();
    let design = designs.iter().find(|d| d["id"] == "kittiwake").unwrap();
    let ship: crate::descent::Lander = serde_json::from_value(design["lander"].clone()).unwrap();
    assert!(ship.lift_to_drag > 0.0);
    let mut plain = ship.clone();
    plain.lift_to_drag = 0.0;
    let s = settings();
    let d = &s.descent;
    // Radius (km), pull, temperature and pressure: Triton, and a world as small with a hundred times the air, and Ceres.
    for (name, r_km, g, t_k, pa) in [
        ("Triton", 1353.4, 0.779, 38.0, 1.4),
        ("More air", 1353.4, 0.779, 38.0, 140.0),
        ("Ceres", 469.7, 0.284, 168.0, 0.0),
    ] {
        let air = iso(pa * 0.028 / (8.314 * t_k), t_k, 0.028, 1.4, g);
        let w = world(name, r_km, g, &air, d.sutton_graves["N2-CH4"]);
        let mut z = if pa > 0.0 { 0.0 } else { 15_000.0 };
        while air(z).0 > d.run.top_density {
            z += 1000.0;
        }
        let r = r_km * 1000.0;
        let usual = EntryState {
            altitude_m: z,
            speed_m_s: m::sqrt(g * r * r / (r + z)),
            flight_path_deg: if pa > 0.0 { d.entry_fpa_deg } else { 0.0 },
        };
        assert_eq!(
            plan_down(&d.run, &w, &ship, &usual).outcome.result,
            "still-descending",
            "{name}"
        );
        for v in [&ship, &plain] {
            let (e, out) = plan_from_orbit(&d.run, &w, v, usual.clone());
            let o = &out.outcome;
            assert_eq!(o.result, "landed", "{name}: {o:?}");
            assert!(e.flight_path_deg < usual.flight_path_deg, "{name}: {e:?}");
            assert!(o.duration_s < 3600.0, "{name}: {o:?}");
            let engine = v.engine.as_ref().unwrap();
            assert!(o.propellant_used_kg < 0.4 * engine.propellant_kg, "{o:?}");
        }
        // Without engines the air alone cannot stop it: it hits the ground, or with no air at all stays up.
        let mut glider = ship.clone();
        glider.engine = None;
        let (_, out) = plan_from_orbit(&d.run, &w, &glider, usual.clone());
        let ends = if pa > 0.0 {
            "crash"
        } else {
            "still-descending"
        };
        assert_eq!(out.outcome.result, ends, "{name}");
    }
}

/// A ship turns upright with its engines lit, on the time its own weight, engines and swivel give it, and pays for it.
#[test]
fn a_belly_ship_lights_its_engines_and_they_turn_it() {
    let s = settings();
    let d = &s.descent;
    let air = iso(1.225, 250.0, 0.029, 1.4, 9.81);
    let w = world("Earth", 6371.0, 9.81, &air, d.sutton_graves["N2-O2"]);
    let e = EntryState {
        altitude_m: 125_000.0,
        speed_m_s: 7800.0,
        flight_path_deg: -1.5,
    };
    let fly = |turn_s: f64| {
        let mut v = belly_ship(180.0, 60.0, true);
        v.flip.as_mut().unwrap().s = turn_s;
        let o = descend(&d.run, &w, &v, &e);
        assert_eq!(o.outcome.result, "landed", "{turn_s} s: {:?}", o.outcome);
        let lit = o.telemetry.iter().find(|t| t.thrust > 0.0).unwrap();
        (o.outcome.propellant_used_kg, lit.altitude_m)
    };
    let (quick, slow) = (fly(0.0), fly(5.0));
    // Slower to turn, it lights higher and burns more.
    assert!(slow.1 > quick.1 + 250.0, "{quick:?} {slow:?}");
    assert!(slow.0 > quick.0 + 1000.0, "{quick:?} {slow:?}");
    assert!((400.0..1500.0).contains(&slow.1), "{slow:?}");
}

/// A craft that asks for a last blast (LA8) falls for longer, stops in a moment with its engines pushed past full, and
/// settles: on any world whose pull its engines beat, for no more propellant than the even way down.
#[test]
fn a_last_blast_stops_it_late_and_hard() {
    let s = settings();
    let d = &s.descent;
    // Mars, Earth, and a world that pulls nearly twice as hard under thick air.
    for (r_km, g, rho, lifts) in [
        (3389.5, 3.73, 0.016, 2.0),
        (6371.0, 9.8, 1.2, 1.8),
        (6371.0, 18.0, 3.0, 1.15),
    ] {
        let air = iso(rho, 250.0, 0.029, 1.4, g);
        let w = world("any", r_km, g, &air, 1e-5);
        let mut v = d.landers["moon-lander"].clone();
        v.mass_kg = 90_000.0;
        v.area_m2 = 120.0;
        v.heat_limit_w_cm2 = 1e6;
        v.touchdown_m_s = 4.0;
        v.g_limit = 15.0;
        v.jettison_kg = 0.0;
        let e = v.engine.as_mut().unwrap();
        e.thrust_n = lifts * g * v.mass_kg;
        e.isp_s = 3000.0;
        e.propellant_kg = 20_000.0;
        let e = EntryState {
            altitude_m: 60_000.0,
            speed_m_s: 800.0,
            flight_path_deg: -40.0,
        };
        let even = plan_down(&d.run, &w, &v, &e);
        assert_eq!(even.outcome.result, "landed");
        assert!(even.telemetry.iter().all(|t| t.thrust <= 1.0 + 1e-9));
        let hard = with_last_blast(&d.run, &w, &mut v, &e, even.clone());
        assert!(v.last_blast, "{:?}", hard.outcome);
        assert_eq!(hard.outcome.result, "landed", "{:?}", hard.outcome);
        let most = hard.telemetry.iter().map(|t| t.thrust).fold(0.0, f64::max);
        assert!((1.4..=1.5 + 1e-9).contains(&most), "{most}");
        // No longer past full than its engines may be.
        let past: Vec<f64> = hard
            .telemetry
            .iter()
            .filter(|t| t.thrust > 1.0 + 1e-9)
            .map(|t| t.t_s)
            .collect();
        let past_s = past[past.len() - 1] - past[0];
        assert!(
            (0.5..=d.run.last_blast.s + 0.1).contains(&past_s),
            "{past_s}"
        );
        assert!(hard.outcome.touchdown_m_s <= even.outcome.touchdown_m_s + 0.1);
        assert!(hard.outcome.propellant_used_kg < 1.01 * even.outcome.propellant_used_kg);
        assert!(hard.outcome.duration_s < even.outcome.duration_s);
        // An engine that says it may not be pushed past full is not.
        v.engine.as_mut().unwrap().over_push = Some(1.0);
        let held = with_last_blast(&d.run, &w, &mut v, &e, even.clone());
        assert_eq!(held.outcome.result, "landed");
        assert!(held.telemetry.iter().all(|t| t.thrust <= 1.0 + 1e-9));
        // Too weak to hold itself up, or with no engine at all: nothing changes but what it says.
        v.engine.as_mut().unwrap().thrust_n = 0.9 * g * v.mass_kg;
        let weak = plan_down(&d.run, &w, &v, &e);
        let same = with_last_blast(&d.run, &w, &mut v, &e, weak.clone());
        assert_eq!(same.telemetry, weak.telemetry);
        assert!(!v.last_blast);
        v.engine = None;
        let falls = plan_down(&d.run, &w, &v, &e);
        assert_eq!(
            with_last_blast(&d.run, &w, &mut v, &e, falls.clone()),
            falls
        );
    }
}

/// A way in is flown as the turning air sees it (LA9). With no air to feel, turning changes nothing but the speed of
/// the ground at the end: a stone falls to it in the same time, whichever way round it came.
#[test]
fn a_turning_world_changes_no_fall_but_its_ground() {
    let s = settings();
    let none = |_: f64| (0.0, 0.0);
    let mut stone = s.descent.landers["capsule"].clone();
    (stone.chute, stone.drogue, stone.engine) = (None, None, None);
    stone.lift_to_drag = 0.0;
    let e = EntryState {
        altitude_m: 60_000.0,
        speed_m_s: 1500.0,
        flight_path_deg: -8.0,
    };
    let fall = |spin: f64| {
        let mut w = world("Moon", 1737.4, 1.62, &none, 0.0);
        w.spin_m_s = spin;
        descend(&s.descent.run, &w, &stone, &e).outcome
    };
    let still = fall(0.0);
    for spin in [-400.0, 400.0, 1200.0] {
        let o = fall(spin);
        assert!((o.duration_s - still.duration_s).abs() < 0.3, "{o:?}");
        assert!(
            (o.touchdown_m_s < still.touchdown_m_s) == (spin > 0.0),
            "{o:?}"
        );
    }
}

/// The Galileo probe met Jupiter's air at 47.4 km/s, 8.4 degrees below level, and felt 228 g at the most
/// (its air above the clouds is about 160 K).
#[test]
fn the_galileo_probe_feels_what_it_felt() {
    let s = settings();
    let (r, g) = (7.1492e7, 24.787);
    let (_, air) = crate::ascent_tests::giant_air(g, 165.0, 160.0, 0.00231, 0.3, 1.0);
    let air = |z: f64| {
        let a = air(z);
        (a.density_kg_m3, a.sound_m_s)
    };
    let mut w = world(
        "Jupiter",
        r / 1000.0,
        g,
        &air,
        s.descent.sutton_graves_default,
    );
    w.spin_m_s = crate::ascent::spin_along(r, 9.925 * 3600.0, 6.5, 90.0);
    let mut probe = s.descent.landers["capsule"].clone();
    (probe.chute, probe.drogue, probe.engine) = (None, None, None);
    (probe.mass_kg, probe.area_m2, probe.cd) = (339.0, 1.26, 1.05);
    (probe.nose_radius_m, probe.lift_to_drag, probe.g_limit) = (0.222, 0.0, 400.0);
    probe.heat_limit_w_cm2 = 1.0e6;
    // As the stars see it: the air's own speed up there put back on.
    let (h, v, slant) = (450_000.0, 47_400.0, (-8.4_f64).to_radians());
    let (u, sink) = (
        v * m::cos(slant) + w.spin_m_s * (r + h) / r,
        v * m::sin(slant),
    );
    let e = EntryState {
        altitude_m: h,
        speed_m_s: m::hypot(u, sink),
        flight_path_deg: m::atan2(sink, u).to_degrees(),
    };
    let o = descend(&s.descent.run, &w, &probe, &e);
    println!("{} {:?}", o.events[0].text, o.outcome);
    w.spin_m_s = 0.0;
    println!(
        "still: {}",
        descend(&s.descent.run, &w, &probe, &e).outcome.peak_g
    );
    assert!(
        (190.0..270.0).contains(&o.outcome.peak_g),
        "{:?}",
        o.outcome
    );
}
