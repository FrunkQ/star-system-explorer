//! Pulsating stars and the star's light now (XO19; exotic objects design
//! sections 15.2 to 15.5).
//!
//! A star pulsates when a layer inside it works as a heat valve. Which
//! valve, if any, is read off the star's own temperature, light and metal
//! content (`sse.star.pulse_strip`); the period comes from its mean density
//! (`sse.star.pulse_period`), so Leavitt's period-brightness law is a result
//! and never an input. How far it swings and the shape of its curve are
//! observed tables (`sse.star.pulse_size`, `sse.star.pulse_shape`); the star
//! at any instant is `sse.star.pulse_curve` at its phase. Phase is a formula
//! of the date, like an orbit: the fraction part of (time ÷ period + the
//! star's own offset from its key), formed exactly from the whole-second
//! date, so any date can be asked in any order on any device.
//!
//! Class names (delta Scuti, Cepheid, RR Lyrae, beta Cephei, slowly
//! pulsating B star) are labels read off the answer; nothing gates on them.
//!
//! `light_now` is the one place every reader asks for a star's light at a
//! date: the steady light times a list of modulators, each a formula of
//! time. Pulsation is one; the activity cycle is another (it moves X-rays
//! and spots, and the kernel does not yet move total light with it, which
//! the list says). Mean light over a beat is exactly the steady light.
use crate::{addr, Settings, Star};
use serde::{Deserialize, Serialize};
use sse_core::draw::{Draws, Stream};
use sse_core::math as m;
use sse_core::time::Instant;
use sse_core::Seed;

/// A number from the stack's data sheet inside a kernel call, so an edit
/// reaches the pulsation; the shipped sheet outside one (tests, tools).
fn unit(id: &str) -> f64 {
    static BASE: std::sync::OnceLock<sse_reference::Reference> = std::sync::OnceLock::new();
    sse_physics::constant(id).unwrap_or_else(|| {
        BASE.get_or_init(sse_reference::Reference::base)
            .constant(id)
            .unwrap_or(f64::NAN)
    })
}
#[allow(non_snake_case)]
fn L_SUN() -> f64 {
    unit("L_sun")
}
#[allow(non_snake_case)]
fn M_SUN() -> f64 {
    unit("M_sun")
}
#[allow(non_snake_case)]
fn DAY() -> f64 {
    unit("day")
}

/// The blocks this module runs, in order.
pub const BLOCKS: &[&str] = &[
    "sse.star.pulse_strip",
    "sse.star.pulse_period",
    "sse.star.pulse_slow_period",
    "sse.star.pulse_size",
    "sse.star.pulse_share",
    "sse.star.pulse_shape",
    "sse.star.pulse_curve",
];

/// Samples a beat is cut into to find the curve's peak.
const PEAK_SAMPLES: usize = 512;
/// Samples a beat is cut into to take out its mean light (exact for the
/// curve's harmonics, which stop at the fourteenth).
const MEAN_SAMPLES: usize = 64;
/// Samples of one beat for its swing in light and in the visible band.
const SWING_SAMPLES: usize = 128;
/// Most samples one ask returns.
pub const MAX_SAMPLES: usize = 4096;

fn run(id: &str, inputs: &[f64]) -> Result<Vec<f64>, String> {
    sse_physics::run(id, inputs)
}

/// A star as the light curve needs it: activity's star, plus its metal
/// content (the iron valve needs iron).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PulseStar {
    #[serde(flatten)]
    pub star: Star,
    /// Heavy elements by mass, Z.
    pub metallicity_z: f64,
}

