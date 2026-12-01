# SSE4: megastructures, cities and terraforming gear as built things (track MG)

Status: **ACCEPTED by Alex, 29 Nov 2026 19:24 UTC** ("Yes to all mega structures - they sound great"), all fourteen questions of section 16 as recommended; rulings in section 16A. Design only (Fable); nothing here is built. MG is a code only and is never shown in the product. Mock-up: https://claude.ai/artifact/8zgdUqSFeaVMx5k1GxP1Hu (the same structures in Chart, the four Wireframe looks and True, with the tweak controls); a copy sits in project files at `sse4/handover-screens/MG-mockup/`.

Alex's asks (29 Nov 2026, 12:50 to 12:54 UTC):

> "It's definitely worth doing the design work on megastructures because they may impact some of the other design choices elsewhere in the software. I think it's basically going to be optional components in physics change that run."

> "And feel free to suggest more megastructures. In the design mock up what they would look like in each view 2d (chart), wireframe and real. And how they may vary or be hand tweaked in looks and capability. How hard to add a option for wireframe for filled poly. Same basic shapes but with flat lit polys?"

> "Are cities megastructures??? They can impact their world so could have physics blocks. Also on planet terraforming gear. Realistic"

The starting point is his ruling of 23 Nov (V3 gap 15, `handover/memory/sse4-megastructures.md`): **"constructs are just constructs"**. A megastructure is big enough to affect the system at stellar level, so it is a construct with physics blocks attached, as an autopilot is attached; thrust blocks for a stellar engine; no special case.

Read with: `SSE4-future-tech-design.md` (section 6, every construct one rule set; limit 7, materials), `SSE4-compound-ships-design.md` (mounts, budgets, stations), `SSE4-shadows-on-climate.md` and `status/shade.md` (SH5 waits on this), `SSE4-conserved-chain-design.md` (reservoirs and dated transfers), `SSE4-edits-reach-design.md` (the physics in force, ER3), `SSE4-exotic-objects-design.md` 15.9 (dated pushes on a star's path), `SSE4-life-from-energy-design.md` (the Arriving line, 5.4 extra power), `SSE4-ship-flight-design.md` (the plan is the state), `SSE4-view-styles.md`, `handover/rendering-rules.md`, `handover/packages/ST-gen.md` (the station builder's megastructure line), `handover/status/systems-audit-2026-11-29.md` (question 7).

Figures in this note are from memory and **unverified**: the paper search is out until 1 Dec 2026. Each is marked "(unverified)" and is checked by the builder of the package that uses it, as the standing citation rule requires.

---

## 1. The short answer

1. **The subject is anything built that changes the physics around it.** A Dyson swarm, a city, a greenhouse-gas factory on Mars, a sunshade at L1 and a space elevator are the same kind of thing at different sizes. "Megastructure" is not a kind; it is a label read off the result (how much of its world or star it touches), exactly as a world's class is read off its processes. So the answer to "are cities megastructures?" is: **a city is a built thing with the same components; a big enough city earns the label on the same reading**, and nothing in the physics asks which it is.
2. **A built thing is a construct.** Same record, templates, Known to, retire, mounts, flight log, history. No new object type.
3. **What makes it matter is its components.** A component is one small flow of cited blocks on a named hook. The kernel runs whatever components a construct carries, and only those: an ordinary ship carries a drive and an autopilot; a swarm carries "intercepts light" and "re-radiates heat"; a city carries "releases heat", "emits light", "releases gas" and "changes the ground". This is Alex's "optional components in physics that run".
4. **There are about a dozen component verbs, and every structure is a mix of them.** Intercept light, redirect light, collect power, reject heat, emit light, push, hold up (support), lift or move mass, add or remove gas, change the ground, hold air or water, spin. Section 5 lists them; section 7 shows forty structures built from them with no special code.
5. **Every component writes into a door that already exists, or into one new door.** Shade, the climate's heat terms, the light descriptions, the conserved chain's dated transfers, the dated pushes on orbits. The one new door is **the light door**: one place that answers "how much light, in which bands, arrives at this point at this date", subtracting what is in the way and adding what is reflected or re-emitted. Today at least seven places work starlight out for themselves (section 10.1). This is the biggest constraint this design puts on the rest of the software, and it is worth doing now whether or not a megastructure is ever built, because ringshine and planetshine (SH2, SH3) need the same door.
6. **The books close.** Light that is intercepted is reflected, passed, used or turned to heat, and heat leaves as infrared, so a swarm *must* glow; mass a structure is made of came from somewhere (Mercury, a belt, the star itself) by dated transfers; a push on a star is momentum the light carried away. Each has an absolute check.
7. **Physics shows the cost, never forbids.** The same future-tech limits size it: a ring world at 1 AU needs a material 30,000 times stronger than nanotube for its weight, so it is "fictional by arithmetic" and says exactly how far. Implausible is not a limit: a GM may build it, paint it red, or switch the arithmetic off, and the card says what that means.
8. **It draws from its numbers.** A handful of shapes (band, shell, swarm, cable, cylinder, disc, sheet, patch on a surface) are sized by the form's facts, drawn in Chart, Wireframe (in the viewer's chosen look) and True, with one shared panel material, instancing for swarms near the camera and a density shell beyond. No piles of textures.
9. **Building takes time and leaves marks.** Construction is a dated history: Mercury shrinking as the swarm grows, a star dimming over centuries, Mars's air thickening at the rate its factories can manage. Abandoned, a swarm grinds into a dust disc. Scrub the clock and watch it.

## 2. What exists, and what joins it

Alex's line from the compound ships work applies again: most of the pieces are on main or designed, not joined.

