//! BX1: two stars aged together.
use crate::binary::BinaryRules;
use crate::pair::*;

fn star_set() -> crate::star::StarSettings {
    crate::scenario::settings().star
}

pub(crate) fn two(m1: f64, m2: f64, a_au: f64, e: f64, to: f64, planets: &[PlanetIn]) -> PairLine {
    let n = Node::Pair {
        a: Box::new(Node::Star {
            address: "u:t/sys:0/star:0".into(),
            mass_msun: m1,
        }),
        b: Box::new(Node::Star {
            address: "u:t/sys:0/star:1".into(),
            mass_msun: m2,
        }),
        separation_au: a_au,
        eccentricity: e,
    };
    age_node(
        &n,
        sse_formation::hurley::Z_SUN,
        to,
        planets,
        &star_set(),
        &BinaryRules::default(),
        &PairSettings::default(),
        &sse_core::draw::Seed::from_text("sse4"),
    )
    .unwrap()
}

fn total(r: &PairRow) -> f64 {
    r.a.mass_msun + r.b.as_ref().map_or(0.0, |b| b.mass_msun)
}

/// Far apart, two stars age as if alone: no events, and the orbit widens
/// as a·M stays constant while the heavier one sheds its envelope.
#[test]
fn a_wide_pair_ages_as_two_lone_stars() {
    let l = two(1.5, 0.8, 50.0, 0.1, 4000.0, &[]);
    assert!(
        l.events.is_empty(),
        "{:?}",
        l.events.iter().map(|e| &e.kind).collect::<Vec<_>>()
    );
    let (first, last) = (l.rows.first().unwrap(), l.rows.last().unwrap());
    assert_eq!(last.a.phase, "white dwarf");
    let am0 = first.separation_au * total(first);
    let am1 = last.separation_au * total(last);
    assert!((am1 / am0 - 1.0).abs() < 1e-6, "{am0} {am1}");
    assert!(last.separation_au > 1.5 * first.separation_au);
}

/// Algol-like: a 3 + 1.5 solar mass pair a few days apart. The heavier star
/// fills its lobe as it leaves the main sequence, gives most of its mass to its
/// companion (the mass ratio reverses, as in Algol), and the orbit first
/// shrinks then widens. Mass is conserved apart from what is said to be lost.
#[test]
fn a_close_pair_trades_mass_and_the_ratio_reverses() {
    let l = two(3.0, 1.5, 0.08, 0.0, 450.0, &[]);
    let kinds: Vec<&str> = l.events.iter().map(|e| e.kind.as_str()).collect();
    assert_eq!(kinds.first(), Some(&"stable-mass-transfer"), "{kinds:?}");
    let last = l.rows.last().unwrap();
    let b = last.b.as_ref().expect("still two stars");
    assert!(
        b.mass_msun > last.a.mass_msun,
        "{} {}",
        last.a.mass_msun,
        b.mass_msun
    );
    assert!(b.mass_msun > 2.0, "{}", b.mass_msun);
    let lowest = l
        .rows
        .iter()
        .map(|r| r.separation_au)
        .fold(f64::INFINITY, f64::min);
    assert!(
        lowest < 0.08 && last.separation_au > lowest,
        "{lowest} {}",
        last.separation_au
    );
    // Budget: what the pair has plus what left it equals what it began with, less winds.
    let start = total(&l.rows[0]);
    assert!(total(last) + last.lost_msun <= start + 1e-9);
    assert!(
        total(last) + last.lost_msun > 0.9 * start,
        "{} + {} of {start}",
        total(last),
        last.lost_msun
    );
}

/// The Sun-like star with a red dwarf 1 au away: on its giant branch it
/// engulfs the companion in a common envelope, leaving a white dwarf and the
/// dwarf days apart, the envelope gone from the pair.
#[test]
fn a_giant_and_a_dwarf_share_an_envelope() {
    let l = two(1.0, 0.3, 1.0, 0.0, 13_000.0, &[]);
    let ce = l
        .events
        .iter()
        .find(|e| e.kind == "common-envelope")
        .expect("a common envelope");
    let after = l.rows.iter().find(|r| r.age_myr > ce.age_myr).unwrap();
    assert_eq!(after.a.phase, "white dwarf");
    // A post-common-envelope pair: days apart (observed 0.1 to 10 days, Nebot Gomez-Moran et al. 2011).
    assert!(
        after.period_days < 10.0 && after.period_days > 0.05,
        "{}",
        after.period_days
    );
    assert!(after.lost_msun > 0.2);
}

/// Two main-sequence stars in contact with a ratio past the critical one merge.
#[test]
fn unequal_dwarfs_in_contact_merge() {
    // A 2 and a 0.5 solar mass star 4 solar radii apart: the heavier fills its lobe as it
    // swells on the main sequence with a ratio of 4, past the critical 3.
    let l = two(2.0, 0.5, 0.02, 0.0, 2000.0, &[]);
    assert!(
        l.events.iter().any(|e| e.kind == "merger"),
        "{:?}",
        l.events.iter().map(|e| &e.kind).collect::<Vec<_>>()
    );
    assert!(l.rows.last().unwrap().b.is_none());
}

/// A planet close in round the Sun-like star is swallowed on the giant branch;
/// one far out is kept, its orbit wider.
#[test]
fn a_giant_swallows_its_close_planet_and_keeps_the_far_one() {
    let p = |a: &str, au: f64| PlanetIn {
        address: a.into(),
        host: "u:t/sys:0/star:0".into(),
        semi_major_axis_au: au,
    };
    let l = two(
        1.0,
        0.5,
        200.0,
        0.0,
        13_000.0,
        &[p("near", 0.4), p("far", 5.0)],
    );
    let near = l.planets.iter().find(|x| x.address == "near").unwrap();
    let far = l.planets.iter().find(|x| x.address == "far").unwrap();
    assert_eq!(near.fate, "engulfed");
    assert_eq!(far.fate, "kept");
    assert!(far.semi_major_axis_au > 6.0, "{}", far.semi_major_axis_au);
}

/// Nested: a close pair inside a wide one; the outer orbit follows both sides' masses.
#[test]
fn a_pair_of_pairs_acts_as_mass_centres() {
    let inner = Node::Pair {
        a: Box::new(Node::Star {
            address: "s0".into(),
            mass_msun: 1.2,
        }),
        b: Box::new(Node::Star {
            address: "s1".into(),
            mass_msun: 1.0,
        }),
        separation_au: 0.5,
        eccentricity: 0.0,
    };
    let n = Node::Pair {
        a: Box::new(inner),
        b: Box::new(Node::Star {
            address: "s2".into(),
            mass_msun: 0.7,
        }),
        separation_au: 100.0,
        eccentricity: 0.3,
    };
    let l = age_node(
        &n,
        sse_formation::hurley::Z_SUN,
        3000.0,
        &[],
        &star_set(),
        &BinaryRules::default(),
        &PairSettings::default(),
        &sse_core::draw::Seed::from_text("sse4"),
    )
    .unwrap();
    assert_eq!(l.inner.len(), 1);
    let first = &l.rows[0];
    assert!((first.a.mass_msun - 2.2).abs() < 1e-9);
    let last = l.rows.last().unwrap();
    let am = |r: &PairRow| r.separation_au * total(r);
    assert!((am(last) / am(first) - 1.0).abs() < 1e-6);
}

