//! OC1: heat carried by a surface liquid (any liquid, on any world with a
//! sea and a wind over it).
//!
//! The climate's band-mean diffusion moves heat through the air. A sea
//! moves heat of its own, by currents the wind drives, and it moves it
//! **into the sea**, not into the band: the warm water that keeps a
//! high-latitude sea open in winter while the land beside it freezes. Two
//! wind-driven circulations carry it, both read off the climate's own 10 m
//! wind, the liquid's density, the world's spin and radius and the share of
//! each latitude circle that is sea:
//!
//! - **Gyres** (Sverdrup 1947; Stommel 1948; Munk 1950). The curl of the
//!   wind stress drives a slow interior flow, V = curl τ / (ρ β) per metre
//!   of basin, returned by a narrow boundary current on the spin's west
//!   side of each basin. Where the interior runs toward the equator (under
//!   the subtropical highs) the boundary current runs poleward with warm
//!   water (the Gulf Stream); where it runs poleward (the subpolar gyres)
//!   the boundary current brings cold water down (the Labrador Current) and
//!   the warm water rides up the far side (the Norwegian Current). Gyres
//!   need coasts: a latitude circle with no land has no boundary to close
//!   them on, and the sea runs right round it instead ([`round_current`]).
//! - **Wind-driven overturning cells** under the easterlies (Held 2001;
//!   Klinger and Marotzke 2000; Czaja and Marshall 2006). The Ekman
//!   transport M = −τ_x / (ρ f) carries warm surface water poleward and
//!   returns it below at the temperature of the sea where it sank, the
//!   poleward end of the easterly belt. Under the westerlies the same
//!   overturning is cancelled by the sea's eddies (Marshall and Radko 2003)
//!   and is left out.
//!
//! Each branch's water carries the temperature it had upstream and gives it
//! up to the air above at the rate the climate already uses for a sea, λ
//! (W m⁻² K⁻¹): over a length ℓ = C_v Ψ / (w λ), with Ψ the branch's
//! transport, w its width and C_v the liquid's heat per cubic metre (the
//! depth cancels). A boundary current tens of kilometres wide keeps its
//! warmth thousands of kilometres; a basin-wide drift gives it up in a few
//! hundred. The gyre carries ρ c Ψ (T_poleward − T_equatorward) poleward,
//! times the share of that surface contrast its whole depth carries
//! (`gyre_contrast_share`, the one fitted number: docs/fudges.md).
//!
//! The same branch temperatures give each place its own sea temperature by
//! longitude (warm or cold within a boundary width of the boundary coast,
//! the rest of the basin the other way, so the band's mean is kept), and
//! the ice edge reads them. Everything here is per band and per year's
//! mean wind: a few hundred sums per world.

use crate::conditions::Conditions;
use crate::ebm;
use crate::settings::ClimateSettings;
use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// The `ocean` block of the climate settings.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct OceanSettings {
    /// Share of the surface temperature contrast between a gyre's two
    /// branches that the gyre's whole transport carries (the moving layer
    /// reaches into the thermocline, where the contrast is smaller).
    pub gyre_contrast_share: f64,
    /// Width of a boundary current's warm (or cold) water off its coast at
    /// the reference latitude, km, scaled elsewhere by Munk's β^(−1/3).
    pub boundary_width_km: f64,
    /// The β (northward change of the Coriolis parameter, 1/(m s)) where
    /// `boundary_width_km` was observed: Earth's at 35°, 2Ω cos 35° / R.
    pub boundary_reference_beta: f64,
    /// The sea's mesoscale eddies: their diffusivity, m²/s, and the depth
    /// of water they stir, m. Eddies need no coasts, so they carry heat
    /// across a sea with no basin walls (the Southern Ocean) and across the
    /// line between two gyres, where the wind-driven transport stops.
    pub eddy_diffusivity_m2_s: f64,
    pub eddy_depth_m: f64,
    /// Run the overturning cells under the easterlies. Off while the
    /// climate's fitted air diffusion D still carries the tropics' heat
    /// and the rain block reads the Hadley cell's moisture off that D
    /// (docs/fudges.md, OC1-tropics).
    #[serde(default)]
    pub easterly_overturning: bool,
    /// EW1: the shelf break, m: sea deeper than this is deep water, where
    /// sinking water can go down and an overturning return.
    #[serde(default)]
    pub deep_sea_m: f64,
    /// EW1: the share of the Ekman transport driven north (or south) out
    /// of an open ring of sea that the ring's eddies do not carry back: the
    /// overturning's strength (Toggweiler and Samuels 1995; Marshall and
    /// Speer 2012). 0: no overturning.
    #[serde(default)]
    pub overturning_share: f64,
    /// EV2: the drag on the top water the wind drives, 1/s (Zebiak and Cane
    /// 1987: two days).
    pub top_water_drag_per_s: f64,
    /// Charnock's constant: the sea's roughness z₀ = α u*² / g.
    pub charnock: f64,
    /// Fixed-point steps of the sea's roughness (quadrature, not physics).
    pub roughness_iterations: u32,
    pub source: String,
}

