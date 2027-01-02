//! `read_ground_character`: GU3's read of what a world's ground is like
//! below the fact floor (ground design 3.1 and 4.0). A world is surveyed
//! through the same cache as `survey_surface`; then each asked tile gets its
//! ground character per sample (packed like KR5 tiles), each asked point its
//! numbers with the reasons, and an asked site the landform table's features
//! placed below the floor. Nothing here moves a tile hash.

use crate::err;
use crate::protocol::{GroundSite, Response, SurfaceTile};
use crate::survey::{surveyed, From};
use sse_surface::atlas::{TileKey, COVERS, MATERIALS};
use sse_surface::ground::{self, Character, GroundWorld, Sample, CHANNELS};
use sse_surface::landforms;
use sse_surface::named::{Label, Labeller};

/// Default landform window, m, and smallest feature, m.
pub const DEFAULT_RADIUS_M: f64 = 2000.0;
pub const DEFAULT_MIN_SIZE_M: f64 = 5.0;
/// Most tiles and points one read takes.
pub const MAX_TILES: usize = 16;
pub const MAX_POINTS: usize = 64;

pub(crate) struct Ask<'a> {
    pub from: From<'a>,
    pub options: Option<&'a sse_surface::survey::SurveyOptions>,
    pub quick: bool,
    pub tiles: &'a [SurfaceTile],
    pub packed: bool,
    pub points: &'a [[f64; 2]],
    pub site: Option<&'a GroundSite>,
}

pub(crate) fn read(a: Ask) -> Result<serde_json::Value, Response> {
    if a.tiles.len() > MAX_TILES || a.points.len() > MAX_POINTS {
        return Err(err(
            "bad_request",
            format!("at most {MAX_TILES} tiles and {MAX_POINTS} points a read"),
        ));
    }
    for p in a.points {
        if !(-90.0..=90.0).contains(&p[0]) || !p[1].is_finite() {
            return Err(err(
                "bad_request",
                "points: [lat_deg in -90..90, finite lon_deg]",
            ));
        }
    }
    let gs = ground::settings();
    let table = landforms::table();
    let (source, body, at_s, sv, _, record) = surveyed(a.from, a.options, a.quick)?;
    // Its floor tiles are the store's, under the atlas's key.
    let world = GroundWorld::of_kept(sv.keyed(), &gs).ok_or_else(|| {
        err(
            "no_ground",
            format!("{} has no ground to stand on", body.label),
        )
    })?;
    let mut tiles = vec![];
    for t in a.tiles {
        let key = TileKey::new(t.face, t.level, t.x, t.y)
            .ok_or_else(|| err("bad_request", "bad tile key"))?;
        let tile = sv.tile(key, sse_surface::SurveyState::Surveyed);
        let tile = tile
            .as_ref()
            .as_ref()
            .map_err(|r| err("tile_refused", format!("{r:?}")))?;
        let g = world.tile(tile);
        tiles.push(if a.packed {
            packed(&g)
        } else {
            serde_json::to_value(&g).expect("plain data")
        });
    }
    let mut reader = landforms::Reader::new(&world);
    let mut points = vec![];
    for p in a.points {
        let d = dir(p[0], p[1]);
        let Some((s, b, c)) = reader.at(d) else {
            points.push(serde_json::json!({"lat_deg": p[0], "lon_deg": p[1], "refused": "the floor tile here cannot be read"}));
            continue;
        };
        points.push(serde_json::json!({
            "lat_deg": p[0],
            "lon_deg": p[1],
            "sample": sample_json(&s),
            "t_k": b.t_k,
            "character": ground::character_json(&c),
            "why": why(&world, &s, &c, d),
        }));
    }
    let mut o = serde_json::json!({
        "body": body.address.to_string(),
        "label": body.label,
        "source": source,
        "version": ground::GROUND_VERSION,
        "floor_m": world.floor_m,
        "airless": world.airless,
        // What everything drawn below the floor folds its keys from.
        "place_seed": sv.atlas.place_seed(),
        "tiles": tiles,
        "points": points,
    });
    if let Some(l) = sv.atlas.open_liquid() {
        o["liquid"] = l.into();
    }
    if let Some(site) = a.site {
        let radius = site.radius_m.unwrap_or(DEFAULT_RADIUS_M);
        let min = site.min_size_m.unwrap_or(DEFAULT_MIN_SIZE_M);
        if !(-90.0..=90.0).contains(&site.lat_deg) || !site.lon_deg.is_finite() {
            return Err(err(
                "bad_request",
                "site: lat_deg in -90..90 and a finite lon_deg",
            ));
        }
        // A region scan: from the smallest stamped size up the window can
        // be much wider (no keyed small features to place), for finding
        // what is there in a patch (a scan, a probe, a chart of the world
        // run patch by patch).
        let stamped_from = landforms::carried_min_m(&sv.atlas, world.floor_level);
        let scan = min >= stamped_from;
        let most = if scan {
            table.classes.max_scan_radius_m
        } else {
            table.classes.max_radius_m
        };
        if !(radius > 0.0 && radius <= most) {
            return Err(err(
                "bad_request",
                format!(
                    "site radius_m above 0 and at most {} (at most {} with min_size_m at least {stamped_from:.0}, a region scan)",
                    table.classes.max_radius_m, table.classes.max_scan_radius_m
                ),
            ));
        }
        if min.is_nan() || min < table.classes.min_size_m {
            return Err(err(
                "bad_request",
                format!("site min_size_m at least {}", table.classes.min_size_m),
            ));
        }
        let ask = SiteAsk {
            from: sv.keyed().key(),
            register: sv.register_key(),
            survey: &sv,
            world: &world,
            settings: &gs,
            table: &table,
            lat_deg: site.lat_deg,
            lon_deg: site.lon_deg,
            radius_m: radius,
            min_size_m: min,
            scan,
            stamped_from_m: stamped_from,
            record: &record,
        };
        // KR2: what the site holds, kept in the store (stage `ground.site`):
        // asked again on every return to a place (the map, Land).
        let found = sse_kept::get::<Site>(&ask);
        let found = found.0.as_ref().map_err(|(code, e)| err(code, e.clone()))?;
        for (k, v) in found {
            o[k.as_str()] = v.clone();
        }
        if !record.kept.is_empty() {
            let register = sv.register();
            let names = Names::new(
                &sv,
                &table,
                register.as_ref().as_ref().and_then(|r| r.as_ref().ok()),
                &record,
            );
            crate::features::overlay(
                &mut o["landforms"],
                &names,
                &record.kept,
                dir(site.lat_deg, site.lon_deg),
                sv.atlas.radius_m,
                [radius, min],
            );
        }
    }
    if let Some(t) = at_s {
        o["at_s"] = t.into();
    }
    Ok(o)
}

