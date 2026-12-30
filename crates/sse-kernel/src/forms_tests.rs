//! MG1: megastructures by the catalogued Sun's worlds, against figures from
//! outside the code.

use crate::sol_tests::{open_sol, send, SOL};
use serde_json::{json, Value as J};
use sse_core::math as m;

fn world(k: &mut crate::Kernel, name: &str) -> String {
    let r = send(k, json!({"op":"resolved_system","system":SOL}));
    let facts = r["facts"].as_object().expect("facts");
    facts
        .iter()
        .find(|(_, v)| v["name"] == name)
        .unwrap_or_else(|| panic!("no {name}"))
        .0
        .clone()
}

fn put(k: &mut crate::Kernel, at: &str, name: &str, form: &J) -> String {
    let r = send(
        k,
        json!({"op":"create","under":at,"name":name,"at_s":0,
            "design":{"id":"form","kind":"construct","label":name,"made":{"form":form}}}),
    );
    assert_eq!(r["type"], "created", "{r}");
    r["address"].as_str().unwrap().to_string()
}

fn forms(k: &mut crate::Kernel) -> Vec<J> {
    let r = send(k, json!({"op":"built_forms","system":SOL}));
    assert_eq!(r["type"], "built_forms_are", "{r}");
    r["forms"].as_array().unwrap().clone()
}

fn tried(k: &mut crate::Kernel, at: &str, form: J) -> J {
    let r = send(
        k,
        json!({"op":"built_forms","system":SOL,"try_at":at,"try_form":form}),
    );
    assert_eq!(r["type"], "built_forms_are", "{r}");
    r["tried"].clone()
}

/// The world's climate as the panel reads it.
fn climate(k: &mut crate::Kernel, at: &str) -> J {
    let r = send(
        k,
        json!({"op":"survey_surface","system":SOL,"body":at,"quick":true,"limit":1}),
    );
    assert_eq!(r["type"], "surface_surveyed", "{r}");
    r["survey"]["climate"].clone()
}

/// How warm the world's card says it is.
fn warmth(k: &mut crate::Kernel, name: &str) -> J {
    crate::sol_tests::world(k, name)["t_surface_now_k"].clone()
}

fn near(got: &J, want: f64, share: f64) {
    let x = got.as_f64().unwrap_or(f64::NAN);
    assert!((x / want - 1.0).abs() < share, "{x} is not {want}");
}

#[test]
fn an_elevator_hangs_where_a_day_long_orbit_is() {
    let mut k = open_sol(&[]);
    let earth = world(&mut k, "Earth");
    let e = tried(&mut k, &earth, json!({"type":"space-elevator"}));
    // The geostationary height, 35,786 km over the equator (ours is over the
    // mean radius), and Earth's 48.5 MJ/kg well under the taper allowed.
    near(&e["figures"]["balance_height_m"], 3.579e7, 0.002);
    near(
        &e["figures"]["strength_need_j_kg"],
        48.5e6 * 1.5 / 4.60517,
        0.01,
    );
    // Steel will not do; something on the ladder will.
    assert!(
        e["strength"]["needs"]["v"].as_f64().unwrap() > 15.0e6,
        "{e}"
    );
    let mars = world(&mut k, "Mars");
    let m = tried(&mut k, &mars, json!({"type":"space-elevator"}));
    near(&m["figures"]["balance_height_m"], 1.704e7, 0.003);
    assert!(
        m["figures"]["strength_need_j_kg"].as_f64() < e["figures"]["strength_need_j_kg"].as_f64()
    );
    // The Moon keeps one face to the Earth: its cable hangs through the point
    // between them. Venus turns too slowly for any.
    let moon = world(&mut k, "Moon");
    let l = tried(&mut k, &moon, json!({"type":"space-elevator"}));
    assert_eq!(l["figures"]["faces_host"], 1.0, "{l}");
    near(&l["figures"]["balance_height_m"], 6.0e7, 0.08);
    let venus = world(&mut k, "Venus");
    let v = tried(&mut k, &venus, json!({"type":"space-elevator"}));
    assert!(
        v["problems"][0]
            .as_str()
            .unwrap()
            .contains("turns too slowly"),
        "{v}"
    );
}

