//! YD1, `check_part` and `check_set` (the Yard design section 4): every
//! figure on a part, where it comes from, what judges it, and a verdict:
//! **Real** (at or inside something built), **Plausible** (past anything
//! built, no known law forbids it) or **Fictional** (past a ceiling, or the
//! books do not close). The verdict is worked out, never typed, and nothing
//! is refused: a reactionless drive is a fine part that says which law it
//! steps past. A part nothing judges (no mark reads a figure, no balance
//! runs) is **Unjudged** (YD18), never called Real.
//!
//! What judges a stated figure is the setting's technology (`base-tech`,
//! `observe.tech`): the cited marks of the figure of the same name, and the
//! balance checks (energy pays for the exhaust, jet power, momentum, heat
//! runs downhill) run on the part's own quantities through the same
//! Equation blocks `tech_reading` uses. A part's fuel is the advance's, or
//! its reactant mix. Its year is
//! read against the palette's eras; its volume and area against its shape.

use crate::protocol::Response;
use crate::tech::{self, Tech};
use serde_json::{json, Value as J};
use sse_nav::build::{self, ShipParts};
use sse_nav::part::Part;
use std::collections::BTreeMap;

/// How far a stated volume or area may sit from its shape's before it is
/// named (a part's real outline is not its shape hint's).
const SHAPE_TOLERANCE: f64 = 0.05;

/// Verdicts, best first.
const VERDICTS: [&str; 3] = ["real", "plausible", "fictional"];

fn rank(v: &str) -> usize {
    VERDICTS.iter().position(|x| *x == v).unwrap_or(0)
}

/// The fuel a part burns, as the tech marks name fuels: the advance's, else
/// the part's reactant mix (YD17a: the marks' fuel ids are mix ids).
fn fuel_of(part: &Part, t: &Tech) -> Option<String> {
    part.advance
        .as_ref()
        .and_then(|a| t.advances.get(a))
        .and_then(|a| a.fuel.clone())
        .or_else(|| part.mix.clone())
}

/// One stated value against a tech figure's marks. A part whose fuel is
/// known is held to what has been built burning that fuel (the built
/// advances of that fuel), not to the best built by any means: a chemical
/// engine is not vouched for by a nuclear one.
fn judge(t: &Tech, f: &tech::Figure, v: f64, fuel: Option<&str>) -> (&'static str, String) {
    if let Some(m) = f.past_ceiling(v, fuel) {
        return (
            "fictional",
            format!(
                "past the ceiling of {} {} for {}: breaks {}",
                m.v,
                f.unit,
                f.plain,
                m.law.as_deref().unwrap_or("a law")
            ),
        );
    }
    let applies = |m: &&tech::Mark| m.for_fuel.as_deref().is_none_or(|x| Some(x) == fuel);
    let same_fuel: Vec<(&tech::Advance, f64)> = t
        .advances
        .values()
        .filter(|a| a.mark == "built" && fuel.is_some() && a.fuel.as_deref() == fuel)
        .filter_map(|a| a.sets.get(&f.id).map(|x| (a, *x)))
        .collect();
    if !same_fuel.is_empty() {
        if let Some((a, x)) = same_fuel.iter().find(|(_, x)| f.meets(*x, v)) {
            return (
                "real",
                format!(
                    "within what has been built burning it: {x} {} ({})",
                    f.unit, a.name
                ),
            );
        }
    } else if let Some(m) = f
        .marks
        .iter()
        .filter(applies)
        .filter(|m| m.mark == "built" && f.meets(m.v, v))
        .fold(None, |b: Option<&tech::Mark>, m| match b {
            Some(x) if f.meets(m.v, x.v) => Some(x),
            _ => Some(m),
        })
    {
        return (
            "real",
            format!(
                "within what has been built: {} {}{}",
                m.v,
                f.unit,
                m.what
                    .as_deref()
                    .map(|w| format!(" ({w})"))
                    .unwrap_or_default()
            ),
        );
    }
    let allowed = f
        .marks
        .iter()
        .filter(applies)
        .find(|m| m.mark == "allowed" && f.meets(m.v, v));
    match allowed {
        Some(m) => (
            "plausible",
            format!(
                "past anything built, within a cited study: {} {}{}",
                m.v,
                f.unit,
                m.what
                    .as_deref()
                    .map(|w| format!(" ({w})"))
                    .unwrap_or_default()
            ),
        ),
        None => (
            "plausible",
            format!(
                "past anything built or studied for {}; no known law forbids it",
                f.plain
            ),
        ),
    }
}

