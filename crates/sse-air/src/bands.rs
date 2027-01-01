//! Heat held in by gas molecules in pairs (AG1). Nitrogen and hydrogen take
//! no heat alone, but do while two of them collide, or one with methane. The
//! data sheet has what each pair takes in ten bands of colour
//! (`optical.absorption`, kind `pair`). Each band lets heat out from the level
//! where the air above is clear in it; what gets out in all, over what the
//! ground glows, is how grey the air is. Ammonia, carbon monoxide and the
//! sulphur gases take heat alone, in lines of their own (kind `lines`), in the
//! same ten bands.

use crate::gases::{Gases, Mix, GASES};
use sse_core::math as m;
use sse_physics::Law;

/// The coldest and warmest the rows are laid out for, and the step, K.
const COLD_K: usize = 40;
const WARM_K: usize = 700;
const STEP_K: usize = 10;
/// The shares of a glow are laid out by its wavelength times its
/// temperature, m K: this many to a power of e, from the first.
const SHARES_FROM: f64 = 1.0e-4;
const SHARES_TO_E: f64 = 40.0;
const SHARES: usize = 400;

pub(crate) struct Bands {
    dims: Law,
    shuts: Law,
    level: Law,
    depth: Law,
    /// Each pair's two gases and what it takes in each band, m5, at each step
    /// of temperature.
    of: Vec<(usize, usize, Vec<Vec<f64>>)>,
    /// Each gas with lines of its own: what a molecule takes, m2, and how much
    /// of a band its lines cover for each pascal, at each step of temperature.
    lines: Vec<(usize, [Vec<Vec<f64>>; 2])>,
    /// Where the bands meet, m, longest first: one more than the bands.
    edges_m: Vec<f64>,
    redder: Vec<f64>,
}

impl Bands {
    /// The rows of the sheet in force, their bands' ends half way (by photon
    /// energy) between the middles the rows are given at.
    // plumbing: reads the sheet's rows and lays them out by the kelvin
    pub(crate) fn read_sheet() -> Result<Bands, String> {
        let sheet = sse_physics::sheet_with("substances");
        let numbers = |v: &serde_json::Value| -> Option<Vec<f64>> {
            v.as_array()?
                .iter()
                .map(serde_json::Value::as_f64)
                .collect()
        };
        let (mut of, mut lines) = (vec![], vec![]);
        let mut middles: Vec<f64> = vec![];
        for (a, id) in GASES.iter().enumerate() {
            let rows = sheet
                .row("substances", id)
                .and_then(|r| r.get("optical")?.get("absorption")?.as_array());
            for row in rows.into_iter().flatten() {
                // Rows averaged over the bands of heat; finer tables, for a
                // star's own colours, are the light's to read.
                if row["averaged"] != "bands" {
                    continue;
                }
                let pair = row["kind"] == "pair";
                let bad = || format!("{id}: its absorption row in bands is not whole");
                let nm = numbers(&row["lambda_nm"]).ok_or_else(bad)?;
                let at_k = numbers(&row["at_k"]).ok_or_else(bad)?;
                if at_k.is_empty() || nm.len() < 2 {
                    return Err(bad());
                }
                if middles.is_empty() {
                    middles = nm.iter().rev().map(|l| 1.0e9 / l).collect();
                } else if middles.len() != nm.len() {
                    return Err(format!("{id}: its bands are not the ones of the rest"));
                }
                let laid = |name: &str| -> Result<Vec<Vec<f64>>, String> {
                    let k: Vec<Vec<f64>> = row[name]["v"]
                        .as_array()
                        .and_then(|v| v.iter().map(numbers).collect())
                        .ok_or_else(bad)?;
                    if k.len() != at_k.len() || k.iter().any(|r| r.len() != nm.len()) {
                        return Err(bad());
                    }
                    let at = |kelvin: usize| {
                        let t = kelvin as f64;
                        let i = at_k.partition_point(|x| *x <= t);
                        let (lo, hi) = (i.max(1) - 1, i.min(at_k.len() - 1));
                        let span = at_k[hi] - at_k[lo];
                        let u = if span > 0.0 {
                            (t - at_k[lo]) / span
                        } else {
                            0.0
                        };
                        // Longest wavelength first, as the edges.
                        let mix = |j: usize| k[lo][j] + (k[hi][j] - k[lo][j]) * u;
                        (0..nm.len()).rev().map(mix).collect()
                    };
                    Ok((COLD_K..=WARM_K).step_by(STEP_K).map(at).collect())
                };
                if pair {
                    let partner = row["partner"].as_str().ok_or_else(bad)?;
                    of.push((a, crate::place_of(partner), laid("k")?));
                } else {
                    lines.push((a, [laid("k")?, laid("width")?]));
                }
            }
        }
        let mut edges_m = vec![f64::INFINITY];
        for w in middles.windows(2) {
            edges_m.push(2.0 / (w[0] + w[1]));
        }
        if let [.., a, b] = middles[..] {
            edges_m.push(1.0 / (1.5 * b - 0.5 * a));
        }
        // A glow's share redder than each wavelength: its glow added up from
        // the blue end is what is bluer, and the whole of it is one.
        let glow = sse_physics::law("sse.gas.black_body_glow")?;
        const AT_K: f64 = 100.0;
        let (mut bluer, mut last) = (vec![0.0], 0.0);
        for i in 1..SHARES {
            let lt = SHARES_FROM * m::exp(i as f64 / SHARES_TO_E);
            let now = glow.run1(&[lt / AT_K, AT_K])?;
            bluer.push(bluer[i - 1] + 0.5 * (last + now));
            last = now;
        }
        let whole = bluer[SHARES - 1];
        let redder = bluer.iter().map(|x| 1.0 - x / whole).collect();
        Ok(Bands {
            dims: sse_physics::law("sse.gas.pair_optical_depth")?,
            shuts: sse_physics::law("sse.gas.line_band_depth")?,
            level: sse_physics::law("sse.climate.clear_level")?,
            depth: sse_physics::law("sse.climate.held_heat_depth")?,
            of,
            lines,
            edges_m,
            redder,
        })
    }

