//! `ship_sums` (SS1): the one set of ship sums every screen reads. The
//! sums are sse-nav's (`sums`, `build`), each figure its block's; this file
//! only gathers what they read: the parts palette and ship rules in force,
//! and how the master data sheet stores each fuel and rates each alloy.

use crate::protocol::Response;
use crate::{err, nav};
use serde_json::{json, Map, Value as J};
use sse_nav::build::{self, Alloy, ShipParts};
use sse_nav::sums::{self, Leg, StoredPart, Stores, SumsIn};
use std::collections::BTreeMap;

/// The year a build's truss alloy is read in when the ask gives none.
const DEFAULT_YEAR: f64 = 2026.0;

/// The built-in base-parts and base-ships (the floor), then each loaded
/// pack's, bottom first.
pub(crate) fn parts_in(ms: &[sse_pack::PackManifest]) -> ShipParts {
    let floor: Vec<sse_pack::PackManifest> = [
        "packs/base-parts/pack.json",
        "packs/base-ships/pack.json",
        "packs/base-tech/pack.json",
    ]
    .iter()
    .filter_map(|p| sse_pack::PackManifest::from_json(sse_builtin::text(p)).ok())
    .collect();
    let layers: Vec<BTreeMap<String, J>> = floor.iter().chain(ms).map(layer).collect();
    ShipParts::from_stack(layers.iter())
}

/// The keys of a pack's `provides.other` the ship sums read, as JSON: the
/// palette, the ship rules, and the held part files `builds.parts` names.
fn layer(m: &sse_pack::PackManifest) -> BTreeMap<String, J> {
    let o = &m.provides.other;
    let mut out = BTreeMap::new();
    for k in [
        "palette",
        "ship_design",
        "builds",
        "station_design",
        "tech",
        "sensors",
    ] {
        if let Some(v) = o.get(k).and_then(|v| serde_json::to_value(v).ok()) {
            out.insert(k.to_string(), v);
        }
    }
    let files: Vec<String> = match out.get("builds").map(|b| &b["parts"]) {
        Some(J::String(s)) => vec![s.clone()],
        Some(J::Array(a)) => a
            .iter()
            .filter_map(|x| x.as_str().map(String::from))
            .collect(),
        _ => vec![],
    };
    if let Some(sse_core::cbor::Value::Map(held)) = o.get("contents") {
        let mut c = Map::new();
        for (name, v) in held {
            if files.contains(name) {
                if let Ok(j) = serde_json::to_value(v) {
                    c.insert(name.clone(), j);
                }
            }
        }
        out.insert("contents".into(), J::Object(c));
    }
    out
}

fn row<'a>(r: &'a sse_reference::Reference, table: &str, id: &str) -> Option<&'a Map<String, J>> {
    r.row(table, id)
}

/// How the sheet stores a fuel: its mixture `fuel-<id>` mixed by mass, each
/// substance at its liquid density. A fuel with no mixture row, or a part
/// with no density, is left out (its tanks are not sized).
fn store_of(r: &sse_reference::Reference, fuel: &str) -> Option<Vec<StoredPart>> {
    let mix = row(r, "mixtures", &format!("fuel-{fuel}"))?;
    if mix
        .get("by")
        .and_then(J::as_str)
        .is_some_and(|b| b != "mass")
    {
        return None;
    }
    let recipe = mix.get("recipe")?.as_object()?;
    let mut out = vec![];
    for (id, share) in recipe {
        let sub = row(r, "substances", id)?;
        let d = &sub.get("phases")?["density_liquid"];
        let v = d["v"].as_f64().filter(|v| *v > 0.0)?;
        let plain = sub
            .get("names")
            .and_then(|n| n["plain"].as_str())
            .unwrap_or(id);
        out.push(StoredPart {
            name: format!("liquid {plain}"),
            share: share.as_f64()?,
            kg_m3: v,
            src: d["src"].as_str().unwrap_or("").into(),
        });
    }
    (!out.is_empty()).then_some(out)
}

