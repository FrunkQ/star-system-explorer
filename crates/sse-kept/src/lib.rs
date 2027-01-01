//! The one kept-results store (track KR, package KR2; design
//! `handover/design/SSE4-kept-results-design.md`).
//!
//! Alex, 2 Dec 2026: "we 'save the middle work' as 'done' and do it once if it
//! will not change significantly again ... One simple general system that can
//! be reused, and is elegant and well architected, as this could be a HUGE
//! blast if it starts failing."
//!
//! Five rules, and everything else follows from them:
//!
//! 1. **A stage is a plain function from one typed record to one result**
//!    ([`Stage::WORK`], a function pointer: it captures nothing and has no
//!    `self`, so it cannot reach the universe).
//! 2. **The record is the key.** A result is filed under the hash of its
//!    stage, its version, the kernel build, the physics in force, the
//!    constants in force and the record. Change any of them and it is another
//!    key. Nothing is ever invalidated; an old result is never asked for again
//!    and falls out when the budget needs room.
//! 3. **Time enters a record only as a [`Snapped`] date**, snapped to the
//!    stage's grain before the record is built ([`snap`]).
//! 4. **A grain is a rung of one ladder** of powers of two seconds whose zero
//!    is the universe's present ([`rung_at_most`]).
//! 5. **Every answer can say how long it is good for** ([`Snapped::until_s`]).
//!
//! The guarantee: **keeping can only change how long an answer takes, never
//! what it is.** [`Mode::Check`] works every hit out again and compares; the
//! kernel's own tests run in it.
//!
//! There is one store per kernel ([`Store`]), put in force for each kernel
//! call beside the physics ([`with`]). Outside a call there is no store and
//! [`get`] works every stage out fresh, so a physics crate's unit tests keep
//! nothing.
//!
//! Boundary with the collapse engine (agreed 6 Dec 2026): identity (a Thing,
//! a pin, a deed) belongs to the engine and is saved in the chronicle;
//! working-out belongs here and may be dropped at any time. A record carries
//! facts, never an address to look things up by.

mod key;
mod time;

pub use key::{Error as KeyError, Hashing, Key};
pub use time::{rung_at_most, rung_seconds, snap, Snapped, TOP_RUNG};

use serde::Serialize;
use std::any::Any;
use std::cell::RefCell;
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

/// A stage: one plain function from one typed record to one result.
///
/// ```ignore
/// struct Envelope;
/// impl sse_kept::Stage for Envelope {
///     const ID: &'static str = "surface.envelope";
///     const VERSION: u32 = 1;
///     type Ask<'a> = (&'a SurfaceSettings, &'a Body);
///     type Out = SurfaceEnvelope;
///     const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |(s, b)| envelope_fresh(s, b);
/// }
/// let e = sse_kept::get::<Envelope>(&(&s, &b));
/// ```
pub trait Stage: 'static {
    /// The stage's name: `<crate area>.<what>`, unique across the kernel.
    const ID: &'static str;
    /// Raised when a code change alters this stage's answers. (Every build is
    /// already a new kernel stamp; the version matters once results are saved
    /// across builds, which Alex said no to for now: design 11A question 4.)
    const VERSION: u32;
    /// The record: every fact the stage reads, and nothing it does not. It
    /// may borrow (`(&'a SurfaceSettings, &'a Body)`), so building one for an
    /// ask copies nothing.
    type Ask<'a>: Serialize;
    /// Whether the asker takes the whole answer away and keeps it itself (a
    /// ground tile, which the page keeps as long as it draws it). Such
    /// answers may fill half the store and no more: past that they go before
    /// the working they were made from, which costs far more to do again.
    const HANDED_OVER: bool = false;
    /// The result.
    type Out: Weigh + Send + Sync + 'static;
    /// The work. A function pointer, not a closure: it captures nothing.
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out;
}

