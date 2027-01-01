//! Trips to moons (RM1, RM2): from parking orbit to parking orbit round a
//! planet and its moons, and between a moon and another planet.
//!
//! One set of paths serves the planner and the flown flight, so a ship
//! burns what it was told it would. Every pull is taken one at a time
//! (patched conics): the moon's near the moon, the planet's between, the
//! star's between planets.
//!
//! * **Moon to moon:** one arc round the planet, in the plane of the moon it
//!   leaves, as an arc round the star joins two planets.
//! * **Planet to its moon, and back:** one push in low orbit, along the
//!   motion ([`RISE`]); coming home is that path run backwards.
//! * **Moon to another planet:** the ship leaves the moon at the speed that
//!   ends up going the right way once the planet lets go ([`WAY_OUT`]), or
//!   meets it at the speed it falls in with. The day is chosen within one lap
//!   of the moon so that its own motion helps ([`CLEAR`] is the best of it).
//!
//! Honest limits, each in the fudge register: the two moons' planes are
//! joined by closing the miss in a straight line; a moon's moon counts as
//! its planet's; nothing swings past one moon on the way to another.

use crate::courses::end_burn;
use crate::flightlog::{elements_from_state, Course as Path, Ephemeris, OrbitElements, State};
use crate::flightplan::{coast, hyperbola, transfer_plane, End, Hyp};
use crate::kepler::{add, cross, dot, norm, scale, sub, V3};
use crate::{NavBody, NavSettings, NavSystem};
use sse_core::math as m;
use sse_core::time::Instant;

/// The speed at a place that leaves a world along a wanted way out.
pub const WAY_OUT: &str = "sse.flight.speed_for_way_out";
/// From low orbit up to a distance: time and speeds on getting there.
pub const RISE: &str = "sse.flight.rise_from_low_point";
/// The least speed past a moon that clears its planet with some to spare.
pub const CLEAR: &str = "sse.flight.clear_of_planet";

/// Halvings when looking for a speed or a time: past a double's digits.
const HALVINGS: u32 = 60;

/// A moon a trip may name. It is kept apart from the system's `bodies`, so a
/// trip between planets is planned as if it were not there.
#[derive(Clone, PartialEq, Debug)]
pub struct NavMoon {
    /// Its size, mass and sources; `a_au` and the rest of its orbit are its
    /// planet's, which is where it is round the star.
    pub body: NavBody,
    /// The body of the system it goes round.
    pub planet: String,
    /// Its distance from the planet, m (half the long axis).
    pub a_m: f64,
}

fn unit(v: V3) -> V3 {
    let n = norm(v);
    if n > 0.0 {
        scale(v, 1.0 / n)
    } else {
        v
    }
}

// plumbing: geometry: a turn about an axis.
/// `v` turned by `angle` about the unit vector `axis`, which it is square to.
fn turned(v: V3, axis: V3, angle: f64) -> V3 {
    add(
        scale(v, m::cos(angle)),
        scale(cross(axis, v), m::sin(angle)),
    )
}

impl NavSystem {
    /// The moon a body is, when it is one.
    pub fn as_moon(&self, b: &NavBody) -> Option<&NavMoon> {
        self.near.iter().find(|x| x.body.address == b.address)
    }

    /// A moon by its address, its name, or as a log written for another copy names it.
    pub(crate) fn near_body(&self, name: &str) -> Option<&NavBody> {
        if self.near.is_empty() {
            return None;
        }
        let by = |a: &str| self.near.iter().find(|x| x.body.address == a);
        by(name)
            .or_else(|| by(&self.moons.as_ref()?.0.find(name)?))
            .map(|x| &x.body)
    }

    /// The planet a body belongs to: a moon's, or the body itself.
    pub fn planet_of<'a>(&'a self, b: &'a NavBody) -> &'a NavBody {
        self.as_moon(b)
            .and_then(|x| self.held(&x.planet))
            .unwrap_or(b)
    }

    /// The planet both ends of a trip belong to, when it never leaves it.
    pub fn same_planet<'a>(&'a self, a: &'a NavBody, b: &'a NavBody) -> Option<&'a NavBody> {
        let (p, q) = (self.planet_of(a), self.planet_of(b));
        (p.address == q.address && a.address != b.address).then_some(p)
    }

    /// A moon's place and speed from its planet's middle, where the chart draws it.
    pub(crate) fn round_planet(&self, x: &NavMoon, t: Instant) -> Option<(V3, V3)> {
        let s = self.moons.as_ref()?.0.at(&x.body.address, t)?;
        Some((s.r_m, s.v_m_s))
    }
}

