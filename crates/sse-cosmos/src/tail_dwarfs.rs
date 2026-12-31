//! Tidal dwarfs: small galaxies made of the gas in a tail (track GH, second
//! part of package GH6; galaxy histories design 7.7).
//!
//! Gas thrown out of a disc piles up towards a tail's far end (Duc et
//! al. 2004, doi:10.1051/0004-6361:20041410). Where enough of it lies together,
//! its own pull beats everything that would part it:
//!
//! ```text
//! the gas's own stirring, its turning and its spreading   under what would leave it
//! the pull of either galaxy across it                      under its own at its edge
//! ```
//!
//! (both read off `sse.planet.escape_velocity`; how a galaxy's pull changes
//! across the clump is the slope of the pull `infall` has already worked out,
//! dark matter and all). Gas that runs into gas stops and shines the energy
//! away, so only its spreading and turning count against it, never its
//! coming together//!
//! and if that lasts as long as the gas needs to fall together, it is a small
//! galaxy with no dark matter of its own. From then on it is one more body in
//! the pull of both galaxies, until a pass brings it so near one of them that
//! it is pulled apart.
//!
//! What this makes of galaxies like those of a published set of collisions is in
//! `tail_dwarfs_tests`. There is no gate for forward passes, for gas-rich discs or for near-equal
//! pairs: those are the ones whose tails are long, cold and heavy enough
//! (Bournaud and Duc 2006, doi:10.1051/0004-6361:20065248).

use crate::galaxy::Galaxy;
use crate::infall::{kms, Motion, GYR, SURVIVES};
use crate::tails::{add, cross, dot, far, thin, Meeting, Pair, Sheet, TailParams, EVERY};
use sse_core::math as m;
use sse_core::order::Order as _;

/// Steps of a core's path in one of a sheet's ticks.
const FINE: u32 = 2;

/// One tidal dwarf.
#[derive(Clone, PartialEq, Debug)]
pub struct Dwarf {
    /// When its gas has fallen together, on the galaxy's clock.
    pub born: f64,
    /// Its last date, and whether it was pulled apart then (or is still whole
    /// now).
    pub to: f64,
    pub torn: bool,
    /// Gas and the disc's old stars it formed with, solar masses.
    pub gas_msun: f64,
    pub stars_msun: f64,
    /// How far its gas reaches once it has fallen together, kpc.
    pub settled_kpc: f64,
    /// The sheet's cells it formed from and the shares of each one's stars
    /// and gas it took.
    pub takes: Vec<(usize, [f64; 2])>,
    /// (date, place and speed) from its birth on.
    pub path: Vec<(f64, Motion)>,
}

/// The laws that hold a clump together, and the units they are read in.
struct Laws {
    escape: sse_physics::Law,
    wander: sse_physics::Law,
    sun: f64,
    kpc: f64,
}

impl Laws {
    fn held() -> Laws {
        let law = |id: &str| sse_physics::law(id).unwrap_or_else(|e| panic!("{e}"));
        Laws {
            escape: law("sse.planet.escape_velocity"),
            wander: law("sse.galaxy.disc_random_speed"),
            sun: sse_physics::constant_or_base("M_sun").expect("the sheet has M_sun"),
            kpc: 1.0e3 * sse_core::sheet::PC,
        }
    }

    /// The square of the speed that leaves the edge of `msun` within `r` kpc,
    /// (kpc/Gyr)².
    fn escape2(&self, msun: f64, r: f64) -> f64 {
        let v = self.escape.run1(&[msun * self.sun, r * self.kpc]);
        // plumbing: m/s to kpc/Gyr.
        let v = v.map_or(0.0, |v| v * 1.0e-3 * kms());
        v * v
    }

    /// How long `msun` spread over a ball of `r` kpc takes to fall together,
    /// Gyr: π/2 √(R³ / 2GM), so π/2 R over the speed that leaves its edge.
    fn fall(&self, msun: f64, r: f64) -> f64 {
        let v = self.escape.run1(&[msun * self.sun, r * self.kpc]);
        // plumbing: m/s to kpc/Gyr.
        0.5 * m::PI * r / v.map_or(0.0, |v| v * 1.0e-3 * kms())
    }

    /// The square of a ring's stars' own wandering, every way, (kpc/Gyr)².
    fn wander2(&self, s: &Sheet, ring: usize) -> f64 {
        let area = m::PI * (s.radii[ring + 1] * s.radii[ring + 1] - s.radii[ring] * s.radii[ring]);
        let msun = s.spokes as f64 * (s.each[ring][0] + s.each[ring][1]);
        let on_each = msun * self.sun / (area * self.kpc * self.kpc);
        let v = self.wander.run1(&[on_each, s.depth_kpc * self.kpc]);
        // plumbing: m/s to kpc/Gyr.
        let v = v.map_or(f64::INFINITY, |v| v * 1.0e-3 * kms());
        // In and out; round and up are each less, about half as much together.
        2.0 * v * v
    }
}

