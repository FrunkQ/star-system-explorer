//! Lights (track LT, one light design; Alex 6 Dec 2026: "one system for
//! all"): a lamp someone set down in a cave, a floodlight on a landing pad,
//! a beacon on a ridge, a city's lights. A light is a small place of
//! interest hung off a bigger one, its parent: a world, a generated feature
//! (`feature:<id>`), a construct, a site. Its address is the parent's child
//! `light:<id>`, so it is found, named and renamed like any other place.
//!
//! Only the lights people place are kept here, because placing one is a deed.
//! Lights that come with something else are not stored twice: a ship's lamps
//! are its light parts (base-parts), the walker's own lamp is the carried
//! lamp table (base-light). All three are drawn by the same path in the
//! renderer from the same numbers: the light given out in lumens, the beam's
//! half-angle, its colour and, for a city's many lamps rolled into one, how
//! wide they spread.
//!
//! A light is one `record.light` event about its own address, its parent as
//! the second subject. Nothing is edited in place: a later event for the same
//! light replaces it (switching it off is a replacement with `on` false), and
//! a withdrawal takes it away. Lights live in the event's `data` only, never
//! in the fold's facts, so no physics flow reads them (rule 2.2.1): the
//! climate does not warm under a lamp.

use crate::{field, kinds, Audience, RecordError, GM_WRITER};
use serde::{Deserialize, Serialize};
use sse_chronicle::{Chronicle, Event, EventBody, Evidence, Payload, Publisher, UniverseTime};
use sse_core::cbor::Value;
use sse_core::order::Order as _;
use sse_core::{Address, ContentHash};
use std::collections::BTreeMap;

/// Where a light stands, in its parent's terms.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
#[serde(untagged)]
pub enum LightAt {
    /// On a world's ground (or a feature on it): latitude and longitude in
    /// degrees, and its height above the ground there in metres.
    Ground {
        lat_deg: f64,
        lon_deg: f64,
        #[serde(default)]
        up_m: f64,
    },
    /// On a construct (or anything with its own frame): metres in that frame.
    Frame { x_m: f64, y_m: f64, z_m: f64 },
}

/// Which way a light points: bearing from north toward east and height above
/// the level, degrees. Absent: straight down for a beam, nowhere for a light
/// that shines all round.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct LightAim {
    pub az_deg: f64,
    pub el_deg: f64,
}

/// A light to write.
#[derive(Clone, PartialEq, Debug)]
pub struct LightDraft {
    /// What it hangs off; the light's address is `<parent>/light:<id>`.
    pub parent: Address,
    pub id: String,
    /// A plain label ("lamp", "floodlight", "beacon", "city"); never a rule.
    pub kind: String,
    pub name: String,
    /// The light it gives out, lumens (a hand torch 1,000; a stadium mast
    /// 150,000; a city its sum).
    pub flux_lm: f64,
    /// The beam's half-angle, degrees; 180 shines all round.
    pub beam_deg: f64,
    /// Its colour as a colour temperature, kelvin; absent: white (the light
    /// the screen's own white stands for, so colours show true under it).
    pub colour_k: Option<f64>,
    /// Many lamps rolled into one spread over this radius, metres (a city
    /// seen from orbit); 0: one lamp.
    pub spread_m: f64,
    pub at: LightAt,
    pub aim: Option<LightAim>,
    pub on: bool,
    pub audience: Audience,
    pub writer: String,
    pub reason: Option<String>,
    /// The pack, import or rule it comes from, for "Why?".
    pub source: Option<String>,
    pub withdraw: bool,
}

/// A light as the record reads it back.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct LightRecord {
    pub light: Address,
    pub parent: Address,
    pub id: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub kind: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub name: String,
    pub flux_lm: f64,
    pub beam_deg: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub colour_k: Option<f64>,
    #[serde(default)]
    pub spread_m: f64,
    pub at: LightAt,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub aim: Option<LightAim>,
    pub on: bool,
    pub since_s: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub until_s: Option<i64>,
    pub audience: Audience,
    pub writer: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    /// The event that wrote it.
    pub event: String,
}

impl LightRecord {
    /// May this audience see it? The GM sees all; others need the audience.
    /// (Whether a player can see the light itself is the eye's business, not
    /// the record's: a lamp shines on whoever is there.)
    pub fn visible_to(&self, audience: &str) -> bool {
        audience == GM_WRITER || self.audience.includes(audience)
    }
}

/// The dimmest and brightest lights the record takes, lumens: a glow-worm's
/// tenth of a lumen is a light, and nothing a people builds outshines a star
/// (10^28 lm is about the Sun's own 3.6×10^28; above it, it is a star and
/// belongs to the star's own facts).
pub const FLUX_RANGE_LM: (f64, f64) = (1e-3, 1e28);
/// Colour temperatures the record takes, kelvin (a candle's 1,800 K down to
/// sodium's look is held by 1,000; a clear blue sky's 40,000 K up).
pub const COLOUR_RANGE_K: (f64, f64) = (1000.0, 40000.0);

