# BM4: gas stations in orbit and bases afloat

Thread "Build a procedural base maker", 26 Dec 2026. Follows BM2 (`BM2-industry-and-cities.md`).

Alex, 26 Dec: "gas stations floting habs with harvested gas in pressure tanks in orbit in gas giants", "smae as orbit in mahyy ways -
just deeper and we have teh maths ruinning. Option for aerostat to hold higher in dense amto", "its gonna rain in the cloud - maybe need
a sloped roof", "would prob me made of modular units", "and we need the different type like ground ones grown, etc".

## Built

- In orbit: what a station keeps ahead of its people is racked round its spine (`base-farm.ts`): the plant on a deck, tanks of one
  size to a frame, an arm for each ship that berths.
- Afloat: a third place to put a base, beside the ground and orbit. The GM picks the depth by pressure and the latitude; left alone, it
  goes where the air is as warm as its people keep it. A world with no ground is offered this first and no ground at all.
- The lift is a block, `sse.base.float`: what hangs, the air outside and the filling give the envelope's size. Fillings are the air
  its people breathe, hydrogen, helium, or the world's own air heated; the smallest envelope wins unless one is asked for. In a
  giant only heated air is worth it, and its reactor covers that heat. Left alone it goes no deeper than 15 bar. An
  envelope over 500 m in radius is laid out and called implausible.
- One flight-log state, `aloft`: a pressure, a place and a date. The mean wind at its level carries it round the world.
- What it looks like (`base-float.ts`): modular rooms on decks under one pitched roof, in any of the ground bases' looks. Where
  nobody asks, a look with pitched roofs of its own is taken, for the rain.
- "Go down" marks what floats at its level; a press goes beside it, lit by the kernel's own light there and faded by that air
  (`afloat-picture.ts`).

## Traps

- A model afloat stands with its x up; `drawHung` turns it. "Go down" has no graphics card behind it: everything is painted by hand.
- The level where it suits its people is found by pressure from the climate's own column; a cold giant's is far below its clouds.

## Owed

- "Go down" is only for worlds with no ground so far, so a base afloat at Venus is placed and listed but not seen from its air.
- The wind on worlds with ground reads calm at the equator, so one there hardly drifts.
- A design made earlier can be put on the ground or in orbit, not yet afloat: only the maker does that.
- A look in True on the PC.
