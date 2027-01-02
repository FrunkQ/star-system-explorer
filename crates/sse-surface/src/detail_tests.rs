use crate::detail::*;
use crate::scenario::{fixtures, settings};
use crate::survey::{survey_world, SurveyOptions};
use crate::*;
use sse_core::draw::Seed;

fn body(name: &str) -> Body {
    fixtures()
        .into_iter()
        .find(|f| f.body.label == name)
        .unwrap()
        .body
}

fn seed() -> Seed {
    Seed::from_text("sse4-detail-tests")
}

#[test]
fn the_orbit_globe_is_the_surveyed_world() {
    // S16a's check: a scanned world's continents are the surveyed world's
    // continents. Land and sea from the Orbit atlas against the full survey
    // (wear, impacts, regime landforms and cover on top), on a 48-a-face grid.
    let s = settings();
    let b = body("Earth");
    let e = envelope(&s, &b);
    let orbit = orbit_atlas(&s, &b, &seed(), b.age_gyr).unwrap();
    assert!(orbit.has_plates());
    assert!(
        orbit.address.to_string().contains("shell:orbit@"),
        "{}",
        orbit.address
    );
    let sv = survey_world(&s, &b, &seed(), b.age_gyr, &SurveyOptions::default()).unwrap();
    assert!(sv.atlas.address.to_string().contains("shell:surface@"));
    // The six level-0 tiles: the globe the Body view shows.
    let land = |a: &atlas::Atlas| -> Vec<bool> {
        (0..6u8)
            .flat_map(|f| {
                a.build(atlas::TileKey::new(f, 0, 0, 0).unwrap())
                    .elevation_dm
                    .into_iter()
                    .map(|h| h > 0)
            })
            .collect()
    };
    let agree = |x: &[bool], y: &[bool]| {
        x.iter().zip(y).filter(|(a, b)| a == b).count() as f64 / x.len() as f64
    };
    let surveyed = land(&sv.atlas);
    let same = agree(&land(&orbit), &surveyed);
    assert!(same >= 0.9, "land and sea agree on {same:.3}");
    // The old cheap globe (the regime sketch) was a different world.
    let sketch = atlas::Atlas::new(&s, &e, &seed(), b.age_gyr, vec![]);
    let old = agree(&land(&sketch), &surveyed);
    assert!(old < same, "sketch {old:.3} against orbit {same:.3}");
    eprintln!("orbit {same:.3}, old sketch {old:.3}");
}

#[test]
fn a_world_without_plates_is_one_world_at_every_level() {
    // No plates ever moved: the regime sketch is the height source at both
    // levels, worn on each level's grid, so the heights must still match.
    let s = settings();
    for name in ["Mars", "Venus", "Moon"] {
        let b = body(name);
        let orbit = orbit_atlas(&s, &b, &seed(), b.age_gyr).unwrap();
        let sv = survey_world(&s, &b, &seed(), b.age_gyr, &SurveyOptions::default()).unwrap();
        let hs = |a: &atlas::Atlas| -> Vec<f64> {
            (0..6u8)
                .flat_map(|f| {
                    a.build(atlas::TileKey::new(f, 0, 0, 0).unwrap())
                        .elevation_dm
                        .into_iter()
                        .map(|h| h as f64)
                })
                .collect()
        };
        let (x, y) = (hs(&orbit), hs(&sv.atlas));
        let n = x.len() as f64;
        let (mx, my) = (x.iter().sum::<f64>() / n, y.iter().sum::<f64>() / n);
        let (mut sxy, mut sxx, mut syy) = (0.0, 0.0, 0.0);
        for (a, b) in x.iter().zip(&y) {
            sxy += (a - mx) * (b - my);
            sxx += (a - mx) * (a - mx);
            syy += (b - my) * (b - my);
        }
        let r = sxy / sse_core::math::sqrt(sxx * syy).max(1e-12);
        assert!(
            r > 0.8,
            "{name}: Orbit and surveyed heights correlate at {r:.3}"
        );
    }
}

/// The key the kernel's store files an Orbit atlas under (KR2).
fn orbit_key(s: &SurfaceSettings, b: &Body, seed: &Seed, epoch_gyr: f64) -> sse_kept::Key {
    let opts = crate::survey::SurveyOptions::default();
    let ctx = sse_kept::Context {
        stamp: "test".into(),
        physics: sse_kept::Key([0; 32]),
    };
    sse_kept::key_of::<crate::kept::GroundAtlas>(
        &ctx,
        &crate::kept::AtlasAsk::new(s, Level::Orbit, b, seed, epoch_gyr, &opts, None),
    )
}

