use crate::impacts::*;
use crate::laws::CraterGround;
use crate::scenario::{fixtures, settings};
use crate::wear::WaterHistory;
use crate::*;
use sse_core::draw::Seed;

fn body(name: &str) -> Body {
    fixtures()
        .into_iter()
        .find(|f| f.body.label == name)
        .unwrap()
        .body
}

fn run_with(
    s: &SurfaceSettings,
    name: &str,
    hist: &ImpactHistory,
    water: Option<WaterHistory>,
) -> Result<(Features, CraterField), String> {
    let b = body(name);
    let e = envelope(s, &b);
    let w = water.unwrap_or_else(|| WaterHistory::steady(b.oceans, b.pressure_bar, b.age_gyr));
    let seed = Seed::from_text("sse4-impacts-tests");
    let plates = crate::plates::history(s, &e, &seed, b.age_gyr);
    let inp = ImpactInputs {
        history: hist,
        water: &w,
        pressure_bar: b.pressure_bar,
        ice_km: crate::ice_ground::ice_depth_km(&b, &e),
        plates: Some(&plates),
        ground: None,
    };
    impacts(s, &e, &seed, &inp, b.age_gyr)
}

fn run_for(name: &str) -> (Features, CraterField) {
    run_with(&settings(), name, &ImpactHistory::lunar(), None).unwrap()
}

#[test]
fn what_survives_follows_how_the_surface_is_renewed() {
    let survey: Vec<(String, usize, f64)> = [
        "Moon", "Mercury", "Mars", "Vesta", "Earth", "Venus", "Ganymede", "Europa", "Io", "Titan",
    ]
    .iter()
    .map(|n| {
        let (f, _) = run_for(n);
        eprintln!(
            "{n}: listed >= {:.0} km, expected {:.0}, kept {}, erased {:?}, plains {}, shields {}",
            f.listed_d_km,
            f.expected_listed,
            f.craters.len(),
            f.erased,
            f.plains.len(),
            f.shields.len()
        );
        (n.to_string(), f.craters.len(), f.expected_listed)
    })
    .collect();
    let kept = |n: &str| survey.iter().find(|x| x.0 == n).unwrap().1;
    // Airless lid worlds keep a saturated population, within Poisson error.
    for (n, k, lam) in &survey[..4] {
        assert!(
            (*k as f64 - lam).abs() < 4.0 * lam.sqrt() + 1.0,
            "{n}: kept {k}, expected {lam}"
        );
    }
    // Renewed surfaces keep few or none, in the order of their renewal.
    assert!(kept("Earth") < 20 && kept("Venus") < 20 && kept("Titan") < 20);
    assert_eq!(kept("Europa"), 0);
    assert_eq!(kept("Io"), 0);
    assert!(kept("Ganymede") > kept("Europa") && kept("Ganymede") < kept("Moon") / 4);
    // No surface, no craters.
    let (j, _) = run_for("Jupiter");
    assert!(j.surface_from_myr.is_none() && j.craters.is_empty());
}

#[test]
fn crater_density_matches_the_chronicle_on_a_renewed_surface() {
    // Venus with craters listed down to about 24 km: unsaturated, so the count
    // must match production times the regime's survival, and the crater-count
    // model age is the surface's retention age.
    let mut s = settings();
    s.impacts.listed_d_frac = 0.004;
    s.impacts.listed_max = 200_000;
    s.impacts.volcanism.bury_d_km = 0.0;
    let (f, field) = run_with(&s, "Venus", &ImpactHistory::lunar(), None).unwrap();
    let want = field.expected_after_renewal(f.listed_d_km);
    let got = f.craters.len() as f64;
    eprintln!(
        "Venus: {got} craters >= {:.1} km, chronicle expects {want:.1}; drew {:.0}, erased {:?}",
        f.listed_d_km, f.expected_listed, f.erased
    );
    assert!(want > 50.0, "{want}");
    assert!(
        (got - want).abs() < 4.0 * want.sqrt(),
        "got {got}, want {want}"
    );
    let area = 4.0 * sse_core::math::PI * field.radius_km() * field.radius_km();
    let age = Features::model_age_myr(&field, f.listed_d_km, f.craters.len(), area);
    eprintln!("Venus crater-count model age {age:.0} Myr");
    assert!(age > 150.0 && age < 1500.0, "{age}");
    // Craters are spread over the surface, not clumped: each hemisphere has
    // its share.
    let north = f.craters.iter().filter(|c| c.dir[2] > 0.0).count() as f64;
    assert!(
        (north - got / 2.0).abs() < 4.0 * (got / 4.0).sqrt(),
        "{north} of {got}"
    );
}

