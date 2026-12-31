//! CS1: a world's sunlight and year from its own star.
//!
//! - Where the world is round its star: its own orbit, or for a moon its
//!   planet's (`Body::star_au`, `Body::star_e`), so a moon's seasons follow
//!   its planet's year and its distance from the star is its planet's.
//! - How bright the star is: its catalogued luminosity when it was measured
//!   (`Anchor::luminosity_lsun`), carried through time by its life line;
//!   for a generated star, the life line itself. Companion stars add their
//!   own light ([`crate::OtherLight`]).
//! - The light arriving comes through the light door (LD1,
//!   `sse-light-door`), every star a source, spread by the formula block
//!   `sse.climate.insolation` (S = L / 4πd²) in force; the year is the
//!   block `sse.orbit.period` (Kepler), and the Sun's
//!   luminosity and the masses come from the data sheet, all read through
//!   the physics in force (ER). Outside a kernel call nothing is in force,
//!   and the climate says it assumed a sun-like star instead.

use crate::{Body, Climate};
use sse_core::sheet::{AU, DAY};
use sse_formation::hurley::Fits;

/// The world's orbit round its star (a moon's is its planet's).
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct StarPlace {
    /// Semi-major axis, AU.
    pub d_au: f64,
    pub e: f64,
    /// The star's mass, solar masses.
    pub star_msun: f64,
    /// Everything else going round the star with the world: a moon's
    /// planet, solar masses (zero for a planet).
    pub with_msun: f64,
}

/// Run one block of the physics in force through the block door (ER2),
/// with its settings in force.
fn block(id: &str, inputs: &[f64]) -> Option<f64> {
    sse_physics::run(id, inputs)
        .ok()?
        .first()
        .copied()
        .filter(|x| x.is_finite())
}

/// The star's mass from the life line the world's light follows.
fn star_msun(b: &Body) -> Option<f64> {
    match &b.climate {
        Climate::Star { life, .. } => Some(life.mass_now()),
        Climate::Fixed { then: Some(an), .. } => Some(an.life.mass_now()),
        Climate::Fixed { then: None, .. } => None,
    }
}

/// Where `b` is round its star. A planet's orbit is round the star; a
/// moon's (`star_au` set) is round its planet, which carries it round the
/// star. None when the star is not known (a moon with no star mass).
pub fn star_place(b: &Body) -> Option<StarPlace> {
    let o = b.orbit.as_ref();
    match b.star_au {
        Some(d) => Some(StarPlace {
            d_au: d,
            e: b.star_e.unwrap_or(0.0),
            star_msun: star_msun(b)?,
            with_msun: o.map(|o| o.host_msun).unwrap_or(0.0),
        }),
        None => {
            let o = o?;
            Some(StarPlace {
                d_au: o.a_au,
                e: o.e,
                star_msun: star_msun(b).unwrap_or(o.host_msun),
                with_msun: 0.0,
            })
        }
    }
}

/// The Sun's and the Earth's masses in force, kg.
fn masses() -> Option<(f64, f64)> {
    Some((
        sse_physics::constant_or_base("M_sun")?,
        sse_physics::constant_or_base("M_earth")?,
    ))
}

/// Kepler's period, days, for an orbit of `a_au` round `msun` solar
/// masses plus a body of `body_earth` Earth masses (`sse.orbit.period`),
/// and whether nothing was in force to run it with. Then it falls back to
/// Kepler's law in years and AU, P = √(a³ / M), without the body's mass,
/// and the caller says so.
pub fn period_days(a_au: f64, msun: f64, body_earth: f64) -> (f64, bool) {
    let run = masses().and_then(|(m_sun, m_earth)| {
        block(
            "sse.orbit.period",
            &[a_au * AU, msun * m_sun + body_earth * m_earth],
        )
    });
    match run {
        Some(p) => (p / DAY, false),
        None => (
            365.256_363 * sse_core::math::sqrt(a_au * a_au * a_au / msun.max(1e-12)),
            true,
        ),
    }
}

/// The world's year, days: once round its star, with everything that goes
/// round with it.
pub fn year_days(b: &Body, p: &StarPlace) -> (f64, bool) {
    period_days(p.d_au, p.star_msun + p.with_msun, b.mass_earth)
}

