//! `read_dams` (DM1): walls across a world's valleys and the lakes behind
//! them. A world is surveyed through the same cache as `survey_surface`; the
//! ground a wall stands on is the atlas's own at the fact floor with what
//! people dug out or filled in laid over it, so the lake lies on the ground
//! that is drawn and landed on.

use crate::err;
use crate::ground::dir;
use crate::protocol::{DamStorm, Response};
use crate::survey::{surveyed, From};
use sse_core::math as m;
use sse_record::groundlay::Groundworks;
use sse_surface::atlas::Atlas;
use sse_surface::dam::{self, Lake, Sheet};
use sse_surface::flood::{self, Bed, Laws, Section, Water};

/// How high a wall is where nobody says, m.
pub const HEIGHT_M: f64 = 60.0;
/// Walls up to this many times as long as they are high, and never held
/// under this many metres long, are looked for.
const LONGEST: f64 = 20.0;
const LONGEST_LEAST_M: f64 = 400.0;
/// Valleys whose cross-sections a search reads, and most dams it answers.
const LOOKED_AT: usize = 160;
const MOST: usize = 24;
/// How near a place named a valley counts as there, m, where nobody says, and
/// the most places named at once.
pub const WITHIN_M: f64 = 30_000.0;
const MOST_NEAR: usize = 4096;
/// A place found holds water at least this share of the wall's height deep.
const HOLDS: f64 = 0.7;
/// Times a place pressed on a valley's side is taken down towards the river,
/// and how near the lowest ground is near enough, as a share of the height.
const DOWN_TO_THE_RIVER: usize = 4;
const NEAR_ENOUGH: f64 = 0.02;
/// How far down the valley a flood is followed where nobody says, and at
/// most, m, and how far apart its cuts are.
const FLOOD_RUN_M: f64 = 6_000.0;
const FLOOD_MOST_M: f64 = 30_000.0;
const FLOOD_STEP_M: f64 = 150.0;
/// How long a storm rains where nobody says, s, and rounds its water's speed
/// is worked out in.
const STORM_LASTS_S: f64 = 10.0 * 60.0 * 60.0;
const SPEED_ROUNDS: usize = 6;
/// A lake is never quite at its wall's top before the storm, m.
const LEAST_FREEBOARD_M: f64 = 0.01;
/// The day rain is counted by, s (24 hours, on any world).
const RAIN_DAY_S: f64 = 24.0 * 60.0 * 60.0;

pub(crate) struct Ask<'a> {
    pub from: From<'a>,
    pub quick: bool,
    pub wall: Option<&'a [[f64; 2]]>,
    pub crest_m: Option<f64>,
    pub through: Option<[f64; 2]>,
    pub height_m: f64,
    pub freeboard_m: f64,
    pub most: usize,
    /// A search keeps to valleys within `within_m` of one of these.
    pub near: Option<&'a [[f64; 2]]>,
    pub within_m: f64,
    /// The storm over each dam read, for what it and the dam giving way
    /// send down the valley.
    pub storm: Option<&'a DamStorm>,
    /// What was dug out or filled in, dams left out, on the world's radius.
    pub works: &'a dyn Fn(f64) -> Groundworks,
}

fn bad(why: impl Into<String>) -> Response {
    err("bad_request", why)
}

// plumbing: geometry, a direction as a latitude and longitude.
fn lat_lon(d: [f64; 3]) -> [f64; 2] {
    [
        m::asin(d[2].clamp(-1.0, 1.0)).to_degrees(),
        m::atan2(d[1], d[0]).to_degrees(),
    ]
}

fn river_json(s: &sse_surface::atlas::valleys::Step) -> serde_json::Value {
    serde_json::json!({"flow_m3_s": s.flow_m3_s, "fall": s.fall, "drains_m2": s.drains_m2})
}

/// The world a wall is asked of.
struct Place<'a> {
    atlas: &'a Atlas,
    works: Groundworks,
    level: u8,
    gravity: f64,
    /// The density of the liquid its rivers carry, kg/m³.
    liquid_kg_m3: Option<f64>,
    height_m: f64,
    freeboard_m: f64,
    /// What rains on each dam read, if anything does.
    storm: Option<&'a DamStorm>,
}

