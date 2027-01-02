//! R4: how many comets come, from where, and that one date has the same ones.

use crate::arrivals::*;
use crate::dust::Planet;
use crate::{Host, Settings};
use sse_core::quantity::consts::JULIAN_YEAR;
use sse_core::{Address, Seed};
use sse_formation::leftovers::{Cloud, Spread, Tilt, ZETA_1_2};

/// Now, seconds from the origin: 13.8 billion years.
const NOW: i64 = 435_000_000_000_000_000;

fn sun() -> Host {
    Host {
        luminosity_lsun: 1.0,
        mass_msun: 1.0,
        age_myr: 4570.0,
    }
}

fn planet(name: &str, a_au: f64, mass_kg: f64, radius_m: f64) -> Planet {
    Planet {
        name: name.into(),
        a_au,
        mass_kg,
        radius_m,
    }
}

/// The Sun's planets that matter here (NSSDC fact sheets).
fn giants() -> Vec<Planet> {
    vec![
        planet("Earth", 1.0, 5.97e24, 6.371e6),
        planet("Jupiter", 5.20, 1.898e27, 6.9911e7),
        planet("Saturn", 9.54, 5.683e26, 5.8232e7),
        planet("Uranus", 19.19, 8.681e25, 2.5362e7),
        planet("Neptune", 30.07, 1.024e26, 2.4622e7),
    ]
}

/// The Sun's far cloud and scattered disc as estimated from its comets
/// (Brasser and Morbidelli 2013; Brasser and Wang 2015).
fn clouds() -> Vec<Cloud> {
    let sys = Address::universe("t").unwrap().child("sys", 1).unwrap();
    let one = |k: u64, kind: &str, a: [f64; 2], over_1km: f64| Cloud {
        address: sys.child("cloud", k).unwrap(),
        kind: kind.into(),
        around: None,
        source: "belt-0".into(),
        a_min_au: a[0],
        a_max_au: a[1],
        a_log: true,
        e: Spread::Thermal,
        i: Tilt::Isotropic,
        solid: [50_000, 300_000, 200_000, 400_000, 30_000, 20_000],
        water_from: vec![],
        largest_km: 2_000.0,
        over_1km,
        n_top: 1.0,
        norm: ZETA_1_2,
    };
    vec![
        one(0, "oort", [3_000.0, 100_000.0], 1e11),
        one(1, "scattered-disc", [45.0, 900.0], 6e9),
    ]
}

fn sky<'a>(clouds: &'a [Cloud], planets: &'a [Planet], passes: &'a [Pass]) -> Sky<'a> {
    Sky {
        host: sun(),
        clouds,
        planets,
        others: &[],
        nearby_kg_m3: 6.77e-21,
        passes,
    }
}

fn a_century(a: &Arrivals, came: Came, at: i64) -> f64 {
    (a.supplies(at).iter().filter(|s| s.came == came))
        .map(|s| s.a_century)
        .sum()
}

const fn years(y: i64) -> i64 {
    y * JULIAN_YEAR as i64
}

/// Alpha-Centauri-like star through the cloud, `myr` ago.
fn pass(myr: i64) -> Pass {
    Pass {
        id: "one".into(),
        at_s: NOW - years(myr * 1_000_000),
        distance_m: 7.5e14,
        speed_m_s: 2e4,
        mass_kg: 1.99e30,
    }
}

/// The Sun's comets: a few new ones a decade within about 3 AU (Heisler
/// 1990), and some hundreds that come back (Brasser and Wang 2015).
#[test]
fn the_sun_has_about_the_comets_it_has() {
    let (s, c, p) = (Settings::default(), clouds(), giants());
    let k = sky(&c, &p, &[]);
    let a = Arrivals::new(Seed::from_text("r4"), &k, &s);
    let au = a.within_m / s.comet.au_m;
    assert!((2.3..3.5).contains(&au), "{au}");
    let (new, caught, handed) = (
        a_century(&a, Came::New, NOW),
        a_century(&a, Came::Caught, NOW),
        a_century(&a, Came::Handed, NOW),
    );
    assert!((10.0..80.0).contains(&new), "{new}");
    assert!((0.1..2.0).contains(&caught), "{caught}");
    assert!((1.0..5.0).contains(&handed), "{handed}");
    let near = a.near(NOW, years(2), 1000);
    let of = |c: Came| near.iter().filter(|x| x.came == c).count();
    assert!(
        (20..1000).contains(&of(Came::Handed)),
        "{}",
        of(Came::Handed)
    );
}

