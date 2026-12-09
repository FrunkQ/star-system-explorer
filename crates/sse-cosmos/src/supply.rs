//! GW0: what the web knows about a halo's feeding, read where the halo's
//! matter started (track GW, design `SSE4-galaxies-fed-by-the-web-design.md`
//! section 4.1). A pure door: nothing reads it yet. GW0's report
//! (`gw0_tests`) measures whether its signal is strong enough, and of the
//! right sign, to drive a halo's growth (the stall clock) before GW1 wires it.
//!
//! The criterion is Borzyszkowski, Porciani, Romano-Diaz and Garaldi 2017
//! (MNRAS 469, 594; arXiv:1610.04231) section 3.5, eqs. 3 and 4, read at
//! source: walk the linear field at the halo's starting point from large
//! smoothing masses to small; a shell of mass M_s joins the halo when its
//! linear overdensity, grown, first reaches the spherical threshold 1.686,
//! but only while the tidal ellipticity e = (lambda1 - lambda3) / (2 delta)
//! is below 0.5 (equivalently delta > lambda1 - lambda3); otherwise the halo
//! keeps its earlier mass. Their zoom haloes (a few 1e11 / h) came out
//! within 11% in collapse time and 19% in mass; the spherical threshold
//! alone overestimates stalled haloes' masses about threefold.
//!
//! The web's octaves are a factor two apart in spacing (eight in mass), so
//! the field at a shell between two octaves is read by linear interpolation
//! in ln R between them (shortcut, fudge register).

use crate::haloes::{Halo, Haloes};
use crate::web::{Cache, Environment, Web};
use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// Spherical collapse threshold (Borzyszkowski et al. 2017 B_SC).
pub const DELTA_C: f64 = 1.686;
/// Their growth condition: a shell joins only below this ellipticity.
pub const E_MAX: f64 = 0.5;
/// Equal-volume top-hat radius of a cube of side L (as the web's own).
const CELL_RADIUS: f64 = 0.620_350_490_899_400_1;
/// Shells read: from 1/64 of today's mass to 8 times it, a factor two apart.
const SHELL_LO: i32 = -6;
const SHELL_HI: i32 = 3;

/// The linear field at one smoothing shell round the halo's starting point.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct Shell {
    /// Mass inside the shell at the mean density, solar masses.
    pub mass: f64,
    /// Lagrangian (comoving) radius, Mpc.
    pub r_mpc: f64,
    /// Linear overdensity today (D = 1).
    pub delta: f64,
    /// Tidal eigenvalues today, largest first (they sum to delta).
    pub lambda: [f64; 3],
}

impl Shell {
    /// Tidal ellipticity e = (lambda1 - lambda3) / (2 delta) (their eq. 3);
    /// infinite where the shell is not overdense.
    pub fn ellipticity(&self) -> f64 {
        if self.delta > 0.0 {
            (self.lambda[0] - self.lambda[2]) / (2.0 * self.delta)
        } else {
            f64::INFINITY
        }
    }

    /// The growth D at which the shell collapses (spherically), if ever.
    pub fn collapse_growth(&self) -> Option<f64> {
        (self.delta > 0.0).then(|| DELTA_C / self.delta)
    }
}

/// What the web says about one halo's feeding.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct WebNumbers {
    /// Shells from small to large mass.
    pub shells: Vec<Shell>,
    /// The halo's mass at growth D by the Borzyszkowski walk, at each shell's
    /// collapse date: (D, mass), D rising. Empty when no shell collapses.
    pub walk: Vec<(f64, f64)>,
    /// The walk's mass today (D = 1); zero if nothing has collapsed.
    pub walk_mass: f64,
    /// The growth after which the walk's mass no longer rises before today:
    /// the stall date (None: still growing at D = 1).
    pub stall_growth: Option<f64>,
    /// Growth at which the walk reached half its mass of today.
    pub half_growth: Option<f64>,
    /// Ellipticity of the first shell beyond today's mass (the next matter out).
    pub e_next: f64,
    /// Borzyszkowski's growth margin on that shell, delta - (lambda1 - lambda3),
    /// in units of the field's spread there: below zero the web's shear
    /// keeps the next matter out (finite everywhere, unlike e; the
    /// fallback's rank statistic).
    pub margin_next: f64,
    /// T-web class today at the cell's smoothing round the halo (Hahn et al. 2007's scale, about 2 Mpc).
    pub environment: Environment,
    /// Drift today, km/s (the GZ15 place's velocity).
    pub drift_kms: [f64; 3],
}

/// The field at the smoothing radius `r` round `x`: delta and the tidal
/// eigenvalues, interpolated in ln R between the two octaves either side.
fn field_at(web: &Web, cache: &mut Cache, x: [f64; 3], r: f64) -> ([f64; 3], f64) {
    let n = web.params.octaves;
    let rj = |j: u32| CELL_RADIUS * web.spacing(j);
    // Coarsest octave j whose radius is at most r, then the one above.
    let mut j = 0;
    while j + 1 < n && rj(j + 1) >= r {
        j += 1;
    }
    let read = |cache: &mut Cache, j: u32| {
        let l = web.tidal_eigenvalues(cache, x, j);
        (l, l[0] + l[1] + l[2])
    };
    let (la, da) = read(cache, j);
    if j + 1 >= n || r >= rj(j) {
        return (la, da);
    }
    let (lb, db) = read(cache, j + 1);
    let t = (m::ln(rj(j)) - m::ln(r)) / (m::ln(rj(j)) - m::ln(rj(j + 1)));
    let mix = |a: f64, b: f64| a + (b - a) * t;
    (
        [mix(la[0], lb[0]), mix(la[1], lb[1]), mix(la[2], lb[2])],
        mix(da, db),
    )
}

