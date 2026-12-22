//! BV4: one snapshot shape and one snapshot writer; moons step with their
//! planet; a planet set loose leaves the system.
use crate::branch::{self, snapshot_facts};
use crate::epoch::Ageing;
use crate::lone_death_tests::round;
use crate::scenario;
use sse_core::cbor::Value;
use sse_core::Address;
use std::sync::OnceLock;

fn aged() -> &'static scenario::Aged {
    static A: OnceLock<scenario::Aged> = OnceLock::new();
    A.get_or_init(scenario::age_the_solar_system)
}

fn at(s: &str) -> Address {
    s.parse().unwrap()
}

#[test]
fn each_snapshot_carries_its_date_and_each_planet_its_address() {
    let a = aged();
    let sp = &a.look.request.system;
    for s in &a.look.run.snapshots {
        assert_eq!(s.at_s, branch::universe_time(sp, s.age_myr).s);
        let addresses: Vec<&str> = s.planets.iter().map(|p| p.address.as_str()).collect();
        let want: Vec<&str> = sp.planets.iter().map(|p| p.address.as_str()).collect();
        assert_eq!(addresses, want);
    }
}

#[test]
fn a_swallowed_planets_moons_go_down_with_it() {
    let a = aged();
    let mut sp = a.look.request.system.clone();
    let last = a.look.run.snapshots.last().unwrap();
    let gone = last
        .planets
        .iter()
        .find(|p| p.engulfed)
        .expect("a swallowed planet");
    let kept = last
        .planets
        .iter()
        .find(|p| !p.engulfed)
        .expect("a planet kept");
    let moon = format!("{}/body:0", gone.address);
    let far_moon = format!("{}/body:0", kept.address);
    for p in &mut sp.planets {
        if p.address == gone.address {
            p.moons = vec![moon.clone()];
        }
        if p.address == kept.address {
            p.moons = vec![far_moon.clone()];
        }
    }
    let (set, subjects) = snapshot_facts(&sp, last).unwrap();
    assert_eq!(set[&at(&moon)]["body.engulfed"], Value::Bool(true));
    assert!(subjects.contains(&at(&moon)));
    // A kept planet's moon is not written: it rides on its planet's orbit.
    assert!(!set.contains_key(&at(&far_moon)));
    assert!(!subjects.contains(&at(&far_moon)));
}

#[test]
fn a_planet_set_loose_leaves_the_system_and_takes_its_moons() {
    let mut st = scenario::settings();
    st.pairs.kick_sigma_kms = 0.0;
    let mut sp = round(12.0, &["Jupiter", "Neptune"]);
    let jupiter = sp.planets[0].address.clone();
    let moon = format!("{jupiter}/body:0");
    sp.planets[0].moons = vec![moon.clone()];
    let a = Ageing::new(&st, &sp).unwrap();
    let r = a.run(a.star.line.t_end + 1.0).unwrap();
    let last = r.snapshots.last().unwrap();
    assert!(last.planets.iter().all(|p| p.unbound));
    let (set, _) = snapshot_facts(&sp, last).unwrap();
    let row = &set[&at(&jupiter)];
    assert_eq!(row["body.unbound"], Value::Bool(true));
    assert_eq!(row["body.engulfed"], Value::Bool(false));
    assert!(
        !row.contains_key("orbit.semi_major_axis"),
        "its last orbit no longer describes anything: {row:?}"
    );
    assert_eq!(set[&at(&moon)]["body.unbound"], Value::Bool(true));
}
