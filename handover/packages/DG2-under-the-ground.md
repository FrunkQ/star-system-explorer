# DG2: dig under the ground, and make caves bigger

Thread "Build the Another Bug Hunt pack", 28 Dec 2026. Alex, 26 Dec: "the carving system can be used to extand caves and
make them more intersting?"; and on mines, "use teh dam and terraforming tools top create mine extractions".

## What it does
- **The record.** A hollow is a groundwork like any other (`set_groundwork`, DG1), with `under: { high_m, open? }`: its
  line, half its width, its floor as `to_m`, and how high it is. One point is a round room, or a shaft when `open`. The
  ground over it keeps its height. A natural cave is never edited: what is dug opens into it, so taking the work away
  gives back the cave as it was. Dates, names, "tell players it is natural" and Undo are DG1's.
- **The rock.** Each hollow is drawn as a solid like a cave's own passages (`ground-dug.ts`; tunnels are
  `passageSolid`'s, with the rock carted away and no fallen roof on the floor). Where hollows meet, each loses the part
  of its walls that lies inside the other (`ground-hollows.ts`): every hollow is a few convex pieces, and a wall's
  triangles are cut along their planes. So widening, rooms, joins and shafts are one step, and dug hollows join one
  another the same way. Only what a dug hollow meets is cut again; other caves are handed back untouched.
- **The tools**, in the ground tools' second row, for the game master: Tunnel, Room, Shaft, Widen, Join
  (`ui-contract/src/hollows.ts`). A press over a cave goes on from its floor. While one is in hand the caves' walls are
  drawn on the ground as lines from above (`HollowLines.svelte`), dotted for natural ones. The tools say how much rock
  comes out and what it opens into.
- **Going in.** A press over a cave or a dug hollow offers the game master "Go inside", and "Back up to the ground"
  brings them out. Players following go in with them (`below_m` in the pose).
- **A roof too thin to stand** (a tenth of the height, or 0.3 m) is not there: a tunnel from the ground starts as an open
  ramp, and a room just under the ground is a pit.

## Mended on the way
- The middle of a round-ended pit's floor could be drawn facing down, so it was missing from above: a four-cornered face
  with two corners in one place was wound by chance (`ground-solids.ts` `quad`).
- **A cave in True was black.** The camera's meter took the first ground a look met, and from under it that is the sunlit
  ground overhead, so Auto set itself for noon. From inside a cave each look now runs through the cave to its own rock,
  with its share of the daylight, or out of its opening (`cave-looks.ts`); a carried lamp's pool is on the cave's floor.
- **Cave floors were black where there is no air.** Light thrown in off the ground outside reached only what faces down.
  Under a roof it now comes from all round, as the register's row says it does (`gpu-standing.ts`).
- **Rock close by was black until its picture was made.** The first upload of the structure pictures sent only those
  ready, so the rest read as shut to the sky; and the picture a rock face takes was last in the queue. The whole kit now
  goes up first, and faces' pictures are asked for with the ground's own (`gpu-ground.ts`).
- **Slits in natural tubes.** Where a tube's width changed by under a hundredth its walls had a gap (40 cm wide in the
  Moon's sample tube), and where it changed by more only the sides were closed, not the roof. A hair's change is now
  drawn as none, and any other step is closed all round (`ground-solids.ts`).
- **Bright specks along a cut.** A face cut beside one that was not left a corner on the other's edge, and a pixel of
  sunlit ground showed through. Such edges now share the corner (`carved`).

## Checks
`crates/sse-record` (`groundworks_tests.rs`, `groundlay_tests.rs`); `ground-dug.test.ts` (1,500 sight lines from inside
each of eight places where hollows meet find rock or the sky and no gap; without the joining, rock stands across them;
a tube that changes size, with 7,200 level looks along its walls; no corner left on
another face's edge; the meter's looks against the drawn faces); `hollows.test.ts`; `tests/ui/hollows.e2e.mjs`.
The step, the corners and the joining were each seen red with the mend taken out.

## Not done
- Nothing warns that a roof is wider than this world's rock holds. The kernel has the law for lava tubes; sending it with
  the cave survey moves the core golden, so it waits for a turn in that lane.
- The sun through a shaft lights the shaft's own floor, never the cave's floor beside it (register,
  DG2-light-between-hollows).
- Caves show where one lands and walks, not on the map. Water does not run into them, and air does not change in them.
- No tool presses from inside a cave into its wall: start a tunnel from the cave's floor and give its other end from
  above.
- True on a real graphics card has not been looked at.
- "Ships and stations" used to show only with a game pack stacked, so a GM who placed a pack's buildings, or their own design, had no list with the eye that shows a thing to players. It is now always on the system and world lists, and lists anything placed. The five digging tools and the five under the ground share one row: two rows covered the ground that the dam walk presses.
