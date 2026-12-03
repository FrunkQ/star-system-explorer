# SSE4: dirty ice and coloured frosts (package PQ10)

**Status: accepted by Alex, 1 Dec 2026 21:28 UTC ("That looks great. I agree with your recs."), with all four recommendations of section 13. Nothing here is built.** Written by the thread "Design dirty ice and coloured frosts" (Fable, design only) on Alex's direction of 1 Dec 2026 13:36 UTC ("keep working to feature parity on the render and physics system with SSE3 - and push to improve using our new improved systems", "always pick up more realism as you go if possible"). It is package 3 of `sse4/designs/SSE4-next-builder-packages-2026-12-01.md` and row PQ10 of `handover/status/picture-quality.md`. It covers rows A12 and A14 of the SSE3 parity audit. Checked against `main` at `26b1ada1`. The questions for Alex are in section 13.

The ask, in short: ice is drawn as clean water ice or not at all. Saturn's inner moons come out at 0.98 where 0.60 to 0.80 is measured, Triton and Pluto stay near 0.26 because nitrogen and methane frost have no source and no colour, the tholin the kernel gives Pluto and Charon does not reach the system picture, and Europa has no stain. Design one general mechanism for what is mixed into the ice or laid on it, with measured optical rows on the data sheet, and say how it reaches the tile's colour.

---

## 1. The short answer

