//! AG1, AG2 and AG4's first form: the airs and seas of grown worlds.

/// Runs `f` with the kernel's physics in force, as a kernel call has it.
fn in_call<T>(f: impl FnOnce() -> T) -> T {
    let k = crate::Kernel::new();
    let physics = k.physics.clone();
    sse_physics::with(&physics, physics.constants(), f)
}

/// The spread of grown worlds, printed for the package log: run by hand with
/// `--ignored --nocapture`. `SURVEY_ICES=0.1` leaves each world a tenth of the
/// water and ices it grew with, `SURVEY_SOOT` does the same to its solid
/// carbon and `SURVEY_GAS` to what it caught of the disc's gas, all else the
/// same, to ask what each does.
#[test]
#[ignore = "a survey for the package log, not a check"]
fn the_spread_of_grown_worlds() {
    in_call(|| {
        let s = sse_surface::scenario::settings();
        let cut = |name: &str| std::env::var(name).map_or(1.0, |x| x.parse::<f64>().unwrap());
        let cuts @ [ices, soot, gas] = ["SURVEY_ICES", "SURVEY_SOOT", "SURVEY_GAS"].map(cut);
        println!("ROW\tstar\ta_au\tmass\tradius\toceans\tbar\tt_k\tsea\tage\tdeep\tmix\tlight");
        for h in sse_formation::scenario::solar_patch().into_iter().flatten() {
            let mut run = sse_formation::pipeline::run(h, sse_formation::pipeline::Block::Modern);
            if cuts != [1.0; 3] {
                for p in &mut run.protoplanets {
                    // Iron and rock, solid carbon, then the ices: water,
                    // carbon dioxide and carbon monoxide.
                    p.by_group[2] *= soot;
                    p.by_group[3..].iter_mut().for_each(|x| *x *= ices);
                    p.mass = p.by_group.iter().sum();
                    p.gas *= gas;
                }
                let fits = sse_formation::hurley::Fits::new(run.history.inheritance.z);
                let life = |p: &sse_formation::early::Protoplanet| {
                    let star = &run.history.stars[run.host_index(&p.address)];
                    sse_formation::early::early_life(p, &fits, &star.life)
                };
                run.worlds = run.protoplanets.iter().map(life).collect();
            }
            for b in crate::adopt::run_bodies(&run, &s) {
                let env = sse_surface::envelope(&s, &b);
                let (c, _) = sse_surface::climate::conditions(&s, &b, &env, &Default::default());
                println!(
                    "ROW\t{:.2}\t{:.3}\t{:.3}\t{:.2}\t{:.2}\t{:.4e}\t{:.0}\t{}\t{:.2}\t{}\t{:?}\t{:.3}",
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
                    b.air,
                    c.flux_w_m2 / sse_core::sheet::S_SUN
                );
            }
        }
    });
}
