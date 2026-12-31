//! OC1 at the ground: the sea's own temperature at each place, so the ice
//! edge follows the currents, the coasts and the seabed instead of a circle
//! of latitude.
//!
//! The climate (`sse_climate::ocean`) gives each latitude's gyres and the
//! overturning; here (EW1, [`sea_field`]) they carry the band's water
//! across each basin on the layers' grid: warm off Florida and Japan, cold
//! off Labrador, warm water up the far side toward Norway. A sample reads
//! its anomaly off the grid and the depth of the sea beneath it off its own
//! height, so a shallow shelf freezes before the deep water beside it
//! (`sse_climate::ocean::shelf_gain`), and its ice is drawn as a share of
//! the sea near the freezing point, a broken edge on every world with a sea.

use crate::cover::Layers;
use crate::laws;
use sse_core::order::Order as _;
use sse_core::{math as m, sphere};

/// EW1: each sea place's own temperature, carried along its basin's flow.
///
/// The band's sea is the climate's; here the gyres and the overturning
/// carry it across each basin on the layers' grid, so warm water leaves the
/// boundary coast, crosses the basin along the line between two gyres and
/// runs poleward up the far side, while the cold boundary current brings
/// polar water down the near side. Per season, on every sea cell, the
/// steady balance of
///
/// - **the flow**: each gyre's Sverdrup interior closed by its Stommel
///   boundary layer (ψ = −V (x_e − x)(1 − e^(−x_w/δ)) across a basin, V the
///   climate's interior transport per metre and δ its boundary width; the
///   share of it that carries the surface's temperature,
///   `gyre_contrast_share`), and the overturning's throughflow, carried up
///   the gyre's poleward side: the boundary current under a gyre whose
///   interior runs toward the equator, the far side under one whose
///   interior runs poleward, crossing the basin where one gyre meets the
///   next (Toggweiler and Samuels 1995's water, taking the North Atlantic
///   Current's road);
/// - **the air** taking the water toward its band's water (the band's sea,
///   never below its freezing point: under ice the water is still liquid)
///   at the sea's exchange λ (Haney 1971);
/// - **the eddies** mixing neighbours (the ocean block's K over its depth).
///
/// The result less its row's mean is the place's anomaly, so a band keeps
/// the climate's heat. Seasons × cells, centi-kelvin; empty without gyres.
#[allow(clippy::too_many_arguments)]
pub fn sea_field(
    cs: &sse_climate::ClimateSettings,
    kc: &sse_climate::Climate,
    liq: &[bool],
    hgt: &[f64],
    nlat: usize,
    nlon: usize,
    step_deg: f64,
    rk_km: f64,
) -> Vec<i16> {
    let (Some(g), Some(oc)) = (&kc.ocean, cs.ocean.as_ref()) else {
        return vec![];
    };
    let nc = nlat * nlon;
    if liq.len() != nc || hgt.len() != nc || nlon == 0 {
        return vec![];
    }
    let r = rk_km * 1000.0;
    let dy = step_deg.to_radians() * r;
    let lat_of = |i: usize| -90.0 + (i as f64 + 0.5) * step_deg;
    let dx_of = |la: f64| (step_deg.to_radians() * r * m::cos(la.to_radians())).max(1.0);
    let per_m = |la: f64| {
        let s = g.at(&g.sea_m, la);
        if s > 0.0 {
            g.at(&g.gyre_m3_s, la) / s
        } else {
            0.0
        }
    };
    let west = g.west_side > 0.0;
    let side = if west { 1.0 } else { -1.0 };
    // RB2: the laws are blocks, held for the loops; the grid, the fluxes'
    // bookkeeping and the solve are plumbing.
    let held = |id: &str| sse_physics::law(id).ok();
    let (Some(gyre), Some(over), Some(exch), Some(eddy)) = (
        held("sse.ocean.gyre_transport_west"),
        held("sse.ocean.overturning_transport_west"),
        held("sse.ocean.sea_air_exchange_flow"),
        held("sse.ocean.eddy_exchange_flow"),
    ) else {
        return vec![];
    };
    // Fluxes: north face of each cell (to the row above) and east face, m³/s.
    let mut fnorth = vec![0.0; nc];
    let mut feast = vec![0.0; nc];
    // Meridional flux through the north faces of row i from a profile:
    // `cum(x_w, x_e)` is the transport west of a point (0 at the west coast).
    let add_row =
        |i: usize, run: (usize, usize), cum: &dyn Fn(f64, f64) -> f64, fnorth: &mut Vec<f64>| {
            if i + 1 >= nlat {
                return;
            }
            let la = lat_of(i);
            let dx = dx_of(la);
            let (s0, len) = run;
            for p in 0..len {
                let j = (s0 + p) % nlon;
                let (c, up) = (i * nlon + j, (i + 1) * nlon + j);
                if !liq[c] || !liq[up] {
                    continue;
                }
                let (xw0, xw1) = (p as f64 * dx, (p + 1) as f64 * dx);
                let span = len as f64 * dx;
                fnorth[c] += cum(xw1, span - xw1) - cum(xw0, span - xw0);
            }
        };
    // Gyres.
    for i in 0..nlat.saturating_sub(1) {
        let la_edge = lat_of(i) + 0.5 * step_deg;
        let v = per_m(la_edge) * g.share;
        let d = g.at(&g.boundary_m, la_edge).max(1.0);
        if v == 0.0 {
            continue;
        }
        for run in runs(&liq[i * nlon..(i + 1) * nlon]) {
            // ψ, with ψ_x the northward flow per metre: the transport
            // west of the point is ψ itself (0 on the west coast).
            let cum = |xw: f64, xe: f64| gyre.run1(&[v, xw, xe, d, side]).unwrap_or(0.0);
            add_row(i, run, &cum, &mut fnorth);
        }
    }
    // The overturning's corridor: in the sinking hemisphere, the basin at
    // the sink's row whose deep water reaches furthest poleward, followed
    // row by row toward the equator.
    if let Some(k) = g.overturn_m3_s.iter().position(|x| *x != 0.0) {
        let js = g.overturn_sink[k];
        let nb = kc.lat_deg.len();
        let sink_lat = -90.0 + 180.0 * (js as f64 + 0.5) / nb as f64;
        let north = sink_lat > 0.0;
        let deep = cs.ocean.as_ref().map_or(0.0, |o| o.deep_sea_m);
        let row_of =
            |la: f64| (((la + 90.0) / step_deg - 0.5).round().max(0.0) as usize).min(nlat - 1);
        let rs = row_of(sink_lat);
        // Deep water reached from each cell (flood fill over deep cells).
        let mut reach = vec![f64::NAN; nc];
        let deep_cell = |c: usize| liq[c] && hgt[c] < -deep;
        let pole = |la: f64| if north { la } else { -la };
        let mut seen = vec![false; nc];
        for start in 0..nc {
            if seen[start] || !deep_cell(start) {
                continue;
            }
            let mut stack = vec![start];
            let mut comp = vec![];
            seen[start] = true;
            let mut best = f64::NEG_INFINITY;
            while let Some(c) = stack.pop() {
                comp.push(c);
                let (i, j) = (c / nlon, c % nlon);
                best = best.max(pole(lat_of(i)));
                let mut nb = vec![i * nlon + (j + 1) % nlon, i * nlon + (j + nlon - 1) % nlon];
                if i > 0 {
                    nb.push(c - nlon);
                }
                if i + 1 < nlat {
                    nb.push(c + nlon);
                }
                for q in nb {
                    if !seen[q] && deep_cell(q) {
                        seen[q] = true;
                        stack.push(q);
                    }
                }
            }
            for c in comp {
                reach[c] = best;
            }
        }
        let row = &liq[rs * nlon..(rs + 1) * nlon];
        let pick = runs(row).into_iter().max_by(|a, b| {
            let rch = |run: &(usize, usize)| {
                (0..run.1)
                    .map(|p| reach[rs * nlon + (run.0 + p) % nlon])
                    .filter(|x| x.is_finite())
                    .fold(f64::NEG_INFINITY, f64::max)
            };
            rch(a).total_cmp(&rch(b)).then(a.1.cmp(&b.1))
        });
        if let Some(mut run) = pick {
            let mut i = rs as i64;
            let stop = row_of(0.0) as i64;
            let dir: i64 = if north { -1 } else { 1 };
            loop {
                let iu = i as usize;
                let la = lat_of(iu);
                // The face row this run feeds: toward the pole from it.
                let face = if north { iu } else { iu.wrapping_sub(1) };
                let la_edge = if north {
                    la + 0.5 * step_deg
                } else {
                    la - 0.5 * step_deg
                };
                let mm = g.at(&g.overturn_m3_s, la_edge);
                if face < nlat
                    && mm != 0.0
                    && (north && la_edge <= sink_lat || !north && la_edge >= sink_lat)
                {
                    let d = g.at(&g.boundary_m, la_edge).max(1.0);
                    let vin = per_m(la_edge);
                    // Interior toward the equator (an anticyclonic gyre):
                    // the boundary side; toward the pole: the far side.
                    let poleward_interior = if north { vin > 0.0 } else { vin < 0.0 };
                    let near = !poleward_interior;
                    let branch = if near { 1.0 } else { 0.0 };
                    let cum = |xw: f64, xe: f64| {
                        let (a, b) = if west { (xw, xe) } else { (xe, xw) };
                        over.run1(&[mm, a, b, d, vin, branch, side]).unwrap_or(0.0)
                    };
                    if north {
                        add_row(iu, run, &cum, &mut fnorth);
                    } else if iu > 0 {
                        // The south face of this row is the north face of the row below.
                        let below = iu - 1;
                        if let Some(rb) = runs(&liq[below * nlon..(below + 1) * nlon])
                            .into_iter()
                            .find(|(s0, l)| (run.0 + run.1 / 2 + nlon - s0) % nlon < *l)
                        {
                            add_row(below, rb, &cum, &mut fnorth);
                        }
                    }
                }
                if i == stop {
                    break;
                }
                i += dir;
                let next = i as usize;
                let centre = (run.0 + run.1 / 2) % nlon;
                match runs(&liq[next * nlon..(next + 1) * nlon])
                    .into_iter()
                    .find(|(s0, l)| (centre + nlon - s0) % nlon < *l)
                {
                    Some(r2) => run = r2,
                    None => break,
                }
            }
        }
    }
    // Zonal fluxes by accumulation along each run from its west coast; what
    // is left at the east coast goes up or down (sinking, upwelling).
    let mut vert = vec![0.0; nc]; // + water arriving from below
    for i in 0..nlat {
        for (s0, len) in runs(&liq[i * nlon..(i + 1) * nlon]) {
            let mut acc = 0.0;
            for p in 0..len {
                let j = (s0 + p) % nlon;
                let c = i * nlon + j;
                let from_south = if i > 0 { fnorth[c - nlon] } else { 0.0 };
                acc += from_south - fnorth[c];
                if p + 1 < len {
                    feast[c] = acc;
                } else {
                    vert[c] = -acc;
                }
            }
        }
        // A row of sea all round: no coast to close on, the band's flow is
        // left to its north and south faces.
        if liq[i * nlon..(i + 1) * nlon].iter().all(|w| *w) {
            for j in 0..nlon {
                let c = i * nlon + j;
                let from_south = if i > 0 { fnorth[c - nlon] } else { 0.0 };
                vert[c] = -(from_south - fnorth[c]);
            }
        }
    }
    // Per season: the steady balance, by Gauss-Seidel sweeps.
    // The water's own temperature: under ice it is still liquid, at its
    // freezing point at the coldest.
    let floor =
        sse_climate::ebm::sea_freezing(cs, &kc.conditions).map_or(f64::NEG_INFINITY, |f| f.t_k);
    let cv = g.heat_j_m3_k;
    let (k_eddy, h_eddy) = (oc.eddy_diffusivity_m2_s, oc.eddy_depth_m);
    // Each sea cell's balance, worked out once (it does not change with the
    // season): its terms in the order they are summed, `usize::MAX` standing
    // for the band's water, and the sum of what leaves it.
    let mut cells: Vec<(usize, usize, f64)> = vec![];
    let mut terms: Vec<(f64, usize)> = vec![];
    let mut first: Vec<usize> = vec![0];
    const BAND: usize = usize::MAX;
    for i in 0..nlat {
        let la = lat_of(i);
        let dx = dx_of(la);
        let lam = g.at(&g.lambda_w_m2_k, la);
        let flow = |w: f64, l: f64| eddy.run1(&[k_eddy, h_eddy, w, l]).unwrap_or(0.0);
        let dz = flow(dy, dx);
        let dm = |la_e: f64| flow(dx_of(la_e), dy);
        for j in 0..nlon {
            let c = i * nlon + j;
            if !liq[c] {
                continue;
            }
            let (e, w) = (i * nlon + (j + 1) % nlon, i * nlon + (j + nlon - 1) % nlon);
            let mut den = 0.0;
            // Air: each place's own ice is read from this field
            // afterwards, so the balance stays linear: one answer,
            // however it is solved.
            let rel = exch.run1(&[lam, dx, dy, cv]).unwrap_or(0.0);
            terms.push((rel, BAND));
            den += rel;
            // Advection, upwind: from the west if positive, from the east if
            // feast[c] < 0.
            for (f, q) in [(feast[w], w), (-feast[c], e)] {
                if f > 0.0 {
                    terms.push((f, q));
                    den += 0.0;
                } else {
                    den += -f;
                }
            }
            if i > 0 {
                let f = fnorth[c - nlon];
                if f > 0.0 {
                    terms.push((f, c - nlon));
                } else {
                    den += -f;
                }
            }
            if i + 1 < nlat {
                let f = -fnorth[c];
                if f > 0.0 {
                    terms.push((f, c + nlon));
                } else {
                    den += -f;
                }
            }
            if vert[c] > 0.0 {
                terms.push((vert[c], BAND));
            } else {
                den += -vert[c];
            }
            // Eddies.
            for q in [e, w] {
                if liq[q] {
                    terms.push((dz, q));
                    den += dz;
                }
            }
            if i > 0 && liq[c - nlon] {
                let d = dm(la - 0.5 * step_deg);
                terms.push((d, c - nlon));
                den += d;
            }
            if i + 1 < nlat && liq[c + nlon] {
                let d = dm(la + 0.5 * step_deg);
                terms.push((d, c + nlon));
                den += d;
            }
            cells.push((c, i, den));
            first.push(terms.len());
        }
    }
    let ns = kc.seasons.len();
    let mut out = vec![0i16; ns * nc];
    let mut t = vec![0.0; nc];
    for (si, sea) in kc.seasons.iter().enumerate() {
        let band: Vec<f64> = (0..nlat)
            .map(|i| kc.lerp(&sea.t_sea_k, lat_of(i)).max(floor))
            .collect();
        if si == 0 {
            for c in 0..nc {
                t[c] = band[c / nlon];
            }
        }
        // Sweeps until no place moves by 0.02 K: each season starts from the
        // last one's field, so a few dozen sweeps usually do (the answer at
        // 0.0005 K agrees to 0.1 K on real-heights Earth).
        for sweep in 0..400 {
            let mut change: f64 = 0.0;
            let fwd = sweep % 2 == 0;
            for kk in 0..cells.len() {
                let k = if fwd { kk } else { cells.len() - 1 - kk };
                let (c, i, den) = cells[k];
                let mut num = 0.0;
                for &(w, q) in &terms[first[k]..first[k + 1]] {
                    num += w * if q == usize::MAX { band[i] } else { t[q] };
                }
                let new = if den > 0.0 { num / den } else { band[i] };
                change = change.max((new - t[c]).abs());
                t[c] = new;
            }
            if change < 0.02 {
                break;
            }
        }
        for (i, bi) in band.iter().enumerate() {
            let row = i * nlon..(i + 1) * nlon;
            let (mut s, mut k) = (0.0, 0.0);
            for c in row.clone() {
                if liq[c] {
                    s += t[c] - bi;
                    k += 1.0;
                }
            }
            let mean = if k > 0.0 { s / k } else { 0.0 };
            for c in row {
                if liq[c] {
                    let a = (t[c] - bi - mean) * 100.0;
                    out[si * nc + c] = a.round().clamp(-32000.0, 32000.0) as i16;
                }
            }
        }
    }
    out
}

