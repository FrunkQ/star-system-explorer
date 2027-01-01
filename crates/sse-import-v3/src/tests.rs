use super::*;
use std::path::PathBuf;

fn fixture() -> String {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../tests/fixtures/v3/synthetic-sol.json");
    std::fs::read_to_string(p).unwrap()
}

fn imported() -> Import {
    import_json(&fixture(), "v3-synthetic-sol").unwrap()
}

fn fact<'a>(im: &'a Import, a: &str, f: &str) -> &'a Fact {
    let addr: Address = a.parse().unwrap();
    im.facts
        .get(&addr)
        .and_then(|m| m.get(f))
        .unwrap_or_else(|| panic!("no {f} at {a}"))
}

#[test]
fn addresses_and_counts() {
    let im = imported();
    let c = &im.report.counts;
    assert_eq!(
        (c.systems, c.bodies, c.constructs, c.barycentres),
        (1, 3, 1, 0)
    );
    assert_eq!(im.report.source_kind, "starmap");
    assert_eq!(im.report.bundle_format, Some(1));
    assert_eq!(im.report.v3_app_version.as_deref(), Some("3.1.0"));
    assert_eq!(
        fact(&im, "u:v3-synthetic-sol/sys:@sn-sol/body:@earth", "parent").value,
        "u:v3-synthetic-sol/sys:@sn-sol/star:@sun"
    );
    assert_eq!(
        fact(
            &im,
            "u:v3-synthetic-sol/sys:@sn-sol/body:@moon",
            "orbit.host"
        )
        .value,
        "u:v3-synthetic-sol/sys:@sn-sol/body:@earth"
    );
    // The station is left out until ship import is built, and named.
    assert!(im.facts.keys().all(|a| a.last().kind() != "craft"));
    assert_eq!(
        im.report.left_out,
        vec![LeftOut {
            kind: "station".into(),
            name: "Station".into(),
            system: "Sol".into(),
            why: "ships and stations come across once ship import is built".into(),
        }]
    );
}

/// A user's real V3 save (15 Dec 2026) came in with its rings and ships as
/// moons. A ring must arrive as SSE4's ring (as the Solar System's own are:
/// `belt:`, `body.kind` ring, round its world, two edges, nothing of a
/// world); a ship or station must not arrive at all until ship import is
/// built, and both kinds of leaving out are named on the report.
fn ringed_save() -> String {
    serde_json::json!({
        "id": "s", "name": "Ringed", "nodes": [
            {"id": "star", "name": "Sun", "kind": "body", "roleHint": "star", "massKg": 1.989e30, "radiusKm": 696000.0, "temperatureK": 5772.0},
            {"id": "giant", "name": "Giant", "kind": "body", "roleHint": "planet", "parentId": "star", "massKg": 5.7e26, "radiusKm": 58000.0,
             "orbit": {"hostId": "star", "t0": 0, "elements": {"a_AU": 9.5, "e": 0.05, "i_deg": 2.5, "Omega_deg": 0, "omega_deg": 0, "M0_rad": 0}}},
            // As V3 writes a generated ring: a mass, a zero radius, air and water.
            {"id": "giant-ring-1", "name": "Giant Ring", "kind": "body", "roleHint": "ring", "parentId": "giant",
             "massKg": 8.4e22, "radiusKm": 0, "radiusInnerKm": 70000.0, "radiusOuterKm": 140000.0,
             "atmosphere": {"name": "None", "composition": {}, "pressure_bar": 0}, "hydrosphere": {"coverage": 0, "composition": "water"}, "biosphere": null},
            // As V3 writes a hand-made ring: with an orbit inside its planet.
            {"id": "hand-ring", "name": "Hand Ring", "kind": "body", "roleHint": "ring", "parentId": "giant", "radiusInnerKm": 150000.0, "radiusOuterKm": 160000.0,
             "orbit": {"hostId": "giant", "t0": 0, "elements": {"a_AU": 0.0002, "e": 0, "i_deg": 0, "Omega_deg": 0, "omega_deg": 0, "M0_rad": 1.0}}},
            // No outer edge: no ring SSE4 can hold.
            {"id": "bad-ring", "name": "Broken Ring", "kind": "body", "roleHint": "ring", "parentId": "giant", "radiusInnerKm": 90000.0},
            {"id": "roci", "name": "Rocinante", "kind": "construct", "roleHint": "ship", "parentId": "giant", "gmNotes": "Hero ship.",
             "physical_parameters": {"massKg": 250000}, "crew": {"current": 4, "max": 15},
             "orbit": {"hostId": "giant", "t0": 0, "elements": {"a_AU": 0.0086, "e": 0, "i_deg": 0, "Omega_deg": 0, "omega_deg": 0, "M0_rad": 2.8}}}
        ]
    })
    .to_string()
}

