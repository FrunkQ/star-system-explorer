//! Groundworks: dated, changed in place, taken away, and what a player is
//! told of one the game master passes off as natural.

use super::groundworks::*;
use super::*;

fn t(y: i64) -> UniverseTime {
    UniverseTime::years(y)
}
fn world() -> Address {
    "u:demo/sys:sol/body:mars".parse().unwrap()
}
fn pit() -> GroundworkDraft {
    GroundworkDraft {
        world: world(),
        id: "pit".into(),
        shape: GroundShape {
            line: vec![[18.65, -133.8]],
            half_width_m: 40.0,
            side_m: 20.0,
            change: Change::ByM(-12.0),
            only: None,
            freeboard_m: None,
            spots: false,
            sweeps: None,
            under: None,
            ruts_m: None,
        },
        name: "The old quarry".into(),
        made_by: "the colony".into(),
        kind: "mine pit".into(),
        made_for: MadeFor::Kept,
        natural: None,
        writer: "gm".into(),
        reason: Some("the party will fall in".into()),
        source: None,
        withdraw: false,
    }
}
fn set(ch: &mut Chronicle, d: &GroundworkDraft, y: i64) -> Result<(), RecordError> {
    set_groundwork(ch, d, t(y), &Publisher::new("gm", "record", "1")).map(|_| ())
}
fn at(ch: &Chronicle, y: i64, who: &str) -> Vec<GroundworkRecord> {
    groundworks_at(ch.events(), t(y), &world(), who, &BTreeSet::new())
}

#[test]
fn a_groundwork_is_dated_changed_in_its_place_and_taken_away() {
    let mut ch = Chronicle::new();
    set(&mut ch, &pit(), 10).unwrap();
    let mut bank = pit();
    bank.id = "bank".into();
    bank.shape.change = Change::ToM(vec![5.0]);
    set(&mut ch, &bank, 20).unwrap();
    let mut deeper = pit();
    deeper.shape.change = Change::ByM(-30.0);
    set(&mut ch, &deeper, 30).unwrap();

    assert!(at(&ch, 9, "gm").is_empty(), "not before it was dug");
    assert_eq!(at(&ch, 11, "gm")[0].shape, pit().shape);
    let now = at(&ch, 31, "gm");
    let ids: Vec<&str> = now.iter().map(|g| g.id.as_str()).collect();
    assert_eq!(ids, ["pit", "bank"], "a changed one keeps its place");
    assert_eq!(now[0].shape.change, Change::ByM(-30.0));
    assert_eq!(now[1].shape, bank.shape);

    let gone = GroundworkDraft {
        withdraw: true,
        ..pit()
    };
    set(&mut ch, &gone, 40).unwrap();
    assert_eq!(at(&ch, 41, "gm").len(), 1);
    assert_eq!(
        at(&ch, 31, "gm").len(),
        2,
        "still there on the earlier date"
    );
    // Put back, it lies where it did.
    set(&mut ch, &pit(), 50).unwrap();
    assert_eq!(at(&ch, 51, "gm")[0].id, "pit");
    assert_eq!(history(ch.events(), t(60)).len(), 4);
}

#[test]
fn players_are_told_it_is_artificial_unless_the_gm_says_natural() {
    let mut ch = Chronicle::new();
    set(&mut ch, &pit(), 10).unwrap();
    let told = &at(&ch, 11, "seat:ana")[0];
    assert!(told.artificial);
    assert_eq!(told.made_by, "the colony");
    assert_eq!(told.reason, None, "the reason is the game master's");

    let mut sly = pit();
    sly.natural = Some("Devil's Bowl".into());
    set(&mut ch, &sly, 20).unwrap();
    let told = &at(&ch, 21, "seat:ana")[0];
    assert_eq!(told.shape, pit().shape, "the ground itself is no secret");
    assert_eq!(told.name, "Devil's Bowl");
    assert!(!told.artificial);
    let said = serde_json::to_string(told).unwrap();
    for secret in ["pit", "quarry", "colony", "natural", "party", "gm", "since"] {
        assert!(!said.contains(secret), "{secret} in {said}");
    }
    let gm = &at(&ch, 21, "gm")[0];
    assert!(gm.artificial);
    assert_eq!(gm.made_by, "the colony");
    assert_eq!(gm.kind, "mine pit");
    assert_eq!(gm.natural.as_deref(), Some("Devil's Bowl"));
}

#[test]
fn numbers_out_of_reach_are_refused_with_the_reason() {
    let mut ch = Chronicle::new();
    let mut try_with = |f: &dyn Fn(&mut GroundShape)| {
        let mut d = pit();
        f(&mut d.shape);
        set(&mut ch, &d, 1).unwrap_err().to_string()
    };
    assert!(try_with(&|s| s.line.clear()).contains("points"));
    assert!(try_with(&|s| s.line[0][0] = 91.0).contains("lat_deg"));
    assert!(try_with(&|s| s.half_width_m = f64::NAN).contains("half_width_m"));
    assert!(try_with(&|s| {
        s.half_width_m = 0.0;
        s.side_m = 0.0;
    })
    .contains("width"));
    assert!(try_with(&|s| s.change = Change::ByM(0.0)).contains("by_m"));
    assert!(try_with(&|s| s.change = Change::ToM(vec![1.0, 2.0])).contains("to_m"));
    assert!(try_with(&|s| s.only = Some(Only::Dig)).contains("only"));
}

