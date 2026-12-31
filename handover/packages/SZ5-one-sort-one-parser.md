# SZ5: one sort and one text parser in the engine (31 Dec 2026)

Rust compiles a generic function again for every type and every crate that calls it. Two that the engine used everywhere
are now compiled once.

- **The sort.** `sse_core::order` (`crates/sse-core/src/order.rs`) merges places in the list, the same code for every
  caller; only the last step, moving the items, is per type. Equal items keep their order, exactly as the standard sort
  does, and its test compares the two.
- **The parser.** `sse_core::json::from_text` handed its text to a generic reader, so each crate had its own copy of the JSON
  parser. A plain function beside it now does the reading.

On main 8944e8a96: 25,325,536 bytes before (24.15 MiB), 23,471,070 after (22.38), so 1.77 MiB less.

No answer moved: the whole contract gives the same bytes before and after, and matches every golden.

Speed, in Node, the two kernels side by side on two cores each: the whole contract 324.8 s before and 330.8 after, one pass
each. The operations that looked slower in that pass (weather, star engines, planned pushes, entry sheets, descents) were
timed again with the cores swapped, and are level.

## For the next person

- In engine code write `.order()`, `.order_by()` and `.order_by_key()` (`use sse_core::order::Order as _;`), not `.sort…`, and read text
  through `sse_core::json`. A new standard sort works, it only costs a few KB each.
- `sse-cosmos/web.rs` keeps the standard sort on purpose: it sorts long lists of plain numbers while it places stars, and
  with the shared one those operations were about 10% slower. `Ctx::sort` in `sse-formation/violent.rs` is its own method.
- Tests, golden scenarios and crates outside the engine keep the standard sort.
- About 0.65 MiB of standard sorts is left, mostly inside `BTreeMap` and `BTreeSet`, when they are collected.
