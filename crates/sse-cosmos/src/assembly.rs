//! GH1: one assembly tree per halo (galaxy histories design, section 7.1).
//!
//! The haloes a halo swallowed, as one list, from the equal to the tiny: the
//! unevolved subhalo mass function (Giocoli, Tormen and van den
//! Bosch 2008, eq. 2, doi:10.1111/j.1365-2966.2008.13182.x), bin by bin, with
//! keyed Poisson counts, more of them where the web is crowded
//! (`sse.web.crowded_mergers`; Fakhouri and Ma 2009). A major merger is a
//! member heavy enough against what it fell into, not a draw of its own. Bins are anchored at ψ = m_acc / M₀ = 10⁻³ (Chart level),
//! so a deeper level (Survey, 10⁻⁵) only adds bins below and never changes a
//! member already drawn. The mass function is the same for a host of any mass
//! at any date (the same paper), so it holds for the host at every earlier
//! mass on its own line too, and that settles when each progenitor fell in:
//! of those of mass m, the ones in by the time the host held F of its mass
//! are n(m / F M₀) out of n(m / M₀). What falls in is the smaller of the two,
//! or it would be the host; and at no date has more fallen in than the host
//! held.
//! A progenitor is itself a halo: its own tree is the same function at its
//! address, read at its infall. Fudge F43.

use crate::cosmology::Cosmology;
use crate::haloes::{poisson, Halo, Merger};
use serde::{Deserialize, Serialize};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::{Address, Draws, Seed, Stream};

/// The tree's settings (`SkyParams` carries the satellites' processes).
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct AssemblyParams {
    /// dN/d ln ψ = N0 x^-α exp(-k x³), x = ψ / α: N0 0.21, α 0.8, k 6.283.
    pub shmf_n0: f64,
    pub shmf_alpha: f64,
    pub shmf_k: f64,
    /// Bins per decade of ψ.
    pub bins_per_decade: u32,
    /// The bins' anchor and the Chart floor (ψ 10⁻³), and the Survey floor.
    pub chart_psi: f64,
    pub survey_psi: f64,
    /// Most members drawn in one bin.
    pub max_per_bin: u64,
}

impl Default for AssemblyParams {
    // 6.283 is Giocoli's fitted constant as printed, not 2π.
    #[allow(clippy::approx_constant)]
    fn default() -> Self {
        AssemblyParams {
            shmf_n0: 0.21,
            shmf_alpha: 0.8,
            shmf_k: 6.283,
            bins_per_decade: 8,
            chart_psi: 1.0e-3,
            survey_psi: 1.0e-5,
            max_per_bin: 400,
        }
    }
}

/// How deep a tree is read.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Level {
    /// Down to ψ 10⁻³ (about 55 for a Milky-Way-like halo).
    Chart,
    /// Down to ψ 10⁻⁵ (about 2,000).
    Survey,
}

/// One swallowed halo.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Progenitor {
    pub address: String,
    /// Its mass at infall over the host's mass at the time read.
    pub psi: f64,
    pub mass_at_infall_msun: f64,
    pub z_infall: f64,
    pub t_infall_gyr: f64,
    /// Its mass over the mass it fell into, at infall.
    pub ratio: f64,
    /// Where its keyed draws start (its own orbit and place use the next
    /// counters after these two).
    pub draw_base: u64,
}

/// A halo's assembly tree as read at a redshift.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Tree {
    pub host: String,
    pub host_mass_msun: f64,
    pub z_read: f64,
    pub floor_psi: f64,
    /// Expected members above the floor.
    pub expected: f64,
    /// Mass that fell in as these haloes, over the host's mass.
    pub accreted_psi: f64,
    /// Members, largest first (ties by address).
    pub progenitors: Vec<Progenitor>,
}

fn stream(s: &str) -> Stream {
    Stream::new(s).expect("valid stream")
}

/// The fill's keyed stream (Y4 part 2's, so its satellites keep their draws).
pub const FILL_STREAM: &str = "cosmos.galaxy.satellite.v1";

/// Where the counters of the members known to have fallen in start, past
/// every bin's.
const KNOWN: u64 = 1 << 40;
/// And of the catalogue's own satellites.
const NEAR: u64 = 1 << 41;
/// And of the neighbours still to fall in.
const COMING: u64 = 1 << 42;

