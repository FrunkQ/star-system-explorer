//! Engines that push a star, as the record holds them: read from the built
//! things round it, worked out once and laid on every place the star is read.
//!
//! An engine is a built thing whose design is a form of an engine's type
//! (`construct.design` `{form: {type, settings, runs}}`). What it does over
//! the star's life is `sse_time::engines` (the flows, asked again as the star
//! ages); how the push bends the star's path is `sse_cosmos::pushed`. Both
//! are kept results: a read never steps them again.
//!
//! **One rule for the record.** The facts of a star say what it is without
//! its engines; an engine's effect is laid over them from the date it starts.
//! A look-ahead the GM keeps writes the drawn star's mass, and beside it
//! [`BEFORE`]: the mass it would have had, so nothing is taken twice.
//!
//! Where it is laid on: the campaign's stars in the galaxy ([`lay_on`], at
//! the two doors `cosmos::star_pins` and `slot::pinned`), a system read at a
//! date ([`draw_at`], in `adopt::worlds_with`) and a look-ahead
//! ([`with_engines`]).

use crate::adopt::M_SUN_KG;
use crate::clock::{as_f64, MYR_S};
use crate::protocol::TryEngine;
use crate::{err, Response};
use serde::Serialize;
use sse_chronicle::State;
use sse_core::body::{Facts, Row};
use sse_core::cbor::Value;
use sse_core::math as m;
use sse_core::sheet::AU;
use sse_core::Address;
use sse_cosmos::pushed::{Push, Pushed};
use sse_cosmos::stars::{DrawnAt, Orbit, StarSystem, Stars};
use sse_formation::lifeline::LifeLine;
use sse_nav::forms;
use sse_time::engines::{
    course, follow_course, is_engine, stirs_in, Course, EngineSpec, Runs, FIGURES,
};
use sse_time::epoch::{SystemSpec, TimeSettings};
use sse_time::star::{AgeingStar, StarSettings};
use std::collections::BTreeMap;
use std::sync::Arc;

/// Written beside a star's mass by a look-ahead its engines drew on:
/// `{mass, left}`, kg, what it would have had and what it has.
pub(crate) use sse_time::branch::BEFORE_ENGINES as BEFORE;

/// What the ships pack calls a kind of engine, and the figures it gives one
/// where nothing is set: the ones its shape is drawn with.
fn kind(form: &str) -> (String, BTreeMap<String, f64>) {
    let parts = sse_physics::read::<sse_nav::build::ShipParts>();
    let types = parts.forms.iter().flat_map(|r| &r.types);
    types.into_iter().find(|t| t.id == form).map_or_else(
        || (form.to_string(), BTreeMap::new()),
        |t| {
            let set = t.settings.iter().filter(|s| s.times.is_none());
            (t.name.clone(), set.map(|s| (s.id.clone(), s.v)).collect())
        },
    )
}

/// When a form runs, as the steps take it: whole universe seconds.
fn runs_of(runs: Option<&serde_json::Value>) -> Result<Runs, String> {
    let r: forms::Runs = match runs.filter(|v| !v.is_null()) {
        Some(v) => serde_json::from_value(v.clone()).map_err(|e| e.to_string())?,
        None => forms::Runs::default(),
    };
    Ok(Runs {
        from_s: r.from_s.map(|x| x.0.s),
        to_s: r.to_s.map(|x| x.0.s),
        when: r.when,
        off: r.off,
    })
}

/// The engine a row describes, if it is one in service.
fn engine_of(a: &Address, row: &Row) -> Option<EngineSpec> {
    let Value::Map(design) = row.get("construct.design")? else {
        return None;
    };
    // A look at its type first: most built things are not engines.
    let Value::Map(f) = design.get("form")? else {
        return None;
    };
    if !matches!(f.get("type"), Some(Value::Text(k)) if is_engine(k)) {
        return None;
    }
    let form = crate::forms::form_of(row)?;
    // Dates nobody can read stop it, as they stop any built thing.
    let mut runs = runs_of(form.runs.as_ref()).unwrap_or(Runs {
        off: true,
        ..Runs::default()
    });
    // An engine with no first date starts at the universe's present, never
    // at the star's birth.
    runs.from_s = Some(runs.from_s.unwrap_or_else(crate::clock::present_s));
    let (name, mut settings) = kind(&form.kind);
    let set = form.settings.iter();
    settings.extend(set.filter_map(|(k, v)| Some((k.clone(), v.as_f64()?))));
    Some(EngineSpec {
        address: a.to_string(),
        name: crate::names::typed_common(row).unwrap_or(name),
        form: form.kind,
        settings,
        runs,
    })
}

