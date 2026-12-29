//! L7f: the generated craters finer than a real world's map leave its ground as rough as the real ground.
use crate::atlas::{face_of, Atlas, TileKey};
use crate::detail::Level;
use crate::scenario::{fixtures, settings};
use crate::survey::*;
use sse_core::draw::Seed;
use sse_core::math as m;

fn survey(world: &str) -> Survey {
    let s = settings();
    let b = fixtures()
        .into_iter()
        .find(|f| f.body.label.to_lowercase() == world)
        .unwrap()
        .body;
    let mw = crate::measured::load(world).unwrap();
    let seed = Seed::from_text("crater-ground");
    let opts = SurveyOptions::default();
    ground_measured(&s, Level::Orbit, &b, &seed, b.age_gyr, &opts, Some(mw)).unwrap()
}

/// The median over a tile's `k` x `k` windows of the ground's root mean square height about its best plane, metres.
fn rough(a: &Atlas, lat: f64, lon: f64, level: u8, k: usize) -> f64 {
    let (f, u, v) = face_of(sse_core::sphere::from_lat_lon(lat, lon));
    let n = (1u64 << level) as f64;
    let at = |x: f64| ((x + 1.0) * 0.5 * n) as u32;
    let key = TileKey::new(f, level, at(u), at(v)).unwrap();
    let t = a.tile(key, crate::SurveyState::Surveyed).unwrap();
    let s = t.samples as usize;
    let mid = (k as f64 - 1.0) / 2.0;
    let mut all = vec![];
    for by in 0..s / k {
        for bx in 0..s / k {
            let (mut n, mut h1, mut hx, mut hy, mut hh, mut xx) = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
            for j in 0..k {
                for i in 0..k {
                    let h = t.elevation_dm[(by * k + j) * s + bx * k + i] as f64 / 10.0;
                    let (x, y) = (i as f64 - mid, j as f64 - mid);
                    n += 1.0;
                    h1 += h;
                    hx += h * x;
                    hy += h * y;
                    hh += h * h;
                    xx += x * x;
                }
            }
            all.push((hh - h1 * h1 / n - (hx * hx + hy * hy) / xx).max(0.0) / n);
        }
    }
    all.sort_by(f64::total_cmp);
    m::sqrt(all[all.len() / 2])
}

/// Geometric mean of generated over real roughness at places (latitude, longitude, real roughness in metres).
fn against_real(world: &str, level: u8, k: usize, places: &[(f64, f64, f64)]) -> f64 {
    let sv = survey(world);
    let mut sum = 0.0;
    for (la, lo, real) in places {
        let r = rough(&sv.atlas, *la, *lo, level, k);
        eprintln!("{world} {la} {lo}: {r:.1} m, real {real} m");
        sum += m::ln(r / real);
    }
    m::exp(sum / places.len() as f64)
}

/// The Moon's highlands over 5.3 km, against LOLA at 118 m. Red at 1.67 with old craters worn at today's impact rate.
#[test]
fn old_highlands_are_as_rough_as_the_real_moon() {
    let r = against_real(
        "moon",
        6,
        32,
        &[
            (-20.63, -125.69, 94.0),
            (-21.82, 30.8, 77.0),
            (-22.52, 113.81, 73.0),
            (-30.78, 26.79, 70.0),
            (-45.36, -137.59, 59.0),
            (-59.35, -147.34, 73.0),
            (-61.74, -105.85, 63.0),
            (-62.13, 2.68, 68.0),
            (-9.42, 92.57, 73.0),
            (14.77, 161.18, 77.0),
            (17.57, -153.92, 45.0),
            (2.89, 135.05, 58.0),
        ],
    );
    assert!((0.7..1.35).contains(&r), "{r:.2} times the real Moon");
}

/// Every generated crater of size band `k` whose centre lies on the Moon's smoothest dated lava, and whether it is drawn.
fn on_maria(sv: &Survey, k: u32) -> Vec<(crate::impacts::Crater, bool)> {
    let (a, mw) = (&sv.atlas, sv.atlas.measured().unwrap());
    let (field, listed) = (a.crater_field().unwrap(), a.features().unwrap().listed_d_km);
    let n = field.band_cells(field.band(listed, k).1);
    let mut out = vec![];
    for face in 0..6 {
        for (i, j) in (0..n).flat_map(|i| (0..n).map(move |j| (i, j))) {
            for c in field.cell_craters(listed, k, face, i, j) {
                if mw.lava_plains_at(c.dir).is_some() && mw.crater_share(c.dir) < 0.15 {
                    let kept = a.keeps_crater(&c);
                    out.push((c, kept));
                }
            }
        }
    }
    out
}

