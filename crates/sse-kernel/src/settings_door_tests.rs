//! The settings door (SD1 to SD3): a loaded pack reaches every answer that
//! reads its settings. Each test changes one number in one family's block,
//! as a campaign pack would, and checks the answer moves; before the door,
//! weather, the surface survey and climate read the built-in packs whatever
//! was loaded, so these failed. Also: a block that does not read refuses its
//! pack by name, and a by-id thing is never replaced silently.

const SOL: &str = "u:home/sys:sol";

fn send(k: &mut crate::Kernel, req: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

fn root() -> std::path::PathBuf {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}

/// A built-in pack's block, as JSON.
fn block(pack: &str, key: &str) -> serde_json::Value {
    let p: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(root().join(format!("packs/{pack}/pack.json"))).unwrap(),
    )
    .unwrap();
    p["provides"]["other"][key].clone()
}

/// A campaign pack carrying one whole block.
fn pack(id: &str, key: &str, value: serde_json::Value) -> serde_json::Value {
    serde_json::json!({"format": "sse.pack/2", "id": id, "version": "0.1.0", "kind": ["physics"],
        "kernel_range": "^0.1", "licence": "Apache-2.0", "provides": {"other": {key: value}}})
}

/// The built-in block with one number changed at `pointer`.
fn changed(pack_dir: &str, key: &str, pointer: &str, to: f64) -> serde_json::Value {
    let mut b = block(pack_dir, key);
    let at = b
        .pointer_mut(pointer)
        .unwrap_or_else(|| panic!("{key}{pointer}"));
    assert!(at.is_number(), "{key}{pointer} is a number");
    assert_ne!(at.as_f64(), Some(to), "{key}{pointer} really changes");
    *at = serde_json::json!(to);
    pack(&format!("test.door-{}", key.replace('_', "-")), key, b)
}

fn address_of(k: &mut crate::Kernel, name: &str) -> String {
    let r = send(k, serde_json::json!({"op":"resolved_system","system":SOL}));
    r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == name)
        .map(|(a, _)| a.clone())
        .unwrap_or_else(|| panic!("no {name}"))
}

/// One ask of a Sol world with `more` packs loaded over the sheet and base-physics.
fn ask_of(
    world: &str,
    more: &[serde_json::Value],
    ask: impl Fn(&str) -> serde_json::Value,
) -> serde_json::Value {
    let mut k = crate::sol_tests::open_sol_with(more, &[]);
    let mars = address_of(&mut k, world);
    let r = send(&mut k, ask(&mars));
    assert_ne!(r["type"], "error", "{r}");
    r
}

#[test]
fn a_pack_s_weather_number_reaches_the_weather() {
    // Earth's tropical cyclones: eight hundred a year, not eighty.
    let ask = |m: &str| serde_json::json!({"op":"weather","system":SOL,"body":m,"want":"systems","day":250.0});
    let shipped = ask_of("Earth", &[], ask);
    let edited = ask_of(
        "Earth",
        &[changed(
            "base-weather",
            "weather_formations",
            "/tropical/per_year_earth",
            800.0,
        )],
        ask,
    );
    assert_ne!(shipped, edited, "the weather block in force is the pack's");
}

#[test]
fn a_pack_s_climate_number_reaches_the_weather_and_the_survey() {
    let p = changed("base-climate", "climate", "/relax", 0.9);
    let weather =
        |m: &str| serde_json::json!({"op":"weather","system":SOL,"body":m,"want":"climate"});
    assert_ne!(
        ask_of("Mars", &[], weather),
        ask_of("Mars", std::slice::from_ref(&p), weather)
    );
    let survey =
        |m: &str| serde_json::json!({"op":"survey_surface","system":SOL,"body":m,"limit":0});
    assert_ne!(ask_of("Mars", &[], survey), ask_of("Mars", &[p], survey));
}

