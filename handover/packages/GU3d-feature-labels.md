# GU3d Feature labels and region scans

Thread "Label generated landforms for maps" (6 Dec 2026). Alex 6 Dec: generated features (cave systems, rivers,
lakes, mountains, volcanoes, prominent craters, stacks, rarer ones) carry an internal label so they can be marked
as a point of interest when discovered and named by players; "ensure anything is extensible", "even geo
features"; "is this efficient and fast?"; features are discovered organically (you scan what you face or send
probes to), remembered and instant afterwards; the GM's "chart this world" scans everything in the background with
a time estimate. Follows GU3c (`packages/GU3c-running-rivers.md`).

## The scheme (one identity for every generated feature)
- `id = "<kind>@<key>"`. The kind is any string: a landform row id, `river`, a cave kind (`lava-tube`, a passage
  row). The key is the feature's own place-derived whole numbers, so any read, from any window or scan size, gives
  the same id for everyone:
  - landform rows (stamped and below the floor): `<row>@<face>.<level>.<i>.<j>`, the keyed cell;
  - rivers: `river@<plate grid cells per face>.<stem-end cell>`;
  - caves (thread "Build caves as real passages", agreed): `<row>@<face>.<level>.<i>.<j>` for passage rows,
    `lava-tube@<field>.<i>.<j>.<t>` for tubes.
- Address: the body's address, child `feature:<id>` (S7's form). The register's own features (oceans, lakes,
  ranges, peaks, big craters, shields) keep their ids.
- `label: {id, address, kind, name, notable}` on every listed feature: `crates/sse-surface/src/named.rs`
  `Labeller::label(kind, group, key, |field| value)`, the one call every producer makes.
- Names: S7's namer keyed by the id. Pattern by kind from the landform table's `labels`, then S7's naming
  patterns, then "<word> <row name>" for a row, then `default`. Local names are not de-duplicated world-wide
  (the register's are).
- Notable (Alex 6 Dec, "yes": against the land round it, not a fixed size): `prominence`, the feature's height
  over the land's own bumps at its size (`landforms::relief_at`: the ground character's roughness at the floor
  grown by its Hurst exponent; every stamp and placed landform carries it as `relief_m`), at least 3 by default
  (fudge GU3d-notable). The table's `labels` by kind, then by group, then `default`: any `{field, at_least}`
  holding. Rivers keep a 20 m bankfull channel and caves a 1 km length. The broad land's tilt is left out (tried:
  a uniform slope hides nothing standing on it, and it made almost nothing on Mars notable).
- Known from the start (Alex 6 Dec, "yes", and "this a pack in the store"): a world's pack says how finely it is
  charted, the body fact `surface.charted_m`; base-sol carries it for Earth 30 m, Mars 15 m, the Moon 300 m,
  Mercury 500 m, Venus 400 m, Io and Callisto 3 km (about three pixels of each best near-global mosaic, fudge
  GU3d-charted). A label's `known` is its size (the rule's `charted_by` field, default `size_m`; rivers
  `channel_width_m`; caves never) against that fact, worked out at read time: no store. Any pack, or a GM by
  hand, can set the fact on any world.
- Renames, one path for every named thing (Alex 6 Dec, "players and GMs can rename any feature, just over type"):
  the kernel's general `rename` op on the feature's address (a typed `name.common` fact in the chronicle). The
  ground read and the survey's register show a typed name over every other (`survey::Record`, read with the date's
  facts and applied when a read is answered, so a rename costs no new survey). Players send the same as a
  `rename` intent (now a kernel built-in, the chart room's shape; the shared table seat may send it). S7's
  `options.renames` (a per-request list) remains as the fixture path with no universe; retire it once the
  interface types over names.
- Discovery (shared per universe): kept by the one collapse engine's keep op (`keep {address, reason}`, event
  `thing.keep`; thread "Build the one collapse engine", R0 then R3), agreed 6 Dec; who knows of it is the existing
  `set_known`. No keeper of this package's own.

