# SSE4 pack contract (`sse.pack/2`)

Status: settled 7 Dec 2026 by the thread "Build one settings door for packs". This was the lock-in review's "must settle" item 7 (`sse4/audits/what-locks-in-at-launch-2026-12-07.md` §3.7; read notes in `sse4/audits/lock-in-reads/pack-contract.md`). Alex said "yes to your recs" on 7 Dec at 15:00 UTC. The names were agreed with "Fix the store's pack ownership gaps", "Fix lost writes in saves and shared play", "Give builds and campaigns an identity", "Build the fact name registry" and "Make the V3 importer carry GM content".

This page is the one statement of what a pack may say. The code it points at is the authority if the two disagree, and a change to either changes both.

## 1. The contract version is `format`

- `format` is `"sse.pack/2"` (`PACK_FORMAT`, `crates/sse-pack/src/lib.rs`). The kernel refuses any other value.
- The version moves only when what a pack may say changes. `/2` is the launch freeze: one id grammar, unknown fields refused, and the renamed settings keys in section 4.
- "Give builds and campaigns an identity" stamps this string beside the build id and epoch.
- `kernel_range` is now an optional label and is never checked. Before `/2` it was checked against the crate version, `0.1.0`, which says nothing about what a pack may contain.
- No `/1` reader is kept: V4 has no saved data to carry forward (Alex, 2 Dec). Packs already published on Explorers as `/1` (Sol today) need a `/2` upload. Alex uploads official packs.

## 2. Ids

- **Pack id:** lowercase segments of `a-z`, `0-9` and `-`, joined by dots, at least two (`maker.name`). No underscore.
  - Kernel: `sse_pack::valid_id`.
  - App: `validPackId` in `packages/ui-contract/src/pack-check.ts`. `checkPackDoc` uses it too, so the three validators are now one.
- **Reserved prefixes:** `sse.` is for official packs, which only staff publish. `campaign.` is for the app's own packs, the ones its editors and agents make inside a campaign; this was asked for by "Design editing physics blocks by hand". `local.` is for a pack a person made and has not yet published; it is renamed to `<handle>.<name>` on first publish.
  - The store refuses `sse.*` from anyone but staff, and refuses `campaign.*` and `local.*` from everyone (Explorers PR 20 has `sse.` and `local.`).
  - The app stays lenient on load, so a file copy of an official pack still opens.
- **Entry ids:** these are the things under a by-id key, tags, and fact names.
  - An `sse.*` pack may name its entries bare, or under its own second segment (`traveller.*`).
  - Any other pack names each new entry under its maker segment, `<first segment>.` (`acme.ion` in pack `acme.drives`). A `local.*` pack uses `local.`.
  - A thing a pack names in `replaces` is someone else's, replaced on purpose, so it is exempt.
  - `misc.` is the GM's free corner for kept kinds and facts. The fact registry follows the same rule.
  - Check: `outsideNamespace` in `pack-layering.ts`, run by `checkPack`, the publish and store check.
- **The GM's own pack in a campaign:** `local.c-<uuid>`, from the campaign's random id. It lives in the save's `stack.campaign` (that is the saves thread's call) and sits at the top of the stack.
  - It may override any settings key through the door.
  - A whole key is replaced whole.
  - A by-id thing needs a `replaces` line. `{ "flow": "engines/x" }` with no pack named is allowed for data things.
  - The reference sheet is overridden per value.

## 3. Shape

- **Unknown fields are refused:** `PackManifest` and `Provides` both carry `deny_unknown_fields`. Before, an unknown field was dropped silently and left out of the hash. The app's `checkPack` refuses the same top-level fields (`MANIFEST_FIELDS`).
- **The `about` block:** a pack's title, summary, credits and notice go in the top-level `about` block. `base-names` moved its stray `notice` list into `about.credits`. The two shell documents moved `description` into `about.summary`.
- **Requirements and the floor (13 Dec 2026):** a `requires` entry is met by a pack lower in the stack or, when none is, by a built-in floor pack (any pack the key table names as a floor, such as `sse.base-sol`, the Solar System) at a version in range. The floor pack is not loaded or layered for it; the requirement only says the pack sits on it. One resolve does this for the kernel's `load_stack` and `sse pack-info` (`sse_physics::resolve_on_floor`); the app's needs sheet skips floor packs the same way (`FLOOR_PACKS` in `packages/ui-contract/src/pack-needs.ts`), so Explorers is never asked for one. A floor pack at the wrong version is refused as "requires X R, but this build carries V". First use: the History of spaceflight pack (`sse.sol-today` 0.4.0) requires `sse.base-sol` ^0.1 (Alex, 13 Dec 2026).
- **Families:** `provides.other` keys are the rows of `crates/sse-pack/pack-contents.json` `keys`, one per family. Each row gives the family's rule (whole, by id, or by value), whether it is physics, who reads it, and its built-in floor. A key with no row is reported as unread.

## 4. Renamed settings keys (the freeze)

| Before | After | Why |
|---|---|---|
| `sol` (base-sol), `alpha_centauri`, `kepler_16`, `sirius`, `procyon`, `61_cygni` (base-starters) | `systems` (by id; base-sol is the floor) | System names are data, not keys |
| `credit` | `credits` | Two spellings of one family |
| `rules` (hook and universe packs) | `tag_rules` | Bare `rules` said nothing; these put tags on worlds (sse-sift) |
| `waiting` | `proposed_craft` | Craft studied but not built |
| `drives`, `vessels`, `modules`, `structures` (labels only) | removed | Guesses no pack carries |

`in_memory` and `memorials` (Sol today) stay: they are two different lists, the people lost and the places that remember them.

## 5. One fingerprint

`id@version#<hex>`, where hex is the canonical-CBOR content hash of the whole manifest (`PackManifest::fingerprint`). Unknown fields are refused, so nothing escapes the hash.

- The kernel already writes this form into the chronicle on adopt (`stack.packs`).
- Saves key pack stubs and pins on it.
- The store runs no kernel. It keeps a SHA-256 of the exact uploaded bytes as its own integrity check, and stores beside it the fingerprint the app reports from its publish flow. After a download the app recomputes the fingerprint with the kernel and refuses the pack if it does not match.
- Kernel read: the `pack_fingerprint` op returns the fingerprint of the packs it is given, or of the loaded stack.

## 6. Layering

There are three rules, and the key table names which one each family uses (settings door, SD1):

- **Whole:** the top pack's block wins whole.
- **By id:** a different redefinition must be named in `replaces`, or the stack is refused.
- **By value:** the reference sheet, replaced per value.

Flows and boxes still name the pack and range they replace.
