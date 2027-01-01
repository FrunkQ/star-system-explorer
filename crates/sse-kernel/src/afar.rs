//! How a system's stars look from other systems. What stands all round a star
//! keeps some of its light and lets out heat of its own, so a star in a closed
//! shell is a faint warm point with all its power still there. This reads that
//! off the record once, where a star is picked up for any distant view
//! (`star_engines::lay_on`); a star's own card and its worlds are untouched.
//!
//! `star.seen_from_afar` says a look outright, whole or in part, over what is
//! worked out: the truth of a star somebody knows better, or, as what an
//! audience is told instead (`sse_observe::told_instead`), a cover.

use crate::adopt::{as_f64, Facts};
use crate::forms::{form_of, known, star_host};
use crate::star_engines::rows_of;
use sse_chronicle::State;
use sse_core::cbor::Value;
use sse_core::order::Order as _;
use sse_core::quantity::consts::L_SUN;
use sse_core::Address;
use sse_cosmos::stars::{Afar, Shine, Veil};
use sse_nav::build::ShipParts;
use sse_nav::forms::{self, Asked, Host};
use sse_physics::starts::ById;
use std::collections::BTreeMap;
use std::sync::Arc;

/// How a star looks from other systems, where that is said outright:
/// `{luminosity_w?, temperature_k?}`.
pub const SAID: &str = "star.seen_from_afar";

type Row = BTreeMap<String, Value>;

fn said(r: &Row, k: &str) -> Option<f64> {
    let Some(Value::Map(m)) = r.get(SAID) else {
        return None;
    };
    m.get(k)
        .and_then(as_f64)
        .filter(|x| x.is_finite() && *x >= 0.0)
}

/// What stands all round the star at `star`, nearest first.
fn round(state: &State, system: &Address, star: &Address, row: &Row) -> Vec<Veil> {
    let mut out: Vec<(f64, Veil)> = vec![];
    for (x, r) in rows_of(&state.facts, system) {
        let Some(f) = form_of(r) else { continue };
        if sse_core::body::host_of(x, Some(r)).as_ref() != Some(star)
            || crate::withdraw::is_withdrawn(&state.facts, x)
        {
            continue;
        }
        let p = sse_physics::read::<ShipParts>();
        let (Some(rules), Some(limits)) = (&p.forms, &p.limits) else {
            continue;
        };
        let Some(t) = rules.types.iter().find(|t| t.id == f.kind) else {
            continue;
        };
        if !t.moves_starlight() {
            continue;
        }
        // Shares of the light do not turn on how much there is, so a star
        // whose light nobody wrote down is read as one Sun.
        let own = star_host(star, row);
        let h = if own.luminosity_w > 0.0 {
            own
        } else {
            Host {
                luminosity_w: L_SUN,
                ..own
            }
        };
        let l_w = h.luminosity_w;
        let asked = Asked {
            thing: &x.to_string(),
            now_s: None,
            said: &ById,
        };
        let b = forms::build(t, &f, &known(h, star, &state.facts), limits, &asked);
        if let (Some(a), Some(k)) = (&b.around, b.figures.get("runs_at_k")) {
            let v = Veil {
                takes: a.takes,
                glows: a.glows,
                glow_k: *k,
                at_lsun: l_w / L_SUN,
            };
            out.push((a.at_m, v));
        }
    }
    out.order_by(|a, b| a.0.total_cmp(&b.0));
    out.into_iter().map(|x| x.1).collect()
}

/// The looks of a system's stars that are not simply the stars themselves;
/// none for nearly every system.
pub(crate) fn of_system(state: &State, system: &Address) -> Option<Arc<Vec<Afar>>> {
    // Asked of every star on the map, so the cheap look comes first.
    let any =
        rows_of(&state.facts, system).any(|(_, r)| r.contains_key(SAID) || form_of(r).is_some());
    if !any {
        return None;
    }
    let out: Vec<Afar> = crate::slot::stars_of(state, system)
        .into_iter()
        .enumerate()
        .map(|(i, (a, r))| Afar {
            star: i,
            veils: round(state, system, a, r),
            said_lsun: said(r, "luminosity_w").map(|w| w / L_SUN),
            said_k: said(r, "temperature_k"),
        })
        .filter(|a| !a.veils.is_empty() || a.said_lsun.is_some() || a.said_k.is_some())
        .collect();
    (!out.is_empty()).then(|| Arc::new(out))
}

/// The same looks for a screen, each beside the star's own: `{star,
/// luminosity_w, temperature_k, own_luminosity_w, own_temperature_k}`.
/// `facts` are the system's as worked out at the date.
pub(crate) fn said_of(
    state: &State,
    facts: &Facts,
    system: &Address,
) -> Option<Vec<serde_json::Value>> {
    let stars = crate::slot::stars_of(state, system);
    let looks = of_system(state, system);
    let mut out = vec![];
    for a in looks.iter().flat_map(|l| l.iter()) {
        let at = stars[a.star].0;
        let Some(r) = facts.get(at) else { continue };
        let own = Shine {
            lsun: star_host(at, r).luminosity_w / L_SUN,
            teff_k: r
                .get("star.effective_temperature")
                .and_then(as_f64)
                .unwrap_or(0.0),
        };
        let x = a.look(own);
        out.push(serde_json::json!({
            "star": at.to_string(),
            "luminosity_w": x.lsun * L_SUN,
            "temperature_k": x.teff_k,
            "own_luminosity_w": own.lsun * L_SUN,
            "own_temperature_k": own.teff_k,
        }));
    }
    (!out.is_empty()).then_some(out)
}
