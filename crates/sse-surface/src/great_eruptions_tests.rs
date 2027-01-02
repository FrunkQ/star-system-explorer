//! VE4: how often a world has a great eruption, and that a record stands.

use super::*;

fn earth() -> VentInputs {
    VentInputs {
        radius_m: 6.371e6,
        gravity_m_s2: 9.81,
        erupted_w_m2: 3.485e-3,
        mantle_k: 1625.0,
        sulphurous: false,
        t_surface_k: 288.0,
        pressure_pa: 1.014e5,
        air_molar_kg: 0.029,
    }
}

fn over(i: &VentInputs, r: &Record, to: f64, years: f64) -> Vec<Great> {
    let s = crate::settings().vents.clone();
    before(&s, Some(i), r, 7, to, years * YEAR_S, &|d| d[2] > 0.0)
}

#[test]
fn a_world_like_earth_has_earths_great_eruptions() {
    let all = over(&earth(), &Record::default(), 0.0, 100_000.0);
    // Rougier et al. 2018, table 2, with their own ranges.
    for (mass, least, most) in [
        (1.0e13, 80.0, 170.0),
        (1.0e14, 680.0, 2100.0),
        (1.0e15, 5200.0, 48_000.0),
    ] {
        let n = all.iter().filter(|g| g.mass_kg >= mass).count();
        let every = 100_000.0 / n as f64;
        assert!((least..most).contains(&every), "{mass:e}: {every} years");
    }
    // Ice cores: about 0.65 million tonnes of sulphur a year (Sigl et al. 2022).
    let a_year = all.iter().map(|g| g.so2_kg).sum::<f64>() / 2.0e9 / 100_000.0;
    assert!((0.3..1.3).contains(&a_year), "{a_year} Tg S a year");
    // On dry ground, and the same whenever it is asked.
    assert!(all.iter().all(|g| g.lat_deg > 0.0));
    let late = over(&earth(), &Record::default(), -5.0e4 * YEAR_S, 1000.0);
    assert!(!late.is_empty() && late.iter().all(|g| all.contains(g)));
}

#[test]
fn dry_rock_under_thick_air_only_wells_up_and_more_lava_bursts_more() {
    let venus = VentInputs {
        sulphurous: true,
        pressure_pa: 9.2e6,
        ..earth()
    };
    assert!(over(&venus, &Record::default(), 0.0, 10_000.0).is_empty());
    let cold = VentInputs {
        erupted_w_m2: 0.0,
        ..earth()
    };
    assert!(over(&cold, &Record::default(), 0.0, 10_000.0).is_empty());
    let hot = VentInputs {
        erupted_w_m2: 3.485,
        ..earth()
    };
    // A thousand times the lava: no more than the biggest eight or so a year.
    let n = over(&hot, &Record::default(), 0.0, 100.0);
    assert!((600..1000).contains(&n.len()), "{}", n.len());
    assert!(n.iter().all(|g| g.mass_kg > 5.0e12));
}

#[test]
fn what_is_known_stands_and_nothing_is_made_up_before_the_record_ends() {
    let r = Record {
        known: vec![Known {
            id: "one".into(),
            lat_deg: 15.0,
            lon_deg: 120.0,
            from_present_s: -10.0 * YEAR_S,
            mass_kg: 1.26e13,
            so2_kg: Some(1.8e10),
        }],
        until_s: Some(0.0),
    };
    let past = over(&earth(), &r, 0.0, 5000.0);
    assert_eq!(past.len(), 1);
    assert!(past[0].recorded && past[0].so2_kg == 1.8e10);
    assert!((8.0..12.0).contains(&(past[0].duration_s / 3600.0)));
    let after = over(&earth(), &r, 1000.0 * YEAR_S, 1000.0);
    assert!(after.len() > 20 && after.iter().all(|g| !g.recorded && g.from_present_s > 0.0));
    // One that is known on a world that erupts nothing of its own still comes.
    let s = crate::settings().vents.clone();
    let given = before(&s, None, &r, 7, 0.0, 20.0 * YEAR_S, &|_| true);
    assert_eq!(given.len(), 1);
}
