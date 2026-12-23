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
    let of = |n: u32| armed.iter().filter(|a| a.count == n).count();
    assert!(of(2) > 0 && of(2) + of(3) > armed.len() / 2 && of(2) < armed.len());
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
