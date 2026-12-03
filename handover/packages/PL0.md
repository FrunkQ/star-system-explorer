# PL0: measure the belt's energy onto moons

Thread "Build the plasma ledger for moons", 1 Dec 2026. Measurement only: no physics, no golden, no output of the field read changes.

## What was added

- `sse_field::energy_bands(belts, settings, distance, edges_kev, column)`: the belt's electron energy onto a sphere at one orbit, averaged over the globe (a quarter of the omnidirectional energy flux), by band, with the share stopped in the top `column` kg/m² (Katz and Penfold range, continuous slowing down: the electron keeps what it has left after the layer). It rebuilds the spectrum from the read's own `flux_above_1mev_cm2_s` at the moon, so it reads exactly what the dose reads. Nothing calls it outside the test.
- Test `pl0_belt_energy_onto_moons` in `crates/sse-field/src/tests.rs` prints the table (`cargo test -p sse-field pl0 -- --nocapture`). Its assertions only pin the arithmetic (bands add to the whole; the layer never holds more than arrives), not the physics: PL2 owns the physics gate.

## The measurement (Solar System fixture, keV/cm²/s, electrons)

| Moon | 20-100 keV | 0.1-1 MeV | 1-10 MeV | 10-100 MeV | All incident | Top 0.5 kg/m² | Measured | Measured / kernel |
|---|---|---|---|---|---|---|---|---|
| Io | 1.1e9 | 1.1e10 | 3.3e10 | 1.3e10 | 5.8e10 | 6.3e9 | | |
| Europa | 2.6e8 | 2.8e9 | 8.3e9 | 3.1e9 | 1.44e10 | 1.56e9 | 6.2e10 (Cooper 2001) | 4.3 |
| Ganymede | 6.5e7 | 6.8e8 | 2.1e9 | 7.6e8 | 3.6e9 | 3.8e8 | 3.4e9 polar cap (Cooper 2001) | 1.0 |
| Callisto | 0 | 0 | 0 | 0 | 0 | 0 | 1.2e8 (Cooper 2001) | outside belt |
| Mimas, Enceladus, Tethys, Dione | 7.9e6 | 8.7e7 | 5.7e7 | 2e3 | 1.53e8 | 4.2e7 | Mimas 1.55e9 (Cooper 2010: Europa / 40, abstract) | 10 |
| Rhea | 6.5e6 | 7.2e7 | 4.7e7 | 2e3 | 1.25e8 | 3.5e7 | | |
| Titan | 0 | 0 | 0 | 0 | 0 | 0 | | |

Jupiter's belt runs 1.0 to 26.3 radii, fed from Io at 6.0, spun spectrum (break 2.5 MeV, index 1.75). Saturn's runs 2.3 to 12.1 radii, fed by injections at 8.6 (Saturn's plasma source is typed 0, so its spectrum is the wind-fed one, break 1.5 MeV, index 6), and flat inward of 8.6.

## What it says

1. **The "thirty times short" was mostly the measure, not the belt.** Europa's top 0.5 kg/m² keeps 1.56e9 keV/cm²/s (0.0025 W/m²), close to the dirty ice builder's 0.003 W/m². All incident electron energy is 1.44e10, nine times more. Against Cooper's 6.2e10 the belt is about **4.3 times short**, just outside the factor-of-three bar. Design section 8, third caveat, is confirmed: most electron energy goes deeper than 0.5 kg/m² (half a millimetre of ice).
2. **Ions are the bigger missing piece at Europa now.** Cooper's ions bring 1.7e10. Adding them as measured would take the total from 1.44e10 to 3.1e10 against 7.8e10, a factor of 2.5: inside the bar without touching the belt. PL2 should add the hot ions first and mend the belt second.
3. **Ganymede matches** (1.0) against the polar cap. But the kernel has no shielding by Ganymede's own field, so its equator gets the same as its pole; the measured equator gets no electrons. That is design 4.7's "own shields" rule, in PL2.
4. **Callisto falls just outside the belt** (26.33 radii against an outer edge of 26.3, 0.7 of the stand-off), so it gets nothing; measured 1.2e8. The belt's sharp outer edge is the fault, not the moon.
5. **Saturn is uncertain.** Against Cooper 2010's "forty times below Europa" the kernel is 10 times short at Mimas. But Nordheim et al. 2017 (full text) say the leading-face lens at Mimas and Tethys gets above 10^4.5 MeV/cm²/s (3.2e7 keV/cm²/s), with no electrons above about 10 MeV (moon sweeping); the kernel's 1 to 10 MeV band is 5.7e7, so by that figure it is not short at all. The two papers measure different things (a whole-globe figure against a lens contour, from abstracts and one full text); Paranicas et al. 2014's integrated fluxes would settle it but are not open access. The kernel's sameness from Mimas to Dione is a real fault: it holds the source shell's intensity flat inward of 8.6 radii, where Cassini sees belts near Mimas and between Dione and Rhea (Carbary et al. 2009).
6. **Where in the spectrum the belt is short at Europa is not settled by Table II,** which gives totals only. The kernel puts 58 per cent of the energy in 1 to 10 MeV. A measured spectrum at Europa's orbit (Paranicas et al. 2001, 2009; or a belt model such as GIRE) is the next read before PL2 changes the belt's shape.

## Sources read

- Cooper, Johnson, Mauk, Garrett and Gehrels 2001, Icarus 149, 133, Table II (as read in the design note).
- Nordheim, Hand, Paranicas and others 2017, The near-surface electron radiation environment of Saturn's moon Mimas, Icarus, doi:10.1016/j.icarus.2017.01.002 (full text, 1 Dec 2026).
- Carbary, Mitchell, Krupp and Krimigis 2009, L shell distribution of energetic electrons at Saturn, JGR 114, A09210, doi:10.1029/2009JA014341 (abstract).
- Paranicas and others 2014, The lens feature on the inner saturnian satellites, Icarus, doi:10.1016/j.icarus.2014.02.026 (abstract only; not open access).
