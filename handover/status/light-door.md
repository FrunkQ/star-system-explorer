# Status: the light door (track LD)

Owner thread: "Build one shared light door" (opened 29 Nov 2026). Design: `handover/design/SSE4-megastructures-design.md` sections 9, 10.1, 10.2 and 15 (Alex, 29 Nov: "Yes to all").

Only the owner thread edits this file. Logs are in `handover/packages/`. Index and standing rules: `handover/START-HERE.md`.

## The method (one way, no second)
`crates/sse-light-door`: every reader of starlight at a place asks `Door::w_m2` / `Door::light_at` for a band, with its sources (light at the date, distance) and the law (the block `sse.climate.insolation` in force, or `inverse_square` where no physics is in force; the two agree to the last bit). Slots: `Between` (what is in the way, per band, one source or all) and `Added` (light added at the place, per band). Local shade stays in `sse-climate/src/shade.rs`, read after the door.

**Standing rule:** no new code works out light at a place for itself. Ledger `handover/packages/LD-light-sites.txt` (12 sites in 8 files at LD1), may only shrink; `scripts/audit-light-door.py`, in `scripts/check.sh` and CI.

| Package | State | Log |
|---|---|---|
| LD1 the door, today's sums exactly, the ledger and the rule | done (this PR); 10 sites moved, no golden moved | packages/LD1.md |
| LD2 additive light: SH2 ringshine and SH3 planetshine as its first users; the climate takes the world's door | queued (shade thread, per the design) | |
| Ledger sites left: XUV and visible bands from the sheet (formation, survey), the Earth-unit ratios (an area re-bless each), galaxies at cosmological distance | as each owner touches them | packages/LD1.md |
