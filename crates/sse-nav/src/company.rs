//! How far apart two craft are between the stars, in metres (HM1).
//!
//! A place between the stars is kept in parsecs, and at one parsec the
//! nearest two such numbers are metres apart, so where a craft stands beside
//! another is never the difference of two of them. A craft let go there keeps
//! what it stood off the one it left (`flightlog::Off`), and this follows
//! both from that second: each drifts on, and each is moved by its own
//! engines. Everything is told in the frame that moved with the carrier at
//! the release, which is what anyone aboard either of them sees, on the map's
//! axes.
//!
//! It holds while they are beside each other ([`BESIDE_M`]). There they pass
//! each other at a small share of light's speed, so what each adds to its
//! speed is added plainly, and their clocks agree.

use crate::flightlog::{adrift_at, FlightLog, Off, Piece, State};
use crate::flightplan::{star_place, star_pushes};
use crate::kepler::{add, norm, scale, sub, V3};
use crate::star_burns::{proper, pushed, share_of_light};

/// Further apart than this they are no longer beside each other, metres: a craft a kilometre long is a tenth of a
/// thousandth of a radian across there, less than the eye can tell from a point.
pub const BESIDE_M: f64 = 1.0e7;

/// How far two pieces of a log may differ where one follows the other, metres and m/s: a place in parsecs is kept no
/// finer than some metres, more so far out. More than this, it was put somewhere else.
const JOIN: (f64, f64) = (1.0e6, 100.0);

/// Where a piece puts the craft in the galaxy, parsecs and km/s, slower than light between the stars.
fn place(p: &Piece, t_s: i64) -> Option<(V3, V3)> {
    match &p.state {
        State::Adrift {
            at_pc,
            v_km_s,
            epoch_s,
            ..
        } => Some((adrift_at(at_pc, v_km_s, *epoch_s, t_s), *v_km_s)),
        State::BetweenStars { leg } => star_place(leg, p, t_s),
        _ => None,
    }
}

fn follows(a: &Piece, b: &Piece) -> bool {
    let (Some((ra, va)), Some((rb, vb))) = (place(a, b.from_s), place(b, b.from_s)) else {
        return false;
    };
    norm(sub(ra, rb)) * sse_core::sheet::PC < JOIN.0 && norm(sub(va, vb)) * 1000.0 < JOIN.1
}

/// How far its engines have moved a craft since `since_s`, and how much faster they have made it go, on a clock that
/// runs `slow` times slower than the map's. None once it was anywhere but between the stars, slower than light.
fn moved(log: &FlightLog, since_s: i64, t_s: i64, slow: f64) -> Option<(V3, V3)> {
    let c = sse_physics::in_force().constants().c;
    let (first, _) = log.piece_at(since_s)?;
    let (last, _) = log.piece_at(t_s)?;
    let (mut r, mut v) = ([0.0; 3], [0.0; 3]);
    for (i, p) in log.pieces.iter().enumerate().take(last + 1).skip(first) {
        if i > first && !follows(&log.pieces[i - 1], p) {
            return None;
        }
        let pushes = match &p.state {
            State::Adrift { .. } => vec![],
            State::BetweenStars { leg } => star_pushes(leg, p)?,
            _ => return None,
        };
        let ends = if i == last {
            t_s
        } else {
            log.pieces[i + 1].from_s
        };
        let into = |t: i64| (t - p.from_s) as f64;
        let (from, to) = (into(since_s.max(p.from_s)), into(ends));
        r = add(r, scale(v, (to - from) / slow));
        for b in pushes {
            let (x, y) = (b.begins_in_s.max(from), b.ends_in_s.min(to));
            let hard = norm(b.push_m_s2);
            if y <= x || hard <= 0.0 {
                continue;
            }
            let [u, way, _] = pushed(hard, 0.0, (y - x) / slow);
            let faster = share_of_light(u) * c;
            let along = scale(b.push_m_s2, 1.0 / hard);
            r = add(r, scale(along, way + faster * (to - y) / slow));
            v = add(v, scale(along, faster));
        }
    }
    Some((r, v))
}

/// The craft `log` was last let go from between the stars, by `t_s`, and when.
pub fn left(log: &FlightLog, t_s: i64) -> Option<(&Off, i64)> {
    let (last, _) = log.piece_at(t_s)?;
    log.pieces[..=last].iter().rev().find_map(|p| {
        let State::Adrift {
            off: Some(off),
            epoch_s,
            ..
        } = &p.state
        else {
            return None;
        };
        Some((off, *epoch_s))
    })
}

