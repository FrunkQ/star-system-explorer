//! GU3c: running rivers (ground design 4.2). The wear (S3, `wear.rs`)
//! already routes every plate cell's run-off downhill; this keeps that net
//! and, for a site, turns the drainage lines that cross it into channels.
//! No new flow run: each channel follows the line from a drainage cell to
//! the cell it drains to, nudged sideways onto the lowest floor ground, and
//! is sized by lookups on the discharge the wear gave it:
//!
//! - width and depth at bankfull by Parker et al. 2007's relations, which
//!   carry gravity explicitly (B, H ∝ Q^0.4 g^-0.2); the water below bankfull
//!   by Leopold and Maddock 1953's at-a-station powers;
//! - style by slope: steep above the step-pool slope (Montgomery and
//!   Buffington 1997), braided above the braid line of Leopold and Wolman
//!   1957, meandering well below it, straight between;
//! - state: flowing where the world is wet now and its liquid is above its
//!   freezing point, frozen below it, dry beds where the world was wet only
//!   in the past (the discharge of its last wet epoch made the bed);
//! - whether the bed moves: the Shields stress H S / (R D), R = ρ_grain /
//!   ρ_liquid − 1, so ice grains in methane move where rock in water would
//!   not (Burr et al. 2006).
//!
//! The kernel's tiles do not change: a channel is far narrower than a plate
//! cell, and the baked ground (GU2) carves and fills it.

use super::Atlas;
use crate::ground::{GroundWorld, RiverSettings};
use serde::{Deserialize, Serialize};
use sse_core::math as m;

const NONE: u32 = u32::MAX;

/// The wear's drainage, per plate cell.
#[derive(Clone, Debug)]
pub struct RiverNet {
    receiver: Vec<u32>,
    /// The donor with the largest drainage area (the main stem), or NONE.
    main_donor: Vec<u32>,
    /// m³/s, the mean of the last wet epoch.
    q_m3_s: Vec<f64>,
    /// Land, not a lake or a filled pit, drained enough to carry a channel,
    /// and wet at some time.
    bed: Vec<bool>,
    /// A river now (the wear's own flag: the world has its liquid today).
    now: Vec<bool>,
    /// Myr since the last wet epoch (0 while wet now).
    dry_for_myr: f64,
}

impl RiverNet {
    /// The net of a worn world, or None where it never had running liquid.
    /// `channel_area_m2` is the drainage area a channel needs (the wear's
    /// river threshold).
    pub fn from_wear(w: &crate::wear::Wear, channel_area_m2: f64) -> Option<Self> {
        let last_wet = w
            .epochs
            .iter()
            .filter(|e| e.wet)
            .map(|e| e.t_myr)
            .next_back()?;
        let nc = w.heights.len();
        if w.receiver.len() != nc || w.discharge.len() != nc || w.area_m2.len() != nc {
            return None;
        }
        let sea = w.sea_level_raw_m.is_some();
        let land = |c: usize| !sea || w.heights[c] >= 0.0;
        let yr = crate::creep::YR_S;
        let q_m3_s: Vec<f64> = w.discharge.iter().map(|q| q / yr).collect();
        let bed: Vec<bool> = (0..nc)
            .map(|c| {
                land(c)
                    && !w.lake[c]
                    && !w.pit[c]
                    && w.area_m2[c] >= channel_area_m2
                    && q_m3_s[c] > 0.0
                    && w.receiver[c] as usize != c
            })
            .collect();
        let mut main_donor = vec![NONE; nc];
        for (c, &is_bed) in bed.iter().enumerate() {
            let rc = w.receiver[c] as usize;
            if rc == c || !is_bed {
                continue;
            }
            let cur = main_donor[rc];
            if cur == NONE || w.area_m2[c] > w.area_m2[cur as usize] {
                main_donor[rc] = c as u32;
            }
        }
        Some(RiverNet {
            receiver: w.receiver.clone(),
            main_donor,
            q_m3_s,
            bed,
            now: w.river.clone(),
            dry_for_myr: if sea {
                0.0
            } else {
                (w.epoch_myr - last_wet).max(0.0)
            },
        })
    }

