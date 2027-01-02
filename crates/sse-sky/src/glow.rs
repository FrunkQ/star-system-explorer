//! The glow map (night sky design section 5, stage Y3 part 2): the light of
//! every star the sky draw does not show, integrated along each pixel's
//! sight line and dimmed by the dust in front.
//!
//! No double counting. The draw (Y2) shows a star when it lies inside its
//! class's walk radius and is at least as bright as the limit. So a star's
//! light goes into the glow exactly when it lies beyond its class's radius,
//! or inside it but fainter than the limit. The stars are not drawn here:
//! each step reads the envelope's system density and the place's light mix
//! (`Stars::light_grid`, the count tree's own quadrature) and adds the
//! expected light of the members that pass that test.
//!
//! Transfer: I_λ = (1/4π) ∫ n(s) Σ L_λ e^(−τ_λ(s)) ds, with τ_λ from the
//! same dust column the draw uses (`SkyParams`: gas times 10^[Fe/H] per
//! magnitude of A_V) spread over wavelength by `sse.light.dust_extinction`.

use crate::healpix::Grid;
use serde::{Deserialize, Serialize};
use sse_atoms::extinction::ccm_ratio;
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::quantity::consts::{C, L_SUN};
use sse_cosmos::glow_mix::LightPoint;
use sse_cosmos::layers::ByAge;
use sse_cosmos::remains::Strands;
use sse_cosmos::sky::SkyParams;
use sse_cosmos::stars::Stars;
use sse_light::photometry::{ab_magnitude, photometry_of, Sight, AB_ZERO};
use sse_light::{planck, Passband, SIGMA};
use std::cell::RefCell;
use std::collections::BTreeMap;

/// Magnitudes of extinction per unit optical depth: 2.5 log₁₀ e.
const MAG_PER_TAU: f64 = 2.5 / core::f64::consts::LN_10;

/// What a glow map is asked for.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct GlowSettings {
    /// HEALPix resolution (nside 32 is 12,288 pixels).
    pub nside: u64,
    /// Steps along each sight line, spaced evenly in log distance.
    pub steps: usize,
    pub near_pc: f64,
    pub far_pc: f64,
    /// Width of the radius bins the light mix is cached in, kpc.
    pub mix_bin_kpc: f64,
    /// One eighth of the map (0 to 7, default all): that run of the pixels
    /// in RING order, so a long read can be asked in eight short ones.
    pub part: Option<u8>,
    /// The most of a pixel's light that torn galaxies' thinnest streams may
    /// be left out for, as a share (0: every one is read). A sight line
    /// passes thousands of them, nearly all far too faint to see.
    pub leave_out: f64,
    /// Leave every strand of the torn galaxies out and answer with what each
    /// would add instead (`Apart`), for a picture to add up itself.
    #[serde(skip_serializing_if = "core::ops::Not::not")]
    pub strands_apart: bool,
}

