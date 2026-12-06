# OT2: the binary lane

Architecture review row 2, second half (`sse4/audits/duplicated-systems-2026-12-06.md` in project
files). Thread "Build one op table at the kernel door". Follows OT1 (`OT1-op-table.md`).

## What it is

Fields the kernel already holds as bytes cross the worker boundary as raw bytes beside the JSON
answer, instead of as base64 text inside it.

- Kernel: `crates/sse-kernel/src/lane.rs`. A byte field is written with `lane::bytes(dtype, bytes)`.
  Off the lane (every plain call, every golden, the command line) that is base64 of the
  little-endian values, exactly as before. Inside `Kernel::handle_lane` the bytes are set aside as
  segment `i` and the field reads `{"$lane": i, "type": "u8" | "u16" | "i32" | "u32"}`.
- wasm (`crates/sse-wasm`): `handle_lane(request)`, then `lane_count()` and `lane_take(i)`.
- Worker: a `call` with `lane: true` sends `lanes` (ArrayBuffers) with the text, transferred, not
  copied.
- Client: `callRaw(request, lanes)` fills `lanes`; `parseLane(text, lanes)` turns each reference
  into a typed array. Without `lanes` nothing changes, so a test that wraps `callRaw` with one
  argument simply gets the base64 form.
- Users today: packed surface tiles (`resolved_system` with `packed: true`) and packed ground
  character tiles (`read_ground_character`). The session asks both on the lane.

## Also in this package

- `top_rgb` joins `PACKED_CHANNELS` (u16, three per sample). It was the one tile channel left as a
  number array; the speed dive measured Europa's tiles at 16.8 MB because of it.
- `unpackTile` returns typed arrays of the kernel's width (`Channel` in `globe.ts`) from both the
  base64 and the lane form, a quarter to an eighth of the memory of `number[]`. Plain tiles
  (unpacked, `reference_tiles`) still carry `number[]`; readers index and use `length` only.

## Checks

- `sol_tests::the_lane_carries_the_same_bytes`: on the lane the answer is the text answer key for
  key, each channel a segment with the same bytes; the next plain call is plain again.
- `sol_tests::packed_tiles_carry_the_same_numbers` now asks a Europa tile, so `top_rgb` must be
  packed (red before it was added: "channel top_rgb is not packed").
- `packed-tiles.test.ts`: base64 and lane forms unpack to the plain numbers; a lane channel of the
  wrong width is refused. `packed-ground.test.ts`: the session's ground read comes on the lane and
  equals the plain read number for number.
- Goldens unchanged: no golden holds packed tile text, and the lane is off outside `handle_lane`.

## Not done (next)

- Other bulky answers (weather fields, sky columns, the core's heat steps) are number arrays, not
  bytes. They join by holding their data packed and writing it with `lane::bytes`; the speed
  dive's items 1 and 2 (owned elsewhere) remove most of those bytes first.
- Look-alike ops merge by family (one `surface` read, one `read` per subject).
