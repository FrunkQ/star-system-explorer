//! Whether a craft's engines burn, how hard and which way (TV12): one
//! answer for every reader (the picture, the flight computer's stage), read
//! from the piece in force. A new kind of course answers here.
//!
//! A steady push (two burns, a spiral) lasts as long as its piece says. A burn
//! that joins two arcs is an instant in the log (fudge register: "burns at
//! the ends of a coast are instant kicks"); [`FlightLog::kick_near`] gives it
//! with its size and way, and whoever knows the ship works out how long it
//! takes.

use crate::flightlog::{Course, Ephemeris, FlightLog, Piece, State};
use crate::kepler::{norm, scale, sub, V3};
use sse_core::time::Instant;

/// A steady push on the craft.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Push {
    /// The way it is pushed: its nose, in the star's frame (between the stars, the star map's), one long.
    pub along: V3,
}

/// A burn the log keeps as an instant.
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Kick {
    pub at_s: i64,
    pub dv_m_s: f64,
    pub along: V3,
}

fn one_long(v: V3) -> Option<V3> {
    let n = norm(v);
    (n > 0.0).then(|| scale(v, 1.0 / n))
}

/// The steady push of a piece at `t_s`; none while it coasts, and none for a
/// piece that is no flight.
pub fn push_at(p: &Piece, t_s: i64, eph: &dyn Ephemeris) -> Option<Push> {
    let into = (t_s - p.from_s) as f64;
    let course = match &p.state {
        State::Course { course } => course,
        State::BetweenStars { leg } => {
            let now = crate::flightplan::star_pushes(leg, p)?
                .into_iter()
                .find(|b| b.begins_in_s <= into && into < b.ends_in_s)?;
            return Some(Push {
                along: one_long(now.push_m_s2)?,
            });
        }
        _ => return None,
    };
    let left = p.to_s.map_or(f64::INFINITY, |e| (e - t_s) as f64);
    match course {
        Course::TwoBurns { .. } => {
            let burns = crate::flightplan::burns_of(course, into + left)?;
            Some(Push {
                along: one_long(burns.push_at(into))?,
            })
        }
        Course::Spiral {
            from_m,
            to_m,
            around,
            ..
        } => {
            // Outward it is pushed the way it flies, though it slows; inward against it.
            let (r0, r1) = (norm(*from_m), norm(*to_m));
            let v = crate::flightplan::at_solved(course, p, t_s, eph).v_m_s?;
            // Round a planet it is pushed along its way round that, not along the planet's own.
            let carried = around
                .as_ref()
                .and_then(|w| eph.place(w, Instant::seconds(t_s)))
                .map_or([0.0; 3], |(_, v, _)| v);
            let v = sub(v, carried);
            let way = if r1 >= r0 { 1.0 } else { -1.0 };
            Some(Push {
                along: scale(one_long(v)?, way),
            })
        }
        Course::Lambert { .. } | Course::Planned { .. } | Course::Coast { .. } => None,
    }
}

/// How far a world's own gravity reaches.
const REACH: &str = "sse.orbit.hill_radius";

/// Which body a craft on a course is drawn beside: the one whose own gravity
/// it is within reach of, among those its log flies between; `star` where it
/// is in none's.
pub fn beside(log: &FlightLog, i: usize, r_m: V3, t_s: i64, eph: &dyn Ephemeris) -> String {
    let t = Instant::seconds(t_s);
    let name = |p: Option<&Piece>| -> Option<String> {
        match &p?.state {
            State::Orbit { around, .. } => Some(around.clone()),
            State::Course { course } => match course {
                Course::Coast { around, .. } if around != "star" => Some(around.clone()),
                Course::Lambert { to, .. } => Some(to.clone()),
                Course::Coast { to, .. }
                | Course::TwoBurns { to, .. }
                | Course::Spiral { to, .. } => to.clone(),
                Course::Planned { .. } => None,
            },
            _ => None,
        }
    };
    let near = [
        name(log.pieces.get(i)),
        i.checked_sub(1).and_then(|k| name(log.pieces.get(k))),
        name(log.pieces.get(i + 1)),
    ];
    // Past a moon's own reach a craft may still be beside the planet it goes round.
    near.into_iter()
        .flatten()
        .flat_map(|w| {
            let up = eph.moon(&w).and_then(|m| eph.moon_round(&m));
            [Some((w, up.clone())), up.map(|p| (p, None))]
        })
        .flatten()
        .find(|(w, up)| {
            let host = match up {
                Some(p) => eph.body(p, t).map(|(r, _, mu)| (r, mu)),
                None => Some(([0.0; 3], eph.star_mu())),
            };
            eph.place(w, t)
                .zip(host)
                .is_some_and(|((rb, _, mu), (rh, mu_h))| {
                    let d = norm(sub(rb, rh));
                    // The block takes masses, and reads only how they compare.
                    let [reach] = crate::sums::run(REACH, &[d, 0.0, mu, mu_h]);
                    norm(sub(r_m, rb)) < reach
                })
        })
        .map(|(w, _)| w)
        .unwrap_or_else(|| "star".into())
}

