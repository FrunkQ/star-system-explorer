# SSE4 fact names: one table, SI, namespaced

Launch review 3.5 (7 Dec 2026, Alex "yes to your recs"). A save holds facts and events; the fact
names and their units are what users' files, packs and links will hold for good. Before this there
was no list: about 340 written names, mixed units (`orbit.a_au` beside `orbit.semi_major_axis`,
`star.luminosity` in W from adoption and in L_sun from a committed look-ahead), and anyone could
write any name.

## The table

- **One file:** `crates/sse-record/fact-table.json` (in `sse_builtin`, read under every stack).
  Each row: `id`, `shape` (number, flag, choice, ref, text, list, map, any), `unit` (SI text for a
  number; `1` for a pure number; `rad` for angles), `on` (address kinds), `stability`, `describes`,
  optional `owner`, `choices`, `replaced_by`.
- **Families:** `*` is one name part, a trailing `**` one or more (`atmosphere.composition.*`,
  `tag.**`). Exact names win over families.
- **Stability:** `settled` (promised to packs, saves and the API), `settling` (meant to stay, may
  still change shape before launch), `internal` (bookkeeping, no promise), `deprecated` (still
  written, being retired; says what replaces it).
- **Lint (sse-record `facts.rs`, run on every load):** dotted lowercase names; a number carries an
  SI unit with no scale (`si_dimension`); a settled name carries no unit ending (`_m`, `_kg`,
  `_deg`, `_au`, ...); a settled choice lists its choices; a deprecated row names its replacement.
- **Kept kinds are facts too:** `provides.other.record.kept` rows join the table at load
  (`FactTable::with_kept`), with the same lint; one keeper per name.

## Who may declare what (same rule as the settings door)

- `sse.*` packs (built-ins and official packs) may use bare dotted names (`body.mass`).
- Any other pack declares under its maker segment: pack `acme.drives` declares `acme.*`.
- `local.<name>.*` for a pack not published; `sse.` is reserved.
- `misc.*` is the GM's free corner: never declared, always accepted.
- A pack declares names in `provides.other.facts` (`{about, kinds: [rows]}`), as Traveller does
  (`traveller.**`, game units, shape any).

## Where it is enforced

- **Authored writes, every build:** `set_authored`, `set_authored_batch` and branch sets refuse a
  name no pack declares (`unknown_fact`) and a value of the wrong shape or a non-finite number
  (`bad_value`), through `Kernel::facts()` and `check_fact` (kernel `lib.rs`).
- **Everything else, debug builds:** after each request, every fact name written into the
  chronicle or the record must be known, or the call panics with the name and the event kind
  (`gate_fact_names`). The whole test suite is therefore the table's check. An imported save
  (`import_chronicle`) is not gated: its events were written elsewhere.
- **TypeScript:** `packages/contracts/src/generated/facts.ts` (`FACTS`, `FACT_FAMILIES`,
  `factRow`), written by `cargo test -p sse-kernel` like `ops.ts`; CI's generated-folder diff keeps
  it current.

## Not fact names (left alone on purpose)

- **Quantity kinds** (921 in base-physics, `crates/sse-atoms`, `crates/sse-flow`): formula ports
  with their own SI dimension. Some ids match fact names (`star.radius`, `planet.bond_albedo`);
  flows keep them.
- **Op answer fields** (`a_au`, `mass_kg` in a response): the op table's (DR2 typed args).
- **Display models:** the chart room's scene rows (`kestrel.scene.json`: `mass_earth`, `a_au`),
  translated to facts at the door (ui-contract `clip.ts`); the surface track's derived
  `QUANTITIES`; the classic scheme's subject features (`has_ring_child`).
- **Envelope fields** are fact names (they become each child's facts), so they may now be dotted
  (`sse-resolve` `check_field_name`).

## Adding a name

Add a row to `fact-table.json` (or to your pack's `provides.other.facts`), SI unit, no unit in the
name, honest stability. If the debug gate names a write you did not expect, the write is the bug
more often than the table.

## The move (FR1)

Renames and SI conversions were made by a re-runnable script (project files
`sse4/facts/rename-facts.py`), then hand edits where a value is converted in code; the mapping and
the faults it fixed are in `handover/packages/FR1-fact-registry.md`.
