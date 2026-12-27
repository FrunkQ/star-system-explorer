//! GW1's checks on a halo's supply, and the population report the package log
//! quotes (`cargo test -p sse-cosmos gw1_report -- --ignored --nocapture`).

use crate::cosmology::Cosmology;
use crate::haloes::{correa, Halo, HaloParams, Haloes};
use crate::supply::Supply;
use crate::web::{Cache, Web, WebParams};
use sse_core::math as m;
use sse_core::{Address, Seed};

fn world(octaves: u32) -> (Cosmology, Web, HaloParams) {
    let cp = crate::scenario::CosmologyPack::from_packs(&[crate::scenario::base_cosmology_pack()])
        .unwrap();
    let c = Cosmology::new(cp.params.clone());
    let w = Web::new(
        &c,
        WebParams {
            octaves,
            ..cp.web.clone()
        },
        &Seed::from_text("gw0"),
        &Address::universe("gw0").unwrap(),
    )
    .unwrap();
    (c, w, cp.haloes.clone())
}

fn haloes<'a>(c: &'a Cosmology, w: &'a Web, p: &HaloParams) -> Haloes<'a> {
    Haloes {
        cosmo: c,
        web: w,
        params: p.clone(),
        seed: Seed::from_text("gw0"),
        universe: Address::universe("gw0").unwrap(),
    }
}

/// Places far enough apart to be independent.
fn places(n: u32) -> impl Iterator<Item = [f64; 3]> {
    (0..n).map(f64::from).map(|i| {
        [
            m::fmod(i * 97.13, 1511.0),
            m::fmod(i * 61.7, 1213.0),
            m::fmod(i * 37.9, 997.0),
        ]
    })
}

fn supplies(c: &Cosmology, w: &Web, mass: f64, n: u32) -> Vec<Supply> {
    let mut k = Cache::default();
    places(n)
        .map(|x| Supply::from_web(c, w, &mut k, x, mass))
        .collect()
}

fn quantile(v: &[f64], q: f64) -> f64 {
    let mut v = v.to_vec();
    v.sort_by(f64::total_cmp);
    v[((v.len() - 1) as f64 * q) as usize]
}

#[test]
fn a_haloes_tide_is_the_same_however_fine_a_web_is_drawn() {
    let (c, coarse, _) = world(4);
    let (_, fine, _) = world(8);
    let x = [12.0, -7.0, 31.0];
    for mass in [1.0e10, 1.0e12, 1.0e14] {
        let a = Supply::from_web(&c, &coarse, &mut Cache::default(), x, mass);
        let b = Supply::from_web(&c, &fine, &mut Cache::default(), x, mass);
        assert_eq!(a, b);
    }
}

/// The web's own tide against a Gaussian field's (Doroshkevich 1970): its
/// trace spreads as the density does, and λ1 - λ3 as 1.127 of it.
#[test]
fn the_webs_tide_has_a_gaussian_fields_spread() {
    let (c, w, _) = world(4);
    for mass in [1.0e11, 1.0e12, 1.0e13] {
        let s = c.sigma_m(mass);
        let v = supplies(&c, &w, mass, 1500);
        let rms = |f: &dyn Fn([f64; 3]) -> f64| {
            let sum: f64 = v
                .iter()
                .map(|x| m::pow(f(x.tide.unwrap()).abs(), 2.0))
                .sum();
            m::sqrt(sum / v.len() as f64) / s
        };
        let (trace, lopsided) = (rms(&|t| t[0] + t[1] + t[2]), rms(&|t| t[0] - t[2]));
        assert!((trace - 1.0).abs() < 0.1, "{mass:.0e}: {trace}");
        assert!((lopsided - 1.127).abs() < 0.1, "{mass:.0e}: {lopsided}");
    }
}

/// Fed and settled haloes together make the published average (Correa et al.
/// 2015: the mean mass of main progenitors), absolutely, in ln M.
#[test]
fn the_population_grows_as_published() {
    let (c, w, _) = world(4);
    for (mass, within) in [(1.0e12, 0.1), (1.0e13, 0.1)] {
        let v = supplies(&c, &w, mass, 1000);
        let (al, be) = correa(&c, mass);
        for z in [0.5, 1.0, 2.0, 3.0] {
            let mean = v.iter().map(|s| s.share_at(z)).sum::<f64>() / v.len() as f64;
            let want = al * m::ln(1.0 + z) + be * z;
            assert!(
                (m::ln(mean) - want).abs() < within,
                "{mass:.0e} z {z}: {:.3}, published {want:.3}",
                m::ln(mean)
            );
        }
    }
}

