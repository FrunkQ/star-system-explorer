use crate::*;
use sse_core::quantity::consts::{AU, JULIAN_YEAR};
use sse_core::sheet as s;

const GYR: f64 = 1.0e9 * JULIAN_YEAR;

fn mix(of: &[(&str, f64)]) -> Mix {
    let mut out = [0.0; N];
    for (id, x) in of {
        out[place_of(id)] = *x;
    }
    out
}

/// A Sun of steady light and the crown's own fading.
struct Sun {
    a_m: f64,
    light: f64,
}

impl Sky for Sun {
    fn light(&self, t: f64) -> Result<Light, String> {
        let all = self.light * s::S_SUN * (AU / self.a_m) * (AU / self.a_m);
        Ok(Light {
            all,
            hard: all * hard_share(t, 1.0, 5772.0, 274.0)?,
        })
    }
    fn distance_m(&self, _: f64) -> f64 {
        self.a_m
    }
    fn wind_kg(&self, _: f64, _: f64) -> f64 {
        0.0
    }
}

const CARE: Care = Care {
    step_share: 0.05,
    nothing_kg: 5.0e11,
};

/// Small stars stay harsh for longer: two that have been measured, and the Sun,
/// whose own fading does not change.
#[test]
fn a_small_star_keeps_its_hard_light_for_longer() {
    let share =
        |gyr: f64, msun: f64, teff: f64, g: f64| hard_share(gyr * GYR, msun, teff, g).unwrap();
    // Ribas et al. 2005: 29.7 erg/cm2/s at 1 au a billion years in.
    let sun = share(1.0, 1.0, 5772.0, 274.0);
    assert!((sun / 2.173e-5 - 1.0).abs() < 1e-6, "{sun}");
    // Proxima Centauri at 4.85 Gyr (Ribas et al. 2016): 307 erg/cm2/s on a world
    // in 0.65 of Earth's light. TRAPPIST-1 at 7.6 Gyr (Wheatley et al. 2017):
    // 6 to 9 parts in 10,000.
    for (gyr, msun, teff, g, seen) in [
        (4.85, 0.12, 3040.0, 1500.0, 3.4e-4),
        (7.6, 0.09, 2566.0, 1700.0, 7.5e-4),
    ] {
        let got = share(gyr, msun, teff, g);
        assert!(
            (0.5..2.0).contains(&(got / seen)),
            "{msun}: {got}, seen {seen}"
        );
    }
}

/// The warmth of an air by its gases against worlds that have been measured
/// and worlds others have worked out line by line.
#[test]
fn gases_keep_the_ground_as_warm_as_they_do() {
    let warm = |light: f64, albedo: f64, bar: f64, g: f64, air: &[(&str, f64)], wet: bool| {
        let bare = sse_physics::warmth::bare_k(light, albedo);
        let air = air.iter().map(|(k, x)| (k.to_string(), *x)).collect();
        ground_k(bare, bar * 1.0e5, g, &air, wet.then_some("h2o"), None).unwrap()
    };
    let near = |got: f64, want: f64, by: f64, what: &str| {
        assert!((got - want).abs() <= by, "{what}: {got:.1} K, not {want} K");
    };
    let earth = [
        ("n2", 0.78),
        ("o2", 0.21),
        ("ar", 0.0093),
        ("co2", 4.2e-4),
        ("ch4", 1.9e-6),
    ];
    near(
        warm(1361.0, 0.294, 1.013, 9.81, &earth, true),
        288.0,
        3.0,
        "Earth",
    );
    near(
        warm(
            586.2,
            0.25,
            0.0061,
            3.71,
            &[("co2", 0.95), ("n2", 0.05)],
            false,
        ),
        215.0,
        4.0,
        "Mars",
    );
    near(
        warm(
            2601.3,
            0.76,
            92.0,
            8.87,
            &[("co2", 0.965), ("n2", 0.035)],
            false,
        ),
        737.0,
        15.0,
        "Venus",
    );
}

