use super::*;

const YR: f64 = 3.15576e7;

/// Ground and frost temperature, gravity, sunlight, methane, year, and
/// nitrogen's heat and mass.
fn pluto() -> [f64; 8] {
    [38.0, 37.4, 0.62, 0.87, 0.005, 248.0 * YR, 2.5e5, 0.028]
}

/// A round world with a bowl a fifth of its radius wide on its waist at
/// longitude 0, low ground in it and a gentle slope outside.
fn spots(measured: bool) -> Vec<Spot> {
    (0..6000)
        .map(|k| {
            let dir = sphere::even_place(k, 6000);
            let bowl = dir[0] > 0.9;
            Spot {
                dir,
                area: 1.0,
                height_m: if bowl {
                    -3000.0 + 300.0 * dir[2]
                } else {
                    500.0 * dir[2]
                },
                rough: measured.then_some(if bowl { 0.1 } else { 0.8 }),
            }
        })
        .collect()
}

fn made(chain: Chain, lean_deg: f64, measured: bool) -> FrozenAir {
    let s = crate::scenario::settings();
    let gas = s.climate.substances.iter().find(|x| x.gas == "n2");
    let w = Ground {
        chain,
        gas: gas.expect("nitrogen"),
        lean_rad: lean_deg.to_radians(),
        radius_m: 1.188e6,
        spots: &spots(measured),
        measured,
        key: 3,
    };
    FrozenAir::new(&s.top_layer, &w).expect("the pack draws such ground")
}

fn at(lat: f64, lon: f64) -> [f64; 3] {
    let (la, lo) = (lat.to_radians(), lon.to_radians());
    [m::cos(la) * m::cos(lo), m::cos(la) * m::sin(lo), m::sin(la)]
}

#[test]
fn only_air_that_is_its_own_ices_breath_has_such_ground() {
    let p = pluto();
    assert!(chain(p, 1.1, "").is_some());
    // The same air over warm ground, no air, and air as thick as Titan's.
    assert!(chain([90.0, p[1], p[2], p[3], p[4], p[5], p[6], p[7]], 1.1, "").is_none());
    assert!(chain(p, 0.0, "").is_none());
    assert!(chain(p, 1.5e5, "").is_none());
}

#[test]
fn soot_stays_only_where_the_sun_rises_every_day() {
    let f = made(chain(pluto(), 1.1, "").unwrap(), 119.6, true);
    let far = |lat: f64| f.rgb(at(lat, 180.0), 0.0, Some(0.8), 0.0);
    let (belt, north, south) = (far(0.0), far(60.0), far(-60.0));
    assert!(
        belt[1] < 0.3 && north[1] > 0.7 && south[1] > 0.7,
        "{belt:?} {north:?} {south:?}"
    );
    assert!(belt[0] > 1.5 * belt[2], "the soot is red-brown: {belt:?}");
    // The plain is brighter than all of it.
    let plain = f.rgb(at(0.0, 0.0), -3300.0, Some(0.1), 0.0);
    assert!(plain[1] > 0.9 && plain[1] > north[1]);
    // Its breath whitens the land on the side the world turns toward only.
    let (east, west) = (
        f.rgb(at(0.0, 32.0), 0.0, Some(0.8), 0.0)[1],
        f.rgb(at(0.0, -40.0), 0.0, Some(0.8), 0.0)[1],
    );
    assert!(east > 0.6 && west < 0.3, "{east} {west}");
    // Frost that lies now covers the land where winter has a night, and not
    // the belt's dark ground, which is too warm for it.
    assert_eq!(f.rgb(at(0.0, 180.0), 0.0, Some(0.8), 1.0), belt);
    assert!(f.rgb(at(60.0, 180.0), 0.0, Some(0.8), 1.0)[1] >= north[1]);
    // A world that stands upright has no winter's night below its far north.
    let up = made(chain(pluto(), 1.1, "").unwrap(), 2.0, true);
    assert!(up.rgb(at(60.0, 180.0), 0.0, Some(0.8), 0.0)[1] < 0.3);
}

#[test]
fn little_methane_leaves_pale_haze() {
    let mut p = pluto();
    p[4] = 1.0e-4;
    let f = made(chain(p, 1.4, "").unwrap(), 130.0, false);
    let belt = f.land_at(0.0);
    assert!(belt[1] > 0.7 && belt[0] > belt[2], "{belt:?}");
}

#[test]
fn ice_fills_made_hollows_until_it_runs_out() {
    let c = chain(pluto(), 1.1, "").unwrap();
    let f = made(c, 119.6, false);
    let world = spots(false);
    let held: f64 = world
        .iter()
        .map(|s| f.filled(s.height_m) - s.height_m)
        .sum();
    let mean = held / world.len() as f64;
    assert!(
        (mean / c.spread_m - 1.0).abs() < 1e-3,
        "{mean} {}",
        c.spread_m
    );
    assert!(f.level_m < 0.0 && f.plain_share > 0.03);
    // A measured map shows the ice's top already.
    assert_eq!(made(c, 119.6, true).filled(-3000.0), -3000.0);
}

#[test]
fn more_frost_is_never_darker_on_pluto() {
    let f = made(chain(pluto(), 1.1, "").unwrap(), 119.6, true);
    let tone = |k: i32| f.land_at(k as f64 / 400.0)[1];
    assert!((1..=400).all(|k| tone(k) >= tone(k - 1) - 1e-9));
}
