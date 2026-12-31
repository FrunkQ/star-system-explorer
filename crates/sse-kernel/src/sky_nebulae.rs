//! Y5n1 (sky nebulae design sections 2 and 5): the glowing regions round
//! hot young stars, as a sky sees them. The walk is the star draw's own,
//! over the classes bright enough to hold a B star or hotter, out to the
//! radii the stars get at magnitude 7. That takes a region to be no brighter
//! to the eye than all its stars' light seen as sunlight: true of the glow's
//! whole recombination and heat budget for stars up to about 50,000 K (a
//! 40,000 K O star's comes to about 0.7 of its light), and of the haze,
//! which is scattered starlight (fudge register). The physics
//! is `sse_nebula::sky`; this groups the stars and places what they light.

use crate::{err, Response};
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_core::quantity::consts::{C, JULIAN_YEAR};
use sse_cosmos::sky::SkyParams;
use sse_cosmos::stars::Stars;
use sse_nebula::sky::{region_if, region_seen, EyeGrid, RegionInput, RegionSettings};
use sse_nebula::HotStar;
use std::collections::BTreeMap;

/// The faintest class a region's lighting star can be in: a class whose
/// lower edge is at least this, L☉ (a B3 dwarf is about 1,000 L☉; cooler
/// stars light only faint haze, seen close by; fudge register).
pub(crate) const NEBULA_CLASS_FLOOR_LSUN: f64 = 1000.0;

/// The faintest a region is listed, in all its light (an eye magnitude): a
/// region of magnitude 7 spread over a degree is about 25 magnitudes a square
/// arcsecond, lost against the band at 21 to 23 (fudge register).
pub(crate) const NEBULA_LIMIT_MAG: f64 = 7.0;

/// The Sun's V magnitude from 1 au (−26.74), for the bound below.
pub(crate) const SUN_V_1AU: f64 = -26.74;
pub(crate) const AU_PER_PC: f64 = 206_264.806;

pub(crate) struct Ask<'a> {
    pub obs: [f64; 3],
    pub axes: &'a [[f64; 3]; 3],
    pub t_myr: f64,
    pub cone: Option<([f64; 3], f64)>,
    pub limit_mag: f64,
    /// Each class's walk radius, pc (the star draw's).
    pub radii_pc: &'a [f64],
    pub pc_m: f64,
    /// One octant round the observer (`Stars::octant_of`), or all.
    pub part: Option<u8>,
}

/// The eye magnitude of `l_lsun` of sunlight seen from `au`: its light at
/// the eye, from the light door, against the Sun's at 1 au.
pub(crate) fn sunlit_mag(l_lsun: f64, au: f64) -> f64 {
    let share = sse_light_door::dilution(au) / sse_light_door::dilution(1.0);
    SUN_V_1AU - 2.5 * m::log10(l_lsun * share)
}

fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn norm(a: [f64; 3]) -> f64 {
    m::sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])
}

