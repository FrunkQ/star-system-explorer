//! The air at a level (BM4): what something held up in a world's air meets
//! where it floats. A floating thing keeps to a pressure, so a level is asked
//! for by its pressure: a giant's from high in its sky down to where its
//! column is worked out, a world with ground down to near that ground. The
//! temperature follows the dry adiabat of the air's own mix up to the skin
//! temperature, as the decks and "From here" read it; heights add up the
//! scale height (`sse.air.scale_height`); the wind is the world's own at that
//! latitude (a giant's jets, else the free air's), which carries what floats.

use crate::circulation;
use crate::giants::{self, Profile, COLUMN_BOTTOM_BAR};
use crate::rules::RuleBlock;
use serde::Serialize;
use sse_climate::Conditions;
use sse_core::math as m;

const BAR_PA: f64 = 1.0e5;
/// The highest level asked for, bar.
const TOP_BAR: f64 = 0.01;
/// The lowest over ground, as a share of the pressure on it: clear of hills.
const OVER_GROUND: f64 = 0.9;
/// Steps the heights are added up in, in natural logs of pressure.
const STEP: f64 = 0.05;

#[derive(Clone, Copy, PartialEq, Debug, Default, Serialize)]
pub struct AirLevel {
    pub p_bar: f64,
    pub t_k: f64,
    pub density_kg_m3: f64,
    /// Above the ground, or above the 1 bar level where there is none.
    pub z_m: f64,
    /// Eastward, against the turning world.
    pub wind_m_s: f64,
    /// How far round that carries it, degrees of longitude in 86 400 s.
    pub drift_deg_day: f64,
    /// The levels that can be asked for.
    pub least_bar: f64,
    pub most_bar: f64,
}

/// The air of one world, ready to be asked about.
pub struct Sky<'a> {
    block: &'a RuleBlock,
    c: &'a Conditions,
    giant: Option<Profile>,
    /// Steps up from the ground: natural log of pressure, temperature.
    ground: Vec<(f64, f64)>,
}

/// The height over which this world's air thins by e, m, at `t_k`.
fn thins_over_m(c: &Conditions, t_k: f64) -> f64 {
    // The mass of a molecule of it, from the molar mass.
    let k_b = sse_physics::constant_or_base("k_B").unwrap_or(f64::NAN);
    let molecule = c.mean_molar_kg * k_b / sse_climate::conditions::R_GAS;
    sse_physics::run(
        "sse.air.scale_height",
        &[t_k, molecule, c.gravity_m_s2, k_b],
    )
    .map_or(f64::NAN, |h| h[0])
}

impl<'a> Sky<'a> {
    /// None where there is no air to float in.
    // plumbing: walks up from the ground step by step; how fast the air cools going up is the climate's own law, and the scale height and the skin temperature are blocks.
    pub fn of(block: &'a RuleBlock, c: &'a Conditions) -> Option<Self> {
        let giant = giants::is_giant(c).then(|| Profile::of(&block.giants, c));
        let mut ground = vec![];
        if giant.is_none() {
            if c.pressure_bar * OVER_GROUND <= TOP_BAR {
                return None;
            }
            let cs = &block.settings.climate;
            // Where the dry adiabat meets the skin temperature the air stops cooling.
            let out_w_m2 = crate::eddies::heat_out_w_m2(c);
            let floor = sse_physics::run("sse.weather.skin_temperature", &[out_w_m2])
                .map_or(f64::NAN, |t| t[0]);
            let (mut ln_p, mut t) = (m::ln(c.pressure_bar), c.t_surface_k);
            let end = m::ln(TOP_BAR);
            ground.push((ln_p, t));
            while ln_p > end {
                // Cooling by the height a step of pressure takes, read at the middle of the step.
                let cools =
                    |t: f64| thins_over_m(c, t) * sse_climate::air_heat::dry_lapse(cs, c, t);
                let half = t - 0.5 * STEP * cools(t);
                t = (t - STEP * cools(half)).max(floor.min(c.t_surface_k));
                ln_p -= STEP;
                ground.push((ln_p, t));
            }
        }
        Some(Sky {
            block,
            c,
            giant,
            ground,
        })
    }

