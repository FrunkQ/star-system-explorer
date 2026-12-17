//! The one climate of a world at one epoch, at a detail level:
//!
//! - **Glance (D0)**: scalars only (mean and emission temperature, the
//!   circulation, what condenses). Microseconds.
//! - **Orbit (D1)**: the energy balance in every band and season, the annual
//!   means and the seasonal range. About a millisecond. This is what erosion,
//!   cover and both weather blocks read.
//!
//! Survey (D2: land and sea per cell) and Site (D3) arrive with W7c and W11.
//! A result is keyed by world, code version, level and epoch, and readers
//! reuse a kept result before computing one ([`Cache`]).

use crate::circulation::{circulation, Circulation};
use crate::conditions::Conditions;
use crate::ebm::{self, Season};
use crate::settings::ClimateSettings;
use crate::CLIMATE_VERSION;
use serde::{Deserialize, Serialize};
use sse_core::math as m;

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Level {
    Glance,
    Orbit,
}

impl Level {
    pub fn word(&self) -> &'static str {
        match self {
            Level::Glance => "glance",
            Level::Orbit => "orbit",
        }
    }
}

/// Key a climate result is kept under: world, code version, level, epoch
/// snapped to the nearest thousand years, and the hash of its conditions.
/// A climate is worked out from its conditions alone, so the epoch only
/// labels it; snapping lets a re-read a day or a century later reuse it
/// (KR1, Alex 3 Dec 2026). Before, every new date missed.
pub fn key(c: &Conditions, level: Level, epoch_myr: f64) -> String {
    let facts = serde_json::to_string(c).expect("plain data");
    let h = sse_core::ContentHash::of(&facts).expect("hash").hex();
    let kyr = m::round(epoch_myr * 1.0e3) as i64;
    format!(
        "{}|{CLIMATE_VERSION}|{}|{kyr}kyr|{}",
        c.address,
        level.word(),
        &h[..16]
    )
}

/// D0: climate scalars from orbit and air.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Glance {
    pub key: String,
    pub t_mean_k: f64,
    pub t_eff_k: f64,
    pub circulation: Circulation,
    pub solar_day_hours: f64,
    pub retrograde: bool,
    /// The substances that saturate somewhere between the warmest and
    /// coldest plausible band (the mean ± 30 %), lowest first.
    pub condensables: Vec<String>,
}

pub fn glance(cs: &ClimateSettings, c: &Conditions, epoch_myr: f64) -> Glance {
    let p0 = c.pressure_bar * 1.0e5;
    let mut condensables = vec![];
    for sub in &cs.substances {
        let x = if c.liquid.as_deref() == Some(sub.name.as_str()) {
            1.0
        } else {
            c.gases.get(&sub.gas).copied().unwrap_or(0.0)
        };
        if x > 0.0 && x * p0 >= ebm::p_sat(sub, 0.7 * c.t_surface_k) {
            condensables.push(sub.name.clone());
        }
    }
    Glance {
        key: key(c, Level::Glance, epoch_myr),
        t_mean_k: c.t_surface_k,
        t_eff_k: c.t_eff_k(),
        circulation: circulation(cs, c),
        solar_day_hours: c.solar_day_hours(),
        retrograde: c.retrograde(),
        condensables,
    }
}

