# YD0 and YD1: the part and design formats, and the check

Thread "Build the Yard's part and design formats" (Opus, 8 Dec 2026). Design `handover/design/SSE4-parts-yard-design.md`
(the Yard, track YD), accepted by Alex 8 Dec 2026 01:00 UTC ("Yes to all recs"). Agreed before writing with "Build one
settings door for packs" (ids, the `designs` key, fingerprints), "Give ships one design record" (one record, `does.sense`
for SN1's sensor parts) and "Make the V3 importer carry GM content" (the rename; `year` wanted).

## YD0: formats

- **`sse.part/1`** (`crates/sse-nav/src/part.rs`): the base-parts record frozen and strict. Every field on main is listed
  (`id, name, kind, alone, figures, points, shape, scale, advance, level, era, year, maker, credit, fuels, energy_from,
  engine, wall_material, weapon, to_read, check, size_src`) plus the design's additions: `rules` (the app's `ShapeRule`:
  `{kind, v, why, src}`, kinds keep_away, shadow_cone, pusher_plate, radiator_area, clear_view, couches_past_g), `does`
  (`sense`: a sensor kind id; `fitting` and `count`), `surface`, `cost` (`{v, unit}`, shown, never summed), `licence`,
  `where` (a fictional part's answers to base-tech's four questions). Unknown fields are refused at every level, so the
  settings door refuses a pack whose part does not read. `Part::check` holds kinds, hints, places, lines and marks to
  lists, numbers finite, sizes above zero, caps (64 points, 64 profile points, 64 figures, 32 rules, text lengths, no
  control characters). Ids follow the pack contract (bare in `sse.*`, under the maker segment otherwise); base-parts
  keeps its 68 ids.
- Shared cases: `tests/formats/sse.part-1.json` (`base` plus `set` per case), read by `crates/sse-nav/src/part_tests.rs`;
  the Yard and the store read the same file when their checkers land. Every shipped part (base-parts 68, Sol today
  1,228) reads.
- Sol today: eight GCAT stages with no size (carrier aircraft, interstages) had zero length and radius; they get a 1 m
  stand-in shape, said in `shape_src`, in `builds/rockets.json` and in `scripts/spaceflight/build_rockets.py`.
- Pack caps: 5,000 parts and 500 designs (the design said 500 parts; Sol today holds about 1,230).
- **`sse.design/1`** (`crates/sse-nav/src/design.rs`, was `sse.ship.design/1` from SD1): one record for ships,
  stations and land structures. `made.ship` is now `made.stated` (the same Ship record, with optional `marks` per figure:
  `authored` or `imported`). New: `about`, `year`, `ladder`, `level`, `parts_from` (`{id, version, fingerprint}`),
  `fit_out` (`{crew, fittings, shield_g_cm2}`), `compound`, `paint`. `Design::ship_or_build` is what `ship_sums` reads.
- `keep_design` of a build fills `parts_from` from the loaded stack (`id@version#hex`, the same string as
  `PackManifest::fingerprint`) when the design gives none; `ship_sums` reads a design at its own `year` unless asked
  another.
- **Pack key `designs`** (pack-contents row, by id, physics, read by the kernel, no floor): a set's designs, read through
  `ShipParts` on the settings door (a design that does not read refuses its pack); `ship_sums {design}` falls back to a
  pack's design when the campaign keeps none of that id. `ShipParts.from_pack` maps each part to its pack.
- **Look fields reserved** (design section 10, 8 Dec): `sse.part/1` takes optional `form` (an object), `materials`
  (at most 16 objects) and `looks` (at most 16, named by entry id, each an object), each at most 64 KiB as JSON, read
  as opaque until YD9 and YD10 give `sse.form/1` and `sse.material/1` their readers. So the look adds to the format
  and never changes it. Three shared cases in `tests/formats/sse.part-1.json`.