#[test]
#[ignore]
fn show_algol() {
    let l = two(3.0, 1.5, 0.08, 0.0, 600.0, &[]);
    for e in &l.events {
        eprintln!("{:.2} {} {}", e.age_myr, e.kind, e.why);
    }
    for r in l.rows.iter().step_by((l.rows.len() / 40).max(1)) {
        let Some(b) = r.b.as_ref() else { continue };
        eprintln!("{:8.3} a {:.3} {} R{:.2} f{:.2} | b {:.3} {} R{:.2} f{:.2} | sep {:.4} rate {:.2e} lost {:.3}", r.age_myr, r.a.mass_msun, r.a.phase, r.a.radius_rsun, r.a.lobe_fill, b.mass_msun, b.phase, b.radius_rsun, b.lobe_fill, r.separation_au, r.transfer_msun_yr, r.lost_msun);
    }
    eprintln!("rows {}", l.rows.len());
}

/// Prints a post-common-envelope pair aged on (run with --ignored --nocapture).
#[test]
#[ignore]
fn show_cv() {
    let l = two(2.0, 0.4, 1.0, 0.0, 13_700.0, &[]);
    for e in &l.events {
        println!("{:9.1} {} {}", e.age_myr, e.kind, e.why);
    }
    for r in l
        .rows
        .iter()
        .filter(|r| r.b.as_ref().is_some_and(|b| b.mass_msun < 0.2))
        .step_by(10)
        .take(30)
    {
        println!(
            "{:?} {:?}",
            r.a.phase,
            r.b.as_ref().map(|b| b.phase.clone())
        );
        println!(
            "{:9.1} a {:.3e} P {:.4} d donor {:?} rate {:.2e} {:.3} {:.3} R {:.3} fill {:.3}",
            r.age_myr,
            r.separation_au,
            r.period_days,
            r.donor,
            r.transfer_msun_yr,
            r.a.mass_msun,
            r.b.as_ref().map_or(0.0, |b| b.mass_msun),
            r.b.as_ref().map_or(0.0, |b| b.radius_rsun),
            r.b.as_ref().map_or(0.0, |b| b.lobe_fill)
        );
    }
}

/// BX3: a 2 + 0.4 solar mass pair 1 au apart. The 2 makes a common envelope as a
/// giant; magnetic braking then draws the white dwarf and the red dwarf into
/// touch, a cataclysmic variable. The red dwarf is fed off near the rates seen
/// above the period gap, stops braking once it is convective through (0.35),
/// is drawn on by gravitational waves alone at far lower rates, and shrinks to
/// a brown dwarf: the period falls to a minimum near an hour and rises again.
#[test]
fn braking_and_waves_make_a_cataclysmic_variable() {
    let l = two(2.0, 0.4, 1.0, 0.0, 13_700.0, &[]);
    let cv = l
        .events
        .iter()
        .find(|e| e.kind == "cataclysmic-variable")
        .expect("a cataclysmic variable");
    // Contact a few hours apart (observed CVs, 1.3 to about 10 hours).
    let p_h = cv.numbers["period_days"] * 24.0;
    assert!((2.0..8.0).contains(&p_h), "{p_h}");
    let fed: Vec<&PairRow> = l
        .rows
        .iter()
        .filter(|r| r.age_myr > cv.age_myr && r.transfer_msun_yr > 0.0)
        .collect();
    let mass = |r: &PairRow| r.b.as_ref().unwrap().mass_msun;
    // Above the gap: about 1e-9 to 1e-8 solar masses a year (Knigge et al. 2011).
    let above = fed
        .iter()
        .filter(|r| mass(r) > 0.36)
        .map(|r| r.transfer_msun_yr);
    let top = above.fold(0.0, f64::max);
    assert!((1e-9..1e-7).contains(&top), "{top}");
    // Below it, gravitational waves alone: about 1e-11 to 1e-10.
    let mut below: Vec<f64> = fed
        .iter()
        .filter(|r| mass(r) < 0.2 && mass(r) > 0.08)
        .map(|r| r.transfer_msun_yr)
        .collect();
    assert!(!below.is_empty());
    below.sort_by(f64::total_cmp);
    let mid = below[below.len() / 2];
    assert!((1e-11..1e-9).contains(&mid), "{mid}");
    assert!(below.iter().all(|x| *x < 1e-9));
    // The period minimum (observed near 80 minutes) and the bounce.
    let after: Vec<&PairRow> = l.rows.iter().filter(|r| r.age_myr > cv.age_myr).collect();
    let (i, p_min) = after
        .iter()
        .enumerate()
        .map(|(i, r)| (i, r.period_days))
        .fold((0, f64::MAX), |b, x| if x.1 < b.1 { x } else { b });
    assert!((0.03..0.07).contains(&p_min), "{p_min}");
    let last = after.last().unwrap();
    assert!(i < after.len() - 1 && last.period_days > p_min * 1.2);
    assert_eq!(last.b.as_ref().unwrap().phase, "brown dwarf");
    assert_eq!(last.a.phase, "white dwarf");
}

/// BX3: two white dwarfs from Algol's second episode draw together by waves.
#[test]
fn white_dwarf_pairs_spiral_in() {
    let l = two(3.0, 1.5, 0.08, 0.0, 3_000.0, &[]);
    let rows: Vec<&PairRow> = l
        .rows
        .iter()
        .filter(|r| {
            r.a.phase == "white dwarf" && r.b.as_ref().is_some_and(|b| b.phase == "white dwarf")
        })
        .collect();
    assert!(rows.len() >= 2, "no double white dwarf");
    let (first, last) = (rows[0], rows[rows.len() - 1]);
    assert!(
        last.separation_au < first.separation_au,
        "{} {}",
        first.separation_au,
        last.separation_au
    );
}

#[allow(clippy::too_many_arguments)]
fn two_with(
    m1: f64,
    m2: f64,
    a_au: f64,
    e: f64,
    to: f64,
    planets: &[PlanetIn],
    set: &PairSettings,
    seed: &str,
) -> PairLine {
    let n = Node::Pair {
        a: Box::new(Node::Star {
            address: "u:t/sys:0/star:0".into(),
            mass_msun: m1,
        }),
        b: Box::new(Node::Star {
            address: "u:t/sys:0/star:1".into(),
            mass_msun: m2,
        }),
        separation_au: a_au,
        eccentricity: e,
    };
    age_node(
        &n,
        0.02,
        to,
        planets,
        &star_set(),
        &BinaryRules::default(),
        set,
        &sse_core::draw::Seed::from_text(seed),
    )
    .unwrap()
}

