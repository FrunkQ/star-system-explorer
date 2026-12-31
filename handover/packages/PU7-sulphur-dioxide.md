# PU7: sulphur dioxide melts, boils and freezes

Thread "Fix Mr. Wagyu's missing SSE3 oceans" (30 Dec 2026), left open by PU2b: SSE3's sulphur dioxide seas imported, but
the sheet had only its optics, so no such sea was ever liquid and Io's air could not freeze.

## The figures

| Figure | Value | From |
|---|---|---|
| Triple point | 197.7 K, 1666 Pa | Gao et al. 2016, through CoolProp 8.2.0 (NIST lists 197.64 K) |
| Critical point | 430.64 K | Gao et al. 2016 |
| Heat of vaporisation at the triple point | 444.3 kJ/kg | Gao et al. 2016 |
| Frost curve | Fray and Schmitt 2009's SO2-1 | as Lisse et al. 2021's supplement prints it |
| Ice density | 1980 kg/m3 at 77 K | SSHADE, read from a search excerpt, not the page |
| Liquid's viscosity | VDI Heat Atlas 2010, PPDS9 | through the library `chemicals` 1.5.2; CoolProp has none |

- The supplement prints one coefficient as `-3.5.08x10+3`. It is read as -3508: the curve then meets the liquid's at the
  triple point within 4 %, and is 2.1 times Wagman 1979's law at Io's 110 K and 8 % under it at the triple point. The paper itself has not been read.
- Perry's handbook (table 2-313) gives a viscosity within 5 % of VDI's from 225 to 400 K.
- No heat of fusion: none was found in a readable source, so nothing is entered, as for ethane.
- The rest of the liquid table was left as CoolProp 8.1.0 gave it. 8.2.0 differs in one figure, propane's lowest pressure, by 0.06 %.

## Io, before and after

| | Before | After |
|---|---|---|
| As shipped (no air on record) | airless | the same in every figure of its survey |
| Given 1e-4 Pa of SO2: frost point | none | 112 K |
| Mean, equator, poles | 112, 118, 89 K | 112, 118, 92 K |
| Coldest season at the pole | 73 K | 80 K, held up by the frost's own heat |
| SO2 frost on the ground | none | 157 kg/m2 in the southernmost band's yearly mean, none at the equator |

Venus, Mars and Titan as shipped: the same in every figure. No contract or area golden moved.

A V3 Earth with a sulphur dioxide sea: boiled away at 1.5 AU (264 K; boils at 259 K), liquid at 1.7 AU (217 K) and
1.9 AU (201 K), frozen at 2.5 AU (169 K).

## Left

- Io's air is not on record in the Solar System pack, so its frost shows only when a GM gives it air.
- The boiling line is Clausius-Clapeyron from the triple point, as for every liquid without a boundary table: 259 K at one bar, where
  the equation of state gives 263 K.
- Hydrogen cyanide, sulphur and magma seas still have no phase rows.

## Also here: the level line in a small window

This package's first online run went red in `placed-secret.e2e` ("element is not visible"), as two others had. Measured:
on the Play desk while on air, the level in view's name was 3.6 px wide in a 1000 px window and 0 at 900, so its list
could not be opened. It now keeps 72 px between 761 and 1180 px and the line draws in below 1000; the on-air chip leaves
the bar under 900 px (the Switchboard is on the rail). The check is in `bookmarks.e2e`, red on the old page.
