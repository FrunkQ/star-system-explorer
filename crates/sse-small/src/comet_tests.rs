//! SB4 part 1: comet activity from the energy balance.

use super::*;
use crate::comet::shares_of;
use crate::comet_light::{ages_s, light, round_once, State};
use sse_core::{math as m, Address, Seed};
use sse_formation::leftovers::{Cloud, Spread, Tilt, ZETA_1_2};

fn sun() -> Host {
    Host {
        luminosity_lsun: 1.0,
        mass_msun: 1.0,
        age_myr: 4_570.0,
    }
}

fn icy_cloud() -> Cloud {
    Cloud {
        address: Address::universe("c").unwrap().child("cloud", 0).unwrap(),
        kind: "scattered-disc".into(),
        around: None,
        source: "belt-0".into(),
        a_min_au: 30.0,
        a_max_au: 60.0,
        a_log: false,
        e: Spread::Rayleigh { sigma: 0.3 },
        i: Tilt::Rayleigh { sigma_deg: 10.0 },
        // Rock, carbon and a water-rich ice with some CO2 and CO.
        solid: [300, 3_000, 2_000, 4_000, 600, 400],
        water_from: vec![],
        largest_km: 500.0,
        over_1km: 1e9,
        n_top: 1.0,
        norm: ZETA_1_2,
    }
}

/// A 4 km nucleus of albedo 0.06 (67P-like) made from the icy cloud.
fn nucleus() -> (Member, Vec<f64>, Settings) {
    let s = Settings::default();
    let c = icy_cloud();
    let a = Address::universe("c").unwrap().child("small", 1).unwrap();
    let mass = mass_for_diameter(&c, 4.0, &s);
    let f = made_field(&c, a, "made-comet", 3.5, mass);
    let mut m = resolve(&Seed::from_text("comet"), &f, 1, &sun(), None, None, &s);
    m.albedo = 0.06;
    let shares = ice_shares(&c, &s.comet);
    (m, shares, s)
}

#[test]
fn ices_wake_in_order_of_their_vapour_curves() {
    let (m, shares, s) = nucleus();
    let a = activity(&m, &shares, 1.0, &sun(), &s);
    let onset = |id: &str| a.volatiles.iter().find(|v| v.id == id).unwrap().onset_au;
    let (w, c2, c) = (onset("h2o"), onset("co2"), onset("co"));
    // Observed: water drives activity inside about 3 AU, CO2 out to about 10 to 13, CO beyond.
    assert!((1.5..5.0).contains(&w), "water {w} AU");
    assert!((5.0..20.0).contains(&c2), "CO2 {c2} AU");
    assert!(c > 15.0 && c > c2 && c < 2000.0, "CO {c} AU");
}

#[test]
fn water_flux_and_a_67p_like_production_are_the_right_size() {
    let (m, shares, s) = nucleus();
    let a = activity(&m, &shares, 1.0, &sun(), &s);
    let w = a.volatiles.iter().find(|v| v.id == "h2o").unwrap();
    // Molecules per square metre per second from free sublimation at 1 AU,
    // averaged over a fast-turning nucleus: 1e16 to 1e18 per cm^2.
    let per_m2 = w.flux_kg_m2_s / s.comet.volatiles[0].molar_kg_mol * s.comet.n_a;
    assert!((1e20..1e22).contains(&per_m2), "{per_m2:e} per m^2 s");
    // 67P near perihelion (1.24 AU): Rosetta saw of order 1e28 water molecules a second.
    let p = activity(&m, &shares, 1.24, &sun(), &s);
    let q = p
        .volatiles
        .iter()
        .find(|v| v.id == "h2o")
        .unwrap()
        .production_per_s;
    assert!((1e27..1e29).contains(&q), "{q:e} per s");
    assert!(p.active);
    assert_eq!(p.dominant.as_deref(), Some("h2o"));
}

#[test]
fn coma_and_tails_grow_near_the_star_and_vanish_far_out() {
    let (m, shares, s) = nucleus();
    let near = activity(&m, &shares, 1.0, &sun(), &s);
    assert!(
        (1e4..1e6).contains(&near.coma_km),
        "coma {} km",
        near.coma_km
    );
    assert!(near.dust_kg_s > 0.0);
    // Far past CO's onset nothing stirs.
    let far = activity(&m, &shares, 500.0, &sun(), &s);
    assert!(!far.active && far.coma_km == 0.0 && far.dominant.is_none());
}

