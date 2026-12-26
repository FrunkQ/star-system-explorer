//! The key of a thing people at the table made: `@<slug>` (see `address`).
//!
//! A slug is `a-z`, `0-9` and inner `-`, at most [`MAX`] characters. It comes
//! from an id or a seed, never from a secret name or a place in a list, so a
//! key survives re-ordering, and two imports can share one campaign. A longer
//! text is cut and ends in `-` plus a six-character hash tail of the whole
//! text, inside the limit. The interface's copy is
//! `packages/ui-contract/src/address.ts`; `tests/contract/addresses.json`
//! pins both.

use crate::draw::lane32::fnv1a32;
use std::collections::BTreeSet;

/// The longest slug (without the `@`).
pub const MAX: usize = 48;

/// Is `s` a slug?
pub fn is_slug(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= MAX
        && s.bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
        && !s.starts_with('-')
        && !s.ends_with('-')
}

/// A text (an id, a seed, a sector and hex) as a slug.
pub fn slug(text: &str) -> String {
    let mut s = String::with_capacity(text.len());
    for c in text.chars().flat_map(char::to_lowercase) {
        if c.is_ascii_lowercase() || c.is_ascii_digit() {
            s.push(c);
        } else if !s.is_empty() && !s.ends_with('-') {
            s.push('-');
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
    cut(&s, text, 0)
}

/// `s` cut so that `s` + `-` + a six-character hash tail + `extra` fits.
fn cut(s: &str, whole: &str, extra: usize) -> String {
    let tail = &format!("{:08x}", fnv1a32(whole))[..6];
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
        let long = "id-1771180248009-6f9w6l9qd-and-a-great-deal-more-text-than-fits";
        let s = slug(long);
        assert_eq!(s.len(), MAX, "{s}");
        assert!(is_slug(&s));
        let other = slug(&format!("{long}x"));
        assert_ne!(s, other, "the hash tail tells long ids apart");
        for bad in ["", "-a", "a-", "A", "a b", "a.b", &"a".repeat(MAX + 1)] {
            assert!(!is_slug(bad), "{bad:?}");
            assert!(is_slug(&slug(bad)), "{bad:?}");
        }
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
