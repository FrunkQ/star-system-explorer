//! The fixed Milky Way: its place, its surroundings and its past, the same
//! in every universe.

use crate::assembly::{tree, Level};
use crate::cosmology::Cosmology;
use crate::haloes::Haloes;
use crate::home::{choose, halo_at};
use crate::scenario::{base_cosmology_pack, CosmologyPack};
use crate::web::{sym3_eigenvalues, Cache, Web, WebParams};
use sse_core::{Address, Seed};

fn with_haloes<R>(seed: &str, f: impl FnOnce(&Haloes, &CosmologyPack, &Cosmology) -> R) -> R {
    let cp = CosmologyPack::from_packs(&[base_cosmology_pack()]).unwrap();
    let c = Cosmology::new(cp.params.clone());
    let u = Address::universe(seed).unwrap();
    let few = WebParams {
        octaves: 4,
        ..cp.web.clone()
    };
    let web = Web::new(&c, few, &Seed::from_text(seed), &u).unwrap();
    let hs = Haloes {
        cosmo: &c,
        web: &web,
        params: cp.haloes.clone(),
        seed: Seed::from_text(seed),
        universe: u,
    };
    f(&hs, &cp, &c)
}

const SEEDS: [&str; 6] = ["g3", "gz12c", "alpha", "beta", "h2", "z7"];

/// One address, one mass, one place in every universe, and the web round it
/// as measured: Libeskind et al. 2015's shear, and so the same matter to
/// share out. A few hundred Mpc off, the universe is as it was drawn.
#[test]
fn every_universe_has_the_milky_way_where_it_was_measured() {
    for seed in SEEDS {
        with_haloes(seed, |hs, cp, c| {
            let h = choose(hs, &cp.galaxy, &cp.home, c.age_gyr()).unwrap();
            assert!(h.fixed);
            assert_eq!(
                h.halo.address,
                format!("u:{seed}/cell:0.0.0/halo:milky-way")
            );
            assert_eq!(h.halo.mass, 1.08e12);
            assert_eq!(
                halo_at(hs, &h.halo.address).unwrap(),
                (h.halo.clone(), h.cell)
            );
            let seen = cp.web.measured.as_ref().unwrap();
            let mut cache = Cache::default();
            let mut pull = sym3_eigenvalues(hs.web.tidal(&mut cache, seen.at_mpc, 3));
            pull.sort_by(|a, b| b.total_cmp(a));
            for (p, s) in pull.iter().zip(seen.shear) {
                assert!((p * c.growing(1.0) - s).abs() < 1e-3, "{seed}: {pull:?}");
            }
            let cell = hs.cell(h.cell);
            assert!((cell.mass / 8.5e12 - 1.0).abs() < 0.01, "{:e}", cell.mass);
            assert!(cell.halo_mass < cell.mass);
            let plain = WebParams {
                measured: None,
                ..hs.web.params.clone()
            };
            let plain = Web::new(c, plain, &hs.seed, &hs.universe).unwrap();
            let far = [400.0, -300.0, 250.0];
            let mut other = Cache::default();
            let (a, b) = (
                hs.web.delta0(&mut cache, far, 3),
                plain.delta0(&mut other, far, 3),
            );
            assert_eq!(a, b);
        });
    }
}

/// The measured surroundings are ones the cosmology often draws, so holding
/// a universe to them strains nothing: the squared change to the draws, in
/// their own spreads, is about one for each thing held from the draw itself
/// and one more from the measurement.
#[test]
fn the_measured_pull_is_an_ordinary_one() {
    let change = |seed: &str| {
        with_haloes(seed, |hs, _, _| {
            hs.web.nudges.values().map(|x| x * x).sum::<f64>()
        })
    };
    let mean = SEEDS.iter().map(|s| change(s)).sum::<f64>() / SEEDS.len() as f64;
    println!("mean squared change {mean:.1}");
    assert!((3.5..21.0).contains(&mean), "{mean}");
}

