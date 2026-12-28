use super::*;
use std::cell::Cell;

#[test]
fn asking_by_name_finds_exactly_the_blocks_in_force() {
    let p = shipped();
    let mut n = 0;
    for (id, atom) in p.blocks().iter() {
        let found = p.find(id).unwrap_or_else(|| panic!("{id} is not found"));
        assert!(Arc::ptr_eq(&found, atom), "{id} is another block");
        n += 1;
    }
    assert!(n > 600, "only {n} blocks looked for");
    for no in [
        "",
        "sse",
        "sse.climate.easterly_shar",
        "sse.climate.easterly_sharf",
    ] {
        assert!(p.find(no).is_none(), "{no:?} is no block");
    }
}

#[test]
fn a_kept_constant_is_the_sheets_own_and_an_edited_sheet_gives_its_own() {
    let sheet = Reference::base();
    for id in ["M_sun", "G", "R_gas", "sigma_SB", "no_such_constant"] {
        for _ in 0..2 {
            assert_eq!(constant_or_base(id), sheet.constant(id), "{id}");
        }
    }
    let mut other = Reference::base();
    let row = other.tables.get_mut("constants").expect("constants");
    let sun = row.get_mut("M_sun").expect("M_sun");
    sun.insert("derived_from".into(), serde_json::json!("3e30"));
    let want = other.constant("M_sun").expect("the edited Sun");
    let p = Arc::new(Physics::bare(Arc::new(other)));
    let _in = Scope::new(&p);
    assert_eq!(constant_or_base("M_sun"), Some(want));
    assert_ne!(Some(want), sheet.constant("M_sun"));
}

#[test]
fn an_answer_is_worked_out_once_for_each_thing_given_and_again_under_new_physics() {
    let made = Cell::new(0);
    let ask = |x: u32| {
        *memo_for("quick_tests.double", &x, || {
            made.set(made.get() + 1);
            2 * x
        })
    };
    let p = Arc::new(Physics::bare(Arc::new(Reference::base())));
    {
        let _in = Scope::new(&p);
        assert_eq!((ask(3), ask(4), ask(3), ask(4)), (6, 8, 6, 8));
        assert_eq!(made.get(), 2);
        // Far more things than are kept: still the right answers.
        assert!((0..500).all(|x| ask(x) == 2 * x));
    }
    let before = made.get();
    let q = Arc::new(Physics::bare(Arc::new(Reference::base())));
    let _in = Scope::new(&q);
    assert_eq!(ask(3), 6);
    assert_eq!(made.get(), before + 1, "new physics works it out again");
}
