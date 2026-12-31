//! Engines that push a star: what each does as the star ages.
//!
//! The physics is two flows of blocks, asked again at every step with the
//! star as it is then: `sse.base.mirror-engine` (a mirror held up by the
//! star's own light) and `sse.base.jet-engine` (gas lifted off the star and
//! thrown away). An engine runs between its dates, while its condition
//! holds, and while its flow's own start does. What comes out is
//!
//! - a push on the star's path, dated (`Span`; `sse_cosmos::pushed` steps it);
//! - for a jet, the gas the star loses: the star is rebuilt lighter by the
//!   one rule star pairs use (`AgeingStar::rebuilt`), so its light, its life
//!   and its worlds' orbits follow, and the gas goes into the books as a
//!   dated transfer from the star to space.
//!
//! Nothing here knows which engine is which beyond the row of [`KINDS`] that
//! names the flow.

use crate::epoch::{Ageing, AgeingRun, Snapshot};
use crate::star::{AgedState, AgeingStar, DrawnRow};
use crate::worlds::GAS;
use serde::{Deserialize, Serialize};
use sse_core::cbor::Value;
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::predicate::{Predicate, Subject};
use sse_core::sheet::AU;
use sse_core::Address;
use sse_formation::lifeline::Phase;
use sse_physics::starts::{base, Started, BUILT_WORKED};
use sse_resolve::{Account, Amounts, Books, Counter, Transfer};
use std::collections::BTreeMap;

/// A star's life line is read in million years; everything told of an engine
/// is in seconds.
const MYR_S: f64 = 1e6 * sse_core::sheet::YR_JULIAN;
/// The longest step, Myr, and the most of its mass a star loses in one.
const STEP_MYR: f64 = 100.0;
const STEP_SHARE: f64 = 0.005;
/// Steps across a giant's climb.
const GIANT_STEPS: u32 = 48;
/// Below this a star no longer burns hydrogen, and an engine that lives on
/// its light has nothing to run on (docs/fudges.md).
const LEAST_MSUN: f64 = 0.08;
/// Most steps of one course: a bound on the work, never reached by a star
/// that loses its share a step.
const MOST_STEPS: usize = 4_000;

pub const PUSH: &str = "engine.star_push";
const MIRROR_THRUST: &str = "engine.mirror_thrust";
const JET_THRUST: &str = "engine.jet_thrust";
const MASS_FLOW: &str = "engine.star_mass_flow";
const BRIGHTENING: &str = "engine.open_side_brightening";

/// The kinds of engine: a form's type, the thrust its flow publishes, and the
/// name the flow is held under. What a thrust does to the star is one flow for
/// them all (`star-push`).
const KINDS: [(&str, &str, &str); 2] = [
    ("shkadov-thruster", MIRROR_THRUST, "engine.mirror"),
    ("caplan-thruster", JET_THRUST, "engine.jet"),
];

/// Whether a form of this type pushes its star.
pub fn is_engine(form: &str) -> bool {
    KINDS.iter().any(|k| k.0 == form)
}

/// When a built thing works: between two dates, while a condition holds.
#[derive(Clone, PartialEq, Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Runs {
    /// Universe seconds.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub from_s: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub to_s: Option<i64>,
    /// The condition a flow's "Starts when" uses, asked of the star.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub when: Option<Predicate>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub off: bool,
}

/// One engine on the star.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct EngineSpec {
    pub address: String,
    pub name: String,
    /// The form's type (`shkadov-thruster`, `caplan-thruster`).
    pub form: String,
    /// The form's figures: [`FIGURES`] with their defaults.
    #[serde(default)]
    pub settings: BTreeMap<String, f64>,
    #[serde(default)]
    pub runs: Runs,
}

