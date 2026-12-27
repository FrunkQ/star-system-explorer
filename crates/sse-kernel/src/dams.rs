//! `read_dams` (DM1): walls across a world's valleys and the lakes behind
//! them. A world is surveyed through the same cache as `survey_surface`; the
//! ground a wall stands on is the atlas's own at the fact floor with what
//! people dug out or filled in laid over it, so the lake lies on the ground
//! that is drawn and landed on.

use crate::err;
use crate::ground::dir;
use crate::protocol::Response;
use crate::survey::{surveyed, From};
use sse_core::math as m;
use sse_record::groundlay::Groundworks;
use sse_surface::atlas::Atlas;
use sse_surface::dam::{self, Lake, Sheet};

/// How high a wall is where nobody says, m.
pub const HEIGHT_M: f64 = 60.0;
/// Walls up to this many times as long as they are high, and never held
/// under this many metres long, are looked for.
const LONGEST: f64 = 20.0;
const LONGEST_LEAST_M: f64 = 400.0;
/// Valleys whose cross-sections a search reads, and most dams it answers.
const LOOKED_AT: usize = 160;
const MOST: usize = 24;
/// A place found holds water at least this share of the wall's height deep.
const HOLDS: f64 = 0.7;
/// Times a place pressed on a valley's side is taken down towards the river,
/// and how near the lowest ground is near enough, as a share of the height.
const DOWN_TO_THE_RIVER: usize = 4;
const NEAR_ENOUGH: f64 = 0.02;

pub(crate) struct Ask<'a> {
    pub from: From<'a>,
    pub quick: bool,
    pub wall: Option<&'a [[f64; 2]]>,
    pub crest_m: Option<f64>,
    pub through: Option<[f64; 2]>,
    pub height_m: f64,
    pub freeboard_m: f64,
    pub most: usize,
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
}

/// A wall with what it holds.
struct Dam {
    json: serde_json::Value,
    lake: Option<Lake>,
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
        let flow = self.atlas.river_flow_at(sheet.dir(foot));
        if let Some(q) = flow {
            o["river"] = serde_json::json!({"flow_m3_s": q});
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
        }
        Ok(Dam { json: o, lake })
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
        let steps = sv.atlas.deep_steps(a.height_m);
        if steps.is_empty() {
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
                d.json["river"] = serde_json::json!({"flow_m3_s": s.flow_m3_s, "fall": s.fall});
                dams.push(d.json);
            }
        }
        if dams.is_empty() && why.is_none() {
            why = Some(format!(
                "no river valley on {} holds a wall {} m high",
                body.label, a.height_m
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
