//! What becomes of a drop or a flake on its way down (WX7): of any substance, through any air. It leaves its cloud as
//! ice or as liquid, melts where the air under it is warm enough to melt it, and dries in air that is not full of its
//! own vapour; what dries up before the ground is virga, and inside a giant that is the end of every rain.
//!
//! The laws are blocks (`sse.air.gas_conductivity`, `sse.air.vapour_diffusivity`, `sse.weather.drop_fall`,
//! `drop_dries`, `flake_melts`, `rain_veil`); this file walks one drop down through them. Nothing here knows a world
//! or a class of world: the air is asked for by height, the substance is a row of the data sheet.

use serde::Serialize;
use sse_climate::settings::Substance;
use sse_climate::ClimateSettings;
use sse_core::math as m;
use std::collections::BTreeMap;

const R_GAS: f64 = sse_climate::conditions::R_GAS;
/// A drop with less than this share of its mass left is gone.
const GONE: f64 = 1e-3;
/// The most of its mass a drop loses or melts in one step, and the most steps.
const MOST_A_STEP: f64 = 0.08;
const STEPS: usize = 2000;
/// The longest step, as a share of the height over which the air thins by e.
const MOST_OF_THE_AIR: f64 = 0.005;
/// Heights the answer is given at.
const ROWS: usize = 9;
/// No drop is asked about slower than this, m/s.
const LEAST_FALL: f64 = 1e-3;

/// What falls: a row of the data sheet, with what the way down needs of it.
#[derive(Clone, PartialEq, Debug)]
pub struct Matter<'a> {
    pub substance: &'a Substance,
    pub liquid_kg_m3: f64,
    /// A flake's own density as a share of its liquid's.
    pub flake_fill: f64,
    /// Where it melts, K; none for what never freezes.
    pub melt_k: Option<f64>,
    /// Heats to boil, to turn from ice to vapour, and to melt a kilogram, J/kg.
    pub boil_j_kg: f64,
    pub sublime_j_kg: f64,
    pub melt_j_kg: f64,
}

/// The heat its vapour curve's own slope gives at `t_k` (Clausius and Clapeyron), J/kg.
// plumbing: the slope of the sheet's curve, read by a small step; the law is in the curve.
fn curve_heat(s: &Substance, t_k: f64) -> f64 {
    let d = t_k * 1e-4;
    let p = |t: f64| m::ln(sse_climate::ebm::p_sat(s, t).max(1e-300));
    (p(t_k + d) - p(t_k - d)) / (2.0 * d) * t_k * t_k * R_GAS / s.molar_kg
}

impl<'a> Matter<'a> {
    pub fn of(substance: &'a Substance, liquid_kg_m3: f64, flake_fill: f64) -> Matter<'a> {
        let s = substance;
        let num = |k: &str| {
            let v = s.phases.get(k)?;
            v.get("v").unwrap_or(v).as_f64()
        };
        let melt_k = (!s.liquid_only).then_some(if s.melt_k > 0.0 { s.melt_k } else { s.triple_k });
        let boil = num("latent_vaporisation").unwrap_or_else(|| curve_heat(s, s.triple_k * 1.001));
        let melts = s.fusion_j_mol.map(|j| j / s.molar_kg);
        let sublime = num("latent_sublimation").unwrap_or_else(|| {
            melts.map_or_else(|| curve_heat(s, s.triple_k * 0.999).max(boil), |l| boil + l)
        });
        Matter {
            substance: s,
            liquid_kg_m3,
            flake_fill,
            melt_k,
            boil_j_kg: boil,
            sublime_j_kg: sublime,
            // A sheet with one curve for both says nothing of melting: about a tenth, as for the simple liquids.
            melt_j_kg: melts
                .unwrap_or(sublime - boil)
                .max(LEAST_MELTING_SHARE * boil),
        }
    }
}
/// The least heat of melting against boiling, where the sheet gives neither it nor a curve for the ice (fudge register,
/// WX7-way-down).
const LEAST_MELTING_SHARE: f64 = 0.1;

/// The air it falls through.
pub struct AirDown<'a> {
    pub climate: &'a ClimateSettings,
    pub gases: &'a BTreeMap<String, f64>,
    pub molar_kg: f64,
    pub gravity_m_s2: f64,
    /// Temperature, K, and pressure, Pa, at a height, m.
    pub at: &'a dyn Fn(f64) -> (f64, f64),
}

/// How it sets off.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Leaves {
    /// The top of the cloud it grows in, the cloud's base, and the lowest it can fall, m.
    pub top_m: f64,
    pub base_m: f64,
    pub floor_m: f64,
    /// Its width as a drop, m, whether or not it starts as one.
    pub drop_m: f64,
    /// Depth of liquid it carries down each second, m/s.
    pub rate_m_s: f64,
    /// Liquid from the start, however cold the cloud's top.
    pub liquid: bool,
}

