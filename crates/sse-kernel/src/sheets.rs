//! A catalogued system's sheet (`provides.other.systems.<id>` of a pack:
//! base-sol's Solar System, base-starters' double stars, a content pack's own)
//! read into facts: the one mapping, used by the `enter_sheet` op and by the
//! reference universe.
//!
//! Every row stands at its own id (`star:sun`, `body:earth/body:moon`,
//! `belt:main-belt`), never at its place in the list, so a row added to a
//! sheet moves no address, and a campaign can be brought up to date with a
//! newer sheet. A plain key is the catalogue's own; `@` keys are what people
//! at the table made.

use crate::author::Facts;
pub(crate) use crate::reference::{sol, SHEET_AGE};
use serde_json::{json, Value as J};
use sse_core::cbor::Value;
use sse_core::math as m;
use sse_core::Address;
use std::collections::BTreeMap;

/// A sheet laid out under a system: its rows' addresses, and its facts.
pub(crate) struct Laid {
    /// Row id to address: bodies as their hosts allow, then regions.
    pub addresses: Vec<(String, Address)>,
    pub facts: Facts,
}

/// Units a fact is held in as printed: SI, and the few the kernel holds that
/// are names or shares of a named thing.
const AS_PRINTED: [&str; 17] = [
    "1",
    "m",
    "kg",
    "s",
    "K",
    "W",
    "W/m2",
    "Pa",
    "m/s",
    "kg/m3",
    "rad",
    "earth_oceans",
    "substance",
    "model",
    "heights",
    "pigment",
    "growth",
];

fn text<'a>(row: &'a J, key: &str) -> Result<&'a str, String> {
    row[key]
        .as_str()
        .ok_or_else(|| format!("a sheet row has no {key}: {}", row["id"]))
}

/// A thousandth of a second of arc, rad.
const MAS: f64 = m::PI / (180.0 * 3600.0 * 1000.0);

/// A printed value as the kernel holds it. A unit not known here stops the
/// sheet, rather than entering a value in the wrong unit.
fn held(x: &J, what: &str) -> Result<J, String> {
    let unit = x["unit"].as_str().unwrap_or("1");
    let scale = match unit {
        "deg" => Some(m::PI / 180.0),
        // As star catalogues print a star's shift, creep and speed.
        "mas" => Some(MAS),
        "mas/yr" => Some(MAS / sse_core::sheet::YR_JULIAN),
        "km/s" => Some(1000.0),
        _ => None,
    };
    match (unit, &x["v"]) {
        (_, v) if scale.is_some() => v
            .as_f64()
            .map(|d| json!(d * scale.unwrap_or(1.0)))
            .ok_or_else(|| format!("{what} is not a number")),
        (u, v) if AS_PRINTED.contains(&u) => Ok(v.clone()),
        (u, _) => Err(format!("{what} is in {u:?}, which cannot be held")),
    }
}