| Exists | Where | What MG does with it |
|---|---|---|
| Constructs with facts, templates, retire, Known to | kernel J7, `ui-contract/src/constructs.ts`, X3f | Every built thing is one |
| Mounts, ports, bays, lines; stations as compounds never released | `SSE4-compound-ships-design.md` (CM1 to CM3, accepted) | A ring world's spaceport rim, an elevator's climber, a swarm's collector feeding a ship: mounts with lines |
| Flows on hooks, atoms, typed quantity wires | design handoff 6.2; `packs/base-physics/flows/*.json` (`planet.climate`, `ship.tank_wall`…) | A component is a flow on a `built.*` hook |
| The physics in force, block door, blocks from the stack | ER1, ER2 on main; ER3 proposed, no owner | Components load from the stack, so a pack can add one (needs ER3) |
| Shade: bodies and rings between a world and its star | `crates/sse-climate/src/shade.rs`, `adopt::shade_of` (SH1, PR 756) | Gains occulter kinds (panel band, sheet); SH5 |
| The climate's heat terms (`internal_flux_w_m2`, albedo, frost, sea) | `crates/sse-climate/src/conditions.rs` | A city's heat, a dark-dust patch on a polar cap |
| Light descriptions for everything that glows | `crates/sse-light` (emit, observe, `lit_by`) | A built thing publishes its own light: reflected, thermal, city lights, a laser |
| Future-tech limits and the strength-for-weight ladder | `SSE4-future-tech-design.md` 6, `packs/base-tech` | Every verdict: buildable, N levels short, fictional by arithmetic |
| The station builder's megastructure line | `packages/renderer/src/station-design.ts` (ST-gen, PR 408) | Becomes a handover to this design, not a dead end |
| Own-gravity line: escape speed past 1 m/s makes it a body | ST-gen | Past it, a structure carries body facts and can be a host |
| Dated pushes on a star's path | `SSE4-exotic-objects-design.md` 15.9 (proposed) | The stellar engine's output; widened to body orbits |
| Reservoirs, splits, dated transfers, "mining an asteroid out is a dated event" | conserved chain (accepted 26 Nov) | Where a structure's mass came from |
| The Energy flow view (HV) and life's five lines | `views/body/src/BodyHeat.svelte`, LE design 3.2, 5.4 | Gains "built" arrows; extra power source for civilisations |
| Remote sensing by band | sse-sense, sse-light observe | The infrared excess of a swarm seen from the next star |
| The ship builder, styles, finishes feeding the heat balance | CM14, CM16, future tech 10 | Small-scale parts of a structure (modules, docks) use it; finishes do the same job on a shell |
| Ring records as bodies with optical depth; ring editing | SH1, `SSE4-ring-and-belt-editing-design.md` | A painted ring and a shadow-square ring are the same occulter kind |
| Interiors; inside-out ground left to this note | `SSE4-interior-sites-design.md` question 14 (parked) | Section 12 |

New: the **form** (shape facts), the **component** verbs and their `built.*` hooks, the **light door**, a few support and occulter blocks, construction as dated transfers, and the shapes in the renderer. Everything else is reuse.

## 3. Words

