//! Y5n1 (sky nebulae design section 2): the glowing regions round hot young
//! stars, made from the stars themselves. A young star's light ionises its
//! birth cloud (the Strömgren sphere), the hot gas pushes outwards (Spitzer's
//! expansion), and the cloud it passes is swept into a dusty shell. That one
//! sequence gives the red glow, the dark rim and the blue haze, and their
//! fading: the cloud breaks open and the glow thins to the gas round it, the
//! shell spreads and its dust thins, and it all goes dark when the stars die.
//!
//! Quick sums only: a handful of closed forms per region, no grid. The wisps
//! a picture shows are decoration from `decoration_seed`, never facts.

use super::*;
use sse_atoms::extinction::ccm_ratio;
use sse_light::colour::response;
use sse_light::line_glow::luminance_row;

/// Magnitudes of extinction per unit optical depth, 2.5 log₁₀ e.
const MAG_PER_TAU: f64 = 2.5 / core::f64::consts::LN_10;
/// R_V of the dust (the Milky Way's mean, as the stars use).
const R_V: f64 = 3.1;

/// The editable numbers behind a region. Each has a row in the fudge register.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct RegionSettings {
    /// Share of a birth cloud's gas that became stars (Lada and Lada 2003:
    /// 0.1 to 0.3 for cluster-forming clumps).
    pub efficiency: f64,
    /// Hydrogen density of the birth clump, m⁻³ (Lada and Lada 2003: about
    /// 10³ cm⁻³ averaged over a cluster-forming clump).
    pub clump_h_m3: f64,
    /// Dust albedo in V (Draine 2003, Milky Way dust: about 0.6).
    pub albedo: f64,
    /// When a young cluster has cleared its birth gas, s: after this the
    /// shell's dust is gone (no haze, no rim) and only a glow in the gas round
    /// it stays while hot stars live (Lada and Lada 2003: clusters emerge from
    /// their clouds within 5 to 10 Myr).
    pub clears_s: f64,
    /// Stars of one 10 pc cell born within this many years of each other
    /// share one region.
    pub group_yr: f64,
    /// Coolest star that lights a region at all, K (late B: below this the
    /// haze is too faint to matter).
    pub coolest_k: f64,
    /// A region whose shell's optical depth and glow both fall below these is
    /// not listed: the shell's V optical depth per wall, and the ionising rate.
    pub faint_tau: f64,
    pub faint_q: f64,
}

impl Default for RegionSettings {
    fn default() -> Self {
        RegionSettings {
            efficiency: 0.2,
            clump_h_m3: 1.0e9,
            albedo: 0.6,
            clears_s: 10.0e6 * sse_core::quantity::consts::JULIAN_YEAR,
            group_yr: 3.0e6,
            coolest_k: 1.0e4,
            faint_tau: 1.0e-3,
            faint_q: 1.0e45,
        }
    }
}

/// One hot young region's input: its stars, the biggest birth cluster among
/// them, and the gas round it.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct RegionInput {
    pub address: String,
    pub cluster_msun: f64,
    pub stars: Vec<HotStar>,
    /// Hydrogen density of the gas round it (the galaxy envelope), m⁻³.
    pub ambient_h_m3: f64,
    /// Gas column per magnitude of V extinction there, solar masses per pc²
    /// (the stars' own figure, with the place's metals already in it).
    pub gas_per_av_msun_pc2: f64,
}

