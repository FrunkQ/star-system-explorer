//! The catalogued starter systems (packs/base-starters): Alpha Centauri, a
//! nested pair, and Kepler-16, a world round both stars. They enter the way
//! the start sheet's door enters Sol, and the barycentre hierarchy gives the
//! measured periods back (editing design 10A: the fixtures that prove pairs).

use sse_core::math as m;
use std::path::PathBuf;

const DAY: f64 = 86_400.0;
const YR: f64 = 365.25 * DAY;

fn send(k: &mut crate::Kernel, req: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

/// Opens `key` from base-starters at `sys`: stars at star:N in sheet order
/// (the first is the one with no host), other bodies at body:N under the
/// system when their host is a star, else under their host. Degrees become
/// radians; the catalogue's kind goes in as body.kind.
fn open(key: &str, sys: &str) -> (crate::Kernel, Vec<(String, String)>) {
    open_with(&[], key, sys)
}

/// The same with some packs loaded first.
fn open_with(packs: &[&str], key: &str, sys: &str) -> (crate::Kernel, Vec<(String, String)>) {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    let pack: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(root.join("packs/base-starters/pack.json")).unwrap(),
    )
    .unwrap();
    let s = &pack["provides"]["other"]["systems"][key];
    let mut k = crate::Kernel::new();
    if !packs.is_empty() {
        let stack: Vec<serde_json::Value> = packs
            .iter()
            .map(|p| {
                let text = std::fs::read_to_string(root.join(format!("packs/{p}/pack.json")));
                serde_json::from_str(&text.unwrap()).unwrap()
            })
            .collect();
        let r = send(&mut k, serde_json::json!({"op":"load_stack","packs":stack}));
        assert_eq!(r["type"], "stack_loaded", "{r}");
    }
    let u = sys.split('/').next().unwrap().trim_start_matches("u:");
    send(
        &mut k,
        serde_json::json!({"op":"open_universe","id":u,"seed":u}),
    );
    let (mut stars, mut bodies) = (0, 0);
    let mut addr: Vec<(String, String)> = vec![];
    let mut kinds: Vec<(String, String)> = vec![];
    let mut edits = vec![];
    for b in s["bodies"].as_array().unwrap() {
        let id = b["id"].as_str().unwrap().to_string();
        let kind = b["kind"].as_str().unwrap().to_string();
        let host = b["host"].as_str();
        let a = if kind == "star" {
            stars += 1;
            format!("{sys}/star:{}", stars - 1)
        } else {
            let h = host.unwrap();
            let hk = &kinds.iter().find(|(i, _)| i == h).unwrap().1;
            if hk == "star" {
                bodies += 1;
                format!("{sys}/body:{}", bodies - 1)
            } else {
                let ha = &addr.iter().find(|(i, _)| i == h).unwrap().1;
                format!("{ha}/body:0")
            }
        };
        edits.push(serde_json::json!({"address":a,"field":"name","value":b["name"]}));
        edits.push(serde_json::json!({"address":a,"field":"body.kind","value":kind}));
        if let Some(h) = host {
            let ha = &addr.iter().find(|(i, _)| i == h).unwrap().1;
            edits.push(serde_json::json!({"address":a,"field":"orbit.host","value":ha}));
        }
        for (f, v) in b["values"].as_object().unwrap() {
            if f == "system.age_gyr" {
                let s = v["v"].as_f64().unwrap() * 1e9 * YR;
                edits.push(serde_json::json!({"address":sys,"field":"system.age","value":s}));
                continue;
            }
            let Some(x) = v["v"].as_f64() else {
                edits.push(serde_json::json!({"address":a,"field":f,"value":v["v"]}));
                continue;
            };
            let x = if v["unit"] == "deg" {
                x * m::PI / 180.0
            } else {
                x
            };
            edits.push(serde_json::json!({"address":a,"field":f,"value":x}));
        }
        addr.push((id.clone(), a));
        kinds.push((id, kind));
    }
    let r = send(
        &mut k,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,
            "evidence":"catalogued","source":"packs/base-starters","edits":edits}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    (k, addr)
}

