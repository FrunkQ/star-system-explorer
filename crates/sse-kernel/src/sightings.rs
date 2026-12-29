//! Real stars stand where they are measured to be (VS3).
//!
//! A system may state where its star was seen: the direction, how far off,
//! how it moves, all as a star catalogue prints them (J2000, the ICRS axes,
//! from the Sun). Those are its facts. Where that is in this universe's
//! galaxy is worked out from them here and nowhere else, from the Sun's
//! place, along the sky's own axes (`sky::axes`), so a mended axis mends
//! every measured star with it.
//!
//! direction and motion as printed -> the galaxy's axes   `Sighting::seen`
//! the parallax                    -> how far off         sse.starpath.distance_from_parallax
//! the creep across the sky        -> a speed             sse.starpath.sideways_speed
//! a place and a speed             -> its path            `Stars::path_through`
//!
//! The Solar System is what the measuring was done from: it stands at the
//! Sun's place, going round with the disc there (the Sun's own few km/s
//! against its neighbours are left out, fudge register F-VS3-sun-at-rest).

use crate::adopt::{as_f64, M_SUN_KG};
use crate::slot;
use sse_chronicle::State;
use sse_core::cbor::Value;
use sse_core::math as m;
use sse_core::quantity::consts::{L_SUN, R_SUN};
use sse_core::sheet::{PC, YR_JULIAN};
use sse_core::Address;
use sse_cosmos::stars::{Orbit, Stars};
use std::collections::BTreeMap;

/// On the star, each as the catalogue gives it, in SI: rad, rad/s, m, m/s.
/// The creep east is the true angle on the sky (μα cos δ).
pub const EAST: &str = "system.sky.right_ascension";
pub const NORTH: &str = "system.sky.declination";
pub const PARALLAX: &str = "system.sky.parallax";
pub const DISTANCE: &str = "system.sky.distance";
pub const CREEP_EAST: &str = "system.sky.creep_east";
pub const CREEP_NORTH: &str = "system.sky.creep_north";
pub const RECEDING: &str = "system.sky.receding";

/// How a slot was found: by the star's measured place.
pub const BY: &str = "measured";

/// The ICRS axes to galactic ones: rows are x toward the centre, y toward
/// l = 90 degrees, z toward the galaxy's north (ESA 1997, The Hipparcos and
/// Tycho Catalogues, vol. 1, eq. 1.5.11).
const TO_GALACTIC: [[f64; 3]; 3] = [
    [-0.0548755604, -0.8734370902, -0.4838350155],
    [0.4941094279, -0.4448296300, 0.7469822445],
    [-0.8676661490, -0.1980763734, 0.4559837762],
];

/// A star as seen from the Sun.
#[derive(Clone, Copy, PartialEq, Debug)]
pub(crate) struct Sighting {
    east: f64,
    north: f64,
    distance_m: f64,
    creep: [f64; 2],
    receding: f64,
}

fn block(id: &str, inputs: &[f64]) -> Result<f64, String> {
    let mut out = [0.0];
    sse_physics::law(id)?.run_into(inputs, &mut out)?;
    Ok(out[0])
}

/// What a system states of where its star was seen, if anything.
pub(crate) fn of(state: &State, system: &Address) -> Result<Option<Sighting>, String> {
    match slot::primary(state, system) {
        Some((star, row)) => read(star, row),
        None => Ok(None),
    }
}

/// Where a star's facts say it was seen, if they do.
pub(crate) fn read(
    star: &Address,
    row: &BTreeMap<String, Value>,
) -> Result<Option<Sighting>, String> {
    let get = |k: &str| row.get(k).and_then(as_f64);
    let (Some(east), Some(north)) = (get(EAST), get(NORTH)) else {
        return Ok(None);
    };
    let distance_m = match (get(PARALLAX), get(DISTANCE)) {
        (Some(p), _) => block("sse.starpath.distance_from_parallax", &[p])?,
        (None, Some(d)) if d > 0.0 => d,
        _ => {
            return Err(format!(
                "{star}: a direction with no {PARALLAX} or {DISTANCE} is not a place"
            ))
        }
    };
    Ok(Some(Sighting {
        east,
        north,
        distance_m,
        creep: [
            get(CREEP_EAST).unwrap_or(0.0),
            get(CREEP_NORTH).unwrap_or(0.0),
        ],
        receding: get(RECEDING).unwrap_or(0.0),
    }))
}