#[test]
fn a_pack_s_surface_number_reaches_the_survey() {
    // Ten times the lava tubes per square kilometre of young lava plain.
    let survey =
        |m: &str| serde_json::json!({"op":"survey_surface","system":SOL,"body":m,"limit":0});
    let shipped = ask_of("Mars", &[], survey);
    let edited = ask_of(
        "Mars",
        &[changed("base-surface", "surface", "/tubes/km_per_km2", 0.5)],
        survey,
    );
    assert_ne!(shipped, edited, "the surface block in force is the pack's");
}

#[test]
fn a_pack_s_nav_number_reaches_the_route() {
    let route = |k: &mut crate::Kernel| {
        let r = send(
            k,
            serde_json::json!({"op": "plan_route", "fixture": "sol", "ship": "chemical-transfer",
            "from": "Earth", "to": "Mars", "window_days": 800.0}),
        );
        assert_eq!(r["type"], "route_planned", "{r}");
        r
    };
    let mut shipped = crate::Kernel::new();
    let mut edited = crate::Kernel::new();
    let r = send(
        &mut edited,
        serde_json::json!({"op":"load_stack","packs":[
        changed("base-nav", "nav", "/parking_radii", 3.0)]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    assert_ne!(route(&mut shipped)["plan"], route(&mut edited)["plan"]);
}

#[test]
fn a_block_that_does_not_read_refuses_its_pack_by_name() {
    let mut k = crate::Kernel::new();
    let r = send(
        &mut k,
        serde_json::json!({"op":"load_stack","packs":[
        pack("test.half-weather", "weather", serde_json::json!({"thin_cover": 0.2}))]}),
    );
    assert_eq!(r["type"], "stack_rejected", "{r}");
    let why = r["issues"][0].as_str().unwrap();
    assert!(
        why.starts_with("test.half-weather: weather settings do not read"),
        "{why}"
    );
    // A block is whole: carrying one number of nav is not a nav block.
    let r = send(
        &mut k,
        serde_json::json!({"op":"load_stack","packs":[
        pack("test.half-nav", "nav", serde_json::json!({"parking_radii": 2.0}))]}),
    );
    assert_eq!(r["type"], "stack_rejected", "{r}");
}

#[test]
fn a_thing_redefined_by_id_is_refused_unless_the_pack_says_it_replaces_it() {
    // Things are found by shape (ids carry a `.` or `-`, as packs write them).
    let engines = |id: &str, exhaust: f64| {
        pack(
            id,
            "engines",
            serde_json::json!({"t.rl10": {"name": "RL10", "mix": "hydrogen-oxygen",
            "thrust_n": 110000.0, "exhaust_km_s": exhaust, "energy_from": "fuel"}}),
        )
    };
    let mut k = crate::Kernel::new();
    let r = send(
        &mut k,
        serde_json::json!({"op":"load_stack","packs":[engines("t.a", 4.5), engines("t.b", 4.6)]}),
    );
    assert_eq!(r["type"], "stack_rejected", "{r}");
    assert!(
        r["issues"][0].as_str().unwrap().contains("engines/t.rl10"),
        "{r}"
    );
    // The same engine twice, identical, is one engine.
    let r = send(
        &mut k,
        serde_json::json!({"op":"load_stack","packs":[engines("t.a", 4.5), engines("t.b", 4.5)]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    // Said out loud, it replaces.
    let mut b = engines("t.b", 4.6);
    b["replaces"] = serde_json::json!([{"flow": "engines/t.rl10", "pack": "t.a", "range": "^0.1"}]);
    let r = send(
        &mut k,
        serde_json::json!({"op":"load_stack","packs":[engines("t.a", 4.5), b]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
}

/// Every key a typed read lists has a row in the key table, with a floor
/// unless the key is read only when a pack carries it.
#[test]
fn every_typed_read_names_keys_the_table_knows() {
    for r in crate::settings_door::READS {
        for k in r.keys {
            let row = sse_pack::keys::key(k)
                .unwrap_or_else(|| panic!("{k} has no row in pack-contents.json keys"));
            assert!(
                // time is read only when a pack carries it; builds only adds
                // held parts to a palette the floor already gives; designs
                // are read only from a pack that carries them (YD0); repeats
                // are none until a pack carries one (RB1; RB2 gives the first);
                // living layers in the air are a pack's alone (AD1).
                row.floor.is_some()
                    || *k == "time"
                    || *k == "builds"
                    || *k == "designs"
                    || *k == "weather_blooms"
                    || *k == "repeats",
                "{k}: a typed read with no floor fails on a stack without it"
            );
        }
    }
}

/// Ship parts (SS1's palette and rules) through the door: a loaded pack's
/// ship rules reach the ship sums, and a part that does not read refuses
/// its pack by name rather than dropping out of the palette unseen.
#[test]
fn a_pack_s_ship_rules_reach_the_ship_sums_and_a_bad_part_is_refused() {
    let sheet: serde_json::Value =
        serde_json::from_str(sse_builtin::text("packs/base-reference/pack.json")).unwrap();
    let parts: serde_json::Value =
        serde_json::from_str(sse_builtin::text("packs/base-parts/pack.json")).unwrap();
    let build = parts["provides"]["other"]["examples"]
        .as_array()
        .unwrap()
        .iter()
        .find(|e| e["id"] == "kestrel")
        .unwrap()["build"]
        .clone();
    let crew_m3 = |packs: Vec<serde_json::Value>| {
        let mut k = crate::Kernel::new();
        let r = send(
            &mut k,
            serde_json::json!({"op":"load_stack","packs": packs}),
        );
        assert_eq!(r["type"], "stack_loaded", "{r}");
        let r = send(
            &mut k,
            serde_json::json!({"op":"ship_sums","build": build,"year": 1975}),
        );
        assert_eq!(r["type"], "ship_sums_are", "{r}");
        r["sums"]["needs"]["crew_m3"].as_f64().unwrap()
    };
    let shipped = crew_m3(vec![sheet.clone()]);
    let roomy = crew_m3(vec![
        sheet.clone(),
        changed(
            "base-ships",
            "ship_design",
            "/crew/habitable_m3_per_person",
            50.0,
        ),
    ]);
    assert!((roomy / shipped - 2.0).abs() < 1e-9, "{shipped} {roomy}");

    let mut k = crate::Kernel::new();
    let bad = pack(
        "test.bad-part",
        "palette",
        serde_json::json!({"parts": [{"id": "test.lump", "kind": 7}]}),
    );
    let r = send(&mut k, serde_json::json!({"op":"load_stack","packs":[bad]}));
    assert_eq!(r["type"], "stack_rejected", "{r}");
    let why = r["issues"][0].as_str().unwrap();
    assert!(
        why.contains("palette settings do not read") && why.contains("test.lump"),
        "{why}"
    );
}

/// The pack contract's one fingerprint (section 5): the kernel gives the same
/// `id@version#hex` for a pack it is handed and for that pack once loaded,
/// and it is the manifest's own `fingerprint()`.
#[test]
fn a_pack_s_fingerprint_is_one_string_given_or_loaded() {
    let sheet: serde_json::Value =
        serde_json::from_str(sse_builtin::text("packs/base-reference/pack.json")).unwrap();
    let mut k = crate::Kernel::new();
    let given = send(
        &mut k,
        serde_json::json!({"op": "pack_fingerprint", "packs": [sheet.clone()]}),
    );
    assert_eq!(given["type"], "pack_fingerprints", "{given}");
    let want = sse_pack::PackManifest::from_value(&sheet)
        .unwrap()
        .fingerprint();
    assert_eq!(given["fingerprints"][0], want);
    assert!(want.starts_with("sse.base-reference@") && want.contains('#'));
    let r = send(
        &mut k,
        serde_json::json!({"op": "load_stack", "packs": [sheet]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let loaded = send(&mut k, serde_json::json!({"op": "pack_fingerprint"}));
    assert_eq!(loaded["fingerprints"], serde_json::json!([want]));
}
