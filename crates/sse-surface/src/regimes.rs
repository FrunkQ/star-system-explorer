//! S6: the other regimes' surface grammars (surface design sections 2.1 and 6).
//!
//! Each regime writes its own landforms, layered over the S0 regime sketch
//! the same way S4's craters are:
//! - ice shells: double ridges, bands and chaos terrain (Europa; Ganymede's
//!   older grooved bands);
//! - heat pipes: paterae and isolated block mountains (Io);
//! - episodic and plume lids: coronae, rift belts (chasmata), tessera
//!   plateaus, and dated global overturns (Venus);
//! - stagnant lids: contraction scarps from cooling, and rift systems beside
//!   the tallest S4 shield (Mercury, Mars);
//! - the hydrocarbon cycle: equatorial dune fields and polar lakes and seas,
//!   mostly in the north (Titan);
//! - carbon-rich worlds: tar seas (speculative, labelled);
//! - giants: a cloud deck with a jet count from the Rhines scale, winds,
//!   long-lived storms, cloud colour by temperature and cloud-top heights.
//!
//! Small bodies (lumpy shapes), ocean worlds (sea floor only) and lava worlds
//! (molten day side) are written by the S0 sketch itself; S6 checks them.
//!
//! Dates: on renewed surfaces (a regime with an S4 `resurface` entry) the
//! landforms are a steady state: their count is the density times
//! (1 − e^(−Z)), Z the integrated renewal, and each date is drawn so older
//! ones are thinned by later renewal, the same rule as S4's craters. So
//! Europa's ridges are all young and Ganymede's bands are old.
//!
//! Every landform is a smooth profile (C1, bounded curvature) across its
//! width, so the atlas band-limits it like a crater: it appears at a level
//! only when four samples cross its width.

use crate::impacts::{CraterField, Features};
use crate::laws::{ask_all, held, run};
use crate::profiles;
use crate::sketch::dot;
use crate::{SurfaceEnvelope, SurfaceSettings};
use serde::{Deserialize, Serialize};
use sse_core::draw::{Draws, Seed, Stream};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::sphere::{self, cross, unit};
use std::collections::BTreeMap;

pub const REGIMES_VERSION: &str = "surface-regimes-v1";

/// One kind of landform a regime writes: how many, how big, how tall.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct LandformRule {
    pub kind: String,
    /// Per million km² at full activity (or a covered area fraction when
    /// `cover_fraction` is set).
    #[serde(default)]
    pub per_mkm2: f64,
    #[serde(default)]
    pub cover_fraction: Option<f64>,
    /// Size range (diameter, or length for linear landforms), km, log-uniform.
    pub size_km: [f64; 2],
    /// Width over length for linear landforms (absent: round).
    #[serde(default)]
    pub width_ratio: Option<f64>,
    /// Height range, m (negative for depressions), log-uniform in magnitude.
    pub height_m: [f64; 2],
    /// Height scales with the world's radius against this (contraction), km.
    #[serde(default)]
    pub radius_ref_km: Option<f64>,
    /// Latitude band the landform sits in, degrees (|lat| from, to).
    #[serde(default)]
    pub lat_deg: Option<[f64; 2]>,
    /// Share placed in the northern hemisphere (0.5: no preference).
    #[serde(default = "half")]
    pub north_share: f64,
    #[serde(default)]
    pub cover: Option<String>,
    #[serde(default)]
    pub material: Option<String>,
    /// Activity follows heat flow as (q / q_ref)^3 at the date (renewal-weighted
    /// dates), or the world's cooling (contraction), or nothing (uniform).
    #[serde(default)]
    pub driver: String,
    pub source: String,
}

