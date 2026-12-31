//! Y1: the count tree (night sky design section 4.2).
//!
//! Stars fall into classes by luminosity (`StarParams::class_edges_lsun`).
//! Since `key_version` 3 the classes are brightness bands half a magnitude
//! wide (`half_magnitude_edges`), so brightness is a depth of the tree: a
//! sky walk opens a band only out to where that band's brightest member
//! reaches the limit, and draws few stars too faint to show (one render
//! engine design, section 6; the 18 Dec measurement drew 516,000 stars to
//! keep 21,000 with the old classes, a factor of three to ten wide).
//! For each class:
//! - a **root block** (`2^tree_depth` cells on a side, 640 pc by default)
//!   gets a Poisson count from its expected number;
//! - each block splits its count among its eight children by a keyed
//!   multinomial, each child's share in proportion to its expected number,
//!   down to the 10 pc cell;
//! - at the leaf each star is drawn as G5 draws it, with its mass and birth
//!   drawn on condition of its class (keyed rejection, so the conditioning
//!   is exact).
//!
//! Splitting a Poisson count multinomially in proportion to the children's
//! expectations gives independent Poisson counts in the children (the
//! splitting property), so each cell's statistics are G5's. A sky draw then
//! walks only the branches that hold a class visible at its distance, so its
//! cost grows with the stars found and not with the volume. One star has one
//! place: the bright star a sky walk finds 1 kpc away is the same star the
//! cell draw gives when someone flies there, because both use the same keys.
//!
//! Expected numbers: a node's (`Stars::expected_in`) is the disc's column at
//! its centre by what of each age's layer (`layers`) lies between its floor
//! and its roof, and a root block's is the sum of its eight children's. A
//! cell's mean is then G5's up to the curvature of the column across each
//! node, a second-order difference (fudge F34).
//!
//! Young stars lie closer to the plane than old ones, so each class spreads
//! in height as its own ages do: a node's number of a class is its number of
//! each age by the class's share of that age. Those shares come from a
//! quadrature over the IMF and the ring's star formation history at the root
//! block's centre radius. Fudge
//! F34 records that they are held over the block, along with the normal
//! approximation of large binomials, the same one `haloes::poisson` uses
//! above 50.

use crate::infall::GYR;
use crate::layers::{span_of, ByAge, AGES_S};
use crate::stars::{birth_from, imf_quantile, StarSystem, Stars};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::{Address, Draws, Stream};
use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet};

/// A tree node: level (0 is the root block) and its index at that level.
type Node = (u32, [i64; 3]);

/// A node's split of one class's count among its children.
type Split = Vec<(Node, u64)>;

/// Which stars a tree counts: the disc's, or (GH4) the remains of the
/// galaxies this one tore apart, with their own counts and keys.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Layer {
    Disc,
    Remains,
}

/// A walk through the tree in one frame, remembering expected numbers and
/// class shares so a batch of cells shares the work.
pub struct TreeWalk<'s, 'a> {
    pub stars: &'s Stars<'a>,
    pub frame: i64,
    pub layer: Layer,
    expect: RefCell<BTreeMap<Node, ByAge>>,
    shares: RefCell<BTreeMap<[i64; 3], ClassMix>>,
    /// Splits already made, by node and class (a split is keyed, so this
    /// only saves the work).
    splits: RefCell<BTreeMap<(Node, usize), Split>>,
    /// Each IMF point's class at each age bin (`class_mix`).
    class_grid: std::cell::OnceCell<std::rc::Rc<crate::remains::ClassGrid>>,
    /// Where each class lives on the grid (`Corners`), for the leaf draws.
    corners: std::cell::OnceCell<std::rc::Rc<Corners>>,
    /// Each ring's birth history (`Stars::ring_of`), worked out once a walk.
    births: RefCell<BTreeMap<i64, std::rc::Rc<Births>>>,
}

/// A ring's births up to each date (`Stars::birth_cdf`).
type Births = Vec<(f64, f64)>;

/// The count tree's grid of mass and age: cells of the IMF's unit (three
/// grids: the bulk, the brightest per cent and per mille) by 48 age bins
/// spaced in log (48 for the class shares, `CORNER_AGES` for the corners),
/// each with the class and state of the star at its middle.
#[derive(Clone, Debug)]
pub struct ClassCells {
    /// Edges of the IMF unit's cells, 0 to 1.
    pub u_edges: Vec<f64>,
    /// Edges of the age bins, Gyr, 0 first.
    pub age_edges: Vec<f64>,
    /// Each cell's class and state, cell (i, k) at `i * ages + k`.
    pub cells: Vec<(usize, crate::stars::StarState)>,
}

/// Where each class can live on the grid: runs of IMF unit (lowest,
/// highest) in one age bin, the cells that can hold the class (`of`) and
/// every cell next to them. A leaf draws a star of a class from its prior kept to these
/// cells and keeps it if it is of the class (keyed rejection), so the draw
/// is still exactly on condition of the class while most tries land.
/// Age bins of the corners' grid.
pub(crate) const CORNER_AGES: usize = 96;

