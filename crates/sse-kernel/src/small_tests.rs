//! SB2: small bodies through the kernel.

use std::path::PathBuf;

fn root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn send(k: &mut crate::Kernel, req: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

const SYS: &str = "u:small/sys:1";
// Formation seeds are searched, not pinned: each open forms "kernel-form-N"
// from a starting N until the system has what the tests ask about (a belt
// cloud for the plain open, a ring for the ringed one). Rings are rare (two
// systems in 180), so a pinned seed loses its ring whenever the draws move.

/// On a fresh kernel from `fresh` each time, adopt formed systems from
/// `kernel-form-{start}` up until `wanted` holds for the system's clouds;
/// panics if none of `tries` seeds has one.
fn adopt_first(
    fresh: impl Fn() -> crate::Kernel,
    start: u32,
    tries: u32,
    wanted: impl Fn(&[serde_json::Value]) -> bool,
) -> crate::Kernel {
    for n in start..start + tries {
        let mut k = fresh();
        let seed = format!("kernel-form-{n}");
        let r = send(
            &mut k,
            serde_json::json!({"op":"adopt","formation":{"seed":seed,"system":SYS,"star_pins":{"primary_mass":1.0}}}),
        );
        assert_ne!(r["type"], "error", "{r}");
        if wanted(&clouds(&mut k)) {
            return k;
        }
    }
    panic!("no formed system in kernel-form-{start}.. (+{tries}) has what the test needs");
}

fn open() -> crate::Kernel {
    let packs = crate::contract::load_packs(&root().join("tests/fixtures/packs"));
    let sheet: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(root().join("packs/base-reference/pack.json")).unwrap(),
    )
    .unwrap();
    let fresh = || {
        let mut k = crate::Kernel::new();
        let r = send(
            &mut k,
            serde_json::json!({"op":"load_stack","packs":[sheet.clone(), packs["base-physics"].clone()]}),
        );
        assert_eq!(r["type"], "stack_loaded", "{r}");
        send(
            &mut k,
            serde_json::json!({"op":"open_universe","id":"small","seed":"small"}),
        );
        k
    };
    adopt_first(fresh, 100, 60, |cs| cs.iter().any(|c| c["kind"] != "ring"))
}

fn clouds(k: &mut crate::Kernel) -> Vec<serde_json::Value> {
    let r = send(k, serde_json::json!({"op":"resolved_system","system":SYS}));
    r["clouds"].as_array().cloned().unwrap_or_default()
}

#[test]
fn a_belt_member_resolves_the_same_every_time() {
    let mut k = open();
    let cs = clouds(&mut k);
    let belt = cs
        .iter()
        .find(|c| c["kind"] != "ring")
        .expect("the formed system has a cloud round its star");
    let cloud = belt["address"].as_str().unwrap().to_string();
    let member = format!("{cloud}/obj:40");
    let a = send(
        &mut k,
        serde_json::json!({"op":"small_body","system":SYS,"member":member}),
    );
    assert_eq!(a["type"], "small_body_is", "{a}");
    let b = send(
        &mut k,
        serde_json::json!({"op":"small_body","system":SYS,"cloud":cloud,"rank":40}),
    );
    assert_eq!(a, b);
    let body = &a["body"];
    assert_eq!(body["address"], member);
    for f in [
        "mass_kg",
        "radius_m",
        "makeup.metal",
        "makeup.rock",
        "makeup.carbon",
        "makeup.ice",
    ] {
        assert!(body["facts"][f].is_number(), "{f}");
    }
    assert!(body["history"].as_array().is_some_and(|h| !h.is_empty()));
    let bad = send(
        &mut k,
        serde_json::json!({"op":"small_body","system":SYS,"member":format!("{cloud}/obj:0")}),
    );
    assert_eq!(bad["type"], "error");
}

