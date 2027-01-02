//! How warm the air is above the weather (HA1).
//!
//! Above where churning reaches, each level is as warm as it must be to shed
//! what it takes in: the world's glow from below, and the starlight its own
//! gases catch. Methane, carbon dioxide and water vapour catch a star's red
//! and infrared light, ozone its ultraviolet. What sheds heat is what the
//! climate already counts: its own gas law, and the pairs and lines in ten
//! bands ([`crate::bands`]). Ozone is made where the light that splits oxygen
//! gets to (Chapman's balance), as much of it as a world's oxygen makes under
//! its star.
//!
//! No world is named and no height is typed: Earth's warm layer at 50 km, the
//! giants' and Titan's are the same sum with other gases in it.

use crate::bands::Bands;
use crate::gases::{Mix, GASES, N};
use sse_core::math as m;
use sse_physics::Law;
use std::collections::BTreeMap;
use std::sync::Arc;

/// A world as its high air feels it.
#[derive(Clone, Copy, Debug)]
pub struct Under {
    /// Its star's light falling on it, facing it, W/m2, and how hot the star is, K.
    pub starlight_w_m2: f64,
    pub star_k: f64,
    /// How warm the whole of it glows, seen from space, K.
    pub glows_k: f64,
    pub gravity_m_s2: f64,
    /// Pressure at its ground, or at the level its heights are counted from, Pa.
    pub ground_pa: f64,
    pub molar_kg: f64,
    /// No sea lies on it.
    pub dry: bool,
}

/// The air's warmth by pressure, deepest first.
#[derive(Clone, PartialEq, Debug, Default)]
pub struct High {
    pub pa: Vec<f64>,
    pub t_k: Vec<f64>,
    /// Ozone's share of the air by molecules at each.
    pub ozone: Vec<f64>,
}

impl High {
    /// How warm it is at a pressure, Pa; past its ends, as at them.
    // plumbing: reads between two levels
    pub fn at(&self, pa: f64) -> f64 {
        let n = self.pa.len();
        if n < 2 {
            return self.t_k.first().copied().unwrap_or(0.0);
        }
        let i = self.pa.partition_point(|p| *p > pa).clamp(1, n - 1);
        let u = m::ln(self.pa[i - 1] / pa) / m::ln(self.pa[i - 1] / self.pa[i]);
        self.t_k[i - 1] + (self.t_k[i] - self.t_k[i - 1]) * u.clamp(0.0, 1.0)
    }
}

/// Steps of pressure to a power of e, and the thinnest air worked out: thinner
/// than this its molecules meet too seldom to share their warmth.
const TO_E: f64 = 2.0;
const THINNEST_PA: f64 = 0.1;
/// Close enough for a temperature, K, and for ozone's whole column.
const NEAR_K: f64 = 0.02;
const NEAR_SHARE: f64 = 1.0e-3;
const ROUNDS: usize = 60;
/// Less oxygen than this share makes no ozone worth counting.
const LEAST_OXYGEN: f64 = 1.0e-9;

/// One gas's bands of starlight.
struct Takes {
    gas: String,
    /// Where each band begins and ends, m, and what a molecule takes of each
    /// of its parts, m2.
    bands: Vec<([f64; 2], Vec<f64>)>,
}

/// Ozone's rows: how it is made, and what it takes.
struct Ozone {
    /// Its bands: cross-section, mean wavelength; the last is visible light.
    k: Vec<f64>,
    middle: Vec<f64>,
    visible_m: [f64; 2],
    /// The light that splits oxygen: what oxygen takes, what ozone takes, how
    /// much it splits.
    splits: [Vec<f64>; 3],
    /// Stars, coolest first: temperature, the six numbers of the column, the
    /// share of its light in each band of ultraviolet.
    stars: Vec<(f64, Vec<f64>, Vec<f64>)>,
}

struct Laws {
    below: Law,
    taken: Law,
    shed: Law,
    warmth: Law,
    column: Law,
    left: Law,
    lean: Law,
    depth: Law,
    bands: Bands,
    parts: Vec<f64>,
    takes: Vec<Takes>,
    ozone: Ozone,
    avogadro: f64,
    gas_constant: f64,
    /// Molar masses of the gases the climate's own law reads, kg.
    greys: [f64; 3],
}

const NM: f64 = 1.0e-9;

