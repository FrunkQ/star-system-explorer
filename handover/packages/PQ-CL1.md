# PQ-CL1: Play stays smooth with a world chosen; clouds drawn as cover, not a veil

Thread "Make playing a world run smoothly", 1 Dec 2026. Alex (23:01 UTC): pressing Play on an Earth-like world in True
gave about one frame every few seconds; and (23:02 UTC) Earth "a bit hazy - no clear view to earth surface - just the
way they smear", while the limb glow and aurorae are good.

## 1. What was redone while the clock ran (measured)

Probe: Playwright, Solar System, True, Earth chosen and framed Alone, the card's Globe tab open (the default), 10 s of
Play at a day a second. Cloud headless Chromium (WebGL2 on a software GPU), so its frame times are only a rough guide;
the real-GPU numbers are taken on AC-ProArt (section 4).

- Before: 16.7 ms a frame stopped; **983 to 1,167 ms a frame playing** (two runs). Profile while playing: the body
  card's globe was prepared again (`surface.ts prepare`, 3 times in 10 s), its mesh rebuilt and its sharpen-at-rest run
  again (`restStep`, 4.2 s of `drawImage` copying the WebGL canvas), and every tile sample read through a Svelte proxy
  (`get`, 0.5 s).
- Cause: `BodyPicture.svelte` started its world afresh whenever its `scene` prop changed, and the shell hands a new
  scene as the campaign's clock moves. Each start assigned the surface into a deep `$state` (a new proxy each time),
  which re-ran the globe's mount: torn down, prepared, drawn and sharpened again, with nothing about the world changed.
  The aurora and decks reads re-ran on the same prop.
- Fix: the world shown is a key (`system|address`); only a new key starts again (the dwell timer lives outside the
  effect so a re-run cannot cancel it). The surface and decks are `$state.raw` (no proxy, and the same surface assigned
  again is no change). The aurora and decks reads take the system untracked.
- After (same probe): prepares and remounts during Play: 0 (were 2 to 3 per 10 s); no proxy reads in the profile. The
  cloud browser's remaining frame time is its software GPU drawing the system view itself (the 8.6 s of "(program)"
  and the `drawImage` stalls that wait on it), which a real GPU does not share.

The system view itself already draws only what moves: the baked surface (`texture-ladder-gpu.ts`) is keyed per world
and reused; nothing was re-uploaded per frame (counted: 3 draws a second of about 5 ms CPU each in the cloud).

## 2. Why Earth looked hazy: cover drawn as a veil

The weather contract gives each layer's `cloud_cover` as the share of the cell under cloud (`sse-weather`
`contract.rs`), with the cloud's own optical depth. `true-air.ts paint` multiplied the two into one reflectance and
spread it over the whole cell, blended with its neighbours at 128 by 64 pixels: 60% cover became a 60% veil
everywhere, no clear sky anywhere, and the coarse cells smeared together.

Fix (presentation only, nothing the kernel said is changed):

- `cloud-cover.ts` (new): a pattern of five simplex octaves (ladder-noise.ts, the same maths on the processor and the
  GPU), its largest features one weather cell across, and `coverThreshold(c)`, the pattern value above which a share
  `c` of the ground lies, read from the pattern's measured distribution. Each layer, world and day has its own offset.
- `true-air.ts`: a world with ground now sends its decks apart (`TrueTexture.decks`): per layer the in-cloud
  reflectance by colour (cover-weighted mean of the slab's reflectance at the cloud's optical depth, times its
  condensate's colour) and the threshold for its cover. The clouds layer keeps the haze alone, with its filter.
- `gpu-cloud-decks.ts` (new) and `gpu.ts`: the decks are a lit, shadowed shell under the haze. Per pixel each layer is
  cloud where the pattern passes its threshold (edge one screen pixel wide, `fwidth`), the layers stack by the adding
  method, and the result leaves as premultiplied light with what it lets through as alpha (the PQ4 method).
- `AIR_N_GROUND = 48` cells a face edge for worlds with ground (owed since W-synoptic, 26 Nov): its fronts, comma heads
  and dry slots are a few hundred kilometres across, finer than 24 cells could show. `paint` now looks only at the
  cells in the boxes round each pixel (the same sum), so the finer field costs no more to lay out.
- The face without a GPU (`tex`, the canvas tier) is unchanged: the mean of the two.
- Fudge register row `pq-cl1-cloud-cover.md`: where in a cell its cloud lies.

Tests: `cloud-cover.test.ts` (the share drawn equals the cover within 0.03 at six covers, measured at points the
threshold was not read from; absolute ends: no cover, no cloud; full cover, all cloud; layers, worlds and days
differ); `true-air.test.ts` (the decks carry the slab's in-cloud reflectance 0.75 at τ 40 and the 95% threshold; the
layer holds no haze).

## 3. PQ-CL2: clouds roll during Play (shader, between kernel keyframes)

Alex, 1 Dec 23:49: "weathr system - cheat using shaders - we have a solid starting point - just let it roll with a few
seasonal or zonal parametsr". Under the snappy-first ruling (`handover/decisions/0020-rulings-during-the-build/
2026-12-01-snappy-first.md`), added in this PR.

- Keyframes: the kernel's weather field for a date is read (`readCloudDecks`, off the frame, one read at a time) on a
  lattice: a day at slow rates, doubled until a read comes no more than every 2 s of wall time at fast ones. Key A is
  the lattice point at or before the clock, key B the next. Seasons, fronts and the cyclones' lives come with the keys.
- Between keys: each deck rolls east by its own wind along its latitude (the zonal parameters: each row's mean
  eastward wind from the kernel's cells, per deck, `CloudDecks.zonal`). The shader reads each key's picture and
  pattern upstream, turned about the pole by `u / (R cos φ) · Δt` from that key's own date, and blends A into B by
  where the clock stands between them. At B's date the picture is B's own; with the clock stopped it is the kernel's
  picture for the date, unrolled.
- Cost: two keys of three 128 by 64 pictures and a 64-row wind strip, uploaded only when a key changes; no work on the
  processor per frame.
- Test: `true-air.test.ts` (each deck's rows carry the mean eastward wind of the cells along them: easterlies in the
  tropics, westerlies at mid latitudes).

## 4. Not done here

- Meridional motion and spin (cyclones turning) are not carried between keys; they arrive with the next key.
- Decks with a coloured condensate pass all colours alike in the shader (their tint is in their own light only).

## 5. Real GPU

See the thread's report: AC-ProArt timings before and after, and the Earth shot beside the Blue Marble.
