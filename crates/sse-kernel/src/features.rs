//! Generated features of a world as Things of the one collapse engine (R2,
//! R3): craters, landforms, caves, vents and rocks, each a level row in
//! `packs/base-surface/levels.json`.
//!
//! A feature nobody kept is a stub: its address (`<body>/feature:<kind>@<key>`)
//! names the draw that makes it, so the row's plug-in here finds that one
//! feature from its key alone, with nothing else looked for. Keeping writes
//! what was found once, small: where it is, how big, and the few numbers its
//! level draws it from. A region scan finds many at once and keeps them in one
//! event. What is kept is read back over the draw ([`overlay`]).

use crate::err;
use crate::ground::Names;
use crate::protocol::Response;
use crate::survey::Kept;
use sse_core::cbor::Value;
use sse_core::order::Order as _;
use sse_core::Address;
use sse_resolve::{Level, Life, Thing};
use sse_surface::ground::GroundWorld;
use sse_surface::landforms::{self, LandformTable};
use sse_surface::named::key_part;
use std::collections::BTreeMap;

/// Most things one scan keeps, the biggest first: a scan of rough ground can
/// find thousands, and a record is for the ones worth going back to.
pub const SCAN_KEEPS: usize = 64;
/// Widest cave survey a scan runs, km (the caves' own window).
const SCAN_CAVES_KM: f64 = 25.0;

/// A plug-in that finds one thing of its level from its id (`<kind>@<key>`).
type Find = fn(&World, &Level, &str) -> Option<Thing>;

/// The finders, by the plug-in name a level row counts with.
const FINDERS: &[(&str, Find)] = &[
    ("surface.vents.heat", vent),
    ("surface.craters", crater),
    ("surface.landforms", landform),
    ("surface.caves", cave),
    ("ground.rocks.golombek", rock),
];

/// Whether a table a level row names (`kinds_from`) holds a row of `kind`,
/// in the settings in force.
fn in_table(table: &str, kind: &str) -> bool {
    let row = |passage: bool| {
        landforms::table()
            .rows
            .iter()
            .any(|r| r.id == kind && (r.shape == landforms::PASSAGE) == passage)
    };
    match table {
        "landforms" => row(false),
        "passages" => row(true),
        "regimes" => sse_surface::settings()
            .regime_features
            .landforms
            .values()
            .flatten()
            .any(|r| r.kind == kind),
        _ => false,
    }
}

/// The level a generated feature belongs to, by its id.
pub(crate) fn level_of(id: &str) -> Option<&'static Level> {
    let (kind, _) = id.split_once('@')?;
    crate::levels::levels().of_kind("feature", kind, &in_table)
}

/// The level of a generated feature's address, if it is one.
pub(crate) fn generated(a: &Address) -> Option<&'static Level> {
    Some(a.last())
        .filter(|l| l.kind() == "feature" && !l.is_authored())
        .and_then(|l| level_of(l.key()))
}

/// A surveyed world, for the finders.
pub(crate) struct World<'a> {
    pub sv: &'a Kept,
    pub body: &'a Address,
    /// The date read, for life lines; none where the read has no date.
    pub at_s: Option<i64>,
    pub names: Names<'a>,
    pub table: &'a LandformTable,
}

/// Where a feature is, how big it is, and how long ago it was made, as every level's record says it.
struct Spot<'a> {
    id: &'a str,
    lat_deg: f64,
    lon_deg: f64,
    size_m: f64,
    height_m: Option<f64>,
    name: String,
    age_s: Option<f64>,
}

