use super::*;
use serde::Serialize;
use std::cell::Cell;

#[derive(Clone, Debug, PartialEq, Serialize)]
struct Out(Vec<f64>);
weigh_by_serde!(Out);

/// A stage with some real work: the first `n` terms of a series at `x`.
struct Series;
impl Stage for Series {
    const ID: &'static str = "test.series";
    const VERSION: u32 = 1;
    type Ask<'a> = (u32, f64);
    type Out = Out;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |(n, x)| {
        Out((0..*n)
            .map(|k| sse_core::math::sin(x * k as f64) / (1.0 + k as f64))
            .collect())
    };
}

/// A stage that asks another: its record holds the inner record whole.
struct Sum;
impl Stage for Sum {
    const ID: &'static str = "test.sum";
    const VERSION: u32 = 1;
    type Ask<'a> = (u32, f64);
    type Out = Out;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out =
        |a| Out(vec![get::<Series>(a).0.iter().sum()]);
}

thread_local! {
    static SIDE_DOOR: Cell<f64> = const { Cell::new(1.0) };
}

/// A broken stage: it reads a value that is not in its record.
struct Leaky;
impl Stage for Leaky {
    const ID: &'static str = "test.leaky";
    const VERSION: u32 = 1;
    type Ask<'a> = u32;
    type Out = Out;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out =
        |n| Out(vec![*n as f64 * SIDE_DOOR.with(Cell::get)]);
}

fn ctx() -> Context {
    Context {
        stamp: "test".into(),
        physics: Key([7; 32]),
    }
}

fn asks() -> Vec<(u32, f64)> {
    (0..40u32)
        .map(|i| (5 + i % 13, 0.25 * (i % 9) as f64))
        .collect()
}

/// A small seeded shuffle (no clock, no platform random numbers).
fn shuffled<T: Clone>(v: &[T], seed: u64) -> Vec<T> {
    let mut v = v.to_vec();
    let mut s = seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1;
    for i in (1..v.len()).rev() {
        s ^= s << 13;
        s ^= s >> 7;
        s ^= s << 17;
        v.swap(i, (s % (i as u64 + 1)) as usize);
    }
    v
}

#[test]
fn outside_a_call_every_stage_is_worked_out_fresh() {
    let a = (9, 0.5);
    assert_eq!(*get::<Series>(&a), (Series::WORK)(&a));
    assert!(key::<Series>(&a).is_none());
}

#[test]
fn a_kept_answer_is_the_fresh_answer_in_any_order_under_any_pressure() {
    // Design 6 check 5: the same asks in several seeded orders, with a budget
    // so small that results are dropped all the time, give identical answers;
    // and each equals the answer with nothing kept.
    let fresh: Vec<Out> = asks().iter().map(Sum::WORK).collect();
    let one = by_serde(&fresh[0]).0;
    for (seed, budget) in [(1u64, one * 3), (2, one * 7), (3, DEFAULT_BUDGET), (4, 0)] {
        let store = Store::new(Mode::Check, budget);
        let order = shuffled(&(0..asks().len()).collect::<Vec<_>>(), seed);
        // Every ask twice, the second time (in its own call, reversed) from
        // wherever it now is.
        with(&store, ctx(), || {
            for &i in &order {
                assert_eq!(*get::<Sum>(&asks()[i]), fresh[i], "ask {i}, seed {seed}");
            }
        });
        with(&store, ctx(), || {
            for &i in order.iter().rev() {
                assert_eq!(*get::<Sum>(&asks()[i]), fresh[i], "ask {i}, seed {seed}");
            }
        });
        assert!(store.held() <= budget, "{store:?}");
        let c = store.counts();
        let s = &c["test.sum"];
        assert_eq!(s.hits + s.misses, 2 * asks().len() as u64);
        if budget == DEFAULT_BUDGET {
            // Nothing dropped: 13 x 9 distinct asks less repeats were kept once.
            assert_eq!(s.dropped, 0);
            assert!(s.hits >= asks().len() as u64, "{s:?}");
            // Checked once a call: no more than the distinct asks per call.
            assert!(s.checked > 0 && s.checked <= s.hits, "{s:?}");
        }
        if budget == 0 {
            assert_eq!(s.hits, 0, "a zero budget keeps nothing");
            assert!(store.is_empty());
        }
    }
}

