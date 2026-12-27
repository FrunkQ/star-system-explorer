//! TF2: the nested supernova draw (track TF, thread "Flash supernovae on large maps").
//!
//! G6 drew supernovae and kilonovae per 100 pc cell and 10 Myr bin, each cell
//! keyed on its own. That serves a site, whose reach is a few dozen cells, but
//! not a map: a whole galaxy is about 2.5 million cells, 17 to 37 s a bin
//! natively, and nothing tells which cells hold an event in a year without
//! visiting them all. So the events are now drawn top down, one set for every
//! reader:
//!
//! 1. A root per galaxy per `tree_root_myr` (100 Myr, the widest event bin, so
//!    an inked edit still leaves every root before it untouched): one keyed
//!    Poisson count of the expected core-collapse, type Ia and kilonova events
//!    in the disc's box (the rings' outer edge, eight of the thickest scale
//!    heights above and below).
//! 2. Halves: a part holding more than `tree_space_leaf` events is split in
//!    two, its count shared binomially. It splits across time when its span,
//!    at `tree_pc_per_myr`, is longer than its longest side, each half taking
//!    half: the rates are held at the root's middle time over its span (they
//!    change by a few per cent in 100 Myr; fudge TF-root-rate). Otherwise it
//!    splits across its longest side, weighted by the expected events in each
//!    half (the rings' surface rates, the arm and the texture where a half is
//!    small enough to feel them, the vertical profiles exactly). A space half's
//!    weight depends on its box alone, so it is worked out once a read.
//! 3. A part is a leaf at `tree_space_leaf` events or fewer, or once it is
//!    `tree_min_pc` across and `tree_min_myr` long.
//! 4. In a leaf each event takes its kind from the leaf's expected counts, its
//!    time uniformly in the time part, its height from its kind's vertical
//!    profile and its place across by rejection against the local rate.
//!
//! A count is only ever split, never drawn again, so a part of the tree read
//! by a map (all of space, a short time) and by a site (a small box, a long
//! time) holds the same events. Splits and placements are keyed draws on the
//! root's address, indexed by the part's path, so the order of reading never
//! matters.

use crate::events::{Events, GalaxyEvent, Kind};
use sse_core::draw::{Draws, Stream};
use sse_core::math as m;
use std::collections::BTreeMap;

/// A box in the co-rotating event grid (pc, x y z) and a span of galaxy time
/// (Myr): `lo` inclusive, `hi` exclusive.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Span4 {
    pub lo: [f64; 4],
    pub hi: [f64; 4],
}

impl Span4 {
    pub fn meets(&self, o: &Span4) -> bool {
        (0..4).all(|k| self.lo[k] < o.hi[k] && o.lo[k] < self.hi[k])
    }
    pub fn holds(&self, x: [f64; 3], t: f64) -> bool {
        (0..3).all(|k| x[k] >= self.lo[k] && x[k] < self.hi[k]) && t >= self.lo[3] && t < self.hi[3]
    }
}

/// Space nodes' expected events (core collapse, type Ia, kilonova) by root and
/// space path: they depend on those alone, never on the time part or the asker, so
/// one galaxy's reads may share them (a map reading window after window).
pub type Memo = BTreeMap<(i64, u64), [f64; 3]>;

fn stream(s: &str) -> Stream {
    Stream::new(s).expect("fixed stream names are valid")
}

/// A node's path and a slot as one draw index (the shared fold, below 2^60).
use sse_core::draw::counter3 as index;