#[test]
fn shapes_follow_size_and_gravity() {
    let s = settings().impacts;
    // Simple-to-complex transition: about 15 km on the Moon, 6.5 on Mars, 2.5 on Earth.
    let first_complex = |g: f64| {
        let mut d = 0.5;
        while crater_shape(&s, &CraterGround::new(g, 0.0), d).0 == "bowl" {
            d *= 1.01;
        }
        d
    };
    let (moon, mars, earth) = (
        first_complex(1.62),
        first_complex(3.71),
        first_complex(9.81),
    );
    assert!(moon > 14.0 && moon < 16.0, "{moon}");
    assert!(mars > 6.0 && mars < 7.0, "{mars}");
    assert!(earth > 2.3 && earth < 2.7, "{earth}");
    // Bowls are about a fifth as deep as they are wide; big craters are shallow.
    let (_, d1, _, _) = crater_shape(&s, &CraterGround::new(1.62, 0.0), 5.0);
    assert!((d1 / 5000.0 - 0.196).abs() < 1e-9);
    let (shape, d2, _, peak) = crater_shape(&s, &CraterGround::new(1.62, 0.0), 100.0);
    assert_eq!(shape, "central-peak");
    assert!(d2 / 100_000.0 < 0.05 && peak > 0.0);
    assert_eq!(
        crater_shape(&s, &CraterGround::new(1.62, 0.0), 300.0).0,
        "peak-ring"
    );
    assert_eq!(
        crater_shape(&s, &CraterGround::new(1.62, 0.0), 900.0).0,
        "multi-ring"
    );
}

/// Craters on icy worlds against what spacecraft measured. Nothing in the law
/// is set to any world below but Ganymede, whose bowls and whose slope of
/// depth with width it carries; the width where bowls end comes from the data
/// sheet's strengths and densities alone.
#[test]
fn ice_craters_are_as_deep_as_measured() {
    let s = settings().impacts;
    let deep_ice = 1000.0;
    let bowls_end = |g: f64| {
        let at = CraterGround::new(g, deep_ice);
        let mut d = 0.5;
        while crater_shape(&s, &at, d).0 == "bowl" {
            d *= 1.01;
        }
        d
    };
    // (world, gravity, measured width where bowls end, low and high), km.
    for (world, g, low, high) in [
        // Schenk 2002, 2 to 2.5; Croft, Passey up to 5.
        ("Ganymede", 1.428, 2.0, 5.0),
        // Aponte-Hernandez et al. 2021, 12 +- 2.
        ("Rhea", 0.264, 10.0, 14.0),
        // Robbins et al. 2021: peaks from 8.5, half have them by 13.5.
        ("Charon", 0.288, 8.5, 15.0),
        // Giese et al. 2008, 11 +- 3, with the 15 +- 5 of Rhea's kind.
        ("Iapetus", 0.223, 8.0, 16.0),
        // Borrelli et al. 2025: none seen up to 49 (one unsure at 48.8).
        ("Miranda", 0.079, 40.0, f64::INFINITY),
        // Herschel, 135 across, has a peak.
        ("Mimas", 0.064, 20.0, 135.0),
        // A crater 225 across has a peak, those of 30 do not (Basilevsky et al. 2025).
        ("Hyperion", 0.020, 30.0, 225.0),
    ] {
        let d = bowls_end(g);
        eprintln!("{world}: bowls end at {d:.1} km, measured {low} to {high}");
        assert!(d >= low && d <= high, "{world}: {d}");
    }
    // (crater, gravity, width km, measured depth km, low and high).
    for (what, g, d_km, low, high) in [
        // 60 to 70% shallower than the Moon's (Schenk 1991).
        ("Ganymede, 26 km", 1.428, 26.0, 0.8, 1.2),
        // Fits of White and Schenk 2011 and White et al. 2013: 3.1 to 3.3.
        ("Rhea, 50 km", 0.264, 50.0, 2.5, 3.8),
        // Giese et al. 2008 2.6, White et al. 2013 3.3.
        ("Iapetus, 50 km", 0.223, 50.0, 2.5, 3.8),
        // Impact craters up to 6 km deep (Schenk et al. 2016).
        ("Charon, 200 km", 0.288, 200.0, 3.0, 6.5),
        ("Mimas, Herschel", 0.064, 135.0, 9.0, 12.5),
        // About 35 (Basilevsky et al. 2025).
        ("Hyperion, 225 km", 0.020, 225.0, 22.0, 40.0),
    ] {
        let (shape, depth, _, _) = crater_shape(&s, &CraterGround::new(g, deep_ice), d_km);
        let rock = crater_shape(&s, &CraterGround::new(g, 0.0), d_km).1 / 1000.0;
        let km = depth / 1000.0;
        eprintln!("{what}: {km:.1} km deep ({shape}), measured {low} to {high}; as rock {rock:.1}");
        assert!(km >= low && km <= high, "{what}: {km}");
        assert!(rock > high, "{what}: rock's rule would pass too: {rock}");
    }
    // A bowl in ice is 20 to 40% shallower than one in rock (Schenk 1989).
    let (ice, rock) = (
        CraterGround::new(0.079, deep_ice),
        CraterGround::new(0.079, 0.0),
    );
    let share = crater_shape(&s, &ice, 10.0).1 / crater_shape(&s, &rock, 10.0).1;
    assert!(share > 0.6 && share < 0.8, "{share}");
    // A skin of ice over rock hardly counts for a crater that goes through it.
    let skin = crater_shape(&s, &CraterGround::new(0.264, 0.1), 60.0).1;
    let bare = crater_shape(&s, &CraterGround::new(0.264, 0.0), 60.0).1;
    assert!((skin / bare - 1.0).abs() < 0.02, "{}", skin / bare);
}

