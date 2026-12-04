# SSE4 nebulae in the sky: glowing gas made from the stars that light it

Written 3 Dec 2026 at Alex's request ("Work with coordinator and do them right. Aka option 1"). It fills the
nebula half of Y5d in `SSE4-sky-backdrop-design.md` and draws on `SSE4-nebulae-and-light-design.md` section 3
(kinds from causes) and `SSE4-night-sky-design.md` (the sky shows what is really there).

## 1. What we are making and the rules it keeps

In a long exposure the band should show soft red glows round hot young stars, blue haze at their edges and dark
rims of dust. A few small rings show where stars have died. To the eye, only the brightest regions show, as faint
smudges.

The rules it keeps:
- **Nothing is painted.** Every nebula comes from something the kernel already holds: a hot young star found by
  the sky walk, the gas round it from the galaxy envelope, and the dust that gas carries. If you move the observer
  or change the date, the nebulae move, grow and fade with it.
- **One mechanism.** A young star's light ionises its birth cloud and the ionised gas pushes the rest outwards.
  That one sequence gives the red glow (the ionised gas), the dark rim and blue haze (the swept-up dusty shell), and
  the fading (the gas thins to the level round it, or the star dies).
- **Quick sums.** Each region is a few closed-form relations. There is no grid, no iteration and no ray marching
  in the kernel. The wisps are decoration drawn from a seed, never facts.
- **No data in the wasm.** The new physics goes in as formula blocks in `packs/base-physics/formulas/nebula.json`,
  next to the Strömgren and Hα blocks already there.
- **No real catalogue.** Orion, the Lagoon and the rest wait on licences, like the real stars.

## 2. The physics, per hot star

The sky walk already finds each star with its birth date, mass, birth-cluster mass and state. For each
main-sequence star hot enough to ionise hydrogen (Q above a floor, from the existing
`sse.nebula.ionising_photon_rate` block), working at the date the light left:

1. **Birth cloud.** Mass M_cloud = M_cluster / ε. Here ε is the star-formation efficiency (0.1 to 0.3, Lada and
   Lada 2003) and M_cluster is the star's own birth-cluster mass. The cloud starts at density n₀, typical of
   cluster-forming clumps (about 10³ cm⁻³, Lada and Lada 2003). Its radius R_c follows from the mass and the
   density.
2. **Ionised sphere.** It begins at the Strömgren radius R_s(Q, n₀), using the existing block.
3. **Expansion.** The hot gas (about 10⁴ K, sound speed c_i ≈ 10 km/s) pushes outwards:
   R(t) = R_s (1 + 7 c_i t / 4 R_s)^(4/7) (Spitzer 1978; Hosokawa and Inutsuka 2006). Ionisation balance keeps
   the inside density at n_i = n₀ (R_s / R)^(3/2). This is a new formula block, `sse.nebula.spitzer_radius`.
4. **Break-out.** When R reaches R_c the gas spills out of the cloud's thin side and the ionised density falls to
   the ambient level from the envelope (`gas_pc3` at that place). It then fills the ambient Strömgren sphere, which
   is large and faint. This is the old, diffuse region seen along the band.
5. **Swept shell.** The cloud mass the sphere has passed, πR³n₀·μm_H·(4/3), sits in a thin shell at R until
   break-out. Its dust column uses the same gas-per-A_V the stars use (Güver and Özel 2009, scaled by the place's
   [Fe/H]). That gives:
   - a **dark rim**: an optical depth that dims whatever lies behind it;
   - **blue haze**: the share of the star's light the shell scatters, (1 − e^(−τ)) × the dust albedo, at the
     shell's radius, spread over its face. This also covers stars too cool to ionise (B stars below the floor),
     which make a reflection nebula and nothing else.
6. **Light.** The Hα power comes from the recombinations (the existing case B block). The other lines come from the
   existing forbidden-line code, so the colour depends on the star's temperature and the gas. The sky gets the
   surface brightness per band, the angular radius, and the dust in front (`dust_av`, the same as the stars).
