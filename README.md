# Star System Explorer 4

**No noise. Just physics.**

A universe you can zoom through, from the cosmic web down to the ground under your feet, where every level is
worked out from the one above it. Nothing is painted on. It runs in a browser, it is free, and it is open source.

Built for world building and role playing first. You will pick up a fair bit of astrophysics on the way.

Alpha, live at [v4.starsystemx.com](https://v4.starsystemx.com). For real use today, take Star System Explorer 3
at [starsystemx.com](https://starsystemx.com); SSE4 imports its systems.

## How does it build a galaxy?

### It starts with dark matter

![A slice of the cosmic web 100 megaparsecs across: dark matter in blue, gas in pink](docs/readme/01-cosmic-web.jpg)

The cosmic web is a map of where dark matter gathers and pulls ordinary matter in. Until you look closely,
everything inside it is a set of odds: random, but the same every time for the same universe.

### Select a region and the odds become real things

![Ten galaxies grown by SSE4, from spirals to ellipticals](docs/readme/02-galaxies.jpg)

Matter is drawn from the space around it, and galaxies form and feed from that budget. Each of these ten grew
from its own history. None was drawn by hand. Some still carry the marks of collisions: rings, torn dwarf
galaxies, streams of stars, and long tails with new small galaxies forming in them.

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

A giant takes its colour from its own gases. A small moon is lumpy and cratered because of what hit it. Air and seas
are followed gas by gas from a world's birth, so you can ask what it was like long ago, or what is left once its star
has died.

### Then the ground under your feet

![A drop ship down on the wall of a crater on Mars](docs/readme/06-ground.jpg)

![Dawn over high mountains on a world with real measured heights](docs/readme/07-everest-dawn.jpg)

Land anywhere and stand at human height, in that place's own weather and with its own plants if anything grows there.
Every level is paid for by the one above.

## All of that physics is yours to change

![A physics flow in the app: blocks for a star's brightness and size, with the paper each comes from](docs/readme/08-physics-flow.jpg)

Every number can answer "why?". The physics is held as blocks you can read, with the paper each one comes
from, and you can change a block or add your own and watch the result reach everything below it. You can also
see what starts each chain of blocks, and start one of your own when a value passes a mark you set.

Every paper, dataset and piece of code it rests on is credited on the
[acknowledgements page](https://v4.starsystemx.com/acknowledgements.html), rebuilt with every build.

## A galaxy is no use unless you can get around it

![The shipyard: a ship being put together from parts, with a spinning crew wheel](docs/readme/09-shipyard.jpg)

Design ships in the shipyard from parts, and fly them between worlds on courses worked out from the real positions of
the planets. Take off, dock, land, hop between bases, or drive.

![A Saturn V takes off, climbs out of the air and drops its first stage](docs/readme/11-takeoff.jpg)

The climb is worked out from the rocket's own numbers.

## Build somewhere to go

![Storage tanks at a refinery on the Moon, at dusk](docs/readme/10-moon-refinery.jpg)

Say what a base is for and SSE4 lays it out for that site: rooms, power, tanks, landing pads and mines. Go bigger with
stations, ringworlds and engines that push a star.

![A mission plan: how many launches it takes to put the first twelve people on Mars](docs/readme/12-mission-plan.jpg)

Or find out what it would take. Mission plans count every flight and every tanker. Change the figures, and they are
counted again.

## Then play in it

Share a campaign with your players, give each of them their own view, and run your game in a universe that has
a real history behind it. One setting gives every old-style screen its look: green and red, amber and ice blue, seven
more pairs or any single colour, on a tube or a vector display. Packs add real places, rules and craft, and each can carry pages that explain it. The store
for packs and campaigns is [Explorers](https://explorers.starsystemx.com).

You can keep the whole app on your device, and packs from Explorers with it, then turn your connection off and carry on.
**This device** in the More menu does it, and lists everything the app ever asks of anyone else, and when.

Three helpers are there if you want them, using your own AI key, which goes only to the AI provider you chose: Orac works on
the physics, Minerva writes, and Tars answers questions.

## Where it is today

This is an alpha. All of the above works now, and any of it may still change.

**Still to come:**

- One unbroken picture from the web to the ground. Today the zoom changes view on the way.
- The engine that makes galaxies, stars and landforms making planetary systems and belts too.
- The last of the physics moved into blocks. There are 864 formula blocks today, and about 540 Rust functions, many of
  them small, that still do physics outside one.
- Volcanoes over time, and life's own gases, in the account of a world's air.
- The final interface. Today's screens are working layouts.

## How it is put together

Everything runs in the browser. A universe is three stored things: a **seed**, a **stack of packs** (the physics and
data) and a **chronicle** (every edit and event, in order). The kernel works out the rest when it is asked, in a Web
Worker. The screens ask through one session, and the renderer only draws what comes back. In shared play the GM's browser
is the only writer, and each player's browser is sent a copy of its own that holds only what that player has been told. The
server hands out files and introduces players to each other. It keeps no campaigns.

| Path | What |
|---|---|
| `crates/` | The kernel, 49 crates. `sse-core` is the base (encoding, hashes, pinned maths, addresses, keyed draws); `sse-pack`, `sse-formula`, `sse-flow` and `sse-physics` turn packs into running physics; one crate per science (`sse-cosmos`, `sse-formation`, `sse-surface`, `sse-climate`, `sse-nav` and so on); `sse-kernel` is the message API; `sse-wasm` and `sse-cli` are the ways in (`sse-harness-wasm` is the device check's own) |
| `packs/`, `store-packs/` | Physics, data and game packs: the ones that ship with the app, and the ones for the store |
| `packages/` | TypeScript and Svelte: `contracts` (types generated from Rust), `kernel-client`, `ui-contract` (the one session for GM and player screens), `renderer` (the only package that uses three.js), `views/*`, `chart-grammar`, `skins`, `sound`, `agents`, `shell` (the app) |
| `worker/` | The Cloudflare Worker |
| `tests/` | `golden/` (answers every device must reproduce), `contract/`, `ui/` (browser tests), `harness/` (cross-device check page) |
| `docs/` | [Decision records](docs/adr/), the [determinism promise](docs/determinism.md), the [citations](docs/citations.md) and the [register of simplifications](docs/fudges.md) |
| `handover/` | The working record for whoever builds next: start at [`START-HERE.md`](handover/START-HERE.md) |

## Install and run

Needs Rust (through rustup; the pinned toolchain installs itself), Node 22 or later, and once:

```
cargo install wasm-bindgen-cli --version 0.2.130 --locked
npm install
```

Then, from the repo root:

```
npm run shell          # builds the kernel and the app, serves http://localhost:8081/
npm run harness        # builds the cross-device check page, serves http://localhost:8080/
```

The check page runs the pinned maths, encoding and draw cases and every kernel call, and says PASS when this browser
matches the native results. Open it on each of your devices.

`scripts/build-shell.sh` builds the app alone into `packages/shell/dist/`. `npm run build` builds the whole site into
`dist/`, installing Rust and wasm-bindgen first if the machine lacks them. Either folder can go on any static host, but
shared play through a room needs the Worker (`npx wrangler deploy`). How the live site and releases are deployed is in
[`handover/START-HERE.md`](handover/START-HERE.md#deployment).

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
end titles or description. This is a request, not a term of the licence. The Traveller pack's data stays non-commercial.
