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
    pub t_myr: f64,
    pub systems: &'a [String],
    pub limit: usize,
    /// LG2: read the stream through the reach from `t_myr` to here too.
    pub until_myr: Option<f64>,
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
fn slot_star(state: &State, system: &Address) -> Option<(Address, StarSystem)> {
    let (star, _) = slot::slot_of(state, system)?;
    let pin = slot::pinned(state, &star)?;
    Some((star, pin))
}

/// The local standard of rest at a place: a circular orbit at the rotation
/// curve's speed there, prograde (pc per Myr).
fn lsr(st: &Stars, p: [f64; 3]) -> [f64; 3] {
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
    let t = ask.t_myr;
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
    // LG2: the centre at another time: a star on its orbit; a place on the
    // local standard of rest's circle through it.
    let centre_at = |tt: f64| -> ([f64; 3], [f64; 3]) {
        match &centre_star {
            Some(s) => (s.orbit.xyz(tt), s.orbit.velocity(tt)),
            None => {
                let r = m::sqrt(obs[0] * obs[0] + obs[1] * obs[1]).max(1e-9);
                let w = (obs[0] * obs_v[1] - obs[1] * obs_v[0]) / (r * r);
                let (c, sn) = (m::cos(w * (tt - t)), m::sin(w * (tt - t)));
                let p = [obs[0] * c - obs[1] * sn, obs[0] * sn + obs[1] * c, obs[2]];
                (p, lsr(st, p))
            }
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

    // The walk: every class out to the same reach.
    let classes = st.params.class_edges_lsun.len() + 1;
    let (found, _, reads) = st
        .sky_walk_part(&vec![ask.radius_pc; classes], obs, t, None)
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
                "teff_k": at.state.teff_k,
                "luminosity_lsun": at.state.luminosity_lsun,
            }),
        ));
    }
    // Nearest first; ties by address, so the list is the same everywhere.
    rows.sort_by(|a, b| a.0.total_cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
    let total = rows.len();
    rows.truncate(ask.limit);
    let stream = match ask.until_myr {
        Some(t1) => Some(stream(
            st,
            pins,
            centre_addr.as_deref(),
            &centre_at,
            t,
            t1,
            ask.radius_pc,
            &system_of,
        )?),
        None => None,
    };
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
        "stream": stream,
        "axes": "x toward the galaxy's centre in its plane, z toward its north pole, y completing a right-handed set (the way the disc turns); pc from the centre at the date",
        "model": [
            "stars: the galaxy's own fill (G5, through the count tree), every class walked out to the reach, the campaign's pinned stars in their slots (fudge F35)",
            "velocity: each star's epicyclic orbit differentiated in closed form, less the centre's own; km/s in the same axes",
        ],
    }))
}

/// LG2: the longest window the stream reads at once (ten frames of the
/// fill: 1 Myr at the base rate), so a read stays a few walks.
pub(crate) const MAX_STREAM_MYR: f64 = 1.0;

/// LG2: the fastest relative speed a passing star is looked for at (km/s).
/// Disc stars pass the Sun at 20 to 60 km/s; halo stars at up to about
/// 300, so a halo star crossing a small reach inside one frame can be
/// missed: the walk widens by this speed over half a frame.
const STREAM_V_CAP_KMS: f64 = 150.0;

/// Where the centre is, and how it moves, at a time.
pub(crate) type CentreAt<'a> = dyn Fn(f64) -> ([f64; 3], [f64; 3]) + 'a;

/// One star's pass through a reach: enter or leave is `None` when the star
/// is already inside when the window opens or still inside when it closes.
struct Pass {
    enter: Option<f64>,
    leave: Option<f64>,
    closest_myr: f64,
    closest_pc: f64,
    speed_pc_myr: f64,
}