/// The record of what a site holds (GU3 and GU3d: placed features or a region
/// scan, the register's features and the rivers): the atlas it reads, named
/// by its key in the store (the ground world is worked from the atlas and
/// the ground settings, both in the record), the register's key (the GM's
/// names), the ground settings, the landform table and the site. The survey
/// and the world ride beside the record.
#[derive(serde::Serialize)]
struct SiteAsk<'a> {
    from: Option<sse_kept::Key>,
    register: Option<sse_kept::Key>,
    #[serde(skip)]
    survey: &'a crate::survey::Kept,
    #[serde(skip)]
    world: &'a GroundWorld<'a>,
    settings: &'a ground::GroundSettings,
    table: &'a landforms::LandformTable,
    lat_deg: f64,
    lon_deg: f64,
    radius_m: f64,
    min_size_m: f64,
    scan: bool,
    stamped_from_m: f64,
    /// GU3d: how finely the world is charted and the names typed over its features.
    record: &'a crate::survey::Record,
}

/// A site's answer: its fields, or the code and reason it is refused.
type SiteFields = serde_json::Map<String, serde_json::Value>;
struct Found(Result<SiteFields, (String, String)>);
sse_kept::weigh_by_serde!(Found);

impl serde::Serialize for Found {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        self.0.serialize(s)
    }
}

/// What a site holds (stage `ground.site`).
struct Site;

impl sse_kept::Stage for Site {
    const ID: &'static str = "ground.site";
    const VERSION: u32 = 1;
    type Ask<'a> = SiteAsk<'a>;
    type Out = Found;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |a| Found(site_of(a));
}

/// The labels a world's generated features carry: one identity and one name
/// for the ground read, the cave survey and what the engine keeps. A name
/// typed over a feature wins, then the register's, then the drawn one.
pub(crate) struct Names<'a> {
    lab: Labeller<'a>,
    pub register: Option<&'a sse_surface::named::Register>,
    record: &'a crate::survey::Record,
}

