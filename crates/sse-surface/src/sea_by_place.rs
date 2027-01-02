//! EV2: each sea place's own temperature, with the air over it, season by season, from one balance for any liquid
//! under any air. No number here is fitted to a map of Earth's seas.
//!
//! The sea takes heat from the air over it, is carried by the gyres and the overturning (`ocean_cover::sea_field`) and
//! by the drift the wind drives at its surface, and keeps part of last season's warmth. Where that drift parts (along
//! a coast the wind blows down, or under the easterlies where the turning changes sides) water rises from below: cold
//! where the warm layer is thin, which is at the east of a sea whose easterlies pile its warm water up in the west.
//!
//! The air takes the temperature of the ground and the sea beneath it while the winds carry it on (the share law of
//! `air_mass`), so it brings a continent's winter out over the sea downwind.
use sse_climate::{ebm, sea_air, Climate, ClimateSettings};
use sse_core::math as m;

/// The currents' water through each cell's north and east faces, and rising into it from below, m³/s.
pub struct Flow {
    pub north: Vec<f64>,
    pub east: Vec<f64>,
    pub up: Vec<f64>,
}

/// The grid: rows from the south, cells `tall_m` along the meridian.
pub struct Grid<'a> {
    pub nlat: usize,
    pub nlon: usize,
    pub tall_m: f64,
    pub liquid: &'a [bool],
}

/// Sweeps of one season at most, and the change that counts as settled, K.
const SWEEPS: usize = 60;
const SETTLED: f64 = 0.05;

/// What a row's belt is doing in one season.
struct Row {
    band: f64,
    /// The land's warmth over the sea's, K.
    land: f64,
    /// Wind aloft toward the east, and along the ground toward the north, m/s.
    east: f64,
    north: f64,
    /// The wind's push on the sea, east and north, N/m².
    stress: [f64; 2],
    /// Share of the air's own warmth the sea takes on.
    follows: f64,
    /// Warmth of the water under the warm layer, K, and how fast that layer deepens westward, m² per m.
    deep: f64,
    slope: f64,
}

