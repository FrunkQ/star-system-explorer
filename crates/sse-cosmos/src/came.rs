//! GH7: a companion on the orbit it is known to have come in on. Some are
//! long gone, and only the way their stars go round tells of it; some are
//! still to be seen, and their path is whichever one brought them there.

use crate::haloes::{Came, Seen, Told};
use crate::infall::{follow, kms, Body, Host, OrbitParams};
use crate::tails::{add, cross, dot, unit};
use sse_core::math as m;

/// A plane to go round in: two arrows across each other in it, the second
/// ahead of the first the way things go round.
struct Plane([[f64; 3]; 2]);

impl Plane {
    // plumbing: a point on a circle.
    fn at(&self, angle: f64) -> [f64; 3] {
        let (s, c) = (m::sin(angle), m::cos(angle));
        [0, 1, 2].map(|j| c * self.0[0][j] + s * self.0[1][j])
    }
}

// plumbing: Pythagoras.
fn size(a: [f64; 3]) -> f64 {
    m::sqrt(dot(a, a))
}

/// The body in this plane at `angle`, as far out as it was: `speed` over the
/// circle's there, and turning by `round` of what a circle of its energy
/// does.
// plumbing: that circle found by halving, and speeds by Pythagoras.
fn set_off(mut b: Body, pot: &Host, on: &Plane, angle: f64, swift: f64, round: f64) -> Body {
    let (t, r) = (b.t_infall_gyr, size(b.pos_kpc));
    let here = pot.at(t, r);
    let speed = swift * m::sqrt(r * here.pull);
    let energy = 0.5 * speed * speed + here.phi;
    let (mut lo, mut hi) = (1.0e-3 * r, 20.0 * r);
    for _ in 0..50 {
        let mid = 0.5 * (lo + hi);
        let c = pot.at(t, mid);
        if 0.5 * mid * c.pull + c.phi < energy {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    let circle = m::sqrt(lo * pot.at(t, lo).pull) * lo;
    let side = (round * circle / r).min(speed);
    let inward = m::sqrt((speed * speed - side * side).max(0.0));
    let (n, along) = (on.at(angle), on.at(angle + 0.5 * m::PI));
    b.pos_kpc = n.map(|x| x * r);
    b.vel_kpc_gyr = [0, 1, 2].map(|j| side * along[j] - inward * n[j]);
    b
}

/// How it was drawn: its speed over a circle's, how round, and two angles
/// that say where from.
// plumbing: `set_off` the other way round.
fn as_drawn(b: &Body, pot: &Host) -> ([f64; 2], [f64; 2]) {
    let (x, v) = (b.pos_kpc, b.vel_kpc_gyr);
    let (t, r, speed) = (b.t_infall_gyr, size(x), size(v));
    let swift = speed / m::sqrt(r * pot.at(t, r).pull);
    let turn = size(cross(x, v));
    let (mut lo, mut hi) = (0.0, 1.0);
    let flat = Plane([[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]]);
    for _ in 0..40 {
        let mid = 0.5 * (lo + hi);
        let c = set_off(b.clone(), pot, &flat, 0.0, swift, mid);
        if size(cross(c.pos_kpc, c.vel_kpc_gyr)) < turn {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    ([swift, lo], [m::atan2(x[1], x[0]), m::atan2(x[2], x[0])])
}

/// The body on the orbit it is known by. `sun` is which way the Sun lies
/// from the middle today, and `now` when today is.
pub fn came(b: Body, w: &Came, pot: &Host, (sun, now): (f64, f64), op: &OrbitParams) -> Body {
    match w {
        Came::Told(w) => told(b, w, pot),
        Came::Seen(w) => seen(b, w, pot, (sun, now), op),
    }
}

// plumbing: angles to directions.
fn told(b: Body, w: &Told, pot: &Host) -> Body {
    let ([swift, round], [toward, from]) = as_drawn(&b, pot);
    let lean = w.lean_deg * m::PI / 180.0;
    let (sl, cl) = (m::sin(lean), m::cos(lean));
    let (st, ct) = (m::sin(toward), m::cos(toward));
    let on = Plane([[-st, ct, 0.0], [-cl * ct, -cl * st, sl]]);
    let (swift, round) = (w.swift.unwrap_or(swift), w.round.unwrap_or(round));
    set_off(b, pot, &on, from, swift, round)
}

/// Where a companion ends up, in the plane it goes round in: how far out, and
/// its speeds outward and round.
struct Ends([f64; 3]);

impl Ends {
    // plumbing: arrows to lengths.
    fn of(x: [f64; 3], v: [f64; 3]) -> Ends {
        let r = size(x).max(1.0e-9);
        Ends([r, dot(x, v) / r, size(cross(x, v)) / r])
    }

    /// How far one is from another, over the place and speed looked for.
    // plumbing: Pythagoras.
    fn off(&self, want: &Ends) -> f64 {
        let ([r, u, s], [r0, u0, s0]) = (self.0, want.0);
        let place = (r - r0) / r0;
        let (du, ds) = (u - u0, s - s0);
        m::sqrt(place * place + (du * du + ds * ds) / (u0 * u0 + s0 * s0))
    }

    /// The same, for the orbit it is on and not where on it: its energy and
    /// its turning.
    // plumbing: Pythagoras.
    fn orbit_off(&self, want: &Ends, phi: impl Fn(f64) -> f64) -> f64 {
        let energy = |e: &Ends| 0.5 * (e.0[1] * e.0[1] + e.0[2] * e.0[2]) + phi(e.0[0]);
        let (l, l0) = (self.0[0] * self.0[2], want.0[0] * want.0[2]);
        let v2 = want.0[1] * want.0[1] + want.0[2] * want.0[2];
        let (e, l) = ((energy(self) - energy(want)) / v2, (l - l0) / l0);
        m::sqrt(e * e + l * l)
    }
}

/// How fast (over a circle's speed) and how round a living companion can have
/// come in: a halo's companions are seen to (Benson 2005). Looked over in
/// `LOOKS` steps each way.
const SWIFT: [f64; 2] = [0.6, 1.6];
const ROUND: [f64; 2] = [0.05, 0.95];
const LOOKS: usize = 12;
/// A first try this near is not looked past.
const NEAR: f64 = 0.15;

/// The best of a square of points about `at`, `n` steps of `by` each way.
// plumbing: looks at each.
fn best_of(
    best: &mut (f64, [f64; 2]),
    at: [f64; 2],
    by: [f64; 2],
    n: i32,
    off: &dyn Fn([f64; 2]) -> f64,
) {
    for i in -n..=n {
        for j in -n..=n {
            let x = [
                at[0] + f64::from(i) * by[0],
                (at[1] + f64::from(j) * by[1]).clamp(0.0, 1.0),
            ];
            let d = off(x);
            if d < best.0 {
                *best = (d, x);
            }
        }
    }
}

/// Close in on the best from where it stands, in ever smaller steps.
// plumbing: pattern search.
fn close_in(
    best: &mut (f64, [f64; 2]),
    mut by: [f64; 2],
    rounds: usize,
    off: &dyn Fn([f64; 2]) -> f64,
) {
    for _ in 0..rounds {
        let was = best.0;
        let at = best.1;
        best_of(best, at, by, 1, off);
        if best.0 == was {
            by = by.map(|x| 0.5 * x);
        }
    }
}

/// The path that brings it to where it is seen. Its plane is known, for
/// nothing here pulls it out of that; so what is looked for is how fast and
/// how round it came in, with everything that slowed it and stripped it on
/// the way, and then where on the halo's edge.
// plumbing: first the orbit it is on now, then where on it.
fn seen(b: Body, w: &Seen, pot: &Host, (sun, now): (f64, f64), op: &OrbitParams) -> Body {
    // From the Sun's axes to the disc's: x runs from the Sun to the middle,
    // and the disc turns the other way round seen from the north.
    let (s, c) = (m::sin(sun), m::cos(sun));
    let axes = [[-c, -s, 0.0], [-s, c, 0.0], [0.0, 0.0, -1.0]];
    let here = |a: [f64; 3]| (0..3).fold([0.0; 3], |sum, k| add(sum, axes[k], a[k]));
    let (x, v) = (here(w.at_kpc), here(w.moves_kms).map(|x| x * kms()));
    let want = Ends::of(x, v);
    let on = Plane([unit(x), unit(cross(cross(x, v), x))]);
    let fate = |[swift, round]: [f64; 2]| {
        let f = follow(
            pot,
            &set_off(b.clone(), pot, &on, 0.0, swift, round),
            now,
            op,
        );
        (f.merged_gyr.is_none()).then_some((f.pos_kpc, f.vel_kpc_gyr))
    };
    let on_orbit = |e: &Ends| e.orbit_off(&want, |r| pot.at(now, r).phi);
    let orbit = |at| fate(at).map_or(f64::INFINITY, |(x, v)| on_orbit(&Ends::of(x, v)));
    let place = |at| fate(at).map_or(f64::INFINITY, |(x, v)| Ends::of(x, v).off(&want));
    let by = [SWIFT, ROUND].map(|[lo, hi]| (hi - lo) / (LOOKS - 1) as f64);
    let mut best = (f64::INFINITY, w.try_first.unwrap_or([1.0, 0.5]));
    if w.try_first.is_some() {
        let at = best.1;
        best_of(&mut best, at, by.map(|x| 0.1 * x), 2, &place);
        close_in(&mut best, by.map(|x| 0.05 * x), 10, &place);
    }
    if best.0 > NEAR {
        // One look tells both how near it ends and how near its orbit is.
        let mut round_it = (f64::INFINITY, best.1);
        for i in 0..LOOKS {
            for j in 0..LOOKS {
                let at = [SWIFT[0] + i as f64 * by[0], ROUND[0] + j as f64 * by[1]];
                let Some((x, v)) = fate(at) else { continue };
                let e = Ends::of(x, v);
                let (p, o) = (e.off(&want), on_orbit(&e));
                if p < best.0 {
                    best = (p, at);
                }
                if o < round_it.0 {
                    round_it = (o, at);
                }
            }
        }
        close_in(&mut best, by.map(|x| 0.5 * x), 14, &place);
        close_in(&mut round_it, by.map(|x| 0.5 * x), 8, &orbit);
        let mut other = (f64::INFINITY, round_it.1);
        best_of(&mut other, round_it.1, by.map(|x| 0.2 * x), 5, &place);
        close_in(&mut other, by.map(|x| 0.1 * x), 12, &place);
        if other.0 < best.0 {
            best = other;
        }
    }
    let [swift, round] = best.1;
    // It ends as far round from where it is seen as it should start further on.
    let at = fate([swift, round]).map_or(x, |f| f.0);
    let ahead = m::atan2(dot(at, on.0[1]), dot(at, on.0[0]));
    set_off(b, pot, &on, -ahead, swift, round)
}