#[test]
#[ignore]
fn show_deaths() {
    let still = PairSettings {
        kick_sigma_kms: 0.0,
        ..PairSettings::default()
    };
    let pl = |a: f64, host: &str, n: u32| PlanetIn {
        address: format!("u:t/sys:0/planet:{n}"),
        host: host.into(),
        semi_major_axis_au: a,
    };
    let planets = [
        pl(20.0, "u:t/sys:0/star:0", 0),
        pl(20.0, "u:t/sys:0/star:1", 1),
    ];
    for (m1, m2, a, set, seed) in [
        (10.0, 9.0, 500.0, &still, "sse4"),
        (10.0, 9.0, 500.0, &PairSettings::default(), "sse4"),
        (12.0, 8.0, 0.3, &PairSettings::default(), "sse4"),
        (12.0, 8.0, 1.0, &PairSettings::default(), "sse4"),
        (12.0, 8.0, 3.0, &PairSettings::default(), "sse4"),
        (40.0, 30.0, 2.0, &PairSettings::default(), "sse4"),
    ] {
        let l = two_with(m1, m2, a, 0.0, 60.0, &planets, set, seed);
        println!("== {m1}+{m2} at {a}");
        for e in &l.events {
            println!("  {:.3} {} {}", e.age_myr, e.kind, e.why);
        }
        let last = l.rows.last().unwrap();
        println!(
            "  last {:?} {:?} sep {} e {} apart {} lost {}",
            last.a.phase,
            last.b.as_ref().map(|b| b.phase.clone()),
            last.separation_au,
            last.eccentricity,
            last.apart,
            last.lost_msun
        );
        for p in &l.planets {
            println!(
                "  planet {} {} a {} e {}",
                p.address, p.fate, p.semi_major_axis_au, p.eccentricity
            );
        }
    }
}

fn planet(a: f64, star: u32, n: u32) -> PlanetIn {
    PlanetIn {
        address: format!("u:t/sys:0/planet:{n}"),
        host: format!("u:t/sys:0/star:{star}"),
        semi_major_axis_au: a,
    }
}

/// BX2: with no kick, a wide circular pair whose 10 solar mass star collapses
/// to a neutron star jumps just as Blaauw (1961) worked out:
/// a' = a Ma / (2 Ma - Mb), e = (Mb - Ma) / Ma. Its own planet loses more than
/// half its star's pull at once and flies off; the partner's planet is untouched.
#[test]
fn a_death_without_a_kick_jumps_as_blaauw_said() {
    let still = PairSettings {
        kick_sigma_kms: 0.0,
        ..PairSettings::default()
    };
    let l = two_with(
        10.0,
        9.0,
        500.0,
        0.0,
        30.0,
        &[planet(20.0, 0, 0), planet(20.0, 1, 1)],
        &still,
        "sse4",
    );
    let sn: Vec<_> = l.events.iter().filter(|e| e.kind == "supernova").collect();
    assert_eq!(sn.len(), 1, "{:?}", l.events);
    let n = &sn[0].numbers;
    // The neutron star's mass is the remnant rule's (`sse.remnant.from_core`).
    let r = n["remnant_mass"];
    assert!(r > 1.1 && r < 2.5, "a neutron star, not {r}");
    let (mb, ma) = (19.0, 9.0 + r);
    let want_a = 500.0 * ma / (2.0 * ma - mb);
    assert!(
        (n["separation_after_au"] / want_a - 1.0).abs() < 1e-9,
        "{n:?}"
    );
    assert!(
        (n["eccentricity_after"] - (mb - ma) / ma).abs() < 1e-9,
        "{n:?}"
    );
    let last = l.rows.last().unwrap();
    assert!(!last.apart);
    assert!((last.separation_au / want_a - 1.0).abs() < 1e-9);
    assert!(
        (last.lost_msun - (10.0 - r)).abs() < 1e-9,
        "{}",
        last.lost_msun
    );
    assert_eq!(l.planets[0].fate, "unbound");
    assert!((l.planets[0].at_myr.unwrap() - sn[0].age_myr).abs() < 1e-12);
    assert_eq!(l.planets[1].fate, "kept");
    assert_eq!(l.planets[1].semi_major_axis_au, 20.0);
    assert_eq!(l.planets[1].eccentricity, 0.0);
}

/// BX2: a massive donor stripped of its envelope burns on as a small, hot
/// helium star, then collapses; the kick (drawn from the seed) decides
/// whether the pair survives. The same seed always gives the same story;
/// across seeds some pairs hold and some come apart.
#[test]
fn a_stripped_star_explodes_and_the_kick_decides() {
    let l = two_with(
        12.0,
        8.0,
        1.0,
        0.0,
        22.0,
        &[],
        &PairSettings::default(),
        "sse4",
    );
    let kinds: Vec<_> = l.events.iter().map(|e| e.kind.as_str()).collect();
    let (st, sn) = (
        kinds
            .iter()
            .position(|k| *k == "stripped")
            .expect("stripped"),
        kinds
            .iter()
            .position(|k| *k == "supernova")
            .expect("supernova"),
    );
    assert!(st < sn, "{kinds:?}");
    let (t_st, t_sn) = (l.events[st].age_myr, l.events[sn].age_myr);
    let he: Vec<_> = l
        .rows
        .iter()
        .filter(|r| r.age_myr >= t_st && r.age_myr < t_sn)
        .collect();
    assert!(!he.is_empty());
    for r in he {
        assert_eq!(r.a.phase, "Wolf-Rayet star");
        assert!(r.a.radius_rsun < 2.0 && r.a.teff_k > 3e4, "{:?}", r.a);
    }
    assert!(l.events[st].why.contains("helium star"));
    let again = two_with(
        12.0,
        8.0,
        1.0,
        0.0,
        22.0,
        &[],
        &PairSettings::default(),
        "sse4",
    );
    assert_eq!(l, again);
    // Both outcomes of the kick: about 3 in 100 such pairs stay bound
    // (11 of 400 in a sweep), so look until each is seen, at most 400.
    let (mut held, mut parted) = (0, 0);
    for k in 0..400 {
        if held > 0 && parted > 0 {
            break;
        }
        let l = two_with(
            12.0,
            8.0,
            1.0,
            0.0,
            22.0,
            &[],
            &PairSettings::default(),
            &format!("s{k}"),
        );
        let last = l.rows.last().unwrap();
        if last.apart {
            parted += 1;
            assert!(l.events.iter().any(|e| e.kind == "unbound"));
        } else {
            held += 1;
            assert!(last.eccentricity > 0.0 && last.eccentricity < 1.0);
        }
    }
    assert!(held > 0 && parted > 0, "{held} held, {parted} parted");
}

