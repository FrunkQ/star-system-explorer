//! The corona carriers (`store-packs/corona-carriers`) load over the base packs and the starship parts pack, and the
//! kernel sums every ship whole. A star carrier holds the antimatter for a full run, makes the power that keeps it, and
//! has the blades to shed what the projector leaves behind.

use serde_json::{json, Value as J};
use sse_kernel::Kernel;
use std::path::PathBuf;

fn read(rel: &str) -> J {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .join(rel);
    serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()
}

fn ask(k: &mut Kernel, v: J) -> J {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

/// Least and most push with full tanks, in g.
const PUSH: [(&str, f64, f64); 5] = [
    ("plated-carrier", 0.8, 1.6),
    ("racked-carrier", 0.8, 1.6),
    ("gallery-lighter", 1.2, 3.0),
    ("rack-frigate", 1.5, 5.0),
    ("antimatter-tender", 1.0, 4.0),
];

#[test]
fn every_ship_is_summed() {
    let mut k = Kernel::new();
    let set = read("store-packs/corona-carriers/pack.json");
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [
            read("packs/base-reference/pack.json"),
            read("packs/base-tech/pack.json"),
            read("packs/base-parts/pack.json"),
            read("store-packs/starship-parts/pack.json"),
            set
        ]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = ask(&mut k, json!({"op": "check_set", "pack": set}));
    assert_eq!(r["check"]["problems"], json!([]), "{r}");
    let designs = set["provides"]["other"]["designs"].as_array().unwrap();
    assert_eq!(designs.len(), PUSH.len());
    let mut wrong = vec![];
    for (job, least, most) in PUSH {
        let id = format!("sse.corona-carriers.{job}");
        let r = ask(&mut k, json!({"op": "ship_sums", "design": id}));
        assert_eq!(r["type"], "ship_sums_are", "{r}");
        let (t, rec) = (&r["sums"]["totals"], &r["sums"]["record"]);
        println!(
            "{job}: dry {} t, propellant {} t, exhaust {} km/s, {} g, radiators {} m2, power {} W, keep {} W, gaps {}, running {}, unmassed {}",
            t["dry_t"], t["propellant_t"], t["exhaust_km_s"], rec["accel_g"], t["radiator_m2"], t["electric_w"], t["keep_w"], t["gaps"], t["running"], t["unmassed"]
        );
        if t["gaps"] != json!([]) {
            wrong.push(format!("{job}: {}", t["gaps"]));
        }
        let g = rec["accel_g"].as_f64().unwrap_or(0.0);
        if !(least..most).contains(&g) {
            wrong.push(format!("{job}: {g} g"));
        }
        if job.ends_with("carrier") {
            // The voyage planner's ship is this same ship.
            let nav = &set["provides"]["other"]["nav_ships"]["ships"][&id];
            let dry = t["dry_t"].as_f64().unwrap() + nav["cargo_t"].as_f64().unwrap();
            let wet = dry + t["propellant_t"].as_f64().unwrap();
            for (what, sum) in [("dry_t", dry), ("wet_t", wet), ("accel_g", g)] {
                let said = nav[what].as_f64().unwrap();
                assert!(
                    (said / sum - 1.0).abs() < 0.01,
                    "{job}: {what} {said}, its parts say {sum}"
                );
            }
            let run = &t["running"][0];
            let days = run["endurance_s"].as_f64().unwrap() / 86400.0;
            assert!((61.0..70.0).contains(&days), "{job}: {days} days");
            // Both faces at 1,500 K, for the hundredth of its power the projector leaves aboard.
            let need = run["heat_w"].as_f64().unwrap()
                / (2.0 * 5.670374419e-8 * 0.9 * (1500.0 * 1500.0 * 1500.0 * 1500.0));
            let has = t["radiator_m2"].as_f64().unwrap();
            if has < need {
                wrong.push(format!("{job}: {has} m2 of blade, needs {need}"));
            }
        }
    }
    assert!(wrong.is_empty(), "{wrong:#?}");
}

/// The carriers cross between stars by their own rule: they fall to the star first, then hold 43 times light, and no
/// leg is longer than their flasks last.
#[test]
fn the_carriers_dive_and_cross() {
    let set = read("store-packs/corona-carriers/pack.json");
    let other = &set["provides"]["other"];
    let rule: sse_nav::ftl::FtlRule =
        serde_json::from_value(other["ftl_rules"][0].clone()).unwrap();
    let rules = sse_nav::ftl::FtlRules([(rule.id.clone(), rule)].into());
    let stars: Vec<sse_nav::voyage::VoyageSystem> = [("home", 0.0), ("near", 2.0), ("far", 5.0)]
        .iter()
        .map(|(id, x)| {
            serde_json::from_value(json!({"id": id, "name": id, "xyz_pc": [x, 0.0, 0.0],
                "star": {"mass_msun": 1.0, "radius_rsun": 1.0, "luminosity_lsun": 1.0}}))
            .unwrap()
        })
        .collect();
    let ships = other["nav_ships"]["ships"].as_object().unwrap();
    assert_eq!(ships.len(), 2);
    for (id, ship) in ships {
        let ship: sse_nav::Ship = serde_json::from_value(ship.clone()).unwrap();
        let drive = rules.drive(&ship).unwrap();
        let go = |goal: &str| {
            sse_nav::voyage::plan(
                &ship,
                drive.as_ref(),
                &stars,
                "home",
                &sse_nav::voyage::Goal::To(goal.into()),
                &sse_nav::voyage::Options {
                    minimise: sse_nav::voyage::Minimise::HomeTime,
                    gambles: false,
                    settings: Default::default(),
                },
            )
        };
        let v = go("near").unwrap();
        let l = &v.legs[0];
        println!("{id}: {}", l.words);
        assert_eq!(l.means, "ftl", "{id}");
        // Two parsecs at 43 times light is 55.4 days, and the fall to the star comes on top.
        assert!(
            l.home_days > 55.4 && l.home_days < 65.0,
            "{id}: {} days",
            l.home_days
        );
        assert!(
            (l.jump_fuel_t - 0.0533).abs() < 0.0002,
            "{id}: {} t",
            l.jump_fuel_t
        );
        // Five parsecs off: whatever way it finds, no leg by the star drive is longer than its flasks last.
        if let Ok(v) = go("far") {
            for l in v.legs.iter().filter(|l| l.means == "ftl") {
                assert!(l.jump_fuel_t < 0.0617, "{id}: {}", l.words);
            }
            println!(
                "{id}: {:?}",
                v.legs.iter().map(|l| &l.words).collect::<Vec<_>>()
            );
        }
    }
}
