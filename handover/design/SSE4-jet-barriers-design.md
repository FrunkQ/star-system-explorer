# SSE4: jets that keep a giant's bands, and a stirred picture that is quick (track JB)

Status: **ACCEPTED in parts, 1 Dec 2026.** Questions 1 and 2 settled yes by the coordinator as routine change (14:01 UTC); questions 3 to 5 answered by Alex (19:25 UTC, "Yes, plus long exposure"). At 19:31 to 19:34 UTC Alex asked for a shader to be tried against the trace, with clouds that roll in real time: that is section 12, added the same evening, and it changes the order of the packages (section 7). First written as a proposal. Written for the coordinator on Alex's rule of 1 Dec ("lean into the real science IF PRACTICAL (in a browser)": quick sums per planet are fine, deep iterative analysis is not). Design only; nothing here is built. JB is a code only, never shown in the product. The questions for Alex are in section 9.

Read with: `SSE4-stirred-clouds-design.md` (track WS, accepted 27 Nov; this note changes its sections 3.3, 3.6 and 6), `SSE4-cloud-renewal-rising-air-note.md`, `handover/packages/WS5.md` ("The sixth round"), `crates/sse-weather/src/eddies.rs` and `stirred.rs`, `packages/renderer/src/stirred-*.ts`.

**On sources.** The paper search is back. Section 11 lists what was searched on 1 Dec 2026 and how far each paper was read (abstracts and the excerpts the search returns, not whole papers). Every kernel figure in section 3 was measured on main's own code on 1 Dec; the scratch code and the full results are in project files at `sse4/patches/jet-barriers/`.

---

## 1. The short answer

1. **The bands wash out because nothing in the kernel stops an eddy sitting astride a jet.** Eddies are placed anywhere in a band, edges included, and each one's winds reach three of its radii. In one cloud lifetime on Jupiter (32 days) a quarter to four in ten of all cloud parcels cross a jet, one in ten to one in five cross an eastward jet, and between 15° and 60° only 0.29 to 0.55 of the band colour is left (section 3).

2. **The kernel's overall mixing rate is right. Only where it mixes is wrong.** Averaged over the globe the kernel's Jupiter spreads cloud north and south at about 2.5 × 10⁶ m²/s. The measured figure for Jupiter is 1 to 7 × 10⁶ m²/s (Cabanes et al. 2020, in line with the comet debris of 1994). So this is not a case for weaker eddies. The real planet does the same amount of mixing, but inside the bands and not across the jets.

3. **The missing cause is the jet's own step in vorticity.** A jet is a sharp step in the air's spin (its potential vorticity). A vortex can push through that step only if its own vorticity is at least as large as the step (Dritschel and McIntyre 2008: the threshold is one to one, sharp to about 10 per cent). Weaker vortices only make the jet wobble. Both eastward and westward jets hold in this way (Beron-Vera et al. 2008).

4. **One rule, two small blocks, no tuned number.** Each jet's vorticity step comes from the jet table the kernel already has. Each eddy's vorticity comes from its speed and size, as the tearing rule already works it out. Where the step is the larger, the eddy's flow is brought to nothing along that jet's core line, so no cloud crosses there. Where the eddy is the stronger it passes through, as today. The winds still come from one stream function, so cloud is neither piled up nor thinned.

5. **Tried on the kernel's own Jupiter, it works.** Band colour kept rises to 0.94 to 0.96 from the equator to 30° and 0.81 from 30° to 45°. No parcel in 5,760 crossed an eastward jet below 45°. Poleward of about 50° the jets weaken and the eddies win, so the bands fade into folded cloud, which is what Jupiter does near its poles. Saturn's bands hold as well. Neptune is unchanged; its picture was already right.

6. **Speed: today's still is deep iterative work, and most of it is thrown away.** It follows every pixel back for two cloud lifetimes (about 1,900 steps a pixel on Jupiter, 23,600 on Saturn). Cloud older than about four doublings of stretch is finer than a pixel and is read as a local mean anyway. So: follow each pixel back only that far (about 16 days on Jupiter, 60 on Saturn), and give the older cloud its mean directly from one quick sum per giant (section 5). That sum is a few milliseconds and is also the right first picture on every device.

7. **What a stirred picture should cost: about 5 seconds on a desktop graphics card and 10 on a laptop's built-in one, in the background, with no freeze a person can feel.** Five seconds is the bar the world pictures design sets for a sharp world. By estimate the changes in section 5 bring Jupiter from 172 s down to 3 to 11 s on the RTX 4070, and Saturn from 330 s down to 2 to 7 s; the built-in Radeon takes about twice as long. The low ends need every saving in 5.5. Estimates only: package JB4 measures them. If a device cannot meet the bar it keeps the quick-sum picture, which already has true bands, and the stirred one becomes a long exposure there (question 4).

8. **Five small packages** (section 7). None moves `tests/golden/contract.jsonl`. Stirring stays off (`STIR_BY_DEFAULT`) until JB2's pictures have been seen on AC-ProArt.

---

## 2. What the papers say