fn period_of(k: &mut crate::Kernel, sys: &str, a: &str) -> f64 {
    let r = send(
        k,
        serde_json::json!({"op":"orbits_at","system":sys,"at_s":[0]}),
    );
    let b = r["bodies"]
        .as_array()
        .unwrap()
        .iter()
        .find(|b| b["address"] == a)
        .unwrap_or_else(|| panic!("{a}: {r}"))
        .clone();
    assert_eq!(b["placed"], true, "{b}");
    b["period_s"].as_f64().unwrap()
}

fn at(addr: &[(String, String)], id: &str) -> String {
    addr.iter().find(|(i, _)| i == id).unwrap().1.clone()
}

/// Alpha Centauri: B round A in the measured 79.93 years (both masses);
/// Proxima round the pair (all three masses) in about 550 thousand years,
/// inside the paper's 547 (+66, -40); the system lasts.
#[test]
fn alpha_centauri_is_a_nested_pair() {
    let sys = "u:acen/sys:0";
    let (mut k, addr) = open("alpha_centauri", sys);
    let pb = period_of(&mut k, sys, &at(&addr, "alpha-cen-b")) / YR;
    assert!((pb - 79.929).abs() < 0.05, "B: {pb} yr");
    let pp = period_of(&mut k, sys, &at(&addr, "proxima")) / YR;
    assert!((507e3..613e3).contains(&pp), "Proxima: {pp} yr");
    let r = send(
        &mut k,
        serde_json::json!({"op":"orbit_stability","system":sys,"at_s":0}),
    );
    assert_eq!(r["verdict"], "lasts", "{r}");
    // Remove B, leaving Proxima round A: the preview says so and writes
    // nothing.
    let r = send(
        &mut k,
        serde_json::json!({"op":"preview_tree","system":sys,"at_s":10,"edits":[
            {"op":"withdraw","address":at(&addr, "alpha-cen-b"),"at_s":10,"others":"leave"}
        ]}),
    );
    assert_eq!(r["type"], "tree_previewed", "{r}");
    let after = r["after"]["bodies"].as_array().unwrap();
    assert!(
        !after
            .iter()
            .any(|b| b["address"] == at(&addr, "alpha-cen-b")),
        "{r}"
    );
    let prox = after
        .iter()
        .find(|b| b["address"] == at(&addr, "proxima"))
        .unwrap();
    assert_eq!(prox["host"], at(&addr, "alpha-cen-a"), "{r}");
    let r = send(
        &mut k,
        serde_json::json!({"op":"orbits_at","system":sys,"at_s":[20]}),
    );
    assert!(
        r["bodies"]
            .as_array()
            .unwrap()
            .iter()
            .any(|b| b["address"] == at(&addr, "alpha-cen-b")),
        "the preview wrote nothing: {r}"
    );
}

/// Kepler-16: the pair in 41.08 days, and the planet round both stars in
/// the measured 228.8 days (period from the pair's mass, not star A's
/// alone, which would give 242); the system lasts.
#[test]
fn kepler_16_has_a_world_round_both_stars() {
    let sys = "u:k16/sys:0";
    let (mut k, addr) = open("kepler_16", sys);
    let pb = period_of(&mut k, sys, &at(&addr, "kepler-16-b-star")) / DAY;
    assert!((pb - 41.0792).abs() < 0.02, "pair: {pb} d");
    let pp = period_of(&mut k, sys, &at(&addr, "kepler-16-b")) / DAY;
    assert!((pp - 228.776).abs() < 0.5, "planet: {pp} d");
    assert!(at(&addr, "kepler-16-b").ends_with("/body:0"));
    let r = send(
        &mut k,
        serde_json::json!({"op":"orbit_stability","system":sys,"at_s":0}),
    );
    assert_eq!(r["verdict"], "lasts", "{r}");
    // Outside the nearest lasting orbit round both stars (Holman and
    // Wiegert: 0.646 au for this pair), so read as round the pair.
    assert!(
        r["checks"]
            .as_array()
            .unwrap()
            .iter()
            .any(|c| c["check"] == "binary_both_stars"),
        "{r}"
    );
}