/// What the store needs to know about a result: its size, for the budget,
/// and a fingerprint, for [`Mode::Check`]. Most results write both with
/// [`by_serde`].
pub trait Weigh {
    /// About how many bytes the result holds.
    fn bytes(&self) -> usize;
    /// A hash of everything the result says: two results with the same
    /// fingerprint are the same answer.
    fn fingerprint(&self) -> Key;
    /// Whether the result keeps working of its own, filled as it is read
    /// after it was kept and so in no figure [`Weigh::bytes`] could give (an
    /// atlas's tile grounds and craters). Only the last [`WARM`] results
    /// read hold on to theirs between calls (MEM1, 31 Dec 2026: every world
    /// of a system held some 15 MB of it, twice the store's whole budget).
    const WORKING: bool = false;
    /// Let that working go. No answer changes; the next read does it again.
    fn drop_working(&self) {}
}

/// How many results keep their own working between calls ([`Weigh::WORKING`]):
/// the world being read, and the last few it is read beside.
pub const WARM: usize = 3;

/// Size and fingerprint of a serialisable result: its streamed bytes and
/// their hash. A refusal by the type's own `Serialize` is fingerprinted as
/// that refusal's text.
pub fn by_serde<T: Serialize + ?Sized>(t: &T) -> (usize, Key) {
    let mut h = Hashing::new("sse-kept.fingerprint");
    if let Err(e) = h.value(t) {
        h.text(&e.0);
    }
    let n = h.written;
    (n, h.finish())
}

/// Write [`Weigh`] for serialisable types by [`by_serde`].
#[macro_export]
macro_rules! weigh_by_serde {
    ($($t:ty),+ $(,)?) => {$(
        impl $crate::Weigh for $t {
            fn bytes(&self) -> usize {
                $crate::by_serde(self).0
            }
            fn fingerprint(&self) -> $crate::Key {
                $crate::by_serde(self).1
            }
        }
    )+};
}

impl<T: Weigh, E: Serialize> Weigh for Result<T, E> {
    const WORKING: bool = T::WORKING;
    fn drop_working(&self) {
        if let Ok(t) = self {
            t.drop_working();
        }
    }
    fn bytes(&self) -> usize {
        match self {
            Ok(t) => t.bytes(),
            Err(e) => by_serde(e).0,
        }
    }
    fn fingerprint(&self) -> Key {
        let mut h = Hashing::new("sse-kept.result");
        match self {
            Ok(t) => {
                h.text("ok");
                h.bytes(&t.fingerprint().0);
            }
            Err(e) => {
                h.text("err");
                h.bytes(&by_serde(e).1 .0);
            }
        }
        h.finish()
    }
}

impl<T: Weigh> Weigh for Option<T> {
    const WORKING: bool = T::WORKING;
    fn drop_working(&self) {
        if let Some(t) = self {
            t.drop_working();
        }
    }
    fn bytes(&self) -> usize {
        self.as_ref().map_or(0, Weigh::bytes)
    }
    fn fingerprint(&self) -> Key {
        let mut h = Hashing::new("sse-kept.option");
        if let Some(t) = self {
            h.bytes(&t.fingerprint().0);
        }
        h.finish()
    }
}

impl<T: Weigh> Weigh for Arc<T> {
    const WORKING: bool = T::WORKING;
    fn drop_working(&self) {
        (**self).drop_working();
    }
    fn bytes(&self) -> usize {
        (**self).bytes()
    }
    fn fingerprint(&self) -> Key {
        (**self).fingerprint()
    }
}

/// How the store behaves.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    /// Keep results and hand them back.
    On,
    /// Keep nothing (dates are still snapped): the "Keep nothing" switch.
    Off,
    /// Keep, and work a kept result out again on its first reuse in each
    /// kernel call ([`with`]) and compare; a difference panics, naming the
    /// stage and key. How the kernel's tests run. Once a call, not every hit:
    /// facts change between calls (an edit, a new date), not inside one, and
    /// a tile read that reuses one atlas 24 times must not build it 24 times.
    Check,
}

/// The starting budget for one kernel's store, bytes (design 3.5: phone 48
/// MB, laptop 128 MB, desktop 384 MB; to be measured). The shell sets the
/// device's own figure.
pub const DEFAULT_BUDGET: usize = 128 << 20;

