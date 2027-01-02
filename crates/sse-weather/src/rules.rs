//! The rule-based weather block (`sse.weather.rules`): fills the contract from
//! the circulation, the condensation level and keyed draws. W1 draws the
//! zonal climate (belts by latitude and season); later packages add the
//! formations placed by rule and the drawn storm systems.

use crate::aerosols::{self, AerosolSettings, Sources};
use crate::circulation::{self, Circulation};
use crate::conditions::Conditions;
use crate::contract::*;
use crate::formations::{self, FormationSettings, Terrain};
use crate::giants::{self, GiantSettings};
use crate::settings::WeatherSettings;
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::sphere;
use sse_surface::atlas::{direction, TileKey};

pub const BLOCK_ID: &str = "sse.weather.rules";
pub const BLOCK_VERSION: &str = "1";

/// SD2: the weather rule block is read through the settings door, parsed
/// once per physics from the settings in force (`weather*`, `climate`, the
/// sheet), floored by base-weather and base-climate.
impl sse_physics::Settings for RuleBlock {
    const KEY: &'static str = "weather";
    fn from_stack(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        RuleBlock::from_packs(stack)
    }
}

/// The weather rule block in force (the settings door): the stack's blocks,
/// base-weather's where it carries none; the built-in block outside a call.
pub fn in_force() -> std::sync::Arc<RuleBlock> {
    sse_physics::read::<RuleBlock>()
}

#[derive(Clone)]
pub struct RuleBlock {
    pub settings: WeatherSettings,
    pub formations: FormationSettings,
    pub giants: GiantSettings,
    pub aerosols: AerosolSettings,
    /// Volcanoes, eruptions, impacts, fires and industry on the world asked
    /// about (W4); empty unless the caller gives them.
    pub sources: Sources,
    /// What packs put in a world's air beyond gases and clouds (AD1); none in the base packs.
    pub blooms: crate::blooms::Blooms,
}

pub fn lat_lon(d: [f64; 3]) -> (f64, f64) {
    let (la, lo) = sphere::lat_lon_rad(d);
    (la * 180.0 / m::PI, lo * 180.0 / m::PI)
}

/// Centre directions of an `n` × `n` grid over a tile, row order.
pub fn cell_dirs(key: TileKey, n: u32) -> Vec<[f64; 3]> {
    let span = 2.0 / (1u64 << key.level) as f64;
    let mut out = Vec::with_capacity((n * n) as usize);
    for j in 0..n {
        for i in 0..n {
            let u = -1.0 + span * (key.x as f64 + (i as f64 + 0.5) / n as f64);
            let v = -1.0 + span * (key.y as f64 + (j as f64 + 0.5) / n as f64);
            out.push(direction(key.face, u, v));
        }
    }
    out
}

// plumbing: geometry, a point of a flat picture put back on the sphere.
/// The direction `x_km` east and `y_km` north of a centre on a sphere of
/// radius `a_m`, on the azimuthal equidistant plane round it: the point the
/// great circle reaches after √(x² + y²) along the bearing atan2(x, y). Its
/// east and north are the centre's; at a pole, north is the direction of
/// longitude `lon_deg` + 180° (so east is longitude `lon_deg` + 90°).
pub fn patch_dir(a_m: f64, lat_deg: f64, lon_deg: f64, x_km: f64, y_km: f64) -> [f64; 3] {
    let (p, l) = (lat_deg * m::PI / 180.0, lon_deg * m::PI / 180.0);
    let c = sphere::from_lat_lon_rad(p, l);
    let (e, nn) = sphere::east_north_rad(p, l);
    let d = m::hypot(x_km, y_km) * 1000.0 / a_m;
    if d <= 0.0 {
        return c;
    }
    let (sx, sy) = (x_km * 1000.0 / a_m / d, y_km * 1000.0 / a_m / d);
    let (cd, sd) = (m::cos(d), m::sin(d));
    [0, 1, 2].map(|k| cd * c[k] + sd * (sx * e[k] + sy * nn[k]))
}