/// D1: the energy balance in every band and season.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Climate {
    pub key: String,
    pub level: Level,
    pub conditions: Conditions,
    pub circulation: Circulation,
    /// Band centres, south to north, degrees.
    pub lat_deg: Vec<f64>,
    /// Annual mean temperature, and the coldest and warmest season, K.
    pub t_k: Vec<f64>,
    pub t_min_k: Vec<f64>,
    pub t_max_k: Vec<f64>,
    /// Annual rain and snow reaching the ground, m of liquid a year.
    pub precip_m_yr: Vec<f64>,
    /// Annual evaporation, m of liquid a year.
    pub evap_m_yr: Vec<f64>,
    /// Annual condensation cloud cover, 0 to 1.
    pub cover: Vec<f64>,
    /// The thermal wind's near-ground share, m/s: the scale that steers
    /// storms and carries heat round a band. Not the 10 m wind: that is
    /// `wind10_m_s` with its spread `gust_m_s`.
    pub wind_m_s: Vec<f64>,
    /// Annual mean eastward wind at 10 m, m/s (negative: from the east):
    /// the circulation's prevailing wind.
    #[serde(default)]
    pub wind10_m_s: Vec<f64>,
    /// Spread of each component of the 10 m wind about its mean (the
    /// storms), m/s.
    #[serde(default)]
    pub gust_m_s: Vec<f64>,
    /// W10: what the daytime convective boundary layer over dry ground (its
    /// thermals) adds to the spread of each 10 m wind component, m/s, as a
    /// day's mean: the thermals' spread times √(their share of the day).
    /// Added in quadrature to the storms' spread over land, never over a sea.
    #[serde(default)]
    pub convect_m_s: Vec<f64>,
    pub albedo: Vec<f64>,
    /// Each season's steady state at phase (k + ½) / n of the year.
    pub seasons: Vec<Season>,
    /// The annual means as one season.
    pub annual: Season,
    pub condensate: String,
    /// Density of the surface liquid the rain is measured in, kg/m³.
    pub liquid_kg_m3: f64,
    /// Ice of the main gas moving between ground and air (W8), when its
    /// frost point is within reach.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub exchange: Option<crate::exchange::Exchange>,
    /// W7c: land fraction of each band, when the world runs a land and a sea
    /// column (empty otherwise; the seasons then carry no column values).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub land: Vec<f64>,
    /// OC1: the sea's gyres and overturning cells, on a world whose surface
    /// liquid has land and sea and a wind over it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ocean: Option<crate::ocean::Gyres>,
    /// IC1: ice of the air's other gases that lasts the year somewhere
    /// (vapour stability, Mellon and Jakosky 1993). Empty where none does.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub lasting_ice: Vec<crate::ice::LastingIce>,
    pub why: Vec<String>,
}

const YEAR_S: f64 = sse_core::sheet::YR_JULIAN;

/// D1: the one climate of a world at an epoch. The kernel runs the stages
/// in this order; each stage is also a code block (CB2, `crate::stages`),
/// and the flow `sse.base.world-climate` wires them the same way.
pub fn orbit(cs: &ClimateSettings, c: &Conditions, epoch_myr: f64) -> Climate {
    let (seasons, exchange) = energy_balance(cs, c);
    let cl = circulation(cs, c);
    let ocean = ocean_of(cs, c, &seasons);
    let out = year(
        cs,
        c,
        key(c, Level::Orbit, epoch_myr),
        seasons,
        exchange,
        cl,
        ocean,
    );
    let out = with_lasting_ice(cs, out);
    with_ground_wind(cs, out)
}

/// The orbit climate's key at a date on the one time axis, seconds
/// (the code block `sse.climate.year` takes the date this way).
pub fn orbit_key_at(c: &Conditions, epoch_s: f64) -> String {
    key(c, Level::Orbit, epoch_s / (1.0e6 * YEAR_S))
}

/// Stage: the energy balance through the year (North and Coakley 1979),
/// with the exchange between two substances when the world has one: each
/// season's state, and the exchange.
pub fn energy_balance(
    cs: &ClimateSettings,
    c: &Conditions,
) -> (Vec<Season>, Option<crate::exchange::Exchange>) {
    let mut seasons: Vec<Season> = ebm::cycle(cs, c);
    let mut exchange = None;
    if let Some((sub, x)) = crate::exchange::candidate(cs, c, &seasons) {
        let (s, ex) = crate::exchange::cycle(cs, c, sub, x);
        seasons = s;
        exchange = Some(ex);
    }
    (seasons, exchange)
}

/// Stage: the sea's gyres and overturning, its sinks placed where the
/// seasons left the sea open all winter (EW1). None on a dry world.
pub fn ocean_of(
    cs: &ClimateSettings,
    c: &Conditions,
    seasons: &[Season],
) -> Option<crate::ocean::Gyres> {
    let mut ocean = crate::ocean::layout(cs, c);
    if let Some(g) = ocean.as_mut() {
        let nb = seasons.first().map_or(0, |s| s.lat_deg.len());
        let col = |j: usize| -> Vec<f64> {
            seasons
                .iter()
                .map(|s| s.t_sea_k.get(j).copied().unwrap_or(0.0))
                .collect()
        };
        let skin: Vec<f64> = (0..nb)
            .map(|j| col(j).into_iter().fold(f64::INFINITY, f64::min))
            .collect();
        let mean: Vec<f64> = (0..nb)
            .map(|j| col(j).iter().sum::<f64>() / seasons.len().max(1) as f64)
            .collect();
        g.place_sinks(&skin, &mean);
    }
    ocean
}

