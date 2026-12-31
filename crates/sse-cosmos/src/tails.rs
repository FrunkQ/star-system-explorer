//! Tails and bridges: what a heavy companion pulls out of a disc, and out of
//! its own (track GH, first part of package GH6; History editing design 5A).
//!
//! Toomre and Toomre 1972 (doi:10.1086/151823) showed that tails and bridges
//! are orbits and nothing more: a disc's stars go round in circles until the
//! other galaxy comes past, and then each carries on in the pull of both. A
//! forward pass keeps in step with the stars it pulls and draws long arms;
//! a backward one hardly marks the disc.
//!
//! So a disc is a **sheet**: rings and spokes whose corners each go their own
//! way as one test body in the pull of both galaxies, exactly as a satellite
//! is followed (`infall`). Corners do not pull on each other: this is no
//! particle simulation. The stars and gas between four corners stay between
//! them, so the tail, its thinning and the bridge are the sheet stretching.
//!
//! The companion moves as `infall` already has it, and loses its hold on its
//! stars as `infall` says. Its disc's lean is a keyed draw. Everything here is
//! read from a galaxy already grown and changes nothing in it.

use crate::aftermath::HEAVY_PSI;
use crate::cosmology::Cosmology;
use crate::feed::{state_at, Member};
use crate::galaxy::{Galaxy, GalaxyParams};
use crate::infall::{between, Fate, Host, Motion, OrbitParams, Pass, GYR, SURVIVES};
use crate::remains::{Blob, Component, Satellite};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::{Address, Draws, Seed, Stream};
use std::sync::Arc;

/// Which way an arriving galaxy's disc leans.
const LEAN_STREAM: &str = "cosmos.galaxy.infall_spin.v1";

/// Pack settings (`provides.other.galaxy_tails`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TailParams {
    /// A pass counts where the companion's mass is at least this share of the
    /// host's inside its distance.
    pub heavy: f64,
    /// A sheet's rings, from `inner` to `outer` disc scale lengths, and spokes.
    pub rings: u32,
    pub spokes: u32,
    pub inner: f64,
    pub outer: f64,
    /// A part of the disc is thrown out once it is this many times as far from
    /// its galaxy as it was.
    pub thrown: f64,
    /// A pass that throws out less than this share of a disc's stars leaves
    /// no tail to tell of.
    pub least: f64,
    /// Seconds: one step of the orbits, how long before the pass the sheet
    /// starts, still lying in its disc, and how long it lasts at most after
    /// the last pass.
    pub step_s: f64,
    pub lead_s: f64,
    pub lasts_s: f64,
    /// The sheet ends when more than `loose` of its thrown stars lie in cells
    /// with a side longer than `coarse` of the tail's length.
    pub coarse: f64,
    pub loose: f64,
    /// How near its real path a corner read between two rows stays, kpc.
    pub near_kpc: f64,
    /// The sheet's depth over the disc's scale length.
    pub depth: f64,
    /// Tidal dwarfs: the cold gas's random speed each way, m/s, the least gas
    /// that counts, solar masses, seconds between two looks at the sheet, a
    /// settled clump's size over the size it fell from, and the seconds its
    /// gas takes to fall to 1/e as stars form (2, 4 and 7 Gyr in three real
    /// ones, Kovakkuni et al. 2023, doi:10.1093/mnras/stad2790).
    pub gas_speed_m_s: f64,
    pub dwarf_msun: f64,
    pub look_s: f64,
    pub settles: f64,
    pub uses_gas_s: f64,
}

/// GH6 through the settings door (key `galaxy_tails`, floor base-cosmology).
impl sse_physics::Settings for TailParams {
    const KEY: &'static str = "galaxy_tails";
    fn from_stack(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let v = stack
            .iter()
            .rev()
            .find_map(|p| p.provides.other.get(Self::KEY))
            .ok_or("no pack provides galaxy tail settings")?;
        serde_json::to_value(v)
            .and_then(serde_json::from_value)
            .map_err(|e| format!("galaxy tail settings: {e}"))
    }
}