    fn span(&self) -> (f64, f64) {
        match self.giant {
            Some(_) => (TOP_BAR, COLUMN_BOTTOM_BAR),
            None => (TOP_BAR, self.c.pressure_bar * OVER_GROUND),
        }
    }

    // plumbing: reads the column between its own steps.
    pub fn t_at(&self, p_bar: f64) -> f64 {
        if let Some(g) = &self.giant {
            return g.t_at(p_bar);
        }
        let x = m::ln(p_bar);
        let i = self
            .ground
            .partition_point(|r| r.0 > x)
            .clamp(1, self.ground.len() - 1);
        let ((x0, t0), (x1, t1)) = (self.ground[i - 1], self.ground[i]);
        t0 + (t1 - t0) * ((x - x0) / (x1 - x0)).clamp(0.0, 1.0)
    }

    /// The level whose air is `want_k`, no deeper than `most_bar`: the
    /// warmest there is where it never gets so warm.
    // plumbing: halves the span until the column's own temperature is the one asked for.
    pub fn level_for(&self, want_k: f64, most_bar: f64) -> f64 {
        let (least, most) = self.span();
        let (mut hi, mut lo) = (least, most.min(most_bar).max(least));
        if self.t_at(lo) <= want_k {
            return lo;
        }
        for _ in 0..40 {
            let mid = m::sqrt(lo * hi);
            if self.t_at(mid) > want_k {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        m::sqrt(lo * hi)
    }

    /// The pressure `z_m` above the ground (or above the 1 bar level where there is none), bar.
    // plumbing: halves the span of pressure until the height, added up from the scale height, is the one asked for.
    pub fn bar_at(&self, z_m: f64) -> f64 {
        let deep = if self.giant.is_some() {
            COLUMN_BOTTOM_BAR
        } else {
            self.c.pressure_bar
        };
        let (mut hi, mut lo) = (TOP_BAR, deep);
        for _ in 0..40 {
            let mid = m::sqrt(lo * hi);
            if self.height_m(mid) < z_m {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        m::sqrt(lo * hi)
    }

    // plumbing: adds up the scale height, a block, step by step in pressure.
    fn height_m(&self, p_bar: f64) -> f64 {
        let from = if self.giant.is_some() {
            0.0
        } else {
            m::ln(self.c.pressure_bar)
        };
        let to = m::ln(p_bar);
        let n = m::ceil((to - from).abs() / STEP).max(1.0) as usize;
        let d = (from - to) / n as f64;
        (0..n)
            .map(|i| {
                let t = self.t_at(m::exp(from - (i as f64 + 0.5) * d));
                thins_over_m(self.c, t) * d
            })
            .sum()
    }

    /// The air at a pressure and a latitude; a level out of reach is taken as
    /// the nearest there is.
    pub fn level(&self, p_bar: f64, lat_deg: f64) -> AirLevel {
        let (least_bar, most_bar) = self.span();
        let p = p_bar.clamp(least_bar, most_bar);
        let t = self.t_at(p);
        let c = self.c;
        let z = self.height_m(p);
        let wind = if self.giant.is_some() {
            let gs = &self.block.giants;
            giants::zonal_wind(gs, &giants::layout(gs, c), c.radius_m, lat_deg)
        } else {
            circulation::steering_wind(&circulation::circulation(&self.block.settings, c), lat_deg)
        };
        // Close to a pole a small circle is no circle: the drift is taken no nearer than a degree from it.
        let round = (c.radius_m + z) * m::cos(lat_deg.to_radians()).max(m::sin(1f64.to_radians()));
        AirLevel {
            p_bar: p,
            t_k: t,
            density_kg_m3: sse_physics::run(
                "sse.air.ideal_gas_density",
                &[
                    p * BAR_PA,
                    c.mean_molar_kg,
                    t,
                    sse_climate::conditions::R_GAS,
                ],
            )
            .map_or(f64::NAN, |v| v[0]),
            z_m: z,
            // Dead calm is no direction, so never "minus none".
            wind_m_s: wind + 0.0,
            drift_deg_day: (wind / round * sse_core::sheet::DAY).to_degrees() + 0.0,
            least_bar,
            most_bar,
        }
    }
}