/// Molecules in pairs, from HITRAN's tables with nothing set to fit. Titan
/// with no haze: McKay et al. 1991 find its gases warm it by 21 K over the
/// 82 K it would have. The rest are HITRAN's whole curves summed colour by
/// colour through the air (`handover/packages/AG1-data/`), which the ten
/// bands stand in for.
#[test]
fn pairs_of_molecules_hold_heat_in() {
    let go = |bare: f64, pa: f64, g: f64, air: &[(&str, f64)], sea: Option<&str>| {
        let air = air.iter().map(|(k, x)| (k.to_string(), *x)).collect();
        ground_k(bare, pa, g, &air, sea, None).unwrap()
    };
    let titan = [("n2", 0.984), ("ch4", 0.015), ("h2", 0.001)];
    let t = go(82.0, 1.467e5, 1.352, &titan, None);
    assert!((t - 103.0).abs() < 3.0, "Titan with no haze: {t} K");
    for (bare, pa, g, air, summed) in [
        (85.0, 3e5, 9.8, vec![("n2", 1.0)], 94.8),
        (150.0, 3e6, 9.8, vec![("n2", 1.0)], 165.0),
        (160.0, 1e6, 9.8, vec![("n2", 0.9), ("h2", 0.1)], 244.4),
        (163.0, 1e6, 17.0, vec![("h2", 1.0)], 358.4),
    ] {
        let t = go(bare, pa, g, &air, None);
        assert!((t / summed - 1.0).abs() < 0.08, "{air:?}: {t} K, {summed}");
    }
    // A sea of methane gives its own vapour, by the law a sea of water does.
    let air = [("n2", 0.78), ("o2", 0.21)];
    let (dry, wet) = (
        go(85.0, 1e5, 9.8, &air, None),
        go(85.0, 1e5, 9.8, &air, Some("ch4")),
    );
    assert!(wet > dry + 2.0 && wet < 111.0, "{dry} K dry, {wet} K wet");
}

/// Ammonia, carbon monoxide and the sulphur gases, from HITRAN's lines with
/// nothing set to fit, against the same lines summed one by one through the
/// air (`handover/packages/AG1-data/lines-summed.py`).
#[test]
fn gases_with_lines_of_their_own_hold_heat_in() {
    for (gas, share, bare, pa, g, summed) in [
        ("nh3", 1e-5, 255.0, 1e5, 9.8, 266.2),
        ("nh3", 1e-3, 255.0, 1e5, 9.8, 314.9),
        ("nh3", 1e-1, 200.0, 1e5, 9.8, 319.3),
        ("co", 1.0, 255.0, 1e6, 9.8, 255.4),
        ("so2", 1e-4, 255.0, 1e5, 9.8, 268.3),
        ("h2s", 1e-2, 255.0, 1e5, 9.8, 269.0),
    ] {
        let air = [(gas, share), ("o2", 1.0 - share)];
        let air = air.iter().map(|(k, x)| (k.to_string(), *x)).collect();
        let t = ground_k(bare, pa, g, &air, None, None).unwrap();
        println!("{gas} {share}: {t:.1} K, line by line {summed}");
        assert!((t / summed - 1.0).abs() < 0.07, "{gas} {share}: {t} K");
    }
}

/// Hydrogen leaves first, a heavy air stays, and nothing is made from nothing.
#[test]
fn an_earth_loses_its_first_hydrogen_and_keeps_its_nitrogen() {
    let born = Held {
        sea: s::M_OCEAN_EARTH,
        air: mix(&[("h2", 5.0e19), ("n2", 4.0e18), ("co2", 1.0e19)]),
        ..Held::default()
    };
    let world = World {
        radius_m: s::R_EARTH_MEAN,
        gravity_m_s2: s::GM_EARTH / (s::R_EARTH_MEAN * s::R_EARTH_MEAN),
        albedo: 0.3,
        mantle_kg: 4.0e24,
        redox_iw: 0.5,
        born,
        settles: true,
    };
    let sun = Sun {
        a_m: AU,
        light: 0.8,
    };
    let sum = Sum::new(&world, &sun, CARE).unwrap();
    // From when its star has calmed enough to leave a heavy air be.
    let h = sum.grown(GYR, 4.5 * GYR).unwrap();
    assert_eq!(h.air[place_of("h2")], 0.0, "{h:?}");
    assert!(h.air[place_of("n2")] > 1.0e18, "{h:?}");
    assert!(h.sea > 0.9 * born.sea && h.steam == 0.0, "{h:?}");
    for k in 0..N {
        assert!(h.all_of(k) <= born.all_of(k) * (1.0 + 1e-12));
    }
}

