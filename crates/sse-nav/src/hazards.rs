//! Hazards along a course and its difficulty with reasons.
//!
//! Radiation: cruise dose from galactic cosmic rays scaled by days and extra
//! shielding (Guo et al. 2015, https://arxiv.org/abs/1503.06631:
//! 1.75 mSv/day measured in cruise to Mars); solar particle events by time
//! spent close to the star, scaled by (r / 1 au)⁻² and luminosity; giants'
//! radiation belts on close passes. Heat: the star's flux L / 4πr². Gravity:
//! grazes and the star's pull against the thrust. Debris: time in belts.
//! Delays: one-way light time to the origin.

use crate::kepler::{norm, sub, V3};
use crate::{Difficulty, Hazard, NavBody, NavSettings, NavSystem, Ship, G0};
use sse_core::math as m;
use sse_core::quantity::consts::{AU, C, DAY};

/// One point along a course: universe time, time since departure, state.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Sample {
    pub t: f64,
    pub tau: f64,
    pub r: V3,
    pub v: V3,
}

pub struct Assessment {
    pub dose_msv: f64,
    pub spe_chance: f64,
    pub peak_flux_w_m2: f64,
    pub closest_star_m: f64,
    pub delay_home_s: f64,
    pub delay_max_s: f64,
    pub hazards: Vec<Hazard>,
    pub difficulty: Difficulty,
    pub why: Vec<String>,
}

