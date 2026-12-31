//! VG1: what colour life takes from its light (golden shot plan, section 4;
//! the rule of Star System Explorer 3, which Alex chose on 19 Dec 2026).
//!
//! A living thing that feeds on light is coloured by what it does **not**
//! absorb. So a pigment is a table of absorption bands, the light reaching
//! the ground is a photon count per wavelength, and three pressures say how
//! well each pigment does under that light:
//!
//! - **Capture, which saturates.** A photosystem turns over only so fast, so
//!   the gain is 1 − e^(−absorbed / saturation). Under a starved sky the
//!   pigment that takes everything wins; under a generous one every pigment
//!   has enough and the other two pressures decide.
//! - **Protection.** Photons past what the system can use cost it, and more
//!   so the more energy each carries over the reaction centre's own (heat),
//!   doubly over the energy that breaks bonds.
//! - **Steadiness.** Taking light from the steep flanks of the spectrum
//!   rather than its summit gives a steadier supply (Arp et al. 2020).
//!
//! The pressures multiply, so one that does not bite switches itself off.
//! The result is a ranked set, not a winner: every pigment within
//! `viability` of the best can win, and each lineage draws its own.
//!
//! What a stand of it looks like is the light that comes back out of a deep
//! layer of leaves, each of which returns or passes on ω = 1 − absorbed:
//! R = (1 − √(1 − ω)) / (1 + √(1 − ω)), the deep-layer limit of the
//! two-stream equations (Meador and Weaver 1980, isotropic scattering), so a
//! canopy is darker and purer in colour than one leaf.

use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_physics::{law, Law};

/// Metres in a nanometre: the settings are in nm, the blocks in metres.
const NM: f64 = 1.0e-9;

/// A block of the living family, held for a loop.
fn held(id: &str) -> Law {
    law(id).unwrap_or_else(|e| panic!("{e}"))
}

fn one(l: &Law, x: &[f64]) -> f64 {
    l.run1(x).unwrap_or_else(|e| panic!("{e}"))
}

/// The wavelengths the light and the pigments are read at, nm: from the hard
/// end that reaches a ground to past the reddest photosystem known.
pub const GRID_FROM_NM: f64 = 280.0;
pub const GRID_STEP_NM: f64 = 10.0;
pub const GRID_N: usize = 113;

/// The three bands True draws (650, 550, 450 nm), each as the slice of the
/// visible it stands for, so a narrow absorption line does not decide a hue.
pub const DRAWN_NM: [[f64; 2]; 3] = [[600.0, 700.0], [500.0, 600.0], [400.0, 500.0]];

pub fn grid_nm(i: usize) -> f64 {
    GRID_FROM_NM + GRID_STEP_NM * i as f64
}

/// One absorption band of a pigment (a Gaussian).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct PigmentBand {
    pub centre_nm: f64,
    pub width_nm: f64,
    /// Share taken at the band's middle.
    pub peak: f64,
}

/// One pigment.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Pigment {
    pub id: String,
    pub label: String,
    /// Share absorbed at every wavelength.
    pub baseline: f64,
    pub bands: Vec<PigmentBand>,
    #[serde(default)]
    pub note: String,
}

impl Pigment {
    fn absorbs_by(&self, band: &Law, nm: f64) -> f64 {
        let mut a = self.baseline;
        for b in self.bands.iter().filter(|b| b.width_nm > 0.0) {
            a += one(band, &[nm * NM, b.centre_nm * NM, b.width_nm * NM, b.peak]);
        }
        a.clamp(0.0, 1.0)
    }

    /// Share taken at every wavelength of the grid.
    fn over_grid(&self) -> Vec<f64> {
        let band = held("sse.life.pigment_band");
        (0..GRID_N)
            .map(|i| self.absorbs_by(&band, grid_nm(i)))
            .collect()
    }

    /// Share of the light at `nm` it absorbs, 0 to 1.
    pub fn absorbs(&self, nm: f64) -> f64 {
        self.absorbs_by(&held("sse.life.pigment_band"), nm)
    }
}