| Word | Means |
|---|---|
| **Built thing** | Any construct. Used in this note to stress that ships, cities, factories and swarms are one kind |
| **Component** | One optional physics flow a construct carries, on a `built.*` hook, writing into one door |
| **Form** | The few numbers that give a built thing its shape and size: a band's radius and width, a swarm's count and spread, a cable's length and taper, a patch's area on a surface |
| **Element** | One of many identical pieces of a form (a swarm's collector, a shadow square). A stub until looked at, never a record of its own unless named |
| **Support** | What holds it where it is: an orbit, light pressure, tension in a material, a moving rotor, the ground |
| **Door** | One of the shared places where effects are summed: light, shade, heat terms, gas sources, dated transfers, dated pushes |
| **Megastructure** | A label for a built thing whose effects reach its star or a whole world past a stated share (section 6) |
| **Terraforming gear** | A built thing whose components change a world's air, water, ground or light on purpose |

## 4. The object

A built thing is a construct record with up to five groups of facts. Every one is an ordinary fact, so history, Known to, undo and the state hash work with no new machinery.

| Group | Facts (examples) | Notes |
|---|---|---|
| **Form** | `form.shape` (band, shell, swarm, cable, cylinder, torus, disc, sheet, patch, compound); `form.radius_m`, `form.width_m`, `form.thickness_m`, `form.count`, `form.spread_deg`, `form.coverage` (share of the sky round its centre it covers, 0 to 1) | Shape is geometry, not a type: a swarm and a shadow-square ring are both many sheets on orbits |
| **Makeup** | materials by mass from the reference sheet (`makeup.<material>` shares), total mass | Mass is derived from form times areal density where not given; the strength verdict reads the materials |
| **Optics** | albedo and emittance per band (as ship finishes, accepted 27 Nov), the side facing the light and the side facing away | "Paint it red" is a band albedo; it changes the heat balance as well as the look |
| **Support** | `support.kind` (orbit, light, tension, rotor, ground, mounted), and its numbers | Section 8 |
| **Components** | the list of components, each with its settings | Section 5 |

**Many elements, one record.** A swarm of a billion collectors is one construct with `form.count` 10⁹ and a distribution of orbits drawn from its seed. The conserved chain's rule applies: an element is a stub, an address with a share; looking at collector 4,417,201 resolves its orbit from the seed and address alone, so it is the same on every device and needs nothing stored. A GM can name one (a wrecked collector, a station on it) and it becomes a record, as any stub does.

**Where it sits.** In the address tree at its host: a swarm under its star, an elevator under its world, a city on a world's surface at a place, a cylinder at a Lagrange point. It moves by the flight design's pieces (an orbit is a piece) and its own support.

## 5. Components: the one general mechanism

A component is a flow on a `built.<verb>` hook. The kernel finds the hooks a construct carries from its record and runs them, in the order of the doors (section 9). It never asks what the construct is. Each component publishes typed quantities into one door and nowhere else, so a pack cannot open a side channel.

| Verb (hook) | What it does | Writes into | Core block (cited when built) |
|---|---|---|---|
| **Intercept light** `built.intercept` | Takes a share of a source's light out of every path that crosses the form | Light door (subtract); shade for the local case | coverage × transmission per band; disc overlap and ring slant already exist (`sse.shade.*`) |
| **Redirect light** `built.mirror` | Sends intercepted light somewhere else: onto a world (soletta), back at the star (Shkadov), into a beam | Light door (add at the target) | reflectance × geometry; beam spread from aperture and wavelength (diffraction) |
| **Collect power** `built.collect` | Turns intercepted light into work at an efficiency | Power books (RK9), civilisation's power (LE 5.4) | efficiency ≤ the Carnot or Petela bound for the source and the collector's temperature |
| **Reject heat** `built.reject` | What is absorbed and not exported leaves as heat at the structure's temperature | The structure's own light description (thermal); the local heat terms | radiative balance: σ ε T⁴ over the radiating area |
| **Emit light** `built.emit` | City lights, beacons, lasers, an artificial sun, a fusion lamp | Light door (add); light description | stated power and spectrum, from the power books |
| **Push** `built.push` | Thrust on the structure, its host or its star | Dated pushes on orbits and on the star's path | photon thrust L(1 − cos θ)/2c (Shkadov 1987; Badescu and Cathcart 2006); rocket thrust from the drive blocks |
| **Hold up** `built.support` | Whatever keeps it in place: an orbit, a light-pressure balance, tension, a rotor | Verdict and stability; the strength ledger | Section 8 |
| **Move mass** `built.move` | Lifts or carries mass: a beanstalk's climbers, a star lifter, an ice mover, mining | Conserved chain (dated transfers with two ends) | energy per kg from the potential difference; rate from power |
| **Gas source or sink** `built.gas` | Adds or removes a gas to a world's air: factories, processors, cities, scrubbers | The world's air as a reservoir (section 10.4) | rate × energy per kg made; forcing per gas from the climate's own radiative blocks |
| **Change the ground** `built.ground` | Albedo, roughness, water held, cover on an area | Surface cover and the climate's albedo | area × change; the same cover code that ice and forest use |
| **Hold air or water** `built.enclose` | A dome, a shellworld roof, a cylinder's hull, a paraterraformed crater | Interior conditions (its own small climate) | pressure against skin tension (future tech 6) |
| **Spin** `built.spin` | Felt gravity on a rim; angular momentum as a kept budget | Ship flight TV18 block | ω² r (already designed) |

Ships are built things too, so the same verbs fit them: a solar sail is *intercept* plus *redirect* plus *push*; solar panels are *collect*; radiators are *reject*. Nothing on main is reworked for this (question 6); new code uses the verbs, and old ship code may move onto them as it is touched.

**How Alex's "optional components" reads in practice.** A GM adds a swarm. Its record names three components: intercept (coverage from the form), collect (efficiency 0.2, editable), reject (what is left). The kernel runs those three, the light door gains one row, the swarm's light description gains one thermal part at about 300 K (unverified for any particular swarm), and every reader of light (the outer worlds' climate, a ship's solar power, the sky seen from Earth, the star's spectrum seen from Alpha Centauri, life's Arriving line) changes at once with no code that knows swarms exist.

## 6. When it earns the label "megastructure"

The label is read off the effects, never set, and never fed back into physics (the class rule). Recommended reading, each figure editable pack data:

| Reach | Label | Reading |
|---|---|---|
| Changes its star's light leaving the system by more than 1 % in any band, or its path | **Stellar megastructure** | swarms, shells, star lifters, stellar engines |
| Changes a world's year-mean heat or air by more than 1 % of the world's own figure, or its mass or spin measurably | **World megastructure** | sunshades, soletta, orbital rings, elevators, planet-scale cities, terraforming at scale |
| Past the station builder's material line, or past the own-gravity line | **Megastructure by size** | ring habitats past steel, cylinders past nanotube, ring worlds |
| Anything less | no label | a ship, a city of today, one factory |

So **a city of today is not a megastructure** and still has the components: Tokyo's waste heat warms Tokyo, not Earth. The whole of Earth's present industry, about 19 TW of primary power (unverified), is about 0.04 W/m² spread over the globe against about 240 W/m² absorbed from the Sun (unverified): under the 1 % line as heat, but its gases are not, which is exactly the real situation. An ecumenopolis is a world megastructure by its heat alone. The label falls out.

## 7. The catalogue: forty built things from twelve verbs

Every row is a template in a pack, not code. "Limits" are the future-tech limits that bite (1 heat, 2 reaction mass, 3 energy, 7 materials). "Verdict" is what today's ladder says. Figures unverified.

### 7.1 Round a star

| Structure | Components | Support | Limits | Verdict | Effect a GM sees |
|---|---|---|---|---|---|
| **Dyson swarm** (Dyson 1960) | intercept, collect, reject | orbits (many) | 3, mass | buildable in principle: about Mercury's mass for a thin swarm at 1 AU (unverified) | star dims in visible, glows in mid infrared; outer worlds cool; Mercury shrinks while it is built |
| **Dyson bubble** (statites) | intercept, redirect, support by light | light pressure balancing gravity | areal density ≤ about 0.78 g/m² for the Sun (unverified) | buildable with thin films | no orbits to collide; coverage limited by mass |
| **Rigid shell** | intercept, reject, enclose | tension and compression | 7, stability | fictional by arithmetic (buckling far past any material; no net pull from the star, so it drifts: Newton's shell theorem) | the card says how far past, and that it drifts into the star without station-keeping |
| **Matrioshka layers** (Bradbury, unverified) | intercept, collect, reject, stacked | orbits | 1, 3 | buildable in principle | each layer runs on the waste heat of the one inside it; the outermost glows at 50 to 100 K (unverified) |
| **Shkadov thruster** | intercept, redirect, push | light pressure (statite mirror) | 2 | real, weak: at most L/2c, about 6×10¹⁷ N for the Sun | the star's path drifts: about 10 m/s after a million years (exotic 15.9) |
| **Caplan thruster** (Caplan 2019) | collect, move mass, push | orbit (station-kept by its own jets) | 2, 3 | buildable in principle, fusion-class | about a hundred times faster than Shkadov (unverified); the star loses mass to feed it |
| **Star lifter** (Criswell 1985) | move mass, collect | ring currents or heating, near the star | 3 | buildable in principle | the star's mass and life line change: it lives longer and dims (section 10.3) |
| **Nicoll-Dyson beam** | collect, emit (laser), push | swarm | 1, 3 | buildable in principle | a beam that lights, heats or pushes something light-years away; diffraction sets the spot |
| **Starshot-style laser array** | emit, push (on sails) | ground or orbit | 1, 3 | near-term in physics | pushes gram-scale sails; same block as the beam |
| **Ring world** | spin, enclose, ground, intercept (shadow squares) | tension | 7 | fictional by arithmetic, about 30,000 times nanotube at 1 AU and 1 g (future tech 6) | day and night from shadow squares; inside-out ground (section 12) |
| **Shadow squares** | intercept | orbit inside the ring | none special | buildable | day length set by the square count and their orbit |
| **Swarm habitat ring (Banks-style orbital)** | spin, enclose, ground | tension | 7 | fictional at large radius; real at small radius | day from the ring's tilt against its star |
| **Stellar sunshade for a whole system** | intercept (partial, by direction) | orbits | mass | buildable | cools chosen worlds |

### 7.2 Round a world

| Structure | Components | Support | Limits | Verdict | Effect |
|---|---|---|---|---|---|
| **Sunshade at L1** (Angel 2006 for Earth, unverified) | intercept | orbit at L1 with light-pressure offset | mass | buildable | world cools by the share taken; shade row with one panel |
| **Soletta (orbital mirrors)** (Zubrin and McKay 1993) | intercept, redirect | statite or orbit | mass | buildable | extra light on a chosen latitude band; their Mars mirror of about 125 km radius warms the south cap by about 5 K (unverified) |
| **Space elevator** (beanstalk) | support by tension, move mass | tension | 7 | per world: Moon and Mars with fibres that exist, Earth needs nanotube (future tech 6) | cheap lift; a climber is a mount |
| **Orbital ring** (Birch 1982) | support by rotor, move mass, collect | moving rotor faster than orbit | 3 | buildable with active control and power | stationary skyhooks; its power need is shown |
| **Skyhook (rotating tether)** | spin, move mass | orbit | 7 | buildable with existing fibres at modest tip speeds (unverified) | catches and throws craft; each throw lowers its own orbit (momentum book) |
| **Launch loop** (Lofstrom 1985) | support by rotor, move mass | rotor | 3 | buildable in principle | as orbital ring, smaller |
| **Ring of dust or panels round a world** | intercept | orbits | none special | buildable | ring shadow seasons from the ring code that exists |
| **Shellworld roof** (Taylor, unverified) / **paraterraforming dome** | enclose | air pressure under the roof | 7 | buildable for small domes; a whole Mars roof is held up by its own air | the air inside is its own small climate |
| **Supramundane shell (Birch planet)** | spin, ground, enclose | tension over a gas giant | 7 | fictional at Jupiter scale, by arithmetic | ground at 1 g over a giant |
| **Moon mover / orbit tug** | push | rocket on the moon itself | 2 | real, slow | moon's orbit changes as a dated push |

### 7.3 On a surface: cities and terraforming gear

These are the answer to Alex's 12:54 question. They sit on the ground as patches or points, and their components feed the world's own climate, air and cover, which already exist.

| Built thing | Components | Rates and costs (unverified, order of magnitude) | What it does to the world |
|---|---|---|---|
| **City** | reject heat, emit light, gas source, change ground, (water use as move mass) | energy use per person 2 to 10 kW primary; heat into the city's area 10 to 100 W/m² for a dense core; city lights seen from orbit | local warming (urban heat island) as a patch on the climate; night-side lights in the light description, visible from orbit and in the remote survey's night side; CO₂ and other gases into the air; darker or brighter ground; water drawn from rivers or seas |
| **Ecumenopolis** (a city covering a world) | the same, at world scale | 10⁴ to 10⁵ TW of heat for 10¹² people at 10 to 100 kW each (unverified) | the world warms by its own waste heat; the climate says by how much; lights make the night side bright |
| **Greenhouse-gas factory** (Marinova et al. 2005, Gerstell et al. 2001, unverified) | gas source, reject heat | super-greenhouse gases (fluorine compounds) at tonnes per second over centuries; power in gigawatts | the world warms by the forcing the climate's radiative blocks give the gas; the rate is limited by power and by the raw fluorine available |
| **Atmosphere processor** (oxygen from CO₂ or rock) | gas source and sink, reject heat | about 10 to 20 MJ per kg of oxygen from CO₂ (unverified); Mars's air by mass needs about 10²¹ J or more for a breathable share (unverified) | oxygen rises at the rate the power allows; the card states the centuries |
| **Polar dust spreader** (dark dust on a cap) | change ground | tonnes per km² | lowers the cap's albedo; sublimation through the frost exchange that exists |
| **Ice mover** (comet or ice-moon impactor steering) | move mass, push | Δv per tonne; delivery as a dated arrival | water and volatiles arrive as dated transfers; the impact is a crater from the roster, with its heat |
| **Magnetic shield at L1** (Green et al. 2017, unverified) | field (a component of its own when built) | a few-tesla dipole at Mars L1 (unverified) | the stripping rate of the air falls, through the escape blocks the air already uses |
| **Sun-heater / orbital lamp** | emit (or redirect) | power from the books | extra light; same as soletta |
| **Albedo farms, forests, seas** | change ground, gas sink | area × change | cover and albedo changes; carbon drawn down |
| **Weather towers / cloud seeders** | gas source (aerosols) | small | through aerosols in `sse-weather` |
| **Ocean pumps, artificial upwelling** | move mass (water, heat) | power | sea heat terms |
| **Arcology** | the city row, enclosed | as a city, less heat outside | its own interior climate |

Honest consequence, which the card must show: **realistic terraforming is slow and expensive**. Warming Mars by greenhouse gases takes centuries of gigawatt factories (unverified), and there may not be enough CO₂ on Mars to thicken its air much at all (Jakosky and Edwards 2018, unverified). The design does not hide that; it prices it. A GM who wants it in a weekend sets a fictional advance, and the fictional mark shows.

### 7.4 Habitats (the station builder's end of the ladder)

O'Neill cylinder, Stanford torus, Bishop ring, McKendree cylinder, Kalpana One, a hollowed asteroid habitat, a topopolis: each is a spun **band**, **cylinder** or **torus** form with spin, enclose and ground. They are the station builder's shapes past its material line (ST-gen), and the same strength block decides the verdict: about 3 km radius in steel cable, about 1,000 km in nanotube (future tech 6, unverified). Below the line the station builder draws them as now; above it the record is the same and this design's shapes take over (section 11).

## 8. Support: what holds it there

Four laws, each a small cited block. The verdict and the stability readout come from them; nothing is refused.

| Kind | The law | Reading on the card |
|---|---|---|
| **Orbit** | Kepler, as every body; many elements drawn from a distribution (semi-major axis, inclination spread) | "Collisions between collectors: about one per element per N years" from the swarm's density (a fudge row until a cited rate is read) |
| **Light** (statite) | light pressure L·(1+R)/(4π r² c) per area against gravity G M σ / r²; distance does not enter, so the balance is one areal density for a given star | "Balanced at 0.78 g/m² or less" for the Sun (unverified) |
| **Tension** | stress in the material against its strength, from the future-tech ladder (strength for weight); hoop stress for rings and shells, taper for cables | "Needs N times nanotube" or "steel will do"; past the bond ceiling, fictional by arithmetic |
| **Rotor** | momentum of the moving mass against the weight held; power to keep it moving | the power it needs, and what happens if the power fails (a dated failure is a dated event) |
| **Ground** | the surface's bearing strength; tower height from strength over local g | as ST-gen does |
| **Mounted** | carried by another construct | as compound ships |

**Past the own-gravity line** (escape speed past 1 m/s, ST-gen), a structure also carries body facts (mass, radius, gravity, Hill sphere) and may be the `orbit.host` of others. It stays a construct. This is a constraint on orbit code: a host is anything with mass, not only a body record (section 10.6).

## 9. The flow: how effects reach everything

One order, run whenever a reader asks for a place and date. Nothing is stepped while nobody looks.

```
star's own emission at date (life line, per band)
   │
   ├── built.move on the star (lifting) ─────► star's mass and life line (dated transfers)
   ├── built.push on the star ───────────────► star's path (dated pushes)
   ▼
LIGHT DOOR: light at point P, date t, per band
   = Σ sources ( emission × Π transmission of every form the path crosses )
   + Σ redirected light aimed at P      (mirrors, soletta, beams)
   + Σ emitted light reaching P          (city lights, lamps, a swarm's own infrared)
   │                          ▲
   │                          └── the shade term: bodies and rings local to P (shade.rs, as built)
   ▼
readers (no reader does its own sum):
   climate of each world  ·  a ship's solar power  ·  sky brightness and the night sky
   remote survey from another star  ·  life's Arriving line  ·  the Energy flow view
   ▲
   └── a world's own terms: built heat, built gas sources, built ground changes
```

**The books, with absolute checks** (engine map PHY-34: absolute, not a ratio; seen red with the fix removed):

1. **Light.** For each form and band: intercepted = reflected + transmitted + used + absorbed-as-heat, to the watt. And the heat leaves: the structure's thermal part integrates to absorbed minus exported power. So a swarm that collects 20 % and exports it as a beam still glows with the other 80 %.
2. **Mass.** A structure's mass is the sum of dated transfers into it from named sources; each source's mass falls by the same amount on the same date (conserved chain, one event two ends).
3. **Momentum.** A photon thruster's push equals the light it sends one way over c; a skyhook's throws lower its own orbit by the momentum handed over.
4. **Gas.** A world's air by gas = its history + Σ built sources − Σ built sinks − the existing escape and weathering, per dated interval.

Energy here is a ledger *inside one system* only. That does not contradict the conserved chain's ruling of 26 Nov ("no energy ledger across levels"): this is local, cheap, and asked by a GM ("where does the swarm's power go?").

## 10. Choices elsewhere that this design constrains now

This is the section Alex asked for above all. Each item says what the other system must not do, so it stays open for built things, and what it costs today.

### 10.1 One light door (the largest)

Starlight at a place is worked out separately today in at least seven places (checked on main, 29 Nov):

- the climate's sunlight: `crates/sse-kernel/src/adopt.rs` (the star's luminosity on the anchor, CS1) then `ebm::insolation` with the flux at the orbit;
- ships' solar power and hazards: `crates/sse-kernel/src/nav.rs` `flux_at`, `crates/sse-nav/src/hazards.rs:85`, `crates/sse-nav/src/drift.rs:192`;
- the surface's starlight: `crates/sse-surface/src/starlight.rs`;
- light descriptions and observing: `crates/sse-light/src/emit.rs:208` (`lit_by`), `observe.rs:116`;
- the sky's glow: `crates/sse-sky/src/glow.rs`;
- sensing: `crates/sse-sense/src/lib.rs:229`.

Each divides a luminosity by 4πd². That is correct today and wrong the day anything sits in the way or adds light, because each would need its own copy of every swarm, mirror and lamp. The rule this design asks for now:

> **No new code works out light at a place for itself.** It asks the light door. The door starts as exactly today's sum (identical results, goldens unmoved), with a slot for what is in the way and what is added. Existing sites move to it as they are touched, on a shrink-only ledger, as ER5 and ER6 do.

This is worth doing even if no megastructure is built: SH2 (ringshine) and SH3 (planetshine) need light *added* at a world, and two stars in a binary already need two sources summed. It must be **per band**, not one number, because a swarm turns visible light into infrared and life's free energy depends on the difference (LE 3.1: Petela's factor falls when the light arriving is 300 K infrared, so a fully enclosed star's outer worlds may keep their heat and lose their life). Package LD1.

### 10.2 Shade

`shade.rs` stays the door for things **local** to one world (its planet, moons, rings, a sunshade at its L1, shadow squares round its ring). Things that enclose the **star** (swarms, shells) dim the star's light by direction for every world beyond them, and belong in the light door, not in every world's shade list. The constraint on SH: occulter kinds stay geometric (sphere, ring, now panel band and sheet), never "a ring of Saturn" or "a Dyson thing"; `shade_of` reads constructs with a form exactly as it reads ring records. SH5 is one occulter kind plus one row, as the shade design already says.

### 10.3 The conserved chain and the star's life

- **A built thing's mass has a source.** Above a small size (recommend: any structure past the megastructure line, or over 10¹² kg, editable) its mass is the sum of dated transfers from named reservoirs: Mercury, a belt class, a moon, the star. Below it, as for ships today, `construct.mass_kg` stands alone. Unsourced mass is allowed and marked "authored, from nowhere" (steer, never stop).
- **A star must accept dated mass changes.** Star lifting takes mass off the star; a Caplan thruster burns it. The star's life line is a fitted track (`sse_formation::hurley`). Fitted tracks of that family carry mass loss for winds (unverified for our implementation), so a lifted star may be expressible as "a larger dated wind", but this is unproven and needs a prototype before any promise. Until then a lifted star's life is marked ESTIMATED. The constraint now: new star code must not assume a star's mass is fixed after birth.
- **Bodies shrink.** Mining Mercury into a swarm is the conserved chain's "mining an asteroid out", at planet scale: its mass, radius and so its gravity and orbit-related facts change from dated events. Code reading a body's mass must read it at a date (it already should for engulfment and impacts).

### 10.4 A world's air as a reservoir with dated sources

Cities and terraforming need the air to be a **reservoir per gas with dated sources and sinks**, not a single computed state. Today the air comes out of formation and outgassing history and is read at a date. The constraint: the atmosphere code must keep a per-gas inventory that a dated source can add to and a dated sink can draw from, with the climate's radiative blocks giving the forcing from the inventory (never a "terraformed" flag). The same structure serves volcanic eruptions as events, a comet delivering water, and escape. Recommend this is an explicit row for whoever owns the atmosphere next, not a new package (question 5).

Likewise `Conditions::internal_flux_w_m2` is the only heat term besides sunlight: it must become a **sum of named terms** (interior, tides, built heat) so a city's heat shows by name in the Energy flow view and the climate's why.

### 10.5 Orbits and star paths accept dated pushes

Exotic objects 15.9 proposes dated pushes on a star's described path. Built things need the same on **every** described orbit: a moon tug, a skyhook's throws, an asteroid with engines, a Caplan thruster, a swarm's station-keeping. The ship flight design's "the plan is the state" already handles this for ships (a push is a piece). Constraint: star and body orbits described by a formula must accept "from this date, re-described from the state at that date plus the push", deterministically. Do not build any new orbit path that cannot be re-described at a date.

### 10.6 Hosts are anything with mass

`orbit.host` is read today as a body or star. A ring world's shadow squares orbit the star; a station may orbit a large cylinder; a ship parks round a shellworld. Constraint: host lookups read mass and position from facts, never a body kind. ST-gen's own-gravity line already says when a structure counts.

### 10.7 Edits reach everything, and ER3

- Components are flows on `built.*` hooks loaded from the stack, so **a pack can add a component** (a fictional "stasis field", a drive, a new terraforming process) only once blocks and flows come from the stack (ER3). ER3 has no owner. This design is its second customer after the physics edits themselves (question 7).
- **Hooks must be discoverable per object**, not only fixed pipeline stages. Today hooks are stages (`planet.climate`, `ship.tank_wall`). The constraint on the hook registry: a record may name hooks it carries, and the kernel runs exactly those, in the door order of section 9, from the physics in force. Typed outputs only, into a named door.
- Every component's maths is a cited editable block, so "the swarm collects at 20 %" and "the factory makes 2 tonnes a second" are block settings a GM can change and the "authored" mark follows.

### 10.8 Packs and the shop

- A megastructure template is a construct template with form, makeup, optics, support and components, plus **ranges** for the tweakable figures (radius 0.3 to 3 AU, coverage 0 to 1, material from the ladder). Templates need ranges anyway for the ship broker; this design asks that the template format carries them generically.
- The **Megastructures** example pack (accepted 23 Nov, last in stage 5) is the templates of section 7 with their papers. A **Terraforming** set and a **Cities** set are natural companions (question 10).
- Names: generic terms and the scientists' names as science (Dyson swarm, Shkadov thruster, O'Neill cylinder, Bishop ring). No names from fiction as product names (no "Halo", no named orbitals from novels), following the ruling on named ships; the idea's originators are credited in citations.
- A pack that adds a *component* (new physics) is a physics edit, and carries the ER rules: marked, listed in "Physics changed here", carried by postcards.