/// Steps of the orbits between two dates a path may name.
pub(crate) const EVERY: usize = 2;

/// What a heavy member's sheet needs of it beside its orbit.
#[derive(Clone, Debug)]
pub struct Own {
    /// Its own pull as it fell in.
    pub pull: Host,
    /// Which way its disc turns: the axis, right-handed.
    pub spin: [f64; 3],
    pub disc_kpc: f64,
    pub stars_msun: f64,
    pub gas_msun: f64,
    /// Its gas disc's scale over its stars'.
    pub gas_scale: f64,
    /// The share of that gas it still had at dates after, on the galaxy's
    /// clock (AM6).
    pub gas_left: Vec<(f64, f64)>,
}

impl Own {
    /// The gas it still had at a date, solar masses.
    pub fn gas_at(&self, t: f64) -> f64 {
        let k = self.gas_left.partition_point(|x| x.0 <= t);
        self.gas_msun * self.gas_left.get(k.max(1) - 1).map_or(1.0, |x| x.1)
    }
}

impl PartialEq for Own {
    fn eq(&self, o: &Own) -> bool {
        self.spin == o.spin && self.disc_kpc == o.disc_kpc && self.stars_msun == o.stars_msun
    }
}

/// The pull of the host through time, kept with the galaxy it belongs to.
#[derive(Clone, Debug)]
pub struct Pull(pub Arc<Host>);

impl PartialEq for Pull {
    fn eq(&self, o: &Pull) -> bool {
        Arc::ptr_eq(&self.0, &o.0)
    }
}

/// The way an arriving galaxy's disc turns: any way is as likely.
// plumbing: a point drawn evenly on a sphere.
pub fn lean(seed: Seed, member: &Address) -> [f64; 3] {
    let stream = Stream::new(LEAN_STREAM).expect("valid stream");
    let d = Draws::new(seed, member.clone(), stream);
    let z = 2.0 * d.unit(0) - 1.0;
    let r = m::sqrt((1.0 - z * z).max(0.0));
    let a = 2.0 * m::PI * d.unit(1);
    [r * m::cos(a), r * m::sin(a), z]
}

/// Give each member heavy enough to matter its own disc and pull as it fell in.
pub fn with_own(
    sats: &mut [Satellite],
    members: &[Member],
    c: &Cosmology,
    gp: &GalaxyParams,
    op: &OrbitParams,
) {
    for s in sats {
        let same = |m: &&Member| m.progenitor.address == s.from;
        let Some(mb) = members.iter().find(same) else {
            continue;
        };
        if mb.progenitor.psi < HEAVY_PSI {
            continue;
        }
        let Some(fell) = s.fate.track.first().map(|t| t.0) else {
            continue;
        };
        let then = mb.fell();
        let since = mb.galaxy.history.iter().filter(|x| x.date() > then.date());
        let left = |x: &crate::galaxy::GalaxyState| (x.date(), x.gas / then.gas.max(1.0));
        // Its stars as the rest of its story counts them.
        let brought = s.births.iter().map(|b| b.stars).sum::<f64>();
        s.own = Some(Own {
            pull: Host::new(c, gp, &mb.halo, &mb.galaxy, fell, fell, op),
            spin: mb.spin,
            disc_kpc: then.disc_kpc,
            stars_msun: brought * (1.0 - then.bulge / then.stars.max(1.0)).max(0.0),
            gas_msun: then.gas,
            gas_scale: then.gas_scale(gp.structure.gas_scale_factor),
            gas_left: std::iter::once(then).chain(since).map(left).collect(),
        });
    }
}

