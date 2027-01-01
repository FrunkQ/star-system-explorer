# MG16: planned ground on ringworlds, spun Dyson spheres and Birch planets

Thread "Bring SSE3's megastructures into SSE4", 30 Dec 2026. Alex, 29 Dec: "surely this would just be optimally designed for best
land/water/living/industry (some exetrenal?) area to support maximal diversity and/or efficiencies - parts may look natural for aesthetic
reasons ... ring worlds make sense - dysonshere would just have a livable strip inside and indutrsy up teh sides"; and "agree" to doing the
ground first, with standing on it and weather in 4.1.

## Built

- **Where the ground is.** A ringworld's floor; on a Dyson sphere that is spun (`gravity_g`, new), a strip round its middle, up each side to
  where the air is half as thick; all over a Birch planet, under lamps (`lamps_w_m2`, new). A sphere left still has none.
- **How warm.** Six belts from the middle to the edge, each as warm as its light, what comes up from below and its height make it: blocks
  `sse.built.floor_warmth`, `air_at_height`, `side_reach`, in the flows `built-ground` and `built-strip`. Editable like any other.
- **What is on it.** Shares for sea, city, industry, farms and wild country (`crates/sse-nav/src/ground.rs`), between a plan that feeds the most
  and one that is mostly wild. What grows is the life laws' answer (`sse_life::cover`), its colour the plants' under that star.
- **Who it feeds** from its farms' growth: `sse.built.people_fed`, flow `built-farm`.
- **A map** of one stretch, 1,024 by 128 cells, the shares exact, laid end to end all the way round. Command `built_ground` gives it for one
  that stands or one only tried.
- **On screen.** The map and its figures on a structure's card and beside its sliders (`GroundPlan.svelte`); the same picture on the structure
  in True, cities lit on a ringworld's night side.
- **Frame in True** goes to a ringworld where it is noon (it could arrive in the dark), to a swarm, to a mirror or shade on its lit face, to the strip inside a spun sphere, and
  to an elevator at its foot.

## Checks