impl<'a> Names<'a> {
    pub fn new(
        sv: &'a sse_surface::survey::Survey,
        table: &'a landforms::LandformTable,
        register: Option<&'a sse_surface::named::Register>,
        record: &'a crate::survey::Record,
    ) -> Self {
        Names {
            lab: Labeller::new(&sv.settings.features, &sv.seed, &sv.envelope.address, table)
                .charted(record.charted_m),
            register,
            record,
        }
    }

    fn over(&self, mut l: Label) -> Label {
        if let Some(reg) = self.register {
            l.name = reg.name_over(&l.id, None, 0.0, &l.name);
        }
        l.name = self.record.name(&l.id, l.name);
        l
    }

    fn landform(
        &self,
        row: &str,
        shape: &str,
        cell: &[u32; 4],
        [size_m, height_m, relief_m]: [f64; 3],
    ) -> Label {
        let [f, level, i, j] = cell;
        self.over(self.lab.label(
            row,
            Some(shape),
            &format!("{f}.{level}.{i}.{j}"),
            |f| match f {
                "size_m" => Some(size_m),
                "height_m" => Some(height_m),
                "relief_m" => Some(relief_m),
                "prominence" => landforms::prominence(height_m, relief_m),
                _ => None,
            },
        ))
    }

    pub fn stamp(&self, p: &sse_surface::atlas::stamps::Stamp) -> Label {
        self.landform(
            &p.row,
            &p.shape,
            &p.cell,
            [p.size_m, p.height_m, p.relief_m],
        )
    }

    pub fn placed(&self, p: &landforms::Placed) -> Label {
        self.landform(
            &p.row,
            &p.shape,
            &p.cell,
            [p.size_m, p.height_m, p.relief_m],
        )
    }

    pub fn passage(&self, p: &sse_surface::caves::Passage) -> Label {
        let group = (p.kind != "lava-tube").then_some(landforms::PASSAGE);
        let key = sse_surface::named::key_part(&p.id);
        self.over(self.lab.label(&p.kind, group, key, |f| match f {
            "length_m" => Some(p.length_km * 1000.0),
            "width_m" => Some(p.width_m),
            "depth_m" => Some(p.depth_m),
            _ => None,
        }))
    }

    /// A record cave's label: its row's pattern, over its record's name.
    pub fn record_cave(&self, c: &sse_surface::record_caves::RecordCave) -> Label {
        let key = sse_surface::named::key_part(&c.id);
        self.over(
            self.lab
                .label(&c.record, Some(landforms::PASSAGE), key, |f| match f {
                    "length_m" => Some(c.length_m),
                    "width_m" => Some(c.widest_hall_m),
                    "depth_m" => Some(c.depth_m),
                    _ => None,
                }),
        )
    }

    /// Any other feature, by its size: the register's (whose name it takes),
    /// a small crater, a vent, a rock.
    pub fn sized(&self, kind: &str, key: &str, size_m: f64) -> Label {
        let mut l = self
            .lab
            .label(kind, None, key, |f| (f == "size_m").then_some(size_m));
        if let Some(n) = self.register.and_then(|reg| reg.name_of(&l.id, None, 0.0)) {
            l.name = self.record.name(&l.id, n);
            return l;
        }
        self.over(l)
    }
}

