//! "From here": the light at every level of a giant's air (FH1 to FH3), held
//! to the Galileo probe's sounding and to what the physics must do.

use serde_json::Value;
use sse_core::math::ln;

fn kernel() -> crate::Kernel {
    let root = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    let pack = |p: &str| -> Value {
        serde_json::from_str(&std::fs::read_to_string(root.join(p)).unwrap()).unwrap()
    };
    let mut k = crate::Kernel::new();
    let r: Value = serde_json::from_str(
        &k.handle_json(
            &serde_json::json!({"op":"load_stack","packs":[pack("packs/base-physics/pack.json")]})
                .to_string(),
        ),
    )
    .unwrap();
    assert_eq!(r["type"], "stack_loaded", "{r}");
    k
}

fn read(ask: Value) -> Value {
    let mut k = kernel();
    let r: Value = serde_json::from_str(&k.handle_json(&ask.to_string())).unwrap();
    assert_eq!(r["type"], "weather_read", "{r}");
    r["data"].clone()
}

fn jupiter() -> Value {
    read(
        serde_json::json!({"op":"weather","want":"from_here","world":"Jupiter","lat":5.0,"lon":0.0,"day":0.0}),
    )
}

fn f(v: &Value) -> f64 {
    v.as_f64().unwrap()
}

/// The level nearest a pressure.
fn at(d: &Value, p: f64) -> Value {
    d["levels"]
        .as_array()
        .unwrap()
        .iter()
        .min_by(|a, b| {
            ln(f(&a["p_bar"]) / p)
                .abs()
                .total_cmp(&ln(f(&b["p_bar"]) / p).abs())
        })
        .unwrap()
        .clone()
}

#[test]
fn jupiter_s_column_follows_the_galileo_probe() {
    let d = jupiter();
    // Seiff et al. 1998 (JGR 103, 22857, abstract): 429 K at 22 bar, 133 km
    // below the 1 bar level. The column is the dry adiabat from the weather's
    // 1 bar temperature, so it comes within a few per cent.
    let levels = d["levels"].as_array().unwrap();
    let (mut lo, mut hi) = (&levels[0], &levels[0]);
    for w in levels.windows(2) {
        if f(&w[0]["p_bar"]) <= 22.0 && f(&w[1]["p_bar"]) >= 22.0 {
            (lo, hi) = (&w[0], &w[1]);
        }
    }
    let s = ln(22.0 / f(&lo["p_bar"])) / ln(f(&hi["p_bar"]) / f(&lo["p_bar"]));
    let t = f(&lo["t_k"]) + s * (f(&hi["t_k"]) - f(&lo["t_k"]));
    let z = f(&lo["z_m"]) + s * (f(&hi["z_m"]) - f(&lo["z_m"]));
    assert!((t / 429.0 - 1.0).abs() < 0.06, "{t} K at 22 bar");
    assert!((z / -133_000.0 - 1.0).abs() < 0.12, "{z} m at 22 bar");
    // Heights fall as pressure rises, and 1 bar is height zero.
    for w in levels.windows(2) {
        assert!(f(&w[1]["z_m"]) < f(&w[0]["z_m"]));
    }
    assert!(f(&at(&d, 1.0)["z_m"]).abs() < 8000.0);
}

#[test]
fn the_named_levels_come_from_the_column() {
    let d = jupiter();
    let named = d["named"].as_array().unwrap();
    let find = |id: &str| named.iter().find(|n| n["id"] == id).cloned();
    // The 20 °C level: where the air passes 20 °C (FH design: near 5 to 7 bar on Jupiter).
    let s = find("warm-20c").expect("a 20 °C level");
    assert!((4.0..10.0).contains(&f(&s["p_bar"])), "{s}");
    // Every deck the weather draws there has a top and a base on the line, the top above the base.
    let decks: Vec<&Value> = d["decks"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|x| x["haze"] == false)
        .collect();
    assert!(!decks.is_empty());
    for dk in decks {
        assert!(f(&dk["top_bar"]) < f(&dk["base_bar"]));
        assert!(f(&dk["top_z_m"]) > f(&dk["base_z_m"]));
        assert!(f(&dk["per_m"][1]) > 0.0);
    }
    // The column ends where it is worked out to, and says why.
    let end = find("checked-ends").unwrap();
    assert_eq!(f(&end["p_bar"]), f(&d["ends_bar"]));
    assert!(d["ends_why"]
        .as_str()
        .unwrap()
        .contains("equation of state"));
    // Named levels run top down.
    for w in named.windows(2) {
        assert!(f(&w[0]["p_bar"]) <= f(&w[1]["p_bar"]));
    }
}