// plumbing: counts years from the world's own spring, in step with the seasons its orbit gives.
/// Years since the northern spring that began nearest the universe's origin: the whole part numbers the year (the
/// keyed draws' counter) and the rest is how far through it the day is.
pub fn years(c: &Conditions, day: f64) -> f64 {
    let year = c.year_days.max(1e-9);
    match c.spring_day {
        Some(spring) => (day - spring) / year + m::round(spring / year),
        None => day / year,
    }
}

// plumbing: the inverse of `years`.
/// The day on which that many years ([`years`]) have gone by.
pub fn day_of(c: &Conditions, years: f64) -> f64 {
    match c.spring_day {
        Some(spring) => spring + (years - m::round(spring / c.year_days.max(1e-9))) * c.year_days,
        None => years * c.year_days,
    }
}

/// Fraction of the year since northern spring.
pub fn year_phase(c: &Conditions, date: Date) -> f64 {
    // The day first, so a date far from the origin keeps its full precision.
    let f = (date.day - c.spring_day.unwrap_or(0.0)) / c.year_days.max(1e-9);
    f - m::floor(f)
}

fn empty_layer() -> Layer {
    Layer {
        cloud_cover: 0.0,
        cloud_type: "none".into(),
        condensate: String::new(),
        optical_depth: 0.0,
        wind_m_s: [0.0, 0.0],
        turbulence: 0.0,
        particle_radius_um: 0.0,
        base_m: 0.0,
        top_m: 0.0,
    }
}

/// Everything about a world the block works out once per call.
pub struct Prepared {
    pub circ: Circulation,
    /// The one climate (W7a) and its season at this date.
    pub core: sse_climate::Climate,
    pub season: sse_climate::ebm::Season,
    pub climate: ClimateAverages,
    pub cond: Option<circulation::Condensation>,
    pub itcz_deg: f64,
    pub phase: f64,
    /// BV6: no ground under the air (the world's computed envelope depth,
    /// `Conditions::solid_surface`), so its weather is a giant's: bands,
    /// jets and their storms. Never read off the regime label, which only
    /// names what the strengths and facts already say.
    pub no_ground: bool,
    /// The aerosols' and a giant's own working-out for the same world and
    /// date, made by the first cell that needs them and read by every other
    /// cell of the call (audit `slow-work-2026-12-06` item 1: each cell made
    /// them again, two fifths of a ground world's field).
    aerosols: std::cell::OnceCell<aerosols::Prepared>,
    giant: std::cell::OnceCell<giants::GiantPrepared>,
    /// The day's eddies ([`crate::synoptic::eddies_today`]), the same for every cell.
    pub(crate) eddies: std::cell::OnceCell<crate::synoptic::Eddies>,
    /// Lightning from a deep storm over land and over sea, flashes a minute.
    pub(crate) flashes_per_min: std::cell::OnceCell<[f64; 2]>,
    /// The laws of lifted air, held.
    pub(crate) lift: std::cell::OnceCell<formations::Lift>,
    /// Whether its wind ever lifts dust ([`formations::dust_rises`]).
    pub(crate) dust_rises: std::cell::OnceCell<bool>,
    /// Where the chemical deck sits ([`circulation::deck_place`]).
    deck: std::cell::OnceCell<(usize, Option<(f64, f64)>)>,
}

impl RuleBlock {
    pub fn new(
        settings: WeatherSettings,
        formations: FormationSettings,
        giants: GiantSettings,
        aerosols: AerosolSettings,
    ) -> Self {
        RuleBlock {
            settings,
            formations,
            giants,
            aerosols,
            sources: Sources::default(),
            blooms: Default::default(),
        }
    }

    /// The same block reading these smoke, ash and smog sources.
    pub fn with_sources(mut self, sources: Sources) -> Self {
        self.sources = sources;
        self
    }

    fn is_giant(p: &Prepared) -> bool {
        p.no_ground
    }

    pub fn from_packs(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let mut r = RuleBlock::new(
            WeatherSettings::from_packs(stack)?,
            FormationSettings::from_packs(stack)?,
            GiantSettings::from_packs(stack)?,
            AerosolSettings::from_packs(stack)?,
        );
        r.blooms = crate::blooms::Blooms::from_packs(stack)?;
        Ok(r)
    }