/// One disc pulled apart.
#[derive(Clone, PartialEq, Debug)]
pub struct Sheet {
    /// The arriving member's own disc, or the host's.
    pub arriving: bool,
    pub spin: [f64; 3],
    /// The orbit's sense against the disc's turning at the pass: +1 forward.
    pub prograde: f64,
    /// When it starts, on the galaxy's clock, and the seconds from one named
    /// date to the next.
    pub from: f64,
    pub tick_s: f64,
    /// How many of those it lasts.
    pub ticks: usize,
    /// Ring edges, kpc: the disc outside the first is all on the sheet.
    pub radii: Vec<f64>,
    pub spokes: usize,
    pub depth_kpc: f64,
    /// Each corner's path, ring by ring: (tick, place and speed).
    pub paths: Vec<Vec<(usize, Motion)>>,
    /// Stars and gas of the whole disc as the sheet starts, solar masses.
    pub disc_msun: [f64; 2],
    /// Stars and gas in one cell of each ring, solar masses.
    pub each: Vec<[f64; 2]>,
    /// Cells thrown out, ring by ring.
    pub thrown: Vec<bool>,
}

/// One heavy companion's close passes and the discs they pulled apart.
#[derive(Clone, PartialEq, Debug)]
pub struct Meeting {
    /// Which of the galaxy's satellites.
    pub with: usize,
    pub sheets: Vec<Sheet>,
}

// plumbing: vectors.
pub(crate) fn add(a: [f64; 3], b: [f64; 3], k: f64) -> [f64; 3] {
    [0, 1, 2].map(|j| a[j] + k * b[j])
}

// plumbing: vectors.
pub(crate) fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

// plumbing: vectors.
pub(crate) fn far(a: [f64; 3], b: [f64; 3]) -> f64 {
    let d = add(a, b, -1.0);
    m::sqrt(dot(d, d))
}

// plumbing: vectors.
pub(crate) fn unit(a: [f64; 3]) -> [f64; 3] {
    let l = m::sqrt(dot(a, a)).max(1.0e-300);
    a.map(|c| c / l)
}

// plumbing: vectors.
pub(crate) fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

/// Share of an exponential disc inside `x` scale lengths.
// plumbing: an exponential's integral.
fn inside(x: f64) -> f64 {
    1.0 - (1.0 + x) * m::exp(-x)
}

/// The two galaxies as a corner of a sheet feels them.
pub(crate) struct Pair<'a> {
    pub host: &'a Host,
    pub own: &'a Own,
    pub fate: &'a Fate,
    pub fell_msun: f64,
}

impl Pair<'_> {
    // plumbing: the host's own pull table, pointed at its middle.
    pub fn to_host(&self, t: f64, x: [f64; 3]) -> [f64; 3] {
        let r = m::sqrt(dot(x, x)).max(1.0e-6);
        let k = self.host.pull_at(t, r).0 / r;
        x.map(|c| -k * c)
    }

    /// The companion's pull `d` from it while it holds `bound` solar masses:
    /// its own as it fell in, cut off where that mass is reached.
    // plumbing: the companion's own pull table, pointed at its middle.
    fn to_own(&self, bound: f64, d: [f64; 3]) -> [f64; 3] {
        let r = m::sqrt(dot(d, d)).max(1.0e-6);
        let k = self.own_pull(bound, r) / r;
        d.map(|c| -k * c)
    }

    // plumbing: its own pull table.
    pub fn own_pull(&self, bound: f64, r: f64) -> f64 {
        let (pull, inside) = self.own.pull.pull_at(0.0, r);
        pull * (bound / inside.max(1.0)).min(1.0)
    }

    /// Where the companion is and what it still holds.
    pub fn companion(&self, t: f64) -> Motion {
        // One still whole is followed up to now; a tick may end a little after.
        let (end, how) = self.fate.ended();
        let t = if how == SURVIVES { t.min(end) } else { t };
        self.fate.motion_at(t).unwrap_or(([0.0; 3], [0.0; 3]))
    }

    pub fn bound(&self, t: f64) -> f64 {
        let (end, how) = self.fate.ended();
        if t >= end && how != SURVIVES {
            0.0
        } else {
            self.fell_msun * self.fate.bound_mass_at(t)
        }
    }

    /// The pull on a corner. The frame is the host's, which itself falls
    /// towards the companion, so the host's own corners feel the difference;
    /// the companion's path is the one `infall` gives it.
    pub fn on(
        &self,
        t: f64,
        (at, bound): ([f64; 3], f64),
        x: [f64; 3],
        arriving: bool,
    ) -> [f64; 3] {
        let a = self.to_host(t, x);
        if bound <= 0.0 {
            return a;
        }
        let a = add(a, self.to_own(bound, add(x, at, -1.0)), 1.0);
        if arriving {
            a
        } else {
            add(a, self.to_own(bound, at.map(|c| -c)), -1.0)
        }
    }
}