fn text(v: &str) -> Value {
    Value::Text(v.into())
}

fn num(m: &BTreeMap<String, Value>, k: &str) -> Option<f64> {
    match m.get(k) {
        Some(Value::Float(f)) => Some(*f),
        Some(Value::Int(i)) => Some(*i as f64),
        _ => None,
    }
}

/// Check a draft's numbers; the reason when one is out of reach.
pub fn check(d: &LightDraft) -> Result<(), String> {
    let finite = |x: f64, what: &str| {
        if x.is_finite() {
            Ok(())
        } else {
            Err(format!("{what} must be a number"))
        }
    };
    finite(d.flux_lm, "flux_lm")?;
    if !(d.flux_lm >= FLUX_RANGE_LM.0 && d.flux_lm <= FLUX_RANGE_LM.1) {
        return Err(format!(
            "flux_lm {} is outside {:e} to {:e} lumens",
            d.flux_lm, FLUX_RANGE_LM.0, FLUX_RANGE_LM.1
        ));
    }
    finite(d.beam_deg, "beam_deg")?;
    if !(d.beam_deg > 0.0 && d.beam_deg <= 180.0) {
        return Err("beam_deg is a half-angle above 0 and at most 180 (all round)".into());
    }
    if let Some(k) = d.colour_k {
        finite(k, "colour_k")?;
        if !(COLOUR_RANGE_K.0..=COLOUR_RANGE_K.1).contains(&k) {
            return Err(format!(
                "colour_k {k} is outside {} to {} K",
                COLOUR_RANGE_K.0, COLOUR_RANGE_K.1
            ));
        }
    }
    finite(d.spread_m, "spread_m")?;
    if d.spread_m < 0.0 {
        return Err("spread_m is a radius, 0 or more".into());
    }
    match d.at {
        LightAt::Ground {
            lat_deg,
            lon_deg,
            up_m,
        } => {
            finite(lat_deg, "lat_deg")?;
            finite(lon_deg, "lon_deg")?;
            finite(up_m, "up_m")?;
            if !(-90.0..=90.0).contains(&lat_deg) {
                return Err("lat_deg is from -90 to 90".into());
            }
        }
        LightAt::Frame { x_m, y_m, z_m } => {
            finite(x_m, "x_m")?;
            finite(y_m, "y_m")?;
            finite(z_m, "z_m")?;
        }
    }
    if let Some(a) = d.aim {
        finite(a.az_deg, "az_deg")?;
        finite(a.el_deg, "el_deg")?;
        if !(-90.0..=90.0).contains(&a.el_deg) {
            return Err("el_deg is from -90 (down) to 90 (up)".into());
        }
    }
    Ok(())
}

/// Write a light (or switch it, move it, withdraw it): one `record.light`
/// event. Returns the light's address.
pub fn set_light(
    ch: &mut Chronicle,
    d: &LightDraft,
    at: UniverseTime,
    publisher: &Publisher,
) -> Result<(Address, ContentHash), RecordError> {
    let bad = |w: String| RecordError::BadValue {
        kind: "light".into(),
        why: w,
    };
    if d.parent.segments().first().map(|s| s.kind()) != Some("u") {
        return Err(bad(format!(
            "{}: a light hangs off a place in a universe",
            d.parent
        )));
    }
    let light = d
        .parent
        .child_key("light", &d.id)
        .map_err(|e| bad(format!("{:?}: {e}", d.id)))?;
    if d.writer.is_empty() {
        return Err(bad("no writer".into()));
    }
    if !d.withdraw {
        check(d).map_err(bad)?;
    }
    let audience = d.audience.normal().map_err(bad)?;
    let mut m = BTreeMap::new();
    m.insert("id".to_string(), text(&d.id));
    if !d.kind.is_empty() {
        m.insert("kind".into(), text(&d.kind));
    }
    if !d.name.is_empty() {
        m.insert("name".into(), text(&d.name));
    }
    m.insert("flux_lm".into(), Value::Float(d.flux_lm));
    m.insert("beam_deg".into(), Value::Float(d.beam_deg));
    if let Some(k) = d.colour_k {
        m.insert("colour_k".into(), Value::Float(k));
    }
    if d.spread_m > 0.0 {
        m.insert("spread_m".into(), Value::Float(d.spread_m));
    }
    match d.at {
        LightAt::Ground {
            lat_deg,
            lon_deg,
            up_m,
        } => {
            m.insert("lat_deg".into(), Value::Float(lat_deg));
            m.insert("lon_deg".into(), Value::Float(lon_deg));
            m.insert("up_m".into(), Value::Float(up_m));
        }
        LightAt::Frame { x_m, y_m, z_m } => {
            m.insert("x_m".into(), Value::Float(x_m));
            m.insert("y_m".into(), Value::Float(y_m));
            m.insert("z_m".into(), Value::Float(z_m));
        }
    }
    if let Some(a) = d.aim {
        m.insert("az_deg".into(), Value::Float(a.az_deg));
        m.insert("el_deg".into(), Value::Float(a.el_deg));
    }
    m.insert("on".into(), Value::Bool(d.on));
    m.insert("audience".into(), audience.to_value());
    m.insert("writer".into(), text(&d.writer));
    if let Some(r) = &d.reason {
        m.insert("reason".into(), text(r));
    }
    if let Some(s) = &d.source {
        m.insert("source".into(), text(s));
    }
    if d.withdraw {
        m.insert("withdraw".into(), Value::Bool(true));
    }
    let e = Event::new(EventBody {
        kind: kinds::LIGHT.into(),
        subject: vec![light.clone(), d.parent.clone()],
        occurred_at: at,
        activated_at: at,
        recognised_at: ch.next_stamp(),
        causes: vec![],
        payload: Payload {
            data: Some(Value::Map(m)),
            ..Default::default()
        },
        evidence: Evidence::Authored,
        publisher: publisher.clone(),
    })?;
    Ok((light, ch.append(e)?))
}

