//! GW2: the quick estimate against the full working, on catalogued haloes
//! (`cargo test -p sse-cosmos gw2_report -- --ignored --nocapture`).

use crate::cosmology::Cosmology;
use crate::estimate::{Estimates, Shares};
use crate::galaxy::evolve;
use crate::haloes::{Halo, Haloes};
use crate::scenario::{base_cosmology_pack, CosmologyPack};
use crate::web::Web;
use sse_core::math as m;
use sse_core::{Address, Seed};

fn with<R>(f: impl FnOnce(&Haloes, &CosmologyPack) -> R) -> R {
    let cp = CosmologyPack::from_packs(&[base_cosmology_pack()]).unwrap();
    let c = Cosmology::new(cp.params.clone());
    let (seed, root) = (Seed::from_text("gw2"), Address::universe("gw2").unwrap());
    let w = Web::new(&c, cp.web.clone(), &seed, &root).unwrap();
    let hs = Haloes {
        cosmo: &c,
        web: &w,
        params: cp.haloes.clone(),
        seed,
        universe: root,
    };
    f(&hs, &cp)
}

/// Catalogued haloes with their mergers, `each` a half dex, from far cells.
fn sample(hs: &Haloes, each: usize) -> Vec<Vec<Halo>> {
    let mut bins: Vec<Vec<Halo>> = vec![vec![]; 8];
    for i in 0..40 {
        for h in hs.cell([20 + 3 * i, 7 * (i % 5), -11 + i]).haloes {
            let k = ((m::log10(h.mass) - 10.0) / 0.5) as usize;
            if k < bins.len() && bins[k].len() < each {
                bins[k].push(h);
            }
        }
    }
    bins
}

fn quantile(v: &[f64], q: f64) -> f64 {
    let mut v = v.to_vec();
    v.sort_by(f64::total_cmp);
    v[((v.len() - 1) as f64 * q) as usize]
}

/// How far the estimate is off a galaxy's own full working, decades: its
/// stars, and its star formation, now and at half the universe's age.
#[test]
fn an_estimate_is_near_the_full_working() {
    with(|hs, cp| {
        let c = hs.cosmo;
        let es = Estimates::new(hs, &cp.galaxy, 1.0e10, cp.haloes.max_mass);
        for bin in sample(hs, 12).iter().filter(|b| b.len() == 12) {
            for past in [1.0, 0.5] {
                let (mut stars, mut sfr) = (vec![], vec![]);
                for h in bin {
                    let g = evolve(c, &cp.galaxy, h);
                    let s = crate::feed::state_at(&g, past * c.p.now_gyr);
                    let half = 1.0 / (1.0 + h.z_half);
                    let e = es.at(h.mass, half, h.spin, 1.0 / (1.0 + s.z));
                    let off = |e: f64, f: f64| (m::log10(e * s.halo) - m::log10(f)).abs();
                    stars.push(off(e.stars, s.stars));
                    sfr.push(off(e.sfr, s.sfr));
                }
                let (a, b) = (quantile(&stars, 0.7), quantile(&sfr, 0.7));
                println!("{:.1e} at {past}: stars {a:.3}, making {b:.3}", bin[0].mass);
                // The smallest galaxies made most of their stars in a few early
                // meetings, and an estimate cannot know which each one had.
                let least = if bin[0].mass < 1.0e11 { 0.25 } else { 0.15 };
                assert!(
                    a < least && b < 0.2,
                    "{:.1e} at {past}: {a} {b}",
                    bin[0].mass
                );
            }
        }
    });
}

/// Beyond the grid it reads the grid's edge, and before the first galaxy
/// there is nothing.
#[test]
fn an_estimate_never_runs_off_its_grid() {
    with(|hs, cp| {
        let (now, spin) = (1.0, hs.params.spin_median);
        let es = Estimates::new(hs, &cp.galaxy, 1.0e11, 1.0e12);
        assert_eq!(es.at(1.0e8, 0.3, spin, now), es.at(1.0e11, 0.3, spin, now));
        assert_eq!(
            es.at(1.0e12, 0.97, spin, now),
            es.at(1.0e12, 9.0, spin, now)
        );
        assert_eq!(
            es.at(1.0e12, 0.0, spin, now),
            es.at(1.0e12, -1.0, spin, now)
        );
        assert_eq!(es.at(1.0e12, 0.5, spin, 0.0), Shares::default());
        // Older for its mass: more stars, and fewer being made for each.
        let (old, young) = (
            es.at(1.0e11, 0.27, spin, now),
            es.at(1.0e11, 0.55, spin, now),
        );
        assert!(old.stars > young.stars);
        assert!(old.sfr / old.stars < young.sfr / young.stars);
        // Turning faster, its gas lies thinner and more of it is left.
        let (slow, fast) = (es.at(1.0e11, 0.5, 0.02, now), es.at(1.0e11, 0.5, 0.06, now));
        assert!(slow.gas < 0.7 * fast.gas, "{slow:?} {fast:?}");
    });
}