impl World<'_> {
    fn thing(
        &self,
        level: &Level,
        s: Spot,
        own: impl IntoIterator<Item = (&'static str, Value)>,
    ) -> Option<Thing> {
        let a = self.body.child_key("feature", s.id).ok()?;
        let mut t = Thing::stub(a, &level.id, level.key.version);
        let f = Value::Float;
        let kind = s.id.split('@').next().unwrap_or_default();
        t.facts
            .insert("feature.kind".into(), Value::Text(kind.into()));
        t.facts
            .insert("place.lat".into(), f(s.lat_deg.to_radians()));
        t.facts
            .insert("place.lon".into(), f(s.lon_deg.to_radians()));
        t.facts.insert("place.size".into(), f(s.size_m));
        if let Some(h) = s.height_m.filter(|h| h.is_finite()) {
            t.facts.insert("feature.height".into(), f(h));
        }
        // A real world's ground never takes a made-up name.
        if self.sv.atlas.measured().is_none() {
            t.facts.insert("feature.name".into(), Value::Text(s.name));
        }
        for (k, v) in own {
            debug_assert!(level.owns_fact(k), "{k} on a {}", level.id);
            t.facts.insert(k.into(), v);
        }
        if let (Some(now), Some(age_s)) = (self.at_s, s.age_s) {
            t.life = Some(Life {
                born_s: now.saturating_sub(age_s as i64),
                ends_s: None,
            });
        }
        Some(t)
    }

    fn stamp(&self, level: &Level, p: &sse_surface::atlas::stamps::Stamp) -> Option<Thing> {
        let l = self.names.stamp(p);
        self.thing(
            level,
            Spot {
                id: &l.id,
                lat_deg: p.lat_deg,
                lon_deg: p.lon_deg,
                size_m: p.size_m,
                height_m: Some(p.height_m),
                name: l.name,
                age_s: None,
            },
            stands(&p.shape, p.facing_rad, p.softness),
        )
    }

    fn passage(&self, level: &Level, p: &sse_surface::caves::Passage) -> Option<Thing> {
        // Where it is entered, or where it starts when it nowhere opens.
        let at = p.nodes.get(p.openings.first().map_or(0, |o| o.node))?;
        let f = Value::Float;
        self.thing(
            level,
            Spot {
                id: &p.id,
                lat_deg: at.lat_deg,
                lon_deg: at.lon_deg,
                size_m: p.width_m,
                height_m: None,
                name: self.names.passage(p).name,
                age_s: None,
            },
            [
                ("cave.length", f(p.length_km * 1000.0)),
                ("cave.depth", f(p.depth_m)),
                ("cave.roof", f(p.roof_m)),
                ("cave.openings", Value::Int(p.openings.len() as i128)),
            ],
        )
    }

    /// One of the register's own features (a regime's landform, a shield, a
    /// lava plain, a big crater).
    fn listed(&self, level: &Level, f: &sse_surface::named::NamedFeature) -> Option<Thing> {
        let l = self
            .names
            .sized(&f.kind, key_part(&f.id), f.extent_km * 1000.0);
        self.thing(
            level,
            Spot {
                id: &f.id,
                lat_deg: f.lat_deg,
                lon_deg: f.lon_deg,
                size_m: f.extent_km * 1000.0,
                height_m: f.height_m,
                name: l.name,
                age_s: self.names.register.and_then(|r| r.age_s(f)),
            },
            [],
        )
    }

    fn a_crater(&self, level: &Level, c: &sse_surface::impacts::Crater) -> Option<Thing> {
        let size_m = c.d_km * 1000.0;
        self.thing(
            level,
            Spot {
                id: &c.id,
                lat_deg: c.lat_deg,
                lon_deg: c.lon_deg,
                size_m,
                height_m: Some(-c.depth_m.abs()),
                name: self.names.sized("crater", key_part(&c.id), size_m).name,
                age_s: self.sv.atlas.crater_field().map(|f| f.age_s(c)),
            },
            [
                ("crater.rim", Value::Float(c.rim_m)),
                ("crater.shape", Value::Text(c.shape.clone())),
            ],
        )
    }

    /// The one thing an id names, by its level's own finder.
    pub fn find(&self, level: &Level, id: &str) -> Option<Thing> {
        let plugin = level.count.as_ref()?.plugin()?;
        let (_, find) = FINDERS.iter().find(|(n, _)| *n == plugin)?;
        find(self, level, id)
    }

    /// What a region scan finds that is worth keeping: features that stand
    /// out, not already charted, of a level a scan keeps. The biggest first.
    // plumbing: distances on the sphere; no law of its own.
    pub fn scan(&self, lat_deg: f64, lon_deg: f64, radius_m: f64, min_m: f64) -> Vec<Thing> {
        let centre = crate::ground::dir(lat_deg, lon_deg);
        let mut out: Vec<Thing> = vec![];
        let level = |id: &str| level_of(id).filter(|l| l.keeps(sse_resolve::Keep::Scan));
        for p in &self.sv.atlas.stamps_in(centre, radius_m, min_m).0 {
            let l = self.names.stamp(p);
            if l.notable && !l.known {
                out.extend(level(&l.id).and_then(|row| self.stamp(row, p)));
            }
        }
        let r = self.sv.atlas.radius_m;
        for f in self.names.register.iter().flat_map(|reg| &reg.features) {
            let d = crate::ground::dir(f.lat_deg, f.lon_deg);
            let cos = d[0] * centre[0] + d[1] * centre[1] + d[2] * centre[2];
            if sse_core::math::acos(cos.clamp(-1.0, 1.0)) * r > radius_m {
                continue;
            }
            let Some(row) = level(&f.id) else { continue };
            let size_m = f.extent_km * 1000.0;
            if !self.names.sized(&f.kind, key_part(&f.id), size_m).known {
                out.extend(self.find(row, &f.id));
            }
        }
        if self.sv.atlas.layers().is_some() {
            let km = (radius_m / 1000.0).min(SCAN_CAVES_KM);
            for p in &crate::caves::passages_at(self.sv, lat_deg, lon_deg, km)
                .0
                .passages
            {
                if self.names.passage(p).notable && !p.openings.is_empty() {
                    out.extend(level(&p.id).and_then(|row| self.passage(row, p)));
                }
            }
        }
        out.order_by(|a, b| {
            size_of(b)
                .total_cmp(&size_of(a))
                .then_with(|| a.address.cmp(&b.address))
        });
        out
    }
}

