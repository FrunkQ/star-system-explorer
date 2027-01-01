//! `plan_voyage` (V8 part 3): NAV's voyage finder over the campaign's star
//! cells. The systems come from the cells around the start (and the
//! destination), as `star_cell` draws them at the campaign's now; what the
//! crew knows of fuel and which systems it has surveyed come with the ask
//! (the autopilot program fills them from its seat's audience, J6 part 2).

use crate::err;
use crate::protocol::Response;
use sse_core::order::Order as _;
use sse_cosmos::stars::Stars;
use sse_nav::links::{Link, LinkEnd, Links};
use sse_nav::voyage::{self, Goal, Minimise, Options, VoyageSystem};
use std::collections::BTreeMap;

pub(crate) struct Ask<'a> {
    pub from: &'a str,
    /// The ship drifts between the stars and starts from there (VS2), and the star cell it is in now, which the
    /// search is then centred on.
    pub drift: Option<(sse_nav::star_burns::StarDrift, [i64; 3])>,
    pub to: Option<&'a str>,
    pub home: Option<&'a str>,
    pub ship: &'a crate::nav::ShipArg,
    pub minimise: Option<&'a str>,
    pub visited: &'a [String],
    pub known_fuel: &'a BTreeMap<String, Vec<String>>,
    pub sensed_fuel: &'a BTreeMap<String, f64>,
    pub surveyed: &'a [String],
    pub gambles: bool,
    /// Links the voyage may use (the record's, as the crew knows them, and any given inline).
    pub links: &'a Links,
    /// The stack's engine designs (RK9), for ships with fitted engines.
    pub engines: &'a BTreeMap<String, sse_nav::power::EngineDef>,
}

/// The travel part a link carries in the record (`set_link`'s `nav`).
#[derive(Clone, PartialEq, Debug, Default, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct NavPart {
    #[serde(default)]
    a: EndPart,
    #[serde(default)]
    b: EndPart,
    #[serde(default)]
    rule: Option<sse_nav::ftl::FtlRule>,
    #[serde(default)]
    counted: BTreeMap<String, f64>,
}

#[derive(Clone, PartialEq, Debug, Default, serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct EndPart {
    #[serde(default)]
    place: Vec<sse_nav::ftl::Place>,
}

/// Check a link's travel part, in words when it is wrong.
pub(crate) fn nav_part(v: &serde_json::Value) -> Result<NavPart, String> {
    serde_json::from_value(v.clone())
        .map_err(|e| format!("nav: {{a: {{place}}, b: {{place}}, rule?, counted?}} ({e})"))
}

/// A stored link as the screens read it: the record's fields, `nav` as an object.
pub(crate) fn link_json(l: &sse_record::links::LinkRecord) -> serde_json::Value {
    let mut v = serde_json::to_value(l).expect("plain");
    if let Some(n) = &l.nav {
        v["nav"] = sse_core::json::value(n).unwrap_or(serde_json::Value::Null);
    }
    v
}

/// The links a voyage reads: the record's (already filtered to what the crew
/// knows), then any given inline as sse-nav `Link`s.
pub(crate) fn links_for(
    records: &[sse_record::links::LinkRecord],
    inline: &[serde_json::Value],
    only: bool,
) -> Result<Links, Response> {
    let mut links = vec![];
    for l in records {
        let part = match &l.nav {
            Some(n) => sse_core::json::value(n)
                .ok()
                .and_then(|v| nav_part(&v).ok())
                .unwrap_or_default(),
            None => NavPart::default(),
        };
        links.push(Link {
            id: l.id.clone(),
            name: l.name.clone(),
            kind: l.kind.clone(),
            a: LinkEnd {
                at: l.a.to_string(),
                place: part.a.place,
            },
            b: LinkEnd {
                at: l.b.to_string(),
                place: part.b.place,
            },
            one_way: l.one_way,
            rule: part.rule,
            counted: part.counted,
        });
    }
    for v in inline {
        links.push(serde_json::from_value(v.clone()).map_err(|e| bad(format!("links: {e}")))?);
    }
    Ok(Links { links, only })
}

