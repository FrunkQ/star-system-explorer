//! EXPERIMENT: several kernels work out one kernel's answers (kept-results design 3.7, KR4).
//!
//! The **master** holds the universe. Asked something ([`Kernel::ask`]), it runs the ask as always, but where it would
//! work out a slow stage whose result it does not keep, it writes the stage's whole record down as a [`Task`] and goes
//! on to the next. If anything was written down the half-made answer is thrown away and the asker waits on a ticket.
//! **Workers** are kernels with the same physics and no universe: each takes a job, works it out and hands the result
//! back, and the master files it in its one kept-results store. When a ticket's tasks are all in, the master runs the
//! ask again and finds them kept.
//!
//! So a worker can only change how long an answer takes. A result is filed under the hash of the kernel build, the
//! physics, the constants and the whole record, worked out again by the worker from the record it received: a result
//! for anything else is refused ([`Kernel::job_done`]) and the master works that task out itself. So it does the task of
//! a worker that stopped ([`Kernel::worker_gone`]): most stop for want of memory, and the next worker would too. No order
//! of finishing,
//! number of workers or lost worker can reach an answer.
//!
//! **What runs beside what** ([`Queue::next`]). A task is made only once its record can be written, so once the results
//! it is made from are in: a world's tiles are not known until every world of its system has its envelope (a moon's
//! ground takes ice from its siblings' plumes). A tile also needs its world's atlas, which is slow to make and too
//! tangled to send, so it stays on the kernel that made it: the first tile makes it, and the rest wait for that kernel,
//! unless enough of them wait to be worth making it again on another.

use crate::{err, Kernel, Request, Response};
use serde::{Deserialize, Serialize};
use sse_core::{Address, Seed};
use sse_kept::Key;
use sse_physics::starts::Noted;
use sse_surface::atlas::{Refusal, Tile, TileKey};
use sse_surface::kept::{AtlasAsk, AtlasTile, Channel, Envelope, GroundAtlas, TileAsk};
use sse_surface::survey::SurveyOptions;
use sse_surface::{Body, SurfaceEnvelope, SurfaceSettings, SurveyState};
use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;

/// The record of a world's ground atlas, whole: [`AtlasAsk`] without the stack's settings, which the worker has.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct Ground {
    body: Body,
    seed: Seed,
    at_s: i64,
    opts: SurveyOptions,
    measured: Option<String>,
}

impl Ground {
    fn of(a: &AtlasAsk<'_>) -> Self {
        Ground {
            body: a.body.clone(),
            seed: *a.seed,
            at_s: a.at_s(),
            opts: a.opts().clone(),
            measured: a.measured.map(String::from),
        }
    }
}

/// The record of a read of the sky from a place, whole.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct Sky {
    pub seed: Seed,
    pub root: Address,
    pub home: crate::cosmos::Galaxies,
    pub pins: Vec<sse_cosmos::stars::StarSystem>,
    /// The campaign's now, the date of an ask that names none.
    pub at_s: i64,
    pub of: Of,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) enum Of {
    Stars(crate::sky::Ask),
    Glow(crate::glow::Ask),
}

impl Sky {
    /// What a kernel that read it is warm for: this place, and this part of the sky from it.
    fn place(&self) -> Key {
        let mut h = sse_kept::Hashing::new("sse-kernel.sky-place");
        let r = match &self.of {
            Of::Stars(a) => h.value(&("stars", &a.observer, a.position_pc, a.part)),
            Of::Glow(a) => h.value(&("glow", a.position_pc, a.part)),
        };
        r.expect("plain data");
        h.finish()
    }
}

/// A piece of an answer, with the byte segments it set aside where the ask came on the lane.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct Piece(serde_json::Value, Vec<(String, Vec<u8>)>);
impl sse_kept::Weigh for Piece {
    fn bytes(&self) -> usize {
        // About: the numbers as they are held.
        sse_kept::by_serde(&self.0).0 + self.1.iter().map(|s| s.1.len()).sum::<usize>()
    }
    fn fingerprint(&self) -> Key {
        sse_kept::by_serde(self).1
    }
}

