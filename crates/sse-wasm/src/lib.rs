//! wasm-bindgen surface. Thin: every function here forwards to a native crate
//! so the same code is tested natively and in the browser. The hash harness and
//! the engine golden scenarios are their own wasm (`sse-harness-wasm`), so
//! players never download them.
use wasm_bindgen::prelude::*;

#[cfg(any(target_arch = "wasm32", test))]
mod room;

/// In the browser only: a native program's allocator already takes its memory in big steps.
#[cfg(target_arch = "wasm32")]
#[global_allocator]
static ROOM: room::Room = room::Room::new();

/// The built-in files this kernel still needs, as a JSON array of repository
/// paths (BP1). The browser kernel compiles none in: hand each over with
/// `provide_builtin` before making a `Kernel` or running anything else.
#[wasm_bindgen]
pub fn builtin_missing() -> String {
    serde_json::json!(sse_builtin::missing()).to_string()
}

/// Hand the kernel one built-in file (repository path and its text), kept for
/// the kernel's life. Returns an empty string, or what was wrong in words.
#[wasm_bindgen]
pub fn provide_builtin(path: &str, text: String) -> String {
    sse_builtin::provide(path, text).err().unwrap_or_default()
}

/// L7: the on-demand files (measured heights) a request asked for and the kernel does not hold, as a JSON list of
/// repository paths; the list empties. A request that needed one was refused or answered without that world's
/// tiles, so the worker fetches them, hands them over with `provide_on_demand`, and asks again.
#[wasm_bindgen]
pub fn on_demand_wanted() -> String {
    serde_json::json!(sse_builtin::wanted()).to_string()
}

/// L7: hand the kernel one on-demand file (repository path and its bytes), kept for the kernel's life. Returns an
/// empty string, or what was wrong in words.
#[wasm_bindgen]
pub fn provide_on_demand(path: &str, bytes: Vec<u8>) -> String {
    sse_builtin::provide_bytes(path, bytes)
        .err()
        .unwrap_or_default()
}

/// The kernel behind the worker boundary: JSON request in, JSON response out.
/// OT2: `handle_lane` answers the same, with byte fields set aside as
/// segments; the worker takes each with `lane_take` and transfers it.
#[wasm_bindgen]
pub struct Kernel {
    kernel: sse_kernel::Kernel,
    lane: Vec<sse_kernel::lane::Segment>,
    ticket: u32,
}

#[wasm_bindgen]
impl Kernel {
    #[wasm_bindgen(constructor)]
    #[allow(clippy::new_without_default)]
    pub fn new() -> Kernel {
        Kernel {
            kernel: sse_kernel::Kernel::new(),
            lane: vec![],
            ticket: 0,
        }
    }
    /// KR2: the kept-results store's byte budget, set by the host from the
    /// device's memory (kept-results design 3.5). Past it the least
    /// recently used results go; dropping one changes no answer.
    pub fn set_budget(&mut self, bytes: f64) {
        if bytes.is_finite() && bytes > 0.0 {
            self.kernel.kept().set_budget(bytes as usize);
        }
    }
    pub fn handle(&mut self, request: &str) -> String {
        self.lane.clear();
        self.kernel.handle_json(request)
    }
    /// The build id (launch review 3.1): the host's SHA-256 of this wasm's
    /// bytes, set once before the first call. `hello` reports it as `build`
    /// and every kept result is keyed under it.
    pub fn set_stamp(&mut self, stamp: &str) {
        self.kernel.set_stamp(stamp)
    }
    /// The answer on the binary lane; `lane_count` segments wait to be taken.
    pub fn handle_lane(&mut self, request: &str) -> String {
        let (text, segs) = self.kernel.handle_lane(request);
        self.lane = segs;
        text
    }
    pub fn lane_count(&self) -> usize {
        self.lane.len()
    }
    /// Segment `i`'s bytes (empty once taken, or past the end).
    pub fn lane_take(&mut self, i: usize) -> Vec<u8> {
        self.lane
            .get_mut(i)
            .map(|s| std::mem::take(&mut s.bytes))
            .unwrap_or_default()
    }

    // Several kernels (`sse_kernel::pool`): this one asks, the rest work.
    /// As `handle` or `handle_lane`, but the slow parts may be given out as jobs: then no answer yet, and `ticket` is
    /// the one to ask again with when `job_done` names it.
    pub fn ask(&mut self, request: &str, lane: bool, ticket: Option<u32>) -> Option<String> {
        match self.kernel.ask(request, lane, ticket) {
            sse_kernel::pool::Asked::Answer(text, segs) => {
                self.lane = segs;
                Some(text)
            }
            sse_kernel::pool::Asked::Waiting(n) => {
                self.ticket = n;
                None
            }
        }
    }
    pub fn ticket(&self) -> u32 {
        self.ticket
    }
    pub fn workers_wanted(&self) -> usize {
        self.kernel.workers_wanted()
    }
    pub fn next_job(&mut self, worker: u32) -> Option<Vec<u8>> {
        self.kernel.next_job(worker)
    }
    pub fn job_done(&mut self, worker: u32, made: &[u8]) -> Vec<u32> {
        self.kernel.job_done(worker, made)
    }
    pub fn worker_gone(&mut self, worker: u32) -> Vec<u32> {
        self.kernel.worker_gone(worker)
    }
    /// How the work went (`sse_kernel::pool::Went`), as JSON.
    pub fn went(&self) -> String {
        serde_json::json!(self.kernel.went()).to_string()
    }
    /// On a worker: a job in, its result out.
    pub fn run_job(&mut self, job: &[u8]) -> Vec<u8> {
        self.kernel.run_job(job)
    }
}
