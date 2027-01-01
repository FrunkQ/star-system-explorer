# TS2: the climate and weather count seas that are landforms

31 Dec 2026. No stored answer about a world moves. `areas/physics-creator` gains the new start point in its list, and the
generator epoch rises by one, for Titan and worlds like it.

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

**Editable** (Alex, 31 Dec 19:36: "physics chains andeditable?"). The flow `sse.base.landform-seas` starts when a world's
climate is worked out (new start point `climate.asked`), where its ground has lake hollows. Two new formula blocks:
- `sse.surface.lies_liquid`: whether a gas of the air can lie on the ground as a liquid. `liquid_by_phase` asks it of
  every gas, so an edit changes which liquid a frozen-out sea is too. It was plain Rust; the answers are the same.
- `sse.surface.hollows_filled`: the share of the world its lakes cover, from the share of the ground in hollows. An edit
  (lakes that stand half empty, say) reaches the world's share and each strip of latitude.
A flow told not to start leaves the climate dry. Picking the most abundant such gas, and adding up the hollows by
latitude, stay in the engine: they gather, and hold no law. The map of where lakes lie (`holds`) is not scaled by the
second block, so half-empty lakes keep their drawn shores.

**Check.** `a_change_to_the_lakes_chain_changes_a_worlds_sea` edits each block and the start, and Titan's sea follows.
 `a_landform_sea_is_the_climates_open_liquid` (Titan's share, mostly northern, the map agreeing with the
climate, rain; pure nitrogen air dry; the carbon world dry; Earth's own sea kept) and
`titans_climate_counts_its_lakes` (the shipped Titan: liquid methane, waves on a lake, no 152 m tide). Titan: 1.1% sea,
1 to 2 mm of methane a year near the poles, temperatures the same to 0.001 K. Under 0.02 s, once per world. Joined with
SA1 (still winter air): no clash, its chill on Titan 0.003 K.

**The picture.** The surface record now names a sea for Titan, and True took that for land an ocean rains on: its ground
was drawn about Earth's mean wetness, 0.431 against the kernel's 0.300 (`ground-albedo-sol.test.ts`). The record's `sea`
says `lakes` where the world has no ocean, and such a world's land keeps its own brightness (0.301).

**Low ground that read as wet (1 Jan 2027, after the merge).** A landing (`site.rs`) took any ground below the datum for
ground under the sea, on a world with no sea too. Nobody saw it while Titan's climate named no liquid, as there was no
name to give. Once it named methane, half of Titan read as under a methane sea, and a new base found no dry spot by a
lake ("On Titan, 6.9 degrees south" in `base-shore.e2e.mjs`). Now only a world with a sea has one over its low ground.
Check: `low_ground_by_methane_lakes_is_dry` (203 of 203 low places wet before).

**Left.**
- Known gap: a carbon world's tar. The rule covers it, but every hydrocarbon on the data sheet has boiled
  or passed its critical point at 400 K, so the climate stays dry there. It needs a `substances` row in
  `packs/base-reference` for a heavy hydrocarbon (hexadecane or heavier), with its triple point, critical point,
  measured vapour curve, liquid density and heat of vaporisation, and a word for a pool whose liquid is not a gas of
  the air. Left out (coordinator, 31 Dec): a new row changes the shared sheet and may move stored answers, and tar gives
  off so little vapour that it would only store more heat under 3 to 5% of the ground.
- Lakes left by a regime that has ended are counted before craters wear them, so a few more than the ground shows.
- A still bulge's own small tide, from an orbit that isn't quite round, is not worked out.
