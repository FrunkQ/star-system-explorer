# GP6: feed rates from the pair's state, one jet for anything that feeds, thick discs (13 Dec 2026)

Track GP (status `handover/status/star-pairs-general.md`). Alex, 13 Dec 2026: "we need jets wherever they would
appear (mostly in x-ray - we have teh camera) and realistically sized"; "the lobe the real matter infall the real
generated jets - that is what we ask for"; "We err on phyics if less pecaticular too". The coordinator's order
(13 Dec 17:57 UTC): driven rate, one jet block, thick disc, all general.

## 1. The rate a pair read now gives (`sse-time/src/pair.rs` `giving_now`)
- One function, used by `flows_now` (op `pair_now`) whenever the facts give no `star.transfer_rate`. It shares the
  stepper's own pieces, not copies: `orbit_loss_rates` (gravitational waves and magnetic braking, split out of
  the stepper's `orbit_losses`), `fill_after_giving` and `hold_at_lobe` (split out of the driven branch).
- Regimes, from the state alone: a main-sequence or brown dwarf giver is held at its lobe by the orbit's loss over
  a short span (one millionth of the orbit's drain time); if its lobe shrinks faster than it does as it gives, it
  gives on its thermal timescale; a Hertzsprung-gap star gives at its thermal rate; a giant at the overflow fit,
  no faster than its thermal rate. The overflow fit and the thermal timescale run through `sse_physics::run`
  (`sse.orbit.overflow_rate`, `sse.star.thermal_timescale`), so the thermal timescale's Rust copies leave the
  block ledger.
- `PairFlow.giving` says which regime and why.
- Measured: red dwarf (0.5) at 0.012 au from an 8 Sun hole 1.0e-9 solar masses a year, driven (was 2e-11); a
  cataclysmic variable 6.1e-11, driven; 15 Suns onto a 10 Sun hole at 0.068 au 8.5e-4, thermal (SS 433 itself is
  about 1e-4); the Sun at 0.02 au from a 10 Sun hole 4.9e-9 at the overflow fit; a giant onto a neutron star 6.8e-8.

## 2. One jet block (`sse.outflow.jet` and `sse.outflow.jet_reach`, replacing `sse.outflow.young_jet`)
- `jet`: a tenth of the launching flow, launched at the escape speed at the disc's inner edge (relativistic near a
  hole, capped at 31/32 of c squared), power (Γ − 1) Ṁ c², 1% of it in a flat synchrotron beam, 1% in the head's
  hydrogen alpha, opening 0.1 rad.
- `jet_reach`: the head advances against the surroundings (Martí et al. 1997), stalling where its speed falls to the
  sound speed; its bubble grows as Castor, McCray and Weaver 1975 until that stall.
- Young stars (`sse-nebula/src/outflow.rs`) and fed compact objects (`sse-light/src/feed.rs` `jet`) run the same
  two blocks. A feed launches from its hot and thick flows and a field-held disc. A thin disc reaching the inner
  edge quenches it (Fender, Belloni and Gallo 2004).
- Beaming: the kernel's `Shift::doppler` boost, as a 9-point table on the read.
- Measured: the red-dwarf pair's jet runs at 0.58 c with 1.3e29 W, stalls at about 18 pc and blows a bubble 55 pc in radius (drawn at its stall size, because a pair read now has no age; F-GP6).
  Its beam is 3.8e23 W in radio, nothing in visible light.

## 3. Thick discs and neighbour heating
- `sse.feed.spherisation` (Shakura and Sunyaev 1973; Poutanen et al. 2007): above the swallow limit the disc is thick
  inside the spherisation radius; the excess leaves as a wind at the escape speed there; its photosphere and light
  (L_Edd (1 + ln ṁ)). The SS 433-like pair: 2,192 times its limit, photosphere 5.1e10 m at 27,800 K, wind 2,860 km/s.
- `sse.light.neighbour_heating` (T⁴ = Te⁴ + (1 − A) L μ / 4π d² σ): the donor's facing side (`RocheShape.heated_k`,
  `flow.rs` `heat_shape`) and the disc's rim (`systems.rs` `feed_disc`, rim at 2/7 of its height, Chiang and
  Goldreich 1997). The red dwarf's face reaches 14,300 K; the rim warms from 3,440 to 4,105 K.

## 4. Drawing (`renderer/src/pair-look.ts`)
- `rocheMesh` brightens heated points. `windGlow` draws a thick disc's photosphere as a soft glow in True.
- `jetLights`/`jetBeams`: each jet is one more "body" on the whole-body log scale (radio, UV), split into 12
  segments, each beamed by the boost table. True shows no jet, because a jet is too faint for the eye.

## Seen (headless WebGL2, rig in project files `sse4/handover-screens/GP6-screens/rig/`)
- Red dwarf by an 8 Sun hole: its facing side is drawn warmed, and in radio two tapering jets leave along the pole
  (64 log-spaced segments each; with 12, the steps between segments showed as boxes).
- The 15 + 10 Sun pair at 0.068 au: the thick disc's wind photosphere (5e10 m) is wider than the orbit, so the whole
  frame is the wind's glow. The giver is drawn over it, not hidden (F-GP6). A 15 Sun giant at 0.25 au gives 1.4e-6 a
  year, and its photosphere is only 2.7e6 m: too small to see.

## Checks
- Browser test `black-hole.e2e.mjs`: X1 is fed by its partner (GP4) at the rate GP6 gives it, 0.59% of its limit, so its
  visible dimming is 1e4 (was 3.2e4 with the old hand-set feed), and in infrared the thin disc carries 0.051% of the light
  (the hot flow outshines it, as the page says). The test checks those words in infrared as it already did in radio.
- New tests: `sse-time` `a_pair_read_now_gives_at_the_rate_its_orbit_or_heat_drives` (red with `giving_now`
  swapped back to the overflow fit: 1.2e-12); `sse-kernel` `feed_jet_tests`; `renderer` `feed-look.test.ts`; GP6
  assertions inside the young-star outflow test.
- Goldens: the core line for the young-star jet nebula moves (its words, its references and the last digits of its
  hydrogen alpha), so the core golden queue applies. Area goldens `exotic`, `pairs`. Reach files for the four new
  blocks; `young_jet` is gone.
- Ledgers shrunk: block copies (thermal timescale in `binary.rs` and `pair.rs`), side doors (built-in light tables
  in `systems.rs` read through one helper).
- Fudge row F-GP6 (the resolved parts of F-GP5 point to it).

## Left (F-GP6)
- `orbit_loss_rates` still calls the `sse_atoms::binary` twins of `gw_decay` and `magnetic_braking` (the stepper's
  path; switching them moves every pair's history). The settings `gw_factor` and `braking_scale` duplicate the
  blocks' own `k`.
- A neutron star with radius 0 in its facts launches like a hole. SS 433's jet is drawn at 0.58 c against 0.26 c
  observed. A heated face is drawn brighter, not bluer. There is no jet in visible light or X-ray, which is honest:
  jets are mostly radio.
- The Black holes view draws no jet. It ray-traces the hole and disc tens of gravitational radii across, while the
  jet's drawing lives on the whole-body scale (parsecs). Drawing the jet's base there needs the jet's launch region
  in its light-path shader: a gap, not a small change.
- Next, as the coordinator listed: the shared contact envelope and the radiation-corrected lobe.
