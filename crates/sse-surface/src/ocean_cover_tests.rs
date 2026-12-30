//! EW1: east-west climate on real-heights Earth: the sea field's warm and
//! cold coasts, a broken ice edge, current lines that stay at sea, and
//! rain shadows. One survey shared by every check here.
use crate::cover::Layers;
use crate::detail::Level;
use crate::scenario::{fixtures, settings};
use crate::survey::*;
use sse_core::draw::Seed;
use sse_core::math as m;

fn dir(la: f64, lo: f64) -> [f64; 3] {
    let (p, l) = (la.to_radians(), lo.to_radians());
    [m::cos(p) * m::cos(l), m::cos(p) * m::sin(l), m::sin(p)]
}

fn earth() -> &'static Survey {
    static SV: std::sync::OnceLock<Survey> = std::sync::OnceLock::new();
    SV.get_or_init(|| {
        let s = settings();
        let b = fixtures()
            .into_iter()
            .find(|f| f.body.label == "Earth")
            .unwrap()
            .body;
        let mw = crate::measured::load("earth").unwrap();
        let opts = SurveyOptions {
            rotation_hours: Some(23.93),
            ..Default::default()
        };
        let seed = Seed::from_text("sse4-ew1-earth");
        ground_measured(&s, Level::Orbit, &b, &seed, b.age_gyr, &opts, Some(mw)).unwrap()
    })
}

pub(crate) fn layers() -> &'static Layers {
    earth().atlas.layers().unwrap()
}

/// The place's year-mean anomaly from the currents, K.
fn anomaly(la: f64, lo: f64) -> f64 {
    let ly = layers();
    let d = dir(la, lo);
    (0..12)
        .map(|k| ly.current_anomaly_at(d, Some((k as f64 + 0.5) / 12.0)))
        .sum::<f64>()
        / 12.0
}

/// Observed (annual mean sea surface, e.g. NOAA OISST): off Cape Hatteras
/// at 39° N about 20 °C against about 16 off Portugal; the Labrador Sea at
/// 57° N about 3 °C against about 10 west of Ireland. Measured here as
/// the field's anomaly, which the band's own sea does not have.
#[test]
fn a_place_off_the_cold_coast_is_colder_than_across_its_basin() {
    let (gulf, canary) = (anomaly(39.0, -68.0), anomaly(39.0, -14.0));
    assert!(
        gulf > canary + 2.0,
        "Gulf Stream {gulf:.1} K, Canary {canary:.1} K"
    );
    let (labrador, rockall) = (anomaly(57.0, -52.0), anomaly(57.0, -15.0));
    assert!(
        rockall > labrador + 3.0,
        "Labrador {labrador:.1} K, Rockall {rockall:.1} K"
    );
}

/// In late winter the ice edge is not a circle of latitude: the first ice
/// north along each meridian lies across many degrees, and the sea just
/// below its freezing point is broken floes and open leads together, the
/// marginal ice zone, not a hard line.
#[test]
fn the_winter_ice_edge_is_ragged() {
    let ly = layers();
    let mw = crate::measured::load("earth").unwrap();
    let mut first_ice = vec![];
    let (mut floes, mut leads) = (0, 0);
    for j in 0..180 {
        let lo = -180.0 + 2.0 * j as f64 + 1.0;
        let mut found = false;
        for k in 0..60 {
            let la = 45.0 + 0.5 * k as f64;
            let d = dir(la, lo);
            let h = mw.height(d, 1);
            if h >= 0.0 {
                continue;
            }
            let t = ly.sea_freeze_t(d, h, ly.air_land_at(d), Some(0.0));
            let ice = ly.sea_ice_here(d, t);
            let share = ly.sea_ice_share(t);
            if share > 0.25 && share < 0.75 {
                if ice {
                    floes += 1;
                } else {
                    leads += 1;
                }
            }
            if ice && !found {
                first_ice.push(la);
                found = true;
            }
        }
    }
    let lo = first_ice.iter().copied().fold(f64::INFINITY, f64::min);
    let hi = first_ice.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    assert!(first_ice.len() > 40, "{}", first_ice.len());
    assert!(hi - lo >= 8.0, "edge from {lo} to {hi}");
    assert!(floes > 5 && leads > 5, "{floes} floes, {leads} leads");
}

