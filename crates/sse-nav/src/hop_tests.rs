use crate::ascent::{ascend, AirAt, Rocket, Site};
use crate::hop::{
    fill, fill_both, hop, reach, reach_both, Arms, Back, Close, Hopper, Load, Over, Rules, Start,
};
use crate::scenario::settings;
use sse_core::math as m;

fn rules(s: &crate::NavSettings) -> Rules<'_> {
    Rules {
        hop: &s.hop,
        ascent: &s.ascent,
        descent: &s.descent,
    }
}

/// Up to this much, a tenth of it kept.
fn upto(most_kg: f64) -> Load {
    Load {
        most_kg,
        reserve: 0.1,
        near_deg: None,
    }
}

fn no_air(_: f64) -> AirAt {
    AirAt::default()
}

/// Air as thin everywhere as its height says, one temperature all the way up.
fn iso(p0: f64, t: f64, molar: f64, gamma: f64, g: f64) -> impl Fn(f64) -> AirAt {
    let r = sse_core::sheet::R_GAS / molar;
    move |z| {
        let p = p0 * m::exp(-z.max(0.0) * g / (r * t));
        AirAt {
            density_kg_m3: p / (r * t),
            sound_m_s: m::sqrt(gamma * r * t),
            pressure_pa: p,
        }
    }
}

fn moon(air: &dyn Fn(f64) -> AirAt) -> Over<'_> {
    Over {
        name: "Moon".into(),
        radius_m: 1_737_400.0,
        gravity_m_s2: 1.62,
        from_m: 0.0,
        to_m: 0.0,
        arms: None,
        spin_m_s: 0.0,
        air,
        sutton_graves_k: 1.7e-4,
    }
}

/// About an Apollo lunar module on its descent stage: 15.2 t full, 8.2 t of it propellant.
fn lm() -> Hopper {
    serde_json::from_value(serde_json::json!({
        "name": "lunar module", "mass_kg": 15200.0, "area_m2": 20.0, "cd": 1.0, "nose_radius_m": 2.0,
        "heat_limit_w_cm2": 1.0, "touchdown_m_s": 3.0, "g_limit": 4.0,
        "engine": {"thrust_n": 45040.0, "isp_s": 311.0, "propellant_kg": 8200.0}
    }))
    .unwrap()
}

/// The Hopper of the For All Mankind pack, about: 12 t empty with its cargo, 20 t of methane and oxygen.
fn hopper(fuel_t: f64) -> Hopper {
    serde_json::from_value(serde_json::json!({
        "name": "Hopper", "mass_kg": 12000.0 + 1000.0 * fuel_t, "area_m2": 36.0, "cd": 1.2, "nose_radius_m": 3.4,
        "heat_limit_w_cm2": 100.0, "touchdown_m_s": 3.0, "g_limit": 4.0,
        "engine": {"thrust_n": 3.2e5, "isp_s": 350.0, "propellant_kg": 1000.0 * fuel_t}
    }))
    .unwrap()
}

/// The least speed that carries over `turn` radians of a bare world and comes down at the same height, m/s: the
/// answer by hand that a hop is held against.
fn least(o: &Over, turn: f64) -> f64 {
    let half = m::sin(0.5 * turn);
    m::sqrt(o.gravity_m_s2 * o.radius_m * 2.0 * half / (1.0 + half))
}

fn mars(spin_m_s: f64, air: &dyn Fn(f64) -> AirAt) -> Over<'_> {
    Over {
        name: "Mars".into(),
        radius_m: 3_389_500.0,
        gravity_m_s2: 3.71,
        from_m: 0.0,
        to_m: 1000.0,
        arms: None,
        spin_m_s,
        air,
        sutton_graves_k: 1.9e-4,
    }
}

fn earth(air: &dyn Fn(f64) -> AirAt) -> Over<'_> {
    Over {
        name: "Earth".into(),
        radius_m: 6_371_000.0,
        gravity_m_s2: 9.81,
        from_m: 0.0,
        to_m: 0.0,
        arms: None,
        spin_m_s: 0.0,
        air,
        sutton_graves_k: 1.74e-4,
    }
}

fn fuel(v: &Hopper) -> f64 {
    v.lander.engine.as_ref().unwrap().propellant_kg
}