fn alloy_of(r: &sse_reference::Reference, id: &str) -> Option<Alloy> {
    let a = row(r, "mixtures", id)?;
    let num = |k: &str| a.get(k).and_then(|x| x["v"].as_f64());
    Some(Alloy {
        name: a
            .get("names")
            .and_then(|n| n["plain"].as_str())
            .unwrap_or(id)
            .into(),
        density: num("density").filter(|d| *d > 0.0)?,
        tensile: num("tensile_strength"),
        yield_strength: num("yield_strength"),
    })
}

pub(crate) struct Ask<'a> {
    pub ship: Option<&'a J>,
    pub build: Option<&'a J>,
    pub year: Option<f64>,
    pub shell_m2: Option<f64>,
    pub waste_per_jet: Option<f64>,
    pub legs: Option<&'a [Leg]>,
    pub refuel: bool,
    pub reserve: Option<f64>,
    pub engine_n: Option<f64>,
    /// What the craft has aboard now (SD1).
    pub aboard: Option<&'a sse_nav::design::Aboard>,
}

pub(crate) fn answer(
    parts: &ShipParts,
    reference: &sse_reference::Reference,
    a: Ask,
) -> Result<J, Response> {
    let bad = |m: String| err("bad_value", m);
    let mut recipe: Option<build::Recipe> = match a.build {
        Some(b) => Some(serde_json::from_value(b.clone()).map_err(|e| bad(format!("build: {e}")))?),
        None => None,
    };
    if let Some(k) = a.aboard {
        k.check().map_err(bad)?;
        if let Some(r) = recipe.as_mut() {
            k.onto_recipe(r);
        }
    }
    let given = match (a.ship, &recipe) {
        (Some(s), None) => Some(nav::ship(&nav::nav_settings(), s)?),
        (None, Some(_)) => None,
        _ => return Err(bad("give one of ship or build".into())),
    };
    // Every fuel the sums may read: the ship's, the build's, each tank's,
    // and hydrogen for a jump drive's tank.
    let mut fuels: Vec<String> = vec!["hydrogen".into()];
    if let Some(s) = &given {
        fuels.extend(s.fuels.iter().cloned());
    }
    if let Some(r) = &recipe {
        fuels.extend(r.fuels.iter().cloned());
        fuels.extend(r.parts.iter().filter_map(|p| p.fuel.clone()));
    }
    let mut stores: Stores = BTreeMap::new();
    for f in fuels {
        if let std::collections::btree_map::Entry::Vacant(e) = stores.entry(f) {
            if let Some(s) = store_of(reference, e.key()) {
                e.insert(s);
            }
        }
    }
    let alloys = |id: &str| alloy_of(reference, id);
    let sheet = build::Sheet {
        stores: &stores,
        alloys: &alloys,
    };
    let (ship, totals) = match (given, &recipe) {
        (Some(s), _) => (s, None),
        (None, Some(r)) => {
            let t = build::totals(r, &parts.palette, &sheet, a.year.unwrap_or(DEFAULT_YEAR));
            (build::record(r, &t), Some(t))
        }
        (None, None) => unreachable!("one of ship or build"),
    };
    let mut ship = ship;
    if let Some(k) = a.aboard {
        k.onto_ship(&mut ship);
    }
    // A build with no shield fitted carries none (its record falls back to
    // the planner's default areal density, which is not a fitted shield).
    let unshielded = recipe
        .as_ref()
        .is_some_and(|r| !r.shield_g_cm2.is_some_and(|g| g > 0.0));
    let shell = a
        .shell_m2
        .or(totals.as_ref().map(|t| t.crew_area_m2).filter(|x| *x > 0.0))
        .filter(|_| !unshielded);
    let needs = sums::ship_sums(
        &ship,
        &SumsIn {
            rules: &parts.rules,
            stores: &stores,
            shell_m2: shell,
            waste_per_jet: a.waste_per_jet,
        },
    );
    // The broker's legs carry the cargo themselves: a build's dry mass
    // without it.
    let legs_dry = totals.as_ref().map(|t| t.dry_t).unwrap_or(ship.dry_t);
    let mut out = json!({
        "record": ship,
        "needs": needs,
        "blocks": sums::blocks(),
    });
    if !ship.sensors.is_empty() {
        let (list, bands) = sensors_of(&ship.sensors, &parts.sensor_kinds);
        out["sensors"] = J::Array(list);
        out["bands"] = json!(bands);
    }
    if let Some(t) = totals {
        out["totals"] = serde_json::to_value(t).expect("totals");
    }
    if let Some(legs) = a.legs {
        let reserve = a.reserve.unwrap_or(ship.reserve).clamp(0.0, 0.99);
        let (tank_t, per_leg_t) = sums::legs_propellant(
            legs_dry,
            ship.exhaust_km_s * 1000.0,
            legs,
            a.refuel,
            reserve,
        );
        // The tank room for that load, at the build's first fuel as stored
        // (null when the sheet cannot size it), and the mass at the start.
        let fuel0 = recipe
            .as_ref()
            .and_then(|r| r.fuels.first())
            .or(ship.fuels.first());
        let rho = fuel0.and_then(|f| build::fuel_density(&stores, f));
        let tank_m3 = rho
            .filter(|_| tank_t.is_finite())
            .map(|d| sums::stowed_volume(tank_t * 1000.0, d));
        let start_t = legs_dry + tank_t + legs.first().map(|l| l.cargo_t).unwrap_or(0.0);
        let twr = a
            .engine_n
            .filter(|f| *f > 0.0 && start_t.is_finite())
            .map(|f| sums::thrust_to_weight(f, start_t * 1000.0));
        out["legs"] = json!({
            "tank_t": tank_t, "per_leg_t": per_leg_t, "reserve": reserve,
            "dry_t": legs_dry, "start_t": start_t, "tank_m3": tank_m3,
            "fuel": fuel0, "twr_each": twr,
            "block": sums::MASS_RATIO,
        });
    }
    Ok(out)
}

