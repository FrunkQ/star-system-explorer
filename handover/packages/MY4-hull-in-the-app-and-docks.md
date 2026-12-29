# MY4: hulls in the app, and their ports as docks

28 Dec 2026, thread "Build megastructure hulls and ports", on top of the megastructures branch (MG1).

## Done

- `packages/renderer/src/form-hull.ts`: which parts of a form wear a hull (a station's ball, a ring's outside and rims, the
  ground of a shell lived on from outside) and where each stands. Under 6 pixels, in other bands and in Wireframe the plain
  shape stays; in True it takes the hull's mean colour and glow, so nothing jumps as it comes near. Cables, films, swarms,
  mirrors and engines stay as MG1 draws them, and so does a ringworld's floor.
- `gpu.ts` draws the hulls beside the forms, and says a picture is only part done while blocks in view are not worked out.
- Going there: framing a form that has a hull, or pressing its name, brings its host to the centre and stands the camera off
  the hull. A ringworld is come to over its lit side. The camera goes round to 0.4% of its radius off; Fly goes nearer.
- Ports as docks: `form.dress.docks` lists the ports in use, `{id, name, off_m, door_m}`. The kernel (`forms.rs` `Opened`)
  adds each to the form's `docks`, at most 64, each once, none far off the hull; `docks.rs` puts it at `off_m`: away from the
  host, along the way, north. The main port is at the hull's north, where a harbour mouth is cut.
- `FormLook.svelte` on the form's panel: style, Busy, Ports, Lit, Worn, Roll again, Open another port. A roll, a style, a
  new radius or a change of Ports closes the opened ones, since their holes move.

## Traps

- The looks are not in the kernel (`physics: false`): read them with `readShipsFile()`, never `session.settings`.
- `visitedForm` places the camera, so nothing it reads may read the camera: `formShown` with `eye` null.
- A full count of blocks is not `short`: it was, and the picture never settled.

## Checked

- `hull.test.ts` 13, `sse-nav` 165 and 17, `forms_tests` 22, svelte-check clean, clippy clean.
- `tests/ui/megastructures.e2e.mjs`: opens ports on a station and reads them back as docks, then goes to its hull in True.
- Pictures: project files `sse4/handover-screens/MY4-screens/`. All on software WebGL2.

- Golden `areas/megastructures.jsonl` moved on purpose, one answer by one field: a station's main port now says it is at the
  hull's north (`off_m`), where its harbour mouth is cut, instead of at the station's middle. No other area moved. The core
  golden was not touched.

## Left

- The faster hull's time on a real card (the slow one's is in the MY0 to MY2 log), and True looked at on WebGPU in the app.
- Nothing stops a ship wider than a door from docking there; the panel says what fits.
- Ports on rings and shells cannot be opened yet; they have MG1's main port.