#[test]
fn the_key_covers_stage_physics_stamp_and_record() {
    let a = (9u32, 0.5f64);
    let k = key_of::<Series>(&ctx(), &a);
    assert_eq!(k, key_of::<Series>(&ctx(), &a));
    assert_ne!(k, key_of::<Sum>(&ctx(), &a), "another stage");
    assert_ne!(
        k,
        key_of::<Series>(&ctx(), &(9, 0.5000000000000001)),
        "a bit of the record"
    );
    assert_ne!(k, key_of::<Series>(&ctx(), &(9, -0.0)), "-0 is not 0");
    let mut c = ctx();
    c.physics = Key([8; 32]);
    assert_ne!(k, key_of::<Series>(&c, &a), "another physics");
    let mut c = ctx();
    c.stamp = "another build".into();
    assert_ne!(k, key_of::<Series>(&c, &a), "another kernel");
    let mut edited = sse_core::constants::now();
    edited.g *= 1.0 + 1e-15;
    let other = sse_core::constants::with(edited, || key_of::<Series>(&ctx(), &a));
    assert_ne!(k, other, "other constants in force");
    // A NaN in a record is a key, not a refusal.
    let n1 = key_of::<Series>(&ctx(), &(9, f64::NAN));
    assert_eq!(n1, key_of::<Series>(&ctx(), &(9, f64::NAN)));
}

#[test]
fn the_key_tells_apart_records_that_write_alike() {
    // Lengths and tags are written, so moving a boundary is another record.
    #[derive(Serialize)]
    struct Two {
        a: String,
        b: String,
    }
    let k = |a: &str, b: &str| {
        let mut h = Hashing::new("t");
        h.value(&Two {
            a: a.into(),
            b: b.into(),
        })
        .unwrap();
        h.finish()
    };
    assert_ne!(k("ab", "c"), k("a", "bc"));
    let v = |x: &serde_json::Value| {
        let mut h = Hashing::new("t");
        h.value(x).unwrap();
        h.finish()
    };
    assert_ne!(
        v(&serde_json::json!([1, [2]])),
        v(&serde_json::json!([[1], 2]))
    );
    assert_ne!(
        v(&serde_json::json!({"a": null})),
        v(&serde_json::json!({}))
    );
    assert_ne!(v(&serde_json::json!(1)), v(&serde_json::json!(1.0)));
}

#[test]
#[should_panic(expected = "sse-kept check: stage test.leaky")]
fn check_mode_catches_a_stage_reading_outside_its_record() {
    let store = Store::new(Mode::Check, DEFAULT_BUDGET);
    with(&store, ctx(), || get::<Leaky>(&3));
    SIDE_DOOR.with(|s| s.set(2.0));
    with(&store, ctx(), || get::<Leaky>(&3));
}

#[test]
fn keep_off_keeps_nothing_and_on_keeps_once() {
    let store = Store::new(Mode::Off, DEFAULT_BUDGET);
    with(&store, ctx(), || {
        get::<Series>(&(4, 1.0));
        get::<Series>(&(4, 1.0));
    });
    assert!(store.is_empty());
    assert_eq!(store.counts()["test.series"].misses, 2);
    store.set_mode(Mode::On);
    with(&store, ctx(), || {
        let a = get::<Series>(&(4, 1.0));
        let b = get::<Series>(&(4, 1.0));
        assert!(Arc::ptr_eq(&a, &b), "the same kept result");
    });
    let c = &store.counts()["test.series"];
    assert_eq!((c.hits, c.misses, c.held), (1, 3, 1));
    assert_eq!(c.bytes as usize, store.held());
    store.set_budget(0);
    assert!(store.is_empty());
    assert_eq!(store.counts()["test.series"].dropped, 1);
}

#[test]
fn stores_nest_and_restore() {
    let outer = Store::default();
    let inner = Store::default();
    with(&outer, ctx(), || {
        get::<Series>(&(3, 0.1));
        with(&inner, ctx(), || get::<Series>(&(3, 0.2)));
        without(|| get::<Series>(&(3, 0.3)));
        get::<Series>(&(3, 0.4));
    });
    assert_eq!(outer.len(), 2);
    assert_eq!(inner.len(), 1);
    assert!(key::<Series>(&(1, 0.0)).is_none(), "nothing in force after");
}