- **Merged with main after PR 1062 (9 Dec):** LT1's light parts join the strict reader: kind `light`, a `light`
  block of non-negative numbers (`flux_lm`, `beam_deg`, `colour_k`, `efficacy_lm_w`) and `carried` (a walker's lamp,
  left out of the builder). The parts-yard area golden's one refusal line re-blessed because its kind list now names
  `light`; nothing else moved.

## YD1: `check_part` and `check_set`

`crates/sse-kernel/src/part_check.rs`, two read-only ops on the op table.

- Every figure is listed with where it comes from: `geometry` (volume and area, against the shape), `worked out`
  (derived), `stated`. Figures named as a base-tech figure (`exhaust_km_s`, `plant_w_per_kg`, `radiator_k` and the rest)
  are judged by their cited marks; a part carrying an advance with none of its own is judged by the advance's.
- Verdict per figure: **fictional** past an applicable ceiling (with its law); **real** within what has been built:
  for a part whose fuel is known, within the built advances burning that fuel (a chemical engine is not vouched for by a
  nuclear one), else within a built mark; otherwise **plausible** (within a cited study, or past anything studied with
  no known law against it).
- The balances (`tech::balance_rows`, now `pub(crate)`) run on the part's own quantities and its leaned advances; a
  balance that does not close is fictional by arithmetic with the balance's sentence. A fictional part lists the four
  `fictional_where` questions with its own answers (Tech now keeps them).
- The part's fuel: its advance's, else the sheet's `fuel-<id>` mixture whose recipe is exactly the part's fuels (one
  general match: `["h2", "o2"]` is `hydrogen-oxygen`).
- Year: the palette's eras (`Palette.eras`, `era_of`) against the advance's level; ahead of its year names the first
  year that reaches it and the prototype way out.
- Stated figures no mark or balance reads are listed as `unjudged`, never guessed. Decorations say so. With no tech in
  the stack the declared floor (`base-tech`) judges.
- `check_set` reads a pack's palette and held parts and its designs: every part judged, verdict counts, the Fictional
  physics badge, each design summed with the set's parts on the stack in force (and marked fictional when it uses a
  fictional part), and format problems (names outside the maker segment, caps). Nothing is refused for its physics.

## Gates

- Area golden `tests/golden/areas/parts-yard.jsonl` (new area `tests/contract/areas/parts-yard.json`). Area
  `ship-sums.jsonl` moved on purpose: the format rename and `made.stated`, and the unknown-design message ("or carried
  by a pack"). Core `contract.jsonl` unchanged.
- Reach gate: the gate's shipped stack now includes `packs/base-tech` (the tech pack is physics a GM edits), and a
  block's `examples` are no longer nudged (they are test vectors the load checks, like a formula's atoms). With that
  `check_part` and `check_set` follow an edited stack. The balance checks read the speed of light from the sheet in
  force (`sse_physics::constant_or_base`), not the compiled sheet. `tech_reading` now runs in an area case (with tech
  loaded) and does not move because its one case asks for no figures: its line changed from `untested` to `still`, the
  count unchanged.
- Tech is now read through the settings door (`impl Settings for Tech`, key `tech`, floor base-tech), so the check never reads a built-in file of its own; one compiled-sheet site in tech.rs converted (side-door ledger shrunk).
- Settings door test: `designs`, like `builds` and `time`, is read only when a pack carries it.
- Gates seen red with the fix removed: the shared part cases (an unknown field read before the strict reader); the
  chemical engine at 5 km/s read Real (vouched for by the nuclear thermal mark) before the same-fuel rule.

## Next

- After SN1 merges: its `Part.sensor` becomes `does.sense` (agreed with "Give ships one design record").
- Tell the V3 importer when this merges (it writes `made.stated` with `imported` marks and a `year`).
- YD2: the bench in the Shipyard inside SSE4's Workshop, beside the ship builder (design 7.0; no separate shell), reading `check_part` live.
