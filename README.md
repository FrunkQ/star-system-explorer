# Star System Explorer 4

## What SSE4 is built to be

A deterministic, browser-native universe engine in which every object from galactic filament to boulder is resolved
on demand by one budget-conserving collapse mechanism from an addressed, seeded draw; advanced along a single time
axis from Big Bang to heat death; governed by physics held as editable, citable data blocks rather than code;
extended by composable packs; rendered physically at every scale through one lens; and driven through a single
command door shared by people, tests and AI agents.

An RPG and storytelling toolkit first, astrophysics education second.

## Where it is today

Alpha, live at [v4.starsystemx.com](https://v4.starsystemx.com). Star System Explorer 3
([starsystemx.com](https://starsystemx.com)) is still the one for real use; SSE4 imports its systems.

- Built: the deterministic kernel (Rust, compiled to WebAssembly) and its one op table; physics blocks that can be
  read, edited and cited, loaded from built-in packs at startup; composable packs; the True view on WebGPU (WebGL2 on
  phones) beside illustrative 2D and wireframe views; one command door the screens, tests and agents use.
- Part way: the one collapse engine is built but only stars use it so far (haloes, galaxies, systems, belts,
  landforms, caves and rocks still have their own code); the one time axis in seconds is built but many records still
  count in years; about a thousand physics laws are still written in Rust rather than as blocks. Shrink-only ledgers
  in CI keep each old way from growing while it is moved.
- Not yet: the final interface (the screens are working layouts), and waiting on a view to settle from the command
  door.

## Layout

| Path | What |
|---|---|
| `crates/` | Rust kernel (deterministic): `sse-core` substrate, `sse-chronicle`, `sse-flow`, `sse-pack`, `sse-kernel` (message API), `sse-wasm`, `sse-cli` |
| `packages/` | TypeScript: contracts (generated types), kernel client, `ui-contract` (the one client API for GM and player apps), `skins/chart-room`, `chart-grammar` (Svelte parts), `views/*`, `shell` (the GM app) |
| `tests/golden/` | golden hashes that every device must reproduce |
| `tests/harness/` | cross-device hash check page (open in any browser) |
| `docs/adr/` | architecture decision records |
| `handover/` | build handover: design copies and progress log. Temporary; delete when no longer wanted |

## Install and run

Needs Rust (via rustup; the pinned toolchain installs itself), Node 22 or later, and once:

```
cargo install wasm-bindgen-cli --version 0.2.130 --locked
```

Then, from the repo root:

```
npm install
npm run harness        # builds everything and serves http://localhost:8080/
```

To run the GM chart room (fixture system, edits go to the real kernel):

```
npm run shell          # builds the kernel and the shell, serves http://localhost:8081/
```

`scripts/build-shell.sh` alone builds static files into `packages/shell/dist/` for any static host.

The harness page is the cross-device check. It runs the
pinned maths, encoding and draw cases and every kernel API call through a Web
Worker, and says PASS when this browser matches the native results. Open it
on each of your devices.

To deploy it as a static site, run `npm run build` (writes `dist/`; installs Rust
and wasm-bindgen first if the machine lacks them) and publish `dist/` on any
static host. Cloudflare Workers Builds: build command `npm run build`, deploy
command `npx wrangler deploy` (`wrangler.jsonc` serves `dist/` as static assets),
non-production branch command `npx wrangler versions upload`.
Live at https://v4.starsystemx.com (Cloudflare Worker `star-system-explorer`, built from every merge to `main`).
Beta and production split (7 Dec 2026): `main` is the beta channel and a green `v4.x.y` tag moves the `release`
branch (`.github/workflows/release.yml`), which the production Worker `star-system-explorer-production`
(`npx wrangler deploy --env production`) builds. At the cutover V3 moves to legacy.starsystemx.com, production
takes starsystemx.com, beta takes beta.starsystemx.com and v4.starsystemx.com forwards. Each keeps its own
browser storage and player rooms.

## Checks

```
cargo test --workspace                       # unit, property and golden tests
cargo run -p sse-cli --release -- harness    # print the cross-device digests
scripts/check.sh                             # fmt, clippy, all Rust tests
scripts/build-harness.sh && node tests/harness/run-node.mjs
npm test                                     # kernel contract through a Node worker
node tests/harness/run-browsers.mjs          # needs Playwright browsers
npm run ui:check && npm run ui:test          # GM shell: svelte-check, client API, themes, boundary lint
node tests/ui/shell.e2e.mjs                  # GM shell in a browser (after scripts/build-shell.sh)
```

## Licence

Apache-2.0. See `LICENSE` and `NOTICE` (credit to FrunkQ must be kept). One exception: the Traveller pack's data
(`packs/traveller/pack.json`) is free fan work under CC BY-NC 4.0, as Mongoose Publishing's fair use policy asks;
see `packs/traveller/LICENCE.md`.

### Using SSE4 in your videos

Free to use in videos, streams and teaching. Please credit "Made with Star System Explorer, starsystemx.com" in your
end titles or description. This is a request, not a term of the licence.

The Traveller pack is the exception: its data is for non-commercial use only (CC BY-NC 4.0).