/// Cells of the IMF's unit in the corners' grid for each of the count
/// tree's: a half-magnitude band of main sequence stars is a thin slice of
/// mass, so the corners are finer in mass than in age.
pub(crate) const CORNER_SPLIT: usize = 4;

pub(crate) struct Corners {
    pub(crate) age_edges: Vec<f64>,
    pub(crate) runs: Vec<Vec<(f64, f64, usize)>>,
}

impl Corners {
    /// `Corners::of`, kept for the session: every walk at one time (each
    /// cell a system screen opens makes its own walk) shares one grid. The
    /// grid depends only on the settings and the time, so those are the
    /// key; the last few are kept.
    // plumbing: a cache keyed by the settings and the time
    pub(crate) fn kept(
        p: &crate::stars::StarParams,
        age_s: f64,
        classes: usize,
    ) -> std::rc::Rc<Corners> {
        use std::cell::RefCell;
        use std::rc::Rc;
        type Key = (String, u64, usize);
        const KEEP: usize = 4;
        thread_local! {
            static KEPT: RefCell<Vec<(Key, Rc<Corners>)>> = const { RefCell::new(Vec::new()) };
        }
        let key: Key = (
            serde_json::to_string(p).unwrap_or_default(),
            age_s.to_bits(),
            classes,
        );
        KEPT.with(|k| {
            if let Some((_, c)) = k.borrow().iter().find(|(kk, _)| *kk == key) {
                return c.clone();
            }
            let c = Rc::new(Corners::of(p, age_s, classes));
            let mut k = k.borrow_mut();
            if k.len() >= KEEP {
                k.remove(0);
            }
            k.push((key, c.clone()));
            c
        })
    }

    pub(crate) fn of(p: &crate::stars::StarParams, age_s: f64, classes: usize) -> Corners {
        let grid = p.class_cells(age_s, CORNER_AGES, CORNER_SPLIT);
        let nu = grid.u_edges.len() - 1;
        let na = grid.age_edges.len() - 1;
        // The class at every corner of every cell, as well as at its middle.
        let masses: Vec<f64> = grid.u_edges.iter().map(|u| imf_quantile(p, *u)).collect();
        let corner: Vec<usize> = masses
            .iter()
            .flat_map(|mass| {
                grid.age_edges
                    .iter()
                    .map(move |age| p.class_of(p.state(*mass, *age).luminosity_lsun))
            })
            .collect();
        let at = |i: usize, k: usize| corner[i * (na + 1) + k];
        // The bands either side of each class found in a busy cell.
        const WIDEN: usize = 1;
        // Points a side of a cell whose five points differ.
        const FINE: usize = 8;
        let mut near = vec![vec![false; nu * na]; classes];
        for i in 0..nu {
            for k in 0..na {
                let seen = [
                    grid.cells[i * na + k].0,
                    at(i, k),
                    at(i + 1, k),
                    at(i, k + 1),
                    at(i + 1, k + 1),
                ];
                // Where the five agree the light is smooth across the cell:
                // it holds that class. Where they differ (a band's edge, a
                // phase's start or end) the cell is looked at on a finer
                // grid of points, and holds the classes found there.
                let mut found = BTreeSet::new();
                let calm = seen.iter().all(|c| *c == seen[0]);
                if calm {
                    found.insert(seen[0]);
                } else {
                    found.extend(seen);
                    let (u0, u1) = (grid.u_edges[i], grid.u_edges[i + 1]);
                    let (a0, a1) = (grid.age_edges[k], grid.age_edges[k + 1]);
                    for a in 0..FINE {
                        let mass = imf_quantile(p, u0 + (u1 - u0) * (a as f64 + 0.5) / FINE as f64);
                        for b in 0..FINE {
                            let age = a0 + (a1 - a0) * (b as f64 + 0.5) / FINE as f64;
                            found.insert(p.class_of(p.state(mass, age).luminosity_lsun));
                        }
                    }
                }
                // Each class found, and in a busy cell the bands either side
                // of it too: a star's light can pass between the fine points
                // by under half a magnitude. The test
                // `every_star_of_a_class_lies_in_its_corners` checks this
                // holds every star (bar newborn white dwarfs, a few Myr).
                let widen = if calm { 0 } else { WIDEN };
                for c in found
                    .iter()
                    .flat_map(|c| c.saturating_sub(widen)..=(c + widen).min(classes - 1))
                {
                    near[c][i * na + k] = true;
                }
            }
        }
        let runs = near
            .iter()
            .map(|on| {
                let mut out = vec![];
                for k in 0..na {
                    let mut start: Option<usize> = None;
                    for i in 0..=nu {
                        let here = i < nu && on[i * na + k];
                        match (here, start) {
                            (true, None) => start = Some(i),
                            (false, Some(a)) => {
                                out.push((grid.u_edges[a], grid.u_edges[i], k));
                                start = None;
                            }
                            _ => {}
                        }
                    }
                }
                out
            })
            .collect();
        Corners {
            age_edges: grid.age_edges.clone(),
            runs,
        }
    }
}