struct SkyRead;
impl sse_kept::Stage for SkyRead {
    const ID: &'static str = "sky.read";
    const VERSION: u32 = 1;
    /// The record, and whether its bytes go on the lane.
    type Ask<'a> = (&'a Sky, bool);
    type Out = Result<Piece, String>;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |(sky, lane)| {
        let (r, segs) = if *lane {
            crate::lane::open(|| sky.read())
        } else {
            (sky.read(), vec![])
        };
        let segs = segs
            .into_iter()
            .map(|s| (s.dtype.into(), s.bytes))
            .collect();
        Ok(Piece(r.map_err(|e| format!("{e:?}"))?, segs))
    };
}

/// A read of the sky, from a worker where there are any. (Not kept when read here: the screen keeps its skies.)
pub(crate) fn sky(s: Sky) -> Result<serde_json::Value, Response> {
    // Looked at before the store is: a field left out of the record is not in its key either.
    if !planning() || !crosses(&s) {
        return s.read();
    }
    let lane = crate::lane::is_open();
    let Some(key) = sse_kept::key::<SkyRead>(&(&s, lane)) else {
        return s.read();
    };
    if let Some(r) = sse_kept::held::<SkyRead>(&key) {
        if let Ok(Piece(v, segs)) = &*r {
            if crate::lane::take_up(segs) {
                return Ok(v.clone());
            }
        }
    } else if !sse_kept::holds_key(&key) && !at_home(&key) {
        want(Wanted {
            key,
            ground: None,
            warm: Some(s.place()),
            work: Work::Sky(Box::new(s), lane),
        });
        return Ok(serde_json::Value::Null);
    }
    s.read()
}

/// The record of a giant's cells seen from above (the weather op's coloured `field` and `patch`), whole but for the data
/// sheet, which every kernel holds: its fingerprint stands for it.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct Cells {
    want: String,
    conditions: serde_json::Value,
    spring_day: Option<f64>,
    day: f64,
    tile: Option<[u32; 4]>,
    n: Option<u32>,
    lat: f64,
    lon: f64,
    half_km: Option<f64>,
    pins: Vec<serde_json::Value>,
    sources: Option<serde_json::Value>,
    light_t_k: Option<f64>,
    seen_only: bool,
}

/// The data sheet, and its fingerprint worked out once.
type Sheet = (Arc<sse_reference::Reference>, [u8; 32]);
fn told_apart(sheet: &Arc<sse_reference::Reference>) -> Sheet {
    thread_local! {
        static LAST: RefCell<Option<Sheet>> = const { RefCell::new(None) };
    }
    LAST.with_borrow_mut(|last| match last {
        Some(x) if Arc::ptr_eq(&x.0, sheet) => x.clone(),
        _ => last
            .insert((sheet.clone(), sse_kept::by_serde(&**sheet).1 .0))
            .clone(),
    })
}

#[derive(Serialize)]
pub(crate) struct CellsAsk<'a> {
    of: &'a Cells,
    #[serde(skip)]
    sheet: &'a Arc<sse_reference::Reference>,
    sheet_is: [u8; 32],
}

struct CellsRead;
impl sse_kept::Stage for CellsRead {
    const ID: &'static str = "weather.cells";
    const VERSION: u32 = 1;
    /// The page lays them into the giant's face and asks no more.
    const HANDED_OVER: bool = true;
    type Ask<'a> = CellsAsk<'a>;
    type Out = Result<Piece, String>;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |ask| {
        let c = ask.of.clone();
        let r = crate::weather::weather(crate::weather::Ask {
            want: c.want,
            world: None,
            conditions: Some(c.conditions),
            day: c.day,
            tile: c.tile,
            n: c.n,
            lat: c.lat,
            lon: c.lon,
            half_km: c.half_km,
            span_days: 0.0,
            pins: c.pins,
            sources: c.sources,
            block: None,
            epoch_myr: 0.0,
            raisers: None,
            spring_day: c.spring_day,
            sheet: ask.sheet.clone(),
            colour: true,
            seen_only: c.seen_only,
            light_t_k: c.light_t_k,
            ground: None,
            frozen_sea: false,
            atlas: Default::default(),
            dose_sv_s: None,
            map: None,
        });
        match r {
            Ok(Response::WeatherRead {
                world,
                provenance,
                data,
                ..
            }) => Ok(Piece(serde_json::json!([world, provenance, data]), vec![])),
            other => Err(format!("{other:?}")),
        }
    };
}

