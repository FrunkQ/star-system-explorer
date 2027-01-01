//! R4: the bodies of belts and clouds on the one collapse engine, and the
//! comets that come near their star without anyone picking them.

use serde_json::{json, Value as J};

const SYS: &str = "u:small/sys:1";

fn ask(k: &mut crate::Kernel, req: J) -> J {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

/// A Sun-like system with a giant, grown and adopted.
fn grown() -> crate::Kernel {
    let mut k = crate::Kernel::new();
    let r = ask(
        &mut k,
        json!({"op": "open_universe", "id": "small", "seed": "small"}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");
    let r = ask(
        &mut k,
        json!({"op": "adopt", "formation": {"seed": "kernel-form-107", "system": SYS, "star_pins": {"primary_mass": 1.0}}}),
    );
    assert_eq!(r["type"], "adopted", "{r}");
    k
}

fn clouds(k: &mut crate::Kernel) -> Vec<J> {
    let r = ask(k, json!({"op": "resolved_system", "system": SYS}));
    r["clouds"].as_array().unwrap().clone()
}

fn cloud(k: &mut crate::Kernel, kind: &str) -> String {
    let all = clouds(k);
    (all.iter().find(|c| c["kind"] == kind)).unwrap_or_else(|| panic!("no {kind} in {all:?}"))
        ["address"]
        .as_str()
        .unwrap()
        .to_string()
}

fn belt(k: &mut crate::Kernel, cloud: &str) -> J {
    let r = ask(
        k,
        json!({"op": "belt_members", "system": SYS, "cloud": cloud, "count": 3}),
    );
    assert_eq!(r["type"], "belt_members", "{r}");
    r["belt"].clone()
}

fn near(k: &mut crate::Kernel, at_s: Option<i64>) -> J {
    let mut q = json!({"op": "comets_near", "system": SYS, "most": 5, "ahead_s": 1_000_000_000});
    if let Some(t) = at_s {
        q["at_s"] = t.into();
    }
    let r = ask(k, q);
    assert_eq!(r["type"], "comets_near", "{r}");
    r["near"].clone()
}

/// Nobody has picked it: a shape in a cloud of chance. Named: a body of the
/// system, where it was seen, as it was seen, its mass out of the cloud.
#[test]
fn a_named_body_is_real_and_its_mass_leaves_its_cloud() {
    let mut k = grown();
    let c = cloud(&mut k, "oort");
    let before = belt(&mut k, &c);
    assert_eq!(before["taken_kg"], 0.0);
    let m = before["members"][2].clone();
    let at = m["address"].as_str().unwrap().to_string();
    let events = k.universe().unwrap().chronicle.events().len();
    assert_eq!(belt(&mut k, &c), before, "asking again changes nothing");
    assert_eq!(
        k.universe().unwrap().chronicle.events().len(),
        events,
        "nor is anything stored"
    );

    let r = ask(
        &mut k,
        json!({"op": "rename", "address": at, "at_s": 0, "text": "Tully"}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let all = ask(&mut k, json!({"op": "resolved_system", "system": SYS}));
    let row = &all["facts"][&at];
    let close = |k: &str, want: f64| {
        let x = row[k].as_f64().unwrap_or_else(|| panic!("no {k} in {row}"));
        assert!((x / want - 1.0).abs() < 1e-9, "{k}: {x} {want}");
    };
    close("body.mass", m["mass_kg"].as_f64().unwrap());
    close("body.radius", m["diameter_km"].as_f64().unwrap() * 500.0);
    close("makeup.ice", m["makeup"]["ice"].as_f64().unwrap());
    close(
        "orbit.inclination",
        m["orbit"]["i_deg"].as_f64().unwrap().to_radians(),
    );
    assert!(
        row["orbit.host"].as_str().unwrap().contains("/star:"),
        "{row}"
    );

    let after = belt(&mut k, &c);
    assert_eq!(after["kept"], json!([at]));
    assert_eq!(after["members"][2]["kept"], true);
    assert_eq!(after["mass_kg"], before["mass_kg"]);
    let (taken, whole) = (
        after["taken_kg"].as_f64().unwrap(),
        after["mass_kg"].as_f64().unwrap(),
    );
    assert!((taken / m["mass_kg"].as_f64().unwrap() - 1.0).abs() < 1e-6);
    assert!((after["left_kg"].as_f64().unwrap() + taken - whole).abs() <= 1e-9 * whole);
    // Named again, it is the same body: only its name changes.
    ask(
        &mut k,
        json!({"op": "rename", "address": at, "at_s": 0, "text": "Tully's Rock"}),
    );
    assert_eq!(belt(&mut k, &c)["taken_kg"], after["taken_kg"]);
    // Taken away, its mass goes back to its cloud; picked again, it is the same body.
    ask(&mut k, json!({"op": "withdraw", "address": at, "at_s": 0}));
    assert_eq!(belt(&mut k, &c)["taken_kg"], 0.0);
    let set = json!({"address": at, "field": "name.common", "value": "Tully", "occurred_at_s": 0});
    let r = ask(&mut k, json!({"op": "set_authored", "edit": set}));
    assert_eq!(r["type"], "authored", "{r}");
    assert_eq!(belt(&mut k, &c)["taken_kg"], after["taken_kg"]);
}

/// Real is real: it has a place on any date, so a ship can be sent to it.
#[test]
fn a_kept_body_goes_round_its_star() {
    let mut k = grown();
    let c = cloud(&mut k, "oort");
    let at = format!("{c}/obj:1");
    let r = ask(
        &mut k,
        json!({"op": "keep_thing", "address": at, "reason": "visit"}),
    );
    assert_eq!(r["type"], "thing_kept", "{r}");
    assert_eq!(
        (r["level"].as_str(), r["new"].as_bool()),
        (Some("small-body"), Some(true))
    );
    let r = ask(
        &mut k,
        json!({"op": "orbits_at", "system": SYS, "at_s": [0, 1_000_000_000]}),
    );
    let bodies = r["bodies"].as_array().unwrap_or_else(|| panic!("{r}"));
    let it = bodies
        .iter()
        .find(|b| b["address"] == at.as_str())
        .unwrap_or_else(|| panic!("{r}"));
    assert_eq!(it["placed"], true, "{it}");
    let r = ask(
        &mut k,
        json!({"op": "keep_thing", "address": format!("{c}/obj:nothing"), "reason": "visit"}),
    );
    assert_eq!(r["code"], "no_thing", "{r}");
}

/// Comets are there on the date, the same ones each time, and one that is
/// named stays as it was while the cloud goes on sending others.
#[test]
fn comets_come_by_themselves_and_a_named_one_stays() {
    let mut k = grown();
    let a = near(&mut k, None);
    let comets = a["comets"].as_array().unwrap();
    eprintln!(
        "{}",
        serde_json::to_string_pretty(
            &json!({"supplies": a["supplies"], "within": a["within_m"], "passes": a["passes"]})
        )
        .unwrap()
    );
    for c in comets {
        eprintln!(
            "{} {} km, {:.2} AU, here {}",
            c["address"],
            c["diameter_km"],
            c["distance_m"].as_f64().unwrap() / 1.496e11,
            c["here"]
        );
    }
    assert_eq!(near(&mut k, None), a);
    let mut b = grown();
    assert_eq!(near(&mut b, None), a, "another device says the same");
    let c = comets
        .first()
        .expect("a system like this one has a comet within a lifetime");
    let at = c["address"].as_str().unwrap();
    // Placed among the bodies on record without being one.
    let r = ask(
        &mut k,
        json!({"op": "orbits_at", "system": SYS, "at_s": [a["at_s"]], "also": [{"address": at, "facts": c["facts"]}]}),
    );
    let it = (r["bodies"].as_array().unwrap().iter())
        .find(|b| b["address"] == at)
        .unwrap_or_else(|| panic!("{r}"))
        .clone();
    assert_eq!(it["placed"], true, "{it}");
    // What it looks like, before and after it is made real.
    let date = a["at_s"].as_i64().unwrap();
    let light = |k: &mut crate::Kernel| {
        let r = ask(
            k,
            json!({"op": "comet_light", "system": SYS, "body": at, "at_s": date}),
        );
        assert_eq!(r["type"], "comet_lit", "{r}");
        r["comet"].clone()
    };
    let guest = light(&mut k);
    let dist = |x: &J| {
        let r: Vec<f64> = x["r_m"]
            .as_array()
            .unwrap()
            .iter()
            .map(|v| v.as_f64().unwrap())
            .collect();
        (r[0] * r[0] + r[1] * r[1] + r[2] * r[2]).sqrt()
    };
    let want = c["distance_m"].as_f64().unwrap();
    // Two stars two AU apart: the comet goes round both, and is measured from the brighter.
    let apart = 3.1e11;
    assert!(
        (dist(&guest) - want).abs() < apart,
        "{} {want}",
        dist(&guest)
    );
    let r = ask(
        &mut k,
        json!({"op": "keep_thing", "address": at, "reason": "name"}),
    );
    assert_eq!(r["type"], "thing_kept", "{r}");
    let kept = light(&mut k);
    assert!((dist(&kept) / dist(&guest) - 1.0).abs() < 1e-6);
    assert_eq!(kept["activity"]["active"], guest["activity"]["active"]);
    let again = near(&mut k, None);
    let same = (again["comets"].as_array().unwrap().iter())
        .find(|x| x["address"] == at)
        .unwrap();
    assert_eq!(same["kept"], true);
}

/// A star written by hand, close by, three hundred thousand years ago: a
/// shower of new comets, each saying who sent it. Withdrawn, it never was.
#[test]
fn a_star_written_by_hand_brings_a_shower() {
    let mut k = grown();
    let rate = |x: &J| -> f64 {
        (x["supplies"].as_array().unwrap().iter())
            .filter(|s| s["came"] == "new")
            .map(|s| s["a_century"].as_f64().unwrap())
            .sum()
    };
    let quiet = near(&mut k, None);
    let star = format!("{SYS}/pass:@visitor");
    let at = quiet["at_s"].as_i64().unwrap() - 300_000 * 31_557_600;
    let made = ask(
        &mut k,
        json!({"op": "make_thing", "address": star, "level": "passing-star",
            "facts": {"passing.at": at, "passing.distance": 6e14, "passing.speed": 15000.0, "passing.mass": 2e30}}),
    );
    assert_eq!(made["type"], "thing_kept", "{made}");
    let shower = near(&mut k, None);
    assert!(
        rate(&shower) > 5.0 * rate(&quiet),
        "{} {}",
        rate(&shower),
        rate(&quiet)
    );
    let pass = (shower["passes"].as_array().unwrap().iter())
        .find(|p| p["id"] == star.as_str())
        .unwrap();
    assert_eq!(pass["by_hand"], true);
    let new: Vec<_> = (shower["comets"].as_array().unwrap().iter())
        .filter(|c| c["came"] == "new")
        .collect();
    assert!(!new.is_empty());
    assert!(new.iter().all(|c| c["sent_by"] == star.as_str()), "{new:?}");
    let r = ask(
        &mut k,
        json!({"op": "withdraw", "at_s": 0, "address": star}),
    );
    assert_ne!(r["type"], "error", "{r}");
    assert_eq!(rate(&near(&mut k, None)), rate(&quiet));
}

/// Two stars far apart swing each other about the middle hundreds of times further than a comet comes near either: each
/// comet is lit from where its own star is.
#[test]
fn a_comet_of_a_wide_double_star_is_lit_by_its_own() {
    let mut k = crate::Kernel::new();
    ask(
        &mut k,
        json!({"op": "open_universe", "id": "small", "seed": "small"}),
    );
    let r = ask(
        &mut k,
        json!({"op": "adopt", "formation": {"seed": "harvest", "system": SYS}}),
    );
    assert_eq!(r["type"], "adopted", "{r}");
    let n = near(&mut k, None);
    let comets = n["comets"].as_array().unwrap();
    assert!(!comets.is_empty());
    for c in comets {
        let r = ask(
            &mut k,
            json!({"op": "comet_light", "system": SYS, "body": c["address"], "at_s": n["at_s"]}),
        );
        assert_eq!(r["type"], "comet_lit", "{r}");
        let au = r["comet"]["activity"]["r_au"].as_f64().unwrap();
        let far = c["distance_m"].as_f64().unwrap() / sse_core::sheet::AU;
        assert!((au / far - 1.0).abs() < 0.03, "{au} {far} {c}");
        assert_eq!(r["comet"]["star"], c["facts"]["orbit.host"]);
    }
}

/// Picked by the game master, it is not yet known to the table: they see it
/// on their map once it is spotted, and what it is once it is analysed.
#[test]
fn players_see_a_picked_body_once_it_is_spotted_and_analysed() {
    let mut k = grown();
    let pack = |p: &str| -> J {
        let at = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
        serde_json::from_str(&std::fs::read_to_string(at.join(p)).unwrap()).unwrap()
    };
    let packs = [
        pack("packs/base-reference/pack.json"),
        pack("packs/base-physics/pack.json"),
        pack("packs/base-nav/pack.json"),
        pack("packages/shell/src/documents/kestrel.player-data.pack.json"),
    ];
    let r = ask(&mut k, json!({"op": "load_stack", "packs": packs}));
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let at = format!("{}/obj:1", cloud(&mut k, "oort"));
    let r = ask(
        &mut k,
        json!({"op": "keep_thing", "address": at, "reason": "scan"}),
    );
    assert_eq!(r["type"], "thing_kept", "{r}");
    let seen = |k: &mut crate::Kernel| {
        let r = ask(
            k,
            json!({"op": "scene", "scope": SYS, "audience": "everyone", "at_s": 0}),
        );
        let all = r["scene"]["subjects"]
            .as_array()
            .unwrap_or_else(|| panic!("{r}"));
        (all.iter().find(|x| x["address"] == at.as_str()))
            .map(|x| x["facts"].as_array().unwrap().clone())
    };
    let set = |k: &mut crate::Kernel, to: &str| {
        let r = ask(
            k,
            json!({"op": "set_known", "address": at, "audience": "everyone", "landmark": to, "at_s": 0}),
        );
        assert_eq!(r["type"], "known_set", "{r}");
    };
    let says = |f: &[J], field: &str| {
        f.iter()
            .any(|x| x["field"] == field && (x["value"].is_number() || x["band"].is_array()))
    };
    assert_eq!(seen(&mut k), None, "nobody has found it");
    set(&mut k, "heard_of");
    let spotted = seen(&mut k).expect("on their map");
    assert!(says(&spotted, "orbit.semi_major_axis"), "{spotted:?}");
    for kept_back in ["body.mass", "body.radius", "makeup.ice"] {
        assert!(!says(&spotted, kept_back), "{kept_back}: {spotted:?}");
    }
    set(&mut k, "known");
    let studied = seen(&mut k).expect("still there");
    assert!(
        studied.len() > spotted.len() && says(&studied, "body.radius"),
        "{studied:?}"
    );
    set(&mut k, "gm_only");
    assert_eq!(seen(&mut k), None, "and can be taken back");
}
