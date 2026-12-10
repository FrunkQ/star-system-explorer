//! Reactant mixes (YD17a; parts yard design section 19): the sheet's one
//! table of what burns, splits, fuses, decays, annihilates or is only thrown.
//! A mix names its reactants and products, each a row already on the sheet
//! (a substance, isotope, element or mixture; `anti:<id>` for that row's
//! antimatter twin; `neutron` for the free neutron), so it never repeats a
//! density or a heat of formation. Its ideal energy is worked out by the
//! `sse.mix` blocks (sse-nav `mix`); only a mix the sheet's physics cannot
//! give states its own `energy` (a solid grain, metallic hydrogen, fiction).
//!
//! This module reads rows into [`Mix`] and checks them at load: every name
//! resolves, and a mix whose energy is worked out balances (elements for
//! chemistry, nucleons and charge for fusion and decay).

use crate::{num, Reference};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value as J};
use std::collections::BTreeMap;

/// What a mix does.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Kind {
    /// Heats of formation: products less reactants.
    Chemical,
    /// Each fissile reactant's own energy per fission (its isotope row).
    Fission,
    /// Isotope masses: reactants less products.
    Fusion,
    /// Isotope masses, released over the half-life.
    Decay,
    /// All of the mass.
    Annihilation,
    /// Nothing reacts: thrown with energy from elsewhere.
    ReactionMass,
    /// A stored state let go (metallic hydrogen): states its energy.
    Metastable,
    /// Fiction: states its energy.
    Fictional,
}

/// One reactant or product.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Term {
    /// A sheet row id, `anti:<id>`, or `neutron`.
    pub of: String,
    /// How many in one reaction (moles, or nuclei).
    pub n: f64,
    /// The state whose heat of formation is read, where the row has several.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub state: Option<String>,
    /// The row it is stored as (deuterium nuclei kept as liquid D2).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kept_as: Option<String>,
    /// A fictional mix's reactant with no row on the sheet.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub fictional: bool,
}

/// A product: a term, or words where the products are many (fission fragments).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Product {
    Term(Term),
    Words { words: String },
}

/// How a mix is stored aboard.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Stored {
    /// Each reactant in its own store, with its own line to the burner.
    Apart,
    /// Premixed (a cast grain, D-T ice, pulse units): one store, one line.
    Together,
}

/// Where it can be had (SSE3's three words, which refuelling reads).
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Available {
    Common,
    Manufactured,
    Exotic,
}

/// The shares engines usually burn it at, by mass, where that is not the
/// ideal ratio (hydrogen and oxygen at 6 to 1); the excess is thrown unburned.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Usual {
    pub by_mass: BTreeMap<String, f64>,
    pub src: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

/// A reactant mix row.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Mix {
    pub id: String,
    #[serde(default)]
    pub names: BTreeMap<String, String>,
    pub kind: Kind,
    pub reactants: Vec<Term>,
    #[serde(default)]
    pub products: Vec<Product>,
    pub stored: Stored,
    pub available: Available,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub usual: Option<Usual>,
    /// Stated energy (`{v, unit: "J kg-1", src}`), only where it cannot be worked out.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub energy: Option<J>,
    #[serde(default)]
    pub src: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

impl Kind {
    /// Whether its names are nuclides first (see [`Reference::term_molar_mass`]).
    pub fn nuclear(self) -> bool {
        matches!(self, Kind::Fusion | Kind::Fission | Kind::Decay)
    }
}

impl Mix {
    /// The stated energy, J/kg, where the mix states one.
    pub fn stated_j_per_kg(&self) -> Option<f64> {
        num(self.energy.as_ref())
    }
    /// The terms that are products (not words).
    pub fn product_terms(&self) -> impl Iterator<Item = &Term> {
        self.products.iter().filter_map(|p| match p {
            Product::Term(t) => Some(t),
            Product::Words { .. } => None,
        })
    }
}

/// The row an `anti:` name twins, and whether it was one.
pub fn twin(of: &str) -> (&str, bool) {
    match of.strip_prefix("anti:") {
        Some(rest) => (rest, true),
        None => (of, false),
    }
}

impl Reference {
    /// A reactant mix by id.
    pub fn mix(&self, id: &str) -> Option<Mix> {
        serde_json::from_value(J::Object(self.row("mixes", id)?.clone())).ok()
    }

    /// Every mix id, in order.
    pub fn mix_ids(&self) -> Vec<String> {
        self.tables
            .get("mixes")
            .map(|t| t.keys().cloned().collect())
            .unwrap_or_default()
    }

