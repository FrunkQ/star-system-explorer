# SSE4: shrinking worlds, thin air made from the ground, and small magnetic bubbles (track TX)

**Status: accepted by Alex, 1 Dec 2026 10:22 UTC** ("yes to all... the tornados you can miss"; question 4 at 10:22: "new rule makes sense"). Rulings in section 11A. The flux ropes ("tornadoes") are dropped from scope. Nothing here is built. Written by the thread "Design Mercury's scarps and exosphere generally" (Fable, design only) on Alex's ask of 1 Dec 2026 09:01 UTC. Checked against `main` at cdc94b21. The questions as put to Alex are in section 11 and his answers in 11A. Checked against Alex's browser-cost rule of 1 Dec in section 7A.

Alex's ask, in short: Mercury would be more realistic with the wrinkles of a shrinking planet, an exosphere ("different atmosphere systems") and the "aurora tornadoes"; is this an Orac test; could it be done with the blocks we have; these look like general cases for iron-rich worlds and worlds close to their star, where other elements could be ionised into the thin air, so maybe a general system; the point is interesting descriptions, and an occasional image, for storytelling and science; BepiColombo will bring more.

Every figure below carries its source. A figure marked *(from memory)* has not been read in a source and must not be built on until it has.

---

## 1. Short answers

1. **Should it be general? Yes, and none of the three is about Mercury.** They are three mechanisms that every world already qualifies for or does not, by its physical state:
   - **A. A world changes size as its inside cools, freezes or melts**, and its rigid outer shell breaks to fit. Shrinking gives thrust scarps (Mercury, the Moon). Swelling gives rifts (an ice moon whose ocean is freezing). One mechanism, both signs.
   - **B. Any surface open to space makes its own thin air**, atom by atom, from sunlight, heat, the stellar wind and meteoroid hits. Mercury, the Moon, Ceres, the icy moons and asteroids are the thin end; a lava world's rock-vapour air is the same flow at a hotter surface.
   - **C. A small magnetic bubble under a strong wind** is pushed down to the ground, opens and closes in minutes, and drops its particles onto bare rock instead of into air.
2. **Could it be done with the blocks we have? The maths yes, the plumbing no.** Nearly every relation here is a one-line cited formula, which is exactly what an Equation block is. What is missing is the same short list the white dwarf chain is waiting for (a world's history as a wire, a cited table with interpolation, flows whose answers become a body's facts, facts passed by name) plus two new general pieces (section 7).
3. **Is it an Orac test? Thin air (B) is a very good one, and I recommend it as the "second paper never built by hand".** In an exosphere the atoms never meet, so each gas and each release process is separate. A new paper therefore adds one row or one block and breaks nothing else. Lithium (the Nature Communications paper Alex linked) is a perfect example. Shrinking (A) is not an Orac test: it reads the kernel's heat history and writes landforms, so we build it by hand. The bubble (C) is mostly built already (MF6, MF9); its new part is small.
4. **When? Not now.** Systems before content: A reads the heat history, which is mid-change (HF4b.2 and HF7.1 are parked), and B needs ER3 and the table block. I recommend accepting the design, building nothing until those land, and letting B's worked example (sodium) be the second user that the white dwarf demo's general pieces need anyway.

---

## 2. What Alex sent, and what could be read

| Link | Reached from the cloud? | What it is |
|---|---|---|
| YouTube Ez84ivwlIlY | title and description only | Anton Petrov, "BepiColombo Arrives at Mercury: 4 Strange Discoveries Scientists Just Made" (30 Nov 2026). Chapters: Mercury is shrinking way too much; Mercurian atmosphere has lithium; are there meteorites from Mercury on Earth; why BepiColombo is exciting. The video itself was not watched. |
| nature.com s41467-025-61516-4 | no (fetch refused); abstract and excerpts read through Consensus | Schmid et al. 2025 [E1]: lithium found in Mercury's exosphere, from MESSENGER's magnetometer. |
| sciencedirect S0019103525002611 | yes | Rider-Stokes et al. 2025 [S1]: two iron-free, pyroxene-rich meteorites as possible analogues of Mercury's surface. A laboratory paper about the ground's look, not about a process. |
| agupubs 10.1029/2026GL124067 | no (fetch refused); abstract read through Consensus | Nishiyama et al. 2026 [C4]: Mercury's shrinkage is under-counted because fresh rough ground hides old scarps. |
| pubmed 40617837 | page returned nothing | Not read. Probably the PubMed entry of the lithium paper (the video lists it beside the Nature link); not confirmed. |