/// What a dwarf is made of.
struct Made {
    gas: f64,
    stars: f64,
    settled_kpc: f64,
    takes: Vec<(usize, [f64; 2])>,
}

/// A sample of the sheet: a quarter of a cell's gas and stars.
#[derive(Clone, Copy)]
struct Bit {
    cell: usize,
    at: Motion,
    gas: f64,
    stars: f64,
}

/// Gas around one middle that its own pull holds.
#[derive(Clone)]
struct Clump {
    gas: f64,
    /// With the stars among it.
    all_in: f64,
    reach: f64,
    bits: Vec<usize>,
}

/// Four samples a thrown cell, placed so that they spread as an even patch
/// does (Gauss's two points a side).
// plumbing: a quadrature.
fn bits(s: &Sheet, tick: f64, taken: &[bool]) -> Vec<Bit> {
    let near = 0.5 * (1.0 - 1.0 / m::sqrt(3.0));
    let mut out = vec![];
    for (cell, thrown) in s.thrown.iter().enumerate() {
        let (ring, spoke) = (cell / s.spokes, cell % s.spokes);
        let n = (spoke + 1) % s.spokes;
        let ends = [(ring, spoke), (ring, n), (ring + 1, spoke), (ring + 1, n)];
        if !thrown {
            continue;
        }
        let ends = ends.map(|(r, c)| s.corner_motion(r * s.spokes + c, tick));
        for q in 0..4 {
            if taken[4 * cell + q] {
                continue;
            }
            let (a, b) = (
                if q % 2 == 0 { near } else { 1.0 - near },
                if q / 2 == 0 { near } else { 1.0 - near },
            );
            let w = [(1.0 - a) * (1.0 - b), a * (1.0 - b), (1.0 - a) * b, a * b];
            let mix = |f: fn(&Motion) -> [f64; 3]| {
                let sum = |x, (e, w): (&Motion, &f64)| add(x, f(e), *w);
                ends.iter().zip(&w).fold([0.0; 3], sum)
            };
            out.push(Bit {
                cell: 4 * cell + q,
                at: (mix(|e| e.0), mix(|e| e.1)),
                gas: 0.25 * s.each[ring][1],
                stars: 0.25 * s.each[ring][0],
            });
        }
    }
    out
}

/// How a galaxy's pull changes away from it `d` kpc out, per Gyr²: what is
/// farther falls less, and that draws a clump out.
// plumbing: the slope of a table.
fn stretch(pull: impl Fn(f64) -> f64, d: f64) -> f64 {
    let step = 0.05 * d;
    ((pull(d - step) - pull(d + step)) / (2.0 * step)).max(0.0)
}

/// The most gas around `middle` that holds together where the galaxies draw
/// it out at `stretch` and the nearer one's middle is `clear` kpc off, if any
/// does. What reaches round a galaxy's middle is that galaxy.
// plumbing: sums over samples; the law is `Laws`'.
fn clump(
    l: &Laws,
    all: &[Bit],
    middle: [f64; 3],
    (clear, stretch): (f64, f64),
    tp: &TailParams,
) -> Option<Clump> {
    // The gas's own stirring, every way.
    let stir = tp.gas_speed_m_s * 1.0e-3 * kms();
    let stir = 3.0 * stir * stir;
    // How far out all of it together could hold: nothing beyond is asked.
    let whole = all.iter().map(|b| b.gas + b.stars).sum::<f64>();
    let mut most = 1.0;
    while 0.5 * l.escape2(whole, most) > stretch * most * most && most < 1.0e3 {
        most *= 1.5;
    }
    let most = most.min(clear);
    let mut near: Vec<(f64, usize)> = all
        .iter()
        .enumerate()
        .map(|(i, b)| (far(b.at.0, middle), i))
        .filter(|b| b.0 <= most)
        .collect();
    near.order_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
    let (mut gas, mut all_in, mut x, mut v) = (0.0, 0.0, [0.0; 3], [0.0; 3]);
    // Their turning and spread about `middle`, moved to their own middle below.
    let (mut l0, mut w0) = ([0.0; 3], 0.0);
    let (mut best, mut tried) = (None, 0.0);
    for (k, (r, i)) in near.iter().enumerate() {
        let b = &all[*i];
        gas += b.gas;
        // The stars among it pull on it too, though they pass through.
        all_in += b.gas + b.stars;
        let from = add(b.at.0, middle, -1.0);
        x = add(x, from, b.gas);
        v = add(v, b.at.1, b.gas);
        l0 = add(l0, cross(from, b.at.1), b.gas);
        w0 += b.gas * dot(from, from);
        // Four samples are the least that tell a size; then every tenth more.
        if k < 3 || gas < tp.dwarf_msun || gas < 1.1 * tried {
            continue;
        }
        tried = gas;
        let leaves = l.escape2(all_in, *r);
        let bound = 0.6 * leaves;
        if stir >= bound || 0.5 * leaves <= stretch * r * r {
            continue;
        }
        let (xc, vc) = (x.map(|c| c / gas), v.map(|c| c / gas));
        let turn = add(l0.map(|c| c / gas), cross(xc, vc), -1.0);
        let wide = (w0 / gas - dot(xc, xc)).max(1.0e-12);
        let still = stir + dot(turn, turn) / wide;
        if still >= bound {
            continue;
        }
        let xc = add(xc, middle, 1.0);
        let out = near[..=k].iter().map(|(_, i)| {
            let b = &all[*i];
            let (x, v) = (add(b.at.0, xc, -1.0), add(b.at.1, vc, -1.0));
            let away = dot(x, v).max(0.0);
            b.gas / gas * away * away / dot(x, x).max(1.0e-12)
        });
        // An even ball is held while its motion is under 3/5 G M / R.
        if still + out.sum::<f64>() < bound {
            best = Some((k, gas, all_in, *r));
        }
    }
    best.map(|(k, gas, all_in, reach)| Clump {
        gas,
        all_in,
        reach,
        bits: near[..=k].iter().map(|n| n.1).collect(),
    })
}

