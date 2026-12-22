//! BX2 part 2: a lone star's core collapse is a jump (instant loss and a kick).
use crate::epoch::{Ageing, SystemSpec};
use crate::scenario;

/// The Sun's system round a heavier star, with only the planets given.
pub(crate) fn round(star_mass: f64, keep: &[&str]) -> SystemSpec {
    let mut sp = scenario::solar_system();
    sp.star_mass = star_mass;
    sp.age_myr = 1.0;
    sp.planets.retain(|p| keep.contains(&p.name.as_str()));
    for p in &mut sp.planets {
        p.e = 0.0;
        p.i_deg = 0.0;
        p.a_au *= 20.0;
    }
    sp.debris = None;
    sp
}

const GM_AU_KMS2: f64 = 887.13; // G times one solar mass over one au, (km/s)^2 (29.78 km/s squared)

#[test]
fn a_lone_collapse_without_a_kick_sets_its_planets_loose_as_blaauw_said() {
    let mut st = scenario::settings();
    st.pairs.kick_sigma_kms = 0.0;
    let sp = round(12.0, &["Jupiter", "Neptune"]);
    let a = Ageing::new(&st, &sp).unwrap();
    let r = a.run(a.star.line.t_end + 1.0).unwrap();
    let sn = r
        .events
        .iter()
        .find(|e| e.kind == "supernova")
        .expect("a supernova");
    let (before, rem) = (sn.numbers["mass_before"], sn.numbers["remnant_mass"]);
    assert!(before - rem > 0.5 * before, "{before} to {rem}");
    assert!((sn.age_myr - a.star.line.t_end).abs() < 1e-9);
    assert_eq!(sn.numbers["kick_kms"], 0.0);
    // More than half the mass gone at once from a circular orbit: unbound, leaving at
    // v_inf^2 = G (M_before - 2 M_rem) / a (absolute, from the orbit before the jump).
    let loose: Vec<_> = r.events.iter().filter(|e| e.kind == "unbound").collect();
    assert_eq!(loose.len(), 2);
    for e in &loose {
        let a0 = e.numbers["orbit_au"];
        let want = (GM_AU_KMS2 * (before - 2.0 * rem) / a0).sqrt();
        assert!(
            (e.numbers["speed_away_kms"] - want).abs() < 1e-3 * want,
            "{} vs {want}",
            e.numbers["speed_away_kms"]
        );
    }
    let last = r.snapshots.last().unwrap();
    assert!(last.planets.iter().all(|p| p.unbound && !p.engulfed));
    // The orbits were not widened by the a·M rule at the collapse (that would put
    // Jupiter at 104 au times 12 / 1.4, still bound).
    for p in &last.planets {
        assert!(p.a_au < 700.0, "{} {}", p.name, p.a_au);
    }
    // The generic phase line is not told twice.
    assert!(!r.events.iter().any(|e| e.kind == "phase"));
}

#[test]
fn a_kicked_black_hole_draws_its_kick_from_the_seed() {
    let st = scenario::settings();
    let mut sp = round(40.0, &["Jupiter"]);
    let a = Ageing::new(&st, &sp).unwrap();
    let r1 = a.run(a.star.line.t_end + 1.0).unwrap();
    let r2 = a.run(a.star.line.t_end + 1.0).unwrap();
    assert_eq!(r1, r2, "the same seed gives the same death");
    let k1 = r1
        .events
        .iter()
        .find(|e| e.kind == "supernova")
        .unwrap()
        .numbers["kick_kms"];
    // A black hole's spread is 265 km/s times 1.4 over its mass.
    let rem = r1
        .events
        .iter()
        .find(|e| e.kind == "supernova")
        .unwrap()
        .numbers["remnant_mass"];
    assert!(k1 > 0.0 && k1 < 6.0 * 265.0 * 1.4 / rem, "{k1}");
    sp.seed = Some("another".into());
    let b = Ageing::new(&st, &sp).unwrap();
    let k2 = b
        .run(b.star.line.t_end + 1.0)
        .unwrap()
        .events
        .iter()
        .find(|e| e.kind == "supernova")
        .unwrap()
        .numbers["kick_kms"];
    assert_ne!(k1, k2);
}

#[test]
fn a_white_dwarf_still_widens_its_orbits_slowly() {
    // A planetary nebula takes thousands of orbits: a·M stays constant, nothing is kicked.
    let st = scenario::settings();
    let sp = round(1.0, &["Neptune"]);
    let a = Ageing::new(&st, &sp).unwrap();
    let r = a.run(a.star.line.t_end + 10.0).unwrap();
    assert!(!r
        .events
        .iter()
        .any(|e| e.kind == "supernova" || e.kind == "unbound"));
    let n = r.snapshots.last().unwrap().planets[0].clone();
    let rem = a.star.line.remnant_mass;
    assert!(
        (n.a_au * rem - sp.planets[0].a_au * 1.0).abs() < 1e-6 * n.a_au,
        "{} {}",
        n.a_au,
        rem
    );
}
