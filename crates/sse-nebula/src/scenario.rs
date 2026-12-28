//! The golden scenario (`tests/golden/nebulae.json`): a planetary nebula and
//! two supernova remnants from pinned inputs, run natively and in the browser
//! harness (sse-harness-wasm) so every device is shown to give the same bits.

use crate::*;

pub(crate) const RSUN: f64 = sse_core::sheet::R_SUN;

/// The scenario's draw seed.
pub fn seed() -> Seed {
    Seed::from_text("nebula-tests")
}

/// A star dying as a planetary nebula, with or without a companion.
pub fn ring(companion: bool) -> PnInput {
    PnInput {
        address: "u:t/sys:0/star:0/nebula:0".into(),
        star: "u:t/sys:0/star:0".into(),
        died_at_s: 1e17,
        core_teff_k: 100_000.0,
        core_radius_m: 0.05 * RSUN,
        envelope_kg: 0.3 * MSUN_KG,
        ambient_h_m3: 1e6,
        companion,
        fast_spin: false,
        axis: None,
    }
}

/// A supernova remnant: core collapse or type Ia, in `n_cc` hydrogen per cm3.
pub fn snr(cc: bool, n_cc: f64) -> SnrInput {
    SnrInput {
        address: "u:t/sys:1/nebula:0".into(),
        star: "u:t/sys:1/star:0".into(),
        exploded_at_s: 0.0,
        core_collapse: cc,
        energy_j: 1e44,
        ejecta_kg: if cc { 5.0 } else { 1.4 } * MSUN_KG,
        ambient_h_m3: n_cc * 1e6,
        remnant: cc.then(|| "u:t/sys:1/star:0".to_string()),
    }
}

/// The golden: pinned descriptors of the three nebulae.
pub fn golden() -> serde_json::Value {
    let pn = planetary_nebula(
        &seed(),
        &ring(true),
        &PnSettings::default(),
        1e17 + 4000.0 * YEAR_S,
    )
    .expect("golden nebula");
    let rem = supernova_remnant(
        &seed(),
        &snr(true, 1.0),
        &SnrSettings::default(),
        20_000.0 * YEAR_S,
    )
    .expect("golden nebula");
    let ia = supernova_remnant(
        &seed(),
        &snr(false, 0.1),
        &SnrSettings::default(),
        400.0 * YEAR_S,
    )
    .expect("golden nebula");
    serde_json::json!({ "pn": pn, "cc": rem, "ia": ia })
}
