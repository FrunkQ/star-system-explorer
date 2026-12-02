# SSE4: plasma and radiation onto moons (packages PL0 to PL3)

**Status: accepted by Alex, 1 Dec 2026 22:34 UTC ("agree with all"), with all four recommendations of section 9. Nothing here is built.** Written by the thread "Design plasma radiation onto moons" (Fable, design only) at the coordinator's request, after the builder of PQ10 ("Build dirty ice and coloured frosts") measured that the kernel puts far too little energy onto the icy moons for radiation to colour them. It follows Alex's direction of 1 Dec 2026 13:36 UTC (parity with SSE3, then beyond, picking up realism) and his standing rules: physics from causes, never tuned; state decides, never a name; quick sums a browser can do per planet; cited, editable blocks; a published table only as an honest, listed fallback.

Read with `SSE4-magnetic-fields-design.md` (section 3.4, magnetospheres, belts and aurorae) and `SSE4-dirty-ice-and-coloured-frosts-design.md` (section 4, the top layer; section 7, the block `sse.surface.radiation_at_ground`).

---

## 1. The short answer

1. **The gap is real and it has two parts, and the larger part is not ions.** At Europa the measured energy onto the ground is 0.125 W/m². The kernel gives 0.003. Read from the table in the paper that measured it (Cooper and others 2001, Table II), four fifths of that energy is electrons between 20 keV and a few MeV, and one fifth is ions. So the belts the kernel already has look about thirty times short in electrons, most likely below the 1 MeV they were built to count, and the hot ions are missing altogether. Both need mending. Ions alone would close a fifth of it.
2. **One mechanism: a plasma ledger per magnetosphere.** Gas leaves moons (and the planet's own upper air, and the star's wind leaks in). A share of it is ionised and picked up by the spinning field. That gives a mass rate, a disc mass, and an energy the disc holds. A hot population sits on top of it, holding about twice the disc's energy of rotation at both Jupiter and Saturn. Its pressure, where gas has not cleaned it out, gives the energy falling on each moon. Every step is one multiplication a browser does once per planet.
3. **State decides.** A world gets a plasma disc when it has a field, spin, and something leaking gas inside the field. Earth gets a small one from its own air and the solar wind by the same sums. Nothing asks whether the planet is a "gas giant" or the moon is "Io".
4. **Two steps cannot be derived in quick sums, and the note says so.** How much of the gas becomes plasma is a chemistry balance that the papers solve by iteration. What heats the hot population is not known: the paper the figures come from says "the causal processes are not understood". Both go in as cited rows, with the measured values of Jupiter and Saturn as their two anchors, listed in the fudge register.
5. **Other things read the same ledger for nothing extra:** thin air made by sputtering, the dose and hazard map for ships, aurora power, how far the magnetosphere reaches, and a glowing gas ring around a volcanic moon's orbit.
6. **Four packages, PL0 to PL3.** PL0 only measures. It should run first, because it will show how much of the gap the electron belt closes on its own.

---

## 2. What was measured, read from the papers

Energy onto the ground, from Cooper and others 2001, Table II, in the paper's units (keV per cm² per second) and converted here (1 keV/cm²/s is 1.602e-12 W/m²; the conversion is mine).

| Where | Protons | Oxygen ions | Sulphur ions | Electrons | Total | Total, W/m² | Kernel today, W/m² |
|---|---|---|---|---|---|---|---|
| Europa, whole globe | 1.2e10 | 1.8e9 | 3.0e9 | 6.2e10 | 7.8e10 | 0.125 | 0.003 |
| Ganymede, polar cap | 1.0e9 | 3.2e8 | 6.6e8 | 3.4e9 | 5.4e9 | 0.0087 | 0.0007 (one figure for the globe) |
| Ganymede, equator | 3.2e7 | 8.8e7 | 1.4e8 | none | 2.6e8 | 0.00042 | |
| Callisto, whole globe | 2.3e7 | 2.6e7 | 5.2e7 | 1.2e8 | 2.2e8 | 0.00035 | not measured |

