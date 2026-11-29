# TF2: the nested supernova draw and the region read

Thread "Flash supernovae on large maps", 29 Nov 2026. Coordinator's yes to the change of draw, 29 Nov 12:32 (routine kernel change; one set of events for maps and site histories, no map-only stream).

## Why

G6 drew supernovae and kilonovae per 100 pc cell per 10 Myr bin, each cell keyed on its own. A whole disc is about 2.5 million cells: measured 17 s a bin natively for the rates alone and 37 s with the draws (460,000 events a bin). A map cannot find the cells with an event in a year without visiting them all.

## What changed

- New `crates/sse-cosmos/src/event_tree.rs`. One keyed Poisson count per galaxy per 100 Myr root over the disc's box (the rings' outer edge, eight thick-disc scale heights up and down). The count is split binomially, again and again: across time when a part's span at `tree_pc_per_myr` (20 pc a Myr) is longer than its longest side, each half taking half; otherwise across its longest side, weighted by each half's expected events. A part is a leaf at 64 events or fewer. In a leaf each event takes its kind from the leaf's expected counts, a time uniformly, a height from its kind's vertical profile exactly, and a place across by rejection against the local rate (rings, arm, texture). Draws are keyed on the root's address and indexed by the part's path, so any reader in any order gets the same events.
- `Events::tree_events`, `tree_events_kept` (space weights kept in a memo per galaxy), `tree_expected`, `tree_box`. `exposure` now asks the tree for the boxes the site's path sweeps each 10 Myr; `cell_events` and `expected_cell` are gone, and so is `sn_cell_pc`.
- New pack settings (`base-cosmology` events): `tree_root_myr` 100, `tree_pc_per_myr` 20, `tree_space_leaf` 64, `tree_min_pc` 25, `tree_min_myr` 1e-6, `tree_arm_pc` 2000, `tree_tries` 256. `before_bin` counts the root, which equals the burst bin, so edits still leave every 100 Myr before them unchanged.
- Kernel op `read_galaxy_events {from_myr, to_myr, centre_pc?, radius_pc?, limit?, kinds?}`: the home galaxy's supernovae, kilonovae and bursts in a window and region. Each burst lists the charted worlds (every star the campaign holds whole: slot stars and promoted stars) inside its jets, with distance, arrival by light time and whether it is within the lethal reach; a burst aimed at none shows as the core-collapse supernova it is (`shows_as`). Past `limit` expected events (default 20,000) it returns expected counts and rates only (`too_many`), for a glow by rate. Bursts alone (`kinds: ["gamma_ray_burst"]`) skip the supernova draw. Space weights are kept per galaxy in a thread-local memo (`cosmos::with_event_memo`, capped at 250,000 entries). Declared under `galaxy.events` in `packs/base-time` (TP4).
- Fudge TF-root-rate.

## Cost (native release, cloud container)

- Whole disc, first read of a root: about 0.16 s (space weights). Afterwards 0.10 s for 10,000 years, 0.14 s for 100,000 years (about 4,500 events), 0.5 s for a megayear (45,000 events).
- A site's history over 4.6 Gyr: 0.73 s (it was about a tenth of that on cells).
- The balance is `tree_pc_per_myr`: at 8, maps 1.3 s first read and the site 0.77 s; at 50, 0.63 s and 1.68 s. The main cost is the keyed draw itself (one hash per split); placements read the texture only when a point could still pass.

## Checks

- `g6_event_rates_follow_the_rings`: the disc's expected core-collapse rate is 3.85 per century against the rings' 3.78, Ia 0.786 against 0.775. Drawn against expected in a 400 x 100 x 400 pc block near the Sun over 1 Gyr: 1,333 core-collapse against 1,398, 151 Ia against 165 (4 sigma).
- New `tf2_a_map_and_a_site_read_the_same_supernovae`: a whole-disc read of 1,000 years against its expectation; every map event inside a 2 kpc box is in the box's 100 Myr read, identical, and the counts match both ways; asks in any order or grouping give the same events.
- `read_galaxy_events` has a chunk in `packages/ui-contract/src/perf-chunks.json` (Galaxy and cosmic web), which `perf.test.ts` requires of every new op; `npm run ui:test` and `ui:check` pass.
- New kernel test `a_map_s_events_are_the_site_history_s_events`: an adopted Sol's first supernova hit is on the whole-disc map of its megayear (70,149 events against 70,021 expected); over the star's life 34,669 bursts are drawn, 128 aimed at it, and the harmful aimed ones arriving in the window are exactly its history's burst hits (4); too-many and refusals.
- New area `transients` (`tests/contract/areas/transients.json`, golden `tests/golden/areas/transients.jsonl`).

## Goldens moved on purpose

- `tests/golden/galaxy-events.json` (crate): the ink-a-merger site's supernova hits change (core collapse 206 to 296 before the edit, 189 to 257 after; harmful 2 to 7 and 6). Rates unchanged, the events are new draws, and a site at the mid-plane now gets the rate at its own height: a cell's rate was read at its centre, 50 pc up, which undercounted the mid-plane by about a third (exp(-0.5) against the sphere's mean of about 0.8).
- `tests/golden/areas/grand-zoom.jsonl`: the site_history line (core collapse 16 to 10, Ia 0 to 2, harmful 0 to 1 over 100 Myr).
- `tests/golden/time.json`: manifest hash only (base-time's `galaxy.events` process now lists `read_galaxy_events`); the run digest, events and chronicle head are unchanged.
- The core contract does not move.

## Left

- TF3: a stream for each other galaxy (Galaxies nearby, the web).
- Kilonovae carry no jets yet.
- Charted worlds are the campaign's whole-held stars; home alone for other galaxies comes with TF3.
