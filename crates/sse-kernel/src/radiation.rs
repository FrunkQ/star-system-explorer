//! PQ10a: the energy a planet's trapped particles put into a moon's top
//! layer of ground (dirty ice and coloured frosts design 4.3, "radiation").
//! The field stage reads it (`sse_field`, plasma design PL2,
//! `FieldRead.moon_ground`): belt electrons and hot ions arriving on each
//! moon, globe and hemisphere means after a moon's own shield, and the cold
//! disc ions landing on its trailing face. The Solar System's planets keep
//! their measured fields, matched by name as the field op does; any other
//! planet is read from its own moment, radius, spin and the star's wind.
//! Hot ions stop within microns, so all their energy stays in the top layer;
//! of the electrons' energy, the share the layer keeps is the belt's own
//! spectrum put through its column (`sse_field::energy_bands`).

use sse_core::math as m;
use sse_core::quantity::consts::{AU, R_EARTH};

/// What a planet's field puts onto one moon's ground.
#[derive(Clone, Debug)]
pub(crate) struct BeltPower {
    /// Energy into the top layer, W/m², over the globe and over the
    /// hemispheres centred on the trailing and leading apex.
    pub layer_w_m2: f64,
    pub trailing_w_m2: f64,
    pub leading_w_m2: f64,
    /// Cold disc ions landing on the trailing hemisphere, kg m⁻² s⁻¹, and
    /// their mean mass, u (Io's sulphur onto Europa).
    pub cold_ions_trailing_kg_m2_s: f64,
    pub cold_ion_mass_u: f64,
    pub why: String,
}

impl BeltPower {
    /// The top layer's view of it (the survey sets `locked`).
    pub fn plasma(&self) -> sse_surface::top_layer::Plasma {
        sse_surface::top_layer::Plasma {
            trailing_w_m2: self.trailing_w_m2,
            leading_w_m2: self.leading_w_m2,
            cold_ions_kg_m2_s: self.cold_ions_trailing_kg_m2_s,
            cold_ion_mass_u: self.cold_ion_mass_u,
            locked: false,
        }
    }
}