impl Sighting {
    /// Where it is from the Sun (m) and how it moves against it (m/s), in
    /// galactic axes.
    // plumbing: directions turned from one set of axes to another.
    fn seen(&self) -> Result<([f64; 3], [f64; 3]), String> {
        let (sa, ca) = (m::sin(self.east), m::cos(self.east));
        let (sd, cd) = (m::sin(self.north), m::cos(self.north));
        let out = [cd * ca, cd * sa, sd];
        let (east, north) = ([-sa, ca, 0.0], [-sd * ca, -sd * sa, cd]);
        let across = |c: f64| block("sse.starpath.sideways_speed", &[c, self.distance_m]);
        let (ve, vn) = (across(self.creep[0])?, across(self.creep[1])?);
        let v = [0, 1, 2].map(|i| self.receding * out[i] + ve * east[i] + vn * north[i]);
        let turned = |a: [f64; 3]| TO_GALACTIC.map(|r| r[0] * a[0] + r[1] * a[1] + r[2] * a[2]);
        Ok((turned(out.map(|x| x * self.distance_m)), turned(v)))
    }
}

/// The path of the place measurements are made from: the Sun's. `present`
/// here and below is the galaxy's own now, as `cosmos::with_stars` gives it.
pub(crate) fn origin(st: &Stars, present: f64) -> Result<Orbit, String> {
    let at = sse_cosmos::slot::suns_place(st, present);
    st.path_through(at, st.round_orbit(at), present)
}

/// The path of a star seen from the Sun, whose own is `sun`. Catalogues
/// print places for J2000, which is the universe's present.
pub(crate) fn path(st: &Stars, sun: &Orbit, s: &Sighting, present: f64) -> Result<Orbit, String> {
    let (at, v) = (sun.xyz(present), sun.velocity(present));
    let ax = crate::sky::axes(at);
    let (far, fast) = s.seen()?;
    // plumbing: from the sky's axes to the galaxy's, and m to pc.
    let along = |d: [f64; 3], i: usize| ax[0][i] * d[0] + ax[1][i] * d[1] + ax[2][i] * d[2];
    let k = 1.0e6 * YR_JULIAN / PC;
    st.path_through(
        [0, 1, 2].map(|i| at[i] + along(far, i) / PC),
        [0, 1, 2].map(|i| v[i] + along(fast, i) * k),
        present,
    )
}

/// The path a system states for itself: the Sun's for the Solar System, a
/// measured star's where one is given, else none (its place is drawn).
pub(crate) fn stated(
    st: &Stars,
    state: &State,
    system: &Address,
    present: f64,
) -> Result<Option<Orbit>, String> {
    if crate::frame::is_sol(system) {
        return origin(st, present).map(Some);
    }
    match of(state, system)? {
        Some(s) => path(st, &origin(st, present)?, &s, present).map(Some),
        None => Ok(None),
    }
}

/// A system of the campaign's own among the stars.
#[derive(Clone, PartialEq, Debug)]
pub(crate) struct Stand {
    pub system: String,
    pub name: Option<String>,
    /// The drawn star that is its slot, where it has one.
    pub star: Option<String>,
    pub xyz_pc: [f64; 3],
    /// The star cell it is in.
    pub cell: [i64; 3],
    /// Its own star as authored: suns of mass, radius and light.
    pub well: Option<sse_nav::voyage::StarWell>,
}

impl Stand {
    pub(crate) fn json(&self) -> serde_json::Value {
        serde_json::json!({
            "system": self.system, "name": self.name,
            "star": self.star, "xyz_pc": self.xyz_pc,
        })
    }
}

/// Every system of the campaign's own that has a place among the stars, at
/// `t`: where it is stated, else where its slot's star is.
pub(crate) fn stands(
    st: &Stars,
    state: &State,
    root: &Address,
    present: f64,
    t: f64,
) -> Result<Vec<Stand>, String> {
    let mut out = vec![];
    for system in crate::adopt::systems_in(state, root).into_keys() {
        let slot = slot::slot_of(state, &system);
        // The GM's own choice of star stands over what is stated.
        let chosen = slot.as_ref().is_some_and(|(_, by)| by == "gm");
        let stated = if chosen {
            None
        } else {
            stated(st, state, &system, present)?
        };
        let path = stated.or_else(|| {
            slot.as_ref()
                .and_then(|(a, _)| slot::pinned(state, a))
                .map(|s| s.orbit)
        });
        let Some(path) = path else { continue };
        let num = |k: &str| {
            slot::primary(state, &system)
                .and_then(|(_, r)| r.get(k))
                .and_then(as_f64)
                .filter(|x| *x > 0.0)
        };
        let well = match (num("body.mass"), num("body.radius"), num("star.luminosity")) {
            (Some(kg), Some(r), Some(l)) => Some(sse_nav::voyage::StarWell {
                mass_msun: kg / M_SUN_KG,
                radius_rsun: r / R_SUN,
                luminosity_lsun: l / L_SUN,
            }),
            _ => None,
        };
        out.push(Stand {
            name: match state.get(&system, "name") {
                Some(Value::Text(t)) => Some(t.clone()),
                _ => None,
            },
            star: slot.map(|(a, _)| a.to_string()),
            cell: st.cell_at(path.xyz(t), t),
            xyz_pc: path.xyz(t),
            well,
            system: system.to_string(),
        });
    }
    Ok(out)
}