/// A keyed binomial draw: exact by Bernoulli trials or the inverse CDF while the
/// spread is small, the normal approximation (as `poisson` above 50) once it is wide.
pub(crate) fn binomial(d: &Draws, i: u64, n: u64, p: f64) -> u64 {
    if n == 0 || p <= 0.0 {
        return 0;
    }
    if p >= 1.0 {
        return n;
    }
    if p > 0.5 {
        return n - binomial(d, i, n, 1.0 - p);
    }
    let var = n as f64 * p * (1.0 - p);
    // One hash per split: the draws are a cryptographic hash each, the main cost here.
    let x = d.u64(index(i, 1, 0));
    if var > 25.0 {
        // Box-Muller from the hash's two halves.
        let u1 = 1.0 - (x >> 32) as f64 / 4_294_967_296.0;
        let u2 = (x & 0xffff_ffff) as f64 / 4_294_967_296.0;
        let z = m::sqrt(-2.0 * m::ln(u1)) * m::cos(m::TAU * u2);
        let k = n as f64 * p + m::sqrt(var) * z;
        return (m::round(k).max(0.0) as u64).min(n);
    }
    // Inverse CDF from k = 0 (n p is under about 50 here, so the walk is short).
    let u = (x >> 11) as f64 / 9_007_199_254_740_992.0;
    let q = p / (1.0 - p);
    let mut pk = m::exp(n as f64 * m::ln(1.0 - p));
    let mut cdf = pk;
    let mut k = 0u64;
    while u > cdf && k < n {
        pk *= q * (n - k) as f64 / (k + 1) as f64;
        k += 1;
        cdf += pk;
    }
    k
}

/// The share of a two-sided exponential profile (scale h) between heights a and b.
fn laplace_share(h: f64, a: f64, b: f64) -> f64 {
    let cdf = |z: f64| {
        if z >= 0.0 {
            1.0 - 0.5 * m::exp(-z / h)
        } else {
            0.5 * m::exp(z / h)
        }
    };
    (cdf(b) - cdf(a)).max(0.0)
}

/// A height between a and b from a two-sided exponential profile of scale h, by its
/// inverse CDF at u in [0, 1).
fn laplace_draw(h: f64, a: f64, b: f64, u: f64) -> f64 {
    let cdf = |z: f64| {
        if z >= 0.0 {
            1.0 - 0.5 * m::exp(-z / h)
        } else {
            0.5 * m::exp(z / h)
        }
    };
    let c = cdf(a) + u * (cdf(b) - cdf(a));
    let z = if c < 0.5 {
        h * m::ln(2.0 * c.max(1e-300))
    } else {
        -h * m::ln((2.0 * (1.0 - c)).max(1e-300))
    };
    z.clamp(a, b)
}

/// How much of a circle about the middle lies over a box's floor.
// plumbing: cuts the circle where it crosses the box's sides.
fn round_share(r: f64, lo: [f64; 3], hi: [f64; 3]) -> f64 {
    let mut cuts = vec![-m::PI, m::PI];
    for side in [lo[0], hi[0]] {
        if side.abs() < r {
            let at = m::atan2(m::sqrt(r * r - side * side), side);
            cuts.extend([at, -at]);
        }
    }
    for side in [lo[1], hi[1]] {
        if side.abs() < r {
            let along = m::sqrt(r * r - side * side);
            cuts.extend([m::atan2(side, along), m::atan2(side, -along)]);
        }
    }
    cuts.sort_by(f64::total_cmp);
    let inside = |w: &&[f64]| {
        let mid = 0.5 * (w[0] + w[1]);
        let (x, y) = (r * m::cos(mid), r * m::sin(mid));
        x >= lo[0] && x < hi[0] && y >= lo[1] && y < hi[1]
    };
    let arcs = cuts.windows(2).filter(inside);
    arcs.map(|w| w[1] - w[0]).sum::<f64>() / m::TAU
}