/// Varrow's typed light, size and heat are what the ageing model gives its mass at its age, so Look ahead starts from
/// the star the sky shows: Ixora has its oceans today, loses them only later, and outlives the star's giant days.
#[test]
fn varrow_is_the_star_its_mass_and_age_make() {
    let sys = "u:varrow/sys:0";
    let (mut k, addr) = open_with(
        &["base-reference", "base-physics", "base-time"],
        "varrow",
        sys,
    );
    let spec = send(
        &mut k,
        serde_json::json!({"op":"resolved_system","system":sys}),
    )["spec"]
        .clone();
    let r = send(
        &mut k,
        serde_json::json!({"op":"look_ahead","system":spec,"target_myr":11_000.0}),
    );
    assert_eq!(r["type"], "looked_ahead", "{r}");
    let now = &r["snapshots"][0]["star"];
    let near = |key: &str, typed: f64| {
        let x = now[key].as_f64().unwrap();
        assert!((x / typed - 1.0).abs() < 0.01, "{key}: {x}, typed {typed}");
    };
    near("luminosity", 1.355);
    near("radius_rsun", 1.092);
    near("teff", 5960.0);
    let events = r["events"].as_array().unwrap();
    let ixora = at(&addr, "ixora");
    let of = |kind: &str| {
        events.iter().find(|e| {
            e["kind"] == kind
                && e["subjects"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|a| *a == ixora)
        })
    };
    let lost = of("oceans_lost").expect("a brightening star takes its oceans in the end");
    let age = lost["age_myr"].as_f64().unwrap();
    assert!(age > 4550.0, "oceans lost at {age} Myr: {lost}");
    assert!(of("engulfed").is_none(), "{events:?}");
    // GD2: then the sea, its steam and the air go, in that order, and the last of the air goes in the giant's wind.
    let when = |kind: &str| {
        of(kind).unwrap_or_else(|| panic!("no {kind}"))["age_myr"]
            .as_f64()
            .unwrap()
    };
    let (dry, clear, bare) = (when("seas_dry"), when("steam_lost"), when("air_lost"));
    assert!(
        age < dry && dry < clear && clear < bare,
        "{age} {dry} {clear} {bare}"
    );
    let held: Vec<(f64, serde_json::Value)> = r["snapshots"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| {
            let w = s["worlds"]
                .as_array()
                .unwrap()
                .iter()
                .find(|w| w["address"] == ixora);
            (s["age_myr"].as_f64().unwrap(), w.unwrap().clone())
        })
        .collect();
    assert_eq!(held[0].1["sea_left"], 1.0);
    let end = &held[held.len() - 1].1;
    assert_eq!(
        (&end["sea_left"], &end["air_left"], &end["steam_pa"]),
        (&0.0.into(), &0.0.into(), &0.0.into())
    );
}

