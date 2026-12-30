//! GH2: orbits and the four processes after infall (design 7.3 and 10).

use super::*;
use crate::assembly::{tree, AssemblyParams, Level};
use crate::haloes::{HaloParams, Haloes};
use sse_core::{Address, Seed};

struct World {
    c: Cosmology,
    w: crate::web::Web,
}

fn world() -> World {
    let (c, w) = crate::g3_tests::world();
    World { c, w }
}

fn haloes(w: &World) -> Haloes<'_> {
    Haloes {
        cosmo: &w.c,
        web: &w.w,
        params: HaloParams::default(),
        seed: Seed::from_text("gh2"),
        universe: Address::universe("gh2").unwrap(),
    }
}

fn host_of(w: &World, h: &Halo, op: &OrbitParams) -> (Host, GalaxyParams, Galaxy) {
    let gp = GalaxyParams::default();
    let g = crate::galaxy::evolve(&w.c, &gp, h);
    let host = Host::new(&w.c, &gp, h, &g, 0.5, w.c.age_gyr(), op);
    (host, gp, g)
}

#[test]
fn the_host_table_matches_the_direct_formulas() {
    let w = world();
    let hs = haloes(&w);
    let h = hs.median(1.0e12, "table");
    let op = OrbitParams::default();
    let gp = GalaxyParams::default();
    let g = crate::galaxy::evolve(&w.c, &gp, &h);
    let now = w.c.age_gyr();
    let host = Host::new(&w.c, &gp, &h, &g, now, now, &op);
    let a = w.c.scale_of_time(now).min(1.0);
    let s = Structure::new(&w.c, &gp.structure, &|z| h.mass_at(z), state_at(&g, now), a);
    let mut worst: f64 = 0.0;
    // Between grid points, from 0.3 kpc to the virial radius.
    let mut r = 0.3;
    while r < s.r200_kpc {
        let here = host.at(now, r);
        let v = s.speeds(r).total * kms();
        let pull = v * v / r;
        worst = worst.max((here.pull / pull - 1.0).abs());
        let rho = s.dark_density(r) * (1.0 + s.hot_msun / s.dark_msun);
        worst = worst.max((here.rho / rho - 1.0).abs());
        r *= 1.137;
    }
    // A stated tolerance: the table is within 2 % of the formulas.
    assert!(worst < 0.02, "{worst}");
    // The potential is the pull's integral: dΦ/dr = g.
    let (r1, r2) = (8.0, 8.5);
    let d = (host.at(now, r2).phi - host.at(now, r1).phi) / (r2 - r1);
    let g_mid = host.at(now, 8.25).pull;
    assert!((d / g_mid - 1.0).abs() < 0.02, "{d} {g_mid}");
    // The drag factor table against erf.
    let t = DragTable::new();
    for x in [0.01, 0.3, 0.77, 1.0, 1.9, 3.3, 7.5, 9.0] {
        let f = if x >= DRAG_X_MAX {
            1.0
        } else {
            m::erf(x) - 2.0 * x / m::sqrt(m::PI) * m::exp(-x * x)
        };
        assert!((t.at(x) - f).abs() < 2.0e-4, "{x}: {} {f}", t.at(x));
    }
}

#[test]
fn leapfrog_energy_drifts_less_than_a_thousandth_over_a_hubble_time() {
    let w = world();
    let hs = haloes(&w);
    let h = hs.median(1.0e12, "drift");
    let op = OrbitParams::default();
    let gp = GalaxyParams::default();
    let g = crate::galaxy::evolve(&w.c, &gp, &h);
    let now = w.c.age_gyr();
    // One slice: a potential that does not change with time.
    let host = Host::new(&w.c, &gp, &h, &g, now, now, &op);
    let mut worst: f64 = 0.0;
    for (i, u) in [
        [0.2, 0.3, 0.1, 0.4, 0.6],
        [0.7, 0.9, 0.9, 0.9, 0.1],
        [0.5, 0.5, 0.5, 0.3, 0.5],
    ]
    .iter()
    .enumerate()
    {
        let mut b = infall(
            &w.c,
            &gp,
            &op,
            h.mass_at(0.0),
            &format!("b{i}"),
            1.0e9,
            0.0,
            0.0,
            *u,
            None,
        );
        // Start inside the halo so the orbit stays inside the table.
        for k in 0..3 {
            b.pos_kpc[k] *= 0.5;
        }
        let e0 = energy(&host, 0.0, b.pos_kpc, b.vel_kpc_gyr);
        let f = follow_with(&host, &b, 13.0, &op, false);
        let e1 = energy(&host, 13.0, f.pos_kpc, f.vel_kpc_gyr);
        worst = worst.max(((e1 - e0) / e0).abs());
        eprintln!(
            "drift {i}: {} steps {} dt {}",
            (e1 - e0) / e0,
            f.steps,
            f.step_gyr
        );
        assert!(f.steps > 100, "{}", f.steps);
    }
    assert!(worst < 1.0e-3, "{worst}");
}

