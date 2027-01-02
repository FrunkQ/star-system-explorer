//! GU10d: a world's record caves, found once and the same from every site.

use crate::sol_tests::{open_sol, SOL};
use sse_core::math as m;

fn ask(k: &mut crate::Kernel, a: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&a.to_string())).expect("json")
}

fn found(k: &mut crate::Kernel, body: &str) -> Vec<serde_json::Value> {
    let r = ask(
        k,
        serde_json::json!({"op":"record_caves","system":SOL,"body":body,"quick":true}),
    );
    assert_eq!(r["type"], "record_caves_found", "{r}");
    r["found"]["caves"].as_array().cloned().unwrap_or_default()
}

fn num(v: &serde_json::Value, k: &str) -> f64 {
    v[k].as_f64().unwrap_or(f64::NAN)
}

#[test]
fn a_world_with_wet_soluble_rock_has_one_deepest_cave_in_one_piece() {
    let mut k = open_sol(&[]);
    for (b, least) in [("body:earth", 300.0), ("body:saturn/body:titan", 1000.0)] {
        let body = format!("{SOL}/{b}");
        let caves = found(&mut k, &body);
        assert_eq!(caves.len(), 1, "{b}: one deepest cave");
        let c = &caves[0];
        if let Ok(to) = std::env::var("RECORD_CAVE_TO") {
            std::fs::write(
                format!("{to}/{}.json", b.replace(['/', ':'], "-")),
                c.to_string(),
            )
            .unwrap();
        }
        assert!(num(c, "depth_m") > least, "{b}: {} m", num(c, "depth_m"));
        assert!(c["label"]["notable"] == true, "{}", c["label"]);
        let parts = c["parts"].as_array().unwrap();
        // One way in, open to the sky, and everything below it under rock.
        let open: Vec<_> = parts.iter().filter(|p| p["open"] == true).collect();
        assert_eq!(open.len(), 1);
        // Every part starts inside one made before it.
        for (i, p) in parts.iter().enumerate().skip(1) {
            let a = &p["points"][0];
            let (x, y, z) = (num(a, "x_m"), num(a, "y_m"), num(a, "floor_m"));
            let reach = num(p, "half_m");
            let joined = parts[..i].iter().any(|q| {
                let pts = q["points"].as_array().unwrap();
                pts.iter().any(|n| {
                    m::hypot(num(n, "x_m") - x, num(n, "y_m") - y) < num(q, "half_m") + reach
                        && num(n, "floor_m") - 0.5 <= z + num(p, "high_m")
                        && num(n, "floor_m") + num(q, "high_m") >= z
                })
            });
            assert!(joined, "{b}: part {i} ({}) stands alone", p["kind"]);
        }
        // The land over it keeps a roof on every part but the way in.
        for p in parts.iter().filter(|p| p["open"] != true) {
            for n in p["points"].as_array().unwrap() {
                assert!(
                    num(n, "floor_m") + num(p, "high_m") < num(c, "ground_m"),
                    "{b}: {} breaks out",
                    p["id"]
                );
            }
        }
        // The same cave measured from a site beside it.
        let near = ask(
            &mut k,
            serde_json::json!({"op":"record_caves","system":SOL,"body":body,"quick":true,
                "lat_deg":num(c,"lat_deg") + 0.01,"lon_deg":num(c,"lon_deg")}),
        );
        let r = &near["found"]["caves"][0];
        assert_eq!(r["id"], c["id"]);
        assert_eq!(r["depth_m"], c["depth_m"]);
        let south = num(&r["parts"][0]["points"][0], "y_m");
        assert!(south < -100.0, "its way in lies south of the site: {south}");
        assert!(
            c["beds"]["bed_m"].is_number(),
            "{b}: no layers in its walls"
        );
    }
}

#[test]
fn a_world_with_no_wet_soluble_rock_has_no_such_cave() {
    let mut k = open_sol(&[]);
    for b in ["body:mars", "body:venus"] {
        assert!(found(&mut k, &format!("{SOL}/{b}")).is_empty(), "{b}");
    }
}
