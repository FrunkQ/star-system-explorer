# Slow work to simplify or move to shaders

6 December 2026. Thread "Find slow work to simplify or move to shaders". Read against main `e1517770`. Suggestions only: no code was changed and there is no pull request.

## How this was measured

- The app was built in a cloud container and a script toured every screen (front page, Sol in Schematic, Wireframe and True, a world's Body screen, Land on Mars, Play for two minutes, Compare, Voyages, the sky, the galaxy web). Every request to the kernel was recorded: 1,191 calls.
- Those calls were replayed on the same wasm in Node under a profiler with function names. That gives 197 s of kernel time and about 750 MB of JSON for one tour. These are **measured**, on a 4-core cloud machine. Alex's PC is roughly 2 to 3 times faster per core, so read ratios rather than seconds.
- Main-thread numbers come from headless Chromium on a software GPU. JavaScript times are sound. Anything inside the GPU driver is not, and is marked "check on the PC".
- "Estimated" means worked out from counts and per-call costs, not run.
- Tools, the request log and the profiles are in `sse4/perf-probe/2026-12-06/`. File and line detail for each area is there in `findings-by-area.md`.

## The short answer

Very little of the waiting is physics. Of 197 s of kernel time, roughly 13% is real maths. The rest is the same seven habits, repeated in every area:

1. Settings and tables rebuilt from pack JSON on every ask.
2. SHA-256 used as a noise function (one hash per random number).
3. Physics blocks run through an interpreter with name lookups, once per cell.
4. Numerical integrals where a closed form or a small table exists.
5. Nothing kept between asks, so the same answer is worked out again.
6. Megabytes of JSON carrying numbers nobody reads.
7. Per-pixel JavaScript doing a shader's job, and a scene rebuilt every frame.

That is good news. Most of the gain keeps every fact bit for bit. Only four items need a physics decision.

## Ranked list

"Exact" means answers do not change at all. "Moves once" means goldens and generated universes change one time, on purpose. Sizes: S is a day or less for one builder, M a few days, L a week or more.

| # | Rework | Measured today | Expected after | Physics | Size | Do |
|---|---|---|---|---|---|---|
| 1 | Weather: stop rebuilding settings and colour per ask | 84 s, 320 MB in the tour; Jupiter face 10.6 s | 5 to 8 s; Jupiter under 1 s (est.) | Exact | S | Now |
| 2 | System read: drop the heat-history steps, fix keeps that read-only asks throw away | 25.5 s, 338 MB; opening Sol is 383 calls, 203 MB | about 2 s, 20 MB (est.) | Exact | S | Now |
| 3 | One cheap field draw beside SHA-256 | SHA is 24 s of 197 s (12%) | about 23 s gone (est.) | Moves once | M | Now, with the collapse engine |
| 4 | Sky: closed forms, keep the web, share the star walk | first sky 46 s | 4 to 6 s (est.) | Mostly exact, part moves once | M | Now |
| 5 | Ground: keep tiles, one atlas per world | Land on Mars 7.2 s kernel; second identical tile ask 0.6 to 1.2 s | about 2 s; repeat asks free (est.) | Tiles exact; one atlas moves once | M to L | Now (store), next (atlas) |
| 6 | World picture composed once, on the GPU | about 1.1 s main thread a world, ground held 5 to 7 times (4.7 MB becomes 36.9 MB) | tens of ms, one copy | Exact facts, same look | M | Next (world stage) |
| 7 | Play: keep the scene, change only what moved | 32 to 110 ms of JavaScript a frame, 7,167 buffer uploads | a few ms a frame (est.) | Exact | L | Next (world stage) |
| 8 | Weather recipe: one cloud function for kernel and shader | 68 s and 243 MB of field asks left after item 1 | field asks gone | Soft cloud, exact climate; moves once | L | Later, after 1 and 7 |
| 9 | Physics blocks compiled once | interpreter 22 s (11%); life view 95% interpreter | about 5 times faster (est.) | Exact | M | Next |
| 10 | Kernel keeps its live state and an index | every ask folds the whole log; 60 systems: "known in" 4.5 s | flat with size | Exact | M to L | Next (before big campaigns) |
| 11 | Feature chart: test the draw before reading the land | Mars 8 min, Earth 35 min | 10 to 25 s, 1 to 2 min (est.) | Exact | S | Now |
| 12 | Routes and long runs: flyby search, look ahead, age a pair | route 0.5 to 1.1 s; look ahead to 2.5 s; age pair 2.6 s | about 12 times on routes (est.) | Exact | S to M | Later |
| 13 | Rings and radiation fields | rings 3.4 s, fields 2.2 s, same answers 16 and 21 times | near nothing | Exact | S | Now (falls out of the store) |
| 14 | Right-sized asks: small worlds, giants, unseen worlds | every world 393,000 samples; giants get ground nobody draws | fewer, smaller asks | Exact | S | Next |
| 15 | Binary lane and a second kernel worker | JSON parse 3.5 s a session; clicks wait behind picture reads | memory and stalls, not seconds | Exact | M | Already owned; after 1 and 2 |

### 1. Weather settings and colour (now, exact, small)

**Evidence (measured).** Weather is 227 calls, 84 s, 320 MB. Under the weather op, 65% is giant colour, 19% is rebuilding settings, and only about 9% (6.6 s) is the weather field itself.
- Settings are rebuilt from pack JSON on every ask (`sse-kernel/src/weather.rs:64`, `sse-weather/src/rules.rs:126`). The 705 kB reference pack is parsed about three times: 65 ms an ask, about 15 s in the tour.
- Giant colour scans names before its own memo and looks the colour block up by name about 810 times per cell (`sse-light/src/column.rs:222` and `:491`, called from `giant_colour.rs:218`). A giant has only 116 to 427 distinct colour columns and none depends on the date.
- `body_conditions` works out the whole long-term orbit track and throws it away (`lib.rs:1444`): 20 ms an ask.
- Airless worlds are asked and answer megabytes of zeros (Mercury 762 ms). Six faces are six asks. Earth's weather is 12.4 MB of JSON where the picture needs 719 kB. Jupiter's 10.1 MB carry table is asked twice.

**Rework.** Parse settings once per stack. Keep a colour table per world. Answer "no air" as one word. Pack the reply like the ground already is.

**Reuses.** The kept-results store (settings and colour table are two stages), the packed-channel lane the ground already uses.

**Risk.** Low. Bit-identical. Touches "Build the one kept-results store" and "Stir giant planets' clouds".

### 2. The system read (now, exact, small)

**Evidence (measured).** `resolved_system` is 48 calls, 25.5 s, 338 MB. Sol's answer is 6,948 kB and 6,474 kB of that (93%) is `surfaces[].core.steps`, the core's heat history step by step, read by one panel (`BodyHeat.svelte:77`). Each world's first ground read asks the whole system again (`session.ts:1071`). Opening Sol in Schematic costs 383 calls, 203 MB and 28.5 s of kernel. Stopping Play costs 99 MB and 30 s. Compare reads every system whole to list names.

The session's keeps are being thrown away by asks that change nothing: `READ_ONLY_OPS` (`session.ts:635`) is missing `read_light_curve`, `can_fly`, `places_for` and others, so each one marks the universe as changed. Small asks repeat: `state_hash` 106 times, `read_world_stack` 57 times per Body screen, `campaign_now` 50 times.

**Rework.** Heat history becomes its own ask, made when the heat panel opens. Read-only is declared once per op in the op table, not in a hand list. One session keep keyed by op, arguments and state hash.

**Reuses.** "Build one op table at the kernel door" (the read-only flag belongs in its table), the kept-results store.

**Risk.** Low. Removes about 300 calls and 300 MB from the tour (estimated).

### 3. One cheap field draw (now, moves once, medium)

**Evidence (measured).** `compress256` is 24 s, the largest single function. A keyed draw costs one SHA-256 (two for a normal): 350 ns against 3.4 ns for an integer mix. The code already has three private integer mixes (`sse-surface/src/place_hash.rs`, `sse-weather/src/synoptic.rs:217`, `sse-cosmos/src/event_tree.rs:69`).

**Rework.** One primitive in `sse-core::draw`: SHA-256 makes the key for a named thing once, then an integer mix fills the field from that key by index. The rule is one line: SHA names a thing, the mix fills a field. The three private copies fold into it. The 32-bit form is the one the ground shaders already use, so the same field can be evaluated on the GPU.

**Reuses.** The collapse engine's hash family (it already agreed SHA-256 plus the ground's 32-bit), GU2's place hash.