/// One bin of the unevolved mass function.
struct Bin {
    /// Its lower edge, ln ψ.
    lo: f64,
    /// Members expected in it round an average halo.
    count: f64,
    /// Share of the host's mass expected in every bin under it.
    under: f64,
    /// Where its counters start: bins at and above the anchor keep Y4's
    /// numbering; the deeper ones follow after them.
    counter: u64,
}

/// The mass function's bins, largest first, down to the Survey floor. The
/// same for every halo, so worked once for many.
pub struct Fill {
    bins: Vec<Bin>,
    step: f64,
    /// How many of them are above the Chart floor.
    chart: usize,
    most: u64,
    shape: Shape,
    crowded: sse_physics::Law,
}

/// Giocoli's mass function, dN / d ln ψ.
#[derive(Clone, Copy)]
struct Shape {
    n0: f64,
    alpha: f64,
    k: f64,
}

impl Shape {
    fn count(&self, psi: f64) -> f64 {
        let x = psi / self.alpha;
        self.n0 * m::pow(x, -self.alpha) * m::exp(-self.k * x * x * x)
    }

    /// The share of its mass the host held when a member of ψ fell in, `u`
    /// being the member's keyed place among those of its size, last to first.
    /// The ψ/F at which the mass function has fallen the right way from
    /// ψ (F = 1, today) to one half (the two alike), by Newton's steps on its
    /// logarithm, which bends one way, so they close in from one side.
    // plumbing: solves the mass function for a date.
    fn held(&self, psi: f64, u: f64) -> f64 {
        let (now, alike) = (self.count(psi), self.count(0.5));
        let want = m::ln((alike + u * (now - alike)) / self.n0);
        let mut y = m::ln(0.5 / self.alpha);
        y = y.min(-want / self.alpha);
        for _ in 0..12 {
            let e = self.k * m::exp(3.0 * y);
            y += (-self.alpha * y - e - want) / (self.alpha + 3.0 * e);
        }
        (psi / (self.alpha * m::exp(y))).clamp((2.0 * psi).min(1.0), 1.0)
    }
}

impl Fill {
    /// The bins for these settings, worked out once (SR3): a view of the
    /// cosmic web asks at each of thousands of cells.
    pub fn kept(ap: &AssemblyParams) -> std::sync::Arc<Self> {
        sse_physics::memo_for("sse.cosmos.assembly.fill", ap, || Fill::new(ap))
    }

    // plumbing: tabulates Giocoli's mass function over the bins.
    pub fn new(ap: &AssemblyParams) -> Self {
        let step = m::ln(10.0) / f64::from(ap.bins_per_decade);
        let anchor = m::ln(ap.chart_psi);
        let n_up = m::ceil(-anchor / step).max(1.0) as i64;
        let deepest = m::ln(ap.survey_psi.min(ap.chart_psi));
        let n_all = m::ceil((anchor - deepest) / step).max(0.0) as i64;
        let shape = Shape {
            n0: ap.shmf_n0,
            alpha: ap.shmf_alpha,
            k: ap.shmf_k,
        };
        let shmf = |ln_psi: f64| shape.count(m::exp(ln_psi));
        let mut under = 0.0;
        let mut bins: Vec<Bin> = (-n_all..n_up)
            .map(|j| {
                let lo = anchor + step * j as f64;
                let sum = |f: &dyn Fn(f64) -> f64| crate::cosmology::quad(&f, lo, lo + step, 8);
                let bin = Bin {
                    lo,
                    count: sum(&shmf),
                    under,
                    counter: 4096
                        * if j >= 0 {
                            j as u64
                        } else {
                            n_up as u64 + (-j - 1) as u64
                        },
                };
                under += sum(&|y| m::exp(y) * shmf(y));
                bin
            })
            .collect();
        bins.reverse();
        Fill {
            bins,
            step,
            chart: n_up as usize,
            most: ap.max_per_bin,
            shape,
            crowded: sse_physics::law("sse.web.crowded_mergers").unwrap_or_else(|e| panic!("{e}")),
        }
    }

    /// How much more often than average haloes fall into this one.
    fn crowding(&self, host: &Halo) -> f64 {
        let sun = || sse_physics::constant_or_base("M_sun").expect("the sheet has M_sun");
        host.around.map_or(1.0, |o| {
            self.crowded
                .run1(&[o, host.mass * sun()])
                .unwrap_or_else(|e| panic!("{e}"))
        })
    }