/// A giant's cells seen from above, from a worker where there are any: a face is some 18 such reads, each as long as the
/// next. None: work them out here.
pub(crate) fn cells(a: &crate::weather::Ask) -> Option<Result<Response, Response>> {
    let coloured = a.colour && a.block.is_none() && matches!(&a.want[..], "field" | "patch");
    if !planning() || !coloured {
        return None;
    }
    let conditions = a.conditions.clone()?;
    let c: sse_weather::Conditions = serde_json::from_value(conditions.clone()).ok()?;
    if !sse_weather::giants::is_giant(&c) {
        return None; // its ground tells it where it rains, and that stays here
    }
    let of = Cells {
        want: a.want.clone(),
        conditions,
        spring_day: a.spring_day,
        day: a.day,
        tile: a.tile,
        n: a.n,
        lat: a.lat,
        lon: a.lon,
        half_km: a.half_km,
        pins: a.pins.clone(),
        sources: a.sources.clone(),
        light_t_k: a.light_t_k,
        seen_only: a.seen_only,
    };
    let (sheet, sheet_is) = told_apart(&a.sheet);
    let key = sse_kept::key::<CellsRead>(&CellsAsk {
        of: &of,
        sheet: &sheet,
        sheet_is,
    })?;
    if let Some(r) = sse_kept::held::<CellsRead>(&key) {
        let Ok(Piece(v, _)) = &*r else { return None };
        let world = v[0].as_str()?.to_string();
        return Some(Ok(Response::WeatherRead {
            want: of.want,
            world,
            provenance: v[1].clone(),
            data: v[2].clone(),
        }));
    }
    if sse_kept::holds_key(&key) || at_home(&key) || !crosses(&of) {
        return None;
    }
    want(Wanted {
        key,
        ground: None,
        warm: None,
        work: Work::Cells(Box::new(of)),
    });
    // Never seen: the half-made answer is thrown away.
    Some(Err(err("needs_files", "worked out by other kernels")))
}

/// Whether a record arrives as it left, every field of it: some are worked out and laid on, and never written down (a
/// star's `afar`, `drawn` and `pushed`). One that does not is worked out where it is.
// ponytail: a campaign with a structure round a pinned star reads its skies on one kernel; send what is laid on if that is slow
fn crosses<T: Serialize + serde::de::DeserializeOwned + std::fmt::Debug>(x: &T) -> bool {
    let back = serde_json::to_vec(x).and_then(|b| serde_json::from_slice::<T>(&b));
    back.is_ok_and(|y| format!("{x:?}") == format!("{y:?}"))
}

/// One piece of work, as it is sent.
#[derive(Clone, Debug, Serialize, Deserialize)]
enum Work {
    Envelope(Box<Body>),
    Tile {
        at: TileKey,
        season: Option<f64>,
        samples: Option<u32>,
    },
    Sky(Box<Sky>, bool),
    Cells(Box<Cells>),
}

/// What comes back: the key the worker filed it under, and the result. None where it could not be worked out there.
#[derive(Debug, Serialize, Deserialize)]
enum Made {
    #[serde(with = "whole_envelope")]
    Envelope(Box<SurfaceEnvelope>),
    Tile(Box<Result<Tile, Refusal>>),
    Sky(Result<Piece, String>),
    Cells(Result<Piece, String>),
}
#[derive(Serialize, Deserialize)]
struct Done {
    key: [u8; 32],
    made: Option<Made>,
    /// The flows that ran for it, for the master's own notes.
    noted: Noted,
    /// How long each run of bytes is that follows: the bulky numbers, taken out of `made` in one order.
    runs: Vec<usize>,
}