/// A wall with what it holds.
struct Dam {
    json: serde_json::Value,
    lake: Option<Lake>,
}

/// One flood as it is answered: its cuts, and the places asked about.
fn flood_json(
    sheet: &Sheet,
    sections: &[Section],
    places: &[[f64; 2]],
    ground: &mut dyn FnMut([f64; 2]) -> f64,
) -> serde_json::Value {
    let ll = |p| lat_lon(sheet.dir(p));
    let cuts: Vec<_> = sections
        .iter()
        .map(|s| {
            serde_json::json!({
                "at": ll(s.at), "left": ll(s.left), "right": ll(s.right),
                "level_m": s.level_m, "deep_m": s.deep_m, "flow_m3_s": s.flow_m3_s,
                "speed_m_s": s.speed_m_s, "along_m": s.along_m, "after_s": s.after_s,
            })
        })
        .collect();
    let places: Vec<_> = places
        .iter()
        .map(|p| {
            let q = sheet.at(dir(p[0], p[1]));
            flood::at(sections, q).map_or(serde_json::Value::Null, |(level_m, after_s)| {
                serde_json::json!({
                    "level_m": level_m, "after_s": after_s,
                    "deep_m": (level_m - ground(q)).max(0.0),
                })
            })
        })
        .collect();
    serde_json::json!({"cuts": cuts, "places": places})
}

