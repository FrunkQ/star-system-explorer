//! B3a (star census B3; new-physics demo ND1, the white dwarf half): what a
//! white dwarf holds where its light leaves, at any date of its cooling.
//! Facts only; no colour is worked out here (that is the Orac showcase's
//! job, ND2 onward, from these facts).
//!
//! - **Hydrogen layer.** A star that leaves the giant branch in the usual way
//!   keeps the most hydrogen residual burning allows
//!   (`sse.remnant.hydrogen_layer`). The phase of its last thermal pulse when
//!   it leaves is drawn from the seed (stream `time.wd.last_pulse.v1`, keyed by
//!   the star's address); leaving late in the cycle (a share
//!   `late_pulse_share`) means a final helium flash on the way down that burns
//!   or dilutes the hydrogen, the later the more, down to `thinnest_log_q`
//!   (Iben 1984; Herwig et al. 1999). That one draw is the cause of the
//!   hydrogen-poor fifth of white dwarfs.
//! - **Which gas is on top.** Hydrogen floats on helium. A layer shows on top
//!   unless it is thinner than what the star's own stirring has reached by its
//!   temperature: diluted by the helium convection zone near 20000 to 30000 K,
//!   mixed into the deepening convection below about 12000 K, or, very hot,
//!   still floating up out of a helium envelope (`surface_needs_log_q`, a
//!   cited table; Rolland, Bergeron and Fontaine 2018; Bédard et al. 2022).
//!   The table falls as the star cools below `stirring_starts_k`, so a layer
//!   once mixed stays mixed.
//! - **Metals.** A belt scattered inward from `pollution_delay_myr` after the
//!   nebula (the time settings' own date for the pollution event) rains rubble
//!   at `sse.remnant.debris_supply`, taken as CI chondrite; each element's
//!   steady share is its rate times its sinking time over the mixed mass
//!   (`sse.remnant.settled_trace`; Koester 2009), both read from a cited table
//!   by surface gas and temperature (`retention_hydrogen`, `retention_helium`).
//! - **Carbon.** A helium surface cooler than 12000 K dredges carbon from the
//!   core (`sse.remnant.carbon_dredge`).
//! - **Where the light leaves.** Pressure and density at optical depth 2/3
//!   (`sse.remnant.photosphere`) with a mean opacity read from a cited table
//!   by surface gas and temperature.
//! - **Class.** Read off these facts by `spectral::white_dwarf_class`; a label,
//!   never fed back.
//!
//! The tables are a published-table fallback: they sit in the fudge register
//! with what would replace them (model atmosphere and envelope grids). The
//! retention tables are copied from Koester 2009; every other figure was
//! written from memory and is unverified.

use serde::{Deserialize, Serialize};
use sse_atoms::remnant as rb;
use sse_core::draw::{Draws, Seed, Stream};
use sse_core::math as m;
use sse_core::quantity::consts::{G, GM_EARTH, GM_SUN, JULIAN_YEAR};
use sse_core::Address;
use sse_formation::hurley::Fits;
use sse_formation::lifeline::{LifeLine, Phase};
use sse_formation::spectral::{white_dwarf_class, WhiteDwarfSurface};
use std::collections::BTreeMap;

const M_SUN: f64 = GM_SUN / G;
const M_EARTH: f64 = GM_EARTH / G;
const MYR: f64 = 1e6 * JULIAN_YEAR;
/// The stream the last thermal pulse's phase is drawn from.
pub const PULSE_STREAM: &str = "time.wd.last_pulse.v1";
/// Most ages one read may ask for.
pub const MAX_AGES: usize = 64;

/// One table row: (surface temperature K, log10 value).
pub type Row = (f64, f64);
/// One retention row: (surface temperature K, log10 mixed mass over the
/// star's, log10 sinking time in years).
pub type RetentionRow = (f64, f64, f64);