## Land at a labelled feature
- Land's map snaps a press to 0.01 degrees (about 300 m on the Moon), so nobody could land at a cave mouth or any
  feature by clicking (found by "Build caves as real passages"). Now a picked spot reads the labelled features round
  it (two ground reads: keyed ones within 2.5 km from 5 m, stamped ones within 20 km from 1 km) and the card offers
  them ("Land at:", notable first, then nearest; `ui-contract` `nearbyFeatures`); choosing one lands at its own
  place under its name. A link can ask for one too: `landing_site.feature` and `.label` beside its exact lat/lon.
  `surface.e2e` presses the map, picks a feature and checks the site is the feature's.
- Land followed only its first site link (found by "Shoot the photoreal ladder on the PC"). Two causes, both fixed:
  the shell's `landSite` re-landed the stale `lastLanding` instead of a new link's `landing_site` (the link's
  hashchange set it, then a popstate read the old landing back), and Surface bound its GPU to the first canvas
  only, so a new world (which recreates the canvas inside `{#if tiles}`) drew blank. Now a link's site wins while
  its body matches, the GPU rebinds per canvas (`canvas[data-bound]`), and a site request waits until its world
  has loaded. `surface.e2e` follows a second link on the same world after a detour to the body page, and a link to
  another world; both steps time out with either fix removed.

## Region scans
- `read_ground_character`'s `site` with `min_size_m` at least the smallest stamped size (about 300 m; the read's
  error message names it per world) is a region scan: the window may be up to 500 km (`classes.max_scan_radius_m`),
  no keyed small features are placed, and it returns every stamped landform of that size or more in the window
  with labels, the rivers with labels, the register's features in the window (`features`, with their names), and
  `work: {region_cells, world_cells}`: candidate cells this scan visits and a whole-world chart of the same sizes
  would visit. Whole numbers, so a device turns them into its own time estimate; a chart is many region scans.
- No protocol change: the request is the same `site`; only the size limit depends on `min_size_m`.

## Speed (native, quick survey, after the survey itself)
- A cold region scan from 300 m: 5 km radius 12 ms, 25 km about 40 ms, 100 km 0.4 to 0.6 s (Mars, Earth, Io,
  Moon, Venus). From 1 km: 500 km radius 2 to 3 s. About 60 µs a candidate cell.
- A whole-world chart from 1 km: Mars and Io and the Moon about 8 and 2 million cells (about 8 and 2 minutes
  natively), Earth and Venus about 34 million (about 35 minutes). Wasm is slower. Fine as a background chart with
  progress (many scans off the page's thread), too slow to wait for. Lever if wanted: charting from 2 km is about
  4 times cheaper; the per-cell read (the coarse land under a candidate) is the cost to cut.
- `stamps_tests::cost_of_scanning_a_patch` (ignored) prints these.

## Where a new feature still needs code
- A new row (where, how many, how big, shape, label, notability) is data only, by us or a pack.
- New shapes (the profile library, `landforms::SHAPES`), new `where` fields (`FIELDS`), new facing rules, and
  new kinds of producer (rivers, caves) need code. Materials, bedforms and cracks named by rows must be ones the
  kernel knows.

## Open (for Alex, not decided here)
- Discovery state (which features a campaign or player has found) and the map marker are interface and save
  work for later; the ids are stable, so a kept list per world in the universe file is enough.
- Answered 6 Dec: real worlds start with features known, from their pack's `surface.charted_m`; discovery is
  shared per universe.

## Goldens
- 6 Dec, prominence and known: core moves one line (`intents_listed`: the `rename` built-in and the GM's may-send
  list); areas `ground` and `landforms` gain `relief_m`, `label.known` and prominence-based `notable`.
- Core: unmoved. Area `ground`: site reads gain labels; three region-scan cases (Io 50 km from 400 m, Mars 200 km
  and Earth 100 km from 1 km). Area `landforms`: site reads gain labels.
