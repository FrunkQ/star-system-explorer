# One collapse logic at every level: audit and plan (6 Dec 2026)

For Alex, from the thread "Check one collapse logic at every level". Read from the code on main at `e1517770` (PR 1006). Nothing was run and no code was changed. It entered the repo with R0, the first code that follows it (`handover/design/SSE4-one-engine-interface.md`, `handover/status/one-engine.md`).

Alex's ask (6 Dec): "the same logic being used everywhere, from creating galaxies out of the matter of galactic filaments all the way down to a particular rock on a landscape, drawing from its budget and having a bit of a history... if not, we really should because this is a core capability of the software." Then: "one system with some external parameters to tune it for a particular use case... data structures become aligned... simplify what we've got... nothing you can wreck or ruin."

## 1. The short answer

No, it is not one system yet. It is one **idea**, applied by hand at each level.

Three things really are shared everywhere:

1. **The address.** Everything, from a web cell to a feature on a world, has an address in one scheme (`sse-core`).
2. **The keyed draw.** Every random number is a pure function of seed, address, stream name and counter (`sse-core/draw.rs`), so nothing depends on the order of looking. One exception, on purpose: the ground below the fact floor uses a 32-bit hash so the graphics card gets the same bits (`sse-surface/place_hash.rs`).
3. **The record of deeds.** Every GM edit, rename, pin, mined tonne and construct goes through one chronicle and one kept-values record. This layer is genuinely one mechanism.

The middle is not shared. The middle is the actual "collapse": the parent's budget, the rule that splits it among children, the child's life line, the pin that lets a hand-made thing claim its share first, and the step that makes a looked-at thing permanent. The generic engine for exactly this exists, `crates/sse-resolve` (envelope, budget, count, field, life line, pin, child template, recorded result, with tests for closure and order). **Nothing live uses it.** Only the first star patch from stage G0 (now only test scenarios) and the sifter do. Every live level wrote its own.

By my count there are **seven hand-written splits, five separate pin types and four different ways a thing becomes permanent.** The conserved chain design (accepted 26 Nov) already says "one mechanism at every level" and says the rule "was dropped at two joins when the live star code replaced the first patch". Its status file still reads "Nothing is built" for CC3 and CC6 to CC13.

## 2. Level by level

Columns: **Keyed** = same thing on every device in any order. **Budget** = draws from a conserved stock of its parent. **History** = carries a life line or dated cause. **Made permanent by** = what looking or editing stores. **Shared?** = uses the shared engine, or its own code.

