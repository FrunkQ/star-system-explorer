# KR5: the ground sums, faster with no answer changed

Track KR (kept results), package 5 of the speed plan (thread "Assess speed for real-time pictures", plan
https://claude.ai/artifact/SBPBos2rmpv41a2WZMG7JB; Alex agreed it in full on 2 Dec 2026). Built by the thread "Speed up
the ground sums". Exact speed-ups only: every tile, its hash and every golden are byte-identical. No fudge is added.

## Measured

Natively, every Sol world's six level-0 tiles in one tiles-only ask each (the speed thread's probe, release build
without LTO, a 4-core cloud machine; the kernel's orbit atlas cache cold for each world):

| | Before (main d2403749) | After |
|---|---|---|
| All 38 worlds | 136 s | 40 s |
| Moon | 5.2 s | 1.4 s |
| Mars | 5.0 s | 1.6 s |
| Europa | 5.4 s | 1.0 s |
| Venus | 5.7 s | 1.4 s |
| Jupiter | 2.1 s | 0.5 s |
| Phobos | 2.0 s | 0.7 s |

By instruction count (callgrind, which is steadier than the clock here), Mars's tile ask went from 26.1 to about 7
billion instructions. A second ask of the same world, with its orbit atlas kept, takes about 0.6 to 0.7 s.

The tiles of all 38 worlds (six level-0 faces each, plus one level-1 and one level-2 tile) were compared with main's
byte for byte, whole reply text and every tile hash: identical after every step.

## What changed, and why each is exact

Each step has a test that compares the quick path with the full one bit for bit, and each test was seen to fail with
its margin or cut deliberately broken.

1. **Sketch bumps by direction** (`sketch.rs`, `BumpIndex`). The sketch summed all 336 Gaussian bumps at every sample;
   a bump adds nothing beyond twenty widths (`x < 20.0`). A 6 × 16 × 16 cube-map index lists, per patch, the mid and
   fine bumps that can reach it, in their original order, so the sum adds the same terms in the same order. The 16
   broad bumps reach everywhere and stay global. A plate world skips the sketch at a sample altogether (the plate
   history sets all three of its values), and a giant's bands work out only the mid octave they read. Test
   `the_bump_index_changes_no_bit`.
2. **Lava floods** (`impacts::flood_reach`). The flood fill allocated a vector per cell visited, sixty-odd times per
   plain (the bisection); it now keeps its buffers (which cells end up wet does not depend on the order they are
   reached in). Its ground cut each crater with an arc cosine at every sample; `crater_reach_cos_exact` cuts a hair
   wider than where the crater's height is certainly zero. Test `the_exact_crater_cut_changes_no_bit`.
3. **Craters and landforms by block** (`atlas.rs`, `near_blocks`). Every sample summed every crater and landform on its
   tile. Per 16 × 16 block of samples, only the features whose reach cosine any point of the block can pass are
   visited, in order. Skipped craters add exactly nothing (the crater sum starts at +0.0); skipped landforms add +0.0,
   which can only matter to a −0.0 sum, so one +0.0 is added for them (`landform_reach_cos`). Tests
   `crater_blocks_change_no_bit`, `landform_blocks_change_no_bit`.
4. **In or out without an arc cosine** (`cover.rs`, `Cap`). Floods, deposits and built places tested
   `angle * rk <= radius` at every sample. Two cosines a hair either side of the edge settle almost every sample with
   one dot product; only a sample within the hair works the angle out. Test `caps_answer_as_the_angle_does`.
5. **The tile hash in one pass** (`sse_core::cbor::stream`). The hash was the canonical CBOR of the channels, built
   through two value trees (ciborium's, then ours) with an allocation per number. The streaming writer writes the same
   bytes directly. Tests `streamed_int_arrays_are_canonical`, `tile_hashes_stream_as_tuples` (all four tile shapes).
6. **Repeated inputs**. The ice-lag block and the weathering maturity and colour factors are pure functions whose
   inputs neighbouring samples mostly share (the same ground age); the last answer is reused when every input bit
   matches.
7. **Giants' storms** (`CloudDeck::storm_reach`). Past 28 half sizes a storm's `exp(−r²)` is below the smallest double
   and comes out 0.0; there it adds its shift times 0.0, as before, without the arc cosine and exponential, and its
   centre is worked out once per tile instead of per sample. Test `storm_reach_changes_no_bit`.
8. **Seasonal temperature** (`ClimateModel::t_local`). At a date it built every season's temperature to read the two
   either side; it now works out just those two.

## Packed tiles (the kernel side of WP5)

`resolved_system` takes `packed: true`: each tile then carries no channel arrays and a `packed` object instead, each
channel as base64 of its little-endian values (widths in the request's doc and `adopt::PACKED_CHANNELS`). The same
numbers (test `packed_tiles_carry_the_same_numbers`, which also fails if a tile gains an array channel that is not
packed); about 25% less text, and the kernel's time for a six-tile ask drops by about 15% natively (0.69 s to 0.57 s on
the Moon with its atlas kept), because no JSON value is built per number. The page's gain should be larger: a few
strings to decode instead of about a million numbers to parse per world. `ui-contract`'s `unpackTile` turns a packed
tile back into the plain one (test `packed-tiles.test.ts`). No reader asks for packed tiles yet: switching
`ViewSession` (`#readGround`, `surfaceTilesAt`) to `packed: true` plus `unpackTile` is the client side of WP5, for the
world pictures builder. `Request::ResolvedSystem` gained the optional field `packed`.

## Not done, and why

- **Skipping ground tiles for cloud-deck worlds.** Not exact: the kernel's answer would change, and the renderer does
  draw giant tiles in places. System True ignores them (`renderer/src/true-air.ts`), but the Body screen's ground
  (`views/body/src/surface.ts`), the players' orbit globe (`PlayerOrbit.svelte`) and the Surface view read them. After
  this package a giant's six tiles take about 0.5 s instead of 1.1 to 2.1 s. Skipping them is a client change, once
  those screens draw a giant from its decks alone.
- **What is left, per tile ask** (Moon, after): the atlas's own build when not kept (about 30%, plates, wearing down and
  floods; the orbit atlas cache keeps 8 worlds), the samples' remaining per-point work (snow and climate on wet worlds,
  the sketch's exponentials, crater shapes near each sample), SHA-256 of the channels (about 5%), and the JSON reply
  (about 10%, less with `packed`). None is a single hot spot any more. The next big wins are keeping results (KR2) and
  the 64-sample rung for small worlds (KR6), both outside this package.

## Probe

The native probe (`sse4/perf-probe/native-perf-probe.rs.txt` in project files, a temporary test module never committed)
was extended with a dump of every Sol world's reply hash and tile hashes for the byte-for-byte comparison.
