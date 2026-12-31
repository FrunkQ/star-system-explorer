//! MF7 part 2: electron radiation belts (magnetic fields design 6.4).
//!
//! A belt exists where field lines close and electrons can bounce without
//! striking air, rings or the bubble's edge: from the top of the air (or the
//! rings' outer edge) to the last closed drift shell, a share of the
//! stand-off. Its intensity is capped by the Kennel-Petschek limit
//! (`sse.belts.kp_limit`), filled to the share that measured belts reach.
//! Moons on a shell sweep it. Doses are given behind a list of aluminium
//! shields, from the electrons that cross them and the X-rays
//! (bremsstrahlung) made by those that stop in them.

use super::*;
use sse_atoms::belts::{self as bl, Brems, Electron, Photons, Shape};

const SHIELDING: &str = include_str!("../data/shielding.json");

/// The energies at which a belt's fill below its limit is worked out, keV.
const FILL_LO_KEV: f64 = 10.0;
const FILL_HI_KEV: f64 = 1e5;
const FILL_STEPS: usize = 16;

/// The shield's photon data (`data/shielding.json`, NIST and Koch and Motz).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ShieldData {
    pub energy_mev: Vec<f64>,
    pub shield_mu_rho_cm2_g: Vec<f64>,
    pub tissue_mu_en_rho_cm2_g: Vec<f64>,
}

