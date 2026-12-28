//! GU3: ground character, the landform table and the place hash.

use crate::ground::{self, GroundWorld, Sample};
use crate::landforms::{self, profile, LandformTable, SHAPES};
use crate::place_hash::{fnv1a32, fold, mix, unit};
use crate::scenario::{fixtures, settings};
use crate::survey::{survey_world, Survey, SurveyOptions};
use sse_core::draw::Seed;

fn surveyed(name: &str) -> Survey {
    let f = fixtures().into_iter().find(|f| f.body.label == name);
    surveyed_body(&f.expect("fixture").body)
}

fn surveyed_body(b: &crate::Body) -> Survey {
    // The Orbit-level survey (the kernel's `quick`): the same rules, quicker.
    let mut s = crate::detail::orbit_settings(&settings());
    s.atlas.tile_samples = 32;
    survey_world(
        &s,
        b,
        &Seed::from_text("sse4-ground-tests"),
        b.age_gyr,
        &SurveyOptions::default(),
    )
    .expect("survey")
}

/// A bare sample of a material with the given age, slope and wetness.
fn sample(material: &str, age_myr: f64, slope_deg: f64, wet: f64) -> Sample {
    Sample {
        material: crate::atlas::MATERIALS
            .iter()
            .position(|m| *m == material)
            .unwrap() as u8,
        cover: 0,
        height_m: 0.0,
        slope_deg,
        age_myr,
        wetness: Some(wet),
        flow: 0,
        dust: Some(0.0),
        snow: 0.0,
    }
}

/// The renderer's copy (packages/renderer/src/place-noise.ts, GU2) must give
/// these same numbers: lowbias32, FNV-1a 32, the fold, the 24-bit unit.
#[test]
fn the_place_hash_matches_its_vectors() {
    assert_eq!(mix(0), 0);
    assert_eq!(mix(1), 0x6889_90c0);
    assert_eq!(mix(0xdead_beef), 0xe628_c683);
    assert_eq!(fnv1a32(""), 0x811c_9dc5);
    assert_eq!(fnv1a32("sse4"), 0xe41f_4332);
    let s = fnv1a32("sse4");
    assert_eq!(fold(s, &[]), 0x5e34_5e4d);
    assert_eq!(fold(s, &[0, 12, 345, 678]), 0xf642_ff89);
    assert_eq!(fold(s, &[0x4c46, 0, 3, 14, 9000, 12000, 0]), 0xef69_5e94);
    assert_eq!(unit(u32::MAX), 16_777_215.0 / 16_777_216.0);
    assert_eq!(unit(0x0000_00ff), 0.0);
}

/// Old airless ground is gardened deep and loses its fresh rocks; fresh lava
/// is rough, blocky and bare. Nothing typed per world: the age decides.
#[test]
fn age_gardens_airless_ground_and_breaks_its_rocks() {
    let sv = surveyed("Moon");
    let gs = ground::settings();
    let w = GroundWorld::of(&sv, &gs).expect("ground");
    assert!(w.airless);
    let b = w.band(0.0);
    let young = w.character(&sample("basalt", 1.0, 2.0, 0.0), &b);
    let old = w.character(&sample("basalt", 3500.0, 2.0, 0.0), &b);
    assert!(
        old.loose_m > 3.0 && old.loose_m < 8.0,
        "mare regolith {}",
        old.loose_m
    );
    assert!(
        young.loose_m < 0.5,
        "fresh lava keeps little regolith: {}",
        young.loose_m
    );
    assert!(
        young.rock_share > 5.0 * old.rock_share,
        "{} vs {}",
        young.rock_share,
        old.rock_share
    );
    assert!(young.roughness_m > old.roughness_m);
    // Golombek and Rapp: the largest block is where k e^(−qD) falls to the top share.
    let k = young.rock_share;
    let q = 1.79 + 0.152 / k;
    let top = k * sse_core::math::exp(-q * young.rock_max_m);
    assert!(
        (top - ground::settings().rocks.top_share).abs() < 1e-9,
        "{top}"
    );
    // No wind, no bedforms. This fixture keeps one face to its star, so its ground has no day to warm and cool in.
    assert_eq!(old.bedform, 0);
    assert_eq!(old.swing_k, 0.0);
}

