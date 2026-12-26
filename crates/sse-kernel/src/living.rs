//! `read_living_cover` (VG2, golden shot plan section 4): what grows on a
//! world's own ground. Its life (`life.world`, kept) says whether anything
//! lives on the land and in what colours; the plant generator says what
//! shapes it takes there; and the cover at each tile sample is E6's, read at
//! the sample's own height, distance inland, rain shadow and slope.
//!
//! Its own read, like the ground character's, so no tile hash moves. A world
//! without land life is answered before anything is surveyed.

use crate::err;
use crate::life::{whole, WorldLived};
use crate::protocol::{Response, SurfaceTile};
use crate::survey::{surveyed, From, Kept};
use sse_climate::Conditions;
use sse_core::math as m;
use sse_core::Seed;
use sse_life::living::{LivingParams, LivingWorld, Place, LIVING_VERSION};
use sse_life::pigments::{self, GroundLight, LineageColour, PigmentParams};
use sse_life::plants::{self, Chosen, Growth as Packed, PlantKind, PlantParams, PlantWorld};
use sse_surface::atlas::{Tile, TileKey, COVERS};
use sse_surface::ground::Sample;
use std::collections::BTreeMap;

pub const MAX_TILES: usize = 64;
pub const MAX_POINTS: usize = 64;

pub(crate) struct Ask<'a> {
    pub from: From<'a>,
    /// The world's own life; none for a fixture.
    pub life: Option<&'a WorldLived>,
    /// The pigments its record names, by lineage: a world whose record names
    /// its plants' has plants, whatever its own history came to.
    pub recorded: &'a BTreeMap<String, String>,
    /// What its record says its plants are, over what its physics gives.
    pub chosen: Chosen,
    pub tiles: &'a [SurfaceTile],
    pub packed: bool,
    pub points: &'a [[f64; 2]],
    pub suppose: bool,
    /// Another date of its star's life; none for the world as it is.
    pub date: Option<DateAsk>,
}

/// The world at another date of its star's life, as far as its plants feel
/// it. Every number comes from outside (the look ahead's star, orbits and
/// the worlds' accounts), so nothing about the world's own past or future is kept here.
#[derive(Clone, Copy, PartialEq, Debug)]
pub(crate) struct DateAsk {
    /// The star's light on the world then over now.
    pub starlight: f64,
    /// The share of its sea still there.
    pub sea_left: f64,
    /// The share of its air still there, steam not counted.
    pub air_left: f64,
    /// The weight of the steam overhead, Pa.
    pub steam_pa: f64,
}

impl DateAsk {
    pub fn new(
        starlight: Option<f64>,
        sea_left: Option<f64>,
        air_left: Option<f64>,
        steam_pa: Option<f64>,
    ) -> Result<Option<Self>, Response> {
        if [starlight, sea_left, air_left, steam_pa]
            .iter()
            .all(Option::is_none)
        {
            return Ok(None);
        }
        let d = DateAsk {
            starlight: starlight.unwrap_or(1.0),
            sea_left: sea_left.unwrap_or(1.0),
            air_left: air_left.unwrap_or(1.0),
            steam_pa: steam_pa.unwrap_or(0.0),
        };
        let some = |x: f64| x >= 0.0 && x.is_finite();
        let share = |x: f64| (0.0..=1.0).contains(&x);
        if !(some(d.starlight) && some(d.steam_pa) && share(d.sea_left) && share(d.air_left)) {
            return Err(err(
                "bad_request",
                "starlight: 0 or more times today's; sea_left and air_left: 0 to 1; steam_pa: 0 or more",
            ));
        }
        Ok(Some(d))
    }

    /// The conditions at that date: the light scaled; the ground's mean
    /// temperature moved as its bare temperature moves, under the greenhouse
    /// of what air is left; steam's own heat over that; and no liquid once
    /// the sea is gone.
    fn conditions(&self, now: &Conditions) -> Conditions {
        let mut c = now.clone();
        c.flux_w_m2 *= self.starlight;
        let bare = |flux| sse_physics::warmth::bare_k(flux, now.albedo);
        let was = bare(now.flux_w_m2);
        if was > 0.0 {
            // Today's air holds its warmth in as a grey slab would
            // ((1 + 3/4 tau)^(1/4) over the bare ground), and a slab with
            // less air in it is that much clearer.
            let holds = c.t_surface_k / was;
            let h4 = holds * holds * holds * holds;
            let thinned = if h4 > 1.0 && self.air_left < 1.0 {
                m::sqrt(m::sqrt(1.0 + (h4 - 1.0) * self.air_left))
            } else {
                holds
            };
            c.t_surface_k = bare(c.flux_w_m2) * thinned;
        }
        c.pressure_bar *= self.air_left;
        if self.steam_pa > 0.0 {
            c.t_surface_k = c.t_surface_k.max(self.under_steam(&c));
        }
        if self.sea_left <= 0.0 {
            c.liquid = None;
            c.ocean_fraction = 0.0;
        }
        c
    }

