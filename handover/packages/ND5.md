# ND5, with ND1, ND2 part 2c and part 2d: what a paper on star colours needs (27 Dec 2026)

Alex, 27 Dec 2026, on the final film: "it would be great if the final scene had the white dwarf briefly green or purple as
it consumes the closest planets and showed that new capability working on the closeout screen". The colour itself stays
Orac's to build on camera from Hollands et al. 2026 (`design/SSE4-new-physics-demo.md`). This is everything general it stands on.
**As shipped no white dwarf changes colour**: the flow has no gas step, and nothing here sets a tint.

## A star's light through its own air (ND1, ND2 part 2d)

- A white dwarf's air is on the star's own row: `atmosphere.composition.<gas>` and the photosphere's pressure and
  density, by the laws of `sse_time::white_dwarf` from its own mass, gravity and temperature. A measured or a GM's own
  value stands.
- Flow `sse.base-light.surface-colour` (base-light; starts at `light.asked`) works out the colour: wavelengths, black
  body glow, colour to the eye. The gas layer is worked out beside it and read by nothing, so a paper's step has its
  input ready. Code blocks `sse.eye.*` and `sse.gas.layer`, `light_through`, `share_of`, `with_gas` carry a light as a
  list on a wire.
- What comes out is kept as a share of the glow's own red, green and blue (`star.light_left.*`, with why). Nothing is
  written where all of it is left. Every picture of a star multiplies its glow by it: discs, the 3D star and its glow,
  the charts, comets' light and the ground's own sunlight, and a look ahead gives it at each age.

## A cool helium white dwarf was over thirty times too dense

The ground thread found Varrow's dwarf at 31,700 to 79,000 kg/m³, where any line is smeared flat. The cause was helium's
opacity: a table written from memory that ignored the free electrons that rubble's metals give. It is gone. Four blocks take
its place: `sse.gas.ionised_share` (Saha), `sse.gas.helium_minus_cross_section` (John 1994), `sse.light.heat_wavelength` and
`sse.remnant.scattering_opacity`. At 4000 K, log g 8 and calcium 1e-11 the density is within 15% of the 930 kg/m³ of Blouin,
Dufour and Allard 2018, with nothing fitted to it. Fudge F-WD3.

Before and after, in kg/m³. The film's star is Varrow (1.06 solar masses, seed "lantern"), its belt of 0.05 Earth masses falling
from 300 million years after the star dies:

| Star | Years a white dwarf | Temperature | Before | After |
|---|---|---|---|---|
| The film's star | 0.6 billion | 9,546 K | 398 | 5 |
| | 1.5 billion | 6,927 K | 3,588 | 48 |
| | 3 billion | 5,435 K | 18,075 | 158 |
| | 4 billion | 4,914 K | 31,656 | 310 |
| | 6 billion | 4,264 K | 57,165 | 1,000 (the ceiling) |
| The same with no belt | 3 billion | 5,435 K | 18,075 | 548 |
| Born of 3 solar masses | 1.5 billion | 8,098 K | 2,017 | 24 |
| | 4 billion | 5,745 K | 24,000 | 318 |
| Any with hydrogen on top | | | unchanged | unchanged |

What it does to a line, with a gas step put in for the test only and sodium alone (the share left of the glow's red, green
and blue): at 4,914 K with sodium 10^-9.2 it was 1.00, 1.00, 1.01, no colour at all, and is now 0.27, 0.97, 1.65, a strong
one. At 10^-10.8, the film's star four billion years on, it is 1.00, 1.05, 1.11, barely a tint: the more recent the belt, the
stronger the colour.

## Widening (ND2 part 2c)

A line may now carry one widening row per gas; a gas with none still widens it by Unsöld's estimate. Helium's rows for
sodium and potassium are in (Allard et al. 2023, 2024). They hold for a line's core in thin gas; a white dwarf is far
more crowded, and its wings wait for unified profiles (fudge F-ND2w). Not in: calcium,
magnesium and carbon rows, left for Orac.

## Hydrogen and helium together (ND2 part 2c, second change)

Row `h2.he-pair` on hydrogen: Abel et al. 2012 from HITRAN's file, 500 to 1000 nm, 200 to 9900 K, 17 temperatures, every
10 nm (`ND2-data/h2-he-hitran2011.csv`). The straight line between rows is within about 6% on average from 2000 K, and can
be well off (up to a factor of a few) below 1500 K where the light taken is least. H₂-H₂ is not in: HITRAN's stops at 1000 nm.

- Pairs grow with the density squared. A giant's column worked per molecule, so it could not hold them: it now carries
  them apart (`GasLight::pairs_m5`), through the same column and pair blocks, at half the scale height.
- A gas that takes light only with a partner that is not there now says that, not a note about temperatures.

Mean colour of the gallery's giant with no methane, linear red, green, blue, before and after:

