//! The place picker's list (TV20, ship flight design section 8D): the places
//! of one world a ship might go to, each with its kind, its target, the aim
//! it is flown with by default, a few figures, and the verdict for this ship
//! from where it is, in words with the way out. The trip there is the flight
//! computer's recommended course (`computer::chart_aims`), so the place list
//! and the course list agree; `can_fly` prices it where the computer cannot
//! (a start that is not a body).
//!
//! Every kind is listed, reachable or not: a place out of reach says why (no
//! synchronous orbit because the world turns too slowly; no ground on a
//! giant), since "implausible is not a limit" and the GM may still send the
//! ship. Constructs and sites are the ones the asking seat knows of, handed in
//! by the screen from the record.

use crate::canfly::{best_landing, can_fly, reason, Aim, Stop, Verdict};
use crate::computer::{chart_aims, span_words, Dials, Offer};
use crate::courses::hohmann_dv;
use crate::entry::at_world;
use crate::kepler::norm;
use crate::{
    Endpoint, NavBody, NavSettings, NavSystem, Prefer, RoutePlan, RouteRequest, Ship, AU, G0,
    M_EARTH_KG, M_SUN_KG,
};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use std::collections::BTreeMap;

/// The picker's rules (`computer.places` in base-nav).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct PlaceSettings {
    /// A high orbit's radius as a share of the world's Hill radius (prograde orbits hold to about half).
    #[serde(default)]
    pub high_hill_share: f64,
    /// L4 and L5 hold where the larger mass is more than this many times the smaller (Routh).
    #[serde(default)]
    pub l45_mass_ratio: f64,
    /// How long the trip there may wait for its window, days (as the course list).
    #[serde(default = "places_window")]
    pub window_days: f64,
}

fn places_window() -> f64 {
    365.0
}

impl Default for PlaceSettings {
    fn default() -> Self {
        PlaceSettings {
            high_hill_share: 0.0,
            l45_mass_ratio: 0.0,
            window_days: places_window(),
        }
    }
}

/// A construct or a site the seat knows of at this world.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Known {
    /// construct or site.
    pub kind: String,
    pub id: String,
    pub name: String,
    /// A construct's orbit radius from the world's centre, m, where known.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub r_m: Option<f64>,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Target {
    pub body: String,
    /// Orbit radius from the world's centre, m.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub r_m: Option<f64>,
    /// L1 to L5.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub l_point: Option<String>,
    /// A construct's or site's id.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct PlaceVerdict {
    /// yes, cost, or no.
    pub can: String,
    pub words: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub way_out: Vec<String>,
    /// The crew's radiation dose on the way there, mSv, where the trip is flown.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dose_msv: Option<f64>,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Place {
    /// low_orbit, sync_orbit, high_orbit, l_point, construct, dock, site, ground, dive, point.
    pub kind: String,
    pub name: String,
    pub target: Target,
    pub default_aim: Aim,
    /// altitude_m, period_s, distance_m, and the like.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub figures: BTreeMap<String, f64>,
    pub verdict: PlaceVerdict,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub notes: Vec<String>,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Places {
    pub body: String,
    pub name: String,
    pub from: String,
    pub places: Vec<Place>,
}

/// One turn of a round orbit `r` out from a body of `mu` = GM, s.
fn period(mu: f64, r: f64) -> f64 {
    let g = sse_physics::constant_or_base("G").expect("sheet row G");
    let id = "sse.orbit.period";
    sse_physics::run(id, &[r, mu.max(1e-30) / g]).unwrap_or_else(|e| panic!("{id}: {e}"))[0]
}

/// The trip to the world for one aim: the verdict, and what is left after.
struct Trip {
    can: String,
    words: String,
    way_out: Vec<String>,
    /// Δv the ship still has on arrival, m/s.
    left_m_s: f64,
    dose_msv: Option<f64>,
}

impl Trip {
    fn from_verdict(v: &Verdict) -> Trip {
        Trip {
            can: v.can.clone(),
            words: v.words.clone(),
            way_out: v
                .fails
                .first()
                .map(|f| f.would_pass.clone())
                .unwrap_or_default(),
            left_m_s: v.stops.last().and_then(|s| s.dv_left_m_s).unwrap_or(0.0),
            dose_msv: v.stops.last().and_then(|s| s.dose_msv),
        }
    }