// plumbing: reads the sheet's rows
fn laws() -> Result<Arc<Laws>, String> {
    let kept: Arc<Result<Arc<Laws>, String>> =
        sse_physics::memo("sse-air.high", || read_laws().map(Arc::new));
    (*kept).clone()
}

// plumbing: reads the sheet's rows
fn read_laws() -> Result<Laws, String> {
    let sheet = sse_physics::sheet_with("substances");
    let list = |v: &serde_json::Value| -> Option<Vec<f64>> {
        v.as_array()?
            .iter()
            .map(serde_json::Value::as_f64)
            .collect()
    };
    let rows = |v: &serde_json::Value| -> Option<Vec<Vec<f64>>> {
        v.as_array()?.iter().map(list).collect()
    };
    let row = |id: &str| sheet.row("substances", id);
    let light = |id: &str| row(id).and_then(|r| r.get("optical")?.get("starlight"));
    let bad = |id: &str| format!("{id}: its starlight rows are not whole");
    let mut parts = vec![];
    let mut takes = vec![];
    for id in GASES.iter().chain(&["h2o"]) {
        let Some(r) = light(id).filter(|r| r["kind"] == "bands") else {
            continue;
        };
        let edges = list(&r["edges_nm"]).ok_or_else(|| bad(id))?;
        let k = rows(&r["k"]["v"]).ok_or_else(|| bad(id))?;
        parts = list(&r["parts"]).ok_or_else(|| bad(id))?;
        if k.len() + 1 != edges.len() || k.iter().any(|x| x.len() != parts.len()) {
            return Err(bad(id));
        }
        let ends = edges.windows(2).map(|e| [e[0] * NM, e[1] * NM]);
        takes.push(Takes {
            gas: (*id).into(),
            bands: ends.zip(k).collect(),
        });
    }
    let o3 = || bad("o3");
    let (own, made) = (
        light("o3").ok_or_else(o3)?,
        row("o3").and_then(|r| r.get("made_under")).ok_or_else(o3)?,
    );
    let ends = rows(&own["bands_nm"]).ok_or_else(o3)?;
    let visible = ends.last().filter(|e| e.len() == 2).ok_or_else(o3)?;
    let splits = light("o2").ok_or_else(|| bad("o2"))?;
    let split = |name: &str| list(&splits[name]["v"]).ok_or_else(|| bad("o2"));
    let star_k = list(&made["star_k"]).ok_or_else(o3)?;
    let fits = rows(&made["column"]["v"]).ok_or_else(o3)?;
    let shares = rows(&made["ultraviolet"]["v"]).ok_or_else(o3)?;
    let ozone = Ozone {
        k: list(&own["k"]["v"]).ok_or_else(o3)?,
        middle: list(&own["middle_nm"]).ok_or_else(o3)?,
        visible_m: [visible[0] * NM, visible[1] * NM],
        splits: [split("k")?, split("shade")?, split("weight")?],
        stars: star_k
            .into_iter()
            .zip(fits)
            .zip(shares)
            .map(|((t, f), s)| (t, f, s))
            .collect(),
    };
    let molar = |id: &str| sheet.molar_mass_kg_mol(id).ok_or_else(|| bad(id));
    let constant = |id: &str| sse_physics::constant_or_shipped(id).ok_or("no gas constants");
    Ok(Laws {
        below: sse_physics::law("sse.light.share_below")?,
        taken: sse_physics::law("sse.air.starlight_taken")?,
        shed: sse_physics::law("sse.air.heat_shed")?,
        warmth: sse_physics::law("sse.air.high_warmth")?,
        column: sse_physics::law("sse.air.ozone_column")?,
        left: sse_physics::law("sse.air.light_left")?,
        lean: sse_physics::law("sse.air.ozone_lean")?,
        depth: sse_physics::law("sse.climate.gas_infrared_depth")?,
        bands: Bands::read_sheet()?,
        parts,
        takes,
        ozone,
        avogadro: constant("N_A")?,
        gas_constant: constant("R_gas")?,
        greys: [molar("co2")?, molar("h2o")?, molar("ch4")?],
    })
}