/// A world's envelope with the figure it does not write out (`lumps_m`): one that arrives without it is not the same.
mod whole_envelope {
    use serde::{Deserialize, Deserializer, Serialize, Serializer};
    use sse_surface::SurfaceEnvelope;
    pub fn serialize<S: Serializer>(e: &SurfaceEnvelope, s: S) -> Result<S::Ok, S::Error> {
        (e, e.lumps_m).serialize(s)
    }
    pub fn deserialize<'d, D: Deserializer<'d>>(d: D) -> Result<Box<SurfaceEnvelope>, D::Error> {
        let (mut e, lumps_m) = <(Box<SurfaceEnvelope>, f64)>::deserialize(d)?;
        e.lumps_m = lumps_m;
        Ok(e)
    }
}

impl Made {
    /// The bulky numbers in it, always in this order. One left out here still travels, only more slowly.
    fn runs(&mut self) -> Vec<&mut dyn Channel> {
        match self {
            Made::Tile(t) => match &mut **t {
                Ok(t) => t.channels().into_iter().map(|c| c.1).collect(),
                Err(_) => vec![],
            },
            Made::Sky(Ok(p)) => {
                p.1.iter_mut()
                    .map(|s| &mut s.1 as &mut dyn Channel)
                    .collect()
            }
            _ => vec![],
        }
    }
}

impl Done {
    /// Its length, itself, then the runs of bytes end to end.
    fn send(mut self) -> Vec<u8> {
        let runs: Vec<Vec<u8>> = self
            .made
            .iter_mut()
            .flat_map(Made::runs)
            .map(|r| r.take())
            .collect();
        self.runs = runs.iter().map(Vec::len).collect();
        // What is not runs, that is; a read of the sky or of a giant's cells is JSON already.
        let whole = |m: &Made| matches!(m, Made::Sky(_) | Made::Cells(_)) || crosses(m);
        if !self.made.as_ref().is_none_or(whole) {
            return Done { made: None, ..self }.send();
        }
        let head = serde_json::to_vec(&self).expect("plain data");
        let mut out = (head.len() as u32).to_le_bytes().to_vec();
        out.extend(head);
        out.extend(runs.into_iter().flatten());
        out
    }

    /// None if it is not whole.
    fn receive(b: &[u8]) -> Option<Self> {
        let (n, rest) = b.split_first_chunk::<4>()?;
        let (head, mut rest) = rest.split_at_checked(u32::from_le_bytes(*n) as usize)?;
        let mut d: Done = serde_json::from_slice(head).ok()?;
        let lens = std::mem::take(&mut d.runs);
        let runs = d.made.as_mut().map_or(vec![], Made::runs);
        if runs.len() != lens.len() {
            return None;
        }
        for (r, n) in runs.into_iter().zip(lens) {
            let (mine, after) = rest.split_at_checked(n)?;
            r.put(mine);
            rest = after;
        }
        Some(d)
    }
}

struct Wanted {
    key: Key,
    /// A tile's atlas, by its key, and what makes it.
    ground: Option<(Key, Arc<Ground>)>,
    /// What a kernel that did this is quicker at next time.
    warm: Option<Key>,
    work: Work,
}

struct Plan {
    /// The tasks the ask being run would need.
    wants: Vec<Wanted>,
    /// Those given out for it already, all over now. One not kept came back undone, or was dropped since: worked out here.
    had: BTreeSet<Key>,
}

thread_local! {
    /// While a master with workers runs an ask.
    static PLAN: RefCell<Option<Plan>> = const { RefCell::new(None) };
}

fn planning() -> bool {
    PLAN.with_borrow(Option::is_some)
}
fn at_home(key: &Key) -> bool {
    PLAN.with_borrow(|p| p.as_ref().is_some_and(|p| p.had.contains(key)))
}
fn want(w: Wanted) {
    PLAN.with_borrow_mut(|p| p.as_mut().expect("planning").wants.push(w));
}

/// Every world's envelope wanted at once. The ask stops here until they are in: all that follows is made from them.
pub(crate) fn envelopes(s: &SurfaceSettings, bodies: &[Body]) -> Result<(), Response> {
    if !planning() {
        return Ok(());
    }
    let mut any = false;
    for b in bodies {
        let key = sse_kept::key::<Envelope>(&(s.envelope_settings(), b));
        if let Some(key) = key.filter(|k| !sse_kept::holds_key(k) && !at_home(k) && crosses(b)) {
            any = true;
            want(Wanted {
                key,
                ground: None,
                warm: None,
                work: Work::Envelope(Box::new(b.clone())),
            });
        }
    }
    if any {
        // Never seen: the half-made answer is thrown away.
        return Err(err("needs_files", "worked out by other kernels"));
    }
    Ok(())
}