#[test]
fn a_ring_arrives_as_a_ring_and_a_ship_not_at_all() {
    let im = import_json(&ringed_save(), "r").unwrap();
    let giant = "u:r/sys:@s/body:@giant";
    for (key, inner, outer) in [
        ("giant-ring-1", 70_000e3, 140_000e3),
        ("hand-ring", 150_000e3, 160_000e3),
    ] {
        let ring = format!("u:r/sys:@s/belt:@{key}");
        assert_eq!(fact(&im, &ring, "body.kind").value, "ring", "{ring}");
        assert_eq!(fact(&im, &ring, "orbit.host").value, giant, "{ring}");
        assert_eq!(
            fact(&im, &ring, "body.radius_inner").value.as_f64(),
            Some(inner)
        );
        assert_eq!(
            fact(&im, &ring, "body.radius_outer").value.as_f64(),
            Some(outer)
        );
        assert_eq!(fact(&im, &ring, "belt.shape").value, "disc");
        // Nothing that would make a world of it: no mass, radius, orbit,
        // ground, air or water read as a body's.
        let row = &im.facts[&ring.parse::<Address>().unwrap()];
        for k in row.keys() {
            assert!(
                !k.starts_with("orbit.") || k == "orbit.host",
                "{ring} carries {k}"
            );
            assert!(
                ![
                    "body.mass",
                    "body.radius",
                    "body.oceans",
                    "hydrosphere.water_mass"
                ]
                .contains(&k.as_str())
                    && !k.starts_with("atmosphere."),
                "{ring} carries {k}"
            );
        }
    }
    // No body address is a ring, and nothing is a craft.
    for (a, row) in &im.facts {
        assert_ne!(a.last().kind(), "craft", "{a}");
        if a.last().kind() == "body" {
            assert_ne!(
                row.get("body.kind").map(|f| &f.value),
                Some(&Json::from("ring")),
                "{a}"
            );
        }
    }
    let out: Vec<(&str, &str)> = im
        .report
        .left_out
        .iter()
        .map(|x| (x.kind.as_str(), x.name.as_str()))
        .collect();
    assert_eq!(out, [("ring", "Broken Ring"), ("ship", "Rocinante")]);
    assert!(im.report.left_out.iter().all(|x| x.system == "Ringed"));
    // The ship's GM note went nowhere: the record holds none.
    assert!(im.record.notes.is_empty(), "{:?}", im.record.notes);
}

#[test]
fn authored_quantities_arrive_in_si() {
    let im = imported();
    let e = "u:v3-synthetic-sol/sys:@sn-sol/body:@earth";
    assert_eq!(fact(&im, e, "body.mass").value.as_f64(), Some(5.9722e24));
    assert_eq!(fact(&im, e, "body.radius").value.as_f64(), Some(6.371e6));
    assert_eq!(
        fact(&im, e, "orbit.semi_major_axis").value.as_f64(),
        Some(AU)
    );
    assert_eq!(
        fact(&im, e, "orbit.eccentricity").value.as_f64(),
        Some(0.0167)
    );
    let tilt = fact(&im, e, "body.obliquity").value.as_f64().unwrap();
    assert!((tilt - 23.44 * m::PI / 180.0).abs() < 1e-15);
    assert_eq!(
        fact(
            &im,
            "u:v3-synthetic-sol/sys:@sn-sol/star:@sun",
            "star.effective_temperature"
        )
        .value
        .as_f64(),
        Some(5772.0)
    );
    let age = fact(&im, "u:v3-synthetic-sol/sys:@sn-sol", "system.age")
        .value
        .as_f64()
        .unwrap();
    assert!((age / (1e9 * 365.25 * 86400.0) - 4.57).abs() < 1e-12);
}

