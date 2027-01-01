//! TX3: the system's dust, worked out from its own belts and comets
//! (shrinking worlds and thin air design section 7, "a system dust fact").
//!
//! Every belt grinds itself down: its bodies break one another in a
//! collisional cascade, and the mass that reaches grain sizes leaves at a
//! steady rate set by the size whose breaking time equals the system's age
//! ([`grinding_loss`]). A scattered reservoir hands
//! comets inward wherever a planet heavy enough to fling bodies about
//! (Safronov number at least 1) sits inside it; each comet breaks up where
//! its water ice wakes, and its rock and carbon become dust. All of that
//! dust spirals in under Poynting-Robertson drag and grinds itself down on
//! the way (block `sse.dust.collision_survival`). What is left at each
//! distance, and how fast it meets a body on a circular orbit there, is the
//! fact: mass per square metre each second, and speed.
//!
//! Checked, never tuned: the catalogued Solar System's measured reservoirs
//! give Earth an infall within a factor of a few of the measured 43 ± 14
//! tonnes a day (Carrillo-Sánchez et al. 2016), mostly from comets, as
//! measured. Each number is a row in `packs/base-small-bodies`
//! (`small_bodies.dust`), each simplification a fudge register row (TX3-*).
//! Nothing is stored: it is worked out when a system is read.
//!
//! Every one-line sum is a block of `packs/base-physics/formulas/dust.json`
//! run through the physics in force ([`Sums`]), so an edit to its formula
//! reaches the answer. The two answers that need a search (a belt's
//! grinding size and a grain's eccentricity as drag shrinks its orbit) are
//! Rust here: they iterate, an Equation does not.

use crate::settings::{CometSettings, Settings};
use crate::Host;
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_flow::Atom;
use sse_formation::leftovers::{Cloud, Spread, Tilt};
use std::sync::Arc;

impl Host {
    /// How long the star has shone, seconds.
    pub fn age_s(&self) -> f64 {
        self.age_myr * 1.0e6 * sse_core::sheet::YR_JULIAN
    }
}

/// The pack's dust numbers (`small_bodies.dust`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct DustSettings {
    /// Radius of the grains that carry the drifting mass, m.
    pub grain_radius_m: f64,
    /// Their bulk density, read from the sheet (`interplanetary-dust`).
    #[serde(default)]
    pub grain_density_kg_m3: f64,
    /// Radiation pressure efficiency of those grains.
    pub q_pr: f64,
    /// Differential size index of the drifting dust and of a cascade.
    pub size_index: f64,
    /// Benz and Asphaug 1999 Table 3 fits in SI [Q0 J/kg, a, B J m³/kg², b]:
    /// rock (basalt) and ice.
    pub rocky_fit: [f64; 4],
    pub icy_fit: [f64; 4],
    /// Share of a scattered reservoir's bodies that become comets.
    pub comet_share: f64,
    /// Formation cloud kinds whose bodies are on paths a planet hands inward.
    pub comet_kinds: Vec<String>,
    /// A planet scatters bodies when its Safronov number is at least this.
    pub scatterer_safronov: f64,
    /// Refractory share of a reservoir whose makeup is not known.
    pub refractory_default: f64,
    /// Inner edge of the worked range, AU at a Sun's luminosity (grains
    /// closer in sublimate; scales as √L).
    pub inner_au: f64,
    /// Steps of the march inward, and points kept in the answer.
    pub steps: usize,
    pub points: usize,
    /// The catalogued Solar System's measured reservoirs.
    pub sol: Vec<SolReservoir>,
}

/// One measured reservoir of the Solar System.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct SolReservoir {
    pub name: String,
    pub kind: String,
    pub a_au: [f64; 2],
    pub e: f64,
    pub i_deg: f64,
    pub over_1km: f64,
    pub largest_km: f64,
    /// Share of the mass that is rock; the bodies' density follows from the
    /// sheet's rock and ice and the collisions block's porosity, as a
    /// formation cloud's does.
    pub refractory: f64,
    pub icy: bool,
    pub src: String,
}

