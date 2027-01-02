//! W1: the circulation regime (now read from the one climate, W7a), what
//! condenses in the air, and the annual climate averages slow physics reads.
//!
//! The Hadley edge, the Rhines cells, their layout, the regime label and the
//! prevailing winds all live in `sse-climate` ([`sse_climate::circulation`]);
//! this module draws on top of them: the rising belt and storm tracks by
//! season (wetness), the condensation level, and the chemical decks.

use crate::conditions::Conditions;
use crate::contract::{Band, ClimateAverages};
use crate::settings::WeatherSettings;
use serde::{Deserialize, Serialize};
pub use sse_climate::circulation::Circulation;
pub use sse_climate::ebm::{declination_deg, p_sat};
use sse_core::math as m;

/// The cloud substance and the height it forms at.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Condensation {
    pub substance: String,
    /// Height of the condensation level above the surface, m.
    pub base_m: f64,
    pub colour: [f64; 3],
}

/// The regime and cell layout, from the one climate.
pub fn circulation(s: &WeatherSettings, c: &Conditions) -> Circulation {
    sse_climate::circulation::circulation(&s.climate, c)
}

/// What condenses first going up from the ground, and where.
/// IF3: nothing where the air is its own ice's breath: ice at its freezing
/// point is then the coldest thing the air touches, so it grows warmer going
/// up (Pluto's from about 38 K to 100 K; Gladstone et al. 2016) and nothing
/// rises and clouds.
pub fn condensation(s: &WeatherSettings, c: &Conditions) -> Option<Condensation> {
    if sse_climate::ebm::air_is_its_ices_breath(&s.climate, c) {
        return None;
    }
    let mut best: Option<Condensation> = None;
    for sub in &s.climate.substances {
        let Some(base_m) = base_of(s, c, sub) else {
            continue;
        };
        if best.as_ref().is_none_or(|b| base_m < b.base_m) {
            best = Some(Condensation {
                substance: sub.name.clone(),
                base_m,
                colour: sub.colour,
            });
        }
    }
    best
}

/// How much of `sub` the air holds as vapour (mole fraction): over its own liquid, humid
/// air; else the air's own share; else what the air's chemistry makes of it (VC1).
pub fn vapour_share(s: &WeatherSettings, c: &Conditions, sub: &crate::settings::Substance) -> f64 {
    let p0 = c.pressure_bar * 1.0e5;
    if c.liquid.as_deref() == Some(sub.name.as_str()) {
        return s.climate.supply.humidity_over_liquid * p_sat(sub, c.t_surface_k) / p0;
    }
    let own = c.gases.get(&sub.gas).copied().unwrap_or(0.0);
    if own > 0.0 {
        return own;
    }
    made_share(s, c, &sub.name)
}

/// VC1: the share of a vapour the air's chemistry makes, mole fraction: a photochemical
/// rule that makes `name`, where its light and pressure hold, turns all of its scarcest
/// ingredient into it (one molecule each: SO2 + H2O + O to sulphuric acid). An upper bound;
/// fudge row `vc1-made-vapour`. 0 when nothing makes it.
pub fn made_share(s: &WeatherSettings, c: &Conditions, name: &str) -> f64 {
    s.photochemical
        .iter()
        .filter(|p| p.makes == name && !p.needs.is_empty() && p.holds(c))
        .map(|p| {
            let least = p
                .needs
                .iter()
                .map(|(g, need)| {
                    let x = c.gases.get(g).copied().unwrap_or(0.0);
                    if x >= *need {
                        x
                    } else {
                        0.0
                    }
                })
                .fold(f64::INFINITY, f64::min);
            if least.is_finite() {
                least
            } else {
                0.0
            }
        })
        .fold(0.0, f64::max)
}

/// The temperature above the weather, K (`sse.weather.skin_temperature`, the one block for it on every world).
pub fn tropopause_k(c: &Conditions) -> f64 {
    let out_w_m2 = crate::eddies::heat_out_w_m2(c);
    sse_physics::run("sse.weather.skin_temperature", &[out_w_m2]).map_or(f64::NAN, |v| v[0])
}