    /// How hot steam makes the ground, K. Over a sea, no cooler than the sea
    /// boils under that much steam. With the sea gone, the fit through steam
    /// atmospheres (`sse.climate.steam_ground_temperature`), which starts at
    /// 2.7 bar; below that the steam's share fades out with its weight.
    fn under_steam(&self, c: &Conditions) -> f64 {
        const FIT_FROM_PA: f64 = 2.7e5;
        if self.sea_left > 0.0 {
            return sse_physics::sheet_with("substances")
                .boiling_k("h2o", self.steam_pa)
                .map_or(0.0, |l| l.0);
        }
        let s_sun = sse_physics::constant_or_shipped("S_sun").unwrap_or(f64::INFINITY);
        let light = (c.flux_w_m2 / s_sun).clamp(1.0, 30.0);
        let hot = sse_physics::run(
            "sse.climate.steam_ground_temperature",
            &[self.steam_pa.max(FIT_FROM_PA), c.gravity_m_s2, light],
        )
        .map_or(0.0, |v| v[0]);
        let share = (self.steam_pa / FIT_FROM_PA).min(1.0);
        c.t_surface_k + (hot - c.t_surface_k) * share
    }

    /// Why nothing grows then, if the date alone settles it.
    fn bars(&self, then: &Conditions, most_ground_k: f64) -> Option<&'static str> {
        if self.sea_left <= 0.0 {
            return Some("the sea is gone by this date, so no rain falls and nothing grows");
        }
        (then.t_surface_k > most_ground_k)
            .then_some("the ground is hotter by this date than any leaf can live, so nothing grows")
    }

    /// Whether the plants the heat has just killed are burning: they are dead of heat and not yet of drought, and the air, with
    /// the steam in it, still holds the oxygen a fire spreads in. Which fires
    /// and for how long is not worked out: they are over long before the next date.
    /// Whether the air carries a fire is a block (`sse.life.fire_spread`).
    fn burning(&self, now: &Conditions, then: &Conditions, p: &LivingParams) -> bool {
        let pa = then.pressure_bar * 1.0e5;
        let o2 = now.gases.get("o2").copied().unwrap_or(0.0);
        self.sea_left > 0.0
            && then.t_surface_k > p.most_ground_k
            && pa > 0.0
            && sse_physics::run("sse.life.fire_spread", &[o2 * pa / (pa + self.steam_pa)])
                .is_ok_and(|s| s[0] > 0.0)
    }

    /// The date's air and warmth, for whoever draws it: all that lies on the
    /// ground, the steam in it, and each gas's share of that.
    fn said(&self, then: &Conditions) -> serde_json::Value {
        let (dry, steam) = (then.pressure_bar, self.steam_pa / 1.0e5);
        let all = dry + steam;
        let mixed: f64 = then.gases.values().sum();
        let mut gases = BTreeMap::new();
        if all > 0.0 {
            if mixed > 0.0 {
                for (g, x) in &then.gases {
                    gases.insert(g.as_str(), x / mixed * dry / all);
                }
            }
            if steam > 0.0 {
                *gases.entry("h2o").or_insert(0.0) += steam / all;
            }
        }
        serde_json::json!({
            "starlight": self.starlight,
            "sea_left": self.sea_left,
            "air_left": self.air_left,
            "steam_pa": self.steam_pa,
            "pressure_bar": all,
            "gases": gases,
            "t_surface_k": then.t_surface_k,
        })
    }
}

