//! AM1: a galaxy's books of turning as a caller reads them (op
//! `galaxy_spin`): the books are `sse_cosmos::turning`'s, what they say of
//! the halo and the disc is worked out by the flow that starts at
//! `galaxy.drawn`.

use crate::err;
use crate::galaxy_light::four_figures;
use crate::protocol::Response;
use sse_cosmos::cosmology::Cosmology;
use sse_cosmos::galaxy::{Galaxy, GalaxyParams};
use sse_cosmos::turning::{turn_of, Held, POOLS, UNIT_TURN};
use sse_physics::starts;
use std::collections::BTreeMap;

const HALO_SPIN: &str = "galaxy.halo_spin";
const DISC_SIZE: &str = "galaxy.disc_scale_length";
/// The most dates told.
const DATES: usize = 60;
/// Companions this share of the host or more are told one by one.
const HEAVY: f64 = 0.03;

fn axis(h: &Held) -> Option<[f64; 3]> {
    let size = turn_of(h);
    (size > 0.0).then(|| [1, 2, 3].map(|q| four_figures(h[q] as f64 / size)))
}

/// The books of a grown galaxy at dates through its life.
// plumbing: reads the kept books and runs their flow.
pub(crate) fn told(
    g: &Galaxy,
    c: &Cosmology,
    gp: &GalaxyParams,
    seconds: &dyn Fn(f64) -> i64,
) -> Result<serde_json::Value, Response> {
    let books = g.assembled.as_ref().and_then(|a| a.turning.as_ref());
    let books = books.ok_or_else(|| err("internal", "this galaxy grew without its books"))?;
    let flow = starts::base("sse-kernel.galaxy-turning", starts::GALAXY_DRAWN, HALO_SPIN);
    let (kpc, sun) = (crate::galaxy_light::KPC_M, crate::galaxy_light::msun());
    let msun = sse_cosmos::accounts::UNIT_MSUN * sun;
    let turn = UNIT_TURN * sun * kpc * 1000.0;
    let sizes = |h: &Held| four_figures(turn_of(h) * UNIT_TURN);
    let step = books.rows.len().div_ceil(DATES).max(1);
    let last = books.rows.len().saturating_sub(1);
    let mut history = vec![];
    for (i, (r, s)) in books.rows.iter().zip(&g.history).enumerate() {
        if (last - i) % step != 0 {
            continue;
        }
        let pool = |id: &str| POOLS.iter().position(|p| *p == id).map(|p| &r.pools[p]);
        let (Some(halo), Some(disc)) = (pool("halo"), pool("disc")) else {
            continue;
        };
        let (edge, speed) = gp.virial(c, s.halo, 1.0 / (1.0 + s.z));
        let mut row = serde_json::json!({ "at_s": seconds(r.t) });
        if halo[0] > 0 && disc[0] > 0 {
            let inputs = BTreeMap::from([
                ("halo_turning".to_string(), turn_of(halo) * turn),
                ("halo_mass".to_string(), halo[0] as f64 * msun),
                ("halo_edge".to_string(), edge * kpc),
                ("circular_speed".to_string(), speed * 1000.0),
                ("disc_turning".to_string(), r.disc_gross * turn),
                ("disc_star_mass".to_string(), disc[0] as f64 * msun),
            ]);
            let run = flow
                .run(&inputs, &[], &g.halo)
                .map_err(|e| err("internal", e))?;
            if let Some(v) = run.published(HALO_SPIN) {
                row["halo_spin"] = four_figures(v).into();
            }
            if let Some(v) = run.published(DISC_SIZE) {
                row["disc_kpc"] = four_figures(v / kpc).into();
            }
            // How much of the disc turns against the rest of it.
            if r.disc_gross > 0.0 {
                let against = 0.5 * (1.0 - turn_of(disc) / r.disc_gross);
                row["against"] = four_figures(against.max(0.0)).into();
            }
        }
        row["halo_axis"] = serde_json::json!(axis(halo));
        row["disc_axis"] = serde_json::json!(axis(disc));
        let shares = POOLS.iter().zip(&r.pools).skip(1);
        let mut turning: BTreeMap<&str, f64> = shares.map(|(p, h)| (*p, sizes(h))).collect();
        turning.insert("orbits", sizes(&r.orbits));
        row["turning"] = serde_json::json!(turning);
        history.push(row);
    }
    let heavy = books.brought.iter().filter(|b| b.share >= HEAVY);
    let companions: Vec<_> = heavy
        .map(|b| {
            serde_json::json!({
                "from": b.from, "fell_s": seconds(b.t), "share": four_figures(b.share),
                "brought": sizes(&b.orbit), "axis": axis(&b.orbit),
                "arrived": four_figures(b.arrived * UNIT_TURN),
            })
        })
        .collect();
    Ok(serde_json::json!({
        "address": g.halo,
        "turning_unit": "solar masses x kpc x km/s",
        "history": history,
        "companions": companions,
    }))
}