/// Stage: the year from its seasons: means, ranges, rain in metres a year,
/// the land's share of each band, and the words for why.
// code block: sse.climate.year
pub fn year(
    cs: &ClimateSettings,
    c: &Conditions,
    key: String,
    seasons: Vec<Season>,
    exchange: Option<crate::exchange::Exchange>,
    cl: Circulation,
    ocean: Option<crate::ocean::Gyres>,
) -> Climate {
    let ns = cs.seasons.max(1);
    let annual = ebm::mean(&seasons);
    let n = annual.lat_deg.len();
    let rho = ebm::liquid(cs, c)
        .map(|s| s.condensed_kg_m3)
        .unwrap_or(1000.0);
    let to_m_yr = YEAR_S / rho;
    let t_min_k: Vec<f64> = (0..n)
        .map(|j| {
            seasons
                .iter()
                .map(|s| s.t_k[j])
                .fold(f64::INFINITY, f64::min)
        })
        .collect();
    let t_max_k: Vec<f64> = (0..n)
        .map(|j| {
            seasons
                .iter()
                .map(|s| s.t_k[j])
                .fold(f64::NEG_INFINITY, f64::max)
        })
        .collect();
    let w: Vec<f64> = annual
        .lat_deg
        .iter()
        .map(|l| m::cos(ebm::rad(*l)))
        .collect();
    let pm = ebm::weighted_mean(&w, &annual.precip) * to_m_yr;
    let mut why = cl.why.clone();
    why.push(format!(
        "Energy balance in {n} bands and {ns} seasons with heat capacity (North 1975; North and Coakley 1979): equator {:.0} K, poles {:.0} K and {:.0} K; heat moved with D = {:.3} W m⁻² K⁻¹ against B = {:.2}.",
        annual.t_k[n / 2],
        annual.t_k[0],
        annual.t_k[n - 1],
        annual.d_w_m2_k,
        annual.b_w_m2_k
    ));
    if pm > 0.0 {
        why.push(format!(
            "{pm:.2} m of {} a year on average, falling where moist air converges.",
            ebm::liquid(cs, c)
                .map(|s| s.name.as_str())
                .unwrap_or("rain")
        ));
    }
    if let Some(ex) = &exchange {
        why.extend(ex.why.iter().cloned());
    }
    let land = if annual.t_land_k.len() == n {
        ebm::band_land(cs, c)
    } else {
        vec![]
    };
    if !land.is_empty() {
        // The band with the widest gap between the land's and the sea's year.
        let range = |v: &dyn Fn(&Season) -> f64| {
            let (lo, hi) = seasons
                .iter()
                .fold((f64::INFINITY, f64::NEG_INFINITY), |(a, b), s| {
                    (a.min(v(s)), b.max(v(s)))
                });
            hi - lo
        };
        let mut best = (0usize, 0.0, 0.0);
        for (j, f) in land.iter().enumerate() {
            if *f <= 0.0 || *f >= 1.0 {
                continue;
            }
            let rl = range(&|s: &Season| s.t_land_k[j]);
            let rs = range(&|s: &Season| s.t_sea_k[j]);
            if rl - rs > best.1 - best.2 {
                best = (j, rl, rs);
            }
        }
        if best.1 > 0.0 {
            why.push(format!(
                "Land and sea warm at their own pace (North, Mengel and Short 1983): at {:.0}° the land swings {:.0} K through the year and the sea {:.0} K, because the sea's mixed layer holds far more heat; the band is {:.0} % land.",
                annual.lat_deg[best.0],
                best.1,
                best.2,
                100.0 * land[best.0]
            ));
        }
    }
    if let Some(w) = ocean.as_ref().and_then(|g| crate::ocean::why(g, &seasons)) {
        why.push(w);
    }
    if let Some(w) = crate::shade::why(c) {
        why.push(w);
    }
    if c.retrograde() {
        why.push("It spins backwards, so its winds and storms turn the other way.".into());
    }
    Climate {
        key,
        level: Level::Orbit,
        conditions: c.clone(),
        circulation: cl,
        lat_deg: annual.lat_deg.clone(),
        t_k: annual.t_k.clone(),
        t_min_k,
        t_max_k,
        precip_m_yr: annual.precip.iter().map(|x| x * to_m_yr).collect(),
        evap_m_yr: annual.evap.iter().map(|x| x * to_m_yr).collect(),
        cover: annual.cover.clone(),
        wind_m_s: annual.wind_m_s.clone(),
        wind10_m_s: vec![],
        gust_m_s: vec![],
        convect_m_s: vec![],
        albedo: annual.albedo.clone(),
        condensate: annual.condensate.clone(),
        seasons,
        annual,
        liquid_kg_m3: rho,
        exchange,
        land,
        ocean,
        lasting_ice: vec![],
        why,
    }
}

