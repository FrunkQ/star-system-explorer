//! The ground's laws, asked of the physics in force (RB6). Every law here is
//! a formula block of the base pack; this file only holds them for a loop
//! and names their answers, so an edit to a block reaches the ground.

use crate::impacts::ImpactSettings;
use sse_physics::{FixedLaw, Law};
use std::sync::Arc;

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

/// A held block with the inputs a loop never changes fixed, one answer a time.
#[derive(Clone)]
pub(crate) struct Fixed(Arc<FixedLaw>);

/// The block held with these inputs fixed and the rest (`None`) left free.
fn law(id: &str, inputs: &[Option<f64>]) -> Fixed {
    let law = held(id).fixed(inputs);
    Fixed(Arc::new(law.unwrap_or_else(|e| panic!("{e}"))))
}

impl Fixed {
    /// Its answer at the inputs left free, in port order (0 where the block
    /// refuses them, as [`ask`]).
    pub(crate) fn ask(&self, free: &[f64]) -> f64 {
        let mut out = [0.0];
        match self.0.run_into(free, &mut out) {
            Ok(()) => out[0],
            Err(_) => 0.0,
        }
    }
}

impl std::fmt::Debug for Fixed {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Fixed")
    }
}

/// N(>1 km) per km² a burst has made by a date in Myr: when it starts, all it
/// makes and how fast it fades are the burst's own.
pub(crate) fn burst_count(start: f64, total: f64, efold: f64) -> Fixed {
    let x = [None, Some(start), Some(total), Some(efold)];
    law("sse.crater.burst_count", &x)
}

/// A stretch of a world's history: from and to, Myr, its regime, and the
/// heat flow at its start and its end, W/m².
pub(crate) type Span = (f64, f64, String, f64, f64);

/// The heat flow at a date, Myr, from a world's spans, by the one law for
/// heat between two dates (`sse.heat.flow_between`, held as `law`).
pub(crate) fn heat_at(law: &Law, spans: &[Span], t: f64) -> f64 {
    let Some((from, to, _, then, later)) = spans.iter().find(|x| t >= x.0 && t <= x.1) else {
        return 0.0;
    };
    let way = if to > from {
        (t - from) / (to - from)
    } else {
        0.0
    };
    ask(law, &[*then, *later, way])
}

/// The heat flow at many dates of one span, Myr: [`heat_at`]'s own answers,
/// with the law run down the whole list at once.
pub(crate) fn heat_through(law: &Law, span: &Span, at: &[f64]) -> Vec<f64> {
    let (from, to, _, then, later) = span;
    let way: Vec<f64> = at.iter().map(|t| (t - from) / (to - from)).collect();
    let mut out = vec![0.0; at.len()];
    match law.run_many(&[&[*then], &[*later], &way], &mut out) {
        Ok(()) => out,
        Err(_) => vec![0.0; at.len()],
    }
}

/// How tall bumps finer than a real map are, asked by the map's steepness and
/// their width, m.
pub(crate) fn unseen_height(f: &crate::measured::FillRule) -> Fixed {
    let x = [None, Some(f.corner_m), None, Some(f.hurst)];
    law("sse.surface.unseen_height", &x)
}

/// How tall worn pits `width_m` across stand, asked by how rough the map is here against the world's roughest ground.
/// `fallen` craters the map could show have fallen since the world formed and `since_lava` since its lava plains, and
/// `fallen_here` of this width, each over the number that fills the ground.
pub(crate) fn pit_height(
    relief: f64,
    width_m: f64,
    fallen: f64,
    since_lava: f64,
    fallen_here: f64,
) -> Fixed {
    let x = [relief, width_m, fallen, since_lava, fallen_here].map(Some);
    let x = [None, x[0], x[1], x[2], x[3], x[4]];
    law("sse.crater.pit_height", &x)
}

/// The most octaves of generated detail a height is ever read with.
const MOST_OCTAVES: u32 = 40;

/// Every octave of a world's generated detail: its width, radians, and its
/// height, m, on ground of this relief.
pub(crate) fn octaves(a: &crate::atlas::AtlasSettings, relief_m: f64) -> Vec<(f64, f64)> {
    let law = held("sse.surface.bump_height");
    (0..MOST_OCTAVES)
        .map(|k| {
            let width = a.detail_wavelength_rad / (1u64 << k) as f64;
            let x = [a.detail_amplitude, relief_m, k as f64, a.detail_hurst];
            (width, ask(&law, &x))
        })
        .collect()
}