### 10.9 The renderer

- **Frames.** A band at 1 AU and a 2 m collector on it are in different frames (rendering rules 1 to 4). The form lives in its host's frame (the star's); near detail hands over to an element's own frame, through `frames.ts`. No new maths.
- **Memory care.** Shapes are procedural from the form's numbers: a band is one strip, a shell one sphere, a swarm a density shell at distance and instanced copies of **one** shared panel near the camera (count capped by quality tier), a cable a tapered line. One shared panel material per style; no texture per structure. A city is lights and a cover patch on the globe that already exists, not a mesh.
- **What the kernel bakes, the renderer samples.** A swarm's coverage by direction, its temperature, a city's light per area: baked tables (`sse.table/1`, ER11a), so the picture follows an edit.
- **Shadows in True** come from the same occulters the climate reads (the eclipse drawing EC1 and shade), so what the picture shows and what the climate feels never disagree.
- **Bands.** The structure's light description gives it its look in each band: a swarm is a dark ring in visible and the brightest thing in the system in mid infrared; city lights show only on the night side.
- **The system chart draws constructs with positions.** X3f's rough edge (constructs have no orbit facts on the chart) must close for built things to appear on Chart at all. Ship flight TV1 and TV2 give every construct a position; this design asks the chart to draw forms (a band, an annulus, a line) from the same facts.