fn half() -> f64 {
    0.5
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct CloudSettings {
    /// Zonal jet speed scale, m/s: gas giants and ice giants (below
    /// `ice_giant_mass_earth`).
    pub wind_gas_m_s: f64,
    pub wind_ice_m_s: f64,
    /// Local eddy speed the Rhines scale reads, m/s (not the jet speed).
    pub eddy_gas_m_s: f64,
    pub eddy_ice_m_s: f64,
    pub ice_giant_mass_earth: f64,
    pub storms_per_jet: f64,
    /// Cloud chemistry by temperature: (below K, zone albedo, belt albedo).
    pub chemistry: Vec<(f64, f64, f64, String)>,
    pub mean_molar_kg: f64,
    pub source: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RegimeSettings {
    /// Landform rules by regime.
    pub landforms: BTreeMap<String, Vec<LandformRule>>,
    pub clouds: CloudSettings,
    /// Default rotation when a world's is not known, hours.
    pub rotation_hours_default: f64,
    pub max_per_kind: u32,
}

/// One landform: round (`axis` none) or a great-circle segment along `axis`.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Landform {
    pub id: String,
    pub kind: String,
    pub dir: [f64; 3],
    /// Unit tangent along a linear landform at its centre.
    #[serde(default)]
    pub axis: Option<[f64; 3]>,
    pub lat_deg: f64,
    pub lon_deg: f64,
    /// Diameter of a round landform, length of a linear one, km.
    pub size_km: f64,
    pub width_km: f64,
    /// A fault cliff (TX): how far from its face the ground stays bent, km.
    /// Its width is then its face's, top to foot, and its height the whole
    /// drop, half of it above the land around and half below.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bend_km: Option<f64>,
    pub height_m: f64,
    pub formed_myr: f64,
    #[serde(default)]
    pub cover: Option<String>,
    #[serde(default)]
    pub material: Option<String>,
    pub cause: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Storm {
    pub id: String,
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub size_km: f64,
    /// Brighter (+) or darker (−) than its band.
    pub albedo_shift: f64,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Jet {
    /// Latitude of the jet's centre, degrees.
    pub lat_deg: f64,
    pub wind_m_s: f64,
}

/// A giant's cloud deck: zones and belts between alternating jets.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct CloudDeck {
    pub rotation_hours: f64,
    pub wind_scale_m_s: f64,
    /// Prograde jets pole to pole: sqrt(a Ω / U) (the Rhines scale).
    pub jets: u32,
    pub band_edges_deg: Vec<f64>,
    /// Where the equator's own stream ends: the bands inside it and its latitude (`GiantBands::edge`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub band_edge: Option<(u32, f64)>,
    pub winds: Vec<Jet>,
    pub storms: Vec<Storm>,
    pub chemistry: String,
    pub zone_albedo: f64,
    pub belt_albedo: f64,
    pub scale_height_km: f64,
    pub cause: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Overturn {
    pub t_myr: f64,
    pub text: String,
}

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct RegimeSurface {
    pub address: String,
    pub regime: String,
    pub epoch_myr: f64,
    pub landforms: Vec<Landform>,
    pub overturns: Vec<Overturn>,
    pub clouds: Option<CloudDeck>,
    /// What the S0 sketch itself writes for this regime, or what is not modelled.
    pub notes: Vec<String>,
    pub speculative: bool,
}

/// What the regime grammars read beyond the envelope.
#[derive(Clone, Debug, Default)]
pub struct RegimeInputs<'a> {
    /// The world itself: its water and heat say when its crust cracks.
    pub body: Option<&'a crate::Body>,
    pub rotation_hours: Option<f64>,
    pub mass_earth: f64,
    /// S4's features: rifts open beside the tallest shield.
    pub impacts: Option<&'a Features>,
    /// S4's crater field: later craters garden away fossil landforms.
    pub craters: Option<&'a CraterField>,
}

fn log_uniform(lo: f64, hi: f64, u: f64) -> f64 {
    let (a, b) = (lo.abs().max(1e-12), hi.abs().max(1e-12));
    run("sse.chance.even_in_log", &[a, b, u])
}

struct Clock<'a> {
    spans: Vec<crate::laws::Span>,
    /// Heat flow between two dates.
    heat: sse_physics::Law,
    s: &'a SurfaceSettings,
    epoch: f64,
    t_from: f64,
    /// Integrated renewal at `CLOCK_STEPS` + 1 even dates from `t_from` to
    /// `epoch` (worked out once; every landform's date reads it).
    table: Vec<f64>,
}

/// Steps of the renewal integral from the surface's start to the epoch.
const CLOCK_STEPS: usize = 1024;

impl Clock<'_> {
    fn heat_at(&self, t: f64) -> f64 {
        crate::laws::heat_at(&self.heat, &self.spans, t)
    }

    fn regime_at(&self, t: f64) -> &str {
        self.spans
            .iter()
            .find(|x| t >= x.0 && t <= x.1)
            .or(self.spans.last())
            .map(|x| x.2.as_str())
            .unwrap_or("")
    }

    /// Renewal rate at t (S4's rule), per Myr.
    fn rate(&self, tt: f64) -> f64 {
        match self.s.impacts.resurface.get(self.regime_at(tt)) {
            Some(r) => {
                let q = self.heat_at(tt);
                let i = &self.s.impacts;
                run(
                    "sse.chance.renewals",
                    &[1.0, q, r.q_ref_w_m2, i.resurface_exponent, r.myr],
                )
            }
            None => 0.0,
        }
    }

    fn tabulate(&mut self) {
        let dt = (self.epoch - self.t_from).max(0.0) / CLOCK_STEPS as f64;
        let mut z = 0.0;
        let mut table = Vec::with_capacity(CLOCK_STEPS + 1);
        table.push(0.0);
        for k in 0..CLOCK_STEPS {
            z += dt * self.rate(self.t_from + (k as f64 + 0.5) * dt);
            table.push(z);
        }
        self.table = table;
    }

    /// Integrated renewal between two dates, any regime (for fossils).
    fn renewal_between(&self, a: f64, b: f64) -> f64 {
        if b <= a {
            return 0.0;
        }
        let steps = m::ceil((b - a) / 25.0).max(1.0) as u32;
        let dt = (b - a) / steps as f64;
        (0..steps)
            .map(|k| dt * self.rate(a + (k as f64 + 0.5) * dt))
            .sum()
    }

    /// Integrated renewal from the surface's start to the epoch.
    fn z_total(&self) -> f64 {
        self.table.last().copied().unwrap_or(0.0)
    }

    /// A date for a landform: renewal-weighted (steady state) when the regime
    /// renews its surface, else by the driver.
    fn date(&self, driver: &str, ztot: f64, u: f64) -> f64 {
        let (lo, hi) = (self.t_from, self.epoch);
        if ztot > 0.0 && (driver == "heat" || driver == "heat-now") {
            let spared = run("sse.chance.none_happen", &[ztot]);
            let target = run("sse.chance.survivor_time", &[ztot, spared, u]);
            // Invert the tabulated integral, linear within a step.
            let k = self
                .table
                .partition_point(|z| *z < target)
                .clamp(1, CLOCK_STEPS);
            let (za, zb) = (self.table[k - 1], self.table[k]);
            let f = if zb > za {
                ((target - za) / (zb - za)).clamp(0.0, 1.0)
            } else {
                0.5
            };
            let dt = (hi - lo) / CLOCK_STEPS as f64;
            return lo + dt * ((k - 1) as f64 + f);
        }
        lo + (hi - lo) * u
    }
}

