# Status: one kept-results store (track KR, package KR2)

Owner thread: "Design the kept-results store" (Fable, design only, opened 2 Dec 2026) for the note. Builder: not named yet.
Design: `design/SSE4-kept-results-design.md`, **proposed 2 Dec 2026, waiting for Alex's answers to its section 11**.
The rest of track KR (KR0, KR1, KR5, KR6) belongs to the speed plan's thread, "Assess speed for real-time pictures".
KR is a code only, never shown in the product.

Only the owner thread edits this file until a builder is named; the builder then keeps the rows.

What it is: one crate, `sse-kept`. A stage is a plain function from one typed record to one result, filed under the
hash of the record, the physics in force and the kernel build. A date reaches a stage only after it is snapped to the
stage's time grain (its own time `tau` times a stated fraction, on a ladder of powers of two seconds from the
universe's present), so keeping can change how long an answer takes and never what it is. Every answer carries its
key and the date it is good until. Asked for by Alex 2 Dec 2026 ("save the middle work", "timeframe relevance", "one
simple general system").

| Package | State | Log |
|---|---|---|
| KR2 design | written, on branch `claude/project-thread-d0mbuh`; rides in the KR2a PR (no documents-only PRs) | |
| KR2a the crate, the checks, first stage `surface.envelope` | not started | |
| KR2b orbit atlas, survey, climate, land, baked tables; grain rows; the keep-on run in CI | not started; core golden, small and on purpose (design section 7) | |
| KR2c "good until" on answers, the one screen store, "Keep nothing" | not started | |
| KR3 sky and halo walk kept and saved | not started | |
| KR4 picture workers with no universe | not started | |
| KR7 lines and grains for the rest | as each is built | |

Timing (Alex, 2 Dec 2026 14:49 UTC, cmsg_01GfHXPYo5jriztTyorb19BHLotYPUCnFNMPQJfZJs9tLn): "all the speed is meaningless until we have the full physics and
render running. No point in tuning something half built, so aim for low hanging fruit initially." So the store is a
finished design and is **not built yet**. Low-hanging fixes that stand alone and need no store, offered to KR1: keep the
halo walk between calls (F4), build the Orbit atlas at the date its key rounds to (F1), size the climate keep to the
system and round its date (F3). A wait shown "in universe" (the navigation computer seen building routes) is fine.

Known before building: four faults in today's keeps (design section 2, F1 to F4), read from the code and not yet run.