    /// Drawn systems, with pins honoured: a pinned system replaces the drawn
    /// one of the same id and is kept for its recorded life.
    pub fn systems_at(
        &self,
        c: &Conditions,
        p: &Prepared,
        date: Date,
        pins: &[Pin],
    ) -> Vec<WeatherSystem> {
        let drawn = if Self::is_giant(p) {
            giants::giant_systems(&self.giants, c, date)
        } else {
            formations::systems(&self.formations, &self.settings, c, p, date)
        };
        let mut drawn = drawn;
        drawn.extend(aerosols::plumes(
            &self.aerosols,
            &self.settings,
            c,
            date,
            &self.sources,
        ));
        let mut out: Vec<WeatherSystem> = drawn
            .into_iter()
            .filter(|s| !pins.iter().any(|q| q.id == s.id))
            .collect();
        for q in pins {
            if q.system.born <= date.day && date.day < q.system.ends {
                let mut s = q.system.clone();
                if s.evidence != "authored" {
                    s.evidence = "pinned".into();
                }
                out.push(s);
            }
        }
        out.order_by(|a, b| a.id.cmp(&b.id));
        out
    }

    /// One cell with every formation and system at a place.
    #[allow(clippy::too_many_arguments)]
    pub fn cell_at(
        &self,
        c: &Conditions,
        p: &Prepared,
        date: Date,
        systems: &[WeatherSystem],
        terrain: Option<&dyn Terrain>,
        lat: f64,
        lon: f64,
    ) -> Cell {
        if Self::is_giant(p) {
            let gp = p
                .giant
                .get_or_init(|| giants::prepare(&self.giants, c, date));
            let mut cell = giants::giant_cell(&self.giants, c, gp, lat, lon);
            giants::set_heights(&gp.layout, &gp.deck_heights, &mut cell);
            return cell;
        }
        let mut cell = self.zonal_cell(c, p, lat, lon);
        crate::synoptic::scatter(
            &self.formations,
            &self.settings,
            c,
            p,
            date,
            systems,
            &mut cell,
        );
        formations::imprint(
            &self.formations,
            &self.settings,
            c,
            p,
            date,
            systems,
            terrain,
            &mut cell,
        );
        let sea = terrain.map(|t| t.ground(formations::dir(lat, lon)).1);
        let ap = p.aerosols.get_or_init(|| {
            aerosols::prepare(&self.aerosols, &self.settings, c, date, &self.sources)
        });
        aerosols::imprint(ap, &self.aerosols, c, sea, &mut cell);
        // What a great eruption or impact leaves high in the air dims the
        // Sun on the ground under it (VE4).
        cell.temp_offset_k += ap.coolings.at(&self.aerosols, lat);
        self.blooms.imprint(
            &self.formations,
            &self.settings,
            c,
            p,
            date,
            systems,
            &mut cell,
        );
        cell
    }

    /// Where a cloud's underside is. The lowest layer starts at the ground, but the cloud in it only where rising air
    /// has cooled enough to drop its vapour, whatever the vapour is; air already that damp at the ground is fog.
    pub fn cloud_base_m(
        &self,
        c: &Conditions,
        p: &Prepared,
        lat: f64,
        offset_k: f64,
        l: &Layer,
    ) -> f64 {
        self.cloud_base_over(c, p, lat, offset_k, 1.0, l)
            .unwrap_or(l.base_m)
    }

    /// [`Self::cloud_base_m`] where the air by the ground holds `damp` of what it would over a sea; none where air rising
    /// from there is still dry at the layer's top.
    pub fn cloud_base_over(
        &self,
        c: &Conditions,
        p: &Prepared,
        lat: f64,
        offset_k: f64,
        damp: f64,
        l: &Layer,
    ) -> Option<f64> {
        if p.cond.as_ref().is_none_or(|x| x.substance != l.condensate) {
            return Some(l.base_m);
        }
        const STEPS: usize = 64;
        let step = (l.top_m - l.base_m) / STEPS as f64;
        let wet = |i: usize| {
            let z = l.base_m + step * i as f64;
            formations::lifted_saturates(&self.settings, c, p, lat, offset_k, damp, z)
        };
        // Rising air only cools, so once its vapour drops it stays so: the first wet step is found by halving.
        let (mut lo, mut hi) = (0, STEPS);
        while lo < hi {
            let mid = (lo + hi) / 2;
            if wet(mid) {
                hi = mid;
            } else {
                lo = mid + 1;
            }
        }
        (lo < STEPS).then_some(l.base_m + step * lo as f64)
    }