/// A region at a date: the facts a sky needs.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct SkyRegion {
    pub address: String,
    pub at_s: f64,
    pub age_s: f64,
    pub fades_s: f64,
    /// "embedded" (the glow still inside its birth cloud), "broken out" (the
    /// glow spread into the gas round it), or "reflection" (stars too cool to
    /// light much glow: only the haze).
    pub phase: String,
    pub lit_by: Vec<String>,
    /// Ionising photons a second, the glow's radius and its electron density.
    pub q_s: f64,
    pub glow_radius_m: f64,
    pub glow_h_m3: f64,
    /// The swept shell: its radius, mass, and V extinction through one wall.
    pub shell_radius_m: f64,
    pub shell_mass_kg: f64,
    pub shell_a_v: f64,
    /// The glow's lines (power at the source, W).
    pub light: LightDescription,
    /// The lighting stars as black bodies (temperature K, radius m), for the haze.
    pub stars: Vec<(f64, f64)>,
    pub decoration_seed: String,
    pub why: Vec<String>,
}

fn mass_of(r: f64, n_h: f64) -> f64 {
    4.0 / 3.0 * m::PI * r * r * r * nb::MU_H * nb::M_H * n_h
}

/// A region at `at_s`, or None when it has not begun, its stars are dead, or it
/// is too faint to matter.
pub fn region(
    seed: &Seed,
    p: &RegionInput,
    set: &RegionSettings,
    at_s: f64,
) -> Result<Option<SkyRegion>, String> {
    region_if(
        seed,
        p,
        set,
        at_s,
        &mut forbidden::LineCache::default(),
        |_| true,
    )
}

/// The most a watt can look to the eye against sunlight: 683 lm/W at 555 nm
/// over sunlight's 93 lm/W.
const MAX_EYE_GAIN: f64 = 683.0 / 93.0;
/// The most a watt in the camera's band can read against sunlight: sunlight
/// has about 37 per cent of its power between 400 and 700 nm, so 1/0.35 is
/// an upper bound.
const CAMERA_GAIN: f64 = 1.0 / 0.35;
/// Mean photoelectron heat per ionisation is at most 2kT of the hottest
/// lighting star (a black body's photons above the edge carry on average
/// under 2kT over it; Osterbrock and Ferland 2006, section 3.2). Forbidden
/// lines only give back that heat, so their power is at most this per
/// recombination.
const HEAT_KT: f64 = 2.0;

/// Each line's eye response as a gain against sunlight (683 lm/W × ȳ over
/// 93 lm/W), from the light table, worked once.
fn line_gains() -> &'static std::collections::BTreeMap<String, f64> {
    static G: std::sync::OnceLock<std::collections::BTreeMap<String, f64>> =
        std::sync::OnceLock::new();
    G.get_or_init(|| {
        let table = forbidden::light_table();
        let mut out = std::collections::BTreeMap::new();
        if let Some(eye) = table.eye.as_ref() {
            for l in &table.lines {
                let y = response(eye, l.at_m).map_or(0.0, |x| x[1].max(0.0));
                out.insert(l.id.clone(), y * MAX_EYE_GAIN);
            }
        }
        out
    })
}

/// The highest eye gain among the forbidden (nebular) lines.
fn forbidden_eye_gain() -> f64 {
    let table = forbidden::light_table();
    table
        .lines
        .iter()
        .filter(|l| l.nebular.is_some())
        .filter_map(|l| line_gains().get(&l.id))
        .fold(0.0, |a: f64, b| a.max(*b))
}

/// The most a glow lit by `q` ionising photons a second, from stars no hotter
/// than `t_max_k`, can look to the eye or the camera, W as sunlight: its
/// Balmer light exactly, at the best gain of each line, plus all the
/// photoelectron heat its forbidden lines can give back, at the best gain any
/// of them has.
pub fn glow_bound_w(address: &str, q: f64, t_max_k: f64) -> Result<f64, String> {
    let mut balmer_only = LightDescription::new(address);
    balmer(&mut balmer_only, q);
    Ok(lines_bound_w(&balmer_only)
        + q * HEAT_KT
            * sse_physics::constant_or_base("k_B").ok_or("the sheet has no k_B")?
            * t_max_k
            * forbidden_eye_gain().max(CAMERA_GAIN))
}