#[allow(clippy::too_many_arguments)]
pub fn assess(
    s: &NavSettings,
    sys: &NavSystem,
    ship: &Ship,
    samples: &[Sample],
    from: Option<&NavBody>,
    to: Option<&NavBody>,
    peak_g: f64,
    dv: f64,
    burn_fraction: f64,
    straight: bool,
) -> Assessment {
    let rs = &s.radiation;
    let hz = &s.hazards;
    let mut hazards = vec![];
    let mut reasons: Vec<(String, String)> = vec![];
    let n = samples.len();
    let days = if n > 1 {
        (samples[n - 1].tau - samples[0].tau) / DAY
    } else {
        0.0
    };
    // Cosmic rays.
    let extra = (ship.shield_g_cm2 - rs.gcr_ref_shield_g_cm2).max(-rs.gcr_ref_shield_g_cm2);
    let gcr_rate = rs.gcr_msv_day * m::exp(-extra / rs.gcr_atten_g_cm2);
    let mut dose = gcr_rate * days;
    // Solar storms and heat, by distance from the star.
    let lum = sys.star_luminosity_lsun.max(1e-6);
    let mut spe_expect = 0.0;
    let mut spe_dose = 0.0;
    let mut peak_flux: f64 = 0.0;
    let mut closest = f64::INFINITY;
    let mut closest_at = 0.0;
    for w in samples.windows(2) {
        let dt = (w[1].tau - w[0].tau) / DAY;
        let r = 0.5 * (norm(w[0].r) + norm(w[1].r));
        let k = lum * (AU / r) * (AU / r);
        spe_expect += rs.spe_per_year_1au / 365.25 * k * dt;
        spe_dose += rs.spe_per_year_1au / 365.25
            * k
            * dt
            * rs.spe_msv_1au
            * k
            * m::exp(-extra / rs.gcr_atten_g_cm2);
    }
    for x in samples {
        let r = norm(x.r);
        let f = sys.starlight_w_m2(r);
        peak_flux = peak_flux.max(f);
        if r < closest {
            closest = r;
            closest_at = x.tau;
        }
    }
    let spe_chance = 1.0 - m::exp(-spe_expect);
    dose += spe_dose;
    // Belts, grazes, the star.
    let r_star = sys.star_radius_m();
    if closest < hz.star_radii * r_star {
        reasons.push((
            "star".into(),
            format!("passes {:.1} stellar radii from the star", closest / r_star),
        ));
        hazards.push(Hazard {
            kind: "star".into(),
            text: format!("passes {:.3} au from the star", closest / AU),
            at_s: Some(closest_at),
        });
    }
    let end_skip = (n / 16).max(1);
    // A moon's end is its planet's too: the ship means to come near it.
    let by =
        |e: Option<&NavBody>, b: &NavBody| e.is_some_and(|e| sys.planet_of(e).address == b.address);
    let one_planet = from
        .zip(to)
        .is_some_and(|(f, t)| sys.same_planet(f, t).is_some());
    for b in &sys.bodies {
        let mut best = (f64::INFINITY, 0.0);
        for (k, x) in samples.iter().enumerate() {
            let at_end = (by(from, b) && k < end_skip) || (by(to, b) && k + end_skip >= n);
            if at_end {
                continue;
            }
            let (rb, _) = sys.at(b, x.t);
            let d = norm(sub(x.r, rb));
            if d < best.0 {
                best = (d, x.tau);
            }
        }
        let ends = by(from, b) || by(to, b);
        // How far out of the world the ship starts or stops: a moon's distance, or its surface.
        let stands = [from, to]
            .into_iter()
            .flatten()
            .filter(|e| sys.planet_of(e).address == b.address)
            .map(|e| sys.as_moon(e).map_or(b.radius_m, |x| x.a_m))
            .fold(f64::INFINITY, f64::min);
        if best.0 < hz.graze_radii * b.radius_m && !ends {
            reasons.push((
                "graze".into(),
                format!("passes {:.0} km from {}", best.0 / 1000.0, b.name),
            ));
            hazards.push(Hazard {
                kind: "graze".into(),
                text: format!(
                    "passes {:.1} radii from {}: its pull bends the course, so it needs a correction",
                    best.0 / b.radius_m,
                    b.name
                ),
                at_s: Some(best.1),
            });
        }
        if let Some(prof) = &b.belts {
            // The field model's belts: integrate the dose along the course,
            // and at an end one radial crossing at escape speed.
            let mut sv = 0.0;
            let mut hours = 0.0;
            for w in samples.windows(2) {
                let (rb, _) = sys.at(b, w[0].t);
                let r = norm(sub(w[0].r, rb));
                let rate = prof.rate_sv_h(r, ship.shield_g_cm2);
                if rate > 0.0 {
                    let dt_h = (w[1].t - w[0].t).abs() / 3600.0;
                    sv += rate * dt_h;
                    hours += dt_h;
                }
            }
            // A trip that stays round this world has been followed through its belts above.
            if ends && !one_planet {
                let gm = GM_EARTH * b.mass_earth.max(1e-9);
                let n = 64;
                let (r0, r1) = (prof.inner_m.max(stands.min(prof.outer_m)), prof.outer_m);
                if r1 > r0 {
                    for k in 0..n {
                        let r = r0 * m::pow(r1 / r0, (k as f64 + 0.5) / n as f64);
                        let dr = r0
                            * (m::pow(r1 / r0, (k + 1) as f64 / n as f64)
                                - m::pow(r1 / r0, k as f64 / n as f64));
                        let v = m::sqrt(2.0 * gm / r).max(1.0);
                        let dt_h = dr / v / 3600.0;
                        sv += prof.rate_sv_h(r, ship.shield_g_cm2) * dt_h;
                        hours += dt_h;
                    }
                }
            }
            let d = sv * 1000.0;
            if hours > 0.0 && d > 0.0 {
                dose += d;
                if d >= rs.belt_reason_msv {
                    reasons.push((
                        "belts".into(),
                        format!("{:.0} mSv in {}'s radiation belts", d, b.name),
                    ));
                }
                hazards.push(Hazard {
                    kind: "belts".into(),
                    text: format!(
                        "about {:.1} hours in {}'s radiation belts, {} mSv behind this shielding ({})",
                        hours,
                        b.name,
                        if d < 1.0 { format!("{d:.2}") } else { format!("{d:.0}") },
                        prof.source
                    ),
                    at_s: Some(best.1),
                });
            }
            continue;
        }
        let reach = belt_reach_radii(b, rs);
        let belts = reach.is_some();
        let reach = reach.unwrap_or(0.0);
        // Seconds of a trip round this world that are spent inside their reach.
        let inside: f64 = samples
            .windows(2)
            .filter(|w| one_planet && norm(sub(w[0].r, sys.at(b, w[0].t).0)) < reach * b.radius_m)
            .map(|w| w[1].tau - w[0].tau)
            .sum();
        let in_belts = if one_planet && ends {
            inside > 0.0
        } else if ends {
            stands < reach * b.radius_m
        } else {
            best.0 < reach * b.radius_m
        };
        if belts && in_belts {
            // Rough time inside: the belt diameter at the local speed, or one
            // crossing at escape speed when the course starts or ends here.
            let hours = if one_planet && ends {
                inside / 3600.0
            } else if ends {
                let v_esc = m::sqrt(2.0 * GM_EARTH * b.mass_earth.max(1e-9) / b.radius_m.max(1.0));
                let way = if stands > b.radius_m {
                    reach * b.radius_m - stands
                } else {
                    reach * b.radius_m
                };
                way / v_esc.max(1.0) / 3600.0
            } else {
                let v = samples
                    .iter()
                    .map(|x| norm(x.v))
                    .fold(0.0_f64, f64::max)
                    .max(1.0);
                2.0 * reach * b.radius_m / v / 3600.0
            };
            let d = rs.belt_msv_hour
                * belt_strength(b, rs)
                * hours
                * m::exp(-extra / rs.gcr_atten_g_cm2);
            dose += d;
            // A brief crossing (Apollo's took about an hour) is noted but adds no difficulty.
            if d >= rs.belt_reason_msv {
                reasons.push((
                    "belts".into(),
                    format!("{:.0} mSv in {}'s radiation belts", d, b.name),
                ));
            }
            hazards.push(Hazard {
                kind: "belts".into(),
                text: format!(
                    "about {:.1} hours in {}'s radiation belts, {:.0} mSv behind this shielding",
                    hours, b.name, d
                ),
                at_s: Some(best.1),
            });
        }
    }
    // Debris belts.
    for belt in &sys.belts {
        let mut inside = 0.0;
        let mut first = None;
        for w in samples.windows(2) {
            let r = norm(w[0].r) / AU;
            let z = w[0].r[2].abs() / AU;
            if r >= belt.a_in_au && r <= belt.a_out_au && z < 0.2 * r {
                inside += w[1].tau - w[0].tau;
                first.get_or_insert(w[0].tau);
            }
        }
        if inside > 0.0 {
            reasons.push((
                "debris".into(),
                format!("{:.0} days in the {}", inside / DAY, belt.name),
            ));
            hazards.push(Hazard {
                kind: "debris".into(),
                text: format!(
                    "{:.0} days crossing the {} ({:.1} to {:.1} au): watch for debris",
                    inside / DAY,
                    belt.name,
                    belt.a_in_au,
                    belt.a_out_au
                ),
                at_s: first,
            });
        }
    }
    // The star's pull against the thrust on a straight course.
    let mut why = vec![];
    if straight {
        let a = ship.accel_m_s2().max(1e-9);
        let worst = samples
            .iter()
            .map(|x| {
                let r = norm(x.r);
                sys.mu() / (r * r) / a
            })
            .fold(0.0_f64, f64::max);
        if worst > hz.gravity_fraction {
            reasons.push((
                "gravity-ignored".into(),
                format!(
                    "the star's pull reaches {:.0}% of the thrust: the straight course is approximate",
                    worst * 100.0
                ),
            ));
        } else {
            why.push(format!(
                "the star's pull stays under {:.1}% of the thrust, so a straight course is close",
                worst * 100.0
            ));
        }
    }
    // Delays.
    let home = |t: f64| from.map(|b| sys.at(b, t).0);
    let mut delay_max: f64 = 0.0;
    let mut delay_home = 0.0;
    if let Some(first) = samples.first() {
        let origin0 = home(first.t).unwrap_or(first.r);
        for x in samples {
            let o = home(x.t).unwrap_or(origin0);
            let d = norm(sub(x.r, o)) / C;
            delay_max = delay_max.max(d);
            delay_home = d;
        }
    }
    // Fuel, g, dose, heat, length, burns.
    let usable = ship.usable_dv_m_s().max(1e-9);
    let used = dv / usable;
    if used > 0.9 {
        reasons.push((
            "fuel-tight".into(),
            format!("uses {:.0}% of the usable fuel", used * 100.0),
        ));
    } else if used > 0.6 {
        reasons.push((
            "fuel-close".into(),
            format!("uses {:.0}% of the usable fuel", used * 100.0),
        ));
    }
    if peak_g > ship.g_limit {
        reasons.push((
            "over-g".into(),
            format!("{:.1} g is over the crew's {:.1} g", peak_g, ship.g_limit),
        ));
    }
    let dl = s.difficulty.dose_limit_msv;
    if dose > 2.0 * dl {
        reasons.push((
            "dose-high".into(),
            format!("{:.0} mSv, over twice the trip limit of {:.0}", dose, dl),
        ));
    } else if dose > dl {
        reasons.push((
            "dose".into(),
            format!("{:.0} mSv, over the trip limit of {:.0}", dose, dl),
        ));
    }
    if peak_flux > ship.flux_limit_w_m2 {
        reasons.push((
            "heat".into(),
            format!(
                "{:.0} W/m² from the star, over the ship's {:.0}",
                peak_flux, ship.flux_limit_w_m2
            ),
        ));
        hazards.push(Hazard {
            kind: "heat".into(),
            text: format!(
                "peak sunlight {:.0} W/m² ({:.1} × Earth's)",
                peak_flux,
                peak_flux / sse_core::sheet::S_SUN
            ),
            at_s: Some(closest_at),
        });
    }
    let [long, very] = s.difficulty.long_trip_days;
    if days > very {
        reasons.push(("very-long-trip".into(), format!("{:.0} days", days)));
    } else if days > long {
        reasons.push(("long-trip".into(), format!("{:.0} days", days)));
    }
    if !straight && burn_fraction > hz.long_burn_fraction {
        reasons.push((
            "long-burns".into(),
            format!(
                "burns take {:.0}% of the trip at {:.2} g: finite-burn losses",
                burn_fraction * 100.0,
                peak_g
            ),
        ));
    }
    if spe_chance > 0.05 {
        hazards.push(Hazard {
            kind: "solar-storm".into(),
            text: format!(
                "{:.0}% chance of a large solar particle event on the way",
                spe_chance * 100.0
            ),
            at_s: None,
        });
    }
    let score: f64 = reasons
        .iter()
        .map(|(k, _)| s.difficulty.points.get(k).copied().unwrap_or(0.0))
        .sum();
    let label = s
        .difficulty
        .bands
        .iter()
        .rev()
        .find(|(min, _)| score >= *min)
        .map(|(_, l)| l.clone())
        .unwrap_or_else(|| "routine".into());
    let _ = G0;
    Assessment {
        dose_msv: dose,
        spe_chance,
        peak_flux_w_m2: peak_flux,
        closest_star_m: closest,
        delay_home_s: delay_home,
        delay_max_s: delay_max,
        hazards,
        difficulty: Difficulty {
            score,
            label,
            reasons: reasons
                .into_iter()
                .map(|(k, t)| format!("{k}: {t}"))
                .collect(),
        },
        why,
    }
}

