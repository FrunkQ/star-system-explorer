| Where | Instead of the physics | Why (as the code or log says) | Real physics to replace it | Status |
|---|---|---|---|---|
| `crates/sse-surface/src/atlas.rs`, cliffs on coarse tiles | a cliff's face is drawn at least as wide as the tile can show; the drop is kept | a face 6 km wide falls between two samples of a far view and would shimmer | averaging heights over each sample | presentation, near views are true |
