//! LG1: `local_stars`, the Local galaxy map's read (parity F1, grand zoom
//! GZ7's first cut): every star system within a reach of a centre at a
//! date, where it is from the centre and how it moves against it.
//!
//! The stars are the galaxy's own (G5's fill through the count tree, with
//! the campaign's pins in their slots), each on its own epicyclic orbit.
//! A velocity is that orbit's time derivative in closed form
//! (`Orbit::velocity`), minus the centre's own, so the arrows on the map
//! are the motion the kernel already gives every star: nothing is made up
//! for show, and reading again at a later date puts each star where its
//! arrow pointed (to first order; the orbit bends over tens of Myr).
//!
//! Campaign systems named in `systems` are placed at their star slots
//! (GZ13); a field star that is a system's slot says which system it is.

use crate::{err, slot, Response};
use sse_chronicle::State;
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::sheet::{PC, YR_JULIAN};
use sse_core::Address;
use sse_cosmos::stars::{StarSystem, Stars};

/// The farthest reach a map asks for: 50 pc holds about 35,000 systems at
/// the Sun's density, already more than a map draws.
pub(crate) const MAX_RADIUS_PC: f64 = 50.0;

pub(crate) struct Ask<'a> {
    pub centre: Option<&'a str>,
    pub position_pc: Option<[f64; 3]>,
    pub radius_pc: f64,
    /// When, on the galaxy's own line, Myr.
    pub when: f64,
    pub systems: &'a [String],
    pub limit: usize,
}

/// pc per Myr to km/s.
fn kms() -> f64 {
    PC / (YR_JULIAN * 1.0e6) / 1000.0
}

fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
/// A galactic vector in the centre's axes (x toward the galaxy's centre, z
/// its north pole, y the way the disc turns at the Sun's side).
fn local(ax: &[[f64; 3]; 3], v: [f64; 3]) -> [f64; 3] {
    [dot(v, ax[0]), dot(v, ax[1]), dot(v, ax[2])]
}

/// A system's star slot from the record, pinned.
pub(crate) fn slot_star(state: &State, system: &Address) -> Option<(Address, StarSystem)> {
    let (star, _) = slot::slot_of(state, system)?;
    let pin = slot::pinned(state, &star)?;
    Some((star, pin))
}

/// The local standard of rest at a place: a circular orbit at the rotation
/// curve's speed there, prograde (pc per Myr).
pub(crate) fn lsr(st: &Stars, p: [f64; 3]) -> [f64; 3] {
    let r = m::sqrt(p[0] * p[0] + p[1] * p[1]).max(1e-9);
    let (v_c, _) = st.env.circular(r / 1000.0);
    let k = v_c / kms();
    [-k * p[1] / r, k * p[0] / r, 0.0]
}

