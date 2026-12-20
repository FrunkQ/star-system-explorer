# UR2a: the galaxy in True on Light, with its history (one render engine design, track UR)

Alex accepted the one render engine design on 18 Dec 2026. UR2 in the design: "Galaxy drawn from kernel emitters in
physical units; nebulae, comas and belt haze moved; `sheets` and `glows` removed; kernel step E1's galaxy part". It is
built in two pull requests. This one (UR2a) is the galaxy. UR2b is the "line glow" block (design section 15) with the
nebulae, comas, belt haze and star halos moved onto Light, and then `sheets` and `glows` deleted from `GpuDraw`.

Alex, 19 Dec 2026 09:23: the galaxy in True looked "very unruffled and perfect"; it should show its "raggedy timeline
and battle bruising". This package draws the history that the kernel already records into the light itself.

## What it does

- **Kernel step E1, galaxy part: `scene_node {address, detail, at_s, edits}`** (new op, `ops/maps.rs`, answered by
  `scene_noded`). Address `home`, a named halo or `…/cell:i.j.k/halo:n`. Detail 0 gives the node's summary (light by
  band, colour, size); detail 1 adds its children: each ring's young (under 0.1 Gyr) and old stars, the bulge, and each
  torn satellite's remains (streams, shells, mixed remains) as blobs with their stars. All in SI watts, with the
  eye-weighted light (`seen_w`, × 683 for lumens). Dated in whole seconds on the one time axis (`at_s`); the chart
  it reads still counts in Gyr, converted at the edge (`cosmos::galaxy_scene_node`). The summary is the sum of the children by construction.
  New op, so no core golden line moves; its own area golden `tests/golden/areas/scene.jsonl`.
- **Where the light comes from** (`galaxy_light.rs`): each ring's stars by the ring's own history of star formation
  through the kernel's single-population spectra (`galaxies::Ssp`, now cached per star parameters), dimmed by dust in
  the ring's own gas. Five new blocks in `packs/base-physics/formulas/galaxy.json` (written by
  `scripts/build-galaxy-light-blocks.py`): dust depth from gas and metals (Bohlin et al. 1978, Asplund et al. 2009),
  attenuation of a slab with birth clouds (Disney et al. 1989, Charlot and Fall 2000), birth-cloud depth for stars
  under 10 Myr, X-ray binaries (Mineo et al. 2012, Gilfanov 2004), the 21 cm line's power (Field 1958).
  Wavelength dependence by `sse_atoms::extinction::ccm_ratio` (Cardelli et al. 1989). Remains (`sse_cosmos::remains::blobs`):
  a stream's pieces as blobs, a shell as rings out to four times its opening, mixed remains as four nested blobs.
- **Closure** (design section 6): the parts' undimmed visible light over the galaxy's own history's light. 1.14 for
  the home galaxy of universe gz, 1.05 and 1.15 for halo 0 now and at 9 Gyr; the test holds it in 0.8 to 1.25. The gap is
  the bulge, given the ages of the whole history (fudge row "True galaxy shapes").
- **Drawn by Light** (`renderer/src/galaxy-light.ts`, `galaxyLightCloud`): each part's light spread over shaped
  emitters whose sum is that part's light exactly. Arms, dust lanes, bar, clouds and the history's marks
  (`galaxy-marks.ts`: lopsidedness, rings, warp heights, thick disc, burst knots) set only how a ring's light is shared
  out. A disturbed history breaks the outer disc into holes and heaps, mean kept. The streams and shells of torn
  satellites shine in their own light past the disc. Galaxy 3D's True is now one light cloud under the camera bar:
  metered (visible band reports to the bar), exposure from the camera, the shared finish. The old CPU-painted sheet
  stack and bulge glow (`galaxy-true.ts`) are deleted; Canvas 2D draws a face-on picture of the same emitters
  (`lightFacePicture`).
- **Galaxies nearby**: our galaxy's and the biggest neighbours' faces are now pictures of their own light node (bulge
  and streams included), not the old painter's.
- The quick rates that type pictures and the web's dots use (`GALAXY_LIGHT`) moved to `galaxy-types.ts` until UR4
  gives those galaxies kernel rows.

## Not done here (placed)

- Line glow, nebulae, comas, belt haze, star halos onto Light; `sheets` and `glows` removed: UR2b.
- Galaxies nearby full of galaxies by quick type, wider reach and a deep-field exposure (design 18.6): UR4.
- The galaxy to local stars step: UR4 (one stage) and UR5 (stars as tree depths).
- Chart and Wireframe are unchanged; the page flip between charts by level: UR4 and track UF.
- Absorbing emitters (dust as its own emitter seen against the light behind) and light by cell as a deeper detail: UR3.

## After the merge: the pictures on the RTX 4070 (19 Dec)