impl Layers {
    /// EW1: the sea's own anomaly at a direction and phase of the year, K
    /// ([`sea_field`]; 0 off the grid or without currents).
    pub(crate) fn current_anomaly_at(&self, v: [f64; 3], phase: Option<f64>) -> f64 {
        let nc = self.wet.len();
        if self.current.is_empty() || nc == 0 || !self.current.len().is_multiple_of(nc) {
            return 0.0;
        }
        let ns = self.current.len() / nc;
        let read = |s: usize| self.grid_lerp(v, |k| self.current[s * nc + k] as f64 / 100.0);
        match phase {
            None => (0..ns).map(read).sum::<f64>() / ns as f64,
            Some(p) => {
                let x = (p - m::floor(p)) * ns as f64 - 0.5;
                let k0 = m::floor(x);
                let fr = x - k0;
                let i0 = (k0 as i64).rem_euclid(ns as i64) as usize;
                let i1 = (i0 + 1) % ns;
                let (a, b) = (read(i0), read(i1));
                a + (b - a) * fr
            }
        }
    }

    /// EW1: the share of a sea at temperature `t_k` under its ice: the
    /// climate's own edge (`ice.edge_below_freezing_k` under the sea's
    /// freezing point, smoothed over `ice.width_k`), so the drawn ice sits
    /// where the climate's albedo already has it. A sea's skin a few kelvin
    /// below freezing in a cold month is still mostly open water: the
    /// currents and the water under the ice keep it so.
    pub(crate) fn sea_ice_share(&self, t_k: f64) -> f64 {
        if self.sea_ice_k <= 0.0 {
            return 0.0;
        }
        sse_climate::ebm::ice_share_about(self.sea_ice_edge_k, self.sea_ice_full_k, t_k)
    }

