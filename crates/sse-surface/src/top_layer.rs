//! PQ10a: the top layer of icy ground (dirty ice and coloured frosts design,
//! section 4). What light sees of an airless icy world is its top layer: a
//! short list of materials with shares by mass. Each tile's layer is the
//! balance of what lands on it (block `sse.surface.top_layer_share`) and
//! what radiation turns it into before it is buried
//! (`sse.surface.radiation_change`); its colour is one sum over the
//! materials' measured optics, grains in contact mixing by cross-section
//! (`sse.light.grain_albedo`, `sse.light.albedo_from_reflectance`,
//! `sse.light.intimate_mix`). Nothing is chosen by a world's class or name.
//!
//! Supplies built here: dark dust from space; fresh ice (plume fallout and
//! ring grains, PQ12) carrying a share of its ocean's organics. Frost from
//! the air (PQ10b) and salt and sulphur (PQ10c) join the same list.
//!
//! With no organics carried, the dust's share is exactly PQ12's dark lag
//! (`sse.surface.ice_dust_lag`): the old two-material case.

use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// The bands True draws as red, green and blue, nm.
pub const BANDS_NM: [f64; 3] = [650.0, 550.0, 450.0];

/// The top layer's mass per square metre, kg/m²: the `layer_column` the
/// radiation block works in (read from the block, so an edit reaches the
/// belts' power too).
pub fn layer_kg_m2() -> f64 {
    sse_physics::run("sse.surface.radiation_change", &[0.0, 0.0])
        .map(|o| o[2])
        .unwrap_or(0.0)
}

/// One material the top layer can hold.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct LayerMaterial {
    /// What it is in the layer: "ice", "dust", "red", "dark".
    pub role: String,
    /// The data-sheet row its optics come from (a mixture or substance id):
    /// a measured reflectance spectrum, or a refractive index n + ik.
    pub row: String,
    pub density_kg_m3: f64,
    /// Grain diameter, µm (fudge register: grain size by how the layer was
    /// made, until a sintering sum gives it).
    pub grain_um: f64,
    /// Where the density and grain size come from.
    pub why: String,
}

/// The top layer's settings (base surface pack, `top_layer`).
/// Empty by default: with no materials the atlas keeps PQ12's two-material
/// lag (a pack that names none has no layer to mix).
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct TopLayerSettings {
    #[serde(default)]
    pub materials: Vec<LayerMaterial>,
    /// Share by mass of fresh plume ice that is its ocean's organic matter
    /// (fudge register: one ocean's spray, measured at Enceladus, for all).
    #[serde(default)]
    pub snow_organic_share: f64,
    #[serde(default)]
    pub snow_organic_why: String,
    /// IF1: how finely ice that hops from warm ground to cold is followed
    /// ([`crate::ice_hops`]); none: it is not.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hops: Option<crate::ice_hops::HopSettings>,
    /// IF2: how the lines of a tide-cracked shell are laid out
    /// ([`crate::tide_cracks`]); none: none are.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cracks: Option<crate::tide_cracks::CrackSettings>,
    /// IF3: how the ground of a world whose air is its own ice's breath is
    /// laid out ([`crate::frozen_air`]); none: it is not.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub frozen_air: Option<crate::frozen_air::FrozenAirSettings>,
    /// Dark dust falling in from space, kg m⁻² s⁻¹: the lag block's
    /// `dark_infall`, read from it.
    #[serde(skip)]
    pub dark_infall_kg_m2_s: f64,
}

fn run(id: &str, inputs: &[f64]) -> Vec<f64> {
    sse_physics::run(id, inputs).unwrap_or_else(|e| panic!("{id}: {e}"))
}