    /// A halo's members, largest bins first, so the largest claim its mass
    /// first; and how many were expected. A pure function of the host's
    /// address, surroundings and known past: no dates, which come from its mass
    /// line.
    // plumbing: keyed draws from the tabulated bins, and their budget.
    fn members(&self, d: &Draws, host: &Halo, level: Level) -> (Vec<Drawn>, f64) {
        let often = self.crowding(host);
        let bins = match level {
            Level::Chart => &self.bins[..self.chart],
            Level::Survey => &self.bins[..],
        };
        let mut out = vec![];
        let mut line = Arrivals::default();
        let mut expected = 0.0;
        let mut budget = 1.0;
        // Those known to have fallen in claim first; then nothing greater
        // than the least of them is drawn in the time they are known for.
        let mut least = f64::INFINITY;
        for (i, x) in host.past.swallowed.iter().enumerate() {
            let psi = x.mass_msun / host.mass;
            least = least.min(psi);
            budget -= psi;
            out.push(Drawn {
                psi,
                held: line.fit(psi, host.supply.share_at(x.z)),
                name: x.key.clone(),
                draw_base: KNOWN + i as u64 * 8,
            });
        }
        let since = host.supply.share_at(host.past.known_since_z);
        for b in bins {
            expected += often * b.count;
            // The catalogue's own that fell in claim first in each bin, each
            // for one that would have been drawn.
            let count = poisson(d, b.counter, often * b.count).min(self.most);
            let mut real = 0;
            for (i, x) in (NEAR..).step_by(8).zip(&host.took) {
                let psi = x.mass_msun / host.mass;
                let of_its_size = (b.lo..b.lo + self.step).contains(&m::ln(psi));
                if x.z < 0.0 || !of_its_size {
                    continue;
                }
                real += 1;
                budget -= psi;
                out.push(Drawn {
                    psi,
                    held: line.fit(psi, host.supply.share_at(x.z)),
                    name: format!("near-{}", x.key),
                    draw_base: i,
                });
            }
            let count = count.saturating_sub(real);
            for i in 0..count {
                let k0 = b.counter + 16 + i * 8;
                let psi = m::exp(b.lo + self.step * d.unit(k0));
                // Closure: a member fits only with room left for the mass
                // expected under it (fudge F43). And it is the smaller of
                // the two, or it would be the host.
                if psi + often * b.under > budget || psi > 0.5 {
                    continue;
                }
                let held = self.shape.held(psi, d.unit(k0 + 1));
                if psi > least && held > since {
                    continue;
                }
                budget -= psi;
                out.push(Drawn {
                    psi,
                    held: line.fit(psi, held),
                    name: format!("b{}-{i}", b.counter / 4096),
                    draw_base: k0,
                });
            }
        }
        (out, expected)
    }
}

/// What had fallen in by each date: the share the host held, and how much of
/// it had come as haloes, in order.
#[derive(Default)]
struct Arrivals(Vec<(f64, f64)>);

impl Arrivals {
    /// Put in a member of `psi` when the host held `held`, or as soon after
    /// as leaves the host, then and ever after, at least what has fallen in.
    /// Members come largest first, so a small one makes way for a great one
    /// and a deeper read of the tree moves nothing already placed.
    // plumbing: keeps a running sum closed.
    fn fit(&mut self, psi: f64, held: f64) -> f64 {
        let before = self.0.partition_point(|x| x.0 <= held);
        let short = self.0.iter().rposition(|x| x.1 + psi > x.0);
        let at = before.max(short.map_or(0, |i| i + 1));
        let sum = if at > 0 { self.0[at - 1].1 } else { 0.0 } + psi;
        let held = held.max(sum).min(1.0);
        self.0.insert(at, (held, sum));
        for x in &mut self.0[at + 1..] {
            x.1 += psi;
        }
        held
    }
}

/// A member as drawn, before its date is read off the host's mass line.
struct Drawn {
    psi: f64,
    /// The share of its mass the host held once this had fallen in.
    held: f64,
    name: String,
    draw_base: u64,
}

impl Drawn {
    /// Its mass over the mass it fell into.
    fn ratio(&self) -> f64 {
        self.psi / (self.held - self.psi)
    }
}

