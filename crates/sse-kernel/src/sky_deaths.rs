//! Y5n3 (sky nebulae design section 3): star deaths in the sky.
//!
//! - **Supernova remnants of massive stars** come from the stars themselves.
//!   A star heavy enough to collapse is bright to its end, so the count tree
//!   finds it in its frame. Each frame's stars are walked for the ones that
//!   die inside that frame's span: the observer's frame up to the date asked,
//!   and earlier frames for older remnants, out to the distance a remnant of
//!   that age could still be seen. Each death goes through the existing
//!   `supernova_remnant` builder, its light from its shock.
//! - **Planetary nebulae and thermonuclear remnants** come from death rates.
//!   Their stars are faint (old giants, or white dwarfs in pairs the star
//!   draw does not hold), so each 200 pc block in reach draws its deaths as a
//!   Poisson process in time from its patch's rates, keyed by block and time
//!   bin: moving the date ages them, fades them and brings new ones. A
//!   stand-in until the count tree can draw "died in the last 50 kyr"
//!   (fudge register).

use crate::sky_nebulae::{sunlit_mag, Ask, AU_PER_PC, SUN_V_1AU};
use crate::{err, Response};
use sse_core::math as m;
use sse_core::quantity::consts::{C, JULIAN_YEAR};
use sse_core::{Draws, Seed, Stream};
use sse_cosmos::sky::SkyParams;
use sse_cosmos::stars::Stars;
use sse_nebula::sky::{lines_seen, EyeGrid};
use sse_nebula::sky_deaths::{
    bound_densities, remnant_bound_over_w, remnant_bound_w, remnant_light, with_fades,
};
use sse_nebula::{planetary_nebula, supernova_remnant, PnInput, PnSettings, SnrInput, SnrSettings};
use std::collections::BTreeMap;

/// A supernova's energy, J (10⁵¹ erg, the standard value that the remnant
/// model of McKee and Bertschinger 1988 is scaled to).
const SN_ENERGY_J: f64 = 1.0e44;
/// A thermonuclear supernova's ejecta: a Chandrasekhar-mass white dwarf.
const IA_EJECTA_MSUN: f64 = 1.4;
/// The blocks death rates are drawn in, pc (each death then takes the gas at
/// its own place), and their time bins, years (short beside the nebulae's
/// lives, so ages spread evenly).
const BLOCK_PC: f64 = 200.0;
const PN_BIN_YR: f64 = 1.0e4;
const IA_BIN_YR: f64 = 1.0e5;
/// The gas between texture lattice points can rise above the points' own
/// by the smooth arm and ring terms over 50 pc: a margin on the densest gas
/// the remnant walk plans for (fudge register).
const GAS_MARGIN: f64 = 1.5;

/// The faintest a nebula `radius_deg` across in radius is listed: the limit
/// for one up to a degree, and brighter by its area beyond that, so every
/// nebula listed is at least as bright per square degree as a degree-wide
/// one at the limit (fainter is lost against the band; sky nebulae design
/// section 5).
pub(crate) fn limit_for(limit_mag: f64, radius_deg: f64) -> f64 {
    limit_mag - 5.0 * m::log10(radius_deg.max(1.0))
}

/// The distance, pc, at which `l_lsun` of sunlight is at `limit` magnitudes.
fn reach_pc(l_lsun: f64, limit: f64) -> f64 {
    if l_lsun.is_nan() || l_lsun <= 0.0 {
        return 0.0;
    }
    m::sqrt(l_lsun * m::pow(10.0, 0.4 * (limit - SUN_V_1AU))) / AU_PER_PC
}

fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn norm(a: [f64; 3]) -> f64 {
    m::sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])
}

struct Ctx<'a, 'b> {
    st: &'a Stars<'b>,
    sky: &'a SkyParams,
    ask: &'a Ask<'a>,
    eye: &'a EyeGrid,
    seed: Seed,
    h_per_msun_pc3: f64,
    l_sun: f64,
    yr: f64,
}

