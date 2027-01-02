#!/usr/bin/env bash
# Everything CI runs for Rust, in one go. Run before every commit.
set -euo pipefail
cd "$(dirname "$0")/.."
cargo fmt --all
cargo clippy --workspace --all-targets -q -- -D warnings
cargo test --workspace -q
# The master data sheet must match its sources (scripts/build-base-reference.py).
python3 scripts/build-base-reference.py --check
# The catalogued Solar System must match its sources and agree with the sheet.
python3 scripts/build-base-sol.py --check
# Its measured-motion tables are well formed (RW17; rebuilt from source files by the same script).
python3 scripts/build-sol-motion.py --check
# The Solar System catalogue build (RW7) on its invented fixture.
cargo build -q -p sse-cli
python3 scripts/test-build-sol-catalogues.py --sse target/debug/sse
python3 scripts/build-base-starters.py --check
# The Trojan blocks are written by their builder (CO1).
python3 scripts/build-coorbital-blocks.py --check
# The shade blocks are written by their builder (SH1).
python3 scripts/build-shade-blocks.py --check
# The landing blast blocks are written by their builder (LB1).
python3 scripts/build-blast-blocks.py --check
# The floating blocks are written by their builder (FL1).
python3 scripts/build-float-blocks.py --check
python3 scripts/build-comet-blocks.py --check
# The fault cliff blocks are written by their builder (TX2a).
python3 scripts/build-fault-blocks.py --check
# The moon plane blocks are written by their builder (MP1).
python3 scripts/build-plane-blocks.py --check
# The cosmic web's strand and gas blocks are written by their builder (V9w6).
python3 scripts/build-web-blocks.py --check
python3 scripts/build-galaxy-light-blocks.py --check
python3 scripts/build-sound-blocks.py --check
python3 scripts/build-drive-blocks.py --check
# The volcano blocks are written by their builder (VE1).
python3 scripts/build-eruption-blocks.py --check
python3 scripts/build-base-names.py --check
# The class atlas reads the sheet and base-sol (its builder is what the MP22 audit reads).
python3 scripts/build-base-atlas.py --check
# The Traveller pack reads the sheet too (its builder is what the MP22 audit reads).
python3 scripts/build-traveller-pack.py --check
# The future tech base pack works its figures out from the sheet (FT1).
python3 scripts/build-base-tech.py --check
# The History of spaceflight logs carry each craft's end of mission from the Wikidata source file.
python3 -I scripts/spaceflight/add_mission_ends.py --check
# The parts palette is generated from the Sol today pack's parts and craft (CM13).
python3 scripts/build-base-parts.py --check
# The Paper spacecraft store pack is generated from its studies (RK6).
python3 scripts/build-paper-spacecraft.py --check
# The Hail Mary fan pack is written by its script, with the fuel each flight needs worked out from its light years.
python3 -I scripts/build-hail-mary-pack.py --check
node scripts/build-hail-mary-postcards.mjs --check
# The Blake's 7 fan pack is written by its script.
python3 -I scripts/build-blakes-7-pack.py --check
# So is Ships with faces, from its expressions (SF1).
python3 -I scripts/build-ships-with-faces-pack.py --check
# The Solar System highlights pack: its cards, and a picture for each (SHL1).
node scripts/build-sol-highlights.mjs --check
# Getting up and back again: its pages and cards, and what each card must show (UB1).
node scripts/build-up-and-back.mjs --check
# The Another Bug Hunt fan pack is written by its script.
python3 -I scripts/build-another-bug-hunt-pack.py --check
# The starship parts pack, and the Mothership ships fan pack built from it, are written by their scripts.
python3 -I scripts/build-starship-parts.py --check
python3 -I scripts/build-mothership-ships.py --check
python3 -I scripts/build-longburn-fleet.py --check
python3 -I scripts/build-corona-carriers.py --check
# The For All Mankind fan packs: the rockets on their pads, the craft, then the timeline.
node scripts/for-all-mankind/stacks.mjs --check
node scripts/for-all-mankind/rock.mjs --check
python3 -I scripts/for-all-mankind/build_craft.py --check
node scripts/base-round.mjs --check
# What the app's own designs and their doors measure, for orders that stop a ship inside another (DK2).
node scripts/door-sizes.mjs --check
python3 -I scripts/for-all-mankind/build_timeline.py --check
python3 -I scripts/starship-to-mars/build_craft.py --check
python3 -I scripts/starship-to-mars/build_timeline.py --check
# The space centres pack: the real launch sites, from their table of pads.
node scripts/space-centres/pad_recipes.mjs --check
python3 -I scripts/space-centres/build.py --check
# The History of spaceflight pack's Missions set has a card for every log worth riding (TL6; made in the shell).
node scripts/build-missions-set.mjs --check
# So do the Journeys of For All Mankind and Starship to Mars, for each flight chosen (TL8).
node scripts/build-missions-set.mjs --check --pack=for-all-mankind
node scripts/build-missions-set.mjs --check --pack=starship-to-mars
# Its Flight 16 set: launch, orbit and catch, each going on to the next (LP6).
node scripts/spaceflight/flight-16-cards.mjs --check
# MP22 closed: no typed constant or material number anywhere outside the sheet.
python3 scripts/test-audit-matter.py >/dev/null
python3 scripts/audit-matter.py --closed
# ER: the side-door ledger (edits-reach design 4 and 12) may only shrink. Convert a
# site to the physics in force, then run `python3 scripts/audit-side-doors.py --shrink`.
python3 scripts/test-audit-side-doors.py >/dev/null
if git rev-parse -q --verify origin/main >/dev/null; then
  python3 scripts/audit-side-doors.py --check --base origin/main
