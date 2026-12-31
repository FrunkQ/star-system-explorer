//! A giant's colour worked out layer by layer from its gas mix (picture
//! quality P2): the deep air at the bottom, then for each cloud deck the gas
//! between it and the one below and the deck itself, then the gas above the
//! top deck and the hazes over everything, wavelength by wavelength, and the
//! eye turns the light sent back into a colour.
//!
//! Nothing here names a world, a gas or a cloud. The gas is two numbers per
//! molecule of air at each wavelength (Rayleigh scattering and absorption,
//! read from the light table and the data sheet by the caller); a deck is a
//! material, a cover, an optical depth and a height; a haze is a colour, an
//! optical depth and how its depth changes with wavelength. Change the mix
//! and the colour follows: more methane eats more red, a deeper deck shows
//! more of the blue air above it, a thinner top deck lets the deep air
//! through.
//!
//! The physics is four formula blocks in `packs/base-physics/formulas/light.json`:
//! `sse.light.gas_column_between` (the molecules between two heights of a
//! hydrostatic air), `sse.light.slab_reflectance` (two-stream reflectance and
//! transmission of a layer, Meador and Weaver 1980), `sse.light.particle_albedo`
//! (a measured material's droplets, anomalous diffraction) and
//! `sse.light.add_layer` (the adding method). Every layer's reflectance and
//! transmission come from the slab block, kept by quantised optical depth so
//! a face of thousands of cells reads each only once.

use crate::colour::{response, run};
use crate::haze::IndexTable;
use sse_core::order::Order as _;
use sse_flow::Atom;
use std::sync::Arc;

/// The Mie series block: extinction, scattering, asymmetry of one sphere.
const MIE: &str = "sse.light.mie_scattering";
/// The same over a gamma spread of sizes (Hansen and Travis 1974).
const MIE_SPREAD: &str = "sse.light.mie_size_spread";

/// How widely a cloud's or haze's particle sizes spread where the sheet's
/// index gives no spread of its own (`size_variance`, the spread a retrieved
/// index was fitted with): effective variance 0.05, the gamma distribution
/// Braude et al. 2020 (Icarus 338, 113589, section 3.3) fit Jupiter's
/// clouds with. One sphere's Mie ripples (a 1 µm sphere's extinction dips
/// by a quarter in the red) are not in any real cloud.
pub const SIZE_VARIANCE: f64 = 0.05;
use crate::table::Eye;
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use std::collections::BTreeMap;

/// Asymmetry parameter of cloud droplets and ice crystals in visible light,
/// about 0.85; of haze particles, smaller and less forward-scattering,
/// about 0.7 (Hansen and Travis 1974, Space Sci. Rev. 16, 527). The same
/// two numbers the renderer's weather layer uses.
pub const CLOUD_G: f64 = 0.85;
pub const HAZE_G: f64 = 0.7;

/// The channel centres a three-channel colour stands for, nm (red, green,
/// blue): the means of the renderer's channel samples.
const CHANNEL_CENTRE_NM: [f64; 3] = [650.0, 550.0, 460.0];

/// A layer thick enough to stand for one that goes on below sight.
const DEEP_TAU: f64 = 1.0e6;

/// Optical depths are kept in steps of 2% (ln τ × 50, rounded); below this
/// a layer is left out.
const TAU_STEPS: f64 = 50.0;
const LEAST_TAU: f64 = 1.0e-4;
const COLUMN: &str = "sse.light.gas_column_between";
const PAIR: &str = "sse.gas.pair_optical_depth";

/// The air's hydrostatic shape, read by `sse.light.gas_column_between`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct AirShape {
    /// Pressure at height zero (a giant's 1 bar level), Pa.
    pub p0_pa: f64,
    pub scale_height_m: f64,
    /// Mean mass of one molecule, kg.
    pub molecule_kg: f64,
    pub gravity_m_s2: f64,
}

/// What one molecule of the air does to light at each wavelength.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct GasLight {
    pub wavelengths_m: Vec<f64>,
    /// Rayleigh cross-section per molecule of the mix, m².
    pub rayleigh_m2: Vec<f64>,
    /// Absorption per molecule of the mix (each gas's mole fraction times
    /// its cross-section, summed), m², with every gas at its deep share.
    pub absorb_m2: Vec<f64>,
    /// Absorption by colliding pairs, m⁵: each pair's two mole fractions
    /// times its coefficient, summed. It grows with the density squared, so
    /// it can't be a cross-section per molecule. Empty: none.
    #[serde(default)]
    pub pairs_m5: Vec<f64>,
    /// Gases held to their vapour curve above their own deck: counted at
    /// their share there, not at the deep share `absorb_m2` assumes.
    #[serde(default)]
    pub held: Vec<HeldGas>,
}

