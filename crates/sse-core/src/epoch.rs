//! The generator epoch (`crates/sse-core/epochs/README.md`).
//!
//! One integer that names which universe the generator makes from a seed. It
//! rises whenever an existing golden answer moves (CI checks it), so a save
//! stamped with an older epoch is known to come from older physics, and the
//! app offers "keep as it was, or update" (`docs/determinism.md`).
//!
//! The three internal "which random numbers" knobs (the draw algorithm, a
//! stream's `.vN`, the collapse engine's level `key_version`) all move goldens
//! when they change, so after launch any of them raises this epoch too: it is
//! the one number outsiders see.

include!(concat!(env!("OUT_DIR"), "/epoch.rs"));

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_epoch_counts_the_entry_files() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("epochs");
        let n = std::fs::read_dir(dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| {
                let n = e.file_name().to_string_lossy().into_owned();
                n.ends_with(".md") && n != "README.md"
            })
            .count();
        assert_eq!(GENERATOR_EPOCH as usize, n);
        const { assert!(GENERATOR_EPOCH >= 1, "epoch 1 is the first") };
        assert!(GENERATOR_EPOCH_LAST.ends_with(".md"));
    }
}