/// An engine's figures: name, what it is where nothing is set, least, most.
pub const FIGURES: [(&str, f64, f64, f64); 6] = [
    // Half the angle the mirror spans, degrees, and what it sends back.
    ("coverage", 90.0, 0.0, 180.0),
    ("reflect", 0.9, 0.0, 1.0),
    // Gas thrown away, kg/s, and how fast, m/s: a hundredth of light speed.
    ("mass_flow_kg_s", 1.0e14, 0.0, 1.0e22),
    ("jet_speed_m_s", 3.0e6, 0.0, 2.9e8),
    // Which way the star is pushed, degrees: 0 along the galaxy's turning,
    // 90 toward its centre, 180 back; and up out of the disc.
    ("aim_deg", 0.0, -360.0, 360.0),
    ("aim_up_deg", 0.0, -90.0, 90.0),
];

impl EngineSpec {
    pub fn figure(&self, name: &str) -> f64 {
        let (_, def, lo, hi) =
            FIGURES
                .iter()
                .find(|f| f.0 == name)
                .copied()
                .unwrap_or(("", 0.0, f64::MIN, f64::MAX));
        let x = self.settings.get(name).copied().unwrap_or(def);
        if x.is_finite() {
            x.clamp(lo, hi)
        } else {
            def
        }
    }
    /// The way the star is pushed: toward the galaxy's centre, along its
    /// turning, north.
    pub fn aim(&self) -> [f64; 3] {
        aim_way(self.figure("aim_deg"), self.figure("aim_up_deg"))
    }
}

/// The two aim figures as a direction: toward the galaxy's centre, along its
/// turning, north.
// plumbing: two angles as a direction.
pub fn aim_way(aim_deg: f64, up_deg: f64) -> [f64; 3] {
    let (a, u) = (aim_deg.to_radians(), up_deg.to_radians());
    [m::sin(a) * m::cos(u), m::cos(a) * m::cos(u), m::sin(u)]
}

/// An engine at one date.
#[derive(Clone, Copy, PartialEq, Debug, Serialize)]
pub struct Row {
    /// The star's age, seconds.
    pub age_s: f64,
    /// m/s².
    pub push: f64,
    /// N.
    pub thrust: f64,
    /// Gas taken from the star, kg/s.
    pub mass_flow: f64,
    /// Light on the side a mirror leaves open, over what it was.
    pub brightening: f64,
}

/// One unbroken run of one engine.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Span {
    /// Which engine, by its place in the list.
    pub engine: usize,
    pub rows: Vec<Row>,
    /// Why it stopped, in words.
    pub ended: &'static str,
}

/// What the engines on a star do over its life.
#[derive(Clone, Debug)]
pub struct Course {
    pub spans: Vec<Span>,
    /// The star with what was drawn from it gone.
    pub star: AgeingStar,
    /// (age in seconds, solar masses taken so far).
    pub taken: Vec<(f64, f64)>,
    /// Engines whose flow cannot be worked out, and why.
    pub faults: Vec<String>,
}

impl Course {
    /// The ages a run should step on, on the star's line: each start and
    /// stop, and the mass in steps of a fiftieth.
    pub fn dates(&self) -> impl Iterator<Item = f64> + '_ {
        let mut last = f64::NAN;
        let ends = self
            .spans
            .iter()
            .flat_map(|s| [s.rows[0].age_s, s.rows[s.rows.len() - 1].age_s]);
        let taken = self.taken.iter().filter_map(move |(at, _)| {
            let mass = self.star.mass_at(at / MYR_S);
            let far = last.is_nan() || (mass / last - 1.0).abs() > 0.02;
            if far {
                last = mass;
            }
            far.then_some(*at)
        });
        ends.chain(taken).map(|at| at / MYR_S)
    }

    /// The age the hardest push comes at, seconds, and the push.
    pub fn hardest(&self, engines: &[EngineSpec]) -> Option<(f64, f64)> {
        let ages: Vec<f64> = self
            .spans
            .iter()
            .flat_map(|s| s.rows.iter().map(|r| r.age_s))
            .collect();
        ages.into_iter()
            .map(|at| (at, self.push_at(engines, at)))
            .max_by(|x, y| x.1.total_cmp(&y.1).then(y.0.total_cmp(&x.0)))
    }

    /// The push at an age (seconds), m/s², all engines together along their own ways.
    // plumbing: adds the engines' pushes as arrows.
    pub fn push_at(&self, engines: &[EngineSpec], at: f64) -> f64 {
        let mut a = [0.0; 3];
        for s in &self.spans {
            let k = s.push_at(at);
            let aim = engines[s.engine].aim();
            for i in 0..3 {
                a[i] += k * aim[i];
            }
        }
        m::sqrt(a.iter().map(|x| x * x).sum())
    }
}

