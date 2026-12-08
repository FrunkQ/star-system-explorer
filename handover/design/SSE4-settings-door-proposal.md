# One settings door: proposal

**ACCEPTED by Alex, 6 Dec 2026 18:56 UTC ("Yes to all"): all three questions in section 7 as recommended.** Built as track SD; status `handover/status/settings-door.md`, first package log `handover/packages/SD1-settings-door.md`.

**ACCEPTED by Alex, 6 Dec 2026 18:56 UTC: "Yes to all"** (cmsg_01GfHXPYo5jriztTyorb19BH6JhHRPXpXd6HojCek6VSKE), read as yes to the recommendation and to each of the three questions at the end. Builder thread: "Build one settings door for packs".

6 December 2026. Thread "Review architecture for duplicated systems" (Fable). A proposal with a recommendation and a size. No code was changed. Facts were read from main `e1517770`; the full key table (86 keys) is in project files `sse4/audits/third-pass-reads/settings-keys.md`, and the fact report is `settings-door-facts.md` beside it. The built key table lives in `crates/sse-pack/pack-contents.json` (`keys`).

## 1. The fault in one paragraph

A pack is meant to be how anyone changes how the universe works. Today a pack you load changes some answers and not others, and nothing tells you which. Weather, the surface survey, climate, light, cosmology, life and most of navigation read the copy of the base pack that is built into the kernel, whatever is loaded. Screens do the same from the other side: thirteen files fetch `packs/*.json` by address, about 24 times, so the ship builder, the station picture, the system edit screen and the clock never see a campaign pack either. The intended door exists (`sse_physics::settings`) and is used at 9 places for 6 keys.

## 2. Why it happens (read from the code)

1. **The kernel throws the packs away after loading.** `load_stack` resolves the packs, pulls out 18 hand-written families into `Observe`, and keeps no manifest. An op that runs later has nothing to ask, so it parses the built-in file.
2. **Settings live in an untyped bag.** `provides.other` is a map of key to JSON. `sse_pack::resolve` never looks inside it. Each crate has its own `from_packs` loader, and each chose its own layering.
3. **There are eight layering rules, not one.** Top pack wins whole; top wins with a silent fall back to built-in; absent means a Rust `Default`; union that refuses a duplicate; union where later replaces silently; union where an identical duplicate is allowed; views merged by id; and value by value with `replaces` (the sheet). Nothing declares which key uses which.
4. **The shipped app's stack is nearly empty of settings.** `stack.json` loads base-physics, base-time, base-reference, base-manifest and the demo data. Everything else reaches the kernel as a built-in file. The built-in packs are an undeclared floor.
5. **Three lists say what a key is, and disagree**: `NOT_PHYSICS` (9 keys), and the `what`, `neutral` and `one_at_a_time` lists in `pack-contents.json`. Seventeen keys are in no list.
6. **Numbers also hide outside packs**: 56 `impl Default` settings structs in Rust, three crate data files (`shielding.json`, `sol-field.json`, `hazard.json`), side files (`ground.json`, `landforms.json`), and 21 hand-written "in force, else shipped" sheet reads through `Reference::base()`.
7. **It is slow as well as wrong.** The weather op parses base-weather and base-climate on every call, and for a stack with no sheet builds the 550 KB reference again. Cosmos and voyage settings re-parse per call too. The door's own store holds raw CBOR and re-parses on each read. (Read from the code, not timed.) The speed thread has since timed it (4-core cloud, wasm in Node, one tour of every screen; `sse4/audits/slow-work-2026-12-06.md`): weather is 227 calls and 84 s, of which 19% is settings rebuilt from pack JSON (65 ms an ask, the 705 kB reference parsed about three times); `Reference::base()` costs 11 to 13 ms a call and `LightTable::base()` 23 ms.

## 3. The proposal

### 3.1 One key table

One table in `sse-pack`, one row per settings key:

| Column | Meaning |
|---|---|
| key | the name in `provides` |
| type | the Rust struct it parses to (or "screens only") |
| rule | one of three layering rules (3.2) |
| physics | whether it counts in the physics hash |
| read by | kernel, screens, or both |
| floor | which built-in pack supplies it when no loaded pack does |

This table replaces `NOT_PHYSICS`, the three lists in `pack-contents.json`, the 13 collect loops in `load_observe` and the per-crate layering choices. A key that is in a pack and not in the table is reported when the pack loads ("this pack carries `sensors`, which nothing reads"); six such keys exist today.

### 3.2 Three layering rules in place of eight

| Rule | For | Behaviour |
|---|---|---|
| **whole** | one settings block (weather, surface, light, nav, calendar) | the top pack that carries the key supplies the whole block |
| **by id** | lists and maps of things with ids (classes, rules, tech, names, tags, views) | all packs contribute; the same id twice is refused unless the later pack names it in `replaces`, or the two are identical |
| **by value** | the constants sheet | as today, value by value with `replaces` |

"Later replaces silently" and "absent means a Rust default" go. A pack that means to replace something says so, which is the rule flows and boxes already follow.

### 3.3 The floor is declared