impl Default for GlowSettings {
    fn default() -> Self {
        GlowSettings {
            nside: 32,
            steps: 96,
            near_pc: 1.0,
            far_pc: 30_000.0,
            mix_bin_kpc: 0.25,
            part: None,
            leave_out: 1.0e-2,
            strands_apart: false,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct GlowMap {
    pub nside: u64,
    pub bands: Vec<String>,
    /// Each class's walk radius the draw used, pc.
    pub radii_pc: Vec<f64>,
    /// Per band, per pixel (RING order; the part's own when one was asked):
    /// I_λ at the band's effective
    /// wavelength, W m⁻² m⁻¹ sr⁻¹.
    pub intensity: Vec<Vec<f64>>,
    /// Per pixel: dust in front, V magnitudes, out to the far end.
    pub a_v_total: Vec<f64>,
    /// With `strands_apart`: what the strands left out would add.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub apart: Option<Apart>,
}

/// What the strands of torn galaxies add to a map made without them: along
/// pixel p, the sum over steps k of their density at `steps_kpc[k]` times
/// `light`, as a share of the pixel's own `intensity`.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Apart {
    /// How far along the sight line each step reads, kpc.
    pub steps_kpc: Vec<f32>,
    /// Per pixel: its direction in the galaxy's frame.
    pub dirs: Vec<[f32; 3]>,
    /// Per pixel, per step, per band: the share 1 M☉ per kpc³ adds there.
    pub light: Vec<f32>,
    /// The strands themselves, places from the observer in the galaxy's frame.
    pub strands: Strands,
}

/// The observer's sky axes, as the draw uses them: x toward the galaxy's
/// centre in the plane, z the galaxy's north, y completing a right-handed
/// set, which is the way the disc turns. North is the side our galaxy turns
/// clockwise seen from, so that the Sun moves toward l = 90 (IAU 1958,
/// Blaauw et al. 1960). Every disc here turns anticlockwise about its own
/// +z, so its north is -z.
pub fn sky_axes(obs: [f64; 3]) -> [[f64; 3]; 3] {
    let n = m::sqrt(obs[0] * obs[0] + obs[1] * obs[1]);
    let ex = if n > 0.0 {
        [-obs[0] / n, -obs[1] / n, 0.0]
    } else {
        [1.0, 0.0, 0.0]
    };
    let ez = [0.0, 0.0, -1.0];
    let ey = [
        ez[1] * ex[2] - ez[2] * ex[1],
        ez[2] * ex[0] - ez[0] * ex[2],
        ez[0] * ex[1] - ez[1] * ex[0],
    ];
    [ex, ey, ez]
}

/// Direction of galactic (l, b) in degrees, in the galaxy's frame.
pub fn from_lb(ax: &[[f64; 3]; 3], l_deg: f64, b_deg: f64) -> [f64; 3] {
    let (l, b) = (l_deg * m::PI / 180.0, b_deg * m::PI / 180.0);
    let (cl, sl, cb, sb) = (m::cos(l), m::sin(l), m::cos(b), m::sin(b));
    let mut v = [0.0; 3];
    for (i, vi) in v.iter_mut().enumerate() {
        *vi = cb * cl * ax[0][i] + cb * sl * ax[1][i] + sb * ax[2][i];
    }
    v
}

/// The pixel grid's axes are (l, b): pixel direction (x, y, z) in sky axes
/// is (cos b cos l, cos b sin l, sin b).
pub fn pixel_of_lb(g: &Grid, l_deg: f64, b_deg: f64) -> u64 {
    let (l, b) = (l_deg * m::PI / 180.0, b_deg * m::PI / 180.0);
    g.pixel_vec([m::cos(b) * m::cos(l), m::cos(b) * m::sin(l), m::sin(b)])
}

/// Seconds in a million Julian years (the one time axis's unit).
pub const MILLION_YEARS: f64 = sse_cosmos::patch::GYR_S / 1000.0;

/// Each class's brightest absolute magnitude in `band` for one L☉: a
/// blackbody at whichever of its members' temperatures
/// (`StarParams::class_teff_spans` at `age_s`) puts the most light in the
/// band. Infinite for a class no shining star can be in. A star of the
/// class with luminosity L is never brighter than this less 2.5 log₁₀ L.
pub fn class_brightest(st: &Stars, band: &Passband, pc_m: f64, age_s: f64) -> Vec<f64> {
    // Absolute magnitude in the band of a 1 L☉ blackbody at `tk`.
    let probe = |tk: f64| -> f64 {
        let t2 = tk * tk;
        let r = m::sqrt(L_SUN / (4.0 * m::PI * SIGMA * t2 * t2));
        let dil = (r / (10.0 * pc_m)) * (r / (10.0 * pc_m));
        photometry_of(
            |lam| m::PI * planck(lam, tk) * dil,
            &Sight {
                distance_m: 10.0 * pc_m,
                a_v: 0.0,
                r_v: 3.1,
            },
            &[band],
        )
        .magnitudes[0]
            .m_vega
    };
    let grid: Vec<f64> = (0..24)
        .map(|i| 2000.0 * m::pow(25.0, i as f64 / 23.0))
        .collect();
    st.params
        .class_teff_spans(age_s)
        .iter()
        .map(|spans| {
            // The span ends and the grid's temperatures inside a span.
            spans
                .iter()
                .flat_map(|(a, b)| [*a, *b])
                .chain(
                    grid.iter()
                        .copied()
                        .filter(|t| spans.iter().any(|(a, b)| a <= t && t <= b)),
                )
                .map(probe)
                .fold(f64::INFINITY, f64::min)
        })
        .collect()
}

/// Each class's walk radius for a limit, the one rule the draw (Y2), the
/// glow and the nebulae all use: the dust-free distance at which the
/// class's top luminosity at its brightest temperature (`class_brightest`)
/// reaches the limit plus the margin, capped. A class no star can be in is
/// not walked (radius 0).
pub fn class_radii(
    st: &Stars,
    sky: &SkyParams,
    limit_mag: f64,
    band: &Passband,
    pc_m: f64,
    age_s: f64,
) -> Vec<f64> {
    radii_from(st, sky, limit_mag, &class_brightest(st, band, pc_m, age_s))
}

/// `class_radii` from each class's brightest magnitude for one L☉.
// plumbing: the walk's search radius, the distance modulus turned round (a unit change)
pub fn radii_from(st: &Stars, sky: &SkyParams, limit_mag: f64, brightest: &[f64]) -> Vec<f64> {
    brightest
        .iter()
        .enumerate()
        .map(|(c, abs1)| {
            if !abs1.is_finite() {
                return 0.0;
            }
            let best = abs1 - 2.5 * m::log10(st.class_top_lsun(c, sky));
            (10.0 * m::pow(10.0, (limit_mag + sky.radius_margin_mag - best) / 5.0))
                .min(sky.max_radius_pc)
        })
        .collect()
}

/// One class's light at a place, sorted by absolute magnitude in the limit
/// band, with the light of all members at or fainter than each entry.
struct ClassLight {
    /// Absolute Vega magnitude in the limit band, brightest first.
    abs_mag: Vec<f64>,
    /// `faint[b][k]`: Σ weight L_λ (W/m per system) of entries k and on.
    faint: Vec<Vec<f64>>,
}

/// The light mix of a place: for each span of ages (`layers`), its share of
/// the stars there and its stars' light by class, those with none left out.
struct Mix {
    share: ByAge,
    classes: Vec<Vec<(usize, ClassLight)>>,
}

/// One quadrature point's light before any place weighs it.
struct Lit {
    /// Which point of the grid, and its span of ages.
    point: usize,
    span: usize,
    /// Absolute Vega magnitude in the limit band.
    abs_mag: f64,
    /// L_λ in each band, W/m a system.
    light: Vec<f64>,
}

/// Every shining point's light, by class, brightest first: worked once a
/// map, since only the points' weights change from place to place.
fn lit_points(
    points: &[LightPoint],
    classes: usize,
    bands: &[&Passband],
    limit: &Passband,
    pc_m: f64,
) -> Vec<Vec<Lit>> {
    let mut per: Vec<Vec<Lit>> = (0..classes).map(|_| vec![]).collect();
    let d10 = 10.0 * pc_m;
    for (point, q) in points.iter().enumerate() {
        if q.luminosity_lsun <= 0.0 || q.teff_k <= 0.0 {
            continue;
        }
        let t2 = q.teff_k * q.teff_k;
        let r2 = q.luminosity_lsun * L_SUN / (4.0 * m::PI * SIGMA * t2 * t2);
        // L_λ = 4π R² π B_λ(T).
        let l_at = |lam: f64| 4.0 * m::PI * r2 * m::PI * planck(lam, q.teff_k);
        let f10 = l_at(limit.effective_m) / (4.0 * m::PI * d10 * d10);
        per[q.class.min(classes - 1)].push(Lit {
            point,
            span: q.span,
            abs_mag: ab_magnitude(f10, limit.effective_m) - limit.ab_minus_vega,
            light: bands.iter().map(|b| l_at(b.effective_m)).collect(),
        });
    }
    for v in per.iter_mut() {
        v.order_by(|a, b| a.abs_mag.total_cmp(&b.abs_mag));
    }
    per
}

/// The light mix of a place whose points weigh `weights` and whose stars
/// are shared among the spans of ages by `share`.
fn mix_of(lit: &[Vec<Lit>], weights: &[f64], share: ByAge, bands: usize) -> Mix {
    let class = |all: &Vec<Lit>, span: usize| {
        let v: Vec<(&Lit, f64)> = all
            .iter()
            .filter(|q| q.span == span)
            .map(|q| (q, weights.get(q.point).copied().unwrap_or(0.0)))
            .filter(|(_, w)| *w > 0.0)
            .collect();
        let n = v.len();
        let mut faint = vec![vec![0.0; n + 1]; bands];
        for k in (0..n).rev() {
            let (q, w) = v[k];
            for (b, f) in faint.iter_mut().enumerate() {
                f[k] = f[k + 1] + w * q.light[b];
            }
        }
        ClassLight {
            // A list of its own: made from `v` itself it would hold on to all of `v`'s room, three times what it fills.
            abs_mag: v.iter().map(|(q, _)| q.abs_mag).collect(),
            faint,
        }
    };
    let classes = (0..share.len())
        .map(|span| {
            lit.iter()
                .map(|all| class(all, span))
                .enumerate()
                .filter(|(_, c)| !c.abs_mag.is_empty())
                .collect()
        })
        .collect();
    Mix { share, classes }
}

/// The glow map seen from `observer_pc` (galactic, pc) at the universe's age `age_s` (seconds), for a
/// draw to `limit_mag` in band `limit`. `bands` are the bands kept.
#[allow(clippy::too_many_arguments)]
pub fn glow(
    st: &Stars,
    sky: &SkyParams,
    set: &GlowSettings,
    observer_pc: [f64; 3],
    age_s: f64,
    limit_mag: f64,
    limit: &Passband,
    bands: &[&Passband],
    pc_m: f64,
) -> Result<GlowMap, String> {
    let g = Grid::new(set.nside)?;
    if set.steps < 4 || set.far_pc <= set.near_pc || set.far_pc.is_nan() || set.near_pc <= 0.0 {
        return Err("glow needs at least 4 steps and far beyond near".into());
    }
    let radii = class_radii(st, sky, limit_mag, limit, pc_m, age_s);
    let classes = radii.len();
    let ax = sky_axes(observer_pc);
    let grid = st.light_grid(age_s / MILLION_YEARS);
    let lit = lit_points(&grid.points, classes, bands, limit, pc_m);
    let mixes: RefCell<BTreeMap<i64, Mix>> = RefCell::new(BTreeMap::new());
    let lim_ext = ccm_ratio(limit.effective_m, 3.1);
    let band_ext: Vec<f64> = bands
        .iter()
        .map(|b| ccm_ratio(b.effective_m, 3.1))
        .collect();
    // Log-spaced shells.
    let n = set.steps;
    let ln_ratio = m::ln(set.far_pc / set.near_pc);
    let edge = |k: usize| set.near_pc * m::exp(ln_ratio * k as f64 / n as f64);
    let pixels = match set.part {
        Some(o) if o > 7 => return Err("part is an eighth of the map, 0 to 7".into()),
        Some(o) => g.npix() * o as u64 / 8..g.npix() * (o as u64 + 1) / 8,
        None => 0..g.npix(),
    };
    let held = (pixels.end - pixels.start) as usize;
    let mut intensity = vec![Vec::with_capacity(held); bands.len()];
    let mut a_v_total = Vec::with_capacity(held);
    let mut apart = set.strands_apart.then(Apart::default);
    let mut mixed = None;
    if let Some(a) = &mut apart {
        a.steps_kpc = (0..n)
            .map(|k| (m::sqrt(edge(k) * edge(k + 1)) / 1000.0) as f32)
            .collect();
        let from = observer_pc.map(|x| x / 1000.0);
        let torn = st.env.strands_apart(from, age_s);
        (a.strands, mixed) = torn.map_or_else(Default::default, |(s, rest)| (s, Some(rest)));
    }
    for p in pixels {
        let v = g.centre_vec(p);
        let mut d = [0.0; 3];
        for (i, di) in d.iter_mut().enumerate() {
            *di = v[0] * ax[0][i] + v[1] * ax[1][i] + v[2] * ax[2][i];
        }
        let mut a_v = 0.0;
        let mut sum = vec![0.0; bands.len()];
        let mut adds = vec![];
        for k in 0..n {
            let (s0, s1) = (edge(k), edge(k + 1));
            let s = m::sqrt(s0 * s1);
            let ds = s1 - s0;
            let pos = [
                observer_pc[0] + s * d[0],
                observer_pc[1] + s * d[1],
                observer_pc[2] + s * d[2],
            ];
            let place = st.place(pos, age_s / MILLION_YEARS);
            let (gas, feh) = st.env.gas_pc3(place);
            let da = gas * m::pow(10.0, feh) * ds / sky.gas_per_av_msun_pc2;
            let a_mid = a_v + 0.5 * da;
            a_v += da;
            let bin = m::round(place.r_kpc / set.mix_bin_kpc) as i64;
            let mut cache = mixes.borrow_mut();
            let mix = cache.entry(bin).or_insert_with(|| {
                let r_kpc = bin as f64 * set.mix_bin_kpc;
                let weights = st.light_weights(&grid, r_kpc);
                let share = st.env.star_ages(r_kpc, place.clock());
                mix_of(&lit, &weights, share, bands.len())
            });
            // Faintest absolute magnitude still drawn at this distance.
            let m_star = limit_mag - 5.0 * m::log10(s / 10.0) - a_mid * lim_ext;
            // What the disc's stars here add per band, and what one star per
            // pc³ of the column's mix would.
            let here = st.env.systems_by_age(place);
            let mut disc = vec![0.0; bands.len()];
            let mut each = vec![0.0; bands.len()];
            for ((classes, n), share) in mix.classes.iter().zip(here).zip(mix.share) {
                for (c, cl) in classes {
                    let from = if s > radii[*c] {
                        0
                    } else {
                        cl.abs_mag.partition_point(|x| *x <= m_star)
                    };
                    for (b, f) in cl.faint.iter().enumerate() {
                        disc[b] += n * f[from];
                        each[b] += share * f[from];
                    }
                }
            }
            for (b, ext) in band_ext.iter().enumerate() {
                let through = ds * m::exp(-a_mid * ext / MAG_PER_TAU);
                each[b] *= through;
                sum[b] += disc[b] * through;
            }
            // GH4: the remains of torn-apart galaxies glow too (with the
            // disc's light mix at that radius: fudge F49), short by at most
            // this step's part of `leave_out` of the light so far.
            let star = st.env.params.mean_star_msun;
            let remains = if apart.is_some() {
                adds.extend(each.iter().map(|e| e / star * 1.0e-9));
                let r = m::hypot(place.r_kpc, place.z_pc / 1000.0);
                mixed.as_ref().map_or(0.0, |rest| rest(r))
            } else {
                let spare = sum
                    .iter()
                    .zip(&each)
                    .map(|(acc, e)| if *e > 0.0 { acc / e } else { 0.0 })
                    .fold(f64::INFINITY, f64::min)
                    * set.leave_out
                    / n as f64;
                st.env.remains_pc3_within(place, spare * star)
            } / star;
            for (acc, e) in sum.iter_mut().zip(&each) {
                *acc += remains * e;
            }
        }
        for (b, acc) in sum.iter().enumerate() {
            intensity[b].push(acc / (4.0 * m::PI * pc_m * pc_m));
        }
        a_v_total.push(a_v);
        if let Some(a) = &mut apart {
            a.dirs.push(d.map(|x| x as f32));
            let own = sum.iter().cycle();
            let share = |(x, s): (&f64, &f64)| if *s > 0.0 { (x / s) as f32 } else { 0.0 };
            a.light.extend(adds.iter().zip(own).map(share));
        }
    }
    Ok(GlowMap {
        nside: set.nside,
        bands: bands.iter().map(|b| b.id.clone()).collect(),
        radii_pc: radii,
        intensity,
        a_v_total,
        apart,
    })
}

/// Surface brightness, magnitudes per square arcsecond (AB), of I_λ at λ.
pub fn mag_per_arcsec2_ab(i_lambda: f64, lambda_m: f64) -> f64 {
    let arcsec = m::PI / (180.0 * 3600.0);
    let i_nu = i_lambda * lambda_m * lambda_m / C * arcsec * arcsec;
    if i_nu <= 0.0 {
        return f64::INFINITY;
    }
    -2.5 * m::log10(i_nu / AB_ZERO)
}
