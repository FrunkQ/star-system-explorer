//! RB4: an edit to a pair block reaches the aged pair, the lone star's death
//! and the gas flowing between two stars. Each block's outputs are scaled by
//! 1.1 and the answer must move; a Rust copy of the block's sum would leave it.
use crate::epoch::Ageing;
use crate::flow::{flows_now, DiscAsk, PairNow, PairStar};
use crate::lone_death_tests::round;
use crate::pair::PairSettings;
use crate::pair_tests::two;
use crate::scenario;
use sse_physics::probe::scaled;

fn moves(id: &str, read: &dyn Fn() -> String) {
    assert_ne!(
        read(),
        scaled(id, 1.1, read),
        "an edit to {id} does not reach the answer"
    );
}

#[test]
fn an_edit_to_a_pair_block_reaches_the_aged_pair() {
    let rows = |l: crate::pair::PairLine| format!("{:?}", l.rows);
    // An Algol, and a pair unequal enough that its donor's thermal timescale sets the pace.
    let algol = || rows(two(3.0, 1.5, 0.08, 0.0, 400.0, &[]));
    moves("sse.orbit.overflow_rate", &algol);
    let unequal = || rows(two(5.0, 2.0, 0.08, 0.0, 120.0, &[]));
    moves("sse.star.thermal_timescale", &unequal);
    // Two low-mass stars close in: waves always, braking while tides lock them.
    let close = || rows(two(0.9, 0.8, 0.02, 0.0, 200.0, &[]));
    moves("sse.orbit.gw_decay", &close);
    moves("sse.star.magnetic_braking", &close);
    // A death in a pair, and a black hole fed past its Eddington rate.
    let massive = || rows(two(40.0, 8.0, 2.0, 0.0, 60.0, &[]));
    moves("sse.orbit.kick_jump", &massive);
    moves("sse.feed.eddington", &massive);
}

#[test]
fn an_edit_to_the_kick_block_reaches_a_lone_death() {
    let st = scenario::settings();
    let sp = round(12.0, &["Jupiter", "Neptune"]);
    moves("sse.orbit.kick_jump", &|| {
        let a = Ageing::new(&st, &sp).unwrap();
        let r = a.run(a.star.line.t_end + 1.0).unwrap();
        format!("{:?}", r.events)
    });
}

#[test]
fn an_edit_to_a_stream_block_reaches_the_flow() {
    let star = |a: &str, m: f64, r: f64, ph: &str, t: Option<f64>| PairStar {
        address: a.into(),
        mass_msun: m,
        radius_rsun: r,
        phase: ph.into(),
        teff_k: t,
        transfer_msun_yr: None,
    };
    let read = || {
        let r = flows_now(
            &[PairNow {
                a: star("fed", 1.5, 1.5, "main sequence", Some(7000.0)),
                b: star("giver", 1.0, 7.0, "giant", Some(4800.0)),
                separation_au: 0.08,
                eccentricity: 0.0,
            }],
            &PairSettings::default(),
            &|_: &DiscAsk| None,
        )
        .expect("read");
        let s = r.flows[0].stream.clone().expect("a stream");
        format!("{} {:?}", s.circularisation_au, s.hot_spot)
    };
    moves("sse.orbit.circularisation_radius", &read);
    moves("sse.feed.hot_spot", &read);
}
