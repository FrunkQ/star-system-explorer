# GH4b: streams and shells that last

Built 24 Dec 2026, thread "Make star streams last". Kernel only; the core golden moves. The picture is the render
engine's (GE3b). It replaces the shapes half of `GH4.md`; where halo stars were born and what a star cell draws are as GH4 left them.

## The fault
Of 110 galaxies above 10⁹ M☉, none had 10⁶ M☉ in streams or shells. Four causes, all in how lost stars were laid out:
- A strand's spread came from the satellite's whole mass, which is about the host's inside a small orbit. So nearly every
  satellite came out as broad as could be. The mass that counts is what is inside the outermost stars it still holds.
- Everything counted as mixed after a single wrap.
- Every star followed the satellite's last orbit, after it had sunk, whenever it had really left.
- One time stood for all the losses.

## The rule
Stars leave in batches (`infall::Leaving`: each twentieth of the stars, or a quarter of a Gyr; coming apart is a batch
of its own). Each batch keeps the orbit it was let go on (`infall::Coast`, no drag). One rule lays out every batch, in
six blocks:

| Block | Gives | After |
|---|---|---|
| `sse.galaxy.tidal_scale` | how far stars stray, (m/M)^(1/3), at most 1 | Johnston 1998; Johnston et al. 2001 |
| `sse.galaxy.debris_orbit_scale` | a star's own orbit, larger and slower or smaller and faster | Johnston 1998; Hendel and Johnston 2015 |
| `sse.galaxy.debris_energy_share` | how many stars at each energy: two tails, or even for a body torn apart | Johnston 1998; Evans and Kochanek 1989 |
| `sse.galaxy.stream_width` | width, and how it grows | Johnston et al. 2001; Helmi and White 1999 |
| `sse.galaxy.stream_depth` | how sharp the turning edges are on a plunging orbit | Hernquist and Quinn 1988; Hendel and Johnston 2015 |
| `sse.galaxy.stream_crossings` | strands through any one place, and the share still told apart | Helmi and White 1999; Donlon et al. 2020 |

A round orbit gives a stream. A plunging one turns back at a different distance on each lap, which is nested shells. The
code asks only for the name. What has mixed goes to a smooth cloud between the orbit's nearest and farthest distances.
At any time the stars held, on strands and in the cloud add up to what the satellite brought.

## What a picture can read
`scene_node` with `detail: 1`:
- `remains`: one part for each kind of shape. A blob row gains its strand (−1 for the cloud) and its place along it (−2 the
  leading end, 0 beside the satellite, 2 the trailing end). Rows are in order and each blob is stretched towards the next.
- A shell part's `shells`: direction, distance, thickness, opening angle and stars of each turning edge.
- `satellite`: `velocity_kms` and `stars_kept`.

`paths_from_s` and `paths_to_s` add `paths`, whatever the detail: each satellite's times, places and stars kept, when it
fell in, and whether it survives, merged or was torn apart. Paths end at today.

## Measured
278 galaxies above 10⁹ M☉ in four universes (seeds gz, a1, b2, g3), today:

| | Galaxies |
|---|---|
| Over 10⁶ M☉ on streams or shells | 73 (26%); none of 110 before |
| Over 10⁷, over 10⁸ | 29 (10%), 11 (4%) |
| Over a thousandth of the galaxy's own stars | 26 (9%) |
| Shells alone over 10⁶ M☉ | 9 (3%) |
| Most on strands | 3.5 × 10⁹ M☉, 8% of its galaxy (seed a1) |

Deep surveys see tidal features in about 12 to 18% of nearby galaxies (Atkinson et al. 2013; the STRRINGS survey), which
is a scoreboard, not a target: nothing here was set to meet it. Shells are rarer than the 18% of massive galaxies in
Illustris (Pop et al. 2018), because few satellites here fall in on orbits that plunge inside a tenth of their reach.

Reading `scene_node` with all paths gives about 0.5 MB for the home galaxy.

## What is off
- Fudge F49, rewritten: the host is frozen when a batch leaves, laps repeat, the tails are alike, and ten strands count as mixed.
- Streams stay in their orbit's plane. No precession in a flattened host, no gaps from passing clumps.
- Paths into the future need the fed galaxy run forward (TP10).

## Tests
`gh4b_tests.rs`: satellites leave streams and shells; stars are neither made nor lost at sixty times; a thin stream
outlives a thick one; a plunging orbit leaves shells that multiply, a round one none; a strand moves smoothly at two
million years a frame. `galaxy_light_tests.rs`: rows run in order, a path ends where the scene has its satellite.
With every strand counted as mixed at once, as before, four of the five in `gh4b_tests.rs` go red (the fifth, the budget,
holds either way).

## Fixed on the way
A photograph keeps to its 6 s when the graphics layer is busy (`stage/stills.ts`). CI's phone photograph made 6 frames in
7.9 s: its time ran from when the shared off-screen layer was free, not from the ask, so a wait for another still or for the
layer to open came on top. With that layer held up 3 s for each still, the old page made 14 frames in 20.3 s and the new one
stops after its first.