/// The Chart tree of a median 10¹² M☉ host, every member followed to now.
fn chart(w: &World, name: &str, op: &OrbitParams) -> Vec<(crate::assembly::Progenitor, Fate)> {
    let hs = haloes(w);
    let h = hs.median(1.0e12, name);
    let (_, gp, galaxy) = host_of(w, &h, op);
    let t = tree(
        &w.c,
        hs.seed,
        &h,
        0.0,
        &AssemblyParams::default(),
        Level::Chart,
    )
    .unwrap();
    crate::feed::members(&w.c, &hs, &gp, op, &h, &galaxy, (&t, &[]), w.c.age_gyr())
        .unwrap()
        .1
        .into_iter()
        .map(|mb| (mb.progenitor, mb.fate))
        .collect()
}

#[test]
fn the_four_processes_shape_a_satellite_system() {
    let w = world();
    let op = OrbitParams::default();
    let (mut n, mut merged_big, mut big, mut alive_small, mut small) = (0, 0, 0, 0, 0);
    let (mut quenched_small, mut stripped, mut torn) = (0, 0, 0);
    let mut alive = 0;
    let (mut mid, mut mid_forming) = (0, 0);
    let mut delays = vec![];
    for name in ["mw0", "mw1", "mw2", "mw3"] {
        for (p, f) in chart(&w, name, &op) {
            n += 1;
            assert!(f.dark_kept <= 1.0 && f.dark_kept >= 0.0, "{f:?}");
            assert!(!f.labels.is_empty());
            // Stars sit deep in the dark halo, so they go more slowly than
            // the dark matter: with half of it still bound, four in five stars
            // are (GH4's tidal rule; Peñarrubia et al. 2008).
            if f.disrupted_gyr.is_none() {
                assert!(
                    f.stars_kept >= f.dark_kept,
                    "{} {}",
                    f.dark_kept,
                    f.stars_kept
                );
                if f.dark_kept >= 0.5 {
                    assert!(f.stars_kept > 0.8, "{} {}", f.dark_kept, f.stars_kept);
                }
            }
            if f.pericentres > 0 && f.dark_kept < 0.9 {
                stripped += 1;
            }
            if f.labels
                .iter()
                .any(|l| l == "being torn apart" || l == "stream" || l == "shell")
            {
                torn += 1;
            }
            let alive_now = f.merged_gyr.is_none() && f.disrupted_gyr.is_none();
            alive += usize::from(alive_now);
            if alive_now && p.psi > 0.01 {
                mid += 1;
                mid_forming += usize::from(f.quench_gyr.is_none());
            }
            if let Some(q) = f.quench_gyr {
                delays.push(q - p.t_infall_gyr);
            }
            if p.psi > 0.03 {
                big += 1;
                merged_big += usize::from(f.merged_gyr.is_some() || f.disrupted_gyr.is_some());
            } else if p.psi < 3.0e-3 {
                small += 1;
                alive_small += usize::from(alive_now);
                quenched_small += usize::from(alive_now && f.quench_gyr.is_some());
            }
        }
    }
    delays.sort_by(f64::total_cmp);
    eprintln!(
        "big survivors {mid}, still forming {mid_forming}; quench delay median {:.2} Gyr",
        delays[delays.len() / 2]
    );
    eprintln!("n {n} alive {alive} big {big} gone {merged_big} small {small} alive {alive_small} quenched {quenched_small} stripped {stripped} torn {torn}");
    // Sinking: the big ones (over 3 % of the host) mostly reach the centre
    // or are torn apart; the small ones mostly survive.
    assert!(big > 0 && merged_big * 2 > big, "{merged_big} of {big}");
    assert!(alive_small * 2 > small, "{alive_small} of {small}");
    // Stripping: most that came close lost dark matter, and some lost stars.
    assert!(stripped * 2 > n / 2, "{stripped} of {n}");
    assert!(torn > 0);
    // Gas stripping: nearly all small survivors have stopped forming stars
    // (Wetzel, Tollerud and Weisz 2015).
    assert!(
        quenched_small * 10 >= alive_small * 8,
        "{quenched_small} of {alive_small}"
    );
    // ... while the biggest survivors keep going more often.
    assert!(
        mid_forming * alive_small > (alive_small - quenched_small) * mid,
        "{mid_forming} of {mid}"
    );
}