/// Pack settings (`provides.other.time.white_dwarf`). The shipped values
/// are this struct's default; `shipped_pack_matches_the_defaults` holds the
/// two together.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct WhiteDwarfSettings {
    /// Share of the thermal pulse cycle late enough that leaving the giant
    /// branch in it brings a final helium flash on the way down.
    pub late_pulse_share: f64,
    /// log10 of the hydrogen share the latest such flash leaves.
    pub thinnest_log_q: f64,
    /// Below this the star's own convection stirs its surface layers (the
    /// table falls from here as the star cools); above it hydrogen floats up.
    pub stirring_starts_k: f64,
    /// log10 of the thinnest hydrogen layer (share of the star's mass) that
    /// shows on top at a temperature, hottest first.
    pub surface_needs_log_q: Vec<Row>,
    /// Mean opacity at the photosphere, log10 m2/kg, hottest first.
    pub opacity_hydrogen: Vec<Row>,
    pub opacity_helium: Vec<Row>,
    /// The mixed layer and an element's sinking time, hottest first.
    pub retention_hydrogen: Vec<RetentionRow>,
    pub retention_helium: Vec<RetentionRow>,
    /// log10 of calcium per atom of the surface gas above which its lines
    /// show, on hydrogen and on helium.
    pub calcium_seen_log: [f64; 2],
    /// log10 of carbon per helium atom above which carbon shows.
    pub carbon_seen_log: f64,
    pub sources: BTreeMap<String, String>,
}