### 10.10 The builders

- The station builder's megastructure line becomes a **handover**: past it, the Picture shows this design's shape for the same record, with the verdict, instead of only a sentence. Nothing in `station-design.ts` needs to change shape; its `mega` verdict is the trigger.
- Megastructures are built from a **parameter sheet** (form, material, coverage, components), not by clipping parts: a swarm is not a thing you lay out by hand. Module-scale pieces of one (a dock, a city block, a climber) use the ship builder and mounts.
- Style stays cosmetic (future tech 10): form language, panel pattern, colour, lights, wear. It may never change a size or hide a radiating or collecting face.

### 10.11 Surfaces, climate geometry and interiors

The inside of a ring world, a cylinder or a supramundane shell is ground in another frame: a strip or a cylinder with spin gravity, day and night from shadow squares or mirrors, and air held by walls. The surface model and the climate today assume a sphere. Constraint, cheap now: **new surface and climate code should take the ground's geometry as an input** (sphere today) rather than assume it, so a strip can be added later without a rewrite. The building of inside-out ground is later (question 8). The interior sites design's question 14 (service spaces are interiors; the ground is a surface) is the right split.

### 10.12 Sensing, secrets and history

- The light a built thing publishes is what others detect: the remote survey sees a star's infrared excess, a night side's lights, a mirror's glint. Known to applies as for anything; a hidden swarm is a secret in the secrets design's sense, and its light still reaches the detectors (physics does not keep secrets; players' knowledge does).
- Construction, failure, abandonment and decay are dated events. A swarm left alone grinds by collisions and drifts by light (Poynting-Robertson); over deep time it becomes dust the debris-disc code reads. Ruins are what is left at a later date (question 12).

### 10.13 Tags and classes

"Megastructure", "terraformed" and "arcology" are labels read off results. Tags never feed physics (standing ruling). A template's tags help find it on a shelf; the record's components do the work.

## 11. Looks and tweaks: how they vary and what a GM can change

Alex asked how they may vary or be hand-tweaked in looks and capability. Every tweak is a fact or a block setting, so undo, history and the authored mark work.

| Tweak | What changes | What follows by itself |
|---|---|---|
| **Radius / distance** | form.radius_m | temperature of the structure, mass needed, strength needed, which worlds it shades |
| **Coverage** | form.coverage, or count × element area | how much the star dims, how much power is collected, how much infrared glows |
| **Width, thickness, count** | form | mass, shadow pattern, day length under shadow squares |
| **Material** | makeup, from the ladder | strength verdict ("steel will do", "needs 30,000 × nanotube"), mass, cost |
| **Colour and finish per band** | optics (as ship finishes) | the heat balance and the look together: a black swarm runs hotter, a mirrored one pushes more |
| **Collection efficiency, export** | collect settings | power to the civilisation; the rest is heat |
| **Aim** | mirror settings | which world or latitude band gets the light; a Shkadov's push direction |
| **Rates** (factory tonnes per second, lift rate) | gas / move settings | how fast the air changes; the power bill |
| **Construction state** | dated build history | coverage and mass grow over time; scrub to watch |
| **Damage, abandonment** | dated events | coverage falls, decay starts |
| **Style** | cosmetic: panel pattern, form language, lights, wear | look only |

Each view, per structure (the mock-up shows these):

| View | Draws |
|---|---|
| **Chart** | symbols on the chart grammar: a band as a ring line with its width, a swarm as a stippled annulus with its coverage, a shell as a dashed circle, a cable as a line from its world, a sunshade as a tick at L1, a city as a dot with a light count; HUD labels with the headline number (coverage, power, dimming) |
| **Wireframe** | the form's edges (in the viewer's chosen look): a band's rims and spokes, a swarm's element outlines near and a lattice far, a cable's taper, a cylinder's end rings and window strips |
| **Wireframe** (any of its four looks, section 13) | the same form through the viewer's chosen look: Lines, Vector, Flat or Flat lit |
| **True** | lit by the light door's own light, with shadows from the same occulters, glow in the thermal bands, city lights on the night side |

