//! What each `kind:` of an address is, and who makes such things.
//!
//! A kind the universe draws has two namespaces under one parent: plain keys
//! are the universe's (or a catalogue's row id), `@` keys the table's. A kind
//! only the table makes (an actor, a design, a template's own `lab:`) needs no
//! `@`, because nothing else takes its keys. A new kind the universe draws
//! gets a row here in the change that first draws it.

/// Every kind the universe draws or reads from a catalogue, and what one is.
pub const DRAWN: [(&str, &str); 36] = [
    ("belt", "a belt or ring named by a catalogue"),
    ("block", "a block of star cells (a draw's own place)"),
    ("body", "a planet, or a moon under its planet"),
    ("cell", "a cube of the web, or of a galaxy's stars"),
    ("cloud", "a belt or cloud of small bodies left by formation"),
    ("cluster", "a star cluster"),
    ("cohort", "stars born together (a draw's own place)"),
    ("deaths", "stars that die in one part of the sky"),
    ("event_root", "a galaxy's event tree (a draw's own place)"),
    ("feature", "what a world's ground has: `<kind>@<place key>`"),
    ("flare", "one flare of a star"),
    ("habitat", "one place on a world where things can live"),
    ("halo", "a galaxy's halo"),
    ("impact_moon", "a moon thrown up by an impact"),
    ("lost_moon", "a moon whose world is gone"),
    ("measured", "a measured height map (a draw's own place)"),
    ("moon", "a moon as formation makes it"),
    ("neb", "gas thrown off by a star"),
    ("nebula", "gas round a star"),
    ("nucleus", "a galaxy's centre"),
    ("obj", "one small body of a cloud"),
    ("pair", "a pair of stars (a draw's own place)"),
    ("patch", "one patch of a drawn surface"),
    ("pinned", "a world pinned before formation"),
    ("planet", "a planet in a sample"),
    ("prog", "a galaxy that fell into another"),
    ("prominence", "one prominence of a star"),
    ("region", "one active region of a star"),
    ("rogue", "a world thrown out of its system"),
    ("shell", "one layer of a world at one date: `<layer>@<myr>`"),
    ("site", "where an event left its mark"),
    ("small", "one small body on its own orbit"),
    ("star", "a star of a system"),
    ("sys", "a system: `f<frame>k<n>` in a galaxy's star cell"),
    ("tile", "one tile of a surface"),
    ("u", "the universe itself, always first"),
];

/// Does the universe (or a catalogue) make things of this kind? Then the
/// table's own stand under `@`.
pub fn is_drawn(kind: &str) -> bool {
    DRAWN.binary_search_by_key(&kind, |(k, _)| k).is_ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;
    use std::path::{Path, PathBuf};

    fn root() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
    }

    fn files(dir: &Path, end: &str, out: &mut Vec<PathBuf>) {
        for e in std::fs::read_dir(dir).unwrap() {
            let p = e.unwrap().path();
            if p.is_dir() {
                files(&p, end, out);
            } else if p.to_string_lossy().ends_with(end) {
                out.push(p);
            }
        }
    }

    #[test]
    fn kinds_are_sorted_so_they_can_be_found() {
        assert!(DRAWN.windows(2).all(|w| w[0].0 < w[1].0));
    }

    /// Every kind the code makes a child of, and every kind in the recorded
    /// answers, is drawn (and so listed) or the table's own.
    #[test]
    fn every_kind_in_use_is_known() {
        // The table's: the record's own kinds, then what the contract's
        // templates and requests make up.
        let table = [
            "actor",
            "construct",
            "craft",
            "design",
            "drone",
            "ground",
            "groundwork",
            "lab",
            "light",
            "link",
            "nothing",
            "pass",
            "ship",
        ];
        let mut seen: BTreeSet<String> = BTreeSet::new();
        let mut code = vec![];
        files(&root().join("crates"), ".rs", &mut code);
        for p in code {
            let t = std::fs::read_to_string(&p).unwrap();
            for call in [".child(", ".child_key(", ".authored_child("] {
                for after in t.split(call).skip(1) {
                    // `"kind", key`: an address's child, not an XML element's.
                    let mut q = after.trim_start().splitn(3, '"');
                    if let (Some(""), Some(k), Some(rest)) = (q.next(), q.next(), q.next()) {
                        if rest.starts_with(',') {
                            seen.insert(k.to_owned());
                        }
                    }
                }
            }
        }
        let mut goldens = vec![];
        files(&root().join("tests/golden"), ".jsonl", &mut goldens);
        for p in goldens {
            let t = std::fs::read_to_string(&p).unwrap();
            for q in t.split('"').filter(|q| q.starts_with("u:")) {
                if let Ok(a) = q.parse::<crate::Address>() {
                    seen.extend(a.segments().iter().map(|s| s.kind().to_owned()));
                }
            }
        }
        assert!(seen.len() > 25, "{seen:?}");
        let unknown: Vec<&String> = seen
            .iter()
            .filter(|k| !is_drawn(k) && !table.contains(&k.as_str()))
            .collect();
        assert!(unknown.is_empty(), "no row in kinds.rs: {unknown:?}");
        let idle: Vec<&str> = DRAWN
            .iter()
            .map(|(k, _)| *k)
            .filter(|k| !seen.contains(*k))
            .collect();
        assert!(idle.is_empty(), "listed, but nothing makes them: {idle:?}");
    }
}