#[test]
fn a_path_is_the_same_on_rerun_and_whatever_time_it_is_read_to() {
    let w = world();
    let op = OrbitParams::default();
    let a = chart(&w, "rerun", &op);
    let b = chart(&w, "rerun", &op);
    assert_eq!(a, b);
    // Read to an earlier time: the same path up to there (cut 2: the step
    // is the body's own, not the reading's).
    let hs = haloes(&w);
    let h = hs.median(1.0e12, "rerun");
    let (host, gp, _) = host_of(&w, &h, &op);
    for (p, f) in a.iter().take(10) {
        let d = sse_core::Draws::new(
            hs.seed,
            h.address.parse().unwrap(),
            sse_core::Stream::new(crate::assembly::FILL_STREAM).unwrap(),
        );
        let k = p.draw_base;
        let u = [
            d.unit(k + 2),
            d.unit(k + 3),
            d.unit(k + 4),
            d.unit(k + 5),
            d.unit(k + 6),
        ];
        let b = infall(
            &w.c,
            &gp,
            &op,
            h.mass_at(p.z_infall),
            &p.address,
            p.mass_at_infall_msun,
            p.z_infall,
            p.t_infall_gyr,
            u,
            None,
        );
        let t_mid = 0.5 * (p.t_infall_gyr + w.c.age_gyr());
        let early = follow(&host, &b, t_mid, &op);
        let late = follow(&host, &b, w.c.age_gyr(), &op);
        assert_eq!(early.step_gyr, f.step_gyr);
        let n = early.track.len() - 1;
        assert_eq!(early.track[..n], late.track[..n], "{}", p.address);
    }
}

/// Survey level timed (design section 10: about 1 s on a laptop after the
/// cuts). Native here; the harness bench gives the WebAssembly figure.
#[test]
#[ignore]
#[allow(clippy::disallowed_methods, clippy::disallowed_types)]
fn survey_orbits_timed() {
    let w = world();
    let hs = haloes(&w);
    let op = OrbitParams::default();
    let h = hs.median(1.0e12, "survey");
    let (host, gp, _) = host_of(&w, &h, &op);
    let t = tree(
        &w.c,
        hs.seed,
        &h,
        0.0,
        &AssemblyParams::default(),
        Level::Survey,
    )
    .unwrap();
    let d = sse_core::Draws::new(
        hs.seed,
        h.address.parse().unwrap(),
        sse_core::Stream::new(crate::assembly::FILL_STREAM).unwrap(),
    );
    let start = std::time::Instant::now();
    let mut steps = 0;
    for p in &t.progenitors {
        let k = p.draw_base;
        let u = [
            d.unit(k + 2),
            d.unit(k + 3),
            d.unit(k + 4),
            d.unit(k + 5),
            d.unit(k + 6),
        ];
        let b = infall(
            &w.c,
            &gp,
            &op,
            h.mass_at(p.z_infall),
            &p.address,
            p.mass_at_infall_msun,
            p.z_infall,
            p.t_infall_gyr,
            u,
            None,
        );
        steps += follow(&host, &b, w.c.age_gyr(), &op).steps;
    }
    let s = start.elapsed().as_secs_f64();
    eprintln!(
        "survey: {} bodies, {steps} steps, {s:.3} s, {:.3} us a step",
        t.progenitors.len(),
        1e6 * s / steps as f64
    );
}

