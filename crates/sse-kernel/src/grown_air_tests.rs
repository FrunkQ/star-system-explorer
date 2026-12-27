//! AG1, AG2 and AG4's first form: the airs and seas of grown worlds.

/// Runs `f` with the kernel's physics in force, as a kernel call has it.
fn in_call<T>(f: impl FnOnce() -> T) -> T {
    let k = crate::Kernel::new();
    let physics = k.physics.clone();
    sse_physics::with(&physics, physics.constants(), f)
}

/// The spread of grown worlds, printed for the package log: run by hand with
/// `--ignored --nocapture`.
#[test]
#[ignore = "a survey for the package log, not a check"]
fn the_spread_of_grown_worlds() {
    in_call(|| {
        let s = sse_surface::scenario::settings();
        println!("ROW\tstar\ta_au\tmass\tradius\toceans\tbar\tt_k\tsea\tage\tdeep\tmix");
        for h in sse_formation::scenario::solar_patch().into_iter().flatten() {
            let run = sse_formation::pipeline::run(h, sse_formation::pipeline::Block::Modern);
            for b in crate::adopt::run_bodies(&run, &s) {
                let env = sse_surface::envelope(&s, &b);
                let (c, _) = sse_surface::climate::conditions(&s, &b, &env, &Default::default());
                println!(
                    "ROW\t{:.2}\t{:.3}\t{:.3}\t{:.2}\t{:.2}\t{:.4e}\t{:.0}\t{}\t{:.2}\t{}\t{:?}",
                    run.history.stars[run.host_index(&b.address)].mass,
                    b.orbit.as_ref().map_or(0.0, |o| o.a_au),
                    b.mass_earth,
                    b.radius_earth,
                    b.oceans,
                    b.pressure_bar,
                    c.t_surface_k,
                    c.liquid.as_deref().unwrap_or("-"),
                    b.age_gyr,
                    b.deep_envelope,
                    b.air
                );
            }
        }
    });
}
