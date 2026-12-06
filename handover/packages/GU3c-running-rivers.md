# GU3c Running rivers (kernel and table side)

Thread "Add running rivers to the ground" (6 Dec 2026). Design `design/SSE4-ground-up-close-design.md` section 4.2:
"channel rows sized by lookup from the drainage the kernel already routes, rescaled for gravity and liquid, with dry
beds on worlds whose drainage is old. No new flow run." Follows GU3b (`packages/GU3b-big-landforms.md`).

Split agreed with GU2 ("Build detailed ground down to centimetres"): this package is kernel and pack only and
touches nothing in `packages/renderer`; GU2 carves the channel, draws the flowing liquid and the dry beds from the
list below. The kernel's tiles do not change here.

## What it does
- The atlas keeps the wear's drainage net (`crates/sse-surface/src/rivers.rs`, a child of the atlas module):
  receiver, main donor, mean discharge of the last wet epoch, a bed flag (land, not a lake or filled pit, drained
  past the wear's river threshold, wet at some time), the wear's own "river now" flag, and Myr since the last wet
  epoch. A world never wet has no net.
- `read_ground_character`'s site read gains `rivers`: the drainage lines that cross the window (`site.radius_m`),
  clipped to it with one vertex past each edge.
  - Per river: `id` (the plate cell where its stem ends, the same from any window), `joins` (the river it flows
    into), `state` ("flowing", "frozen", "dry"), `style` ("steep", "braided", "meandering", "straight"), `liquid`
    (the kernel's name, as at the read's top level; none in a dry bed), `dry_for_myr` (dry beds), `slope`.
  - Per vertex, downstream order: `lat_deg`, `lon_deg`, `z_m` (water surface on the tiles' datum; a frozen
    river's ice top; a dry bed's floor), `bank_m` (floor ground at the line), `width_m` and `depth_m` (the water
    now), `channel_width_m` and `channel_depth_m` (bankfull), `speed_m_s`, `heading_rad` (downstream, radians
    anticlockwise from east), `discharge_m3_s` (now) and `channel_discharge_m3_s` (bankfull), `bed_grain_m`,
    `bed_moving`.
- The line: from a drainage cell to its receiver, a vertex per floor spacing, each moved up to 400 m sideways onto
  the lowest floor ground (tapered to the cell points so confluences meet). A river ends at its mouth (the first
  point under the sea). The water never rises downstream: where the floor climbs along the line it holds level and
  the channel cuts down.
- Sizes: bankfull = 4 × the mean flow (fudge `GU3c-bankfull`); width and depth by Parker et al. 2007, which carry
  gravity (B, H ∝ Q^0.4 g^-0.2); the water below bankfull by Leopold and Maddock's at-a-station powers (0.26,
  0.40); speed = Q / (w h). Style by slope: steep above 3% (Montgomery and Buffington 1997), braided above Leopold
  and Wolman's line, meandering below half of it, straight between (`GU3c-style`). Channels under 0.5 m wide are
  left to the rills.
- Liquid: the freezing point and density come from the climate's own substance table (the sheet's triple point and
  condensed density), no second liquid table. Frozen only where the warmest season stays at or below freezing.
  The liquid enters the Shields stress H S / (R D), R = ρ_grain / ρ_liquid − 1 (Burr et al. 2006): ice grains in
  methane move where rock in water would not. Parker's geometry itself has no liquid term (rough turbulent flow).
- Settings: `packs/base-surface/ground.json` section `rivers`, struct `ground::RiverSettings`.
- Fix found on the way: `Atlas::heights` / `height_at` (paths, cave entrances, landform headings) left out GU3b's
  stamps that `build` adds. It now sums them as `build` does.

## Numbers seen (quick survey, the kernel's fixture seed)
- Earth: 71 drainage cells carry a channel (plate grid 32 per face, cells about 300 km). The fixture case at
  20.2606 N, 106.8763 E: one meandering river, 5,650 m³/s mean, 575 m wide and 7.6 m deep now in a channel 825 m
  by 13 m, 1.3 m/s, sand-sized bed not moving at bankfull. Each site read about 17 ms.
- 100 m³/s on 3 cm gravel at Earth's gravity: 41.8 m by 1.52 m (Parker's own example scale); at Titan's gravity
  both grow by about 1.5.

## Honest gaps
- Titan and Mars get no rivers from the survey today: `survey_world` wears every world with a steady water
  history from the body's `oceans`, and neither fixture has any. So Titan's methane never runs over its ground in
  the wear, and Mars has no wet past there. Dry beds work (unit test on the S3 wear golden's wet-past Mars) but
  wait for a survey water history (the air-that-ages track, AG) to show on Mars.
- The floor's relief never saw the river (`GU3c-snap`): Earth's fixture river climbs 26 m of floor in 5 km, so its
  channel sits up to 32 m below the banks. Next step: stamp river valleys into the kernel's heights along the line,
  and make rivers wider than the floor water cover in the tiles (design 4.2's last bullet).
- No season on the clock: discharge is the last wet epoch's mean.
- A GM pin settles before the stamps are added (`with_layers` runs before `with_landforms`), so a stamp on a pin
  moves its height. Seen, not fixed.

## Goldens
- Core: no line moved.
- Area `ground`: every site read gained `rivers` (empty except the new Earth case, appended). Area `landforms`:
  its site reads gained `rivers: []`; nothing else moved.

## Checks
- `cargo fmt`, clippy `-D warnings`, `cargo test --release -p sse-surface -p sse-kernel` (all pass, goldens included), `registers.py --check`, `audit-matter.py --closed`, `audit-side-doors.py --check`,
  `citations.py --check` (no new misses).
- Tests in `crates/sse-surface/src/rivers_tests.rs`: Parker's sizes and gravity, style by slope, a dry world keeps
  its beds (and a world never wet has no net), Earth's river at a site (downstream order, water under the banks
  and never uphill, the same river and vertices from a window 1 km along it); `census_of_rivers` (ignored) lists
  the fixtures.

## Browser check under its wait (6 Dec)
- The CI job "wasm (node + browsers)" timed out in WebKit (120 s wait) on main from the GU3 merge (714115c9) on;
  Chromium and Firefox pass identically. Measured: GU3b's stamping costs under 16 ms a tile; the time is the
  whole run (here in Chromium: engines 17 s, core contract 30 s, the 26 area files 37 s one after another, ground
  6.5 s and landforms 4.0 s of them), sitting near the limit with large run-to-run spread on CI.
- `tests/harness/harness.js` now runs the area files on up to three extra workers beside the core run (each area
  already had its own fresh kernel, so no response changes). Chromium here: 81 s to 52 s. A changed golden line
  still fails (checked by editing one landforms line: "differ at landforms:3"). The wait and the checks are
  unchanged.
