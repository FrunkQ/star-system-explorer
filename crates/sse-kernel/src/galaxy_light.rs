//! UR2 (one render engine design, sections 2, 4 and 6): a galaxy's light as
//! a node of the one scene, in physical units, for the Light mechanism.
//!
//! Every part is its own stars' history through the same simple stellar
//! population the sky reads other galaxies with (`galaxies::Ssp`): each
//! ring's stars formed step by step (G3's rings), the bulge as the galaxy
//! built it, and the stars each torn satellite lost (GH4's streams, shells
//! and mixed remains, each with its own galaxy's births). A disc's dust is
//! its own gas (`sse.galaxy.dust_depth`), mixed with its stars
//! (`sse.galaxy.dust_attenuation`), the youngest still in their birth clouds
//! (`sse.galaxy.birth_cloud_depth`); X-rays and the hydrogen line are their
//! own blocks. Nothing here is a stand-in shape: where an arm crest, a clump
//! or a mark puts the light is the renderer's (fudge register "True galaxy
//! shapes"), and it keeps each part's light whole.
//!
//! The node's summary is the sum of its parts, so drawing the summary or the
//! parts gives the same light (rule 3 of section 2). The closure the engine
//! asks for (section 6, point 1) is checked against the galaxy's own
//! history, the light the sky would give it from afar: `closure`.

use crate::galaxies::{births, state_at, Ssp};
use crate::{err, Response};
use sse_atoms::extinction::ccm_ratio;
use sse_core::math as m;
use sse_cosmos::arms::ArmHistory;
use sse_cosmos::galaxy::Galaxy;
use sse_cosmos::rings::Disc;
use sse_light::table::Eye;

/// A solar mass (kg) from the sheet in force; a kiloparsec (m) and a year (s)
/// are units.
pub(crate) fn msun() -> f64 {
    sse_physics::constant_or_base("M_sun").unwrap_or(f64::NAN)
}
pub(crate) const KPC_M: f64 = 1.0e3 * sse_core::sheet::PC;
const YR_S: f64 = sse_core::quantity::consts::JULIAN_YEAR;
/// R_V of the dust (diffuse dust of our galaxy, CCM 1989).
const R_V: f64 = 3.1;
/// Stars younger than this are the renderer's young light (on the arm
/// crests and in knots); older, the smooth disc. A presentation split.
const YOUNG_GYR: f64 = 0.1;

const ATTENUATION: &str = "sse.galaxy.dust_attenuation";
const DUST_DEPTH: &str = "sse.galaxy.dust_depth";
const BIRTH_CLOUD: &str = "sse.galaxy.birth_cloud_depth";
const XRAY: &str = "sse.galaxy.xray_binaries";
const HI_LINE: &str = "sse.galaxy.hydrogen_line_power";

pub(crate) fn run(id: &str, x: &[f64]) -> Result<f64, Response> {
    sse_physics::run(id, x)
        .map_err(|e| err("eval", format!("{id}: {e}")))
        .map(|r| r.first().copied().unwrap_or(0.0))
}

/// Where the light is read: the eye's wavelengths, then U and Ks.
struct Grid {
    lam: Vec<f64>,
    eye_n: usize,
    u_m: f64,
    ks_m: f64,
}

/// One part's light, ready to draw.
#[derive(Clone, Debug, Default)]
pub(crate) struct Part {
    /// L_λ at the grid's wavelengths, W/m, after dust.
    spec: Vec<f64>,
    /// Stars formed in the last 0.1 Gyr per year (M☉/yr), stars now (M☉), gas (M☉).
    sfr: f64,
    stars: f64,
    gas: f64,
}

impl Part {
    fn add(&mut self, o: &Part, k: f64) {
        if self.spec.is_empty() {
            self.spec = vec![0.0; o.spec.len()];
        }
        for (a, b) in self.spec.iter_mut().zip(&o.spec) {
            *a += k * b;
        }
        self.sfr += k * o.sfr;
        self.stars += k * o.stars;
        self.gas += k * o.gas;
    }

    /// The part in words for the wire: the light as the eye weighs it (W,
    /// times 683 lm/W for lumens), its colour, and its power in each band
    /// the views offer.
    fn json(&self, g: &Grid, eye: &Eye) -> Result<serde_json::Value, Response> {
        let seen = &self.spec[..g.eye_n];
        let c = sse_light::colour::colour_of(eye, seen).map_err(|e| err("eval", e))?;
        let at = |lam: f64| -> f64 {
            let i = g.lam.iter().position(|l| *l == lam).unwrap_or(0);
            lam * self.spec[i]
        };
        let xray = run(XRAY, &[self.sfr * msun() / YR_S, self.stars * msun()])?;
        let radio = run(HI_LINE, &[self.gas * msun()])?;
        Ok(serde_json::json!({
            // Y over the eye's grid, W·nm/m: × 1e-9 is W as the eye weighs it.
            "seen_w": c.xyz[1] * 1.0e-9,
            "linear_srgb": c.linear_srgb,
            "bands": {
                "visible": c.xyz[1] * 1.0e-9,
                "infrared": at(g.ks_m),
                "ultraviolet": at(g.u_m),
                "xray": xray,
                "radio": radio,
            },
            "star_formation_kg_s": self.sfr * msun() / YR_S,
            "stars_msun": self.stars,
            "gas_msun": self.gas,
        }))
    }
}

