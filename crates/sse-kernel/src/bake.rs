//! ER11a: the `bake` op (edits-reach design section 11). The kernel bakes
//! tables for the renderer from the physics in force, in the one format
//! `sse.table/1` (`sse_physics::table`), so the renderer keeps only
//! geometry and lookups and an edit to a law changes the picture.
//!
//! Adding a table: write its producer in the crate that owns the law (a
//! function from the subject and size to a `sse_physics::table::Baked`,
//! reading blocks from the physics in force), add one row to [`TABLES`] and
//! one arm to [`produce`], and give it a test that its sampling is within
//! its bound (`sse_physics::table::check_sampling`, run by `Table::seal`).

use crate::err;
use crate::protocol::Response;
use sse_physics::table::{Size, Table};
use std::sync::Arc;

/// The tables the kernel bakes: id, then what it is, for the error that
/// lists them.
pub const TABLES: &[(&str, &str)] = &[(
    sse_light::disc_table::ID,
    "a thin disc round a compact mass: shift and the ring's T⁴ against radius and the ray's angular momentum over radius (subject: mass_kg or gravitational_radius_m, and rate_kg_s, inner_m and outer_m, or read_light_paths' feed)",
)];

type Out = Result<Response, Response>;

/// The record of a baked table: its id, its subject (numbers as doubles),
/// and its size. The physics hash every table is sealed with is in every
/// key already (KR2), and the blocks it reads are the physics in force.
#[derive(serde::Serialize)]
struct BakeAsk<'a> {
    id: &'a str,
    subject: &'a serde_json::Value,
    size: Size,
    tier: &'a Option<String>,
}

/// A table baked for the renderer (stage `bake.table`, KR2).
struct Baked;

impl sse_kept::Stage for Baked {
    const ID: &'static str = "bake.table";
    const VERSION: u32 = 1;
    type Ask<'a> = BakeAsk<'a>;
    type Out = Result<Table, String>;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |a| {
        let physics = sse_physics::in_force();
        let hash = physics.hash().hex();
        let baked = produce(a.id, a.subject, a.size, &physics)?;
        Table::seal(a.id, a.subject.clone(), a.size, a.tier.clone(), hash, baked)
    };
}

fn produce(
    id: &str,
    subject: &serde_json::Value,
    size: Size,
    physics: &sse_physics::Physics,
) -> Result<sse_physics::table::Baked, String> {
    match id {
        sse_light::disc_table::ID => {
            let blocks = physics.blocks().clone();
            let get = move |id: &str| blocks.get(id).cloned();
            sse_light::disc_table::bake(subject, size, &get)
        }
        _ => Err(format!(
            "no table {id}; the kernel bakes: {}",
            TABLES
                .iter()
                .map(|(i, what)| format!("{i} ({what})"))
                .collect::<Vec<_>>()
                .join("; ")
        )),
    }
}

/// Bake (or hand back the kept copy of) one table.
pub fn bake(
    physics: &Arc<sse_physics::Physics>,
    id: &str,
    subject: Option<serde_json::Value>,
    tier: Option<String>,
    with_values: bool,
) -> Out {
    let out = |t: &Table, kept: bool, tier: &Option<String>| {
        let mut v = serde_json::to_value(t).expect("plain data");
        v["tier"] = tier.clone().map_or(serde_json::Value::Null, Into::into);
        if !with_values {
            v["values"] = serde_json::Value::Null;
        }
        Response::Baked { table: v, kept }
    };
    // Numbers as doubles, so 281, 281.0 and 2.81e2 are one subject: the same
    // key, and the same echo whichever way the request was spelled (a
    // browser's JSON writes 1476600000.0 as 1476600000).
    let subject = as_doubles(subject.unwrap_or(serde_json::Value::Null));
    let size = Size::of_tier(tier.as_deref());
    debug_assert_eq!(physics.hash(), sse_physics::in_force().hash());
    let ask = BakeAsk {
        id,
        subject: &subject,
        size,
        tier: &tier,
    };
    // `kept` says whether the store already held it: a fact about the
    // store, never about the table, which is the same either way.
    let held = sse_kept::holds::<Baked>(&ask);
    let table = sse_kept::get::<Baked>(&ask);
    match table.as_ref() {
        Ok(t) => Ok(out(t, held, &tier)),
        Err(e) => Err(err("bad_table", e.clone())),
    }
}

/// Every number in `v` as a double.
fn as_doubles(v: serde_json::Value) -> serde_json::Value {
    use serde_json::Value;
    match v {
        Value::Number(n) => n
            .as_f64()
            .and_then(serde_json::Number::from_f64)
            .map_or(Value::Number(n), Value::Number),
        Value::Array(a) => Value::Array(a.into_iter().map(as_doubles).collect()),
        Value::Object(o) => Value::Object(o.into_iter().map(|(k, v)| (k, as_doubles(v))).collect()),
        other => other,
    }
}
