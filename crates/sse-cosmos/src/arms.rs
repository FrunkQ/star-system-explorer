//! A galaxy's spiral arms (GA1), worked out from its own disc: how many, how
//! tightly they wind, how strong they are, and none at all in a disc with no
//! cold gas or whose stars rush about too fast.
//!
//! The disc is read where its own pull is strongest, 2.2 scale lengths out
//! (Freeman 1970), every half Gyr of its life:
//!
//! ```text
//! rotation curve, surface density   -> number of arms and pitch   sse.galaxy.arm_pattern
//! thin and thick disc heights       -> the stars' random speeds   sse.galaxy.disc_random_speed
//! stars, gas and their speeds       -> how steady the disc is     sse.galaxy.disc_stability
//! that, new stars and cold gas      -> how strong the arms are    sse.galaxy.arm_contrast
//! ```
//!
//! A companion's close pass raises two arms more (GE3b), whatever the disc
//! would make by itself:
//!
//! ```text
//! its mass, distance, speed and way round -> the push it gives     sse.galaxy.pass_impulse
//! that and the turns since                -> two arms, winding up  sse.galaxy.pass_arms
//! ```
//!
//! The rings give the shape of the gas over the disc and the galaxy gives how
//! much of it there is: the rings keep a gas budget of their own
//! that never hears of a galaxy's gas being stripped or used up (fudge row
//! GA1-ring-gas).

use crate::cosmology::Cosmology;
use crate::envelope::GalaxyEnvelope;
use crate::galaxy::GalaxyState;
use crate::haloes::Halo;
use crate::structure::{Structure, StructureParams};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_physics::Law;
use std::sync::OnceLock;

/// Where the arms are read, in disc scale lengths: a disc's own pull on its
/// rotation peaks there (Freeman 1970, doi:10.1086/150474).
const AT_SCALE_LENGTHS: f64 = 2.2;
/// How often the disc is read, Gyr, and how long its arms take to follow it.
pub(crate) const STEP: f64 = 0.5;

/// What a galaxy's arms are read from: its disc every half Gyr as it grew, and
/// the halo it grew in. The rotation curve at each reading is worked out the
/// first time arms are asked for, since most galaxies are never asked.
#[derive(Clone, PartialEq, Debug)]
pub struct Growth {
    cosmology: Cosmology,
    structure: StructureParams,
    halo: Halo,
    /// The disc at each reading, and the stars that mergers had stirred into a
    /// thick disc by then (solar masses; none known with no merger tree).
    discs: Vec<(GalaxyState, Option<f64>)>,
    turning: OnceLock<Vec<Turning>>,
}

/// Where the arms are read (kpc), the speed of a circular orbit there (km/s)
/// and its log slope.
type Turning = (f64, f64, f64);

/// How fine a pass's arms are kept: this many dates over their life.
const PASS_DATES: usize = 96;
/// Raised arms with less contrast than this are not kept.
const LEAST_RAISED: f64 = 1.0e-3;
/// How often the arms' turning is written out while a pass's arms are up, Gyr.
const FINE: f64 = 0.05;
/// The most passes whose arms are told apart at one time.
const PASSES: usize = 3;

impl Growth {
    pub(crate) fn new(
        cosmology: &Cosmology,
        structure: &StructureParams,
        halo: &Halo,
        discs: Vec<(GalaxyState, Option<f64>)>,
    ) -> Growth {
        Growth {
            cosmology: cosmology.clone(),
            structure: structure.clone(),
            halo: halo.clone(),
            discs,
            turning: OnceLock::new(),
        }
    }

    // plumbing: a slope taken by finite difference on the kept rotation curve.
    fn turning(&self) -> &[Turning] {
        const NEAR: f64 = 1.05;
        self.turning.get_or_init(|| {
            self.discs
                .iter()
                .map(|(g, _)| {
                    let shape = Structure::new(
                        &self.cosmology,
                        &self.structure,
                        &|z| self.halo.mass_at(z),
                        g,
                        1.0 / (1.0 + g.z),
                    );
                    let r = AT_SCALE_LENGTHS * g.disc_kpc;
                    let v = |r: f64| shape.speeds(r).total;
                    let slope = m::ln(v(r * NEAR) / v(r / NEAR)) / (2.0 * m::ln(NEAR));
                    (r, v(r), slope)
                })
                .collect()
        })
    }