    /// A cell as a picture of the world reads it: its clouds from their own bases, as a place's card gives them, and
    /// not from the bottom of the slice of air they stand in.
    fn drawn_cell(&self, c: &Conditions, p: &Prepared, mut cell: Cell) -> Cell {
        for k in 0..cell.layers.len() {
            if cell.layers[k].cloud_cover > 0.0 {
                cell.layers[k].base_m =
                    self.cloud_base_m(c, p, cell.lat_deg, cell.temp_offset_k, &cell.layers[k]);
            }
        }
        cell
    }

    /// The field over a tile, reading the ground when it is known.
    pub fn field_with(
        &self,
        c: &Conditions,
        date: Date,
        key: TileKey,
        n: u32,
        pins: &[Pin],
        terrain: Option<&dyn Terrain>,
    ) -> FieldTile {
        let p = self.prepare(c, date);
        if Self::is_giant(&p) {
            let mut tile = giants::giant_tile(&self.giants, c, date, key, n);
            let l = giants::layout(&self.giants, c);
            let heights = giants::deck_heights(&self.giants, c, &l);
            for cell in &mut tile.cells {
                giants::set_heights(&l, &heights, cell);
            }
            return tile;
        }
        let systems = self.systems_at(c, &p, date, pins);
        let cells = cell_dirs(key, n)
            .into_iter()
            .map(|d| {
                let (lat, lon) = lat_lon(d);
                let cell = self.cell_at(c, &p, date, &systems, terrain, lat, lon);
                self.drawn_cell(c, &p, cell)
            })
            .collect();
        FieldTile { key, n, cells }
    }

    /// What moves a giant's cloud from `date` over `span_days` (WS2, `want: "flow"`); `None` for a world that is
    /// not a giant.
    pub fn flow(
        &self,
        c: &Conditions,
        date: Date,
        span_days: f64,
    ) -> Option<crate::eddies::FlowTable> {
        let p = self.prepare(c, date);
        Self::is_giant(&p).then(|| {
            crate::eddies::flow_table(&self.giants, &self.settings.climate, c, date.day, span_days)
        })
    }

    /// What carries a giant's cloud over the whole picture on a date (WS5, `want: "carry"`): the jets' stream
    /// function, the polygon, every storm and eddy over the two renewals the picture reaches back; `None` for a world
    /// that is not a giant, or whose deck has no renewal time.
    pub fn carry(&self, c: &Conditions, date: Date) -> Option<crate::stirred::CarryTable> {
        let p = self.prepare(c, date);
        if !Self::is_giant(&p) {
            return None;
        }
        let l = giants::layout(&self.giants, c);
        crate::stirred::carry_table(&self.giants, &self.settings.climate, c, &l, date.day)
    }

    /// What carries a rocky world's cloud on a date (RC1, `want: "carry"` for a world that is not a giant): the low
    /// layer's prevailing wind by latitude, how it rises with height, the pattern's renewal time and every spinning
    /// storm, the same sums `cell_at` carries the day's cloud by (folds.rs); `None` for a giant (its own table),
    /// an airless world, or air with nothing that condenses.
    pub fn flow_table(
        &self,
        c: &Conditions,
        date: Date,
        pins: &[Pin],
    ) -> Option<crate::folds::FlowTable> {
        let p = self.prepare(c, date);
        let omega = c.spin_rate();
        if Self::is_giant(&p)
            || p.circ.regime == "airless"
            || p.cond.is_none()
            || omega.is_nan()
            || omega <= 0.0
        {
            return None;
        }
        let systems = self.systems_at(c, &p, date, pins);
        let turners = formations::turners(&systems, p.circ.spin_sign);
        let (_, renew_s) =
            crate::synoptic::eddy_scales(&self.formations, &self.settings, c, &p, omega);
        let u = |lat: f64| circulation::zonal_wind(&self.settings, &p.circ, lat);
        Some(crate::folds::FlowTable::new(
            date.day,
            c.radius_m,
            p.circ.spin_sign,
            renew_s / sse_core::sheet::DAY,
            self.settings.clouds.wind_rise_per_layer,
            &u,
            &turners,
        ))
    }

