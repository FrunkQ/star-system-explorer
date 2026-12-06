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
- Notable: the table's `labels` by kind, then by group (a row's shape, so every `passage` row shares one), then
  `default` (size at least 1 km or height at least 100 m): any `{field, at_least}` holding. Rivers: bankfull
  channel at least 20 m wide. Stacks from 20 m tall, sinkholes and pits from 100 m, cinder cones from 50 m.
- Renames and GM names: `Register::rename` accepts any `<kind>@<key>` id (it is found where it is read, so no
  register row is needed); `Register::name_over` gives the name it carries. So naming, discovery and map markers
  need nothing more from the kernel.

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
- Whether well-known real worlds (catalogued Mars) start with their features known.
- Whether discovery is per campaign or per player (Alex 6 Dec: a player's finds build everyone's view).

## Goldens
- Core: unmoved. Area `ground`: site reads gain labels; three region-scan cases (Io 50 km from 400 m, Mars 200 km
  and Earth 100 km from 1 km). Area `landforms`: site reads gain labels.