fn lands(r: Rules, o: &Over, v: &Hopper, km: f64) -> crate::hop::Hop {
    let h = hop(r, o, v, None, km * 1000.0).unwrap();
    let q = &h.outcome;
    assert_eq!(q.result, "landed", "{km} km: {q:?}");
    assert!(q.miss_m.abs() < 25.0, "{km} km: {q:?}");
    assert!(q.touchdown_m_s <= v.lander.touchdown_m_s, "{q:?}");
    h
}

#[test]
fn a_moon_hop_costs_little_more_than_the_least_there_is() {
    let s = settings();
    let o = moon(&no_air);
    let h = lands(rules(&s), &o, &lm(), 100.0);
    let q = &h.outcome;
    let by_hand = least(&o, 1.0e5 / o.radius_m);
    // 396 m/s by hand for a kick; an engine this small burns for most of a minute at each end and pays for it.
    assert!((by_hand - 396.0).abs() < 3.0, "{by_hand}");
    for v in [q.leave_m_s, q.land_m_s] {
        assert!(v > by_hand && v < 510.0, "{q:?}");
    }
    // The account closes: what it burned, what is left, and the mass on the last line.
    assert!((q.propellant_used_kg + q.propellant_left_kg - 8200.0).abs() < 1e-6);
    let last = h.telemetry.last().unwrap();
    assert!(
        (last.mass_kg - (15200.0 - q.propellant_used_kg)).abs() < 60.0,
        "{last:?}"
    );
    assert!((last.downrange_km - q.distance_km).abs() < 0.1);
}

#[test]
fn a_long_hop_follows_the_worlds_curve() {
    let s = settings();
    let o = moon(&no_air);
    let mut v = lm();
    let e = v.lander.engine.as_mut().unwrap();
    (e.thrust_n, e.isp_s) = (1.5e5, 900.0);
    let quarter = 0.5 * core::f64::consts::PI * o.radius_m / 1000.0;
    let q = lands(rules(&s), &o, &v, quarter).outcome;
    let by_hand = least(&o, 0.5 * core::f64::consts::PI);
    assert!((by_hand - 1527.0).abs() < 2.0, "{by_hand}");
    for v in [q.leave_m_s, q.land_m_s] {
        assert!(v > by_hand && v < 1.07 * by_hand, "{q:?}");
    }
    // Over flat ground the same distance would ask √(g·d) = 2103 m/s.
    assert!(q.leave_m_s < 1700.0);
}

#[test]
fn less_in_the_tanks_goes_less_far_and_the_reach_is_true() {
    let s = settings();
    let r = rules(&s);
    let o = moon(&no_air);
    let far: Vec<f64> = [1.0, 0.5, 0.25]
        .iter()
        .map(|part| {
            reach(r, &o, &lm().filled(8200.0 * part), 0.1)
                .unwrap()
                .distance_km
        })
        .collect();
    for (got, km) in far.iter().zip([498.0, 180.0, 56.0]) {
        assert!((got / km - 1.0).abs() < 0.03, "{far:?}");
    }
    assert!(far[0] > 2.0 * far[1] && far[1] > 2.0 * far[2], "{far:?}");
    // It lands there with its tenth kept, and does not a tenth farther on.
    let v = lm().filled(4100.0);
    let there = lands(r, &o, &v, 0.99 * far[1]).outcome.propellant_left_kg;
    assert!((there - 410.0).abs() < 60.0 && there > 400.0, "{there}");
    let past = hop(r, &o, &v, None, 1100.0 * far[1]).unwrap().outcome;
    assert!(past.propellant_left_kg < 380.0, "{past:?}");
}

#[test]
fn cargo_shortens_the_reach() {
    let s = settings();
    let o = moon(&no_air);
    let far = |cargo: f64| {
        let mut v = lm().filled(4100.0);
        v.lander.mass_kg += cargo;
        reach(rules(&s), &o, &v, 0.1).unwrap().distance_km
    };
    let (none, two) = (far(0.0), far(2000.0));
    assert!(two > 0.0 && two < 0.75 * none, "{none} {two}");
}