    /// How a giant's old cloud is mixed and how far back its picture follows its cloud (JB3, `want: "mixing"`):
    /// the spreading rate by latitude, the stir horizon, the read ages and their shares; `None` for a world that is
    /// not a giant, or whose deck has no renewal time.
    pub fn mixing(&self, c: &Conditions, date: Date) -> Option<crate::mixing::MixingProfile> {
        let p = self.prepare(c, date);
        if !Self::is_giant(&p) {
            return None;
        }
        let l = giants::layout(&self.giants, c);
        crate::mixing::mixing_profile(&self.giants, &self.settings.climate, c, &l)
    }

    /// A giant's cloud over a patch, carried back along its winds (WS4, `want: "stirred"`): where each cell's two
    /// generations of cloud were made and how stretched; `None` for a world that is not a giant.
    #[allow(clippy::too_many_arguments)]
    pub fn stirred(
        &self,
        c: &Conditions,
        date: Date,
        lat_deg: f64,
        lon_deg: f64,
        half_km: f64,
        n: u32,
    ) -> Option<crate::stirred::StirredPatch> {
        let p = self.prepare(c, date);
        Self::is_giant(&p).then(|| {
            let l = giants::layout(&self.giants, c);
            crate::stirred::stirred_patch(
                &self.giants,
                &self.settings.climate,
                c,
                &l,
                date.day,
                lat_deg,
                lon_deg,
                half_km,
                n,
            )
        })
    }

    /// The field over a patch round a place (`FieldPatch`), cell by cell as
    /// the tiles are: a closer look at a storm or a pole.
    #[allow(clippy::too_many_arguments)]
    pub fn patch(
        &self,
        c: &Conditions,
        date: Date,
        lat_deg: f64,
        lon_deg: f64,
        half_km: f64,
        n: u32,
        pins: &[Pin],
        terrain: Option<&dyn Terrain>,
    ) -> FieldPatch {
        let p = self.prepare(c, date);
        let dirs: Vec<[f64; 3]> = (0..n)
            .flat_map(|j| (0..n).map(move |i| (i, j)))
            .map(|(i, j)| {
                let at = |k: u32| half_km * (-1.0 + (2.0 * k as f64 + 1.0) / n as f64);
                patch_dir(c.radius_m, lat_deg, lon_deg, at(i), at(j))
            })
            .collect();
        let cells = if Self::is_giant(&p) {
            let gp = giants::prepare(&self.giants, c, date);
            dirs.into_iter()
                .map(|d| {
                    let (lat, lon) = lat_lon(d);
                    let mut cell = giants::giant_cell(&self.giants, c, &gp, lat, lon);
                    giants::set_heights(&gp.layout, &gp.deck_heights, &mut cell);
                    cell
                })
                .collect()
        } else {
            let systems = self.systems_at(c, &p, date, pins);
            dirs.into_iter()
                .map(|d| {
                    let (lat, lon) = lat_lon(d);
                    let cell = self.cell_at(c, &p, date, &systems, terrain, lat, lon);
                    self.drawn_cell(c, &p, cell)
                })
                .collect()
        };
        FieldPatch {
            lat_deg,
            lon_deg,
            half_km,
            n,
            cells,
        }
    }

    /// A plain weather report for one place and date.
    pub fn report(
        &self,
        c: &Conditions,
        date: Date,
        lat: f64,
        lon: f64,
        pins: &[Pin],
        terrain: Option<&dyn Terrain>,
    ) -> Report {
        let p = self.prepare(c, date);
        let systems = self.systems_at(c, &p, date, pins);
        let cell = self.cell_at(c, &p, date, &systems, terrain, lat, lon);
        formations::report(
            &self.formations,
            &cell,
            c,
            &systems,
            date.day,
            self.provenance(),
        )
    }