/// Each sea cell's temperature by season, K (land cells hold their belt's). None where the world lacks what it needs.
pub fn temperatures(
    cs: &ClimateSettings,
    kc: &Climate,
    grid: &Grid,
    flow: &Flow,
    floor_k: f64,
) -> Option<Vec<Vec<f64>>> {
    let (g, oc) = (kc.ocean.as_ref()?, cs.ocean.as_ref()?);
    let c = &kc.conditions;
    let liquid = ebm::liquid(cs, c)?;
    let law = |id: &str| sse_physics::law(id).ok();
    let turning = law("sse.climate.turning_push")?;
    let slope = law("sse.ocean.warm_layer_slope")?;
    let cold = law("sse.ocean.cold_water_share")?;
    let exchange = law("sse.ocean.sea_air_exchange_flow")?;
    let eddy = law("sse.ocean.eddy_exchange_flow")?;
    let followed = law("sse.ocean.air_warmth_followed")?;
    let pull = law("sse.ocean.wind_stress")?;

    let (nlat, nlon, dy) = (grid.nlat, grid.nlon, grid.tall_m);
    let (nc, ns) = (nlat * nlon, kc.seasons.len());
    let liq = grid.liquid;
    let edge = |i: usize| (i as f64 / nlat as f64 - 0.5) * m::PI;
    let mid = |i: usize| edge(i) + 0.5 * m::PI / nlat as f64;
    let side: Vec<f64> = (0..=nlat).map(|i| m::cos(edge(i)).max(0.0) * dy).collect();
    let dx: Vec<f64> = (0..nlat).map(|i| (m::cos(mid(i)) * dy).max(1.0)).collect();
    let deg = |i: usize| mid(i).to_degrees();

    // The air: how long the ground takes to remake it, how far storms stir it meanwhile, and what it loses to space.
    let stir = ebm::air_stirring(cs, c);
    let remade_s = sse_climate::still_air::air_remade_s(cs, c, &kc.circulation);
    let (e1, w1) = ebm::air_reach(stir, 1.0, remade_s);
    let stirred_m2 = e1 * w1;
    let cp = sse_climate::air_heat::air_cp(cs, c, c.t_surface_k);
    let holds = cp * c.column_kg_m2();
    let x = [ebm::coefficients(cs, c).1, remade_s, holds];
    let lost = sse_physics::run("sse.surface.air_lost_to_space", &x).map_or(0.0, |v| v[0]);

    // How a push on the sea's top water turns, row by row.
    let omega = c.omega();
    let turn = |lat: f64, drag: f64| -> [f64; 2] {
        let mut o = [0.0; 2];
        let _ = turning.run_into(&[omega, lat, drag], &mut o);
        o
    };
    let sea_turn: Vec<[f64; 2]> = (0..nlat)
        .map(|i| turn(mid(i), oc.top_water_drag_per_s))
        .collect();
    let rho = liquid.condensed_kg_m3.max(1e-6);
    // The northward stress of the inflow, from the air's hold on the sea.
    let grip = sea_air::steady_exchange(cs, c, &kc.circulation);
    let air_density = sse_climate::saltation::air_density_of(c, c.t_surface_k);
    // Water that sinks under the easterlies' poleward side and the westerlies' near side, at its winter warmth, lies
    // under the warm layer nearer the equator.
    let year = |i: usize| kc.lerp(&g.stress_n_m2, deg(i));
    let winter: Vec<f64> = (0..nlat)
        .map(|i| {
            let t = kc.seasons.iter().map(|s| kc.lerp(&s.t_sea_k, deg(i)));
            t.fold(f64::INFINITY, f64::min).max(floor_k)
        })
        .collect();
    let track = kc
        .circulation
        .storm_tracks_deg
        .first()
        .copied()
        .unwrap_or(90.0);
    let drift = |i: usize| -year(i) / rho * sea_turn[i][1] * dx[i];
    let sunk = |north: bool| -> f64 {
        let (mut sum, mut weight) = (0.0, 0.0);
        for i in 1..nlat - 1 {
            if (deg(i) > 0.0) != north || deg(i).abs() > track {
                continue;
            }
            // The turning blows up at the equator, where water only rises.
            let down = -(0.5 * (drift(i + 1) - drift(i - 1))).min(0.0);
            let open = (0..nlon).filter(|j| liq[i * nlon + j]).count() as f64 / nlon as f64;
            sum += down * open * winter[i];
            weight += down * open;
        }
        if weight > 0.0 {
            sum / weight
        } else {
            floor_k
        }
    };
    let deep = [sunk(false), sunk(true)];

    let laws = sea_air::Laws::take()?;
    let rows: Vec<Vec<Row>> = kc
        .seasons
        .iter()
        .map(|s| {
            let belt = ebm::overturning(cs, liquid, c, &s.lat_deg, &s.t_k);
            let seas = sea_air::Seas {
                cs,
                c,
                liquid,
                spread: s.d_w_m2_k,
                lat: &s.lat_deg,
                t: &s.t_k,
                belt: &belt,
            };
            let inflow = seas.inflow(&laws);
            (0..nlat)
                .map(|i| {
                    let under = kc.circulation.under(belt.rises_deg, deg(i));
                    let band = kc.lerp(&s.t_sea_k, deg(i)).max(floor_k);
                    let stress = kc.lerp(&g.stress_n_m2, under);
                    let deep = deep[usize::from(deg(i) > 0.0)].min(band);
                    let north = kc.lerp(&inflow, deg(i));
                    let across = [air_density, 1.0, kc.lerp(&grip, deg(i)) * north];
                    Row {
                        band,
                        land: kc.lerp(&s.t_land_k, deg(i)) - band,
                        east: kc.circulation.pattern_wind(under),
                        north,
                        stress: [stress, pull.run1(&across).unwrap_or(0.0)],
                        follows: followed
                            .run1(&[
                                cp,
                                liquid.latent_j_kg,
                                sse_climate::ocean::saturation_slope(liquid, c, band),
                                cs.moisture.humidity,
                            ])
                            .unwrap_or(1.0),
                        deep,
                        slope: slope
                            .run1(&[
                                -stress * kc.circulation.spin_sign,
                                rho,
                                c.gravity_m_s2,
                                band - deep,
                            ])
                            .unwrap_or(0.0),
                    }
                })
                .collect()
        })
        .collect();
    // How far each cell lies from the coast its warm water is blown from, m; none where no coast stands.
    let mut from_coast = vec![f64::INFINITY; nc];
    for i in 0..nlat {
        let row = &liq[i * nlon..(i + 1) * nlon];
        if let Some(start) = row.iter().position(|w| !w) {
            let mut x = 0.0;
            for q in 0..nlon {
                let j = if kc.circulation.spin_sign > 0.0 {
                    (start + nlon - q) % nlon
                } else {
                    (start + q) % nlon
                };
                x = if row[j] { x + dx[i] } else { 0.0 };
                from_coast[i * nlon + j] = x - 0.5 * dx[i];
            }
        }
    }
    // The water that rises: its warmth.
    let rising = |r: &[Row]| -> Vec<f64> {
        (0..nc)
            .map(|k| {
                let r = &r[k / nlon];
                if !liq[k] || !from_coast[k].is_finite() {
                    return r.band;
                }
                let x = [r.slope, from_coast[k], g.mixed_m];
                r.band + (r.deep - r.band) * cold.run1(&x).unwrap_or(0.0)
            })
            .collect()
    };

    let spread = |w: f64, l: f64| {
        eddy.run1(&[oc.eddy_diffusivity_m2_s, oc.eddy_depth_m, w, l])
            .unwrap_or(0.0)
    };
    let (across, along): (Vec<f64>, Vec<f64>) = (
        (0..nlat).map(|i| spread(dy, dx[i])).collect(),
        (0..=nlat).map(|i| spread(side[i], dy)).collect(),
    );
    let trade: Vec<f64> = (0..nlat)
        .map(|i| {
            let x = [g.at(&g.lambda_w_m2_k, deg(i)), dx[i], dy, g.heat_j_m3_k];
            exchange.run1(&x).unwrap_or(0.0)
        })
        .collect();
    let keeps: Vec<f64> = (0..nlat)
        .map(|i| g.mixed_m * dx[i] * dy * ns as f64 / g.year_s.max(1.0))
        .collect();

    let mut air = vec![0.0; nc];
    // The year's mean first, with nothing kept, then each season from the one before: a last quarter of a year to
    // forget how it began, then the year itself. Real-heights Earth stays within 0.1 K of many more years and sweeps.
    if ns == 0 {
        return None;
    }
    let mean = |f: &dyn Fn(&Row) -> f64, i: usize| {
        rows.iter().map(|r| f(&r[i])).sum::<f64>() / ns.max(1) as f64
    };
    let whole: Vec<Row> = (0..nlat)
        .map(|i| Row {
            band: mean(&|r| r.band, i),
            land: mean(&|r| r.land, i),
            east: mean(&|r| r.east, i),
            north: mean(&|r| r.north, i),
            stress: [mean(&|r| r.stress[0], i), mean(&|r| r.stress[1], i)],
            follows: mean(&|r| r.follows, i),
            deep: mean(&|r| r.deep, i),
            slope: mean(&|r| r.slope, i),
        })
        .collect();
    let mut t: Vec<f64> = (0..nc).map(|q| whole[q / nlon].band).collect();
    let mut out: Vec<Vec<f64>> = vec![];
    let mut step = Step::new(nlat, nlon);
    let before = ns.div_ceil(4);
    for turn in 0..=before + ns {
        // The season `turn` stands for, and the one before it.
        let season = (ns - before + turn).saturating_sub(1) % ns;
        let (r, r0, kept) = match turn {
            0 => (&whole, &whole, 0.0),
            1 => (&rows[season], &whole, 1.0),
            _ => (&rows[season], &rows[(season + ns - 1) % ns], 1.0),
        };
        let rising = rising(r);
        // The top water's drift, m²/s, then what crosses each face and what rises, m³/s.
        let d: Vec<(f64, f64)> = (0..nlat)
            .map(|i| {
                let [x, y] = r[i].stress.map(|s| s / rho);
                let [along, turned] = sea_turn[i];
                (along * x + turned * y, along * y - turned * x)
            })
            .collect();
        let mut east = vec![0.0; nc];
        let mut north = vec![0.0; nc];
        for q in 0..nc {
            let (i, j) = (q / nlon, q % nlon);
            let e = i * nlon + (j + 1) % nlon;
            if liq[q] && liq[e] {
                east[q] = d[i].0 * dy;
            }
            if i + 1 < nlat && liq[q] && liq[q + nlon] {
                north[q] = 0.5 * (d[i].1 + d[i + 1].1) * side[i + 1];
            }
        }
        // The sea's balance: heat in, and what each neighbour's water brings.
        for q in 0..nc {
            if !liq[q] {
                continue;
            }
            let (i, j) = (q / nlon, q % nlon);
            let (e, w) = (i * nlon + (j + 1) % nlon, i * nlon + (j + nlon - 1) % nlon);
            let south = if i > 0 { q - nlon } else { q };
            let up = if i + 1 < nlat { q + nlon } else { q };
            let mut near = [0.0; 4];
            let keeps = kept * keeps[i];
            let mut leaves = trade[i] + keeps;
            let mut heat = trade[i] * r[i].band + keeps * (t[q] + r[i].band - r0[i].band);
            let faces = [
                (flow.east[w] + east[w], w),
                (-flow.east[q] - east[q], e),
                (
                    if i > 0 {
                        flow.north[south] + north[south]
                    } else {
                        0.0
                    },
                    south,
                ),
                (
                    if i + 1 < nlat {
                        -flow.north[q] - north[q]
                    } else {
                        0.0
                    },
                    up,
                ),
            ];
            for (n, (f, _)) in near.iter_mut().zip(faces) {
                if f > 0.0 {
                    *n += f
                } else {
                    leaves -= f
                }
            }
            let rises = (east[q] - east[w]) + north[q] - if i > 0 { north[south] } else { 0.0 };
            if rises > 0.0 {
                heat += rises * rising[q]
            } else {
                leaves -= rises
            }
            if flow.up[q] > 0.0 {
                heat += flow.up[q] * r[i].band
            } else {
                leaves -= flow.up[q]
            }
            for (n, (at, f)) in [
                (w, across[i]),
                (e, across[i]),
                (south, along[i]),
                (up, along[i + 1]),
            ]
            .into_iter()
            .enumerate()
            {
                if at != q && liq[at] {
                    near[n] += f;
                    leaves += f;
                }
            }
            // Water nothing touches keeps its belt's warmth.
            let (heat, all) = if leaves > 0.0 {
                (heat, leaves)
            } else {
                (r[i].band, 1.0)
            };
            step.sea[q] = Sea {
                heat: heat / all,
                air: trade[i] * r[i].follows / all,
                near: near.map(|f| f / all),
            };
        }
        // The air's balance: the ground's warmth, carried by the winds.
        for i in 0..nlat {
            let row = i * nlon..(i + 1) * nlon;
            for (ground, sea) in step.ground[row.clone()].iter_mut().zip(&liq[row]) {
                *ground = if *sea { 0.0 } else { r[i].land };
            }
            let (x, y) = (remade_s * r[i].east / dx[i], remade_s * r[i].north / dy);
            let stir = stirred_m2 / (dx[i] * dx[i]);
            let over = |edge: usize| stirred_m2 * side[edge] / (dy * dy * dx[i]);
            let south = if i > 0 { over(i) + y.max(0.0) } else { 0.0 };
            let north = if i + 1 < nlat {
                over(i + 1) + (-y).max(0.0)
            } else {
                0.0
            };
            let (west, east) = (stir + x.max(0.0), stir + (-x).max(0.0));
            step.air[i] = Belt::new(
                1.0 + lost + west + east + south + north,
                west,
                east,
                south,
                north,
            );
        }
        step.settle(liq, r, &mut t, &mut air);
        if turn > before {
            out.push(t.clone());
        }
    }
    Some(out)
}

