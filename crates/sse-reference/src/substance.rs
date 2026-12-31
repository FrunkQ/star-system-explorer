//! The one substance door (sea mixtures, step 1 of the phase unification):
//! where any substance melts and boils, and where a mixture of liquids
//! starts to freeze. Every reader that needs a phase temperature asks here,
//! so water, nitrogen and methane go through the same physics over their own
//! rows; nothing names a substance in code.
//!
//! - **Melting line.** From the row's phase boundaries between a solid form
//!   and its liquid (water's IAPWS lines), interpolated in pressure. A row
//!   with only a triple point has the simple table: the melting line stands
//!   upright through the triple point.
//! - **Boiling line.** From the row's liquid-vapour boundary, else
//!   Clausius-Clapeyron from the triple point with the heat of vaporisation.
//! - **A mixture's freezing point** (the liquidus on the solvent's side):
//!   the sheet's measured liquidus where it has one for the solvent and
//!   solute (`mixtures[].solution.liquidus`, depressions below the pure
//!   solvent's melting line), else the ideal-solution law, which is the
//!   physics block `sse.ocean.solution_freezing_point` (the caller passes
//!   the block in, so its settings in force apply). Never colder than the
//!   pair's eutectic when the sheet gives one.

use crate::{num, Reference, R_GAS};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value as J};
use sse_core::math as m;
use sse_core::order::Order as _;
use std::collections::BTreeMap;

/// One solute in one solvent: a `mixtures` row with a `solution` block.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Solution {
    /// The mixtures row's id (`water-ammonia`).
    pub id: String,
    /// The solvent's substance id (`h2o`).
    pub solvent: String,
    /// The solute's key in a sea's make-up (`nh3`, `nacl`).
    pub solute: String,
    /// Solute molar mass, kg/mol.
    pub solute_molar_kg: f64,
    /// Particles each solute unit splits into (van 't Hoff factor).
    pub ions: f64,
    /// Osmotic coefficient: the solution's departure from ideal.
    pub osmotic: f64,
    /// Measured liquidus, (solute mass fraction, depression below the pure
    /// solvent's melting point in K), both rising.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub liquidus: Vec<(f64, f64)>,
    /// Eutectic (solute mass fraction, depression K): the coldest the liquid gets.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub eutectic: Option<(f64, f64)>,
    /// Source ids, liquidus then eutectic.
    pub src: Vec<String>,
}

/// A solvent as the freezing law needs it.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Solvent {
    /// Melting point of the pure solvent, K.
    pub melt_k: f64,
    /// Heat of fusion, J/mol, when the sheet has one.
    pub fusion_j_mol: Option<f64>,
    /// Molar mass, kg/mol.
    pub molar_kg: f64,
}

/// Where a mixture starts to freeze, and why.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Freezing {
    pub t_k: f64,
    /// The pure solvent's melting point it is lowered from, K.
    pub pure_k: f64,
    pub why: String,
}

/// A (T, why) answer.
pub type Line = (f64, String);

fn pairs(v: Option<&J>) -> Vec<(f64, f64)> {
    v.and_then(J::as_array)
        .map(|a| {
            a.iter()
                .filter_map(|q| Some((q.get(0)?.as_f64()?, q.get(1)?.as_f64()?)))
                .collect()
        })
        .unwrap_or_default()
}