/// A star through the cloud brings a shower that dies away in a few Myr.
#[test]
fn a_passing_star_brings_a_shower_and_it_ends() {
    let (s, c, p) = (Settings::default(), clouds(), giants());
    let rate = |passes: &[Pass]| {
        let k = sky(&c, &p, passes);
        let a = Arrivals::new(Seed::from_text("r4"), &k, &s);
        (
            a_century(&a, Came::New, NOW),
            a_century(&a, Came::Handed, NOW),
        )
    };
    let (quiet, handed) = rate(&[]);
    let (fresh, handed_too) = rate(&[pass(1)]);
    let (old, _) = rate(&[pass(40)]);
    let (to_come, _) = rate(&[pass(-1)]);
    eprintln!("quiet {quiet:.1}, one Myr after {fresh:.1}, forty after {old:.1}");
    assert!(fresh > 3.0 * quiet, "{fresh} against {quiet}");
    assert!((old - quiet).abs() < 1e-9 * quiet, "{old}");
    assert!((to_come - quiet).abs() < 1e-9 * quiet);
    assert_eq!(handed, handed_too, "the disc feels no passing star");
    // The comets it sends say which star.
    let one = [pass(1)];
    let k = sky(&c, &p, &one);
    let a = Arrivals::new(Seed::from_text("r4"), &k, &s);
    let near = a.near(NOW, years(2), 50);
    let new: Vec<_> = near.iter().filter(|x| x.came == Came::New).collect();
    assert!(!new.is_empty());
    assert!(new.iter().all(|x| x.sent_by.as_deref() == Some("one")));
}

/// With no planet to throw them, nothing comes back; a cloud still drips.
#[test]
fn no_giant_hands_nothing_in() {
    let (s, c) = (Settings::default(), clouds());
    let earth = vec![planet("Earth", 1.0, 5.97e24, 6.371e6)];
    let k = sky(&c, &earth, &[]);
    let a = Arrivals::new(Seed::from_text("r4"), &k, &s);
    assert_eq!(a_century(&a, Came::Handed, NOW), 0.0);
    assert_eq!(a_century(&a, Came::Caught, NOW), 0.0);
    assert!(a_century(&a, Came::New, NOW) > 0.0);
}

/// A comet is its address: found again alone, the same whatever was asked
/// first, a month later still there; one no stretch of time brings is not.
#[test]
fn a_comet_is_found_again_by_its_address() {
    let (s, c, p) = (Settings::default(), clouds(), giants());
    let k = sky(&c, &p, &[]);
    let a = Arrivals::new(Seed::from_text("r4"), &k, &s);
    let near = a.near(NOW, years(1), 6);
    assert!(near.len() > 3);
    let b = Arrivals::new(Seed::from_text("r4"), &k, &s);
    for x in &near {
        let key = Key::parse(x.address.rsplit_once("/obj:").unwrap().1).unwrap();
        let cloud = c.iter().find(|c| c.address.to_string() == x.cloud).unwrap();
        assert_eq!(b.find(cloud, key).as_ref(), Some(x));
        let m = b.member(cloud, x, NOW).unwrap();
        assert!((m.diameter_km / x.diameter_km - 1.0).abs() < 0.3, "{m:?}");
        let (r, want) = (m.place.r_au * s.comet.au_m, x.distance_m(NOW));
        assert!((r / want - 1.0).abs() < 1e-6, "{r} {want}");
    }
    assert_eq!(
        b.find(&c[0], Key::parse("new@4.0.999999999").unwrap()),
        None
    );
    assert_eq!(b.find(&c[1], Key::parse("new@4.0.0").unwrap()), None);
    assert_eq!(Key::parse("new@04.0.0"), None);
    assert_eq!(Key::parse("12"), None);
}

/// A new comet from tens of thousands of AU is where Kepler says, all the way
/// in: at its nearest at its nearest, and out again at the parabola's pace.
#[test]
fn a_comet_from_far_off_comes_in_on_time() {
    let (s, c, p) = (Settings::default(), clouds(), giants());
    let k = sky(&c, &p, &[]);
    let a = Arrivals::new(Seed::from_text("r4"), &k, &s);
    let x = (a.near(NOW, years(30), 40).into_iter())
        .find(|x| x.came == Came::New)
        .unwrap();
    assert!((x.distance_m(x.first_s) / x.nearest_m - 1.0).abs() < 1e-6);
    // Barker: t = sqrt(2 q³ / GM) (D + D³/3), r = q (1 + D²); at D = 1, r = 2q.
    let q = x.nearest_m;
    let t = (2.0 * q * q * q / 1.327_124_4e20).sqrt() * (4.0 / 3.0);
    for at in [x.first_s + t as i64, x.first_s - t as i64] {
        let r = x.distance_m(at) / x.nearest_m;
        assert!((r - 2.0).abs() < 1e-3, "{r}");
    }
}

