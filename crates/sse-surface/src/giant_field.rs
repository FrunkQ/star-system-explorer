//! MF2 part 2: a giant's own field. A giant has no iron core to stir; its
//! dynamo is the deep hydrogen that conducts once squeezed hard enough. The
//! same ledger runs on it as on a rocky core (Make: flow outruns the leak;
//! strength from the power through the dynamo's top), with the layer found
//! by walking down the giant's pressure until its fluid conducts like a
//! metal:
//!
//! - pressure inside: an n = 1 polytrope (Hubbard 1984), P = K ρ², with
//!   ρ = ρc sin ξ / ξ, ξ = π r / R, K = 2 G R² / π, ρc = π M / (4 R³);
//! - conductivity at that pressure: the sheet's `giant-envelope`
//!   `sigma_elec_profile` (French et al. 2012, along Jupiter's adiabat),
//!   interpolated in log σ against log P;
//! - the dynamo's top: where σ first reaches the sheet's `metallic_from`;
//! - power: the giant's own cooling light (formation's `self_light`), the
//!   whole of it passing through the dynamo's top;
//! - field: Christensen (2010) as for a core, onset from Rm, spin from
//!   the Rossby factor, the surface dipole as for a core.
//!
//! An ice giant runs the same sums; that the conducting fluid there is
//! ionic water, not hydrogen, is in the fudge register.

use crate::{Body, Climate};
use sse_core::math as m;
use sse_reference::Reference;
use std::sync::OnceLock;

/// The shipped sheet, read once.
fn sheet() -> &'static Reference {
    static S: OnceLock<Reference> = OnceLock::new();
    S.get_or_init(Reference::base)
}

fn num(v: Option<&serde_json::Value>) -> Option<f64> {
    let v = v?;
    v.as_f64().or_else(|| v.get("v").and_then(|x| x.as_f64()))
}

/// GH1: the heat welling up from inside a giant `t_gyr` after it formed,
/// W/m² over its sphere; 0 for a world without a deep envelope. A measured
/// figure (`Body::own_heat_w_m2`, today's) is carried to other dates by the
/// cooling law's shape, the mass cancelling; otherwise the cooling law
/// itself at the giant's mass, age and radius (`sse.light.giant_cooling`,
/// Burrows et al. 2001 eq. 1). The law covers late cooling only: a young
/// brown dwarf's deuterium burning is not in it.
pub fn own_heat_w_m2(b: &Body, t_gyr: f64) -> f64 {
    if !b.deep_envelope {
        return 0.0;
    }
    let k = |id: &str| sse_physics::constant_or_shipped(id).unwrap_or(f64::NAN);
    let mass = b.mass_earth * k("M_earth");
    let r = b.radius_earth * k("R_earth_equatorial");
    let gyr_s = 1.0e9 * k("yr_julian");
    // Below formation's envelope mass a thin envelope holds no heat of its
    // own worth the name: its world's heat leaks out as heat flow.
    let msun = mass / k("M_sun");
    if msun.is_nan() || msun < sse_formation::body::ENVELOPE_MIN_MSUN || r.is_nan() || r <= 0.0 {
        return 0.0;
    }
    let flux = |gyr: f64| {
        sse_physics::run("sse.light.giant_cooling", &[mass, gyr.max(0.0) * gyr_s, r])
            .ok()
            .map(|v| v[1])
            .filter(|f| f.is_finite() && *f >= 0.0)
    };
    match b.own_heat_w_m2.filter(|q| q.is_finite() && *q >= 0.0) {
        Some(q) => match (flux(t_gyr), flux(b.age_gyr)) {
            (Some(then), Some(now)) if now > 0.0 => q * then / now,
            _ => q,
        },
        None => flux(t_gyr).unwrap_or(0.0),
    }
}

/// GH1: the temperature `b` glows at `t_gyr` after it formed
/// (`sse_physics::warmth`): its starlight through the light door, its bare
/// temperature from the block in force, with its own heat when `heat`. None
/// when it does not glow.
pub fn glow_k(b: &Body, albedo: f64, t_gyr: f64, heat: bool) -> Option<f64> {
    let s = crate::starlight::starlight_w_m2(b, t_gyr).unwrap_or(0.0);
    let f = if heat { own_heat_w_m2(b, t_gyr) } else { 0.0 };
    Some(sse_physics::warmth::glow_k(s, albedo, f)).filter(|t| t.is_finite() && *t > 0.0)
}

/// GH1: a temperature worked out from starlight alone (`t_k`), warmed by
/// the giant's own heat at `t_gyr`: scaled by how much warmer its own heat
/// makes it glow, the shape of its air held (fudge LAB-1). A world with no
/// own heat keeps `t_k`.
pub fn warmed_k(b: &Body, albedo: f64, t_gyr: f64, t_k: f64) -> f64 {
    if own_heat_w_m2(b, t_gyr) <= 0.0 {
        return t_k;
    }
    match (
        glow_k(b, albedo, t_gyr, true),
        glow_k(b, albedo, t_gyr, false),
    ) {
        (Some(h), Some(c)) => t_k * h / c,
        (Some(h), None) => t_k.max(h),
        _ => t_k,
    }
}