/// The laws every crater draw asks, held together. They belong to the
/// physics they were taken under, as the crater field that keeps them does
/// (its cache is named by that physics).
#[derive(Clone, Debug)]
pub(crate) struct CraterLaws {
    /// The Moon's N(>1 km) per km² by a date, Gyr.
    pub(crate) moon: Fixed,
    size: Fixed,
    saturation: Law,
    survivor: Law,
    draw: Law,
    renewals: Law,
    none: Law,
    fading: Law,
    fading_time: Law,
    creep_done: Law,
    shape: Law,
    ice: Law,
    roof: Law,
    /// Heat flow between two dates.
    pub(crate) heat: Law,
}

impl CraterLaws {
    pub(crate) fn take(s: &ImpactSettings) -> Self {
        let (small, large) = (Some(s.sfd_slope_small), Some(s.sfd_slope_large));
        CraterLaws {
            moon: law("sse.crater.moon_count", &s.moon_clock()),
            size: law(
                "sse.crater.size_law",
                &[None, small, large, Some(s.sfd_break_km)],
            ),
            saturation: held("sse.crater.saturation"),
            survivor: held("sse.chance.survivor_time"),
            draw: held("sse.chance.power_law_size"),
            renewals: held("sse.chance.renewals"),
            none: held("sse.chance.none_happen"),
            fading: held("sse.crater.fading"),
            fading_time: held("sse.crater.fading_time"),
            creep_done: held("sse.crater.creep_done"),
            shape: held("sse.crater.fresh_shape"),
            ice: held("sse.crater.ice_gives_way"),
            roof: held("sse.crater.roof_cut"),
            heat: held("sse.heat.flow_between"),
        }
    }

    /// N(>D) / N(>1 km) of what is made.
    pub(crate) fn size_law(&self, d_km: f64) -> f64 {
        self.size.ask(&[d_km])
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
    pub(crate) fn fading_time(&self, s: &ImpactSettings, d_m: f64, k: f64) -> f64 {
        let x = [d_m, k, s.degrade_coeff, s.ghost_fraction];
        ask(&self.fading_time, &x)
    }

    /// How far soil has crept, m²: (stirred creep today, steady creep, craters
    /// made since, craters made each second now, seconds since).
    pub(crate) fn creep_done(&self, x: [f64; 5]) -> f64 {
        ask(&self.creep_done, &x)
    }

    /// A new crater's (form, depth, rim, peak), metres.
    pub(crate) fn fresh_shape(
        &self,
        s: &ImpactSettings,
        ground: &CraterGround,
        d_km: f64,
    ) -> (&'static str, f64, f64, f64) {
        fresh_shape(&self.shape, &self.ice, s, ground, d_km)
    }

    /// Ground cut deeper than a roof by `n` craters per km².
    pub(crate) fn roof_cut(&self, n: f64, d_km: f64, depth_m: f64, roof_m: f64) -> f64 {
        ask(&self.roof, &[n, d_km, depth_m, roof_m])
    }
}

/// The ground a crater is made in: the pull there, how deep it is ice, and
/// what its rock and its ice bear.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct CraterGround {
    pub gravity: f64,
    /// How deep the ground is ice, km (0: rock).
    pub ice_km: f64,
    pub rock: crate::core::Bearing,
    pub ice: crate::core::Bearing,
}

impl CraterGround {
    pub fn new(gravity: f64, ice_km: f64) -> Self {
        let (rock, ice) = crate::core::Bearing::in_force();
        CraterGround {
            gravity,
            ice_km,
            rock,
            ice,
        }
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

/// A new crater's (form, depth, rim, peak) from the held shape block, and the
/// one that says how icy ground gives way.
pub(crate) fn fresh_shape(
    law: &Law,
    ice: &Law,
    s: &ImpactSettings,
    ground: &CraterGround,
    d_km: f64,
) -> (&'static str, f64, f64, f64) {
    let in_ice = [
        d_km,
        ground.ice_km,
        ground.rock.strength,
        ground.rock.density,
        ground.ice.strength,
        ground.ice.density,
    ];
    let [ice_share, give_way] = ask_all(ice, &in_ice);
    let x = [
        d_km,
        ground.gravity,
        s.g_ref_m_s2,
        s.simple_complex_km,
        s.peak_ring_km,
        s.multi_ring_km,
        ice_share,
        give_way,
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
    gravel: Law,
}

impl LandLaws {
    pub(crate) fn take() -> Self {
        LandLaws {
            share: held("sse.chance.power_law_share"),
            draw: held("sse.chance.power_law_size"),
            abundance: held("sse.landform.abundance_factor"),
            softening: held("sse.landform.softening"),
            relief: held("sse.landform.relief_at_size"),
            gravel: held("sse.surface.river_gravel"),
        }
    }

    /// The typical stone on a river's bed where the ground slopes `deg`, m.
    pub(crate) fn gravel(&self, g: &crate::ground::Grains, deg: f64) -> f64 {
        ask(&self.gravel, &[deg, g.gravel_m, g.gravel_slope_deg])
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