    /// A term's mass per mole, kg/mol: a substance's or mixture's formula,
    /// an isotope's own mass, the free neutron's, an element's weight; an
    /// antimatter twin weighs what its row does. In a nuclear mix (fusion,
    /// fission, decay) a name is a nuclide first, so `h2` is deuterium; in
    /// any other it is a substance first, so `h2` is the hydrogen molecule.
    pub fn term_molar_mass(&self, of: &str, nuclear: bool) -> Option<f64> {
        let (of, _) = twin(of);
        if of == "neutron" {
            let n_a = self.constant("N_A")?;
            return Some(self.constant("m_n")? * n_a);
        }
        let iso = || {
            self.row("isotopes", of)
                .and_then(|i| num(i.get("mass")))
                .map(|u| u / 1000.0)
        };
        if nuclear {
            if let Some(m) = iso() {
                return Some(m);
            }
        }
        if let Some(m) = self.molar_mass_kg_mol(of) {
            return Some(m);
        }
        if let Some(m) = iso() {
            return Some(m);
        }
        self.row("elements", of)
            .and_then(|e| num(e.get("atomic_weight")))
            .map(|w| w / 1000.0)
    }

    /// A term's heat of formation, J/mol, at `state` or else the first of
    /// liquid, gas and solid the row holds.
    pub fn term_dhf(&self, of: &str, state: Option<&str>) -> Option<f64> {
        let row = self
            .row("substances", of)
            .or_else(|| self.row("mixtures", of))?;
        let states = row.get("chemical")?.get("states")?.as_object()?;
        let pick = |s: &str| num(states.get(s)?.get("dhf"));
        match state {
            Some(s) => pick(s),
            None => ["liquid", "gas", "solid"].iter().find_map(|s| pick(s)),
        }
    }

    fn resolves(&self, of: &str) -> bool {
        let (of, _) = twin(of);
        of == "neutron"
            || ["substances", "isotopes", "elements", "mixtures"]
                .iter()
                .any(|t| self.row(t, of).is_some())
    }
}

/// Load checks for every mix (design section 4.6 for the sheet's tables).
pub(crate) fn problems(r: &Reference) -> Vec<String> {
    let mut p = vec![];
    let empty = BTreeMap::new();
    for (id, row) in r.tables.get("mixes").unwrap_or(&empty) {
        let mix: Mix = match serde_json::from_value(J::Object(row.clone())) {
            Ok(m) => m,
            Err(e) => {
                p.push(format!("mix {id}: {e}"));
                continue;
            }
        };
        p.extend(one(r, id, &mix, row));
    }
    p
}

fn one(r: &Reference, id: &str, mix: &Mix, row: &Map<String, J>) -> Vec<String> {
    let mut p = vec![];
    if mix.reactants.is_empty() {
        p.push(format!("mix {id} has no reactants"));
    }
    if mix.src.is_empty() || !r.sources.contains_key(&mix.src) {
        p.push(format!("mix {id}: src must name a source"));
    }
    let terms = mix.reactants.iter().chain(mix.product_terms());
    for t in terms {
        if !(t.n > 0.0 && t.n.is_finite()) {
            p.push(format!(
                "mix {id}: {} has n {}, not a positive number",
                t.of, t.n
            ));
        }
        if t.fictional {
            if mix.kind != Kind::Fictional {
                p.push(format!(
                    "mix {id}: {} is marked fictional, but the mix is {:?}",
                    t.of, mix.kind
                ));
            }
        } else if !r.resolves(&t.of) {
            p.push(format!(
                "mix {id}: names {}, which is not a substance, isotope, element or mixture",
                t.of
            ));
        }
        if let Some(k) = &t.kept_as {
            if r.row("substances", k).is_none() && r.row("mixtures", k).is_none() {
                p.push(format!(
                    "mix {id}: {} is kept as {k}, which is not a substance or mixture",
                    t.of
                ));
            }
        }
    }
    if let Some(u) = &mix.usual {
        for k in u.by_mass.keys() {
            if !mix.reactants.iter().any(|t| &t.of == k) {
                p.push(format!("mix {id}: usual share names {k}, not a reactant"));
            }
        }
        if !r.sources.contains_key(&u.src) {
            p.push(format!(
                "mix {id}: usual cites source {}, which is not in reference.sources",
                u.src
            ));
        }
    }
    let worked = !row.contains_key("energy");
    if !worked && mix.stated_j_per_kg().is_none() {
        p.push(format!("mix {id}: energy must be a value {{v, unit, src}}"));
    }
    // It must balance wherever its products are rows, and a worked-out mix
    // must hold every figure the blocks read.
    match mix.kind {
        Kind::Metastable | Kind::Fictional if worked => {
            p.push(format!("mix {id}: a {:?} mix states its energy", mix.kind));
        }
        Kind::Chemical => p.extend(chemical(r, id, mix, worked)),
        Kind::Fusion | Kind::Decay => p.extend(nuclear(r, id, mix, worked)),
        Kind::Fission if worked => {
            for t in &mix.reactants {
                let total = r
                    .row("isotopes", &t.of)
                    .and_then(|i| i.get("fission_thermal"))
                    .and_then(|f| num(f.get("total")));
                if total.is_none() {
                    p.push(format!(
                        "mix {id}: fission reads each reactant's fission_thermal.total, and {} has none",
                        t.of
                    ));
                }
            }
        }
        Kind::Annihilation if worked => {
            for t in &mix.reactants {
                if r.term_molar_mass(&t.of, false).is_none() {
                    p.push(format!("mix {id}: {} has no mass on the sheet", t.of));
                }
            }
        }
        Kind::ReactionMass => {
            let r_of: Vec<_> = mix.reactants.iter().map(|t| (&t.of, t.n)).collect();
            let p_of: Vec<_> = mix.product_terms().map(|t| (&t.of, t.n)).collect();
            if r_of != p_of {
                p.push(format!(
                    "mix {id}: reaction mass leaves as it came: its products must be its reactants"
                ));
            }
        }
        _ => {}
    }
    p
}