    /// EW1: whether a sea place at temperature `t_k` is drawn as ice. Its
    /// share of ice ([`Layers::sea_ice_share`]) decides how much of the sea
    /// is floes; which places are the floes and which the leads between
    /// them follows a fixed pattern about a hundred kilometres across (the
    /// marginal ice zone's eddies), so the edge is broken, never a line; the
    /// share of ice, not where each floe lies, is the physics.
    pub(crate) fn sea_ice_here(&self, v: [f64; 3], t_k: f64) -> bool {
        let share = self.sea_ice_share(t_k);
        if share <= 1e-3 {
            return false;
        }
        if share >= 1.0 - 1e-3 {
            return true;
        }
        let rk = (self.climate.world.climate.conditions.radius_m / 1000.0).max(1.0);
        let f = rk / 100.0;
        let p = [v[0] * f, v[1] * f, v[2] * f];
        let q = [v[0] * 2.0 * f, v[1] * 2.0 * f, v[2] * 2.0 * f];
        let n = 0.67 * crate::atlas::value_noise(0x001c_e5ea, 0, p)
            + 0.33 * crate::atlas::value_noise(0x001c_e5ea, 1, q);
        share > 0.5 + 0.5 * n
    }

    /// OC1: the temperature that decides whether open sea at direction `v`
    /// and height `h` (negative: the seabed's depth) is frozen at a phase of
    /// the year: the place's own sea, mixed with the land column by the
    /// share of its air that came over land (PQ15). A world without gyres
    /// reads the climate as before.
    pub(crate) fn sea_freeze_t(
        &self,
        v: [f64; 3],
        h: f64,
        land: Option<f64>,
        phase: Option<f64>,
    ) -> f64 {
        let lat = sphere::latitude(v);
        let kc = &self.climate.world.climate;
        if kc.ocean.is_some() {
            if let (Some(share), Some(p)) = (
                land,
                kc.sea_place(
                    lat.to_degrees(),
                    self.current_anomaly_at(v, phase),
                    -h,
                    phase,
                ),
            ) {
                let c = share.clamp(0.0, 1.0);
                let la = lat.to_degrees();
                return p.sea_k + c * self.climate.inland(0, la, c, p.land_k - p.sea_k);
            }
        }
        self.climate.t_local(lat, h, land, phase)
    }
}