**Physics.** Still deterministic and keyed. Every drawn number changes once, so do it with the collapse engine's own golden move, not as a separate one.

**Risk.** Medium: touches every crate that draws. Statistical checks (uniformity, no visible lattice) must be seen to fail on a bad mix before they are trusted.

### 4. The sky (now, mostly exact, medium)

**Evidence (measured).** `sky_from_here` 47 s, galaxy web slice 12.8 s, glow 8.4 s. First sky about 46 s.
- `Web::new` redraws 20,000 tidal tensors on every cosmos call: 200 ms each, 6.9 s in the tour (`sse-cosmos/src/web.rs:201`). Keep it per universe. Exact.
- Gas texture builds a new draw stream and 16 hashes per sample (`envelope.rs:280`): 12.6 s. Also a fault: the texture does not average to one, so gas is raised 3 to 11%.
- Merger rate is integrated numerically though it separates into a constant and a table (`haloes.rs:481`): 8.6 s. Same shape in five more places (concentration, time table, initial mass function, star state, ionising photons).
- The star walk draws 71,545 stars to keep 5,148 at magnitude 6.5, and the sky store runs 17 walks that share nothing (`sky-store.ts:40`). Ask by magnitude range and test visibility before completing a star.
- Light-cone distance does 61,000 evaluations per galaxy (`galaxies.rs:419`): a distance table on the cosmology.
- The web's Play asks the kernel for 12 epochs (about 2 min) though time enters only through the growth factor. Send the field once and compose the epoch in the vertex shader.
- The glow dome can be a fragment shader marching about 80 kB of kernel tables. This also fixes the flat band, which is flat because the baked picture has 3.7 degree pixels.