#[test]
fn a_rocky_body_has_no_activity() {
    let s = Settings::default();
    let mut m = nucleus().0;
    m.makeup = Makeup::from_array([0.2, 0.8, 0.0, 0.0]);
    let a = activity(&m, &[1.0, 0.0, 0.0], 1.0, &sun(), &s);
    assert!(a.volatiles.is_empty() && !a.active);
}

#[test]
fn a_warm_member_with_ice_in_its_bulk_has_no_activity() {
    // A belt member a tenth of an AU from a Sun has lost its surface ice
    // over the system's age, however much its bulk makeup holds.
    let (mut m, shares, s) = nucleus();
    m.kind = "asteroid-belt".into();
    m.makeup = Makeup::from_array([0.1, 0.8, 0.05, 0.05]);
    m.temperature_k = 880.0;
    let a = activity(&m, &shares, 0.1, &sun(), &s);
    assert!(!a.active && a.volatiles.is_empty(), "{a:?}");
    assert_eq!(a.gas_kg_s, 0.0);
    // The same member out where its surface stays cold keeps its ice.
    m.temperature_k = 40.0;
    assert!(activity(&m, &shares, 1.0, &sun(), &s).active);
    // A GM-made nucleus is a fresh arrival and wakes even on a warm orbit.
    let (mut made, _, _) = nucleus();
    made.temperature_k = 300.0;
    assert!(activity(&made, &shares, 1.0, &sun(), &s).active);
}

/// Halley's nucleus by its numbers alone: no name reaches the chain. Size
/// and albedo from Giotto and Vega, mass from its jets' push, a third of it
/// giving off gas (Lis et al. 2019: 0.33), its ice a quarter of it (dust to gas 3, Fulle 2000 gives 3 to 5).
fn halley() -> Nucleus {
    Nucleus {
        thing: "u:c/sys:1/body:h".into(),
        facts: [
            ("body.radius", 5_500.0),
            ("body.mass", 2.2e14),
            ("body.albedo_geometric", 0.04),
            ("body.active_fraction", 0.33),
            ("makeup.ice", 0.25),
        ]
        .into(),
        shares: shares_of(&[18.0, 1.5, 3.1]),
    }
}

/// Its orbit, perihelion along x and north along z: where it is `t` seconds
/// after perihelion.
fn halley_at(t: f64) -> State {
    let (a, e, gm) = (17.737 * 1.495978707e11, 0.96658, 1.32712440018e20_f64);
    let n = m::sqrt(gm / (a * a * a));
    let mut ea: f64 = if t < 0.0 { -1.0 } else { 1.0 };
    for _ in 0..50 {
        ea -= (ea - e * m::sin(ea) - n * t) / (1.0 - e * m::cos(ea));
    }
    let b = a * m::sqrt(1.0 - e * e);
    let d = n / (1.0 - e * m::cos(ea));
    State {
        r: [a * (m::cos(ea) - e), b * m::sin(ea), 0.0],
        v: [-a * m::sin(ea) * d, b * m::cos(ea) * d, 0.0],
    }
}

#[test]
fn halleys_numbers_come_out_of_the_chain() {
    let (s, sun, n) = (Settings::default(), sun(), halley());
    let w = Waking::new(&n, &sun, &s.comet);
    // Giotto, 14 March 1986, 0.89 AU: 5 to 7e29 water molecules a second
    // (Krankowsky et al. 1986), gas at 0.8 to 0.9 km/s, dust three to five
    // times the gas by weight.
    let a = w.at(0.89);
    println!("{a:#?}");
    let water = a.volatiles[0].production_per_s;
    assert!((3e29..1.0e30).contains(&water), "{water:e}");
    assert!((750.0..950.0).contains(&a.gas_speed_m_s));
    assert!((2e4..2e5).contains(&a.dust_kg_s));
    // Giotto's dust counters met 3,100 kg/s in grains up to 1e-8 kg, 144
    // microns at this density (McDonnell et al. 1986): the chain's share of them.
    let fine = a.dust_kg_s * m::sqrt(1.44e-4 / a.largest_grain_m);
    assert!((1.0e3..1.0e4).contains(&fine), "{fine}");
    // The wind held off some hundred thousands of kilometres away: Giotto met the wave at 1.1 million on the flank.
    assert!((2e5..1.5e6).contains(&a.standoff_km), "{}", a.standoff_km);
    // It wakes inside Jupiter's orbit and sleeps at the far end.
    assert!(w.at(2.0).active);
    let round = round_once(&w, 17.737, 0.96658).unwrap();
    println!("{round:?}");
    // Some metres a time round (1 to 10), a few hundred thousand million kilograms at most.
    assert!((0.5..12.0).contains(&round.layer_m), "{round:?}");
}