/// A world's gyres and overturning cells, fixed over the year (they follow
/// the year's mean wind). Per band interface, south to north, unless said.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct Gyres {
    /// Latitude of each band interface, degrees (bands − 1 of them).
    pub lat_deg: Vec<f64>,
    /// Eastward wind stress on the sea per band, N/m².
    pub stress_n_m2: Vec<f64>,
    /// The gyres' interior northward transport, m³/s, summed over the
    /// basins (the boundary currents carry the same back); 0 where no gyre
    /// closes.
    pub gyre_m3_s: Vec<f64>,
    /// The overturning cells' northward surface transport, m³/s (poleward
    /// under the easterlies, 0 elsewhere).
    pub ekman_m3_s: Vec<f64>,
    /// The band whose sea temperature the overturning's return flow holds
    /// (where it sank), per interface; meaningless where `ekman_m3_s` is 0.
    pub ekman_return: Vec<usize>,
    /// EW1: the overturning's northward surface transport across each
    /// interface, m³/s: driven out of an open ring of sea by the wind and
    /// sinking where the far hemisphere's deep sea meets its cold water
    /// (0 where it does not run).
    #[serde(default)]
    pub overturn_m3_s: Vec<f64>,
    /// EW1: the band where each interface's overturning water sinks (its
    /// return runs at that band's water temperature).
    #[serde(default)]
    pub overturn_sink: Vec<usize>,
    /// EW1: each overturning cell's ring: whether it is the northern
    /// hemisphere's, the interface its water leaves by, and its transport,
    /// m³/s (signed northward).
    #[serde(default)]
    pub overturn_rings: Vec<(bool, usize, f64)>,
    /// EW1: per band, whether the overturning's water can run on through it
    /// toward the pole (sea with deep water in it).
    #[serde(default)]
    pub overturn_path: Vec<bool>,
    /// The liquid's freezing point, K: under its ice the sea stays there, so
    /// the currents move heat by the water's temperature, never the ice's.
    #[serde(default)]
    pub freeze_k: f64,
    /// EW1: the coldest band-mean sea that is still mostly open water (where
    /// the climate's own sea-ice share is a half: the freezing point less
    /// the ice edge's depth below it), K.
    #[serde(default)]
    pub open_k: f64,
    /// Basins round each interface's latitude circle.
    pub basins: Vec<f64>,
    /// Open sea along each interface's latitude circle, m.
    pub sea_m: Vec<f64>,
    /// Width of each interface's boundary currents, m.
    pub boundary_m: Vec<f64>,
    /// How far each interface's northward and southward branch carries its
    /// temperature before the air takes it, m.
    pub reach_north_m: Vec<f64>,
    pub reach_south_m: Vec<f64>,
    /// The eddies' conductance across each interface, W/K: C_v K H L / Δy.
    pub eddy_w_k: Vec<f64>,
    /// Sea area of each band, m².
    pub band_sea_m2: Vec<f64>,
    /// Distance from one band centre to the next, m.
    pub step_m: f64,
    /// +1 when boundary currents hug the spin's west coasts (β > 0), −1
    /// when a backward spin puts them on the east.
    pub west_side: f64,
    /// Heat per cubic metre of the liquid, J m⁻³ K⁻¹.
    pub heat_j_m3_k: f64,
    pub share: f64,
    /// The climate's open-sea mixed layer, m, and the year, s (for a
    /// shallow sea's swing, [`shelf_gain`]).
    pub mixed_m: f64,
    pub year_s: f64,
    /// The sea's heat exchange with the air at each interface's sea
    /// temperature, W m⁻² K⁻¹.
    pub lambda_w_m2_k: Vec<f64>,
}

/// Shorter steps the currents are walked in within one step of the climate, at most.
const MOST_WALKS: f64 = 1000.0;

/// Interface latitude k (between band k and k + 1), degrees.
fn edge_deg(k: usize, n: usize) -> f64 {
    -90.0 + 180.0 * (k as f64 + 1.0) / n as f64
}

/// The sea's eastward wind stress per band, N/m²: ρ C_D ⟨|V| u⟩ over the
/// 10 m wind's distribution (mean `u`, spread `sigma` per component), with
/// C_D = (κ / ln(z / z₀))² over a sea roughened as Charnock (1955) found,
/// z₀ = α u*² / g.
pub fn stress(
    cs: &ClimateSettings,
    oc: &OceanSettings,
    c: &Conditions,
    t_k: &[f64],
    mean: &[f64],
    gust: &[f64],
) -> Vec<f64> {
    let k = cs.saltation.karman;
    let z = cs.saltation.wind_height_m;
    let g = c.gravity_m_s2.max(1e-6);
    // RB2: the laws are blocks, held for the bands; the fixed point's
    // stepping is plumbing, from a first guess of a calm sea's roughness.
    const FIRST_GUESS_M: f64 = 1e-4;
    let (Ok(drag), Ok(rough), Ok(push)) = (
        sse_physics::law("sse.ocean.neutral_drag"),
        sse_physics::law("sse.ocean.charnock_roughness"),
        sse_physics::law("sse.ocean.wind_stress"),
    ) else {
        return vec![0.0; t_k.len()];
    };
    t_k.iter()
        .enumerate()
        .map(|(j, t)| {
            let rho = crate::saltation::air_density_of(c, *t);
            let (u, s) = (mean[j], gust[j]);
            if rho <= 0.0 {
                return 0.0;
            }
            let speed = crate::wind::mean_speed(u, s).max(1e-6);
            let mut cd = drag.run1(&[z, FIRST_GUESS_M, k]).unwrap_or(0.0);
            for _ in 0..oc.roughness_iterations.max(1) {
                let z0 = rough
                    .run1(&[cd, speed, g, oc.charnock])
                    .unwrap_or(FIRST_GUESS_M);
                cd = drag.run1(&[z, z0, k]).unwrap_or(0.0);
            }
            push.run1(&[rho, cd, along_wind(u, s)]).unwrap_or(0.0)
        })
        .collect()
}

/// ⟨|V| V_x⟩ over an isotropic Gaussian wind with mean (u, 0) and spread σ
/// per component (Gauss-Hermite in both components).
// plumbing: Gauss-Hermite quadrature of |V| V_x over the wind's spread (the stress law is sse.ocean.wind_stress)
fn along_wind(u: f64, sigma: f64) -> f64 {
    if sigma <= 0.0 {
        return u.abs() * u;
    }
    // Worked out for |u| and signed after, so a reversed wind gives
    // exactly the reversed stress (the sum's order would otherwise differ).
    let (sign, u) = (if u < 0.0 { -1.0 } else { 1.0 }, u.abs());
    let s = m::sqrt(2.0) * sigma;
    let mut sum = 0.0;
    for (a, wa) in crate::wind::GH {
        for (b, wb) in crate::wind::GH {
            let e = u + s * a;
            let n = s * b;
            sum += wa * wb * m::sqrt(e * e + n * n) * e;
        }
    }
    sign * sum / m::PI
}

