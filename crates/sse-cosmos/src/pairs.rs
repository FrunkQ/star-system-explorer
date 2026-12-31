//! One starting table for star pairs: how often a star of a given mass is
//! born with companions, at what periods, with what mass ratios and
//! eccentricities. Read by the galaxy fill (every map dot's companions) and
//! by formation (every opened system's stars), so the two can never
//! disagree. The numbers live in one place, the base-cosmology pack
//! (`provides.other.cosmology.stars.pairs`); there is no Rust copy.
//!
//! The table is Moe and Di Stefano 2017 (ApJS 230, 15) table 13: companion
//! frequency per decade of period, the single, binary and higher-order
//! shares, the two mass-ratio slopes, the twin excess and the eccentricity
//! slope, at five primary masses from Sun-like to O-type. A row for M dwarfs
//! (Clark et al. 2026) sits below them. Between the rows every value is
//! interpolated in log mass and log period; outside them the nearest row
//! holds.
//!
//! What is worked out here rather than read: the largest eccentricity a
//! newborn pair can have (neither star more than `periastron_fill` of its
//! Roche lobe at periastron, from the stars' own radii and the Eggleton
//! lobe), and the hierarchy of a triple (the outer orbit outside the
//! inner one by `stable_ratio`).

use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;

/// Uniform draws one call takes: 1 for the count, 4 per companion.
pub const DRAWS: u64 = 1 + 4 * 2;

#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PairStarts {
    /// Where every number came from, in words.
    pub source: Vec<String>,
    /// Primary masses of the rows, M☉, rising.
    pub masses: Vec<f64>,
    /// log10 period (days) of the columns of `per_decade`, `gamma_small`,
    /// `gamma_large` and `twin_excess`, rising.
    pub log_p: Vec<f64>,
    /// Periods drawn lie between these, log10 days.
    pub log_p_range: [f64; 2],
    /// Companions with q above `q_table_min` per decade of period, by row
    /// and column. Only its shape in period is used to place a companion;
    /// how many companions there are is `companions`.
    pub per_decade: Vec<Vec<f64>>,
    /// Share of primaries with no, one, and two or more companions (q above
    /// `q_table_min`), by row.
    pub companions: Vec<[f64; 3]>,
    /// Mass-ratio slope p(q) ∝ q^γ below `q_break` and above it.
    pub gamma_small: Vec<Vec<f64>>,
    pub gamma_large: Vec<Vec<f64>>,
    /// Extra share of twins (q from `twin_q` to 1) among companions above
    /// `q_break`. An upper limit in the source is 0 here.
    pub twin_excess: Vec<Vec<f64>>,
    /// Eccentricity slope p(e) ∝ e^η, at its own period columns.
    pub eta_log_p: Vec<f64>,
    pub eta: Vec<Vec<f64>>,
    pub q_break: f64,
    pub q_table_min: f64,
    pub twin_q: f64,
    /// Below `q_table_min` the source gives no rate; companions go on down
    /// to `smallest_msun` with this slope (0 is flat in q).
    pub below_slope: f64,
    pub smallest_msun: f64,
    /// Pairs at or below this period are born circular, days.
    pub circular_days: f64,
    /// Largest share of its Roche lobe a newborn star fills at periastron.
    pub periastron_fill: f64,
    /// A triple's outer orbit has its semi-major axis at least this many
    /// times the inner orbit's apastron.
    pub stable_ratio: f64,
    /// Companions a primary can have here (the rest of a rich multiple is
    /// folded into this many).
    pub max_companions: u32,
}

impl Default for PairStarts {
    /// The table in force: the topmost pack's `cosmology.stars.pairs` (the
    /// base-cosmology pack's outside a call; no Rust copy).
    fn default() -> Self {
        let v = sse_physics::settings("cosmology")
            .and_then(|v| serde_json::to_value(v).ok())
            .expect("a pack provides cosmology settings");
        let t = v
            .pointer("/stars/pairs")
            .expect("the cosmology settings have stars.pairs");
        serde_json::from_value(t.clone()).expect("stars.pairs reads")
    }
}

/// The table in force, read once per physics (formation's door to it).
pub fn base() -> std::sync::Arc<PairStarts> {
    sse_physics::memo("sse_cosmos.pairs.base", PairStarts::default)
}

/// One drawn companion. A triple's outer star goes round the inner pair.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Drawn {
    pub mass_msun: f64,
    pub period_days: f64,
    pub a_au: f64,
    pub e: f64,
    /// Mass inside this orbit, M☉.
    pub inner_mass_msun: f64,
}

/// Separation (au) from period (days) and total mass (M☉), Kepler's third law.
// plumbing: Kepler's orbit in the pair table's own units
pub fn a_from_period(p_days: f64, mass: f64) -> f64 {
    let p = p_days / 365.25;
    m::cbrt(mass * p * p)
}

