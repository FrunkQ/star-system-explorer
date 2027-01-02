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

use crate::{clock::MYR_S, err, slot, Response};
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
    /// LG2: follow the stream through the reach for this long too, seconds.
    pub stream_s: Option<f64>,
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
        return Err(err("bad_request", "the date must be 0 or more"));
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
    let stream = match ask.stream_s {
        Some(span_s) => Some(stream_json(
            &Window {
                st,
                pins,
                centre: centre_addr.as_deref(),
                centre_at: &centre_at,
                reach: ask.radius_pc,
            },
            t,
            span_s,
            &system_of,
        )?),
        None => None,
    };
    let r_kpc = m::sqrt(obs[0] * obs[0] + obs[1] * obs[1]) / 1000.0;
    let mut out = serde_json::json!({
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
    });
    if let Some(x) = stream {
        out["stream"] = x;
    }
    Ok(out)
}

/// LG2: the longest the stream is followed in one read (ten frames of the
/// fill at the base rate), so a read stays a few walks.
pub(crate) const MAX_STREAM_S: f64 = MYR_S;

/// LG2: the fastest relative speed a passing star is looked for at (km/s).
/// Disc stars pass the Sun at 20 to 60 km/s; halo stars at up to about
/// 300, so a halo star crossing a small reach inside one frame can be
/// missed: the walk widens by this speed over half a frame.
const STREAM_V_CAP_KMS: f64 = 150.0;

/// Where the centre is, and how it moves, at a time.
pub(crate) type CentreAt<'a> = dyn Fn(f64) -> ([f64; 3], [f64; 3]) + 'a;

/// What the stream is followed through: a reach round a moving centre.
pub(crate) struct Window<'a> {
    pub st: &'a Stars<'a>,
    pub pins: &'a [StarSystem],
    /// The centre's own star, which passes nobody.
    pub centre: Option<&'a str>,
    pub centre_at: &'a CentreAt<'a>,
    pub reach: f64,
}

/// One star's path through a reach. Times are the galaxy's own (Myr).
pub(crate) struct Pass {
    pub star: StarSystem,
    pub frame: Option<i64>,
    /// `None` when it is already inside as it is first followed.
    pub enter: Option<f64>,
    /// `None` when it is still inside as it is last followed.
    pub leave: Option<f64>,
    pub closest: f64,
    pub closest_pc: f64,
    pub speed_kms: f64,
    /// It came closest while it was followed, inside the galaxy's encounter distance.
    pub close: bool,
}

/// The stars that came by, and what the event layer's rate would have drawn.
pub(crate) struct Stream {
    pub passing: Vec<Pass>,
    pub frames: usize,
    pub reads: usize,
    pub expected: f64,
    pub expected_close: f64,
}