// plumbing: walks up step by step; the vapour's pressure is a block (`sse.weather.vapour_pressure_aloft`), the lapse and the vapour curve are the climate's laws.
/// Height above the surface where `sub` first saturates going up the dry adiabat, m;
/// None if the air holds none of it or it stays unsaturated to the tropopause. The walk
/// steps in 1 % of a scale height (20 to 500 m) and cools by the air's own heat capacity
/// at each step ([`sse_climate::air_heat`]).
pub fn base_of(
    s: &WeatherSettings,
    c: &Conditions,
    sub: &crate::settings::Substance,
) -> Option<f64> {
    let x = vapour_share(s, c, sub);
    if x <= 0.0 {
        return None;
    }
    let h = c.scale_height_m();
    let t_top = tropopause_k(c);
    let aloft = sse_physics::law("sse.weather.vapour_pressure_aloft").ok()?;
    let p0 = c.pressure_bar * 1.0e5;
    let dz = (h * 0.01).clamp(20.0, 500.0);
    let mut z = 0.0;
    let mut t = c.t_surface_k;
    while z < 40.0 * h {
        if t < t_top {
            return None;
        }
        let p_i = aloft.run1(&[x, p0, z, h]).unwrap_or(0.0);
        if p_i >= p_sat(sub, t) {
            return Some(z);
        }
        // Midpoint step down the dry adiabat.
        let half = t - 0.5 * dz * sse_climate::air_heat::dry_lapse(&s.climate, c, t);
        t -= dz * sse_climate::air_heat::dry_lapse(&s.climate, c, half);
        z += dz;
    }
    None
}

/// The height where the cloud a photochemical rule makes forms, m (VC1): where its
/// substance saturates, if it is on the sheet and does; None otherwise.
pub fn made_base(s: &WeatherSettings, c: &Conditions, makes: &str) -> Option<f64> {
    let sub = s.climate.substances.iter().find(|x| x.name == makes)?;
    base_of(s, c, sub)
}

/// Which of the three height bands a chemical deck sits in, and its base and top, m (VC1):
/// the band holding the height where its substance saturates, so the deck forms where the
/// physics says, up to where the dry adiabat meets the tropopause temperature (the deck's
/// vapour is carried no higher). A deck whose substance is not on the sheet, or never
/// saturates, keeps the rule's own `layer` and the band's heights.
pub fn deck_place(
    s: &WeatherSettings,
    c: &Conditions,
    pr: &crate::settings::Photochemical,
) -> (usize, Option<(f64, f64)>) {
    let last = crate::contract::LAYERS.len() - 1;
    match made_base(s, c, &pr.makes) {
        Some(base) => {
            let bands = crate::hooks::level_bounds(c, s);
            let k = bands
                .iter()
                .position(|b| base < b.1 * 1000.0)
                .unwrap_or(last)
                .min(last);
            let t_top = tropopause_k(c);
            let top =
                sse_climate::air_heat::adiabat_top(&s.climate, c, t_top, 40.0 * c.scale_height_m());
            (k, Some((base, top.max(base))))
        }
        None => (pr.layer.min(last), None),
    }
}

// plumbing: a smooth shape to blend by, not a law.
/// Gaussian bump, unit height.
pub(crate) fn bump(x: f64, w: f64) -> f64 {
    m::exp(-0.5 * (x / w) * (x / w))
}

/// The rising belt's latitude at a season.
pub fn itcz_deg(s: &WeatherSettings, c: &Conditions, circ: &Circulation, year_phase: f64) -> f64 {
    let k = s.circulation.itcz_follow_ocean
        + (s.circulation.itcz_follow_land - s.circulation.itcz_follow_ocean) * c.land_fraction();
    (k * declination_deg(c, year_phase)).clamp(-circ.hadley_edge_deg, circ.hadley_edge_deg)
}

/// Relative wetness at a latitude and season (not normalised).
pub fn wetness(s: &WeatherSettings, circ: &Circulation, lat: f64, itcz: f64) -> f64 {
    let cs = &s.circulation;
    let cell = if circ.cells > 1 {
        (90.0 - circ.hadley_edge_deg) / (circ.cells - 1) as f64
    } else {
        90.0
    };
    let mut w =
        cs.rain_floor + cs.itcz_weight * bump(lat - itcz, cs.itcz_width * circ.hadley_edge_deg);
    for st in &circ.storm_tracks_deg {
        let shift = 0.5 * itcz;
        w += cs.storm_weight * bump(lat.abs() - st - shift * lat.signum(), cs.storm_width * cell);
    }
    // Polar caps dry out, sinking air at the Hadley edges dries more.
    for sk in &circ.sinking_deg {
        if *sk < 89.0 {
            w *= 1.0 - 0.6 * bump(lat.abs() - sk, 0.12 * circ.hadley_edge_deg.max(10.0));
        }
    }
    w
}