/// The most a set of lines can look to the eye or the camera, W as sunlight.
pub fn lines_bound_w(light: &LightDescription) -> f64 {
    light
        .lines
        .iter()
        .map(|l| {
            l.power_w
                * line_gains()
                    .get(&l.line)
                    .copied()
                    .unwrap_or(MAX_EYE_GAIN)
                    .max(CAMERA_GAIN)
        })
        .sum()
}

/// As `region`, but first asks `visible` whether a region whose eye light is
/// at most this (solar luminosities, as the Sun's V light) could be seen,
/// and skips the line sums when not. The bound is the glow's whole
/// recombination budget at the eye's best and the haze's whole share of the
/// stars' light.
pub fn region_if(
    seed: &Seed,
    p: &RegionInput,
    set: &RegionSettings,
    at_s: f64,
    cache: &mut forbidden::LineCache,
    visible: impl Fn(f64) -> bool,
) -> Result<Option<SkyRegion>, String> {
    let live: Vec<&HotStar> = p
        .stars
        .iter()
        .filter(|s| s.born_s <= at_s && at_s < s.dies_s && s.teff_k >= set.coolest_k)
        .collect();
    if live.is_empty()
        || p.ambient_h_m3.is_nan()
        || p.ambient_h_m3 <= 0.0
        || p.gas_per_av_msun_pc2.is_nan()
        || p.gas_per_av_msun_pc2 <= 0.0
    {
        return Ok(None);
    }
    let born = live.iter().map(|s| s.born_s).fold(f64::INFINITY, f64::min);
    let fades = live.iter().map(|s| s.dies_s).fold(0.0, f64::max);
    let age = at_s - born;
    let q: f64 = live
        .iter()
        .map(|s| nb::ionising_photons(s.teff_k, s.radius_m, nb::E_ION_H))
        .sum();
    let n0 = set.clump_h_m3.max(p.ambient_h_m3);
    let cloud_kg = p.cluster_msun.max(0.0) * MSUN_KG / set.efficiency.clamp(1e-3, 1.0);
    let r_cloud = m::cbrt(3.0 * cloud_kg / (4.0 * m::PI * nb::MU_H * nb::M_H * n0));
    let r_s = nb::stromgren_radius(q, n0);
    // The expansion is the block's (its sound speed is the block's model).
    let r = sse_physics::run("sse.nebula.spitzer_radius", &[r_s, age.max(0.0)])?[0];
    // Inside the cloud the glow is the expanding sphere, its density set by
    // ionisation balance; once it reaches the cloud's edge it spills into the
    // gas round it and fills that gas's own (bigger, fainter) sphere.
    let cleared = age >= set.clears_s;
    let embedded = r < r_cloud && !cleared;
    let (glow_r, glow_n, shell_kg) = if embedded {
        let n_i = n0 * m::pow(r_s / r.max(r_s), 1.5);
        (r, n_i, (mass_of(r, n0) - mass_of(r, n_i)).max(0.0))
    } else {
        (
            r_cloud.max(nb::stromgren_radius(q, p.ambient_h_m3)),
            p.ambient_h_m3,
            cloud_kg,
        )
    };
    let shell_r = r.max(r_s);
    let shell_kg = if cleared { 0.0 } else { shell_kg };
    let kg_per_msun_pc2 = MSUN_KG / (PC_M * PC_M);
    let shell_a_v = if shell_r > 0.0 {
        shell_kg / (4.0 * m::PI * shell_r * shell_r) / kg_per_msun_pc2 / p.gas_per_av_msun_pc2
    } else {
        0.0
    };
    if shell_a_v / MAG_PER_TAU < set.faint_tau && q < set.faint_q {
        return Ok(None);
    }
    let l_sun = sse_core::quantity::consts::L_SUN;
    let l_stars: f64 = live
        .iter()
        // Each star's own light leaving its surface: σT⁴ over its sphere.
        .map(|s| sse_light::SIGMA * m::pow(s.teff_k, 4.0) / sse_light_door::dilution(s.radius_m))
        .sum();
    // The glow's eye light at most: its Balmer light exactly, at the eye's
    // best, plus all the photoelectron heat its forbidden lines can give back,
    // at the best eye response any of them has.
    let glow_bound = if q >= set.faint_q {
        let t_max = live.iter().map(|s| s.teff_k).fold(0.0, f64::max);
        glow_bound_w(&p.address, q, t_max)?
    } else {
        0.0
    };
    let haze_bound =
        l_stars * set.albedo * (1.0 - m::exp(-2.0 * shell_a_v / MAG_PER_TAU)) * MAX_EYE_GAIN;
    if !visible((glow_bound + haze_bound) / l_sun) {
        return Ok(None);
    }
    let mut light = LightDescription::new(&p.address);
    let lit: Vec<(f64, f64)> = live.iter().map(|s| (s.teff_k, s.radius_m)).collect();
    let mut why = vec![];
    if q >= set.faint_q {
        balmer(&mut light, q);
        if let Some(w) = forbidden::add_forbidden_lines_with(
            cache,
            &mut light,
            &lit,
            glow_n,
            q,
            forbidden::Layout::Sphere,
        )? {
            why.push(w);
        }
    }
    let phase = if q < set.faint_q {
        "reflection"
    } else if embedded {
        "embedded"
    } else {
        "broken out"
    };
    why.insert(
        0,
        format!(
            "{} young star{} {:.1} million years old, from a birth cluster of {:.0} solar masses in a cloud of {:.0}.",
            live.len(),
            if live.len() == 1 { "" } else { "s" },
            age / YEAR_S / 1e6,
            p.cluster_msun,
            cloud_kg / MSUN_KG
        ),
    );
    why.insert(1, match phase {
        "embedded" => format!(
            "Their light keeps a ball {:.1} pc across glowing inside the cloud, and the hot gas is pushing the rest outwards into a dusty shell (Spitzer's expansion).",
            2.0 * glow_r / PC_M
        ),
        "broken out" => format!(
            "The glow has broken out of its cloud and spread into the thin gas round it, {:.0} pc across and faint; the cloud's dust is a shell {:.0} pc across.",
            2.0 * glow_r / PC_M,
            2.0 * shell_r / PC_M
        ),
        _ => "They are too cool to light much glow; their light shows as blue haze on the dust of their birth cloud.".into(),
    });
    Ok(Some(SkyRegion {
        address: p.address.clone(),
        at_s,
        age_s: age,
        fades_s: fades,
        phase: phase.into(),
        lit_by: live.iter().map(|s| s.address.clone()).collect(),
        q_s: q,
        glow_radius_m: if q >= set.faint_q { glow_r } else { 0.0 },
        glow_h_m3: glow_n,
        shell_radius_m: shell_r,
        shell_mass_kg: shell_kg,
        shell_a_v,
        light,
        stars: lit,
        decoration_seed: decoration_seed(seed, &p.address)?,
        why,
    }))
}