/// An NFW host that does not change, with nothing in it but dark matter and no
/// drag: 97 times the critical density at 70 km/s/Mpc inside its edge.
/// Returned with the edge, kpc.
fn still_host(mass_msun: f64, c: f64) -> (Host, f64) {
    let g = G_KPC * kms() * kms();
    let h0 = 0.07 * kms();
    let dense = 97.0 * 3.0 * h0 * h0 / (8.0 * m::PI * g);
    let edge = m::cbrt(3.0 * mass_msun / (4.0 * m::PI * dense));
    let n = 400;
    let (l0, l1) = (m::ln(0.05), m::ln(5000.0));
    let dl = (l1 - l0) / (n - 1) as f64;
    let radii: Vec<f64> = (0..n).map(|i| m::exp(l0 + dl * i as f64)).collect();
    let inside = |r: f64| mass_msun * nfw_mu(c * r / edge) / nfw_mu(c);
    let mass: Vec<f64> = radii.iter().map(|r| inside(*r)).collect();
    let slope = radii.iter().map(|r| {
        let x = c * r / edge;
        x * x / ((1.0 + x) * (1.0 + x)) / nfw_mu(x)
    });
    let phi = radii
        .iter()
        .map(|r| -g * mass_msun / nfw_mu(c) * m::ln(1.0 + c * r / edge) / r);
    let zero = vec![0.0; n];
    let slice = Slice {
        t_gyr: 0.0,
        r200_kpc: edge,
        pull: radii
            .iter()
            .zip(&mass)
            .map(|(r, m)| g * m / (r * r))
            .collect(),
        phi: phi.collect(),
        rho: zero.clone(),
        hot: zero.clone(),
        sigma: vec![1.0; n],
        slope: slope.collect(),
        mass,
        disc_msun: 0.0,
        disc_kpc: 1.0,
    };
    let host = Host {
        slices: vec![slice].into(),
        l0,
        dl,
        n,
        radii,
        g,
        axis: Default::default(),
        given: None,
    };
    (host, edge)
}

/// One dwarf at a time against N-body runs of the same thing: a halo of
/// concentration 10 in a still one a thousand times its mass, of concentration
/// 5, let go at its farthest on orbits of one energy (that of a circle at the
/// host's edge) and of every roundness. The share still bound after 0.2, 0.4,
/// ... 1 radial period, roundness 0.1 to 1 (van den Bosch, Ogiya, Hahn and
/// Burkert 2018, doi:10.1093/mnras/stx2956, Table 1; ten million particles
/// each).
const SIMULATED: [(f64, [f64; 5]); 10] = [
    (0.1, [0.982, 0.908, 0.262, 0.244, 0.230]),
    (0.2, [0.982, 0.905, 0.367, 0.347, 0.323]),
    (0.3, [0.981, 0.901, 0.429, 0.409, 0.378]),
    (0.4, [0.981, 0.894, 0.479, 0.454, 0.419]),
    (0.5, [0.980, 0.887, 0.522, 0.489, 0.453]),
    (0.6, [0.979, 0.877, 0.559, 0.520, 0.484]),
    (0.7, [0.977, 0.867, 0.594, 0.550, 0.514]),
    (0.8, [0.975, 0.858, 0.631, 0.580, 0.543]),
    (0.9, [0.969, 0.849, 0.672, 0.612, 0.573]),
    (1.0, [0.942, 0.837, 0.732, 0.664, 0.613]),
];

/// The same dwarf followed by the kernel's rule, to one radial period.
fn alone(round: f64, op: &OrbitParams) -> [f64; 5] {
    let (host, edge) = still_host(1.0e12, 5.0);
    let v_c = m::sqrt(host.at(0.0, edge).mass * host.g / edge);
    let energy = 0.5 * v_c * v_c + host.at(0.0, edge).phi;
    let spin = round * edge * v_c;
    // Its farthest point: speed there is all sideways.
    let (mut lo, mut hi) = (edge, 5.0 * edge);
    for _ in 0..60 {
        let r = 0.5 * (lo + hi);
        if 2.0 * (energy - host.at(0.0, r).phi) * r * r > spin * spin {
            lo = r;
        } else {
            hi = r;
        }
    }
    let far = if round >= 1.0 { edge } else { lo };
    let b = Body {
        address: "alone".into(),
        t_infall_gyr: 0.0,
        mass_msun: 1.0e9,
        concentration: 10.0,
        r200_kpc: edge / 10.0,
        pos_kpc: [far, 0.0, 0.0],
        vel_kpc_gyr: [0.0, spin / far, 0.0],
        grip: None,
    };
    // Their period at each roundness, 9.18 to 9.53 Gyr.
    let period = 9.18 + 0.35 * round;
    let mut op = op.clone();
    // Not caught at the middle, which the runs have no rule for.
    op.merge_radius_frac = 0.0;
    [0.2, 0.4, 0.6, 0.8, 1.0].map(|f| follow(&host, &b, f * period, &op).dark_kept)
}