impl Place<'_> {
    fn longest(&self) -> f64 {
        (LONGEST * self.height_m).max(LONGEST_LEAST_M)
    }

    /// The wall along `line` (on `sheet`), its top at `crest_m`.
    fn dam(&self, sheet: &Sheet, line: &[[f64; 2]], crest_m: f64) -> Result<Dam, Response> {
        let mut heights = self.atlas.heights(self.level);
        let mut ground = |p: [f64; 2]| {
            let d = sheet.dir(p);
            self.works.over(d, heights.at(d))
        };
        let lake = dam::lake(&mut ground, line, crest_m, self.freeboard_m);
        let (foot, foot_m) = dam::foot(&mut ground, line);
        let length_m: f64 = line.windows(2).map(|w| dam::apart(w[0], w[1])).sum();
        let mut o = serde_json::json!({
            "wall": line.iter().map(|p| lat_lon(sheet.dir(*p))).collect::<Vec<_>>(),
            "length_m": length_m,
            "crest_m": crest_m,
            "foot_m": foot_m,
            "foot": lat_lon(sheet.dir(foot)),
        });
        let river = self.atlas.river_course(sheet.dir(foot), 0.0, 1.0);
        let river = river.first();
        let flow = river.map(|r| r.flow_m3_s);
        if let Some(r) = river {
            o["river"] = river_json(r);
        }
        if let Some(l) = &lake {
            let mut lj = serde_json::json!({
                "level_m": l.level_m,
                "spills": l.spills,
                "runs_on": l.runs_on,
                "area_m2": l.area_m2,
                "volume_m3": l.volume_m3,
                "deepest_m": l.deepest_m,
                "reaches_m": l.reaches_m,
                "middle": lat_lon(sheet.dir([0.0, 0.0])),
                "cell_m": l.cell_m,
                "rows": l.rows,
            });
            if let Some(rho) = self.liquid_kg_m3 {
                let law =
                    sse_physics::law("sse.surface.dam_lake").map_err(|e| bad(e.to_string()))?;
                let mut out = [0.0; 4];
                law.run_into(
                    &[
                        (l.level_m - foot_m).max(0.0),
                        l.volume_m3,
                        flow.unwrap_or(0.0),
                        rho,
                        self.gravity,
                    ],
                    &mut out,
                )
                .map_err(|e| bad(e.to_string()))?;
                let mut h = serde_json::json!({
                    "foot_pressure_pa": out[1],
                    "push_n_m": out[2],
                    "fall_w": out[3],
                });
                if flow.is_some_and(|q| q > 0.0) {
                    h["filling_time_s"] = out[0].into();
                }
                lj["holds"] = h;
            }
            o["lake"] = lj;
            if let Some(storm) = self.storm {
                o["flood"] = self.flood(sheet, line, crest_m, l, storm)?;
            }
        }
        Ok(Dam { json: o, lake })
    }

    /// What a storm sends over the wall, and what the lake does if the wall
    /// gives way: how much, how deep down the valley, and when.
    // plumbing: hands the lake's and the storm's numbers to the blocks, and reads a storm's round footprint.
    fn flood(
        &self,
        sheet: &Sheet,
        line: &[[f64; 2]],
        crest_m: f64,
        lake: &Lake,
        storm: &DamStorm,
    ) -> Result<serde_json::Value, Response> {
        let law = |id: &str| sse_physics::law(id).map_err(|e| bad(e.to_string()));
        let mut heights = self.atlas.heights(self.level);
        let mut ground = |p: [f64; 2]| {
            let d = sheet.dir(p);
            self.works.over(d, heights.at(d))
        };
        let (foot, foot_m) = dam::foot(&mut ground, line);
        let run_m = storm.run_m.unwrap_or(FLOOD_RUN_M).clamp(0.0, FLOOD_MOST_M);
        let river = self
            .atlas
            .river_course(sheet.dir(foot), run_m, FLOOD_STEP_M);
        let Some(first) = river.first() else {
            return Ok(serde_json::json!({"why": "no river runs here"}));
        };
        let length_m: f64 = line.windows(2).map(|w| dam::apart(w[0], w[1])).sum();
        let mut catchment = first.drains_m2;
        if let Some(across) = storm.across_m {
            catchment = catchment.min(0.25 * m::PI * across * across);
        }
        let course: Vec<Bed> = river
            .iter()
            .map(|s| Bed {
                at: sheet.at(s.at),
                floor_m: s.floor_m,
                fall: s.fall,
            })
            .collect();
        let speed = law("sse.surface.flood_speed")?;
        let laws = |woods: f64| Laws {
            speed: &speed,
            gravity: self.gravity,
            woods,
        };
        let woods = laws(storm.woods.unwrap_or(0.0).clamp(0.0, 1.0));
        // How fast the storm's water comes down the valleys above: as fast
        // as it leaves by the one below, which it takes the storm's flow to
        // know.
        let over_the_top = law("sse.surface.dam_overflow")?;
        let (mut over, mut runs_m_s) = ([0.0; 4], 1.0);
        for _ in 0..SPEED_ROUNDS {
            over_the_top
                .run_into(
                    &[
                        storm.rain_mm_day / 1000.0 / RAIN_DAY_S,
                        runs_m_s,
                        storm.lasts_s.unwrap_or(STORM_LASTS_S),
                        catchment,
                        lake.area_m2,
                        (crest_m - lake.level_m).max(LEAST_FREEBOARD_M),
                        length_m,
                        self.gravity,
                    ],
                    &mut over,
                )
                .map_err(|e| bad(e.to_string()))?;
            let q = first.flow_m3_s + over[1];
            let near = &course[..course.len().min(3)];
            match flood::down(&mut ground, near, Water::Steady(q), &woods).first() {
                Some(s) => runs_m_s = s.speed_m_s,
                None => break,
            }
        }
        // The gap is as wide as the lake is against the wall, up to its top.
        let face = flood::wet_face(&mut ground, line, lake.level_m);
        let broken = law("sse.surface.dam_break")?;
        let wave = |x: f64| {
            let mut out = [0.0; 2];
            let deep = lake.level_m - foot_m;
            broken
                .run_into(
                    &[deep, face, lake.volume_m3, x.max(1.0), self.gravity],
                    &mut out,
                )
                .map(|()| out)
                .unwrap_or([0.0; 2])
        };
        let places = storm.places.as_deref().unwrap_or(&[]);
        let mut o = serde_json::json!({
            "land_m2": over[0],
            "over_m3_s": over[1],
            "over_deep_m": over[2],
        });
        if over[1] > 0.0 {
            o["over_after_s"] = over[3].into();
            // What goes over runs down with the river the outlets let by.
            let q = first.flow_m3_s + over[1];
            let s = flood::down(&mut ground, &course, Water::Steady(q), &woods);
            o["spill"] = flood_json(sheet, &s, places, &mut ground);
        }
        let most = wave(1.0)[0];
        o["break_m3_s"] = most.into();
        // A wall of water takes the trees with it.
        let fills = |x: f64| wave(x)[1];
        let s = flood::down(&mut ground, &course, Water::Wave(most, &fills), &laws(0.0));
        o["breaks"] = flood_json(sheet, &s, places, &mut ground);
        Ok(o)
    }

    /// The shortest wall as high as asked near `at`, its height counted from
    /// the river: a place asked on a valley's side is taken down to the
    /// lowest ground under the wall found there, and the wall is looked for
    /// again from that.
    fn through(&self, at: [f64; 3]) -> Result<Option<Dam>, Response> {
        let sheet = Sheet::new(at, self.atlas.radius_m);
        let mut heights = self.atlas.heights(self.level);
        let mut ground = |p: [f64; 2]| {
            let d = sheet.dir(p);
            self.works.over(d, heights.at(d))
        };
        let mut stand = [0.0, 0.0];
        let mut low_m = ground(stand);
        let mut wall = dam::shortest(&mut ground, stand, low_m + self.height_m, self.longest());
        for _ in 0..DOWN_TO_THE_RIVER {
            let Some(w) = &wall else { break };
            let (foot, under_m) = dam::foot(&mut ground, &w.ends);
            if low_m - under_m < NEAR_ENOUGH * self.height_m {
                break;
            }
            (stand, low_m) = (foot, under_m);
            wall = dam::shortest(&mut ground, stand, low_m + self.height_m, self.longest());
        }
        match wall {
            Some(w) => self.dam(&sheet, &w.ends, low_m + self.height_m).map(Some),
            None => Ok(None),
        }
    }
}