/// The share of each wavelength of the pigments' grid a world's air passes
/// to its ground, scattered light counted: the gases the light table knows
/// scatter it (a clear layer's diffuse transmission, block
/// `sse.light.slab_reflectance`), and those the data sheet holds bands for
/// take some of it. Empty without air, or where none of it is known.
pub(crate) fn air_passes(c: &Conditions) -> Vec<f64> {
    fn work(c: &Conditions) -> Result<Vec<f64>, String> {
        let model = crate::systems::light_model();
        let known = model.table.gases.as_ref().ok_or("no gases")?;
        let wl: Vec<f64> = (0..pigments::GRID_N)
            .map(|i| pigments::grid_nm(i) * 1.0e-9)
            .collect();
        let mut gases: Vec<sse_light::air::Share> = c
            .gases
            .iter()
            .filter(|(g, x)| **x > 0.0 && known.list.iter().any(|k| k.id == **g))
            .map(|(g, x)| sse_light::air::Share {
                gas: g.clone(),
                fraction: *x,
            })
            .collect();
        let total: f64 = gases.iter().map(|s| s.fraction).sum();
        if total <= 0.0 {
            return Err("none of the air is in the light table".into());
        }
        for s in &mut gases {
            s.fraction /= total;
        }
        let air = sse_light::air::Air {
            address: c.address.to_string(),
            gases,
            surface_pressure_pa: c.pressure_bar * 1.0e5,
            surface_temperature_k: c.t_surface_k,
            gravity_m_s2: c.gravity_m_s2,
        };
        let o = sse_light::air::optics(&air, &wl, &model.table)?;
        let physics = sse_physics::now();
        let shipped;
        let sheet = match &physics {
            Some(p) => p.sheet(),
            None => {
                shipped = sse_physics::in_force();
                shipped.sheet()
            }
        };
        let mut optics = vec![];
        let mut amounts = vec![];
        for (g, x) in c.gases.iter().filter(|(_, x)| **x > 0.0) {
            if let Ok(rows) = sse_light::gas::GasOptics::from_sheet(sheet, g) {
                optics.push(rows);
                amounts.push(sse_light::gas::Amount {
                    gas: g.clone(),
                    number_density_m3: x * o.surface_density_m3,
                });
            }
        }
        let taken = if amounts.is_empty() {
            vec![0.0; wl.len()]
        } else {
            sse_light::gas::pass(
                &sse_light::gas::Passage {
                    address: c.address.to_string(),
                    layers: vec![sse_light::gas::Layer {
                        t_k: c.t_surface_k,
                        path_m: o.scale_height_m,
                        gases: amounts,
                    }],
                    path_factor: 1.0,
                },
                &optics,
                &wl,
                &vec![1.0; wl.len()],
                sheet,
            )?
            .optical_depth
        };
        o.at.iter()
            .zip(&taken)
            .map(|(a, t)| {
                let through =
                    sse_physics::run("sse.light.slab_reflectance", &[a.tau.max(0.0), 1.0, 0.0])
                        .map_err(|e| e.to_string())?;
                Ok(through[1].clamp(0.0, 1.0) * m::exp(-t))
            })
            .collect()
    }
    if c.pressure_bar <= 0.0 {
        return vec![];
    }
    work(c).unwrap_or_default()
}

fn failed(e: String) -> Response {
    err("life_failed", e)
}

/// What the world's land life looks like: its colours and kinds.
struct Look {
    colours: Vec<LineageColour>,
    kinds: Vec<PlantKind>,
    light: GroundLight,
    world: PlantWorld,
    /// The growth its record sets, by name, where it sets one.
    growth: Option<(String, Packed)>,
}