impl crate::Kernel {
    pub(crate) fn ship_sums(
        &mut self,
        crate::protocol::args::ShipSums {
            ship,
            build,
            year,
            shell_m2,
            waste_per_jet,
            legs,
            refuel,
            reserve,
            engine_n,
            design,
            at_s,
            aboard,
        }: crate::protocol::args::ShipSums,
    ) -> Result<Response, Response> {
        // A kept design stands in for `ship` or `build`.
        let kept = match design {
            Some(id) => {
                if ship.is_some() || build.is_some() {
                    return Err(err("bad_value", "give one of ship, build or design"));
                }
                Some(self.design_in(&id, at_s)?)
            }
            None => None,
        };
        let (ship, build) = match &kept {
            Some(d) => match &d.made {
                sse_nav::design::Made::Build(b) => (None, Some(b.clone())),
                sse_nav::design::Made::Ship(s) => (Some(s.clone()), None),
                sse_nav::design::Made::Of(id) => (Some(J::String(id.clone())), None),
            },
            None => (ship, build),
        };
        let mut sums = answer(
            &self.ship_parts,
            &self.observe.reference,
            Ask {
                ship: ship.as_ref(),
                build: build.as_ref(),
                year,
                shell_m2,
                waste_per_jet,
                legs: legs.as_deref(),
                refuel: refuel.unwrap_or(false),
                reserve,
                engine_n,
                aboard: aboard.as_ref(),
            },
        )?;
        if let Some(d) = &kept {
            sums["design"] = d.about();
        }
        Ok(Response::ShipSumsAre { sums })
    }

    /// The design `id` the campaign keeps, as in force at `at_s` (absent: now).
    pub(crate) fn design_in(
        &mut self,
        id: &str,
        at_s: Option<i64>,
    ) -> Result<sse_nav::design::Design, Response> {
        let u = self.universe()?;
        let at = sse_chronicle::UniverseTime::seconds(at_s.unwrap_or(i64::MAX));
        let r = sse_record::designs::design_at(u.chronicle.events(), at, id).ok_or_else(|| {
            err(
                "unknown_design",
                format!("no ship design {id:?} kept by then"),
            )
        })?;
        let v: J = serde_json::from_str(&r.design)
            .map_err(|e| err("bad_value", format!("design {id:?}: {e}")))?;
        sse_nav::design::Design::read(&v).map_err(|m| err("bad_value", m))
    }
}