    /// The flight computer's recommended row, in the picker's words.
    fn from_offer(o: &Offer, plan: &RoutePlan, ship: &Ship, world: &str, t0: f64) -> Trip {
        let Some(r) = o.recommended.map(|i| &o.courses[i]) else {
            return Trip {
                can: "no".into(),
                words: format!("cannot reach {world}: {}", o.decided_by),
                way_out: o
                    .courses
                    .iter()
                    .filter_map(|r| r.needs.as_ref().map(|n| format!("{}: {n}", r.real_name)))
                    .collect(),
                left_m_s: 0.0,
                dose_msv: None,
            };
        };
        let tank = (ship.wet_t - ship.dry_t).max(0.0);
        let share = r.strip.fuel_left.last().map_or(0.0, |f| f[1]);
        let mut after = ship.clone();
        after.propellant_t = Some(share * tank);
        let dose_msv = r.candidate.map(|i| plan.candidates[i].dose_msv);
        let leaving = if r.leaves_s > t0 + sse_core::sheet::DAY {
            format!(", leaving in {}", span_words(r.leaves_s - t0))
        } else {
            String::new()
        };
        let mut words = format!(
            "reaches {world} in {} by {}{leaving}; {:.0}% of the tank",
            span_words(r.time_s),
            r.real_name,
            100.0 * r.fuel_share
        );
        let fatal = r
            .breaks
            .iter()
            .find(|b| b.starts_with("cannot land") || b.contains("frame"));
        let can = if let Some(b) = fatal {
            words = b.clone();
            "no"
        } else if !r.breaks.is_empty() {
            words = format!("{words}, but it {}", r.breaks.join("; "));
            "cost"
        } else if r.risk.level != "safe" {
            words = format!("{words}, at {} risk: {}", r.risk.level, r.risk.worst);
            "cost"
        } else {
            "yes"
        };
        Trip {
            can: can.into(),
            words,
            way_out: vec![],
            left_m_s: after.dv_m_s(),
            dose_msv,
        }
    }
}

/// The verdict for a place reached by `v` (the trip there), and then a
/// change of orbit from the parking orbit costing `extra_dv` m/s.
fn from_trip(v: &Trip, extra_dv: f64, what: &str) -> PlaceVerdict {
    let way_out = v.way_out.clone();
    let dose_msv = v.dose_msv;
    if v.can == "no" {
        return PlaceVerdict {
            can: "no".into(),
            words: v.words.clone(),
            way_out,
            dose_msv,
        };
    }
    let left = v.left_m_s;
    if extra_dv > 0.0 && left < extra_dv {
        return PlaceVerdict {
            can: "no".into(),
            words: format!(
                "reaches the world but not {what}: the climb takes {:.2} km/s and {:.2} km/s is left",
                extra_dv / 1000.0,
                left / 1000.0
            ),
            way_out: vec!["more fuel, or a stop to refuel on the way".into()],
            dose_msv,
        };
    }
    let words = if extra_dv > 0.0 {
        format!("{}; then {:.2} km/s to {what}", v.words, extra_dv / 1000.0)
    } else {
        v.words.clone()
    };
    PlaceVerdict {
        can: v.can.clone(),
        words,
        way_out,
        dose_msv,
    }
}

fn no(words: String) -> PlaceVerdict {
    PlaceVerdict {
        can: "no".into(),
        words,
        way_out: vec![],
        dose_msv: None,
    }
}

/// What the picker is asked beside the ship and the world: the constructs
/// and sites the seat knows of, the moment, and the course list's own dials
/// and window, so each place is worded from the course the list recommends.
#[derive(Clone, Debug, Default)]
pub struct PlaceAsk<'a> {
    pub known: &'a [Known],
    pub t0_s: f64,
    pub dials: Dials,
    /// Days the trip may wait for its window (default `computer.places.window_days`).
    pub window_days: Option<f64>,
}