/// Round its planet the same Moon turns under the Sun, and its bare ground swings by its own day's heat.
#[test]
fn a_turning_airless_world_swings_by_day() {
    let mut b = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Moon")
        .expect("fixture")
        .body;
    b.star_au = Some(1.0);
    b.orbit = Some(crate::Orbit {
        a_au: 0.002_57,
        e: 0.055,
        host_msun: 3.0e-6,
        angles: None,
    });
    let gs = ground::settings();
    let sv = surveyed_body(&b);
    let w = GroundWorld::of(&sv, &gs).expect("ground");
    let swing = |lat| w.band(lat).swing_k;
    // The hottest hour over the day's mean: Diviner's equator is 387 to 397 K at noon (Williams et al. 2017).
    assert!((130.0..190.0).contains(&swing(0.0)), "{}", swing(0.0));
    assert!(swing(0.0) > swing(60.0) && swing(60.0) > swing(85.0));
}

/// Steep ground sheds its loose layer and gains talus.
#[test]
fn steep_ground_sheds_loose_material_and_gains_talus() {
    let sv = surveyed("Moon");
    let gs = ground::settings();
    let w = GroundWorld::of(&sv, &gs).expect("ground");
    let b = w.band(0.0);
    let flat = w.character(&sample("regolith", 3500.0, 2.0, 0.0), &b);
    let steep = w.character(&sample("regolith", 3500.0, 32.0, 0.0), &b);
    assert!(steep.loose_m < 0.2 * flat.loose_m);
    assert!(steep.rock_share > flat.rock_share + 0.2);
}

/// Under a sea there is no ground character: draw nothing.
#[test]
fn ground_under_a_liquid_has_no_character() {
    let sv = surveyed("Earth");
    let gs = ground::settings();
    let w = GroundWorld::of(&sv, &gs).expect("ground");
    let mut s = sample("basalt", 100.0, 0.5, 0.0);
    s.cover = 1;
    let c = w.character(&s, &w.band(0.0));
    assert!(c.roughness_m.is_nan() && c.loose_m.is_nan() && c.bedform == 0);
}

/// Where loose grains lie and the near-ground wind moves them, bedforms form
/// at the scales the physics gives: dunes at a fixed number of drag lengths,
/// ripples at a fixed number of grains.
#[test]
fn wind_on_loose_sand_makes_bedforms_at_their_scales() {
    let sv = surveyed("Mars");
    let gs = ground::settings();
    let w = GroundWorld::of(&sv, &gs).expect("ground");
    assert!(!w.airless);
    // The windiest band.
    let b = (-80..=80)
        .map(|l| w.band(l as f64))
        .max_by(|a, b| a.transport.total_cmp(&b.transport))
        .unwrap();
    assert!(b.transport > gs.bedforms.min_transport, "{}", b.transport);
    let mut deep = sample("sediment", 1000.0, 1.0, 0.0);
    deep.dust = Some(0.0);
    let c = w.character(&deep, &b);
    assert_eq!(ground::BEDFORMS[c.bedform as usize], "dunes");
    let want = gs.bedforms.dune_drag_lengths * b.drag_m;
    assert!((c.bedform_wavelength_m - want).abs() < 1e-9);
    // Mars's thin air makes dunes far apart (Claudin and Andreotti 2006: hundreds of metres).
    assert!(c.bedform_wavelength_m > 100.0, "{}", c.bedform_wavelength_m);
}

/// A tile's ground character is a pure function of the world and the key.
#[test]
fn a_ground_tile_repeats_exactly() {
    let sv = surveyed("Mars");
    let gs = ground::settings();
    let w = GroundWorld::of(&sv, &gs).expect("ground");
    let key = crate::atlas::TileKey::new(2, w.floor_level, 5, 7).unwrap();
    let t = sv.atlas.tile(key, crate::SurveyState::Surveyed).unwrap();
    let a = w.tile(&t);
    let b = w.tile(&t);
    assert_eq!(a, b);
    assert_eq!(a.roughness_mm.len(), (t.samples * t.samples) as usize);
    assert!(a.roughness_mm.iter().any(|x| *x != ground::NONE16));
}

