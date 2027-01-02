//! `survey_caves`: S14a's Site-level cave survey. A world is surveyed
//! (through the same cache as `survey_surface`), and the lava-tube passages
//! within `radius_km` of a site are placed from its tube fields' envelopes,
//! with the landform table's passage rows (GU10) beside them.

use crate::err;
use crate::protocol::Response;
use crate::survey::{surveyed, From};
use sse_core::draw::{Draws, Stream};

/// Default window around the site, km.
pub const DEFAULT_RADIUS_KM: f64 = 5.0;

pub(crate) struct Ask<'a> {
    pub from: From<'a>,
    pub options: Option<&'a sse_surface::survey::SurveyOptions>,
    pub quick: bool,
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub radius_km: Option<f64>,
}

pub(crate) fn survey_caves(a: Ask) -> Result<serde_json::Value, Response> {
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
    let (source, body, at_s, sv, _, record) = surveyed(a.from, a.options, a.quick)?;
    if sv.atlas.layers().is_none() {
        return Err(err(
            "no_ground",
            format!("{} has no ground to hold caves", body.label),
        ));
    }
    let table = sse_surface::landforms::table();
    let caves = passages_at(&sv, a.lat_deg, a.lon_deg, radius);
    let caves = &caves.0;
    let mut o = serde_json::json!({
        "body": body.address.to_string(),
        "label": body.label,
        "source": source,
        "caves": caves,
    });
    // Each passage's label (GU3d's scheme): one identity for maps, discovery
    // and naming, keyed by the passage's own id; a GM's name wins.
    let register = sv.register();
    let register = match register.as_ref() {
        Some(Ok(r)) => Some(r),
        _ => None,
    };
    let names = crate::ground::Names::new(&sv, &table, register, &record);
    for (k, p) in caves.passages.iter().enumerate() {
        o["caves"]["passages"][k]["label"] =
            serde_json::to_value(names.passage(p)).expect("plain data");
    }
    if let Some(t) = at_s {
        o["at_s"] = t.into();
    }
    Ok(o)
}

fn records_json(
    caves: &[sse_surface::record_caves::RecordCave],
    names: &crate::ground::Names,
) -> serde_json::Value {
    caves
        .iter()
        .map(|c| {
            let mut v = serde_json::to_value(c).expect("plain data");
            v["label"] = serde_json::to_value(names.record_cave(c)).expect("plain data");
            v
        })
        .collect()
}

/// `record_caves`: the caves a world is known for, measured from a site or
/// each from its own way in.
pub(crate) fn record_caves(
    from: From<'_>,
    options: Option<&sse_surface::survey::SurveyOptions>,
    quick: bool,
    site: Option<[f64; 2]>,
) -> Result<serde_json::Value, Response> {
    let (_, body, at_s, sv, _, record) = surveyed(from, options, quick)?;
    let table = sse_surface::landforms::table();
    let register = sv.register();
    let register = match register.as_ref() {
        Some(Ok(r)) => Some(r),
        _ => None,
    };
    let names = crate::ground::Names::new(&sv, &table, register, &record);
    let mut o = serde_json::json!({
        "body": body.address.to_string(),
        "caves": match site {
            None => records_json(&records_of(&sv).0, &names),
            Some([la, lo]) => records_json(
                &records_of(&sv)
                    .0
                    .iter()
                    .map(|c| c.seen_from(la, lo, sv.atlas.radius_m))
                    .collect::<Vec<_>>(),
                &names,
            ),
        },
    });
    if let Some(t) = at_s {
        o["at_s"] = t.into();
    }
    Ok(o)
}

/// A world's record caves, kept in the store (stage `surface.record_caves`):
/// the whole world is searched for them, once.
pub(crate) fn records_of(sv: &crate::survey::Kept) -> std::sync::Arc<Records> {
    let ground = sse_surface::ground::settings();
    let table = sse_surface::landforms::table();
    sse_kept::get::<RecordStage>(&RecordsAsk {
        from: sv.keyed().key(),
        survey: sv,
        ground: &ground,
        table: &table,
    })
}