    /// The disc at reading `i`: its scale length (kpc), the galaxy's mass
    /// inside `scales` of them (solar masses), and the place its arms are
    /// read, the speed there (metres, metres a second) and its log slope.
    // plumbing: the mass that holds the kept rotation curve, v² r / G.
    fn seen_by_a_pass(&self, i: usize, scales: f64) -> Option<(f64, f64, Turning)> {
        let (g, _) = self.discs.get(i)?;
        let (r, v, slope) = *self.turning().get(i)?;
        if r <= 0.0 || v <= 0.0 {
            return None;
        }
        let shape = Structure::new(
            &self.cosmology,
            &self.structure,
            &|z| self.halo.mass_at(z),
            g,
            1.0 / (1.0 + g.z),
        );
        let edge = scales * g.disc_kpc;
        let v_edge = shape.speeds(edge).total;
        let kpc_m = 1000.0 * sse_core::sheet::PC;
        Some((
            g.disc_kpc,
            v_edge * v_edge * edge / crate::galaxy::G_KPC,
            (r * kpc_m, v * 1000.0, slope),
        ))
    }

    /// The same galaxy with its gas gone and no stars being born.
    #[cfg(test)]
    pub(crate) fn dry(&self) -> Growth {
        let mut g = self.clone();
        for (s, _) in g.discs.iter_mut() {
            (s.gas, s.sfr) = (0.0, 0.0);
        }
        g.turning = OnceLock::new();
        g
    }
}

/// The arms at one time.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Arms {
    /// How many, at least two.
    pub count: u32,
    /// Tangent of the pitch angle.
    pub tan_pitch: f64,
    /// Gas and star formation go as 1 + contrast x cos(phase): 0 is a smooth disc.
    pub contrast: f64,
    /// How far they have fallen behind the disc's turning, radians: arms a
    /// pass raised turn more slowly than the stars.
    pub behind: f64,
}

const NONE: Arms = Arms {
    count: 2,
    tan_pitch: 1.0,
    contrast: 0.0,
    behind: 0.0,
};

/// One reading of the disc: its time (Gyr), how fast it turns then (radians
/// per Gyr), how far the arms have turned by then, and the arms it makes.
type Reading = (f64, f64, f64, Arms);

/// A galaxy's arms through its life. Over the half Gyr after each reading the
/// arms go from the last one's to its own: arms take about that long to grow
/// (Fujii et al. 2011 find 0.4 Gyr), and so nothing that happens to a galaxy
/// reaches back before its own time. They turn with the disc where it is read.
#[derive(Clone, PartialEq, Debug)]
pub struct ArmHistory(Vec<Reading>, Vec<Raised>);

/// The two arms one pass raised: when it was (Gyr), how long they are followed
/// for, their contrast and pitch at even steps of that time, and how fast they
/// turn (radians a Gyr).
#[derive(Clone, PartialEq, Debug)]
struct Raised {
    t: f64,
    lasts: f64,
    at: Vec<(f64, f64)>,
    rate: f64,
}

impl Raised {
    // plumbing: read between two kept dates.
    fn arms(&self, t: f64) -> Arms {
        let x = (t - self.t) / self.lasts * (self.at.len() - 1) as f64;
        if !(x > 0.0 && x < (self.at.len() - 1) as f64) {
            return NONE;
        }
        let i = m::floor(x) as usize;
        let (a, b, w) = (self.at[i], self.at[i + 1], x - i as f64);
        Arms {
            count: 2,
            contrast: a.0 + (b.0 - a.0) * w,
            tan_pitch: a.1 + (b.1 - a.1) * w,
            behind: 0.0,
        }
    }
}

impl ArmHistory {
    /// One more reading, `arms` in a disc that turns as `place` says.
    fn read(&mut self, t: f64, place: Turning, arms: Arms) {
        let turned = if self.0.is_empty() {
            0.0
        } else {
            self.turned(t)
        };
        // plumbing: km/s per kpc to radians per Gyr; a galaxy that has no disc
        // yet has nothing to turn.
        let turning = if place.0 > 0.0 {
            place.1 / place.0 * 1.022_712
        } else {
            0.0
        };
        self.0.push((t, turning, turned, arms));
    }

    /// Which reading is the last by `t`.
    fn reading(&self, t: f64) -> usize {
        self.0.partition_point(|x| x.0 <= t).max(1) - 1
    }

    /// The reading before the last one, the last one, and how long ago that was.
    fn last(&self, t: f64) -> (&Reading, &Reading, f64) {
        let i = self.reading(t);
        (
            &self.0[i.max(1) - 1],
            &self.0[i],
            (t - self.0[i].0).max(0.0),
        )
    }