/// A root block's mix of classes: of its systems of each age, the share in
/// each class (the remains, which have no layers, are all in the first), and
/// the corner of mass and age where that class lives, so a leaf draw
/// conditioned on a rare bright class searches only there.
#[derive(Clone, Debug)]
pub struct ClassMix {
    pub share: Vec<ByAge>,
    /// Lowest IMF unit (mass quantile) any member can have, with a margin.
    pub u_floor: Vec<f64>,
    /// Greatest age any member can have, Gyr, with a margin.
    pub age_ceiling_gyr: Vec<f64>,
}

/// Share of a birth history's stars born by `t` (Gyr).
fn born_by(cdf: &[(f64, f64)], acc: f64, t: f64) -> f64 {
    crate::stars::birth_share(cdf, acc, t)
}

impl TreeWalk<'_, '_> {
    /// Envelope reads made so far (the walk's cost).
    pub fn reads(&self) -> usize {
        self.expect.borrow().len()
    }
}

/// A keyed binomial draw.
fn binomial(d: &Draws, i: u64, n: u64, p: f64) -> u64 {
    if n == 0 || p <= 0.0 {
        return 0;
    }
    if p >= 1.0 {
        return n;
    }
    if p > 0.5 {
        return n - binomial(d, i, n, 1.0 - p);
    }
    let nf = n as f64;
    let var = nf * p * (1.0 - p);
    if var > 25.0 {
        let x = nf * p + m::sqrt(var) * d.normal(i);
        return (m::round(x).max(0.0) as u64).min(n);
    }
    // Exact inversion from zero (the mean is small here).
    let u = d.unit(2 * i + 1);
    let r = p / (1.0 - p);
    let mut pk = m::exp(nf * m::log1p(-p));
    let mut cdf = pk;
    let mut k = 0u64;
    while u > cdf && k < n {
        pk *= (nf - k as f64) / (k as f64 + 1.0) * r;
        k += 1;
        cdf += pk;
    }
    k
}

impl<'s, 'a> TreeWalk<'s, 'a> {
    pub fn new(stars: &'s Stars<'a>, frame: i64) -> Self {
        Self::of(stars, frame, Layer::Disc)
    }

    /// GH4: the walk over the remains' stars.
    pub fn remains(stars: &'s Stars<'a>, frame: i64) -> Self {
        Self::of(stars, frame, Layer::Remains)
    }

    pub fn of(stars: &'s Stars<'a>, frame: i64, layer: Layer) -> Self {
        TreeWalk {
            stars,
            frame,
            layer,
            expect: RefCell::new(BTreeMap::new()),
            shares: RefCell::new(BTreeMap::new()),
            splits: RefCell::new(BTreeMap::new()),
            class_grid: std::cell::OnceCell::new(),
            corners: std::cell::OnceCell::new(),
            births: RefCell::new(BTreeMap::new()),
        }
    }

    fn depth(&self) -> u32 {
        self.stars.params.tree_depth
    }

    /// Cells on a side of a node at `level`.
    fn span(&self, level: u32) -> i64 {
        1i64 << (self.depth() - level)
    }

    /// The node at `level` that holds `cell`.
    pub fn node_of(&self, cell: [i64; 3], level: u32) -> Node {
        let s = self.span(level);
        (
            level,
            [
                cell[0].div_euclid(s),
                cell[1].div_euclid(s),
                cell[2].div_euclid(s),
            ],
        )
    }

    fn children(&self, n: Node) -> Vec<Node> {
        let (l, [x, y, z]) = n;
        (0..8)
            .map(|b| {
                (
                    l + 1,
                    [
                        2 * x + (b & 1),
                        2 * y + ((b >> 1) & 1),
                        2 * z + ((b >> 2) & 1),
                    ],
                )
            })
            .collect()
    }

    /// Expected systems in a node.
    pub fn expected(&self, n: Node) -> f64 {
        self.expected_by_age(n).iter().sum()
    }

    /// Expected systems in a node in each span of age (the remains', which
    /// have no layers, all in the first).
    fn expected_by_age(&self, n: Node) -> ByAge {
        if let Some(v) = self.expect.borrow().get(&n) {
            return *v;
        }
        let st = self.stars;
        let size = self.span(n.0) as f64 * st.params.cell_pc;
        let t0 = self.frame as f64 * st.params.frame_myr;
        let v = match self.layer {
            Layer::Disc => st.expected_in(n.1, size, t0),
            Layer::Remains => {
                let mut v = ByAge::default();
                v[0] = self.remains_mean(n, size, t0) * size * size * size;
                v
            }
        };
        self.expect.borrow_mut().insert(n, v);
        v
    }

    /// The remains' mean density in a node (fudge F34).
    fn remains_mean(&self, n: Node, size: f64, t0: f64) -> f64 {
        let g = n.1.map(|i| (i as f64 + 0.5) * size);
        if n.0 == self.depth() {
            return self.stars.remains_density_at(g, t0);
        }
        // Four-point Gauss-Legendre in height: the profile is steep and
        // curved, so a centre sample alone reads a coarse node a few per
        // cent low. Across the plane it varies on kiloparsec scales, so the
        // centre serves there.
        const GL: [(f64, f64); 4] = [
            (-0.861_136_311_594_052_6, 0.347_854_845_137_453_9),
            (-0.339_981_043_584_856_3, 0.652_145_154_862_546_1),
            (0.339_981_043_584_856_3, 0.652_145_154_862_546_1),
            (0.861_136_311_594_052_6, 0.347_854_845_137_453_9),
        ];
        GL.iter()
            .map(|(x, w)| {
                let at = [g[0], g[1], g[2] + 0.5 * size * x];
                0.5 * w * self.stars.remains_density_at(at, t0)
            })
            .sum()
    }