#[derive(serde::Serialize)]
struct RecordsAsk<'a> {
    from: Option<sse_kept::Key>,
    #[serde(skip)]
    survey: &'a sse_surface::survey::Survey,
    ground: &'a sse_surface::ground::GroundSettings,
    table: &'a sse_surface::landforms::LandformTable,
}

pub(crate) struct Records(pub Vec<sse_surface::record_caves::RecordCave>);
sse_kept::weigh_by_serde!(Records);

impl serde::Serialize for Records {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        self.0.serialize(s)
    }
}

struct RecordStage;

impl sse_kept::Stage for RecordStage {
    const ID: &'static str = "surface.record_caves";
    const VERSION: u32 = 1;
    type Ask<'a> = RecordsAsk<'a>;
    type Out = Records;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |a| {
        Records(
            sse_surface::ground::GroundWorld::of(a.survey, a.ground)
                .map(|w| sse_surface::record_caves::record_caves(&w, a.table))
                .unwrap_or_default(),
        )
    };
}

/// The passages round a site, kept in the store (KR2, stage
/// `surface.caves`): Land asks again on every return to a landing.
pub(crate) fn passages_at(
    sv: &crate::survey::Kept,
    lat_deg: f64,
    lon_deg: f64,
    radius_km: f64,
) -> std::sync::Arc<Passages> {
    let settings = sse_surface::settings();
    let ground = sse_surface::ground::settings();
    let table = sse_surface::landforms::table();
    sse_kept::get::<Caves>(&CavesAsk {
        from: sv.keyed().key(),
        survey: sv,
        settings: &settings.caves,
        ground: &ground,
        table: &table,
        lat_deg,
        lon_deg,
        radius_km,
    })
}

/// The record of the passages round a site: the survey they are placed in,
/// named by its key in the store (its atlas, tube fields, seed and world),
/// the cave settings and the site. The survey rides beside the record.
#[derive(serde::Serialize)]
struct CavesAsk<'a> {
    from: Option<sse_kept::Key>,
    #[serde(skip)]
    survey: &'a sse_surface::survey::Survey,
    settings: &'a sse_surface::caves::CaveSettings,
    /// The ground settings and landform table the passage rows read (GU10).
    ground: &'a sse_surface::ground::GroundSettings,
    table: &'a sse_surface::landforms::LandformTable,
    lat_deg: f64,
    lon_deg: f64,
    radius_km: f64,
}

/// The passages found.
pub(crate) struct Passages(pub sse_surface::caves::CaveSurvey);
sse_kept::weigh_by_serde!(Passages);

impl serde::Serialize for Passages {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        self.0.serialize(s)
    }
}

/// The lava-tube passages and the landform table's passage rows round a site
/// (stage `surface.caves`).
struct Caves;

impl sse_kept::Stage for Caves {
    const ID: &'static str = "surface.caves";
    const VERSION: u32 = 2;
    type Ask<'a> = CavesAsk<'a>;
    type Out = Passages;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |a| {
        let sv = a.survey;
        let d = Draws::new(
            sv.seed,
            sv.envelope.address.clone(),
            Stream::new("surface.caves.v1").expect("valid stream"),
        );
        let mut caves = sse_surface::caves::passages(
            a.settings,
            &sv.atlas,
            &sv.tubes,
            &d,
            a.lat_deg,
            a.lon_deg,
            a.radius_km,
        );
        // GU10: the landform table's passage rows (solution caves, ice caves).
        if let Some(world) = sse_surface::ground::GroundWorld::of(sv, a.ground) {
            let (rows, more) = sse_surface::caves::row_passages(
                a.settings,
                &world,
                a.table,
                a.lat_deg,
                a.lon_deg,
                caves.radius_km,
            );
            caves.add_rows(rows, more);
        }
        Passages(caves)
    };
}