**None of the four papers is about "aurora tornadoes".** I have read that phrase as two real things at Mercury: flux transfer events, twisted ropes of magnetic field that form where the Sun's field joins the planet's (NASA's 2009 press release called them "magnetic tornadoes", *from memory*), and the electrons that rain down the field onto the ground and make it glow in X-rays [M3]. If Alex meant something else, section 6 is the part to correct.

What the sources say, as far as they were read:

- **Shrinking.** Mercury's radius change from its faults has been argued between about 1 and 7 km. Recent work: 2 to 3.5 km whatever the sample [C1]; about 6.3 km if wrinkle ridges count, 1.2 km if they do not, with a fast spell of 0.02 to 0.04 km/Myr from 4.1 to 3.9 Gyr ago that may mark the inner core's birth [C2]; at most 1 to 2 km [C3]; and all of these biased low, by up to 30%, because ejecta and rough ground hide scarps [C4]. Weak, low-angle faults lubricated by graphite would also mean more shortening for the same relief [C5]. The Moon's late shrinkage is about 42 to 46 m over the last 400 Myr, a stress of about 4 MPa, and the lack of old scarps suggests its strong shell held until late [C6].
- **Thin air.** Mercury's exosphere holds hydrogen, helium, sodium, potassium, calcium, magnesium, aluminium, iron and manganese, and now lithium, seen only now and then, so most likely thrown up by single meteoroid hits [E1]. Freshly ionised atoms are picked up by the wind and make waves at their own gyration frequency, which tells their mass; that is how lithium, helium and hydrogen were found with a magnetometer alone [E1], [E2], [E3]. Hits by 10 to 20 cm meteoroids, about one a day, each brighten the exosphere tenfold for a short time [E4]. The release processes are known and separable: photon-stimulated desorption, ion sputtering, impact vapour, heat, and electron-stimulated desorption [E5], [E6], [E7], [E8]. Sputtering by the average wind gives about 10²³ atoms a second over the whole planet, less than older estimates [E9].
- **The bubble.** Mercury's magnetosphere is driven by reconnection: showers of ten or more flux ropes at 52% of 3,748 boundary crossings [M1]; on four passes under coronal mass ejections (wind pressure 140 to 290 nPa) the dayside bubble was gone below 300 km altitude [M2]; electrons reach the ground and make calcium fluoresce in X-rays, organised by magnetic latitude and local time [M3].
- **Beyond the Solar System.** The same surface-made air, taken to a molten surface, is the "mineral atmosphere" of hot rocky planets: mostly sodium, O₂, O and SiO over a volatile-free magma [X1], with the pressure set by vapour balance with the melt [X2]. One review already treats the Moon, Mercury and lava worlds such as CoRoT-7b and 55 Cancri e as one family [X3].

---

## 3. Where SSE4 is today

- **Scarps exist, but as a class rule with a typed count** (S6, `packs/base-surface/pack.json`, `crates/sse-surface/src/regimes.rs`). Only a `stagnant-lid` world gets them; the count is 4 per million km² times the share of heat flow lost, (q0 − q)/q0; heights are 300 m upward scaled by radius against 2,440 km, which is Mercury's own radius; dates are spread evenly over the cooling. That is a Mercury special by another name, and it is on the "processes, not classes" list to replace.
- **The heat history already holds what shrinking needs.** `CoreStep` (`crates/sse-surface/src/core.rs`) has the mantle and core temperatures, the inner core's radius and the lid's heat terms at every step. Nothing turns them into a change of radius.
- **Thin air is an edge with nothing behind it.** The weather review made "airless" a computed edge (mean free path against scale height) and says "that gives an exosphere, not a wind field". Nothing computes the exosphere. Air loss by channel (MF8, which names sputtering and pick-up) is designed and not built. The megastructures design already asks for air as a per-gas inventory with dated sources and sinks. Space weathering is a stand-in block. No fact anywhere gives the meteoroid flux at a world.
- **The bubble is mostly built.** MF6 gives what stops the wind (own field, ionosphere or bare surface) and Mercury's nose at 1.33 radii; MF9 part 1 gives where aurorae land; `sse.induction.response` exists. Missing: how often the bubble is pushed to the ground, how much ground the wind reaches, what the particles do when they land on rock, and how busy the boundary is.
- **Known faults that bear on this, not fixed here.** The generated Mercury's dynamo dies 4.4 Gyr ago (MF1, in the fudge register), so only the Sol fixture's measured field gives it a bubble. Catalogued Mercury reads 23% iron like every catalogue body, though SOL4 gives it a 0.69 core share. Section 6 reads whatever field a world publishes and section 5 whatever ground it has, so both improve by themselves when those are fixed.

---

## 4. Mechanism A: a world changes size, and its shell must fit

**The physics.** A world's volume changes when its parts change density. The radius follows as ΔR/R = ΔV/3V. The terms, each a block, summed at every step of the heat history that already runs:

| Term | Sign | From |
|---|---|---|
| Mantle cools or warms | shrinks or swells | expansivity × temperature change × mantle volume |
| Core cools | shrinks | the same for the core; metal expands more than rock, so a big core matters more |
| Inner core freezes | shrinks | the density step from liquid to solid iron alloy × volume frozen |
| Melt leaves the mantle to make crust | swells | crust is lighter than the rock it came from (the melt track's erupted and intruded volumes) |
| An ocean freezes onto an ice shell | swells | ice I is lighter than water; the ice-shell thickness blocks exist |
| Deep phase changes move | either | the phase profile's boundaries as temperature changes |

This is why iron-rich worlds are the scarred ones: more of the volume is metal, and metal both shrinks more per degree and freezes with a density step. It is also why it must be general: an early Moon that warms first swells and rifts before it shrinks, and a freezing ocean moon stretches its shell and cracks open. Neither needs a new rule.

**From size change to faults.** The published fact is a dated radius history. The shell's strain is ΔR/R. A second term is added the same way: as a world's spin slows its bulge relaxes (the spin history exists), which squeezes low latitudes east to west and turns faults north to south [C7]. These go into one **shell strain ledger**, so later terms (a tidal bulge, a great volcanic load, a moon spiralling in) join without new machinery.

Then, as a process strength in the standing form: stress from the accumulated strain against the shell's strength in thrust or in extension, to the depth where rock stops breaking and starts to flow, which the lid's own temperature profile gives. Below the ratio of one the shell takes it elastically and nothing shows. That is the Moon's case: about 4 MPa and only small, late scarps [C6]. Above it, the excess strain is taken up by faults whose total shortening equals that excess. Fault height follows from the slip and the dip; length from the slip-to-length ratio of faults (a cited data row, with [C5]'s weak-fault case as a material property, not a setting). Each fault is dated by when its share of the strain arrived, so a world that shrank fast early and slowly since has mostly old scarps and a few young ones [C2], [C8]. Later craters and lava bury them through the renewal that already exists, which is [C4]'s hiding effect for free.

On a world with moving plates the same strain is swallowed at plate edges, so no global scarps appear. That is read from the lid-mobility strength, not from a class.

**What comes out.** A dated radius history; the strain ledger; scarps, wrinkle ridges or rifts with dates and a why ("this scarp formed 3.9 Gyr ago as the inner core began to freeze"); whether the world is still shrinking, and so a quake rate for a settlement to worry about. The S6 scarp rule, its 2,440 km and its even dates are removed.

**Checks, never tuning targets.** Mercury's radius change lands inside the argued 1 to 10 km and is reported against it; the Moon shows little and late; Earth shows none; a freezing ocean moon shows extension; a world twice Mercury's iron share shows more. If the model's Mercury misses, that is information about the heat history, and the number is not adjusted.

---

## 5. Mechanism B: thin air made from the ground

**The switch.** Not "is it Mercury" or "is it airless". The weather review's edge already decides: where the mean free path at the ground exceeds the scale height, atoms hop and never meet. Above the edge the ordinary atmosphere code runs. Below it, this runs. Because atoms do not meet, **each gas is worked out alone**, and for each gas the amount aloft is simply supply rate × how long an atom stays up. That independence is what makes this cheap, exact enough, and friendly to blocks.

**Sources** (each a block giving atoms per m² per second, for any surface):

| Process | Driver | Strong where |
|---|---|---|
| Heat (evaporation, sublimation) | the gas's vapour pressure at the ground's temperature | hot day sides; ices anywhere; rock itself on lava worlds |
| Photon-stimulated desorption | ultraviolet photon flux × cross-section × how much of the element is at the surface [E6] | close to any star, more so an active one |
| Ion sputtering | flux of wind or trapped ions that reach the ground × yield for that mineral [E8], [E9] | no bubble, an open cusp, or a moon inside a giant's radiation belts |
| Electron-stimulated desorption | electron flux to the ground × cross-section [E7] | under auroral rain (section 6) |
| Impact vapour | meteoroid mass flux × speed² × vapour yield [E4], [E10] | close in, where everything moves fast; dusty systems |
| From inside | helium and argon from radioactive decay (the radiogenic blocks), plus wind atoms that stuck and come back out | everywhere, slowly |

**Losses** (each a block giving a lifetime): escape by a hop faster than escape speed; ionisation by starlight, after which the ion is carried off by the wind or steered by the field; a push from starlight on atoms that scatter strongly (sodium, potassium), which draws them into a tail; sticking to cold ground, which walks volatiles hop by hop to the night side and the polar shadows and is one supply for the shadow ice the surface track already wants.

**Which gases.** Whatever the ground is made of, from the composition the world already carries, plus what the wind and meteoroids bring. No typed list. Alex's point that other elements could be ionised in is the ionisation block doing its ordinary job: every element with a row gets a lifetime, and the ions become the bubble's own plasma (section 6).

**The hot end is the same flow.** As the ground nears melting, the heat source's vapour pressure climbs until the gas is thick enough to collide. At that point the edge flips and the result is handed to the atmosphere code as a rock-vapour air of sodium, O₂, O and SiO [X1], [X2]. So one mechanism runs from the Moon to a lava world, and "implausible is not a limit" holds: a GM who drags a world inward watches its thin sodium haze become a real, glowing mineral sky.

**What comes out, per gas.** Column amount, height, where it sits (day, dawn, poles, tail), the share from each source in words ("sodium: 70% sunlight, 25% impacts, 5% wind"), loss to space, and its glow in its own spectral lines through the light suite. Also dated flashes: a large impact (the impact stream already draws them) raises the gases for hours, which is how lithium shows [E1].

**The occasional image.** Honest brightness only. Mercury's sodium tail is far too faint for the eye, so True shows nothing by default. It appears through the one-lens system as a narrow-band filter and a long exposure, which is how the real pictures are taken, and on the chart as a drawn tail with its why. A hot enough world shows its glow unaided.

**For play.** The pick-up waves are a real survey method: a ship's magnetometer, parked upwind, reads which masses are being ionised and so what the ground is made of, without landing [E2]. One block (gyration frequency from charge, mass and field) and a sensor row for MF15.

**What it deliberately does not do.** It never feeds the climate (there is no heat in it). It is worked out when something asks (a card, a lens, a sensor, a sifter), not in every resolve. Comet comae are the same physics at a huge supply rate and already have their own code; joining the two is noted, not planned.

**Checks.** Mercury's and the Moon's sodium columns within a factor of a few of measured [E11]; sodium's source split in the published order; helium present from decay alone; Europa and Ganymede get thin O₂ from trapped-ion sputtering of ice with no new block; total wind sputtering for Mercury near 10²³ atoms a second [E9].

---

## 6. Mechanism C: a small bubble under a strong wind

Built already: the obstacle, its nose distance and shape (MF6), where the open field lines land (MF9). Four general additions, all read from published state:

1. **Pushed to the ground.** The star's wind pressure is not one number: it has gusts and dated ejections (O10). From its spread, the share of time the nose distance falls to the surface, and so the share of ground the wind reaches directly. At Mercury this happens under strong ejections [M2]. This number is the sputtering source's input in section 5.
2. **A big metal core pushes back.** When the wind squeezes the bubble quickly, currents induced in a conducting core resist. `sse.induction.response` exists; here it stiffens the nose distance for worlds whose core fills most of the planet. Iron-rich worlds again, by physics.
3. **Where the rain lands.** `sse.aurora.power` already gives the particle power. One comparison decides what it does: the gas column above the ground against the stopping depth of the particles. Enough gas, and it is an aurora in that gas's lines (built). Not enough, and it reaches the ground, where it makes the surface elements fluoresce in X-rays [M3], releases atoms (section 5) and darkens the soil over time (the weathering stand-in's proper replacement). So an airless magnetised world has an aurora you can only see in X-rays, drawn on the ground at the oval. That is the true answer to "does Mercury have aurorae".
4. **How busy the boundary is.** Close to a star the wind is strongly magnetised, so reconnection runs fast and nearly all the time, and a small bubble turns over in minutes where Earth's takes about an hour (*from memory*) [M4], [M5]. Two blocks give a reconnection strength from the wind's state at that distance and a turnover time from the bubble's size. The flux ropes ("tornadoes") are then published as a rate and a size, not simulated one by one, since no single rope changes anything. The Mag layer may draw ropes at that rate as a picture, marked illustrative like the outer field lines already are.

