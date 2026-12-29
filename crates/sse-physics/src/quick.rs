//! SR3: what makes asking by name cheap. Each piece is worked out once for
//! one physics and dies with it, so an edit is never answered from before it.

use crate::blocks::Blocks;
use sse_flow::Atom;
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};

/// The blocks of a library by a mix of their ids: found in one or two
/// looks, where a sorted search compares about ten long, alike names.
pub(crate) struct ByName {
    /// A power of two of slots, at most half of them taken. An id sits at
    /// its mix or at the next free slot after it.
    slots: Vec<Option<(String, Arc<dyn Atom>)>>,
}

impl ByName {
    pub(crate) fn of(blocks: &Blocks) -> Self {
        let n = (2 * blocks.iter().count()).next_power_of_two().max(2);
        let mut slots = vec![None; n];
        for (id, atom) in blocks.iter() {
            let mut at = mix(id) & (n - 1);
            while slots[at].is_some() {
                at = (at + 1) & (n - 1);
            }
            slots[at] = Some((id.to_string(), atom.clone()));
        }
        ByName { slots }
    }

    pub(crate) fn get(&self, id: &str) -> Option<&Arc<dyn Atom>> {
        let last = self.slots.len() - 1;
        let mut at = mix(id) & last;
        // Half the slots are free, so this meets the id or a free slot.
        while let Some((name, atom)) = &self.slots[at] {
            if name == id {
                return Some(atom);
            }
            at = (at + 1) & last;
        }
        None
    }
}

/// An id's place, from its bytes eight at a time (Knuth's multiplier).
fn mix(id: &str) -> usize {
    let mut h = id.len() as u64;
    for part in id.as_bytes().chunks(8) {
        let mut b = [0_u8; 8];
        b[..part.len()].copy_from_slice(part);
        h = (h ^ u64::from_le_bytes(b)).wrapping_mul(0x9e37_79b9_7f4a_7c15);
        h ^= h >> 32;
    }
    h as usize
}

/// One sheet's constants as asked so far: each worked out from its row (and
/// the rows it is derived from) the first time only.
#[derive(Default)]
pub(crate) struct Constants(Mutex<BTreeMap<String, Option<f64>>>);

impl Constants {
    pub(crate) fn get(&self, id: &str, read: impl FnOnce() -> Option<f64>) -> Option<f64> {
        if let Some(v) = self.0.lock().expect("constants lock").get(id) {
            return *v;
        }
        let v = read();
        let mut kept = self.0.lock().expect("constants lock");
        kept.insert(id.to_string(), v);
        v
    }
}

/// Most answers [`crate::memo_for`] keeps under one key; past it, it starts again.
const MOST: usize = 64;

/// What [`crate::memo_for`] keeps under one key: what was given, what came out.
pub(crate) struct Answers<K, T>(Mutex<Vec<(K, Arc<T>)>>);

impl<K, T> Default for Answers<K, T> {
    fn default() -> Self {
        Answers(Mutex::new(vec![]))
    }
}

impl<K: Clone + PartialEq, T> Answers<K, T> {
    pub(crate) fn get(&self, given: &K, make: impl FnOnce() -> T) -> Arc<T> {
        let kept = self.0.lock().expect("answers lock");
        if let Some((_, v)) = kept.iter().find(|(k, _)| k == given) {
            return v.clone();
        }
        // Worked out without the lock held, so `make` may ask here too.
        drop(kept);
        let v = Arc::new(make());
        let mut kept = self.0.lock().expect("answers lock");
        if kept.len() >= MOST {
            kept.clear();
        }
        kept.push((given.clone(), v.clone()));
        v
    }
}
