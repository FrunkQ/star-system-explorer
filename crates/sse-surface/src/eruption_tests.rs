use super::*;
use crate::scenario::{fixtures, settings};

fn world(name: &str) -> (crate::Body, crate::SurfaceEnvelope) {
    let b = (fixtures().into_iter().map(|f| f.body))
        .find(|b| b.label == name)
        .unwrap();
    let e = crate::envelope(&settings(), &b);
    (b, e)
}

#[test]
fn a_sea_s_jets_share_out_its_one_plume() {
    let (b, e) = world("Enceladus");
    let seed = sse_core::draw::Seed::from_text("plumes-test");
    let (p, w) = crate::plumes::worked(&b, &e, &seed).unwrap();
    let jets = sea_jets(&p, &w, 7);
    let gas: f64 = jets.iter().map(|j| j.source.gas_kg_s).sum();
    assert!((gas / p.vapour_kg_s - 1.0).abs() < 1e-9);
    // Cassini: 25 to 166 tonnes of ice aloft (Gao et al. 2015; Ingersoll and
    // Ewald 2011), leaving at 110 to 150 m/s.
    let dust: f64 = jets.iter().map(|j| j.plume.dust_kg).sum();
    assert!((2.5e4..1.7e5).contains(&dust), "{dust} kg");
    assert!((110.0..150.0).contains(&w.plume.dust_m_s), "{w:?}");
    // All within 25 degrees of its pole, as the four cracks are.
    for j in &jets {
        assert!(j.dir[2] * p.pole as f64 > 0.9, "{:?}", j.dir);
        let n: f64 = j.dir.iter().map(|x| x * x).sum();
        assert!((n - 1.0).abs() < 1e-9);
    }
}