#[test]
fn notables_list_resolves_and_made_bodies_follow_their_pins() {
    let mut k = open();
    let n = send(&mut k, serde_json::json!({"op":"small_body","system":SYS}));
    assert_eq!(n["type"], "small_body_is", "{n}");
    for b in n["notables"].as_array().unwrap() {
        assert_eq!(b["structure"]["kind"], "stripped-core");
        assert!(b["why"].as_str().unwrap().contains("iron core"));
    }
    let addr = format!("{SYS}/small:gm-1");
    let c = send(
        &mut k,
        serde_json::json!({"op":"make_small_body","system":SYS,"address":addr,"kind":"contact-binary","diameter_km":1.0,"a_au":1.5}),
    );
    assert_eq!(c["type"], "small_body_is", "{c}");
    assert_eq!(c["body"]["pair"]["kind"], "contact");
    assert_eq!(c["body"]["figure"]["lobes"].as_array().unwrap().len(), 2);
    assert_eq!(c["body"]["address"], addr);
    let d = c["body"]["diameter_km"].as_f64().unwrap();
    assert!(d > 0.7 && d < 1.4, "{d}");
    let p = send(
        &mut k,
        serde_json::json!({"op":"make_small_body","system":SYS,"address":addr,"kind":"binary-pair","mass_kg":1e12,"a_au":1.5}),
    );
    assert_eq!(p["body"]["pair"]["kind"], "separated", "{p}");
    let comet = send(
        &mut k,
        serde_json::json!({"op":"make_small_body","system":SYS,"address":addr,"kind":"comet-nucleus","diameter_km":4.0,"a_au":3.5,"e":0.7}),
    );
    assert_eq!(comet["type"], "small_body_is", "{comet}");
    // SB4: a comet nucleus at perihelion (3.5 x 0.3 = 1.05 AU) is active, water leading.
    let act = &comet["body"]["activity"];
    assert_eq!(act["active"], true, "{act}");
    assert_eq!(act["dominant"], "h2o", "{act}");
    assert!(act["coma_km"].as_f64().unwrap() > 1e4);
    let bad = send(
        &mut k,
        serde_json::json!({"op":"make_small_body","system":SYS,"address":addr,"kind":"dragon","diameter_km":1.0,"a_au":1.0}),
    );
    assert_eq!(bad["type"], "error");
}

#[test]
fn the_designer_pins_reach_the_body_and_say_what_they_take() {
    let mut k = open();
    let r = send(
        &mut k,
        serde_json::json!({"op":"make_small_body","system":SYS,"address":format!("{SYS}/small:d1"),"kind":"contact-binary","diameter_km":2.0,"a_au":2.5,"structure":"rubble-pile","spin_hours":1.0,"size_ratio":0.7}),
    );
    assert_eq!(r["type"], "small_body_is", "{r}");
    let b = &r["body"];
    assert_eq!(b["structure"]["kind"], "rubble-pile");
    assert_eq!(b["pair"]["kind"], "contact");
    assert!((b["spin_hours"].as_f64().unwrap() - 1.0).abs() < 1e-9);
    let takes = b["takes"]
        .as_array()
        .expect("an implausible spin says what it takes");
    assert!(takes.iter().any(|t| t["about"] == "spin"), "{takes:?}");
    // Bad makeup is a request error, not a refusal of the design.
    let bad = send(
        &mut k,
        serde_json::json!({"op":"make_small_body","system":SYS,"address":format!("{SYS}/small:d2"),"kind":"asteroid","diameter_km":2.0,"a_au":2.5,"makeup":[1.0]}),
    );
    assert_eq!(bad["type"], "error", "{bad}");
}

#[test]
fn a_body_can_be_designed_where_no_formation_ran() {
    let mut k = open();
    let sys = "u:small/sys:2";
    let r = send(
        &mut k,
        serde_json::json!({"op":"make_small_body","system":sys,"address":format!("{sys}/small:c1"),"kind":"comet-nucleus","diameter_km":5.0,"a_au":3.0,"e":0.6}),
    );
    assert_eq!(r["type"], "small_body_is", "{r}");
    assert_eq!(r["body"]["made_from"], "designed");
    assert!(r["body"]["makeup"]["ice"].as_f64().unwrap() > 0.3);
    assert!(
        r["body"]["activity"].is_object(),
        "an icy nucleus says how active it is"
    );
}