/// The light of stars formed as (age Gyr, M☉ formed) behind a disc's dust
/// of optical depth `tau_v` straight through (0: none).
fn light(ssp: &Ssp, g: &Grid, born: &[(f64, f64)], tau_v: f64) -> Result<Vec<f64>, Response> {
    let mut out = vec![0.0; g.lam.len()];
    // Births share an attenuation curve when they share a birth-cloud depth.
    let mut curves: Vec<(f64, Vec<f64>)> = vec![];
    for &(age, mass) in born {
        if mass <= 0.0 || age < 0.0 {
            continue;
        }
        let bc = run(BIRTH_CLOUD, &[age * 1.0e9 * YR_S])?;
        if !curves.iter().any(|c| c.0 == bc) {
            let mut a = Vec::with_capacity(g.lam.len());
            for &lam in &g.lam {
                let k = ccm_ratio(lam, R_V);
                a.push(run(ATTENUATION, &[tau_v * k, bc * k])?);
            }
            curves.push((bc, a));
        }
        let a = &curves.iter().find(|c| c.0 == bc).expect("made above").1;
        for (i, &lam) in g.lam.iter().enumerate() {
            out[i] += mass * ssp.at(age, lam) * a[i];
        }
    }
    Ok(out)
}

/// Steps across the Lyman continuum the population is summed over.
const LYMAN_STEPS: usize = 24;
/// The shortest wavelength the sky's population is worked to, m (`Ssp::of`):
/// hotter photons are left out (fudge row "Galaxy knots glow").
const LYMAN_FROM_M: f64 = 5.0e-8;
/// How far back ionising stars are summed, Gyr, and in how many slices.
const IONISING_GYR: f64 = 0.03;
const IONISING_SLICES: usize = 60;

/// The glow of a ring's star-forming knots (one render engine design
/// section 15): the young stars' ionising photons (the population's light
/// from 50 nm to the Lyman edge, each photon hc/λ) all caught by the ring's
/// gas, so each is one recombination (case B), giving Hα and Hβ
/// (Osterbrock and Ferland 2006), each dimmed by the ring's dust at its own
/// wavelength as the births' starlight is. The lines become light through
/// the one line glow block. Metal lines wait, as the nebulae's do (F64).
fn knot_glow(
    table: &sse_light::table::LightTable,
    ssp: &Ssp,
    born: &[(f64, f64)],
    tau_v: f64,
) -> Result<(f64, sse_light::line_glow::LineGlow), Response> {
    let h = sse_physics::constant_or_base("h").unwrap_or(f64::NAN);
    let c = sse_physics::constant_or_base("c").unwrap_or(f64::NAN);
    let edge = h * c / sse_atoms::nebula::E_ION_H;
    let (l0, l1) = (m::ln(LYMAN_FROM_M), m::ln(edge));
    let ha_m = 6.563e-7;
    let hb_m = 4.861e-7;
    // The ring's births are steps far longer than an ionising star lives
    // (under 30 Myr), so the young stars' rate is held steady over the last
    // 30 Myr and summed in half-million-year slices.
    let rate = young_rate(born);
    let (mut q, mut ha, mut hb) = (0.0, 0.0, 0.0);
    for j in 0..IONISING_SLICES {
        let age = IONISING_GYR * (j as f64 + 0.5) / IONISING_SLICES as f64;
        let mass = rate * IONISING_GYR * 1.0e9 / IONISING_SLICES as f64;
        if mass <= 0.0 {
            continue;
        }
        // ∫ L_λ λ / (hc) dλ on a log grid: dλ = λ d ln λ.
        let mut n = 0.0;
        for i in 0..LYMAN_STEPS {
            let lam = m::exp(l0 + (l1 - l0) * (i as f64 + 0.5) / LYMAN_STEPS as f64);
            n += ssp.at(age, lam) * lam * lam / (h * c);
        }
        let qi = mass * n * (l1 - l0) / LYMAN_STEPS as f64;
        let bc = run(BIRTH_CLOUD, &[age * 1.0e9 * YR_S])?;
        let dim = |lam: f64| -> Result<f64, Response> {
            let k = ccm_ratio(lam, R_V);
            run(ATTENUATION, &[tau_v * k, bc * k])
        };
        let a = sse_nebula::h_alpha_w(qi).map_err(|e| err("eval", e))?;
        q += qi;
        ha += a * dim(ha_m)?;
        hb += a / sse_nebula::HA_OVER_HB * dim(hb_m)?;
    }
    let glow = sse_light::line_glow::line_glow(table, &[("ha", ha), ("hb", hb)])
        .map_err(|e| err("eval", e))?;
    Ok((q, glow))
}

/// A glow on the wire: its lines (power, seen power, colour), totals and mix.
fn glow_json(q: f64, g: &sse_light::line_glow::LineGlow) -> serde_json::Value {
    serde_json::json!({
        "ionising_per_s": q,
        "power_w": g.power_w,
        "seen_w": g.seen_w,
        "linear_srgb": g.colour.as_ref().map_or([0.0; 3], |c| c.linear_srgb),
        "lines": g.lines.iter().map(|l| serde_json::json!({
            "line": l.line, "power_w": l.power_w, "seen_w": l.seen_w, "rgb_linear": l.rgb_linear,
        })).collect::<Vec<_>>(),
    })
}