7. **Clearing.** A young cluster has blown away its birth gas within 5 to 10 million years (Lada and Lada 2003). After
   10 million years the shell's dust is gone, so there is no haze and no rim, and only the glow in the gas round the
   stars stays while hot stars live.
8. **End.** The region goes dark when the star leaves the main sequence. A star that ends as a supernova leaves
   that remnant to section 3.

**What colour.** In true colour, as the eye's response gives it, a hot star's glow is teal-white, not red. Doubly
ionised oxygen at 501 nm sits where the eye is most sensitive and outshines hydrogen's red line, which is why Orion
looks greenish in a telescope. The familiar red of photographs comes from cameras that are far more sensitive to
hydrogen alpha than an eye is. The red shows where oxygen is not doubly ionised: round cooler stars and in the outer
gas.

Stars in the same 10 pc cell born within a few million years of each other share one region: their Q values add,
and so do their cluster masses. That keeps a rich group as one nebula, not a pile of overlapping ones.

## 3. Deaths: rings and remnants

Planetary nebulae and supernova remnants are young: a planetary nebula fades in a few tens of thousands of years,
and a remnant glows for a few hundred thousand. Built in Y5n3 (4 Dec 2026), with the coordinator's rule that they
come from the real stars and deaths the kernel already holds wherever it holds them:

- **Remnants of massive stars come from the stars.** A star heavy enough to collapse (8 M☉ or more) is bright from
  birth to death, so the count tree finds it in its frame, in the classes above its main-sequence light. Each frame
  of the star draw (0.1 Myr) is walked for the stars that die inside that frame's span: the observer's frame up to
  the date asked (shared with the region walk of section 2), then earlier frames for older remnants. Each earlier
  frame is walked only as far as a remnant of that age could still be seen, so the walk stops by itself after a
  frame or two. Each death goes through the existing `supernova_remnant` builder.
- **A remnant's light is its shock.** It stays dark until the shock turns radiative (the snowplough phase of Cioffi,
  McKee and Bertschinger 1988). Then its Hβ is the radiative-shock flux of Dopita and Sutherland 1996, a new block
  `sse.nebula.shock_hbeta`, over the front's whole face, and its Hα is the case B ratio. That gives the red loops
  photographs show. Metal lines wait on the shock grid.
- **Planetary nebulae and thermonuclear remnants come from death rates.** Their stars are faint old giants, or white
  dwarfs in pairs that the star draw does not hold, and finding the few that died in the last 50,000 years would
  mean walking billions of faint stars. So each 200 pc block in reach draws its deaths as a Poisson process in time
  from its patch's white-dwarf and Ia rates, keyed by block and time bin. Moving the date ages them, fades them and
  brings new ones. Each goes through the existing `planetary_nebula` or `supernova_remnant` builder. A planetary
  nebula's core shines with the luminosity it leaves the giant branch with (Paczynski 1970, the life line's own
  relation).
- **Stand-in, logged in the fudge register:** rate-drawn deaths are not tied to a star in the star list. Closing the
  loop needs a draw conditioned on "died in the last 50 kyr" in the count tree. That is a later job.
- **Seen against the band.** A nebula wider than a degree must be as bright per square degree as a degree-wide one at
  magnitude 7 (about 26 mag/arcsec², several magnitudes under the band), or it is lost against the band and not
  listed. This holds for the regions of section 2 too. Brightness per square degree does not change with distance,
  so this one test also tells the death walks when an old, spread-out remnant can no longer be seen from anywhere.

## 4. Quiet dark clouds (later)

Clouds that have not yet formed stars, such as the dark rifts in Cygnus and Aquila, need the envelope's smooth gas
to break into clumps. Doing that honestly means the stars behind a cloud dim too: the same clumpy dust has to feed
`dust_av` and the glow map, or the sky contradicts itself. That changes star magnitudes and the core goldens, so it
is its own package and waits for a slot in the core lane. Until then, the only dark rims are the swept shells of
section 2, and these do not yet dim the stars behind them. That gap is logged as a fudge row.