fn draws(seed: Seed, host: &Halo) -> Result<(Address, Draws), String> {
    let addr: Address = host.address.parse().map_err(|e| format!("{e:?}"))?;
    Ok((addr.clone(), Draws::new(seed, addr, stream(FILL_STREAM))))
}

fn address(host: &Address, x: &Drawn) -> Result<String, String> {
    let a = host.child_key("prog", &x.name);
    Ok(a.map_err(|e| format!("{e:?}"))?.to_string())
}

/// The big arrivals in a halo's tree read today, first to last: those of at
/// least `ratio` of the mass they fell into.
pub fn mergers(
    c: &Cosmology,
    seed: Seed,
    host: &Halo,
    fill: &Fill,
    ratio: f64,
) -> Result<Vec<Merger>, String> {
    let (addr, d) = draws(seed, host)?;
    let (members, _) = fill.members(&d, host, Level::Chart);
    let mut out = vec![];
    for x in members.iter().filter(|x| x.ratio() >= ratio) {
        let z = host.supply.z_when(x.held);
        out.push(Merger {
            from: address(&addr, x)?,
            z,
            t_gyr: c.time_of_scale(1.0 / (1.0 + z)),
            ratio: x.ratio(),
            mass: x.held * host.mass,
        });
    }
    out.order_by(|a, b| b.z.total_cmp(&a.z).then_with(|| a.from.cmp(&b.from)));
    Ok(out)
}

/// The halo's tree at redshift `z_read` down to `level`.
pub fn tree(
    c: &Cosmology,
    seed: Seed,
    host: &Halo,
    z_read: f64,
    ap: &AssemblyParams,
    level: Level,
) -> Result<Tree, String> {
    let (addr, d) = draws(seed, host)?;
    let m_host = host.mass_at(z_read);
    let (members, expected) = Fill::kept(ap).members(&d, host, level);
    let mut progenitors = vec![];
    let mut push = |address: String, mass: f64, z: f64, ratio: f64, draw_base: u64| {
        progenitors.push(Progenitor {
            address,
            psi: mass / m_host,
            mass_at_infall_msun: mass,
            z_infall: z,
            t_infall_gyr: c.time_of_scale(1.0 / (1.0 + z)),
            ratio,
            draw_base,
        });
    };
    // One history: read at an earlier date, it is what had fallen in by then.
    for x in &members {
        let z = host.supply.z_when(x.held).max(0.0);
        if z >= z_read {
            push(
                address(&addr, x)?,
                x.psi * host.mass,
                z,
                x.ratio(),
                x.draw_base,
            );
        }
    }
    // Read at a later one, the neighbours that have fallen in since.
    let since = host.took.iter().filter(|x| x.z < 0.0 && x.z >= z_read);
    for (i, x) in (COMING..).step_by(8).zip(since) {
        let into = host.mass_at(x.z) - x.mass_msun;
        let key = addr.child_key("prog", &format!("near-{}", x.key));
        let key = key.map_err(|e| format!("{e:?}"))?.to_string();
        push(key, x.mass_msun, x.z, x.mass_msun / into, i);
    }
    // And those known to be coming in now.
    let from = KNOWN + 8 * host.past.swallowed.len() as u64;
    for (i, x) in (from..).step_by(8).zip(&host.past.arriving) {
        if x.z >= z_read {
            let into = host.mass_at(x.z) - x.mass_msun;
            let key = addr.child_key("prog", &x.key);
            let key = key.map_err(|e| format!("{e:?}"))?.to_string();
            push(key, x.mass_msun, x.z, x.mass_msun / into, i);
        }
    }
    progenitors.order_by(|a, b| {
        b.psi
            .total_cmp(&a.psi)
            .then_with(|| a.address.cmp(&b.address))
    });
    Ok(Tree {
        host: host.address.clone(),
        host_mass_msun: m_host,
        z_read,
        floor_psi: match level {
            Level::Chart => ap.chart_psi,
            Level::Survey => ap.survey_psi.min(ap.chart_psi),
        },
        expected,
        accreted_psi: progenitors.iter().map(|p| p.psi).sum(),
        progenitors,
    })
}

