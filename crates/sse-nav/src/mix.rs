//! Reactant mixes (YD17a; parts yard design section 19): the door every
//! burner reads. A mix is a row of the data sheet's `mixes` table (sse-reference
//! `mixes`); here its ideal energy per kilogram is worked out by the `sse.mix`
//! blocks in `packs/base-physics/formulas/mix.json`, and an engine's
//! efficiency against that ideal is stated, worked from its exhaust speed, or
//! said to be unknown. Nothing is taken as 1.
//!
//! - **Chemistry**: Hess's law over the sheet's heats of formation
//!   (`sse.mix.reaction_heat`). A refinery cut with no heat of formation but a
//!   net heating value and a surrogate formula (RP-1) has its heat of
//!   formation worked back from burning to carbon dioxide and water vapour.
//! - **Fusion, decay, annihilation**: the mass that goes missing
//!   (`sse.mix.mass_energy`), from the sheet's atomic masses.
//! - **Fission**: each fissile reactant's own cited energy per fission.
//! - **Stated**: a mix whose energy the sheet cannot give (a solid grain,
//!   metallic hydrogen, fiction) says it, and is shown as stated.
//!
//! Then `sse.mix.specific_energy` per kilogram spent (at the mix's usual
//! ratio, the unburned excess weighed), `sse.mix.ideal_exhaust` and
//! `sse.mix.efficiency`.

use crate::power::{EnergyFrom, EngineDef};
use crate::sums::run;
use serde::{Deserialize, Serialize};
use sse_reference::mixes::{twin, Kind, Mix, Stored};
use sse_reference::Reference;
use std::sync::Arc;

/// Energy per reaction from heats of formation.
pub const REACTION_HEAT: &str = "sse.mix.reaction_heat";
/// Energy from the mass that goes missing.
pub const MASS_ENERGY: &str = "sse.mix.mass_energy";
/// Energy per kilogram spent.
pub const SPECIFIC_ENERGY: &str = "sse.mix.specific_energy";
/// Fastest exhaust the energy can pay for.
pub const IDEAL_EXHAUST: &str = "sse.mix.ideal_exhaust";
/// Share of the ideal an exhaust carries.
pub const EFFICIENCY: &str = "sse.mix.efficiency";

/// The sheet in force (the stacked packs' mixes).
pub fn sheet() -> Arc<Reference> {
    sse_physics::in_force().sheet().clone()
}

/// The most a mix can give.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Ideal {
    pub mix: String,
    pub kind: Kind,
    /// Most energy per kilogram spent, J/kg (at the usual ratio where one is given).
    pub j_per_kg: f64,
    /// Fastest exhaust that energy could pay for, m/s.
    pub exhaust_m_s: f64,
    /// The mix states its energy (not worked out from the sheet).
    pub stated: bool,
    /// How it was worked out, in words.
    pub how: String,
}

/// The mix `id` on the sheet in force.
pub fn ideal(id: &str) -> Result<Ideal, String> {
    ideal_in(&sheet(), id)
}

/// The mix `id` on the sheet `r`.
pub fn ideal_in(r: &Reference, id: &str) -> Result<Ideal, String> {
    let mix = r
        .mix(id)
        .ok_or_else(|| format!("{id} is not a reactant mix on the data sheet"))?;
    let nuclear = mix.kind.nuclear();
    let molar = |of: &str| {
        r.term_molar_mass(of, nuclear)
            .ok_or_else(|| format!("{id}: {of} has no mass on the sheet"))
    };
    let (j_per_kg, stated, how) = if let Some(e) = mix.stated_j_per_kg() {
        (
            e,
            true,
            "stated by the mix (the sheet cannot work it out)".to_string(),
        )
    } else {
        let mut stoich = 0.0;
        for t in &mix.reactants {
            stoich += t.n * molar(&t.of)?;
        }
        let (q, how) = match mix.kind {
            Kind::Chemical => {
                let mut h_r = 0.0;
                for t in &mix.reactants {
                    h_r += t.n * dhf(r, id, &t.of, t.state.as_deref())?;
                }
                let mut h_p = 0.0;
                for t in mix.product_terms() {
                    h_p += t.n * dhf(r, id, &t.of, t.state.as_deref())?;
                }
                let [q] = run(REACTION_HEAT, &[h_r, h_p]);
                (q, "heats of formation, products less reactants")
            }
            Kind::Fusion | Kind::Decay | Kind::Annihilation => {
                let mut dm = stoich;
                if mix.kind != Kind::Annihilation {
                    for t in mix.product_terms() {
                        dm -= t.n * molar(&t.of)?;
                    }
                }
                let how = if mix.kind == Kind::Annihilation {
                    "all of the mass"
                } else {
                    "the mass that goes missing, from the atomic masses"
                };
                let [q] = run(MASS_ENERGY, &[dm]);
                (q, how)
            }
            Kind::Fission => {
                let mev = r.constant("e").ok_or("no elementary charge on the sheet")? * 1e6;
                let n_a = r
                    .constant("N_A")
                    .ok_or("no Avogadro constant on the sheet")?;
                let mut q = 0.0;
                for t in &mix.reactants {
                    let total = r
                        .row("isotopes", &t.of)
                        .and_then(|i| i.get("fission_thermal"))
                        .and_then(|f| f.get("total"))
                        .and_then(|v| v.get("v"))
                        .and_then(|v| v.as_f64())
                        .ok_or_else(|| format!("{id}: {} has no energy per fission", t.of))?;
                    q += t.n * total * mev * n_a;
                }
                (q, "each fissile nucleus's cited energy per fission")
            }
            Kind::ReactionMass => (0.0, "nothing reacts: its energy comes from elsewhere"),
            Kind::Metastable | Kind::Fictional => {
                return Err(format!("{id}: a {:?} mix states its energy", mix.kind))
            }
        };
        let spent = mass_spent(&mix, nuclear, r).unwrap_or(stoich);
        let [e] = run(SPECIFIC_ENERGY, &[q, spent]);
        (e, false, how.to_string())
    };
    let [exhaust_m_s] = run(IDEAL_EXHAUST, &[j_per_kg]);
    Ok(Ideal {
        mix: id.to_string(),
        kind: mix.kind,
        j_per_kg,
        exhaust_m_s,
        stated,
        how,
    })
}

