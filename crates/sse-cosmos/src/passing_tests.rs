//! A star's path from its place and speed (VS3).

use crate::envelope::{EnvelopeParams, GalaxyEnvelope, GreenParams};
use crate::g3_tests::{milky_way_like, world};
use crate::stars::*;
use sse_core::{Address, Seed};

/// A drawn star's own path comes back from where it is and how it moves: the
/// inverse reads the same epicycle the draw writes, so a measured star and a
/// drawn one move by one law.
#[test]
fn a_drawn_stars_path_comes_back_from_its_place_and_speed() {
    let (c, w) = world();
    let (g, d) = milky_way_like(&c, &w);
    let env = GalaxyEnvelope {
        galaxy: &g,
        disc: &d,
        params: EnvelopeParams::default(),
        seed: Seed::from_text("g4"),
        address: Address::universe("g4").unwrap(),
        remains: Default::default(),
        texture: Default::default(),
        arms: Default::default(),
        layers: Default::default(),
    };
    let st = Stars {
        env: &env,
        green: GreenParams::default(),
        params: StarParams::default(),
        seed: Seed::from_text("g5"),
        galaxy: Address::universe("g5").unwrap(),
    };
    let frame = st.frame_of(g.now.t_gyr * 1000.0);
    let t0 = frame as f64 * st.params.frame_myr;
    let sun = st.from_grid([env.sun_radius_kpc() * 1000.0, 0.0, 0.0], t0);
    let cell = st.cell_at(sun, t0);
    let list = st.cells(&[cell], frame, &[]).unwrap().remove(0);
    let mut seen = 0;
    for s in list.iter().filter(|s| s.born_in.is_none()) {
        let o = &s.orbit;
        let back = st.path_through(o.xyz(t0), o.velocity(t0), t0).unwrap();
        // Half a turn round the galaxy later they are still one star.
        for t in [t0, t0 + 1.0, t0 + 120.0] {
            let (a, b) = (o.xyz(t), back.xyz(t));
            for i in 0..3 {
                assert!(
                    (a[i] - b[i]).abs() < 1.0e-5,
                    "{t} {a:?} {b:?} {o:?} {back:?}"
                );
            }
        }
        seen += 1;
    }
    assert!(seen > 10, "{seen}");
    // The disc's own turning is a round orbit: no swing in or out.
    let round = st.path_through(sun, st.round_orbit(sun), t0).unwrap();
    assert!(
        round.amp_r_pc < 1.0e-6 && round.amp_z_pc < 1.0e-9,
        "{round:?}"
    );
}