/// Rings and spokes on circles, followed until `on_tick` says to stop: every
/// corner at every tick. The disc turns faster
/// inside, so the spokes are set back to stand straight at the pass, where
/// the corners' spacing matters, and not at the start.
// plumbing: the same leapfrog as `infall`, one test body a corner.
fn run(
    p: &Pair,
    tp: &TailParams,
    radii: &[f64],
    (from, pass): (f64, f64),
    arriving: bool,
    mut on_tick: impl FnMut(usize, &[Motion]) -> bool,
) -> Vec<Vec<Motion>> {
    let axis = if arriving {
        p.own.spin
    } else {
        p.host.axis.at(pass)
    };
    let aside = if axis[2].abs() < 0.9 {
        [0.0, 0.0, 1.0]
    } else {
        [1.0, 0.0, 0.0]
    };
    let e1 = unit(cross(aside, axis));
    let e2 = cross(axis, e1);
    let h = tp.step_s / GYR;
    let still = ([0.0; 3], [0.0; 3]);
    let centre = if arriving { p.companion(from) } else { still };
    let held = p.bound(from);
    let mut now: Vec<Motion> = vec![];
    for r in radii {
        let edge = e1.map(|c| c * r);
        let own = if arriving {
            p.to_own(held, edge)
        } else {
            p.to_host(from, edge)
        };
        let turn = m::sqrt(m::sqrt(dot(own, own)) / r);
        for s in 0..tp.spokes {
            let a = 2.0 * m::PI * f64::from(s) / f64::from(tp.spokes) - turn * (pass - from);
            let (c, n) = (m::cos(a), m::sin(a));
            let out = [0, 1, 2].map(|j| c * e1[j] + n * e2[j]);
            let on = [0, 1, 2].map(|j| c * e2[j] - n * e1[j]);
            now.push((add(centre.0, out, *r), add(centre.1, on, turn * r)));
        }
    }
    let seen = |t: f64| (p.companion(t).0, p.bound(t));
    let there = seen(from);
    let mut pull: Vec<_> = now
        .iter()
        .map(|q| p.on(from, there, q.0, arriving))
        .collect();
    let mut at = vec![now.clone()];
    let mut k = 0;
    while on_tick(at.len() - 1, &now) {
        for _ in 0..EVERY {
            k += 1;
            let t = from + h * f64::from(k);
            let there = seen(t);
            for (q, a) in now.iter_mut().zip(&mut pull) {
                q.1 = add(q.1, *a, 0.5 * h);
                q.0 = add(q.0, q.1, h);
                *a = p.on(t, there, q.0, arriving);
                q.1 = add(q.1, *a, 0.5 * h);
            }
        }
        at.push(now.clone());
    }
    at
}