#[test]
fn derived_values_are_recomputed_not_imported() {
    let im = imported();
    let e: Address = "u:v3-synthetic-sol/sys:@sn-sol/body:@earth"
        .parse()
        .unwrap();
    assert!(!im.facts[&e].contains_key("v3.densityGcm3"));
    let d = |field: &str, name: &str| {
        im.report
            .differences
            .iter()
            .find(|d| d.field == field && d.name == name)
            .unwrap_or_else(|| panic!("no difference for {name} {field}"))
            .clone()
    };
    assert!(d("densityGcm3", "Earth").within);
    assert!(d("calculatedGravity_ms2", "Earth").within);
    assert!(d("orbit.hostMu", "Earth").within);
    assert!(d("orbit.n_rad_per_s", "Earth").within);
    // The Moon's V3 density was an override: V4's physics disagrees, and says so.
    let moon = d("densityGcm3", "Moon");
    assert!(!moon.within, "{moon:?}");
    assert!((moon.v4 - 3.344).abs() < 0.01);
    assert_eq!(im.report.differences_outside_tolerance(), 1);
    // Seen but not yet comparable by first-wave atoms: named, with counts.
    assert_eq!(
        im.report.derived_not_compared.get("equilibriumTempK"),
        Some(&1)
    );
    assert_eq!(im.report.derived_not_compared.get("albedo"), Some(&1));
}

#[test]
fn pins_tags_and_gm_notes_become_live_content() {
    let im = imported();
    let moon = "u:v3-synthetic-sol/sys:@sn-sol/body:@moon";
    // V3's pinned density is a held fact in SI, with the honesty mark.
    assert_eq!(
        fact(&im, moon, "held.body.bulk_density").value.as_f64(),
        Some(3000.0)
    );
    assert_eq!(fact(&im, moon, "held.body.bulk_density.by").value, "import");
    assert_eq!(im.report.honesty_marks, vec![moon.to_string()]);
    let e = "u:v3-synthetic-sol/sys:@sn-sol/body:@earth";
    // The manual tag is a label; its secret makes that one field GM only.
    assert_eq!(fact(&im, e, "tag.capital").value, true);
    assert!(im
        .record
        .hidden_fields
        .contains(&(e.to_string(), "tag.capital".to_string())));
    // Physics tags are not imported; the hand-forced physics one is a GM note.
    let f = &im.facts[&e.parse::<Address>().unwrap()];
    assert!(!f.contains_key("tag.habitable") && !f.contains_key("tag.ocean"));
    assert!(!f.keys().any(|k| k.starts_with("v3.tags")));
    let notes: Vec<(&str, Audience)> = im
        .record
        .notes
        .iter()
        .filter(|n| n.address == e)
        .map(|n| (n.text.as_str(), n.audience))
        .collect();
    assert!(
        notes.contains(&("the cult hides here", Audience::Gm)),
        "{notes:?}"
    );
    // What players may read is a fact, outside the GM-only record.
    assert_eq!(fact(&im, e, crate::DESCRIPTION).value, "Blue and green.");
    assert!(
        !notes.iter().any(|(_, a)| *a == Audience::Everyone),
        "{notes:?}"
    );
    assert!(
        notes.contains(&("V3 override: ocean", Audience::Gm)),
        "{notes:?}"
    );
    assert!(!f.contains_key("v3.gmNotes") && !f.contains_key("v3.description"));
    assert_eq!(
        im.report.tags.get("kept as a label"),
        Some(&2),
        "Earth's capital and the system's home"
    );
    assert_eq!(
        fact(&im, "u:v3-synthetic-sol/sys:@sn-sol", "tag.home").value,
        true
    );
    assert_eq!(im.report.tags.get("became a GM note"), Some(&1));
    // Names are typed names now, not parked.
    assert_eq!(fact(&im, e, "name").value, "Earth");
    assert!(!f.contains_key("v3.name"));
    assert_eq!(fact(&im, e, "body.kind").value, "planet");
}