impl Ctx<'_, '_> {
    /// Hydrogen per m³ at a place and time.
    fn gas_h(&self, at: [f64; 3], t_myr: f64) -> f64 {
        self.st.env.gas_pc3(self.st.place(at, t_myr)).0 * self.h_per_msun_pc3
    }
    fn t_emit(&self, at: [f64; 3]) -> f64 {
        (self.ask.t_myr - norm(sub(at, self.ask.obs)) * self.ask.pc_m / C / self.yr / 1.0e6)
            .max(0.0)
    }
    fn in_cone(&self, dir: [f64; 3]) -> bool {
        match self.ask.cone {
            Some((c, cos_max)) => dir[0] * c[0] + dir[1] * c[1] + dir[2] * c[2] >= cos_max,
            None => true,
        }
    }
    /// A built nebula seen from here: its record, or None when too faint.
    fn record(
        &self,
        d: &sse_nebula::Descriptor,
        light: &sse_light::LightDescription,
        at: [f64; 3],
        t_emit: f64,
        kind: &str,
    ) -> Option<(f64, serde_json::Value)> {
        let v = sub(at, self.ask.obs);
        let dist = norm(v);
        if dist.is_nan() || dist <= 0.0 {
            return None;
        }
        let dir = [v[0] / dist, v[1] / dist, v[2] / dist];
        let dm = dist * self.ask.pc_m;
        let shell = d.shells.first().map_or(0.0, |s| s.radius_m);
        let deg = m::atan2(shell, dm).to_degrees();
        let lim = limit_for(self.ask.limit_mag, deg);
        let best = |a_v: f64| {
            let (glow, cam) = lines_seen(light, self.eye, dm, a_v);
            let b = glow
                .iter()
                .chain(cam.iter())
                .map(|s| s.mag)
                .fold(f64::INFINITY, f64::min);
            (glow, cam, b)
        };
        // Dust-free first; the dust in front is summed only when that passes.
        let (_, _, free) = best(0.0);
        if free.is_nan() || free > lim {
            return None;
        }
        let a_v = self.st.dust_av(self.ask.obs, at, t_emit, self.sky);
        let (glow, glow_camera, bright) = best(a_v);
        if bright.is_nan() || bright > lim {
            return None;
        }
        let (l, b) = crate::sky::lb(self.ask.axes, dir);
        Some((
            bright,
            serde_json::json!({
                "address": d.address,
                "kind": kind,
                "shape": "shell",
                "phase": d.phase,
                "l_deg": l,
                "b_deg": b,
                "dir": dir,
                "distance_pc": dist,
                "a_v": a_v,
                "age_myr": d.age_s / self.yr / 1e6,
                "fades_in_myr": (d.fades_s - d.at_s) / self.yr / 1e6,
                "glow_radius_deg": deg,
                "glow": glow,
                "glow_camera": glow_camera,
                "shell_radius_deg": deg,
                "shell_a_v": 0.0,
                "mag": bright,
                "lit_by": d.lighting,
                "cause": d.cause.event,
                "seed": d.decoration_seed,
                "why": d.why,
            }),
        ))
    }
    /// Bright enough for its size: a nebula wider than a degree must be as
    /// bright per square degree as one a degree wide at the limit, or it is
    /// lost against the band (see `limit_for`). Its brightness per square
    /// degree does not change with distance, so this is the test at the
    /// distance where it is a degree wide.
    fn big_enough(&self, bound_w: f64, radius_m: f64) -> bool {
        let d1_pc = radius_m / m::tan(1.0_f64.to_radians()) / self.ask.pc_m;
        self.could_see(bound_w, d1_pc)
    }
    /// Seen at all: a bound in W (as sunlight) against the limit, dust-free.
    fn could_see(&self, bound_w: f64, dist_pc: f64) -> bool {
        sunlit_mag(bound_w / self.l_sun, dist_pc * AU_PER_PC) <= self.ask.limit_mag
    }
}

/// What the death walk read.
pub(crate) struct Walked {
    pub frames: usize,
    pub massive_stars: usize,
    pub blocks: usize,
}

fn context<'a, 'b>(
    st: &'a Stars<'b>,
    sky: &'a SkyParams,
    ask: &'a Ask<'a>,
    eye: &'a EyeGrid,
) -> Ctx<'a, 'b> {
    Ctx {
        st,
        sky,
        ask,
        eye,
        seed: Seed::from_text(&st.galaxy.to_string()),
        h_per_msun_pc3: sse_nebula::MSUN_KG
            / (ask.pc_m * ask.pc_m * ask.pc_m)
            / (sse_atoms::nebula::MU_H * sse_atoms::nebula::M_H),
        l_sun: sse_core::quantity::consts::L_SUN,
        yr: JULIAN_YEAR,
    }
}

