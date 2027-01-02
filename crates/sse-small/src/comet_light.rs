//! A comet's light (track SB5): its coma and its tails as soft clouds of
//! light, each worked out from the chain (comet.rs), for a renderer to draw
//! as it is told.
//!
//! Dust: what left the body in each stretch of its past, sorted by size. A
//! grain leaves at the speed the gas gave it and then falls round the star
//! as its light lets it (Finson and Probstein 1968), so the coma, the tail,
//! its fan and its curve are one sum and nobody says what a tail looks like.
//! Gas: the pieces that shine, spreading from the body as they live and die
//! (Haser 1957). Ions: swept off along the star's wind as the moving comet
//! meets it.
//!
//! What is Rust here is the cutting up into clouds and the walk of each
//! grain forward in time; every law is a block.

use crate::comet::{held, told, Activity, Waking};
use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// Sizes the dust is sorted into, and stretches of its past: enough that the
/// clouds run into each other.
const SIZES: usize = 11;
const AGES: usize = 20;
const GAS_AGES: usize = 7;
const ION_AGES: usize = 8;
/// Steps of a grain's walk.
const STEPS: usize = 48;
/// Steps round an orbit, for what it loses each time.
const ROUND: usize = 48;

/// Where the body is and how it goes, from its star: metres, metres a second.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct State {
    pub r: [f64; 3],
    pub v: [f64; 3],
}

/// One soft cloud of light.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Puff {
    /// `dust`, or what glows: a radical or an ion by its id.
    pub of: String,
    /// Its middle from the body, metres.
    pub at_m: [f64; 3],
    /// How it spreads about its middle: covariance xx yy zz xy xz yz, m².
    pub spread_m2: [f64; 6],
    /// Dust: candela each way for a lux of starlight at the body. What
    /// glows: watts of its own light, all ways together.
    pub light: f64,
}

/// A comet as it is to be drawn.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct CometLight {
    pub activity: Activity,
    /// The bands each thing that glows does so in: nm, and the share of its light.
    pub glow_nm: std::collections::BTreeMap<String, Vec<[f64; 2]>>,
    pub puffs: Vec<Puff>,
}

/// What one time round costs it.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Loss {
    pub gas_kg: f64,
    pub dust_kg: f64,
    /// How deep a layer that is over the whole body, metres.
    pub layer_m: f64,
}

// plumbing: vectors.
fn add(a: [f64; 3], b: [f64; 3], k: f64) -> [f64; 3] {
    [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]]
}
// plumbing: vectors.
fn size(a: [f64; 3]) -> f64 {
    m::sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])
}
/// A cloud stretched along each of `along` (whole lengths, taken to run into
/// the next one) and round by `round` (one sigma).
// plumbing: adds up covariances.
fn spread(along: &[[f64; 3]], round: f64) -> [f64; 6] {
    let mut c = [0.0; 6];
    for d in along {
        for (k, (i, j)) in [(0, 0), (1, 1), (2, 2), (0, 1), (0, 2), (1, 2)]
            .into_iter()
            .enumerate()
        {
            c[k] += d[i] * d[j] / 6.0;
        }
    }
    for x in &mut c[..3] {
        *x += round * round;
    }
    c
}

/// Where something at `s` comes to after `t` seconds under a pull of `k`/d².
// plumbing: steps forward in time (leapfrog).
fn fall(s: State, k: f64, t: f64) -> [f64; 3] {
    let h = t / STEPS as f64;
    let pull = |r: [f64; 3]| {
        let d = size(r).max(1.0);
        -k / (d * d * d)
    };
    let (mut r, mut v) = (s.r, s.v);
    for _ in 0..STEPS {
        v = add(v, r, 0.5 * h * pull(r));
        r = add(r, v, h);
        v = add(v, r, 0.5 * h * pull(r));
    }
    r
}

/// The ages the tail is cut at, seconds, newest first: crowded near the
/// body, where the dust is thick.
// plumbing: where to cut.
pub fn ages_s(w: &Waking) -> Vec<f64> {
    let oldest = w.s.tail_age_days * w.s.day_s;
    (0..=AGES)
        .map(|i| {
            let x = i as f64 / AGES as f64;
            oldest * x * x * x
        })
        .collect()
}

/// The comet's light. `past` is where the body was at each of [`ages_s`]
/// before now, now first.
// plumbing: cuts the past and the sizes up, and hands each piece to its blocks.
pub fn light(w: &Waking, past: &[State]) -> CometLight {
    let (s, ages) = (w.s, ages_s(w));
    let au = |x: &State| size(x.r) / s.au_m;
    let mut out = CometLight {
        activity: past.first().map(|x| w.at(au(x))).unwrap_or_default(),
        glow_nm: Default::default(),
        puffs: vec![],
    };
    if past.len() != ages.len() {
        return out;
    }
    let did: Vec<Activity> = past.iter().map(|x| w.at(au(x))).collect();
    dust(w, past, &ages, &did, &mut out.puffs);
    if out.activity.active {
        gas(w, &mut out);
        ions(w, past[0], &mut out);
    }
    out.puffs.retain(|p| p.light > 0.0);
    out
}