/// A system's own rows: addresses sort with everything under one together.
pub(crate) fn rows_of<'f>(
    facts: &'f Facts,
    system: &'f Address,
) -> impl Iterator<Item = (&'f Address, &'f Row)> {
    facts
        .range(system.clone()..)
        .take_while(move |(a, _)| system.contains(a))
}

/// The engines on a system's own star, in address order. One built round a
/// companion is left out: how a pair's stars pull each other along is not
/// worked out.
pub(crate) fn engines_in(facts: &Facts, system: &Address, star: &Address) -> Vec<EngineSpec> {
    rows_of(facts, system)
        .filter(|(a, r)| {
            let host = sse_core::body::host_of(a, Some(r));
            host.is_none_or(|h| h == *star || h == *system)
        })
        .filter_map(|(a, r)| engine_of(a, r))
        .filter(|e| {
            e.address
                .parse()
                .is_ok_and(|a| !crate::withdraw::is_withdrawn(facts, &a))
        })
        .collect()
}

/// A star's mass without its engines, kg: the record's, unless a kept
/// look-ahead wrote it and nothing has changed it since.
pub(crate) fn own_mass_kg(row: &Row) -> Option<f64> {
    let mass = row.get("body.mass").and_then(as_f64)?;
    let Some(Value::Map(b)) = row.get(BEFORE) else {
        return Some(mass);
    };
    let of = |k: &str| b.get(k).and_then(as_f64);
    Some(match (of("mass"), of("left")) {
        (Some(own), Some(left)) if left == mass => own,
        _ => mass,
    })
}

/// A spec takes its engines from the record, whoever wrote the spec, and its
/// star's mass without them.
pub(crate) fn with_engines(spec: &mut SystemSpec, facts: &Facts) {
    let (Ok(system), Ok(star)) = (
        spec.system.parse::<Address>(),
        spec.star_address.parse::<Address>(),
    ) else {
        return;
    };
    if spec.engines.is_empty() {
        spec.engines = engines_in(facts, &system, &star);
    }
    if spec.engines.is_empty() {
        return;
    }
    if let Some(row) = facts.get(&star).filter(|r| r.contains_key(BEFORE)) {
        if let Some(own) = own_mass_kg(row) {
            spec.star_mass = own / M_SUN_KG;
        }
    }
}

/// What the engines on a star do over its life (stage `engine.course`).
struct Courses;

#[derive(Serialize)]
struct CourseAsk<'a> {
    mass_msun: f64,
    z: f64,
    birth_s: i64,
    star: &'a StarSettings,
    engines: &'a [EngineSpec],
}

pub(crate) struct Kept(pub Option<Course>);

impl sse_kept::Weigh for Kept {
    fn bytes(&self) -> usize {
        self.0.as_ref().map_or(0, |c| {
            sse_kept::by_serde(&(&c.spans, &c.faults)).0 + c.taken.len() * 200
        })
    }
    fn fingerprint(&self) -> sse_kept::Key {
        sse_kept::by_serde(
            &self
                .0
                .as_ref()
                .map(|c| (&c.spans, &c.taken, &c.faults, c.star.drawn_rows())),
        )
        .1
    }
}

impl sse_kept::Stage for Courses {
    const ID: &'static str = "engine.course";
    const VERSION: u32 = 1;
    type Ask<'a> = CourseAsk<'a>;
    type Out = Result<Kept, String>;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |a| {
        let star = AgeingStar::new(a.mass_msun, a.z, a.star.clone())?;
        course(&star, a.birth_s, a.engines).map(Kept)
    };
}

/// The course of a spec's engines, born at `birth_s`.
pub(crate) fn course_of(sp: &SystemSpec, birth_s: i64) -> Arc<Result<Kept, String>> {
    let time = match sse_physics::try_read::<TimeSettings>() {
        Ok(t) => t,
        Err(e) => return Arc::new(Err(e)),
    };
    sse_kept::get::<Courses>(&CourseAsk {
        mass_msun: sp.star_mass,
        z: sp.z,
        birth_s,
        star: &time.star,
        engines: &sp.engines,
    })
}