/// The two worlds nobody may move: what is made in rock is Pike's Moon still.
#[test]
fn rock_craters_keep_the_moons_measured_shape() {
    let s = settings().impacts;
    for n in ["Moon", "Mercury", "Mars", "Vesta"] {
        let b = body(n);
        assert_eq!(
            crate::ice_ground::ice_depth_km(&b, &envelope(&settings(), &b)),
            0.0,
            "{n}"
        );
    }
    let (_, d, rim, _) = crater_shape(&s, &CraterGround::new(1.62, 0.0), 86.0);
    // Tycho: 86 km across, 4.7 km deep; Pike's fit gives 4.0.
    assert!(
        (d - 1044.0 * sse_core::math::pow(86.0, 0.301)).abs() < 1e-6,
        "{d}"
    );
    assert!(
        (rim - 236.0 * sse_core::math::pow(86.0, 0.399)).abs() < 1e-6,
        "{rim}"
    );
}

#[test]
fn every_feature_answers_why_it_is_here() {
    for name in ["Moon", "Mars", "Venus", "Ganymede"] {
        let (f, field) = run_for(name);
        let r = field.radius_km();
        for c in &f.craters {
            assert!(
                c.cause.contains("Gyr ago") && c.cause.contains("km across"),
                "{}",
                c.cause
            );
            let why = f.explain(c.lat_deg, c.lon_deg, r);
            assert!(
                why.iter().any(|l| l.starts_with(&format!("{}:", c.id))),
                "{name} {}",
                c.id
            );
        }
        for p in &f.plains {
            assert!(p.cause.contains("heat flow"), "{}", p.cause);
        }
        for sh in &f.shields {
            assert!(sh.cause.to_lowercase().contains("gravity"), "{}", sh.cause);
            assert!(sh.height_m <= 9000.0 * 9.81 / field.ground().gravity + 1.0);
        }
        assert!(
            !f.refs.is_empty()
                && f.refs
                    .iter()
                    .all(|x| x.contains("doi:") || x.contains("http"))
        );
    }
    // The ground away from any feature still says what holds it.
    let (f, field) = run_for("Moon");
    let why = f.explain(0.0, 0.0, field.radius_km());
    assert!(why.last().unwrap().contains("held craters since"));
}

#[test]
fn chronicle_spikes_add_dated_craters() {
    let mut s = settings();
    s.impacts.listed_d_frac = 0.004;
    s.impacts.listed_max = 200_000;
    s.impacts.volcanism.bury_d_km = 0.0;
    let quiet = run_with(&s, "Venus", &ImpactHistory::lunar(), None)
        .unwrap()
        .0;
    let spiked = ImpactHistory {
        flux_scale: 1.0,
        spikes: vec![Spike {
            t_myr: 4300.0,
            earth: 1e-6,
            efold_myr: 20.0,
            event: "upheaval event 7 (a stirred belt)".into(),
        }],
        ground_age_s: None,
        source: "test spike".into(),
    };
    let (loud, _) = run_with(&s, "Venus", &spiked, None).unwrap();
    let from_spike = loud
        .craters
        .iter()
        .filter(|c| c.cause.contains("upheaval event 7"))
        .count();
    eprintln!(
        "quiet {} craters, spiked {} ({from_spike} from the spike)",
        quiet.craters.len(),
        loud.craters.len()
    );
    assert!(loud.craters.len() > quiet.craters.len());
    assert!(from_spike > 0);
    for c in loud
        .craters
        .iter()
        .filter(|c| c.cause.contains("upheaval event 7"))
    {
        assert!(c.formed_myr >= 4300.0, "{}", c.formed_myr);
    }
}

