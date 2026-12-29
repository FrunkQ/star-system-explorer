//! G5 checks (galaxy design sections 8 and 12).

use crate::envelope::{EnvelopeParams, GalaxyEnvelope, GreenParams};
use crate::g3_tests::{milky_way_like, world};
use crate::stars::*;
use sse_core::{Address, Seed};

/// Systems within `radius` of a point given in grid coordinates.
fn census(
    st: &Stars,
    centre: [f64; 3],
    radius: f64,
    frame: i64,
    pins: &[StarSystem],
) -> Vec<StarSystem> {
    let c = st.params.cell_pc;
    let lo = |k: usize| sse_core::math::floor((centre[k] - radius) / c) as i64;
    let hi = |k: usize| sse_core::math::floor((centre[k] + radius) / c) as i64;
    let t0 = frame as f64 * st.params.frame_myr;
    let centre = st.from_grid(centre, t0);
    let mut out = vec![];
    for ix in lo(0)..=hi(0) {
        for iy in lo(1)..=hi(1) {
            for iz in lo(2)..=hi(2) {
                for s in st.cell([ix, iy, iz], frame, pins).unwrap() {
                    let p = s.orbit.xyz(t0);
                    let d2 = (0..3)
                        .map(|k| (p[k] - centre[k]) * (p[k] - centre[k]))
                        .sum::<f64>();
                    if d2 <= radius * radius {
                        out.push(s);
                    }
                }
            }
        }
    }
    out
}

macro_rules! setup {
    ($st:ident, $now:ident, $sun:ident, $now_myr:ident) => {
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
        let $st = Stars {
            env: &env,
            green: GreenParams::default(),
            params: StarParams::default(),
            seed: Seed::from_text("g5"),
            galaxy: Address::universe("g5").unwrap(),
        };
        let $now = $st.frame_of(g.now.t_gyr * 1000.0);
        #[allow(unused)]
        let $now_myr = $now as f64 * $st.params.frame_myr;
        let $sun = [env.sun_radius_kpc() * 1000.0, 0.0, 0.0];
    };
}

/// A logged probe, not a gate (Gaia DR4 scoreboard): black holes within
/// `SSE_PROBE_PC` (default 100) pc of the Sun and what their partners are
/// now, birth orbits as drawn (no pair ageing: the aged scoreboard is
/// sse-time's `gaia_black_hole_scoreboard`, fed by `SSE_PROBE_OUT`). Run with
/// `cargo test --release -p sse-cosmos black_hole_partners_probe -- --ignored --nocapture`.
#[test]
#[ignore]
fn black_hole_partners_probe() {
    setup!(st, now, sun, now_myr);
    let r: f64 = std::env::var("SSE_PROBE_PC")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(100.0);
    let all = census(&st, sun, r, now, &[]);
    let mut partners = std::collections::BTreeMap::<String, usize>::new();
    let (mut holes, mut sunlike_au) = (0, 0);
    // GP3: with SSE_PROBE_OUT set, each black hole system's birth pair is
    // written out (one JSON line each) for the pair ageing scoreboard in
    // sse-time (`gaia_scoreboard_tests`).
    let mut lines = vec![];
    for s in &all {
        let at = st.at(s, now_myr).state;
        if at.phase != "black hole" {
            continue;
        }
        holes += 1;
        lines.push(
            serde_json::json!({
                "mass_msun": s.mass_msun,
                "feh": s.feh,
                "age_myr": at.age_gyr * 1000.0,
                "companions": s.companions.iter().map(|c| serde_json::json!({
                    "mass_msun": c.mass_msun, "a_au": c.a_au, "e": c.e,
                })).collect::<Vec<_>>(),
            })
            .to_string(),
        );
        for c in &s.companions {
            let cs = st.params.state_at_feh(c.mass_msun, at.age_gyr, s.feh);
            *partners.entry(cs.phase.clone()).or_default() += 1;
            if cs.phase == "main sequence" && c.mass_msun < 1.5 && (0.5..10.0).contains(&c.a_au) {
                sunlike_au += 1;
            }
        }
    }
    println!(
        "{} systems within {r} pc; {holes} with a black hole; partners {partners:?}; Sun-like at 0.5 to 10 au: {sunlike_au}",
        all.len()
    );
    if let Ok(path) = std::env::var("SSE_PROBE_OUT") {
        std::fs::write(&path, lines.join("\n")).expect("probe file written");
    }
}