| Finding | Source | Read |
|---|---|---|
| Jets are steps in potential vorticity. Mixing is strong between the steps and weak across them, and that sharpens the jets further. A vortex gets through a step only if its vorticity contrast is at least the step's: "substantial penetration requires Δq_vortex ≳ Δq_barrier, with an accuracy or fuzziness of order 10%" for vortices about a deformation radius across | Dritschel and McIntyre 2008 | abstract |
| In a model of Jupiter-like jets "both eastward and westward zonal jets serve as robust meridional transport barriers", the westward ones even though the vorticity gradient across them is small | Beron-Vera et al. 2008 | abstract, introduction excerpt |
| Jupiter's vorticity is close to piecewise constant, with the steps at the eastward jets, and one backwards step at a westward jet (20°S, beside the Great Red Spot) | Marcus and Shetty 2011 | abstract |
| Jupiter's power into its eddies is 0.5 to 1.0 × 10⁻⁵ W/kg from Cassini's cloud winds. Its north-south spreading rate agrees with the comet debris of 1994 and the 2009 impact | Galperin et al. 2014 | abstract |
| North-south spreading: 1 to 7 × 10⁶ m²/s on Jupiter, 1.1 to 1.6 × 10⁶ on Saturn. Saturn's turbulence is about four times weaker than Jupiter's | Cabanes et al. 2020 | abstract, excerpt |
| Mixing across a jet is cut down wherever eddies move relative to the jet's wind; a closed formula gives the cut | Ferrari and Nikurashin 2010; Klocker et al. 2012 | abstracts |
| Which way air rises in belts and zones is unsettled (two stacked circulations are proposed) | Fletcher et al. 2020 | abstract |

Two things follow. The barrier is a property of the jet, compared with a property of the eddy: it is physical state, with no class or name in it. And a rule that only weakened the eddies would be wrong, because the measured mixing rate is already matched (section 1, point 2).

---

## 3. What the kernel does today, measured

Main at `2cc6954f`, Jupiter fixture, day 1000. 5,760 parcels (every half degree of latitude, 16 longitudes) followed back for one cloud lifetime with the kernel's own winds (`Carrier::step`). "Colour kept" is how much of the band pattern survives: 1 means every parcel came from its own colour, 0 means fully mixed. The patch applied to the kernel is `sse4/patches/jet-barriers/jet-barrier-scratch.patch`; all runs are in `runs-2026-12-01.txt` beside it.

**Jupiter, 32 days (one lifetime). Colour kept, by latitude:**

| Run | 0 to 15° | 15 to 30° | 30 to 45° | 45 to 60° | 60 to 75° | Crossed an eastward jet, 15 to 45° |
|---|---|---|---|---|---|---|
| A. Today | 0.70 | 0.55 | 0.35 | 0.29 | 0.19 | 10 to 21% |
| B. Eddies drift as waves (the Rossby drift the WS design left for later) | 0.90 | 0.82 | 0.55 | 0.35 | 0.15 | 2 to 10% |
| **C. The barrier of section 4** | **0.94** | **0.96** | **0.81** | 0.49 | 0.32 | **0.0%** |
| D. B and C together | 0.96 | 0.95 | 0.80 | 0.57 | 0.24 | 0.0% |
| E. Barrier at every jet whatever its strength (not physical; for comparison) | 0.94 | 0.96 | 0.92 | 0.93 | 0.88 | 0.0% |
| F. D, with eddy power at Cassini's measured figure (question 2) | 0.96 | 0.96 | 0.96 | 0.84 | 0.61 | 0.0% |
| G. Measured eddy power alone, no barrier | 0.75 | 0.67 | 0.58 | 0.51 | 0.54 | 6 to 16% |

**Saturn, the first 60 days of its 336-day lifetime:** today 0.77, 0.75, 0.67, 0.50, 0.44; with the barrier 0.96, 0.97, 0.95, 0.75, 0.85.

**Neptune, 13 days:** 0.98 to 1.00 everywhere, with or without. Its eddies are slow (under 6 m/s) under 400 m/s winds.

What the runs say:

- **C is the fix.** The wave drift (B) helps at the eastward jets only, and adds almost nothing once the barrier is in (D against C). It stays where the WS design put it, as a later package (WS9).
- **Weaker eddies alone do not hold the bands** (G).
- **The fade towards the poles is physics, not a fault.** The kernel's jets weaken with latitude and the vorticity steps fall from about 10⁻⁴ s⁻¹ at 13° and 23° to 1.2 × 10⁻⁵ at 50° and 4 × 10⁻⁶ at 67°. Eddies carry 1.3 to 2.1 × 10⁻⁵. So the barriers go between 45° and 67°. Real Jupiter's bands also give way to folded cloud at high latitude. Where exactly depends on the eddy power (F), which is question 2.
- **Step sizes found:** eastward jets 0.9 to 1.3 × 10⁻⁴ s⁻¹ below 45°, westward jets 2.5 to 4.7 × 10⁻⁵. Westward jets hold more weakly, as the papers have it.

---

## 4. The model

Symbols as in the WS design. `q = f + ζ` is the absolute vorticity of the zonal wind: `f = 2Ω sin φ` and `ζ` from `zonal_vorticity`.

### 4.1 A jet's step

A **jet core** is a turning point of the eastward wind with latitude (a fastest or slowest point), read from the jet table. Any wind profile gives them: banded jets, the equatorial jet, the polar jet.

```
step of core j     Δq_j = | q(φ_j + δ_j) − q(φ_j − δ_j) |
```