## 12. Inside-out ground (ring worlds and habitats)

The ground on the inside of a band or cylinder is a surface in its own frame. Up is towards the axis, gravity is spin (TV18 block), day and night come from shadow squares or mirrors (shade and the light door), and air is held by walls (enclose). Weather on a band is a strip, not a sphere. This is real work and should wait (question 8); the constraints that keep it possible are in 10.11.

## 13. Alex's side question: Wireframe looks, one universal choice

Alex, 12:53: "How hard to add a option for wireframe for filled poly. Same basic shapes but with flat lit polys?" Then 12:55: "Flat and flat-lit could be options you get if you keep clicking on the wireframe button to cycle through a few options. Maybe a wireframe with brighter points so it looks like a vector screen. UI just uses the users preference whenever asked for wireframe. It should be universal."

**Plain answer: small. About a week of renderer work for the shared part and the views that already have Wireframe; the views that do not have Wireframe yet get all four looks for about a fifth more than plain Wireframe would cost them.**

### 13.1 What is on main (checked 29 Nov)

- Wireframe exists in the ship builder (`packages/renderer/src/builder-scene.ts`, the three.js `wireframe` flag on each material), the station plans, the surface (`gpu-surface.ts`, a wire material per layer) and the size comparison's lineup (`lineup-3d.ts`, which draws its own graticule lines, not a mesh).
- Wireframe is **not** built on the system chart or the body globe: their controls say "Wireframe is coming with the view styles" (`ui-contract/src/view-controls.ts`).
- Each view that has it makes its own wire material. There is no shared Wireframe look, so today "universal" would mean four copies.