#[test]
fn lava_plains_bury_and_flood_older_craters() {
    let mut s = settings();
    s.impacts.volcanism.bury_d_km = 120.0;
    let (f, _) = run_with(&s, "Moon", &ImpactHistory::lunar(), None).unwrap();
    assert!(
        f.erased.get("buried by lava plains").copied().unwrap_or(0) > 0,
        "{:?}",
        f.erased
    );
    let (m, _) = run_for("Mars");
    let flooded: Vec<_> = m.craters.iter().filter(|c| c.flooded).collect();
    assert!(!flooded.is_empty());
    assert!(flooded
        .iter()
        .all(|c| c.cause.contains("flooded by plains@")));
    // Mars builds tall shields; the Moon, too small, builds none.
    assert!(m.shields.iter().any(|x| x.height_m > 15_000.0));
    assert!(run_for("Moon").0.shields.is_empty());
}

#[test]
fn small_craters_resolve_per_cell_and_respect_the_air() {
    let (f, field) = run_for("Moon");
    let a = field.cell_craters(f.listed_d_km, 6, 2, 3, 4);
    let b = field.cell_craters(f.listed_d_km, 6, 2, 3, 4);
    assert_eq!(a, b);
    let (lo, hi) = field.band(f.listed_d_km, 6);
    let n = field.band_cells(hi);
    let mut total = 0usize;
    // Rows across the face (a lava plain may have buried any one of them).
    for j in [0, n / 3, 2 * n / 3] {
        for i in 0..n.min(20) {
            let c = field.cell_craters(f.listed_d_km, 6, 2, i, j);
            assert!(c.iter().all(|x| x.d_km >= lo && x.d_km < hi));
            total += c.len();
        }
    }
    assert!(total > 0);
    // Venus's thick air stops anything under about 3 km.
    let (v, vf) = run_for("Venus");
    assert!(
        vf.atm_cut_km() > 2.5 && vf.atm_cut_km() < 3.5,
        "{}",
        vf.atm_cut_km()
    );
    for k in 0..8 {
        let (lo, hi) = vf.band(v.listed_d_km, k);
        let n = vf.band_cells(hi);
        for i in 0..n.min(30) {
            for c in vf.cell_craters(v.listed_d_km, k, 0, i, n / 2) {
                assert!(c.d_km >= vf.atm_cut_km(), "{} km (band {lo}..{hi})", c.d_km);
            }
        }
    }
}

#[test]
fn mechanism_slots_refuse_unknown_atoms() {
    let mut s = settings();
    s.impacts.mechanisms.chronology = "kzinti-bombardment".into();
    let e = run_with(&s, "Moon", &ImpactHistory::lunar(), None).unwrap_err();
    assert!(e.contains("chronology") && e.contains("neukum-2001"), "{e}");
    s = settings();
    s.impacts.mechanisms.volcanism = "none".into();
    let (f, _) = run_with(&s, "Mars", &ImpactHistory::lunar(), None).unwrap();
    assert!(f.plains.is_empty() && f.shields.is_empty());
}

#[test]
fn the_same_world_gives_the_same_features() {
    let (a, _) = run_for("Mercury");
    let (b, _) = run_for("Mercury");
    assert_eq!(a, b);
}

fn cratered_atlas(name: &str, samples: u32) -> crate::atlas::Atlas {
    let mut s = settings();
    s.atlas.tile_samples = samples;
    let b = body(name);
    let e = envelope(&s, &b);
    let seed = Seed::from_text("sse4-impacts-tests");
    let w = WaterHistory::steady(b.oceans, b.pressure_bar, b.age_gyr);
    let plates = crate::plates::history(&s, &e, &seed, b.age_gyr);
    let a = crate::atlas::Atlas::new(&s, &e, &seed, b.age_gyr, vec![]);
    let flood = |d: [f64; 3], km: f64| a.flood_ground(d, km);
    let inp = ImpactInputs {
        history: &ImpactHistory::lunar(),
        water: &w,
        pressure_bar: b.pressure_bar,
        ice_km: crate::ice_ground::ice_depth_km(&b, &e),
        plates: Some(&plates),
        ground: Some(crate::impacts::FloodGround(&flood)),
    };
    let (f, field) = impacts(&s, &e, &seed, &inp, b.age_gyr).unwrap();
    a.with_impacts(f, field)
}