/// Mass spent per mole of reactions at the mix's usual ratio: the limiting
/// reactant burns fully, the excess of the others is weighed, unburned.
fn mass_spent(mix: &Mix, nuclear: bool, r: &Reference) -> Option<f64> {
    let usual = mix.usual.as_ref()?;
    let mut k = f64::INFINITY;
    let mut named = 0.0;
    let mut rest = 0.0;
    for t in &mix.reactants {
        let m = t.n * r.term_molar_mass(&t.of, nuclear)?;
        match usual.by_mass.get(&t.of) {
            Some(s) if *s > 0.0 => {
                k = k.min(s / m);
                named += s;
            }
            _ => rest += m,
        }
    }
    (k.is_finite() && k > 0.0).then(|| named / k + rest)
}

/// A term's heat of formation, J/mol: the sheet's; or, for a cut with a net
/// heating value and a formula, worked back from burning it fully (Hess's
/// law): carbon to carbon dioxide, hydrogen to water vapour, nitrogen to N2.
fn dhf(r: &Reference, id: &str, of: &str, state: Option<&str>) -> Result<f64, String> {
    if let Some(h) = r.term_dhf(of, state) {
        return Ok(h);
    }
    let missing = || format!("{id}: {of} has no heat of formation on the sheet");
    let row = r.row("mixtures", of).ok_or_else(missing)?;
    let hv = row
        .get("heating_value_net")
        .and_then(|v| v.get("v"))
        .and_then(|v| v.as_f64())
        .ok_or_else(missing)?;
    let f = r.formula(of).ok_or_else(missing)?;
    let m = r.molar_mass_kg_mol(of).ok_or_else(missing)?;
    let co2 = r.term_dhf("co2", Some("gas")).ok_or_else(missing)?;
    let h2o = r.term_dhf("h2o", Some("gas")).ok_or_else(missing)?;
    let mut products = 0.0;
    for (e, n) in f {
        products += match e.as_str() {
            "c" => n * co2,
            "h" => n / 2.0 * h2o,
            "n" | "o" => 0.0,
            other => {
                return Err(format!(
                    "{id}: {of} holds {other}, which a heating value cannot account for"
                ))
            }
        };
    }
    // Burning releases hv per kilogram: products = formation + (-hv m).
    Ok(products + hv * m)
}

/// How an engine's efficiency is known.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(tag = "how", rename_all = "snake_case")]
pub enum EfficiencyHow {
    /// The engine says it.
    Stated,
    /// From its stated exhaust speed against its mix's ideal energy.
    FromMix { mix: String, ideal_j_per_kg: f64 },
    /// Jet power over the electric draw it states.
    FromDraw,
    /// Not known: nothing to work it from.
    Unknown { why: String },
}

/// An engine's efficiency against the ideal.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Efficiency {
    /// Jet power over energy in; none when unknown. Above 1 the stated
    /// figures are faster than the energy can make them (fictional).
    pub value: Option<f64>,
    #[serde(flatten)]
    pub how: EfficiencyHow,
}

impl Efficiency {
    /// For the power books: the value held inside (0, 1].
    pub fn books(&self) -> Option<f64> {
        self.value.map(|v| v.clamp(1e-6, 1.0))
    }
}

