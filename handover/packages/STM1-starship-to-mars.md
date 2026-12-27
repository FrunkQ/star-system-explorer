# STM1: the Starship to Mars packs

`store-packs/starship-to-mars-craft` and `store-packs/starship-to-mars`, written by `scripts/starship-to-mars/`. Ruling: `handover/decisions/0020-rulings-during-the-build/2026-12-27-starship-to-mars-pack.md`. What is flown, announced or ours: the packs' READMEs. Unofficial; Alex publishes them.

## General, for any craft or pack

- **A lander can steer by rolling** (`steered`, `crates/sse-nav/src/descent.rs`): it turns its lift up, aside or down to fly level where the air first bears it, and lights its engines for the height its stop really needs. A big ship straight from Earth does not get down at any fixed bank: it dives, or skips off. Craft that do not say `steered` fly exactly as before.
- **A lander can turn over** (`flip`: seconds, and the area and drag it has on its tail): it falls on its belly and stands up as its engines light. The sums use the tail's own drag from then on. The Surface film draws it across the wind, its belly glowing, then turning (`flipUp`, `flipTurn` in `landing-film.ts`; `on_belly` in `surface-lander.ts`).
- **Logistics are journey stops**: load, unload, refuel, mine, depart and arrive events with tonnes, kilograms of propellant, whom from and how long. Any later sum over journeys can read them; nothing here is a new format.

## Found by flying it

- A ship with 100 t for Mars needs about 555 t in orbit, not a full tank: five or six tankers of 100 t.
- The spring 2033 quick road leaves at 55 degrees to the equator. From Louisiana that needs a steep orbit, which costs lift; the slow road of 274 days does not. So people take the first and cargo the second.
- Seven depots, or ships that wait weeks in orbit, are needed to send twenty ships in ten days: one tankful fills three.
- A ship on Mars needs about 770 t to come straight home with 20 t aboard.

## Traps

- A tanker's log holds many flights: its pad, its booster and its depot share it, so launches are made in time order (`Campaign.run`).
- `ships_at` lists at most twelve names at a world: find a world by its address, not by who stands on it.
- NAV's own best date is not Starship's: it counts a braking burn at Mars, and Starship brakes on the air.

## Owed

- True on a real graphics card.
- The craft's shapes move to `sse.form/1` when that format is in (thread "Make historic craft look right").
- Pads, a catch tower and a booster that flies home, from the launch pad thread. Until then a booster is back on its pad after seven minutes and its way there is not drawn.
- Pouring propellant on screen waits for "Attach and detach ships on screen".
- Louisiana launch paths over the Gulf are not checked against what they fly over.
