# GA2: a world's first visit, cheaper

Track GA (ground atlas), owner thread "Build one ground atlas per world" (renamed "Speed up a world's first ground
visit"), 7 Dec 2026. Asked by the coordinator after GA1 (PR 1039) made a first visit dearer (Mars globe 1.0 s to
2.1 s): Alex wants snappy, a fast rough version first is fine, easy exact wins first, speed targets soft and never a
gate. Keeping results across visits and page loads is the kept-results store's (KR2c, KR3), not this package.

## Where the first visit's time went (native, Sol, store on, main 313ad2de)

Measured with timers round each chain step and callgrind over six tile builds (Moon and Earth, three each):

- **Mars's ice ages: 1.7 s of its 2.6 s globe.** The summer energy of 201 spin samples, 72 moments a year each,
  summed Phobos's and Deimos's shadow at every moment: about 11 million evaluations of the disc-overlap block for a
  shade that takes about 1e-5 of Mars's light. Earth's Moon, mostly out of reach of the line to the Sun, cost 0.18 s.
- **Each 256-sample tile: about 0.2 s.** Of a tile's work: the cover per sample 42 % (every flood, deposit and
  built place of the tile tested at every sample, about 70 caps a sample on Earth; the sheet colour looked up by name;
  latitude and longitude worked out three times), heights 13 % (five plate-grid cell searches a sample), the tile's
  craters and small craters 11 %, libm's software `round` 8 %, the tile's SHA-256 7 %.
- **The register: about 1 s a world**, because it reads the six level-0 faces at the year's mean while the globe
  draws them for the date's season, so it cuts six tiles of its own. The climate and heat panels asked a quick survey
  with `limit: 1` "not wanting the register", but the kernel read it anyway.

## What changed

- **A shade that takes almost nothing is applied as its year's share** (`sse_climate::shade::band_sunlight`, pack
  row `climate.shade.whole_year_below` = 0.001): when everything in the way takes less than a thousandth of the
  year's light, each moment's light is the open light times the year's kept share (`shade.kept`, already worked out
  once by `year_kept`). The year's light over the sphere stays what the full sums give; only how a tiny take spreads
  over the year is dropped. Rings and big shadows (Io in Jupiter's, about 5 %) are still summed moment by moment.
  Mars's ice ages 1.7 s to 0.08 s. No golden moved.
- **Exact rounding** (`sse_core::math`): `floor`, `ceil` and `trunc` are the std ones (one wasm instruction each;
  exact operations give the same bits everywhere, as `sqrt` already did) and `round` is built on `trunc` (halves away
  from zero, no `floor(x + 0.5)` fault). Test `exact_rounding_matches_libm` holds all four to libm's bits on the
  awkward inputs and 800,000 keyed values; seen red with `floor(x + 0.5)`.
- **The cover reads only the places that can reach a sample's block** (`cover::TileLayerBlocks`, built with the
  crater blocks' `near_blocks`): floods, deposits and built places per 16 x 16 block, in the tile's order (the last
  flood that holds wins, the first deposit or built place wins, as before). Latitude and longitude once a sample for
  every grid read (`grid_at_deg`); the sheet colour of each material and cover looked up once a tile.
- **Plate heights reuse the last square's corner cells** (`atlas::PlateCorners`, `Atlas::height_near`): the four
  corner cells of a plate-grid square are a pure function of the face and the square, and neighbouring samples
  mostly share one. The nearest-cell search whose answer was thrown away is gone.
- **Each tile's features are kept across tile builds** (`Atlas::feature_cache`, its own lock, reset with the stamp
  cache by every builder, at most 256 tiles): the same tile drawn at another season, or cut again for the register,
  finds its craters, shields, plains and small craters worked out.
- **`survey_surface` takes `register: false`** and then reads no register; the climate and heat panels
  (`session.surveyClimate`, `surveyHeat`) ask that way. Test `a_survey_without_its_register_reads_none`, seen red
  with the flag ignored.

Callgrind over the six tile builds: 6.42 to 4.86 billion instructions (24 % less) before the feature cache. With the
shade rule switched off, the core contract and every area golden matched bit for bit (the exact changes are exact);
with it on, no golden moved either.

## Speed (native, store on; before: release build of main 313ad2de; after: release build without LTO)

| ask, in order | before | after |
|---|---|---|
| Mars first globe tile (chain and one tile) | 2.6 to 2.9 s | 0.97 to 1.0 s |
| then five more Mars faces | 1.5 to 1.8 s | 1.3 s |
| then Mars quick survey (register) | 1.4 to 1.6 s | 1.1 to 1.2 s |
| then four Mars level-1 ground character tiles | 1.0 to 1.2 s | 1.0 s |
| Earth first tile / five more / survey / ground | 0.77 to 0.87 / 0.98 to 1.15 / 0.96 / 0.63 to 0.80 s | 0.68 to 0.71 / 0.87 / 0.63 to 0.65 / 0.60 to 0.65 s |
| Moon first tile / five more / survey / ground | 0.39 to 0.53 / 1.0 / 1.16 / 0.94 to 1.09 s | 0.46 to 0.51 / 0.86 to 0.95 / 0.73 / 0.83 to 0.88 s |
| climate or heat panel on a world whose globe is drawn | the register, 0.6 to 1.2 s | none |

The cloud machine is shared and noisy (the same run differs by up to 15 %). Wasm gains more from the rounding (libm's
`round` and `floor` are software there; the std ones are single instructions).

## Found, not done here

- **The store's budget is never set**: nothing calls `Store::set_budget`, so every device keeps 128 MB, not design
  3.5's 384 MB desktop figure. One world's first visit holds about 25 MB (ten tiles at 1.55 MB, the atlas 2.9 MB, the
  plate run 6.4 MB on Earth); after six or seven worlds the first one's atlas and tiles are pushed out and a return
  re-runs its chain. Told the kept-results store thread (its budget).
- **The register still cuts six faces of its own** (season-free, the globe's are seasonal). Sharing them needs a
  tile split into a season-free part (heights, craters, ground) and a seasonal part (snow, frost, sea ice, then the
  colours), which would also make a clock step through the year redraw only the seasonal part. A refactor of
  `Atlas::build_in`, worth its own package (GA3).
- What is left in a tile is real per-sample work: the snow year at each land sample (12 % on Earth: an `exp` and
  an `erfc` per season), libm's `exp`, `tan`, `atan`, `pow`, and the tile's SHA-256 (the agreed hash family).