#[test]
fn a_dwarf_alone_loses_mass_as_simulated() {
    let op = OrbitParams::default();
    let (mut sum, mut worst) = (0.0, 0.0_f64);
    for (round, theirs) in SIMULATED {
        let ours = alone(round, &op);
        eprintln!("{round}: ours {ours:.3?} simulated {theirs:.3?}");
        for (a, b) in ours.iter().zip(theirs) {
            let d = m::ln(a / b);
            sum += d * d;
            worst = worst.max(d.abs());
        }
    }
    let rms = m::sqrt(sum / 50.0);
    eprintln!("rms {rms:.3}, worst {worst:.3} (natural log)");
    // Before the stripping was put right: 0.56 and 1.3.
    assert!(rms < 0.12 && worst < 0.3, "{rms} {worst}");
}

/// Bound mass kept today, over that at infall, of dwarfs a thousandth of a
/// median 10¹² M☉ host that fell in at redshift `z`, on orbits spread evenly
/// over the settings' ranges, least first.
fn kept_since(w: &World, op: &OrbitParams, z: f64) -> Vec<f64> {
    let hs = haloes(w);
    let h = hs.median(1.0e12, "kept");
    let (host, gp, _) = host_of(w, &h, op);
    let (big, now) = (h.mass_at(z), w.c.age_gyr());
    let from = w.c.time_of_scale(1.0 / (1.0 + z));
    let even = |i: usize| (i as f64 + 0.5) / 8.0;
    let mut kept: Vec<f64> = (0..64)
        .map(|i| {
            let u = [0.3, 0.1, even(i % 8), even(i / 8), 0.2];
            let b = infall(&w.c, &gp, op, big, "k", 1.0e-3 * big, z, from, u, None);
            follow(&host, &b, now, op).dark_kept
        })
        .collect();
    kept.sort_by(f64::total_cmp);
    kept
}

/// Mass lost against N-body haloes: in the Bolshoi simulation those that fell
/// in at redshift 0.32 have lost half their mass by now, on average, and those
/// from redshift 1 nine tenths (van den Bosch 2017,
/// doi:10.1093/mnras/stx520, section 5.1).
#[test]
fn dwarfs_lose_mass_as_fast_as_simulated_ones() {
    let w = world();
    let op = OrbitParams::default();
    for (z, theirs) in [(0.32, 0.5), (1.0, 0.1)] {
        let k = kept_since(&w, &op, z);
        let mean = k.iter().sum::<f64>() / k.len() as f64;
        let mid = 0.5 * (k[31] + k[32]);
        eprintln!(
            "infall z {z}: kept median {mid:.3}, mean {mean:.3}, middle two thirds {:.3} to {:.3}; simulated {theirs}",
            k[10], k[53]
        );
        // They kept 0.95 and 0.86 before the stripping was put right. The
        // simulation also loses some for want of particles (van den Bosch et
        // al. 2018), so ours should keep somewhat more, never half as much
        // again of the whole.
        assert!(mid > theirs - 0.1 && mid < theirs + 0.2, "{z}: {mid}");
    }
}