/// Settings (`provides.other.life_pigments`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct PigmentParams {
    /// Exponents of the three pressures.
    pub capture: f64,
    pub protection: f64,
    pub steadiness: f64,
    /// Share of every wavelength the tissue round the pigment takes (seen in
    /// the colour, not counted as captured).
    pub tissue: f64,
    /// Optical depth of a leaf where its pigment absorbs fully, the light's
    /// folded path inside it counted.
    pub leaf_depth: f64,
    /// Share every surface turns back before the light goes in at all.
    pub cuticle: f64,
    /// Photons absorbed per m² and second at which capture is 1 − 1/e.
    pub saturation_m2_s: f64,
    pub reaction_centre_nm: f64,
    pub damage_nm: f64,
    pub damage_scale: f64,
    /// A pigment scoring this share of the best can win at all.
    pub viability: f64,
    /// How sharply the draw favours the best.
    pub sharpness: f64,
    pub pigments: Vec<Pigment>,
    /// The colours a rotter's fruiting bodies take (they feed on carbon, not
    /// light), as reflectance at 650, 550 and 450 nm.
    pub fungal: Vec<[f64; 3]>,
    #[serde(default)]
    pub sources: Vec<String>,
}

impl PigmentParams {
    pub fn from_packs(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let v = stack
            .iter()
            .rev()
            .find_map(|p| p.provides.other.get("life_pigments"))
            .ok_or("no pack provides life_pigments")?;
        let p: PigmentParams = serde_json::to_value(v)
            .and_then(serde_json::from_value)
            .map_err(|e| format!("life_pigments: {e}"))?;
        if p.pigments.is_empty() || p.saturation_m2_s <= 0.0 {
            return Err("life_pigments: at least one pigment and a saturation above zero".into());
        }
        Ok(p)
    }
}

/// The light at a world's ground: photons per m², second and nm on the grid.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, Default)]
pub struct GroundLight {
    pub photons: Vec<f64>,
    /// Share of the light's power between 400 and 700 nm.
    pub par_share: f64,
    pub from: String,
}

impl GroundLight {
    /// From the star's temperature, the power reaching the ground (W/m² at
    /// noon) and the share of each grid wavelength the air passes (none:
    /// clear). The power is the whole of what arrives: the air's share only
    /// shapes it.
    pub fn new(teff_k: f64, ground_w_m2: f64, passed: Option<&[f64]>, from: &str) -> Self {
        // Power and photons per nm, unscaled, over the whole spectrum (100 nm
        // to 20 µm), so the share outside the grid is not counted as photons
        // inside it.
        let star = held("sse.life.photon_spectrum");
        let given = |nm: f64| {
            let mut out = [0.0; 2];
            star.run_into(&[nm * NM, teff_k.max(1.0)], &mut out)
                .unwrap_or_else(|e| panic!("{e}"));
            (out[0], out[1])
        };
        let pass = |nm: f64| match passed {
            Some(p) if !p.is_empty() => {
                let x = ((nm - GRID_FROM_NM) / GRID_STEP_NM).clamp(0.0, (p.len() - 1) as f64);
                let i = m::floor(x) as usize;
                let f = x - i as f64;
                p[i] + (p[(i + 1).min(p.len() - 1)] - p[i]) * f
            }
            _ => 1.0,
        };
        let mut total = 0.0;
        let mut par = 0.0;
        // Even steps of the logarithm of wavelength.
        let steps = 400;
        let (a, b) = (m::ln(100.0), m::ln(20000.0));
        for i in 0..steps {
            let nm = m::exp(a + (b - a) * (i as f64 + 0.5) / steps as f64);
            let w = given(nm).0 * pass(nm) * nm;
            total += w;
            if (400.0..=700.0).contains(&nm) {
                par += w;
            }
        }
        total *= (b - a) / steps as f64;
        par *= (b - a) / steps as f64;
        let k = if total > 0.0 {
            ground_w_m2.max(0.0) / total
        } else {
            0.0
        };
        let photons = (0..GRID_N)
            .map(|i| {
                let nm = grid_nm(i);
                given(nm).1 * pass(nm) * k
            })
            .collect();
        GroundLight {
            photons,
            par_share: if total > 0.0 { par / total } else { 0.0 },
            from: from.into(),
        }
    }

    fn sum(&self, f: impl Fn(usize) -> f64) -> f64 {
        (0..self.photons.len().min(GRID_N))
            .map(|i| self.photons[i] * f(i))
            .sum::<f64>()
            * GRID_STEP_NM
    }