/// The world's gyres and overturning cells, or none when it has no sea,
/// no wind on it, or no ocean block in its settings.
pub fn layout(cs: &ClimateSettings, c: &Conditions) -> Option<Gyres> {
    let oc = cs.ocean.as_ref()?;
    let liquid = ebm::liquid(cs, c)?;
    if !ebm::two_columns(cs, c) || c.pressure_bar <= 0.0 {
        return None;
    }
    let lat = ebm::lats(cs);
    let n = lat.len();
    let steps = (cs.seasons.max(1) * cs.heat_capacity.steps_per_season.max(1)) as usize;
    let q: Vec<f64> = {
        let qs: Vec<Vec<f64>> = (0..steps)
            .map(|k| crate::shade::band_sunlight(cs, c, &lat, (k as f64 + 0.5) / steps as f64))
            .collect();
        (0..n)
            .map(|j| qs.iter().map(|x| x[j]).sum::<f64>() / steps as f64)
            .collect()
    };
    // The year's mean wind, read from the steady first guess (the seasonal
    // cycle this feeds comes after it).
    let (t0, _) = ebm::steady(cs, c, &q);
    let circ = crate::circulation::circulation(cs, c);
    let (mean, gust) = crate::wind::ten_metre_of(cs, c, &circ, &lat, &t0);
    let tau = stress(cs, oc, c, &t0, &mean, &gust);
    let f = ebm::band_land(cs, c);
    let coasts = ebm::resample(&c.coasts_by_lat, n, f64::INFINITY)
        .unwrap_or_else(|| vec![cs.land_sea.coasts_per_band; n]);
    let r = c.radius_m;
    let dphi = m::PI / n as f64;
    let rho = liquid.condensed_kg_m3.max(1e-6);
    let cv = cs.heat_capacity.water_j_m3_k;
    let omega = c.omega();
    let (_, b) = ebm::coefficients(cs, c);
    // The sea's heat exchange with the air per kelvin of sea (Haney 1971):
    // sensible ρ c_p C_H U (c_p of the air's own gases, `air_heat::air_cp`), latent ρ L C_H U dq_sat/dT at the sea's own
    // temperature (from the liquid's vapour curve on the data sheet), and
    // the longwave slope B; C_H U is the band's own wind's (`sea_air`).
    // RB2: the laws are blocks, held for the bands.
    let held = |id: &str| sse_physics::law(id).ok();
    let (Some(haney), Some(beta_law), Some(sverdrup), Some(munk), Some(reach_law), Some(eddies)) = (
        held("sse.ocean.sea_air_exchange_rate"),
        held("sse.ocean.beta"),
        held("sse.ocean.sverdrup_transport"),
        held("sse.ocean.boundary_width"),
        held("sse.ocean.branch_reach"),
        held("sse.ocean.eddy_conductance"),
    ) else {
        return None;
    };
    // EV1: C_H U of the wind over each interface's sea, the mean of its two bands'.
    let exchange = crate::sea_air::steady_exchange(cs, c, &circ);
    let lambda_at = |k: usize, t: f64| {
        let rho_a = crate::saltation::air_density_of(c, t);
        let dq = saturation_slope(liquid, c, t);
        let ex = 0.5 * (exchange[k] + exchange[(k + 1).min(n - 1)]);
        let cp = crate::air_heat::air_cp(cs, c, t);
        haney
            .run1(&[rho_a, ex, cp, liquid.latent_j_kg, dq, b])
            .unwrap_or(b)
    };
    let gyre_reach = |per: f64, w: f64, lam: f64| {
        reach_law
            .run1(&[oc.gyre_contrast_share, cv, per, w.max(1.0), lam.max(1e-9)])
            .unwrap_or(0.0)
    };
    // The boundary width is Earth's, as observed, at the β it was seen at.
    let beta_ref = oc.boundary_reference_beta;
    let ne = n.saturating_sub(1);
    let mut g = Gyres {
        lat_deg: (0..ne).map(|k| edge_deg(k, n)).collect(),
        stress_n_m2: tau.clone(),
        gyre_m3_s: vec![0.0; ne],
        ekman_m3_s: vec![0.0; ne],
        ekman_return: vec![0; ne],
        overturn_m3_s: vec![0.0; ne],
        overturn_sink: vec![0; ne],
        overturn_rings: vec![],
        overturn_path: vec![],
        open_k: 0.0,
        basins: vec![0.0; ne],
        sea_m: vec![0.0; ne],
        boundary_m: vec![0.0; ne],
        reach_north_m: vec![0.0; ne],
        reach_south_m: vec![0.0; ne],
        eddy_w_k: vec![0.0; ne],
        band_sea_m2: (0..n)
            .map(|j| {
                let (s, nn) = (
                    m::sin(ebm::rad(edge_deg(j, n) - 180.0 / n as f64)),
                    m::sin(ebm::rad(edge_deg(j, n))),
                );
                2.0 * m::PI * r * r * (nn - s) * (1.0 - f[j]).clamp(0.0, 1.0)
            })
            .collect(),
        step_m: r * dphi,
        west_side: if omega >= 0.0 { 1.0 } else { -1.0 },
        heat_j_m3_k: cv,
        share: oc.gyre_contrast_share,
        mixed_m: cs.heat_capacity.mixed_layer_m,
        year_s: ebm::year_s(c),
        lambda_w_m2_k: vec![0.0; ne],
        freeze_k: liquid.triple_k,
    };
    for k in 0..ne {
        let phi = ebm::rad(edge_deg(k, n));
        let cosp = m::cos(phi);
        let sea_share = if f[k] >= 1.0 || f[k + 1] >= 1.0 {
            0.0
        } else {
            1.0 - 0.5 * (f[k] + f[k + 1])
        };
        let sea = 2.0 * m::PI * r * cosp * sea_share.clamp(0.0, 1.0);
        g.sea_m[k] = sea;
        if sea <= 0.0 {
            continue;
        }
        let lambda = lambda_at(k, 0.5 * (t0[k] + t0[k + 1]));
        g.lambda_w_m2_k[k] = lambda;
        g.eddy_w_k[k] = eddies
            .run1(&[cv, oc.eddy_diffusivity_m2_s, oc.eddy_depth_m, sea, r * dphi])
            .unwrap_or(0.0);
        // Gyres: Sverdrup's interior flow, closed only on a circle with coasts.
        let nc = coasts[k].min(coasts[k + 1]);
        let beta = beta_law.run1(&[omega, phi, r]).unwrap_or(0.0);
        if nc > 0.0 && f[k] > 0.0 && f[k + 1] > 0.0 && beta.abs() > 0.0 {
            let curl = -(tau[k + 1] - tau[k]) / (r * dphi);
            let basins = (0.5 * nc).max(1.0);
            let psi = sverdrup.run1(&[curl, rho, beta, sea]).unwrap_or(0.0);
            let width = sea / basins;
            let bw = munk
                .run1(&[oc.boundary_width_km * 1000.0, beta_ref, beta, width])
                .unwrap_or(0.5 * width);
            let per = psi.abs() / basins;
            // Only the share of the transport at the surface's temperature
            // carries the surface's warmth.
            let reach = |w: f64| gyre_reach(per, w, lambda);
            // The boundary current runs against the interior.
            let (north, south) = if psi < 0.0 { (bw, width) } else { (width, bw) };
            g.gyre_m3_s[k] = psi;
            g.basins[k] = basins;
            g.boundary_m[k] = bw;
            g.reach_north_m[k] = reach(north);
            g.reach_south_m[k] = reach(south);
        }
        // Overturning: Ekman transport where it runs poleward.
        if oc.easterly_overturning && edge_deg(k, n).abs() > 1e-9 {
            let te = 0.5 * (tau[k] + tau[k + 1]);
            // Block `sse.ocean.ekman_transport` (RB2); none where f is 0.
            if let Ok(v) =
                sse_physics::run("sse.ocean.ekman_transport", &[te, rho, omega, phi, sea])
            {
                if v[0] * phi > 0.0 {
                    g.ekman_m3_s[k] = v[0];
                }
            }
        }
    }
    // Between two gyres that turn opposite ways the wind's curl, and so
    // Sverdrup's transport, passes through zero; but the jet between them
    // carries one gyre's boundary water on into the other (the Gulf Stream
    // into the North Atlantic Current) while the other's comes back (the
    // Labrador Current). The exchange is taken as the weaker gyre's
    // transport (docs/fudges.md, OC1-intergyre).
    let raw = g.gyre_m3_s.clone();
    for k in 1..ne.saturating_sub(1) {
        let (a, b) = (raw[k - 1], raw[k + 1]);
        if a != 0.0 && b != 0.0 && (a > 0.0) != (b > 0.0) {
            let weak = a.abs().min(b.abs());
            if raw[k].abs() < weak {
                let sign = if raw[k] != 0.0 {
                    raw[k].signum()
                } else {
                    b.signum()
                };
                let basins = g.basins[k].max(1.0);
                g.gyre_m3_s[k] = sign * weak;
                g.basins[k] = basins;
                let width = g.sea_m[k] / basins;
                let bw = g.boundary_m[k].max(g.boundary_m[k - 1].min(g.boundary_m[k + 1]));
                g.boundary_m[k] = bw;
                let per = weak / basins;
                let lam = g.lambda_w_m2_k[k];
                let reach = |w: f64| gyre_reach(per, w, lam);
                let (north, south) = if sign < 0.0 { (bw, width) } else { (width, bw) };
                g.reach_north_m[k] = reach(north);
                g.reach_south_m[k] = reach(south);
            }
        }
    }
    // Where each overturning cell's water sinks: the poleward end of its run.
    let mut k = 0;
    while k < ne {
        if g.ekman_m3_s[k] == 0.0 {
            k += 1;
            continue;
        }
        let a = k;
        while k + 1 < ne
            && g.ekman_m3_s[k + 1] != 0.0
            && (g.ekman_m3_s[k + 1] > 0.0) == (g.ekman_m3_s[a] > 0.0)
        {
            k += 1;
        }
        let ret = if g.ekman_m3_s[a] > 0.0 { k + 1 } else { a };
        for e in &mut g.ekman_return[a..=k] {
            *e = ret;
        }
        k += 1;
    }
    overturning(cs, oc, c, &f, &t0, &tau, rho, &mut g);
    let any = g
        .gyre_m3_s
        .iter()
        .chain(&g.ekman_m3_s)
        .chain(&g.overturn_m3_s)
        .chain(&g.eddy_w_k)
        .any(|x| *x != 0.0);
    any.then_some(g)
}