| K | before | after |
|---|---|---|
| 165 | 1.000, 1.000, 0.999 | 0.989, 0.996, 1.000 |
| 1000 | 1.000, 1.000, 1.000 | 0.990, 0.997, 1.000 |
| 2500 | 1.000, 1.000, 1.000 | 0.985, 0.996, 1.000 |

Jupiter from inside its air: red from below falls 0.9%; the faint red glow of the hot depths falls to about a third.

It reached no white dwarf at first: their air counted atoms of hydrogen, and this needs molecules. That is the next part.

## Hydrogen pairs up (third change)

Looked for first: the app had one ionisation balance (`sse.gas.ionised_share`, this package) and reaction energies held
at their 298 K enthalpy (`sse.chem.*`, for life in water). At 5000 K the second is about ten times out, so it could not be used.
Two general formula blocks:

- `sse.gas.dissociation_constant`: the density at which a two-part molecule breaks as often as it forms. At 5000 K it gives
  10^6.5979 Pa for hydrogen, as Barklem and Collet 2016 print it.
- `sse.gas.paired_atoms`: the shares of molecules and single atoms, for any share of the gas that can pair.

The data sheet's `h2` row carries `chemical.dissociation` (energy, partition function). A white dwarf's air now lists `h2`
beside `h`, its gas is denser by the pairing, and the class read gives `hydrogen_paired`. Hydrogen an author writes down stays as written.

At log g 8, share of hydrogen in molecules, where the light leaves:

| K | hydrogen on top | helium with hydrogen mixed in (2.7% of the atoms), and its density |
|---|---|---|
| 6000 | 79% | 22%, 14 kg/m3 |
| 5000 | 95% | 75%, 81 kg/m3 |
| 4500 | 98% | 91%, 268 kg/m3 |
| 4000 | 99% | 98%, 1013 kg/m3 |

**No star changes colour as shipped, and with a gas step hydrogen in helium changes it only a little:** in
helium of 300 kg/m3 made up for the test, one molecule in a thousand particles moves blue against red by 0.2% at 6000 K, one
in ten by 21%, and by 4% at 4000 K. Most of what the pair takes is in the infrared, past the table; the light it pushes back out bluer needs a
whole model atmosphere, not one layer over a black body. Fudge F-ND5m has what else is left out.

## One job, one Accept, one Undo (ND5)

- Kernel: a change set takes `{"rows": "<table>", "put": [...]}`, rows of the data sheet, beside blocks, flow edits and
  figures. The whole sheet is checked with them, and a bad row keeps every part of the set out.
- Orac: kind `job`. One Accept adopts the set, one Undo gives the shipped physics back. A set that moves one of the
  physics' own checks opens as the draft instead. `orac-sets.ts` is the one way in for this and for kind `setting`.
- A gas's lines and bands are data sheet rows, so the design's "light-table rows" need no item of their own.

## When a belt falls

A belt in the record round a star now feeds its white dwarf (it was read only for systems the app grew itself). When it
starts is the ageing run's rule: a giant outside it, a while after the star dies. New fact `belt.disturbed` (on the belt, a universe
second) says it was stirred at another date, by a passing star or a late instability, and is taken in place of the rule,
giant or not. A date while the star still shone waits for the white dwarf.

## How long a white dwarf stays coloured

Metals sink out of a cool helium surface in 3 to 4 million years (Koester 2009). The belt goes on falling in, less by a
factor of e each billion years. So a dwarf coloured today has debris that landed lately, and its colour fades over one
to a few billion years as the supply runs down. The design said "its belt fell into it 2 Gyr ago"; both lines are corrected.

## The app now loads it (28 Dec 2026)

`packs/base-light` was in no list the app opens with (`packages/shell/src/documents/stack.json`), so in the app itself no star
had a surface colour flow and Orac had nothing to put a gas step into. It is there now, after the data sheet it needs, and
`app-stack.test.ts` and Orac's job test read the app's own list. Measured with and without it: the facts of Varrow, Sirius,
Procyon, Alpha Centauri and 61 Cygni, 186 steps of the Solar System's look ahead to 14 billion years (white dwarf included), the state hash
and the times taken do not differ. The flow runs for white dwarfs only. What moves is the app's stack hash (`c5d6ad20` to
`2d59dad0`, the shipped packs without the players' data): it names answers kept while a page is open, and is in no save or postcard.
No golden moves.

## Goldens moved

- `tests/golden/areas/remnants.jsonl`: the blocks listed, the notes, `hydrogen_paired`, and the density of cool hydrogen, by its pairing.
- `tests/golden/time.json`: the manifest hash only. `tests/golden/reach/G/`: a file for each new block.
- `tests/golden/areas/from-here.jsonl`: Jupiter from inside, by hydrogen with helium (above).
- The core `contract.jsonl` did not move.

## Owed

- A True look on the PC with a gas step in.
- Air facts for stars other than white dwarfs; the spectrum chart still draws a black body.
- Helium's own excited levels above about 12000 K; hydrogen's opacity is still an order-of-magnitude table (F-WD2).