/// Stage: ices that last the year (Mellon and Jakosky 1993), with their
/// words.
pub fn with_lasting_ice(cs: &ClimateSettings, mut out: Climate) -> Climate {
    let n = out.lat_deg.len();
    out.lasting_ice = crate::ice::lasting_ice(cs, &out);
    for li in &out.lasting_ice {
        let lat: Vec<f64> = (0..n)
            .filter(|j| li.lasts[*j])
            .map(|j| out.lat_deg[j].abs())
            .collect();
        let edge = lat.iter().cloned().fold(f64::INFINITY, f64::min);
        out.why.push(format!(
            "{} ice lasts the year poleward of about {:.0}°: there its warmest season, {:.0} K with its own albedo {:.2}, leaves the year's vapour at its surface no denser than the air's {:.2e} Pa of it (Mellon and Jakosky 1993).",
            li.name,
            edge,
            (0..n).filter(|j| li.lasts[*j]).map(|j| li.t_ice_max_k[j]).fold(f64::NEG_INFINITY, f64::max),
            li.albedo,
            li.vapour_pa
        ));
    }
    out
}

/// Stage: the wind near the ground: ten-metre wind, gusts and the
/// convective updraughts.
pub fn with_ground_wind(cs: &ClimateSettings, mut out: Climate) -> Climate {
    (out.wind10_m_s, out.gust_m_s) = crate::wind::ten_metre(cs, &out);
    out.convect_m_s = crate::wind::convective(cs, &out);
    out
}

/// The world's sunlight budget, averaged over the sphere and the year, W/m²
/// (HV2, the energy flow view): what arrives, what the climate's own bands
/// reflect and absorb, the heat from inside, and what leaves as infrared.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
pub struct Sunlight {
    /// Starlight reaching the top of the air, averaged over the sphere and
    /// the year: S/4 times the year's mean (a/r)², 1/√(1 − e²), less what
    /// the bodies and rings in the way take (`shaded_w_m2`).
    pub arriving_w_m2: f64,
    /// SH1: starlight the bodies and rings between the world and its star
    /// take before it arrives (a planet's shadow on its moon, a ring's on
    /// its winter hemisphere).
    /// Left out when nothing is in the way.
    #[serde(default, skip_serializing_if = "nothing_shaded")]
    pub shaded_w_m2: f64,
    /// Absorbed: the annual season's band values, weighted by area.
    pub absorbed_w_m2: f64,
    /// Arriving less absorbed.
    pub reflected_w_m2: f64,
    /// Reflected over arriving: the Bond albedo the bands give (the input
    /// albedo before ice, cloud and land change it is `conditions.albedo`).
    pub bond_albedo: f64,
    /// Heat from inside the world as the climate takes it.
    pub internal_w_m2: f64,
    /// Infrared leaving to space in the steady state: absorbed plus internal.
    pub emitted_w_m2: f64,
}

fn nothing_shaded(x: &f64) -> bool {
    *x == 0.0
}