/// Where `log`'s craft stands off the one it was let go from (`of`, that one's log) at `t_s`, metres, and how it moves
/// from it, m/s. None where the two have not both been between the stars ever since. Call with solved logs.
pub fn apart(log: &FlightLog, of: &FlightLog, t_s: i64) -> Option<(V3, V3)> {
    let (off, since_s) = left(log, t_s)?;
    let c = sse_physics::in_force().constants().c;
    let (_, went) = place(of.piece_at(since_s)?.1, since_s)?;
    let beta = norm(went) * 1000.0 / c;
    if beta >= 1.0 {
        return None;
    }
    // How much slower the clocks aboard run than the map's.
    let slow = if beta > 0.0 { proper(beta) / beta } else { 1.0 };
    let own = moved(log, since_s, t_s, slow)?;
    let its = moved(of, since_s, t_s, slow)?;
    let drift = scale(off.v_m_s, (t_s - since_s) as f64 / slow);
    Some((
        sub(add(add(off.r_m, drift), own.0), its.0),
        sub(add(off.v_m_s, own.1), its.1),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::flightlog::Mark;
    use serde_json::json;

    fn log(name: &str, pieces: Vec<Piece>) -> FlightLog {
        FlightLog {
            construct: name.into(),
            name: name.into(),
            about: String::new(),
            pieces,
            events: vec![],
        }
    }
    fn piece(from_s: i64, to_s: Option<i64>, state: State) -> Piece {
        Piece {
            from_s,
            to_s,
            state,
            mark: Mark::Authored,
            src: None,
            why: None,
            writer: None,
        }
    }
    const FAST: V3 = [0.0, 2.7e5, 0.0]; // km/s: 0.9 of light's speed
    fn adrift(epoch_s: i64, off: Option<Off>) -> State {
        State::Adrift {
            at_pc: adrift_at(&[1.0, 2.0, 3.0], &FAST, 0, epoch_s),
            v_km_s: FAST,
            epoch_s,
            from: None,
            to: None,
            off,
        }
    }
    fn off(r_m: V3, v_m_s: V3) -> Option<Off> {
        Some(Off {
            of: "big".into(),
            r_m,
            v_m_s,
        })
    }
    /// How slow a clock runs at that speed, worked out here by itself.
    fn slow() -> f64 {
        let b = 2.7e8 / sse_core::sheet::C;
        1.0 / sse_core::math::sqrt(1.0 - b * b)
    }

    #[test]
    fn two_that_drift_keep_their_metres_a_parsec_out() {
        let big = log("big", vec![piece(0, None, adrift(0, None))]);
        let small = log(
            "small",
            vec![piece(
                1000,
                None,
                adrift(1000, off([3.25, -40.5, 7.0], [0.0, 0.0, 0.5])),
            )],
        );
        let (r, v) = apart(&small, &big, 1000).unwrap();
        assert_eq!((r, v), ([3.25, -40.5, 7.0], [0.0, 0.0, 0.5]));
        // Half a metre a second by their own clocks, which run more than twice slow.
        let (r, _) = apart(&small, &big, 1600).unwrap();
        assert!((r[2] - (7.0 + 300.0 / slow())).abs() < 1e-6, "{r:?}");
        assert_eq!((r[0], r[1]), (3.25, -40.5));
        // Before it was let go there is nothing to tell.
        assert!(apart(&small, &big, 999).is_none());
    }

    fn leg(from_s: i64, to_s: i64, accel: f64) -> State {
        let b = 2.7e8 / sse_core::sheet::C;
        let at = adrift_at(&[1.0, 2.0, 3.0], &FAST, 0, from_s);
        let _ = to_s;
        State::BetweenStars {
            leg: json!({ "means": "flight", "from": "a", "to": "b", "from_pc": at, "to_pc": [at[0], at[1] + 5.0, at[2]],
                "distance_pc": 5.0, "peak_beta": 0.95_f64.max(b), "coast": true,
                "leaves": { "v_km_s": FAST, "accel_m_s2": accel } }),
        }
    }

    #[test]
    fn the_one_that_lights_its_engines_leaves_the_other_behind() {
        let end = 200_000_000;
        // The big one drifts; the small one burns ahead at 15 m/s² from 100 s after it was let go.
        let big = log("big", vec![piece(0, None, adrift(0, None))]);
        let small = log(
            "small",
            vec![
                piece(0, Some(100), adrift(0, off([0.0, 50.0, 0.0], [0.0; 3]))),
                piece(100, Some(end), leg(100, end, 15.0)),
            ],
        );
        let (r, v) = apart(&small, &big, 130).unwrap();
        let t = 30.0 / slow();
        assert!((r[1] - 50.0 - 7.5 * t * t).abs() < 1e-3, "{r:?}");
        assert!((v[1] - 15.0 * t).abs() < 1e-3, "{v:?}");
        // The other way about: the carrier burns and the one let go falls behind it by as much.
        let big = log(
            "big",
            vec![
                piece(0, Some(100), adrift(0, None)),
                piece(100, Some(end), leg(100, end, 15.0)),
            ],
        );
        let small = log(
            "small",
            vec![piece(0, None, adrift(0, off([0.0, 50.0, 0.0], [0.0; 3])))],
        );
        let (r, _) = apart(&small, &big, 130).unwrap();
        assert!((r[1] - 50.0 + 7.5 * t * t).abs() < 1e-3, "{r:?}");
        // Both burning alike, they stay as they were.
        let small = log(
            "small",
            vec![
                piece(0, Some(100), adrift(0, off([0.0, 50.0, 0.0], [0.0; 3]))),
                piece(100, Some(end), leg(100, end, 15.0)),
            ],
        );
        let (r, v) = apart(&small, &big, 5000).unwrap();
        assert!(norm(sub(r, [0.0, 50.0, 0.0])) < 1e-6 && norm(v) < 1e-9);
    }

    #[test]
    fn one_put_somewhere_else_is_beside_nothing() {
        let elsewhere = State::Adrift {
            at_pc: [4.0, 2.0, 3.0],
            v_km_s: FAST,
            epoch_s: 50,
            from: None,
            to: None,
            off: None,
        };
        let big = log(
            "big",
            vec![
                piece(0, Some(50), adrift(0, None)),
                piece(50, None, elsewhere),
            ],
        );
        let small = log(
            "small",
            vec![piece(0, None, adrift(0, off([1.0, 0.0, 0.0], [0.0; 3])))],
        );
        assert!(apart(&small, &big, 49).is_some());
        assert!(apart(&small, &big, 60).is_none());
    }
}
