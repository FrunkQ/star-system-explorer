//! Stable address keys for imported things (address grammar RA, agreed with
//! the collapse engine thread, 7 Dec 2026).
//!
//! An imported thing is authored, not drawn, so it lives in the authored
//! namespace: `@<slug>`. The slug comes from the thing's V3 id, never from its
//! place in a list, so a key survives re-ordering and re-formation and two V3
//! files can share one campaign. Rules: lower case `a-z`, `0-9` and `-` only,
//! at most [`MAX`] characters; a longer slug is cut and ends in `-` plus a
//! six-character hash tail of the whole id, inside the limit. A clash in the
//! campaign takes `-2`, `-3`, ... The V3 id itself is kept as the provenance
//! fact `import.v3.id`; the key carries no meaning of its own.

use sse_core::ContentHash;
use std::collections::BTreeSet;

/// The longest key the grammar allows (without the `@`).
pub const MAX: usize = 48;

/// The slug of a V3 id (or a name, for a Traveller sector).
pub fn slug(id: &str) -> String {
    let mut s = String::with_capacity(id.len());
    let mut dash = false;
    for c in id.chars().flat_map(char::to_lowercase) {
        if c.is_ascii_lowercase() || c.is_ascii_digit() {
            s.push(c);
            dash = false;
        } else if !dash && !s.is_empty() {
            s.push('-');
            dash = true;
        }
    }
    while s.ends_with('-') {
        s.pop();
    }
    if s.is_empty() {
        s.push('x');
    }
    if s.len() <= MAX {
        return s;
    }
    cut(&s, id, 0)
}

/// `s` cut so that `s` + `-` + a six-character hash tail + `extra` fits.
fn cut(s: &str, whole: &str, extra: usize) -> String {
    let tail = &ContentHash::of_bytes(whole.as_bytes()).hex()[..6];
    let room = MAX - 7 - extra;
    let head = s[..room.min(s.len())].trim_end_matches('-');
    format!("{head}-{tail}")
}

/// `base` made unique among `taken` (`-2`, `-3`, ...), and taken.
pub fn unique(base: &str, taken: &mut BTreeSet<String>) -> String {
    if taken.insert(base.to_owned()) {
        return base.to_owned();
    }
    for n in 2u32.. {
        let suffix = format!("-{n}");
        let head = if base.len() + suffix.len() > MAX {
            cut(base, base, suffix.len())
        } else {
            base.to_owned()
        };
        let k = format!("{head}{suffix}");
        if taken.insert(k.clone()) {
            return k;
        }
    }
    unreachable!("u32 suffixes run out after four billion clashes")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slugs_follow_the_grammar() {
        assert_eq!(slug("solar-system-earth"), "solar-system-earth");
        assert_eq!(slug("TRAPPIST-1 b"), "trappist-1-b");
        assert_eq!(slug("  Uggi (Traveller) "), "uggi-traveller");
        assert_eq!(slug("___"), "x");
        let long = "id-1771180248009-6f9w6l9qd-and-a-great-deal-more-text-than-fits";
        let s = slug(long);
        assert_eq!(s.len(), MAX, "{s}");
        assert!(s
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-'));
        assert_ne!(
            slug(long),
            slug(&format!("{long}x")),
            "the hash tail tells long ids apart"
        );
    }

    #[test]
    fn clashes_take_a_number() {
        let mut t = BTreeSet::new();
        assert_eq!(unique("solar-system", &mut t), "solar-system");
        assert_eq!(unique("solar-system", &mut t), "solar-system-2");
        assert_eq!(unique("solar-system", &mut t), "solar-system-3");
        let long = "a".repeat(MAX);
        assert_eq!(unique(&long, &mut t), long);
        let second = unique(&long, &mut t);
        assert!(second.len() <= MAX && second.ends_with("-2"), "{second}");
    }
}
