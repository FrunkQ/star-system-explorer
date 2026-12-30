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

/// GH7: the Milky Way's known companions came in as they are measured to
/// have, in every universe, and it is still the Milky Way that comes of it.
#[test]
fn the_milky_ways_companions_came_in_as_measured() {
    for seed in ["g3", "alpha", "beta"] {
        with_haloes(seed, |hs, cp, c| {
            use crate::haloes::Came;
            let h = choose(hs, &cp.galaxy, &cp.home, c.age_gyr()).unwrap().halo;
            let (op, rp) = (Default::default(), Default::default());
            let fed = crate::feed::evolve_fed(c, hs, &cp.galaxy, &op, &rp, &h, &[]).unwrap();
            let up = [0.0, 0.0, 1.0];
            for x in h.past.known() {
                let mut all = fed.members.iter();
                let m = all.find(|m| m.progenitor.address.ends_with(&x.key));
                let f = &m.unwrap_or_else(|| panic!("{seed}: no {}", x.key)).fate;
                let j = crate::tails::cross(f.path[0].1, f.path_v[0]);
                match &x.came {
                    None => {}
                    Some(Came::Told(w)) => {
                        let lean = crate::axis::degrees(j, up);
                        assert!((lean - w.lean_deg).abs() < 4.0, "{seed} {}: {lean}", x.key);
                    }
                    // Looked at from the Sun, it stands where it is seen to.
                    Some(Came::Seen(w)) => {
                        assert_eq!(f.ended().1, "survives", "{seed} {}", x.key);
                        let sun = h.past.sun_rad;
                        let look = |a: [f64; 3]| {
                            let (s, k) = (sse_core::math::sin(sun), sse_core::math::cos(sun));
                            // Toward the middle, the way the Sun goes, north.
                            [-k * a[0] - s * a[1], -s * a[0] + k * a[1], -a[2]]
                        };
                        let (at, r) = (look(f.pos_kpc), dot3(w.at_kpc));
                        let off = [0, 1, 2].map(|i| at[i] - w.at_kpc[i]);
                        assert!(dot3(off) < 0.2 * r, "{seed} {}: at {at:?}", x.key);
                        let v = look(f.vel_kpc_gyr).map(|v| v / crate::infall::kms());
                        let off = [0, 1, 2].map(|i| v[i] - w.moves_kms[i]);
                        let v0 = dot3(w.moves_kms);
                        assert!(dot3(off) < 0.25 * v0, "{seed} {}: moves {v:?}", x.key);
                    }
                }
            }
            // The disc stands upright today, by the same books, and has for
            // the last three billion years; it was knocked about before.
            let lean = |ago: f64| crate::axis::degrees(fed.host.axis.at(c.age_gyr() - ago), up);
            assert!(
                lean(0.0) < 3.0 && lean(3.0) < 5.0,
                "{seed}: {} {}",
                lean(0.0),
                lean(3.0)
            );
            let most = (6..=11).map(|t| lean(f64::from(t))).fold(0.0, f64::max);
            assert!(most > 10.0, "{seed}: leaned {most} at most");
            // Measured: 2.6 +- 0.5 kpc, 5 +- 1 e10 of stars.
            let now = &fed.galaxy.now;
            assert!(
                (2.1..3.1).contains(&now.disc_kpc),
                "{seed}: {}",
                now.disc_kpc
            );
            assert!(
                (4.0e10..6.0e10).contains(&now.stars),
                "{seed}: {:.2e}",
                now.stars
            );
        });
    }
}

fn dot3(p: [f64; 3]) -> f64 {
    sse_core::math::sqrt(p.iter().map(|x| x * x).sum())
}

