//! ND1 and ND2 part 2d: what a star's light leaves through, as facts of the
//! star, and the colour the chain in force makes of it.
//!
//! **The air.** A white dwarf's outermost gas is worked out by the laws of
//! `sse_time::white_dwarf` from its own mass, size and temperature, drawn or
//! measured, and written under the names any world's air goes by
//! (`atmosphere.composition.<gas>`), so one block reads both. What the record
//! already says of it (a measured or a GM's own share) stands.
//!
//! **The colour.** The flow in force that starts when a light is asked for
//! and publishes a surface's colour ([`SURFACE_COLOUR`]) is run for each star
//! whose air is known. What comes out is kept as the share of a black body's
//! own red, green and blue that is left (`star.light_left.*`), which every
//! picture of the star multiplies its glow by. As shipped the flow puts no
//! gas in the light's way, so every star keeps its black body's colour and
//! nothing is written. The design keeps that step for a paper to add
//! (`handover/design/SSE4-new-physics-demo.md`).

use crate::adopt::{as_f64, f, t, Facts};
use sse_core::cbor::Value;
use sse_core::order::Order as _;
use sse_core::predicate::Subject;
use sse_core::{Quantity, QuantityKind, Seed, Units};
use sse_flow::{AtomRegistry, Context, Env, Flow, InputValue, SourceLabel, Val};
use sse_formation::Phase;
use sse_light::blocks::{MAKEUP_KIND, SURFACE_COLOUR};
use sse_physics::starts::{self, LIGHT_ASKED};
use sse_time::epoch::{Snapshot, SystemSpec, TimeSettings};
use sse_time::white_dwarf::{surface_of, Known, Surface};
use std::collections::BTreeMap;

type Row = BTreeMap<String, Value>;

const SHARE: &str = "atmosphere.composition.";
const PRESSURE: &str = "atmosphere.photosphere_pressure";
const DENSITY: &str = "atmosphere.photosphere_density";
/// The facts the colour is kept as, in the order of [`SURFACE_COLOUR`].
pub(crate) const LEFT: [&str; 3] = [
    "star.light_left.red",
    "star.light_left.green",
    "star.light_left.blue",
];
/// Why it is that colour, or why the chain gave none.
pub(crate) const LEFT_WHY: &str = "star.light_left_why";
/// The least of a black body's own colour one is measured against, beside its
/// strongest: a cool body has almost no blue to take a share of.
const LEAST: f64 = 0.02;
/// A share this near to one is the black body's own.
const PLAIN: f64 = 1.0e-9;

/// The surface-colour flow of the stack in force, with what it runs on.
struct Held {
    flow: Flow,
    atoms: AtomRegistry,
    kinds: BTreeMap<String, QuantityKind>,
    units: Units,
}

const KEY: &str = "kernel.star_light";

/// Keep the flow of a stack just loaded with its physics (which must be in
/// force). A stack with none leaves every star its black body's colour.
pub(crate) fn hold(stack: &sse_pack::ResolvedStack, flows: &BTreeMap<String, Flow>) {
    sse_physics::memo(KEY, || {
        starts::publishing(flows.values(), LIGHT_ASKED, SURFACE_COLOUR[0]).map(|flow| Held {
            flow: flow.clone(),
            atoms: crate::kernel_atoms_in_force(sse_physics::in_force().blocks()),
            kinds: stack.kinds.clone(),
            units: stack.units.clone(),
        })
    });
}

/// A gas's make-up from a thing's facts: each gas's share of the particles.
pub(crate) fn makeup_of(row: &Row) -> BTreeMap<String, f64> {
    row.iter()
        .filter_map(|(k, v)| {
            let gas = k.strip_prefix(SHARE)?;
            Some((gas.to_string(), as_f64(v).filter(|x| *x > 0.0)?))
        })
        .collect()
}

/// The make-up as a flow's input, or that it is not known.
pub(crate) fn makeup_given(row: &Row) -> Val {
    let m = makeup_of(row);
    if m.is_empty() {
        return Val::Text("not known".into());
    }
    Val::from_serde(&m).expect("numbers by name")
}