/// One mode the star rings in.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Mode {
    /// 0 the basic in-and-out ringing, 1 the first overtone, 2 the second;
    /// for the slow B stars' sloshing, which has no such order, 0.
    pub order: u8,
    /// "radial" (in and out, from the density rule) or "gravity" (sloshing,
    /// from the observed table).
    pub kind: String,
    pub period_s: f64,
    /// Half the radius swing over the mean radius.
    pub radius_swing: f64,
    /// Half the temperature swing over the mean.
    pub temperature_swing: f64,
    /// The star's own offset, turns.
    pub phase_offset: f64,
    /// Fourier shape: second and third harmonic over the first, and their phases.
    pub r21: f64,
    pub r31: f64,
    pub phi21: f64,
    pub phi31: f64,
    /// Turns that put the temperature peak at phase 0, and its height.
    pub shift: f64,
    pub norm: f64,
    /// Turns from the smallest radius to the greatest heat (the block's lag,
    /// read back through the block): R/R̄ = 1 − δR cos 2π(φ + lag).
    pub lag: f64,
    /// This mode's mean of R²T⁴ over a beat, taken out so it gives out on
    /// average exactly the steady light.
    pub light_mean: f64,
    /// Greatest over least light in one beat of this mode alone.
    pub light_peak_to_peak: f64,
    /// Visible-band swing in one beat of this mode alone, magnitudes.
    pub visible_peak_to_peak_mag: f64,
}

/// Whether and how a star pulsates.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Pulsation {
    /// "helium", "iron" or "slow-iron"; none outside every domain.
    pub valve: Option<String>,
    /// A valve works here.
    pub in_strip: bool,
    /// And this star is one of the share seen to pulsate.
    pub pulsates: bool,
    /// A label read off the answer, never an input.
    pub label: Option<String>,
    /// Place across the helium strip, 0 at its cool edge, 1 at its hot edge.
    pub strip_place: Option<f64>,
    /// log10 of light over mass, in Suns: the knob for size and share.
    pub log_light_to_mass: f64,
    /// Share of stars here seen to pulsate.
    pub share: f64,
    pub modes: Vec<Mode>,
    /// The basic in-and-out period from the density rule, whatever the star
    /// does (the Sun's comes out at about an hour).
    pub density_period_s: f64,
    /// Greatest over least light (all modes at their greatest against all at
    /// their least: the most it can swing).
    pub light_peak_to_peak: f64,
    /// The same in the visible band, magnitudes.
    pub visible_peak_to_peak_mag: f64,
    pub why: Vec<String>,
    pub stand_ins: Vec<String>,
    pub blocks: Vec<String>,
}

/// The star at one date.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Now {
    pub at: Instant,
    pub at_s: f64,
    /// Over the steady values.
    pub light: f64,
    pub radius: f64,
    pub teff: f64,
    pub surface_speed_m_s: f64,
    pub luminosity_w: f64,
    pub radius_m: f64,
    pub teff_k: f64,
    /// Each mode's phase, turns (0 at its greatest heat).
    pub phases: Vec<f64>,
}

/// One thing that changes a star's light with time.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Modulator {
    pub name: String,
    /// Each period it beats on.
    pub periods_s: Vec<f64>,
    /// Greatest over least total light it causes (1: none).
    pub light_peak_to_peak: f64,
    /// Its factor on total light at the date read.
    pub light_now: f64,
    /// Greatest over least X-rays, where it moves them.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub xray_peak_to_peak: Option<f64>,
    pub why: String,
}

/// The star's light now: steady light times its modulators.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct LightNow {
    pub steady_luminosity_w: f64,
    pub luminosity_w: f64,
    pub factor: f64,
    pub modulators: Vec<Modulator>,
}