/// The burn that leaves (or enters) a parking orbit with `v_inf` to spare
/// once clear of the world, and for a moon of its planet too, on the day its
/// own motion helps most.
pub fn end_burn_in(s: &NavSettings, sys: &NavSystem, b: Option<&NavBody>, v_inf: f64) -> f64 {
    let Some((b, x)) = b.and_then(|b| Some((b, sys.as_moon(b)?))) else {
        return end_burn(s, b, v_inf);
    };
    let mu = sys.planet_of(b).mu();
    let past = sse_physics::run(CLEAR, &[mu, x.a_m, v_inf]).map_or(f64::INFINITY, |o| o[0]);
    end_burn(s, Some(b), past)
}

/// The velocity at `r` from a world that leaves it with the excess velocity
/// `v_inf`, or (`outgoing` false) the one it arrives at `r` with after
/// falling in with it; and how low the path goes. None straight through the world.
pub(crate) fn at_way_out(mu: f64, r: V3, v_inf: V3, outgoing: bool) -> Option<(V3, f64)> {
    // Falling in is climbing out run backwards.
    let w = if outgoing { v_inf } else { scale(v_inf, -1.0) };
    let (d, e) = (norm(r), norm(w));
    if !(d > 0.0 && e > 0.0) {
        return None;
    }
    let (ur, uw) = (scale(r, 1.0 / d), scale(w, 1.0 / e));
    let c = dot(ur, uw);
    if c < -0.9999 {
        return None;
    }
    let o = sse_physics::run(WAY_OUT, &[mu, d, e, c]).ok()?;
    let v = add(scale(uw, o[0]), scale(ur, o[1]));
    // Already past its lowest point when it starts outward, it never comes to it.
    let low = if dot(v, r) >= 0.0 { d } else { o[2] };
    Some((if outgoing { v } else { scale(v, -1.0) }, low))
}

/// One end of a trip round a planet.
#[derive(Clone, Copy, Debug)]
pub(crate) enum NearEnd {
    /// The planet's own parking orbit: any place on it, in the plane that suits.
    Park,
    /// A moon, by its place and speed from the planet's middle.
    Moon(V3, V3),
}

/// A path round a planet from one end to the other.
#[derive(Clone, Copy, Debug)]
pub(crate) struct NearPath {
    /// Where it starts and how it moves, from the planet's middle.
    pub r: V3,
    pub v: V3,
    /// How it moves on getting there.
    pub v_end: V3,
    /// Where it gets to (a moon's middle, or the low point).
    pub r_end: V3,
}

