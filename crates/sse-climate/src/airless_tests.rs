//! Bare ground through its day, against the measured Moon.

use crate::airless::{
    ground_day, ground_year, hottest_through_year, swings_kept, GroundDay, HOURS,
};
use crate::{settings, Conditions};

/// A bare world: the Moon's figures, or what a test changes of them.
fn moon() -> Conditions {
    let mut c = crate::tests::world("Mars");
    c.label = "bare".into();
    c.radius_m = 1.7374e6;
    c.gravity_m_s2 = 1.62;
    c.rotation_hours = 655.72;
    c.star_locked = false;
    c.obliquity_deg = 1.54;
    c.year_days = 365.25;
    c.eccentricity = 0.0167;
    c.flux_w_m2 = 1361.0;
    c.albedo = 0.11;
    c.pressure_bar = 0.0;
    c.internal_flux_w_m2 = 0.0;
    c.gases.clear();
    c
}

fn day(c: &Conditions, lat: f64, phase: f64) -> GroundDay {
    ground_day(&settings(), c, lat, 0.0, phase).expect("bare ground has a day")
}

#[test]
fn the_moon_bakes_at_noon_and_freezes_before_dawn() {
    let d = day(&moon(), 5.0, 0.1);
    let noon = d.ground_k[HOURS / 2];
    let dawn = d.ground_k[HOURS / 4 - 1];
    println!(
        "noon {noon:.0} K, midnight {:.0} K, before dawn {dawn:.0} K",
        d.ground_k[0]
    );
    println!(
        "{:?}",
        d.ground_k.iter().map(|x| x.round()).collect::<Vec<_>>()
    );
    // Diviner's equator (Williams et al. 2017): 387 to 397 K at noon, about 95 K before dawn. The night comes out some
    // 20 K warm: the general dust's thermal inertia (the block's, for any world's grains) is above the Moon's own.
    assert!((370.0..400.0).contains(&noon), "{noon}");
    assert!((80.0..125.0).contains(&dawn), "{dawn}");
    assert_eq!(d.sun_w_m2[0], 0.0);
    assert!((1300.0..1420.0).contains(&d.sun_w_m2[HOURS / 2]));
    let (least, most) = hottest_through_year(&settings(), &moon(), 5.0, 0.0).unwrap();
    println!("noon through the year {least:.0} to {most:.0} K");
    assert!(least <= noon + 0.5 && noon <= most + 0.5 && most - least < 12.0);
}

#[test]
fn a_quick_day_evens_the_ground_out_and_a_locked_world_has_none() {
    let mut quick = moon();
    quick.rotation_hours = 5.0;
    let swing =
        |d: &GroundDay| d.hottest_k() - d.ground_k.iter().fold(f64::INFINITY, |a, x| a.min(*x));
    let (slow, fast) = (day(&moon(), 0.0, 0.0), day(&quick, 0.0, 0.0));
    println!(
        "swing {:.0} K slow, {:.0} K quick",
        swing(&slow),
        swing(&fast)
    );
    assert!(swing(&fast) < 0.75 * swing(&slow));
    // One face for ever: the ground under the star holds its noon, the far side only its own heat.
    let mut locked = moon();
    locked.star_locked = true;
    locked.obliquity_deg = 0.0;
    locked.internal_flux_w_m2 = 0.05;
    let near = ground_day(&settings(), &locked, 0.0, 0.0, 0.0).unwrap();
    let far = ground_day(&settings(), &locked, 0.0, 180.0, 0.0).unwrap();
    assert!((375.0..390.0).contains(&near.ground_k[0]), "{near:?}");
    assert!(swing(&near) == 0.0 && far.ground_k[0] < 40.0, "{far:?}");
}

#[test]
fn a_tilted_world_has_a_year_and_its_dark_pole_keeps_some_of_it() {
    let mut c = moon();
    c.obliquity_deg = 40.0;
    let (least, most) = hottest_through_year(&settings(), &c, 60.0, 0.0).unwrap();
    assert!(most - least > 60.0, "{least} to {most}");
    let dark = day(&c, 85.0, 0.75);
    println!("polar night {:?}", &dark.ground_k[..3]);
    assert!(dark.sun_w_m2.iter().all(|x| *x == 0.0));
    assert!(
        dark.ground_k.iter().all(|t| (20.0..150.0).contains(t)),
        "{dark:?}"
    );
}

/// The daily swing the ground's rock feels, kept by latitude, is the same day the weather card reads.
#[test]
fn the_kept_swings_are_the_grounds_own_days() {
    let c = moon();
    let kept = swings_kept(&settings(), &c);
    let kept = kept.as_ref().as_ref().unwrap();
    let year = |lat| ground_year(&settings(), &c, lat, 0.0).unwrap();
    println!("equator {:?}, 60 {:?}", year(0.0), year(60.0));
    assert_eq!(kept.at(-30.0), year(30.0).swing_k);
    // Between two of its latitudes a straight line is near enough, and the pole's day is flat.
    assert!((kept.at(52.0) - year(52.0).swing_k).abs() < 5.0);
    assert!(
        kept.at(0.0) > 130.0 && kept.at(90.0) < 0.2 * kept.at(0.0),
        "{kept:?}"
    );
    // Far below the 275 K or so that sheds the same sunlight held evenly.
    assert!((205.0..240.0).contains(&year(0.0).mean_k));
    let mut locked = moon();
    locked.star_locked = true;
    let still = swings_kept(&settings(), &locked);
    assert_eq!(still.as_ref().as_ref().unwrap().at(10.0), 0.0);
}

/// The code block gives what the engine reads.
#[test]
fn the_airless_day_block_is_the_engines_own() {
    use sse_flow::{Atom, Call, Env, Val};
    let all = crate::stages::stages();
    let b = all
        .iter()
        .find(|s| s.decl().id == "sse.climate.airless_day")
        .unwrap();
    let c = moon();
    let env = Env::empty();
    let mut call = Call {
        env: &env,
        config: None,
        flow_id: "test",
        node_id: "test",
    };
    let v = [Val::from_serde(&c).unwrap()];
    let out = b
        .eval_typed(&v, &[5.0, 0.0, 0.1], &mut call)
        .unwrap()
        .values;
    let d = day(&c, 5.0, 0.1);
    assert_eq!(out[1], Val::Number(d.hottest_k()));
    assert_eq!(out[2], Val::Number(d.coldest_k()));
    assert_eq!(out[3], Val::Number(d.mean_k()));
}
