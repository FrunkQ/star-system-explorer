//! RB4: an edit to an activity block reaches the star's activity, its flares,
//! its boiling surface, its spots and its prominences. Each block's outputs
//! are scaled and the answer must move; a Rust copy of the block's sum would
//! leave it where it was.
use crate::prominence::{prominences, ProminenceSettings};
use crate::regions::{regions, site_at};
use crate::scenario::{ev_lac, seed};
use crate::tests::sun;
use crate::*;
use sse_physics::probe::scaled;

fn moves(id: &str, by: f64, read: &dyn Fn() -> String) {
    assert_ne!(
        read(),
        scaled(id, by, read),
        "an edit to {id} does not reach the answer"
    );
}

/// A date from seconds as a double (dates are whole seconds).
fn at(x: f64) -> Instant {
    Instant::from_seconds_f64(x).unwrap()
}

#[test]
fn an_edit_to_an_activity_block_reaches_the_star() {
    let set = Settings::default();
    let of = |s: Star| {
        let set = Settings::default();
        move || format!("{:?}", activity(&seed(), &s, &set).unwrap())
    };
    for id in [
        "sse.activity.convective_turnover_time",
        "sse.activity.rossby_number",
        "sse.activity.xray_fraction",
        "sse.activity.cycle_period_inactive",
    ] {
        moves(id, 1.1, &of(sun()));
    }
    // A fast enough spinner sits on the active branch.
    let mut quick = sun();
    quick.rotation_period_s = Some(8.0 * DAY);
    moves("sse.activity.cycle_period_active", 1.1, &of(quick));
    for id in [
        "sse.convection.granule_size",
        "sse.convection.speed",
        "sse.convection.supergranule_size",
        "sse.convection.cell_lifetime",
        "sse.convection.supergranule_lifetime",
    ] {
        moves(id, 1.1, &|| {
            format!("{:?}", surface_convection(&sun(), &set).unwrap())
        });
    }
}

#[test]
fn an_edit_to_the_flare_block_reaches_the_flares() {
    let set = Settings::default();
    // The star as it stands; only the draw of its flares runs under the edit.
    let a = activity(&seed(), &ev_lac(), &set).unwrap();
    moves("sse.activity.flare_rate_above", 1.5, &|| {
        let f = flares(&seed(), &a, at(0.0), at(30.0 * DAY), 3e24, &[], &set).unwrap();
        format!("{:?}", f.flares)
    });
    moves("sse.activity.flare_rate_above", 1.5, &|| {
        format!("{:?}", moment(&a, at(0.0), &set).unwrap())
    });
}

#[test]
fn an_edit_to_a_spot_or_corona_block_reaches_the_picture() {
    let set = Settings::default();
    let mut s = sun();
    s.cycle_period_s = Some(11.0 * JULIAN_YEAR);
    let a = activity(&seed(), &s, &set).unwrap();
    let spots = || {
        let r = regions(&seed(), &a, s.age_s, s.age_s + 2.0 * JULIAN_YEAR, &set).unwrap();
        format!("{:?}", r.regions)
    };
    for id in [
        "sse.activity.spot_group_life",
        "sse.activity.butterfly_latitude",
        "sse.activity.joy_tilt",
    ] {
        moves(id, 1.1, &spots);
    }
    // The spots drift with the turning at their latitude, so the place a flare goes off moves.
    moves("sse.activity.differential_rotation", 1.1, &|| {
        let t = s.age_s + JULIAN_YEAR;
        format!("{:?}", site_at(&seed(), &a, t, 0.5, &set).unwrap())
    });
    let e = ev_lac();
    let ea = activity(&seed(), &e, &set).unwrap();
    let p = ProminenceSettings::default();
    let gas = || {
        let q = prominences(&seed(), &e, &ea, e.age_s, e.age_s + 5.0 * DAY, &p, &set);
        format!("{:?}", q.unwrap())
    };
    for id in [
        "sse.activity.surface_field",
        "sse.activity.corona_temperature",
        "sse.activity.corona_base_density",
        "sse.activity.closed_corona_radius",
        "sse.air.scale_height",
        "sse.orbit.semi_major_axis_from_period",
    ] {
        moves(id, 1.1, &gas);
    }
}
