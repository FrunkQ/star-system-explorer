//! IF1: ice that moves by itself. Sunlit ice turns to vapour; on a small
//! airless world each molecule flies far before it lands, so ice leaves warm
//! ground and gathers on cold ground. Dust stays behind, darkens the warm
//! ground and warms it more: a runaway that ends in ground that is black in
//! one place and white in another (Spencer and Denk 2010). Each step asks the
//! `sse.icy` blocks: dust landing (`dust_here`), the hour's warmth
//! (`hour_warmth`), ice leaving and how far it hops (`ice_leaving`), and what
//! that makes of the ground (`dust_share_step`). The map is coarse, so it is
//! only made where a hop crosses a cell of it ([`HopSettings::least_hop`]).

use crate::laws::{ask, ask_all, held};
use crate::outer_dust::OuterDust;
use crate::top_layer::TopLayer;
use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// How finely the ground is followed (base surface pack, `top_layer.hops`).
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct HopSettings {
    /// Rows of the map from pole to pole (twice as many round), steps of its
    /// history and hours of its day.
    pub rows: usize,
    pub steps: usize,
    pub hours: usize,
    /// The hop over the world's radius from which the map can follow it, and
    /// past which the vapour is lost to space instead.
    pub least_hop: f64,
    pub most_hop: f64,
}

/// What the ground of one world is under.
#[derive(Clone, Debug)]
pub struct HopWorld<'a> {
    pub sunlight_w_m2: f64,
    pub day_s: f64,
    pub gravity_m_s2: f64,
    pub radius_m: f64,
    pub age_s: f64,
    /// How far its pole leans from its star's.
    pub tilt_rad: f64,
    /// What its ragged edges are drawn from.
    pub key: u64,
    /// It keeps one face forward.
    pub keeps_face: bool,
    pub dust: &'a OuterDust,
    pub fresh_ice_kg_m2_s: f64,
    /// Water's own curve and molar mass.
    pub water: &'a sse_climate::settings::Substance,
}

/// The dark dust in the top of a world's icy ground, place by place.
#[derive(Clone, Debug, PartialEq)]
pub struct IceHops {
    rows: usize,
    /// Dust's share of the top of old ground, and how fast fresh ground gets
    /// there, a second; row by row from the south pole.
    share: Vec<f64>,
    pace: Vec<f64>,
    /// Reflectance at 650, 550 and 450 nm by dust share, evenly spaced.
    rgb: Vec<[f64; 3]>,
    pub hop_share: f64,
    key: u64,
}

const SHADES: usize = 256;
const WARMTHS: usize = 41;
const SWEEPS: usize = 8;
/// Seasons of half a year, one way the mirror of the other.
const SEASONS: usize = 4;

/// Between the entries of a list of even steps from 0 to 1.
// plumbing: reads a worked-out table between its rows.
fn between(list: &[f64], x: f64) -> f64 {
    let y = x.clamp(0.0, 1.0) * (list.len() - 1) as f64;
    let k = (y as usize).min(list.len() - 2);
    list[k] + (list[k + 1] - list[k]) * (y - k as f64)
}

