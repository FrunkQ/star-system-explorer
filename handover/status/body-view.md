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
| BV2 grown worlds read their facts: in `worlds_at` a grown world's stored facts win where they differ from what the run wrote at adoption (`adopt::facts_win` against `run_facts`): mass, solid radius (or radius), orbit size and stretch. So a hand edit to a grown world reaches its climate, ground and gravity (edits-reach requirement, `status/one-engine.md`; block-editing design row 10). An unedited world reads exactly as before. What only formation knows (makeup, formed date, mantle water) still comes from the run until BV3 writes it as facts | done, PR 1257 merged 20 Dec (c5699358) | `packages/BV2.md` |
| BV3 one builder for every world: adopt (`adopt::run_facts`) writes as facts what only formation knew (core and water shares, surface water, envelope share, formed date, magma end, mantle water, giant-impact share, heavy share, settled spin and tilt; each lone star's birth mass; the system's `c_o`/`k40`/`r_process`); `worlds_at` and `run_formation` build every world through `bodies_from_facts` on the body view, choosing `Climate::Star` for a world with a formed date and no typed temperature. `sse_surface::bodies_of`, `envelopes_of` and BV2's `facts_win` deleted. The star rule lets a row's own kind decide (a glowing grown giant is a planet). Moves `tests/golden/contract.jsonl` (new facts on adopt events; round-off elsewhere): core golden lane. The SI rename of `sse_surface::Body`'s fields (`mass_earth` 190 sites, `radius_earth` 64, `a_au` 274, 47 files) is churn and is its own later stage | done, PR 1259 merged 20 Dec (6f782181) | `packages/BV3.md` |
| BV4 the time crate on the view: one snapshot shape (`sse_time::epoch::Snapshot`/`StarNow`/`PlanetNow` are the protocol's `FateSnapshot`/`FateStar`/`FatePlanet`, TypeScript from `sse-time`'s `ts` feature; a snapshot carries `at_s`, a planet its address); one snapshot writer (`branch::snapshot_facts`) for the look-ahead's events and the write-back; moons step with their planet (`PlanetSpec.moons`, filled from the body view in `look_ahead` and `spec_from_facts`); a planet set loose is written `body.unbound` and leaves the readers (`BodyView::here`); `spec_from_facts` on the body view's star and host rules. Core golden unmoved; `time.json` and `time-generated.json` digests move | done, PR 1260 merged 20 Dec (eb3aca42) | `packages/BV4.md` |
| BV5 light, nav and rings: one compact-body shape (`sse_light::feed::Compact`, flattened into `FeedAsk` and `PathsAsk`, carried by `sse_time::flow::DiscAsk` as a `FeedAsk`); `sse_time::flow::StarNow` renamed `PairStar`; NAV's worlds read through `Bodies` (mass, day, `body.magnetic_moment`, the star; a world not `here()` left out); a `ring_structure` ask whose `key` names a world in the open universe takes its host and moons from that world's row (`RingHost::of`, `ring::host_and_sculptors`) | built, PR open | `packages/BV5.md` |
| BV5b a small body is a body: its temperature through the same door as a world's, placed on its orbit by the kernel | after BV5 | |
| BV6 giants as computed depth, not a fork: `deep_envelope` read from the view once; weather's banded-giant pipeline chosen by the computed envelope, not the regime label | after BV5; with the giants threads | |
