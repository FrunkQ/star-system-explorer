//! One craft towing another on a line in empty space: the same string of weights as a line let down into air
//! ([`crate::hang`]), with nothing holding either end and nothing between them but the line.
//!
//! The one that pulls burns away from the one she tows. Slack is taken up with a snatch; under a steady burn the two
//! go together and the line is stretched by its pull; when she stops, the stretch springs back, the line goes slack and
//! what she tows comes on after her until something parts them or they meet. Nothing here says which is the heavier.
//!
//! Frame: x the way she burns, from where she starts, metres, drifting with them both as they were before she did.

use crate::hang::{parts_at, pulls, settles, weight_m, HangSettings, Line};
use crate::kepler::{add, dot, norm, scale, sub, V3};
use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// What is flown.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Tow {
    /// Her push, N, and how long she keeps it up, s.
    pub thrust_n: f64,
    pub burn_s: f64,
    /// Line lying loose between them at the start, m.
    #[serde(default)]
    pub slack_m: f64,
    /// How hard what she tows holds itself back once she has stopped, N.
    #[serde(default)]
    pub brakes_n: f64,
    /// How far off her line of flight what she tows starts, m.
    #[serde(default)]
    pub aside_m: f64,
    /// From where the line is made fast on her, back to the nearest it may come: they have met.
    pub meet_m: f64,
}