/// One drawn line of a gyre for maps and diagrams: a boundary current
/// hugging its coast, or the broad interior drift that returns it, with
/// its points in the direction the water flows.
#[derive(Clone, PartialEq, Debug, serde::Serialize, serde::Deserialize)]
pub struct CurrentLine {
    /// `gyre-<n>-<basin>`: the gyre (south to north) and the basin along
    /// its middle latitude (west to east from longitude −180°).
    pub gyre: String,
    /// `boundary` or `interior`; `round` for a current that runs right
    /// round the world (OC3), whose `gyre` is `round-<n>-<line>`.
    pub part: String,
    /// The line's surface water against its basin's mean over the year, K
    /// (positive: warm, negative: cold).
    pub warm_k: f64,
    /// The same by season (the climate's seasons, from northern spring).
    pub season_k: Vec<f64>,
    /// The gyre's interior transport through this basin, m³/s (north
    /// positive); a round current's whole transport, east positive.
    pub transport_m3_s: f64,
    /// OC3: a round current's surface speed along this line, m/s.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub speed_m_s: Option<f64>,
    /// (lat, lon) degrees, in the direction of flow.
    pub points: Vec<[f64; 2]>,
}

/// The sea runs of one grid row: (first cell, length) with the first cell
/// just east of a coast; none when the row is all sea or all land.
fn runs(row: &[bool]) -> Vec<(usize, usize)> {
    let n = row.len();
    let Some(first_land) = row.iter().position(|w| !*w) else {
        return vec![];
    };
    let mut out = vec![];
    let mut q = 1;
    while q <= n {
        if !row[(first_land + q) % n] {
            q += 1;
            continue;
        }
        let start = q;
        while q <= n && row[(first_land + q) % n] {
            q += 1;
        }
        out.push(((first_land + start) % n, q - start));
    }
    out
}

