# DG1: dig out and fill in ground

Thread "Build the Another Bug Hunt pack", 26 Dec 2026. Alex, 13:32 to 13:36 UTC: "can we add these as user terraforming
tools to dig/add like a delta - should be fast and efficinnt"; "depending iupon wheer you can say "artificial - dug out
or filled oin when clicked on"; "the yser can "fobb it off as natural feature"", "the gm i mean".

## What it does
- **The record.** One dated event for each work (`record.groundwork`, `crates/sse-record/src/groundworks.rs`): a line of
  points, a width, a side it fades over, and either metres added or a level to bring the ground to. The world's own
  ground is never changed; works are laid over it in the order made. Kernel ops `set_groundwork` and `groundworks_on`.
  `kind` (added with DM1) says what a work is for; the base maker writes the same records for pits, tips and platforms.
- **The ground.** The kernel (`groundlay.rs`) and the renderer (`ground-works.ts`) do one sum, held to one golden
  (`tests/fixtures/groundworks.json`). The renderer lays again only the nodes under a work that changed, so taking one
  away gives back exactly what was there. Fresh ground is bare; plants grow on it once it is passed off as natural. The
  diagram's cells are tens of metres wide, so a cell a work reaches is drawn as a finer grid (`ground-worked.ts`).
- **Landings** are judged on the ground as worked at the date they are made.
- **The tools** (`GroundTools.svelte`), on the ground, for the game master: dig, raise, level, cut, bank. The change is
  drawn as it is shaped with the rock it moves, and written only when it is kept: one deed, one Undo.
- **A press on the ground** says natural, or "Artificial: dug out, 5 m" or "filled in". The game master can tell players
  it is natural and give it a name; players then get the shape and that name and nothing that says it was made.

## Speed
In the browser on a busy four-core machine with no graphics card: 0.2 s from the press to the pit drawn and its rock
counted, about 1 s to keep it.

## Not done
- Works show where you walk and land, not on the globe, the map or ground past 6 km from the site.
- A river does not turn into a cut or pool behind a bank (the lake is the dam's package, next), and the climate does not
  answer.
- No dates of a dig growing day by day: it is there from its date.
- Caves (widen, join, shafts) use the same record later.
- True on a real graphics card has not been looked at.