/// A star that never changes, over a world whose rock still gives off heat.
struct WarmGround(Sun);

impl Sky for WarmGround {
    fn light(&self, t: f64) -> Result<Light, String> {
        self.0.light(t)
    }
    fn distance_m(&self, t: f64) -> f64 {
        self.0.distance_m(t)
    }
    fn wind_kg(&self, from: f64, to: f64) -> f64 {
        self.0.wind_kg(from, to)
    }
    fn ground_heat(&self, _: f64) -> f64 {
        0.05
    }
    /// 25 m of melt in a million years, a fifth of it lava.
    fn melt(&self, _: f64) -> [f64; 2] {
        [8.0e-13, 1.6e-13]
    }
}

/// An Earth of `oceans` seas under a carbon dioxide sky, `light` Suns bright,
/// 3.5 billion years on: what it started with and what it holds.
fn aged(oceans: f64, light: f64, change: impl Fn(&mut World)) -> (Held, Held) {
    let mut world = World {
        radius_m: s::R_EARTH_MEAN,
        gravity_m_s2: s::GM_EARTH / (s::R_EARTH_MEAN * s::R_EARTH_MEAN),
        albedo: 0.3,
        mantle_kg: 4.0e24,
        redox_iw: 0.5,
        born: Held {
            sea: oceans * s::M_OCEAN_EARTH,
            air: mix(&[("n2", 4.0e18), ("co2", 5.0e19)]),
            ..Held::default()
        },
        settles: true,
    };
    change(&mut world);
    let sky = WarmGround(Sun { a_m: AU, light });
    let sum = Sum::new(&world, &sky, CARE).unwrap();
    let h = sum.grown(GYR, 4.5 * GYR).unwrap();
    (world.born, sum.settled(4.5 * GYR, &h).unwrap().0)
}

/// Wet rock takes a thick carbon dioxide sky down, on land or under a sea,
/// and moving plates bury it in the mantle; a dry world keeps its own. None
/// of it is lost.
#[test]
fn wet_rock_swallows_a_sky_and_dry_rock_does_not() {
    let k = place_of("co2");
    let after = |oceans: f64, light: f64| {
        let (born, h) = aged(oceans, light, |_| ());
        println!(
            "{oceans} {light}: {:.3e} aloft, {:.3e} in crust, {:.3e} in mantle",
            h.all_of(k),
            h.rock,
            h.mantle
        );
        assert!(h.all_of(k) + h.rock + h.mantle <= born.all_of(k) * (1.0 + 1e-9));
        h
    };
    let share = |h: &Held| h.all_of(k) / 5.0e19;
    let one = after(1.0, 1.0);
    assert!(share(&one) < 0.01 && one.mantle > one.rock);
    assert!(share(&after(0.0, 1.0)) > 0.9);
    assert!(share(&after(10.0, 1.0)) < 0.1);
}

/// Without plates nothing goes down, and what the mantle holds only comes up;
/// one with little oxygen keeps most of it.
#[test]
fn a_still_lid_buries_no_carbon_and_a_rusted_mantle_gives_up_more() {
    let k = place_of("co2");
    // A tenth of Earth's mass: too small for plates.
    let small = |redox: f64| {
        aged(0.0, 1.0, |w| {
            w.radius_m *= 0.5;
            w.gravity_m_s2 *= 0.4;
            w.mantle_kg *= 0.1;
            w.redox_iw = redox;
            w.born.mantle = 5.0e19;
        })
        .1
    };
    let (poor, rich) = (small(-1.0), small(2.0));
    println!("{:.3e} {:.3e}", poor.mantle, rich.mantle);
    assert!(poor.mantle > 0.95 * 5.0e19 && poor.mantle <= 5.0e19);
    assert!(rich.mantle < 0.8 * poor.mantle);
    assert!(rich.all_of(k) > poor.all_of(k));
}