/// Figures a part's shape gives (geometry), checked against the shape.
fn from_shape(name: &str, p: &Part) -> Option<f64> {
    match name {
        "volume_m3" => Some(build::shape_volume(&p.shape)),
        "area_m2" => Some(build::shape_area(&p.shape)),
        _ => None,
    }
}

/// A part's own quantities for the balance checks, from its figures (each
/// in the unit its name says), plus its plant's watts per kilogram, and the
/// most energy per kilogram its mix can give (YD18: the sheet's ideal, when
/// the part throws only its mix; reaction mass carried besides dilutes it by
/// a ratio the part does not state).
fn quantities(p: &Part, reference: &sse_reference::Reference) -> BTreeMap<String, f64> {
    let fig = |k: &str| p.figures.get(k).map(|f| f.v);
    let mut q = BTreeMap::new();
    for k in [
        "thrust_n",
        "exhaust_km_s",
        "mdot_kg_s",
        "q_w",
        "radiator_k",
        "waste_heat_k",
    ] {
        if let Some(v) = fig(k) {
            q.insert(k.to_string(), v);
        }
    }
    if let Some(w) = fig("plant_w").or(fig("electric_w")) {
        q.insert("plant_w".into(), w);
    }
    if let Some(v) = fig("fuel_j_per_kg") {
        q.insert("fuel_j_per_kg".into(), v);
    } else if let (Some(m), true) = (&p.mix, p.carries.is_empty()) {
        if let Ok(i) = sse_nav::mix::ideal_in(reference, m) {
            if i.j_per_kg > 0.0 {
                q.insert("fuel_j_per_kg".into(), i.j_per_kg);
            }
        }
    }
    q
}