    pub fn prepare(&self, c: &Conditions, date: Date) -> Prepared {
        let s = &self.settings;
        let core = circulation::core(s, c);
        let circ = core.circulation.clone();
        let climate = circulation::averages(s, c, &core);
        let cond = circulation::condensation(s, c);
        let phase = year_phase(c, date);
        let itcz = circulation::itcz_deg(s, c, &circ, phase);
        let season = core.season_at(phase).clone();
        Prepared {
            circ,
            season,
            core,
            climate,
            cond,
            itcz_deg: itcz,
            phase,
            no_ground: crate::giants::is_giant(c),
            aerosols: Default::default(),
            giant: Default::default(),
            eddies: Default::default(),
            flashes_per_min: Default::default(),
            lift: Default::default(),
            dust_rises: Default::default(),
            deck: Default::default(),
        }
    }

    /// The zonal (belted) weather at one place: the climate drawing W1 gives.
    pub fn zonal_cell(&self, c: &Conditions, p: &Prepared, lat: f64, lon: f64) -> Cell {
        let s = &self.settings;
        let mut layers: Vec<Layer> = (0..LAYERS.len()).map(|_| empty_layer()).collect();
        // Rain and cloud from the one climate's season at this latitude.
        let sea = &p.season;
        let at = |v: &[f64]| p.core.lerp(v, lat);
        let peak = sea.precip.iter().cloned().fold(0.0, f64::max);
        let rel = if peak > 0.0 {
            (at(&sea.precip) / peak).clamp(0.0, 1.0)
        } else {
            0.0
        };
        let u = if p.circ.regime == "airless" {
            0.0
        } else {
            circulation::zonal_wind(s, &p.circ, lat)
        };
        let bands = crate::hooks::level_bounds(c, s);
        for (k, l) in layers.iter_mut().enumerate() {
            // The descent column's height bands, so the two agree (W-heights).
            l.base_m = bands[k].0 * 1000.0;
            l.top_m = bands[k].1 * 1000.0;
            // Winds strengthen with height toward the jets.
            l.wind_m_s = [u * (1.0 + s.clouds.wind_rise_per_layer * k as f64), 0.0];
        }
        // kg m⁻² s⁻¹ of liquid to mm a day.
        let mut precip =
            at(&sea.precip).max(0.0) * sse_core::sheet::DAY / p.core.liquid_kg_m3 * 1000.0;
        let mut kind = "none".to_string();
        if let Some(cd) = &p.cond {
            let deck = circulation::deck_cover(s, c);
            let cover = at(&sea.cover).clamp(0.0, 1.0);
            let cl = &s.clouds;
            let tau = cl.tau_floor + cl.tau_rise * rel;
            // Rising air: deep towers; sinking air: low cloud only. The towers grow in
            // over a span of rising, so a belt's edge is a gradient, not a seam.
            let deep = if p.climate.precip_mean_m_yr > 0.0 && p.circ.regime != "thin-air" {
                ((rel - cl.towers_from) / cl.towers_span).clamp(0.0, 1.0)
            } else {
                0.0
            };
            if p.circ.regime == "thin-air" {
                layers[1] = layer(cover, "cirrus", &cd.substance, cl.thin_air_tau, &layers[1]);
            } else {
                let low_kind = if deep > 0.5 {
                    "cumulus"
                } else {
                    "stratocumulus"
                };
                let low_tau =
                    tau * (cl.low_tau_share[1] * deep + cl.low_tau_share[0] * (1.0 - deep));
                layers[0] = layer(
                    cover * (cl.low_cover_share[1] * deep + cl.low_cover_share[0] * (1.0 - deep)),
                    low_kind,
                    &cd.substance,
                    low_tau,
                    &layers[0],
                );
                if deep > 0.0 {
                    layers[1] = layer(
                        cover * cl.towers_cover_share * deep,
                        "cumulonimbus",
                        &cd.substance,
                        tau,
                        &layers[1],
                    );
                }
                layers[2] = layer(
                    cover * (cl.high_cover_share[1] * deep + cl.high_cover_share[0] * (1.0 - deep)),
                    "cirrus",
                    &cd.substance,
                    cl.high_tau[0] + (cl.high_tau[1] - cl.high_tau[0]) * deep,
                    &layers[2],
                );
            }
            if deck > 0.0 {
                let pr = s
                    .photochemical
                    .iter()
                    .find(|x| x.cloud_type == "deck")
                    .expect("deck");
                let (li, base) = *p.deck.get_or_init(|| circulation::deck_place(s, c, pr));
                layers[li] = layer(deck, "deck", &pr.makes, pr.optical_depth, &layers[li]);
                if let Some((b, t)) = base {
                    layers[li].base_m = b;
                    layers[li].top_m = t;
                }
            }
        }
        if precip > 0.0 {
            let liquid = c.liquid.clone().unwrap_or_default();
            kind = if liquid == "water" {
                if at(&sea.t_k) < sse_core::sheet::T0C {
                    "snow".into()
                } else {
                    "rain".into()
                }
            } else {
                format!("{liquid} rain")
            };
        } else {
            precip = 0.0;
        }
        let aerosols = haze(s, c);
        let _ = lon;
        let wind10 = if c.solid_surface && p.circ.regime != "airless" {
            p.core.speed10_at(lat)
        } else {
            0.0
        };
        Cell {
            lat_deg: lat,
            lon_deg: lon,
            layers,
            precip_kind: kind,
            precip_mm_day: precip,
            temp_offset_k: 0.0,
            lightning_km2_yr: 0.0,
            aerosols,
            wind10_m_s: wind10,
        }
    }
}