/// One regime's landforms over the clock's span (its start to its end).
#[allow(clippy::too_many_arguments)]
fn grow(
    s: &SurfaceSettings,
    d: &Draws,
    clock: &Clock,
    regime: &str,
    epoch_now: f64,
    radius_km: f64,
    area_mkm2: f64,
    base_hi: u64,
    key_prefix: &str,
    fossil: bool,
    out: &mut Vec<Landform>,
) {
    let rs = &s.regime_features;
    let epoch = clock.epoch;
    let ztot = clock.z_total();
    let q_now = clock.heat_at(epoch);
    let q0 = clock.heat_at(clock.t_from);
    let rules = rs.landforms.get(regime).cloned().unwrap_or_default();
    for (ri, rule) in rules.iter().enumerate() {
        // A landform whose cover follows today's state (chaos over warm ice
        // now) is not left behind by a regime that has ended (HF4c.2).
        if fossil && rule.driver == "heat-now" {
            continue;
        }
        let base = base_hi | ((ri as u64 + 1) << 40);
        // How much of the landform the world holds now.
        let activity = match rule.driver.as_str() {
            "heat" if ztot > 0.0 => ask_all::<2>(&held("sse.chance.none_happen"), &[ztot])[1],
            "heat" | "heat-now" => {
                let r = s.impacts.resurface.get(regime);
                let q_ref = r.map(|x| x.q_ref_w_m2).unwrap_or(0.05);
                run("sse.landform.heat_activity", &[q_now, q_ref])
            }
            "cooling" => run("sse.landform.cooling_share", &[q0, q_now]),
            _ => 1.0,
        };
        if activity <= 0.0 {
            continue;
        }
        let r_scale = rule.radius_ref_km.map(|x| radius_km / x).unwrap_or(1.0);
        let band_area_frac = rule
            .lat_deg
            .map(|[a, b]| (m::sin(b.to_radians()) - m::sin(a.to_radians())).abs())
            .unwrap_or(1.0);
        // Mean of π (D/2)² over log-uniform D, km² (round landforms).
        let mean_area = |lo: f64, hi: f64| run("sse.chance.mean_disc_area", &[lo, hi, 0.5]);
        let count = match rule.cover_fraction {
            Some(f) => {
                let a = f * activity * area_mkm2 * 1e6;
                d.poisson(base, a / mean_area(rule.size_km[0], rule.size_km[1]))
            }
            None => d.poisson(base, rule.per_mkm2 * activity * area_mkm2 * band_area_frac),
        }
        .min(rs.max_per_kind as u64);
        for j in 0..count {
            let k = |x: u64| base + 16 * (j + 1) + x;
            let size = log_uniform(rule.size_km[0], rule.size_km[1], d.unit(k(0)));
            let width = rule.width_ratio.map(|w| w * size).unwrap_or(size);
            let mag = log_uniform(rule.height_m[0], rule.height_m[1], d.unit(k(1))) * r_scale;
            let height = if rule.height_m[0] < 0.0 { -mag } else { mag };
            let dir = match rule.lat_deg {
                Some([a, b]) => {
                    let (sa, sb) = (m::sin(a.to_radians()), m::sin(b.to_radians()));
                    let z = sa + (sb - sa) * d.unit(k(2));
                    let lat = m::asin(z).to_degrees();
                    let lat = if d.unit(k(3)) < rule.north_share {
                        lat
                    } else {
                        -lat
                    };
                    sphere::from_lat_lon(lat, 360.0 * d.unit(k(4)) - 180.0)
                }
                None => d.direction(k(5)),
            };
            let axis = rule.width_ratio.map(|_| {
                // Ice-shell lineae trend about 45° from east (tidal stress);
                // other linear landforms any way.
                let east = unit(cross([0.0, 0.0, 1.0], dir));
                let north = cross(dir, east);
                let az = if regime == "ice-shell" {
                    let sgn = if d.unit(k(6)) < 0.5 { 1.0 } else { -1.0 };
                    sgn * 45f64.to_radians() + 0.26 * d.normal(k(7))
                } else {
                    m::PI * d.unit(k(6))
                };
                unit([
                    m::cos(az) * east[0] + m::sin(az) * north[0],
                    m::cos(az) * east[1] + m::sin(az) * north[1],
                    m::cos(az) * east[2] + m::sin(az) * north[2],
                ])
            });
            let t = clock.date(&rule.driver, ztot, d.unit(k(8)));
            let (lat, lon) = sphere::lat_lon(dir);
            let cause = format!(
                "{} {:.2} Gyr ago: {} Heat flow then {:.3} W/m² under a {}.",
                rule.kind.replace('-', " "),
                (epoch_now - t) / 1000.0,
                rule.source,
                clock.heat_at(t),
                regime.replace('-', " ")
            );
            out.push(Landform {
                id: format!("{}@{}{}", rule.kind, key_prefix, j),
                kind: rule.kind.clone(),
                dir,
                axis,
                lat_deg: lat,
                lon_deg: lon,
                size_km: size,
                width_km: width,
                bend_km: None,
                height_m: height,
                formed_myr: t,
                cover: rule.cover.clone(),
                material: rule.material.clone(),
                cause,
            });
        }
    }
}