    /// Expected systems of one class in a node, `share` being the class's of
    /// each age.
    // plumbing: a sum over the ages.
    fn expected_of(&self, n: Node, share: &ByAge) -> f64 {
        let ages = self.expected_by_age(n);
        ages.iter().zip(share).map(|(a, s)| a * s).sum()
    }

    /// The birth history a block or cell draws from: the disc ring's at its
    /// radius, or the remains' mix at its centre (grid pc).
    fn births_at(&self, g: [f64; 3], t_now: f64) -> (Vec<(f64, f64)>, f64) {
        let st = self.stars;
        match self.layer {
            Layer::Disc => st.birth_cdf_at(m::hypot(g[0], g[1]) / 1000.0, t_now),
            Layer::Remains => st.remains_cdf_at(g, self.frame as f64 * st.params.frame_myr),
        }
    }

    /// Of the systems of each age in a root block, the share in each class (a
    /// quadrature over the IMF, fine in the bright tail, and the birth
    /// history), with each class's corner of mass and age.
    pub fn class_mix(&self, root: [i64; 3]) -> ClassMix {
        // The disc's mix depends on the block's radius only, so blocks
        // stacked in height share one; the remains' on its centre.
        let column = match self.layer {
            Layer::Disc => [root[0], root[1], 0],
            Layer::Remains => root,
        };
        if let Some(v) = self.shares.borrow().get(&column) {
            return v.clone();
        }
        let st = self.stars;
        let p = &st.params;
        let c = p.cell_pc;
        let span = self.span(0) as f64;
        let cx = (root[0] as f64 + 0.5) * span * c;
        let cy = (root[1] as f64 + 0.5) * span * c;
        let cz = (root[2] as f64 + 0.5) * span * c;
        let t_now = self.frame as f64 * p.frame_myr / 1000.0;
        let (cdf, acc) = self.births_at([cx, cy, cz], t_now);
        // Ages on a log grid, so the short lives of bright stars are
        // resolved, each bin weighted by the births in it.
        let born_by = |t: f64| born_by(&cdf, acc, t);
        let oldest = (t_now - cdf.first().map_or(st.env.disc.t_start_gyr, |c| c.0)).max(1e-3);
        let na = 48;
        let edges = crate::layers::age_edges(oldest * GYR, na).into_iter();
        let edges: Vec<f64> = edges.map(|e| e / GYR).collect();
        let na = edges.len() - 1;
        // (mid age, births, the next bin's outer edge as the age margin)
        let bins: Vec<(f64, f64, f64)> = edges
            .windows(2)
            .enumerate()
            .map(|(k, e)| {
                let mid = if e[0] > 0.0 {
                    m::sqrt(e[0] * e[1])
                } else {
                    0.5 * e[1]
                };
                let margin = edges[(k + 2).min(na)];
                (mid, born_by(t_now - e[0]) - born_by(t_now - e[1]), margin)
            })
            .collect();
        // The class of each IMF point at each bin's age is the same for every
        // block (only the births differ), so it is worked out once a walk.
        let make = || {
            let mut g = vec![];
            for (lo, hi, nm) in [(0.0, 0.99, 256), (0.99, 0.999, 128), (0.999, 1.0, 128)] {
                let du = (hi - lo) / nm as f64;
                for i in 0..nm {
                    let u = lo + (i as f64 + 0.5) * du;
                    let mass = imf_quantile(p, u);
                    let cs = bins
                        .iter()
                        .map(|(age, _, _)| p.class_of(p.state(mass, *age).luminosity_lsun))
                        .collect();
                    g.push((u, du, cs));
                }
            }
            std::rc::Rc::new(g)
        };
        // The remains' ages are the same in every walk of a frame, so their
        // grid is kept with the galaxy's remains between walks.
        let grid = self.class_grid.get_or_init(|| match self.layer {
            Layer::Disc => make(),
            Layer::Remains => st.env.remains.class_grid(oldest, t_now, make),
        });
        let classes = p.class_edges_lsun.len() + 1;
        let mut w = vec![ByAge::default(); classes];
        let layered = self.layer == Layer::Disc;
        let spans: Vec<usize> = bins
            .iter()
            .map(|(mid, _, _)| if layered { span_of(*mid * GYR) } else { 0 })
            .collect();
        let mut u_floor = vec![1.0f64; classes];
        let mut ceiling = vec![0.0f64; classes];
        // Three grids in the IMF's unit: the bulk, the brightest per cent and
        // the brightest per mille.
        for (u, du, cs) in grid.iter() {
            for (((_, share, margin), c), age) in bins.iter().zip(cs).zip(&spans) {
                if *share <= 0.0 {
                    continue;
                }
                let c = *c;
                w[c][*age] += du * share;
                // Two grid steps below, one age bin beyond.
                u_floor[c] = u_floor[c].min(u - 2.5 * du);
                ceiling[c] = ceiling[c].max(*margin);
            }
        }
        for age in 0..AGES_S.len() {
            let total: f64 = w.iter().map(|v| v[age]).sum();
            if total > 0.0 {
                w.iter_mut().for_each(|v| v[age] /= total);
            }
        }
        let mix = ClassMix {
            share: w,
            u_floor: u_floor.into_iter().map(|u| u.clamp(0.0, 1.0)).collect(),
            age_ceiling_gyr: ceiling
                .into_iter()
                .map(|a| if a > 0.0 { a } else { oldest })
                .collect(),
        };
        self.shares.borrow_mut().insert(column, mix.clone());
        mix
    }