/// The whole numbers of a key, when it has just `N` of them.
fn numbers<const N: usize>(id: &str) -> Option<[u32; N]> {
    let v: Vec<u32> = key_part(id)
        .split('.')
        .map(|x| x.parse().ok())
        .collect::<Option<_>>()?;
    v.try_into().ok()
}

/// A thing's size across, m, as its record says.
pub(crate) fn size_of(t: &Thing) -> f64 {
    num(t, "place.size").unwrap_or(0.0)
}

fn num(t: &Thing, fact: &str) -> Option<f64> {
    t.facts.get(fact).and_then(crate::adopt::as_f64)
}

fn text(t: &Thing, fact: &str) -> Option<String> {
    match t.facts.get(fact)? {
        Value::Text(s) => Some(s.clone()),
        _ => None,
    }
}

/// How a landform stands: what draws it beside its place and size.
fn stands(shape: &str, facing_rad: f64, softness: f64) -> [(&'static str, Value); 3] {
    [
        ("landform.shape", Value::Text(shape.into())),
        ("landform.facing", Value::Float(facing_rad)),
        ("landform.softness", Value::Float(softness)),
    ]
}

/// `surface.vents.heat`: a vent active at the date, with its share of the
/// heat erupted and its life line.
fn vent(w: &World, level: &Level, id: &str) -> Option<Thing> {
    let key = sse_surface::vents::key_of(id)?;
    let v = w.sv.atlas.vents()?.vents.iter().find(|v| v.key == key)?;
    let f = Value::Float;
    let size_m = 2.0 * v.patera_radius_m;
    let mut t = w.thing(
        level,
        Spot {
            id,
            lat_deg: v.lat_deg,
            lon_deg: v.lon_deg,
            size_m,
            height_m: None,
            name: w.names.sized("vent", key_part(id), size_m).name,
            age_s: None,
        },
        [
            ("vent.power", f(v.power_w)),
            ("vent.plume_height", f(v.plume_height_m)),
            ("vent.ring_radius", f(v.ring_radius_m)),
            ("vent.patera_radius", f(v.patera_radius_m)),
            ("vent.kind", Value::Text(v.kind.clone())),
        ],
    )?;
    let mw = sse_core::math::round((v.power_w / 1.0e6).max(0.0));
    t.claims.insert("heat".into(), mw as i64);
    if let Some(now) = w.at_s {
        let [run, all] = v.span_s();
        // A vent that throws a plume: the spell it is in, or the last one where it rests (VE1).
        let (born, ends) = match v.spell(now.saturating_sub(crate::clock::present_s()) as f64) {
            Some(s) if s.throwing => (now - s.since_s as i64, now + s.until_s as i64),
            Some(s) => (now - s.since_s as i64 - all as i64, now - s.since_s as i64),
            None => (now - run as i64, now - run as i64 + all as i64),
        };
        t.life = Some(Life {
            born_s: born,
            ends_s: Some(ends),
        });
    }
    Some(t)
}

/// `surface.craters`: a listed crater by its number, a small one by its
/// size band and cell.
fn crater(w: &World, level: &Level, id: &str) -> Option<Thing> {
    let fs = w.sv.atlas.features()?;
    if let Some(c) = fs.craters.iter().find(|c| c.id == id && !c.ghost) {
        return w.a_crater(level, c);
    }
    let [k, face, i, j, _] = numbers(id)?;
    let field = w.sv.atlas.crater_field()?;
    if face >= 6 || k >= 63 {
        return None;
    }
    let n = field.band_cells(field.band(fs.listed_d_km, k).1);
    if i >= n || j >= n {
        return None;
    }
    field
        .cell_craters(fs.listed_d_km, k, face as u8, i, j)
        .iter()
        .find(|c| c.id == id)
        .and_then(|c| w.a_crater(level, c))
}

/// `surface.landforms`: one of the landform table's by its cell, in the
/// kernel's heights or below them; or one of the world's own (a regime's
/// landform, a shield, a plain) from the register.
fn landform(w: &World, level: &Level, id: &str) -> Option<Thing> {
    if let Some(f) = w.names.register.and_then(|r| r.get(id)) {
        return w.listed(level, f);
    }
    let cell = numbers::<4>(id)?;
    let kind = id.split('@').next()?;
    if let Some(p) = w.sv.atlas.stamp_at(cell).filter(|p| p.row == kind) {
        return w.stamp(level, &p);
    }
    let gs = sse_surface::ground::settings();
    let world = GroundWorld::of_kept(w.sv.keyed(), &gs)?;
    let p = landforms::placed_at(&world, w.table, cell).filter(|p| p.row == kind)?;
    w.thing(
        level,
        Spot {
            id,
            lat_deg: p.lat_deg,
            lon_deg: p.lon_deg,
            size_m: p.size_m,
            height_m: Some(p.height_m),
            name: w.names.placed(&p).name,
            age_s: None,
        },
        stands(&p.shape, p.facing_rad, p.softness),
    )
}

/// `surface.caves`: a passage, from the window its key starts in.
fn cave(w: &World, level: &Level, id: &str) -> Option<Thing> {
    let (lat, lon, km) = sse_surface::caves::window_of(
        &sse_surface::settings().caves,
        &w.sv.atlas,
        &w.sv.tubes,
        id,
    )?;
    let found = crate::caves::passages_at(w.sv, lat, lon, km);
    let p = found.0.passages.iter().find(|p| p.id == id)?;
    w.passage(level, p)
}

/// `ground.rocks.golombek`: the rock one cell of the ground holds.
// plumbing: a direction to latitude and longitude; no law of its own.
fn rock(w: &World, level: &Level, id: &str) -> Option<Thing> {
    use sse_surface::rocks::{rock_of_cell, RockCell, RockGround};
    let gs = sse_surface::ground::settings();
    let world = GroundWorld::of_kept(w.sv.keyed(), &gs)?;
    let atlas = &w.sv.atlas;
    let samples = atlas.settings().tile_samples;
    let c = RockCell::of(numbers(id)?, world.floor_level, samples)?;
    let tile = w.sv.tile(c.tile, sse_surface::SurveyState::Surveyed);
    let tile = tile.as_ref().as_ref().ok()?;
    let g = RockGround::of(tile, &world.tile(tile), c.sample)?;
    let cell_m = tile.spacing_m / f64::from(1u32 << c.class);
    let r = rock_of_cell(atlas.place_seed(), c.face, c.class, c.i, c.j, cell_m, &g)?;
    let d = c.dir(&r);
    let (lat, lon) = (
        sse_core::math::asin(d[2].clamp(-1.0, 1.0)).to_degrees(),
        sse_core::math::atan2(d[1], d[0]).to_degrees(),
    );
    let f = Value::Float;
    w.thing(
        level,
        Spot {
            id,
            lat_deg: lat,
            lon_deg: lon,
            size_m: r.d_m,
            height_m: Some(r.h_m),
            name: w.names.sized("rock", key_part(id), r.d_m).name,
            age_s: None,
        },
        [
            ("rock.length", f(r.a_m)),
            ("rock.facing", f(sse_core::math::atan2(r.sin, r.cos))),
            ("rock.shape", Value::Int(i128::from(r.shape))),
        ],
    )
}

/// Lay the kept landforms over a site's list (`landforms` of a ground read):
/// a kept one's own numbers in place of the draw's, and one the draw no
/// longer makes still there. So a kept or edited landform is drawn as its
/// record says, whatever the rules become.
// plumbing: places on the site's own frame; no law of its own.
pub(crate) fn overlay(
    lists: &mut serde_json::Value,
    names: &Names,
    kept: &BTreeMap<String, Thing>,
    centre: [f64; 3],
    r_world: f64,
    [radius_m, min_m]: [f64; 2],
) {
    use serde_json::json;
    let scan = lists["scan"] == true;
    let middle = ["lat_deg", "lon_deg"].map(|k| lists[k].as_f64().unwrap_or(0.0));
    let (e, n) = {
        let (lat, lon) = (middle[0].to_radians(), middle[1].to_radians());
        use sse_core::math::{cos, sin};
        (
            [-sin(lon), cos(lon), 0.0],
            [-sin(lat) * cos(lon), -sin(lat) * sin(lon), cos(lat)],
        )
    };
    let dot = |a: [f64; 3], b: [f64; 3]| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    for (id, t) in kept {
        let (Some(row), Some(cell)) = (level_of(id), numbers::<4>(id)) else {
            continue;
        };
        let (Some(shape), Some(lat), Some(lon)) = (
            text(t, "landform.shape"),
            num(t, "place.lat"),
            num(t, "place.lon"),
        ) else {
            continue;
        };
        if row.id != t.level {
            continue;
        }
        let d = crate::ground::dir(lat.to_degrees(), lon.to_degrees());
        let near = sse_core::math::acos(dot(d, centre).clamp(-1.0, 1.0)) * r_world <= radius_m;
        let mut rec = json!({
            "row": id.split('@').next(),
            "shape": shape,
            "lat_deg": lat.to_degrees(),
            "lon_deg": lon.to_degrees(),
            "size_m": size_of(t),
            "height_m": num(t, "feature.height"),
            "facing_rad": num(t, "landform.facing"),
            "softness": num(t, "landform.softness"),
            "cell": cell,
            "kept": true,
        });
        if !scan {
            rec["x_m"] = (r_world * dot(d, e)).into();
            rec["y_m"] = (r_world * dot(d, n)).into();
        }
        // The window's list has headings from its middle's east.
        let turned = num(t, "landform.facing")
            .map(|f| f + landforms::east_turn(middle, [lat, lon].map(f64::to_degrees)));
        let mut found = false;
        for list in ["stamped", "landforms"] {
            let Some(l) = lists[list].as_array_mut() else {
                continue;
            };
            let Some(at) = l.iter().position(|x| x["label"]["id"] == id.as_str()) else {
                continue;
            };
            found = true;
            for (k, v) in rec.as_object().expect("an object") {
                l[at][k.as_str()] = v.clone();
            }
            if list == "landforms" {
                l[at]["facing_rad"] = turned.into();
            }
        }
        if !found && near && size_of(t) >= min_m {
            let mut l = names.sized(
                id.split('@').next().unwrap_or_default(),
                key_part(id),
                size_of(t),
            );
            l.notable = true;
            rec["label"] = serde_json::to_value(l).expect("plain data");
            if !scan {
                rec["facing_rad"] = turned.into();
            }
            let list = if scan { "stamped" } else { "landforms" };
            if let Some(l) = lists[list].as_array_mut() {
                l.push(rec);
            }
        }
    }
}

/// Refuse a reason the level's row does not keep for.
pub(crate) fn may_keep(level: &Level, why: sse_resolve::Keep) -> Result<(), Response> {
    if level.keeps(why) {
        return Ok(());
    }
    Err(err(
        "bad_request",
        format!(
            "a {} is kept by {:?}, never by {}",
            level.id,
            level.keep_on.iter().map(|k| k.name()).collect::<Vec<_>>(),
            why.name()
        ),
    ))
}