/// Water split by starlight burns a carbon monoxide sky to dioxide; over a
/// dry world it stays.
#[test]
fn a_wet_sky_burns_its_monoxide() {
    let k = place_of("co");
    let left = |oceans: f64| {
        aged(oceans, 1.0, |w| {
            w.born.air = mix(&[("n2", 4.0e18), ("co", 5.0e19)])
        })
        .1
        .all_of(k)
    };
    assert_eq!(left(1.0), 0.0);
    assert!(left(0.0) > 4.0e19);
}

/// A world that is all metal has no rock for its sea and air to wear.
#[test]
fn a_metal_world_trades_nothing_with_rock() {
    let (_, h) = aged(1.0, 1.0, |w| w.mantle_kg = 0.0);
    assert!(h.rock == 0.0 && h.mantle == 0.0 && h.all_of(place_of("co2")) > 0.9 * 5.0e19);
}

/// Far out, a world's gases lie frozen on it; brought in, they rise again.
#[test]
fn frost_comes_down_in_the_cold() {
    let born = Held {
        air: mix(&[("co2", 5.0e18), ("n2", 4.0e18)]),
        ..Held::default()
    };
    let world = World {
        radius_m: s::R_EARTH_MEAN,
        gravity_m_s2: s::GM_EARTH / (s::R_EARTH_MEAN * s::R_EARTH_MEAN),
        albedo: 0.3,
        mantle_kg: 4.0e24,
        redox_iw: 0.5,
        born,
        settles: true,
    };
    let at = |a: f64| {
        let sun = Sun {
            a_m: a * AU,
            light: 1.0,
        };
        let sum = Sum::new(&world, &sun, CARE).unwrap();
        sum.settled(GYR, &born).unwrap()
    };
    let (far, _) = at(10.0);
    let (near, warm) = at(1.0);
    let co2 = place_of("co2");
    assert!(far.air[co2] < 1e-3 * born.air[co2], "{far:?}");
    assert!((far.all_of(co2) / born.air[co2] - 1.0).abs() < 1e-12);
    assert!(far.air[place_of("n2")] > 0.99 * born.air[place_of("n2")]);
    assert_eq!(near.air[co2], born.air[co2]);
    assert!(warm.t_k > 273.0, "{}", warm.t_k);
}

/// A sea drinks more gas when cold, so more warmth can mean less air and less
/// warmth: under any air it still comes to one warmth, and the air that warmth
/// leaves over the sea keeps the ground at it.
#[test]
fn a_sea_that_drinks_its_air_comes_to_one_warmth() {
    let (mut drank, mut colder, co2) = (0, 0, place_of("co2"));
    for bare_k in [40.0, 50.0, 90.0, 150.0, 210.0, 255.0] {
        for bars in [0.1, 3.0, 30.0, 100.0, 300.0, 1000.0, 3000.0, 10000.0] {
            for (hydrogen, nitrogen) in [(0.0, 0.4), (0.01, 0.0), (0.03, 0.05), (0.3, 0.1)] {
                for sea in [1.0e6, 1.0e7, 1.0e8] {
                    let kg = bars * 1.0e4;
                    let ground = Ground {
                        bare_k,
                        gravity_m_s2: 10.0,
                        area_m2: 1.0,
                    };
                    let all = mix(&[
                        ("co2", (1.0 - hydrogen - nitrogen) * kg),
                        ("n2", nitrogen * kg),
                        ("h2", hydrogen * kg),
                    ]);
                    let w = warm(&ground, &all, sea, Water::Sea).unwrap();
                    let again = warm(&ground, &w.air, sea, Water::FullSea).unwrap();
                    assert!(
                        again.t_k < w.t_k + 0.5,
                        "{bare_k} K, {bars} bar, {hydrogen} hydrogen, {sea}: {} then {}",
                        w.t_k,
                        again.t_k
                    );
                    // What a sea let go as it warmed can also lie frozen on
                    // one that never did.
                    colder += usize::from(again.t_k < w.t_k - 0.5);
                    drank += usize::from(w.air[co2] < 0.9 * all[co2]);
                }
            }
        }
    }
    assert!(drank > 100, "{drank} drank");
    assert!(colder < 12, "{colder} of 576 have a colder end too");
}

