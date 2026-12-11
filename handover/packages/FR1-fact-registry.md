# FR1 One fact name registry

Thread "Build the fact name registry" (7 Dec 2026), launch review item 3.5 (project file
`sse4/audits/what-locks-in-at-launch-2026-12-07.md`; Alex 7 Dec 15:00 "yes to your recs").
Design: `handover/design/SSE4-fact-names.md`. List as found:
`sse4/facts/fact-names-as-found-2026-12-07.md` (project files).

## Before
A save holds facts and events, so fact names and their units are what users' files will hold for
good. There was no list. About 340 names were written (found by logging every
`sse_chronicle::Event::new` over the whole test suite), with unit endings (`orbit.a_au`,
`body.obliquity_deg`, `fuel.propellant_t`), flat chart-room names that production never stores
(`mass_earth`, `surface_k`), and the same quantity in different units under one name. Any pack or
GM could write any name.

## After
- **One table**, `crates/sse-record/fact-table.json`: each name's meaning, SI unit, shape, address
  kinds and stability. Families with `*` and `**`. Lint on every load (`sse-record` `facts.rs`).
- **Packs extend it** in `provides.other.facts`, under their maker segment; `sse.` is reserved;
  `misc.*` is the GM's free corner. Kept kinds join the table, one keeper per name. Traveller
  declares `traveller.**`.
- **Enforced:** authored writes refuse an unknown name (`unknown_fact`) or a bad value
  (`bad_value`) in every build; in debug builds every chronicle and record write of every request
  is checked (`gate_fact_names`), so the whole suite holds the kernel's own writes to the table.
- **TypeScript:** `packages/contracts/src/generated/facts.ts`, written by the kernel's tests.
- **Renames and SI**, by the re-runnable script `sse4/facts/rename-facts.py` (project files) plus
  hand edits kept as a patch beside it. The old to new mapping is the script's `DOTTED`, `TAILS`,
  `PREFIX`, `FLAT` and `DOC_FLAT` tables; values carrying a scale were converted where written.

## Mixed-unit faults fixed (real bugs)
- **Aged stars:** `sse-time` `branch.rs` evolve events wrote `star.luminosity` in L_sun,
  `star.mass`/`star.radius` in solar units, `orbit.a` in au and `orbit.i` in degrees, beside
  adoption's SI facts; a committed look-ahead left a Sun of 1 W. They now write adoption's names
  in SI (`body.mass`, `body.radius`, `orbit.semi_major_axis`, `orbit.inclination`). Test:
  `crates/sse-kernel/src/fact_units_tests.rs`.
- **Hooks:** "backwards sun" and "on its side" compared `body.obliquity` (radians) with degrees.
- **Chart-room names in rules:** hooks and universe-pack rules read `mass_earth`, `a_au`,
  `surface_k`, which only kernel tests ever wrote; they now read the stored SI facts.
- **Frame:** `system.frame.*_deg` held radians; now `system.frame.pole_l` and so on, radians.
- **Units now SI where written:** mining rate (kg/s), fuel levels (kg; op arguments and answers
  stay in tonnes), partial pressures (Pa), radiation dose (Gy/s), galactic origin (s, m, rad),
  age shift (s), cluster masses (kg), cohort ages (s), V3 import water (kg) and epoch (s), Sol's
  water (kg).
- **Test helper:** the Sol sheet's degrees now go in as radians in `universe_pack_tests::sol_with`.
- **GM card edits:** a card row's edit (`a_au`, `mass_earth`, `surface_k`) went into the save under the
  display name, in display units. It now goes in as the fact it shows, in SI
  (`ui-contract` `intent.ts` `factOfSceneField`, applied by the session before `send_intent`, since
  the kernel now builds the request from the intent).
- **Players' side:** the shipped player data pack, its vocabularies, the player screens and the
  Atlas editions and notes named `mass_kg`, `kind`, `size_class`, `luminosity_w`, `hazards`, which
  production never stores; they now name `body.mass`, `body.kind`, `body.size_label`,
  `star.luminosity`, `story.hazards` (and `planet.*` joins the scanned tier, where surface
  temperature now lives). Construct fact words take their unit from the table.
- **Bare names:** `class` (the GM's class word) joins `name`, `parent`, `withdrawn` and
  `description` as an undotted name. An imported save (`import_chronicle`) is not gated: its events
  were written elsewhere.

## Re-run on main after PR 1027 (11 Dec)
Main merged into the branch; main's goldens taken, then re-blessed. The script renamed what main
added (`campaign.now_s`, `system.birth_s`, `system.age_shift_myr`, `time.j2000_from_present_s` to
`time.j2000_from_present`, `surface.charted_m`, `life.born_s`, `fuel.*_t`). By hand:
- **Fly plans:** `fly` wrote each leg's planned tank level in tonnes into `fuel.propellant`, which
  holds kg; now converted. `orders.max_leg_days` (kept kind, unit `d`, which no reader knows) is
  `orders.max_leg` in seconds.
- **Hand-made places:** `place.lat`/`place.lon` were written in degrees; now radians (the surface
  view converts on the way in and the places list on the way out). Rows added for `place.*`,
  `feature.kind` and `surface.heights` (measured heights id).
- Hooks and universe pack generators printed the old `rules` key and stopped after one pack; fixed.
- CI's browser tests found three more on the players' side: the GM's own pictures (`picture.own`,
  `picture.shown`) and colourant factors had no rows; the story finder's starter sifters read flat
  `hazards`/`resources`; the player table's default columns and the player text read `mass_kg`,
  `size_class`, `kind`. All now name table facts.

## Goldens moved, and why
Every move is a rename or an SI conversion of stored facts (names are inside hashed events), or a
draw keyed by a renamed field; no physics changed except the faults above.
- Core `tests/golden/contract.jsonl`: fact names in requests and answers; `albedo`, `kind`,
  `mass_kg` and the other flat names in the Tarn scene become table names.
- Areas: renamed facts in compound, budgets (fuel in kg), tables, stars and the rest.
- Crate goldens (observe, sift, classify, resolve, cosmos and its envelope fixture, formation,
  place, codes, surface, life signatures, time): renamed facts inside hashed events and envelopes;
  `sift` hit count moves because the fixture's envelope field `metallicity` is now `star.feh` and
  draws are keyed by field name.
- The aged-Sun fault moves `sse-time` goldens: stars evolved by a look-ahead now carry SI values.

## Not done here
- Op answer fields (`a_au`, `mass_kg` in responses): op table thread, DR2 and DR9a.
- Generator epoch: main has no epoch files yet (11 Dec). The field draw and identity PR adds them and
  re-blesses after this one, so its first epoch file covers this golden move (told to that thread).