/// A star's stepped path under its pushes (stage `engine.path`).
struct Paths;

pub(crate) struct Path(pub Option<Arc<Pushed>>);

impl sse_kept::Weigh for Path {
    /// The path grows as later dates are asked for: about a billion years of
    /// half-million-year steps.
    fn bytes(&self) -> usize {
        self.0.as_ref().map_or(0, |p| {
            128 * 2_000 + 16 * p.pushes().iter().map(|x| x.rows.len()).sum::<usize>()
        })
    }
    fn fingerprint(&self) -> sse_kept::Key {
        sse_kept::by_serde(&self.0.as_ref().map(|p| p.pushes().to_vec())).1
    }
}

impl sse_kept::Stage for Paths {
    const ID: &'static str = "engine.path";
    const VERSION: u32 = 1;
    type Ask<'a> = (&'a Orbit, &'a [Push]);
    type Out = Result<Path, String>;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |(o, p)| Pushed::new(o, p).map(Path);
}

/// The path of a star whose undisturbed one is `orbit`.
pub(crate) fn path_of(orbit: &Orbit, pushes: &[Push]) -> Result<Option<Arc<Pushed>>, String> {
    match &*sse_kept::get::<Paths>(&(orbit, pushes)) {
        Ok(p) => Ok(p.0.clone()),
        Err(e) => Err(e.clone()),
    }
}

/// A star's birth on the galaxy's own line, seconds, where its path is read.
fn born_on_line(birth_s: i64) -> Result<f64, Response> {
    Ok(crate::clock::galaxy_s(
        crate::cosmos::galaxy_now_s()?,
        birth_s,
    ))
}

/// A course's pushes on the star's path, the star born at `birth` ([`born_on_line`]).
fn pushes_of(c: &Course, engines: &[EngineSpec], birth: f64) -> Vec<Push> {
    c.spans
        .iter()
        .map(|s| s.as_push(&engines[s.engine], birth))
        .collect()
}

/// A system's spec as its star's engines read it, and the star's birth on
/// the universe's clock (the system's own age shift counted).
pub(crate) fn spec_of(state: &State, system: &Address) -> Option<(SystemSpec, i64)> {
    // Asked of every star on the map, so the cheap look comes first.
    if !rows_of(&state.facts, system).any(|(a, r)| engine_of(a, r).is_some()) {
        return None;
    }
    let facts: Facts = rows_of(&state.facts, system)
        .map(|(a, r)| (a.clone(), r.clone()))
        .collect();
    let sp = crate::adopt::spec_from_facts(&facts, system)?;
    if sp.engines.is_empty() {
        return None;
    }
    let birth = crate::clock::shifted_birth_s(state, system, sp.birth_s);
    Some((sp, birth))
}

/// The campaign's stars with what is built at them laid on: where engines take
/// each and what is left of it, and what of its light gets out. A universe with no engine pays one look at each
/// built thing's design.
pub(crate) fn lay_on(state: &State, stars: &mut [StarSystem]) {
    for s in stars {
        let row = state.facts.get(&s.address);
        let system = match row.and_then(|r| r.get(crate::slot::SLOT_OF)) {
            Some(Value::Text(t)) => match t.parse() {
                Ok(a) => a,
                Err(_) => continue,
            },
            _ => s.address.clone(),
        };
        s.afar = crate::afar::of_system(state, &system);
        let Some((sp, birth_s)) = spec_of(state, &system) else {
            continue;
        };
        let kept = course_of(&sp, birth_s);
        let (Ok(Kept(Some(c))), Ok(birth)) = (&*kept, born_on_line(birth_s)) else {
            continue;
        };
        if let Ok(p) = path_of(&s.orbit, &pushes_of(c, &sp.engines, birth)) {
            s.orbit.pushed = p;
        }
        let rows = c.star.drawn_rows();
        if rows.len() > 1 {
            // The galaxy's own star may be of another mass than the record's:
            // it loses the same share.
            let k = s.mass_msun / sp.star_mass;
            s.drawn = Some(Arc::new(
                rows.iter()
                    .map(|(t, mass, older)| DrawnAt {
                        at_s: m::round(birth + t * MYR_S) as i64,
                        mass_msun: mass * k,
                        older_s: older * MYR_S,
                    })
                    .collect(),
            ));
        }
    }
}

