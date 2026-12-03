//! Physics blocks whose maths is a formula (package ND3b, equation block
//! design 8A). Each keeps its id, ports and results; its maths is an
//! Equation in its base pack (`packs/base-physics/formulas/`), under a name
//! that says what happens in the world. The blocks still written in Rust
//! are listed, each with why, in `handover/packages/ND3b-rust-atoms.txt`,
//! a list that only shrinks.

use sse_flow::Atom;
use sse_formula::FormulaAtom;
use std::sync::OnceLock;

/// The base packs' formula files, by family.
pub const FILES: &[(&str, &str)] = &[
    (
        "planet",
        include_str!("../../../packs/base-physics/formulas/planet.json"),
    ),
    (
        "orbit",
        include_str!("../../../packs/base-physics/formulas/orbit.json"),
    ),
    (
        "star",
        include_str!("../../../packs/base-physics/formulas/star.json"),
    ),
    (
        "climate",
        include_str!("../../../packs/base-physics/formulas/climate.json"),
    ),
    (
        "atmosphere",
        include_str!("../../../packs/base-physics/formulas/atmosphere.json"),
    ),
    (
        "tides",
        include_str!("../../../packs/base-physics/formulas/tides.json"),
    ),
    (
        "activity",
        include_str!("../../../packs/base-physics/formulas/activity.json"),
    ),
    (
        "convection",
        include_str!("../../../packs/base-physics/formulas/convection.json"),
    ),
    (
        "air",
        include_str!("../../../packs/base-physics/formulas/air.json"),
    ),
    (
        "nebula",
        include_str!("../../../packs/base-physics/formulas/nebula.json"),
    ),
    (
        "shadow",
        include_str!("../../../packs/base-physics/formulas/shadow.json"),
    ),
    (
        "nebular",
        include_str!("../../../packs/base-physics/formulas/nebular.json"),
    ),
    (
        "heat",
        include_str!("../../../packs/base-physics/formulas/heat.json"),
    ),
    (
        "ocean",
        include_str!("../../../packs/base-physics/formulas/ocean.json"),
    ),
    (
        "interior",
        include_str!("../../../packs/base-physics/formulas/interior.json"),
    ),
    (
        "surface",
        include_str!("../../../packs/base-physics/formulas/surface.json"),
    ),
    (
        "light",
        include_str!("../../../packs/base-physics/formulas/light.json"),
    ),
    (
        "dynamo",
        include_str!("../../../packs/base-physics/formulas/dynamo.json"),
    ),
    (
        "magnetic",
        include_str!("../../../packs/base-physics/formulas/magnetic.json"),
    ),
    (
        "field",
        include_str!("../../../packs/base-physics/formulas/field.json"),
    ),
    (
        "shield",
        include_str!("../../../packs/base-physics/formulas/shield.json"),
    ),
    (
        "chem",
        include_str!("../../../packs/base-physics/formulas/chem.json"),
    ),
    (
        "plasma",
        include_str!("../../../packs/base-physics/formulas/plasma.json"),
    ),
    (
        "belts",
        include_str!("../../../packs/base-physics/formulas/belts.json"),
    ),
    (
        "gravity",
        include_str!("../../../packs/base-physics/formulas/gravity.json"),
    ),
    (
        "gas",
        include_str!("../../../packs/base-physics/formulas/gas.json"),
    ),
    (
        "range",
        include_str!("../../../packs/base-physics/formulas/range.json"),
    ),
    (
        "fog",
        include_str!("../../../packs/base-physics/formulas/fog.json"),
    ),
    (
        "glow",
        include_str!("../../../packs/base-physics/formulas/glow.json"),
    ),
    (
        "outflow",
        include_str!("../../../packs/base-physics/formulas/outflow.json"),
    ),
    (
        "composition",
        include_str!("../../../packs/base-physics/formulas/composition.json"),
    ),
    (
        "stability",
        include_str!("../../../packs/base-physics/formulas/stability.json"),
    ),
    (
        "coorbital",
        include_str!("../../../packs/base-physics/formulas/coorbital.json"),
    ),
    (
        "shade",
        include_str!("../../../packs/base-physics/formulas/shade.json"),
    ),
    (
        "shape",
        include_str!("../../../packs/base-physics/formulas/shape.json"),
    ),
    (
        "melt",
        include_str!("../../../packs/base-physics/formulas/melt.json"),
    ),
    (
        "tide-orbits",
        include_str!("../../../packs/base-physics/formulas/tide-orbits.json"),
    ),
    (
        "ship",
        include_str!("../../../packs/base-physics/formulas/ship.json"),
    ),
    (
        "weather",
        include_str!("../../../packs/base-physics/formulas/weather.json"),
    ),
    (
        "feed",
        include_str!("../../../packs/base-physics/formulas/feed.json"),
    ),
    (
        "remnant",
        include_str!("../../../packs/base-physics/formulas/remnant.json"),
    ),
    (
        "redox",
        include_str!("../../../packs/base-physics/formulas/redox.json"),
    ),
    (
        "dust",
        include_str!("../../../packs/base-physics/formulas/dust.json"),
    ),
    (
        "pulse",
        include_str!("../../../packs/base-physics/formulas/pulse.json"),
    ),
];

/// Read every formula file once: parsed, unit-checked and its worked
/// examples run (design 8B: no text is read when a block runs).
pub fn loaded() -> &'static [FormulaAtom] {
    static ALL: OnceLock<Vec<FormulaAtom>> = OnceLock::new();
    ALL.get_or_init(|| {
        let mut out = vec![];
        for (family, text) in FILES {
            let doc: serde_json::Value = serde_json::from_str(text)
                .unwrap_or_else(|e| panic!("formulas/{family}.json: {e}"));
            for a in doc["atoms"].as_array().into_iter().flatten() {
                out.push(
                    FormulaAtom::from_json(a)
                        .unwrap_or_else(|e| panic!("formulas/{family}.json: {e}")),
                );
            }
        }
        out
    })
}

pub fn atoms() -> Vec<Box<dyn Atom>> {
    loaded()
        .iter()
        .map(|a| Box::new(a.clone()) as Box<dyn Atom>)
        .collect()
}