/// The gyres' drawn lines never cut across land (on the PR 1194 map they
/// crossed Central America, the Horn of Africa and Antarctica; before the
/// fix here, South Africa, northern Australia and Florida). A coast or an
/// island smaller than the layers' grid cell may still lie under one.
/// The drawn sea freezes by the climate's own ice rule: in the southern
/// winter the Drake Passage off Cape Horn stays open water (real September
/// ice reaches about 60 S there), while the sea next to Antarctica freezes.
/// Drawn at the sea's freezing point instead, the ice reached 52 S all round
/// and lay against South America.
#[test]
fn the_southern_winter_ice_stays_off_south_america() {
    let ly = layers();
    let mw = crate::measured::load("earth").unwrap();
    let (mut drake, mut drake_ice, mut coast, mut coast_ice) = (0, 0, 0, 0);
    for i in 0..40 {
        let lo = -80.0 + 0.5 * i as f64;
        for k in 0..8 {
            let la = -57.5 + 0.5 * k as f64;
            let d = dir(la, lo);
            let h = mw.height(d, 1);
            if h < 0.0 {
                let t = ly.sea_freeze_t(d, h, ly.air_land_at(d), Some(0.5));
                drake += 1;
                drake_ice += ly.sea_ice_here(d, t) as usize;
            }
        }
    }
    for i in 0..180 {
        let lo = -180.0 + 2.0 * i as f64 + 1.0;
        let d = dir(-66.0, lo);
        let h = mw.height(d, 1);
        if h < 0.0 {
            let t = ly.sea_freeze_t(d, h, ly.air_land_at(d), Some(0.5));
            coast += 1;
            coast_ice += ly.sea_ice_here(d, t) as usize;
        }
    }
    assert!(drake > 50 && coast > 50, "sea cells {drake} {coast}");
    assert!(
        drake_ice * 10 <= drake,
        "Drake Passage ice {drake_ice} of {drake}"
    );
    assert!(
        coast_ice * 10 >= coast * 9,
        "Antarctic coast ice {coast_ice} of {coast}"
    );
}

#[test]
fn current_lines_stay_at_sea() {
    let ly = layers();
    let mw = crate::measured::load("earth").unwrap();
    assert!(!ly.currents.is_empty());
    let mut over = vec![];
    for l in &ly.currents {
        for w in l.points.windows(2) {
            let (a, b) = (w[0], w[1]);
            let mut dlo = b[1] - a[1];
            if dlo > 180.0 {
                dlo -= 360.0;
            } else if dlo < -180.0 {
                dlo += 360.0;
            }
            let n = (2.0 * (b[0] - a[0]).abs().max(dlo.abs())).ceil().max(1.0) as usize;
            for q in 0..=n {
                let t = q as f64 / n as f64;
                let (la, lo) = (a[0] + t * (b[0] - a[0]), a[1] + t * dlo);
                // Land a degree round on every side: not a coast the line
                // grazes on its grid, nor a cay.
                let inland = [(0.0, 0.0), (1.0, 0.0), (-1.0, 0.0), (0.0, 1.0), (0.0, -1.0)]
                    .iter()
                    .all(|(x, y)| mw.height(dir(la + x, lo + y), 1) > 0.0);
                if inland {
                    over.push((l.gyre.clone(), la, lo));
                }
            }
        }
    }
    assert!(over.is_empty(), "{over:?}");
}

