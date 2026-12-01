//! The place picker's list (TV20, ship flight design section 8D): the places
//! of one world a ship might go to, each with its kind, its target, the aim
//! it is flown with by default, a few figures, and the verdict of `can_fly`
//! for this ship from where it is, in words with the way out.
//!
//! Every kind is listed, reachable or not: a place out of reach says why (no
//! synchronous orbit because the world turns too slowly; no ground on a
//! giant), since "implausible is not a limit" and the GM may still send the
//! ship. Constructs and sites are the ones the asking seat knows of, handed in
//! by the screen from the record.

use crate::canfly::{best_landing, can_fly, reason, Aim, Stop, Verdict};
use crate::courses::hohmann_dv;
use crate::entry::at_world;
use crate::{NavBody, NavSettings, NavSystem, Ship, AU, G0, M_EARTH_KG, M_SUN_KG};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use std::collections::BTreeMap;

/// The picker's rules (`computer.places` in base-nav).
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
pub struct PlaceSettings {
    /// A high orbit's radius as a share of the world's Hill radius (prograde orbits hold to about half).
    #[serde(default)]
    pub high_hill_share: f64,
    /// L4 and L5 hold where the larger mass is more than this many times the smaller (Routh).
    #[serde(default)]
    pub l45_mass_ratio: f64,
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
    /// low_orbit, sync_orbit, high_orbit, l_point, construct, site, ground, dive, point.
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

fn period(mu: f64, r: f64) -> f64 {
    2.0 * m::PI * m::sqrt(r * r * r / mu.max(1e-30))
}

/// The verdict for a place reached by `v` (the trip there), and then a
/// change of orbit from the parking orbit costing `extra_dv` m/s.
fn from_trip(v: &Verdict, extra_dv: f64, what: &str) -> PlaceVerdict {
    let way_out = v
        .fails
        .first()
        .map(|f| f.would_pass.clone())
        .unwrap_or_default();
    let dose_msv = v.stops.last().and_then(|s| s.dose_msv);
    if v.can == "no" {
        return PlaceVerdict {
            can: "no".into(),
            words: v.words.clone(),
            way_out,
            dose_msv,
        };
    }
    let left = v.stops.last().and_then(|s| s.dv_left_m_s).unwrap_or(0.0);
    if extra_dv > 0.0 && left < extra_dv {
        return PlaceVerdict {
            can: "no".into(),
            words: format!(
                "reaches the world but not {what}: the climb takes {:.2} km/s and {:.2} km/s is left",
                extra_dv / 1000.0,
                left / 1000.0
            ),
            way_out: vec!["more fuel, or a stop to refuel on the way".into()],
dose_msv: None,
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

/// The places of `body` for `ship` from `from` at `t0_s`.
pub fn places_for(
    s: &NavSettings,
    sys: &NavSystem,
    ship: &Ship,
    from: &str,
    body: &str,
    known: &[Known],
    t0_s: f64,
) -> Result<Places, String> {
    let b: &NavBody = sys
        .body(body)
        .ok_or_else(|| format!("{body} is not a body NAV knows in {}", sys.name))?;
    let here = sys.body(from).is_some_and(|f| f.address == b.address);
    let ps = &s.computer.places;
    let mu = b.mu();
    let r_body = b.radius_m.max(1.0);
    let r_park = s.parking_radii.max(1.0) * r_body;
    let hill = b.hill_m(sys.star_mass_msun);
    let r_high = (ps.high_hill_share * hill).max(r_park);
    // The trip there for each aim, priced once (or, already here, the ship as it is).
    let trip = |aim: Aim| -> Option<Verdict> {
        (!here).then(|| {
            can_fly(
                s,
                sys,
                ship,
                from,
                &[Stop {
                    to: b.address.clone(),
                    aim,
                }],
                t0_s,
            )
        })
    };
    let hold = trip(Aim::Hold);
    let left_here = ship.dv_m_s();
    // A change of orbit about the world from the parking orbit.
    let climb = |r: f64| -> f64 {
        let (a, c) = hohmann_dv(mu, r_park, r);
        a + c
    };
    let orbit_verdict = |r: f64, what: &str| -> PlaceVerdict {
        let extra = if (r - r_park).abs() < 1.0 {
            0.0
        } else {
            climb(r)
        };
        match &hold {
            Some(v) => from_trip(v, extra, what),
            None => {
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
            }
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
    // Lagrange points of the world and its star.
    let ratio = sys.star_mass_msun * M_SUN_KG / (b.mass_earth * M_EARTH_KG).max(1.0);
    let a = b.a_au * AU;
    let q = m::cbrt(b.mass_earth * M_EARTH_KG / (3.0 * sys.star_mass_msun * M_SUN_KG));
    for (lp, dist, words) in [
        ("L1", a * q, "toward the star"),
        ("L2", a * q, "away from the star"),
        ("L3", 2.0 * a, "on the far side of the star"),
        ("L4", a, "60° ahead on the orbit"),
        ("L5", a, "60° behind on the orbit"),
    ] {
        let wide = lp == "L4" || lp == "L5";
        let mut notes = vec![];
        let verdict = if wide && ratio <= ps.l45_mass_ratio {
            no(format!(
                "{lp} does not hold: the star is only {ratio:.0} times {}'s mass (more than {:.0} is needed)",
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
dose_msv: None,                },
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