    /// Whether a channel runs in the cell.
    pub(super) fn bed(&self, c: usize) -> bool {
        self.bed[c]
    }

    /// The cell it drains to.
    pub(super) fn receiver(&self, c: usize) -> usize {
        self.receiver[c] as usize
    }

    /// Its mean flow, m³/s.
    pub(super) fn flow_m3_s(&self, c: usize) -> f64 {
        self.q_m3_s[c]
    }

    /// Whether any of its channels runs now.
    pub(super) fn runs_now(&self) -> bool {
        self.now.iter().any(|x| *x)
    }

    /// A channel no other channel runs into.
    pub(super) fn is_head(&self, c: usize) -> bool {
        self.main_donor[c] == NONE
    }

    /// The last cell of the stem `c` runs down: the stem ends where its
    /// receiver is not a bed or takes a larger donor (a confluence).
    fn stem_end(&self, mut c: usize) -> usize {
        for _ in 0..self.receiver.len() {
            let rc = self.receiver[c] as usize;
            if rc != c && self.bed[rc] && self.main_donor[rc] == c as u32 {
                c = rc;
            } else {
                break;
            }
        }
        c
    }

    /// Steps from `c` down to the end of its stem.
    fn steps_to_end(&self, c: usize, end: usize) -> u32 {
        let mut k = 0;
        let mut x = c;
        while x != end && k < self.receiver.len() as u32 {
            x = self.receiver[x] as usize;
            k += 1;
        }
        k
    }
}

/// One point along a channel, downstream order.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Vertex {
    pub lat_deg: f64,
    pub lon_deg: f64,
    /// The water's surface on the tiles' elevation datum, m (a frozen
    /// river's ice top; a dry bed's floor). Never rises downstream inside
    /// one river.
    pub z_m: f64,
    /// The floor ground at the line: the top of the banks, m.
    pub bank_m: f64,
    /// The water now, m (0 in a dry bed).
    pub width_m: f64,
    pub depth_m: f64,
    /// The channel the bankfull flow cut, m.
    pub channel_width_m: f64,
    pub channel_depth_m: f64,
    /// m/s, 0 when frozen or dry.
    pub speed_m_s: f64,
    /// Downstream heading, radians anticlockwise from east.
    pub heading_rad: f64,
    /// m³/s now (0 frozen or dry), and the bankfull flow that cut the channel.
    pub discharge_m3_s: f64,
    pub channel_discharge_m3_s: f64,
    /// Median bed grain, m, and whether the bankfull flow moves it.
    pub bed_grain_m: f64,
    pub bed_moving: bool,
}

/// One river crossing a site.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct River {
    /// The plate cell where this stem ends (stable from any window).
    pub id: u32,
    /// Its place key for labels, `<grid cells per face>.<id>` (a coarser or
    /// finer survey's grid is another net).
    pub key: String,
    /// The river this one flows into, when it does.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub joins: Option<u32>,
    /// "flowing", "frozen" or "dry".
    pub state: String,
    /// "steep", "braided", "meandering" or "straight".
    pub style: String,
    /// The liquid that runs or lies frozen in it (none in a dry bed).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub liquid: Option<String>,
    /// Myr since a dry bed last ran.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dry_for_myr: Option<f64>,
    /// The reach's slope (drop over run between drainage cells).
    pub slope: f64,
    pub vertices: Vec<Vertex>,
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn unit(a: [f64; 3]) -> [f64; 3] {
    let l = m::sqrt(dot(a, a)).max(1e-300);
    [a[0] / l, a[1] / l, a[2] / l]
}

fn angle(a: [f64; 3], b: [f64; 3]) -> f64 {
    m::atan2(m::sqrt(dot(cross(a, b), cross(a, b))), dot(a, b))
}

/// The point a share `t` along the great circle from `a` to `b`.
fn along(a: [f64; 3], b: [f64; 3], t: f64) -> [f64; 3] {
    let w = angle(a, b);
    if w < 1e-12 {
        return a;
    }
    let s = m::sin(w);
    let (ka, kb) = (m::sin((1.0 - t) * w) / s, m::sin(t * w) / s);
    unit([
        ka * a[0] + kb * b[0],
        ka * a[1] + kb * b[1],
        ka * a[2] + kb * b[2],
    ])
}

