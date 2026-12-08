//! Hot haloes: how fast their gas cools onto the galaxy (Henriques et al.
//! 2015, Supplementary Material section 1.4, after White and Frenk 1991),
//! and how much a black hole's jets heat it back (Croton et al. 2006,
//! section 3.4).
//!
//! The hot gas sits in an isothermal sphere out to the virial radius at the
//! virial temperature T = 35.9 (V_200 / km s^-1)^2 K. Its cooling time at
//! radius r is t_cool = 3 mu m_H k T / (2 rho(r) Lambda(T, Z)), with
//! Lambda the collisional-equilibrium cooling function of Sutherland and
//! Dopita 1993. The cooling radius is where t_cool equals the halo's
//! dynamical time t_dyn = R_200 / V_200. Inside a cooling radius beyond the
//! virial radius the gas falls in cold, all of it in one dynamical time
//! (rapid infall); otherwise a cooling flow brings
//! M_hot (r_cool / R_200) / t_dyn.
//!
//! Radio mode: the black hole swallows hot gas at
//! kappa (M_bh / 1e8) (f_hot / 0.1) (V_200 / 200 km/s)^3 suns a year
//! (Croton et al. 2006, equation 10), and the jets' energy (efficiency eta
//! of the rest mass) stops 2 eta c^2 / V_200^2 times that from cooling
//! (their equations 11 and 12). Once cooling is stopped the hole is starved too, so it
//! never takes more than it takes to stop the flow. Only a settled hot
//! atmosphere (cooling radius inside the virial radius) is heated: cold
//! infall goes straight through (Bower et al. 2006).

use serde::{Deserialize, Serialize};
use sse_core::math as m;

/// The cooling function table and the radio-mode settings.
#[derive(Clone, PartialEq, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct CoolingParams {
    /// Mean mass per particle of ionised gas, in proton masses.
    pub mu: f64,
    /// Electrons times ions per (rho / m_p)^2 in fully ionised gas of
    /// hydrogen share 0.75: 0.875 x 0.8125. Lambda_N is normalised on
    /// n_e n_t, so the cooling time is (3/2) n k T / (n_e n_t Lambda_N).
    #[serde(default = "ion_pairs_default")]
    pub ion_pairs: f64,
    /// The metal mass fraction the table's [Fe/H] = 0 row stands for: the
    /// solar abundances of Anders and Grevesse 1989 that Sutherland and
    /// Dopita 1993 use.
    pub solar_z: f64,
    /// log10 T of the table's first column and the step between columns.
    pub log_t_min: f64,
    pub log_t_step: f64,
    /// [Fe/H] of each row.
    pub feh: Vec<f64>,
    /// log10 of the normalised net cooling function Lambda_N (erg cm^3 s^-1),
    /// collisional ionisation equilibrium, Sutherland and Dopita 1993
    /// (ApJS 88, 253), files m-30 to m+05.cie, column "log(lambda norm)",
    /// every second temperature from 10^4.5 to 10^8.5 K. Beyond the table
    /// the nearest entry stands.
    pub log_lambda: Vec<Vec<f64>>,
    /// Radio-mode accretion: suns a year at M_bh 1e8, a hot gas share of
    /// the halo of 0.1 and V_200 200 km/s. Croton et al. 2006 (Table 1)
    /// fitted 6e-6 (plausible 4 to 8e-6) inside their own model; ours is
    /// fitted the same way, to the stellar-to-halo mass relation of
    /// Behroozi et al. 2019: 5e-5 puts every halo mass from 3e10 to 1e14
    /// within a factor 1.7 (3e-5 leaves 3e12 haloes forming stars at 5 suns
    /// a year; 1e-4 starves 1e13 by 2x). Below about 1e12 the hot gas cools
    /// inside a dynamical time and jets do not reach it. Fudge register: a
    /// calibrated number, as in every semi-analytic model.
    pub k_agn: f64,
    /// Share of the swallowed rest mass that heats the hot gas
    /// (Croton et al. 2006, equation 11).
    pub radio_efficiency: f64,
}

