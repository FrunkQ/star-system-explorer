# The one collapse engine: record shape and level rows (R0 interface)

Status: **draft for agreement, 6 Dec 2026**, thread "Build the one collapse engine" (step R0 of
`handover/audits/one-collapse-logic-2026-12-06.md`). Code: `crates/sse-resolve/src/thing.rs` and
`level.rs`. This page is the contract the star map, rocks, landform labels and caves builders land
on. When the engine merges it says **stable** here and in `status/one-engine.md`.

Alex's ask (6 Dec): one system, tuned by external parameters, for turning anything statistical into
a specific kept thing at every level, each drawing from its parent's budget and carrying a history.

## 1. The words

- **Level**: one row of parameters in a pack. It says what a parent makes, how its children are
  keyed, counted, shared, placed and aged, and what makes one permanent. The physics that fills
  a rule in (a mass function, a size law) is a named **plug-in** in Rust or a formula in a pack,
  and it stays where it lives today.
- **Stub**: a Thing nobody has kept. It costs nothing to hold; it is rebuilt from its address,
  its level row and the seed whenever asked. Most things, at every level, are only ever stubs.
- **Keep**: write a Thing once, through one op, into the chronicle. From then on it is read back,
  never redrawn, so a later rule change cannot move it (`key_version`).
- **Pin**: a Thing supplied from outside (the GM, a catalogue, an import) that claims its share
  first; generated siblings give way.
- **Deed**: a dated change to a kept Thing (rename, edit, mined tonnes). Deeds stay exactly as
  they are today (the chronicle); they are not part of this engine.

## 2. The record: `Thing`

One shape for every resolved thing, from a galaxy to a rock.

| Field | Type | Meaning |
|---|---|---|
| `address` | Address | the one scheme (a star: `u:g3/cell:2.2.2/halo:3/cell:671_-1_0/sys:f137879k7`; a feature: `.../body:2/feature:rock@3.14.802.77`) |
| `level` | text | the id of the level row that made it (`star`, `rock`, `landform`, `cave`, ...) |
| `how` | `drawn` \| `pinned` \| `authored` \| `catalogued` | where it came from |
| `key_version` | whole number | the level row's key version when it was made; a kept Thing never moves when the rule changes |
| `kept_by` | list of `look` \| `name` \| `visit` \| `scan` \| `edit` \| `pin` | why it is kept (grows; never shrinks except by release) |
| `claims` | map stock id to whole units | its share of the parent's stock; empty for a level with no stock |
| `life` | `{born_s, ends_s}` or none | its whole life line in seconds from the origin; any date is a read of it |
| `causes` | list of event ids | the keyed events that made or changed it (both ends of a flow name each other) |
| `facts` | map of fact name to value | its own numbers, under its level's fact prefix (`star.*`, `rock.*`, `feature.*`) |

`below` (the envelope it hands its own children) is **not stored**: it is rebuilt from the row,
the address and `claims`, so a kept Thing costs only what makes it particular.

**How it is stored.** One chronicle event of kind `thing.keep`, timeless (it fixes the whole
life line), setting these facts at the address:

```
thing.level        text        thing.how         text
thing.key_version  int         thing.kept_by     [text]
claim.<stock id>   int         life.born_s       int      life.ends_s  int
<prefix>.<name>    the level's own facts
```

Keeping an already kept Thing for a new reason adds the reason only (one small event); keeping
it for the same reason again does nothing. A pin is the same event with `how` = `pinned`,
`authored` or `catalogued`. Release (unpin) writes nulls over the same fact names.

Read back with `sse_resolve::kept(state, address) -> Option<Thing>`; every kept Thing of a
level with `sse_resolve::kept_of(state, level)`.

## 3. The level row

Rows live in packs, one file per area (stars: `packs/base-cosmos/levels.json`; ground rows go in
`packs/base-surface/levels.json` when their builders add them). A row is JSON:

```json
{
  "id": "rock",
  "parent": "body",
  "child_kind": "feature",
  "key": { "family": "place32", "salt": "ROCK", "parts": ["face", "level", "i", "j"], "version": 1 },
  "stock": { "type": "none", "why": "scenery: a rock gains a budget and a history only when kept" },
  "count": { "plugin": "ground.rocks.golombek" },
  "share": { "plugin": "ground.rocks.golombek" },
  "place": { "plugin": "ground.rocks.golombek" },
  "life":  null,
  "flows": [],
  "keep_on": ["name", "visit", "scan", "edit"],
  "look_keeps": false,
  "facts": "rock",
  "below": null,
  "label": "rock@{face}.{level}.{i}.{j}"
}
```