/// Lay `sheet` out under `system`, called `title`.
pub(crate) fn lay(sheet: &J, system: &Address, title: &str) -> Result<Laid, String> {
    let none = vec![];
    let rows = |k: &str| sheet[k].as_array().unwrap_or(&none);
    let bodies = rows("bodies");
    if bodies.is_empty() {
        return Err("the sheet lists no bodies".into());
    }
    let mut at: BTreeMap<String, Address> = BTreeMap::new();
    let mut addresses = vec![];
    let mut place = |at: &mut BTreeMap<String, Address>, id: &str, a: Address| {
        addresses.push((id.to_string(), a.clone()));
        at.insert(id.to_string(), a)
            .map_or(Ok(()), |_| Err(format!("two rows are called {id:?}")))
    };
    // A row waits until its host stands.
    let mut left: Vec<&J> = bodies.iter().collect();
    while !left.is_empty() {
        let Some(i) = left
            .iter()
            .position(|b| b["host"].as_str().is_none_or(|h| at.contains_key(h)))
        else {
            let ids: Vec<&str> = left.iter().filter_map(|b| b["id"].as_str()).collect();
            return Err(format!("no host for {}", ids.join(", ")));
        };
        let b = left.remove(i);
        let id = text(b, "id")?;
        let a = match b["host"].as_str().map(|h| &at[h]) {
            None => system.child_key("star", id),
            Some(h) if h.last().kind() == "star" => system.child_key("body", id),
            Some(h) => h.child_key("body", id),
        };
        place(&mut at, id, a.map_err(|e| format!("{id}: {e}"))?)?;
    }
    for r in rows("regions") {
        let id = text(r, "id")?;
        let a = system
            .child_key("belt", id)
            .map_err(|e| format!("{id}: {e}"))?;
        place(&mut at, id, a)?;
    }

    let mut facts: Facts = BTreeMap::new();
    let mut put = |a: &Address, f: &str, v: &J| -> Result<(), String> {
        let v = crate::json_to_value(v).map_err(|e| format!("{a} {f}: {e}"))?;
        facts.entry(a.clone()).or_default().insert(f.into(), v);
        Ok(())
    };
    let host = |row: &J| -> Result<Option<J>, String> {
        row["host"].as_str().map_or(Ok(None), |h| {
            at.get(h)
                .map(|a| Some(json!(a.to_string())))
                .ok_or_else(|| format!("no host {h:?}"))
        })
    };
    put(system, "name", &json!(title))?;
    for b in bodies {
        let id = text(b, "id")?;
        let a = &at[id];
        put(a, "name", &b["name"])?;
        put(a, "body.kind", &b["kind"])?;
        if let Some(h) = host(b)? {
            put(a, "orbit.host", &h)?;
        }
        for (f, x) in b["values"].as_object().into_iter().flatten() {
            if f == SHEET_AGE {
                let g = x["v"].as_f64().ok_or("the system's age is not a number")?;
                let s = g * 1e9 * sse_core::sheet::YR_JULIAN;
                put(system, "system.age", &json!(s))?;
            } else {
                put(a, f, &held(x, &format!("{id} {f}"))?)?;
            }
        }
    }
    for r in rows("regions") {
        let id = text(r, "id")?;
        let a = &at[id];
        put(a, "name", &r["name"])?;
        put(a, "body.kind", &json!(r["kind"].as_str().unwrap_or("belt")))?;
        if let Some(h) = host(r)? {
            put(a, "orbit.host", &h)?;
        }
        let shape = if id.contains("oort") {
            "sphere"
        } else {
            "disc"
        };
        put(a, "belt.shape", &json!(shape))?;
        for (f, v) in [
            ("body.radius_inner", &r["inner_m"]),
            ("body.radius_outer", &r["outer_m"]),
            ("ring.optical_depth", &r["optical_depth"]),
            ("ring.optical_depth_low", &r["optical_depth_range"][0]),
            ("ring.optical_depth_high", &r["optical_depth_range"][1]),
            ("body.albedo", &r["albedo"]),
        ] {
            if v.is_number() {
                put(a, f, v)?;
            }
        }
    }
    Ok(Laid { addresses, facts })
}

/// Where a value of the built-in Solar System sheet was printed: the
/// citation of the row at `a`'s key, for `field`. The save holds the values;
/// their citations are read from the sheet by the row's id.
pub(crate) fn sol_citation(a: &Address, field: &str) -> Option<String> {
    let sheet = sol();
    let id = a.last().key();
    let row = |list: &str| sheet[list].as_array()?.iter().find(|r| r["id"] == id);
    let src = match (a.last().kind(), field) {
        ("sys", "system.age") => &sheet["bodies"][0]["values"][SHEET_AGE]["src"],
        ("belt", _) => &row("regions")?["src"],
        _ => &row("bodies")?["values"][field]["src"],
    };
    let s = sheet["sources"]
        .as_array()?
        .iter()
        .find(|s| s["id"] == *src)?;
    let link = |k: &str, pre: &str| s[k].as_str().map(|x| format!(" {pre}{x}"));
    Some(format!(
        "{}{}",
        s["text"].as_str()?,
        link("doi", "doi:")
            .or_else(|| link("url", ""))
            .unwrap_or_default()
    ))
}

/// The pack and system a sheet event came from (`payload.data.sheet`).
pub(crate) fn sheet_of(e: &sse_chronicle::Event) -> Option<(&str, &str)> {
    let Some(Value::Map(d)) = &e.body.payload.data else {
        return None;
    };
    let Some(Value::Map(s)) = d.get("sheet") else {
        return None;
    };
    match (s.get("pack"), s.get("id")) {
        (Some(Value::Text(p)), Some(Value::Text(i))) => Some((p, i)),
        _ => None,
    }
}
