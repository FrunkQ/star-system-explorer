//! Engines on a star, through the kernel: written as a built thing's form,
//! they move the star on every map, draw it down at every date, and are taken
//! back by switching them off.
use crate::Kernel;
use serde_json::{json, Value};

pub(crate) fn send(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

pub(crate) const SOL: &str = include_str!("../../../tests/fixtures/v3/synthetic-sol.json");
pub(crate) const SYS: &str = "u:push/sys:@sn-sol";
const ENGINE: &str = "u:push/sys:@sn-sol/construct:@engine";
const MYR: i64 = 1_000_000 * sse_core::time::YEAR_S;

pub(crate) fn adopted() -> Kernel {
    let mut k = Kernel::new();
    let time: Value = serde_json::from_str(sse_builtin::text("packs/base-time/pack.json")).unwrap();
    for ask in [
        json!({"op": "load_stack", "packs": [time]}),
        json!({"op": "open_universe", "id": "push", "seed": "push"}),
        json!({"op": "adopt", "import_v3": SOL}),
    ] {
        let r = send(&mut k, ask);
        assert!(r["type"] != "error", "{r}");
    }
    k
}

pub(crate) fn build(k: &mut Kernel, form: Value) {
    let r = send(
        k,
        json!({"op": "set_authored_batch", "occurred_at_s": 0, "edits": [
            {"address": ENGINE, "field": "construct.design", "value": {"form": form}},
            {"address": ENGINE, "field": "orbit.host", "value": format!("{SYS}/star:@sun")},
        ]}),
    );
    assert!(r["type"] != "error", "{r}");
}

fn now(k: &mut Kernel) -> i64 {
    crate::clock::campaign_now_s(&k.universe.as_ref().unwrap().chronicle)
}

fn engines(k: &mut Kernel, more: Value) -> Value {
    let mut ask = json!({"op": "star_engines", "system": SYS, "span_s": 5_000_000 * sse_core::time::YEAR_S, "points": 6});
    for (a, b) in more.as_object().unwrap() {
        ask[a] = b.clone();
    }
    let r = send(k, ask);
    assert_eq!(r["type"], "star_engines_read", "{r}");
    r["engines"].clone()
}

fn num(v: &Value) -> f64 {
    v.as_f64().unwrap_or_else(|| panic!("{v} is no number"))
}

/// The galaxy's place for the Sun, pc, five million years on.
fn placed(k: &mut Kernel) -> [f64; 3] {
    let r = send(k, json!({"op": "star_slot", "system": SYS}));
    let star = r["slot"]["star"].as_str().unwrap_or_else(|| panic!("{r}"));
    let star: sse_core::Address = star.parse().unwrap();
    let u = k.universe.as_ref().unwrap();
    let st = u
        .chronicle
        .state_at(sse_chronicle::UniverseTime::seconds(i64::MAX));
    let p = k.physics.clone();
    sse_physics::with(&p, p.constants(), || {
        let t = crate::cosmos::galaxy_now_s().unwrap() / crate::clock::MYR_S + 5.0;
        let pin = crate::slot::pinned(&st, &star).unwrap();
        let all = crate::cosmos::star_pins(&st).unwrap();
        let same = all.iter().find(|s| s.address == star).unwrap();
        // The two doors say the same.
        assert_eq!(pin.orbit.xyz(t), same.orbit.xyz(t));
        pin.orbit.xyz(t)
    })
}

fn apart(a: [f64; 3], b: [f64; 3]) -> f64 {
    let d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    sse_core::math::sqrt(d.iter().map(|x| x * x).sum())
}

#[test]
fn a_mirror_moves_its_star_on_every_map_until_it_is_switched_off() {
    let mut k = adopted();
    let start = now(&mut k);
    assert_eq!(engines(&mut k, json!({}))["engines"], json!([]));
    let free = placed(&mut k);
    let form = |runs: Value| json!({"type": "shkadov-thruster", "settings": {"reflect": 1.0}, "runs": runs});
    build(&mut k, form(json!({"from_s": start})));
    let r = engines(&mut k, json!({}));
    assert_eq!(r["path"][0]["at_s"], r["now_s"]);
    let e = &r["engines"][0];
    assert_eq!((&e["running"], &e["off"]), (&json!(true), &json!(false)));
    // L / 2c over the Sun's mass, by hand: 3.2e-13 m/s2. In five million
    // years half of that times the square is 0.13 pc, before the galaxy bends it.
    let push = num(&e["push_m_s2"]);
    assert!((push / 3.21e-13 - 1.0).abs() < 0.05, "{push}");
    let last = r["path"].as_array().unwrap().last().unwrap().clone();
    let far = num(&last["apart_pc"]);
    assert!((0.11..0.15).contains(&far), "{last}");
    assert!((num(&last["faster_kms"]) - 0.05).abs() < 0.01, "{last}");
    // Pushed forward, it goes forward.
    assert!(num(&last["apart"][1]) > 0.1, "{last}");
    // The two paths start together on the star map, and end that far apart.
    let first = &r["path"][0];
    assert_eq!(first["free_here"], first["pushed_here"]);
    let v = |x: &Value| -> [f64; 3] { serde_json::from_value(x.clone()).unwrap() };
    assert!(v(&first["free_here"]).iter().all(|x| x.abs() < 1e-9));
    let ends = apart(v(&last["free_here"]), v(&last["pushed_here"]));
    assert!((ends - far).abs() < 1e-6, "{ends}");
    // Next to nothing in a life: a thousand kilometres or so.
    assert!(num(&r["lifetime"]["moved_km"]) < 2_000.0, "{r}");
    assert_eq!(r["follow"]["outside"], json!([]));
    assert_eq!(r["beside"]["pushed"].as_array().unwrap().len(), 5);
    // The star's own place, wherever it is read.
    let moved = placed(&mut k);
    assert!((apart(free, moved) - far).abs() < 1e-6);
    // Trying other dates writes nothing.
    let tried = engines(
        &mut k,
        json!({"try_form": {"address": ENGINE, "form": "shkadov-thruster",
            "runs": {"from_s": start + 2 * MYR}}}),
    );
    assert_eq!(tried["engines"][0]["running"], false);
    assert_eq!(tried["engines"].as_array().unwrap().len(), 1);
    assert_eq!(placed(&mut k), moved);
    // Off: to the bit where it was.
    build(&mut k, form(json!({"from_s": start, "off": true})));
    assert_eq!(placed(&mut k), free);
}

#[test]
fn a_jet_draws_its_star_down_at_every_date_and_a_kept_look_ahead_takes_it_once() {
    let mut k = adopted();
    let start = now(&mut k);
    build(
        &mut k,
        json!({"type": "caplan-thruster", "settings": {"mass_flow_kg_s": 5e13},
            "runs": {"from_s": start, "to_s": start + 1000 * MYR}}),
    );
    let read = |k: &mut Kernel, at: i64| {
        let r = send(
            k,
            json!({"op": "resolved_system", "system": SYS, "at_s": at}),
        );
        assert_eq!(r["type"], "system_resolved", "{r}");
        let row = |b: &str| {
            let a = format!("{SYS}/{b}");
            let row = r["facts"].get(&a);
            row.unwrap_or_else(|| {
                panic!(
                    "no {a}: {:?}",
                    r["facts"].as_object().map(|o| o.keys().collect::<Vec<_>>())
                )
            })
            .clone()
        };
        let of = |r: &Value, f: &str| {
            let v = &r[f];
            v.as_f64().unwrap_or_else(|| panic!("no {f}: {r}"))
        };
        let (sun, earth) = (row("star:@sun"), row("body:@earth"));
        // Its light, by its size and its heat.
        let hot = of(&sun, "star.effective_temperature");
        let root = of(&sun, "body.radius") * hot * hot;
        [
            of(&sun, "body.mass"),
            root * root,
            of(&earth, "orbit.semi_major_axis"),
        ]
    };
    let today = read(&mut k, start);
    // 5e13 kg/s for 200 million years is 3.16e29 kg, a sixth of the Sun.
    let then = read(&mut k, start + 200 * MYR);
    let left = 1.0 - 5e13 * 2e8 * 31_557_600.0 / today[0];
    assert!((then[0] / today[0] - left).abs() < 0.01 * left, "{then:?}");
    // The orbit times the mass stays what it was.
    let kept = then[2] * then[0] / (today[2] * today[0]);
    assert!((kept - 1.0).abs() < 1e-9, "{kept}");
    // Light goes by a high power of the mass.
    assert!((0.3..0.75).contains(&(then[1] / today[1])), "{then:?}");
    // A dimmed star's light lifts less gas, so the jet starves long before it
    // has had the 1.58e30 kg a billion years would ask for.
    let then = read(&mut k, start + 1000 * MYR);
    let share = then[0] / today[0];
    assert!((0.4..0.65).contains(&share), "{share}");
    let kept = then[2] * then[0] / (today[2] * today[0]);
    assert!((kept - 1.0).abs() < 1e-9, "{kept}");

    let spec = send(&mut k, json!({"op": "resolved_system", "system": SYS}))["spec"].clone();
    let age = num(&spec["age_myr"]);
    let r = send(
        &mut k,
        json!({"op": "look_ahead", "system": spec, "target_myr": age + 500.0}),
    );
    assert_eq!(r["type"], "looked_ahead", "{r}");
    let kinds: Vec<&str> = r["events"]
        .as_array()
        .unwrap()
        .iter()
        .map(|e| e["kind"].as_str().unwrap())
        .collect();
    assert!(kinds.contains(&"engine_starts"), "{kinds:?}");
    let c = send(
        &mut k,
        json!({"op": "commit_look_ahead", "branch": r["branch"], "write_back": true}),
    );
    assert_eq!(c["type"], "committed", "{c}");
    // Nothing is drawn twice once the look-ahead is kept.
    let again = read(&mut k, start + 1000 * MYR);
    // Its light moves by a twentieth, as it does with no engine at all: a kept
    // look-ahead writes the model's star over the measured one.
    for ((a, b), most) in again.iter().zip(then).zip([1e-9, 0.06, 1e-3]) {
        assert!((a / b - 1.0).abs() < most, "{again:?} against {then:?}");
    }
}

#[test]
fn an_engine_that_cannot_be_read_is_refused_by_name() {
    let mut k = adopted();
    let r = send(
        &mut k,
        json!({"op": "star_engines", "system": SYS, "try_form": {"form": "space-elevator"}}),
    );
    assert_eq!(r["code"], "bad_engine", "{r}");
    let r = send(
        &mut k,
        json!({"op": "star_engines", "system": SYS, "span_s": 1_000_000_000 * sse_core::time::YEAR_S * 4}),
    );
    assert_eq!(r["code"], "bad_request", "{r}");
}

/// A measured world under a star its engines have drawn on: its temperature
/// answers to the dimmer star and to its wider orbit, each once.
#[test]
fn a_measured_world_cools_once_for_a_drawn_stars_wider_orbits() {
    use crate::sol_tests::{open_sol_with, SOL as REAL};
    let time: Value = serde_json::from_str(sse_builtin::text("packs/base-time/pack.json")).unwrap();
    let mut k = open_sol_with(&[time], &[]);
    let start = now(&mut k);
    let all = send(&mut k, json!({"op": "resolved_system", "system": REAL}));
    let named = |name: &str| {
        let mut rows = all["facts"].as_object().unwrap().iter();
        rows.find(|(_, f)| f["name"] == name).unwrap().0.clone()
    };
    let (sun, earth) = (named("Sun"), named("Earth"));
    let engine = format!("{REAL}/construct:@engine");
    // Its collectors block no light, so only the star and the orbit speak.
    let form = json!({"type": "caplan-thruster", "settings": {"mass_flow_kg_s": 5e13, "cover": 0.0},
        "runs": {"from_s": start, "to_s": start + 1000 * MYR}});
    let r = send(
        &mut k,
        json!({"op": "set_authored_batch", "occurred_at_s": 0, "edits": [
            {"address": engine, "field": "construct.design", "value": {"form": form}},
            {"address": engine, "field": "orbit.host", "value": sun},
        ]}),
    );
    assert!(r["type"] != "error", "{r}");
    let read = |k: &mut Kernel, at: i64| {
        let r = send(
            k,
            json!({"op": "resolved_system", "system": REAL, "at_s": at}),
        );
        let of = |a: &str, f: &str| num(&r["facts"][a][f]);
        let hot = of(&sun, "star.effective_temperature");
        let root = of(&sun, "body.radius") * hot * hot;
        // Bare warmth goes as the square root of the light's root over the distance.
        let bare = (root / of(&earth, "orbit.semi_major_axis")).sqrt();
        (of(&earth, "planet.surface_temperature"), bare)
    };
    let (t0, b0) = read(&mut k, start);
    let (t1, b1) = read(&mut k, start + 200 * MYR);
    let (got, want) = (t1 / t0, b1 / b0);
    assert!(want < 0.9, "{want}");
    assert!((got / want - 1.0).abs() < 1e-3, "{got} for {want}");
}
