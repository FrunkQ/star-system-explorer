//! "From here" (FH1 to FH3): what light is like at every level of a giant's
//! air, for the view that sinks into it. The weather op's `want: "from_here"`.
//!
//! - **The column continued down (FH1).** The giant's own temperature with
//!   depth (`sse_weather::giants::Profile`: the dry adiabat to the skin
//!   temperature) from high above the top deck down to where the column is
//!   worked out (`COLUMN_BOTTOM_BAR`), with each deck of the cell under the
//!   station at its true base and top, its particles and its cover, and the
//!   hazes over them. Heights are hydrostatic through the real temperatures.
//! - **Light down the column (FH2).** Each layer's gas (Rayleigh scattering
//!   from the light table; absorption from the sheet's rows at the layer's
//!   own temperature and density, so pair absorption grows as it should) and
//!   particles, solved by wavelength with `sse_light::descent`: the star's
//!   beam, the scattered light coming down, the light coming up from below,
//!   and the glow of the gas and clouds by their own heat (Kirchhoff).
//! - **Named levels and limits (FH3).** Deck tops and bases, the 20 °C
//!   level, last light, first glow, where measured data ends and where
//!   checked physics ends, each with the result that put it there.
//!
//! Light is given in the eye's colours (linear sRGB) as a share of sunlight
//! at the top of Earth's air, so 1 is "as bright as the Sun at Earth" and the
//! view's As lit exposure is a fixed one. The run is for the star overhead;
//! the view dims and slants it for the star's height (fudge register).

use crate::giant_colour::{prepare, Book};
use serde::Serialize;
use sse_climate::Conditions;
use sse_core::math as m;
use sse_core::order::Order as _;
use sse_light::column::Material;
use sse_light::descent::{self, Layer, Lighting, Particles};
use sse_weather::giants::{Profile, COLUMN_BOTTOM_BAR};
use sse_weather::{Date, Pin};

const BAR_PA: f64 = 1.0e5;
/// The top of the column, bar: far above any deck or haze the weather holds.
const TOP_BAR: f64 = 1.0e-3;
/// Layers a tenfold change of pressure is cut into.
const PER_DECADE: f64 = 12.0;
/// The share of light bare ground sends back under a thick air, where the column ends on it (fudge register,
/// UR8-ground-under-air): dry basalt.
const GROUND_SENDS_BACK: f64 = 0.1;
/// A level named by what it is, not by who could stand in it: where the air
/// passes 20 °C, the warmth of Earth's surface (FH design 6; comfort is a
/// species' own data, never the norm).
const WARM_C: f64 = 20.0;
/// A drawn layer and a deck of the mix are one where their feet are this near, in natural logs of pressure.
const SAME_DECK: f64 = 0.25;
/// The colour channels' centre wavelengths (red, green, blue), nm, as the
/// colour sum's: per-metre optics are read there.
const CHANNEL_NM: [f64; 3] = [650.0, 550.0, 460.0];

/// A constant from the data sheet in force, else the shipped one.
fn konst(sheet: &sse_reference::Reference, id: &str) -> Result<f64, String> {
    sheet
        .constant(id)
        .or_else(|| sse_physics::constant(id))
        .ok_or_else(|| format!("the data sheet has no {id}"))
}

fn note(said: &mut Vec<String>, s: String) {
    if !said.contains(&s) {
        said.push(s);
    }
}

#[derive(Serialize)]
pub(crate) struct Level {
    pub p_bar: f64,
    pub t_k: f64,
    /// Height above the 1 bar level, m (negative below it).
    pub z_m: f64,
    pub density_kg_m3: f64,
    /// The star's beam on flat ground, as a share of sunlight at Earth.
    pub sun_rgb: [f64; 3],
    /// Scattered light and glow coming down.
    pub sky_rgb: [f64; 3],
    /// Light coming up from below.
    pub below_rgb: [f64; 3],
    /// Of `sky_rgb` and `below_rgb`, the glow of the air and clouds alone.
    pub glow_down_rgb: [f64; 3],
    pub glow_up_rgb: [f64; 3],
    /// The gas here, per metre at each channel: light taken out, and the
    /// share of that scattered.
    pub gas_per_m: [f64; 3],
    pub gas_albedo: [f64; 3],
    /// A black body at this level's temperature, its flux in the same units:
    /// what fully absorbing matter here glows at.
    pub black_rgb: [f64; 3],
    /// Light on the eye at local noon, lux (the brighter of from above and
    /// from below).
    pub eye_lux: f64,
}