#[test]
fn nothing_is_lost_silently() {
    let im = imported();
    let r = &im.report;
    assert_eq!(r.unclassified.get("aFieldV3NeverHad"), Some(&1));
    assert_eq!(
        fact(&im, "u:v3-synthetic-sol", "v3.aFieldV3NeverHad").value,
        42
    );
    assert_eq!(r.presentation.get("image"), Some(&1));
    assert_eq!(r.presentation.get("mapGrid"), Some(&1));
    assert_eq!(r.dropped.get("placementHealCount"), Some(&1));
    assert_eq!(r.dropped.get("generationEngine"), Some(&1));
    assert_eq!(r.dropped.get("system.rulePackId"), Some(&1));
    assert_eq!(r.dropped.get("orbit.seed"), Some(&1));
    assert!(r.warnings.is_empty(), "{:?}", r.warnings);
}

#[test]
fn import_is_deterministic_and_goes_into_a_chronicle() {
    let a = imported();
    let b = imported();
    assert_eq!(a.report.state_hash, b.report.state_hash);
    assert_eq!(a.report.to_json(), b.report.to_json());
    let events = a.events();
    assert!(events
        .iter()
        .any(|e| e.body.evidence == Evidence::AuthoredImpossible));
    assert_eq!(a.chronicle().events().len(), events.len());
    // Editing one authored value changes the state hash.
    let changed = fixture().replace("\"massKg\": 7.346e22", "\"massKg\": 7.35e22");
    let c = import_json(&changed, "v3-synthetic-sol").unwrap();
    assert_ne!(a.report.state_hash, c.report.state_hash);
}

#[test]
fn a_bare_system_file_imports_too() {
    let v: Json = serde_json::from_str(&fixture()).unwrap();
    let sys = v["systems"][0]["system"].to_string();
    let im = import_json(&sys, "v3-sol-only").unwrap();
    assert_eq!(im.report.source_kind, "system");
    assert_eq!(im.report.counts.bodies, 3);
}

#[test]
fn refuses_what_is_not_a_v3_save() {
    assert!(import_json("[1,2]", "x").is_err());
    assert!(import_json("{\"hello\": 1}", "x").is_err());
    assert!(import_json("{\"systems\": 3}", "x").is_err());
    assert!(import_json("{\"systems\": [], \"bundleFormat\": \"one\"}", "x").is_err());
}

#[test]
fn colours_true_colour_is_derived_and_tag_categories_are_kept() {
    let mut v: Json = serde_json::from_str(&fixture()).unwrap();
    v["coiCategories"] = serde_json::json!([{
        "id": "owner", "label": "Faction", "color": "#aa3300", "textColor": "#ffffff",
        "single": true, "enabled": true, "required": true,
        "tags": [{"key": "owner/empire", "label": "Empire"},
            {"key": "owner/league", "label": "League", "color": "#0AF"}]
    }]);
    let earth = v["systems"][0]["system"]["nodes"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|n| n["name"] == "Earth")
        .unwrap();
    earth["apparentColorHex"] = "#4a6fa5".into();
    for key in ["owner/empire", "owner/league", "purpose/patrol"] {
        let tag = serde_json::json!({"key": key, "manual": true});
        match earth["tags"].as_array_mut() {
            Some(l) => l.push(tag),
            None => earth["tags"] = serde_json::json!([tag]),
        }
    }
    let im = import_json(&v.to_string(), "v3-synthetic-sol").unwrap();
    let r = &im.report;
    // The GM's tag categories, with their colours, arrive as authored campaign facts.
    let cats = fact(&im, "u:v3-synthetic-sol", "v3.coiCategories");
    assert_eq!(cats.evidence, Evidence::Authored);
    assert_eq!(cats.value[0]["color"], "#aa3300");
    assert_eq!(cats.value[0]["textColor"], "#ffffff");
    assert!(!r.unclassified.contains_key("coiCategories"));
    // TG16: the category a kept tag belongs to comes with its colour, the GM's
    // or V3's own, and a tag with a colour of its own keeps it.
    let group = |id: &str| {
        let g = &im.record.tag_groups[id];
        (g.label.as_str(), g.colour.as_deref())
    };
    assert_eq!(group("owner"), ("Faction", Some("#aa3300")));
    assert_eq!(group("purpose"), ("Purpose", Some("#2f9e8f")));
    assert!(
        !im.record.tag_groups.contains_key("drive"),
        "no tag of it here"
    );
    assert_eq!(im.record.tag_colours.len(), 1);
    assert_eq!(im.record.tag_colours["owner.league"], "#00aaff");
    // V3's true colour is derived: V4 recomputes it, so it is not a fact and not presentation.
    let e: Address = "u:v3-synthetic-sol/sys:@sn-sol/body:@earth"
        .parse()
        .unwrap();
    assert!(!im.facts[&e].contains_key("v3.apparentColorHex"));
    assert!(!r.presentation.contains_key("apparentColorHex"));
    assert_eq!(r.derived_not_compared.get("apparentColorHex"), Some(&1));
}