/// Today's mass of a median halo that had `m_infall` at `z_infall`: the
/// progenitor as a halo of its own (its growth stops being its own at
/// infall; this is the growth it would have had).
///
/// The fixed-point iteration settles for most progenitors. For one that fell
/// in very early (z above about 12) it can run away: the inverted growth asks
/// for an enormous halo, whose Correa shape is degenerate, and the answer was
/// NaN, which then poisoned the host's whole fed history (found by GZ12 on a
/// catalogued early-forming host). When the iteration does not land on a root,
/// the root is found by a scan in log mass and bisection instead; with no
/// root (no median halo was ever that big that early), the halo that comes
/// nearest is taken.
pub fn mass_today_for(c: &Cosmology, m_infall: f64, z_infall: f64) -> f64 {
    let at = |m0: f64| {
        let (al, be) = crate::haloes::correa(c, m0);
        m0 * m::pow(1.0 + z_infall, al) * m::exp(be * z_infall)
    };
    let mut m0 = m_infall;
    for _ in 0..12 {
        let (al, be) = crate::haloes::correa(c, m0);
        m0 = m_infall / (m::pow(1.0 + z_infall, al) * m::exp(be * z_infall));
    }
    if m0.is_finite() && m0 >= m_infall && ((at(m0) - m_infall) / m_infall).abs() < 1.0e-6 {
        return m0;
    }
    // Scan upward from the infall mass in 0.05 dex steps to 1e16 solar
    // masses for the first crossing, then bisect it.
    let lo0 = m::log10(m_infall);
    let steps = m::ceil((16.0 - lo0).max(0.0) / 0.05) as u32;
    let mut best = (lo0, at(m_infall));
    let mut prev = lo0;
    for i in 1..=steps {
        let x = (lo0 + 0.05 * f64::from(i)).min(16.0);
        let g = at(m::pow(10.0, x));
        if g.is_finite() && g > best.1 {
            best = (x, g);
        }
        if g.is_finite() && g >= m_infall {
            let (mut a, mut b) = (prev, x);
            for _ in 0..60 {
                let mid = 0.5 * (a + b);
                if at(m::pow(10.0, mid)) >= m_infall {
                    b = mid;
                } else {
                    a = mid;
                }
            }
            return m::pow(10.0, 0.5 * (a + b));
        }
        prev = x;
    }
    m::pow(10.0, best.0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::haloes::{HaloParams, Haloes};
    use sse_core::Address;

    fn trees(n: usize, level: Level) -> Vec<Tree> {
        let (c, w) = crate::g3_tests::world();
        let hs = Haloes {
            cosmo: &c,
            web: &w,
            params: HaloParams::default(),
            seed: Seed::from_text("gh1"),
            universe: Address::universe("gh1").unwrap(),
        };
        let ap = AssemblyParams::default();
        (0..n)
            .map(|i| {
                let h = hs.median(1.0e12, &format!("h{i}"));
                tree(&c, hs.seed, &h, 0.0, &ap, level).unwrap()
            })
            .collect()
    }

    #[test]
    fn a_tree_holds_no_more_mass_than_its_host() {
        for t in trees(20, Level::Survey) {
            let sum: f64 = t.progenitors.iter().map(|p| p.psi).sum();
            assert!(
                (sum - t.accreted_psi).abs() < 1e-9 && sum <= 1.0 + 1e-12,
                "{sum} {}",
                t.accreted_psi
            );
            assert!(t.progenitors.windows(2).all(|w| w[0].psi >= w[1].psi));
            for p in &t.progenitors {
                assert!(p.z_infall >= t.z_read && p.psi > 0.0);
            }
            // At every date, not only today: what has fallen in is never
            // more than the host held.
            let mut by_date: Vec<_> = t.progenitors.iter().collect();
            by_date.sort_by(|a, b| b.z_infall.total_cmp(&a.z_infall));
            let mut sum = 0.0;
            for p in by_date {
                sum += p.psi;
                let held = p.psi * (1.0 + 1.0 / p.ratio);
                assert!(sum <= held + 1e-9, "{} {sum} {held}", p.address);
            }
        }
    }

    /// The dates come from the mass function being the same at every date:
    /// so read at an earlier one, the members in by then must follow it.
    #[test]
    fn the_tree_read_earlier_is_the_same_tree_smaller() {
        let ap = AssemblyParams::default();
        let shape = Shape {
            n0: ap.shmf_n0,
            alpha: ap.shmf_alpha,
            k: ap.shmf_k,
        };
        for psi in [0.001, 0.02, 0.1, 0.3] {
            let n = 4000;
            let held: Vec<f64> = (0..n)
                .map(|i| shape.held(psi, (f64::from(i) + 0.5) / f64::from(n)))
                .collect();
            assert!(held.iter().all(|f| *f >= 2.0 * psi && *f <= 1.0));
            for f in [0.7, 0.85] {
                let by = held.iter().filter(|x| **x < f).count() as f64 / f64::from(n);
                let alike = shape.count(0.5);
                let want = (shape.count(psi / f) - alike) / (shape.count(psi) - alike);
                assert!((by - want).abs() < 1e-3, "{psi} {f}: {by} {want}");
            }
        }
    }

    #[test]
    fn counts_follow_the_subhalo_mass_function() {
        let chart = trees(40, Level::Chart);
        let n: usize = chart.iter().map(|t| t.progenitors.len()).sum();
        let e: f64 = chart.iter().map(|t| t.expected).sum();
        // About 55 a Milky-Way-like halo above 10⁻³ (Y4 part 2's count).
        assert!((e / 40.0 - 55.0).abs() < 5.0, "{}", e / 40.0);
        // Closure turns some away (most where big mergers already built much
        // of the host), never more than drawn.
        assert!(
            n as f64 > 0.8 * e && (n as f64) < e + 4.0 * m::sqrt(e),
            "{n} {e}"
        );
        let survey = trees(8, Level::Survey);
        let n: usize = survey.iter().map(|t| t.progenitors.len()).sum();
        let e: f64 = survey.iter().map(|t| t.expected).sum();
        assert!(e / 8.0 > 2000.0, "{}", e / 8.0);
        assert!(
            n as f64 > 0.85 * e && (n as f64) < e + 4.0 * m::sqrt(e),
            "{n} {e}"
        );
    }

    #[test]
    fn a_deeper_level_keeps_every_member_already_drawn() {
        let chart = trees(10, Level::Chart);
        let survey = trees(10, Level::Survey);
        for (a, b) in chart.iter().zip(&survey) {
            for p in &a.progenitors {
                assert!(b.progenitors.contains(p), "{} lost", p.address);
            }
        }
        // And the same tree read twice is the same tree.
        assert_eq!(chart, trees(10, Level::Chart));
    }

    #[test]
    fn major_mergers_are_the_trees_own_big_members() {
        let (c, w) = crate::g3_tests::world();
        let hs = Haloes {
            cosmo: &c,
            web: &w,
            params: HaloParams::default(),
            seed: Seed::from_text("gh1"),
            universe: Address::universe("gh1").unwrap(),
        };
        let ap = AssemblyParams::default();
        let mut seen = 0;
        for i in 0..40 {
            let h = hs.median(1.0e12, &format!("h{i}"));
            let t = tree(&c, hs.seed, &h, 0.0, &ap, Level::Chart).unwrap();
            let big: Vec<_> = t.progenitors.iter().filter(|p| p.ratio >= 0.25).collect();
            assert_eq!(big.len(), h.mergers.len());
            for mg in &h.mergers {
                let p = big.iter().find(|p| p.address == mg.from).unwrap();
                assert!((p.z_infall - mg.z).abs() < 1e-12 && p.ratio == mg.ratio);
                // The two together hold what the host's mass line says then.
                assert!((mg.mass / h.mass_at(mg.z) - 1.0).abs() < 1e-9, "{mg:?}");
                let before = mg.mass - p.mass_at_infall_msun;
                assert!((p.mass_at_infall_msun / before - mg.ratio).abs() < 1e-9);
                assert!(mg.ratio <= 1.0);
            }
            seen += big.len();
            // A progenitor is a halo of its own, with its own tree.
            let p = &t.progenitors[0];
            let m0 = mass_today_for(&c, p.mass_at_infall_msun, p.z_infall);
            let ph = hs.median_at(m0, &p.address.parse().unwrap());
            assert!((ph.mass_at(p.z_infall) / p.mass_at_infall_msun - 1.0).abs() < 1e-3);
            let pt = tree(&c, hs.seed, &ph, p.z_infall, &ap, Level::Chart).unwrap();
            assert!(pt.progenitors.iter().all(|q| q.address != p.address));
        }
        assert!(seen > 0, "no major mergers in 40 haloes");
    }
}