/// BX4: prints what compact accretors do (run with --ignored --nocapture).
#[test]
#[ignore]
fn show_accretors() {
    for (m1, m2, a) in [
        (2.0, 0.4, 1.0),
        (40.0, 8.0, 2.0),
        (5.0, 2.0, 0.3),
        (4.0, 2.0, 0.5),
        (6.0, 2.5, 0.2),
        (5.0, 1.8, 1.0),
        (6.0, 2.0, 2.0),
        (7.0, 2.5, 3.0),
        (5.0, 2.2, 5.0),
    ] {
        let l = two(m1, m2, a, 0.0, 13_700.0, &[]);
        println!("== {m1} + {m2} at {a} au: {} rows", l.rows.len());
        for e in &l.events {
            println!(
                "{:9.2} {} {}",
                e.age_myr,
                e.kind,
                &e.why[..e.why.len().min(260)]
            );
        }
    }
}

/// BX4: a 5 + 2.2 solar mass pair 5 au apart. The 5 shares an envelope with
/// its companion and leaves a white dwarf close by; when the companion swells
/// it feeds the white dwarf, which saves nothing for novae at first, then burns
/// the gas steadily, then (as the flow passes the steady band) burns with a wind
/// that throws most of it away, until the donor is stripped bare. The white
/// dwarf never reaches the type Ia mass: with the transfer paced by its true
/// rate the steady window is short (Nomoto et al. 2007; Hachisu, Kato and
/// Nomoto 1999 need a heavier white dwarf or a longer steady phase). The
/// single-degenerate channel is a logged model gap (`handover/status/binaries.md`);
/// type Ia from two white dwarfs merging is tested below.
#[test]
fn a_fed_white_dwarf_flares_burns_then_blows_a_wind() {
    let l = two(5.0, 2.2, 5.0, 0.0, 13_700.0, &[]);
    let kinds: Vec<&str> = l.events.iter().map(|e| e.kind.as_str()).collect();
    for want in ["novae", "steady_burning", "wind_burning", "stripped"] {
        assert!(kinds.contains(&want), "{want} missing from {kinds:?}");
    }
    let at = |k: &str| l.events.iter().find(|e| e.kind == k).unwrap().age_myr;
    assert!(at("novae") <= at("steady_burning") && at("steady_burning") <= at("wind_burning"));
    let nova = l.events.iter().find(|e| e.kind == "novae").unwrap();
    let rec = nova.numbers["recurrence_yr"];
    assert!((10.0..1e7).contains(&rec), "{rec}");
    let mb = nova.numbers["peak_magnitude"];
    assert!((-10.0..-4.0).contains(&mb), "{mb}");
    assert_eq!(nova.numbers["kept_share"], 0.0);
    // Each kind is told once.
    assert_eq!(kinds.iter().filter(|k| **k == "novae").count(), 1);
    // Steady burning keeps the gas; the wind throws most of it away.
    let steady = l
        .events
        .iter()
        .find(|e| e.kind == "steady_burning")
        .unwrap();
    assert_eq!(steady.numbers["kept_share"], 1.0);
    let wind = l.events.iter().find(|e| e.kind == "wind_burning").unwrap();
    assert!(wind.numbers["kept_share"] < 0.5, "{:?}", wind.numbers);
    assert!(wind.numbers["transfer_msun_yr"] > steady.numbers["transfer_msun_yr"]);
    // No explosion, and the white dwarf stays well under the type Ia mass.
    assert!(!kinds.contains(&"type_ia"), "{kinds:?}");
    let ia = PairSettings::default().type_ia_msun;
    for r in &l.rows {
        for s in std::iter::once(&r.a).chain(r.b.iter()) {
            if s.phase == "white dwarf" {
                assert!(s.mass_msun < ia, "{} at {} Myr", s.mass_msun, r.age_myr);
            }
        }
    }
    // While fed, the rows say what the white dwarf does with the gas.
    assert!(l.rows.iter().any(|r| r
        .accretion
        .as_ref()
        .is_some_and(|a| a.kind == "novae" && a.recurrence_yr > 0.0)));
}

/// BX4 / remnant contact: two white dwarfs drawn together by gravitational
/// waves are torn apart at contact; past the type Ia mass the merged white
/// dwarf explodes and nothing is left, under it they merge into one. The
/// 4.5 + 2.25 pair at 0.25 au shares two envelopes and leaves 1.11 solar
/// masses of white dwarfs that touch at 532 Myr; read once with the type Ia
/// mass at its 1.38 (a merger) and once with it set just under their total
/// (the same contact explodes). Close double white dwarfs from this model top
/// out near 1.3 solar masses, so the mass is moved rather than the pair.
#[test]
fn two_white_dwarfs_merge_or_explode_by_their_total() {
    let run = |ia: f64| {
        let set = PairSettings {
            type_ia_msun: ia,
            ..PairSettings::default()
        };
        two_with(4.5, 2.25, 0.25, 0.0, 13_700.0, &[], &set, "sse4")
    };
    let kinds = |l: &PairLine| -> Vec<String> { l.events.iter().map(|e| e.kind.clone()).collect() };
    let merged = run(1.38);
    assert!(
        kinds(&merged).contains(&"merger".to_string()),
        "{:?}",
        kinds(&merged)
    );
    assert!(!kinds(&merged).contains(&"type_ia".to_string()));
    let m = merged.events.iter().find(|e| e.kind == "merger").unwrap();
    let blown = run(1.0);
    let k = kinds(&blown);
    assert!(k.contains(&"type_ia".to_string()), "{k:?}");
    let ia = blown.events.iter().find(|e| e.kind == "type_ia").unwrap();
    assert!(
        (ia.age_myr - m.age_myr).abs() < 1.0,
        "{} {}",
        ia.age_myr,
        m.age_myr
    );
    assert!(ia.numbers["total_mass"] >= 1.0 && ia.numbers["total_mass"] < 1.38);
    // Nothing is left: no star at all after the explosion.
    assert!(blown.rows.iter().all(|r| r.age_myr <= ia.age_myr + 1e-9));
}

/// BX4: a cataclysmic variable's white dwarf flares as classical novae and
/// keeps almost nothing; a black hole fed by its partner shines in X-rays no
/// brighter than its Eddington limit.
#[test]
fn novae_on_a_cataclysmic_variable_and_x_rays_from_a_black_hole() {
    let cv = two(2.0, 0.4, 1.0, 0.0, 13_700.0, &[]);
    let n = cv.events.iter().find(|e| e.kind == "novae").expect("novae");
    assert!(n.numbers["recurrence_yr"] > 1e3, "{:?}", n.numbers);
    assert_eq!(n.numbers["kept_share"], 0.0);
    let bh = two(40.0, 8.0, 2.0, 0.0, 60.0, &[]);
    let x = bh
        .events
        .iter()
        .find(|e| e.kind == "x_ray_binary")
        .expect("an X-ray binary");
    let m = x.numbers["accretor_mass"] * sse_core::sheet::M_SUN;
    let l_edd = 4.0
        * sse_core::math::PI
        * sse_core::sheet::G
        * m
        * sse_core::sheet::M_P
        * sse_core::sheet::C
        / sse_core::sheet::SIGMA_T;
    let l = x.numbers["luminosity_w"];
    assert!(l > 0.0 && l <= l_edd * (1.0 + 1e-9), "{l} against {l_edd}");
    assert!(x.numbers["kept_share"] <= 1.0);
}

