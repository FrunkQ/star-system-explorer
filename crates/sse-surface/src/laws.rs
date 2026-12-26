//! The ground's laws, asked of the physics in force (RB6). Every law here is
//! a formula block of the base pack; this file only holds them for a loop
//! and names their answers, so an edit to a block reaches the ground.

use crate::impacts::ImpactSettings;
use sse_physics::Law;

/// A block held for a loop. The base pack carries every block named here, so
/// a missing one is a fault in the build, not in anyone's physics.
pub(crate) fn held(id: &str) -> Law {
    sse_physics::law(id).unwrap_or_else(|e| panic!("{e}"))
}

/// A held block's first answer. A block edited into refusing these numbers
/// (a division by zero, say) answers 0: the ground goes without, and the
/// block's own page says why.
pub(crate) fn ask(law: &Law, x: &[f64]) -> f64 {
    law.run1(x).unwrap_or(0.0)
}

/// All a held block's answers, the same way.
pub(crate) fn ask_all<const N: usize>(law: &Law, x: &[f64]) -> [f64; N] {
    let mut out = [0.0; N];
    match law.run_into(x, &mut out) {
        Ok(()) => out,
        Err(_) => [0.0; N],
    }
}

/// One answer of a block asked once (not in a loop).
pub(crate) fn run(id: &str, x: &[f64]) -> f64 {
    ask(&held(id), x)
}

/// The laws every crater draw asks, held together. They belong to the
/// physics they were taken under, as the crater field that keeps them does
/// (its cache is named by that physics).
#[derive(Clone, Debug)]
pub(crate) struct CraterLaws {
    moon: Law,
    size: Law,
    burst: Law,
    saturation: Law,
    survivor: Law,
    draw: Law,
    renewals: Law,
    none: Law,
    fading: Law,
    fading_time: Law,
    shape: Law,
    roof: Law,
}

impl CraterLaws {
    pub(crate) fn take() -> Self {
        CraterLaws {
            moon: held("sse.crater.moon_count"),
            size: held("sse.crater.size_law"),
            burst: held("sse.crater.burst_count"),
            saturation: held("sse.crater.saturation"),
            survivor: held("sse.chance.survivor_time"),
            draw: held("sse.chance.power_law_size"),
            renewals: held("sse.chance.renewals"),
            none: held("sse.chance.none_happen"),
            fading: held("sse.crater.fading"),
            fading_time: held("sse.crater.fading_time"),
            shape: held("sse.crater.fresh_shape"),
            roof: held("sse.crater.roof_cut"),
        }
    }

    /// The Moon's N(>1 km) per km², from its making to `t_myr`.
    pub(crate) fn moon_count(&self, s: &ImpactSettings, t_myr: f64) -> f64 {
        let x = [
            t_myr / 1000.0,
            s.chron_a,
            s.chron_b,
            s.chron_c,
            s.chron_ref_gyr,
        ];
        ask(&self.moon, &x)
    }

    /// N(>D) / N(>1 km) of what is made.
    pub(crate) fn size_law(&self, s: &ImpactSettings, d_km: f64) -> f64 {
        let x = [d_km, s.sfd_slope_small, s.sfd_slope_large, s.sfd_break_km];
        ask(&self.size, &x)
    }

    /// N(>1 km) per km² a burst has made by `t` Myr.
    pub(crate) fn burst_count(&self, t: f64, start: f64, total: f64, efold: f64) -> f64 {
        ask(&self.burst, &[t, start, total, efold])
    }

    /// Crowded ground's (kept, spared, fill) for `made` craters per km² at
    /// least `d_km` across.
    pub(crate) fn saturation(&self, s: &ImpactSettings, made: f64, d_km: f64) -> Crowding {
        let [kept, spared, fill, limit] = ask_all(&self.saturation, &[made, d_km, s.saturation_n1]);
        Crowding {
            kept,
            spared,
            fill,
            limit,
        }
    }

    /// Renewals between the start and a survivor's making.
    pub(crate) fn survivor_time(&self, whole: f64, spared: f64, u: f64) -> f64 {
        ask(&self.survivor, &[whole, spared, u])
    }

    /// A size in [lo, hi) of a power law.
    pub(crate) fn power_law_size(&self, lo: f64, hi: f64, slope: f64, u: f64) -> f64 {
        ask(&self.draw, &[lo, hi, slope, u])
    }

    /// Renewals of the ground expected in each `dt` Myr at a list of heat
    /// flows.
    pub(crate) fn renewals(
        &self,
        s: &ImpactSettings,
        r: &crate::impacts::Renewal,
        dt: f64,
        q: &[f64],
    ) -> Vec<f64> {
        let x: [&[f64]; 5] = [&[dt], q, &[r.q_ref_w_m2], &[s.resurface_exponent], &[r.myr]];
        let mut out = vec![0.0; q.len()];
        if self.renewals.run_many(&x, &mut out).is_err() {
            out.fill(0.0);
        }
        out
    }