/// One star's straight pass through the reach inside `[a, b]`, refined on
/// both orbits. `None` when its path in `[a, b]` stays outside.
// plumbing: the nearest point of two moving points, and where a line crosses a sphere.
fn pass_of(w: &Window, s: &StarSystem, frame: Option<i64>, a: f64, b: f64) -> Option<Pass> {
    let rel = |t: f64| {
        let (c, cv) = (w.centre_at)(t);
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
    if d > w.reach {
        return None;
    }
    let (pv, vv) = (dot(p, v), dot(v, v));
    // |p + v dt| = reach, either side of the closest time.
    let (enter, leave) = if vv > 0.0 {
        let half = m::sqrt(pv * pv + vv * (w.reach * w.reach - d * d));
        (tc - (pv + half) / vv, tc + (half - pv) / vv)
    } else {
        (f64::NEG_INFINITY, f64::INFINITY)
    };
    Some(Pass {
        star: s.clone(),
        frame,
        enter: (enter > a).then_some(enter),
        leave: (leave < b).then_some(leave),
        closest: tc,
        closest_pc: d,
        speed_kms: m::sqrt(vv) * kms(),
        close: d <= w.st.env.params.encounter_pc && tc > a && tc < b,
    })
}

/// LG2: the stream through the reach from `t0` to `t1`: every star whose
/// path comes inside it, when it enters, when it leaves and how close it
/// comes, frame by frame of the fill (a fill star lives one frame; the
/// campaign's pinned stars live throughout), and which of them pass inside
/// the galaxy's encounter distance, the one the event layer's statistical
/// passes are drawn for.
// plumbing: walks the star field frame by frame; the event layer's own rate, scaled to the reach.
pub(crate) fn stream(w: &Window, t0: f64, t1: f64) -> Result<Stream, Response> {
    let st = w.st;
    let v_cap = STREAM_V_CAP_KMS / kms();
    let classes = st.params.class_edges_lsun.len() + 1;
    let is_centre = |s: &StarSystem| w.centre.is_some_and(|c| c == s.address.to_string());
    let mut out = Stream {
        passing: vec![],
        frames: 0,
        reads: 0,
        expected: 0.0,
        expected_close: 0.0,
    };
    let mut f = st.frame_of(t0);
    loop {
        let (open, shut) = st.frame_span(f);
        if open >= t1 {
            break;
        }
        let (a, b) = (t0.max(open), t1.min(shut));
        if b > a {
            let tm = 0.5 * (a + b);
            let (c, _) = (w.centre_at)(tm);
            let walk = w.reach + v_cap * 0.5 * (b - a) + st.strayed_pc(tm);
            let (found, _, n) = st
                .sky_walk_part(&vec![walk; classes], c, tm, None)
                .map_err(|e| err("bad_request", e))?;
            out.reads += n;
            out.frames += 1;
            let rate = st.env.local(st.place(c, tm), &st.green).encounters_per_myr;
            let over = w.reach / st.env.params.encounter_pc;
            out.expected += rate * over * over * (b - a);
            out.expected_close += rate * (b - a);
            for s in found.into_iter().map(|x| x.system) {
                let pinned =
                    |p: &StarSystem| p.cell == s.cell && p.frame == s.frame && p.slot == s.slot;
                if !w.pins.iter().any(pinned) && !is_centre(&s) {
                    out.passing.extend(pass_of(w, &s, Some(f), a, b));
                }
            }
        }
        f += 1;
    }
    for p in w.pins.iter().filter(|p| !is_centre(p)) {
        out.passing.extend(pass_of(w, p, None, t0, t1));
    }
    // By closest time; ties by address, so the list is the same everywhere.
    out.passing.order_by(|a, b| {
        a.closest
            .total_cmp(&b.closest)
            .then_with(|| a.star.address.cmp(&b.star.address))
    });
    Ok(out)
}

/// The stream as `local_stars` answers it: times are seconds after the read's date.
fn stream_json(
    w: &Window,
    t0: f64,
    span_s: f64,
    system_of: &dyn Fn(&str) -> Option<String>,
) -> Result<serde_json::Value, Response> {
    if !(span_s > 0.0 && span_s <= MAX_STREAM_S) {
        return Err(err(
            "bad_request",
            format!("stream_s must be more than 0 and at most {MAX_STREAM_S} (a million years)"),
        ));
    }
    let x = stream(w, t0, t0 + span_s / MYR_S)?;
    let after = |t: f64| (t - t0) * MYR_S;
    let passing: Vec<serde_json::Value> = x
        .passing
        .iter()
        .map(|p| {
            // In the centre's axes as it is then.
            let (c, cv) = (w.centre_at)(p.closest);
            let ax = crate::sky::axes(c);
            let address = p.star.address.to_string();
            serde_json::json!({
                "system": system_of(&address),
                "address": address,
                "pinned": p.star.pinned,
                "frame": p.frame,
                "enter_s": p.enter.map(after),
                "leave_s": p.leave.map(after),
                "closest_s": after(p.closest),
                "closest_pc": p.closest_pc,
                "closest_xyz_pc": local(&ax, sub(p.star.orbit.xyz(p.closest), c)),
                "speed_kms": p.speed_kms,
                "v_kms": local(&ax, sub(p.star.orbit.velocity(p.closest), cv)).map(|v| v * kms()),
                "mass_msun": p.star.mass_msun,
                "close": p.close,
            })
        })
        .collect();
    Ok(serde_json::json!({
        "level": crate::levels::STAR_STREAM,
        "span_s": span_s,
        "radius_pc": w.reach,
        "close_pc": w.st.env.params.encounter_pc,
        "frames": x.frames,
        "reads": x.reads,
        "crossings": x.passing.iter().filter(|p| p.enter.is_some()).count(),
        "expected_crossings": x.expected,
        "expected_passes": x.expected_close,
        "passing": passing,
        "model": [
            "each star on its own orbit, the centre on its own (or the local standard of rest's circle): the closest time found on the straight line between them and refined once on both orbits",
            "a fill star is drawn for one frame of the galaxy's fill; one inside the reach when its frame opens or still inside when it closes has no enter or leave time: the field is redrawn there, not crossed",
            "close: it passes inside the galaxy's encounter distance (close_pc), the distance the event layer's statistical passes are drawn for",
            "expected_crossings and expected_passes: what the event layer's statistical rate (n pi b^2 v) gives for the same reach and time, to set against the real ones",
        ],
    }))
}

/// LG2: the longest stretch of a campaign's lived time whose close passes
/// are read from the real star field (100 frames of the fill at the base
/// rate); lived time past it keeps the event layer's drawn passes.
const MAX_REAL_PASS_S: f64 = 10.0 * MYR_S;

/// LG2: where a system's close passes are real: the campaign's lived time,
/// from the frame holding its start to the end of the frame holding its
/// now, anchored at the start so it only grows as the campaign goes on
/// and a pass once found never changes; capped at `MAX_REAL_PASS_S`.
/// Outside it (the system's past before the campaign, and the future) the
/// event layer's statistical passes stand. Never both: no pass is counted
/// twice.
pub(crate) fn real_pass_span(st: &Stars, start: f64, now: f64) -> (f64, f64) {
    let a = st.frame_span(st.frame_of(start)).0;
    let b = st.frame_span(st.frame_of(now)).1;
    (a, b.min(a + MAX_REAL_PASS_S / MYR_S))
}

/// LG2: a system's real close passes from `t0` to `t1`: the stream through
/// the galaxy's encounter distance round its star.
pub(crate) fn real_passes(
    st: &Stars,
    pins: &[StarSystem],
    centre: &StarSystem,
    t0: f64,
    t1: f64,
) -> Result<Vec<Pass>, Response> {
    let w = Window {
        st,
        pins,
        centre: Some(&centre.address.to_string()),
        centre_at: &|t| (centre.orbit.xyz(t), centre.orbit.velocity(t)),
        reach: st.env.params.encounter_pc,
    };
    let mut all = stream(&w, t0, t1)?.passing;
    all.retain(|p| p.close);
    Ok(all)
}

/// LG2: what a passing star does to a system, by its block
/// (`sse.upheaval.passing_star`): beyond what orbit (m) it pulls worlds and
/// comets loose, and whether it goes by slowly enough to keep one. Masses in
/// solar masses, the distance in pc and the speed in km/s, as the event layer
/// gives them.
pub(crate) fn pulls_loose(
    host_msun: f64,
    pass_msun: f64,
    b_pc: f64,
    v_kms: f64,
) -> Result<(f64, bool), Response> {
    let sun = sse_physics::constant_or_base("M_sun").unwrap_or(f64::NAN);
    let v = v_kms * 1000.0;
    let x = sse_physics::run(
        "sse.upheaval.passing_star",
        &[host_msun * sun, pass_msun * sun, b_pc * PC, v],
    )
    .map_err(|e| err("bad_physics", e))?;
    Ok((x[0], v < x[1]))
}

/// The worlds of a system that go round one of its stars themselves (a moon
/// goes with its world), with the size of each one's orbit (m).
pub(crate) fn worlds_of(state: &State, system: &Address) -> Vec<(String, f64)> {
    use sse_core::body::{is_star, Bodies};
    let all = Bodies::of(&state.facts, system);
    all.iter()
        .filter(|b| !is_star(b.row) && b.here() && all.depth(&b.address) == Some(0))
        .filter_map(|b| {
            let a = b.num("orbit.semi_major_axis").filter(|a| *a > 0.0)?;
            Some((b.address.to_string(), a))
        })
        .collect()
}
