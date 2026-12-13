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
| GP6 feed rates, jets, thick discs | `pair::giving_now` (driven, thermal, overflow from the pair's state, the stepper's own pieces); one jet block pair `sse.outflow.jet` + `jet_reach` for young stars and fed remnants alike; `sse.feed.spherisation` thick disc and wind; `sse.light.neighbour_heating` on the donor's face and the disc rim; jets drawn in the whole-body bands, wind glow in True | built (thread "Build jets and thick discs for feeding objects"), third PR stacked on the second, log `packages/GP6-feed-rates-jets-thick-discs.md`, fudge F-GP6 |

## GP6 brief, built (coordinator's ruling 13 Dec 17:57 UTC, after Alex asked for "the lobe the real matter infall the real generated jets")
In this order, one PR, all general:
1. **Orbit-driven rate for hand-placed pairs.** `pair_now` today takes the overflow fit alone (Hurley et al. 2002 eq. 58). That fit truly stops growing at a 5 solar-mass donor (published `min(M, 5)`), and it leaves out the regimes the stepper has: a dwarf held at its lobe by the orbit's loss (BX3 driven transfer, `pair.rs` around line 1305) and thermal-timescale transfer from a donor heavier than its partner. Reuse the stepper's driving through one code path, not a copy. A red dwarf onto a hole comes out at about 2e-11 solar masses a year today, where real pairs run 1e-10 to 1e-8. An SS 433-like 15 + 10 pair comes out at 1.4e-6, about 100 times below SS 433.
2. **One jet block for any accretor.** Widen `sse.outflow.young_jet` (used by `sse-nebula/src/outflow.rs` for young stars). The power comes from the feed's hot or thick flow, the speed from the launch radius, relativistic near a hole. The length is where the jet stalls against its surroundings, and its light comes per band through the light model (mostly radio; visible lines only in SS 433-like jets; the blown bubble about 5 pc for Cygnus X-1). Use the beaming in `sse-light/src/shift.rs`. True shows only what the eye sees; the sensor bands show the rest.
3. **Thick disc shape** when the feed says thick (the SS 433-like pair is 3.5 times Eddington, 98% thick flow), with its wind if that comes out of the same sums.
Then the shared contact envelope and the radiation-corrected lobe. Headless shots of the four hand-placed pairs are in project files `sse4/handover-screens/GP5-screens/`.

## Open
- Massive-star winds (Vink 2001), which would feed Cygnus X-1 by its wind and lighten heavy black holes (F-GP3).
- Opening a showcase pair as a system on the chart.
- Alex's pick of Cygnus X-1 mass set (the coordinator chose Miller-Jones et al. 2021 for now).
