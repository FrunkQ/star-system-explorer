//! GA1 checks: every galaxy's arms come from its own disc.

use crate::arms::Arms;
use crate::envelope::{EnvelopeParams, GalaxyEnvelope, Place};
use crate::galaxy::{Galaxy, Morphology};
use crate::rings::Disc;
use sse_core::math as m;
use sse_core::{Address, Seed};

fn env<'a>(g: &'a Galaxy, d: &'a Disc, params: EnvelopeParams) -> GalaxyEnvelope<'a> {
    GalaxyEnvelope {
        galaxy: g,
        disc: d,
        params,
        seed: Seed::from_text("ga1"),
        address: Address::universe("ga1").unwrap(),
        remains: Default::default(),
        texture: Default::default(),
        arms: Default::default(),
    }
}

fn now(g: &Galaxy, d: &Disc, params: EnvelopeParams) -> Arms {
    env(g, d, params).arm_history().at(g.now.t_gyr)
}

#[test]
fn galaxies_of_one_web_differ_in_their_arms() {
    let w = crate::gh3_tests::world();
    let hs = crate::gh3_tests::haloes(&w, "ga1");
    let bins = hs.bin_table();
    let mut haloes = vec![];
    for i in 0..8u32 {
        let cell = [i & 1, (i >> 1) & 1, i >> 2];
        haloes.extend(hs.cell_above_full(cell.map(|x| x as _), &bins, 3.0e11));
    }
    haloes.truncate(36);
    // A few small ones, too light to make arms.
    haloes.extend((0..4).map(|i| hs.median(3.0e10 * f64::from(i + 1), &format!("small{i}"))));
    let gp = crate::galaxy::GalaxyParams::default();
    let mut seen = vec![];
    for h in &haloes {
        let fed = crate::feed::evolve_fed(
            &w.c,
            &hs,
            &gp,
            &Default::default(),
            &Default::default(),
            h,
            &[],
        );
        let g = fed.unwrap().galaxy;
        let at: Address = h.address.parse().unwrap();
        let d = crate::rings::evolve(&g, &gp, &Default::default(), Seed::from_text("ga1"), &at);
        let a = now(&g, &d, EnvelopeParams::default());
        println!(
            "{:?} gas {:.1e} stars {:.1e}: {} arms, pitch {:.0} deg, contrast {:.2}",
            g.morphology,
            g.now.gas,
            g.now.stars,
            a.count,
            m::atan2(a.tan_pitch, 1.0) * 180.0 / m::PI,
            a.contrast
        );
        seen.push((g.morphology, a));
    }
    let least = EnvelopeParams::default().arm_least;
    let armed: Vec<&Arms> = seen
        .iter()
        .map(|s| &s.1)
        .filter(|a| a.contrast >= least)
        .collect();
    // About a third to four fifths of galaxies this size are spirals.
    assert!(
        armed.len() * 4 > seen.len() && armed.len() < seen.len(),
        "{} of {} have arms",
        armed.len(),
        seen.len()
    );
    // Not one pattern for all: more than one number of arms, two the commonest
    // or next to it (Smith et al. 2026 find 60 to 70% with two and 15 to 20%
    // with three, doi:10.3847/1538-4357/ae7d22), and real spread in strength.
    // Fewer here, two in five or more: every one of these discs is barred, and
    // a bar's own two arms are not worked out yet (fudge row GA1-bar-arms).
    let of = |n: u32| armed.iter().filter(|a| a.count == n).count();
    assert!(of(2) > 0 && 5 * (of(2) + of(3)) >= 2 * armed.len() && of(2) < armed.len());
    let strong = armed.iter().map(|a| a.contrast).fold(0.0, f64::max);
    let weak = armed.iter().map(|a| a.contrast).fold(1.0, f64::min);
    assert!(strong - weak > 0.2, "contrast {weak} to {strong}");
    // Open spirals: the brightest nearby ones run from about 10 to 35 degrees
    // (Yu and Ho 2020, doi:10.3847/1538-4357/abac5b).
    for a in &armed {
        assert!(
            (0.17..0.75).contains(&a.tan_pitch),
            "tan pitch {}",
            a.tan_pitch
        );
    }
    for (kind, a) in &seen {
        if matches!(
            kind,
            Morphology::Elliptical | Morphology::Irregular | Morphology::Dwarf
        ) {
            assert!(a.contrast < least, "{kind:?} with arms {}", a.contrast);
        }
    }
}

