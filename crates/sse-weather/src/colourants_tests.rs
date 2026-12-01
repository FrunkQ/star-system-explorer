//! TC1 tests: colourants made from the air's own state.

use crate::colourants::*;
use crate::conditions::Conditions;
use crate::giants::*;
use crate::scenario::fixture;
use sse_core::math as m;

/// Jupiter's fixture with another temperature at 1 bar, mix, starlight and gravity.
fn giant(t: f64, trace: &[(&str, f64)], flux: f64, g: f64) -> Conditions {
    let mut c = fixture("Jupiter");
    c.t_surface_k = t;
    c.flux_w_m2 = flux;
    c.gravity_m_s2 = g;
    c.internal_flux_w_m2 = sse_core::sheet::SIGMA_SB * m::pow(t / 1.33, 4.0);
    let tr: f64 = trace.iter().map(|x| x.1).sum();
    c.gases = [("h2", 0.86 * (1.0 - tr)), ("he", 0.14 * (1.0 - tr))]
        .into_iter()
        .chain(trace.iter().copied())
        .map(|(g, x)| (g.to_string(), x))
        .collect();
    c
}

#[test]
fn probe() {
    let gs = base_settings();
    let worlds = [
        ("Jupiter", fixture("Jupiter")),
        (
            "Saturn-like",
            giant(
                134.0,
                &[("ch4", 0.0045), ("nh3", 0.0003), ("h2s", 0.0001)],
                14.8,
                10.4,
            ),
        ),
        ("Uranus-like", giant(76.0, &[("ch4", 0.023)], 3.7, 8.7)),
        (
            "Sulphurous 240",
            giant(240.0, &[("so2", 0.004), ("h2s", 0.002)], 50.0, 24.8),
        ),
        (
            "Steam 320",
            giant(320.0, &[("h2o", 0.02), ("ch4", 0.001)], 50.0, 24.8),
        ),
        (
            "NH3-rich 150",
            giant(150.0, &[("nh3", 0.004), ("h2s", 0.0008)], 50.0, 24.8),
        ),
        (
            "N2 CH4 100",
            giant(100.0, &[("n2", 0.1), ("ch4", 0.02)], 50.0, 24.8),
        ),
        (
            "metal poor",
            giant(165.0, &[("ch4", 0.00003), ("nh3", 0.000003)], 50.0, 24.8),
        ),
    ];
    for (w, c) in worlds {
        let l = layout(&gs, &c);
        let prof = Profile::of(&gs, &c);
        let nh3 = share_at(&gs, &c, &l.decks, &prof, "nh3", 0.5);
        eprintln!(
            "{w}: teq {:.0} T(0.5)={:.1} nh3@0.5={nh3:.3e} T(0.01)={:.0}",
            t_eq_k(&c),
            prof.t_at(0.5),
            prof.t_at(0.01)
        );
        eprintln!(
            "  decks {:?}",
            l.decks
                .iter()
                .map(|d| (d.condensate.clone(), (d.base_bar * 100.0).round() / 100.0))
                .collect::<Vec<_>>()
        );
        for m in &l.colourants {
            eprintln!("  made {} {:.3}", m.id, m.tau_belt);
        }
        for s in &l.colour_why_not {
            eprintln!("  not {s}");
        }
    }
}

#[test]
fn probe_s8() {
    let q = sse_physics::run("sse.light.mie_scattering", &[0.1e-6, 550e-9, 2.07, 2.0e-6]).unwrap();
    let tau = 1e15 * m::PI * 1e-14 * q[0];
    eprintln!("S8 Q {:?} tau {tau}", q);
}
