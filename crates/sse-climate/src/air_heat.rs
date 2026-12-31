//! VC1: an air's own heat capacity, and the dry adiabat it sets.
//!
//! Air cools by g / cp going up (the dry adiabat), so cp decides how fast a column cools
//! with height and where its vapours condense. Each gas's ideal-gas Cp comes off the
//! master data sheet (`thermal.cp_ideal_gas`, NIST-JANAF tables) and changes with
//! temperature: carbon dioxide takes 37 J/mol/K at room temperature and 50 at Venus's
//! surface, against the 29 of a two-atom gas. A one-atom gas takes 5/2 R exactly. A gas the
//! sheet holds without a table takes its rigid-molecule value (7/2 R for two atoms, 4 R for
//! more), a stand-in in the fudge register (`vc1-rigid-gas-cp`). This replaces the
//! 7/2 R / M every dry adiabat used before, which held only for two-atom air.

use crate::conditions::Conditions;
use crate::settings::ClimateSettings;
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use std::collections::BTreeMap;

use crate::conditions::R_GAS;

/// One gas's ideal-gas heat capacity, J mol⁻¹ K⁻¹.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GasCp {
    /// Measured rows (T K, Cp), rising in T; interpolated, ends held.
    Table(Vec<(f64, f64)>),
    /// A constant: 5/2 R for one atom, or the rigid-molecule stand-in.
    Fixed(f64),
}

impl GasCp {
    pub fn at(&self, t_k: f64) -> f64 {
        match self {
            GasCp::Fixed(v) => *v,
            GasCp::Table(rows) => {
                let n = rows.len();
                if n == 0 {
                    return 3.5 * R_GAS;
                }
                if t_k <= rows[0].0 {
                    return rows[0].1;
                }
                if t_k >= rows[n - 1].0 {
                    return rows[n - 1].1;
                }
                let i = rows.partition_point(|r| r.0 <= t_k).clamp(1, n - 1);
                let (t0, c0) = rows[i - 1];
                let (t1, c1) = rows[i];
                c0 + (c1 - c0) * (t_k - t0) / (t1 - t0)
            }
        }
    }

    /// The constant for a gas the sheet holds without a table, by its atom count.
    pub fn rigid(atoms: u32) -> GasCp {
        GasCp::Fixed(match atoms {
            0 | 1 => 2.5 * R_GAS,
            2 => 3.5 * R_GAS,
            _ => 4.0 * R_GAS,
        })
    }
}

/// Every gas on the sheet's heat capacity, by substance id.
pub fn gas_heat(stack: &[sse_pack::PackManifest]) -> Result<BTreeMap<String, GasCp>, String> {
    gas_heat_of(&crate::settings::sheet(stack)?)
}

/// Every gas on the sheet's molar mass, kg/mol, by substance id.
pub fn gas_weight(stack: &[sse_pack::PackManifest]) -> Result<BTreeMap<String, f64>, String> {
    let r = crate::settings::sheet(stack)?;
    let rows = r.tables.get("substances");
    Ok(rows
        .into_iter()
        .flat_map(|t| t.keys())
        .filter_map(|id| Some((id.clone(), r.molar_mass_kg_mol(id)?)))
        .collect())
}

/// What a mole of an air of these gases weighs, kg, by their shares of molecules. None where it names no gas the sheet
/// can weigh, for the caller to say what it guesses instead.
// plumbing: a mean by share.
pub fn mix_molar_kg(cs: &ClimateSettings, gases: &BTreeMap<String, f64>) -> Option<f64> {
    let (mut sum, mut all) = (0.0, 0.0);
    for (g, x) in gases.iter().filter(|(_, x)| **x > 0.0) {
        if let Some(kg) = cs.gas_molar.get(g) {
            sum += x * kg;
            all += x;
        }
    }
    (all > 0.0).then(|| sum / all)
}

