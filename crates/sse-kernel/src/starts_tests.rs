//! CT1: every flow starts where it says it does, and nowhere else.
//!
//! The kernel's own start points are held here: each caller is really run,
//! and what ran (`sse_physics::starts::all_ran`) must be exactly what the
//! shipped flows declare. The two points the screen runs (`page.built`,
//! `picture.drawn`) are held by `packages/ui-contract/test/flow-starts.test.ts`
//! in the same way.

use crate::Kernel;
use serde_json::{json, Value as J};
use sse_physics::starts;
use std::collections::{BTreeMap, BTreeSet};

fn packs() -> Vec<J> {
    [
        include_str!("../../../packs/base-physics/pack.json"),
        include_str!("../../../packs/base-reference/pack.json"),
        include_str!("../../../packs/base-climate/pack.json"),
        include_str!("../../../packs/base-formation/pack.json"),
        include_str!("../../../packs/base-light/pack.json"),
        // The star an engine moves is aged by the time pack.
        include_str!("../../../packs/base-time/pack.json"),
    ]
    .iter()
    .map(|p| serde_json::from_str(p).unwrap())
    .collect()
}

fn ask(k: &mut Kernel, req: J) -> J {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

fn loaded(packs: &[J]) -> Kernel {
    let mut k = Kernel::new();
    let r = ask(&mut k, json!({"op": "load_stack", "packs": packs}));
    assert_eq!(r["type"], "stack_loaded", "{r}");
    k
}

/// (start point, flow) for every flow of `packs`, at the kernel's own points.
fn declared(packs: &[J]) -> BTreeSet<(String, String)> {
    let mut out = BTreeSet::new();
    for f in packs
        .iter()
        .flat_map(|p| p["provides"]["flows"].as_array().into_iter().flatten())
    {
        for s in f["starts"].as_array().into_iter().flatten() {
            let at = s.as_str().or(s["at"].as_str()).unwrap();
            if !starts::point(at)
                .expect("a start point of the table")
                .on_screen
            {
                out.insert((at.to_string(), f["id"].as_str().unwrap().to_string()));
            }
        }
    }
    out
}

/// TS2: Titan's open liquid and the share of it under sea, by the climate, with a hundredth of it in hollows.
fn titans_sea() -> (Option<String>, f64) {
    let mut all = sse_surface::scenario::fixtures().into_iter();
    let titan = all.find(|f| f.body.label == "Titan").unwrap().body;
    let s = sse_surface::scenario::settings();
    let air = [("n2", 0.9435), ("ch4", 0.0565)];
    let x = sse_climate::Extra {
        gases: Some(air.map(|(g, v)| (g.to_string(), v)).into()),
        ocean_fraction: Some(0.01),
        ..Default::default()
    };
    let env = sse_surface::envelope(&s, &titan);
    let (c, _) = sse_surface::climate::conditions(&s, &titan, &env, &x);
    (c.liquid, c.ocean_fraction)
}

/// VE4: how many great eruptions a thousand years of a world like Earth have.
fn great_eruptions() -> usize {
    let world = sse_surface::vents::VentInputs {
        radius_m: 6.4e6,
        gravity_m_s2: 9.8,
        erupted_w_m2: 3.5e-3,
        mantle_k: 1625.0,
        sulphurous: false,
        t_surface_k: 288.0,
        pressure_pa: 1e5,
        air_molar_kg: 0.029,
    };
    let s = sse_surface::scenario::settings();
    let none = Default::default();
    sse_surface::great_eruptions::before(&s.vents, Some(&world), &none, 1, 0.0, 3e10, &|_| true)
        .len()
}

/// TX2a: whether Miranda's ice cracks when the sea under it, freezing, has
/// pulled it apart by a hundredth.
fn mirandas_ice_cracks() -> bool {
    let mut all = sse_surface::scenario::fixtures().into_iter();
    let miranda = all.find(|f| f.body.label == "Miranda").unwrap().body;
    let env = sse_surface::envelope(&sse_surface::scenario::settings(), &miranda);
    let step = sse_surface::faults::ShellStep {
        age_s: 1e17,
        shell_m: 3e4,
        heat_out_w_m2: 0.02,
        t_surface_k: 60.0,
        pulled: 0.01,
        pushed: 0.0,
    };
    sse_surface::faults::cliffs(&sse_surface::faults::law(), &env, &step).is_some()
}

/// TS2: both blocks of the lakes' chain, and what starts it, are the user's to change, and the climate follows.
#[test]
fn a_change_to_the_lakes_chain_changes_a_worlds_sea() {
    let sea = |packs: &[J]| {
        let p = loaded(packs).physics.clone();
        sse_physics::with(&p, p.constants(), titans_sea)
    };
    let methane = |share: f64| (Some("methane".to_string()), share);
    assert_eq!(sea(&packs()), methane(0.01));
    let edited = |id: &str, formula: &str, examples: J| {
        let mut packs = packs();
        let blocks = packs[0]["provides"]["formulas"].as_array_mut().unwrap();
        let mut all = blocks
            .iter_mut()
            .flat_map(|f| f["atoms"].as_array_mut().unwrap());
        let block = all.find(|a| a["id"] == id).unwrap();
        block["equation"]["formula"] = json!(formula);
        block["equation"]["examples"] = examples;
        // The flow's own worked cases are the shipped blocks' figures.
        flow_mut(&mut packs, "sse.base.landform-seas")["tests"] = json!([]);
        sea(&packs)
    };
    // Lakes that stand half empty.
    let half = json!([{"h": 0.5, "L": 1.0, "f": 0.25}]);
    let half = edited("sse.surface.hollows_filled", "f = h * L / 2", half);
    assert_eq!(half, methane(0.005));
    // Air must press ten times as hard as the vapour to hold a lake down: Titan's presses nine times as hard.
    let e = |p: f64, l: f64| json!({"T": 93.0, "T_low": 90.0, "T_crit": 190.0, "p_v": 1.0, "p": p, "L": l});
    let hard = edited(
        "sse.surface.lies_liquid",
        "L = if T >= T_low and T < T_crit and 10 * p_v <= p then 1 else 0",
        json!([e(9.0, 0.0), e(11.0, 1.0)]),
    );
    assert_eq!(hard, (None, 0.0));
    // Only a world that is mostly hollows.
    let mut most = packs();
    flow_mut(&mut most, "sse.base.landform-seas")["starts"] = json!([{"at": "climate.asked",
        "when": {"if": "range", "field": "surface.hollow_share", "above": 0.5}}]);
    assert_eq!(sea(&most), (None, 0.0));
}

/// Run every caller of the kernel's own start points under `packs`.
fn ran(packs: &[J]) -> BTreeSet<(String, String)> {
    let mut k = loaded(packs);
    let r = ask(&mut k, json!({"op": "run_formation", "seed": "starts"}));
    assert_eq!(r["type"], "formation_ran", "{r}");
    let r = ask(
        &mut k,
        json!({"op": "read_light", "fixture": "solar-system"}),
    );
    assert_eq!(r["type"], "light_read", "{r}");
    // CT4b: a formed system's facts, one read of its makeup, and a ship.
    ask(
        &mut k,
        json!({"op": "open_universe", "id": "st", "seed": "st"}),
    );
    let sys = "u:st/sys:1";
    let r = ask(
        &mut k,
        json!({"op": "adopt", "formation": {"seed": "starts", "system": sys}}),
    );
    assert_eq!(r["type"], "adopted", "{r}");
    let r = ask(&mut k, json!({"op": "resolved_system", "system": sys}));
    assert_eq!(r["type"], "system_resolved", "{r}");
    // MP1: where the moon of a world on its side is.
    let bodies = json!([
        {"address": "u:st/sys:9/star:0", "facts": {"body.kind": "star", "body.mass": 2.0e30}},
        {"address": "u:st/sys:9/body:1", "facts": {"body.kind": "planet", "body.mass": 9.0e25, "body.radius": 2.5e7,
            "body.rotation_period": 62000.0, "body.obliquity": 1.7, "orbit.host": "u:st/sys:9/star:0",
            "orbit.semi_major_axis": 3.0e12}},
        {"address": "u:st/sys:9/body:1/body:1", "facts": {"body.mass": 1e20, "orbit.host": "u:st/sys:9/body:1",
            "orbit.semi_major_axis": 4.0e8}},
    ]);
    let r = ask(
        &mut k,
        json!({"op": "orbits_at", "system": "u:st/sys:9", "at_s": [0], "bodies": bodies}),
    );
    assert!(r["bodies"].is_array(), "{r}");
    let r = ask(&mut k, json!({"op": "read_composition", "system": sys}));
    assert_eq!(r["type"], "composition_read", "{r}");
    let r = ask(
        &mut k,
        json!({"op": "ship_sums", "build": crate::ship_sums_tests::example("kestrel")}),
    );
    assert_eq!(r["type"], "ship_sums_are", "{r}");
    // SB5: a comet at its closest to a star.
    let r = ask(
        &mut k,
        json!({"op": "make_small_body", "system": sys, "address": "u:st/sys:1/small:gm-1", "kind": "comet-nucleus", "diameter_km": 5.0, "a_au": 3.0, "e": 0.8}),
    );
    assert_eq!(r["body"]["activity"]["active"], true, "{r}");
    // MG1: one of each structure, tried where it could stand.
    let r = ask(&mut k, json!({"op": "resolved_system", "system": sys}));
    let facts = r["facts"].as_object().unwrap();
    let find = |kind: &str| {
        let mut all = facts.iter().filter(|(_, f)| f["body.kind"] == kind);
        all.next().unwrap_or_else(|| panic!("no {kind}")).0.clone()
    };
    let (star, planet) = (find("star"), find("planet"));
    for (at, kind) in [
        (&planet, "soletta"),
        (&planet, "sunshade"),
        (&planet, "space-elevator"),
        (&planet, "battle-station"),
        (&star, "ringworld"),
        (&star, "dyson-swarm"),
    ] {
        let r = ask(
            &mut k,
            json!({"op": "built_forms", "system": sys, "try_at": at, "try_form": {"type": kind}}),
        );
        assert_eq!(r["type"], "built_forms_are", "{r}");
    }
    // MG16: the ground inside a ring, and up the sides of a spun sphere.
    for form in [
        json!({"type": "ringworld"}),
        json!({"type": "dyson-sphere", "settings": {"gravity_g": 1.0}}),
    ] {
        let r = ask(
            &mut k,
            json!({"op": "built_ground", "system": sys, "try_at": &star, "try_form": form}),
        );
        assert!(r["ground"].is_object(), "{r}");
    }
    // AM1: a galaxy's books of turning.
    let r = ask(&mut k, json!({"op": "galaxy_spin", "address": "home"}));
    assert_eq!(r["type"], "galaxy_spin_read", "{r}");
    // A mirror and a jet on the formed system's star.
    for form in ["shkadov-thruster", "caplan-thruster"] {
        let r = ask(
            &mut k,
            json!({"op": "star_engines", "system": sys, "points": 2, "try_form": {"form": form}}),
        );
        assert_eq!(r["type"], "star_engines_read", "{r}");
    }
    // VE1 and VE3: worlds that erupt: lava, a sea under ice, ice in sunlight.
    for world in ["Io", "Enceladus", "Triton"] {
        let r = ask(&mut k, json!({"op": "read_eruptions", "fixture": world}));
        assert_eq!(r["type"], "eruptions_read", "{r}");
    }
    let p = k.physics.clone();
    sse_physics::with(&p, p.constants(), || {
        let model = sse_place::scenario::model();
        let sys = sse_place::scenario::system("sun");
        let lum = model.luminosity_w(&sys).unwrap();
        let causes: sse_place::Causes = serde_json::from_value(json!({
            "a_au": 1.0, "ecc": 0.0, "mass_me": 1.0, "metal": 0.32, "rock": 0.68, "carbon": 0.0,
            "ice": 0.0, "gas": 0.0, "albedo": 0.3, "pressure_bar": 1.0, "air_main": "n2",
            "pp_o2_bar": 0.2, "pp_co2_bar": 4e-4, "liquid_inventory": 0.7, "liquid_kind": "h2o",
            "subsurface_ocean": false
        }))
        .unwrap();
        model.forward(&sys, lum, &causes).unwrap();
        // IF1 and IF2: a small outer moon's dust, and a shell its tide cracks.
        let moon = |a_au: f64, radius: f64, mass: f64| -> sse_surface::Body {
            serde_json::from_value(json!({
                "address": "u:st/sys:1/body:5/body:1", "label": "m", "mass_earth": mass,
                "radius_earth": radius, "core_mass_fraction": 0.0, "age_gyr": 4.5, "climate": {"from": "fixed", "t_surface_k": 90.0},
                "orbit": {"a_au": a_au, "e": 0.0, "host_msun": 2.86e-4}
            }))
            .unwrap()
        };
        let (me, far) = (moon(0.0238, 0.115, 3e-4), moon(0.0864, 0.0167, 1.4e-6));
        let [me, far] = [&me, &far].map(|body| sse_surface::outer_dust::DustMoon {
            body,
            tilt_rad: 0.0,
        });
        sse_surface::outer_dust::outer_dust(&me, &[far], 5.68e26, None).unwrap();
        let europa = [1.898e27, 4.8e22, 1.5608e6, 6.709e8, 0.0094, 1.315];
        sse_surface::tide_cracks::daily(europa, 1.69, "").unwrap();
        // IF3: a cold world whose air is its own ice's breath.
        let cold = [38.0, 37.4, 0.62, 0.87, 0.005, 7.8e9, 2.5e5, 0.028];
        sse_surface::frozen_air::chain(cold, 1.1, "").unwrap();
        // TS2: the climate of a world with lakes and no ocean.
        titans_sea();
        // VE4: a warm wet world's great eruptions.
        great_eruptions();
        // TX2a: ice a freezing ocean has pulled apart.
        assert!(mirandas_ice_cracks());
        // ND2: the colour of a star whose air is known.
        let star = BTreeMap::from([
            ("body.mass", 1.2e30),
            ("body.radius", 8.8e6),
            ("star.effective_temperature", 6000.0),
            ("atmosphere.composition.he", 1.0),
            ("atmosphere.photosphere_pressure", 1e10),
            ("atmosphere.photosphere_density", 100.0),
        ]);
        let row = star
            .into_iter()
            .map(|(k, v)| (k.to_string(), crate::adopt::f(v)))
            .collect();
        let mut facts = BTreeMap::from([("u:st/sys:1/body:0".parse().unwrap(), row)]);
        crate::star_light::of_stars(&mut facts, None, &sse_core::Seed::from_text("starts"));
    });
    starts::all_ran(&p)
}

#[test]
fn every_kernel_start_point_runs_the_flows_that_declare_it() {
    let packs = packs();
    let want = declared(&packs);
    // Absolute: the thirty-six flows the kernel runs itself, by name.
    let pair = |a: &str, b: &str| (a.to_string(), format!("sse.{b}"));
    assert_eq!(
        want,
        BTreeSet::from([
            pair("built.worked", "base.built-cable"),
            pair("built.worked", "base.built-collector"),
            pair("built.worked", "base.built-farm"),
            pair("built.worked", "base.built-globe"),
            pair("built.worked", "base.built-ground"),
            pair("built.worked", "base.built-level"),
            pair("built.worked", "base.built-mirror"),
            pair("built.worked", "base.built-ring"),
            pair("built.worked", "base.built-shade"),
            pair("built.worked", "base.built-strip"),
            pair("built.worked", "base.jet-engine"),
            pair("built.worked", "base.mirror-engine"),
            pair("built.worked", "base.star-push"),
            pair("climate.asked", "base.landform-seas"),
            pair("galaxy.drawn", "base.galaxy-turning"),
            pair("ice.sunlit", "base.comet"),
            pair("light.asked", "base-light.body-emission"),
            pair("light.asked", "base-light.surface-colour"),
            pair("makeup.asked", "base.planetesimal-water"),
            pair("ship.summed", "base.ship-tank-wall"),
            pair("system.formed", "base.planet-heat"),
            pair("vent.worked", "base.eruption"),
            pair("vent.worked", "base.eruption-great"),
            pair("vent.worked", "base.eruption-lava"),
            pair("vent.worked", "base.eruption-ocean"),
            pair("vent.worked", "base.eruption-spell"),
            pair("vent.worked", "base.eruption-sunlit"),
            pair("world.placed", "base.planet-bulk"),
            pair("world.placed", "base.planet-climate"),
            pair("world.placed", "base.star-main-sequence"),
            pair("world.resolved", "base.body-magnetism"),
            pair("world.resolved", "base.frozen-air"),
            pair("world.resolved", "base.moon-dust"),
            pair("world.resolved", "base.fault-cliffs"),
            pair("world.resolved", "base.moon-plane"),
            pair("world.resolved", "base.moon-tides"),
            pair("world.resolved", "base.tide-cracks"),
        ])
    );
    assert_eq!(ran(&packs), want);
}

fn flow_mut<'a>(packs: &'a mut [J], id: &str) -> &'a mut J {
    packs
        .iter_mut()
        .filter_map(|p| p["provides"].get_mut("flows")?.as_array_mut())
        .flatten()
        .find(|f| f["id"] == id)
        .unwrap()
}

