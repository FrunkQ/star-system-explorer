# KR2d: ground tiles, ice ages and the envelope's key in the store

Track KR (kept results). Speed audit `sse4/audits/slow-work-2026-12-06.md` (project files), item 5, "Now" part, taken
by the thread "Build the one kept-results store" after Alex's "Yes to all" of 6 Dec 2026. The audit measured: a second
identical six-tile ask 0.57 to 1.15 s (tiles never kept), ice ages 2.15 s a survey, and the envelope missed on every
full survey after a quick one (1.5 s). The "Next" part (one atlas per world) belongs to the ground builders.

## What it does

- **`surface.tile`** (`sse_surface::kept::AtlasTile`). One tile of an atlas, held as raw numbers (the `Tile` struct);
  JSON and base64 are made only for the reply. The record names its atlas by the key the store keeps that atlas under
  (a hash of everything that built it), carries the atlas beside the record (never hashed), the tile's place, the survey
  state and the season. `TileAsk::of_atlas` (Orbit atlas, `resolved_system`) and `TileAsk::of_survey`
  (`survey_surface`, `ground`) are the only ways to make one, so the key always names the atlas carried.
- **`sse_kept::get_keyed`** and **`Keyed<T>`**: an answer with the key it is kept under (none outside a call or with
  keeping off, where nothing is hashed). This is how a later stage names its input: by content hash, never by an address.
- **`climate.ice_ages`** (`sse_climate::forcing::IceAgeStage`). The record is the climate settings, the world's climate
  now, its orbit (AU, host Msun), the orbit track, the moons and the date. The survey and the history frames ask it
  through `sse_surface::climate::ice_ages`, unchanged in signature.
- **The envelope's record** is now `EnvelopeSettings` (the eight settings the envelope reads: steps, bisection, heat
  threshold, default albedo, tide, core, rules, regimes) and the body. The envelope's sums (`envelope_fresh`, `classify`,
  `Ctx`) take this view, not the whole settings, so a new read must be added to the view and so to the key: the compiler
  keeps the record honest. Stage version 2.

## Faults fixed

- The envelope keyed by the whole settings: the quick survey (plates and atlas samples changed) never shared the full
  survey's envelope.

## Not done here, on purpose

- The season in a tile's record is exact, not snapped: the same date's tiles are kept, a new date is a new tile.
  Snapping it moves ground goldens, so it waits for the grain ladder rows (KR2b's last part).
- `landforms.rs` cuts tiles from an atlas it is handed, outside the store; it moves with the one-atlas-per-world work.

## Checks

- `keep_on_equals_keep_off` now also requires `surface.tile` to be reused; answers byte for byte the same off, on and
  checking.
- `a_quick_survey_and_a_full_one_share_the_envelope`: seen red with the old record (whole settings), green now.
- No golden moved.