#[test]
fn what_it_says_to_put_in_is_enough_and_not_much_more() {
    let s = settings();
    let r = rules(&s);
    let o = moon(&no_air);
    let f = fill(r, &o, &lm(), None, 1.0e5, upto(8200.0))
        .unwrap()
        .unwrap();
    let q = lands(r, &o, &lm().filled(f.put_in_kg), 100.0).outcome;
    assert!(
        (q.propellant_left_kg / f.put_in_kg - 0.1).abs() < 0.01,
        "{f:?} {q:?}"
    );
    // Far less than flying there on full tanks burns: it does not carry what it does not need.
    let full = lands(r, &o, &lm(), 100.0).outcome.propellant_used_kg;
    assert!(f.burns_kg < 0.7 * full, "{f:?} {full}");
    // Farther than it holds: no answer rather than a wrong one.
    assert_eq!(fill(r, &o, &lm(), None, 2.0e6, upto(8200.0)).unwrap(), None);
}

/// Out with cargo and back without: flown leg by leg on what it says to put in, it is home with its tenth.
#[test]
fn what_it_says_to_put_in_brings_it_back_too() {
    let s = settings();
    let out = moon(&no_air);
    let home = Over {
        from_m: out.to_m,
        to_m: out.from_m,
        ..moon(&no_air)
    };
    let (light, mut heavy) = (lm(), lm());
    heavy.lander.mass_kg += 2000.0;
    let r = rules(&s);
    let ask = |there: &Hopper, back: &Hopper, most: f64| {
        let back = Back {
            over: &home,
            craft: back,
        };
        fill_both((r, r), &out, there, back, 7.0e4, upto(most)).unwrap()
    };
    let f = ask(&heavy, &light, 8200.0).unwrap();
    let a = lands(r, &out, &heavy.filled(f.put_in_kg), 70.0);
    let b = lands(r, &home, &light.filled(a.outcome.propellant_left_kg), 70.0);
    let kept = b.outcome.propellant_left_kg / f.put_in_kg;
    assert!((kept - 0.1).abs() < 0.01, "{kept} of {f:?}");
    // The trip back is lighter, so both cost less than twice the way out; and more than the way out alone.
    let one = fill(r, &out, &heavy, None, 7.0e4, upto(8200.0))
        .unwrap()
        .unwrap();
    assert!(
        f.burns_kg > 1.3 * one.burns_kg && f.burns_kg < 2.2 * one.burns_kg,
        "{f:?} {one:?}"
    );
    // Cargo both ways costs more than cargo one way, and it says so when the tanks will not do it.
    assert!(ask(&heavy, &heavy, 8200.0).unwrap().put_in_kg > f.put_in_kg);
    assert_eq!(ask(&heavy, &light, 0.95 * f.put_in_kg), None);
}

#[test]
fn it_goes_less_far_when_it_has_to_come_back() {
    let s = settings();
    let o = moon(&no_air);
    let (v, r) = (lm(), rules(&s));
    let far = |v: &Hopper, back: &Hopper| {
        let back = Back {
            over: &o,
            craft: back,
        };
        let one = reach(r, &o, v, 0.1).unwrap();
        reach_both(r, &o, v, back, &one, 0.1).unwrap().distance_km
    };
    let km = far(&v, &v);
    let one = reach(r, &o, &v, 0.1).unwrap().distance_km;
    assert!(km > 0.15 * one && km < 0.5 * one, "{km} of {one}");
    // Flown there and back it keeps about its tenth, and a little farther it does not.
    let kept = |km: f64| {
        let a = lands(r, &o, &v, km);
        let b = hop(
            r,
            &o,
            &v.filled(a.outcome.propellant_left_kg),
            None,
            km * 1000.0,
        )
        .unwrap();
        b.outcome.propellant_left_kg / fuel(&v)
    };
    assert!(kept(km) > 0.09, "{}", kept(km));
    assert!(kept(1.1 * km) < 0.09, "{}", kept(1.1 * km));
    let mut heavy = lm();
    heavy.lander.mass_kg += 2000.0;
    assert!(far(&heavy, &v) < km && far(&heavy, &heavy) < far(&heavy, &v));
    assert_eq!(far(&v.filled(0.0), &v), 0.0);
}