`δ_j` reaches a quarter of the way to the neighbouring core on each side (an eighth of a band where bands are even), taken separately north and south where the spacings differ; the outermost cores use their one neighbour's spacing. On a sinusoid of jets this is about 1.4 times the peak shear plus the planet's own share `β · 2δ` at an eastward jet, and minus that share at a westward one. The cores are the turning points themselves, not `asin(k / j)`: on Jupiter the last core before the polar jet sits at 66.9°, pulled from 67.4° by the polar jet's blend. Block: `sse.weather.jet_vorticity_step`. (Corrected at build, JB1: the scratch runs measured this quarter-spacing; the first text said half way.)

### 4.2 Whether it holds an eddy

```
eddy's vorticity   ω_e = 2 √e · u / R            (the Gaussian vortex; already used by torn_by_shear)
hold               h = smoothstep( (Δq_j / ω_e − 0.9) / 0.2 )       0 below 0.9, 1 above 1.1
```

The 0.9 and 1.1 are Dritschel and McIntyre's threshold of one with its 10 per cent fuzziness. They are block parameters with the citation, editable like any other. Block: `sse.weather.barrier_hold`.

### 4.3 What a held jet does to the eddy's winds

The eddy's stream function is multiplied by a factor that falls to `1 − h` on the core line:

```
ψ_e′(φ, λ) = ψ_e(φ, λ) · Π_j [ 1 − h_j · exp( −((φ − φ_j) / w_j)² ) ]        w_j = δ_j (the mean of the two sides)
```

over the nearest cores within the eddy's reach plus two taper widths (four at most). (Corrected at build, JB1: the first text had w_j = δ_j / 2; the scratch runs measured w_j = δ_j.) The winds are taken from `ψ_e′` as from any stream function (east `−∂ψ/∂y`, north `∂ψ/∂x`), so:

- carrying still keeps area, to rounding;
- on a fully held core the eddy blows no wind across the line at all. The line is a wall for cloud, and the wall is the jet's own stream line;
- beside the wall the eddy's wind turns to run along the jet. That is the wobble and the scalloped edge a real jet shows;
- a core that does not hold (`h = 0`) changes nothing.