impl Default for CoolingParams {
    fn default() -> Self {
        CoolingParams {
            mu: 0.59,
            ion_pairs: ion_pairs_default(),
            solar_z: 0.019,
            log_t_min: 4.5,
            log_t_step: 0.1,
            feh: vec![-3.0, -2.0, -1.5, -1.0, -0.5, 0.0, 0.5],
            log_lambda: vec![
                vec![
                    -22.45, -22.62, -22.69, -22.45, -22.21, -22.31, -22.51, -22.67, -22.80, -22.90,
                    -23.06, -23.16, -23.22, -23.26, -23.30, -23.31, -23.32, -23.31, -23.30, -23.30,
                    -23.28, -23.25, -23.22, -23.19, -23.16, -23.12, -23.09, -23.05, -23.01, -22.96,
                    -22.92, -22.88, -22.84, -22.79, -22.75, -22.70, -22.66, -22.61, -22.57, -22.52,
                    -22.47,
                ],
                vec![
                    -22.42, -22.54, -22.54, -22.32, -22.12, -22.17, -22.28, -22.33, -22.34, -22.38,
                    -22.67, -22.90, -22.95, -23.01, -23.14, -23.18, -23.20, -23.20, -23.21, -23.24,
                    -23.24, -23.22, -23.20, -23.17, -23.14, -23.11, -23.07, -23.04, -23.00, -22.96,
                    -22.92, -22.88, -22.83, -22.79, -22.75, -22.70, -22.66, -22.61, -22.56, -22.52,
                    -22.47,
                ],
                vec![
                    -22.35, -22.39, -22.31, -22.12, -21.95, -21.96, -21.99, -21.96, -21.93, -21.95,
                    -22.29, -22.57, -22.63, -22.70, -22.90, -22.97, -23.01, -23.00, -23.04, -23.12,
                    -23.15, -23.15, -23.15, -23.13, -23.10, -23.08, -23.05, -23.02, -22.99, -22.95,
                    -22.91, -22.87, -22.83, -22.78, -22.74, -22.70, -22.65, -22.61, -22.56, -22.52,
                    -22.47,
                ],
                vec![
                    -22.19, -22.11, -21.95, -21.77, -21.64, -21.60, -21.58, -21.52, -21.46, -21.48,
                    -21.84, -22.15, -22.20, -22.28, -22.53, -22.63, -22.68, -22.67, -22.75, -22.88,
                    -22.95, -22.99, -23.01, -23.02, -23.01, -22.99, -22.98, -22.97, -22.95, -22.92,
                    -22.89, -22.85, -22.81, -22.77, -22.73, -22.68, -22.64, -22.60, -22.55, -22.51,
                    -22.46,
                ],
                vec![
                    -22.00, -21.85, -21.66, -21.48, -21.35, -21.32, -21.32, -21.26, -21.21, -21.23,
                    -21.60, -21.91, -21.96, -22.03, -22.24, -22.32, -22.34, -22.33, -22.44, -22.63,
                    -22.74, -22.79, -22.83, -22.86, -22.84, -22.83, -22.85, -22.87, -22.87, -22.85,
                    -22.83, -22.80, -22.76, -22.73, -22.69, -22.65, -22.60, -22.56, -22.52, -22.48,
                    -22.43,
                ],
                vec![
                    -21.73, -21.53, -21.32, -21.14, -21.01, -20.99, -21.03, -20.98, -20.96, -20.99,
                    -21.35, -21.66, -21.71, -21.76, -21.93, -21.96, -21.96, -21.94, -22.07, -22.31,
                    -22.44, -22.50, -22.56, -22.60, -22.59, -22.57, -22.62, -22.68, -22.72, -22.73,
                    -22.73, -22.71, -22.68, -22.65, -22.62, -22.58, -22.54, -22.51, -22.47, -22.43,
                    -22.38,
                ],
                vec![
                    -21.30, -21.05, -20.83, -20.66, -20.54, -20.51, -20.55, -20.49, -20.47, -20.50,
                    -20.86, -21.18, -21.22, -21.27, -21.45, -21.48, -21.47, -21.46, -21.59, -21.85,
                    -22.00, -22.07, -22.14, -22.20, -22.18, -22.17, -22.24, -22.35, -22.43, -22.48,
                    -22.50, -22.51, -22.50, -22.48, -22.46, -22.44, -22.41, -22.38, -22.35, -22.32,
                    -22.28,
                ],
            ],
            k_agn: 5.0e-5,
            radio_efficiency: 0.1,
        }
    }
}