/// A path told in as few rows as keep every tick between them within `near`.
// plumbing: thinning a table.
pub(crate) fn thin(
    at: &[Vec<Motion>],
    corner: usize,
    tick: f64,
    near: f64,
) -> Vec<(usize, Motion)> {
    let row = |k: usize| (tick * k as f64, at[k][corner]);
    let good = |i: usize, j: usize| {
        (i + 1..j).all(|k| far(between(row(i), row(j), tick * k as f64).0, at[k][corner].0) <= near)
    };
    let last = at.len() - 1;
    let mut out = vec![(0, at[0][corner])];
    let mut i = 0;
    while i < last {
        let mut j = i + 1;
        while j < last && good(i, j + 1) {
            j += 1;
        }
        out.push((j, at[j][corner]));
        i = j;
    }
    out
}

/// The discs one satellite's heavy passes pulled apart: each from the first
/// pass that throws enough of it out, and again from a later one once that
/// sheet has ended.
fn meeting(g: &Galaxy, host: &Host, s: &Satellite, own: &Own, tp: &TailParams) -> Vec<Sheet> {
    let p = Pair {
        host,
        own,
        fate: &s.fate,
        fell_msun: s.infall_msun,
    };
    let heavy = |q: &&Pass| !q.disc && q.bound_msun >= tp.heavy * q.host_inside_msun;
    let passes: Vec<&Pass> = s.fate.passes.iter().filter(heavy).collect();
    let mut out = vec![];
    for arriving in [false, true] {
        let mut done = f64::NEG_INFINITY;
        for (i, q) in passes.iter().enumerate() {
            let lead = q.date() - tp.lead_s / GYR;
            if lead < done {
                continue;
            }
            let next = passes.get(i + 1).map(|q| q.date() - tp.lead_s / GYR);
            if let Some(s) = sheet(g, &p, tp, (q, next), arriving) {
                done = s.to();
                out.push(s);
            }
        }
    }
    out
}