| Field | Values |
|---|---|
| `key.family` | `keyed64`: the `sse-core` keyed draw (seed, address, stream, counter); the default. `place32`: the 32-bit place hash, `sse_core::draw::lane32` (FNV-1a of the body address, or `place_seed` with the universe seed folded in, then `fold` over the salt and the parts, lowbias32; `sse-surface/place_hash.rs` re-exports it), for anything the graphics card must repeat bit for bit |
| `key.version` | the level's own rule version, the same number as its stream suffix (stars: `cosmos.stars.v2`, so 2); bump when the rule's answers change; kept Things keep their old version and are read back, never redrawn. It is not the generator: `sse_core::draw::DRAW_ALGORITHM` names how every keyed number is made and changes all levels at once ("Replace the slow hash with a field draw"); a level's key version changes one level only |
| `stock.type` | `budgets` (exact whole units, `ids` named, closes to the unit), `expected` (a count from a rate that is not yet a share of the parent's mass; `why` names the package that will close it), `none` (honest scenery; `why` required) |
| `count`, `share`, `place`, `life` | `share`, `place` and `life` may be null (none); each is either a built-in data rule (the `CountSpec`, `PartitionSpec`, `FieldSpec`, `LifeSpec` forms `sse-resolve` already has) or `{"plugin": "<name>"}`, a named physics function registered by the crate that owns the physics |
| `flows` | `{ "name", "from": <level id>, "to": <level id>, "carries": [<stock id>] }`: dated transfers with two ends, carrying mass and turning together (section 3A). Names are unique across every row |
| `keep_on` | the deeds that keep a Thing of this level |
| `look_keeps` | `true` only where the thing would otherwise vanish (a star outside its time frame); otherwise a look never stores |
| `facts` | the fact prefix its own numbers go under |
| `below` | the level id its children come from, if any |
| `kinds`, `kinds_from` | which ids under this parent are this level's: the kinds by name, or a table whose rows are its kinds (`landforms`, `passages`, `regimes`); two rows may not claim one kind |
| `label` | the stable feature id pattern, where the level has one (GU3d's `<kind>@<key>`) |

The rule for looking (Alex's question 5, built to the recommendation): **a look never stores,
except where the thing would otherwise vanish; naming, visiting, scanning and editing always
store.**

## 3A. The books: dated transfers (26 Dec 2026)

`sse_resolve::books`. One set of books per budget, for any level.

- **Account**: a thing's address, or one named entry of it (`<world>` and `sea`).
- **Amounts**: whole signed units by stock id. A stock listed in the row's `signed` may stand below zero (turning about an
  axis); any other that does is a fault, found by `overdrawn` with its first date.
- **Transfer**: `{ at_s, flow, from, to, amounts }`. One line is both what left and what arrived, so nothing can go
  missing between two ends. Mass and the turning it carries go in the same line.
- **State at a date** is the opening amounts plus every transfer up to it (`balance`, `held`, `under`). Nothing is stepped
  back from now, and the order the lines were written in never shows.
- **`Counter`** turns a slow, steady flow into whole units with no drift.
- Pick a unit that fits 64 bits: a galaxy counts in 10⁴ M☉, a world's sea in 10¹² kg.

Stored: an account's transfers go into a chronicle as one `books.page` event (GD2): its stocks and flows by name, each
account's opening, and one dated row a transfer. `Page::books` reads it back to the same accounts, exact to the digit.

## 4. The operations

In `sse-resolve` (pure Rust, any crate may call them):

- `Level::from_json(row)`; `Levels::load(pack files)`: parse and check rows (unknown plug-in,
  missing `why` on a stockless level, bad key parts are errors at load).
- `keep_event(chronicle, thing, reason, publisher) -> Option<Event>`: the one way anything becomes
  permanent. `None` when already kept for that reason.
- `kept(state, address)`, `kept_of(state, level)`: read back.
- `Thing::from_facts` / `Thing::to_facts`: the stored form both ways.
- The harness, `sse_resolve::harness`: `closure(level, parent, children)` (claims sum to the
  stock exactly for `budgets`, to within the row's stated tolerance for `expected`, skipped for
  `none`), `order_free(make, keys)` (the same key gives the same Thing whatever was looked at
  first), `two_ends(levels, books)` (every transfer is a flow some row names, carrying only what it may). Each level adds one test that
  calls all three.

- `keep_all_event(chronicle, state, things, reason, publisher)`: the same for many things in one event.

In the kernel: `keep_scan { system, body, site }` keeps what a region scan finds (R3), and `rename` keeps the feature it
names. The op `keep_thing { address, reason }` keeps any stub whose level is known; the old
`promote_star` stays as the name the screens use and is now `keep_thing { reason: "look" }` on a star.

## 5. What each running builder does with it

- **Local star map** (kept set, neighbourhood stream, close passes): the kept set is
  `kept_of(state, "star")`. The stream is a level row of its own (`star-stream`, stock
  `expected` until CC6), and a close pass is a flow with two ends to a real star stub's address,
  never a freshly drawn mass. Build these on `thing.rs`, not beside it.
- **Ground materials and rocks**: the draw stays as built (renderer, place32, salt `ROCK`, key
  face.c.i.j). The rock row above is its level, and keeping one is `keep_thing` with the Rust
  mirror of the same draw (`sse-surface/src/rocks.rs`) as plug-in `ground.rocks.golombek`. Built 26 Dec
  2026: id `rock@<face>.<level>.<i>.<j>`, the level of a grid whose cells are its class's; facts
  `place.*`, `feature.*`, `rock.length`, `rock.facing`, `rock.shape`.
- **Landform labels** and **caves**: feature ids are already Thing addresses. Discovered =
  **kept by `scan`** (shared by the universe, as Alex asked), and who knows of it stays the
  existing known-to record. No separate discovery store. A rename stays the `rename` deed and
  also keeps the Thing (`name`). "Starts known" stays a read-time comparison with the pack's
  `surface.charted_m`, stored nowhere.

## 6. Known debts R0 does not settle (from "Review what locks in at launch", 7 Dec)

- A kept star still stores `star.description`, the JSON of the Rust `StarSystem`, and the non-SI copies
  `star.mass_msun`, `star.birth_gyr`, as the star code did before R0 (R0 changed storage shape, not content).
  The one body view (R5) replaces them with SI facts; no level after stars stores a Rust struct as text.
- Level rows load from a list of built-in files in the kernel (`levels.rs`), not through the pack stack or the
  settings door. They move onto the stack with the settings door's keys before a second level lands.
- Address spellings: settled in `SSE4-addresses.md` (its own debts are listed there).

## 7. Not in R0

The star field's mass closure (CC6, R1/R5), rocks' Rust draw (R2), landform and cave rows (R3),
belts (R4), haloes (R6), deleting the old paths (R7). R0 moves stars only and must give the same
answers; the stored facts gain the `thing.*` lines, which moves the core golden once.