/// EW1: the overturning. Where a whole circle of latitude is open sea (no
/// coast to close a gyre on), the westerlies' Ekman transport, τ L / (ρ |f|),
/// drives surface water out of it toward the equator, and only part of it
/// is carried back by the ring's eddies (`overturning_share`; Toggweiler
/// and Samuels 1995, Marshall and Speer 2012). That water crosses into the
/// far hemisphere and sinks where its sea is both cold and deep: the most
/// poleward band, reached through deep water from the equator, whose sea
/// stays open through the year (the steady start's). Its return runs deep at
/// that band's temperature, so the surface branch carries
/// ρ c M (T_here − T_sink) poleward and gives the heat up where it sinks.
#[allow(clippy::too_many_arguments)]
fn overturning(
    cs: &ClimateSettings,
    oc: &OceanSettings,
    c: &Conditions,
    f: &[f64],
    t0: &[f64],
    tau: &[f64],
    rho: f64,
    g: &mut Gyres,
) {
    let n = f.len();
    let ne = g.lat_deg.len();
    if oc.overturning_share <= 0.0 || ne + 1 != n {
        return;
    }
    let tm = ebm::sea_freezing(cs, c).map_or(0.0, |x| x.t_k);
    let deep = ebm::resample(&c.deep_by_lat, n, 1.0).unwrap_or_else(|| vec![1.0; n]);
    // A ring: deep water all the way round somewhere in the band, or, not
    // knowing the map, a band with no land.
    let ring: Vec<bool> = match ebm::resample(&c.open_by_lat, n, 1.0) {
        Some(o) => o.iter().map(|x| *x >= 1.0 - 1e-9).collect(),
        None => f.iter().map(|x| *x <= 0.0).collect(),
    };
    let omega = c.omega();
    for north_ring in [false, true] {
        // The ring: an edge of a band with deep sea all round, under a wind
        // whose Ekman transport leaves it toward the equator; the strongest
        // such. Water driven across a ring's edge cannot be pushed back by a
        // pressure across a coast that is not there (Toggweiler and Samuels
        // 1995), so it must sink in the far hemisphere and come back deep.
        let mut best: Option<(usize, f64)> = None;
        for k in 0..ne {
            let lat = g.lat_deg[k];
            if (lat > 0.0) != north_ring || lat == 0.0 || !(ring[k] || ring[k + 1]) {
                continue;
            }
            let te = 0.5 * (tau[k] + tau[k + 1]);
            // Block `sse.ocean.ekman_transport` (RB2); none where f is 0.
            let Ok(v) = sse_physics::run(
                "sse.ocean.ekman_transport",
                &[te, rho, omega, ebm::rad(lat), g.sea_m[k]],
            ) else {
                continue;
            };
            let mt = v[0];
            // Toward the equator: northward in the south, southward in the north.
            if (mt > 0.0) != north_ring && mt.abs() > best.map_or(0.0, |b| b.1.abs()) {
                best = Some((k, mt));
            }
        }
        if let Some((kr, mt)) = best {
            g.overturn_rings
                .push((north_ring, kr, oc.overturning_share * mt));
        }
    }
    g.overturn_path = (0..n).map(|j| f[j] < 1.0 && deep[j] > 0.0).collect();
    g.freeze_k = tm;
    g.open_k = tm - cs.ice.edge_below_freezing_k.max(0.0);
    g.place_sinks(t0, t0);
}