The built-in packs become the declared bottom of every stack: the kernel resolves "built-in floor, then what was loaded". A loaded pack replaces a floor value; it cannot remove one. This is today's behaviour written down, so **every answer stays byte for byte the same** on every golden: 25 of the 42 contract stacks are `[base-physics]` alone and would otherwise find no weather or surface settings at all.

One thing does move, once: the **physics hash**. It would now cover the floor's values, which it should (today a change to built-in weather settings does not change the physics hash, so a cache keyed by it would serve stale answers). The hash is masked in the baked-result goldens; where it appears unmasked it is one deliberate reset, to queue with the others behind collapse R0.

### 3.4 Parsed once, typed, kept

`Physics` keeps each key parsed to its type when the stack loads. Ops read `physics::settings::<WeatherSettings>()` and get a shared, already-parsed value. This is the accessor the physics design names and nobody built.

- A block that does not parse **refuses that pack with the reason and the path**, and the load dialog offers to carry on without the pack. Today `time` swallows the error (`.ok()`) and `small_bodies` silently substitutes built-in.
- Per-call parsing goes; this is the speed thread's "weather re-parses per call" fixed at the root.
- The 18 fields of `Observe`, `Kernel.time`, `Kernel.water_zone` and `Kernel.codes` become typed reads of the same store.

### 3.5 Screens ask the session

One session method, `session.settings(key)`, backed by one read-only op, returns the merged value for a key, cached by stack hash. Every `fetch("packs/…")` in a screen becomes that call. Then:

- a campaign pack's ship parts, station shapes, palettes and atlas editions reach the screens that use them (today they cannot);
- the second download of the built-in packs (`public/packs/*.json`, beside the hashed files the kernel loads) is deleted, which answers "save space" directly;
- `session.stack()` stops cloning every pack per call for screens that want one key.

### 3.6 Numbers come home, as touched

The 56 Rust `Default` settings, the three crate data files and the two side files move into their floor pack under a key, each when its area is next touched (this is the standing rule ER6, which has had no owner). The 21 `Reference::base()` reads fold into one `constant_or_shipped` (two identical copies exist) and then into ER4's fast table.

### 3.7 Two checks, shrink-only

- A lint that counts built-in settings reads in Rust (`scenario::settings()`, `::base()`, `include_str!` of a pack, `impl Default for …Settings`). The existing side-door ledger misses three of these four forms.
- A lint that counts `packs/` fetches in TypeScript.

Both only ever go down, and reach zero.

## 4. Order and size

| Package | What | Size | Goldens |
|---|---|---|---|
| SD1 | Key table, three rules, declared floor, typed store with refusal on a bad block; `Observe` reads from it. No op changes yet. | About 10 files (sse-pack, sse-physics, kernel load path) | Answers none. Physics hash once. |
| SD2 | Weather: all five keys through the door; per-call parsing gone | About 6 files | None (floor equals built-in) |
| SD3 | Surface and climate: 14 kernel sites, the two `serde(skip)` climate fields | About 12 files | None |
| SD4 | Light, fog, nav, voyage, cosmology, cosmos, life, small bodies, Sol data | About 20 files | None |
| SD5 | `session.settings(key)`; 24 screen fetches replaced; second download deleted | About 16 files | None; browser tests for the builder, station and edit screens |
| SD6 | Defaults, crate data and side files into packs; one sheet fall-back | Rolling, by area | None if values are copied exactly |

SD1 is the only part with design risk. SD2 to SD5 are mechanical and can be split across builders once SD1 is in. The whole is large: about 80 Rust sites and 24 TypeScript sites.

**New test that proves the point**: a fixture pack that changes one number in each family (one weather number, one surface number, one light number, and so on), and one test per family that the answer moves. Today that test would fail for weather, survey, climate, light, cosmology, life and voyages.

## 5. Who it touches

- **Op table builder**: SD1 touches `load_stack` only; SD2 to SD4 touch op bodies. Take SD1 first, then go area by area behind the op table's moves.
- **Kept-results store**: needs the physics hash to be honest (3.3) before results are keyed on it. SD1 should land before that store keys anything by physics hash.
- **Speed thread**: SD2 removes the per-call parsing they listed.
- **Collapse engine**: its tuning ("one system with external parameters") should be keys in this table from the start.
- **Reach packages ER3 to ER10**: this is ER6 given a shape and an owner; ER4 (sheet fast table) and ER7 (caches keyed by physics hash) sit either side of it.

## 6. Recommendation

Build it, with SD1 as its own package and one owner (an Opus builder, "Build the one settings door"). It is the root of fault 13 in the audit, of half the "screens fetch round the stack" list, and of a measurable part of the weather wait.

## 7. Questions for Alex

1. **Three layering rules in place of eight, with "replace" always said out loud?** Recommended: yes.
2. **A settings block that does not parse refuses that pack with the reason, and offers to load without it** (today two blocks fail silently and built-in is used)? Recommended: yes.
3. **The built-in packs are the declared floor under every stack: a pack can replace a floor value, never remove one?** Recommended: yes. It is today's behaviour, and it keeps every golden answer the same.
