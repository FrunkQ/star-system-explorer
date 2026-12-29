//! Room in memory, taken in big steps.
//!
//! The stock allocator asks the browser for memory 64 KiB at a time. Each ask costs the browser about 4 ms however
//! small it is (it hands out a new buffer and tidies up after the old one), so a sum that keeps 250 MiB of galaxies
//! asked 4,000 times and spent more time on that than on the galaxies. This asks for an eighth more than is in use, at
//! least [`STEP`], and gives it straight back to the allocator, which keeps it for what comes next.
use std::alloc::{GlobalAlloc, Layout, System};
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};

/// The least room asked for at once, bytes.
const STEP: usize = 16 << 20;

pub struct Room {
    /// Bytes in use.
    used: AtomicUsize,
    /// Bytes in use at which more is asked for.
    full: AtomicUsize,
}

impl Room {
    pub const fn new() -> Self {
        Room {
            used: AtomicUsize::new(0),
            full: AtomicUsize::new(0),
        }
    }

    fn take(&self, size: usize) {
        let used = self.used.fetch_add(size, Relaxed) + size;
        if used <= self.full.load(Relaxed) {
            return;
        }
        let step = STEP.max(used / 8);
        self.full.store(used + step, Relaxed);
        if let Ok(l) = Layout::from_size_align(size + step, 16) {
            // SAFETY: `l` is not empty, and what was given is given back with the layout it was asked by. A null (no
            // room for the step) is left alone: the ask itself may still fit.
            unsafe {
                let p = System.alloc(l);
                if !p.is_null() {
                    System.dealloc(p, l);
                }
            }
        }
    }

    fn give(&self, size: usize) {
        self.used.fetch_sub(size, Relaxed);
    }
}

// SAFETY: every call goes to the system allocator as it came; the counts beside it touch no memory it hands out.
unsafe impl GlobalAlloc for Room {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        self.take(l.size());
        unsafe { System.alloc(l) }
    }

    unsafe fn alloc_zeroed(&self, l: Layout) -> *mut u8 {
        self.take(l.size());
        unsafe { System.alloc_zeroed(l) }
    }

    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        self.give(l.size());
        unsafe { System.dealloc(p, l) }
    }

    unsafe fn realloc(&self, p: *mut u8, l: Layout, size: usize) -> *mut u8 {
        self.take(size);
        self.give(l.size());
        unsafe { System.realloc(p, l, size) }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn room_is_asked_for_in_big_steps_and_given_back() {
        let room = Room::new();
        let l = Layout::from_size_align(1000, 8).unwrap();
        let mut asks = 0;
        let mut held = Vec::new();
        for _ in 0..100_000 {
            let was = room.full.load(Relaxed);
            // SAFETY: a layout that is not empty, given back below with the same one.
            held.push(unsafe { room.alloc(l) });
            asks += usize::from(room.full.load(Relaxed) != was);
        }
        assert!(asks <= 6, "100 MB in {asks} asks");
        for p in held {
            assert!(!p.is_null());
            // SAFETY: from `alloc` above, with its layout.
            let p = unsafe { room.realloc(p, l, 2000) };
            unsafe { room.dealloc(p, Layout::from_size_align(2000, 8).unwrap()) };
        }
        assert_eq!(room.used.load(Relaxed), 0);
    }
}