/// Once round what the world orbits, days (a moon's month, a planet's
/// year): a locked world's day.
pub fn orbit_days(b: &Body) -> Option<(f64, bool)> {
    let o = b.orbit.as_ref()?;
    Some(period_days(o.a_au, o.host_msun, b.mass_earth))
}

/// The spreading law in force: the block `sse.climate.insolation`, handed
/// to the light door.
pub fn law_in_force(l_w: f64, d_m: f64) -> Option<f64> {
    sse_physics::warmth::law_in_force(l_w, d_m)
}

/// Starlight arriving from stars of luminosity `l_lsun` (solar units) at
/// `d_au`, W/m², through the light door with the law in force: the Sun's
/// luminosity in force, the shipped sheet's outside a call.
pub fn stars_w_m2(stars: &[(f64, f64)]) -> f64 {
    let l_sun = sse_physics::warmth::l_sun_w();
    let stars: Vec<_> = stars.iter().map(|&(l, d)| (l * l_sun, d * AU)).collect();
    sse_physics::warmth::starlight_w_m2(&stars)
}

/// Starlight arriving at `b`, W/m² facing the star, at `t_gyr` after the
/// world formed: its stars' own ([`direct_w_m2`]) with what sunshades take
/// and mirrors add there ([`crate::built`]). None when nothing says how
/// bright the star is.
pub fn starlight_w_m2(b: &Body, t_gyr: f64) -> Option<f64> {
    direct_w_m2(b, t_gyr).map(|f| crate::built::arriving_w_m2(b, t_gyr, f))
}

/// The stars that light `b` `at` that age (thousand million years), its own
/// first, each with its own luminosity then.
fn stars_at(b: &Body, at: f64) -> Option<Vec<sse_light_door::Source<'static>>> {
    let l_sun = sse_physics::constant_or_base("L_sun")?;
    // Nothing in force: no block to run, so say so rather than guess.
    block("sse.climate.insolation", &[l_sun, AU])?;
    let star = |l_lsun: f64, d_au: f64| sse_light_door::Source::new(l_lsun * l_sun, d_au * AU);
    match &b.climate {
        Climate::Star {
            life,
            z,
            a_au,
            formed_myr,
            brightness,
            others,
            ..
        } => {
            let fits = Fits::new(*z);
            let age = formed_myr + at * 1000.0;
            let d = b.star_au.unwrap_or(*a_au);
            let mut sources = vec![star(brightness * life.state_at(&fits, age).luminosity, d)];
            for o in others {
                sources.push(star(
                    o.brightness * o.life.state_at(&fits, age).luminosity,
                    o.d_au,
                ));
            }
            Some(sources)
        }
        Climate::Fixed { then: Some(an), .. } => {
            let fits = Fits::new(an.z);
            let then = an.life.state_at(&fits, an.measured_myr).luminosity;
            let now = an
                .life
                .state_at(&fits, an.formed_myr + at * 1000.0)
                .luminosity;
            // The measured light, carried by the life line's change since.
            let l = match an.luminosity_lsun {
                Some(l) if then > 0.0 => l * now / then,
                Some(l) => l,
                None => now,
            };
            Some(vec![star(l, star_place(b)?.d_au)])
        }
        Climate::Fixed { then: None, .. } => None,
    }
}

/// The light through an open door with the law in force (LD1,
/// `sse.climate.insolation`), W/m².
fn open_w_m2(sources: &[sse_light_door::Source]) -> f64 {
    sse_light_door::Door::open().whole_w_m2(sources, &law_in_force)
}

/// The stars' own light at `b`, W/m², with nothing built in the way or
/// added: each star's own luminosity `at` that age (thousand
/// million years), through the light door
/// (LD1) with the law in force (`sse.climate.insolation`).
pub fn direct_w_m2(b: &Body, at: f64) -> Option<f64> {
    stars_at(b, at).map(|s| open_w_m2(&s))
}

/// The same star by star, W/m²: its own first, then its others in order.
pub fn each_w_m2(b: &Body, at: f64) -> Option<Vec<f64>> {
    stars_at(b, at).map(|s| {
        s.iter()
            .map(|x| open_w_m2(std::slice::from_ref(x)))
            .collect()
    })
}
