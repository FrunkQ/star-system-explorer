# Status: air that ages (track AG)

Owner thread: "Design air that ages" (Fable, design only, opened 1 Dec 2026). Design: `handover/design/SSE4-air-that-ages-design.md` (copy in project files `sse4/designs/`).

Only the owner thread edits this file. Index and standing rules: `handover/START-HERE.md`.

**PROPOSED, not accepted. Nothing is built.** Asked for by Alex on 1 Dec 2026 10:36 UTC ("yes to all", answering question 5 of the SSE3 parity audit, package P6: start the design now, design only). The five questions for Alex are in the design's section 15; the routine choices for the coordinator are in its section 16.

The one idea: each world keeps an amount of each gas in moles. Blocks add to it and take from it over time (birth, volcanoes, decay gases, impacts, escape, rock, sunlight, life, built things), each working out for itself whether it matters. A fast step says where each gas sits at a date (air, sea, frost, molten rock), and the pressure and mix every reader already reads are worked out from that. It is a march on the heat history's grid. Nothing is switched by class or name.

What it found on `main` (f0100e0b): a grown rocky world has no pressure in the kernel unless typed (`adopt.rs`), is drawn with the pack's Earth mix (`sse-surface/src/climate.rs`), and is warmed by a typed 30 K (`greenhouse_k`); every grown giant has one protosolar mix. Formation's outgassed water, carbon dioxide and gas mix are worked out and read only by the advice op.

| Package | State |
|---|---|
| AG0 read the sources, sheet rows | proposed |
| AG1 own air at birth (the store, birth terms, fast step, infrared depth from columns) | proposed; with AG2 and P3 this is SSE3 parity for air |
| AG2 loss over age (the march, thermal escape, the star's own ultraviolet history, marks) | proposed |
| AG3 volcanoes and decay gases through time | proposed; needs HF4b.2 and HF7.1 on main |
| AG3b great eruptions as a stream, so short carbon dioxide spikes appear (added on Alex's question, 1 Dec 2026 13:23 UTC) | proposed |
| AG4 rock's take of carbon dioxide and oxygen, lost seas, runaways | proposed |
| AG5 sunlight chemistry by lifetime; closes F-ATMOS | proposed |
| AG6 life's oxygen and methane onto the store | proposed; after L2-feed lands |
| AG7 dated sources and events, `built.gas` (MG8's air side) | proposed; needs ER3 |
| AG8 screens (Air lines, Air over time, Hold) | proposed |
| AG9 the acceptance test: a second Earth grown from pinned causes, scored against the known record over many seeds (design 12A; Alex 1 Dec 2026 13:26 UTC: "good acceptance test i feel") | proposed; needs AG4, AG6, AG3b, the heat track's parked work, L2-feed and hand-written events |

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