/// A tile the master need not make its world's atlas for: one it keeps. While planning, one it does not keep is
/// wanted and refused. None: work it out here.
pub(crate) fn tile(
    ask: &AtlasAsk<'_>,
    at: TileKey,
    season: Option<f64>,
    samples: Option<u32>,
) -> Option<Result<Arc<Result<Tile, Refusal>>, String>> {
    let atlas = sse_kept::key::<GroundAtlas>(ask)?;
    let key = TileAsk::key_in(atlas, at, SurveyState::Surveyed, season, samples)?;
    if let Some(t) = sse_kept::held::<AtlasTile>(&key) {
        return Some(Ok(t));
    }
    if !planning() || sse_kept::holds_key(&key) || at_home(&key) {
        return None;
    }
    let made = PLAN.with_borrow(|p| {
        let p = p.as_ref()?;
        let same = |w: &Wanted| w.ground.clone().filter(|g| g.0 == atlas);
        p.wants.iter().rev().find_map(same)
    });
    let ground = match made {
        Some(g) => g,
        None => (atlas, Arc::new(Some(Ground::of(ask)).filter(crosses)?)),
    };
    want(Wanted {
        key,
        ground: Some(ground),
        warm: None,
        work: Work::Tile {
            at,
            season,
            samples,
        },
    });
    Some(Err("waiting".into()))
}

/// A task waiting or being worked out.
struct Task {
    ground: Option<(Key, Arc<Ground>)>,
    warm: Option<Key>,
    work: Work,
    /// The worker it is on.
    on: Option<u32>,
    tickets: BTreeSet<u32>,
}

#[derive(Default)]
struct Ticket {
    left: usize,
    /// Every task it has waited for: none is given out for it twice.
    had: BTreeSet<Key>,
    /// What ran for it on other kernels, to be noted at its own date.
    noted: Vec<Noted>,
}

/// How the work went, for the timings.
#[derive(Clone, Default, Debug, Serialize)]
pub struct Went {
    pub tasks: u64,
    /// Atlases made on a second kernel or later, so that more tiles could be cut at once.
    pub atlases_again: u64,
    pub refused: u64,
    /// Tasks handed back by workers that stopped.
    pub lost: u64,
}

/// The master's queue of tasks, and which worker has what. No clock and no draw: what it hands out depends only on what
/// it was told, and nothing it does can reach an answer.
#[derive(Default)]
pub struct Queue {
    /// In the order asked for: the first asked is the first handed out.
    tasks: BTreeMap<u64, (Key, Task)>,
    by_key: BTreeMap<Key, u64>,
    next_task: u64,
    tickets: BTreeMap<u32, Ticket>,
    next_ticket: u32,
    /// The atlases each worker has made, and the places it is warm for.
    grounds: BTreeMap<u32, BTreeSet<Key>>,
    went: Went,
}

/// Whether an atlas is worth making again on another kernel: `n` tiles wait for it and `h` kernels have it. One costs as
/// much as 1 to 6 tiles, by world, and some 100 MB while it is made, so those that have it must be longer over their
/// tiles than that. Never for the six faces of a globe: the next world is asked for a moment after one is done.
fn worth_again(n: usize, h: usize) -> bool {
    h == 0 || n > 6 * h
}

impl Queue {
    fn add(&mut self, ticket: u32, wants: Vec<Wanted>) {
        let t = self.tickets.entry(ticket).or_default();
        for w in wants {
            if !t.had.insert(w.key) {
                continue; // the same tile asked for twice
            }
            t.left += 1;
            let id = *self.by_key.entry(w.key).or_insert(self.next_task);
            if id == self.next_task {
                self.next_task += 1;
                self.went.tasks += 1;
                let task = Task {
                    ground: w.ground,
                    warm: w.warm,
                    work: w.work,
                    on: None,
                    tickets: BTreeSet::new(),
                };
                self.tasks.insert(id, (w.key, task));
            }
            self.tasks
                .get_mut(&id)
                .expect("just put")
                .1
                .tickets
                .insert(ticket);
        }
    }

