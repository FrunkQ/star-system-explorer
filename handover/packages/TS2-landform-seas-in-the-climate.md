# TS2: the climate and weather count seas that are landforms

31 Dec 2026. No stored golden answer moves.

**Seen.** After TS1, Titan's methane seas stood level on its ground, and its climate and weather still read a world with
no sea: no liquid, no rain, no waves, and no weather that knew it stood over a lake.

**Cause.** The climate reads its sea off a height map filled with the oceans on record (`climate::land_extra`). Titan has
none on record: its lakes are landforms its regime lays (`regime_features`), which that map never holds.

**Mend.** One rule for any world, `climate::LandformSeas`:
- A world with no ocean on record has the seas its regime lays: their discs, added up by latitude, are its share of sea.
  A world with an ocean on record keeps that one alone.
- They are filled with the most abundant gas of the world's own air that is liquid at its ground (`liquid_by_phase`, the
  rule a frozen-out sea already used). Where none is, the climate stays dry, whatever the ground is painted with.
- The same discs answer the weather's map (`BroadMap::ground`) and the coarse sea grid the rain is carried over
  (`cover::layers`), so all three hold the same seas.
- Shown up by it: a moon's sea took its planet's tide by the planet's year, so Titan's standing bulge of 152 m came and
  went twice a day. A moon now goes round in its month, and one that keeps its face to its planet has a still bulge.

**Check.** `a_landform_sea_is_the_climates_open_liquid` (Titan's share, mostly northern, the map agreeing with the
climate, rain; pure nitrogen air dry; the carbon world dry; Earth's own sea kept) and
`titans_climate_counts_its_lakes` (the shipped Titan: liquid methane, waves on a lake, no 152 m tide). Titan: 1.1% sea,
1 to 2 mm of methane a year near the poles, temperatures the same to 0.001 K. Under 0.02 s, once per world. Joined with
SA1 (still winter air): no clash, its chill on Titan 0.003 K.

**Left.**
- Known gap: a carbon world's tar. The rule covers it, but every hydrocarbon on the data sheet has boiled
  or passed its critical point at 400 K, so the climate stays dry there. It needs a `substances` row in
  `packs/base-reference` for a heavy hydrocarbon (hexadecane or heavier), with its triple point, critical point,
  measured vapour curve, liquid density and heat of vaporisation, and a word for a pool whose liquid is not a gas of
  the air. Left out (coordinator, 31 Dec): a new row changes the shared sheet and may move stored answers, and tar gives
  off so little vapour that it would only store more heat under 3 to 5% of the ground.
- Lakes left by a regime that has ended are counted before craters wear them, so a few more than the ground shows.
- A still bulge's own small tide, from an orbit that isn't quite round, is not worked out.