impl Events<'_> {
    /// The disc's box at a date (pc): the rings' outer edge across, eight of
    /// the thickest vertical scale heights then above and below.
    pub fn tree_box(&self, t_myr: f64) -> ([f64; 3], [f64; 3]) {
        let e = &self.env.params;
        let r = self.env.disc.rings.last().map_or(20.0, |g| g.outer_kpc) * 1000.0;
        let [thin, thick] = self.env.heights_pc(t_myr / 1000.0);
        let z = 8.0 * e.gas_height_pc.max(thin).max(thick);
        ([-r, -r, -z], [r, r, z])
    }

    /// Time of a root's middle (Myr): the rates are held there over the root.
    fn root_mid(&self, root: i64) -> f64 {
        (root as f64 + 0.5) * self.params.tree_root_myr
    }

    /// Expected core-collapse, type Ia and kilonova events per Myr in a space box,
    /// with the rates at time t (Myr).
    fn box_rates(&self, lo: [f64; 3], hi: [f64; 3], t: f64) -> [f64; 3] {
        let e = &self.env.params;
        let ext = (hi[0] - lo[0]).max(hi[1] - lo[1]);
        let big = ext > self.params.tree_arm_pc;
        // The texture's lattice is `texture_cell_pc` across: a box more than four
        // cells wide samples it too thinly to weigh it, so only smaller ones do (a
        // leaf's own places always feel it).
        let fine = ext <= 4.0 * e.texture_cell_pc;
        // A small box is looked at every quarter kiloparsec (at most four). A big
        // one is summed ring by ring, so its looks only weigh the arms.
        let n = |k: usize| {
            if big {
                8
            } else {
                (m::ceil((hi[k] - lo[k]) / 250.0) as usize).clamp(1, 4)
            }
        };
        let (nx, ny) = (n(0), n(1));
        let (dx, dy) = ((hi[0] - lo[0]) / nx as f64, (hi[1] - lo[1]) / ny as f64);
        let zmid = 0.5 * (lo[2] + hi[2]);
        // A point feels the arms only where the lattice is fine enough to tell
        // one from the next; elsewhere they average away.
        let arms = self.env.arm_history().at(t / 1000.0);
        let step = dx.max(dy) / 1000.0;
        let (mut cc, mut ia, mut even) = (0.0, 0.0, 0.0);
        for i in 0..nx {
            for j in 0..ny {
                let g = [
                    lo[0] + (i as f64 + 0.5) * dx,
                    lo[1] + (j as f64 + 0.5) * dy,
                    zmid,
                ];
                let p = self.place(g, t);
                let s = self.env.surface(p.r_kpc, p.t_gyr);
                let seen = 4.0 * step <= self.env.arm_spacing(&arms, p.r_kpc);
                let arm = if seen { self.env.arm(&p) } else { 1.0 };
                let tex = if fine { self.env.texture(&p) } else { 1.0 };
                cc += s.cc_rate * arm * tex;
                even += s.cc_rate;
                ia += s.ia_rate;
            }
        }
        // Per year per pc^2 summed over the lattice, times the cell area and 1e6 yr per Myr.
        let mut area = dx * dy * 1.0e6;
        if big {
            let whole = self.ring_sum(lo, hi, t / 1000.0);
            cc = whole[0] * if even > 0.0 { cc / even } else { 1.0 };
            (ia, area) = (whole[1], 1.0e6);
        }
        let vc = laplace_share(e.gas_height_pc, lo[2], hi[2]);
        let [thin, thick] = self.env.heights_pc(t / 1000.0);
        let vi = (1.0 - e.thick_share) * laplace_share(thin, lo[2], hi[2])
            + e.thick_share * laplace_share(thick, lo[2], hi[2]);
        let (cc, ia) = (cc * area * vc, ia * area * vi);
        [cc, ia, self.params.nsm_per_ia * ia]
    }

    /// Core collapses and type Ia a year in the disc over a box's floor, summed
    /// round every ring by how much of it lies there: true however far in the
    /// disc's stars are gathered.
    // plumbing: a sum over radius.
    fn ring_sum(&self, lo: [f64; 3], hi: [f64; 3], t_gyr: f64) -> [f64; 2] {
        /// Looks between one ring's middle and the next.
        const LOOKS: usize = 4;
        let rings = &self.env.disc.rings;
        let ends = rings
            .iter()
            .map(|g| g.radius_kpc)
            .chain(rings.last().map(|g| g.outer_kpc));
        let (mut from, mut sum) = (0.0, [0.0; 2]);
        for to in ends {
            let wide = (to - from) / LOOKS as f64;
            for k in 0..LOOKS {
                let r = from + (k as f64 + 0.5) * wide;
                let share = round_share(r * 1000.0, lo, hi);
                if share > 0.0 {
                    let s = self.env.surface(r, t_gyr);
                    let area = m::TAU * r * wide * 1.0e6 * share;
                    sum[0] += s.cc_rate * area;
                    sum[1] += s.ia_rate * area;
                }
            }
            from = to;
        }
        sum
    }

    /// A space node's expected events per Myr, its box given (the root's box halved
    /// across its longest side, low half first, along the path: root 1, children 2i, 2i + 1).
    fn rates_of(
        &self,
        memo: &mut Memo,
        root: i64,
        idx: u64,
        (lo, hi): ([f64; 3], [f64; 3]),
    ) -> [f64; 3] {
        if let Some(r) = memo.get(&(root, idx)) {
            return *r;
        }
        let r = self.box_rates(lo, hi, self.root_mid(root));
        memo.insert((root, idx), r);
        r
    }

    /// The supernovae and kilonovae of one root that fall in any of `asks`, in a
    /// fixed order: the same events whoever asks, in whatever order.
    pub fn tree_events(&self, root: i64, asks: &[Span4]) -> Result<Vec<GalaxyEvent>, String> {
        self.tree_events_kept(root, asks, &mut Memo::new())
    }

    /// As `tree_events`, keeping the space weights in `memo` for the next read of the
    /// same galaxy (never share a memo between galaxies or between inked histories).
    pub fn tree_events_kept(
        &self,
        root: i64,
        asks: &[Span4],
        memo: &mut Memo,
    ) -> Result<Vec<GalaxyEvent>, String> {
        let p = &self.params;
        let span = p.tree_root_myr;
        let (blo, bhi) = self.tree_box(self.root_mid(root));
        let whole = Span4 {
            lo: [blo[0], blo[1], blo[2], root as f64 * span],
            hi: [bhi[0], bhi[1], bhi[2], (root + 1) as f64 * span],
        };
        if root < 0 || !asks.iter().any(|a| a.meets(&whole)) {
            return Ok(vec![]);
        }
        let addr = self
            .env
            .address
            .child_key("event_root", &root.to_string())
            .map_err(|e| format!("{e:?}"))?;
        let d = Draws::new(self.seed, addr.clone(), stream("cosmos.events.tree.v1"));
        let place = Draws::new(self.seed, addr, stream("cosmos.events.tree.place.v1"));
        let r0 = self.rates_of(memo, root, 1, (blo, bhi));
        let n0 = crate::haloes::poisson(&d, 0, (r0[0] + r0[1] + r0[2]) * span);
        let mut out = vec![];
        // Parts: (space path, its box, time path, t0, t1, count). A part splits while
        // it holds more than `tree_space_leaf` events: across time when its span, at
        // `tree_pc_per_myr`, is longer than its longest side, else across space.
        let mut parts = vec![(1u64, (blo, bhi), 1u64, whole.lo[3], whole.hi[3], n0)];
        while let Some((si, (lo, hi), ti, t0, t1, n)) = parts.pop() {
            let me = Span4 {
                lo: [lo[0], lo[1], lo[2], t0],
                hi: [hi[0], hi[1], hi[2], t1],
            };
            if !asks.iter().any(|a| a.meets(&me)) {
                continue;
            }
            let k = longest(lo, hi);
            let side = hi[k] - lo[k];
            let space_ok = side > p.tree_min_pc && si < (1u64 << 50);
            let time_ok = t1 - t0 > p.tree_min_myr && ti < (1u64 << 50);
            if n as f64 > p.tree_space_leaf && (space_ok || time_ok) {
                let by_time = time_ok && (!space_ok || (t1 - t0) * p.tree_pc_per_myr > side);
                if by_time {
                    let left = binomial(&d, index(si, ti, 7), n, 0.5);
                    let mid = 0.5 * (t0 + t1);
                    if n > left {
                        parts.push((si, (lo, hi), 2 * ti + 1, mid, t1, n - left));
                    }
                    if left > 0 {
                        parts.push((si, (lo, hi), 2 * ti, t0, mid, left));
                    }
                } else {
                    let mid = 0.5 * (lo[k] + hi[k]);
                    let (mut ahi, mut blo2) = (hi, lo);
                    ahi[k] = mid;
                    blo2[k] = mid;
                    let a = self.rates_of(memo, root, 2 * si, (lo, ahi));
                    let b = self.rates_of(memo, root, 2 * si + 1, (blo2, hi));
                    let (wa, wb) = (a[0] + a[1] + a[2], b[0] + b[1] + b[2]);
                    let share = if wa + wb > 0.0 { wa / (wa + wb) } else { 0.5 };
                    let left = binomial(&d, index(si, ti, 11), n, share);
                    if n > left {
                        parts.push((2 * si + 1, (blo2, hi), ti, t0, t1, n - left));
                    }
                    if left > 0 {
                        parts.push((2 * si, (lo, ahi), ti, t0, t1, left));
                    }
                }
                continue;
            }
            let w = self.rates_of(memo, root, si, (lo, hi));
            self.place_leaf(
                &place,
                root,
                (ti, t0, t1),
                si,
                (lo, hi),
                w,
                n,
                asks,
                &mut out,
            );
        }
        Ok(out)
    }

    #[allow(clippy::too_many_arguments)]
    fn place_leaf(
        &self,
        d: &Draws,
        root: i64,
        (ti, t0, t1): (u64, f64, f64),
        si: u64,
        (lo, hi): ([f64; 3], [f64; 3]),
        w: [f64; 3],
        n: u64,
        asks: &[Span4],
        out: &mut Vec<GalaxyEvent>,
    ) {
        let e = &self.env.params;
        let p = &self.params;
        let tm = self.root_mid(root);
        let total = w[0] + w[1] + w[2];
        // The bound for rejection across: the largest surface rate in the leaf's
        // radius range, the arm's crest and the texture's three-sigma high.
        let rmin = {
            let cx = 0.0f64.clamp(lo[0], hi[0]);
            let cy = 0.0f64.clamp(lo[1], hi[1]);
            m::hypot(cx, cy)
        };
        let rmax = m::hypot(lo[0].abs().max(hi[0].abs()), lo[1].abs().max(hi[1].abs()));
        let tg = tm / 1000.0;
        let mut smax = [0.0f64; 2];
        let mut probe = |r_pc: f64| {
            let s = self.env.surface(r_pc / 1000.0, tg);
            smax[0] = smax[0].max(s.cc_rate);
            smax[1] = smax[1].max(s.ia_rate);
        };
        probe(rmin);
        probe(rmax);
        for g in &self.env.disc.rings {
            let r = g.radius_kpc * 1000.0;
            if r > rmin && r < rmax {
                probe(r);
            }
        }
        let tex_cap = m::pow(10.0, 3.0 * e.texture_sigma_dex.max(0.0));
        let bound = [
            smax[0] * (1.0 + self.env.arm_history().contrast(tg)) * tex_cap,
            smax[1],
        ];
        let leaf = index(ti, si, 99);
        for j in 0..n {
            let u = |q: u64| d.unit(index(leaf, j, q));
            let pick = u(0) * total;
            let kind = if pick < w[0] {
                Kind::CoreCollapse
            } else if pick < w[0] + w[1] {
                Kind::TypeIa
            } else {
                Kind::NeutronStarMerger
            };
            let t = t0 + u(1) * (t1 - t0);
            // Its time first: an event outside every asked span is skipped before it is placed.
            if !asks.iter().any(|a| t >= a.lo[3] && t < a.hi[3]) {
                continue;
            }
            let mut x = [0.0; 3];
            for attempt in 0..p.tree_tries {
                // Five uniforms from two hashes, 25 bits each (a part of a parsec in a
                // kiloparsec leaf).
                let (h0, h1) = (
                    d.u64(index(leaf, j, 16 + 2 * attempt)),
                    d.u64(index(leaf, j, 17 + 2 * attempt)),
                );
                let bits = [
                    h0 >> 39,
                    (h0 >> 14) & 0x1ff_ffff,
                    h1 >> 39,
                    (h1 >> 14) & 0x1ff_ffff,
                    ((h0 & 0x3fff) << 11) | (h1 & 0x7ff),
                ];
                let v = |q: u64| (bits[q as usize] as f64 + 0.5) / 33_554_432.0;
                let z = match kind {
                    Kind::CoreCollapse => laplace_draw(e.gas_height_pc, lo[2], hi[2], v(0)),
                    _ => {
                        let [low, high] = self.env.heights_pc(tg);
                        let thin = (1.0 - e.thick_share) * laplace_share(low, lo[2], hi[2]);
                        let thick = e.thick_share * laplace_share(high, lo[2], hi[2]);
                        let h = if v(1) * (thin + thick) < thin {
                            low
                        } else {
                            high
                        };
                        laplace_draw(h, lo[2], hi[2], v(0))
                    }
                };
                x = [
                    lo[0] + v(2) * (hi[0] - lo[0]),
                    lo[1] + v(3) * (hi[1] - lo[1]),
                    z,
                ];
                let pl = self.place(x, tm);
                let s = self.env.surface(pl.r_kpc, pl.t_gyr);
                // A leaf with no rate takes the first try.
                let accept = match kind {
                    Kind::CoreCollapse => {
                        let b = bound[0];
                        let need = v(4) * b;
                        let arm = s.cc_rate * self.env.arm(&pl);
                        // The texture (eight hashed draws) only when the rest leaves it a
                        // chance: with the texture at its cap the point would still fail.
                        // A texture above its three-sigma cap counts as at the cap
                        // (fudge TF-root-rate notes it).
                        b <= 0.0 || (need < arm * tex_cap && need < arm * self.env.texture(&pl))
                    }
                    _ => bound[1] <= 0.0 || v(4) * bound[1] < s.ia_rate,
                };
                if accept {
                    break;
                }
            }
            if !asks.iter().any(|a| a.holds(x, t)) {
                continue;
            }
            out.push(GalaxyEvent {
                kind,
                id: format!("{root}/{ti:x}/{si:x}/{j}"),
                t_myr: t,
                grid_pc: x,
                jet_axis: None,
            });
        }
    }

    /// Expected supernova-scale events (core collapse, type Ia, kilonova) in a space
    /// box over a time span, as the tree holds them (rates at each root's middle).
    pub fn tree_expected(&self, lo: [f64; 3], hi: [f64; 3], t0: f64, t1: f64) -> [f64; 3] {
        let span = self.params.tree_root_myr;
        let mut out = [0.0; 3];
        let mut root = m::floor(t0 / span) as i64;
        while (root as f64) * span < t1 {
            let a = t0.max(root as f64 * span);
            let b = t1.min((root + 1) as f64 * span);
            if b > a {
                let mid = self.root_mid(root);
                let (blo, bhi) = self.tree_box(mid);
                let lo: [f64; 3] = std::array::from_fn(|k| lo[k].max(blo[k]));
                let hi: [f64; 3] = std::array::from_fn(|k| hi[k].min(bhi[k]));
                if (0..3).all(|k| hi[k] > lo[k]) {
                    let r = self.box_rates(lo, hi, mid);
                    for k in 0..3 {
                        out[k] += r[k] * (b - a);
                    }
                }
            }
            root += 1;
        }
        out
    }
}

/// The longest side of a box (x, then y, then z on a tie).
fn longest(lo: [f64; 3], hi: [f64; 3]) -> usize {
    let ext = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
    if ext[0] >= ext[1] && ext[0] >= ext[2] {
        0
    } else if ext[1] >= ext[2] {
        1
    } else {
        2
    }
}
