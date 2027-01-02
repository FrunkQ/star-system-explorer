# VE4: great eruptions cool their world

The weather could already turn a list of eruptions into a veil of sulphur haze, but nobody gave it a list, and the cooling it
worked out was read only by its own tests. Now a world has its great eruptions, and they cool it.

## The chain
`scripts/build-eruption-blocks.py` writes it, and all of it can be edited in the Workshop.

- `sse.base.eruption-great` starts where a world's own heat drives lava (`vent.worked`). From the lava's power, the sea and the
  air's pressure it gives how often an eruption of at least 2e12 kg comes, and for one of them its size, rate, length and sulphur.
  Dry rock under thick air only wells up (Venus).
- `crates/sse-surface/src/great_eruptions.rs` draws each year's from the world's own seed, so any date can be asked in any order.
- `crates/sse-kernel/src/great.rs` gives the weather those of the last twelve lifetimes of the haze. A caller that sends its own
  `sources` is obeyed instead.
- `sse.eruption.haze_over`: the same sulphur lies thicker on a small world. `sse.eruption.veil_cools`: a strong veil cools less
  than its share.

Nothing goes by a world's name.

## What is known stands
Facts on any world, a catalogue's or a game master's: `great_eruption.<name>.from_present`, `.latitude`, `.longitude`, `.mass`,
`.so2_mass`, and `great_eruptions.recorded_until`, before which nothing is drawn. Earth has seven: Samalas 1257, Huaynaputina
1600, Tambora 1815, Krakatau 1883, Agung 1963, El Chichon 1982, Pinatubo 1991. After 1 January 2027 its eruptions are drawn.
Three have a figure still to be checked at its source (marked unverified in the pack). Left out: 1458, 1809 and others that only
ice remembers; Parker 1640 and Novarupta 1912 (no checked sulphur); Laki 1783 (months of lava, not one burst).

## Against what was measured
| | Here | Measured |
|---|---|---|
| Earth: years between eruptions of 1e13, 1e14, 1e15 kg | 110, 1,215, 14,500 | 110, 1,200, 17,000 (Rougier et al. 2018) |
| Earth a year after Pinatubo | 0.2 to 0.7 degrees cooler (test) | 0.3 to 0.5 |

The share of lava that bursts was fitted to the first row; the cooling per tonne was there before.

## Gaps
- The haze is in the weather, not in the climate a world's ice and seas grow from: a young hot world that always has a veil is
  not colder in its surveys.
- No screen names the eruption that is cooling a world; the weather only says there is haze.
- Places are random dry ground, not the edges of plates.
- Sulphur follows Earth's magmas on every world.

## Learnt
- Many callers of `weather` send a `day` and no `at_s`. A day within the world's life is its date; a bare day 10 has none, so no
  eruption hangs in it, and no core answer moved.
- Blocks: a letter for the gas constant must come by the sheet, and an example must not type it.

Fudges: `docs/fudges/0680-power-books-track-rk-rk9/ve4-*.md`.