    /// The sets of arms at `t` and how much each counts: the disc's own two,
    /// then the strongest that passes raised. Between the arms of a disc
    /// there can be nothing, never less, so together they add one at most.
    pub fn around(&self, t: f64) -> [(f64, Arms); 2 + PASSES] {
        let (a, b, since) = self.last(t);
        let w = (since / STEP).min(1.0);
        let mut out = [(1.0, NONE); 2 + PASSES];
        (out[0], out[1]) = ((1.0 - w, a.3), (w, b.3));
        if self.1.is_empty() {
            return out;
        }
        for r in &self.1 {
            let mut one = r.arms(t);
            if one.contrast > 0.0 {
                one.behind = self.turned(t) - self.turned(r.t) - r.rate * (t - r.t);
            }
            for kept in out[2..].iter_mut() {
                if one.contrast > kept.1.contrast {
                    std::mem::swap(&mut one, &mut kept.1);
                }
            }
        }
        let all: f64 = out.iter().map(|(w, a)| w * a.contrast).sum();
        if all > 1.0 {
            out.iter_mut().for_each(|x| x.0 /= all);
        }
        out
    }

    /// How far the arms have turned by `t`, radians.
    pub fn turned(&self, t: f64) -> f64 {
        let (a, b, since) = self.last(t);
        // The turning, too, goes evenly from one reading's to the next's.
        let ramp = since.min(STEP);
        b.2 + a.1 * since + (b.1 - a.1) * (0.5 * ramp * ramp / STEP + since - ramp)
    }

    /// How the arms turn as a shape, for a picture to turn with: at each date
    /// (Gyr) up to `now`, how far they have still to go to where they are now
    /// (radians, so less than nothing before it) and how fast they turn then
    /// (radians a Gyr). Between two rows the speed changes evenly. With no
    /// arms, or only the disc's own, that is the disc's turning; while a
    /// pass's arms are the stronger, theirs.
    // plumbing: the sets' own rates, averaged by the squares of their contrasts.
    pub fn turns(&self, now: &crate::galaxy::GalaxyState) -> Vec<[f64; 3]> {
        let now = now.t_gyr;
        let first = self.0[0].0;
        let mut dates: Vec<f64> = self.0.iter().map(|x| x.0).filter(|t| *t < now).collect();
        if !self.1.is_empty() {
            let n = m::floor((now - first) / FINE) as i64;
            dates.extend((1..=n).map(|i| first + i as f64 * FINE));
            dates.order_by(f64::total_cmp);
            dates.dedup_by(|a, b| (*a - *b).abs() < 1.0e-6);
            dates.retain(|t| *t < now - 1.0e-6);
        }
        dates.push(now);
        let speed = |t: f64| {
            let (a, b, since) = self.last(t);
            let disc = a.1 + (b.1 - a.1) * (since / STEP).min(1.0);
            let own = self.own(t).contrast;
            let (mut all, mut slower) = (own * own, 0.0);
            for r in &self.1 {
                let c = r.arms(t).contrast;
                all += c * c;
                slower += c * c * (disc - r.rate);
            }
            disc - if all > 0.0 { slower / all } else { 0.0 }
        };
        let mut rows: Vec<[f64; 3]> = dates.iter().map(|t| [*t, 0.0, speed(*t)]).collect();
        for i in (1..rows.len()).rev() {
            let (a, b) = (rows[i - 1], rows[i]);
            rows[i - 1][1] = b[1] - 0.5 * (a[2] + b[2]) * (b[0] - a[0]);
        }
        rows
    }

    /// The most the arms add to the mean at `t`, as a share of it.
    pub fn contrast(&self, t: f64) -> f64 {
        self.around(t).iter().map(|(w, a)| w * a.contrast).sum()
    }

    // plumbing: two readings of one disc shown as one set.
    fn joined((wa, a): (f64, Arms), (wb, b): (f64, Arms)) -> Arms {
        let (ca, cb) = (wa * a.contrast, wb * b.contrast);
        Arms {
            contrast: ca + cb,
            ..if ca >= cb { a } else { b }
        }
    }

    /// The disc's own arms at `t`.
    fn own(&self, t: f64) -> Arms {
        let sets = self.around(t);
        Self::joined(sets[0], sets[1])
    }

    /// The sets to draw at `t`, each with its own contrast: the disc's own
    /// (the stronger of its two readings, for both), then each set a pass
    /// raised, the strongest first. Sets under `least` are left out.
    pub fn sets(&self, t: f64, least: f64) -> Vec<Arms> {
        let around = self.around(t);
        let own = Self::joined(around[0], around[1]);
        let raised = around[2..].iter().map(|(w, a)| Arms {
            contrast: w * a.contrast,
            ..*a
        });
        [own]
            .into_iter()
            .chain(raised)
            .filter(|a| a.contrast >= least)
            .collect()
    }

