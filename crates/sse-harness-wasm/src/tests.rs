use super::*;

/// One list: every engine golden file (all of tests/golden/*.json but the
/// hash harness's) has a scenario the browser runs, and nothing else. Twelve
/// goldens were never compared in the browser before this test (6 Dec 2026).
#[test]
fn every_engine_golden_runs_in_the_browser() {
    let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/../../tests/golden");
    let mut files: Vec<String> = std::fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .filter_map(|n| n.strip_suffix(".json").map(str::to_string))
        .filter(|n| n != "harness")
        .collect();
    files.sort();
    let mut names: Vec<String> = ENGINE_NAMES.iter().map(|n| n.to_string()).collect();
    names.sort();
    assert_eq!(names, files);
}

/// Every input path names a file in the repository.
#[test]
fn every_engine_input_exists() {
    for p in ENGINE_INPUTS {
        let f = format!("{}/../../{p}", env!("CARGO_MANIFEST_DIR"));
        assert!(std::path::Path::new(&f).is_file(), "{p}");
    }
}