/// A reservoir the dust is made from, from formation's clouds or a measured table.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Reservoir {
    pub name: String,
    pub kind: String,
    pub a_min_au: f64,
    pub a_max_au: f64,
    pub e: f64,
    pub i_deg: f64,
    pub over_1km: f64,
    pub largest_km: f64,
    pub density_kg_m3: f64,
    pub refractory: f64,
    pub icy: bool,
}

/// A planet that may fling small bodies about.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Planet {
    pub name: String,
    pub a_au: f64,
    pub mass_kg: f64,
    pub radius_m: f64,
}

/// One source of dust.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Source {
    pub name: String,
    /// "grinding" (a belt's cascade) or "comets".
    pub kind: String,
    /// Where it releases dust, AU.
    pub from_au: f64,
    pub to_au: f64,
    pub kg_s: f64,
    pub why: String,
}

/// The dust at one distance.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Point {
    pub r_au: f64,
    /// Mass meeting each square metre of a gravity-free sphere on a
    /// circular orbit here each second, kg m⁻² s⁻¹.
    pub kg_m2_s: f64,
    /// Mass-weighted speed at which it meets that orbit, m/s.
    pub speed_m_s: f64,
    /// Dust mass per cubic metre, kg m⁻³.
    pub density_kg_m3: f64,
    /// Optical depth of the drifting grains, face on.
    pub optical_depth: f64,
    /// Each source's share of the mass meeting the orbit, in source order.
    pub shares: Vec<f64>,
}

/// The system's dust.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Dust {
    pub grain_radius_m: f64,
    /// Starlight's push over gravity on those grains.
    pub beta: f64,
    pub sources: Vec<Source>,
    pub profile: Vec<Point>,
    pub why: Vec<String>,
    pub refs: Vec<String>,
}

pub const REFS: [&str; 8] = [
    "Benz, W. and Asphaug, E. 1999, Icarus 142, 5: catastrophic disruption thresholds, Table 3",
    "Burns, J. A., Lamy, P. L. and Soter, S. 1979, Icarus 40, 1: radiation forces on small particles",
    "Wyatt, S. P. and Whipple, F. L. 1950, ApJ 111, 134: the Poynting-Robertson effect on meteor orbits",
    "Wyatt, M. C. 2005, A&A 433, 1007: the insignificance of P-R drag in detectable extrasolar planetesimal belts",
    "Wyatt, M. C. et al. 2007, ApJ 663, 365: steady state evolution of debris disks around A stars (the cascade's mass loss)",
    "Levison, H. F. and Duncan, M. J. 1997, Icarus 127, 13: from the Kuiper belt to Jupiter-family comets",
    "Love, S. G. and Brownlee, D. E. 1993, Science 262, 550: the terrestrial accretion of cosmic dust peaks near 200 µm",
    "Carrillo-Sánchez, J. D. et al. 2016, GRL 43, 11979: Jupiter-family comets give (80 ± 17)% of Earth's 43 ± 14 t/day",
];

fn mean_e(s: &Spread) -> f64 {
    match s {
        Spread::Rayleigh { sigma } => sigma * m::sqrt(m::PI / 2.0),
        Spread::Uniform { lo, hi } => 0.5 * (lo + hi),
        Spread::Thermal => 2.0 / 3.0,
    }
}