/// The eye's response on a grid, made once and shared by every region.
pub struct EyeGrid {
    lambda_m: Vec<f64>,
    step_m: f64,
    xyz: Vec<[f64; 3]>,
    to_rgb: [[f64; 3]; 3],
    /// Luminance of the AB zero-point spectrum (3631 Jy), and m_AB − m_Vega in V.
    y_ab0: f64,
    v_ab_minus_vega: f64,
    /// The AB zero point's flux over the camera's band, W m⁻².
    cam_ab0: f64,
}

/// The camera recipe's band (nebulae and light design section 2, "Camera": a
/// long exposure with an ordinary colour camera, real colours at real
/// wavelengths, just brighter): every wavelength from 400 to 700 nm counts by
/// its energy, not by the eye's response, so hydrogen's red line shows.
const CAMERA_NM: (f64, f64) = (400.0, 700.0);

impl EyeGrid {
    pub fn new() -> Result<Self, String> {
        let table = forbidden::light_table();
        let eye = table.eye.as_ref().ok_or("the light table has no eye")?;
        let step_m = eye.step_nm * 1e-9;
        let mut lambda_m = vec![];
        let mut nm = eye.from_nm;
        while nm <= eye.to_nm + 1e-9 {
            lambda_m.push(nm * 1e-9);
            nm += eye.step_nm;
        }
        let xyz = lambda_m
            .iter()
            .map(|l| response(eye, *l))
            .collect::<Result<Vec<_>, _>>()?;
        let c = sse_physics::constant_or_base("c").ok_or("the sheet has no c")?;
        let ab = |l: f64| sse_light::photometry::AB_ZERO * c / (l * l);
        let y_ab0 = lambda_m
            .iter()
            .zip(&xyz)
            .map(|(l, x)| x[1] * ab(*l) * step_m)
            .sum();
        let v_ab_minus_vega = table.passband("V").map_or(0.0, |b| b.ab_minus_vega);
        let cam_ab0 = lambda_m
            .iter()
            .filter(|l| in_camera(**l))
            .map(|l| ab(*l) * step_m)
            .sum();
        Ok(EyeGrid {
            lambda_m,
            step_m,
            xyz,
            to_rgb: eye.xyz_to_linear_srgb,
            y_ab0,
            v_ab_minus_vega,
            cam_ab0,
        })
    }