/// The regions in sight, brightest first, and what the walk read.
pub(crate) fn nebulae_seen(
    st: &Stars,
    sky: &SkyParams,
    ask: Ask,
) -> Result<(Vec<serde_json::Value>, serde_json::Value), Response> {
    let set = RegionSettings::default();
    let edges = &st.params.class_edges_lsun;
    let radii: Vec<f64> = ask
        .radii_pc
        .iter()
        .enumerate()
        .map(|(c, r)| {
            if c >= 1
                && edges
                    .get(c - 1)
                    .is_some_and(|e| *e >= NEBULA_CLASS_FLOOR_LSUN)
            {
                *r
            } else {
                0.0
            }
        })
        .collect();
    // Y5n3: the collapse classes are walked as far as a young remnant could
    // be seen, in the same walk.
    let eye = EyeGrid::new().map_err(|e| err("bad_request", e))?;
    let plan = crate::sky_deaths::plan(st, sky, &ask, &eye)?;
    let radii: Vec<f64> = radii
        .iter()
        .enumerate()
        .map(|(c, r)| {
            if c >= plan.floor_class {
                r.max(plan.first_radius_pc)
            } else {
                *r
            }
        })
        .collect();
    let (found, _, reads) = st
        .sky_walk_part(&radii, ask.obs, ask.t_myr, ask.part)
        .map_err(|e| err("bad_request", e))?;
    let first: Vec<_> = found
        .iter()
        .filter(|f| {
            f.class >= plan.floor_class
                && sse_cosmos::death::lone(f.system.mass_msun, f.system.feh)
                    .kind
                    .collapses()
        })
        .map(|f| f.system.clone())
        .collect();
    let yr = JULIAN_YEAR;
    // Group the young hot stars by cell and birth: one region each. A group
    // never crosses a cell, so a read in parts has each region whole in one.
    // Each member with its date of light and its state then (worked once:
    // a star's state is the costly part).
    type Member = (sse_cosmos::stars::StarSystem, sse_cosmos::stars::SystemAt);
    let mut groups: BTreeMap<([i64; 3], i64), Vec<Member>> = BTreeMap::new();
    let mut young = 0usize;
    for f in found {
        let s = f.system;
        let now = st.at(&s, ask.t_myr).xyz_pc;
        let dist0 = norm(sub(now, ask.obs));
        if dist0 <= 0.0 {
            continue;
        }
        let t_emit = (ask.t_myr - dist0 * ask.pc_m / C / yr / 1.0e6).max(0.0);
        let then = st.at(&s, t_emit);
        let state = &then.state;
        if state.phase != "main sequence" || state.teff_k < set.coolest_k {
            continue;
        }
        let born_s = s.birth_gyr * 1e9 * yr;
        // Past the cloud's clearing only the glow is left, so a star too cool
        // to light one is dropped here, before any grouping.
        if t_emit * 1e6 * yr - born_s >= set.clears_s {
            let t2 = state.teff_k * state.teff_k;
            let l = state.luminosity_lsun * sse_core::quantity::consts::L_SUN;
            let r = m::sqrt(l / (4.0 * m::PI * sse_light::SIGMA * t2 * t2));
            let q =
                sse_atoms::nebula::ionising_photons(state.teff_k, r, sse_atoms::nebula::E_ION_H);
            if q < set.faint_q {
                continue;
            }
        }
        young += 1;
        let key = (s.cell, m::floor(born_s / set.group_yr) as i64);
        groups.entry(key).or_default().push((s, then));
    }
    let mut lines = sse_nebula::forbidden::LineCache::default();
    let seed = sse_core::Seed::from_text(&st.galaxy.to_string());
    let gas_per_av = sky.gas_per_av_msun_pc2;
    let h_per_msun_pc3 = sse_nebula::MSUN_KG
        / (ask.pc_m * ask.pc_m * ask.pc_m)
        / (sse_atoms::nebula::MU_H * sse_atoms::nebula::M_H);
    let mut out: Vec<(f64, serde_json::Value)> = vec![];
    for (_, members) in groups {
        // The lead is the brightest member; the region sits where it was
        // when its light left.
        let (lead, lead_at) = members
            .iter()
            .max_by(|a, b| {
                a.1.state
                    .luminosity_lsun
                    .total_cmp(&b.1.state.luminosity_lsun)
                    .then_with(|| b.0.address.cmp(&a.0.address))
            })
            .ok_or_else(|| err("bad_request", "empty nebula group"))?;
        let at = lead_at.xyz_pc;
        let t_emit = ask.t_myr - norm(sub(at, ask.obs)) * ask.pc_m / C / yr / 1.0e6;
        let t_emit = t_emit.max(0.0);
        let d = sub(at, ask.obs);
        let dist = norm(d);
        if dist <= 0.0 {
            continue;
        }
        let dir = [d[0] / dist, d[1] / dist, d[2] / dist];
        if let Some((c, cos_max)) = ask.cone {
            if dir[0] * c[0] + dir[1] * c[1] + dir[2] * c[2] < cos_max {
                continue;
            }
        }
        // A first cut before any sums, on the same footing as the walk: a
        // region whose stars together, seen as sunlight, are fainter than the
        // limit (dust-free) is not seen.
        let l_tot: f64 = members.iter().map(|(_, a)| a.state.luminosity_lsun).sum();
        let au = dist * AU_PER_PC;
        let bound = sunlit_mag(l_tot, au);
        if bound.is_nan() || bound > ask.limit_mag {
            continue;
        }
        let (gas, feh) = st.env.gas_pc3(st.place(at, t_emit));
        let stars: Vec<HotStar> = members
            .iter()
            .map(|(s, a)| {
                let x = &a.state;
                let t2 = x.teff_k * x.teff_k;
                let l = x.luminosity_lsun * sse_core::quantity::consts::L_SUN;
                let born_s = s.birth_gyr * 1e9 * yr;
                HotStar {
                    address: s.address.to_string(),
                    teff_k: x.teff_k,
                    radius_m: m::sqrt(l / (4.0 * m::PI * sse_light::SIGMA * t2 * t2)),
                    born_s,
                    dies_s: born_s + st.params.lifetime_gyr(s.mass_msun) * 1e9 * yr,
                }
            })
            .collect();
        let address = format!("{}/nebula:0", lead.address);
        let input = RegionInput {
            address: address.clone(),
            cluster_msun: members
                .iter()
                .map(|(s, _)| s.cluster_mass_msun)
                .fold(0.0, f64::max),
            stars,
            ambient_h_m3: gas * h_per_msun_pc3,
            gas_per_av_msun_pc2: gas_per_av / m::pow(10.0, feh),
        };
        let at_s = t_emit * 1e6 * yr;
        // The bound dust-free first, then through the dust in front at its
        // weakest across the eye's range (700 nm, CCM: about 0.7 of A_V); the
        // dust is summed only when the first test passes.
        let dust = std::cell::Cell::new(None::<f64>);
        let a_v_of = || {
            dust.get().unwrap_or_else(|| {
                let a = st.dust_av(ask.obs, at, t_emit, sky);
                dust.set(Some(a));
                a
            })
        };
        let seen = |l_lsun: f64| {
            let m_free = sunlit_mag(l_lsun, au);
            m_free <= ask.limit_mag
                && m_free + a_v_of() * sse_atoms::extinction::ccm_ratio(700e-9, 3.1)
                    <= ask.limit_mag
        };
        let rr = region_if(&seed, &input, &set, at_s, &mut lines, seen)
            .map_err(|e| err("bad_nebula", e))?;
        let Some(r) = rr else {
            continue;
        };
        let a_v = a_v_of();
        let dm = dist * ask.pc_m;
        let mut light = region_seen(&r, &set, &eye, dm, a_v);
        let deg = |radius_m: f64| m::atan2(radius_m, dm).to_degrees();
        // Each part against the limit for its size (lost against the band
        // when fainter per square degree than a degree-wide one at the limit).
        let best = |a: &Option<sse_nebula::sky::Seen>, b: &Option<sse_nebula::sky::Seen>| {
            a.iter()
                .chain(b.iter())
                .map(|s| s.mag)
                .fold(f64::INFINITY, f64::min)
        };
        let glow_ok = best(&light.glow, &light.glow_camera)
            <= crate::sky_deaths::limit_for(ask.limit_mag, deg(r.glow_radius_m));
        let haze_ok = best(&light.haze, &light.haze_camera)
            <= crate::sky_deaths::limit_for(ask.limit_mag, deg(r.shell_radius_m));
        // A part lost against the band is not shown (the dust still dims).
        if !glow_ok {
            light.glow = None;
            light.glow_camera = None;
        }
        if !haze_ok {
            light.haze = None;
            light.haze_camera = None;
        }
        let bright =
            best(&light.glow, &light.glow_camera).min(best(&light.haze, &light.haze_camera));
        if bright.is_nan() || bright > ask.limit_mag {
            continue;
        }
        let (l, b) = crate::sky::lb(ask.axes, dir);
        out.push((
            bright,
            serde_json::json!({
                "address": address,
                "kind": "star-forming",
                "phase": r.phase,
                "l_deg": l,
                "b_deg": b,
                "dir": crate::sky::along(ask.axes, dir),
                "distance_pc": dist,
                "a_v": a_v,
                "age_myr": r.age_s / yr / 1e6,
                "fades_in_myr": (r.fades_s - r.at_s) / yr / 1e6,
                "q_s": r.q_s,
                "glow_radius_deg": deg(r.glow_radius_m),
                "glow": light.glow,
                "glow_camera": light.glow_camera,
                "shell_radius_deg": deg(r.shell_radius_m),
                "shell_a_v": r.shell_a_v,
                "haze": light.haze,
                "haze_camera": light.haze_camera,
                "mag": bright,
                "lit_by": r.lit_by,
                "seed": r.decoration_seed,
                "why": r.why,
            }),
        ));
    }
    // Y5n3: the deaths in sight.
    let (deaths, dw) = crate::sky_deaths::deaths_seen(st, sky, &ask, &eye, &plan, first)?;
    let regions = out.len();
    out.extend(deaths);
    out.order_by(|a, b| {
        a.0.total_cmp(&b.0)
            .then_with(|| a.1["address"].as_str().cmp(&b.1["address"].as_str()))
    });
    let walk = serde_json::json!({
        "reads": reads,
        "young_stars": young,
        "regions": regions,
        "deaths": {"frames": dw.frames, "massive_stars": dw.massive_stars, "blocks": dw.blocks, "listed": out.len() - regions},
        "listed": out.len(),
    });
    Ok((out.into_iter().map(|x| x.1).collect(), walk))
}