/// What the collapse walk plans before any star is drawn: the gas it allows
/// for, the faintest class a collapsing star can be in, and how far a
/// remnant in the observer's own frame could be seen.
pub(crate) struct Plan {
    n_lo: f64,
    n_max: f64,
    gas: Vec<(f64, f64)>,
    pub floor_class: usize,
    pub first_radius_pc: f64,
}

fn typical(n_h: f64) -> SnrInput {
    SnrInput {
        address: String::new(),
        star: String::new(),
        exploded_at_s: 0.0,
        core_collapse: true,
        energy_j: SN_ENERGY_J,
        ejecta_kg: {
            // The lightest collapsing star at solar metals, less its remnant.
            let m0 = sse_cosmos::death::collapse_min_msun(0.0);
            (m0 - sse_cosmos::death::lone(m0, 0.0).mass_msun) * sse_nebula::MSUN_KG
        },
        ambient_h_m3: n_h,
        remnant: None,
    }
}

pub(crate) fn plan(
    st: &Stars,
    sky: &SkyParams,
    ask: &Ask,
    eye: &EyeGrid,
) -> Result<Plan, Response> {
    let ctx = context(st, sky, ask, eye);
    let p = &st.params;
    // A star that will collapse is at least as bright as its main sequence
    // at the lightest such mass, from its birth to its end.
    // The lightest collapse at the most metal-rich gas the disc holds (the
    // remnant blocks' limit falls a little with fewer metals).
    let floor_class = p.class_of(
        p.state(sse_cosmos::death::collapse_min_msun(0.5), 0.0)
            .luminosity_lsun,
    );
    // Massive stars die near the midplane: within two of the gas's scale
    // heights, so in gas no thinner than e⁻² of the midplane's thinnest.
    let (n_lo, n_max) = gas_range(&ctx, sky.max_radius_pc);
    let gas = if n_max > 0.0 {
        with_fades(
            &typical(n_max),
            &bound_densities(n_lo * m::exp(-2.0), n_max),
            &SnrSettings::default(),
        )
        .map_err(|e| err("bad_nebula", e))?
    } else {
        vec![]
    };
    let bound = remnant_bound_over_w(&typical(n_max), &gas, 0.0, |w, r| ctx.big_enough(w, r))
        .map_err(|e| err("bad_nebula", e))?;
    Ok(Plan {
        n_lo,
        n_max,
        first_radius_pc: reach_pc(bound / ctx.l_sun, ask.limit_mag).min(sky.max_radius_pc),
        gas,
        floor_class,
    })
}

/// Star deaths in sight, each with its magnitude, and what the walk read.
/// `first` is the observer's frame's stars in the collapse classes, out to
/// the plan's first radius (the nebula walk's, shared).
pub(crate) fn deaths_seen(
    st: &Stars,
    sky: &SkyParams,
    ask: &Ask,
    eye: &EyeGrid,
    plan: &Plan,
    first: Vec<sse_cosmos::stars::StarSystem>,
) -> Result<(Vec<(f64, serde_json::Value)>, Walked), Response> {
    let ctx = context(st, sky, ask, eye);
    let mut out = vec![];
    let (frames, massive) = collapses(&ctx, plan, first, &mut out)?;
    let blocks = from_rates(&ctx, plan, &mut out)?;
    Ok((
        out,
        Walked {
            frames,
            massive_stars: massive,
            blocks,
        },
    ))
}

/// The gas in reach, H m⁻³, thinnest and densest: the envelope at the
/// texture's lattice points on the midplane (where the texture peaks and
/// dips), the densest with a margin for the smooth terms between points.
fn gas_range(ctx: &Ctx, reach_pc: f64) -> (f64, f64) {
    let e = &ctx.st.env.params;
    let cell = e.texture_cell_pc.max(10.0);
    let n = (reach_pc / cell).ceil() as i64;
    let t = ctx.ask.t_myr;
    let o = ctx.ask.obs;
    let (ox, oy) = ((o[0] / cell).round(), (o[1] / cell).round());
    let (mut lo, mut top) = (f64::INFINITY, 0.0_f64);
    for i in -n..=n {
        for j in -n..=n {
            let x = (ox + i as f64) * cell;
            let y = (oy + j as f64) * cell;
            let d = m::sqrt((x - o[0]) * (x - o[0]) + (y - o[1]) * (y - o[1]));
            if d > reach_pc + cell {
                continue;
            }
            let g = ctx.gas_h([x, y, 0.0], t);
            top = top.max(g);
            lo = lo.min(g);
        }
    }
    (lo / GAS_MARGIN, top * GAS_MARGIN)
}