/// The field's particles onto a moon, None when it circles no magnetised
/// planet or nothing reaches it.
pub(crate) fn belt_power_at(
    bodies: &[sse_surface::Body],
    envelopes: &[sse_surface::SurfaceEnvelope],
    b: &sse_surface::Body,
    host_name: Option<&str>,
    column_kg_m2: f64,
) -> Option<BeltPower> {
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
    let measured = sol_fields(set)
        .iter()
        .find(|f| f.name.eq_ignore_ascii_case(name));
    let sol = match measured {
        Some(f) => match f.read.moon_ground.iter().find(|g| near(g.distance_m)) {
            Some(g) => Some((
                f.read.belts.clone(),
                g.clone(),
                format!("{name}'s measured field"),
            )),
            // A moon outside the measured belts takes nothing from them (the
            // field's own rule, `moon_grounds`): no second field to work out.
            None if f
                .read
                .belts
                .as_ref()
                .is_none_or(|bl| d <= bl.inner_m || d >= bl.outer_m) =>
            {
                return None
            }
            None => None,
        },
        None => None,
    };
    let (belts, g, from) = match sol {
        Some(x) => x,
        None => {
            // Any other planet: from its own moment.
            let env = envelopes.get(hi)?;
            let moment = sse_surface::core::field_facts(env, host)?
                .iter()
                .find(|(k, _)| *k == "body.magnetic_moment")
                .map(|x| x.1)
                .filter(|m| *m > 0.0)?;
            let star_au = crate::adopt::star_distance_au(bodies, host)?;
            let wind =
                sse_physics::run("sse.light.stellar_wind", &[star_au.max(1e-3) * AU]).ok()?;
            // Every moon of the planet in one field, read once and kept
            // (each of its moons asks for it, and a world's record is asked
            // for often).
            let moons: Vec<sse_field::MoonOrbit> = bodies
                .iter()
                .filter(|x| x.address.parent().as_ref() == Some(&host.address))
                .filter_map(|x| {
                    let o = x.orbit.as_ref().filter(|o| o.a_au > 0.0)?;
                    Some(sse_field::MoonOrbit {
                        address: x.address.to_string(),
                        orbit_m: o.a_au * AU,
                        radius_m: x.radius_earth * R_EARTH,
                        gas_kg_s: 0.0,
                        ion_mass_u: 0.0,
                        surface_field_t: 0.0,
                    })
                })
                .collect();
            let moons_m: Vec<f64> = moons.iter().map(|x| x.orbit_m).collect();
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
                orbits_m: moons_m,
                magnetic_tilt_deg: 0.0,
                plasma_source_kg_s: 0.0,
                pedersen_conductance_s: 0.0,
                moons,
                spin_period_s: host.spin_hours.map(|h| h.abs() * 3600.0).unwrap_or(0.0),
                upper_air: None,
                rings_outer_m: 0.0,
                gm_m3_s2: env.gravity_m_s2 * m::pow(host.radius_earth * R_EARTH, 2.0),
                radial_diffusion_d0_per_s: 0.0,
                polarity: 0.0,
            };
            let r = field_of(&fb, set)?;
            let g = r.moon_ground.iter().find(|g| near(g.distance_m))?.clone();
            (
                r.belts.clone(),
                g,
                format!("{name}'s field ({moment:.2e} A m²), fed by the star's wind,"),
            )
        }
    };
    // The share of the electrons' energy the top layer keeps.
    let kept = belts
        .as_ref()
        .and_then(|bl| {
            let dose = bl.orbits.iter().find(|x| near(x.distance_m))?;
            let e = sse_field::energy_bands(
                bl,
                &set.belts,
                dose.distance_m,
                &[1.0, 1.0e5],
                column_kg_m2,
            );
            let (inc, kept): (f64, f64) = e.iter().fold((0.0, 0.0), |a, x| {
                (a.0 + x.incident_kev_cm2_s, a.1 + x.in_layer_kev_cm2_s)
            });
            (inc > 0.0).then(|| (kept / inc).clamp(0.0, 1.0))
        })
        .unwrap_or(0.0);
    let layer = |e: f64, i: f64| kept * e + i;
    let p = BeltPower {
        layer_w_m2: layer(g.electrons_w_m2, g.ions_w_m2),
        trailing_w_m2: layer(g.electrons_trailing_w_m2, g.ions_trailing_w_m2),
        leading_w_m2: layer(g.electrons_leading_w_m2, g.ions_leading_w_m2),
        cold_ions_trailing_kg_m2_s: g.cold_ions_trailing_kg_m2_s,
        cold_ion_mass_u: g.cold_ion_mass_u,
        why: String::new(),
    };
    if p.layer_w_m2 <= 0.0 && p.cold_ions_trailing_kg_m2_s <= 0.0 {
        return None;
    }
    let why = format!(
        "{from} puts {:.2e} W/m² into the top {column_kg_m2} kg/m² of ground: hot ions {:.2e}, belt electrons {:.2e} of the {:.2e} arriving; its trailing face takes {:.2e}, its leading face {:.2e}.",
        p.layer_w_m2, g.ions_w_m2, kept * g.electrons_w_m2, g.electrons_w_m2, p.trailing_w_m2, p.leading_w_m2
    );
    Some(BeltPower { why, ..p })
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

/// A planet's field read, kept for the session: the last few planets asked
/// about, oldest dumped. A field read is a pure function of the planet, so a
/// kept answer is the answer.
fn field_of(
    fb: &sse_field::Body,
    set: &sse_field::Settings,
) -> Option<std::sync::Arc<sse_field::FieldRead>> {
    type Kept = Vec<(String, std::sync::Arc<sse_field::FieldRead>)>;
    static KEPT: std::sync::Mutex<Kept> = std::sync::Mutex::new(Vec::new());
    const KEEP: usize = 16;
    let key = serde_json::to_string(fb).ok()?;
    if let Some(r) = KEPT
        .lock()
        .ok()?
        .iter()
        .find(|(k, _)| *k == key)
        .map(|x| x.1.clone())
    {
        return Some(r);
    }
    let r = std::sync::Arc::new(sse_field::read(fb, set).ok()?);
    let mut kept = KEPT.lock().ok()?;
    if !kept.iter().any(|(k, _)| *k == key) {
        if kept.len() >= KEEP {
            kept.remove(0);
        }
        kept.push((key, r.clone()));
    }
    Some(r)
}