This is the kinematic form of the threshold, not a solution of the fluid equations. It goes in the fudge register as "a held jet as a taper on the eddy's stream function", with what the right answer would be (the eddy's vorticity inverted with the step in place). It replaces the WS design's risk 5 ("eddies sit inside bands by placement, which is not the real barrier").

### 4.4 What is left alone

- **Named storms.** The rule is written for any vortex, but JB1 applies it to eddies only. The great ovals' sizes and places belong to the thread "Draw Jupiter's storms and cloud colours" (PQ13, PR 842), and a storm already shields the eddies from its own cloud. Whether a great oval should also respect an eastward jet is put to that thread, not built here.
- **Eddy speeds, sizes, counts, lives, tearing.** Unchanged. So are plumes and the renewal time.
- **The polygon.** Its jet is a core like any other, with the distance taken from the polygon's edge as WS1 has it.

### 4.5 "Why does it look like this here?"

One more number for the WS6 sentences, from the same blocks: each jet's step against the eddies' vorticity.

> **Jupiter, 23°N.** "The bands hold here. The jet's step in vorticity is six times what the eddies carry, so they cannot cross it; they stir the cloud inside each band and scallop its edges."

> **Jupiter, 65°N.** "No bands here. The jets are weak this far north and the eddies carry four times their step, so cloud is folded across them."

---

## 5. Making the picture quick

### 5.1 Where the time goes (WS5, sixth round, AC-ProArt)

**Measured since (stirring thread's profile, main `dbe3e2c0`, RTX 4070, 1 Dec evening): the table below and 5.6 understate today's cost.** P1 (decks from the gas mix) doubled Jupiter's cloud lifetime to 64.5 days, and the step fell to about 900 s, so Jupiter now asks 12,336 steps a pixel (Saturn 40,642) and takes 191 s. Of that, 189 s is the GPU carry: about 86 s of GPU work (7 ms a step for 524,000 pixels) and about 100 s of waiting (a readback after every batch, 44 s; a frame's wait after every batch, 48 s; shader compile 12.5 s). The kernel's table, the packing and the composing are 2 s together. The storms' share of a step is not known, so 5.6's halving for storms is unconfirmed. With one path to a 24-day horizon Jupiter is still about 2,300 steps, 16 s of GPU work, before a step of its own for each pixel and the coarser grid.

| | Cloud lifetime τ | Steps a pixel (two legs) | RTX 4070 | Radeon 890M |
|---|---|---|---|---|
| Neptune | 13 days | about 2,600 | 18 s | 34 s |
| Jupiter | 32 days | 1,910 | 172 s | 324 s |
| Saturn | 336 days | 23,640 | 330 s | 580 s |

Each step sums about 20 eddies and up to 64 storms, four times over, for half a million pixels. That is deep iterative analysis by Alex's rule. Three things in it are waste:

- **Old cloud is followed exactly and then averaged.** The paths are chaotic (a nudge of 0.00001° moves the older generation by 3.5°), and cloud stretched finer than a pixel is read from the face's coarser levels, as a mean.
- **Every pixel pays for every storm**, though most pixels are near none.
- **Every pixel takes the smallest step any place on the globe needs.**

### 5.2 Follow the young cloud only

The kernel gives one new number per giant, the **stir horizon**:

```
a_h = min( n_d · t_double ,  2 τ )
```

`t_double` is how long the eddies take to double a line's length (from the eddy speed and size blocks; the kernel measured 2.8 to 5 days on Jupiter in WS4). `n_d` is the number of doublings between a band's width and one pixel of the face (about four on a 1024-wide face). By hand: Jupiter about 16 days, Saturn about 60, Neptune 26 (its cap, which is as far back as today's picture reaches; its eddies barely fold cloud inside a lifetime). Block: `sse.weather.stir_horizon`.

**As built (JB3):** `t_double = ln 2 / λ` with λ the eddies' own strain from their size and speed, Σ share · u / (W/2) over the size classes, averaged over the bands (measuring it on the kernel's paths took about 100 s on Jupiter, too slow to run per world; the closed sum is within 2× of the paths' own: Jupiter 3.7 days against about 7). `n_d = log₂(mean band width / one pixel of a 1,024-pixel face)`. On main with EP1:

| | doubling | horizon a_h | τ | old share e^(−a_h/τ) |
|---|---|---|---|---|
| Jupiter | 3.1 d | 13.1 d | 64.5 d | 0.82 |
| Saturn | 11.1 d | 49.1 d | 56.7 d | 0.42 |
| Neptune | 13.2 d | 26.6 d (2τ cap) | 13.3 d | 0.14 |

Pixels are followed back to `a_h` and no further.

### 5.3 Ages as they really are

Cloud is lost at the rate `1/τ` (the two causes in `renewal_s` are already added as rates). So the cloud on show has ages spread as `e^(−a/τ) / τ`, most of it young. The WS design's two generations on a lattice of dates were a stand-in for this, and its own note (WS3b, question 2) names this spread as the better physics.

With one path per pixel the spread is nearly free, because the path passes through every age on its way back:

- **Young cloud, ages 0 to `a_h`:** the face is read at `K` points along the path (three as built, pack `stirring.stir_reads`, each at the middle of an equal slice of `[0, a_h]`), each weighted by its exact share of `e^(−a/τ)`.
- **Old cloud, older than `a_h`:** its share is `e^(−a_h/τ)` (0.82 on Jupiter, 0.42 on Saturn, 0.14 on Neptune as built; the table in 5.2). It is read at the path's end from the **mixed face** of 5.4.

The lattice, the per-band offsets and the second leg all go. The picture is still a pure function of the date. The faint doubling the WS design feared (its risk 4) goes with them.

### 5.4 The mixed face: one quick sum per giant

Cloud older than the horizon is, by the definition of the horizon, stirred finer than a pixel. What it shows is the mean of where it could have come from: spread right round its band by the shear, and north and south by the eddies as far as the jets let it. With renewal at rate `1/τ` that mean, `P`, solves one equation in latitude:

```
P(φ) − τ · (1/cos φ) d/dy ( cos φ · K(φ) · dP/dy ) = S̄(φ)
K(φ) = Σ_sizes c_K · area share · u · L · B²,   L = min( u / |ζ(φ)| , W/2 ),   B = Π_j [ 1 − h_j · exp( −((φ − φ_j) / w_j)² ) ]
```

`S̄` is the unstirred face averaged round each latitude (storm cores left out; inside a storm's shield the old cloud is the storm's own, as today). `K` is the eddies' spreading rate, cut to nothing on a held jet by the same factor as 4.3. It is 512 unknowns in a three-term system: microseconds. Blocks: `sse.weather.eddy_mixing` (one size's K) and `sse.weather.stir_horizon`; the kernel's weather op gives the profile as `want: "mixing"` (`sse-weather/src/mixing.rs`), and the renderer's `mixed-face.ts` solves the same system, held to the kernel's rows within 10⁻⁹.

- `c_K` is not a look-and-feel number. It is set once so `K` matches what the kernel's own explicit paths do. **As built (JB3):** no single `c_K` fits `u · W` on all three worlds, so the mixing length is the eddy's radius or `u/|ζ|` where the band's shear draws it out first (Ferrari and Nikurashin's suppression). On the paths' measured spreading (free K about 4.7 × 10⁵ m²/s on Jupiter, 3.6 × 10⁴ on Neptune) that form gives `c_K` 0.41 and 0.12; the block holds their geometric mean, 0.22 (fudge row "the mixed face's spreading rate"). Saturn's paths spread at about 5 × 10⁶, ten times any eddy form, because its storms' own circulation dominates them, and falling with time; they are left out of the fit. The absolute check is like for like: Jupiter's area-weighted free K over all latitudes is 1.4 × 10⁶ m²/s, inside the measured 1 to 7 × 10⁶.
- The closed formula for how a jet cuts mixing is the oceanographers' (Ferrari and Nikurashin 2010), in the kinematic form above.
- **What it looks like:** each band flat in its own mean colour, with a sharp edge at every jet that holds and a soft one where a jet leaks. That is closer to Jupiter than today's unstirred face, whose bands shade into each other as a sine.

**The mixed face is also the first picture.** It costs nothing, needs no GPU, and is true to the same physics. Every device shows it at once (software devices, CI and the `canvas` tier too, which today keep the unstirred face), and the stirred still settles in over it through the flourish kit (FL3). It is not a fake of the stirred picture: it is the stirred picture's own old-cloud share.

### 5.5 The rest of the saving