#[test]
fn the_suns_neighbourhood_against_observation() {
    setup!(st, now, sun, now_myr);
    let t = now_myr;
    let all = census(&st, sun, 10.0, now, &[]);
    let states: Vec<StarState> = all.iter().map(|s| st.at(s, t).state).collect();
    let n = all.len() as f64;
    let born: Vec<&StarState> = states.iter().filter(|s| s.phase != "unborn").collect();
    let ms: Vec<&&StarState> = born.iter().filter(|s| s.phase == "main sequence").collect();
    // The M dwarf share is read from about 2,900 stars, not 350: within 10 pc
    // alone it scatters by 0.02 from place to place about its true 0.87.
    let wide: Vec<StarState> = census(&st, sun, 20.0, now, &[])
        .iter()
        .map(|s| st.at(s, t).state)
        .filter(|s| s.phase == "main sequence")
        .collect();
    let m_dwarfs = wide.iter().filter(|s| s.mass_msun < 0.6).count() as f64 / wide.len() as f64;
    let wd = born.iter().filter(|s| s.phase == "white dwarf").count() as f64 / born.len() as f64;
    let multiple = all.iter().filter(|s| !s.companions.is_empty()).count() as f64 / n;
    let mean_age = born.iter().map(|s| s.age_gyr).sum::<f64>() / born.len() as f64;
    let g_type = ms
        .iter()
        .filter(|s| (0.8..1.04).contains(&s.mass_msun))
        .count();
    println!(
        "within 10 pc: {n} systems, M dwarfs {m_dwarfs:.3} of main sequence, white dwarfs {wd:.3}, multiple {multiple:.3}, mean age {mean_age:.2} Gyr, G dwarfs {g_type}"
    );
    // RECONS 10 pc census (Henry et al. 2018): 317 systems; ours from G4's 0.099 per pc^3.
    assert!((317.0 / 1.6..317.0 * 1.6).contains(&n), "{n}");
    // About 75% of nearby stars are M dwarfs (Henry et al. 2018); a Kroupa IMF
    // from 0.08 solar masses gives more (logged); white dwarfs about 6% of systems.
    assert!((0.65..0.9).contains(&m_dwarfs), "{m_dwarfs}");
    assert!((0.03..0.12).contains(&wd), "{wd}");
    // Multiplicity of nearby systems about 0.3 (dominated by M dwarfs).
    assert!((0.2..0.45).contains(&multiple), "{multiple}");
    assert!((3.0..8.0).contains(&mean_age), "{mean_age}");
}

#[test]
fn older_stars_wander_further_from_the_plane() {
    setup!(st, now, sun, now_myr);
    let all = census(&st, sun, 20.0, now, &[]);
    let t = now_myr;
    let sz = |lo: f64, hi: f64| {
        let v: Vec<f64> = all
            .iter()
            .filter(|s| (lo..hi).contains(&(t / 1000.0 - s.birth_gyr)))
            .map(|s| s.orbit.amp_z_pc)
            .collect();
        v.iter().sum::<f64>() / v.len() as f64
    };
    let (young, old) = (sz(0.0, 2.0), sz(8.0, 14.0));
    println!("mean vertical amplitude: young {young:.0} pc, old {old:.0} pc");
    assert!(old > 1.5 * young);
}

#[test]
fn order_independent_and_deterministic() {
    setup!(st, now, sun, now_myr);
    let base = st.cell_at(st.from_grid(sun, now_myr), now_myr);
    let cells: Vec<[i64; 3]> = (0..4).map(|k| [base[0] + k, base[1], base[2]]).collect();
    let fwd: Vec<Vec<StarSystem>> = cells
        .iter()
        .map(|c| st.cell(*c, now, &[]).unwrap())
        .collect();
    // Another frame first, then the cells backwards.
    let _ = st.cell(base, now + 3, &[]).unwrap();
    let mut back: Vec<Vec<StarSystem>> = cells
        .iter()
        .rev()
        .map(|c| st.cell(*c, now, &[]).unwrap())
        .collect();
    back.reverse();
    assert_eq!(fwd, back);
    assert_ne!(
        st.cell(base, now, &[]).unwrap(),
        st.cell(base, now + 1, &[]).unwrap(),
        "fill is drawn afresh each frame"
    );
}

