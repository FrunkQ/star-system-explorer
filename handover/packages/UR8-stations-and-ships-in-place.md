# UR8, first cut: stations and ships seen where they are

Thread "Build a procedural base maker", 27 Dec 2026. Follows BM4 (`BM4-gas-stations.md`).

Alex, 27 Dec: "not taking a pic of a ship actually orbiting jupiter and real view", "also maybe a balloon had in atmosphere - venus?",
"seeing jupiter in the background will be amazing", "seeing these lit in scene will look amazing", "lights flashing in the darkness",
"face closer to planet to get some colour or contrast", "maybe have words venus aerostat 15 or something across the balloon... and
lights?", "should be possible with existing ship system".

## Built

- In True, a construct in orbit is drawn beside its world at its true size and place, from its own design's parts, lit by the star and by
  the light its world sends back (`space-built.ts`, `gpu-space-built.ts`). "See it in orbit" on its card, or its pin, takes the eye there.
- The kernel's `ships_at` says how each stands near its world (`near`): where, how fast, and which way it hangs.
- Its lamps are the Shipyard's: part lamps and running lights, each a glare, the brightest also lighting the hull. They flash at their own
  rate while the clock runs, whatever its speed, and burn steady while it is stopped.
- "From here" reads the air of worlds with ground too, down to the ground, which sends a share of the light back up. "See it in the air" on
  a floating base's card goes beside it at Venus as at Jupiter, and "The ground" goes back.
- What floats carries its name across its envelope, by the same name painting a ship's hull has (`name-paint.ts`), broken in two lines
  where that makes it bigger, and the Shipyard's running lights. No beacon sits on the name. The eye stands a little over it, so the
  cloud is behind it. Left unnamed, one is called after its world with a number.
- Soil heaped on a room or banked under it takes the bare ground's own reflectance where it stands (it was one brown, on Europa's ice too).
- From the first blind critics on the True ground photographs (`fresh-eyes.md`): a dome has panes that mirror the sky and the sun
  (it was ribs alone), its ring is one mitred wall with an airlock on each side, and round tanks, towers and chimneys are lit as
  curves instead of flats. They also asked for a camera at a person's height, which is the photographer's to do.
- A craft is drawn in the state it is in (`ship-states.ts`, as the Shipyard draws it): parts let go are gone, a part let out stands off on
  its cables, a fold is folded. One that spins turns about the kernel's own centre of mass with its line at the pole of its orbit, at its
  own rate while the clock runs, and holds while it is stopped. Part way through a timed change it is drawn in the state it is leaving.
  Asked for by Alex for the film, 27 Dec: the Hail Mary and the Blip-A on a long tether, turning together.
- While a craft is in the picture each pixel's edges are looked at four times (`finish.ts` `samples`). True had no edge smoothing at all
  while anything moved, only at rest, so rods thinner than a pixel broke into dashes ("the ship looks weirdly low res here", Alex, 27 Dec).
- Two constructs put round one world by hand get their own berths, 3 km apart.

The rest of UR8 as designed (craft as nodes of the one tree, drawn from every level) is still to do: `design/SSE4-one-render-engine-design.md`, 21.11.

## Traps

- three.js cuts a point light off at 0.01 of its unit, so lamps in kilometres never light a hull in metres: `gpu-space-built.ts` has its own fall-off.
- Drawn larger than it is far off, a craft must not be capped at its true size close to, or the near plane cuts it away.
- What floats has x up; its name runs round x, not along it (`nameLay`'s `round`).
- The way down is painted on the processor. Its lamps go over a kept copy of the picture, so a flash costs no march.

## Owed

- Venus's cloud tops come out paler and greyer than they are: what takes the blue and ultraviolet out of its light is unknown, and has no row on
  the data sheet. Not tinted.
- At night a long exposure at Venus shows the deep air's near infrared glow in full red; "As lit" is what an eye would see.
- A timed change of state is not animated in orbit: it goes from one to the next when it is due.
- Names on ships and stations seen in orbit.
- True photographs on a real graphics card.

## A line across a hazy world (29 Dec)

Seen in the 4K stills over Adrian: a thin curved line from the limb downwards, the colours stepping across it. Layers were
drawn one at a time: it was in the haze picture and in the colour filter it lays on the ground, both 128 across. The
pictures themselves join up; the textures were held at their edges, so each end stood flat for half a pixel and a step
ran from pole to pole at longitude 180. They now repeat across (`packages/renderer/src/world-map.ts`, used for the
face, the haze and the filter). The same view drawn again has no line.

The stepped shadow on the Blip-A's tanks, seen in the same stills, is no fault: it is the true shadow of the fluted
collar behind each tank. With four times the hull's sides and twice the shadow picture it keeps its size and place.