/// How far a body's radiation belts reach, in its radii, or `None` when it
/// holds none. With a known dipole moment M the magnetopause stands where the
/// compressed dipole's pressure meets the wind's, (2B)²/2μ₀ = p with
/// B = μ₀M/4πr³ (the `sse.field.standoff_in_field` block with the wind's
/// pressure outside and no field; Earth about 10 radii); belts need
/// room above the body, so a standoff under `belt_min_standoff_radii` (Mercury
/// at about 1.5) holds none. With no moment known, the mass fallback applies.
/// MF0 stop-gap: MF7 computes belts with their sources, limits and sweepers.
pub fn belt_reach_radii(b: &NavBody, rs: &crate::RadiationSettings) -> Option<f64> {
    match b.magnetic_moment_a_m2 {
        Some(mom) if mom > 0.0 && b.radius_m > 0.0 => {
            let a = b.a_au.max(1e-3);
            let p = rs.wind_pressure_1au_pa / (a * a);
            let id = "sse.field.standoff_in_field";
            let nose = sse_physics::run(id, &[mom, 0.0, p]).unwrap_or_else(|e| panic!("{id}: {e}"));
            let standoff = nose[0] / b.radius_m;
            (standoff >= rs.belt_min_standoff_radii).then(|| standoff.min(rs.belt_radii))
        }
        Some(_) => None,
        None => (b.mass_earth >= rs.belt_min_mass_earth).then_some(rs.belt_radii),
    }
}

/// Earth's gravitational parameter, m³ s⁻² (IERS 2010).
const GM_EARTH: f64 = sse_core::sheet::GM_EARTH;

/// The belt dose rate relative to Jupiter's, read as the body's equatorial
/// surface field over Jupiter's (rough: the trapped flux a field can hold
/// grows with the field, Kennel and Petschek 1966). Bodies with no moment
/// known take Jupiter's rate. MF0 stop-gap until MF7's belts.
pub fn belt_strength(b: &NavBody, rs: &crate::RadiationSettings) -> f64 {
    const MU0_4PI: f64 = 1.0e-7;
    match b.magnetic_moment_a_m2 {
        Some(mom) if b.radius_m > 0.0 => {
            let r = b.radius_m;
            let gauss = MU0_4PI * mom / (r * r * r) * 1.0e4;
            gauss / rs.belt_ref_field_g
        }
        _ => 1.0,
    }
}
