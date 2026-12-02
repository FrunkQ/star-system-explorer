//! The round/lumpy line checked against measured bodies either side of it.
//! Each body is made exactly as the kernel's `small_shape` makes it: its
//! makeup read from its bulk density and size, then resolved single.

use super::*;
use sse_core::{Address, Seed};

/// name, mean diameter km, mass kg, spin hours, measured semi-axes km.
pub(crate) const MEASURED: [(&str, f64, f64, f64, [f64; 3]); 14] = [
    ("Mimas", 396.4, 3.75e19, 22.6, [207.8, 196.7, 190.6]),
    ("Enceladus", 504.2, 1.080e20, 32.9, [256.6, 251.4, 248.3]),
    ("Miranda", 471.6, 6.59e19, 33.9, [240.4, 234.2, 232.9]),
    ("Tethys", 1062.2, 6.17e20, 45.3, [538.4, 528.3, 526.3]),
    ("Proteus", 420.0, 4.4e19, 26.9, [218.0, 208.0, 201.0]),
    ("Hyperion", 270.0, 5.62e18, 500.0, [180.1, 133.0, 102.7]),
    ("Phoebe", 213.0, 8.29e18, 9.27, [109.4, 108.5, 101.8]),
    ("Ceres", 939.4, 9.38e20, 9.07, [483.1, 481.0, 445.9]),
    ("Vesta", 525.4, 2.59e20, 5.34, [286.3, 278.6, 223.2]),
    ("Pallas", 512.0, 2.04e20, 7.81, [284.0, 266.0, 224.0]),
    ("Hygiea", 434.0, 8.74e19, 13.8, [225.0, 215.0, 212.0]),
    ("Phobos", 22.5, 1.07e16, 7.65, [13.0, 11.4, 9.1]),
    ("Deimos", 12.4, 1.48e15, 30.3, [7.8, 6.0, 5.1]),
    ("Eros", 16.8, 6.69e15, 5.27, [17.2, 5.6, 5.6]),
];

pub(crate) fn made(i: u64, d_km: f64, mass: f64, spin: f64) -> Member {
    let s = Settings::default();
    let v = sse_core::math::PI / 6.0 * sse_core::math::pow(d_km * 1000.0, 3.0);
    let mk = makeup_for_density_and_size(mass / v, d_km, &s);
    let a = Address::universe("t")
        .unwrap()
        .child("sys", 1)
        .unwrap()
        .child("body", i)
        .unwrap();
    let f = designed_field(a, "shape", &mk, 2.7, 0.1, mass);
    let pins = Pins {
        pair: Some("single".into()),
        spin_hours: Some(spin),
        makeup: Some(mk),
        ..Pins::default()
    };
    let host = Host {
        luminosity_lsun: 1.0,
        mass_msun: 1.0,
        age_myr: 4_570.0,
    };
    resolve_pinned(
        &Seed::from_text("shape"),
        &f,
        1,
        &host,
        None,
        None,
        &s,
        &pins,
    )
}

/// Slyuta and Voropaev (1997): planetary bodies have c/a between 0.9 and 1
/// (once their spin's flattening is set aside), small bodies 0.26 to 0.85,
/// with a sharp step between. Each measured body either side of the step
/// must land on its own side, from its size, density and makeup alone.
/// Proteus (cold ice, stronger than the 70 K figure) and Hygiea (round from
/// being broken and gathered again, a history, not strength) sit on the line
/// and are printed, not judged.
#[test]
fn measured_bodies_land_on_their_side_of_the_round_line() {
    let round = ["Mimas", "Enceladus", "Miranda", "Tethys", "Ceres"];
    let lumpy = [
        "Hyperion", "Phoebe", "Vesta", "Pallas", "Phobos", "Deimos", "Eros",
    ];
    for (i, (n, d, m, spin, _)) in MEASURED.iter().enumerate() {
        let b = made(i as u64, *d, *m, *spin);
        if round.contains(n) {
            assert_eq!(b.structure.kind, "relaxed", "{n} is round");
            let [a, _, c] = b.figure.axes_m;
            // Absolute: Mimas was drawn at c/a 0.54 before this rule.
            assert!(c / a > 0.9, "{n}: c/a {}", c / a);
            assert!(b.figure.relief < 1e-9, "{n}: relief {}", b.figure.relief);
        }
        if lumpy.contains(n) {
            assert_ne!(b.structure.kind, "relaxed", "{n} is lumpy");
        }
    }
}

/// Past the round size a body keeps only the lump its strength holds: the
/// irregular figure never strays further from the fluid one than
/// `room_for_lumps`, and the room falls as 1 / R^2.
#[test]
fn the_lump_a_body_keeps_is_what_its_strength_holds() {
    let s = Settings::default();
    let rock = Makeup::from_array([0.05, 0.85, 0.1, 0.0]);
    let r1 = room_for_lumps(300.0, &rock, &s);
    let r2 = room_for_lumps(600.0, &rock, &s);
    assert!((r1 / r2 - 4.0).abs() < 1e-9, "{r1} {r2}");
    // Vesta-like: lumpy, but within its room.
    let (n, d, m, spin, _) = MEASURED[8];
    assert_eq!(n, "Vesta");
    let b = made(8, d, m, spin);
    let room = room_for_lumps(d, &b.makeup, &s);
    let [a, bb, c] = b.figure.axes_m;
    let fluid_c = crate::figure::maclaurin_c_over_a(b.figure.q);
    assert!(1.0 - bb / a <= room + 0.02, "b/a {} room {room}", bb / a);
    assert!(
        (c / a - fluid_c).abs() <= room + 0.02,
        "c/a {} fluid {fluid_c} room {room}",
        c / a
    );
    assert!(
        b.figure.relief <= room * 1.1,
        "relief {} room {room}",
        b.figure.relief
    );
}

#[test]
fn print_measured_shapes() {
    for (i, (n, d, m, spin, ax)) in MEASURED.iter().enumerate() {
        let b = made(i as u64, *d, *m, *spin);
        let [a, bb, c] = b.figure.axes_m;
        println!(
            "{n:10} room {:.3} round {:5.0} km kind {:12} b/a {:.2} c/a {:.2} relief {:.3} | measured b/a {:.2} c/a {:.2} | ice {:.2}",
            room_for_lumps(*d, &b.makeup, &Settings::default()),
            round_km(&b.makeup, &Settings::default()),
            b.structure.kind,
            bb / a,
            c / a,
            b.figure.relief,
            ax[1] / ax[0],
            ax[2] / ax[0],
            b.makeup.ice
        );
    }
}
