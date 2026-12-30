//! GZ12: home is one of the web's own galaxies, and every op that reads the
//! campaign's galaxy reads it. Standing rule (grand zoom 6.5): no op falls
//! back to a stand-in place.

use crate::Kernel;

fn open(seed: &str) -> Kernel {
    let mut k = Kernel::new();
    let r = k.handle_json(&format!(
        r#"{{"op":"open_universe","id":"{seed}","seed":"{seed}"}}"#
    ));
    assert!(r.contains("universe_opened"), "{r}");
    k
}

fn ask(k: &mut Kernel, req: &str) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(req)).unwrap()
}

const STAND_IN: &str = "halo:milky-way-like";

#[test]
fn home_is_a_catalogued_halo_that_fits_the_wish() {
    // "gz12c": since 7 Dec 2026 "g3" is one of the few universes (4 in 48)
    // whose home misses the wish.
    let mut k = open("gz12c");
    let r = ask(&mut k, r#"{"op":"home_galaxy"}"#);
    assert_eq!(r["type"], "home_galaxy", "{r}");
    let h = &r["home"];
    let addr = h["halo"].as_str().unwrap();
    assert!(addr.starts_with("u:gz12c/cell:"), "{addr}");
    assert!(!addr.contains(STAND_IN));
    assert_eq!(h["by"], "fixed");
    assert_eq!(h["fits_wish"], true, "{h}");
    let mass = h["mass_msun"].as_f64().unwrap();
    assert!((5.0e11..=2.0e12).contains(&mass), "{mass}");
    assert_eq!(h["neighbour"]["bound"], true);
    // It is one of its own cell's haloes, at the place the cell gives it.
    let cell = ask(
        &mut k,
        &format!(r#"{{"op":"halo_cell","cell":{}}}"#, h["cell"]),
    );
    let found = cell["cell"]["haloes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|x| x["address"] == h["halo"])
        .unwrap_or_else(|| panic!("home not in its cell: {h}"));
    assert_eq!(found["position_mpc"], h["position_mpc"]);
    assert_eq!(found["mass_msun"], h["mass_msun"]);
}

/// The galaxy chart's default, the stars, the sky and a reconstructed
/// origin all read the one home, never the median stand-in.
#[test]
fn every_campaign_galaxy_read_is_home() {
    let mut k = open("g3");
    let home = ask(&mut k, r#"{"op":"home_galaxy"}"#)["home"].clone();
    let addr = home["halo"].as_str().unwrap().to_string();
    let chart = ask(&mut k, r#"{"op":"galaxy_chart"}"#);
    assert_eq!(chart["chart"]["halo"], addr, "{}", chart["chart"]["home"]);
    assert_eq!(chart["chart"]["home"]["halo"], addr);
    let named = ask(&mut k, r#"{"op":"galaxy_chart","halo":"home"}"#);
    assert_eq!(named["chart"]["halo"], addr);
    // A reference galaxy is still there by name, and is not home.
    let dwarf = ask(&mut k, r#"{"op":"galaxy_chart","halo":"dwarf"}"#);
    assert!(dwarf["chart"]["home"].is_null());
    let cell = ask(&mut k, r#"{"op":"star_cell"}"#);
    assert_eq!(cell["cell"]["galaxy"], addr, "{cell}");
    let sky = ask(
        &mut k,
        r#"{"op":"sky_from_here","limit_mag":9,"stars":false}"#,
    );
    let walk = &sky["sky"]["galaxy_walk"];
    assert_eq!(walk["home_mpc"], home["position_mpc"], "{walk}");
    let gals = sky["sky"]["galaxies"].as_array().unwrap();
    assert!(!gals.is_empty());
    for g in gals {
        let a = g["address"].as_str().unwrap_or("");
        assert_ne!(a, addr, "our own halo in our own sky");
        assert!(!a.contains(STAND_IN), "{a}");
    }
    let text = serde_json::to_string(&[&chart, &cell, &sky]).unwrap();
    assert!(!text.contains(STAND_IN), "a stand-in place leaked");
}

/// "Make this home": the GM's choice is a record fact every read follows,
/// and clearing it returns to the web's choice.
#[test]
fn the_gm_can_make_another_galaxy_home_and_undo_it() {
    let mut k = open("g3");
    let web = ask(&mut k, r#"{"op":"home_galaxy"}"#)["home"].clone();
    let cell = ask(&mut k, r#"{"op":"halo_cell","cell":[0,0,0]}"#);
    let other = cell["cell"]["haloes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|h| h["address"].as_str().unwrap().to_string())
        .find(|a| *a != web["halo"].as_str().unwrap())
        .unwrap();
    let set = ask(&mut k, &format!(r#"{{"op":"set_home","halo":"{other}"}}"#));
    assert_eq!(set["type"], "home_set", "{set}");
    assert_eq!(set["home"]["halo"], other);
    assert_eq!(set["home"]["by"], "gm");
    assert_eq!(
        ask(&mut k, r#"{"op":"home_galaxy"}"#)["home"]["halo"],
        other
    );
    assert_eq!(
        ask(&mut k, r#"{"op":"galaxy_chart"}"#)["chart"]["halo"],
        other
    );
    assert_eq!(
        ask(&mut k, r#"{"op":"star_cell"}"#)["cell"]["galaxy"],
        other
    );
    let back = ask(&mut k, r#"{"op":"set_home"}"#);
    assert_eq!(back["home"]["halo"], web["halo"], "{back}");
    assert_eq!(back["home"]["by"], "fixed");
    // Not a catalogued halo of this universe: refused, nothing written.
    for bad in [
        "u:g3/halo:milky-way-like",
        "u:other/cell:0.0.0/halo:0",
        "u:g3/cell:0.0.0/halo:99999",
    ] {
        let r = ask(&mut k, &format!(r#"{{"op":"set_home","halo":"{bad}"}}"#));
        assert_eq!(r["type"], "error", "{bad}: {r}");
    }
    assert_eq!(
        ask(&mut k, r#"{"op":"home_galaxy"}"#)["home"]["halo"],
        web["halo"]
    );
}

/// GZ12b: the home sits where the disc's stars and dust are the Sun's, in a
/// compact galaxy, a median one and a wide one alike, so from every one the
/// Milky Way is a band. By scale length alone the compact home
/// ("campaign 34") had 105 solar masses of stars per pc^2 round it and 0.5
/// magnitudes of dust overhead, and the wide one ("sky") 15 and 0.12.
#[test]
fn the_home_sits_among_stars_and_dust_like_the_suns() {
    use sse_cosmos::envelope::{GalaxyEnvelope, Surroundings};
    let dust = |gas_pc2: f64, feh: f64| {
        // The dust to the pole, by the sky's own rule (`SkyParams`).
        0.5 * gas_pc2 * sse_core::math::pow(10.0, feh)
            / crate::cosmos::sky_params()
                .ok()
                .unwrap()
                .gas_per_av_msun_pc2
    };
    for (id, seed) in [
        ("kestrel", "kestrel reach campaign"),
        ("compact", "campaign 34"),
        ("sky", "sky"),
        ("gz12", "gz12"),
    ] {
        let root = sse_core::Address::universe(id).unwrap();
        let s = sse_core::Seed::from_text(seed);
        let done = crate::cosmos::with_stars(&s, &root, &Default::default(), None, |st, now| {
            let e: &GalaxyEnvelope = st.env;
            let r = e.sun_radius_kpc();
            let here = e.surface(r, now / 1000.0);
            assert!(
                (here.stars - 33.4).abs() < 6.0,
                "{id}: {} solar masses of stars per pc^2 at {r} kpc",
                here.stars
            );
            let pole = dust(here.gas, here.feh);
            // Within two errors of what is wished for.
            let wish = Surroundings::default();
            let most = wish.pole_a_v + 2.0 * wish.pole_a_v_error;
            assert!(pole < most, "{id}: {pole} magnitudes overhead at {r} kpc");
            // Another wish is another place: a crowded one inside, a sparse one outside.
            let like = |stars_pc2: f64| {
                e.radius_like(&Surroundings {
                    stars_pc2,
                    ..Surroundings::default()
                })
            };
            assert!(like(60.0) < r && r < like(10.0), "{id}: {r}");
            Ok(())
        });
        assert!(done.is_ok(), "{id}");
        let mut k = Kernel::new();
        let open = serde_json::json!({"op": "open_universe", "id": id, "seed": seed});
        k.handle_json(&open.to_string());
        let g = ask(
            &mut k,
            r#"{"op":"sky_glow","limit_mag":6.5,"nside":8,"bands":["V"]}"#,
        );
        let mags = g["glow"]["bands"]
            .as_array()
            .unwrap()
            .iter()
            .find(|b| b["band"] == "V")
            .unwrap()["mag_arcsec2"]
            .clone();
        let grid = sse_sky::healpix::Grid::new(8).unwrap();
        // The mean light round the sky at galactic latitude b, north and south.
        let ring = |b: f64| {
            let mut sum = 0.0;
            for l in 0..36 {
                for b in [b, -b] {
                    let p = sse_sky::glow::pixel_of_lb(&grid, f64::from(l) * 10.0, b);
                    let mag = mags[p as usize].as_f64().unwrap();
                    sum += sse_core::math::pow(10.0, -0.4 * mag);
                }
            }
            -2.5 * sse_core::math::log10(sum / 72.0)
        };
        let (band, pole) = (ring(10.0), ring(80.0));
        assert!(
            band < pole - 0.7,
            "{id}: the band is {band} and the pole {pole}, V per square arcsecond"
        );
    }
}

/// GZ12b: a disc too wide and thin to have the Sun's surroundings anywhere
/// still has a home out in the disc, not in its middle.
#[test]
fn a_wide_thin_galaxy_s_home_is_outside_its_bulge() {
    let mut k = open("wide");
    let text = include_str!("../../../packs/base-cosmology/pack.json");
    let mut pack: serde_json::Value = serde_json::from_str(text).unwrap();
    pack["id"] = "test.wide".into();
    let ours = &mut pack["provides"]["other"]["cosmology"]["haloes"]["fixed"][0];
    assert_eq!(ours["key"], "milky-way");
    ours["spin"] = 0.3.into();
    let load = serde_json::json!({"op": "load_stack", "packs": [pack]});
    let r = ask(&mut k, &load.to_string());
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let c = ask(&mut k, r#"{"op":"galaxy_chart"}"#)["chart"].clone();
    let (r, rd) = (
        c["sun_radius_kpc"].as_f64().unwrap(),
        c["disc_kpc"].as_f64().unwrap(),
    );
    // Even its middle holds fewer stars per pc^2 than the Sun's surroundings.
    let middle =
        c["now"]["stars"].as_f64().unwrap() / (2.0 * std::f64::consts::PI * rd * rd * 1.0e6);
    assert!(middle < 30.0, "no longer a thin disc: {middle} at {rd} kpc");
    assert!(r >= rd && r < 3.0 * rd, "{r} kpc in a disc of {rd}");
}

/// What must hold for any universe's real default home (the coordinator's
/// condition with the reference-galaxy calibration checks, 26 Nov): the
/// wish's own bounds, a whole finite history with stars formed in it, and
/// a sky whose other galaxies are lit. The two bugs GZ12 found (a NaN that
/// wiped an early-forming galaxy, merger-brought stars left dark) fail here.
#[test]
fn every_default_home_is_a_whole_lit_galaxy_within_its_wish() {
    // The universes of the GZ12 test (beta swapped for delta at the draw change).
    // As in sse-cosmos gz12_tests: "g3" and "alpha" fall among the 4 in 48.
    let seeds = ["gz12c", "gz12", "sse4", "beta", "delta", "gamma"];
    sse_each::each(seeds, |seed| {
        let mut k = open(seed);
        let h = ask(&mut k, r#"{"op":"home_galaxy"}"#)["home"].clone();
        assert_eq!(h["fits_wish"], true, "{seed}: {h}");
        let mass = h["mass_msun"].as_f64().unwrap();
        assert!((5.0e11..=2.0e12).contains(&mass), "{seed}: {mass}");
        assert_eq!(h["neighbour"]["bound"], true, "{seed}");
        assert!(
            h["neighbour"]["distance_mpc"].as_f64().unwrap() <= 1.0,
            "{seed}"
        );
        let c = ask(&mut k, r#"{"op":"galaxy_chart"}"#)["chart"].clone();
        let hist = c["history"].as_array().unwrap();
        for s in hist {
            for f in ["stars", "gas", "sfr"] {
                assert!(
                    s[f].as_f64().is_some_and(f64::is_finite),
                    "{seed}: {f} at {}",
                    s["t_gyr"]
                );
            }
        }
        assert!(
            hist.iter().any(|s| s["sfr"].as_f64().unwrap() > 0.1),
            "{seed}: no star formation"
        );
        let stars = c["now"]["stars"].as_f64().unwrap();
        assert!(stars > 1.0e9 && stars < 2.0e11, "{seed}: {stars}");
        // Last major merger at least the wished 8 Gyr ago.
        let now = c["now_gyr"].as_f64().unwrap();
        for m in c["mergers"].as_array().unwrap() {
            if m["ratio"].as_f64().unwrap() >= 0.25 {
                assert!(now - m["t_gyr"].as_f64().unwrap() >= 8.0, "{seed}: {m}");
            }
        }
        let sky = ask(
            &mut k,
            r#"{"op":"sky_from_here","limit_mag":9,"bands":["V"],"stars":false}"#,
        );
        let gals = sky["sky"]["galaxies"].as_array().unwrap().clone();
        assert!(!gals.is_empty(), "{seed}: an empty sky");
        for g in &gals {
            let v = g["magnitudes"][0]["m_vega"].as_f64();
            assert!(v.is_some_and(f64::is_finite), "{seed}: {}", g["address"]);
            let m = g["stellar_mass_msun"].as_f64().unwrap_or(0.0);
            let abs_v = g["absolute"][0]["m_vega"].as_f64().unwrap();
            // Lit: no galaxy darker than M/L_V 10 (old populations read 3 to
            // 6; the unlit merger-brought stars read 13).
            let l_v = sse_core::math::pow(10.0, (4.83 - abs_v) / 2.5);
            assert!(
                m / l_v < 10.0,
                "{seed}: M/L_V {} for {}",
                m / l_v,
                g["address"]
            );
        }
    });
}
