use super::*;

const L_SUN: f64 = 3.828e26; // IAU 2015 B3 nominal; test only
const AU: f64 = 1.495_978_707e11;

/// What the readers did for themselves before LD1, written out.
fn by_hand(sources: &[(f64, f64)]) -> f64 {
    sources
        .iter()
        .map(|&(l, d)| {
            if l > 0.0 && d > 0.0 {
                l / (4.0 * m::PI * d * d)
            } else {
                0.0
            }
        })
        .sum()
}

#[test]
fn the_sun_at_one_au_is_the_solar_constant() {
    // Absolute, not a ratio (engine map PHY-34): 1361 W/m² (Kopp and Lean 2011).
    let s = Door::open().whole_w_m2(&[Source::new(L_SUN, AU)], &inverse_square);
    assert!((s - 1361.0).abs() < 1.0, "{s}");
}

#[test]
fn an_open_door_is_the_old_sum_to_the_last_bit() {
    let cases: Vec<Vec<(f64, f64)>> = vec![
        vec![(L_SUN, AU)],
        vec![(L_SUN, 0.387 * AU), (0.0015 * L_SUN, 23.0 * AU)],
        vec![
            (L_SUN * 1.519, 1.1 * AU),
            (L_SUN * 0.5, 0.9 * AU),
            (L_SUN * 1e-4, 3e3 * AU),
        ],
        vec![(1e20, 1e3), (3.3e33, 7.7e17), (0.0, AU), (L_SUN, 0.0)],
    ];
    for c in cases {
        let src: Vec<Source> = c.iter().map(|&(l, d)| Source::new(l, d)).collect();
        let door = Door::open().whole_w_m2(&src, &inverse_square);
        assert_eq!(door.to_bits(), by_hand(&c).to_bits(), "{c:?}");
        let full = Door::open().light_at(Band::ALL, &src, &inverse_square);
        assert_eq!(full.w_m2.to_bits(), door.to_bits());
        assert!(full.notes.is_empty());
    }
}

#[test]
fn no_sources_is_minus_zero_as_iterator_sum_gives() {
    let empty: f64 = Vec::<f64>::new().iter().sum();
    let s = Door::open().whole_w_m2(&[], &inverse_square);
    assert_eq!(s.to_bits(), empty.to_bits());
    // A dark source adds +0.0, as the climate's own sum did.
    let dark = Door::open().whole_w_m2(&[Source::new(0.0, AU)], &inverse_square);
    assert_eq!(dark.to_bits(), 0.0f64.to_bits());
}

#[test]
fn a_law_that_cannot_say_adds_nothing() {
    let none = |_: f64, _: f64| None;
    let s = Door::open().whole_w_m2(&[Source::new(L_SUN, AU)], &none);
    assert_eq!(s, 0.0);
}

#[test]
fn something_in_the_way_dims_what_it_covers() {
    let sun = Source::named("sun", L_SUN, AU);
    let star = Source::named("companion", L_SUN, AU);
    let door = Door::open().with_between(Between {
        source: Some("sun".into()),
        band: Band::ALL,
        transmission: 0.25,
        why: "a test swarm".into(),
    });
    let open = Door::open().whole_w_m2(&[sun], &inverse_square);
    let a = door.light_at(Band::ALL, &[sun, star], &inverse_square);
    assert_eq!(a.from_sources[0].w_m2, open * 0.25);
    assert_eq!(a.from_sources[1].w_m2, open);
    assert_eq!(a.w_m2, open * 0.25 + open);
    assert_eq!(a.notes.len(), 1);
}

#[test]
fn a_band_partly_covered_is_said_not_guessed() {
    let visible = Band::new(4e-7, 7e-7);
    let door = Door::open().with_between(Between {
        source: None,
        band: visible,
        transmission: 0.0,
        why: "a visible-only screen".into(),
    });
    let sun = [Source::new(L_SUN, AU)];
    // Whole light: the screen covers only part of it, so it is noted, not applied.
    let whole = door.light_at(Band::ALL, &sun, &inverse_square);
    assert_eq!(whole.w_m2, Door::open().whole_w_m2(&sun, &inverse_square));
    assert_eq!(whole.notes.len(), 1);
    // Inside the visible band (the source's visible light given), it is applied.
    assert_eq!(door.w_m2(visible, &sun, &inverse_square), 0.0);
    // Outside it, it does nothing and says nothing.
    let ir = door.light_at(Band::new(1e-6, 1e-4), &sun, &inverse_square);
    assert!(ir.w_m2 > 0.0 && ir.notes.is_empty());
}

#[test]
fn added_light_is_counted_inside_its_band() {
    let visible = Band::new(4e-7, 7e-7);
    let door = Door::open().with_added(Added {
        band: visible,
        w_m2: 2.5,
        why: "test ringshine".into(),
    });
    let sun = [Source::new(L_SUN, AU)];
    let open = Door::open().whole_w_m2(&sun, &inverse_square);
    let a = door.light_at(Band::ALL, &sun, &inverse_square);
    assert_eq!(a.w_m2, open + 2.5);
    assert_eq!(a.added_w_m2, 2.5);
    assert_eq!(door.whole_w_m2(&sun, &inverse_square), open + 2.5);
    // An infrared query does not see visible ringshine.
    assert_eq!(door.w_m2(Band::new(1e-6, 1e-4), &[], &inverse_square), -0.0);
}

#[test]
fn dilution_is_the_law_for_one_watt() {
    let d = 4.2 * AU;
    assert_eq!(dilution(d), 1.0 / (4.0 * m::PI * d * d));
}