#[test]
fn hops_through_thin_air_and_thick() {
    let s = settings();
    let r = rules(&s);
    let thin = iso(610.0, 210.0, 0.044, 1.29, 3.71);
    let over = mars(240.0, &thin);
    for km in [5.0, 100.0] {
        lands(r, &over, &hopper(20.0), km);
    }
    let f = fill(r, &over, &hopper(20.0), None, 1.0e5, upto(2.0e4))
        .unwrap()
        .unwrap();
    lands(r, &over, &hopper(20.0).filled(f.put_in_kg), 100.0);
    let thick = iso(1.013e5, 260.0, 0.029, 1.4, 9.81);
    let mut v = hopper(20.0);
    v.lander.engine.as_mut().unwrap().thrust_n = 6.0e5;
    (v.lander.area_m2, v.lander.cd) = (8.0, 0.5);
    let air = lands(r, &earth(&thick), &v, 20.0).outcome;
    let bare = lands(r, &earth(&no_air), &v, 20.0).outcome;
    // The air takes speed on the way out and gives some back by slowing it on the way in.
    assert!(air.leave_m_s > 1.3 * bare.leave_m_s, "{air:?} {bare:?}");
    assert!(air.land_m_s < 0.95 * bare.land_m_s, "{air:?} {bare:?}");
}

#[test]
fn the_turning_ground_helps_one_way() {
    let s = settings();
    let used = |spin: f64| {
        lands(rules(&s), &mars(spin, &no_air), &hopper(20.0), 500.0)
            .outcome
            .propellant_used_kg
    };
    let (with, still, against) = (used(240.0), used(0.0), used(-240.0));
    assert!(
        with + 50.0 < still && still + 50.0 < against,
        "{with} {still} {against}"
    );
}

#[test]
fn a_start_in_flight_is_measured_from_the_turning_ground() {
    // Hardly off the ground and hardly moving over it, so it flies as one standing there does.
    let s = settings();
    let o = mars(240.0, &no_air);
    let v = hopper(20.0);
    let off = Start {
        altitude_m: 1.0,
        level_m_s: 0.0,
        vertical_m_s: 0.0,
        pitch_deg: 90.0,
        wait_s: 0.0,
        takes_s: None,
    };
    let standing = lands(rules(&s), &o, &v, 500.0);
    let flying = hop(rules(&s), &o, &v, Some(&off), 500_000.0).unwrap();
    let (a, b) = (
        standing.outcome.propellant_used_kg,
        flying.outcome.propellant_used_kg,
    );
    assert_eq!(flying.outcome.result, "landed");
    assert!((a - b).abs() < 0.02 * a, "{a} {b}");
}

#[test]
fn a_booster_flies_back_on_the_same_rules() {
    let s = settings();
    let air = iso(1.013e5, 260.0, 0.029, 1.4, 9.81);
    // Let go 65 km up, still rising and going away from its pad at 1.5 km/s, the pad 60 km behind.
    let back = Start {
        altitude_m: 65_000.0,
        level_m_s: -1500.0,
        vertical_m_s: 700.0,
        pitch_deg: 0.0,
        wait_s: 0.0,
        takes_s: None,
    };
    let b: Hopper = serde_json::from_value(serde_json::json!({
        "name": "booster", "mass_kg": 8.0e5, "area_m2": 64.0, "cd": 1.0, "nose_radius_m": 4.5,
        "heat_limit_w_cm2": 100.0, "g_limit": 6.0, "touchdown_m_s": 3.0,
        "engine": {"thrust_n": 2.0e7, "isp_s": 330.0, "propellant_kg": 5.2e5},
        "burn": [{"count": 13, "thrust_n": 2.3e6, "isp_s": 330.0, "vacuum_thrust_n": 2.5e6, "vacuum_isp_s": 350.0}]
    }))
    .unwrap();
    let h = hop(rules(&s), &earth(&air), &b, Some(&back), 60_000.0).unwrap();
    let q = &h.outcome;
    assert_eq!(q.result, "landed", "{q:?}");
    assert!(q.miss_m.abs() < 25.0, "{q:?}");
    // It must first undo its 1.5 km/s before it can start home.
    assert!(q.leave_m_s > 1500.0);
    assert!(
        h.telemetry[0].downrange_km.abs() < 1e-9
            && h.telemetry.iter().any(|t| t.downrange_km < -10.0)
    );
    assert!(h.telemetry.windows(2).all(|w| w[0].t < w[1].t));
}