impl Default for WhiteDwarfSettings {
    // Koester's calcium time at 8000 K is 3.14 in the log; it is not pi.
    #[allow(clippy::approx_constant)]
    fn default() -> Self {
        let src = |k: &str, v: &str| (k.to_string(), v.to_string());
        WhiteDwarfSettings {
            late_pulse_share: 0.2,
            thinnest_log_q: -17.0,
            stirring_starts_k: 30000.0,
            surface_needs_log_q: vec![
                (120000.0, -8.0),
                (80000.0, -13.0),
                (60000.0, -15.0),
                (40000.0, -16.5),
                (30000.0, -16.5),
                (25000.0, -15.5),
                (20000.0, -14.5),
                (15000.0, -14.2),
                (12000.0, -13.5),
                (10000.0, -11.8),
                (8000.0, -10.5),
                (6000.0, -9.5),
                (5000.0, -9.0),
                (4000.0, -8.6),
            ],
            opacity_hydrogen: vec![
                (25000.0, -0.5),
                (15000.0, 0.0),
                (10000.0, -0.3),
                (8000.0, -1.3),
                (6000.0, -2.3),
                (5000.0, -2.7),
                (4000.0, -3.0),
            ],
            opacity_helium: vec![
                (25000.0, -1.0),
                (20000.0, -1.3),
                (15000.0, -2.3),
                (12000.0, -3.3),
                (10000.0, -4.0),
                (8000.0, -4.5),
                (6000.0, -5.3),
                (5000.0, -5.7),
                (4000.0, -6.0),
            ],
            retention_hydrogen: vec![
                (25000.0, -15.584, -1.6),
                (24000.0, -15.607, -1.63),
                (23000.0, -15.632, -1.65),
                (22000.0, -15.658, -1.67),
                (21000.0, -15.687, -1.69),
                (20000.0, -15.719, -1.72),
                (19000.0, -15.754, -1.74),
                (18000.0, -15.794, -1.77),
                (17000.0, -15.839, -1.8),
                (16000.0, -15.891, -1.84),
                (15000.0, -15.949, -1.89),
                (14000.0, -16.009, -1.93),
                (13000.0, -16.07, -1.99),
                (12500.0, -15.555, -1.61),
                (12000.0, -14.229, -0.64),
                (11900.0, -13.996, -0.47),
                (11800.0, -13.806, -0.33),
                (11700.0, -13.544, -0.14),
                (11600.0, -13.301, 0.03),
                (11500.0, -13.058, 0.22),
                (11400.0, -12.819, 0.39),
                (11300.0, -12.587, 0.58),
                (11200.0, -12.364, 0.75),
                (11100.0, -12.151, 0.92),
                (11000.0, -11.945, 1.07),
                (10500.0, -11.04, 1.72),
                (10000.0, -10.328, 2.22),
                (9000.0, -9.429, 2.82),
                (8000.0, -8.876, 3.14),
                (7000.0, -8.376, 3.49),
                (6000.0, -7.564, 4.15),
            ],
            retention_helium: vec![
                (25000.0, -11.911, 1.57),
                (24000.0, -11.746, 1.75),
                (23000.0, -11.581, 1.89),
                (22000.0, -11.368, 2.03),
                (21000.0, -10.046, 2.96),
                (20000.0, -8.657, 3.78),
                (19000.0, -7.572, 4.43),
                (18000.0, -6.884, 4.83),
                (17000.0, -6.413, 5.11),
                (16000.0, -6.059, 5.33),
                (15000.0, -5.78, 5.53),
                (14000.0, -5.545, 5.72),
                (13000.0, -5.332, 5.88),
                (12000.0, -5.132, 6.05),
                (11000.0, -4.954, 6.18),
                (10000.0, -4.833, 6.27),
                (9000.0, -4.789, 6.32),
                (8000.0, -4.76, 6.41),
                (7000.0, -4.754, 6.53),
                (6000.0, -4.84, 6.56),
            ],
            calcium_seen_log: [-8.0, -11.0],
            carbon_seen_log: -7.5,
            sources: BTreeMap::from([
                src("late_pulse_share", "Iben 1984 (ApJ 277, 333); Blöcker 2001 (Ap&SS 275, 1): about a fifth of stars leave the giant branch late enough in the pulse cycle for a final flash (born-again stars, PG 1159 stars); the hydrogen-poor fifth of hot white dwarfs (Bédard et al. 2020). Unverified"),
                src("thinnest_log_q", "Herwig et al. 1999 (A&A 349, L5); Bédard et al. 2023 (MNRAS 518, 3237): a very late pulse leaves at most traces of hydrogen, down to about 1e-17 of the star diluted in its envelope. Unverified"),
                src("surface_needs_log_q", "Rolland, Bergeron and Fontaine 2018 (ApJ 857, 56) and Bédard et al. 2022 (ApJ 930, 8): float-up of residual hydrogen from 100000 to 40000 K, convective dilution between 30000 and 18000 K, convective mixing from 12000 K down to about 5000 K for layers up to about 1e-9 of the star. Points read from their figures from memory; a published-table fallback. Unverified"),
                src("opacity", "order-of-magnitude Rosseland means at a white dwarf's photosphere (hydrogen: bound-free and H-minus; helium: He-minus free-free, far lower when cool), written from memory and not yet compared with the photospheric densities of model atmospheres (Bergeron, Saumon and Wesemael 1995, ApJ 443, 764; Kowalski and Saumon 2006, ApJ 651, L137). A stand-in for model atmospheres. Unverified"),
                src("retention", "Koester 2009 (A&A 498, 517, doi:10.1051/0004-6361/200811468, arXiv:0903.1499), surface gravity log g = 8: the mixed mass and calcium's sinking time by surface gas and temperature, copied from the paper's tables. Hydrogen: tables 2 and 5 up to 13000 K (the deeper convection the paper calls more realistic), tables 1 and 4 above, where it says the two sets are identical; the 9500 K row is left out. Helium: tables 3 and 6. The tables run from 25000 to 6000 K; hotter and cooler stars hold the end rows. One sinking time stands for every element. Read in full 24 Dec 2026"),
                src("calcium_seen_log", "Zuckerman et al. 2003 (ApJ 596, 477) and 2010 (ApJ 722, 725): calcium shows on hydrogen above about log Ca/H -8 near 10000 K, on cool helium down to about log Ca/He -11. Unverified"),
                src("carbon_seen_log", "Dufour, Bergeron and Fontaine 2005 (ApJ 627, 404): Swan bands show above about log C/He -7.5 in cool helium atmospheres. Unverified"),
            ]),
        }
    }
}

