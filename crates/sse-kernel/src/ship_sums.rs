//! `ship_sums` (SS1): the one set of ship sums every screen reads. The
//! sums are sse-nav's (`sums`, `build`), each figure its block's; this file
//! only gathers what they read: the parts palette and ship rules in force,
//! and how the master data sheet stores each fuel (its reactant mix) and rates each alloy.

use crate::protocol::Response;
use crate::{err, nav};
use serde_json::{json, Map, Value as J};
use sse_core::order::Order as _;
use sse_nav::build::{self, Alloy, ShipParts};
use sse_nav::sums::{self, Leg, StoredPart, Stores, SumsIn};
use std::collections::BTreeMap;

/// The year a build's truss alloy is read in when the ask gives none.
const DEFAULT_YEAR: f64 = 2026.0;

fn row<'a>(r: &'a sse_reference::Reference, table: &str, id: &str) -> Option<&'a Map<String, J>> {
    r.row(table, id)
}

/// A mole of a gas mixture on the sheet, kg, from its recipe by volume.
fn mole_of(r: &sse_reference::Reference, id: &str) -> Option<f64> {
    let recipe = row(r, "mixtures", id)?.get("recipe")?.as_object()?;
    let gases = recipe
        .iter()
        .filter_map(|(k, v)| Some((k.clone(), v.as_f64()?)))
        .collect();
    Some(crate::atmos::mean_molar_mass(&gases)).filter(|m| *m > 0.0)
}

/// How the sheet stores a fuel: its reactant mix (`sse_nav::mix::stores`),
/// each reactant by mass at its usual ratio and stored density. A fuel that
/// is no mix, or a part with no density (antimatter), is left out (its tanks
/// are not sized).
fn store_of(r: &sse_reference::Reference, fuel: &str) -> Option<Vec<StoredPart>> {
    let out: Vec<StoredPart> = sse_nav::mix::stores(r, fuel)?
        .into_iter()
        .map(|s| StoredPart {
            name: s.name,
            share: s.share,
            kg_m3: s.kg_m3,
            src: s.src,
        })
        .collect();
    (!out.is_empty()).then_some(out)
}

