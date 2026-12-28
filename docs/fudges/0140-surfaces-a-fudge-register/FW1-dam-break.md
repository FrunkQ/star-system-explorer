| Where | Instead of the physics | Why (as the code or log says) | Real physics to replace it | Status |
|---|---|---|---|---|
| FW1-dam-break: block `sse.surface.dam_break`, `crates/sse-surface/src/flood.rs`, `floodMesh` in `packages/renderer/src/ground-dam.ts` | A wall that gives way goes all at once and all of it, takes the standing trees with it, and is drawn at its highest with the lake still full | A thin concrete arch does fail in minutes; the gap an earth dam wears is slower and narrower | The breach's own growth by what the wall is made of, and the lake falling as it empties | Open |
