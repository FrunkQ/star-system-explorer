//! The generator epoch (crates/sse-core/epochs/README.md): the count of the
//! entry files in `epochs/`, so a raise is a new file and never a conflicting
//! line. Counted in name order; nothing here reads a clock.
use std::{env, fs, path::Path};

fn main() {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("epochs");
    println!("cargo:rerun-if-changed={}", dir.display());
    let mut names: Vec<String> = fs::read_dir(&dir)
        .expect("crates/sse-core/epochs exists")
        .filter_map(|e| e.ok())
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|n| n.ends_with(".md") && n != "README.md")
        .collect();
    names.sort();
    for n in &names {
        println!("cargo:rerun-if-changed={}", dir.join(n).display());
    }
    let out = Path::new(&env::var("OUT_DIR").expect("OUT_DIR")).join("epoch.rs");
    fs::write(
        out,
        format!(
            "/// The generator epoch: {} entry files in crates/sse-core/epochs.\npub const GENERATOR_EPOCH: u32 = {};\n/// The newest entry's file name.\npub const GENERATOR_EPOCH_LAST: &str = {:?};\n",
            names.len(),
            names.len(),
            names.last().cloned().unwrap_or_default()
        ),
    )
    .expect("write epoch.rs");
}
