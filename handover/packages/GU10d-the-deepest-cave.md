# GU10d The deepest cave (2 Jan 2027)

Thread "Make caves worth exploring". Alex, 2 Jan: "We can be that 1 in 1,000 interesting cave. So we don't always have
to lean into realistic proportions"; on the card he chose "The deepest, with falls and strata" as the first.

A world with wet, soluble rock has one record cave: its deepest. In the Solar System from the start page Earth's is the
Mizenvel Abyss, 1,311 m down by 13 pits, the deepest 393 m, to a hall 179 m across. Mars and Venus have none.

- **The rule** is data: `packs/base-surface/landforms.json` `records`, checked by `RecordRule::check`. Another record (the
  widest hall, the most crystals) is another rule and its own search.
- **Kernel**: `sse-surface/src/record_caves.rs` finds the place and shapes the cave; op `record_caves`, kept stage
  `surface.record_caves`. `survey_caves` is unchanged. The search takes seconds the first time, so the list asks behind
  everything else, and a site asks for it after the landing. About 7 s of a desktop debug build is reading 200 places
  and 8 tiles. Fewer tiles, or a coarser first look, found a cave half as deep.
- **Secrets**: `cavesForPlayers` gives a player only the rock of a cave within 5 km of where they stand, and no word of it.
- **The list**: `landmarkOfCave` puts it among the world's landmarks, so it is on the one list of points of interest.
- **Drawing**: `ground-record.ts` turns it into hollows that `ground-dug.ts` joins, so it is cut by the same code as what
  people dig. Walls show the site's own layers. `doors` keep two walls true where they meet.
- **Lamps**: `caveLamps`, with a "Light the cave" tick; only those in clear line with the eye are lit (8 at most).
- **`sealed`** (`gpu-surface.ts`): where no sky can be seen the land and sky are not drawn. They showed as bright sparks
  through hairline gaps between faces.

## Mended on the way, for every world
Each lamp lit the near ground, rocks, plants and standing rock twice: once with the sky's part and once with the sun's,
where only bumps turned toward the sun took it. Lamp-lit ground was up to twice too bright and spotted.
`GroundLight.sunned` is the sun's part alone.

## Traps
- A first search holds its kernel for seconds. `Session.recordCaves` puts it behind everything, the sky too (`#search`);
  asked any earlier it kept the stars from a landing. Once made, asking again is quick.
- The river's flow (rain times the rule's catchment) is still worked in `shape`, not in a block. Owed.
- An eye exactly level with a ring of a wall's corners drew the faces between them flat and bright (WebGL2 in software).
  `caveStops` puts people 0.6 m to one side.
- A kernel change makes `build-shell.sh` take about 9 minutes.

## Owed
True on a real graphics card; water that moves and mirrors; about a second's pause while the rock is shaped; a way for
the GM to show the cave to players; ice sheets have no caves; the other records; life in them waits for 4.1.

Pictures: project files `sse4/handover-screens/CAVE-screens/deepest/`.
