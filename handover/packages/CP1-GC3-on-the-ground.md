# CP1, CP2, GC1 to GC3: things built on the ground (25 Dec 2026)

Thread "Build the jungle drop". Alex, 19 Dec 2026: "Constructs need to be placed on a poi and placing one on a planet
creates a poi to return to. Users can scatter crashed ships, etc."; a landing pad is "just part of a modular based
repeatable flat polygon surface with markings and lights - just like a ship component".

## What was built

- **CP1, a construct on the ground stands at a place.** `putConstructs` (`ui-contract/src/by-hand.ts`) puts it at a
  place already on the world's map, or makes one there named after it: one change, one Undo. Several may share a place,
  each at its own offset. Any kind may stand on the ground. The place outlives what stood there. Voyage's place picker
  lists such places, and players see one only when it is disclosed.
- **CP2, wrecks and scatter.** `State::Landed.wrecked` holds what brought it down, in words. "How many" and "scattered
  over" put up to 40 in one press, each at a place of its own, one Undo.
- **Made to a design.** The kernel's `create` takes a `design` in place of a `template`, so anything the Shipyard or a
  pack holds can be put down with no template.
- **GC1, drawn.** `renderer/src/ground-built.ts`. A design with a slab stands level at the highest ground under it, on a
  foundation carried to the lowest; one with none settles on its feet as a landed craft does. Plants, rocks and canopy
  keep off. Lamps light when the sun is low. The nearest 40 within 12 km are read (`views/surface/src/built-here.ts`)
  and sent to players with the landing.
- **GC2, decks.** A part of kind `deck` with nothing but markings on it is a deck. A site on or within 30 m of one lands
  there: `plan_descent` takes `deck` and answers slope, roughness and strength from it, by name.
- **GC3, parts and designs** (`scripts/build-base-parts.py`): pad tile, slab, markings, pad light; designs Landing pad,
  Ground base and Air plant, in the parts pack's `designs`.
- **On the ground, "Put something here"** (game master) opens the same form with the spot 60 m ahead filled in.

## Traps

- What is created must be dated as edits are (`editedAt`): the campaign's now, in whole seconds, can fall a minute later
  than the same moment held in years, and then the Undo that withdraws it finds nothing there.
- Such a date passes 2^53 s, and a plain number rounds it, up about half the time. `createFrom` sends it with
  `secondsNotAfter` (intent.ts), so the made thing is never dated after the Undo.
- The parts pack is not in `session.stack().base`: read it through `readPartsFile()`.

## Not done

Drive heat and blast on a deck, crash debris, and walls that stop a walker (fudge register, GC1-built-on-ground). In
Chart, built things are flat ink, as the lander is.

## How it was checked

Kernel `ground_constructs_tests`; `by-hand.test.ts` against the real kernel; `ground-built.test.ts`; in the browser
`tests/ui/ground-built.e2e.mjs`. Looked at in Chart, Lines and True on software GL: project files
`sse4/handover-screens/GC1-screens/`. True on a real graphics card is owed.