/// The nearest angle from `p` to the arc from `a` to `b`.
fn to_arc(p: [f64; 3], a: [f64; 3], b: [f64; 3]) -> f64 {
    let n = unit(cross(a, b));
    let q = [
        p[0] - dot(p, n) * n[0],
        p[1] - dot(p, n) * n[1],
        p[2] - dot(p, n) * n[2],
    ];
    let q = unit(q);
    let w = angle(a, b);
    if angle(a, q) <= w && angle(q, b) <= w {
        angle(p, q)
    } else {
        angle(p, a).min(angle(p, b))
    }
}

fn lat_lon(d: [f64; 3]) -> (f64, f64) {
    (
        m::asin(d[2].clamp(-1.0, 1.0)).to_degrees(),
        m::atan2(d[1], d[0]).to_degrees(),
    )
}

fn dir(lat: f64, lon: f64) -> [f64; 3] {
    let (la, lo) = (lat.to_radians(), lon.to_radians());
    [m::cos(la) * m::cos(lo), m::cos(la) * m::sin(lo), m::sin(la)]
}

/// Channel size at bankfull flow `q` (m³/s) on grains `d` (m) at gravity
/// `g`: (width, depth), m (Parker et al. 2007).
pub fn bankfull(rs: &RiverSettings, q: f64, d: f64, g: f64) -> (f64, f64) {
    let qhat = q / (m::sqrt(g * d) * d * d);
    let base = m::pow(q, 0.4) * m::pow(g, -0.2);
    (
        rs.width_coeff * base * m::pow(qhat, rs.width_shape),
        rs.depth_coeff * base * m::pow(qhat, rs.depth_shape),
    )
}

/// The style of a reach of slope `s` carrying bankfull `q`.
pub fn style(rs: &RiverSettings, q: f64, s: f64) -> &'static str {
    let braid = rs.braid_coeff * m::pow(q.max(1e-6), rs.braid_power);
    if s >= rs.steep_slope {
        "steep"
    } else if s >= braid {
        "braided"
    } else if s < rs.meander_share * braid {
        "meandering"
    } else {
        "straight"
    }
}

