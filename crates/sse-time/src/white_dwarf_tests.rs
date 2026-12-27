use crate::white_dwarf::*;
use sse_atoms::remnant as rb;
use sse_core::draw::Seed;
use sse_core::math as m;

fn input(mass: f64, ages: &[f64], address: &str, belt: Option<BeltIn>) -> WhiteDwarfIn {
    WhiteDwarfIn {
        mass_msun: mass,
        z: 0.0142,
        ages_myr: ages.to_vec(),
        address: address.into(),
        belt,
    }
}

fn settings() -> WhiteDwarfSettings {
    WhiteDwarfSettings::default()
}

/// Born at, from a first read.
fn born(mass: f64) -> f64 {
    let r = read(
        &input(mass, &[1e5], "u:wd/sys:0/star:0", None),
        &Seed::from_text("sse4"),
        100.0,
        &settings(),
    )
    .unwrap();
    r.born_myr
}

#[test]
fn shipped_pack_matches_the_defaults() {
    let packed = crate::scenario::settings().white_dwarf;
    if std::env::var("SSE_PRINT_WD").is_ok() {
        println!(
            "{}",
            serde_json::to_string_pretty(&WhiteDwarfSettings::default()).unwrap()
        );
    }
    assert_eq!(
        packed,
        WhiteDwarfSettings::default(),
        "packs/base-time time.white_dwarf must hold the defaults"
    );
}

#[test]
fn a_usual_white_dwarf_keeps_its_hydrogen_on_top_and_cools_to_featureless() {
    // Find a star whose draw is the usual lineage.
    let s = settings();
    let seed = Seed::from_text("sse4");
    let b = born(2.0);
    let mut found = None;
    for i in 0..40 {
        let a = format!("u:wd/sys:{i}/star:0");
        let r = read(
            &input(2.0, &[b + 1.0, b + 1e3, b + 1e4], &a, None),
            &seed,
            100.0,
            &s,
        )
        .unwrap();
        if r.lineage == "usual" {
            found = Some(r);
            break;
        }
    }
    let r = found.expect("four in five draws are usual");
    assert!(r.hydrogen_log_q > -6.0, "{}", r.hydrogen_log_q);
    for row in &r.rows {
        assert_eq!(row.on_top, "hydrogen", "{row:?}");
        assert!(row.traces.is_empty(), "no belt, no metals: {row:?}");
    }
    assert!(r.rows[0].class.starts_with("DA"), "{}", r.rows[0].class);
    let last = r.rows.last().unwrap();
    assert!(last.teff_k < r.rows[0].teff_k);
    // A white dwarf's gravity: log g near 8.
    assert!(
        r.rows[0].log_g > 7.5 && r.rows[0].log_g < 9.0,
        "{}",
        r.rows[0].log_g
    );
    // Cooler than 5000 K it shows nothing: DC.
    if last.teff_k < 5000.0 {
        assert!(last.class.starts_with("DC"), "{}", last.class);
    }
}

#[test]
fn about_a_fifth_lose_their_hydrogen_and_show_helium() {
    let s = settings();
    let seed = Seed::from_text("sse4");
    let b = born(2.0);
    let (mut late, n) = (0, 200);
    let mut he_seen = false;
    for i in 0..n {
        let a = format!("u:wd/sys:{i}/star:0");
        let r = read(&input(2.0, &[b + 3000.0], &a, None), &seed, 100.0, &s).unwrap();
        if r.lineage == "late pulse" {
            late += 1;
            assert!(r.hydrogen_log_q < -4.0);
            if r.rows[0].on_top == "helium" {
                he_seen = true;
            }
        }
    }
    let share = late as f64 / n as f64;
    assert!((0.12..0.28).contains(&share), "{share}");
    assert!(he_seen, "some hydrogen-poor stars show helium");
}

#[test]
fn the_draw_is_the_stars_own() {
    let s = settings();
    let b = born(2.0);
    let i = input(2.0, &[b + 10.0], "u:wd/sys:7/star:0", None);
    let a = read(&i, &Seed::from_text("sse4"), 100.0, &s).unwrap();
    let a2 = read(&i, &Seed::from_text("sse4"), 100.0, &s).unwrap();
    assert_eq!(a, a2);
    let c = read(&i, &Seed::from_text("other"), 100.0, &s).unwrap();
    assert_ne!(a.pulse_phase, c.pulse_phase);
}