impl Gyres {
    /// EW1: where each overturning cell's water sinks, for a sea surface at
    /// `t_k` per band (the year's coldest; `mean_k` the year's mean): the
    /// far hemisphere's most
    /// poleward band that deep sea reaches from the equator and whose surface
    /// stays open water through the winter, where the arriving water can lose
    /// its heat to the air and sink (under winter ice it cannot). The water the
    /// cell itself brings keeps its sea open, so the climate places the
    /// sinks again from each year's own water.
    pub fn place_sinks(&mut self, t_k: &[f64], mean_k: &[f64]) {
        let n = self.overturn_path.len();
        let ne = self.overturn_m3_s.len();
        if n != ne + 1 || t_k.len() != n || mean_k.len() != n {
            return;
        }
        // Where each ring's water sank last time: those bands already hold
        // its heat in `t_k`.
        let before: Vec<Option<usize>> = self
            .overturn_rings
            .iter()
            .map(|&(_, kr, _)| {
                (self.overturn_m3_s.get(kr).copied().unwrap_or(0.0) != 0.0)
                    .then(|| self.overturn_sink[kr])
            })
            .collect();
        self.overturn_m3_s.iter_mut().for_each(|x| *x = 0.0);
        self.overturn_sink.iter_mut().for_each(|x| *x = 0);
        let half = n / 2;
        for (r, &(north_ring, kr, m3)) in self.overturn_rings.clone().iter().enumerate() {
            let toward: Vec<usize> = if north_ring {
                (0..n - half).rev().collect()
            } else {
                (half..n).collect()
            };
            let (mut sink, mut open) = (None, None);
            let mut arrive = self.freeze_k;
            for j in toward {
                if !self.overturn_path[j] {
                    break;
                }
                // A band beyond the last sink would also get the heat the
                // water gives up as it cools to freezing there, spread over
                // the band's sea against its exchange with the air: it can
                // sink there if that keeps its coldest sea mostly open (the
                // climate's own ice share under a half).
                let beyond = match before[r] {
                    Some(b) => {
                        if north_ring {
                            j < b
                        } else {
                            j > b
                        }
                    }
                    None => true,
                };
                let edge = if north_ring { j } else { j.saturating_sub(1) };
                let lam = self.lambda_w_m2_k.get(edge).copied().unwrap_or(0.0);
                let area = self.band_sea_m2.get(j).copied().unwrap_or(0.0);
                let lift = if beyond && lam > 0.0 && area > 0.0 {
                    sse_physics::run(
                        "sse.ocean.overturning_sink_warming",
                        &[m3, arrive - self.freeze_k, self.heat_j_m3_k, lam, area],
                    )
                    .map(|o| o[0])
                    .unwrap_or(0.0)
                } else {
                    0.0
                };
                // Deep water forms at the winter ice margin: a sea cold
                // enough to reach freezing yet mostly open. Where no band
                // reaches it (an ice-free world), the most poleward open one.
                let tt = t_k[j] + lift;
                if tt >= self.open_k {
                    open = Some(j);
                    if tt <= self.freeze_k {
                        sink = Some(j);
                    }
                }
                // The water reaches the next band about as warm as this
                // one's sea over the year (below the winter skin it keeps
                // its warmth), and never colder than freezing.
                arrive = mean_k[j].max(self.freeze_k);
            }
            let Some(js) = sink.or(open) else {
                continue;
            };
            let (a, b) = if north_ring { (js, kr) } else { (kr, js - 1) };
            if a > b || b >= ne {
                continue;
            }
            for k in a..=b {
                self.overturn_m3_s[k] += m3;
                self.overturn_sink[k] = js;
            }
        }
    }
}