/// The table names only shapes, fields and materials the kernel knows, and
/// every profile is zero outside its footprint and 1 at most inside.
#[test]
fn the_landform_table_is_well_formed() {
    let t = landforms::table();
    assert!(t.rows.len() >= 20, "a first twenty rows (design 8)");
    for s in SHAPES {
        for (x, y) in [(0.0, 0.0), (0.3, 0.2), (-0.5, 0.1), (0.9, -0.4)] {
            let p = profile(s, x, y);
            assert!((0.0..=1.0).contains(&p), "{s} {p}");
        }
        assert_eq!(profile(s, 3.0, 3.0), 0.0, "{s} outside");
    }
    let mut bad = (*t).clone();
    bad.rows[0]
        .where_
        .ranges
        .insert("colour".into(), [0.0, 1.0]);
    assert!(bad.check().is_err());
    let text =
        sse_builtin::text("packs/base-surface/landforms.json").replace("\"cone\"", "\"pyramid\"");
    assert!(LandformTable::from_json(&text).is_err());
}

/// A feature is a pure function of place: two overlapping windows place the
/// same features where they overlap, and a read repeats exactly.
#[test]
fn landforms_are_one_world_from_any_window() {
    // Io's fresh lava plains carry tumuli and cones at these sizes.
    let sv = surveyed("Io");
    let gs = ground::settings();
    let w = GroundWorld::of(&sv, &gs).expect("ground");
    let t = landforms::table();
    let (lat, lon) = (0..12)
        .map(|k| (10.0 * k as f64 - 50.0, 30.0 * k as f64))
        .find(|&(la, lo)| {
            !landforms::place(&w, &t, la, lo, 1500.0, 10.0)
                .unwrap()
                .landforms
                .is_empty()
        })
        .expect("a site with landforms");
    let a = landforms::place(&w, &t, lat, lon, 1500.0, 10.0).unwrap();
    assert_eq!(a, landforms::place(&w, &t, lat, lon, 1500.0, 10.0).unwrap());
    let b = landforms::place(&w, &t, lat, lon + 0.01, 1500.0, 10.0).unwrap();
    let mut shared = 0;
    for p in &a.landforms {
        if let Some(q) = b
            .landforms
            .iter()
            .find(|q| q.cell == p.cell && q.class == p.class)
        {
            assert_eq!(
                (p.row.as_str(), p.size_m, p.height_m),
                (q.row.as_str(), q.size_m, q.height_m)
            );
            assert!((p.lat_deg - q.lat_deg).abs() < 1e-12);
            shared += 1;
        }
    }
    assert!(shared > 0, "the windows overlap");
    for p in &a.landforms {
        assert!(
            p.size_m < a.floor_m,
            "below the floor only (GU3b places the rest)"
        );
    }
}

/// A key names its feature (R3): each feature a wide window places is the one
/// its own cell places with nothing else asked for, so what the larger ones
/// round it do to it does not depend on how much was looked at.
#[test]
fn a_landforms_cell_alone_places_it() {
    let gs = ground::settings();
    // The table crowded, so nearly every feature has larger ones round it:
    // at the real counts so few do that a window too narrow to see them
    // went unnoticed.
    let mut t = landforms::table().as_ref().clone();
    for r in &mut t.rows {
        r.per_km2 *= 200.0;
    }
    let mut seen = 0;
    for name in ["Io", "Earth", "Mars"] {
        let sv = surveyed(name);
        let w = GroundWorld::of(&sv, &gs).expect("ground");
        for k in 0..3 {
            let (la, lo) = (((k * 37) % 120) as f64 - 60.0, ((k * 73) % 360) as f64);
            for p in landforms::place(&w, &t, la, lo, 400.0, 5.0)
                .unwrap()
                .landforms
                .iter()
                .step_by(9)
            {
                let q = landforms::placed_at(&w, &t, p.cell)
                    .unwrap_or_else(|| panic!("{name} {la} {lo}: nothing at {:?}", p.cell));
                // The window's frame: where it lies from the middle, and
                // which way the middle's east is.
                let turn = landforms::east_turn([la, lo], [q.lat_deg, q.lon_deg]);
                let off = sse_core::math::sin(q.facing_rad + turn - p.facing_rad);
                assert!(off.abs() < 1e-9, "{name} {la} {lo}: {off} off, {p:?}");
                let q = landforms::Placed {
                    x_m: p.x_m,
                    y_m: p.y_m,
                    facing_rad: p.facing_rad,
                    ..q
                };
                assert_eq!(&q, p, "{name} {la} {lo}");
                seen += 1;
            }
        }
    }
    assert!(seen > 100, "{seen} landforms");
}

