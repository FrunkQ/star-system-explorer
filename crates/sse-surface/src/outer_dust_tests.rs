use super::*;

fn moon(label: &str, a_m: f64, r_m: f64, kg: f64) -> crate::Body {
    serde_json::from_value(serde_json::json!({
        "address": "u:test/sys:1/body:5/body:1", "label": label,
        "mass_earth": kg / crate::M_EARTH_KG, "radius_earth": r_m / crate::R_EARTH_M,
        "core_mass_fraction": 0.0, "age_gyr": 4.5, "climate": {"from": "fixed", "t_surface_k": 90.0},
        "orbit": {"a_au": a_m / crate::AU_M, "e": 0.0, "host_msun": 2.86e-4},
    }))
    .expect("a body")
}

fn at(body: &crate::Body, tilt_deg: f64) -> DustMoon<'_> {
    DustMoon {
        body,
        tilt_rad: tilt_deg.to_radians(),
    }
}

const HOST_KG: f64 = 5.6832e26;

/// A backward outer moon and its swarm feed the next large moon's front; a
/// forward one dusts it all round; with nothing outside, only space does.
#[test]
fn backward_outer_moons_dust_the_front_of_the_next_moon_in() {
    let (me, far) = (
        moon("inner", 3.56e9, 7.345e5, 1.81e21),
        moon("far", 1.2929e10, 1.064e5, 8.31e18),
    );
    let forward = at(&far, 0.0);
    let (me, far) = (at(&me, 14.7), at(&far, 151.6));
    let swarm = Some(Swarm {
        count: 150.0,
        width_m: 2800.0,
    });
    let alone = outer_dust(&me, &[], HOST_KG, swarm).expect("dust");
    assert_eq!((alone.front_kg_m2_s, alone.even_kg_m2_s), (0.0, 0.0));
    let d = outer_dust(&me, std::slice::from_ref(&far), HOST_KG, swarm).expect("dust");
    assert!(d.front_kg_m2_s > 10.0 * d.even_kg_m2_s, "{d:?}");
    // About 20 cm over the Solar System's age on the front (Verbiscer et al. 2009), within a few times.
    let m = 4.0 * d.front_kg_m2_s * 4.5e9 * 3.156e7 / 1000.0;
    assert!((0.05..1.0).contains(&m), "{m} m");
    let one = outer_dust(&me, std::slice::from_ref(&far), HOST_KG, None).expect("dust");
    assert!(one.front_kg_m2_s < 0.5 * d.front_kg_m2_s);
    let f = outer_dust(&me, &[forward], HOST_KG, swarm).expect("dust");
    assert!(f.front_kg_m2_s < f.even_kg_m2_s);
    // A moon inside the one that swept it gets what is left.
    let inner = moon("inside", 5.27e8, 7.63e5, 2.31e21);
    let inner = at(&inner, 0.0);
    let g = outer_dust(&inner, &[far, me], HOST_KG, swarm).expect("dust");
    assert!(g.front_kg_m2_s < 0.05 * d.front_kg_m2_s, "{g:?}");
}