/// What the seas we can measure hold: Earth's has about half a per cent of its
/// nitrogen dissolved in it, a like share of its oxygen twice over, and would
/// take nearly all of any ammonia.
#[test]
fn a_sea_holds_each_gas_by_its_own_law() {
    let ground = Ground {
        bare_k: 255.0,
        gravity_m_s2: 9.82,
        area_m2: 5.1e14,
    };
    let all = mix(&[
        ("n2", 3.87e18),
        ("o2", 1.18e18),
        ("co2", 3.0e15),
        ("nh3", 1.0e15),
    ]);
    let w = warm(&ground, &all, 1.37e21, Water::Sea).unwrap();
    let taken = |id: &str| 1.0 - w.air[place_of(id)] / all[place_of(id)];
    assert!((0.003..0.008).contains(&taken("n2")), "{}", taken("n2"));
    assert!((0.008..0.015).contains(&taken("o2")), "{}", taken("o2"));
    assert!(taken("nh3") > 0.99, "{}", taken("nh3"));
    // Hydrogen under 100 bar, in 30 oceans: a few per cent of it, and little
    // more for the heat it holds in.
    let hydrogen = mix(&[("h2", 5.1e20)]);
    let w = warm(&ground, &hydrogen, 4.0e22, Water::Sea).unwrap();
    let taken = 1.0 - w.air[place_of("h2")] / hydrogen[place_of("h2")];
    assert!((0.01..0.1).contains(&taken), "{taken}");
}

/// An air that states its sea's own gas holds what it states: Titan's methane
/// is counted once, with or without its lakes. One that does not is given the
/// sea's vapour, never more than weighs as much as the air over it.
#[test]
fn a_stated_air_holds_the_vapour_it_states() {
    let go = |pa: f64, air: &[(&str, f64)], sea| {
        let air = air.iter().map(|(g, x)| (g.to_string(), *x)).collect();
        ground_k(82.0, pa, 1.352, &air, sea, None).unwrap()
    };
    let (pa, titan) = (1.45e5, [("n2", 0.95), ("ch4", 0.05)]);
    let lakes = go(pa, &titan, Some("ch4"));
    assert_eq!(lakes, go(pa, &titan, None));
    assert!((94.0..112.0).contains(&lakes), "{lakes} K");
    let given = go(pa, &[("n2", 1.0)], Some("ch4"));
    assert!(given > go(pa, &[("n2", 1.0)], None), "{given} K");
    // As much methane as nitrogen, by weight: 28 to 16 by molecules.
    let most = go(2.0 * pa, &[("n2", 0.3641), ("ch4", 0.6359)], None);
    assert!(given < most + 0.1, "{given} K, at most {most} K");
}

/// The same world in finer steps comes to the same end.
#[test]
fn finer_steps_say_the_same() {
    let born = Held {
        sea: s::M_OCEAN_EARTH,
        air: mix(&[("h2", 1.0e22), ("he", 3.0e21), ("n2", 4.0e18)]),
        ..Held::default()
    };
    let world = World {
        radius_m: s::R_EARTH_MEAN,
        gravity_m_s2: s::GM_EARTH / (s::R_EARTH_MEAN * s::R_EARTH_MEAN),
        albedo: 0.3,
        mantle_kg: 4.0e24,
        redox_iw: 0.5,
        born,
        settles: false,
    };
    let sun = Sun {
        a_m: 0.9 * AU,
        light: 0.8,
    };
    let left = |step_share: f64| {
        let care = Care { step_share, ..CARE };
        let sum = Sum::new(&world, &sun, care).unwrap();
        sum.grown(1.0e-2 * GYR, 0.3 * GYR).unwrap()
    };
    let (a, b) = (left(0.05), left(0.01));
    for (k, id) in GASES.iter().enumerate() {
        assert!(
            (a.air[k] - b.air[k]).abs() <= 0.03 * born.air[k],
            "{id} {a:?} {b:?}"
        );
    }
}