    fn node_address(&self, n: Node) -> Result<Address, String> {
        self.stars
            .galaxy
            .child_key(
                "block",
                &format!("{}_{}_{}_{}", n.0, n.1[0], n.1[1], n.1[2]),
            )
            .map_err(|e| format!("{e:?}"))
    }

    fn counts_stream(&self, n: Node) -> Result<Draws, String> {
        Ok(Draws::new(
            self.stars.seed,
            self.node_address(n)?,
            Stream::new(&match self.layer {
                Layer::Disc => format!("cosmos.stars.tree.v{}", self.stars.params.key_version),
                Layer::Remains => "cosmos.remains.tree.v1".to_string(),
            })
            .map_err(|e| e.to_string())?,
        ))
    }

    /// Count of `class` in the root block.
    fn root_count(&self, root: [i64; 3], class: usize) -> Result<u64, String> {
        // The sum of its children's, so the first split agrees with it.
        let share = self.class_mix(root).share[class];
        let lambda = self
            .children((0, root))
            .iter()
            .map(|c| self.expected_of(*c, &share))
            .sum();
        let d = self.counts_stream((0, root))?;
        let i = (self.frame as u64)
            .wrapping_mul(1 << 12)
            .wrapping_add(4000 + class as u64);
        Ok(crate::haloes::poisson(&d, i, lambda))
    }

    /// Split a node's count of `class` among its children.
    fn split(&self, n: Node, class: usize, count: u64) -> Result<Vec<(Node, u64)>, String> {
        if let Some(v) = self.splits.borrow().get(&(n, class)) {
            if v.iter().map(|c| c.1).sum::<u64>() == count {
                return Ok(v.clone());
            }
        }
        let v = self.split_fresh(n, class, count)?;
        self.splits.borrow_mut().insert((n, class), v.clone());
        Ok(v)
    }

    fn split_fresh(&self, n: Node, class: usize, count: u64) -> Result<Vec<(Node, u64)>, String> {
        let ch = self.children(n);
        if count == 0 {
            return Ok(ch.into_iter().map(|c| (c, 0)).collect());
        }
        let root = n.1.map(|i| i.div_euclid(1 << n.0));
        let share = self.class_mix(root).share[class];
        let e: Vec<f64> = ch.iter().map(|c| self.expected_of(*c, &share)).collect();
        let total: f64 = e.iter().sum();
        let d = self.counts_stream(n)?;
        let mut left = count;
        let mut rest = total;
        let mut out = vec![];
        for (k, c) in ch.into_iter().enumerate() {
            let take = if k == 7 || rest <= 0.0 {
                left
            } else {
                let i = (self.frame as u64)
                    .wrapping_mul(1 << 12)
                    .wrapping_add((class as u64) * 16 + k as u64);
                binomial(&d, i, left, e[k] / rest)
            };
            left -= take;
            rest -= e[k];
            out.push((c, take));
        }
        Ok(out)
    }

    /// Count of `class` in one cell, walked from its root block.
    pub fn cell_count(&self, cell: [i64; 3], class: usize) -> Result<u64, String> {
        let root = self.node_of(cell, 0).1;
        let mut count = self.root_count(root, class)?;
        for level in 0..self.depth() {
            let here = self.node_of(cell, level);
            let want = self.node_of(cell, level + 1);
            count = self
                .split(here, class, count)?
                .into_iter()
                .find(|(c, _)| *c == want)
                .map_or(0, |(_, k)| k);
            if count == 0 {
                return Ok(0);
            }
        }
        Ok(count)
    }

    /// Every cell holding stars of `class` inside a sphere (grid coordinates,
    /// pc), with their counts: only branches that hold some are walked.
    pub fn cells_within(
        &self,
        class: usize,
        centre: [f64; 3],
        radius_pc: f64,
    ) -> Result<Vec<([i64; 3], u64)>, String> {
        self.cells_within_part(class, centre, radius_pc, None)
    }