/// The rivers crossing the window of `radius_m` round a site, clipped to it
/// (each keeps one vertex past the edge so its line reaches it).
pub fn at_site(world: &GroundWorld, lat_deg: f64, lon_deg: f64, radius_m: f64) -> Vec<River> {
    let a: &Atlas = world.atlas;
    let Some(ps) = a.plates.as_ref() else {
        return vec![];
    };
    let Some(net) = ps.net.as_ref() else {
        return vec![];
    };
    let rs = &world.gs.rivers;
    let r = a.radius_m;
    let site = dir(lat_deg, lon_deg);
    // RV1: a river runs along its valley's floor, which wanders off the
    // straight line between two cells.
    let valleys = ps.valleys.as_deref();
    let strays = valleys.map_or(0.0, |v| v.most_wander_m());
    let reach = (radius_m + 2.0 * rs.snap_m + strays) / r;
    // Cells whose line to their receiver passes near the site. A line is
    // at most a few cells long, so a cell farther than a few spacings is
    // skipped before the arc test.
    let nc = ps.grid.dirs.len();
    let cell_ang = m::sqrt(4.0 * m::PI / nc as f64);
    let near = reach + 3.0 * cell_ang;
    let mut segs: Vec<(u32, u32, usize)> = vec![]; // (stem end, steps to end, cell)
    for c in 0..nc {
        if !net.bed[c] || angle(site, ps.grid.dirs[c]) > near {
            continue;
        }
        let rc = net.receiver[c] as usize;
        if to_arc(site, ps.grid.dirs[c], ps.grid.dirs[rc]) > reach {
            continue;
        }
        let end = net.stem_end(c);
        segs.push((end as u32, net.steps_to_end(c, end), c));
    }
    // Upstream first within a stem; stems by id.
    segs.sort_by(|x, y| x.0.cmp(&y.0).then(y.1.cmp(&x.1)));
    let liquid = world.liquid.clone();
    let freeze_k = liquid.as_deref().and_then(|l| {
        world
            .surf
            .climate
            .substances
            .iter()
            .find(|s| s.name == l)
            .map(|s| (s.triple_k, s.condensed_kg_m3))
    });
    let band = world.band(lat_deg);
    let grain_rho = rs
        .grain_density_kg_m3
        .get(if a.ice_ground { "ice" } else { "rock" })
        .copied()
        .unwrap_or(2650.0);
    let g = world.gravity;
    let mut heights = a.heights(world.floor_level);
    let step = (rs.step_floors * world.floor_m).max(1.0);
    let mut out: Vec<River> = vec![];
    let mut i = 0;
    while i < segs.len() && out.len() < rs.most_rivers {
        let id = segs[i].0;
        let mut j = i;
        while j < segs.len() && segs[j].0 == id {
            j += 1;
        }
        let end = id as usize;
        let rc_end = net.receiver[end] as usize;
        let joins = (net.bed[rc_end] && rc_end != end).then(|| net.stem_end(rc_end) as u32);
        let now = net.now[end];
        // Frozen only where the warmest season stays at or below the
        // liquid's freezing point (a river that thaws in summer runs; the
        // read has no season on the clock yet).
        let warmest = band.t_k + 0.5 * band.year_swing_k;
        let state = match (now, freeze_k) {
            (true, Some((tf, _))) if warmest.is_finite() && warmest <= tf => "frozen",
            (true, _) => "flowing",
            _ => "dry",
        };
        // The liquid's density for the bed's Shields stress: today's where
        // it runs, water's for a dry bed (the past liquid is not recorded).
        let rho_l = freeze_k.map(|x| x.1).filter(|x| *x > 0.0).unwrap_or(1000.0);
        let big_r = (grain_rho / rho_l - 1.0).max(1e-3);
        let mut verts: Vec<Vertex> = vec![];
        let mut slope_sum = 0.0;
        let mut nseg = 0.0;
        let mut q_main = 0.0;
        for &(_, _, c) in &segs[i..j] {
            let rc = net.receiver[c] as usize;
            let (pa, pb) = (ps.grid.dirs[c], ps.grid.dirs[rc]);
            let len = angle(pa, pb) * r;
            // The drop to the receiver, to the shore where it lies under
            // the sea (the sea floor's fall is not the river's).
            let h_rc = if ps.oceans {
                ps.heights[rc].max(0.0)
            } else {
                ps.heights[rc]
            };
            let s_reach = ((ps.heights[c] - h_rc) / len.max(1.0)).max(1e-5);
            let q_mean = net.q_m3_s[c];
            let q_bf = q_mean * rs.bankfull_over_mean;
            let gravel = &world.gs.grains;
            let slope_deg = m::atan(s_reach).to_degrees();
            let d50 =
                gravel.gravel_m * (slope_deg / gravel.gravel_slope_deg.max(1e-6)).clamp(0.1, 10.0);
            let (bw, bh) = bankfull(rs, q_bf, d50, g);
            if bw.is_nan() || bw < rs.least_width_m {
                continue;
            }
            slope_sum += s_reach;
            nseg += 1.0;
            q_main = q_bf;
            let moving = bh * s_reach / (big_r * d50) >= rs.shields_threshold;
            let (w_now, h_now, q_now) = match state {
                "flowing" | "frozen" => {
                    let k = (q_mean / q_bf.max(1e-30)).min(1.0);
                    (
                        bw * m::pow(k, rs.station_width_power),
                        bh * m::pow(k, rs.station_depth_power),
                        q_mean,
                    )
                }
                _ => (0.0, 0.0, 0.0),
            };
            let speed = if state == "flowing" && w_now * h_now > 0.0 {
                q_now / (w_now * h_now)
            } else {
                0.0
            };
            // Points along the line at the step, the far end left to the
            // next reach (or added at the stem's end).
            let n = m::ceil(len / step).max(1.0) as i64;
            let nrm = unit(cross(pa, pb));
            let snap = |t: f64, hs: &mut super::Heights| -> ([f64; 3], f64) {
                let p = along(pa, pb, t);
                if let Some(v) = valleys {
                    let p = v.on_ground(p);
                    return (p, hs.at(p));
                }
                // Taper to the cell points so reaches meet at confluences.
                let taper = ((t.min(1.0 - t) * len) / (2.0 * rs.snap_m).max(1.0)).min(1.0);
                let span = rs.snap_m * taper;
                let mut best = (p, hs.at(p));
                if span >= step * 0.5 {
                    let k = 4i64;
                    for o in -k..=k {
                        if o == 0 {
                            continue;
                        }
                        let off = span * o as f64 / k as f64 / r;
                        let q = unit([
                            p[0] + off * nrm[0],
                            p[1] + off * nrm[1],
                            p[2] + off * nrm[2],
                        ]);
                        let h = hs.at(q);
                        if h < best.1 {
                            best = (q, h);
                        }
                    }
                }
                best
            };
            let last_reach = c == end;
            let top = if last_reach { n } else { n - 1 };
            // Only the points near the window, and one either side.
            let win = (radius_m + step) / r;
            let mut picked: Vec<i64> = vec![];
            for k in 0..=top {
                let p = along(pa, pb, k as f64 / n as f64);
                if angle(site, p) <= win + (rs.snap_m + strays) / r {
                    picked.push(k);
                }
            }
            for &k in &picked {
                let t = k as f64 / n as f64;
                let (p, h) = snap(t, &mut heights);
                let (la, lo) = lat_lon(p);
                verts.push(Vertex {
                    lat_deg: la,
                    lon_deg: lo,
                    z_m: 0.0,
                    bank_m: h,
                    width_m: w_now,
                    depth_m: h_now,
                    channel_width_m: bw,
                    channel_depth_m: bh,
                    speed_m_s: speed,
                    heading_rad: 0.0,
                    discharge_m3_s: q_now,
                    channel_discharge_m3_s: q_bf,
                    bed_grain_m: d50,
                    bed_moving: moving,
                });
            }
        }
        // A river ends at its mouth: the first point whose floor lies under
        // the sea (heights are from sea level on a wet world).
        if ps.oceans {
            if let Some(k) = verts.iter().position(|v| v.bank_m < 0.0) {
                verts.truncate(k + 1);
            }
        }
        // Clip to the window, one vertex past each edge.
        let inside: Vec<bool> = verts
            .iter()
            .map(|v| angle(site, dir(v.lat_deg, v.lon_deg)) * r <= radius_m)
            .collect();
        let (Some(f), Some(l)) = (
            inside.iter().position(|x| *x),
            inside.iter().rposition(|x| *x),
        ) else {
            i = j;
            continue;
        };
        let mut v: Vec<Vertex> = verts[f.saturating_sub(1)..(l + 2).min(verts.len())].to_vec();
        // Headings, then the water's surface: below the banks by the
        // channel's spare depth, held level where the floor rises so the
        // liquid never runs uphill.
        let ds: Vec<[f64; 3]> = v.iter().map(|x| dir(x.lat_deg, x.lon_deg)).collect();
        for k in 0..v.len() {
            let (p, q) = if k + 1 < v.len() {
                (ds[k], ds[k + 1])
            } else if k > 0 {
                (ds[k - 1], ds[k])
            } else {
                (ds[k], ds[k])
            };
            let east = unit(cross([0.0, 0.0, 1.0], ds[k]));
            let north = cross(ds[k], east);
            let t = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
            v[k].heading_rad = m::atan2(dot(t, north), dot(t, east));
        }
        let mut hold = f64::INFINITY;
        for x in v.iter_mut() {
            let z = match state {
                "dry" => x.bank_m - x.channel_depth_m,
                _ => x.bank_m - (x.channel_depth_m - x.depth_m),
            };
            hold = hold.min(z);
            x.z_m = hold;
        }
        out.push(River {
            id,
            key: format!("{}.{id}", ps.grid.n),
            joins,
            state: state.into(),
            style: style(rs, q_main, slope_sum / nseg).into(),
            liquid: if state == "dry" { None } else { liquid.clone() },
            dry_for_myr: (state == "dry").then_some(net.dry_for_myr),
            slope: slope_sum / nseg,
            vertices: v,
        });
        i = j;
    }
    out
}

#[cfg(test)]
#[path = "rivers_tests.rs"]
mod tests;
