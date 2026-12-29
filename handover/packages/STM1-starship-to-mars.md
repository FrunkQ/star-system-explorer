# STM1: the Starship to Mars packs

`store-packs/starship-to-mars-craft` and `store-packs/starship-to-mars`, written by `scripts/starship-to-mars/`. Ruling: `handover/decisions/0020-rulings-during-the-build/2026-12-27-starship-to-mars-pack.md`. What is flown, announced or ours: the packs' READMEs. Unofficial; Alex publishes them.

## General, for any craft or pack

- **A lander can steer by rolling** (`steered`, `crates/sse-nav/src/descent.rs`; the law is the block `sse.flight.level_lift`): it turns its lift up, aside or down to fly level where the air first bears it, and lights its engines for the height its stop really needs. A big ship straight from Earth does not get down at any fixed bank: it dives, or skips off. Craft that do not say `steered` fly exactly as before.
- **A lander can turn over** (`flip`: seconds, and the area and drag it has on its tail): it falls on its belly and stands up as its engines light. The sums use the tail's own drag from then on. The Surface film draws it across the wind, its belly glowing, then turning (`flipUp`, `flipTurn` in `landing-film.ts`; `on_belly` in `surface-lander.ts`).
- **Logistics are journey stops**: load, unload, refuel, mine, depart and arrive events with tonnes, kilograms of propellant, whom from and how long. Any later sum over journeys can read them; nothing here is a new format.

## Found by flying it

- A ship with 100 t for Mars needs about 570 t in orbit, legs and all, not a full tank: six tankers of 100 t.
- The spring 2033 quick road leaves at 55 degrees to the equator. From Louisiana that needs a steep orbit, which costs lift; the slow road of 274 days does not. So people take the first and cargo the second.
- Seven depots, or ships that wait weeks in orbit, are needed to send twenty ships in ten days: one tankful fills three.
- A ship on Mars needs about 800 t to come straight home with 20 t aboard.
- The fourth ship (V4) with 200 t cannot land on its three thick-air engines; it takes six. It needs 25 tanker flights for each 1,000 t landed, the third ship 65.
- A bare steel depot would boil off about 35 t a day against 22 t arriving: it never fills. Wrapped, the whole plan loses 14 tankers' worth. Stated estimate (`bare_loss` in `build_timeline.py`); see Owed.

## Legs (28 Dec 2026)

- **A ship can stand on its own legs** (`tailFeet`, `lander-rest.ts`): parts of kind `legs` whose feet are the lowest thing on it. The landing, and a ship standing beside a base, judge slope and tipping by the feet, not the hull's rim; before, a legged ship tipped as if it had none.
- **A leg clipped to a hull faces out at its clock** (`standingShape`, `solid-pieces.ts`), its own +y outward, as its hinge was already read. Other flat-sided parts keep the build's axes.
- Parts: `landing-leg-ship`, `landing-leg-v4`, `moon-leg`.

## Traps

- `along` places the middle of a part, and a part on a hull is drawn from one radius out from the skin.

- A tanker's log holds many flights: its pad, its booster and its depot share it, so launches are made in time order (`Campaign.run`).
- `ships_at` lists at most twelve names at a world: find a world by its address, not by who stands on it.
- NAV's own best date is not Starship's: it counts a braking burn at Mars, and Starship brakes on the air.

## Bare steel

- Every ship but the white Moon lander and depots wears `steel-bare` (`look.plate`, `PAINTED` in `build_craft.py`). In space it mirrors its world (HC10).
- In the landing film a livery whose plate is metal (`bareMetal`, `livery.ts`, 0.3 metal or more) is lit by the ground view's own metal (`shining`, `gpu-surface.ts`): the star's glint, the sky and the ground. Painted craft are drawn as before.

- A craft moved to a flatter spot drifted sideways until it touched (15 m/s for a 360 m move) and the film leaned it over by 60 degrees at 10 m. It now moves across between 1,500 m and 100 m (`craftAt`, `Surface.svelte`).

## Owed

- Boil-off as a general thing: a part can say what it loses a day (`holds.keep.loss_per_day`, `crates/sse-nav/src/part.rs`), but nothing takes it off over time.
- Legs that fold in the landing film: it draws one shape all the way down for a craft that lands on its tail.
- The Moon lander's last 100 m on its high ring (`sets_down_on` on the lander): the film draws it and the ground blast reads it, but the descent sums still fly the main engines all the way down.

- True on a real graphics card.
- Our own pads built with the space centres' pad builder and catch tower: the pack suggests `sse.space-centres` and stands on its two Texas pads, and Louisiana is still bare ground. A booster that flies home comes from the hopping landers thread. Until then a booster is back on its pad after seven minutes and its way there is not drawn.
- Pouring propellant on screen waits for "Attach and detach ships on screen".
- Louisiana launch paths over the Gulf are not checked against what they fly over.

## Joined (28 Dec)

On the second group, on top of the surface physics blocks. One block added (`sse.flight.level_lift`) with its own new reach answer; no saved answer moves, so there is no epoch entry.

## Totals that add themselves up (28 Dec)

For the mission overview (thread "Plan colony missions to Mars and Moon"): launch rows gained `purpose`, `step` and `construct`; stops carry the step in `journey_id`; boil-off is logged as `vent` stops on the depots (1,575 t in all). When tanks lose fuel over time as physics, that replaces the `vent` stops.

## One Starship V3 (28 Dec, with RS10)

- The third Starship as it flew lives in `sse.spaceflight-parts` (`scripts/spaceflight/starship.py`). The craft pack requires it, and its own copies of the hull, tiles, flaps, ring, fins, Raptors and the designs `ship`, `booster` and `stack` are gone. Its other ships are drawn with the same shapes: `ship_hull`, `ship_tiles`, `ship_flaps` and `booster_hull` take a length and an outline.
- The timeline starts in March 2027. Flights 12 to 16 are in History of spaceflight, which it suggests.
- The hull is measured from the engines' mounts and its skirt hangs 3 m below that, so a ship on a ring is raised (`sink_m` below 0), and legs are 9.2 m long to reach 1.5 m below the skirt. Legs start on the back for ships with flaps, so none stands inside a flap.
- The vacuum Raptor's push is what SpaceX's 1,600 t for the ship leaves for it, 266 t, where GCAT lists 255 t; the timeline's burns moved by a tonne or two.