impl Default for ShieldData {
    fn default() -> Self {
        let v: serde_json::Value = sse_core::json::value(SHIELDING).expect("shielding.json parses");
        let list = |k: &str| -> Vec<f64> {
            v[k].as_array()
                .map(|a| a.iter().filter_map(|x| x.as_f64()).collect())
                .unwrap_or_default()
        };
        ShieldData {
            energy_mev: list("energy_mev"),
            shield_mu_rho_cm2_g: list("shield_mu_rho_cm2_g"),
            tissue_mu_en_rho_cm2_g: list("tissue_mu_en_rho_cm2_g"),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct BeltSettings {
    /// Spectrum at the limit for a belt fed by the wind (Earth, Uranus) and
    /// for one fed by a spinning, moon-loaded magnetosphere (Jupiter).
    pub index: f64,
    pub break_kev: f64,
    pub break_index: f64,
    pub spun_break_kev: f64,
    pub spun_break_index: f64,
    pub anisotropy: f64,
    pub gain_ln: f64,
    pub wpe_over_w: f64,
    /// Share of the limit the belt is filled to.
    pub fill: f64,
    /// Last closed drift shell as a share of the stand-off.
    pub closed_share: f64,
    /// Where a wind-driven belt is fed by injections, as a share of the
    /// stand-off (Earth's most intense belt sits near L 5 of 10).
    pub source_share: f64,
    /// The air stops trapped electrons this many scale heights up.
    pub air_scale_heights: f64,
    /// Wave path, planetary radii, where moons' plasma is held near the
    /// equator by spin (instead of D = L).
    pub confined_path_radii: f64,
    /// Shields, kg/m² (0.3, 1, 3, 10, 20 and 40 g/cm²).
    pub shields_kg_m2: Vec<f64>,
    /// Stopping power of tissue for the electrons that get through, MeV cm²/g.
    pub stopping_mev_cm2_g: f64,
    /// Share of bremsstrahlung sent inward, toward the dose point.
    pub inward_share: f64,
    pub shield: ShieldData,
    pub shells: usize,
    /// Time for electrons to refill a shell where no plasma ledger gives
    /// one, s (the ledger's transport time otherwise).
    pub refill_s: f64,
    /// Half-width of a moon's neutral gas ring, as a share of its orbit
    /// (radially and above and below the equator).
    pub gas_ring_spread: f64,
}

impl Default for BeltSettings {
    fn default() -> Self {
        BeltSettings {
            index: 1.0,
            break_kev: 1500.0,
            break_index: 6.0,
            spun_break_kev: 2500.0,
            spun_break_index: 1.75,
            anisotropy: 0.3,
            gain_ln: 3.0,
            wpe_over_w: 300.0,
            fill: 0.6,
            closed_share: 0.7,
            source_share: 0.5,
            air_scale_heights: 100.0,
            confined_path_radii: 3.0,
            shields_kg_m2: vec![3.0, 10.0, 30.0, 100.0, 200.0, 400.0],
            stopping_mev_cm2_g: 1.85,
            inward_share: 0.5,
            shield: ShieldData::default(),
            shells: 16,
            refill_s: sse_physics::setting("sse.plasma.disc", "transport")
                .expect("the plasma disc block sets how long plasma stays"),
            gas_ring_spread: 0.25,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct BeltShell {
    pub distance_m: f64,
    pub l: f64,
    pub field_t: f64,
    /// The limit's normalisation C_K and the belt's (per cm² s sr keV at 1 keV).
    pub limit_c: f64,
    pub belt_c: f64,
    /// Equatorial intensity at 1 MeV, per cm² s sr keV.
    pub intensity_1mev: f64,
    /// Electrons above 1 MeV crossing a square centimetre each second, from all directions.
    pub flux_above_1mev_cm2_s: f64,
    /// Dose rate, Sv an hour, behind each shield (electrons and X-rays).
    pub dose_sv_h: Vec<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub swept_by: Option<String>,
    /// Share of the limit kept at each energy of `Belts::fill_grid_kev`
    /// where moons or gas take electrons faster than they refill (empty: all).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fill: Vec<f64>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct BeltGap {
    pub by: String,
    pub from_m: f64,
    pub to_m: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct BeltDose {
    pub distance_m: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub moon: Option<String>,
    /// The spectrum's normalisation here, per cm² s sr keV at 1 keV.
    #[serde(default)]
    pub belt_c: f64,
    pub flux_above_1mev_cm2_s: f64,
    pub dose_sv_h: Vec<f64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fill: Vec<f64>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Belts {
    pub inner_m: f64,
    pub outer_m: f64,
    /// What sets each edge: "air", "rings", "surface"; "bubble".
    pub inner_set_by: String,
    pub outer_set_by: String,
    /// Wave path rule: "L" or "confined".
    pub wave_path: String,
    /// The shell injections feed; inside it the belt keeps that shell's
    /// intensity (it is carried inward, not filled to the higher limit).
    pub source_m: f64,
    pub source_set_by: String,
    pub break_kev: f64,
    pub break_index: f64,
    pub shields_kg_m2: Vec<f64>,
    /// Electron energy, MeV, that crosses each shield.
    pub shield_cut_mev: Vec<f64>,
    /// Share of the dose behind each shield from X-rays (bremsstrahlung).
    pub xray_share: Vec<f64>,
    /// Energies, keV, at which each shell's and orbit's `fill` is given.
    pub fill_grid_kev: Vec<f64>,
    pub shells: Vec<BeltShell>,
    pub gaps: Vec<BeltGap>,
    pub orbits: Vec<BeltDose>,
}

/// Belts inside a body's own field. `reach` is the field's stand-off.
#[allow(clippy::too_many_arguments)]
pub(crate) fn belts_of(
    b: &Body,
    set: &Settings,
    reach: f64,
    q: Option<&Electron>,
    disc: Option<&crate::PlasmaDisc>,
    why: &mut Vec<String>,
    stand_ins: &mut Vec<String>,
    used: &mut Vec<&'static str>,
) -> Option<Belts> {
    let bs = &set.belts;
    let r = b.radius_m;
    if b.moment_a_m2 <= 0.0 || reach <= r {
        return None;
    }
    let q = match q {
        Some(q) => q,
        None => {
            why.push("Belts: not computed, as the electron's mass and charge were not supplied from the data sheet.".into());
            return None;
        }
    };
    // Inner edge: air, rings or surface.
    let air_top = b
        .air
        .as_ref()
        .map(|a| r + bs.air_scale_heights * a.scale_height_m)
        .unwrap_or(r);
    let (mut inner, mut inner_by) = (r, "surface");
    if air_top > inner {
        inner = air_top;
        inner_by = "air";
    }
    if b.rings_outer_m > inner {
        inner = b.rings_outer_m;
        inner_by = "rings";
    }
    let outer = bs.closed_share * reach;
    if outer <= inner * 1.05 {
        why.push(format!("Belts: none. Its bubble closes {} out, too near the {} for electrons to drift round without striking it.", radii(outer, r), inner_by));
        return None;
    }
    used.extend([
        "sse.belts.kp_limit",
        "sse.belts.electron_range",
        "sse.belts.radiation_yield",
    ]);
    // Spun: moons load the spinning field with plasma (the ledger's sources),
    // a state, not a rate above zero; a typed rate stands in where no
    // ledger was worked out.
    let spun = match disc {
        Some(d) => !d.sources.is_empty(),
        None => b.plasma_source_kg_s > 0.0,
    };
    let shape = Shape {
        index: bs.index,
        break_kev: if spun {
            bs.spun_break_kev
        } else {
            bs.break_kev
        },
        break_index: if spun {
            bs.spun_break_index
        } else {
            bs.break_index
        },
        anisotropy: bs.anisotropy,
    };
    let b0 = MU0 * b.moment_a_m2 / (4.0 * m::PI * r * r * r);
    let field = |d: f64| b0 * (r / d) * (r / d) * (r / d);
    let path = |d: f64| {
        let l = d / r;
        if spun {
            l.min(bs.confined_path_radii) * r
        } else {
            l * r
        }
    };
    // The cap at one shell, scaled exactly as B / (D R_p) elsewhere.
    let c_ref = bl::kp_cap(
        field(inner),
        path(inner),
        bs.wpe_over_w,
        bs.gain_ln,
        &shape,
        q,
    );
    let limit = |d: f64| c_ref * (field(d) / field(inner)) * (path(inner) / path(d));
    // The source shell: a spun belt is fed outward from the moon that loads
    // the most plasma (the ledger's, PL1), else the innermost moon in it (a
    // stand-in when no ledger was worked out); a wind-driven one from
    // injections near half the stand-off.
    let loader = disc.and_then(|d| {
        d.sources
            .iter()
            .filter(|s| s.orbit_m > inner && s.orbit_m < outer)
            .fold(None::<&crate::PlasmaSource>, |a, s| match a {
                Some(x) if x.plasma_kg_s >= s.plasma_kg_s => Some(x),
                _ => Some(s),
            })
            .map(|s| (s.orbit_m, s.moon.clone()))
    });
    let innermost = b
        .moons
        .iter()
        .filter(|mo| spun && mo.orbit_m > inner && mo.orbit_m < outer)
        .min_by(|a, c| a.orbit_m.total_cmp(&c.orbit_m))
        .map(|mo| (mo.orbit_m, mo.address.clone()));
    let (source, source_by) = match loader.filter(|_| spun).or(innermost) {
        Some(x) => x,
        None => (
            (bs.source_share * reach).clamp(inner, outer),
            "injections".to_string(),
        ),
    };
    let cap = |d: f64| limit(d.max(source));
    // Omnidirectional factor: ∫ sin^(2S) α dΩ.
    let omni = {
        let n = 180;
        let mut s = 0.0;
        for i in 0..n {
            let a = (i as f64 + 0.5) / n as f64 * m::PI;
            s += m::pow(m::sin(a), 2.0 * bs.anisotropy) * m::sin(a);
        }
        2.0 * m::PI * s * m::PI / n as f64
    };
    // Plasma design 4.8: below the limit where moons and gas take electrons.
    // A moon is a gate the inward-diffusing electrons must cross: the share
    // that gets across is exp(−t_cross / t_sweep), t_cross the time to
    // diffuse across the band the moon sweeps (its width plus a gyroradius
    // each side, D_LL = D0 L³) and t_sweep the time for an electron in that
    // band to drift round to the moon (long near the energy that keeps pace
    // with the moon, short above it). Shells inward of a moon take its share;
    // the moon's own orbit takes the square root (halfway across, in log).
    // The moons' neutral gas slows electrons (Coulomb loss), kept as
    // t_loss / (t_loss + t_refill) with the ledger's transport time.
    let grid: Vec<f64> = (0..=FILL_STEPS)
        .map(|i| FILL_LO_KEV * m::pow(FILL_HI_KEV / FILL_LO_KEV, i as f64 / FILL_STEPS as f64))
        .collect();
    let refill_s = disc.map(|d| d.transport_s).unwrap_or(bs.refill_s);
    let c_light = crate::constant("c");
    let mc2 = q.mass_kg * c_light * c_light;
    let s_si = bs.stopping_mev_cm2_g * 1e6 * q.charge_c * 1e-4 / 1e-3;
    let spin_rate = if b.spin_period_s > 0.0 {
        2.0 * m::PI / b.spin_period_s
    } else {
        0.0
    };
    let d0 = b.radial_diffusion_d0_per_s;
    let gates: Vec<&MoonOrbit> = if spin_rate > 0.0 && b.gm_m3_s2 > 0.0 && d0 > 0.0 {
        b.moons
            .iter()
            .filter(|mo| mo.radius_m > 0.0 && mo.orbit_m > inner && mo.orbit_m < outer)
            .collect()
    } else {
        vec![]
    };
    // Per energy: momentum p c, speed and the drift of an equatorial electron
    // at distance d (against the spin, for a field along the spin axis).
    let kin = |e_kev: f64| {
        let e = e_kev * 1e3 * q.charge_c;
        let g = 1.0 + e / mc2;
        let pc = m::sqrt(e * (e + 2.0 * mc2));
        (
            e,
            pc,
            c_light * m::sqrt(1.0 - 1.0 / (g * g)),
            (g * g - 1.0) / g * mc2,
        )
    };
    let gate_share = |mo: &MoonOrbit, e_kev: f64| -> f64 {
        let (_, pc, _, pv) = kin(e_kev);
        let a = mo.orbit_m;
        let l = a / r;
        let gyro = pc / c_light / (q.charge_c * field(a));
        let band = 2.0 * (mo.radius_m + gyro);
        let t_cross = (band / r) * (band / r) / (d0 * l * l * l);
        let kepler = m::sqrt(b.gm_m3_s2 / (a * a * a));
        let rel = (spin_rate - kepler + drift_rate(q, b0, r, l, pv, b.polarity)).abs();
        if rel <= 0.0 {
            return 1.0;
        }
        m::exp(-t_cross * rel / (2.0 * m::PI))
    };
    let fill_at = |d: f64| -> Vec<f64> {
        let mut gas = vec![];
        for src in disc.map(|x| x.sources.as_slice()).unwrap_or(&[]) {
            let w = bs.gas_ring_spread * src.orbit_m;
            if (src.orbit_m - d).abs() < w && src.neutral_kg > 0.0 {
                let volume = 2.0 * m::PI * src.orbit_m * (2.0 * w) * (2.0 * w);
                gas.push(src.neutral_kg / volume);
            }
        }
        grid.iter()
            .map(|e_kev| {
                let (e, _, v, _) = kin(*e_kev);
                let mut keep = 1.0;
                for mo in &gates {
                    let t = gate_share(mo, *e_kev);
                    if (mo.orbit_m - d).abs() <= mo.radius_m.max(1.0) {
                        keep *= m::sqrt(t);
                    } else if mo.orbit_m > d {
                        keep *= t;
                    }
                }
                let mut rate = 0.0;
                for rho in &gas {
                    rate += s_si * rho * v / e;
                }
                keep / (1.0 + rate * refill_s)
            })
            .collect()
    };
    let fill_of = |f: &[f64], e_kev: f64| -> f64 {
        if f.is_empty() {
            return 1.0;
        }
        let t = m::ln(e_kev.clamp(FILL_LO_KEV, FILL_HI_KEV) / FILL_LO_KEV)
            / m::ln(FILL_HI_KEV / FILL_LO_KEV)
            * FILL_STEPS as f64;
        let i = (t as usize).min(FILL_STEPS - 1);
        let u = t - i as f64;
        f[i] * (1.0 - u) + f[i + 1] * u
    };
    let cut: Vec<f64> = bs
        .shields_kg_m2
        .iter()
        .map(|x| bl::penetration_energy(*x))
        .collect();
    // X-rays from the electrons stopped in each shield, Gy/s for C = 1.
    let photons = Photons {
        energy_mev: bs.shield.energy_mev.clone(),
        shield_mu_rho_cm2_g: bs.shield.shield_mu_rho_cm2_g.clone(),
        tissue_mu_en_rho_cm2_g: bs.shield.tissue_mu_en_rho_cm2_g.clone(),
    };
    let radiated = sse_physics::law("sse.belts.radiation_yield").ok()?;
    let radiated = |e_mev: f64| radiated.run1(&[e_mev]).unwrap_or(0.0);
    let brems = Brems {
        radiated: &radiated,
        inward_share: bs.inward_share,
        photons: &photons,
        j_per_mev: 1e6 * q.charge_c,
    };
    // For C = 1 and a fill: flux above 1 MeV, the electrons' and the X-rays'
    // dose behind each shield (Gy/s).
    struct Read {
        above_1mev: f64,
        electron: Vec<f64>,
        xray: Vec<f64>,
    }
    let read_with = |f: &[f64]| -> Read {
        let flux_above = |e_kev: f64| {
            let n = 120;
            let (lo, hi) = (e_kev.max(1.0), 1e5);
            let ln = m::ln(hi / lo);
            let mut s = 0.0;
            for i in 0..n {
                let e = lo * m::exp(ln * (i as f64 + 0.5) / n as f64);
                s += shape.at(e) * fill_of(f, e) * e * ln / n as f64;
            }
            omni * s
        };
        let spectrum = |e_kev: f64| omni * shape.at(e_kev) * fill_of(f, e_kev);
        Read {
            above_1mev: flux_above(1e3),
            electron: cut
                .iter()
                .map(|c| flux_above(c * 1e3) * 1e4 * s_si)
                .collect(),
            xray: bs
                .shields_kg_m2
                .iter()
                .map(|x| bl::bremsstrahlung_dose(*x, &spectrum, &brems))
                .collect(),
        }
    };
    let full = read_with(&[]);
    let xray_share: Vec<f64> = full
        .electron
        .iter()
        .zip(&full.xray)
        .map(|(e, x)| if e + x > 0.0 { x / (e + x) } else { 0.0 })
        .collect();
    let dose = |c: f64, rd: &Read| -> Vec<f64> {
        rd.electron
            .iter()
            .zip(&rd.xray)
            .map(|(e, x)| c * (e + x) * 3600.0)
            .collect()
    };
    // A fill only where something is lost; elsewhere the belt's full read.
    let at = |d: f64| -> (Vec<f64>, Option<Read>) {
        let f = fill_at(d);
        if f.iter().all(|x| *x >= 1.0) {
            (vec![], None)
        } else {
            let rd = read_with(&f);
            (f, Some(rd))
        }
    };
    // Gaps swept by moons on a shell inside the belt.
    let mut gaps = vec![];
    for mo in &b.moons {
        if mo.orbit_m > inner && mo.orbit_m < outer {
            let w = mo.radius_m.max(0.005 * mo.orbit_m);
            gaps.push(BeltGap {
                by: mo.address.clone(),
                from_m: mo.orbit_m - w,
                to_m: mo.orbit_m + w,
            });
        }
    }
    let n = bs.shells.max(2);
    let mut shells = vec![];
    for i in 0..n {
        let d = inner * m::pow(outer / inner, (i as f64 + 0.5) / n as f64);
        let swept = gaps
            .iter()
            .find(|g| d >= g.from_m && d <= g.to_m)
            .map(|g| g.by.clone());
        let c_k = limit(d);
        let c = if swept.is_some() {
            0.0
        } else {
            bs.fill * cap(d)
        };
        let (f, rd) = at(d);
        let rd = rd.as_ref().unwrap_or(&full);
        shells.push(BeltShell {
            distance_m: d,
            l: d / r,
            field_t: field(d),
            limit_c: c_k,
            belt_c: c,
            intensity_1mev: c * shape.at(1e3) * fill_of(&f, 1e3),
            flux_above_1mev_cm2_s: c * rd.above_1mev,
            dose_sv_h: dose(c, rd),
            swept_by: swept,
            fill: f,
        });
    }
    // Doses at chosen orbits and at each moon (a moon meets the electrons
    // drifting onto its shell, so its own gap does not shelter it).
    let mut orbits = vec![];
    let mut targets: Vec<(f64, Option<String>)> = b.orbits_m.iter().map(|d| (*d, None)).collect();
    targets.extend(
        b.moons
            .iter()
            .map(|mo| (mo.orbit_m, Some(mo.address.clone()))),
    );
    for (d, moon) in targets {
        let inside = d > inner && d < outer;
        let c = if inside { bs.fill * cap(d) } else { 0.0 };
        let (f, rd) = if inside { at(d) } else { (vec![], None) };
        let rd = rd.as_ref().unwrap_or(&full);
        orbits.push(BeltDose {
            distance_m: d,
            moon,
            belt_c: c,
            flux_above_1mev_cm2_s: c * rd.above_1mev,
            dose_sv_h: dose(c, rd),
            fill: f,
        });
    }
    // The dose behind the second shield (1 g/cm² by default) picks the peak.
    let pick = 1.min(bs.shields_kg_m2.len().saturating_sub(1));
    let at = |s: &BeltShell| s.dose_sv_h.get(pick).copied().unwrap_or(0.0);
    let peak = shells
        .iter()
        .filter(|s| s.swept_by.is_none())
        .fold(None::<&BeltShell>, |a, s| match a {
            Some(x) if at(x) >= at(s) => Some(x),
            _ => Some(s),
        });
    why.push(format!(
        "Belts: electrons are trapped from {} ({}) out to {} (where drift paths still close inside the bubble). Fed at {} ({}), they are pumped up until the waves they drive scatter them away, so the belt sits near that limit there and outward, and keeps that intensity as it spreads inward{}{}",
        radii(inner, r),
        match inner_by { "rings" => "the rings' outer edge", "air" => "the top of the air", _ => "the surface" },
        radii(outer, r),
        radii(source, r),
        if source_by == "injections" { "by injections from the night side".to_string() } else { format!("outward from {source_by}'s plasma") },
        if spun { "; with moons loading the spinning field, the spectrum stays hard to tens of MeV." } else { "." },
        match peak {
            Some(p) if !bs.shields_kg_m2.is_empty() => format!(" Behind {} g/cm² of aluminium the dose peaks at about {:.3} Sv an hour near {:.1} radii.", bs.shields_kg_m2[pick] / 10.0, at(p), p.l),
            _ => String::new(),
        }
    ));
    for g in &gaps {
        why.push(format!(
            "{} sweeps a gap at {:.1} radii: it absorbs the electrons that drift onto its path.",
            g.by,
            (g.from_m + g.to_m) / 2.0 / r
        ));
    }
    stand_ins.push("belts: electrons only; filled to 0.6 of the Kennel-Petschek limit in a dense plasma at and beyond the source shell (half the stand-off, or the innermost moon of a spun belt) and kept flat inward of it; this is the belt after strong injections, often ten times above quiet times (a quiet magnetosphere like Neptune's, and gas and dust like Saturn's E ring, keep real belts lower; Jupiter's falls faster outward than the limit); the last closed drift shell is 0.7 of the stand-off; moons sweep a gap of their own width; no slot from wave losses inside a plasmasphere yet, no proton belt; dose is the electrons that pass an aluminium shield times a constant stopping power, plus the X-rays of those that stop in it (Koch and Motz yield, Kramers' flat spectrum, half sent inward from halfway along each path, linear build-up), so thick shields still read low without the proton belt".into());
    Some(Belts {
        inner_m: inner,
        outer_m: outer,
        inner_set_by: inner_by.into(),
        outer_set_by: "bubble".into(),
        wave_path: if spun { "confined".into() } else { "L".into() },
        source_m: source,
        source_set_by: source_by,
        break_kev: shape.break_kev,
        break_index: shape.break_index,
        shields_kg_m2: bs.shields_kg_m2.clone(),
        shield_cut_mev: cut,
        xray_share,
        fill_grid_kev: grid,
        shells,
        gaps,
        orbits,
    })
}

/// PL0 (plasma design section 7): the belt's electron energy falling on a
/// moon at one orbit, by energy band. Measurement only, nothing reads it.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct EnergyBand {
    pub from_kev: f64,
    pub to_kev: f64,
    /// Energy arriving, keV per cm² per second, averaged over the globe.
    pub incident_kev_cm2_s: f64,
    /// The part of it left in the top `column_kg_m2` of the ground.
    pub in_layer_kev_cm2_s: f64,
}

/// Electron energy onto a sphere at `distance_m` inside `belts`, globally
/// averaged (a quarter of the omnidirectional energy flux), split at
/// `edges_kev`, with the share stopped in the top `column_kg_m2` (Katz and
/// Penfold range, continuous slowing down).
pub fn energy_bands(
    belts: &Belts,
    bs: &BeltSettings,
    distance_m: f64,
    edges_kev: &[f64],
    column_kg_m2: f64,
) -> Vec<EnergyBand> {
    bands_of(belts, bs, distance_m, edges_kev, Some(column_kg_m2))
}

/// `energy_bands`, with the share kept in a layer worked out only when a
/// column is given (None leaves `in_layer_kev_cm2_s` at 0): a moon's ground
/// reads only what arrives, and the layer's integral is most of the cost.
fn bands_of(
    belts: &Belts,
    bs: &BeltSettings,
    distance_m: f64,
    edges_kev: &[f64],
    column: Option<f64>,
) -> Vec<EnergyBand> {
    let column_kg_m2 = column.unwrap_or(0.0);
    let shape = Shape {
        index: bs.index,
        break_kev: belts.break_kev,
        break_index: belts.break_index,
        anisotropy: bs.anisotropy,
    };
    let inside = distance_m > belts.inner_m && distance_m < belts.outer_m;
    // The belt's normalisation and fill at this orbit, as the read gives them.
    let dose = belts
        .orbits
        .iter()
        .find(|o| inside && (o.distance_m - distance_m).abs() < 1.0);
    let c = dose.map(|o| o.belt_c).unwrap_or(0.0);
    let fill = dose.map(|o| o.fill.as_slice()).unwrap_or(&[]);
    let fill_of = |e_kev: f64| -> f64 {
        let g = &belts.fill_grid_kev;
        if fill.is_empty() || g.len() != fill.len() || g.len() < 2 {
            return 1.0;
        }
        let (lo, hi) = (g[0], g[g.len() - 1]);
        let t = m::ln(e_kev.max(lo).min(hi) / lo) / m::ln(hi / lo) * (g.len() - 1) as f64;
        let i = (t as usize).min(g.len() - 2);
        let u = t - i as f64;
        fill[i] * (1.0 - u) + fill[i + 1] * u
    };
    let omni = {
        let n = 180;
        let mut s = 0.0;
        for i in 0..n {
            let a = (i as f64 + 0.5) / n as f64 * m::PI;
            s += m::pow(m::sin(a), 2.0 * bs.anisotropy) * m::sin(a);
        }
        2.0 * m::PI * s * m::PI / n as f64
    };
    let log_int = |lo: f64, hi: f64, f: &dyn Fn(f64) -> f64| {
        let n = 400;
        let ln = m::ln(hi / lo);
        let mut s = 0.0;
        for i in 0..n {
            let e = lo * m::exp(ln * (i as f64 + 0.5) / n as f64);
            s += f(e) * e * ln / n as f64;
        }
        s
    };
    let deposit = |e_kev: f64| {
        let e = e_kev / 1e3;
        let r = bl::electron_range(e);
        if r <= column_kg_m2 {
            e_kev
        } else {
            e_kev - 1e3 * bl::penetration_energy(r - column_kg_m2)
        }
    };
    edges_kev
        .windows(2)
        .map(|w| {
            let per = |e: f64| c * omni * shape.at(e) * fill_of(e) / 4.0;
            EnergyBand {
                from_kev: w[0],
                to_kev: w[1],
                incident_kev_cm2_s: log_int(w[0], w[1], &|e| per(e) * e),
                in_layer_kev_cm2_s: match column {
                    Some(_) => log_int(w[0], w[1], &|e| per(e) * deposit(e)),
                    None => 0.0,
                },
            }
        })
        .collect()
}

/// Angular speed, rad/s, at which an equatorial electron of momentum times
/// speed `pv` (J) drifts round the planet at `l` planet radii, signed in the
/// spin's sense: against the spin where the dipole points along it
/// (`polarity` ≥ 0, Jupiter and Saturn), with it where reversed (Earth).
/// ω = 3 L pv / (2 e B₀ R²), gradient and curvature drift in a dipole.
pub(crate) fn drift_rate(q: &Electron, b0: f64, r: f64, l: f64, pv: f64, polarity: f64) -> f64 {
    if b0 <= 0.0 || r <= 0.0 {
        return 0.0;
    }
    let w = 3.0 * l * pv / (2.0 * q.charge_c * b0 * r * r);
    if polarity < 0.0 {
        w
    } else {
        -w
    }
}

/// PL2 (plasma design 4.7): the belt's electrons onto one moon's ground,
/// split by the face they strike. Slow electrons are carried past the moon
/// by the spinning field and strike the trailing face; above the crossover
/// energy their drift against the spin outruns the moon's lag and they
/// strike the leading face.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct MoonGround {
    pub moon: String,
    pub distance_m: f64,
    /// Electron energy arriving, W/m², averaged over the globe, and over
    /// each hemisphere centred on the trailing and the leading apex.
    pub electrons_w_m2: f64,
    pub electrons_trailing_w_m2: f64,
    pub electrons_leading_w_m2: f64,
    /// Electron energy, keV, whose drift keeps pace with the moon (0: none,
    /// all go to one face).
    pub crossover_kev: f64,
    /// Hot ion energy arriving, W/m², likewise (PL2, from the hot ions).
    #[serde(default)]
    pub ions_w_m2: f64,
    #[serde(default)]
    pub ions_trailing_w_m2: f64,
    #[serde(default)]
    pub ions_leading_w_m2: f64,
    /// A moon with its own field keeps the host's particles off its
    /// equator: the latitude, degrees, below which its field lines close
    /// (0: no field of its own), and the share of the ground so shielded.
    /// The energies above are already globe means after the shield; the
    /// open polar caps get them divided by (1 - shielded_share).
    #[serde(default)]
    pub shield_latitude_deg: f64,
    #[serde(default)]
    pub shielded_share: f64,
    /// Cold disc ions landing on the trailing hemisphere, kg/m²/s, their
    /// mean mass (u) and the disc's density there, kg/m³ (design 4.9: Io's
    /// sulphur onto Europa).
    #[serde(default)]
    pub cold_ions_trailing_kg_m2_s: f64,
    #[serde(default)]
    pub cold_ion_mass_u: f64,
    #[serde(default)]
    pub cold_density_kg_m3: f64,
}

/// Electrons onto each moon inside `belts` (needs the planet's mass for
/// the moons' orbital speeds and its spin).
pub(crate) fn moon_grounds(
    b: &Body,
    bs: &BeltSettings,
    belts: &Belts,
    q: &Electron,
) -> Vec<MoonGround> {
    let r = b.radius_m;
    if b.spin_period_s <= 0.0 || b.gm_m3_s2 <= 0.0 || b.moment_a_m2 <= 0.0 {
        return vec![];
    }
    let spin_rate = 2.0 * m::PI / b.spin_period_s;
    let b0 = MU0 * b.moment_a_m2 / (4.0 * m::PI * r * r * r);
    let mc2 = q.mass_kg * crate::constant("c") * crate::constant("c");
    let pv_of = |e_kev: f64| {
        let g = 1.0 + e_kev * 1e3 * q.charge_c / mc2;
        (g * g - 1.0) / g * mc2
    };
    let kev_m2 = 1e3 * q.charge_c * 1e4;
    let edges = &belts.fill_grid_kev;
    let mut out = vec![];
    for mo in &b.moons {
        let a = mo.orbit_m;
        if a <= belts.inner_m || a >= belts.outer_m || edges.len() < 2 {
            continue;
        }
        let l = a / r;
        let lag = spin_rate - m::sqrt(b.gm_m3_s2 / (a * a * a));
        let rel = |e_kev: f64| lag + drift_rate(q, b0, r, l, pv_of(e_kev), b.polarity);
        let bands = bands_of(belts, bs, a, edges, None);
        let (mut trail, mut lead) = (0.0, 0.0);
        for band in &bands {
            let mid = m::sqrt(band.from_kev * band.to_kev);
            let w = band.incident_kev_cm2_s * kev_m2;
            if rel(mid) >= 0.0 {
                trail += w;
            } else {
                lead += w;
            }
        }
        // The crossover, by halving in log energy, where the sign changes.
        let (mut lo, mut hi) = (1.0_f64, 1e7_f64);
        let crossover = if rel(lo) * rel(hi) < 0.0 {
            for _ in 0..60 {
                let mid = m::sqrt(lo * hi);
                if rel(mid) * rel(lo) > 0.0 {
                    lo = mid;
                } else {
                    hi = mid;
                }
            }
            m::sqrt(lo * hi)
        } else {
            0.0
        };
        out.push(MoonGround {
            moon: mo.address.clone(),
            distance_m: a,
            electrons_w_m2: trail + lead,
            electrons_trailing_w_m2: 2.0 * trail,
            electrons_leading_w_m2: 2.0 * lead,
            crossover_kev: crossover,
            ..MoonGround::default()
        });
    }
    out
}
