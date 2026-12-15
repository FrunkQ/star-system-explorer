//! GP3: the Gaia black hole scoreboard, a logged row and never a gate
//! (Alex, 10 Dec 2026: unmet observed-population checks may become logged
//! scoreboard rows; 13 Dec: yes to this one).
//!
//! The galaxy fill's black hole systems round the Sun (written by
//! sse-cosmos's `black_hole_partners_probe` with `SSE_PROBE_OUT`) are aged
//! through their history by the pair stepper, with the base-time pack's
//! settings, and counted as Gaia would see them: a black hole on a wide,
//! detached orbit round a star still burning hydrogen. Gaia DR4 (El-Badry
//! et al. 2026, arXiv 2612.11142 and its companions) finds 26 such dormant
//! black holes over a few kiloparsecs, the nearest (Gaia BH1) at 480 pc, so
//! the count within 100 pc should be well under one.
//!
//! Run: `SSE_PROBE_OUT=/tmp/bh.jsonl cargo test --release -p sse-cosmos
//! black_hole_partners_probe -- --ignored --nocapture`, then
//! `SSE_PROBE_IN=/tmp/bh.jsonl cargo test --release -p sse-time
//! gaia_black_hole_scoreboard -- --ignored --nocapture`.

use crate::pair::{age_node, Node};
use sse_core::Seed;
use std::collections::BTreeMap;

#[test]
#[ignore]
fn gaia_black_hole_scoreboard() {
    let Ok(path) = std::env::var("SSE_PROBE_IN") else {
        println!("set SSE_PROBE_IN to the probe's file");
        return;
    };
    let text = std::fs::read_to_string(path).expect("probe file");
    let time = crate::scenario::settings();
    let mut tally = BTreeMap::<&str, usize>::new();
    let mut failed = BTreeMap::<String, usize>::new();
    for (k, l) in text.lines().filter(|l| !l.trim().is_empty()).enumerate() {
        let v: serde_json::Value = serde_json::from_str(l).expect("a probe line");
        let n = |x: &serde_json::Value, key: &str| x[key].as_f64().expect("a number");
        let mut comps: Vec<&serde_json::Value> =
            v["companions"].as_array().into_iter().flatten().collect();
        comps.sort_by(|a, b| n(a, "a_au").total_cmp(&n(b, "a_au")));
        let mut node = Node::Star {
            address: format!("u:gaia/sys:{k}/star:0"),
            mass_msun: n(&v, "mass_msun"),
        };
        for (j, c) in comps.iter().enumerate() {
            node = Node::Pair {
                a: Box::new(node),
                b: Box::new(Node::Star {
                    address: format!("u:gaia/sys:{k}/star:{}", j + 1),
                    mass_msun: n(c, "mass_msun"),
                }),
                separation_au: n(c, "a_au"),
                eccentricity: n(c, "e"),
            };
        }
        *tally.entry("systems").or_default() += 1;
        if comps.is_empty() {
            *tally.entry("born alone").or_default() += 1;
            continue;
        }
        let z = sse_formation::hurley::Z_SUN * sse_core::math::pow(10.0, n(&v, "feh"));
        let line = match age_node(
            &node,
            z,
            n(&v, "age_myr"),
            &[],
            &time.star,
            &time.pair_rules,
            &time.pair_settings(),
            &Seed::from_text(&format!("gaia-scoreboard/{k}")),
        ) {
            Ok(l) => l,
            Err(e) => {
                // Grouped by reason, the numbers left out.
                let why: String = e
                    .chars()
                    .filter(|c| !c.is_ascii_digit() && *c != '.')
                    .take(70)
                    .collect();
                *failed.entry(why).or_default() += 1;
                continue;
            }
        };
        // The innermost pair holds the black hole's nearest partner.
        let mut inner = &line;
        while let Some(l) = inner.inner.first() {
            inner = l;
        }
        let Some(last) = inner.rows.last() else {
            continue;
        };
        let Some(b) = &last.b else {
            *tally.entry("merged").or_default() += 1;
            continue;
        };
        if last.apart {
            *tally.entry("set loose").or_default() += 1;
            continue;
        }
        let (hole, other) = if last.a.phase == "black hole" {
            (&last.a, b)
        } else if b.phase == "black hole" {
            (b, &last.a)
        } else {
            *tally.entry("no black hole after all").or_default() += 1;
            continue;
        };
        let _ = hole;
        let key = match other.phase.as_str() {
            "main sequence"
                if (0.5..10.0).contains(&last.separation_au) && other.lobe_fill < 1.0 =>
            {
                "Gaia-like: hydrogen-burning partner at 0.5 to 10 au, detached"
            }
            "main sequence" => "hydrogen-burning partner, other orbit",
            p if p.contains("giant") => "giant partner",
            "white dwarf" => "white dwarf partner",
            "neutron star" => "neutron star partner",
            "black hole" => "black hole partner",
            _ => "other partner",
        };
        *tally.entry(key).or_default() += 1;
    }
    println!(
        "Gaia black hole scoreboard (aged pairs): {tally:?}; not aged (stepper refused): {failed:?}"
    );
    println!("Gaia DR4: 26 dormant black holes over a few kpc, nearest 480 pc; expected within 100 pc: well under one");
}