/// The places of `body` for `ship` from `from`.
pub fn places_for(
    s: &NavSettings,
    sys: &NavSystem,
    ship: &Ship,
    from: &str,
    body: &str,
    ask: &PlaceAsk,
) -> Result<Places, String> {
    let (known, t0_s) = (ask.known, ask.t0_s);
    let b: &NavBody = sys
        .body(body)
        .ok_or_else(|| format!("{body} is not a body NAV knows in {}", sys.name))?;
    let here = sys.body(from).is_some_and(|f| f.address == b.address);
    let ps = &s.computer.places;
    let mu = b.mu();
    let r_body = b.radius_m.max(1.0);
    let r_park = s.parking_radii.max(1.0) * r_body;
    // What it goes round: the star, or a moon's planet.
    let moon = sys.as_moon(b);
    let (host, host_kg, a) = match moon {
        Some(x) => {
            let p = sys.planet_of(b);
            (p.name.clone(), p.mass_earth * M_EARTH_KG, x.a_m)
        }
        None => (
            "the star".to_string(),
            sys.star_mass_msun * M_SUN_KG,
            b.a_au * AU,
        ),
    };
    let hill = match moon {
        Some(_) => {
            let [h] = crate::sums::run(
                "sse.orbit.hill_radius",
                &[a, 0.0, b.mass_earth * M_EARTH_KG, host_kg],
            );
            h
        }
        None => b.hill_m(sys.star_mass_msun),
    };
    let r_high = (ps.high_hill_share * hill).max(r_park);
    // The trip there for each aim, priced once on one chart (or, already
    // here, the ship as it is).
    let aims = [Aim::Hold, Aim::Dock, Aim::Land, Aim::FlyPast];
    let charted = (!here)
        .then(|| {
            let req = RouteRequest {
                ship: ship.clone(),
                from: Endpoint::Body(from.into()),
                to: Some(Endpoint::Body(b.address.clone())),
                depart_s: Some(t0_s),
                window_days: ask.window_days.unwrap_or(s.computer.places.window_days),
                prefer: Prefer::default(),
                rescue: None,
                flybys: false,
            };
            chart_aims(s, sys, &req, &aims, &ask.dials).ok()
        })
        .flatten();
    let trip = |aim: Aim| -> Option<Trip> {
        if here {
            return None;
        }
        if let Some((plan, offers)) = &charted {
            let k = aims
                .iter()
                .position(|&a| a == aim)
                .expect("every aim is charted");
            return Some(Trip::from_offer(&offers[k], plan, ship, &b.name, t0_s));
        }
        Some(Trip::from_verdict(&can_fly(
            s,
            sys,
            ship,
            from,
            &[Stop {
                refuel: false,
                if_can: false,
                aboard_t: None,
                stores: Default::default(),
                to: b.address.clone(),
                aim,
            }],
            t0_s,
        )))
    };
    let hold = trip(Aim::Hold);
    let left_here = ship.dv_m_s();
    // A change of orbit about the world from the parking orbit.
    let climb = |r: f64| -> f64 {
        let (a, c) = hohmann_dv(mu, r_park, r);
        a + c
    };
    let from_here = |extra: f64, what: &str| -> PlaceVerdict {
        if left_here >= extra {
            PlaceVerdict {
                can: "yes".into(),
                words: if extra > 0.0 {
                    format!("already here: {:.2} km/s to {what}", extra / 1000.0)
                } else {
                    "already here".into()
                },
                way_out: vec![],
                dose_msv: None,
            }
        } else {
            PlaceVerdict {
                can: "no".into(),
                words: format!(
                    "{what} takes {:.2} km/s and the ship has {:.2} km/s",
                    extra / 1000.0,
                    left_here / 1000.0
                ),
                way_out: vec!["more fuel".into()],
                dose_msv: None,
            }
        }
    };
    let orbit_verdict = |r: f64, what: &str| -> PlaceVerdict {
        let extra = if (r - r_park).abs() < 1.0 {
            0.0
        } else {
            climb(r)
        };
        match &hold {
            Some(v) => from_trip(v, extra, what),
            None => from_here(extra, what),
        }
    };
    let figs = |r: f64| -> BTreeMap<String, f64> {
        BTreeMap::from([
            ("altitude_m".to_string(), r - r_body),
            ("radius_m".to_string(), r),
            ("period_s".to_string(), period(mu, r)),
        ])
    };
    let orbit = |kind: &str, name: String, r: f64, v: PlaceVerdict| Place {
        kind: kind.into(),
        name,
        target: Target {
            body: b.address.clone(),
            r_m: Some(r),
            l_point: None,
            id: None,
        },
        default_aim: Aim::Hold,
        figures: figs(r),
        verdict: v,
        notes: vec![],
    };
    let mut out = vec![];
    out.push(orbit(
        "low_orbit",
        format!("Low orbit, {:.0} km up", (r_park - r_body) / 1000.0),
        r_park,
        orbit_verdict(r_park, "low orbit"),
    ));
    // The synchronous orbit, where one exists.
    match b.day_s {
        Some(d) => {
            let t = d.abs();
            let r_sync = m::cbrt(mu * t * t / (4.0 * m::PI * m::PI));
            let backwards = if d < 0.0 { " (it turns backwards)" } else { "" };
            if r_sync > r_high {
                let mut p = orbit(
                    "sync_orbit",
                    "Synchronous orbit".into(),
                    r_sync,
                    no(format!(
                        "no synchronous orbit: {} turns too slowly{backwards}, so an orbit that keeps pace would lie {:.0} km out, beyond the {:.0} km {} holds an orbit",
                        b.name,
                        r_sync / 1000.0,
                        r_high / 1000.0,
                        b.name
                    )),
                );
                p.target.r_m = None;
                p.figures.clear();
                out.push(p);
            } else if r_sync < r_park {
                let mut p = orbit(
                    "sync_orbit",
                    "Synchronous orbit".into(),
                    r_sync,
                    no(format!(
                        "no synchronous orbit: {} turns so fast an orbit that keeps pace would lie inside its air or below its lowest safe orbit",
                        b.name
                    )),
                );
                p.target.r_m = None;
                p.figures.clear();
                out.push(p);
            } else {
                out.push(orbit(
                    "sync_orbit",
                    format!("Synchronous orbit, {:.0} km up", (r_sync - r_body) / 1000.0),
                    r_sync,
                    orbit_verdict(r_sync, "the synchronous orbit"),
                ));
            }
        }
        None => {
            let mut p = orbit(
                "sync_orbit",
                "Synchronous orbit".into(),
                r_park,
                no(format!(
                    "not known: the chart gives no length of day for {}",
                    b.name
                )),
            );
            p.target.r_m = None;
            p.figures.clear();
            out.push(p);
        }
    }
    out.push(orbit(
        "high_orbit",
        format!("High orbit, {:.0} km out", (r_high - r_body) / 1000.0),
        r_high,
        orbit_verdict(r_high, "high orbit"),
    ));
    // Lagrange points of the world and what it goes round.
    let ratio = host_kg / (b.mass_earth * M_EARTH_KG).max(1.0);
    let q = m::cbrt(b.mass_earth * M_EARTH_KG / (3.0 * host_kg));
    for (lp, dist, words) in [
        ("L1", a * q, format!("toward {host}")),
        ("L2", a * q, format!("away from {host}")),
        ("L3", 2.0 * a, format!("on the far side of {host}")),
        ("L4", a, "60° ahead on the orbit".to_string()),
        ("L5", a, "60° behind on the orbit".to_string()),
    ] {
        let wide = lp == "L4" || lp == "L5";
        let mut notes = vec![];
        let verdict = if wide && ratio <= ps.l45_mass_ratio {
            no(format!(
                "{lp} does not hold: {host} is only {ratio:.0} times {}'s mass (more than {:.0} is needed)",
                b.name, ps.l45_mass_ratio
            ))
        } else {
            match lp {
                "L1" | "L2" => {
                    notes.push(format!(
                        "priced as the climb to the edge of {}'s hold; holding there takes small burns, not priced yet",
                        b.name
                    ));
                    orbit_verdict(r_high, lp)
                }
                _ => {
                    notes.push(format!(
                        "priced as the trip to {}'s orbit; the step along the orbit to {lp}{} is not priced yet",
                        b.name,
                        if lp == "L3" { " and holding it" } else { "" }
                    ));
                    orbit_verdict(r_park, lp)
                }
            }
        };
        out.push(Place {
            kind: "l_point".into(),
            name: format!("{lp}, {words}"),
            target: Target {
                body: b.address.clone(),
                r_m: None,
                l_point: Some(lp.into()),
                id: None,
            },
            default_aim: Aim::Hold,
            figures: BTreeMap::from([("distance_m".to_string(), dist)]),
            verdict,
            notes,
        });
    }
    // Constructs and sites the seat knows of.
    let dock = known
        .iter()
        .any(|k| k.kind == "construct")
        .then(|| trip(Aim::Dock));
    let land = trip(Aim::Land);
    let land_here = || -> PlaceVerdict {
        let w = at_world(
            &s.entry,
            &s.descent,
            ship,
            b,
            b.air.as_ref(),
            0.0,
            "from orbit here".into(),
        );
        match best_landing(&w.checks) {
            Some(k) if k.verdict == "safe" => PlaceVerdict {
                can: "yes".into(),
                words: format!("lands on {}", b.name),
                way_out: vec![],
                dose_msv: None,
            },
            Some(k) if k.verdict == "risky" => PlaceVerdict {
                can: "cost".into(),
                words: format!("lands on {} at a risk: {}", b.name, reason(k)),
                way_out: k.would_pass.clone(),
                dose_msv: None,
            },
            Some(k) => PlaceVerdict {
                can: "no".into(),
                words: format!("cannot land on {}: {}", b.name, reason(k)),
                way_out: k.would_pass.clone(),
                dose_msv: None,
            },
            None => no(format!("cannot land on {}: no way down", b.name)),
        }
    };
    let land_v = || match &land {
        Some(v) => from_trip(v, 0.0, ""),
        None => land_here(),
    };
    for k in known {
        // A structure with docks is listed by its docks, below.
        let mut whole = sys.structures.iter().filter(|x| !x.docks.is_empty());
        if whole.any(|x| x.address == k.id) {
            continue;
        }
        let (kind, aim, verdict) = match k.kind.as_str() {
            "construct" => {
                let r = k.r_m.unwrap_or(r_park);
                let v = match dock.as_ref().and_then(|d| d.as_ref()) {
                    Some(v) => from_trip(
                        v,
                        if (r - r_park).abs() < 1.0 {
                            0.0
                        } else {
                            climb(r)
                        },
                        &k.name,
                    ),
                    None => orbit_verdict(r, &k.name),
                };
                ("construct", Aim::Dock, v)
            }
            _ => ("site", Aim::Land, land_v()),
        };
        out.push(Place {
            kind: kind.into(),
            name: k.name.clone(),
            target: Target {
                body: b.address.clone(),
                r_m: k.r_m,
                l_point: None,
                id: Some(k.id.clone()),
            },
            default_aim: aim,
            figures: BTreeMap::new(),
            verdict,
            notes: vec![],
        });
    }
    // The docks of structures here (MG1): the climb to one, and the change
    // of speed from an orbit at its height to the dock's own.
    for x in &sys.structures {
        if sys.body(&x.around).is_none_or(|w| w.address != b.address) {
            continue;
        }
        for d in x.docks.iter().filter(|d| d.then != "ground") {
            let (at, v) = d.at(t0_s as i64);
            let (r, along) = (norm(at), norm(v));
            let meets = (m::TAU * r / period(mu, r) - along).abs();
            let extra = climb(r) + meets;
            let name = format!("{}, {}", x.name, d.name.to_lowercase());
            let verdict = match trip(Aim::Dock) {
                Some(v) => from_trip(&v, extra, &name),
                None => from_here(extra, &name),
            };
            let mut figures = figs(r);
            figures.remove("period_s");
            figures.insert("dock_speed_m_s".into(), along);
            figures.insert("match_m_s".into(), meets);
            let mut p = orbit("dock", name, r, verdict);
            p.target.id = Some(format!("{}#{}", x.address, d.id));
            p.default_aim = Aim::Dock;
            p.figures = figures;
            if d.then == "falls" {
                p.notes.push(
                    "it goes slower than an orbit at that height: the ship is held up until it has hold".into(),
                );
            }
            out.push(p);
        }
    }
    // The ground, or a dive into deep air.
    let ground = b.air.as_ref().is_none_or(|a| a.ground);
    let g_surface = mu / (r_body * r_body) / G0;
    out.push(Place {
        kind: "ground".into(),
        name: format!("Any point on {}'s ground", b.name),
        target: Target {
            body: b.address.clone(),
            r_m: Some(r_body),
            l_point: None,
            id: None,
        },
        default_aim: Aim::Land,
        figures: BTreeMap::from([("gravity_g".to_string(), g_surface)]),
        verdict: if ground {
            land_v()
        } else {
            no(format!(
                "no ground: {} is air all the way down; dive into it instead",
                b.name
            ))
        },
        notes: vec![],
    });
    if !ground {
        let past = trip(Aim::FlyPast);
        out.push(Place {
            kind: "dive".into(),
            name: format!("Into {}'s air", b.name),
            target: Target {
                body: b.address.clone(),
                r_m: Some(r_body),
                l_point: None,
                id: None,
            },
            default_aim: Aim::FlyPast,
            figures: BTreeMap::new(),
            verdict: match &past {
                Some(v) => from_trip(v, 0.0, ""),
                None => PlaceVerdict {
                    can: "yes".into(),
                    words: "already here".into(),
                    way_out: vec![],
dose_msv: None,
                },
            },
            notes: vec![
                "priced as a pass; the deepest the hull stands, the stay and the climb out come with the dive's own course".into(),
            ],
        });
    }
    out.push(Place {
        kind: "point".into(),
        name: format!("A point in space beside {}", b.name),
        target: Target {
            body: b.address.clone(),
            r_m: None,
            l_point: None,
            id: None,
        },
        default_aim: Aim::Hold,
        figures: BTreeMap::new(),
        verdict: orbit_verdict(r_park, "the point"),
        notes: vec![
            "priced as reaching low orbit; holding a point that is not an orbit costs fuel all the time, not priced yet".into(),
        ],
    });
    Ok(Places {
        body: b.address.clone(),
        name: b.name.clone(),
        from: from.into(),
        places: out,
    })
}

#[cfg(test)]
#[path = "places_tests.rs"]
mod places_tests;