/// A gas whose share falls above a height (it condenses there, L4).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct HeldGas {
    /// Absorption per molecule of this gas, m², at each wavelength.
    pub absorb_m2: Vec<f64>,
    /// Its share of the air below `heights_m[0]`, as `absorb_m2` of the mix counts it.
    pub deep_share: f64,
    /// Heights, rising, m, and its share of the air at each; above the last
    /// it keeps the last share.
    pub heights_m: Vec<f64>,
    pub shares: Vec<f64>,
}

/// What a material's particles are, for the slab block.
#[derive(Clone, Debug, PartialEq)]
pub enum Optics {
    /// Measured n + ik on the sheet, and the particles' radius, m.
    Index { table: IndexTable, radius_m: f64 },
    /// Only a colour is known: how a thick layer of it looks, linear sRGB.
    Colour([f64; 3]),
}

/// A material ready for the slab block: its single-scattering albedo and
/// extinction (relative to its reference wavelength) at each wavelength.
#[derive(Clone, Debug, PartialEq)]
pub struct Material {
    pub omega: Vec<f64>,
    pub extinction: Vec<f64>,
    /// Asymmetry at each wavelength: the Mie series' over the size spread
    /// for a measured index, the given number for a colour-only material.
    pub asymmetry: Vec<f64>,
}

/// One cloud deck of one cell.
#[derive(Clone, Debug, PartialEq)]
pub struct Deck {
    /// Index into the painter's materials.
    pub material: usize,
    pub cover: f64,
    /// Optical depth at the material's reference wavelength.
    pub optical_depth: f64,
    /// The deck's middle, above height zero, m (drawn as a thin sheet there).
    pub height_m: f64,
    /// Its base and top, m (equal to `height_m` where its thickness is not known): a haze that sits between them
    /// splits it there, the deck's depth shared by height either side.
    pub base_m: f64,
    pub top_m: f64,
}

/// A haze: at its own height among the decks and the gas, or over everything where its height is not known.
#[derive(Clone, Debug, PartialEq)]
pub struct Haze {
    pub material: usize,
    pub optical_depth: f64,
    /// Where it sits, m above height zero, or None for over the top of the air.
    pub height_m: Option<f64>,
    /// Half its thickness, m: its depth spread evenly from `height_m − half_m` to `height_m + half_m` (0: a thin
    /// layer).
    pub half_m: f64,
}