/// The check above catches a false declaration, and a start whose condition
/// never holds is honoured by its caller: the flow does not run and the
/// caller carries on without its values.
#[test]
fn a_false_declaration_is_caught_and_a_condition_that_never_holds_stops_the_flow() {
    let never = json!({"if": "range", "field": "body.mass", "below": 0.0});
    let mut packs = packs();
    // Nothing runs moon-tides when a light is asked for.
    flow_mut(&mut packs, "sse.base.moon-tides")["starts"] = json!(["light.asked"]);
    for (id, at) in [
        ("sse.base.planet-heat", "system.formed"),
        ("sse.base-light.body-emission", "light.asked"),
    ] {
        flow_mut(&mut packs, id)["starts"] = json!([{"at": at, "when": never}]);
    }
    let (want, ran) = (declared(&packs), ran(&packs));
    let missed: Vec<&str> = want.difference(&ran).map(|(_, f)| f.as_str()).collect();
    assert_eq!(
        missed,
        [
            "sse.base-light.body-emission",
            "sse.base.moon-tides",
            "sse.base.planet-heat"
        ]
    );
    assert!(ran.is_subset(&want), "{ran:?}");
}

/// A run made for a start point the flow does not declare is refused by
/// name, and a flow that declares a point there is none of does not load.
#[test]
fn a_wrong_start_is_refused() {
    let mut k = loaded(&packs());
    let run = |start: &str| {
        json!({"op": "derive", "flow": "sse.base.planet-bulk", "start": start, "thing": "u:t/sys:x/body:1",
            "inputs": {"mass": {"value": 1.0, "unit": "m_earth"}, "radius": {"value": 1.0, "unit": "r_earth"}}})
    };
    assert_eq!(
        ask(&mut k, run("system.formed"))["code"],
        "not_started_here"
    );
    assert_eq!(ask(&mut k, run("sunday"))["code"], "unknown_start");
    assert_eq!(ask(&mut k, run("page.built"))["type"], "derived");

    let mut bad = packs();
    bad[0]["provides"]["flows"][0]["starts"] = json!(["sunday"]);
    let r = ask(
        &mut Kernel::new(),
        json!({"op": "load_stack", "packs": bad}),
    );
    assert_eq!(r["type"], "stack_rejected", "{r}");
    assert!(
        r["issues"][0].as_str().unwrap().contains("\"sunday\""),
        "{r}"
    );
}

/// The last run is noted with the date it was asked at, for that thing only.
#[test]
fn a_flow_says_when_it_last_ran() {
    let mut k = loaded(&packs());
    let flow = "sse.base.planet-bulk";
    let ran = |k: &mut Kernel, thing: &str| {
        ask(
            k,
            json!({"op": "flow_starts", "flow": flow, "thing": thing}),
        )["flows"][0]["ran"]
            .clone()
    };
    assert_eq!(ran(&mut k, "u:t/sys:x/body:1"), J::Null);
    let r = ask(
        &mut k,
        json!({"op": "derive", "flow": flow, "start": "page.built", "thing": "u:t/sys:x/body:1", "at_s": 1000,
            "inputs": {"mass": {"value": 1.0, "unit": "m_earth"}, "radius": {"value": 1.0, "unit": "r_earth"}}}),
    );
    assert_eq!(r["type"], "derived", "{r}");
    assert_eq!(
        ran(&mut k, "u:t/sys:x/body:1"),
        json!([{"start": "page.built", "at_s": 1000}])
    );
    assert_eq!(ran(&mut k, "u:t/sys:x/body:2"), J::Null);
}