/// One star's straight pass through the reach inside `[a, b]`, refined on
/// both orbits. `None` when its path in `[a, b]` stays outside.
fn pass_of(s: &StarSystem, centre_at: &CentreAt, a: f64, b: f64, reach: f64) -> Option<Pass> {
    let rel = |t: f64| {
        let (c, cv) = centre_at(t);
        (sub(s.orbit.xyz(t), c), sub(s.orbit.velocity(t), cv))
    };
    // The closest time on a straight line from a time, kept inside [a, b].
    let closest = |t: f64| {
        let (p, v) = rel(t);
        let vv = dot(v, v);
        let tc = if vv > 0.0 { t - dot(p, v) / vv } else { t };
        tc.clamp(a, b)
    };
    // Twice: the second step on both orbits as they are at the first guess,
    // so the bend of each orbit over the frame is taken in.
    let tc = closest(closest(0.5 * (a + b)));
    let (p, v) = rel(tc);
    let d = m::sqrt(dot(p, p));
    if d > reach {
        return None;
    }
    let vv = dot(v, v);
    let speed = m::sqrt(vv);
    // |p + v dt| = reach, about the closest point (where p . v = 0 on the line).
    let (enter, leave) = if vv > 0.0 {
        let half = m::sqrt((reach * reach - d * d).max(0.0) / vv);
        (tc - half, tc + half)
    } else {
        (f64::NEG_INFINITY, f64::INFINITY)
    };
    Some(Pass {
        enter: (enter > a).then_some(enter),
        leave: (leave < b).then_some(leave),
        closest_myr: tc,
        closest_pc: d,
        speed_pc_myr: speed,
    })
}