/// Real V3.0 saves (18 Nov 2026): a host GM stored in km³/s² is named as a V3
/// slip, and fields V3.1's types do not list are classified, not unknown.
#[test]
fn real_save_findings_are_explained_and_classified() {
    let text = fixture().replace(
        r#""hostId": "earth", "t0": 0, "hostMu": 3.986004418e14"#,
        r#""hostId": "earth", "t0": 0, "hostMu": 398600.4418"#,
    );
    let text = text.replace(
        r#""placementHealCount": 3"#,
        r#""placementHealCount": 3, "isNameUserDefined": true, "areas": [], "icon_type": "x",
           "habitabilityScore": 0.9, "tidalHeatK": 1.0, "radiationOutput": 1.0"#,
    );
    let im = import_json(&text, "v3-synthetic-sol").unwrap();
    let mu = im
        .report
        .differences
        .iter()
        .find(|d| d.field == "orbit.hostMu" && d.name == "Moon")
        .unwrap();
    assert!(!mu.within);
    assert!(mu.via.contains("km³/s²"), "{mu:?}");
    let earth_mu = im
        .report
        .differences
        .iter()
        .find(|d| d.field == "orbit.hostMu" && d.name == "Earth")
        .unwrap();
    assert_eq!(earth_mu.via, "G × host mass");
    // Only the fixture's deliberate unknown field is left.
    assert_eq!(
        im.report.unclassified.keys().collect::<Vec<_>>(),
        vec!["aFieldV3NeverHad"]
    );
    assert_eq!(
        im.report.derived_not_compared.get("habitabilityScore"),
        Some(&1)
    );
}

/// F9: an imported V3 system gains a labelled reconstructed history with its
/// planets pinned (the Moon, a moon of Earth, is not a planet pin).
#[cfg(feature = "reconstruct")]
#[test]
fn imported_system_gains_a_reconstructed_history() {
    let im = imported();
    let known = crate::reconstruct::known_systems(&im);
    assert_eq!(known.len(), 1);
    let k = &known[0];
    assert!((k.star_mass - 1.0).abs() < 0.01, "{}", k.star_mass);
    assert_eq!(k.planets.len(), 1, "{:?}", k.planets);
    assert!((k.planets[0].1.a_au - 1.0).abs() < 0.01);
    let r = crate::reconstruct::reconstruct(k, 8).unwrap();
    assert_eq!(
        r.run.history.evidence.get("history"),
        Some(&sse_formation::history::How::Reconstructed)
    );
    let earth = &r.matches[0].world;
    let p = r
        .run
        .protoplanets
        .iter()
        .find(|p| &p.address == earth)
        .unwrap();
    assert_eq!(p.a_au, k.planets[0].1.a_au);
    let again = crate::reconstruct::reconstruct(k, 8).unwrap();
    assert_eq!(
        serde_json::to_string(&r).unwrap(),
        serde_json::to_string(&again).unwrap()
    );
}

