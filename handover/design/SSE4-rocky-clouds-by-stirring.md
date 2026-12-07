# Rocky-world clouds by stirring

**Accepted by Alex 6 Dec 2026 18:56 UTC ("Yes to all", the three questions in section 10 answered yes as recommended).** Builder thread "Make rocky-world clouds by stirring"; status `handover/status/rocky-clouds.md`; logs `handover/packages/RC1-RC3.md`. Section 11 says what was built and where it differs from this proposal.

**ACCEPTED by Alex, 6 Dec 2026 18:56 UTC: "Yes to all"** (cmsg_01GfHXPYo5jriztTyorb19BH6JhHRPXpXd6HojCek6VSKE), read as yes to the recommendation and to each of the three questions at the end. Builder thread: "Make rocky-world clouds by stirring".

6 December 2026. Thread "Review architecture for duplicated systems" (Fable). A proposal with a recommendation and a size. No code was changed, and nothing here was judged by eye. Read in full at main `e1517770`: 22 renderer files and 6 files of sse-weather; costs are from the JB handover logs (AC-ProArt), not measured by me. The fact report, with every line reference, is project files `sse4/audits/third-pass-reads/stirring-and-rocky-clouds.md`.

## 1. What the audit got wrong, and what is true

| The audit said | The code says |
|---|---|
| Stirring is a per-frame shader pass | It builds a **still** picture on the GPU, reads it back and composes it on the processor. The only per-frame motion is a row slide. |
| The screen ignores the kernel's synoptic clouds and uses its own generator | The screen **does** use the kernel's field, at about 210 km cells. The renderer's simplex pattern is stacked on top to decide where inside a cell the cloud is. |
| The carrier exists three times | Four: Rust, a float64 TypeScript twin, the GPU trace, and the "folds" (processor and GPU). |

So the real duplication is narrower and more useful than "two generators".

## 2. How the two pipelines work today

**Giants.** The kernel hands over a carry table: the wind by latitude, the storms and the eddies, each a vortex with a place, size, strength and life. The renderer carries every pixel back along that flow and reads the source there. It has two ways to do the carrying:
- the **trace**, which steps the flow (about 2,300 draws for Jupiter, 6.7 s on the RTX 4070, chaotic so only "within a pixel" between devices, skipped on software devices);
- the **folds**, a closed form with no stepping: each vortex rotates the place about its centre by its turn rate times the time it acted. Three draws, under a second, not chaotic, same answer on GPU and processor.

**Rocky worlds.** The kernel works out cloud per cell in four stages: cover by latitude from climate, a noise field (the synoptic departure) thresholded so the mean cover matches climate, analytic stamps for each cyclone's fronts and comma, then ground effects (mountains, marine decks, the locked-world shield). The renderer blurs that onto a 128 by 64 picture and roughens it again with the unrelated simplex pattern.

**What is wrong with the rocky result, from the code:**
1. **Nothing winds cloud round a low.** Cyclones have a spin wind, but the decks move by the mean wind of each row, where the spin cancels. Fronts are stamps, not flow.
2. **Cloud fades, it does not move.** Between two kernel pictures each deck is rotated about the pole and the two are cross-dissolved.
3. **Detail is thresholded twice** and the kernel's 250 km fronts are narrower than a 313 km texel, so they are blurred and then re-roughened by a pattern that knows nothing about them.
4. **Rocky storms are wrong on some worlds**: cyclones always travel east and their spin ignores the world's spin sense (`formations.rs:319`, `:812-822`), and storm positions jump every six hours with no interpolation (`:253-261`).

## 3. The proposal: one flow, one carrier, any world

**The idea.** A rocky world already has everything the folds need: a wind by latitude (`Circulation::prevailing_wind`) and a dozen or so turners (cyclones, tropical cyclones, the polar vortex, the substellar gyres), each with a size, a strength, a birth, an end and a track. Carry the cloud field round them with the same closed form the giants use.

### 3.1 Kernel