/// The kernel build and the physics in force: the two parts of every key
/// the store adds itself (the constants in force are read at each ask, as a
/// nested call may change them).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Context {
    /// The kernel stamp: the hash of the kernel's own code where the host can
    /// give it, else the crate version (native builds keep nothing between
    /// runs).
    pub stamp: String,
    /// The physics hash in force (`sse_physics::Physics::hash`).
    pub physics: Key,
}

/// Counts for one stage, for the performance readout.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct StageCounts {
    pub hits: u64,
    pub misses: u64,
    /// Results held now and their bytes.
    pub held: u64,
    pub bytes: u64,
    /// Results dropped to stay inside the budget.
    pub dropped: u64,
    /// Hits worked out again in [`Mode::Check`] (each also counts as a hit).
    pub checked: u64,
}

struct Entry {
    value: Arc<dyn Any + Send + Sync>,
    bytes: usize,
    used: u64,
    stage: &'static str,
    /// The call it was last checked in ([`Mode::Check`]).
    checked: u64,
    /// [`Stage::HANDED_OVER`].
    handed: bool,
}

/// Lets a kept result's own working go.
type LetGo = fn(&(dyn Any + Send + Sync));

struct Inner {
    mode: Mode,
    budget: usize,
    held: usize,
    /// A use counter, never a clock: the least recently used goes first.
    tick: u64,
    /// Kernel calls the store has been put in force for ([`with`]).
    call: u64,
    entries: BTreeMap<Key, Entry>,
    by_use: BTreeMap<u64, Key>,
    /// The handed-over results by use, and their bytes.
    handed: BTreeMap<u64, Key>,
    handed_bytes: usize,
    /// Results with working of their own that have it now, last read last.
    warm: Vec<(Key, LetGo)>,
    counts: BTreeMap<&'static str, StageCounts>,
}

impl Inner {
    fn touch(&mut self, k: &Key) {
        self.tick += 1;
        let tick = self.tick;
        if let Some(e) = self.entries.get_mut(k) {
            self.by_use.remove(&e.used);
            if e.handed {
                self.handed.remove(&e.used);
                self.handed.insert(tick, *k);
            }
            e.used = tick;
            self.by_use.insert(tick, *k);
        }
    }

    fn warmed(&mut self, k: &Key, f: LetGo) {
        self.warm.retain(|(x, _)| x != k);
        self.warm.push((*k, f));
    }

    /// Every result but the last `keep` read lets its own working go.
    fn cool(&mut self, keep: usize) {
        let past = self.warm.len().saturating_sub(keep);
        for (k, f) in self.warm.drain(..past) {
            if let Some(e) = self.entries.get(&k) {
                f(&*e.value);
            }
        }
    }

    /// The next to go: the least recently used, of the handed-over results
    /// alone while they hold more than half the budget.
    fn next_to_go(&self) -> Option<Key> {
        let of = if self.handed_bytes > self.budget / 2 {
            &self.handed
        } else {
            &self.by_use
        };
        of.first_key_value().map(|(_, k)| *k)
    }

    fn placed(&mut self, k: Key, e: Entry) {
        self.by_use.insert(e.used, k);
        self.held += e.bytes;
        if e.handed {
            self.handed.insert(e.used, k);
            self.handed_bytes += e.bytes;
        }
        let c = self.counts.entry(e.stage).or_default();
        c.held += 1;
        c.bytes += e.bytes as u64;
        self.entries.insert(k, e);
    }

    fn remove(&mut self, k: &Key) -> Option<Entry> {
        let e = self.entries.remove(k)?;
        self.by_use.remove(&e.used);
        self.held -= e.bytes;
        if e.handed {
            self.handed.remove(&e.used);
            self.handed_bytes -= e.bytes;
        }
        let c = self.counts.entry(e.stage).or_default();
        c.held -= 1;
        c.bytes -= e.bytes as u64;
        Some(e)
    }