impl Solution {
    /// Read a mixtures row's `solution` block; `None` for any other row.
    pub fn from_row(id: &str, row: &Map<String, J>, r: &Reference) -> Result<Option<Self>, String> {
        let Some(s) = row.get("solution").and_then(J::as_object) else {
            return Ok(None);
        };
        let text = |k: &str| {
            s.get(k)
                .and_then(J::as_str)
                .map(str::to_string)
                .ok_or_else(|| format!("mixture {id}: solution needs {k}"))
        };
        let (solvent, solute) = (text("solvent")?, text("solute")?);
        if r.row("substances", &solvent).is_none() {
            return Err(format!(
                "mixture {id}: solvent {solvent} is not a substance"
            ));
        }
        let solute_molar_kg = num(s.get("solute_molar_kg"))
            .or_else(|| r.molar_mass_kg_mol(&solute))
            .ok_or_else(|| format!("mixture {id}: solute {solute} has no molar mass"))?;
        let liquidus = s
            .get("liquidus")
            .map(|l| pairs(l.get("rows")))
            .unwrap_or_default();
        if liquidus
            .windows(2)
            .any(|w| !(w[1].0 > w[0].0 && w[1].1 > w[0].1))
        {
            return Err(format!(
                "mixture {id}: a liquidus's share and depression both rise"
            ));
        }
        let eutectic = s.get("eutectic").and_then(|e| {
            Some((
                num(e.get("solute_mass_fraction"))?,
                num(e.get("depression_k"))?,
            ))
        });
        if let (Some(e), Some(last)) = (eutectic, liquidus.last()) {
            if !(e.0 >= last.0 && e.1 >= last.1) {
                return Err(format!(
                    "mixture {id}: the eutectic lies beyond the liquidus's last row"
                ));
            }
        }
        let src_of = |v: Option<&J>| v?.get("src")?.as_str().map(str::to_string);
        let src = [src_of(s.get("liquidus")), src_of(s.get("eutectic"))]
            .into_iter()
            .flatten()
            .collect();
        Ok(Some(Solution {
            id: id.into(),
            solvent,
            solute,
            solute_molar_kg,
            ions: num(s.get("ions")).unwrap_or(1.0),
            osmotic: num(s.get("osmotic")).unwrap_or(1.0),
            liquidus,
            eutectic,
            src,
        }))
    }
}

/// Where a solvent carrying `dissolved` (solute key, share of the liquid's
/// mass) starts to freeze. One law for every mixture: a single solute with a
/// measured liquidus reads it; otherwise the ideal law with each solute's
/// ions and osmotic coefficient. A solute with no solution row for this
/// solvent is listed in `why` and counted as ideal and unsplit, at the
/// solvent's own molar mass (it still dilutes).
///
/// `law` is the ideal-solution block, called as (solvent share, osmotic
/// coefficient, pure melting point K, heat of fusion J/mol) → K.
pub fn freezing(
    solvent_id: &str,
    solvent: Solvent,
    solutions: &[Solution],
    dissolved: &BTreeMap<String, f64>,
    law: &dyn Fn(f64, f64, f64, f64) -> Result<f64, String>,
) -> Freezing {
    let pure = solvent.melt_k;
    let parts: Vec<(Option<&Solution>, &str, f64)> = dissolved
        .iter()
        .filter(|(_, w)| **w > 0.0)
        .map(|(k, w)| {
            let s = solutions
                .iter()
                .find(|s| s.solvent == solvent_id && &s.solute == k);
            (s, k.as_str(), *w)
        })
        .collect();
    if parts.is_empty() {
        return Freezing {
            t_k: pure,
            pure_k: pure,
            why: format!("pure {solvent_id} melts at {pure:.2} K"),
        };
    }
    let total: f64 = parts.iter().map(|p| p.2).sum::<f64>().min(0.999);
    // One solute with a measured liquidus: read it.
    if let [(Some(s), _, w)] = parts.as_slice() {
        if s.liquidus.len() >= 2 {
            let w = *w;
            let (d, how) = read_liquidus(s, w);
            let t = pure - d;
            return Freezing {
                t_k: t,
                pure_k: pure,
                why: format!(
                    "{solvent_id} with {:.1} % {} by mass freezes at {t:.1} K, {how} ({})",
                    w * 100.0,
                    s.solute,
                    s.src.join(", ")
                ),
            };
        }
    }
    let Some(lf) = solvent.fusion_j_mol.filter(|l| *l > 0.0) else {
        return Freezing {
            t_k: pure,
            pure_k: pure,
            why: format!(
                "{solvent_id} has no heat of fusion on the sheet, so what is dissolved in it cannot lower its freezing point from {pure:.2} K"
            ),
        };
    };
    let n_solvent = (1.0 - total) / solvent.molar_kg;
    let mut n_particles = 0.0;
    let mut phi_weight = 0.0;
    let mut floor: f64 = 0.0;
    let mut said = vec![];
    for (s, k, w) in &parts {
        let (mm, ions, phi) = match s {
            Some(s) => (s.solute_molar_kg, s.ions, s.osmotic),
            None => {
                said.push(format!(
                    "{k} has no solution row with {solvent_id}, so it counts as ideal"
                ));
                (solvent.molar_kg, 1.0, 1.0)
            }
        };
        let n = ions * w / mm;
        n_particles += n;
        phi_weight += phi * n;
        if let Some((_, de)) = s.and_then(|s| s.eutectic) {
            // The shallowest eutectic among the solutes bounds the liquid.
            floor = if floor > 0.0 { floor.min(de) } else { de };
        }
    }
    let phi = if n_particles > 0.0 {
        phi_weight / n_particles
    } else {
        1.0
    };
    let x = n_solvent / (n_solvent + n_particles);
    let mut t = match law(x, phi, pure, lf) {
        Ok(t) => t,
        Err(e) => {
            return Freezing {
                t_k: pure,
                pure_k: pure,
                why: format!(
                "the freezing law refused ({e}), so {solvent_id} freezes at its own {pure:.2} K"
            ),
            }
        }
    };
    let mut floored = "";
    if floor > 0.0 && t < pure - floor {
        t = pure - floor;
        floored = ", held at the eutectic";
    }
    let mut why = format!(
        "{solvent_id} at solvent share x = {x:.4} (osmotic coefficient {phi:.2}) freezes at {t:.1} K by the ideal-solution law (sse.ocean.solution_freezing_point) from {pure:.2} K{floored}"
    );
    for s in said {
        why.push_str("; ");
        why.push_str(&s);
    }
    Freezing {
        t_k: t,
        pure_k: pure,
        why,
    }
}