/// SN1: what each fitted sensor is and sees. A kind is one instrument or a
/// suite of them (`instruments`, a setting's combined sensor pack); each
/// instrument's view bands are what its wavelength span or method catches
/// (`sse_sense::bands_seen`), so a ship's lenses are its sensors'. Returns
/// each mount and the bands the whole ship sees, in the view bands' order.
fn sensors_of(
    mounts: &[sse_nav::SensorMount],
    kinds: &BTreeMap<String, J>,
) -> (Vec<J>, Vec<String>) {
    let vb = sse_sense::base_view_bands().unwrap_or(sse_sense::ViewBands {
        bands: vec![],
        fields: BTreeMap::new(),
    });
    let mut seen: Vec<String> = vec![];
    let mut out = vec![];
    for m in mounts {
        let Some(k) = kinds.get(&m.kind) else {
            out.push(json!({"kind": m.kind, "count": m.count,
                "why": format!("no sensor kind {:?} in the packs in force", m.kind)}));
            continue;
        };
        let raw: Vec<&J> = match (&k["instruments"], &k["instrument"]) {
            (J::Array(a), _) => a.iter().collect(),
            (_, i @ J::Object(_)) => vec![i],
            _ => vec![],
        };
        let mut instruments = vec![];
        let mut problems = vec![];
        for i in raw {
            match serde_json::from_value::<sse_sense::Sensor>(i.clone()) {
                Ok(s) => {
                    let b = sse_sense::bands_seen(&s, &vb);
                    for x in &b {
                        if !seen.contains(x) {
                            seen.push(x.clone());
                        }
                    }
                    instruments.push(json!({"name": s.name, "method": s.method,
                        "from_m": s.from_m, "to_m": s.to_m, "bands": b}));
                }
                Err(e) => problems.push(format!("an instrument does not read: {e}")),
            }
        }
        let mut row = json!({"kind": m.kind, "label": k["label"], "count": m.count,
            "instruments": instruments});
        for key in ["range_band", "range_m", "source"] {
            if !k[key].is_null() {
                row[key] = k[key].clone();
            }
        }
        if !problems.is_empty() {
            row["why"] = json!(problems.join("; "));
        }
        out.push(row);
    }
    let order: Vec<&str> = vb
        .bands
        .iter()
        .map(|b| b.id.as_str())
        .chain(vb.fields.values().map(String::as_str))
        .collect();
    seen.sort_by_key(|b| order.iter().position(|o| o == b).unwrap_or(usize::MAX));
    (out, seen)
}

impl crate::Kernel {
    pub(crate) fn station_sums(
        &mut self,
        crate::protocol::args::StationSums {
            population,
            living,
            gravity_g,
            power_w,
            mass_kg,
            port,
            berths,
            flux_w_m2,
            frame,
        }: crate::protocol::args::StationSums,
    ) -> Result<Response, Response> {
        let p = &self.ship_parts;
        let (Some(rules), Some(limits)) = (&p.station, &p.limits) else {
            return Err(err(
                "no_station_rules",
                "the packs in force give no station_design (base-ships) or spin and strength figures (base-tech)",
            ));
        };
        if !(population.is_finite() && population >= 0.0) {
            return Err(err(
                "bad_value",
                format!("population must be zero or more, got {population}"),
            ));
        }
        let sheet = |id: &str| sse_physics::constant_or_base(id).unwrap_or(f64::NAN);
        let ask = sse_nav::station::StationAsk {
            population,
            living,
            gravity_g,
            power_w,
            mass_kg,
            port: port.unwrap_or(false),
            berths,
            flux_w_m2,
            frame,
        };
        let s = sse_nav::station::station_sums(
            rules,
            limits,
            &p.rules.radiator,
            &ask,
            sheet("g0"),
            sheet("S_sun"),
        );
        Ok(Response::StationSumsAre {
            sums: serde_json::to_value(s).map_err(|e| err("bad_value", e.to_string()))?,
        })
    }
}