/// A ring's births up to `at` (Gyr): each step's stars at the step's middle
/// age; the step now is split in four so the youngest light is not smeared.
// plumbing: bookkeeping of the ring's steps.
fn ring_births(d: &Disc, ring: usize, at: f64, step: &[f64]) -> Vec<(f64, f64)> {
    let r = &d.rings[ring];
    let mut out = vec![];
    for (k, &formed) in r.formed.iter().enumerate() {
        let (t0, t1) = (d.time(k), d.time(k + 1));
        if t0 >= at {
            break;
        }
        let end = t1.min(at);
        // Cut where the young light starts, so exactly its stars count as young.
        let cut = (at - YOUNG_GYR).clamp(t0, end);
        let sub = if end >= at - (t1 - t0) { 4 } else { 1 };
        for (from, to) in [(t0, cut), (cut, end)] {
            if to <= from {
                continue;
            }
            let each = formed * step[k] * (to - from) / (t1 - t0) / f64::from(sub);
            for j in 0..sub {
                let t = from + (to - from) * (f64::from(j) + 0.5) / f64::from(sub);
                out.push((at - t, each));
            }
        }
    }
    out
}

/// What the rings and the bulge each hold of what the galaxy has (fudge row
/// GA1-ring-gas). The rings keep a budget of their own that never sees the
/// galaxy's bursts, stripping or quenching, so, as its arms do (arms.rs), its
/// light takes the rings' shape and the galaxy's own amounts: a galaxy whose
/// gas is gone has no dust and no new stars.
struct Split<'a> {
    then: &'a sse_cosmos::galaxy::GalaxyState,
    hist: Vec<(f64, f64)>,
    /// Stars over what its own births left (fudge F37): stars brought in by
    /// mergers shine as if they formed as its own did.
    lit: f64,
    /// The galaxy's gas over the rings'.
    gas: f64,
    /// Its births over the rings', by the rings' steps.
    births: Vec<f64>,
    /// Of the stars past their first `YOUNG_GYR`, the parts laid in the rings
    /// and the bulge, over the history's own. The youngest are all in the disc.
    disc: f64,
    bulge: f64,
}

impl<'a> Split<'a> {
    fn of(g: &'a Galaxy, d: &Disc, at: f64, k: usize, keep: f64) -> Split<'a> {
        let over = |a: f64, b: f64| if b > 0.0 { a / b } else { 0.0 };
        let then = state_at(g, at);
        let hist = births(g, at);
        let (young, old) = hist.iter().fold((0.0, 0.0), |(y, o), b| {
            if b.0 < YOUNG_GYR {
                (y + b.1 * keep, o)
            } else {
                (y, o + b.1 * keep)
            }
        });
        let own = young + old;
        let held: f64 = d.states.iter().map(|s| s[k].gas).sum();
        let steps = d.rings.first().map_or(0, |r| r.formed.len());
        let mut mine = vec![0.0; steps];
        for b in &hist {
            // plumbing: the ring step a birth falls in.
            let i = m::floor((at - b.0 - d.time(0)) / (d.time(1) - d.time(0)));
            if steps > 0 {
                mine[(i.max(0.0) as usize).min(steps - 1)] += b.1;
            }
        }
        let births = (0..steps)
            .map(|i| {
                let done = ((at - d.time(i)) / (d.time(i + 1) - d.time(i))).clamp(0.0, 1.0);
                let all: f64 = d.rings.iter().map(|r| r.formed[i]).sum();
                over(mine[i], all * done)
            })
            .collect();
        let bulge = then.bulge.max(0.0);
        Split {
            then,
            lit: over(then.stars, own).max(1.0),
            gas: over(then.gas.max(0.0), held),
            births,
            disc: over((then.stars - bulge - young).max(0.0), old),
            bulge: over(bulge, old),
            hist,
        }
    }

    /// One ring's births: (age, solar masses).
    fn ring(&self, d: &Disc, ring: usize, at: f64) -> Vec<(f64, f64)> {
        let mut out = ring_births(d, ring, at, &self.births);
        for b in &mut out {
            if b.0 >= YOUNG_GYR {
                b.1 *= self.disc;
            }
        }
        out
    }
}

/// Dust's optical depth over its depth in V, by what a picture draws (UR3):
/// for the screen's red, green and blue a white light's own loss in each
/// through a thin veil, and at U and Ks. The curve is the same one that dims
/// the rings' light (CCM 1989); X-rays and the 21 cm line pass.
fn dust_ratios(eye: &Eye, g: &Grid) -> Result<serde_json::Value, Response> {
    let linear = |light: &[f64]| -> Result<[f64; 3], Response> {
        let x = sse_light::colour::colour_of(eye, light)
            .map_err(|e| err("eval", e))?
            .xyz;
        Ok(eye
            .xyz_to_linear_srgb
            .map(|r| r[0] * x[0] + r[1] * x[1] + r[2] * x[2]))
    };
    let white = linear(&vec![1.0; g.eye_n])?;
    let lost = linear(
        &g.lam[..g.eye_n]
            .iter()
            .map(|l| ccm_ratio(*l, R_V))
            .collect::<Vec<_>>(),
    )?;
    Ok(serde_json::json!({
        "visible": [lost[0] / white[0], lost[1] / white[1], lost[2] / white[2]],
        "infrared": ccm_ratio(g.ks_m, R_V),
        "ultraviolet": ccm_ratio(g.u_m, R_V),
    }))
}

/// The births of a galaxy it took in, up to `at` (Gyr), as age and stars: each
/// time bin's stars made evenly over the bin, not all at its middle, or the
/// galaxy flares up each time a bin's middle goes by. The youngest are laid
/// finest, as a ring's are.
// plumbing: bookkeeping of the bins' edges.
pub(crate) fn taken_births(births: &[sse_cosmos::remains::Birth], at: f64) -> Vec<(f64, f64)> {
    let mut out = vec![];
    for (i, b) in births.iter().enumerate() {
        let before = i
            .checked_sub(1)
            .map(|j| 0.5 * (births[j].born() + b.born()));
        let after = births.get(i + 1).map(|n| 0.5 * (b.born() + n.born()));
        let (t0, t1) = match (before, after) {
            (Some(x), Some(y)) => (x, y),
            (Some(x), None) => (x, 2.0 * b.born() - x),
            (None, Some(y)) => (2.0 * b.born() - y, y),
            (None, None) => (b.born(), b.born()),
        };
        if t0 >= at || b.stars <= 0.0 {
            continue;
        }
        if t1 <= t0 {
            out.push((at - b.born(), b.stars));
            continue;
        }
        let end = t1.min(at);
        let share = (end - t0) / (t1 - t0);
        // Halves towards the date shown, down to its youngest light.
        let (mut far, near) = (at - t0, at - end);
        while far > near {
            let mut close = near.max(0.5 * far);
            if close - near < 0.002 {
                close = near;
            }
            out.push((
                0.5 * (far + close),
                b.stars * share * (far - close) / (end - t0),
            ));
            far = close;
        }
    }
    out
}

/// The step of the ring's states at `at`.
fn step_at(d: &Disc, at: f64) -> usize {
    let n = d.states.first().map_or(1, |s| s.len()).max(1);
    let k = ((at - d.time(0)) / (d.time(1) - d.time(0))).max(0.0) as usize;
    k.min(n - 1)
}

/// Mass formed in births younger than `YOUNG_GYR`, per year.
fn young_rate(born: &[(f64, f64)]) -> f64 {
    born.iter()
        .filter(|b| b.0 < YOUNG_GYR)
        .map(|b| b.1)
        .sum::<f64>()
        / (YOUNG_GYR * 1.0e9)
}

pub(crate) struct LightAsk<'a> {
    pub g: &'a Galaxy,
    pub d: &'a Disc,
    pub at: f64,
    /// The same date in whole seconds from the origin, as the node states it.
    pub at_s: i64,
    pub stars: &'a sse_cosmos::stars::StarParams,
    pub return_fraction: f64,
    pub bulge_half_kpc: f64,
    /// The halo with this galaxy in it, at the same date (DM4).
    pub halo: &'a sse_cosmos::structure::Structure,
    pub detail: u32,
}