/// The figures to judge: the part's own, or an advance's where the part
/// states none of its own for a figure the advance sets.
fn judged_values(p: &Part, t: &Tech) -> Vec<(String, f64, &'static str)> {
    let mut out: Vec<(String, f64, &'static str)> = vec![];
    for (k, f) in &p.figures {
        if from_shape(k, p).is_none() {
            out.push((
                k.clone(),
                f.v,
                if f.mark == "derived" {
                    "worked out"
                } else {
                    "stated"
                },
            ));
        }
    }
    // A power plant's output for its mass.
    let mass_kg = p
        .figures
        .get("mass_kg")
        .map(|f| f.v)
        .or(p.figures.get("mass_t").map(|f| f.v * 1000.0))
        .or(p.figures.get("dry_t").map(|f| f.v * 1000.0));
    let watts = p.figures.get("electric_w").map(|f| f.v);
    if let (Some(w), Some(m)) = (watts, mass_kg) {
        if m > 0.0 && !p.figures.contains_key("plant_w_per_kg") {
            out.push(("plant_w_per_kg".into(), w / m, "worked out"));
        }
    }
    if let Some(a) = p.advance.as_ref().and_then(|a| t.advances.get(a)) {
        for (k, v) in &a.sets {
            if !out.iter().any(|(x, _, _)| x == k) {
                out.push((k.clone(), *v, "advance"));
            }
        }
    }
    out
}

/// Judge one part against the technology in force.
pub(crate) fn check_one(
    p: &Part,
    t: &Tech,
    palette: &build::Palette,
    reference: &sse_reference::Reference,
    year: Option<i64>,
) -> Result<J, String> {
    if p.is_decoration() || (p.figures.is_empty() && p.advance.is_none()) {
        return Ok(json!({
            "part": p.id, "name": p.name, "kind": p.kind, "verdict": "decoration",
            "words": "states nothing physics reads",
            "figures": [], "balances": [], "unchecked": [], "shape": [], "year": null,
        }));
    }
    let fuel = fuel_of(p, t);
    let mut worst = 0;
    let mut figures = vec![];
    for (k, f) in &p.figures {
        let from = if f.mark == "derived" {
            "worked out"
        } else if from_shape(k, p).is_some() {
            "geometry"
        } else {
            "stated"
        };
        let mut row = json!({"figure": k, "v": f.v, "unit": f.unit, "src": f.src, "mark": f.mark, "from": from});
        if let Some(w) = &f.why {
            row["why"] = json!(w);
        }
        figures.push(row);
    }
    let mut judged = vec![];
    for (k, v, how) in judged_values(p, t) {
        let Some(f) = t.figures.get(&k) else {
            continue;
        };
        let (verdict, words) = judge(t, f, v, fuel.as_deref());
        worst = worst.max(rank(verdict));
        judged.push(json!({
            "figure": k, "v": v, "unit": f.unit, "plain": f.plain, "from": how,
            "verdict": verdict, "words": words,
        }));
    }
    // The books: the part's own quantities, then what its advances set.
    let mut leaned: Vec<&tech::Advance> = vec![];
    if let Some(a) = p.advance.as_ref().and_then(|a| t.advances.get(a)) {
        leaned.push(a);
    }
    if let Some(fu) = &fuel {
        leaned.extend(
            t.advances
                .values()
                .filter(|a| a.fuel.as_deref() == Some(fu.as_str())),
        );
    }
    let need = tech::PartNeed {
        part: p.id.clone(),
        needs: BTreeMap::new(),
        fuel: fuel.clone(),
        quantities: quantities(p, reference),
    };
    let (mut balances, mut unchecked) = (vec![], vec![]);
    tech::balance_rows(t, &need, &leaned, &mut balances, &mut unchecked)?;
    // Reaction mass carried besides the mix: the energy per kilogram thrown
    // depends on a ratio the part does not state, so the mix alone does not
    // close the energy books.
    if p.mix.is_some() && !p.carries.is_empty() && !p.figures.contains_key("fuel_j_per_kg") {
        unchecked.push(json!({
            "part": p.id, "balance": "mix", "name": "energy per kilogram thrown",
            "missing": [format!(
                "it carries {} besides its mix, so the energy per kilogram thrown depends on a ratio it does not state (state fuel_j_per_kg)",
                p.carries.join(", ")
            )],
        }));
    }
    // A mix or carried reaction mass the sheet does not hold: said, not refused.
    for m in p.mix.iter().chain(&p.carries) {
        if reference.mix(m).is_none() {
            unchecked.push(json!({
                "part": p.id, "balance": "mix", "name": "reactant mix",
                "missing": [format!("{m} is not a reactant mix on the data sheet")],
            }));
        }
    }
    if balances.iter().any(|b| b["closes"] == false) {
        worst = 2;
    }
    // Its own shape.
    let mut shape = vec![];
    for (k, f) in &p.figures {
        if let Some(g) = from_shape(k, p) {
            if g > 0.0 && ((f.v - g) / g).abs() > SHAPE_TOLERANCE {
                shape.push(json!({
                    "figure": k, "stated": f.v, "from_shape": g,
                    "words": format!("its shape gives {k} {g:.3}, not the {} it states: resize the shape or the figure", f.v),
                }));
            }
        }
    }
    // Its year.
    let year_row = match (
        year.or(p.year),
        p.advance.as_ref().and_then(|a| t.advances.get(a)),
    ) {
        (Some(y), Some(a)) => match palette.era_of(y) {
            Some(e) => {
                let ahead = a.level > e.level;
                let mut r = json!({
                    "year": y, "era": e.id, "era_level": e.level,
                    "advance": a.id, "advance_level": a.level, "ahead": ahead,
                });
                if ahead {
                    let first = palette
                        .eras
                        .iter()
                        .filter(|x| x.level >= a.level)
                        .filter_map(|x| x.from)
                        .min();
                    r["levels_short"] = json!(a.level - e.level);
                    r["words"] = json!(format!(
                        "ahead of its year: {} is level {}, and {} reaches level {}",
                        a.name, a.level, e.name, e.level
                    ));
                    r["ways_out"] = json!([
                        match first {
                            Some(f) => format!("move its year to {f} or later"),
                            None => "move its year to an era that reaches its level".to_string(),
                        },
                        "keep the year and build it as a prototype: bigger, by its family's maturity rule".to_string(),
                    ]);
                }
                r
            }
            None => json!({"year": y, "words": "no era in force covers this year"}),
        },
        (Some(y), None) => json!({"year": y}),
        _ => J::Null,
    };
    // Stated figures no mark or balance reads: shown, never guessed at.
    let unjudged: Vec<&String> = p
        .figures
        .iter()
        .filter(|(k, f)| {
            f.mark != "derived" && from_shape(k, p).is_none() && !t.figures.contains_key(*k)
        })
        .filter(|(k, _)| {
            !balances
                .iter()
                .any(|b| b["inputs"].get(k.as_str()).is_some())
        })
        .map(|(k, _)| k)
        .collect();
    // Nothing judged it: no mark read a figure and no balance ran. That is
    // said, not called Real.
    let verdict = if judged.is_empty() && balances.is_empty() && worst == 0 {
        "unjudged"
    } else {
        VERDICTS[worst]
    };
    let mut out = json!({
        "part": p.id, "name": p.name, "kind": p.kind, "verdict": verdict,
        "fuel": fuel, "figures": figures, "judged": judged,
        "balances": balances, "unchecked": unchecked, "unjudged": unjudged,
        "shape": shape, "year": year_row,
        "rules": p.rules.len(),
    });
    if verdict == "fictional" {
        // Where things go, so the heat, light and momentum books still close.
        out["where"] = json!(t
            .fictional_where
            .iter()
            .map(|(id, q)| json!({"id": id, "question": q, "answer": p.r#where.get(id)}))
            .collect::<Vec<_>>());
    }
    Ok(out)
}

fn message_of(r: &Response) -> String {
    match r {
        Response::Error { message, .. } => message.clone(),
        _ => "does not sum".into(),
    }
}

/// The technology a part is judged by: the stack's through the settings
/// door, so the declared floor (`base-tech`) judges when no loaded pack
/// gives any.
fn tech_in_force() -> Result<std::sync::Arc<Tech>, Response> {
    sse_physics::try_read::<Tech>().map_err(|e| crate::err("no_tech", e))
}

/// A pack's parts, as its layer holds them (palette and held files).
fn pack_parts(pack: &J) -> Vec<&J> {
    let o = &pack["provides"]["other"];
    let mut out: Vec<&J> = o["palette"]["parts"]
        .as_array()
        .into_iter()
        .flatten()
        .collect();
    let files: Vec<&str> = match &o["builds"]["parts"] {
        J::String(s) => vec![s.as_str()],
        J::Array(a) => a.iter().filter_map(J::as_str).collect(),
        _ => vec![],
    };
    for f in files {
        out.extend(o["contents"][f]["parts"].as_array().into_iter().flatten());
    }
    out
}

impl crate::Kernel {
    pub(crate) fn check_part(
        &mut self,
        crate::protocol::args::CheckPart { part, year }: crate::protocol::args::CheckPart,
    ) -> Result<Response, Response> {
        let p = Part::read(&part).map_err(|e| crate::err("bad_part", e))?;
        let parts = sse_physics::read::<ShipParts>();
        let t = tech_in_force()?;
        let check = check_one(&p, &t, &parts.palette, &self.observe.reference, year)
            .map_err(|e| crate::err("bad_part", e))?;
        Ok(Response::PartChecked { check })
    }

    pub(crate) fn check_set(
        &mut self,
        crate::protocol::args::CheckSet { pack }: crate::protocol::args::CheckSet,
    ) -> Result<Response, Response> {
        let id = pack["id"].as_str().unwrap_or("").to_string();
        let maker = if id.starts_with("sse.") {
            None
        } else {
            id.split('.').next().map(|m| format!("{m}."))
        };
        let in_force = sse_physics::read::<ShipParts>();
        let mut palette = in_force.palette.clone();
        let o = &pack["provides"]["other"];
        if let Ok(e) = serde_json::from_value::<Vec<build::Era>>(o["palette"]["eras"].clone()) {
            if !e.is_empty() {
                palette.eras = e;
            }
        }
        let mut problems: Vec<String> = vec![];
        let held = pack_parts(&pack);
        if held.len() > build::MAX_PARTS {
            problems.push(format!("a set holds at most {} parts", build::MAX_PARTS));
        }
        let mut read: Vec<Part> = vec![];
        for x in held.iter().take(build::MAX_PARTS) {
            match Part::read(x) {
                Ok(p) => {
                    if let Some(m) = &maker {
                        if !p.id.starts_with(m.as_str()) {
                            problems.push(format!("part {} is not named under {m}", p.id));
                        }
                    }
                    palette.parts.insert(p.id.clone(), p.clone());
                    read.push(p);
                }
                Err(e) => problems.push(e),
            }
        }
        let t = tech_in_force()?;
        let mut counts: BTreeMap<String, u32> = BTreeMap::new();
        let mut parts = vec![];
        for p in &read {
            let c = check_one(p, &t, &palette, &self.observe.reference, None)
                .map_err(|e| crate::err("bad_part", e))?;
            *counts
                .entry(c["verdict"].as_str().unwrap_or("").to_string())
                .or_default() += 1;
            parts.push(c);
        }
        // Its designs, summed on the stack in force with the set's parts added.
        let with_set = ShipParts {
            palette: palette.clone(),
            ..(*in_force).clone()
        };
        let mut designs = vec![];
        let list = o["designs"].as_array().cloned().unwrap_or_default();
        if list.len() > sse_nav::build::MAX_DESIGNS {
            problems.push(format!(
                "a set carries at most {} designs",
                build::MAX_DESIGNS
            ));
        }
        for x in list.iter().take(build::MAX_DESIGNS) {
            let d = match sse_nav::design::Design::read(x) {
                Ok(d) => d,
                Err(e) => {
                    problems.push(format!("design {}: {e}", x["id"].as_str().unwrap_or("?")));
                    continue;
                }
            };
            if let Some(m) = &maker {
                if !d.id.starts_with(m.as_str()) {
                    problems.push(format!("design {} is not named under {m}", d.id));
                }
            }
            let (ship, b) = match crate::nav::made(&d) {
                Ok(m) => m,
                Err(e) => {
                    designs.push(json!({"design": d.id, "name": d.name, "sums": false, "fictional": false, "error": message_of(&e)}));
                    continue;
                }
            };
            let uses: Vec<String> = b
                .as_ref()
                .and_then(|b| serde_json::from_value::<build::Recipe>(b.clone()).ok())
                .map(|r| r.parts.iter().map(|x| x.part.clone()).collect())
                .unwrap_or_default();
            let fictional = uses.iter().any(|u| {
                parts
                    .iter()
                    .any(|c| c["part"] == u.as_str() && c["verdict"] == "fictional")
            });
            let sums = crate::ship_sums::answer(
                &with_set,
                &self.observe.reference,
                crate::ship_sums::Ask {
                    ship: ship.as_ref(),
                    build: b.as_ref(),
                    year: d.year.map(|y| y as f64),
                    shell_m2: None,
                    waste_per_jet: None,
                    legs: None,
                    refuel: false,
                    reserve: None,
                    engine_n: None,
                    aboard: None,
                },
            );
            // YD19: its states must name the build's own mounts and poses.
            let sums = sums.and_then(|s| {
                crate::ship_states::check(&d, &with_set)
                    .map(|_| s)
                    .map_err(|m| crate::err("bad_design", m))
            });
            designs.push(match sums {
                Ok(s) => json!({"design": d.id, "name": d.name, "sums": true, "fictional": fictional, "record": s["record"]}),
                Err(e) => json!({"design": d.id, "name": d.name, "sums": false, "fictional": fictional, "error": message_of(&e)}),
            });
        }
        let badge = counts.get("fictional").is_some_and(|n| *n > 0);
        Ok(Response::SetChecked {
            check: json!({
                "pack": id, "counts": counts, "fictional_physics": badge,
                "parts": parts, "designs": designs, "problems": problems,
            }),
        })
    }
}
