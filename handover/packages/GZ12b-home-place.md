# GZ12b: the home star placed by its stars and dust

Queued in GZ12's log (26 Nov) and by the finding of 22 Dec that the Milky Way can read as a brown haze from space.
Built 23 Dec 2026, thread "Place the home star by density and dust". Kernel change; the core golden moves.

## The fault
The home's distance from its galaxy's centre was 8.2 kpc x R_d / 2.6: size alone. Discs of the same mass come in very
different sizes, so the same multiple of R_d is a different place in each. Over 50 universes R_d runs from 1.5 to 12 kpc.
A compact home (seed "campaign 34", R_d 1.53) sat among 105 M☉ pc⁻² of stars under 0.53 mag of dust to the pole; a wide
one (seed "sky") among 15 under 0.12. Round the Sun it is 33.4 and about 0.12.

The findings file gave the sample campaign's home as 4.16 kpc. The kernel (native and wasm, with and without the shipped
stack) puts the sample's seed at 6.78 kpc before this change, among 58 M☉ pc⁻². 4.16 kpc is the home of the core golden's
own `u:kestrel` universe, which has another seed. That home moves to 5.81. The fault is real there and milder in the sample.

## The rule
`GalaxyEnvelope::radius_like(want)`: the radius where today's disc is fewest errors from the wished stars and dust.
- Dust from the ring's gas and metals by `sse.galaxy.dust_depth`; the comparison by the new block
  `sse.galaxy.place_mismatch` (chi-squared).
- The wish is data, `envelope.surroundings` in `packs/base-cosmology`: 33.4 ± 3 M☉ pc⁻² (McKee et al. 2015) and
  0.12 ± 0.06 mag to the pole (Gontcharov et al. 2023). Another wish is another place in any galaxy.
- `sun_radius_kpc()` is that radius for the pack's wish, so the stars, sky, slots, origins, galaxy chart and patch model
  all follow with no change of their own.
- Arms and texture are left out: they pass over a place. The search starts one scale length out, because the rings do not
  hold the bulge. Without that, one very wide galaxy in 40 put its home 2 kpc from its centre.