#[test]
fn a_belt_raining_in_shows_its_metals_and_they_fade_with_the_supply() {
    let s = settings();
    let seed = Seed::from_text("sse4");
    let b = born(2.0);
    let belt = Some(BeltIn {
        mass_me: 0.05,
        onset_myr: None,
    });
    let r = read(
        &input(
            2.0,
            &[b + 50.0, b + 500.0, b + 5000.0],
            "u:wd/sys:3/star:0",
            belt,
        ),
        &seed,
        100.0,
        &s,
    )
    .unwrap();
    // Before the scattering begins nothing falls.
    assert_eq!(r.rubble_onset_myr, Some(b + 100.0));
    assert_eq!(r.rows[0].rubble_kg_s, 0.0);
    assert!(r.rows[1].rubble_kg_s > r.rows[2].rubble_kg_s);
    let ca = |row: &WhiteDwarfRow| {
        row.traces
            .iter()
            .find(|t| t.element == "ca")
            .map(|t| t.log_per_atom)
    };
    assert!(ca(&r.rows[0]).is_none());
    assert!(ca(&r.rows[1]).is_some());
    // Steady state, absolute: the calcium share is its rate times its
    // sinking time over the mixed mass, read back from the row.
    let row = &r.rows[1];
    let x = row
        .traces
        .iter()
        .find(|t| t.element == "ca")
        .unwrap()
        .mass_fraction;
    let gas = if row.on_top == "hydrogen" {
        &s.retention_hydrogen
    } else {
        &s.retention_helium
    };
    assert_eq!(s.sinking_elements[4], "ca");
    let ca_share = sse_atoms::remnant::debris_elements()
        .iter()
        .find(|e| e.0 == "ca")
        .unwrap()
        .1;
    let (lq, lt) = {
        // The row's temperature between two table rows.
        let t = row.teff_k;
        let w = gas.windows(2).find(|w| t <= w[0].0 && t >= w[1].0);
        match w {
            Some(w) => {
                let f = (t - w[1].0) / (w[0].0 - w[1].0);
                (
                    w[1].1 + f * (w[0].1 - w[1].1),
                    w[1].2[4] + f * (w[0].2[4] - w[1].2[4]),
                )
            }
            None if t > gas[0].0 => (gas[0].1, gas[0].2[4]),
            None => (gas[gas.len() - 1].1, gas[gas.len() - 1].2[4]),
        }
    };
    let mwd = r.mass_msun * sse_core::quantity::consts::GM_SUN / sse_core::quantity::consts::G;
    let want = row.rubble_kg_s
        * ca_share
        * sse_core::math::pow(10.0, lt)
        * sse_core::quantity::consts::JULIAN_YEAR
        / (mwd * sse_core::math::pow(10.0, lq));
    assert!((x / want - 1.0).abs() < 1e-9, "{x} {want}");
}

#[test]
fn a_cool_helium_white_dwarf_dredges_carbon_and_a_fed_one_shows_metals() {
    let s = settings();
    let seed = Seed::from_text("sse4");
    let b = born(2.0);
    // Find a hydrogen-poor star.
    let mut addr = None;
    for i in 0..200 {
        let a = format!("u:wd/sys:{i}/star:0");
        let r = read(&input(2.0, &[b + 1.0], &a, None), &seed, 100.0, &s).unwrap();
        if r.hydrogen_log_q < -15.0 {
            addr = Some(a);
            break;
        }
    }
    let a = addr.expect("a very late pulse among 200");
    let ages: Vec<f64> = [300.0, 1000.0, 3000.0, 8000.0]
        .iter()
        .map(|x| b + x)
        .collect();
    let r = read(&input(2.0, &ages, &a, None), &seed, 100.0, &s).unwrap();
    let cool: Vec<&WhiteDwarfRow> = r
        .rows
        .iter()
        .filter(|x| x.teff_k < 11000.0 && x.teff_k > 5500.0)
        .collect();
    assert!(
        !cool.is_empty(),
        "{:?}",
        r.rows.iter().map(|x| x.teff_k).collect::<Vec<_>>()
    );
    for row in &cool {
        assert_eq!(row.on_top, "helium");
        assert!(row
            .traces
            .iter()
            .any(|t| t.element == "c" && t.from == "core"));
        assert!(row.class.starts_with("DQ"), "{}", row.class);
    }
    // The same star fed by a belt shows metals: a DZ or DQZ.
    let fed = read(
        &input(
            2.0,
            &ages,
            &a,
            Some(BeltIn {
                mass_me: 0.1,
                onset_myr: None,
            }),
        ),
        &seed,
        100.0,
        &s,
    )
    .unwrap();
    assert!(
        fed.rows.iter().any(|x| x.class.contains('Z')),
        "{:?}",
        fed.rows.iter().map(|x| &x.class).collect::<Vec<_>>()
    );
    // A cool helium surface is far denser where the light leaves than a
    // hydrogen one at the same temperature.
    assert!(
        cool[0].photosphere_kg_m3 > 1.0,
        "{}",
        cool[0].photosphere_kg_m3
    );
}

