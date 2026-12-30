//! The ground under a landing ship, for what its jet does there (LB1): the
//! world's own gravity and air, and the place's own grains, loose depth and
//! sand threshold, less what was dug there already, and how damp its rain
//! leaves it.

use crate::survey::Kept;
use sse_core::sphere::from_lat_lon;
use sse_nav::blast::{Damp, Soil};
use sse_record::groundlay::Groundworks;
use sse_surface::ground::GroundWorld;
use sse_surface::landforms::Reader;

/// None where there is no open ground: a liquid, or a world with none.
/// `air` is its density and pressure at the ground.
pub(crate) fn soil(
    sv: &Kept,
    works: &Groundworks,
    lat_deg: f64,
    lon_deg: f64,
    air: (f64, f64),
) -> Option<Soil> {
    let gs = sse_surface::ground::settings();
    let world = GroundWorld::of_kept(sv.keyed(), &gs)?;
    let d = from_lat_lon(lat_deg, lon_deg);
    let (sample, band, c) = Reader::new(&world).at(d)?;
    if c.grain_m.is_nan() || c.grain_m <= 0.0 {
        return None;
    }
    let layers = sv.atlas.layers()?;
    let salt = &sv.settings.climate.saltation;
    let grain = sse_climate::saltation::grain_for(salt, band.t_k);
    let wind = (!world.airless)
        .then(|| sse_climate::saltation::at(salt, &layers.climate.world.climate, lat_deg, grain));
    let h = sample.height_m;
    // How much of what could dry up does, over the year: the share of its hold the ground keeps full (Budyko's bucket).
    let cs = &sv.settings.climate;
    let sheet = sse_physics::sheet_with("substances");
    let damp = world.liquid.as_ref().and_then(|name| {
        let rain = layers
            .climate
            .rain_share(lat_deg.to_radians(), layers.wetness(d));
        let w = layers.climate.world.water_with(cs, lat_deg, h, rain);
        let share = (w.pet_m_s > 0.0).then(|| w.evap_m_s / w.pet_m_s)?;
        let tension_n_m = crate::sea::liquid(&sheet, cs, name, w.t_k)?.sigma;
        Some(Damp { share, tension_n_m })
    });
    Some(Soil {
        gravity_m_s2: world.gravity,
        air_pressure_pa: air.1,
        air_density_kg_m3: air.0,
        grain_m: c.grain_m,
        grain_density_kg_m3: grain.density_kg_m3,
        // What a dig took is gone, and what a fill laid is loose.
        loose_m: (c.loose_m + works.over(d, h) - h).max(0.0),
        threshold_m_s: wind.map(|w| w.fluid_u_star_m_s),
        sorted: c.transport,
        cohesion_n_m: salt.cohesion_n_m,
        repose_deg: gs.loose.repose_deg,
        damp,
    })
}
