# GU1: sky with dust at the ground

Track GU (`design/SSE4-ground-up-close-design.md`, section 5 and the GU1 row of section 8). Accepted by Alex 5 Dec 2026
("All sounds good"). Built by the thread "Build the dusty sky at ground level", 5 to 6 Dec 2026, on main d1fab5ae.

## Where it started

Land drew its own closed-form single Rayleigh sky (`surface-sky.ts`), no aerosols, no multiple scattering, and lit the
ground with half of what the sun's beam lost. The end-to-end check of 5 Dec (`sse4/audits/end-to-end-gaps-2026-12-05.md`)
saw Mars at midday under a dark blue sky. The design assumed the weather op already carried Mars's dust; it carried
dust only inside dust storms (`formations.rs`, about six regional storms a year and a global one in a third of years),
so on most days Mars's air was clean CO2.

## What changed

**Kernel (weather crate only).** `weather_formations.dust.background_optical_depth` (0.5 at 550 nm, Lemmon et al. 2015's
MER record; fudge row `GU1-background-dust`): every cell of a dry thin-air world with solid ground carries that dust,
with the storms' colour and grain size (now one constant, `DUST_COLOUR`). Test
`dry_thin_air_worlds_keep_their_everyday_dust` (red with the pack row removed: every cell 0). Golden: only Mars's field
hash in the weather crate's own `tests/golden/weather.json` moved; no contract line, core or area, moved (`cargo test -p
sse-kernel` green unchanged).

**Renderer.** `renderer/src/ground-air.ts`, new:
- `hazeAt`: the weather op's cell nearest the site, read as PQ4's haze (depth, albedo per colour from the aerosol's
  colour), plus `grainPhase` when most of the depth has a grain size.
- `grainPhase`: two Henyey-Greenstein lobes per colour. Diffraction carries half of a large grain's extinction (van de
  Hulst), so a share 0.5/ω of the scattered light, in a lobe as wide as the Airy disc for that grain and wavelength;
  the rest in a broad lobe of 0.4 (fudge row `GU1-grain-phase`, until grain phase tables, ask K-e). Mars dust comes
  out g = 0.63, 0.67, 0.76 (red, green, blue), inside the measured 0.6 to 0.76. Blue's lobe is narrower and less
  absorbed, so the blue glow round Mars's setting sun appears from the grain size alone.
- `groundAir`: Hillaire's tables (`airLuts`, unchanged) with the haze, plus a 40 × 8 table of the sky's light on level
  ground by sun height and ground height, each entry a cosine-weighted hemisphere of the same march. About 200 to
  300 ms on the processor, once per world and day (soft target; logged by the test).
- `scatterAlong`: the march the shader runs (steps crowd toward the eye, s ∝ t²; heights by the precision-keeping
  form r − r0 = (s² + 2 r0 s μ)/(r + r0)).
- `adaptedExposureIn`: the eye's adaptation on the same tables, with the sky's hemisphere mean, not a zenith sample.

`gpu-surface.ts`: the sky dome, the star's disc, the stars' dimming, sunlight, sky light, the mirrored sky on the sea
and aerial perspective all read the tables (16 steps for the sky, 8 for the ground and the sea's reflection). New
optional `SurfaceFrame.air`; the old uniforms (`uTau`, `uTauEye`, `uK`, `uH`) are gone. `throughAir(lit, p)` split out
for GU2. The closed form stays in `surface-sky.ts` for the canvas tier, tests and the aurora's dimming.

`Surface.svelte`: reads the weather at the site (`readAirTiles`, 16 cells a face) when it has air, builds the tables,
sends the haze with the landing so a player's seat draws the same sky (`LandingShow.haze`), and says so in the HUD.

The design's "small sky picture and small volume" (second push, after CI's software-drawn landing check timed out:
the per-pixel march made Land 3.6 times slower than main there): `ground-air.ts viewTables` runs the march once on the
processor for every direction from the eye (64 zenith rows crowded to the horizon by 24 bearings off the sun), giving
the whole ray (the sky) and 16 distance slices out past the horizon over 10 km hills, phase left out so the tables stay
coarse and the sun's glow stays sharp. About 25 ms, again only when the eye rises a two-hundredth of a scale height or
the sun moves 0.03°. Light tables are kept over their peak so half floats hold twilight. The shader reads the sky per
pixel and the air before the ground at the mesh's corners, carried across faces. Land on software GL went from 0.8 to
2.4 frames a second (main 3.0). Checked against the march to 6% (sky and ground at 30 m to 40 km, sun 50° to −10°, read
through half floats).

## Checks

- `packages/renderer/test/ground-air.test.ts`: grain lobes and their mean asymmetry; ray geometry; nearest cell; on
  catalogued Sol through the kernel, Mars on day 0 has τ 0.5 sized dust at the site, a noon sky red over green over
  blue, blue round the setting sun and tan 30° from it, about 100 times the clean-CO2 sky; Earth's sky blue; the Moon
  black with sunlight unchanged; the eye's exposure never falls as the sun sinks.
- The Mars test is red without the kernel row (no haze at the site).
- Headless Chromium (WebGL2), screens in project files `sse4/handover-screens/GU1-screens/`: Mars midday tan sky over
  brown ground, late afternoon darker tan, before dawn dark. Two faults found and fixed by looking: the sky-light table
  stopped at a sun 11.5° below the horizon, so the ground kept twilight light all night (and the night-adapted eye made
  it glow); and a zenith sample for the eye's adaptation swung with the dust's forward lobe, drawing Mars darker at noon
  than at dusk.

## Follow-up: the eye adapts to what is in view (6 Dec)

Found by "Build ground materials and rocks" on the RTX 4070 and reproduced headless on main: Mars at dusk drew brighter
than at noon (mean grey 160 to 170 against 130 to 150; Earth's sea likewise). The eye's rule opened by how much darker
level ground of albedo 0.1 had become, about one over the sun's height, while the sky's glow and slopes facing the low
sun stayed bright. Now `adaptedExposureView` takes the log-average luminance of 24 looks over the view (`viewLooks`:
rays to the kernel's ground or the sky, a sea mirroring the sky) and maps it to a key that falls as the light falls
(Krawczyk et al. 2005), using the star's real illuminance (`sunLux`). Headless after: Mars dusk ground darker than
noon, the sky by the sun bright; Earth dusk 53 to 87 against noon 106 to 126. Unit test: for level ground, a slope
facing the sun and the horizon, the ground never reads brighter than at noon as the sun sinks to −8°, a 4° sun reads
dimmer, twilight dim; the old rule fails it. The materials' fine relief is still unshadowed at grazing sun; that
thread adds Hapke roughness shadowing (agreed). Fudge row `GU1-eye-in-view.md`.

## Follow-up: wet worlds' everyday haze (11 Dec)

Found by "Build one lighting system for all" on the RTX 4070: Earth's sand in shade under a low sun drew near black.
Not the shader: the ground's sky light comes from the ground-air table, and the weather gave a wet world no aerosol at
all outside smog, plumes and spray in wind, so the table was Rayleigh only. Measured on the table before the change:
the sky lit level ground at 0.044 of the sunlight in green under a 16° sun (0.064 of the sun's own light at the
ground, sky over direct beam 0.23); measured clear skies at that height send a third to a half of the light on the
ground.

The fix is the wet side of the same weather row as Mars's everyday dust: `weather_formations.everyday_haze`
(`crates/sse-weather/src/formations.rs` `imprint`), land 0.08 and sea 0.05 at 550 nm, fine grains (0.15 µm, one grey
lobe), single-scattering albedo 0.95, on every cell of a world with a surface liquid and solid ground, weighted by the
sea share where no map is given; spray in wind comes on top. Cited (Holben et al. 2001; Kaufman et al. 2001; Smirnov et
al. 2009; Dubovik et al. 2002), fudge row `GU1-everyday-haze.md`. Kind `haze`, so the forecast's dust warnings and
the "in the air" line (over 0.3) stay quiet; visibility in the forecast falls from 50 km to about 34 km. With it the
table gives about 0.07 at a 16° sun (sky over direct beam about 0.5). No shader or brightness changed.

Goldens moved on purpose: `tests/golden/weather.json` and `weather-storms.json` (the four wet fixtures' fields: Earth,
Titan, the locked temperate world, the fast-spinning Earth; Mars and the dry worlds unchanged). Tests: sse-weather
`wet_worlds_keep_an_everyday_haze_between_rains` (red with the rule switched off) and an Earth assertion in the GU1
Solar System test (haze at the site at least 0.04, sky on the ground under a 16° sun above 0.055 in green). That
test's Earth site, read with no map, already held about 0.2 of spray on day 0 (the sea share times the wind's spray), so
the shade went black on calm days and on land read with a map; the Rust test is the one red without the row.

Left for later: each source from the world's own state (salt from sea and wind, dust from dry bare ground, sulphate from
volcanoes and life, organics from plants) against rain-out from its own rain; a scale height of the haze's own (it
shares the gas's, about four times too tall on Earth); a dry world with thick air (no row gives it dust yet).

## Not done, honestly

- The blue sunset glow is checked in numbers, not seen: the headless runs could not turn the camera toward the setting
  sun. Thirty-second eyeball for Alex: Land on Mars, Dusk, turn to face the sun.
- Earth's sky over a sea reads paler than real: the weather puts sea spray of τ up to 0.3 with no grain size, so it
  scatters with the grey lobe. A size for spray (sse-weather, K-c) would sharpen it.
- System True's rim still uses the grey haze lobe (`gpu-air-shell.ts`).
- Real-GPU (AC-ProArt) look and timings not taken.
