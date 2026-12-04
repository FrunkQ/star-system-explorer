# PQ10b: frost from the store (first part), and Sol's open time

Track PQ. Design `handover/design/SSE4-dirty-ice-and-coloured-frosts-design.md` section 4.5. Builder thread "Build
dirty ice and coloured frosts", 4 Dec 2026.

## What changed

- **Sol opens faster** (the coordinator asked for this first, after PR 964 added about 1 s to the first open). Three
  exact wins, golden unchanged:
  - `sse_atoms::belts::kp_normalisation` searched its resonant frequency with 50 halving steps, each running the whole
    growth integral (600 steps) though the search reads only the resonant energy. It now reads `resonant_kev` alone.
  - `sse_field::belts::moon_grounds` asked `energy_bands` for the share kept in a layer, which it never reads; that
    integral is skipped (`bands_of`).
  - `sse_kernel::radiation`: a moon outside a measured planet's belts takes nothing from them, so no second field is
    worked out for it.
  - Native: the Solar System's measured fields 0.47 s to 0.09 s; Europa's first record 1.6 s to 0.9 s (0.6 s before
    PR 964). Headless Chromium, Sol landing after the door press: 1.3 s before PR 964, 2.3 s after it, 1.95 s now.
- **Triton's air** in `base-sol`: 1.41 Pa nitrogen (Marques Oliveira et al. 2022), methane about 1e-4 and its ice at 38
  K (Tyler et al. 1989). It keeps a little frost from its own air.

## What it does not do yet

- **The store of volatile ice.** Written and parked (local branch `wip-pq10b-store`, patch in project files
  `sse4/wip/pq10b-volatile-store.patch`): a catalogued world whose thin air is its own ice's vapour gets Pluto's
  Sputnik Planitia nitrogen (an air of 0.4 to 3 bar, Glein and Waite 2018). Given to every band, it frosts all of Pluto
  (tile mean 0.98). The design's rule 3 is needed first: perennial frost fills each band's lowest ground to a level, and
  the bare ground left keeps the haze's tholin.
- Charon's red pole, frost colours, haze fallout: not built.
- The last 0.65 s of the open time in the browser: native profiles of Europa's record now show main's own core history
  on top, so where the browser's remaining time goes is not found yet.