/// Reservoirs from formation's clouds: those that orbit the star in a disc
/// (an isotropic shell, a planet's rings and irregular moons are left out).
pub fn reservoirs_of(clouds: &[Cloud], s: &Settings) -> Vec<Reservoir> {
    let rho_g = s.makeup.grain_density_kg_m3;
    let porosity = s.collisions.porosity_monolith;
    let ds = s.dust.as_ref();
    clouds
        .iter()
        .filter(|c| c.around.is_none() || c.kind == "trojans")
        .filter_map(|c| {
            let i_deg = match c.i {
                Tilt::Rayleigh { sigma_deg } => sigma_deg * m::sqrt(m::PI / 2.0),
                Tilt::Isotropic => return None,
            };
            let kg: Vec<f64> = c.solid.iter().map(|x| *x as f64).collect();
            let total: f64 = kg.iter().sum();
            if total <= 0.0 {
                return None;
            }
            let groups = [kg[0], kg[1], kg[2], kg[3] + kg[4] + kg[5]];
            let vol: f64 = groups
                .iter()
                .zip(rho_g.iter())
                .map(|(g, r)| if *r > 0.0 { g / r } else { 0.0 })
                .sum();
            let grain = if vol > 0.0 { total / vol } else { 1000.0 };
            let refractory = (groups[0] + groups[1] + groups[2]) / total;
            Some(Reservoir {
                name: format!("{} {}", c.kind.replace('-', " "), c.address),
                kind: c.kind.clone(),
                a_min_au: c.a_min_au,
                a_max_au: c.a_max_au,
                e: mean_e(&c.e),
                i_deg,
                over_1km: c.over_1km,
                largest_km: c.largest_km,
                density_kg_m3: grain * (1.0 - porosity),
                refractory: if refractory.is_finite() {
                    refractory
                } else {
                    ds.map_or(0.5, |d| d.refractory_default)
                },
                icy: groups[3] >= 0.5 * total,
            })
        })
        .collect()
}

/// The catalogued Solar System's measured reservoirs.
pub fn sol_reservoirs(s: &Settings) -> Vec<Reservoir> {
    let Some(ds) = s.dust.as_ref() else {
        return vec![];
    };
    let [_, rock, _, ice] = s.makeup.grain_density_kg_m3;
    let porosity = s.collisions.porosity_monolith;
    let bulk = |r: f64| {
        let r = r.clamp(0.0, 1.0);
        (1.0 - porosity) / (r / rock + (1.0 - r) / ice)
    };
    ds.sol
        .iter()
        .map(|r| Reservoir {
            name: r.name.clone(),
            kind: r.kind.clone(),
            a_min_au: r.a_au[0],
            a_max_au: r.a_au[1],
            e: r.e,
            i_deg: r.i_deg,
            over_1km: r.over_1km,
            largest_km: r.largest_km,
            density_kg_m3: bulk(r.refractory),
            refractory: r.refractory,
            icy: r.icy,
        })
        .collect()
}

/// Whether a planet flings about what it meets (Safronov number).
// plumbing: one comparison, shared with arrivals.rs
pub(crate) fn throws(p: &Planet, star_kg: f64, au: f64, least: f64) -> bool {
    p.a_au > 0.0 && p.radius_m > 0.0 && p.mass_kg / star_kg * (p.a_au * au / p.radius_m) >= least
}

fn water_onset_au(host: &Host, c: &CometSettings) -> f64 {
    c.volatiles
        .iter()
        .find(|v| v.id == "h2o")
        .map(|v| crate::comet::onset_au(v, 0.04, host, c, c.onset_insolation_share))
        .unwrap_or(0.0)
}

/// A constant of the sheet in force (the shipped sheet outside a call).
fn sheet(id: &str) -> f64 {
    static BASE: std::sync::OnceLock<sse_reference::Reference> = std::sync::OnceLock::new();
    sse_physics::constant(id)
        .or_else(|| {
            BASE.get_or_init(sse_reference::Reference::base)
                .constant(id)
        })
        .unwrap_or(f64::NAN)
}

/// The dust blocks in force, fetched once for a march.
struct Sums {
    beta: Arc<dyn Atom>,
    sigma: Arc<dyn Atom>,
    boost: Arc<dyn Atom>,
    survive: Arc<dyn Atom>,
    qstar: Arc<dyn Atom>,
    meet: Arc<dyn Atom>,
    flux: Arc<dyn Atom>,
    feed: Arc<dyn Atom>,
}