#[test]
fn craters_refine_to_the_fact_floor_within_tolerance() {
    use crate::atlas::{downsample_error_m, TileKey};
    for name in ["Moon", "Mars", "Mercury", "Vesta"] {
        let a = cratered_atlas(name, 32);
        let floor = a.level_for(a.settings().fact_floor_m);
        let mut worst: f64 = 0.0;
        // A chain of parents down to the fact floor, at a crater on the list.
        let c = a
            .features()
            .unwrap()
            .craters
            .iter()
            .filter(|c| !c.ghost && c.d_km >= a.min_feature_km(2))
            .nth(2)
            .unwrap()
            .clone();
        let (f, u, v) = crate::atlas::face_of(c.dir);
        for level in 0..floor.min(12) {
            let n = (1u64 << level) as f64;
            let key = TileKey::new(
                f,
                level,
                (((u + 1.0) / 2.0) * n) as u32,
                (((v + 1.0) / 2.0) * n) as u32,
            )
            .unwrap();
            let p = a.build(key);
            if level == 2 {
                assert!(
                    p.tags.iter().any(|t| t == &c.id),
                    "{name}: {:?} lacks {}",
                    p.tags,
                    c.id
                );
                assert!(p.pending.iter().all(|x| !x.contains("S4")));
            }
            for ch in key.children() {
                let t = a.build(ch);
                let err = downsample_error_m(&p, &t);
                let tol = a.tolerance_m(ch.level);
                worst = worst.max(err / tol);
                assert!(err <= tol, "{name} {key:?} -> {ch:?}: {err} m over {tol} m");
            }
        }
        eprintln!("{name}: worst error {:.0}% of tolerance", 100.0 * worst);
    }
}

#[test]
fn a_crater_shows_in_the_tiles_heights() {
    use crate::atlas::TileKey;
    let a = cratered_atlas("Moon", 64);
    let f = a.features().unwrap();
    // The biggest fresh crater: its centre sits well below its rim.
    let c = f
        .craters
        .iter()
        .filter(|c| !c.ghost)
        .max_by(|x, y| x.d_km.total_cmp(&y.d_km))
        .unwrap();
    let plain = crate::atlas::Atlas::new(
        &settings(),
        &envelope(&settings(), &body("Moon")),
        &Seed::from_text("sse4-impacts-tests"),
        4.5,
        vec![],
    );
    let (fc, u, v) = crate::atlas::face_of(c.dir);
    let level = 2u8;
    let n = (1u64 << level) as f64;
    let key = TileKey::new(
        fc,
        level,
        (((u + 1.0) / 2.0) * n) as u32,
        (((v + 1.0) / 2.0) * n) as u32,
    )
    .unwrap();
    let with = a.build(key);
    let _ = plain;
    let lo = *with.elevation_dm.iter().min().unwrap() as f64 / 10.0;
    let hi = *with.elevation_dm.iter().max().unwrap() as f64 / 10.0;
    eprintln!(
        "Moon tile over {} ({:.0} km, depth {:.0} m): {lo:.0} to {hi:.0} m",
        c.id, c.d_km, c.depth_m
    );
    assert!(hi - lo > 0.5 * c.depth_m);
}

#[test]
fn golden_impacts() {
    let got = crate::scenario::impacts_golden();
    let path = format!(
        "{}/../../tests/golden/surface-impacts.json",
        env!("CARGO_MANIFEST_DIR")
    );
    let text = serde_json::to_string_pretty(&got).unwrap() + "\n";
    if std::env::var("SSE_BLESS").is_ok() {
        std::fs::write(&path, &text).unwrap();
        return;
    }
    let want = std::fs::read_to_string(&path).expect("run with SSE_BLESS=1");
    assert_eq!(
        text.replace("\r\n", "\n"),
        want.replace("\r\n", "\n"),
        "golden surface-impacts changed"
    );
}

