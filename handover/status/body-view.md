# Status: the one body view (track BV)

Owner thread: "Build the one body view" (Opus, 19 Dec 2026), step five of the spring clean Alex agreed on 16 Dec
2026 and started on 19 Dec ("Yes. Rip out redundant code. We need the space back.").

What it is: architecture review row 4 (project file `sse4/audits/duplicated-systems-2026-12-06.md`) and collapse R5
(`status/one-engine.md`): one SI body view built once from the facts, with an orbit round any host, read by every
crate. A small body is a body, a ring is a part of its host, envelope depth is computed, class is only a label. It is
NOT the screen side: the Body screen, side globe and card globe already draw through one world stage (STG1 to STG3,
`status/world-stage.md`).

Size, honestly: the kernel-trim audit (row 8) puts this at "small for size, large for upkeep". Each stage deletes
the code it replaces; most of the space Alex asked for comes from the separate removal thread.

The ledger: `scripts/audit-old-shapes.py`, kind `bodies` (23 structs carrying a body's own mass and radius on
19 Dec). A stage that moves a crate onto the view runs `--shrink`. The view itself holds no copy of a stored fact:
mass and radius are read from the row through `BodyView::mass_kg()` / `radius_m()`, never kept in fields.

Only the owner thread edits this file. One row per package, updated in the same pull request.

| Package | State | Log |
|---|---|---|
| BV1 the record and the one host rule: `sse_core::body` (`Facts`, `Row`, `num`, `text`, `host_of`, `is_star`, `BodyView`, `Bodies` with `hosts`, `star_of`, `year_of`, `depth` at any depth); the kernel's readers moved onto it: climate's world list (`adopt::bodies_from_facts`, `shade_of`), orbit placing (`orbits::read_orbits`), stability's bodies, the naming scheme's kind read-off, withdraw's belongs-to walk. Fixes a moon of a moon taking its host moon's distance from the star. No stored answer meant to move | done, PR 1255 merged 20 Dec (7e9734b4) | `packages/BV1.md` |
| BV2 grown worlds read their facts: in `worlds_at` a grown world's stored facts win where they differ from what the run wrote at adoption (`adopt::facts_win` against `run_facts`): mass, solid radius (or radius), orbit size and stretch. So a hand edit to a grown world reaches its climate, ground and gravity (edits-reach requirement, `status/one-engine.md`; block-editing design row 10). An unedited world reads exactly as before. What only formation knows (makeup, formed date, mantle water) still comes from the run until BV3 writes it as facts | built, PR open | `packages/BV2.md` |
| BV3 one builder for every world: adopt (`adopt::run_facts`) writes as facts what `sse_surface::bodies_of` still reads from the run (core and water shares, surface water as `hydrosphere.water_mass`, envelope share, formed date, magma end, mantle water, giant-impact share, settled spin and tilt, `c_o`/`k40`/`r_process` from the inheritance, orbit angles); `worlds_at` then builds every system through `bodies_from_facts` on the body view, and `bodies_of` plus BV2's `facts_win` are deleted. Hard part: a grown world's climate is `Climate::Star` (its star's life line from its formed date, the other stars' light), a catalogued one `Climate::Fixed`; keep that by storing the formed date and choosing `Star` when it is present. Moves `tests/golden/contract.jsonl` (new facts on adopt events): core golden lane, granted by the coordinator 20 Dec once BV2 merged; check open PRs do not touch the file first. The SI rename of `sse_surface::Body`'s fields (`mass_earth` 190 sites, `radius_earth` 64, `a_au` 274, 47 files) is churn and is its own later stage, not BV3 | next (fresh thread) | |
| BV4 the time crate on the view: `StarNow`/`PlanetNow` and the protocol's `FateStar`/`FatePlanet` twins become one shape; moons step with their planets | after BV3; core golden lane | |
| BV5 light, nav and small bodies: `PathsAsk`/`FeedAsk` one compact-body shape, `NavBody` from the view, a small body is a body (its temperature through the same door, placed on its orbit by the kernel), rings and `RingHost` read their host's view | after BV4 | |
| BV6 giants as computed depth, not a fork: `deep_envelope` read from the view once; weather's banded-giant pipeline chosen by the computed envelope, not the regime label | after BV5; with the giants threads | |
