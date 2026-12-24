//! `read_composition` (MP6): a body's elements on a click. The worlds come
//! from `worlds_at` (formation's run or the facts, as `resolved_system`
//! builds them, with no surface stage); formation's ledger gives each
//! world's materials where there is a run. The sums are the
//! `sse.composition.*` blocks (`sse_surface::composition`).

use crate::adopt::worlds_at;
use crate::err;
use crate::protocol::Response;
use sse_chronicle::Chronicle;
use sse_core::Address;
use sse_formation::pipeline::SystemRun;
use sse_surface::composition::{compose, Bulk, Level, Sheet};
use std::collections::BTreeMap;

/// Al-26 heat per kg left after a body formed, for the Al-26 its star's
/// cloud held: from the flow that starts when a world's makeup is asked for
/// (CT4b, shipped: `sse.base.planetesimal-water`). None where it does not
/// start.
fn al26_left(al26_rel: f64, formed_myr: f64, thing: &str) -> f64 {
    use sse_physics::starts;
    const ENERGY: &str = "planetesimal.al26_energy";
    let t = formed_myr.max(0.0) * 1.0e6 * sse_core::sheet::YR_JULIAN;
    let ins = BTreeMap::from(
        [("al26_rel", al26_rel), ("formation_time", t)].map(|(k, v)| (k.to_string(), v)),
    );
    starts::base("sse-kernel.al26", starts::MAKEUP_ASKED, ENERGY)
        .run(&ins, &[], thing)
        .ok()
        .and_then(|r| r.published(ENERGY))
        .unwrap_or(0.0)
}

/// A world's bulk: its facts, with formation's ledger, captured gas and
/// Al-26 where it was formed by a run; a giant known only by its mass and
/// radius gets the mass-metallicity relation's envelope (MP8c), for a star
/// of metal share `z_star`.
pub(crate) fn bulk_of(
    b: &sse_surface::Body,
    run: Option<&SystemRun>,
    z_star: f64,
) -> Result<Bulk, Response> {
    let mut bulk = Bulk::of_body(b);
    let formed = run.and_then(|r| {
        let p = r.protoplanets.iter().find(|p| p.address == b.address)?;
        Some((p, r.history.inheritance.al26_rel))
    });
    if let Some((p, al26_rel)) = formed {
        bulk = bulk.with_ledger_and_gas(&p.by_group, p.gas);
        bulk.al26_j_kg = al26_left(al26_rel, p.formed_myr, &b.address.to_string());
    } else if b.deep_envelope && b.makeup.is_none() {
        bulk = bulk
            .with_envelope(z_star)
            .map_err(|e| err("bad_physics", e))?;
    }
    Ok(bulk)
}

/// MP7: the star's own elements, from what it inherited; a system with no
/// formation run reads as the Sun's (compose notes the stand-in). Every
/// composition read (read_composition, read_inventory, holdings) uses it.
pub(crate) fn star_ratio(
    run: Option<&SystemRun>,
    sheet: &sse_reference::Reference,
) -> Result<BTreeMap<String, f64>, Response> {
    match run {
        Some(r) => crate::star_elements::star_element_ratios(&r.history.inheritance, sheet)
            .map_err(|e| err("bad_pack", e)),
        None => Ok(BTreeMap::new()),
    }
}

/// MP8: what a surveyed world's deposits hold, from its Survey composition.
pub(crate) fn holdings(
    b: &sse_surface::Body,
    run: Option<&SystemRun>,
    layers: &sse_surface::cover::Layers,
    sheet: &sse_reference::Reference,
) -> Result<sse_surface::composition::Holdings, Response> {
    let c = compose(
        &Sheet::read(sheet),
        &bulk_of(b, run, crate::adopt::DEFAULT_Z)?,
        &star_ratio(run, sheet).unwrap_or_default(),
        Level::Survey,
    )
    .map_err(|e| err("bad_physics", e))?;
    let ores = &sse_surface::settings().cover.ores;
    sse_surface::composition::holdings(&c, layers, ores).map_err(|e| err("bad_physics", e))
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn read(
    ch: &Chronicle,
    seed: &sse_core::Seed,
    system: &Address,
    body: Option<&str>,
    level: Option<&str>,
    at_s: Option<i64>,
    run: Option<&SystemRun>,
    sheet: &sse_reference::Reference,
) -> Result<Response, Response> {
    let level = match level.unwrap_or("orbit") {
        "orbit" => Level::Orbit,
        "survey" => Level::Survey,
        x => {
            return Err(err(
                "bad_level",
                format!("level {x:?}: use \"orbit\" or \"survey\""),
            ))
        }
    };
    let want: Option<Address> = match body {
        Some(b) => Some(b.parse().map_err(|e| err("bad_address", format!("{e}")))?),
        None => None,
    };
    let ss = sse_surface::settings();
    let w = worlds_at(ch, seed, system, at_s, run, &ss)?;
    let rows = Sheet::read(sheet);
    let ratio = star_ratio(run, sheet)?;
    let mut out = vec![];
    for b in &w.bodies {
        if want.as_ref().is_some_and(|a| *a != b.address) {
            continue;
        }
        let z = w
            .spec
            .as_ref()
            .map(|s| s.z)
            .unwrap_or(crate::adopt::DEFAULT_Z);
        let c = compose(&rows, &bulk_of(b, run, z)?, &ratio, level)
            .map_err(|e| err("bad_physics", e))?;
        out.push(serde_json::to_value(&c).expect("serialisable"));
    }
    if let (Some(a), true) = (&want, out.is_empty()) {
        return Err(err(
            "unknown_body",
            format!("{a} is not a world of {system} with a mass and a radius"),
        ));
    }
    Ok(Response::CompositionRead { bodies: out })
}
