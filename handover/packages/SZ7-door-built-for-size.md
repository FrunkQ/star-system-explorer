# SZ7: the door crate is built for size (2 Jan 2027)

`sse-kernel` holds the door to the engine and the code that joins the engines, and it was the largest single part of the
kernel file (6.7 of 23.0 MiB of code). It is now built at `opt-level = "s"`, as the other slow-path crates are. Alex had said
"not yet" to this until its speed was known; on 2 Jan he chose "Yes, do it now" on the numbers below. The crates that do the
physics stay at `opt-level = 2`.

Measured on 67a7fdeef, the same commit built both ways:

| | Before | After |
|---|---|---|
| Kernel | 25,382,788 bytes (24.21 MiB) | 22,900,460 (21.84 MiB) |
| Gzipped | 8.99 MB | 8.12 MB |
| Whole contract in Node, two runs, cores swapped | 196.6 and 198.7 s | 197.7 and 202.5 s |
| Land on a world walk (desktop and phone) in Chromium, mean of four | 40.2 s | 39.8 s |

Every golden matched and the hash of all answers is the same. Of the 67 ops that take over 60 ms, two were more than 5% slower:
`figures` (130 to 153 ms) and `read_limb` (172 to 195 ms). Timed in the cloud, not on the PC.

## For the next person

- If an op in this crate is found slow, move its loop into the engine crate it belongs to, which is built for speed.
- Next, with more handwork: about 0.7 MiB is the standard sort inside `collect` into a `BTreeMap` or `BTreeSet`, 154 copies.