/// Liquid core alloy's conductivity at the core-mantle boundary, S/m (the
/// sheet's `earth-core-liquid`, Pozzo et al. 2012).
pub fn core_sigma() -> Option<f64> {
    num(sheet()
        .row("mixtures", "earth-core-liquid")?
        .get("sigma_elec"))
}

/// The deep hydrogen's conductivity against pressure, (P Pa, σ S/m) rising
/// in pressure, and the conductivity from which it counts as a metal.
fn profile() -> Option<(Vec<(f64, f64)>, f64)> {
    let row = sheet().row("mixtures", "giant-envelope")?;
    let p = row.get("sigma_elec_profile")?;
    let cols: Vec<&str> = p
        .get("columns")?
        .as_array()?
        .iter()
        .filter_map(|c| c.as_str())
        .collect();
    let ip = cols.iter().position(|c| *c == "p_pa")?;
    let is = cols.iter().position(|c| *c == "sigma_elec")?;
    let mut rows: Vec<(f64, f64)> = p
        .get("rows")?
        .as_array()?
        .iter()
        .filter_map(|r| Some((r.get(ip)?.as_f64()?, r.get(is)?.as_f64()?)))
        .filter(|(p, s)| *p > 0.0 && *s > 0.0)
        .collect();
    rows.sort_by(|a, b| a.0.total_cmp(&b.0));
    let metal = num(row.get("metallic_from").and_then(|x| x.get("sigma_elec")))?;
    (rows.len() >= 2).then_some((rows, metal))
}

/// σ at pressure `p`: log-log between the profile's rows, held at the ends.
fn sigma_at(rows: &[(f64, f64)], p: f64) -> f64 {
    if p <= rows[0].0 {
        // Above the profile's top the fluid is molecular: σ falls on with
        // the first segment's slope.
        let (p0, s0) = rows[0];
        let (p1, s1) = rows[1];
        let k = (m::ln(s1) - m::ln(s0)) / (m::ln(p1) - m::ln(p0));
        return if p <= 0.0 {
            0.0
        } else {
            s0 * m::exp(k * (m::ln(p) - m::ln(p0)))
        };
    }
    for w in rows.windows(2) {
        let ((p0, s0), (p1, s1)) = (w[0], w[1]);
        if p <= p1 {
            let f = (m::ln(p) - m::ln(p0)) / (m::ln(p1) - m::ln(p0));
            return m::exp(m::ln(s0) + f * (m::ln(s1) - m::ln(s0)));
        }
    }
    rows[rows.len() - 1].1
}

/// Settings for a giant's dynamo.
#[derive(Clone, PartialEq, Debug)]
pub struct GiantDynamo {
    /// Thermal expansivity and specific heat of the deep fluid (French et
    /// al. 2012's adiabat near a megabar: about 1e-5 per K and 1.4e4 J/kg/K).
    pub alpha: f64,
    pub cp: f64,
    /// Steps of the walk down from the cloud tops.
    pub steps: u32,
    /// The host star's metal share where the world gives none (for its
    /// cooling track).
    pub z_default: f64,
}

impl Default for GiantDynamo {
    fn default() -> Self {
        GiantDynamo {
            alpha: 1.0e-5,
            cp: 1.4e4,
            steps: 400,
            z_default: sse_formation::hurley::Z_SUN,
        }
    }
}

/// What the walk and the ledger found.
#[derive(Clone, PartialEq, Debug)]
pub struct GiantField {
    pub dynamo_top_m: f64,
    pub density: f64,
    pub flux_w_m2: f64,
    pub sigma_mid: f64,
    pub flow_m_s: f64,
    pub rm: f64,
    pub onset: f64,
    pub spin_factor: f64,
    /// rms field inside the dynamo, T.
    pub field_t: f64,
}