#[test]
fn a_disc_with_no_cold_gas_or_restless_stars_has_no_arms() {
    let (c, w) = crate::g3_tests::world();
    let (g, d) = crate::g3_tests::milky_way_like(&c, &w);
    let whole = now(&g, &d, EnvelopeParams::default());
    assert!(whole.contrast > 0.1, "{}", whole.contrast);
    // The galaxy's gas gone and no stars being born, its rings none the wiser.
    let mut dry = g.clone();
    dry.growth = g.growth.as_ref().map(|x| std::sync::Arc::new(x.dry()));
    let a = now(&dry, &d, EnvelopeParams::default());
    assert!(a.contrast < 0.01, "dry disc's arms {}", a.contrast);
    // Every star stirred up into the thick disc.
    let hot = EnvelopeParams {
        thick_share: 1.0,
        ..Default::default()
    };
    let a = now(&g, &d, hot);
    assert!(
        a.contrast < 0.5 * whole.contrast,
        "hot disc's arms {}",
        a.contrast
    );
    // None asked for.
    let none = EnvelopeParams {
        arm_scale: 0.0,
        ..Default::default()
    };
    let e = env(&g, &d, none);
    let p = Place {
        r_kpc: 5.0,
        phi: 1.0,
        z_pc: 0.0,
        t_gyr: 13.0,
    };
    assert_eq!(e.arm(&p), 1.0);
}

/// A galaxy one companion passed, `t` Gyr old, at `r` kpc and `v` km/s, with
/// `m` solar masses and going round the disc's way by `prograde`.
fn passed(g: &Galaxy, t: f64, m: f64, r: f64, v: f64, prograde: f64) -> Galaxy {
    let fate = serde_json::json!({
        "address": "it", "t_gyr": t, "pos_kpc": [r, 0.0, 0.0], "vel_kpc_gyr": [0.0, v, 0.0], "r_kpc": r,
        "dark_kept": 1.0, "stars_kept": 1.0, "heat": 0.0, "quench_gyr": null, "merged_gyr": null,
        "disrupted_gyr": null, "pericentres": 1, "peri_kpc": r, "apo_kpc": r, "disc_passes": 0,
        "step_gyr": 0.01, "steps": 1, "labels": [], "track": [], "kept": [],
        "passes": [{"t_gyr": t, "disc": false, "r_kpc": r, "big_r_kpc": r, "speed_kms": v, "vz_kms": 0.0,
            "prograde": prograde, "bound_msun": m, "v_c_kms": 200.0, "host_inside_msun": 1.0e11,
            "disc_msun": 1.0e10, "disc_kpc": 3.0, "inner_share": 0.0, "slowness": 0.0}],
    });
    let mut out = g.clone();
    out.assembled = Some(crate::feed::Assembled {
        satellites: vec![crate::remains::Satellite {
            from: "it".into(),
            fate: serde_json::from_value(fate).unwrap(),
            births: vec![],
            infall_msun: m,
            half_kpc: 1.0,
            own: None,
        }],
        ..Default::default()
    });
    out
}

#[test]
fn a_pass_raises_two_arms_that_wind_up_and_fade() {
    let (c, w) = crate::g3_tests::world();
    let (g, d) = crate::g3_tests::milky_way_like(&c, &w);
    let own = env(&g, &d, EnvelopeParams::default());
    let own = own.arm_history();
    // A companion of about a third of the galaxy's mass, at the disc's edge.
    let (t0, r, v) = (10.0, 30.0, 400.0);
    let arms = |m: f64, r: f64, v: f64, way: f64| {
        let g = passed(&g, t0, m, r, v, way);
        env(&g, &d, EnvelopeParams::default()).arm_history().clone()
    };
    let hit = arms(1.0e11, r, v, 1.0);
    let dates: Vec<f64> = (0..400).map(|i| t0 - 1.0 + 0.01 * f64::from(i)).collect();
    // Nothing reaches back before it, and in the end nothing is left.
    for t in dates.iter().filter(|t| **t <= t0) {
        assert_eq!(hit.contrast(*t), own.contrast(*t));
    }
    let far = t0 + 3.7;
    assert!((hit.contrast(far) - own.contrast(far)).abs() < 0.02);
    // In between two strong arms, soon after it, and no jump on the way.
    let gain = |h: &crate::arms::ArmHistory, t: f64| h.contrast(t) - own.contrast(t);
    let peak = |h: &crate::arms::ArmHistory| -> (f64, f64) {
        dates.iter().fold((0.0, 0.0), |b, t| {
            let x = gain(h, *t);
            if x > b.1 {
                (*t, x)
            } else {
                b
            }
        })
    };
    let (at, most) = peak(&hit);
    println!(
        "own {:.2}, gains {most:.2} at {:.2} Gyr after",
        own.contrast(at),
        at - t0
    );
    assert!((0.05..1.0).contains(&(at - t0)) && most > 0.3);
    assert_eq!(hit.at(at).count, 2);
    for t in dates.windows(2) {
        let step = (hit.contrast(t[1]) - hit.contrast(t[0])).abs();
        assert!(step < 0.12, "{step} at {}", t[1]);
    }
    // Drawn, it is the disc's own arms and the two raised ones, each at its
    // own strength.
    let sets = hit.sets(t0 + 1.0, 0.01);
    assert_eq!(sets.len(), 2);
    assert_eq!((sets[0].count, sets[1].count), (own.at(t0 + 1.0).count, 2));
    let sum: f64 = sets.iter().map(|a| a.contrast).sum();
    assert!((sum - hit.contrast(t0 + 1.0)).abs() < 1.0e-12);
    assert_eq!(hit.sets(t0, 0.01).len(), 1);
    // They wind up as they fade.
    let raised = |t: f64| {
        let sets = hit.around(t);
        assert!(sets.iter().map(|(w, a)| w * a.contrast).sum::<f64>() <= 1.0 + 1.0e-12);
        sets[2].1
    };
    assert!(raised(t0 + 1.5).tan_pitch < 0.6 * raised(t0 + 0.3).tan_pitch);
    // As a shape they turn more slowly than the stars, and the picture's own
    // turning goes with them while they are the stronger, and with the disc
    // before the pass.
    let slip = raised(t0 + 0.6).behind - raised(t0 + 0.3).behind;
    let disc = hit.turned(t0 + 0.6) - hit.turned(t0 + 0.3);
    println!("the disc turns {disc:.2} and leaves them {slip:.2} behind");
    assert!(slip > 0.5 * disc && slip < 0.9 * disc);
    let speed = |h: &crate::arms::ArmHistory, t: f64| {
        let rows = h.turns(&g.now);
        assert_eq!(rows.last().unwrap()[1], 0.0);
        let i = rows.partition_point(|r| r[0] < t);
        (rows[i][1] - rows[i - 1][1]) / (rows[i][0] - rows[i - 1][0])
    };
    assert!((speed(&hit, t0 - 0.3) / speed(own, t0 - 0.3) - 1.0).abs() < 0.03);
    assert!(speed(&hit, t0 + 0.3) < 0.6 * speed(own, t0 + 0.3));
    // Lighter, further off, faster, over the poles or the other way round:
    // each leaves less.
    let less = [
        arms(2.0e10, r, v, 1.0),
        arms(1.0e11, 2.0 * r, v, 1.0),
        arms(1.0e11, r, 3.0 * v, 1.0),
        arms(1.0e11, r, v, 0.0),
        arms(1.0e11, r, v, -1.0),
    ]
    .map(|h| peak(&h).1);
    println!("lighter, further, faster, over the poles, backwards: {less:.2?}");
    assert!(less.iter().all(|x| *x < most));
    assert_eq!(less[4], 0.0);
}