fn signed(mix: &Mix) -> Option<Vec<(&Term, f64)>> {
    if mix
        .products
        .iter()
        .any(|x| matches!(x, Product::Words { .. }))
    {
        return None;
    }
    Some(
        mix.reactants
            .iter()
            .map(|t| (t, -t.n))
            .chain(mix.product_terms().map(|t| (t, t.n)))
            .collect(),
    )
}

fn chemical(r: &Reference, id: &str, mix: &Mix, worked: bool) -> Vec<String> {
    let mut p = vec![];
    let Some(terms) = signed(mix) else {
        return if worked {
            vec![format!(
                "mix {id}: a worked chemical mix names its products as rows, not words"
            )]
        } else {
            vec![]
        };
    };
    if terms.iter().any(|(t, _)| !r.resolves(&t.of)) {
        return p;
    }
    let mut atoms: BTreeMap<String, f64> = BTreeMap::new();
    let mut charge = 0.0;
    for (t, nu) in &terms {
        charge += nu
            * r.row("substances", &t.of)
                .and_then(|x| num(x.get("charge")))
                .unwrap_or(0.0);
        let Some(f) = r.formula(&t.of) else {
            p.push(format!("mix {id}: {} has no formula to balance", t.of));
            continue;
        };
        for (e, n) in f {
            *atoms.entry(e).or_default() += nu * n;
        }
        let has_heat = !worked
            || r.term_dhf(&t.of, t.state.as_deref()).is_some()
            || r.row("mixtures", &t.of)
                .is_some_and(|m| m.contains_key("heating_value_net"));
        if !has_heat {
            p.push(format!(
                "mix {id}: {} has no heat of formation{} (nor a net heating value)",
                t.of,
                t.state
                    .as_deref()
                    .map(|s| format!(" as {s}"))
                    .unwrap_or_default()
            ));
        }
    }
    let off: Vec<String> = atoms
        .iter()
        .filter(|(_, n)| n.abs() > 1e-9)
        .map(|(e, n)| format!("{e} {n:+}"))
        .collect();
    if !off.is_empty() {
        p.push(format!(
            "mix {id} does not conserve elements: {}",
            off.join(", ")
        ));
    }
    if charge.abs() > 1e-9 {
        p.push(format!("mix {id} does not conserve charge: {charge:+}"));
    }
    p
}

fn nuclear(r: &Reference, id: &str, mix: &Mix, worked: bool) -> Vec<String> {
    let mut p = vec![];
    let Some(terms) = signed(mix) else {
        // A stated mix may name its products in words (leptons are not
        // sheet rows); a worked one must name them as rows to weigh them.
        return if worked {
            vec![format!(
                "mix {id}: a worked nuclear mix names its products as rows"
            )]
        } else {
            vec![]
        };
    };
    let (mut a, mut z) = (0.0, 0.0);
    for (t, nu) in &terms {
        if !r.resolves(&t.of) {
            continue;
        }
        let Some((ai, zi)) = r.nuclide(&t.of) else {
            p.push(format!(
                "mix {id}: names nuclide {}, which is not in the isotopes table",
                t.of
            ));
            continue;
        };
        if worked && r.term_molar_mass(&t.of, true).is_none() {
            p.push(format!("mix {id}: nuclide {} has no mass", t.of));
        }
        a += nu * ai;
        z += nu * zi;
    }
    if p.is_empty() {
        if a.abs() > 1e-9 {
            p.push(format!("mix {id} does not conserve nucleons: {a:+}"));
        }
        if z.abs() > 1e-9 {
            p.push(format!("mix {id} does not conserve charge: {z:+}"));
        }
    }
    p
}
