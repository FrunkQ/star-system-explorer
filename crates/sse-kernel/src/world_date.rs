//! A world at a date (TP11): the one answer to how much light falls on it, how
//! warm its ground is and what lies on it at another date of its star's life.
//! The card, the globe, the climate and the ground all read this; none of them
//! works any of it out. What is left of its sea, steam and air is not decided
//! here: the ageing model's accounts (`sse_time::worlds`) say, and this turns
//! what they hold into conditions.

use crate::adopt::{catalogued_gases, Worlds};
use crate::err;
use crate::protocol::Response;
use serde::{Deserialize, Serialize};
use sse_climate::{ClimateSettings, Conditions};
use sse_core::math as m;
use sse_surface::cover::{ClimateModel, Layers};
use sse_time::epoch::{Snapshot, SystemSpec};
use std::collections::BTreeMap;

/// The world at another date of its star's life, as far as anything on it
/// feels it. Every number comes from outside (the look ahead's star, orbits
/// and the worlds' accounts), so nothing about its past or future is kept.
#[derive(Clone, Copy, PartialEq, Debug)]
pub(crate) struct WorldDate {
    /// The star's light on the world then over now.
    pub starlight: f64,
    /// The share of its sea still there.
    pub sea_left: f64,
    /// The share of its air still there, steam not counted.
    pub air_left: f64,
    /// The weight of the steam overhead, Pa.
    pub steam_pa: f64,
}

impl WorldDate {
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
        let d = WorldDate {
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
    pub fn conditions(&self, now: &Conditions) -> Conditions {
        self.conditions_over(now, [0.0; 2])
    }

    /// The same for a world with heat of its own (a giant): what wells up
    /// from inside it now and then, W/m2.
    fn conditions_over(&self, now: &Conditions, [heat, heat_then]: [f64; 2]) -> Conditions {
        let mut c = now.clone();
        c.flux_w_m2 *= self.starlight;
        for x in &mut c.built {
            x.w_m2 *= self.starlight;
        }
        let bare = |flux, own| {
            if own > 0.0 {
                sse_physics::warmth::glow_k(flux, now.albedo, own)
            } else {
                sse_physics::warmth::bare_k(flux, now.albedo)
            }
        };
        let was = bare(now.flux_w_m2, heat);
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
            c.t_surface_k = bare(c.flux_w_m2, heat_then) * thinned;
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

    /// A surveyed world's climate at that date, by the same climate model.
    pub fn climate(&self, l: &Layers, cs: &ClimateSettings) -> ClimateModel {
        let c = self.conditions(&l.climate.world.climate.conditions);
        let mut out = l.climate.under(cs, &c, &l.air.gas);
        out.pressure_bar = self.lies_bar(&c);
        out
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

    /// All that lies on the ground then, steam and air, bar.
    fn lies_bar(&self, then: &Conditions) -> f64 {
        then.pressure_bar + self.steam_pa / 1.0e5
    }

    /// The date's air and warmth, for whoever draws it: all that lies on the
    /// ground, the steam in it, and each gas's share of that.
    pub fn said(&self, then: &Conditions) -> serde_json::Value {
        let all = self.lies_bar(then);
        let (dry, steam) = (then.pressure_bar, all - then.pressure_bar);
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

/// One world through a look ahead: a value a snapshot, in the snapshots'
/// order, for as long as the world is there (the lists end where its star
/// swallows it or lets it go). To five figures: it is read, not summed.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize, ts_rs::TS)]
#[ts(export)]
pub struct FateClimate {
    pub address: String,
    /// The star's light on it then over now.
    pub starlight: Vec<f64>,
    /// Its mean temperature at the ground (or at 1 bar), K.
    pub t_surface_k: Vec<f64>,
    /// All the air that lies on its ground, steam counted, bar.
    pub pressure_bar: Vec<f64>,
}

fn five_figures(x: f64) -> f64 {
    format!("{x:.4e}").parse().unwrap_or(x)
}

/// Every world of `w` through `run`: the one read of a look ahead's climates.
pub(crate) fn through(
    w: &Worlds,
    s: &sse_surface::SurfaceSettings,
    spec: &SystemSpec,
    run: &[Snapshot],
) -> Vec<FateClimate> {
    let Some(first) = run.first() else {
        return vec![];
    };
    let mut out = vec![];
    for b in &w.bodies {
        let address = b.address.to_string();
        let Some(orbiter) = spec
            .planets
            .iter()
            .position(|p| p.address == address || p.moons.contains(&address))
            .map(|i| &spec.planets[i].address)
        else {
            continue;
        };
        let light = |s: &Snapshot| {
            let p = s
                .planets
                .iter()
                .find(|p| p.address == *orbiter && !p.engulfed && !p.unbound)?;
            Some(sse_physics::warmth::starlight_w_m2(&[(
                s.star.luminosity * sse_physics::warmth::l_sun_w(),
                p.a_au * sse_physics::warmth::au_m(),
            )]))
        };
        let Some(today) = light(first).filter(|x| *x > 0.0) else {
            continue;
        };
        let now = conditions_now(w, s, b);
        let own = sse_surface::climate::own_heat_after(b, 0.0);
        let mut course = FateClimate {
            address: address.clone(),
            starlight: vec![],
            t_surface_k: vec![],
            pressure_bar: vec![],
        };
        for snap in run {
            let Some(then) = light(snap) else {
                break;
            };
            let held = snap.worlds.iter().find(|x| x.address == address);
            let d = WorldDate {
                starlight: then / today,
                sea_left: held.map_or(1.0, |x| x.sea_left),
                air_left: held.map_or(1.0, |x| x.air_left),
                steam_pa: held.map_or(0.0, |x| x.steam_pa),
            };
            let later_s = (snap.at_s - first.at_s) as f64;
            let heat = sse_surface::climate::own_heat_after(b, later_s);
            let c = d.conditions_over(&now, [own, heat]);
            course.starlight.push(five_figures(d.starlight));
            course.t_surface_k.push(five_figures(c.t_surface_k));
            course.pressure_bar.push(five_figures(d.lies_bar(&c)));
        }
        out.push(course);
    }
    out
}

/// The conditions a world has today, as its climate is worked out from.
fn conditions_now(
    w: &Worlds,
    s: &sse_surface::SurfaceSettings,
    b: &sse_surface::Body,
) -> Conditions {
    let extra = sse_climate::Extra {
        gases: catalogued_gases(w.facts.get(&b.address)),
        ..Default::default()
    };
    sse_surface::climate::conditions(s, b, &sse_surface::envelope(s, b), &extra).0
}