/// One sea cell's balance: its warmth as shares of the heat it is given, the air's own warmth, and the water from the
/// west, east, south and north.
#[derive(Clone, Copy, Default)]
struct Sea {
    heat: f64,
    air: f64,
    near: [f64; 4],
}

/// One row's air: what comes from the rows beside it, and its balance along the parallel, `d a[j] − w a[j−1] −
/// e a[j+1] = r`, split into a walk east and a walk back west (the same numbers all round, so it is done once).
#[derive(Clone, Copy, Default)]
struct Belt {
    south: f64,
    north: f64,
    gain: f64,
    east: f64,
    west: f64,
}

impl Belt {
    // plumbing: factors d − w S − e S⁻¹ as (1 − p S)(1 − q S⁻¹)/g.
    fn new(d: f64, w: f64, e: f64, south: f64, north: f64) -> Belt {
        let h = 0.5 * (d + m::sqrt((d * d - 4.0 * w * e).max(0.0)));
        Belt {
            south,
            north,
            gain: 1.0 / h,
            east: w / h,
            west: e / h,
        }
    }

    /// Solves the row in place.
    fn round(&self, r: &mut [f64]) {
        let n = r.len();
        let walk = |r: &mut [f64], p: f64, at: &dyn Fn(usize) -> usize| {
            // What the walk has gathered once it has been round and is back at its start.
            let (mut sum, mut all) = (0.0, 1.0);
            for k in 0..n {
                sum = sum * p + r[at(k)];
                all *= p;
            }
            let mut x = sum / (1.0 - all);
            for k in 0..n {
                x = x * p + r[at(k)];
                r[at(k)] = x;
            }
        };
        walk(r, self.east, &|k| k);
        walk(r, self.west, &|k| n - 1 - k);
        for x in r {
            *x *= self.gain;
        }
    }
}

