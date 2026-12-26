//! VG2: what grows at a place (golden shot plan, section 4). E6's cover
//! (`cover.rs`) read for the first time on a world's own ground: the
//! climate's water and warmth at the place's own height, inland distance and
//! rain shadow, the light the star gives it, and the slope soil can hold to.
//!
//! These are statistics: how closed the canopy is, how much of the ground is
//! covered, how tall it stands. Nothing here says where one plant stands.

use crate::cover::{Biome, Cover, CoverInput, CoverParams};
use serde::{Deserialize, Serialize};
use sse_climate::water::WaterSupply;
use sse_climate::{Climate, ClimateSettings};
use sse_core::sheet;

pub const LIVING_VERSION: &str = "living-v1";

/// Settings of the living cover that `cover.rs` does not hold
/// (`provides.other.life_living`).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct LivingParams {
    /// Slope, degrees, up to which soil and roots hold fully, and past which
    /// only bare rock is left.
    pub slope_full_deg: f64,
    pub slope_bare_deg: f64,
    /// Fire's rise with the air's oxygen (E3's ignition index).
    pub ignition_slope: f64,
    pub ignition_offset: f64,
    /// The hottest mean ground, K, on which leaves live.
    pub most_ground_k: f64,
    /// The least share of oxygen in the air in which a fire spreads.
    pub least_fire_o2: f64,
    #[serde(default)]
    pub sources: Vec<String>,
}

impl LivingParams {
    pub fn from_packs(stack: &[sse_pack::PackManifest]) -> Result<Self, String> {
        let v = stack
            .iter()
            .rev()
            .find_map(|p| p.provides.other.get("life_living"))
            .ok_or("no pack provides life_living")?;
        serde_json::to_value(v)
            .and_then(serde_json::from_value)
            .map_err(|e| format!("life_living: {e}"))
    }

    /// The air's readiness to burn, 1 at today's Earth's oxygen.
    pub fn ignition_rel(&self, o2: f64) -> f64 {
        let at = |x: f64| (self.ignition_slope * x - self.ignition_offset).max(0.0);
        at(o2) / at(0.2095)
    }

    /// Share of a slope that holds plants.
    pub fn held(&self, slope_deg: f64) -> f64 {
        let x = ((self.slope_bare_deg - slope_deg)
            / (self.slope_bare_deg - self.slope_full_deg).max(1.0e-9))
        .clamp(0.0, 1.0);
        x * x * (3.0 - 2.0 * x)
    }
}

/// One place, as its world's surface describes it.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Place<'a> {
    pub lat_deg: f64,
    /// Its season temperatures, K, one per season of the climate.
    pub temps_k: &'a [f64],
    /// Its rain over its latitude band's.
    pub rain_share: f64,
}

/// A world's living cover, ready to be read at places.
pub struct LivingWorld<'a> {
    pub cover: CoverParams,
    pub living: LivingParams,
    pub cs: &'a ClimateSettings,
    pub climate: &'a Climate,
    /// Share of the ground's light a light-feeder can use (400 to 700 nm).
    pub par_share: f64,
    to_ground: f64,
    ignition: f64,
}

impl<'a> LivingWorld<'a> {
    pub fn new(
        mut cover: CoverParams,
        living: LivingParams,
        cs: &'a ClimateSettings,
        climate: &'a Climate,
        par_share: f64,
    ) -> Self {
        let c = &climate.conditions;
        // The thresholds are water's; life in another liquid keeps the same
        // distances from that liquid's own freezing point.
        let shift = sse_climate::ebm::liquid(cs, c)
            .filter(|l| l.gas != "h2o")
            .map_or(0.0, |l| l.triple_k - sheet::T0C);
        cover.treeline_k += shift;
        cover.grow_base_k += shift;
        cover.fire_ref_k += shift;
        let ignition = living.ignition_rel(c.gases.get("o2").copied().unwrap_or(0.0));
        LivingWorld {
            to_ground: sse_climate::ebm::surface_sun_fraction(cs, c),
            cover,
            living,
            cs,
            climate,
            par_share,
            ignition,
        }
    }

    /// What E6's cover reads at a place, with its water.
    pub fn input(&self, p: &Place) -> (CoverInput, WaterSupply) {
        let w = sse_climate::water::water_from(
            self.cs,
            self.climate,
            p.lat_deg,
            p.temps_k,
            p.rain_share,
        );
        let light = self
            .climate
            .lerp(&self.climate.annual.absorbed_w_m2, p.lat_deg)
            .max(0.0)
            * self.to_ground;
        let x = CoverInput {
            t_k: w.t_k,
            t_cold_k: w.t_cold_k,
            t_warm_k: w.t_warm_k,
            pet_m_s: w.pet_m_s,
            evap_m_s: w.evap_m_s,
            ice_balance_m_s: w.ice_balance_m_s(),
            par_w_m2: light * self.par_share,
            gravity_m_s2: self.climate.conditions.gravity_m_s2,
            ignition_rel: self.ignition,
        };
        (x, w)
    }

    /// The cover at a place, bare where no liquid ever falls there.
    pub fn at(&self, p: &Place) -> (Cover, CoverInput) {
        let (x, w) = self.input(p);
        let mut c = self.cover.cover(&x, true);
        if w.freeze_k <= 0.0 || !w.falls() {
            c = Cover {
                alpha: 0.0,
                season: c.season,
                ..Cover::default()
            };
        }
        (c, x)
    }

    pub fn biome(&self, c: &Cover, x: &CoverInput) -> Biome {
        self.cover.biome(c, x)
    }

    /// The tallest canopy the climate feeds on level land at the sea's
    /// height, m.
    pub fn canopy_max_m(&self) -> f64 {
        let cl = self.climate;
        let mut best = 0.0f64;
        for lat in &cl.lat_deg {
            let temps: Vec<f64> = cl
                .seasons
                .iter()
                .map(|s| {
                    let v = if s.t_land_k.len() == cl.lat_deg.len() {
                        &s.t_land_k
                    } else {
                        &s.t_k
                    };
                    cl.lerp(v, *lat)
                })
                .collect();
            let (c, _) = self.at(&Place {
                lat_deg: *lat,
                temps_k: &temps,
                rain_share: 1.0,
            });
            best = best.max(c.canopy_m);
        }
        best
    }
}

/// Why the cover at a place is what it is, in plain sentences.
pub fn why(c: &Cover, x: &CoverInput, held: f64) -> Vec<String> {
    let mut out = vec![];
    if c.ice {
        return vec!["More snow falls than melts, so ice lies here all year.".into()];
    }
    if c.season <= 0.0 {
        return vec!["No season is warm enough to grow in.".into()];
    }
    out.push(format!(
        "{:.0}% of the year is warm enough to grow in; the ground gives up {:.0}% of the water the air could take.",
        100.0 * c.season,
        100.0 * c.alpha
    ));
    if c.woody_potential <= 0.01 {
        out.push(if c.alpha < 0.3 {
            "Too dry for tall plants.".into()
        } else {
            "Summers too cool for tall plants.".into()
        });
    } else {
        out.push(format!(
            "Tall plants could close {:.0}% of the sky; fire ({:.2} a year) leaves {:.0}%, {:.0} m tall.",
            100.0 * c.woody_potential,
            c.fires_a_year(),
            100.0 * c.closure,
            c.canopy_m
        ));
    }
    if held < 0.99 {
        out.push(format!(
            "So steep that soil holds on {:.0}% of it.",
            100.0 * held
        ));
    }
    if x.par_w_m2 <= 0.0 {
        out.push("No light reaches it.".into());
    }
    out
}
