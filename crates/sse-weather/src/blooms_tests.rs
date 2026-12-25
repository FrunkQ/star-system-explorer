use super::*;
use crate::rules::RuleBlock;
use crate::scenario::{base_weather_pack, fixture};

fn pack() -> sse_pack::PackManifest {
    serde_json::from_value(serde_json::json!({
        "format": "sse.pack/2", "id": "fan.test", "version": "0.1.0", "kind": ["universe"], "kernel_range": "^0.1",
        "licence": "test", "provides": { "other": { "weather_blooms": {
            "fan.test.green": { "name": "green things", "gas": "greenium", "optical_depth": 8.0, "at_share": 0.001,
                "at_bar": 0.2, "width_ln_p": 0.5, "cover": 0.6, "colour": [0.1, 0.6, 0.1], "source": "test" },
            "fan.test.red": { "name": "red things", "gas": "redium", "optical_depth": 6.0, "at_share": 0.001,
                "at_bar": 0.1, "width_ln_p": 0.5, "cover": 0.4, "colour": [0.4, 0.02, 0.02], "source": "test" }
        } } }
    }))
    .expect("pack")
}

fn world(green: f64, red: f64) -> Conditions {
    let mut c = fixture("Earth");
    c.gases.insert("greenium".into(), green);
    c.gases.insert("redium".into(), red);
    c
}

/// Depth of each over a grid of the globe, weighted by area: (mean, thinnest, thickest).
fn spread(r: &RuleBlock, c: &Conditions, day: f64, kind: &str) -> (f64, f64, f64) {
    let date = Date { day };
    let p = r.prepare(c, date);
    let systems = r.systems_at(c, &p, date, &[]);
    let (mut sum, mut w, mut lo, mut hi) = (0.0, 0.0, f64::INFINITY, 0.0f64);
    for i in 0..18 {
        let lat = -85.0 + 10.0 * i as f64;
        let a = sse_core::math::cos(lat * sse_core::math::PI / 180.0);
        for j in 0..36 {
            let cell = r.cell_at(c, &p, date, &systems, None, lat, -175.0 + 10.0 * j as f64);
            let t: f64 = cell
                .aerosols
                .iter()
                .filter(|a| a.kind == kind)
                .map(|a| a.optical_depth)
                .sum();
            sum += a * t;
            w += a;
            lo = lo.min(t);
            hi = hi.max(t);
        }
    }
    (sum / w, lo, hi)
}

#[test]
fn patches_cover_what_the_row_says_and_follow_the_amount_in_the_air() {
    let r = RuleBlock::from_packs(&[base_weather_pack(), pack()]).unwrap();
    // Six days, so one lucky patch is not the average.
    let mean = |c: &Conditions, k: &str| {
        (0..6)
            .map(|d| spread(&r, c, 3.0 * d as f64, k).0)
            .sum::<f64>()
            / 6.0
    };
    let green = mean(&world(0.001, 0.001), "green things");
    assert!((green / 8.0 - 0.6).abs() < 0.1, "covers 0.6: {green}");
    let half = mean(&world(0.0005, 0.001), "green things");
    assert!((half / green - 0.5).abs() < 1e-3, "half as much: {half}");
    let (_, lo, hi) = spread(&r, &world(0.001, 0.001), 0.0, "green things");
    assert!(lo < 0.8 && hi > 7.2, "bare air and full patches: {lo} {hi}");
}

#[test]
fn no_world_has_one_unless_its_air_holds_it() {
    let r = RuleBlock::from_packs(&[base_weather_pack(), pack()]).unwrap();
    let base = RuleBlock::from_packs(&[base_weather_pack()]).unwrap();
    assert!(base.blooms.0.is_empty(), "the base packs carry none");
    let date = Date { day: 2.0 };
    let e = fixture("Earth");
    let p = r.prepare(&e, date);
    let s = r.systems_at(&e, &p, date, &[]);
    assert_eq!(
        r.cell_at(&e, &p, date, &s, None, 10.0, 20.0),
        base.cell_at(&e, &p, date, &s, None, 10.0, 20.0)
    );
    // Air too thin to reach its band has none, however much of it there is.
    let mut thin = world(0.001, 0.001);
    thin.pressure_bar = 0.15;
    assert_eq!(spread(&r, &thin, 0.0, "green things").2, 0.0);
    assert!(spread(&r, &thin, 0.0, "red things").2 > 0.0);
}

/// Methane alone does not make Titan's haze: in air rich in carbon dioxide it takes a tenth as much methane.
#[test]
fn organic_haze_needs_a_tenth_as_much_methane_as_carbon_dioxide() {
    let s = crate::scenario::block().settings;
    let hazy = |ch4: f64, co2: f64| {
        let mut c = fixture("Titan");
        c.gases.insert("ch4".into(), ch4);
        c.gases.insert("co2".into(), co2);
        !crate::rules::haze(&s, &c).is_empty()
    };
    assert!(hazy(0.05, 0.0), "Titan's own");
    assert!(hazy(0.12, 0.88) && !hazy(0.07, 0.91));
}