/// What a star's engines have drawn from it by a date, for the system read
/// then.
pub(crate) struct Draw {
    pub star: Address,
    /// The star's line as it would have been, and as it is.
    pub own: LifeLine,
    pub line: LifeLine,
}

/// The draw on a system's star at an age (seconds); none before one starts.
pub(crate) fn draw_at(sp: &SystemSpec, birth_s: i64, age_s: f64) -> Option<Draw> {
    if sp.engines.is_empty() {
        return None;
    }
    let kept = course_of(sp, birth_s);
    let Ok(Kept(Some(c))) = &*kept else {
        return None;
    };
    let age = age_s / MYR_S;
    if c.star.drawn_from()? >= age {
        return None;
    }
    Some(Draw {
        star: sp.star_address.parse().ok()?,
        own: c.star.undrawn().line.clone(),
        line: c.star.as_drawn_line(age)?,
    })
}

impl Draw {
    /// The share of its mass the star has left at an age, over what it had. The age is in
    /// seconds; none is before any draw.
    // plumbing: two masses of one kept course, one over the other.
    fn left_at(&self, age_s: Option<f64>) -> f64 {
        let Some(t) = age_s.map(|s| s / MYR_S) else {
            return 1.0;
        };
        let fits = sse_formation::hurley::Fits::new(self.own.z);
        self.line.state_at(&fits, t).mass / self.own.initial_mass
    }

    /// Lay the lighter star and its wider orbits on the facts of a date.
    /// `wrote` gives the age a kept look-ahead wrote an orbit for: that one
    /// is widened from there on only. An orbit widens as its star's mass
    /// falls, the two multiplied staying as they were, the rule a look-ahead
    /// steps by (`sse_time::epoch`).
    pub fn lay(&self, facts: &mut Facts, wrote: impl Fn(&Address) -> Option<f64>) {
        let now = self.line.mass_now() / self.own.initial_mass;
        let star = self.star.to_string();
        for (a, row) in facts.iter_mut() {
            if *a == self.star {
                row.insert(
                    "body.mass".into(),
                    Value::Float(self.line.mass_now() * M_SUN_KG),
                );
            } else if matches!(row.get("orbit.host"), Some(Value::Text(h)) if *h == star) {
                if let Some(d) = row.get("orbit.semi_major_axis").and_then(as_f64) {
                    let k = self.left_at(wrote(a)) / now;
                    row.insert("orbit.semi_major_axis".into(), Value::Float(d * k));
                }
            }
        }
    }

    /// The same on the spec a screen is given: its planets where they are.
    pub fn lay_spec(&self, sp: &mut SystemSpec, facts: &Facts) {
        for p in &mut sp.planets {
            let row = p.address.parse().ok().and_then(|a: Address| facts.get(&a));
            if let Some(d) = row
                .and_then(|r| r.get("orbit.semi_major_axis"))
                .and_then(as_f64)
            {
                p.a_au = d / AU;
            }
        }
    }

    /// Every world's climate under the star as it is. `moved` says which
    /// worlds' temperatures are scaled to their wider orbits already.
    pub fn light(&self, bodies: &mut [sse_surface::Body], moved: impl Fn(&Address) -> bool) {
        for b in bodies {
            let life = match &mut b.climate {
                sse_surface::Climate::Star { life, .. } => life,
                sse_surface::Climate::Fixed { then: Some(an), .. } => {
                    if an.life.initial_mass == self.own.initial_mass && !moved(&b.address) {
                        an.was_nearer = Some(self.line.mass_now() / self.own.initial_mass);
                    }
                    &mut an.life
                }
                sse_surface::Climate::Fixed { then: None, .. } => continue,
            };
            if life.initial_mass == self.own.initial_mass {
                **life = self.line.clone();
            }
        }
    }
}

/// What the `star_engines` op is asked.
pub(crate) struct Ask {
    pub system: Address,
    pub now_s: i64,
    pub span_s: Option<i64>,
    pub points: u32,
    pub try_form: Option<TryEngine>,
}

/// One read of a star's engines: its spec with them, and what they do.
pub(crate) struct Read {
    ask: Ask,
    /// How far ahead to follow the star, seconds.
    span_s: i64,
    spec: SystemSpec,
    birth_s: i64,
    course: Arc<Result<Kept, String>>,
}