/// LG2: the stream through the reach from `t0` to `t1`: every star whose
/// path comes inside it, when it enters, when it leaves and how close it
/// comes, frame by frame of the fill (a fill star lives one frame; the
/// campaign's pinned stars live throughout), and the real close passes
/// among them: those that come inside the galaxy's encounter distance,
/// the same distance the event layer's statistical passes are drawn for.
#[allow(clippy::too_many_arguments)]
pub(crate) fn stream(
    st: &Stars,
    pins: &[StarSystem],
    centre_addr: Option<&str>,
    centre_at: &CentreAt,
    t0: f64,
    t1: f64,
    reach: f64,
    system_of: &dyn Fn(&str) -> Option<String>,
) -> Result<serde_json::Value, Response> {
    if !t1.is_finite() || t1 <= t0 || t1 - t0 > MAX_STREAM_MYR {
        return Err(err(
            "bad_request",
            format!("until_myr must be after t_myr and at most {MAX_STREAM_MYR} Myr after it"),
        ));
    }
    let fm = st.params.frame_myr;
    let k = kms();
    let v_cap = STREAM_V_CAP_KMS / k;
    let close_pc = st.env.params.encounter_pc;
    let classes = st.params.class_edges_lsun.len() + 1;
    let mut rows: Vec<(f64, String, serde_json::Value)> = vec![];
    let mut frames = vec![];
    let mut reads = 0;
    let (mut expected, mut expected_close) = (0.0, 0.0);
    let add = |s: &StarSystem, frame: Option<i64>, a: f64, b: f64, rows: &mut Vec<_>| {
        let address = s.address.to_string();
        if centre_addr == Some(address.as_str()) {
            return;
        }
        let Some(Pass {
            enter,
            leave,
            closest_myr: tc,
            closest_pc: d,
            speed_pc_myr: speed,
        }) = pass_of(s, centre_at, a, b, reach)
        else {
            return;
        };
        // In the centre's axes at the closest time.
        let (c, cv) = centre_at(tc);
        let ax_c = crate::sky::axes(c);
        let at = local(&ax_c, sub(s.orbit.xyz(tc), c));
        let v = local(&ax_c, sub(s.orbit.velocity(tc), cv)).map(|x| x * k);
        rows.push((
            tc,
            address.clone(),
            serde_json::json!({
                "address": address,
                "pinned": s.pinned,
                "system": system_of(&address),
                "frame": frame,
                "enter_myr": enter,
                "leave_myr": leave,
                "closest_myr": tc,
                "closest_pc": d,
                "closest_xyz_pc": at,
                "speed_kms": speed * k,
                "v_kms": v,
                "mass_msun": s.mass_msun,
                "close": d <= close_pc && tc > a && tc < b,
            }),
        ));
    };
    let mut f = st.frame_of(t0);
    while (f as f64) * fm < t1 {
        let a = t0.max(f as f64 * fm);
        let b = t1.min((f + 1) as f64 * fm);
        if b > a {
            let tm = 0.5 * (a + b);
            let (c, _) = centre_at(tm);
            let walk = reach + v_cap * 0.5 * (b - a);
            let (found, _, n) = st
                .sky_walk_part(&vec![walk; classes], c, tm, None)
                .map_err(|e| err("bad_request", e))?;
            reads += n;
            // The event layer's statistical rate here (n pi b^2 v at the
            // encounter distance), scaled to the reach: the crossings it
            // would draw where this read gives the real ones.
            let place = sse_cosmos::envelope::Place {
                r_kpc: m::sqrt(c[0] * c[0] + c[1] * c[1]) / 1000.0,
                phi: m::atan2(c[1], c[0]),
                z_pc: c[2],
                t_gyr: tm / 1000.0,
            };
            let rate = st.env.local(place, &st.green).encounters_per_myr;
            let scale = (reach / close_pc) * (reach / close_pc);
            expected += rate * scale * (b - a);
            expected_close += rate * (b - a);
            frames.push(serde_json::json!({"frame": f, "from_myr": a, "to_myr": b}));
            for s in found.into_iter().map(|x| x.system) {
                if pins
                    .iter()
                    .any(|p| p.cell == s.cell && p.frame == s.frame && p.slot == s.slot)
                {
                    continue;
                }
                add(&s, Some(f), a, b, &mut rows);
            }
        }
        f += 1;
    }
    for p in pins {
        add(p, None, t0, t1, &mut rows);
    }
    // By closest time; ties by address, so the list is the same everywhere.
    rows.sort_by(|a, b| a.0.total_cmp(&b.0).then_with(|| a.1.cmp(&b.1)));
    let passes: Vec<serde_json::Value> = rows
        .iter()
        .filter(|r| r.2["close"] == true)
        .map(|r| {
            serde_json::json!({
                "flow": "close-pass",
                "from": centre_addr,
                "to": r.1,
                "t_myr": r.2["closest_myr"],
                "b_pc": r.2["closest_pc"],
                "v_kms": r.2["speed_kms"],
                "mass_msun": r.2["mass_msun"],
            })
        })
        .collect();
    Ok(serde_json::json!({
        "level": crate::levels::STAR_STREAM,
        "from_myr": t0,
        "to_myr": t1,
        "radius_pc": reach,
        "close_pc": close_pc,
        "frames": frames,
        "reads": reads,
        "crossings": rows.iter().filter(|r| r.2["enter_myr"].is_number()).count(),
        "expected_crossings": expected,
        "expected_passes": expected_close,
        "passing": rows.into_iter().map(|r| r.2).collect::<Vec<_>>(),
        "passes": passes,
        "model": [
            "each star on its own orbit, the centre on its own (or the local standard of rest's circle): the closest time found on the straight line between them and refined once on both orbits",
            "a fill star is drawn for one frame of the galaxy's fill (frame_myr); one inside the reach when its frame opens or still inside when it closes has no enter or leave time: the field is redrawn there, not crossed",
            "a close pass comes inside the galaxy's encounter distance (close_pc), the distance the event layer's statistical passes are drawn for; inside a read window it is the real one",
            "expected_crossings and expected_passes: what the event layer's statistical rate (n pi b^2 v) gives for the same reach and window, to set against the real crossings and passes",
        ],
    }))
}

/// LG2: the longest stretch of a campaign's lived time whose close passes
/// are read from the real star field (100 frames of the fill at the base
/// rate); lived time past it keeps the event layer's drawn passes.
pub(crate) const MAX_REAL_PASS_MYR: f64 = 10.0;

