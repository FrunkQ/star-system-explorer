//! For tests only (a dev-dependency, never in the kernel): a long loop over
//! independent items, worked out on every core instead of one.

use std::sync::Mutex;

/// How many items at once: `RUST_TEST_THREADS` if it is set, as for the tests
/// themselves (1 is one after another), else one a core.
fn cores() -> usize {
    std::env::var("RUST_TEST_THREADS")
        .ok()
        .and_then(|n| n.parse().ok())
        .or_else(|| std::thread::available_parallelism().ok().map(Into::into))
        .unwrap_or(1)
}

/// `f` of every item, the answers in the items' order whichever core finishes
/// first. A panic in `f` is the caller's, message and all. What a thread keeps
/// to itself does not follow `f`: a test that puts a physics in force does so
/// inside it.
pub fn each<T: Send, R: Send>(
    items: impl IntoIterator<Item = T, IntoIter: Send>,
    f: impl Fn(T) -> R + Sync,
) -> Vec<R> {
    let queue = Mutex::new(items.into_iter().enumerate());
    let work = || {
        let mut done = vec![];
        loop {
            let next = queue.lock().unwrap().next();
            let Some((i, x)) = next else { return done };
            done.push((i, f(x)));
        }
    };
    let mut all = std::thread::scope(|sc| {
        let others: Vec<_> = (1..cores()).map(|_| sc.spawn(work)).collect();
        let mut all = work();
        for o in others {
            all.extend(o.join().unwrap_or_else(|e| std::panic::resume_unwind(e)));
        }
        all
    });
    all.sort_by_key(|(i, _)| *i);
    all.into_iter().map(|(_, r)| r).collect()
}

#[cfg(test)]
mod tests {
    use super::each;

    #[test]
    fn answers_come_in_the_items_order_and_none_is_lost() {
        // The first items take longest, so they finish last.
        let slow = |i: u64| {
            std::thread::sleep(std::time::Duration::from_millis(40 - i.min(40)));
            i * i
        };
        let want: Vec<u64> = (0..100).map(|i| i * i).collect();
        assert_eq!(each(0..100, slow), want);
        assert!(each(0..0, slow).is_empty());
    }

    #[test]
    #[should_panic(expected = "item 7")]
    fn a_failure_keeps_its_words() {
        each(0..20, |i| assert_ne!(i, 7, "item {i}"));
    }
}