/// A mare keeps the craters made since its lava, and none from before it. Red with one share thinning craters of every
/// size and date alike.
#[test]
fn a_mare_holds_no_crater_older_than_its_lava() {
    let all = on_maria(&survey("moon"), 3);
    let kept: Vec<_> = all.iter().filter(|(_, kept)| *kept).collect();
    let old = kept.iter().filter(|(c, _)| c.formed_myr < 1000.0).count();
    eprintln!(
        "{} of {} kept, {old} older than the lava",
        kept.len(),
        all.len()
    );
    assert!(kept.len() > 20, "{} of {}", kept.len(), all.len());
    assert_eq!(old, 0);
}

/// The Moon's map has a sample every 5.3 km, so a crater 11 km across on a smooth mare would show in it. Red when the
/// lava's date alone chooses the craters there.
#[test]
fn no_crater_the_map_would_show_stands_on_a_mare() {
    let all = on_maria(&survey("moon"), 2);
    let big: Vec<_> = all.iter().filter(|(c, _)| c.d_km >= 11.0).collect();
    let kept = big.iter().filter(|(_, kept)| *kept).count();
    eprintln!("{kept} of {} kept", big.len());
    assert!(big.len() > 500, "{}", big.len());
    assert!(kept * 100 < big.len(), "{kept} of {}", big.len());
}

/// The Moon's maria over 1.3 km, against LOLA at 118 m. Red at 0.2 with a fill that follows the map's slope, which says
/// nothing of the small craters lava gathers.
#[test]
fn maria_are_as_rough_as_the_real_moon() {
    let r = against_real(
        "moon",
        6,
        8,
        &[
            (-24.0, -39.0, 1.14),
            (-5.0, 51.0, 2.37),
            (8.0, 32.0, 1.45),
            (15.0, -55.0, 2.41),
            (17.0, 59.0, 1.11),
            (27.0, 19.0, 1.16),
            (35.0, -15.0, 1.52),
        ],
    );
    assert!((0.5..1.6).contains(&r), "{r:.2} times the real Moon");
}

/// How creased the ground between the generated craters is: the mean fourth power of its bend from sample to sample over
/// the square of its mean square (3 for smooth random ground).
fn creased(a: &Atlas, lat: f64, lon: f64) -> f64 {
    let (f, u0, v0) = face_of(sse_core::sphere::from_lat_lon(lat, lon));
    let n = 128.0;
    let at = |x: f64| ((x + 1.0) * 0.5 * n) as u32;
    let key = TileKey::new(f, 7, at(u0), at(v0)).unwrap();
    let octaves = a.tile(key, crate::SurveyState::Surveyed).unwrap().octaves;
    // An eighth of the tile's own spacing, so its finest wave is smooth from sample to sample.
    let step = 2.0 / (n * 256.0 * 8.0);
    let (mut two, mut four, mut n) = (0.0, 0.0, 0.0);
    for j in 0..64 {
        let row: Vec<f64> = (0..256)
            .map(|i| {
                let d = crate::atlas::direction(f, u0 + i as f64 * step, v0 + j as f64 * step);
                a.height(d, octaves).0
            })
            .collect();
        for w in row.windows(3) {
            let bend = w[0] - 2.0 * w[1] + w[2];
            two += bend * bend;
            four += bend * bend * bend * bend;
            n += 1.0;
        }
    }
    four * n / (two * two)
}

/// Folded noise is how the fill draws what water carves. No water ran on the Moon, so its highlands have none of its
/// square creases.
#[test]
fn dry_ground_is_not_folded_into_crests() {
    let sv = survey("moon");
    for (la, lo) in [(-9.42, 92.57), (-61.74, -105.85), (14.77, 161.18)] {
        let c = creased(&sv.atlas, la, lo);
        eprintln!("moon {la} {lo}: {c:.1}");
        assert!(c < 9.0, "{c:.1} at {la} {lo}");
    }
}

/// The fill goes by what happened to the world: impacts where nothing has wiped them away, water where it ran.
#[test]
fn a_worlds_history_chooses_its_fill() {
    let of = |world: &str| {
        let sv = survey(world);
        let f = sv.atlas.crater_field().unwrap();
        (f.wet_share(), f.pitted_share(1.0))
    };
    for w in ["earth", "moon", "mercury", "mars", "venus"] {
        eprintln!("{w} {:?}", of(w));
    }
    assert_eq!(of("earth"), (1.0, 0.0));
    assert_eq!(of("moon"), (0.0, 1.0));
    assert_eq!(of("venus"), (0.0, 0.0));
}