impl Gyres {
    /// Interfaces `a` and `b` lie in gyres that turn opposite ways.
    fn flips(&self, a: usize, b: usize) -> bool {
        let (p, q) = (self.gyre_m3_s[a], self.gyre_m3_s[b]);
        p != 0.0 && q != 0.0 && (p > 0.0) != (q > 0.0)
    }

    fn edge_t(t: &[f64], k: usize) -> f64 {
        0.5 * (t[k] + t[k + 1])
    }

    /// The temperature of the northward and the southward branch at each
    /// interface, K, for sea temperatures `t_sea` per band: each carries
    /// its water's temperature from upstream, relaxing to the sea it
    /// crosses over its reach.
    ///
    /// The law is block `sse.ocean.branch_temperature` (RB2).
    pub fn branches(&self, t_sea: &[f64]) -> (Vec<f64>, Vec<f64>) {
        let ne = self.gyre_m3_s.len();
        let Ok(law) = sse_physics::law("sse.ocean.branch_temperature") else {
            let here: Vec<f64> = (0..ne).map(|k| Self::edge_t(t_sea, k)).collect();
            return (here.clone(), here);
        };
        let carry = |here: f64, from: f64, reach: f64| {
            law.run1(&[here, from, self.step_m, reach.max(1e-9)])
                .unwrap_or(here)
        };
        let mut tn = vec![0.0; ne];
        let mut ts = vec![0.0; ne];
        let mut prev: Option<f64> = None;
        for k in 0..ne {
            let here = Self::edge_t(t_sea, k);
            if self.gyre_m3_s[k] == 0.0 {
                tn[k] = here;
                prev = None;
                continue;
            }
            let from = prev.unwrap_or(t_sea[k]);
            // Across the line between two gyres the arriving water turns
            // and rides on in the next gyre's branch (the jet between them):
            // it keeps the reach it came with.
            let reach = if k > 0 && self.flips(k - 1, k) {
                self.reach_north_m[k - 1]
            } else {
                self.reach_north_m[k]
            };
            tn[k] = carry(here, from, reach);
            prev = Some(tn[k]);
        }
        prev = None;
        for k in (0..ne).rev() {
            let here = Self::edge_t(t_sea, k);
            if self.gyre_m3_s[k] == 0.0 {
                ts[k] = here;
                prev = None;
                continue;
            }
            let from = prev.unwrap_or(t_sea[k + 1]);
            let reach = if k + 1 < ne && self.flips(k, k + 1) {
                self.reach_south_m[k + 1]
            } else {
                self.reach_south_m[k]
            };
            ts[k] = carry(here, from, reach);
            prev = Some(ts[k]);
        }
        (tn, ts)
    }

    /// The water's temperature per band: the sea column's, but never below
    /// the liquid's freezing point. A column colder than that is ice on top;
    /// the water under it sits at its freezing point, so ice-covered bands
    /// trade no heat by the currents (the warmth that reaches them from open
    /// water still does, melting the ice from below).
    pub fn water_k(&self, t_sea: &[f64]) -> Vec<f64> {
        t_sea.iter().map(|t| t.max(self.freeze_k)).collect()
    }

    /// Northward heat the sea carries across each interface, W.
    pub fn heat_w(&self, t_sea: &[f64]) -> Vec<f64> {
        let t_sea = &self.water_k(t_sea);
        let (tn, ts) = self.branches(t_sea);
        (0..self.gyre_m3_s.len())
            .map(|k| {
                let gyre =
                    self.share * self.heat_j_m3_k * self.gyre_m3_s[k].abs() * (tn[k] - ts[k]);
                let e = self.ekman_m3_s[k];
                let cell = if e != 0.0 {
                    self.heat_j_m3_k * e * (Self::edge_t(t_sea, k) - t_sea[self.ekman_return[k]])
                } else {
                    0.0
                };
                let eddy = self.eddy_w_k[k] * (t_sea[k] - t_sea[k + 1]);
                let o = self.overturn_m3_s.get(k).copied().unwrap_or(0.0);
                let over = if o != 0.0 {
                    self.heat_j_m3_k * o * (Self::edge_t(t_sea, k) - t_sea[self.overturn_sink[k]])
                } else {
                    0.0
                };
                gyre + cell + eddy + over
            })
            .collect()
    }

    /// The mean northward heat over a step of `dt` seconds, W, for a sea that stores `cap` J m⁻² K⁻¹. Where the step
    /// is longer than the currents need to even out a band (a long year, or a small sea), it is walked in shorter ones,
    /// the currents alone moving the water; otherwise it is [`Gyres::heat_w`] at the step's start.
    pub fn heat_over(&self, t_sea: &[f64], cap: f64, dt: f64) -> Vec<f64> {
        let ne = self.gyre_m3_s.len();
        // Heat a kelvin's difference carries across each interface, at most.
        let carry = |k: usize| {
            let over = self.overturn_m3_s.get(k).map_or(0.0, |o| o.abs());
            let flow = self.share * self.gyre_m3_s[k].abs() + self.ekman_m3_s[k].abs() + over;
            self.heat_j_m3_k * flow + self.eddy_w_k[k]
        };
        let rate = (0..self.band_sea_m2.len())
            .filter(|j| self.band_sea_m2[*j] > 0.0 && cap > 0.0)
            .map(|j| {
                let below = if j > 0 { carry(j - 1) } else { 0.0 };
                let above = if j < ne { carry(j) } else { 0.0 };
                (below + above) / (self.band_sea_m2[j] * cap)
            })
            .fold(0.0, f64::max);
        let walk = m::ceil(rate * dt).clamp(1.0, MOST_WALKS);
        let mut t = t_sea.to_vec();
        let mut mean = self.heat_w(&t);
        for _ in 1..walk as usize {
            let gains = self.sources(&self.heat_w(&t));
            for (x, s) in t.iter_mut().zip(gains) {
                *x += s * dt / (walk * cap);
            }
            for (a, h) in mean.iter_mut().zip(self.heat_w(&t)) {
                *a += h;
            }
        }
        if walk > 1.0 {
            mean.iter_mut().for_each(|h| *h /= walk);
        }
        mean
    }