#[derive(Serialize)]
pub(crate) struct DeckOut {
    pub condensate: String,
    pub base_bar: f64,
    pub top_bar: f64,
    pub base_z_m: f64,
    pub top_z_m: f64,
    pub cover: f64,
    /// At the material's reference wavelength.
    pub optical_depth: f64,
    /// Per metre inside the deck at each channel.
    pub per_m: [f64; 3],
    /// Single-scattering albedo at each channel.
    pub albedo: [f64; 3],
    pub asymmetry: f64,
    pub haze: bool,
    /// The snow or rain under it, where its own air says what falls.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub falls: Option<crate::falling::UnderDeck>,
}

#[derive(Serialize)]
pub(crate) struct Named {
    pub id: String,
    pub label: String,
    pub p_bar: f64,
    pub z_m: f64,
    pub why: String,
}

#[derive(Serialize)]
pub(crate) struct FromHere {
    pub lat_deg: f64,
    pub lon_deg: f64,
    pub day: f64,
    /// The star's light at the top of the air, as a share of sunlight at
    /// Earth, in the eye's colours.
    pub star_rgb: [f64; 3],
    pub star_t_k: f64,
    /// Top down.
    pub levels: Vec<Level>,
    pub decks: Vec<DeckOut>,
    pub named: Vec<Named>,
    /// The deepest level the view may go to, and why.
    pub ends_bar: f64,
    pub ends_why: String,
    /// Where measured data is used past where it was measured (the view goes
    /// on, with the GM's honesty mark), or none.
    pub stretched_bar: Option<f64>,
    pub stretched_why: Vec<String>,
    pub said: Vec<String>,
}

/// A deck or haze laid in the column: its pressure span and material.
struct Laid {
    top_bar: f64,
    base_bar: f64,
    tau: f64,
    cover: f64,
    material: usize,
}

/// Index of the wavelength nearest `nm`.
fn nearest(wl: &[f64], nm: f64) -> usize {
    let mut best = 0;
    for (i, l) in wl.iter().enumerate() {
        if (l * 1e9 - nm).abs() < (wl[best] * 1e9 - nm).abs() {
            best = i;
        }
    }
    best
}