/// The Milky Way as measured, in every universe: its disc's scale length
/// 2.6 +- 0.5 kpc and its stars 5 +- 1 x 10^10 Msun (Bland-Hawthorn and
/// Gerhard 2016), 1.65 +- 0.19 a year made now (Licquia and Newman 2015), half its mass by z 1.5
/// (Kruijssen et al. 2019), its five known arrivals and nothing greater since
/// z 4, quiet for 9 Gyr, and a bigger neighbour bound to it 0.76 Mpc off.
#[test]
fn the_milky_way_has_its_own_past() {
    for seed in SEEDS {
        with_haloes(seed, |hs, cp, c| {
            let h = choose(hs, &cp.galaxy, &cp.home, c.age_gyr()).unwrap().halo;
            let (op, rp) = (Default::default(), Default::default());
            let fed = crate::feed::evolve_fed(c, hs, &cp.galaxy, &op, &rp, &h, &[]);
            let now = fed.unwrap().galaxy.now;
            println!(
                "{seed}: disc {:.2} stars {:.2e} gas {:.2e} a year {:.2} hole {:.2e}",
                now.disc_kpc, now.stars, now.gas, now.sfr, now.black_hole
            );
            assert!((2.1..=3.1).contains(&now.disc_kpc), "{}", now.disc_kpc);
            assert!((4.0e10..6.0e10).contains(&now.stars), "{:e}", now.stars);
            assert!((1.0..2.1).contains(&now.sfr), "{}", now.sfr);
            assert!((h.z_half - 1.5).abs() < 0.1, "{}", h.z_half);
            println!("a quarter by z = {:.2}", h.supply.z_when(0.25));
            let past = &hs.params.fixed[0].past;
            let ap = &hs.params.assembly;
            let t = tree(c, hs.seed, &h, 0.0, ap, Level::Survey).unwrap();
            let mut least = f64::INFINITY;
            for x in &past.swallowed {
                let at = format!("{}/prog:{}", h.address, x.key);
                let p = t.progenitors.iter().find(|p| p.address == at).unwrap();
                assert!((p.mass_at_infall_msun / x.mass_msun - 1.0).abs() < 1e-9);
                assert!((p.z_infall - x.z).abs() < 0.02, "{} {}", x.key, p.z_infall);
                least = least.min(p.psi);
            }
            for p in t.progenitors.iter().filter(|p| p.psi > least) {
                let known = past.swallowed.iter().any(|x| p.address.ends_with(&x.key));
                assert!(known || p.z_infall > 3.9, "{seed}: {p:?}");
            }
            assert!(t.progenitors.iter().map(|p| p.psi).sum::<f64>() < 1.0);
            let quiet = c.age_gyr() - h.mergers.last().unwrap().t_gyr;
            assert!(quiet > 9.0, "{quiet}");
            let n = h.neighbour.as_ref().unwrap();
            assert!(n.bound && n.address.ends_with("halo:companion"));
            // Measured to about 0.02 Mpc; closer than 0.01 is not asked of a
            // web that folds as it gathers.
            assert!((n.distance_mpc - 0.761).abs() < 0.01, "{}", n.distance_mpc);
            // The two meet about when the published paths have them do so (van
            // der Marel et al. 2012, doi:10.1088/0004-637X/753/1/9: first
            // pass 3.87 (+0.42, -0.32) Gyr from now, one galaxy by 5.86).
            let f = h.falls.as_ref().unwrap();
            let ahead = |s: i64| s as f64 / crate::patch::GYR_S - c.age_gyr();
            let (pass, one) = (ahead(f.t_s), ahead(f.merged_s));
            println!(
                "{seed}: falls in {pass:.2}, meets {:.2}, one by {one:.2}",
                n.approach_gyr.unwrap()
            );
            assert!((2.5..5.0).contains(&pass) && (4.5..7.5).contains(&one));
        });
    }
}

/// A pack's row with a key a drawn halo could have, or more swallowed than
/// it holds, is refused in words.
#[test]
fn a_bad_fixed_row_is_refused() {
    let cp = CosmologyPack::from_packs(&[base_cosmology_pack()]).unwrap();
    let good = cp.haloes.fixed[0].clone();
    assert!(good.check().is_ok());
    for key in ["12", "b3-1", "Milky Way"] {
        let bad = crate::haloes::Fixed {
            key: key.into(),
            ..good.clone()
        };
        assert!(bad.check().is_err(), "{key}");
    }
    let light = crate::haloes::Fixed {
        mass_msun: 1.0e11,
        ..good
    };
    assert!(light.check().is_err());
}

/// The Milky Way's supernovae: core collapse 1.6 +- 0.5 a century (Rozwadowska
/// et al. 2021), type Ia 0.54 +- 0.12 (Li et al. 2011).
#[test]
fn the_milky_way_has_its_supernovae() {
    for seed in SEEDS {
        with_haloes(seed, |hs, cp, c| {
            let h = choose(hs, &cp.galaxy, &cp.home, c.age_gyr()).unwrap().halo;
            let (op, rp) = (Default::default(), Default::default());
            let fed = crate::feed::evolve_fed(c, hs, &cp.galaxy, &op, &rp, &h, &[]).unwrap();
            let d = crate::rings::evolve(
                &fed.galaxy,
                &cp.galaxy,
                &cp.rings,
                Seed::from_text(seed),
                &Address::universe(seed).unwrap(),
            );
            let (cc, ia) = (d.core_collapse_rate() * 100.0, d.ia_rate() * 100.0);
            println!("{seed}: core collapse {cc:.2}, type Ia {ia:.2} a century");
            assert!((0.8..2.6).contains(&cc), "core collapse {cc:.2}");
            assert!((0.27..1.1).contains(&ia), "type Ia {ia:.2}");
        });
    }
}