/// Where the light of a cool helium surface leaves, against published models
/// (Blouin, Dufour and Allard 2018, ApJ 863, 184, section 4.3 and figure 16;
/// log g 8, metals in a chondrite's shares): 0.93 g/cm3 at 4000 K with a
/// calcium atom to 1e11 of helium, by the same ideal ionisation law as here,
/// and about 0.1 g/cm3 with ten times that, from 4000 to 6000 K. Nothing here is fitted
/// to them.
#[test]
fn a_cool_helium_surface_is_as_dense_as_published_models() {
    let of = |t: f64, log_ca: f64, s: &WhiteDwarfSettings| {
        let rubble = rb::debris_elements();
        let ca = rubble.iter().find(|x| x.0 == "ca").unwrap();
        let traces: Vec<Trace> = rubble
            .iter()
            .map(|(el, share, a)| Trace {
                element: (*el).into(),
                mass_fraction: 0.0,
                log_per_atom: log_ca + m::log10((share / a) / (ca.1 / ca.2)),
                from: "rubble",
            })
            .collect();
        let he = rb::particle_mass(rb::gas_weight("he").unwrap());
        helium_photosphere(1e6, t, he, &traces, s).unwrap()
    };
    let s = settings();
    let mut free = s.clone();
    free.densest_helium_kg_m3 = 1e9;
    let (_, thick) = of(4000.0, -11.0, &free);
    assert!((thick / 930.0 - 1.0).abs() < 0.15, "{thick}");
    for t in [5000.0, 6000.0] {
        let (_, rho) = of(t, -10.0, &s);
        assert!((60.0..180.0).contains(&rho), "{t} K: {rho}");
    }
    // More metal, more electrons, a foggier and so a thinner skin.
    assert!(of(5000.0, -8.0, &s).1 < 0.3 * of(5000.0, -10.0, &s).1);
    // With no metal at all cold helium would be clear far down: held where
    // the published models stop, at the ideal gas's pressure there.
    let he = rb::particle_mass(rb::gas_weight("he").unwrap());
    let (p, rho) = helium_photosphere(1e6, 4500.0, he, &[], &s).unwrap();
    assert_eq!(rho, s.densest_helium_kg_m3);
    let ideal = rho * 1.380649e-23 * 4500.0 / he;
    assert!((p / ideal - 1.0).abs() < 1e-9);
}

/// Barklem and Collet 2016 print hydrogen's equilibrium constant at 5000 K as
/// 10^6.5979 Pa (table 7) and 10^9.0232 Pa at 10000 K: held to them through
/// the sheet's row. The rest follows: cool and crowded gas pairs up, hot or
/// thin gas does not, and a pinch in helium pairs less than pure hydrogen.
#[test]
fn hydrogen_pairs_up_where_it_is_cool_and_crowded() {
    let kb = 1.380649e-23;
    for (t, log_pa) in [(5000.0, 6.5979), (10000.0, 9.0232)] {
        let n = 1e27;
        let p = hydrogen_pairs(t, n, 1.0).unwrap();
        let held = p.atoms * p.atoms / p.molecules * n * kb * t;
        assert!((m::log10(held) - log_pa).abs() < 0.005, "{t}: {held:e}");
        assert!((p.atoms + p.molecules - 1.0).abs() < 1e-12);
        assert!((p.particles_left * (1.0 + p.molecules) - 1.0).abs() < 1e-12);
    }
    let of = |t: f64, n: f64, x: f64| hydrogen_pairs(t, n, x).unwrap().share();
    assert!(of(3000.0, 1e26, 1.0) > 0.9 && of(8000.0, 1e26, 1.0) < 0.1);
    assert!(of(4000.0, 1e27, 1.0) > 2.0 * of(4000.0, 1e23, 1.0));
    assert!(of(5000.0, 1e27, 1e-4) < 0.1 * of(5000.0, 1e27, 1.0));
    assert_eq!(of(4000.0, 1e27, 0.0), 0.0);
    // So cold that nothing breaks: every atom is paired.
    assert!((of(30.0, 1e10, 1.0) - 1.0).abs() < 1e-9);
}