/// Fraction of absorbed sunlight that reaches the ground.
pub fn surface_sun_fraction(s: &WeatherSettings, c: &Conditions) -> f64 {
    sse_climate::ebm::surface_sun_fraction(&s.climate, c)
}

/// The one climate of a world now (W7a): what both weather blocks, the
/// surface's wear and its cover all read.
pub fn core(s: &WeatherSettings, c: &Conditions) -> sse_climate::Climate {
    sse_climate::orbit(&s.climate, c, 0.0)
}

/// Annual climate averages, by latitude band: the one climate's rain and
/// cloud, the shared prevailing winds, and any chemical deck on top.
pub fn climate(s: &WeatherSettings, c: &Conditions) -> ClimateAverages {
    averages(s, c, &core(s, c))
}

/// [`climate`] from a climate already computed.
pub fn averages(s: &WeatherSettings, c: &Conditions, k: &sse_climate::Climate) -> ClimateAverages {
    let deck = deck_cover(s, c);
    let bands: Vec<Band> = (0..k.lat_deg.len())
        .map(|j| Band {
            lat_deg: k.lat_deg[j],
            cloud_cover: k.cover[j].max(deck),
            precip_m_yr: k.precip_m_yr[j],
            wind_m_s: k.circulation.prevailing_wind(k.lat_deg[j]),
        })
        .collect();
    let cover: Vec<f64> = bands.iter().map(|b| b.cloud_cover).collect();
    let condensate = if deck > 0.0 {
        deck_substance(s, c).unwrap_or_default()
    } else {
        k.condensate.clone()
    };
    ClimateAverages {
        regime: k.circulation.regime.clone(),
        cloud_cover_mean: k.mean_of(&cover),
        precip_mean_m_yr: k.mean_of(&k.precip_m_yr),
        bands,
        condensate,
        rain_cells: wet_maxima(&k.precip_m_yr),
        surface_sun_fraction: surface_sun_fraction(s, c),
    }
}

/// Wet maxima from pole to equator in the northern half, at least one.
pub fn wet_maxima(p: &[f64]) -> u32 {
    let n = p.len();
    let north = &p[n / 2..];
    let mut k = 0;
    for j in 0..north.len() {
        let l = if j > 0 { north[j - 1] } else { f64::MIN };
        let r = if j + 1 < north.len() {
            north[j + 1]
        } else {
            f64::MIN
        };
        if north[j] > 0.0 && north[j] > l && north[j] >= r {
            k += 1;
        }
    }
    k.max(1)
}

/// Near-surface eastward wind at a latitude: the one climate's prevailing
/// wind (easterly trades, westerlies, reversed on a backward spin).
pub fn zonal_wind(_s: &WeatherSettings, circ: &Circulation, lat: f64) -> f64 {
    circ.prevailing_wind(lat)
}

/// The wind that steers a storm: the free air above the surface layer (the
/// circulation's pattern wind, before surface drag slows it). EW0: this
/// replaces the surface wind times 2.5, which only undid the old 0.4.
pub fn steering_wind(circ: &Circulation, lat: f64) -> f64 {
    circ.pattern_wind(lat)
}

fn deck_rule<'a>(
    s: &'a WeatherSettings,
    c: &Conditions,
) -> Option<&'a crate::settings::Photochemical> {
    s.photochemical
        .iter()
        .find(|p| p.cloud_type == "deck" && p.holds(c))
}

/// Cover of a world-wide chemical deck (Venus's sulphuric acid), or 0.
pub fn deck_cover(s: &WeatherSettings, c: &Conditions) -> f64 {
    deck_rule(s, c).map(|p| p.cover).unwrap_or(0.0)
}

pub fn deck_substance(s: &WeatherSettings, c: &Conditions) -> Option<String> {
    deck_rule(s, c).map(|p| p.makes.clone())
}
