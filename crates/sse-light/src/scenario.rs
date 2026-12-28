//! The shipped scenario of the light crate: the black hole fixture bodies
//! of exotic objects design 3.4 (XO2 and XO3), read by the kernel's
//! `read_light_paths` as fixture `black-holes`.

use crate::feed::{Compact, FeedSource};
use crate::paths::{PathsAsk, Viewer};
use crate::{C, G, K_B};
use sse_core::math as m;

/// The light model of the physics in force: this crate's one reader of it.
pub(crate) fn light_model() -> std::sync::Arc<crate::emit::Model> {
    crate::emit::Model::base()
}

const PC: f64 = sse_core::sheet::PC;

/// The three fixture bodies of design 3.4, each standing for a column of
/// its table (kernel fixture `black-holes`). Rates are stated in kg/s
/// with what they come to; masses in Suns.
pub fn fixtures() -> Vec<PathsAsk> {
    let msun = sse_core::sheet::M_SUN;
    let m_p = sse_core::sheet::M_P;
    vec![
        PathsAsk {
            address: "fixture/stellar-hole".into(),
            name: Some("Stellar black hole, 10 Suns, well fed".into()),
            body: Compact {
                mass_kg: 10.0 * msun,
                radius_m: 0.0,
                spin: 0.0,
                magnetic_moment_a_m2: 0.0,
            },
            // 2.4e15 kg/s is 3.8e-8 Suns a year, about a tenth of its
            // Eddington rate; a Sun-like donor 4e9 m away (an orbit of about
            // half a day, its lobe about 1.2 Sun radii), like the low-mass
            // X-ray binaries.
            feed: Some(FeedSource::Companion {
                rate_kg_s: 2.4e15,
                separation_m: 4e9,
                donor_mass_kg: msun,
                donor: Some("a Sun-like companion overflowing its lobe".into()),
            }),
            // Luminet's view, 10° above the disc's plane.
            viewer: Viewer {
                distance_m: 2000.0 * PC,
                tilt_deg: 80.0,
            },
            about: Some("design 3.4, first column: an X-ray binary".into()),
        },
        PathsAsk {
            address: "fixture/quasar".into(),
            name: Some("Supermassive black hole, 100 million Suns, well fed".into()),
            body: Compact {
                mass_kg: 1e8 * msun,
                radius_m: 0.0,
                spin: 0.0,
                magnetic_moment_a_m2: 0.0,
            },
            // 7.3e22 kg/s is about 1.2 Suns a year, a third of its
            // Eddington rate.
            feed: Some(FeedSource::Given {
                rate_kg_s: 7.3e22,
                outer_m: 1000.0 * G * 1e8 * msun / (C * C),
                why: "Fed from its galaxy at a stated rate; the disc is cut off at a thousand gravitational radii, about where a quasar's disc grows heavy enough to break up into stars (a stated edge until a self-gravity block lands; Goodman 2003, unverified).".into(),
            }),
            viewer: Viewer {
                distance_m: 1e9 * PC,
                tilt_deg: 30.0,
            },
            about: Some("design 3.4, second column: a quasar".into()),
        },
        PathsAsk {
            address: "fixture/starved-nucleus".into(),
            name: Some("Starved galactic centre, 4.15 million Suns".into()),
            body: Compact {
                mass_kg: 4.15e6 * msun,
                radius_m: 0.0,
                spin: 0.0,
                magnetic_moment_a_m2: 0.0,
            },
            // Hot gas round the Milky Way's centre: 130 particles per cm³
            // (mean mass 0.6 proton masses) at 1.3e7 K, γ = 5/3 (Baganoff
            // et al. 2003, unverified).
            feed: Some(FeedSource::Surroundings {
                gas_density_kg_m3: 130e6 * 0.6 * m_p,
                sound_speed_m_s: m::sqrt(5.0 / 3.0 * K_B * 1.3e7 / (0.6 * m_p)),
                relative_speed_m_s: 0.0,
            }),
            viewer: Viewer {
                distance_m: 8200.0 * PC,
                tilt_deg: 30.0,
            },
            about: Some("design 3.4, third column: the Milky Way's centre".into()),
        },
    ]
}

// ---- Goldens: run natively and in the browser harness (sse-harness-wasm) ----------

const M_SUN_GOLDEN: f64 = sse_core::sheet::M_SUN;
const JULIAN_YEAR: f64 = sse_core::quantity::consts::JULIAN_YEAR;

fn blackbody(t_k: f64, area: f64) -> crate::LightDescription {
    let mut d = crate::LightDescription::new("test");
    d.parts.push(crate::Part::Thermal {
        t_k,
        area_m2: area,
        emissivity: 1.0,
        cause: "test".into(),
    });
    d
}

/// Every published number is the same on every device: a pinned set of
/// descriptions, published, must match the golden file byte for byte.
pub fn golden() -> serde_json::Value {
    let t = crate::LightTable::base();
    let r = sse_core::sheet::R_SUN;
    let sun = blackbody(sse_core::sheet::T_SUN, 4.0 * m::PI * r * r);
    let dust = blackbody(20.0, 1e30);
    let mass = 10.0 * M_SUN_GOLDEN;
    let r_in = 6.0 * G * mass / (C * C);
    let mut bh = crate::LightDescription::new("bh");
    bh.parts.push(crate::Part::Disc {
        mass_kg: mass,
        accretion_kg_s: 1e-8 * M_SUN_GOLDEN / JULIAN_YEAR,
        r_inner_m: r_in,
        r_outer_m: 1e5 * r_in,
        cause: "golden".into(),
    });
    let mut radio = crate::LightDescription::new("radio");
    radio.parts.push(crate::Part::PowerLaw {
        power_w: 1e11,
        from_m: 7.0,
        to_m: 300.0,
        alpha: 0.0,
        cause: "golden".into(),
    });
    radio.lines.push(crate::LineEmission {
        line: "oi-5577".into(),
        power_w: 1e9,
        cause: "golden".into(),
        zone: None,
    });
    let out: Vec<_> = [sun, dust, bh, radio]
        .iter()
        .map(|d| {
            let p = crate::publish(d, &t);
            serde_json::json!({ "bands": p.bands, "slices": p.visible_slices, "total_w": p.total_w, "peak_m": p.peak_m,
                "samples_hash": sse_core::hash::ContentHash::of(&p.samples).unwrap().hex() })
        })
        .collect();
    serde_json::json!(out)
}

/// The Solar System's light, body by body (`tests/golden/light-bodies.json`).
pub fn bodies_golden() -> serde_json::Value {
    let all = crate::emit::publish_all(&crate::emit::solar_system().bodies, &light_model())
        .expect("solar system light");
    let g: Vec<_> = all
        .iter()
        .map(|b| {
            serde_json::json!({
                "name": b.name, "facts": b.facts, "bands": b.light.bands, "total_w": b.light.total_w,
                "hash": sse_core::hash::ContentHash::of(&b.light).unwrap().hex(),
            })
        })
        .collect();
    serde_json::json!(g)
}
