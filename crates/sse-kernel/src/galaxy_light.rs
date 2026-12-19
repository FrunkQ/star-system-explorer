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
use sse_cosmos::galaxy::Galaxy;
use sse_cosmos::rings::Disc;
use sse_light::table::Eye;

/// A solar mass (kg) from the sheet in force; a kiloparsec (m) and a year (s)
/// are units.
fn msun() -> f64 {
    sse_physics::constant_or_base("M_sun").unwrap_or(f64::NAN)
}
const KPC_M: f64 = 1.0e3 * sse_core::sheet::PC;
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

fn run(id: &str, x: &[f64]) -> Result<f64, Response> {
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

/// A ring's births up to `at` (Gyr): each step's stars at the step's middle
/// age; the step now is split in four so the youngest light is not smeared.
// plumbing: bookkeeping of the ring's steps.
fn ring_births(d: &Disc, ring: usize, at: f64) -> Vec<(f64, f64)> {
    let r = &d.rings[ring];
    let mut out = vec![];
    for (k, &formed) in r.formed.iter().enumerate() {
        let (t0, t1) = (d.time(k), d.time(k + 1));
        if t0 >= at {
            break;
        }
        let end = t1.min(at);
        let share = (end - t0) / (t1 - t0);
        let sub = if end >= at - (t1 - t0) { 4 } else { 1 };
        for j in 0..sub {
            let t = t0 + (end - t0) * (j as f64 + 0.5) / sub as f64;
            out.push((at - t, formed * share / sub as f64));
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
    pub detail: u32,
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
    let mut total = Part::default();
    let mut rings_json = vec![];
    for (i, r) in d.rings.iter().enumerate() {
        let st = &d.states[i][k];
        let area_m2 =
            m::PI * (r.outer_kpc * r.outer_kpc - r.inner_kpc * r.inner_kpc) * KPC_M * KPC_M;
        // plumbing: [Fe/H] in dex to a ratio.
        let z = m::pow(10.0, st.feh);
        let tau_v = run(DUST_DEPTH, &[st.gas * msun() / area_m2.max(1.0), z])?;
        let born = ring_births(d, i, at);
        let (young, old): (Vec<_>, Vec<_>) = born.iter().partition(|b| b.0 < YOUNG_GYR);
        let yp = Part {
            spec: light(&ssp, &grid, &young, tau_v)?,
            sfr: young_rate(&born),
            stars: keep * young.iter().map(|b| b.1).sum::<f64>(),
            gas: st.gas,
        };
        let op = Part {
            spec: light(&ssp, &grid, &old, tau_v)?,
            sfr: 0.0,
            stars: keep * old.iter().map(|b| b.1).sum::<f64>(),
            gas: 0.0,
        };
        total.add(&yp, 1.0);
        total.add(&op, 1.0);
        rings_json.push(serde_json::json!({
            "part": "ring", "index": i,
            "inner_kpc": r.inner_kpc, "outer_kpc": r.outer_kpc,
            "tau_v": tau_v, "metal_ratio": z,
            "young": yp.json(&grid, eye)?, "old": op.json(&grid, eye)?,
        }));
    }
    // The galaxy's own history, lit as the sky lights it (fudge F37): stars
    // brought in by mergers shine as if they formed as its own did, so the
    // history is scaled to leave the stars it has.
    let then = state_at(g, at);
    let hist = births(g, at);
    let own: f64 = hist.iter().map(|b| b.1).sum::<f64>() * keep;
    let lit = if own > 0.0 {
        (then.stars / own).max(1.0)
    } else {
        1.0
    };
    // The bulge: its stars moved in from the disc and from what merged, so
    // their ages are the galaxy's own; its light per M☉ is the history's.
    let per_star = if own > 0.0 {
        then.bulge.max(0.0) / own
    } else {
        0.0
    };
    let bulge_born: Vec<(f64, f64)> = hist.iter().map(|b| (b.0, b.1 * per_star)).collect();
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
                let born: Vec<(f64, f64)> = c
                    .births
                    .iter()
                    .filter(|b| b.born() < at)
                    .map(|b| (at - b.born(), b.stars / (formed * keep)))
                    .collect();
                let per = Part {
                    spec: light(&ssp, &grid, &born, 0.0)?,
                    sfr: 0.0,
                    stars: 1.0,
                    gas: 0.0,
                };
                total.add(&per, lost);
                let rows: Vec<serde_json::Value> = mine
                    .iter()
                    .map(|b| {
                        serde_json::json!([
                            b.at[0], b.at[1], b.at[2], b.cov[0], b.cov[1], b.cov[2], b.cov[3],
                            b.cov[4], b.cov[5], b.stars
                        ])
                    })
                    .collect();
                remains_json.push(serde_json::json!({
                    "part": "remains", "from": c.from, "kind": mine[0].kind,
                    "stars_msun": lost, "per_msun": per.json(&grid, eye)?,
                    "blobs": rows,
                }));
            }
        }
    }
    // Satellites (UR2b): each whole dwarf where it was at this time, its own
    // galaxy's stars still bound, as their own light (no dust: a dwarf's
    // gas is thin). Each is a place: its address is its progenitor's.
    let mut sats_json = vec![];
    if let Some(asm) = &g.assembled {
        for s in &asm.satellites {
            let Some((pos, kept)) = s.at(at) else {
                continue;
            };
            let born: Vec<(f64, f64)> = s
                .births
                .iter()
                .filter(|b| b.born() < at)
                .map(|b| (at - b.born(), b.stars * kept))
                .collect();
            let stars = keep * born.iter().map(|b| b.1).sum::<f64>();
            if stars <= 0.0 {
                continue;
            }
            let p = Part {
                spec: light(&ssp, &grid, &born, 0.0)?,
                sfr: young_rate(&born),
                stars,
                gas: 0.0,
            };
            total.add(&p, 1.0);
            sats_json.push(serde_json::json!({
                "part": "satellite", "address": s.from,
                "at_kpc": pos, "half_kpc": s.half_kpc,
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
        parts_bare += undimmed(&ring_births(d, i, at))?[v_at];
    }
    parts_bare += bp.spec[v_at];
    let whole = undimmed(&hist)?[v_at] * lit;
    let outer = d.rings.last().map_or(1.0, |r| r.outer_kpc);
    let mut out = serde_json::json!({
        "kind": "galaxy",
        "at_s": a.at_s,
        "extent_kpc": outer,
        "summary": total.json(&grid, eye)?,
        "shape_kpc": { "disc_scale": g.now.disc_kpc, "outer": outer, "bulge_half": a.bulge_half_kpc },
        "closure": {
            "parts_v": parts_bare,
            "galaxy_v": whole,
            "share": if whole > 0.0 { parts_bare / whole } else { 0.0 },
            "says": "the rings' and the bulge's starlight in V before dust over the galaxy's own history's as the sky lights it (scaled to its stars, fudge F37)",
        },
        "units": "seen_w and bands.visible: W as the eye weighs it (× 683 for lumens); infrared, ultraviolet: λL_λ at Ks and U, W; xray: W (0.5–8 keV); radio: W in the 21 cm line; places kpc, the disc's spin +z",
        "references": [
            "Kennicutt 1998 and the G3 rings: each ring's stars formed step by step",
            "the sky's simple stellar population (fill-star IMF and states as blackbodies)",
            "Cardelli, Clayton and Mathis 1989: dust by wavelength",
            DUST_DEPTH, ATTENUATION, BIRTH_CLOUD, XRAY, HI_LINE,
        ],
    });
    if a.detail >= 1 {
        let mut children = rings_json;
        children.push(serde_json::json!({ "part": "bulge", "half_kpc": a.bulge_half_kpc, "light": bp.json(&grid, eye)? }));
        children.extend(remains_json);
        children.extend(sats_json);
        out["children"] = serde_json::Value::Array(children);
    }
    Ok(out)
}
