# JB1 and JB2: jets that hold a giant's eddies

Design: `handover/design/SSE4-jet-barriers-design.md` (track JB), sections 4 and 8. Status rows: `handover/status/true-air.md`. The coordinator's call (1 Dec): build JB1 then JB2; JB3 to JB5 wait on Alex's answers to the design's questions 3 to 5.

## Why

WS5d's still washed out Jupiter's and Saturn's bands: the kernel's eddies carried cloud 5 to 17° across the jets within one cloud life (`packages/WS5.md`, round 6). Real jets are mixing barriers (Young, Read and Wang 2018, doi:10.1016/j.icarus.2018.12.002). Stirring landed off (`true-air.ts` `STIR_BY_DEFAULT`); this package is the physics fix.

## JB1: the kernel

- **Blocks** (`packs/base-physics/formulas/weather.json`):
  - `sse.weather.jet_vorticity_step`: |2Ω(sin φn − sin φs) + ζn − ζs|, the change in absolute vorticity across a jet.
  - `sse.weather.barrier_hold`: an eddy of core vorticity 4√e u / W crosses a jet only if it is at least the jet's step (Dritschel and McIntyre 2008, doi:10.1175/2007JAS2227.1). The threshold of one is smoothed from 0.9 to 1.1 (parameters `threshold_low`, `threshold_high`).
- **`sse-weather/src/barriers.rs`**:
  - Jet cores are the turning points of the eastward wind with latitude, found every 0.01°. Jupiter's sit at ±asin(k/13), except the last, which the polar-jet blend pulls to 66.86° from 67.38°.
  - Each core's step is read a quarter of the way to the neighbouring cores on each side, as the designer's scratch runs did. The design text says "half way" with w = δ/2; the design thread has been told.
  - The taper width is the mean of the two quarter-spacings.
  - Each eddy is held by the nearest four cores within its reach (three radii) plus two widths.
- **The carrying** (`stirred.rs` `eddy_sum`): each eddy's stream function is multiplied by B = Π[1 − h exp(−((φ − φj)/w)²)]. Its winds become u·B − ψ dB/dy east and v·B north, still non-divergent. On a fully held core no wind crosses the line.
- **Tables**: the flow and carry tables carry `cores` and `eddy_holds`, so the renderer sums the same winds.
- **Fudge row**: "A held jet as a taper on the eddy's stream function" (`docs/fudges/0290-…`). It is a kinematic form of the threshold, not the fluid equations.

## JB2: the renderer

- `stirred-carry.ts` `holdFactor` is the kernel's `hold_factor`; `eddySum` applies it as the kernel does.
- `stirred-pack.ts` packs each eddy in five texels (`EDDY_TEXELS`): the two it had, then the holding cores' latitudes, widths and holds (four slots; empty slots hold nothing and are one degree wide).
- `stirred-gpu.ts` applies the product of the four slots and its slope in the eddy loop.

## Checks

| Check | Result |
|---|---|
| Jupiter's cores are its jets, each with a step; eastward steps exceed westward | pass |
| A fully held core zeroes the stream function; three widths away the eddy is itself | pass |
| The hold is 0 at 0.8 of the threshold, 0.5 at it, 1 at 1.2 | pass |
| Jupiter, 32 parcels at 15 to 45°, one life (32.1 days): crossed an eastward jet | 0.00% (6.07% with no hold) |
| Colour kept at 15 to 30° | 0.923 (0.625 with no hold) |
| Heat ×100, same span: crossed an eastward jet | 29.6% (4,845 of 9,065 holds full): the hold follows the eddies' strength |
| No heat: the carrying is unchanged, to the bit | pass |
| Twin's winds beside held jets on Saturn (80 places in the fixture), within 1e-3 m/s of the kernel's | pass; the twin with no hold is off by over 0.1 m/s there |
| Core golden lines (`tests/golden/contract.jsonl`) | unchanged; two new reach lines (area), the flow digests in `weather-giants.json` (area) and the carry fixture move |

The suite test uses 32 parcels so a debug build runs it in a few seconds. The design's count of 5,000 is `jb1_five_thousand_parcels` (ignored; release build, about ten minutes).

**The design's count, run 1 Dec (release, 538 s):** Jupiter, 5,000 parcels at 15 to 45°, one life of 32.1 days. 0.00% crossed an eastward jet (14.81% with no hold). Colour kept at 15 to 30° was 0.952 (0.550 with no hold, the design's "0.55 today").

## Not done here

- Stirring is still off. It goes on after a look on AC-ProArt with it forced on.
- JB3 to JB5 (stir horizon, real ages, mixed face, speed bar) wait on Alex.
- Eddy power from Cassini's measurement (Galperin et al. 2014) is its own package after this one.