/// Four figures are plenty for a blob, and halve what is sent.
// plumbing: rounding.
pub(crate) fn four_figures(v: f64) -> f64 {
    format!("{v:.3e}").parse().unwrap_or(v)
}

/// The most points on one satellite's path.
const PATH_POINTS: f64 = 240.0;

/// GH4b: every satellite's path between two times (the galaxy's clock, Gyr),
/// for playing time: where it was, what it still held of its stars, and what
/// became of it. Paths are followed up to now, so none runs past it.
// plumbing: reads the followed orbits at even steps.
pub(crate) fn satellite_tracks(
    g: &Galaxy,
    from: f64,
    to: f64,
    seconds: &dyn Fn(f64) -> i64,
) -> serde_json::Value {
    // Never finer than the orbit's own path (0.02 Gyr at pack defaults).
    let step = ((to - from) / PATH_POINTS).max(0.02);
    let sats = g.assembled.iter().flat_map(|a| &a.satellites);
    let tracks = sats.filter_map(|s| {
        let f = &s.fate;
        let fell = f.track.first()?.0;
        let (end, fate) = f.ended();
        let (a, b) = (fell.max(from), end.min(to));
        if a > b {
            return None;
        }
        let n = m::ceil((b - a) / step).max(1.0) as usize;
        // The last instant it was whole, not the one it was gone at.
        let last = b.min(end - 1.0e-9);
        let points: Vec<_> = (0..=n)
            .filter_map(|k| {
                let t = (a + (b - a) * k as f64 / n as f64).min(last);
                Some((t, s.at(t)?))
            })
            .collect();
        Some(serde_json::json!({
            "address": s.from, "fate": fate, "fell_s": seconds(fell),
            "ends_s": seconds(end), "half_kpc": s.half_kpc,
            "stars_msun": s.births.iter().map(|b| b.stars).sum::<f64>(),
            "at_s": points.iter().map(|p| seconds(p.0)).collect::<Vec<_>>(),
            "at_kpc": points.iter().map(|p| p.1 .0.map(four_figures)).collect::<Vec<_>>(),
            "stars_kept": points.iter().map(|p| four_figures(p.1 .1)).collect::<Vec<_>>(),
        }))
    });
    tracks.collect()
}