impl WhiteDwarfSettings {
    pub fn is_default(&self) -> bool {
        *self == Self::default()
    }
}

/// A belt that feeds the white dwarf.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct BeltIn {
    /// Earth masses.
    pub mass_me: f64,
    /// Age from the star's birth at which the scattering starts, Myr; the
    /// pollution event's date (the nebula plus `pollution_delay_myr`) when left out.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub onset_myr: Option<f64>,
}

/// What to read.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
pub struct WhiteDwarfIn {
    /// The star's mass at birth, solar.
    pub mass_msun: f64,
    /// Metal mass fraction (measured scale).
    pub z: f64,
    /// Ages from the star's birth, Myr.
    pub ages_myr: Vec<f64>,
    /// The star's address: what its draws are keyed by.
    pub address: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub belt: Option<BeltIn>,
}

/// One trace in the surface layer.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct Trace {
    pub element: String,
    /// Share by mass of the surface layer.
    pub mass_fraction: f64,
    /// log10 atoms per atom of the gas on top.
    pub log_per_atom: f64,
    /// Where it comes from: "rubble", "core" (carbon dredged up), "envelope"
    /// (hydrogen mixed into helium).
    pub from: &'static str,
}

/// The surface at one age.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct WhiteDwarfRow {
    pub age_myr: f64,
    /// Time since the white dwarf was born, Myr.
    pub cooling_myr: f64,
    pub teff_k: f64,
    /// log10 of surface gravity in cm s-2 (the white dwarf convention).
    pub log_g: f64,
    /// "hydrogen" or "helium".
    pub on_top: &'static str,
    /// The gases by share of mass (hydrogen and helium; traces apart).
    pub gases: BTreeMap<&'static str, f64>,
    pub traces: Vec<Trace>,
    /// Pressure (Pa) and density (kg/m3) where the light leaves.
    pub photosphere_pa: f64,
    pub photosphere_kg_m3: f64,
    /// Rubble arriving now, kg/s.
    pub rubble_kg_s: f64,
    /// The class read off these facts, and why.
    pub class: String,
    pub class_why: String,
}

/// The whole read.
#[derive(Clone, PartialEq, Debug, Serialize)]
pub struct WhiteDwarfRead {
    pub address: String,
    pub initial_mass_msun: f64,
    pub mass_msun: f64,
    /// Age from birth at which the white dwarf is born, Myr.
    pub born_myr: f64,
    /// "usual" or "late pulse".
    pub lineage: &'static str,
    /// The drawn phase of the last thermal pulse when it left (0 to 1).
    pub pulse_phase: f64,
    /// log10 of the hydrogen layer's share of the star's mass.
    pub hydrogen_log_q: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rubble_onset_myr: Option<f64>,
    pub rows: Vec<WhiteDwarfRow>,
    pub notes: Vec<String>,
    pub blocks: Vec<&'static str>,
}

/// One block in force (`sse_physics::run`), so an edit to it reaches this read.
fn block(id: &str, inputs: &[f64]) -> Result<Vec<f64>, String> {
    sse_physics::run(id, inputs)
}

/// Linear in temperature between rows (hottest first), held at the ends.
fn lerp(rows: &[Row], t: f64) -> f64 {
    let n = rows.len();
    if n == 0 {
        return 0.0;
    }
    if t >= rows[0].0 {
        return rows[0].1;
    }
    for w in rows.windows(2) {
        let ((t0, v0), (t1, v1)) = (w[0], w[1]);
        if t >= t1 {
            return v1 + (v0 - v1) * (t - t1) / (t0 - t1);
        }
    }
    rows[n - 1].1
}

pub(crate) fn retention(rows: &[RetentionRow], t: f64) -> (f64, f64) {
    let a: Vec<Row> = rows.iter().map(|r| (r.0, r.1)).collect();
    let b: Vec<Row> = rows.iter().map(|r| (r.0, r.2)).collect();
    (lerp(&a, t), lerp(&b, t))
}

