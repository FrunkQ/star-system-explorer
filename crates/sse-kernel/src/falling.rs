//! What falls at a place, as the ground view draws it (WX1): the drops of
//! the world's own liquid through its own air. A handful of numbers, worked
//! out once for a place and date; every streak, slant and splash is the
//! shader's. Alex, 25 Dec 2026: "rain is not necessarily water - do liquids
//! justice - shortcuts - not full modelling but has it behave as it would".

use serde::Serialize;
use sse_core::math as m;
use sse_weather::conditions::Conditions;
use sse_weather::place::{air_above, Now};
use sse_weather::way_down::{way_down, AirDown, Leaves, Matter, Way};
use sse_weather::WeatherSettings;

/// What falls here now; lengths in metres, speeds in metres a second. The drop is the one that gets down here; where
/// none does (`virga`), the one that leaves the cloud.
#[derive(Clone, Debug, Serialize)]
pub(crate) struct Falls {
    /// `rain`, `drizzle`, `snow`, or `virga` where it all dries up over the ground.
    pub kind: String,
    pub of: String,
    /// Depth of liquid while it falls, mm an hour.
    pub rate_mm_h: f64,
    /// Width of the drops that carry most of it.
    pub width_m: f64,
    pub largest_m: f64,
    pub fall_m_s: f64,
    /// Falling drops in a cubic metre of air.
    pub count_m3: f64,
    /// Share of a sightline's light they take out each metre.
    pub extinction_m: f64,
    /// Above 1 a drop breaks up where it lands; below, it spreads.
    pub splash: f64,
    pub splash_height_m: f64,
    pub density_kg_m3: f64,
    pub viscosity_pa_s: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub refractive_index: Option<f64>,
    /// Lightning while it falls: the day's flashes come in its showers.
    pub flashes_m2_s: f64,
    /// Share of the land round here it is falling on at any one time.
    pub share: f64,
    /// It on its way down from the cloud, heights over this ground; absent without a cloud to fall from.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub way: Option<Way>,
}

/// Cloud this deep (optical depth) is what rains; the renderer's deck is the same (`DECK_DEPTH`, ground-weather.ts).
const RAINS_FROM: f64 = 2.0;

/// The way down from the cloud over the place.
fn way(
    s: &WeatherSettings,
    c: &Conditions,
    now: &Now,
    liquid_kg_m3: f64,
    drop_m: f64,
    rate_m_s: f64,
) -> Option<Way> {
    let cs = &s.climate;
    let own = || {
        now.clouds
            .iter()
            .filter(|l| l.of == now.falling_of && l.top_m > l.base_m)
    };
    let thick = own().any(|l| l.optical_depth >= RAINS_FROM);
    let rains = || own().filter(move |l| !thick || l.optical_depth >= RAINS_FROM);
    let base_m = rains().map(|l| l.base_m).fold(f64::INFINITY, f64::min);
    let top_m = rains().map(|l| l.top_m).fold(0.0, f64::max);
    let substance = cs.substances.iter().find(|x| x.name == now.falling_of)?;
    if !(base_m.is_finite() && base_m > 0.0) {
        return None;
    }
    let at = |z: f64| {
        let (t, bar) = air_above(cs, c, (now.temperature_k, now.pressure_bar), z);
        (t, bar * 1e5)
    };
    way_down(
        &Matter::of(substance, liquid_kg_m3, s.falling.flake_fill),
        &AirDown {
            climate: cs,
            gases: &c.gases,
            molar_kg: c.mean_molar_kg,
            gravity_m_s2: c.gravity_m_s2,
            at: &at,
        },
        &Leaves {
            top_m,
            base_m,
            floor_m: 0.0,
            drop_m,
            rate_m_s,
            liquid: now.falling == "drizzle",
        },
    )
}

fn run(id: &str, x: &[f64]) -> Option<Vec<f64>> {
    sse_physics::run(id, x).ok()
}

