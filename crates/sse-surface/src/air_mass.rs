//! SE1: whose air a place breathes, the share of the air over each cell of a world that has come over land.
//!
//! Air takes on the ground beneath it over one time while the prevailing wind carries it along and storms stir it
//! every way (McKinnon, Stine and Huybers 2013). In the lengths of block `sse.surface.air_mass_reach`, E east and W
//! west, the share c obeys c + (E − W) ∂c/∂x − E W ∇²c = ground, and is solved here on the globe.
use sse_core::math as m;

/// Sweeps of the globe at most, and the change in a share that counts as settled (a quarter of the byte it is kept in).
const SWEEPS: usize = 400;
const SETTLED: f64 = 1.0e-3;

/// The share of the air over each cell that has come over land, for rows from south to north and `ground` in each
/// cell from 0 (sea) to 1 (land). `tall_m` is a cell's height along its meridian; `reach_m` how far each row's air
/// is carried east and west before the ground remakes it.
// plumbing: solves the block's balance over a grid, a row at a time.
pub fn land_air(tall_m: f64, reach_m: &[(f64, f64)], ground: &[f64]) -> Vec<f64> {
    let rows = reach_m.len();
    let n = ground.len() / rows.max(1);
    let mut c = ground.to_vec();
    if n == 0 {
        return c;
    }
    // How wide a parallel is against the equator, at the rows' middles and the edges between them.
    let lat = |edge: f64| (edge / rows as f64 - 0.5) * m::PI;
    let wide = |i: usize| m::cos(lat(i as f64 + 0.5));
    let side = |i: usize| m::cos(lat(i as f64));
    let mut lo = vec![0.0; n];
    let mut di = vec![0.0; n];
    let mut up = vec![0.0; n];
    let mut r = vec![0.0; n];
    for sweep in 0..SWEEPS {
        let mut moved = 0.0_f64;
        for k in 0..rows {
            let i = if sweep % 2 == 0 { k } else { rows - 1 - k };
            let (east, west) = reach_m[i];
            let cell = tall_m * wide(i);
            let blow = (east - west) / cell;
            let stir = east * west / (cell * cell);
            let over = east * west / (tall_m * tall_m * wide(i));
            let north = if i + 1 < rows {
                over * side(i + 1)
            } else {
                0.0
            };
            let south = if i > 0 { over * side(i) } else { 0.0 };
            lo.fill(-(stir + blow.max(0.0)));
            up.fill(-(stir + (-blow).max(0.0)));
            di.fill(1.0 + 2.0 * stir + blow.abs() + north + south);
            for (j, x) in r.iter_mut().enumerate() {
                let q = i * n + j;
                *x = ground[q];
                if i + 1 < rows {
                    *x += north * c[q + n];
                }
                if i > 0 {
                    *x += south * c[q - n];
                }
            }
            crate::rain::around(&lo, &mut di, &up, &mut r);
            for (x, now) in c[i * n..(i + 1) * n].iter_mut().zip(&r) {
                moved = moved.max((now - *x).abs());
                *x = *now;
            }
        }
        if moved < SETTLED {
            break;
        }
    }
    c
}

#[cfg(test)]
mod tests {
    use super::*;

    const CELL: f64 = 100.0e3;

    /// One band of 72 cells of 100 km at the equator, land in cells 20 to 39.
    fn band(east: f64, west: f64) -> Vec<f64> {
        let ground: Vec<f64> = (0..72)
            .map(|j| f64::from(u8::from((20..40).contains(&j))))
            .collect();
        land_air(CELL, &[(east, west)], &ground)
    }

    /// PQ15: air that has crossed a continent keeps its land temperature out over the sea downwind, and sea air keeps
    /// the sea's over the windward coast.
    #[test]
    fn air_off_a_continent_carries_its_land_downwind() {
        let c = band(1.0e6, 0.0);
        assert!(c[40] > 0.7 && c[19] < 0.05, "{} {}", c[40], c[19]);
        assert!(c[39] > c[21] && c[60] < 0.2 * c[40]);
        let back = band(0.0, 1.0e6);
        assert!(back[19] > 0.7 && back[40] < 0.05);
        // Air that goes nowhere is its own ground's.
        let still = band(0.0, 0.0);
        assert!(still[25] == 1.0 && still[45] == 0.0);
        // A world of land alone has land air alone.
        let all = land_air(CELL, &[(6.0e5, 4.0e5); 9], &[1.0; 90]);
        assert!(all.iter().all(|c| (c - 1.0).abs() < 1e-9));
    }

    /// SE1: where the prevailing wind dies away between two belts, storms still bring sea air ashore from both sides,
    /// so the middle of such a band is no more a continent than the belts beside it.
    #[test]
    fn storms_bring_sea_air_ashore_where_the_wind_dies() {
        let c = band(6.0e5, 6.0e5);
        assert!(c[20] < 0.65 && c[39] < 0.65, "{} {}", c[20], c[39]);
        assert!((c[25] - c[34]).abs() < 1e-3 && c[30] > c[21]);
        // On the globe: a broad continent, winds from the west north of a still row and from the east south of it.
        let (rows, n) = (45, 90);
        let ground: Vec<f64> = (0..rows * n)
            .map(|q| f64::from(u8::from((20..45).contains(&(q % n)))))
            .collect();
        let reach: Vec<(f64, f64)> = (0..rows)
            .map(|i| sse_climate::ebm::air_reach(1.8e6, (i as f64 - 30.0) * 0.5, 2.16e5))
            .collect();
        let c = land_air(4.4e5, &reach, &ground);
        let mean = |i: usize| c[i * n + 20..i * n + 45].iter().sum::<f64>() / 25.0;
        let beside = 0.5 * (mean(26) + mean(34));
        assert!((mean(30) - beside).abs() < 0.06, "{} {beside}", mean(30));
    }

    /// SE1: the closed form the climate's bands use (block `sse.climate.sea_air_inland`) is this field's own mean over
    /// the land of a band.
    #[test]
    fn the_bands_share_of_sea_air_is_the_grids_own() {
        let ground: Vec<f64> = (0..720)
            .map(|j| f64::from(u8::from((200..400).contains(&j))))
            .collect();
        for (east, west) in [(8.0e5, 4.0e5), (3.0e5, 3.0e5), (2.0e6, 1.5e5)] {
            // Fine cells, so that the grid's own smear along the wind is small.
            let c = land_air(CELL / 10.0, &[(east, west)], &ground);
            let sea = 1.0 - c[200..400].iter().sum::<f64>() / 200.0;
            let block = sse_physics::run("sse.climate.sea_air_inland", &[east, west, 2.0e6, 5.2e6])
                .unwrap()[0];
            assert!((sea - block).abs() < 0.01, "{east} {west}: {sea} {block}");
        }
    }
}
