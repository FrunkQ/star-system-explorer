# UR3: one node store, one want list, and a galaxy's dust (one render engine design, track UR)

Design `design/SSE4-one-render-engine-design.md` sections 5 and 8. Alex, 22 Dec 2026, on the order after UR2: "push on
in that order"; and he asked whether a galaxy shows "dust clouds as darker blobs" and star-forming regions "as bright
areas", as the NASA and ESA fly-ins do. The dust is here; stars passing on the way in are UR5.

## One node store (`ui-contract/src/node-store.ts`)

- Everything the levels from the cosmic web down to a galaxy draw from is kept once for the page, on the one screen
  store (KR2c) and in the one picture budget, oldest dropped first: web slices, cubes and their galaxies, halo cells,
  home, galaxy charts, their light nodes, star cells, place chains, the galaxies nearby.
- The session files them itself (`#node`), so a view asks as it always did. Each is filed under what was asked and
  the stamp of the state it rests on: the web on the packs alone; cells on the sky; home, charts and light on the sky
  and the system; place chains on the clock too; the galaxies nearby on the state's hash. "Make this home" reads our
  galaxy again. (The Grand Zoom's own caches never did: a second journey flew to the old home.)
- A person's ask never waits for one read ahead of need that has not begun; the read ahead then takes its answer. An
  urgent run's ask may pass a write still queued, so its answer is not filed.
- Private caches deleted: JourneyWeb, JourneyGalaxy, Nearby (the sky read by state hash), FoamMap (three).
- New session read `nearby({light})`: the galaxies nearby, read and parsed once.
- **Not here:** GPU buffers. Every stage still opens its own device, so a buffer cannot be shared between levels until
  the one stage (UR4); they stay with each stage's light clouds (`gpu-light-cloud.ts`) until then. Galaxies in the web
  and the cells are still drawn by quick rules: their kernel rows are UR4.

## One want list (`ui-contract/src/want-list.ts`)

`ground-wants.ts` made general: notes with a priority (size on screen), stale after 1.5 s or held until let go, and one
loader that takes the most wanted first, one read at a time, and never reads what was let go. The ground's notes stand
on it (their own tile reader moves with the ground, UR7); Galaxies nearby asks for its biggest neighbours' faces by it.

## The galaxy's dust

- Kernel: the galaxy `scene_node` gains `dust`: how much of each screen channel (and infrared and ultraviolet) a depth
  in V takes, by the same law the rings are dimmed by (Cardelli et al. 1989). Blue goes first.
- Renderer (`galaxy-light.ts`): each ring's whole dust becomes dark clouds, in a lane inside each arm (Roberts 1969) and
  in strands between the arms (La Vigne et al. 2006), in a layer thinner than the old stars (Xilouris et al. 1999). The
  shapes move dust and never make it. The rings' light came already dimmed by even dust, so it is lifted by what the
  clouds take back on average: the disc's light seen face on stays the kernel's.
- GPU (`gpu-light-cloud.ts`): the first absorbing emitters. The light is drawn in ten layers from back to front with a
  layer of dust between each two (with four, a galaxy edge on kept a bright strip along its middle on the PC), each emitter shared smoothly between the layers it lies between, so nothing is
  sorted and nothing jumps as the camera turns. A light cloud without dust draws as it did.
- Shapes are a stand-in: fudge row "True galaxy shapes".

## The dark matter part (for the lens in UR4)

`scene_node` gains `dark` as `design/SSE4-dark-matter-lens-design.md` asks: the whole, the share in satellites, the
smooth halo's profile, each lit satellite's own dark mass, and the satellites with no stars (`dark_satellite`).

## Checks

- Kernel: `galaxy_light_tests.rs` `the_dark_part_adds_up_and_dust_reddens` (the profile adds up to the whole; blue
  dimmed more than red). Area golden `scene` moved on purpose (epoch `2026-12-22-galaxy-dark-and-dust.md`); core golden
  unmoved.
- `node-store.test.ts`, `want-list.test.ts`; `galaxy-light.test.ts`: the clouds hold exactly the rings' dust, the
  lifted light less what they take is the kernel's within 2%, a lane inside each arm at least twice as deep as the
  crest's other side, the order runs against every line of sight. Seen to fail with the lanes, the lift or the
  sharing taken out.

## Seen on the PC (RTX 4070, 22 Dec 2026), and left

Whole galaxy 16.7 ms a frame while turning (the display's limit), measured with four layers. From above and tilted the
lanes and clouds read well; infrared clears most of the dust. Pictures: project files on the PC,
`sse4/handover-screens/UR3-screens/pc/`.

- Close in, the disc is a dim blur: there is no detail under the clouds' own size and the camera lets it go dark. Stars
  as the tree's depths (UR5) and light and dust by cell from the kernel are what fill it.
- Star-forming regions read as brighter, slightly lilac arms, not as separate bright knots.
- The group's central galaxy (elliptical) and the dwarf (irregular) are drawn with spiral arms, because the chart gives
  every galaxy arms. Not touched here.
- Edge on, the disc's ends step where the outer rings end.