/// Air that crosses the Sierra Nevada leaves its rain on the windward
/// slope: the Great Basin is drier than the coast it lies behind (observed
/// about 200 to 300 mm a year against about 1000 for its band's sea). RN1:
/// the real shadow is under 0.4 of its band; ours is a known fault, logged in
/// docs/fudges (RN1-weak-rain-shadow), and holds only that the basin keeps
/// well under the slope that casts the shadow. The check is on the middle of
/// its cells, from Nevada into western Utah.
#[test]
fn a_range_casts_a_rain_shadow() {
    let ly = layers();
    let nlat = (m::round(180.0 / ly.grid_deg) as usize).max(2);
    let nlon = 2 * nlat;
    let step = 180.0 / nlat as f64;
    let mut cells = vec![];
    let mut slope = 0.0f64;
    for i in 0..nlat {
        let la = -90.0 + (i as f64 + 0.5) * step;
        for j in 0..nlon {
            let lo = -180.0 + (j as f64 + 0.5) * step;
            if (38.0..42.0).contains(&la) && (-118.0..-110.0).contains(&lo) {
                cells.push(ly.wet[i * nlon + j] as f64 / 255.0);
            }
            if (38.0..42.0).contains(&la) && (-125.0..-119.0).contains(&lo) {
                slope = slope.max(ly.wet[i * nlon + j] as f64 / 255.0);
            }
        }
    }
    assert!(cells.len() >= 4, "{cells:?}");
    cells.sort_by(f64::total_cmp);
    let mid = cells[cells.len() / 2];
    assert!(
        mid < 0.7 * slope,
        "Great Basin {mid:.2}, windward slope {slope:.2}: {cells:?}"
    );
}

/// L7-shore: the relief generated finer than Earth's 19.5 km map leaves sea and land where the map has them. Off Florida
/// the shelf is 20 to 40 m deep and its edge is steep, so the relief stood up out of it as islands: the Atlantic
/// north-east of Cape Canaveral has none. Red without `kept_ashore`.
#[test]
fn generated_relief_makes_no_islands_in_a_shallow_sea() {
    let mw = crate::measured::load("earth").unwrap();
    let at = |la: f64, lo: f64| earth().atlas.height_at(dir(la, lo), 5);
    let (mut islands, mut crossed, mut told) = (0, 0, 0);
    for j in 0..=20 {
        for i in 0..=20 {
            let (y, x) = (j as f64, i as f64);
            islands += (at(29.0 + y * 0.02, -80.4 + x * 0.02) >= 0.0) as u32;
            // And from Miami to Georgia, wherever the map can tell the two apart (the detail patch aside).
            let (la, lo) = (25.5 + y * 0.3, -83.0 + x * 0.2);
            let d = dir(la, lo);
            let map = mw.height(d, mw.top());
            if map.abs() > 0.5 * mw.step_at(d, mw.top()) && mw.detail_weight(d) == 0.0 {
                told += 1;
                crossed += ((map < 0.0) != (at(la, lo) < 0.0)) as u32;
            }
        }
    }
    eprintln!("islands {islands} of 441; {crossed} of {told} changed sides");
    assert_eq!(islands, 0, "open Atlantic read as land");
    assert!(told > 250 && crossed == 0, "{crossed} of {told}");
}

/// A world of the fixtures with this much sea of this liquid, surveyed on its generated ground.
fn sea_world(label: &str, oceans: f64, liquid: &str, hours: f64) -> Survey {
    let s = settings();
    let mut b = fixtures()
        .into_iter()
        .find(|f| f.body.label == label)
        .unwrap()
        .body;
    b.oceans = oceans;
    b.sea_liquid = Some(liquid.into());
    let opts = SurveyOptions {
        rotation_hours: Some(hours),
        ..Default::default()
    };
    ground_measured(
        &s,
        Level::Orbit,
        &b,
        &Seed::from_text("oc3"),
        b.age_gyr,
        &opts,
        None,
    )
    .unwrap()
}