fn site_of(a: &SiteAsk<'_>) -> Result<SiteFields, (String, String)> {
    let (sv, world, table, radius, min, scan, stamped_from) = (
        a.survey,
        a.world,
        a.table,
        a.radius_m,
        a.min_size_m,
        a.scan,
        a.stamped_from_m,
    );
    let mut o = serde_json::Value::Object(Default::default());
    // The register, a reading of the atlas (stage `surface.register`): the
    // names features carry. A refused one refuses the read, as before.
    let register = sv.register();
    let register = match register.as_ref() {
        Some(Err(e)) => return Err(("survey_refused".to_string(), e.clone())),
        Some(Ok(r)) => Some(r),
        None => None,
    };
    let record = a.record;
    let names = Names::new(sv, table, register, record);
    let json = |l: Label| serde_json::to_value(&l).expect("plain data");
    let stamp_label = |p: &sse_surface::atlas::stamps::Stamp| json(names.stamp(p));
    if scan {
        let centre = dir(a.lat_deg, a.lon_deg);
        let (stamps, region_cells, world_cells) = sv.atlas.stamps_in(centre, radius, min);
        let mut list = serde_json::to_value(&stamps).expect("plain data");
        for (k, p) in stamps.iter().enumerate() {
            list[k]["label"] = stamp_label(p);
        }
        o["landforms"] = serde_json::json!({
            "scan": true,
            "lat_deg": a.lat_deg,
            "lon_deg": a.lon_deg,
            "radius_m": radius,
            "min_size_m": min,
            "stamped_from_m": stamped_from,
            "stamped": list,
            "work": {"region_cells": region_cells, "world_cells": world_cells},
        });
        // The register's own features (oceans, ranges, big craters...) in
        // the window, with the names they carry.
        let r_world = sv.atlas.radius_m;
        let mut feats = vec![];
        if let Some(reg) = register {
            for f in &reg.features {
                let fd = dir(f.lat_deg, f.lon_deg);
                let d = fd[0] * centre[0] + fd[1] * centre[1] + fd[2] * centre[2];
                if sse_core::math::acos(d.clamp(-1.0, 1.0)) * r_world <= radius {
                    let name = reg.name_of(&f.id, None, 0.0).unwrap_or_default();
                    feats.push(serde_json::json!({
                        "id": f.id, "address": f.address, "kind": f.kind,
                        "name": record.name(&f.id, name),
                        "lat_deg": f.lat_deg, "lon_deg": f.lon_deg,
                        "extent_km": f.extent_km, "notable": true,
                    }));
                }
            }
        }
        o["features"] = feats.into();
    } else {
        let mut placed = landforms::place(world, table, a.lat_deg, a.lon_deg, radius, min)
            .map_err(|e| ("bad_request".to_string(), e))?;
        // L7: on a real world only what the measured map cannot hold.
        placed
            .landforms
            .retain(|p| sv.atlas.fills_near(p.size_m / 1000.0, p.lat_deg, p.lon_deg));
        placed
            .stamped
            .retain(|p| sv.atlas.fills_near(p.size_m / 1000.0, p.lat_deg, p.lon_deg));
        o["landforms"] = serde_json::to_value(&placed).expect("plain data");
        for (k, p) in placed.landforms.iter().enumerate() {
            o["landforms"]["landforms"][k]["label"] = json(names.placed(p));
        }
        for (k, p) in placed.stamped.iter().enumerate() {
            o["landforms"]["stamped"][k]["label"] = stamp_label(p);
        }
    }
    // GU3c: the channels the wear's drainage cuts across the window.
    let rivers = sse_surface::atlas::rivers::at_site(world, a.lat_deg, a.lon_deg, radius);
    o["rivers"] = serde_json::to_value(&rivers).expect("plain data");
    for (k, r) in rivers.iter().enumerate() {
        let most = |g: fn(&sse_surface::atlas::rivers::Vertex) -> f64| {
            r.vertices.iter().map(g).fold(0.0, f64::max)
        };
        let l = names.lab.label("river", None, &r.key, |f| match f {
            "channel_width_m" => Some(most(|v| v.channel_width_m)),
            "channel_discharge_m3_s" => Some(most(|v| v.channel_discharge_m3_s)),
            "width_m" => Some(most(|v| v.width_m)),
            _ => None,
        });
        o["rivers"][k]["label"] = json(names.over(l));
    }
    match o {
        serde_json::Value::Object(m) => Ok(m),
        _ => unreachable!("built as an object"),
    }
}

pub(crate) fn dir(lat: f64, lon: f64) -> [f64; 3] {
    use sse_core::math as m;
    let (la, lo) = (lat.to_radians(), lon.to_radians());
    [m::cos(la) * m::cos(lo), m::cos(la) * m::sin(lo), m::sin(la)]
}

/// A ground tile with its channels as their little-endian values (KR5's
/// packing; `CHANNELS` gives each one's bytes per value): base64 text, or raw
/// bytes on the binary lane ([`crate::lane::bytes`]).
fn packed(g: &ground::GroundTile) -> serde_json::Value {
    let mut ch = serde_json::Map::new();
    for (name, width) in CHANNELS {
        let bytes = g.channel_bytes(name).expect("a known channel");
        let dtype = crate::lane::dtype(*width, false);
        ch.insert((*name).into(), crate::lane::bytes(dtype, bytes));
    }
    serde_json::json!({
        "version": g.version,
        "key": g.key,
        "samples": g.samples,
        "spacing_m": g.spacing_m,
        "crater_d_m": g.crater_d_m,
        "hash": g.hash,
        "packed": ch,
    })
}

