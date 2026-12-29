//! GD2: seas that boil, steam that leaks, air a dying star strips.
use crate::branch::{self, Request};
use crate::epoch::{Ageing, AgeingRun, SystemSpec};
use crate::scenario;
use crate::worlds::{WorldNow, WorldSpec};
use sse_chronicle::Chronicle;
use sse_resolve::books::Page;
use sse_resolve::Books;

const OCEAN: f64 = 1.4e21;
const AIR: f64 = 5.15e18;

/// The Sun's family with Earth's sea and air on its Earth.
fn wet(water: f64, air: f64) -> SystemSpec {
    let mut s = scenario::solar_system();
    let earth = s.planets.iter().find(|p| p.name == "Earth").unwrap();
    s.worlds = vec![WorldSpec {
        address: earth.address.clone(),
        name: "Earth".into(),
        orbiter: earth.address.clone(),
        gravity_m_s2: 9.82,
        radius_m: 6.371e6,
        water_kg: water,
        albedo: 0.3,
        air: [("n2", 0.755), ("o2", 0.232), ("ar", 0.013)]
            .map(|(g, x)| (g.to_string(), x * air))
            .into(),
    }];
    s
}

/// A run, with every flow its books hold checked against the star's shipped
/// level row: the kernel refuses a look-ahead whose books say anything else.
fn aged(s: &SystemSpec, to: f64) -> AgeingRun {
    let set = scenario::settings();
    let r = Ageing::new(&set, s).unwrap().run(to).unwrap();
    let rows = sse_builtin::text("packs/base-cosmos/levels.json");
    let rows = sse_resolve::Levels::load(&[rows], &|_| true).unwrap();
    r.books.books().unwrap().check(&rows).unwrap();
    r
}

fn course(r: &AgeingRun) -> Vec<(f64, WorldNow)> {
    r.snapshots
        .iter()
        .filter_map(|s| Some((s.age_myr, s.worlds.first()?.clone())))
        .collect()
}

#[test]
fn a_sea_falls_step_by_step_then_its_steam_leaks_away() {
    let r = aged(&wet(OCEAN, AIR), 12_000.0);
    let when = |k: &str| r.events.iter().find(|e| e.kind == k).map(|e| e.age_myr);
    let c = course(&r);
    let (starts, dry) = (when("oceans_lost").unwrap(), when("seas_dry").unwrap());
    // By hand: 1.4e21 kg over Earth is 2,750 kg/cm2, 6.8e12 J/m2 to boil; the
    // Sun brightens about 1% in 100 Myr, so the extra grows 3 W/m2 in that
    // time and has added that much in some 4 Myr.
    assert!((1.0..10.0).contains(&(dry - starts)), "{}", dry - starts);
    let falling = c
        .iter()
        .filter(|(_, w)| w.sea_left > 0.0 && w.sea_left < 1.0);
    assert!(falling.count() >= 8);
    assert!(c.windows(2).all(|w| w[1].1.sea_left <= w[0].1.sea_left));
    let most = c.iter().map(|x| x.1.steam_pa).fold(0.0, f64::max);
    assert!((2.4e7..2.8e7).contains(&most), "{most} Pa of steam");
    // The rest of the air outlives the steam's sea by billions of years.
    assert!(when("air_lost").is_none_or(|t| t > dry + 1000.0));
}

#[test]
fn what_leaves_a_world_reaches_its_systems_gas_to_the_unit() {
    let s = wet(OCEAN, AIR);
    let r = aged(&s, 12_000.0);
    let b = r.books.books().unwrap();
    assert!(
        b.overdrawn(|_| false).is_empty(),
        "{:?}",
        b.overdrawn(|_| false)
    );
    let end = i64::MAX;
    let begin = b.held(i64::MIN, |_| true);
    assert_eq!(begin, b.held(end, |_| true));
    // Hydrogen and oxygen of a whole ocean, in 1e12 kg.
    assert_eq!(begin["hydrogen"] + begin["oxygen"], (OCEAN / 1e12) as i128);
    // The books and the step's own shares say the same.
    let sea = sse_resolve::Account::new(&s.worlds[0].address.parse().unwrap(), "sea");
    for snap in &r.snapshots {
        let Some(w) = snap.worlds.first() else {
            continue;
        };
        let kg =
            (b.balance(&sea, "hydrogen", snap.at_s) + b.balance(&sea, "oxygen", snap.at_s)) as f64;
        assert!((kg / (OCEAN / 1e12) - w.sea_left).abs() < 1e-8);
    }
}