impl Span {
    /// What the engine gives at an age (seconds): the row before it; none while it is
    /// not running.
    pub fn row_at(&self, at: f64) -> Option<Row> {
        let r = &self.rows;
        if at < r[0].age_s || at >= r[r.len() - 1].age_s {
            return None;
        }
        Some(r[r.partition_point(|x| x.age_s <= at) - 1])
    }
    fn push_at(&self, at: f64) -> f64 {
        let r = &self.rows;
        if at < r[0].age_s || at > r[r.len() - 1].age_s {
            return 0.0;
        }
        let i = r.partition_point(|x| x.age_s <= at).clamp(1, r.len() - 1);
        let (a, b) = (r[i - 1], r[i]);
        a.push + (b.push - a.push) * (at - a.age_s) / (b.age_s - a.age_s)
    }
    /// Its push for the star's path, `birth` the star's birth on the
    /// galaxy's own line, seconds.
    pub fn as_push(&self, engine: &EngineSpec, birth: f64) -> sse_cosmos::pushed::Push {
        sse_cosmos::pushed::Push {
            aim: engine.aim(),
            rows: self
                .rows
                .iter()
                .map(|r| (birth + r.age_s, r.push))
                .collect(),
        }
    }
}

/// A figure of the Sun's, from the sheet in force.
fn sun(row: &str) -> f64 {
    sse_physics::constant_or_shipped(row).unwrap_or(f64::NAN)
}

/// The star as an engine's flow and condition read it at a line age `t`, SI.
fn facts(s: &AgedState, t: f64) -> Vec<(&'static str, f64)> {
    vec![
        ("star.luminosity", s.star.luminosity * sun("L_sun")),
        ("star.mass", s.mass * sun("M_sun")),
        ("star.radius", s.star.radius * sun("R_sun")),
        ("star.effective_temperature", s.star.teff),
        ("star.age", t * MYR_S),
    ]
}

struct Held<'a> {
    spec: &'a EngineSpec,
    flow: std::sync::Arc<Started>,
    /// The kind of thrust it publishes.
    thrust: &'static str,
    push: std::sync::Arc<Started>,
    from: f64,
    to: f64,
}

impl Held<'_> {
    /// Whether its dates and its condition let it run.
    fn on(&self, s: &AgedState, t: f64, at_s: i64, staying: bool) -> bool {
        if self.spec.runs.off || t < self.from || t >= self.to {
            return false;
        }
        let Some(w) = &self.spec.runs.when else {
            return true;
        };
        let mut subject = Subject {
            now_s: at_s,
            ..Subject::default()
        };
        for (k, v) in facts(s, t) {
            subject.facts.insert(k.into(), Value::Float(v));
        }
        w.eval(&subject, staying).holds
    }
    /// What its flow gives of this star; none where the flow's own start
    /// does not hold.
    fn ask(&self, s: &AgedState, t: f64) -> Result<Option<Row>, String> {
        let e = self.spec;
        let given = facts(s, t);
        let mut inputs: BTreeMap<String, f64> = given
            .iter()
            .map(|(k, v)| (k.trim_start_matches("star.").to_string(), *v))
            .collect();
        for (k, v) in [
            ("half_angle", e.figure("coverage").to_radians()),
            ("reflectance", e.figure("reflect")),
            ("wanted_mass_flow", e.figure("mass_flow_kg_s")),
            ("jet_speed", e.figure("jet_speed_m_s")),
        ] {
            inputs.insert(k.into(), v);
        }
        let run = self.flow.run(&inputs, &given, &e.address)?;
        let Some(thrust) = run.published(self.thrust) else {
            return Ok(None);
        };
        let felt = BTreeMap::from([
            ("thrust".into(), thrust),
            ("mass".into(), s.mass * sun("M_sun")),
        ]);
        let mut given = given;
        given.push(("engine.star_thrust", thrust));
        let pushed = self.push.run(&felt, &given, &e.address)?;
        Ok(pushed.published(PUSH).map(|push| Row {
            age_s: t * MYR_S,
            push,
            thrust,
            mass_flow: run.published(MASS_FLOW).unwrap_or(0.0),
            brightening: run.published(BRIGHTENING).unwrap_or(1.0),
        }))
    }
}