**Reuses.** Kept-results store, the dome already in `sky-dome.ts`, the stage's shared sky.

**Physics.** Keeping and closed forms are exact or within rounding. The star walk re-key moves the sky once.

**Risk.** Medium. Touches "Build the shared starfield backdrop" and "Build the local star map with motion".

### 5. Ground: keep tiles, one atlas per world

**Evidence (measured).** A second identical six-tile ask costs 0.57 to 1.15 s because tiles are never kept; `TileCache` exists and is unused (`atlas.rs:2105`). Landing on Mars: survey 4,557 ms, tiles 1,763, ground character 662, descent 200. The survey and the drawn ground run the same chain on two atlases (32 samples and 256 samples). Ice ages alone are 2.15 s (`forcing.rs:310`). The envelope keep is keyed by the whole settings JSON, and the quick survey edits two unrelated settings, so it misses every time (1.5 s).

**Rework.** Now: a `surface.tile` stage in the store, raw bytes not base64; fix the envelope key; ice ages as their own kept stage. Next: one atlas per world, with the crater register, tubes and climate as readings of it.

**Reuses.** Kept-results store; `TileCache` goes.

**Physics.** Keeping is exact. One atlas moves surface goldens once and fixes two real faults (see Correctness). Needs Alex's word because it changes what the register says.

**Risk.** Medium for the atlas. Touches the six ground builders.

### 6. World picture composed once, on the GPU (next)

