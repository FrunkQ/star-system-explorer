# BM3: mines that dig

Thread "Build a procedural base maker", 26 and 27 Dec 2026. Follows BM2 (`BM2-industry-and-cities.md`) and uses the records of DG1
(`DG1-dig-and-add.md`).

Alex, 26 Dec: "solid - stirage and holes", "use teh dam and terraforming tools top create mine extractions and spoil tips",
"unnatural feature by definition like on earth".

## Built

- A base that mines has dug its pit and heaped its tip when it is put down. The kernel says how much rock (`pit_m3`, `spoil_m3` of
  `base_sums`); `base-digs.ts` gives them their shape: benches 15 m high, one record each, widest first, and one heap at the slope loose
  rock stands at. A test adds the shapes up and holds them to the kernel's volume within 2%.
- They lie past the works, clear of everything and of each other, with a haul road to each. Whoever is looking is left at the edge of the pit
  or the base, not in the hole. In the floor plan by hand they are rings that can be moved.
- They are DG1's own records (`kind` "mine pit" and "spoil tip", `made_by` the base), so a press says artificial and how deep, landings are
  judged on them and the game master can pass them off as natural.
- A pit's benches are one work to a person (`oneWork`): one line when pressed, one mark on the map, passed off or taken away together.
- One Undo takes the base, its pit and its tip back, and Redo brings them. An entry of the undo stack may be `joined` to the one before.
- The world's maps (the one you land from and the one on the ground) mark made ground by name, as artificial (`madeGround`).
- Orbiting craft (UR8) read the ships pack through one shared reader (`readShipsFile`), which three other screens now use in place of a fetch of their own.

## Checks

`base-digs.test.ts`, `base-maker.test.ts`, `groundworks.test.ts` (ui-contract), and a mine dug, marked and undone in
`tests/ui/base-maker.e2e.mjs`.

## Not done

- A base kept as a design in the Base yard keeps its buildings, not its pit.
- The pit is not in the maker's small picture, only in words and in the floor plan.
- No ramp down into the pit, and it is as deep on its first day as on its last.
- A mined-out asteroid with trusses and lifts in its holes (Alex, 26 Dec, 18:28) is the next package: "Round an asteroid" still wraps a whole rock.