impl Climate {
    /// The sunlight budget of this climate (see [`Sunlight`]).
    pub fn sunlight(&self) -> Sunlight {
        let c = &self.conditions;
        let e = c.eccentricity.clamp(0.0, 0.95);
        let open = c.flux_w_m2 / 4.0 / m::sqrt(1.0 - e * e);
        let arriving = open * c.shade.kept_share();
        let (mut num, mut den) = (0.0, 0.0);
        for (i, lat) in self.annual.lat_deg.iter().enumerate() {
            let w = m::cos(lat * m::PI / 180.0);
            num += w * self.annual.absorbed_w_m2.get(i).copied().unwrap_or(0.0);
            den += w;
        }
        let absorbed = if den > 0.0 {
            num / den
        } else {
            c.absorbed_w_m2()
        };
        let reflected = (arriving - absorbed).max(0.0);
        Sunlight {
            arriving_w_m2: arriving,
            shaded_w_m2: open - arriving,
            absorbed_w_m2: absorbed,
            reflected_w_m2: reflected,
            bond_albedo: if arriving > 0.0 {
                reflected / arriving
            } else {
                0.0
            },
            internal_w_m2: c.internal_flux_w_m2,
            emitted_w_m2: absorbed + c.internal_flux_w_m2,
        }
    }

    /// Linear interpolation between band centres at a latitude (degrees),
    /// held flat beyond the outermost centres.
    pub fn lerp(&self, v: &[f64], lat_deg: f64) -> f64 {
        let n = self.lat_deg.len();
        let x = (lat_deg + 90.0) / 180.0 * n as f64 - 0.5;
        if x <= 0.0 {
            return v[0];
        }
        if x >= (n - 1) as f64 {
            return v[n - 1];
        }
        let i = m::floor(x) as usize;
        let f = x - i as f64;
        v[i] + (v[i + 1] - v[i]) * f
    }

    /// Annual mean temperature at a latitude, K (at the datum).
    pub fn t_at(&self, lat_deg: f64) -> f64 {
        self.lerp(&self.t_k, lat_deg)
    }

    /// W7c: annual mean over the land at a latitude, K (the band's mean on
    /// a world without both land and sea).
    pub fn t_land_at(&self, lat_deg: f64) -> f64 {
        self.column(lat_deg, |s| &s.t_land_k).0
    }

    /// W7c: annual mean over the sea at a latitude, K.
    pub fn t_sea_at(&self, lat_deg: f64) -> f64 {
        self.column(lat_deg, |s| &s.t_sea_k).0
    }

    /// W7c: the land's coldest and warmest season at a latitude, K.
    pub fn land_range_at(&self, lat_deg: f64) -> (f64, f64) {
        let c = self.column(lat_deg, |s| &s.t_land_k);
        (c.1, c.2)
    }

    /// W7c: the sea's coldest and warmest season at a latitude, K.
    pub fn sea_range_at(&self, lat_deg: f64) -> (f64, f64) {
        let c = self.column(lat_deg, |s| &s.t_sea_k);
        (c.1, c.2)
    }

    /// A column's annual mean, coldest and warmest season at a latitude,
    /// falling back on the band's own values.
    fn column(&self, lat_deg: f64, pick: impl Fn(&Season) -> &Vec<f64>) -> (f64, f64, f64) {
        let n = self.lat_deg.len();
        if pick(&self.annual).len() != n || self.seasons.iter().any(|s| pick(s).len() != n) {
            return (
                self.t_at(lat_deg),
                self.lerp(&self.t_min_k, lat_deg),
                self.lerp(&self.t_max_k, lat_deg),
            );
        }
        let (mut lo, mut hi) = (f64::INFINITY, f64::NEG_INFINITY);
        for s in &self.seasons {
            let v = self.lerp(pick(s), lat_deg);
            lo = lo.min(v);
            hi = hi.max(v);
        }
        (self.lerp(pick(&self.annual), lat_deg), lo, hi)
    }

    /// Annual rain and snow at a latitude, m a year.
    pub fn precip_at(&self, lat_deg: f64) -> f64 {
        self.lerp(&self.precip_m_yr, lat_deg).max(0.0)
    }

    /// Wettest band's precipitation, m a year.
    pub fn precip_peak(&self) -> f64 {
        self.precip_m_yr.iter().cloned().fold(0.0, f64::max)
    }

    /// Rain at a latitude relative to the wettest band, 0 to 1.
    pub fn wetness_at(&self, lat_deg: f64) -> f64 {
        let p = self.precip_peak();
        if p <= 0.0 {
            0.0
        } else {
            (self.precip_at(lat_deg) / p).clamp(0.0, 1.0)
        }
    }