    /// Tiles waiting for each atlas, and how many workers have it.
    fn atlases(&self) -> BTreeMap<Key, (usize, usize)> {
        let mut out: BTreeMap<Key, (usize, usize)> = BTreeMap::new();
        for (_, t) in self.tasks.values().filter(|(_, t)| t.on.is_none()) {
            if let Some((a, _)) = &t.ground {
                out.entry(*a).or_default().0 += 1;
            }
        }
        for (a, x) in &mut out {
            x.1 = self.grounds.values().filter(|g| g.contains(a)).count();
        }
        out
    }

    /// The task worker `w` should do next: a tile of a world it has the atlas of (finish a world before starting
    /// another), else the first asked for that can start.
    fn next(&mut self, w: u32) -> Option<(Key, u64)> {
        let mine = self.grounds.entry(w).or_default().clone();
        let atlases = self.atlases();
        let waiting = || self.tasks.iter().filter(|(_, (_, t))| t.on.is_none());
        let atlas = |t: &Task| t.ground.as_ref().map(|g| g.0);
        let held = |t: &Task| atlas(t).or(t.warm).is_some_and(|k| mine.contains(&k));
        let starts = |t: &Task| atlas(t).is_none_or(|a| atlases[&a].1 == 0);
        let again = |t: &Task| match &t.ground {
            None => false,
            Some((a, _)) => worth_again(atlases[a].0, atlases[a].1),
        };
        // A place some kernel is warm for is left to it while there is anything else to start.
        let elsewhere = |t: &Task| {
            t.warm
                .is_some_and(|k| self.grounds.values().any(|g| g.contains(&k)))
        };
        let id = *waiting()
            .find(|(_, (_, t))| held(t))
            .or_else(|| waiting().find(|(_, (_, t))| starts(t) && !elsewhere(t)))
            .or_else(|| waiting().find(|(_, (_, t))| starts(t)))
            .or_else(|| waiting().find(|(_, (_, t))| again(t)))?
            .0;
        let (key, t) = self.tasks.get_mut(&id).expect("found");
        t.on = Some(w);
        if let Some((a, _)) = &t.ground {
            if self.grounds.get_mut(&w).expect("put above").insert(*a) && atlases[a].1 > 0 {
                self.went.atlases_again += 1;
            }
        }
        if let Some(k) = t.warm {
            self.grounds.get_mut(&w).expect("put above").insert(k);
        }
        Some((*key, id))
    }

    /// How many more workers than those busy now could start something at once.
    fn wanted(&self) -> usize {
        let free = |(_, t): &&(Key, Task)| t.on.is_none() && t.ground.is_none();
        let atlases = self.atlases().into_values().map(|(mut n, mut h)| {
            let had = h;
            while n > 0 && worth_again(n, h) {
                (n, h) = (n - 1, h + 1);
            }
            h - had
        });
        self.tasks.values().filter(free).count() + atlases.sum::<usize>()
    }

    /// A task is over: the tickets that waited for nothing else.
    fn over(&mut self, key: &Key, noted: Noted) -> Vec<u32> {
        let Some(id) = self.by_key.remove(key) else {
            return vec![];
        };
        let (_, t) = self.tasks.remove(&id).expect("by its key");
        let mut ready = vec![];
        // One kernel would have worked it out for the first that asked.
        let first = t.tickets.first().and_then(|n| self.tickets.get_mut(n));
        if let Some(k) = first {
            k.noted.push(noted);
        }
        for n in t.tickets {
            let Some(k) = self.tickets.get_mut(&n) else {
                continue;
            };
            k.left -= 1;
            if k.left == 0 {
                ready.push(n);
            }
        }
        ready
    }
}

/// What [`Kernel::ask`] gives.
pub enum Asked {
    /// The answer, with its segments where it was asked on the lane.
    Answer(String, Vec<crate::lane::Segment>),
    /// Ask again with this ticket once [`Kernel::job_done`] says it is ready.
    Waiting(u32),
}

