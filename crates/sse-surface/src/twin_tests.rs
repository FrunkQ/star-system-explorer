//! AG9's first look: Earth, Venus and Mars grown fifty times over. Only
//! causes are given (mass, place, makeup, when it finished, the heat in its
//! rock), each spread over its published range, set before the first run;
//! air, pressure and warmth are what comes out.
use sse_air::{place_of, GASES};
use sse_core::math as m;
use sse_formation::early::*;
use sse_formation::hurley::{Fits, Z_SUN};
use sse_formation::lifeline::LifeLine;
use sse_formation::scenario::world;

/// Histories of each world.
const HISTORIES: u64 = 50;
/// The Sun's age, seconds.
const NOW_S: f64 = 4.567e9 * sse_core::sheet::YR_JULIAN;

/// The `n`th of a run of numbers that fills 0 to 1 evenly, one run for each
/// prime `base` (Halton 1960).
fn spread(mut n: u64, base: u64) -> f64 {
    let (mut share, mut at) = (1.0, 0.0);
    while n > 0 {
        share /= base as f64;
        at += share * (n % base) as f64;
        n /= base;
    }
    at
}

/// Between `low` and `high`, even in the logarithm.
fn between([low, high]: [f64; 2], u: f64) -> f64 {
    low * m::pow(high / low, u)
}

struct Twin {
    name: &'static str,
    mass: f64,
    a_au: f64,
    /// Its measured share of light thrown back (Bond albedo).
    albedo: f64,
    /// All its water, as a share of its mass.
    water: [f64; 2],
    /// Carbon in its rock, outside the core, as a share of the rock.
    carbon: [f64; 2],
    /// When it finished, Myr.
    formed: [f64; 2],
}

fn twins() -> [Twin; 3] {
    // Water: an ocean on top and half an ocean to ten in the mantle.
    // Carbon: 100 to 530 ppm of the silicate Earth. Finished with the
    // Moon-forming impact, 30 to 127 Myr. Venus's are not known: Earth's.
    // Mars: 100 to 500 ppm of water; half grown by 1.8 Myr, so 2 to 10.
    let ocean = EARTH_OCEAN_KG / M_EARTH_KG;
    let wet = [1.5 * ocean, 11.0 * ocean];
    let carbon = [100.0e-6, 530.0e-6];
    let twin = |name, mass, a_au, albedo, water, formed| Twin {
        name,
        mass,
        a_au,
        albedo,
        water,
        carbon,
        formed,
    };
    [
        twin("Earth", 1.0, 1.0, 0.306, wet, [30.0, 127.0]),
        twin("Venus", 0.815, 0.723, 0.76, wet, [30.0, 127.0]),
        twin("Mars", 0.107, 1.524, 0.25, [1.0e-4, 5.0e-4], [2.0, 10.0]),
    ]
}

/// What a missing step would do, to ask which one matters: `TWIN_ASK=co`
/// burns the carbon monoxide to dioxide with its water, `sea` leaves one
/// ocean on top, `both` does both.
fn asked(w: &mut WorldStart) {
    let ask = std::env::var("TWIN_ASK").unwrap_or_default();
    if (ask == "sea" || ask == "both") && w.surface_water_oceans > 1.0 {
        // The first air is counted by its hydrogen: the rest stays as it was.
        let share = 1.0 / w.surface_water_oceans;
        w.outgas[0] *= share;
        w.outgas[1] *= share;
        w.surface_water_oceans = 1.0;
    }
    if ask == "co" || ask == "both" {
        let burnt = w.outgas[2].min(w.outgas[1]);
        w.outgas[0] += burnt;
        w.outgas[1] -= burnt;
        w.outgas[2] -= burnt;
        w.outgas[3] += burnt;
    }
}

