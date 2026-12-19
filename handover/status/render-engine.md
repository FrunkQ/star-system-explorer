# Status: one render engine (track UR)

Design: `design/SSE4-one-render-engine-design.md` (accepted by Alex 18 Dec 2026). Packages are built by several
threads; each updates its own row in the same pull request. Index and standing rules: `handover/START-HERE.md`.

| Package | State | Log |
|---|---|---|
| UR1 Light finished (shaped emitters, the web's glow shaped by its matter) | done (PR 1245); also in `cosmic-web.md` | packages/UR1.md |
| UR2a the galaxy on Light: kernel `scene_node` (E1, galaxy part) with light by ring, bulge and remains in SI; Galaxy 3D True as one metered light cloud showing its history; Galaxies nearby faces from the same light | done (this PR) | packages/UR2.md |
| UR2b line glow block; nebulae, comas, belt haze, star halos on Light; `sheets` and `glows` removed | next | |
| UR3 to UR9 | not started | |