/// The sheet of one disc from one pass on, if that pass throws any of it out
/// (before `next`, the lead to the pass after it, if there is one).
// plumbing: lays rings out evenly in the logarithm and keeps count of cells.
fn sheet(
    g: &Galaxy,
    p: &Pair,
    tp: &TailParams,
    (q, next): (&Pass, Option<f64>),
    arriving: bool,
) -> Option<Sheet> {
    let fell = p.fate.track.first()?.0;
    let from = (q.date() - tp.lead_s / GYR).max(fell);
    let then = state_at(g, from);
    let (scale, stars, gas, gas_scale) = if arriving {
        // What it still holds as the sheet starts: the rest are its strands'.
        let (o, kept) = (p.own, p.fate.bound_at(from)?.1);
        (o.disc_kpc, o.stars_msun * kept, o.gas_at(from), o.gas_scale)
    } else {
        let stars = (then.stars - then.bulge).max(0.0);
        (then.disc_kpc, stars, then.gas, p.own.gas_scale)
    };
    if scale <= 0.0 || stars <= 0.0 {
        return None;
    }
    let (rings, spokes) = (tp.rings.max(2) as usize, tp.spokes.max(8) as usize);
    let grow = m::ln(tp.outer / tp.inner) / rings as f64;
    let radii: Vec<f64> = (0..=rings)
        .map(|i| scale * tp.inner * m::exp(grow * i as f64))
        .collect();
    let (ended, how) = p.fate.ended();
    let last_pass = p.fate.passes.last().map_or(q.date(), |l| l.date());
    let known = if how == SURVIVES {
        ended
    } else {
        p.host.last()
    };
    let to = (last_pass + tp.lasts_s / GYR).min(known);
    let tick = tp.step_s * EVERY as f64 / GYR;
    // Up to the first tick at or after a date, so a sheet covers now.
    let ticks = |t: f64| m::ceil((t - from) / tick).max(0.0) as usize;
    let last = ticks(to);
    let turn_back = next.map_or(last, ticks);
    let corners = |cell: usize| {
        let (r, s) = (cell / spokes, cell % spokes);
        let n = (s + 1) % spokes;
        [
            r * spokes + s,
            r * spokes + n,
            (r + 1) * spokes + s,
            (r + 1) * spokes + n,
        ]
    };
    let part = |i: usize, scale: f64| {
        (inside(radii[i + 1] / scale) - inside(radii[i] / scale)) / spokes as f64
    };
    let each: Vec<[f64; 2]> = (0..rings)
        .map(|i| [stars * part(i, scale), gas * part(i, scale * gas_scale)])
        .collect();
    let mut gone = vec![false; radii.len() * spokes];
    let thrown_by = |gone: &[bool]| -> Vec<bool> {
        let out = |cell| corners(cell).iter().filter(|c| gone[**c]).count() >= 2;
        (0..rings * spokes).map(out).collect()
    };
    let enough = |thrown: &[bool]| {
        let out = thrown.iter().enumerate().filter(|c| *c.1);
        out.map(|(c, _)| each[c / spokes][0]).sum::<f64>() >= tp.least * stars
    };
    // Whether its cells no longer tell where the thrown stars are.
    let loose = |thrown: &[bool], at: &[Motion], centre: [f64; 3]| {
        let cells = || (0..rings * spokes).filter(|c| thrown[*c]);
        let reach = cells()
            .flat_map(corners)
            .map(|k| far(at[k].0, centre))
            .fold(0.0, f64::max);
        let (mut all, mut long) = (0.0, 0.0);
        for c in cells() {
            let [a, b, d, e] = corners(c).map(|k| at[k].0);
            let side = far(a, b).max(far(d, e)).max(far(a, d)).max(far(b, e));
            let stars = each[c / spokes][0];
            all += stars;
            if side > tp.coarse * reach {
                long += stars;
            }
        }
        long > tp.loose * all
    };
    let whole = run(p, tp, &radii, (from, q.date()), arriving, |k, at| {
        let t = from + tick * k as f64;
        let here = arriving && t < ended;
        let centre = if here { p.companion(t).0 } else { [0.0; 3] };
        // The frame of a disc whose galaxy is gone is no longer its own.
        if here || !arriving {
            for (c, g) in gone.iter_mut().enumerate() {
                *g = *g || far(at[c].0, centre) > tp.thrown * radii[c / spokes];
            }
        }
        if k >= last {
            return false;
        }
        if t < q.date() {
            return true;
        }
        let thrown = thrown_by(&gone);
        if k >= turn_back && !enough(&thrown) {
            return false;
        }
        !loose(&thrown, at, centre)
    });
    let thrown = thrown_by(&gone);
    if whole.len() < 2 || !enough(&thrown) {
        return None;
    }
    let first = thrown.iter().position(|t| *t)? / spokes;
    Some(Sheet {
        arriving,
        spin: if arriving {
            p.own.spin
        } else {
            p.host.axis.at(q.date())
        },
        prograde: if arriving {
            let (x, v) = p.companion(q.date());
            dot(unit(cross(x, v)), p.own.spin)
        } else {
            q.prograde
        },
        from,
        tick_s: tp.step_s * EVERY as f64,
        ticks: whole.len() - 1,
        paths: (first * spokes..radii.len() * spokes)
            .map(|c| thin(&whole, c, tick, tp.near_kpc))
            .collect(),
        radii: radii[first..].to_vec(),
        spokes,
        depth_kpc: tp.depth * scale,
        disc_msun: [stars, gas],
        each: each[first..].to_vec(),
        thrown: thrown[first * spokes..].to_vec(),
    })
}

/// Where an arriving galaxy's stars are to be drawn at a date, as shares of
/// all it brought. With the sheet's own they add up to one.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Shared {
    pub t: f64,
    /// Still in its body, beside the sheet.
    pub body: f64,
    /// Of the stars on the strands the sheet stands in for, the part it does
    /// not hold (over those strands' own).
    pub strands: f64,
    /// In the host's count since the merger but really on the sheet: these
    /// come off the host.
    pub host: f64,
}