// plumbing: geometry, which rivers lie within a distance of the places named (the angle between two directions).
pub(crate) fn read(a: Ask) -> Result<serde_json::Value, Response> {
    let on = |p: &[f64; 2]| (-90.0..=90.0).contains(&p[0]) && p[1].is_finite();
    if a.wall.is_some_and(|w| {
        w.len() < 2 || w.len() > sse_record::groundworks::MAX_POINTS || !w.iter().all(on)
    }) || !a.through.as_ref().is_none_or(on)
    {
        return Err(bad(
            "wall: 2 or more [lat_deg in -90..90, finite lon_deg]; through: one",
        ));
    }
    if !(a.height_m > 0.0 && a.height_m <= sse_record::groundworks::MAX_CHANGE_M)
        || !(a.freeboard_m >= 0.0 && a.freeboard_m < a.height_m)
    {
        return Err(bad("height_m above 0, and freeboard_m from 0 to under it"));
    }
    if a.near
        .is_some_and(|n| n.is_empty() || n.len() > MOST_NEAR || !n.iter().all(on))
        || !(a.within_m > 0.0 && a.within_m.is_finite())
    {
        return Err(bad(format!(
            "near: 1 to {MOST_NEAR} [lat_deg, lon_deg]; within_m above 0"
        )));
    }
    if a.storm.is_some_and(|s| {
        !(s.rain_mm_day >= 0.0 && s.rain_mm_day.is_finite())
            || [s.across_m, s.lasts_s]
                .iter()
                .flatten()
                .any(|x| !(*x > 0.0 && x.is_finite()))
            || s.places
                .as_ref()
                .is_some_and(|p| p.len() > MOST_NEAR || !p.iter().all(on))
    }) {
        return Err(bad(
            "storm: rain_mm_day 0 or more, across_m and lasts_s above 0, places [lat_deg, lon_deg]",
        ));
    }
    let (source, body, _, sv, _, _) = surveyed(a.from, None, a.quick)?;
    let layers = sv.atlas.layers().filter(|l| l.solid).ok_or_else(|| {
        err(
            "no_ground",
            format!("{} has no ground to build on", body.label),
        )
    })?;
    let liquid = layers.climate.liquid.clone();
    let surf = sse_surface::settings();
    let place = Place {
        atlas: &sv.atlas,
        works: (a.works)(sv.atlas.radius_m),
        level: sv.atlas.level_for(surf.atlas.fact_floor_m),
        gravity: sv.envelope.gravity_m_s2,
        liquid_kg_m3: liquid.as_deref().and_then(|l| {
            let s = surf.climate.substances.iter().find(|s| s.name == l)?;
            Some(s.condensed_kg_m3)
        }),
        height_m: a.height_m,
        freeboard_m: a.freeboard_m,
        storm: a.storm,
    };
    let mut why = None;
    let mut dams = vec![];
    if let Some(line) = a.wall {
        let crest_m = a
            .crest_m
            .filter(|z| z.is_finite())
            .ok_or_else(|| bad("a wall needs crest_m, the height of its top"))?;
        let sheet = Sheet::new(dir(line[0][0], line[0][1]), sv.atlas.radius_m);
        let line: Vec<[f64; 2]> = line.iter().map(|p| sheet.at(dir(p[0], p[1]))).collect();
        dams.push(place.dam(&sheet, &line, crest_m)?.json);
    } else if let Some(p) = a.through {
        match place.through(dir(p[0], p[1]))? {
            Some(d) => dams.push(d.json),
            None => {
                why = Some(format!(
                    "the ground here does not rise {} m on both sides within {} m",
                    a.height_m,
                    place.longest()
                ));
            }
        }
    } else {
        // Beside places named, the hills round a shallow valley may hold a
        // wall too: every river there is looked at.
        let mut steps = match a.near {
            Some(_) => sv.atlas.river_steps(),
            None => sv.atlas.deep_steps(a.height_m),
        };
        let anywhere = !steps.is_empty();
        if let Some(near) = a.near {
            let near: Vec<[f64; 3]> = near.iter().map(|p| dir(p[0], p[1])).collect();
            let far = m::cos((a.within_m / sv.atlas.radius_m).min(std::f64::consts::PI));
            let by = |d: [f64; 3], q: &[f64; 3]| d[0] * q[0] + d[1] * q[1] + d[2] * q[2] >= far;
            steps.retain(|s| near.iter().any(|q| by(s.at, q)));
        }
        if !anywhere {
            why = Some(format!(
                "{} has no river valley {} m deep",
                body.label, a.height_m
            ));
        }
        // A valley under a lake or a sea is no place for a wall.
        let dry = |s: &&sse_surface::atlas::valleys::Step| {
            sv.atlas.lake_level_at(s.at).is_none_or(|l| s.floor_m >= l)
        };
        for s in steps.iter().filter(dry).take(LOOKED_AT) {
            if dams.len() >= a.most.min(MOST) {
                break;
            }
            let Some(mut d) = place.through(s.at)? else {
                continue;
            };
            let holds = |l: &Lake| !l.runs_on && l.level_m - l.foot_m >= HOLDS * a.height_m;
            if d.lake.as_ref().is_some_and(holds) {
                d.json["river"] = river_json(s);
                dams.push(d.json);
            }
        }
        if dams.is_empty() && why.is_none() {
            why = Some(format!(
                "no river valley on {}{} holds a wall {} m high",
                body.label,
                if a.near.is_some() { " near there" } else { "" },
                a.height_m
            ));
        }
    }
    let mut o = serde_json::json!({
        "body": body.address.to_string(),
        "label": body.label,
        "source": source,
        "gravity_m_s2": place.gravity,
        "dams": dams,
    });
    if let Some(l) = liquid {
        o["liquid"] = l.into();
    }
    if let Some(w) = why {
        o["why"] = w.into();
    }
    Ok(o)
}

#[cfg(test)]
#[path = "dams_tests.rs"]
mod tests;
