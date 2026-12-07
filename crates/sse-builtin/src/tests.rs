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

/// The part of a source file that ships: test files are skipped whole, and
/// each item marked `#[cfg(test)]` (a module, function or `use`) is cut out,
/// so code after a test module still counts. Stopping at the first
/// `#[cfg(test)]` passed with two packs compiled in below one (6 Dec).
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
    Some(without_test_items(text))
}

/// `text` with every `#[cfg(test)]` item removed: from the attribute to the
/// item's closing `;` or its matching `}`, skipping braces inside strings,
/// characters and comments.
fn without_test_items(text: &str) -> String {
    const MARK: &str = "#[cfg(test)]";
    let b = text.as_bytes();
    let mut out = String::new();
    let mut at = 0;
    while let Some(off) = text[at..].find(MARK) {
        let start = at + off;
        out.push_str(&text[at..start]);
        at = item_end(b, start + MARK.len());
    }
    out.push_str(&text[at..]);
    out
}

/// Where the item starting at `i` ends: past its first top-level `;`, or past
/// the `}` that closes its first top-level `{`.
fn item_end(b: &[u8], mut i: usize) -> usize {
    let mut depth = 0usize;
    while i < b.len() {
        match b[i] {
            b'/' if b.get(i + 1) == Some(&b'/') => {
                while i < b.len() && b[i] != b'\n' {
                    i += 1;
                }
                continue;
            }
            b'/' if b.get(i + 1) == Some(&b'*') => {
                i += 2;
                while i + 1 < b.len() && !(b[i] == b'*' && b[i + 1] == b'/') {
                    i += 1;
                }
                i += 2;
                continue;
            }
            b'r' if !b[i.saturating_sub(1)].is_ascii_alphanumeric()
                && matches!(b.get(i + 1), Some(b'#' | b'"')) =>
            {
                let hashes = b[i + 1..].iter().take_while(|&&c| c == b'#').count();
                i += 1 + hashes;
                if b.get(i) == Some(&b'"') {
                    let close: Vec<u8> = std::iter::once(b'"')
                        .chain(std::iter::repeat_n(b'#', hashes))
                        .collect();
                    i += 1;
                    while i < b.len() && !b[i..].starts_with(&close) {
                        i += 1;
                    }
                    i += close.len();
                }
                continue;
            }
            b'"' => {
                i += 1;
                while i < b.len() && b[i] != b'"' {
                    i += if b[i] == b'\\' { 2 } else { 1 };
                }
            }
            b'\'' if b.get(i + 2) == Some(&b'\'') => i += 2,
            b'\'' if b.get(i + 1) == Some(&b'\\') => {
                while i + 1 < b.len() && b[i + 1] != b'\'' {
                    i += 1;
                }
                i += 1;
            }
            b'{' => depth += 1,
            b'}' => {
                depth = depth.saturating_sub(1);
                if depth == 0 {
                    return i + 1;
                }
            }
            b';' if depth == 0 => return i + 1,
            _ => {}
        }
        i += 1;
    }
    b.len()
}

#[test]
fn only_test_items_are_cut() {
    let src = "a();\n#[cfg(test)]\nmod tests;\nb();\n#[cfg(test)]\nmod t {\n fn x() { let s = \"}\"; let c = '{'; let r = r#\"}\"#; }\n}\nc();\n";
    let kept = without_test_items(src);
    assert!(
        kept.contains("a();") && kept.contains("b();") && kept.contains("c();"),
        "{kept}"
    );
    assert!(!kept.contains("mod") && !kept.contains("fn x"), "{kept}");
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