#[test]
fn small_shape_gives_any_small_body_its_lump() {
    let mut k = open();
    let sys = "u:small/sys:2";
    let ask = |k: &mut crate::Kernel, a: &str| {
        send(
            k,
            serde_json::json!({"op":"small_shape","system":sys,"address":format!("{sys}/body:{a}"),"diameter_km":22.5,"mass_kg":1.07e16,"spin_hours":7.65}),
        )
    };
    let p = ask(&mut k, "phobos");
    assert_eq!(p["type"], "small_body_is", "{p}");
    let b = &p["body"];
    assert_eq!(b["round"], false);
    assert_eq!(
        b["pair"]["kind"], "single",
        "a known body is never made a pair"
    );
    assert!(b["figure"]["relief"].as_f64().unwrap() > 0.01);
    let ax = b["figure"]["axes_m"].as_array().unwrap();
    assert!(
        ax[2].as_f64().unwrap() / ax[0].as_f64().unwrap() < 0.97,
        "{ax:?}"
    );
    // Phobos's density (1,860) reads as part ice, part rock.
    assert!(b["makeup"]["ice"].as_f64().unwrap() > 0.1);
    // The same address is the same lump; another is another.
    assert_eq!(ask(&mut k, "phobos"), p);
    assert_ne!(ask(&mut k, "deimos")["body"]["figure"], b["figure"]);
    let big = send(
        &mut k,
        serde_json::json!({"op":"small_shape","system":sys,"address":format!("{sys}/body:dwarf"),"diameter_km":1200.0,"ice":0.5}),
    );
    assert_eq!(big["body"]["round"], true, "{big}");
}

/// A formed system with a ring round a world (searched, see `adopt_first`).
fn open_ringed() -> crate::Kernel {
    let packs = crate::contract::load_packs(&root().join("tests/fixtures/packs"));
    let fresh = || {
        let mut k = crate::Kernel::new();
        send(
            &mut k,
            serde_json::json!({"op":"load_stack","packs":[packs["base-physics"].clone()]}),
        );
        send(
            &mut k,
            serde_json::json!({"op":"open_universe","id":"small","seed":"small"}),
        );
        k
    };
    adopt_first(fresh, 100, 400, |cs| cs.iter().any(|c| c["kind"] == "ring"))
}

#[test]
fn a_formed_ring_is_one_ring_with_zones_hung_on_its_world() {
    let mut k = open_ringed();
    let cs = clouds(&mut k);
    let ring = cs.iter().find(|c| c["kind"] == "ring").expect("a ring");
    let world = ring["around_address"]
        .as_str()
        .expect("the ring names its world by address");
    assert!(world.starts_with(SYS), "{world}");
    let cloud = ring["address"].as_str().unwrap();
    let a = send(
        &mut k,
        serde_json::json!({"op":"ring_structure","system":SYS,"cloud":cloud,"samples":256}),
    );
    assert_eq!(a["type"], "ring_structure_is", "{a}");
    let r = &a["ring"];
    let zones = r["zones"].as_array().unwrap();
    assert!(zones.len() >= 2, "{r}");
    // The zones hold the cloud's mass, and the profile is the asked size.
    let sum: f64 = zones.iter().map(|z| z["mass_kg"].as_f64().unwrap()).sum();
    assert!((sum / r["mass_kg"].as_f64().unwrap() - 1.0).abs() < 1e-9);
    assert_eq!(r["profile"]["tau"].as_array().unwrap().len(), 256);
    // The same ask is the same ring; another variant is another ring with the same marks.
    let b = send(
        &mut k,
        serde_json::json!({"op":"ring_structure","system":SYS,"cloud":cloud,"samples":256}),
    );
    assert_eq!(a, b);
    let c = send(
        &mut k,
        serde_json::json!({"op":"ring_structure","system":SYS,"cloud":cloud,"samples":256,"variant":1}),
    );
    assert_eq!(a["ring"]["marks"], c["ring"]["marks"]);
    assert_ne!(a["ring"]["profile"], c["ring"]["profile"]);
}

