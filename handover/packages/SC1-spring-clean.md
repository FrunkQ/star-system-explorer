# SC1 spring clean: redundant code out (19 Dec 2026)

Thread "Remove redundant old code". Alex 19 Dec 23:05: "Rip out redundant code. We need the space back."

## What was measured first (main `ef837726`)

- Kernel wasm, built as CI builds it: **21,989,158 bytes (20.97 MiB)**.
- Page bundle (`vite build` of the shell): 7.1 MB in 102 files; 916 source files reached.
- Source: Rust 351,698 lines, TypeScript and Svelte 220,154 lines.

How much is dead, checked:

- **Page code**: of 882 source files, 61 are not reached from the two pages, and every one is generated types,
  a barrel, a worker or a tool (the drawing bench). No dead screen code.
- **Rust**: the release build links with LTO, so code nothing calls is not in the kernel. Fourteen `pub fn` (and two
  constants they alone used) had no caller anywhere, tests included; they are deleted. The rest of the audit's 119
  are called from tests and stay (removing a test is Alex's call).
- **The old 2D craft drawings** went in PR 1196 (15 Dec): all 1,242 catalogue craft have a Shipyard model. The 2D
  canvas code that remains draws worlds (the 2D fallback Alex kept on 6 Dec).

## What was done

- **Each type read one way in the kernel** (kernel trim 3): `sse_core::json::from_text` / `from_bytes` parse the text
  into a value once and read the type from that value. 60 places that read a type straight from text now use it, and
  the pack manifest no longer reads its text a second time just to put a line number on a wrong field. Kernel after:
  **21,899,576 bytes (20.89 MiB), 89,582 bytes smaller**. The audit's 1.1 MiB estimate was made before trim 1; only
  about 0.3 MB of types were still read two ways, and the shared text reader stays for the one parse into a value.
- Fourteen uncalled Rust functions: `by_child_kind` (sse-resolve level.rs), `is_stub` (sse-resolve thing.rs),
  `earth_masses` (sse-formation early.rs), `from_water` (sse-life cover.rs), `holds_downloaded` (sse-catalogue
  header.rs), `impact_histories` and `radius_km_of` (sse-surface impacts.rs), `is_open` (sse-light-door),
  `of_stage` (sse-atoms reach.rs), `on_demand_paths` (sse-builtin), `planned_steps` (sse-time epoch.rs), `t_sea_at`
  (sse-climate climate.rs), `wind_for` (sse-climate saltation.rs), `target_photometry` (sse-light photometry.rs).

No golden moved; no test was removed or loosened.

## What could not go yet, and why

- **The old ship generator** (`designShip`, ship styles; Alex 29 Nov: "totally kill the generator"). It still does
  three live jobs: it turns a catalogue ship into parts when the builder opens it (`ShipBuilder.svelte`, through
  `fromLayout`), it draws a lander on the ground that has no saved build (`Surface.svelte`), and it is the whole of
  "Fit it for a world" (heat shield, lift, legs, parachute: `ShipAtWorldView` and `ShipPlans` through
  `fitAbilities`), because shields, lift and legs are not parts a build carries yet (noted in CM14b). It goes when
  those are parts: about 1,000 lines with `ship-design.ts`, `ShipPlans.svelte`, `fromLayout` and the style data.
  Three renderer tests (`compound-layout`, `ship-abilities`, `ship-build`) use it to make their inputs.
- **In flight elsewhere, left alone**: the recipe globe renderer, the journey layers, `galaxy-true.ts`, the CPU sky,
  `sheets` and `glows` (one render engine, UR2b to UR5); the per-level pages (one frame, UF2 to UF5).
- **Kernel size beyond this**: tagged enums read through serde's buffer (trim 4) are about 0.5 MiB in all, and some
  pack formats would change shape; size builds for more crates (trim 6) wait on Alex's "not yet".

## Reproduce

`scripts/build-wasm.sh` (size line); `scripts/check.sh`; the import graph from a `vite build` of
`packages/shell/vite.config.ts` with a plugin collecting `moduleParsed` ids, compared with `git ls-files packages`.
