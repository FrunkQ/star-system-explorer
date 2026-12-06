//! `survey_caves`: S14a's Site-level cave survey. A world is surveyed
//! (through the same cache as `survey_surface`), and the lava-tube passages
//! within `radius_km` of a site are placed from its tube fields' envelopes,
//! with the landform table's passage rows (GU10) beside them.

use crate::err;
use crate::protocol::Response;
use crate::survey::{surveyed, Cache, From};
use sse_core::draw::{Draws, Stream};

/// Default window around the site, km.
pub const DEFAULT_RADIUS_KM: f64 = 5.0;

pub(crate) struct Ask<'a> {
    pub from: From<'a>,
    pub options: Option<&'a serde_json::Value>,
    pub quick: bool,
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub radius_km: Option<f64>,
}

pub(crate) fn survey_caves(a: Ask, cache: &mut Cache) -> Result<serde_json::Value, Response> {
    if !(-90.0..=90.0).contains(&a.lat_deg) || !a.lon_deg.is_finite() {
        return Err(err(
            "bad_request",
            "site: lat_deg in -90..90 and a finite lon_deg",
        ));
    }
    let radius = a.radius_km.unwrap_or(DEFAULT_RADIUS_KM);
    if !(radius.is_finite() && radius > 0.0) {
        return Err(err("bad_request", "radius_km must be above 0"));
    }
    let (source, body, at_s, sv, _) = surveyed(a.from, a.options, a.quick, cache)?;
    if sv.atlas.layers().is_none() {
        return Err(err(
            "no_ground",
            format!("{} has no ground to hold caves", body.label),
        ));
    }
    let d = Draws::new(
        sv.seed,
        sv.envelope.address.clone(),
        Stream::new("surface.caves.v1").expect("valid stream"),
    );
    let cs = sse_surface::scenario::settings().caves;
    let mut caves =
        sse_surface::caves::passages(&cs, &sv.atlas, &sv.tubes, &d, a.lat_deg, a.lon_deg, radius);
    // GU10: the landform table's passage rows (solution caves, ice caves).
    let gs = sse_surface::ground::settings();
    if let Some(world) = sse_surface::ground::GroundWorld::of(sv, &gs) {
        let table = sse_surface::landforms::table();
        let (rows, more) = sse_surface::caves::row_passages(
            &cs,
            &world,
            &table,
            a.lat_deg,
            a.lon_deg,
            caves.radius_km,
        );
        caves.add_rows(rows, more);
    }
    let mut o = serde_json::json!({
        "body": body.address.to_string(),
        "label": body.label,
        "source": source,
        "caves": caves,
    });
    // Each passage's label (GU3d's scheme): one identity for maps, discovery
    // and naming, keyed by the passage's own id; a GM's name wins.
    let table = sse_surface::landforms::table();
    let lab = sse_surface::named::Labeller::new(
        &sv.settings.features,
        &sv.seed,
        &sv.envelope.address,
        &table,
    );
    for (k, p) in caves.passages.iter().enumerate() {
        let key = p.id.split_once('@').map_or(p.id.as_str(), |(_, k)| k);
        let group = (p.kind != "lava-tube").then_some(sse_surface::landforms::PASSAGE);
        let mut l = lab.label(&p.kind, group, key, |f| match f {
            "length_m" => Some(p.length_km * 1000.0),
            "width_m" => Some(p.width_m),
            "depth_m" => Some(p.depth_m),
            _ => None,
        });
        if let Some(reg) = &sv.register {
            l.name = reg.name_over(&l.id, None, reg.epoch_myr, &l.name);
        }
        o["caves"]["passages"][k]["label"] = serde_json::to_value(&l).expect("plain data");
    }
    if let Some(t) = at_s {
        o["at_s"] = t.into();
    }
    Ok(o)
}