#[test]
fn a_ring_from_its_stated_inputs_answers_and_a_bad_one_says_why() {
    let mut k = open();
    let ask = serde_json::json!({
        "key": "saturn", "host": {"mass_kg": 5.683e26, "radius_m": 6.0268e7},
        "sculptors": [{"name": "Pan", "a_m": 1.33584e8, "mass_kg": 4.95e15}],
        "ring": {"inner_m": 1.2234e8, "outer_m": 1.3678e8, "zones": [{"name": "A", "inner_m": 1.2234e8, "outer_m": 1.3678e8, "tau": 0.7, "albedo": 0.5}]}
    });
    let a = send(
        &mut k,
        serde_json::json!({"op":"ring_structure","ask":ask,"samples":64}),
    );
    assert_eq!(a["type"], "ring_structure_is", "{a}");
    assert!(a["ring"]["marks"]
        .as_array()
        .unwrap()
        .iter()
        .any(|m| m["kind"] == "gap"));
    let bad = send(
        &mut k,
        serde_json::json!({"op":"ring_structure","ask":{"key":"x","host":{"mass_kg":0.0,"radius_m":1.0},"ring":{"inner_m":1.0,"outer_m":2.0}}}),
    );
    assert_eq!(bad["type"], "error", "{bad}");
    let neither = send(&mut k, serde_json::json!({"op":"ring_structure"}));
    assert_eq!(neither["code"], "bad_request", "{neither}");
}

/// Icy moons yield as ice once ice fills most of their volume (Handy 1994
/// on the weak phase), and a body big enough to go round has closed its pores:
/// Enceladus (504 km, 1,610 kg/m^3) and Miranda (472 km, 1,200) are round,
/// as Cassini and Voyager saw, and so is Mimas (396 km, 1,150), right at the
/// line; Hyperion (270 km) keeps a lumpy figure; rocky Vesta (525 km) is not
/// round either. Proteus (420 km at Neptune) is as far off round as Mimas
/// (c/a 0.92 both) and comes out round: colder ice is stronger
/// (Slyuta and Voropaev 1997), which the rule does not yet weigh (fudge SB-round-mix).
#[test]
fn icy_moons_go_round_by_the_volume_of_their_ice() {
    let mut k = open();
    let sys = "u:small/sys:2";
    let mut ask = |name: &str, d_km: f64, rho: f64| {
        let mass = rho * sse_core::math::PI / 6.0 * sse_core::math::pow(d_km * 1000.0, 3.0);
        let r = send(
            &mut k,
            serde_json::json!({"op":"small_shape","system":sys,"address":format!("{sys}/body:{name}"),"diameter_km":d_km,"mass_kg":mass}),
        );
        assert_eq!(r["type"], "small_body_is", "{r}");
        r["body"]["round"].as_bool().unwrap()
    };
    assert!(ask("enceladus", 504.2, 1609.0), "Enceladus is round");
    assert!(ask("miranda", 471.6, 1200.0), "Miranda is round");
    assert!(!ask("hyperion", 270.0, 544.0), "Hyperion is a lump");
    assert!(ask("mimas", 396.4, 1150.0), "Mimas is round");
    assert!(!ask("vesta", 525.4, 3456.0), "Vesta is not round");
}

/// BX6: a companion star's own disc leaves its own belts, and every cloud
/// `resolved_system` lists resolves through `small_body`, a companion's too.
#[test]
fn a_companions_belt_member_resolves() {
    let mut k = open();
    let mut found = None;
    for n in 100..160 {
        let sys = format!("u:small/sys:{n}");
        let r = send(
            &mut k,
            serde_json::json!({"op":"adopt","formation":{"seed":format!("kernel-form-{n}"),"system":sys,"star_pins":{"primary_mass":1.0}}}),
        );
        assert_ne!(r["type"], "error", "{r}");
        let r = send(
            &mut k,
            serde_json::json!({"op":"resolved_system","system":sys}),
        );
        let cs = r["clouds"].as_array().cloned().unwrap_or_default();
        if let Some(c) = cs.iter().find(|c| {
            c["address"].as_str().is_some_and(|a| a.contains("/star:")) && c["kind"] != "ring"
        }) {
            found = Some((
                sys.clone(),
                cs.clone(),
                c["address"].as_str().unwrap().to_string(),
            ));
            break;
        }
    }
    let (sys, cs, cloud) = found.expect("a seed with a companion's own belt");
    for c in &cs {
        let a = c["address"].as_str().unwrap();
        let r = send(
            &mut k,
            serde_json::json!({"op":"small_body","system":sys,"cloud":a,"rank":1}),
        );
        assert_eq!(r["type"], "small_body_is", "{sys}, {a}: {r}");
    }
    let member = format!("{cloud}/obj:40");
    let r = send(
        &mut k,
        serde_json::json!({"op":"small_body","system":sys,"member":member}),
    );
    assert_eq!(r["body"]["address"], member, "{r}");
}