/// EW1: a line of `[lat, lon]` points cut into the pieces that stay at sea:
/// each step between neighbouring points is walked at half a grid cell, the
/// short way round in longitude, and the line breaks where it meets land.
fn at_sea(
    points: &[[f64; 2]],
    liq: &[bool],
    nlat: usize,
    nlon: usize,
    step_deg: f64,
) -> Vec<Vec<[f64; 2]>> {
    let wet = |la: f64, lo: f64| {
        let i = (((la + 90.0) / step_deg).floor().max(0.0) as usize).min(nlat - 1);
        let j = ((lo + 180.0).rem_euclid(360.0) / step_deg).floor() as usize % nlon;
        liq[i * nlon + j]
    };
    let mut out = vec![];
    let mut cur: Vec<[f64; 2]> = vec![];
    for (k, p) in points.iter().enumerate() {
        let ok = if k == 0 {
            wet(p[0], p[1])
        } else {
            let a = points[k - 1];
            let mut dlo = p[1] - a[1];
            if dlo > 180.0 {
                dlo -= 360.0;
            } else if dlo < -180.0 {
                dlo += 360.0;
            }
            let span = (p[0] - a[0]).abs().max(dlo.abs());
            let n = (2.0 * span / step_deg).ceil().max(1.0) as usize;
            (0..=n).all(|q| {
                let t = q as f64 / n as f64;
                wet(a[0] + t * (p[0] - a[0]), a[1] + t * dlo)
            })
        };
        if !ok {
            if cur.len() >= 2 {
                out.push(std::mem::take(&mut cur));
            }
            cur.clear();
            if !wet(p[0], p[1]) {
                continue;
            }
        }
        cur.push(*p);
    }
    if cur.len() >= 2 {
        out.push(cur);
    }
    out
}