#[test]
fn it_says_so_when_it_cannot() {
    let s = settings();
    let r = rules(&s);
    let o = moon(&no_air);
    let mut weak = lm();
    weak.lander.engine.as_mut().unwrap().thrust_n = 2.0e4;
    let q = hop(r, &o, &weak, None, 1.0e4).unwrap().outcome;
    assert_eq!(q.result, "stays-on-the-ground");
    assert!((q.thrust_to_weight - 2.0e4 / (15200.0 * 1.62)).abs() < 1e-9);
    let far = hop(r, &o, &lm(), None, 2.0e6).unwrap().outcome;
    assert_eq!(far.result, "short");
    assert!(far.propellant_left_kg == fuel(&lm()) && !far.why.is_empty());
    // Farther than the far side of the world is no distance at all.
    assert!(hop(r, &o, &lm(), None, 6.0e6).is_err());
    let mut dead = lm();
    dead.lander.engine = None;
    assert!(hop(r, &o, &dead, None, 1.0e4).is_err());
}

/// Starship's booster on Flight 16: the climb lets it go with 420 t still aboard, and it flies itself back to the tower.
/// Nothing is fitted. SpaceX's times are the ones it published before the launch; ours goes the way that burns least, a
/// little higher, so it is home later. It burns as long as the plan says and is held where the arms are.
#[test]
fn a_booster_comes_home_to_the_arms() {
    let s = settings();
    let text = include_str!("../../../tests/launch/starship-flight-16.json");
    let doc: serde_json::Value = serde_json::from_str(text).unwrap();
    let get = |k: &str| doc["published_s"][k].as_f64().unwrap();
    let mut rocket: Rocket = serde_json::from_value(doc["rocket"].clone()).unwrap();
    rocket.stages[0].keep_kg = 4.2e5;
    let air = iso(1.013e5, 255.0, 0.029, 1.4, 9.79);
    let mut o = earth(&air);
    let site = Site {
        name: "Earth".into(),
        radius_m: o.radius_m,
        gravity_m_s2: o.gravity_m_s2,
        ground_m: 0.0,
        spin_m_s: 418.0,
        air: &air,
    };
    let up = ascend(&s.ascent, &site, &rocket, Some(200_000.0)).unwrap();
    assert_eq!(up.outcome.result, "orbit");
    let (at, g) = (up.dropped[0].t, &up.dropped[0].let_go);
    // Home is behind it, so everything turns about.
    let start = Start {
        altitude_m: g.altitude_m,
        level_m_s: -g.level_m_s,
        vertical_m_s: g.vertical_m_s,
        pitch_deg: 180.0 - g.pitch_deg,
        wait_s: get("burn_back") - get("let_go"),
        takes_s: None,
    };
    o.spin_m_s = -site.spin_m_s;
    o.arms = Some(serde_json::from_value(doc["arms"].clone()).unwrap());
    let b: Hopper = serde_json::from_value(doc["booster"].clone()).unwrap();
    let b = b.filled(g.propellant_kg);
    let back_m = g.downrange_km * 1000.0;
    let h = hop(rules(&s), &o, &b, Some(&start), back_m).unwrap();
    let q = &h.outcome;
    assert_eq!(q.result, "caught", "{q:?} {:?}", h.events);
    assert!(q.miss_m.abs() < 5.0 && q.touchdown_m_s < 3.0, "{q:?}");
    let last = h.telemetry.last().unwrap();
    assert!((last.height_m - 34.4).abs() < 1.0, "{last:?}");
    // 13 engines, then 3; and none held lower than it can be.
    let lit = |phase: &str| {
        let on = h.telemetry.iter().filter(|t| t.phase == phase);
        on.map(|t| t.engines).max().unwrap()
    };
    assert_eq!((lit("turn"), lit("burn"), lit("brake")), (0, 13, 13));
    assert!(last.engines <= 3 && q.least_thrust >= 0.4, "{q:?}");
    let near = |what: &str, got: f64, want: f64, by: f64| {
        assert!(
            (got - want).abs() <= by,
            "{what}: {got} against {want}, {q:?}"
        );
    };
    near("let go", at, get("let_go"), 18.0);
    near(
        "burn back",
        q.burn_s,
        get("burn_back_ends") - get("burn_back"),
        12.0,
    );
    let stop = q.duration_s - q.brake_s;
    near(
        "landing burn",
        stop,
        get("caught") - get("landing_burn"),
        9.0,
    );
    near("home", at + q.duration_s, get("caught"), 80.0);
    // What it says must be kept back brings it home with a tenth of that left.
    let f = fill(rules(&s), &o, &b, Some(&start), back_m, upto(4.2e5))
        .unwrap()
        .unwrap();
    let less = hop(rules(&s), &o, &b.filled(f.put_in_kg), Some(&start), back_m).unwrap();
    assert_eq!(less.outcome.result, "caught", "{f:?} {:?}", less.outcome);
    let left = less.outcome.propellant_left_kg / f.put_in_kg;
    assert!((0.07..0.14).contains(&left), "{left} {f:?}");
}

