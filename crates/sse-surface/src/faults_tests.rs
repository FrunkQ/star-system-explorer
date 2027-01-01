//! TX2a: a freezing ocean cracks an icy crust into cliffs, from the sums.

use crate::faults::{made, shell_history, Made, ShellStep};
use crate::scenario::{fixtures, settings};
use crate::*;
use sse_core::math as m;

fn fixture(name: &str) -> Body {
    let all = fixtures().into_iter();
    all.map(|f| f.body).find(|b| b.label == name).unwrap()
}

/// An icy world of this mass (kg), radius (km), share of water and warmth.
fn icy(mass_kg: f64, radius_km: f64, water: f64, t_k: f64) -> Body {
    let mut b = fixture("Miranda");
    b.mass_earth = mass_kg / M_EARTH_KG;
    b.radius_earth = radius_km * 1000.0 / R_EARTH_M;
    b.water_fraction = water;
    b.climate = Climate::Fixed {
        t_surface_k: t_k,
        then: None,
    };
    b
}

/// Miranda with the heat its own ground says it once had: 0.07 W/m², the
/// middle of 35 to 140 mW/m² (Beddingfield et al. 2022, doi:10.3847/PSJ/ac7be5),
/// until a hundred million years ago.
fn miranda() -> Body {
    let mut b = fixture("Miranda");
    b.tidal_history = vec![TidalSpan {
        from_gyr: b.age_gyr - 0.2,
        to_gyr: b.age_gyr - 0.1,
        w_m2: 0.07,
        source: String::new(),
    }];
    b
}

fn cracked(b: &Body) -> (Vec<ShellStep>, Vec<Made>) {
    let s = settings();
    let e = envelope(&s, b);
    let h = shell_history(b, &e, &heat_dates(&s, b, &e, b.age_gyr * GYR_S));
    let c = made(
        &s,
        b,
        &e,
        b.age_gyr * GYR_S,
        |n| (n as f64 * 0.618) % 1.0,
        4000,
    );
    (h, c)
}

fn tallest_m(c: &[Made]) -> f64 {
    c.iter().map(|x| x.size.drop_m).fold(0.0, f64::max)
}

/// No water, no cold, an ocean that never froze far or one long frozen: no
/// cliffs. Miranda as she is today, with no past heat, makes none either.
#[test]
fn worlds_with_nothing_to_crack_them_have_no_cliffs() {
    for n in ["Earth", "Mars", "Moon", "Callisto", "Miranda", "Titan"] {
        assert_eq!(cracked(&fixture(n)).1.len(), 0, "{n}");
    }
}

/// Miranda's cliffs come from her past heat, size and cold. Verona Rupes is
/// about 10 km tall in places (Beddingfield and Cartwright 2022,
/// doi:10.3847/PSJ/ac9a4e); popular figures run from 5 to 20 km.
#[test]
fn mirandas_past_heat_makes_her_giant_cliffs() {
    let b = miranda();
    let (h, c) = cracked(&b);
    let tall = tallest_m(&c);
    assert!((5e3..20e3).contains(&tall), "tallest {tall} m");
    assert!((5..200).contains(&c.len()), "{} cliffs", c.len());
    // They broke as the ocean froze again, once the heat began to fail.
    assert!(
        c.iter().all(|x| x.age_s > (b.age_gyr - 0.2) * GYR_S),
        "{c:?}"
    );
    // The shell was thin while the heat lasted, and thick again now.
    let thin = h.iter().map(|x| x.shell_m).fold(f64::MAX, f64::min);
    assert!(h.last().unwrap().shell_m > 2.0 * thin);
    // Faces between the 40 and 60 degrees measured on her (Pappalardo 1997).
    for x in &c {
        let slope = m::atan2(x.size.drop_m, x.size.face_m).to_degrees();
        assert!((40.0..60.0).contains(&slope), "{slope}");
    }
}

/// Nothing reads who a world is: the same state under another name makes the
/// same cliffs.
#[test]
fn another_world_in_the_same_state_has_the_same_cliffs() {
    let a = miranda();
    let mut b = a.clone();
    b.label = "Nobody".into();
    assert_eq!(cracked(&a).1, cracked(&b).1);
}