#[test]
fn cold_ice_lids_keep_their_craters_and_young_shells_lose_them() {
    // Exogeology review bugs (21 Nov): Callisto lost 96% of its craters to
    // renewal, and Triton kept hundreds on a surface tens of Myr old.
    let (ca, _) = run_for("Callisto");
    let (tr, _) = run_for("Triton");
    let erased = |f: &Features| {
        f.erased
            .get("resurfaced by the regime")
            .copied()
            .unwrap_or(0)
    };
    eprintln!(
        "Callisto kept {} (expected {:.0}), renewed {}; Triton kept {}, renewed {}",
        ca.craters.len(),
        ca.expected_listed,
        erased(&ca),
        tr.craters.len(),
        erased(&tr)
    );
    // Callisto: saturated within Poisson error, like the airless rock lids;
    // only the shell's first ~0.2 Gyr, while radiogenic heat thinned it, renews.
    assert!(
        (ca.craters.len() as f64) > 0.7 * ca.expected_listed,
        "Callisto kept {} of {:.0}",
        ca.craters.len(),
        ca.expected_listed
    );
    // Triton: a cracking shell renews it; few listed craters stay.
    assert!(
        tr.craters.len() * 10 < ca.craters.len(),
        "Triton kept {}",
        tr.craters.len()
    );
}

/// KR5: a tile's samples visit only their block's craters, and get the same
/// heights and crater ages, bit for bit, as from all the tile's craters.
#[test]
fn crater_blocks_change_no_bit() {
    let mut skipped = 0;
    let mut made = 0;
    for name in ["Moon", "Mercury"] {
        let a = cratered_atlas(name, 48);
        for (face, level, x, y) in [(0, 0, 0, 0), (3, 0, 0, 0), (4, 1, 1, 0), (5, 2, 3, 2)] {
            let (m, k) =
                a.check_crater_blocks(crate::atlas::TileKey::new(face, level, x, y).unwrap());
            made += m;
            skipped += k;
        }
    }
    // It must do its job: most craters are left out of most samples.
    assert!(skipped > 4 * made, "visited {made}, skipped {skipped}");
}

/// KR5: the flood's ground cuts each crater at a cosine where its height is
/// certainly zero, so the cut changes no bit, even right at the rim's edge.
#[test]
fn the_exact_crater_cut_changes_no_bit() {
    let a = cratered_atlas("Moon", 32);
    let f = a.features().unwrap();
    let rk = 1737.4;
    let mut cut_some = 0;
    for c in f.craters.iter().take(200) {
        let cut = crater_reach_cos_exact(c, rk);
        // Directions along a bearing from the centre, densest at 2.2 radii.
        let (e1, e2) = {
            let t = if c.dir[2].abs() < 0.9 {
                [0.0, 0.0, 1.0]
            } else {
                [1.0, 0.0, 0.0]
            };
            let x = [
                c.dir[1] * t[2] - c.dir[2] * t[1],
                c.dir[2] * t[0] - c.dir[0] * t[2],
                c.dir[0] * t[1] - c.dir[1] * t[0],
            ];
            let l = sse_core::math::sqrt(x[0] * x[0] + x[1] * x[1] + x[2] * x[2]);
            let x = [x[0] / l, x[1] / l, x[2] / l];
            (
                x,
                [
                    c.dir[1] * x[2] - c.dir[2] * x[1],
                    c.dir[2] * x[0] - c.dir[0] * x[2],
                    c.dir[0] * x[1] - c.dir[1] * x[0],
                ],
            )
        };
        let edge = 1.1 * c.d_km / rk;
        for k in 0..400 {
            let ang = edge * (0.9 + 0.2 * k as f64 / 400.0) + (k as f64 - 200.0) * 1e-15;
            let (ca, sa) = (sse_core::math::cos(ang), sse_core::math::sin(ang));
            let v = [
                c.dir[0] * ca + (e1[0] + e2[0]) * 0.5f64.sqrt() * sa,
                c.dir[1] * ca + (e1[1] + e2[1]) * 0.5f64.sqrt() * sa,
                c.dir[2] * ca + (e1[2] + e2[2]) * 0.5f64.sqrt() * sa,
            ];
            let full = crater_height(c, v, rk);
            let quick = crater_height_within(c, v, rk, cut);
            assert_eq!(full.to_bits(), quick.to_bits(), "{} at {ang}", c.id);
            if crate::sketch::dot(c.dir, v) < cut {
                cut_some += 1;
            }
        }
    }
    assert!(cut_some > 1000, "the cut skipped only {cut_some}");
}