/// The regime's landforms (and a giant's cloud deck) at `epoch_gyr`.
pub fn regime_surface(
    s: &SurfaceSettings,
    env: &SurfaceEnvelope,
    seed: &Seed,
    inputs: &RegimeInputs,
    epoch_gyr: f64,
) -> RegimeSurface {
    let rs = &s.regime_features;
    let d = Draws::new(
        *seed,
        env.address.clone(),
        Stream::new("surface.regimes.v1").expect("valid"),
    );
    let end = env.timeline.last().map(|x| x.to_gyr).unwrap_or(0.0);
    let epoch = epoch_gyr.clamp(0.0, end) * 1000.0;
    let spans: Vec<crate::laws::Span> = env
        .timeline
        .iter()
        .map(|x| {
            (
                x.from_gyr * 1000.0,
                x.to_gyr * 1000.0,
                x.regime.clone(),
                x.heat_flow_w_m2[0],
                x.heat_flow_w_m2[1],
            )
        })
        .collect();
    let regime = spans
        .iter()
        .find(|x| epoch >= x.0 && epoch <= x.1)
        .or(spans.last())
        .map(|x| x.2.clone())
        .unwrap_or_else(|| env.regime_now.clone());
    let t_from = spans
        .iter()
        .filter(|x| x.0 <= epoch && x.2 != regime)
        .map(|x| x.1.min(epoch))
        .fold(0.0, f64::max);
    let mut clock = Clock {
        spans,
        heat: crate::laws::held("sse.heat.flow_between"),
        s,
        epoch,
        t_from,
        table: vec![],
    };
    clock.tabulate();
    let def = s.regimes.get(&regime);
    let mut out = RegimeSurface {
        address: env.address.to_string(),
        regime: regime.clone(),
        epoch_myr: epoch,
        landforms: vec![],
        overturns: vec![],
        clouds: None,
        notes: vec![],
        speculative: def.is_some_and(|x| x.speculative),
    };
    let radius_km = env.reference_radius_m / 1000.0;
    let area_mkm2 = 4.0 * m::PI * radius_km * radius_km / 1e6;
    match def.map(|x| x.style.as_str()) {
        Some("lumpy") => out
            .notes
            .push("small body: the sketch's lumpy shape is the surface; S4 craters it".into()),
        Some("ocean") => out
            .notes
            .push("global ocean: only sea-floor relief, no land (the sketch)".into()),
        Some("smooth") => out
            .notes
            .push("lava: molten day side, crust on the night side (the sketch)".into()),
        Some("plates") => out.notes.push("plates: S2".into()),
        _ => {}
    }
    if def.is_some_and(|x| x.style == "bands") {
        out.clouds = Some(cloud_deck(s, env, &d, inputs, epoch));
        return out;
    }
    let ztot = clock.z_total();
    grow(
        s,
        &d,
        &clock,
        &regime,
        epoch,
        radius_km,
        area_mkm2,
        0,
        "",
        false,
        &mut out.landforms,
    );
    // Fossil landforms: what earlier regimes built (Ganymede's grooved
    // terrain from its resonance passage) stays unless a later regime
    // renews the surface over it.
    let mut past: Vec<(f64, f64, String)> = vec![];
    for x in clock
        .spans
        .iter()
        .filter(|x| x.1 <= t_from + 1e-9 && x.2 != regime)
    {
        match past.last_mut() {
            Some(p) if p.2 == x.2 && (p.1 - x.0).abs() < 1e-9 => p.1 = x.1,
            _ => past.push((x.0, x.1, x.2.clone())),
        }
    }
    for (pi, (a, b, r)) in past.iter().enumerate() {
        if !rs.landforms.contains_key(r) {
            continue;
        }
        let mut c = Clock {
            heat: clock.heat.clone(),
            spans: clock.spans.clone(),
            s,
            epoch: *b,
            t_from: *a,
            table: vec![],
        };
        c.tabulate();
        let mut fossils = vec![];
        // A fossil's key opens with the date its regime began, Myr.
        let tag = format!("{a:.0}.");
        grow(
            s,
            &d,
            &c,
            r,
            epoch,
            radius_km,
            area_mkm2,
            (pi as u64 + 1) << 52,
            &tag,
            true,
            &mut fossils,
        );
        for (j, mut l) in fossils.into_iter().enumerate() {
            // Survives the renewal of everything after it, and the craters
            // that came after it: a landform is erased like a crater of its
            // own width under saturation (Gault 1970; Hartmann 1984), so a
            // fossil from the heavy bombardment is cratered away and one
            // from a later, quieter era is kept.
            let z = clock.renewal_between(l.formed_myr, epoch);
            let kept = inputs
                .craters
                .map(|f| f.erasure_survival(l.width_km, l.formed_myr, epoch))
                .unwrap_or(1.0);
            if d.unit(((pi as u64 + 1) << 52) | (1 << 39) | j as u64)
                < run("sse.chance.none_happen", &[z]) * kept
            {
                l.cause = format!(
                    "{} Fossil: no later regime has renewed it, and the craters since have not erased it.",
                    l.cause
                );
                out.landforms.push(l);
            }
        }
    }
    if let Some(b) = inputs.body {
        out.landforms
            .extend(fault_cliffs(s, env, &d, &clock, b, inputs.craters));
    }
    // Rift systems open beside the tallest shield (Valles Marineris beside Tharsis).
    if regime == "stagnant-lid" {
        if let Some(sh) = inputs.impacts.and_then(|f| {
            f.shields
                .iter()
                .max_by(|a, b| a.height_m.total_cmp(&b.height_m))
        }) {
            if sh.height_m > 10_000.0 {
                let east = unit(cross([0.0, 0.0, 1.0], sh.dir));
                let off = 1.5 * sh.radius_km / radius_km;
                let c = unit([
                    sh.dir[0] + off * east[0],
                    sh.dir[1] + off * east[1],
                    sh.dir[2] + off * east[2],
                ]);
                let x = [radius_km, env.gravity_m_s2, d.unit(7_000), d.unit(7_001)];
                let [length, width, depth] = ask_all(&held("sse.landform.rift_size"), &x);
                let (lat, lon) = sphere::lat_lon(c);
                let opened = sh.from_myr + 0.25 * (sh.to_myr - sh.from_myr);
                out.landforms.push(Landform {
                    id: "rift@0".into(),
                    kind: "rift".into(),
                    dir: c,
                    axis: Some(unit(cross(c, cross(east, c)))),
                    lat_deg: lat,
                    lon_deg: lon,
                    size_km: length,
                    width_km: width,
                    bend_km: None,
                    height_m: -depth,
                    formed_myr: opened,
                    cover: None,
                    material: None,
                    cause: format!(
                        "A rift system {:.2} Gyr ago, split open by the load and uplift of {} beside it (as Valles Marineris beside Tharsis).",
                        (epoch - opened) / 1000.0,
                        sh.id
                    ),
                });
            }
        }
    }
    // Global overturns on an episodic lid: Poisson in the integrated renewal.
    if regime == "episodic-lid" && ztot > 0.0 {
        let n = d.poisson(8_000, ztot).min(64);
        let mut ts: Vec<f64> = (0..n)
            .map(|i| clock.date("heat", ztot, d.unit(8_001 + i)))
            .collect();
        ts.order_by(|a, b| a.total_cmp(b));
        for t in ts {
            out.overturns.push(Overturn {
                t_myr: t,
                text: format!(
                    "Global overturn {:.2} Gyr ago: the lid founders and lava resurfaces the world (heat flow {:.3} W/m²).",
                    (epoch - t) / 1000.0,
                    clock.heat_at(t)
                ),
            });
        }
    }
    if out.speculative {
        out.notes
            .push(format!("{regime}: speculative; landforms labelled so"));
    }
    out
}