struct Step {
    nlon: usize,
    sea: Vec<Sea>,
    ground: Vec<f64>,
    air: Vec<Belt>,
    line: Vec<f64>,
}

impl Step {
    fn new(nlat: usize, nlon: usize) -> Step {
        Step {
            nlon,
            sea: vec![Sea::default(); nlat * nlon],
            ground: vec![0.0; nlat * nlon],
            air: vec![Belt::default(); nlat],
            line: vec![0.0; nlon],
        }
    }

    /// The season's sea and air (`a`, less its belt's sea) in balance, from the last season's sea `t`.
    // plumbing: sweeps two linear balances, the air a row at a time, until neither moves.
    fn settle(&mut self, liq: &[bool], rows: &[Row], t: &mut [f64], a: &mut [f64]) {
        let (nlat, nlon) = (rows.len(), self.nlon);
        for sweep in 0..SWEEPS {
            let mut moved = 0.0_f64;
            for k in 0..nlat {
                let i = if sweep % 2 == 0 { k } else { nlat - 1 - k };
                let (belt, first) = (self.air[i], i * nlon);
                for (j, r) in self.line.iter_mut().enumerate() {
                    let q = first + j;
                    *r = self.ground[q]
                        + if liq[q] { t[q] - rows[i].band } else { 0.0 }
                        + if i > 0 { belt.south * a[q - nlon] } else { 0.0 }
                        + if i + 1 < nlat {
                            belt.north * a[q + nlon]
                        } else {
                            0.0
                        };
                }
                belt.round(&mut self.line);
                for (j, &now) in self.line.iter().enumerate() {
                    let q = first + j;
                    moved = moved.max((now - a[q]).abs());
                    a[q] = now;
                    if !liq[q] {
                        continue;
                    }
                    let s = &self.sea[q];
                    let new = s.heat
                        + s.air * now
                        + s.near[0] * t[if j > 0 { q - 1 } else { q + nlon - 1 }]
                        + s.near[1] * t[if j + 1 < nlon { q + 1 } else { first }]
                        + s.near[2] * t[q.saturating_sub(nlon)]
                        + s.near[3] * t[(q + nlon).min(t.len() - 1)];
                    moved = moved.max((new - t[q]).abs());
                    t[q] = new;
                }
            }
            if moved < SETTLED {
                break;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A row solved by its two walks gives back what was asked of it, all the way round.
    #[test]
    fn a_row_of_air_is_in_balance_all_the_way_round() {
        let (west, east) = (8.0, 5.5);
        let d = 1.03 + west + east + 0.7;
        let asked: Vec<f64> = (0..36).map(|j| f64::from((j * j) % 11) - 4.0).collect();
        let mut a = asked.clone();
        Belt::new(d, west, east, 0.0, 0.0).round(&mut a);
        for j in 0..36 {
            let got = d * a[j] - west * a[(j + 35) % 36] - east * a[(j + 1) % 36];
            assert!((got - asked[j]).abs() < 1e-9, "{j}: {got} {}", asked[j]);
        }
    }
}