The first real-GPU pictures (project files `sse4/handover-screens/UR2-screens/pc/`) showed three faults, mended on this
branch and checked on a face picture of the sample universe's own node (the same splat as `lightFacePicture`):

- Arms and bar barely showed: a soft ringed haze. The disc's grid cells (0.35 scale lengths, Gaussians 0.6 of a cell
  wide) were wider than an arm crest, and each ring's light lay flat across it, so rings showed as steps. Now each
  ring's arm share is laid along the crests as its own long emitters, the bar holds half the old light inside its
  reach, and the grid's light falls across a ring as its neighbours say. Fudge row "True galaxy shapes" rewritten.
- Infrared blew the middle out: a band the eye does not see was metered at full grey; visible at auto's dim floor
  (a quarter). Every band now takes the dim floor.
- No streams: honest. The sample galaxy's (kestrel) satellites all fell in 6 to 9 Gyr ago and their stars have mixed
  into a smooth halo by now (0.36% of the light); at 5 Gyr two streams show. Surviving dwarfs come in UR2b.

Seen and left: the inner disc's face-on dust depth is high (τ_V 18 at 0.2 kpc, 2 to 3 at 2 to 4 kpc, against about 1
measured near the Sun), from its inner gas and metals (metal ratio 6 at the middle), so young light inside 4 kpc reads
reddened and the inner disc flat. Kernel physics, not tuned here. The Infrared lens chip names the band "Thermal
infrared" while the galaxy's note says near infrared (2.2 µm): the lens list is the frame's.

## UR2b part 1: the dwarfs still whole (19 Dec)

Alex, 19 Dec 12:44: "Will this have galaxy remnants showing like dwarf galaxies and streams. We did have them once."
The satellites were drawn only in Galaxies nearby (`satellites_seen`). Now the host's own light holds them: the feed
keeps every member that was a satellite for some of its life (`remains::Satellite`: its orbit's record, its own births,
its half-light radius; not sent with the chart), `Fate::bound_at(t)` says where it was and the share of its stars still
bound, and `scene_node` lists each whole one as a child `satellite` with its address (a place), place, size and light
(its own births through the sky's population, no dust). The summary is still the sum of the children. The sample
universe's galaxy has 28 now, the brightest about 6×10⁶ L☉ at 137 kpc; g3's has 30. At the disc's exposure they are
honestly faint (surface brightness thousands of times under the disc's); a longer exposure shows them.

Goldens moved on purpose: area `tests/golden/areas/scene.jsonl` (the summary gains the dwarfs' light, about 0.2%).
`infall.rs` binds an orbit's start once (`x0`, `v0`), so the years-names ledger shrinks by 4.

## Found on the way

- `scripts/audit-old-shapes.py` reads a Rust file only up to its first `#[cfg(test)]`. `crates/sse-kernel/src/cosmos.rs` has
  one on an item at line 352, so the rest of that file (including this package's Gyr-to-seconds edge in
  `galaxy_scene_node` and `galaxy_light_of`) is not counted. Not changed here: fixing it would add the file's later
  sites to the ledger at once; its owner (kernel trim, KS1) should decide.

## Checks

- Kernel: `galaxy_light_tests.rs` (parts sum to the summary, ring count, closure window, the home galaxy's light in
  3×10⁹ to 2×10¹¹ L☉; detail 0 the same summary with no children; earlier time fewer stars; refusals); area golden
  `scene` (new). Goldens moved on purpose: `tests/golden/areas/time.jsonl` and `tests/golden/time.json` (manifest
  only), because `scene_node` takes a date and is declared under the base-time process `cosmos.expansion` beside
  `web_slice`; five new reach files `tests/golden/reach/G/sse.galaxy.*` for the new blocks;
  `handover/packages/block-contracts.txt` lists them. No core golden line moves.
- Renderer: `galaxy-light.test.ts` (emitters carry the parts' light exactly in two bands; deterministic; a disturbed
  history moves the outer disc's light round the disc against the calm disc's own sectors, light kept; face picture).
- Screens: project files `sse4/handover-screens/UR2-screens/`.

## Carried from part 1's branch: the galaxy chart skips True's light read (20 Dec)

Commit ddc084b3 (made on the part 1 thread, merged here): `session.galaxyChart(ask, {light})` and an optional
`galaxyLight()`, so Galaxy 3D's chart answers without waiting for `scene_node`; the light node is read only when True
shows. `scripts/trailer/grand-zoom.mjs` now presses the one frame's style chip (`[data-frame-chip="View style"]`): the
whole 19 Dec timing run had never pressed True. Re-timed on the PC (project files
`sse4/handover-screens/UR2-screens/grand-zoom-2/`): galaxy in True 2.4 s cold, Chart 3.7 s.

## UR2b part 2: one line glow, the galaxy's knots, small glows on Light (20 Dec)

Design section 15 (one glowing-gas rule): thin gas excited by something gives its energy back in a few lines; what
excites it is the caller's, and one block turns the lines into light.

- **The line glow block** (`crates/sse-light/src/line_glow.rs`): lines given as (light table id, power) become each
  line's colour (linear sRGB of unit luminance, clipped), its power as the eye weighs it (CIE ȳ, × 683 lumens) and the
  colour of the mix (`colour_of_lines`). The nebulae's `line_colours` go through it (same numbers; the descriptor gains
  no field, because `read_nebulae` is in the core golden). The aurora's lines already used the kernel's sum.
- **A galaxy's star-forming knots glow** (`galaxy_light.rs` `knot_glow`): each ring's young stars' ionising light (the
  sky's population from 50 nm to the Lyman edge, the young rate held steady over the last 30 Myr in 0.5 Myr slices,
  because the rings' 0.1 Gyr steps are far longer than an ionising star lives) is caught by the ring's gas: case B Hα
  and Hβ (Osterbrock and Ferland 2006), each dimmed by the ring's dust at its own wavelength. The sample galaxy (g3)
  gives 3.0×10³⁴ W of Hα per M☉/yr before dust, against Kennicutt's measured 1.26×10³⁴ (Salpeter; about 2.3×10³⁴ for a
  Kroupa-like IMF); dust leaves 37%. Each ring carries `glow`, the node a summed `glow` (the summary's `seen_w` stays
  starlight). Galaxy 3D's True lays a ring's glow where its young light lies, mixed by lumens, so the arms' knots turn
  pink; the words say what share of the light it is. Fudge row "Galaxy knots glow" (no escape, no metal lines yet).
- **One line colour in the renderer** (`renderer/src/line-colour.ts`): the kernel's sum, mirrored once (the same Wyman
  fit and matrix as the light table's `eye`, clipped, brightest channel 1) for lines that arrive with only a wavelength
  (a prominence's hydrogen, a comet's ions). Bruton's piecewise colours and `star-shells.ts` (its 160-step march was
  drawn by no view) are deleted. Fault found and mended: the aurora read the kernel's line colour as an object, but
  `sse-field` sends an array, so every aurora was drawn in the renderer's own (add-white) colours.