#[test]
fn a_ringworld_spins_for_its_weight_and_no_material_holds_it() {
    let mut k = open_sol(&[]);
    let sun = world(&mut k, "Sun");
    let au = 1.495978707e11;
    let r = tried(
        &mut k,
        &sun,
        json!({"type":"ringworld","settings":{"radius_m":au,"squares":0}}),
    );
    // At 1 AU and one gravity: 1,211 km/s at the rim and nine days round.
    near(&r["figures"]["rim_speed_m_s"], 1.2112e6, 0.001);
    near(&r["figures"]["turn_s"], 7.760e5, 0.002);
    near(&r["figures"]["noon_w_m2"], 1361.0, 0.01);
    assert!(
        r["strength"].is_object() && r["strength"]["needs"].is_null(),
        "{r}"
    );
    let d = tried(&mut k, &sun, json!({"type":"ringworld"}));
    // Its nights take what the panels stop.
    let f = &d["figures"];
    near(
        &f["mean_w_m2"],
        f["noon_w_m2"].as_f64().unwrap() * 0.4,
        1e-9,
    );
    let day_h = f["day_s"].as_f64().unwrap() / 3600.0;
    assert!((15.0..60.0).contains(&day_h), "{day_h} h");
    // A star's thing by a world is said, not drawn.
    let earth = world(&mut k, "Earth");
    let e = tried(&mut k, &earth, json!({"type":"ringworld"}));
    assert!(e["parts"].as_array().unwrap().is_empty() && !e["problems"].is_null());
}

#[test]
fn a_mirror_warms_mars_and_its_climate_says_so() {
    let mut k = open_sol(&[]);
    let mars = world(&mut k, "Mars");
    let light = |c: &J| c["sunlight"]["arriving_w_m2"].as_f64().expect("sunlight");
    let t0 = warmth(&mut k, "Mars").as_f64().unwrap();
    let f0 = light(&climate(&mut k, &mars));
    // One mirror as wide as Mars, close behind it, all it catches landing.
    let form =
        json!({"type":"soletta","settings":{"radius_m":1.5e6,"distance_m":2.0e7,"reflects":1.0}});
    let at = put(&mut k, &mars, "Second Dawn", &form);
    let after = climate(&mut k, &mars);
    let t1 = warmth(&mut k, "Mars");
    // Mars's radius is 3,389.5 km: its light rises by (1500/3389.5)².
    let share = m::pow(1.5e6 / 3.3895e6, 2.0);
    near(&light(&after).into(), f0 * (1.0 + share), 1e-4);
    near(&t1, t0 * m::pow(1.0 + share, 0.25), 1e-4);
    assert_eq!(after["built"][0]["label"], "Second Dawn");
    let why = after["why"].to_string();
    assert!(why.contains("Second Dawn sends"), "{why}");
    let f = forms(&mut k);
    assert_eq!(f.len(), 1);
    assert_eq!(f[0]["address"], at.as_str());
    near(&f[0]["worlds"][0]["without_k"], t0, 1e-9);
    near(&f[0]["worlds"][0]["with_k"], t1.as_f64().unwrap(), 1e-9);
    // Gone with the mirror.
    let r = send(&mut k, json!({"op":"retire","address":at,"at_s":1}));
    assert_eq!(r["type"], "retired", "{r}");
    near(&warmth(&mut k, "Mars"), t0, 1e-12);
}

#[test]
fn a_far_shade_throws_a_soft_shadow() {
    // Angel 2006: a sheet at the Earth's L1 throws a shadow wider than the
    // Earth, because the Sun is half a degree across, so its middle is not
    // full dark. A sheet of 1,000 km there covers (1000/6963)² of the Sun
    // seen from every point well inside.
    let blur: f64 = 1.5e9 * 6.957e8 / 1.496e11;
    let got = sse_nav::forms::sheet_share(6.371e6, 1.0e6, 1.5e9, 6.957e8 / 1.496e11);
    let full = m::pow(1.0e6 / blur, 2.0);
    assert!(got > 0.93 * full && got <= full, "{got} of {full}");
    // Close in, the plain ratio of the two discs.
    let near_in = sse_nav::forms::sheet_share(6.371e6, 1.0e6, 0.0, 0.00465);
    assert!((near_in - m::pow(1.0 / 6.371, 2.0)).abs() < 1e-9);
    // What a mirror throws lands somewhere: far off, the same light spread
    // over the star's image.
    let far = sse_nav::forms::sheet_share(6.371e6, 1.0e6, 1.5e10, 6.957e8 / 1.496e11);
    let image = m::pow(1.0e6 / (10.0 * blur), 2.0);
    assert!((far / image - 1.0).abs() < 0.02, "{far} {image}");
}