pub(crate) fn minimise(m: Option<&str>) -> Result<Minimise, Response> {
    Ok(match m.unwrap_or("home_time") {
        "home_time" => Minimise::HomeTime,
        "ship_time" => Minimise::ShipTime,
        "fuel" => Minimise::Fuel,
        "legs" => Minimise::Legs,
        other => {
            return Err(bad(format!(
                "minimise is home_time, ship_time, fuel or legs, not {other}"
            )))
        }
    })
}

/// Cells searched at most (each 10 pc, tens of systems).
const MAX_CELLS: usize = 125;

fn bad(e: impl std::fmt::Display) -> Response {
    err("bad_request", e.to_string())
}

/// The cell a star system address was drawn in (`.../cell:x_y_z/sys:...`).
fn cell_of(address: &str) -> Option<[i64; 3]> {
    let (head, _) = address.rsplit_once("/sys:")?;
    let (_, key) = head.rsplit_once("/cell:")?;
    let n: Vec<i64> = key.split('_').filter_map(|x| x.parse().ok()).collect();
    (n.len() == 3).then(|| [n[0], n[1], n[2]])
}

/// A short name for a drawn system: its slot and cell ("k3 in 988.0.0").
fn short(address: &str) -> String {
    match (address.rsplit_once("/sys:"), cell_of(address)) {
        (Some((_, sys)), Some(c)) => {
            let slot = sys.rsplit_once('k').map(|x| x.1).unwrap_or(sys);
            format!("k{slot} in {}.{}.{}", c[0], c[1], c[2])
        }
        _ => address.to_string(),
    }
}

/// A ship's faster-than-light drive as the voyage screens show it.
fn drive_words(d: &sse_nav::ftl::Drive) -> serde_json::Value {
    use sse_nav::ftl::{Duration, Measure, Place};
    let tank = format!(
        "{}, {} t of {} in a {} t tank",
        d.words(),
        d.fuel(),
        d.own.fuel,
        d.own.tank_t
    );
    let time = match &d.rule.duration {
        Duration::Fixed { days, .. } => format!(", {days} days a jump"),
        Duration::Instant => ", no time at all".into(),
        _ => String::new(),
    };
    let from = d
        .rule
        .start
        .iter()
        .find_map(|p| match p {
            Place::ClearOf {
                multiple,
                of: Measure::Diameter,
                ..
            } => Some(format!(", from {multiple} star diameters out")),
            Place::NearStar { radii } => Some(format!(", from within {radii} star radii")),
            _ => None,
        })
        .unwrap_or_default();
    serde_json::json!({
        "means": if d.rule.has_speed() { "ftl" } else { "jump" },
        "words": format!("{tank}{time}{from}"),
        "rule": if d.own.about.is_empty() { &d.rule.name } else { &d.own.about },
        "fictional": d.rule.fictional,
    })
}