    /// The camera's view of light gathered as (energy-weighted chromaticity
    /// XYZ / (X + Y + Z), energy flux in the band): a magnitude on the same footing as
    /// the eye's (a flat spectrum reads the same in both), and a linear colour
    /// of unit luminance.
    fn seen_camera(&self, chroma: [f64; 3], flux: f64) -> Option<Seen> {
        if !(flux > 0.0 && self.cam_ab0 > 0.0) {
            return None;
        }
        let rgb = self.seen(chroma)?.rgb;
        Some(Seen {
            mag: -2.5 * m::log10(flux / self.cam_ab0) - self.v_ab_minus_vega,
            rgb,
        })
    }

    /// An eye magnitude (the V magnitude of a source as bright to the eye) and
    /// a linear sRGB colour of unit luminance, from XYZ in flux units.
    fn seen(&self, xyz: [f64; 3]) -> Option<Seen> {
        if !(xyz[1] > 0.0 && self.y_ab0 > 0.0) {
            return None;
        }
        let mut rgb = [0.0; 3];
        for (k, row) in self.to_rgb.iter().enumerate() {
            rgb[k] = ((row[0] * xyz[0] + row[1] * xyz[1] + row[2] * xyz[2]) / xyz[1]).max(0.0);
        }
        let y: f64 = luminance_row(&self.to_rgb)
            .iter()
            .zip(&rgb)
            .map(|(a, b)| a * b)
            .sum();
        if y > 0.0 {
            for v in &mut rgb {
                *v /= y;
            }
        }
        Some(Seen {
            mag: -2.5 * m::log10(xyz[1] / self.y_ab0) - self.v_ab_minus_vega,
            rgb,
        })
    }
}

/// How bright a part of a nebula looks, all its light together.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Seen {
    /// The V magnitude of a source equally bright to the eye.
    pub mag: f64,
    /// Linear sRGB, unit luminance.
    pub rgb: [f64; 3],
}

fn in_camera(lambda_m: f64) -> bool {
    let nm = lambda_m * 1e9;
    (CAMERA_NM.0..=CAMERA_NM.1).contains(&nm)
}

/// A region's light seen from afar, by the eye and by the camera recipe.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct RegionLight {
    pub glow: Option<Seen>,
    pub haze: Option<Seen>,
    pub glow_camera: Option<Seen>,
    pub haze_camera: Option<Seen>,
}