impl Sums {
    fn load() -> Option<Sums> {
        use sse_physics::block;
        Some(Sums {
            beta: block("sse.dust.radiation_beta")?,
            sigma: block("sse.dust.drift_surface_density")?,
            boost: block("sse.dust.collision_boost")?,
            survive: block("sse.dust.collision_survival")?,
            qstar: block("sse.dust.disruption_threshold")?,
            meet: block("sse.dust.encounter_speed")?,
            flux: block("sse.dust.impact_flux")?,
            feed: block("sse.dust.comet_feed")?,
        })
    }
}

/// A block's first output (NaN when it cannot be worked out, which every
/// comparison downstream then refuses).
fn one(a: &Arc<dyn Atom>, inputs: &[f64]) -> f64 {
    a.eval(inputs, &[])
        .ok()
        .and_then(|v| v.first().copied())
        .unwrap_or(f64::NAN)
}

/// Mass in a size law N(>D) = n1 (D / 1 km)^−2.5 held by bodies smaller
/// than `d_km`, kg (bulk density `rho`): (5/6) π ρ n1 D^½ km³.
pub fn mass_below(n1: f64, rho: f64, d_km: f64) -> f64 {
    5.0 / 6.0 * m::PI * rho * 1.0e9 * n1.max(0.0) * m::sqrt(d_km.max(0.0))
}

/// A belt, for its grinding.
pub struct Belt {
    /// Bodies over 1 km.
    pub over_1km: f64,
    /// Largest body, km.
    pub largest_km: f64,
    /// Bulk density, kg/m³.
    pub rho: f64,
    /// Encounter speed of its bodies, m/s.
    pub v: f64,
    /// Volume it fills, m³.
    pub volume_m3: f64,
    /// Benz and Asphaug fit in SI: Q0 (J/kg), a, B (J m³/kg²), b.
    pub q_fit: [f64; 4],
    pub age_s: f64,
}

/// What a belt grinding down loses each second. Bodies of size D break
/// once in t_c(D) = 1 / (P (D/2)² N(>D_cc)), with the intrinsic collision
/// rate P = π v / V for the belt's volume V, and D_cc = D (2 Q*/v²)^(1/3)
/// the smallest body that breaks it (Q* from `q_star(D m, ρ, fit)`, the
/// block `sse.dust.disruption_threshold`). Below the size D_eq whose t_c
/// equals the system's age the cascade has reached its steady state, and
/// the mass held there passes through it once per t_c(D_eq) (Dohnanyi
/// 1969; Wyatt et al. 2007). Returns (kg/s, D_eq km, t_c(D_eq) s).
pub fn grinding_loss(b: &Belt, q_star: impl Fn(f64) -> f64) -> (f64, f64, f64) {
    if b.over_1km <= 0.0 || b.volume_m3 <= 0.0 || b.v <= 0.0 || b.age_s <= 0.0 {
        return (0.0, 0.0, f64::INFINITY);
    }
    let p = m::PI * b.v / b.volume_m3;
    let tc = |d_km: f64| {
        let q = q_star(d_km * 1000.0);
        let dcc = d_km * m::cbrt(2.0 * q / (b.v * b.v));
        let n = b.over_1km * m::pow(dcc.max(1e-12), -2.5);
        let r = 500.0 * d_km;
        1.0 / (p * r * r * n)
    };
    let top = b.largest_km.max(1e-3);
    let d_eq = if tc(top) <= b.age_s {
        top
    } else {
        let (mut lo, mut hi) = (m::ln(1.0e-6), m::ln(top));
        for _ in 0..80 {
            let mid = 0.5 * (lo + hi);
            if tc(m::exp(mid)) > b.age_s {
                hi = mid;
            } else {
                lo = mid;
            }
        }
        m::exp(0.5 * (lo + hi))
    };
    let t = tc(d_eq).max(1.0);
    (mass_below(b.over_1km, b.rho, d_eq) / t, d_eq, t)
}