/// How warm air with these gases (shares by molecules) is above the weather.
/// Nothing where the world has no air, no warmth or no weight.
pub fn high(shares: &BTreeMap<String, f64>, w: &Under) -> Result<High, String> {
    let sound = [w.ground_pa, w.gravity_m_s2, w.molar_kg, w.glows_k];
    if sound.iter().any(|x| !(x.is_finite() && *x > 0.0)) || w.ground_pa <= THINNEST_PA {
        return Ok(High::default());
    }
    let l = laws()?;
    let share = |id: &str| shares.get(id).copied().unwrap_or(0.0).max(0.0);
    let steps = (m::ln(w.ground_pa / THINNEST_PA) * TO_E) as usize + 1;
    let pa: Vec<f64> = (0..steps)
        .map(|i| w.ground_pa * m::exp(-(i as f64) / TO_E))
        .collect();
    // Molecules over each square metre, for each pascal of their weight.
    let over = l.avogadro / (w.gravity_m_s2 * w.molar_kg);
    let (ozone, heats) = l.starlight(&share, w, &pa, over)?;
    let mut mix: Mix = [0.0; N];
    for (x, id) in mix.iter_mut().zip(GASES) {
        *x = share(id);
    }
    // What the climate's own law reads, kg over each square metre for each pascal.
    let greys = ["co2", "h2o", "ch4"].map(share);
    let held: [f64; 3] =
        std::array::from_fn(|i| greys[i] * l.greys[i] / (w.gravity_m_s2 * w.molar_kg));
    let depth = |p: f64, t: f64| -> Result<f64, String> {
        let [c, v, h] = held.map(|x| x * p);
        let own = l.depth.run1(&[c, v, h, p, f64::from(w.dry), t])?;
        let dense = p / (l.gas_constant * t) * l.avogadro;
        Ok(own + l.bands.above(&mix, [t, p, dense, over * p])?)
    };
    // Half a step to each side of a level.
    let half = m::exp(0.5 / TO_E);
    let mut t = l.warmth.run1(&[w.glows_k, 0.0, 0.0])?;
    let mut t_k = vec![];
    for (p, q) in pa.iter().zip(&heats) {
        for _ in 0..ROUNDS {
            let (up, down) = (p / half, p * half);
            let k = l
                .shed
                .run1(&[depth(up, t)?, depth(down, t)?, up, down, w.gravity_m_s2])?;
            let to = l.warmth.run1(&[w.glows_k, *q, k])?;
            let moved = to - t;
            t += 0.5 * moved;
            if moved.abs() < NEAR_K {
                break;
            }
        }
        t_k.push(t);
    }
    Ok(High { pa, t_k, ozone })
}

impl Laws {
    /// Ozone's share at each level, and the starlight each kilogram there
    /// takes in, W/kg.
    fn starlight(
        &self,
        share: &impl Fn(&str) -> f64,
        w: &Under,
        pa: &[f64],
        over: f64,
    ) -> Result<(Vec<f64>, Vec<f64>), String> {
        let mut heats = vec![0.0; pa.len()];
        let lit = w.starlight_w_m2 > 0.0 && w.star_k > 0.0;
        if !lit {
            return Ok((vec![0.0; pa.len()], heats));
        }
        let within = |[a, b]: [f64; 2]| -> Result<f64, String> {
            Ok(self.below.run1(&[b, w.star_k])? - self.below.run1(&[a, w.star_k])?)
        };
        let mut each = vec![0.0; pa.len()];
        for g in &self.takes {
            let x = share(&g.gas);
            if x <= 0.0 {
                continue;
            }
            let above: Vec<f64> = pa.iter().map(|p| x * over * p).collect();
            for (ends, k) in &g.bands {
                let s = within(*ends)?;
                for (part, k) in self.parts.iter().zip(k).filter(|(_, k)| **k > 0.0) {
                    let (s, f, mol) = ([s * part], [w.starlight_w_m2], [w.molar_kg]);
                    self.taken
                        .run_many(&[&f, &s, &[*k], &[x], &mol, &above], &mut each)?;
                    heats.iter_mut().zip(&each).for_each(|(h, q)| *h += q);
                }
            }
        }
        let oxygen = share("o2");
        if oxygen < LEAST_OXYGEN {
            return Ok((vec![0.0; pa.len()], heats));
        }
        let o = &self.ozone;
        let (whole, mut of_star) = self.under_star(w, oxygen)?;
        of_star.push(within(o.visible_m)?);
        let (x3, above) = self.spread(oxygen, whole, &of_star, pa, over)?;
        for (s, k) in of_star.iter().zip(&o.k) {
            let (f, mol) = ([w.starlight_w_m2], [w.molar_kg]);
            self.taken
                .run_many(&[&f, &[*s], &[*k], &x3, &mol, &above], &mut each)?;
            heats.iter_mut().zip(&each).for_each(|(h, q)| *h += q);
        }
        Ok((x3, heats))
    }

