# Star System Explorer 4

**No noise. Just physics.**

A universe you can zoom through, from the cosmic web down to the ground under your feet, where every level is
worked out from the one above it. Nothing is painted on. It runs in a browser, it is free, and it is open source.

Built for world building and role playing first. You will pick up a fair bit of astrophysics on the way.

Alpha, live at [v4.starsystemx.com](https://v4.starsystemx.com).

## How does it build a galaxy?

### It starts with dark matter

![A slice of the cosmic web 100 megaparsecs across: dark matter in blue, gas in pink](docs/readme/01-cosmic-web.jpg)

The cosmic web is a map of where dark matter gathers and pulls ordinary matter in. Until you look closely,
everything inside it is a set of odds: random, but the same every time for the same universe.

### Select a region and the odds become real things

![Ten galaxies grown by SSE4, from spirals to ellipticals](docs/readme/02-galaxies.jpg)

Matter is drawn from the space around it, and galaxies form and feed from that budget. Each of these ten grew
from its own history. None was drawn by hand.

### Select a galaxy and the same thing happens one level down

![One galaxy from far off, closer, and inside its dust and star clouds](docs/readme/03-galaxy-fly-in.jpg)

Arms, dust lanes and star-forming clouds come from the galaxy's own gas and its past. Fly in and they stay
there around you.

### Then stars and their systems

![The Solar System in the True view, with its belts](docs/readme/04-system.jpg)

A system forms from the local mix of gas and metals. This one is the Solar System as measured, loaded from a
pack. Make up your own and it is built the same way.

### Then worlds

![A blue ice giant, and a small cratered moon](docs/readme/05-worlds.jpg)

A giant takes its colour from its own gases. A small moon is lumpy and cratered because of what hit it.

### Then the ground under your feet

![Standing on Mars beside a lander](docs/readme/06-ground.jpg)

![Dawn over high mountains on a world with real measured heights](docs/readme/07-everest-dawn.jpg)

Land anywhere and stand at human height. Every level is paid for by the one above.

## All of that physics is yours to change

![A physics flow in the app: blocks for a star's brightness and size, with the paper each comes from](docs/readme/08-physics-flow.jpg)

Every number can answer "why?". The physics is held as blocks you can read, with the paper each one comes
from, and you can change a block or add your own and watch the result reach everything below it.

## A galaxy is no use unless you can get around it

![The shipyard: a ship being put together from parts](docs/readme/09-shipyard.jpg)

Design ships in the shipyard from parts, and fly them between worlds on courses worked out from the real
positions of the planets.

## Then play in it

Share a campaign with your players, give each of them their own view, and run your game in a universe that has
a real history behind it. Packs add real places, rules and craft. Star System Explorer 3 systems can be
imported.

## Where it is today

Alpha, live at [v4.starsystemx.com](https://v4.starsystemx.com). Star System Explorer 3
([starsystemx.com](https://starsystemx.com)) is still the one for real use; SSE4 imports its systems.

- Built: the deterministic kernel (Rust, compiled to WebAssembly) and its one op table; physics blocks that can be
  read, edited and cited, loaded from built-in packs at startup; composable packs; the True view on WebGPU (WebGL2 on
  phones) beside illustrative 2D and wireframe views; one command door the screens, tests and agents use.
- Part way: the one collapse engine is built but only stars use it so far (haloes, galaxies, systems, belts,
  landforms, caves and rocks still have their own code); the one time axis in seconds is built but many records still
  count in years; over 400 physics blocks exist as editable formulas, and the ledger `handover/packages/rust-laws.txt` lists about 950 Rust functions (many of them small helper sums, so not 950 blocks to write) whose physics still runs outside a block and is being moved in area by area. Shrink-only ledgers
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
