//! The formation scoreboard: planets close to each kind of star, and how
//! long discs last, against what surveys see. Logged rows and never a gate.
//!
//! Lone stars only, through the whole of formation, with each world's own
//! radius at 5 billion years. The first `ENOUGH` stars of each kind count.
//!
//! Run: `cargo test --release -p sse-formation --lib formation_scoreboard
//! -- --ignored --nocapture` (a few minutes).

use crate::pipeline::{early_worlds, grown, handed_on, left_over, upheaved};
use crate::{scenario, FormationHistory, Manifest};
use sse_core::math as m;

/// Stars counted of each kind.
const ENOUGH: usize = 250;
/// Systems made while looking for them.
const LOOK: u64 = 20_000;

/// A kind of star: its name and its masses, solar.
const STARS: [(&str, f64, f64); 5] = [
    ("small red stars, 0.08 to 0.35 Suns", 0.08, 0.35),
    ("red stars, 0.35 to 0.6 Suns", 0.35, 0.6),
    ("orange stars, 0.6 to 0.85 Suns", 0.6, 0.85),
    ("Sun-like stars, 0.85 to 1.1 Suns", 0.85, 1.1),
    ("hotter stars, 1.1 to 3 Suns", 1.1, 3.0),
];

/// Planets counted: a name, radii (Earth radii) and periods (days), and what
/// surveys see of them round each kind of star, a star.
type Count = (&'static str, [f64; 2], [f64; 2], [Option<&'static str>; 5]);
const COUNTS: [Count; 3] = [
    (
        "1 to 4 Earth radii, under 200 days",
        [1.0, 4.0],
        [0.0, 200.0],
        // Dressing and Charbonneau 2015 (doi:10.1088/0004-637x/807/1/45).
        [None, Some("2.5 +- 0.2"), None, None, None],
    ),
    (
        "1 to 4 Earth radii, 20 to 200 days",
        [1.0, 4.0],
        [20.0, 200.0],
        // Silburt et al. 2015, as Dressing and Charbonneau 2015 quote it.
        [None, None, None, Some("0.46 +- 0.03"), None],
    ),
    (
        "over 1 Earth radius, under 30 days",
        [1.0, f64::INFINITY],
        [0.0, 30.0],
        // Gillis, Cloutier and Pass 2026 (doi:10.3847/1538-3881/ae5810).
        [Some("1.10 +- 0.16"), None, None, None, None],
    ),
];

/// The middle lifetime surveys give, Myr. Low-mass stars:
/// Pfalzner and Dincer 2024 (doi:10.3847/1538-4357/ad1bef). 1 to 3 Suns:
/// Pfalzner et al. 2026 (doi:10.3847/1538-4357/ae63c8).
const LIFETIMES: [Option<f64>; 5] = [Some(7.45), Some(7.45), None, Some(4.93), Some(4.93)];

#[derive(Default)]
struct Seen {
    lifetimes: Vec<f64>,
    planets: [usize; COUNTS.len()],
}

#[test]
#[ignore]
fn formation_scoreboard() {
    let env = scenario::envelope();
    let mut seen: [Seen; STARS.len()] = Default::default();
    for n in 0..LOOK {
        if seen.iter().all(|s| s.lifetimes.len() >= ENOUGH) {
            break;
        }
        let made = Manifest::new("scoreboard", scenario::system(n), env.clone());
        let Ok(h) = FormationHistory::form(made) else {
            continue;
        };
        if h.stars.len() != 1 || !h.discs.is_empty() {
            continue;
        }
        let mass = h.disc.params.host_mass;
        let Some(k) = STARS.iter().position(|s| (s.1..s.2).contains(&mass)) else {
            continue;
        };
        let s = &mut seen[k];
        if s.lifetimes.len() >= ENOUGH {
            continue;
        }
        s.lifetimes.push(h.disc.t_disperse);
        let (upheavals, _) = upheaved(&h, &grown(&h));
        let protos = handed_on(&h, &left_over(&h, &upheavals));
        for (p, w) in protos.iter().zip(early_worlds(&h, &protos)) {
            let days = 365.25 * m::sqrt(p.a_au * p.a_au * p.a_au / mass);
            for (count, c) in s.planets.iter_mut().zip(&COUNTS) {
                *count += ((c.1[0]..c.1[1]).contains(&w.radius) && (c.2[0]..c.2[1]).contains(&days))
                    as usize;
            }
        }
    }
    for (k, (s, star)) in seen.iter_mut().zip(&STARS).enumerate() {
        let n = s.lifetimes.len();
        if n == 0 {
            println!("{}: none made", star.0);
            continue;
        }
        println!("{} ({n} made)", star.0);
        s.lifetimes.sort_by(f64::total_cmp);
        let at = |share: f64| s.lifetimes[(share * n as f64) as usize];
        println!(
            "  disc lasts, Myr: {:.2} (one in ten under {:.2}, one in ten over {:.2}); seen: {}",
            at(0.5),
            at(0.1),
            at(0.9),
            LIFETIMES[k].map_or("not set".into(), |t| format!("{t:.2}")),
        );
        for (count, c) in s.planets.iter().zip(&COUNTS) {
            println!(
                "  {}: {:.2} a star; seen: {}",
                c.0,
                *count as f64 / n as f64,
                c.3[k].unwrap_or("not set")
            );
        }
    }
}
