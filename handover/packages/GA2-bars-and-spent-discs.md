# GA2: bars you can see, and no dust in galaxies whose gas is gone

Two faults the galaxy types sheet showed (UR3h): bars hid inside the bulge, and a thin dusty disc crossed ellipticals and
lenticulars.

## Kernel
- **Bar length.** Block `sse.galaxy.bar_length`: a bar's half-length is one disc scale length, the measured mean in middling
  spirals (Díaz-García et al. 2016, table 2, read at source: 1.07 in lenticulars, 1.21, 1.00, 0.72, 0.95 from early to late
  spirals). It was half of one. The arms start at the bar's ends. Erwin (2019) finds longer bars in heavier galaxies at one
  disc size; its fitted numbers could not be read (arXiv is blocked here), so they are not used (fudge GA1-bar-length).
- **One set of amounts for a galaxy's light** (`galaxy_light.rs` `Split`). The rings keep a budget of their own (fudge
  GA1-ring-gas). As the arms already do, the light now takes the rings' shape and the galaxy's own gas, births by date, and
  stars. New stars all lie in the disc; older ones are shared between disc and bulge as the galaxy says. An elliptical with 17
  suns of gas had dust of optical depth 3.8 from 8e9; it now has none, and no new stars.
- **Closure** (parts' starlight over the history's) was 0.92 to 1.29 over ten galaxies; it is 0.91 to 1.00.

## Drawing (`galaxy-light.ts`)
- The bar holds 0.85 of the thin disc's old light in its reach, and tapers.
- Dust inside a bar's reach is mostly gone, but for lanes on the leading sides (Athanassoula 1992). None is lost: the rest lies
  outside.
- The bulge is six Gaussians fitted to de Vaucouleurs' law; three left an edge round the middle.
- Stirred-up stars stand 0.35 scale lengths high, not 0.9 kpc, so a great elliptical's leftover disc is fat, not a line.

## Goldens
Area `scene` and the new block's reach file. No core line moves.

## Tests
`the_rings_hold_what_the_galaxy_has` (seen red with the rings' own gas and births), and in `galaxy-light.test.ts` the bar's
lanes and the bulge's smoothness.

## Found, not done here
- A splash's ring never showed: each of the disc's rings kept its own light, so a ring round the whole disc evened out. Drawing
  it needs the kernel's ring strength put right too, since one galaxy in eight would have one and about one in 10,000 does
  (next package).
- From a place inside a dead galaxy the sky still has the rings' dust (fudge GA1-ring-gas).
