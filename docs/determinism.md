# The determinism promise

What SSE4 promises a campaign about staying the same, and what it is free to improve. Adopted by Alex on
7 December 2026 (launch review question 1, "yes to your recs"). This is the one statement; code and tests point here.

## The rule

> **What the GM made or the table visited is held. Every fact is the same on every device at one version.
> Pictures and weather are free to improve.**

In three tiers:

| Tier | What | Promise |
|---|---|---|
| 1. Held | Everything the GM made, named, edited, pinned, catalogued or grew, and everything the table has visited, scanned or been shown | A newer version never changes it on its own. When a campaign meets a newer generator, the app says so and offers to keep it as it was or update it. |
| 2. Agreed | Every fact the kernel states, held or not | The same on every device at the table on one version. A newer version may improve facts nobody has held yet. |
| 3. Free | Pictures, moving weather, detail below the fact floor, anything drawn to a device's quality level | May improve with any build. Never feeds a fact. |

Ageing is a recorded deed: the path a system took through time (one step to 14 Gyr, or two) is what is stored, because
the path changes the answer.

## How a version is named

- **Build id**: the SHA-256 of the kernel's wasm bytes. The worker hashes the bytes it compiles and gives the kernel
  the result (`Kernel::set_stamp`); `hello` reports it as `build`. It keys every kept result, so nothing worked out by
  one build is read by another. The GM's and players' kernels must be the same build (the room's check).
- **Generator epoch**: one integer, `sse_core::GENERATOR_EPOCH`, saying which universe a seed makes. It rises whenever
  an existing golden answer moves: CI fails a pull request that changes a line under `tests/golden/` without adding a
  file to `crates/sse-core/epochs/` (`scripts/check-epoch.sh`). The draw algorithm, a stream's `.vN` and the collapse
  engine's level `key_version` are internal knobs; after launch any change to one moves a golden, so raises the epoch.
- **Pack contract version**: the pack manifest's `format` (`sse.pack/1`), owned by the settings door. Packs stop
  naming the kernel's crate version.

Saves carry `made_by {app, build, epoch}`, the chronicle export carries `build` and `generator_epoch`, the room
manifest carries `kernel` (the build) and `epoch`, and a postcard's `made_with` is the build.

## How a universe is named

A universe is its **seed**. Every random draw is keyed on the seed and the address **below** the universe root
(`sse_core::draw::keyed_text`), so the id in `u:<id>` is only a label: the same seed under two ids is one universe.
Reads that take an optional seed use the open campaign's when none is given, and the place lane below the fact floor
folds the universe seed in (`lane32::place_seed`).

Every campaign has its own universe. A first visit opens the sample, Kestrel (`u:kestrel`, seed "kestrel reach
campaign"). **New campaign** gives a universe of its own: a fresh seed (or one the GM types) and an id made from it
(`universeIdOf`, so anything still keyed on a whole address follows the seed too). The sample's hand-made home system
and recorded facts are re-rooted under the campaign's id, so a new universe still opens on a known place while
everything drawn around it comes from its own seed. Opening a campaign file from another universe switches to it.

## What holds it

- `crates/sse-kernel/src/promise_tests.rs`: a universe is its seed and its id a label; a read with no seed follows the
  campaign's; an export says what made it.
- `crates/sse-kernel/src/tests.rs` `hello_and_the_export_carry_the_build_and_the_epoch`; the golden masks both.
- `crates/sse-core/src/draw.rs` `the_universe_id_is_a_label_and_the_seed_its_identity`; `epoch.rs` counts the files.
- `scripts/check-epoch.sh` in `ci.yml`'s `changes` job.
- `packages/ui-contract/test/universe-id.test.ts`; `tests/ui/campaign.e2e.mjs` (the sample's universe, New campaign,
  a campaign from another universe opens).

## Not yet true (owners named)

- **Grown systems are only half held.** Their headline facts are stored, but reads still re-run formation
  (`adopt.rs`). Stored facts become the truth when the collapse engine keeps a grown system's worlds as kept Things
  (its step R5). Until then a formation change shows old stored facts beside new worlds.
- **Visited is not yet kept.** Only explicit GM acts store anything today; keeping on visit, scan and shown is the
  collapse engine's `keep` (R0 onward).
- **"Update" has nothing to do yet.** On reopening, a campaign from an older epoch is told so in words. The update
  button arrives with the collapse engine's `redraw_kept {before_epoch, dry_run}` (with R5): it re-draws kept Things
  whose `how` is drawn and that no edit or pin holds, and lists what moved. Pins and edits are never moved.
- **Weather and giants' colourants** are seeded from the whole address; that is tier 3 and follows the seed because a
  new campaign's id is made from it. The sample keeps `u:kestrel`.
- **Kept working-out** (the saved shelf of worked-out results, KR3) is keyed by build, so every deploy empties it;
  that is Alex's choice of 3 Dec ("No to new kernel"), not a gap.