/// A loosened halo holds, inside its edge at infall, the share of its mass
/// that is still bound, and its fastest turning moves along the one track
/// every stripped halo of the simulations takes: V / V0 = 2^0.4 y^0.65
/// (1 + y^2)^-0.4 with y = r / r0 (Errani and Navarro 2021,
/// doi:10.1093/mnras/stab1215, eq. 4). So it grows denser as it shrinks,
/// (V / r)^2, and can come to hold against the pull it is in.
#[test]
fn a_loosened_halo_follows_the_simulated_track() {
    for c in [5.0, 10.0, 20.0] {
        let b = Body {
            address: "loose".into(),
            t_infall_gyr: 0.0,
            mass_msun: 1.0e10,
            concentration: c,
            r200_kpc: 50.0,
            pos_kpc: [0.0; 3],
            vel_kpc_gyr: [0.0; 3],
            grip: None,
        };
        let l = Loosened::new(&b, 1.0e10);
        // Where a circular orbit in it is fastest, and that speed squared.
        let peak = |left: f64| {
            (0..1200)
                .map(|i| m::exp(-6.0 + 0.0075 * i as f64))
                .map(|x| (x, nfw_mu(x) * l.share_of(x, left) / x))
                .fold((0.0, 0.0), |a, p| if p.1 > a.1 { p } else { a })
        };
        let (r0, v0) = peak(1.0);
        let mut dense = 0.0;
        for left in [0.7, 0.5, 0.2, 0.1, 0.03, 0.01, 0.003] {
            assert!((l.share_of(c, left) / left - 1.0).abs() < 1.0e-9);
            let (r, v) = peak(left);
            let (y, v) = (r / r0, m::sqrt(v / v0));
            let track = m::pow(2.0, 0.4) * m::pow(y, 0.65) / m::pow(1.0 + y * y, 0.4);
            assert!((v / track - 1.0).abs() < 0.06, "{c} {left}: {v} {track}");
            assert!(v / y > dense, "{c} {left}");
            dense = v / y;
        }
    }
}

/// Heavy haloes against particle runs of whole mergers: a halo of `share` of
/// its host's mass, let in at the host's edge with the energy of a circle
/// there, has lost its circling to a twentieth after
/// 0.216 s^-1.3 / ln(1 + 1/s) e^(1.9 round) of the host's crossing times
/// r200 / v200 (Boylan-Kolchin, Ma and Quataert 2008,
/// doi:10.1111/j.1365-2966.2007.12530.x, eqs. 5 and 6, fitted to shares of
/// 0.025 to 0.3). Below about a twentieth ours are stripped faster than they
/// sink and stay out there; see the fudge row.
#[test]
fn heavy_haloes_sink_as_fast_as_simulated_ones() {
    let op = OrbitParams {
        merge_radius_frac: 0.0,
        disrupt_below: 0.0,
        ..OrbitParams::default()
    };
    let c = 8.5;
    let (mut host, edge) = still_host(1.0e12, c);
    let rs = edge / c;
    let middle = 1.0e12 / (4.0 * m::PI * rs * rs * rs * nfw_mu(c));
    let radii = host.radii.clone();
    let s = &mut std::sync::Arc::make_mut(&mut host.slices)[0];
    for (i, r) in radii.iter().enumerate() {
        let x = r / rs;
        s.rho[i] = middle / (x * (1.0 + x) * (1.0 + x));
        s.sigma[i] = m::sqrt(s.pull[i] * r / 2.0);
    }
    let v_c = m::sqrt(host.g * 1.0e12 / edge);
    let cross = edge / v_c;
    let mut sum = 0.0;
    for share in [0.1, 0.2, 0.3] {
        for round in [0.33, 0.46, 0.65, 0.8] {
            let theirs =
                0.216 * m::pow(share, -1.3) / m::ln(1.0 + 1.0 / share) * m::exp(1.9 * round);
            let b = Body {
                address: "heavy".into(),
                t_infall_gyr: 0.0,
                mass_msun: share * 1.0e12,
                // Lighter haloes are the closer packed (Dutton and Maccio 2014).
                concentration: c * m::pow(share, -0.1),
                r200_kpc: edge * m::cbrt(share),
                pos_kpc: [edge, 0.0, 0.0],
                vel_kpc_gyr: [-v_c * m::sqrt(1.0 - round * round), round * v_c, 0.0],
                grip: None,
            };
            let f = follow(&host, &b, 3.0 * theirs * cross, &op);
            let ours = f
                .path
                .iter()
                .zip(&f.path_v)
                .find(|((_, x), v)| (x[0] * v[1] - x[1] * v[0]).abs() < 0.05 * round * edge * v_c)
                .map(|((t, _), _)| (t / cross, f.bound_mass_at(*t)));
            eprintln!("{share} {round}: ours {ours:.2?}, simulated {theirs:.2}");
            let off = m::ln(ours.expect("it sinks").0 / theirs);
            assert!(off.abs() < 0.35, "{share} {round}: {off}");
            sum += off;
        }
    }
    assert!((sum / 12.0).abs() < 0.15, "{sum}");
}