    fn insert(
        &mut self,
        k: Key,
        value: Arc<dyn Any + Send + Sync>,
        bytes: usize,
        stage: &'static str,
        handed: bool,
    ) {
        if let Some(old) = self.remove(&k) {
            // Two asks of one key worked out at once (a stage asking for
            // itself cannot happen; native tests on threads can): the answers
            // are equal, keep the first.
            self.reinsert(k, old);
            return;
        }
        // A result larger than the whole budget is handed back, not kept.
        if bytes > self.budget {
            let c = self.counts.entry(stage).or_default();
            c.dropped += 1;
            return;
        }
        while self.held + bytes > self.budget {
            let Some(oldest) = self.next_to_go() else {
                break;
            };
            if let Some(e) = self.remove(&oldest) {
                self.counts.entry(e.stage).or_default().dropped += 1;
            }
        }
        self.tick += 1;
        let e = Entry {
            value,
            bytes,
            used: self.tick,
            stage,
            checked: self.call,
            handed,
        };
        self.placed(k, e);
    }

    fn reinsert(&mut self, k: Key, e: Entry) {
        self.tick += 1;
        let used = self.tick;
        self.placed(k, Entry { used, ..e });
    }
}

/// One kernel's store. Cloning gives another handle to the same store.
#[derive(Clone)]
pub struct Store(Arc<Mutex<Inner>>);

impl std::fmt::Debug for Store {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let i = self.lock();
        write!(
            f,
            "Store({:?}, {} results, {} of {} bytes)",
            i.mode,
            i.entries.len(),
            i.held,
            i.budget
        )
    }
}

impl Default for Store {
    fn default() -> Self {
        Store::new(Mode::On, DEFAULT_BUDGET)
    }
}

impl Store {
    pub fn new(mode: Mode, budget: usize) -> Self {
        Store(Arc::new(Mutex::new(Inner {
            mode,
            budget,
            held: 0,
            tick: 0,
            call: 0,
            entries: BTreeMap::new(),
            by_use: BTreeMap::new(),
            handed: BTreeMap::new(),
            handed_bytes: 0,
            warm: Vec::new(),
            counts: BTreeMap::new(),
        })))
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
        // A panic in check mode poisons nothing the store relies on: entries
        // are only ever whole.
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn mode(&self) -> Mode {
        self.lock().mode
    }

    /// Change the mode. Going to `Off` empties the store.
    pub fn set_mode(&self, mode: Mode) {
        let mut i = self.lock();
        i.mode = mode;
        if mode == Mode::Off {
            Self::clear_inner(&mut i);
        }
    }

    pub fn budget(&self) -> usize {
        self.lock().budget
    }

    /// Change the byte budget; past it the least recently used results go.
    pub fn set_budget(&self, bytes: usize) {
        let mut i = self.lock();
        i.budget = bytes;
        while i.held > i.budget {
            let Some(oldest) = i.next_to_go() else {
                break;
            };
            if let Some(e) = i.remove(&oldest) {
                i.counts.entry(e.stage).or_default().dropped += 1;
            }
        }
    }

    /// Drop every kept result (the counts stay).
    pub fn clear(&self) {
        Self::clear_inner(&mut self.lock());
    }

    fn clear_inner(i: &mut Inner) {
        let keys: Vec<Key> = i.entries.keys().copied().collect();
        for k in keys {
            i.remove(&k);
        }
    }

    /// Every result but the last `keep` read lets its own working go ([`Weigh::WORKING`]).
    pub fn cool(&self, keep: usize) {
        self.lock().cool(keep);
    }

    /// Bytes held now.
    pub fn held(&self) -> usize {
        self.lock().held
    }

    /// Results held now.
    pub fn len(&self) -> usize {
        self.lock().entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }

    /// Counts by stage.
    pub fn counts(&self) -> BTreeMap<&'static str, StageCounts> {
        self.lock().counts.clone()
    }

    /// Whether a result is held under `key` (it may be dropped at any time).
    pub fn holds(&self, key: &Key) -> bool {
        self.lock().entries.contains_key(key)
    }

    /// File a result another kernel worked out for stage `S` (design 3.7) under the key that kernel filed it under:
    /// the build, the physics and the whole record are in the key, so only the same ask can ever find it.
    pub fn file<S: Stage>(&self, key: Key, value: S::Out) {
        let bytes = value.bytes();
        let mut i = self.lock();
        if i.mode != Mode::Off {
            i.insert(key, Arc::new(value), bytes, S::ID, S::HANDED_OVER);
        }
    }
}