// plumbing: see `light`.
fn dust(w: &Waking, past: &[State], ages: &[f64], did: &[Activity], out: &mut Vec<Puff>) {
    let s = w.s;
    let largest = did.iter().map(|a| a.largest_grain_m).fold(0.0, f64::max);
    if largest <= s.smallest_grain_m {
        return;
    }
    let (push, pull) = (
        held("sse.dust.radiation_beta"),
        held("sse.comet.grain_pull"),
    );
    let (flung, face, shine) = (
        held("sse.comet.grain_speed"),
        held("sse.comet.dust_face"),
        held("sse.comet.dust_shine"),
    );
    let star_kg = w.host.mass_msun * s.m_sun_kg;
    // Sizes go up by even steps of ratio to where starlight no longer moves
    // them in the time; what is larger still goes with the last.
    let coarse = largest.min(3e-4);
    let step = m::ln(coarse / s.smallest_grain_m) / SIZES as f64;
    let edge = |i: usize| s.smallest_grain_m * m::exp(step * i as f64);
    // Where grains of each edge size that left at each edge age are now,
    // from the body.
    let places: Vec<Vec<[f64; 3]>> = (0..=SIZES)
        .map(|i| {
            let b = told(
                &push,
                &[
                    w.light_w(),
                    star_kg,
                    edge(i),
                    s.grain_density_kg_m3,
                    s.grain_push,
                ],
            );
            let k = told(&pull, &[star_kg, b]);
            let free = told(&pull, &[star_kg, 0.0]);
            (ages.iter().zip(past))
                .map(|(t, x)| add(fall(*x, k, *t), fall(*x, free, *t), -1.0))
                .collect()
        })
        .collect();
    let here = size(past[0].r);
    for j in 0..ages.len() - 1 {
        let (a, b) = (&did[j], &did[j + 1]);
        let rate = 0.5 * (a.dust_kg_s + b.dust_kg_s);
        let top = 0.5 * (a.largest_grain_m + b.largest_grain_m);
        if rate <= 0.0 || top <= s.smallest_grain_m {
            continue;
        }
        let when = if a.active { a } else { b };
        let (dt, age) = (ages[j + 1] - ages[j], 0.5 * (ages[j] + ages[j + 1]));
        for i in 0..SIZES {
            let (lo, hi) = (edge(i), if i + 1 == SIZES { top } else { edge(i + 1) });
            if lo >= top {
                continue;
            }
            let p = [
                places[i][j],
                places[i + 1][j],
                places[i][j + 1],
                places[i + 1][j + 1],
            ];
            let at = [0, 1, 2].map(|c| 0.25 * (p[0][c] + p[1][c] + p[2][c] + p[3][c]));
            let older = add(add(p[2], p[3], 1.0), add(p[0], p[1], 1.0), -1.0).map(|x| 0.5 * x);
            let finer = add(add(p[0], p[2], 1.0), add(p[1], p[3], 1.0), -1.0).map(|x| 0.5 * x);
            let speed = told(
                &flung,
                &[
                    when.gas_kg_s,
                    when.gas_speed_m_s,
                    w.n.is("body.mass"),
                    w.n.is("body.radius"),
                    s.grain_density_kg_m3,
                    m::sqrt(edge(i) * edge(i + 1)),
                ],
            );
            let area = rate
                * dt
                * told(
                    &face,
                    &[
                        lo,
                        hi.min(top),
                        s.smallest_grain_m,
                        top,
                        s.grain_density_kg_m3,
                    ],
                );
            // Starlight where the grain is, over starlight at the body.
            let lit = here / size(add(past[0].r, at, 1.0)).max(1.0);
            out.push(Puff {
                of: "dust".into(),
                at_m: at,
                spread_m2: spread(&[older, finer], speed * age / m::sqrt(3.0)),
                light: told(&shine, &[area, s.grain_albedo]) * lit * lit,
            });
        }
    }
}

/// What shines in these bands altogether, W, and the share in each (nm, share).
// plumbing: adds up a table.
fn bands(glow: &[[f64; 2]]) -> (f64, Vec<[f64; 2]>) {
    let all: f64 = glow.iter().map(|b| b[1]).sum();
    (
        all,
        glow.iter()
            .map(|b| [b[0], b[1] / all.max(1e-300)])
            .collect(),
    )
}

/// Seconds at 1 AU as seconds here, by the block that says how long gas lasts.
fn lasts(w: &Waking, a: &Activity, at_1au_s: f64) -> f64 {
    told(
        &w.laws.reach,
        &[a.gas_speed_m_s, at_1au_s, a.r_au * w.s.au_m, w.light_w()],
    )
}

