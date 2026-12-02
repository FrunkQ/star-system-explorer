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
    /// Shares of the organics turned red and carried on to dark carbon.
    red: f64,
    dark: f64,
}

/// What the top layer of one tile is: shares by mass and the colour.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct LayerAt {
    /// Clean ice (with organics radiation has not changed), dark dust, red
    /// residue, dark carbon.
    pub shares: [f64; 4],
    /// Reflectance at 650, 550 and 450 nm.
    pub rgb: [f64; 3],
}

impl TopLayer {
    /// The layer of a world with fresh ice `fresh_kg_m2_s` settling on it and
    /// `belt_w_m2` of radiation into its top layer. None when the settings
    /// name no ice or dust with optics (nothing to mix).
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
        let total = f + dust;
        let c = run("sse.surface.radiation_change", &[belt_w_m2.max(0.0), total]);
        Some(TopLayer {
            mats,
            ice: f - organics,
            organics,
            dust,
            column: mixed_column(),
            red: c[0],
            dark: c[1],
        })
    }

    /// The layer on ground that has lain open `t_s` seconds over clean ice.
    pub fn at(&self, t_s: f64) -> LayerAt {
        let total = self.ice + self.organics + self.dust;
        let share = |s: f64| {
            run(
                "sse.surface.top_layer_share",
                &[s, total, 0.0, t_s, self.column],
            )[0]
        };
        let dust = share(self.dust).clamp(0.0, 1.0);
        let org = share(self.organics).clamp(0.0, 1.0 - dust);
        let red = org * self.red;
        let dark = org * self.dark;
        let ice = (1.0 - dust - red - dark).max(0.0);
        let shares = [ice, dust, red, dark];
        let pick: Vec<(f64, &LayerMaterial, [f64; 3])> = ["ice", "dust", "red", "dark"]
            .iter()
            .zip(shares)
            .filter_map(|(role, x)| {
                self.mats
                    .iter()
                    .find(|(m, _)| m.role == *role)
                    .map(|(m, w)| (x, m, *w))
            })
            .collect();
        LayerAt {
            shares,
            rgb: mixed_reflectance(&pick),
        }
    }

    /// One plain sentence for the world's surface record.
    pub fn say(&self, at: &LayerAt) -> String {
        let pct = |x: f64| m::round(x * 1e4) / 100.0;
        format!(
            "Its old open ice's top layer: {}% dark dust from space, {}% red organic residue and {}% dark carbon made by radiation from the organics its fresh ice carries; reflectance {:.2} at 550 nm.",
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
fn mixed_column() -> f64 {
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
fn dark_infall() -> f64 {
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