    /// The heat each band's sea gains from the currents, W per m² of sea.
    pub fn sources(&self, heat_w: &[f64]) -> Vec<f64> {
        let n = self.band_sea_m2.len();
        (0..n)
            .map(|j| {
                let a = self.band_sea_m2[j];
                if a <= 0.0 {
                    return 0.0;
                }
                let inflow = if j > 0 { heat_w[j - 1] } else { 0.0 };
                let out = if j + 1 < n { heat_w[j] } else { 0.0 };
                (inflow - out) / a
            })
            .collect()
    }

    /// The boundary current's surface temperature less the interior's at
    /// each interface, K (positive where the boundary current is warm).
    pub fn contrast_k(&self, t_sea: &[f64]) -> Vec<f64> {
        let t_sea = &self.water_k(t_sea);
        let (tn, ts) = self.branches(t_sea);
        (0..self.gyre_m3_s.len())
            .map(|k| match self.gyre_m3_s[k] {
                p if p < 0.0 => tn[k] - ts[k],
                p if p > 0.0 => ts[k] - tn[k],
                _ => 0.0,
            })
            .collect()
    }

    /// Linear read of a per-interface value at a latitude, degrees.
    pub fn at(&self, v: &[f64], lat_deg: f64) -> f64 {
        let ne = self.lat_deg.len();
        if ne == 0 || v.len() != ne {
            return 0.0;
        }
        if lat_deg <= self.lat_deg[0] {
            return v[0];
        }
        if lat_deg >= self.lat_deg[ne - 1] {
            return v[ne - 1];
        }
        let i = self
            .lat_deg
            .iter()
            .position(|l| *l > lat_deg)
            .unwrap_or(ne - 1);
        let (l0, l1) = (self.lat_deg[i - 1], self.lat_deg[i]);
        let f = (lat_deg - l0) / (l1 - l0);
        v[i - 1] + (v[i] - v[i - 1]) * f
    }
}

/// The sea's surface water running right round a latitude no land breaks.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct RoundCurrent {
    /// Speed of the surface water, m/s, eastward positive.
    pub speed_m_s: f64,
    /// Water carried eastward per metre from south to north, floor to
    /// surface, m²/s.
    pub transport_m2_s: f64,
}

/// OC3: the current round the world at a latitude whose circle is all sea,
/// `depth_m` deep with a floor that strays `relief_m` from that. No coast stands there for a gyre to close on, so the
/// wind's push leaves the water only at the floor, handed down by the
/// eddies (Johnson and Bryden 1989; Marshall and others 2017) and taken up
/// mostly by its ridges (Munk and Palmén 1951). It runs along
/// its circle and so carries no heat from one latitude to the next: that is
/// the eddies' work, at the same diffusivity as in [`Gyres::heat_w`].
///
/// The law is block `sse.ocean.round_current`; none where it refuses.
pub fn round_current(
    cs: &ClimateSettings,
    kc: &crate::Climate,
    lat_deg: f64,
    depth_m: f64,
    relief_m: f64,
) -> Option<RoundCurrent> {
    let (oc, g) = (cs.ocean.as_ref()?, kc.ocean.as_ref()?);
    let c = &kc.conditions;
    let n = kc.lat_deg.len();
    if g.stress_n_m2.len() != n || kc.wind10_m_s.len() != n || kc.annual.t_sea_k.len() != n {
        return None;
    }
    let (omega, phi) = (c.omega(), ebm::rad(lat_deg));
    let beta = sse_physics::run("sse.ocean.beta", &[omega, phi, c.radius_m]).ok()?[0];
    // The deep water is what sank at the freezing point.
    let warmth = (kc.lerp(&kc.annual.t_sea_k, lat_deg) - g.freeze_k).max(0.0);
    let out = sse_physics::run(
        "sse.ocean.round_current",
        &[
            kc.lerp(&g.stress_n_m2, lat_deg),
            kc.lerp(&kc.wind10_m_s, lat_deg),
            ebm::liquid(cs, c)?.condensed_kg_m3,
            omega,
            phi,
            beta,
            c.gravity_m_s2,
            warmth,
            depth_m,
            relief_m,
            oc.eddy_diffusivity_m2_s,
        ],
    )
    .ok()?;
    Some(RoundCurrent {
        speed_m_s: out[0],
        transport_m2_s: out[1],
    })
}

/// How fast the share of `liquid` in air full of it rises with the sea's temperature `t`, per kelvin.
// plumbing: the slope of the vapour curve (`ebm::p_sat`) over a kelvin.
pub fn saturation_slope(liquid: &crate::settings::Substance, c: &Conditions, t: f64) -> f64 {
    let p_pa = (c.pressure_bar * 1.0e5).max(1e-9);
    let q = |x: f64| liquid.molar_kg / c.mean_molar_kg.max(1e-6) * ebm::p_sat(liquid, x) / p_pa;
    (q(t + 0.5) - q(t - 0.5)).clamp(0.0, 1.0)
}