/// Is a valve working, which, and the modes the star rings in.
pub fn pulsation(seed: &Seed, s: &PulseStar) -> Result<Pulsation, String> {
    let st = &s.star;
    if !(st.mass_kg > 0.0 && st.radius_m > 0.0 && st.luminosity_w > 0.0 && st.teff_k > 0.0) {
        return Err(format!(
            "{}: mass, radius, power and temperature must be positive",
            st.address
        ));
    }
    if s.metallicity_z.is_nan() || s.metallicity_z < 0.0 {
        return Err(format!(
            "{}: metallicity_z must not be negative",
            st.address
        ));
    }
    let (mass, radius, lum, teff) = (st.mass_kg, st.radius_m, st.luminosity_w, st.teff_k);
    let strip = run("sse.star.pulse_strip", &[lum, teff, s.metallicity_z])?;
    let per = run("sse.star.pulse_period", &[mass, radius, lum])?;
    let size = run("sse.star.pulse_size", &[lum, mass])?;
    let share = run("sse.star.pulse_share", &[lum, mass])?;
    let x = m::log10((lum / L_SUN()) / (mass / M_SUN()));
    let d = Draws::new(
        *seed,
        addr(&st.address)?,
        Stream::new("star.pulse.v1").map_err(|e| e.0)?,
    );
    let valve = if strip[0] > 0.5 {
        Some("helium")
    } else if strip[1] > 0.5 {
        Some("iron")
    } else if strip[2] > 0.5 {
        Some("slow-iron")
    } else {
        None
    };
    let mut why = vec![];
    let mut stand_ins = vec![
        "how far a pulsating star swings and the shape of its curve come from observed tables (sse.star.pulse_size, sse.star.pulse_shape): only a non-linear gas simulation gives them".to_string(),
        "phase restarts from the star's key whenever its period changes (each evolution step); kept continuous only within one".to_string(),
    ];
    let p0 = per[0];
    let mut out = Pulsation {
        valve: valve.map(str::to_string),
        in_strip: valve.is_some(),
        pulsates: false,
        label: None,
        strip_place: (valve == Some("helium")).then_some(strip[3]),
        log_light_to_mass: x,
        share: 0.0,
        modes: vec![],
        density_period_s: p0,
        light_peak_to_peak: 1.0,
        visible_peak_to_peak_mag: 0.0,
        why: vec![],
        stand_ins: vec![],
        blocks: BLOCKS.iter().map(|b| b.to_string()).collect(),
    };
    let Some(v) = valve else {
        why.push(format!(
            "No heat valve works in a star at {:.0} K giving {} Suns' light{}, so it shines steadily. Were it to ring, its basic note would be {}.",
            teff,
            sig(lum / L_SUN()),
            if s.metallicity_z > 0.0 { format!(" with Z = {}", sig(s.metallicity_z)) } else { String::new() },
            span(p0)
        ));
        out.why = why;
        out.stand_ins = stand_ins;
        return Ok(out);
    };
    let (sh, dr, dt) = match v {
        "helium" => (share[0], size[0], size[1]),
        "iron" => (share[1], size[2], size[3]),
        _ => (share[2], size[4], size[5]),
    };
    out.share = sh;
    let pulsates = d.unit(0) < sh;
    out.pulsates = pulsates;
    why.push(match v {
        "helium" => format!(
            "At {:.0} K and {} Suns' light the star sits inside the helium strip ({:.0}% of the way from its cool edge to its hot edge): the layer where helium loses its second electron works as a heat valve and drives it in and out.",
            teff, sig(lum / L_SUN()), 100.0 * strip[3]
        ),
        "iron" => format!(
            "At {:.0} K and {} Suns' light, with metal content Z = {}, the iron-group atoms deep inside crowd the opacity and work as a heat valve: fast in-and-out ringing.",
            teff, sig(lum / L_SUN()), sig(s.metallicity_z)
        ),
        _ => format!(
            "At {:.0} K and {} Suns' light, with metal content Z = {}, the iron valve drives slow sloshing of the layers, held by buoyancy, not the density rule.",
            teff, sig(lum / L_SUN()), sig(s.metallicity_z)
        ),
    });
    if !pulsates {
        why.push(format!(
            "Only about {:.0}% of stars here are seen to pulsate, and this one is quiet (drawn from its own key, so it always answers the same).",
            100.0 * sh
        ));
        stand_ins.push("whether a star inside a domain visibly pulsates is a share drawn from its key (sse.star.pulse_share), because why some are quiet is not settled".into());
        out.why = why;
        out.stand_ins = stand_ins;
        return Ok(out);
    }
    // The modes: (order, kind, period, size share).
    let mut picks: Vec<(u8, &str, f64, f64)> = vec![];
    match v {
        "helium" => {
            let most = share[4].round().max(1.0) as u64;
            if most > 1 {
                // A gentle ringer: up to `most` radial modes at once, the
                // first the strongest, in an order drawn from its key.
                let n = 1 + d.below(1, most);
                const ORDERS: [[u8; 3]; 6] = [
                    [0, 1, 2],
                    [0, 2, 1],
                    [1, 0, 2],
                    [1, 2, 0],
                    [2, 0, 1],
                    [2, 1, 0],
                ];
                let ord = ORDERS[d.below(2, 6) as usize];
                for (i, &k) in ord.iter().take(n as usize).enumerate() {
                    let a = if i == 0 {
                        1.0
                    } else {
                        d.uniform(5 + i as u64, 0.2, 0.8)
                    };
                    picks.push((k, "radial", per[k as usize], a));
                }
                stand_ins.push("a gentle ringer sums up to three radial modes with sizes drawn from its key; real delta Scuti stars ring in many more, most of them not radial".into());
            } else {
                let k = u8::from(d.unit(3) < share[3]);
                picks.push((k, "radial", per[k as usize], 1.0));
            }
        }
        "iron" => picks.push((0, "radial", p0, 1.0)),
        _ => {
            let p = run("sse.star.pulse_slow_period", &[d.unit(4)])?[0];
            picks.push((0, "gravity", p, 1.0));
            stand_ins.push("a slowly pulsating B star's period is drawn by its key across the observed half a day to three days (sse.star.pulse_slow_period); gravity-mode periods need the buoyancy profile near the core".into());
            stand_ins.push("its sloshing changes the star's light only; no pattern is drawn moving over its face".into());
        }
    }
    let band = sse_light::LightTable::base();
    let vis = band.band("visible").map(|b| (b.from_m, b.to_m));
    let (mut most, mut least, mut vmost, mut vleast) = (1.0, 1.0, 1.0, 1.0);
    for (i, (k, kind, p, a)) in picks.into_iter().enumerate() {
        let shape_k = if kind == "gravity" { 1.0 } else { f64::from(k) };
        let sh = run("sse.star.pulse_shape", &[p, lum, mass, shape_k])?;
        let mut mode = Mode {
            order: k,
            kind: kind.into(),
            period_s: p,
            radius_swing: dr * a,
            temperature_swing: dt * a,
            phase_offset: d.unit(10 + i as u64),
            r21: sh[0],
            r31: sh[1],
            phi21: sh[2],
            phi31: sh[3],
            shift: 0.0,
            norm: 1.0,
            lag: 0.0,
            light_mean: 1.0,
            light_peak_to_peak: 1.0,
            visible_peak_to_peak_mag: 0.0,
        };
        settle(&mut mode, radius)?;
        let (lmax, lmin, vmax, vmin) = swing(&mode, radius, teff, vis, &band)?;
        mode.light_peak_to_peak = lmax / lmin;
        mode.visible_peak_to_peak_mag = 2.5 * m::log10(vmax / vmin);
        most *= lmax;
        least *= lmin;
        vmost *= vmax;
        vleast *= vmin;
        out.modes.push(mode);
    }
    out.light_peak_to_peak = most / least;
    out.visible_peak_to_peak_mag = 2.5 * m::log10(vmost / vleast);
    let first = &out.modes[0];
    let label = label_of(v, x, mass, first.period_s);
    why.push(format!(
        "It rings {} every {}{}: {:.0}% in light ({:.2} magnitudes in visible light), from its own mean density by the density rule, the period and brightness law following from it.",
        match (first.kind.as_str(), first.order) {
            ("gravity", _) => "slowly",
            (_, 0) => "in its basic in-and-out mode",
            (_, 1) => "in its first overtone",
            _ => "in its second overtone",
        },
        span(first.period_s),
        if out.modes.len() > 1 {
            format!(", with {} more modes beside", out.modes.len() - 1)
        } else {
            String::new()
        },
        100.0 * (out.light_peak_to_peak - 1.0),
        out.visible_peak_to_peak_mag
    ));
    if v == "helium" && first.kind == "radial" {
        why.push("It is brightest a quarter beat after it is smallest, as it swells fastest through its middle size, and hotter and bluer when bright.".into());
    }
    out.label = Some(label.into());
    out.why = why;
    out.stand_ins = stand_ins;
    Ok(out)
}