/// The cliffs a world's icy crust has broken into that still stand
/// (`faults.rs`), each worn by what has fallen and crept since.
fn fault_cliffs(
    s: &SurfaceSettings,
    env: &SurfaceEnvelope,
    d: &Draws,
    clock: &Clock,
    body: &crate::Body,
    craters: Option<&CraterField>,
) -> Vec<Landform> {
    const KEYS: u64 = 1 << 60;
    let epoch = clock.epoch;
    let key = |n: u64, x: u64| KEYS + 8 * n + x;
    let most = s.regime_features.max_per_kind as usize;
    let all = crate::faults::made(
        s,
        body,
        env,
        epoch * crate::creep::MYR_S,
        |n| d.unit(key(n, 0)),
        most,
    );
    let length: f64 = all.iter().map(|c| c.size.length_m).sum();
    let mut out = vec![];
    for c in all {
        let r = env.reference_radius_m;
        let [apart, bend] = crate::faults::spacing_m(c.size.bend_m, length, r);
        let t = c.age_s / crate::creep::MYR_S;
        let crept = craters.map_or(0.0, |f| f.crept_since(t));
        let face_km = crate::faults::worn_face_m(c.size.face_m, crept) / 1000.0;
        // Erased as any fossil landform: by later renewal, and by craters
        // as wide as its face.
        let z = clock.renewal_between(t, epoch);
        let kept = craters.map_or(1.0, |f| f.erasure_survival(face_km, t, epoch));
        if d.unit(key(c.n, 1)) >= run("sse.chance.none_happen", &[z]) * kept {
            continue;
        }
        let dir = d.direction(key(c.n, 2));
        let east = unit(cross([0.0, 0.0, 1.0], dir));
        let north = cross(dir, east);
        // Any way, and either side may be the one that dropped.
        let az = m::TAU * d.unit(key(c.n, 5));
        let (ce, cn) = (m::cos(az), m::sin(az));
        let axis = unit([
            ce * east[0] + cn * north[0],
            ce * east[1] + cn * north[1],
            ce * east[2] + cn * north[2],
        ]);
        let (lat, lon) = sphere::lat_lon(dir);
        out.push(Landform {
            id: format!("scarp@f{}", c.n),
            kind: "scarp".into(),
            dir,
            axis: Some(axis),
            lat_deg: lat,
            lon_deg: lon,
            size_km: c.size.length_m / 1000.0,
            width_km: face_km,
            bend_km: Some(bend / 1000.0),
            height_m: c.size.drop_m,
            formed_myr: t,
            cover: None,
            material: None,
            cause: format!(
                "A fault cliff {:.2} Gyr ago: the ocean under the ice was freezing and swelling, and stretched the crust until it broke. The ice was {:.0} km thick then and lost {:.3} W/m². One side dropped {:.1} km before the next fault broke; at {:.3} m/s² the ice is strong enough to stand that tall. Such cliffs broke about {:.0} km apart.",
                (epoch - t) / 1000.0,
                c.shell_m / 1000.0,
                c.heat_out_w_m2,
                c.size.drop_m / 1000.0,
                env.gravity_m_s2,
                apart / 1000.0
            ),
        });
    }
    out
}