/// The block's arms against the N-body discs it was fitted to (Oh, Kim and Lee
/// 2015, table 1): strength S of the pass, and the arms' pull F at its most.
#[test]
fn raised_arms_are_as_strong_as_in_n_body_discs() {
    let law = sse_physics::law("sse.galaxy.pass_arms").unwrap();
    // Their galaxy: how fast it turns 2.2 scale lengths out, radians a second,
    // and the disc's own share of the pull there.
    let (rate, share) = (292.0e3 / (7.48 * 1000.0 * sse_core::sheet::PC), 0.187);
    let gyr = 1.0e9 * sse_core::sheet::YR_JULIAN;
    for (s, f) in [
        (0.248, 0.173),
        (0.166, 0.108),
        (0.121, 0.066),
        (0.134, 0.111),
        (0.091, 0.061),
        (0.065, 0.039),
    ] {
        let mut most = (0.0, 0.0);
        for i in 1..200 {
            let t = 0.01 * f64::from(i);
            let out = law.run_vec(&[s, t * gyr, rate, 1.4 * rate]).unwrap();
            let x = out[0].min(1.0 - 1.0e-12);
            // The gas's answer taken off again.
            let stars = m::ln((1.0 + x) / (1.0 - x)) / 7.0;
            if stars > most.1 {
                most = (t, stars);
            }
        }
        assert!((0.3..=0.6).contains(&most.0), "at {} Gyr", most.0);
        let off = most.1 * share / f;
        assert!((0.75..1.35).contains(&off), "S {s}: {off} of theirs");
    }
}

#[test]
#[ignore]
fn pick_report() {
    let (c, w) = crate::g3_tests::world();
    for s in [
        "b", "a", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m", "n", "o", "p", "q", "r",
        "s", "t", "u", "v", "w", "x", "y", "z",
    ] {
        let g = crate::g3_tests::grid_seeded(&c, &w, 12.0, 12.0, 1.0, s)
            .remove(0)
            .1;
        let d = crate::rings::evolve(
            &g,
            &Default::default(),
            &Default::default(),
            Seed::from_text("g3"),
            &Address::universe("g3").unwrap(),
        );
        let a = now(&g, &d, EnvelopeParams::default());
        println!(
            "{s} disc {:.2} bulge {:.2} stars {:.1e} gas {:.1e} sfr {:.2} arms {} {:.2}",
            g.now.disc_kpc,
            g.now.bulge / g.now.stars,
            g.now.stars,
            g.now.gas,
            g.now.sfr,
            a.count,
            a.contrast
        );
    }
}