## 5. In the sky

- **Kernel.** `sky_from_here` gains `nebulae` (default off, so no golden moves). The nebula pass walks only the
  classes whose lower edge is 1,000 L☉ or more (B3 and hotter). It walks them out to the radius each class gets at
  magnitude 7, because a region is no brighter to the eye than its stars seen as sunlight (true of the glow's whole
  recombination and heat budget up to about 50,000 K), and a region fainter than magnitude 7 in
  all, spread over a degree, is lost against the band. Before any line sums, each region is tested against an
  upper bound on its eye light: its Balmer light, plus all the heat its forbidden lines can give back (2kT per
  recombination), plus all of its stars' light that its shell could scatter. That bound is tested dust-free first,
  then through the dust in front. Each nebula is a light record: kind, address, cause, l and b,
  distance, angular radius of the glow and of the shell, the shell's optical depth, surface brightness per band
  (glow and haze), A_V in front, age, fade date, line colours, seed, and a `why`. The full descriptor stays
  available through `read_nebulae`.
- **Sky store.** The dome read asks for nebulae, and they are kept with the galaxies.
- **Dome.** Each nebula is baked into the 512 × 256 dome in the stars' units, in three layers, in this order:
  1. the shell's dimming, multiplied into the band behind it;
  2. the glow, with a soft edge and seeded wisps;
  3. the haze, as a rim.
  
  Eye and Long use the same dome, so a faint region simply vanishes at Eye, as it should. A region smaller than
  a dome pixel adds its light to that pixel, so no light is lost.
- **Cost, measured.** From the Sun's place, natively: 37,000 bright stars walked, about 2 s, giving 325 regions.
  The regions cost about 2 s more, mostly the forbidden-line sums of the 2,800 that pass the bound. The first build
  took 128 s. The read runs behind the scenes with the galaxies, after the stars, and is kept per place. The next
  lever is saving the middle work (track KR): a place's regions change only over thousands of years. The painting
  is part of the existing bake.

## 6. Packages

| Package | What | Golden |
|---|---|---|
| **Y5n1** | Kernel: the Spitzer block; regions from hot stars (sections 2 and 5); `nebulae` on `sky_from_here`; tests (one O star at fixed Q gives the textbook radius; expansion and break-out; a region dies with its star; the same input gives the same output everywhere) | none (default off) |
| **Y5n2** | Dome: the store asks for nebulae; three layers in `sky-dome.ts`; tests (light conserved for an unresolved region; the rim dims what lies behind); screenshots | none |
| **Y5n3** | Deaths (section 3): remnants of massive stars from the stars, planetary nebulae and thermonuclear remnants from death rates; the shock-light block; rings and remnants drawn as shells in the dome | one reach line (the new block) |
| **Y5n4** | Quiet dark clouds, with the stars dimmed to match (section 4) | core: waits for the lane |

## 7. Sources

- Strömgren, B. 1939, ApJ 89, 526 (already cited).
- Spitzer, L. 1978, *Physical Processes in the Interstellar Medium*, Wiley: the expansion law.
- Hosokawa, T. and Inutsuka, S. 2006, ApJ 646, 240, doi:10.1086/504789: the 7/4 coefficient checked against
  simulations.
- Lada, C. J. and Lada, E. A. 2003, ARA&A 41, 57, doi:10.1146/annurev.astro.41.011802.094844: cluster-forming
  efficiency and clump density.
- Dopita, M. A. and Sutherland, R. S. 1996, ApJS 102, 161, doi:10.1086/192255: the Hβ flux of radiative shocks.
- Cioffi, D. F., McKee, C. F. and Bertschinger, E. 1988, ApJ 334, 252 (already cited): when a remnant turns radiative.
- Paczynski, B. 1970, Acta Astron. 20, 47 (already cited): the core-mass luminosity of a star leaving the giant branch.
- Draine, B. T. 2003, ARA&A 41, 241, doi:10.1146/annurev.astro.41.011802.094840: dust albedo in the optical.
- Osterbrock and Ferland 2006 (already cited).