    /// The chance that none of `n` expected events happens.
    pub(crate) fn none_happen(&self, n: f64) -> f64 {
        ask(&self.none, &[n])
    }

    /// (share of new relief left, relief that still shows).
    pub(crate) fn fading(&self, s: &ImpactSettings, creep_m2: f64, d_m: f64) -> (f64, f64) {
        let x = [creep_m2, d_m, s.degrade_coeff, s.ghost_fraction];
        let [fresh, shows] = ask_all(&self.fading, &x);
        (fresh, shows)
    }

    /// Myr a crater lasts before it is a ghost, at a creep rate in m² per Myr.
    pub(crate) fn fading_time(&self, s: &ImpactSettings, d_m: f64, creep_m2_myr: f64) -> f64 {
        let x = [d_m, creep_m2_myr, s.degrade_coeff, s.ghost_fraction];
        ask(&self.fading_time, &x)
    }

    /// A new crater's (form, depth, rim, peak), metres.
    pub(crate) fn fresh_shape(
        &self,
        s: &ImpactSettings,
        g: f64,
        d_km: f64,
    ) -> (&'static str, f64, f64, f64) {
        fresh_shape(&self.shape, s, g, d_km)
    }

    /// Ground cut deeper than a roof by `n` craters per km².
    pub(crate) fn roof_cut(&self, n: f64, d_km: f64, depth_m: f64, roof_m: f64) -> f64 {
        ask(&self.roof, &[n, d_km, depth_m, roof_m])
    }
}

/// What crowded ground shows of the craters made on it.
pub(crate) struct Crowding {
    /// Craters kept per km².
    pub kept: f64,
    /// The chance ground this wide has had none since.
    pub spared: f64,
    /// Craters made over the most the ground can hold.
    pub fill: f64,
    /// The most the ground can hold per km².
    pub limit: f64,
}

/// A crater's form as the ground names it, from the shape block's number.
const FORMS: [&str; 4] = ["bowl", "central-peak", "peak-ring", "multi-ring"];

/// The shape block's number for a crater's form.
pub(crate) fn form_number(form: &str) -> u8 {
    FORMS.iter().position(|f| *f == form).unwrap_or(0) as u8
}

/// A new crater's (form, depth, rim, peak) from the held shape block.
pub(crate) fn fresh_shape(
    law: &Law,
    s: &ImpactSettings,
    g: f64,
    d_km: f64,
) -> (&'static str, f64, f64, f64) {
    let x = [
        d_km,
        g,
        s.g_ref_m_s2,
        s.simple_complex_km,
        s.peak_ring_km,
        s.multi_ring_km,
    ];
    let [depth, rim, peak, form] = ask_all(law, &x);
    (FORMS[(form as usize).min(3)], depth, rim, peak)
}

/// The laws a landform choice asks in every cell, held together.
#[derive(Clone, Debug)]
pub(crate) struct LandLaws {
    share: Law,
    draw: Law,
    abundance: Law,
    softening: Law,
    relief: Law,
}

impl LandLaws {
    pub(crate) fn take() -> Self {
        LandLaws {
            share: held("sse.chance.power_law_share"),
            draw: held("sse.chance.power_law_size"),
            abundance: held("sse.landform.abundance_factor"),
            softening: held("sse.landform.softening"),
            relief: held("sse.landform.relief_at_size"),
        }
    }

    /// The share of sizes from `least` to `most` that falls in [lo, hi).
    pub(crate) fn share(&self, least: f64, most: f64, lo: f64, hi: f64, slope: f64) -> f64 {
        ask(
            &self.share,
            &[least, most, lo.max(least), hi.min(most), slope],
        )
    }

    /// A size in [lo, hi) of a power law.
    pub(crate) fn size(&self, lo: f64, hi: f64, slope: f64, u: f64) -> f64 {
        ask(&self.draw, &[lo, hi, slope, u])
    }

    /// How many times commoner a landform is for one condition here.
    pub(crate) fn abundance(&self, here: f64, reference: f64, power: f64) -> f64 {
        ask(&self.abundance, &[here, reference, power])
    }

    /// The sharpness left after `age` Myr.
    pub(crate) fn softening(&self, age: f64, time: f64) -> f64 {
        ask(&self.softening, &[age, time])
    }

    /// The land's own relief over a width.
    pub(crate) fn relief(&self, roughness: f64, size: f64, mapped: f64, hurst: f64) -> f64 {
        ask(&self.relief, &[roughness, size, mapped, hurst])
    }
}
