use crate::atlas::TileKey;
use crate::scenario::{fixtures, settings};
use crate::survey::{register_of, survey_world, SurveyOptions};
use crate::SurveyState;
use sse_core::draw::Seed;

#[test]
fn every_fixture_surveys() {
    let mut s = settings();
    s.plates.cells_per_face = 16;
    s.atlas.tile_samples = 32;
    let seed = Seed::from_text("sse4-survey-tests");
    let mut ground = 0;
    for f in fixtures() {
        let b = &f.body;
        let sv = survey_world(&s, b, &seed, b.age_gyr, &SurveyOptions::default())
            .unwrap_or_else(|e| panic!("{}: {e}", b.label));
        let t = sv
            .atlas
            .tile(TileKey::new(0, 0, 0, 0).unwrap(), SurveyState::Surveyed)
            .unwrap_or_else(|e| panic!("{}: {e:?}", b.label));
        assert!(t.samples > 0, "{}", b.label);
        // The engine's row in the shared table names what really ran.
        if sv.climate.is_some() {
            let row = sse_physics::starts::engine(sse_physics::starts::SURFACE).unwrap();
            let said: Vec<&str> = row.stages.iter().map(|x| x.id).collect();
            assert_eq!(sv.stages, said, "{}", b.label);
            ground += 1;
        }
        let giant = sv.envelope.kind == "cloud-deck";
        let register = register_of(&sv, &[], &[]).map(|r| r.unwrap());
        assert_eq!(register.is_none(), giant, "{}", b.label);
        assert_eq!(sv.atlas.layers().is_none(), giant, "{}", b.label);
        eprintln!(
            "{:10} {:12} stages {} features {} band {}",
            b.label,
            sv.envelope.kind,
            sv.stages.len(),
            register.as_ref().map(|r| r.features.len()).unwrap_or(0),
            sv.aerostat.is_ok()
        );
    }
    assert!(ground > 5, "worlds with ground: {ground}");
}
