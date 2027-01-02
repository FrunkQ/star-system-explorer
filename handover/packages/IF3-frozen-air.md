# IF3 and IF4: air that is its own ice's breath, and ground dated by its craters

Thread "Give icy worlds their real faces", 1 Jan 2027, after `IF1-icy-faces.md`. Nothing here reads a world's name.

## What a world now does

- **Air from ice (IF3).** Where a thin air's main gas freezes within a few degrees of the ground's own warmth, the air is
  what rises off ice. Flow `sse.base.frozen-air`, module `frozen_air.rs`. The ice flows into the lowest ground (made
  ground is filled until the ice runs out; a measured map shows its top already) and turns over, so it stays clean.
  Where winter has a night its frost buries the year's soot; on the belt between, where the Sun rises every day, the
  red-brown soot stays. Frost off the plain whitens the land on one side of it. Little methane makes pale haze.
- **Pluto's real ground (IF3).** New Horizons' heights at 300 m, 45% of the world, 73 IAU names. A part map carries how
  far it was seen (`seen_files`), and generated ground takes over past its edge without a step.
- **Ground age (IF4).** A new fact, `surface.ground_age`: no crater older than it shows. Triton's is 10 million years.
- **Dust needs air (IF3).** A dry thin-air world keeps everyday dust and storms only where some wind slower than sound
  could lift it (`formations::dust_rises`, from the sand laws). Triton had Mars's brown dust in 14 microbar.
- **No clouds over its own ice (IF3).** Such an air grows warmer going up, so nothing in it rises and clouds. Pluto had
  methane rain cloud over a third of it.
- Blocks: 8 more in `packs/base-physics/formulas/icy.json`. Settings: `top_layer.frozen_air`. Record key `frozen_air`
  says what was worked out, in a sentence; the world-wide tholin stain is not laid over it a second time.

## Checked against

| What | Worked out | Published |
|---|---|---|
| Share of Pluto its plain covers | 4% | about 5% (Sputnik Planitia) |
| Where the plain lies | longitude 180, 20 N | the same |
| Pluto's mean brightness | 0.52 | 0.52 (geometric) |
| Triton's mean brightness | 0.77 | 0.72 (geometric) |
| Wind that would lift grains on Triton | 370 m/s | sound goes at about 125 m/s there |

## Also true

- Mars, Io, Titan, Callisto, Charon, Europa: no such ice, and their ground is as it was.

## Not done

See the fudge register, IF3 and IF4 rows. Largest: the belt is one even tone (no bright peaks on it, no second red
ground); Triton's pits, ridges and dark streaks are not drawn; neither plain shows its cells.

## Stored answers

`contract.jsonl` does not move. In `areas/landforms.jsonl` only the test Triton's two lines do: nitrogen ice now fills its
hollows, so its mean land is higher and its high ground is counted from lower down. Every other world's lines are the same.