/// A jolt as great as the whole binding energy frees a fifth of a halo, ten
/// times that 55 percent, a hundred times leaves about a fifth (van den Bosch
/// et al. 2018, section 4.1.1 and its summary).
#[test]
fn a_jolt_frees_part_of_a_halo_and_never_all() {
    let unshaken = unshaken();
    for (heat, freed) in [(1.0, 0.20), (10.0, 0.55), (100.0, 0.80)] {
        let ours = 1.0 - unshaken(heat);
        assert!((ours - freed).abs() < 0.07, "{heat}: {ours}");
    }
}

/// A companion hands over just the matter it fell in with, whichever way its
/// gas goes, and small ones run out of it first: those of 1e7 to 1e8 solar
/// masses of stars stop within about 2 Gyr, bigger ones go on for longer
/// (Fillingham et al. 2015, doi:10.1093/mnras/stv2058; Wetzel, Tollerud and
/// Weisz 2015, doi:10.1088/2041-8205/808/1/L27).
#[test]
fn companions_hand_over_what_they_had_and_small_ones_stop_first() {
    use crate::feed::Arrival::*;
    let w = world();
    let op = OrbitParams::default();
    let cosmic = w.c.p.omega_b / w.c.p.omega_m;
    let mut waits: [Vec<f64>; 2] = Default::default();
    let mut slowly = 0;
    for name in ["mw0", "mw1", "mw2", "mw3"] {
        let hs = haloes(&w);
        let h = hs.median(1.0e12, name);
        let (_, gp, galaxy) = host_of(&w, &h, &op);
        let p = AssemblyParams::default();
        let t = tree(&w.c, hs.seed, &h, 0.0, &p, Level::Chart).unwrap();
        let now = w.c.age_gyr();
        let (_, all) =
            crate::feed::members(&w.c, &hs, &gp, &op, &h, &galaxy, (&t, &[]), now).unwrap();
        for mb in &all {
            let (fell, at) = (mb.fell(), &mb.galaxy.now);
            let mut gave = 0.0;
            let mut lots = 0;
            for a in crate::feed::arrivals(&w.c, std::slice::from_ref(mb)) {
                gave += match a {
                    Halo { stars, .. } => stars,
                    Hot { gas, .. } => gas,
                    Merge { stars, gas, .. } => stars + gas,
                    Infall { gas, .. } => gas,
                    Pass { .. } => 0.0,
                };
                lots += usize::from(matches!(a, Hot { .. }));
            }
            if mb.fate.ended().1 == crate::infall::SURVIVES {
                let kept = mb.fate.kept.last().copied().unwrap_or(1.0);
                gave += kept * at.stars + at.gas + at.hot_msun;
            }
            let had = cosmic * mb.progenitor.mass_at_infall_msun;
            let had = had.max(fell.stars + fell.gas + fell.hot_msun);
            assert!((gave / had - 1.0).abs() < 1.0e-6, "{gave:e} of {had:e}");
            slowly += usize::from(lots > 3);
            // How long it went on for, or has so far.
            let bin = match fell.stars {
                x if (1.0e7..1.0e8).contains(&x) => 0,
                x if x >= 3.0e8 => 1,
                _ => continue,
            };
            let to = mb.fate.quench_gyr.unwrap_or(mb.ends());
            if mb.fate.quench_gyr.is_some() || to - fell.t_gyr > 2.0 {
                waits[bin].push(to - fell.t_gyr);
            }
        }
    }
    for w in &mut waits {
        w.sort_by(f64::total_cmp);
    }
    println!("Gyr until they stop: {waits:.2?}; {slowly} gave gas in over three lots");
    let [small, big] = waits.map(|w| w[w.len() / 2]);
    assert!((0.3..2.5).contains(&small), "{small}");
    assert!(big > 1.5 * small, "{big} against {small}");
    assert!(slowly > 10, "{slowly}");
}