#[test]
fn it_refuses_what_is_not_a_white_dwarf() {
    let s = settings();
    let seed = Seed::from_text("sse4");
    assert!(read(
        &input(20.0, &[100.0], "u:wd/sys:0/star:0", None),
        &seed,
        100.0,
        &s
    )
    .is_err());
    assert!(read(
        &input(1.0, &[100.0], "u:wd/sys:0/star:0", None),
        &seed,
        100.0,
        &s
    )
    .is_err());
    assert!(read(
        &input(1.0, &[], "u:wd/sys:0/star:0", None),
        &seed,
        100.0,
        &s
    )
    .is_err());
}

/// Koester 2009 worked the metal-fed white dwarf G 29-38 (11690 K, log g 8.11) out
/// apart from his grid: calcium sinks out of it in 0.79 years, magnesium in
/// 0.97 and iron in 0.80 (his table 7). The tables, read between their rows,
/// give the same within a tenth.
#[test]
fn metals_sink_out_of_g29_38_in_under_a_year() {
    let s = settings();
    let years = |rows: &[RetentionRow], t: f64, el: &str| {
        let a = sse_atoms::remnant::debris_elements()
            .iter()
            .find(|e| e.0 == el)
            .unwrap()
            .2;
        let r = retention(rows, &s.sinking_elements, t).unwrap();
        sse_core::math::pow(10.0, r.log_years(a))
    };
    for (el, want) in [("ca", 0.79), ("mg", 0.97), ("fe", 0.80)] {
        let tau = years(&s.retention_hydrogen, 11_690.0, el);
        assert!((tau / want - 1.0).abs() < 0.1, "{el} {tau}");
    }
    // Carbon stays four times as long as sodium in a hot hydrogen star
    // (-1.21 against -1.83 in the log); oxygen, which has no column, falls between carbon
    // and sodium.
    let hot = |el| years(&s.retention_hydrogen, 20_000.0, el);
    assert!((hot("c") / hot("na") - 4.17).abs() < 0.05, "{}", hot("c"));
    assert!(hot("o") < hot("c") && hot("o") > hot("na"));
    // A cool helium star holds its metals for millions of years.
    let cool = years(&s.retention_helium, 6000.0, "ca");
    assert!((3.5e6..3.8e6).contains(&cool), "{cool}");
}

/// A retention table whose rows do not match its elements is refused in words.
#[test]
fn a_retention_row_needs_a_time_for_every_element() {
    let s = settings();
    let short = vec!["ca".to_string()];
    assert!(retention(&s.retention_hydrogen, &short, 9000.0).is_err());
    let mut odd = s.sinking_elements.clone();
    odd[0] = "xx".into();
    let e = retention(&s.retention_hydrogen, &odd, 9000.0)
        .err()
        .unwrap();
    assert!(e.contains("xx"), "{e}");
}

/// CR13: the table gives back what the two papers' models did. Hydrogen of
/// 1e-7, 3e-9 and 1e-10 of the star comes to the top inside the range between
/// their strong and weak winds, less never does, a thin layer is diluted near
/// 20600 K, and a layer of 1e-6 or more is never mixed in.
#[test]
fn hydrogen_shows_where_the_published_runs_show_it() {
    let rows = &settings().surface_needs_log_q;
    let on_top = |log_q: f64, t: f64| log_q >= lerp(rows, t);
    for (log_q, weak, strong) in [
        (-7.0, 82400.0, 68000.0),
        (-8.5, 60100.0, 47200.0),
        (-10.0, 41300.0, 31400.0),
    ] {
        assert!(!on_top(log_q, weak), "{log_q} too early");
        assert!(on_top(log_q, strong), "{log_q} too late");
    }
    let every = || (4..100).map(|k| k as f64 * 1000.0);
    assert!(every().all(|t| !on_top(-10.5, t)));
    assert!(on_top(-9.0, 25000.0) && !on_top(-9.0, 19000.0));
    // Table 3 of Rolland and others: 1e-8 of the Sun (log q -7.78 in a star
    // of 0.6) is mixed in between 6850 and 7000 K.
    assert!(on_top(-7.78, 7000.0) && !on_top(-7.78, 6800.0));
    assert!(every().filter(|t| *t < 80000.0).all(|t| on_top(-5.9, t)));
}
