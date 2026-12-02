//! PQ10a: the energy a planet's trapped electrons put into a moon's top
//! layer of ground (dirty ice and coloured frosts design 4.3, "radiation").
//! The belts are the field stage's (MF7 part 2, `sse_field`): the Solar
//! System's planets keep their measured fields, matched by name as the
//! field op does; any other planet is read from its own moment (MF2's core
//! history or a giant's dynamo), radius, spin and the star's wind at its
//! orbit. The power is the belt's spectrum at the moon's orbit put through
//! the top layer's column (`sse_atoms::belts::layer_power`).

use sse_core::quantity::consts::{AU, R_EARTH};

/// Electron power into a moon's top `column_kg_m2` of ground, W/m² over its
/// whole surface, with one plain sentence on where it came from; None when
/// it circles no magnetised planet inside its belts.
pub(crate) fn belt_power_at(
    bodies: &[sse_surface::Body],
    envelopes: &[sse_surface::SurfaceEnvelope],
    b: &sse_surface::Body,
    host_name: Option<&str>,
    column_kg_m2: f64,
) -> Option<(f64, String)> {
    let o = b
        .orbit
        .as_ref()
        .filter(|o| o.host_msun < sse_surface::weathering::STAR_MSUN && o.a_au > 0.0)?;
    let d = o.a_au * AU;
    let up = b.address.parent()?;
    let hi = bodies.iter().position(|x| x.address == up)?;
    let host = &bodies[hi];
    let set = settings();
    let near = |x: f64| (x - d).abs() <= 0.02 * d;
    let name = host_name.unwrap_or(&host.label);
    // The Solar System's measured fields (the field op's fixture), by name,
    // when the moon is one of the measured planet's moons (its orbit there).
    if let Some((belts, dose)) = sol_fields(set)
        .iter()
        .filter(|f| f.name.eq_ignore_ascii_case(name))
        .filter_map(|f| f.read.belts.as_ref())
        .find_map(|bl| {
            bl.orbits
                .iter()
                .find(|x| near(x.distance_m))
                .map(|x| (bl, x))
        })
    {
        let w = belts.layer_power_w_m2(dose, column_kg_m2);
        return (w > 0.0).then(|| {
            (
                w,
                format!(
                    "{name}'s measured field holds electron belts; at this orbit they put {w:.2e} W/m² into the top {column_kg_m2} kg/m² of ground."
                ),
            )
        });
    }
    // Any other planet: from its own moment.
    let env = envelopes.get(hi)?;
    let moment = sse_surface::core::field_facts(env, host)?
        .iter()
        .find(|(k, _)| *k == "body.magnetic_moment")
        .map(|x| x.1)
        .filter(|m| *m > 0.0)?;
    let star_au = crate::adopt::star_distance_au(bodies, host)?;
    let wind = sse_physics::run("sse.light.stellar_wind", &[star_au.max(1e-3) * AU]).ok()?;
    let fb = sse_field::Body {
        address: host.address.to_string(),
        radius_m: host.radius_earth * R_EARTH,
        moment_a_m2: moment,
        air: None,
        wind: sse_field::Wind {
            density_kg_m3: wind[0],
            speed_m_s: wind[1],
            bz_t: 0.0,
        },
        host: None,
        layers: vec![],
        surface_gravity_m_s2: env.gravity_m_s2,
        free_space_dose_msv_day: None,
        orbits_m: vec![d],
        magnetic_tilt_deg: 0.0,
        plasma_source_kg_s: 0.0,
        pedersen_conductance_s: 0.0,
        moons: vec![],
        spin_period_s: host.spin_hours.map(|h| h.abs() * 3600.0).unwrap_or(0.0),
        upper_air: None,
        rings_outer_m: 0.0,
    };
    let r = sse_field::read(&fb, set).ok()?;
    let belts = r.belts.as_ref()?;
    let dose = belts.orbits.first()?;
    let w = belts.layer_power_w_m2(dose, column_kg_m2);
    (w > 0.0).then(|| {
        (
            w,
            format!(
                "{name}'s field ({moment:.2e} A m²) holds electron belts fed by the star's wind; at this orbit they put {w:.2e} W/m² into the top {column_kg_m2} kg/m² of ground."
            ),
        )
    })
}

/// The field settings with the electron's constants from the shipped sheet.
fn settings() -> &'static sse_field::Settings {
    static ONCE: std::sync::OnceLock<sse_field::Settings> = std::sync::OnceLock::new();
    ONCE.get_or_init(|| crate::systems::field_settings(&sse_reference::Reference::base()))
}

/// The Solar System's measured fields, read once.
fn sol_fields(set: &sse_field::Settings) -> &'static [sse_field::SolField] {
    static ONCE: std::sync::OnceLock<Vec<sse_field::SolField>> = std::sync::OnceLock::new();
    ONCE.get_or_init(|| {
        sse_reference::Reference::base()
            .constant("m_p")
            .and_then(|mp| sse_field::solar_system(set, mp).ok())
            .unwrap_or_default()
    })
}