    /// `cells_within`, kept to the cells whose centre lies in one octant
    /// round `centre` (`Stars::octant_of`) when `part` is given: the eight
    /// parts together are the whole sphere, each cell in exactly one, and a
    /// branch outside the octant is never walked.
    pub fn cells_within_part(
        &self,
        class: usize,
        centre: [f64; 3],
        radius_pc: f64,
        part: Option<u8>,
    ) -> Result<Vec<([i64; 3], u64)>, String> {
        let c = self.stars.params.cell_pc;
        let root_pc = self.span(0) as f64 * c;
        let lo = |v: f64| m::floor((v - radius_pc) / root_pc) as i64;
        let hi = |v: f64| m::floor((v + radius_pc) / root_pc) as i64;
        let mut stack = vec![];
        for x in lo(centre[0])..=hi(centre[0]) {
            for y in lo(centre[1])..=hi(centre[1]) {
                for z in lo(centre[2])..=hi(centre[2]) {
                    if self.meets((0, [x, y, z]), centre, radius_pc)
                        && self.in_part((0, [x, y, z]), centre, part)
                    {
                        let n = self.root_count([x, y, z], class)?;
                        if n > 0 {
                            stack.push(((0, [x, y, z]), n));
                        }
                    }
                }
            }
        }
        let mut out = vec![];
        while let Some((node, n)) = stack.pop() {
            if node.0 == self.depth() {
                if part.is_none_or(|o| self.stars.octant_of(node.1, centre) == o) {
                    out.push((node.1, n));
                }
                continue;
            }
            for (ch, k) in self.split(node, class, n)? {
                if k > 0 && self.meets(ch, centre, radius_pc) && self.in_part(ch, centre, part) {
                    stack.push((ch, k));
                }
            }
        }
        out.order();
        Ok(out)
    }

    /// Whether a node's box can hold a cell whose centre lies in octant
    /// `part` round `centre` (always, with no part): on each axis the box
    /// reaches the octant's side of the centre.
    fn in_part(&self, n: Node, centre: [f64; 3], part: Option<u8>) -> bool {
        let Some(o) = part else {
            return true;
        };
        let size = self.span(n.0) as f64 * self.stars.params.cell_pc;
        (0..3).all(|k| {
            let lo = n.1[k] as f64 * size;
            if o & (1 << k) != 0 {
                lo + size > centre[k]
            } else {
                lo < centre[k]
            }
        })
    }

    /// Whether a node's box meets a sphere.
    fn meets(&self, n: Node, centre: [f64; 3], r: f64) -> bool {
        let size = self.span(n.0) as f64 * self.stars.params.cell_pc;
        let mut d2 = 0.0;
        for (ix, v) in n.1.iter().zip(centre) {
            let lo = *ix as f64 * size;
            let hi = lo + size;
            let gap = if v < lo {
                lo - v
            } else if v > hi {
                v - hi
            } else {
                0.0
            };
            d2 += gap * gap;
        }
        d2 <= r * r
    }

    /// The systems of one class in one cell (all of them, in slot order,
    /// when `class` is `None`).
    pub fn draw(&self, cell: [i64; 3], class: Option<usize>) -> Result<Vec<StarSystem>, String> {
        if self.layer == Layer::Remains {
            return self.draw_remains(cell, class);
        }
        let st = self.stars;
        let p = &st.params;
        let frame = self.frame;
        let addr = st.cell_address(cell)?;
        let t0 = frame as f64 * p.frame_myr;
        let t_now = t0 / 1000.0;
        let classes = p.class_edges_lsun.len() + 1;
        let corners = self
            .corners
            .get_or_init(|| Corners::kept(p, t_now * crate::patch::GYR_S, classes))
            .clone();
        let ring = st.ring_of(cell);
        let held = self.births.borrow().get(&ring).cloned();
        let whole = match held {
            Some(b) => b,
            None => {
                let b = std::rc::Rc::new(st.birth_cdf(cell, t_now).0);
                self.births.borrow_mut().insert(ring, b.clone());
                b
            }
        };
        // The births of the stars at this height, and the share of them born
        // by each age edge's time.
        let (cdf, acc) = st.births_in(cell, &whole, t_now);
        let cdf = &cdf;
        let born: Vec<f64> = corners
            .age_edges
            .iter()
            .map(|a| born_by(cdf, acc, t_now - a))
            .collect();
        let mut out = vec![];
        // Slots interleave the classes (the j-th star of class c is slot
        // j x classes + c), so one class is drawn without counting the
        // others.
        for c in 0..classes {
            if class.is_some_and(|k| k != c) {
                continue;
            }
            let n = self.cell_count(cell, c)?;
            if n == 0 {
                continue;
            }
            let d = Draws::new(
                st.seed,
                addr.clone(),
                Stream::new(&format!("cosmos.stars.c{c}.v{}", p.key_version))
                    .map_err(|e| e.to_string())?,
            );
            // The prior's weight of each run where the class lives: its
            // width in the IMF's unit times the births in its age bin
            // (bin k runs from age edge k to k + 1, so from born[k + 1] to
            // born[k]).
            let runs = &corners.runs[c];
            let mut upto = Vec::with_capacity(runs.len());
            let mut total = 0.0;
            for (u0, u1, k) in runs {
                total += (u1 - u0) * (born[*k] - born[*k + 1]).max(0.0);
                upto.push(total);
            }
            for j in 0..n {
                let i = |f: u64| {
                    (frame as u64)
                        .wrapping_mul(1 << 44)
                        .wrapping_add((j << 28).wrapping_add(f))
                };
                // Mass and birth on condition of the class: keyed rejection
                // from the prior kept to the class's runs (or the whole
                // prior where its runs hold no births here).
                let mut best: Option<(f64, f64, f64)> = None;
                let mut found = None;
                for a in 0..p.class_attempts {
                    let ia = |f: u64| i((1 + a) * 64 + f);
                    let (mass, birth) = if total > 0.0 {
                        let r = (upto.partition_point(|v| *v <= d.unit(ia(5)) * total))
                            .min(runs.len() - 1);
                        let (u0, u1, k) = runs[r];
                        let f = born[k + 1] + (born[k] - born[k + 1]) * d.unit(ia(3));
                        (
                            imf_quantile(p, u0 + (u1 - u0) * d.unit(ia(4))),
                            birth_from(cdf, acc, f, t_now),
                        )
                    } else {
                        (
                            imf_quantile(p, d.unit(ia(4))),
                            birth_from(cdf, acc, d.unit(ia(3)), t_now),
                        )
                    };
                    let l = p.state(mass, t_now - birth).luminosity_lsun;
                    if p.class_of(l) == c {
                        found = Some((mass, birth));
                        break;
                    }
                    let miss = p.class_miss(l, c);
                    if best.is_none_or(|b| miss < b.2) {
                        best = Some((mass, birth, miss));
                    }
                }
                let (mass, birth) = found.unwrap_or_else(|| {
                    let b = best.expect("at least one attempt");
                    (b.0, b.1)
                });
                let slot = j * classes as u64 + c as u64;
                out.push(st.complete(&d, &i, &addr, cell, frame, slot, mass, birth)?);
            }
        }
        out.order_by_key(|s| s.slot);
        Ok(out)
    }
}

