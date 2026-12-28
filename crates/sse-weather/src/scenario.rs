//! Weather scenarios: the base-weather pack, fixture worlds and goldens.

use crate::contract::Pin;
use crate::hooks;
use crate::swap::{registry, WeatherManifest, WorldPin};
use crate::zonal::ZonalBlock;
use crate::{BlockId, Conditions, Date, RuleBlock, WeatherBlock, WeatherSettings};
use serde::Deserialize;
use sse_pack::PackManifest;
use sse_surface::atlas::TileKey;

pub fn base_weather_pack() -> PackManifest {
    PackManifest::from_json(sse_builtin::text("packs/base-weather/pack.json"))
        .expect("base-weather pack")
}

pub fn settings() -> WeatherSettings {
    WeatherSettings::from_packs(&[base_weather_pack()]).expect("weather settings")
}

pub fn block() -> RuleBlock {
    RuleBlock::from_packs(&[base_weather_pack()]).expect("weather block")
}

#[derive(Deserialize)]
pub struct Fixture {
    pub expect: String,
    pub conditions: Conditions,
}

#[derive(Deserialize)]
struct Fixtures {
    worlds: Vec<Fixture>,
}

pub fn fixtures() -> Vec<Fixture> {
    let f: Fixtures =
        sse_core::json::from_text(sse_builtin::text("tests/fixtures/weather/worlds.json"))
            .expect("weather fixtures");
    f.worlds
}

pub fn fixture(label: &str) -> Conditions {
    fixtures()
        .into_iter()
        .find(|f| f.conditions.label == label)
        .unwrap_or_else(|| panic!("no weather fixture {label}"))
        .conditions
}

fn digest<T: serde::Serialize>(t: &T) -> String {
    let text = serde_json::to_string(t).expect("serialisable");
    sse_core::ContentHash::of(&text).expect("hash").hex()
}

/// Golden: every fixture's regime, climate digest and one field tile digest.
pub fn golden() -> serde_json::Value {
    let b = block();
    let key = TileKey::new(0, 1, 0, 0).expect("tile");
    let rows: Vec<_> = fixtures()
        .iter()
        .map(|f| {
            let c = &f.conditions;
            let cl = b.climate(c);
            let t = b.field(c, Date { day: 100.0 }, key, 8, &[]);
            serde_json::json!({
                "world": c.label, "regime": cl.regime, "condensate": cl.condensate,
                "climate": digest(&cl), "field": digest(&t),
            })
        })
        .collect();
    serde_json::json!({ "version": crate::WEATHER_VERSION, "block": b.id(), "worlds": rows })
}

/// Golden for W2: Earth's systems on two dates, a field tile and a report;
/// identical on every device.
pub fn storms_golden() -> serde_json::Value {
    let b = block();
    let e = fixture("Earth");
    let dates = [Date { day: 100.0 }, Date { day: 250.5 }];
    let sys: Vec<_> = dates
        .iter()
        .map(|d| {
            let s = b.systems(&e, *d, &[]);
            serde_json::json!({
                "day": d.day, "count": s.len(),
                "ids": s.iter().map(|x| x.id.clone()).collect::<Vec<_>>(), "digest": digest(&s),
            })
        })
        .collect();
    let key = TileKey::new(1, 2, 1, 1).expect("tile");
    let tile = b.field(&e, dates[1], key, 8, &[]);
    let r = b.report(&e, dates[1], 15.0, -60.0, &[], None);
    serde_json::json!({ "systems": sys, "tile": digest(&tile), "report": r.lines })
}

// ---- Goldens run natively and in the browser harness (sse-harness-wasm) ----------

/// Golden: each fixture's layout numbers, polar regimes, systems on two
/// dates and one field tile, by digest.
pub fn giants_golden() -> serde_json::Value {
    use crate::giants::*;
    let gs = base_settings();
    let key = TileKey::new(0, 1, 0, 0).expect("tile key");
    let rows: Vec<_> = fixtures()
        .iter()
        .map(|f| {
            let c = &f.conditions;
            let l = layout(&gs, c);
            let s1 = giant_systems(&gs, c, Date { day: 1000.0 });
            let s2 = giant_systems(&gs, c, Date { day: 9000.0 });
            let t = giant_tile(&gs, c, Date { day: 1000.0 }, key, 8);
            let flow = crate::eddies::flow_table(&gs, &crate::scenario::settings().climate, c, 1000.0, 5.0);
            serde_json::json!({
                "world": c.label,
                "jets": l.jets,
                "burger": l.burger,
                "a_over_ld": l.a_over_ld,
                "polar_jet_lat_deg": l.polar_jet_lat_deg,
                "polygon_waves": l.polygon_waves,
                "poles": l.poles.iter().map(|p| serde_json::json!({
                    "north": p.north, "regime": p.regime, "ring": p.ring_count, "polygon": p.polygon_sides,
                })).collect::<Vec<_>>(),
                "systems_day_1000": s1.len(),
                "systems_day_9000": s2.len(),
                "layout": digest(&l),
                "systems": digest(&(s1, s2)),
                "field": digest(&t),
                "flow": digest(&flow),
                "eddies_day_1000_span_5": flow.eddies.len(),
                "eddy_power_w_kg": flow.facts.eddy_power_w_kg,
            })
        })
        .collect();
    serde_json::json!({ "version": crate::WEATHER_VERSION, "giants": rows })
}