- **Storms filed by place**, as the eddies already are, so a pixel sums only the storms near it.
- **A step from what is near.** Each pixel's step comes from its own latitude's shear and the eddies and storms in its reach, and a pixel that has reached `a_h` stops. Today one global step serves all.
- **Paths on a coarser grid where the eddies are coarse.** The smallest eddy (a deformation radius, 1,400 km on Jupiter) is three pixels of a 1024-wide face. Following paths on a 512-wide grid and reading the full face through them is the WS design's own tier B rule; JB4 measures whether tier H can use it without visible loss.
- **A smaller carry table.** It spans `a_h`, not two lifetimes and a day: about a quarter of Jupiter's 21,119 eddies and a tenth of Saturn's 11,367.

### 5.6 What it should cost

| | Steps a pixel today | With 5.2 to 5.5 (estimate) | RTX 4070, estimate | Radeon 890M, estimate |
|---|---|---|---|---|
| Jupiter | 1,910 | about 250 | 3 to 11 s | 5 to 21 s |
| Saturn | 23,640 | about 1,000 | 2 to 7 s | 3 to 12 s |
| Neptune | 2,600 | about 1,300 | 2 to 9 s | 4 to 17 s |

How the estimates are made: the sixth round's times, scaled by the steps, halved for storms filed by place (a guess: storms are up to 64 of the 84 things summed at each step), and at the low end divided by four for the coarser grid of 5.5. None of it is measured. Not counted: carrying each pixel along its own row exactly between steps, which may allow longer steps; JB4 may try it.

**The bar: 5 s on a desktop graphics card (the RTX 4070), 10 s on a laptop's built-in one (the 890M), both at tier H; 15 s on a phone at tier B's 512-wide face. Built in the background, no freeze over 50 ms.** Neptune gains least, because its cloud really is followed for most of its short life; it was the quickest to start with.

**If a device misses the bar** after JB4: it keeps the mixed face, and the stirred still is built only when the view has been still for a moment, or as part of taking a postcard. That is a change to Alex's ruling of 27 Nov ("always a pic"), so it is question 4, not a decision here.

---

## 6. Fit with the other threads

- **"Draw Jupiter's storms and cloud colours" (PQ13 a, c, d; P2).** The unstirred face and every colour stay theirs. This note moves and averages that face; it adds no colour. Two things for that thread: the mixed face reads its face as a mean round each latitude, so great ovals must stay out of that mean (they are held by their shield, as today); and each of the `K` reads now has a real age, which the chromophore's "fills with age" could use later. Nothing is needed from it for JB1 to JB3.
- **"Form giants' clouds from their gas mix" (P1).** `renewal_s` and `fall_out_s` read the top deck as `layers[2]`. P1 makes the deck list any length, deepest first, so JB3 reads "the top deck" by its place in the list, not by index. One renewal time per giant and all decks carried together stay as registered.
- **The picture plan (PQ13 b).** "Land the stirred still" becomes: JB1 and JB2, look on AC-ProArt, JB3 and JB4, then stirring on (JB5), then WS5b and FL3. PQ13 (b) waits on JB5.
- **World pictures (one shared store).** Stirred stills and mixed faces go in the shared in-memory store by world, date and size, oldest dropped first. The carry table is built by the second kernel on desktop. Nothing is written to disk.
- **Visual flourish (FL3).** Unchanged, and simpler: the cheap stand-in is the mixed face.
- **WS6 ("why").** One more number and two sentences (4.5).
- **WS9 (Rossby drift).** Still later; run B shows it is a refinement.

---

## 7. Packages

Builder: the stirring thread ("Stir giant planets' clouds with their winds"), which has offered. Status rows go in `handover/status/true-air.md`, added by its owner. Each leaves main green. **None moves `tests/golden/contract.jsonl`.**

| Package | What | Needs | Golden | Size |
|---|---|---|---|---|
| **JB1** jets hold eddies, kernel | 4.1 to 4.3: the two blocks; the `Carrier` applies the factor; the flow and carry tables carry each core (latitude, step, width) and each eddy's holds; fudge row; engine tests | nothing | area only: stirred and carry lines re-blessed | S |
| **JB2** the same on the renderer | `stirred-carry.ts` and `stirred-gpu.ts` take the factor from the table; the twin fixture rebuilt; screens of Jupiter, Saturn and Neptune on AC-ProArt with stirring forced on, for Alex to look at (slow build still) | JB1 | none | S |
| **JB3** ages, horizon and the mixed face | 5.2 to 5.4: `stir_horizon`, `mixed_band_profile`; `want: "stirred"` gives `K` reads and the old share; the lattice retired; the mixed face shown first on every tier | JB1; Alex's yes to question 3 | area only | M |
| **JB4** the quick still | 5.5 on the GPU and its processor twin; cost measured on both of AC-ProArt's GPUs against the bar | JB3 | none | M |
| **JB5** stirring on | `STIR_BY_DEFAULT` true where the bar is met; PR 646's winding and curls retired there; then WS5b and FL3 carry on | JB4; Alex's look | none | S |

JB1 and JB2 alone answer "do the bands hold on a real GPU". They can go now, whatever is decided about speed.

**Order from 1 Dec evening (Alex: "try the shader right away"; "try them against each other"):** JB1 and JB2 are on main, and EP1 (eddy power from Cassini) is in its PR. Next the mixed face (5.4, the first half of JB3), then **JB6, the folds shader of section 12**, then the side-by-side of 12.7. JB4 (the quick trace) is built only if that comparison asks for it; until then the trace stays in the code as the reference and the future spec, with stirring by trace off.

---

## 8. Tests (each seen red with its fix removed; at least one absolute per package)

