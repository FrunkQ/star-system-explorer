//! `star_zones`: the Sun's lines and liquid-water zone land where the
//! published figures put them, a cooler star's move in, and a pack's
//! coefficients replace the base pack's.

fn ask(k: &mut crate::Kernel, l: f64, t: f64) -> serde_json::Value {
    if k.water_zone.is_none() {
        k.water_zone = crate::zones::from_packs(&[sse_climate::base_pack()]);
    }
    serde_json::from_str(&k.handle_json(
        &serde_json::json!({"op": "star_zones", "luminosity_w": l, "teff_k": t}).to_string(),
    ))
    .unwrap()
}

fn line(r: &serde_json::Value, key: &str) -> f64 {
    r["zones"]["lines"]
        .as_array()
        .unwrap()
        .iter()
        .find(|l| l["key"] == key)
        .unwrap()["au"]
        .as_f64()
        .unwrap()
}

#[test]
fn the_suns_zones_are_where_the_published_figures_put_them() {
    let mut k = crate::Kernel::new();
    let r = ask(&mut k, 3.828e26, 5772.0);
    assert_eq!(r["type"], "zones_read", "{r}");
    let wz = &r["zones"]["water_zone"];
    // Kopparapu et al. 2014: 0.95 au (runaway, 1 Earth mass) to 1.67 au (maximum greenhouse).
    let (i, o) = (
        wz["inner_au"].as_f64().unwrap(),
        wz["outer_au"].as_f64().unwrap(),
    );
    assert!((i - 0.951).abs() < 0.005, "inner {i}");
    assert!((o - 1.676).abs() < 0.005, "outer {o}");
    assert_eq!(wz["outside_fits"], false);
    // A bare grain: 278.6 K at 1 au, falling as the square root of distance.
    let water = line(&r, "water");
    let ratio = 278.6_f64 / 135.0;
    assert!(
        (water - ratio * ratio).abs() < 0.02,
        "water ice line {water}"
    );
    let rock = line(&r, "rock");
    assert!(rock > 0.03 && rock < 0.05, "rock line {rock}");
    assert!(
        rock < line(&r, "soot") && line(&r, "soot") < i && o < water && water < line(&r, "co2")
    );
}

#[test]
fn a_red_dwarfs_zones_sit_close_in_and_a_white_dwarf_is_read_at_the_fits_end() {
    let mut k = crate::Kernel::new();
    let red = ask(&mut k, 0.02 * 3.828e26, 3300.0);
    let i = red["zones"]["water_zone"]["inner_au"].as_f64().unwrap();
    assert!(i > 0.1 && i < 0.2, "inner {i}");
    let wd = ask(&mut k, 1e-3 * 3.828e26, 12000.0);
    assert_eq!(wd["zones"]["water_zone"]["outside_fits"], true, "{wd}");
    assert_eq!(wd["zones"]["water_zone"]["teff_fitted"], 7200.0);
    let bad = ask(&mut k, 0.0, 5772.0);
    assert_eq!(bad["code"], "bad_star", "{bad}");
}

#[test]
fn a_packs_water_zone_replaces_the_base_packs() {
    let mut v = crate::zones::from_packs(&[sse_climate::base_pack()]).unwrap();
    let base = crate::zones::settings(Some(&v)).unwrap().unwrap();
    v["inner"]["s_sun"] = serde_json::json!(4.0 * base.inner.s_sun);
    let edited = crate::zones::settings(Some(&v)).unwrap().unwrap();
    let a = crate::zones::star_zones(3.828e26, 5780.0, Some(&base)).unwrap();
    let b = crate::zones::star_zones(3.828e26, 5780.0, Some(&edited)).unwrap();
    let (ia, ib) = (
        a["water_zone"]["inner_au"].as_f64().unwrap(),
        b["water_zone"]["inner_au"].as_f64().unwrap(),
    );
    assert!((ib - ia / 2.0).abs() < 1e-6, "{ia} {ib}");
}

#[test]
fn with_no_pack_giving_the_fits_the_lines_still_come_and_the_zone_says_why_not() {
    let r = crate::zones::star_zones(3.828e26, 5772.0, None).unwrap();
    assert!(r["water_zone"].is_null(), "{r}");
    assert_eq!(r["lines"].as_array().unwrap().len(), 5);
    assert!(r["notes"][1].as_str().unwrap().contains("water_zone"));
}

#[test]
fn an_offered_block_is_used_only_while_the_stack_gives_none() {
    let base = crate::zones::from_packs(&[sse_climate::base_pack()]).unwrap();
    let mut doubled = base.clone();
    doubled["inner"]["s_sun"] = serde_json::json!(4.0 * base["inner"]["s_sun"].as_f64().unwrap());
    let inner = |k: &mut crate::Kernel, offered: &serde_json::Value| -> f64 {
        let r: serde_json::Value = serde_json::from_str(&k.handle_json(
            &serde_json::json!({"op": "star_zones", "luminosity_w": 3.828e26, "teff_k": 5772.0, "offered": offered}).to_string(),
        ))
        .unwrap();
        r["zones"]["water_zone"]["inner_au"]
            .as_f64()
            .unwrap_or(f64::NAN)
    };
    let mut k = crate::Kernel::new();
    assert!(k.water_zone.is_none());
    let offered = inner(&mut k, &base);
    assert!(offered > 0.9 && offered < 1.0, "{offered}");
    k.water_zone = Some(base.clone());
    let stacked = inner(&mut k, &doubled);
    assert!(
        (stacked - offered).abs() < 1e-12,
        "the stack's block wins: {stacked} {offered}"
    );
}