/// What `engines` do to `star`, from the first to start until the last stops
/// or the star dies. None when there is no engine.
pub fn course(
    star: &AgeingStar,
    birth_s: i64,
    engines: &[EngineSpec],
) -> Result<Option<Course>, String> {
    let age = |s: i64| (s.saturating_sub(birth_s)) as f64 / MYR_S;
    let mut held = vec![];
    for e in engines {
        let Some(k) = KINDS.iter().find(|k| k.0 == e.form) else {
            continue;
        };
        held.push((
            engines.iter().position(|x| std::ptr::eq(x, e)).unwrap_or(0),
            Held {
                spec: e,
                flow: base(k.2, BUILT_WORKED, k.1),
                thrust: k.1,
                push: base("engine.push", BUILT_WORKED, PUSH),
                from: e.runs.from_s.map_or(0.0, age).max(star.line.t_zams),
                to: e.runs.to_s.map_or(f64::INFINITY, age),
            },
        ));
    }
    if held.is_empty() {
        return Ok(None);
    }
    let mut out = Course {
        spans: vec![],
        star: star.clone(),
        taken: vec![],
        faults: vec![],
    };
    let m_sun = sun("M_sun");
    // The star on its line now, and its age there (`te`); `t` is its age from
    // birth. Both are in the line's million years.
    let mut s = star.clone();
    let mut t = held.iter().map(|h| h.1.from).fold(f64::INFINITY, f64::min);
    let mut te = t;
    let mut mass = s.mass_at(te);
    let mut gone = 0.0;
    let mut drawn: Vec<DrawnRow> = vec![];
    // The length of `drawn`, the star and its age at the last draw.
    let mut left: Option<(usize, AgeingStar, f64)> = None;
    let mut open: Vec<Option<Span>> = vec![None; held.len()];
    for _ in 0..MOST_STEPS {
        let dead = te >= s.line.t_end;
        let state = s.state_at(te);
        let calm = matches!(state.star.phase, Phase::MainSequence);
        let at_s = birth_s.saturating_add(m::round(t * MYR_S) as i64);
        let mut flow = 0.0;
        for (i, (k, h)) in held.iter().enumerate() {
            let was = open[i].is_some();
            let jet = h.spec.form == KINDS[1].0;
            let why = if h.spec.runs.off {
                "it was switched off"
            } else if dead {
                "the star died"
            } else if t >= h.to {
                "its time was up"
            } else if jet && !calm {
                "the star left the main sequence, and has no calm surface to lift gas from"
            } else if jet && mass <= LEAST_MSUN {
                "the star has no more to give"
            } else if !h.on(&state, t, at_s, was) {
                "its condition no longer held"
            } else {
                ""
            };
            // The last row of a run is what the engine gave as it stopped.
            let row = if dead {
                None
            } else {
                match h.ask(&state, t) {
                    Ok(r) => r,
                    Err(e) => {
                        if !out.faults.contains(&e) {
                            out.faults.push(e);
                        }
                        None
                    }
                }
            };
            let on = why.is_empty() && row.is_some();
            if let (Some(sp), Some(r)) = (&mut open[i], row) {
                if r.age_s > sp.rows[sp.rows.len() - 1].age_s {
                    sp.rows.push(r);
                }
            }
            if on {
                flow += row.map_or(0.0, |r| r.mass_flow);
                open[i].get_or_insert_with(|| Span {
                    engine: *k,
                    rows: row.into_iter().collect(),
                    ended: "",
                });
            } else if let Some(mut sp) = open[i].take() {
                if dead {
                    let mut r = sp.rows[sp.rows.len() - 1];
                    r.age_s = t * MYR_S;
                    if r.age_s > sp.rows[sp.rows.len() - 1].age_s {
                        sp.rows.push(r);
                    }
                }
                sp.ended = if why.is_empty() {
                    "its flow no longer started"
                } else {
                    why
                };
                if sp.rows.len() > 1 {
                    out.spans.push(sp);
                }
            }
        }
        // Solar masses in a million years.
        let rate = flow * MYR_S / m_sun;
        if rate > 0.0 || !drawn.is_empty() {
            drawn.push(DrawnRow {
                t,
                mass,
                core_mass: state.core_mass,
                shift: te - t,
                star: state.star.clone(),
            });
            out.taken.push((t * MYR_S, gone));
        }
        // A draw that just ended leaves the star as it is here.
        if rate > 0.0 {
            left = None;
        } else if left.is_none() && drawn.len() > 1 {
            left = Some((drawn.len(), s.clone(), te));
        }
        let waiting = held.iter().any(|h| t < h.1.to && !h.1.spec.runs.off);
        if dead || !waiting {
            break;
        }
        let mut h = STEP_MYR;
        if rate > 0.0 {
            h = h
                .min(STEP_SHARE * mass / rate)
                .min(((mass - LEAST_MSUN) / rate).max(1e-9));
        }
        for x in held.iter().flat_map(|h| [h.1.from, h.1.to]) {
            if x > t {
                h = h.min(x - t);
            }
        }
        for x in [
            s.line.t_zams,
            s.line.t_tms,
            s.line.t_bgb,
            s.line.t_strip,
            s.line.t_end,
        ] {
            if x > te {
                h = h.min(x - te);
            }
        }
        if state.star.phase == Phase::Giant {
            let next = (1..GIANT_STEPS)
                .map(|k| s.age_at_giant_fraction(f64::from(k) / f64::from(GIANT_STEPS)))
                .find(|x| *x > te * (1.0 + 1e-12));
            if let Some(x) = next {
                h = h.min(x - te);
            }
        }
        // A condition that turns inside the step: step to where it does.
        for (i, (_, e)) in held.iter().enumerate() {
            if e.spec.runs.when.is_none() || t < e.from {
                continue;
            }
            let was = open[i].is_some();
            let turned = |x: f64| {
                let d = birth_s.saturating_add(m::round((t + x) * MYR_S) as i64);
                e.on(&s.state_at(te + x), t + x, d, was) != was
            };
            if !turned(h) || t + h >= e.to {
                continue;
            }
            let (mut lo, mut hi) = (0.0, h);
            for _ in 0..40 {
                let mid = 0.5 * (lo + hi);
                if turned(mid) {
                    hi = mid;
                } else {
                    lo = mid;
                }
            }
            h = hi;
        }
        // Land exactly on a stage's edge, so the next step is in it.
        t += h;
        te += h;
        if rate > 0.0 {
            let less = (rate * h).min(mass - LEAST_MSUN);
            gone += less;
            mass -= less;
            (s, te) = s.rebuilt(te, mass, 1.0)?;
        } else {
            let edges = [s.line.t_tms, s.line.t_bgb, s.line.t_strip, s.line.t_end];
            if let Some(x) = edges.iter().find(|x| (te - **x).abs() < 1e-9 * te) {
                te = *x;
            }
            mass = s.mass_at(te);
        }
    }
    for sp in open.into_iter().flatten() {
        if sp.rows.len() > 1 {
            out.spans.push(sp);
        }
    }
    if let Some((n, rest, at)) = left {
        drawn.truncate(n);
        out.taken.truncate(n);
        out.star = star.clone().with_drawn(drawn, rest, at);
    }
    out.spans.order_by(|a, b| {
        a.rows[0]
            .age_s
            .total_cmp(&b.rows[0].age_s)
            .then(a.engine.cmp(&b.engine))
    });
    Ok(Some(out))
}

