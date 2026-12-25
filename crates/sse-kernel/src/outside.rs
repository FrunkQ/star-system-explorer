//! What a person needs to step outside at a place (WX0): the atlas's
//! "What do people need to live here?" classes, read for the air and
//! temperature at one spot instead of for the whole world.
//!
//! The thresholds are the pack's; none is typed here. A class is ruled out
//! only by an axis that was measured: one nothing publishes is named as not
//! counted, never taken as safe or unsafe in silence.

use serde_json::{json, Value};
use sse_core::cbor::Value as Fact;
use sse_sift::classify::AxisFit;
use sse_sift::{Atlas, Subject};
use std::collections::BTreeMap;

const SCHEME: &str = "habitability";

/// The spot, as the weather at it reads.
pub(crate) struct Spot<'a> {
    pub temperature_k: f64,
    pub pressure_bar: f64,
    pub gravity_m_s2: f64,
    pub solid_surface: bool,
    pub gases: &'a BTreeMap<String, f64>,
}

impl Spot<'_> {
    fn subject(&self) -> Subject {
        let (bar, _) = sse_core::quantity::parse_unit("bar").expect("the unit bar");
        let part = |g: &str| self.gases.get(g).copied().unwrap_or(0.0) * self.pressure_bar * bar;
        let row = [
            ("planet.surface_temperature", self.temperature_k),
            ("atmosphere.surface_pressure", self.pressure_bar * bar),
            ("atmosphere.partial_pressure.o2", part("o2")),
            ("atmosphere.partial_pressure.co2", part("co2")),
            ("body.surface_gravity", self.gravity_m_s2),
            // Nothing to stand on: gas all the way down.
            ("makeup.gas", if self.solid_surface { 0.0 } else { 1.0 }),
        ];
        Subject::new(
            row.into_iter()
                .map(|(k, v)| (k.to_string(), Fact::Float(v)))
                .collect(),
        )
    }
}

/// The scheme as shipped, for a campaign whose own packs bring none.
fn shipped() -> &'static Atlas {
    static A: std::sync::OnceLock<Atlas> = std::sync::OnceLock::new();
    A.get_or_init(sse_sift::scenario::base_atlas)
}