    /// Ozone over each square metre, and the star's ultraviolet, between the
    /// two measured stars nearest in warmth. Past the last, its own.
    // plumbing: reads between the rows
    fn under_star(&self, w: &Under, oxygen: f64) -> Result<(f64, Vec<f64>), String> {
        let stars = &self.ozone.stars;
        let moles = oxygen * w.ground_pa / (w.gravity_m_s2 * w.molar_kg);
        let hi = stars
            .partition_point(|s| s.0 < w.star_k)
            .clamp(1, stars.len() - 1);
        let (a, b) = (&stars[hi - 1], &stars[hi]);
        let u = ((w.star_k - a.0) / (b.0 - a.0)).clamp(0.0, 1.0);
        let column = |s: &(f64, Vec<f64>, Vec<f64>)| {
            let mut x = s.1.clone();
            x.push(moles);
            self.column.run1(&x)
        };
        let (na, nb) = (column(a)?, column(b)?);
        let mix = |x: f64, y: f64| x + (y - x) * u;
        // A star's ultraviolet rises by powers with its warmth.
        let uv = a.2.iter().zip(&b.2);
        let uv = uv.map(|(x, y)| m::exp(mix(m::ln(*x), m::ln(*y)))).collect();
        Ok((mix(na, nb), uv))
    }

    /// Where the ozone is: its share at each level and how much is over it,
    /// for `whole` of it over each square metre.
    fn spread(
        &self,
        oxygen: f64,
        whole: f64,
        of_star: &[f64],
        pa: &[f64],
        over: f64,
    ) -> Result<(Vec<f64>, Vec<f64>), String> {
        let o = &self.ozone;
        let [takes, shade, splits] = &o.splits;
        let breaks: Vec<f64> = (0..o.k.len())
            .map(|i| of_star[i] * o.middle[i] * o.k[i])
            .collect();
        let most = breaks.iter().fold(0.0, |a: f64, b| a.max(*b));
        let breaks: Vec<f64> = breaks.iter().map(|b| b / most).collect();
        let (mut x3, mut above) = (vec![0.0; pa.len()], vec![0.0; pa.len()]);
        let (mut made, mut broken) = (vec![0.0; takes.len()], vec![0.0; breaks.len()]);
        // Down from the top, as much as `scale` makes of it: what is over a
        // level shades it.
        let mut down = |scale: f64| -> Result<f64, String> {
            let mut sum = 0.0;
            for i in (0..pa.len()).rev() {
                let next = pa.get(i + 1).copied().unwrap_or(0.0);
                let air = (pa[i] - next) * over;
                self.left.run_many(
                    &[splits, takes, &[oxygen * over * pa[i]], shade, &[sum]],
                    &mut made,
                )?;
                self.left
                    .run_many(&[&breaks, &o.k, &[sum], &[0.0], &[0.0]], &mut broken)?;
                let (light, harm) = (made.iter().sum::<f64>(), broken.iter().sum::<f64>());
                x3[i] = scale * self.lean.run1(&[oxygen, pa[i], light, harm])?;
                sum += x3[i] * air;
                above[i] = sum;
            }
            Ok(sum)
        };
        if whole <= 0.0 {
            return Ok((vec![0.0; pa.len()], vec![0.0; pa.len()]));
        }
        // More light to make it gives more, but ever less, as it shades
        // itself: steps by how fast the last one grew, held between what was
        // too little and too much.
        let (mut low, mut high) = (f64::NEG_INFINITY, f64::INFINITY);
        let (mut at, mut last) = (0.0, None::<(f64, f64)>);
        for _ in 0..ROUNDS {
            let got = m::ln(down(m::exp(at))?.max(f64::MIN_POSITIVE) / whole);
            if got.abs() < NEAR_SHARE {
                break;
            }
            if got > 0.0 {
                high = at;
            } else {
                low = at;
            }
            let grew = last.map_or(1.0, |(a, g)| ((got - g) / (at - a)).clamp(0.05, 1.0));
            last = Some((at, got));
            let to = at - got / grew;
            at = if to > low && to < high {
                to
            } else {
                0.5 * (low + high)
            };
        }
        Ok((x3, above))
    }
}

#[cfg(test)]
#[path = "high_tests.rs"]
mod tests;