/// What the hardest push means for the worlds round the star.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct Follow {
    /// The push, m/s², and the star's age when it comes, seconds.
    pub push: f64,
    pub age_s: f64,
    /// Worlds nearer than this go with the star, au.
    pub holds_au: f64,
}

/// How far out the star keeps its worlds at its hardest push.
pub fn follow(ageing: &Ageing) -> Result<Option<Follow>, String> {
    match &ageing.course {
        Some(c) => follow_course(c, &ageing.spec.engines),
        None => Ok(None),
    }
}

/// The same of a course on its own.
pub fn follow_course(c: &Course, engines: &[EngineSpec]) -> Result<Option<Follow>, String> {
    let Some((age_s, push)) = c.hardest(engines).filter(|x| x.1 > 0.0) else {
        return Ok(None);
    };
    let mass = c.star.mass_at(age_s / MYR_S) * sun("M_sun");
    let d = sse_physics::run("sse.engine.hold_limit", &[mass, push])?[0];
    Ok(Some(Follow {
        push,
        age_s,
        holds_au: d / AU,
    }))
}

/// How soon the push could stretch a round orbit `a_au` out, seconds.
pub fn stirs_in(mass_msun: f64, a_au: f64, push: f64) -> Result<f64, String> {
    Ok(sse_physics::run(
        "sse.engine.stir_time",
        &[mass_msun * sun("M_sun"), a_au * AU, push],
    )?[0])
}