/// It at one height.
#[derive(Clone, Copy, PartialEq, Debug, Default, Serialize)]
pub struct Row {
    pub height_m: f64,
    pub width_m: f64,
    pub fall_m_s: f64,
    /// Share of a sightline's light it takes out each metre.
    pub extinction_m: f64,
    /// 1 a dry flake, 0 a drop.
    pub flake: f64,
    /// The share of what left the cloud that is still falling.
    pub left: f64,
}

/// Its way down, highest first.
#[derive(Clone, PartialEq, Debug, Default, Serialize)]
pub struct Way {
    /// The height of the cloud's base, m.
    pub base_m: f64,
    /// Where the flakes are half melted; absent where none melt.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub melts_m: Option<f64>,
    /// Where the last of it dries up; absent where some reaches the floor.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dries_m: Option<f64>,
    pub rows: Vec<Row>,
}

impl Way {
    /// It at a height: between the two rows round it; the ends hold beyond.
    pub fn at(&self, z_m: f64) -> Row {
        let Some(first) = self.rows.first() else {
            return Row::default();
        };
        if z_m >= first.height_m {
            return *first;
        }
        for w in self.rows.windows(2) {
            if z_m >= w[1].height_m {
                return mix(&w[1], &w[0], z_m);
            }
        }
        *self.rows.last().unwrap_or(first)
    }
}

fn mix(lo: &Row, hi: &Row, z_m: f64) -> Row {
    let f = (z_m - lo.height_m) / (hi.height_m - lo.height_m).max(1e-9);
    let g = |a: f64, b: f64| a + (b - a) * f;
    Row {
        height_m: z_m,
        width_m: g(lo.width_m, hi.width_m),
        fall_m_s: g(lo.fall_m_s, hi.fall_m_s),
        extinction_m: g(lo.extinction_m, hi.extinction_m),
        flake: g(lo.flake, hi.flake),
        left: g(lo.left, hi.left),
    }
}

fn run(id: &str, x: &[f64]) -> Option<Vec<f64>> {
    sse_physics::run(id, x).ok()
}

/// How fast a vapour spreads through an air, m²/s.
fn spreads(a: &AirDown, s: &Substance, t_k: f64, p_pa: f64) -> Option<f64> {
    let thin = &a.climate.saltation.thin;
    let (mut air, mut all) = ([0.0, 0.0], 0.0);
    for (g, x) in a.gases {
        let lj = thin.gases.get(g).unwrap_or(&thin.default_gas);
        air[0] += x * lj[0];
        air[1] += x * lj[1];
        all += x;
    }
    let air = if all > 0.0 {
        [air[0] / all, air[1] / all]
    } else {
        thin.default_gas
    };
    let own = thin.gases.get(&s.gas).unwrap_or(&thin.default_gas);
    let g = 1000.0;
    let x = [
        t_k,
        p_pa / 1e5,
        a.molar_kg * g,
        s.molar_kg * g,
        air[0],
        own[0],
        air[1],
        own[1],
    ];
    Some(run("sse.air.vapour_diffusivity", &x)?[0])
}

/// One drop's state: the share of its mass left and the share of that still ice.
#[derive(Clone, Copy)]
struct Drop {
    left: f64,
    ice: f64,
}