/// PQ7: lava plains follow the ground. On level ground every flood is the
/// disc of its unit's area; on a real world's ground the same rule gives
/// edges with bays and headlands, each flood still covering π r².
/// L5: lava surfaces where the ground is lowest (basin floors, where the
/// crust is thinnest), so on ground that falls towards the south pole the
/// vents gather in the south; drawn anywhere, they would not.
#[test]
fn lava_surfaces_at_low_ground() {
    // The ground leans 30 km pole to pole, deeper than any older crater's floor, so the lowest place is the tilt's
    // and the mean z of the lowest of eight places is about -7/9. With a lean of 3 km the old basins' floors compete
    // with the tilt and the mean depends on where the crater draws fall (-0.35 to -0.57 over five seeds).
    let tilt = |d: [f64; 3], _km: f64| 30000.0 * d[2];
    let mean_z = |tries: u32| {
        let mut s = settings();
        s.impacts.volcanism.vent_tries = tries;
        let b = body("Moon");
        let e = envelope(&s, &b);
        let w = WaterHistory::steady(b.oceans, b.pressure_bar, b.age_gyr);
        let seed = Seed::from_text("sse4-impacts-tests");
        let plates = crate::plates::history(&s, &e, &seed, b.age_gyr);
        let hist = ImpactHistory::lunar();
        let inp = ImpactInputs {
            history: &hist,
            water: &w,
            pressure_bar: b.pressure_bar,
            ice_km: crate::ice_ground::ice_depth_km(&b, &e),
            plates: Some(&plates),
            ground: Some(crate::impacts::FloodGround(&tilt)),
        };
        let (f, _) = impacts(&s, &e, &seed, &inp, b.age_gyr).unwrap();
        assert!(f.plains.len() >= 5, "{} plains", f.plains.len());
        f.plains.iter().map(|p| p.dir[2]).sum::<f64>() / f.plains.len() as f64
    };
    let (anywhere, lowest) = (mean_z(1), mean_z(8));
    assert!(anywhere.abs() < 0.35, "drawn anywhere: mean z {anywhere}");
    assert!(lowest < -0.5, "the lowest of eight: mean z {lowest}");
}

#[test]
fn lava_plains_follow_the_ground() {
    let s = settings();
    let v = &s.impacts.volcanism;
    // Level ground: a disc.
    let flat = crate::impacts::flood_reach(v, [0.0, 0.0, 1.0], 200.0, 1737.0, &|_, _| 0.0);
    assert!(flat.iter().all(|x| (x - 200.0).abs() < 0.5), "{flat:?}");
    for name in ["Moon", "Mercury", "Mars"] {
        let a = cratered_atlas(name, 32);
        let f = a.features().unwrap();
        assert!(!f.plains.is_empty(), "{name}: no plains");
        let mut cvs = vec![];
        for p in &f.plains {
            let n = p.reach_km.len() as f64;
            let area: f64 = p.reach_km.iter().map(|x| x * x).sum::<f64>() * sse_core::math::PI / n;
            let want = sse_core::math::PI * p.radius_km * p.radius_km;
            assert!(
                (area / want - 1.0).abs() < 1e-6,
                "{name} {}: area {area} against {want}",
                p.id
            );
            let mean = p.reach_km.iter().sum::<f64>() / n;
            let var = p
                .reach_km
                .iter()
                .map(|x| (x - mean) * (x - mean))
                .sum::<f64>()
                / n;
            cvs.push(sse_core::math::sqrt(var) / mean.max(1e-9));
        }
        // Share of the surface under lava plains, from evenly spread points.
        let rk = envelope(&settings(), &body(name)).reference_radius_m / 1000.0;
        let pts = 20_000;
        let under = (0..pts)
            .filter(|i| {
                let z = 1.0 - 2.0 * (*i as f64 + 0.5) / pts as f64;
                let rr = sse_core::math::sqrt(1.0 - z * z);
                let ph = 2.399_963_229_728_653 * *i as f64;
                let d = [
                    rr * sse_core::math::cos(ph),
                    rr * sse_core::math::sin(ph),
                    z,
                ];
                f.plains.iter().any(|p| p.covers(d, rk))
            })
            .count();
        let share = under as f64 / pts as f64;
        cvs.sort_by(f64::total_cmp);
        let median = cvs[cvs.len() / 2];
        eprintln!(
            "{name}: {} plains, reach spread median {:.2}, least {:.2}, {:.1}% of the surface",
            cvs.len(),
            median,
            cvs[0],
            100.0 * share
        );
        // The Moon's maria cover about 17% of it (Head 1976); held to within
        // a factor of two, absolutely. Mercury's smooth plains are about 27%
        // (Denevi et al. 2013) and the fixture gives about 6%: the eruption
        // rate is the pack's rule of thumb (fudge register), not PQ7's.
        if name == "Moon" {
            assert!(
                (0.085..0.34).contains(&share),
                "Moon plains cover {share:.3}"
            );
        }
        // A disc has none; the old discs fail this.
        assert!(
            median > 0.15,
            "{name}: floods still nearly round ({median:.2})"
        );
    }
}