fn sample_json(s: &Sample) -> serde_json::Value {
    serde_json::json!({
        "material": MATERIALS.get(s.material as usize).copied().unwrap_or("?"),
        "cover": COVERS.get(s.cover as usize).copied().unwrap_or("?"),
        "height_m": s.height_m,
        "slope_deg": s.slope_deg,
        "age_myr": s.age_myr,
        "wetness": s.wetness,
        "flow": s.flow,
        "dust": s.dust,
        "snow": s.snow,
    })
}

/// The reasons, in a sentence each, for Explain and the card.
fn why(w: &GroundWorld, s: &Sample, c: &Character, d: [f64; 3]) -> Vec<String> {
    let mat = MATERIALS.get(s.material as usize).copied().unwrap_or("?");
    let mut out = vec![];
    let filled = c.roughness_m.is_finite()
        && w.atlas
            .fill_rms_at(d, w.floor_m.max(1.0))
            .is_some_and(|(rms, _)| rms >= c.roughness_m);
    if filled {
        out.push(format!(
            "Relief of {:.1} m at the {:.0} m floor, shrinking with size by exponent {:.2}: {} below what the measured map resolves (L7 fill), rougher here than {mat}'s own bumps.",
            c.roughness_m,
            w.floor_m,
            c.hurst,
            if w.atlas.is_pitted_at(w.floor_m.max(1.0)) {
                "old worn craters"
            } else {
                "the map's own slopes carried"
            }
        ));
    } else if c.roughness_m.is_finite() {
        out.push(format!(
            "Bumps of {:.2} m at the {:.0} m floor, shrinking with size by exponent {:.2}: {mat} {:.0} Myr since it was last renewed, worn by creep{}.",
            c.roughness_m,
            w.floor_m,
            c.hurst,
            s.age_myr,
            if w.airless { " under small impacts" } else { ", wind and water" }
        ));
    } else {
        out.push("No ground to stand on here: it lies under a liquid.".into());
        return out;
    }
    out.push(if w.airless {
        format!(
            "{:.1} m of loose regolith, gardened by impacts over its age.",
            c.loose_m
        )
    } else {
        format!(
            "{:.1} m of loose material: soil from weathering, the dust mantle and any snow.",
            c.loose_m
        )
    });
    if c.rock_share.is_finite() {
        out.push(format!(
            "Rocks cover {:.1}% of the ground, the largest about {:.1} m (Golombek and Rapp's size law).",
            100.0 * c.rock_share,
            c.rock_max_m
        ));
    }
    if c.crater_density.is_finite() {
        out.push(format!(
            "{:.0} craters at least {:.0} m across per km², from the world's impact history{}.",
            c.crater_density,
            ground::settings().crater_d_m,
            if c.crater_slope <= 2.0 {
                ", at equilibrium (new ones erase old)"
            } else {
                ""
            }
        ));
    }
    if c.bedform > 0 {
        out.push(format!(
            "{} {:.2} m apart: the near-ground wind moves grains {:.0}% of the time.",
            match c.bedform {
                1 => "Ripples",
                2 => "Dunes",
                _ => "Sastrugi",
            },
            c.bedform_wavelength_m,
            100.0 * c.transport
        ));
    }
    if c.crack > 0 {
        out.push(format!(
            "{} about {:.1} m apart.",
            match c.crack {
                1 => "Frost polygons where ground ice meets the year's swing",
                2 => "Cooling cracks in young lava",
                3 => "Mud cracks where wet ground dries",
                _ => "Joints in bare hard rock",
            },
            c.crack_m
        ));
    }
    if c.swing_k.is_finite() {
        out.push(format!(
            "The ground's skin swings about {:.0} K either side of its mean through a day.",
            c.swing_k
        ));
    }
    if c.soluble {
        out.push(format!(
            "The top dissolves in the world's {}: sinkholes and caves can form.",
            w.liquid.as_deref().unwrap_or("liquid")
        ));
    }
    out
}