#[test]
fn hydrosphere_and_pressure_become_facts() {
    let im = imported();
    let e = "u:v3-synthetic-sol/sys:@sn-sol/body:@earth";
    let oceans = fact(&im, e, "hydrosphere.water_mass")
        .value
        .as_f64()
        .unwrap();
    let oceans = oceans / sse_core::sheet::M_OCEAN_EARTH;
    assert!((oceans - 1.0).abs() < 0.01, "{oceans}");
    assert_eq!(fact(&im, e, "body.oceans").value, Json::Bool(true));
    let p = fact(&im, e, "atmosphere.surface_pressure")
        .value
        .as_f64()
        .unwrap();
    assert!((p - 101_300.0).abs() < 1.0, "{p}");
    // ATMOS: the air's make-up as hand-set shares, lower case.
    let n2 = fact(&im, e, "atmosphere.composition.n2")
        .value
        .as_f64()
        .unwrap();
    let o2 = fact(&im, e, "atmosphere.composition.o2")
        .value
        .as_f64()
        .unwrap();
    assert!(
        (n2 - 0.78).abs() < 1e-12 && (o2 - 0.21).abs() < 1e-12,
        "{n2} {o2}"
    );
    // The raw V3 object stays too.
    assert!(fact(&im, e, "v3.hydrosphere").value.is_object());
    // A dry Moon gets no water facts.
    let moon: Address = "u:v3-synthetic-sol/sys:@sn-sol/body:@moon".parse().unwrap();
    assert!(im
        .facts
        .get(&moon)
        .is_none_or(|f| !f.contains_key("body.oceans")));
}

#[test]
fn megastructures_hang_from_what_they_were_at() {
    let node = |id: &str, t: &str, at: &str, a: f64, params: Json| {
        serde_json::json!({"id": id, "name": id, "kind": "construct", "roleHint": "construct", "megaType": t, "parentId": at,
            "megaParams": params, "gmNotes": "A secret.",
            "orbit": {"hostId": at, "t0": 0, "elements": {"a_AU": a, "e": 0, "i_deg": 0, "Omega_deg": 0, "omega_deg": 0, "M0_rad": 0}}})
    };
    let mut save: Json = serde_json::from_str(&ringed_save()).unwrap();
    let nodes = save["nodes"].as_array_mut().unwrap();
    // Before its world in the file, and at a world, a star and nothing.
    nodes.insert(
        0,
        node(
            "mirror",
            "soletta",
            "giant",
            0.01,
            serde_json::json!({"mirrorDiameterKm": 5000.0}),
        ),
    );
    nodes.push(node(
        "ring",
        "ringworld",
        "star",
        1.2,
        serde_json::json!({"radiusAU": 1.0, "widthKm": 2.0e6, "rotationPeriodHours": 200.0}),
    ));
    nodes.push(node(
        "moonlet",
        "death-star",
        "giant",
        0.002,
        serde_json::json!({}),
    ));
    nodes.push(node(
        "lost",
        "dyson-swarm",
        "nowhere",
        1.0,
        serde_json::json!({}),
    ));
    let im = import_json(&save.to_string(), "r").unwrap();
    let design = |a: &str| im.facts[&a.parse().unwrap()]["construct.design"].value["form"].clone();
    let near = |v: &Json, want: f64| {
        assert!(
            (v.as_f64().unwrap() / want - 1.0).abs() < 1e-6,
            "{v} is not {want}"
        )
    };
    let m = design("u:r/sys:@s/body:@giant/construct:@mirror");
    assert_eq!(m["type"], "soletta");
    near(&m["settings"]["radius_m"], 2.5e6);
    near(&m["settings"]["distance_m"], 1.495978707e9);
    // Where it stands is its orbit's to say, over the kind's own start.
    let r = design("u:r/sys:@s/star:@star/construct:@ring");
    near(&r["settings"]["radius_m"], 1.2 * 1.495978707e11);
    near(&r["settings"]["width_m"], 2.0e9);
    assert!(
        im.report
            .warnings
            .iter()
            .any(|w| w.contains("rotationPeriodHours 200")),
        "{:?}",
        im.report.warnings
    );
    // Never by a film's name.
    assert_eq!(
        design("u:r/sys:@s/body:@giant/construct:@moonlet")["type"],
        "battle-station"
    );
    assert!(im
        .report
        .left_out
        .iter()
        .any(|l| l.name == "lost" && l.kind == "structure"));
    assert_eq!(im.report.carried["megastructures"], 3);
    assert!(im
        .record
        .notes
        .iter()
        .any(|n| n.text == "A secret." && n.address.ends_with("construct:@ring")));
}