/// The quick search for how long a small crater lasts gives the 50 halvings' own answer, to the last bit.
#[test]
fn the_quick_halving_changes_no_bit() {
    let mut asked = 0;
    for k in 1..400 {
        let span = if k % 3 == 0 { 40.0 * k as f64 } else { 4300.0 };
        // Creep as it goes: steady, with a rain that was far heavier early on.
        let goal = 0.0137 * (k * k * k) as f64 * 0.1;
        let f = |x: f64| 2.0 * x + 1e-9 * (sse_core::math::exp(7e-3 * x) - 1.0);
        if f(span) <= goal {
            continue;
        }
        let (mut lo, mut hi) = (0.0, span);
        for _ in 0..50 {
            let mid = 0.5 * (lo + hi);
            if f(mid) > goal {
                hi = mid;
            } else {
                lo = mid;
            }
        }
        let n = std::cell::Cell::new(0);
        let quick = halved_to(span, f(span), goal, 4.5e-7, |x| {
            n.set(n.get() + 1);
            f(x)
        });
        assert_eq!(quick.to_bits(), lo.to_bits(), "goal {goal}");
        asked = asked.max(n.get());
    }
    assert!(asked < 36, "{asked} asks");
}

/// A crater's apron runs out to level ground where the crater ends. Red with a bare bell, which stops 10 m up on a rim of
/// 750 m and draws a thin ring round every large crater.
#[test]
fn a_craters_apron_ends_without_a_step() {
    let reach = crate::profiles::CRATER_REACH;
    let at = |r: f64| crate::profiles::crater(r, 2500.0, 750.0, 0.0, 0);
    assert_eq!(at(1.0), 750.0);
    assert!(at(reach - 1e-6) < 0.001, "{} m", at(reach - 1e-6));
    // Nor a kink: the last hundredth of a radius rises under 10 cm.
    assert!(at(reach - 0.01) < 0.1, "{} m", at(reach - 0.01));
    let falls = (0..1200).all(|k| at(1.0 + k as f64 * 0.001) > at(1.001 + k as f64 * 0.001));
    assert!(falls, "the apron rises again somewhere");
}

/// L7h: a crater's outer slope falls away as real ones do: the middle of 17 lunar craters 18 to 132 km across (Copernicus,
/// Tycho, Euler and others) on LOLA's 118 m map, share of the rim's height left every tenth of a radius from the rim.
/// Checked against them, not fitted to them. Red with the bell drawn before (0.19).
#[test]
fn a_craters_outer_slope_falls_as_real_ones_do() {
    const REAL: [f64; 13] = [
        1.0, 0.77, 0.59, 0.44, 0.29, 0.19, 0.14, 0.09, 0.07, 0.05, 0.04, 0.02, 0.01,
    ];
    let ours = |k: usize| crate::profiles::crater(1.0 + 0.1 * k as f64, 2500.0, 1.0, 0.0, 0);
    let miss: f64 = (0..13)
        .map(|k| (ours(k) - REAL[k]) * (ours(k) - REAL[k]))
        .sum::<f64>()
        / 13.0;
    let miss = sse_core::math::sqrt(miss);
    assert!(miss < 0.08, "usual miss {miss:.3} of the rim's height");
    assert!(ours(5) < 0.3, "{} left half a radius out", ours(5));
}

/// The outer slope keeps within the curvature `crater_curvature_err` allows for, so tiles of two sizes agree.
#[test]
fn a_craters_crest_is_no_sharper_than_its_allowance() {
    let (depth, rim) = (0.196, 0.036);
    let at = |r: f64| crate::profiles::crater(r, depth, rim, 0.0, 0);
    let e = 1e-3;
    let most = (0..1300)
        .map(|k| 0.95 + 0.001 * k as f64)
        .map(|r| ((at(r + e) - 2.0 * at(r) + at(r - e)) / (e * e)).abs())
        .fold(0.0, f64::max);
    assert!(most <= 8.0 * (depth + rim) * 1.001, "{most}");
}