thread_local! {
    static NOW: RefCell<Option<(Store, Context)>> = const { RefCell::new(None) };
}

/// Run `f` with `store` in force under `ctx`, then restore what was in force
/// before (also on a panic). The kernel calls this once per call, inside
/// `sse_physics::with`.
pub fn with<R>(store: &Store, ctx: Context, f: impl FnOnce() -> R) -> R {
    struct Restore(Option<(Store, Context)>);
    impl Drop for Restore {
        fn drop(&mut self) {
            let back = self.0.take();
            NOW.with(|n| *n.borrow_mut() = back);
        }
    }
    store.lock().call += 1;
    let _r = Restore(NOW.with(|n| n.replace(Some((store.clone(), ctx)))));
    let out = f();
    store.lock().cool(WARM);
    out
}

/// Run `f` with no store in force: every stage inside is worked out fresh.
pub fn without<R>(f: impl FnOnce() -> R) -> R {
    struct Restore(Option<(Store, Context)>);
    impl Drop for Restore {
        fn drop(&mut self) {
            let back = self.0.take();
            NOW.with(|n| *n.borrow_mut() = back);
        }
    }
    let _r = Restore(NOW.with(|n| n.replace(None)));
    f()
}

fn in_force() -> Option<(Store, Context)> {
    NOW.with(|n| n.borrow().clone())
}

/// The key `ask` is filed under for stage `S` in `ctx`.
pub fn key_of<S: Stage>(ctx: &Context, ask: &S::Ask<'_>) -> Key {
    let mut h = Hashing::new("sse-kept.key/1");
    h.text(S::ID);
    h.value(&S::VERSION).expect("a number hashes");
    h.text(&ctx.stamp);
    h.bytes(&ctx.physics.0);
    // The constants in force (a law can carry a date, DM6), by their bits:
    // their Debug form writes every value at full precision.
    h.text(&format!("{:?}", sse_core::constants::now()));
    if let Err(e) = h.value(ask) {
        // A record that cannot be written cannot be kept: an honest miss.
        h.text(&format!("unhashable:{e}"));
    }
    h.finish()
}

/// The key the stage would be filed under now, if a store is in force.
pub fn key<S: Stage>(ask: &S::Ask<'_>) -> Option<Key> {
    in_force().map(|(_, ctx)| key_of::<S>(&ctx, ask))
}

/// Whether the store in force holds a result for `ask` now (a fact about
/// the store, for a reply's "kept" flag; never about the answer).
pub fn holds<S: Stage>(ask: &S::Ask<'_>) -> bool {
    in_force().is_some_and(|(store, ctx)| {
        store.mode() != Mode::Off && store.holds(&key_of::<S>(&ctx, ask))
    })
}

/// The result held under `key` for stage `S`, without what it would take to work it out. In [`Mode::Check`] none, so
/// the caller goes the long way round and [`get`] compares the two.
pub fn held<S: Stage>(key: &Key) -> Option<Arc<S::Out>> {
    let (store, _) = in_force()?;
    let mut i = store.lock();
    if i.mode != Mode::On {
        return None;
    }
    let v = i.entries.get(key)?.value.clone();
    i.touch(key);
    i.counts.entry(S::ID).or_default().hits += 1;
    drop(i);
    v.downcast::<S::Out>().ok()
}

/// Whether the store in force holds `key`.
pub fn holds_key(key: &Key) -> bool {
    in_force().is_some_and(|(store, _)| store.holds(key))
}

thread_local! {
    static PARTIAL: std::cell::Cell<u64> = const { std::cell::Cell::new(0) };
}

/// Say that the answer being worked out lacks something that is not here yet (a file the shell has still to fetch, which
/// it does before it asks again): nothing worked out from it is kept, so the next ask starts from the whole.
pub fn partial() {
    PARTIAL.with(|p| p.set(p.get() + 1));
}

/// How often [`partial`] has been said on this thread. A keeper of its own (a cache inside a result) compares it before
/// and after its work, and keeps the work only if it stood still.
pub fn partials() -> u64 {
    PARTIAL.with(std::cell::Cell::get)
}