/// The same booster on SpaceX's own timetable: let go at 140 s and held at 389 s. To burn as long as the plan's 138 s and
/// keep 420 t, its engines are run a little under their published push on the way up. No burn time is given to it.
#[test]
fn a_booster_can_be_home_on_the_published_times() {
    let s = settings();
    let text = include_str!("../../../tests/launch/starship-flight-16.json");
    let doc: serde_json::Value = serde_json::from_str(text).unwrap();
    let get = |k: &str| doc["published_s"][k].as_f64().unwrap();
    let air = iso(1.013e5, 255.0, 0.029, 1.4, 9.79);
    let mut o = earth(&air);
    let site = Site {
        name: "Earth".into(),
        radius_m: o.radius_m,
        gravity_m_s2: o.gravity_m_s2,
        ground_m: 0.0,
        spin_m_s: 418.0,
        air: &air,
    };
    let climb = |share: f64| {
        let mut rocket: Rocket = serde_json::from_value(doc["rocket"].clone()).unwrap();
        rocket.stages[0].keep_kg = 4.2e5;
        for e in &mut rocket.stages[0].engines {
            e.thrust_n = e.thrust_n.map(|x| x * share);
            e.vacuum_thrust_n = e.vacuum_thrust_n.map(|x| x * share);
        }
        let up = ascend(&s.ascent, &site, &rocket, Some(200_000.0)).unwrap();
        assert_eq!(up.outcome.result, "orbit");
        up.dropped[0].clone()
    };
    let full = climb(1.0);
    let share = full.t / get("let_go");
    let gone = climb(share);
    let g = &gone.let_go;
    assert!((gone.t - get("let_go")).abs() < 1.0, "{share} {gone:?}");
    let mut start = Start {
        altitude_m: g.altitude_m,
        level_m_s: -g.level_m_s,
        vertical_m_s: g.vertical_m_s,
        pitch_deg: 180.0 - g.pitch_deg,
        wait_s: get("burn_back") - get("let_go"),
        takes_s: Some(get("caught") - get("let_go")),
    };
    o.spin_m_s = -site.spin_m_s;
    o.arms = Some(serde_json::from_value(doc["arms"].clone()).unwrap());
    let b: Hopper = serde_json::from_value(doc["booster"].clone()).unwrap();
    let b = b.filled(g.propellant_kg);
    let back_m = g.downrange_km * 1000.0;
    let h = hop(rules(&s), &o, &b, Some(&start), back_m).unwrap();
    let q = &h.outcome;
    assert_eq!(q.result, "caught", "{q:?} {:?}", h.events);
    assert!((q.duration_s - 249.0).abs() < 0.3, "{q:?}");
    assert!(q.peak_g < 6.0 && q.propellant_left_kg > 4.2e4, "{q:?}");
    // The plan burns back for 37 s and lands on 25 s of burn: ours is longer and shorter.
    let stop = q.duration_s - q.brake_s;
    assert!(
        (q.burn_s - 37.0).abs() < 12.0 && (stop - 25.0).abs() < 11.0,
        "{stop} {q:?}"
    );
    // Quicker is lower, and costs more than the way that burns least.
    start.takes_s = None;
    let least = hop(rules(&s), &o, &b, Some(&start), back_m)
        .unwrap()
        .outcome;
    assert!(least.duration_s > q.duration_s + 30.0, "{least:?}");
    assert!(least.highest_m > q.highest_m && least.propellant_left_kg > q.propellant_left_kg);
    // Sooner than it can be there, it says so.
    start.takes_s = Some(120.0);
    let no = hop(rules(&s), &o, &b, Some(&start), back_m)
        .unwrap()
        .outcome;
    assert_eq!(no.result, "short", "{no:?}");
    assert!(no.why[0].ends_with("in 120 s"), "{no:?}");
}