/// How far ahead a star is followed unless asked, and at most, seconds.
const SPAN_S: i64 = 10_000_000 * sse_core::time::YEAR_S;
const MOST_S: i64 = 200 * SPAN_S;
/// Stars named at the end of each path, and how far out they are looked for.
const BESIDE: usize = 5;
const BESIDE_PC: f64 = 6.0;
/// A human life, years, for saying how small the push is.
const LIFE_YEARS: f64 = 80.0;

impl Read {
    pub fn new(state: &State, ask: Ask) -> Result<Read, Response> {
        let span_s = ask.span_s.unwrap_or(SPAN_S);
        if !(1..=MOST_S).contains(&span_s) {
            return Err(err(
                "bad_request",
                format!("span_s must be more than 0 and at most {MOST_S}"),
            ));
        }
        let facts: Facts = rows_of(&state.facts, &ask.system)
            .map(|(a, r)| (a.clone(), r.clone()))
            .collect();
        let mut spec = crate::adopt::spec_from_facts(&facts, &ask.system).ok_or_else(|| {
            err(
                "unknown_system",
                format!("{} has no star with a mass and an age here", ask.system),
            )
        })?;
        if let Some(t) = &ask.try_form {
            if !is_engine(&t.form) {
                return Err(err(
                    "bad_engine",
                    format!("{}: not a form that pushes a star", t.form),
                ));
            }
            let mut runs =
                runs_of(t.runs.as_ref()).map_err(|e| err("bad_engine", format!("runs: {e}")))?;
            runs.from_s = Some(runs.from_s.unwrap_or(ask.now_s));
            let (name, mut settings) = kind(&t.form);
            settings.extend(t.settings.clone());
            let e = EngineSpec {
                address: t.address.clone().unwrap_or_else(|| "tried".into()),
                name,
                form: t.form.clone(),
                settings,
                runs,
            };
            match spec.engines.iter_mut().find(|x| x.address == e.address) {
                Some(x) => {
                    let name = x.name.clone();
                    *x = EngineSpec { name, ..e };
                }
                None => spec.engines.push(e),
            }
            // The mass the record may hold a kept look-ahead's draw in.
            if let Some(kg) = spec
                .star_address
                .parse()
                .ok()
                .and_then(|a: Address| facts.get(&a))
                .and_then(own_mass_kg)
            {
                spec.star_mass = kg / M_SUN_KG;
            }
        }
        let birth_s = crate::clock::shifted_birth_s(state, &ask.system, spec.birth_s);
        let course = course_of(&spec, birth_s);
        Ok(Read {
            ask,
            span_s,
            spec,
            birth_s,
            course,
        })
    }

    /// The star's age at a universe second, and the second of an age, both
    /// in seconds.
    fn age(&self, at_s: i64) -> f64 {
        at_s.saturating_sub(self.birth_s) as f64
    }
    fn second(&self, age_s: f64) -> i64 {
        self.birth_s.saturating_add(m::round(age_s) as i64)
    }

    fn engine(&self, i: usize, e: &EngineSpec, c: &Course) -> serde_json::Value {
        let now = self.age(self.ask.now_s);
        let spans: Vec<_> = c.spans.iter().filter(|s| s.engine == i).collect();
        // What it gives now, or as it starts where it has not yet.
        let on = spans.iter().find_map(|s| s.row_at(now));
        let row = on.or_else(|| {
            let next = spans.iter().find(|s| s.rows[0].age_s > now);
            next.map(|s| s.rows[0])
        });
        serde_json::json!({
            "address": e.address,
            "name": e.name,
            "form": e.form,
            "figures": FIGURES.iter().map(|f| (f.0, e.figure(f.0))).collect::<BTreeMap<_, _>>(),
            "off": e.runs.off,
            "running": on.is_some(),
            "push_m_s2": row.map(|r| r.push),
            "thrust_n": row.map(|r| r.thrust),
            "mass_flow_kg_s": row.map(|r| r.mass_flow),
            "brightening": row.map(|r| r.brightening),
            "runs": spans.iter().map(|s| serde_json::json!({
                "from_s": self.second(s.rows[0].age_s),
                "to_s": self.second(s.rows[s.rows.len() - 1].age_s),
                "ended": s.ended,
            })).collect::<Vec<_>>(),
        })
    }