/// The way down of what leaves a cloud; none where there is no air to fall through or the numbers run out.
pub fn way_down(matter: &Matter, air: &AirDown, l: &Leaves) -> Option<Way> {
    let s = matter.substance;
    let mass = m::PI / 6.0 * matter.liquid_kg_m3 * l.drop_m * l.drop_m * l.drop_m;
    let falling = l.rate_m_s * matter.liquid_kg_m3 / mass; // drops through a square metre each second
    if !(mass > 0.0 && l.rate_m_s > 0.0 && l.base_m > l.floor_m) {
        return None;
    }
    let (t_base, p_base) = (air.at)(l.base_m);
    // Air under a cloud holds what fills it at the cloud's base, all the way down.
    let share = sse_climate::ebm::p_sat(s, t_base) / p_base;
    let frozen = |z: f64| matter.melt_k.is_some_and(|k| (air.at)(z).0 < k);
    let flake = !l.liquid && frozen(l.top_m);
    // Nothing happens to a flake in its own cloud above where the air passes its melting point.
    let top = if flake && !frozen(l.base_m) {
        let (mut lo, mut hi) = (l.base_m, l.top_m.max(l.base_m));
        for _ in 0..30 {
            let mid = 0.5 * (lo + hi);
            if frozen(mid) {
                hi = mid;
            } else {
                lo = mid;
            }
        }
        hi
    } else {
        l.base_m
    };
    let shape = |d: &Drop| {
        let rho = matter.liquid_kg_m3 * m::pow(matter.flake_fill, d.ice);
        let w = m::cbrt(6.0 * mass * d.left / (m::PI * rho));
        (w, rho)
    };
    let meets = |d: &Drop, z: f64| -> Option<(Row, f64, f64, f64)> {
        let (t, p) = (air.at)(z);
        let rho_air = run("sse.air.ideal_gas_density", &[p, air.molar_kg, t])?[0];
        let mu =
            sse_climate::saltation::viscosity(&air.climate.saltation, air.gases, air.molar_kg, t);
        let (w, rho) = shape(d);
        let v = run(
            "sse.weather.drop_fall",
            &[w, rho, rho_air, air.gravity_m_s2, mu],
        )?;
        let fall = v[0].max(LEAST_FALL);
        let depth = falling * m::PI / 6.0 * w * w * w;
        let veil = run("sse.weather.rain_veil", &[depth, w, fall])?;
        let row = Row {
            height_m: z,
            width_m: w,
            fall_m_s: fall,
            extinction_m: veil[0],
            flake: d.ice,
            left: d.left,
        };
        Some((row, v[1], rho_air, mu))
    };
    let mut d = Drop {
        left: 1.0,
        ice: if flake { 1.0 } else { 0.0 },
    };
    let mut z = top;
    let mut way = Way {
        base_m: l.base_m,
        ..Way::default()
    };
    let mut walked = vec![meets(&d, z)?.0];
    let longest = (top - l.floor_m) / 24.0;
    for _ in 0..STEPS {
        let (row, re, rho_air, mu) = meets(&d, z)?;
        let (t, p) = (air.at)(z);
        let cp = sse_climate::air_heat::mix_cp_molar(air.climate, air.gases, t) / air.molar_kg;
        let k = run("sse.air.gas_conductivity", &[mu, cp, air.molar_kg])?[0];
        let spread = spreads(air, s, t, p)?;
        let full = sse_climate::ebm::p_sat(s, t);
        // In its cloud the air is full; under it, as full as it was at the base.
        let held = if z > l.base_m {
            full
        } else {
            (share * p).min(full)
        };
        let melting = d.ice > 0.0 && matter.melt_k.is_some_and(|k| t > k);
        let heat = if d.ice > 0.5 && !melting {
            matter.sublime_j_kg
        } else {
            matter.boil_j_kg
        };
        let dries = run(
            "sse.weather.drop_dries",
            &[
                row.width_m,
                re,
                rho_air,
                mu,
                k,
                spread,
                t,
                held,
                full,
                heat,
                s.molar_kg,
            ],
        )?;
        let melts = match matter.melt_k {
            Some(tm) if melting => run(
                "sse.weather.flake_melts",
                &[
                    row.width_m,
                    dries[1],
                    k,
                    spread,
                    t,
                    tm,
                    held,
                    sse_climate::ebm::p_sat(s, tm),
                    matter.boil_j_kg,
                    matter.melt_j_kg,
                    s.molar_kg,
                ],
            )?[0],
            _ => 0.0,
        };
        // plumbing: a step short enough that neither rate has changed much by its end.
        let now = mass * d.left;
        let fastest = dries[0].max(melts) / now;
        // And short against the height the air itself changes over, for its dryness grows from nothing at the base.
        let thins = R_GAS * t / (air.molar_kg * air.gravity_m_s2);
        let mut dz = longest.min(MOST_OF_THE_AIR * thins);
        if fastest > 0.0 {
            dz = dz.min(MOST_A_STEP * row.fall_m_s / fastest);
        }
        // The step that takes it out of the cloud ends at the base.
        if z > l.base_m {
            dz = dz.min(z - l.base_m);
        }
        let last = z - dz <= l.floor_m;
        if last {
            dz = z - l.floor_m;
        }
        let took = dz / row.fall_m_s;
        // The width squared falls evenly with time, whatever the drop (the d² law), so the mass is stepped through it.
        let squared = 1.0 - 2.0 / 3.0 * dries[0] * took / now;
        let before = d.ice;
        d.ice = (d.ice - melts * took / now).max(0.0);
        if way.melts_m.is_none() && before > 0.5 && d.ice <= 0.5 {
            way.melts_m = Some(z - dz * (before - 0.5) / (before - d.ice).max(1e-9));
        }
        d.left *= m::pow(squared.max(0.0), 1.5);
        z -= dz;
        if d.left < GONE {
            way.dries_m = Some(z);
            walked.push(Row {
                height_m: z,
                left: 0.0,
                extinction_m: 0.0,
                ..*walked.last()?
            });
            break;
        }
        walked.push(meets(&d, z)?.0);
        if last {
            break;
        }
    }
    // Even heights between the two ends.
    let (hi, lo) = (walked.first()?.height_m, walked.last()?.height_m);
    let whole = Way {
        rows: walked,
        ..Way::default()
    };
    way.rows = (0..ROWS)
        .map(|i| whole.at(hi + (lo - hi) * i as f64 / (ROWS - 1) as f64))
        .collect();
    // The ends are the walk's own, not a hair beside them.
    if let (Some(a), Some(b)) = (way.rows.last_mut(), whole.rows.last()) {
        *a = *b;
    }
    Some(way)
}
