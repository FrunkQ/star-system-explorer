# SSE4: air that ages (track AG)

**Status: proposed, 1 Dec 2026. Not accepted. Nothing here is built.** Written by the thread "Design air that ages" (Fable, design only) on Alex's "yes to all" of 1 Dec 2026 10:36 UTC, which answered question 5 of the SSE3 parity audit (`handover/status/sse3-parity-2026-12-01.md`, package P6): start this design now, design only. Checked against `main` at `f0100e0b`. The questions for Alex are in section 15.

The ask, in short: how a world's air is set when the world forms and how it changes over its history, as sources and losses per gas over time, so the air at any date follows from the world's physics. It must fit the megastructures ruling (air is a per-gas inventory with dated sources and sinks), the life designs and the oxygen history work, the thin air design, and the colour chain, which reads the mix.

---

## 1. The short answer

1. **One mechanism for every world.** Each world keeps an amount of each gas, in moles. Blocks add to it and take from it over time. A fast step then says where each gas sits at that moment: in the air, in a sea, as frost on the ground, or dissolved in molten rock. The pressure and the mix that every reader already reads are worked out from those amounts. Nothing is switched by class or name. A giant, a lava world, Mars, Titan and a terraformed moon are the same sum with different numbers.
2. **It reaches SSE3 parity in two packages and then goes further.** Parity is: every grown world has air of its own from how it formed (AG1, with the parity audit's P3 for giants), and that air thins over the world's age by what gravity can hold against heat, starlight and the stellar wind (AG2). SSE3 did exactly that much, at one date, from a dice table. Everything after AG2 is beyond SSE3: volcanoes feeding the air through time, rock taking carbon dioxide back, sunlight breaking gases, oceans boiled off, life and built things as ordinary sources.
3. **It is a march, not a quick sum, and it is still practical.** The air depends on its own past, so it is stepped, on the grid the heat history already uses (about 250 points over 4.5 Gyr). Fast gases are set to their balance instead of being stepped, so there is no fine time loop. My estimate is a few milliseconds a world, the same order as the heat history. Nothing has been timed because nothing is built. Section 9 says where this deliberately does less than the papers.
4. **Most of the pieces exist and are not joined.** Formation already hands over outgassed water and carbon dioxide as amounts and the gas mix by mantle redox. The heat history already makes the lava. The climate already moves frost between ground and air from an inventory within a year. The magnetic design already lists the loss channels. The life history already keeps an oxygen ledger. What is missing is the store in the middle and the march that runs them together.
5. **Three honest weak spots**, each given a fudge row with its replacement stated: the temperature at the top of the air (it decides thermal escape and no cheap formula gives it well); how much nitrogen a world starts with (formation tracks no nitrogen carrier today); and chemistry driven by sunlight, which is done as a lifetime per gas, not as a reaction network.

---

## 2. What exists today (read from `main` at `f0100e0b`)

The audit's two findings are right. The detail matters for the design, so it is set out here.

| Piece | Where | State |
|---|---|---|
| A grown rocky world's air | `crates/sse-kernel/src/adopt.rs` (about line 1150) | Pressure is `atmosphere.surface_pressure` if someone typed it, else **zero**. Formation's outgassed air never reaches it. |
| Its mix | `crates/sse-surface/src/climate.rs` line 108 | "air of the default mix": the pack's Earth air, for every world. |
| Its warmth | `adopt.rs` line 1125, `packs/base-surface/pack.json` `greenhouse_k` | Equilibrium temperature plus a typed **30 K** when the world has oceans, else nothing. The pack's own note says "until an atmosphere stage exists". |
| A grown giant's air | `climate.rs` line 103 | One protosolar mix for all (fudge "W-giant-air"). |
| Air at birth | `crates/sse-formation/src/early.rs` | Good and unused: surface water (kg), carbon dioxide (Pa), mantle water (kg), mantle redox, and the gas mix a magma ocean gives off (`sse.atmosphere.outgassed_mix`: H₂, H₂O, CO, CO₂, CH₄). Read only by the advice op. No nitrogen, sulphur or noble gases. |
| The hydrogen envelope | `early.rs` `early_life` | Kept or stripped once, at birth, from a 1 Gyr sum of starlight with a typed decline (saturated 100 Myr, then t⁻¹·⁵). After that it never changes. |
| Loss over age | `sse.atmosphere.jeans_parameter` | The block exists and nothing runs it through a world's history. |
| Advice on air | `crates/sse-kernel/src/atmos.rs`, fudge F-ATMOS | "The science expects" is the birth mix only. Its own "not yet" list is this design: "the air through time (escape, weathering, the carbonate cycle, photochemistry under the world's own star)". |
| Frost and air within a year | `crates/sse-climate/src/exchange.rs` (`sse.volatile.exchange`, W8) | Built. Pressure is solved from an inventory of air plus ground ice. Mars's carbon dioxide cycle and Pluto's buffered nitrogen come from it. **This is already the fast step of section 4.2, for one year.** |
| Water leaving the mantle | melt and heat design 3.7, mantle water design 4 (HF7) | Designed: the erupted share is "a dated amount handed to the air". Nothing receives it. |
| Loss channels | magnetic fields design 6.2 (MF8) | Designed, not built: `sse.escape.*`, one block per channel, a field changing them one at a time. |
| Oxygen | `crates/sse-life/src/feedback.rs` (`AirBox`) | Built: oxygen and methane in moles with a ledger. It calls itself "the stand-in physics side until the planet layer's atmosphere and interior models exist". Its reducing gas supply is a typed 3×10¹² mol a year with a typed decline. |
| Thin air | thin air design (track TX), accepted 1 Dec | Designed: below the collisional edge each gas is supply times lifetime. Its hot end (TX8) "needs the atmosphere's per-gas inventory". |
| Per-gas inventory | megastructures design 10.4, ruling 5 | Ruled, with no owner: "a reservoir per gas with dated sources and sinks... never a terraformed flag". |

So a grown rocky world today has no air at all in the kernel, is drawn with Earth's mix, and is warmed by a constant. That is the widest gap the audit found, and it is one missing stage, not many small faults.

---

## 3. What SSE3 did (the parity list)

Read from `FrunkQ/star-system-generator` at `f42da24`. This is the list of what it could do, not how to do it.

| SSE3 | How | Audit row |
|---|---|---|
| Every rocky world has an air or none | A mix and a pressure drawn from weighted tables, filtered by temperature (`generation/planet.ts`) | B1 |
| Air burns off over the system's age | Thermal loss by a Jeans threshold that rises with age, plus a strip factor from starlight, age and (1 − magnetic shield), switched off above about 9 km/s escape speed (`physics/atmosphere.ts`) | B2 |
| Which ices a world keeps | Cold enough to be solid, and a Jeans number above 15 (`physics/volatileRetention.ts`) | part of B1 |
| Each giant has its own traces | Methane, ammonia and hydrogen sulphide at solar share × 126 M⁻⁰·⁶, with ±35% dice (`physics/giantTraces.ts`) | A1 |
| The result drives the rest | The thinned air feeds greenhouse, clouds and colour | A3, B1 |

SSE3 worked at one date (the system's age) and held nothing in between. Its numbers were fitted to the four giants and to Pluto, the Moon and Callisto. Parity for SSE4 means the same four outcomes from physics: own air, thinned by age, ices kept or lost, giants that differ.

---

## 4. The one mechanism

### 4.1 What is kept

For each world, for each gas that has a row on the data sheet:

| Store | Unit | Notes |
|---|---|---|
| **Surface store** `N_g` | mol | Everything of gas `g` that can reach the air within one step: the gas itself, the sea, frost and ice caps, and what is dissolved in a surface magma ocean. This is the megastructures design's "inventory". |
| **Mantle store** | mol | Water is HF7's `W_m` already. Carbon, nitrogen, sulphur and the decay gases (argon-40, helium-4) join it on the same rule. Owned by the heat history. |
| **Crust store** | mol | Carbon locked as carbonate, oxygen taken up by rock, water bound in crust (HF7's `W_cr`). |
| **Lost to space** | mol, per channel | A running total, so the card can say where the air went and so the books close. |

Moles, because chemistry counts molecules and the life ledger already uses them. A kilogram figure is the sheet's molar mass away. The conserved chain's rule holds: gas moves as an amount with a date, never as a description.

**The books close per element.** A gas may turn into another (methane into carbon dioxide and escaping hydrogen), so the conserved thing is the element. At every grid point, for hydrogen, carbon, nitrogen, oxygen, sulphur and each noble gas: all stores plus lost to space equals what the world was born with plus what was delivered. One test holds this to rounding over a world's whole life. This is the absolute assertion the house rules ask for.

### 4.2 Fast: where each gas sits (solved, never stepped)

Given the surface store and the ground's temperature, each gas divides between air and condensed forms in far less than a step. So it is set to its balance, as the melt design sets retained melt:

- **Air against sea or ice.** The gas's partial pressure is the weight of its store, capped by its vapour pressure at the coldest place it can reach. The cap is the sheet's vapour curve, the same row the cloud decks and W8 read. Water on Earth: almost all in the sea, a little in the air. Nitrogen on Pluto: almost all as ice, the air is its vapour. Carbon dioxide on a world that cools past its frost point: the air falls onto the poles or the night side. That is "freezing out", and it is this step and nothing more. W8's block is the same sum for one year; this is its long-term mean.
- **Air against sea, dissolved.** One partition row per gas (Henry's law). Carbon in sea water needs more than that (it depends on acidity); at first it is one cited share with a fudge row.
- **Air against molten rock.** Where the surface is molten, each gas dissolves by its solubility in melt, which the outgassing block already reads. A long-lived magma ocean keeps most of its volatiles dissolved and out of reach of escape [M1]. This is also the hot end of thin air: rock vapour is a gas whose condensed store is the ground (thin air design, TX8).

Out of this step come the facts readers already use: `atmosphere.surface_pressure` and `atmosphere.composition.<gas>`. They stop being typed or defaulted and become read-outs.

### 4.3 Slow: the terms

Each term is a block. It reads the world's state at a date and returns a rate for one or more gases, from a named store to a named store. **Each term works out for itself whether it matters**, and returns zero where it does not: there is no list of which worlds get which terms. The march adds up every term the stack provides, so a pack, Orac or a megastructure adds one by adding a block.

**Sources**

| Term | Rate from | Strong where |
|---|---|---|
| Captured gas | formation's `gas` for the world, protosolar mix from the sheet | any world that grew in the disc's gas |
| Magma ocean | `sse.atmosphere.outgassed_mix` (exists), widened to nitrogen and sulphur [O1], [O2] | every rocky world at birth |
| Volcanoes | lava erupted (the heat history's `melt_erupted`) × the gas the melt carries × the share that comes out at the surface pressure, split by redox with the same block | any world still melting; this is what receives HF7's water |
| Great eruptions | the same lava, delivered in bursts: a stream of dated eruptions whose sizes add up to the heat history's `melt_erupted` (section 6.4) | worlds that still melt; they are the short spikes of carbon dioxide and sulphur |
| Decay gases | argon-40 from potassium-40 and helium-4 from uranium and thorium (the radiogenic blocks), released as the mantle is processed | everywhere, slowly; it is why old rocky worlds have argon |
| Impacts | the impact stream's mass × the volatile share of that kind of body | young systems, dusty systems |
| Sunlight on water | water broken by ultraviolet: the hydrogen leaves by the escape term below and the oxygen stays | worlds that lose a sea [W1] |
| Life | the life history's fluxes (oxygen from burial, methane) | where there is life |
| Built | megastructures' `built.gas` component, as dated rates | where someone builds |

**Losses and moves**

| Term | Rate from | Strong where |
|---|---|---|
| Escape, heat | `sse.escape.thermal`: Jeans loss from the top of the air; a wind when the gas is barely bound or the star's extreme ultraviolet passes an onset; a light gas leaking through a heavy one is capped by diffusion [E1], [E2], [E3] | small, hot, close-in worlds; hydrogen anywhere |
| Escape, the star's wind and field | MF8's other channels: pick-up, sputtering, photochemical loss, outflow along open field lines | no field or a small bubble; they are marked argued |
| Escape, young inflated envelopes | a wind driven by the world's own heat while the envelope is puffed up [E6] | sub-Neptunes in their first 100 Myr |
| Impacts | air blown off when impact speed is several times escape speed [E1], [E7] | close in, small worlds |
| Rock takes carbon dioxide | weathering rate from temperature, carbon dioxide and wet land, capped by the supply of fresh rock [C1], [C2], [C3] | any world with liquid water on rock |
| Rock takes oxygen | reducing gases from volcanoes (they come out of the volcano term's own split) and iron in fresh rock | every world; it is why free oxygen needs a strong source |
| Carried back down | sinking plates take carbonate and water down (HF7's regassing, widened); buried carbonate under a single lid cooks out again [C2], [C4] | plate worlds; thick-crust worlds |
| Sunlight breaks gases | a lifetime per gas from the star's ultraviolet at the world in that gas's band (the light door), with fixed products [P1] | methane, ammonia, hydrogen sulphide, sulphur dioxide; faster round active stars |
| Pairs that react | the life pack's reaction table already knows which gases cannot share an air; lifetimes move from Earth-sky constants to the term above | oxygen with methane, hydrogen or carbon monoxide |
| Life, built | as sources, with the sign turned | |

Three points on the escape term, because it carries parity:

- **Thermal loss is one block with three regimes, not three terms.** They are limits on each other, not separate pipes. When the gas is tightly bound it trickles (Jeans). When the star's extreme ultraviolet passes an onset that depends on how tightly the air is bound, the top of the air flows out and the rate follows the energy absorbed [E4]. A light gas that is a small part of a heavy air cannot leave faster than it diffuses up; that cap means no world loses more than about 1% of its mass as hydrogen this way [E1]. A flowing hydrogen wind drags heavier gases with it up to a crossover mass [E3].
- **Heavy air is harder to strip than the simple formula says.** For nitrogen, oxygen and carbon dioxide, hot atoms radiate the energy away and the air stays put at far higher ultraviolet than the energy formula allows [E5], [E4]. So the efficiency is a sheet row per main gas, not one number, and it is marked argued.
- **The star's ultraviolet history comes from the star, not from a typed curve.** `sse.activity.xray_fraction` already gives it from spin and convection along the star's own life. That matters: recent measurements say Sun-like stars dim in X-rays faster than the usual power law [X1] and small red dwarfs stay bright two to three times longer [X2]. Formation's typed decline in `early.rs` is a second copy and goes.

### 4.4 The ground's temperature closes the loop

The fast step needs the temperature and the temperature needs the air. `sse.climate.grey_surface_temperature` exists and takes an infrared depth that today is typed. One new block gives that depth from the per-gas columns, using the band strengths the `sse.gas.*` blocks already hold, and it goes in front of the existing `planet.climate` flow, which takes the depth as an input. The pair is solved by bisection on a fixed number of halvings, as the heat history solves its stiff parts. This replaces the typed 30 K. It is the megastructures design's "forcing from the climate's own radiative blocks", so a greenhouse-gas factory warms a world with no special code.

It also carries the two runaways without naming them. Too much sunlight for the water a world has: the sea goes into the air, the hydrogen escapes, the oxygen is left or taken by rock [W1], [W2]. Too little: the carbon dioxide freezes out, the greenhouse falls, more freezes. Where the loop has two balances the march stays on its branch and a jump is a dated event with a reason, as the melt design rules for tides.

### 4.5 Giants and deep envelopes

A giant is the same store with hydrogen and helium as nearly all of it. Three things follow.

- **What it starts with** is its own gas plus the share of its own solids mixed into that gas. Formation already knows both masses for every world. So the enrichment is not a fit to planet mass: a small giant is enriched because its solids are a large share of it. The measured trend (heavy elements of about a core plus 9% of the rest, flattening near three times the star's share for the heaviest, with wide real scatter [G1], [G2]) is the check, and the cited fallback where a world has no formation run. How much of the solids mix upward is not known for any planet; even our own giants are layered [G3]. That share is drawn within the measured scatter from the world's seed. This is the parity audit's P3, and the dice are nature's, with a cited width, not SSE3's ±35%.
- **What you see** is the top of that envelope after each gas has condensed out at its own level. That is the parity audit's P1 (decks from the mix), which reads this store. Carbon as methane is the honest tracer of enrichment because it does not condense in the warm giants [G3]: about 4, 10, 80 and 80 times solar for Jupiter, Saturn, Uranus and Neptune [G2].
- **What it loses** is the same escape term. A close-in giant loses mass by the energy formula, which is where that formula is well tested [E1]. A sub-Neptune loses its envelope over dated time, not at birth, so formation's once-only "kept or stripped" becomes this term running through the world's first billion years.

There is no "is it a giant" test. `deep_envelope` (mass over 10 Earths and density under 2,500 kg/m³) becomes a read-out: the air is so deep that there is no reachable ground.

### 4.6 The thin end

When the air thins past the collisional edge (the weather review's: mean free path longer than the scale height), the thin air design takes over and each gas is supply times lifetime. When a thin air thickens (a GM drags a world inward, a factory runs), it hands back. The edge is computed, so the hand-over is a state, and it is a dated mark: "the air became too thin to be a gas".

---

## 5. Birth: what a world starts with

| World | Start | From |
|---|---|---|
| Grew in the disc's gas | hydrogen and helium at the protosolar mix, by the mass formation gives | `Protoplanet.gas` |
| Had a magma ocean | steam, carbon gases and hydrogen by redox, as now; nitrogen and sulphur added | `early.rs`, the outgassing block widened |
| Too small for a magma ocean | whatever its ices are, by the fast step | its own makeup |
| Icy | the ices it was built from (water, carbon dioxide, carbon monoxide groups exist; nitrogen and methane ices do not yet) | formation's groups |
| Catalogued or typed | what was measured or typed, at the date it applies to (section 6.3) | the pack, the Air box |

**Nitrogen is the gap.** Formation's solids are metal, rock, carbon, water, carbon dioxide and carbon monoxide. Nothing carries nitrogen, so no grown world could have a nitrogen air. Two steps: first, nitrogen, sulphur and the noble gases ride as cited shares of the groups that exist (nitrogen with the organics and the ices, sulphur with rock and metal), with a fudge row; later, formation gains the missing ices (ammonia, nitrogen, methane) as groups of their own, which also gives Titan and Pluto their airs from where they formed. How nitrogen splits between core, mantle and air depends on redox [O1], [O3]; the outgassing block takes it as one more solubility law.

What to expect, from the papers and not from any run of ours: reduced mantles give thin airs (under about 2 bar) of light gases that escape or condense, with nitrogen left behind; oxidised ones give tens of bars of carbon dioxide [O4]. A magma ocean leaves most of its water in the rock, so first airs are carbon-rich [O5]. For Earth, the carbon and nitrogen at the surface today are close to what the magma ocean left, and sulphur mostly came later from volcanoes [O1].

---

## 6. Time

Per `SSE4-time-scales-design.md` sections 6, 8 and 10.

### 6.1 Shape, anchor, grid

- **Shape:** march. **Anchor:** the end of the magma ocean for a grown world; the date of the measurement or the edit for a world whose air was given (6.3).
- **Grid:** the heat history's own (geometric from 1 Myr, capped at 20 Myr). The air is a few more numbers kept at each of its points, so there is one pass over time, not two. The fine early steps fall where escape is fastest.
- **Kept:** every store of 4.1, the pressure and mix, and each term's rate, at every grid point. A read at any date is a lookup with a stated rule between points.
- **Own time `tau`:** the shortest of (store over net rate) across the gases, for the pace ladder.
- **Cached** by the physics hash, with the heat line.

### 6.2 Stiff parts are solved, not stepped

- Each gas is advanced over a step by the exact answer for a steady supply and a loss that scales with the amount: `N ← N·e^(−dt/τ) + S·τ·(1 − e^(−dt/τ))`. This cannot go negative and is right at any step length.
- A gas whose lifetime is under a quarter of the step is simply supply times lifetime. Methane in an oxygen air lasts years; nobody steps it.
- The carbon dioxide thermostat answers in about a million years, less than a step. Where it runs, carbon dioxide is set to the level at which weathering equals supply, by fixed bisection.
- The fast step (4.2) and the temperature loop (4.4) are solved at each grid point.

### 6.3 Worlds whose air is given

The time design rules that a measured state is the fact and is never marched forward from birth to reach today.

- **A catalogued world** (Earth, Mars, Venus, Titan): its measured air is today's air, to the digit. Its future is marched from it. Its past is the model's run from birth, shown as a model, and **not forced to meet today**. Where the two disagree at today, the advice op says so ("the science expects 40 bar of carbon dioxide; Earth has locked nearly all of it in rock"), which is what that op was built to say. A backward march is not offered: lost gas cannot be recovered from what is left.
- **A hand-set air** (the Air box, a pasted air): a measurement at the date of the edit. It stands at that date exactly as typed, and ages from there. The card says what will go and how fast. A "Hold" choice keeps it as typed at every date, marked "held by hand", in the way the megastructures design marks mass "authored, from nowhere" (question 1).

### 6.4 Dated sources and events

A megastructure's gas plant, a GM's "a comet hits here", an eruption: each is a dated source. A dated source puts a checkpoint at its start and a short run of finer points sized by its own time (the store over its rate). The grid then still depends only on the world and what is attached to it, never on the date asked for, so the two standing tests hold. Impacts are a stream and are read per step as the time design sets out.

**Great eruptions (added 1 Dec 2026, after Alex's question at 13:23 UTC).** Alex asked whether Earth would show high carbon dioxide events and high oxygen stages. The stages come from the march as designed: the steady terms and the life terms give the slow rises and falls. The events do not, as first written. The volcano term follows the heat history's lava on steps of up to 20 Myr, and the carbon dioxide thermostat settles within a step, so a spike lasting under a million years is smoothed away. Real lava does not arrive smoothly; much of it comes in rare great eruptions. So the lava the heat history makes is delivered as a **stream** (the time design's second shape, as impacts are): bursts drawn from the world's seed by time bin, whose sizes follow a cited distribution and whose total over any long span is exactly the heat history's lava for that span. A burst above a stated size is a dated source with its own fine steps, so the air's spike and its recovery by weathering are resolved and marked. The stream reads the heat history and never feeds back into it. The size distribution and how often bursts come have not been looked up; AG0 reads them, and until then they are a fudge row. For the catalogued Earth these are the model's own eruptions, not the real ones on their real dates; a Sol pack can add known events as dated sources (question 2).

### 6.5 Marks

Published through `happenings`, each with a why built from the numbers:

| Mark | When |
|---|---|
| `envelope-lost` | the captured hydrogen falls below the rest of the air |
| `sea-lost` | the surface water store has gone to space |
| `air-froze-out`, `air-returned` | the main gas condenses onto the ground, or comes back |
| `runaway-greenhouse` | the temperature loop jumps to its hot branch |
| `thin-air`, `thick-air` | the collisional edge is crossed |
| `oxygen-rose` | free oxygen passes the level at which reducing gases no longer clear it (the life track owns the wording) |
| `last-volcanic-gas` | the volcano term ends (with the heat history's `last-lavas`) |
| `great-eruption` | a burst large enough to move the air's carbon dioxide or sulphur by a stated share; the why gives the size and how long the air took to recover |

---

## 7. What readers read

Nothing downstream changes how it reads. `atmosphere.surface_pressure` and `atmosphere.composition.<gas>` are published as now, at the date asked for. New beside them: the store per gas, each term's rate, and a line per gas in words in the thin air design's style ("nitrogen: all from the magma ocean; 4% lost to space, mostly in the first 200 Myr").

| Reader | Today | With this |
|---|---|---|
| Climate and weather | default mix, typed warmth | the world's own mix and pressure; infrared depth from the columns |
| Colour chain (parity P1, P2) | the mix it is given | the same door, now different for every world and every date |
| Giant gallery, paste an air (P4) | none | the "age" sweep is this march; a pasted air is a hand-set air (6.3) and is told what it will lose as well as what temperature it needs |
| Life (`AirBox`, L2-feed) | its own oxygen and methane store, typed reducing gases | reads volcanic reducing gases and hydrogen escape by age from here; its oxygen and methane become stores here and its fluxes become terms. This is fudges F2 and part of F3 given a physical supply. It moves only after L2-feed lands (section 16) |
| Megastructures (MG8) | none | `built.gas` is a term; nothing else to build on the air side |
| Thin air (TX4, TX8) | none | the hand-over of 4.6; rock vapour as a fast-step gas |
| Mantle water (HF7) | water handed to nobody | the volcano term receives it; regassing is a move back |
| Advice op (ATMOS) | birth mix only | "the science expects" becomes the marched air at the date, and F-ATMOS closes |
| Magnetic fields (MF8) | channel rates with nowhere to go | its blocks are the escape terms |
| Entry, aerobraking, descent | pressure as typed | the same fact, now dated |
| Surface (wind, creep, stains, ice) | `pressure_bar`, `WaterHistory::steady` | pressure and water as they were at each age, so old river valleys on a now-dry world have a cause |

---

## 8. Parity, and what goes further

| | Reaches SSE3 parity | Goes further |
|---|---|---|
| Own air on every grown world (B1) | AG1 | from formation's own amounts, not a dice table |
| Loss over age (B2) | AG2 | dated, per channel, from the star's own activity |
| Ices kept or lost | AG1 (the fast step) | the same step makes seas, frost caps and collapsed airs |
| Giants differ (A1) | P3, on this store | from each giant's own solids and gas |
| Feeds greenhouse, cloud, colour | AG1 | every date, not only today |
| Volcanoes, weathering, decay gases | | AG3, AG4 |
| Sunlight chemistry under the world's own star | | AG5 |
| Life and built things as terms | | AG6, MG8 |
| Lost seas, oxygen left behind, lava worlds | | AG4, TX8 |

Parity is AG1 plus AG2 plus P3. Alex's rule is parity before going beyond, so those come first and the rest waits its turn.

---

## 9. Cost in a browser

Alex's rule (1 Dec): lean into the real science if practical in a browser; a few simple questions per planet, not deep iterative analysis. The counts are estimates.

| Part | Work per world | Iteration? | Verdict |
|---|---|---|---|
| Fast step | one vapour-curve read per gas, about 12 gases | none | inside |
| Temperature loop | about 20 halvings, each a dozen formulas | fixed count | inside |
| Terms | about 15 blocks, most returning zero early | none | inside |
| The march | the three rows above at about 250 grid points: roughly 100,000 formula evaluations | a pass over time that the heat history already makes | a few milliseconds; **budget 5 ms a world**, measured in each package log |
| Worlds that can hold nothing | one test (can the heaviest gas stay at all) | none | skipped; a small airless rock costs microseconds |

It runs when a world is resolved for a card or a view, with the heat line, and is cached. A whole system is tens of milliseconds, once.

Where this deliberately does less than the papers:

1. **No model of the upper air.** Research codes solve the heating, cooling and flow of the top of the atmosphere on a grid. Here the top temperature is a cited table by main gas and ultraviolet flux, and escape is closed formulas with an onset. This is the largest fudge in the design.
2. **No reaction network.** Sunlight chemistry is a lifetime and fixed products per gas, scaled by the star's ultraviolet. Published photochemical models carry hundreds of reactions and iterate to a steady state.
3. **No ocean chemistry.** Carbon in sea water is one share, not a solved acidity.
4. **No three-dimensional climate.** Whether air collapses on a locked world's night side is the climate's existing day-night strength compared with the frost point, not a circulation model [P1].
5. **No equilibrium solver for rock vapour**, as the thin air design already ruled.

Each of these is a row in the fudge register with what would replace it.

---

## 10. What people would see

- **Every grown world has its own sky.** Open ten generated systems and the airs differ for stated reasons: this one kept hydrogen, this one is all carbon dioxide, this one froze its air onto the poles.
- **Body card, Air:** the gases with amounts, and under each a line of where it came from and where it went. One line for the whole air: "Lost nine tenths of its air to space in its first 400 Myr; the star was forty times brighter in ultraviolet then."
- **Air over time:** one small chart on the Air box, pressure per gas against age, with the marks of 6.5. Drawn from the kept line, so it costs nothing.
- **Scrub time and the world changes.** The colour chain reads the mix, so a young world's hydrogen haze, a sea boiling off, and a sky going from orange to blue are drawn with no extra work. This is the "always a picture" rule getting a new axis.
- **Edit and it answers.** Move a world inward and its air starts to go; the card says when it will be gone. Add methane to an oxygen air and it is told how long it lasts. Suggest, never refuse.
- **"What is interesting here"** gains honest entries: a world that has just lost its sea, an air that will freeze out in ten thousand years, oxygen with no life.

---

## 11. Blocks, sheet rows and the fudge register

**New blocks** (family names follow what exists; the builder settles them with the kernel thread):

| Block | Does |
|---|---|
| `sse.atmosphere.partition` | the fast step for one gas: air, sea, ice, melt |
| `sse.atmosphere.infrared_depth` | infrared depth from per-gas columns |
| `sse.atmosphere.captured_mix`, `enriched_mix` | birth air from formation's gas and solids (P3 shares the second) |
| `sse.atmosphere.volcanic_supply` | gas per unit lava at a surface pressure |
| `sse.atmosphere.decay_gas_supply` | argon and helium released |
| `sse.escape.exobase_temperature`, `sse.escape.thermal` | top temperature; the three-regime loss |
| `sse.escape.inflated_wind`, `sse.escape.impact` | the young envelope wind; impact loss |
| `sse.atmosphere.weathering_uptake`, `oxygen_uptake` | rock's take of carbon dioxide and oxygen |
| `sse.atmosphere.photolysis_lifetime` | lifetime of a gas under a star's ultraviolet |
| `sse.atmosphere.step` | the exact step of 6.2 |

`sse.atmosphere.outgassed_mix` is widened, not replaced. MF8's other `sse.escape.*` channels stay MF8's.

**Sheet rows** (cited, editable): per gas, solubility in melt and in water, the band used for photolysis and its products, escape efficiency as main gas; per group of solids, the nitrogen, sulphur and noble gas shares; the top temperature table; weathering's temperature and carbon dioxide dependence; the fresh rock cap.

**Fudge register rows this would add**, stated now: top temperature from a table; heavy-air escape efficiency; nitrogen and sulphur as shares of existing groups; the share of a giant's solids mixed into its envelope (a draw within measured scatter); photolysis as a lifetime; carbon in the sea as one share; impact delivery's volatile share. **Rows it would close:** F-ATMOS; W-giant-air; `greenhouse_k`; the life air box's typed reducing gases (with L2-feed); formation's typed ultraviolet decline.

---

## 12. Checks

None of these has been run. Limits are measured facts; the rest are expectations to be recorded, not tuned to.

| Check | Kind |
|---|---|
| Each element's books close over a world's life, to rounding | absolute |
| Read at a date equals stepped there in two legs, bit for bit | the time design's standing test |
| The catalogued Solar System's airs today are untouched (measured air is the fact) | limit |
| The Moon and Mercury hold no collisional air at any age after their first few Myr | limit |
| A grown Earth-like world (the formation fixture) ends within a factor of three of 1 bar, mostly nitrogen and carbon dioxide before life | expectation; it depends on the nitrogen row |
| A grown Mars-sized world at Mars's place has lost most of its air by 4.5 Gyr | expectation |
| A grown Venus-like world keeps tens of bars of carbon dioxide and no sea | expectation |
| Argon in a grown Earth's air is of order 1% | expectation, and a good one: it tests the decay and melt terms together |
| The great eruptions over any long span add up to the heat history's lava for that span, exactly | absolute; a burst is a way of delivering lava, never extra lava |
| A grown Earth-like world shows carbon dioxide spikes that decay over about a million years, and long stages of high and low oxygen once it has life | expectation |
| Worlds with and without air divide roughly along sunlight ∝ escape speed⁴ [E1] | expectation over many seeds; the shoreline is broad in the papers too [E8] |
| No world loses more than about 1% of its mass as hydrogen through a heavy air [E1] | property of the block |
| A close-in sub-Neptune loses its envelope over dated time and a distant one keeps it | expectation; replaces formation's test |
| Grown giants: methane enrichment falls with mass, Jupiter-mass near 3 to 5 times solar, Neptune-mass several tens [G2] | expectation |
| Nothing in `crates/` reads a class or a name to choose an air term | review, and a grep in the package log |

AG1 moves most surface and climate goldens for grown worlds once, on purpose (they have run on Earth's mix and a constant). That is the core lane.

---

## 12A. The acceptance test: a second Earth, grown

Asked by Alex on 1 Dec 2026 13:24 UTC (how hard would it be to make a real Earth analogue with the stages at the times we know, and see whether the physics keeps Earth "on spec") and accepted as the test at 13:26 ("good acceptance test i feel"). Package AG9. It adds no physics of its own.

**The rule: pin causes, never outcomes.** A second Earth is grown from birth beside the catalogued one. The catalogued Earth is untouched and stays as measured (6.3). The grown one is given only what happened to it, and what the physics makes of that is the result. Under the naming ruling it is labelled as a model of Earth, never as Earth.

| Pinned (inputs) | Left free (the test) |
|---|---|
| mass, orbit, spin and tilt; the Sun's own life line | liquid water at the surface throughout, under the fainter young Sun |
| bulk makeup | carbon dioxide falling over the world's life |
| the Moon-forming impact and the early heavy impacts | the first rise of oxygen (about 2.4 Gyr ago) and the second (about 0.7 Gyr ago) |
| the known great eruptions (Siberian Traps, about 252 Myr ago; Deccan, about 66 Myr ago) | the frozen-over episodes |
| the Chicxulub impact (about 66 Myr ago) | the high-oxygen stage about 300 Myr ago |
| | today: about 1 bar, 78% nitrogen, 21% oxygen, 0.9% argon, about 280 parts per million carbon dioxide before industry, a mean of 288 K, one ocean, the measured heat flow, a live magnetic field |

Every date and figure in this table is from memory and unverified. AG0 reads a source for each and fixes the list.

**How it is scored.**
- A tolerance band for each free item is written into the fixture **before the first run**. A miss is reported as a finding and its cause is fixed. No number is tuned to land a date (the rule that kept L2-feed off the Great Oxidation date).
- Life is a draw. The honest result is not one history but a share: "of N seeds, this many end like Earth, and these are the stages most often missed". It runs as a test outside the browser; the screen shows one seed's history against the known record, with the scorecard.
- The pinned causes are hand-written dated events. That feature (a user placing an event in a world's history, replacing nature's draw if they wish) is wider than air and is not designed here; AG9 needs it, or the pack's own dated-source form from 6.4, for the eruptions and impacts.

**What it stands on.** AG1 to AG4 (air, loss, volcanoes, rock), AG6 (life on the store), AG3b (great eruptions), the heat track's parked work for the lava, and L2-feed for the oxygen ledger. One gap not owned by anyone: **land area through time.** Weathering, fire and the frozen-over episodes all need to know how much land there was, and this note did not find anything that grows continents. Whoever takes AG4 checks first.

**What to expect.** It will not land on spec at the first run. Known faults already point the wrong way: the model Sun is 5% dim, oxygen today arrives about 2 Gyr early (fudge F1), and nitrogen starts as a cited share. That is the point of the test: each miss names the term to fix.

---

## 13. Packages (track AG)

Parity first. Nothing starts before its "needs".

| Package | Contents | Needs | Suggested builder | Golden |
|---|---|---|---|---|
| AG0 | Read the sources behind every figure here and score them; sheet rows of section 11 | search allowance after the items in `status/paper-search-order.md` | data sheet thread | none |
| AG1 | **Own air at birth.** The store; birth terms from formation's amounts; nitrogen, sulphur and noble gases as shares; the fast step; infrared depth from columns. Grown worlds stop using the default mix and the typed 30 K | AG0's birth rows | kernel, with climate | core, once |
| P3 | (parity audit) every giant its own air, on AG1's store | AG1 | formation, kernel | core |
| AG2 | **Loss over age.** The march on the heat grid; `sse.escape.thermal` and the top temperature; the star's ultraviolet from its activity line; the envelope's loss moved out of formation; marks | AG1; MF8's thermal channel is built here, by agreement with its owner | kernel, with the light thread for MF8 | core |
| | **SSE3 parity for air is reached here.** | | | |
| AG3 | Volcanoes and decay gases through time; receives HF7's water; carbon, nitrogen and sulphur join the mantle store | AG2; HF4b.2 and HF7.1 on main | heat flow thread | core |
| AG3b | **Great eruptions as a stream.** Bursts drawn from the seed in bins, sized from a cited distribution and summing to `melt_erupted`; each is a dated source with its own fine steps and a mark. Asked for by Alex, 1 Dec 2026 13:23 UTC (high carbon dioxide events) | AG3, AG7's checkpoints; the size distribution read in AG0 | heat flow thread, with kernel | core |
| AG4 | Rock's take of carbon dioxide and oxygen; the carbon dioxide thermostat; carried back down; lost seas and the oxygen left behind; the two runaways as marks | AG3 | climate thread | core |
| AG5 | Sunlight chemistry by lifetime under the world's own star; pair lifetimes move here; the advice op reads the marched air; F-ATMOS closes | AG2; the light door | kernel | area |
| AG6 | Life's oxygen and methane become stores here and its fluxes terms | AG4; L2-feed landed | life thread | core |
| AG7 | Dated sources and events: checkpoints, impacts both ways, the `built.gas` term (MG8's air side) | AG2; ER3 for the hook | kernel | area |
| AG8 | Screens: the Air lines on the card, Air over time, "Hold", what a pasted air will lose | AG2; P4 for paste | editing thread | none |
| AG9 | **The acceptance test: a second Earth, grown** (section 12A). A Sol history pack of dated causes; the checks fixture and scorecard over many seeds; a screen showing its history against the known record | AG4, AG6, AG3b; the heat track's parked work; L2-feed; hand-written events for the pinned causes | kernel, with the life thread | area |
| TX8 | (thin air design) the hot end, on the fast step | AG1, TX4 | climate thread | area |

AG1 and AG2 do not wait on the heat track, so parity is not held up by HF7.

---

## 14. What could be wrong

1. **The top temperature.** Thermal escape is steeply sensitive to it. A table by main gas and ultraviolet flux will be right for the cases it was made from and loose elsewhere. If it puts the shoreline in the wrong place, the fix is a better table, not a tuned threshold.
2. **Nitrogen.** With no nitrogen carrier in formation, the first pass sets how much nitrogen worlds have by a cited share. Every "is it Earth-like" result leans on that row until formation carries the ices.
3. **The energy formula on heavy air.** It overstates loss for nitrogen and carbon dioxide airs [E5]. With one efficiency for all gases, most small worlds round red dwarfs would come out airless whether or not that is true. Hence the per-gas row and the onset.
4. **The thermostat may hide faults.** Setting carbon dioxide to its balance makes every wet rocky world temperate by construction where it applies. It must switch itself off honestly: no liquid water, no fresh rock, or supply above the cap [C2].
5. **Model past against measured present.** For the real planets the run from birth will not land on today's air. I think showing the difference is right and more interesting than forcing agreement, but it will look like a fault to some. It is question 2.
6. **Cost.** 5 ms is an estimate. If blocks run inside the march cost more, the rule from the melt design applies: say so to the coordinator before working round it.
7. **A conserved chain carries mistakes faithfully.** A wrong birth amount is wrong at every later date. The per-gas "where it came from" lines are there so that a wrong answer can be traced to its term.

---

**Ruled by Alex, 1 Dec 2026 13:37 UTC ("Agree"):** a hand-made eruption draws from the world's lava budget where it can, and is marked "extra, by hand" where it cannot. So the check "great eruptions add up to the heat history's lava" holds for nature's and for hand-made ones alike, apart from the marked extra. Hand-written events themselves are designed in `SSE4-world-histories-design.md` (track WH).

## 15. Questions for Alex

1. **A hand-set air ages from the date it was set, with a "Hold" choice that keeps it as typed and says so?** Recommended: yes. It is "fill in the detail" applied to time: the GM sets one thing and the rest follows, and Hold is there when the story needs the air to stay.
2. **For catalogued worlds, today's measured air is the fact, the past shown is the model's run marked as a model, and where they disagree the card says so and nothing is forced to meet?** Recommended: yes. It is the same choice as the open life question (condition a catalogued world's history on what is observed); answering one way here suggests the same there.
3. **Build order: parity first (AG0, AG1, P3, AG2), able to start as soon as a builder is free, with AG3 onward after the heat track's parked work lands?** Recommended: yes. AG1 alone ends "every grown world has Earth's mix and no pressure".
4. **Is a march of a few milliseconds a world, run once with the heat history and cached, inside "practical in a browser"?** Recommended: yes, with the 5 ms budget measured in every package and the five simplifications of section 9 kept.
5. **Where the science does not know a number to better than a factor (how much of a giant's solids mix into its air, how much nitrogen a world starts with), draw it from the world's seed within the measured spread, and say so on the card?** Recommended: yes. Real planets scatter that much, and it is what makes two similar worlds differ honestly.

---

## 16. Routine choices, for the coordinator

1. Track letters AG; status file `handover/status/air-ages.md` owned by this thread until a builder takes it.
2. AG2 builds MF8's thermal channel; the other channels stay with MF8's owner. The two owners agree the block names before either starts.
3. Formation's once-only envelope strip and its typed ultraviolet decline go in AG2, with the formation goldens moved once on purpose.
4. The life air box moves onto this store only after L2-feed lands (AG6). Until then L2-feed can read AG's volcanic reducing gases and hydrogen escape as soon as they exist, in place of its typed supply.
5. Carbon, nitrogen and sulphur in the mantle ride the melt design's "what leaves with the melt" rule as water does; the heat flow thread owns that state (AG3).
6. P3 is built on AG1's store, not before it, so giants are not given a second private mix.
7. The new ices as formation groups (ammonia, nitrogen, methane) are a formation package, to be queued when AG1's nitrogen row is seen to matter.

---

## 17. Sources, and how far each was checked

Found with Consensus on 1 Dec 2026 (six searches). "Abstract read" means the abstract and any excerpt Consensus returned; no full paper was read. Figures quoted in this note come from those abstracts unless marked memory. AG0 reads them properly and scores them onto `handover/citations/papers/`.

**Escape**
- [E1] Zahnle and Catling 2017, ApJ, doi:10.3847/1538-4357/aa7846 (abstract read). Airs and no airs divide at sunlight ∝ escape speed⁴; the energy formula fits hot giants; diffusion limits hydrogen loss to about 1% of a planet's mass; impact erosion at impact speed 4 to 5 times escape speed. [The Cosmic Shoreline](https://consensus.app/papers/details/w:4b7a1db8-ef3b-4d8b-9d05-ef6edc885e63/?utm_source=claude_desktop)
- [E2] Gronoff et al. 2020, JGR Space Physics, doi:10.1029/2019ja027639 (abstract read). Review and common definitions of the channels; a field is not simply a shield. [Atmospheric Escape Processes and Planetary Atmospheric Evolution](https://consensus.app/papers/details/w:b91e9066-1d74-422e-a5c9-e822fcc6784d/?utm_source=claude_desktop)
- [E3] Modirrousta-Galian and Korenaga 2024, ApJ, doi:10.3847/1538-4357/ad276f (abstract read). Analytic diffusion-limited loss and crossover mass. [The Diffusion Limit of Photoevaporation in Primordial Planetary Atmospheres](https://consensus.app/papers/details/w:a0358f63-9236-4445-ad74-bddaa6fc5171/?utm_source=claude_desktop)
- [E4] Chatterjee and Pierrehumbert 2026, ApJ, doi:10.3847/1538-4357/ae2ffa (abstract read). Heavy airs: an onset in ultraviolet flux set by binding, then energy-limited or thermostat-limited loss. [Novel Physics of Escaping Secondary Atmospheres May Shape the Cosmic Shoreline](https://consensus.app/papers/details/w:bb8ec630-afb8-4156-9412-f02a082b4f8b/?utm_source=claude_desktop)
- [E5] Nakayama, Ikoma and Terada 2022, ApJ, doi:10.3847/1538-4357/ac86ca (abstract read). Nitrogen and oxygen air survives up to a thousand times today's ultraviolet through line cooling. [Survival of Terrestrial N2–O2 Atmospheres in Violent XUV Environments](https://consensus.app/papers/details/w:db668f4f-fbd0-4d4a-a71e-b7c2b827f34c/?utm_source=claude_desktop)
- [E6] Owen and Schlichting 2023, MNRAS, doi:10.1093/mnras/stad3972 (abstract read). When the world's own heat or the star's ultraviolet drives the loss of a young envelope. [Mapping out the parameter space for photoevaporation and core-powered mass-loss](https://consensus.app/papers/details/w:096c336d-531b-4872-b4a1-4188b14a014c/?utm_source=claude_desktop)
- [E7] Wyatt, Kral and Sinclair 2019, MNRAS, doi:10.1093/mnras/stz3052 (abstract read). Impacts strip small close worlds and build air on large distant ones. [The impact shoreline](https://consensus.app/papers/details/w:10076100-8c66-4ca7-b911-794cb088b1e3/?utm_source=claude_desktop)
- [E8] Ji et al. 2025, ApJ, doi:10.3847/1538-4357/adfe69 (abstract read). The shoreline is broad: it depends on the starting amount and the star's history. [The Cosmic Shoreline Revisited](https://consensus.app/papers/details/w:79997957-bd63-4982-8809-1d8fd7024a96/?utm_source=claude_desktop)
- Kubyshkina et al. 2018, ApJ Letters, doi:10.3847/2041-8213/aae586 (abstract read). A fitted formula for hydrogen airs that improves on the energy formula; a candidate cited fallback. [Overcoming the Limitations of the Energy-limited Approximation](https://consensus.app/papers/details/w:0e2eadea-ecd7-437d-85a0-7e7fd9a0bdde/?utm_source=claude_desktop)

**The star's ultraviolet through time**
- [X1] Getman et al. 2026, ApJ, doi:10.3847/1538-4357/ae2e00 (abstract read). Sun-like stars dim in X-rays faster than the usual relations. [X-Ray Evolution of Young Stars](https://consensus.app/papers/details/w:dd22bdcc-3bb3-4528-b1f4-b21642620a83/?utm_source=claude_desktop)
- [X2] Pass, Charbonneau and Vanderburg 2025, ApJ Letters, doi:10.3847/2041-8213/adda39 (abstract read). Mid to late red dwarfs: 2.1 to 3.1 times the usual ultraviolet total. [The Receding Cosmic Shoreline of Mid-to-late M Dwarfs](https://consensus.app/papers/details/w:d8231b79-d7e6-44cc-8ba6-3038633b2319/?utm_source=claude_desktop)

**Birth air**
- [O1] Gaillard et al. 2021, EPSL, doi:10.1016/j.epsl.2021.117255 (abstract read). Magma ocean airs of 40 to 220 bar; reduced gives hydrogen and carbon, oxidised gives dry carbon, nitrogen and sulphur; Earth's surface carbon and nitrogen are close to that first split; sulphur came later. [Redox controls during magma ocean degassing](https://consensus.app/papers/details/w:c907cb86-0867-42f6-bcde-13b34f9ffba6/?utm_source=claude_desktop)
- [O2] Bernadou et al. 2021, Chemical Geology, doi:10.1016/j.chemgeo.2021.120192 (abstract read). A solubility law for nitrogen in basalt by pressure, temperature and redox. [Nitrogen solubility in basaltic silicate melt](https://consensus.app/papers/details/w:d0c87a26-1be4-456a-89c2-4476c29a4f5f/?utm_source=claude_desktop)
- [O3] Suer et al. 2023, Frontiers in Earth Science, doi:10.3389/feart.2023.1159412 (abstract read). Review: volatiles between core, mantle and air. [The distribution of volatile elements during rocky planet formation](https://consensus.app/papers/details/w:8726892a-c7a0-4406-94cc-ecd394b52938/?utm_source=claude_desktop)
- [O4] Brachmann et al. 2025, Icarus, doi:10.1016/j.icarus.2024.116450 (abstract read). Below IW+1 airs stay under about 2 bar; above, tens of bars of carbon dioxide. [Distinct types of C-H-O-N atmospheres and surface pressures](https://consensus.app/papers/details/w:aebd51dd-d958-4c1d-8212-6a5fc533202d/?utm_source=claude_desktop)
- [O5] Bower et al. 2022, Planetary Science Journal, doi:10.3847/psj/ac5fb1 (abstract read). Magma oceans keep their water; first airs are carbon-rich. [Retention of Water in Terrestrial Magma Oceans and Carbon-rich Early Atmospheres](https://consensus.app/papers/details/w:67244a16-265d-43cd-aa78-0559ed0d77fc/?utm_source=claude_desktop)

**Giants**
- [G1] Chachan et al. 2025, ApJ, doi:10.3847/1538-4357/ae0cbf (abstract read). Heavy elements = 14.7 Earth masses + 0.09 × the rest, scatter 0.66 of the value; flattens at 3.3 ± 0.5 times the star's share. [Revising the Giant Planet Mass–Metallicity Relation](https://consensus.app/papers/details/w:f153ecaf-a777-4615-90ab-a253a24dfa62/?utm_source=claude_desktop)
- [G2] Thorngren et al. 2016, ApJ, doi:10.3847/0004-637x/831/1/64 (abstract and excerpt read). Carbon about 4, 10, 80, 80 times solar in Jupiter, Saturn, Uranus, Neptune. [The Mass–Metallicity Relation for Giant Planets](https://consensus.app/papers/details/w:3fc4412a-a105-487e-a24b-2d0d00473509/?utm_source=claude_desktop)
- [G3] Swain et al. 2024, Space Science Reviews, doi:10.1007/s11214-024-01098-7 (abstract read). Methane as the tracer; all four giants show layering. [Planet Mass and Metallicity](https://consensus.app/papers/details/w:7b0e612a-c1ce-4cb3-8339-8e546a390597/?utm_source=claude_desktop)

**Carbon dioxide and rock**
- [C1] Krissansen-Totton and Catling 2017, Nature Communications, doi:10.1038/ncomms15423 (abstract read). 15 to 31 °C of warming doubles land weathering, weaker than older work. [Constraining climate sensitivity and continental versus seafloor weathering](https://consensus.app/papers/details/w:2e87fcf8-43fc-436d-afec-ddb09e30ce6e/?utm_source=claude_desktop)
- [C2] Foley and Smye 2018, Astrobiology, doi:10.1089/ast.2017.1695 (abstract read). Single-lid worlds can keep a carbon cycle for 1 to 5 Gyr; weathering is capped by fresh rock. [Carbon Cycling and Habitability of Earth-Sized Stagnant Lid Planets](https://consensus.app/papers/details/w:08904ec3-f27b-4429-bb6e-a4048008e7f7/?utm_source=claude_desktop)
- [C3] Krissansen-Totton, Arney and Catling 2018, PNAS, doi:10.1073/pnas.1721296115 (abstract read). Sea floor weathering comparable to land weathering on the early Earth. [Constraining the climate and ocean pH of the early Earth](https://consensus.app/papers/details/w:3164b203-c432-4b0a-8a8f-9a3114e258cd/?utm_source=claude_desktop)
- [C4] Höning, Tosi and Spohn 2019, A&A, doi:10.1051/0004-6361/201935091 (abstract read). Carbon box models joined to thermal histories for plate and single-lid worlds. [Carbon cycling and interior evolution of water-covered plate tectonics and stagnant-lid planets](https://consensus.app/papers/details/w:c8d08930-7821-46ed-900d-ce29c402ef8b/?utm_source=claude_desktop)

**Lost seas, sunlight chemistry, the whole history**
- [W1] Luger and Barnes 2015, Astrobiology, doi:10.1089/ast.2014.1231 (abstract read). Several oceans lost round red dwarfs; oxygen left at about 5 bar per Myr on an Earth-mass world. [Extreme Water Loss and Abiotic O2 Buildup](https://consensus.app/papers/details/w:4dff126c-3884-403a-b35e-3225549f7f1b/?utm_source=claude_desktop)
- [W2] Wordsworth and Pierrehumbert 2013, ApJ, doi:10.1088/0004-637x/778/2/154 (abstract read). A cold upper air bottlenecks water loss. [Water Loss from Terrestrial Planets with CO2-rich Atmospheres](https://consensus.app/papers/details/w:bf1de1ec-0e12-4217-ad8f-369e9eedc311/?utm_source=claude_desktop)
- [P1] Turbet et al. 2018, A&A, doi:10.1051/0004-6361/201731620 (abstract read). Nitrogen, carbon monoxide and oxygen airs resist collapse; carbon dioxide freezes on a locked night side; methane and ammonia are broken quickly by strong ultraviolet. [Modeling climate diversity, tidal dynamics and the fate of volatiles on TRAPPIST-1 planets](https://consensus.app/papers/details/w:60f3a063-a32d-4f27-8d59-cf7b12094d5e/?utm_source=claude_desktop)
- [M1] Nguyen et al. 2026, ApJ Letters, doi:10.3847/2041-8213/ae9743 (abstract read). Long-lived magma oceans keep volatiles dissolved and safe from escape. [An Evolving Cosmic Shoreline and Sandbar Bounding the Rocky Airless Valley](https://consensus.app/papers/details/w:40e64c88-bf4b-4623-b24c-3caef4b36526/?utm_source=claude_desktop)
- Kite and Barnett 2020, PNAS, doi:10.1073/pnas.2006177117 (abstract read). The nearest published model to this design in shape: loss to space, magma ocean freezing and volcanic revival in one simple model. [Exoplanet secondary atmosphere loss and revival](https://consensus.app/papers/details/w:4a56ce16-79ab-4fe2-8d89-144e9db16116/?utm_source=claude_desktop)
- Krissansen-Totton et al. 2024, Nature Communications, doi:10.1038/s41467-024-52642-6 (abstract read). Losing a first hydrogen air usually leaves a substantial second one. [The erosion of large primary atmospheres typically leaves behind substantial secondary atmospheres](https://consensus.app/papers/details/w:1f46176c-6863-46c9-a555-dacd912c8dfb/?utm_source=claude_desktop)

**From memory, unverified:** the Jeans loss formula and the diffusion limit's form (textbook; the diffusion figure in `atmos.rs` is Hunten 1973 as already cited there); argon-40 as the product of potassium-40 decay.