| Level | Keyed | Budget | History | Made permanent by | Shared? |
|---|---|---|---|---|---|
| Web to halo and galaxy (`haloes.rs`, `ledger.rs`) | Yes | Yes. Halo counts drawn top down under the cell's mass; the cell's matter ledger closes | Yes: growth curve, dated mergers | Nothing. Never stored. `set_home` picks one; GM galaxy edits are deeds | Own code |
| Galaxy to star cells and stars (`stars.rs`, `star_tree.rs`) | Yes within a time frame | Partly. A count tree splits an expected number; it is not a share of the ring's mass. Measured closure 0.92 to 0.97 | Yes: orbit and whole life in closed form | `promote_star` stores the whole description; a pin claims its slot first. Unlooked stars are redrawn every 0.1 Myr, so none survives a frame | Own code. Cleanest of the own-code levels |
| Star slot to system (`slot.rs`, `adopt.rs`, `sse-formation`) | Yes | Yes inside the system: whole budget units, exact. The system's own mass is handed down as a number, not claimed from the ring | Yes: formation history, typed events | `adopt` writes the worlds' facts as one event. Own pin type (`WorldPin`), honoured by a search over candidate histories | Own code |
| System to moons, belts, small bodies (`leftovers.rs`, `sse-small/member.rs`) | Yes | Half. Mass splits exactly by size rank. Makeup is a scatter round the belt's mean and does not sum (0.93 on average) | Partly: a broken world's pieces know their impact. No roster of who left when | Nothing stored. Own pin type (`sse-small::Pins`) for GM-made bodies | Own code |
| World to plates, craters, volcanoes (`plates.rs`, `impacts.rs`) | Yes | No parent budget. Crater rate is the Moon's curve scaled, not the outflow of the system's own belt | Yes, strongly: every feature dated with a cause sentence | Nothing stored; whole world worked out again when asked (session cache only). GM reshapes are deeds | Own code |
| World to landforms (`landforms.rs`, `stamps.rs`) | Yes, by the 32-bit place hash | No budget. A count per km² from table rows, capped by rock strength over gravity | Thin: a row and a "then" chain, no date | Nothing stored. Label `<kind>@<key>` (GU3d); a rename is a deed | Own code, but already table-driven (rows in a pack) |
| World to caves (`tubes.rs`, `caves.rs`) | Yes, by field and grid cell | Nearly. A field gets an envelope (passage per km², roof kept) and the passages placed must match it on average | Thin: the lava field's date | Nothing stored | Own code. Closest in spirit to the shared engine: envelope first, resolve on approach |
| Rivers (`rivers.rs`) | Yes | Yes: discharge from the wear's run-off | From the wear history | Nothing stored | Not a draw at all; derived. Fine as it is |
| Labels and discovery (`named.rs`) | Yes | n/a | n/a | Rename is a deed. "Discovered" state is not on main yet | One labeller for all feature kinds: good |
| Ground to rocks (GU5, GU9) | Planned by place hash | Planned: rock share and largest block per sample are facts | Planned: "pin, name, why" | Planned: the kernel repeats the boulder draw and pins it | **Not built.** Only the rock statistics exist. Being built now |
| Events: supernovae, bursts (`events.rs`, `event_tree.rs`, `sky_deaths.rs`) | Yes, by cell and time bin | No. Drawn from rates. Two sources of supernovae (rates in one place, deaths of drawn stars in another); the booked deaths are about twice what drawn stars can make | The event is the history | Nothing stored; `site_history` reads them | Own code, twice |
| Events: close stellar passes (`events.rs`) | Yes | No. The passing star's mass is drawn fresh; it is not a real star from the field | Date, distance, speed | Nothing stored | Own code. This is the case that started the conversation |
| Novae, pairs | Yes | Mass moves between the two stars with books | Yes | As the star | Own code, inside the star's life |
| Constructs, ships, cargo, mining | n/a (made by people) | Yes: transfers conserve to the kilogram, tested absolutely | Yes: the chronicle | They are deeds | **Shared**: the one chronicle and record |

## 3. What is wrong with it, plainly

- **Seven splits.** Top-down bins under a mass (haloes); a Poisson count tree (stars); draw-until-full in whole units (the old patch, in `sse-resolve`); a search over histories (system pins); a closed-form size rank (belts); one candidate per hashed cell against table rows (landforms); Poisson per grid cell against an envelope (caves, events). Most are the same three ideas (count, share, place) written again.
- **Five pin types.** `sse_resolve::Pin`, `sse_formation::pins::WorldPin` (and `CompanionPin`), `sse_small::Pins`, the star's `pinned` flag, surface `PendingPin`. Each is honoured by different code with different rules for "claims first".
- **Four ways to become permanent.** Store the whole description (stars); store derived facts as one event (systems); store nothing and trust the redraw (small bodies, features, events); store only the deed (renames, mining). There is no single answer to "what happens when I look at it".
- **Budgets stop at three joins.** Ring to stars (close, not exact), system to its small bodies' makeup, and belt to craters (not joined at all). Below a world's surface nothing is a budget; that is fine for scenery and should be said in the level's own row, not left to chance.
- **History is uneven.** Strong for haloes, stars, systems and craters; thin for landforms and caves; missing for unlooked stars across time, which is why a neighbour cannot yet be followed.
- **The shared tests exist in one crate only.** Closure and order-of-looking tests are written per level by whoever remembered.