    /// Whether the worlds go with the star, and which orbits a long push
    /// could stretch.
    fn follow(&self, c: &Course, now: f64) -> Result<serde_json::Value, String> {
        let Some(f) = follow_course(c, &self.spec.engines)? else {
            return Ok(serde_json::json!({"follow": null, "stirred": []}));
        };
        let mass = c.star.mass_at(f.age_s / MYR_S);
        let left = c.star.undrawn().line.initial_mass / mass;
        let span = c
            .spans
            .iter()
            .map(|s| s.rows[s.rows.len() - 1].age_s.min(now + self.span_s as f64))
            .fold(f64::NEG_INFINITY, f64::max)
            - c.spans
                .iter()
                .map(|s| s.rows[0].age_s)
                .fold(f64::INFINITY, f64::min);
        let mut outside = vec![];
        let mut stirred = vec![];
        for p in &self.spec.planets {
            let a = p.a_au * left;
            if a > f.holds_au {
                outside.push(p.address.clone());
                continue;
            }
            let t = stirs_in(mass, a, f.push)?;
            if t < span {
                stirred.push(serde_json::json!({"address": p.address, "within_s": t}));
            }
        }
        Ok(serde_json::json!({
            "follow": {
                "push_m_s2": f.push,
                "at_s": self.second(f.age_s),
                "holds_au": f.holds_au,
                "outside": outside,
            },
            "stirred": stirred,
        }))
    }

    /// The nearest stars to a place at a date, the star itself left out.
    fn beside(
        &self,
        st: &Stars,
        state: &State,
        pins: &[StarSystem],
        me: &Address,
        at: ([f64; 3], f64),
    ) -> Result<Vec<serde_json::Value>, Response> {
        let read = crate::local_stars::local_stars(
            st,
            state,
            pins,
            crate::local_stars::Ask {
                centre: None,
                position_pc: Some(at.0),
                radius_pc: BESIDE_PC,
                when: at.1,
                systems: &[],
                limit: BESIDE + 1,
                stream_s: None,
            },
        )?;
        let me = me.to_string();
        Ok(read["stars"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|s| s["address"] != me.as_str())
            .take(BESIDE)
            .map(|s| {
                serde_json::json!({
                    "address": s["address"],
                    "distance_pc": s["distance_pc"],
                    "phase": s["phase"],
                    "teff_k": s["teff_k"],
                    "luminosity_lsun": s["luminosity_lsun"],
                })
            })
            .collect())
    }