/// A giant's day, hours (the pack's usual one where it is not known), and how
/// many jets that gives each half: the one jet count (sse-climate, W7a), asked
/// by the cloud deck and by the quick sketch.
pub(crate) fn giant_jets(
    s: &SurfaceSettings,
    radius_m: f64,
    rotation_hours: Option<f64>,
    ice: bool,
) -> (f64, u32) {
    let c = &s.regime_features.clouds;
    let rot = rotation_hours
        .unwrap_or(s.regime_features.rotation_hours_default)
        .max(0.1);
    let eddy = if ice { c.eddy_ice_m_s } else { c.eddy_gas_m_s };
    let spin = m::TAU / (rot * 3600.0);
    (
        rot,
        sse_climate::circulation::giant_jets(radius_m, spin, eddy),
    )
}

fn cloud_deck(
    s: &SurfaceSettings,
    env: &SurfaceEnvelope,
    d: &Draws,
    inputs: &RegimeInputs,
    _epoch: f64,
) -> CloudDeck {
    let c = &s.regime_features.clouds;
    let a = env.reference_radius_m;
    let ice = inputs.mass_earth > 0.0 && inputs.mass_earth < c.ice_giant_mass_earth;
    let u = if ice { c.wind_ice_m_s } else { c.wind_gas_m_s };
    // The one jet count and band layout (sse-climate, W7a).
    let (rot, rhines) = giant_jets(s, a, inputs.rotation_hours, ice);
    // A hydrogen giant's equatorial stream is as wide as its winds are deep, as its weather has it.
    let edge = (!ice)
        .then(|| sse_climate::circulation::equatorial_edge_deg(a, env.gravity_m_s2))
        .flatten();
    let bands = sse_climate::circulation::GiantBands::new(rhines, edge);
    let jets = bands.jets;
    let nb = 2 * jets;
    let edges = bands.edges();
    let winds: Vec<Jet> = (0..nb)
        .map(|i| {
            let lat = 0.5 * (edges[i as usize] + edges[i as usize + 1]);
            // Prograde at the equator, alternating, weakening poleward.
            // Bands counted from the equator, mirrored north and south.
            let k = if i >= jets { i - jets } else { jets - 1 - i };
            let sign = if k.is_multiple_of(2) { 1.0 } else { -0.5 };
            Jet {
                lat_deg: lat,
                wind_m_s: run("sse.weather.giant_jet_wind", &[sign, u, lat.to_radians()]),
            }
        })
        .collect();
    let t = env.t_surface_now_k;
    let chem = c
        .chemistry
        .iter()
        .find(|x| t < x.0)
        .or(c.chemistry.last())
        .cloned()
        .unwrap_or((1e9, 0.5, 0.5, "unknown".into()));
    let (zone, belt) = if ice { (0.32, 0.28) } else { (chem.1, chem.2) };
    let ns = d.poisson(9_000, c.storms_per_jet * jets as f64).min(64);
    let band_km = |i: usize| (edges[i + 1] - edges[i]).to_radians() * a / 1000.0;
    let storms = (0..ns)
        .map(|j| {
            let bi = (d.unit(9_001 + 4 * j) * nb as f64) as usize % nb as usize;
            let lat = edges[bi] + (edges[bi + 1] - edges[bi]) * (0.3 + 0.4 * d.unit(9_002 + 4 * j));
            Storm {
                id: format!("storm@{j}"),
                lat_deg: lat,
                lon_deg: 360.0 * d.unit(9_003 + 4 * j) - 180.0,
                size_km: band_km(bi) * (0.3 + 0.6 * d.unit(9_004 + 4 * j)),
                albedo_shift: if j % 3 == 0 { -0.12 } else { 0.1 },
            }
        })
        .collect();
    let h_km = sse_core::sheet::R_GAS * t.max(10.0)
        / (c.mean_molar_kg * env.gravity_m_s2.max(0.1))
        / 1000.0;
    CloudDeck {
        rotation_hours: rot,
        wind_scale_m_s: u,
        jets,
        band_edges_deg: edges,
        band_edge: bands.edge,
        winds,
        storms,
        chemistry: chem.3.clone(),
        zone_albedo: zone,
        belt_albedo: belt,
        scale_height_km: h_km,
        cause: format!(
            "{rhines} prograde jets from the Rhines scale: sqrt(a Ω / U) with a {:.0} km, a {rot:.1} h day and winds of {u:.0} m/s ({}); clouds of {} at {t:.0} K.",
            a / 1000.0,
            if ice { "an ice giant" } else { "a gas giant" },
            chem.3
        ),
    }
}