`built_ground_tests.rs` (floor warmth by hand, the strip's width as √(2Rh), shares, more food from the farming plan, no life where water boils),
`ground.rs` tests, `built-ground.test.ts`, the ringworld part of `megastructures.e2e.mjs`. True on a real graphics card: not checked.

## Not done, and known

- Fudge rows `MG16-*`: the shares are a choice, air does not carry heat from belt to belt, the map is a drawing, crops are green where they can be.
- No hills, rivers, weather or standing on it: 4.1 (MG14's ground of any shape). Heavy industry on the far face is a figure, not yet drawn.
- Heat alone does not stop growth below boiling: the life laws' cover has no upper limit of its own.

## After the first online run

The ledger of typed constants (`scripts/audit-matter.py`) refused figures typed by hand. The air pressure and the heat to warm air in the ground rules now read the master sheet (`constants/atm`, `mixtures/dry-air`: 1,004 J/kg/K, was 1,005), and `built_forms` is read against the sheet in force, so an edited sheet reaches it. The worked examples of two blocks use other worlds' gravity. Run that audit with the other five before a push.

The block table (`handover/packages/block-contracts.txt`, `cargo test -p sse-physics` with `SSE_BLESS=1`) and the start-point and reach sweeps in sse-kernel each need every new block, flow and op named: run them with a new one.

## Looked at in True (31 Dec 2026)

Every kind framed in True on software drawing (`sse4/handover-screens/MG16-screens/true-*.png` in project files). Mended:

- **Frame on a mirror or a shade showed only black.** The camera worked out where the sheet stands with no star given, so it went to a place off
  the wrong side. It now goes by the star the picture is lit by (`formPlace` in System3D.svelte).
- **A spun Dyson sphere was framed from outside**, all dark. Frame goes inside, to its strip. The sphere is drawn in flat plates, which stand
  millions of km inside the ball they make, so the place is on a plate (`onItsPlates`).
- **A Birch planet let the camera into its clouds.** It stops where the map still bears looking at (`near`).

A Birch planet round the Sun at its first size is bare rock at 2,567 °C; its card says so and names the distance where it would be mild.

## Looked at on a real graphics card (31 Dec 2026)

All five kinds drew with WebGPU on Alex's RTX 4070 (main feb04355c, no page errors, 2.03 GB at most). Faults seen there and mended, looked at
again on software drawing:

- **Triangles over a Birch planet.** Its ground was 1,280 flat plates, and its glow was shaded by which way each one faced. It is one smooth ball now.
- **Its map was smeared into the pole**, and four times too narrow at the equator. The plan is laid in six pieces, one to a side of a cube, that end
  along ragged lines. So the ball no longer shows the card's map place for place, only the same kinds of ground in the same sizes.
- **White clouds over ground at 2,567 °C, and no glow.** No cloud where the sea has boiled away. No star lights that ground, so the picture is set to
  the brighter of its own heat and its lamps (`ownLight`): the hot one glows, a mild one is seen by its lamps.
- **Blocky coasts and ruler-straight ice.** A cell of the plan is bigger than a cove, so from near its edges are broken up by noise, and fade back to
  the plain plan from far off. The spun sphere's strip has cloud over it too.
- **A flat blue wall beside the strip.** Works by the strip, fewer farther up, among fields of collectors: a drawing, not the kernel's plan.
- **Corners on a mirror's rim**: four times as many steps round.

A strip is thousands of stretches long, more than the graphics card's numbers can count finely, so places along it are counted from the eye's own.

## What to build a Birch planet round (Alex, 31 Dec 2026)

Its card named 2.4 AU as the mild distance from the Sun, where people would weigh 0.0001 g. The ground is at 1 g only where the heat from below
is `L g / (4 pi G M)`, so what matters is little light for its mass. The card now says what people would weigh at the mild distance, and to put it
round a black hole, or a neutron star, white dwarf or brown dwarf that has had time to cool. It also says when its pull is so weak that air to
breathe is more than the shell is built to carry, and when its lamps give more light than all the heat from inside could make.
Not done: what share of that heat an engine can turn into light, and taking the lamps' share out of the heat in the ground.

## Inside a spun sphere, and from close (31 Dec 2026)

- **Frame looks along the strip**, low over it, with the star overhead (`from` and `up` in `formMiddle`; the picture is rolled so that `up` is up,
  and Level does the same). It looked straight down at it, and Alex took it for the outside of the sphere.
- The strip's noise is read from the eye's own place along it, so its cloud has no stripes. Its pattern starts again every 1,024 half widths.
- A Birch planet's coasts and all cloud have finer detail from near. Each panel of a mirror or a shade leans a little its own way and catches the star.

## Beside a ringworld's rim wall (31 Dec 2026)

Alex asked whether the ring needed walls. It has them, 1,600 km high, but that is a thousandth of its width and under a pixel from Frame's first view.
- While at a ring, **By the rim wall** goes low beside one and looks along it (`other` in `formMiddle`); **Over the ground** goes back.
- A wall stands square to its star, so no starlight falls on it. It was black. It is lit by the sunlit floor at its foot (`FLOOR` in form-hull.ts,
  about 0.15 of the star's light: half its view is floor, and land, sea and cloud send back about a third), and goes dark with the floor at night.
- One cell of the plan is wider than this view, so country and small lakes in it are made up from noise, faded out from far off. The card's plan does
  not hold them. No air is drawn: 100 km of it would be a sixteenth of the wall's height.

## Seen on Alex's RTX 4070 (1 Jan 2027)

- **Gaps in the rim wall with sky between.** A tile of it turns through a hundred-thousandth of a radian, and WebGPU lets a card's sine be wrong by
  1/2048. `fineSin` in gpu-hull.ts works small angles out itself. Software drawing never showed it, so only a real card can prove it mended.
- **Worlds stopped loading at 7 or 9 of 42.** Not the ringworld: `finer-tiles.ts` times a second world's ground to tell a slow device, but took
  Mercury's far side for the second world and averaged in the first, start-up work and all: 6.1 s against a limit of 6. It now takes the second
  world's time alone.
- **Ruler-straight ice along a spun sphere's strip, and soft coasts on a Birch planet from near.** The wide bends of an edge now outlast the small
  ones with distance, and an edge is a few pixels wide however near the eye.
- **The wall's near end cut off** with a card open: the picture is slid aside for a card, and the hull looked for its pieces only as far out as an
  unslid picture reaches (`farCorner`). Any hull beside an open card could lose its edge.

Looked at again on that card at 8add58c7f: 42 of 42 worlds in 100 s, and no gaps. Its timing came to 5.0 s against the limit of 6, so a slightly
slower PC still stops loading worlds out of view. That is the rule as designed.