pub(crate) fn layer(cover: f64, kind: &str, cond: &str, tau: f64, old: &Layer) -> Layer {
    Layer {
        cloud_cover: cover.clamp(0.0, 1.0),
        cloud_type: kind.into(),
        condensate: cond.into(),
        optical_depth: tau,
        wind_m_s: old.wind_m_s,
        turbulence: old.turbulence,
        particle_radius_um: 0.0,
        base_m: old.base_m,
        top_m: old.top_m,
    }
}

/// Photochemical hazes (Titan's orange smog) that cover the whole world.
pub fn haze(s: &WeatherSettings, c: &Conditions) -> Vec<Aerosol> {
    haze_from(&s.photochemical, c)
}

/// The hazes of a list of photochemical rules that hold under `c` (W4 adds
/// its own list, with outgassed gas counted in, through this).
pub fn haze_from(list: &[crate::settings::Photochemical], c: &Conditions) -> Vec<Aerosol> {
    list.iter()
        .filter(|p| p.cloud_type == "haze" && p.holds(c))
        .map(|p| Aerosol {
            kind: "haze".into(),
            optical_depth: p.optical_depth,
            colour: p.colour,
            particle_radius_um: p.particle_radius_um,
            at_nm: 0.0,
            absorption: 1.0,
            at_bar: None,
            width_ln_p: 0.0,
        })
        .collect()
}

impl WeatherBlock for RuleBlock {
    fn id(&self) -> BlockId {
        BlockId {
            id: BLOCK_ID.into(),
            version: BLOCK_VERSION.into(),
            level: "rule".into(),
        }
    }

    fn climate(&self, c: &Conditions) -> ClimateAverages {
        circulation::climate(&self.settings, c)
    }

    fn field(&self, c: &Conditions, date: Date, key: TileKey, n: u32, pins: &[Pin]) -> FieldTile {
        self.field_with(c, date, key, n, pins, None)
    }

    fn systems(&self, c: &Conditions, date: Date, pins: &[Pin]) -> Vec<WeatherSystem> {
        let p = self.prepare(c, date);
        self.systems_at(c, &p, date, pins)
    }

    fn provenance(&self) -> Provenance {
        Provenance {
            block: self.id(),
            evidence: "drawn".into(),
        }
    }
}