impl CloudDeck {
    /// Albedo and cloud-top height (m, zones high, belts low) at a direction.
    pub fn at(&self, v: [f64; 3], radius_km: f64) -> (f64, f64) {
        self.at_with(v, radius_km, &self.storm_reach(radius_km))
    }

    /// KR5: each storm's centre, and a cosine below which its share is
    /// exactly zero: past 28 half sizes, exp(−r²) is below the smallest
    /// double and comes out 0.0 (`exp` returns 0 below −745.13), with a
    /// margin far above rounding. Worked out once for many samples.
    // plumbing: the edge of a storm's shade as a cosine, to skip places
    // beyond it.
    pub fn storm_reach(&self, radius_km: f64) -> Vec<([f64; 3], f64)> {
        self.storms
            .iter()
            .map(|s| {
                let ang = 28.0 * (0.5 * s.size_km).max(1e-9) / radius_km;
                let wide = ang * (1.0 + 1e-6) + 1e-9;
                let cut = if wide < m::PI { m::cos(wide) } else { -2.0 };
                (sphere::from_lat_lon(s.lat_deg, s.lon_deg), cut)
            })
            .collect()
    }

    /// [`Self::at`] with the storms' reach worked out (bit for bit the same:
    /// a storm out of reach adds its shift times 0.0, as `exp` would give).
    // plumbing: where a place lies in the bands and from each storm; the
    // shades are sse.weather.zone_share and storm_shade.
    pub fn at_with(&self, v: [f64; 3], radius_km: f64, reach: &[([f64; 3], f64)]) -> (f64, f64) {
        let nb = self.band_edges_deg.len() - 1;
        // Zones (w = 1) and belts (w = 0) alternate smoothly in latitude (the
        // band edges, `GiantBands::edges`); the bands either side of the
        // equator are zones, mirrored about it.
        let lat = m::asin(v[2].abs().min(1.0)) * (180.0 / m::PI);
        let x = match self.band_edge {
            None => (lat / 90.0 + 1.0) * 0.5 * nb as f64,
            edge => {
                let bands = sse_climate::circulation::GiantBands {
                    jets: self.jets,
                    edge,
                };
                self.jets as f64 + bands.x(lat)
            }
        };
        let sign = if (self.jets as usize).is_multiple_of(2) {
            1.0
        } else {
            -1.0
        };
        let w = profiles::zone_share(x, sign);
        let mut albedo = self.belt_albedo + (self.zone_albedo - self.belt_albedo) * w;
        for (s, &(c, cut)) in self.storms.iter().zip(reach) {
            let cd = dot(c, v);
            if cd < cut {
                albedo += s.albedo_shift * 0.0;
                continue;
            }
            let dist = sphere::angle(c, v) * radius_km;
            let r = dist / (0.5 * s.size_km).max(1e-9);
            albedo += s.albedo_shift * profiles::storm_shade(r);
        }
        let height = (w - 0.5) * self.scale_height_km * 1000.0;
        (albedo.clamp(0.0, 1.0), height)
    }
}

