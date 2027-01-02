//! Air that ages (AG1 and AG2): the one sum of what a world's air and seas
//! hold and lose.
//!
//! A world's store ([`Held`]) keeps every gas apart, with its sea, its steam
//! and what has frozen out onto the ground. [`Sum::step`] takes it from one
//! date to the next:
//!
//! - **boil** and **rain**: where the world's own climate is not worked out,
//!   by the light beyond what a wet air can shed (`sse.climate.sea_boil_rate`);
//!   where it is, by the warmth its own gases give it ([`warm`]).
//! - **leak**: hydrogen, from steam or held as gas, lifted by the star's harsh
//!   light (`sse.atmosphere.energy_limited_loss`), as fast as it can climb
//!   (`sse.atmosphere.diffusion_limited_escape`); past that it drags the rest
//!   along (`sse.atmosphere.hydrogen_wind`).
//! - **escape**: the light hydrogen has no use for drives off the heavier air
//!   (`sse.atmosphere.light_driven_loss`).
//! - **strip**: the star's wind drags air off (`sse.atmosphere.wind_stripped`).
//!
//! Formation runs it from a world's birth to today, the look ahead from today
//! on. No world is asked what class it is: a gas envelope, a sky of steam and
//! a wisp of argon are the same store with other numbers in it. The star is
//! given as a [`Sky`], since formation and the look ahead each have their own.

mod bands;
mod gases;
pub mod high;
mod march;
mod rock;
mod warmth;

pub use gases::{by_mass, gases, shares, Gases, Mix, GASES, N};
pub use march::{
    boils_in, place_of, runaway_flux, Care, Held, Light, Moved, Sky, Step, Sum, World,
};
pub use warmth::{ground_k, steam_ground_k, warm, Ground, Warm, Water};

/// The longest wavelength counted as hard light, m: the end of the band
/// `sse.activity.xuv_share` was measured over, 1 to 1200 ångström (Ribas et
/// al. 2005), so a star's own glow is counted over the same one.
const HARD_LIGHT_M: f64 = 1.2e-7;

/// Hard light a star of temperature `teff_k` and surface gravity
/// `gravity_m_s2`, born with `born_msun` of the Sun's mass, sends, as a share
/// of all its light, `age_s` after its birth: its crown's, or its own glow
/// where that is more. A crown fades as its star's spin slows, slower on a
/// smaller star, whose outer layer churns more slowly.
pub fn hard_share(
    age_s: f64,
    born_msun: f64,
    teff_k: f64,
    gravity_m_s2: f64,
) -> Result<f64, String> {
    if !(teff_k > 0.0 && gravity_m_s2 > 0.0) {
        return Ok(0.0);
    }
    let own = sse_physics::run("sse.light.share_below", &[HARD_LIGHT_M, teff_k])?[0];
    // The crown's law starts a million years in.
    let youngest = 1.0e6 * sse_core::quantity::consts::JULIAN_YEAR;
    let m_sun = sse_physics::constant_or_shipped("M_sun").ok_or("no sheet row M_sun")?;
    // The churning time was measured from 0.09 to 1.36 Suns.
    let churns = |msun: f64| {
        let kg = msun.clamp(0.0901, 1.3599) * m_sun;
        sse_physics::run("sse.activity.convective_turnover_time", &[kg]).map(|v| v[0])
    };
    let sunlike = sse_physics::run(
        "sse.activity.age_as_the_sun",
        &[age_s.max(youngest), churns(born_msun)?, churns(1.0)?],
    )?[0];
    let share = sse_physics::run("sse.activity.xuv_share", &[sunlike, gravity_m_s2, own])?;
    Ok(share[0])
}

/// How cold the thin air above a world is, K, where hydrogen climbs through
/// it: a grey sky's top (`sse.weather.skin_temperature`), from the light the
/// world takes in, averaged over it. A world in the dark (behind a ringworld,
/// inside no star's reach) has the sky's own warmth and no less.
pub fn upper_air_k(absorbed_w_m2: f64) -> Result<f64, String> {
    let sky = sse_physics::constant_or_shipped("T_cmb").ok_or("no sheet row T_cmb")?;
    Ok(sse_physics::run("sse.weather.skin_temperature", &[absorbed_w_m2.max(0.0)])?[0].max(sky))
}

#[cfg(test)]
mod tests;