#[test]
fn a_refusal_is_kept_like_an_answer() {
    struct Refuses;
    impl Stage for Refuses {
        const ID: &'static str = "test.refuses";
        const VERSION: u32 = 1;
        type Ask<'a> = i32;
        type Out = Result<Out, String>;
        const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |n| {
            if *n < 0 {
                Err(format!("{n} is negative"))
            } else {
                Ok(Out(vec![*n as f64]))
            }
        };
    }
    let store = Store::new(Mode::Check, DEFAULT_BUDGET);
    with(&store, ctx(), || {
        for _ in 0..2 {
            assert_eq!(*get::<Refuses>(&-1), Err("-1 is negative".to_string()));
            assert_eq!(*get::<Refuses>(&2), Ok(Out(vec![2.0])));
        }
    });
    assert_eq!(store.counts()["test.refuses"].hits, 2);
}

thread_local! {
    static ARRIVED: Cell<bool> = const { Cell::new(false) };
}

/// A stage that reads a file the shell has still to fetch the first time it is asked.
struct Waiting;
impl Stage for Waiting {
    const ID: &'static str = "test.waiting";
    const VERSION: u32 = 1;
    type Ask<'a> = u32;
    type Out = Out;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |n| {
        if ARRIVED.with(Cell::get) {
            Out(vec![*n as f64])
        } else {
            partial();
            Out(vec![])
        }
    };
}

/// An answer made while something was still to come is given but not kept: the next ask gets the whole one. Went red
/// (the empty answer was held) with `fetch` keeping it.
#[test]
fn an_answer_that_lacked_a_file_is_not_kept() {
    let store = Store::new(Mode::On, 1 << 20);
    with(&store, ctx(), || {
        assert_eq!(*get::<Waiting>(&3), Out(vec![]));
        assert!(!holds::<Waiting>(&3));
        ARRIVED.with(|a| a.set(true));
        assert_eq!(*get::<Waiting>(&3), Out(vec![3.0]));
        assert!(holds::<Waiting>(&3));
    });
}

/// A result that keeps working of its own, as an atlas does.
#[derive(Debug, Serialize)]
struct Ground(u32, #[serde(skip)] Mutex<Vec<u8>>);
impl Weigh for Ground {
    const WORKING: bool = true;
    fn bytes(&self) -> usize {
        1000
    }
    fn fingerprint(&self) -> Key {
        by_serde(self).1
    }
    fn drop_working(&self) {
        self.1.lock().unwrap().clear();
    }
}
struct Worked;
impl Stage for Worked {
    const ID: &'static str = "test.worked";
    const VERSION: u32 = 1;
    type Ask<'a> = u32;
    type Out = Ground;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |n| Ground(*n, Mutex::default());
}

#[test]
fn only_the_last_results_read_hold_on_to_their_own_working() {
    let store = Store::new(Mode::On, 1 << 20);
    let read = |n: u32| {
        with(&store, ctx(), || {
            let g = get::<Worked>(&n);
            g.1.lock().unwrap().resize(100, 1);
            g
        })
    };
    let worlds: Vec<_> = (0..10).map(read).collect();
    let warm = |v: &[Arc<Ground>]| -> Vec<u32> {
        v.iter()
            .filter(|g| !g.1.lock().unwrap().is_empty())
            .map(|g| g.0)
            .collect()
    };
    assert_eq!(warm(&worlds), [7, 8, 9]);
    // Read again, a world is among the last; the results themselves all stay.
    read(7);
    read(2);
    assert_eq!(warm(&worlds), [2, 7, 9]);
    assert_eq!(store.counts()["test.worked"].misses, 10);
}

/// An answer its asker keeps, made from one it does not.
struct Handed;
impl Stage for Handed {
    const ID: &'static str = "test.handed";
    const VERSION: u32 = 1;
    const HANDED_OVER: bool = true;
    type Ask<'a> = u32;
    type Out = Ground;
    const WORK: for<'a> fn(&Self::Ask<'a>) -> Self::Out = |n| Ground(*n, Mutex::default());
}

#[test]
fn answers_handed_over_go_before_the_working_they_came_from() {
    let store = Store::new(Mode::On, 10_000);
    with(&store, ctx(), || {
        for n in 0..4 {
            get::<Worked>(&n);
        }
        for n in 0..50 {
            get::<Handed>(&n);
        }
        for n in 0..4 {
            get::<Worked>(&n);
        }
    });
    let c = store.counts();
    assert_eq!((c["test.worked"].misses, c["test.worked"].dropped), (4, 0));
    assert_eq!(c["test.handed"].held, 6);
    // Where they are few, the least recently used goes, whichever it is.
    with(&store, ctx(), || {
        for n in 4..12 {
            get::<Worked>(&n);
        }
    });
    assert!(store.counts()["test.handed"].held <= 5);
    assert_eq!(store.held(), 10_000);
}