/// How the arms turn as a shape: rows of date, radians from where they are
/// now, and radians a second (`sse_cosmos::arms::ArmHistory::turns`).
// plumbing: the rows in the wire's units.
fn turns(arms: &ArmHistory, g: &Galaxy, seconds: &dyn Fn(f64) -> i64) -> Vec<(i64, f64, f64)> {
    let gyr = sse_cosmos::infall::GYR;
    let rows = arms.turns(&g.now);
    rows.iter()
        .map(|r| (seconds(r[0]), r[1], r[2] / gyr))
        .collect()
}

/// GE3b: a galaxy's satellites and what they lost, for all its time: each
/// satellite's path, and each strand's own orbit with the tables that place
/// its stars. Dates are whole seconds from the origin; lengths kpc and speeds
/// kpc a second, in the host's frame.
// plumbing: reads the followed orbits and the strands' tables.
pub(crate) fn motion(
    g: &Galaxy,
    arms: &ArmHistory,
    over: f64,
    seconds: &dyn Fn(f64) -> i64,
) -> serde_json::Value {
    let gyr = sse_cosmos::infall::GYR;
    let Some(asm) = &g.assembled else {
        return serde_json::json!({
            "satellites": [], "strands": [], "least_kpc": 0.0, "turns": turns(arms, g, seconds),
        });
    };
    // Place and speed, four figures each.
    let six = |(x, v): ([f64; 3], [f64; 3])| {
        let v = v.map(|c| c / gyr);
        [x[0], x[1], x[2], v[0], v[1], v[2]].map(four_figures)
    };
    let whole = asm.satellites.iter().filter_map(|s| {
        let f = &s.fate;
        let stars = s.births.iter().map(|b| b.stars).sum::<f64>();
        let fell = f.track.first()?.0;
        let (end, fate) = f.ended();
        if stars <= over {
            return None;
        }
        let last = end - 1.0e-9;
        let times = f.path.iter().map(|p| p.0).filter(|t| *t < last);
        let path = times.chain([last]).filter_map(|t| {
            let kept = s.at(t)?.1;
            let m = six(f.motion_at(t)?);
            Some((seconds(t), m, four_figures(kept)))
        });
        let path: Vec<_> = path.collect();
        Some(serde_json::json!({
            "address": s.from, "fate": fate, "fell_s": seconds(fell),
            "ends_s": seconds(end), "half_kpc": s.half_kpc, "spin": s.spin.map(four_figures), "stars_msun": stars, "path": path,
        }))
    });
    let whole: Vec<_> = whole.collect();
    let turns = turns(arms, g, seconds);
    let Some((op, rp)) = &asm.shapes_with else {
        return serde_json::json!({ "satellites": whole, "strands": [], "least_kpc": 0.0, "turns": turns });
    };
    let threads = sse_cosmos::remains::threads(&asm.components, op, rp, &g.now, over);
    let strands = threads.iter().map(|h| {
        let c = &asm.components[h.component];
        let date = |since: f64| seconds(c.date(since));
        let (axis, turn, lap) = h.batch.orbit.table();
        let then: Vec<_> = h
            .then
            .iter()
            .map(|r| (date(r[0]), [r[1], r[2], r[3]].map(four_figures)))
            .collect();
        let before: Vec<_> = h
            .batch
            .before
            .iter()
            .map(|b| (date(b.0), b.1.map(four_figures)))
            .collect();
        serde_json::json!({
            "from": c.from, "strand": h.strand, "kind": h.kind,
            "leaves_s": date(h.batch.leaves_s), "period_s": h.batch.orbit.period_s,
            "axis": axis, "turn": turn,
            "lap": lap.iter().map(|m| six(*m)).collect::<Vec<_>>(),
            "before": before, "stars_by": h.stars_by, "then": then,
        })
    });
    serde_json::json!({
        "satellites": whole,
        "strands": strands.collect::<Vec<_>>(),
        "least_kpc": rp.min_width_kpc,
        "turns": turns,
    })
}

/// Dates an arriving galaxy's shares are told at.
const SHARES: usize = 24;