/// Write what a surface's light leaves through, beside what is known already.
fn write_air(row: &mut Row, x: &Surface) {
    // Somebody who says how much of it is hydrogen has said it whole: no
    // molecules are made of it behind their back.
    let hydrogen_said = row.contains_key(&format!("{SHARE}h"));
    let mut put = |k: String, v: f64| {
        row.entry(k).or_insert(f(v));
    };
    for (gas, share) in x.makeup() {
        if gas == "h2" && hydrogen_said {
            continue;
        }
        put(format!("{SHARE}{gas}"), share);
    }
    put(PRESSURE.into(), x.pressure_pa);
    put(DENSITY.into(), x.density_kg_m3);
}

/// Its gravity, from its mass and size, where nothing says it already.
fn weigh(row: &mut Row) {
    let num = |k: &str| row.get(k).and_then(as_f64).filter(|x| *x > 0.0);
    let (Some(m), Some(r)) = (num("body.mass"), num("body.radius")) else {
        return;
    };
    if let Ok(g) = sse_physics::run("sse.planet.surface_gravity", &[m, r]) {
        row.entry("body.surface_gravity".into()).or_insert(f(g[0]));
    }
}

fn is_white_dwarf(row: &Row) -> bool {
    matches!(row.get("star.phase"), Some(Value::Text(p))
        if sse_formation::spectral::phase_of(p) == Some(Phase::WhiteDwarf))
}

/// The belt feeding the system's own star now, by the ageing run's rule.
fn fed(spec: &SystemSpec, row: &Row, time: &TimeSettings) -> Option<(f64, f64)> {
    let born = as_f64(row.get("star.initial_mass")?)? / crate::adopt::M_SUN_KG;
    spec.fed_now(born, time)
}

/// Give every star of a system the facts its light leaves by, at the date its
/// facts are read at.
pub(crate) fn of_stars(facts: &mut Facts, spec: Option<&SystemSpec>, seed: &Seed) {
    let dwarfs = facts.iter().filter(|(_, r)| is_white_dwarf(r));
    let dwarfs: Vec<_> = dwarfs.map(|(a, _)| a.clone()).collect();
    let time = (!dwarfs.is_empty())
        .then(|| sse_physics::try_read::<TimeSettings>().ok())
        .flatten();
    if let Some(time) = &time {
        for a in dwarfs {
            let row = facts.get_mut(&a).expect("a row just seen");
            weigh(row);
            let num = |k: &str| row.get(k).and_then(as_f64).unwrap_or(0.0);
            let known = Known {
                mass_kg: num("body.mass"),
                gravity: num("body.surface_gravity"),
                teff_k: num("star.effective_temperature"),
                fed: spec
                    .filter(|s| s.star_address == a.to_string())
                    .and_then(|s| fed(s, row, time)),
                address: a,
            };
            // One with no mass or size known has no air to work out.
            if let Ok(x) = surface_of(&known, seed, &time.white_dwarf) {
                write_air(row, &x);
            }
        }
    }
    for (a, row) in facts.iter_mut() {
        if !row.contains_key("star.effective_temperature") || !row.contains_key(PRESSURE) {
            continue;
        }
        weigh(row);
        match left(row, &a.to_string()) {
            Ok(None) => {}
            Ok(Some(l)) => {
                for (k, v) in LEFT.iter().zip(l.rgb) {
                    row.insert((*k).into(), f(v));
                }
                row.insert(LEFT_WHY.into(), t(&l.why));
            }
            Err(e) => {
                row.insert(
                    LEFT_WHY.into(),
                    t(&format!("it keeps its glow's own colour, because its light could not be followed: {e}")),
                );
            }
        }
    }
}

/// Give each white dwarf of a look ahead its colour at that age, by the same
/// laws and the same chain. `rained_s`: the date its belt began to fall in.
pub(crate) fn of_ages(
    ages: &mut [Snapshot],
    spec: &SystemSpec,
    rained_s: Option<i64>,
    time: &TimeSettings,
) {
    let Ok(address) = spec.star_address.parse::<sse_core::Address>() else {
        return;
    };
    let seed = Seed::from_text(spec.seed.as_deref().unwrap_or("sse4"));
    for s in ages {
        if sse_formation::spectral::phase_of(&s.star.phase) != Some(Phase::WhiteDwarf) {
            continue;
        }
        let (mass, radius) = (
            s.star.mass * crate::adopt::M_SUN_KG,
            s.star.radius_rsun * sse_core::quantity::consts::R_SUN,
        );
        let mut row = Row::from([
            ("body.mass".into(), f(mass)),
            ("body.radius".into(), f(radius)),
            ("star.effective_temperature".into(), f(s.star.teff)),
        ]);
        weigh(&mut row);
        let known = Known {
            address: address.clone(),
            mass_kg: mass,
            gravity: row
                .get("body.surface_gravity")
                .and_then(as_f64)
                .unwrap_or(0.0),
            teff_k: s.star.teff,
            fed: rained_s
                .zip(spec.debris.as_ref())
                .map(|(at, belt)| (belt.mass_kg(), (s.at_s - at) as f64)),
        };
        let Ok(x) = surface_of(&known, &seed, &time.white_dwarf) else {
            continue;
        };
        write_air(&mut row, &x);
        // A chain that fails says so on the star itself; an age keeps its glow.
        if let Ok(Some(l)) = left(&row, "") {
            s.star.light_left = Some(l.rgb);
        }
    }
}