/// Prints how the Milky Way's known companions fell, and its disc with them.
#[test]
#[ignore = "explore"]
fn explore_the_milky_ways_history() {
    for seed in SEEDS {
        with_haloes(seed, |hs, cp, c| {
            let h = choose(hs, &cp.galaxy, &cp.home, c.age_gyr()).unwrap().halo;
            let (op, rp) = (Default::default(), Default::default());
            let fed = crate::feed::evolve_fed(c, hs, &cp.galaxy, &op, &rp, &h, &[]).unwrap();
            let now = &fed.galaxy.now;
            println!(
                "{seed}: disc {:.2} stars {:.2e} gas {:.2e} a year {:.2} hole {:.2e} bulge {:.2}",
                now.disc_kpc,
                now.stars,
                now.gas,
                now.sfr,
                now.black_hole,
                now.bulge / now.stars
            );
            let up =
                |t: f64| crate::axis::degrees(fed.host.axis.at(c.age_gyr() - t), [0.0, 0.0, 1.0]);
            println!(
                "  leaned {:?} at 0 .5 1 2 3 5 8 10 Gyr ago",
                [0.0, 0.5, 1.0, 2.0, 3.0, 5.0, 8.0, 10.0].map(|t| up(t).round())
            );
            let frame = fed
                .galaxy
                .assembled
                .as_ref()
                .and_then(|a| a.frame.clone())
                .unwrap();
            println!(
                "  last turn {:.2}",
                crate::axis::degrees(frame.all.of([0.0, 0.0, 1.0]), [0.0, 0.0, 1.0])
            );
            let books = crate::turning::of(c, &cp.galaxy, &h, &fed);
            println!(
                "  disc turns {:?} of {:.0}",
                books.disc_turns().map(|x| x.round()),
                now.turns()
            );
            let small: Vec<f64> = (fed.members.iter())
                .filter(|m| {
                    !h.past
                        .known()
                        .any(|x| m.progenitor.address.ends_with(&x.key))
                })
                .map(|m| crate::tails::cross(m.fate.path[0].1, m.fate.path_v[0]))
                .map(|j| crate::axis::degrees(j, [0.0, 0.0, 1.0]))
                .collect();
            println!(
                "  {} drawn, {} go round with the disc",
                small.len(),
                small.iter().filter(|d| **d < 90.0).count()
            );
            for x in h.past.known() {
                let m = fed
                    .members
                    .iter()
                    .find(|m| m.progenitor.address.ends_with(&x.key))
                    .unwrap();
                let f = &m.fate;
                let (p, v) = (f.path[0].1, f.path_v[0]);
                let j = crate::tails::cross(p, v);
                println!(
                    "  {} at {:.1} lean {:.0} ended {:.2} {} passes {} peri {:.1} apo {:.1} stars {:.1e}",
                    x.key, m.progenitor.t_infall_gyr, crate::axis::degrees(j, [0.0, 0.0, 1.0]),
                    f.ended().0, f.ended().1, f.passes.len(), f.peri_kpc, f.apo_kpc, m.galaxy.now.stars
                );
                println!(
                    "     now at {:?} moving {:?} kept {:.3} stars {:.2} started {:.0} kpc out",
                    f.pos_kpc.map(|x| x.round()),
                    f.vel_kpc_gyr.map(|x| (x / crate::infall::kms()).round()),
                    f.dark_kept,
                    f.stars_kept,
                    dot3(p)
                );
            }
        });
    }
}

/// Prints how near each living companion's path comes to it, by when it is
/// said to have fallen in and how heavy it was.
#[test]
#[ignore = "explore"]
fn explore_when_the_living_fell_in() {
    with_haloes("g3", |hs, cp, c| {
        let h0 = choose(hs, &cp.galaxy, &cp.home, c.age_gyr()).unwrap().halo;
        let op = Default::default();
        let unfed = crate::galaxy::evolve(c, &cp.galaxy, &h0);
        let host = crate::infall::Host::new(c, &cp.galaxy, &h0, &unfed, 2.0, c.age_gyr(), &op);
        for r in [19.3, 50.0, 100.0, 200.0] {
            let at = host.at(c.age_gyr(), r);
            println!(
                "speed at {r}: {:.0}, to get away {:.0}",
                sse_core::math::sqrt(r * at.pull) / crate::infall::kms(),
                sse_core::math::sqrt(-2.0 * at.phi) / crate::infall::kms()
            );
        }
        for (key, zs, ms) in [
            (
                "large-magellanic-cloud",
                vec![0.06, 0.08, 0.1, 0.12, 0.15, 0.2, 0.3],
                vec![1.3e11],
            ),
            (
                "sagittarius",
                vec![0.3, 0.45, 0.6, 0.76, 0.9, 1.1],
                vec![3.0e10, 8.7e10],
            ),
        ] {
            let x = h0.past.known().find(|x| x.key == key).unwrap();
            for m in ms {
                for z in &zs {
                    let b = crate::infall::infall(
                        c,
                        &cp.galaxy,
                        &op,
                        h0.mass_at(*z),
                        key,
                        m,
                        *z,
                        c.time_of_scale(1.0 / (1.0 + z)),
                        [0.5; 5],
                        Some(crate::infall::Grip {
                            stars_msun: 5.0e8,
                            disc_kpc: 1.5,
                        }),
                    );
                    print!("{m:.1e} z {z}: ");
                    let clock = std::time::Instant::now();
                    let b = crate::came::came(
                        b,
                        x.came.as_ref().unwrap(),
                        &host,
                        (0.0, c.age_gyr()),
                        &op,
                    );
                    print!("{:?} ", clock.elapsed());
                    let f = crate::infall::follow(&host, &b, c.age_gyr(), &op);
                    let v = |v: [f64; 3]| dot3(v) / crate::infall::kms();
                    println!(
                        "   r {:.1} v {:.0} kept {:.4} stars {:.2} passes {} peri {:.1} apo {:.1}",
                        f.r_kpc,
                        v(f.vel_kpc_gyr),
                        f.dark_kept,
                        f.stars_kept,
                        f.pericentres,
                        f.peri_kpc,
                        f.apo_kpc
                    );
                }
            }
        }
    });
}