    /// Photons per m² and second between two wavelengths, nm.
    pub fn between(&self, lo: f64, hi: f64) -> f64 {
        self.sum(|i| f64::from(u8::from(grid_nm(i) >= lo && grid_nm(i) < hi)))
    }

    /// The wavelength with the most photons, nm.
    pub fn peak_nm(&self) -> f64 {
        let mut best = (0.0, 0);
        for (i, p) in self.photons.iter().enumerate() {
            if *p > best.0 {
                best = (*p, i);
            }
        }
        grid_nm(best.1)
    }
}

/// How one pigment does under a light.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Ranked {
    pub id: String,
    pub label: String,
    /// Share of the light it takes, and the three pressures.
    pub captured: f64,
    pub capture: f64,
    pub protection: f64,
    pub steadiness: f64,
    pub score: f64,
    /// Chance a lineage here settles on it (0: not viable).
    pub chance: f64,
    /// A deep stand's reflectance at 650, 550 and 450 nm.
    pub rgb: [f64; 3],
    pub word: String,
}

/// A deep stand's reflectance in the three drawn bands.
pub fn stand_rgb(p: &PigmentParams, g: &Pigment) -> [f64; 3] {
    let stand = held("sse.life.stand_reflectance");
    let a = g.over_grid();
    DRAWN_NM.map(|[lo, hi]| {
        let (mut s, mut n) = (0.0, 0.0);
        for (i, a) in a.iter().enumerate() {
            let nm = grid_nm(i);
            if nm >= lo && nm <= hi {
                s += one(&stand, &[*a, p.tissue, p.leaf_depth, p.cuticle]);
                n += 1.0;
            }
        }
        s / n
    })
}

/// Every pigment scored against the light, best first; empty in the dark.
pub fn rank(p: &PigmentParams, light: &GroundLight) -> Vec<Ranked> {
    let available = light.sum(|_| 1.0);
    if available <= 0.0 {
        return vec![];
    }
    let harm = held("sse.life.photon_harm");
    let damage: Vec<f64> = (0..GRID_N)
        .map(|i| {
            one(
                &harm,
                &[grid_nm(i) * NM, p.reaction_centre_nm * NM, p.damage_nm * NM],
            )
        })
        .collect();
    let steep = held("sse.life.light_slope");
    let slope: Vec<f64> = (0..GRID_N)
        .map(|i| {
            let (a, b) = (i.saturating_sub(1), (i + 1).min(GRID_N - 1));
            one(
                &steep,
                &[
                    light.photons[a] / NM,
                    light.photons[b] / NM,
                    (grid_nm(b) - grid_nm(a)) * NM,
                ],
            )
        })
        .collect();
    let scored = held("sse.life.pigment_score");
    let mean_slope = light.sum(|i| slope[i]) / available;
    let mut out: Vec<Ranked> = p
        .pigments
        .iter()
        .map(|g| {
            let a = g.over_grid();
            let absorbed = light.sum(|i| a[i]);
            let (excess, flank) = if absorbed > 0.0 {
                (
                    light.sum(|i| a[i] * damage[i]) / absorbed,
                    light.sum(|i| a[i] * slope[i]) / absorbed / mean_slope.max(1.0e-3),
                )
            } else {
                (0.0, 1.0)
            };
            let mut did = [0.0; 3];
            scored
                .run_into(
                    &[
                        absorbed,
                        p.saturation_m2_s,
                        excess,
                        flank,
                        p.damage_scale,
                        p.capture,
                        p.protection,
                        p.steadiness,
                    ],
                    &mut did,
                )
                .unwrap_or_else(|e| panic!("{e}"));
            let [capture, protection, score] = did;
            let rgb = stand_rgb(p, g);
            Ranked {
                id: g.id.clone(),
                label: g.label.clone(),
                captured: absorbed / available,
                capture,
                protection,
                steadiness: flank,
                score,
                chance: 0.0,
                rgb,
                word: colour_word(rgb).into(),
            }
        })
        .collect();
    out.order_by(|x, y| y.score.total_cmp(&x.score).then(x.id.cmp(&y.id)));
    let best = out[0].score;
    let chance = held("sse.life.pigment_chance");
    let mut sum = 0.0;
    for r in &mut out {
        r.chance = one(&chance, &[r.score, best, p.viability, p.sharpness]);
        sum += r.chance;
    }
    for r in &mut out {
        r.chance /= sum;
    }
    out
}