/// OC3: with no coast to turn a gyre, the sea runs right round the world with the wind: west in the trades, east under
/// the westerlies (Marshall and others 2007 ran such an ocean and found the same). Whatever the sea is made of.
#[test]
fn a_world_that_is_all_sea_has_currents_right_round_it() {
    for (label, liquid, hours) in [("Earth", "h2o", 23.93), ("Titan", "ch4", 382.7)] {
        let sv = sea_world(label, 4.0, liquid, hours);
        let ly = sv.atlas.layers().unwrap();
        assert!(ly.currents.len() >= 6, "{label}: {}", ly.currents.len());
        for l in &ly.currents {
            assert_eq!(l.part, "round", "{label} {}", l.gyre);
            let v = l.speed_m_s.unwrap();
            assert!((1e-3..1.5).contains(&v.abs()), "{label} {} {v} m/s", l.gyre);
            assert_eq!(v > 0.0, l.transport_m3_s > 0.0);
            // Drawn the way it flows, once round, on the map.
            let (a, b) = (l.points[0], l.points[l.points.len() - 1]);
            assert_eq!(b[1] - a[1], if v > 0.0 { 360.0 } else { -360.0 });
            assert!(l.points.iter().all(|p| p[0].abs() < 87.0));
        }
        let kc = &ly.climate.world.climate;
        let why = kc.why.join(" ");
        assert!(!why.contains("gyres"), "{label}: {why}");
        assert!(why.contains("right round the world"), "{label}: {why}");
        // The wind's own way at each line.
        for l in &ly.currents {
            let mid = l.points.iter().map(|p| p[0]).sum::<f64>() / l.points.len() as f64;
            let push = kc.lerp(&kc.ocean.as_ref().unwrap().stress_n_m2, mid);
            if push.abs() > 0.01 {
                assert_eq!(push > 0.0, l.speed_m_s.unwrap() > 0.0, "{label} at {mid}");
            }
        }
    }
}

/// OC3: the one place Earth's sea runs all the way round is south of Cape Horn, and there it runs east. Observed: 173 Sv
/// at Drake Passage (Donohue and others 2016); ours is far weaker (fudge OC3-weak-southern-ring), so only its place and way
/// are held.
#[test]
fn earths_southern_ocean_runs_east_round_antarctica() {
    let ring: Vec<_> = layers()
        .currents
        .iter()
        .filter(|l| l.part == "round" && l.points[0][0] < 0.0)
        .collect();
    assert_eq!(ring.len(), 1);
    assert!(ring[0].speed_m_s.unwrap() > 0.0);
    assert!(
        (1.0e7..3.0e8).contains(&ring[0].transport_m3_s),
        "{}",
        ring[0].transport_m3_s
    );
    assert!(ring[0]
        .points
        .iter()
        .all(|p| (-66.0..-54.0).contains(&p[0])));
}

/// OC3: the sea floor brakes a current with its ridges and turns it where the depth changes, and does less of both the
/// deeper the sea is.
#[test]
fn the_sea_floor_brakes_and_turns_a_current_less_in_a_deep_sea() {
    let sv = sea_world("Earth", 4.0, "h2o", 23.93);
    let kc = &sv.atlas.layers().unwrap().climate.world.climate;
    let cs = settings().climate;
    let at =
        |depth: f64, relief: f64| sse_climate::ocean::round_current(&cs, kc, 45.0, depth, relief);
    let (flat, ridged) = (at(4000.0, 0.0).unwrap(), at(4000.0, 1000.0).unwrap());
    assert!(
        ridged.speed_m_s < 0.8 * flat.speed_m_s,
        "{ridged:?} {flat:?}"
    );
    let kept = |d: f64| at(d, 1000.0).unwrap().speed_m_s / at(d, 0.0).unwrap().speed_m_s;
    assert!(kept(40_000.0) > kept(4000.0) + 0.1);
    // Over the same thousand-metre rise it swings toward the equator, further in the shallower sea.
    let turned = |d: f64| {
        let x = at(d, 1000.0).unwrap();
        let q = sse_physics::run(
            "sse.ocean.round_steering",
            &[
                45f64.to_radians(),
                x.speed_m_s,
                x.transport_m2_s,
                d,
                d - 1000.0,
            ],
        )
        .unwrap()[0];
        45.0 - q.to_degrees()
    };
    let (shallow, deep) = (turned(4000.0), turned(40_000.0));
    assert!(
        shallow > 1.0 && deep > 0.0 && deep < 0.5 * shallow,
        "{shallow} {deep}"
    );
}