/// A heavy giant next to its disc emptied it long ago: what it still sends
/// in is a trickle, where Neptune has hardly begun.
#[test]
fn a_heavy_giant_has_used_its_disc_up() {
    let (s, c) = (Settings::default(), clouds());
    let p = vec![planet("Brute", 5.2, 1.9e28, 7.5e7)];
    let young = Sky {
        host: Host {
            age_myr: 1.0,
            ..sun()
        },
        ..sky(&c, &p, &[])
    };
    let old = sky(&c, &p, &[]);
    let rate = |k: &Sky| {
        a_century(
            &Arrivals::new(Seed::from_text("r4"), k, &s),
            Came::Handed,
            NOW,
        )
    };
    assert!(rate(&young) > 1e3, "{}", rate(&young));
    assert!(rate(&old) < 1.0, "{}", rate(&old));
}

/// Asked over a long time, as many come as the supply says.
#[test]
fn as_many_come_as_the_supply_says() {
    let (s, c) = (Settings::default(), clouds());
    let p = vec![planet("Brute", 5.2, 1.9e28, 7.5e7)];
    let k = sky(&c, &p, &[]);
    let a = Arrivals::new(Seed::from_text("r4"), &k, &s);
    let (found, due) = a.tally(&c[1], Came::Handed, 0..300_000);
    eprintln!("{found} {due}");
    assert!(
        (found as f64 - due).abs() < 4.0 * due.sqrt() + 1.0,
        "{found} {due}"
    );
}

/// A hot giant inside where the ice wakes catches only comets that come in as far as itself: each has a real orbit,
/// and one that crosses the giant's.
#[test]
fn a_close_in_giant_catches_what_crosses_its_path() {
    let (c, s) = (clouds(), Settings::default());
    let p = vec![planet("Hot", 0.3, 4.0e28, 7.0e7)];
    let sky = sky(&c, &p, &[]);
    let a = Arrivals::new(Seed::from_text("hot"), &sky, &s);
    let mut seen = 0;
    for century in 0..40 {
        let at = NOW + century * 100 * JULIAN_YEAR as i64;
        for x in a.near(at, 50 * JULIAN_YEAR as i64, 20) {
            assert!(x.e > 0.0 && x.e < 1.0, "{x:?}");
            if x.came == Came::Caught {
                seen += 1;
                let giant = 0.3 * s.comet.au_m;
                assert!(
                    x.nearest_m <= giant && x.a_m * (1.0 + x.e) >= giant * 0.999,
                    "{x:?}"
                );
            }
        }
    }
    assert!(seen > 0);
}

/// A comet falls from the outer system and goes back out towards it: long and
/// narrow, whatever giants there are (Alex, 1 Jan 2027: "don't they have highly
/// elliptical orbits"). The Sun's are Jupiter's: most turn back beyond it.
#[test]
fn comets_handed_in_are_long_and_narrow() {
    let (s, c) = (Settings::default(), clouds());
    let au = s.comet.au_m;
    let giant = |a_au: f64| Planet {
        a_au,
        mass_kg: 1e28,
        ..giants()[0].clone()
    };
    for planets in [
        giants(),
        vec![giant(1.0)],
        vec![giant(1.0), giant(4.0), giant(9.0)],
    ] {
        let k = sky(&c, &planets, &[]);
        let a = Arrivals::new(Seed::from_text("r4"), &k, &s);
        let (p, from) = a.hands.unwrap();
        let key = |stretch| Key {
            came: Came::Handed,
            stretch,
            class: 0,
            n: 0,
        };
        let mut e: Vec<f64> = (0..400)
            .map(|n| a.draw(&c[1], key(n)).unwrap())
            .map(|x| {
                let far = x.a_m * (1.0 + x.e);
                assert!(far > 0.999 * p.a_m, "turns back at {} AU", far / au);
                assert!(far < 1.001 * from, "goes out to {} AU", far / au);
                x.e
            })
            .collect();
        e.sort_by(f64::total_cmp);
        eprintln!(
            "{} AU from {}: {:?}",
            p.a_m / au,
            from / au,
            (e.len(), e.first(), e.get(e.len() / 2))
        );
        assert!(e[0] > 0.15 && e[200] > 0.5, "{e:?}");
    }
}
/// The Sun's short-period comets coming within 2.5 AU: about 300 over a
/// kilometre, the biggest some tens of kilometres across, since Jupiter throws
/// them out before the Sun can gather the giants of their disc.
#[test]
fn the_suns_short_comets_are_as_many_and_as_big_as_those_seen() {
    let (s, c, g) = (Settings::default(), clouds(), giants());
    let k = sky(&c, &g, &[]);
    for seed in ["a", "b", "c"] {
        let a = Arrivals::new(Seed::from_text(seed), &k, &s);
        let km: Vec<f64> = (a.near(NOW, years(20), 3000).iter())
            .filter(|x| x.came == Came::Handed && x.nearest_m < 2.5 * s.comet.au_m)
            .map(|x| x.diameter_km)
            .collect();
        let most = km.iter().copied().fold(0.0, f64::max);
        assert!((200..400).contains(&km.len()), "{seed}: {}", km.len());
        assert!(most > 5.0 && most < 60.0, "{seed}: {most} km");
    }
}