/// The label read off the answer (words only).
fn label_of(valve: &str, x: f64, mass_kg: f64, period_s: f64) -> &'static str {
    match valve {
        "iron" => "beta Cephei",
        "slow-iron" => "slowly pulsating B star",
        _ if x < 1.5 => "delta Scuti",
        _ if mass_kg < 1.5 * M_SUN() && period_s < DAY() => "RR Lyrae",
        _ if mass_kg < 1.5 * M_SUN() => "Type II Cepheid",
        _ => "classical Cepheid",
    }
}

/// The block at one phase of one mode: (radius, temperature, raw light, surface speed).
fn curve(md: &Mode, ph: f64, radius_m: f64) -> Result<[f64; 4], String> {
    let r = run(
        "sse.star.pulse_curve",
        &[
            ph,
            md.radius_swing,
            md.temperature_swing,
            md.r21,
            md.r31,
            md.phi21,
            md.phi31,
            md.shift,
            md.norm,
            radius_m,
            md.period_s,
        ],
    )?;
    Ok([r[0], r[1], r[2], r[3]])
}

/// Find the shift and norm that put the temperature peak at phase 0 with
/// height 1 (sampling the curve block itself), then the beat's mean light.
fn settle(md: &mut Mode, radius_m: f64) -> Result<(), String> {
    let mut probe = md.clone();
    probe.radius_swing = 0.0;
    probe.temperature_swing = 1.0;
    probe.shift = 0.0;
    probe.norm = 1.0;
    let n = PEAK_SAMPLES;
    let mut s = Vec::with_capacity(n);
    for j in 0..n {
        s.push(curve(&probe, j as f64 / n as f64, radius_m)?[1] - 1.0);
    }
    let mut j = 0;
    for i in 1..n {
        if s[i] > s[j] {
            j = i;
        }
    }
    let (a, b, c) = (s[(j + n - 1) % n], s[j], s[(j + 1) % n]);
    let den = a - 2.0 * b + c;
    let off = if den < 0.0 { 0.5 * (a - c) / den } else { 0.0 };
    let peak = m::fmod((j as f64 + off) / n as f64 + 1.0, 1.0);
    probe.shift = peak;
    md.shift = peak;
    md.norm = curve(&probe, 0.0, radius_m)?[1] - 1.0;
    // The lag, read back through the block: with δR = 1, δT = 0, R = 1 m and
    // P = 2π s at phase 0, r = 1 − cos 2π·lag and v = sin 2π·lag.
    let mut unit = md.clone();
    unit.radius_swing = 1.0;
    unit.temperature_swing = 0.0;
    unit.period_s = m::TAU;
    let c = curve(&unit, 0.0, 1.0)?;
    md.lag = m::fmod(m::atan2(c[3], 1.0 - c[0]) / m::TAU + 1.0, 1.0);
    let mut sum = 0.0;
    for k in 0..MEAN_SAMPLES {
        sum += curve(md, k as f64 / MEAN_SAMPLES as f64, radius_m)?[2];
    }
    md.light_mean = sum / MEAN_SAMPLES as f64;
    Ok(())
}