/// Standing rock is the same from any landing spot: two windows some
/// hundreds of metres apart place the same caprock forms with the same caps and soft
/// bands (the beds are read in the feature's own column, never across the
/// window), so a hoodoo seen from one spot is there from the next.
#[test]
fn standing_rock_is_one_world_from_any_window() {
    let sv = surveyed("Earth");
    let gs = ground::settings();
    let w = GroundWorld::of(&sv, &gs).expect("ground");
    let t = landforms::table();
    let mut seen = 0;
    // Where standing rock stands is drawn, so scan this fixture's Earth for
    // the first four sites that carry some, and set each pair of windows
    // about one form so it lies well inside both.
    let sites: Vec<(f64, f64)> = (0..21)
        .flat_map(|i| (0..20).map(move |j| (-60.0 + 6.0 * i as f64, 18.0 * j as f64)))
        .filter_map(|(la, lo)| {
            landforms::place(&w, &t, la, lo, 1500.0, 5.0)
                .unwrap()
                .landforms
                .iter()
                .find(|p| p.solid.is_some())
                .map(|p| (p.lat_deg - 0.002, p.lon_deg - 0.002))
        })
        .take(4)
        .collect();
    assert!(!sites.is_empty(), "no standing rock anywhere on the scan");
    for &(lat, lon) in &sites {
        let ends = [(lat, lon), (lat + 0.004, lon + 0.004)];
        let reads = ends.map(|(la, lo)| landforms::place(&w, &t, la, lo, 1500.0, 5.0).unwrap());
        // Each way round: whatever one window stands, well inside both, the
        // other stands the same.
        for (a, b) in [(&reads[0], &reads[1]), (&reads[1], &reads[0])] {
            for p in a.landforms.iter().filter(|p| p.solid.is_some()) {
                let far = |(la, lo): (f64, f64)| (p.lat_deg - la).abs().max((p.lon_deg - lo).abs());
                if far(ends[0]).max(far(ends[1])) > 0.009 {
                    continue;
                }
                let q = b
                    .landforms
                    .iter()
                    .find(|q| q.cell == p.cell && q.class == p.class)
                    .unwrap_or_else(|| panic!("{} near {lat},{lon} not placed again", p.row));
                assert_eq!(
                    (p.row.as_str(), p.size_m, p.height_m, &p.solid),
                    (q.row.as_str(), q.size_m, q.height_m, &q.solid)
                );
                seen += 1;
            }
        }
    }
    eprintln!("standing rock compared: {seen}");
    assert!(seen > 0, "no standing rock at the test sites");
}

/// Lower gravity holds taller features: a row's height cap is a share of the
/// relief the world's rock holds up.
#[test]
fn caps_scale_with_what_the_rock_holds_up() {
    let moon = surveyed("Moon");
    let earth = surveyed("Earth");
    let gs = ground::settings();
    let wm = GroundWorld::of(&moon, &gs).unwrap();
    let we = GroundWorld::of(&earth, &gs).unwrap();
    assert!(wm.max_relief_m > 3.0 * we.max_relief_m);
}

