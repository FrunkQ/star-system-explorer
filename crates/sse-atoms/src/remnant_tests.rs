use super::*;

fn run(id: &str, inputs: &[f64]) -> Vec<f64> {
    let reg = crate::registry();
    let a = reg.get(id).unwrap_or_else(|| panic!("no atom {id}"));
    let p: Vec<f64> = a.decl().params.iter().map(|p| p.default).collect();
    a.eval(inputs, &p).unwrap_or_else(|e| panic!("{id}: {e}"))
}

#[test]
fn remnant_blocks_say_what_their_sources_say() {
    let msun = sheet::M_SUN;
    // Absolute: 1e-4 of a 0.6 solar mass white dwarf, a thousandth of that
    // share one solar mass heavier.
    let h6 = run("sse.remnant.hydrogen_layer", &[0.6 * msun])[0] / (0.6 * msun);
    assert!((h6 / 1e-4 - 1.0).abs() < 1e-12, "{h6}");
    let h16 = run("sse.remnant.hydrogen_layer", &[1.6 * msun])[0] / (1.6 * msun);
    assert!((h16 / 1e-7 - 1.0).abs() < 1e-9, "{h16}");
    // The photosphere's weight per area is its pressure: g times the column
    // 2/(3 kappa) above optical depth 2/3; the ideal gas gives the density.
    let mp = particle_mass(1.008);
    let ph = run("sse.remnant.photosphere", &[1e4, 0.1, 1e4, mp]);
    assert!((ph[0] - 2e4 / 0.3).abs() < 1e-9 * ph[0]);
    assert!((ph[1] * sheet::K_B * 1e4 / mp - ph[0]).abs() < 1e-9 * ph[0]);
    // Nothing falls before the scattering starts; it fades by e each 1 Gyr.
    assert_eq!(run("sse.remnant.debris_supply", &[1e21, -1.0])[0], 0.0);
    let r0 = run("sse.remnant.debris_supply", &[1e21, 0.0])[0];
    let r1 = run("sse.remnant.debris_supply", &[1e21, 3.15576e16])[0];
    assert!((r0 / r1 - sse_core::math::exp(1.0)).abs() < 1e-9);
    assert!((r0 - 0.01 * 1e21 / 3.15576e16).abs() < 1e-9 * r0);
    // No carbon above 12000 K; less as it cools further.
    assert_eq!(run("sse.remnant.carbon_dredge", &[13000.0])[0], 0.0);
    assert!(
        run("sse.remnant.carbon_dredge", &[11000.0])[0]
            > run("sse.remnant.carbon_dredge", &[6000.0])[0]
    );
    // Steady state is rate times sinking time over the mixed mass; never
    // more than the whole.
    let x = run("sse.remnant.settled_trace", &[1e5, 3e13, 1e25])[0];
    assert!((x - 3e-7).abs() < 1e-18);
    assert_eq!(run("sse.remnant.settled_trace", &[1e20, 1e20, 1.0])[0], 1.0);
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