/// The companion's middle at every tick of a sheet. Once it has come apart
/// its middle still goes on: what is left there is that galaxy's own core.
// plumbing: `tails`'s own leapfrog.
fn cores(p: &Pair, s: &Sheet) -> Vec<[f64; 3]> {
    let (ended, how) = p.fate.ended();
    let ended = if how == SURVIVES {
        f64::INFINITY
    } else {
        ended
    };
    let h = s.tick_s / GYR / f64::from(FINE);
    let mut q = p.companion(s.from);
    let mut out = vec![q.0];
    for k in 1..=s.ticks {
        let t = s.from + s.tick_s / GYR * k as f64;
        if t < ended {
            q = p.companion(t);
        } else {
            for _ in 0..FINE {
                q.1 = add(q.1, p.to_host(t, q.0), 0.5 * h);
                q.0 = add(q.0, q.1, h);
                q.1 = add(q.1, p.to_host(t, q.0), 0.5 * h);
            }
        }
        out.push(q.0);
    }
    out
}

/// The dwarfs that form in one sheet of a meeting, first to form first.
pub fn dwarfs(g: &Galaxy, mt: &Meeting, s: &Sheet, tp: &TailParams) -> Vec<Dwarf> {
    let Some(a) = &g.assembled else {
        return vec![];
    };
    let sat = &a.satellites[mt.with];
    let (Some(host), Some(own)) = (&a.pull, &sat.own) else {
        return vec![];
    };
    let p = Pair {
        host: &host.0,
        own,
        fate: &sat.fate,
        fell_msun: sat.infall_msun,
    };
    let laws = Laws::held();
    let wander: Vec<f64> = (0..s.each.len()).map(|r| laws.wander2(s, r)).collect();
    let tick = s.tick_s / GYR;
    let every = ((tp.look_s / s.tick_s) as usize).max(1);
    let mut taken = vec![false; 4 * s.thrown.len()];
    let cores = cores(&p, s);
    // How much of its fall each cell's middle has done.
    let mut fallen = vec![0.0; s.thrown.len()];
    let mut out = vec![];
    for k in (0..=s.ticks).step_by(every) {
        let t = s.from + tick * k as f64;
        let all = bits(s, k as f64, &taken);
        let (there, bound) = (p.companion(t).0, p.bound(t));
        let mut ripe: Vec<(usize, Clump)> = vec![];
        for (c, done) in fallen.iter_mut().enumerate() {
            let mine: Vec<&Bit> = all.iter().filter(|b| b.cell / 4 == c).collect();
            let share = 1.0 / mine.len().max(1) as f64;
            let middle = mine.iter().fold([0.0; 3], |x, b| add(x, b.at.0, share));
            // One that lies within either disc is no galaxy of its own.
            let edge = s.radii[s.radii.len() - 1];
            let (d, e) = (far(middle, [0.0; 3]), far(middle, there));
            let near = d.min(far(middle, cores[k]));
            let clear = near > edge;
            let mut draw = stretch(|r| p.host.pull_at(t, r).0, d);
            if bound > 0.0 {
                draw += stretch(|r| p.own_pull(bound, r), e);
            }
            let found = (clear && !mine.is_empty())
                .then(|| clump(&laws, &all, middle, (near, draw), tp))
                .flatten();
            let Some(q) = found else {
                *done = 0.0;
                continue;
            };
            let fall = laws.fall(q.all_in, q.reach);
            *done += every as f64 * tick / fall;
            if *done >= 1.0 {
                ripe.push((c, q));
            }
        }
        ripe.order_by(|a, b| b.1.gas.total_cmp(&a.1.gas).then(a.0.cmp(&b.0)));
        for (_, q) in ripe {
            if q.bits.iter().any(|i| taken[all[*i].cell]) {
                continue;
            }
            let (mut x, mut v) = ([0.0; 3], [0.0; 3]);
            for i in &q.bits {
                let b = &all[*i];
                (x, v) = (add(x, b.at.0, b.gas / q.gas), add(v, b.at.1, b.gas / q.gas));
            }
            // Stars run through each other: it keeps those slow enough.
            let slow = 0.6 * laws.escape2(q.all_in, q.reach);
            let mut takes: Vec<(usize, [f64; 2])> = vec![];
            let mut stars = 0.0;
            for i in &q.bits {
                let b = &all[*i];
                let cell = b.cell / 4;
                let by = add(b.at.1, v, -1.0);
                let kept = dot(by, by) + wander[cell / s.spokes] < slow;
                let took = [if kept { 0.25 } else { 0.0 }, 0.25];
                stars += 4.0 * took[0] * b.stars;
                match takes.iter_mut().find(|c| c.0 == cell) {
                    Some(c) => c.1 = [0, 1].map(|j| c.1[j] + took[j]),
                    None => takes.push((cell, took)),
                }
            }
            takes.order_by_key(|c| c.0);
            let made = Made {
                gas: q.gas,
                stars,
                settled_kpc: tp.settles * q.reach,
                takes,
            };
            // One pulled apart before it has settled was never a galaxy.
            if let Some(d) = follow(&p, &laws, tp, s.arriving, (t, (x, v)), made) {
                for i in &q.bits {
                    taken[all[*i].cell] = true;
                }
                out.push(d);
            }
        }
    }
    out
}