#[test]
fn a_world_is_made_the_warmth_asked() {
    let mut k = open_sol(&[]);
    let mars = world(&mut k, "Mars");
    let r = send(&mut k, json!({"op":"warm_to","world":mars,"t_k":288.0}));
    assert_eq!(r["type"], "warmed_to", "{r}");
    assert_eq!(r["form"]["type"], "soletta", "{r}");
    near(&r["gives_k"], 288.0, 1e-4);
    let at = put(&mut k, &mars, "Second Dawn", &r["form"]);
    near(&warmth(&mut k, "Mars"), 288.0, 1e-4);
    // Asked again it is that warm already, and resized in its own place it
    // comes out the same.
    let again = send(&mut k, json!({"op":"warm_to","world":mars,"t_k":288.0}));
    assert!(
        again["form"].is_null() && again["why"].is_string(),
        "{again}"
    );
    let same = send(
        &mut k,
        json!({"op":"warm_to","world":mars,"t_k":288.0,"instead_of":at}),
    );
    assert_eq!(same["form"], r["form"]);
    // Venus under a shade, and past what a shade or a mirror can do.
    let venus = world(&mut k, "Venus");
    let v = send(&mut k, json!({"op":"warm_to","world":venus,"t_k":600.0}));
    assert_eq!(v["form"]["type"], "sunshade", "{v}");
    near(&v["gives_k"], 600.0, 1e-4);
    let hot = send(&mut k, json!({"op":"warm_to","world":mars,"t_k":3000.0}));
    assert!(
        hot["form"].is_null() && hot["why"].as_str().unwrap().contains("mirrors"),
        "{hot}"
    );
    // Jupiter's own heat keeps it from going cold.
    let jupiter = world(&mut k, "Jupiter");
    let j = send(&mut k, json!({"op":"warm_to","world":jupiter,"t_k":40.0}));
    assert!(j["form"].is_null() && j["why"].is_string(), "{j}");
}

#[test]
fn a_mirror_leaves_the_ages_before_it_alone() {
    let mut k = open_sol(&[]);
    let mars = world(&mut k, "Mars");
    let s = sse_surface::settings();
    let body = |k: &mut crate::Kernel| {
        let w = k.worlds_for_tests(SOL);
        w.into_iter()
            .find(|b| b.address.to_string() == mars)
            .unwrap()
    };
    let bare = body(&mut k);
    put(&mut k, &mars, "Second Dawn", &json!({"type":"soletta"}));
    let lit = body(&mut k);
    assert!(bare.built.is_empty() && lit.built.len() == 1);
    let then = lit.age_gyr * 0.5;
    let t = |b: &sse_surface::Body, t| sse_surface::t_surface_at(&s, b, t);
    assert_eq!(t(&bare, then).to_bits(), t(&lit, then).to_bits());
    assert!(t(&lit, lit.age_gyr) > t(&bare, bare.age_gyr) + 1.0);
}