impl IceHops {
    /// The settled map, or None where ice hardly moves or the map cannot
    /// follow it.
    pub fn new(s: &HopSettings, w: &HopWorld, layer: &TopLayer) -> Option<IceHops> {
        let (rows, cols) = (s.rows, 2 * s.rows);
        if rows < 4 || s.steps == 0 || s.hours == 0 || w.sunlight_w_m2 <= 0.0 || w.day_s <= 0.0 {
            return None;
        }
        let pi = core::f64::consts::PI;
        let warmth = held("sse.icy.hour_warmth");
        let leaving = held("sse.icy.ice_leaving");
        let hour = |k: usize| m::cos(2.0 * pi * (k as f64 + 0.5) / s.hours as f64);
        let gone = |t: f64| {
            let p = sse_climate::ebm::p_sat(w.water, t);
            ask_all::<3>(
                &leaving,
                &[p, t, w.water.molar_kg, w.gravity_m_s2, w.radius_m],
            )
        };
        let rgb: Vec<[f64; 3]> = (0..=SHADES)
            .map(|k| layer.rgb_with_dust(k as f64 / SHADES as f64))
            .collect();
        let green: Vec<f64> = rgb.iter().map(|x| x[1]).collect();
        // How far vapour hops from the warmest dark ground, and whether ice
        // leaves it faster than dust lands.
        let noon = ask(
            &warmth,
            &[w.sunlight_w_m2, green[SHADES], 0.0, 0.0, 1.0, w.day_s],
        );
        if noon <= 0.0 {
            return None;
        }
        let [most, hop_m, hop_share] = gone(noon);
        if !(s.least_hop..=s.most_hop).contains(&hop_share) || most < w.dust.infall_kg_m2_s {
            return None;
        }
        // Ice leaving over a whole day and its year's seasons, by row and by how bright the ground is.
        let stands: Vec<f64> = (0..SEASONS)
            .map(|k| m::asin(m::sin(w.tilt_rad) * m::cos(pi * (k as f64 + 0.5) / SEASONS as f64)))
            .collect();
        let lat = |j: usize| pi * ((j as f64 + 0.5) / rows as f64 - 0.5);
        let day_loss: Vec<Vec<f64>> = (0..rows)
            .map(|j| {
                (0..WARMTHS)
                    .map(|a| {
                        let r = a as f64 / (WARMTHS - 1) as f64;
                        let sum: f64 = (0..s.hours * SEASONS)
                            .map(|k| {
                                let (h, over) = (hour(k % s.hours), stands[k / s.hours]);
                                let x = [w.sunlight_w_m2, r, lat(j), over, h, w.day_s];
                                let t = ask(&warmth, &x);
                                if t > 0.0 {
                                    gone(t)[0]
                                } else {
                                    0.0
                                }
                            })
                            .sum();
                        sum / (s.hours * SEASONS) as f64
                    })
                    .collect()
            })
            .collect();
        // Dust landing: the front of a locked moon is -y ([`crate::atlas`]).
        let here = held("sse.icy.dust_here");
        let d = w.dust;
        let n = rows * cols;
        // From space and from the outer moons apart: the swarm's part was
        // bigger long ago.
        let landing = |space: f64, front: f64, even: f64| -> Vec<f64> {
            (0..n)
                .map(|i| {
                    let lon = 2.0 * pi * ((i % cols) as f64 + 0.5) / cols as f64;
                    let ahead = -m::cos(lat(i / cols)) * m::sin(lon);
                    let face = if w.keeps_face { 1.0 } else { 0.0 };
                    ask(&here, &[ahead, space, d.orbit_speed_m_s, front, even, face])
                })
                .collect()
        };
        let space = landing(d.infall_kg_m2_s, 0.0, 0.0);
        let moons = landing(0.0, d.front_kg_m2_s, d.even_kg_m2_s);
        let past = held("sse.icy.swarm_past");
        let mut lands = vec![0.0; n];
        let step = held("sse.icy.dust_share_step");
        let column = crate::top_layer::mixed_column();
        let film = crate::top_layer::layer_kg_m2();
        let dt = w.age_s / s.steps as f64;
        let spread = Spread::new(rows, hop_m / w.radius_m);
        let (mut top, mut below) = (vec![0.0; n], vec![0.0; n]);
        let (mut next, mut falls, mut lost) = (vec![0.0; n], vec![0.0; n], vec![0.0; n]);
        let mut leaves = vec![0.0; n];
        for k in 0..s.steps {
            let ago = w.age_s - dt * (k as f64 + 0.5);
            let times = 1.0 + d.swarm_share * (ask(&past, &[w.age_s, ago]) - 1.0);
            for (i, x) in lands.iter_mut().enumerate() {
                *x = space[i] + times * moons[i];
            }
            for (i, e) in leaves.iter_mut().enumerate() {
                *e = between(&day_loss[i / cols], between(&green, top[i])) * (1.0 - top[i]);
            }
            spread.run(&leaves, &mut falls);
            for (i, x) in lost.iter_mut().enumerate() {
                *x = leaves[i] - falls[i] - w.fresh_ice_kg_m2_s;
            }
            step.run_many(
                &[
                    &below,
                    &lands,
                    &lost,
                    &[d.dug_up_kg_m2_s],
                    &[0.0],
                    &[dt],
                    &[column],
                ],
                &mut next,
            )
            .ok()?;
            core::mem::swap(&mut below, &mut next);
            step.run_many(
                &[
                    &top,
                    &lands,
                    &lost,
                    &[d.stirred_kg_m2_s],
                    &below,
                    &[dt],
                    &[film],
                ],
                &mut next,
            )
            .ok()?;
            // The film settles within a step, and the ice it loses hangs on what it is
            // now: meet halfway, or neighbouring cells swap dark and bright for ever.
            for (x, n) in top.iter_mut().zip(&next) {
                *x = 0.5 * (*x + n);
            }
        }
        let pace = (0..n)
            .map(|i| (lands[i] + lost[i].max(0.0)) / column)
            .collect();
        Some(IceHops {
            rows,
            share: top,
            pace,
            rgb,
            hop_share,
            key: w.key,
        })
    }

