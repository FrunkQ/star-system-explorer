//! ND1 and ND2 part 2d in the kernel: a white dwarf's air as facts of the
//! star, a spectrum on a wire, and the star's colour following the chain in
//! force.

use serde_json::{json, Value as J};

const FLOW: &str = "sse.base-light.surface-colour";
const SUN: &str = "sun";

fn pack(text: &str) -> J {
    serde_json::from_str(text).unwrap()
}
fn light() -> J {
    pack(include_str!("../../../packs/base-light/pack.json"))
}
fn time() -> J {
    pack(include_str!("../../../packs/base-time/pack.json"))
}
fn ask(k: &mut crate::Kernel, v: J) -> J {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

/// The light pack with a gas step put in the light's way: what a paper's
/// chain adds, by the general blocks alone.
fn light_with_gas() -> J {
    let mut p = light();
    let flows = p["provides"]["flows"].as_array_mut().unwrap();
    let f = flows.iter_mut().find(|f| f["id"] == FLOW).unwrap();
    f["nodes"]
        .as_array_mut()
        .unwrap()
        .push(json!({"id": "gas", "atom": "sse.gas.light_through"}));
    let wires = f["wires"].as_array_mut().unwrap();
    wires.retain(|w| w["to"] != "seen.light");
    for (a, b) in [
        ("waves.wavelengths", "gas.wavelengths"),
        ("glow.B", "gas.light"),
        ("air.layer", "gas.layer"),
        ("gas.light", "seen.light"),
    ] {
        wires.push(json!({"from": a, "to": b}));
    }
    p
}

/// Sol with a white dwarf of `teff` kelvins in the Sun's place.
fn dwarf(packs: &[J], teff: f64, more: &[(&str, &str, J)]) -> (crate::Kernel, J) {
    let mut set = vec![
        (SUN, "star.phase", json!("white dwarf")),
        (SUN, "body.mass", json!(0.6 * crate::adopt::M_SUN_KG)),
        (SUN, "body.radius", json!(8.8e6)),
        (SUN, "star.effective_temperature", json!(teff)),
    ];
    set.extend(more.iter().cloned());
    let mut k = crate::sol_tests::open_sol_with(packs, &set);
    let r = ask(
        &mut k,
        json!({"op": "resolved_system", "system": "u:home/sys:sol"}),
    );
    let facts = r["result"]["facts"].as_object().or(r["facts"].as_object());
    let star = facts
        .unwrap_or_else(|| panic!("{}", &r.to_string()[..300]))
        .values()
        .find(|f| f["star.phase"] == "white dwarf")
        .expect("the star")
        .clone();
    (k, star)
}

fn num(f: &J, k: &str) -> f64 {
    f[k].as_f64().unwrap_or_else(|| panic!("no {k} in {f}"))
}

#[test]
fn a_white_dwarf_says_what_its_light_leaves_through() {
    let (_, star) = dwarf(&[light(), time()], 12_000.0, &[]);
    let shares: Vec<(String, f64)> = star
        .as_object()
        .unwrap()
        .iter()
        .filter_map(|(k, v)| {
            Some((
                k.strip_prefix("atmosphere.composition.")?.into(),
                v.as_f64()?,
            ))
        })
        .collect();
    let all: f64 = shares.iter().map(|s| s.1).sum();
    assert!((all - 1.0).abs() < 1e-12, "{shares:?}");
    let most = shares.iter().max_by(|a, b| a.1.total_cmp(&b.1)).unwrap();
    assert!(
        most.1 > 0.9 && ["h", "he"].contains(&most.0.as_str()),
        "{shares:?}"
    );
    // The gas above a white dwarf stands metres to hundreds of metres deep:
    // P / (rho g), an absolute check on the pair of figures.
    let r = num(&star, "body.radius");
    let g = 6.674e-11 * num(&star, "body.mass") / (r * r);
    let deep = num(&star, "atmosphere.photosphere_pressure")
        / (num(&star, "atmosphere.photosphere_density") * g);
    assert!((5.0..500.0).contains(&deep), "{deep} m");
}

/// The chain that ships leaves the glow alone: nothing is written, and no
/// star changes colour until somebody gives it a gas step.
#[test]
fn as_shipped_a_star_keeps_the_colour_of_its_glow() {
    let sodium = (SUN, "atmosphere.composition.na", json!(1e-6));
    let (_, star) = dwarf(&[light(), time()], 7_000.0, &[sodium]);
    let left = star.as_object().unwrap().keys();
    assert_eq!(left.filter(|k| k.starts_with("star.light_left")).count(), 0);
}

#[test]
fn a_gas_step_gives_it_the_colour_its_own_air_leaves() {
    let air = |na: f64| {
        [
            (SUN, "atmosphere.composition.h", json!(0.0)),
            (SUN, "atmosphere.composition.he", json!(1.0)),
            (SUN, "atmosphere.composition.na", json!(na)),
        ]
    };
    let of = |na: f64| {
        let (_, s) = dwarf(&[light_with_gas(), time()], 6_000.0, &air(na));
        s
    };
    // No sodium: nothing on the sheet absorbs, so the glow is left whole.
    assert!(of(0.0).get("star.light_left.red").is_none());
    // Sodium takes the yellow, so blue comes out ahead of red and green.
    let s = of(1e-5);
    let [r, g, b] = ["red", "green", "blue"].map(|c| num(&s, &format!("star.light_left.{c}")));
    assert!(b > r * 1.05 && b > g, "{r} {g} {b}");
    let why = s["star.light_left_why"].as_str().unwrap();
    assert!(why.contains("mostly he") && why.contains(FLOW), "{why}");
}

/// A cool white dwarf's hydrogen is mostly molecules, with nothing said about
/// it; a hot one's is not; and hydrogen somebody wrote down stays as written.
#[test]
fn a_cool_white_dwarfs_hydrogen_pairs_up() {
    let share = |teff: f64, more: &[(&str, &str, J)]| {
        let (_, s) = dwarf(&[light(), time()], teff, more);
        ["h", "h2"].map(|g| s[&format!("atmosphere.composition.{g}")].as_f64())
    };
    let [h, h2] = share(4_500.0, &[]).map(Option::unwrap);
    assert!(h2 > 5.0 * h && (h + h2 - 1.0).abs() < 1e-3, "{h} {h2}");
    let [h, h2] = share(12_000.0, &[]).map(Option::unwrap);
    assert!(h2 < 0.05 * h, "{h} {h2}");
    let said = share(4_500.0, &[(SUN, "atmosphere.composition.h", json!(0.9))]);
    assert_eq!(said, [Some(0.9), None]);
}

/// A star with no air known has none made up for it.
#[test]
fn an_ordinary_star_is_left_as_it_is() {
    let mut k = crate::sol_tests::open_sol_with(&[light_with_gas(), time()], &[]);
    let r = ask(
        &mut k,
        json!({"op": "resolved_system", "system": "u:home/sys:sol"}),
    );
    let s = r.to_string();
    assert!(!s.contains("star.light_left") && !s.contains("photosphere_pressure"));
}

/// A look ahead's white dwarf is coloured by the same chain, and only where
/// the chain takes something.
#[test]
fn a_look_ahead_is_coloured_by_the_chain_in_force() {
    let system: J = pack(include_str!(
        "../../../tests/fixtures/time/solar-system.json"
    ));
    let left = |light: J| -> Vec<J> {
        let mut k = crate::Kernel::new();
        let base = pack(include_str!("../../../packs/base-physics/pack.json"));
        let sheet = pack(include_str!("../../../packs/base-reference/pack.json"));
        let r = ask(
            &mut k,
            json!({"op": "load_stack", "packs": [sheet, base, light, time()]}),
        );
        assert_eq!(r["type"], "stack_loaded", "{r}");
        ask(
            &mut k,
            json!({"op": "open_universe", "id": "sol", "seed": "sol"}),
        );
        let r = ask(
            &mut k,
            json!({"op": "look_ahead", "system": system, "target_myr": 14000.0}),
        );
        let snaps = r["snapshots"].as_array().unwrap_or_else(|| panic!("{r}"));
        let dwarfs = snaps.iter().filter(|s| s["star"]["phase"] == "white dwarf");
        dwarfs
            .map(|s| s["star"].get("light_left").cloned().unwrap_or(J::Null))
            .collect()
    };
    let plain = left(light());
    assert!(plain.len() > 5 && plain.iter().all(J::is_null));
    // A step that lets only a tenth of the light redder than 550 nm out.
    let mut p = light();
    let flows = p["provides"]["flows"].as_array_mut().unwrap();
    let f = flows.iter_mut().find(|f| f["id"] == FLOW).unwrap();
    f["nodes"].as_array_mut().unwrap().push(
        json!({"id": "cut", "atom": "sse.math.equation", "config": {
        "name": "Red light held back for the test", "logic": true,
        "explain": {"curious": "Holds most of the red light back.", "science": "A step at one wavelength."},
        "formula": "O = if lambda > edge then B / 10 else B",
        "inputs": {"lambda": {"kind": "light.wavelength", "unit": "m", "list": true},
            "B": {"kind": "light.spectral_radiance", "unit": "W m-3", "list": true},
            "edge": {"kind": "light.wavelength", "unit": "m"}},
        "outputs": {"O": {"kind": "light.spectral_radiance", "unit": "W m-3"}},
        "examples": [{"lambda": [6e-7], "B": [10], "edge": 5.5e-7, "O": [1]}]}}),
    );
    f["nodes"].as_array_mut().unwrap().push(json!({"id": "edge", "atom": "sse.model.number", "config": {
        "name": "Wavelength past which light is held back", "value": 5.5e-7, "unit": "m", "grade": "assumed", "kind": "light.wavelength", "range": [1e-7, 1e-6],
        "source": {"text": "this test", "url": "https://example.org/test", "where": "here"}}}));
    let wires = f["wires"].as_array_mut().unwrap();
    wires.retain(|w| w["to"] != "seen.light");
    for (a, b) in [
        ("waves.wavelengths", "cut.lambda"),
        ("glow.B", "cut.B"),
        ("edge.value", "cut.edge"),
        ("cut.O", "seen.light"),
    ] {
        wires.push(json!({"from": a, "to": b}));
    }
    for l in left(p) {
        assert!(l[0].as_f64().unwrap() < 0.5 * l[2].as_f64().unwrap(), "{l}");
    }
}

/// A belt on record round a white dwarf feeds it by the ageing run's rule; a
/// record of when it was stirred up is taken in place of the rule: lately, and
/// the star holds more metal; not yet, and it holds none.
#[test]
fn a_belt_feeds_the_star_from_when_it_was_stirred() {
    let sodium = |stirred_yr: Option<f64>| -> f64 {
        let born = (
            SUN,
            "star.initial_mass",
            json!(3.0 * crate::adopt::M_SUN_KG),
        );
        let (mut k, _) = dwarf(&[light(), time()], 6_000.0, &[born]);
        let system = "u:home/sys:sol";
        let au = 1.495978707e11;
        let mut said = vec![
            ("body.kind", json!("belt")),
            ("body.mass", json!(3e23)),
            ("body.radius_inner", json!(2.0 * au)),
            ("body.radius_outer", json!(3.3 * au)),
        ];
        if let Some(yr) = stirred_yr {
            let at = crate::clock::present_s() as f64 + yr * 31_557_600.0;
            said.push(("belt.disturbed", json!(at)));
        }
        let edits: Vec<J> = said
            .iter()
            .map(|(f, v)| json!({"address": format!("{system}/belt:stirred"), "field": f, "value": v}))
            .collect();
        let r = ask(
            &mut k,
            json!({"op": "set_authored_batch", "occurred_at_s": 0, "edits": edits}),
        );
        assert_eq!(r["type"], "authored", "{r}");
        let r = ask(&mut k, json!({"op": "resolved_system", "system": system}));
        let facts = r["result"]["facts"].as_object().or(r["facts"].as_object());
        let star = facts
            .unwrap()
            .values()
            .find(|f| f["star.phase"] == "white dwarf")
            .unwrap();
        star["atmosphere.composition.na"].as_f64().unwrap_or(0.0)
    };
    let (ruled, lately, not_yet) = (sodium(None), sodium(Some(-1e8)), sodium(Some(1e8)));
    assert!(ruled > 0.0 && lately > 5.0 * ruled, "{ruled} {lately}");
    assert_eq!(not_yet, 0.0);
}

/// The page of the flow can be run for the star itself: its make-up is given
/// as one record, and a world with none is told so in words.
#[test]
fn the_flow_runs_for_a_star_of_the_open_system() {
    let (mut k, _) = dwarf(&[light(), time()], 12_000.0, &[]);
    let sun = crate::kept_tests::address_of(&mut k, "Sun");
    let run = |k: &mut crate::Kernel, body: &str| {
        ask(
            k,
            json!({"op": "derive", "flow": FLOW, "inputs": {}, "world": {"system": "u:home/sys:sol", "body": body}}),
        )
    };
    let d = run(&mut k, &sun);
    assert_eq!(d["values"]["light.surface_blue"]["value"], 1.0, "{d}");
    let n = d["values"]["gas.partner_density"]["value"]
        .as_f64()
        .unwrap();
    assert!((1e22..1e27).contains(&n), "{n}");
    let earth = crate::kept_tests::address_of(&mut k, "Earth");
    let e = run(&mut k, &earth);
    assert_eq!(e["code"], "missing_input", "{e}");
}

/// ND5: one change that puts a gas step in the light's way and the gas it
/// reads about on the data sheet is taken whole or not at all, and the pack
/// it makes colours the star; without it the star is as it was.
#[test]
fn a_step_and_its_rows_come_and_go_as_one_change() {
    let dye = |of: &str| {
        json!({"rows": "substances", "put": [{"id": "x1", "formula": {of: 1},
            "names": {"physics": "a dye for the test", "plain": "dye", "story": "dye"},
            "optical": {"absorption": [{"id": "x1.red", "kind": "table", "lambda_nm": [560.0, 580.0, 750.0, 780.0],
                "sigma": {"v": [0.0, 1e-22, 1e-22, 0.0], "unit": "m2"}, "at_k": 6000.0, "src": "dye-notes"}]}}]})
    };
    let change = |of: &str| {
        json!({"format": "sse.changes/1", "said": "A dye in the star's air", "by": "orac", "items": [
            dye(of),
            {"rows": "sources", "put": [{"id": "dye-notes", "text": "Made up for this test", "status": "authored"}]},
            {"flow": FLOW, "edits": [
                {"do": "add_node", "id": "gas", "atom": "sse.gas.light_through"},
                {"do": "wire", "from": "waves.wavelengths", "to": "gas.wavelengths"},
                {"do": "wire", "from": "glow.B", "to": "gas.light"},
                {"do": "wire", "from": "air.layer", "to": "gas.layer"},
                {"do": "wire", "from": "gas.light", "to": "seen.light"}
            ]}
        ]})
    };
    let air = [
        (SUN, "atmosphere.composition.h", json!(0.0)),
        (SUN, "atmosphere.composition.he", json!(1.0)),
        (SUN, "atmosphere.composition.x1", json!(1e-6)),
    ];
    let (mut k, plain) = dwarf(&[light(), time()], 6_000.0, &air);
    assert!(plain.get("star.light_left.red").is_none());

    // A row of an element nobody knows keeps the whole change out, step and all.
    let r = ask(&mut k, json!({"op": "try_changes", "draft": change("zz")}));
    assert_eq!(r["ok"], false, "{r}");
    assert!(r["sets"][0]["problems"].to_string().contains("zz"), "{r}");
    assert!(r["pack"].is_null(), "{r}");

    let r = ask(&mut k, json!({"op": "try_changes", "draft": change("xe")}));
    assert_eq!(r["ok"], true, "{r}");
    let said = r["sets"][0]["lines"].to_string();
    assert!(
        said.contains("Data sheet, substances: added x1.") && said.contains("Added node gas"),
        "{said}"
    );
    let (_, dyed) = dwarf(&[light(), time(), r["pack"].clone()], 6_000.0, &air);
    let [red, blue] = ["red", "blue"].map(|c| num(&dyed, &format!("star.light_left.{c}")));
    assert!(red < 0.7 * blue, "{red} {blue}");
}
