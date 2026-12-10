//! Writes the built-in file table from `files.txt` (BP1). Native builds, and any wasm build without the `fetched`
//! feature (the converter), compile each file in once. The browser kernel (`sse-wasm` turns on `fetched`) holds only
//! the paths: the shell hands it the files at start (`provide`), so a pack change never changes the kernel file.
use std::fmt::Write as _;
use std::path::Path;

fn main() {
    let dir = std::env::var("CARGO_MANIFEST_DIR").expect("manifest dir");
    let repo = Path::new(&dir).join("../..");
    let list = Path::new(&dir).join("files.txt");
    println!("cargo:rerun-if-changed={}", list.display());
    let text = std::fs::read_to_string(&list).expect("files.txt");
    let paths: Vec<&str> = text
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .collect();
    let fetched = std::env::var_os("CARGO_FEATURE_FETCHED").is_some()
        && std::env::var("CARGO_CFG_TARGET_ARCH").as_deref() == Ok("wasm32");
    let mut out = String::from(
        "/// Every built-in file by repository path, sorted (generated from files.txt).\n",
    );
    if fetched {
        out.push_str("static PATHS: &[&str] = &[\n");
        for p in &paths {
            writeln!(out, "    {p:?},").unwrap();
        }
    } else {
        out.push_str("static FILES: &[(&str, &str)] = &[\n");
        for p in &paths {
            let file = repo
                .join(p)
                .canonicalize()
                .unwrap_or_else(|e| panic!("{p}: {e}"));
            println!("cargo:rerun-if-changed={}", file.display());
            writeln!(
                out,
                "    ({p:?}, include_str!({:?})),",
                file.display().to_string()
            )
            .unwrap();
        }
    }
    out.push_str("];\n");
    on_demand(&repo, Path::new(&dir), &mut out);
    let dest = Path::new(&std::env::var("OUT_DIR").expect("out dir")).join("files.rs");
    std::fs::write(dest, out).expect("write files.rs");
    if fetched {
        println!("cargo:rustc-cfg=fetched");
    }
    println!("cargo::rustc-check-cfg=cfg(fetched)");
}

/// L7: the binary files the kernel reads only when a request needs them (measured heights), from
/// `on-demand.txt`. Native builds compile each in. Every wasm build holds only the paths: the browser kernel is
/// handed a file when it asks (`provide_bytes`), and the converter never reads them.
fn on_demand(repo: &Path, dir: &Path, out: &mut String) {
    let list = dir.join("on-demand.txt");
    println!("cargo:rerun-if-changed={}", list.display());
    let text = std::fs::read_to_string(&list).expect("on-demand.txt");
    let paths: Vec<&str> = text
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .collect();
    let compiled = std::env::var("CARGO_CFG_TARGET_ARCH").as_deref() != Ok("wasm32");
    out.push_str(
        "/// Files read only when asked for, by repository path, sorted (on-demand.txt).\n",
    );
    out.push_str("static ON_DEMAND: &[(&str, Option<&[u8]>)] = &[\n");
    for p in &paths {
        if compiled {
            let file = repo
                .join(p)
                .canonicalize()
                .unwrap_or_else(|e| panic!("{p}: {e}"));
            println!("cargo:rerun-if-changed={}", file.display());
            writeln!(
                out,
                "    ({p:?}, Some(include_bytes!({:?}))),",
                file.display().to_string()
            )
            .unwrap();
        } else {
            writeln!(out, "    ({p:?}, None),").unwrap();
        }
    }
    out.push_str("];\n");
}