/// Period (days) from separation (au) and total mass (M☉).
// plumbing: Kepler's orbit in the pair table's own units
pub fn period_from_a(a_au: f64, mass: f64) -> f64 {
    365.25 * m::sqrt(a_au * a_au * a_au / mass)
}

/// Position of `x` in a rising list: the cell below and the fraction across,
/// held at the ends.
fn locate(xs: &[f64], x: f64) -> (usize, f64) {
    let n = xs.len();
    if n < 2 || x <= xs[0] {
        return (0, 0.0);
    }
    if x >= xs[n - 1] {
        return (n - 2, 1.0);
    }
    let k = xs.windows(2).position(|w| x < w[1]).unwrap_or(n - 2);
    (k, (x - xs[k]) / (xs[k + 1] - xs[k]))
}

fn lerp(a: f64, b: f64, f: f64) -> f64 {
    a + (b - a) * f
}

/// A block of the pair laws in force, its first answer.
fn run(id: &str, x: &[f64]) -> f64 {
    sse_physics::run(id, x).unwrap_or_else(|e| panic!("{id}: {e}"))[0]
}

impl PairStarts {
    /// Checks a pack's table before use, in words.
    pub fn check(&self) -> Result<(), String> {
        let (nm, np, ne) = (self.masses.len(), self.log_p.len(), self.eta_log_p.len());
        let rows = |name: &str, t: &Vec<Vec<f64>>, cols: usize| -> Result<(), String> {
            if t.len() != nm || t.iter().any(|r| r.len() != cols) {
                return Err(format!(
                    "stars.pairs.{name}: needs {nm} rows of {cols} (masses by periods)"
                ));
            }
            Ok(())
        };
        if nm == 0 || np == 0 || ne == 0 {
            return Err("stars.pairs: masses, log_p and eta_log_p must not be empty".into());
        }
        rows("per_decade", &self.per_decade, np)?;
        rows("gamma_small", &self.gamma_small, np)?;
        rows("gamma_large", &self.gamma_large, np)?;
        rows("twin_excess", &self.twin_excess, np)?;
        rows("eta", &self.eta, ne)?;
        if self.companions.len() != nm {
            return Err(format!("stars.pairs.companions: needs {nm} rows"));
        }
        if !(self.q_table_min < self.q_break && self.q_break < self.twin_q && self.twin_q < 1.0) {
            return Err("stars.pairs: need q_table_min < q_break < twin_q < 1".into());
        }
        Ok(())
    }

    /// A table value at a primary mass and log period (log-mass and linear
    /// in log period between the points).
    fn at(&self, t: &[Vec<f64>], cols: &[f64], m1: f64, log_p: f64) -> f64 {
        self.at_row(t, cols, self.mass_row(m1), log_p)
    }

    /// Where a primary mass falls among the table's masses (row and share
    /// of the way to the next, in log mass), for `at_row`.
    // plumbing: reading the pack's table between its rows
    fn mass_row(&self, m1: f64) -> (usize, f64) {
        let lm: Vec<f64> = self.masses.iter().map(|x| m::log10(*x)).collect();
        locate(&lm, m::log10(m1))
    }

    /// `at` with the primary's row already found (`mass_row`), so a loop
    /// over periods at one mass finds it once.
    fn at_row(&self, t: &[Vec<f64>], cols: &[f64], (i, fi): (usize, f64), log_p: f64) -> f64 {
        let (j, fj) = locate(cols, log_p);
        let row = |r: &Vec<f64>| {
            if cols.len() < 2 {
                r[0]
            } else {
                lerp(r[j], r[j + 1], fj)
            }
        };
        if self.masses.len() < 2 {
            return row(&t[0]);
        }
        lerp(row(&t[i]), row(&t[i + 1]), fi)
    }

    /// Shares of no, one, and two or more companions for a primary mass.
    // plumbing: reading the pack's table between its rows
    pub fn shares(&self, m1: f64) -> [f64; 3] {
        let lm: Vec<f64> = self.masses.iter().map(|x| m::log10(*x)).collect();
        let (i, f) = locate(&lm, m::log10(m1));
        let c = &self.companions;
        if c.len() < 2 {
            return c[0];
        }
        let s = [
            lerp(c[i][0], c[i + 1][0], f),
            lerp(c[i][1], c[i + 1][1], f),
            lerp(c[i][2], c[i + 1][2], f),
        ];
        let t = s[0] + s[1] + s[2];
        [s[0] / t, s[1] / t, s[2] / t]
    }

    /// Share of primaries of this mass with at least one companion.
    pub fn multiple_share(&self, m1: f64) -> f64 {
        1.0 - self.shares(m1)[0]
    }