/// One of each: what it stands by, a figure of it that tells, the figure a
/// setting is changed to, and the block that figure comes out of.
struct Row {
    kind: &'static str,
    host: &'static str,
    /// A figure from outside the code, where it stands as shipped.
    tells: &'static str,
    is: f64,
    set: (&'static str, f64),
    block: &'static str,
    /// It changes the light on Mars.
    lights: bool,
}

/// 13.8 thousand million years from the start, s.
const NOW: i64 = 435_500_000_000_000_000;
const AU: f64 = 1.495_978_707e11;

fn rows() -> [Row; 12] {
    let row = |kind, host, tells, is, set, block, lights| Row {
        kind,
        host,
        tells,
        is,
        set,
        block,
        lights,
    };
    [
        // 48.5 MJ/kg to the still point, half as much again, over ln 100.
        row(
            "space-elevator",
            "Earth",
            "/figures/strength_need_j_kg",
            1.5797e7,
            ("safety", 3.0),
            "sse.station.cable_strength",
            false,
        ),
        // At twice the Earth's radius its pull is a quarter: the rim goes at
        // √((9.807 + 2.455) × 12,742 km) = 12.50 km/s.
        row(
            "planetary-torus",
            "Earth",
            "/figures/rim_speed_m_s",
            1.2500e4,
            ("gravity_g", 0.3),
            "sse.built.ring_pull",
            false,
        ),
        // Two fifths of the light at 1.2 AU: 1361 / 1.44 × 0.4.
        row(
            "ringworld",
            "Sun",
            "/figures/mean_w_m2",
            378.1,
            ("night_share", 0.2),
            "sse.built.floor_light",
            true,
        ),
        // A quarter of the Sun's 3.828e26 W.
        row(
            "dyson-sphere",
            "Sun",
            "/figures/power_w",
            9.57e25,
            ("cover", 0.5),
            "sse.built.starlight_caught",
            true,
        ),
        row(
            "dyson-swarm",
            "Sun",
            "/figures/power_w",
            2.871e25,
            ("sent_away", 1.0),
            "sse.built.starlight_caught",
            true,
        ),
        row(
            "energy-collector",
            "Sun",
            "/figures/power_w",
            4.785e24,
            ("cover", 0.2),
            "sse.built.starlight_caught",
            true,
        ),
        // G × 1e18 kg / (80 km)².
        row(
            "battle-station",
            "Earth",
            "/figures/gravity_m_s2",
            0.010_429,
            ("mass_kg", 5.0e18),
            "sse.planet.surface_gravity",
            false,
        ),
        // Mars's own radius times 0.3, reflecting nine tenths.
        row(
            "soletta",
            "Mars",
            "/adds",
            0.081,
            ("count", 3.0),
            "sse.built.light_sent",
            true,
        ),
        // The same width at the point where the pulls balance, 1.08 million km
        // off: 0.09, less the 5 % its blurred shadow spills past the edge.
        row(
            "sunshade",
            "Mars",
            "/takes",
            0.0857,
            ("stops", 0.5),
            "sse.built.light_stopped",
            true,
        ),
        // A cap of a right angle at half an AU: 2π r². Its push is the
        // stellar engines' chain.
        row(
            "shkadov-thruster",
            "Sun",
            "/docks/0/felt_m_s2",
            0.023_72,
            ("radius_m", AU),
            "sse.built.let_go/f",
            false,
        ),
        row(
            "caplan-thruster",
            "Sun",
            "/figures/power_w",
            9.57e24,
            ("cover", 0.4),
            "sse.built.starlight_caught",
            true,
        ),
        // One gravity from the Sun inside, and 4πG × 1,000 t/m² of its own.
        row(
            "birch-planet",
            "Sun",
            "/figures/gravity_m_s2",
            9.8075,
            ("load_kg_m2", 1.0e9),
            "sse.planet.surface_gravity",
            true,
        ),
    ]
}

fn load(k: &mut crate::Kernel, items: &[J]) {
    let mut packs: Vec<J> = ["base-reference", "base-physics"]
        .iter()
        .map(|p| {
            let at = crate::sol_tests::root().join(format!("packs/{p}/pack.json"));
            serde_json::from_str(&std::fs::read_to_string(at).unwrap()).unwrap()
        })
        .collect();
    if !items.is_empty() {
        // The first try names each figure the edit moves off its check; the GM
        // says yes to each, and the second applies.
        let ask = |items: &[J]| json!({"op": "try_changes", "draft": {"said": "Mine", "by": "gm", "items": items}});
        let r = send(k, ask(items));
        let mut items = items.to_vec();
        let checks = r["sets"][0]["checks"].as_array().unwrap();
        items.extend(checks.iter().map(|c| c["departs"].clone()));
        let r = send(k, ask(&items));
        assert_eq!(r["ok"], true, "{}", r["sets"]);
        packs.push(r["pack"].clone());
    }
    let r = send(k, json!({"op": "load_stack", "packs": packs}));
    assert_eq!(r["type"], "stack_loaded", "{r}");
}

/// The edit a GM makes in the block editor: `block` made to give twice what
/// it gave, in its first output or the one named after the stroke.
fn doubled(k: &mut crate::Kernel, block: &str) -> Vec<J> {
    let (block, letter) = block.split_once('/').unwrap_or((block, ""));
    let r = send(k, json!({"op": "form_of_block", "block": block}));
    let mut f = r["form"].clone();
    let name = format!(
        "local.{}",
        block.rsplit('.').next().unwrap().replace('_', "-")
    );
    f["id"] = json!(name);
    let text = f["formula"]
        .as_str()
        .unwrap_or_else(|| panic!("{r}"))
        .to_string();
    let first = text
        .lines()
        .filter_map(|l| l.split(" = ").next())
        .find(|l| f["outputs"].get(*l).is_some() && (letter.is_empty() || *l == letter))
        .unwrap()
        .to_string();
    let lines: Vec<String> = text
        .lines()
        .map(|l| match l.strip_prefix(&format!("{first} = ")) {
            Some(x) => format!("{first} = 2 * ({x})"),
            None => l.to_string(),
        })
        .collect();
    f["formula"] = json!(lines.join("\n"));
    for e in f["examples"].as_array_mut().unwrap() {
        e[&first] = json!(e[&first].as_f64().unwrap() * 2.0);
    }
    vec![
        json!({"make": "block", "form": f}),
        json!({"fill": block, "with": {"box": name}}),
    ]
}

fn design(form: &J) -> J {
    json!({"form": form})
}

fn change(k: &mut crate::Kernel, at: &str, form: &J, s: i64) {
    let r = send(
        k,
        json!({"op":"set_authored","edit":{"address":at,"field":"construct.design",
            "value":design(form),"occurred_at_s":s}}),
    );
    assert_eq!(r["type"], "authored", "{r}");
}

/// Every structure SSE3 had, and the sunshade: put where it stands, a setting
/// changed, its block edited, switched off, told to wait for a date and for a
/// condition, and taken away; what it is and the world it lights follow each
/// time.
fn follows(row: &Row) {
    let kind = row.kind;
    let mut k = open_sol(&[]);
    let host = world(&mut k, row.host);
    let mars = |k: &mut crate::Kernel| warmth(k, "Mars").as_f64().unwrap();
    let bare = mars(&mut k);
    let one = |k: &mut crate::Kernel| forms(k).pop().unwrap_or(J::Null);
    let tell = |v: &J| {
        v.pointer(row.tells)
            .and_then(J::as_f64)
            .unwrap_or_else(|| panic!("{kind} {}: {v}", row.tells))
    };
    // Put there. A Birch planet left to itself moves its floor to where the
    // weight is one gravity, so its own is held to see the weight move.
    let held = match kind {
        "birch-planet" => json!({"radius_m": 3.6788e9}),
        _ => json!({}),
    };
    let form = json!({"type": kind, "settings": held});
    let at = put(&mut k, &host, "The Work", &form);
    let v0 = one(&mut k);
    near(&json!(tell(&v0)), row.is, 0.004);
    assert!(
        v0["stopped"].is_null() && v0["problems"].is_null(),
        "{kind}: {v0}"
    );
    assert!(
        !v0["chains"].as_array().unwrap().is_empty() && !v0["parts"].as_array().unwrap().is_empty()
    );
    let lit = mars(&mut k);
    let moved = |t: f64| (t - bare).abs() > 1e-3;
    // One that uses its power at home gives all of it back as heat, and a
    // whole shell inside a world's orbit shines all the star's light on.
    let same = matches!(kind, "dyson-swarm" | "birch-planet");
    assert_eq!(moved(lit), row.lights && !same, "{kind}: {bare} {lit}");
    // A setting.
    let mut set = form.clone();
    set["settings"][row.set.0] = json!(row.set.1);
    change(&mut k, &at, &set, 1);
    let v1 = one(&mut k);
    assert_ne!(tell(&v0) + v0["worlds"].to_string().len() as f64, 0.0);
    assert!(
        tell(&v1) != tell(&v0) || v1["worlds"] != v0["worlds"],
        "{kind}: {v1}"
    );
    if row.lights && kind != "ringworld" && kind != "birch-planet" {
        assert_ne!(mars(&mut k), lit, "{kind} does not follow its setting");
    }
    change(&mut k, &at, &form, 2);
    assert_eq!(one(&mut k), v0, "{kind} set back");
    // Its block, edited, and put back.
    let edit = doubled(&mut k, row.block);
    load(&mut k, &edit);
    let v2 = one(&mut k);
    assert!(
        (tell(&v2) / tell(&v0) - 1.0).abs() > 0.05,
        "{kind} does not follow {}",
        row.block
    );
    load(&mut k, &[]);
    assert_eq!(one(&mut k), v0, "{kind} with its own block again");
    // What it does stops with `runs`; what it is stays.
    let runs = |r: J| json!({"type": kind, "settings": held, "runs": r});
    let cold = json!({"if": "range", "field": "body.mass", "below": 1.0});
    for (r, says) in [
        (json!({"off": true}), "switched off"),
        (json!({"when": cold}), "waiting"),
        (json!({"when": "nonsense"}), "cannot be read"),
    ] {
        change(&mut k, &at, &runs(r), 3);
        let v = one(&mut k);
        assert!(v["stopped"].as_str().unwrap().contains(says), "{kind}: {v}");
        assert!(!v["parts"].as_array().unwrap().is_empty());
        assert_eq!(v["worlds"], json!([]), "{kind}");
        assert_eq!(mars(&mut k), bare, "{kind} stopped");
    }
    // A condition that holds, and a date: before it nothing, after it all.
    let heavy = json!({"if": "range", "field": "body.mass", "above": 1.0});
    change(
        &mut k,
        &at,
        &runs(
            json!({"when": heavy, "from_s": (NOW + 1000).to_string(), "to_s": (NOW + 2000).to_string()}),
        ),
        4,
    );
    let on = |k: &mut crate::Kernel, t: i64| {
        let r = send(k, json!({"op":"built_forms","system":SOL,"at_s":NOW + t}));
        r["forms"][0]["stopped"].is_null()
    };
    assert_eq!(
        [10, 999, 1000, 1999, 2000].map(|t| on(&mut k, t)),
        [false, false, true, true, false]
    );
    // Taken away as if it had never been.
    let r = send(
        &mut k,
        json!({"op":"withdraw","address":at,"at_s":0,"others":"take"}),
    );
    assert_ne!(r["type"], "error", "{r}");
    assert!(forms(&mut k).is_empty());
    assert_eq!(mars(&mut k), bare);
}

macro_rules! each_follows {
    ($($name:ident $i:expr),*) => {$(
        #[test]
        fn $name() {
            follows(&rows()[$i]);
        }
    )*};
}
each_follows!(
    a_space_elevator_follows 0,
    an_orbital_ring_follows 1,
    a_ringworld_follows 2,
    a_dyson_sphere_follows 3,
    a_dyson_swarm_follows 4,
    an_energy_collector_follows 5,
    a_battle_station_follows 6,
    a_soletta_follows 7,
    a_sunshade_follows 8,
    a_star_sail_follows 9,
    a_star_tug_follows 10,
    a_birch_planet_follows 11
);

#[test]
fn a_shell_darkens_what_is_beyond_it_and_warms_what_is_inside() {
    let mut k = open_sol(&[]);
    let sun = world(&mut k, "Sun");
    // At 2 AU, closed, using all it makes at home.
    let r = 2.0 * AU;
    let form = json!({"type":"dyson-sphere","settings":{"radius_m":r,"sent_away":0.0}});
    let v = tried(&mut k, &sun, form);
    let of = |name: &str| {
        let all = v["worlds"].as_array().unwrap();
        all.iter().find(|w| w["label"] == name).unwrap().clone()
    };
    // 394 K at 1 AU (Dyson 1960), so 278 K at 2.
    near(&v["figures"]["runs_at_k"], 393.6 / 2f64.sqrt(), 0.003);
    let jupiter = of("Jupiter");
    assert_eq!(
        [&jupiter["takes"], &jupiter["glows"]],
        [&json!(1.0), &json!(1.0)]
    );
    near(
        &jupiter["with_k"],
        jupiter["without_k"].as_f64().unwrap(),
        1e-9,
    );
    // Inside, Mars keeps the Sun and gets L / π R² more: 1361 W/m² on 586.
    let mars = of("Mars");
    assert_eq!(mars["takes"], 0.0);
    near(&mars["glows"], 1361.0 / 586.2, 0.02);
    // With its power beamed away the worlds beyond lose that much.
    let form =
        json!({"type":"dyson-sphere","settings":{"radius_m":r,"efficiency":0.5,"sent_away":1.0}});
    let v = tried(&mut k, &sun, form);
    let j = v["worlds"]
        .as_array()
        .unwrap()
        .iter()
        .find(|w| w["label"] == "Pluto")
        .unwrap()
        .clone();
    near(
        &j["with_k"],
        j["without_k"].as_f64().unwrap() * m::pow(0.5, 0.25),
        1e-6,
    );
}

/// A world left with no light at all is still read, life and air and ground:
/// a ringworld left open in True stopped the kernel there (30 Dec 2026).
#[test]
fn worlds_in_the_dark_are_still_read() {
    for (form, names) in [
        (json!({"type":"ringworld"}), ["Earth", "Mars", "Titan"]),
        (json!({"type":"dyson-sphere"}), ["Mars", "Titan", "Triton"]),
    ] {
        let mut k = open_sol(&[]);
        let sun = world(&mut k, "Sun");
        put(&mut k, &sun, "The Dark", &form);
        for name in names {
            let at = world(&mut k, name);
            let r = send(&mut k, json!({"op":"life_view","body":at}));
            assert_eq!(r["type"], "life_viewed", "{form} {name}: {r}");
        }
    }
}

#[test]
fn letting_go_of_an_elevator_does_what_the_sums_say() {
    let mut k = open_sol(&[]);
    let earth = world(&mut k, "Earth");
    let v = tried(&mut k, &earth, json!({"type":"space-elevator"}));
    let docks = v["docks"].as_array().unwrap();
    let ends: Vec<_> = docks
        .iter()
        .map(|d| (d["id"].as_str().unwrap(), d["then"].as_str().unwrap()))
        .collect();
    assert_eq!(
        ends,
        [
            ("ground", "ground"),
            ("low", "falls"),
            ("middle", "falls"),
            ("still", "stays"),
            ("end", "leaves")
        ]
    );
    let of = |id: &str| docks.iter().find(|d| d["id"] == id).unwrap();
    // Weight at the ground is the Earth's less its turning; none at the still point.
    near(&of("ground")["felt_m_s2"], 9.786, 0.002);
    assert!(of("still")["felt_m_s2"].as_f64().unwrap().abs() < 1e-6);
    near(&of("still")["along_m_s"], 3074.7, 0.001);
    // Past the cube root of two of the still distance nothing comes back.
    near(
        &v["figures"]["throws_clear_m"],
        4.2164e7 * m::cbrt(2.0) - 6.371e6,
        0.002,
    );
    // A shorter one ends where a load let go goes high and comes back.
    let v = tried(
        &mut k,
        &earth,
        json!({"type":"space-elevator","settings":{"reach":1.2}}),
    );
    let end = v["docks"].as_array().unwrap().last().unwrap().clone();
    assert_eq!(end["then"], "higher", "{end}");
    assert!(end["high_m"].as_f64().unwrap() > end["at_m"].as_f64().unwrap());
}

/// A craft of the campaign's, parked round the Earth.
fn craft(k: &mut crate::Kernel, earth: &str) -> String {
    let r = send(
        k,
        json!({"op":"create","under":earth,"name":"Tern","at_s":0,
            "design":{"id":"tern","kind":"construct","label":"Tern","made":{"parts":[]}}}),
    );
    assert_eq!(r["type"], "created", "{r}");
    let a = r["address"].as_str().unwrap().to_string();
    let piece = json!({"from_s":NOW,"mark":"authored","state":{"kind":"orbit","around":earth,
        "elements":{"a_m":7.0e6,"e":0.0,"i_deg":0.0,"node_deg":0.0,"epoch_s":NOW}}});
    let r = send(
        k,
        json!({"op":"log_flight","construct":a,"piece":piece,"at_s":NOW}),
    );
    assert_eq!(r["type"], "flight_logged", "{r}");
    a
}

fn three(v: &J) -> [f64; 3] {
    [0, 1, 2].map(|i| v[i].as_f64().unwrap())
}
fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/// Where the craft is by the Earth at a second, and how fast it goes there.
fn stands(k: &mut crate::Kernel, who: &str, at_s: i64) -> (J, [f64; 3], [f64; 3]) {
    let r = send(k, json!({"op":"ships_at","system":SOL,"at_s":at_s}));
    let ships = r["ships"].as_array().unwrap_or_else(|| panic!("{r}"));
    let s = ships.iter().find(|s| s["construct"] == who);
    let s = s.unwrap_or_else(|| panic!("{r}")).clone();
    let (at, v) = (three(&s["near"]["r_m"]), three(&s["near"]["v_m_s"]));
    (s, at, v)
}

#[test]
fn a_ship_rides_a_dock_as_the_world_turns_and_leaves_with_its_speed() {
    let mut k = open_sol(&[]);
    let earth = world(&mut k, "Earth");
    let line = put(
        &mut k,
        &earth,
        "Quito Line",
        &json!({"type":"space-elevator","settings":{"longitude_deg":-78.5}}),
    );
    let ship = craft(&mut k, &earth);
    let hold = |k: &mut crate::Kernel, port: &str, t: i64| {
        send(
            k,
            json!({"op":"mount_construct","address":ship,"on":line,"place":"outside",
                "port":port,"system":SOL,"at_s":t,"authored":true}),
        )
    };
    let r = hold(&mut k, "attic", NOW + 10);
    assert!(
        r["message"].as_str().unwrap().contains("ground, low"),
        "{r}"
    );
    let drop = |k: &mut crate::Kernel, t: i64| {
        let r = send(
            k,
            json!({"op":"release_construct","address":ship,"system":SOL,"push_m_s":0.0,"at_s":t}),
        );
        assert_eq!(r["type"], "construct_released", "{r}");
        r
    };
    let mut t = NOW + 10;
    for (port, r_m, v_m_s) in [
        ("still", 4.2164e7, 3074.7),
        ("low", 6.7e6, 488.6),
        ("end", 9.2e7, 6709.0),
    ] {
        let r = hold(&mut k, port, t);
        assert_eq!(r["type"], "construct_mounted", "{r}");
        // Days and years on it is still over Quito, by the axes the chart
        // turns the Earth by.
        for later in [5, 40_000, 40_000_000] {
            let (s, at, v) = stands(&mut k, &ship, t + later);
            assert_eq!(s["held"]["on"], line, "{s}");
            assert_eq!(s["near"]["with"], earth, "{s}");
            let (d, speed) = (m::sqrt(dot(at, at)), m::sqrt(dot(v, v)));
            assert!((d / r_m - 1.0).abs() < 0.07, "{port}: {d} m");
            assert!((speed / d / (v_m_s / r_m) - 1.0).abs() < 0.001, "{speed}");
            let o = send(
                &mut k,
                json!({"op":"orbits_at","system":SOL,"at_s":[t + later]}),
            );
            let b = o["bodies"].as_array().unwrap().iter();
            let b = b.clone().find(|b| b["address"] == earth).unwrap();
            let (x, z) = (three(&b["at"][0]["axes"][0]), three(&b["at"][0]["axes"][1]));
            let y = [
                z[1] * x[2] - z[2] * x[1],
                z[2] * x[0] - z[0] * x[2],
                z[0] * x[1] - z[1] * x[0],
            ];
            let lon = m::atan2(dot(at, y), dot(at, x)).to_degrees();
            assert!((lon + 78.5).abs() < 0.2, "{port} +{later}: over {lon}");
        }
        t += 50_000_000;
        let r = drop(&mut k, t);
        let said = r["notes"].to_string();
        let (_, a, v0) = stands(&mut k, &ship, t);
        let (_, b, _) = stands(&mut k, &ship, t + 3_600);
        let (ra, rb) = (m::sqrt(dot(a, a)), m::sqrt(dot(b, b)));
        match port {
            // Let go at the still point it stays; at the end it is thrown out.
            "still" => assert!((rb / ra - 1.0).abs() < 0.001, "{ra} {rb}"),
            "end" => {
                assert!(said.contains("for good"), "{said}");
                assert!(rb > 1.01 * ra, "{ra} {rb}");
                let mu = 3.986e14;
                assert!(dot(v0, v0) / 2.0 > mu / ra);
            }
            _ => assert!(said.contains("meets the ground"), "{said}"),
        }
        t += 10_000;
    }
}

#[test]
fn a_ship_holds_to_a_port_its_stations_dress_has_opened() {
    let mut k = open_sol(&[]);
    let earth = world(&mut k, "Earth");
    let port = "port:9:14:3:1x7kq2";
    let form = json!({"type":"battle-station","settings":{"distance_m":2.0e8},
        "dress":{"seed":7,"docks":[{"id":port,"name":"Bay 7","off_m":[80_000,0,0],"door_m":[180,60]}]}});
    let bastion = put(&mut k, &earth, "Bastion", &form);
    let ship = craft(&mut k, &earth);
    let r = send(
        &mut k,
        json!({"op":"mount_construct","address":ship,"on":bastion,"place":"outside",
            "port":port,"system":SOL,"at_s":NOW + 10,"authored":true}),
    );
    assert_eq!(r["type"], "construct_mounted", "{r}");
    // Its far side from the Earth, always.
    for later in [20, 90_000, 9_000_000] {
        let (_, at, _) = stands(&mut k, &ship, NOW + later);
        let d = m::sqrt(dot(at, at));
        assert!((d - 2.0008e8).abs() < 10.0, "+{later}: {d} m");
    }
    // What is kept of it is what was written, its looks with it.
    let r = send(&mut k, json!({"op":"built_forms","system":SOL}));
    let f = r["forms"].as_array().unwrap().iter();
    let f = f.clone().find(|f| f["address"] == bastion).unwrap();
    assert_eq!(f["kept"]["dress"], form["dress"], "{f}");
    assert_eq!(f["docks"][1]["id"], port, "{f}");
    assert_eq!(f["docks"][1]["door_m"], json!([180.0, 60.0]), "{f}");
}

#[test]
fn a_v3_save_brings_its_swarm_and_what_it_does() {
    let mut save: J = serde_json::from_str(include_str!(
        "../../../tests/fixtures/v3/synthetic-sol.json"
    ))
    .unwrap();
    let nodes = save["systems"][0]["system"]["nodes"]
        .as_array_mut()
        .unwrap();
    let star = nodes.iter().find(|n| n["roleHint"] == "star").unwrap()["id"].clone();
    nodes.push(json!({"id":"swarm","name":"The Hive","kind":"construct","roleHint":"construct","megaType":"dyson-swarm",
        "parentId":star,"megaParams":{"densityFrac":0.4},"orbit":{"hostId":star,"t0":0,"elements":
        {"a_AU":0.8,"e":0,"i_deg":0,"Omega_deg":0,"omega_deg":0,"M0_rad":0}}}));
    let mut k = open_sol(&[]);
    let r = send(&mut k, json!({"op":"adopt","import_v3":save.to_string()}));
    assert_eq!(r["type"], "adopted", "{r}");
    let r = send(&mut k, json!({"op":"built_forms","system":r["systems"][0]}));
    let f = &r["forms"][0];
    assert_eq!(f["label"], "The Hive", "{r}");
    // Every world beyond it loses that share of its light.
    let far = f["worlds"].as_array().unwrap();
    let dim = far
        .iter()
        .filter(|w| (w["takes"].as_f64().unwrap() - 0.4).abs() < 1e-6);
    assert!(dim.count() >= 2, "{f}");
}

/// A star's mirror hangs where the star is pushed to, and its engine pushes
/// from behind: toward the galaxy's centre that is ecliptic longitude 266.84,
/// latitude -5.54, on the Solar System's own chart.
#[test]
fn a_star_engine_stands_the_way_it_pushes() {
    let mut k = open_sol(&[]);
    let sun = world(&mut k, "Sun");
    let (lon, lat) = (266.84_f64.to_radians(), -5.54_f64.to_radians());
    let (c, s) = (m::cos(lat), m::sin(lat));
    let centre = [c * m::cos(lon), c * m::sin(lon), s];
    for (kind, part) in [("shkadov-thruster", "cap"), ("caplan-thruster", "engine")] {
        for (aim, way) in [(90.0, 1.0), (-90.0, -1.0)] {
            let t = tried(
                &mut k,
                &sun,
                json!({"type": kind, "settings": {"aim_deg": aim}}),
            );
            let p = t["parts"]
                .as_array()
                .unwrap()
                .iter()
                .find(|p| p["shape"] == part)
                .unwrap();
            assert!(dot(three(&p["along"]), centre) * way > 0.9999, "{p}");
            let docks = t["docks"].as_array().unwrap();
            let d = docks.iter().find(|d| d["way"]["on"] == "axis").unwrap();
            assert_eq!(d["way"]["along"], p["along"]);
        }
    }
}
