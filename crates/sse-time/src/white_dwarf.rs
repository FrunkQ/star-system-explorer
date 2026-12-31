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
//!   temperature: very hot, still floating up out of a helium envelope;
//!   near 20600 K, a thin layer diluted by the helium convection zone; below
//!   about 8400 K, a thick one mixed into the deepening convection
//!   (`surface_needs_log_q`, a table read from Rolland, Bergeron and Fontaine
//!   2018 and Bédard, Bergeron and Brassard 2023; fudge F-WD1).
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
use sse_core::order::Order as _;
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
/// star's, log10 sinking time in years of each of `sinking_elements`).
pub type RetentionRow = (f64, f64, Vec<f64>);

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
    /// What gives a helium surface its free electrons: each element, the
    /// energy to free its outermost electron (eV), and the statistical weight
    /// of its ion over its atom's.
    pub electron_givers: Vec<(String, f64, f64)>,
    /// The densest a helium surface gets where the light leaves, kg/m3:
    /// packed tighter than this, helium itself gives electrons up.
    pub densest_helium_kg_m3: f64,
    /// The elements the retention tables time, in their columns' order. One
    /// that falls in without a column is read between its neighbours by
    /// atomic weight.
    pub sinking_elements: Vec<String>,
    /// The mixed layer and each element's sinking time, hottest first.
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
                (103200.0, -5.0),
                (75200.0, -7.0),
                (53650.0, -8.5),
                (36350.0, -10.0),
                (20600.0, -10.0),
                (20500.0, -8.5),
                (8360.0, -8.5),
                (7980.0, -8.28),
                (6910.0, -7.78),
                (5000.0, -6.0),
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
            electron_givers: [
                ("h", 13.598, 0.5),
                ("he", 24.587, 2.0),
                ("c", 11.260, 0.667),
                ("o", 13.618, 0.444),
                ("na", 5.139, 0.5),
                ("mg", 7.646, 2.0),
                ("si", 8.152, 0.667),
                ("ca", 6.113, 2.0),
                ("fe", 7.902, 1.2),
            ]
            .map(|(e, ev, w)| (e.into(), ev, w))
            .to_vec(),
            densest_helium_kg_m3: 1000.0,
            sinking_elements: ["c", "na", "mg", "si", "ca", "fe"]
                .map(String::from)
                .to_vec(),
            retention_hydrogen: vec![
                (25000.0, -15.584, vec![-1.06, -1.67, -1.47, -1.24, -1.6, -1.57]),
                (24000.0, -15.607, vec![-1.09, -1.7, -1.48, -1.27, -1.63, -1.59]),
                (23000.0, -15.632, vec![-1.12, -1.74, -1.5, -1.31, -1.65, -1.61]),
                (22000.0, -15.658, vec![-1.15, -1.77, -1.51, -1.34, -1.67, -1.64]),
                (21000.0, -15.687, vec![-1.18, -1.8, -1.53, -1.38, -1.69, -1.66]),
                (20000.0, -15.719, vec![-1.21, -1.83, -1.55, -1.43, -1.72, -1.68]),
                (19000.0, -15.754, vec![-1.24, -1.86, -1.57, -1.48, -1.74, -1.71]),
                (18000.0, -15.794, vec![-1.28, -1.9, -1.59, -1.53, -1.77, -1.77]),
                (17000.0, -15.839, vec![-1.32, -1.94, -1.62, -1.58, -1.8, -1.83]),
                (16000.0, -15.891, vec![-1.36, -1.98, -1.65, -1.64, -1.84, -1.9]),
                (15000.0, -15.949, vec![-1.48, -2.03, -1.69, -1.7, -1.89, -1.97]),
                (14000.0, -16.009, vec![-1.61, -2.08, -1.73, -1.76, -1.93, -2.04]),
                (13000.0, -16.07, vec![-1.73, -2.14, -1.79, -1.83, -1.99, -2.12]),
                (12500.0, -15.555, vec![-1.15, -1.74, -1.42, -1.41, -1.61, -1.68]),
                (12000.0, -14.229, vec![-0.08, -0.66, -0.5, -0.26, -0.64, -0.62]),
                (11900.0, -13.996, vec![0.1, -0.46, -0.34, -0.07, -0.47, -0.45]),
                (11800.0, -13.806, vec![0.25, -0.3, -0.21, 0.06, -0.33, -0.31]),
                (11700.0, -13.544, vec![0.45, -0.1, -0.03, 0.23, -0.14, -0.13]),
                (11600.0, -13.301, vec![0.64, 0.07, 0.12, 0.38, 0.03, 0.04]),
                (11500.0, -13.058, vec![0.82, 0.25, 0.29, 0.54, 0.22, 0.22]),
                (11400.0, -12.819, vec![1.0, 0.43, 0.45, 0.69, 0.39, 0.38]),
                (11300.0, -12.587, vec![1.19, 0.61, 0.61, 0.84, 0.58, 0.54]),
                (11200.0, -12.364, vec![1.37, 0.79, 0.77, 0.98, 0.75, 0.7]),
                (11100.0, -12.151, vec![1.51, 0.95, 0.91, 1.11, 0.92, 0.85]),
                (11000.0, -11.945, vec![1.64, 1.12, 1.05, 1.24, 1.07, 0.99]),
                (10500.0, -11.04, vec![2.19, 1.78, 1.68, 1.81, 1.72, 1.62]),
                (10000.0, -10.328, vec![2.65, 2.3, 2.2, 2.27, 2.22, 2.11]),
                (9000.0, -9.429, vec![3.22, 2.91, 2.81, 2.85, 2.82, 2.7]),
                (8000.0, -8.876, vec![3.57, 3.25, 3.16, 3.2, 3.14, 3.03]),
                (7000.0, -8.376, vec![3.91, 3.64, 3.58, 3.55, 3.49, 3.37]),
                (6000.0, -7.564, vec![4.5, 4.34, 4.29, 4.21, 4.15, 4.01]),
            ],
            retention_helium: vec![
                (25000.0, -11.911, vec![1.9, 1.66, 1.57, 1.42, 1.57, 1.37]),
                (24000.0, -11.746, vec![2.07, 1.85, 1.75, 1.6, 1.75, 1.53]),
                (23000.0, -11.581, vec![2.21, 2.0, 1.9, 1.74, 1.89, 1.67]),
                (22000.0, -11.368, vec![2.36, 2.15, 2.05, 1.89, 2.03, 1.82]),
                (21000.0, -10.046, vec![3.22, 3.12, 3.0, 2.86, 2.96, 2.68]),
                (20000.0, -8.657, vec![4.06, 3.99, 3.91, 3.77, 3.78, 3.56]),
                (19000.0, -7.572, vec![4.73, 4.62, 4.56, 4.44, 4.43, 4.22]),
                (18000.0, -6.884, vec![5.26, 5.05, 4.99, 4.89, 4.83, 4.64]),
                (17000.0, -6.413, vec![5.51, 5.35, 5.32, 5.23, 5.11, 4.98]),
                (16000.0, -6.059, vec![5.68, 5.54, 5.54, 5.49, 5.33, 5.24]),
                (15000.0, -5.78, vec![5.84, 5.72, 5.71, 5.71, 5.53, 5.46]),
                (14000.0, -5.545, vec![5.96, 5.88, 5.85, 5.85, 5.72, 5.64]),
                (13000.0, -5.332, vec![6.06, 6.01, 5.98, 5.96, 5.88, 5.8]),
                (12000.0, -5.132, vec![6.17, 6.13, 6.13, 6.09, 6.05, 5.94]),
                (11000.0, -4.954, vec![6.25, 6.21, 6.22, 6.2, 6.18, 6.06]),
                (10000.0, -4.833, vec![6.31, 6.28, 6.28, 6.29, 6.27, 6.15]),
                (9000.0, -4.789, vec![6.34, 6.32, 6.32, 6.32, 6.32, 6.22]),
                (8000.0, -4.76, vec![6.4, 6.4, 6.41, 6.4, 6.41, 6.33]),
                (7000.0, -4.754, vec![6.48, 6.52, 6.54, 6.52, 6.53, 6.49]),
                (6000.0, -4.84, vec![6.5, 6.57, 6.55, 6.59, 6.56, 6.56]),
            ],
            calcium_seen_log: [-8.0, -11.0],
            carbon_seen_log: -7.5,
            sources: BTreeMap::from([
                src("late_pulse_share", "Iben 1984 (ApJ 277, 333); Blöcker 2001 (Ap&SS 275, 1): about a fifth of stars leave the giant branch late enough in the pulse cycle for a final flash (born-again stars, PG 1159 stars); the hydrogen-poor fifth of hot white dwarfs (Bédard et al. 2020). Unverified"),
                src("thinnest_log_q", "A very late pulse leaves only traces of hydrogen (Herwig et al. 1999, A&A 349, L5), and a white dwarf that always shows helium keeps less than 1e-10 to 1e-11 of its mass (Bédard, Bergeron and Brassard 2023, arXiv:2302.05424, section 4.1). How far below is not known: 1e-17 is a stand-in (fudge F-WD1)"),
                src("surface_needs_log_q", "All the hydrogen left in the star, as a share of its mass, needed for hydrogen to show on top. Above 30000 K, hydrogen still floating up: the change to a hydrogen surface comes at 68000 to 82400 K, 47200 to 60100 K and 31400 to 41300 K (strong and weak wind, the middle taken) with 1e-7, 3e-9 and 1e-10 left, about 7000 K hotter for each half power of ten more, and never with less (Bédard, Bergeron and Brassard 2023, arXiv:2302.05424, sections 3.1 and 4.1). With 3e-9 or less only a layer thinner than 1e-14 of the Sun reaches the top, and helium's convection dilutes that by about 20600 K; a thicker one is mixed in when the two convection zones meet, between 8360 K and 5000 K, where hydrogen's reaches its deepest, 1e-6 (Rolland, Bergeron and Fontaine 2018, ApJ 857, 56, doi:10.3847/1538-4357/aab713, table 3 and section 4.3, read between its two convection strengths at the strength Bédard uses)"),
                src("opacity_hydrogen", "order-of-magnitude Rosseland means at a hydrogen white dwarf's photosphere (bound-free and H-minus), written from memory and not yet compared with model atmospheres (Bergeron, Saumon and Wesemael 1995, ApJ 443, 764). A stand-in. Unverified"),
                src("electron_givers", "First ionisation energies and ground terms: Kramida, Ralchenko, Reader and the NIST ASD Team, NIST Atomic Spectra Database, doi:10.18434/T4W30F. The weights are those of the ground terms, not whole partition functions. Unverified against the database row by row"),
                src("densest_helium_kg_m3", "Blouin, Dufour and Allard 2018 (ApJ 863, 184, doi:10.3847/1538-4357/aad4a9), section 2.4: the photosphere of their cool helium models never passes about 1 g/cm3. A published figure standing in for helium's own pressure ionisation and its liquid's equation of state (fudge F-WD3)"),
                src("retention", "Koester 2009 (A&A 498, 517, doi:10.1051/0004-6361/200811468, arXiv:0903.1499), surface gravity log g = 8: the mixed mass and how long each metal takes to sink by surface gas and temperature, copied from the paper's tables. Hydrogen: tables 2 and 5 up to 13000 K (the deeper convection the paper calls more realistic), tables 1 and 4 above, where it says the two sets are identical; the 9500 K row is left out. Helium: tables 3 and 6. The tables run from 25000 to 6000 K; hotter and cooler stars hold the end rows. Oxygen has no column: its time is read between carbon's and sodium's by atomic weight. Read in full 24 Dec 2026"),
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
    /// The share of its hydrogen that is in molecules there.
    pub hydrogen_paired: f64,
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
pub(crate) fn lerp(rows: &[Row], t: f64) -> f64 {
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

/// The retention tables read at one temperature.
pub(crate) struct Retention {
    /// log10 mixed mass over the star's.
    pub log_mixed: f64,
    /// (atomic weight, log10 sinking time in years), lightest first.
    times: Vec<(f64, f64)>,
}

impl Retention {
    /// log10 of the years an atom of this weight takes to sink: its own
    /// column's, or between the columns either side of it.
    pub fn log_years(&self, weight: f64) -> f64 {
        let v = &self.times;
        if weight <= v[0].0 {
            return v[0].1;
        }
        for w in v.windows(2) {
            let ((a0, y0), (a1, y1)) = (w[0], w[1]);
            if weight <= a1 {
                return y1 + (y0 - y1) * (a1 - weight) / (a1 - a0);
            }
        }
        v[v.len() - 1].1
    }
}

pub(crate) fn retention(
    rows: &[RetentionRow],
    elements: &[String],
    t: f64,
) -> Result<Retention, String> {
    if elements.is_empty() || rows.iter().any(|r| r.2.len() != elements.len()) {
        return Err(
            "each retention row needs one sinking time for each of sinking_elements".into(),
        );
    }
    let known = rb::debris_elements();
    let mut times = Vec::with_capacity(elements.len());
    for (k, el) in elements.iter().enumerate() {
        let weight = known
            .iter()
            .find(|x| x.0 == el)
            .ok_or_else(|| format!("sinking_elements: no rubble element \"{el}\""))?
            .2;
        let column: Vec<Row> = rows.iter().map(|r| (r.0, r.2[k])).collect();
        times.push((weight, lerp(&column, t)));
    }
    times.order_by(|a, b| a.0.total_cmp(&b.0));
    let mixed: Vec<Row> = rows.iter().map(|r| (r.0, r.1)).collect();
    Ok(Retention {
        log_mixed: lerp(&mixed, t),
        times,
    })
}

/// Whether a star that left the giant branch at `phase` of its last thermal
/// pulse had a final helium flash, and log10 of the hydrogen it keeps as a
/// share of its mass `mwd` (kg).
fn hydrogen_left(mwd: f64, phase: f64, s: &WhiteDwarfSettings) -> Result<(bool, f64), String> {
    let thick = m::log10(block("sse.remnant.hydrogen_layer", &[mwd])?[0] / mwd);
    let late = phase > 1.0 - s.late_pulse_share;
    Ok((
        late,
        if late {
            let depth = (phase - (1.0 - s.late_pulse_share)) / s.late_pulse_share;
            thick + depth * (s.thinnest_log_q - thick)
        } else {
            thick
        },
    ))
}

/// The drawn phase of the last thermal pulse of the star at `at`.
fn pulse_phase(seed: &Seed, at: Address) -> f64 {
    Draws::new(
        *seed,
        at,
        Stream::new(PULSE_STREAM).expect("a valid stream"),
    )
    .unit(0)
}

/// Rubble falling in now (kg/s), from a belt of `mass_kg` whose scattering began
/// `since_s` ago.
fn rubble_now(mass_kg: f64, since_s: f64) -> Result<f64, String> {
    Ok(block("sse.remnant.debris_supply", &[mass_kg, since_s])?[0])
}

/// What the light of a white dwarf leaves through.
#[derive(Clone, PartialEq, Debug)]
pub struct Surface {
    /// Hydrogen floats on top, else helium shows.
    pub hydrogen: bool,
    /// The gases by share of mass (hydrogen and helium; traces apart).
    pub gases: BTreeMap<&'static str, f64>,
    pub traces: Vec<Trace>,
    pub pressure_pa: f64,
    pub density_kg_m3: f64,
    pub pairs: Pairs,
    /// The class read off these facts: a label, never fed back.
    pub class: sse_formation::spectral::StarClass,
}

/// Hydrogen's atoms and the molecules they make where the light leaves, each
/// by its share of the gas's particles.
#[derive(Clone, Copy, PartialEq, Debug, Default)]
pub struct Pairs {
    pub molecules: f64,
    pub atoms: f64,
    /// Particles for each atom there was: a pair is one where there were two.
    pub particles_left: f64,
}

impl Pairs {
    /// The share of the hydrogen that is in molecules.
    pub fn share(&self) -> f64 {
        let bound = 2.0 * self.molecules;
        if bound > 0.0 {
            bound / (bound + self.atoms)
        } else {
            0.0
        }
    }
}

/// How much hydrogen has paired up in a gas at `t` (K) with `n` particles in
/// each cubic metre, `x` of whose atoms are hydrogen. Any gas: nothing here
/// is about white dwarfs.
// plumbing: reads hydrogen's row of the sheet and runs the two blocks on it
pub fn hydrogen_pairs(t: f64, n: f64, x: f64) -> Result<Pairs, String> {
    let row = sse_physics::row("substances", "h2").ok_or("no hydrogen on the sheet")?;
    let breaks = &row["chemical"]["dissociation"];
    let num = |v: &serde_json::Value| v.as_f64().ok_or("how hydrogen breaks is not on the sheet");
    let list = |k: &str| -> Result<Vec<f64>, String> {
        let l = breaks["partition"][k].as_array();
        let l = l.ok_or("hydrogen's partition function is not on the sheet")?;
        Ok(l.iter().map(num).collect::<Result<_, _>>()?)
    };
    let mut states: Vec<Row> = list("at_k")?.into_iter().zip(list("v")?).collect();
    states.reverse();
    let ev = sse_physics::constant_or_shipped("e").ok_or("no elementary charge on the sheet")?;
    let atom = rb::particle_mass(rb::gas_weight("h").ok_or("no hydrogen atom")?);
    let balance = block(
        "sse.gas.dissociation_constant",
        &[
            num(&breaks["energy"]["v"])? * ev,
            0.5 * atom,
            num(&breaks["parts_weight"]["v"])?,
            lerp(&states, t),
            t,
        ],
    )?[0];
    let r = block("sse.gas.paired_atoms", &[x, n, balance])?;
    Ok(Pairs {
        molecules: r[0],
        atoms: r[1],
        particles_left: r[2],
    })
}

/// The share of its atoms each element is.
fn atoms_of(gases: &BTreeMap<&'static str, f64>, traces: &[Trace]) -> BTreeMap<String, f64> {
    let debris = rb::debris_elements();
    let weight = |el: &str| {
        rb::gas_weight(el)
            .or_else(|| debris.iter().find(|x| x.0 == el).map(|x| x.2))
            .unwrap_or(rb::CARBON_WEIGHT)
    };
    let mut atoms: BTreeMap<String, f64> = BTreeMap::new();
    let traces = traces.iter().map(|t| (t.element.as_str(), t.mass_fraction));
    for (el, x) in gases.iter().map(|(g, x)| (*g, *x)).chain(traces) {
        *atoms.entry(el.to_string()).or_default() += x / weight(el);
    }
    let all: f64 = atoms.values().sum();
    atoms.values_mut().for_each(|x| *x /= all);
    atoms
}

impl Surface {
    /// The share of its particles each gas is, by the data sheet's names.
    pub fn makeup(&self) -> BTreeMap<String, f64> {
        let mut parts = atoms_of(&self.gases, &self.traces);
        if self.pairs.molecules > 0.0 {
            parts
                .values_mut()
                .for_each(|x| *x /= self.pairs.particles_left);
            parts.insert("h".into(), self.pairs.atoms);
            parts.insert("h2".into(), self.pairs.molecules);
        }
        parts
    }
}

/// A white dwarf as it is known at one date: what [`surface_of`] reads.
#[derive(Clone, PartialEq, Debug)]
pub struct Known {
    pub address: Address,
    pub mass_kg: f64,
    /// At its surface, m/s2.
    pub gravity: f64,
    pub teff_k: f64,
    /// Rubble raining on it: its belt's mass (kg), and how long ago the
    /// scattering began (s).
    pub fed: Option<(f64, f64)>,
}

/// The surface of a white dwarf whose mass, gravity and temperature are known,
/// drawn or measured: the same laws as [`read`], which works those out from
/// the star it was.
pub fn surface_of(k: &Known, seed: &Seed, s: &WhiteDwarfSettings) -> Result<Surface, String> {
    if !(k.mass_kg > 0.0 && k.gravity > 0.0 && k.teff_k > 0.0) {
        return Err("a white dwarf needs a mass, a gravity and a temperature".into());
    }
    let (_, log_q) = hydrogen_left(k.mass_kg, pulse_phase(seed, k.address.clone()), s)?;
    let rubble = match k.fed {
        Some((mass_kg, since_s)) if since_s > 0.0 => rubble_now(mass_kg, since_s)?,
        _ => 0.0,
    };
    surface(k.mass_kg, k.teff_k, k.gravity, log_q, rubble, s)
}

/// The surface of a white dwarf of mass `mwd` (kg), temperature `t` (K) and
/// gravity `g` (m/s2), with `log_q` of hydrogen left and `rubble` (kg/s)
/// falling in.
fn surface(
    mwd: f64,
    t: f64,
    g: f64,
    log_q: f64,
    rubble: f64,
    s: &WhiteDwarfSettings,
) -> Result<Surface, String> {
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
    let (gas, ret, ca_seen) = if hydrogen {
        ("h", &s.retention_hydrogen, s.calcium_seen_log[0])
    } else {
        ("he", &s.retention_helium, s.calcium_seen_log[1])
    };
    let a_gas = rb::gas_weight(gas).expect("a surface gas");
    let ret = retention(ret, &s.sinking_elements, t)?;
    let mixed = mwd * m::exp(m::ln(10.0) * ret.log_mixed);
    let mut traces = vec![];
    let mut taken = 0.0;
    let per_atom = |x: f64, a: f64| m::log10((x / a) / (1.0 / a_gas)).max(-99.0);
    if rubble > 0.0 {
        for (el, share, a) in rb::debris_elements() {
            let tau = m::exp(m::ln(10.0) * ret.log_years(a)) * JULIAN_YEAR;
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
    let particle = rb::particle_mass(a_gas);
    let (pressure_pa, density_kg_m3) = if hydrogen {
        let kappa = m::exp(m::ln(10.0) * lerp(&s.opacity_hydrogen, t));
        let ph = block("sse.remnant.photosphere", &[g, kappa, t, particle])?;
        (ph[0], ph[1])
    } else {
        helium_photosphere(g, t, particle, &traces, s)?
    };
    // What the hydrogen there has paired up into: the same pressure is then
    // held by fewer, heavier particles, so the gas is denser.
    let k_b =
        sse_physics::constant_or_shipped("k_B").ok_or("no Boltzmann constant on the sheet")?;
    let hydrogen_atoms = atoms_of(&gases, &traces).get("h").copied().unwrap_or(0.0);
    let pairs = hydrogen_pairs(t, pressure_pa / (k_b * t), hydrogen_atoms)?;
    let density_kg_m3 = density_kg_m3 / pairs.particles_left;
    let class = white_dwarf_class(
        t,
        &WhiteDwarfSurface {
            hydrogen_on_top: hydrogen,
            metals_seen,
            carbon_seen,
        },
    );
    Ok(Surface {
        hydrogen,
        gases,
        traces,
        pressure_pa,
        density_kg_m3,
        pairs,
        class,
    })
}

/// The pressure (Pa) and density (kg/m3) where the light of a helium surface
/// leaves. Cold helium is clear: what stops the light is the few free
/// electrons its traces of metal give, and the clearer the gas the deeper,
/// and so the denser, the place seen. The two are settled together by the
/// density of free electrons at which the depth seen is the depth the
/// electrons there allow.
// plumbing: halves a bracket until the blocks agree; every law it runs is a block
pub(crate) fn helium_photosphere(
    g: f64,
    t: f64,
    particle: f64,
    traces: &[Trace],
    s: &WhiteDwarfSettings,
) -> Result<(f64, f64), String> {
    let k_b =
        sse_physics::constant_or_shipped("k_B").ok_or("no Boltzmann constant on the sheet")?;
    let ev = sse_physics::constant_or_shipped("e").ok_or("no elementary charge on the sheet")?;
    let givers: Vec<(f64, f64, f64)> = s
        .electron_givers
        .iter()
        .filter_map(|(el, volts, weight)| {
            let per_atom = if el == "he" {
                1.0
            } else {
                let of = traces.iter().filter(|x| x.element == *el);
                of.map(|x| m::exp(m::ln(10.0) * x.log_per_atom)).sum()
            };
            (per_atom > 0.0).then_some((per_atom, volts * ev, *weight))
        })
        .collect();
    let wave = block("sse.light.heat_wavelength", &[t])?[0];
    let clear = helium_scatters(wave, k_b)?;
    // At a density of free electrons: the pressure that holds it, and the
    // pressure the light would leave from there.
    let at = |electrons: f64| -> Result<([f64; 2], [f64; 2]), String> {
        let mut each = 0.0;
        for (per_atom, joules, weight) in &givers {
            let ions = block("sse.gas.ionised_share", &[*joules, *weight, electrons, t])?;
            each += per_atom * ions[0];
        }
        let crowd = electrons / each.max(1e-300);
        let absorbs = block(
            "sse.gas.helium_minus_cross_section",
            &[wave, t, electrons * k_b * t],
        )?[0];
        let kappa = block(
            "sse.remnant.scattering_opacity",
            &[absorbs, clear, each, particle],
        )?[0];
        let seen = block("sse.remnant.photosphere", &[g, kappa, t, particle])?;
        Ok(([crowd * k_b * t, crowd * particle], [seen[0], seen[1]]))
    };
    let (mut few, mut many) = (0.0, 32.0);
    for _ in 0..48 {
        let mid = 0.5 * (few + many);
        let (held, seen) = at(m::exp(m::ln(10.0) * mid))?;
        if held[0] < seen[0] {
            few = mid;
        } else {
            many = mid;
        }
    }
    let (_, seen) = at(m::exp(m::ln(10.0) * 0.5 * (few + many)))?;
    let fits = (s.densest_helium_kg_m3 / seen[1]).min(1.0);
    Ok((seen[0] * fits, seen[1] * fits))
}

/// How much one helium atom scatters at `wave` (m), from the sheet's own row.
// plumbing: reads a row of the sheet and runs the scattering block on it
fn helium_scatters(wave: f64, k_b: f64) -> Result<f64, String> {
    let row = sse_physics::row("substances", "he").ok_or("no helium on the sheet")?;
    let seen = &row["optical"]["refractivity_589nm"];
    let num = |k: &str| seen[k].as_f64().ok_or("helium's refractivity is missing");
    let atoms = num("at_pa")? / (k_b * num("at_k")?);
    let ran = block(
        "sse.air.rayleigh_cross_section",
        &[wave, num("v")?, atoms, 1.0],
    )?;
    Ok(ran[0])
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
    let phase = pulse_phase(seed, at);
    let mwd = line.remnant_mass * M_SUN;
    let (late, log_q) = hydrogen_left(mwd, phase, s)?;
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
        let g = block("sse.planet.surface_gravity", &[mwd, r])?[0];
        let rubble = match (&input.belt, onset) {
            (Some(b), Some(on)) => rubble_now(b.mass_me * M_EARTH, (age - on) * MYR)?,
            _ => 0.0,
        };
        let x = surface(mwd, t, g, log_q, rubble, s)?;
        rows.push(WhiteDwarfRow {
            age_myr: age,
            cooling_myr: age - line.t_end,
            teff_k: t,
            log_g: m::log10(g * 100.0),
            on_top: if x.hydrogen { "hydrogen" } else { "helium" },
            gases: x.gases,
            traces: x.traces,
            photosphere_pa: x.pressure_pa,
            photosphere_kg_m3: x.density_kg_m3,
            hydrogen_paired: x.pairs.share(),
            rubble_kg_s: rubble,
            class: x.class.code,
            class_why: x.class.why,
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
            "sse.light.heat_wavelength",
            "sse.gas.ionised_share",
            "sse.gas.helium_minus_cross_section",
            "sse.air.rayleigh_cross_section",
            "sse.remnant.scattering_opacity",
            "sse.gas.dissociation_constant",
            "sse.gas.paired_atoms",
        ],
    })
}

fn notes() -> Vec<String> {
    vec![
        "facts only: the star's colour follows from them where the chain in force has a gas step (body.surface_light)".into(),
        "the rubble is taken as CI chondrite; each element sinks in its own time, oxygen's read between carbon's and sodium's".into(),
        "the mixing, hydrogen opacity and retention tables are a published-table fallback for model atmosphere and envelope grids (fudge register F-WD1 and F-WD2)".into(),
        "a helium surface's density follows from the free electrons its traces give (Saha) and what they and the helium hold back at the wavelength that carries most heat; it is an ideal gas's, held at the densest that published models reach, and leaves out helium's own bound states, which matter above about 12000 K".into(),
        "hydrogen's atoms pair into molecules where the gas is cool and crowded, by the balance of breaking and joining in an ideal gas; very dense helium shifts it, which is left out (fudge F-ND5m)".into(),
        "cooling is Mestel's law with the core's own ions (helium, carbon-oxygen or oxygen-neon); no crystallisation, phase separation or Debye cooling yet (F-S37)".into(),
        "the mixed mass and sinking times are Koester 2009's own tables, for a star of ordinary surface gravity (log g 8) between 6000 and 25000 K; a cooler or hotter one keeps the nearest row".into(),
    ]
}
