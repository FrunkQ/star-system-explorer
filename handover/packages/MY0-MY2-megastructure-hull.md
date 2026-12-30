# MY0, MY1, MY2: a megastructure's hull, from the whole to its ports

Thread "Build megastructure hulls and ports", 28 Dec 2026. Design: `handover/design/SSE4-megastructure-shipyard-design.md`.
Alex, 27 Dec: "use the same shipyard - but at scale - offers microdetail"; "they will need ports everywhere"; 23:53 "the antenna
sunk ... less like a football design!"; 28 Dec 00:04 "lights?"; 00:12 all the other megastructures come before a pull request.

## Done

- `hull-dress.ts`: the look's record (`sse.dress/1`, read strictly, carried in `form.dress`), the pack's tables of districts and
  styles, and `farLook`, a hull's mean colour and glow while it is a speck.
- `hull-sheets.ts` (MY0): ball, cylinder, band, torus, disc, and shell (all or part of a ball's skin) as sheets, each a line or arc
  turned about an axis. A sunk dish, a harbour mouth and trenches are sheets about their own axes; the hull is cut away over them.
  `bare` sheets (mirror, foil, collector) carry plates and nothing that stands on them.
- `hull-rule.ts`, `hull-ops.ts` (MY1, MY2): one layout rule run by the processor and the card: plots of about 3 km, cut unevenly
  nine times, each piece raised, left plain, or a port.
- `hull-tiles.ts`: which tiles, and which blocks are wide enough to be shapes. Nothing is listed or stored; a port's name is its key.
- `gpu-hull.ts`: two programs, no pictures. Plates are `plating.ts`, unchanged. A port shows the hall behind it.
- `scripts/trailer/hull.mjs`: a hull drawn alone, with no app or kernel; `--gpu` for a real card, `--time` to time it.

| SSE3's shape | What it uses here |
|---|---|
| Battle station | `ball` |
| Ringworld, orbital ring | `band` |
| Dyson sphere (part built or whole), Birch planet | `shell`, `round_deg` for the part built |
| Shkadov mirror | `shell` with `from_deg`, `bare` |
| Soletta, sunshade | `disc`, `bare` |
| Swarm, energy collector, Caplan engine's collectors | not a hull: many small things, drawn by the record's own thread |
| Space elevator | the tether is a line; its end stations may be dressed |

## Traps

- A sheet's `side` says which way is out; test "a trench's walls look into it" holds the ones that were wrong.
- A thin shell's two faces are nearer than depth can tell apart: the skin throws away any face seen from behind.
- Values taken from a cell that is set later must be held first (`hold`), or the card reads the new one.
- `smoothstep` with its edges the wrong way round is undefined on the card: use `ramp`.
- `round_star` lights a structure from its own middle.
- Changing a hash, a cut or `PLOT_M` moves every port's name.

## Left

- See "Timed, and made faster" below: the faster hull's own time on a real card.
- Joined to the app in MY4 (`MY4-hull-in-the-app-and-docks.md`).

## Timed, and made faster (28 and 29 Dec 2026)

The RTX 4070 drew 65b73d2f2 on WebGPU at 3840 x 2160 in, ms: whole 19.5, dish 26.1, near30 42.3, near3 77.8, near220 33.4,
trench 33.3, nightnear 17.8, port 48, portnight 23.1, near900 41.6. The aim is about 21 (one and a half times a ship's hull).

What was done, and the same views before and after on software here (1280 x 720, `--full --time 1`, ms; good for comparing only):

| | near3 | near220 | port | near900 | portnight | trench | dish |
|---|---|---|---|---|---|---|---|
| before | 2975 | 1250 | 1680 | 1389 | 752 | 1306 | 1140 |
| after | 694 | 871 | 468 | 644 | 395 | 886 | 892 |

- Depth first: blocks stand on blocks, so each pixel was worked out several times over. A plain depth pass goes before.
- A shadow's ray goes from piece to piece (`standFn`) and not by fixed steps: fewer looks, none passed over, straight edges.
- Faces seen from behind are folded away in the vertex step. They were as deep as the face in front along a shared edge, and
  came through it as dashed black lines. A block's own pixels are held to the block for the same reason.
- A smooth sheet (a dish) has no machinery or fittings: that was the speckle.
- Over the count of blocks, the smallest in view everywhere are left to the paint. Before, whichever came last were dropped.

On the RTX 4070 at 1920 x 1080 (24e9b96c9, WebGPU), ms: whole 5.0, dish 6.1, near30 9.3, near3 8.0, near220 7.3, night 4.9, trench
7.1, nightnear 4.1, mouth 8.1, port 4.1, portnight 4.0, near900 6.8, the rest 3.8 to 4.0. The aim is about 5.5: the close views are
over it, all are under 10. 4K is still to come.

Its pictures still showed three faults, mended after that:

- Dashed black lines round raised panels: four pixels share one slope, so a jump between two pieces was read as a steep slope in
  every other pixel. No slope is taken where the four stand on two pieces, and a high step leans less, not more.
- A dotted light line on a port's sill: a strip of bare hull 0.1 m wide between the door and its stripes.
- Bright dashes on a shell's edge: the skirts under the inside's tiles were deeper than the shell is thick, and came out of it.
