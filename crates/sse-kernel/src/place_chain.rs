//! GZ2: `place_chain`, one read for the whole chain of places (grand zoom
//! design 6.3 point 3). For a system, a body in it or a site on a body, it
//! gives every rung from the cosmic web down: the target at that rung, its
//! position, velocity, natural size and orientation in its parent's frame,
//! and an honesty mark wherever a number is authored over what the place
//! would have given, chosen by the GM, drawn by a key, or not modelled yet.
//!
//! The rungs and their targets (design section 5.1 and its glossary):
//! - `web`: the halo cell (the web's knot) holding our galaxy, in the
//!   universe's comoving grid;
//! - `cluster`: our galaxy's halo in that cell;
//! - `galaxy`: the 10 pc star cell holding the system, in our galaxy;
//! - `stars`: the system's star in its cell;
//! - `system`: the body in its system (when a body is asked for);
//! - `world`: the site on its body (when `lat_deg` and `lon_deg` are given).
//!
//! Every number is one the kernel already has: the home halo (GZ12), the
//! star slot (GZ13) on its own orbit at the date, the system's frame (F38),
//! `orbits_at` for the bodies. Nothing here is stored.

use crate::{clock, cosmos, err, frame, orbits, slot, Kernel, Response};
use sse_chronicle::UniverseTime;
use sse_core::cbor::Value;
use sse_core::math as m;
use sse_core::sheet::{AU, PC, YR_JULIAN};
use sse_core::Address;
use std::collections::BTreeMap;

/// 1 pc per Myr in km/s.
fn pc_myr_kms() -> f64 {
    PC / (YR_JULIAN * 1.0e6) / 1000.0
}

fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn scale(a: [f64; 3], k: f64) -> [f64; 3] {
    [a[0] * k, a[1] * k, a[2] * k]
}

fn len(a: [f64; 3]) -> f64 {
    m::sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])
}

fn mark(on: &str, kind: &str, why: impl Into<String>) -> serde_json::Value {
    serde_json::json!({"on": on, "mark": kind, "why": why.into()})
}

/// One rung of the answer.
struct Rung {
    rung: &'static str,
    target: String,
    parent: String,
    frame: String,
    position: [f64; 3],
    position_unit: &'static str,
    velocity: Option<[f64; 3]>,
    size: Option<f64>,
    size_unit: &'static str,
    size_is: &'static str,
    pole: Option<[f64; 3]>,
    pole_is: String,
    marks: Vec<serde_json::Value>,
}

impl Rung {
    fn json(self) -> serde_json::Value {
        serde_json::json!({
            "rung": self.rung,
            "target": self.target,
            "parent": self.parent,
            "frame": self.frame,
            "position": {"value": self.position, "unit": self.position_unit},
            "velocity": {"value": self.velocity, "unit": "km/s"},
            "size": {"value": self.size, "unit": self.size_unit, "is": self.size_is},
            "orientation": {"pole": self.pole, "is": self.pole_is},
            "marks": self.marks,
        })
    }
}

fn num(r: Option<&BTreeMap<String, Value>>, k: &str) -> Option<f64> {
    r.and_then(|r| r.get(k)).and_then(clock::as_f64)
}