/// One moment.
#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
pub struct TowMoment {
    pub after_s: f64,
    /// How fast each goes along x, and how far apart they are, end to end of the line.
    pub ship_m_s: f64,
    pub load_m_s: f64,
    pub apart_m: f64,
    /// How fast they near each other.
    pub closing_m_s: f64,
    /// The line's pull on each.
    pub pull_n: f64,
    pub load_pull_n: f64,
    /// What is felt aboard each, standard gravities.
    pub felt_g: f64,
    pub load_felt_g: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Towed {
    pub moments: Vec<TowMoment>,
    /// The line at each moment, from her to what she tows, m.
    pub shapes: Vec<Vec<V3>>,
    pub parts_at_n: f64,
    /// The hardest it was pulled, and when; the steady pull while she burns.
    pub pull_most_n: f64,
    pub most_after_s: f64,
    pub steady_n: f64,
    /// When the line parted, if it did.
    pub parted_s: Option<f64>,
    /// When it first hung loose after she stopped.
    pub loose_s: Option<f64>,
    /// When and how fast what she tows ran into her, if it did.
    pub met_s: Option<f64>,
    pub met_m_s: Option<f64>,
}

/// The hardest pull is the mean over this long, s: no craft is hurt by less.
const PULL_OVER_S: f64 = 0.01;

/// Fly it for `for_s`, told every `every_s`.
// plumbing: steps two craft and the weights of a line between them by Newton's law; its strength is a block's.
pub fn towed(s: &HangSettings, ship_kg: f64, l: &Line, f: &Tow, for_s: f64, every_s: f64) -> Towed {
    let n = s.tow_pieces.max(2);
    let ds = l.length_m / n as f64;
    let kg = weight_m(l) * ds;
    let parts_at_n = parts_at(l);
    let stiff = parts_at_n / s.stretch_at_break / ds;
    let quick = m::sqrt(stiff / kg);
    // Quick enough for the lightest weight, and for a light craft on a heavy line.
    let least = kg.min(ship_kg).min(l.end_mass_kg);
    let dt = (0.6 / m::sqrt(stiff / least)).min(0.01);
    let slow = 2.0 * s.stretch_damping / (m::PI / 2.0 * quick / n as f64) * stiff;
    let mass = |i: usize| {
        if i == 0 {
            ship_kg + 0.5 * kg
        } else if i == n {
            l.end_mass_kg + 0.5 * kg
        } else {
            kg
        }
    };
    let apart = (l.length_m - f.slack_m).max(f.meet_m);
    let aside = f.aside_m.clamp(-0.99 * apart, 0.99 * apart);
    let back = m::sqrt(apart * apart - aside * aside);
    let mut x: Vec<V3> = (0..=n)
        .map(|i| scale([-back, aside, 0.0], i as f64 / n as f64))
        .collect();
    let mut v = vec![[0.0; 3]; n + 1];
    let mut force = vec![[0.0; 3]; n + 1];
    let mut out = Towed {
        moments: vec![],
        shapes: vec![],
        parts_at_n,
        pull_most_n: 0.0,
        most_after_s: 0.0,
        steady_n: f.thrust_n * l.end_mass_kg / (ship_kg + l.end_mass_kg),
        parted_s: None,
        loose_s: None,
        met_s: None,
        met_m_s: None,
    };
    let steps = m::round(for_s / dt) as usize;
    let told = (m::round(every_s / dt) as usize).max(1);
    // The line's pull on each is read from how its motion changes, which has in it both the line's spring and what its
    // stuff takes out: over a short while for the hardest, and since the last moment for what is told.
    let brief = (m::round(PULL_OVER_S / dt) as usize).max(1);
    let (mut was, mut had) = ([v[0], v[n]], [v[0], v[n]]);
    let (mut gave, mut given) = ([0.0; 2], [0.0; 2]);
    let mut hard = 0.0f64;
    let drawn = |now: V3, then: V3, gave: f64, mass: f64, over_s: f64| {
        let d = scale(sub(now, then), mass);
        norm([d[0] - gave, d[1], d[2]]) / over_s.max(1e-12)
    };
    for i in 0..=steps {
        let t = i as f64 * dt;
        let burns = t < f.burn_s;
        force.fill([0.0; 3]);
        let mut most = 0.0f64;
        if out.parted_s.is_none() {
            for k in 0..n {
                let d = sub(x[k + 1], x[k]);
                let long = norm(d).max(1e-9);
                let p = pulls(stiff, long, ds);
                let e = scale(d, p / long);
                force[k] = add(force[k], e);
                force[k + 1] = sub(force[k + 1], e);
                most = most.max(p);
            }
            if most.max(hard) > parts_at_n {
                out.parted_s = Some(t);
            }
        }
        let to = sub(x[n], x[0]);
        let far = norm(to).max(1e-9);
        // Closer together than the line is long: it hangs loose, whatever still runs up and down it.
        if !burns && far < l.length_m && out.loose_s.is_none() {
            out.loose_s = Some(t);
        }
        let closing = -dot(sub(v[n], v[0]), to) / far;
        // Looked for all the way along this last step, so that two with no size of their own do not pass through each other.
        let go = sub(v[n], v[0]);
        let before = sub(to, scale(go, dt));
        let nears = -dot(before, go);
        let met = nears > 0.0 && {
            let nearest = scale(go, (nears / dot(go, go)).min(dt));
            norm(add(before, nearest)) <= f.meet_m + 1e-6
        };
        if met {
            (out.met_s, out.met_m_s) = (Some(t), Some(nears / norm(before).max(1e-9)));
        }
        if i % told == 0 || met {
            let over_s = if i == 0 {
                1.0
            } else {
                ((i - 1) % told + 1) as f64 * dt
            };
            let a = drawn(v[0], had[0], given[0], mass(0), over_s);
            let b = drawn(v[n], had[1], given[1], mass(n), over_s);
            let feels = |k: usize, end: usize| norm(sub(v[k], had[end])) / over_s / crate::G0;
            let (felt_g, load_felt_g) = (feels(0, 0), feels(n, 1));
            (had, given) = ([v[0], v[n]], [0.0; 2]);
            out.moments.push(TowMoment {
                after_s: t,
                ship_m_s: v[0][0],
                load_m_s: v[n][0],
                apart_m: far,
                closing_m_s: closing,
                pull_n: a,
                load_pull_n: b,
                felt_g,
                load_felt_g,
            });
            let cm = |a: &V3| a.map(|q| m::round(q * 100.0) / 100.0);
            out.shapes.push(x.iter().map(cm).collect());
        }
        if met {
            break;
        }
        let push = if burns {
            [f.thrust_n, 0.0]
        } else {
            [0.0, -f.brakes_n]
        };
        force[0][0] += push[0];
        force[n][0] += push[1];
        for j in 0..2 {
            gave[j] += push[j] * dt;
            given[j] += push[j] * dt;
        }
        for k in 0..=n {
            v[k] = add(v[k], scale(force[k], dt / mass(k)));
        }
        if out.parted_s.is_none() {
            settles(&x, &mut v, ds, slow * dt, |k| 1.0 / mass(k));
        }
        for k in 0..=n {
            x[k] = add(x[k], scale(v[k], dt));
        }
        if (i + 1) % brief == 0 {
            let over_s = brief as f64 * dt;
            hard = drawn(v[0], was[0], gave[0], mass(0), over_s).max(drawn(
                v[n],
                was[1],
                gave[1],
                mass(n),
                over_s,
            ));
            if hard > out.pull_most_n {
                (out.pull_most_n, out.most_after_s) = (hard, t);
            }
            (was, gave) = ([v[0], v[n]], [0.0; 2]);
        }
    }
    out
}

#[cfg(test)]
#[path = "tow_tests.rs"]
mod tests;