    /// Share of a glow at `t_k` that is redder than `edge_m`.
    // plumbing: reads between two kept values
    fn redder(&self, edge_m: f64, t_k: f64) -> f64 {
        if edge_m.is_infinite() {
            return 0.0;
        }
        let x = m::ln(edge_m * t_k / SHARES_FROM) * SHARES_TO_E;
        if x <= 0.0 {
            return self.redder[0];
        }
        let i = (x as usize).min(SHARES - 2);
        let u = (x - i as f64).min(1.0);
        self.redder[i] + (self.redder[i + 1] - self.redder[i]) * u
    }

    /// How grey the pairs and lines of the air above a level are to a glow at
    /// `t_k`: each band's depth by its share of that glow, which is what thin
    /// air takes of it. `shares` by molecules, `dense` all molecules in a cubic
    /// metre there, `over` those over each square metre, `p_pa` their weight.
    pub(crate) fn above(
        &self,
        shares: &Mix,
        [t_k, p_pa, dense, over]: [f64; 4],
    ) -> Result<f64, String> {
        let bands = self.edges_m.len() - 1;
        let at = ((t_k - COLD_K as f64) / STEP_K as f64).max(0.0);
        let read = |rows: &[Vec<f64>]| -> Vec<f64> {
            let i = (at as usize).min(rows.len() - 2);
            let u = (at - i as f64).min(1.0);
            let both = rows[i].iter().zip(&rows[i + 1]);
            both.map(|(lo, hi)| lo + (hi - lo) * u).collect()
        };
        let edge: Vec<f64> = self.edges_m.iter().map(|e| self.redder(*e, t_k)).collect();
        let mut sum = 0.0;
        let mut add = |each: &[f64]| {
            sum += (0..bands)
                .map(|j| (edge[j + 1] - edge[j]) * each[j])
                .sum::<f64>();
        };
        let mut each = vec![0.0; bands];
        for (a, b, rows) in &self.of {
            if shares[*a] > 0.0 && shares[*b] > 0.0 {
                // Both thin out with height, so the pairs are in the lower half.
                let (partner, column) = (shares[*b] * dense, 0.5 * shares[*a] * over);
                self.dims
                    .run_many(&[&read(rows), &[partner], &[column]], &mut each)?;
                add(&each);
            }
        }
        for (a, [k, width]) in self.lines.iter().filter(|(a, _)| shares[*a] > 0.0) {
            self.shuts.run_many(
                &[&read(k), &read(width), &[0.5 * p_pa], &[shares[*a] * over]],
                &mut each,
            )?;
            add(&each);
        }
        Ok(sum)
    }