impl Sheet {
    /// All its stars and gas, solar masses.
    pub fn holds(&self) -> [f64; 2] {
        let k = self.spokes as f64;
        [0, 1].map(|j| k * self.each.iter().map(|e| e[j]).sum::<f64>())
    }

    /// The strands an arriving galaxy's sheet stands in for: those that left
    /// it since the sheet began.
    pub fn stands_for(&self, c: &Component) -> Vec<usize> {
        let (from, to) = (c.since(self.from), c.since(self.to()));
        let on = |b: &crate::remains::Batch| b.ends_s > from && b.starts_s < to;
        let all = c.batches.iter().enumerate();
        all.filter(|(_, b)| on(b)).map(|(i, _)| i).collect()
    }

    /// The shares at `n` + 1 even dates while the sheet lasts, for an
    /// arriving galaxy that brought `stars` solar masses.
    // plumbing: a budget added up.
    pub fn shares(&self, s: &Satellite, c: Option<&Component>, n: usize) -> Vec<Shared> {
        let stars = s.births.iter().map(|b| b.stars).sum::<f64>().max(1.0e-300);
        let sheet = self.holds()[0] / stars;
        let mine = c.map_or(vec![], |c| self.stands_for(c));
        let (ended, how) = s.fate.ended();
        let span = self.to() - self.from;
        let row = |k: usize| {
            let t = self.from + span * k as f64 / n as f64;
            let out = |only: bool| -> f64 {
                let on = c.iter().flat_map(|c| {
                    let each = c.batches.iter().enumerate();
                    each.filter(|(i, _)| !only || mine.contains(i))
                        .map(|(_, b)| b.out_by(c.since(t)))
                });
                on.sum::<f64>() / stars
            };
            let (all, these) = (out(false), out(true));
            let taken = sheet.min(these);
            let whole = t < ended || how == SURVIVES;
            let left = (1.0 - all).max(0.0) - (sheet - taken);
            Shared {
                t,
                body: if whole { left.max(0.0) } else { 0.0 },
                strands: if these > 0.0 {
                    1.0 - taken / these
                } else {
                    1.0
                },
                host: if whole { 0.0 } else { sheet - taken },
            }
        };
        (0..=n).map(row).collect()
    }

    /// The cells thrown out and still far out at `t`, as soft blobs for a
    /// small picture: `bridge` towards the other galaxy, `tail` elsewhere.
    // plumbing: a flat patch's own mean and covariance.
    pub fn blobs(&self, s: &Satellite, t: f64) -> Vec<Blob> {
        let tick = ((t - self.from) * GYR / self.tick_s).clamp(0.0, self.ticks as f64);
        // One still whole when its follow ends is still there at that date.
        let (end, how) = s.fate.ended();
        let still = t < end || how == SURVIVES;
        let other = s.fate.motion_at(t).filter(|_| still);
        let there = other.map(|o| o.0);
        let (centre, other) = match there {
            Some(x) if self.arriving => (x, Some([0.0; 3])),
            _ => ([0.0; 3], there),
        };
        let mut out = vec![];
        for spoke in 0..self.spokes {
            for ring in 0..self.each.len() {
                if !self.thrown[ring * self.spokes + spoke] {
                    continue;
                }
                let n = (spoke + 1) % self.spokes;
                let ends = [(ring, spoke), (ring, n), (ring + 1, spoke), (ring + 1, n)];
                let x = ends.map(|(r, s)| self.corner(r * self.spokes + s, tick));
                let at = [0, 1, 2].map(|j| x.iter().map(|x| x[j]).sum::<f64>() / 4.0);
                if far(at, centre) < self.radii[ring] {
                    continue;
                }
                // An even patch spreads a third of what its corners do.
                let axes = [(0, 0), (1, 1), (2, 2), (0, 1), (0, 2), (1, 2)];
                let cov = axes.map(|(p, q)| {
                    let wide = x.iter().map(|x| (x[p] - at[p]) * (x[q] - at[q]));
                    let deep = if p == q {
                        self.depth_kpc * self.depth_kpc
                    } else {
                        0.0
                    };
                    wide.sum::<f64>() / 12.0 + deep
                });
                let bridge = other.is_some_and(|o| {
                    let (to, on) = (add(o, centre, -1.0), add(at, centre, -1.0));
                    let along = dot(unit(to), on);
                    along > 0.8 * far(at, centre) && along < far(o, centre)
                });
                out.push(Blob {
                    component: 0,
                    kind: if bridge { "bridge" } else { "tail" },
                    at,
                    cov,
                    stars: self.each[ring][0],
                    strand: Some(spoke),
                    along: 0.0,
                });
            }
        }
        out
    }

