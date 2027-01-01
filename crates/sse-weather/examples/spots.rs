//! A giant's storms on many dates, by kind: `cargo run --release -p sse-weather --example spots [conditions.json]`.
use sse_weather::giants::{base_settings, fixtures, giant_systems};
use sse_weather::Date;
use std::collections::BTreeMap;

fn main() {
    let gs = base_settings();
    let worlds: Vec<sse_weather::Conditions> = match std::env::args().nth(1) {
        Some(f) => vec![serde_json::from_str(&std::fs::read_to_string(f).unwrap()).unwrap()],
        None => fixtures().into_iter().map(|f| f.conditions).collect(),
    };
    for c in worlds {
        // Mean number alive, by kind and east-west length.
        let edges = [1000.0, 2000.0, 4000.0, 7000.0, 10000.0, 14000.0, 1e9];
        let mut n: BTreeMap<String, [f64; 7]> = BTreeMap::new();
        let dates = 200;
        for i in 0..dates {
            let day = 400.0 * 365.25 * i as f64;
            for s in giant_systems(&gs, &c, Date { day }) {
                let long = s.size_km * s.aspect.max(1.0).sqrt();
                let k = edges.iter().position(|e| long < *e).unwrap();
                n.entry(s.kind.clone()).or_default()[k] += 1.0 / dates as f64;
            }
        }
        for day in [376_600.0_f64, 376_614.0] {
            for s in giant_systems(&gs, &c, Date { day })
                .iter()
                .filter(|s| s.kind == "oval")
            {
                println!(
                    "  day {day}: {:.0} by {:.0} km at {:.1}",
                    s.size_km * s.aspect.sqrt(),
                    s.size_km / s.aspect.sqrt(),
                    s.lat_deg
                );
            }
        }
        let l = sse_weather::giants::layout(&gs, &c);
        let outs = (0..4000)
            .flat_map(|k| {
                giant_systems(
                    &gs,
                    &c,
                    Date {
                        day: 100.0 * k as f64,
                    },
                )
            })
            .filter(|s| s.kind == "outbreak")
            .map(|s| (s.id, s.size_km as i64))
            .collect::<BTreeMap<_, _>>();
        println!(
            "  {}: decks {:?} bar, {:.1} K, {:.2} W/m2, g {:.1}, Ld45 {:.0} km",
            c.label,
            l.decks
                .iter()
                .map(|d| (d.condensate.clone(), d.base_bar))
                .collect::<Vec<_>>(),
            c.t_surface_k,
            c.internal_flux_w_m2,
            c.gravity_m_s2,
            sse_weather::giants::deformation_m(&gs, &c, 45.0) / 1000.0
        );
        println!(
            "  {} outbreaks in 1,095 years: {:?}",
            outs.len(),
            outs.values().take(4).collect::<Vec<_>>()
        );
        for day in [1000.0, 20_000.0] {
            let sp = sse_weather::eddies::spots_between(&gs, &c, &l, day, day);
            let over = |w: f64| sp.iter().filter(|e| e.size_km > w).count();
            let mut lives: Vec<f64> = sp.iter().map(|e| (e.ends - e.born) / 365.25).collect();
            lives.sort_by(f64::total_cmp);
            let n = sp.len().max(1) as f64;
            println!(
                "  day {day}: {} spots, over 2,000 km {}, 4,000 {}, 6,000 {}; lives {:.2} to {:.1} years, middle {:.1}; mean wind {:.0} m/s, shape {:.2}",
                sp.len(), over(2000.0), over(4000.0), over(6000.0), lives.first().unwrap_or(&0.0), lives.last().unwrap_or(&0.0),
                lives.get(lives.len() / 2).unwrap_or(&0.0),
                sp.iter().map(|e| e.strength).sum::<f64>() / n,
                sp.iter().map(|e| e.aspect).sum::<f64>() / n
            );
        }
        println!(
            "{}: alive by length, km: under 1000, 2000, 4000, 7000, 10000, 14000, over",
            c.label
        );
        for (k, v) in n {
            println!("  {k}: {:.1?}", v);
        }
    }
}