pub(crate) fn plan_voyage(
    st: &Stars,
    t_myr: f64,
    pins: &[sse_cosmos::stars::StarSystem],
    stands: &[crate::sightings::Stand],
    a: Ask,
) -> Result<serde_json::Value, Response> {
    let s = sse_nav::settings();
    let ship = crate::nav::ship(&s, a.ship)?;
    // RK9: fitted engines set the drive. Between the stars no world's
    // starlight is read, so sunlight power counts as none (cautious).
    let t_s = t_myr * 1.0e6 * sse_core::sheet::YR_JULIAN;
    let (ship, power) = crate::nav::powered(ship, a.engines, &[], t_s);
    // The ship's own faster-than-light drive, under the rules this universe has.
    let (drive, inert) = match sse_nav::ftl::rules().drive(&ship) {
        Ok(d) => (d, None),
        Err(why) => (None, Some(why)),
    };
    let minimise = minimise(a.minimise)?;
    // A system of the campaign's own answers to its address and to its
    // slot's star, and is where it stands now, which need not be the cell
    // its star was drawn in.
    let stand = |a: &str| {
        stands
            .iter()
            .find(|s| s.system == a || s.star.as_deref() == Some(a))
    };
    let own = |a: &str| stand(a).map_or(a.to_string(), |s| s.system.clone());
    let cell_of = |a: &str| match stand(a) {
        Some(s) => Some(s.cell),
        None => cell_of(a),
    };
    let from = own(a.from);
    let to = a.to.map(own);
    let mut links = a.links.clone();
    for l in &mut links.links {
        l.a.at = own(&l.a.at);
        l.b.at = own(&l.b.at);
    }
    let c0 = cell_of(a.from).ok_or_else(|| bad(format!("{}: not a star system", a.from)))?;
    let c0 = a.drift.map_or(c0, |d| d.1);
    let c1 = match a.to {
        Some(t) => cell_of(t).ok_or_else(|| bad(format!("{t}: not a star system")))?,
        None => c0,
    };
    let lo = [0, 1, 2].map(|i| c0[i].min(c1[i]) - 1);
    let hi = [0, 1, 2].map(|i| c0[i].max(c1[i]) + 1);
    // A link's far end may lie outside the box, and so may home once a ship is some way from it: their cells are
    // drawn too.
    let far: Vec<[i64; 3]> = links
        .links
        .iter()
        .flat_map(|l| [cell_of(&l.a.at), cell_of(&l.b.at)])
        .chain(a.home.map(cell_of))
        .flatten()
        .filter(|c| (0..3).any(|i| c[i] < lo[i] || c[i] > hi[i]))
        .collect();
    let count: i64 = (0..3).map(|i| hi[i] - lo[i] + 1).product();
    if count as usize > MAX_CELLS {
        return Err(err(
            "voyage_too_far",
            format!(
                "the voyage spans {count} star cells, more than the {MAX_CELLS} one plan searches; plan it in parts"
            ),
        ));
    }
    let frame = st.frame_of(t_myr);
    // Positions at the asked time. Frames are 0.1 Myr (Y1), so a system
    // stays within one cell of the cell that drew it, and the box of cells
    // one wider than the voyage on every side holds every true neighbour.
    let mut systems: Vec<VoyageSystem> = vec![];
    let mut box_cells = vec![];
    for x in lo[0]..=hi[0] {
        for y in lo[1]..=hi[1] {
            for z in lo[2]..=hi[2] {
                box_cells.push([x, y, z]);
            }
        }
    }
    for c in far {
        if !box_cells.contains(&c) && box_cells.len() < MAX_CELLS * 2 {
            box_cells.push(c);
        }
    }
    let drawn = st.cells(&box_cells, frame, pins).map_err(bad)?;
    for sys in drawn.into_iter().flatten() {
        let id = sys.address.to_string();
        let at = st.at(&sys, t_myr);
        let (odds, from) = match a.sensed_fuel.get(&id) {
            Some(&o) => (o.clamp(0.0, 1.0), "the ship's sensors"),
            None => (
                s.voyage.giant_prior.odds(sys.mass_msun, sys.feh),
                "its star's mass and metallicity",
            ),
        };
        systems.push(VoyageSystem {
            fuel_odds: Some(odds),
            odds_from: from.to_string(),
            name: short(&id),
            fuel: a.known_fuel.get(&id).cloned().unwrap_or_default(),
            sources: None,
            surveyed: a.surveyed.contains(&id) || a.known_fuel.contains_key(&id),
            xyz_pc: at.xyz_pc,
            star: (at.state.luminosity_lsun > 0.0 && at.state.teff_k > 0.0).then(|| {
                let t = sse_core::sheet::T_SUN / at.state.teff_k;
                sse_nav::voyage::StarWell {
                    mass_msun: at.state.mass_msun,
                    // R = √L (T☉/T)², Stefan-Boltzmann.
                    radius_rsun: sse_core::math::sqrt(at.state.luminosity_lsun) * t * t,
                    luminosity_lsun: at.state.luminosity_lsun,
                }
            }),
            id,
        });
    }
    // The campaign's own systems among them, each once: its slot's star is
    // it, and one with no slot (the Solar System) is one more.
    for s in stands {
        if !box_cells.contains(&s.cell) {
            continue;
        }
        let i = match systems.iter().position(|x| Some(&x.id) == s.star.as_ref()) {
            Some(i) => i,
            None => {
                systems.push(VoyageSystem {
                    id: String::new(),
                    name: String::new(),
                    xyz_pc: s.xyz_pc,
                    fuel: vec![],
                    sources: None,
                    surveyed: false,
                    fuel_odds: None,
                    odds_from: String::new(),
                    star: None,
                });
                systems.len() - 1
            }
        };
        let x = &mut systems[i];
        x.id = s.system.clone();
        x.xyz_pc = s.xyz_pc;
        if let Some(n) = &s.name {
            x.name = n.clone();
        } else if x.name.is_empty() {
            x.name = s.system.clone();
        }
        x.star = s.well.or(x.star);
        if let Some(f) = a.known_fuel.get(&s.system) {
            x.fuel = f.clone();
            x.surveyed = true;
        }
        x.surveyed |= a.surveyed.contains(&s.system);
        if let Some(&o) = a.sensed_fuel.get(&s.system) {
            x.fuel_odds = Some(o.clamp(0.0, 1.0));
            x.odds_from = "the ship's sensors".into();
        }
    }
    let find = |id: &str| systems.iter().position(|s| s.id == id);
    let home = match a.home {
        Some(h) => find(&own(h))
            .map(|i| systems[i].xyz_pc)
            .ok_or_else(|| bad(format!("{h}: home is not in the cells searched")))?,
        None => match (a.drift, find(&from)) {
            (Some((d, _)), _) => d.at_pc,
            (None, Some(i)) => systems[i].xyz_pc,
            (None, None) => {
                return Err(err(
                    "unknown_system",
                    format!("{}: no such system in its cell now", a.from),
                ))
            }
        },
    };
    let goal = match to {
        Some(t) => Goal::To(t),
        None => Goal::NearestUnvisited {
            visited: a.visited.to_vec(),
            home,
        },
    };
    let o = Options {
        minimise,
        gambles: a.gambles,
        settings: s.voyage.clone(),
    };
    let result = match a.drift {
        Some((d, _)) => {
            voyage::plan_from_drift(&ship, drive.as_ref(), &systems, d, &goal, &o, &links)
        }
        None => voyage::plan_with_links(&ship, drive.as_ref(), &systems, &from, &goal, &o, &links),
    };
    let means = |ship: &sse_nav::Ship| {
        let mut m: Vec<serde_json::Value> = vec![];
        if let Some(j) = &drive {
            m.push(drive_words(j));
        }
        if let Some(why) = &inert {
            m.push(serde_json::json!({ "means": "ftl", "words": why, "inert": true, "fictional": true }));
        }
        if ship.sustained {
            m.push(serde_json::json!({
                "means": "flight",
                "words": format!("{} g sustained, exhaust {} km/s, {} t of {}", ship.accel_g.min(ship.g_limit), ship.exhaust_km_s, ship.propellant(),
                    if ship.fuels.is_empty() { "propellant".to_string() } else { ship.fuels.join(" and ") }),
                "fictional": false,
            }));
        }
        m
    };
    // The systems near the route, for the console's small map.
    let near: Vec<serde_json::Value> = {
        let pts: Vec<[f64; 3]> = match &result {
            Ok(v) => std::iter::once(v.from.as_str())
                .chain(v.legs.iter().map(|l| l.to.as_str()))
                .filter_map(find)
                .map(|i| systems[i].xyz_pc)
                .chain(a.drift.map(|d| d.0.at_pc))
                .collect(),
            Err(_) => vec![home],
        };
        let r = 3.0;
        let mut rows: Vec<(f64, usize)> = systems
            .iter()
            .enumerate()
            .filter_map(|(i, s)| {
                let d = pts
                    .iter()
                    .map(|p| {
                        let (x, y, z) =
                            (s.xyz_pc[0] - p[0], s.xyz_pc[1] - p[1], s.xyz_pc[2] - p[2]);
                        sse_core::math::sqrt(x * x + y * y + z * z)
                    })
                    .fold(f64::INFINITY, f64::min);
                (d <= r).then_some((d, i))
            })
            .collect();
        rows.order_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
        rows.truncate(400);
        rows.order_by_key(|r| r.1);
        rows.iter()
            .map(|&(_, i)| {
                let s = &systems[i];
                serde_json::json!({
                    "address": s.id, "name": s.name, "xyz_pc": s.xyz_pc,
                    "fuel": s.fuel, "surveyed": s.surveyed,
                    "fuel_odds": s.fuel_odds, "odds_from": s.odds_from,
                    "visited": a.visited.contains(&s.id),
                })
            })
            .collect()
    };
    let base = serde_json::json!({
        "ship": ship.name,
        "means": means(&ship),
        "searched": systems.len(),
        "cells": count,
        "t_myr": t_myr,
        "systems": near,
        "fuels": sse_nav::refuel::needs(&ship),
        "refuel": ship.refuel,
        "model": [
            "systems: the campaign's star cells around the start and the destination at the campaign's now (Y7a)",
            "jump: the ship's jump drive, a pack rule (fictional): its rating, fuel per parsec and days per jump",
            "ftl: a drive with a speed, by the universe's rule (fictional): where it may start and end, its speed from the drive's rating, crew time as a share of home time",
            "flight: constant proper acceleration with turnover, special relativity and the relativistic rocket equation; a coast at the best speed the propellant allows (Baez, The Relativistic Rocket)",
            "fuel: carried leg to leg; a stop refuels only where the crew knows of a source the ship can use (a scoop for a giant, an ice processor for ice, docking for a port) that gives every fuel it burns; exotic fuels only at ports that stock them; unsurveyed systems are dry unless gambles are allowed, the ship can skim, and the odds clear the pack's floor",
            "odds: the ship's sensors where it has sensed a system, else giant-planet odds from the star's mass and metallicity (Johnson et al. 2010, PASP 122, 905; doi:10.1086/655775)",
            "positions: the systems at the asked time; frames are 0.1 Myr, so each stays within one cell of the cell that drew it",
            "wells: a flight pays the Δv to climb out of the start star's well from its temperate orbit (√L au) and to settle into the destination's, (√2 − 1)√(GM/r) each, by the rocket equation; a jump limit (a pack rule) adds the flight out to it and in from it",
            "left out: the stars' own motion",
        ],
    });
    let mut out = base;
    match result {
        Ok(v) => {
            out["voyage"] = serde_json::to_value(v).expect("plain data");
            out["refusals"] = serde_json::json!([]);
        }
        Err(r) => {
            out["voyage"] = serde_json::Value::Null;
            out["refusals"] = serde_json::to_value(r).expect("plain data");
            if let (Some(why), Some(list)) = (&inert, out["refusals"].as_array_mut()) {
                list.push(why.clone().into());
            }
        }
    }
    if let Some(p) = power {
        out["power"] = p;
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use crate::Kernel;

    fn ask(k: &mut Kernel, req: &str) -> serde_json::Value {
        serde_json::from_str(&k.handle_json(req)).unwrap()
    }

    /// A universe whose home cell's first star has another within 2 pc, and
    /// that star's address. Searched, not pinned: where the stars fall is
    /// drawn, and a pinned universe ("v8", then "v9") lost its neighbour at
    /// each draw change.
    fn home_with_a_neighbour() -> (Kernel, String) {
        (9..60)
            .find_map(|i| {
                let mut k = Kernel::new();
                let id = format!("v{i}");
                let r = k.handle_json(&format!(
                    r#"{{"op":"open_universe","id":"{id}","seed":"{id}"}}"#
                ));
                assert!(r.contains("universe_opened"), "{r}");
                let cell = ask(&mut k, r#"{"op":"star_cell"}"#);
                let systems = cell["cell"]["systems"].as_array()?;
                if systems.len() <= 5 {
                    return None;
                }
                let from = systems[0]["address"].as_str()?.to_string();
                let req = serde_json::json!({
                    "op": "plan_voyage", "from": from, "ship": "jump-courier",
                    "visited": [from], "minimise": "legs"
                });
                let v = ask(&mut k, &req.to_string());
                v["voyage"]["voyage"].is_object().then_some((k, from))
            })
            .expect("a home star with a neighbour within 2 pc in v9..v59")
    }

    #[test]
    fn a_jump_courier_finds_the_nearest_unvisited_star_and_a_route_to_another() {
        let (mut k, from) = home_with_a_neighbour();
        let req = serde_json::json!({
            "op": "plan_voyage", "from": from, "ship": "jump-courier",
            "visited": [from], "minimise": "legs"
        });
        let v = ask(&mut k, &req.to_string());
        let p = &v["voyage"]["voyage"];
        assert_eq!(v["type"], "voyage_planned", "{v}");
        assert!(p.is_object(), "{v}");
        assert_eq!(p["legs"].as_array().unwrap().len(), 1, "{p}");
        assert!(p["legs"][0]["distance_pc"].as_f64().unwrap() <= 2.0);
        // Repeatable.
        assert_eq!(v, ask(&mut k, &req.to_string()));
        // The antimatter probe flies, slower than light, and ages less aboard.
        let to = p["to"].as_str().unwrap();
        let req = serde_json::json!({
            "op": "plan_voyage", "from": from, "to": to, "ship": "relativistic-probe"
        });
        let v = ask(&mut k, &req.to_string());
        let leg = &v["voyage"]["voyage"]["legs"][0];
        assert_eq!(leg["means"], "flight", "{v}");
        assert!(leg["ship_days"].as_f64() < leg["home_days"].as_f64());
        // It says where it starts and ends, as far apart as it is long.
        let end = |e: &str, i: usize| leg[e][i].as_f64().unwrap();
        let ends = ["from_pc", "to_pc"].map(|e| [0, 1, 2].map(|i| end(e, i)));
        let d = sse_nav::voyage::dist(&ends[0], &ends[1]);
        assert!(
            (d - leg["distance_pc"].as_f64().unwrap()).abs() < 1e-9,
            "{leg}"
        );
        // A chemical ship refuses, in words.
        let req = serde_json::json!({
            "op": "plan_voyage", "from": from, "to": to, "ship": "chemical-transfer"
        });
        let v = ask(&mut k, &req.to_string());
        assert!(v["voyage"]["voyage"].is_null());
        assert!(v["voyage"]["refusals"][0]
            .as_str()
            .unwrap()
            .contains("cannot cross between stars"));
    }

    #[test]
    fn a_gate_in_the_record_carries_a_ship_that_cannot_cross_and_a_secret_one_stays_secret() {
        let mut k = Kernel::new();
        let r = k.handle_json(r#"{"op":"open_universe","id":"hw","seed":"v8"}"#);
        assert!(r.contains("universe_opened"), "{r}");
        let cell = ask(&mut k, r#"{"op":"star_cell"}"#);
        let systems = cell["cell"]["systems"].as_array().unwrap();
        let from = systems[0]["address"].as_str().unwrap().to_string();
        let to = systems[3]["address"].as_str().unwrap().to_string();
        let rule = serde_json::json!({"id": "gate", "name": "gate transit", "family": "gate",
            "duration": {"form": "fixed", "days": 1.0}, "messages": {"by": "ships"}, "fictional": true});
        let set = |k: &mut Kernel, id: &str, audience: &str| {
            let req = serde_json::json!({"op": "set_link", "id": id, "a": from, "b": to, "name": "the Long Gate",
                "kind": "gate", "nav": {"rule": rule, "counted": {"setting.gates": 1.0}}, "audience": audience, "at_s": 0});
            ask(k, &req.to_string())
        };
        let r = set(&mut k, "long-gate", "gm");
        assert_eq!(r["type"], "link_set", "{r}");
        assert_eq!(r["link"], "u:hw/link:long-gate");
        assert_eq!(r["record"]["nav"]["rule"]["id"], "gate", "{r}");
        let voyage = |k: &mut Kernel, audience: &str| {
            let req = serde_json::json!({"op": "plan_voyage", "from": from, "to": to, "ship": "chemical-transfer", "audience": audience});
            ask(k, &req.to_string())
        };
        // The GM's plan goes through the gate; the crew does not know of it, so for them a chemical ship still cannot go.
        let gm = voyage(&mut k, "gm");
        let leg = &gm["voyage"]["voyage"]["legs"][0];
        assert_eq!(
            (leg["means"].as_str(), leg["link"].as_str()),
            (Some("link"), Some("long-gate")),
            "{gm}"
        );
        assert_eq!(leg["home_days"], 1.0);
        assert!(voyage(&mut k, "crew")["voyage"]["voyage"].is_null());
        // Told to the crew, it is theirs too, and links_in lists it for them.
        set(&mut k, "long-gate", "everyone");
        assert_eq!(
            voyage(&mut k, "crew")["voyage"]["voyage"]["legs"][0]["link"],
            "long-gate"
        );
        let l = ask(&mut k, r#"{"op":"links_in","audience":"crew"}"#);
        assert_eq!(l["links"].as_array().unwrap().len(), 1, "{l}");
        // A bad travel part is refused in words.
        let req = serde_json::json!({"op": "set_link", "id": "x", "a": from, "b": to, "nav": {"rules": 1}, "at_s": 0});
        let bad = ask(&mut k, &req.to_string());
        assert_eq!(bad["code"], "bad_link", "{bad}");
    }

    #[test]
    fn in_a_system_the_same_finder_plans_transfers_with_windows() {
        let mut k = Kernel::new();
        let v = ask(
            &mut k,
            r#"{"op":"plan_voyage","fixture":"sol","from":"Earth","to":"Mars","ship":"nuclear-thermal","minimise":"fuel"}"#,
        );
        assert_eq!(v["type"], "voyage_planned", "{v}");
        assert_eq!(v["voyage"]["scale"], "system");
        let leg = &v["voyage"]["voyage"]["legs"][0];
        assert_eq!(leg["means"], "course", "{v}");
        assert!(leg["wait_days"].as_f64().is_some());
        let places = v["voyage"]["places"].as_array().unwrap();
        assert!(places.iter().any(|p| p["address"] == "belt:Main Belt"));
        // Nearest unvisited from Earth, by a torch.
        let v = ask(
            &mut k,
            r#"{"op":"plan_voyage","fixture":"sol","from":"Earth","ship":"fusion-torch"}"#,
        );
        assert!(v["voyage"]["voyage"]["to"].is_string(), "{v}");
    }

    #[test]
    fn nav_reads_belts_from_the_field_model() {
        let mut k = Kernel::new();
        // The data sheet gives the electron's constants.
        let pack = include_str!("../../../packs/base-reference/pack.json");
        let r = k.handle_json(&format!(r#"{{"op":"load_stack","packs":[{pack}]}}"#));
        assert!(r.contains("stack_loaded"), "{}", &r[..r.len().min(300)]);
        let hz = |k: &mut Kernel, to: &str, ship: &str| {
            let v = ask(
                k,
                &format!(
                    r#"{{"op":"plan_route","fixture":"sol","from":"Earth","to":"{to}","ship":"{ship}"}}"#
                ),
            );
            assert_eq!(v["type"], "route_planned", "{v}");
            v["plan"]["candidates"][0]["hazards"]
                .as_array()
                .unwrap()
                .iter()
                .filter(|h| h["kind"] == "belts")
                .map(|h| h["text"].as_str().unwrap().to_string())
                .collect::<Vec<_>>()
        };
        let mars = hz(&mut k, "Mars", "chemical-transfer");
        assert!(
            mars.iter()
                .any(|t| t.contains("Earth") && t.contains("MF7")),
            "{mars:?}"
        );
        let jup = hz(&mut k, "Jupiter", "fusion-torch");
        // Jupiter's belts, fed by Io's plasma, far outweigh Earth's.
        let msv = |t: &str| -> f64 {
            t.split(" mSv")
                .next()
                .unwrap()
                .rsplit(' ')
                .next()
                .unwrap()
                .parse()
                .unwrap()
        };
        let j = jup
            .iter()
            .find(|t| t.contains("Jupiter's"))
            .expect("Jupiter's belts");
        let e = jup
            .iter()
            .find(|t| t.contains("Earth's"))
            .expect("Earth's belts");
        assert!(msv(j) > 10.0 * msv(e), "{jup:?}");
    }

    /// Example packs 4.1: the Traveller pack's standard ships fly as ship
    /// objects. Every starship plans a voyage between stars within its jump
    /// rating, and every craft plans a course in Sol.
    #[test]
    fn the_traveller_standard_ships_plan_voyages() {
        let pack: serde_json::Value =
            serde_json::from_str(include_str!("../../../packs/traveller/pack.json")).unwrap();
        let ships = pack["provides"]["other"]["nav_ships"]["ships"]
            .as_object()
            .unwrap();
        assert_eq!(ships.len(), 18);
        // The universe of the courier test above.
        let (mut k, from) = home_with_a_neighbour();
        // Without the pack its jump rule is not in force: a ship's drive does nothing, and the answer says why.
        let ask_for = |ship: &serde_json::Value| {
            serde_json::json!({
                "op": "plan_voyage", "from": from, "ship": ship,
                "visited": [from], "minimise": "legs"
            })
            .to_string()
        };
        let v = ask(&mut k, &ask_for(&ships["traveller.courier"]));
        assert_eq!(v["voyage"]["means"][0]["inert"], true, "{v}");
        let alone = serde_json::json!({
            "format": pack["format"], "id": pack["id"], "version": pack["version"], "kind": pack["kind"],
            "kernel_range": pack["kernel_range"], "licence": pack["licence"],
            "provides": { "other": { "ftl_rules": pack["provides"]["other"]["ftl_rules"] } }
        });
        let r = ask(
            &mut k,
            &serde_json::json!({ "op": "load_stack", "packs": [alone] }).to_string(),
        );
        assert_eq!(r["type"], "stack_loaded", "{r}");
        let mut jumped = 0;
        for (id, ship) in ships {
            if let Some(rating) = ship["ftl"]["rating"].as_f64() {
                let v = ask(&mut k, &ask_for(ship));
                assert_eq!(v["type"], "voyage_planned", "{id}: {v}");
                // Where no star is within a parsec, a jump-1 ship has nowhere to go, and says so.
                match v["voyage"]["voyage"]["legs"].as_array() {
                    None => assert!(rating < 2.0, "{id}: {v}"),
                    Some(legs) => {
                        assert!(!legs.is_empty(), "{id}: {v}");
                        jumped += 1;
                        for l in legs {
                            if let Some(d) = l["distance_pc"].as_f64() {
                                assert!(d <= rating, "{id}: a {d} pc leg on jump-{rating}");
                            }
                        }
                    }
                }
            }
            let req = serde_json::json!({
                "op": "plan_voyage", "fixture": "sol", "from": "Earth", "to": "Mars", "ship": ship
            });
            let v = ask(&mut k, &req.to_string());
            assert_eq!(v["type"], "voyage_planned", "{id}: {v}");
        }
        assert!(jumped >= 8, "{jumped} of 12 starships jumped");
    }
}
