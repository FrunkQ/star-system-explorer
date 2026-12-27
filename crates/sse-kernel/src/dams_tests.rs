use serde_json::json;

fn ask(k: &mut crate::Kernel, q: serde_json::Value) -> serde_json::Value {
    let r = crate::sol_tests::send(k, q);
    assert_eq!(r["type"], "dams_read", "{r}");
    r["dams"].clone()
}

/// The places found hold their lakes, the same wall asked for by its line
/// holds the same one, and a wall through a place's own foot is as short.
#[test]
fn the_best_places_hold_a_lake_and_the_same_wall_holds_the_same_one() {
    let mut k = crate::Kernel::new();
    let found = ask(
        &mut k,
        json!({"op":"read_dams","fixture":"Earth","quick":true,"height_m":40.0,"most":3}),
    );
    let dams = found["dams"].as_array().unwrap();
    assert!(!dams.is_empty(), "{found}");
    for d in dams {
        let n = |v: &serde_json::Value| v.as_f64().unwrap();
        let (crest, foot, lake) = (n(&d["crest_m"]), n(&d["foot_m"]), &d["lake"]);
        // The wall is measured from the river, and stands on the lowest ground.
        assert!((crest - foot - 40.0).abs() < 2.0, "{d}");
        let deep = n(&lake["level_m"]) - foot;
        assert!((28.0..=crest - foot - 3.0 + 1e-6).contains(&deep), "{deep}");
        assert!(n(&lake["volume_m3"]) > 0.0 && lake["runs_on"] == false);
        // The push on the wall goes as the depth squared.
        let holds = &lake["holds"];
        let push = 0.5 * n(&holds["foot_pressure_pa"]) * deep;
        assert!((n(&holds["push_n_m"]) / push - 1.0).abs() < 1e-9, "{holds}");
        let again = ask(
            &mut k,
            json!({"op":"read_dams","fixture":"Earth","quick":true,"wall":d["wall"],"crest_m":crest}),
        );
        let l = &again["dams"][0]["lake"];
        assert!((n(&l["level_m"]) - n(&lake["level_m"])).abs() < 0.5);
        assert!(
            (n(&l["area_m2"]) / n(&lake["area_m2"]) - 1.0).abs() < 0.2,
            "{l}"
        );
        let through = ask(
            &mut k,
            json!({"op":"read_dams","fixture":"Earth","quick":true,"through":d["foot"],"height_m":40.0}),
        );
        let t = &through["dams"][0];
        assert!(n(&t["length_m"]) < 1.3 * n(&d["length_m"]), "{t}");
        // Pressed part way up the valley's side, the height still counts from the river.
        let at = |i: usize, k: usize| n(&d["wall"][i][k]);
        let side: Vec<f64> = (0..2)
            .map(|k| n(&d["foot"][k]) + 0.4 * (at(1, k) - n(&d["foot"][k])))
            .collect();
        let r = ask(
            &mut k,
            json!({"op":"read_dams","fixture":"Earth","quick":true,"through":side,"height_m":40.0}),
        );
        for t in r["dams"].as_array().unwrap() {
            let high = n(&t["crest_m"]) - n(&t["foot_m"]);
            assert!((high - 40.0).abs() < 2.0, "{t}");
        }
    }
}

/// A search kept near some places finds the ones there and no others.
#[test]
fn a_search_keeps_near_the_places_named() {
    let mut k = crate::Kernel::new();
    let q = |near: Option<serde_json::Value>| {
        let mut q =
            json!({"op":"read_dams","fixture":"Earth","quick":true,"height_m":40.0,"most":4});
        if let Some(n) = near {
            q["near"] = n;
            q["within_m"] = json!(5000.0);
        }
        q
    };
    let all = ask(&mut k, q(None));
    let last = all["dams"].as_array().unwrap().last().unwrap().clone();
    let there = ask(&mut k, q(Some(json!([last["foot"]]))));
    assert_eq!(there["dams"][0]["foot"], last["foot"], "{there}");
    let pole = ask(&mut k, q(Some(json!([[90.0, 0.0]]))));
    assert_eq!(pole["dams"], json!([]));
    assert!(pole["why"].as_str().unwrap().contains("near there"));
}

/// A world with no river valleys says so; a plain has no wall to offer.
#[test]
fn where_no_wall_fits_it_says_why() {
    let mut k = crate::Kernel::new();
    let r = ask(
        &mut k,
        json!({"op":"read_dams","fixture":"Moon","quick":true}),
    );
    assert_eq!(r["dams"], json!([]));
    assert!(
        r["why"].as_str().unwrap().contains("no river valley"),
        "{r}"
    );
}