#[test]
fn daylight_fades_going_down_and_the_glow_grows() {
    let d = jupiter();
    let levels = d["levels"].as_array().unwrap();
    // The star's beam only dims going down, and is gone long before the bottom
    // (to within the eye's colour matrix rounding a vanished beam).
    let speck = 1e-9 * f(&levels[0]["sun_rgb"][1]);
    for w in levels.windows(2) {
        let (a, b) = (&w[0]["sun_rgb"], &w[1]["sun_rgb"]);
        for (x, y) in a.as_array().unwrap().iter().zip(b.as_array().unwrap()) {
            assert!(f(y) <= f(x) + speck);
        }
    }
    let top = &levels[0];
    let deep = levels.last().unwrap();
    assert!(f(&deep["sun_rgb"][1]) < 1e-6 * f(&top["sun_rgb"][1]));
    // The air's own glow is far brighter deep down than near the top (Kirchhoff: hotter, and more of it).
    assert!(f(&deep["glow_up_rgb"][0]) > 100.0 * f(&at(&d, 1.0)["glow_up_rgb"][0]));
    // The beam at the top is the star's light at the world's distance: Jupiter gets about 1/27 of Earth's sunlight.
    let star = f(&d["star_rgb"][1]);
    assert!((star * 27.0 - 1.0).abs() < 0.2, "{star}");
}

#[test]
fn venus_is_read_down_to_its_ground() {
    let d = read(
        serde_json::json!({"op":"weather","want":"from_here","world":"Venus","lat":5.0,"lon":0.0,"day":0.0}),
    );
    let levels = d["levels"].as_array().unwrap();
    let foot = levels.last().unwrap();
    // About a tenth of the daylight over the clouds gets down to the ground, and it is orange there: the thick air
    // under the clouds scatters the blue back (Venera 13 and 14 saw it so).
    let (over, under) = (f(&levels[0]["eye_lux"]), f(&foot["eye_lux"]));
    assert!((0.02..0.2).contains(&(under / over)), "{under} of {over}");
    let sky = foot["sky_rgb"].as_array().unwrap();
    assert!(
        f(&sky[0]) > 1.5 * f(&sky[1]) && f(&sky[1]) > 1.5 * f(&sky[2]),
        "{sky:?}"
    );
}

#[test]
fn a_world_with_next_to_no_air_keeps_its_standing_view() {
    let mut k = kernel();
    let r: Value = serde_json::from_str(&k.handle_json(
        &serde_json::json!({"op":"weather","want":"from_here","world":"Mars","lat":0.0,"lon":0.0,"day":0.0}).to_string(),
    ))
    .unwrap();
    assert_eq!(r["code"], "no_column", "{r}");
}

/// Writes Jupiter's column for the renderer's own checks: `FH_DUMP=path cargo test -p sse-kernel dump_jupiter -- --ignored`.
#[test]
#[ignore]
fn dump_jupiter() {
    if let Ok(path) = std::env::var("FH_DUMP") {
        std::fs::write(path, jupiter().to_string()).unwrap();
    }
}

#[test]
fn snow_falls_under_a_giants_clouds_and_dries_up_or_melts_into_rain() {
    // Jupiter's air with the water and the sulphur the Galileo probe and Juno put in it, which its plain fixture leaves out.
    let mut c = serde_json::to_value(sse_weather::scenario::fixture("Jupiter")).unwrap();
    c["gases"]["h2o"] = 0.0025.into();
    c["gases"]["h2s"] = 8.0e-5.into();
    let d = read(
        serde_json::json!({"op":"weather","want":"from_here","conditions":c,"lat":5.0,"lon":0.0,"day":0.0}),
    );
    let deck = |has: &str| {
        let all = d["decks"].as_array().unwrap();
        all.iter()
            .find(|k| k["condensate"].as_str().unwrap().contains(has))
            .unwrap_or_else(|| panic!("no {has}"))
            .clone()
    };
    let ammonia = deck("ammonia ice")["falls"].clone();
    assert_eq!(ammonia["kind"], "snow");
    let fell = f(&ammonia["way"]["base_m"]) - f(&ammonia["way"]["dries_m"]);
    assert!((300.0..8000.0).contains(&fell), "{ammonia}");
    // The deep water cloud's snow melts, and its rain dries up far under it: nothing to land on.
    let water = deck("water")["falls"].clone();
    assert!(water["way"]["melts_m"].is_number(), "{water}");
    let fell = f(&water["way"]["base_m"]) - f(&water["way"]["dries_m"]);
    assert!((1000.0..40_000.0).contains(&fell), "{fell} {water}");
    // A solid two gases make: no one has measured how its grains grow, so nothing is said to fall.
    assert!(deck("ammonium").get("falls").is_none(), "{}", d["decks"]);
    let named = d["named"].as_array().unwrap();
    assert!(named
        .iter()
        .any(|n| n["label"] == "The ammonia snow dries up"));
}