/// One step's cooling and heating, in suns per Gyr.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Flow {
    /// Hot gas cooling onto the galaxy, after the jets' heating.
    pub cooling: f64,
    /// Hot gas the black hole swallows.
    pub accretion: f64,
    /// The cooling radius over the virial radius (at least 1: rapid infall).
    pub reach: f64,
}

impl CoolingParams {
    /// log10 Lambda_N at log10 T for a metal mass fraction z, bilinear in
    /// log T and [Fe/H].
    pub fn log_lambda_at(&self, log_t: f64, z: f64) -> f64 {
        let nt = self.log_lambda.first().map_or(0, Vec::len);
        if nt == 0 || self.feh.is_empty() {
            return -23.0;
        }
        let ft = ((log_t - self.log_t_min) / self.log_t_step).clamp(0.0, (nt - 1) as f64);
        let it = (m::floor(ft) as usize).min(nt.saturating_sub(2));
        let wt = (ft - it as f64).clamp(0.0, 1.0);
        let feh = if z > 0.0 {
            m::log10(z / self.solar_z)
        } else {
            f64::NEG_INFINITY
        };
        let row = |r: &Vec<f64>| {
            let a = r[it];
            let b = r[(it + 1).min(nt - 1)];
            a + (b - a) * wt
        };
        let nf = self.feh.len();
        if feh <= self.feh[0] {
            return row(&self.log_lambda[0]);
        }
        if feh >= self.feh[nf - 1] {
            return row(&self.log_lambda[nf - 1]);
        }
        let j = self.feh.partition_point(|f| *f <= feh).clamp(1, nf - 1);
        let (f0, f1) = (self.feh[j - 1], self.feh[j]);
        let w = (feh - f0) / (f1 - f0);
        let (a, b) = (row(&self.log_lambda[j - 1]), row(&self.log_lambda[j]));
        a + (b - a) * w
    }

    /// Cooling of `hot` suns of gas with metal fraction `z` in a halo of
    /// `halo` suns, virial radius `r_kpc` and speed `v_kms`, heated by a
    /// black hole of `bh` suns.
    pub fn flow(&self, halo: f64, r_kpc: f64, v_kms: f64, hot: f64, z: f64, bh: f64) -> Flow {
        use sse_core::sheet::{C, K_B, M_P, M_SUN, PC};
        if hot <= 0.0 || r_kpc <= 0.0 || v_kms <= 0.0 {
            return Flow {
                cooling: 0.0,
                accretion: 0.0,
                reach: 0.0,
            };
        }
        let gyr_s = crate::cosmology::YEAR_S * 1.0e9;
        let r_cm = r_kpc * PC * 1.0e5;
        let t_dyn = r_cm / (v_kms * 1.0e5);
        let temp = 35.9 * v_kms * v_kms;
        let lambda = m::pow(10.0, self.log_lambda_at(m::log10(temp), z));
        let hot_g = hot * M_SUN * 1.0e3;
        let (m_h, k) = (M_P * 1.0e3, K_B * 1.0e7);
        // The radius where the cooling time, (3/2) n k T / (n_e n_t Lambda_N)
        // with n = rho / (mu m_p), equals the dynamical time, in an
        // isothermal hot halo rho = M / (4 pi R r^2) (Henriques et al. 2015
        // S3 to S7; the L-Galaxies code's rho_rcool = m_p k T / (0.28086 t
        // Lambda), 0.28086 = (2/3) mu n_e n_t / (rho / m_p)^2).
        let f = 2.0 / 3.0 * self.mu * self.ion_pairs;
        let r_cool = m::sqrt(f * t_dyn * hot_g * lambda / (4.0 * m::PI * m_h * k * temp * r_cm));
        let reach = r_cool / r_cm;
        let cool = hot * reach.min(1.0) / (t_dyn / gyr_s);
        // Radio mode, suns per Gyr, and the cooling it stops. Jets heat a
        // settled hot atmosphere only: gas that falls in cold, inside one
        // dynamical time, never sits still to be heated (Bower et al. 2006;
        // Croton et al. 2006, section 3.4; Dekel and Birnboim 2006).
        if reach >= 1.0 {
            return Flow {
                cooling: cool,
                accretion: 0.0,
                reach,
            };
        }
        let f_hot = hot / halo.max(1.0);
        let swallow =
            self.k_agn * 1.0e9 * (bh / 1.0e8) * (f_hot / 0.1) * m::pow(v_kms / 200.0, 3.0);
        let c_kms = C / 1.0e3;
        let stop_per = 2.0 * self.radio_efficiency * c_kms * c_kms / (v_kms * v_kms);
        let (cooling, accretion) = if swallow * stop_per >= cool {
            (0.0, cool / stop_per)
        } else {
            (cool - swallow * stop_per, swallow)
        };
        Flow {
            cooling,
            accretion,
            reach,
        }
    }
}