/// The measured depression at share `w`: linear between rows, on to the
/// eutectic past the last row, and held at the eutectic beyond it (the
/// solute-rich side, where hydrates freeze out, is not on the sheet).
fn read_liquidus(s: &Solution, w: f64) -> Line {
    let mut rows = s.liquidus.clone();
    if let Some(e) = s.eutectic {
        if rows.last().is_some_and(|l| e.0 > l.0) {
            rows.push(e);
        }
    }
    let last = *rows.last().expect("two rows");
    if w <= rows[0].0 {
        return (rows[0].1, "the measured liquidus's first row".into());
    }
    if w >= last.0 {
        let what = if s.eutectic.is_some() {
            "held at the eutectic (the solute-rich side is not on the sheet)"
        } else {
            "held at the measured liquidus's last row"
        };
        return (last.1, what.into());
    }
    let i = rows.iter().position(|r| r.0 >= w).unwrap_or(1).max(1);
    let (a, b) = (rows[i - 1], rows[i]);
    let f = (w - a.0) / (b.0 - a.0);
    (a.1 + f * (b.1 - a.1), "on the measured liquidus".into())
}

/// A boundary's sampled curve as (p Pa, T K), rising in pressure.
fn boundary_points(curve: &J, ph: &Map<String, J>) -> Vec<(f64, f64)> {
    let mut pts: Vec<(f64, f64)> = crate::phases::sample_curve(curve, ph)
        .ok()
        .flatten()
        .unwrap_or_default()
        .into_iter()
        .map(|(lp, t)| (m::pow(10.0, lp), t))
        .collect();
    pts.order_by(|a, b| a.0.total_cmp(&b.0));
    pts
}

/// T on a sampled line at `p`: a melting line is near straight in p; a
/// vapour line is near straight as 1/T against ln p (Clausius-Clapeyron).
fn at_pressure(pts: &[(f64, f64)], p: f64, vapour: bool) -> Option<f64> {
    let i = pts.windows(2).position(|w| w[0].0 <= p && p <= w[1].0)?;
    let (a, b) = (pts[i], pts[i + 1]);
    if vapour {
        let (la, lb) = (m::ln(a.0), m::ln(b.0));
        let f = if lb > la {
            (m::ln(p) - la) / (lb - la)
        } else {
            0.0
        };
        return Some(1.0 / (1.0 / a.1 + f * (1.0 / b.1 - 1.0 / a.1)));
    }
    let f = if b.0 > a.0 {
        (p - a.0) / (b.0 - a.0)
    } else {
        0.0
    };
    Some(a.1 + f * (b.1 - a.1))
}

impl Reference {
    /// Every `mixtures` row with a solution block, in id order.
    pub fn solutions(&self) -> Result<Vec<Solution>, String> {
        let mut out = vec![];
        if let Some(rows) = self.tables.get("mixtures") {
            for (id, row) in rows {
                if let Some(s) = Solution::from_row(id, row, self)? {
                    out.push(s);
                }
            }
        }
        Ok(out)
    }

    /// Where a substance melts at `p_pa` ([`melting_on`]).
    pub fn melting_k(&self, substance: &str, p_pa: f64) -> Option<Line> {
        let ph = self
            .row("substances", substance)?
            .get("phases")?
            .as_object()?;
        melting_on(substance, ph, p_pa)
    }