    /// The arms that show at `t`: the strongest of the sets, with the
    /// contrast of all together.
    pub fn at(&self, t: f64) -> Arms {
        let sets = self.around(t);
        let mut most = sets[0];
        for s in &sets[1..] {
            if s.0 * s.1.contrast > most.0 * most.1.contrast {
                most = *s;
            }
        }
        Arms {
            contrast: self.contrast(t),
            ..most.1
        }
    }
}

struct Laws {
    pattern: Law,
    speed: Law,
    stability: Law,
    contrast: Law,
}

fn run<const N: usize>(l: &Law, x: &[f64]) -> [f64; N] {
    let mut out = [0.0; N];
    l.run_into(x, &mut out).unwrap_or_else(|e| panic!("{e}"));
    out
}

impl GalaxyEnvelope<'_> {
    /// The galaxy's arms through its life, worked out once.
    pub fn arm_history(&self) -> &ArmHistory {
        self.arms.get_or_init(|| self.work_out_arms())
    }

    fn work_out_arms(&self) -> ArmHistory {
        let strength = self.params.arm_scale;
        let growth = match &self.galaxy.growth {
            Some(g) if strength > 0.0 && !g.discs.is_empty() => g,
            _ => return ArmHistory(vec![(0.0, 0.0, 0.0, NONE)], vec![]),
        };
        let law = |id: &str| sse_physics::law(id).unwrap_or_else(|e| panic!("{e}"));
        let laws = Laws {
            pattern: law("sse.galaxy.arm_pattern"),
            speed: law("sse.galaxy.disc_random_speed"),
            stability: law("sse.galaxy.disc_stability"),
            contrast: law("sse.galaxy.arm_contrast"),
        };
        let mut out = ArmHistory(vec![], vec![]);
        for ((g, heated), place) in growth.discs.iter().zip(growth.turning()) {
            let t = g.t_gyr;
            let a = self.arms_of(&laws, g, *heated, *place);
            let contrast = (a.contrast * strength).min(1.0);
            out.read(t, *place, Arms { contrast, ..a });
        }
        out.1 = self.raised(&out, growth, strength);
        out
    }

    /// The arms its companions' passes raised, one set a closest approach.
    fn raised(&self, read: &ArmHistory, growth: &Growth, strength: f64) -> Vec<Raised> {
        let Some(a) = &self.galaxy.assembled else {
            return vec![];
        };
        let law = |id: &str| sse_physics::law(id).unwrap_or_else(|e| panic!("{e}"));
        let (impulse, arms) = (law("sse.galaxy.pass_impulse"), law("sse.galaxy.pass_arms"));
        let pattern = law("sse.galaxy.arm_pattern");
        let sun = sse_physics::constant_or_base("M_sun").expect("the sheet has M_sun");
        let kpc = 1000.0 * sse_core::sheet::PC;
        let gyr = 1.0e9 * sse_core::sheet::YR_JULIAN;
        let set = |id: &str, k: &str| sse_physics::setting(id, k).unwrap_or_else(|e| panic!("{e}"));
        let edge = set("sse.galaxy.pass_impulse", "disc_edge");
        // Followed until six foldings down, e^-6, from the peak.
        let turns = set("sse.galaxy.pass_arms", "turns_to_peak")
            + 6.0 * set("sse.galaxy.pass_arms", "turns_to_fade");
        let mut out = vec![];
        for p in a.satellites.iter().flat_map(|s| &s.fate.passes) {
            if p.disc || p.speed_kms <= 0.0 || p.bound_msun <= 0.0 {
                continue;
            }
            let Some((disc, inside, (at_m, v_ms, slope))) =
                growth.seen_by_a_pass(read.reading(p.t_gyr), edge)
            else {
                continue;
            };
            let rate = v_ms / at_m;
            // How fast stars swing in and out there hangs on the curve alone,
            // not on the disc's weight (1 stands in for it).
            let [swing, _, _] = run(&pattern, &[at_m, v_ms, slope, 1.0]);
            let [push] = run(
                &impulse,
                &[
                    p.bound_msun * sun,
                    inside * sun,
                    p.r_kpc * kpc,
                    p.speed_kms * 1000.0,
                    disc * kpc,
                    p.prograde,
                ],
            );
            let lasts = turns * m::TAU / rate;
            let [_, _, own] = run(&arms, &[push, 0.0, rate, swing]);
            let at: Vec<(f64, f64)> = (0..PASS_DATES)
                .map(|i| {
                    let t = lasts * i as f64 / (PASS_DATES - 1) as f64;
                    let [contrast, pitch, _] = run(&arms, &[push, t, rate, swing]);
                    ((contrast * strength).min(1.0), pitch)
                })
                .collect();
            // Arms too faint to tell from none at their best are left out.
            if at.iter().any(|x| x.0 > LEAST_RAISED) {
                out.push(Raised {
                    t: p.t_gyr,
                    lasts: lasts / gyr,
                    rate: own * gyr,
                    at,
                });
            }
        }
        out
    }

    /// The arms a disc makes.
    fn arms_of(
        &self,
        l: &Laws,
        g: &GalaxyState,
        heated: Option<f64>,
        (r_kpc, v_kms, slope): Turning,
    ) -> Arms {
        let (kpc, year) = (1000.0 * sse_core::sheet::PC, sse_core::sheet::YR_JULIAN);
        let sun = sse_physics::constant_or_base("M_sun").expect("the sheet has M_sun");
        let per_pc2 = sun / (sse_core::sheet::PC * sse_core::sheet::PC);
        // The disc's stars lie as its own turning spreads them; the gas has the
        // rings' shape, filled with what the galaxy has.
        let here = self.surface(r_kpc, g.t_gyr);
        let held = self.held(g.t_gyr);
        let disc_stars = (g.stars - g.bulge).max(0.0);
        let fill = |has: f64, held: f64| if held > 0.0 { has / held } else { 0.0 };
        let wide = 1000.0 * g.disc_kpc.max(1.0e-3);
        let stars =
            disc_stars / (m::TAU * wide * wide) * m::exp(-r_kpc / g.disc_kpc.max(1.0e-3)) * per_pc2;
        let gas = here.gas * fill(g.gas.max(0.0), held) * per_pc2;
        let all = stars + gas;
        if r_kpc <= 0.0 || v_kms <= 0.0 || stars <= 0.0 {
            return NONE;
        }
        let thick = stars
            * heated.map_or(self.params.thick_share, |x| {
                (x / disc_stars).clamp(0.0, 1.0)
            });
        let (r, v) = (r_kpc * kpc, v_kms * 1000.0);
        let [kappa, number, tan_pitch] = run(&l.pattern, &[r, v, slope, all]);
        let speed = |h_pc: f64| -> f64 {
            let [s] = run(&l.speed, &[all, h_pc * sse_core::sheet::PC]);
            s
        };
        let (s_thin, s_thick) = (
            speed(self.params.thin_pc(g.disc_kpc)),
            speed(self.params.thick_pc(g.disc_kpc)),
        );
        let [q] = run(
            &l.stability,
            &[stars - thick, thick, gas, s_thin, s_thick, kappa],
        );
        let count = m::floor(number + 0.5).clamp(2.0, 1000.0);
        let disc = (disc_stars + g.gas.max(0.0)) * sun;
        // plumbing: the same random speed in each direction, averaged over the two layers.
        let restless =
            3.0 * ((stars - thick) * s_thin * s_thin + thick * s_thick * s_thick) / stars;
        let born = g.sfr.max(0.0) * sun / year / disc;
        let [contrast] = run(
            &l.contrast,
            &[q, count, restless, born, gas, all, v / r, disc],
        );
        Arms {
            count: count as u32,
            tan_pitch,
            contrast,
            behind: 0.0,
        }
    }

    /// From one arm to the next at radius r, straight across, kpc.
    // plumbing: the geometry of a log spiral.
    pub fn arm_spacing(&self, a: &Arms, r_kpc: f64) -> f64 {
        let sin_pitch = a.tan_pitch / m::hypot(1.0, a.tan_pitch);
        m::TAU * r_kpc * sin_pitch / f64::from(a.count)
    }

    /// Gas in all the rings at `t`, solar masses.
    fn held(&self, t: f64) -> f64 {
        let d = self.disc;
        let n = d.states.first().map_or(0, Vec::len);
        if n == 0 {
            return 0.0;
        }
        let x = ((t - d.t_start_gyr) / d.step_gyr - 1.0).clamp(0.0, (n - 1) as f64);
        let k = m::floor(x) as usize;
        let (k1, w) = ((k + 1).min(n - 1), x - k as f64);
        d.states
            .iter()
            .map(|st| st[k].gas * (1.0 - w) + st[k1].gas * w)
            .sum()
    }
}