    // plumbing: runs the kept course and path and says them in a screen's units.
    pub fn answer(&self, st: &Stars, state: &State) -> Result<serde_json::Value, Response> {
        let bad = |e: String| err("engine_failed", e);
        let kept = match &*self.course {
            Ok(k) => k,
            Err(e) => return Err(bad(e.clone())),
        };
        let now_age = self.age(self.ask.now_s);
        // The galaxy's own line, which star paths are read on in Myr.
        let line_now = crate::cosmos::galaxy_now_s()?;
        let on_line = |at_s: i64| crate::clock::galaxy_s(line_now, at_s) / MYR_S;
        let t0 = on_line(self.ask.now_s);
        let mut out = serde_json::json!({
            "system": self.ask.system.to_string(),
            "star": null,
            "star_address": self.spec.star_address,
            "now_s": self.ask.now_s,
            "span_s": self.span_s,
            "engines": [],
            "faults": [],
            "follow": null,
            "stirred": [],
            "path": [],
        });
        let Some(c) = kept.0.as_ref() else {
            return Ok(out);
        };
        let engines = &self.spec.engines;
        out["engines"] = engines
            .iter()
            .enumerate()
            .map(|(i, e)| {
                let mut said = self.engine(i, e, c);
                let row = e.address.parse().ok().and_then(|a| state.facts.get(&a));
                // The design as written, for a screen to change its form only.
                said["design"] = serde_json::json!(row.and_then(|r| r.get("construct.design")));
                said
            })
            .collect();
        out["faults"] = serde_json::json!(c.faults);
        for (k, v) in self
            .follow(c, now_age)
            .map_err(bad)?
            .as_object()
            .into_iter()
            .flatten()
        {
            out[k] = v.clone();
        }
        let end = now_age + self.span_s as f64;
        let seen = |s: &AgeingStar, age: f64| {
            let x = s.state_at(age / MYR_S);
            serde_json::json!({
                "mass_msun": x.mass,
                "luminosity_lsun": x.star.luminosity,
                "teff_k": x.star.teff,
                "phase": x.star.phase.label(),
                "dies_s": self.second(s.clock().t_end * MYR_S),
            })
        };
        out["star_then"] = serde_json::json!({
            "now": seen(&c.star, now_age),
            "without": seen(c.star.undrawn(), end),
            "with": seen(&c.star, end),
        });
        let Some((star, _)) = crate::slot::slot_of(state, &self.ask.system) else {
            out["why"] = "no star slot yet: a system is given one when it is adopted".into();
            return Ok(out);
        };
        let Some(mut pin) = crate::slot::pinned(state, &star) else {
            return Err(err("bad_record", format!("{star}: not pinned")));
        };
        // The engines asked about, not only the record's.
        pin.orbit.pushed = path_of(
            &pin.orbit,
            &pushes_of(c, engines, born_on_line(self.birth_s)?),
        )
        .map_err(bad)?;
        out["star"] = star.to_string().into();
        let o = &pin.orbit;
        let far = |a: [f64; 3], b: [f64; 3]| [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        let size = |v: [f64; 3]| m::sqrt(v.iter().map(|x| x * x).sum());
        let n = self.ask.points.clamp(2, 400);
        // The stars round it now turn about the galaxy together, so a path is
        // also given against a frame that turns with them: its axes are the
        // star map's.
        let home = o.xyz(t0);
        let axes = crate::sky::axes(home);
        let turning = crate::local_stars::lsr(st, home);
        let r2 = home[0] * home[0] + home[1] * home[1];
        let spin = (home[0] * turning[1] - home[1] * turning[0]) / r2.max(1e-12);
        let here = |p: [f64; 3], t: f64| {
            let turn = -spin * (t - t0);
            let (s, c) = (m::sin(turn), m::cos(turn));
            let back = [c * p[0] - s * p[1], s * p[0] + c * p[1], p[2]];
            let d = far(back, home);
            axes.map(|a| (0..3).map(|j| d[j] * a[j]).sum::<f64>())
        };
        out["path"] = (0..n)
            .map(|k| {
                let ahead = self.span_s as f64 * f64::from(k) / f64::from(n - 1);
                let at_s = self.ask.now_s.saturating_add(m::round(ahead) as i64);
                let t = on_line(at_s);
                let (free, pushed) = (o.free_xyz(t), o.xyz(t));
                let apart = far(pushed, free);
                // Toward the centre, along the turning, north.
                let r = m::hypot(free[0], free[1]).max(1e-12);
                let (c, s) = (free[0] / r, free[1] / r);
                let along = [
                    -c * apart[0] - s * apart[1],
                    spin.signum() * (c * apart[1] - s * apart[0]),
                    apart[2],
                ];
                serde_json::json!({
                    "at_s": at_s,
                    "free_pc": free,
                    "pushed_pc": pushed,
                    "free_here": here(free, t),
                    "pushed_here": here(pushed, t),
                    "apart_pc": size(apart),
                    "apart": along,
                    "faster_kms": size(far(o.velocity(t), o.free_velocity(t)))
                        * sse_core::sheet::PC / MYR_S / 1000.0,
                })
            })
            .collect();
        // One human life from now, or from the first start still to come: a
        // steady push, so half its square and its product with the time.
        let begins = c.spans.iter().map(|s| s.rows[0].age_s);
        let from = if c.spans.iter().any(|s| s.row_at(now_age).is_some()) {
            Some(now_age)
        } else {
            begins.filter(|t| *t > now_age).min_by(f64::total_cmp)
        };
        if let Some(from) = from {
            let push = c.push_at(engines, from);
            let s = LIFE_YEARS * sse_core::sheet::YR_JULIAN;
            out["lifetime"] = serde_json::json!({
                "years": LIFE_YEARS,
                "moved_km": 0.5 * push * s * s / 1000.0,
                "speed_m_s": push * s,
            });
        }
        let t1 = on_line(self.ask.now_s.saturating_add(self.span_s));
        let pins = crate::cosmos::star_pins(state)?;
        out["beside"] = serde_json::json!({
            "free": self.beside(st, state, &pins, &star, (o.free_xyz(t1), t1))?,
            "pushed": self.beside(st, state, &pins, &star, (o.xyz(t1), t1))?,
        });
        Ok(out)
    }
}