impl TreeWalk<'_, '_> {
    /// GH4: the remains' stars of one class in one cell (all of them when
    /// `class` is `None`). Each star first draws which component it belongs
    /// to, by their densities at the cell's centre, then its birth from that
    /// galaxy's own births and its mass, on condition of its class.
    fn draw_remains(
        &self,
        cell: [i64; 3],
        class: Option<usize>,
    ) -> Result<Vec<StarSystem>, String> {
        let st = self.stars;
        let p = &st.params;
        let frame = self.frame;
        let addr = st.cell_address(cell)?;
        let t0 = frame as f64 * p.frame_myr;
        let t_now = t0 / 1000.0;
        let c_pc = p.cell_pc;
        let centre = [
            (cell[0] as f64 + 0.5) * c_pc,
            (cell[1] as f64 + 0.5) * c_pc,
            (cell[2] as f64 + 0.5) * c_pc,
        ];
        let weights = st.remains_weights_at(centre, t0);
        let total: f64 = weights.iter().map(|w| w.1).sum();
        if total <= 0.0 {
            return Ok(vec![]);
        }
        let classes = p.class_edges_lsun.len() + 1;
        let mix = self.class_mix(self.node_of(cell, 0).1);
        type Cdf = (usize, Vec<(f64, f64)>, f64);
        let cdfs: Vec<Cdf> = weights
            .iter()
            .map(|(i, _)| {
                let (cdf, acc) = st.component_cdf(*i, t_now);
                (*i, cdf, acc)
            })
            .collect();
        let mut out = vec![];
        for c in 0..classes {
            if class.is_some_and(|k| k != c) {
                continue;
            }
            let n = self.cell_count(cell, c)?;
            if n == 0 {
                continue;
            }
            let d = Draws::new(
                st.seed,
                addr.clone(),
                Stream::new(&format!("cosmos.remains.c{c}.v1")).map_err(|e| e.to_string())?,
            );
            let fu = if mix.u_floor[c] < 1.0 {
                mix.u_floor[c]
            } else {
                0.0
            };
            for j in 0..n {
                let i = |f: u64| {
                    (frame as u64)
                        .wrapping_mul(1 << 44)
                        .wrapping_add((j << 28).wrapping_add(f))
                };
                let mut best: Option<(usize, f64, f64, f64)> = None;
                let mut found = None;
                for a in 0..p.class_attempts {
                    let ia = |f: u64| i((1 + a) * 64 + f);
                    // Which galaxy it came from.
                    let mut u = d.unit(ia(2)) * total;
                    let mut k = weights.len() - 1;
                    for (q, w) in weights.iter().enumerate() {
                        if u < w.1 {
                            k = q;
                            break;
                        }
                        u -= w.1;
                    }
                    let (comp, cdf, acc) = &cdfs[k];
                    let fb = born_by(cdf, *acc, t_now - mix.age_ceiling_gyr[c]);
                    let birth = birth_from(cdf, *acc, fb + (1.0 - fb) * d.unit(ia(3)), t_now);
                    let mass = imf_quantile(p, fu + (1.0 - fu) * d.unit(ia(4)));
                    let l = p.state(mass, t_now - birth).luminosity_lsun;
                    if p.class_of(l) == c {
                        found = Some((*comp, mass, birth));
                        break;
                    }
                    let miss = p.class_miss(l, c);
                    if best.is_none_or(|b| miss < b.3) {
                        best = Some((*comp, mass, birth, miss));
                    }
                }
                let (comp, mass, birth) = found.unwrap_or_else(|| {
                    let b = best.expect("at least one attempt");
                    (b.0, b.1, b.2)
                });
                let slot = j * classes as u64 + c as u64;
                out.push(st.complete_remains(&d, &i, &addr, cell, frame, slot, comp, mass, birth)?);
            }
        }
        out.order_by_key(|s| s.slot);
        Ok(out)
    }
}