/// Read a white dwarf's surface at its ages.
pub fn read(
    input: &WhiteDwarfIn,
    seed: &Seed,
    pollution_delay_myr: f64,
    s: &WhiteDwarfSettings,
) -> Result<WhiteDwarfRead, String> {
    if input.ages_myr.is_empty() || input.ages_myr.len() > MAX_AGES {
        return Err(format!("ask for 1 to {MAX_AGES} ages"));
    }
    if input.ages_myr.iter().any(|a| !a.is_finite()) {
        return Err("every age must be a number".into());
    }
    let fits = Fits::new(input.z);
    let line = LifeLine::new(&fits, input.mass_msun).map_err(|e| e.0)?;
    if line.remnant != Phase::WhiteDwarf {
        return Err(format!(
            "a star of {} solar masses ends as a {}, not a white dwarf",
            input.mass_msun,
            line.remnant.label()
        ));
    }
    let at: Address = input
        .address
        .parse()
        .map_err(|e| format!("address: {e:?}"))?;
    let draws = Draws::new(
        *seed,
        at,
        Stream::new(PULSE_STREAM).expect("a valid stream"),
    );
    let phase = draws.unit(0);
    let mwd = line.remnant_mass * M_SUN;
    let thick = m::log10(block("sse.remnant.hydrogen_layer", &[mwd])?[0] / mwd);
    let late = phase > 1.0 - s.late_pulse_share;
    let log_q = if late {
        let depth = (phase - (1.0 - s.late_pulse_share)) / s.late_pulse_share;
        thick + depth * (s.thinnest_log_q - thick)
    } else {
        thick
    };
    let onset = input
        .belt
        .as_ref()
        .map(|b| b.onset_myr.unwrap_or(line.t_end + pollution_delay_myr));
    let mut rows = Vec::with_capacity(input.ages_myr.len());
    for &age in &input.ages_myr {
        if age < line.t_end {
            return Err(format!(
                "at {age} Myr the star is not yet a white dwarf (it becomes one at {:.1} Myr)",
                line.t_end
            ));
        }
        let st = line.state_at(&fits, age);
        let t = st.teff;
        let r = st.radius * sse_core::quantity::consts::R_SUN;
        let g = G * mwd / (r * r);
        let needs = if t > s.stirring_starts_k {
            lerp(&s.surface_needs_log_q, t)
        } else {
            // Below the stirring's start the need only grows as the star
            // cools: the deepest the convection has reached so far.
            let cooler: Vec<Row> = s
                .surface_needs_log_q
                .iter()
                .copied()
                .filter(|r| r.0 <= s.stirring_starts_k)
                .collect();
            lerp(&cooler, t)
        };
        let hydrogen = log_q >= needs;
        let (gas, ret, opacity, ca_seen) = if hydrogen {
            (
                "h",
                &s.retention_hydrogen,
                &s.opacity_hydrogen,
                s.calcium_seen_log[0],
            )
        } else {
            (
                "he",
                &s.retention_helium,
                &s.opacity_helium,
                s.calcium_seen_log[1],
            )
        };
        let a_gas = rb::gas_weight(gas).expect("a surface gas");
        let (log_qc, log_tau_yr) = retention(ret, t);
        let mixed = mwd * m::exp(m::ln(10.0) * log_qc);
        let tau = m::exp(m::ln(10.0) * log_tau_yr) * JULIAN_YEAR;
        let rubble = match (&input.belt, onset) {
            (Some(b), Some(on)) => block(
                "sse.remnant.debris_supply",
                &[b.mass_me * M_EARTH, (age - on) * MYR],
            )?[0],
            _ => 0.0,
        };
        let mut traces = vec![];
        let mut taken = 0.0;
        let per_atom = |x: f64, a: f64| m::log10((x / a) / (1.0 / a_gas)).max(-99.0);
        if rubble > 0.0 {
            for (el, share, a) in rb::debris_elements() {
                let x = block("sse.remnant.settled_trace", &[rubble * share, tau, mixed])?[0];
                if x > 0.0 {
                    taken += x;
                    traces.push(Trace {
                        element: el.into(),
                        mass_fraction: x,
                        log_per_atom: per_atom(x, a),
                        from: "rubble",
                    });
                }
            }
        }
        let mut carbon_seen = false;
        if !hydrogen {
            let c = block("sse.remnant.carbon_dredge", &[t])?[0];
            if c > 0.0 {
                let x = c * rb::CARBON_WEIGHT / a_gas;
                taken += x;
                let lp = m::log10(c);
                carbon_seen = lp >= s.carbon_seen_log;
                traces.push(Trace {
                    element: "c".into(),
                    mass_fraction: x,
                    log_per_atom: lp,
                    from: "core",
                });
            }
            let xh = (m::exp(m::ln(10.0) * log_q) * mwd / mixed).min(1.0);
            if xh > 0.0 && log_q > -90.0 {
                let a_h = rb::gas_weight("h").expect("hydrogen");
                taken += xh;
                traces.push(Trace {
                    element: "h".into(),
                    mass_fraction: xh,
                    log_per_atom: per_atom(xh, a_h),
                    from: "envelope",
                });
            }
        }
        let metals_seen = traces
            .iter()
            .any(|x| x.element == "ca" && x.log_per_atom >= ca_seen);
        let mut gases = BTreeMap::new();
        gases.insert(if hydrogen { "h" } else { "he" }, (1.0 - taken).max(0.0));
        let kappa = m::exp(m::ln(10.0) * lerp(opacity, t));
        let ph = block(
            "sse.remnant.photosphere",
            &[g, kappa, t, rb::particle_mass(a_gas)],
        )?;
        let (p, rho) = (ph[0], ph[1]);
        let cls = white_dwarf_class(
            t,
            &WhiteDwarfSurface {
                hydrogen_on_top: hydrogen,
                metals_seen,
                carbon_seen,
            },
        );
        rows.push(WhiteDwarfRow {
            age_myr: age,
            cooling_myr: age - line.t_end,
            teff_k: t,
            log_g: m::log10(g * 100.0),
            on_top: if hydrogen { "hydrogen" } else { "helium" },
            gases,
            traces,
            photosphere_pa: p,
            photosphere_kg_m3: rho,
            rubble_kg_s: rubble,
            class: cls.code,
            class_why: cls.why,
        });
    }
    Ok(WhiteDwarfRead {
        address: input.address.clone(),
        initial_mass_msun: input.mass_msun,
        mass_msun: line.remnant_mass,
        born_myr: line.t_end,
        lineage: if late { "late pulse" } else { "usual" },
        pulse_phase: phase,
        hydrogen_log_q: log_q,
        rubble_onset_myr: onset,
        rows,
        notes: notes(),
        blocks: vec![
            "sse.remnant.hydrogen_layer",
            "sse.remnant.debris_supply",
            "sse.remnant.settled_trace",
            "sse.remnant.carbon_dredge",
            "sse.remnant.photosphere",
        ],
    })
}

fn notes() -> Vec<String> {
    vec![
        "facts only: no colour is worked out from them yet (the Orac showcase, new-physics demo ND2 onward)".into(),
        "the rubble is taken as CI chondrite, and one sinking time (calcium's) stands for every element".into(),
        "the mixing, opacity and retention tables are a published-table fallback for model atmosphere and envelope grids (fudge register F-WD1 and F-WD2)".into(),
        "the photosphere's density is an ideal gas's; cool helium atmospheres are dense enough that this fails".into(),
        "cooling is Mestel's law with the core's own ions (helium, carbon-oxygen or oxygen-neon); no crystallisation, phase separation or Debye cooling yet (F-S37)".into(),
        "the mixed mass and sinking time are Koester 2009's own tables, for a star of ordinary surface gravity (log g 8) between 6000 and 25000 K; a cooler or hotter one keeps the nearest row".into(),
    ]
}