/// Light gathered for both recipes: the eye's XYZ, and the camera's
/// energy-weighted chromaticity and band flux.
#[derive(Default)]
struct Gather {
    eye: [f64; 3],
    chroma: [f64; 3],
    flux: f64,
}

impl Gather {
    fn add(&mut self, f: f64, lambda_m: f64, xyz: [f64; 3]) {
        for (e, x) in self.eye.iter_mut().zip(xyz) {
            *e += f * x;
        }
        // Each wavelength in its own colour at a brightness set by its energy:
        // its chromaticity (XYZ over X + Y + Z), so the band's deep-red and
        // violet edges, which the eye barely sees, keep their hue without
        // swamping the rest.
        let sum = xyz[0] + xyz[1] + xyz[2];
        if in_camera(lambda_m) && sum > 0.0 {
            for (c, x) in self.chroma.iter_mut().zip(xyz) {
                *c += f * x / sum;
            }
            self.flux += f;
        }
    }
}

/// Lines gathered from afar: each at its wavelength, dimmed by `a_v`
/// magnitudes of dust (CCM).
fn gather_lines(light: &LightDescription, eye: &EyeGrid, dil: f64, a_v: f64) -> Gather {
    let table = forbidden::light_table();
    let mut g = Gather::default();
    let (lo, hi) = (eye.lambda_m[0], *eye.lambda_m.last().unwrap_or(&0.0));
    for l in &light.lines {
        let Some(def) = table.line(&l.line) else {
            continue;
        };
        let lam = def.at_m;
        if lam < lo || lam > hi {
            continue;
        }
        let i = (((lam - lo) / eye.step_m).round() as usize).min(eye.xyz.len() - 1);
        let ext = a_v.max(0.0) * ccm_ratio(lam, R_V);
        g.add(l.power_w * dil * m::pow(10.0, -0.4 * ext), lam, eye.xyz[i]);
    }
    g
}

/// A nebula's lines seen from `distance_m` through `a_v` magnitudes of dust:
/// (eye, camera).
pub fn lines_seen(
    light: &LightDescription,
    eye: &EyeGrid,
    distance_m: f64,
    a_v: f64,
) -> (Option<Seen>, Option<Seen>) {
    let g = gather_lines(light, eye, sse_light_door::dilution(distance_m), a_v);
    (eye.seen(g.eye), eye.seen_camera(g.chroma, g.flux))
}

/// The glow and the haze of a region as seen from `distance_m`, through `a_v`
/// magnitudes of dust in front.
pub fn region_seen(
    r: &SkyRegion,
    set: &RegionSettings,
    eye: &EyeGrid,
    distance_m: f64,
    a_v: f64,
) -> RegionLight {
    let dil = sse_light_door::dilution(distance_m);
    // The glow: each line, dimmed by the dust in front and the shell's near wall.
    let g = gather_lines(&r.light, eye, dil, a_v + r.shell_a_v);
    // The haze: the stars' light the shell scatters, albedo × (1 − e^(−τ_λ)).
    let tau_v = r.shell_a_v / MAG_PER_TAU;
    let mut h = Gather::default();
    if tau_v > 0.0 {
        for (lam, x) in eye.lambda_m.iter().zip(&eye.xyz) {
            let ratio = ccm_ratio(*lam, R_V);
            let star: f64 = r
                .stars
                .iter()
                .map(|(t, rad)| 4.0 * m::PI * rad * rad * m::PI * sse_light::planck(*lam, *t))
                .sum();
            let scat = set.albedo * (1.0 - m::exp(-tau_v * ratio));
            let f = star * scat * dil * m::pow(10.0, -0.4 * a_v.max(0.0) * ratio) * eye.step_m;
            h.add(f, *lam, *x);
        }
    }
    RegionLight {
        glow: eye.seen(g.eye),
        haze: eye.seen(h.eye),
        glow_camera: eye.seen_camera(g.chroma, g.flux),
        haze_camera: eye.seen_camera(h.chroma, h.flux),
    }
}
