//! One craft towing another in empty space (`tow.rs`), against what can be worked out by hand.

use super::*;

fn settings() -> HangSettings {
    crate::settings().descent.hang.clone()
}
/// A kilometre of strong line, and a hulk ten times as heavy as the tug.
fn line(end_mass_kg: f64) -> Line {
    Line {
        length_m: 1000.0,
        radius_m: 0.02,
        density_kg_m3: 2000.0,
        strength_j_kg: 5.0e7,
        end_mass_kg,
        end_radius_m: 30.0,
    }
}
const TUG: f64 = 100_000.0;
const HULK: f64 = 1_000_000.0;
const PUSH: f64 = 1.0e6;
fn tow(burn_s: f64, slack_m: f64) -> Tow {
    Tow {
        thrust_n: PUSH,
        burn_s,
        slack_m,
        brakes_n: 0.0,
        aside_m: 0.0,
        meet_m: 80.0,
    }
}

#[test]
fn nothing_is_lost_between_them_and_the_steady_pull_is_the_loads_share() {
    let l = line(HULK);
    let r = towed(&settings(), TUG, &l, &tow(60.0, 0.0), 60.0, 0.5);
    let q = r.moments.last().unwrap();
    let p = TUG * q.ship_m_s + HULK * q.load_m_s;
    // What the line itself carries is a quarter of a per cent of this.
    assert!((p / (PUSH * q.after_s) - 1.0).abs() < 0.005, "{p}");
    // Its bounce has died down to a wobble about the steady pull.
    let late: Vec<f64> = r
        .moments
        .iter()
        .rev()
        .take(40)
        .map(|q| q.load_pull_n)
        .collect();
    let mean = late.iter().sum::<f64>() / late.len() as f64;
    assert!(
        (mean / r.steady_n - 1.0).abs() < 0.03,
        "{mean} {}",
        r.steady_n
    );
    assert!((r.steady_n / (PUSH * 10.0 / 11.0) - 1.0).abs() < 1e-9);
    // Taken up from tight, a spring is pulled to twice its steady pull at the most.
    assert!(r.pull_most_n > 1.3 * r.steady_n && r.pull_most_n < 2.2 * r.steady_n);
}

#[test]
fn a_snatch_is_as_hard_as_the_speed_the_slack_let_her_gather() {
    let l = line(HULK);
    let slack = 100.0;
    let r = towed(&settings(), TUG, &l, &tow(60.0, slack), 60.0, 0.5);
    let v = m::sqrt(2.0 * PUSH / TUG * slack);
    let reduced = TUG * HULK / (TUG + HULK);
    let stiff = r.parts_at_n / settings().stretch_at_break / l.length_m;
    // A spring stopping them: v times the root of stiffness times the mass they share, on top of the steady pull.
    let hard = v * m::sqrt(stiff * reduced) + r.steady_n;
    assert!(
        (r.pull_most_n / hard - 1.0).abs() < 0.25,
        "{} {hard}",
        r.pull_most_n
    );
    assert!(r.pull_most_n > 5.0 * r.steady_n);
    assert!(r.parted_s.is_none());
}

#[test]
fn when_she_stops_what_she_tows_comes_on_and_runs_into_her() {
    let l = line(HULK);
    let go = |brakes_n: f64| {
        let f = Tow {
            brakes_n,
            ..tow(60.0, 0.0)
        };
        towed(&settings(), TUG, &l, &f, 1500.0, 1.0)
    };
    let r = go(0.0);
    let (loose, met) = (r.loose_s.unwrap(), r.met_s.unwrap());
    assert!((60.0..61.0).contains(&loose), "{loose}");
    let closing = r.met_m_s.unwrap();
    // What the stretch gives back: the steady pull over the root of stiffness times the mass they share.
    let stiff = r.parts_at_n / settings().stretch_at_break / l.length_m;
    let most = r.steady_n / m::sqrt(stiff * TUG * HULK / (TUG + HULK));
    assert!(
        closing > 0.3 * most && closing < 1.3 * most,
        "{closing} {most}"
    );
    assert!((met - loose) * closing > 0.8 * (l.length_m - 80.0));
    // With no size told for either they still meet, a little later: they do not pass through each other.
    let f = Tow {
        meet_m: 0.0,
        ..tow(60.0, 0.0)
    };
    let bare = towed(&settings(), TUG, &l, &f, 1500.0, 1.0);
    let later = bare.met_s.unwrap() - met;
    assert!(
        (later * closing / 80.0 - 1.0).abs() < 0.05,
        "{later} s later"
    );
    // Holding itself back, it never reaches her.
    assert!(go(20_000.0).met_s.is_none());
}

#[test]
fn a_line_too_thin_parts_and_leaves_what_it_towed_behind() {
    let l = Line {
        radius_m: 0.001,
        ..line(HULK)
    };
    let r = towed(&settings(), TUG, &l, &tow(60.0, 50.0), 60.0, 0.5);
    assert!(r.parted_s.is_some() && r.met_s.is_none());
    let q = r.moments.last().unwrap();
    assert!(q.ship_m_s > 500.0 && q.load_m_s < 5.0, "{q:?}");
}

#[test]
fn it_does_not_hang_on_how_many_lengths_the_line_is_followed_as() {
    let l = line(HULK);
    let go = |tow_pieces: usize| {
        let s = HangSettings {
            tow_pieces,
            ..settings()
        };
        towed(&s, TUG, &l, &tow(60.0, 100.0), 20.0, 0.5)
    };
    let (a, b) = (go(24), go(48));
    assert!(
        (a.pull_most_n / b.pull_most_n - 1.0).abs() < 0.03,
        "{} {}",
        a.pull_most_n,
        b.pull_most_n
    );
}