pub(crate) fn local_stars(
    st: &Stars,
    state: &State,
    pins: &[StarSystem],
    ask: Ask,
) -> Result<serde_json::Value, Response> {
    let t = ask.when;
    if !t.is_finite() || t < 0.0 {
        return Err(err("bad_request", "t_myr must be 0 or more"));
    }
    if !ask.radius_pc.is_finite() || ask.radius_pc <= 0.0 || ask.radius_pc > MAX_RADIUS_PC {
        return Err(err(
            "bad_request",
            format!("radius_pc must be more than 0 and at most {MAX_RADIUS_PC}"),
        ));
    }
    // The centre: a campaign system (at its slot), a star, a place, or the
    // Sun's radius.
    let mut centre_system: Option<String> = None;
    let mut centre_star: Option<StarSystem> = None;
    if let Some(a) = ask.centre {
        let addr: Address = a
            .parse()
            .map_err(|e| err("bad_address", format!("{e:?}")))?;
        if let Some((_, pin)) = slot_star(state, &addr) {
            centre_system = Some(addr.to_string());
            centre_star = Some(pin);
        } else {
            let s = pins
                .iter()
                .find(|p| p.address == addr)
                .cloned()
                .or(st.draw_one(&addr).map_err(|e| err("bad_address", e))?)
                .ok_or_else(|| {
                    err(
                        "bad_address",
                        format!("{a}: neither a system with a star slot nor a star"),
                    )
                })?;
            centre_star = Some(s);
        }
    }
    let (obs, obs_v) = match (&centre_star, ask.position_pc) {
        (Some(s), _) => (s.orbit.xyz(t), s.orbit.velocity(t)),
        (None, Some(p)) => (p, lsr(st, p)),
        (None, None) => {
            let p = st.from_grid([st.env.sun_radius_kpc() * 1000.0, 0.0, 0.0], t);
            (p, lsr(st, p))
        }
    };
    let ax = crate::sky::axes(obs);
    let k = kms();

    // Which campaign system each slot star carries.
    let mut slot_of_star: Vec<(String, String)> = vec![];
    let mut placed = vec![];
    for sys in ask.systems {
        let addr: Address = sys
            .parse()
            .map_err(|e| err("bad_address", format!("{e:?}")))?;
        match slot_star(state, &addr) {
            Some((star, pin)) => {
                slot_of_star.push((star.to_string(), addr.to_string()));
                let at = st.at(&pin, t);
                let rel = local(&ax, sub(at.xyz_pc, obs));
                placed.push(serde_json::json!({
                    "system": addr.to_string(),
                    "star": star.to_string(),
                    "xyz_pc": rel,
                    "distance_pc": m::sqrt(dot(rel, rel)),
                    "v_kms": local(&ax, sub(pin.orbit.velocity(t), obs_v)).map(|x| x * k),
                }));
            }
            None => placed.push(serde_json::json!({
                "system": addr.to_string(),
                "star": null,
                "why": "no star slot yet: a system is given one when it is adopted (GZ13)",
            })),
        }
    }
    let system_of = |star: &str| {
        slot_of_star
            .iter()
            .find(|(s, _)| s == star)
            .map(|(_, sys)| sys.clone())
    };

    // The walk: every class out to the same reach, and as much farther as
    // stars have strayed from their cells; those outside are left out below.
    let classes = st.params.class_edges_lsun.len() + 1;
    let (found, _, reads) = st
        .sky_walk_part(
            &vec![ask.radius_pc + st.strayed_pc(t); classes],
            obs,
            t,
            None,
        )
        .map_err(|e| err("bad_request", e))?;
    let mut all: Vec<StarSystem> = found.into_iter().map(|f| f.system).collect();
    all.retain(|s| {
        !pins
            .iter()
            .any(|p| p.cell == s.cell && p.frame == s.frame && p.slot == s.slot)
    });
    all.extend(pins.iter().cloned());
    let centre_addr = centre_star.as_ref().map(|s| s.address.to_string());
    let mut rows: Vec<(f64, String, serde_json::Value)> = vec![];
    for s in &all {
        let at = st.at(s, t);
        let rel = local(&ax, sub(at.xyz_pc, obs));
        let d = m::sqrt(dot(rel, rel));
        let address = s.address.to_string();
        let is_centre = centre_addr.as_deref() == Some(address.as_str());
        if d > ask.radius_pc && !is_centre {
            continue;
        }
        let seen = st.from_afar(s, &at.state);
        let v = local(&ax, sub(s.orbit.velocity(t), obs_v)).map(|x| x * k);
        rows.push((
            d,
            address.clone(),
            serde_json::json!({
                "address": address,
                "pinned": s.pinned,
                "centre": is_centre,
                "system": system_of(&address),
                "xyz_pc": rel,
                "distance_pc": d,
                "v_kms": v,
                // Closing (negative) or opening speed along the line from the centre.
                "radial_kms": if d > 0.0 { dot(v, rel) / d } else { 0.0 },
                "mass_msun": s.mass_msun,
                "companions": s.companions.len(),
                "birth_gyr": s.birth_gyr,
                "feh": s.feh,
                "phase": at.state.phase,
                "teff_k": seen.teff_k,
                "luminosity_lsun": seen.luminosity_lsun,
            }),
        ));
    }
    // Nearest first; ties by address, so the list is the same everywhere.
    rows.order_by(|a, b| a.0.total_cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
    let total = rows.len();
    rows.truncate(ask.limit);
    let r_kpc = m::sqrt(obs[0] * obs[0] + obs[1] * obs[1]) / 1000.0;
    Ok(serde_json::json!({
        "galaxy": st.galaxy.to_string(),
        "t_myr": t,
        "radius_pc": ask.radius_pc,
        "centre": {
            "system": centre_system,
            "star": centre_addr,
            "r_kpc": r_kpc,
            "z_pc": obs[2],
            // The centre's own motion against the local standard of rest.
            "v_lsr_kms": local(&ax, sub(obs_v, lsr(st, obs))).map(|x| x * k),
        },
        "total": total,
        "reads": reads,
        "stars": rows.into_iter().map(|r| r.2).collect::<Vec<_>>(),
        "systems": placed,
        "axes": "x toward the galaxy's centre in its plane, z toward its north pole, y completing a right-handed set (the way the disc turns); pc from the centre at the date",
        "model": [
            "stars: the galaxy's own fill (G5, through the count tree), every class walked out to the reach, the campaign's pinned stars in their slots (fudge F35)",
            "velocity: each star's epicyclic orbit differentiated in closed form, less the centre's own; km/s in the same axes",
        ],
    }))
}