    /// Where a substance boils at `p_pa` ([`boiling_on`]).
    pub fn boiling_k(&self, substance: &str, p_pa: f64) -> Option<Line> {
        let ph = self
            .row("substances", substance)?
            .get("phases")?
            .as_object()?;
        boiling_on(substance, ph, self.molar_mass_kg_mol(substance)?, p_pa)
    }

    /// The solvent's numbers for the freezing law, at `p_pa`.
    pub fn solvent(&self, substance: &str, p_pa: f64) -> Option<Solvent> {
        let ph = self
            .row("substances", substance)?
            .get("phases")?
            .as_object()?;
        solvent_on(substance, ph, self.molar_mass_kg_mol(substance)?, p_pa)
    }
}

/// The kind of a phase form (`h2o.ice_ih` → solid).
fn form_kind<'a>(ph: &'a Map<String, J>, id: &str) -> Option<&'a str> {
    ph.get("forms")?
        .as_array()?
        .iter()
        .find(|f| f.get("id").and_then(J::as_str) == Some(id))?
        .get("kind")?
        .as_str()
}

/// The first boundary between a form of kind `a` and one of kind `b` whose
/// curve reaches `p_pa`: the temperature there and the forms' ids.
fn boundary_at(ph: &Map<String, J>, a: &str, b: &str, p_pa: f64) -> Option<(f64, String, String)> {
    for bd in ph
        .get("boundaries")
        .and_then(J::as_array)
        .into_iter()
        .flatten()
    {
        let between: Vec<&str> = bd
            .get("between")
            .and_then(J::as_array)
            .map(|x| x.iter().filter_map(J::as_str).collect())
            .unwrap_or_default();
        if between.len() != 2 {
            continue;
        }
        let kinds: Vec<Option<&str>> = between.iter().map(|f| form_kind(ph, f)).collect();
        if !(kinds.contains(&Some(a)) && kinds.contains(&Some(b))) {
            continue;
        }
        let Some(curve) = bd.get("curve") else {
            continue;
        };
        if let Some(t) = at_pressure(&boundary_points(curve, ph), p_pa, b == "gas") {
            return Some((t, between[0].into(), between[1].into()));
        }
    }
    None
}

/// Where a substance (its sheet row's `phases`) melts at `p_pa`: its
/// solid-liquid boundary there, else the simple table's upright melting line
/// through the triple point (or the row's melting point). `None` for a row
/// with neither (helium: no solid at low pressure).
pub fn melting_on(id: &str, ph: &Map<String, J>, p_pa: f64) -> Option<Line> {
    if let Some((t, a, b)) = boundary_at(ph, "solid", "liquid", p_pa) {
        return Some((
            t,
            format!("on {id}'s melting line between {a} and {b} at {p_pa:.4e} Pa"),
        ));
    }
    if let Some(tt) = num(ph.get("triple_point_k")) {
        return Some((
            tt,
            format!("{id}'s simple phase table: the melting line stands upright through its triple point, {tt} K"),
        ));
    }
    let tm = num(ph.get("melting_point_k"))?;
    Some((
        tm,
        format!("{id}'s melting point, {tm} K (no triple point on the sheet)"),
    ))
}

/// Where a substance boils at `p_pa`: its liquid-vapour boundary there, else
/// Clausius-Clapeyron from the triple point with the heat of vaporisation.
pub fn boiling_on(id: &str, ph: &Map<String, J>, molar_kg: f64, p_pa: f64) -> Option<Line> {
    if let Some((t, _, _)) = boundary_at(ph, "liquid", "gas", p_pa) {
        return Some((t, format!("on {id}'s boiling line at {p_pa:.4e} Pa")));
    }
    let (tt, pt) = (
        num(ph.get("triple_point_k"))?,
        num(ph.get("triple_point_pa"))?,
    );
    let l = num(ph.get("latent_vaporisation"))? * molar_kg;
    let t = 1.0 / (1.0 / tt - R_GAS / l * m::ln(p_pa / pt));
    Some((
        t,
        format!("{id}'s boiling line by Clausius-Clapeyron from its triple point"),
    ))
}

/// A solvent's numbers for the freezing law, from its row's `phases`.
pub fn solvent_on(id: &str, ph: &Map<String, J>, molar_kg: f64, p_pa: f64) -> Option<Solvent> {
    Some(Solvent {
        melt_k: melting_on(id, ph, p_pa)?.0,
        fusion_j_mol: num(ph.get("latent_fusion")).map(|l| l * molar_kg),
        molar_kg,
    })
}