/// The novae run by their blocks: a pack whose nova blocks carry other
/// numbers changes the novae of an aged pair. Twice the ignition pressure
/// gathers twice the layer and takes twice as long; a peak a magnitude
/// brighter is so in every nova; and with the steady band's floor taken to
/// zero nothing the white dwarf is fed is slow enough to go off at all.
#[test]
fn an_edit_to_a_nova_block_reaches_the_novae() {
    let base: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../packs/base-physics/pack.json"
        ))
        .unwrap(),
    )
    .unwrap();
    // Set a named number (`models`) of a formula block, wherever the pack holds
    // it, with a worked example of the edited sum (each is run on load).
    fn set(
        v: &mut serde_json::Value,
        id: &str,
        name: &str,
        to: f64,
        example: &serde_json::Value,
    ) -> usize {
        match v {
            serde_json::Value::Object(o) => {
                if o.get("id").and_then(|i| i.as_str()) == Some(id) && o.contains_key("models") {
                    o["models"][name]["value"] = to.into();
                    o["equation"]["examples"] = serde_json::json!([example]);
                    return 1;
                }
                o.values_mut().map(|v| set(v, id, name, to, example)).sum()
            }
            serde_json::Value::Array(a) => {
                a.iter_mut().map(|v| set(v, id, name, to, example)).sum()
            }
            _ => 0,
        }
    }
    let aged = |edits: &[(&str, &str, f64, serde_json::Value)]| {
        let mut pack = base.clone();
        for (id, name, to, example) in edits {
            assert_eq!(
                set(&mut pack["provides"]["formulas"], id, name, *to, example),
                1
            );
        }
        let pack = sse_pack::PackManifest::from_json(&pack.to_string()).unwrap();
        let physics = std::sync::Arc::new(sse_physics::Physics::build(
            &[pack],
            None,
            std::sync::Arc::default(),
            std::sync::Arc::default(),
        ));
        sse_physics::with(&physics, physics.constants(), || {
            two(2.0, 0.4, 1.0, 0.0, 1360.0, &[])
        })
    };
    let novae = |l: &PairLine| -> Vec<Accretion> {
        l.rows
            .iter()
            .filter_map(|r| r.accretion.clone())
            .filter(|a| a.kind == "novae")
            .collect()
    };
    let shipped = novae(&two(2.0, 0.4, 1.0, 0.0, 1360.0, &[]));
    assert!(!shipped.is_empty());
    let edited = novae(&aged(&[
        (
            "sse.star.nova_ignition",
            "Pc",
            4e18,
            serde_json::json!({"M": 1.6e30, "R": 8.5e6, "Md": 3e15, "dM": 2.4570831399966393e27, "trec": 8.190277133322131e11}),
        ),
        (
            "sse.star.nova_peak",
            "a",
            -9.3,
            serde_json::json!({"M": 1.2e30, "Mb": -7.106753358394151, "t3": 7329758.168123094, "Lp": 2.097353552689299e+31}),
        ),
    ]));
    assert_eq!(shipped.len(), edited.len());
    for (s, e) in shipped.iter().zip(&edited) {
        assert!((e.recurrence_yr / s.recurrence_yr - 2.0).abs() < 1e-9);
        assert!((e.ignition_msun / s.ignition_msun - 2.0).abs() < 1e-9);
        assert!((e.peak_magnitude - s.peak_magnitude + 1.0).abs() < 1e-9);
    }
    let none = aged(&[(
        "sse.star.white_dwarf_burning",
        "s",
        0.0,
        serde_json::json!({"M": 1.6e30, "Md": 1e14, "eta": 1, "regime": 1}),
    )]);
    assert!(novae(&none).is_empty());
}

/// BX4: the novae of a pair read between two ages: the spans with their
/// recurrence, the first few dated, and how many in all.
#[test]
fn the_novae_of_a_pair_are_read_by_date() {
    let l = two(5.0, 2.2, 5.0, 0.0, 13_700.0, &[]);
    let seed = sse_core::Seed::from_text("sse4");
    let all = novae_in(&l, 0.0, 13_700.0, &seed, 50);
    assert!(all.total > 0 && !all.spans.is_empty());
    assert_eq!(all.total, all.spans.iter().map(|s| s.count).sum::<u64>());
    assert!(all.outbursts.len() == all.total.min(50) as usize);
    // One after another, never closer than the shorter recurrence, and inside
    // one span never further apart than the longer.
    let span_of = |t: f64| {
        all.spans
            .iter()
            .position(|s| t >= s.from_myr && t <= s.to_myr)
    };
    for w in all.outbursts.windows(2) {
        let gap_yr = (w[1].age_myr - w[0].age_myr) * 1e6;
        let (lo, hi) = (
            w[0].recurrence_yr.min(w[1].recurrence_yr),
            w[0].recurrence_yr.max(w[1].recurrence_yr),
        );
        assert!(gap_yr >= lo * (1.0 - 1e-6) - 1e-3, "{gap_yr} {lo}");
        if span_of(w[0].age_myr) == span_of(w[1].age_myr) {
            assert!(gap_yr <= hi * (1.0 + 1e-6) + 1e-3, "{gap_yr} {hi}");
        }
    }
    // A window shorter than one recurrence holds at most one.
    let first = all.outbursts[0].clone();
    let win = first.recurrence_yr / 1e6 * 0.5;
    let one = novae_in(
        &l,
        first.age_myr - win / 2.0,
        first.age_myr + win / 2.0,
        &seed,
        50,
    );
    assert_eq!(one.total, 1);
    assert!((one.outbursts[0].age_myr - first.age_myr).abs() < 1e-9);
    // The same seed reads the same dates; another seed moves them.
    assert_eq!(novae_in(&l, 0.0, 13_700.0, &seed, 50), all);
    let other = novae_in(&l, 0.0, 13_700.0, &sse_core::Seed::from_text("other"), 50);
    assert_ne!(other.outbursts[0].age_myr, first.age_myr);
}