/// A world somebody wrote down runs the climate flow with nothing typed in, on
/// what its own climate was read with, and each value says where it came from:
/// what the author stated as stated, what nobody stated as assumed.
#[test]
fn an_authored_world_runs_its_climate_step_by_step() {
    const FLOW: &str = "sse.base.planet-climate";
    let sys = "u:varrow/sys:0";
    let packs = ["base-reference", "base-physics", "base-time"];
    let (mut k, addr) = open_with(&packs, "varrow", sys);
    let world = at(&addr, "ixora");
    let on = serde_json::json!({"system": sys, "body": world});
    let steps = |k: &mut crate::Kernel| {
        let ask = |kind: &str| serde_json::json!({"op": "explain", "flow": FLOW, "inputs": {}, "kind": kind, "world": on});
        let r = send(
            k,
            serde_json::json!({"op": "resolved_system", "system": sys}),
        );
        let row = r["surfaces"]
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["address"] == world.as_str());
        let card = row.unwrap()["t_surface_now_k"].as_f64().unwrap();
        let ground = send(k, ask("planet.surface_temperature"))["explanation"].clone();
        let t = ground["value"]["value"]
            .as_f64()
            .unwrap_or_else(|| panic!("{ground}"));
        assert!(
            (t - card).abs() < 1e-3,
            "{t} K by the steps, {card} K on the card"
        );
        let source = |e: &serde_json::Value, q: &str| {
            let i = e["inputs"]
                .as_array()
                .unwrap()
                .iter()
                .find(|i| i["quantity"] == q);
            let i = i.unwrap_or_else(|| panic!("{q}: {e}"));
            (
                i["source"].as_str().unwrap().to_string(),
                i["value"]["value"].as_f64().unwrap(),
            )
        };
        let light = send(k, ask("planet.insolation"))["explanation"].clone();
        let bare = send(k, ask("planet.equilibrium_temperature"))["explanation"].clone();
        (
            source(&light, "orbit.semi_major_axis").0,
            source(&bare, "planet.bond_albedo"),
            source(&ground, "atmosphere.infrared_optical_depth").0,
        )
    };
    let default = sse_surface::settings().albedo_default;
    let (orbit, albedo, depth) = steps(&mut k);
    assert_eq!((orbit.as_str(), depth.as_str()), ("catalogued", "derived"));
    assert_eq!(albedo, ("assumed".into(), default));

    let r = send(
        &mut k,
        serde_json::json!({"op": "set_authored_batch", "occurred_at_s": 0, "edits": [
            {"address": world, "field": "body.albedo", "value": 0.5},
            {"address": world, "field": "orbit.semi_major_axis", "value": 1.4e11}]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let (orbit, albedo, _) = steps(&mut k);
    assert_eq!(
        (orbit.as_str(), albedo),
        ("authored", ("authored".into(), 0.5))
    );

    // A changed law says what moves there, against what stood before it.
    let less = serde_json::json!({"said": "A cooler ground", "by": "gm", "items": [
        {"make": "block", "form": {
            "id": "local.cooler", "name": "A cooler ground", "formula": "C = 9 * T / 10",
            "letters": {"T": {"name": "the ground's temperature", "kind": "planet.surface_temperature", "unit": "K", "from": {"is": "input"}}},
            "outputs": {"C": {"name": "the ground's temperature", "kind": "planet.surface_temperature", "unit": "K"}},
            "source": {"text": "A test", "url": "https://example.org/", "where": "here"},
            "curious": "Cooler by a tenth.", "science": "A tenth off.",
            "examples": [{"T": 300.0, "C": 270.0, "tolerance": 1e-9}]}},
        {"flow": FLOW, "edits": [
            {"do": "add_node", "id": "cool", "box": "local.cooler"},
            {"do": "wire", "from": "surf.surface", "to": "cool.T"},
            {"do": "publish", "kind": "planet.surface_temperature", "from": "cool.C"}]}]});
    let r = send(
        &mut k,
        serde_json::json!({"op": "try_changes", "draft": less, "inputs": {FLOW: {}}, "world": on}),
    );
    let of = |v: &serde_json::Value| v["kind"] == "planet.surface_temperature";
    let moved = r["values"][0]["values"]
        .as_array()
        .unwrap_or_else(|| panic!("{r}"));
    let t = moved.iter().find(|v| of(v)).unwrap();
    assert!(
        t["after"].as_f64().unwrap() < t["before"].as_f64().unwrap() - 5.0,
        "{t}"
    );
}