/// Height of a landform at a direction, m, and whether the point is inside it.
// plumbing: where a place lies from the landform's line or centre; its
// height there is sse.landform.line_profile or round_profile.
pub fn landform_height(l: &Landform, v: [f64; 3], radius_km: f64) -> (f64, bool) {
    let hw = 0.5 * l.width_km.max(1e-9);
    match l.axis {
        Some(t) if l.bend_km.is_some() => {
            let n = cross(l.dir, t);
            let along = m::atan2(dot(v, t), dot(v, l.dir)) * radius_km;
            let across = m::asin(dot(v, n).clamp(-1.0, 1.0)) * radius_km;
            let u = along / (0.5 * l.size_km.max(1e-9));
            let bend = l.bend_km.unwrap_or(0.0);
            let reach = crate::faults::reach_m(bend, radius_km);
            if u.abs() >= 1.0 || across.abs() >= reach {
                return (0.0, false);
            }
            let p = profiles::fault(across, u, l.width_km, bend, reach, l.height_m);
            (p, across.abs() < hw)
        }
        Some(t) => {
            let n = cross(l.dir, t);
            let along = m::atan2(dot(v, t), dot(v, l.dir)) * radius_km;
            let across = m::asin(dot(v, n).clamp(-1.0, 1.0)) * radius_km;
            if dot(v, l.dir) < 0.0 {
                return (0.0, false);
            }
            let x = across / hw;
            if x.abs() > 3.0 {
                return (0.0, false);
            }
            let half_len = 0.5 * l.size_km;
            let over = (along.abs() - half_len).max(0.0) / hw;
            if over > 3.0 {
                return (0.0, false);
            }
            let p = profiles::line(profiles::line_kind(&l.kind), x, over, l.height_m);
            (p, x.abs() < 1.0 && over == 0.0)
        }
        None => {
            let ang = sphere::angle(l.dir, v);
            let r = ang * radius_km / hw;
            if r >= 1.6 {
                return (0.0, false);
            }
            let p = profiles::round(profiles::round_kind(&l.kind), r, l.height_m);
            (p, r < 1.0)
        }
    }
}

/// KR5: a cosine below which [`landform_height`] is certainly `(0.0, false)`
/// (a dot product with the landform's centre under it). A round landform
/// ends at 1.6 half widths; a linear one within 3 half widths across and
/// 3 past its ends, so no farther from its centre than half its length plus
/// 6 half widths, and never on the far hemisphere. The margin (a millionth
/// of the angle plus 1e-9 rad) is far above rounding, so cutting there
/// changes no bit.
// plumbing: the edge of a landform's drawn shape as a cosine, to skip
// places beyond it.
pub fn landform_reach_cos(l: &Landform, radius_km: f64) -> f64 {
    let hw = 0.5 * l.width_km.max(1e-9);
    let ang = match l.axis {
        Some(_) if l.bend_km.is_some() => {
            let reach = crate::faults::reach_m(l.bend_km.unwrap_or(0.0), radius_km);
            (0.5 * l.size_km + reach) / radius_km
        }
        Some(_) => (0.5 * l.size_km + 6.0 * hw) / radius_km,
        None => 1.6 * hw / radius_km,
    };
    let wide = ang * (1.0 + 1e-6) + 1e-9;
    let c = if wide.is_finite() && wide < m::PI {
        m::cos(wide)
    } else {
        -1.0
    };
    match l.axis {
        Some(_) => c.max(0.0),
        None => c,
    }
}

/// Curvature constant per kind, in |height| / (half width)² (for tolerances).
pub fn landform_curvature(kind: &str) -> f64 {
    match kind {
        "double-ridge" => 20.0,
        "corona" => 52.0,
        "rift" | "chasma" => 10.0,
        "scarp" => 14.0,
        "dune-field" | "tar-sea" => 0.0,
        _ => 8.0,
    }
}

impl RegimeSurface {
    /// Why the ground at a place looks as it does (landforms covering it, newest first).
    pub fn explain(&self, lat_deg: f64, lon_deg: f64, radius_km: f64) -> Vec<String> {
        let v = sphere::from_lat_lon(lat_deg, lon_deg);
        let mut hits: Vec<(f64, String)> = self
            .landforms
            .iter()
            .filter(|l| landform_height(l, v, radius_km).1)
            .map(|l| (l.formed_myr, format!("{}: {}", l.id, l.cause)))
            .collect();
        hits.order_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
        let mut out: Vec<String> = hits.into_iter().map(|x| x.1).collect();
        if let Some(c) = &self.clouds {
            out.push(c.cause.clone());
        }
        out
    }

    /// Fraction of the surface a kind covers (sampled on a fixed grid).
    // plumbing: counts places on an even grid.
    pub fn cover_fraction(&self, kind: &str, radius_km: f64, samples: u32) -> f64 {
        let n = samples.max(8);
        let (mut hit, mut tot) = (0.0, 0.0);
        for j in 0..n {
            let z = -1.0 + 2.0 * (j as f64 + 0.5) / n as f64;
            for i in 0..2 * n {
                let lon = 360.0 * (i as f64 + 0.5) / (2 * n) as f64 - 180.0;
                let v = sphere::from_lat_lon(m::asin(z).to_degrees(), lon);
                tot += 1.0;
                if self
                    .landforms
                    .iter()
                    .filter(|l| l.kind == kind)
                    .any(|l| landform_height(l, v, radius_km).1)
                {
                    hit += 1.0;
                }
            }
        }
        hit / tot
    }
}

impl CloudDeck {
    /// Narrowest band, km along the meridian (for tolerances).
    pub fn narrowest_band_km(&self, radius_km: f64) -> f64 {
        self.band_edges_deg
            .windows(2)
            .map(|w| (w[1] - w[0]).to_radians() * radius_km)
            .fold(f64::MAX, f64::min)
    }
}