fn look(
    sv: &Kept,
    seed: &Seed,
    life: Option<&sse_life::world_life::WorldLife>,
    light: GroundLight,
    recorded: &BTreeMap<String, String>,
    canopy_max_m: f64,
    chosen: &Chosen,
) -> Result<Look, String> {
    let packs = crate::life::life_packs();
    let layers = sv.atlas.layers().ok_or("no layers")?;
    let cl = &layers.climate.world.climate;
    let c = &cl.conditions;
    let body = &sv.envelope.address;
    let colours = match life.and_then(|l| l.biosphere.as_ref()) {
        Some(b) => b.traits.lineage_colours.clone(),
        None => {
            let pp = PigmentParams::from_packs(&packs)?;
            let ranks = pigments::rank(&pp, &light);
            pigments::lineages(&pp, &ranks, recorded, (true, true, true), *seed, body)?
        }
    };
    let speeds: Vec<f64> = cl.lat_deg.iter().map(|l| cl.land_speed10_at(*l)).collect();
    let world = PlantWorld {
        gravity_m_s2: c.gravity_m_s2,
        air_kg_m3: if c.pressure_bar > 0.0 && c.t_surface_k > 0.0 {
            sse_physics::run(
                "sse.air.ideal_gas_density",
                &[c.pressure_bar * 1.0e5, c.mean_molar_kg, c.t_surface_k],
            )?[0]
        } else {
            0.0
        },
        wind_m_s: cl.mean_of(&speeds),
        photons_m2_s: light.between(400.0, 700.0),
        redness: light.between(600.0, 700.0) / light.between(400.0, 500.0).max(1.0),
        canopy_m: canopy_max_m,
        locked: c.star_locked,
        fungi: colours.iter().any(|x| x.lineage == "fungal"),
    };
    let params = PlantParams::from_packs(&packs)?;
    let kinds = plants::kinds(&params, &world, chosen, *seed, body)?;
    let growth = chosen
        .growth_in(&params)
        .map(|(id, g)| (id.to_string(), g.clone()));
    Ok(Look {
        colours,
        kinds,
        light,
        world,
        growth,
    })
}

/// One tile's living cover, a value a sample in each channel.
#[derive(Default)]
struct Channels {
    /// 0 to 255 for 0 to 1.
    closure: Vec<u8>,
    ground: Vec<u8>,
    moist: Vec<u8>,
    canopy_dm: Vec<u16>,
}

/// How the climate is read across a tile: at nodes at most this far apart,
/// m, and at rungs of height this far apart, m, and evenly between them. The
/// climate's own grids are far coarser than the one and a rung is about a
/// kelvin, so nothing is lost; a tile's 65,536 samples share a few thousand
/// sums. Nodes sit on the tile's edges, so neighbours agree there.
const NODE_M: f64 = 25_000.0;
const NODE_LEAST: u32 = 4;
const RUNG_M: f64 = 150.0;

struct Reader<'a> {
    sv: &'a Kept,
    /// The climate the plants are read under: the ground's own, or that of the date asked for.
    climate: &'a sse_surface::cover::ClimateModel,
    world: LivingWorld<'a>,
    growth: Option<&'a Packed>,
}

/// Closure, ground cover, moisture and canopy height, before the slope.
type Growth = [f64; 4];

/// One tile's climate: node by node, rung by rung, worked out when first met.
struct Field {
    n: u32,
    step: u32,
    lowest: i32,
    rungs: usize,
    got: Vec<Option<Growth>>,
}