/// BX3: a dwarf fed to a white dwarf by the orbit's loss stays at its lobe.
/// Each step gives what leaves it there by the same star model the next step
/// reads, so from first contact down to the hydrogen-burning limit it never
/// comes away and the flow never stops (it once detached for about 47 Myr in
/// every 58, each time the dwarf was rebuilt at a mass 1 percent lower).
#[test]
fn a_driven_dwarf_never_comes_away_from_its_lobe() {
    let l = two(2.0, 0.4, 1.0, 0.0, 13_700.0, &[]);
    let cv = l
        .events
        .iter()
        .find(|e| e.kind == "cataclysmic-variable")
        .expect("a cataclysmic variable");
    let driven: Vec<&PairRow> = l
        .rows
        .iter()
        .filter(|r| {
            let m = r.b.as_ref().unwrap().mass_msun;
            r.age_myr > cv.age_myr + 10.0 && m < 0.3 && m > 0.09
        })
        .collect();
    assert!(driven.len() > 20, "{}", driven.len());
    for r in &driven {
        let b = r.b.as_ref().unwrap();
        assert!(
            r.transfer_msun_yr > 0.0,
            "the flow stopped at {} Myr: {r:?}",
            r.age_myr
        );
        assert!(
            (b.lobe_fill - 1.0).abs() < 1e-3,
            "fill {} at {} Myr",
            b.lobe_fill,
            r.age_myr
        );
    }
}
/// B3d: a neutron star its low-mass partner feeds after a common envelope
/// is spun up to milliseconds while the gas buries its field: a recycled
/// pulsar. Its spin never passes the period the gas pushes it towards, nor
/// the orbit at its own surface.
///
/// The first system that stays bound and recycles: most such pairs come
/// apart at the supernova kick (6 of 160 stay bound), so a pinned system
/// (10, then 47) loses its pulsar whenever the draws move.
#[test]
fn a_fed_neutron_star_is_recycled_to_milliseconds() {
    let run = |k: u32| {
        let n = Node::Pair {
            a: Box::new(Node::Star {
                address: format!("u:t/sys:{k}/star:0"),
                mass_msun: 15.0,
            }),
            b: Box::new(Node::Star {
                address: format!("u:t/sys:{k}/star:1"),
                mass_msun: 1.5,
            }),
            separation_au: 4.0,
            eccentricity: 0.0,
        };
        age_node(
            &n,
            sse_formation::hurley::Z_SUN,
            13_700.0,
            &[],
            &star_set(),
            &BinaryRules::default(),
            &PairSettings::default(),
            &sse_core::draw::Seed::from_text("sse4"),
        )
        .unwrap()
    };
    let l = (0..400)
        .map(run)
        .find(|l| {
            l.rows
                .iter()
                .any(|r| r.accretion.as_ref().is_some_and(|a| a.spin_period_s > 0.0))
        })
        .expect("a pair that stays bound and recycles in 400 systems");
    let fed: Vec<&Accretion> = l
        .rows
        .iter()
        .filter_map(|r| r.accretion.as_ref())
        .filter(|a| a.spin_period_s > 0.0)
        .collect();
    assert!(!fed.is_empty(), "{:?}", l.why);
    let (first, last) = (fed[0], fed[fed.len() - 1]);
    // Spun up from a slow old pulsar to a millisecond one; the field buried
    // to the 1e8 to 1e10 G of the recycled pulsars.
    assert!(last.spin_period_s < first.spin_period_s);
    assert!(
        last.spin_period_s > 5e-4 && last.spin_period_s < 0.03,
        "{}",
        last.spin_period_s
    );
    assert!(last.field_t > 1e3 && last.field_t < 1e6, "{}", last.field_t);
    // Never faster than an orbit at its own surface (about half a
    // millisecond for 12.4 km and 1.4 to 2 solar masses).
    assert!(fed.iter().all(|a| a.spin_period_s > 4.5e-4));
    let ev = l
        .events
        .iter()
        .find(|e| e.kind == "x_ray_binary")
        .expect("an X-ray binary event");
    assert!(ev.numbers.contains_key("spin_period_s"));
    assert!(ev.why.contains("spins it up"), "{}", ev.why);
}

/// Re-roll fault F6: the accretion torque turns over at equilibrium (Ghosh
/// and Lamb 1979). Spin relaxes towards the equilibrium period with an
/// e-folding mass of J_eq / sqrt(G M r_m), never jumping to it, and a star
/// left faster than equilibrium as the feed weakens is spun down (Tauris 2012).
#[test]
fn the_accretion_torque_turns_over_at_equilibrium() {
    let run = |p: f64, peq: f64, dm_msun: f64| {
        sse_physics::run(
            "sse.remnant.accretion_spin_up",
            &[p, 1.8e38, 2.78e30, 25_000.0, peq, dm_msun * 1.989e30],
        )
        .unwrap()[0]
    };
    // Faster than equilibrium: spun down, not held.
    let held = run(1.0e-3, 1.9e-3, 1.0e-3);
    assert!(held > 1.0e-3 && held < 1.9e-3, "{held}");
    // A tenth of a solar mass from a slow pulsar does not reach equilibrium;
    // ten times that reaches it to within a part in a thousand.
    let tenth = run(5.0, 1.9e-3, 0.1);
    assert!(tenth > 1.2 * 1.9e-3, "{tenth}");
    let whole = run(5.0, 1.9e-3, 1.0);
    assert!((whole / 1.9e-3 - 1.0).abs() < 1e-3, "{whole}");
    // Fed in many small steps or one large one, the same spin.
    let mut p = 5.0;
    for _ in 0..1000 {
        p = run(p, 1.9e-3, 1.0e-4);
    }
    assert!((p / tenth - 1.0).abs() < 1e-9, "{p} {tenth}");
}

/// Gravitational waves from a slightly lopsided crust cap an accreting
/// neutron star's spin where their torque equals the gas's (Bildsten 1998):
/// near 730 Hz at 1e-9 solar masses a year (Chakrabarty et al. 2003), and no
/// fed neutron star in a sweep of pairs spins past the cap at its own feed.
#[test]
fn gravitational_waves_cap_a_recycled_pulsars_spin() {
    let limit = |rate_msun_yr: f64| {
        sse_physics::run(
            "sse.remnant.gravitational_wave_spin_limit",
            &[
                1.8e38,
                2.78e30,
                12_400.0,
                rate_msun_yr * 1.989e30 / 3.155_76e7,
            ],
        )
        .unwrap()[0]
    };
    let p = limit(1e-9);
    assert!((1.0e-3..1.8e-3).contains(&p), "{p}");
    // Steep in spin: a hundred times the feed is only 2.5 times the spin.
    assert!((limit(1e-9) / limit(1e-7) - 2.512).abs() < 0.01);
    let mut fed = 0;
    for k in 0..12 {
        let n = Node::Pair {
            a: Box::new(Node::Star {
                address: format!("u:t/sys:{k}/star:0"),
                mass_msun: 15.0,
            }),
            b: Box::new(Node::Star {
                address: format!("u:t/sys:{k}/star:1"),
                mass_msun: 1.5,
            }),
            separation_au: 4.0,
            eccentricity: 0.0,
        };
        let l = age_node(
            &n,
            sse_formation::hurley::Z_SUN,
            13_700.0,
            &[],
            &star_set(),
            &BinaryRules::default(),
            &PairSettings::default(),
            &sse_core::draw::Seed::from_text("sse4"),
        )
        .unwrap();
        for a in l.rows.iter().filter_map(|r| r.accretion.as_ref()) {
            if a.spin_period_s <= 0.0 {
                continue;
            }
            fed += 1;
            // Never past the cap at the Eddington rate, the most it keeps.
            assert!(a.spin_period_s > 0.8e-3, "sys:{k}: {} s", a.spin_period_s);
        }
    }
    assert!(fed > 0, "no fed neutron star in the sweep");
}