#[test]
fn a_promoted_system_is_the_same_at_every_time() {
    setup!(st, now, sun, now_myr);
    let base = st.cell_at(st.from_grid(sun, now_myr), now_myr);
    let fill = st.cell(base, now, &[]).unwrap();
    let pin = st.promote(&fill[fill.len() / 2]);
    // Its own frame shows the same system, once.
    let again = st.cell(base, now, std::slice::from_ref(&pin)).unwrap();
    assert_eq!(again.len(), fill.len());
    assert_eq!(again.iter().filter(|s| s.address == pin.address).count(), 1);
    // 20 times over 4 Gyr, read in a keyed random order and in order: bit-identical.
    let d = sse_core::Draws::new(
        Seed::from_text("order"),
        pin.address.clone(),
        sse_core::Stream::new("test.order.v1").unwrap(),
    );
    let times: Vec<f64> = (0..20)
        .map(|k| now_myr - 4000.0 + 200.0 * k as f64 + d.unit(k))
        .collect();
    let mut order: Vec<usize> = (0..20).collect();
    for k in (1..20).rev() {
        order.swap(k, d.below(100 + k as u64, k as u64 + 1) as usize);
    }
    let sorted: Vec<SystemAt> = times.iter().map(|t| st.at(&pin, *t)).collect();
    let mut shuffled: Vec<(usize, SystemAt)> =
        order.iter().map(|&k| (k, st.at(&pin, times[k]))).collect();
    shuffled.sort_by_key(|x| x.0);
    for (k, (_, s)) in shuffled.iter().enumerate() {
        assert_eq!(
            serde_json::to_string(s).unwrap(),
            serde_json::to_string(&sorted[k]).unwrap()
        );
        assert_eq!(
            s.xyz_pc.map(f64::to_bits),
            sorted[k].xyz_pc.map(f64::to_bits)
        );
    }
    // It is at its drawn place at its frame, and it moves on its orbit.
    let p0 = pin.orbit.xyz(now_myr);
    assert_eq!(st.cell_at(p0, now_myr), base);
    let p1 = pin.orbit.xyz(now_myr + 100.0);
    assert!((0..3).map(|k| (p1[k] - p0[k]).abs()).sum::<f64>() > 100.0);
}

#[test]
fn pins_claim_their_share_of_the_budget() {
    setup!(st, now, sun, now_myr);
    let base = st.cell_at(st.from_grid(sun, now_myr), now_myr);
    // Promote systems from a block of cells; follow every cell that holds a
    // pin over the next 30 frames.
    let mut pins = vec![];
    for dx in -1..=1 {
        for dy in -1..=1 {
            for s in st
                .cell([base[0] + dx, base[1] + dy, base[2]], now, &[])
                .unwrap()
                .iter()
                .take(4)
            {
                pins.push(st.promote(s));
            }
        }
    }
    let (mut cells_checked, mut pin_visits, mut exact, mut short) =
        (0usize, 0usize, 0usize, 0usize);
    // Every tenth frame, so the pins spread over 30 Myr.
    for f in (now..now + 300).step_by(10) {
        let t = f as f64 * st.params.frame_myr;
        let mut cells: Vec<[i64; 3]> = pins.iter().map(|p| st.cell_at(p.orbit.xyz(t), t)).collect();
        cells.sort();
        cells.dedup();
        for c in cells.iter().take(8) {
            let a = st.cell(*c, f, &pins).unwrap();
            let b = st.cell(*c, f, &[]).unwrap();
            let p = a.iter().filter(|s| s.pinned).count();
            assert!(p > 0);
            pin_visits += p;
            cells_checked += 1;
            // Exact closure whenever the draw has room for the pins.
            if b.len() >= p {
                assert_eq!(a.len(), b.len(), "frame {f} cell {c:?}");
                exact += 1;
            } else {
                // A sparse cell far off the plane drew fewer systems than
                // visit it (Poisson): the pins keep their place and the
                // fill gives way.
                short += 1;
            }
            let mut ids: Vec<String> = a.iter().map(|s| s.address.to_string()).collect();
            ids.sort();
            ids.dedup();
            assert_eq!(ids.len(), a.len(), "no system twice");
        }
    }
    println!("{cells_checked} cells with pins checked, {pin_visits} pin visits, {exact} with exact closure, {short} with fewer drawn than pins");
    assert!(cells_checked >= 200 && exact + short == cells_checked && short * 50 < cells_checked);
}