    /// When it ends, on the galaxy's clock.
    pub fn to(&self) -> f64 {
        self.from + self.tick_s * self.ticks as f64 / GYR
    }

    /// Where a corner is `tick` ticks (whole or not) after the start.
    pub fn corner(&self, c: usize, tick: f64) -> [f64; 3] {
        self.corner_motion(c, tick).0
    }

    /// And how fast it goes there, kpc a billion years.
    pub fn corner_motion(&self, c: usize, tick: f64) -> Motion {
        let p = &self.paths[c];
        let i = p
            .partition_point(|r| r.0 as f64 <= tick)
            .clamp(1, p.len() - 1);
        let h = self.tick_s / GYR;
        let row = |r: &(usize, Motion)| (h * r.0 as f64, r.1);
        between(row(&p[i - 1]), row(&p[i]), h * tick)
    }

    /// Stars thrown out, solar masses.
    pub fn thrown_msun(&self) -> f64 {
        let cells = self.thrown.iter().enumerate().filter(|c| *c.1);
        cells.map(|(c, _)| self.each[c / self.spokes][0]).sum()
    }
}

/// Every heavy companion's meeting with a galaxy grown with its remains, or
/// (`at`) those whose sheets are still there then, on the galaxy's clock.
///
/// The host has one disc: where two companions pulled it at once the sheet of
/// the one that threw out more stands for both.
pub fn meetings(g: &Galaxy, tp: &TailParams, at: Option<f64>) -> Vec<Meeting> {
    let Some(a) = &g.assembled else {
        return vec![];
    };
    let Some(host) = &a.pull else {
        return vec![];
    };
    let live = |s: &Satellite| {
        let last = s.fate.passes.last().map(|q| q.date());
        at.is_none_or(|at| last.is_some_and(|l| l + tp.lasts_s / GYR >= at))
    };
    let mut out: Vec<Meeting> = a
        .satellites
        .iter()
        .enumerate()
        .filter(|(_, s)| live(s))
        .filter_map(|(with, s)| {
            let sheets = meeting(g, &host.0, s, s.own.as_ref()?, tp);
            Some(Meeting { with, sheets })
        })
        .collect();
    let hosts = out.iter().flat_map(|mt| &mt.sheets).filter(|s| !s.arriving);
    let mut hosts: Vec<_> = hosts.map(|s| (s.thrown_msun(), s.from, s.to())).collect();
    hosts.order_by(|a, b| b.0.total_cmp(&a.0));
    let mut kept: Vec<(f64, f64, f64)> = vec![];
    for h in hosts {
        if kept.iter().all(|k| h.2 <= k.1 || h.1 >= k.2) {
            kept.push(h);
        }
    }
    for mt in &mut out {
        mt.sheets.retain(|s| {
            // The last step stands for the one it ends in: a galaxy followed
            // to today shows today's tails, whichever way a date is rounded.
            let last = s.to() + s.tick_s / GYR;
            let there = at.is_none_or(|at| s.from <= at && at <= last);
            there && (s.arriving || kept.contains(&(s.thrown_msun(), s.from, s.to())))
        });
    }
    out.retain(|mt| !mt.sheets.is_empty());
    out
}