/// The single-scattering albedo whose semi-infinite layer, at asymmetry g,
/// sends back `r`: the slab block inverted by bisection.
fn omega_for(r: f64, g: f64) -> Result<f64, String> {
    let target = r.clamp(0.0, 0.9999);
    let (mut lo, mut hi) = (0.0_f64, 1.0_f64);
    for _ in 0..40 {
        let mid = 0.5 * (lo + hi);
        let got = run("sse.light.slab_reflectance", &[DEEP_TAU, mid, g])?[0];
        if got < target {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    Ok(0.5 * (lo + hi))
}

/// Linear in wavelength between the channel centres, flat beyond them.
fn across_channels(v: [f64; 3], nm: f64) -> f64 {
    // Blue (460), green (550), red (650), rising.
    let (x, y) = (
        [
            CHANNEL_CENTRE_NM[2],
            CHANNEL_CENTRE_NM[1],
            CHANNEL_CENTRE_NM[0],
        ],
        [v[2], v[1], v[0]],
    );
    if nm <= x[0] {
        return y[0];
    }
    if nm >= x[2] {
        return y[2];
    }
    let i = if nm < x[1] { 0 } else { 1 };
    y[i] + (nm - x[i]) / (x[i + 1] - x[i]) * (y[i + 1] - y[i])
}

impl Material {
    /// From measured optics or a colour. `at_nm`: the wavelength the layer's
    /// optical depth is given at; `angstrom`: for a colour-only material,
    /// how its depth falls with wavelength, τ ∝ λ^-angstrom (0: grey).
    pub fn new(
        optics: &Optics,
        asymmetry: f64,
        at_nm: f64,
        angstrom: f64,
        wavelengths_m: &[f64],
    ) -> Result<(Self, bool), String> {
        let mut stretched = false;
        let (omega, extinction, asym) = match optics {
            Optics::Index { table, radius_m } => {
                // The Mie series over the size spread, exact for spheres of
                // any size: anomalous diffraction overstates the scattering
                // of particles smaller than the wavelength (a 0.05 µm haze
                // about fourfold), and the asymmetry is the particles' own,
                // not a stand-in.
                let v = table.size_variance.unwrap_or(SIZE_VARIANCE);
                let (n0, k0, _) = table.at(at_nm);
                let q0 = run(MIE_SPREAD, &[*radius_m, v, at_nm * 1e-9, n0, k0])?[0];
                let mut om = vec![];
                let mut ex = vec![];
                let mut gs = vec![];
                for l in wavelengths_m {
                    let (n, k, s) = table.at(l * 1e9);
                    stretched |= s;
                    let a = run(MIE_SPREAD, &[*radius_m, v, *l, n, k])?;
                    om.push(if a[0] > 0.0 {
                        (a[1] / a[0]).clamp(0.0, 1.0)
                    } else {
                        1.0
                    });
                    ex.push(if q0 > 0.0 { a[0] / q0 } else { 1.0 });
                    gs.push(a[2].clamp(-1.0, 1.0));
                }
                (om, ex, gs)
            }
            Optics::Colour(c) => {
                let w = [
                    omega_for(c[0], asymmetry)?,
                    omega_for(c[1], asymmetry)?,
                    omega_for(c[2], asymmetry)?,
                ];
                let om = wavelengths_m
                    .iter()
                    .map(|l| across_channels(w, l * 1e9))
                    .collect();
                let ex = wavelengths_m
                    .iter()
                    .map(|l| {
                        if angstrom == 0.0 {
                            1.0
                        } else {
                            m::pow(at_nm / (l * 1e9), angstrom)
                        }
                    })
                    .collect();
                (om, ex, vec![asymmetry; wavelengths_m.len()])
            }
        };
        Ok((
            Material {
                omega,
                extinction,
                asymmetry: asym,
            },
            stretched,
        ))
    }
}

/// The adding method, `sse.light.add_layer`: a layer (R, T) over what lies
/// below it (Rb), light bouncing between them. A layer and a floor that
/// both send everything back send everything back.
pub fn add(r: f64, t: f64, rb: f64) -> Result<f64, String> {
    add_with(&*crate::colour::block(ADD_LAYER), r, t, rb)
}

const ADD_LAYER: &str = "sse.light.add_layer";
const SLAB: &str = "sse.light.slab_reflectance";

/// [`add`] through a block already looked up: the painter looks its two
/// blocks up once, not once per wavelength per layer per cell (audit
/// `slow-work-2026-12-06` item 1: the lookups were near half its time).
fn add_with(block: &dyn Atom, r: f64, t: f64, rb: f64) -> Result<f64, String> {
    if r * rb >= 1.0 {
        return Ok(1.0);
    }
    Ok(block
        .eval(
            &[r.clamp(0.0, 1.0), t.clamp(0.0, 1.0), rb.clamp(0.0, 1.0)],
            &[],
        )
        .map_err(|e| format!("{ADD_LAYER}: {e}"))?[0])
}

/// Works out cells' colours for one world: what is the same for every cell
/// (the gas, the light, the materials) is read once, and each layer's
/// reflectance and transmission once per quantised optical depth.
pub struct Painter {
    air: AirShape,
    /// Molecules in a cubic metre at height zero.
    density_m3: f64,
    gas: GasLight,
    materials: Vec<Material>,
    /// The eye's responses times the light, at each wavelength.
    lit_xyz: Vec<[f64; 3]>,
    xyz_to_rgb: [[f64; 3]; 3],
    rgb_in: [f64; 3],
    deep: Vec<f64>,
    slabs: BTreeMap<(usize, i64), Vec<(f64, f64)>>,
    /// Layers of materials mixed in one volume, by each part's material and quantised depth.
    mixes: BTreeMap<Vec<(usize, i64)>, Layer>,
    gaps: BTreeMap<(i64, i64), Vec<(f64, f64)>>,
    /// `sse.light.add_layer` and `sse.light.slab_reflectance` in force,
    /// looked up once.
    add_block: Arc<dyn Atom>,
    slab_block: Arc<dyn Atom>,
}

/// A layer's (R, T) at each wavelength.
type Layer = Vec<(f64, f64)>;

/// Materials mixed in one volume, each at its optical depth.
type Parts = Vec<(usize, f64)>;

/// One layer's (R, T) at each wavelength from the slab block.
fn slab(
    block: &dyn Atom,
    tau: impl Fn(usize) -> f64,
    omega: impl Fn(usize) -> f64,
    g: impl Fn(usize) -> f64,
    n: usize,
) -> Result<Vec<(f64, f64)>, String> {
    (0..n)
        .map(|i| {
            let s = block
                .eval(&[tau(i), omega(i).clamp(0.0, 1.0), g(i)], &[])
                .map_err(|e| format!("{SLAB}: {e}"))?;
            Ok((s[0], s[1]))
        })
        .collect()
}

impl Painter {
    /// `light`: the star's light at the eye's wavelengths (only its shape
    /// matters). `gas` must be at the eye's wavelengths too.
    pub fn new(
        eye: &Eye,
        light: &[f64],
        air: AirShape,
        gas: GasLight,
        materials: Vec<Material>,
    ) -> Result<Self, String> {
        let wl = eye.wavelengths_m();
        if light.len() != wl.len()
            || gas.wavelengths_m.len() != wl.len()
            || gas.rayleigh_m2.len() != wl.len()
            || gas.absorb_m2.len() != wl.len()
            || !(gas.pairs_m5.is_empty() || gas.pairs_m5.len() == wl.len())
        {
            return Err(format!(
                "the light and the gas are needed at the eye's {} wavelengths",
                wl.len()
            ));
        }
        if materials
            .iter()
            .any(|x| x.omega.len() != wl.len() || x.extinction.len() != wl.len())
        {
            return Err("every material is needed at the eye's wavelengths".into());
        }
        if !(air.p0_pa > 0.0
            && air.scale_height_m > 0.0
            && air.molecule_kg > 0.0
            && air.gravity_m_s2 > 0.0)
        {
            return Err(
                "the air needs a pressure, scale height, molecule mass and gravity above zero"
                    .into(),
            );
        }
        let mut lit_xyz = vec![];
        let mut sum = [0.0; 3];
        for (l, e) in wl.iter().zip(light) {
            let r = response(eye, *l)?;
            let v = [r[0] * e, r[1] * e, r[2] * e];
            for k in 0..3 {
                sum[k] += v[k];
            }
            lit_xyz.push(v);
        }
        let xyz_to_rgb = eye.xyz_to_linear_srgb;
        let rgb_in = mul(&xyz_to_rgb, sum);
        // The deep air: clear gas going on below sight, its albedo scattering
        // over scattering plus absorption, its pairs at height zero's density.
        let whole = run(
            COLUMN,
            &[
                air.p0_pa,
                0.0,
                1000.0 * air.scale_height_m,
                air.scale_height_m,
                air.molecule_kg,
                air.gravity_m_s2,
            ],
        )?[0];
        let density_m3 = whole / air.scale_height_m;
        let deep = (0..wl.len())
            .map(|i| {
                let pairs = gas.pairs_m5.get(i).copied().unwrap_or(0.0);
                let pairs = run(PAIR, &[pairs, density_m3, 1.0])?[0];
                let (s, a) = (gas.rayleigh_m2[i], gas.absorb_m2[i] + pairs);
                let om = if s + a > 0.0 { s / (s + a) } else { 1.0 };
                Ok(run("sse.light.slab_reflectance", &[DEEP_TAU, om, 0.0])?[0])
            })
            .collect::<Result<Vec<_>, String>>()?;
        Ok(Painter {
            air,
            density_m3,
            gas,
            materials,
            lit_xyz,
            xyz_to_rgb,
            rgb_in,
            deep,
            slabs: BTreeMap::new(),
            mixes: BTreeMap::new(),
            gaps: BTreeMap::new(),
            add_block: crate::colour::block(ADD_LAYER),
            slab_block: crate::colour::block(SLAB),
        })
    }

    fn n(&self) -> usize {
        self.gas.wavelengths_m.len()
    }

    /// The gas between two heights (z2 = ∞ for the top of the air).
    pub(crate) fn gap(&mut self, z1: f64, z2: f64) -> Result<Vec<(f64, f64)>, String> {
        let h = self.air.scale_height_m;
        let key = (
            m::round(z1 / 100.0) as i64,
            if z2.is_finite() {
                m::round(z2 / 100.0) as i64
            } else {
                i64::MAX
            },
        );
        if let Some(v) = self.gaps.get(&key) {
            return Ok(v.clone());
        }
        let top = if z2.is_finite() {
            z2
        } else {
            z1.max(0.0) + 1000.0 * h
        };
        let a = self.air.clone();
        let column = |lo: f64, hi: f64| -> Result<f64, String> {
            if hi <= lo {
                return Ok(0.0);
            }
            Ok(run(COLUMN, &[a.p0_pa, lo, hi, h, a.molecule_kg, a.gravity_m_s2])?[0])
        };
        let col = column(z1, top)?;
        // Held gases: their molecules over the gap at the share they really
        // have there, less what the deep share counted (L4).
        let mut ab: Vec<f64> = self.gas.absorb_m2.iter().map(|x| x * col).collect();
        for g in &self.gas.held {
            let n = g.heights_m.len().min(g.shares.len());
            if n == 0 {
                continue;
            }
            let mut extra = 0.0;
            for j in 0..n {
                let lo = g.heights_m[j].max(z1);
                let (hi, x) = if j + 1 < n {
                    let (xa, xb) = (g.shares[j], g.shares[j + 1]);
                    (
                        g.heights_m[j + 1].min(top),
                        if xa > 0.0 && xb > 0.0 {
                            m::sqrt(xa * xb)
                        } else {
                            0.5 * (xa + xb)
                        },
                    )
                } else {
                    (top, g.shares[j])
                };
                extra += (x - g.deep_share) * column(lo, hi)?;
            }
            for (i, v) in ab.iter_mut().enumerate() {
                *v = (*v + extra * g.absorb_m2.get(i).copied().unwrap_or(0.0)).max(0.0);
            }
        }
        // Pairs follow the density squared, which falls off in half the scale
        // height: the same column block with half the height, met at half the
        // density at height zero.
        if !self.gas.pairs_m5.is_empty() && top > z1 {
            let shape = [a.p0_pa, z1, top, 0.5 * h, a.molecule_kg, a.gravity_m_s2];
            let squared = run(COLUMN, &shape)?[0];
            for (v, k) in ab.iter_mut().zip(&self.gas.pairs_m5) {
                *v += run(PAIR, &[*k, 0.5 * self.density_m3, squared])?[0];
            }
        }
        let s = &self.gas.rayleigh_m2;
        let v = slab(
            &*self.slab_block,
            |i| s[i] * col + ab[i],
            |i| {
                let t = s[i] * col + ab[i];
                if t > 0.0 {
                    s[i] * col / t
                } else {
                    1.0
                }
            },
            |_| 0.0,
            self.n(),
        )?;
        self.gaps.insert(key, v.clone());
        Ok(v)
    }

    /// A material's layer at an optical depth (kept to 2% steps).
    fn layer(&mut self, material: usize, tau: f64) -> Result<Vec<(f64, f64)>, String> {
        let q = m::round(m::ln(tau) * TAU_STEPS) as i64;
        if let Some(v) = self.slabs.get(&(material, q)) {
            return Ok(v.clone());
        }
        let t = m::exp(q as f64 / TAU_STEPS);
        let mat = self
            .materials
            .get(material)
            .ok_or("no such material")?
            .clone();
        let v = slab(
            &*self.slab_block,
            |i| t * mat.extinction[i],
            |i| mat.omega[i],
            |i| mat.asymmetry[i],
            self.n(),
        )?;
        self.slabs.insert((material, q), v.clone());
        Ok(v)
    }

    /// Materials mixed in one volume (a haze inside a cloud), each at its optical depth: one layer whose depth,
    /// single-scattering albedo and asymmetry are the parts' added by their extinction and scattering, each depth
    /// kept to the same 2% steps as [`Painter::layer`].
    fn mixed(&mut self, parts: &[(usize, f64)]) -> Result<Vec<(f64, f64)>, String> {
        if let [(material, tau)] = parts {
            return self.layer(*material, *tau);
        }
        let key: Vec<(usize, i64)> = parts
            .iter()
            .map(|(mt, t)| (*mt, m::round(m::ln(*t) * TAU_STEPS) as i64))
            .collect();
        if let Some(v) = self.mixes.get(&key) {
            return Ok(v.clone());
        }
        let n = self.n();
        let mats = key
            .iter()
            .map(|(mt, q)| {
                Ok((
                    self.materials.get(*mt).ok_or("no such material")?.clone(),
                    m::exp(*q as f64 / TAU_STEPS),
                ))
            })
            .collect::<Result<Vec<_>, String>>()?;
        let mut tau = vec![0.0; n];
        let mut sca = vec![0.0; n];
        let mut gs = vec![0.0; n];
        for (mat, t) in &mats {
            for i in 0..n {
                let e = t * mat.extinction[i];
                tau[i] += e;
                sca[i] += e * mat.omega[i];
                gs[i] += e * mat.omega[i] * mat.asymmetry[i];
            }
        }
        let v = slab(
            &*self.slab_block,
            |i| tau[i],
            |i| if tau[i] > 0.0 { sca[i] / tau[i] } else { 1.0 },
            |i| if sca[i] > 0.0 { gs[i] / sca[i] } else { 0.0 },
            n,
        )?;
        self.mixes.insert(key, v.clone());
        Ok(v)
    }

    /// What a cell sends back at each wavelength: decks in any order (they
    /// are sorted by height), each haze at its height, or on top where it has
    /// none. A haze that shares heights with a whole-cover deck (between its
    /// base and top) is mixed through that part of it, one volume of cloud
    /// and haze, so light scattered again and again inside the cloud meets
    /// the haze's particles on every pass, as for a colourant inside the top
    /// of a cloud (Braude et al. 2020's profiles overlap there; Sromovsky et
    /// al. 2017 coat the cloud's particles with it). Its share outside every
    /// such deck is a layer at its height.
    pub fn reflectance(&mut self, decks: &[Deck], hazes: &[Haze]) -> Result<Vec<f64>, String> {
        let n = self.n();
        let mut r = self.deep.clone();
        // Hazes with a height: (low, high, depth per metre or the whole depth for a thin one, material, left).
        let mut placed: Vec<(f64, f64, f64, usize, f64)> = hazes
            .iter()
            .filter(|h| h.optical_depth > LEAST_TAU)
            .filter_map(|h| {
                let z = h.height_m?;
                let half = h.half_m.max(0.0);
                let per = if half > 0.0 {
                    h.optical_depth / (2.0 * half)
                } else {
                    0.0
                };
                Some((z - half, z + half, per, h.material, h.optical_depth))
            })
            .collect();
        // Every piece of the column: (height, cover, parts).
        let mut pieces: Vec<(f64, f64, Parts)> = vec![];
        for d in decks
            .iter()
            .filter(|d| d.cover > 0.0 && d.optical_depth > LEAST_TAU)
        {
            let whole = d.cover >= 1.0 && d.top_m > d.base_m;
            let mut cuts: Vec<f64> = if whole {
                placed
                    .iter()
                    .filter(|p| p.2 > 0.0)
                    .flat_map(|p| [p.0, p.1])
                    .filter(|z| *z > d.base_m && *z < d.top_m)
                    .collect()
            } else {
                vec![]
            };
            if cuts.is_empty()
                && !(whole
                    && placed
                        .iter()
                        .any(|p| p.2 > 0.0 && p.0 < d.top_m && p.1 > d.base_m))
            {
                pieces.push((d.height_m, d.cover, vec![(d.material, d.optical_depth)]));
                continue;
            }
            cuts.order_by(f64::total_cmp);
            let span = d.top_m - d.base_m;
            let mut lo = d.base_m;
            for hi in cuts.into_iter().chain([d.top_m]) {
                let mid = 0.5 * (lo + hi);
                let mut parts = vec![(d.material, d.optical_depth * (hi - lo) / span)];
                for p in placed
                    .iter_mut()
                    .filter(|p| p.2 > 0.0 && p.0 <= mid && p.1 >= mid)
                {
                    let t = p.2 * (hi - lo);
                    parts.push((p.3, t));
                    p.4 -= t;
                }
                parts.retain(|x| x.1 > LEAST_TAU);
                if !parts.is_empty() {
                    pieces.push((mid, 1.0, parts));
                }
                lo = hi;
            }
        }
        for p in &placed {
            if p.4 > LEAST_TAU {
                pieces.push((0.5 * (p.0 + p.1), 1.0, vec![(p.3, p.4)]));
            }
        }
        pieces.order_by(|a, b| a.0.total_cmp(&b.0));
        let mut z = pieces.first().map(|p| p.0).unwrap_or(0.0);
        for (height, cover, parts) in pieces {
            if height > z {
                let g = self.gap(z, height)?;
                for i in 0..n {
                    r[i] = add_with(&*self.add_block, g[i].0, g[i].1, r[i])?;
                }
                z = height;
            }
            let s = self.mixed(&parts)?;
            let c = cover.min(1.0);
            for i in 0..n {
                // Partly covered: the cloud's share of the cell sends back,
                // the rest lets the light through.
                r[i] = add_with(&*self.add_block, c * s[i].0, c * s[i].1 + (1.0 - c), r[i])?;
            }
        }
        let g = self.gap(z, f64::INFINITY)?;
        for i in 0..n {
            r[i] = add_with(&*self.add_block, g[i].0, g[i].1, r[i])?;
        }
        for h in hazes
            .iter()
            .filter(|h| h.optical_depth > LEAST_TAU && h.height_m.is_none())
        {
            let s = self.layer(h.material, h.optical_depth)?;
            for i in 0..n {
                r[i] = add_with(&*self.add_block, s[i].0, s[i].1, r[i])?;
            }
        }
        Ok(r)
    }

    /// The cell's colour as a reflectance a renderer multiplies by: linear
    /// sRGB of the light sent back over the light's own, each channel 0 to 1.
    pub fn seen_rgb(&mut self, decks: &[Deck], hazes: &[Haze]) -> Result<[f64; 3], String> {
        let r = self.reflectance(decks, hazes)?;
        let mut xyz = [0.0; 3];
        for (v, ri) in self.lit_xyz.iter().zip(&r) {
            for k in 0..3 {
                xyz[k] += v[k] * ri;
            }
        }
        let out = mul(&self.xyz_to_rgb, xyz);
        Ok([0, 1, 2].map(|k| {
            if self.rgb_in[k] > 0.0 {
                (out[k] / self.rgb_in[k]).clamp(0.0, 1.0)
            } else {
                0.0
            }
        }))
    }
}

fn mul(mx: &[[f64; 3]; 3], v: [f64; 3]) -> [f64; 3] {
    [0, 1, 2].map(|k| mx[k][0] * v[0] + mx[k][1] * v[1] + mx[k][2] * v[2])
}

/// One spelling for a condensate's name: lower case, "sulph" as "sulf",
/// phase words dropped ("ammonia ice" is the substance ammonia), as the
/// renderer's `nameKey`.
pub fn name_key(s: &str) -> String {
    let low = s.to_lowercase().replace("sulph", "sulf");
    let phase = [
        "ice", "ices", "frost", "snow", "droplet", "droplets", "cloud", "clouds", "haze", "liquid",
        "vapour", "vapor",
    ];
    low.split(|c: char| !c.is_alphanumeric() && c != '-')
        .filter(|w| !w.is_empty() && !phase.contains(w))
        .collect::<Vec<_>>()
        .join(" ")
}

/// The sheet's substance a condensate names, by its id or any of its names.
pub fn substance_named(sheet: &sse_reference::Reference, condensate: &str) -> Option<String> {
    named_in(sheet, "substances", condensate)
}

/// The sheet's row, in `table`, that a name means, by its id or any of its
/// names.
fn named_in(sheet: &sse_reference::Reference, table: &str, name: &str) -> Option<String> {
    let want = name_key(name);
    if want.is_empty() {
        return None;
    }
    let listing = sheet.listing(Some(table));
    let ids = listing.get(table)?.as_array()?;
    for id in ids.iter().filter_map(|v| v.as_str()) {
        if name_key(id) == want {
            return Some(id.to_string());
        }
        let row = sheet.row(table, id)?;
        let names = row.get("names").and_then(|n| n.as_object());
        if names.is_some_and(|n| {
            n.values()
                .filter_map(|v| v.as_str())
                .any(|v| name_key(v) == want)
        }) {
            return Some(id.to_string());
        }
    }
    None
}

/// A haze's measured or retrieved index from the sheet, when the haze's
/// kind names a substance or mixture that carries one
/// (`optical.refractive_index`); `None` when the sheet has no index for it
/// yet, and the haze is drawn from its colour.
pub fn haze_optics(
    sheet: &sse_reference::Reference,
    kind: &str,
    radius_m: f64,
) -> Result<Option<Optics>, String> {
    if radius_m <= 0.0 {
        return Ok(None);
    }
    Ok(haze_table(sheet, kind)?.map(|table| Optics::Index { table, radius_m }))
}

/// The index table a haze's kind names on the sheet (a substance's or a
/// mixture's), whatever its particles' size: [`haze_optics`] less the size,
/// so a caller with many cells of one kind searches the sheet once.
pub fn haze_table(
    sheet: &sse_reference::Reference,
    kind: &str,
) -> Result<Option<IndexTable>, String> {
    let Some(id) =
        named_in(sheet, "substances", kind).or_else(|| named_in(sheet, "mixtures", kind))
    else {
        return Ok(None);
    };
    IndexTable::from_sheet(sheet, &id)
}

/// A haze moved to the particle size its index was retrieved for, holding
/// its mass per area: the optical depth at `at_nm` scales as Q / r (a
/// layer of spheres of one density, tau = 3 Q M / (4 rho r)), with Q each
/// size's extinction efficiency from the Mie series. Returns
/// the optics at the new size and the new optical depth; an index with no
/// retrieved size, or a haze already at it, comes back as given.
pub fn at_retrieved_size(
    optics: Optics,
    optical_depth: f64,
    at_nm: f64,
) -> Result<(Optics, f64), String> {
    let (optics, rule) = retrieved_size_rule(optics, at_nm)?;
    Ok((optics, rule.depth(optical_depth)))
}

/// How [`at_retrieved_size`] carries a haze's optical depth to the size its
/// index was retrieved for: as given, or times the two ratios (extinction
/// efficiency, then radius). It does not depend on the depth itself, so a
/// world's colours can work it out once per haze and apply it to every cell.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum DepthRule {
    AsGiven,
    Scaled { q_ratio: f64, radius_ratio: f64 },
}

impl DepthRule {
    /// The depth at the retrieved size: `tau * (q_to / q_from) * (r / r_to)`.
    pub fn depth(self, optical_depth: f64) -> f64 {
        match self {
            DepthRule::AsGiven => optical_depth,
            DepthRule::Scaled {
                q_ratio,
                radius_ratio,
            } => optical_depth * q_ratio * radius_ratio,
        }
    }
}

/// The optics at the retrieved size and the rule that carries a depth there
/// ([`at_retrieved_size`] without the depth).
pub fn retrieved_size_rule(optics: Optics, at_nm: f64) -> Result<(Optics, DepthRule), String> {
    let Optics::Index { table, radius_m } = optics else {
        return Ok((optics, DepthRule::AsGiven));
    };
    let Some(r_um) = table.retrieved_radius_um.filter(|r| *r > 0.0) else {
        return Ok((Optics::Index { table, radius_m }, DepthRule::AsGiven));
    };
    let to_m = r_um * 1e-6;
    if radius_m <= 0.0 || to_m == radius_m {
        return Ok((Optics::Index { table, radius_m }, DepthRule::AsGiven));
    }
    let (n, k, _) = table.at(at_nm);
    let q = |r: f64| -> Result<f64, String> { Ok(run(MIE, &[r, at_nm * 1e-9, n, k])?[0]) };
    let (q_from, q_to) = (q(radius_m)?, q(to_m)?);
    if q_from <= 0.0 {
        return Err("a haze's particles have no extinction where its depth is given".into());
    }
    Ok((
        Optics::Index {
            table,
            radius_m: to_m,
        },
        DepthRule::Scaled {
            q_ratio: q_to / q_from,
            radius_ratio: radius_m / to_m,
        },
    ))
}

/// A condensate's optics from the sheet: its measured index for solids
/// (`refractive_index`, the haze table shape) when there is one, else its
/// `condensed_colour_rgb`. None: the sheet has neither.
pub fn condensate_optics(
    sheet: &sse_reference::Reference,
    id: &str,
    radius_m: f64,
) -> Result<Option<Optics>, String> {
    if radius_m > 0.0 {
        if let Some(t) = IndexTable::from_sheet(sheet, id)? {
            return Ok(Some(Optics::Index { table: t, radius_m }));
        }
    }
    let row = sheet
        .row("substances", id)
        .ok_or_else(|| format!("no substance {id} on the sheet"))?;
    let v = row
        .get("optical")
        .and_then(|o| o.get("condensed_colour_rgb"))
        .and_then(|c| c.get("v"))
        .and_then(|v| v.as_array());
    Ok(v.and_then(|v| {
        let c: Vec<f64> = v.iter().filter_map(|x| x.as_f64()).collect();
        (c.len() >= 3).then(|| Optics::Colour([c[0], c[1], c[2]]))
    }))
}