/// Read one `record.light` event: the light, and whether it withdraws.
fn light_of(e: &Event) -> Option<(LightRecord, bool)> {
    if e.body.kind != kinds::LIGHT {
        return None;
    }
    let Some(Value::Map(m)) = &e.body.payload.data else {
        return None;
    };
    let at = match (num(m, "lat_deg"), num(m, "lon_deg")) {
        (Some(lat_deg), Some(lon_deg)) => LightAt::Ground {
            lat_deg,
            lon_deg,
            up_m: num(m, "up_m").unwrap_or(0.0),
        },
        _ => LightAt::Frame {
            x_m: num(m, "x_m").unwrap_or(0.0),
            y_m: num(m, "y_m").unwrap_or(0.0),
            z_m: num(m, "z_m").unwrap_or(0.0),
        },
    };
    let aim = match (num(m, "az_deg"), num(m, "el_deg")) {
        (Some(az_deg), Some(el_deg)) => Some(LightAim { az_deg, el_deg }),
        _ => None,
    };
    let l = LightRecord {
        light: e.body.subject.first()?.clone(),
        parent: e.body.subject.get(1)?.clone(),
        id: field(m, "id")?.to_string(),
        kind: field(m, "kind").unwrap_or("").to_string(),
        name: field(m, "name").unwrap_or("").to_string(),
        flux_lm: num(m, "flux_lm")?,
        beam_deg: num(m, "beam_deg")?,
        colour_k: num(m, "colour_k"),
        spread_m: num(m, "spread_m").unwrap_or(0.0),
        at,
        aim,
        on: !matches!(m.get("on"), Some(Value::Bool(false))),
        since_s: e.body.occurred_at.s,
        until_s: None,
        audience: m
            .get("audience")
            .and_then(Audience::from_value)
            .unwrap_or_else(Audience::gm),
        writer: field(m, "writer").unwrap_or("").to_string(),
        reason: field(m, "reason").map(str::to_string),
        source: field(m, "source").map(str::to_string),
        event: e.id.hex(),
    };
    Some((l, matches!(m.get("withdraw"), Some(Value::Bool(true)))))
}

/// Every light placed by `at`, in fold order, with `until_s` on those a later
/// event (also by `at`) replaced or withdrew.
pub fn history<'a>(
    events: impl IntoIterator<Item = &'a Event>,
    at: UniverseTime,
) -> Vec<LightRecord> {
    let mut sel: Vec<&Event> = events
        .into_iter()
        .filter(|e| e.body.kind == kinds::LIGHT && e.body.activated_at <= at)
        .collect();
    sel.order_by_key(|e| e.order_key());
    let mut out: Vec<LightRecord> = vec![];
    let mut live: BTreeMap<Address, usize> = BTreeMap::new();
    for e in sel {
        let Some((l, withdraw)) = light_of(e) else {
            continue;
        };
        if let Some(i) = live.remove(&l.light) {
            out[i].until_s = Some(l.since_s);
        }
        if !withdraw {
            live.insert(l.light.clone(), out.len());
            out.push(l);
        }
    }
    out
}

/// The lights standing at `at` under `bounds` (a world, a feature, a
/// construct) that `audience` may see, switched on or off.
pub fn lights_at<'a>(
    events: impl IntoIterator<Item = &'a Event>,
    at: UniverseTime,
    bounds: &Address,
    audience: &str,
) -> Vec<LightRecord> {
    history(events, at)
        .into_iter()
        .filter(|l| l.until_s.is_none() && bounds.contains(&l.parent) && l.visible_to(audience))
        .collect()
}