/// GW0's door: the web's numbers for a halo, from where its matter started.
/// Pure: the same halo gives the same numbers in any order.
pub fn web_numbers(hs: &Haloes, cache: &mut Cache, h: &Halo) -> WebNumbers {
    let c = hs.cosmo;
    let web = hs.web;
    let shells: Vec<Shell> = (SHELL_LO..=SHELL_HI)
        .map(|k| {
            let mass = h.mass * m::pow(2.0, f64::from(k));
            let r = c.radius_of_mass(mass);
            let (lambda, delta) = field_at(web, cache, h.position, r);
            Shell {
                mass,
                r_mpc: r,
                delta,
                lambda,
            }
        })
        .collect();
    // The walk: at a growth D the halo holds the largest shell that has
    // collapsed by then, provided that shell was let in (e < 0.5) at its
    // own up-crossing; otherwise it keeps its earlier mass. Shells are
    // visited in the order they collapse.
    let mut events: Vec<(f64, usize)> = shells
        .iter()
        .enumerate()
        .filter_map(|(i, s)| s.collapse_growth().map(|d| (d, i)))
        .collect();
    events.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
    let mut walk = vec![];
    let mut mass = 0.0_f64;
    for (d, i) in events {
        let s = &shells[i];
        if s.mass > mass && s.ellipticity() < E_MAX {
            mass = s.mass;
            walk.push((d, mass));
        }
    }
    let now: Vec<&(f64, f64)> = walk.iter().filter(|w| w.0 <= 1.0).collect();
    let walk_mass = now.last().map_or(0.0, |w| w.1);
    // Still growing if a later shell joins in the future of the walk.
    let grows_later = walk.iter().any(|w| w.0 > 1.0);
    let stall_growth = if grows_later {
        None
    } else {
        now.last().map(|w| w.0)
    };
    let half_growth = now.iter().find(|w| w.1 >= 0.5 * walk_mass).map(|w| w.0);
    let next = shells.iter().find(|s| s.mass > h.mass * 1.001);
    let e_next = next.map_or(f64::INFINITY, Shell::ellipticity);
    let margin_next = next.map_or(0.0, |s| {
        (s.delta - (s.lambda[0] - s.lambda[2])) / c.sigma_m(s.mass).max(1.0e-9)
    });
    // T-web class at about 2 Mpc (Hahn et al. 2007 smooth at 2 Mpc / h).
    let mut j = 0;
    while j + 1 < web.params.octaves && web.spacing(j + 1) >= 2.0 {
        j += 1;
    }
    let th = web.threshold(j, 1.0);
    let environment = web.environment_with(cache, h.position, j, 1.0, th);
    let drift_kms = hs.place(cache, h, 1.0).velocity_kms;
    WebNumbers {
        shells,
        walk,
        walk_mass,
        stall_growth,
        half_growth,
        e_next,
        margin_next,
        environment,
        drift_kms,
    }
}

/// GW1, the fallback of design section 4.1 (GW0's decision): the web's
/// shear on the next shell out (twice today's mass), lambda1 - lambda3, in
/// units of the field's spread there. Strong shear holds the next matter
/// off (Borzyszkowski et al. 2017: stalled haloes come from strongly
/// aspherical patches); weak shear, in knots and in voids alike, lets the
/// halo keep growing. Two tidal reads.
pub fn shear(hs: &Haloes, cache: &mut Cache, h: &Halo) -> f64 {
    let mass = 2.0 * h.mass;
    let r = hs.cosmo.radius_of_mass(mass);
    let (l, _) = field_at(hs.web, cache, h.position, r);
    (l[0] - l[2]) / hs.cosmo.sigma_m(mass).max(1.0e-9)
}

/// The shear as a standard normal deviate, sign turned so that weak shear
/// (still growing, forms late) is positive: its rank among a Gaussian
/// field's shears (Doroshkevich's tensor statistics, 20,000 fixed draws,
/// the same table on every device), through the normal quantile. A rank at
/// a point of the field, so the same in any order and with no neighbour
/// cells read.
pub fn growth_deviate(shear: f64) -> f64 {
    static TABLE: std::sync::OnceLock<Vec<f64>> = std::sync::OnceLock::new();
    let t = TABLE.get_or_init(|| {
        let u = sse_core::Address::universe("gw1-shear").expect("valid");
        let d = crate::web::tweb_draws(&sse_core::Seed::from_text("gw1-shear"), &u).expect("draws");
        let mut v: Vec<f64> = d.iter().map(|l| l[0] - l[2]).collect();
        v.sort_by(f64::total_cmp);
        v
    });
    let below = t.partition_point(|x| *x < shear) as f64;
    let p = (below + 0.5) / (t.len() as f64 + 1.0);
    -sse_resolve::dist::std_normal_quantile(p)
}
