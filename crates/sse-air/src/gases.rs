//! The gases a world's air is kept in, and what the data sheet in force says
//! of each.

use sse_climate::air_heat::GasCp;
use sse_core::math as m;
use sse_reference::Reference;
use std::collections::BTreeMap;
use std::sync::Arc;

/// How many gases a world's air is kept in.
pub const N: usize = 12;

/// The gases, by their id on the data sheet; the last holds what is none of them.
pub const GASES: [&str; N] = [
    "h2", "he", "ch4", "nh3", "n2", "co", "o2", "ar", "co2", "so2", "h2s", "other",
];

/// An amount of each gas, in the order of [`GASES`].
pub type Mix = [f64; N];

pub(crate) const H2: usize = 0;
pub(crate) const HE: usize = 1;
pub(crate) const CH4: usize = 2;
pub(crate) const CO: usize = 5;
pub(crate) const CO2: usize = 8;
pub(crate) const OTHER: usize = N - 1;

/// The coldest and warmest a gas's own pressure is kept at, whole kelvins.
const COLD_K: usize = 15;
const WARM_K: usize = 700;

/// What the sheet says of the gases, read once for the physics in force.
pub struct Gases {
    /// Mass of a mole of each, kg.
    pub molar_kg: Mix,
    pub water_kg_mol: f64,
    /// Hydrogen's share of water by mass.
    pub hydrogen_in_water: f64,
    /// The heat that turns a kilogram of water to steam, J.
    pub water_latent: f64,
    /// The heat that turns a kilogram of each gas's liquid to gas, J; none
    /// where the sheet gives none.
    latent: [Option<f64>; N],
    /// Where water melts, K.
    pub water_melts_k: f64,
    /// ln of the pressure each gas's own frost or liquid holds over it, Pa, at
    /// each whole kelvin; none for a gas the sheet gives no curve for.
    full: [Option<Vec<f64>>; N],
    water_full: Vec<f64>,
    heat: [GasCp; N],
    water_heat: GasCp,
    /// How hard each gas is to dissolve in water; none where the sheet does
    /// not say, which is a gas no sea takes up.
    dissolves: [Option<Dissolves>; N],
}

struct Dissolves {
    /// ln of Henry's constant, Pa, at each kelvin of the curves above.
    henry: Vec<f64>,
    /// The most of the water's molecules the gas can be.
    most_share: f64,
}

/// Henry's constant for a gas in water, laid out as [`curve`] is: by the fit
/// the sheet's row names, no colder nor warmer than it was measured.
// plumbing: lays a law out by the kelvin
fn dissolves(id: &str, water_full: &[f64], critical_k: f64) -> Result<Option<Dissolves>, String> {
    let Some(row) = sse_physics::row("substances", id)
        .and_then(|r| r.get("chemical")?.get("henry_in_water").cloned())
    else {
        return Ok(None);
    };
    let bad = || format!("{id}: its henry_in_water row is not whole");
    let list = |name: &str| -> Option<Vec<f64>> {
        row[name].as_array()?.iter().map(|x| x.as_f64()).collect()
    };
    let number = |name: &str| row[name].as_f64().ok_or_else(bad);
    let [from, to] = list("valid_k").ok_or_else(bad)?[..] else {
        return Err(bad());
    };
    let hot = row["form"] == "hot";
    let law = if hot {
        sse_physics::law("sse.ocean.gas_in_hot_water")?
    } else {
        sse_physics::law("sse.ocean.gas_in_cool_water")?
    };
    let mut henry = vec![];
    for k in COLD_K..=WARM_K {
        let t = (k as f64).clamp(from, to);
        let h = if hot {
            let [a, b, c] = list("terms").ok_or_else(bad)?[..] else {
                return Err(bad());
            };
            law.run1(&[t, read(water_full, t), critical_k, a, b, c])?
        } else {
            law.run1(&[t, number("pa")?, number("at_k")?, number("warmth_k")?])?
        };
        henry.push(m::ln(h));
    }
    Ok(Some(Dissolves {
        henry,
        most_share: row["most_share"].as_f64().unwrap_or(1.0),
    }))
}