impl Kernel {
    /// Answer `req`, or give the slow parts of the answer out as jobs and wait for them. `ticket`: this ask has waited.
    pub fn ask(&mut self, req: &str, lane: bool, ticket: Option<u32>) -> Asked {
        let answer = |k: &mut Kernel| {
            if lane {
                k.handle_lane(req)
            } else {
                (k.handle_json(req), vec![])
            }
        };
        let mut held = ticket.and_then(|n| self.queue.tickets.remove(&n));
        if let Some(t) = &mut held {
            let _in_force = sse_physics::Scope::new(&self.physics);
            std::mem::take(&mut t.noted)
                .into_iter()
                .for_each(Noted::put);
        }
        let reads = serde_json::from_str::<Request>(req).is_ok_and(|r| r.def().reads);
        if !reads {
            let (text, segs) = answer(self);
            return Asked::Answer(text, segs);
        }
        let had = held.as_ref().map_or_else(BTreeSet::new, |t| t.had.clone());
        PLAN.set(Some(Plan { wants: vec![], had }));
        let (text, segs) = answer(self);
        let wants = PLAN.take().map_or(vec![], |p| p.wants);
        if wants.is_empty() {
            return Asked::Answer(text, segs);
        }
        let n = ticket.unwrap_or_else(|| {
            self.queue.next_ticket += 1;
            self.queue.next_ticket
        });
        self.queue.tickets.insert(n, held.unwrap_or_default());
        self.queue.add(n, wants);
        Asked::Waiting(n)
    }

    /// The next job for worker `w`, as bytes to send it; none while everything left waits for another worker.
    pub fn next_job(&mut self, w: u32) -> Option<Vec<u8>> {
        let (_, id) = self.queue.next(w)?;
        let (_, t) = &self.queue.tasks[&id];
        Some(serde_json::to_vec(&(t.ground.as_ref().map(|g| &*g.1), &t.work)).expect("plain data"))
    }

    /// How many more workers could start something now.
    pub fn workers_wanted(&self) -> usize {
        self.queue.wanted()
    }

    /// File what worker `w` made. Gives the tickets to ask again.
    pub fn job_done(&mut self, w: u32, bytes: &[u8]) -> Vec<u32> {
        let mine = |t: &(Key, Task)| t.1.on == Some(w);
        let Some(key) = self.queue.tasks.values().find(|t| mine(t)).map(|t| t.0) else {
            return vec![];
        };
        // Only the very result asked for is ever filed: the same build, physics, constants and record.
        let (made, noted) = Done::receive(bytes)
            .filter(|d| d.key == key.0)
            .map_or_else(Default::default, |d| (d.made, d.noted));
        match made {
            Some(Made::Envelope(e)) => self.kept.file::<Envelope>(key, *e),
            Some(Made::Tile(t)) => self.kept.file::<AtlasTile>(key, *t),
            Some(Made::Sky(s)) => self.kept.file::<SkyRead>(key, s),
            Some(Made::Cells(s)) => self.kept.file::<CellsRead>(key, s),
            None => self.queue.went.refused += 1,
        }
        self.queue.over(&key, noted)
    }

    /// Worker `w` is gone (closed, or stopped), and with it the atlases it had made. Its task is not tried on another: it
    /// is over, and whoever asks again works it out here. Gives the tickets to ask again, as [`Kernel::job_done`].
    pub fn worker_gone(&mut self, w: u32) -> Vec<u32> {
        self.queue.grounds.remove(&w);
        let its = self.queue.tasks.values().find(|t| t.1.on == Some(w));
        let Some(key) = its.map(|t| t.0) else {
            return vec![];
        };
        self.queue.went.lost += 1;
        self.queue.over(&key, Noted::default())
    }

    pub fn went(&self) -> &Went {
        &self.queue.went
    }

    /// On a worker: work a job out. The key is worked out here, from the record as it arrived.
    pub fn run_job(&mut self, job: &[u8]) -> Vec<u8> {
        let physics = self.physics.clone();
        // A browser kernel never gives back the most it has held, so a worker holds little: nothing to edit blocks with,
        // and working for the one world it is on.
        self.base_physics = Default::default();
        let done = match serde_json::from_slice::<(Option<Ground>, Work)>(job) {
            Ok((ground, work)) => self.standing(|| run(ground, work, &self.observe.reference)),
            Err(_) => None,
        };
        self.kept.cool(1);
        let (key, made) = done.map_or(([0; 32], None), |(k, m)| (k.0, Some(m)));
        Done {
            key,
            made,
            noted: Noted::take(&physics),
            runs: vec![],
        }
        .send()
    }

