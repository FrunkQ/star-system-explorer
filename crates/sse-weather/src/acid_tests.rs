//! VC1: the dry adiabat by the air's own heat capacity, and Venus's acid cloud where it
//! saturates.
use crate::circulation;
use crate::scenario::{block, fixture};
use crate::*;
use sse_climate::air_heat;
use sse_surface::atlas::TileKey;

#[test]
fn each_air_cools_at_its_own_rate() {
    let b = block();
    let cs = &b.settings.climate;
    // Dry adiabats, K/km: Venus's carbon dioxide near the ground about 7.7 (Seiff et al.
    // 1985 measure 7.7 to 8 below 30 km); Earth 9.8; Titan 1.3. Two-atom air for Venus
    // would give 13.
    let lapse = |w: &str| {
        let c = fixture(w);
        air_heat::dry_lapse(cs, &c, c.t_surface_k) * 1000.0
    };
    let v = lapse("Venus");
    assert!((7.3..8.3).contains(&v), "Venus {v}");
    let e = lapse("Earth");
    assert!((9.6..9.9).contains(&e), "Earth {e}");
    let t = lapse("Titan");
    assert!((1.2..1.4).contains(&t), "Titan {t}");
}

#[test]
fn venus_makes_its_acid_and_it_condenses_high() {
    let b = block();
    let s = &b.settings;
    let c = fixture("Venus");
    // The chemistry turns all of the scarcer of SO2 and H2O into acid vapour.
    let want = c.gases["so2"].min(c.gases["h2o"]);
    assert_eq!(circulation::made_share(s, &c, "sulphuric acid"), want);
    assert_eq!(
        circulation::made_share(s, &fixture("Earth"), "sulphuric acid"),
        0.0
    );
    // The acid saturates first going up: the cloud is acid, between 40 and 50 km (the
    // real base is near 48 km). Water would only saturate above it (before VC1 the
    // two-atom adiabat put a water cloud at 38 km and no acid at all).
    let cond = circulation::condensation(s, &c).expect("Venus has cloud");
    assert_eq!(cond.substance, "sulphuric acid");
    assert!((40.0e3..50.0e3).contains(&cond.base_m), "{}", cond.base_m);
    let water = s
        .climate
        .substances
        .iter()
        .find(|x| x.gas == "h2o")
        .unwrap();
    let w = circulation::base_of(s, &c, water).unwrap_or(f64::MAX);
    assert!(w > cond.base_m + 5.0e3, "water at {w}");
    // The deck is drawn from there up to where the air stops convecting.
    let key = TileKey::new(0, 0, 0, 0).unwrap();
    let f = b.field(&c, Date { day: 0.0 }, key, 2, &[]);
    let deck = f.cells[0]
        .layers
        .iter()
        .find(|l| l.cloud_type == "deck")
        .expect("a deck");
    assert_eq!(deck.condensate, "sulphuric acid");
    assert_eq!(deck.base_m, cond.base_m);
    assert!(
        deck.top_m > deck.base_m + 10.0e3 && deck.top_m < 75.0e3,
        "{}",
        deck.top_m
    );
}
