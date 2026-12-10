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
    let (source, body, at_s, sv, _, _) = surveyed(a.from, a.options, a.quick)?;
    if sv.atlas.layers().is_none() {
        return Err(err(
            "no_ground",
            format!("{} has no ground to hold caves", body.label),
        ));
    }
    let settings = sse_surface::settings();
    let ground = sse_surface::ground::settings();
    let table = sse_surface::landforms::table();
    // KR2: the passages round a site, kept in the store (stage
    // `surface.caves`): Land asks again on every return to a landing.
    let caves = sse_kept::get::<Caves>(&CavesAsk {
        from: sv.keyed().key(),
        survey: &sv,
        settings: &settings.caves,
        ground: &ground,
        table: &table,
        lat_deg: a.lat_deg,
        lon_deg: a.lon_deg,
        radius_km: radius,
    });
    let caves = &caves.0;
    let mut o = serde_json::json!({
        "body": body.address.to_string(),
        "label": body.label,
        "source": source,
        "caves": caves,
    });
    // Each passage's label (GU3d's scheme): one identity for maps, discovery
    // and naming, keyed by the passage's own id; a GM's name wins.
    let lab = sse_surface::named::Labeller::new(
        &sv.settings.features,
        &sv.seed,
        &sv.envelope.address,
        &table,
    );
    let register = sv.register();
    let register = match register.as_ref() {
        Some(Ok(r)) => Some(r),
        _ => None,
    };
    for (k, p) in caves.passages.iter().enumerate() {
        let key = p.id.split_once('@').map_or(p.id.as_str(), |(_, k)| k);
        let group = (p.kind != "lava-tube").then_some(sse_surface::landforms::PASSAGE);
        let mut l = lab.label(&p.kind, group, key, |f| match f {
            "length_m" => Some(p.length_km * 1000.0),
            "width_m" => Some(p.width_m),
            "depth_m" => Some(p.depth_m),
            _ => None,
        });
        if let Some(reg) = register {
            l.name = reg.name_over(&l.id, None, reg.epoch_myr, &l.name);
        }
        o["caves"]["passages"][k]["label"] = serde_json::to_value(&l).expect("plain data");
    }
    if let Some(t) = at_s {
        o["at_s"] = t.into();
    }
    Ok(o)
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
struct Passages(sse_surface::caves::CaveSurvey);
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