/// Labels: one identity per generated feature, names and notability from
/// the table's data, renames by id.
#[test]
fn labels_are_place_keyed_data_driven_and_renameable() {
    use crate::named::{is_label_id, Labeller, Register, Rename};
    let s = settings();
    let t = landforms::table();
    let body: sse_core::Address = "u:test/sys:0/body:1".parse().expect("address");
    let seed = Seed::from_text("labels");
    let lab = Labeller::new(&s.features, &seed, &body, &t);
    // A feature's numbers: size, and prominence (height over the land's own
    // bumps at its size).
    let at = |size: f64, prom: f64| {
        move |f: &str| match f {
            "size_m" => Some(size),
            "prominence" => Some(prom),
            _ => None,
        }
    };
    let a = lab.label("butte", Some("flat-top"), "2.18.5.7", at(2000.0, 4.0));
    assert_eq!(a.id, "butte@2.18.5.7");
    assert!(
        a.address.ends_with("feature:butte@2.18.5.7"),
        "{}",
        a.address
    );
    assert!(a.name.ends_with(" Butte") && a.notable, "{a:?}");
    // Nothing is known without a charted world.
    assert!(!a.known, "{a:?}");
    // The same feature from any read: the same label.
    assert_eq!(
        a,
        lab.label("butte", Some("flat-top"), "2.18.5.7", at(2000.0, 4.0))
    );
    // Prominence, not size, makes it notable: a big feature that barely
    // stands out from its land is not marked.
    let flat = lab.label("butte", Some("flat-top"), "2.18.5.8", at(5000.0, 1.0));
    assert!(!flat.notable, "{flat:?}");
    // A row with no labels entry: "<word> <row name>", the default rule.
    let y = lab.label("yardang", Some("ridge"), "2.18.1.1", at(500.0, 0.5));
    assert!(y.name.ends_with(" Yardang") && !y.notable, "{y:?}");
    // A kind nobody listed still gets a label (a pack's new kind).
    let g = lab.label("geyser-field", None, "0.12.3.4", at(1500.0, 3.5));
    assert!(g.notable && !g.name.is_empty(), "{g:?}");
    // A charted world (a catalogued world's pack fact): from that size up a
    // feature starts known; caves never (empty charted_by).
    let charted = Labeller::new(&s.features, &seed, &body, &t).charted(Some(1000.0));
    assert!(
        charted
            .label("butte", Some("flat-top"), "2.18.5.7", at(2000.0, 4.0))
            .known
    );
    assert!(
        !charted
            .label("yardang", Some("ridge"), "2.18.1.1", at(500.0, 0.5))
            .known
    );
    let tube = charted.label("lava-tube", None, "3.1.2.0", |f| match f {
        "size_m" | "length_m" => Some(5000.0),
        _ => None,
    });
    assert!(!tube.known && tube.notable, "{tube:?}");
    assert!(is_label_id(&a.id) && !is_label_id("crater-3") && !is_label_id("@x"));
    let mut reg = Register {
        address: body.to_string(),
        epoch_myr: 4500.0,
        level: 0,
        features: vec![],
        renames: vec![],
    };
    let rn = |f: &str| Rename {
        feature: f.into(),
        name: "Hope Mesa".into(),
        at_myr: 4500.0,
        audience: None,
        by: "player".into(),
        restore: false,
    };
    reg.rename(rn(&a.id)).expect("a label id is renameable");
    assert!(reg.rename(rn("nothing-here")).is_err());
    assert_eq!(reg.name_over(&a.id, None, 0.0, &a.name), "Hope Mesa");
    assert_eq!(reg.name_over(&y.id, None, 0.0, &y.name), y.name);
}

