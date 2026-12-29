//! The golden scenario (`tests/golden/survey.json`): the Sun with Earth and
//! Jupiter watched for twelve years from 10 pc, run natively and in the
//! browser harness (sse-harness-wasm) so every device is shown to give the same bits.

use crate::*;

pub const AU: f64 = sse_core::quantity::consts::AU;
pub const PC: f64 = sse_core::sheet::PC;
pub const MSUN: f64 = sse_core::sheet::M_SUN;
pub const MEARTH: f64 = sse_core::sheet::M_EARTH;
pub const MJUP: f64 = sse_core::sheet::M_JUP;

pub fn sun() -> Star {
    Star {
        address: "u:sol/sys:0/star:0".into(),
        mass_kg: MSUN,
        radius_m: sse_core::sheet::R_SUN,
        visible_w: 0.437_75 * sse_core::sheet::L_SUN,
        activity_ppm_hr: 15.0,
        rv_jitter_m_s: 1.0,
        timing_precision_s: None,
    }
}

pub fn planets() -> Vec<Planet> {
    let deg = sse_core::math::PI / 180.0;
    vec![
        Planet {
            address: "u:sol/sys:0/body:2".into(),
            name: Some("Earth".into()),
            mass_kg: MEARTH,
            radius_m: sse_core::sheet::R_EARTH_MEAN,
            a_m: AU,
            e: 0.0167,
            i_rad: 0.0,
            node_rad: 0.0,
            phase_rad: 0.3,
            geometric_albedo: 0.434,
        },
        Planet {
            address: "u:sol/sys:0/body:4".into(),
            name: Some("Jupiter".into()),
            mass_kg: MJUP,
            radius_m: sse_core::sheet::R_JUP_MEAN,
            a_m: 5.2026 * AU,
            e: 0.0489,
            i_rad: 1.303 * deg,
            node_rad: 100.464 * deg,
            phase_rad: 2.0,
            geometric_albedo: 0.538,
        },
    ]
}

pub fn observer(direction: [f64; 3]) -> Observer {
    Observer {
        direction,
        distance_m: 10.0 * PC,
    }
}

pub fn spectro_astro() -> Instrument {
    Instrument {
        name: "spectrograph and astrometric array".into(),
        aperture_m: 4.0,
        efficiency: 0.5,
        photometric_floor_ppm_hr: 1000.0,
        rv_precision_m_s: Some(1.0),
        astrometric_precision_uas: Some(20.0),
        contrast_floor: None,
        imaging_wavelength_m: 1.6e-6,
        visits_per_day: 0.2,
        duty_cycle: 0.0,
    }
}

/// The golden: twelve years of radial velocity and astrometry on the Sun.
pub fn golden() -> SurveyResult {
    run(&Survey {
        star: sun(),
        planets: planets(),
        observer: observer([0.6, 0.0, 0.8]),
        instrument: spectro_astro(),
        watch_s: 12.0 * YEAR,
        settings: None,
    })
}