#[test]
fn a_hollow_under_the_ground_is_kept_and_checked() {
    let mut ch = Chronicle::new();
    let mut d = pit();
    d.shape = GroundShape {
        line: vec![[18.65, -133.8], [18.66, -133.8]],
        half_width_m: 3.0,
        side_m: 0.0,
        change: Change::ToM(vec![100.0, 96.0]),
        only: Some(Only::Dig),
        freeboard_m: None,
        spots: false,
        sweeps: None,
        under: Some(Under {
            high_m: 4.0,
            open: false,
        }),
        ruts_m: None,
    };
    set(&mut ch, &d, 10).unwrap();
    assert_eq!(at(&ch, 11, "gm")[0].shape, d.shape);
    let bad = |f: &dyn Fn(&mut GroundShape)| {
        let mut s = d.shape.clone();
        f(&mut s);
        assert!(check(&s).is_err(), "{s:?}");
    };
    bad(&|s| s.under.as_mut().unwrap().high_m = 0.0);
    bad(&|s| s.under.as_mut().unwrap().open = true);
    bad(&|s| s.only = None);
    bad(&|s| s.side_m = 5.0);
    bad(&|s| s.change = Change::ByM(-4.0));
    // A shaft is one point, open all the way up.
    let mut shaft = d.shape.clone();
    shaft.line.truncate(1);
    shaft.change = Change::ToM(vec![96.0]);
    shaft.under.as_mut().unwrap().open = true;
    assert_eq!(check(&shaft), Ok(()));
}

#[test]
fn what_a_work_was_made_for_is_the_game_masters_alone_and_stays_until_it_is_cleared() {
    let mine: Address = "u:demo/sys:sol/body:mars/construct:@mine".parse().unwrap();
    let hidden = BTreeSet::from([mine.clone()]);
    let mut ch = Chronicle::new();
    let mut dug = pit();
    dug.made_for = MadeFor::Thing(mine.clone());
    set(&mut ch, &dug, 10).unwrap();
    let mut hollow = pit();
    hollow.id = "hollow".into();
    hollow.natural = Some("The Hollow".into());
    set(&mut ch, &hollow, 11).unwrap();
    // Changed with nothing said of what it is for: it keeps it.
    let mut deeper = pit();
    deeper.shape.change = Change::ByM(-30.0);
    set(&mut ch, &deeper, 20).unwrap();
    assert_eq!(at(&ch, 21, "gm")[0].made_for, Some(mine));
    assert_eq!(at(&ch, 21, "everyone")[0].made_for, None);

    let told = |ch: &Chronicle, y| groundworks_at(ch.events(), t(y), &world(), "everyone", &hidden);
    let left = told(&ch, 21);
    assert_eq!(left.len(), 1, "the hidden mine's pit is not among them");
    assert_eq!(
        left[0].id, "1",
        "nor does a number tell that one was left out"
    );

    // Taken away and put back, it is still the mine's.
    let gone = GroundworkDraft {
        withdraw: true,
        ..pit()
    };
    set(&mut ch, &gone, 30).unwrap();
    set(&mut ch, &pit(), 40).unwrap();
    assert_eq!(told(&ch, 41).len(), 1);

    let mut open = pit();
    open.made_for = MadeFor::Nothing;
    set(&mut ch, &open, 50).unwrap();
    assert_eq!(told(&ch, 51).len(), 2);
}

#[test]
fn tracks_are_a_line_with_a_gap_between_its_ruts() {
    let mut d = pit();
    d.shape = GroundShape {
        line: vec![[1.0, 2.0], [1.001, 2.0]],
        half_width_m: 0.1,
        side_m: 0.05,
        change: Change::ByM(-0.02),
        ruts_m: Some(1.83),
        ..d.shape
    };
    let mut ch = Chronicle::new();
    set(&mut ch, &d, 1).unwrap();
    assert_eq!(at(&ch, 2, "gm")[0].shape, d.shape, "read back as written");
    let bad = |f: &dyn Fn(&mut GroundShape)| {
        let mut s = d.shape.clone();
        f(&mut s);
        check(&s).unwrap_err()
    };
    bad(&|s| s.line.truncate(1));
    bad(&|s| s.spots = true);
    bad(&|s| s.change = Change::ByM(0.02));
    bad(&|s| s.change = Change::ToM(vec![3.0]));
    bad(&|s| s.ruts_m = Some(0.1));
    bad(&|s| s.ruts_m = Some(f64::NAN));
}
