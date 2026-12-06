# The three general engines: delete one, re-point one, wire one

**Accepted by Alex, 6 Dec 2026 ("Yes to all"): all three questions in section 6 yes as recommended.** Built so far: section 1 (sse-suite deleted) and section 3 (world stacks for every body), package TE1, `handover/packages/TE1-three-engines.md`. Section 2 (placement scores with the kernel's own answer) is next, after the settings door's first package.

**ACCEPTED by Alex, 6 Dec 2026 18:56 UTC: "Yes to all"** (cmsg_01GfHXPYo5jriztTyorb19BH6JhHRPXpXd6HojCek6VSKE), read as yes to the recommendation and to each of the three questions at the end. Builder thread: "Wire or remove the three unused engines".

6 December 2026. Thread "Review architecture for duplicated systems" (Fable). A proposal with a recommendation and a size for each. No code was changed. All three crates, their tests and their callers were read in full at main `e1517770`; the fact report is project files `sse4/audits/third-pass-reads/three-engines.md`. The Cutaway behaviour was run in headless Chromium (screens in `sse4/handover-screens/ARCH3-screens/`).

## 0. Two corrections to what the audit said

- "Built but wired to nothing" was too simple. **Two of the three are inside the shipped kernel file today** through other crates (kernel to sse-life to sse-suite; kernel to sse-logic to sse-place). They cost download size and do nothing.
- **sse-world is used.** The life pipeline builds a world stack for every chart world. What is missing is that the kernel throws that stack away and serves the Cutaway screen from six hand-made fixtures.

| Engine | Lines | Recommendation | Net |
|---|---|---|---|
| sse-suite (coordinator) | 1,073 | Delete, keep the rule | About 1,100 lines and one golden gone |
| sse-place (reverse placement) | 1,828 | Keep the search, delete its private physics | About 700 kept, 1,100 gone |
| sse-world (world stack) | 809 | Wire it for every body | Six fixtures, a second builder and a TypeScript copy gone |

## 1. sse-suite: delete, and keep the rule

**What it is.** A coordinator that steps several "suites" to a common time boundary, lets each change only the fields it owns, and writes one event per step. Built early (K10) because the hand-off said to build the socket before any outside suite existed.

**Who uses it.** Nobody. The only adapter outside the crate is `NoLifeModel`, which returns nothing. No kernel op reaches it.

**Why not wire it.** The designs Alex has since accepted couple things over time a different way: air that ages puts the air on the heat history's own march, "one pass over time, not two", with life's fluxes as terms on that march. The conserved-chain design asks only for a feeder in and a feeder out on a beat. Wiring the coordinator now would add a third coupling mechanism, with a fixed step and scalar-only fluxes, next to the march and next to life's own private boundary loop (`Boundary` and `AirBox` in sse-life, which air that ages is already due to dissolve).

**What to keep.** The ownership rule from the hand-off (physics owns the truth; a child changes its parent only by dated events at a boundary) stays as words in the time design. The rights check and the determinism classes fold into the time pipeline's window package (TP8) when that is built.

**Size.** Small. Delete the crate, about 20 lines in sse-life, `tests/golden/suite.json`, one engine row and two harness entries. No core golden moves. Design notes to amend: hand-off H11, time scales (three places), life design, outside-models, Evolution E9 ("the socket returns with the first outside suite, shaped by what that suite needs").

## 2. sse-place: keep the search, delete the private physics

**What it is.** "Put a temperate ocean world here": a search over causes (mass, distance, water, air) that answers placed, closest here, needs help, or forced, with reasons. This is the capability the world-histories design and package WH8 are waiting for ("class bands per kind under the distance slider: needs a kernel `place_preview`... Never faked").

**Who uses it.** Only an unregistered logic block and tests. The New world dialog today writes plain facts at the slider distance and lets the kernel work the rest out. It never searches, and it cannot say "not here, because".

**What is wrong with it as built.** It scores candidates with its own forward model: three real flows plus its own rough laws for greenhouse depth, air kept or lost, liquid range and dose. That is a second physics path beside the kernel's surface and climate, so a world it calls "placed" can classify differently once the kernel resolves it. It also models one main-sequence star only, compiles from the built-in pack and not the loaded stack, and has an unchecked year conversion (`lib.rs:861`).

**Proposal.**
1. A read-only op `place_preview {system, scheme, range}` on the crate's quick bounds, with the system built from the kernel's own worlds. This feeds WH8's bands now.
2. Re-point the search so each candidate is scored by **the kernel's own resolve on a scratch what-if**, the pattern `class_sample` and Reach it already use. Placement then writes only the authored causes and lets the kernel derive the rest.
3. With that done, Reach it (bisection on one handle), "Could be" recipes, `class_sample` and placement are one solver with different questions. Fold them.
4. Delete the private forward model (`model.rs`), `commit`'s derived writes, the `engine.place` block, the rough laws in `base-place`, and the life-feasibility stub (ask the real life pipeline).

**Size.** Medium. Step 1 is about 6 files and adds contract lines without moving any. Steps 2 to 4 are about 10 files; `tests/golden/place.json` is rewritten once (an area golden). Depends on the settings door only for step 2's "loaded stack" correctness.

## 3. sse-world: wire it for every body

**What it is.** A layered description of a world: shells (core, mantle, crust, ocean, ice, air decks) with heights, regions, features, stable addresses, containment and a plain-words ladder.

**What happens today (run in a browser).**
- Earth and Mars on Sol show a Cutaway, and the screen says: "The kernel serves this stack from its P4 fixture 'mars' until it builds world stacks from each world's history." The match is by name. Editing Mars's mass does not change it.
- Jupiter shows "no cutaway yet".
- Meanwhile the life pipeline builds a real stack for the same world on every life read (`world_life.rs:321,331,579`) and `Kernel::body_life` returns only the life view (`life.rs:42-46`).
- sse-place has a second, smaller stack builder, and `ui-contract/src/world.ts` re-implements the ladder in TypeScript.

**Proposal.** One builder makes the stack for any body from results the kernel already has: surface and crust, core and inner core (`CoreStep`), ice shell (`IceGround`), ocean, cloud decks with base and top heights from weather. `read_world_stack {body}` serves it, life reads the same one, and the six fixtures, the name matching, sse-place's `stack_of` and the TypeScript ladder go. Add what it lacks: a date, text-valued properties (main gas, condensate), a datum for giants (the 1 bar level), and `body` as an address.

**What it should not become.** It is the index of what lies where, with scalar summaries. The heavy tables (weather per cell, light per wavelength, surface tiles) stay with their owners and are linked by shell key.

**Why it matters beyond the Cutaway.** Caves need "ground that takes openings and passages", the field needs conducting layers, landing needs deck heights, and the feature-label scheme needs addresses for generated landforms. This is the one type that already has addresses and containment for all of them. It is also the natural SI "body in depth" beside audit row 4's one body view.

**Size.** Medium, about 8 files. Core golden: the four `read_world_stack` contract lines change and new ones are added (one core reset). Life goldens hold if the shells life reads are unchanged, which is the intent.

## 4. Two small leftovers in sse-logic

`to_blocks` (show a condition as blocks) and `equation::expand` (show an equation as maths blocks) are called only by tests. Keep them as tests if "open as blocks" stays on the Physics screen's list, and in that case make the expand test walk the shipped packs as its design promised. Otherwise delete them with the unregistered `engine.classify`. About 250 lines.

## 5. Order

1. sse-suite deletion: any time, alone, no dependencies. Good for the small faults batch.
2. sse-world wiring: after collapse R0's body work settles, since both touch how a body is read; before caves needs passages in the ground.
3. sse-place: step 1 with WH8; steps 2 to 4 after the settings door's first package.

## 6. Questions for Alex

1. **Delete the suite coordinator and keep its ownership rule in the time design, with the socket to return when a real outside suite needs it?** Recommended: yes.
2. **Placement always scores with the kernel's own answer, never a quick model of its own, even if a search then takes a few seconds?** Recommended: yes ("never fake it"); the quick bounds stay as the instant preview under the slider.
3. **The Cutaway shows every world from its real stack, and the six hand-made fixtures go, even though the first real stacks will be plainer than the fixtures (no named cave such as Movile Cave until caves supply it)?** Recommended: yes.