#[allow(clippy::too_many_arguments)]
pub(crate) fn read(
    block: &sse_weather::RuleBlock,
    c: &Conditions,
    date: Date,
    lat: f64,
    lon: f64,
    pins: &[Pin],
    sheet: &sse_reference::Reference,
    light_t_k: Option<f64>,
) -> Result<FromHere, String> {
    // A world with ground (UR8: a base held up in Venus's clouds) is read down to that ground, by the air a floating
    // thing meets there; one with next to no air keeps its standing view alone.
    let over_ground = if c.solid_surface {
        Some(sse_weather::aloft::Sky::of(block, c).ok_or(
            "there is too little air over this world's ground to go down through: it keeps its standing view",
        )?)
    } else {
        None
    };
    // A stack without the data sheet reads the shipped one (as the dust does).
    static BASE: std::sync::OnceLock<sse_reference::Reference> = std::sync::OnceLock::new();
    let sheet = if sheet.constant("k_B").is_some() {
        sheet
    } else {
        BASE.get_or_init(sse_reference::Reference::base)
    };
    let mut said = vec![];
    let prep = prepare(&block.giants, c, sheet, light_t_k, &mut said)?;
    let wl = &prep.wl;
    let nw = wl.len();
    let k_b = konst(sheet, "k_B")?;
    let sigma = konst(sheet, "sigma_SB")?;
    let s_sun = konst(sheet, "S_sun")?;
    let t_sun = konst(sheet, "T_sun")?;
    let pi = m::PI;

    // The cell under the station, as the weather draws it.
    let p = block.prepare(c, date);
    let systems = block.systems_at(c, &p, date, pins);
    let cell = block.cell_at(c, &p, date, &systems, None, lat, lon);
    let prof = Profile::of(&block.giants, c);
    let t_at = |p_bar: f64| {
        over_ground
            .as_ref()
            .map_or_else(|| prof.t_at(p_bar), |s| s.t_at(p_bar))
    };
    let h_conv = c.scale_height_m();
    // The pressure at a height the weather gives: over the 1 bar level of a giant, over the ground of any other.
    let bar_at = |z_m: f64| {
        over_ground
            .as_ref()
            .map_or_else(|| m::exp(-z_m / h_conv), |s| s.bar_at(z_m))
    };
    let molecule = prep.shape.molecule_kg;
    let g = c.gravity_m_s2;

    // Decks and hazes, laid by pressure.
    let mut book = Book::new(wl);
    let mut laid: Vec<Laid> = vec![];
    let mut deck_names: Vec<(String, bool)> = vec![];
    for l in cell
        .layers
        .iter()
        .filter(|l| !l.condensate.is_empty() && l.cloud_cover > 0.0 && l.optical_depth > 0.0)
    {
        if l.base_m == 0.0 && l.top_m == 0.0 {
            note(
                &mut said,
                format!(
                    "{}: the weather gives no heights for it, so it is left out of the column",
                    l.condensate
                ),
            );
            continue;
        }
        let base_bar = bar_at(l.base_m);
        let top_bar = bar_at(l.top_m);
        let material = book.deck(sheet, &l.condensate, l.particle_radius_um, &mut said)?;
        laid.push(Laid {
            top_bar: top_bar.min(base_bar),
            base_bar: base_bar.max(top_bar),
            tau: l.optical_depth,
            cover: l.cloud_cover.min(1.0),
            material,
        });
        deck_names.push((l.condensate.clone(), false));
    }
    let top_deck = laid.iter().map(|d| d.top_bar).fold(f64::INFINITY, f64::min);
    let trop = if over_ground.is_some() {
        c.pressure_bar * m::exp(-block.settings.climate.circulation.tropopause_scale_heights)
    } else {
        prof.top_bar()
    };
    for a in cell.aerosols.iter().filter(|a| a.optical_depth > 0.0) {
        let (material, tau) = book.haze(sheet, a, &mut said)?;
        // The chromophore sits just over the top deck (Sromovsky et al.
        // 2017); hazes with no level of their own are spread through the air over the tropopause.
        let (top_bar, base_bar) = if a.kind == "chromophore" && top_deck.is_finite() {
            (top_deck * m::exp(-1.0), top_deck)
        } else if let Some(p) = a.at_bar {
            // One that keeps to a level of its own (a living layer) is laid there.
            let w = m::exp(a.width_ln_p.max(0.05));
            ((p / w).max(TOP_BAR), (p * w).max(TOP_BAR * 2.0))
        } else {
            (TOP_BAR, trop.max(TOP_BAR * 10.0))
        };
        laid.push(Laid {
            top_bar,
            base_bar,
            tau,
            cover: 1.0,
            material,
        });
        deck_names.push((a.kind.clone(), true));
    }
    note(&mut said, "Hazes carry no heights in the weather: the chromophore is laid one scale height thick on the top deck, one with a level of its own at that level, other hazes through the air above the tropopause (fudge register)".into());

    // The pressures the column is cut at: even steps of log pressure, with
    // every deck's top and base among them.
    let bottom = if over_ground.is_some() {
        c.pressure_bar
    } else {
        COLUMN_BOTTOM_BAR
    };
    let mut cuts: Vec<f64> = vec![];
    let steps = m::round(m::log10(bottom / TOP_BAR) * PER_DECADE) as usize;
    for i in 0..=steps {
        cuts.push(TOP_BAR * m::pow(10.0, i as f64 / PER_DECADE));
    }
    if over_ground.is_some() {
        // The steps are even from the top, so the ground is seldom one of them: it takes the place of the last.
        cuts.retain(|x| *x < bottom * 0.98);
        cuts.push(bottom);
    }
    for d in &laid {
        for x in [d.top_bar, d.base_bar] {
            if x > TOP_BAR && x < bottom {
                cuts.push(x);
            }
        }
    }
    cuts.order_by(f64::total_cmp);
    cuts.dedup_by(|a, b| (*a / *b - 1.0).abs() < 1e-6);

    // Hydrostatic heights through the real temperatures, from the 1 bar
    // level, or from the ground where there is one: dz = −(k T / m g) d ln p.
    let height = |pa: f64, pb: f64| -> f64 {
        let t = t_at(m::sqrt(pa * pb));
        k_b * t / (molecule * g) * m::ln(pb / pa)
    };
    let mut z = vec![0.0; cuts.len()];
    for i in 1..cuts.len() {
        z[i] = z[i - 1] - height(cuts[i - 1], cuts[i]);
    }
    let from = if over_ground.is_some() { bottom } else { 1.0 };
    let j = cuts.iter().rposition(|&x| x <= from).unwrap_or(0);
    let z1 = z[j] - height(cuts[j], from.max(cuts[j]));
    for v in &mut z {
        *v -= z1;
    }

    // Each layer's optics.
    let star_shape: f64 = sigma * m::pow(prep.t_light_k, 4.0);
    let star: Vec<f64> = prep
        .light
        .iter()
        .map(|b| c.flux_w_m2 * pi * b / star_shape)
        .collect();
    let mut layers: Vec<Layer> = vec![];
    let mut stretched_at: Option<f64> = None;
    let mut stretched_why: Vec<String> = vec![];
    let mut gas_here: Vec<(Vec<f64>, Vec<f64>)> = vec![];
    for w in cuts.windows(2) {
        let (pa, pb) = (w[0], w[1]);
        let pm = m::sqrt(pa * pb);
        let t = t_at(pm);
        let n = pm * BAR_PA / (k_b * t);
        let z1 = -h_conv * m::ln(pb);
        let z2 = -h_conv * m::ln(pa);
        let col = sse_physics::run(
            "sse.light.gas_column_between",
            &[BAR_PA, z1, z2, h_conv, molecule, g],
        )
        .map_err(|e| format!("sse.light.gas_column_between: {e}"))?[0];
        let path = col / n;
        let absorb = if prep.amounts.is_empty() {
            vec![0.0; nw]
        } else {
            let passage = sse_light::gas::Passage {
                address: c.address.to_string(),
                layers: vec![sse_light::gas::Layer {
                    t_k: t,
                    path_m: path,
                    gases: prep
                        .amounts
                        .iter()
                        .map(|a| sse_light::gas::Amount {
                            gas: a.gas.clone(),
                            number_density_m3: a.number_density_m3 * n,
                        })
                        .collect(),
                }],
                path_factor: 1.0,
            };
            let got = sse_light::gas::pass(&passage, &prep.gas_optics, wl, &star, sheet)?;
            // Used past the temperatures it was measured at (a wavelength
            // range is the same at every depth, and said once).
            let hot: Vec<String> = got
                .outside_measured
                .iter()
                .filter(|x| x.contains(" used at "))
                .cloned()
                .collect();
            // The mark is where the last run of stretched layers starts, the
            // one that goes on to the bottom (the deep air hotter than any
            // measurement). A run that ends higher up (the cold air near the
            // top) is said in the notes, not marked.
            if hot.is_empty() {
                if let Some(top) = stretched_at.take() {
                    note(
                        &mut said,
                        format!(
                            "From {top:.3} to {pa:.3} bar the air is colder than these were measured at, and they are used as measured: {}",
                            stretched_why.join("; ")
                        ),
                    );
                }
            } else if stretched_at.is_none() {
                stretched_at = Some(pa);
                // "measured from 100 to 300 K, used at 315.75… K": the range, said once.
                stretched_why = hot
                    .iter()
                    .map(|x| x.split(", used at ").next().unwrap_or(x).to_string())
                    .collect();
            }
            for x in got
                .outside_measured
                .iter()
                .filter(|x| !x.contains(" used at "))
            {
                note(&mut said, x.clone());
            }
            got.optical_depth
        };
        let gas_tau: Vec<f64> = (0..nw)
            .map(|i| prep.gas.rayleigh_m2[i] * col + absorb[i])
            .collect();
        let gas_omega: Vec<f64> = (0..nw)
            .map(|i| {
                if gas_tau[i] > 0.0 {
                    prep.gas.rayleigh_m2[i] * col / gas_tau[i]
                } else {
                    1.0
                }
            })
            .collect();
        gas_here.push((
            (0..nw).map(|i| gas_tau[i] / path.max(1e-9)).collect(),
            gas_omega.clone(),
        ));
        // Particles: each deck's share of this layer (spread evenly in log
        // pressure between its top and base), merged.
        let mut tau = vec![0.0; nw];
        let mut scat = vec![0.0; nw];
        let mut gsum = vec![0.0; nw];
        let mut cover: f64 = 0.0;
        for d in &laid {
            let lo = pa.max(d.top_bar);
            let hi = pb.min(d.base_bar);
            if hi <= lo {
                continue;
            }
            let share = m::ln(hi / lo) / m::ln(d.base_bar / d.top_bar).max(1e-9);
            let mat: &Material = &book.materials[d.material];
            cover = cover.max(d.cover);
            for i in 0..nw {
                // Cover-weighted, so a part-covering deck counts its share.
                let t_i = d.tau * share * mat.extinction[i] * d.cover;
                tau[i] += t_i;
                scat[i] += t_i * mat.omega[i];
                gsum[i] += t_i * mat.omega[i] * mat.asymmetry[i];
            }
        }
        let particles = (cover > 0.0).then(|| Particles {
            tau: tau.iter().map(|x| x / cover).collect(),
            omega: (0..nw)
                .map(|i| if tau[i] > 0.0 { scat[i] / tau[i] } else { 1.0 })
                .collect(),
            asymmetry: {
                let (s, gs): (f64, f64) = (scat.iter().sum(), gsum.iter().sum());
                if s > 0.0 {
                    gs / s
                } else {
                    0.0
                }
            },
            cover,
        });
        layers.push(Layer {
            t_k: t,
            gas_tau,
            gas_omega,
            particles,
        });
    }

    // Light down the column: the star overhead, and the glow alone.
    let deep_t_k = t_at(bottom);
    let ground = over_ground.is_some().then_some(GROUND_SENDS_BACK);
    let lit = descent::solve(
        &layers,
        &Lighting {
            wavelengths_m: wl.clone(),
            star: star.clone(),
            mu0: 1.0,
            deep_t_k,
            ground,
        },
    )?;
    let dark = descent::solve(
        &layers,
        &Lighting {
            wavelengths_m: wl.clone(),
            star: vec![0.0; nw],
            mu0: 1.0,
            deep_t_k,
            ground,
        },
    )?;

    // The eye: responses, and sunlight at Earth to measure by.
    let resp: Vec<[f64; 3]> = wl
        .iter()
        .map(|l| sse_light::colour::response(&prep.eye, *l))
        .collect::<Result<_, _>>()?;
    let sun_shape = sigma * m::pow(t_sun, 4.0);
    let y_ref: f64 = wl
        .iter()
        .zip(&resp)
        .map(|(l, r)| r[1] * s_sun * pi * sse_light::planck(*l, t_sun) / sun_shape)
        .sum();
    let mx = prep.eye.xyz_to_linear_srgb;
    let rgb = |f: &[f64]| -> [f64; 3] {
        let mut xyz = [0.0; 3];
        for (v, r) in f.iter().zip(&resp) {
            for k in 0..3 {
                xyz[k] += v * r[k];
            }
        }
        [0, 1, 2]
            .map(|k| ((mx[k][0] * xyz[0] + mx[k][1] * xyz[1] + mx[k][2] * xyz[2]) / y_ref).max(0.0))
    };
    let lum =
        |f: &[f64]| -> f64 { f.iter().zip(&resp).map(|(v, r)| v * r[1]).sum::<f64>() / y_ref };
    let seen = |share: f64| -> Result<(f64, bool), String> {
        let v = sse_physics::run("sse.light.seen_in_the_dark", &[share])
            .map_err(|e| format!("sse.light.seen_in_the_dark: {e}"))?;
        Ok((v[0], v[1] > 0.5))
    };
    let ch: [usize; 3] = CHANNEL_NM.map(|nm| nearest(wl, nm));

    let mut levels = vec![];
    let mut day_seen = vec![];
    let mut glow_seen = vec![];
    for i in 0..cuts.len() {
        let pb = cuts[i];
        let t = t_at(pb);
        let sub = |a: &[f64], b: &[f64]| -> Vec<f64> {
            a.iter().zip(b).map(|(x, y)| (x - y).max(0.0)).collect()
        };
        let day_down: Vec<f64> = (0..nw)
            .map(|w| lit.direct[i][w] + lit.down[i][w] - dark.down[i][w])
            .collect();
        let day_up = sub(&lit.up[i], &dark.up[i]);
        let (day_lux, ds) = seen(lum(&day_down).max(lum(&day_up)))?;
        // The glow is seen once it outshines what is left of the daylight and
        // a settled eye can see it.
        let glow = lum(&dark.down[i]).max(lum(&dark.up[i]));
        let (_, gs) = seen(glow)?;
        let gs = gs && glow > lum(&day_down).max(lum(&day_up));
        day_seen.push(ds);
        glow_seen.push(gs);
        let k = i.min(layers.len() - 1);
        let (ext, om) = &gas_here[k];
        let black: Vec<f64> = wl.iter().map(|l| pi * sse_light::planck(*l, t)).collect();
        levels.push(Level {
            p_bar: pb,
            t_k: t,
            z_m: z[i],
            density_kg_m3: pb * BAR_PA * molecule / (k_b * t),
            sun_rgb: rgb(&lit.direct[i]),
            sky_rgb: rgb(&lit.down[i]),
            below_rgb: rgb(&lit.up[i]),
            glow_down_rgb: rgb(&dark.down[i]),
            glow_up_rgb: rgb(&dark.up[i]),
            gas_per_m: ch.map(|w| ext[w]),
            gas_albedo: ch.map(|w| om[w]),
            black_rgb: rgb(&black),
            eye_lux: day_lux,
        });
    }

    // Decks for drawing: heights and per-metre optics from the column.
    let z_at = |pb: f64| -> f64 {
        let j = cuts
            .iter()
            .position(|&x| (x / pb - 1.0).abs() < 1e-6)
            .unwrap_or(0);
        z[j]
    };
    let z_between = |pb: f64| -> f64 {
        let j = cuts.iter().rposition(|&x| x <= pb).unwrap_or(0);
        if j + 1 >= cuts.len() {
            return z[j];
        }
        let f = m::ln(pb / cuts[j]) / m::ln(cuts[j + 1] / cuts[j]);
        z[j] + f * (z[j + 1] - z[j])
    };
    // The air at a height of this column, for what falls through it.
    let air_at = |z_m: f64| -> (f64, f64) {
        let j = z.partition_point(|x| *x > z_m).clamp(1, z.len() - 1);
        let f = ((z[j - 1] - z_m) / (z[j - 1] - z[j]).max(1e-9)).clamp(0.0, 1.0);
        let p = cuts[j - 1] * m::pow(cuts[j] / cuts[j - 1], f);
        (t_at(p), p * BAR_PA)
    };
    let mixed = if over_ground.is_some() {
        vec![]
    } else {
        sse_weather::giants::layout(&block.giants, c).decks
    };
    let falls_from = |base_bar: f64, top_m: f64, base_m: f64| {
        // The deck the air's mix makes at this layer's foot: what is drawn there may go by another name (a haze on it).
        let near = |d: &&sse_weather::giants::Deck| {
            d.snow_kg_m2_s > 0.0 && m::ln(d.base_bar / base_bar).abs() < SAME_DECK
        };
        let deck = mixed.iter().find(near)?;
        let made_of = block
            .giants
            .condensables
            .iter()
            .find(|k| k.vapour.is_some() && k.gases == deck.gases)?;
        crate::falling::under_deck(
            sheet,
            &block.settings,
            c,
            deck,
            made_of,
            [top_m, base_m, *z.last()?],
            &air_at,
        )
    };
    let mut decks = vec![];
    for (d, (name, haze)) in laid.iter().zip(&deck_names) {
        let mat = &book.materials[d.material];
        let (tz, bz) = (z_at(d.top_bar.max(TOP_BAR)), z_at(d.base_bar.min(bottom)));
        let thick = (tz - bz).max(1.0);
        decks.push(DeckOut {
            condensate: name.clone(),
            base_bar: d.base_bar,
            top_bar: d.top_bar,
            base_z_m: bz,
            top_z_m: tz,
            cover: d.cover,
            optical_depth: d.tau,
            per_m: ch.map(|w| d.tau * mat.extinction[w] / thick),
            albedo: ch.map(|w| mat.omega[w]),
            asymmetry: ch.map(|w| mat.asymmetry[w]).iter().sum::<f64>() / 3.0,
            haze: *haze,
            falls: if *haze {
                None
            } else {
                falls_from(d.base_bar, tz, bz)
            },
        });
    }

    // Named levels.
    let mut named = vec![];
    let push = |named: &mut Vec<Named>, id: &str, label: String, pb: f64, why: String| {
        named.push(Named {
            id: id.into(),
            label,
            p_bar: pb,
            z_m: z_at(pb),
            why,
        });
    };
    push(
        &mut named,
        "top",
        "Top of the air".into(),
        TOP_BAR,
        "Where the column begins, far above every deck and haze the weather holds".into(),
    );
    for (d, (name, haze)) in laid.iter().zip(&deck_names) {
        if *haze {
            continue;
        }
        let name = name.trim_end_matches(" cloud");
        push(
            &mut named,
            "deck-top",
            format!("Top of the {name} cloud"),
            d.top_bar.max(TOP_BAR),
            format!(
                "Where the {name} cloud thins out going up: {:.2} bar",
                d.top_bar
            ),
        );
        push(
            &mut named,
            "deck-base",
            format!("Base of the {name} cloud"),
            d.base_bar.min(bottom),
            format!(
                "Where the {name} vapour first condenses going up the giant's own temperatures: {:.2} bar",
                d.base_bar
            ),
        );
    }
    for f in decks.iter().filter_map(|d| d.falls.as_ref()) {
        let (what, way) = (format!("{} {}", f.of, f.kind), &f.way);
        let mut mark = |id: &str, label: String, z_m: f64, why: String| {
            named.push(Named {
                id: id.into(),
                label,
                p_bar: air_at(z_m).1 / BAR_PA,
                z_m,
                why,
            });
        };
        // A third of the way down, where it is still thick: a stop to see it from.
        let foot = way.dries_m.or(way.rows.last().map(|r| r.height_m));
        if let Some(foot) = foot {
            let z_m = way.base_m - (way.base_m - foot) / 3.0;
            let a = way.at(z_m);
            let kind = if a.flake > 0.5 { "snow" } else { "rain" };
            mark(
                "falls",
                format!("In the {} {kind}", f.of),
                z_m,
                format!(
                    "What falls out of the cloud above, {:.1} mm wide and falling at {:.1} m/s",
                    a.width_m * 1000.0,
                    a.fall_m_s
                ),
            );
        }
        if let Some(z_m) = way.melts_m.filter(|z_m| *z_m < way.base_m) {
            mark(
                "melts",
                format!("The {what} melts"),
                z_m,
                format!(
                    "Flakes falling out of the cloud are half melted here: the air is {:.0} K",
                    air_at(z_m).0
                ),
            );
        }
        if let Some(z_m) = way.dries_m {
            mark(
                "dries-up",
                format!("The {what} dries up"),
                z_m,
                format!(
                    "The last of what falls out of the cloud, {:.1} km under it, turns back to vapour in warmer air that is not full of it",
                    (way.base_m - z_m) / 1000.0
                ),
            );
        }
    }
    let warm = sse_core::sheet::T0C + WARM_C;
    if t_at(TOP_BAR) < warm && t_at(bottom) >= warm {
        // Where the air passes it, by halving in log pressure.
        let (mut lo, mut hi) = (TOP_BAR, bottom);
        for _ in 0..60 {
            let mid = m::sqrt(lo * hi);
            if t_at(mid) < warm {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        let pb = m::sqrt(lo * hi);
        named.push(Named {
            id: "warm-20c".into(),
            label: format!("Air at {WARM_C:.0} °C"),
            p_bar: pb,
            z_m: z_between(pb),
            why: format!(
                "The air passes {WARM_C:.0} °C here, the warmth of Earth's surface, at {pb:.1} bar"
            ),
        });
    }
    if let Some(i) = day_seen.iter().rposition(|s| *s) {
        if i + 1 < cuts.len() {
            push(
                &mut named,
                "last-light",
                "Last light".into(),
                cuts[i + 1],
                format!(
                    "Below here the noon daylight that reaches the eye is less than a settled eye can tell from dark ({:.1e} lux at {:.0} bar)",
                    levels[i + 1].eye_lux,
                    cuts[i + 1]
                ),
            );
        }
    }
    if let Some(i) = glow_seen.iter().position(|s| *s) {
        push(
            &mut named,
            "first-glow",
            "First glow".into(),
            cuts[i],
            format!(
                "The air's own heat ({:.0} K) gives off more light than is left of the daylight, enough for a settled eye to see by",
                levels[i].t_k
            ),
        );
    } else {
        note(&mut said, "The air never glows enough to see by above where the column ends: its gases absorb too little visible light to send any out (Kirchhoff); hydrogen's pair absorption is not on the data sheet yet".into());
    }
    if let Some(pb) = stretched_at {
        push(
            &mut named,
            "measured-ends",
            "Measured data ends".into(),
            pb,
            format!("Below here the air is hotter than these were measured at, and they are used as measured: {}", stretched_why.join("; ")),
        );
    }
    if over_ground.is_some() {
        note(&mut said, "The ground under the air is taken as dry basalt, sending back a tenth of the light that reaches it (fudge register)".into());
    }
    let ends_why = if over_ground.is_some() {
        format!("The ground: the air's whole {bottom:.3} bar lies over it")
    } else {
        format!(
        "The column is worked out to {bottom:.0} bar: decks are searched for only above it, and the air is taken as an ideal gas on its dry adiabat; going deeper needs a real equation of state for dense hydrogen"
    )
    };
    push(
        &mut named,
        if over_ground.is_some() {
            "ground"
        } else {
            "checked-ends"
        },
        if over_ground.is_some() {
            "The ground"
        } else {
            "Checked physics ends"
        }
        .into(),
        bottom,
        ends_why.clone(),
    );
    named.order_by(|a, b| a.p_bar.total_cmp(&b.p_bar));
    let star_rgb = rgb(&star);
    note(&mut said, "The light is worked out for the star overhead; the view dims and slants it for the star's height (fudge register)".into());
    Ok(FromHere {
        lat_deg: lat,
        lon_deg: lon,
        day: date.day,
        star_rgb,
        star_t_k: prep.t_light_k,
        levels,
        decks,
        named,
        ends_bar: bottom,
        ends_why,
        stretched_bar: stretched_at,
        stretched_why,
        said,
    })
}
