# The Yard: parts, sets and ships for the store (track YD)

Owner thread: "Build the Yard's part and design formats" (Opus, from 8 Dec 2026). Design
`handover/design/SSE4-parts-yard-design.md`, accepted by Alex 8 Dec 2026 01:00 UTC ("Yes to all recs"; section 14A).
Design questions: thread "Design a ship parts creator site".

| Package | What | State |
|---|---|---|
| YD0 | `sse.part/1` strict, shared cases; `sse.design/1` one record (stated form, year, pinned parts packs); pack key `designs` | merged PR 1097 (`packages/YD0-YD1-part-and-design-formats.md`) |
| YD1 | `check_part`, `check_set`: Real, Plausible, Fictional from base-tech's marks and balances | merged with YD0 |
| YD18 | Stores (`holds` + keeping rule), `runs_on` for any part, `propellant:<id>` lines, kinds `drive` and `store`; sums: held, keeping power, endurance, checklist lines (design 18.4 fixes 1 to 4) | merged PR 1114 (`packages/YD18-stores-and-running-parts.md`) |
| YD19 | Ship states: parts that move (`motion`: hinge, slide, reel with named poses), `states` on `sse.design/1` (mounts joined, released or let out; poses; spin; timed changes), sums for each state in `ship_sums`, spin gravity and let-out radius blocks; Session `checkPart`, `checkSet` | kernel merged (`packages/YD19-ship-states.md`); on screen: strip, States tab, played changes, true spin, State row on a craft's card (`packages/YD19b-ship-states-on-screen.md`). Next: Auto states and star-facing panels, with YD15 |
| (fix) | The builder reads its palette from the loaded packs (a set's or fan pack's parts show) | PR 1117 |
| YD2 | The bench in the Shipyard, beside the ship builder in SSE4's Workshop (ruling 8 Dec, design 7.0; no separate shell) | next |
| YD3 | Sets: pack sheet, builder on a draft set's palette, Keep in this set, Save the file | after YD2 |
| YD4 | Proving flights; Try it in SSE4 | after YD3 |
| YD5 | Inner system set, built in the Yard | after YD4 |
| YD6 | Fusion, Interstellar, Past the limits sets | after YD5 |
| YD7 | Explorers: checker reads parts and designs, covers, set page | any time after YD0 |
| YD8 | Connect and Publish from the Yard | replaced by the push to the store (PS4 sheet, PS7 Shipyard door; `status/push-to-store.md`). Until the Shipyard's menu entry lands, `drive("publish", { pick: "designs/<id>" })` opens the sheet on a kept design |

**Postcards from the Shipyard** (PR 1133): Take a postcard on a kept design, with the front drawn by the builder off screen. These are the store's listing pictures.

**Paused 9 Dec 2026** (Alex: trim token use this week; fundamentals and prerequisites first, packs and ship content later). The Yard restarts in a fresh thread when Alex or the coordinator says so. Next, in order:
1. YD15 with Auto states, star-facing panels and power from the true angle (YD19b left them).
2. Go there on a ship postcard opens its design.
3. YD21 (build steps as commands, for the Expanse end-to-end test).
4. YD2 (the bench).