impl FlightLog {
    /// The burn between two arcs nearest `t_s`, no further off than
    /// `within_s`. Call on a solved log.
    pub fn kick_near(&self, t_s: i64, within_s: i64, eph: &dyn Ephemeris) -> Option<Kick> {
        let near = |a: i64| (a - t_s).abs() <= within_s;
        if !self.pieces.iter().skip(1).any(|p| near(p.from_s)) {
            return None;
        }
        self.end_burns(eph)
            .into_iter()
            .filter(|b| near(b.at_s) && b.dv_m_s.is_some_and(|d| d > 0.0))
            .min_by_key(|b| (b.at_s - t_s).abs())
            .and_then(|b| {
                let i = self.pieces.iter().rposition(|p| p.from_s == b.at_s)?;
                let v = |k: usize| self.one_piece(k).at(b.at_s, eph).v_m_s;
                let turn = sub(v(i)?, v(i.checked_sub(1)?)?);
                Some(Kick {
                    at_s: b.at_s,
                    dv_m_s: b.dv_m_s?,
                    along: one_long(turn)?,
                })
            })
    }

    /// The log of one piece, left open at its end.
    fn one_piece(&self, i: usize) -> FlightLog {
        let mut p = self.pieces[i].clone();
        p.to_s = p.to_s.map(|e| e.max(p.from_s));
        FlightLog {
            construct: self.construct.clone(),
            name: String::new(),
            about: String::new(),
            pieces: vec![p],
            events: vec![],
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::flightlog::Mark;
    use sse_core::math as m;

    struct Bare;
    impl Ephemeris for Bare {
        fn body(&self, name: &str, _: Instant) -> Option<(V3, V3, f64)> {
            match name {
                "star" => Some(([0.0; 3], [0.0; 3], 1.327e20)),
                "Earth" => Some(([1.5e11, 0.0, 0.0], [0.0, 3.0e4, 0.0], 3.986e14)),
                _ => None,
            }
        }
        fn star_mu(&self) -> f64 {
            1.327e20
        }
    }
    fn piece(from_s: i64, to_s: Option<i64>, state: State) -> Piece {
        Piece {
            from_s,
            to_s,
            state,
            mark: Mark::Planned,
            src: None,
            why: None,
            writer: None,
        }
    }
    fn torch(burn_s: f64) -> Piece {
        let course = Course::TwoBurns {
            from_m: [1.5e11, 0.0, 0.0],
            v_m_s: [0.0, 3.0e4, 0.0],
            burn_s,
            first_m_s2: [0.0, 1.0, 0.0],
            second_m_s2: [0.0, -1.0, 0.0],
            to: None,
        };
        piece(0, Some(1000), State::Course { course })
    }

    #[test]
    fn two_burns_push_out_coast_and_brake() {
        let p = torch(300.0);
        let way = |t| push_at(&p, t, &Bare).map(|x| m::round(x.along[1]));
        assert_eq!(way(0), Some(1.0));
        assert_eq!(way(299), Some(1.0));
        assert_eq!(way(500), None);
        assert_eq!(way(701), Some(-1.0));
        // Burning all the way, it turns over in the middle.
        let p = torch(500.0);
        assert_eq!(m::round(push_at(&p, 499, &Bare).unwrap().along[1]), 1.0);
        assert_eq!(m::round(push_at(&p, 501, &Bare).unwrap().along[1]), -1.0);
    }

    #[test]
    fn a_spiral_is_pushed_on_going_out_and_held_back_coming_in() {
        let flown = |a: f64, b: f64| {
            let course = Course::Spiral {
                from_m: [a, 0.0, 0.0],
                to_m: [0.0, b, 0.0],
                sweep_deg: 450.0,
                around: None,
                normal: None,
                to: None,
            };
            let p = piece(0, Some(10_000_000), State::Course { course });
            let State::Course { course } = &p.state else {
                unreachable!()
            };
            let v = crate::flightplan::at_solved(course, &p, 100, &Bare)
                .v_m_s
                .unwrap();
            crate::kepler::dot(v, push_at(&p, 100, &Bare).unwrap().along)
        };
        assert!(flown(1.5e11, 2.3e11) > 1.0e4);
        assert!(flown(2.3e11, 1.5e11) < -1.0e4);
    }

    #[test]
    fn it_is_beside_the_world_it_leaves_until_it_is_clear_of_it() {
        let orbit = State::Orbit {
            around: "Earth".into(),
            elements: serde_json::from_str(r#"{"a_m":7e6,"e":0.0,"epoch_s":0}"#).unwrap(),
        };
        let log = FlightLog {
            construct: "c".into(),
            name: String::new(),
            about: String::new(),
            pieces: vec![piece(-10, Some(0), orbit), torch(500.0)],
            events: vec![],
        };
        let at = |off: f64| beside(&log, 1, [1.5e11, off, 0.0], 0, &Bare);
        assert_eq!(at(1.0e7), "Earth");
        assert_eq!(at(2.0e9), "star");
    }
}
