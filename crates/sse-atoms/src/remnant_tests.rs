use super::*;

fn run(id: &str, inputs: &[f64]) -> Vec<f64> {
    let reg = crate::registry();
    let a = reg.get(id).unwrap_or_else(|| panic!("no atom {id}"));
    let p: Vec<f64> = a.decl().params.iter().map(|p| p.default).collect();
    a.eval(inputs, &p).unwrap_or_else(|e| panic!("{id}: {e}"))
}

fn close(a: f64, b: f64) -> bool {
    (a - b).abs() <= 1e-12 * a.abs().max(b.abs()).max(1e-300)
}

#[test]
fn remnant_blocks_match_their_sums() {
    let msun = sheet::M_SUN;
    for mm in [0.5, 0.6, 0.9, 1.2] {
        let got = run("sse.remnant.hydrogen_layer", &[mm * msun]);
        assert!(close(got[0], hydrogen_layer(mm * msun, HYDROGEN_LAYER)));
    }
    for x in [[1e4, 0.1, 1e4, 1.67e-27], [3e5, 1e-6, 4500.0, 6.6e-27]] {
        let got = run("sse.remnant.photosphere", &x);
        let (p, r) = photosphere(x[0], x[1], x[2], x[3]);
        assert!(close(got[0], p) && close(got[1], r), "{got:?}");
    }
    for t in [-5.0, 0.0, 1e15, 1e17] {
        let got = run("sse.remnant.debris_supply", &[1e21, t]);
        assert!(close(got[0], debris_supply(1e21, t, DEBRIS_SUPPLY)));
    }
    for x in [[1e5, 3e13, 1e25], [1e9, 1e14, 1e20]] {
        let got = run("sse.remnant.settled_trace", &x);
        assert!(close(got[0], settled_trace(x[0], x[1], x[2])));
    }
    for t in [20000.0, 12000.0, 9000.0, 5000.0] {
        let got = run("sse.remnant.carbon_dredge", &[t]);
        assert!(close(got[0], carbon_dredge(t, CARBON_DREDGE)));
    }
}

#[test]
fn remnant_blocks_say_what_their_sources_say() {
    let msun = sheet::M_SUN;
    // Absolute: 1e-4 of a 0.6 solar mass white dwarf, a thousandth of that
    // share one solar mass heavier.
    let h6 = hydrogen_layer(0.6 * msun, HYDROGEN_LAYER) / (0.6 * msun);
    assert!((h6 / 1e-4 - 1.0).abs() < 1e-12, "{h6}");
    let h16 = hydrogen_layer(1.6 * msun, HYDROGEN_LAYER) / (1.6 * msun);
    assert!((h16 / 1e-7 - 1.0).abs() < 1e-9, "{h16}");
    // The photosphere's weight per area is its pressure: g times the column
    // 2/(3 kappa) above optical depth 2/3.
    let (p, rho) = photosphere(1e4, 0.1, 1e4, particle_mass(1.008));
    assert!((p - 2e4 / 0.3).abs() < 1e-9 * p);
    assert!((rho * sheet::K_B * 1e4 / particle_mass(1.008) - p).abs() < 1e-9 * p);
    // Nothing falls before the scattering starts; it fades by e each ts.
    assert_eq!(debris_supply(1e21, -1.0, DEBRIS_SUPPLY), 0.0);
    let r0 = debris_supply(1e21, 0.0, DEBRIS_SUPPLY);
    let r1 = debris_supply(1e21, DEBRIS_SUPPLY[1], DEBRIS_SUPPLY);
    assert!((r0 / r1 - m::exp(1.0)).abs() < 1e-9);
    // No carbon above 12000 K; less as it cools further.
    assert_eq!(carbon_dredge(13000.0, CARBON_DREDGE), 0.0);
    assert!(carbon_dredge(11000.0, CARBON_DREDGE) > carbon_dredge(6000.0, CARBON_DREDGE));
    // A share never exceeds the whole.
    assert_eq!(settled_trace(1e20, 1e20, 1.0), 1.0);
}

#[test]
fn rubble_is_chondrite() {
    let e = debris_elements();
    let total: f64 = e.iter().map(|x| x.1).sum();
    assert!(total > 0.8 && total < 1.0, "{total}");
    assert!(e.iter().any(|x| x.0 == "ca") && e.iter().any(|x| x.0 == "na"));
    assert_eq!(gas_weight("he"), Some(sheet::atomic_weight::HE));
    assert_eq!(gas_weight("x"), None);
}