/// A sheet row's table value at `nm`: linear between points, ends held.
fn table_at(t: &serde_json::Value, key: &str, nm: f64) -> Option<f64> {
    let l: Vec<f64> = t
        .get("lambda_nm")?
        .as_array()?
        .iter()
        .filter_map(|x| x.as_f64())
        .collect();
    let v: Vec<f64> = t
        .get(key)?
        .as_array()?
        .iter()
        .filter_map(|x| x.as_f64())
        .collect();
    if l.is_empty() || l.len() != v.len() {
        return None;
    }
    if nm <= l[0] {
        return Some(v[0]);
    }
    for i in 0..l.len() - 1 {
        if nm <= l[i + 1] {
            return Some(v[i] + (v[i + 1] - v[i]) * (nm - l[i]) / (l[i + 1] - l[i]));
        }
    }
    v.last().copied()
}

/// A material's grains' single-scattering albedo at the three bands, from
/// its sheet row: a measured powder's reflectance inverted, or Hapke's slab
/// from its refractive index at its grain size. None when the sheet has no
/// optics for it.
pub fn grain_albedos(mat: &LayerMaterial) -> Option<[f64; 3]> {
    let row = ["mixtures", "substances"]
        .iter()
        .find_map(|t| sse_physics::row(t, &mat.row))?;
    let row = serde_json::Value::Object(row);
    let o = row.get("optical")?;
    let mut w = [0.0; 3];
    if let Some(r) = o.get("reflectance") {
        for (j, nm) in BANDS_NM.iter().enumerate() {
            w[j] = run(
                "sse.light.albedo_from_reflectance",
                &[table_at(r, "r", *nm)?],
            )[0];
        }
        return Some(w);
    }
    let ix = o
        .get("refractive_index")
        .or_else(|| o.get("refractive_index_solid"))?;
    for (j, nm) in BANDS_NM.iter().enumerate() {
        let n = table_at(ix, "n", *nm)?;
        let k = table_at(ix, "k", *nm)?;
        w[j] = run(
            "sse.light.grain_albedo",
            &[n, k, nm * 1e-9, mat.grain_um * 1e-6],
        )[0];
    }
    Some(w)
}

/// The layer's reflectance at the three bands from mass shares of the
/// materials (grains in contact, Hapke's intimate mixture).
pub fn mixed_reflectance(mats: &[(f64, &LayerMaterial, [f64; 3])]) -> [f64; 3] {
    let mut out = [0.0; 3];
    for (j, o) in out.iter_mut().enumerate() {
        let (mut wsum, mut nsum) = (0.0, 0.0);
        for (x, mat, w) in mats {
            if *x <= 0.0 || mat.density_kg_m3 <= 0.0 || mat.grain_um <= 0.0 {
                continue;
            }
            let c = x / (mat.density_kg_m3 * mat.grain_um * 1e-6);
            wsum += c * w[j];
            nsum += c;
        }
        *o = run("sse.light.intimate_mix", &[wsum, nsum])[0];
    }
    out
}

/// What a planet's field brings onto a moon (plasma design PL2): energy into
/// the top layer, W/m², as hemisphere means about the trailing and leading
/// apex, and cold ions landing on the trailing face.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Plasma {
    pub trailing_w_m2: f64,
    pub leading_w_m2: f64,
    /// Kg m⁻² s⁻¹, mean over the trailing hemisphere, and their mean mass, u.
    pub cold_ions_kg_m2_s: f64,
    pub cold_ion_mass_u: f64,
    /// The moon keeps one face forward (else everything is spread evenly);
    /// the survey sets it from the world's envelope.
    #[serde(default)]
    pub locked: bool,
}

/// The top layer of one world, worked out once and read per tile.
#[derive(Clone, Debug)]
pub struct TopLayer {
    mats: Vec<(LayerMaterial, [f64; 3])>,
    /// Supplies, kg m⁻² s⁻¹.
    ice: f64,
    organics: f64,
    dust: f64,
    /// The ground the landings are stirred into, kg/m² (`mixed_column`).
    column: f64,
    plasma: Option<Plasma>,
    /// With no plasma: the shares of the organics turned red and carried on
    /// to dark carbon under the globe's radiation, worked out once.
    red: f64,
    dark: f64,
}

/// What the top layer of one tile is: shares by mass and the colour.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct LayerAt {
    /// Clean ice (with organics radiation has not changed), dark dust, red
    /// residue, dark carbon, sulphur brought by the plasma.
    pub shares: [f64; 5],
    /// Reflectance at 650, 550 and 450 nm.
    pub rgb: [f64; 3],
}