/// A clump as it falls together, on its own from there: one test body in the
/// pull of both galaxies, as the sheet's corners are.
// plumbing: `tails`'s own leapfrog, and its table of rows.
fn follow(
    p: &Pair,
    l: &Laws,
    tp: &TailParams,
    arriving: bool,
    (born, at): (f64, Motion),
    made: Made,
) -> Option<Dwarf> {
    let h = tp.step_s / GYR;
    let end = p.host.last();
    let holds = made.settled_kpc;
    let own = 0.5 * l.escape2(made.gas + made.stars, holds);
    // Going round a galaxy draws it out too, as the turning frame does.
    let whole = |t: f64, (x, v): Motion| {
        let (c, bound) = (p.companion(t), p.bound(t));
        let round = |x: [f64; 3], v: [f64; 3]| {
            let (l, r2) = (cross(x, v), dot(x, x).max(1.0e-12));
            dot(l, l) / (r2 * r2)
        };
        let mut draw = stretch(|r| p.host.pull_at(t, r).0, far(x, [0.0; 3])) + round(x, v);
        if bound > 0.0 {
            // Whichever galaxy draws it out harder.
            let (x, v) = (add(x, c.0, -1.0), add(v, c.1, -1.0));
            let there = stretch(|r| p.own_pull(bound, r), far(x, [0.0; 3])) + round(x, v);
            draw = draw.max(there);
        }
        own > draw * holds * holds
    };
    let seen = |t: f64| (p.companion(t).0, p.bound(t));
    let mut q = at;
    let mut a = p.on(born, seen(born), q.0, arriving);
    let mut rows = vec![vec![q]];
    let (mut k, mut t) = (0, born);
    if !whole(t, q) {
        return None;
    }
    let mut torn = false;
    while !torn && t < end {
        for _ in 0..EVERY {
            k += 1;
            t = born + h * f64::from(k);
            q.1 = add(q.1, a, 0.5 * h);
            q.0 = add(q.0, q.1, h);
            a = p.on(t, seen(t), q.0, arriving);
            q.1 = add(q.1, a, 0.5 * h);
        }
        rows.push(vec![q]);
        torn = !whole(t, q);
    }
    let tick = h * EVERY as f64;
    if rows.len() < 2 {
        return None;
    }
    let path = thin(&rows, 0, tick, tp.near_kpc);
    Some(Dwarf {
        born,
        to: t,
        torn,
        gas_msun: made.gas,
        stars_msun: made.stars,
        settled_kpc: holds,
        takes: made.takes,
        path: path
            .into_iter()
            .map(|(k, q)| (born + tick * k as f64, q))
            .collect(),
    })
}