/// OC1: each gyre's loop in each basin, as a boundary line and an interior
/// line (Alex, 6 Dec: "warm and cold current flows... worked out from
/// topology", recomputed only with the climate and the map). The boundary
/// line follows the boundary coast row by row, a half boundary width out
/// to sea; the interior line runs back two thirds of the way across.
// plumbing: draws each gyre as a line on the map; its warmth share is the
// block's.
#[allow(clippy::too_many_arguments)]
pub fn current_lines(
    cs: &sse_climate::ClimateSettings,
    kc: &sse_climate::Climate,
    liq: &[bool],
    hgt: &[f64],
    nlat: usize,
    nlon: usize,
    step_deg: f64,
    rk_km: f64,
    min_basin_cells: usize,
) -> Vec<CurrentLine> {
    let Some(g) = &kc.ocean else {
        return vec![];
    };
    if liq.len() != nlat * nlon || nlon == 0 {
        return vec![];
    }
    let ne = g.lat_deg.len();
    let row_of =
        |lat: f64| (((lat + 90.0) / step_deg - 0.5).round().max(0.0) as usize).min(nlat - 1);
    let lon_of = |j: f64| -180.0 + (j + 0.5) * step_deg;
    let lat_of = |i: usize| -90.0 + (i as f64 + 0.5) * step_deg;
    let contrast = |lat: f64, f: &dyn Fn(&sse_climate::ebm::Season) -> &Vec<f64>| -> Vec<f64> {
        kc.seasons
            .iter()
            .map(|s| {
                if f(s).len() == ne {
                    g.at(f(s), lat)
                } else {
                    0.0
                }
            })
            .collect()
    };
    let mut out = vec![];
    let mut k = 0;
    let mut gyre_no = 0;
    while k < ne {
        let p = g.gyre_m3_s[k];
        if p == 0.0 {
            k += 1;
            continue;
        }
        let a = k;
        while k + 1 < ne && g.gyre_m3_s[k + 1] != 0.0 && (g.gyre_m3_s[k + 1] > 0.0) == (p > 0.0) {
            k += 1;
        }
        let b = k;
        k += 1;
        if b == a {
            continue;
        }
        gyre_no += 1;
        let (lo, hi) = (g.lat_deg[a], g.lat_deg[b]);
        let mid = 0.5 * (lo + hi);
        let (r_lo, r_hi, r_mid) = (row_of(lo), row_of(hi), row_of(mid));
        // The line's tone is its contrast where that is strongest along its
        // course: where its water lies under ice it is at the freezing point
        // like the water across the basin, so part of a subpolar current's
        // course can show none (the Labrador Current is cold where it meets
        // open water, off Newfoundland).
        let mean = |v: &[f64]| v.iter().sum::<f64>() / v.len().max(1) as f64;
        let season: Vec<f64> = (a..=b)
            .map(|i| contrast(g.lat_deg[i], &|s| &s.current_k))
            .fold(vec![], |best, v| {
                if best.is_empty() || mean(&v).abs() > mean(&best).abs() {
                    v
                } else {
                    best
                }
            });
        let year = mean(&season);
        let interior_north = p > 0.0;
        let west = g.west_side > 0.0;
        let width_m = g.at(&g.boundary_m, mid);
        let mid_runs = runs(&liq[r_mid * nlon..(r_mid + 1) * nlon]);
        for (bi, (s0, len0)) in mid_runs.iter().enumerate() {
            if *len0 < min_basin_cells {
                continue;
            }
            // Follow the basin row by row from the middle out, keeping the
            // run that holds the last row's centre.
            let mut rows: Vec<(usize, usize, usize)> = vec![(r_mid, *s0, *len0)];
            for dir in [-1i64, 1] {
                let (mut s, mut l) = (*s0, *len0);
                let mut i = r_mid as i64 + dir;
                while i >= r_lo as i64 && i <= r_hi as i64 {
                    let centre = (s + l / 2) % nlon;
                    let row = &liq[i as usize * nlon..(i as usize + 1) * nlon];
                    let Some((ns, nl)) = runs(row)
                        .into_iter()
                        .find(|(rs, rl)| (centre + nlon - rs) % nlon < *rl)
                    else {
                        break;
                    };
                    if nl < min_basin_cells {
                        break;
                    }
                    (s, l) = (ns, nl);
                    rows.push((i as usize, s, l));
                    i += dir;
                }
            }
            rows.order_by_key(|r| r.0);
            if rows.len() < 2 {
                continue;
            }
            let mut boundary = vec![];
            let mut interior = vec![];
            for (i, s, l) in &rows {
                let la = lat_of(*i);
                let cell_m =
                    (step_deg.to_radians() * rk_km * 1000.0 * m::cos(la.to_radians())).max(1.0);
                let inset = (0.5 * width_m / cell_m).min(0.25 * *l as f64);
                let (bj, ij) = if west {
                    (*s as f64 + inset, *s as f64 + 2.0 / 3.0 * *l as f64)
                } else {
                    (
                        *s as f64 + *l as f64 - inset,
                        *s as f64 + 1.0 / 3.0 * *l as f64,
                    )
                };
                let wrap = |j: f64| lon_of(j % nlon as f64);
                boundary.push([la, wrap(bj)]);
                interior.push([la, wrap(ij)]);
            }
            // Flow order: the interior one way, the boundary the other, each
            // closing on the next across the gyre's ends.
            if interior_north {
                boundary.reverse();
            } else {
                interior.reverse();
            }
            if let (Some(bl), Some(i0)) = (boundary.last().copied(), interior.first().copied()) {
                if bl[0] == i0[0] {
                    boundary.push(i0);
                }
            }
            if let (Some(il), Some(b0)) = (interior.last().copied(), boundary.first().copied()) {
                if il[0] == b0[0] {
                    interior.push(b0);
                }
            }
            let basin_m =
                *len0 as f64 * (step_deg.to_radians() * rk_km * 1000.0 * m::cos(mid.to_radians()));
            let share = laws::run("sse.ocean.coast_warmth_share", &[width_m, basin_m]);
            let sea = g.at(&g.sea_m, mid).max(1.0);
            let transport = p * (basin_m / sea).min(1.0);
            let id = format!("gyre-{gyre_no}-{}", bi + 1);
            // EW1: water does not cross land, so neither does its line: a
            // line breaks where a step between its points would.
            for points in at_sea(&boundary, liq, nlat, nlon, step_deg) {
                out.push(CurrentLine {
                    gyre: id.clone(),
                    part: "boundary".into(),
                    warm_k: year * (1.0 - share),
                    season_k: season.iter().map(|x| x * (1.0 - share)).collect(),
                    transport_m3_s: transport,
                    speed_m_s: None,
                    points,
                });
            }
            for points in at_sea(&interior, liq, nlat, nlon, step_deg) {
                out.push(CurrentLine {
                    gyre: id.clone(),
                    part: "interior".into(),
                    warm_k: -year * share,
                    season_k: season.iter().map(|x| -x * share).collect(),
                    transport_m3_s: transport,
                    speed_m_s: None,
                    points,
                });
            }
        }
    }
    out.extend(round_lines(cs, kc, liq, hgt, nlat, nlon, step_deg, rk_km));
    out
}