- **JB1.** Jupiter, 5,000 parcels between 15° and 45°, one lifetime: under 1 per cent cross an eastward jet (absolute; 10 to 21 per cent today, 0.0 measured with the fix). Colour kept between 15° and 30° is over 0.9 (0.55 today). On a fully held core the eddies' northward wind is zero to 10⁻⁶ m/s (absolute). Area kept within 1 per cent, as WS4. With the giant's heat raised a hundredfold the same jets leak (the rule is state, not class). A world with no heat is unchanged to the bit.
- **JB2.** The twin's winds within 10⁻³ m/s of the kernel's beside a held jet; goes red with the factor left out of the shader.
- **JB3.** The `K` weights and the old share sum to one. With no eddies the mixed face is the face's mean round each latitude. `K` from the closed formula against the kernel's own paths: as built, fitted once offline (the paths take about 100 s a world) and recorded in `packages/JB3.md`; the test holds that nothing crosses a fully held edge and that the renderer's solve matches the kernel's. Jupiter's global mean `K` between 0.3 and 20 × 10⁶ m²/s (absolute, round the measured 1 to 7). The same picture whichever way the date is reached.
- **JB4.** The quick still against JB3's reference on a 64-cell patch: young cloud's places within a pixel. A stopped clock builds once. The measured times are written into `packages/JB4.md` beside the bar.

---

## 9. Questions for Alex

1. **Build the barrier (JB1 and JB2) now?** It is the fix for the washed-out bands, from two cited blocks with no tuned number, and it is tried on the kernel. Bands then hold from the equator to about 45° on Jupiter and fade into folded cloud towards the poles. *Recommend yes.*

2. **Set the eddy power from Cassini's measurement?** Today's efficiency (0.0068) was fitted so Jupiter's largest eddies run at 17 m/s; it gives 2.3 × 10⁻⁵ W/kg. Galperin et al. measured 0.5 to 1.0 × 10⁻⁵ from Cassini's cloud winds. Using their figure makes eddies about a third slower and holds Jupiter's bands to about 60° (run F). It is a measured number in place of a fitted one, but it changes every giant's eddies and one WS2 test. *Recommend yes, as its own small package after JB2, so its effect is seen separately.*

3. **Replace the two cloud "generations" with the real spread of ages (5.3)?** It is better physics, removes a known artefact, and is what makes the picture quick. It changes part of the WS design you accepted on 27 Nov. *Recommend yes.*

4. **If a device still cannot build the stirred picture inside the bar, may it show the mixed face (true bands, no folds) and build the stirred one only when the view rests or a postcard is taken?** Your ruling of 27 Nov was a stirred picture on every device with nothing to press. *Recommend yes: there is always a true picture at once, and the folds arrive when they can.*

5. **Is the bar right: about 5 s on a desktop graphics card, 10 s on a laptop's built-in one, 15 s on a phone?** Five seconds is the world pictures design's figure for a sharp world. The mixed face shows at once in every case. *Recommend yes.*

---

## 10. What could be wrong