**Evidence (measured).** Mars in JavaScript: unpack 114 ms, soften 152, prepare 484 (shading 332), compose faces 340. The picture is composed three times (`globe.ts:310`, `surface.ts:49`, `texture-ladder.ts:135`). One world's ground exists 5 to 7 times: 4.7 MB raw becomes 36.9 MB, and the heap reaches 503 MB plus 251 MB of buffers after a True read. A giant's face is built in JavaScript up to four times with identical inputs (11 s of main thread, about 8 s wasted). Snow, outlines, softening, cloud painting and time-lapse recolour are per-sample JavaScript.

**Rework.** One ground material fed the kernel's raw channel textures; colour, shading, snow and cloud are shader work. The 2D-canvas tier keeps a cheap processor path.

**Reuses.** `createTextureBaker`, `place-noise.ts`, the world pictures store, the world stage.

**Physics.** Facts untouched. The look should match; compare against today's pictures on the PC.

### 7. Play keeps its scene (next, large)

**Evidence (measured).** `gpu.ts` `draw()` rebuilds the whole scene 30 times a second: 7,167 buffer uploads during Play, style read 7 times a frame, the star's face painted on the processor 10 times a second, 32 to 110 ms of JavaScript a frame. A new renderer and a full shader compile (47 programs, 1 to 2 s blocking) happen on every view mount. `ringLook` recomputes 8,192 pixels from the frame loop (`rings.ts:251`, `gpu.ts:779`).

**Rework.** A retained scene: objects made once, positions updated. One renderer for the session.

**Reuses.** This is the world stage. It is the single biggest reason Play does not feel immediate.

### 8. The weather recipe (later, large, soft cloud)

After item 1, about 68 s and 243 MB of weather is still field asks: cell by cell, per face, per date. Propose a per-world recipe of a few kilobytes (latitude and season table, noise settings, storm and plume lists, wind table, colour table) with a good-until date. One cloud function reads it: the kernel evaluates it at a point when a fact is asked (is it raining here), the shader evaluates it everywhere for pictures and rolling.

**Reuses.** The stirred-clouds carry table (the same flow exists three times and could carry rocky-world clouds), the weather shader roll, the 32-bit field draw from item 3. Five separate carry-by-wind mechanisms become one.

**Owner.** The architecture thread's proposal `sse4/designs/SSE4-rocky-clouds-by-stirring-proposal.md` (carry the kernel's synoptic field with the closed-form folds, `settle-kit` as the one roll) is the design to follow for rocky clouds; this item only adds the measurements and the point that the same recipe should answer point facts in the kernel. Its `sse4/designs/SSE4-settings-door-proposal.md` is the root fix for the per-ask parsing in item 1.

**Physics.** Climate, storms and winds stay kernel facts. Where an individual cloud sits becomes presentation. Goldens move once and it needs a fudge register row. This is the "users will never remember a cloud" case.

### 9. Physics blocks compiled once (next, exact)

**Evidence (measured).** 22.3 s inclusive under `InForce::eval`. Life view is 95% interpreter, neutron star 75%, light paths 57%. Name lookups alone are about 6%.

**Rework.** Compile a block once to a flat program over numbered slots, hand callers a handle, and add a "run many" for per-cell use. Blocks stay editable and cited; only how they run changes. About 5 times faster (estimated), bit-identical.

**Reuses.** The physics chains exactly as they are. `Reference::base()` (11 to 13 ms at 20 sites) and `LightTable::base()` (23 ms at 6 sites) become shared, loaded once per stack.

### 10. Kernel live state (next)

**Evidence (measured).** `state_at` folds the whole chronicle on each of 99 call sites. Growing from 1 to 60 Sol-sized systems: state hash 0.6 to 43 ms, an authored edit 0.9 to 63 ms, a rules step 1.7 to 123 ms with no rules, "known in" 6 to 4,495 ms (quadratic, `sse-observe/src/scene.rs:125`). A Play tick with 2,000 worlds is 46 ms, 328 ms with drones. Addresses are lists of string pairs and their comparison is 18.5% of a Play tick. `Checkpoint`, `state_from` and `DerivedCache` exist and are unused. Dispatch is one 5,500-line function.

