//! V9w7: the way along the web's strands from one place to another, for the
//! Grand Zoom to travel (Alex, 23 Dec 2026: "that travelling and zooming along
//! the filament to reach the right point before zooming in would look
//! awesome").
//!
//! The matter round both places is laid where the strands have carried it
//! (`strands.rs`) and counted on a grid; the way is the path of least cost
//! through the cells, a crowded cell being cheap to cross and an empty one
//! dear, so it keeps to the strands and crosses a void only where going round
//! costs more. A camera's path: nothing in the universe moves along it.

use crate::strands::grid_of;
use crate::web::Web;
use sse_core::math as m;
use std::cmp::Reverse;
use std::collections::BinaryHeap;

/// Nearer than this there is no travel to show, Mpc.
pub const LEAST_MPC: f64 = 15.0;
/// Cells a side of the grid the way is found on.
const CELLS: u32 = 80;
/// How much wider than the two places' separation the grid is.
const ROOM: f64 = 1.5;
/// The density an empty cell counts as and the most a full one does, over
/// the mean: how dear a void is against a strand. A wide gap sends the way
/// round by far knots and back again; a narrow one takes it straight across.
const EMPTY: f64 = 0.5;
const FULL: f64 = 2.0;
/// Points on the way, at least and at most, and the spacing aimed at, cells.
const POINTS: (usize, usize) = (8, 40);
const SPACING: f64 = 3.0;

impl Web {
    /// Places in comoving Mpc from `from` to `to` (both kept exactly) along
    /// the strands at growth D; None when they are too near to travel.
    // plumbing: the cheapest path over a grid of counts, then evened out.
    pub fn route(&self, growth: f64, from: [f64; 3], to: [f64; 3]) -> Option<Vec<[f64; 3]>> {
        let apart = dist(from, to);
        if apart < LEAST_MPC {
            return None;
        }
        let extent = ROOM * apart;
        let centre = [0, 1, 2].map(|d| 0.5 * (from[d] + to[d]));
        let cell = extent / f64::from(CELLS);
        let growths = self.octave_growths(growth, self.finest_octave(cell));
        let grid = grid_of(
            &self.strands(centre, extent, CELLS, &growths),
            extent,
            CELLS,
        );
        let n = CELLS as usize;
        let index = |p: [f64; 3]| {
            let c = [0, 1, 2]
                .map(|d| (m::floor((p[d] - centre[d] + 0.5 * extent) / cell) as usize).min(n - 1));
            (c[2] * n + c[1]) * n + c[0]
        };
        let place = |i: usize| {
            let c = [i % n, i / n % n, i / (n * n)];
            [0, 1, 2].map(|d| centre[d] + (c[d] as f64 + 0.5) * cell - 0.5 * extent)
        };
        // Costs in whole thousandths, so equal ways are equal on every device.
        let dear: Vec<u64> = grid
            .iter()
            .map(|g| (1000.0 / (EMPTY + f64::from(*g).min(FULL))) as u64 + 1)
            .collect();
        let (start, end) = (index(from), index(to));
        let mut best = vec![u64::MAX; n * n * n];
        let mut back = vec![usize::MAX; n * n * n];
        let mut open = BinaryHeap::from([Reverse((0_u64, start))]);
        best[start] = 0;
        while let Some(Reverse((cost, i))) = open.pop() {
            if i == end {
                break;
            }
            if cost > best[i] {
                continue;
            }
            let c = [i % n, i / n % n, i / (n * n)];
            for step in 0..27 {
                let s = [step % 3, step / 3 % 3, step / 9];
                let far = s.iter().filter(|x| **x != 1).count();
                if far == 0 || (0..3).any(|d| c[d] + s[d] == 0 || c[d] + s[d] > n) {
                    continue;
                }
                let j = ((c[2] + s[2] - 1) * n + c[1] + s[1] - 1) * n + c[0] + s[0] - 1;
                // The step's length, thousandths of a cell: 1, √2 or √3.
                let long = [0, 1000, 1414, 1732][far];
                let next = cost + (dear[i] + dear[j]) * long / 2000;
                if next < best[j] {
                    best[j] = next;
                    back[j] = i;
                    open.push(Reverse((next, j)));
                }
            }
        }
        let mut cells = vec![];
        let mut i = end;
        while i != start {
            cells.push(place(i));
            i = back[i];
        }
        cells.reverse();
        cells.pop();
        let mut way = vec![from];
        way.extend(cells);
        way.push(to);
        Some(evened(&way, SPACING * cell))
    }
}

// plumbing: geometry.
fn dist(a: [f64; 3], b: [f64; 3]) -> f64 {
    let d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    m::sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2])
}

/// The way rounded off (the grid's corners taken out, its ends held) and read
/// at even spacing.
// plumbing: geometry of a line.
fn evened(way: &[[f64; 3]], spacing: f64) -> Vec<[f64; 3]> {
    let mut line = way.to_vec();
    for _ in 0..6 {
        let was = line.clone();
        for i in 1..line.len() - 1 {
            line[i] = [0, 1, 2].map(|d| 0.25 * (was[i - 1][d] + 2.0 * was[i][d] + was[i + 1][d]));
        }
    }
    let mut along = vec![0.0];
    for p in line.windows(2) {
        along.push(along[along.len() - 1] + dist(p[0], p[1]));
    }
    let whole = along[along.len() - 1];
    let n = ((whole / spacing) as usize + 1).clamp(POINTS.0, POINTS.1);
    let mut k = 0;
    (0..n)
        .map(|i| {
            if i == n - 1 {
                return line[line.len() - 1];
            }
            let s = whole * i as f64 / (n - 1) as f64;
            while k + 2 < line.len() && along[k + 1] <= s {
                k += 1;
            }
            let f = (s - along[k]) / (along[k + 1] - along[k]);
            [0, 1, 2].map(|d| line[k][d] + (line[k + 1][d] - line[k][d]) * f)
        })
        .collect()
}