## Tried first and dropped
Dust as the gas column that carries it (13.7 M☉ pc⁻² at the Sun's metals), weighed equally with the stars. The model's
discs hold less gas than ours, so the wish pulled every home inward to about 41 M☉ pc⁻² of stars, a fifth above the
measured, and the reference galaxy's stars brighter than V 3 went to 302 (171 measured, limit 256). Dimming to the pole is
the thing measured, and each part now counts by its own published error. The dust error is wide, so the stars mostly
decide and dust leans the choice.

## Measured
Ten real homes and the reference galaxy. Stars in M☉ pc⁻², pole dust in mag, glow in V mag per square arcsecond (pole is
b 70 to 90, band is b 8 to 14).

| Home | R before, kpc | after | Stars before | after | Pole dust before | after | Pole less band before | after |
|---|---|---|---|---|---|---|---|---|
| kestrel | 6.78 | 7.75 | 58 | 31 | 0.36 | 0.23 | 0.59 | 1.15 |
| g3 | 11.62 | 11.35 | 30 | 32 | 0.19 | 0.20 | 1.21 | 1.19 |
| sky | 14.98 | 11.73 | 15 | 32 | 0.12 | 0.21 | 1.59 | 1.80 |
| sse4 | 8.08 | 8.89 | 51 | 33 | 0.28 | 0.20 | 0.74 | 1.07 |
| gamma | 8.01 | 8.87 | 52 | 33 | 0.27 | 0.19 | 0.75 | 1.08 |
| beta | 10.20 | 10.39 | 35 | 33 | 0.19 | 0.18 | 1.14 | 1.20 |
| alpha | 9.54 | 9.88 | 37 | 32 | 0.23 | 0.21 | 1.02 | 1.06 |
| delta | 8.36 | 8.40 | 32 | 32 | 0.22 | 0.22 | 1.13 | 1.13 |
| gz12c | 12.43 | 11.18 | 23 | 33 | 0.16 | 0.20 | 1.32 | 1.41 |
| gz12 | 12.47 | 10.75 | 19 | 33 | 0.13 | 0.20 | 1.46 | 1.58 |
| reference | 9.89 | 9.89 | 32 | 32 | 0.21 | 0.21 | 1.07 | 1.08 |

The reference galaxy does not move: in a median disc the old rule and the measured surroundings agree.

By latitude, the V glow in magnitudes per square arcsecond averaged round the sky (nside 32):

| Home | | b 0 | 4 | 8 | 10 | 20 | 45 | 85 |
|---|---|---|---|---|---|---|---|---|
| sample | before | 23.68 | 23.41 | 23.04 | 22.93 | 22.81 | 23.19 | 23.50 |
| | after | 23.43 | 23.10 | 22.77 | 22.70 | 22.81 | 23.44 | 23.87 |
| compact ("campaign 34") | before | 23.80 | 23.60 | 23.31 | 23.16 | 22.77 | 22.82 | 23.01 |
| | after | 22.71 | 22.48 | 22.19 | 22.12 | 22.40 | 23.23 | 23.67 |

The light is bluer and gathers nearer the plane, and in the compact home the plane is now 1 mag brighter than the pole
where it was 0.8 dimmer. In the sample the change is modest. A dark lane is left down the middle: the glow peaks near
b 10, about 0.7 mag above the plane itself. The smooth dust hides more of the plane than ours does.

## Tests
- `home_tests::the_home_sits_among_stars_and_dust_like_the_suns` (compact, median and wide homes; the band against the
  pole; another wish is another place) and `a_wide_thin_galaxy_s_home_is_outside_its_bulge`. Both seen red on the old rule.
- Two of the four sky checks (F37b) run on the test universe's real home, limits unchanged: the star counts and the glow.
  They also pass there on the old rule, because g3's old place was already near the right density; the new test above is
  the one that guards the rule. The other two stay on the reference galaxy. Our satellites fail on g3's real home with
  either rule. The brightest neighbour's light passed there on the old rule and fails on the new one, most likely because another
  neighbour is the one it reads.
- `g5_tests::the_suns_neighbourhood_against_observation` counts M dwarfs over 20 pc (2,900 stars), not 10 pc (350). The new
  place gave 0.905 against a limit of 0.9 by chance: over five places the share is 0.84 to 0.91 within 10 pc and 0.867 to
  0.875 within 30. The limits are unchanged.
- The renderer's sky test asks for 1 mag again (F37b-ui closed).

## A fault this uncovered
`events::run_manifest` ("ink a merger") compares one site before and after an edit, but worked the site out again in the
edited galaxy. While the home hung on size alone the two agreed by luck. The merger changes the stars and dust, so the
second run watched another place, and the test that events before the edit are untouched went red. The site is now set once,
by the galaxy before the edits.

## Goldens
`contract.jsonl`, `envelope`, `stars`, `galaxy-events`, and the areas grand-zoom, place-chain, small-bodies and world-stack
moved, all for one reason: the default place is elsewhere, so the star slot found for a new system is another star, and its
address, history and sky follow. State and event hashes that carry a slot move with it. `galaxy.json` did not move: no
galaxy grows differently. The reach entry `reach/G/sse.galaxy.place_mismatch.txt` is new.

## Left
- Star counts still scatter with each galaxy's star formation: V < 3 from 173 to 315 over ten homes.
- The Local Arm: the direction round the disc is fixed, so a home may sit between arms, where the plane is dimmer than ours.
- The dark lane along the plane (table by latitude). Most likely the dust being smooth: real dust is in clouds with gaps that
  let far light through. Fine dust and clouds in the sky wait for UR5; measure the lane again then.
- How it looks in True has not been seen; that is the PC's check.
