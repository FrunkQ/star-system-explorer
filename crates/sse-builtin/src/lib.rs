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

/// Whether this build is handed its built-in files at start (the browser
/// kernel) instead of compiling them in. A text kept both in Rust and in a
/// built-in file made from it (`packages/contracts/src/generated/*-notes.json`)
/// is read from the file here, and the Rust copy drops out of the build.
pub const FETCHED: bool = cfg!(fetched);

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

/// L7: a binary file the kernel reads only when a request needs it (`on-demand.txt`), by repository path, or
/// None while the browser kernel has not been handed it. A miss is remembered in [`wanted`], so the shell can
/// fetch the file and ask again; an answer is never made from a missing file (the caller refuses instead).
///
/// # Panics
/// When the path is not in `on-demand.txt` (a programming error: add it).
pub fn bytes(path: &str) -> Option<&'static [u8]> {
    let i = ON_DEMAND
        .binary_search_by(|(p, _)| (*p).cmp(path))
        .unwrap_or_else(|_| panic!("on-demand file {path} is not listed"));
    if let Some(b) = ON_DEMAND[i].1 {
        return Some(b);
    }
    let held = on_demand_held().lock().ok()?[i];
    if held.is_none() {
        if let Ok(mut w) = wanted_list().lock() {
            w.insert(ON_DEMAND[i].0);
        }
    }
    held
}

/// Hand the kernel one on-demand file, kept for the kernel's life (a second copy is ignored).
///
/// # Errors
/// When the path is not one the kernel reads on demand.
pub fn provide_bytes(path: &str, data: Vec<u8>) -> Result<(), String> {
    let i = ON_DEMAND
        .binary_search_by(|(p, _)| (*p).cmp(path))
        .map_err(|_| format!("{path} is not an on-demand file"))?;
    if ON_DEMAND[i].1.is_some() {
        return Ok(());
    }
    let mut held = on_demand_held().lock().map_err(|e| e.to_string())?;
    if held[i].is_none() {
        held[i] = Some(Box::leak(data.into_boxed_slice()));
    }
    if let Ok(mut w) = wanted_list().lock() {
        w.remove(ON_DEMAND[i].0);
    }
    Ok(())
}

/// The on-demand files asked for and not held since the last call, sorted; the list is emptied.
pub fn wanted() -> Vec<&'static str> {
    wanted_list()
        .lock()
        .map(|mut w| std::mem::take(&mut *w).into_iter().collect())
        .unwrap_or_default()
}

fn on_demand_held() -> &'static std::sync::Mutex<Vec<Option<&'static [u8]>>> {
    static HELD: std::sync::OnceLock<std::sync::Mutex<Vec<Option<&'static [u8]>>>> =
        std::sync::OnceLock::new();
    HELD.get_or_init(|| std::sync::Mutex::new(vec![None; ON_DEMAND.len()]))
}

fn wanted_list() -> &'static std::sync::Mutex<std::collections::BTreeSet<&'static str>> {
    static WANTED: std::sync::OnceLock<std::sync::Mutex<std::collections::BTreeSet<&'static str>>> =
        std::sync::OnceLock::new();
    WANTED.get_or_init(|| std::sync::Mutex::new(std::collections::BTreeSet::new()))
}

/// The built-in files not yet provided (always none when compiled in).
pub fn missing() -> Vec<&'static str> {
    paths().filter(|p| lookup(p).is_none()).collect()
}

#[cfg(test)]
mod tests;
