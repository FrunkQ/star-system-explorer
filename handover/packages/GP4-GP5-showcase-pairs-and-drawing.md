# GP4 and GP5: showcase pairs as pack data, and any close pair drawn from its state (13 Dec 2026)

Track GP (status `handover/status/star-pairs-general.md`). Alex, 13 Dec 2026: "all general systems - slide a small
star next to a big and they will start feeding off each other" and "and deforming".

## GP5 kernel: any pair as it is now (op `pair_now`)
- `sse-time/src/flow.rs` `roche_shape`: a star's surface is the equipotential of the Roche potential (Kopal 1959),
  24 x 48 directions, at its volume fill of the lobe (capped at the full lobe). It also carries each point's pull
  over the pole's (`gravity`), which is 0 at the inner Lagrange point of a full lobe. `PairFlow.shapes` carries one
  per star that has a surface (none for white dwarfs, neutron stars and black holes).
- `flows_now`: a pair with no history, from its facts alone. The lobe fill is the radius against the
  `sse.orbit.roche_lobe` block at periastron. A star over its lobe gives gas at the rate its facts state
  (`star.transfer_rate`, from GP3's ageing), or at the `sse.orbit.overflow_rate` block's rate.
- Op `pair_now` (light, reads; answers `pair_flowed`). It shares the feed's disc builder with `pair_flow`
  (`systems.rs` `feed_disc`).

## GP5 drawing
- `renderer/src/pair-look.ts`: `rocheMesh` (outward-facing mesh, vertex brightness pull^(4β)), `pairFrame`,
  `streamLine`, `discRings` (thin-disc temperatures, colour and visible brightness over the donor's).
- `gpu.ts`: a star item with `roche` is drawn as that mesh wearing its face as seen straight on, with gravity
  darkening. The scene gains `flows` (lines added as light) and `discs` (rings of colour added as light).
- System chart: reads `pair_now` for every star-round-a-star from the scene facts (`make.ts` now gives stars
  `eccentricity` and `transfer_msun_yr`). True draws a star filling more than 30% of its lobe as its shape, to the
  pair's own scale. It also draws the stream and the disc when both stars are in the frame.
- Fudge F-GP5: β by a 7,000 K line; the face is carried over by the normal's direction; the stream is a line at a
  drawn brightness.
- Headless WebGL2 shots of a 10 + 4 solar-mass pair at 0.1 au (synthetic face) are in project files
  `sse4/handover-screens/GP5-screens/`. The real-GPU look on Alex's PC is still owed.

## GP4: showcase pairs in a pack
- base-cosmology `stars.showcase_pairs`: X1 (`fixture/stellar-hole`, a made pair: 10 Sun hole, 1 Sun 1.3 Sun-radius
  partner, 0.48 d) and Cygnus X-1 (`fixture/cygnus-x-1`). Cygnus X-1 is measured: Miller-Jones et al. 2021 masses,
  the Ramachandran et al. 2025 radius, Brocksopp et al. 1999 period, Orosz et al. 2011 eccentricity. Ramachandran's
  own mass set is recorded in the source as the alternative. The coordinator chose Miller-Jones on 13 Dec while
  Alex was away. Alex's card is still open, and one pack edit swaps the set.
- `read_light_paths` fixture `black-holes` builds each showcase hole from its pair: the orbit comes from the period,
  and the feed is the pair's own stream from `flows_now`. A stated feed rate is gone. The quasar and the starved
  nucleus stay in `sse-light/src/scenario.rs`. The stellar column there is now only the light crate's tests'
  reference to design 3.4.
- Result: X1's partner overfills its lobe by about 10%. The overflow block gives it a much lower rate than the old
  stated 2.4e15 kg/s, about 0.6% of Eddington, so the disc is mostly hot flow. Cygnus X-1 (first drawn from Miller-Jones et al. 2021) filled 99% of its lobe and showed no disc. Since the switch to Ramachandran et al. 2025 (Alex 13 Dec) its partner overfills the lobe as we draw it (no push from its own light, F-GP5), so it is fed by overflow and shows a disc (live site 15 Dec: about 7.6e15 kg/s, 18% of its limit). The real system is fed by its wind; Ramachandran et al. 2025 find no focused overflow. The radiation-corrected lobe would close it.
- Neither showcase pair can be opened as a system on the chart yet. Their partners are drawn only in the system view.

## GP5 follow-up: the stream's end and the stars' faces (Alex 13 Dec 2026, 17:59 to 18:03)
- Alex: the stream looked like "little stubby sticks"; the stars looked like "uniform discs" with no cells, spots or
  weather; "all general physics block led solution?".
- The stream did reach the disc rim in the kernel (its end at the disc's outer edge in all three test pairs). Two things
  hid it: the steady thin disc's rim is about 1,000 K in a quiet pair (black in True), and the hot spot was a fixed
  white dot. Now the hot spot carries `temperature_k`: its power (`sse.feed.hot_spot`) over a circle the stream's width
  across, through `sse.light.effective_temperature` (about 10,500 K for a red dwarf onto an 8 Sun hole, 15,000 K for an
  SS 433-like giant, 6,700 K for a white dwarf pair). It is drawn as a soft glow the stream's width across, its colour
  that temperature's and its brightness its visible surface brightness over the donor's (`hotSpotGlow`).
- Companions were drawn bare (`readingStar`), no activity, no halo. Now the chart reads every star in the system with
  `readLiveStar` like the main star (`companionStars`), and System3D draws main and companions through one painter
  (`paintStar`, own face and halo buffers per star).
- A star's activity now knows its nearest partner: `readLiveStar` sends `partner` (`partnerOf`: the star it orbits or
  one orbiting it, black holes and other remnants included, never a planet) and `read_activity` turns it into the
  companion period through `sse.orbit.period`, so the existing tidal-lock rule in `sse-activity` holds the spin. Measured:
  a 0.5 Sun red dwarf alone spins in 94 days and is quiet; 0.012 au from an 8 Sun hole it spins in 0.165 days, reads
  "saturated", about 130 spot groups (11% of its face) and about 420 flares a year. A hot (8,500 K) giver has no churning
  layer and so no spots.
- The teardrop wears the face picture, which is drawn already turning, so spots go round with the star.
- Left, logged in F-GP5: the outer disc and the giver's facing side are not warmed by the inner disc's light (how much
  light leaves along the disc's plane depends on its shape: with the thick-disc package); the spot is a soft round glow,
  not the shock's shape. Spots look hard-edged: that is the shared spot drawing every star uses.
- Shots: project files `sse4/handover-screens/GP5-screens/` red-dwarf-live, red-dwarf-live-close, cv-hot-spot, face-rdbh.

## Tests
- `sse-time` flow tests: Roche surface against Eggleton (1.5%), L1 reach, round when small; a star slid to 0.02 au
  from a 10 Sun hole overfills, is shaped and feeds, and at 1 au gives nothing; the facts' rate wins; pull 0 at L1.
- `sse-kernel` pair_flow tests: `pair_now` on a hand-placed pair feeds a disc over 1e6 K; a bad pair is refused;
  the showcase pairs are fed by their own flow (X1 fed, Cygnus X-1 not, its lobe fill in the words).
- `renderer/test/pair-look.test.ts`: mesh faces out (seen red with the winding flipped), darkening exponents,
  frame, stream ends, disc hotter inside.
- Goldens: the pairs area (a `pair_now` line; the follow-up adds the hot spot's temperature and two blocks to the pairs
  lines) and the exotic area (the black-holes fixture). No core golden change.
- Follow-up: `sse-kernel` `a_partner_holds_a_stars_spin_to_the_orbit` (alone: "age"; with the hole: "tides", 0.165 d);
  `renderer/test/live-star.test.ts` partner test (seen red with the partner left out of the read); the light-path test
  counts four Black holes pictures (Cygnus X-1 is the fourth, GP4).

## Drawing polish (15 Dec 2026, Alex's yes to one small package after the real-GPU shots)
- Shots on Alex's RTX 4070 (WebGPU, about 50 frames a second): warmed side began at a hard, jagged line; the stream read
  as a flat bar of two crossed strips; spots hard-edged.
- The warmed side: each vertex's light is now its temperature's (own flux darkened by its pull plus the feed's, as one
  temperature) over the star's own in red, green and blue (Planck at 650, 550 and 450 nm), so it whitens as it
  brightens (F-GP6's colour stand-in closed). The Roche mesh is 36 by 72 (was 24 by 48), so the edge where the feed's
  light reaches the surface edge-on is not stepped. The edge stays fairly sharp: the feed is point-like and heat carried
  round the star is not modelled (F-GP6).
- The stream: one band facing the eye, its light across it as the depth through a round column (sqrt(1 - x^2)), so it
  fades to nothing at its edges and looks the same from any side.
- Spots (every star's face, `star.ts`): umbra and penumbra edges blended over one pixel of the face.
- The disc and hot spot: the inner disc is far brighter per area than a cool giver (a 3,700 K red dwarf against a disc
  hundreds of thousands of degrees inside), so a picture exposed for the star burns the disc out, as a camera would.
  The app's metered exposure decides it; the rig's fixed exposure was not the app's. Left as it is.
- RTX 4070 look after PR 1204 (16 Dec): stream and warmed side as meant; the drawn-out star's outline still stepped.
  Cause: True draws through the finish's scene picture (finish.ts `sceneRT`), which has no multisampling, so a mesh
  edge is cut per pixel while the view moves (the rest's jittered mean smooths it when still). PR 1215 tried a fade
  inside the star (opacity over one pixel of n·(to eye)); the RTX 4070 showed it could not reach past the mesh's own
  edge (still stepped) and that it blunted the teardrop's tip short of the stream (the smoothed normals turn away
  early at the cusp). Undone. Now the finish's scene picture is multisampled (4 samples) on WebGPU, which smooths
  every mesh edge in True; WebGL2 keeps one sample. The face is still read 1.5 texels inside its limb, and the
  material is made again when the face's texture changes width.