/// Printed for the package log: run by hand with `--ignored --nocapture`.
/// `TWIN_GAS=1` also lets each catch 1e-6 to 1e-3 Earth masses of the disc's gas,
/// and `TWIN_ONLY=Earth` grows that one alone.
#[test]
#[ignore = "a survey for the package log, not a check"]
fn twins_of_our_own_planets() {
    let fits = Fits::new(Z_SUN);
    let life = LifeLine::new(&fits, 1.0).unwrap();
    let settings = crate::scenario::settings();
    let catches = std::env::var("TWIN_GAS").is_ok();
    println!("ROW\tworld\talbedo\tn\toceans_in\tcarbon_ppm\tformed\theat\tgas\tgyr\tbar\tt_k\tsea\trock_co2_bar\tdrained\tgases");
    let only = std::env::var("TWIN_ONLY").unwrap_or_default();
    for twin in twins()
        .into_iter()
        .filter(|t| only.is_empty() || t.name == only)
    {
        let planet = crate::scenario::fixtures()
            .into_iter()
            .find(|f| f.body.label == twin.name)
            .expect("the planet itself")
            .body;
        for n in 1..=HISTORIES {
            let u = [2, 3, 5, 7, 11].map(|base| spread(n, base));
            let gas = if catches {
                between([1.0e-6, 1.0e-3], u[4])
            } else {
                0.0
            };
            let water = between(twin.water, u[0]);
            let mut p = world(3, twin.mass, twin.a_au, water, gas);
            // The core takes its share of the carbon first.
            let silicate = between(twin.carbon, u[1]);
            let rock = p.by_group[0] + p.by_group[1];
            p.by_group[2] = silicate * 0.675 * rock / (1.0 - carbon_to_core());
            p.formed_myr = twin.formed[0] + (twin.formed[1] - twin.formed[0]) * u[2];
            // The heat in its rock, known to a fifth.
            let warm = 0.8 + 0.4 * u[3];
            let mut w = early_life(&p, &fits, &life);
            asked(&mut w);
            // The heat engine's history of this one, with no air over it yet.
            let mut b = planet.clone();
            b.mass_earth = twin.mass;
            b.radius_earth = w.solid_radius;
            b.core_mass_fraction = w.core_mass_fraction;
            b.water_fraction = w.water_fraction;
            b.oceans = w.surface_water_oceans;
            b.mantle_water_kg = Some(w.mantle_water_kg);
            b.giant_impact_share = Some(w.giant_impact_share);
            b.magma_end_myr = w.magma_ocean_end_myr;
            (b.k40_rel, b.r_process_rel) = (warm, warm);
            (b.pressure_bar, b.air) = (0.0, Default::default());
            let light = sse_physics::warmth::starlight_w_m2(&[(
                sse_core::sheet::L_SUN,
                twin.a_au * sse_core::sheet::AU,
            )]);
            b.climate = crate::Climate::Fixed {
                t_surface_k: sse_physics::warmth::bare_k(light, twin.albedo),
                then: None,
            };
            let insides = crate::envelope(&settings, &b).core.expect("an iron core");
            let inside = Inside {
                warm_metals: [warm; 2],
                melt: &|age_s| crate::vents::melt_m_s(&insides, age_s),
            };
            for albedo in [0.3, twin.albedo] {
                for gyr in [0.0, 0.2, 0.5, 1.0, 2.0, 3.0, 4.567] {
                    let at = (gyr * NOW_S / 4.567)
                        .max((p.formed_myr + 1.0) * 1.0e6 * sse_core::sheet::YR_JULIAN);
                    let now = air_now(&p, &w, (&fits, &life), &inside, albedo, at)
                        .unwrap()
                        .unwrap();
                    let r = w.solid_radius * R_EARTH_M;
                    let g = sse_core::sheet::G * twin.mass * M_EARTH_KG / (r * r);
                    let bar = |kg: f64| kg * g / (4.0 * m::PI * r * r) / 1.0e5;
                    let co2 = place_of("co2");
                    let gases: Vec<String> = GASES
                        .iter()
                        .enumerate()
                        .filter(|(k, _)| now.held.all_of(*k) > 0.0)
                        .map(|(k, id)| format!("{id}:{:.3e}", bar(now.held.air[k])))
                        .chain([
                            format!("steam:{:.3e}", bar(now.held.steam)),
                            format!("co2_down:{:.3e}", bar(now.held.frost[co2])),
                        ])
                        .collect();
                    println!(
                        "ROW\t{}\t{albedo}\t{n}\t{:.2}\t{:.0}\t{:.0}\t{warm:.2}\t{gas:.1e}\t{gyr}\t{:.3e}\t{:.1}\t{:.3}\t{:.2}\t{}\t{}",
                        twin.name,
                        water * twin.mass * M_EARTH_KG / EARTH_OCEAN_KG,
                        silicate * 1.0e6,
                        p.formed_myr,
                        now.pressure_pa / 1.0e5,
                        now.t_k,
                        now.held.sea / EARTH_OCEAN_KG,
                        bar(now.held.rock),
                        w.desiccated,
                        gases.join(" ")
                    );
                }
            }
        }
    }
}