/// Latitude between a wide round current's lines on the map, degrees.
const ROUND_LINE_DEG: f64 = 10.0;

/// How far apart a round current's points are along its circle, degrees.
const ROUND_POINT_DEG: usize = 10;

/// Slower than this the sea is as good as still and no line is drawn, m/s.
const ROUND_STILL_M_S: f64 = 1e-3;

/// The nearest to a pole a round line is drawn, degrees: nearer, the circle
/// is a dot on the globe and the flat map's own edge.
const ROUND_POLE_DEG: f64 = 86.0;

/// OC3: the currents that run right round the world, wherever the sea does:
/// rows of the grid with no land in them, whether that is a whole water
/// world or the strip south of Cape Horn. Neighbouring rows that run the same
/// way are one current, drawn as a line for every ten degrees of its width,
/// each with its own speed (`sse_climate::ocean::round_current`) and bent by
/// the floor under it (`sse.ocean.round_steering`).
// plumbing: groups rows, reads depths and draws lines; the speed and the
// steering are the blocks'.
#[allow(clippy::too_many_arguments)]
fn round_lines(
    cs: &sse_climate::ClimateSettings,
    kc: &sse_climate::Climate,
    liq: &[bool],
    hgt: &[f64],
    nlat: usize,
    nlon: usize,
    step_deg: f64,
    rk_km: f64,
) -> Vec<CurrentLine> {
    let Ok(steer) = sse_physics::law("sse.ocean.round_steering") else {
        return vec![];
    };
    if hgt.len() != liq.len() {
        return vec![];
    }
    let lat_of = |i: usize| -90.0 + (i as f64 + 0.5) * step_deg;
    // Each open row's current and its mean depth.
    let rows: Vec<Option<(sse_climate::ocean::RoundCurrent, f64)>> = (0..nlat)
        .map(|i| {
            let r = i * nlon..(i + 1) * nlon;
            if !liq[r.clone()].iter().all(|w| *w) {
                return None;
            }
            let n = nlon as f64;
            let depth = (hgt[r.clone()].iter().map(|h| -h).sum::<f64>() / n).max(1.0);
            let relief = m::sqrt(
                hgt[r]
                    .iter()
                    .map(|h| (h + depth) * (h + depth))
                    .sum::<f64>()
                    / n,
            );
            sse_climate::ocean::round_current(cs, kc, lat_of(i), depth, relief)
                .filter(|x| x.speed_m_s.abs() >= ROUND_STILL_M_S)
                .map(|x| (x, depth))
        })
        .collect();
    // The sea's depth about a place, over the breadth of a big ridge: the
    // current feels the floor's broad shape, not one seamount.
    let depth_about = |i: usize, lon: f64| {
        let reach = (0.5 * ROUND_LINE_DEG / step_deg).round() as i64;
        let j = ((lon + 180.0) / step_deg).floor() as i64;
        let (mut sum, mut k) = (0.0, 0.0);
        for di in -reach / 2..=reach / 2 {
            let ii = i as i64 + di;
            if ii < 0 || ii >= nlat as i64 {
                continue;
            }
            for dj in -reach..=reach {
                let c = ii as usize * nlon + (j + dj).rem_euclid(nlon as i64) as usize;
                if liq[c] {
                    sum -= hgt[c];
                    k += 1.0;
                }
            }
        }
        if k > 0.0 {
            sum / k
        } else {
            0.0
        }
    };
    let east = |i: usize| rows[i].map(|x| x.0.speed_m_s > 0.0);
    let row_m = step_deg.to_radians() * rk_km * 1000.0;
    let season = vec![0.0; kc.seasons.len()];
    let mut out = vec![];
    let (mut i, mut no) = (0, 0);
    while i < nlat {
        let Some(e) = east(i) else {
            i += 1;
            continue;
        };
        let a = i;
        while i < nlat && east(i) == Some(e) {
            i += 1;
        }
        no += 1;
        let count = i - a;
        let transport = rows[a..i]
            .iter()
            .flatten()
            .map(|x| x.0.transport_m2_s * row_m)
            .sum::<f64>();
        let lines = ((count as f64 * step_deg / ROUND_LINE_DEG).round() as usize).clamp(1, count);
        // Each line keeps to its own share of the current's width, so no two
        // cross and none leaves the open sea.
        let half = 0.5 * count as f64 * step_deg / lines as f64;
        for k in 0..lines {
            let mid = lat_of(a) - 0.5 * step_deg + (2 * k + 1) as f64 * half;
            let row = (a + ((k as f64 + 0.5) / lines as f64 * count as f64) as usize).min(i - 1);
            let Some((x, depth)) = rows[row] else {
                continue;
            };
            let mut points: Vec<[f64; 2]> = (0..=360 / ROUND_POINT_DEG)
                .map(|p| {
                    let lon = -180.0 + (p * ROUND_POINT_DEG) as f64;
                    let la = steer
                        .run1(&[
                            mid.to_radians(),
                            x.speed_m_s,
                            x.transport_m2_s,
                            depth,
                            depth_about(row, lon).max(1.0),
                        ])
                        .map_or(mid, f64::to_degrees);
                    // Drawn bends flatten off gently inside the line's own share.
                    let (room, bend) = (0.9 * half, la - mid);
                    let la = mid + room * bend / (room + bend.abs());
                    [la.clamp(-ROUND_POLE_DEG, ROUND_POLE_DEG), lon]
                })
                .collect();
            if !e {
                points.reverse();
            }
            out.push(CurrentLine {
                gyre: format!("round-{no}-{}", k + 1),
                part: "round".into(),
                // It keeps near its latitude, so its water is its latitude's.
                warm_k: 0.0,
                season_k: season.clone(),
                transport_m3_s: transport,
                speed_m_s: Some(x.speed_m_s),
                points,
            });
        }
    }
    out
}