/// GH6: every disc a heavy companion pulled apart, as a sheet whose corners
/// each tell their own path (`sse_cosmos::tails`). Dates are whole seconds
/// from the origin; a path's own rows count ticks of `tick_s` from `from_s`.
/// Lengths kpc and speeds kpc a second, in the host's frame.
// plumbing: writes the followed sheets out.
pub(crate) fn tails(
    g: &Galaxy,
    tp: &sse_cosmos::tails::TailParams,
    over: f64,
    seconds: &dyn Fn(f64) -> i64,
) -> serde_json::Value {
    let gyr = sse_cosmos::infall::GYR;
    let Some(asm) = &g.assembled else {
        return serde_json::json!({ "meetings": [] });
    };
    let mut meetings = sse_cosmos::tails::meetings(g, tp, None);
    for mt in &mut meetings {
        mt.sheets.retain(|d| d.thrown_msun() > over);
    }
    meetings.retain(|mt| !mt.sheets.is_empty());
    let told = meetings.iter().map(|mt| {
        let s = &asm.satellites[mt.with];
        let comp = asm.components.iter().find(|c| c.from == s.from);
        let discs =
            mt.sheets.iter().map(|d| {
                let path = |p: &Vec<(usize, sse_cosmos::infall::Motion)>| {
                    let row = |r: &(usize, sse_cosmos::infall::Motion)| {
                        let ([x, y, z], v) = r.1;
                        let [u, v, w] = v.map(|c| c / gyr);
                        let [x, y, z, u, v, w] = [x, y, z, u, v, w].map(four_figures);
                        (r.0, x, y, z, u, v, w)
                    };
                    p.iter().map(row).collect::<Vec<_>>()
                };
                let made = sse_cosmos::tail_dwarfs::dwarfs(g, mt, d, tp);
                let dwarfs = made.iter().map(|w| {
                let row = |r: &(f64, sse_cosmos::infall::Motion)| {
                    let ([x, y, z], v) = r.1;
                    let [u, v, w] = v.map(|c| c / gyr);
                    let [x, y, z, u, v, w] = [x, y, z, u, v, w].map(four_figures);
                    (seconds(r.0), x, y, z, u, v, w)
                };
                let takes = w.takes.iter().map(|(cell, [stars, gas])| (*cell, *stars, *gas));
                serde_json::json!({
                    "from_s": seconds(w.born), "to_s": seconds(w.to), "torn": w.torn,
                    "gas_msun": four_figures(w.gas_msun), "stars_msun": four_figures(w.stars_msun),
                    "uses_gas_s": tp.uses_gas_s, "reach_kpc": four_figures(w.settled_kpc),
                    "takes": takes.collect::<Vec<_>>(),
                    "path": w.path.iter().map(row).collect::<Vec<_>>(),
                })
            });
                let dwarfs = dwarfs.collect::<Vec<_>>();
                let mut out = serde_json::json!({
                    "of": if d.arriving { "arriving" } else { "host" },
                    "spin": d.spin.map(four_figures), "prograde": four_figures(d.prograde),
                    "from_s": seconds(d.from), "to_s": seconds(d.to()),
                    "tick_s": (seconds(d.to()) - seconds(d.from)) as f64 / d.ticks as f64,
                    "rings_kpc": d.radii.iter().map(|r| four_figures(*r)).collect::<Vec<_>>(),
                    "spokes": d.spokes, "depth_kpc": four_figures(d.depth_kpc),
                    "disc_msun": d.disc_msun.map(four_figures),
                    "holds_msun": d.holds().map(four_figures),
                    "thrown_msun": four_figures(d.thrown_msun()),
                    "each_msun": d.each.iter().map(|e| e.map(four_figures)).collect::<Vec<_>>(),
                    "thrown": d.thrown.iter().map(|t| u8::from(*t)).collect::<Vec<_>>(),
                    "paths": d.paths.iter().map(path).collect::<Vec<_>>(),
                });
                if !dwarfs.is_empty() {
                    out["dwarfs"] = serde_json::json!(dwarfs);
                }
                if d.arriving {
                    let shares = d.shares(s, comp, SHARES);
                    let rows = shares.iter().map(|r| {
                        let [body, strands, host] = [r.body, r.strands, r.host].map(four_figures);
                        (seconds(r.t), body, strands, host)
                    });
                    out["shares"] = serde_json::json!(rows.collect::<Vec<_>>());
                    out["strands"] = serde_json::json!(comp.map_or(vec![], |c| d.stands_for(c)));
                }
                out
            });
        let (ended, fate) = s.fate.ended();
        serde_json::json!({
            "with": s.from, "fate": fate, "ends_s": seconds(ended),
            "stars_msun": s.births.iter().map(|b| b.stars).sum::<f64>(),
            "passes": s.fate.passes.iter().filter(|q| !q.disc)
                .map(|q| (seconds(q.date()), four_figures(q.r_kpc), four_figures(q.prograde)))
                .collect::<Vec<_>>(),
            "discs": discs.collect::<Vec<_>>(),
        })
    });
    serde_json::json!({ "meetings": told.collect::<Vec<_>>() })
}