/// Core collapses from the stars: each frame's stars that die in its span.
fn collapses(
    ctx: &Ctx,
    plan: &Plan,
    mut first: Vec<sse_cosmos::stars::StarSystem>,
    out: &mut Vec<(f64, serde_json::Value)>,
) -> Result<(usize, usize), Response> {
    let st = ctx.st;
    let p = &st.params;
    let yr = ctx.yr;
    let snr = SnrSettings::default();
    let classes = p.class_edges_lsun.len() + 1;
    let floor_class = plan.floor_class;
    let max_r = ctx.sky.max_radius_pc;
    let n_max = plan.n_max;
    if n_max.is_nan() || n_max <= 0.0 {
        return Ok((0, 0));
    }
    let t = ctx.ask.t_myr;
    let f_obs = st.frame_of(t);
    let mut frames = 0;
    let mut found_n = 0;
    let mut seen_addr = std::collections::BTreeSet::new();
    let mut light_r: f64 = 0.0;
    for k in 0..10_000i64 {
        let f = f_obs - k;
        let t0 = f as f64 * p.frame_myr;
        let t1 = if k == 0 { t } else { t0 + p.frame_myr };
        if t1 <= 0.0 {
            break;
        }
        // The youngest a remnant from this span can look: its light left at
        // most `light_r` ago.
        let r = if k == 0 {
            plan.first_radius_pc
        } else {
            let age_min_s = ((t - t1) * 1e6 * yr - light_r * ctx.ask.pc_m / C).max(0.0);
            let bound = remnant_bound_over_w(&typical(n_max), &plan.gas, age_min_s, |w, r| {
                ctx.big_enough(w, r)
            })
            .map_err(|e| err("bad_nebula", e))?;
            reach_pc(bound / ctx.l_sun, ctx.ask.limit_mag).min(max_r)
        };
        if r < st.params.cell_pc {
            break;
        }
        light_r = r;
        frames += 1;
        let found: Vec<sse_cosmos::stars::StarSystem> = if k == 0 {
            std::mem::take(&mut first)
        } else {
            let radii: Vec<f64> = (0..classes)
                .map(|c| if c >= floor_class { r } else { 0.0 })
                .collect();
            st.sky_walk_part(
                &radii,
                ctx.ask.obs,
                t0.max(0.0) + 0.5 * p.frame_myr,
                ctx.ask.part,
            )
            .map_err(|e| err("bad_request", e))?
            .0
            .into_iter()
            .map(|f| f.system)
            .collect()
        };
        for s in found {
            let end = sse_cosmos::death::lone(s.mass_msun, s.feh);
            if !end.kind.collapses() {
                continue;
            }
            let died_myr =
                (s.birth_gyr + p.lifetime_gyr(s.mass_msun) * (1.0 + p.giant_share)) * 1000.0;
            if died_myr < t0 || died_myr >= t1 {
                continue;
            }
            found_n += 1;
            let at = st.at(&s, died_myr).xyz_pc;
            let dir_v = sub(at, ctx.ask.obs);
            let dist = norm(dir_v);
            if dist.is_nan()
                || dist <= 0.0
                || !ctx.in_cone([dir_v[0] / dist, dir_v[1] / dist, dir_v[2] / dist])
            {
                continue;
            }
            let t_emit = ctx.t_emit(at);
            if t_emit <= died_myr {
                continue;
            }
            let address = format!("{}/nebula:0", s.address);
            if !seen_addr.insert(address.clone()) {
                continue;
            }
            let remnant_msun = end.mass_msun;
            let input = SnrInput {
                address,
                star: s.address.to_string(),
                exploded_at_s: died_myr * 1e6 * yr,
                core_collapse: true,
                energy_j: SN_ENERGY_J,
                ejecta_kg: (s.mass_msun - remnant_msun).max(1.0) * sse_nebula::MSUN_KG,
                ambient_h_m3: ctx.gas_h(at, died_myr),
                remnant: Some(s.address.to_string()),
            };
            let at_s = t_emit * 1e6 * yr;
            let (b, r_b) = remnant_bound_w(&input, at_s - input.exploded_at_s)
                .map_err(|e| err("bad_nebula", e))?;
            if !ctx.could_see(b, dist) || !ctx.big_enough(b, r_b) {
                continue;
            }
            let Some(d) = supernova_remnant(&ctx.seed, &input, &snr, at_s)
                .map_err(|e| err("bad_nebula", e))?
            else {
                continue;
            };
            let light = remnant_light(&d).map_err(|e| err("bad_nebula", e))?;
            if let Some(rec) = ctx.record(&d, &light, at, t_emit, "supernova remnant") {
                out.push(rec);
            }
        }
    }
    Ok((frames, found_n))
}