    /// How many companions, from one uniform draw.
    fn count(&self, m1: f64, u: f64) -> u32 {
        let s = self.shares(m1);
        let n = if u < s[0] {
            0
        } else if u < s[0] + s[1] {
            1
        } else {
            2
        };
        n.min(self.max_companions)
    }

    /// log10 period (days) from one uniform draw: the inverse of the
    /// per-decade frequency's shape at this primary mass, piecewise linear.
    // plumbing: a draw from the pack's own table, no law of its own
    fn log_period(&self, m1: f64, u: f64) -> f64 {
        let [lo, hi] = self.log_p_range;
        // Fine steps; the shape is linear between the table's columns.
        const N: usize = 160;
        let step = (hi - lo) / N as f64;
        let row = self.mass_row(m1);
        let f = |x: f64| self.at_row(&self.per_decade, &self.log_p, row, x).max(0.0);
        let mut cum = [0.0_f64; N + 1];
        for k in 0..N {
            let (a, b) = (lo + k as f64 * step, lo + (k + 1) as f64 * step);
            cum[k + 1] = cum[k] + 0.5 * (f(a) + f(b)) * step;
        }
        let total = cum[N];
        if total <= 0.0 {
            return lerp(lo, hi, u);
        }
        let target = u * total;
        let k = cum.iter().position(|c| *c >= target).unwrap_or(N).max(1) - 1;
        let (a, fa, fb) = (
            lo + k as f64 * step,
            f(lo + k as f64 * step),
            f(lo + (k + 1) as f64 * step),
        );
        // Inside the step the density is linear: solve the quadratic.
        let need = target - cum[k];
        let slope = (fb - fa) / step;
        let dx = if slope.abs() < 1e-12 {
            if fa > 0.0 {
                need / fa
            } else {
                0.0
            }
        } else {
            (-fa + m::sqrt((fa * fa + 2.0 * slope * need).max(0.0))) / slope
        };
        (a + dx.clamp(0.0, step)).clamp(lo, hi)
    }

    /// Mass ratio from two uniform draws (the second picks a twin), on
    /// [q_lo, 1]: broken power law continuous at `q_break` and at
    /// `q_table_min`, plus the twin excess on [twin_q, 1].
    fn mass_ratio(&self, m1: f64, log_p: f64, q_lo: f64, u: f64, u_twin: f64) -> f64 {
        let gs = self.at(&self.gamma_small, &self.log_p, m1, log_p);
        let gl = self.at(&self.gamma_large, &self.log_p, m1, log_p);
        let tw = self
            .at(&self.twin_excess, &self.log_p, m1, log_p)
            .clamp(0.0, 0.99);
        let (q0, qb, qt) = (self.q_table_min, self.q_break, self.twin_q);
        // RB5: the power law's weight between two ratios and its draw are
        // blocks; the pieces are joined here.
        let int = |g: f64, a: f64, b: f64| run("sse.star.mass_ratio_share", &[g, a, b]);
        let inv =
            |g: f64, a: f64, b: f64, frac: f64| run("sse.star.mass_ratio_draw", &[g, a, b, frac]);
        // Pieces, each scaled to join the one above at its edge: q^gl above
        // the break (1 at the break), q^gs below it, then the flat-ish tail.
        let c_large = m::pow(qb, -gl);
        let c_small = m::pow(qb, -gs);
        let p_at_q0 = c_small * m::pow(q0, gs);
        let c_below = p_at_q0 * m::pow(q0, -self.below_slope);
        let q_lo = q_lo.min(1.0);
        let large = c_large * int(gl, qb.max(q_lo), 1.0);
        let small = if q_lo < qb {
            c_small * int(gs, q_lo.max(q0), qb)
        } else {
            0.0
        };
        let below = if q_lo < q0 {
            c_below * int(self.below_slope, q_lo, q0)
        } else {
            0.0
        };
        // The twin excess is a share of what lies above the break.
        if q_lo < qt && u_twin < tw * large / (large + small + below).max(1e-300) {
            return lerp(qt, 1.0, u);
        }
        let total = large + small + below;
        let mut x = u * total;
        if x < below {
            return inv(self.below_slope, q_lo, q0, x / below);
        }
        x -= below;
        if x < small {
            return inv(gs, q_lo.max(q0), qb, x / small);
        }
        x -= small;
        inv(gl, qb.max(q_lo), 1.0, (x / large.max(1e-300)).min(1.0))
    }

    /// Smallest separation (au) at which two main-sequence stars of these
    /// masses each fill at most `periastron_fill` of their Roche lobes.
    fn closest_a(&self, m_a: f64, m_b: f64) -> f64 {
        let k = |id: &str| sse_physics::constant_or_base(id).expect("a sheet constant");
        let (m_sun, au) = (k("M_sun"), k("au"));
        let need = |mi: f64, mo: f64| {
            // BE6d: its zero-age size at the Sun's metals (Hurley and Tout).
            let r = run(
                "sse.star.ms_radius",
                &[mi * m_sun, sse_atoms::hurley::Z_SUN, 0.0],
            ) / au;
            r / (self.periastron_fill * run("sse.orbit.roche_lobe", &[mi / mo, 1.0]))
        };
        need(m_a, m_b).max(need(m_b, m_a))
    }