// ---- W6: switching blocks on a saved campaign (weather-swap.json) --------

/// The pack stack the swap golden runs on.
pub fn stack() -> Vec<sse_pack::PackManifest> {
    vec![base_weather_pack()]
}

/// The rule block's id and the zonal block's id.
pub fn ids() -> (BlockId, BlockId) {
    let r = registry();
    (r[0].clone(), r[1].clone())
}

/// The zonal block from the base stack.
pub fn zonal() -> ZonalBlock {
    ZonalBlock::from_packs(&stack()).expect("zonal block")
}

/// A saved campaign: a named storm on Earth, a GM order and a triggered
/// storm, and the locked world's permanent substellar storm recorded.
pub fn campaign() -> (WeatherManifest, Vec<Conditions>) {
    let (rule, _) = ids();
    let b = crate::scenario::block();
    let e = fixture("Earth");
    let l = fixture("Locked temperate world");
    let mut m = WeatherManifest::new(rule);
    let s = b
        .systems(&e, Date { day: 50.0 }, &[])
        .into_iter()
        .find(|s| s.kind == "cyclone")
        .expect("an Earth cyclone");
    m.pins.push(WorldPin {
        world: e.address.clone(),
        pin: Pin {
            id: s.id.clone(),
            name: "Storm Ada".into(),
            system: s,
        },
    });
    let sub = b
        .systems(&l, Date { day: 3.0 }, &[])
        .into_iter()
        .find(|s| s.kind == "substellar-storm")
        .expect("substellar storm");
    m.pins.push(WorldPin {
        world: l.address.clone(),
        pin: Pin {
            id: sub.id.clone(),
            name: "The Eye".into(),
            system: sub,
        },
    });
    m.authored.push(WorldPin {
        world: e.address.clone(),
        pin: hooks::order_clear("gm-clear-1", 51.5, -0.1, 300.0, 60.0, 62.0),
    });
    m.authored.push(WorldPin {
        world: e.address.clone(),
        pin: hooks::trigger_storm(&b, &e, "gm-storm-1", "cyclone", 45.0, -30.0, 70.0, 4.0),
    });
    (
        m,
        vec![e, l, fixture("Mars"), fixture("Venus"), fixture("Titan")],
    )
}

/// Golden: the zonal block's climate on every fixture and the campaign's
/// shown difference (`tests/golden/weather-swap.json`).
pub fn swap_golden() -> serde_json::Value {
    use crate::swap::*;
    let z = zonal();
    let r = crate::scenario::block();
    let rows: Vec<_> = fixtures()
        .iter()
        .map(|f| {
            let c = &f.conditions;
            let cl = z.climate(c);
            let d = compare(&r, &z, c);
            serde_json::json!({
                "world": c.label,
                "cloud": [d.cloud_from, d.cloud_to],
                "precip_m_yr": [d.precip_from_m_yr, d.precip_to_m_yr],
                "within": d.within(),
                "climate": sse_core::ContentHash::of(&serde_json::to_string(&cl).expect("climate text")).expect("hash").hex(),
            })
        })
        .collect();
    let (m, worlds) = campaign();
    let rep = swap(&stack(), &m, &worlds, &ids().1).expect("swap");
    serde_json::json!({ "block": z.id(), "worlds": rows, "swap": rep.lines })
}

/// The aerosol fixture: Io's conditions and both worlds' sources
/// (`tests/fixtures/weather/aerosols.json`, handed over by the caller).
#[derive(Deserialize)]
pub struct AerosolFixture {
    pub io: Conditions,
    pub io_sources: crate::aerosols::Sources,
    pub earth_sources: crate::aerosols::Sources,
}

/// Golden: plumes, cells and veil cooling (`tests/golden/weather-aerosols.json`).
pub fn aerosols_golden(fixture_text: &str) -> serde_json::Value {
    use crate::aerosols::*;
    let a = AerosolSettings::from_packs(&[base_weather_pack()]).expect("aerosol settings");
    let w = settings();
    let e = fixture("Earth");
    let f: AerosolFixture = sse_core::json::from_text(fixture_text).expect("aerosol fixture");
    let d = Date { day: 101.0 };
    let earth = plumes(&a, &w, &e, d, &f.earth_sources);
    let io = plumes(&a, &w, &f.io, Date { day: 15.0 }, &f.io_sources);
    let cells: Vec<_> = [
        (15.1, 120.3),
        (15.1, 125.0),
        (45.0, 14.0),
        (34.0, -118.2),
        (19.4, -157.0),
    ]
    .iter()
    .map(|(lat, lon)| {
        let b = block();
        let p = b.prepare(&e, d);
        let mut c = b.zonal_cell(&e, &p, *lat, *lon);
        let o = imprint_aerosols(&a, &w, &e, d, &f.earth_sources, None, &mut c);
        serde_json::json!({ "lat": lat, "lon": lon, "aerosols": c.aerosols, "out": o })
    })
    .collect();
    let cooling: Vec<_> = (0..8)
        .map(|q| {
            let day = 100.0 + 0.5 * 365.25 * q as f64;
            serde_json::json!([
                day,
                veil_cooling_k(&a, &w, &e, Date { day }, &f.earth_sources, 0.0)
            ])
        })
        .collect();
    serde_json::json!({ "earth_plumes": earth, "io_plumes": io, "cells": cells, "cooling_k": cooling })
}