/// None where nothing falls, there is no air to fall through, or the sheet
/// has no numbers for the liquid.
pub(crate) fn falls(
    sheet: &sse_reference::Reference,
    s: &WeatherSettings,
    c: &Conditions,
    now: &Now,
) -> Option<Falls> {
    let kind = now.falling.as_str();
    if !matches!(kind, "rain" | "drizzle" | "snow") || now.falling_mm_day <= 0.0 {
        return None;
    }
    let cs = &s.climate;
    let t = now.temperature_k;
    let l = crate::sea::liquid(sheet, cs, &now.falling_of, t)?;
    let air = sse_physics::run(
        "sse.air.ideal_gas_density",
        &[now.pressure_bar * 1e5, c.mean_molar_kg, t],
    )
    .ok()?[0];
    let mu = sse_climate::saltation::viscosity(&cs.saltation, &c.gases, c.mean_molar_kg, t);
    let f = &s.falling;
    let g = c.gravity_m_s2;
    // A day's fall out of a thunderstorm's cloud comes at once, whether or not that cloud charges up.
    let tall = now.clouds.iter().any(|l| l.kind == "cumulonimbus");
    let share = if tall || now.flashes_m2_s > 0.0 {
        f.shower_share
    } else {
        f.wet_share
    };
    let rate_mm_h = now.falling_mm_day / (24.0 * share);
    let rate = rate_mm_h / 3.6e6;
    let largest = run("sse.weather.largest_drop", &[l.rho, air, g, l.sigma])?[0];
    let drop = run("sse.weather.rain_drop_width", &[largest, rate])?[0]
        * if kind == "drizzle" {
            f.drizzle_share
        } else {
            1.0
        };
    let way = way(s, c, now, l.rho, drop, rate);
    let lands = way.as_ref().and_then(|w| w.rows.last());
    let dry = way.as_ref().is_some_and(|w| w.dries_m.is_some());
    // The drop to tell of: the one that gets down, or where none does the one that left the cloud.
    let told = if dry {
        way.as_ref().map(|w| w.at(w.base_m))
    } else {
        lands.copied()
    };
    let (left, ice) = told.map_or((1.0, if kind == "snow" { 1.0 } else { 0.0 }), |r| {
        (r.left, r.flake)
    });
    let kind = match (dry, ice > 0.5) {
        (true, _) => "virga",
        (_, true) => "snow",
        _ if kind == "drizzle" => "drizzle",
        _ => "rain",
    };
    // A flake holds its drop's own mass, mostly air.
    let density = l.rho * m::pow(f.flake_fill, ice);
    let width = drop * m::cbrt(left * l.rho / density);
    let fall = run("sse.weather.drop_fall", &[width, density, air, g, mu])?[0];
    let veil = run(
        "sse.weather.rain_veil",
        &[rate * left * l.rho / density, width, fall],
    )?;
    let splash = if matches!(kind, "snow" | "virga") {
        vec![0.0, 0.0]
    } else {
        run(
            "sse.weather.drop_splash",
            &[width, l.rho, fall, l.sigma, l.mu, g],
        )?
    };
    let refractive_index =
        crate::sea::optics(sheet, cs, &now.falling_of)["refractive_index"].as_f64();
    Some(Falls {
        kind: kind.into(),
        of: now.falling_of.clone(),
        rate_mm_h: rate_mm_h * left,
        width_m: width,
        largest_m: largest,
        fall_m_s: fall,
        count_m3: veil[1],
        extinction_m: veil[0],
        splash: splash[0],
        splash_height_m: splash[1],
        density_kg_m3: density,
        viscosity_pa_s: l.mu,
        refractive_index,
        flashes_m2_s: now.flashes_m2_s / share,
        share,
        way,
    })
}

/// What falls out of a giant's cloud deck, and how far: there is no ground, so all of it dries up.
#[derive(Clone, Debug, Serialize)]
pub(crate) struct UnderDeck {
    /// What leaves the deck: `snow` or `rain`.
    pub kind: String,
    pub of: String,
    /// Depth of liquid while it falls, mm an hour.
    pub rate_mm_h: f64,
    /// Share of the deck it falls from at any one time.
    pub share: f64,
    pub way: Way,
}

/// The fall out of a deck made of one gas, down the giant's own air; heights as `at` takes them. None for a solid two
/// gases make: nobody has measured how its grains grow or dry.
pub(crate) fn under_deck(
    sheet: &sse_reference::Reference,
    s: &WeatherSettings,
    c: &Conditions,
    deck: &sse_weather::giants::Deck,
    made_of: &sse_weather::giants::Condensable,
    heights: [f64; 3],
    at: &dyn Fn(f64) -> (f64, f64),
) -> Option<UnderDeck> {
    let substance = made_of.vapour.as_ref()?;
    let [top_m, base_m, floor_m] = heights;
    let (cs, f) = (&s.climate, &s.falling);
    let rho = made_of.liquid_kg_m3;
    let share = f.wet_share;
    let rate_m_s = deck.snow_kg_m2_s / rho / share;
    if rate_m_s <= 0.0 {
        return None;
    }
    let matter = Matter::of(substance, rho, f.flake_fill);
    let (t, p) = at(base_m);
    let air = run("sse.air.ideal_gas_density", &[p, c.mean_molar_kg, t])?[0];
    // The sheet's own surface tension at its melting point, else the one its boiling heat points to.
    let sigma = match crate::sea::liquid(sheet, cs, &substance.name, substance.triple_k) {
        Some(l) => l.sigma,
        None => run(
            "sse.matter.surface_tension_from_heat",
            &[matter.boil_j_kg, rho, substance.molar_kg],
        )?[0],
    };
    let largest = run(
        "sse.weather.largest_drop",
        &[rho, air, c.gravity_m_s2, sigma],
    )?[0];
    let drop_m = run("sse.weather.rain_drop_width", &[largest, rate_m_s])?[0];
    let way = way_down(
        &matter,
        &AirDown {
            climate: cs,
            gases: &c.gases,
            molar_kg: c.mean_molar_kg,
            gravity_m_s2: c.gravity_m_s2,
            at,
        },
        &Leaves {
            top_m,
            base_m,
            floor_m,
            drop_m,
            rate_m_s,
            liquid: false,
        },
    )?;
    let snow = way.at(way.base_m).flake > 0.5;
    Some(UnderDeck {
        kind: if snow { "snow" } else { "rain" }.into(),
        of: substance.name.clone(),
        rate_mm_h: rate_m_s * 3.6e6,
        share,
        way,
    })
}