/// The galaxy's node: its summary light and, at detail 1, its parts.
pub(crate) fn galaxy_node(a: LightAsk) -> Result<serde_json::Value, Response> {
    let table = crate::systems::light_table();
    let eye = table
        .eye
        .as_ref()
        .ok_or_else(|| err("eval", "the light table has no eye"))?;
    let band = |id: &str, or: f64| {
        table
            .passbands
            .as_ref()
            .and_then(|p| p.list.iter().find(|b| b.id == id))
            .map_or(or, |b| b.effective_m)
    };
    let mut lam = eye.wavelengths_m();
    let eye_n = lam.len();
    let (u_m, ks_m) = (band("U", 3.571e-7), band("Ks", 2.1603e-6));
    lam.push(u_m);
    lam.push(ks_m);
    let grid = Grid {
        lam,
        eye_n,
        u_m,
        ks_m,
    };
    let ssp = Ssp::cached(a.stars);
    let (g, d, at) = (a.g, a.d, a.at);
    let keep = 1.0 - a.return_fraction;
    let k = step_at(d, at);
    let split = Split::of(g, d, at, k, keep);
    let (then, hist, lit) = (split.then, &split.hist, split.lit);
    let mut total = Part::default();
    let mut rings_json = vec![];
    let (mut glow_q, mut glow_lines): (f64, Vec<(String, f64)>) = (0.0, vec![]);
    for (i, r) in d.rings.iter().enumerate() {
        let st = &d.states[i][k];
        let gas = st.gas * split.gas;
        let area_m2 =
            m::PI * (r.outer_kpc * r.outer_kpc - r.inner_kpc * r.inner_kpc) * KPC_M * KPC_M;
        // plumbing: [Fe/H] in dex to a ratio.
        let z = m::pow(10.0, st.feh);
        let tau_v = run(DUST_DEPTH, &[gas * msun() / area_m2.max(1.0), z])?;
        let born = split.ring(d, i, at);
        let (young, old): (Vec<_>, Vec<_>) = born.iter().partition(|b| b.0 < YOUNG_GYR);
        let yp = Part {
            spec: light(&ssp, &grid, &young, tau_v)?,
            sfr: young_rate(&born),
            stars: keep * young.iter().map(|b| b.1).sum::<f64>(),
            gas,
        };
        let op = Part {
            spec: light(&ssp, &grid, &old, tau_v)?,
            sfr: 0.0,
            stars: keep * old.iter().map(|b| b.1).sum::<f64>(),
            gas: 0.0,
        };
        total.add(&yp, 1.0);
        total.add(&op, 1.0);
        let (q, glow) = knot_glow(&table, &ssp, &young, tau_v)?;
        glow_q += q;
        for l in &glow.lines {
            if let Some(t) = glow_lines.iter_mut().find(|t| t.0 == l.line) {
                t.1 += l.power_w;
            } else {
                glow_lines.push((l.line.clone(), l.power_w));
            }
        }
        rings_json.push(serde_json::json!({
            "part": "ring", "index": i,
            "inner_kpc": r.inner_kpc, "outer_kpc": r.outer_kpc,
            "tau_v": tau_v, "metal_ratio": z,
            "young": yp.json(&grid, eye)?, "old": op.json(&grid, eye)?,
            "glow": glow_json(q, &glow),
        }));
    }
    // The bulge: its stars moved in from the disc and from what merged, so
    // their ages are the galaxy's own; its light per M☉ is the history's.
    let bulge_born: Vec<(f64, f64)> = split
        .hist
        .iter()
        .filter(|b| b.0 >= YOUNG_GYR)
        .map(|b| (b.0, b.1 * split.bulge))
        .collect();
    let bp = Part {
        spec: light(&ssp, &grid, &bulge_born, 0.0)?,
        sfr: 0.0,
        stars: then.bulge.max(0.0),
        gas: 0.0,
    };
    total.add(&bp, 1.0);
    // Remains (GH4): each component's blobs, each its own galaxy's stars.
    let mut remains_json = vec![];
    if let Some(asm) = &g.assembled {
        if let Some((op, rp)) = &asm.shapes_with {
            let blobs = sse_cosmos::remains::blobs(&asm.components, op, rp, at);
            let shells = sse_cosmos::remains::shells(&asm.components, op, rp, at);
            for (ci, c) in asm.components.iter().enumerate() {
                let mine: Vec<_> = blobs.iter().filter(|b| b.component == ci).collect();
                let lost: f64 = mine.iter().map(|b| b.stars).sum();
                if lost <= 0.0 {
                    continue;
                }
                let formed: f64 = c.births.iter().map(|b| b.stars).sum();
                if formed <= 0.0 {
                    continue;
                }
                // Light per M☉ of stars still shining, from its own births.
                let born: Vec<(f64, f64)> = taken_births(&c.births, at)
                    .iter()
                    .map(|b| (b.0, b.1 / (formed * keep)))
                    .collect();
                let per = Part {
                    spec: light(&ssp, &grid, &born, 0.0)?,
                    sfr: 0.0,
                    stars: 1.0,
                    gas: 0.0,
                };
                total.add(&per, lost);
                let per_msun = per.json(&grid, eye)?;
                // One part for each kind of shape its stars are in now.
                for kind in ["stream", "shell", "mixed remains"] {
                    let these = mine.iter().filter(|b| b.kind == kind);
                    let rows: Vec<Vec<f64>> = these
                        .clone()
                        .map(|b| {
                            let strand = b.strand.map_or(-1.0, |k| k as f64);
                            let tail = [b.stars, strand, b.along];
                            let all = b.at.iter().chain(&b.cov).chain(&tail);
                            all.map(|v| four_figures(*v)).collect()
                        })
                        .collect();
                    if rows.is_empty() {
                        continue;
                    }
                    let mut part = serde_json::json!({
                        "part": "remains", "from": c.from, "kind": kind,
                        "stars_msun": these.map(|b| b.stars).sum::<f64>(),
                        "per_msun": per_msun, "blobs": rows,
                    });
                    if kind == "shell" {
                        let own = shells.iter().filter(|s| s.component == ci);
                        part["shells"] = own
                            .map(|s| {
                                serde_json::json!({
                                    "strand": s.strand, "dir": s.dir,
                                    "radius_kpc": s.radius_kpc, "thick_kpc": s.thick_kpc,
                                    "half_angle_deg": s.half_angle_deg, "stars_msun": s.stars,
                                })
                            })
                            .collect();
                    }
                    remains_json.push(part);
                }
            }
        }
    }
    // Satellites (UR2b): each whole dwarf where it was at this time, its own
    // galaxy's stars still bound, as their own light (no dust: a dwarf's
    // gas is thin). Each is a place: its address is its progenitor's.
    let mut sats_json = vec![];
    // The dark part (UR3; dark matter lens design 4.5): each whole satellite
    // still holds its own dark matter, lit or not, at the universe's mix.
    let dark_share = a.halo.dark_msun / a.halo.m200_msun.max(1.0);
    let mut starless_json = vec![];
    let mut in_satellites = 0.0;
    if let Some(asm) = &g.assembled {
        for s in &asm.satellites {
            let Some((pos, kept)) = s.at(at) else {
                continue;
            };
            let dark = dark_share * s.mass_at(at).map_or(0.0, |x| x.1);
            in_satellites += dark;
            let born: Vec<(f64, f64)> = taken_births(&s.births, at)
                .iter()
                .map(|b| (b.0, b.1 * kept))
                .collect();
            let stars = keep * born.iter().map(|b| b.1).sum::<f64>();
            if stars <= 0.0 {
                starless_json.push(serde_json::json!({
                    "part": "dark_satellite", "address": s.from,
                    "at_kpc": pos, "dark_msun": dark,
                }));
                continue;
            }
            let p = Part {
                spec: light(&ssp, &grid, &born, 0.0)?,
                sfr: young_rate(&born),
                stars,
                gas: 0.0,
            };
            total.add(&p, 1.0);
            // plumbing: kpc/Gyr to km/s.
            let v = s.fate.motion_at(at).map_or([0.0; 3], |m| m.1);
            let kms = v.map(|c| c / sse_cosmos::infall::kms());
            sats_json.push(serde_json::json!({
                "part": "satellite", "address": s.from,
                "at_kpc": pos, "velocity_kms": kms, "stars_kept": kept,
                "half_kpc": s.half_kpc, "spin": s.spin.map(four_figures), "dark_msun": dark,
                "light": p.json(&grid, eye)?,
            }));
        }
    }
    // Closure (section 6): the parts' starlight before dust against the
    // galaxy's own history, the light the sky reads it by from afar.
    let undimmed = |born: &[(f64, f64)]| light(&ssp, &grid, born, 0.0);
    let mut parts_bare = 0.0;
    let v_at = grid.lam.iter().position(|l| *l >= 5.5e-7).unwrap_or(0);
    for i in 0..d.rings.len() {
        parts_bare += undimmed(&split.ring(d, i, at))?[v_at];
    }
    parts_bare += bp.spec[v_at];
    let whole = undimmed(hist)?[v_at] * lit;
    let outer = d.rings.last().map_or(1.0, |r| r.outer_kpc);
    let mut out = serde_json::json!({
        "kind": "galaxy",
        "at_s": a.at_s,
        "extent_kpc": outer,
        "summary": total.json(&grid, eye)?,
        "glow": glow_json(glow_q, &sse_light::line_glow::line_glow(
            &table,
            &glow_lines.iter().map(|(l, p)| (l.as_str(), *p)).collect::<Vec<_>>(),
        ).map_err(|e| err("eval", e))?),
        "dust": dust_ratios(eye, &grid)?,
        // Its dark matter: the whole inside r200, how it lies, and what of it
        // sits in satellites still whole (take that out of the smooth halo).
        "dark": {
            "dark_msun": a.halo.dark_msun,
            "in_satellites_msun": in_satellites,
            "r200_kpc": a.halo.r200_kpc,
            "profile": {
                "alpha": a.halo.alpha, "beta": a.halo.beta, "gamma": a.halo.gamma,
                "scale_kpc": a.halo.rs_kpc,
                "at_scale_msun_kpc3": a.halo.dark_density(a.halo.rs_kpc),
            },
        },
        "shape_kpc": { "disc_scale": g.now.disc_kpc, "outer": outer, "bulge_half": a.bulge_half_kpc },
        "closure": {
            "parts_v": parts_bare,
            "galaxy_v": whole,
            "share": if whole > 0.0 { parts_bare / whole } else { 0.0 },
            "says": "the rings' and the bulge's starlight in V before dust over the galaxy's own history's as the sky lights it (scaled to its stars, fudge F37)",
        },
        "units": "seen_w and bands.visible: W as the eye weighs it (× 683 for lumens), starlight only: the rings' gas glow (Hα, Hβ) is `glow`, the sum of the rings' own; infrared, ultraviolet: λL_λ at Ks and U, W; xray: W (0.5–8 keV); radio: W in the 21 cm line; places kpc, the disc's spin +z",
        "references": [
            "Blitz and Rosolowsky 2006 and the G3 rings: each ring's stars formed step by step, from its cold clouds",
            "the sky's simple stellar population (fill-star IMF and states as blackbodies)",
            "Cardelli, Clayton and Mathis 1989: dust by wavelength",
            DUST_DEPTH, ATTENUATION, BIRTH_CLOUD, XRAY, HI_LINE,
            "Osterbrock and Ferland 2006: case B recombination, Hα per recombination and Hα/Hβ 2.86; every ionising photon caught (fudge row Galaxy knots glow)",
        ],
    });
    if a.detail >= 1 {
        let mut children = rings_json;
        children.push(serde_json::json!({ "part": "bulge", "half_kpc": a.bulge_half_kpc, "light": bp.json(&grid, eye)? }));
        children.extend(remains_json);
        children.extend(sats_json);
        children.extend(starless_json);
        out["children"] = serde_json::Value::Array(children);
    }
    Ok(out)
}