#[test]
fn the_steps_near_the_ground_are_kept_at_both_ends() {
    let s = settings();
    let h = lands(rules(&s), &moon(&no_air), &lm(), 100.0);
    let (up, down): (Vec<Close>, Vec<Close>) = h
        .close
        .iter()
        .copied()
        .partition(|c| c.t < h.outcome.burn_s);
    assert!(up[0].height_m == 0.0 && up.iter().all(|c| c.thrust_n > 0.0 && c.height_m < 150.0));
    // From over 100 m to the ground at the flight's own steps; it may fall a moment with its engine shut.
    assert!(down[0].height_m > 100.0, "{:?}", down[0]);
    let steps: Vec<f64> = down.windows(2).map(|w| w[1].t - w[0].t).collect();
    let long = steps.iter().filter(|x| **x > s.hop.step_s + 1e-9).count();
    assert!(steps.len() > 100 && long <= 1, "{steps:?}");
    let last = down.last().unwrap();
    assert!(last.height_m.abs() < 0.2, "{last:?}");
    assert!(
        (last.vertical_m_s + h.outcome.touchdown_m_s).abs() < 0.3,
        "{last:?}"
    );
    // Its telemetry is as thin as before.
    let t = &h.telemetry;
    assert!(
        t[t.len() - 3].t + 1.9 < t[t.len() - 2].t,
        "{:?}",
        &t[t.len() - 3..]
    );
}

#[test]
fn arms_out_of_reach_are_said_to_be() {
    let s = settings();
    let engines = |n: u32| serde_json::json!({"count": n, "thrust_n": 2.0e5, "isp_s": 330.0});
    let mut v = hopper(20.0);
    let lot = |n: u32, to: Option<f64>| {
        let mut x = engines(n);
        if let Some(to) = to {
            x["to_m_s"] = to.into();
        }
        serde_json::from_value(x).unwrap()
    };
    // Lots that do not follow on are refused.
    for land in [
        vec![lot(3, None), lot(1, None)],
        vec![lot(3, Some(40.0))],
        vec![lot(3, Some(20.0)), lot(2, Some(30.0)), lot(1, None)],
    ] {
        v.land = land;
        assert!(hop(rules(&s), &mars(0.0, &no_air), &v, None, 5.0e4).is_err());
    }
    // From a stand to arms 30 m up, on fewer engines each time.
    v.land = vec![lot(3, Some(40.0)), lot(1, None)];
    let mut o = mars(0.0, &no_air);
    o.arms = Some(Arms {
        rail_m: 50.0,
        fitting_m: 20.0,
        within_m: 3.0,
    });
    let h = hop(rules(&s), &o, &v, None, 5.0e4).unwrap();
    assert_eq!(h.outcome.result, "caught", "{:?}", h.outcome);
    assert!((h.telemetry.last().unwrap().height_m - o.to_m - 30.0).abs() < 1.0);
    assert!(
        h.events.iter().any(|e| e.kind == "fewer") && h.events.last().unwrap().kind == "caught"
    );
    // Too far for its tanks: it says it cannot, and not that it was caught.
    let h = hop(rules(&s), &o, &v, None, 5.0e6).unwrap();
    assert_eq!(h.outcome.result, "short");
}

/// A starship on its own drive holds hours of burning: the answers are the same, found without flying them.
#[test]
fn a_strong_ship_goes_anywhere_and_gets_back() {
    let s = settings();
    let o = moon(&no_air);
    let ship = |fuel_kg: f64| -> Hopper {
        serde_json::from_value(serde_json::json!({
            "mass_kg": 260e3 + fuel_kg, "area_m2": 300.0, "cd": 1.0, "nose_radius_m": 5.0, "touchdown_m_s": 1.0,
            "engine": {"thrust_n": 3.0e6, "isp_s": 90000.0, "propellant_kg": fuel_kg}
        }))
        .unwrap()
    };
    let v = ship(40e3);
    let r = rules(&s);
    let back = Back {
        over: &o,
        craft: &v,
    };
    let one = reach(r, &o, &v, 0.1).unwrap();
    let both = reach_both(r, &o, &v, back, &one, 0.1).unwrap();
    assert!(one.anywhere && both.anywhere, "{one:?} {both:?}");
    // The cost by hand: two kicks of the least speed there is, each way, and no more than a fifth over.
    let f = fill_both((r, r), &o, &v, back, 4.0e5, upto(40e3))
        .unwrap()
        .unwrap();
    let kick = least(&o, 4.0e5 / o.radius_m);
    let by_hand = 260e3 * 4.0 * kick / (90_000.0 * 9.80665);
    let over = f.burns_kg / by_hand;
    assert!((1.0..1.2).contains(&over), "{over}: {f:?}");
}