### 13.2 The proposal: four looks, one choice, one shared module

Pressing **Wireframe** when it is already chosen moves to the next look, and the button's label says which ("Wireframe · Vector"). The look is the viewer's own preference, kept on their device beside the style choice (presentation only, never in the campaign), and every view that draws Wireframe uses it.

| Look | Drawn as | Feel |
|---|---|---|
| **Lines** | feature edges only, see-through | today's Wireframe, tidier: edges at an angle threshold, so the triangle diagonals the plain flag shows are gone |
| **Vector** | the same edges, additive and slightly bloomed, with brighter dots where edges meet (the vertices), so lines brighten where they cross, as on a vector screen | an arcade or radar display; the base for the in-universe looks (green CRT, amber console) |
| **Flat** | hidden lines removed: faces filled in the background colour, edges on top | the cleanest technical drawing; nothing behind shows through |
| **Flat lit** | faces flat shaded by one light (one tone per polygon), edges on top | the 1980s solid-model look; reads shape best |

**Where the setting lives.** The view-style control is one place for every view (`ui-contract/src/view-controls.ts`, interface style rule 12). It gains `wireLook` beside the style, kept on the device by the shell's existing `prefs.ts`, exactly as the chosen style is. The renderer gets **one** module, `packages/renderer/src/wire-look.ts`, that takes any mesh (or a line set) and the look and returns what to draw: an edges geometry built once per shape and cached, a fill material for Flat and Flat lit, an additive line material and a point sprite for Vector. Every view hands its meshes to that module instead of setting the wireframe flag itself, so a ship, a world, a megastructure and a city all change together. Later, per panel (view styles design, "style per panel") the panel's saved style carries its look too.

**Sizes.**