1. **One mechanism: the top layer.** What you see of any solid world is its top millimetre. That layer is a short list of materials with shares. Things arrive on it (dust from space, snow from plumes, frost from the air, haze settling out, sulphur from a volcanic neighbour, salt from an ocean below), radiation and heat change it in place, and burial and impact stirring carry it away downward. Each tile's layer is the balance of those rates. Nothing is switched by class or by name. The lag block PQ12 built is this balance for two materials; this design makes it the same balance for any number.
2. **One colour sum.** The layer's colour is worked out from its materials' measured optics by the standard mixing rule for grains in contact (Hapke's intimate mixture), in the kernel, as a block. The rule is not linear, and that is the point: a tenth of a percent of fine dark matter takes clean ice from 0.98 to about 0.8, where today's area-weighted rule leaves it at 0.98. This one change is most of the answer for Saturn's moons.
3. **Frost needs ice on the ground to draw from.** The climate's exchange block can already move frost between ground and air and let it settle where the year is coldest. It is never given any ground ice, so Pluto's whole frost supply is the 2 kg/m² of nitrogen in its air. Give it the world's store of each volatile ice and the bright plains, the seasonal caps and the bare dark belt follow. The store is the same one the air that ages design keeps.
4. **Radiation is never the limit near a giant; what there is to colour is.** At Europa the measured energy from trapped particles is about 0.13 W/m², enough to colour a carbon-bearing ice in months. So the colour is set by the feedstock (carbon, salt, sulphur) and by how fast fresh material buries the products, both of which the kernel can know. That makes it a closed-form balance per tile with no time loop.
5. **It reaches SSE3 parity and goes past it in the same step.** SSE3 tinted a globe by dose and painted a frost by what the world could hold. This gives the same two outcomes per tile, from causes, and with them leading and trailing faces, bright young craters, Charon's red pole, a brown Europa, the two-faced moon and the red-to-grey spread of the outer small bodies, all as consequences of one balance.
6. **Three or four packages**, each judged against a photograph (section 11): PQ10a the top layer and the colour sum (Saturn's moons), PQ10b frost from the store (Pluto, Charon, Triton), PQ10c radiation paints (Europa), and an optional PQ10d for the two-faced moon.
7. **Honest weak spots**, each with a fudge row and its replacement named: grain sizes; how much volatile ice a cold world holds until air that ages gives it; ions as a share of the electrons' energy; the salt and carbon carried by an ocean's spray. And one fact I could not close: tile-level cracks are not kernel facts yet, so Europa's brown comes first as stained young ground, and as thin lines only when the cracks are facts.

---

## 2. What exists today (read from `main` at `26b1ada1`)

| Piece | Where | State |
|---|---|---|
| Stains | `crates/sse-surface/src/stains.rs` | One list per world, not per tile: rust, tholin, sulphur, frost, each a share with a typed rate constant in the fudge register. Tholin is methane pressure times starlight times age over `THOLIN_BAR_W_GYR`. Frost is the share of bands holding at least 1 kg/m² all year. |
| Frost and air within a year | `crates/sse-climate/src/exchange.rs` (`sse.volatile.exchange`) | Built and good. Only the air's main gas exchanges. With ground ice given (`Conditions::ground_ice_kg_m2`) the pressure is free and the ice migrates to where the year is coldest (Bertrand and Forget 2016). **The survey never gives it any** (`sse-surface/src/climate.rs` line 176 leaves the map empty). |
| Dark lag on old ice, kept bright by fresh ice | `sse.surface.ice_dust_lag` 2.0.0, `plume_fallout`, `ring_reach`, `ring_deposit` (PQ12, PR 837) | Built. Two materials: clean ice and dark dust. "The ground's reflectance mixes clean ice and dark dust by area", so it is linear in the dust's share. |
| Radiation at a moon | `crates/sse-field/src/belts.rs` | Electron belts per shell and per moon: flux above 1 MeV and dose behind shields. No energy onto the ground, no ions, no cold plasma. |
| Tile facts | `crates/sse-surface/src/atlas.rs` | Per sample: material, cover, albedo, age, maturity. Open time is the younger of surface age and the youngest crater's ejecta, so fresh craters are already bright. No leading or trailing side. |
| Colour of a stain | `packages/renderer/src/stain-look.ts`, `sheet-optics.ts`, `ground-optics.ts` | In the renderer, in TypeScript. A stain moves the ground's hue by its share, or is laid on by area when its row is a measured spectrum. One grain size for all stains (1.5 µm, fudge register). |
| Optical rows | `packs/base-reference` | Have: `titan-tholin` (n, k), `water-ice-fine` and `water-ice-coarse` (reflectance), `sulfur` (reflectance), `sulfuric-acid-75`, `hematite`, `magnetite`, lunar soils, Mars soils. Missing: every volatile frost, salts, dark infall, carbon. `n2` and `ch4` have only a typed `condensed_colour_rgb`. |
| The catalogue | `packs/base-sol` | Pluto has its air (1.3 Pa, 99% nitrogen, 0.5% methane, 0.05% carbon monoxide). Triton, Charon and Europa have mass, radius and albedo only: Triton has no air at all. |

Three things follow. The frost gap is a missing input, not a missing model. The Saturn gap is a mixing rule. And colour is decided in the renderer by a hue shift, which is where the giants' colour was before the parity audit's P2 moved it into blocks; the ground should follow.

---

## 3. What SSE3 did (the parity list)

From the audit, read from SSE3's source, not run.

| Row | SSE3 | Parity here | Beyond |
|---|---|---|---|
| A12 | Tholin staining of ground (Pluto, Charon) from dose and methane or nitrogen ice, one tint per globe | PQ10b: tholin where haze settles or methane ice is irradiated, drawn in the system picture | per tile; buried where frost is fresh; Charon's pole from its neighbour's escaping gas |
| A14 | Coloured frosts (nitrogen, methane, sulphur dioxide, water) by what the world can keep | PQ10b: each frost from the store, with its measured row | seasonal and perennial, placed by latitude and by low ground; frost and tholin compete |
| not in SSE3 | | | impure ice (PQ10a), radiation colour on Europa (PQ10c), the two-faced moon (PQ10d) |

SSE3's colours stay "the picture to beat", never data.

---

## 4. The one mechanism

### 4.1 The top layer

Each ground tile carries a **top layer**: the depth light reaches, a few grain widths, about a millimetre. It holds mass shares `x_i` of named materials, each a data sheet row, and a grain size per material. Under it is the tile's own ground (ice or rock, as now).

Everything else in this design is a rate into, out of, or inside that layer.

### 4.2 What arrives

Each supply is a mass flux in kg m⁻² s⁻¹ of a named material, worked out once per world from facts the kernel has or is about to have.

| Supply | Material | Runs where | From |
|---|---|---|---|
| Dust from space | dark infall (carbon-rich, with fine iron) | everywhere, more on a face that leads | PQ12's `pq12-dark-infall` |
| Snow from plumes and the grain ring they feed | water ice **plus what its ocean carries**: a share of salt and of carbon compounds | the world itself and the siblings the ring reaches | PQ12's three blocks, unchanged; the carried shares are a sheet row |
| Frost from the air | the frosting gas's ice (nitrogen, methane, carbon monoxide, carbon dioxide, sulphur dioxide, water) | bands and low ground where the climate's exchange puts it | `sse.volatile.exchange`, given the store (4.5) |
| Haze settling out | tholin | under any air that makes haze | the weather's haze production as a fallout flux (an ask to the weather thread) |
| Volcanic fall | sulphur, sulphur dioxide | as today's sulphur stain | heat flow, as now |
| Shed by a neighbour through the magnetosphere | sulphur and oxygen ions | moons of a giant with a volcanic moon, on the face the plasma strikes | the volcanic moon's supply (the belts already read "moon-loaded") |
| Gas escaping from a close companion | methane, cold-trapped | the winter pole of a companion cold enough to hold it | the companion's escape rate (air that ages, AG2) and the capture geometry |
| Dust from outer small moons | dark infall | the leading face of the next large moon in | the giant's outer small moons, where the system has them (PQ10d) |
| The ocean itself | salt, carbon compounds | ground the ice shell has broken through | the resurfacing the kernel already dates (surface age), see 4.5 |

A supply that is zero costs nothing. A world with no air, no plumes, no giant and no neighbour gets only dust from space, which is today's lag.

### 4.3 What changes it in place

**Radiation.** Energy reaches the layer from five places: trapped particles round a magnetised planet, the star's ultraviolet, the star's wind, scattered Lyman-alpha, and cosmic rays. Each is a W/m² at the ground, each from a door that exists (belts, the light bands, the star's activity) or from a cited sheet constant (cosmic rays). Radiation does three things, each a sheet row giving a yield in kilograms changed per joule:

- **Carbon-bearing ice turns red, then dark.** Methane, methanol, carbon monoxide and dioxide ices build a red organic residue, and with more dose that residue loses its colour and ends as dark carbon. The laboratory sequence is white, yellow, red-brown, dark grey [R2], [R3], [R6], [R8]. Water ice alone stays neutral at any dose, and carbon ice mixed with much water and ammonia reddens far less [R4]. So no carbon, no colour.
- **Salt takes colour.** Sodium chloride gains a yellow absorption near 450 to 460 nm; sulphates and magnesium salts redden differently [E1], [E2], [E3], [E7]. Sunlight bleaches the salt's colour again, so it settles at a modest level and is stronger by night [E6]. The bleach is a back-rate on the same row.
- **Sulphur in water ice makes acid.** Implanted sulphur and water ice under radiation make hydrated sulphuric acid and sulphur chains, darker and redder than ice [E5], [E8].

**Heat.** Ice leaves warm ground and collects on cold ground. The block exists (`sse.surface.open_ice_loss`); here it runs per tile with the tile's own temperature, which depends on the tile's own reflectance. Dark ground warms, loses its ice, and grows darker; bright ground cools and gains it. That loop is real and is what makes the two-faced moon [S3] and Pluto's sharp bright and dark terrains.

**Stirring and burial.** Whatever lands buries what was on top. Impacts stir the layer into the ground below at a rate `g` (the kernel's cratering already sets surface ages). Fresh ejecta resets a tile's layer to the ground's own makeup, which is why young craters are bright on a dark moon. PQ12's open time is kept.

### 4.4 The balance

For a layer of mass `M` per square metre, with supplies `s_i`, stirring `g` into ground of makeup `x⁰_i`, and radiation turning material `f` into product `p` at rate `κ = F·Y/M` (energy flux times yield over the layer's mass):

- with no radiation, `x_i = (s_i + g·x⁰_i) / (Σs + g)`: each material's share of what lands and what is stirred up;
- with radiation, the product's share is the feedstock's share times `κ / (κ + (Σs + g)/M)`: conversion against burial;
- ice leaving by heat at a rate `L` (4.3) takes ice out of the layer and leaves behind whatever else the ground holds, so it counts as a supply of the ground's own rock and dust at `L` times their share in the ground. This is what builds the dark lag on old open ice, and it replaces the one fitted lag time in PQ12's block with a rate the kernel already works out;
- a tile open for a time `t` has gone the fraction `1 − e^(−(Σs + g)t/M)` of the way from the ground's own makeup to that balance.

That is PQ12's `ice_dust_lag` written for a list. With two materials, no radiation and PQ12's fitted lag time in place of the heat term, it returns PQ12's shares exactly, so `ice_dust_lag` becomes this block's two-material case and nothing is lost.

Two consequences come free and are worth saying because nobody tuned them:

- **Enceladus stays whitest and Rhea is darker and redder.** Both get the same snow with the same carried carbon. On Enceladus burial is so fast the carbon is covered before radiation can change it. Further out burial is slower, so more of it is changed. That is the measured trend: the red material is least where the ring's snow is thickest, and its strength on the trailing faces follows the electrons [S5], [S6], [S7].
- **Red, then grey.** Small outer bodies with a little carbon ice and slow burial run the sequence to its end. Where the surface is renewed they stay red or bright; where not, dark and neutral. This is the leading explanation of the outer small bodies' spread of colour [R1], [R6], [R7].

### 4.5 Where on the world

Four placement rules, each general.

1. **The face that meets the flow.** A locked moon keeps one face forward. Anything arriving with a steady speed along the orbit lands as the cosine of the angle from the point it strikes. Which point: plasma turning with the planet overtakes a moon outside the synchronous orbit and strikes its trailing face, and is overtaken inside it and strikes the leading face; dust on slower or backward orbits strikes the leading face; the most energetic electrons drift the other way and strike the leading face in a band about the equator [N1], [N5]. A world that is not locked gets the same total, spread evenly. One block, `apex_share`, with a sign. No moon is named.
2. **Latitude and season.** Frost goes where the exchange block puts it: band by band, season by season, perennial where the year is coldest. Bertrand, Forget and Lellouch show the same inventory on Pluto and on Triton gives two different worlds from obliquity alone [P2]; the exchange block has obliquity already.
3. **Low ground first.** Within a band, perennial frost fills the lowest ground to a level, because the frost point rises with the air's pressure and so with depth (Bertrand and Forget 2016, the paper the exchange block already cites). This is PQ7's "a plain floods its basin to a level" with ice in place of lava, and it takes PQ7's edge roughening. A deep basin in the cold band becomes a bright ice plain. The ground left bare in the same band keeps what settles on it: on a hazy world, tholin. That is the bright plain beside the dark belt, from one rule.
4. **Where the shell broke.** Ocean material reaches the top on ground that an ice shell over an ocean has renewed from below. The kernel dates every tile's surface; on such a world the youngest ground carries the ocean's share and old ground does not. The thin brown lines need more: cracks as tile facts. `ice.cracks` is a detail ladder layer that waits on exactly that fact. This design gives it its amplitude (the ocean share) and leaves the line pattern to the owner of ice tectonics. Until then Europa is stained in patches, not lines. Said plainly so nobody expects more from PQ10c.

**The store of volatile ice.** The exchange needs, per frosting gas, kilograms per square metre of ground ice. That is the "surface store" of the air that ages design (its section 4, built in AG1). Until AG1 lands:

- a catalogued world whose measured air is thin and whose coldest ground sits at that gas's frost point has an air that can only be the vapour of its own ice. The kernel can test that with the vapour curve it has. Where it holds, the world is given a store from a cited sheet row (for Pluto, the nitrogen in its great ice plain as estimated by Glein and Waite [P8]), with a fudge row;
- Triton needs its measured air added to `base-sol` (a data sheet job: about 1.4 Pa of nitrogen with a trace of methane, Voyager 2; I have not read the paper for the figure);
- a grown world gets its store from AG1 when AG1 gives cold bodies their nitrogen, methane and carbon monoxide. Whether a cold body keeps each ice over its age is a quick escape sum per gas that AG2 already plans.

Minor gases matter here. Methane is half a percent of Pluto's air and most of its colour story. Only the main gas exchanges today. PQ10b runs the same block a second time for each minor gas with a vapour curve, with the air's pressure held from the first run, which is cheap and keeps one block.

### 4.6 The colour sum

One block, in the kernel, beside the light blocks P2 is building for the giants. It should go through the same door P2 makes, so there is one reading for "what colour is this".

- Each material gives a single-scattering albedo `w` at each drawn band. From refractive index and grain size by Hapke's slab grain (already in `sheet-optics.ts`, to be moved into a block). From a measured reflectance `R` by inverting the same law: `γ = (1 − R)/(1 + R)`, `w = 1 − γ²`.
- Grains in contact mix by cross-section, not by area or mass: each material's weight is `x_i/(ρ_i·d_i)`, share over density times grain size. The layer's `w` is the weighted mean and its reflectance is `(1 − γ)/(1 + γ)` with `γ = √(1 − w)` [M1], [M5].
- Patches side by side inside one tile (frost covering part of it) mix by area, as `stain-look.ts` does today for sulphur.
- A coat thinner than light's reach lets the ground show through; Hapke's two-layer form, as Brunetto and Roush used for a carbon crust over ice [R9].

Why this matters, in numbers. These are my own sums from the rule above, not a kernel run; ice grains 40 µm with `w` = 0.9999, dark grains with `w` = 0.2 and density 2.5.

| Dark share by mass | Area rule (today) | Grains 1 µm | Grains 0.3 µm |
|---|---|---|---|
| 0 | 0.98 | 0.98 | 0.98 |
| 0.03% | 0.98 | 0.89 | 0.81 |
| 0.1% | 0.98 | 0.81 | 0.68 |
| 0.3% | 0.98 | 0.69 | 0.51 |
| 1% | 0.97 | 0.51 | 0.32 |
| 10% | 0.89 | 0.17 | 0.10 |

Rhea's spectrum has been fitted with 0.4% of tholin inside 38 µm ice grains [M4], and the dark matter across Saturn's system is known to be very fine, under half a micron [S1]. So a few tenths of a percent of fine dark matter is the measured answer, and the kernel's own balance gives a share of that order once the snow carries its ocean's carbon. Snow science has the same result: parts per million of soot visibly darken snow, and more so in coarse snow [M2], [M3].

Large grains cut the other way and explain a second thing. Nitrogen ice on Pluto and Triton is clear and coarse, centimetres across. Coarse clear grains have little cross-section per kilogram, so a trace of tholin or methane colours them strongly. That is how a world can be 99% nitrogen ice and still pink. The sum does it with no special case, given the grain size.

Three bands (650, 550, 450 nm) as True draws today. The same block run on the sheet's full grid is what "Colours under this light" (audit row A36) will want later.

### 4.7 The reflectance goes back to the climate

Frost is bright, so it absorbs less, so it stays. The exchange block carries an albedo per band. The colour sum's result, weighted by the star's light, is that albedo. One pass climate, frost, colour, albedo; a second if the frost cover moved by more than a set step; at most three. Nature has two stable answers here in places [P10], so if it will not settle the kernel keeps the last pass and says so on the card. Steer, never stop.

---

## 5. The stories it has to tell

Each is the same balance with different supplies. "Should give" means what the mechanism is expected to give from the sums and the papers. None has been run.

**Saturn's inner moons (PQ10a).** Supplies: ring snow with a carried share of carbon and salt; dust from space. Radiation: Saturn's electrons. Should give: Enceladus near 0.9 to 1.0 and neutral; Tethys, Dione, Rhea falling to about 0.6 to 0.75 and slightly red, darker on their trailing faces. Measured, without the opposition surge: Mimas 0.63, Enceladus 0.89, Tethys 0.74, Dione 0.65, Rhea 0.60 [S6]. The plume source being on Mimas and far too strong is the heat thread's (HF6) and will move the ring's centre; this design does not lean on the rate, because the carried share is a property of the snow.

**Callisto, Ganymede, the outer moons of Uranus.** Supplies: dust, and the ground's own rock left behind as ice leaves. Should give: dark, as now, with bright young craters, coloured by the dust's own row instead of lunar mare soil. Their brightness will move, though: PQ12's lag time was fitted to Callisto and Ganymede under the area rule, and under the mixing rule the same share is darker. So PQ10a must set the lag from the heat term and the supplies and check these moons again; the gate (Callisto under 0.30, measured 0.19) is the guard.

**Pluto (PQ10b).** Store: nitrogen ice with methane and carbon monoxide. Supplies: frost by band; tholin settling from its haze. Should give: a bright nitrogen plain in the deepest basin of the cold band, methane frost at mid and high latitudes, and a dark red belt on the bare ground between, with a mean near 0.5. Measured: the bright plain 0.80, the dark belt 0.12, the average north of 30° S about 0.54 [P5]; the volatile ices almost neutral with single-scattering albedo 0.98, the belt 0.16 and the reddest [P4]; one colouring agent, close to Khare's Titan tholin, accounts for every colour on Pluto [P4]; two mixing lines, from neutral ice to dark red and from neutral ice to yellow, sorted by latitude [P6]. The two lines are frost mixed with settled tholin, and frost with tholin made in the frost: both are in the balance. The heart's own place is not physics (the guide's question 4 stands).

**Charon (PQ10b).** No air of its own. Supplies: dust; methane escaping from Pluto, held only at the winter pole. Radiation: Lyman-alpha and the solar wind. Should give: a grey water-ice moon near 0.4 with a dark red polar cap [P3]. Raut and others find the first product at the pole is ethane, which is colourless, and that the red needs the solar wind's later work [P7]; so the row needs two steps, which the red-then-dark chain already is.

**Triton (PQ10b).** Same store as Pluto, a different tilt and orbit. Should give: a bright cap reaching low latitudes, slightly pink, mean near 0.7. Bertrand's result [P2] is the test: the same block and the same store must make both worlds.

**Europa (PQ10c).** Supplies: its own plume snow; ocean salt on young ground; sulphur from Io's side of the magnetosphere onto the trailing face; dust. Radiation: 0.13 W/m² at Europa against 0.0004 at Callisto [N2]. Should give: a bright, slightly yellow leading face with stained young ground, a darker red-brown trailing face, mean near 0.6 to 0.7. Measured: irradiated sodium chloride on leading-side chaos [E1], [E4]; acid in a bullseye on the trailing face [E8]; the best overall fit a little dry sodium chloride with more hydrated magnesium sulphate and sulphuric acid [E3]; salts redden within a million years while the acid is still building after one to twenty million [E5].

**The two-faced moon (PQ10d, optional).** Supplies: dust from outer small moons onto the leading face. Heat: the ice-leaving loop of 4.3, strong because the moon turns slowly and its days are warm. Should give: a leading face near 0.05, a trailing face and poles near 0.5, with a sharp edge. Spencer and Denk show the dust alone cannot make the edge and the heat loop does [S3]; Tamayo shows where the dust lands [S2]. It needs the giant's outer small moons as a dust source, which `base-sol` may not have. No photograph for it is in `sse4/match/` yet.

---

## 6. Sheet rows

All cited and editable. "Have" is on the sheet today. None of the new rows' numbers has been fetched: the abstracts say the measurement exists, and the builder fetches the tables with the data sheet thread (free routes first, per `handover/status/paper-search-order.md`).

| Row | Kind | Source to fetch | State |
|---|---|---|---|
| water ice, fine and coarse | reflectance | Stephan et al. 2021 | have |
| titan tholin | n, k | Khare et al. 1984 | have |
| pluto tholin | n, k or reflectance | Fayolle et al. 2021 [P11]; it fits the level but not the red slope, so Khare's row stays the first choice as Protopapa used it [P4] | new |
| irradiated methane residue | n, k | Brunetto and Roush 2008 [R9], Brunetto et al. 2006 [R2] | new |
| dark carbon | n, k | amorphous carbon "ACAR", Zubko et al. 1996, named by Faure et al. as a fair stand-in for the end product [R6] | new |
| dark infall | reflectance | the dark material of Saturn's system, Clark et al. 2012 [S1]; until fetched, a carbon-rich meteorite spectrum | new |
| nitrogen ice | n, k | clear in the visible; Grundy, Schmitt and Quirico 1993 (from memory) | new |
| methane ice | n, k | Grundy, Schmitt and Quirico 2002 (from memory); weak red bands | new |
| carbon monoxide, carbon dioxide ice | n, k | Warren 1986 for carbon dioxide (from memory) | new |
| sulphur dioxide frost | reflectance | Nash and others, 1980 (from memory); TRUE4 part 2 already asks for it | new |
| sodium chloride, irradiated | reflectance | Hand and Carlson 2015 [E4], Denman et al. 2022 [E6] | new |
| magnesium sulphate hydrate, irradiated | reflectance | Hibbitts et al. 2019, 2025 [E2], [E3] | new |
| sulphuric acid hydrate | reflectance | Carlson and others 2005 (from memory); `sulfuric-acid-75` is the liquid | new |
| sulphur chains (red sulphur) | reflectance | TRUE4 part 2 already asks for it | new |
| radiation yields per feedstock | kg per joule, with bleach back-rate | Thompson et al. 1987 [R3] (about one carbon per keV; colour at 10⁹ erg/cm², which is 10⁶ J/m²), Brunetto 2006 [R2], Denman 2022 [E6] | new |
| carried shares of an ocean's spray | mass share of salt, of carbon compounds | Postberg and others 2009, 2018 (from memory: salt about 0.5 to 2% in the salt-rich grains) | new, fudge row |
| volatile ice store of a cold catalogued world | kg | Glein and Waite 2018 [P8] | new, fudge row until AG1 |
| cosmic ray and Lyman-alpha energy | W/m² | Quirico et al. 2023 [R5]; Grundy et al. 2016 [P3] | new |
| grain size by how the layer was made | µm | see section 12 | new, fudge row |

---

## 7. Blocks and the fudge register

**Blocks** (names for the builder to settle):

| Block | Does | Replaces |
|---|---|---|
| `sse.surface.top_layer` | the balance of 4.4 for a list of materials | `ice_dust_lag` becomes its two-material case |
| `sse.surface.apex_share` | the share of a flow landing at an angle from the point it strikes, with the sign rule of 4.5 | new |
| `sse.surface.radiation_at_ground` | W/m² onto a world's ground from each of the five sources | new; the belts gain "energy onto a moon" as an output |
| `sse.surface.radiation_change` | feedstock to product by yield, with the bleach back-rate and the red-then-dark chain | `THOLIN_BAR_W_GYR` and its kin |
| `sse.surface.frost_level` | perennial frost fills a band's lowest ground to a level | new; kin to PQ7's flood |
| `sse.light.ground_mix` | the colour sum of 4.6: mixed grains, patches, thin coat | the linear lag reflectance; `stain-look.ts` hue shift; `STAIN_GRAIN_UM` |
| `sse.volatile.exchange` | unchanged; given the store, and run again per minor gas | |

Each gets a view, as the standing rule asks: a stacked bar of what lands and what it becomes, with the resulting swatch, is enough.

**Fudge rows this would add:** grain size by process; carried shares of spray; the store of a cold catalogued world; ions' energy taken as equal to the electrons' (Addison and others find the two of the same order at Europa [N3]); the width of the leading-face electron band; the layer's mass; stirring rate from crater ages. **Rows it would close:** `pq12-frost-source`; the tholin rate constants (`THOLIN_BAR_W_GYR`); the stain grain size; "True ground rows named in the renderer" for ice; the dark dust read from lunar mare soil.

**Stains stay**, as the list the note reads from, but each becomes a per-tile share from the layer, not a per-world number. Rust and Mars are PQ6's and are not touched here; the rule is the same and rust could move onto the layer later with no new idea.

---

## 8. Cost in a browser

Per world, once: about a dozen quick sums for the supplies and the radiation, and the exchange block run for one to three gases where it already runs for one. Per tile sample: a closed-form balance over at most six materials and a colour sum over three bands. No time loop, no iteration except the climate's at most three passes. It is cached with the Orbit atlas exactly as PQ12's fresh ice is (it joins the cache key).

My estimate is under a tenth more time on a world's surface than today, and nothing on worlds with no ice and no frost, because every supply is zero. Nothing has been timed, because nothing is built. It respects "draw once": the layer is part of the tile, worked out when the tile is.

What this deliberately does not do: transport frost by winds over a globe (the band model is what we have), follow each radiation product's chemistry (a yield per feedstock, as the air that ages design does for sunlight), or track the layer through the world's whole history (it is today's balance, with the tile's open time).

---

## 9. What people would see

- In True, at system and globe scale: icy moons that differ. Enceladus white, Rhea cream, Europa cream and brown with a darker trailing face, Callisto dark with bright spots, Pluto with a bright plain and a dark red belt, Charon grey with a red pole, Triton pale pink.
- On the world's ground reading, a "Top layer" line that says what lies on top and why, in plain words: "0.3% fine dark dust from space, 0.2% carbon from its ocean's spray, half of it turned red by Saturn's radiation". Each material is a Look up row.
- It answers edits, as everything must. Move Europa out to Callisto's orbit and the stain fades because the radiation falls three hundred times. Give Rhea a methane air and it gains haze and tholin. Paste Pluto's air onto a warmer world and it says the frost will not hold and why (the Copy air package asks for the same sentence).
- Later, and not in these packages: a hand-placed material on the top layer as an authored event, which is where the hand-authored histories design can hook on.

No new screen and no new tab. The interface work is one line in an existing reading; it follows `handover/interface-style.md`.

---

## 10. Checks

All absolute, each seen red first with its mechanism removed. The reflectance compared must be like for like: the kernel's number is the light sent back in all directions, and the catalogue's column is geometric albedo, which includes the bright spike at full phase (Enceladus's is above 1). Each gate prints both and tests against the measured value without the spike where one is published [S6], [P5].

| Check | Package |
|---|---|
| With one dark material, no radiation and PQ12's lag time, the layer block returns PQ12's lag share to rounding | PQ10a |
| The layer's shares sum to 1 on every tile | PQ10a |
| Enceladus over 0.85; Rhea and Dione 0.50 to 0.75; Callisto under 0.30; Umbriel under 0.35 | PQ10a |
| Rhea is redder than Enceladus (red over blue reflectance) | PQ10a |
| Pluto: mean 0.40 to 0.65, a brightest region over 0.75, a darkest under 0.20, and the darkest is the reddest | PQ10b |
| Triton over 0.60, from the same store rule as Pluto | PQ10b |
| Charon 0.30 to 0.45 with its winter pole redder than its equator | PQ10b |
| Mars's carbon dioxide frost and pressure swing unchanged (the exchange block was not disturbed) | PQ10b |
| Europa: mean 0.55 to 0.75, trailing face darker and redder than leading | PQ10c |
| The same moon at three times the distance from its planet loses the difference between its faces | PQ10c |
| A world with no carbon in its ice stays neutral at any dose | PQ10c |
| Colour sum: 0.1% of 1 µm dark grains in 40 µm ice gives 0.75 to 0.85 | PQ10a |

The picture checks are the guide's, on a GPU, against the photographs in section 11. Cloud sessions draw True blank, so each package ends with a thirty-second eyeball list.

---

## 11. Packages

Each is one builder on Opus. All three change kernel facts on icy worlds, so all are in the golden lane and merge one at a time.

| Package | What | Needs | Judged against |
|---|---|---|---|
| **PQ10a The top layer and its colour sum** | `top_layer` for a list; `ground_mix` in the kernel through P2's door; dust and ring snow as the first two supplies, the snow carrying its shares; the electrons' energy at a moon and the red-then-dark chain, so the trend along Saturn's moons shows; tiles carry the layer; the system picture and the globe read it; the "Top layer" line. Sheet rows: dark infall, dark carbon, irradiated residue, carried shares, yields | PQ12 on main (it is). Best after PR 842 so there is one colour door. Does not wait for HF6 | `enceladus-cassini`, `rhea-full`, `callisto-colour` |
| **PQ10b Frost from the store** | the store into the exchange; a second run per minor gas; `frost_level`; haze fallout as a supply; frost against tholin on each tile; the companion's escaping gas and the cold pole; reflectance back to the climate. Sheet rows: the frosts, the store, Lyman-alpha. Triton's air into `base-sol` | PQ10a. AG1 for grown worlds only; catalogued worlds do not wait | `pluto-colour`, `pluto-charon-colour`, `triton-voyager` |
| **PQ10c Radiation paints** | `apex_share`; all five radiation sources; salt and sulphur rows and their changes with the bleach; the neighbour's sulphur through the magnetosphere; ocean material on young ground; the amplitude fact for `ice.cracks` | PQ10a. Cracks as tile facts for the lines (not this package) | `europa`, `galilean-moons` |
| **PQ10d The two-faced moon** (optional) | dust from outer small moons; the ice-leaving loop per tile | PQ10a, PQ10c's `apex_share`; outer small moons in the system | a photograph to be added to `sse4/match/` |

PQ10a alone closes the Saturn gap and puts every icy moon's colour on measured rows. PQ10b alone closes rows A12 and A14 and the fudge `pq12-frost-source`. That is parity. PQ10c and PQ10d are beyond it.

---

## 12. What could be wrong

1. **Grain size decides a great deal and the kernel does not know it.** The table in 4.6 moves by a factor of two in reflectance between 0.3 µm and 1 µm dark grains. The first pass uses a sheet row per way the layer was made (plume snow fine, frost fine, old ice coarse, clear nitrogen ice very coarse). The replacement is a sintering sum from temperature and time. Until then this is the place a builder could tune without meaning to, so the row is fixed from the papers before the first run and the gate ranges above are wide on purpose.
2. **The carried share is a measured property of one moon's spray.** It comes from Enceladus and is used for every ocean. A world's ocean chemistry should set it; nothing in the kernel does yet.
3. **Why Europa's trailing face is as it is remains argued.** Nordheim and others find the sulphur ions are kept off the trailing equator and suggest electrons do the work [N4]; Addison and others find the electrons' energy and the acid only weakly matched [N3]. This design takes supply from the ions and energy from everything, which gives a trailing-face stain either way, but the exact shape of the bullseye should not be a gate.
4. **A latitude-band climate cannot place a plain east or west.** It gives "the deepest basin in the cold band", which is right in kind. Two basins in one band share the ice by depth.
5. **The climate loop of 4.7 could flip between two answers** on worlds near the edge. Three passes and an honest line is the plan; if it shows on screen as flicker between edits, the fix is to carry the last answer as the starting point.
6. **The comparison numbers are not all the same quantity.** Section 10 says how the gates handle it. The brief's "0.60 to 0.80" for Saturn's moons is the geometric figure and Filacchione's spike-free values are a little lower.
7. **Figures marked "from memory" in section 6 and in 4.5 have not been read from their papers.** They are there to say what to fetch, and no number in a gate depends on them.
8. **PQ12's ring is fed far too strongly today**, of the order of a hundred to a thousand times by my rough estimate (from memory of the real plume, a few hundred kg/s of vapour of which a small share escapes as grains, against the kernel's Mimas venting 3,300 kg/s into a far weaker gravity; not checked). That is why this design makes the snow carry its own impurity instead of leaning on dust against snow. When HF6 moves and shrinks the source, Rhea and Dione will sit at the ring's edge and dust will matter more there, which is the right direction.
9. **The dark moons will move.** Changing the mixing rule changes Callisto, Ganymede and the moons of Uranus as well as Saturn's, because PQ12's one lag time was fitted under the old rule (section 5). The gates hold them, but the builder should expect to spend time there, and it must be done by the heat term and the supplies, not by refitting a number.

---

## 13. Questions for Alex

**Answered 1 Dec 2026 21:28 UTC: Alex agreed with all four recommendations.** So: the top layer is the one mechanism; catalogued Pluto and Triton get a store from a cited estimate, marked as a stand-in, until air that ages gives it; Europa is stained young ground first and lines when cracks are kernel facts; the two-faced moon (PQ10d) is banked until PQ10a to PQ10c are judged on a GPU.

1. **Accept the top layer as the one mechanism for what colours any solid ground, with ice first?** Recommended: yes. It is PQ12's block made general, and rust, space weathering and visible life could later sit on the same layer with no new idea.
2. **Until air that ages gives cold worlds their ices, give catalogued Pluto and Triton a store from a cited published estimate, marked as a stand-in?** Recommended: yes. The alternative is that Pluto and Triton stay dark until AG1 and AG2 land.
3. **Europa in two steps: stained young ground now (PQ10c), thin brown lines when cracks are kernel facts?** Recommended: yes, and queue "cracks as tile facts" with whoever owns ice tectonics.
4. **Build the two-faced moon (PQ10d) now or bank it?** Recommended: bank it until PQ10a to PQ10c are judged on a GPU. It is the showpiece of the heat loop but no parity row needs it.

---

## 14. Routine choices, for the coordinator

1. PQ10a should start after PR 842 (the colour sum's door) lands, or agree the door with that thread first.
2. All four packages are golden lane (surface facts on icy worlds move); queue them behind PQ7 and PQ12's followers.
3. Asks to other threads: the weather thread for haze fallout as a mass flux; the belts' owner for energy onto a moon's ground; the data sheet thread for the rows of section 6 and Triton's air; the heat thread already has the plume source (HF6).
4. `handover/status/picture-quality.md` belongs to the guide thread; its PQ10 row should point here once this is merged. I have not edited it.
5. The paper searches left are the tables behind section 6's rows. They are work in transit for whichever of PQ10a to PQ10c is building, one search per row at most, free routes first.

---

## 15. Sources, and how far each was checked

Found with Consensus on 1 Dec 2026 (six searches). For every paper below I read the abstract only; no figure was read from a table or a full text. Papers named in the text as "from memory" are not in this list and were not checked at all.

**Mixing and albedo**
- [M1] Khuller and Emran 2025, Icarus. Compares delta-Eddington, Hapke and Shkuratov against measured ice; Hapke over-estimates grain size by about 1.8 and all three miss dense ice. [Quantitative evaluation of the delta-Eddington, Hapke, and Shkuratov models](https://consensus.app/papers/details/w:7ce85eb8-79eb-431a-9cf7-b2b178e39ce7/?utm_source=claude_desktop)
- [M2] Warren 1982, Reviews of Geophysics. Visible snow albedo is set by parts per million of impurities. [Optical properties of snow](https://consensus.app/papers/details/w:e1eab844-7aa6-4a0f-aa36-c20ec8c7f35c/?utm_source=claude_desktop)
- [M3] Dang, Brandt and Warren 2015, JGR Atmospheres. Soot darkens coarse snow more; dust acts as soot scaled down about 200 times. [Parameterizations for narrowband and broadband albedo of pure snow and snow containing mineral dust and black carbon](https://consensus.app/papers/details/w:aa7faf0d-f766-4989-b302-f7784c854c57/?utm_source=claude_desktop)
- [M4] Ciarniello et al. 2011, Icarus. Rhea fitted with 0.4% tholin inside 38 µm ice grains. [Hapke modeling of Rhea surface properties through Cassini-VIMS spectra](https://consensus.app/papers/details/w:7c3c6909-a4f2-42ce-8aae-6f537ec7290a/?utm_source=claude_desktop)
- [M5] Ciarniello et al. 2021, Minerals. Laboratory ice, organic and opaque mixtures; under 1% of organics can go unseen in coarse ice; simple grain assumptions mislead. [VIS-IR Spectroscopy of Mixtures of Water Ice, Organic Matter, and Opaque Mineral](https://consensus.app/papers/details/w:2775c8fe-3048-483c-a579-8edc3d9c4ef7/?utm_source=claude_desktop)

**Saturn's moons**
- [S1] Clark et al. 2012, Icarus. The dark material is fine iron and iron oxide under 0.5 µm, the same across the system, and comes from outside. [The surface composition of Iapetus](https://consensus.app/papers/details/w:6ae288fb-80cc-48c1-9051-13e0f951bc57/?utm_source=claude_desktop)
- [S2] Tamayo et al. 2011, Icarus. Dust from the outer backward-orbiting moon strikes the leading face; the rest reaches Titan and Hyperion. [Finding the trigger to Iapetus' odd global albedo pattern](https://consensus.app/papers/details/w:61fd1a10-b382-4899-9c88-be02dbc6e388/?utm_source=claude_desktop)
- [S3] Spencer and Denk 2010, Science. The two faces need runaway movement of ice by heat, set off by the dust. [Formation of Iapetus' Extreme Albedo Dichotomy by Exogenically Triggered Thermal Ice Migration](https://consensus.app/papers/details/w:2cf7c14c-f05e-4e08-b1d3-a23e807b53cf/?utm_source=claude_desktop)
- [S4] Le Gall, West and Bonnefoy 2019, GRL. Decimetres of very clean snow on the innermost moons; dark coating on the far one. [Dust and Snow Cover on Saturn's Icy Moons](https://consensus.app/papers/details/w:6ea2a31f-df04-465f-871e-767d50b052d6/?utm_source=claude_desktop)
- [S5] Filacchione et al. 2013, ApJ. Red material is least on the moons inside the grain ring. [The radial distribution of water ice and chromophores across Saturn's system](https://consensus.app/papers/details/w:fb5a342f-22e1-4085-af27-558ae33f59de/?utm_source=claude_desktop)
- [S6] Filacchione et al. 2022, Icarus. Spike-free albedos at 0.55 µm: Mimas 0.63, Enceladus 0.89, Tethys 0.74, Dione 0.65, Rhea 0.60. [Saturn's icy satellites investigated by Cassini-VIMS. V. Spectrophotometry](https://consensus.app/papers/details/w:9c382518-30f9-481b-b449-6237f3cd3771/?utm_source=claude_desktop)
- [S7] Hendrix et al. 2018, Icarus. Colour follows the ring's grains and the tens-of-keV electrons; radiation working on the ring's organics is the proposed cause. [Icy Saturnian satellites: Disk-integrated UV-IR characteristics and links to exogenic processes](https://consensus.app/papers/details/w:cf521b19-0c41-4030-b87c-1c9ac09e4fc6/?utm_source=claude_desktop)

**Pluto, Charon, Triton**
- [P1] Protopapa et al. 2017, Icarus. Bands of methane and nitrogen ice by latitude, explained by sunlight over recent decades. [Pluto's global surface composition through pixel-by-pixel Hapke modeling](https://consensus.app/papers/details/w:a7f0f8a1-7077-41b8-ab9d-e565bd61425f/?utm_source=claude_desktop)
- [P2] Bertrand, Forget and Lellouch 2024, PNAS. The same inventory gives Pluto and Triton by obliquity. [How obliquity has differently shaped Pluto's and Triton's landscapes and climates](https://consensus.app/papers/details/w:70b645d6-4128-4323-9319-0082314b7629/?utm_source=claude_desktop)
- [P3] Grundy et al. 2016, Nature. Charon's red pole from Pluto's gas, cold-trapped and processed. [The formation of Charon's red poles from seasonally cold-trapped volatiles](https://consensus.app/papers/details/w:bfd089a1-9997-4f77-8a28-b56eaed6ab61/?utm_source=claude_desktop)
- [P4] Protopapa et al. 2020, AJ. Ice regions 0.98 and neutral, dark belt 0.16 and reddest; one tholin close to Khare's fits all. [Disk-resolved Photometric Properties of Pluto and the Coloring Materials across its Surface](https://consensus.app/papers/details/w:09cc2696-d642-4aab-80d9-468203f1ff60/?utm_source=claude_desktop)
- [P5] Hofgartner et al. 2023, PSJ. Bright plain 0.80, dark belt 0.12, average about 0.54. [Bolometric Hemispherical Albedo Map of Pluto](https://consensus.app/papers/details/w:86dd7359-d19e-44a0-b0d9-ca5e078d4504/?utm_source=claude_desktop)
- [P6] Olkin et al. 2017, AJ. Two colour mixing lines from neutral ice, sorted by latitude. [The Global Color of Pluto from New Horizons](https://consensus.app/papers/details/w:efe56e40-ab45-453e-b862-7d2f60d1d832/?utm_source=claude_desktop)
- [P7] Raut et al. 2022, Science Advances. Lyman-alpha makes colourless ethane at the pole; the red needs the solar wind afterwards. [Charon's refractory factory](https://consensus.app/papers/details/w:304d404d-db8b-4ee6-a956-432395e22fe5/?utm_source=claude_desktop)
- [P8] Glein and Waite 2018, Icarus. Pluto's nitrogen inventory is mostly its ice plain; the air is negligible. [Primordial N2 provides a cosmochemical explanation for the existence of Sputnik Planitia](https://consensus.app/papers/details/w:55e8f73f-ffe0-4f6b-b9e1-7a734dc1f7a2/?utm_source=claude_desktop)
- [P9] Bertrand et al. 2018 and 2019, Icarus. Nitrogen and methane cycles over seasons and obliquity cycles; bright methane frost makes cold traps for nitrogen. [The nitrogen cycles on Pluto](https://consensus.app/papers/details/w:09447289-7dd8-4415-9e68-22e833ec95ee/?utm_source=claude_desktop), [The CH4 cycles on Pluto](https://consensus.app/papers/details/w:c6782f72-2ca9-4ad2-b576-b240d0cf701a/?utm_source=claude_desktop). Bertrand and Forget 2016 (low ground first) is cited in `exchange.rs` and was not read here.
- [P10] Earle et al. 2018, Icarus, "Albedo matters": seen only in [P2]'s reference list, not read.
- [P11] Fayolle et al. 2021, Icarus. Laboratory Pluto tholins match the level but not the red slope. [Testing tholins as analogues of the dark reddish material covering Pluto's Cthulhu region](https://consensus.app/papers/details/w:a47ba0d2-b063-4747-850b-1b5354d38a0d/?utm_source=claude_desktop)
- Also read: Grundy et al. 2016, Science. [Surface compositions across Pluto and Charon](https://consensus.app/papers/details/w:fbaec233-15db-4720-aabf-da6af639afb8/?utm_source=claude_desktop)

**Europa**
- [E1] Trumbo, Brown and Hand 2019, Science Advances. Irradiated sodium chloride at 450 nm on leading-side chaos. [Sodium chloride on the surface of Europa](https://consensus.app/papers/details/w:d6f59cab-7f67-4416-819c-46fdbeacb093/?utm_source=claude_desktop)
- [E2] Hibbitts et al. 2019, Icarus. Colour from radiation in chlorides, sulphates and carbonates. [Color centers in salts](https://consensus.app/papers/details/w:726ab429-4fcc-408b-bb9a-e601fafea53e/?utm_source=claude_desktop)
- [E3] Hibbitts et al. 2025, PSJ. Best fit: a little dry sodium chloride with more hydrated magnesium sulphate and sulphuric acid. [Visible-infrared Spectra of keV Electron Irradiated Cryogenic Salts](https://consensus.app/papers/details/w:34888401-32fa-467b-af44-13cd56491566/?utm_source=claude_desktop)
- [E4] Hand and Carlson 2015, GRL. Irradiated sodium chloride gives Europa's yellow-brown. [Europa's surface color suggests an ocean rich with sodium chloride](https://consensus.app/papers/details/w:8fcc60cd-8cf8-409a-a7c9-f19a597e5bdf/?utm_source=claude_desktop)
- [E5] Davis and Brown 2024, PSJ. Salts redden within 1 to 20 million years; the acid is still building at that age. [Pwyll and Manannán Craters as a Laboratory for Constraining Irradiation Timescales on Europa](https://consensus.app/papers/details/w:5f3b7c80-4f42-4ee2-ac7e-26294d7f9cbf/?utm_source=claude_desktop)
- [E6] Denman, Trumbo and Brown 2022, PSJ. Sunlight bleaches the salt's colour; it grows by night. [The Influence of Temperature and Photobleaching on Irradiated Sodium Chloride](https://consensus.app/papers/details/w:41177ad4-48d8-4892-b1d3-3e6a97ad4d7f/?utm_source=claude_desktop)
- [E7] Burnett and Hayne 2021, Icarus. Discolouring is much faster than any slip of the shell. [Europa's hemispheric color dichotomy as a constraint on non-synchronous rotation](https://consensus.app/papers/details/w:aff8957b-e217-4ce9-aad4-21df731294db/?utm_source=claude_desktop)
- [E8] Trumbo, Brown and Hand 2020, AJ. Trailing face: sulphur chains from outside, and ocean material altered by sulphur. [Endogenic and Exogenic Contributions to Visible-wavelength Spectra of Europa's Trailing Hemisphere](https://consensus.app/papers/details/w:357f5f49-3b17-4bd9-b462-29691c949826/?utm_source=claude_desktop)

**Radiation: how much, and what it does to ice**
- [N1] Nordheim et al. 2017, Icarus. MeV electrons make a band about the equator on the leading face of Mimas. [The near-surface electron radiation environment of Saturn's moon Mimas](https://consensus.app/papers/details/w:5f408fd9-016f-473e-bf55-ba1311c6e58b/?utm_source=claude_desktop)
- [N2] Cooper et al. 2001, Icarus. Energy onto the ground: Europa about 8 × 10¹⁰ keV cm⁻² s⁻¹, Callisto and Ganymede's equator 2 to 3 × 10⁸, Ganymede's polar cap 5 × 10⁹. The W/m² figures in the text are my conversion. [Energetic Ion and Electron Irradiation of the Icy Galilean Satellites](https://consensus.app/papers/details/w:0323c246-1bcf-4320-a006-cfa99e832326/?utm_source=claude_desktop)
- [N3] Addison, Liuzzo and Simon 2023, JGR Space Physics. Electrons and ions deposit energy of the same order at Europa; electron energy and acid only weakly matched. [Surface-Plasma Interactions at Europa in Draped Magnetospheric Fields](https://consensus.app/papers/details/w:059ba1d8-a9d9-4433-ad98-5484b4cec5b8/?utm_source=claude_desktop)
- [N4] Nordheim et al. 2022, PSJ. Sulphur ions are kept off the trailing equator; poles get the most ions. [Magnetospheric Ion Bombardment of Europa's Surface](https://consensus.app/papers/details/w:bab88412-101a-49ca-be1f-c7060ffcf0f9/?utm_source=claude_desktop)
- [N5] Yoffe et al. 2026, ApJS. Trailing face: energy in the top millimetre; leading face: tens of centimetres deep. [Geant4-IcyMoons](https://consensus.app/papers/details/w:8956e440-fdd7-4c85-b01e-0336b8c7f147/?utm_source=claude_desktop). Also Paranicas et al. 2002, GRL. [The ion environment near Europa and its role in surface energetics](https://consensus.app/papers/details/w:57b90b38-1c7a-426a-bab1-92d449a69119/?utm_source=claude_desktop)
- [R1] Zhang et al. 2023, Science Advances. Cosmic rays on methane and acetylene ice give the colours of several outer dwarf planets. [Processing of methane and acetylene ices by galactic cosmic rays](https://consensus.app/papers/details/w:063a4c6a-f43d-4acc-999b-001e3a755e25/?utm_source=claude_desktop)
- [R2] Brunetto et al. 2006, ApJ. Strong reddening and darkening of methane, methanol and benzene ice by about 350 eV per 16 amu. [Ion Irradiation of Frozen Methanol, Methane, and Benzene](https://consensus.app/papers/details/w:86daf254-4301-41f5-ac17-fefe74a47166/?utm_source=claude_desktop)
- [R3] Thompson et al. 1987, JGR. White ices turn yellow to brown at 10⁹ erg/cm², then darken and lose colour; about one molecule per keV; years to centuries at the moons of Uranus. [Coloration and darkening of methane clathrate and other ices by charged particle irradiation](https://consensus.app/papers/details/w:c137f17e-54ef-4c00-b735-72f0ce2daf41/?utm_source=claude_desktop)
- [R4] Zhang et al. 2025, ApJS. Water ice stays neutral at any dose; carbon ices redden; water and ammonia cancel the reddening; temperature matters. [Spectroscopic Evolution in Ice Analogs of Trans-Neptunian Objects Exposed to Ionizing Radiation. I](https://consensus.app/papers/details/w:5ce630ae-8747-4f38-9759-c0401fac34ec/?utm_source=claude_desktop)
- [R5] Quirico et al. 2023, Icarus. Dose by depth from the solar wind, solar particles and cosmic rays on an outer small body. [On a radiolytic origin of red organics at the surface of the Arrokoth Trans-Neptunian Object](https://consensus.app/papers/details/w:c57ff64f-bfb7-48d4-b88b-f4f6ed6b0688/?utm_source=claude_desktop)
- [R6] Faure et al. 2021, Icarus. Past a critical dose every carbon precursor ends as dark carbon; before it, red disordered solids. [A radiolytic origin of organic matter in primitive chondrites and trans-neptunian objects?](https://consensus.app/papers/details/w:95063d90-6e56-4749-a040-9aa4e660a9c7/?utm_source=claude_desktop)
- [R7] Moroz et al. 2004. Irradiated red organics go from red to grey. [Ion Irradiation of Asphaltite](https://consensus.app/papers/details/w:62ed577b-a5ee-400d-bfd2-3e8d646bb05b/?utm_source=claude_desktop)
- [R8] Materese et al. 2015, ApJ. Electron-irradiated nitrogen, methane and carbon monoxide ice (100:1:1) leaves a nitrogen-rich residue. [Ice chemistry on outer solar system bodies](https://consensus.app/papers/details/w:d0e5571b-312b-4815-9d7d-a0908d07a4f3/?utm_source=claude_desktop)
- [R9] Brunetto and Roush 2008, A&A. Optical constants of irradiated methane residue; tens of microns of crust hide water ice. [Impact of irradiated methane ice crusts on compositional interpretations of TNOs](https://consensus.app/papers/details/w:abdced30-9fcd-49e8-958e-ff96ad172e6c/?utm_source=claude_desktop)
