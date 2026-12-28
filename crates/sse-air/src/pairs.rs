//! Heat held in by gas molecules in pairs (AG1). Nitrogen and hydrogen take
//! no heat alone, but do while two of them collide, or one with methane. The
//! data sheet has what each pair takes in ten bands of colour
//! (`optical.absorption`, kind `pair`). Each band lets heat out from the level
//! where the air above is clear in it; what gets out in all, over what the
//! ground glows, is how grey the air is.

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

pub(crate) struct Pairs {
    dims: Law,
    level: Law,
    depth: Law,
    /// Each pair's two gases and what it takes in each band, m5, at each step
    /// of temperature.
    of: Vec<(usize, usize, Vec<Vec<f64>>)>,
    /// Where the bands meet, m, longest first: one more than the bands.
    edges_m: Vec<f64>,
    redder: Vec<f64>,
}

impl Pairs {
    /// The pairs of the sheet in force, their bands' ends half way (by photon
    /// energy) between the middles the rows are given at.
    // plumbing: reads the sheet's rows and lays them out by the kelvin
    pub(crate) fn read_sheet() -> Result<Pairs, String> {
        let sheet = sse_physics::sheet_with("substances");
        let numbers = |v: &serde_json::Value| -> Option<Vec<f64>> {
            v.as_array()?
                .iter()
                .map(serde_json::Value::as_f64)
                .collect()
        };
        let mut of = vec![];
        let mut middles: Vec<f64> = vec![];
        for (a, id) in GASES.iter().enumerate() {
            let rows = sheet
                .row("substances", id)
                .and_then(|r| r.get("optical")?.get("absorption")?.as_array());
            for row in rows.into_iter().flatten() {
                if row["kind"] != "pair" {
                    continue;
                }
                let bad = || format!("{id}: a pair's absorption row is not whole");
                let partner = row["partner"].as_str().ok_or_else(bad)?;
                let nm = numbers(&row["lambda_nm"]).ok_or_else(bad)?;
                let at_k = numbers(&row["at_k"]).ok_or_else(bad)?;
                let k: Vec<Vec<f64>> = row["k"]["v"]
                    .as_array()
                    .and_then(|v| v.iter().map(numbers).collect())
                    .ok_or_else(bad)?;
                let whole = k.len() == at_k.len() && k.iter().all(|r| r.len() == nm.len());
                if !whole || at_k.is_empty() || nm.len() < 2 {
                    return Err(bad());
                }
                if middles.is_empty() {
                    middles = nm.iter().rev().map(|l| 1.0e9 / l).collect();
                } else if middles.len() != nm.len() {
                    return Err(format!(
                        "{id}: its pairs are not in the same bands as the rest"
                    ));
                }
                let laid = (COLD_K..=WARM_K).step_by(STEP_K).map(|kelvin| {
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
                });
                of.push((a, crate::place_of(partner), laid.collect()));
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
        Ok(Pairs {
            dims: sse_physics::law("sse.gas.pair_optical_depth")?,
            level: sse_physics::law("sse.climate.clear_level")?,
            depth: sse_physics::law("sse.climate.held_heat_depth")?,
            of,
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

    /// How grey the pairs of an air make it, its ground at `t_k` and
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
            let i = (at as usize).min(rows.len() - 2);
            let u = (at - i as f64).min(1.0);
            takes.extend(
                rows[i]
                    .iter()
                    .zip(&rows[i + 1])
                    .map(|(lo, hi)| lo + (hi - lo) * u),
            );
            partners.resize(takes.len(), xb / area_m2 / moles * dense);
            // Both thin out with height, so the pairs are in the lower half
            // of the column.
            columns.resize(takes.len(), 0.5 * xa / area_m2 * avogadro);
        }
        if takes.is_empty() {
            return Ok(0.0);
        }
        let mut each = vec![0.0; takes.len()];
        self.dims
            .run_many(&[&takes, &partners, &columns], &mut each)?;
        let mut tau = vec![0.0; bands];
        for pair in each.chunks_exact(bands) {
            tau.iter_mut().zip(pair).for_each(|(t, x)| *t += x);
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