/// [`gas_heat`] off a sheet already in hand.
pub fn gas_heat_of(r: &sse_reference::Reference) -> Result<BTreeMap<String, GasCp>, String> {
    let mut out = BTreeMap::new();
    let Some(rows) = r.tables.get("substances") else {
        return Ok(out);
    };
    for (id, row) in rows {
        if row.get("charge").is_some() {
            continue;
        }
        let Some(f) = row.get("formula").and_then(|v| v.as_object()) else {
            continue;
        };
        let atoms: u32 = f
            .values()
            .filter_map(|v| v.as_u64())
            .map(|v| v as u32)
            .sum();
        let table = row
            .get("thermal")
            .and_then(|t| t.get("cp_ideal_gas"))
            .and_then(|t| t.get("rows"))
            .and_then(|r| r.as_array())
            .map(|rows| {
                rows.iter()
                    .filter_map(|r| {
                        let a = r.as_array()?;
                        Some((a.first()?.as_f64()?, a.get(1)?.as_f64()?))
                    })
                    .collect::<Vec<_>>()
            })
            .filter(|v| !v.is_empty());
        let cp = match table {
            Some(t) => {
                if t.windows(2).any(|w| w[1].0 <= w[0].0) {
                    return Err(format!("substance {id}: cp_ideal_gas rows must rise in T"));
                }
                GasCp::Table(t)
            }
            None => GasCp::rigid(atoms),
        };
        out.insert(id.clone(), cp);
    }
    Ok(out)
}

/// The air's molar heat capacity at `t_k`, J mol⁻¹ K⁻¹: its gases' by mole fraction.
/// A gas not on the sheet counts as a two-atom gas; an air with no gases listed is one.
pub fn air_cp_molar(cs: &ClimateSettings, c: &Conditions, t_k: f64) -> f64 {
    mix_cp_molar(cs, &c.gases, t_k)
}

/// [`air_cp_molar`] of a mix in hand.
pub fn mix_cp_molar(cs: &ClimateSettings, gases: &BTreeMap<String, f64>, t_k: f64) -> f64 {
    let (mut sum, mut x_all) = (0.0, 0.0);
    for (g, x) in gases {
        if *x <= 0.0 {
            continue;
        }
        let cp = cs.gas_cp.get(g).map(|v| v.at(t_k)).unwrap_or(3.5 * R_GAS);
        sum += x * cp;
        x_all += x;
    }
    if x_all > 0.0 {
        sum / x_all
    } else {
        3.5 * R_GAS
    }
}

/// The air's heat capacity at `t_k`, J kg⁻¹ K⁻¹.
pub fn air_cp(cs: &ClimateSettings, c: &Conditions, t_k: f64) -> f64 {
    air_cp_molar(cs, c, t_k) / c.mean_molar_kg.max(1e-6)
}

/// How fast the dry air cools going up at `t_k`, K m⁻¹ (g / cp).
pub fn dry_lapse(cs: &ClimateSettings, c: &Conditions, t_k: f64) -> f64 {
    c.gravity_m_s2 / air_cp(cs, c, t_k)
}

/// Step for walking the dry adiabat, m: fine enough that cp barely changes in one.
pub const ADIABAT_STEP_M: f64 = 250.0;

/// Temperature `z_m` above the surface on the dry adiabat, K (fixed steps, the same on
/// every device). Never below `floor_k`, the top of the troposphere.
pub fn adiabat_t(cs: &ClimateSettings, c: &Conditions, z_m: f64, floor_k: f64) -> f64 {
    let n = m::ceil(z_m.max(0.0) / ADIABAT_STEP_M) as usize;
    if n == 0 {
        return c.t_surface_k;
    }
    let dz = z_m / n as f64;
    let mut t = c.t_surface_k;
    for _ in 0..n {
        // Midpoint step: cp at the half-way temperature.
        let half = t - 0.5 * dz * dry_lapse(cs, c, t);
        t -= dz * dry_lapse(cs, c, half);
        if t <= floor_k {
            return floor_k;
        }
    }
    t
}

/// Height where the dry adiabat cools to `t_top_k`, m (the top of the convecting air, fixed
/// steps); `max_m` if it never does below that.
pub fn adiabat_top(cs: &ClimateSettings, c: &Conditions, t_top_k: f64, max_m: f64) -> f64 {
    let mut t = c.t_surface_k;
    let mut z = 0.0;
    while z < max_m {
        if t <= t_top_k {
            return z;
        }
        let half = t - 0.5 * ADIABAT_STEP_M * dry_lapse(cs, c, t);
        t -= ADIABAT_STEP_M * dry_lapse(cs, c, half);
        z += ADIABAT_STEP_M;
    }
    max_m
}