/// The verdict: the easiest class the place allows, and what rules out the
/// next easier one.
pub(crate) fn verdict(atlas: &Atlas, spot: &Spot) -> Option<Value> {
    let atlas = if atlas.schemes.contains_key(SCHEME) {
        atlas
    } else {
        shipped()
    };
    let s = spot.subject();
    let mut fits: Vec<_> = atlas
        .classes
        .iter()
        .filter(|c| c.scheme == SCHEME)
        .filter_map(|c| Some((c, atlas.fit(&c.id, &s)?)))
        .collect();
    if fits.is_empty() {
        return None;
    }
    // Easiest (deepest) first.
    fits.sort_by(|a, b| b.1.depth.cmp(&a.1.depth).then(a.0.id.cmp(&b.0.id)));
    let ruled_out = |axes: &[AxisFit]| -> Vec<AxisFit> {
        let mut out: Vec<AxisFit> = vec![];
        for a in axes {
            if a.value.is_some() && a.fit <= 0.0 && !out.iter().any(|x| x.axis == a.axis) {
                out.push(a.clone());
            }
        }
        out
    };
    let at = fits.iter().position(|(_, f)| ruled_out(&f.axes).is_empty());
    let why: Vec<Value> = match at {
        Some(0) => vec![],
        Some(i) => ruled_out(&fits[i - 1].1.axes),
        None => ruled_out(&fits[fits.len() - 1].1.axes),
    }
    .into_iter()
    .map(|a| {
        let axis = atlas.axes.get(&a.axis);
        let value = a.value.as_ref().and_then(sse_sift::predicate::as_num);
        json!({
            "axis": a.axis,
            "label": axis.map(|x| x.label.as_str()).unwrap_or(""),
            "unit": axis.map(|x| x.unit.as_str()).unwrap_or(""),
            "value": value,
            // The nearest value that would do.
            "needs": value.zip(a.change_to_core).map(|(v, d)| v + d),
        })
    })
    .collect();
    let mut not_counted: Vec<&str> = fits
        .iter()
        .flat_map(|(_, f)| &f.axes)
        .filter(|a| a.value.is_none())
        .filter_map(|a| atlas.axes.get(&a.axis).map(|x| x.label.as_str()))
        .collect();
    not_counted.sort_unstable();
    not_counted.dedup();
    let class = at.map(|i| fits[i].0);
    Some(json!({
        "class": class.map(|c| c.id.as_str()),
        "name": class.map(|c| c.names.plain.as_str()),
        "summary": class.map(|c| c.learn.summary.as_str()),
        // How many easier classes there are above this one: 0 is no gear.
        "steps_from_easiest": at.unwrap_or(fits.len()),
        "steps": fits.len(),
        "why": why,
        "not_counted": not_counted,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(t: f64, p: f64, g: f64, gases: &[(&str, f64)]) -> Value {
        let gases = gases.iter().map(|(k, v)| (k.to_string(), *v)).collect();
        let atlas = sse_sift::scenario::base_atlas();
        verdict(
            &atlas,
            &Spot {
                temperature_k: t,
                pressure_bar: p,
                gravity_m_s2: g,
                solid_surface: true,
                gases: &gases,
            },
        )
        .expect("the base atlas has the scheme")
    }

    fn axes(v: &Value) -> Vec<&str> {
        v["why"]
            .as_array()
            .unwrap()
            .iter()
            .map(|w| w["axis"].as_str().unwrap())
            .collect()
    }

    const AIR: [(&str, f64); 3] = [("n2", 0.78), ("o2", 0.2095), ("co2", 4.2e-4)];

    #[test]
    fn a_mild_day_on_earth_needs_nothing() {
        let v = at(288.0, 1.0, 9.81, &AIR);
        assert_eq!(v["class"], "habitable/shirt-sleeve", "{v}");
        assert!(axes(&v).is_empty());
        // Nothing publishes the dose, and the answer says so.
        assert_eq!(v["not_counted"], json!(["surface radiation dose"]));
    }

    #[test]
    fn everest_is_short_of_oxygen_not_of_warmth() {
        // West 1999: about 0.33 bar at the summit, so 0.07 bar of oxygen.
        let v = at(245.0, 0.33, 9.77, &AIR);
        assert_eq!(v["class"], "habitable/breathing-apparatus", "{v}");
        assert_eq!(axes(&v), ["pp_o2"]);
    }

    #[test]
    fn mars_the_moon_and_titan_need_suits_and_say_why() {
        let v = at(210.0, 0.006, 3.71, &[("co2", 0.95)]);
        assert_eq!(v["class"], "habitable/pressure-suit", "{v}");
        assert_eq!(axes(&v), ["pressure", "tsurf"]);
        // The nearest pressure that would do is the pack's own edge.
        assert_eq!(v["why"][0]["needs"], 0.25);
        let v = at(250.0, 0.0, 1.62, &[]);
        assert_eq!(v["class"], "habitable/pressure-suit", "{v}");
        let v = at(94.0, 1.45, 1.35, &[("n2", 0.95)]);
        assert_eq!(axes(&v), ["tsurf"]);
    }

    #[test]
    fn venus_kills_in_a_suit_and_a_giant_has_no_outside() {
        let v = at(737.0, 92.0, 8.87, &[("co2", 0.965)]);
        assert_eq!(v["class"], "habitable/sealed-habitat", "{v}");
        assert_eq!(axes(&v), ["pressure", "tsurf"]);
        let atlas = sse_sift::scenario::base_atlas();
        let v = verdict(
            &atlas,
            &Spot {
                temperature_k: 165.0,
                pressure_bar: 1.0,
                gravity_m_s2: 24.8,
                solid_surface: false,
                gases: &BTreeMap::new(),
            },
        )
        .unwrap();
        assert!(v["class"].is_null(), "{v}");
        assert_eq!(axes(&v), ["gas"]);
    }
}