const ROLES: [&str; 5] = ["ice", "dust", "red", "dark", "sulphur"];

const TABLE_LOG_T0: f64 = 7.0;
const TABLE_PER_DECADE: f64 = 16.0;
const TABLE_AGES: usize = 168;
const TABLE_COS: usize = 17;

/// A world's top-layer colour by open age and place, from [`TopLayer::table`].
#[derive(Clone, Debug, PartialEq)]
pub struct LayerTable {
    ages: Vec<f64>,
    n_cos: usize,
    rgb: Vec<[f64; 3]>,
}

impl LayerTable {
    /// Reflectance at 650, 550 and 450 nm of ground open `t_s` seconds at a
    /// place `trailing_cos` from the trailing apex: linear in the cosine,
    /// linear in log age between nodes (in age between clean ice and the
    /// first node), held at the last node beyond it.
    // plumbing: reads a worked-out table between its rows.
    pub fn rgb(&self, t_s: f64, trailing_cos: f64) -> [f64; 3] {
        let last = self.ages.len() - 1;
        let (i, u) = if t_s <= 0.0 {
            (0, 0.0)
        } else if t_s >= self.ages[last] {
            (last - 1, 1.0)
        } else if t_s < self.ages[1] {
            (0, t_s / self.ages[1])
        } else {
            let x = (m::ln(t_s) / core::f64::consts::LN_10 - TABLE_LOG_T0) * TABLE_PER_DECADE;
            let k = (x as usize).min(last - 2);
            (k + 1, (x - k as f64).clamp(0.0, 1.0))
        };
        let (j, v) = if self.n_cos == 1 {
            (0, 0.0)
        } else {
            let y = (trailing_cos.clamp(-1.0, 1.0) + 1.0) * 0.5 * (self.n_cos - 1) as f64;
            let k = (y as usize).min(self.n_cos - 2);
            (k, (y - k as f64).clamp(0.0, 1.0))
        };
        let at = |a: usize, c: usize| self.rgb[a * self.n_cos + c];
        let mix = |p: [f64; 3], q: [f64; 3], w: f64| {
            [
                p[0] + (q[0] - p[0]) * w,
                p[1] + (q[1] - p[1]) * w,
                p[2] + (q[2] - p[2]) * w,
            ]
        };
        let row = |a: usize| {
            if self.n_cos == 1 {
                at(a, 0)
            } else {
                mix(at(a, j), at(a, j + 1), v)
            }
        };
        mix(row(i), row(i + 1), u)
    }
}

impl TopLayer {
    /// The layer of a world with fresh ice `fresh_kg_m2_s` settling on it and
    /// `belt_w_m2` of radiation into its top layer (globe mean). None when the
    /// settings name no ice or dust with optics (nothing to mix).
    pub fn new(s: &TopLayerSettings, fresh_kg_m2_s: f64, belt_w_m2: f64) -> Option<TopLayer> {
        let mats: Vec<(LayerMaterial, [f64; 3])> = s
            .materials
            .iter()
            .filter_map(|x| grain_albedos(x).map(|w| (x.clone(), w)))
            .collect();
        for role in ["ice", "dust"] {
            mats.iter().find(|(x, _)| x.role == role)?;
        }
        let dust = if s.dark_infall_kg_m2_s > 0.0 {
            s.dark_infall_kg_m2_s
        } else {
            dark_infall()
        };
        let f = fresh_kg_m2_s.max(0.0);
        let organics = f * s.snow_organic_share.clamp(0.0, 1.0);
        let c = run(
            "sse.surface.radiation_change",
            &[belt_w_m2.max(0.0), f + dust],
        );
        Some(TopLayer {
            mats,
            ice: f - organics,
            organics,
            dust,
            column: mixed_column(),
            plasma: None,
            red: c[0],
            dark: c[1],
        })
    }

