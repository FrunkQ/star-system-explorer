//! A world's size from what it is made of, run through the blocks in force
//! (BE6e, a headline relation): one writing, `sse.interior.rocky_radius`
//! (Zeng, Sasselov and Jacobsen 2016, a water mantle after Zeng et al.
//! 2019), with each world's own core share and water share. Formation's
//! worlds, adopted worlds, placed worlds and world codes ask it here; world
//! codes ask it backwards ([`rocky_mass_earth`]).

/// Radius of a solid world, Earth radii: `mass_earth` Earth masses, a core
/// of `core_share` of its mass and water and ice `water_share` of it.
/// Outside the fit's 1 to 8 Earth masses it is an extrapolation. 0 when the
/// block cannot say.
pub fn rocky_radius_earth(mass_earth: f64, core_share: f64, water_share: f64) -> f64 {
    let k = |id: &str| crate::constant_or_base(id).unwrap_or(f64::NAN);
    let (m_e, r_e) = (k("M_earth"), k("R_earth_mean"));
    crate::run(
        "sse.interior.rocky_radius",
        &[mass_earth * m_e, core_share, water_share],
    )
    .ok()
    .and_then(|o| o.first().copied())
    .filter(|r| r.is_finite())
    .map_or(0.0, |r| r / r_e)
}

/// The likely radius of a world, Earth radii, when only its mass
/// (`mass_earth` Earth masses) is known: `sse.planet.radius_from_mass`
/// (Chen and Kipping 2017). 0 when the block cannot say.
pub fn radius_from_mass_earth(mass_earth: f64) -> f64 {
    let k = |id: &str| crate::constant_or_base(id).unwrap_or(f64::NAN);
    crate::run("sse.planet.radius_from_mass", &[mass_earth * k("M_earth")])
        .ok()
        .and_then(|o| o.first().copied())
        .filter(|r| r.is_finite())
        .map_or(0.0, |r| r / k("R_earth_equatorial"))
}

/// The mass, Earth masses, a solid world of `radius_earth` Earth radii has
/// with these shares: the same block asked backwards.
pub fn rocky_mass_earth(radius_earth: f64, core_share: f64, water_share: f64) -> f64 {
    crate::warmth::rising_to(radius_earth.max(1e-4), 1e-12, 1e6, |m| {
        rocky_radius_earth(m, core_share, water_share)
    })
    .unwrap_or(0.0)
}