impl Reader<'_> {
    /// A share of ground covered, as thick as the record sets it.
    fn thick(&self, c: f64) -> f64 {
        self.growth.map_or(c, |g| g.over(c))
    }

    // plumbing: the latitude of a direction
    fn at_dir(&self, d: [f64; 3], height_m: f64) -> Growth {
        let layers = self.sv.atlas.layers().expect("checked in read");
        let (c, _) = self.place(
            m::asin(d[2].clamp(-1.0, 1.0)),
            height_m,
            layers.air_land_at(d),
            layers.wetness(d),
        );
        [c.closure, c.ground_cover, c.alpha, c.canopy_m]
    }

    fn field(t: &Tile) -> Field {
        let mut step = NODE_LEAST;
        while step * 2 <= t.samples && f64::from(step * 2) * t.spacing_m <= NODE_M {
            step *= 2;
        }
        let rung = |dm: i32| m::floor((f64::from(dm) / 10.0).max(0.0) / RUNG_M) as i32;
        let lowest = rung(t.elevation_dm.iter().copied().min().unwrap_or(0));
        let highest = rung(t.elevation_dm.iter().copied().max().unwrap_or(0));
        let n = t.samples / step + 1;
        let rungs = (highest - lowest + 2) as usize;
        Field {
            n,
            step,
            lowest,
            rungs,
            got: vec![None; (n * n) as usize * rungs],
        }
    }

    /// The growth at sample `k`, between the nodes and rungs round it.
    fn between(&self, f: &mut Field, t: &Tile, k: usize, height_m: f64) -> Growth {
        let (i, j) = (k as u32 % t.samples, k as u32 / t.samples);
        let (x, y) = (
            (f64::from(i) + 0.5) / f64::from(f.step),
            (f64::from(j) + 0.5) / f64::from(f.step),
        );
        let r = height_m.max(0.0) / RUNG_M - f64::from(f.lowest);
        let (i0, j0, r0) = (m::floor(x) as u32, m::floor(y) as u32, m::floor(r) as usize);
        let (fx, fy, fr) = (x - f64::from(i0), y - f64::from(j0), r - r0 as f64);
        let mut out = [0.0; 4];
        for (di, wx) in [(0, 1.0 - fx), (1, fx)] {
            for (dj, wy) in [(0, 1.0 - fy), (1, fy)] {
                for (dr, wr) in [(0, 1.0 - fr), (1, fr)] {
                    let (a, b, c) = (i0 + di, j0 + dj, r0 + dr);
                    let at = (b * f.n + a) as usize * f.rungs + c;
                    let v = match f.got[at] {
                        Some(v) => v,
                        None => {
                            let total = f64::from(t.samples) * f64::from(1u32 << t.key.level);
                            let u = |tile: u32, node: u32| {
                                -1.0 + 2.0
                                    * (f64::from(tile) * f64::from(t.samples)
                                        + f64::from(node * f.step))
                                    / total
                            };
                            let d = sse_surface::atlas::direction(
                                t.key.face,
                                u(t.key.x, a),
                                u(t.key.y, b),
                            );
                            let h = (f64::from(f.lowest) + c as f64) * RUNG_M;
                            let v = self.at_dir(d, h);
                            f.got[at] = Some(v);
                            v
                        }
                    };
                    let w = wx * wy * wr;
                    for q in 0..4 {
                        out[q] += w * v[q];
                    }
                }
            }
        }
        out
    }

    fn place(
        &self,
        lat: f64,
        height_m: f64,
        land: Option<f64>,
        wet: f64,
    ) -> (sse_life::cover::Cover, sse_life::cover::CoverInput) {
        let layers = self.sv.atlas.layers().expect("checked in read");
        let temps = self.climate.season_temps(lat, height_m, land);
        // How much drier the place is than its band: its shape's doing, read off the climate the grid was made with.
        let w0 = layers.climate.band_wetness(lat);
        self.world.at(&Place {
            lat_deg: lat.to_degrees(),
            temps_k: &temps,
            rain_share: if w0 > 0.0 {
                (wet / w0).clamp(0.0, 1.0)
            } else {
                1.0
            },
        })
    }

    fn tile(&self, t: &Tile) -> Channels {
        let mut field = Self::field(t);
        let n = (t.samples * t.samples) as usize;
        let byte = |x: f64| m::round(x.clamp(0.0, 1.0) * 255.0) as u8;
        let mut out = Channels::default();
        for k in 0..n {
            let s = Sample::of(t, k);
            let x = if grows(&s) {
                let c = self.between(&mut field, t, k, s.height_m);
                let held = self.world.living.held(s.slope_deg);
                [self.thick(c[0] * held), self.thick(c[1] * held), c[2], c[3]]
            } else {
                [0.0; 4]
            };
            out.closure.push(byte(x[0]));
            out.ground.push(byte(x[1]));
            out.moist.push(byte(x[2]));
            out.canopy_dm
                .push(m::round((x[3] * 10.0).clamp(0.0, 65535.0)) as u16);
        }
        out
    }
}

/// Whether a sample is ground plants can root in: bare ground, or ground
/// under a season's snow; not a liquid, molten rock or standing ice.
fn grows(s: &Sample) -> bool {
    match COVERS.get(s.cover as usize).copied().unwrap_or("none") {
        "none" => true,
        "ice" => s.snow > 0.0,
        _ => false,
    }
}