Needs MF5 (the wind's own field and the Alfvén surface) for item 4. Inside the Alfvén surface there is no bow shock at all and the planet is wired to the star, which MF5 already covers.

---

## 7. Can today's blocks express it?

| Piece | As Equations today? | General piece missing | Who else needs it |
|---|---|---|---|
| Radius change terms (A) | Yes, each is one line | The heat history's steps as wires ("a world's history at a date") | white dwarf chain (audit section 6, first row) |
| Expansivities, freezing density step, fault ratios | Data rows | None; they go on the data sheet, cited | |
| Strain to fault totals (A) | Yes | None | |
| Placing and dating the landforms (A) | No, and rightly: a fixed engine | **New:** a landform rule's driver is any published fact by name, not the fixed list (`cooling`, `heat`, `heat-now`) | every surface process still on a typed driver |
| Each source and loss rate (B) | Yes, all one line | A cited table with interpolation (yields, ionisation rates, scattering strengths) | white dwarf chain |
| One answer per gas (B) | Probably, with list wires; untested | A worked, tested example of a flow run once per item of a list | white dwarf rubble per element |
| The answers becoming the body's facts (B, C) | No | Flows attached to a kind of object (ER3 per-record hooks), facts passed by name | white dwarf chain; megastructures |
| Ultraviolet flux at a place (B) | Yes | None; the light door serves it | |
| Meteoroid flux at a world (B) | No fact exists | **New:** a system dust fact (flux and speed against distance) from the belts and comets the system already has | space weathering, ship hazard, zodiacal light |
| Ground reached by the wind, stopping depth, turnover time (C) | Yes | Wind field strength at a distance (MF5) | MF5's own consequences |

So the honest answer to "with the blocks we have": no kernel physics has to be invented, about two dozen small Equations and a few dozen data rows would be written, and they cannot be wired up until four pieces already owed to the white dwarf demo exist, plus two small new ones.

---

## 7A. Cost in a browser (Alex, 1 Dec 2026 09:24 UTC)

Alex's rule, given after this note first reached him: "lean into the real science IF PRACTICAL (in a browser). eg a few simple questions for each planet is miliseconds... deep iterative analysis - probbaly not suitable". Each mechanism checked against it. The counts are of formula evaluations and are estimates; nothing has been timed because nothing is built.

| Part | Work per world | Iteration? | Verdict |
|---|---|---|---|
| A, radius history | six one-line terms added at each step of the heat history that already runs | none | well inside the rule; no new pass over time |
| A, strain and fault totals | about ten formulas, once | none | inside |
| A, placing faults on the map | the surface engine's existing landform pass, with scarps as one more kind | none | inside, **with one limit:** Mercury has thousands of mapped faults. Only the largest are placed, up to the landform budget S6 already keeps; the rest are a total (a count and a strain) on the card, not objects |
| B, thin air | about ten formulas per gas (six sources, four losses), about ten gases: roughly a hundred evaluations, only when a card, lens or sensor asks | none | inside; well under a millisecond |
| C, bubble under gusts | four or five formulas; the share of time pushed to the ground is one closed-form read of the wind's pressure spread | none | inside |
| C, flux ropes | two formulas for a rate and a size | none | inside |
| Hot end (TX8), rock-vapour air | see below | **yes, in the published method** | **simplified** |

Where this note deliberately does less than the papers do, so that it stays a few simple questions:

1. **No particle simulation of the exosphere.** The research models follow millions of hopping atoms [E8]. Here the amount aloft is supply × lifetime in closed form. The cost is that where the gas sits is given as a few zones (day side, dawn, poles, tail) with one formula each, not a map, and the walk of volatiles to the cold poles is a single share, marked argued.
2. **No plasma simulation of the bubble.** The research uses global plasma codes. Here everything comes from the nose distance already computed and published scalings for how often and how big.
3. **No chemical equilibrium solver for lava worlds.** The published rock-vapour models solve a coupled gas and melt chemistry by iteration. TX8 instead reads a cited table of each gas's vapour pressure against temperature for a few melt compositions and interpolates. That is a table in the fudge register with its replacement stated, and it is the only place in this design where the proper method is too heavy for the browser.
4. **No fault mechanics.** Faults are not grown or interacted; their sizes are drawn from the published size statistics so that their total matches the strain.

Nothing here adds work to the resolve of a system that nobody is looking at closely: A rides on the heat history, B and C are answered on request.

---

## 8. Is this an Orac test?

**Thin air: yes, and it complements the white dwarf demo.** Alex's demo plan (29 Nov) ends with "a second paper never built by hand is the clincher". Thin air suits that role because:

- Each gas and each process is independent, so a paper maps to one small addition that cannot break the rest. Lithium [E1] is "add a lithium row, the gyration-frequency block and a sporadic impact source". Electron-stimulated desorption [E7] is "add one source block". Helium [E3] is "add a decay source".
- The result shows at once: a new line on the body's thin-air card with its why, a new sensor reading, sometimes a new glow.
- It uses the same general pieces as the white dwarf chain and nothing white-dwarf shaped, which is the audit's own condition that each general piece has a second user before the demo.
- It keeps giving. BepiColombo's science phase starts in March 2027 [S1], so there will be a run of new papers that nobody, human or model, has built before. Each is a fresh, fair test.

For the test to be fair we build the frame and one gas (sodium, the best measured) by hand as the worked example, and leave every other gas and at least one process for Orac to add from papers.

**Shrinking: no.** It needs the kernel's heat history and writes into the surface engine. An Orac job could later change a material row (graphite-weak faults [C5]) and see the scarps change, which is a nice small shot, not the test.

**The bubble: later, small.** The turnover and rope scalings could be an Orac addition once MF5 is in.

---

## 9. What people would see

- **Body card, "Thin air"** (only where the edge says exosphere): the gases in order, each with amount, source split in words and loss; "last large impact flash" when there is one.
- **Body card and Atlas, landforms**: scarps or rifts with dates and the reason; a line "still shrinking: about N m per million years" or "stretching: its ocean is freezing".
- **Mag layer**: the bubble pushed in under a gust, the X-ray footprint on bare ground, ropes drawn at the published rate (illustrative).
- **Lens**: a sodium filter and long exposure reveal the tail; X-ray band shows the ground aurora.
- **Stories and sifters**: "a world that is shrinking under your settlement", "air you can only see in one colour", "the storm that took the sky away for an afternoon" (a dated ejection that removed the dayside bubble), "the survey that read the ground from orbit".
- **Why?** on every number, as everywhere.

No new screen and no tab: these are sections of existing cards and layers.

---

## 10. Packages (track TX), if accepted

Order within each mechanism only; none starts before its "needs".

| Package | Contents | Needs | Suggested builder | Checks |
|---|---|---|---|---|
| TX0 | Read the sources behind every figure here and score them on the citations list; data sheet rows (expansivities, freezing density step, fault ratios, sputter and desorption yields, ionisation lifetimes) | Consensus allowance after the items of `status/paper-search-order.md` | data sheet thread | every row cited and read |
| TX1 | Radius history: the volume terms as blocks, summed along the heat history; published as a dated fact | HF4b.2 and HF7.1 on main (the history must stop moving first) | heat flow thread | section 4's checks; energy and mass untouched |
| TX2 | Shell strain ledger (size change, spin-down) and the fault totals; landform rule driver by named fact; S6 scarp rule replaced, rifts on swelling worlds | TX1; S0b's strengths | proven core (surface) | Moon little and late, Earth none, a freezing ocean moon extends; surface goldens change once, on purpose |
| TX3 | System dust fact: meteoroid flux and speed by distance | small-bodies facts | small bodies thread | Earth's measured dust infall within a factor of a few |
| TX4 | Thin air frame and sodium by hand: source and loss blocks, per-gas flow, facts on the body, card section | ER3, the table block, TX0, TX3 | light thread (it owns line glow and the escape side of MF8) | section 5's checks |
| TX5 | **Orac's test:** the other gases and electron-stimulated desorption from the papers, as a pack | TX4, ND5 | Orac, on camera or not | each addition passes the kernel's checks; ours kept to compare only for sodium |
| TX6 | Bubble under gusts: ground reached, core stiffening, rain onto ground with X-ray footprint | MF6 (built), O10 | light thread | Mercury's dayside bubble lost only under strong ejections; no visible aurora without gas |
| TX7 | **Dropped (Alex, 1 Dec: "the tornados you can miss").** Turnover time and rope rate; Mag layer drawing. Section 6 item 4 stays as a record of the science only | | | |
| TX8 | Hot end: hand-over from thin air to rock-vapour atmosphere at the edge, from a cited vapour-pressure table and no equilibrium solver (section 7A) | TX4, the atmosphere's per-gas inventory | climate thread | a lava world's dayside pressure in the published range [X2] |
| TX9 | Sodium filter and long exposure in the lens; pick-up wave sensor row | TX4, one-lens L packages, MF15 | lens thread | tail invisible unfiltered, visible filtered |

Fudge register entries this will add, stated now: the rock-vapour pressure table standing in for an equilibrium solver; gas placement by zone; the slip-to-length ratio's spread; the elastic limit's width; meteoroid vapour yield; surface binding energies where unmeasured for a mineral; reconnection strength's scaling; ropes drawn from a rate.

---

## 11. Questions for Alex

1. **Accept the three as general mechanisms, with no Mercury special?** Recommended: yes. Mercury, the Moon, ocean moons and lava worlds all fall out of the same three.
2. **Make thin air the second Orac test, the "paper never built by hand", with sodium built by us as the worked example and lithium, helium and the rest left for Orac?** Recommended: yes. It is cheap, visible, shares its general pieces with the white dwarf demo, and BepiColombo will keep supplying unseen papers from 2027.
3. **Build nothing now; start TX1 only after the heat track's parked work lands, and TX4 only after ER3 and the table block?** Recommended: yes (systems before content; renderer and heat keep priority). TX0's reading can use spare search allowance.
4. **Replace the built S6 scarp rule (class-gated, Mercury's radius typed in) rather than keep it beside the new one?** Recommended: yes, in TX2, with the surface goldens changing once on purpose.
5. **Aurora on an airless world shown only in the X-ray band and the Mag layer, never as a visible curtain?** Recommended: yes. It is the true picture and a better story than a faked glow.
6. **Sodium tails and other thin-air glows shown at honest brightness, so they need a filter and a long exposure unless the world is hot enough to show unaided?** Recommended: yes, through the one lens.
7. **Flux ropes ("tornadoes") published as a rate and size and drawn illustratively, not simulated one by one?** Recommended: yes ("don't simulate what makes no difference").
8. **Did "aurora tornadoes" mean flux transfer events and the X-ray ground aurora, as read here?** If it meant something in the video I could not watch, say what and I will correct section 6.

## 11A. Rulings (Alex, 1 Dec 2026)

- 09:24 UTC, a standing rule: "lean into the real science IF PRACTICAL (in a browser). eg a few simple questions for each planet is miliseconds... deep iterative analysis - probbaly not suitable". Section 7A.
- 10:22 UTC, on question 4 after a fuller explanation: "new rule makes sense - better physiacs able to be used across more use cases? yeah?" The S6 scarp rule is replaced, not kept beside the new one.
- 10:22 UTC: "yes to all... the tornados you can miss - discussed the the video with an image". So questions 1 to 6 are rulings as recommended. On 7 and 8: the tornadoes were something shown in the video, and they are left out. TX7 is dropped; section 6 items 1 to 3 (the bubble pushed to the ground, the core pushing back, the rain landing on rock) stand.

So: three general mechanisms and no Mercury special; thin air is Orac's second test with sodium built by hand; nothing is built until the heat track's parked work, ER3 and the table block land; an airless world's aurora is shown only in X-rays and the Mag layer; thin-air glows at honest brightness through the lens.

---

## 12. Sources

Read means the abstract, and excerpts where open, through Consensus on 1 Dec 2026, or the page itself where noted. None has been scored on the citations list yet (TX0).

**Shrinking**
- [C1] Loveless and Klimczak 2025, AGU Advances, doi:10.1029/2025av001715. [Several Kilometers of Global Contraction on Mercury](https://consensus.app/papers/details/w:4880d6be-3ee7-4092-8780-2b2334c5638c/?utm_source=claude_desktop)
- [C2] Broquet and Andrews-Hanna 2026, JGR Planets, doi:10.1029/2025je009584. [Mercury's Tectonic and Geodynamic History: 1](https://consensus.app/papers/details/w:b52e9c9c-ec8c-4bf1-ac05-b56acd3b0951/?utm_source=claude_desktop)
- [C3] Watters 2021, Communications Earth and Environment, doi:10.1038/s43247-020-00076-5. [A case for limited global contraction of Mercury](https://consensus.app/papers/details/w:492d3f2c-8ba5-4e09-bfd5-978a544f7674/?utm_source=claude_desktop)
- [C4] Nishiyama et al. 2026, GRL, doi:10.1029/2026gl124067 (Alex's link). [Underestimation of Planetary Contraction Due To Obscuration by Surface Roughness](https://consensus.app/papers/details/w:1d5cf504-225b-41ed-8d64-ac1def7e0d6d/?utm_source=claude_desktop)
- [C5] Vergara Sassarini et al. 2026, Nature Communications, doi:10.1038/s41467-026-75459-x. [Graphite lubricates Mercury's global contraction](https://consensus.app/papers/details/w:e7ffbb9d-a7fb-4c6d-aeb2-cb56c9f332f6/?utm_source=claude_desktop)
- [C6] Watters et al. 2026, Planetary Science Journal, doi:10.3847/psj/ae9eae. [Thrust Faulting and the Late-stage Contraction of the Moon](https://consensus.app/papers/details/w:31780174-7965-465f-ba8c-e1d7a54e4168/?utm_source=claude_desktop)
- [C7] Dombard and Hauck 2008, Icarus, doi:10.1016/j.icarus.2008.06.008 (title only read). [Despinning plus global contraction and the orientation of lobate scarps on Mercury](https://consensus.app/papers/details/w:a80ef360-5af6-49dd-a615-b7200f22625b/?utm_source=claude_desktop)
- [C8] Banks et al. 2015, JGR Planets, doi:10.1002/2015je004828 (title only read). [Duration of activity on lobate-scarp thrust faults on Mercury](https://consensus.app/papers/details/w:a8d38862-5a92-4b57-adb8-36ce4dbac9cb/?utm_source=claude_desktop)
- Already in the pack: Byrne et al. 2014, Nature Geosci. 7, 301, doi:10.1038/ngeo2097.

**Thin air**
- [E1] Schmid et al. 2025, Nature Communications, doi:10.1038/s41467-025-61516-4 (Alex's link). [Detection of lithium in the exosphere of Mercury](https://consensus.app/papers/details/w:c0b81ae6-b890-446a-9984-2bcbfd858431/?utm_source=claude_desktop)
- [E2] Lammer et al. 2025, Frontiers in Astronomy and Space Sciences, doi:10.3389/fspas.2024.1499346. [Ion cyclotron waves: a tool for characterizing neutral particle profiles in extended exospheres](https://consensus.app/papers/details/w:64d1b275-9977-431f-9bc6-5096c6c3c19c/?utm_source=claude_desktop)
- [E3] Weichbold et al. 2025, JGR Planets, doi:10.1029/2024je008679 (title only read). [Helium in Mercury's Extended Exosphere Determined by Pick-Up Generated Ion Cyclotron Waves](https://consensus.app/papers/details/w:e171de79-35ec-452d-98b5-7ee3c3da6d05/?utm_source=claude_desktop)
- [E4] Cassidy et al. 2021, Planetary Science Journal, doi:10.3847/psj/ac1a19. [Detection of Large Exospheric Enhancements at Mercury due to Meteoroid Impacts](https://consensus.app/papers/details/w:96b736d3-5555-4992-9de9-60cec1558524/?utm_source=claude_desktop)
- [E5] Wurz et al. 2022, Space Science Reviews, doi:10.1007/s11214-022-00875-6. [Particles and Photons as Drivers for Particle Release from the Surfaces of the Moon and Mercury](https://consensus.app/papers/details/w:52a12550-8c47-442c-bb30-4badcac109c9/?utm_source=claude_desktop)
- [E6] Yakshinskiy and Madey 1999, Nature, doi:10.1038/23204 (title only read). [Photon-stimulated desorption as a substantial source of sodium in the lunar atmosphere](https://consensus.app/papers/details/w:1ddb0a9c-e829-4b18-8a30-34e10d46b555/?utm_source=claude_desktop)
- [E7] Killen et al. 2025, Planetary Science Journal, doi:10.3847/psj/addf37 (title only read). [An Estimate of the Importance of Electron-stimulated Desorption of Sodium at Mercury](https://consensus.app/papers/details/w:5b8efeeb-cef5-41f6-8b41-d428efe603e9/?utm_source=claude_desktop)
- [E8] Killen et al. 2022, Planetary Science Journal, doi:10.3847/psj/ac67de. [The Influence of Surface Binding Energy on Sputtering in Models of the Sodium Exosphere of Mercury](https://consensus.app/papers/details/w:681cd93b-9515-4aaa-9cc7-9726409a7e23/?utm_source=claude_desktop)
- [E9] Szabo et al. 2025, JGR Planets, doi:10.1029/2025je009058. [Updated Estimates of the Sputtering Contributions to the Exosphere of Mercury From Magnetospheric Ion Precipitation](https://consensus.app/papers/details/w:8ae673b0-113c-426b-a2e2-877e80560679/?utm_source=claude_desktop)
- [E10] Pokorný, Sarantos and Janches 2017, ApJ Letters, doi:10.3847/2041-8213/aa775d (title only read). [Reconciling the Dawn-Dusk Asymmetry in Mercury's Exosphere with the Micrometeoroid Impact Directionality](https://consensus.app/papers/details/w:98af94eb-8368-453a-a22f-8751812716b6/?utm_source=claude_desktop)
- [E11] Leblanc et al. 2022, Space Science Reviews, doi:10.1007/s11214-022-00871-w (title only read). [Comparative Na and K Mercury and Moon Exospheres](https://consensus.app/papers/details/w:c54ffde3-1b3e-4515-bcb8-2513680a69c6/?utm_source=claude_desktop)

**The bubble**
- [M1] Sun et al. 2020, GRL, doi:10.1029/2020gl089784. [Flux Transfer Event Showers at Mercury](https://consensus.app/papers/details/w:d5345b8b-134b-48db-a580-fa1b9ddfcf45/?utm_source=claude_desktop)
- [M2] Slavin et al. 2019, JGR Space Physics, doi:10.1029/2019ja026892. [MESSENGER Observations of Disappearing Dayside Magnetosphere Events at Mercury](https://consensus.app/papers/details/w:bfcd79be-decb-47ae-940e-dfc50d151498/?utm_source=claude_desktop)
- [M3] Lindsay et al. 2022, JGR Space Physics, doi:10.1029/2021ja029675. [MESSENGER X-Ray Observations of Electron Precipitation on the Dayside of Mercury](https://consensus.app/papers/details/w:c8a2753d-9aeb-49dd-87f8-1d01284814a7/?utm_source=claude_desktop)
- [M4] Slavin, Imber and Raines 2021, Geophysical Monograph, doi:10.1002/9781119815624.ch34. [A Dungey Cycle in the Life of Mercury's Magnetosphere](https://consensus.app/papers/details/w:dabfae4d-6172-4b7f-be7b-195cd3dd73db/?utm_source=claude_desktop)
- [M5] Sun et al. 2021, Science China Earth Sciences, doi:10.1007/s11430-021-9828-0. [Review of Mercury's dynamic magnetosphere](https://consensus.app/papers/details/w:f1d7d8ce-38c0-47f8-a0ac-aa16b16f62de/?utm_source=claude_desktop)

**Hot rocky worlds**
- [X1] Schaefer and Fegley 2009, ApJ, doi:10.1088/0004-637x/703/2/l113. [Chemistry of Silicate Atmospheres of Evaporating Super-Earths](https://consensus.app/papers/details/w:2883f038-9321-40a3-b4c1-d3bb6f5c6a32/?utm_source=claude_desktop)
- [X2] Kite et al. 2016, ApJ, doi:10.3847/0004-637x/828/2/80. [Atmosphere-Interior Exchange on Hot, Rocky Exoplanets](https://consensus.app/papers/details/w:875cf5ed-28b8-40d8-aa0f-af36463ce598/?utm_source=claude_desktop)
- [X3] Lammer et al. 2022, Space Science Reviews, doi:10.1007/s11214-022-00876-5. [The Exosphere as a Boundary](https://consensus.app/papers/details/w:37c6d647-2eea-4f5d-ae10-87e5458f7047/?utm_source=claude_desktop)

**The ground's look**
- [S1] Rider-Stokes et al. 2025, Icarus 441, 116713, doi:10.1016/j.icarus.2025.116713 (Alex's link; page read). Iron-free pyroxene meteorites as Mercury analogues: a red-sloped spectrum with no absorption bands. One for the picture track's Mercury ground row, not for this design.
