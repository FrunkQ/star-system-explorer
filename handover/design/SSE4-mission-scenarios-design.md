# SSE4: mission scenarios, how many flights it takes (track MS)

Status: **proposed 28 Dec 2026**, not yet accepted. Thread "Plan colony missions to Mars and Moon". Nothing is built. It rides into the repo with the first build PR (MS1). Checked against main at `23e9c1ae` and the Starship to Mars pack at `9aa592246`.

Alex, 28 Dec 2026 10:47 UTC (cmsg_01GfHXPYo5jriztTyorb19BHN7h3EkyTwsT98zWZwHLnuv): "how many rocket flights to get a manned colony on Mars - all the fuel runs, robots assembling base first before humans... a "likley scenario" that can be summarised on teh first screen - one of a bunch of scenarios - same to moon, etc. Overview screen shows the number of vessesls, etc and fuel used and the mission plan to accomplish with tmimngs (baring in mind Mars ordbit) ... we can let spaceX fiddlew witrh teh figures but this may be a quick way to test scanrios before real analysis".

Mock-up: https://claude.ai/artifact/FzumyCdUezqH3APj9Wuw1c (copy in project files, `sse4/mockups/2026-12-28-mission-scenarios/`). Its sums are a hand copy of the pack's; it gives the pack's totals for each window (193 launches to the first people, 334 in all).

## 1. The short answer

1. **A scenario is a short record any pack can carry.** It lists steps: what goes, how many, in which window, by which road, with how many people. The Starship pack's Mars plan is the first.
2. **Totals are always counted from flights, never typed.** One count reads flight logs, whether a pack's or ones just worked out from a changed scenario.
3. **Changing a figure works the plan out again** with physics blocks and the app's own navigation. The pack is never altered: the change is the user's own copy, with "Put it back".
4. **It is a quick test and says so.** Every input is marked flown, announced or our guess. Every total is marked worked out.

## 2. The screen, top to bottom

- **Scenarios** to pick from, each with its number of launches.
- **The answer as a sentence**, then six figures: ships, tanker flights, fuel stores, fuel poured in orbit, tonnes landed, first landing.
- **The picture**: dates across, distance to Mars up. The close passes are the dips, so why ships leave when they do can be seen. Under it, when tankers fly and who is at the base. For the Moon the line is flat, and the tankers set the pace.
- **The plan, step by step**: one square for each launch, and controls for ships, window and road.
- **Figures to argue with**, each with its mark, and **what moves the answer most**, worked out by changing each by a quarter.
- **Does it hold together?** Robots before people, tanks big enough, speed at Mars's air, fuel for the way home. It warns; it never refuses.

It opens from the pack's own offer on the front page (`introduction.opens`) and from "Plan a trip". It gets a `rail` entry, not a tab.

## 3. What a scenario record holds (`sse.scenario/1`, under `provides.other.scenarios`)

| Field | Holds |
|---|---|
| `id`, `name`, `to` | what it is called and the world it goes to |
| `steps[]` | words; craft ids and how many of each; earliest date; road (easier or quicker); people; tanker craft, stores, pads, days to fill |
| `figures[]` | the inputs a person may change, each with value, unit, range, mark and source |
| `home` | what comes back, and where its fuel is made |
| `flown_by` | the logs that fly it, where the pack has them |

Craft weights, tanks, loads and engines come from the craft pack. The record never repeats them.

## 4. Counting from the logs

The rule, tried on the pack's own logs at `9aa592246`:

| Total | Rule | Result there |
|---|---|---|
| Launches from Earth | the pack's launch rows (`catalogue.json`), one each. Not `launch` events: a ship and its booster both log one, and so does a ship leaving Mars | 341 (334 in the plan and 7 test or trial flights); there are 677 events |
| Fuel poured into ships | `stop` `refuel` with `from_construct_id` a store in orbit | 32,443 t |
| Fuel taken to stores | `stop` `load` of propellant on a store | 36,400 t |
| Landed | `stop` `unload` of cargo on the world | 6,480 t |
| Made there | `stop` `refuel` from a base | 796.5 and 674.9 t |

Every transfer is logged on both sides, so only one side is counted.

Three gaps, the first two agreed with the Starship thread, which adds them after its pack's turn:
- **Boil-off is not in the logs.** Taken up less poured out is 3,957 t, but only 1,575 t of that boiled; the rest is still in the stores. The pack will log it as a `stop` of type `vent` on each store, marked estimated, until tanks lose fuel over time as physics.
- **What a flight is for** is only in the craft's name. Launch rows gain `purpose`, `step` and `construct`; stops carry the step in `journey_id`, a field they already have. The record's `flown_by` names those steps.
- **Fuel burned climbing from Earth is not logged.** Counting every rocket as full (1.89 million t) is an upper figure and is called that.

## 5. Working out a changed scenario

| Need | Have | To build |
|---|---|---|
| Windows and roads | NAV's Lambert courses | an arrival that brakes in the air: NAV counts a braking burn at Mars, so its best date is not Starship's |
| Fuel for one ship | `Ship::propellant_for` | a block that works back from landing: landing, course fixes, push out of orbit |
| Tanker flights | nothing in the app; the pack's script has `Campaign.book` | a flow: a store filled one load at a time, losing a share a day, never empty or over full |
| Landing fuel | the app's own descent | nothing: call it for the craft and load chosen |
| Fuel made there | the pack's script | a block: ice, methane and power per tonne, with NASA's study as source |

New physics arrives only as blocks in a flow, so the tanker and fuel sums are never Rust loops or screen code. The answer is a list of flights in the log's own shape. The same count then reads it, and "Fly it" can write it to the campaign so the ships move on the map.

## 6. What the mock-up fakes

- Mars windows other than the pack's come from average orbits (within 0.02 km/s of the pack's pushes on its four windows), not from NAV.
- Landing fuel is scaled by weight from the pack's landings, not flown again.
- The Moon plan is our sketch. Pushes: 3.13 km/s out, 0.90 into Moon orbit, 2.00 down, 1.90 back up, 0.90 home. They are round figures and need sources before they ship. The lander's 106.6 t is the craft pack's guess.
- The all-V4 plan is a sketch too: the same tonnes in fewer, bigger ships.

## 7. Packages

| Package | What | Waits for |
|---|---|---|
| MS1 | the record, the count over logs (one kernel op), and the screen reading the Starship pack; nothing can be changed yet | the Starship pack on main |
| MS2 | the blocks of section 5 and changing the figures; the pack's own numbers must come back out unchanged | MS1, a block lane turn |
| MS3 | the Moon scenario, with sourced pushes and flown logs | MS2 |
| MS4 | "Fly it": a changed plan put on the map; make your own, by hand or with Orac | MS2 |

Checks: MS1's count gives 334, 32,443 and 6,480 on the pack; MS2 gives 193 and 334 from the record alone. Each check is first seen to fail with its rule removed.

## 8. Questions for Alex

1. Is the picture of distance against dates the right centre for the screen? Recommended: yes.
2. Should a changed plan stay on this screen until "Fly it" is pressed? Recommended: yes, so trying figures never fills the map.
3. Are these four scenarios the right first set? Recommended: yes, then asteroids and Mars's moons once people can make their own.