impl Kernel {
    /// `place_chain`: every rung from the cosmic web down to `address` (a
    /// system, a body in it, or with `lat_deg` and `lon_deg` a site on a
    /// body), at campaign time `at_s` (default the campaign's now).
    pub(crate) fn place_chain(
        &mut self,
        address: &str,
        at_s: Option<i64>,
        lat_deg: Option<f64>,
        lon_deg: Option<f64>,
    ) -> Result<serde_json::Value, Response> {
        let u = self.universe()?;
        let target = crate::in_universe(&u.root, address)?;
        let state = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
        if !state.facts.contains_key(&target) {
            return Err(err(
                "not_found",
                format!("{target} is not in this universe's record"),
            ));
        }
        // The system: the outermost record row on the way down to the target.
        let mut system = target.clone();
        let mut up = target.parent();
        while let Some(p) = up {
            if p == u.root {
                break;
            }
            if state.facts.contains_key(&p) {
                system = p.clone();
            }
            up = p.parent();
        }
        let (now_s, _) = orbits::campaign_now(&u.chronicle, &u.root);
        let at = at_s.or(now_s).unwrap_or(0);
        let since_now_myr = (at - now_s.unwrap_or(0)) as f64 / YR_JULIAN / 1.0e6;
        let elapsed_myr = clock::elapsed_myr(&u.chronicle);
        let (seed, root, home) = (u.seed, u.root.clone(), u.home());
        let slot = slot::slot_of(&state, &system);
        let pin = slot.as_ref().and_then(|(s, _)| slot::pinned(&state, s));
        let fits = !matches!(
            state.get(&system, slot::STAR_SLOT_FITS),
            Some(Value::Bool(false))
        );
        let over: Vec<String> = slot
            .as_ref()
            .and_then(|(s, _)| match state.get(s, slot::AUTHORED_OVER) {
                Some(Value::Array(a)) => Some(
                    a.iter()
                        .filter_map(|v| match v {
                            Value::Text(t) => Some(t.clone()),
                            _ => None,
                        })
                        .collect(),
                ),
                _ => None,
            })
            .unwrap_or_default();
        let home_v = cosmos::home_galaxy(&seed, &root, home.as_deref())?;
        let mut rungs: Vec<serde_json::Value> = vec![];
        let mut chain_marks: Vec<serde_json::Value> = vec![];
        let t_galaxy = cosmos::with_world(
            &seed,
            &root,
            home.as_deref(),
            None,
            |st, w, now_myr| {
                let t = now_myr + elapsed_myr + since_now_myr;
                // Rung 1: the halo cell in the web.
                let side = w.hs.params.cell_mpc;
                let cell: [i64; 3] = serde_json::from_value(home_v["cell"].clone())
                    .map_err(|e| err("internal", e.to_string()))?;
                let centre = cell.map(|i| (i as f64 + 0.5) * side);
                let cell_addr = home_v["halo"]
                    .as_str()
                    .and_then(|h| h.rsplit_once("/halo:"))
                    .map_or(String::new(), |x| x.0.to_string());
                let not_moving = mark(
                "velocity",
                "not modelled",
                "a halo's drift from the web's displacement is GZ15; until then the web and its haloes stand still in comoving coordinates",
            );
                rungs.push(
                    Rung {
                        rung: "web",
                        target: cell_addr.clone(),
                        parent: root.to_string(),
                        frame: "the universe's comoving grid (Mpc), its axes the web's".into(),
                        position: centre,
                        position_unit: "Mpc",
                        velocity: None,
                        size: Some(side),
                        size_unit: "Mpc",
                        size_is: "the halo cell's side",
                        pole: None,
                        pole_is: "the grid's axes; a cell has no pole of its own".into(),
                        marks: vec![not_moving.clone()],
                    }
                    .json(),
                );
                // Rung 2: our galaxy's halo in its cell.
                let pos: [f64; 3] = serde_json::from_value(home_v["position_mpc"].clone())
                    .map_err(|e| err("internal", e.to_string()))?;
                let mut marks = vec![
                not_moving.clone(),
                mark(
                    "position",
                    "stand-in",
                    "the halo's starting point in the web, not yet displaced to the date (GZ15)",
                ),
                mark(
                    "orientation",
                    "assumed",
                    "the web's axes are taken as our galaxy's own (fudge F37): the disc's pole is the grid's z",
                ),
            ];
                match home_v["by"].as_str() {
                Some("gm") => marks.push(mark("target", "chosen", "the GM chose this halo as home (set_home)")),
                _ if home_v["fits_wish"] == false => marks.push(mark(
                    "target",
                    "best near",
                    "no halo in the searched cells meets every part of the home wish; the one nearest the wished mass is home",
                )),
                _ => {}
            }
                let r200_mpc = home_v["r200_kpc"].as_f64().map(|r| r / 1000.0);
                rungs.push(
                    Rung {
                        rung: "cluster",
                        target: home_v["halo"].as_str().unwrap_or_default().to_string(),
                        parent: cell_addr,
                        frame: "from the halo cell's centre, the web's axes (Mpc)".into(),
                        position: sub(pos, centre),
                        position_unit: "Mpc",
                        velocity: None,
                        size: r200_mpc,
                        size_unit: "Mpc",
                        size_is: "the halo's R_200 today",
                        pole: Some([0.0, 0.0, 1.0]),
                        pole_is: "the galaxy's disc pole, in the web's axes".into(),
                        marks,
                    }
                    .json(),
                );
                // Rungs 3 and 4: the star cell in the galaxy, the star in its cell.
                let Some(pin) = pin.as_ref() else {
                    chain_marks.push(mark(
                    "chain",
                    "missing",
                    format!("{system} has no star slot, so the chain stops at the galaxy: a system is given one when it is adopted (GZ13)"),
                ));
                    return Ok(t);
                };
                let cell_pc = st.params.cell_pc;
                let xyz = st.at(pin, t).xyz_pc;
                let dt = 0.01;
                let vel = scale(
                    sub(st.at(pin, t + dt).xyz_pc, st.at(pin, t - dt).xyz_pc),
                    pc_myr_kms() / (2.0 * dt),
                );
                let sc = st.cell_at(xyz, t);
                let grid_c = sc.map(|i| (i as f64 + 0.5) * cell_pc);
                let c_now = st.from_grid(grid_c, t);
                // The local standard of rest at a place: a circular orbit at the
                // rotation curve's speed there, prograde in the disc.
                let lsr = |p: [f64; 3]| {
                    let r = m::sqrt(p[0] * p[0] + p[1] * p[1]).max(1e-9);
                    let (v_c, _) = st.env.circular(r / 1000.0);
                    [-v_c * p[1] / r, v_c * p[0] / r, 0.0]
                };
                let c_vel = lsr(c_now);
                // The grid's axes at the date: the galaxy's x and y turned by the
                // grid's angle (a cell is a box in these axes).
                let gx = st.from_grid([1.0, 0.0, 0.0], t);
                let (ca, sa) = (gx[0], gx[1]);
                let to_grid = |v: [f64; 3]| [ca * v[0] + sa * v[1], -sa * v[0] + ca * v[1], v[2]];
                let galaxy = st.galaxy.to_string();
                let star_cell = format!("{galaxy}/cell:{}_{}_{}", sc[0], sc[1], sc[2]);
                rungs.push(
                Rung {
                    rung: "galaxy",
                    target: star_cell.clone(),
                    parent: galaxy.clone(),
                    frame: "galactocentric, inertial (kpc): z the disc's pole".into(),
                    position: scale(c_now, 1.0e-3),
                    position_unit: "kpc",
                    velocity: Some(c_vel),
                    size: Some(cell_pc),
                    size_unit: "pc",
                    size_is: "the star cell's side",
                    pole: Some([0.0, 0.0, 1.0]),
                    pole_is: "the cell's grid z, the disc's pole".into(),
                    marks: vec![mark(
                        "velocity",
                        "local rest",
                        "the local standard of rest at the cell's centre: a circular orbit at the rotation curve's speed there. The cell itself is a box of the star grid, which turns at a fixed rate (cell_rotation_kms_kpc), and its stars each go round on their own orbits",
                    )],
                }
                .json(),
            );
                let (star, by) = slot.clone().expect("a pin has a slot");
                let mut marks = vec![];
                match by.as_str() {
                "drawn" => {}
                "map" => marks.push(mark(
                    "position",
                    "authored",
                    "placed by the system's V3 map position, laid out from the Sun's place on the galaxy grid's axes (GZ13, fudge F37c)",
                )),
                "gm" => marks.push(mark("target", "chosen", "the GM chose this drawn star as the system's slot")),
                _ => marks.push(mark(
                    "target",
                    "fit",
                    "the drawn star nearest the Sun's place that fits the system's own star (GZ13, fudge F37c)",
                )),
            }
                if !fits {
                    marks.push(mark(
                        "target",
                        "best near",
                        "no drawn star nearby meets every tolerance: the closest match is the slot",
                    ));
                }
                if !over.is_empty() {
                    marks.push(mark(
                        "target",
                        "authored over",
                        format!(
                            "the system's authored star is laid over the drawn one: {}",
                            over.join(", ")
                        ),
                    ));
                }
                let keyed = star
                    .to_string()
                    .rsplit_once("/sys:")
                    .map(|x| x.0.to_string())
                    .unwrap_or_default();
                if keyed != star_cell {
                    marks.push(mark(
                    "target",
                    "moved on",
                    format!("its address keeps the cell it was drawn in ({keyed}); stars go round on their own orbits, so at the date it is in {star_cell}"),
                ));
                }
                let fr = frame::drawn(&seed, &system)?;
                let to_g = fr.to_galactic();
                marks.push(mark(
                    "orientation",
                    fr.evidence,
                    format!("the system's plane: {} (fudge F38)", fr.source),
                ));
                rungs.push(
                Rung {
                    rung: "stars",
                    target: star.to_string(),
                    parent: star_cell,
                    frame: "from the star cell's centre, the star grid's axes at the date (pc); velocity against the local standard of rest at the star".into(),
                    position: to_grid(sub(xyz, c_now)),
                    position_unit: "pc",
                    velocity: Some(to_grid(sub(vel, lsr(xyz)))),
                    size: None,
                    size_unit: "au",
                    size_is: "the system's reach (filled in on the system rung)",
                    pole: Some([to_g[0][2], to_g[1][2], to_g[2][2]]),
                    pole_is: "the system's north pole in galactic Cartesian (x toward l 0, z the north galactic pole)".into(),
                    marks,
                }
                .json(),
            );
                Ok(t)
            },
        )?;
        // Rung 5: the body in its system, when one is asked for.
        let facts: BTreeMap<Address, BTreeMap<String, Value>> = state
            .facts
            .iter()
            .filter(|(x, _)| system.contains(x))
            .map(|(x, r)| (x.clone(), r.clone()))
            .collect();
        let dt_s = 600;
        let placed = orbits::orbits_at(&facts, &system, &[at - dt_s, at, at + dt_s], Some(&seed));
        let reach_au = placed
            .iter()
            .filter_map(|p| p.at.get(1).map(|a| len(a.sys_m) / AU))
            .fold(0.0_f64, f64::max);
        if let Some(s) = rungs.iter_mut().find(|r| r["rung"] == "stars") {
            s["size"]["value"] = serde_json::json!(reach_au);
            s["size"]["is"] = serde_json::json!(
                "the system's reach: its farthest body from the barycentre at the date"
            );
        }
        let body = target.clone();
        if body != system {
            let row = facts.get(&body);
            let p = placed.iter().find(|p| p.address == body.to_string());
            let mut marks = vec![];
            let (pos, vel) = match p.filter(|p| p.placed && p.at.len() == 3) {
                Some(p) => {
                    match p.phase_source.as_deref() {
                        Some("resolved") => marks.push(mark(
                            "position",
                            "drawn",
                            "no dated phase in the record: where it is on its orbit is a keyed draw",
                        )),
                        Some("authored") => marks.push(mark("position", "authored", "its phase at a date is authored")),
                        _ => {}
                    }
                    (
                        scale(p.at[1].sys_m, 1.0 / AU),
                        Some(scale(
                            sub(p.at[2].sys_m, p.at[0].sys_m),
                            1.0 / (2.0 * dt_s as f64) / 1000.0,
                        )),
                    )
                }
                None => {
                    marks.push(mark(
                        "position",
                        "missing",
                        p.map_or("it has no orbit in the record".into(), |p| {
                            format!("its orbit cannot be placed: {}", p.missing.join(", "))
                        }),
                    ));
                    ([0.0; 3], None)
                }
            };
            let radius_km = num(row, "body.radius").map(|r| r / 1000.0);
            if radius_km.is_none() {
                marks.push(mark("size", "missing", "no body.radius in the record"));
            }
            let obliq = num(row, "body.obliquity").or_else(|| num(row, "body.axial_tilt"));
            rungs.push(
                Rung {
                    rung: "system",
                    target: body.to_string(),
                    parent: system.to_string(),
                    frame: "from the system's barycentre, the system's own frame (au): z its pole".into(),
                    position: pos,
                    position_unit: "au",
                    velocity: vel,
                    size: radius_km,
                    size_unit: "km",
                    size_is: "the body's radius",
                    pole: None,
                    pole_is: match obliq {
                        Some(o) => format!("tilted {:.1} degrees from its orbit's pole (body.obliquity); the direction of the tilt is not in the record", o.to_degrees()),
                        None => "not in the record".into(),
                    },
                    marks,
                }
                .json(),
            );
            // Rung 6: the site on its body.
            if let (Some(lat), Some(lon)) = (lat_deg, lon_deg) {
                if !(lat.is_finite() && lon.is_finite() && (-90.0..=90.0).contains(&lat)) {
                    return Err(err(
                        "bad_request",
                        "lat_deg must be -90 to 90 and lon_deg finite",
                    ));
                }
                let r = radius_km.unwrap_or(0.0);
                let (la, lo) = (lat.to_radians(), lon.to_radians());
                let up = [m::cos(la) * m::cos(lo), m::cos(la) * m::sin(lo), m::sin(la)];
                let spin = num(row, "body.rotation_period").filter(|p| *p != 0.0);
                let mut marks = vec![];
                let vel = spin.map(|p| {
                    let v = m::TAU * r * m::cos(la) / p;
                    [-v * m::sin(lo), v * m::cos(lo), 0.0]
                });
                if vel.is_none() {
                    marks.push(mark(
                        "velocity",
                        "missing",
                        "no body.rotation_period in the record",
                    ));
                }
                rungs.push(
                    Rung {
                        rung: "world",
                        target: format!("{body}@{lat},{lon}"),
                        parent: body.to_string(),
                        frame: "body-fixed (km): z the spin pole, x the prime meridian".into(),
                        position: scale(up, r),
                        position_unit: "km",
                        velocity: vel,
                        size: None,
                        size_unit: "km",
                        size_is: "a site has no size of its own; the view sets it",
                        pole: Some(up),
                        pole_is: "the local vertical".into(),
                        marks,
                    }
                    .json(),
                );
            }
        }
        Ok(serde_json::json!({
            "address": target.to_string(),
            "system": system.to_string(),
            "at_s": at,
            "t_galaxy_myr": t_galaxy,
            "rungs": rungs,
            "marks": chain_marks,
            "model": [
                "one read for the whole chain (grand zoom design 6.3 point 3): each rung's target with its position, velocity, natural size and orientation in its parent's frame, from the numbers the kernel already has (home halo GZ12, star slot GZ13, system frame F38, orbits_at)",
                "marks: authored (from the record over what the place would give), chosen (by the GM), fit or best near (found by a search), drawn (a keyed draw), assumed or stand-in (a shortcut, in the fudge register), not modelled or missing",
                "velocities are finite differences of the positions (0.01 Myr in the galaxy, 600 s in the system)",
            ],
        }))
    }
}
