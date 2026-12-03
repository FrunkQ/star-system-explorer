//! `lab_giants`: the giant lab's rows, each giant made from dials and read by the weather as any giant is.

fn send(k: &mut crate::Kernel, req: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

fn kernel() -> crate::Kernel {
    let root = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    let pack: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(root.join("packs/base-physics/pack.json")).unwrap(),
    )
    .unwrap();
    let mut k = crate::Kernel::new();
    let r = send(
        &mut k,
        serde_json::json!({"op":"load_stack","packs":[pack]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    k
}

/// Hydrogen and helium in Jupiter's ratio round the trace gases given.
fn mix(trace: &[(&str, f64)]) -> serde_json::Value {
    let t: f64 = trace.iter().map(|x| x.1).sum();
    let mut m = serde_json::json!({"h2": (1.0 - t) * 0.86, "he": (1.0 - t) * 0.14});
    for (g, x) in trace {
        m[*g] = serde_json::json!(x);
    }
    m
}

fn lab(k: &mut crate::Kernel, cells: serde_json::Value) -> Vec<serde_json::Value> {
    let r = send(
        k,
        serde_json::json!({"op":"lab_giants","base_age_myr":4570.0,"cells":cells}),
    );
    assert_eq!(r["type"], "lab_giants", "{r}");
    assert_eq!(r["base"], "Jupiter", "{r}");
    assert!(r["refused"].as_array().unwrap().is_empty(), "{r}");
    r["cells"].as_array().unwrap().clone()
}

fn condensates(c: &serde_json::Value) -> Vec<String> {
    c["decks"]
        .as_array()
        .unwrap()
        .iter()
        .map(|d| d["condensate"].as_str().unwrap().to_string())
        .collect()
}

const JOVIAN: [(&str, f64); 3] = [("ch4", 0.003), ("nh3", 0.00026), ("h2s", 0.00008)];

#[test]
fn one_jovian_air_cooled_grows_decks_from_its_own_mix() {
    let mut k = kernel();
    let cells: Vec<_> = [220.0, 165.0, 110.0, 80.0]
        .iter()
        .map(|t| serde_json::json!({"label": format!("{t} K"), "t_k": t, "gases": mix(&JOVIAN)}))
        .collect();
    let out = lab(&mut k, serde_json::json!(cells));
    assert_eq!(out.len(), 4);
    for c in &out {
        // The temperature asked is the one the weather reads, and the starlight gives it.
        let t = c["conditions"]["t_surface_k"].as_f64().unwrap();
        assert!((t - c["t_k"].as_f64().unwrap()).abs() < 1e-9, "{c}");
        assert!(c["conditions"]["flux_w_m2"].as_f64().unwrap() >= 0.0, "{c}");
        // Decks from the mix, not the temperature table (the observed main cloud, P3, is neither).
        for d in c["decks"].as_array().unwrap() {
            assert!(d["from_mix"] == true || d["observed"] == true, "{c}");
        }
    }
    // The coldest holds more decks than the warmest: cooling the same air condenses more of it.
    let mixed = |c: &serde_json::Value| -> Vec<String> {
        condensates(c)
            .into_iter()
            .filter(|n| n != "main cloud")
            .collect()
    };
    let warm = mixed(&out[0]);
    let cold = mixed(&out[3]);
    assert!(cold.len() > warm.len(), "220 K {warm:?}, 80 K {cold:?}");
}

#[test]
fn methane_switches_on_only_when_cold_enough() {
    let mut k = kernel();
    let cells: Vec<_> = [140.0, 60.0]
        .iter()
        .map(|t| serde_json::json!({"label": format!("{t} K"), "t_k": t, "gases": mix(&[("ch4", 0.023)])}))
        .collect();
    let out = lab(&mut k, serde_json::json!(cells));
    let methane = |c: &serde_json::Value| {
        c["decks"]
            .as_array()
            .unwrap()
            .iter()
            .any(|d| d["gases"].as_array().unwrap().iter().any(|g| g == "ch4"))
    };
    assert!(!methane(&out[0]), "no methane deck at 140 K: {}", out[0]);
    assert!(methane(&out[1]), "a methane deck at 60 K: {}", out[1]);
}

#[test]
fn the_same_temperature_quoted_deeper_is_colder_at_one_bar() {
    let mut k = kernel();
    let cells: Vec<_> = [0.1, 1.0, 20.0]
        .iter()
        .map(|p| serde_json::json!({"label": format!("{p} bar"), "t_k": 150.0, "at_bar": p, "gases": mix(&JOVIAN)}))
        .collect();
    let out = lab(&mut k, serde_json::json!(cells));
    let t: Vec<f64> = out.iter().map(|c| c["t_k"].as_f64().unwrap()).collect();
    assert!(t[0] > t[1] && t[1] > t[2], "{t:?}");
    assert!((t[1] - 150.0).abs() < 1e-9, "{t:?}");
    // Absolute: 150 K at 20 bar is below 75 K at 1 bar for a hydrogen air (κ near 2/7).
    assert!(t[2] < 75.0, "{t:?}");
}

#[test]
fn a_young_giant_is_warmer_from_its_own_heat() {
    let mut k = kernel();
    let cells: Vec<_> = [10.0, 1000.0, 4570.0]
        .iter()
        .map(|a| serde_json::json!({"label": format!("{a} Myr"), "age_myr": a, "gases": mix(&JOVIAN)}))
        .collect();
    let out = lab(&mut k, serde_json::json!(cells));
    let t: Vec<f64> = out.iter().map(|c| c["t_k"].as_f64().unwrap()).collect();
    let f: Vec<f64> = out
        .iter()
        .map(|c| c["conditions"]["internal_flux_w_m2"].as_f64().unwrap())
        .collect();
    assert!(t[0] > t[1] && t[1] > t[2], "{t:?}");
    assert!(f[0] > f[1] && f[1] > f[2], "{f:?}");
    // Today it is the base itself: Jupiter's measured 1 bar temperature and heat.
    assert!((t[2] - 165.0).abs() < 1e-6, "{t:?}");
    assert!((f[2] - 5.4).abs() < 1e-9, "{f:?}");
    // At 10 Myr its own heat is hundreds of times today's (t^-1.3 over 457 times the age).
    assert!(f[0] > 500.0 * f[2], "{f:?}");
}

#[test]
fn a_cell_without_what_it_needs_says_why_and_the_rest_are_made() {
    let mut k = kernel();
    let r = send(
        &mut k,
        serde_json::json!({"op":"lab_giants","cells":[
            {"label":"empty","gases":{},"t_k":100.0},
            {"label":"no base age","gases":mix(&JOVIAN),"age_myr":10.0},
            {"label":"fine","gases":mix(&JOVIAN),"t_k":120.0}
        ]}),
    );
    assert_eq!(r["type"], "lab_giants", "{r}");
    assert_eq!(r["cells"].as_array().unwrap().len(), 1, "{r}");
    let refused = r["refused"].as_array().unwrap();
    assert_eq!(refused.len(), 2, "{r}");
    assert_eq!(refused[0]["label"], "empty");
    assert_eq!(refused[1]["label"], "no base age");
    let r = send(
        &mut k,
        serde_json::json!({"op":"lab_giants","base":"Earth","cells":[]}),
    );
    assert_eq!(r["type"], "error", "{r}");
}

#[test]
fn the_weather_reads_a_lab_giant_as_any_giant() {
    let mut k = kernel();
    let out = lab(
        &mut k,
        serde_json::json!([{"label":"Neptune-ish","t_k":72.0,"gases":mix(&[("ch4", 0.023)])}]),
    );
    let r = send(
        &mut k,
        serde_json::json!({"op":"weather","want":"field","conditions":out[0]["conditions"],"tile":[0,0,0,0],"n":4}),
    );
    assert_eq!(r["type"], "weather_read", "{r}");
    assert_eq!(r["world"], "Neptune-ish", "{r}");
}
