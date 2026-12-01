use super::*;

#[test]
fn a_world_without_plumes_or_siblings_gets_no_fresh_ice() {
    // A dry rock: no water, no plumes, no ring.
    let all = crate::scenario::fixtures();
    let s = crate::scenario::settings();
    let b = all
        .iter()
        .map(|f| f.body.clone())
        .find(|b| b.water_fraction <= 0.0 && !b.deep_envelope)
        .expect("a dry fixture");
    let e = crate::envelope(&s, &b);
    let seed = Seed::from_text("fresh-ice");
    assert!(fresh_ice(&[(&b, &e)], 0, &seed).is_none());
}