    /// The ground's reflectance at 650, 550 and 450 nm in direction `dc`,
    /// open for `open_s` seconds.
    // plumbing: reads the settled map between its cells.
    pub fn rgb(&self, dc: [f64; 3], open_s: f64) -> [f64; 3] {
        let pi = core::f64::consts::PI;
        let (rows, cols) = (self.rows, 2 * self.rows);
        let dc = self.ragged(dc);
        let y = ((sse_core::sphere::latitude(dc) / pi + 0.5) * rows as f64 - 0.5)
            .clamp(0.0, (rows - 1) as f64);
        let mut x = m::atan2(dc[1], dc[0]) / (2.0 * pi) * cols as f64 - 0.5;
        if x < 0.0 {
            x += cols as f64;
        }
        let (j, i) = ((y as usize).min(rows - 2), (x as usize).min(cols - 1));
        let (v, u) = (y - j as f64, x - i as f64);
        let at = |f: &[f64]| {
            let row = |j: usize| f[j * cols + i] * (1.0 - u) + f[j * cols + (i + 1) % cols] * u;
            row(j) * (1.0 - v) + row(j + 1) * v
        };
        let share = at(&self.share) * (1.0 - m::exp(-open_s.max(0.0) * at(&self.pace)));
        let k = m::round(share.clamp(0.0, 1.0) * SHADES as f64) as usize;
        self.rgb[k.min(SHADES)]
    }

    /// A place read up to about a cell away: the ground's own unevenness
    /// makes the edge of a dark patch ragged below the map's cells (fudge
    /// register: `if1-ragged-edge`).
    // plumbing: shifts where the map is read by smooth noise.
    fn ragged(&self, dc: [f64; 3]) -> [f64; 3] {
        let cell = core::f64::consts::PI / self.rows as f64;
        let mut v = dc;
        for (k, x) in v.iter_mut().enumerate() {
            let mut size = 1.0;
            for oct in 0..5u32 {
                let p = dc.map(|c| c / (4.0 * cell * size));
                let n = crate::atlas::value_noise(self.key ^ ((k as u64 + 1) << 40), oct, p);
                *x += n * 1.2 * cell * size;
                size *= 0.5;
            }
        }
        let l = m::sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
        v.map(|x| x / l)
    }

    /// Dust's share of the top of the old ground, lowest and highest.
    pub fn span(&self) -> (f64, f64) {
        let f = |g: fn(f64, f64) -> f64, a: f64| self.share.iter().copied().fold(a, g);
        (f(f64::min, 1.0), f(f64::max, 0.0))
    }
}