    /// The companions of a primary of mass `m1`. `n` fixes how many (else
    /// drawn); `u(k)` for k in 0..DRAWS are the caller's own keyed draws.
    pub fn draw(&self, m1: f64, n: Option<u32>, u: &dyn Fn(u64) -> f64) -> Vec<Drawn> {
        let n = n
            .unwrap_or_else(|| self.count(m1, u(0)))
            .min(self.max_companions);
        let q_lo = (self.smallest_msun / m1).min(1.0);
        // Periods first, so the inner companion is the shorter one.
        let mut picks: Vec<(f64, u64)> = (0..n as u64)
            .map(|j| (self.log_period(m1, u(1 + 4 * j)), j))
            .collect();
        picks.order_by(|a, b| a.0.total_cmp(&b.0));
        let mut out: Vec<Drawn> = vec![];
        let mut inner_mass = m1;
        let mut inner_apo = 0.0_f64;
        for (log_p, j) in picks {
            let b = 1 + 4 * j;
            let q = self.mass_ratio(m1, log_p, q_lo, u(b + 1), u(b + 2));
            let mass = q * m1;
            let total = inner_mass + mass;
            let mut a = a_from_period(m::pow(10.0, log_p), total);
            // Born detached: neither star overfills at a circular orbit.
            // The inner pair is m1 and its companion; an outer star needs
            // the hierarchy, not the lobes.
            if inner_apo == 0.0 {
                a = a.max(self.closest_a(m1, mass) * self.periastron_fill);
            } else {
                a = a.max(self.stable_ratio * inner_apo);
            }
            let p = period_from_a(a, total);
            // RB5: block `sse.orbit.pair_eccentricity`.
            let e = if p <= self.circular_days {
                0.0
            } else {
                let closest = if inner_apo == 0.0 {
                    self.closest_a(m1, mass)
                } else {
                    self.stable_ratio * inner_apo
                };
                let eta = self.at(&self.eta, &self.eta_log_p, m1, m::log10(p));
                run(
                    "sse.orbit.pair_eccentricity",
                    &[closest, a, eta, u(b + 3).max(1e-300)],
                )
            };
            out.push(Drawn {
                mass_msun: mass,
                period_days: p,
                a_au: a,
                e,
                inner_mass_msun: inner_mass,
            });
            inner_apo = a * (1.0 + e);
            inner_mass = total;
        }
        out
    }

    /// Stars sharing a fixed core mass `total`: the primary is what is left
    /// after its companions, so the table is read at that primary. Found by
    /// a few fixed-point steps with the same draws. Companions under
    /// `smallest_msun` are left out (their share stays with the primary).
    pub fn draw_shared(
        &self,
        total: f64,
        n: Option<u32>,
        u: &dyn Fn(u64) -> f64,
    ) -> (f64, Vec<Drawn>) {
        let mut m1 = total;
        let mut cs = vec![];
        for _ in 0..6 {
            cs = self.draw(m1, n, u);
            let qsum: f64 = cs.iter().map(|c| c.mass_msun / m1).sum();
            let next = total / (1.0 + qsum);
            if (next - m1).abs() < 1e-9 * total {
                break;
            }
            m1 = next;
        }
        cs = self.draw(m1, n, u);
        // Companions keep their ratios to this primary; any that fall under
        // the smallest star give their mass back to the primary, so the
        // stars always add up to the core.
        let kept_q: Vec<(Drawn, f64)> = cs
            .into_iter()
            .map(|c| {
                let q = c.mass_msun / m1;
                (c, q)
            })
            .collect();
        let m_guess = total / (1.0 + kept_q.iter().map(|(_, q)| q).sum::<f64>());
        let kept_q: Vec<(Drawn, f64)> = kept_q
            .into_iter()
            .filter(|(_, q)| q * m_guess >= self.smallest_msun)
            .collect();
        let m_guess = total / (1.0 + kept_q.iter().map(|(_, q)| q).sum::<f64>());
        let companions: f64 = kept_q.iter().map(|(_, q)| q * m_guess).sum();
        let m1 = total - companions;
        let mut kept = vec![];
        let mut inner = m1;
        for (c, q) in kept_q {
            let mass = q * m_guess;
            let total_here = inner + mass;
            kept.push(Drawn {
                mass_msun: mass,
                period_days: period_from_a(c.a_au, total_here),
                inner_mass_msun: inner,
                ..c
            });
            inner = total_here;
        }
        (m1, kept)
    }
}
