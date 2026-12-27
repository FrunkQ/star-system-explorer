//! One home's sky is luck of the draw: how many bright stars show, or how deep
//! its dust lane looks, turns on where the arms fall round it. What a test
//! holds the sky from home to is the mean over these nine.

const HOMES: [&str; 9] = [
    "g3", "gz12c", "alpha", "beta", "gamma", "delta", "sse4", "a1", "h2",
];

/// What a sky read from home says in each universe, three at a time.
pub(crate) fn read<T: Send>(ask: impl Fn(&str) -> T + Sync) -> Vec<T> {
    let ask = &ask;
    std::thread::scope(|sc| {
        let each: Vec<_> = HOMES
            .chunks(3)
            .map(|c| sc.spawn(move || c.iter().map(|s| ask(s)).collect::<Vec<_>>()))
            .collect();
        each.into_iter().flat_map(|h| h.join().unwrap()).collect()
    })
}