else
  python3 scripts/audit-side-doors.py --check
fi
# LD1: no new code works out light at a place for itself; it asks the light door
# (crates/sse-light-door). The ledger of sites still doing so may only shrink: move a
# site to the door, then run `python3 scripts/audit-light-door.py --shrink`.
python3 scripts/test-audit-light-door.py >/dev/null
if git rev-parse -q --verify origin/main >/dev/null; then
  python3 scripts/audit-light-door.py --check --base origin/main
else
  python3 scripts/audit-light-door.py --check
fi
# LN1: one list of lenses. A view reads the lens it draws from the view controls; the ledger of views that
# still keep a band list of their own may only shrink: move one, then `python3 scripts/audit-band-lists.py --shrink`.
python3 scripts/test-audit-band-lists.py >/dev/null
if git rev-parse -q --verify origin/main >/dev/null; then
  python3 scripts/audit-band-lists.py --check --base origin/main
else
  python3 scripts/audit-band-lists.py --check
fi
# Block copies (equation blocks audit, ruling 1, 29 Nov): no new Rust copy of a formula block; the
# ledger may only shrink. Run the block through sse_physics::run, then `audit-block-copies.py --shrink`.
python3 scripts/test-audit-block-copies.py >/dev/null
if git rev-parse -q --verify origin/main >/dev/null; then
  python3 scripts/audit-block-copies.py --check --base origin/main
else
  python3 scripts/audit-block-copies.py --check
fi
# Copies that never name their block (RB8; Alex 23 Dec 2026: yes, on every pull request). A new function with a
# block's name or rare numbers runs the block, or gets a line saying why it is no copy in
# handover/packages/block-lookalikes.txt.
python3 scripts/audit-block-copies.py --unnamed
# Rust laws (Alex 15 Dec 2026, question 2 of sse4/designs/SSE4-physics-debt-and-repeat-blocks.md): no new
# physics maths in Rust that runs no block; the ledger may only shrink. Write the law as a block (or mark
# true plumbing `// plumbing: <why>`), then `audit-rust-laws.py --shrink`. Plumbing marks are counted per file too
# (Alex 26 Dec 2026); a new one needs a ledger line with its reason.
python3 scripts/test-audit-rust-laws.py >/dev/null
if git rev-parse -q --verify origin/main >/dev/null; then
  python3 scripts/audit-rust-laws.py --check --base origin/main
else
  python3 scripts/audit-rust-laws.py --check
fi
# KS1 (Alex 16 Dec 2026, kernel trim): dates and spans in years (`_yr`, `_myr`, `_gyr`) and structs carrying a
# body's own mass and radius may only shrink. Move them to seconds and SI facts, then `audit-old-shapes.py --shrink`.
python3 scripts/test-audit-old-shapes.py >/dev/null
if git rev-parse -q --verify origin/main >/dev/null; then
  python3 scripts/audit-old-shapes.py --check --base origin/main
else
  python3 scripts/audit-old-shapes.py --check
fi
# Every cited paper is on the citation run-through's master list (add new ones with --add).
# Warning only until Alex says the check may fail (and join CI).
python3 scripts/test-citations.py >/dev/null
python3 scripts/citations.py --check --warn
# Which CI jobs a pull request needs (localised checks, Alex 30 Dec 2026).
python3 scripts/test-ci-areas.py >/dev/null 2>&1
# The fudge register and the build rulings are one file per entry (scripts/registers.py).
python3 scripts/test-registers.py >/dev/null
python3 scripts/registers.py --check
# Status rows still saying "next" or "PR open" for a package already merged (audit 2026-11-29,
# question 4). Warning only: each owner thread fixes its own file.
python3 scripts/test-status-vs-merges.py >/dev/null
python3 scripts/status-vs-merges.py
# The importer must still build without formation (the converter module).
cargo build -q -p sse-convert-wasm
# The store's copy of the pack key table: a printed reminder when it is behind, never a failure.
node scripts/store-table-reminder.mjs
echo "all checks passed"