#[test]
fn a_dust_tail_lies_away_from_the_star_and_lags_behind() {
    let (s, sun, n) = (Settings::default(), sun(), halley());
    let w = Waking::new(&n, &sun, &s.comet);
    let now = 30.0 * 86_400.0;
    let past: Vec<State> = ages_s(&w).iter().map(|t| halley_at(now - t)).collect();
    let l = light(&w, &past);
    let c = past[0];
    let r = m::sqrt(c.r[0] * c.r[0] + c.r[1] * c.r[1]);
    let (out, on) = ([c.r[0] / r, c.r[1] / r], {
        let v = m::sqrt(c.v[0] * c.v[0] + c.v[1] * c.v[1]);
        [c.v[0] / v, c.v[1] / v]
    });
    let dot = |p: &[f64; 3], d: [f64; 2]| p[0] * d[0] + p[1] * d[1];
    println!("{} puffs", l.puffs.len());
    assert!(l.puffs.len() < 300);
    // The finest grains it let go on the way in flew straight out from the Sun as it stood then, and it has gone half
    // round since: the tail is what has gone less than half an astronomical unit.
    let gone = |p: &[f64; 3]| m::sqrt(p[0] * p[0] + p[1] * p[1]);
    let far: Vec<_> = l
        .puffs
        .iter()
        .filter(|p| p.of == "dust" && (1e10..7.5e10).contains(&gone(&p.at_m)))
        .collect();
    assert!(!far.is_empty());
    for p in &far {
        assert!(dot(&p.at_m, out) > 0.0, "{p:?}");
    }
    // The tail of ions lies within a few degrees of straight away, the oldest dust well behind it.
    let ion = l
        .puffs
        .iter()
        .filter(|p| p.of == "co+")
        .next_back()
        .unwrap();
    let slant = |p: &[f64; 3]| {
        let d = m::sqrt(p[0] * p[0] + p[1] * p[1]);
        m::acos(dot(p, out) / d).to_degrees()
    };
    let old = far
        .iter()
        .max_by(|a, b| slant(&a.at_m).total_cmp(&slant(&b.at_m)))
        .unwrap();
    println!("ion {} dust {}", slant(&ion.at_m), slant(&old.at_m));
    assert!((1.0..10.0).contains(&slant(&ion.at_m)));
    assert!(slant(&old.at_m) > slant(&ion.at_m));
    let _ = on;
    // What a telescope would see of the coma's dust within 10,000 km: light
    // over a disc's, times its radius (Af-rho). Halley's was about 2 to 5e4 cm
    // in those weeks (within a few times is what this asks).
    let rho = 1e7;
    let inside: f64 = l
        .puffs
        .iter()
        .filter(|p| p.of == "dust")
        .map(|p| {
            let sigma2 = (p.spread_m2[0] + p.spread_m2[1] + p.spread_m2[2]) / 3.0;
            let d2 = p.at_m.iter().map(|x| x * x).sum::<f64>();
            if d2 > rho * rho {
                0.0
            } else {
                p.light * (1.0 - m::exp(-rho * rho / (2.0 * sigma2)))
            }
        })
        .sum();
    // A is four times the geometric albedo: Af-rho = 4 (light x pi)/(pi rho^2) rho.
    let afrho_cm = 4.0 * inside / rho * 100.0;
    let green: f64 = l
        .puffs
        .iter()
        .filter(|p| p.of == "c2")
        .map(|p| p.light)
        .sum();
    let dust: f64 = l
        .puffs
        .iter()
        .filter(|p| p.of == "dust")
        .map(|p| p.light)
        .sum();
    println!(
        "afrho {afrho_cm:e} cm, green {green:e} W, dust {dust:e} cd/lx, gas {:?}",
        l.activity.gas_kg_s
    );
    assert!((3e3..1e5).contains(&afrho_cm), "{afrho_cm:e}");
}

#[test]
fn a_heavy_icy_world_keeps_its_gas() {
    // Europa moved to the Earth's place: its ice boils, but the gas cannot leave.
    let (s, sun) = (Settings::default(), sun());
    let n = Nucleus {
        facts: [
            ("body.radius", 1.56e6),
            ("body.mass", 4.8e22),
            ("body.albedo_geometric", 0.6),
            ("body.active_fraction", 1.0),
            ("makeup.ice", 0.25),
        ]
        .into(),
        ..halley()
    };
    let a = Waking::new(&n, &sun, &s.comet).at(1.0);
    assert!(!a.active && a.waiting.is_some(), "{a:?}");
}
