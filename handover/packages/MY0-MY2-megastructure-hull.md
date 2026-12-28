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

- Its time on a real card, and True on WebGPU: queued for the PC. Drawn so far only by the WebGL2 path on software.
- Joining `gpu.ts` and the records, once "Bring SSE3's megastructures into SSE4" pushes its branch.
- Ports as docking places (MY4), Shipyard tab (MY5).