/// A grain's eccentricity once drag has shrunk its orbit from `a0` (where it
/// had `e0`) to `a`: Poynting-Robertson drag keeps a (1 − e²) e^(−4/5)
/// fixed (Wyatt and Whipple 1950), so orbits round off as they shrink.
pub fn drift_eccentricity(e0: f64, a0: f64, a: f64) -> f64 {
    if e0 <= 0.0 || a0 <= 0.0 || a <= 0.0 {
        return 0.0;
    }
    let e0 = e0.min(0.999);
    if a >= a0 {
        return e0;
    }
    let keep = a0 * (1.0 - e0 * e0) * m::pow(e0, -0.8);
    let f = |e: f64| a * (1.0 - e * e) * m::pow(e, -0.8);
    let (mut lo, mut hi) = (1.0e-12, e0);
    for _ in 0..60 {
        let mid = 0.5 * (lo + hi);
        if f(mid) > keep {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    0.5 * (lo + hi)
}

struct Parcel {
    src: usize,
    kg_s: f64,
    a0: f64,
    e0: f64,
}

/// The system's dust, or None when the pack carries no dust numbers or
/// nothing makes any.
pub fn dust(
    reservoirs: &[Reservoir],
    planets: &[Planet],
    host: &Host,
    s: &Settings,
) -> Option<Dust> {
    let ds = s.dust.as_ref()?;
    let c = &s.comet;
    let (g, cl, au) = (sheet("G"), sheet("c"), c.au_m);
    let m_kg = host.mass_msun * sheet("M_sun");
    let l_w = host.luminosity_lsun * sheet("L_sun");
    let gm = g * m_kg;
    let age_s = host.age_s();
    if gm <= 0.0 || l_w <= 0.0 || age_s <= 0.0 {
        return None;
    }
    let sums = Sums::load()?;
    let beta = one(
        &sums.beta,
        &[
            l_w,
            m_kg,
            ds.grain_radius_m,
            ds.grain_density_kg_m3,
            ds.q_pr,
        ],
    );
    if beta.is_nan() || beta <= 0.0 {
        return None;
    }
    let kappa = 3.0 / (4.0 * ds.grain_density_kg_m3 * ds.grain_radius_m);
    let mut why = vec![];
    let mut sources: Vec<Source> = vec![];
    // Release geometry per source: (orbit's eccentricity at release, its
    // tilt, comet aphelion when it is a comet stream).
    let mut geo: Vec<(f64, f64, Option<f64>)> = vec![];

    // Belts grinding down.
    for r in reservoirs {
        let mid = 0.5 * (r.a_min_au + r.a_max_au) * au;
        let vk = m::sqrt(gm / mid);
        let si = m::sin(r.i_deg.to_radians());
        let v = vk * m::sqrt(r.e * r.e + si * si);
        let width = (r.a_max_au - r.a_min_au) * au + 2.0 * r.e * mid;
        let volume = 2.0 * m::PI * mid * width * 2.0 * mid * si.max(1e-3);
        let fit = if r.icy { ds.icy_fit } else { ds.rocky_fit };
        let belt = Belt {
            over_1km: r.over_1km,
            largest_km: r.largest_km,
            rho: r.density_kg_m3,
            v,
            volume_m3: volume,
            q_fit: fit,
            age_s,
        };
        let (kg_s, d_eq, tc) = grinding_loss(&belt, |d_m| {
            one(
                &sums.qstar,
                &[d_m, r.density_kg_m3, fit[0], fit[1], fit[2], fit[3]],
            )
        });
        if kg_s > 0.0 {
            sources.push(Source {
                name: r.name.clone(),
                kind: "grinding".into(),
                from_au: r.a_min_au,
                to_au: r.a_max_au,
                kg_s,
                why: format!(
                    "{} grinds itself down: bodies below {:.1} km have broken and re-formed within the system's age (once in {:.1} Gyr at that size, meeting at {:.1} km/s), so their mass passes through to dust at {:.3} t a second",
                    r.name,
                    d_eq,
                    tc / (1.0e9 * sse_core::sheet::YR_JULIAN),
                    v / 1000.0,
                    kg_s / 1000.0
                ),
            });
            geo.push((r.e, r.i_deg, None));
        }
    }

    // Comets handed inward by a planet able to fling them.
    let scatterer = planets
        .iter()
        .filter(|p| throws(p, m_kg, au, ds.scatterer_safronov))
        .map(|p| (p.a_au, p.name.clone()))
        .fold(None::<(f64, String)>, |acc, x| match acc {
            Some(a) if a.0 <= x.0 => Some(a),
            _ => Some(x),
        });
    let r_w = water_onset_au(host, c);
    for r in reservoirs
        .iter()
        .filter(|r| ds.comet_kinds.contains(&r.kind))
    {
        let Some((a_g, gname)) = scatterer.clone() else {
            why.push(format!(
                "{} holds comets, but no planet is heavy enough for its orbit to fling them inward, so none arrive",
                r.name
            ));
            continue;
        };
        if r_w <= 0.0 || r_w >= a_g {
            why.push(format!(
                "{}'s comets are handed in by {gname}, but water ice does not wake inside its orbit, so they shed little dust",
                r.name
            ));
            continue;
        }
        // Only bodies common enough to arrive at least once while their dust
        // drifts in are counted: rarer, larger ones come as single events.
        let rate = ds.comet_share / age_s;
        let t_drift = cl * (r_w * au) * (r_w * au) / (4.0 * beta * gm);
        let d_top = m::pow((r.over_1km * rate * t_drift).max(1e-30), 1.0 / 2.5).min(r.largest_km);
        let mass = mass_below(r.over_1km, r.density_kg_m3, d_top);
        let kg_s = one(&sums.feed, &[mass, age_s, r.refractory, ds.comet_share]);
        if kg_s.is_nan() || kg_s <= 0.0 {
            continue;
        }
        sources.push(Source {
            name: format!("comets from {}", r.name),
            kind: "comets".into(),
            from_au: ds.inner_au * m::sqrt(host.luminosity_lsun),
            to_au: r_w,
            kg_s,
            why: format!(
                "{gname} hands {}'s bodies inward as comets ({:.0}% of them over the system's age); they break up inside {:.1} AU, where water ice wakes, and their rock and carbon ({:.0}%) become dust: {:.1} t a second from bodies up to {:.0} km",
                r.name,
                ds.comet_share * 100.0,
                r_w,
                r.refractory * 100.0,
                kg_s / 1000.0,
                d_top
            ),
        });
        geo.push((0.0, r.i_deg, Some(a_g)));
    }
    if sources.is_empty() {
        return None;
    }

    // March inward on a log grid, adding each source where it releases and
    // grinding the drifting dust down on the way.
    let r_in = ds.inner_au * m::sqrt(host.luminosity_lsun);
    let r_out = sources.iter().map(|x| x.to_au).fold(0.0, f64::max) * 1.05;
    if r_out <= r_in {
        return None;
    }
    let n = ds.steps.max(8);
    let grid: Vec<f64> = (0..n)
        .map(|k| r_out * m::pow(r_in / r_out, k as f64 / (n - 1) as f64))
        .collect();
    let bins = 8usize;
    let mut parcels: Vec<Parcel> = vec![];
    let mut out: Vec<Point> = vec![];
    let every = (n / ds.points.max(2)).max(1);
    let f = ds.rocky_fit;
    let q_grain = one(
        &sums.qstar,
        &[
            2.0 * ds.grain_radius_m,
            ds.grain_density_kg_m3,
            f[0],
            f[1],
            f[2],
            f[3],
        ],
    );
    let q_rock = |v: f64| one(&sums.boost, &[v, q_grain, ds.size_index]).max(1.0);
    for (k, &r) in grid.iter().enumerate() {
        if k > 0 {
            let prev = grid[k - 1];
            for (j, src) in sources.iter().enumerate() {
                let (lo, hi) = (src.from_au.max(r), src.to_au.min(prev));
                if hi <= lo || src.to_au <= src.from_au {
                    continue;
                }
                let kg = src.kg_s * (hi - lo) / (src.to_au - src.from_au);
                let at = m::sqrt(lo * hi);
                let e0 = match geo[j].2 {
                    Some(a_g) => (a_g - at) / (a_g + at),
                    None => geo[j].0,
                };
                // Keep a few parcels per source: merge into the one released
                // in the same log bin.
                let bin_w = m::ln(src.to_au / src.from_au.max(1e-9)) / bins as f64;
                let b = if bin_w > 0.0 {
                    m::floor(m::ln(at / src.from_au.max(1e-9)) / bin_w)
                } else {
                    0.0
                };
                let a_bin = src.from_au * m::exp((b + 0.5) * bin_w);
                match parcels
                    .iter_mut()
                    .find(|p| p.src == j && (p.a0 - a_bin).abs() < 1e-9 * a_bin)
                {
                    Some(p) => p.kg_s += kg,
                    None => parcels.push(Parcel {
                        src: j,
                        kg_s: kg,
                        a0: a_bin,
                        e0,
                    }),
                }
            }
            let (v, _) = speed_and_tilt(&sums, &parcels, &geo, r, gm, au);
            let boost = q_rock(v);
            let total: f64 = parcels.iter().map(|p| p.kg_s).sum();
            let left = one(
                &sums.survive,
                &[
                    total,
                    (prev - r) * au,
                    m::sqrt(prev * r) * au,
                    beta,
                    m_kg,
                    ds.grain_radius_m,
                    ds.grain_density_kg_m3,
                    boost,
                ],
            );
            let keep = if total > 0.0 && left.is_finite() {
                left / total
            } else {
                1.0
            };
            for p in &mut parcels {
                p.kg_s *= keep;
            }
        }
        if k % every == 0 || k + 1 == n {
            out.push(point(
                &sums,
                &parcels,
                &geo,
                sources.len(),
                r,
                (beta, m_kg, gm),
                kappa,
                au,
            ));
        }
    }
    out.reverse();
    let from_1au = |r: f64| m::ln(r.max(1e-12)).abs();
    if let Some(e) = out.iter().min_by(|a, b| {
        from_1au(a.r_au)
            .partial_cmp(&from_1au(b.r_au))
            .unwrap_or(std::cmp::Ordering::Equal)
    }) {
        let top = e
            .shares
            .iter()
            .enumerate()
            .max_by(|a, b| a.1.partial_cmp(b.1).unwrap_or(std::cmp::Ordering::Equal))
            .map(|(i, s)| (sources[i].name.clone(), *s));
        if let Some((name, share)) = top {
            why.push(format!(
                "at {:.2} AU most of the dust ({:.0}%) is from {name}; it meets an orbit there at {:.1} km/s",
                e.r_au,
                share * 100.0,
                e.speed_m_s / 1000.0
            ));
        }
    }
    why.insert(
        0,
        format!(
            "grains about {:.0} µm across carry most of the dust's mass; starlight pushes them with {:.4} of the star's pull, so their orbits shrink and they spiral in, breaking one another on the way",
            ds.grain_radius_m * 2.0e6,
            beta
        ),
    );
    Some(Dust {
        grain_radius_m: ds.grain_radius_m,
        beta,
        sources,
        profile: out,
        why,
        refs: REFS.iter().map(|x| x.to_string()).collect(),
    })
}

fn parcel_speed(k: &Sums, p: &Parcel, geo: &[(f64, f64, Option<f64>)], r: f64, vk: f64) -> f64 {
    let e = drift_eccentricity(p.e0, p.a0, r);
    one(&k.meet, &[vk, e, geo[p.src].1.to_radians()])
}

fn speed_and_tilt(
    k: &Sums,
    parcels: &[Parcel],
    geo: &[(f64, f64, Option<f64>)],
    r: f64,
    gm: f64,
    au: f64,
) -> (f64, f64) {
    let vk = m::sqrt(gm / (r * au));
    let (mut vs, mut is, mut w) = (0.0, 0.0, 0.0);
    for p in parcels {
        vs += p.kg_s * parcel_speed(k, p, geo, r, vk);
        is += p.kg_s * geo[p.src].1;
        w += p.kg_s;
    }
    if w > 0.0 {
        (vs / w, is / w)
    } else {
        (0.0, 0.0)
    }
}

#[allow(clippy::too_many_arguments)]
fn point(
    k: &Sums,
    parcels: &[Parcel],
    geo: &[(f64, f64, Option<f64>)],
    n_src: usize,
    r: f64,
    (beta, m_kg, gm): (f64, f64, f64),
    kappa: f64,
    au: f64,
) -> Point {
    let vk = m::sqrt(gm / (r * au));
    let mut flux = vec![0.0; n_src];
    let (mut rho_t, mut sig_t, mut fu) = (0.0, 0.0, 0.0);
    for p in parcels {
        let sig = one(&k.sigma, &[p.kg_s, beta, m_kg]);
        let h = m::sin(geo[p.src].1.to_radians()).max(1e-3);
        let rho = sig / (2.0 * r * au * h);
        let u = parcel_speed(k, p, geo, r, vk);
        let fl = one(&k.flux, &[rho, u, 0.0]);
        flux[p.src] += fl;
        rho_t += rho;
        sig_t += sig;
        fu += fl * u;
    }
    let total: f64 = flux.iter().sum();
    Point {
        r_au: r,
        kg_m2_s: total,
        speed_m_s: if total > 0.0 { fu / total } else { 0.0 },
        density_kg_m3: rho_t,
        optical_depth: kappa * sig_t,
        shares: flux
            .iter()
            .map(|x| if total > 0.0 { x / total } else { 0.0 })
            .collect(),
    }
}

impl Dust {
    /// The dust at `r_au`, read between the kept points (in log r): mass per
    /// square metre each second meeting a gravity-free sphere, density and
    /// speed. None outside the worked range.
    pub fn at(&self, r_au: f64) -> Option<(f64, f64, f64)> {
        let p = &self.profile;
        if p.len() < 2 || r_au < p[0].r_au || r_au > p[p.len() - 1].r_au {
            return None;
        }
        let k = p.windows(2).position(|w| r_au <= w[1].r_au)?;
        let (a, b) = (&p[k], &p[k + 1]);
        let t = if b.r_au > a.r_au {
            m::ln(r_au / a.r_au) / m::ln(b.r_au / a.r_au)
        } else {
            0.0
        };
        let lerp = |x: f64, y: f64| x + (y - x) * t;
        let lg = |x: f64, y: f64| {
            if x > 0.0 && y > 0.0 {
                m::exp(lerp(m::ln(x), m::ln(y)))
            } else {
                lerp(x, y)
            }
        };
        Some((
            lg(a.kg_m2_s, b.kg_m2_s),
            lg(a.density_kg_m3, b.density_kg_m3),
            lerp(a.speed_m_s, b.speed_m_s),
        ))
    }

    /// What reaches a world at `r_au` with escape speed `v_esc`: mass per
    /// square metre of its ground each second (its gravity focuses the
    /// dust) and the speed it arrives at.
    pub fn on_world(&self, r_au: f64, v_esc: f64) -> Option<(f64, f64)> {
        let (_, rho, u) = self.at(r_au)?;
        if u <= 0.0 {
            return None;
        }
        let flux = sse_physics::run("sse.dust.impact_flux", &[rho, u, v_esc]).ok()?;
        Some((*flux.first()?, m::sqrt(u * u + v_esc * v_esc)))
    }
}