/// Rock layers (research item 3): lava beds thicken as 1/g (yield-strength
/// flows), regolith is unbedded, and old beds tilt only where plates moved.
#[test]
fn rock_layers_follow_each_worlds_own_rock_and_gravity() {
    let gs = ground::settings();
    let moon = surveyed("Moon");
    let wm = GroundWorld::of(&moon, &gs).expect("ground");
    let lava = wm.character(&sample("lava", 3500.0, 2.0, 0.0), &wm.band(0.0));
    let l = &gs.layers.materials["lava"];
    let want = l.bed_m * sse_physics::constant_or_shipped("g0").unwrap() / wm.gravity;
    assert!(
        (lava.layer_m - want).abs() < 1e-9 * want,
        "{} m, want {want}",
        lava.layer_m
    );
    assert!(
        lava.layer_m > 5.0 * l.bed_m,
        "the Moon's flows are thicker than Earth's"
    );
    assert!(wm
        .character(&sample("regolith", 3500.0, 2.0, 0.0), &wm.band(0.0))
        .layer_m
        .is_nan());
    // A stagnant lid keeps old beds at their young dip.
    assert!(!moon.atlas.plates_moved());
    assert_eq!(lava.dip_deg, l.dip_young_deg);
    // The packed tiles carry the channels, and a bedded sample has a heading.
    let k = crate::atlas::TileKey::new(0, 3, 4, 4).unwrap();
    let t = moon.atlas.build(k);
    let g = wm.tile(&t);
    for (name, _) in ground::CHANNELS {
        assert!(g.channel_bytes(name).is_some(), "{name}");
    }
    let bedded = g
        .layer_dm
        .iter()
        .zip(&g.dip_dir)
        .filter(|(l, _)| **l != ground::NONE16);
    assert!(bedded.clone().all(|(_, d)| *d != ground::NONE8));
}

/// `bed_at` is the one answer the bake, the wall bands and the caves read:
/// these vectors hold the renderer's mirror to the same beds.
#[test]
fn beds_match_their_vectors_and_tile_the_column() {
    let seed = fnv1a32("sse4");
    let b = ground::bed_at(seed, 0.0, 10.0, 0.6, 0.7, 0.3);
    let c = ground::bed_at(seed, 123.4, 10.0, 0.6, 0.7, 0.3);
    let d = ground::bed_at(seed, -55.5, 2.0, 0.5, 0.4, 0.0);
    assert_eq!(
        (b.index, b.base_m, b.top_m, b.hardness, b.soluble),
        (-1, -10.53180518746376, 1.3399693369865417, 1.0, true)
    );
    assert_eq!(
        (c.index, c.base_m, c.top_m, c.hardness, c.soluble),
        (12, 121.36538672447205, 128.75006860494614, 1.0, true)
    );
    assert_eq!(
        (d.index, d.base_m, d.top_m, d.hardness, d.soluble),
        (-28, -56.30818161964417, -53.80323840379715, 1.0, false)
    );
    // Every height lies in exactly one bed, beds meet edge to edge and
    // thicknesses stay within ±35% of the bed.
    let mut last = ground::bed_at(seed, -100.0, 10.0, 0.6, 0.7, 0.3);
    let mut hard = 0;
    let mut n = 0;
    let mut s = -100.0;
    while s < 2000.0 {
        let x = ground::bed_at(seed, s, 10.0, 0.6, 0.7, 0.3);
        assert!(x.base_m <= s && s < x.top_m, "{s} outside {x:?}");
        let t = x.top_m - x.base_m;
        assert!((6.5..13.5).contains(&t), "{x:?}");
        if x.index != last.index {
            assert_eq!(x.index, last.index + 1);
            assert_eq!(x.base_m, last.top_m);
            n += 1;
            hard += (x.hardness == 1.0) as u32;
            assert!(x.hardness == 1.0 || (x.hardness - 0.4).abs() < 1e-12);
        }
        last = x;
        s += 0.37;
    }
    let share = hard as f64 / n as f64;
    assert!((0.6..0.8).contains(&share), "hard share {share} of {n}");
    // The dip heading is smooth: two points 1 km apart on a 3390 km world
    // differ little; it is a heading in [0, 2π).
    let p = [0.6f64, 0.0, 0.8];
    let q = [0.6f64, 1000.0 / 3_390_000.0, 0.8];
    let (a, e) = (
        ground::dip_dir_at(seed, p, 8.0),
        ground::dip_dir_at(seed, q, 8.0),
    );
    assert!((0.0..std::f64::consts::TAU).contains(&a));
    let diff = (a - e).abs().min(std::f64::consts::TAU - (a - e).abs());
    assert!(diff < 0.05, "{a} vs {e}");
}
