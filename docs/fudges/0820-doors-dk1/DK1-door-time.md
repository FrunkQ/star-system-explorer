| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| DK1-door-time | `DOOR_S` in `packages/renderer/src/doors.ts` and in `crates/sse-nav/src/doors.rs`, and `door_states` in `scripts/build-base-parts.py` | A door opens or shuts in 60 s, whatever its size | Something to begin with; a design changes it on its States tab | The time from the leaf's mass and size and the drive that moves it | Authored |
