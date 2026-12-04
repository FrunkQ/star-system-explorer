//! Every built-in file the kernel reads: the base packs (`packs/`) and the few
//! worked fixtures (`tests/fixtures/`) that scenarios ship with. One list
//! (`files.txt`), one copy of each file.
//!
//! BP1 (3 Dec 2026). Part one: each crate compiled in its own copy, so a file
//! read by three crates was stored three times in the wasm kernel (2.6 MB of
//! duplicates); every crate now asks here by repository path, and a test
//! refuses a pack or fixture `include_str!` anywhere else in shipped code.
//!
//! Part two: the browser kernel (`sse-wasm`, feature `fetched`, on wasm32)
//! compiles in only the paths. The shell hands it the files before its first
//! request (`provide`), from content-hashed files the build writes beside it
//! (`scripts/build-builtin.mjs`). Native builds (tests, the CLI, every golden
//! run) and the converter still compile the files in, so the goldens prove the
//! two ways give the same answers. The text is fixed for the kernel's life:
//! a pack update reaches a browser on its next load.

include!(concat!(env!("OUT_DIR"), "/files.rs"));

/// The text of a built-in file, by repository path (`packs/base-sol/pack.json`).
///
/// # Panics
/// When the path is not in `files.txt` (a programming error: add it), or, in
/// the browser kernel, when the shell has not provided it (the worker refuses
/// to start the kernel while any file is missing, so no request gets here).
pub fn text(path: &str) -> &'static str {
    lookup(path).unwrap_or_else(|| panic!("built-in file {path} is not loaded"))
}

/// Every built-in path, in order.
pub fn paths() -> impl Iterator<Item = &'static str> {
    #[cfg(fetched)]
    return PATHS.iter().copied();
    #[cfg(not(fetched))]
    return FILES.iter().map(|(p, _)| *p);
}

#[cfg(not(fetched))]
fn lookup(path: &str) -> Option<&'static str> {
    FILES
        .binary_search_by(|(p, _)| (*p).cmp(path))
        .ok()
        .map(|i| FILES[i].1)
}

#[cfg(fetched)]
fn provided() -> &'static std::sync::Mutex<Vec<Option<&'static str>>> {
    static TEXTS: std::sync::OnceLock<std::sync::Mutex<Vec<Option<&'static str>>>> =
        std::sync::OnceLock::new();
    TEXTS.get_or_init(|| std::sync::Mutex::new(vec![None; PATHS.len()]))
}

#[cfg(fetched)]
fn lookup(path: &str) -> Option<&'static str> {
    let i = PATHS.binary_search(&path).ok()?;
    provided().lock().ok()?[i]
}

/// Hand the kernel one built-in file. The text is kept for the kernel's life;
/// a second copy of the same path is ignored (the first one has been read).
///
/// # Errors
/// When the path is not one the kernel reads.
pub fn provide(path: &str, text: String) -> Result<(), String> {
    #[cfg(fetched)]
    {
        let i = PATHS
            .binary_search(&path)
            .map_err(|_| format!("{path} is not a built-in file"))?;
        let mut held = provided().lock().map_err(|e| e.to_string())?;
        if held[i].is_none() {
            held[i] = Some(Box::leak(text.into_boxed_str()));
        }
        Ok(())
    }
    #[cfg(not(fetched))]
    {
        let _ = text;
        lookup(path)
            .map(|_| ())
            .ok_or_else(|| format!("{path} is not a built-in file"))
    }
}

/// The built-in files not yet provided (always none when compiled in).
pub fn missing() -> Vec<&'static str> {
    paths().filter(|p| lookup(p).is_none()).collect()
}

#[cfg(test)]
mod tests;
