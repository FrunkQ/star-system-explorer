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
  stated 2.4e15 kg/s, about 0.6% of Eddington, so the disc is mostly hot flow. Cygnus X-1's partner fills 99% of its
  lobe, so no gas crosses and its hole shows no disc. The view says why: real Cygnus X-1 is fed by its wind, and that
  waits for the massive-star winds block (F-GP3). Ramachandran et al. 2025 also find no focused overflow.
- Neither showcase pair can be opened as a system on the chart yet. Their partners are drawn only in the system view.

## Tests
- `sse-time` flow tests: Roche surface against Eggleton (1.5%), L1 reach, round when small; a star slid to 0.02 au
  from a 10 Sun hole overfills, is shaped and feeds, and at 1 au gives nothing; the facts' rate wins; pull 0 at L1.
- `sse-kernel` pair_flow tests: `pair_now` on a hand-placed pair feeds a disc over 1e6 K; a bad pair is refused;
  the showcase pairs are fed by their own flow (X1 fed, Cygnus X-1 not, its lobe fill in the words).
- `renderer/test/pair-look.test.ts`: mesh faces out (seen red with the winding flipped), darkening exponents,
  frame, stream ends, disc hotter inside.
- Goldens: the pairs area (a `pair_now` line) and the exotic area (the black-holes fixture).