1. **The taper is a kinematic stand-in** for the fluid's own answer. It gives a wall where the papers say there is one and none where there is not; the shape of the flow beside the wall (the width `w_j`) is a choice. In the fudge register.
2. **Westward jets hold more weakly here than Beron-Vera et al. find.** Their westward barriers hold by a second mechanism (no wave travels at the jet core's speed). In the kernel's runs the westward steps were still several times the eddies' vorticity below 45°, so they held. If JB2's pictures show belts bleeding at westward jets, the wave drift of run B is the next cause to add (WS9), not a tuned width.
3. **Where the bands end depends on the eddy power** (45° or 60° on Jupiter, runs C and F). Question 2.
4. **The colour-kept figures are for 32 days.** Cloud in the old share has had longer; the mixed face of 5.4 is exact about that only as far as `K` is. Its test holds `K` to the explicit paths.
5. **The mixed face flattens each band.** If the storms-and-colours thread wants structure inside a band (a brighter equatorward edge, say), it must come from a cause, such as a renewal time per band (WS3b, question 1), and not from leaving the mixing out.
6. **The cost figures are estimates** until JB4, and the bar is met only at their low end. Any giant may miss it on the 890M; then question 4's rule applies there.
7. **Jupiter still has twice too many bands** (13 jets a hemisphere-pair, from the pack's eddy speed in the jet count). Narrow bands are easier to wash out and harder to see. Not this note's to cure (WS8).

---

## 12. The folds shader: rolling clouds from the eddies' own facts (added 1 Dec evening)

Alex, 1 Dec: "If we really stay in the minute timezone we keep the code as (future spec) and approximate with a shader"; "Maybe try the shader right away"; "Try them against each other - it would be lovely to see rolling clouds realtime if you advance time at the right speed and in time lapse flybys."

### 12.1 The idea

The trace is slow because it lets every eddy act on every pixel at once, which has no closed answer and must be stepped. Let each eddy act **in turn** and each step has an exact one: one vortex alone turns the cloud round its centre, by an angle that depends only on the distance from the centre and on how long it has acted. This is Aref's "blinking vortex" (Aref 1984, already in the WS design's sources): vortices acting in turn fold a tracer into the same kind of filaments as vortices acting together. Each turn keeps area exactly, so the whole map does.

So a pixel's cloud is found with a handful of rotations, not thousands of steps. Nothing is stepped, nothing is random, and the answer depends only on the date.

### 12.2 What drives the folds (all of it from the kernel)

| Fact | From | Does |
|---|---|---|
| Each eddy: place at the date, size, speed, sense, shape in shear, torn or not, born, ends | the flow table (WS2) | where a curl is, which way it turns, how fast, for how long |
| Each jet core and each eddy's hold on it | JB1 | where a curl must stop |
| The band's shear at a place | `zonal_vorticity` | whether cloud curls or is drawn into threads there |
| Cloud lifetime τ and the stir horizon | WS3b, 5.2 | how much of the picture is young enough to show folds |
| The mixed face | 5.4 | the old cloud's share |
| The unstirred face, storms, plumes | PQ13's thread, WS3 | what is being folded |

The renderer holds no number of its own. There is no noise texture and no curl that is not a kernel eddy.

### 12.3 The sum, per pixel

For each of `K` ages `a_k` (three by default, at a sixth, a half and five sixths of the horizon, weighted by their exact share of `e^(−a/τ)`):

1. Start at the pixel. Move it back along its row by the row's drift, as the trace does.
2. Take the eddies whose reach covers the place, from the binned lists the GPU pass already has: those alive at the date and those that ended within the horizon. **Always in the same order, latest born first.** No "nearest few" cut: an eddy's effect already tapers to nothing at its reach, so nothing pops as eddies come and go.
3. For each eddy, with `r` the distance from its centre in its own ellipse:

```
turn rate      Ω(r) = v(r) / r                         (the Gaussian vortex of the flow table)
time acted     T = ∫ strength(t) dt / full strength,   over the overlap of its life with [date − a_k, date]
angle          θ = sense · Ω(r) · T · G(r)
```

   The eddy's strength rises and falls as sin², so `T` has a closed form. The point is turned back by `θ` about the eddy's centre. A torn eddy acts for its one shear time only.
4. **Held jets, in `G`.** Let `d` be the distance from the eddy's centre to the nearest core it cannot cross, and `h` its hold there (JB1). `G(r) = 1 − h · smoothstep((r − (d − w)) / w)`. A turn keeps `r`, so cloud inside `r < d` stays inside: **no cloud can reach a fully held core, by construction.** A core that does not hold (`h = 0`) changes nothing, as in 4.3.
5. **Shear, in `G` too.** The eddy turns cloud only where turning beats stretching (`sse.weather.turning_or_stretching`, with the band's shear and the eddy's own vorticity at `r`); `G` falls smoothly to nothing across that edge. Outside it cloud is carried along the band only.
6. **A dead eddy's fold is sheared.** For an eddy that ended before the date, the place is first moved along the band by the difference between its row's wind and the eddy's, times the time since it ended. Its curl is drawn out into threads, as real ones are.
7. **Storms** keep their shield: no eddy turns cloud inside a storm's radius. A storm's own spiral is the same sum with the storm as the vortex and `T` capped at the horizon; that replaces PR 646's fixed winding angle.
8. The face is read at the place reached, through a coarser level by the closed-form stretch `r · |dθ/dr|` along the turn, as 3.6 of the WS design asks.

```
colour = Σ_k w_k · S(place_k)  +  e^(−a_h/τ) · mixed face
```

### 12.4 Why it rolls, and at what speed

Every term is a smooth function of the date: eddies drift with their rows, fade in and out, `T` grows, dead folds shear away, the order never changes. So as the campaign clock runs, curls turn, slide along their bands, are born and are torn, with no stepping from frame to frame and no popping. A stopped clock is a still picture. A postcard taken at a date and taken again shows the same pixels.

Unlike the trace, the sum is not chaotic: a rounding error is not amplified. So the GPU and the processor agree to within a pixel, and a test can hold them place by place (the trace could only be checked for a broken shader).

**The right speed for a giant** is the one at which its smallest eddies take about 15 seconds of screen time to turn once. The kernel gives it as one number with the flow table, `roll_days_per_second = (turn time of an eddy one deformation radius wide) / 15 s`. By hand, with EP1's eddies: Jupiter about half a day a second (roughly one of its own days), Saturn and Neptune about a day and a half a second. At that rate the jets slide the bands past each other a few degrees a second, which is the rolling look. At ten times that rate curls spin too fast to follow; the picture is still right for each instant and the clock's note says "the clouds change faster than the pictures", as the picture clock rule has it. The clock offers this rate when a giant is the view's target (a suggestion in the rate list; no new control, no press budget change). In a time-lapse flyby the film's clock runs at this rate unless the film says otherwise.

### 12.5 Presentation only

- It is a renderer layer, entered in the fudge register as "a giant's folds by eddies acting in turn, in place of traced paths", with the trace named as the right answer.
- It moves and averages the colours the kernel already gave. It adds no colour, no storm, no eddy.
- Nothing reads it back. The "why" sentences (WS6), every reading on a card and every postcard's data come from the kernel, as now.
- What it gets wrong: the fine shape of each fold, and folds between eddies that only the full flow makes. What it gets right by construction: where the eddies are, their size, sense, rate and age, where jets hold, and how much of the cloud is young.

### 12.6 Across devices, and settling to a trace

- **Cost:** about three ages times the eddies in reach (about 20), some 60 small sums a pixel, against 2,300 steps of 80. By estimate one to two milliseconds for a 1024-wide face on a desktop card. Unmeasured.
- **Tiers H and U:** run it whenever the date has moved, so the clouds roll. The governor may drop to two ages or a 512-wide face under load.
- **Tier B (phones):** one picture at 512 when the view rests; while the clock runs the rows slide as today (`flowFace`) and the picture is redone as often as the budget allows.
- **`canvas`, software devices, CI:** the processor twin at 256, a few milliseconds. So every device shows folds with nothing to press, which the trace could not do.
- **First picture:** the mixed face, then the folds a frame later.
- **If a traced still exists** (JB4, or today's slow one asked for as a long exposure when a postcard is taken): it is the proper render of the flourish design and the shader is its cheap stand-in. The still fades in over the shader through the settle kit when the view rests, and gives way to the shader again when the clock runs. Both read the same eddies, so every curl stays where it is and only its fine shape settles.

### 12.7 Trying them against each other

On AC-ProArt, same dates, Jupiter, Saturn and Neptune, side by side: the shader, and today's trace with JB1's hold (slow, but it is the reference). Screens to `sse4/handover-screens/JB6-screens/`. Alex judges the look. Beside the pictures, the numbers of 12.8's fifth check. Then one of three:

- the shader is good enough: it ships, the trace stays as reference and future spec, JB4 is not built;
- the shader is good but the still is visibly better: JB4 is built and the two work together as in 12.6;
- the shader falls short: JB4 is built and the shader stays as the stand-in.

### 12.8 Checks (each seen red with its fix removed)

1. With no eddies the picture is the face mixed by age, to the bit.
2. One eddy, no shear: the place reached equals the kernel's own `Carrier::back` for that eddy alone, within a pixel (absolute; red with the rate off by a tenth). This ties the shader's one building block to the kernel.
3. No pixel reads across a fully held core (absolute; red with step 4 removed).
4. The map keeps area: its determinant is 1 within 1 per cent at 1,000 places.
5. By latitude band on Jupiter and Saturn, against the kernel's explicit paths over the horizon: rms north-south shift within a third, band colour kept within 0.1.
6. The same date gives the same pixels; the GPU and the processor twin agree within a pixel; a curl turns the way its eddy's sense says.
7. Two dates a frame apart at the rolling rate differ by under a pixel's worth of motion everywhere but inside a newly born eddy (nothing pops).

Package: **JB6** (renderer, with `roll_days_per_second` and the list order added to the flow table in the kernel; area golden only). Size M. Needs the mixed face.

---

## 11. Sources

Searched on Consensus, 1 Dec 2026 (three searches: jets as transport barriers; Jupiter's eddy power and spreading rate; eddy mixing cut by a mean flow). "Abstract" means the abstract and the search's excerpts were read, not the whole paper. Each is to be scored onto `handover/citations/papers/` by JB1's builder.

- Dritschel, D. G. and McIntyre, M. E. 2008, Multiple jets as PV staircases: the Phillips effect and the resilience of eddy-transport barriers, J. Atmos. Sci., doi:10.1175/2007jas2227.1. Abstract. The threshold of 4.2.
- Beron-Vera, F. J. et al. 2008, Zonal jets as transport barriers in planetary atmospheres, J. Atmos. Sci., doi:10.1175/2008jas2579.1. Abstract and introduction excerpt.
- Marcus, P. and Shetty, S. 2011, Jupiter's zonal winds: are they bands of homogenized potential vorticity organized as a monotonic staircase?, Phil. Trans. R. Soc. A, doi:10.1098/rsta.2010.0299. Abstract.
- Galperin, B. et al. 2014, Cassini observations reveal a regime of zonostrophic macroturbulence on Jupiter, Icarus, doi:10.1016/j.icarus.2013.08.030. Abstract.
- Cabanes, S. et al. 2020, Revealing the intensity of turbulent energy transfer in planetary atmospheres, Geophys. Res. Lett., doi:10.1029/2020gl088685. Abstract and excerpt (the spreading rates).
- Scott, R. K. and Dritschel, D. G. 2012, The structure of zonal jets in geostrophic turbulence, J. Fluid Mech., doi:10.1017/jfm.2012.410. Abstract.
- Ferrari, R. and Nikurashin, M. 2010, Suppression of eddy diffusivity across jets in the Southern Ocean, J. Phys. Oceanogr., doi:10.1175/2010jpo4278.1. Abstract.
- Klocker, A., Ferrari, R. and LaCasce, J. H. 2012, Estimating suppression of eddy mixing by mean flows, J. Phys. Oceanogr., doi:10.1175/jpo-d-11-0205.1. Abstract.
- Salyk, C. et al. 2006, Interaction between eddies and mean flow in Jupiter's atmosphere, Icarus, doi:10.1016/j.icarus.2006.08.007. Abstract (7.1 to 12.3 × 10⁻⁵ W/kg, which Galperin et al. argue overstates the steady rate).
- Fletcher, L. N. et al. 2020, How well do we understand the belt/zone circulation of giant planet atmospheres?, Space Sci. Rev., doi:10.1007/s11214-019-0631-9. Abstract.
- Young, R. M. B., Read, P. L. and Wang, Y. 2018, Simulating Jupiter's weather layer, part II, Icarus, doi:10.1016/j.icarus.2018.12.002. Cited by WS5's log for cloud held between jets. **Not found by these searches and not read here.**
- Aref, H. 1984, Stirring by chaotic advection, J. Fluid Mech. 143, 1. The blinking vortex of section 12. From memory, as in the WS design; not searched here.