/// Re-roll fault F7: a companion drawn inside a living star (a kick or the
/// orbit's losses bringing its closest approach within the star's radius) is
/// engulfed, a common envelope or a merger; the orbit never runs on inside
/// a star until the step limit stops the line. The first 100 Myr hold every
/// case (the kicked neutron star meets its companion at about 20 Myr).
#[test]
fn a_companion_inside_a_star_is_engulfed() {
    for k in 0..80 {
        let n = Node::Pair {
            a: Box::new(Node::Star {
                address: format!("u:t/sys:{k}/star:0"),
                mass_msun: 12.0,
            }),
            b: Box::new(Node::Star {
                address: format!("u:t/sys:{k}/star:1"),
                mass_msun: 1.2,
            }),
            separation_au: 3.0,
            eccentricity: 0.0,
        };
        let l = age_node(
            &n,
            sse_formation::hurley::Z_SUN,
            100.0,
            &[],
            &star_set(),
            &BinaryRules::default(),
            &PairSettings::default(),
            &sse_core::draw::Seed::from_text("sse4"),
        )
        .unwrap();
        assert!(
            !l.why.iter().any(|w| w.contains("steps were needed")),
            "sys:{k}: {:?}",
            l.why
        );
        let r_au = |r: &SideRow| r.radius_rsun * 6.957e8 / 1.495_978_707e11;
        for row in &l.rows {
            let (a, Some(b)) = (&row.a, &row.b) else {
                continue;
            };
            if row.separation_au <= 0.0 {
                continue;
            }
            let peri = row.separation_au * (1.0 - row.eccentricity);
            for s in [a, b] {
                // A star that can fill its lobe (alive, not stripped bare).
                let living = s.lobe_fill > 0.0;
                assert!(
                    !living || peri > r_au(s),
                    "sys:{k} at {} Myr: a {} star of {} solar radii holds its companion at {} au",
                    row.age_myr,
                    s.phase,
                    s.radius_rsun,
                    peri
                );
            }
        }
    }
}

/// Two remnants drawn together by gravitational waves never run on to the
/// orbit's floor: a white dwarf fills its lobe and gives steadily or is torn
/// apart, two neutron stars or black holes merge on touching, and a pair with
/// nothing alive left is not stepped at a dead star's main-sequence pace.
#[test]
fn remnants_drawn_together_meet_their_end() {
    // Two black holes drawn together by the waves until they touch (not a
    // star swallowing its companion before either collapses).
    let two_holes_merge = |e: &crate::epoch::TimeEvent| {
        e.kind == "merger"
            && e.why.contains("last chirp")
            && e.why.matches("black hole").count() >= 3
    };
    let pair = |k: u32, m1: f64, m2: f64, a: f64| {
        let n = Node::Pair {
            a: Box::new(Node::Star {
                address: format!("u:t/sys:{k}/star:0"),
                mass_msun: m1,
            }),
            b: Box::new(Node::Star {
                address: format!("u:t/sys:{k}/star:1"),
                mass_msun: m2,
            }),
            separation_au: a,
            eccentricity: 0.0,
        };
        age_node(
            &n,
            sse_formation::hurley::Z_SUN,
            13_700.0,
            &[],
            &star_set(),
            &BinaryRules::default(),
            &PairSettings::default(),
            &sse_core::draw::Seed::from_text("sse4"),
        )
        .unwrap()
    };
    let lines = [
        ("two white dwarfs", two(3.0, 1.5, 0.08, 0.0, 13_700.0, &[])),
        // The first system whose white dwarf gives steadily to its neutron
        // star (an ultracompact X-ray binary); most part at the kick.
        (
            "a white dwarf and a neutron star",
            (0..400)
                .map(|k| pair(k, 12.0, 1.2, 3.0))
                .find(|l| {
                    l.events
                        .iter()
                        .any(|e| e.kind == "ultracompact-x-ray-binary")
                })
                .expect("an ultracompact X-ray binary in 400 systems"),
        ),
        // The first system whose two black holes stay bound and merge (a
        // kick or the winds can part them first).
        (
            "two black holes",
            (0..400)
                .map(|k| pair(k, 25.0, 22.0, 3.0))
                .find(|l| l.events.iter().any(two_holes_merge))
                .expect("two black holes that merge in 400 systems"),
        ),
        (
            "a neutron star and a black hole flung apart",
            pair(6, 20.0, 15.0, 2.0),
        ),
    ];
    let au = 6.957e8 / 1.495_978_707e11;
    for (what, l) in &lines {
        assert!(
            !l.why.iter().any(|w| w.contains("steps were needed")),
            "{what}: {:?}",
            l.why
        );
        assert_eq!(l.rows.last().unwrap().age_myr, 13_700.0, "{what}");
        for r in &l.rows {
            let Some(b) = &r.b else { continue };
            let dead = |p: &str| matches!(p, "white dwarf" | "neutron star" | "black hole");
            if r.separation_au <= 0.0 || !dead(&r.a.phase) || !dead(&b.phase) {
                continue;
            }
            let peri = r.separation_au * (1.0 - r.eccentricity);
            assert!(
                peri > (r.a.radius_rsun + b.radius_rsun) * au,
                "{what} at {} Myr: {} au between a {} and a {}",
                r.age_myr,
                peri,
                r.a.phase,
                b.phase
            );
        }
    }
    let kinds =
        |i: usize| -> Vec<&str> { lines[i].1.events.iter().map(|e| e.kind.as_str()).collect() };
    assert!(kinds(0).contains(&"merger"), "{:?}", kinds(0));
    assert!(
        kinds(1).contains(&"ultracompact-x-ray-binary"),
        "{:?}",
        kinds(1)
    );
    // The two holes become one that carries both masses; how heavy each
    // hole is depends on the drawn winds and kicks, so the check is against
    // the merger's own total.
    let bh = lines[2].1.rows.last().unwrap();
    let total = lines[2]
        .1
        .events
        .iter()
        .find(|e| two_holes_merge(e))
        .and_then(|e| e.numbers.get("total_mass").copied())
        .expect("the merger names its total");
    assert!(
        bh.b.is_none() && bh.a.phase == "black hole" && (bh.a.mass_msun / total - 1.0).abs() < 1e-9,
        "{bh:?} from {total} solar masses"
    );
}