/// What a block needs of its patch: death rates, the planetary nebulae's
/// shed envelope and its core, and the brightest such a nebula can look.
#[derive(Clone, Copy)]
struct Patch {
    wd_gyr_pc3: f64,
    ia_gyr_pc3: f64,
    envelope_msun: f64,
    core_radius_m: f64,
    core_q: f64,
    pn_bound_w: f64,
}

/// The patch's death rates near a place, worked once per 250 pc of radius
/// and 100 pc of height (400 pc above 600 pc; fudge register: held across
/// each).
struct Rates<'a> {
    model: sse_cosmos::PatchModel,
    t_gyr: f64,
    cache: BTreeMap<(i64, i64), Patch>,
    core: &'a dyn Fn(f64) -> f64,
}

impl Rates<'_> {
    fn at(&mut self, r_kpc: f64, z_pc: f64) -> Result<Patch, Response> {
        // Height in 100 pc steps near the disc, coarser above it.
        let z = z_pc.abs();
        let zk = if z < 600.0 {
            m::round(z / 100.0)
        } else {
            6.0 + m::round((z - 600.0) / 400.0) * 4.0
        };
        let key = (m::round(r_kpc * 4.0) as i64, zk as i64);
        if let Some(p) = self.cache.get(&key) {
            return Ok(*p);
        }
        let c = sse_cosmos::patch::conditions(
            &self.model,
            &sse_cosmos::patch::Site {
                r_kpc: key.0 as f64 / 4.0,
                z_pc: key.1 as f64 * 100.0,
                size_pc: BLOCK_PC,
                epoch: sse_cosmos::patch::gyr_time(self.t_gyr),
            },
        );
        let envelope_msun = c.pn_envelope_msun.max(0.0);
        let core_radius_m = (self.core)(envelope_msun);
        let q = sse_atoms::nebula::ionising_photons(
            sse_nebula::CORE_TEFF_K,
            core_radius_m,
            sse_atoms::nebula::E_ION_H,
        );
        let pn_bound_w = sse_nebula::sky::glow_bound_w("", q, sse_nebula::CORE_TEFF_K)
            .map_err(|e| err("bad_nebula", e))?;
        let p = Patch {
            wd_gyr_pc3: c.wd_birth_gyr_pc3,
            ia_gyr_pc3: c.ia_sn_gyr_pc3,
            envelope_msun,
            core_radius_m,
            core_q: q,
            pn_bound_w,
        };
        self.cache.insert(key, p);
        Ok(p)
    }
}