/// LG2: where a system's close passes are real. The campaign's lived time,
/// from the frame holding its start to the end of the frame holding its
/// now, anchored at the start so it only grows as the campaign goes on
/// and a pass once found never changes; capped at `MAX_REAL_PASS_MYR`.
/// Outside it (the system's past before the campaign, and the future) the
/// event layer's statistical passes stand. Never both: no pass is counted
/// twice.
pub(crate) fn real_pass_span(st: &Stars, start_myr: f64, now_myr: f64) -> (f64, f64) {
    let fm = st.params.frame_myr;
    let a = st.frame_of(start_myr) as f64 * fm;
    let b = ((st.frame_of(now_myr) + 1) as f64 * fm).min(a + MAX_REAL_PASS_MYR);
    (a, b)
}

/// LG2: a system's real close passes from `t0` to `t1`: the stream through
/// the galaxy's encounter distance round its star, read a stream window at
/// a time. Each is `(stream row)` with `close: true`.
pub(crate) fn real_passes(
    st: &Stars,
    pins: &[StarSystem],
    centre: &StarSystem,
    t0: f64,
    t1: f64,
) -> Result<Vec<serde_json::Value>, Response> {
    let at = |tt: f64| (centre.orbit.xyz(tt), centre.orbit.velocity(tt));
    let name = centre.address.to_string();
    let none = |_: &str| None;
    let mut out = vec![];
    let mut a = t0;
    while a < t1 {
        let b = t1.min(a + MAX_STREAM_MYR);
        let s = stream(
            st,
            pins,
            Some(&name),
            &at,
            a,
            b,
            st.env.params.encounter_pc,
            &none,
        )?;
        if let Some(p) = s["passing"].as_array() {
            out.extend(p.iter().filter(|r| r["close"] == true).cloned());
        }
        a = b;
    }
    Ok(out)
}

/// LG2: beyond what orbit (au) a passing star unbinds a system's bodies, in
/// the impulse approximation (Spitzer 1958; Binney and Tremaine 2008,
/// section 8.2): a body at `a` round a host of `m_host` gets a tidal kick
/// of 2 G m_pass a / (b^2 v) against its host, and on average is unbound
/// when half that squared reaches its binding energy, G m_host / (2 a). So
/// a^3 = m_host b^4 v^2 / (4 G m_pass^2). The kick is tidal only while the
/// body is well inside the pass (a below b); a body beyond the pass
/// distance feels the passer pull it and not its host, so the edge is at
/// most `b`. Field stars pass at tens of km/s, so in practice only the
/// outer comet cloud is ever stripped; a world goes only in a pass a few
/// hundred au out.
pub(crate) fn strip_au(m_host_msun: f64, m_pass_msun: f64, b_pc: f64, v_kms: f64) -> f64 {
    use sse_core::sheet::{AU, G, M_SUN, PC};
    if m_pass_msun <= 0.0 || v_kms <= 0.0 {
        return f64::INFINITY;
    }
    let b = b_pc * PC;
    let v = v_kms * 1000.0;
    let (m1, m2) = (m_host_msun * M_SUN, m_pass_msun * M_SUN);
    let a3 = m1 * b * b * b * b * v * v / (4.0 * G * m2 * m2);
    m::cbrt(a3).min(b) / AU
}

/// LG2: whether a passing star could take a body for its own rather than
/// fling it off: only when it passes slower than it could escape the pair
/// at the pass distance, sqrt(2 G (m_host + m_pass) / b); field passes are
/// far faster, so a swap is a birth-cluster event.
pub(crate) fn capture_possible(m_host_msun: f64, m_pass_msun: f64, b_pc: f64, v_kms: f64) -> bool {
    use sse_core::sheet::{G, M_SUN, PC};
    let v_esc = m::sqrt(2.0 * G * (m_host_msun + m_pass_msun) * M_SUN / (b_pc * PC)) / 1000.0;
    v_kms < v_esc
}