1. **Generalise the carry table into a flow for any world.** Common part: wind by latitude per layer, a list of turners, the spin sense, a renewal time. Optional giant part: band stream function with the polygon warp, generations per band, jet cores and holds. The giant-only assumptions to lift are listed by line in the fact report (about 20 places in `stirred.rs`, the eight `is_giant` forks in `rules.rs`, and the `not_a_giant` refusal on `want: "carry"`).
2. **Rocky worlds fill it from what exists**: prevailing wind times the layer rise, and the formation systems as turners. Additions needed: a spin sense per rocky system kind (and honouring the world's spin, which fixes fault 4), storm drift in latitude (rocky tracks move poleward; `Storm.at` moves longitude only), per-layer winds.
3. **What is carried is the synoptic departure, not cloud.** At each cell the kernel traces the place back through the folds, reads the noise field there, and applies the threshold it already has (`synoptic.rs:176-179`). Mean cover still matches climate exactly. Fronts and commas now come from the flow wrapping the field round each low.
4. **`cell_at` does this itself**, so the weather report, the descent column, the sky from the ground and the picture all read one truth. The folds are closed form, so this is a per-cell sum over a dozen turners, not a simulation.
5. **Ground effects stay where they are.** Mountain cloud, marine decks and the locked-world shield are fixed to the ground and are causes, so they are added after the carry, as now.
6. **The front stamps (`front_field`) are then compared against the carried field and deleted** if the carried field shows fronts on its own. This is the one step that needs a look by eye, so it is last.

### 3.2 Renderer

1. **Rocky decks are drawn by the folds draw**, one per layer, reading a kernel field picture. Higher than 128 by 64 becomes affordable because it is three draws.
2. **The sub-cell pattern rides the same flow.** It stays a presentation detail ("users will never remember a cloud"), but it is looked up at the carried-back place, so it winds round lows and moves with the wind and no longer fades in and out. It is thresholded once, in the shader.
3. **One roll between kernel pictures for every world**: `settle-kit` (carry a held picture along a wind table), which is built and tested on both backends and used by no view. It replaces the row slide that is written six times (`gpu-face-roll`, `gpu-cloud-decks`, `flowFace`, the kit itself, the folds' row shift, and the kernel's noise drift).
4. **Deleted**: the deck cross-dissolve, `flowFace`, the winding and curls in `giant-detail.ts` (a second generator whose output is already replaced at once by the mixed face), the `lastZonal` side channel, and one of the two GPU runner set-ups (they duplicate the device and each keep 32 pictures with no shared budget, which belongs to the one world-picture store).

### 3.3 What about the trace?

Keep it for giants for now. Whether the folds alone are good enough for giants is a picture judgement, and Alex has said those wait. If the folds are judged good enough later, the trace, its float64 twin and its pack step (about 2,000 lines, and the 14 s shader build on WebGL2) can go, leaving one carrier in Rust and one on the GPU.

## 4. Faults to fix on the way (all read, not run)

- The carry table spans twice the renewal time plus a day although reads stop at the stir horizon: about ten times the eddies needed are computed and sent for Jupiter.
- `want: "carry"` is asked twice per giant picture, and the detail is computed three times (`true-air.ts:1033-1074`).
- The GPU drops storms past 64; the processor twin keeps all.
- Two definitions of a comma cloud (`formations.rs:667` uses raw degrees with no cosine of latitude).
- The synoptic and giant weather seeds leave out the universe seed (five giant streams and `synoptic.rs:207`); this is audit row 7.
- The rule block is rebuilt from the pack on every weather call, and `prepare` runs six times a picture (the settings door removes the first).

## 5. Cost

- **Kernel per cell**: a sum over about a dozen turners per layer before the existing noise read. My estimate is that this is small beside the 12-octave noise already there. Not measured.
- **GPU**: three draws per kernel picture per world for the still, then one roll per frame. The present rocky path does about 30 simplex evaluations a pixel a frame (two keys, three layers, five octaves); one carried pattern per layer would be about half that. Not measured.
- **Phones and software devices**: the folds have a processor fallback (1.2 s for Jupiter's 21,000 eddies at 256 wide, from the logs); a rocky world's dozen turners should be far cheaper.

**Measured by the speed thread** (`sse4/audits/slow-work-2026-12-06.md`; 4-core cloud, wasm in Node): Jupiter's carry table is 10.1 MB and is asked twice; the rocky rule field itself is about 9% of the weather op's time. That thread also suggests the same recipe should answer point facts in the kernel ("is it raining here") so whole-field asks disappear, which needs a 32-bit draw the shader can evaluate too. The closed-form folds make that possible; take it as a requirement of RC2.

## 6. Goldens that move

Rocky cloud answers change on purpose: `weather.json` (Earth, Mars, Venus, Titan, the locked world, the fast spinner), `weather-storms.json`, `weather-swap.json`, probably `weather-aerosols.json`, and core contract lines 282 to 284 (Titan field, Earth report, Venus column). That is one core reset, to queue behind collapse R0 with the others. Giant goldens do not move in the first package.

## 7. Packages and size

| Package | What | Size | Goldens |
|---|---|---|---|
| RC1 | Generalise the carry table to a flow for any world; giants unchanged | About 8 files across sse-weather, the kernel weather op and the renderer's table readers | None |
| RC2 | Rocky flow from circulation and formations; kernel carries the synoptic field in `cell_at`; spin sense, latitude drift, track interpolation | About 6 files in sse-weather | Weather area goldens and three core lines |
| RC3 | Renderer rocky decks by the folds; the pattern rides the flow; cross-dissolve deleted | About 6 renderer files | Browser tests |
| RC4 | One roll (`settle-kit`) for giants and rocky; six row slides and the `giant-detail` winding deleted | About 8 renderer files | Browser tests |
| RC5 | Compare and drop the front stamps | 2 files plus a look by eye on Alex's PC | Weather area goldens again |

Large overall, medium risk. RC1 and RC4 are pure tidying and safe to start. RC2 is the physics change.

## 8. Who it touches

- "Find slow work to simplify or move to shaders" (clouds by shader is on their list; this is the same work seen from the duplication side, so one of the two threads should own it).
- "Guide making worlds look real", package PQ20 (draw the weather the kernel already has, by shader).
- The giant cloud threads (stirred clouds, jet barriers, faces L4): RC1 changes their table.
- "Build one world stage in the renderer": RC3 and RC4 land in files it is moving.
- The world-picture store: the two stirred picture stores should become its entries.

## 9. Recommendation

Do it, rocky worlds on the folds first, as one owner's track of five packages, starting with RC1 and RC4 now and RC2 once the core golden queue allows. It replaces stamped fronts with a cause, gives moving weather for the price of a shader, removes one generator and five copies of the roll, and is Alex's own example of an existing system used for a new purpose.

## 10. Questions for Alex

1. **Rocky clouds carried by the flow in place of stamped fronts, accepting one deliberate reset of the weather goldens?** Recommended: yes.
2. **The fine pattern inside a weather cell stays a shader detail (not a kernel fact), as long as it rides the real flow?** Recommended: yes; it is presentation and never feeds a number.
3. **Leave the slower stepped trace for giants in place until pictures are judged, then decide whether the folds replace it too?** Recommended: yes.

## 11. As built (RC1 to RC3, 6 Dec 2026)

- **One carrier, written in the kernel.** `crates/sse-weather/src/folds.rs` `place_back` is the giants' folds (renderer `stirred-folds.ts`) without holds, shields or ellipses: back along the row, then each turner once at the middle of its time. `Turning` is the trait any world's vortex meets; `SystemTurner` wraps a weather system. Rocky turners are cyclones and tropical cyclones only (`formations::turner`): the other kinds state no wind, and a polar vortex is the rows' own turning.
- **Renewal is the largest eddy's turnover time** (its size over the cyclones' peak wind, Tennekes and Lumley 1972: Earth 1.2 days), not a cyclone's life as the noise used before. Carried for two cyclone lives, the day's cloud was sheared by the rows into long streaks (seen on kernel maps); the turnover time keeps commas and spirals without them. Each field slice is now carried from its own start (ages 0 to two renewals, both past), so spirals always wind the right way.
- **The giants' table is unchanged.** RC1's "common part" is the rocky answer, `folds::FlowTable`, whose names match the giants' `CarryTable` (day, radius_m, turn, renewal_days, u_step_deg, u_m_s, storms as `CarryStorm`); `CarryStorm` gains `rises_and_falls` and `drift_lat_deg_d`, both left out of a giant's table, so no giant golden moves. In TypeScript `CarryTable extends FlowCommon`. `want: "carry"` answers a rocky world with its flow; an airless world or one where nothing condenses answers `no_flow` (was `not_a_giant`).
- **Fronts kept for now (RC5 not done).** The stamped fronts still add to the carried field; with and without them on Earth's kernel map, the carried field shows commas and arcs on its own but not the long trailing cold-front band, and the dry slot stamp is the most artificial shape on the map. Dropping them waits for a look on real pictures.
- **Renderer (RC3).** `packages/renderer/src/deck-folds.ts`: `foldTurners` (per key per frame, on the processor) and `foldPlace`, written once over `FoldOps` so the processor and the GPU node run the same maths. `gpu-cloud-decks.ts` carries each key round at most 12 storms (largest circulation first) then each deck on by its own row; the sub-cell pattern is read at the carried place. The two keys are still blended by the clock's share, but each is carried toward the other by the same flow. `readCloudDecks` reads the flow beside the field; `paint`'s `lastZonal` side channel and the cells' per-deck winds are gone.
- **Not done:** RC4 (one roll for giants through `settle-kit`; the row slides in `gpu-face-roll.ts`, `flowFace`, the folds' row shift and `giant-detail.ts`'s winding) and RC5. The trace stays for giants (question 3).
