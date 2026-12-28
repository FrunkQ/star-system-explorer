//! wasm-bindgen surface. Thin: every function here forwards to a native crate
//! so the same code is tested natively and in the browser.
use wasm_bindgen::prelude::*;

#[cfg(any(target_arch = "wasm32", test))]
mod room;

/// In the browser only: a native program's allocator already takes its memory in big steps.
#[cfg(target_arch = "wasm32")]
#[global_allocator]
static ROOM: room::Room = room::Room::new();

/// Run the cross-device hash harness; returns the report as JSON text.
#[wasm_bindgen]
pub fn harness_run() -> String {
    sse_core::harness::report_json(&sse_core::harness::run())
}

/// The engine golden scenarios, by name (the keys of tests/golden/*.json:
/// every file there but the hash harness's, a native test holds the two
/// lists equal). Each runs alone through `engine_run`, so the device check
/// page and the bench (PF2) can time them one by one; `engines_run` runs
/// them all. Each answer is the scenario's own JSON text, in its own field
/// order, exactly as the native golden test writes it.
macro_rules! engines {
    ($($name:literal => |$inp:ident| $f:expr,)*) => {
        const ENGINE_NAMES: &[&str] = &[$($name),*];
        fn engine(name: &str, inputs: &Inputs) -> Option<String> {
            match name {
                $($name => {
                    let $inp = inputs;
                    let _ = &$inp;
                    serde_json::to_string(&$f?).ok()
                })*
                _ => None,
            }
        }
    };
}

/// Files a scenario reads that are not built into the kernel (a game pack,
/// a test fixture), by repository path. The caller hands their text over;
/// they are never shipped to players.
const ENGINE_INPUTS: &[&str] = &[
    "packs/traveller/pack.json",
    "tests/fixtures/weather/aerosols.json",
];

type Inputs = std::collections::BTreeMap<String, String>;

fn input<'a>(inputs: &'a Inputs, path: &str) -> Option<&'a str> {
    inputs.get(path).map(String::as_str)
}

