use super::*;

fn io(erupted: f64) -> VentInputs {
    VentInputs {
        radius_m: 1.8216e6,
        gravity_m_s2: 1.796,
        erupted_w_m2: erupted,
        mantle_k: 1984.0,
        sulphurous: true,
        t_surface_k: 110.0,
        pressure_pa: 1.0e-4,
        air_molar_kg: 0.064,
    }
}

fn at() -> Address {
    "u:test/sys:0/body:5".parse().unwrap()
}

fn seed() -> Seed {
    Seed::from_text("vents")
}

#[test]
fn an_io_like_world_has_hundreds_of_vents_that_carry_its_erupted_heat() {
    let s = crate::settings().vents.clone();
    let v = vents(&s, &at(), &seed(), &io(1.77), &[]);
    let n = v.vents.len();
    assert!((50..=512).contains(&n), "{n} vents");
    // Absolute: the vents carry Io's erupted heat (7.4e13 W) to within 1%.
    assert!((7.0e13..7.8e13).contains(&v.budget_w), "{}", v.budget_w);
    assert!(
        (v.drawn_w - v.budget_w).abs() <= 0.01 * v.budget_w,
        "{} of {}",
        v.drawn_w,
        v.budget_w
    );
    let pele: Vec<&Vent> = v.vents.iter().filter(|x| x.kind == "pele").collect();
    let prom: Vec<&Vent> = v.vents.iter().filter(|x| x.kind == "prometheus").collect();
    assert!(
        !pele.is_empty() && !prom.is_empty(),
        "{} pele, {} prometheus",
        pele.len(),
        prom.len()
    );
    // Pele's plume stood 300 km high for Voyager and up to 500 km for Hubble, with a ring about 600 km out;
    // Prometheus types stand 50 to 150 km with a ring about 150 km out (McEwen and Soderblom 1983, McEwen et al. 1998).
    for p in &pele {
        assert!(
            (250e3..500e3).contains(&p.plume_height_m),
            "{}",
            p.plume_height_m
        );
        assert!(
            (500e3..1000e3).contains(&p.ring_radius_m),
            "{}",
            p.ring_radius_m
        );
    }
    for p in &prom {
        assert!(
            (50e3..150e3).contains(&p.plume_height_m),
            "{}",
            p.plume_height_m
        );
        assert!(
            (100e3..300e3).contains(&p.ring_radius_m),
            "{}",
            p.ring_radius_m
        );
    }
    // The plumes are a few of the vents, not all of them.
    assert!(
        pele.len() + prom.len() < n / 3,
        "{} plumes of {n}",
        pele.len() + prom.len()
    );
    // A vent's floor: Loki's 1e13 W patera is about 200 km across.
    let big = v.vents.iter().map(|x| x.power_w).fold(0.0, f64::max);
    assert!(big <= s.power_w[1] * (1.0 + 1e-9));
    let loki = vent_at(&s, &io(1.77), 7, [0, 0, 0], 1e13);
    let r = m::sqrt(1e13 / (m::PI * s.floor_flux_w_m2));
    assert!((80e3..130e3).contains(&r), "{r}");
    assert!(loki.patera_radius_m > 0.0);
}

#[test]
fn a_world_that_conducts_its_heat_has_no_vents() {
    let v = vents(
        &crate::settings().vents.clone(),
        &at(),
        &seed(),
        &io(0.0),
        &[],
    );
    assert!(v.vents.is_empty());
    assert!(v.why[0].contains("no heat by eruption"), "{:?}", v.why);
}

#[test]
fn thick_air_stifles_the_plumes_and_a_wet_world_lays_no_rings() {
    let s = crate::settings().vents.clone();
    let mut i = io(1.77);
    i.pressure_pa = 1.0e5;
    i.air_molar_kg = 0.029;
    i.t_surface_k = 120.0;
    let v = vents(&s, &at(), &seed(), &i, &[]);
    assert!(!v.vents.is_empty());
    assert!(
        v.vents.iter().all(|x| x.ring_radius_m == 0.0),
        "a bar of air stops every plume"
    );
    let mut wet = io(1.77);
    wet.sulphurous = false;
    let w = vents(&s, &at(), &seed(), &wet, &[]);
    assert!(w.vents.iter().all(|x| x.kind == "quiet"));
    // Warm ground keeps no frost for a flow to boil: Pele types only.
    let mut warm = io(1.77);
    warm.t_surface_k = 200.0;
    let h = vents(&s, &at(), &seed(), &warm, &[]);
    assert!(h.vents.iter().all(|x| x.kind != "prometheus"));
}

#[test]
fn a_vent_is_its_place_and_a_kept_one_is_read_back() {
    let s = crate::settings().vents.clone();
    let v = vents(&s, &at(), &seed(), &io(1.77), &[]);
    let first = &v.vents[0];
    assert_eq!(key_of(&first.id), Some(first.key));
    assert_eq!(
        cell_of(&s, first.dir),
        first.key,
        "a vent lies in its own cell"
    );
    // The same key on another day of the budget is the same vent.
    let again = vents(&s, &at(), &seed(), &io(1.5), &[]);
    if let Some(b) = again.vents.iter().find(|x| x.key == first.key) {
        assert_eq!(b, first);
    }
    // A kept vent wins over the draw at its key, and stays where the draw has none.
    let kept = KeptVent {
        key: first.key,
        power_w: 1.0,
        kind: "pele".into(),
        plume_height_m: 2.0,
        ring_radius_m: 3.0,
        patera_radius_m: 4.0,
    };
    let lone = KeptVent {
        key: [5, 1, 1],
        ..kept.clone()
    };
    let k = vents(&s, &at(), &seed(), &io(0.0), std::slice::from_ref(&lone));
    assert_eq!(k.vents.len(), 1);
    assert!(k.vents[0].kept);
    let k = vents(&s, &at(), &seed(), &io(1.77), &[kept]);
    let w = k.vents.iter().find(|x| x.key == first.key).unwrap();
    assert!(w.kept && w.power_w == 1.0 && w.ring_radius_m == 3.0);
    assert_eq!(k.vents.len(), v.vents.len());
}

#[test]
fn a_plume_lays_its_deposit_in_a_ring() {
    let s = crate::settings().vents.clone();
    let r = 1.8216e6;
    let v = Vent {
        id: id_of([0, 0, 0]),
        key: [0, 0, 0],
        dir: [1.0, 0.0, 0.0],
        lat_deg: 0.0,
        lon_deg: 0.0,
        power_w: 1e12,
        kind: "pele".into(),
        plume_height_m: 3e5,
        ring_radius_m: 6e5,
        patera_radius_m: 1e4,
        life_yr: 1.0,
        age_yr: 0.5,
        kept: false,
        work: Work::default(),
    };
    let at = |x_m: f64| {
        let a = x_m / r;
        deposit_at(
            sse_physics::law("sse.surface.plume_deposit").ok().as_ref(),
            &s,
            &v,
            [m::cos(a), m::sin(a), 0.0],
            r,
        )
    };
    assert!((at(6e5) - 1.0).abs() < 1e-6);
    assert!((at(1e5) - s.ring_fill).abs() < 1e-6);
    assert!(at(9e5) < 0.01);
    assert!(reach_m(&s, &v) > 8e5);
}