/// Charon's crust was stretched about 1 per cent in area and her cliffs reach
/// about 5 km (Beyer et al. 2017, doi:10.1016/j.icarus.2016.12.018). Nothing
/// here is set to her.
#[test]
fn charon_stretches_and_cracks_about_as_much_as_she_did() {
    let (h, c) = cracked(&icy(1.586e21, 606.0, 0.4, 45.0));
    let area = 2.0 * h.iter().map(|x| x.pulled).sum::<f64>();
    assert!((0.003..0.03).contains(&area), "stretched {area}");
    let tall = tallest_m(&c);
    assert!((2.5e3..10e3).contains(&tall), "tallest {tall} m");
}

/// The height limit comes out of the sums: a tenth of the pull makes a taller
/// cliff in the same crust, a stronger crust a taller one too, and no cliff
/// is taller than the crust that is stiff enough to hold it.
#[test]
fn low_gravity_and_strong_ice_stand_taller() {
    let ice = core::Ice::in_force();
    let drop = |deep: f64, g: f64| {
        let ins = [deep, g, ice.ocean_density, ice.rigidity, ice.poisson];
        crate::laws::ask_all::<3>(&crate::laws::held("sse.fault.tallest_drop"), &ins)[0]
    };
    let (small, large) = (drop(10e3, 0.1), drop(10e3, 1.0));
    assert!(small > 3.0 * large, "{small} m at 0.1, {large} m at 1 m/s2");
    assert!(drop(2e3, 0.001) <= 2e3);
}

/// A GM's own number in a block reaches the cliffs.
#[test]
fn an_edit_to_the_ices_grip_reaches_the_cliffs() {
    const EDIT: &str = r#"{
  "format": "sse.pack/2", "id": "test.fault-edit", "version": "0.1.0", "kind": ["physics"],
  "kernel_range": "^0.1", "licence": "Apache-2.0",
  "provides": { "blocks": [
    { "id": "sse.fault.tallest_drop", "settings": { "cohesion": 500000.0 },
      "replaces": { "pack": "sse.base-physics", "range": "^0.1" } }
  ] }
}"#;
    let tall = |edit| {
        let p = crate::rb2_tests::physics(edit);
        let real = sse_core::constants::Constants::REAL;
        sse_physics::with(&p, real, || tallest_m(&cracked(&miranda()).1))
    };
    let (whole, weak) = (tall(None), tall(Some(EDIT)));
    assert!(weak > 0.0 && weak < 0.7 * whole, "{weak} m after {whole} m");
}

/// A past tide's heat is in the span of history it warmed, to the end.
#[test]
fn a_past_tides_heat_is_read_at_its_own_dates() {
    let (s, b) = (settings(), miranda());
    let env = envelope(&s, &b);
    let (from, to) = (b.age_gyr - 0.2, b.age_gyr - 0.1);
    let warm = |x: &&RegimeSpan| x.from_gyr >= from && x.to_gyr <= to;
    let spans: Vec<_> = env.timeline.iter().filter(warm).collect();
    assert!(!spans.is_empty(), "{:?}", env.timeline);
    for x in spans {
        assert!(x.heat_flow_w_m2.iter().all(|q| *q > 0.07), "{x:?}");
    }
    let last = env.timeline.last().unwrap();
    assert!(last.heat_flow_w_m2[1] < 0.01, "{last:?}");
}

/// The cliffs are in the ground itself: crossing the tallest one, the land
/// drops by most of its height within the width of its face.
#[test]
fn the_ground_drops_at_a_cliff() {
    let (s, b) = (settings(), miranda());
    let seed = sse_core::draw::Seed::from_text("x");
    let sv = survey::orbit_world(&s, &b, &seed, b.age_gyr, &Default::default()).unwrap();
    let rs = sv.atlas.regime_surface().unwrap();
    let cliffs = rs.landforms.iter().filter(|l| l.bend_km.is_some());
    let l = cliffs
        .max_by(|a, b| a.height_m.total_cmp(&b.height_m))
        .expect("Miranda has cliffs");
    assert_eq!(l.kind, "scarp");
    assert!(l.height_m > 5e3, "{}", l.height_m);
    let (dir, along) = (l.dir, l.axis.unwrap());
    let side = sse_core::sphere::cross(along, dir);
    let r_km = sv.envelope.reference_radius_m / 1000.0;
    let off = 0.75 * l.width_km / r_km;
    let at = |k: f64| {
        let d = std::array::from_fn(|i| dir[i] + k * off * side[i]);
        sv.atlas.height_at(sse_core::sphere::unit(d), 9)
    };
    let fall = (at(1.0) - at(-1.0)).abs();
    assert!(fall > 0.6 * l.height_m, "{fall} m of {} m", l.height_m);
    assert!(fall < 1.4 * l.height_m, "{fall} m of {} m", l.height_m);
}