    /// PQ10c: the field's particles by face, read per place by [`TopLayer::at_place`].
    pub fn with_plasma(mut self, p: Option<Plasma>) -> Self {
        self.plasma =
            p.filter(|p| p.trailing_w_m2 + p.leading_w_m2 > 0.0 || p.cold_ions_kg_m2_s > 0.0);
        self
    }

    /// The layer on ground that has lain open `t_s` seconds over clean ice,
    /// as a globe mean (the field's particles spread evenly).
    pub fn at(&self, t_s: f64) -> LayerAt {
        self.at_place(t_s, None)
    }

    /// The layer at a place `trailing_cos` (cosine of the angle from the
    /// trailing apex; None for a globe mean) that has lain open `t_s` seconds.
    pub fn at_place(&self, t_s: f64, trailing_cos: Option<f64>) -> LayerAt {
        let (red_k, dark_k, sulphur) = match self.plasma {
            None => (self.red, self.dark, 0.0),
            Some(p) => {
                let locked = p.locked && trailing_cos.is_some();
                let a = run(
                    "sse.surface.apex_share",
                    &[
                        p.trailing_w_m2,
                        p.leading_w_m2,
                        trailing_cos.unwrap_or(0.0).clamp(-1.0, 1.0),
                        p.cold_ions_kg_m2_s,
                        p.cold_ion_mass_u,
                        if locked { 1.0 } else { 0.0 },
                    ],
                );
                // Sulphur joins the layer only where the pack names a
                // material to draw it with (none in the base pack yet).
                let sul = if self.mats.iter().any(|(m, _)| m.role == "sulphur") {
                    a[1]
                } else {
                    0.0
                };
                let total = self.ice + self.organics + self.dust + sul;
                let c = run("sse.surface.radiation_change", &[a[0], total]);
                (c[0], c[1], sul)
            }
        };
        let total = self.ice + self.organics + self.dust + sulphur;
        let share = |s: f64| {
            run(
                "sse.surface.top_layer_share",
                &[s, total, 0.0, t_s, self.column],
            )[0]
        };
        let dust = share(self.dust).clamp(0.0, 1.0);
        let sul = if sulphur > 0.0 {
            share(sulphur).clamp(0.0, 1.0 - dust)
        } else {
            0.0
        };
        let org = share(self.organics).clamp(0.0, 1.0 - dust - sul);
        let red = org * red_k;
        let dark = org * dark_k;
        let ice = (1.0 - dust - sul - red - dark).max(0.0);
        let shares = [ice, dust, red, dark, sul];
        LayerAt {
            shares,
            rgb: self.colour(shares),
        }
    }

    /// Reflectance at 650, 550 and 450 nm of the materials in these shares.
    fn colour(&self, shares: [f64; 5]) -> [f64; 3] {
        let pick: Vec<(f64, &LayerMaterial, [f64; 3])> = ROLES
            .iter()
            .zip(shares)
            .filter_map(|(role, x)| {
                self.mats
                    .iter()
                    .find(|(m, _)| m.role == *role)
                    .map(|(m, w)| (x, m, *w))
            })
            .collect();
        mixed_reflectance(&pick)
    }

    /// IF1: the layer's colour with dust making up `dust` of it by mass, the
    /// rest as its oldest ground has it.
    pub fn rgb_with_dust(&self, dust: f64) -> [f64; 3] {
        let old = self.at(1.0e18).shares;
        let rest = (1.0 - old[1]).max(1e-12);
        let mut x = old.map(|s| s / rest * (1.0 - dust));
        x[1] = dust;
        if old[1] >= 1.0 - 1e-9 {
            x = [1.0 - dust, dust, 0.0, 0.0, 0.0];
        }
        self.colour(x)
    }

