//! The golden scenario (`tests/golden/activity.json`): EV Lacertae's activity
//! and a month of its flares on one close planet, run natively and in the
//! browser harness (sse-harness-wasm) so every device is shown to give the same bits.

use crate::*;

/// The scenario's draw seed.
pub fn seed() -> Seed {
    Seed::from_text("activity-tests")
}

/// EV Lacertae: a young, fast-spinning M3.5 red dwarf (4.38-day spin).
pub fn ev_lac() -> Star {
    Star {
        address: "u:t/sys:1/star:0".into(),
        mass_kg: 0.32 * M_SUN,
        radius_m: 0.35 * R_SUN,
        luminosity_w: 0.013 * L_SUN,
        teff_k: 3300.0,
        age_s: 3e8 * JULIAN_YEAR,
        rotation_period_s: Some(4.38 * DAY),
        companion_period_s: None,
        cycle_period_s: None,
    }
}

/// The golden: EV Lac's activity and 30 days of flares on a planet 0.05 AU out.
pub fn golden() -> (Activity, Flares) {
    let s = Settings::default();
    let a = activity(&seed(), &ev_lac(), &s).expect("EV Lac activity");
    let tg = Target {
        address: "u:t/sys:1/body:1".into(),
        distance_m: 0.05 * AU,
        period_s: Some(5.0 * DAY),
        phase_rad: 1.0,
    };
    let day = |x: f64| Instant::from_seconds_f64(x).expect("whole date");
    let f = flares(&seed(), &a, day(0.0), day(30.0 * DAY), 3e24, &[tg], &s).expect("flares");
    (a, f)
}