pub(crate) fn read(a: Ask) -> Result<serde_json::Value, Response> {
    if a.tiles.len() > MAX_TILES || a.points.len() > MAX_POINTS {
        return Err(err(
            "bad_request",
            format!("at most {MAX_TILES} tiles and {MAX_POINTS} points a read"),
        ));
    }
    if a.points
        .iter()
        .any(|p| !(-90.0..=90.0).contains(&p[0]) || !p[1].is_finite())
    {
        return Err(err(
            "bad_request",
            "points: [lat_deg in -90..90, finite lon_deg]",
        ));
    }
    let life = a.life.map(whole);
    let bio = life.and_then(|l| l.biosphere.as_ref());
    // Land life that feeds on light: a lineage of its own colour (VG1).
    let lived = bio.is_some_and(|b| {
        b.traits
            .lineage_colours
            .iter()
            .any(|c| c.lineage == "flora")
    });
    let land_life = lived || a.recorded.contains_key("flora");
    if !land_life && !a.suppose {
        let why = match (life, bio) {
            (None, _) => "a fixture has no life worked out; ask with suppose",
            (_, None) => "nothing lives here",
            _ if !bio.is_some_and(|b| b.capabilities.iter().any(|c| c == "land")) => {
                "life here has not reached the land"
            }
            _ => "nothing on this land feeds on light",
        };
        let mut o = serde_json::json!({
            "version": LIVING_VERSION,
            "alive": bio.is_some(),
            "land_life": false,
            "supposed": false,
            "tiles": [],
            "points": [],
            "why": [why],
        });
        // A dead world is asked how hot it is at a date too.
        if let Some(d) = &a.date {
            let (_, _, _, sv, _, _) = surveyed(a.from, None, true)?;
            if let Some(l) = sv.atlas.layers() {
                o["then"] = d.said(&d.conditions(&l.climate.world.climate.conditions));
            }
        }
        return Ok(o);
    }
    let (source, body, at_s, sv, _, _) = surveyed(a.from, None, true)?;
    let layers = sv.atlas.layers().filter(|l| l.solid).ok_or_else(|| {
        err(
            "no_ground",
            format!("{} has no ground to grow on", body.label),
        )
    })?;
    let cs = &sv.settings.climate;
    let cl = &layers.climate.world.climate;
    let packs = crate::life::life_packs();
    // Dry or too hot: nothing grows and there is nothing to work out.
    let living = LivingParams::from_packs(&packs).map_err(failed)?;
    let barred = a.date.and_then(|d| {
        let then = d.conditions(&cl.conditions);
        d.bars(&then, living.most_ground_k)
            .map(|why| (d, then, why))
    });
    if let Some((d, then, why)) = barred {
        let mut said = d.said(&then);
        said["burning"] = d.burning(&cl.conditions, &then, &living).into();
        return Ok(serde_json::json!({
            "body": body.address.to_string(),
            "label": body.label,
            "source": source,
            "version": LIVING_VERSION,
            "alive": bio.is_some(),
            "land_life": land_life,
            "supposed": !land_life,
            "tiles": [],
            "points": [],
            "why": [why],
            "then": said,
        }));
    }
    let light = match life {
        Some(l) => l.light.clone(),
        None => {
            let share = sse_climate::ebm::surface_sun_fraction(cs, &cl.conditions);
            GroundLight::new(
                crate::life::star_teff_of(&body, &sv.atlas)
                    .or_else(|| sse_physics::constant_or_base("T_sun"))
                    .unwrap_or(f64::NAN),
                cl.conditions.kept_flux_w_m2() * share,
                Some(&air_passes(&cl.conditions)[..]),
                "the star's light through this world's own air",
            )
        }
    };
    let world = LivingWorld::new(
        sse_life::cover::CoverParams::from_packs(&packs).map_err(failed)?,
        LivingParams::from_packs(&packs).map_err(failed)?,
        cs,
        cl,
        light.par_share,
    );
    let canopy_max_m = world.canopy_max_m();
    let look = look(
        &sv,
        &sv.seed,
        life.filter(|_| lived),
        light,
        a.recorded,
        canopy_max_m,
        &a.chosen,
    )
    .map_err(failed)?;
    // At another date of its star's life: the same plants, under that date's climate.
    let then = a.date.map(|d| {
        let c = d.conditions(&cl.conditions);
        let mut model = layers.climate.clone();
        // A climate is worked out from its conditions alone (KR2); its date only labels it, and none is given here.
        model.world.climate = (*sse_climate::climate::orbit_kept(cs, &c, 0.0)).clone();
        (d.said(&c), model)
    });
    let climate = then.as_ref().map_or(&layers.climate, |(_, m)| m);
    let world = if then.is_some() {
        LivingWorld::new(
            sse_life::cover::CoverParams::from_packs(&packs).map_err(failed)?,
            LivingParams::from_packs(&packs).map_err(failed)?,
            cs,
            &climate.world.climate,
            world.par_share,
        )
    } else {
        world
    };
    let reader = Reader {
        sv: &sv,
        climate,
        world,
        growth: look.growth.as_ref().map(|(_, g)| g),
    };
    let mut tiles = vec![];
    for t in a.tiles {
        let key = TileKey::new(t.face, t.level, t.x, t.y)
            .ok_or_else(|| err("bad_request", "bad tile key"))?;
        let tile = sv.tile(key, sse_surface::SurveyState::Surveyed);
        let tile = tile
            .as_ref()
            .as_ref()
            .map_err(|r| err("tile_refused", format!("{r:?}")))?;
        let c = reader.tile(tile);
        let mut o = serde_json::json!({
            "key": tile.key,
            "samples": tile.samples,
            "spacing_m": tile.spacing_m,
        });
        if a.packed {
            let le: Vec<u8> = c.canopy_dm.iter().flat_map(|x| x.to_le_bytes()).collect();
            let b = |v: Vec<u8>, w: usize| crate::lane::bytes(crate::lane::dtype(w, false), v);
            o["packed"] = serde_json::json!({
                "closure": b(c.closure, 1),
                "ground": b(c.ground, 1),
                "moist": b(c.moist, 1),
                "canopy_dm": b(le, 2),
            });
        } else {
            o["closure"] = c.closure.into();
            o["ground"] = c.ground.into();
            o["moist"] = c.moist.into();
            o["canopy_dm"] = c.canopy_dm.into();
        }
        tiles.push(o);
    }
    let mut points = vec![];
    if !a.points.is_empty() {
        let gs = sse_surface::ground::settings();
        let gw = sse_surface::ground::GroundWorld::of_kept(sv.keyed(), &gs)
            .ok_or_else(|| err("no_ground", "no ground to stand on"))?;
        let mut ground = sse_surface::landforms::Reader::new(&gw);
        for p in a.points {
            let d = crate::ground::dir(p[0], p[1]);
            let Some((s, _, _)) = ground.at(d) else {
                points.push(serde_json::json!({"lat_deg": p[0], "lon_deg": p[1], "refused": "the floor tile here cannot be read"}));
                continue;
            };
            let held = reader.world.living.held(s.slope_deg);
            let (mut c, x) = reader.place(
                p[0].to_radians(),
                s.height_m,
                layers.air_land_at(d),
                layers.wetness(d),
            );
            let why = if grows(&s) {
                sse_life::living::why(&c, &x, held)
            } else {
                c = Default::default();
                vec![format!(
                    "Nothing roots in {} here.",
                    COVERS.get(s.cover as usize).copied().unwrap_or("?")
                )]
            };
            c.closure = reader.thick(c.closure * held);
            c.ground_cover = reader.thick(c.ground_cover * held);
            points.push(serde_json::json!({
                "lat_deg": p[0],
                "lon_deg": p[1],
                "height_m": s.height_m,
                "slope_deg": s.slope_deg,
                "cover": c,
                "biome": reader.world.biome(&c, &x),
                "input": x,
                "why": why,
            }));
        }
    }
    let mut o = serde_json::json!({
        "body": body.address.to_string(),
        "label": body.label,
        "source": source,
        "version": LIVING_VERSION,
        "alive": bio.is_some(),
        "land_life": land_life,
        "supposed": !land_life,
        "look": {
            "colours": look.colours,
            "kinds": look.kinds,
            "light": {
                "peak_nm": look.light.peak_nm(),
                "par_share": look.light.par_share,
                "photons_m2_s": look.world.photons_m2_s,
                "from": look.light.from,
            },
            "gravity_m_s2": look.world.gravity_m_s2,
            "air_kg_m3": look.world.air_kg_m3,
            "wind_m_s": look.world.wind_m_s,
            "locked": look.world.locked,
            "canopy_max_m": canopy_max_m,
        },
        "tiles": tiles,
        "points": points,
        "why": [if lived {
            "land life worked out from this world's own history"
        } else if land_life {
            "its record names its plants, so they grow here"
        } else {
            "supposed: what would grow had life reached this land"
        }],
    });
    if let Some((id, g)) = &look.growth {
        o["look"]["growth"] = serde_json::json!({
            "id": id, "leaf": g.leaf, "apart": g.apart, "bushes": g.bushes, "floor": g.floor,
        });
    }
    if let Some(t) = at_s {
        o["at_s"] = t.into();
    }
    if let Some((said, _)) = then {
        o["then"] = said;
    }
    Ok(o)
}