    /// IF2: clean ice's colour with `share` of it, by mass, the ocean's
    /// organics, as far as radiation has turned them red and then dark at a
    /// place `trailing_cos` from the trailing apex.
    pub fn rgb_stained(&self, share: f64, trailing_cos: f64) -> LayerAt {
        let (red, dark) = match self.plasma {
            None => (self.red, self.dark),
            Some(p) => {
                let face = if p.locked { 1.0 } else { 0.0 };
                let x = [
                    p.trailing_w_m2,
                    p.leading_w_m2,
                    trailing_cos,
                    0.0,
                    1.0,
                    face,
                ];
                let power = run("sse.surface.apex_share", &x)[0];
                let c = run(
                    "sse.surface.radiation_change",
                    &[power, self.ice + self.organics + self.dust],
                );
                (c[0], c[1])
            }
        };
        let (red, dark) = (share * red, share * dark);
        let shares = [1.0 - red - dark, 0.0, red, dark, 0.0];
        LayerAt {
            shares,
            rgb: self.colour(shares),
        }
    }

    /// The layer's colour over every open age and place, worked out once for
    /// a map (KR5): a map reads tens of thousands of points, and each exact
    /// answer runs several blocks and a Hapke sum. Ages are a log grid of 16
    /// steps a decade from 10⁷ s to 10^17.5 s (with clean ice at 0), places 17
    /// steps of the cosine from the trailing apex for a locked moon under
    /// the plasma (one otherwise); a point is read between its grid nodes.
    // plumbing: fills a table by asking the top layer's blocks at each age
    // and place.
    pub fn table(&self) -> LayerTable {
        let faces = matches!(self.plasma, Some(p) if p.locked);
        let n_cos = if faces { TABLE_COS } else { 1 };
        let mut ages = vec![0.0];
        for i in 0..=TABLE_AGES {
            ages.push(m::pow(10.0, TABLE_LOG_T0 + i as f64 / TABLE_PER_DECADE));
        }
        let mut rgb = Vec::with_capacity(ages.len() * n_cos);
        for &t in &ages {
            for j in 0..n_cos {
                let c = if faces {
                    Some(-1.0 + 2.0 * j as f64 / (n_cos - 1) as f64)
                } else {
                    None
                };
                rgb.push(self.at_place(t, c).rgb);
            }
        }
        LayerTable { ages, n_cos, rgb }
    }

    /// One plain sentence for the world's surface record.
    pub fn say(&self, at: &LayerAt) -> String {
        let pct = |x: f64| m::round(x * 1e4) / 100.0;
        let sul = if at.shares[4] > 0.0 {
            format!(
                ", {}% sulphur brought by its planet's plasma",
                pct(at.shares[4])
            )
        } else {
            String::new()
        };
        format!(
            "Its old open ice's top layer: {}% dark dust from space, {}% red organic residue and {}% dark carbon made by radiation from the organics its fresh ice carries{sul}; reflectance {:.2} at 550 nm.",
            pct(at.shares[1]),
            pct(at.shares[2]),
            pct(at.shares[3]),
            at.rgb[1]
        )
    }
}

/// The ground the landings are stirred into, kg/m²: the dark infall times
/// the lag time, both read from `sse.surface.ice_dust_lag`, so an edit to
/// either reaches the top layer and the two-material case stays the lag.
pub(crate) fn mixed_column() -> f64 {
    // With nothing settling, D(t) = 1 − e^(−t/τ): τ = −t / ln(1 − D).
    let t = 1.0e16;
    let d = run("sse.surface.ice_dust_lag", &[t, 0.0, 0.0, 0.0])[0];
    let tau = if d > 0.0 && d < 1.0 {
        -t / m::ln(1.0 - d)
    } else {
        0.0
    };
    dark_infall() * tau
}

/// The dark dust falling in from space, from the lag block's own setting
/// (`sse.surface.ice_dust_lag`'s `dark_infall`): with no fresh ice and one
/// lag time, its lag share is k/(k+r)(1 − e^(−(k+r)t)) with r = k f/f_d, so
/// the share at f = f_d and very long times gives f_d back from any f.
pub(crate) fn dark_infall() -> f64 {
    // D(t → ∞, f) = f_d / (f_d + f): with f = 1, f_d = D / (1 − D).
    let d = run("sse.surface.ice_dust_lag", &[1e30, 0.0, 0.0, 1.0])[0];
    if d < 1.0 {
        d / (1.0 - d)
    } else {
        0.0
    }
}

#[cfg(test)]
#[path = "top_layer_tests.rs"]
mod tests;