/// The settled map of one world from its survey's inputs.
pub fn of_world(
    s: &crate::SurfaceSettings,
    body: &crate::Body,
    env: &crate::SurfaceEnvelope,
    opts: &crate::survey::SurveyOptions,
    age_s: f64,
) -> Option<IceHops> {
    let hops = s.top_layer.hops.as_ref()?;
    let dust = opts.outer_dust.as_ref()?;
    let fresh = opts.fresh_ice_kg_m2_s.unwrap_or(0.0).max(0.0);
    let layer = TopLayer::new(&s.top_layer, fresh, opts.belt_w_m2.unwrap_or(0.0))?;
    let world = HopWorld {
        sunlight_w_m2: crate::starlight::starlight_w_m2(
            body,
            age_s / (1.0e9 * sse_core::sheet::YR_JULIAN),
        )?,
        day_s: crate::survey::day_hours(env, body, opts.rotation_hours)?.abs() * 3600.0,
        gravity_m_s2: env.gravity_m_s2,
        radius_m: env.reference_radius_m,
        age_s,
        tilt_rad: dust.sun_tilt_rad,
        key: crate::place_hash::fnv1a32(&body.address.to_string()) as u64,
        keeps_face: env.locked,
        dust,
        fresh_ice_kg_m2_s: fresh,
        water: s.climate.substances.iter().find(|x| x.gas == "h2o")?,
    };
    IceHops::new(hops, &world, &layer)
}

/// Where vapour comes down: every molecule hops a length in a random
/// direction many times over, so what leaves is smoothed over the globe by
/// its own hop (a screened diffusion), the total kept.
// plumbing: a relaxation of the smoothing over the map's cells; the hop is the block's.
struct Spread {
    cols: usize,
    north: Vec<f64>,
    south: Vec<f64>,
    side: Vec<f64>,
    area: Vec<f64>,
}

impl Spread {
    // plumbing: the smoothing's weights between neighbouring cells of a globe.
    fn new(rows: usize, hop: f64) -> Spread {
        let pi = core::f64::consts::PI;
        let d = pi / rows as f64;
        let k = hop * hop / 4.0 / (d * d);
        let edge = |j: usize| m::cos(pi * (j as f64 / rows as f64 - 0.5)).max(0.0);
        let mid = |j: usize| m::cos(pi * ((j as f64 + 0.5) / rows as f64 - 0.5));
        let last = rows - 1;
        Spread {
            cols: 2 * rows,
            north: (0..rows)
                .map(|j| {
                    if j == last {
                        0.0
                    } else {
                        k * edge(j + 1) / mid(j)
                    }
                })
                .collect(),
            south: (0..rows)
                .map(|j| if j == 0 { 0.0 } else { k * edge(j) / mid(j) })
                .collect(),
            side: (0..rows).map(|j| k / (mid(j) * mid(j))).collect(),
            area: (0..rows).map(mid).collect(),
        }
    }

    /// `out` starts from the last answer, which moves little from step to step.
    fn run(&self, from: &[f64], out: &mut [f64]) {
        let c = self.cols;
        let rows = self.area.len();
        for _ in 0..SWEEPS {
            for j in 0..rows {
                let (n, s, e) = (self.north[j], self.south[j], self.side[j]);
                for i in 0..c {
                    let up = if j + 1 < rows {
                        out[(j + 1) * c + i]
                    } else {
                        0.0
                    };
                    let down = if j > 0 { out[(j - 1) * c + i] } else { 0.0 };
                    let sides = out[j * c + (i + 1) % c] + out[j * c + (i + c - 1) % c];
                    out[j * c + i] =
                        (from[j * c + i] + n * up + s * down + e * sides) / (1.0 + n + s + 2.0 * e);
                }
            }
        }
        let sum = |f: &[f64]| -> f64 {
            f.chunks(c)
                .zip(&self.area)
                .map(|(r, a)| a * r.iter().sum::<f64>())
                .sum()
        };
        let (a, b) = (sum(from), sum(out));
        if b > 0.0 {
            out.iter_mut().for_each(|x| *x *= a / b);
        }
    }
}

#[cfg(test)]
#[path = "ice_hops_tests.rs"]
mod tests;