/// Every line rises with time, holds all its mass today and freezes in the
/// far future instead of falling away.
#[test]
fn a_mass_line_only_rises() {
    let (c, w, _) = world(4);
    for mass in [2.0e10, 1.0e12, 1.0e14] {
        let mut all = supplies(&c, &w, mass, 200);
        all.push(Supply::average(&c, mass));
        for s in &all {
            assert!((s.share_at(0.0) - 1.0).abs() < 1.0e-9);
            let mut last = 0.0;
            for k in 0..=460 {
                let z = m::exp(3.0 - 0.0125 * f64::from(k)) - 1.0;
                let x = s.share_at(z);
                assert!(
                    x >= last * (1.0 - 1.0e-9),
                    "{mass:.0e} z {z}: {x} after {last}"
                );
                last = x;
            }
            assert!(
                s.share_at(-0.94) < 1.02 * s.share_at(-0.9),
                "{mass:.0e} still growing"
            );
            assert!(
                s.share_at(10.0) > 1.0e-6,
                "{mass:.0e} ran away: {}",
                s.share_at(10.0)
            );
        }
    }
}

/// A halo the web starved early had its mass in place early.
#[test]
fn a_halo_starved_early_is_older() {
    let (c, w, _) = world(4);
    let half = |s: &Supply| {
        (0..400)
            .map(|k| 0.02 * f64::from(k))
            .find(|z| s.share_at(*z) < 0.5)
            .unwrap()
    };
    let v = supplies(&c, &w, 1.0e12, 400);
    let mean = |early: bool| {
        let r: Vec<f64> = v
            .iter()
            .filter(|s| s.fed_until_z.is_some_and(|z| z > 1.0) == early)
            .map(half)
            .collect();
        r.iter().sum::<f64>() / r.len() as f64
    };
    assert!(
        mean(true) > mean(false) + 0.3,
        "{} {}",
        mean(true),
        mean(false)
    );
}

#[test]
fn growth_levels_off_and_never_falls_back() {
    let (c, _, _) = world(4);
    let mut last = 0.0;
    for k in 0..200 {
        let a = m::exp(-5.0 + 0.05 * f64::from(k));
        let d = c.growth(a);
        assert!(d >= last, "a {a}: {d} after {last}");
        last = d;
    }
    // Heath 1977's closed integral, far in the future.
    assert!((last / c.growth_exact(50.0) - 1.0).abs() < 0.01, "{last}");
    let a = c.scale_of_growth(0.6).unwrap();
    assert!((c.growth(a) - 0.6).abs() < 1.0e-9);
    assert_eq!(c.scale_of_growth(1.5), None);
}

#[test]
#[ignore]
#[allow(clippy::disallowed_methods, clippy::disallowed_types)]
fn gw1_report() {
    let (c, w, hp) = world(4);
    let hs = haloes(&c, &w, &hp);
    let bins = hs.bin_table();
    let t0 = std::time::Instant::now();
    let mut all: Vec<Halo> = vec![];
    for x in -2..3 {
        for y in -2..3 {
            for z in -2..3 {
                all.extend(hs.cell_above([x, y, z], &bins, 1.0e10));
            }
        }
    }
    println!(
        "{} haloes, {:.2?} each",
        all.len(),
        t0.elapsed() / all.len() as u32
    );
    let age = c.time_of_scale(1.0);
    for (lo, hi) in [
        (10.0, 10.5),
        (10.5, 11.0),
        (11.0, 11.47),
        (11.47, 12.47),
        (12.47, 16.0),
    ] {
        let r: Vec<&Halo> = all
            .iter()
            .filter(|h| (lo..hi).contains(&m::log10(h.mass)))
            .collect();
        let stop: Vec<f64> = r
            .iter()
            .map(|h| {
                h.supply
                    .fed_until_z
                    .map_or(1.0, |z| c.time_of_scale((1.0 / (1.0 + z)).min(1.0)) / age)
            })
            .collect();
        let half: Vec<f64> = r.iter().map(|h| h.z_half).collect();
        println!(
            "{lo}-{hi}: {} | fed until {:.2} {:.2} {:.2} of today's age | still fed {:.3} | half-mass z {:.2} {:.2} {:.2}",
            r.len(),
            quantile(&stop, 0.16),
            quantile(&stop, 0.5),
            quantile(&stop, 0.84),
            stop.iter().filter(|x| **x >= 0.9999).count() as f64 / r.len() as f64,
            quantile(&half, 0.16),
            quantile(&half, 0.5),
            quantile(&half, 0.84)
        );
    }
    for mass in [2.0e10, 1.6e11, 1.0e12, 1.0e13] {
        let v = supplies(&c, &w, mass, 1000);
        let (al, be) = correa(&c, mass);
        let row: Vec<String> = [0.5, 1.0, 2.0, 3.0, 5.0]
            .iter()
            .map(|z| {
                let mean = v.iter().map(|s| s.share_at(*z)).sum::<f64>() / v.len() as f64;
                format!(
                    "z{z} {:+.2} ({:+.2})",
                    m::ln(mean),
                    al * m::ln(1.0 + z) + be * z
                )
            })
            .collect();
        println!("{mass:.1e}: {}", row.join(" "));
    }
}
