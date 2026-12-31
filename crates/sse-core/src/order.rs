//! One small stable sort for the whole kernel. The standard library builds a
//! whole sort for every element type and closure; here the merging is written
//! once, on places in the list, and each caller adds only its comparison.
//! Equal items keep their order, as with `slice::sort_by`.

use std::cmp::Ordering;

/// Lists this short are put in order by insertion.
const RUN: usize = 12;

/// The places of a list's items in sorted order, or nothing when the list is
/// in order already. `before(a, b)`: the item at `a` belongs strictly before
/// the one at `b`.
#[inline(never)]
fn places(n: usize, before: &mut dyn FnMut(usize, usize) -> bool) -> Option<Vec<u32>> {
    if !(1..n).any(|i| before(i, i - 1)) {
        return None;
    }
    let mut at: Vec<u32> = (0..n as u32).collect();
    for run in at.chunks_mut(RUN) {
        for i in 1..run.len() {
            let x = run[i];
            let mut j = i;
            while j > 0 && before(x as usize, run[j - 1] as usize) {
                run[j] = run[j - 1];
                j -= 1;
            }
            run[j] = x;
        }
    }
    let mut width = RUN;
    let mut to: Vec<u32> = Vec::with_capacity(n);
    while width < n {
        to.clear();
        for pair in at.chunks(2 * width) {
            let (l, r) = pair.split_at(width.min(pair.len()));
            if r.is_empty() || !before(r[0] as usize, l[l.len() - 1] as usize) {
                to.extend_from_slice(pair);
                continue;
            }
            let (mut i, mut j) = (0, 0);
            while i < l.len() && j < r.len() {
                if before(r[j] as usize, l[i] as usize) {
                    to.push(r[j]);
                    j += 1;
                } else {
                    to.push(l[i]);
                    i += 1;
                }
            }
            to.extend_from_slice(&l[i..]);
            to.extend_from_slice(&r[j..]);
        }
        std::mem::swap(&mut at, &mut to);
        width *= 2;
    }
    Some(at)
}

/// Move each item to its place, one swap an item.
fn put<T>(list: &mut [T], mut at: Vec<u32>) {
    for start in 0..at.len() {
        let mut here = start;
        loop {
            let from = at[here] as usize;
            at[here] = here as u32;
            if from == start {
                break;
            }
            list.swap(here, from);
            here = from;
        }
    }
}

/// The standard stable sorts, by the one small sort.
pub trait Order<T> {
    /// As `slice::sort`.
    fn order(&mut self)
    where
        T: Ord;
    /// As `slice::sort_by`.
    fn order_by(&mut self, by: impl FnMut(&T, &T) -> Ordering);
    /// As `slice::sort_by_key`.
    fn order_by_key<K: Ord>(&mut self, key: impl FnMut(&T) -> K);
}

impl<T> Order<T> for [T] {
    fn order(&mut self)
    where
        T: Ord,
    {
        self.order_by(T::cmp);
    }
    fn order_by(&mut self, mut by: impl FnMut(&T, &T) -> Ordering) {
        let at = places(self.len(), &mut |a, b| {
            by(&self[a], &self[b]) == Ordering::Less
        });
        if let Some(at) = at {
            put(self, at);
        }
    }
    fn order_by_key<K: Ord>(&mut self, mut key: impl FnMut(&T) -> K) {
        self.order_by(|a, b| key(a).cmp(&key(b)));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn it_orders_as_the_standard_stable_sort_does() {
        let mut x = 7u64;
        for n in (0..70).chain([100, 1000, 4097]) {
            for keys in [2u64, 10, 1 << 40] {
                let mut list: Vec<(u64, usize)> = (0..n)
                    .map(|i| {
                        x = x.wrapping_mul(6364136223846793005).wrapping_add(1);
                        ((x >> 20) % keys, i)
                    })
                    .collect();
                for _ in 0..2 {
                    let mut std = list.clone();
                    std.sort_by_key(|p| p.0);
                    list.order_by_key(|p| p.0);
                    assert_eq!(list, std, "{n} items, {keys} keys");
                    list.reverse();
                }
            }
        }
    }
}