/// The pigment a lineage settled on: `u` from its own keyed draw, 0 to 1.
pub fn drawn(ranks: &[Ranked], u: f64) -> Option<&Ranked> {
    let mut acc = 0.0;
    for r in ranks {
        acc += r.chance;
        if u < acc {
            return Some(r);
        }
    }
    ranks.first()
}

/// What one lineage of a world's life looks like.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct LineageColour {
    /// `mat` (microbial films), `flora` (the land's main light-feeders),
    /// `second` (a rarer lineage among them) or `fungal` (rotters).
    pub lineage: String,
    /// The pigment it settled on; none for rotters.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pigment: Option<String>,
    pub label: String,
    pub word: String,
    /// Reflectance at 650, 550 and 450 nm.
    pub rgb: [f64; 3],
    /// True where the world's record names it rather than the draw.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub pinned: bool,
}

/// Each living lineage's own colour, from its own keyed draw (a new lineage
/// never moves another's). `pins` holds what is known: lineage to pigment.
pub fn lineages(
    p: &PigmentParams,
    ranks: &[Ranked],
    pins: &std::collections::BTreeMap<String, String>,
    (light, land, rotters): (bool, bool, bool),
    seed: sse_core::Seed,
    body: &sse_core::Address,
) -> Result<Vec<LineageColour>, String> {
    let d = sse_core::Draws::new(
        seed,
        body.clone(),
        sse_core::Stream::new("life.pigments.v1").map_err(|e| e.to_string())?,
    );
    let mut out = vec![];
    for (i, (lineage, there)) in [
        ("mat", light),
        ("flora", light && land),
        ("second", light && land),
    ]
    .into_iter()
    .enumerate()
    {
        if !there {
            continue;
        }
        let pin = pins.get(lineage);
        if let Some(id) = pin {
            let g = p
                .pigments
                .iter()
                .find(|g| g.id == *id)
                .ok_or_else(|| format!("no pigment {id} in life_pigments"))?;
            let rgb = stand_rgb(p, g);
            out.push(LineageColour {
                lineage: lineage.into(),
                pigment: Some(g.id.clone()),
                label: g.label.clone(),
                word: colour_word(rgb).into(),
                rgb,
                pinned: true,
            });
        } else if let Some(r) = drawn(ranks, d.unit(i as u64)) {
            out.push(LineageColour {
                lineage: lineage.into(),
                pigment: Some(r.id.clone()),
                label: r.label.clone(),
                word: r.word.clone(),
                rgb: r.rgb,
                pinned: false,
            });
        }
    }
    if rotters && !p.fungal.is_empty() {
        let k = (d.unit(3) * p.fungal.len() as f64) as usize;
        let rgb = p.fungal[k.min(p.fungal.len() - 1)];
        out.push(LineageColour {
            lineage: "fungal".into(),
            pigment: None,
            label: "Rotters".into(),
            word: colour_word(rgb).into(),
            rgb,
            pinned: false,
        });
    }
    Ok(out)
}

/// A plain word for a reflectance (650, 550, 450 nm), as an eye used to the
/// local light names it: its lightness first, then its hue.
pub fn colour_word(rgb: [f64; 3]) -> &'static str {
    let hi = rgb[0].max(rgb[1]).max(rgb[2]);
    let lo = rgb[0].min(rgb[1]).min(rgb[2]);
    if hi < 0.04 {
        return "black";
    }
    let c = hi - lo;
    if c < 0.2 * hi {
        return if hi < 0.12 { "dark grey" } else { "pale grey" };
    }
    let h = if hi == rgb[0] {
        60.0 * ((rgb[1] - rgb[2]) / c).rem_euclid(6.0)
    } else if hi == rgb[1] {
        60.0 * ((rgb[2] - rgb[0]) / c + 2.0)
    } else {
        60.0 * ((rgb[0] - rgb[1]) / c + 4.0)
    };
    match h {
        x if (40.0..150.0).contains(&x) && c < 0.5 * hi => "olive",
        x if x < 15.0 => "red",
        x if x < 50.0 => "orange",
        x if x < 65.0 => "yellow",
        x if x < 90.0 => "yellow-green",
        x if x < 150.0 => "green",
        x if x < 200.0 => "blue-green",
        x if x < 255.0 => "blue",
        x if x < 320.0 => "purple",
        x if x < 345.0 => "pink",
        _ => "red",
    }
}