/// An engine's efficiency: stated; else worked from its exhaust speed and
/// its mix (an engine whose energy comes from its fuel), or from its draw
/// (an electric engine); else unknown.
pub fn efficiency(e: &EngineDef) -> Efficiency {
    if let Some(v) = e.efficiency {
        return Efficiency {
            value: Some(v),
            how: EfficiencyHow::Stated,
        };
    }
    match e.energy_from {
        EnergyFrom::Electric => match e.electric_w {
            Some(w) if w > 0.0 => Efficiency {
                value: Some(e.jet_w() / w),
                how: EfficiencyHow::FromDraw,
            },
            _ => unknown("it states neither an efficiency nor its electric draw"),
        },
        EnergyFrom::Fuel => {
            let Some(id) = &e.mix else {
                return unknown("it names no mix to work its efficiency from");
            };
            if !e.carries.is_empty() {
                return unknown(&format!(
                    "it heats reaction mass it carries besides its mix {id}, so its exhaust speed alone cannot say how much of the mix's energy reaches the jet"
                ));
            }
            match ideal(id) {
                Ok(i) if i.j_per_kg > 0.0 => Efficiency {
                    value: Some({
                        let [n] = run(EFFICIENCY, &[e.exhaust_km_s * 1000.0, i.j_per_kg]);
                        n
                    }),
                    how: EfficiencyHow::FromMix {
                        mix: id.clone(),
                        ideal_j_per_kg: i.j_per_kg,
                    },
                },
                Ok(_) => unknown(&format!(
                    "its mix {id} is reaction mass only, so its energy comes from elsewhere"
                )),
                Err(w) => unknown(&w),
            }
        }
        EnergyFrom::Beam | EnergyFrom::Sunlight => {
            unknown("its energy comes from outside the ship, and it states no efficiency")
        }
    }
}

fn unknown(why: &str) -> Efficiency {
    Efficiency {
        value: None,
        how: EfficiencyHow::Unknown {
            why: why.to_string(),
        },
    }
}

/// The stores a mix and what an engine carries need, each with its own line,
/// named by the row it holds: a mix stored apart needs one per reactant (by
/// the row each is kept as); a premixed one needs one (its one reactant's
/// row, or the mix's id when several are mixed).
pub fn lines(r: &Reference, mix: &str, carries: &[String]) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    for id in std::iter::once(mix).chain(carries.iter().map(String::as_str)) {
        let Some(m) = r.mix(id) else {
            continue;
        };
        let names: Vec<String> = match m.stored {
            Stored::Apart => m
                .reactants
                .iter()
                .map(|t| t.kept_as.clone().unwrap_or_else(|| t.of.clone()))
                .collect(),
            Stored::Together => match m.reactants.as_slice() {
                [t] => vec![t
                    .kept_as
                    .clone()
                    .unwrap_or_else(|| twin(&t.of).0.to_string())],
                _ => vec![id.to_string()],
            },
        };
        for n in names {
            if !out.contains(&n) {
                out.push(n);
            }
        }
    }
    out
}

/// One store of a mix: what it is, its share of the mix by mass, its
/// density as stored and the density's source.
#[derive(Clone, PartialEq, Debug)]
pub struct Store {
    pub name: String,
    pub share: f64,
    pub kg_m3: f64,
    /// What it is kept at for that density, K, where the sheet says.
    pub at_k: Option<f64>,
    pub src: String,
}

/// How a mix is stored, by mass at its usual ratio (or the ideal), each part
/// at its stored density: a substance as a liquid, a mixture at its own
/// density. None when any part has no density on the sheet (antimatter in a
/// trap, a gas kept supercritical): its tanks are not sized.
pub fn stores(r: &Reference, id: &str) -> Option<Vec<Store>> {
    let mix = r.mix(id)?;
    let nuclear = mix.kind.nuclear();
    let mut parts = vec![];
    let mut total = 0.0;
    for t in &mix.reactants {
        let (base, anti) = twin(&t.of);
        if anti {
            return None;
        }
        let share = match mix.usual.as_ref().and_then(|u| u.by_mass.get(&t.of)) {
            Some(s) => *s,
            None => t.n * r.term_molar_mass(&t.of, nuclear)?,
        };
        let kept = t.kept_as.as_deref().unwrap_or(base);
        let (name, d) = if let Some(sub) = r.row("substances", kept) {
            let plain = sub
                .get("names")
                .and_then(|n| n["plain"].as_str())
                .unwrap_or(kept);
            (
                format!("liquid {plain}"),
                sub.get("phases")?.get("density_liquid")?,
            )
        } else {
            let m = r.row("mixtures", kept)?;
            let plain = m
                .get("names")
                .and_then(|n| n["plain"].as_str())
                .unwrap_or(kept);
            (plain.to_string(), m.get("density")?)
        };
        let kg_m3 = d.get("v")?.as_f64().filter(|v| *v > 0.0)?;
        total += share;
        parts.push(Store {
            name,
            share,
            kg_m3,
            at_k: d.get("at_k").and_then(|k| k.as_f64()),
            src: d.get("src").and_then(|s| s.as_str()).unwrap_or("").into(),
        });
    }
    if parts.is_empty() || total <= 0.0 {
        return None;
    }
    for p in &mut parts {
        p.share /= total;
    }
    Some(parts)
}

#[cfg(test)]
#[path = "mix_tests.rs"]
pub(crate) mod tests;