None of this is a bug a user sees today. It is why each new level costs a new design, and why three threads are right now each about to write an eighth, ninth and tenth variant (the star map's kept set, rocks, discovered features).

## 4. The one system

Keep the name the code already uses for the act: **resolve**. Grow `sse-resolve` into the only way anything statistical becomes a specific thing. A level stops being code and becomes a **row of parameters in a pack**.

### 4.1 What a level declares (the external parameters)

| Parameter | Meaning | Examples |
|---|---|---|
| Parent and child tiers | Whose stock, and what it makes | ring to star; belt to member; ground cell to rock |
| Key | What a child's address is made of, and which hash family | address + rank; cell + time bin; face.level.i.j with the 32-bit family for anything the graphics card must repeat |
| Stock | The parent's categories and units, or "none (scenery)" said openly | mass in six element groups; passage km; share of ground under rocks |
| Count rule | How many children | exact from stock; Poisson from a rate; one candidate per cell |
| Share rule | How the stock divides | size-rank law; proportional tree; draw until full; table rows |
| Place rule | Where and when each child is | orbit in a cell; point in a cell; time in a bin |
| Life | The child's life line, worked out whole | closed-form star life; made, worn, buried; none |
| Flows | Dated transfers with two ends | star death to ring gas; belt member to crater; close pass to both systems |
| Keep on | What makes it permanent | look; name; visit; scan; edit |
| Below | The envelope the child hands its own children | a system's belts; a lava field's passages |

The physics that fills these in (the mass function, the size law, the roof-span rule) stays where it is, as plug-in functions and pack data. That is about four fifths of today's code and it does not move.

### 4.2 The one data structure

Every resolved thing, at every level, is the same record:

```
Thing {
  address          one scheme, every level
  level            the row above that made it
  how              drawn | pinned | authored | catalogued
  claims           its share of the parent's stock, by category, whole units
  life             born, phases, ended (dates), or none
  causes           the keyed events that made or changed it (both ends named)
  facts            its numbers
  below            its own envelope for the next level down
  key_version      so a rule change never moves a kept thing
}
```

A **stub** is a Thing nobody has kept: it costs nothing and is rebuilt from its address. **Keeping** it writes that same record once, through one op, to the one chronicle. A **pin** is a Thing supplied from outside (GM, catalogue, import) that claims first; generated siblings give way from the tail. A **deed** is a dated change to a kept Thing. One closure test, one order-of-looking test and one two-ends test run over every declared level from a single harness, each seen to fail first.

### 4.3 What it replaces

- One op family `resolve` / `keep` / `pin` in place of `promote_star`, `small_body` and `make_small_body`, `set_star_slot`'s matching, the cave and landform site reads' private placement, and the pin half of `adopt`.
- One `Pin` in place of five.
- One answer to "what happens when I look": per level, the `keep on` parameter.
- The kept-results store (track KR, designed, not built) sits beside it and shares its key: a Thing is identity and is saved; a kept result is working-out and is a cache. One key scheme, two shelves.
- "Discovered" (labels thread) becomes kept plus known-to, not a third state of its own.

### 4.4 What I would not unify

- The ground's 32-bit hash stays, as a second key family inside the one engine. The graphics card cannot do the other one.
- Rivers stay derived. They are not a draw.
- Scenery below a world's surface does not get forced budgets. A level may declare "no stock"; then it is honest scenery and its count comes from the place's facts. A rock becomes a budgeted, storied thing only when kept (GU9).
- Unlooked stars at other dates stay a redraw outside the tracked bubble (your ruling of 26 Nov).

## 5. Migration, in order

Rule for the order: first stop new variants being written, then fold in the old ones from the cleanest to the messiest. Each step is one package with its three tests; core golden changes go one at a time.

| Step | What | Removes | Running threads it touches |
|---|---|---|---|
| R0 | The engine: level rows, the Thing record, `resolve`/`keep`/`pin`, the one test harness. Move `promote_star` onto it with no change in answers | The star's private pin path | "Build the local star map with motion" (its kept set becomes Things) |
| R1 | Stars through time: the tracked bubble and the neighbourhood stream as a level row; a close pass is a real star stub with two ends (CC5 sections 4 and 5, CC7 in part) | The fresh-mass encounter draw; the second supernova source | "Build the local star map with motion" builds this; it should build it on R0, not beside it |
| R2 | Rocks as a level row from the first line of code; "promote a rock" is `keep` | Nothing yet: prevents a new variant | "Build ground materials and rocks" |
| R3 | Landforms, caves and listed craters as level rows; feature ids become Thing addresses; discovered = kept + known | Private placement in `landforms.rs`, `stamps.rs`, `caves.rs`; a separate discovery store | "Label generated landforms for maps", "Build caves as real passages" |
| R4 | Belts and small bodies: makeup centred so it sums, the roster, craters as arrivals from the system's own belt (CC8) | `sse-small::Pins`, the unlinked crater rate | Small bodies, proven core (no live thread found) |
| R5 | Star to system: the system claims its birth mass from the ring; world and companion pins through the one Pin (CC6 in part) | `WorldPin`, `CompanionPin`, the slot matcher's private tolerances | System edit screen, real catalogues (RW11 waits on this anyway) |
| R6 | Haloes and galaxies as a level row; a looked-at galaxy can be kept like a star | Private halo draw glue | "Check photoreal from galaxy to cave" package L10 (galaxy into stars) |
| R7 | Delete: the G0 patch path, old ops, old pin types; saved-file format settles on Things and deeds | The leftovers | Everyone, lightly |

R0 is small (the crate exists, about 3,000 lines with tests). R1 to R3 are work already under way, redirected. R4 to R6 are the accepted conserved chain packages CC6 to CC8, done on the engine instead of by hand. So this is mostly a change of **where** planned work lands, plus R0 and R7.

Risks, said once: R1 and R5 move every unlooked star once (already accepted under CC6, core golden). R3 may move generated features on every world once. Three builders lose a day or two re-pointing. If R0's record turns out too heavy for millions of rocks, the fallback is that scenery levels keep only on demand, which 4.4 already assumes.

## 6. Recommendation

Do it, starting now, because three threads are mid-way through writing their own versions. Start one Opus builder on R0 today, and tell the star map, rocks and labels threads to land on its record. I would hold nothing else.

## 7. Questions

1. **Accept one engine with levels as pack rows (section 4)?** Recommend yes.
2. **Start R0 now and re-point the three live builders at it, costing each a day or two?** Recommend yes.
3. **Keep the ground's 32-bit key as a second family inside the one engine?** Recommend yes; the graphics card needs it.
4. **May scenery levels (landforms, rocks) declare "no stock" and only gain a budget and a history when kept?** Recommend yes. Forcing a mass budget onto every pebble buys nothing anyone can see.
5. **One rule for looking: a look never stores, except where the thing would otherwise vanish (a star outside its time frame); naming, visiting, scanning and editing always store.** Recommend yes.

## 8. What I checked and what I did not

Read: `handover/decisions.md`, `handover/status/conserved-chain.md` and `kept-results.md`, the conserved chain design and splits note, the ground design's package table, and the module headers and key functions of `sse-resolve`, `sse-cosmos` (web, haloes, ledger, stars, star_tree, slot, events), `sse-formation` (inherit, pins, violent, leftovers), `sse-small/member.rs`, `sse-surface` (plates, impacts, landforms, stamps, place_hash, tubes, caves, rivers, named, ground), and the kernel's `adopt.rs`, `cosmos.rs`, `small.rs`, `inventory.rs`, `budgets.rs` and op list.

Not done: nothing run; closure figures are CC1's of 26 Nov, not re-measured. I did not read the open branches of the star map, rocks, caves or labels threads, so "about to write a variant" is from their briefs in project memory, not their code. Novae and pairs were judged from the status notes, not the code. START-HERE was not re-read in full.