/// One mode's greatest and least light, and in the visible band.
fn swing(
    md: &Mode,
    radius_m: f64,
    teff_k: f64,
    vis: Option<(f64, f64)>,
    table: &sse_light::LightTable,
) -> Result<(f64, f64, f64, f64), String> {
    let (mut lmax, mut lmin, mut vmax, mut vmin) = (0.0f64, f64::MAX, 0.0f64, f64::MAX);
    for k in 0..SWING_SAMPLES {
        let c = curve(md, k as f64 / SWING_SAMPLES as f64, radius_m)?;
        let l = c[2] / md.light_mean;
        let (r, t) = (c[0], m::pow(l / (c[0] * c[0]), 0.25));
        lmax = lmax.max(l);
        lmin = lmin.min(l);
        let v = match vis {
            Some((a, b)) => visible_power(radius_m * r, teff_k * t, a, b, table),
            None => l,
        };
        vmax = vmax.max(v);
        vmin = vmin.min(v);
    }
    Ok((lmax, lmin, vmax, vmin))
}

fn visible_power(radius_m: f64, teff_k: f64, a: f64, b: f64, table: &sse_light::LightTable) -> f64 {
    let p = sse_light::Part::Thermal {
        t_k: teff_k,
        area_m2: 4.0 * m::PI * radius_m * radius_m,
        emissivity: 1.0,
        cause: "photosphere".into(),
    };
    sse_light::part_power(&p, a, b, table)
}