/// How cold a fuel is kept: that of its reactant that takes the most room,
/// where the sheet says.
fn stored_k(r: &sse_reference::Reference, fuel: &str) -> Option<f64> {
    let room = |s: &sse_nav::mix::Store| s.share / s.kg_m3;
    sse_nav::mix::stores(r, fuel)?
        .iter()
        .max_by(|a, b| room(a).total_cmp(&room(b)))?
        .at_k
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

/// How each of `fuels` is stored, where the sheet says.
fn stores_of(r: &sse_reference::Reference, fuels: impl IntoIterator<Item = String>) -> Stores {
    let mut out: Stores = BTreeMap::new();
    for f in fuels {
        if let std::collections::btree_map::Entry::Vacant(e) = out.entry(f) {
            if let Some(s) = store_of(r, e.key()) {
                e.insert(s);
            }
        }
    }
    out
}

/// A build's totals in a year, with how its fuels are stored (DS1 reads its parts one by one).
pub(crate) fn totals_of(
    parts: &ShipParts,
    reference: &sse_reference::Reference,
    r: &build::Recipe,
    year: Option<f64>,
) -> (Stores, build::Totals) {
    let fuels = r.fuels.iter().cloned();
    let stores = stores_of(
        reference,
        fuels.chain(r.parts.iter().filter_map(|p| p.fuel.clone())),
    );
    let alloys = |id: &str| alloy_of(reference, id);
    let sheet = build::Sheet {
        stores: &stores,
        alloys: &alloys,
    };
    let t = build::totals(r, &parts.palette, &sheet, year.unwrap_or(DEFAULT_YEAR));
    (stores, t)
}

pub(crate) struct Ask<'a> {
    pub ship: Option<&'a crate::nav::ShipArg>,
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
    let stores = stores_of(reference, fuels);
    let alloys = |id: &str| alloy_of(reference, id);
    let sheet = build::Sheet {
        stores: &stores,
        alloys: &alloys,
    };
    let (ship, totals) = match (given, &recipe) {
        (Some(s), _) => (s, None),
        (None, Some(r)) => {
            let t = build::totals(r, &parts.palette, &sheet, a.year.unwrap_or(DEFAULT_YEAR));
            (
                build::record(r, &t, &parts.palette, &parts.rules, &stores),
                Some(t),
            )
        }
        (None, None) => unreachable!("one of ship or build"),
    };
    // Why a build with an engine burns in short kicks, where it does (VS4).
    let short_burns = totals
        .as_ref()
        .filter(|_| ship.accel_g > 0.0)
        .and_then(|t| sse_nav::endurance::short_of_long(&ship, t, &parts.rules, &stores));
    // What holds a build with nobody aboard, where that is not a crew (VS4).
    let limit_says = match (&totals, &recipe) {
        (Some(t), Some(r)) if r.crew == Some(0) => {
            sse_nav::endurance::frame_limit(r, t, &parts.palette, &parts.rules, &stores)
                .map(|f| f.says())
        }
        _ => None,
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
    if let Some(why) = short_burns {
        out["short_burns"] = why.into();
    }
    if let Some(says) = limit_says {
        out["limit_says"] = says.into();
    }
    if !ship.sensors.is_empty() {
        let (list, bands) = sensors_of(&ship.sensors, &parts.sensor_kinds);
        out["sensors"] = J::Array(list);
        out["bands"] = json!(bands);
    }
    if let Some(r) = &recipe {
        let jets = build::jets(r, parts);
        if !jets.is_empty() {
            out["jets"] = json!(jets);
        }
        let cold = |fuel: &str| stored_k(reference, fuel);
        let skins = sse_nav::skins::skins(r, parts, needs.radiator_k, &cold);
        if !skins.is_empty() {
            out["skins"] = json!(skins);
        }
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
    /// MS2: a fleet filled in orbit (`sse_nav::fleet`).
    pub(crate) fn fleet_plan(
        &mut self,
        crate::protocol::args::FleetPlan {
            fleets,
            stores,
            days,
        }: crate::protocol::args::FleetPlan,
    ) -> Result<Response, Response> {
        let plan =
            sse_nav::fleet::plan(&fleets, stores.as_ref()).map_err(|why| err("bad_fleet", why))?;
        let mut out = json!(plan);
        if days == Some(true) {
            out["days"] = json!(plan.days);
        }
        Ok(Response::FleetPlanned { plan: out })
    }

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
            states,
            state,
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
            Some(d) => crate::nav::made(d)?,
            None => (ship, build),
        };
        let parts = sse_physics::read::<ShipParts>();
        // YD19: the ship's named states: its design's, or those given beside a
        // build that is not kept yet (the Shipyard's).
        let given = states.unwrap_or_default();
        if kept.is_some() && !given.is_empty() {
            return Err(err("bad_value", "a design brings its own states"));
        }
        let recipe = match (&kept, &build) {
            (Some(d), _) => crate::ship_states::recipe_of(d)?,
            (None, Some(b)) if !given.is_empty() => {
                let r = crate::ship_states::read_recipe(b)?;
                crate::ship_states::check_given(&given, &r, &parts)?;
                Some(r)
            }
            (None, None) if !given.is_empty() => {
                return Err(err("bad_value", "states go with a build or a design"));
            }
            _ => None,
        };
        let all = kept.as_ref().map_or(given, |d| d.states.clone());
        // Asked in a state: the build as it stands there, what it let go gone.
        let build = match (&state, &recipe) {
            (Some(id), Some(r)) => {
                let r = crate::ship_states::standing(&all, r, id)?;
                Some(serde_json::to_value(r).expect("plain"))
            }
            (Some(id), None) if !all.iter().any(|s| s.id == *id) => {
                return Err(err(
                    "unknown_state",
                    format!("the ship has no state {id:?}"),
                ));
            }
            _ => build,
        };
        let mut sums = answer(
            &parts,
            &self.observe.reference,
            Ask {
                ship: ship.as_ref(),
                build: build.as_ref(),
                // A kept design is read at its own year unless the ask names one.
                year: year.or(kept.as_ref().and_then(|d| d.year).map(|y| y as f64)),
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
        // YD19: each of its states, summed as it stands.
        if !all.is_empty() {
            let year = year.or(kept.as_ref().and_then(|d| d.year).map(|y| y as f64));
            sums["states"] = crate::ship_states::sums(
                &all,
                recipe.as_ref(),
                &parts,
                &self.observe.reference,
                year,
                &sums,
            )?;
        }
        if let Some(id) = state {
            sums["state"] = J::String(id);
        }
        Ok(Response::ShipSumsAre { sums })
    }

    /// What a request asks to be flown down: `{design: id}` or `{build: …, year?}` is judged from its own parts (LA1),
    /// and a design that states its landing figures flies on them; anything else is a lander as before.
    pub(crate) fn flies(
        &mut self,
        v: &J,
        at_s: Option<i64>,
    ) -> Result<crate::descent::Flies, Response> {
        use crate::descent::{lander_of, Flies};
        let nav = sse_nav::settings();
        let bad = |m: String| err("bad_value", m);
        let last_blast = v.get("last_blast").and_then(J::as_bool);
        let only = |l| Flies {
            given: Some(l),
            parts: None,
            last_blast,
        };
        let mut on_air = false;
        let (given, build, year) = match (v.get("design"), v.get("build")) {
            (Some(id), None) => {
                let id = id
                    .as_str()
                    .ok_or_else(|| bad("lander: design is an id".into()))?;
                let d = self.design_in(id, at_s)?;
                on_air = d
                    .vehicle
                    .as_ref()
                    .is_some_and(|v| v.moves == sse_nav::design::Moves::FliesOnAir);
                match (crate::nav::made(&d)?, d.lander) {
                    ((_, Some(b)), l) => (l, b, d.year.map(|y| y as f64)),
                    (_, Some(l)) => return Ok(only(l)),
                    // No parts to go by, only a ship's stated figures.
                    ((Some(s), None), None) => {
                        let ship = nav::ship(&nav, &s)?;
                        return Ok(only(sse_nav::entry::ship_as_lander(&nav.entry, &ship)));
                    }
                    _ => return Err(bad(format!("design {id:?} has nothing to fly"))),
                }
            }
            (None, Some(b)) => (None, b.clone(), v.get("year").and_then(J::as_f64)),
            _ => return Ok(only(lander_of(&nav, v)?)),
        };
        let recipe: build::Recipe =
            serde_json::from_value(build).map_err(|e| bad(format!("build: {e}")))?;
        let parts = sse_physics::read::<ShipParts>();
        let judged = parts.rules.abilities.clone().and_then(|rules| {
            let (stores, t) = totals_of(&parts, &self.observe.reference, &recipe, year);
            let mut figures =
                sse_nav::figures::figures(&recipe, &t, &parts.palette, &stores, &rules)?;
            figures.flies = on_air;
            let ship = build::record(&recipe, &t, &parts.palette, &parts.rules, &stores);
            Some((sse_nav::landing::Craft { figures, ship }, rules))
        });
        if given.is_none() && judged.is_none() {
            return Err(bad("the build has no parts to come down".into()));
        }
        Ok(Flies {
            given,
            parts: judged,
            last_blast,
        })
    }

    /// The design `id` the campaign keeps, as in force at `at_s` (absent: now).
    pub(crate) fn design_in(
        &mut self,
        id: &str,
        at_s: Option<i64>,
    ) -> Result<sse_nav::design::Design, Response> {
        let at = sse_chronicle::UniverseTime::seconds(at_s.unwrap_or(i64::MAX));
        // The campaign's own design first, else a pack's (YD0, `designs`).
        let kept = match self.universe() {
            Ok(u) => sse_record::designs::design_at(u.chronicle.events(), at, id),
            Err(_) => None,
        };
        let Some(r) = kept else {
            return sse_physics::read::<ShipParts>()
                .designs
                .get(id)
                .cloned()
                .ok_or_else(|| {
                    err(
                        "unknown_design",
                        format!("no ship design {id:?} kept by then or carried by a pack"),
                    )
                });
        };
        let v: J = sse_core::json::value(&r.design)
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
    seen.order_by_key(|b| order.iter().position(|o| o == b).unwrap_or(usize::MAX));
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
        let p = sse_physics::read::<ShipParts>();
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

    pub(crate) fn base_sums(
        &mut self,
        crate::protocol::args::BaseSums {
            population,
            world,
            people,
            pressure_pa,
            temperature_k,
            dose_sv_s,
            insolation_w_m2,
            latitude_deg,
            solar_day_s,
            gust_m_s,
            air_molar_mass_kg_mol,
            shell_m2,
            loads,
            power,
            ships_fuelled,
            wares,
            aloft_bar,
            fill,
            hangs_t,
            docks_t,
            links,
        }: crate::protocol::args::BaseSums,
    ) -> Result<Response, Response> {
        let (mut open, c) = match &world {
            Some(w) => {
                let (o, c) = self.open_ground(w, latitude_deg.unwrap_or(0.0))?;
                (o, Some(c))
            }
            None => (OpenGround::default(), None),
        };
        let p = sse_physics::read::<ShipParts>();
        let Some(rules) = &p.base else {
            return Err(err(
                "no_base_rules",
                "the packs in force give no base_design (base-ships)",
            ));
        };
        if !(population.is_finite() && population >= 0.0) {
            return Err(err(
                "bad_value",
                format!("population must be zero or more, got {population}"),
            ));
        }
        if let Some(id) = &people {
            if !rules.people.iter().any(|p| &p.id == id) {
                return Err(err("bad_value", format!("no such people: {id}")));
            }
        }
        for (what, t) in [("hangs_t", hangs_t), ("docks_t", docks_t)] {
            if t.is_some_and(|t| !(t.is_finite() && t >= 0.0)) {
                return Err(err("bad_value", format!("{what} must be zero or more")));
            }
        }
        let aloft = match aloft_bar {
            None => None,
            Some(bar) => {
                Some(self.air_there(rules, c.as_ref(), people.as_deref(), bar, latitude_deg)?)
            }
        };
        if let (Some(l), Some(c)) = (&aloft, &c) {
            open.pressure_pa = Some(l.p_bar * 1e5);
            open.temperature_k = Some(l.t_k);
            open.air_molar_mass_kg_mol = Some(c.mean_molar_kg);
            // The air above stops the radiation and dims the light by amounts
            // that are read at the ground alone; nothing can be dug or drawn
            // from it either.
            open.dose_sv_s = None;
            open.insolation_w_m2 = None;
            open.open_water = Some(false);
            open.ground_ice = Some(false);
        }
        let afloat = aloft.as_ref().map(|l| sse_nav::base::Afloat {
            density_kg_m3: l.density_kg_m3,
            molar_kg: rules
                .float
                .iter()
                .flat_map(|r| &r.fills)
                .map(|f| {
                    let one = [(f.id.clone(), 1.0)].into_iter().collect();
                    (f.id.clone(), crate::atmos::mean_molar_mass(&one))
                })
                .filter(|(_, m)| *m > 0.0)
                .collect(),
            fill,
            hangs_kg: hangs_t.unwrap_or(0.0) * 1000.0,
            docks_kg: docks_t.unwrap_or(0.0) * 1000.0,
        });
        let alloy =
            alloy_of(&self.observe.reference, &rules.wall.alloy).and_then(|a| a.yield_strength);
        let ask = sse_nav::base::BaseAsk {
            population,
            people,
            pressure_pa: pressure_pa.or(open.pressure_pa),
            temperature_k: temperature_k.or(open.temperature_k),
            dose_sv_s: dose_sv_s.or(open.dose_sv_s),
            insolation_w_m2: insolation_w_m2.or(open.insolation_w_m2),
            latitude_deg,
            solar_day_s: solar_day_s.or(open.solar_day_s),
            gust_m_s,
            air_molar_mass_kg_mol: air_molar_mass_kg_mol.or(open.air_molar_mass_kg_mol),
            shell_m2,
            loads,
            power,
            o2_share: open.o2_share,
            co2_share: open.co2_share,
            open_water: open.open_water,
            ground_ice: open.ground_ice,
            ships_fuelled,
            wares,
            inside_molar_kg_mol: rules
                .stores
                .as_ref()
                .and_then(|s| mole_of(&self.observe.reference, &s.air)),
            afloat,
            links,
            star_distance_m: open.star_distance_m,
        };
        let s = sse_nav::base::base_sums(
            rules,
            &p.rules.radiator,
            &ask,
            alloy.unwrap_or(f64::NAN),
            sse_physics::constant_or_base("R_gas").unwrap_or(f64::NAN),
            sse_physics::constant_or_base("atm").unwrap_or(f64::NAN),
            crate::clock::JULIAN_YEAR_S,
        );
        let mut sums = serde_json::to_value(s).map_err(|e| err("bad_value", e.to_string()))?;
        if let Some(l) = aloft {
            sums["aloft"] = serde_json::to_value(l).map_err(|e| err("bad_value", e.to_string()))?;
        }
        Ok(Response::BaseSumsAre { sums })
    }

    /// The air a floating base is asked to hold at.
    fn air_there(
        &self,
        rules: &sse_nav::base::BaseRules,
        c: Option<&sse_climate::Conditions>,
        people: Option<&str>,
        bar: f64,
        latitude_deg: Option<f64>,
    ) -> Result<sse_weather::aloft::AirLevel, Response> {
        let c =
            c.ok_or_else(|| err("bad_value", "aloft_bar needs the world whose air it is in"))?;
        if !(bar.is_finite() && bar >= 0.0) {
            return Err(err(
                "bad_value",
                format!("aloft_bar must be zero or more, got {bar}"),
            ));
        }
        let block = crate::weather::rule_block();
        let sky = sse_weather::aloft::Sky::of(&block, c)
            .ok_or_else(|| err("no_air", "there is no air there to float in"))?;
        let p = if bar > 0.0 {
            bar
        } else {
            let who = people
                .and_then(|id| rules.people.iter().find(|p| p.id == id))
                .or(rules.people.first());
            sky.level_for(
                who.map_or(f64::NAN, |w| w.inside_k),
                rules.float.as_ref().map_or(1.0, |r| r.deepest_bar),
            )
        };
        Ok(sky.level(p, latitude_deg.unwrap_or(0.0)))
    }

    /// Settings blocks as the packs in force have them (SD5), for a screen
    /// that draws from them.
    pub(crate) fn settings_in_force(
        &self,
        crate::protocol::args::SettingsInForce { keys, every }: crate::protocol::args::SettingsInForce,
    ) -> Result<Response, Response> {
        let p = sse_physics::now().ok_or_else(|| err("no_stack", "no packs are in force"))?;
        Ok(Response::SettingsAre {
            settings: keys
                .into_iter()
                .filter_map(|k| {
                    let v = if every == Some(true) {
                        let all: Vec<_> = p.settings_all(&k).iter().map(|(_, v)| v).collect();
                        serde_json::to_value((!all.is_empty()).then_some(all)?)
                    } else {
                        serde_json::to_value(p.settings(&k)?)
                    };
                    Some((k, v.ok()?))
                })
                .collect(),
        })
    }

    /// What a world's own record says of its open ground (BM1): the climate's
    /// conditions and the field stage's dose. A deep envelope has no ground
    /// to say anything of but its sunlight.
    pub(crate) fn open_ground(
        &mut self,
        world: &str,
        latitude_deg: f64,
    ) -> Result<(OpenGround, sse_climate::Conditions), Response> {
        let system = world
            .parse()
            .ok()
            .and_then(|a| crate::system_of(&a))
            .ok_or_else(|| err("bad_address", format!("{world} is not a world of a system")))?;
        let (c, _, b, _) = self.body_conditions(&system.to_string(), world, None)?;
        let mut c: sse_climate::Conditions =
            serde_json::from_value(c).map_err(|e| err("bad_value", e.to_string()))?;
        // A moon locked to its planet still turns under its star; the
        // climate's own flag calls a catalogued moon star-locked (its address
        // ends in `body`, as a planet's does).
        c.star_locked &= b.star_au.is_none();
        let u = self.universe.as_ref().expect("its conditions were read");
        let dose_sv_s = crate::fields::ground_dose_sv_s(
            &u.chronicle,
            &u.seed,
            &system,
            u.runs.get(&system.to_string()),
            &self.observe.reference,
            world,
            &c,
        );
        let day_s = c.solar_day_hours() * 3600.0;
        let airless = c.pressure_bar <= 0.0;
        // Bare ground's own mean through its days and its year; nobody has
        // said where a base stands on a world that keeps one face to its star.
        let temperature_k = if day_s.is_finite() && crate::star_weather::bare(&c) {
            let cs = sse_climate::settings();
            sse_climate::airless::ground_year(&cs, &c, latitude_deg, 0.0)
                .map_err(|e| err("no_ground_day", e))?
                .mean_k
        } else {
            c.t_surface_k
        };
        let open = OpenGround {
            pressure_pa: Some(c.pressure_bar * 1e5),
            temperature_k: Some(temperature_k),
            dose_sv_s,
            insolation_w_m2: Some(c.flux_w_m2),
            solar_day_s: day_s.is_finite().then_some(day_s),
            air_molar_mass_kg_mol: (!airless).then_some(c.mean_molar_kg),
            o2_share: c.gases.get("o2").copied(),
            co2_share: c.gases.get("co2").copied(),
            open_water: Some(c.liquid.as_deref() == Some("water") && c.ocean_fraction > 0.0),
            ground_ice: Some(c.ground_ice_kg_m2.get("h2o").is_some_and(|m| *m > 0.0)),
            star_distance_m: b
                .star_au
                .or(b.orbit.as_ref().map(|o| o.a_au))
                .map(|au| au * sse_core::sheet::AU),
        };
        Ok((open, c))
    }
}

/// A world's open ground as [`crate::Kernel::base_sums`] fills in what was not
/// said of the spot.
#[derive(Default)]
pub(crate) struct OpenGround {
    pressure_pa: Option<f64>,
    temperature_k: Option<f64>,
    dose_sv_s: Option<f64>,
    insolation_w_m2: Option<f64>,
    solar_day_s: Option<f64>,
    air_molar_mass_kg_mol: Option<f64>,
    o2_share: Option<f64>,
    co2_share: Option<f64>,
    open_water: Option<bool>,
    ground_ice: Option<bool>,
    star_distance_m: Option<f64>,
}