    /// The thermal wind's near-ground share at a latitude, m/s.
    pub fn wind_at(&self, lat_deg: f64) -> f64 {
        self.lerp(&self.wind_m_s, lat_deg)
    }

    /// The 10 m wind at a latitude: mean eastward wind and the spread of
    /// each component, m/s.
    pub fn wind10_at(&self, lat_deg: f64) -> (f64, f64) {
        if self.wind10_m_s.len() != self.lat_deg.len() {
            return (0.0, 0.0);
        }
        (
            self.lerp(&self.wind10_m_s, lat_deg),
            self.lerp(&self.gust_m_s, lat_deg),
        )
    }

    /// Mean wind speed at 10 m at a latitude, m/s.
    pub fn speed10_at(&self, lat_deg: f64) -> f64 {
        let (u, s) = self.wind10_at(lat_deg);
        crate::wind::mean_speed(u, s)
    }

    /// The 10 m wind over dry ground at a latitude: the mean eastward wind
    /// and the spread of each component with the daytime thermals added
    /// (W10), m/s.
    pub fn land_wind10_at(&self, lat_deg: f64) -> (f64, f64) {
        let (u, s) = self.wind10_at(lat_deg);
        let c = if self.convect_m_s.len() == self.lat_deg.len() {
            self.lerp(&self.convect_m_s, lat_deg)
        } else {
            0.0
        };
        (u, m::sqrt(s * s + c * c))
    }

    /// Mean wind speed at 10 m over dry ground at a latitude, m/s: the one
    /// near-ground wind blown sand and dust read.
    pub fn land_speed10_at(&self, lat_deg: f64) -> f64 {
        let (u, s) = self.land_wind10_at(lat_deg);
        crate::wind::mean_speed(u, s)
    }

    /// Area-weighted mean of band values.
    pub fn mean_of(&self, v: &[f64]) -> f64 {
        let w: Vec<f64> = self.lat_deg.iter().map(|l| m::cos(ebm::rad(*l))).collect();
        ebm::weighted_mean(&w, v)
    }

    /// The season holding a phase of the year (0 = northern spring).
    pub fn season_at(&self, year_phase: f64) -> &Season {
        let ns = self.seasons.len();
        let p = year_phase - m::floor(year_phase);
        let k = (m::floor(p * ns as f64) as usize).min(ns - 1);
        &self.seasons[k]
    }
}

sse_kept::weigh_by_serde!(Climate, crate::conditions::Extra);

/// The record of an Orbit-level climate: the settings, the world's
/// conditions and the date snapped to the thousand years, the grain its key
/// already carries (KR1, Alex 3 Dec 2026). A climate is worked out from its
/// conditions alone; the date only labels it, so snapping it first makes the
/// kept climate the fresh one at every date in the grain (KR2).
#[derive(Serialize)]
pub struct OrbitAsk<'a> {
    pub settings: &'a ClimateSettings,
    pub conditions: &'a Conditions,
    kyr: i64,
}

impl<'a> OrbitAsk<'a> {
    pub fn new(settings: &'a ClimateSettings, conditions: &'a Conditions, epoch_myr: f64) -> Self {
        OrbitAsk {
            settings,
            conditions,
            kyr: m::round(epoch_myr * 1.0e3) as i64,
        }
    }
}

/// A world's Orbit-level climate (stage `climate.orbit`, KR2).
pub struct OrbitClimate;

impl sse_kept::Stage for OrbitClimate {
    const ID: &'static str = "climate.orbit";
    const VERSION: u32 = 1;
    type Ask<'a> = OrbitAsk<'a>;
    type Out = Climate;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out =
        |a| orbit(a.settings, a.conditions, a.kyr as f64 / 1.0e3);
}

/// The Orbit-level climate for this world and date, from the kernel's store
/// where it was worked out before (outside a kernel call, worked out now).
pub fn orbit_kept(cs: &ClimateSettings, c: &Conditions, epoch_myr: f64) -> std::sync::Arc<Climate> {
    sse_kept::get::<OrbitClimate>(&OrbitAsk::new(cs, c, epoch_myr))
}