#[test]
fn orbit_atlases_reuse_by_key() {
    let s = settings();
    let b = body("Earth");
    let k = orbit_key(&s, &b, &seed(), b.age_gyr);
    assert_eq!(k, orbit_key(&s, &b, &seed(), b.age_gyr));
    assert_ne!(k, orbit_key(&s, &b, &seed(), b.age_gyr - 0.1));
    assert_ne!(k, orbit_key(&s, &b, &Seed::from_text("other"), b.age_gyr));
    // KR2: the whole world is in the key, not just its address.
    let mut heavier = b.clone();
    heavier.mass_earth *= 2.0;
    assert_ne!(k, orbit_key(&s, &heavier, &seed(), b.age_gyr));
    let a = orbit_atlas(&s, &b, &seed(), b.age_gyr).unwrap();
    let c = orbit_atlas(&s, &b, &seed(), b.age_gyr).unwrap();
    let key = atlas::TileKey::new(2, 0, 0, 0).unwrap();
    assert_eq!(a.build(key), c.build(key));
}

/// KR1: an Orbit atlas is built at its key's thousand-year date, so two
/// askers a few centuries apart get the same atlas whichever asks first.
/// Before, the key rounded but the build did not, and the first ask won.
#[test]
fn orbit_atlases_build_at_their_keys_date() {
    let s = settings();
    let b = body("Earth");
    let early = orbit_epoch_gyr(b.age_gyr) - 4.0e-7;
    let late = orbit_epoch_gyr(b.age_gyr) + 4.0e-7;
    assert_eq!(
        orbit_key(&s, &b, &seed(), early),
        orbit_key(&s, &b, &seed(), late)
    );
    let a = orbit_atlas(&s, &b, &seed(), early).unwrap();
    let c = orbit_atlas(&s, &b, &seed(), late).unwrap();
    for face in 0..6 {
        let key = atlas::TileKey::new(face, 0, 0, 0).unwrap();
        assert_eq!(a.build(key), c.build(key), "face {face}");
    }
}

/// Track GA: the Orbit atlas is a world's one atlas, so it keeps every
/// feature its chain makes. It used to drop craters under two coarse cells
/// (Mars: the register named 1,116, the globe drew 194), so what a GM read
/// in the register was not on the ground the players saw.
#[test]
fn the_orbit_atlas_keeps_every_crater_the_register_names() {
    let s = settings();
    let b = body("Mars");
    let sv =
        crate::survey::orbit_world(&s, &b, &seed(), b.age_gyr, &SurveyOptions::default()).unwrap();
    let o = orbit_settings(&s);
    let cell_km = sv.envelope.reference_radius_m * (sse_core::math::PI / 2.0)
        / o.plates.cells_per_face as f64
        / 1000.0;
    let craters = &sv.atlas.features().unwrap().craters;
    let small = craters.iter().filter(|c| c.d_km < 2.0 * cell_km).count();
    assert!(
        small > 100,
        "{small} of {} craters under two cells ({cell_km:.0} km)",
        craters.len()
    );
    let reg = crate::survey::register_of(&sv, &[], &[]).unwrap().unwrap();
    let named = reg.features.iter().filter(|f| f.kind == "crater").count();
    assert!(
        named > 0 && named <= craters.len(),
        "{named} named of {}",
        craters.len()
    );
}

#[test]
fn levels_say_what_they_resolve() {
    assert!(Level::Glance < Level::Orbit && Level::Survey < Level::Site);
    assert!(Level::Orbit.badge().contains("not been surveyed"));
    assert!(Level::Orbit
        .below_resolution()
        .contains("Survey to see its history"));
}

/// An atlas's date crosses to another kernel in whole seconds and comes back the very same double, so its key does too.
#[test]
fn an_atlass_date_in_seconds_is_the_same_date_bit_for_bit() {
    let (s, b, seed) = (&settings(), &body("Earth"), &seed());
    let opts = SurveyOptions::default();
    for i in 0..200_000u32 {
        // Every size of date, from a thousand years to twenty billion, on no round number.
        let date = 20.0 * f64::from(i) / 200_000.0 * f64::from(i % 97 + 1) / 97.0;
        let a = kept::AtlasAsk::new(s, Level::Orbit, b, seed, date, &opts, None);
        let back = kept::AtlasAsk::at(s, Level::Orbit, b, seed, a.at_s(), &opts, None);
        assert_eq!(a.epoch_gyr.to_bits(), back.epoch_gyr.to_bits(), "{date}");
    }
}