struct Left {
    rgb: [f64; 3],
    why: String,
}

/// What the chain in force leaves of a black body's red, green and blue:
/// `None` where that is all of it, or no chain runs for this star.
fn left(row: &Row, thing: &str) -> Result<Option<Left>, String> {
    let held = sse_physics::memo::<Option<Held>>(KEY, || None);
    let Some(h) = held.as_ref() else {
        return Ok(None);
    };
    let doc = &h.flow.doc;
    let subject = Subject::new(row.clone());
    starts::note_asked(&doc.id, LIGHT_ASKED, thing, &subject);
    let verdict = starts::verdict(doc, LIGHT_ASKED, &subject, &starts::ById);
    if SURFACE_COLOUR.iter().any(|k| !verdict.gives.contains(*k)) {
        starts::note_tags(&h.flow, LIGHT_ASKED, thing, vec![]);
        return Ok(None);
    }
    let (mut numbers, mut typed) = (BTreeMap::new(), BTreeMap::new());
    for (i, (_, dim)) in doc
        .inputs
        .iter()
        .filter(|i| i.is_number())
        .zip(h.flow.input_numbers())
    {
        let v = subject
            .num(crate::own_chains::reads_as(&i.kind))
            .ok_or_else(|| format!("{} is not known here", i.kind))?;
        let (q, source) = (Quantity::si(v, dim), SourceLabel::Resolved);
        numbers.insert(i.name.clone(), InputValue { q, source });
    }
    for i in doc.inputs.iter().filter(|i| !i.is_number()) {
        if i.kind != MAKEUP_KIND {
            return Err(format!("{} can't be given to a star's light", i.kind));
        }
        typed.insert(i.name.clone(), makeup_given(&subject.facts));
    }
    let cx = Context {
        atoms: &h.atoms,
        kinds: &h.kinds,
        units: &h.units,
    };
    let ev = h
        .flow
        .eval_with(&cx, &numbers, &typed, &Env::empty())
        .map_err(|e| e.to_string())?;
    starts::note(&doc.id, LIGHT_ASKED, thing);
    starts::note_tags(&h.flow, LIGHT_ASKED, thing, ev.tags());
    let model = crate::systems::light_model();
    let eye = model
        .table
        .eye
        .as_ref()
        .ok_or("the light table has no eye")?;
    let teff = subject
        .num("star.effective_temperature")
        .ok_or("it has no temperature")?;
    let glow: Vec<f64> = eye
        .wavelengths_m()
        .iter()
        .map(|l| sse_light::planck(*l, teff))
        .collect();
    let plain = sse_light::colour::colour_of(eye, &glow)?.linear_srgb;
    let mut rgb = [1.0; 3];
    for (k, kind) in SURFACE_COLOUR.iter().enumerate() {
        let is = ev
            .published(kind)
            .ok_or_else(|| format!("{kind} was not given"))?
            .value;
        // Both have their strongest colour at one: this is colour, and the
        // star's power, which its temperature is defined by, stays its own.
        rgb[k] = is.max(0.0) / plain[k].clamp(LEAST, 1.0);
        if plain[k] < LEAST && (is - plain[k]).abs() < PLAIN {
            rgb[k] = 1.0;
        }
    }
    if rgb.iter().all(|x| (x - 1.0).abs() < PLAIN) {
        return Ok(None);
    }
    let mut air: Vec<(String, f64)> = makeup_of(row).into_iter().collect();
    air.order_by(|a, b| b.1.total_cmp(&a.1));
    let most = air.first().map_or("gas", |a| a.0.as_str());
    let why = format!(
        "its light crosses the gas above it (mostly {most}), which takes some colours more than others, by the chain {}",
        doc.id
    );
    Ok(Some(Left { rgb, why }))
}