/// The pressure a substance's vapour is full at, ln Pa, at each kelvin. Below
/// where it melts, over its ice. Above, on its boiling line where the sheet
/// draws one, else on the same curve carried on.
// plumbing: lays the sheet's curve out by the kelvin
fn curve(sheet: &Reference, id: &str) -> Option<Vec<f64>> {
    let phases = sheet.row("substances", id)?.get("phases")?.as_object()?;
    let triple = phases.get("triple_point_k")?.get("v")?.as_f64()?;
    let over_ice = |t: f64| sse_reference::sublimation_pa(phases, t).map(m::ln);
    // The boiling line read at even steps in pressure, to be asked backwards.
    let drawn = phases.get("boundaries").is_some();
    let line: Vec<(f64, f64)> = if drawn {
        let from = m::ln(phases.get("triple_point_pa")?.get("v")?.as_f64()?);
        (0..240)
            .map(|k| from + 0.05 * f64::from(k))
            .map_while(|p| Some((sheet.boiling_k(id, m::exp(p))?.0, p)))
            .take_while(|(t, _)| t.is_finite())
            .collect()
    } else {
        vec![]
    };
    let at = |t: f64| -> Option<f64> {
        if t <= triple || !drawn {
            return over_ice(t);
        }
        let i = line.partition_point(|x| x.0 < t);
        if i >= line.len() {
            // Hotter than its liquid can be: never full.
            return Some(f64::INFINITY);
        }
        let ((ta, pa), (tb, pb)) = (line[i.max(1) - 1], line[i.max(1)]);
        Some(pa + (pb - pa) * ((t - ta) / (tb - ta)).clamp(0.0, 1.0))
    };
    (COLD_K..=WARM_K).map(|k| at(k as f64)).collect()
}

// plumbing: reads between two kept values
fn read(curve: &[f64], t_k: f64) -> f64 {
    let x = t_k - COLD_K as f64;
    if x <= 0.0 {
        return m::exp(curve[0]);
    }
    let i = x as usize;
    if i + 1 >= curve.len() {
        return f64::INFINITY;
    }
    let u = x - i as f64;
    m::exp(curve[i] + (curve[i + 1] - curve[i]) * u)
}

impl Gases {
    fn read_sheet() -> Result<Gases, String> {
        let sheet = sse_physics::sheet_with("substances");
        let molar = |id: &str| {
            sheet
                .molar_mass_kg_mol(id)
                .ok_or_else(|| format!("no molar mass for {id} on the sheet"))
        };
        let mut molar_kg = [0.0; N];
        for (x, id) in molar_kg.iter_mut().zip(GASES).take(OTHER) {
            *x = molar(id)?;
        }
        // What is not named is weighed as the air it is most often part of.
        molar_kg[OTHER] = molar("n2")?;
        let water = sse_physics::row("substances", "h2o").ok_or("no sheet row for water")?;
        let number = |path: &[&str]| {
            sse_physics::row_number(&water, path)
                .ok_or_else(|| format!("no {} for water on the sheet", path.join(".")))
        };
        let water_kg_mol = molar("h2o")?;
        let heats = sse_climate::air_heat::gas_heat_of(&sheet)?;
        let heat = |id: &str| heats.get(id).cloned().unwrap_or(GasCp::rigid(2));
        let water_full = curve(&sheet, "h2o").ok_or("no vapour curve for water on the sheet")?;
        // Where its liquid and what lies past its critical point meet.
        let past = |b: &&serde_json::Value| {
            b["between"][0] == "h2o.liquid" && b["between"][1] == "h2o.supercritical"
        };
        let critical_k = water["phases"]["boundaries"]
            .as_array()
            .and_then(|b| b.iter().find(past)?["fit"]["t_k"].as_f64())
            .ok_or("no critical point for water on the sheet")?;
        let mut in_water: [Option<Dissolves>; N] = std::array::from_fn(|_| None);
        for (x, id) in in_water.iter_mut().zip(GASES).take(OTHER) {
            *x = dissolves(id, &water_full, critical_k)?;
        }
        Ok(Gases {
            dissolves: in_water,
            heat: GASES.map(heat),
            water_heat: heat("h2o"),
            hydrogen_in_water: molar_kg[H2] / water_kg_mol,
            water_kg_mol,
            water_latent: number(&["phases", "latent_vaporisation"])?,
            latent: GASES.map(|id| {
                let row = sse_physics::row("substances", id)?;
                sse_physics::row_number(&row, &["phases", "latent_vaporisation"])
            }),
            water_melts_k: number(&["phases", "triple_point_k"])?,
            molar_kg,
            full: std::array::from_fn(|k| curve(&sheet, GASES[k])),
            water_full,
        })
    }