/// Planetary nebulae and thermonuclear remnants from death rates, block by
/// block. Returns the blocks read.
fn from_rates(
    ctx: &Ctx,
    plan: &Plan,
    out: &mut Vec<(f64, serde_json::Value)>,
) -> Result<usize, Response> {
    let st = ctx.st;
    let p = &st.params;
    let yr = ctx.yr;
    let t = ctx.ask.t_myr;
    let pn_set = PnSettings::default();
    let snr = SnrSettings::default();
    // A planetary nebula's core as it leaves the giant branch: the progenitor
    // whose shed envelope this is, on the white dwarf line, at the luminosity
    // the life line gives it (Paczynski 1970) and the core temperature the
    // planetary nebula builder takes. Its radius, m.
    let core = |envelope_msun: f64| -> f64 {
        let (_, mc) = sse_cosmos::death::white_dwarf_for_envelope(envelope_msun, 0.0);
        let l = (sse_formation::lifeline::PACZYNSKI_A
            * (mc - sse_formation::lifeline::PACZYNSKI_B))
            .max(1.0)
            * ctx.l_sun;
        let t4 = m::pow(sse_nebula::CORE_TEFF_K, 4.0);
        m::sqrt(l * sse_light_door::dilution(1.0) / (sse_light::SIGMA * t4))
    };
    let mut rates = Rates {
        model: st.env.patch_model(&sse_cosmos::PatchModel::milky_way_like(
            crate::cosmos::now_gyr()?,
        )),
        t_gyr: t / 1000.0,
        cache: BTreeMap::new(),
        core: &core,
    };
    let max_r = ctx.sky.max_radius_pc;
    // How far any planetary nebula could be seen: the brightest core a star
    // below the collapse floor leaves.
    let top_env = {
        let m0 = sse_cosmos::death::collapse_min_msun(0.0);
        m0 - sse_cosmos::death::lone(m0 * (1.0 - 1e-9), 0.0).mass_msun
    };
    let top_q = sse_atoms::nebula::ionising_photons(
        sse_nebula::CORE_TEFF_K,
        core(top_env),
        sse_atoms::nebula::E_ION_H,
    );
    let pn_reach = reach_pc(
        sse_nebula::sky::glow_bound_w("", top_q, sse_nebula::CORE_TEFF_K)
            .map_err(|e| err("bad_nebula", e))?
            / ctx.l_sun,
        ctx.ask.limit_mag,
    )
    .min(max_r);
    // Thermonuclear remnants: the brightest each bin back can be, in any gas
    // up to the densest in reach. A block's light left at most `max_r` ago,
    // so each bin's youngest member is at least a bin younger than its edge.
    let ia = SnrInput {
        address: String::new(),
        star: String::new(),
        exploded_at_s: 0.0,
        core_collapse: false,
        energy_j: SN_ENERGY_J,
        ejecta_kg: IA_EJECTA_MSUN * sse_nebula::MSUN_KG,
        ambient_h_m3: 0.0,
        remnant: None,
    };
    // Each block's gas, rounded up to a quarter decade, picks a row: the
    // brightest a remnant in gas up to that density can be, bin by bin back.
    let (n_lo, n_max) = (plan.n_lo, plan.n_max);
    let n_lo = n_lo * m::exp(-2.0);
    let q_of = |n_h: f64| (m::ceil(4.0 * m::log10(n_h.max(1.0))) as i64).max(0) as usize;
    let mut ia_rows: Vec<Vec<f64>> = vec![];
    for q in 0..=q_of(n_max) {
        let top = m::pow(10.0, q as f64 / 4.0);
        let gas = with_fades(&ia, &bound_densities(top * 0.1, top), &snr)
            .map_err(|e| err("bad_nebula", e))?;
        let mut row = vec![];
        for back in 0..100_000i64 {
            let age_s = ((back - 1).max(0) as f64 * IA_BIN_YR) * yr;
            let b = remnant_bound_over_w(&ia, &gas, age_s, |w, r| ctx.big_enough(w, r))
                .map_err(|e| err("bad_nebula", e))?;
            if reach_pc(b / ctx.l_sun, ctx.ask.limit_mag) < BLOCK_PC * 0.5 {
                break;
            }
            row.push(b);
        }
        ia_rows.push(row);
    }
    let no_row: Vec<f64> = vec![];
    let ia_row = |n_h: f64| ia_rows.get(q_of(n_h)).unwrap_or(&no_row);
    let ia_reach = ia_row(n_max)
        .first()
        .map_or(0.0, |b| reach_pc(b / ctx.l_sun, ctx.ask.limit_mag))
        .min(max_r);
    let reach = pn_reach.max(ia_reach);
    let cells_per_block = m::round(BLOCK_PC / p.cell_pc).max(1.0) as i64;
    let oc = st.cell_at(ctx.ask.obs, t);
    let ob = oc.map(|c| c.div_euclid(cells_per_block));
    let nb = (reach / BLOCK_PC).ceil() as i64 + 1;
    // One set of draws for the galaxy's deaths, indexed by block and bin
    // (11 bits a block axis, 22 bits of bin) and, for each death's details,
    // by its number in the bin.
    let home = st
        .galaxy
        .child_key("deaths", "sky")
        .map_err(|e| err("bad_request", format!("{e:?}")))?;
    let stream = |s: &str| -> Result<Draws, Response> {
        Ok(Draws::new(
            ctx.seed,
            home.clone(),
            Stream::new(s).map_err(|e| err("bad_request", format!("{e:?}")))?,
        ))
    };
    let pn_counts = stream("sky.deaths.planetary.count.v1")?;
    let pn_each = stream("sky.deaths.planetary.each.v1")?;
    let ia_counts = stream("sky.deaths.thermonuclear.count.v1")?;
    let ia_each = stream("sky.deaths.thermonuclear.each.v1")?;
    let index = |b: [i64; 3], bin: i64| -> u64 {
        let axis = |v: i64| (v & 0x7ff) as u64;
        (axis(b[0]) << 44) | (axis(b[1]) << 33) | (axis(b[2]) << 22) | ((bin as u64) & 0x3f_ffff)
    };
    let vol = BLOCK_PC * BLOCK_PC * BLOCK_PC;
    let mut blocks = 0;
    for i in -nb..=nb {
        for j in -nb..=nb {
            for k in -nb..=nb {
                // In a read in parts each block goes to one octant round the
                // observer's own.
                let octant = (i >= 0) as u8 | ((j >= 0) as u8) << 1 | ((k >= 0) as u8) << 2;
                if ctx.ask.part.is_some_and(|o| o != octant) {
                    continue;
                }
                let b = [ob[0] + i, ob[1] + j, ob[2] + k];
                let g = [
                    (b[0] as f64 + 0.5) * BLOCK_PC,
                    (b[1] as f64 + 0.5) * BLOCK_PC,
                    (b[2] as f64 + 0.5) * BLOCK_PC,
                ];
                let centre = st.from_grid(g, t);
                let dist = norm(sub(centre, ctx.ask.obs));
                // The block's nearest point.
                let near = (dist - 0.87 * BLOCK_PC).max(1.0);
                if near > reach {
                    continue;
                }
                let place = st.place(centre, t);
                let c = rates.at(place.r_kpc, place.z_pc)?;
                let pn_on = c.wd_gyr_pc3 > 0.0 && ctx.could_see(c.pn_bound_w, near);
                let ia_bounds: &[f64] = if c.ia_gyr_pc3 > 0.0 && near <= ia_reach {
                    ia_row(n_max)
                } else {
                    &no_row
                };
                let ia_on = ia_bounds.first().is_some_and(|b| ctx.could_see(*b, near));
                if !pn_on && !ia_on {
                    continue;
                }
                blocks += 1;
                let addr = || -> Result<sse_core::Address, Response> {
                    st.galaxy
                        .child_key("deaths", &format!("{}_{}_{}", b[0], b[1], b[2]))
                        .map_err(|e| err("bad_request", format!("{e:?}")))
                };
                let t_emit = ctx.t_emit(centre);
                let now_yr = t_emit * 1e6;
                if pn_on {
                    let per_bin = c.wd_gyr_pc3 * vol * PN_BIN_YR / 1e9;
                    // The longest a nebula here lasts: its slowest shell, in
                    // the thinnest gas in reach.
                    let life_yr = sse_nebula::planetary_fades_after(
                        c.envelope_msun * sse_nebula::MSUN_KG,
                        n_lo,
                        &pn_set,
                    ) / yr
                        * (0.5 * (pn_set.speed_km_s[0] + pn_set.speed_km_s[1]))
                        / pn_set.speed_km_s[0];
                    let alpha_b = sse_nebula::alpha_b().map_err(|e| err("bad_nebula", e))?;
                    let last = m::floor(now_yr / PN_BIN_YR) as i64;
                    let first = (m::floor((now_yr - life_yr) / PN_BIN_YR) as i64).max(0);
                    for bin in first..=last {
                        let i = index(b, bin);
                        let count = sse_cosmos::haloes::poisson(&pn_counts, i, per_bin);
                        for n in 0..count.min(8) {
                            let key = (i << 5) | (n << 2);
                            let died_yr = (bin as f64 + pn_each.unit(key)) * PN_BIN_YR;
                            if died_yr > now_yr {
                                continue;
                            }
                            let at = offset(st, g, &pn_each, key + 1, t);
                            // The most it can glow at its age: every photon
                            // from its core, or every recombination its shell
                            // at its densest (slowest) can hold, if fewer.
                            let age_s = (now_yr - died_yr) * yr;
                            let r_min = pn_set.speed_km_s[0] * 1e3 * age_s;
                            let shell_h =
                                c.envelope_msun * pn_set.shell_share * sse_nebula::MSUN_KG
                                    / (sse_atoms::nebula::MU_H * sse_atoms::nebula::M_H);
                            let held = if r_min > 0.0 {
                                alpha_b * shell_h * shell_h
                                    / (4.0 * m::PI * pn_set.thickness * r_min * r_min * r_min)
                            } else {
                                f64::INFINITY
                            };
                            let q_eff = c.core_q.min(held);
                            let bound =
                                sse_nebula::sky::glow_bound_w("", q_eff, sse_nebula::CORE_TEFF_K)
                                    .map_err(|e| err("bad_nebula", e))?;
                            if !ctx.could_see(bound, norm(sub(at, ctx.ask.obs))) {
                                continue;
                            }
                            let n_h = ctx.gas_h(at, t_emit);
                            let star = format!("{}/planetary:{bin}_{n}", addr()?);
                            let input = PnInput {
                                address: format!("{star}/nebula:0"),
                                star,
                                died_at_s: died_yr * yr,
                                core_teff_k: sse_nebula::CORE_TEFF_K,
                                core_radius_m: c.core_radius_m,
                                envelope_kg: c.envelope_msun * sse_nebula::MSUN_KG,
                                ambient_h_m3: n_h,
                                companion: false,
                                fast_spin: false,
                                axis: None,
                            };
                            let Some(d) = planetary_nebula(&ctx.seed, &input, &pn_set, now_yr * yr)
                                .map_err(|e| err("bad_nebula", e))?
                            else {
                                continue;
                            };
                            if let Some(rec) = ctx.record(&d, &d.light, at, t_emit, "planetary") {
                                out.push(rec);
                            }
                        }
                    }
                }
                if ia_on {
                    let per_bin = c.ia_gyr_pc3 * vol * IA_BIN_YR / 1e9;
                    let mut input = ia.clone();
                    let last = m::floor(now_yr / IA_BIN_YR) as i64;
                    for (back, bound) in ia_bounds.iter().enumerate() {
                        let bin = last - back as i64;
                        if bin < 0 || !ctx.could_see(*bound, near) {
                            break;
                        }
                        let i = index(b, bin);
                        let count = sse_cosmos::haloes::poisson(&ia_counts, i, per_bin);
                        for n in 0..count.min(8) {
                            let key = (i << 5) | (n << 2);
                            let died_yr = (bin as f64 + ia_each.unit(key)) * IA_BIN_YR;
                            if died_yr > now_yr {
                                continue;
                            }
                            let at = offset(st, g, &ia_each, key + 1, t);
                            input.ambient_h_m3 = ctx.gas_h(at, t_emit);
                            let star = format!("{}/thermonuclear:{bin}_{n}", addr()?);
                            input.address = format!("{star}/nebula:0");
                            input.star = star;
                            input.exploded_at_s = died_yr * yr;
                            let Some(d) = supernova_remnant(&ctx.seed, &input, &snr, now_yr * yr)
                                .map_err(|e| err("bad_nebula", e))?
                            else {
                                continue;
                            };
                            let light = remnant_light(&d).map_err(|e| err("bad_nebula", e))?;
                            if let Some(rec) =
                                ctx.record(&d, &light, at, t_emit, "supernova remnant")
                            {
                                out.push(rec);
                            }
                        }
                    }
                }
            }
        }
    }
    Ok(blocks)
}

/// A death's place: evenly spread over its block.
fn offset(st: &Stars, centre_grid: [f64; 3], d: &Draws, i: u64, t_myr: f64) -> [f64; 3] {
    let g = [
        centre_grid[0] + (d.unit(i) - 0.5) * BLOCK_PC,
        centre_grid[1] + (d.unit(i + 1) - 0.5) * BLOCK_PC,
        centre_grid[2] + (d.unit(i + 2) - 0.5) * BLOCK_PC,
    ];
    st.from_grid(g, t_myr)
}