    /// How grey the pairs and lines of an air make it, its ground at `t_k` and
    /// `bare_k` with none. `column` is kg over each square metre by gas,
    /// `heat` the air's molar heat, `pressure_pa` its weight.
    pub(crate) fn grey(
        &self,
        g: &Gases,
        air: &Mix,
        area_m2: f64,
        [t_k, bare_k, pressure_pa, heat]: [f64; 4],
        per_mole: [f64; 2],
    ) -> Result<f64, String> {
        let [avogadro, gas_constant] = per_mole;
        let moles = g.moles(air) / area_m2;
        if moles <= 0.0 || bare_k <= 0.0 || pressure_pa <= 0.0 {
            return Ok(0.0);
        }
        let bands = self.edges_m.len() - 1;
        // How many of all kinds of molecule are in a cubic metre at the ground.
        let dense = pressure_pa / (gas_constant * t_k) * avogadro;
        let at = ((t_k - COLD_K as f64) / STEP_K as f64).max(0.0);
        // What a row says at this warmth, band by band.
        let read = |rows: &[Vec<f64>], into: &mut Vec<f64>| {
            let i = (at as usize).min(rows.len() - 2);
            let u = (at - i as f64).min(1.0);
            let both = rows[i].iter().zip(&rows[i + 1]);
            into.extend(both.map(|(lo, hi)| lo + (hi - lo) * u));
        };
        // Every band of every pair there is, asked of the law in one go.
        let most = self.of.len() * bands;
        let (mut takes, mut partners, mut columns) = (
            Vec::with_capacity(most),
            Vec::with_capacity(most),
            Vec::with_capacity(most),
        );
        for (a, b, rows) in &self.of {
            let (xa, xb) = (air[*a] / g.molar_kg[*a], air[*b] / g.molar_kg[*b]);
            if xa <= 0.0 || xb <= 0.0 {
                continue;
            }
            read(rows, &mut takes);
            partners.resize(takes.len(), xb / area_m2 / moles * dense);
            // Both thin out with height, so the pairs are in the lower half
            // of the column.
            columns.resize(takes.len(), 0.5 * xa / area_m2 * avogadro);
        }
        let mut tau = vec![0.0; bands];
        let mut add = |each: &[f64]| {
            for one in each.chunks_exact(bands) {
                tau.iter_mut().zip(one).for_each(|(t, x)| *t += x);
            }
        };
        if !takes.is_empty() {
            let mut each = vec![0.0; takes.len()];
            self.dims
                .run_many(&[&takes, &partners, &columns], &mut each)?;
            add(&each);
        }
        // The same of every gas with lines, which the air half way up by
        // weight broadens.
        let (mut takes, mut widths, mut columns) = (vec![], vec![], vec![]);
        for (a, [k, width]) in self.lines.iter().filter(|(a, _)| air[*a] > 0.0) {
            read(k, &mut takes);
            read(width, &mut widths);
            columns.resize(takes.len(), air[*a] / g.molar_kg[*a] / area_m2 * avogadro);
        }
        if !takes.is_empty() {
            let mut each = vec![0.0; takes.len()];
            self.shuts.run_many(
                &[&takes, &widths, &[0.5 * pressure_pa], &columns],
                &mut each,
            )?;
            add(&each);
        }
        // Too clear to matter in any band.
        if tau.iter().all(|t| *t < 1.0e-6) {
            return Ok(0.0);
        }
        let mut one = vec![0.0; bands];
        self.level
            .run_many(&[&[t_k], &[bare_k], &tau, &[heat]], &mut one)?;
        // What each band gives off from its level, over all the ground does.
        let mut out = 1.0;
        for (j, level_k) in one.iter().enumerate() {
            let within =
                |t: f64| self.redder(self.edges_m[j + 1], t) - self.redder(self.edges_m[j], t);
            let r = level_k.min(t_k) / t_k;
            out += within(level_k.min(t_k)) * r * r * r * r - within(t_k);
        }
        self.depth.run1(&[out.clamp(1.0e-9, 1.0)])
    }
}