const STAR: &str = "star";
const STAR_GAS: &str = "star_gas";
/// What one whole unit of a star's gas stands for, kg: a star of 150 Suns
/// has far too many of the worlds' units to count.
const UNIT_KG: f64 = 1.0e18;

/// Say what the engines did in the run, and put the gas they took in the books.
pub(crate) fn tell(ageing: &Ageing, out: &mut AgeingRun, books: &mut Books) -> Result<(), String> {
    let Some(c) = &ageing.course else {
        return Ok(());
    };
    let spec = ageing.spec;
    // Ages in seconds. A snapshot's date is whole years, so one year's slack
    // keeps what happens at the run's own first and last dates.
    let age = |s: &Snapshot| s.at_s.saturating_sub(spec.birth_s) as f64;
    let (Some(t0), Some(t1)) = (
        out.snapshots.first().map(age),
        out.snapshots.last().map(age),
    ) else {
        return Ok(());
    };
    let year = MYR_S / 1e6;
    let star = &spec.star_address;
    let seen = |at: f64| at >= t0 - year && at <= t1 + year;
    for s in &c.spans {
        let e = &spec.engines[s.engine];
        let (a, z) = (s.rows[0], s.rows[s.rows.len() - 1]);
        let who = vec![e.address.clone(), star.clone()];
        if seen(a.age_s) {
            out.events.push(ageing.event(
                a.age_s / MYR_S,
                "engine_starts",
                who.clone(),
                format!(
                    "{} starts to push {} at {:.2e} m/s²: {:.1} km/s after a million years",
                    e.name,
                    spec.name,
                    a.push,
                    a.push * MYR_S / 1e3
                ),
                "sketch",
                &[
                    ("push_m_s2", a.push),
                    ("thrust_n", a.thrust),
                    ("mass_flow_kg_s", a.mass_flow),
                ],
            ));
        }
        if seen(z.age_s) && !s.ended.is_empty() {
            let mass = ageing.star.mass_at(z.age_s / MYR_S);
            out.events.push(ageing.event(
                z.age_s / MYR_S,
                "engine_stops",
                who,
                format!("{} stops: {}", e.name, s.ended),
                "sketch",
                &[("star_mass", mass)],
            ));
        }
    }
    if let Some(f) = follow(ageing)?.filter(|f| seen(f.age_s)) {
        let when = f.age_s / MYR_S;
        let last = out
            .snapshots
            .iter()
            .rev()
            .find(|s| age(s) <= f.age_s + year);
        let planets = last.map(|s| s.planets.clone()).unwrap_or_default();
        let here = planets.iter().filter(|p| !p.engulfed && !p.unbound);
        if let Some(p) = here.max_by(|a, b| a.a_au.total_cmp(&b.a_au)) {
            let mass = ageing.star.mass_at(when);
            let who = vec![p.address.clone(), star.clone()];
            if p.a_au > f.holds_au {
                out.events.push(ageing.event(when, "engine_outruns_worlds", who, format!(
                    "the push is too strong for {} to keep all its worlds: past {:.0} au they begin to come loose, and {} is at {:.0} au. Orbits shown out there cannot be trusted after this",
                    spec.name, f.holds_au, p.name, p.a_au
                ), "sketch", &[("holds_au", f.holds_au), ("orbit_au", p.a_au), ("push_m_s2", f.push)]));
            } else {
                let soon = stirs_in(mass, p.a_au, f.push)?;
                let span: f64 = c
                    .spans
                    .iter()
                    .map(|s| s.rows[s.rows.len() - 1].age_s.min(t1) - s.rows[0].age_s.max(t0))
                    .fold(0.0, f64::max);
                if soon < span {
                    out.events.push(ageing.event(when, "engine_stirs_orbits", who, format!(
                        "every world out to {:.0} au goes with {}, but a push this strong and this long can stretch {}'s orbit within {:.2} million years, unless it runs along the orbit's axis. The orbits shown leave that out",
                        f.holds_au, spec.name, p.name, soon / MYR_S
                    ), "sketch", &[("holds_au", f.holds_au), ("stirs_in_s", soon), ("push_m_s2", f.push)]));
                }
            }
        }
    }
    // The gas, from the star to the space between the stars.
    let gone = |t: f64| {
        let i = c.taken.partition_point(|x| x.0 <= t);
        match (i.checked_sub(1).map(|k| c.taken[k]), c.taken.get(i)) {
            (None, _) => 0.0,
            (Some(a), None) => a.1,
            (Some(a), Some(b)) => a.1 + (b.1 - a.1) * (t - a.0) / (b.0 - a.0),
        }
    };
    if gone(t1) <= gone(t0) {
        return Ok(());
    }
    let at = |a: &str| -> Result<Address, String> { a.parse().map_err(|e| format!("{e:?}")) };
    let from = Account::new(&at(star)?, STAR);
    let to = Account::new(&at(&spec.system)?, GAS);
    let mut count = Counter::new(UNIT_KG);
    let m_sun = sun("M_sun");
    let all = m::round(ageing.star.mass_at(t0 / MYR_S) * m_sun / UNIT_KG) as i64;
    books.open(from.clone(), Amounts::from([(STAR_GAS.to_string(), all)]))?;
    for w in out.snapshots.windows(2) {
        let n = count.count((gone(age(&w[1])) - gone(age(&w[0]))) * m_sun);
        if n > 0 {
            books.post(Transfer {
                at_s: w[1].at_s,
                flow: "lift".into(),
                from: from.clone(),
                to: to.clone(),
                amounts: Amounts::from([(STAR_GAS.to_string(), n)]),
            })?;
        }
    }
    Ok(())
}