engines! {
    "resolve" => |_i| Some(sse_resolve::scenario::golden()),
    "sift" => |_i| Some(sse_sift::scenario::golden()),
    "observe" => |_i| Some(sse_observe::scenario::golden()),
    "formation" => |_i| Some(sse_formation::scenario::golden()),
    "formation-early" => |_i| Some(sse_formation::scenario::early_golden()),
    "classify" => |_i| Some(sse_sift::scenario::classify_golden()),
    "life" => |_i| Some(sse_life::scenario::golden()),
    "place" => |_i| Some(sse_place::scenario::golden()),
    "time" => |_i| Some(sse_time::scenario::golden()),
    "time-generated" => |_i| Some(sse_time::scenario::generated_golden()),
    "cosmology" => |_i| Some(sse_cosmos::scenario::cosmology_golden()),
    "haloes" => |_i| Some(sse_cosmos::scenario::haloes_golden()),
    "galaxy" => |_i| Some(sse_cosmos::scenario::galaxy_golden()),
    "envelope" => |_i| Some(sse_cosmos::scenario::envelope_golden()),
    "life-budget" => |_i| Some(sse_life::scenario::budget_golden()),
    "life-history" => |_i| Some(sse_life::scenario::history_golden()),
    "life-biosphere" => |_i| Some(sse_life::scenario::biosphere_golden()),
    "stars" => |_i| Some(sse_cosmos::scenario::stars_golden()),
    "galaxy-events" => |_i| Some(sse_cosmos::scenario::galaxy_events_golden()),
    "nucleus" => |_i| Some(sse_cosmos::scenario::nucleus_golden()),
    "life-signatures" => |_i| Some(sse_life::scenario::signatures_golden()),
    "life-feedback" => |_i| Some(sse_life::scenario::feedback_golden()),
    "nav" => |_i| Some(sse_nav::scenario::golden()),
    "formation-accrete" => |_i| Some(sse_formation::scenario::accrete_golden()),
    "formation-accrete-dole" => |_i| Some(sse_formation::scenario::accrete_dole_golden()),
    "formation-growth" => |_i| Some(sse_formation::scenario::growth_golden()),
    "formation-upheaval" => |_i| Some(sse_formation::scenario::upheaval_golden()),
    "formation-leftovers" => |_i| Some(sse_formation::scenario::leftovers_golden()),
    "formation-pipeline" => |_i| Some(sse_formation::scenario::pipeline_golden()),
    "cosmos" => |_i| Some(sse_cosmos::scenario::golden()),
    "surface" => |_i| Some(sse_surface::scenario::golden()),
    "surface-atlas" => |_i| Some(sse_surface::scenario::atlas_golden()),
    "surface-plates" => |_i| Some(sse_surface::scenario::plates_golden()),
    "surface-wear" => |_i| Some(sse_surface::scenario::wear_golden()),
    "surface-impacts" => |_i| Some(sse_surface::scenario::impacts_golden()),
    "surface-regimes" => |_i| Some(sse_surface::scenario::regimes_golden()),
    "surface-cover" => |_i| Some(sse_surface::scenario::cover_golden()),
    "gravity" => |_i| Some(sse_gravity::scenario::golden()),
    "star-classes" => |_i| Some(sse_formation::scenario::star_classes_golden()),
    "activity" => |_i| Some(sse_activity::scenario::golden()),
    "light" => |_i| Some(sse_light::scenario::golden()),
    "light-bodies" => |_i| Some(sse_light::scenario::bodies_golden()),
    "nebulae" => |_i| Some(sse_nebula::scenario::golden()),
    "survey" => |_i| Some(sse_survey::scenario::golden()),
    "traveller-codes" => |i| input(i, "packs/traveller/pack.json").map(sse_codes::scenario::golden),
    "weather" => |_i| Some(sse_weather::scenario::golden()),
    "weather-storms" => |_i| Some(sse_weather::scenario::storms_golden()),
    "weather-giants" => |_i| Some(sse_weather::scenario::giants_golden()),
    "weather-swap" => |_i| Some(sse_weather::scenario::swap_golden()),
    "weather-aerosols" => |i| input(i, "tests/fixtures/weather/aerosols.json")
        .map(sse_weather::scenario::aerosols_golden),
}

fn parse_inputs(inputs: Option<String>) -> Inputs {
    inputs
        .and_then(|t| sse_core::json::from_text(&t).ok())
        .unwrap_or_default()
}

/// Run every engine golden scenario; returns their answers as one JSON
/// object keyed like tests/golden/*.json (`null` for a scenario whose input
/// was not handed over). `inputs` is a JSON object of `engine_inputs` paths
/// to their text.
#[wasm_bindgen]
pub fn engines_run(inputs: Option<String>) -> String {
    let inputs = parse_inputs(inputs);
    let mut out = String::from("{");
    for (i, name) in ENGINE_NAMES.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push_str(&serde_json::json!(name).to_string());
        out.push(':');
        out.push_str(engine(name, &inputs).as_deref().unwrap_or("null"));
    }
    out.push('}');
    out
}

/// The engine scenarios' names, as a JSON array (PF2).
#[wasm_bindgen]
pub fn engine_names() -> String {
    serde_json::json!(ENGINE_NAMES).to_string()
}

/// The repository paths of the files the engine scenarios need handed over
/// (`engines_run`'s `inputs`), as a JSON array.
#[wasm_bindgen]
pub fn engine_inputs() -> String {
    serde_json::json!(ENGINE_INPUTS).to_string()
}

/// Run one engine scenario; its answer as JSON text, or `null` for an
/// unknown name or a missing input (PF2). Timed by the caller, outside the kernel.
#[wasm_bindgen]
pub fn engine_run(name: &str, inputs: Option<String>) -> String {
    engine(name, &parse_inputs(inputs)).unwrap_or_else(|| "null".into())
}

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
}

#[wasm_bindgen]
impl Kernel {
    #[wasm_bindgen(constructor)]
    #[allow(clippy::new_without_default)]
    pub fn new() -> Kernel {
        Kernel {
            kernel: sse_kernel::Kernel::new(),
            lane: vec![],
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
}

#[cfg(test)]
mod tests;
