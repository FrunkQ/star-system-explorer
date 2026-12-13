# Status: general star pairs from packs (track GP)

Owner thread: "Build general star pairs from packs" (13 Dec 2026). Only the owner thread edits this file. Track BX
(`status/binaries.md`) owns the pair stepper itself; this track feeds it general starting conditions and makes
every system use it.

## Alex's words (13 Dec 2026)
- "this all done in editable physics blocks or kernel changes? Juts to find where we need to add more flex for new
  info like this to make SSE4 easily extensible"; "we wnt general systems - not point fixes".
- Yes to all four steps in order (card on the Gaia thread).
- "all general systems - slide a small star next to a big and they will start feeding off each other", "and
  deforming": the flow and its picture come from any pair's physical state, hand-edited pairs included.
- "show us a pic - maybe worth filming when ready for teh trailer".

## Packages
| Package | What | State |
|---|---|---|
| GP1 starting table | One table by primary mass in base-cosmology `stars.pairs` (Moe and Di Stefano 2017), read by formation and the galaxy fill; Rust copies gone | PR 1170, log `packages/GP1-GP2-starting-table-and-remnant-rule.md` |
| GP2 remnant rule | Three blocks (core at death with metallicity, white dwarf mass, remnant from core), one door `sse-cosmos/src/death.rs` for every caller | PR 1170, same log |
| GP3 pairs aged when opened | Every multiple system aged through `pair::age_node` when formed or opened, its result kept as the system's facts; `BinaryRules` and `PairSettings` from the base-time pack; unvisited map dots stay as drawn; a logged, non-gating Gaia scoreboard row | built, second PR, log `packages/GP3-pairs-aged-when-opened.md` |
| GP4 showcase pairs as data | X1 and a measured Cygnus X-1 in base-cosmology `stars.showcase_pairs`, the Black holes view fed by each pair's own flow | built, second PR, log `packages/GP4-GP5-showcase-pairs-and-drawing.md` |
| GP5 drawing | Op `pair_now` (any pair from its facts); True draws the donor's Roche shape, the stream from L1 and the disc | built, second PR, same log; real-GPU look owed |

## Open
- Massive-star winds (Vink 2001), which would feed Cygnus X-1 by its wind and lighten heavy black holes (F-GP3).
- Opening a showcase pair as a system on the chart.
- Alex's pick of Cygnus X-1 mass set (the coordinator chose Miller-Jones et al. 2021 for now).