/// A giant's dynamo, or None when the body is not a giant or the sheet has
/// no profile.
pub fn giant_field(b: &Body, s: &crate::SurfaceSettings, g: &GiantDynamo) -> Option<GiantField> {
    if !b.deep_envelope {
        return None;
    }
    let (rows, metal) = profile()?;
    let gn = sse_core::constants::g();
    let mass = b.mass_earth * sse_core::sheet::M_EARTH;
    let r = b.radius_earth * sse_core::sheet::R_EARTH_EQUATORIAL;
    if mass <= 0.0 || r <= 0.0 {
        return None;
    }
    let rho_c = m::PI * mass / (4.0 * r * r * r);
    let k = 2.0 * gn * r * r / m::PI;
    let rho_at = |x: f64| {
        let xi = m::PI * x;
        if xi <= 0.0 {
            rho_c
        } else {
            rho_c * m::sin(xi) / xi
        }
    };
    let mut top = 0.0;
    for i in 0..=g.steps {
        let x = 1.0 - f64::from(i) / f64::from(g.steps);
        let rho = rho_at(x).max(0.0);
        if sigma_at(&rows, k * rho * rho) >= metal {
            top = x;
            break;
        }
    }
    let empty = GiantField {
        dynamo_top_m: 0.0,
        density: 0.0,
        flux_w_m2: 0.0,
        sigma_mid: 0.0,
        flow_m_s: 0.0,
        rm: 0.0,
        onset: 0.0,
        spin_factor: 0.0,
        field_t: 0.0,
    };
    if top <= 0.0 {
        return Some(empty);
    }
    let rt = top * r;
    // Mass inside the dynamo's top: 4π ρc (R/π)³ (sin ξ − ξ cos ξ).
    let xi = m::PI * top;
    let rp = r / m::PI;
    let m_in = 4.0 * m::PI * rho_c * rp * rp * rp * (m::sin(xi) - xi * m::cos(xi));
    let density = m_in / (4.0 / 3.0 * m::PI * rt * rt * rt);
    let z = match &b.climate {
        Climate::Star { z, .. } => *z,
        Climate::Fixed { then: Some(a), .. } => a.z,
        Climate::Fixed { then: None, .. } => g.z_default,
    };
    let fits = sse_formation::hurley::Fits::new(z);
    let msun = mass / sse_core::sheet::M_SUN;
    let light = sse_formation::body::self_light(
        &fits,
        msun,
        b.age_gyr * 1000.0,
        Some(r / sse_core::sheet::R_SUN),
    );
    let flux = light.luminosity_lsun * sse_core::sheet::L_SUN / (4.0 * m::PI * rt * rt);
    let g_top = gn * m_in / (rt * rt);
    let spin_s = b
        .spin_hours
        .map(|h| h.abs() * 3600.0)
        .filter(|x| *x > 0.0)
        .unwrap_or(s.core.spin_hours_default * 3600.0);
    let run = |id: &str, x: &[f64]| sse_physics::run(id, x).ok();
    let u = run(
        "sse.dynamo.flow_speed",
        &[flux, g_top, g.alpha, density, g.cp, spin_s, rt],
    )?[0];
    let rho_mid = rho_at(top / 2.0).max(0.0);
    let sigma_mid = sigma_at(&rows, k * rho_mid * rho_mid);
    let rm = run("sse.dynamo.reynolds", &[u, rt, sigma_mid])?[0];
    let onset = run("sse.dynamo.onset", &[rm])?[0];
    let spin_factor = run("sse.dynamo.rossby", &[spin_s, rt, u])?[1];
    let field_t = run("sse.magnetic.dynamo_field", &[density, flux])?[0] * onset * spin_factor;
    Some(GiantField {
        dynamo_top_m: rt,
        density,
        flux_w_m2: flux,
        sigma_mid,
        flow_m_s: u,
        rm,
        onset,
        spin_factor,
        field_t,
    })
}

/// The equatorial dipole field (T) at `r_m` from a dynamo of rms field
/// `rms_t` and outer radius `top_m`, and its moment (A m²): the
/// `sse.magnetic.surface_dipole` block.
pub(crate) fn surface_dipole(rms_t: f64, top_m: f64, r_m: f64) -> Option<(f64, f64)> {
    let v = sse_physics::run("sse.magnetic.surface_dipole", &[rms_t, top_m, r_m]).ok()?;
    Some((v[0], v[1]))
}

/// The giant's field facts, as `core::field_facts` gives a rocky world's.
pub fn field_facts(b: &Body) -> Option<Vec<(&'static str, f64)>> {
    let s = crate::settings();
    let gf = giant_field(b, &s, &GiantDynamo::default())?;
    let r = b.radius_earth * sse_core::sheet::R_EARTH_EQUATORIAL;
    let (b_eq, moment) = if gf.field_t > 0.0 && r > 0.0 {
        surface_dipole(gf.field_t, gf.dynamo_top_m, r)?
    } else {
        (0.0, 0.0)
    };
    Some(vec![
        ("magnetic.dynamo_field", gf.field_t),
        ("body.surface_magnetic_field", b_eq),
        ("body.magnetic_moment", moment),
        ("interior.dynamo_radius", gf.dynamo_top_m),
        ("interior.dynamo_shell_thickness", gf.dynamo_top_m),
        ("interior.dynamo_flow_speed", gf.flow_m_s),
        ("interior.magnetic_reynolds", gf.rm),
        ("interior.dynamo_onset", gf.onset),
    ])
}