#[test]
fn the_sum_lands_on_the_same_dates_with_steps_half_as_long() {
    let s = wet(OCEAN, AIR);
    let run = |share: f64| {
        let mut set = scenario::settings();
        set.worlds.as_mut().unwrap().step_share = share;
        let r = Ageing::new(&set, &s).unwrap().run(12_000.0).unwrap();
        ["seas_dry", "steam_lost", "air_lost"]
            .map(|k| r.events.iter().find(|e| e.kind == k).map(|e| e.age_myr))
    };
    let (a, b) = (run(0.02), run(0.01));
    for (x, y) in a.iter().zip(&b) {
        match (x, y) {
            (Some(x), Some(y)) => assert!((x - y).abs() < 0.01 * x, "{x} {y}"),
            (x, y) => assert_eq!(x, y),
        }
    }
}

#[test]
fn worlds_change_nothing_else_about_a_run() {
    let with = aged(&wet(OCEAN, AIR), 13_000.0);
    let without = aged(&scenario::solar_system(), 13_000.0);
    let mut k = with.snapshots.iter();
    for s in &without.snapshots {
        let same = k.find(|x| x.age_myr == s.age_myr).unwrap();
        assert_eq!((&same.star, &same.planets), (&s.star, &s.planets));
    }
    assert!(without.books.is_empty());
}

/// A film's dates are read off the same run: they come between its own steps,
/// on the curve those steps are on, and move none of them.
#[test]
fn dates_asked_for_besides_the_runs_own_change_nothing_it_says() {
    let yr = sse_physics::constant_or_shipped("yr_julian").unwrap();
    for spec in [wet(OCEAN, AIR), scenario::solar_system()] {
        let plain = aged(&spec, 12_000.0);
        let mut set = scenario::settings();
        let at = |i: usize| plain.snapshots[i].age_myr;
        let n = plain.snapshots.len();
        for i in n / 3..n / 3 + 8 {
            for k in 1..4 {
                let age = at(i) + (at(i + 1) - at(i)) * f64::from(k) / 4.0;
                set.also_s.push(age * 1.0e6 * yr);
            }
        }
        let film = Ageing::new(&set, &spec).unwrap().run(12_000.0).unwrap();
        assert_eq!(film.snapshots.len(), n + 24);
        assert_eq!(film.events, plain.events);
        for s in &plain.snapshots {
            assert!(film.snapshots.contains(s), "the step at {}", s.age_myr);
        }
        for w in film.snapshots.windows(3) {
            for (a, b, c) in w[0]
                .worlds
                .iter()
                .zip(&w[1].worlds)
                .zip(&w[2].worlds)
                .map(|((a, b), c)| (a.sea_left, b.sea_left, c.sea_left))
            {
                assert!(a >= b && b >= c, "the sea rose: {a} {b} {c}");
            }
        }
    }
}

#[test]
fn a_look_ahead_keeps_its_books_and_replays_to_the_same_head() {
    let set = scenario::settings();
    let mut ch = Chronicle::new();
    let look = branch::look_ahead(
        &mut ch,
        Request::new(wet(OCEAN, AIR), set, 12_000.0),
        &mut |_| true,
    )
    .unwrap()
    .unwrap();
    assert!(ch
        .events()
        .iter()
        .all(|e| Page::of_event(e).unwrap().is_none()));
    branch::commit(&mut ch, &look).unwrap();
    let pages: Vec<Page> = ch
        .events()
        .iter()
        .filter_map(|e| Page::of_event(e).unwrap())
        .collect();
    assert_eq!(pages, std::slice::from_ref(&look.run.books));
    let books: Books = pages[0].books().unwrap();
    assert_eq!(books.page(), pages[0]);
    assert_eq!(branch::replay(&ch).unwrap().events(), ch.events());
}

/// A world too far out for the dying star's wind to clear: the white dwarf's
/// own hard light, most of what it gives while it is new, takes the air.
#[test]
fn a_new_white_dwarfs_light_drives_off_air_its_wind_left() {
    let mut far = wet(0.0, 100.0 * AIR);
    let jupiter = far.planets.iter().find(|p| p.name == "Jupiter").unwrap();
    far.worlds[0].orbiter = jupiter.address.clone();
    let r = aged(&far, 13_000.0);
    let died = r.events.iter().find(|e| e.kind == "planetary_nebula");
    let died = died.unwrap().age_myr;
    let left = |after: f64| {
        let c = course(&r);
        c.iter().rfind(|x| x.0 <= died + after).unwrap().1.air_left
    };
    // The giant's own light is soft, however bright: nothing goes before.
    assert!(left(-1.0) > 0.99, "{}", left(-1.0));
    assert!(left(1_000.0) < 0.95 * left(-1.0), "{}", left(1_000.0));
}

#[test]
fn a_world_with_no_sea_keeps_its_air_until_the_wind_blows() {
    let r = aged(&wet(0.0, AIR), 12_500.0);
    let c = course(&r);
    let early = c.iter().filter(|x| x.0 < 9_000.0);
    assert!(early.clone().count() > 3);
    assert!(early
        .clone()
        .all(|x| x.1.air_left == 1.0 && x.1.steam_pa == 0.0));
    assert!(r
        .events
        .iter()
        .all(|e| e.kind != "seas_dry" && e.kind != "steam_lost"));
}
