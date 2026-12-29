//! The light of a place's stars as a mix of points (night sky Y3). The glow
//! map needs the light of the stars the sky draw does not show, so it needs
//! every star's luminosity and temperature in expectation, not one draw.
//! This is the same quadrature as the count tree's class shares (Y1): the
//! IMF on three grids (the bulk, the brightest per cent and per mille) by
//! log-age bins of the birth history at the place's radius. Each point
//! carries its share of the systems there, its class, luminosity and
//! temperature. Companions are not in it (fudge F36).

use crate::infall::GYR;
use crate::layers::{span_of, ByAge};
use crate::stars::{imf_quantile, Stars};
use sse_core::math as m;

/// One point of the quadrature: its share of the IMF, its age bin and what
/// a star of its mass and age is. Nothing here depends on the place.
#[derive(Clone, Debug, PartialEq)]
pub struct LightPoint {
    /// Share of the IMF this point stands for.
    imf_share: f64,
    /// Its age bin (an index into the grid's).
    age: usize,
    /// The span of ages it falls in (`layers`), which says how thick a layer
    /// its stars lie in.
    pub span: usize,
    pub class: usize,
    pub luminosity_lsun: f64,
    pub teff_k: f64,
}

/// The quadrature's points at one time, the same at every place: a place
/// only weighs them (`Stars::light_weights`), so the stars' states are
/// worked once for the whole sky.
#[derive(Clone, Debug, PartialEq)]
pub struct LightGrid {
    t_now: f64,
    /// Ends of the age bins, youngest first.
    age_edges: Vec<f64>,
    pub points: Vec<LightPoint>,
}

impl Stars<'_> {
    /// The quadrature points at time `t_myr`. Points with no light (remnants
    /// too faint to matter, black holes) have zero luminosity.
    pub fn light_grid(&self, t_myr: f64) -> LightGrid {
        let p = &self.params;
        let t_now = t_myr / 1000.0;
        let oldest = (t_now - self.env.disc.t_start_gyr).max(1e-3);
        let age_edges = crate::layers::age_edges(oldest * GYR, 48).into_iter();
        let age_edges: Vec<f64> = age_edges.map(|e| e / GYR).collect();
        let ages: Vec<f64> = age_edges
            .windows(2)
            .map(|e| {
                if e[0] > 0.0 {
                    m::sqrt(e[0] * e[1])
                } else {
                    0.5 * e[1]
                }
            })
            .collect();
        let spans: Vec<usize> = ages.iter().map(|a| span_of(*a * GYR)).collect();
        let mut points = vec![];
        for (lo, hi, nm) in [(0.0, 0.99, 256), (0.99, 0.999, 128), (0.999, 1.0, 128)] {
            let du = (hi - lo) / nm as f64;
            for i in 0..nm {
                let u = lo + (i as f64 + 0.5) * du;
                let mass = imf_quantile(p, u);
                for (k, age) in ages.iter().enumerate() {
                    let s = p.state(mass, *age);
                    points.push(LightPoint {
                        imf_share: du,
                        age: k,
                        span: spans[k],
                        class: p.class_of(s.luminosity_lsun),
                        luminosity_lsun: s.luminosity_lsun,
                        teff_k: s.teff_k,
                    });
                }
            }
        }
        LightGrid {
            t_now,
            age_edges,
            points,
        }
    }

    /// Each point's share of the systems of its own span of ages at
    /// galactocentric radius `r_kpc`, from the birth history there (each
    /// span's shares sum to 1; 0 for the unborn).
    pub fn light_weights(&self, grid: &LightGrid, r_kpc: f64) -> Vec<f64> {
        let (cdf, acc) = self.birth_cdf_at(r_kpc, grid.t_now);
        let born_by = |t: f64| crate::stars::birth_share(&cdf, acc, t);
        let shares: Vec<f64> = grid
            .age_edges
            .windows(2)
            .map(|e| (born_by(grid.t_now - e[0]) - born_by(grid.t_now - e[1])).max(0.0))
            .collect();
        let mut out: Vec<f64> = grid
            .points
            .iter()
            .map(|q| q.imf_share * shares.get(q.age).copied().unwrap_or(0.0))
            .collect();
        let mut total = ByAge::default();
        for (q, w) in grid.points.iter().zip(&out) {
            total[q.span] += w;
        }
        for (q, w) in grid.points.iter().zip(out.iter_mut()) {
            if total[q.span] > 0.0 {
                *w /= total[q.span];
            }
        }
        out
    }
}