/// A mode's phase at a date, turns in [0, 1).
pub fn phase_at(md: &Mode, t: Instant) -> f64 {
    let turned = t.angle_since(Instant::ORIGIN, m::TAU / md.period_s) / m::TAU;
    m::fmod(turned + m::fmod(md.phase_offset, 1.0) + 1.0, 1.0)
}

/// The star at a date: each mode at its phase, light the product of the
/// modes' (each over its own beat's mean), radius the product, temperature
/// from the two by Stefan-Boltzmann.
pub fn state_at(p: &Pulsation, s: &PulseStar, t: Instant) -> Result<Now, String> {
    let st = &s.star;
    let (mut l, mut r, mut v) = (1.0, 1.0, 0.0);
    let mut phases = vec![];
    for md in &p.modes {
        let ph = phase_at(md, t);
        let c = curve(md, ph, st.radius_m)?;
        r *= c[0];
        l *= c[2] / md.light_mean;
        v += c[3];
        phases.push(ph);
    }
    let te = m::pow(l / (r * r), 0.25);
    Ok(Now {
        at: t,
        at_s: t.since(Instant::ORIGIN),
        light: l,
        radius: r,
        teff: te,
        surface_speed_m_s: v,
        luminosity_w: st.luminosity_w * l,
        radius_m: st.radius_m * r,
        teff_k: st.teff_k * te,
        phases,
    })
}

/// The star's light at a date: its steady light times every modulator.
pub fn light_now(
    seed: &Seed,
    s: &PulseStar,
    p: &Pulsation,
    now: &Now,
    set: &Settings,
) -> Result<LightNow, String> {
    let mut mods = vec![Modulator {
        name: "pulsation".into(),
        periods_s: p.modes.iter().map(|md| md.period_s).collect(),
        light_peak_to_peak: p.light_peak_to_peak,
        light_now: now.light,
        xray_peak_to_peak: None,
        why: match (&p.label, p.pulsates) {
            (Some(l), true) => format!(
                "pulsation ({}, {} valve)",
                l,
                p.valve.as_deref().unwrap_or("")
            ),
            _ if p.in_strip => "pulsation: inside a domain but quiet".into(),
            _ => "pulsation: no valve works here".into(),
        },
    }];
    if let Ok(a) = crate::activity(seed, &s.star, set) {
        if let Some(c) = &a.cycle {
            let amp = set.cycle_amplitude;
            mods.push(Modulator {
                name: "activity-cycle".into(),
                periods_s: vec![c.period_s],
                light_peak_to_peak: 1.0,
                light_now: 1.0,
                xray_peak_to_peak: Some((1.0 + amp) / (1.0 - amp).max(1e-9)),
                why: format!(
                    "the activity cycle ({}) moves X-rays, flares and spots; the kernel does not yet move total light with it",
                    span(c.period_s)
                ),
            });
        }
    }
    let factor: f64 = mods.iter().map(|x| x.light_now).product();
    Ok(LightNow {
        steady_luminosity_w: s.star.luminosity_w,
        luminosity_w: s.star.luminosity_w * factor,
        factor,
        modulators: mods,
    })
}

fn sig(x: f64) -> String {
    if x >= 100.0 {
        format!("{:.0}", x)
    } else if x >= 1.0 {
        format!("{:.1}", x)
    } else {
        format!("{:.2e}", x)
    }
}

fn span(t: f64) -> String {
    if t < 2.0 * 3600.0 {
        format!("{:.0} minutes", t / 60.0)
    } else if t < 2.0 * DAY() {
        format!("{:.1} hours", t / 3600.0)
    } else {
        format!("{:.2} days", t / DAY())
    }
}