impl<'a> Stars<'a> {
    /// G5's draw for a cell, through the count tree (`key_version` 2).
    pub(crate) fn draw_tree(
        &self,
        cell: [i64; 3],
        frame: i64,
        class: Option<usize>,
    ) -> Result<Vec<StarSystem>, String> {
        TreeWalk::new(self, frame).draw(cell, class)
    }
}

impl crate::stars::StarParams {
    /// The count tree's grid of mass and age by `t_gyr` (`ClassCells`), with
    /// `na` age bins and `split` cells of the IMF's unit to each of the
    /// count tree's.
    // plumbing: a grid of IMF place by log age, and each cell's state read through the star block
    pub fn class_cells(&self, age_s: f64, na: usize, split: usize) -> ClassCells {
        let mut u_edges = vec![0.0];
        for (lo, hi, nm) in [
            (0.0, 0.99, 256 * split),
            (0.99, 0.999, 128 * split),
            (0.999, 1.0, 128 * split),
        ] {
            let du = (hi - lo) / nm as f64;
            u_edges.extend((1..=nm).map(|i| if i == nm { hi } else { lo + i as f64 * du }));
        }
        let oldest = (age_s / crate::patch::GYR_S).max(1.0e-3);
        let age_edges: Vec<f64> = (0..=na)
            .map(|k| {
                if k == 0 {
                    0.0
                } else {
                    1.0e-4 * m::pow(oldest / 1.0e-4, (k - 1) as f64 / (na - 1) as f64)
                }
            })
            .collect();
        let mut cells = vec![];
        for u in u_edges.windows(2) {
            let mass = imf_quantile(self, 0.5 * (u[0] + u[1]));
            for a in age_edges.windows(2) {
                let age = if a[0] > 0.0 {
                    m::sqrt(a[0] * a[1])
                } else {
                    0.5 * a[1]
                };
                let s = self.state(mass, age);
                cells.push((self.class_of(s.luminosity_lsun), s));
            }
        }
        ClassCells {
            u_edges,
            age_edges,
            cells,
        }
    }

    /// The temperatures each class's members can have by the universe's age `age_s` (seconds): for
    /// every class, one span (lowest, highest K) for each phase found in it
    /// on the count tree's grid (`class_cells`), every age allowed whatever
    /// a place's births, so it bounds every place. Each span is widened by
    /// a tenth either side for what falls between grid points. A class no
    /// shining star can be in has no spans.
    ///
    /// A sky walk opens a class out to where its brightest member reaches
    /// the limit; the brightest is its top luminosity at whichever of these
    /// temperatures puts the most light in the limit band, not at any
    /// temperature at all (hot bright stars put most of their light in the
    /// ultraviolet).
    pub fn class_teff_spans(&self, age_s: f64) -> Vec<Vec<(f64, f64)>> {
        let classes = self.class_edges_lsun.len() + 1;
        let mut spans: Vec<BTreeMap<&str, (f64, f64)>> = vec![BTreeMap::new(); classes];
        let grid = self.class_cells(age_s, 48, 1);
        for (c, s) in &grid.cells {
            if s.luminosity_lsun <= 0.0 || s.teff_k <= 0.0 {
                continue;
            }
            let span = spans[*c]
                .entry(s.phase.as_str())
                .or_insert((s.teff_k, s.teff_k));
            span.0 = span.0.min(s.teff_k);
            span.1 = span.1.max(s.teff_k);
        }
        spans
            .into_iter()
            .map(|c| c.into_values().map(|(a, b)| (a / 1.1, b * 1.1)).collect())
            .collect()
    }

    /// The luminosity class of a star (index into the class edges).
    pub fn class_of(&self, l_lsun: f64) -> usize {
        self.class_edges_lsun
            .iter()
            .filter(|e| l_lsun >= **e)
            .count()
    }

    /// How far a luminosity is from a class, in decades (0 inside it).
    fn class_miss(&self, l_lsun: f64, class: usize) -> f64 {
        let e = &self.class_edges_lsun;
        let ll = m::log10(l_lsun.max(1e-30));
        let lo = if class == 0 {
            f64::NEG_INFINITY
        } else {
            m::log10(e[class - 1])
        };
        let hi = if class >= e.len() {
            f64::INFINITY
        } else {
            m::log10(e[class])
        };
        if ll < lo {
            lo - ll
        } else if ll >= hi {
            ll - hi
        } else {
            0.0
        }
    }
}