// plumbing: cuts the gas up by age; each piece a round cloud as wide as it has gone.
fn gas(w: &Waking, out: &mut CometLight) {
    let (s, a) = (w.s, out.activity.clone());
    let (left, glow) = (held("sse.comet.still_shining"), held("sse.comet.gas_shine"));
    for r in &s.radicals {
        let Some(from) = a.volatiles.iter().find(|v| v.id == r.of) else {
            continue;
        };
        let made = from.production_per_s * r.per_molecule;
        let (wait, last) = (lasts(w, &a, r.made_after_s), lasts(w, &a, r.lasts_s));
        let (glow_w, bands) = bands(&r.glow);
        out.glow_nm.insert(r.id.clone(), bands);
        let cut = |i: usize| {
            let x = i as f64 / GAS_AGES as f64;
            5.0 * last * x * x * x
        };
        for i in 0..GAS_AGES {
            let (t0, t1) = (cut(i), cut(i + 1));
            let t = 0.5 * (t0 + t1);
            let n = told(&left, &[made, t, wait, last]) * (t1 - t0);
            out.puffs.push(Puff {
                of: r.id.clone(),
                at_m: [0.0; 3],
                spread_m2: spread(&[], a.gas_speed_m_s * t / m::sqrt(3.0)),
                light: told(&glow, &[n, glow_w, a.r_au * s.au_m, w.light_w()]),
            });
        }
    }
}

// plumbing: cuts the ions up by age along the way the wind meets the moving comet.
fn ions(w: &Waking, now: State, out: &mut CometLight) {
    let (s, a) = (w.s, out.activity.clone());
    if a.ion_speed_km_s <= 0.0 {
        return;
    }
    let (left, glow) = (held("sse.comet.still_shining"), held("sse.comet.gas_shine"));
    let away = now.r.map(|x| x / size(now.r).max(1.0));
    let wind = add(away.map(|x| x * a.wind_km_s * 1000.0), now.v, -1.0);
    let way = wind.map(|x| x / size(wind).max(1e-9));
    let last = lasts(w, &a, s.ion_lasts_s);
    let cut = |i: usize| {
        let x = i as f64 / ION_AGES as f64;
        3.0 * last * x * x
    };
    for (v, set) in a.volatiles.iter().zip(
        a.volatiles
            .iter()
            .filter_map(|v| s.volatiles.iter().find(|x| x.id == v.id)),
    ) {
        let (glow_w, bands) = bands(&set.ion.glow);
        if glow_w <= 0.0 {
            continue;
        }
        out.glow_nm.insert(set.ion.id.clone(), bands);
        let made = v.production_per_s * set.ion.per_s_at_1au * set.lifetime_s_at_1au;
        for i in 0..ION_AGES {
            let (t0, t1) = (cut(i), cut(i + 1));
            let (t, speed) = (0.5 * (t0 + t1), a.ion_speed_km_s * 1000.0);
            let n = told(&left, &[made, t, 0.0, last]) * (t1 - t0);
            let half = a.ion_half_width_km * 1000.0 + s.ion_spread * speed * t;
            let run = way.map(|x| x * speed * (t1 - t0));
            out.puffs.push(Puff {
                of: set.ion.id.clone(),
                at_m: way.map(|x| x * speed * t),
                spread_m2: spread(&[run], 0.5 * half),
                light: told(&glow, &[n, glow_w, a.r_au * s.au_m, w.light_w()]),
            });
        }
    }
}

/// What the body loses in one time round an orbit of `a_au` and `e`.
// plumbing: adds up even steps of angle; equal areas in equal times say how long each takes.
pub fn round_once(w: &Waking, a_au: f64, e: f64) -> Option<Loss> {
    let (s, n) = (w.s, w.n);
    if !(a_au > 0.0 && (0.0..1.0).contains(&e)) {
        return None;
    }
    let period = sse_physics::run(
        "sse.orbit.period",
        &[a_au * s.au_m, w.host.mass_msun * s.m_sun_kg],
    )
    .ok()?
    .first()
    .copied()?;
    let (mut gas_kg, mut dust_kg) = (0.0, 0.0);
    let p = a_au * (1.0 - e * e);
    for i in 0..ROUND / 2 {
        let nu = m::PI * (i as f64 + 0.5) / (ROUND / 2) as f64;
        let r = p / (1.0 + e * m::cos(nu));
        // The share of the year this step takes, for both halves of the orbit.
        let year = r * r / (a_au * a_au * m::sqrt(1.0 - e * e)) / (ROUND / 2) as f64;
        let did = w.at(r);
        if did.active {
            gas_kg += did.gas_kg_s * year * period;
            dust_kg += did.dust_kg_s * year * period;
        }
    }
    let area = n.surface_m2();
    let dense = n.is("body.mass") / (area * n.is("body.radius") / 3.0);
    Some(Loss {
        gas_kg,
        dust_kg,
        layer_m: (gas_kg + dust_kg) / (area * dense),
    })
}