| Piece | Size |
|---|---|
| `wire-look.ts` (four looks, edge cache, materials for WebGPU and WebGL2) and the cycle on the shared control with its device preference | two to three days |
| Ship builder, station plans, surface: hand their meshes to it | about half a day each |
| Size comparison lineup: build the globe mesh it does not have, then hand it over | about two days |
| System chart and body globe | part of building Wireframe there in the first place; adds perhaps a fifth to that job |
| Megastructures and cities | free: their shapes go through the same module from the start |
| A check | one renderer test per look (edges counted on a cube: 12, no diagonals; Flat hides a back edge; Vector's points on vertices) and the e2e walk pressing Wireframe four times |

**Cost on a phone:** cheaper than True in every look. No textures, at most one light, the edges built once per shape and cached. Vector's glow is one small additive pass. Packages WF1 (module, control, first three views) and WF2 (the lineup, then the chart and globe as their Wireframe lands).

## 14. Honesty and fudges

| Shortcut | Why | Row |
|---|---|---|
| A swarm's elements drawn from a distribution, never integrated | billions of orbits | MG-swarm-orbits |
| Collision rate in a swarm from a density estimate | no cited rate read yet | MG-swarm-collisions |
| A lifted star's life marked ESTIMATED until the life line takes dated mass loss | unproven (10.3) | MG-star-lift |
| City heat spread over a patch, not per street | the climate's resolution | MG-city-patch |
| Air sources mixed through the whole air at once | the climate has no transport of a new gas | MG-gas-mixing |
| Inside-out ground not modelled | later (12) | MG-inside-out |
| The megastructure label's 1 % line | a reading, not physics | MG-label-line |

## 15. Packages

| Package | What | Needs | Owner (proposed) | Golden |
|---|---|---|---|---|
| **LD1** | The light door: one query for light at a place and date, per band, from every source, with slots for what is in the way and what is added; today's sum exactly; the seven sites onto a shrink-only ledger; the rule "no new L/4πd²" in `scripts/check.sh` | none | kernel with the light and climate threads | identical |
| **LD2** | Additive light through the door: SH2 ringshine and SH3 planetshine as its first users | LD1 | shade thread | area |
| **MG1** | The built thing's record: form, makeup, optics, support, components; elements as stubs from the seed; ops to create and read; verdict facts | J7 | kernel | core: new ops (one slot) |
| **MG2** | Component hooks: `built.*` hooks discovered per record, run in door order from the physics in force; typed outputs into named doors only | MG1, ER3 | kernel | core (with ER3's slot) |
| **MG3** | Intercept, collect, reject, emit: the light door's intercept and source rows; the structure's own light description; the light book's absolute check | LD1, MG2 | light thread | area |
| **MG4** | SH5: panel band and sheet occulters in `shade.rs`; `shade_of` reads forms | MG1, SH1 | shade thread | area |
| **MG5** | Support laws: statite balance, tension (the station builder's line moved here as a block), rotor with power, orbit distributions | MG1, FT1 | kernel with future tech (FT7) | none |
| **MG6** | Dated pushes on star paths and body orbits (exotic 15.9, widened); photon and rocket thrust blocks; the momentum check | MG2 | galaxy track (kernel) | area |
| **MG7** | Building over time: mass from named sources by dated transfers; growth curves from power; bodies shrinking; the mass check | MG1, conserved chain transfers | kernel with the conserved chain build | area |
| **MG7b** | Star lifting: prototype whether the star's life line takes dated mass loss; marked ESTIMATED until it does | MG7, prototype first | kernel (stars) | area |
| **MG8** | The world's air as a per-gas reservoir with dated sources and sinks; the heat terms as named sums; cities and terraforming gear's gas, heat and ground components | MG2; atmosphere owner | climate and weather threads | area |
| **MG9** | Verdicts from the ladder on the card: buildable, N levels short, fictional by arithmetic and by how far; the megastructure label | MG5, FT2 | future tech | none |
| **MG10** | Drawing: chart symbols, Wireframe through the shared looks, True; frames, instancing with a tier cap, density shell, shared panel material; shadows from the same occulters; bands from the light description | MG1, MG3, ER11a, WF1 | renderer | none |
| **MG11** | The builder: a parameter sheet on the Edit desk with live verdicts; the station builder's handover past its line; style tweaks; Picture | MG9, MG10 | renderer | none |
| **MG12** | Readers: the Energy flow view's "built" arrows, life's Arriving line in bands, the remote survey's infrared excess and night lights | MG3, MG8 | HV, LE and sensing threads | none |
| **MG13** | Example packs: Megastructures (section 7.1, 7.2, 7.4 with their papers), Terraforming gear and Cities (7.3) | MG1 to MG9 | pack thread | none (pack data) |
| **MG14** | Inside-out ground: band and cylinder surfaces with spin gravity and shadow-square days | MG10, surface geometry input | surface thread | later (4.1 or after) |
| **MG15** | Decay and ruins: collisions and light drift grinding an abandoned swarm into dust the debris disc reads | MG7 | kernel | later |
| **WF1** | Wireframe looks: `wire-look.ts` (Lines, Vector, Flat, Flat lit), the cycle on the shared control, the device preference; ship builder, station plans and surface onto it | none | renderer | none |
| **WF2** | The lineup's globe mesh onto the module; the system chart and body globe get Wireframe through it when they get Wireframe at all | WF1 | renderer with the chart room | none |

Order: **LD1 and WF1 can start now** and need nothing else; LD1 also carries the constraints of section 10 as rules for every thread. Then MG1, MG4 and MG5 (the record, the shade case, the verdicts' physics). MG2 waits on ER3. Then MG3, MG6, MG7, MG8. Drawing (MG10) can start beside MG1 on fixtures. MG13 after MG9. MG14 and MG15 later. Release: late stage 5 for MG1 to MG13 as the build plan already places megastructures, with LD1 and the section 10 rules now (question 11).

## 16. Questions for Alex, each with a recommendation

1. **Is a megastructure just a built thing carrying components, with "megastructure" a label read off its effects, so cities, factories, ships and swarms are one mechanism?** Recommend yes: it is your 23 Nov ruling taken to every scale, and it answers "are cities megastructures?" with "same mechanism; the big ones earn the label".
2. **Build the light door (LD1) now, before any megastructure work, and make "no new code works out starlight for itself" a standing rule with a shrink-only ledger?** Recommend yes. It moves no golden, ringshine and planetshine need it anyway, and it is the one choice that is expensive later and cheap now.
3. **Make the light door per band, not one number, so a swarm that turns light into infrared reaches life's free energy as well as climate?** Recommend yes; the bands already exist in the light descriptions.
4. **Give big structures a mass source: past the megastructure line, their mass comes by dated transfers from named bodies (Mercury shrinks as the swarm grows), with unsourced mass allowed and marked "from nowhere"?** Recommend yes, marked not refused.
5. **Ask the next atmosphere owner to keep each world's air as a per-gas inventory with dated sources and sinks, and the climate's heat terms as named sums, so cities and terraforming need no special code?** Recommend yes, as a row on that owner's next package rather than a package of its own.
6. **Should ships' sails, panels and radiators use the same component verbs in new code, with old ship code moving across only as it is touched?** Recommend yes; no rework now.
7. **Give ER3 (blocks and flows from the stack) an owner, since packs adding components depend on it as well as physics edits?** Recommend yes, the kernel thread after the core lane frees.
8. **Leave the inside-out ground of ring worlds and cylinders for later (4.1 or after), with only the cheap rule now that new surface and climate code takes the ground's shape as an input?** Recommend yes.
9. **Generic names only (Dyson swarm, O'Neill cylinder, Shkadov thruster are scientists' names; no names from novels or games as product names), with the originators credited in citations?** Recommend yes, matching the named-ships ruling.
10. **Add Terraforming gear and Cities as example sets beside the Megastructures pack, all realistic by default with the honest centuries shown?** Recommend yes.
11. **Release: LD1, WF1 and the section 10 rules now; MG1 to MG13 late in stage 5 as already planned; star lifting (MG7b), inside-out ground and ruins in 4.1?** Recommend yes.
12. **Ruins: let abandoned structures decay over deep time (a swarm grinding into dust)?** Recommend yes, later and cheap once building over time exists.
13. **Wireframe looks: pressing Wireframe again cycles Lines, Vector, Flat and Flat lit; one device preference; one renderer module every view uses, so it is universal?** Recommend yes, as section 13 (WF1, WF2). The mock-up shows all four.
14. **The 1 % line for the megastructure label (star's light, a world's heat or air): right reading?** Recommend 1 % as editable pack data; it is a label only.


### 16A. Alex's answers (29 Nov 2026, 19:24 UTC): "Yes to all mega structures - they sound great"

Every question as recommended:

1. A megastructure is a built thing carrying components; "megastructure" is a label read off its effects. Cities, factories, ships and swarms are one mechanism.
2. The light door (LD1) is built now, before any megastructure work, and "no new code works out starlight for itself" is a standing rule with a shrink-only ledger. Owner: the thread "Build one shared light door".
3. The light door is per band.
4. Past the megastructure line, a structure's mass comes by dated transfers from named bodies; unsourced mass is allowed and marked "from nowhere".
5. The next atmosphere owner keeps each world's air as a per-gas inventory with dated sources and sinks, and the climate's heat terms become named sums, as a row on that owner's next package.
6. Ships' sails, panels and radiators use the same component verbs in new code; old ship code moves only as it is touched.
7. ER3 gets an owner (the kernel thread, after the core lane frees).
8. Inside-out ground waits (4.1 or after); new surface and climate code takes the ground's shape as an input now.
9. Generic names only; originators credited in citations.
10. Terraforming gear and Cities join the Megastructures example pack as example sets, realistic by default.
11. Release: LD1, WF1 and the section 10 rules now; MG1 to MG13 late in stage 5; MG7b, MG14, MG15 in 4.1.
12. Abandoned structures decay over deep time (MG15, later).
13. Wireframe: pressing it again cycles Lines, Vector, Flat and Flat lit; one device preference; one renderer module every view uses (WF1, WF2).
14. The megastructure label's line is 1 %, as editable pack data.

## 17. Not in this design

- How a civilisation decides to build anything (4.1 culture and technology, as ruled 23 Nov).
- Combat damage to structures beyond a dated damage event.
- Interiors of structures beyond the interior sites design's split.
- Any change to code. Nothing in the repo was changed for this note except this file and its index row.