    /// The pressure above which a gas freezes or rains out at `t_k`, Pa.
    pub fn full_pa(&self, gas: usize, t_k: f64) -> f64 {
        self.full[gas]
            .as_ref()
            .map_or(f64::INFINITY, |c| read(c, t_k))
    }
    /// Whether the sheet lets a gas freeze out at all.
    pub fn freezes(&self, gas: usize) -> bool {
        self.full[gas].is_some()
    }
    /// The heat that turns a kilogram of a gas's liquid to gas, J.
    pub fn latent(&self, gas: usize) -> Option<f64> {
        self.latent[gas]
    }
    /// Henry's constant of a gas in water at `t_k`, Pa, and the most of the
    /// water's molecules it can be.
    pub fn in_water(&self, gas: usize, t_k: f64) -> Option<(f64, f64)> {
        let d = self.dissolves[gas].as_ref()?;
        let last = (WARM_K - 1) as f64;
        Some((read(&d.henry, t_k.min(last)), d.most_share))
    }
    /// The pressure water vapour is full at, Pa.
    pub fn water_full_pa(&self, t_k: f64) -> f64 {
        read(&self.water_full, t_k)
    }
    /// How warm it is where water vapour is full at `pa`, K.
    // plumbing: the kept curve read backwards
    pub fn water_full_k(&self, pa: f64) -> f64 {
        let (p, c) = (m::ln(pa), &self.water_full);
        let i = c.partition_point(|x| *x < p).max(1);
        if i >= c.len() || !c[i].is_finite() {
            // More than any sea boils under: it is past its critical point.
            return f64::INFINITY;
        }
        let (a, b) = (c[i - 1], c[i]);
        COLD_K as f64 + (i - 1) as f64 + ((p - a) / (b - a)).clamp(0.0, 1.0)
    }

    /// The heat to warm a mole of an air by a kelvin at `t_k`, J/mol/K, with
    /// `vapour_kg` of water in it.
    pub fn molar_heat(&self, air: &Mix, vapour_kg: f64, t_k: f64) -> f64 {
        let wet = vapour_kg / self.water_kg_mol;
        let (mut heat, mut moles) = (wet * self.water_heat.at(t_k), wet);
        for k in (0..N).filter(|k| air[*k] > 0.0) {
            let x = air[k] / self.molar_kg[k];
            heat += x * self.heat[k].at(t_k);
            moles += x;
        }
        if moles > 0.0 {
            heat / moles
        } else {
            GasCp::rigid(2).at(t_k)
        }
    }

    /// Moles in all of an air, kg by gas.
    pub fn moles(&self, air: &Mix) -> f64 {
        air.iter().zip(&self.molar_kg).map(|(kg, mu)| kg / mu).sum()
    }
}

/// The gases as the sheet in force has them.
pub fn gases() -> Result<Arc<Gases>, String> {
    let kept: Arc<Result<Arc<Gases>, String>> =
        sse_physics::memo("sse-air.gases", || Gases::read_sheet().map(Arc::new));
    (*kept).clone()
}

/// A world's air as each gas's share of its molecules, a sky of steam as
/// `h2o`, the gases it lacks left out.
pub fn shares(held: &crate::Held) -> Result<BTreeMap<String, f64>, String> {
    let g = gases()?;
    let steam = held.steam / g.water_kg_mol;
    let all = g.moles(&held.air) + steam;
    Ok(GASES
        .iter()
        .enumerate()
        .map(|(k, id)| (*id, held.air[k] / g.molar_kg[k]))
        .chain([("h2o", steam)])
        .filter(|(_, mol)| *mol > 0.0)
        .map(|(id, mol)| (id.to_string(), mol / all))
        .collect())
}

/// `kg` of an air by gas, from its shares by molecules. The little vapour
/// over a sea is the sea's, so `h2o` is left out; an air nothing is said of,
/// and what is not on the list, is `other`.
pub fn by_mass(shares: &BTreeMap<String, f64>, kg: f64) -> Result<BTreeMap<String, f64>, String> {
    let g = gases()?;
    let mut out: BTreeMap<String, f64> = BTreeMap::new();
    for (id, x) in shares.iter().filter(|(id, x)| *id != "h2o" && **x > 0.0) {
        let k = crate::place_of(id);
        *out.entry(GASES[k].to_string()).or_default() += x * g.molar_kg[k];
    }
    let all: f64 = out.values().sum();
    if all <= 0.0 {
        return Ok(BTreeMap::from([("other".to_string(), kg)]));
    }
    out.values_mut().for_each(|x| *x *= kg / all);
    Ok(out)
}