/// The speed at the low point `l` that climbs to `r` in `tof`, and what comes
/// of it: [speed there, outward, across, turned].
fn rise(mu: f64, l: f64, r: f64, tof: f64) -> Option<[f64; 4]> {
    let at = |u: f64| sse_physics::run(RISE, &[mu, l, u, r]).ok();
    let mut lo = m::sqrt(mu / l) + crate::courses::hohmann_dv(mu, l, r).0;
    let slowest = crate::courses::hohmann_time(mu, l, r);
    if !(r > l && tof > 0.0 && tof <= slowest) {
        return None;
    }
    let mut hi = lo;
    for _ in 0..HALVINGS {
        hi *= 1.1;
        if at(hi)?[0] <= tof {
            break;
        }
    }
    for _ in 0..HALVINGS {
        let mid = 0.5 * (lo + hi);
        if at(mid)?[0] > tof {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    let o = at(hi)?;
    (o.iter().all(|x| x.is_finite())).then(|| [hi, o[1], o[2], o[3]])
}

/// The path round a planet of pull `mu` between two ends in `tof` seconds;
/// `low` is the parking orbit's radius, which no path may dip under.
pub(crate) fn near_path(
    mu: f64,
    low: f64,
    from: NearEnd,
    to: NearEnd,
    tof: f64,
) -> Option<NearPath> {
    match (from, to) {
        (NearEnd::Park, NearEnd::Moon(r, v)) => {
            let n = unit(cross(r, v));
            let [u, out, across, q] = rise(mu, low, norm(r), tof)?;
            let (ur, p) = (unit(r), turned(unit(r), n, -q));
            Some(NearPath {
                r: scale(p, low),
                v: scale(cross(n, p), u),
                v_end: add(scale(ur, out), scale(cross(n, ur), across)),
                r_end: r,
            })
        }
        (NearEnd::Moon(r, v), NearEnd::Park) => {
            let n = unit(cross(r, v));
            let [u, out, across, q] = rise(mu, low, norm(r), tof)?;
            let (ur, p) = (unit(r), turned(unit(r), n, q));
            Some(NearPath {
                r,
                v: add(scale(ur, -out), scale(cross(n, ur), across)),
                v_end: scale(cross(n, p), u),
                r_end: scale(p, low),
            })
        }
        (NearEnd::Moon(r1, v1), NearEnd::Moon(r2, _)) => {
            let (r, v, r_end, v_end) = arc(mu, r1, cross(r1, v1), r2, tof)?;
            let el = elements_from_state(r, v, mu, 0)?;
            // Through its low point on the way, and that too low: no path.
            let passes = (dot(r, v) < 0.0 && dot(r_end, v_end) > 0.0)
                || (el.e < 1.0 && tof > 0.5 * lap(mu, el.a_m));
            if passes && el.a_m * (1.0 - el.e) < low {
                return None;
            }
            Some(NearPath { r, v, v_end, r_end })
        }
        (NearEnd::Park, NearEnd::Park) => None,
    }
}

/// How far out of the first moon's plane the second may be, as a share of its
/// distance, for the arc to stay in that plane and the miss be closed across
/// the flight. Past it the arc is tipped to meet it.
const IN_PLANE: f64 = 0.02;

/// The arc from `r1` to `r2` in `tof`, turning the way `normal` says: where
/// it starts and ends, and how it moves there.
fn arc(mu: f64, r1: V3, normal: V3, r2: V3, tof: f64) -> Option<(V3, V3, V3, V3)> {
    let h = unit(normal);
    let ex = unit(r1);
    let ey = cross(h, ex);
    let up = dot(r2, h);
    let end = if up.abs() < IN_PLANE * norm(r2) {
        sub(r2, scale(h, up))
    } else {
        r2
    };
    // Lambert reads which way round from z, so the first moon's plane is laid flat.
    let flat = |r: V3| [dot(r, ex), dot(r, ey), dot(r, h)];
    let back = |r: V3| add(add(scale(ex, r[0]), scale(ey, r[1])), scale(h, r[2]));
    let (v1, v2) = crate::kepler::lambert(flat(r1), flat(end), tof, mu)?;
    Some((r1, back(v1), end, back(v2)))
}

/// Time once round at distance `a`, s.
pub(crate) fn lap(mu: f64, a: f64) -> f64 {
    let g = sse_physics::in_force().constants().g;
    let [p] = crate::sums::run("sse.orbit.period", &[a.abs(), mu / g]);
    p
}

/// Speed on a round orbit at distance `r`, m/s: once round in a lap.
pub(crate) fn round_speed(mu: f64, r: f64) -> f64 {
    m::TAU * r / lap(mu, r)
}

/// What one end of a near path costs, m/s: for a moon the burn into or out
/// of its parking orbit, for the planet the push along its own.
pub(crate) fn near_burn(
    s: &NavSettings,
    mu: f64,
    low: f64,
    end: NearEnd,
    moon: Option<&NavBody>,
    v: V3,
) -> f64 {
    match end {
        NearEnd::Park => norm(v) - round_speed(mu, low),
        NearEnd::Moon(_, vm) => end_burn(s, moon, norm(sub(v, vm))),
    }
}

// ---------------------------------------------------------------- the flight

/// One stretch of a flown trip: an orbit round `around`, with the small gaps
/// at its ends closed in a straight line.
pub(crate) struct Stretch {
    pub from_s: i64,
    pub to_s: i64,
    pub around: String,
    pub elements: OrbitElements,
    pub off: [V3; 2],
    pub words: Option<String>,
}

impl Stretch {
    pub fn state(&self, to: &Option<String>) -> State {
        State::Course {
            course: Path::Coast {
                around: self.around.clone(),
                elements: self.elements,
                to: to.clone(),
                from_off_m: self.off[0],
                to_off_m: self.off[1],
            },
        }
    }
    /// Where it has the craft, in the star's frame, its closing left out.
    fn place(&self, eph: &dyn Ephemeris, t: i64) -> Option<V3> {
        let (r, _, mu) = eph.place(&self.around, Instant::seconds(t))?;
        Some(add(
            r,
            self.elements
                .state(mu, (t - self.elements.epoch_s) as f64)
                .0,
        ))
    }
}

/// A coasting trip with a moon at either end, solved: its stretches, and the
/// parking orbits it leaves and reaches.
pub(crate) struct Flown {
    pub stretches: Vec<Stretch>,
    pub leaves: Option<OrbitElements>,
    pub reaches: Option<OrbitElements>,
}

/// A world's end of a trip for the parking rule: a moon's reach is against its planet.
pub(crate) fn end_at(
    name: &str,
    eph: &dyn Ephemeris,
    parking_radii: Option<f64>,
    t: i64,
) -> Option<End> {
    let pr = parking_radii?;
    let radius = eph.radius_of(name)?;
    let at = Instant::seconds(t);
    let (r, _, mu) = eph.place(name, at)?;
    let (d, host) = match eph.moon(name).and_then(|x| eph.moon_round(&x)) {
        Some(p) => {
            let (rp, _, mp) = eph.body(&p, at)?;
            (norm(sub(r, rp)), mp)
        }
        None => (norm(r), eph.star_mu()),
    };
    End::new(mu, radius, pr, d, host)
}

fn km(x: f64) -> f64 {
    x / 1000.0
}

/// The words for a leaving or an arriving burn.
fn burn_words(name: &str, h: &Hyp, e: &End, leaving: bool) -> String {
    let (dv, up) = (km(h.dv_m_s), km(e.r_park - e.radius));
    if leaving {
        format!("climbing out of {name}'s pull after a leaving burn of {dv:.2} km/s from its parking orbit, {up:.0} km up")
    } else {
        format!("falling in to {name} for a capture burn of {dv:.2} km/s into a parking orbit {up:.0} km up")
    }
}

/// Seconds a path round a planet takes between `t0` and its reach, forward or back.
fn to_reach(el: &OrbitElements, mu: f64, r_soi: f64, back: bool) -> Option<i64> {
    let sign = if back { -1.0 } else { 1.0 };
    let past = |x: f64| norm(el.state(mu, sign * x).0) >= r_soi;
    let (mut lo, mut hi) = (0.0, 60.0);
    for _ in 0..HALVINGS {
        if past(hi) {
            break;
        }
        lo = hi;
        hi *= 2.0;
    }
    if !past(hi) {
        return None;
    }
    for _ in 0..HALVINGS {
        let mid = 0.5 * (lo + hi);
        if past(mid) {
            hi = mid;
        } else {
            lo = mid;
        }
    }
    Some(m::round(hi) as i64)
}

/// The one planet a trip stays round, where it does, as the ephemeris names it.
pub(crate) fn one_planet(from: &str, to: &str, eph: &dyn Ephemeris) -> Option<String> {
    let host = |n: &str| match eph.moon(n) {
        Some(x) => eph.moon_round(&x),
        None => Some(n.to_string()),
    };
    let (a, b) = (host(from)?, host(to)?);
    let place = |n: &str| eph.body(n, Instant::ORIGIN).filter(|_| n != "star");
    let moon = eph.moon(from).or_else(|| eph.moon(to))?;
    (a == b || place(&a)? == place(&b)?).then(|| eph.moon_round(&moon))?
}

/// Solve a coasting trip from `from` to `to`, at least one of them a moon,
/// leaving at `depart` and there at `end`. `drift` is where it starts and how
/// it moves, in the star's frame, when it leaves no world.
pub(crate) fn fly(
    from: &str,
    drift: Option<(V3, V3)>,
    to: &str,
    (depart, end): (i64, i64),
    eph: &dyn Ephemeris,
    parking_radii: Option<f64>,
) -> Result<Flown, String> {
    let host = |n: &str| eph.moon(n).and_then(|x| eph.moon_round(&x));
    let (hf, ht) = (host(from), host(to));
    let (pf, pt) = (
        hf.clone().unwrap_or_else(|| from.to_string()),
        ht.clone().unwrap_or_else(|| to.to_string()),
    );
    let missing = |n: &str| format!("{} is not in this system", eph.name_of(n));
    let (ef, et) = (
        match drift {
            Some(_) => None,
            None => end_at(from, eph, parking_radii, depart),
        },
        end_at(to, eph, parking_radii, end),
    );
    let round = match drift {
        Some(_) => None,
        None => one_planet(from, to, eph),
    };
    let mut f = match round {
        Some(planet) => near(from, to, &planet, (depart, end), eph, (&ef, &et))?,
        None => far(
            from,
            drift,
            to,
            (&pf, &pt),
            (depart, end),
            eph,
            (&ef, &et),
            &missing,
        )?,
    };
    // Each outer stretch is closed onto the ones inside it, a moon's onto nothing.
    let n = f.stretches.len();
    let level = |s: &Stretch| {
        if s.around == "star" {
            2
        } else {
            u8::from(eph.moon(&s.around).is_none())
        }
    };
    for i in 0..n {
        for (k, j, t) in [
            (0, i.checked_sub(1), f.stretches[i].from_s),
            (1, Some(i + 1).filter(|j| *j < n), f.stretches[i].to_s),
        ] {
            let Some(j) = j else { continue };
            if level(&f.stretches[i]) > level(&f.stretches[j]) {
                let (a, b) = (
                    f.stretches[j]
                        .place(eph, t)
                        .ok_or("the trip gives no place")?,
                    f.stretches[i]
                        .place(eph, t)
                        .ok_or("the trip gives no place")?,
                );
                f.stretches[i].off[k] = sub(a, b);
            }
        }
    }
    // The first and last stretch start and end on the parking orbits (an end too small to hold a stretch of its own
    // is met by the one outside it).
    for (i, k, name, t, el) in [
        (0, 0, from, depart, f.leaves),
        (n - 1, 1, to, end, f.reaches),
    ] {
        let want = match drift.filter(|_| k == 0) {
            Some((r, _)) => r,
            None => {
                let (r, _, mu) = eph
                    .place(name, Instant::seconds(t))
                    .ok_or_else(|| missing(name))?;
                el.map_or(r, |el| add(r, el.state(mu, (t - el.epoch_s) as f64).0))
            }
        };
        let has = f.stretches[i]
            .place(eph, t)
            .ok_or("the trip gives no place")?;
        f.stretches[i].off[k] = sub(want, has);
    }
    Ok(f)
}

type Ends<'a> = (&'a Option<End>, &'a Option<End>);

/// Round one planet.
fn near(
    from: &str,
    to: &str,
    planet: &str,
    (depart, end): (i64, i64),
    eph: &dyn Ephemeris,
    (ef, et): Ends,
) -> Result<Flown, String> {
    let (_, _, mu) = eph
        .body(planet, Instant::seconds(depart))
        .ok_or_else(|| format!("{planet} is not in this system"))?;
    let park = end_at(planet, eph, Some(1.0), depart).map(|e| e.radius);
    let low = [ef, et]
        .into_iter()
        .zip([from, to])
        .find(|(_, n)| eph.moon(n).is_none())
        .and_then(|(e, _)| e.as_ref().map(|e| e.r_park))
        .or(park)
        .ok_or_else(|| format!("{}'s size is not known", eph.name_of(planet)))?;
    let end_of = |n: &str, t: i64| -> Option<NearEnd> {
        let at = Instant::seconds(t);
        Some(match eph.moon(n) {
            None => NearEnd::Park,
            Some(x) => {
                let (r, v, _) = eph.moon_at(&x, at)?;
                let (rp, vp, _) = eph.body(planet, at)?;
                NearEnd::Moon(sub(r, rp), sub(v, vp))
            }
        })
    };
    let none = || {
        format!(
            "no coast from {} meets {} in time",
            eph.name_of(from),
            eph.name_of(to)
        )
    };
    let (a, b) = (
        end_of(from, depart).ok_or_else(none)?,
        end_of(to, end).ok_or_else(none)?,
    );
    let tof = (end - depart) as f64;
    let p = near_path(mu, low, a, b, tof).ok_or_else(none)?;
    let el = elements_from_state(p.r, p.v, mu, depart).ok_or_else(none)?;
    // The parking orbit an end of the planet's own leaves or joins: round, through the low point, the way it goes.
    let round = |r: V3, v: V3, t: i64| {
        elements_from_state(r, scale(unit(v), round_speed(mu, norm(r))), mu, t)
    };
    let mut leaves = None;
    let mut reaches = None;
    let (mut ta, mut tb) = (depart, end);
    let (mut first, mut last) = (None, None);
    match (a, ef) {
        (NearEnd::Park, _) => leaves = round(p.r, p.v, depart),
        (NearEnd::Moon(_, vm), Some(e)) => {
            let h = hyperbola(sub(p.v, vm), e, depart, true);
            leaves = Some(h.as_ref().map_or(e.flat(depart), |h| h.parked));
            first = h.map(|h| (h, e));
        }
        _ => {}
    }
    match (b, et) {
        (NearEnd::Park, _) => reaches = round(p.r_end, p.v_end, end),
        (NearEnd::Moon(_, vm), Some(e)) => {
            let h = hyperbola(sub(p.v_end, vm), e, end, false);
            reaches = Some(h.as_ref().map_or(e.flat(end), |h| h.parked));
            last = h.map(|h| (h, e));
        }
        _ => {}
    }
    // Both hand-overs inside the trip, or neither is drawn.
    let used = [&first, &last]
        .into_iter()
        .flatten()
        .map(|(h, _)| h.soi_s)
        .sum::<i64>();
    if used as f64 > 0.9 * tof {
        (first, last) = (None, None);
        for (k, e) in [(&mut leaves, (a, ef, depart)), (&mut reaches, (b, et, end))] {
            if let (NearEnd::Moon(..), Some(x), t) = e {
                *k = Some(x.flat(t));
            }
        }
    }
    let mut out = vec![];
    if let Some((h, e)) = &first {
        ta += h.soi_s;
        out.push(Stretch {
            from_s: depart,
            to_s: ta,
            around: from.to_string(),
            elements: h.elements,
            off: [[0.0; 3]; 2],
            words: Some(burn_words(&eph.name_of(from), h, e, true)),
        });
    }
    if let Some((h, _)) = &last {
        tb -= h.soi_s;
    }
    out.push(Stretch {
        from_s: ta,
        to_s: tb,
        around: planet.to_string(),
        elements: el,
        off: [[0.0; 3]; 2],
        words: Some(format!("coasting round {} on its way", eph.name_of(planet))),
    });
    if let Some((h, e)) = &last {
        out.push(Stretch {
            from_s: tb,
            to_s: end,
            around: to.to_string(),
            elements: h.elements,
            off: [[0.0; 3]; 2],
            words: Some(burn_words(&eph.name_of(to), h, e, false)),
        });
    }
    Ok(Flown {
        stretches: out,
        leaves,
        reaches,
    })
}

/// Between two planets, a moon at one end or both.
#[allow(clippy::too_many_arguments)]
fn far(
    from: &str,
    drift: Option<(V3, V3)>,
    to: &str,
    (pf, pt): (&str, &str),
    (depart, end): (i64, i64),
    eph: &dyn Ephemeris,
    (ef, et): Ends,
    missing: &dyn Fn(&str) -> String,
) -> Result<Flown, String> {
    let (t0, t1) = (Instant::seconds(depart), Instant::seconds(end));
    let (r1, v1) = match drift {
        Some(d) => d,
        None => eph
            .body(pf, t0)
            .map(|(r, v, _)| (r, v))
            .ok_or_else(|| missing(pf))?,
    };
    let (r2, v2, _) = eph.body(pt, t1).ok_or_else(|| missing(pt))?;
    let mu = eph.star_mu();
    let tof = (end - depart) as f64;
    // The planner's own arc, which its price is for; near a half turn, where there is none, the one in the first
    // world's plane.
    let el = crate::kepler::lambert(r1, r2, tof, mu)
        .and_then(|(v, _)| elements_from_state(r1, v, mu, depart))
        .or_else(|| {
            let plane = match drift {
                Some(_) => transfer_plane(r1, r2, v1),
                None => cross(r1, v1),
            };
            coast(r1, plane, r2, tof, mu, depart).map(|x| x.0)
        })
        .ok_or_else(|| {
            format!(
                "no coast from {} meets {} in time",
                eph.name_of(from),
                eph.name_of(to)
            )
        })?;
    let out_v = sub(el.state(mu, 0.0).1, v1);
    let in_v = sub(el.state(mu, tof).1, v2);
    let a = side(from, pf, out_v, depart, eph, ef, true)?;
    let b = side(to, pt, in_v, end, eph, et, false)?;
    let ta = a.0.last().map_or(depart, |s| s.to_s);
    let tb = b.0.first().map_or(end, |s| s.from_s);
    if ta >= tb {
        return Err(
            "the way out of one world and into the other do not fit inside the trip".into(),
        );
    }
    let mut stretches = a.0;
    stretches.push(Stretch {
        from_s: ta,
        to_s: tb,
        around: "star".into(),
        elements: el,
        off: [[0.0; 3]; 2],
        words: None,
    });
    stretches.extend(b.0);
    Ok(Flown {
        stretches,
        leaves: a.1,
        reaches: b.1,
    })
}

/// One end of a trip between planets, in the order it is flown, and its parking orbit.
fn side(
    name: &str,
    planet: &str,
    v_inf: V3,
    t: i64,
    eph: &dyn Ephemeris,
    e: &Option<End>,
    out: bool,
) -> Result<(Vec<Stretch>, Option<OrbitElements>), String> {
    let Some(e) = e else {
        return Ok((vec![], None));
    };
    let span = |s: i64| if out { (t, t + s) } else { (t - s, t) };
    let stretch = |(a, b): (i64, i64), around: &str, elements, words| Stretch {
        from_s: a,
        to_s: b,
        around: around.to_string(),
        elements,
        off: [[0.0; 3]; 2],
        words,
    };
    let Some(moon) = eph.moon(name) else {
        // A planet's own end, as between any two planets.
        return Ok(match hyperbola(v_inf, e, t, out) {
            Some(h) => (
                vec![stretch(
                    span(h.soi_s),
                    name,
                    h.elements,
                    Some(burn_words(&eph.name_of(name), &h, e, out)),
                )],
                Some(h.parked),
            ),
            None => (vec![], Some(e.flat(t))),
        });
    };
    let at = Instant::seconds(t);
    let (rm, vm, _) = eph.moon_at(&moon, at).ok_or("the moon gives no place")?;
    let (rp, vp, mp) = eph.body(planet, at).ok_or("the planet gives no place")?;
    let (r, vm) = (sub(rm, rp), sub(vm, vp));
    let big = end_at(planet, eph, Some(1.0), t)
        .ok_or_else(|| format!("{}'s size is not known", eph.name_of(planet)))?;
    let (v, low) = at_way_out(mp, r, v_inf, out)
        .filter(|(_, low)| *low > big.radius)
        .ok_or_else(|| {
            format!(
                "from {} that day the way goes through {}",
                eph.name_of(name),
                eph.name_of(planet)
            )
        })?;
    let _ = low;
    let el = elements_from_state(r, v, mp, t).ok_or("the path round the planet gives no orbit")?;
    let reach = to_reach(&el, mp, big.r_soi, !out)
        .ok_or_else(|| format!("the path never clears {}", eph.name_of(planet)))?;
    let h = hyperbola(sub(v, vm), e, t, out).filter(|h| h.soi_s < reach);
    let edge = h.as_ref().map_or(0, |h| h.soi_s);
    let around = if out {
        (t + edge, t + reach)
    } else {
        (t - reach, t - edge)
    };
    let mut parts = vec![stretch(
        around,
        planet,
        el,
        Some(if out {
            format!(
                "climbing out of {}'s pull from {}",
                eph.name_of(planet),
                eph.name_of(name)
            )
        } else {
            format!(
                "falling in towards {} past {}",
                eph.name_of(name),
                eph.name_of(planet)
            )
        }),
    )];
    let parked = match h {
        Some(h) => {
            let s = stretch(
                span(h.soi_s),
                name,
                h.elements,
                Some(burn_words(&eph.name_of(name), &h, e, out)),
            );
            let p = h.parked;
            if out {
                parts.insert(0, s);
            } else {
                parts.push(s);
            }
            p
        }
        None => e.flat(t),
    };
    Ok((parts, Some(parked)))
}
