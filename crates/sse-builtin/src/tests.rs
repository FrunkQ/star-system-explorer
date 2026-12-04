use super::*;
use std::path::{Path, PathBuf};

#[test]
fn the_list_is_sorted_with_no_repeats() {
    let all: Vec<&str> = paths().collect();
    for w in all.windows(2) {
        assert!(w[0] < w[1], "files.txt: {} must come before {}", w[1], w[0]);
    }
}

#[test]
fn nothing_is_missing_when_compiled_in() {
    assert!(missing().is_empty());
    assert!(provide("packs/base-sol/pack.json", String::new()).is_ok());
    assert!(provide("packs/no-such/pack.json", String::new()).is_err());
}

#[test]
fn every_path_reads_back() {
    for p in paths() {
        assert!(!text(p).is_empty(), "{p} is empty");
    }
}

fn rust_files(dir: &Path, out: &mut Vec<PathBuf>) {
    let mut entries: Vec<_> = std::fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().path())
        .collect();
    entries.sort();
    for p in entries {
        if p.is_dir() {
            rust_files(&p, out);
        } else if p.extension().is_some_and(|x| x == "rs") {
            out.push(p);
        }
    }
}

/// The part of a source file that ships: test files are skipped whole, and a
/// file stops shipping at its first `#[cfg(test)]` (where its test module starts).
fn shipped_part(path: &Path, text: &str) -> Option<String> {
    let name = path.file_name()?.to_str()?;
    let in_tests_dir = path.components().any(|c| c.as_os_str() == "tests");
    if in_tests_dir
        || name == "tests.rs"
        || name.ends_with("_tests.rs")
        || name.ends_with("_test.rs")
    {
        return None;
    }
    Some(text.split("#[cfg(test)]").next().unwrap_or("").to_string())
}

/// One copy of each built-in file (BP1): a crate that compiles in its own copy
/// of a pack or fixture stores it again in the wasm kernel. Ask `sse_builtin::text`.
#[test]
fn no_crate_compiles_in_its_own_copy_of_a_built_in_file() {
    let crates = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
    let mut files = Vec::new();
    let mut names: Vec<_> = std::fs::read_dir(&crates)
        .unwrap()
        .map(|e| e.unwrap().path())
        .collect();
    names.sort();
    for c in names {
        if c.file_name().is_some_and(|n| n == "sse-builtin") || !c.join("src").is_dir() {
            continue;
        }
        rust_files(&c.join("src"), &mut files);
    }
    let mut strays = Vec::new();
    for f in files {
        let text = std::fs::read_to_string(&f).unwrap();
        let Some(shipped) = shipped_part(&f, &text) else {
            continue;
        };
        let compact: String = shipped.split_whitespace().collect();
        for marker in ["include_str!(\"", "include_bytes!(\""] {
            for (i, _) in compact.match_indices(marker) {
                let rest = &compact[i + marker.len()..];
                let target = rest.split('"').next().unwrap_or("");
                if target.contains("packs/") || target.contains("tests/fixtures/") {
                    strays.push(format!("{}: {target}", f.display()));
                }
            }
        }
    }
    assert!(
        strays.is_empty(),
        "read these through sse_builtin::text (add the path to its list), not include_str!:\n{}",
        strays.join("\n")
    );
}