- **Small glows on Light** (`renderer/src/glow-spots.ts`): a comet's coma (nested Gaussians falling as 1/ρ), where a
  pair's stream strikes, and a fed disc's wind are round emitters in a light cloud built once per shape; the cloud's new
  `size` follows the drawing's scale, so zooming never rebuilds it. Their brightness is the system view's own units, as
  the sprites' were: System 3D is not in physical light until systems join the one stage (UR6).
- **`GpuDraw.glows` removed.** A star's halo (its corona and the eye's glare, drawn with its face) is part of the star,
  so it moved onto the star's own body item (`GpuItem.halo`), as design section 5 puts a star's disc in the Body
  mechanism; it moves to the finish's glare when stars are drawn at their real brightness.

### Left, and where

- Belt haze stays dots: the system scene carries no belt dust (the kernel's system dust, `sse_small::dust`, is a flux by
  distance on worlds' facts). Moving it onto Light honestly needs that dust per belt; at true brightness a belt like the
  Sun's would not show. Comet tails also stay light-carrying dots.
- A star's own nebula (jet, dust shell, planetary nebula) is not drawn in System 3D; it never was. When it is, it is a
  light cloud from the descriptor's shells, its line light from `line_colours` plus each line's seen power (that field
  moves the core golden, so it waits for the lane).
- The Hydrogen glow lens (web and galaxy, design section 15) waits for the frame's lens list and the web's exciting
  light (a cited UV background rule).
- From the PC pictures, not touched here: the infrared core still bright and the bar not reading (fudge "True galaxy
  shapes"), no edge-on dust lane (absorbing emitters, UR3), the inner disc's dust depth (kernel gas and metals), the
  Infrared lens chip naming the band "Thermal infrared" at the galaxy (the frame's spectrum regions), and a warm second
  Grand Zoom walk being slow (System 74 s, zoom down 205 s: something not released; needs its own look).

### Checks (part 2)

- Kernel: `line_glow_tests.rs` (Hα red, unit luminance, ȳ in range; repeats add; unseen lines carry no light; refusals);
  `galaxy_light_tests.rs` `rings_glow_in_hydrogen_by_their_young_stars` (lines sum, totals, red mix, dust only dims,
  Hα per star formation within a factor four of Kennicutt's). Area golden `scene` moved on purpose (epoch file
  `2026-12-20-galaxy-knots-glow.md`); core golden unmoved.
- Renderer: `galaxy-light.test.ts` (the glow adds exactly its lumens, visible only, redder); `comet.test.ts` (the coma's
  emitters add to its strength and fall near 1/ρ); `feed-look.test.ts` (the wind's size).