/// The only way to run a stage: the kept result for `ask`, or worked out and
/// kept. Kept or fresh, it is the same answer.
pub fn get<S: Stage>(ask: &S::Ask<'_>) -> Arc<S::Out> {
    fetch::<S>(ask).value
}

/// A kept answer with the key it is kept under: none outside a kernel call
/// or with keeping off, where nothing is hashed. A later stage's record may
/// name this answer by its key (a hash of everything that made it, never an
/// address to look up) and read the value itself beside the record, as
/// `surface.tile` names its atlas.
pub struct Keyed<T> {
    key: Option<Key>,
    value: Arc<T>,
}

impl<T> Keyed<T> {
    /// The key the answer is kept under, if any.
    pub fn key(&self) -> Option<Key> {
        self.key
    }
    /// The answer, shared.
    pub fn value(&self) -> &Arc<T> {
        &self.value
    }
}

impl<T> std::ops::Deref for Keyed<T> {
    type Target = T;
    fn deref(&self) -> &T {
        &self.value
    }
}

impl<T> Clone for Keyed<T> {
    fn clone(&self) -> Self {
        Keyed {
            key: self.key,
            value: self.value.clone(),
        }
    }
}

/// [`get`], with the key the answer is kept under.
pub fn get_keyed<S: Stage>(ask: &S::Ask<'_>) -> Keyed<S::Out> {
    fetch::<S>(ask)
}

fn drop_working_of<T: Weigh + 'static>(v: &(dyn Any + Send + Sync)) {
    if let Some(t) = v.downcast_ref::<T>() {
        t.drop_working();
    }
}

fn fetch<S: Stage>(ask: &S::Ask<'_>) -> Keyed<S::Out> {
    let fresh = |key| Keyed {
        key,
        value: Arc::new((S::WORK)(ask)),
    };
    let Some((store, ctx)) = in_force() else {
        return fresh(None);
    };
    let mode = store.mode();
    if mode == Mode::Off {
        store.lock().counts.entry(S::ID).or_default().misses += 1;
        return fresh(None);
    }
    let k = key_of::<S>(&ctx, ask);
    let hit = {
        let mut i = store.lock();
        let call = i.call;
        let found = i.entries.get_mut(&k).map(|e| {
            let check = mode == Mode::Check && e.checked != call;
            e.checked = call;
            (e.value.clone(), check)
        });
        if found.is_some() {
            i.touch(&k);
            if S::Out::WORKING {
                i.warmed(&k, drop_working_of::<S::Out>);
            }
            i.counts.entry(S::ID).or_default().hits += 1;
        }
        found
    };
    if let Some((v, check)) = hit {
        let v = v.downcast::<S::Out>().unwrap_or_else(|_| {
            panic!(
                "sse-kept: key {k:?} of stage {} holds another stage's result",
                S::ID
            )
        });
        if check {
            // Worked out with the lock released, so the stage may ask others.
            let fresh = (S::WORK)(ask);
            store.lock().counts.entry(S::ID).or_default().checked += 1;
            let (a, b) = (v.fingerprint(), fresh.fingerprint());
            if a != b {
                panic!(
                    "sse-kept check: stage {} key {} answered differently kept ({a:?}) and fresh ({b:?}): its record misses something it reads",
                    S::ID,
                    k.hex()
                );
            }
        }
        return Keyed {
            key: Some(k),
            value: v,
        };
    }
    // A miss: worked out with the lock released, so the stage may ask others.
    let before = partials();
    let out = Arc::new((S::WORK)(ask));
    let bytes = out.bytes();
    let mut i = store.lock();
    i.counts.entry(S::ID).or_default().misses += 1;
    if partials() != before {
        return Keyed {
            key: None,
            value: out,
        };
    }
    let kept = out.clone() as Arc<dyn Any + Send + Sync>;
    i.insert(k, kept, bytes, S::ID, S::HANDED_OVER);
    if S::Out::WORKING {
        i.warmed(&k, drop_working_of::<S::Out>);
    }
    Keyed {
        key: Some(k),
        value: out,
    }
}

#[cfg(test)]
mod tests;