/// How much more a sea `depth_m` deep swings through the year than the
/// climate's open sea, whose mixed layer is `mixed_m` deep: a shallow sea
/// holds less heat, so the same air moves it further,
/// |λ + iωC_open| / |λ + iωC_here| (the seasonal response of a slab
/// relaxing to the air at λ, North and Coakley 1979). 1 for a deep sea.
///
/// The law is block `sse.ocean.shelf_swing_gain` (RB2); 1 where it refuses
/// (a world with no seasons and no exchange).
pub fn shelf_gain(lambda: f64, omega_yr: f64, cv: f64, mixed_m: f64, depth_m: f64) -> f64 {
    sse_physics::run(
        "sse.ocean.shelf_swing_gain",
        &[lambda, omega_yr, cv, mixed_m, depth_m],
    )
    .map(|v| v[0])
    .unwrap_or(1.0)
}

/// The sentence the climate's reasons carry: the most heat the sea moves
/// poleward in each hemisphere over the year.
pub fn why(g: &Gyres, seasons: &[ebm::Season]) -> Option<String> {
    let ne = g.lat_deg.len();
    if seasons.is_empty() || seasons.iter().any(|s| s.ocean_w.len() != ne) {
        return None;
    }
    let year: Vec<f64> = (0..ne)
        .map(|k| seasons.iter().map(|s| s.ocean_w[k]).sum::<f64>() / seasons.len() as f64)
        .collect();
    let (mut north, mut south) = ((0.0, 0.0), (0.0, 0.0));
    for (k, h) in year.iter().enumerate() {
        let l = g.lat_deg[k];
        if l > 0.0 && *h > north.0 {
            north = (*h, l);
        }
        if l < 0.0 && -*h > south.0 {
            south = (-*h, l);
        }
    }
    if north.0 <= 0.0 && south.0 <= 0.0 {
        return None;
    }
    // Only what runs here is named.
    let runs = |v: &[f64]| v.iter().any(|x| *x != 0.0);
    let gyres = runs(&g.gyre_m3_s);
    let mut by = vec![];
    if gyres {
        by.push(
            "wind-driven gyres with warm and cold boundary currents (Sverdrup 1947; Stommel 1948)",
        );
    }
    if runs(&g.overturn_m3_s) {
        by.push("water the wind drives off an open ring of sea, which sinks in the far hemisphere (Toggweiler and Samuels 1995)");
    }
    if runs(&g.ekman_m3_s) {
        by.push("overturning under the easterlies (Held 2001)");
    }
    if runs(&g.eddy_w_k) {
        by.push("the sea's eddies (Marshall and Radko 2003)");
    }
    let by = match by.split_last() {
        Some((last, rest)) if !rest.is_empty() => format!("{} and {last}", rest.join(", ")),
        _ => by.concat(),
    };
    let round = if gyres {
        ""
    } else {
        " With no coast to turn against, its currents run right round the world with the wind (Marshall and others 2017)."
    };
    Some(format!(
        "The sea's currents carry heat poleward into the sea itself: at most {:.1} PW northward near {:.0}° N and {:.1} PW southward near {:.0}° S, by {by}.{round}",
        north.0 / 1e15,
        north.1.abs(),
        south.0 / 1e15,
        south.1.abs()
    ))
}

/// A place's sea and the land column beside it, K, at a phase of the year.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct SeaPlace {
    /// The sea's surface temperature here: the band's open sea, swinging
    /// further through the year where the sea is shallow, plus the gyres'
    /// warm or cold water.
    pub sea_k: f64,
    /// The band's land column.
    pub land_k: f64,
}

impl crate::Climate {
    /// OC1: the sea at a place, at `lat_deg`, with the currents' anomaly
    /// there `anomaly_k` (EW1: `sse_surface::ocean_cover::sea_field`),
    /// `depth_m` of liquid beneath, at a phase of the year (0 = northern
    /// spring; none: the year's mean). None on a world without a land and a
    /// sea column.
    pub fn sea_place(
        &self,
        lat_deg: f64,
        anomaly_k: f64,
        depth_m: f64,
        phase: Option<f64>,
    ) -> Option<SeaPlace> {
        let n = self.lat_deg.len();
        let ns = self.seasons.len();
        if ns == 0
            || self
                .seasons
                .iter()
                .any(|s| s.t_sea_k.len() != n || s.t_land_k.len() != n)
        {
            return None;
        }
        let pick = |f: &dyn Fn(&ebm::Season) -> f64| -> f64 {
            match phase {
                None => self.seasons.iter().map(f).sum::<f64>() / ns as f64,
                Some(p) => {
                    let x = (p - m::floor(p)) * ns as f64 - 0.5;
                    let k0 = m::floor(x);
                    let fr = x - k0;
                    let i0 = (k0 as i64).rem_euclid(ns as i64) as usize;
                    let i1 = (i0 + 1) % ns;
                    let (a, b) = (f(&self.seasons[i0]), f(&self.seasons[i1]));
                    a + (b - a) * fr
                }
            }
        };
        let ts = pick(&|s| self.lerp(&s.t_sea_k, lat_deg));
        let tl = pick(&|s| self.lerp(&s.t_land_k, lat_deg));
        let mut sea = ts;
        if let Some(g) = &self.ocean {
            if phase.is_some() {
                let lam = g.at(&g.lambda_w_m2_k, lat_deg);
                let w = 2.0 * m::PI / g.year_s;
                let gain = shelf_gain(lam, w, g.heat_j_m3_k, g.mixed_m, depth_m);
                let ann = self.lerp(&self.annual.t_sea_k, lat_deg);
                sea = ann + gain * (ts - ann);
            }
            sea += anomaly_k;
        }
        Some(SeaPlace {
            sea_k: sea,
            land_k: tl,
        })
    }
}