**Rework.** Keep the folded state and advance it per event. Index marks by place. Intern addresses.

**Reuses.** The collapse engine's Thing identity for addresses, the op table for dispatch.

Small today, a wall for a real campaign.

### 11. Feature chart (now, exact, small)

More than 99.5% of candidate cells keep nothing (Mars 6,207 cells keep 24; Earth 7,034 keep 7), and each reads the land before it draws (`stamps.rs:306`). Test the draw against the largest possible chance first. Exact, and 20 to 50 times faster (estimated). Touches "Label generated landforms for maps".

### 12. Routes and long runs (later, exact)

Route planning is 92% flyby search with a fixed 200 steps per Lambert solve (`kepler.rs:40`): three bit-identical changes give about 12 times. Look ahead rebuilds its secular set-up every step and sums 1,024 points with `pow` (`secular.rs:17`, `:94`). Ageing a pair takes up to 228,000 steps (`pair.rs:860`). The core heat march is 88% of generating a system. None is on a screen people wait at today.

### 13. Rings and radiation fields (now)

Ring structure is 78% a hashed lattice redrawn each call (`ring.rs:453`), asked 16 times for the same answer. Radiation fields are 71% one dose integral (`belts.rs:274`), the same answer 21 times. Both become kept stages, and the ring's look becomes a shader.

### 14. Right-sized asks (next)

Every world gets 393,000 samples whatever its size on screen; `faceSize` rounds up. Giants get ground tiles nobody draws (0.57 s). Unseen worlds are read by the background warmer, the chart's read-ahead and Compare. Stirred giants never pass `detail_px`, so every one is 1,024 by 512 and Neptune is built first. About half the tile channels and a third of each weather cell have no reader. Add a 64-sample rung and trim the channels.

### 15. Binary lane and a second kernel (owned)

JSON parsing is 3.4 ms per MB, about 3.5 s a session. The real win is memory and stalls, not seconds. A second kernel worker stops clicks waiting behind picture reads. Both are worth less than items 1 and 2, which remove most of the bytes first.

## Pushback: sums that are long and should stay

- The core's heat history, the secular orbit theory and stellar tracks are real physics at fair cost. Keep the result; do not replace the model.
- The galaxy web's potential is fair. The waste is asking it 12 times.
- Stirred clouds on the GPU are right as built. About 14 s of the 28 to 42 s still is the kernel face read, which item 1 removes.
- Request overhead at the kernel door is 18 to 61 microseconds. Fine.

## What of track KR has landed

- **KR1 landed and works.** Play no longer re-reads the system (2 Dec: 72 reads in 15 s; now none).
- **KR5 landed.** Ground about 3.5 times faster.
- **KR2, the store: designed, not built.** It now has a builder. Items 1, 2, 4, 5 and 13 are its first customers.
- **KR3, KR4, KR6, KR7: not started.**

## Save file sizes (measured)

| Save | Size | Zipped | What is in it |
|---|---|---|---|
| Fresh universe | 25 kB | 3.6 kB | 40 settings events |
| Sol opened | 125 kB | 18 kB | the Sol pack copied in as 63 events (101 kB) |
| Plus a V3 sample | 138 kB | | one adopt event, 13.5 kB |
| Plus a grown system | 162 kB | | one formation event, 24.7 kB |
| Sol plus 2 postcards | 162 kB | 45 kB | picture stamps 19 kB and 17 kB each |
| After 2 min of Play | no change | | |
| Sol today bundle (pack) | 5.42 MB | 0.55 MB | logs 2.29, builds 1.26, crews 0.93, catalogue 0.82 MB |

