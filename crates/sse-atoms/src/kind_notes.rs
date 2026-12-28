//! What each quantity kind is, in words, for the screens. The words are
//! `KIND_DESCRIPTIONS`; the browser kernel reads them from the built-in file
//! this crate's test writes from that table, so they are not in its wasm
//! (size review, 27 Dec 2026).

use std::collections::BTreeMap;
use std::sync::OnceLock;

/// The file, by repository path: kind id to its description.
pub(crate) const KIND_NOTES: &str = "packages/contracts/src/generated/kind-notes.json";

/// The description of a quantity kind of the physics blocks' ports.
pub fn kind_note(kind: &str) -> Option<&'static str> {
    if !sse_builtin::FETCHED {
        return crate::KIND_DESCRIPTIONS
            .iter()
            .find(|(id, _)| *id == kind)
            .map(|(_, says)| *says);
    }
    static NOTES: OnceLock<BTreeMap<String, String>> = OnceLock::new();
    NOTES
        .get_or_init(|| {
            sse_core::json::from_text(sse_builtin::text(KIND_NOTES))
                .expect("the kind notes file reads")
        })
        .get(kind)
        .map(String::as_str)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The file is written from the table here, as the TypeScript op table
    /// is from the ops; CI checks the committed copy is current. It is left
    /// alone when nothing changed, so cargo has nothing to rebuild.
    #[test]
    fn the_kind_notes_file_is_written() {
        let mut told = BTreeMap::new();
        for (id, _) in crate::KIND_DESCRIPTIONS {
            // Twice would tell a pack's table one thing and the screens another.
            let again = told.insert(*id, kind_note(id));
            assert!(again.is_none(), "{id} is described twice: keep one row");
        }
        let text = serde_json::to_string_pretty(&told).unwrap() + "\n";
        let path = format!("{}/../../{KIND_NOTES}", env!("CARGO_MANIFEST_DIR"));
        if std::fs::read_to_string(&path).ok().as_deref() != Some(text.as_str()) {
            std::fs::write(path, text).unwrap();
        }
    }
}