#[test]
fn birth_feeds_formation() {
    setup!(st, now, sun, now_myr);
    let s = &st
        .cell(st.cell_at(st.from_grid(sun, now_myr), now_myr), now, &[])
        .unwrap()[0];
    let b = st.birth(s);
    assert_eq!(b.address, s.address);
    assert!(b.mass_msun >= s.mass_msun && b.feh.is_finite() && b.birth_gyr < now_myr / 1000.0);
}

#[test]
fn pack_and_golden() {
    let cp = crate::scenario::CosmologyPack::from_packs(&[crate::scenario::base_cosmology_pack()])
        .unwrap();
    assert_eq!(cp.stars, StarParams::default());
    crate::golden::check("stars.json", &crate::scenario::stars_golden());
}

#[test]
fn a_pin_survives_a_change_to_the_fill_rules() {
    // Y7a: a promoted system is stored whole, so new draw keys (standing in
    // for any change to the fill rules) redraw the fill but never the pin.
    setup!(st, now, sun, now_myr);
    let base = st.cell_at(st.from_grid(sun, now_myr), now_myr);
    let fill = st.cell(base, now, &[]).unwrap();
    let chosen = &fill[fill.len() / 2];
    assert_eq!(st.draw_one(&chosen.address).unwrap().as_ref(), Some(chosen));
    let pin = st.promote(chosen);
    let stored: StarSystem = serde_json::from_str(&serde_json::to_string(&pin).unwrap()).unwrap();
    assert_eq!(stored, pin);
    let v2 = Stars {
        params: StarParams {
            key_version: st.params.key_version + 1,
            ..st.params.clone()
        },
        env: st.env,
        green: st.green.clone(),
        seed: st.seed,
        galaxy: st.galaxy.clone(),
    };
    let refill = v2.cell(base, now, &[]).unwrap();
    assert_ne!(refill, fill, "new keys redraw the fill");
    assert_ne!(v2.draw_one(&chosen.address).unwrap().as_ref(), Some(chosen));
    let with_pin = v2.cell(base, now, std::slice::from_ref(&stored)).unwrap();
    let found: Vec<&StarSystem> = with_pin
        .iter()
        .filter(|s| s.address == pin.address)
        .collect();
    assert_eq!(found, vec![&pin]);
    assert_eq!(
        serde_json::to_string(&v2.at(found[0], now_myr + 50.0)).unwrap(),
        serde_json::to_string(&st.at(&pin, now_myr + 50.0)).unwrap()
    );
    // Version 3 is Y1's count tree with half-magnitude bands (the stars
    // golden holds it); version 1, G5's per-cell draw, stays available for
    // saves keyed to it.
    assert_eq!(StarParams::default().key_version, 3);
    assert!(st.draw_one(&"u:g5/sys:1".parse().unwrap()).is_err());
}

#[test]
fn cells_drawn_together_are_the_cells_drawn_one_by_one() {
    // A voyage reads a box of cells in one walk of the census tree (V8); the
    // shared walk only saves work, so each cell is exactly what `cell` gives,
    // pins and all.
    setup!(st, now, sun, now_myr);
    let base = st.cell_at(st.from_grid(sun, now_myr), now_myr);
    let pins: Vec<StarSystem> = st
        .cell(base, now, &[])
        .unwrap()
        .iter()
        .take(3)
        .map(|s| st.promote(s))
        .collect();
    let mut cells = vec![];
    for dx in -1..=1 {
        for dy in -1..=1 {
            for dz in -1..=1 {
                cells.push([base[0] + dx, base[1] + dy, base[2] + dz]);
            }
        }
    }
    let together = st.cells(&cells, now, &pins).unwrap();
    assert_eq!(together.len(), 27);
    for (c, got) in cells.iter().zip(&together) {
        assert_eq!(got, &st.cell(*c, now, &pins).unwrap(), "cell {c:?}");
    }
    assert!(together.iter().map(Vec::len).sum::<usize>() > 1000);
}