- Saves hold causes, not results. Nothing regenerable is stored today except postcard stamps. That is the right shape.
- The waste is the wrapping: binary events written as hex inside JSON inside two-byte browser storage. One rename costs about 600 characters. Zipping gives 7 to 10 times.
- Growth: the rules record grows about 520 bytes a tick (8 kB to 533 kB in 1,000 ticks, `sse-trigger/src/lib.rs:790`). Sixty Sol-sized systems is about 6.6 MB (estimated), past the browser's roughly 5 MB store.
- Proposal: keep the save in IndexedDB as packed binary, refer to an installed pack by name and hash and store only the differences, cap the rules record. Then a 60-system campaign is under 1 MB (estimated).
- Packs for the kernel: the same packed form means a pack is loaded once into shared tables, which is what removes the "rebuilt per ask" costs in items 1 and 9.

## Correctness problems found on the way

These are faults, not speed. Each should go to its owner.

1. Mars's register names 1,116 craters; only 194 are in the drawn tiles. The other 922 (135 to 333 km) are dropped by the drawn atlas (`survey.rs:281`).
2. A plain system read depends on what was asked before it: `stains` appear only if that world's atlas is cached (`adopt.rs:2413`).
3. Ground character reads the 32-sample survey atlas, not the 256-sample one that is drawn (`ground.rs:50`).
4. The weather op ignores the stack in force and always uses the built-in packs. About 20 `Reference::base()` sites do the same with sheet edits.
5. The lab giant skips `condensables` (`lab_giant.rs:274`).
6. Weather has three time bases; Body and Surface send different dates for the same moment.
7. Read-only asks mark the universe as changed (item 2).
8. The sky store's key has no date, and it is never cleared.
9. Two light models for dust: the galaxy face uses its own gas-to-dust number, the kernel another.
10. Gas texture does not average to one (gas raised 3 to 11%).
11. Marks ignore the scene's date.
12. Contract golden cases 250 to 255 pin a `bad_address` error, so the programs step they mean to test steps nothing.
13. `top_rgb` is missing from the packed channels, so Europa's tiles are 16.8 MB.

## Noted later

- 29 Dec: the glare blur's shader build on the RTX 4070, WebGPU, middle of five: 235 ms plus 52 ms, once a session (before
  PR 1441, 120 plus 65). A draft with one loop builds in 20 plus 27 ms and draws the same picture to 0.1%; WebGL2 171 plus
  55 ms against 35 plus 26. Its cost a frame is unmeasured. Parked by the coordinator: 0.1 to 0.2 s once is not worth a
  change alone. Tool and draft: `node tests/ui/glare-build/run.mjs` (`short.ts`).

## Which thread gets what

- **Build the one kept-results store:** items 1, 2, 4 (web, sky), 5 (tiles, ice ages, envelope key), 13.
- **Build one op table at the kernel door:** read-only flag per op (item 2), packed replies (1, 2), dispatch (10).
- **Build one world stage in the renderer:** items 6, 7, the ring shader, the glow dome, one renderer per session.
- **Build the one collapse engine:** item 3 (do the draw change inside its golden move), interned addresses (10).
- **Stir giant planets' clouds:** `detail_px`, viewed giant first, the shared carry table (8).
- **Label generated landforms for maps:** item 11.
- **Starfield and local star map:** item 4.
- **Ground builders:** item 5's atlas, correctness 1 to 3.

## Questions for Alex

1. Start the exact, small items now (1, 2, 11, 13) through the store and op-table builders? **Recommend yes.** Nothing a user can see changes except the wait.
2. Replace SHA-256 per draw with the one field draw, moving every golden and generated universe once, inside the collapse engine's move? **Recommend yes.** It is 12% of all kernel time and nobody has saved data.
3. One atlas per world, which moves surface goldens once and changes what the crater register lists? **Recommend yes**, after the tile store lands.
4. The weather recipe: clouds' exact positions become presentation, climate and storms stay facts? **Recommend yes, later**, after items 1 and 7.
5. Saves to packed binary in IndexedDB with packs referred to by name? **Recommend yes**, with the op table's binary lane.
6. Send the 13 correctness faults to their owning threads now? **Recommend yes.**