/// BX-reach: a brown dwarf feeding a neutron star after the period bounce
/// gives from its whole (degenerate) mass, so the feed runs to the end of
/// the line instead of creeping at 1e-8 solar masses a step until the step
/// limit stops it (it stopped at 11961 Myr before).
///
/// The first system whose donor becomes a brown dwarf (a few in a hundred
/// reach this channel; the rest part at the kick or end as white dwarfs).
#[test]
fn a_brown_dwarf_feed_runs_to_the_end_of_the_line() {
    let run = |sys: u32| {
        let n = Node::Pair {
            a: Box::new(Node::Star {
                address: format!("u:t/sys:{sys}/star:0"),
                mass_msun: 12.0,
            }),
            b: Box::new(Node::Star {
                address: format!("u:t/sys:{sys}/star:1"),
                mass_msun: 1.2,
            }),
            separation_au: 3.0,
            eccentricity: 0.0,
        };
        age_node(
            &n,
            sse_formation::hurley::Z_SUN,
            13_700.0,
            &[],
            &star_set(),
            &BinaryRules::default(),
            &PairSettings::default(),
            &sse_core::draw::Seed::from_text("sse4"),
        )
        .unwrap()
    };
    let l = (0..200)
        .map(run)
        .find(|l| {
            l.rows
                .iter()
                .any(|r| r.b.as_ref().is_some_and(|d| d.phase == "brown dwarf"))
        })
        .expect("a pair whose donor becomes a brown dwarf");
    assert!(
        !l.why.iter().any(|w| w.contains("steps were needed")),
        "{:?}",
        l.why
    );
    let last = l.rows.last().unwrap();
    assert_eq!(last.age_myr, 13_700.0);
    let donor = last.b.as_ref().unwrap();
    assert_eq!(donor.phase, "brown dwarf");
    // Still giving, slowly, as gravitational waves shrink the orbit.
    assert!(
        donor.mass_msun < 0.032 && donor.mass_msun > 0.001,
        "{}",
        donor.mass_msun
    );
}

/// A donor's rate follows the star: each step is paced by what the donor
/// would give, so a capped step is followed by a shorter one. (Paced by the
/// rate the capped step let through, the rate froze at its first step's
/// value: this subgiant gave 1.5e-7 M☉/yr from first touch to its last
/// envelope, while it swelled to nine times its Roche lobe.)
#[test]
fn a_donor_gives_as_fast_as_it_overfills() {
    let l = two(5.0, 2.2, 5.0, 0.0, 900.0, &[]);
    let fed: Vec<&PairRow> = l
        .rows
        .iter()
        .filter(|r| r.donor.as_deref() == Some("u:t/sys:0/star:1") && r.transfer_msun_yr > 0.0)
        .collect();
    assert!(fed.len() > 10, "{}", fed.len());
    let rates: Vec<f64> = fed.iter().map(|r| r.transfer_msun_yr).collect();
    let hi = rates.iter().copied().fold(0.0, f64::max);
    let fill = fed
        .iter()
        .map(|r| r.b.as_ref().map_or(0.0, |b| b.lobe_fill))
        .fold(0.0, f64::max);
    // The 2 M☉ subgiant gives on its thermal timescale, about 1e-6 to 1e-5
    // M☉/yr at its height, and the flow keeps it within a few times its lobe.
    assert!(hi > 1e-6 && hi < 1e-4, "{hi}");
    assert!(fill < 6.0, "fill {fill}");
    // Its rate rises and falls with it rather than holding one value.
    let lo_late = fed.last().unwrap().transfer_msun_yr;
    assert!(hi > 10.0 * lo_late, "{hi} then {lo_late}");
}

/// Claeys et al. 2014, table 2: the limit of 1.0 onto a white dwarf is for main-sequence
/// donors below 0.7 solar masses only. A Sun-like star at 2.3 times its white
/// dwarf's mass pours its gas over steadily instead of swallowing it: a rush on
/// its thermal timescale until the masses even out, then an ordinary
/// cataclysmic variable. The orbit never runs away under the rush: a donor whose
/// lobe shrinks faster than it does is not held at its lobe, and one that is
/// catching its lobe up is stepped by what it would give.
#[test]
fn a_heavier_star_feeds_its_white_dwarf_steadily() {
    let l = two(2.0, 1.0, 1.0, 0.0, 13_700.0, &[]);
    let cv = l
        .events
        .iter()
        .find(|e| e.kind == "cataclysmic-variable")
        .expect("a cataclysmic variable");
    assert!(cv.numbers["mass_ratio"] > 2.0, "{:?}", cv.numbers);
    assert_eq!(cv.numbers["critical_ratio"], 3.0);
    let fed: Vec<&PairRow> = l
        .rows
        .iter()
        .filter(|r| r.age_myr > cv.age_myr && r.transfer_msun_yr > 0.0)
        .collect();
    // It is never more than twice its lobe, nor the orbit under an hour's.
    for r in &fed {
        let b = r.b.as_ref().unwrap();
        assert!(b.lobe_fill < 2.0, "{} {}", r.age_myr, b.lobe_fill);
        assert!(
            r.period_days * 24.0 > 0.8,
            "{} {}",
            r.age_myr,
            r.period_days
        );
    }
    // The rush: the masses even out soon after they touch.
    let even = fed
        .iter()
        .find(|r| r.b.as_ref().unwrap().mass_msun < r.a.mass_msun)
        .expect("the masses even out");
    assert!(even.age_myr - cv.age_myr < 200.0, "{}", even.age_myr);
    // Then the slow feed, held at its lobe, to the end of the line.
    let last = l.rows.last().unwrap();
    assert_eq!(last.age_myr, 13_700.0);
    assert!(last.transfer_msun_yr < 1e-9);
    assert!((last.b.as_ref().unwrap().lobe_fill - 1.0).abs() < 0.01);
}

/// A pair whose heavy star dies young is stepped by what is left alive: the
/// black hole's six million year main sequence no longer sets the pace for its
/// companion's whole life (30 + 3 solar masses took over twenty thousand
/// steps, and one with a smaller star hit the step limit before its end).
#[test]
fn a_dead_star_does_not_pace_its_living_companion() {
    let set = PairSettings {
        max_steps: 5_000,
        ..PairSettings::default()
    };
    let l = two_with(30.0, 3.0, 4.0, 0.0, 13_700.0, &[], &set, "sse4");
    assert_eq!(l.rows.last().unwrap().age_myr, 13_700.0, "{:?}", l.why);
    assert!(l.events.iter().any(|e| e.kind == "x_ray_binary"));
}

/// Longer steps still land on the moment of contact: the date a braking star
/// meets its lobe, and what happens there, hold when every step is cut to a
/// quarter.
#[test]
fn contact_comes_when_finer_steps_say_it_does() {
    let coarse = PairSettings::default();
    let fine = PairSettings {
        radius_step: coarse.radius_step / 4.0,
        transfer_step: coarse.transfer_step / 4.0,
        main_sequence_steps: coarse.main_sequence_steps * 4,
        contact_step: coarse.contact_step / 4.0,
        ..PairSettings::default()
    };
    let at = |set: &PairSettings| {
        let l = two_with(2.0, 1.0, 1.0, 0.0, 3_000.0, &[], set, "sse4");
        let cv = l
            .events
            .iter()
            .find(|e| e.kind == "cataclysmic-variable")
            .expect("a cataclysmic variable");
        let first = l
            .rows
            .iter()
            .find(|r| r.age_myr >= cv.age_myr)
            .and_then(|r| r.b.as_ref())
            .expect("a donor row");
        // It touches its lobe; it does not arrive far past it.
        assert!(first.lobe_fill < 1.01, "{}", first.lobe_fill);
        cv.age_myr
    };
    let (a, b) = (at(&coarse), at(&fine));
    assert!((a / b - 1.0).abs() < 0.02, "{a} against {b}");
}
