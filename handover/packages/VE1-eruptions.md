# VE1: volcanoes that erupt

1 Jan 2027, thread "Make Io's volcanoes erupt", for the solar system highlights pack. Alex: "As we're not cheating here, we're
building the physics to visualize what we see", and "Ensure we build physics chains that are editable for when these features
appear, have their characteristics".

Since L5 a world whose inside sheds heat by eruption had vents, lava floors and plume rings on its ground. What stood over a
vent was two typed speeds, and nothing of it was drawn.

## The chain
`scripts/build-eruption-blocks.py` writes eight blocks (family `eruption`) and two flows, both started by **vent.worked**, each
vent of a world that erupts, once.

- `sse.base.eruption`, where a vent has power: the mantle's heat gives the lava's temperature (Herzberg et al. 2007); the vent's
  power gives lava a second; a vent on a sulphurous world throws its own hot gas (Pele's kind) or boils the frost its lava runs
  over (Prometheus's kind), or neither; the gas's heat gives the jet's speed (`sse.surface.vent_gas_speed`, Enceladus's own
  block), slowed by the sleet and dust it carries; gravity gives the height, the reach and the flight; the world's air can stop
  it; the dust gives its depth in red, green and blue; the floor and its bare lava give the glow.
- `sse.base.eruption-spell`, where a plume is thrown: when it throws and when it rests.

`vents.rs` runs them for every vent. The two typed speeds, the typed gas share and the lava's typed heat are gone.

## The answer
`read_eruptions` (medium; free once the world's ground is made): the plumes up at a date, the floors, and `holds_s`, how long
before and after the same plumes stand. A vent's life line (`features.rs`) is now its current spell.

## The picture
- `renderer/src/eruptions.ts`: where the dust hangs, one speed thrown from straight up to 55 degrees (Strom et al. 1981, which
  matched Voyager's Prometheus), and how bright a lava floor smaller than a pixel looks. `gpu-eruptions.ts` looks through each
  plume at every pixel it covers, and lays one soft spot a floor.
- Lit by the star, dark in the world's own shadow and in an eclipse. Nothing is brightened: by eye Io's plumes are faint; two
  or three stops over, they are as Voyager and New Horizons show them.
- Infrared: each floor is a spot by all the heat in it.
- `true-store.ts` `readEruptions` reads again only when the date leaves `holds_s`.

## What the physics gives
Io today: 293 vents carry 71 TW; 15 plumes, 68 to 478 km high (measured: about 50 to 500); lava at 1,839 K. Venus has
volcanoes and its air stops every plume. The Moon, Mercury, Europa and Callisto: none.

## Learnt
- A spell is worked out from the universe's present (`clock::present_s`), not the Big Bang: the span is small, so it is exact
  near today (TP1's rule on dates held as doubles caught the first version).
- A system world's date counts from the Big Bang (about 4e17 s): a double is good to 64 s there, and a date of 0 is a newborn
  world, still hot. Io's plumes at "date 0" were a newborn Io's.
- A giant plume is nearly clear in visible light (depth about 1e-5), as Galileo found of Pele; the small frost plumes are the
  ones the eye sees.
- A ray test by |o|² − b² loses its figures a few hundred radii away; the cross product keeps them.

## Goldens
- `contract.jsonl` does not move. `time.json`: the manifest line only, for the process `vent.eruption`. `areas/`: eruptions is
  new; landforms (a life line is a spell) and physics-creator (new blocks listed) change.

## Left
- The Body card's globe and the ground view do not draw plumes yet.
- A kept landform's plume does not change its deposit over the spell.

Fudges: `docs/fudges/0680-power-books-track-rk-rk9/ve1-*.md`, `l5-vent-kinds.md`. Pictures: project files
`sse4/handover-screens/VE1-screens/`.