fn ion_pairs_default() -> f64 {
    0.875 * 0.8125
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn table_reads_back_sutherland_and_dopita() {
        let p = CoolingParams::default();
        // Solar, 10^6 K: log Lambda_N = -21.96 (m-00.cie); [Fe/H] -1 at 10^7 K: -22.99.
        assert!((p.log_lambda_at(6.0, p.solar_z) + 21.96).abs() < 1.0e-9);
        assert!((p.log_lambda_at(7.0, 0.1 * p.solar_z) + 22.99).abs() < 1.0e-9);
        // Halfway in [Fe/H] between -1 and -0.5 at 10^6 K: (-22.63 - 22.32) / 2.
        let z = p.solar_z * m::pow(10.0, -0.75);
        assert!((p.log_lambda_at(6.0, z) + 22.475).abs() < 1.0e-6);
    }

    #[test]
    fn a_milky_way_halo_has_a_cooling_flow() {
        // R_200 206 kpc, V_200 145 km/s, 2e10 suns of hot gas at a tenth
        // solar. By hand: T 7.5e5 K, Lambda_N 3.3e-23 ([Fe/H] -1), t_dyn
        // 1.39 Gyr, rho_rcool = m_p k T / (0.28 t Lambda) = 4.3e-28 g/cm^3
        // against rho0 = M / 4 pi R = 5.0e18 g/cm: r_cool 35 kpc, a sixth
        // of R_200, and the gas cools at about 2.5 suns a year (no hole).
        let p = CoolingParams::default();
        let f = p.flow(1.0e12, 206.0, 145.0, 2.0e10, 0.0019, 0.0);
        assert!((0.15..0.19).contains(&f.reach), "reach {}", f.reach);
        assert!((2.0e9..3.0e9).contains(&f.cooling), "cooling {}", f.cooling);
        // A dwarf halo's gas falls in cold.
        let d = p.flow(2.0e10, 60.0, 50.0, 1.0e9, 0.001, 0.0);
        assert!(d.reach > 1.0, "dwarf reach {}", d.reach);
        // A Milky Way hole (4e6 suns) stops under a tenth of it; a ten-billion-sun
        // hole stops the flow and is starved to what stopping it takes.
        let mw = p.flow(1.0e12, 206.0, 145.0, 2.0e10, 0.0019, 4.0e6);
        assert!(mw.cooling > 0.9 * f.cooling);
        let q = p.flow(1.0e12, 206.0, 145.0, 2.0e10, 0.0019, 1.0e10);
        assert_eq!(q.cooling, 0.0);
        assert!(q.accretion > 0.0 && q.accretion < f.cooling);
    }
}