    /// Run `f` with this kernel's physics, constants and store in force, as [`Kernel::handle`] runs a call that names no
    /// date. (Constants with a history are read at the call's date: a worker's key then differs, and is refused.)
    fn standing<R>(&self, f: impl FnOnce() -> R) -> R {
        let physics = self.physics.clone();
        let _in_force = sse_physics::Scope::new(&physics);
        let ctx = sse_kept::Context {
            stamp: self.stamp.clone(),
            physics: Key(physics.hash().0),
        };
        sse_physics::with(&physics, physics.constants(), || {
            sse_kept::with(&self.kept, ctx, f)
        })
    }

    /// What makes a worker for this kernel in the same program, called where the worker is to run: a kernel with the same
    /// physics and build, and no universe.
    pub fn worker(&self) -> impl FnOnce() -> Kernel + Send + 'static {
        let (physics, stamp) = (self.physics.clone(), self.stamp.clone());
        let sheet = self.observe.reference.clone();
        #[cfg(test)]
        let reference = crate::cosmos::is_reference_home();
        move || {
            #[cfg(test)]
            if reference {
                crate::cosmos::use_reference_home();
            }
            let mut k = Kernel::new();
            (k.physics, k.stamp) = (Arc::new(physics.again()), stamp);
            k.observe.reference = sheet;
            k.kept.set_mode(sse_kept::Mode::On);
            k
        }
    }
}

/// A stage's result for the kernel that asked, which keeps it: not kept here as well. None if it lacks a file still to be
/// fetched.
fn make<S: sse_kept::Stage>(ask: &S::Ask<'_>) -> Option<(Key, S::Out)> {
    let (key, before) = (sse_kept::key::<S>(ask)?, sse_kept::partials());
    let out = (S::WORK)(ask);
    (sse_kept::partials() == before).then_some((key, out))
}

fn run(
    ground: Option<Ground>,
    work: Work,
    sheet: &Arc<sse_reference::Reference>,
) -> Option<(Key, Made)> {
    let s = sse_surface::settings();
    match work {
        Work::Envelope(b) => {
            let (key, e) = make::<Envelope>(&(s.envelope_settings(), &*b))?;
            Some((key, Made::Envelope(Box::new(e))))
        }
        Work::Tile {
            at,
            season,
            samples,
        } => {
            let g = ground?;
            // A real world's heights still to be fetched: the host fetches them and runs the job again.
            if let Some(id) = &g.measured {
                sse_surface::measured::load(id).ok()?;
            }
            // The world's envelope ran for the kernel that asked long since; what its ground runs (a vent's flows) is news.
            sse_surface::envelope(&s, &g.body);
            Noted::take(&*sse_physics::now()?);
            let atlas = sse_surface::kept::atlas(&AtlasAsk::at(
                &s,
                sse_surface::detail::Level::Orbit,
                &g.body,
                &g.seed,
                g.at_s,
                &g.opts,
                g.measured.as_deref(),
            ));
            let ask = TileAsk::of_survey(&atlas, at, SurveyState::Surveyed, season)
                .ok()?
                .coarse(samples);
            let (key, t) = make::<AtlasTile>(&ask)?;
            Some((key, Made::Tile(Box::new(t))))
        }
        Work::Sky(s, lane) => {
            let (key, r) = make::<SkyRead>(&(&*s, lane))?;
            // An ask the sky refuses is answered by the master, in the op's own words.
            r.as_ref().ok()?;
            Some((key, Made::Sky(r)))
        }
        Work::Cells(c) => {
            let (key, r) = make::<CellsRead>(&CellsAsk {
                of: &c,
                sheet,
                sheet_is: told_apart(sheet).1,
            })?;
            r.as_ref().ok()?;
            Some((key, Made::Cells(r)))
        }
    }
}
