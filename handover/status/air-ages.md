# Status: air that ages (track AG)

Owner thread: "Age every world's air and seas" (Opus, from 27 Dec 2026), which builds it; before it, "Show a star's death from the ground" (GD2, TP11). The design is by "Design air that ages" (Fable, 1 Dec 2026). Design: `handover/design/SSE4-air-that-ages-design.md` (copy in project files `sse4/designs/`).

Only the owner thread edits this file. Index and standing rules: `handover/START-HERE.md`.

**ACCEPTED by Alex 26 Dec 2026 21:26 UTC** ("yes to all", answering the coordinator's five questions, of which the second was: air that ages becomes the one system for air and sea loss, its recommendations taken). Asked for by Alex on 1 Dec 2026 10:36 UTC ("yes to all", answering question 5 of the SSE3 parity audit, package P6: start the design now, design only). The five questions for Alex are in the design's section 15; the routine choices for the coordinator are in its section 16.

The one idea: each world keeps an amount of each gas in moles. Blocks add to it and take from it over time (birth, volcanoes, decay gases, impacts, escape, rock, sunlight, life, built things), each working out for itself whether it matters. A fast step says where each gas sits at a date (air, sea, frost, molten rock), and the pressure and mix every reader already reads are worked out from that. It is a march on the heat history's grid. Nothing is switched by class or name.

What it found on `main` (f0100e0b): a grown rocky world has no pressure in the kernel unless typed (`adopt.rs`), is drawn with the pack's Earth mix (`sse-surface/src/climate.rs`), and is warmed by a typed 30 K (`greenhouse_k`); every grown giant has one protosolar mix. Formation's outgassed water, carbon dioxide and gas mix are worked out and read only by the advice op.

| Package | State |
|---|---|
| GD2 the first of it, built from the far end: dated accounts of sea, steam and air over a star's ageing, loss by hard light and by wind, in blocks (log `packages/GD2-seas-boil-and-air-goes.md`) | built 26 Dec 2026 |
| One kernel answer to "this world at this date" (TP11 part 3, log `packages/TP11.md`), read by the card, globe, climate and ground alike | built 27 Dec 2026 |
| AG0 read the sources, sheet rows | accepted |
| AG1 own air at birth: each gas kept by itself, and the ground warmed by what is there (log `packages/AG1-AG2-air-and-seas-from-birth.md`) | built 27 Dec 2026 |
| AG2 loss over age: one march (`crates/sse-air`) for formation, the look ahead and the kernel. Formation's `xuv_fluence` and `sse.atmosphere.envelope_loss`, `atmos.rs` `escape_flux` and the oxygen block's own 2.5e13 are gone (same log). Core golden lane | built 27 Dec 2026 |
| AG3 volcanoes and decay gases through time | accepted; needs HF4b.2 and HF7.1 on main |
| AG3b great eruptions as a stream, so short carbon dioxide spikes appear (added on Alex's question, 1 Dec 2026 13:23 UTC) | accepted |
| AG4 rock's take of carbon dioxide and oxygen, lost seas, runaways | first form built 27 Dec 2026 (rain on land, buried crust gives it back; same log); gas dissolved in seas, the sea floor, plates and lids, carbon and nitrogen in the mantle, and lava from the heat engine built 28 Dec 2026; left: impacts, slow losses, oxygen, catalogued worlds' rock. A grown Mars keeps 1.3 to 3.4 bar because the heat engine's Mars melts too much: that track's fault, not to be corrected here |
| AG5 sunlight chemistry by lifetime; closes F-ATMOS | accepted |
| AG6 life's oxygen and methane onto the store | accepted; after L2-feed lands |
| AG7 dated sources and events, `built.gas` (MG8's air side) | accepted; needs ER3 |
| AG8 screens (Air lines, Air over time, Hold) | accepted |
| AG9 the acceptance test: a second Earth grown from pinned causes, scored against the known record over many seeds (design 12A; Alex 1 Dec 2026 13:26 UTC: "good acceptance test i feel") | accepted; needs AG4, AG6, AG3b, the heat track's parked work, L2-feed and hand-written events |

## Asks of other tracks, if accepted (each owner adds the row to its own status file)

| Ask | Owner | What |
|---|---|---|
| Thermal escape block | MF8's owner (light thread) | AG2 builds MF8's thermal channel; agree block names first. The other channels stay MF8's |
| Volatiles leaving with the melt | heat flow thread | carbon, nitrogen, sulphur and the decay gases ride the "what leaves with the melt" rule as water does; AG3 receives HF7's dated water |
| Reducing gases and hydrogen escape by age | life thread (L2-feed) | read from AG when they exist, in place of the typed supply; the air box moves onto the store in AG6 |
| P3 on AG1's store | parity audit's P3 builder | giants take their mix from the shared store, not a second private one |
| Nitrogen, ammonia and methane ices as formation groups | formation | later; until then nitrogen and sulphur are cited shares with a fudge row |
| TX8 on the fast step | thin air (TX) | rock vapour is a gas whose condensed store is the ground |

Sources: found with Consensus on 1 Dec 2026, abstracts only; the list is the design's section 17. AG0 reads and scores them.
