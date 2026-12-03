# Status: writing a world's history by hand (track WH)

Owner thread: "Design hand-authored planet histories" (Fable, design only, opened 1 Dec 2026). Design: `handover/design/SSE4-world-histories-design.md` (copy in project files `sse4/designs/`). Mock-up: https://claude.ai/artifact/NCRpzYZhTp3F5Sk4pjuPaM (file and screens in project files `sse4/handover-screens/WH-mockup/`).

Only the owner thread edits this file. Index and standing rules: `handover/START-HERE.md`.

**Passed to a builder by Alex on 1 Dec 2026 23:36 UTC** (thread "Build the system edit screen"; design section 2G is the brief: this is the system-level edit screen, adapt to the existing interface and do not copy the mock-up, constructs are a placeholder, drag and hand typing stay the exact tools). Nothing is built yet. The builder keeps its own status file; this one records the design. The ten questions for Alex are in the design's section 17.

The one idea: a goal is a region (a requirement profile or an atlas class) by a date, by someone. The gap is the atlas's own fit per reading. A trick is a dated event that some accepted design already describes (a built thing's component, a dated source on the air's store, seeded life, a push), named in a pack catalogue. A fixed-rule planner (Reach it, run over events; no language model) orders and sizes tricks into up to three routes, runs each for real once, and one press writes a route into the history as authored events. Where no event can do it, it says "never, unless it formed differently" and offers ways out. The class map runs the same planner between two classes.

Two jobs kept apart (Alex, 1 Dec 22:03 UTC; design section 2A): **back-writing** a natural history so the world is right for the campaign's today (natural causes only; the birth orbit first as the cheap fix, then what it was built from, then natural events in its past), and **terraforming** (deliberate works by a capable people, at any date). The mock-up shows both.

One wizard, four ways in (Alex, 1 Dec 22:14 to 22:20 UTC; design section 2B): New world (class catalogue, distance slider, bands and groups), Change its history, Terraform it, Fine-tune (a hand-set result is a pin with three ways on; the giant gallery filtered by temperature and one-cause colour sliders such as an ice giant's methane). Section 2C proposes the rules for editing the star. The mock-up is now this wizard.

Guide first, pictures, two catalogues, any liquid (Alex, 1 Dec 22:26 to 22:29 UTC; design section 2D): each page opens with numbered steps and one choice, explanations are closed folds below; every kind shows its own render and a time slider shows a route happen; the catalogue is two lists, natural and built; the liquid reading is "Open liquid" by substance, which needs kernel ask K8 for anything but water. Mock-up version 5 shows all four.

The system strip and the star editor (Alex, 1 Dec 22:47 to 22:48 UTC; design section 2E, mock-up version 6): the tabs across the top are gone. A vertical strip of the system (star at the top, worlds outward) fills as worlds are added and is the only navigation; a selected world has the other three ways in as its tabs; New world no longer asks for a star. The star has its own page: pick it on an HR diagram (a press gives a mass and an age, so a dying red giant is one press), age slider along its own path, then single, close pair, wide pair or pair of pairs, stable ones only.

Humans are one species among many (Alex, 1 Dec 23:33 UTC; design section 2F): the goal sentence has two drop-downs, which species and how protected (in the open, with breathing gear, in sealed suits); "shirt sleeves" is retired; classes named for a species are made per species; the strip's green stretch is the liquid-water zone.

Rules from Alex recorded in the design (section 8): a hand-made eruption draws from the lava budget where it can and is marked "extra, by hand" where it cannot (13:37 UTC); a postcard of a hand-tuned world cannot be sent as a link and travels with the save file and its events (13:43 UTC).

All of it is beyond SSE3 parity, so it waits behind the parity packages, except WH1 and WH5 which could go early (question 7).

| Package | State | Log |
|---|---|---|
| WH0 read the sources for the catalogue's rates and costs; sheet rows and fudge rows | proposed | |
| WH1 `author_event`: add, replace, strike and restore on the history strip; the event card; marks | proposed | |
| WH2 the catalogue of tricks as pack data; add a trick by hand, drag its size, traces follow | proposed (needs AG1 to AG3) | |
| WH3 the goal line and gap list over profiles and classes | proposed (needs kernel K14; K8 for liquids other than water) | |
| WH4 `plan_route`, route cards, Make it so, what you live with | proposed | |
| WH5 the class map | proposed | |
| WH6 never, and the ways out; change-the-birth what-if; capture | proposed (needs a capture block) | |
| WH7 civilisations as "who": capability at a date, immature tricks slower | proposed (needs future tech) | |
| WH8 the wizard's New world way in: catalogue, distance slider, bands, groups, search | proposed | |
| WH10 the system strip as the wizard's navigation; the star editor on an HR diagram with mass and age, and the stable arrangements of stars | proposed (arrangements need multi-star generation) | |
| WH9 Fine-tune's pin rule and three ways on; the giant gallery and one-cause colour sliders as fine-tune steps | proposed (needs parity P2 to P4) | |

Asks of other tracks (design section 13), none of them new work: K11 and K14 (editing, kernel), AG1 to AG3 and the dated-source hook (air that ages), LE7 (life), world-changing components reading the same stores (megastructures), a capture block (dynamics), an order of causes on the atlas's axes (atlas).