The kernel column is the builder's measurement of energy into the top 0.5 kg/m², as the coordinator passed it on. The paper's figures are for particles above about 20 keV and are stated as lower limits.

What else the same paper says, which the mechanism must reproduce:

- Electrons carry most of the energy everywhere except Ganymede's equator, and "bombard mainly the trailing hemisphere". The peak near the centre of the trailing face can be ten times the flux elsewhere and several times the global mean.
- Ganymede's own field keeps electrons off a band within about 40 degrees of its equator, and ions within about 30 degrees. That is why its pole gets twenty times its equator.
- Heavy ions do the sputtering; light particles do the chemistry at depth. Europa loses a millimetre of ice in 61,000 years at least. That is 15 kg/s over the globe (my arithmetic from the paper's rate).
- Cold plasma, neutral atoms from Io's ring, and dust from space each bring ten thousand to a million times less energy. They matter as supplies of material (sulphur onto Europa), not as energy.
- An older Voyager measurement in the same paper (Mauk and others 1996) gives 1.4e10 for ions and 7.9e10 for electrons at Europa's orbit, so the split is not a one-off.

At Saturn (abstracts only, the full papers are still to fetch):

- Mimas takes an electron energy flux "forty times smaller" than Europa's (Cooper and others 2010). Against Europa's electron figure that is about 0.0025 W/m² (my division). The kernel gives 0.00008 for Saturn's inner moons, again about thirty times short.
- Protons of 1 to 50 MeV bring only 2e8 and 3.7e7 eV/cm²/s at Mimas and Enceladus (Paranicas and others 2011). That is nothing beside the electrons.
- keV ions do not survive in Saturn's inner magnetosphere because the gas from Enceladus removes them by charge exchange. Ion weathering matters at Dione and Rhea, electron weathering at Mimas (Paranicas and others 2008).

So the same short factor of about thirty shows at both planets, in electrons. That points at the belt's energy below 1 MeV, not at one planet's numbers.

---

## 3. What the kernel holds today

- `crates/sse-field/src/belts.rs` holds trapped electrons only. It caps them at the Kennel and Petschek limit, gives them a spectrum with a break at 1.5 MeV (2.5 MeV where a moon feeds plasma), and reports flux above 1 MeV and a dose behind shielding. It has no ions, no cold plasma, and no "energy onto a moon" output.
- The field stage takes `plasma_source_kg_s` for each body. It is typed by hand: 1000 for Jupiter in `crates/sse-field/data/sol-field.json`, and 0.0 for every generated world in `crates/sse-kernel/src/fields.rs`. It moves the aurora oval and switches the belt's spectrum. Nothing works it out from the moons.
- So a generated giant with a volcanic moon has no plasma at all, and Saturn has none either.

---

## 4. The mechanism: a plasma ledger per magnetosphere

Every body with a field gets one ledger. Each line is a block with its own view. Figures in brackets are the anchors from Bagenal and Delamere 2011, read from the full text, unless marked.

**4.1 Gas in.** Add up what the kernel already knows leaves each moon inside the field: volcanic gas that escapes, plume vapour, and sputtered ice (section 4.6 below feeds this back, once, not round and round). Add the planet's own upper air and a small leak of the star's wind. (Io 600 to 2600 kg/s, Enceladus 70 to 750 kg/s; Jupiter's own air about 35 kg/s; wind leak at a tenth of a percent gives 150 kg/s at Jupiter and 3 kg/s at Saturn.)

**4.1a How the gas leaves a moon (added 1 Dec 2026 after acceptance, on the PL1 builder's question; a refinement inside 4.1, sums mine with torus figures from memory, not checked).** The kernel has no "volcanic gas that escapes" for an Io: nearly all of what a volcano puts out refreezes, and what leaves is stripped by the disc itself. So supply is one of two kinds, chosen by state.

- *Injected.* A plume whose vapour escapes puts gas straight into the field (Enceladus). Read from the plume block.
- *Stripped.* The disc's flow knocks gas off the moon. Where the moon's air (held by frost's vapour pressure or a volcanic column) is thick enough to stop the ions, the loss is limited by the push of the flow: disc density times relative speed squared times the moon's cross-section, divided by the moon's escape speed, times a cited factor of order one, and never more than outgassing and sublimation can replace. For Io that gives about 930 kg/s against a measured tonne a second. Where the air is too thin to stop ions, the loss is surface sputtering instead (Europa, about 15 kg/s).
- *The loop closes in one step.* Stripping feeds the disc that does the stripping. With the transport time fixed, the loop either dies or runs away; at Io its gain comes out near one (about 0.4 with a 40 day transport time), which fits the paper's remark that Io's output looks regulated. What regulates it is that plasma leaves faster when there is more of it: the paper gives 0.26 t/s with 50 to 64 days and 1.4 t/s with 14 to 23 days. That relation is a cited row. Setting the gain to exactly one then gives the rate by one formula, no iteration. My sum lands a factor of a few below the measured rate, which is at the edge of the pass bar and must be told if it holds.
- *The state test.* If the gain cannot reach one even at the longest transport time, stripping does not sustain itself, and the disc holds only what is injected plus the planet's own air and the wind leak.

**4.2 Pickup.** New ions are swept up to the field's spin speed. The speed that matters is the spin speed at the moon's orbit less the moon's own orbital speed: 57 km/s at Io, 26 km/s at Enceladus (Delamere and others 2007). The energy each ion gains is half its mass times that speed squared (270 eV for oxygen and 540 eV for sulphur at Io). This is plain arithmetic from the field stage's spin and the orbit.

**4.3 The ionised share. Cited row, not derived.** At Jupiter a third to a half of the gas becomes plasma and the rest leaves as fast neutral atoms. At Saturn 17 to 38 percent becomes plasma, and far more stays as gas: Jupiter holds 1.5 million tonnes of plasma to 70 thousand tonnes of gas, Saturn 83 thousand tonnes of plasma to a million tonnes of gas. The papers put the difference down to the pickup energy, four times lower at Enceladus, which is too little to keep the electrons warm enough to ionise. Working that out properly is an iterated chemistry model. The proposal is a short editable row: ionised share, and how long gas lasts before it is lost (about a day at Jupiter and about forty days at Saturn, my division of the masses by the rates), each against pickup energy, with these two systems as anchors. Two anchors is thin and the row says so.

**4.4 The disc.** Disc mass is the plasma rate times the time plasma takes to work its way outward: one to nine weeks at both planets, twenty to sixty days typical. That time is a cited row. Check (my sums): 500 kg/s for 40 days is 1.7 million tonnes against 1.5 measured at Jupiter; 60 kg/s for 30 days is 160 thousand tonnes against 83 at Saturn. The disc's energy of rotation is half its mass times its speed squared (measured totals 7.5e18 J at Jupiter, 8e16 J at Saturn).

**4.5 The hot population. Cited row, not derived.** The paper's Table 5 gives the energy held by energetic ions as 1.4e19 J at Jupiter and 1.6e17 J at Saturn. Those are 1.9 and 2.0 times each disc's energy of rotation (my ratios). So the rule proposed is: hot ions hold twice the disc's rotation energy. It holds at two very different planets, but it is an observed ratio and not a cause; the authors say the heating is not understood. For a field with no disc worth the name (Earth), the same line reads from the wind instead: about one percent of the wind's energy onto the magnetosphere goes in (the paper's figure, from Pu and Kivelson 1983), times how long it is held. For Earth that gives the right order for the ring current by my sum from memory, which a builder must check against a paper before it is trusted.

*Ruled 2 Dec 2026 on the builder's reading of Mauk 2004 and Fu 2024.* The total stays at twice the disc's rotation energy and is not raised to fit (fudge row PL-hot-energy). It lies in a sheet whose half-thickness is a fixed share of the distance, 0.12, a cited row (fudge row PL-hot-sheet, "hot sheet thickness not derived"). Expect Jupiter's pressure at 20 radii 2.4 to 3.3 times below Fu's 2 nPa, and tell it. Built in PL2: 0.55 nPa, 3.7 times low, told.

**4.6 Where the hot ions are, and where gas removes them.** Spread the hot energy outward from the source as a pressure that falls more gently than the field's own pressure (the paper: "considerably flatter than 1/R^6"), and cap it where it would exceed what the field can hold. Then remove it where the gas of 4.3 is thick enough that an ion swaps its charge and escapes before it is carried outward. That one comparison gives both planets their measured shape: hot ions dominate beyond about 9 planet radii at both, and Saturn's inner moons see almost none. The cross-section for the swap is a data sheet row still to fetch.

*Ruled 2 Dec 2026 on the builder's reading of Mauk 2004 and Fu 2024.* Pressure falls as distance to the 2.9 power (Fu et al. 2024), a cited row checked against Sergis et al. 2010 at Saturn (fudge row PL-hot-profile). The cap is dropped as a working step and kept only as a guard (plasma beta, reported per moon). The inner edge is the charge-exchange cut, worked out per species through each moon's gas ring with the Lindsay and Stebbings 2005 cross-sections (fudge row PL-charge-exchange); the outer edge is the magnetopause.

**4.7 Energy onto a moon.** For a hot gas with pressure P and typical particle speed v, the energy crossing a surface is about three eighths of P times v. Check at Europa (my sum): the measured ion energy, 0.027 W/m², needs a hot pressure of about 6e-9 Pa which is roughly a tenth of the field's pressure there, taking the field at Europa as 450 nT from memory. Then three rules shape it on the globe, all from state:

*Ruled 2 Dec 2026 on the builder's reading of Mauk 2004 and Fu 2024.* Typical energy over field strength is constant (the first adiabatic invariant), anchored at Europa (1 MeV at 505 nT) and checked at Saturn 9 radii, 58 keV (fudge row PL-hot-moment). Speed per species uses the ledger's mix, with the protons' share of the energy a cited row anchored on Cooper et al. 2001 Table II, 71% (fudge row PL-hot-proton-share). As built in PL2: electrons drift against the spin where the dipole points along it and with it where reversed, and the crossover is about 24 MeV at Europa and 1.1 MeV at Mimas; ions land trailing by 1 − ½ min(1, gyroradius over moon radius) (fudge row PL-ion-face); a moon's own dipole meets its host's by pressure, r/R = (2 B_moon / B_host)^(1/3), and closes its lines below cos²λ = R/r, 48° at Ganymede against measured 30 to 40° (fudge row PL-own-shield).

- **Which face.** Slow particles are overtaken by the moon or overtake it according to the spin speed against the orbit speed, so they hit the trailing face where the field spins faster than the moon orbits. Fast electrons drift the other way, and above a crossover energy (about 1 MeV at Europa, by Cooper and others 2010) they hit the leading face. The crossover is a quick sum from the field strength and the two speeds. This replaces PQ10's fudge row "the width of the leading-face electron band".
- **Big orbits wrap round.** An ion whose circle in the field is bigger than the moon reaches the whole globe. That too is one sum per species.
- **Own shields.** A moon with its own field keeps particles off its equator below a cut-off energy (Ganymede). A moon with thick air stops them in the air (Titan). Both read facts the kernel already has.

**4.8 The electrons.** The belt block keeps its job. Its spectrum is extended down to about 20 keV and its energy integral is checked against section 2's table. If PL0 finds the belt is short across the whole spectrum, the cause is the cap or the source and is fixed there. If it is short only below the break, the fix is the shape of the spectrum. Either way no figure is tuned to the table: the table is the test.

**4.9 Material, not only energy.** The cold disc sweeping over a moon delivers ions to the trailing face: sulphur onto Europa, which is PQ10's "a volcanic neighbour's sulphur" supply with a real rate at last. Rate is disc density times the relative speed, cut by how much the flow is turned aside near the moon (a factor of 5 at Europa and 3 at Ganymede in Cooper and others 2001; a cited row).

*As built in PL2 (2 Dec 2026).* The disc is steady: what the moons inside a distance add each second flows out past it, in a sheet whose half-thickness is a cited 0.11 of the distance (Io's torus), at an outward speed that rises in proportion to distance and spends the disc's transport time between the innermost source and the edge. One deflection factor, Europa's 5, serves every moon (fudge row PL-cold-disc). Europa gets 65 ions per cm³ against about 110 measured.

---

## 5. The fallback table

Section 2's measured figures go into the repo as a cited check table for the Sun's moons. They are the test for PL2. They are used as values only if question 2 below is answered that way, and then only for catalogued moons, each one a row in the fudge register that names the physics it stands in for.

---

## 6. Who else reads it

| Reader | What it takes | What changes |
|---|---|---|
| PQ10c, radiation paints (Europa) | energy onto the ground by face, and sulphur delivered | Europa's trailing face stains at a real rate; closes the fudge row "ions' energy taken as equal to the electrons'" |
| PQ10a, Saturn's moons | electron energy by face at Mimas, Tethys, Dione | the leading-face bands have a cause |
| Thin air (shrinking worlds and thin air design) | sputtered gas per moon | Europa's and Ganymede's oxygen air has a source; it also feeds 4.1 |
| Ship dose and the hazard map | ions added to the electron dose | thin shielding is honestly worse near Europa; heavy ions matter for electronics |
| Aurorae | power available to the oval and to each moon's footprint | a check against measured 200 to 800 GW at Jupiter and 10 to 30 GW at Saturn; a moon's footprint spot becomes possible |
| Magnetosphere size | the disc's pressure | Jupiter's reach doubles from about 42 to 65 to 90 radii, as measured; the wireframe bubble is the right size |
| True view | a faint glowing ring at a volcanic moon's orbit | Io's ring puts out 1.2 to 2.5 TW in ultraviolet; visible glow is small and needs its own figure |
| Air that ages | loss of a moon's or planet's air to the disc | one more loss term, already costed |

---

## 7. Packages

All golden lane, one at a time, because the field stage's outputs change.

- **PL0, measure (small).** No physics changes. Print the belt's energy onto each large moon by energy band and by species beside section 2's table, for Jupiter and Saturn. Fetch the Saturn papers' tables. The result decides how PL2 splits between "mend the belt" and "add the hot ions".
- **PL1, the ledger's supply side.** Gas in, pickup, ionised share, disc mass and rotation energy, the gas ring's mass. `plasma_source_kg_s` stops being typed and is worked out; the typed 1000 for Jupiter becomes the test. Generated worlds get discs where their state earns one. Depends on the heat thread's fix to the plume that vents from Mimas (HF6), or Saturn's disc will sit at the wrong moon.
- **PL2, the hot population and energy onto moons.** Sections 4.5 to 4.9 and the belt extension of 4.8. Supplies `sse.surface.radiation_at_ground`. Test: section 2's table within the bar set by question 1, and Ganymede's pole to equator ratio. PQ10c waits on this.
- **PL3, the readers.** Sputtered air and its feedback, ions in the ship dose, aurora power check, magnetosphere size, the glowing ring. These can go to each reader's own thread.

Cost in the browser: a dozen multiplications per magnetosphere and a handful per moon, once per survey. No iteration.

---

## 8. What could be wrong

- The factor of two in 4.5 rests on two planets and on totals the paper calls "one significant figure at best". It could fail badly for a field unlike either.
- The ionised share row has two anchors. A moon with ten times Io's output would likely not ionise the same share; the paper says as much for Enceladus at its strongest.
- The kernel figure is energy into the top 0.5 kg/m², and the paper's is all the energy arriving. Electrons stop at 0.6 mm of ice on average at Europa by the same table, so part of the factor of thirty may be energy that goes deeper than the layer measured, not energy the belt lacks. PL0 settles this before anything is changed.
- My check sums in section 4 are arithmetic on the papers' figures, not kernel runs. PL0 replaces them with measurements.
- Io's and Enceladus's outputs vary by factors of five and ten over years. The ledger holds a steady mean.
- The Saturn figures are from abstracts. The electron comparison for Mimas depends on what "Europa's" meant in that abstract.
- Uranus and Neptune have tilted fields and no strong moon source. The ledger should give them almost nothing, which is right as far as I know, but no paper was read for them.

---

## 9. Questions for Alex (answered)

Alex agreed with all four recommendations on 1 Dec 2026: a factor of three is the pass bar; the physics value is shown with the fault told, the measured table only as a listed fallback; the factor-of-two rule goes in as a cited fudge row; PQ10c waits for PL2.

1. **How close is close enough?** The papers themselves claim one significant figure. Recommended: the test passes when the kernel is within a factor of three of each measured row, with the misses listed as honest faults.
2. **Where the quick sums still miss by more than that, what do the Sun's own moons show?** Recommended: the physics value everywhere, with the fault told, and the measured table used as a value only if a picture would otherwise be plainly wrong, as a listed fudge row.
3. **Accept "hot ions hold twice the disc's rotation energy" as a cited rule though nobody knows its cause?** Recommended: yes, in the fudge register, as the best that is known. The alternative is a measured profile per planet, which only works for the Sun's planets.
4. **Should PQ10c (Europa's stain) wait for PL2, or run now on the measured table?** Recommended: wait. PL0 is small, and a table built now would be thrown away.

---

## 10. Sources

Three Consensus searches and two full texts (Bagenal and Delamere 2011; Cooper and others 2001, read to its Table II and section 7). Everything else is from abstracts and is marked so above.

- Bagenal and Delamere 2011, Flow of mass and energy in the magnetospheres of Jupiter and Saturn. https://consensus.app/papers/details/w:c704ad10-f939-4c07-b432-2db990bf367f/?utm_source=claude_desktop
- Cooper, Johnson, Mauk, Garrett and Gehrels 2001, Energetic ion and electron irradiation of the icy Galilean satellites. https://consensus.app/papers/details/w:0323c246-1bcf-4320-a006-cfa99e832326/?utm_source=claude_desktop
- Delamere and others 2007 (Io and Enceladus compared). https://consensus.app/papers/details/w:a84f2cbc-6cc3-479f-9051-8f815361dba2/?utm_source=claude_desktop
- Delamere and Bagenal 2013 (radial transport rates). https://consensus.app/papers/details/w:496492d0-894a-4f8e-acef-23b31b1e5ef1/?utm_source=claude_desktop
- Sergis and others 2009, 2010 (Saturn's hot ion pressure). https://consensus.app/papers/details/w:dc0b6ec8-f19f-4812-ac8c-0d8dae1b7d77/?utm_source=claude_desktop and https://consensus.app/papers/details/w:cc3f760e-39f8-48f7-abd4-f87d5d24bd3d/?utm_source=claude_desktop
- Paranicas and others 2008, 2011, 2014 (Saturn's moons). https://consensus.app/papers/details/w:824105a2-ca0a-4f47-a667-25c16a1937ce/?utm_source=claude_desktop , https://consensus.app/papers/details/w:c451aa03-6281-4180-a437-00ad8bfd7ccf/?utm_source=claude_desktop , https://consensus.app/papers/details/w:d7f5617a-2ee2-42b8-b156-ed75933ab9cf/?utm_source=claude_desktop
- Cooper and others 2010 (Mimas against Europa). https://consensus.app/papers/details/w:43a52487-16ee-49f9-b089-34dc3a32eb69/?utm_source=claude_desktop
- Nordheim and others 2017, 2022; Addison and others 2023; Yoffe and others 2026 (depth and face at Europa and Saturn's moons). https://consensus.app/papers/details/w:5f408fd9-016f-473e-bf55-ba1311c6e58b/?utm_source=claude_desktop , https://consensus.app/papers/details/w:bab88412-101a-49ca-be1f-c7060ffcf0f9/?utm_source=claude_desktop , https://consensus.app/papers/details/w:059ba1d8-a9d9-4433-ad98-5484b4cec5b8/?utm_source=claude_desktop , https://consensus.app/papers/details/w:8956e440-fdd7-4c85-b01e-0336b8c7f147/?utm_source=claude_desktop
