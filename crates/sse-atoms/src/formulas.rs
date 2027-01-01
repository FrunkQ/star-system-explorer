//! Physics blocks whose maths is a formula (package ND3b, equation block
//! design 8A). Each keeps its id, ports and results; its maths is an
//! Equation in its base pack (`packs/base-physics/formulas/`), under a name
//! that says what happens in the world. The blocks still written in Rust
//! are listed, each with why, in `handover/packages/ND3b-rust-atoms.txt`,
//! a list that only shrinks.

use sse_flow::Atom;
use sse_formula::FormulaAtom;
use std::sync::OnceLock;

/// The base pack's formula families, one file each
/// (`packs/base-physics/formulas/<family>.json`).
pub const FAMILIES: &[&str] = &[
    "planet",
    "orbit",
    "star",
    "climate",
    "atmosphere",
    "tides",
    "activity",
    "convection",
    "air",
    "nebula",
    "shadow",
    "nebular",
    "heat",
    "ocean",
    "interior",
    "surface",
    // Craters, chances and volcanoes on the ground (RB6 surface).
    "crater",
    "chance",
    "landform",
    "cave",
    "volcano",
    "plate",
    "ice",
    "light",
    "dynamo",
    "magnetic",
    "field",
    "shield",
    "chem",
    "plasma",
    "belts",
    "gravity",
    "gas",
    "range",
    "fog",
    // The light of a ship's engines (TV12).
    "jet",
    "glow",
    "outflow",
    "composition",
    "stability",
    "coorbital",
    "disc",
    "growth",
    "upheaval",
    "leftovers",
    "early",
    "accrete",
    "secular",
    "shade",
    "shape",
    "melt",
    "tide-orbits",
    "ship",
    "weather",
    "feed",
    "remnant",
    "redox",
    "dust",
    // The faces of icy worlds (IF1).
    "icy",
    "pulse",
    "flight",
    // One set of station sums (SS2).
    "station",
    // Reactant mixes: the most a mix can give (YD17a).
    "mix",
    // A galaxy's light past its stars' own (UR2).
    "galaxy",
    // The cosmic web's strands and gas (V9w6).
    "web",
    // How sound travels in a world's own air (AS2).
    "sound",
    // Living things that feed on light (VG1, VG4).
    "life",
    // What a base on the ground needs of its world (BM1).
    "base",
    // A rocket's climb from its pad to orbit (LP1).
    "launch",
    // Engines that move a star, and what their push does to its worlds.
    "stellar-engine",
    // What megastructures do to light, heat and weight (MG1).
    "built",
    // What a ship's jet and feet do to open ground (LB1).
    "blast",
    // Where a star is and how it goes round its galaxy (VS3).
    "starpath",
    // A wheeled vehicle on any world's ground (GV2).
    "drive",
    // How anything floats, in any liquid (FL1).
    "float",
    // A small craft in any world's air, or with none (GV3).
    "fly",
    // What an icy body does near its star (SB5).
    "comet",
    // A volcanic vent at work, on any world hot enough inside (VE1).
    "eruption",
    // When an icy crust cracks into great cliffs, and what they are like (TX).
    "fault",
    // Which plane a moon's orbit keeps to (MP1).
    "plane",
];

/// The base pack's formulas, by family, as the built-in base pack carries
/// them (`provides.formulas`, written from the files above by
/// `base_physics_pack_is_current`). This is the declared floor: the library
/// a stack without a pack of formulas runs (ER3a); a stack's own packs'
/// formulas are read by [`parse`].
pub fn files() -> Vec<(&'static str, &'static serde_json::Value)> {
    static DOCS: OnceLock<Vec<serde_json::Value>> = OnceLock::new();
    let docs = DOCS.get_or_init(|| {
        let pack: serde_json::Value =
            sse_core::json::from_text(sse_builtin::text("packs/base-physics/pack.json"))
                .expect("the base pack reads");
        pack["provides"]["formulas"]
            .as_array()
            .cloned()
            .unwrap_or_default()
    });
    assert_eq!(
        docs.len(),
        FAMILIES.len(),
        "the base pack carries one formulas document per family, in the order of FAMILIES"
    );
    FAMILIES.iter().copied().zip(docs.iter()).collect()
}

/// The formula blocks of `docs` (`sse.formulas/1` documents, as a pack's
/// `provides.formulas` carries them): parsed, unit-checked and their worked
/// examples run. The first problem is answered, naming the family.
pub fn parse(docs: &[serde_json::Value]) -> Result<Vec<FormulaAtom>, String> {
    let mut out = vec![];
    for doc in docs {
        let family = doc["family"].as_str().unwrap_or("(no family)");
        if doc["format"] != "sse.formulas/1" {
            return Err(format!(
                "formulas {family}: format must be \"sse.formulas/1\""
            ));
        }
        for a in doc["atoms"].as_array().into_iter().flatten() {
            out.push(FormulaAtom::from_json(a).map_err(|e| format!("formulas {family}: {e}"))?);
        }
    }
    Ok(out)
}

/// Read every formula of the floor once (design 8B: no text is read when a
/// block runs).
pub fn loaded() -> &'static [FormulaAtom] {
    static ALL: OnceLock<Vec<FormulaAtom>> = OnceLock::new();
    ALL.get_or_init(|| {
        let docs: Vec<serde_json::Value> = files().into_iter().map(|(_, d)| d.clone()).collect();
        parse(&docs).unwrap_or_else(|e| panic!("{e}"))
    })
}

pub fn atoms() -> Vec<Box<dyn Atom>> {
    loaded()
        .iter()
        .map(|a| Box::new(a.clone()) as Box<dyn Atom>)
        .collect()
}
