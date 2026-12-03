# SSE4: writing a world's history by hand (track WH)

Status: **passed to a builder by Alex, 1 Dec 2026 23:36 UTC** ("This is looking good - i think we can pass to a build agent"); builder thread "Build the system edit screen". Read section 2G first. The ten questions of section 17 are not answered; the builder works to their recommended answers and says so where one bites. Design by the thread "Design hand-authored planet histories" (Fable), asked for by Alex at 13:32 UTC the same day.

Clickable mock-up: https://claude.ai/artifact/NCRpzYZhTp3F5Sk4pjuPaM (the file and two screens are in project files at `sse4/handover-screens/WH-mockup/`). Its numbers come from a small stand-in model inside the page and are illustrative. Its logic (the gap list, the planner, the routes, the "never" verdict, the class map) is the logic this note proposes, written out and working.

## 1. What Alex asked for

> "tweak parameters on a timeline / kick off events ... user asks to make a world habitable for a race (eg human) ... a catalogue of 'tricks' to settle water / life / atmosphere ... recommend events by the capability they currently have ... options 'tweak x' or 'do x then y' ... not LLM driven, just by our logic ... offer 'never gonna happen unless you change the composition of the planet that initially formed' ... moving the planet ... an interface that works with the user and can 'do it for them' ... a 'mod table' between classifications (draw a line between two to see the changes to get there over a few aeons) ... a habitable planet on a brand-new sun = weird capture event."

And earlier the same day: any user should be able to add events to a planet's history, "overriding the natural one".

## 2. The short answer

1. **A goal is a region, by a date, by someone.** "Make Varda home to humans in shirt sleeves, using a system-spanning people, starting now." The region is a requirement profile or a class from the atlas; both are already ranges per reading. The date is on the one time ruler. The someone is a civilisation's capability, nature alone, or the GM's own hand.
2. **The gap is read, not written.** The kernel already scores a world against a class per reading (`atlas.fit`), and kernel ask K14 does the same for a profile. The gap list is that answer shown as strips: where the world is, where it needs to be.
3. **A trick is a dated event that already exists in some design.** Greenhouse factories, mirrors, comets, seeded life, a moved orbit: each is a megastructure component, a dated source on the air's per-gas store, a seeded-life introduction or a push. The catalogue is pack data that names them, says which reading each pushes and which way, and nothing else. What a trick does to the world is whatever the physics says after it is applied.
4. **The planner is the editing design's "Reach it", run over events instead of handles.** Fixed order (causes before results), a ranked catalogue, a fixed number of bisections. Deterministic, no language model, the same answer on every device.
5. **It answers with up to three routes** (fastest, lightest touch, closest to nature), each "do x, meanwhile y, then z" with times, and what you would live with. One press writes the route into the world's history as authored events, as one undo step.
6. **Where no event can do it, it says so and says what would:** change how the world formed (a what-if from birth), ask for less, build a home instead, capture an older world, wait, or just say so (pinned, marked impossible).
7. **The class map is the same planner** run from one class's example world to another class's region. Nothing is tabulated by hand, so it stays true when the physics or the catalogue changes.

One mechanism serves all seven. It is not a new system beside editing: it is "Could be…" (editing design 11C) given a time axis.

## 2A. Two jobs, kept apart (Alex, 1 Dec 2026 22:03 UTC)

> "we need to have natural processes aside from tech ones - they may 'back write' history for a planet to get it right for the campaign set today (hand author and tweak) - we probably need to correct orbital profiles as a starter (cheap fix) at the start. As opposed to deliberate terraforming - which may be used any time."

So the goal sentence chooses one of two jobs, and they never mix in one route:

| | Back-writing | Terraforming |
|---|---|---|
| The question | "What natural history would have left this world right for my campaign today?" | "What would these people have to build, from this date?" |
| Causes allowed | Natural only: how it formed, then natural events in its past | Deliberate works by a civilisation with the capability |
| When | Ends at the campaign's today. Events go in the past | Any date: past, now or to come |
| Pace | Nature's | The builders' |
| Must fit | Inside the world's age, or it says so | Nothing |
| Marks | A birth fix leaves the world wholly physical, no mark. A natural event dated by hand is authored | Authored, built |

**Back-writing tries the cheap fixes first, in this order:**

1. **The orbit it formed on.** One number, no event, no mark, and it moves the most readings at once. This is "correct the orbital profile at the start".
2. **What it was built from:** more or less water, more or less air-making ice. Still a birth fix.
3. **Natural events in its past**, dated by hand: a late bombardment, great eruptions, a stripping impact, a shifted orbit, life learning to make oxygen. Each takes nature's time, so the route says whether it fits inside the world's age.

Mass and the star are not touched by back-writing unless asked: they change what kind of world it is, and section 9's "change how it formed" offers them openly.

The planner always shows two back-written routes when they differ: **"Fix how it started"** (steps 1 and 2 allowed) and **"Events only, birth untouched"** (step 3 alone), because a GM with an established setting may not want its orbits moved.

Where back-writing has no natural way to move a reading, the gap list says "No natural way" and names the least capable builders who could, which is the bridge to terraforming.

## 2B. One wizard, four ways in (Alex, 1 Dec 2026 22:14 to 22:20 UTC)

Alex: "we effectively drive it like a wizard now", with entry points for making a world, tweaking its history, active terraforming, and the people who "want to fine-tune things, actually look at the sliders". All four fill in the same sentence, "Make [a new world here | this world] [what] [how]", and the mock-up shows them as four tabs.

**1. New world.** The class catalogue beside a star and a distance slider. It works both ways: slide the distance and kinds of world come and go; or search a kind and see where it forms. Every row carries a strip of the distance axis with the band where the class forms and the wider band where it could be with help. Rows fall into groups:

| Group | Meaning | What the row offers |
|---|---|---|
| Forms here | Reverse placement says Placed | Make it; the rest is filled in |
| Here with help | Not at this distance, but its history can be written or it can be rebuilt | Back-write it, Terraform it, or move to where it forms |
| Here, but not yet | The star is too young | The wait, or a captured older world |
| Forms elsewhere round this star | | Move the slider there |
| Cannot form round this star | The star's nature rules it out, with the reason | Closed until opened, so it is not worked out or drawn every time |

This is `sse-place`'s quick bounds run across the atlas, which is cheap; only the chosen world is run in full. The distance slider is the placement, so this does not need the parked "add at the mouse" work, which can later open the wizard with the distance filled in. A moon is the same list with distance from its planet.

**2. Change its history** (back-writing, section 2A). Two tabs on one goal: "Say what you want" (the sentence) and "From one kind of world to another" (the class map with the world pinned on its present class; pressing a kind sets the same goal).

**3. Terraform it.** People and a date. Each step becomes a built thing in the world's history at the right time. If the campaign has no such people, the wizard offers to make them (fill in the detail).

**4. Fine-tune.** The handles and strips the editing track already has, with one rule made visible:

- **A cause** (orbit, mass, makeup, what it formed with) changes the configuration and the world stays wholly physical. No mark beyond "changed".
- **A result** (the air's mix, a temperature) is something the physics works out, so a hand-set one is a **pin**. The row says what the physics expects, and offers three ways on: *explain it naturally* (opens way 2 with "as you tuned it" as the goal), *explain it with terraforming* (way 3, same goal), or *just say so* (the pin stays, marked). Call it a pin, not a fudge: "fudge" means our own physics shortcuts in the register.

**Galleries and one-cause sliders inside Fine-tune** (Alex 22:17 to 22:20 UTC):

- **The giant gallery** is a fine-tune step, offered once a suitable giant exists and whenever a giant is edited. It is filtered by the giant's cloud-top temperature, so only looks that can exist there are shown, with the rest in a closed "too warm or too cold here" group. Picking a look changes trace gases only; the colour is then worked out from the gases as for any world. This is parity package P4's gallery, given its home.
- **A colour slider is a slider on one real amount.** An ice giant's is its methane concentration (Alex: "ice giant slider would be a methane concentration"). Whether haze deserves a second slider beside it is a question for the colour research (parity P2), not decided here.
- Others of the same kind, each offered only where the world's state allows: red compounds in a gas giant's clouds; dust in a rocky world's air; tholins on cold bodies with methane; how oxidised the ground is; life in the sea and the colour of plants under that star; ring makeup.

## 2C. The star (Alex asked, 1 Dec 2026 22:20 UTC: "do we allow the user to mess with the star?")

Proposed answer: yes, as the system's birth settings, never as one more slider.

1. A star's inputs are few: mass, age, what it formed from, spin, a companion. Colour, brightness, size, class and lifespan are results, asked for by Reach it.
2. A change to the star is always a what-if first, showing every world before and after.
3. On the way in it asks: keep the worlds and let them age under the new star, or grow the system again (editing design ED6 part 2b, queued).
4. The world wizard never changes the star quietly. It offers it as a named way out ("needs an older star", "needs a dimmer star").
5. The verdict says what the edit does to the star's own life. If it puts the star's death inside the campaign's span, it says so before anything is kept.
6. A star's age is the system's age: "an older star" ages every world with it, which is back-writing for the whole system.
7. Dated events on a star (mass loss, a companion feeding it, builders lifting mass) go on the same history strip (megastructures section 10 already requires dated mass change).
8. A catalogued star keeps its measured figures as fact; an edit is an authored copy in that campaign.

## 2D. Guide first, pictures, two catalogues, any liquid (Alex, 1 Dec 2026 22:26 to 22:29 UTC)

Four corrections from Alex after the wizard mock-up, all taken into the mock-up (version 5).

**Guide first, inform after** ("simpler more straight forward pages that guide first - inform after"). Every page of the wizard opens with the next choice and nothing else: numbered steps, one question each. New world: 1 pick a star, 2 slide the distance, 3 pick a kind from picture tiles. Change its history and Terraform it: 1 say what you want (the sentence, or the class map), 2 pick a route, 3 watch it happen. Everything that explains sits below the steps, closed until asked for: the gap list ("Why: each reading against the goal"), the steps inside a route, the readings over time, why a "never" is never, the kinds that form elsewhere or cannot form, and the catalogue ("Add an event by hand"). A page never needs reading before it can be used. Standing facts are tags, said once (Alex, 21:57 UTC).

**Pictures, and watching it build** ("would we get gallery images for each planet type? would be good if you saw it build - like the history slider on developed worlds"). Every kind of world in the catalogue and on the class map shows a picture, and it is the world's own render from the one picture store (world pictures design), never a second drawing: a class's tile is the render of its example world. A route card shows the world before and after. Once a route is made, a time slider under one large picture runs from the first event to the end and the picture follows, the same control as the history slider on a developed world; the picture at a date is the render of the state at that date, cheap stand-in first and detail after (the "draw once" rule). The mock-up draws its globes from its stand-in model; in the app nothing here is drawn specially.

**Two catalogues: natural and built** ("needs to be split natural and alien"). The catalogue of section 6 is shown as two lists. Natural: how the world formed (orbit, air, water, methane at birth) and what nature does afterwards (impacts, a late bombardment, a close pass, eruptions, weathering, life learning to make oxygen, methane welling up). Built: deliberate works by a people, of any species; the label is "Built", not "alien", because the builders may be human. Back-writing shows the natural list open and the built list closed, terraforming the reverse, and a trick on the wrong list for the job says which way in it belongs to (section 2A: never mixed in one route). A pack row carries `kind: natural | built`.

**No assumption of liquid water** ("do not assume liquid water - do we have other liquid worlds?"). We do. The atlas's surface liquid axis already has water, methane and none, with the class `surface/hydrocarbon-lakes` and hycean worlds; the life pack's habitat rules name solvents, water and methane-ethane; Titan's two methane-ethane seas are in the catalogue data (L0); and the editing design's Liquids box (11A) allows any substance with a phase bar. What is missing is in the kernel: by the editing design's own account the surface liquid is water only until kernel ask K8 (a surface inventory by substance) lands. So in this design the reading is "Open liquid", never "water": it names which liquid is stable at the surface, a profile asks for a liquid by substance (humans ask for water; a class such as hydrocarbon lakes asks for methane and ethane), and tricks that deliver a liquid name the substance ("A rain of comets" brings water, "Bring in methane" and "Methane wells up from the interior" bring methane). Tricks that need water (seeding oxygen-makers, burying carbon in rock) say so as their condition. WH3 therefore needs K8 for any liquid but water. Ammonia-water and other liquids arrive as pack rows once K8 holds the inventory, with no change here.

## 2E. The system strip, and the star on its own page (Alex, 1 Dec 2026 22:47 to 22:48 UTC)

Alex, on the version 5 mock-up: "the new world creation does not go anywhere - perhaps a vertical diagrammatic view of the solar system as they build it to the left or right... that fills out as you add planets - select them to edit planets (not at the top) - once selected you can have access to the other 3 options", and "would 'pick a star' be there in the real version? - that is only needed when editing or adding a star (different UI) - binary paired or single, hierarchy of binary pairs short/close as stable. and choose/edit star on an HR diagram", "age takes care of the rest", "but we let them select them too and tune the age for them... so if they want a red giant in the end of its days they can get one easily". This replaces the four tabs across the top of section 2B; the four ways in are unchanged, only where they sit. Mock-up version 6.

**The system strip.** A vertical diagram down one side: the star (or stars) at the top, then each world outward in order of distance, each as its own picture with its name and distance. It is the same diagrammatic system view the app already has, stood on end, never a second drawing. It is the only navigation of the wizard:

- "Add a world" at the foot opens New world. While the distance slider moves, a dashed "New" marker rides the strip at that distance, so the user sees where the world will sit among its neighbours.
- Adding a world puts it on the strip and selects it. Creation therefore always lands somewhere: on the new world, with its history filled in.
- Selecting a world shows it, with the other three ways in as its tabs: Change its history, Terraform it, Fine-tune. A giant offers Fine-tune only (its gallery and colour sliders, section 2B).
- A kind that needs help at that distance is added as the nearest kind that forms there, and the wizard opens on it with the goal already set to the kind asked for, by back-writing or by terraforming as chosen.
- Selecting the star opens the star editor.

**Zone lines on the strip** (Alex, 22:57 UTC: "show the various lines and habitable zone on that vertical map - like the old SSE3 circles - instead have them as tick marks here - at the bottom explain what it means, what is currently 'in range' - melting zone the other end"). SSE3 drew these as circles on its system view (Roche limit, rock line, soot line, kill and danger zones, the Goldilocks zone, the frost line at formation and today, the dry-ice line; its `ZoneKey` explains them). On the strip each is a tick at its distance, in order among the worlds, with its name and distance: rock line, soot line, liquid-water zone from and to (SSE3's Goldilocks zone; see 2F), frost line, dry-ice line. The strip's own line is coloured through three stretches: red from the star to the rock line (the melting zone, at the star's end), green through the habitable zone, blue past the frost line. The key at the foot of the strip is compact and follows the current distance (Alex, 23:27 UTC: "dynamically show the lines either side of current distance from star. And when in a zone. compact - dynamic minimalism is the key"): the distance of the selected world, or of the slider while adding; the zone as one small tag when it is in one; and only the two lines either side of it, each with its distance and a few words on what crossing it means. Nothing else. On the strip the ticks carry no words except those two. With the star selected there is no key. Every line is worked out from the star (the kernel's own zone figures, never a second sum here) and moves when the star is changed or aged. The mock-up shows six lines; the kill and danger zones and the Roche limit belong on the strip too where the star makes them matter.

New world no longer asks for a star. The star is whichever system the user is in; it is chosen or changed only in the star editor.

**The star editor** (a different page from the worlds; rules of section 2C still hold). Two steps.

1. Pick the star on an HR diagram: hotter to the left, brighter to the top, the band of steady stars drawn across it. Pressing anywhere picks the nearest star that can really be there, which means a mass and an age: pressing among the giants gives a star of the right mass at the right late age, so a red giant at the end of its days is one press. Ready-made picks sit above the diagram (Sun-like in its steady years, ancient red dwarf, red giant at the end of its days, blue and short-lived, newborn, white dwarf ember). Two sliders refine: mass, and age. The diagram shows the chosen star's own path as a dashed line, and the age slider moves the star along it; everything else (light, colour, size, stage, how long it has left) is worked out, never typed. "Age takes care of the rest."
2. One star, or more: single, close pair, wide pair, pair of pairs. Only arrangements that last are offered, following the rule that pairs sit close and anything else sits far away (a hierarchy of binary pairs); each carries a "Stable" tag, and each star is picked on its own diagram. Where worlds can circle follows from the arrangement (both stars of a close pair from farther out; one star of a wide pair, well inside the gap). An arrangement asked for by other means that would fly apart gets the usual answer: said plainly, with the nearest that holds offered.

Changing the star regrows every world round it from its birth (2C rule 3), shown as a "Regrown" tag, once.

This needs the system generator able to grow multiple stars, which Alex has said is not there yet ("until we have new system generation working we will never see any and we can't hand author, yet"); the star editor's second step waits on that work, the first step does not.

## 2F. Humans are one species among many (Alex, 1 Dec 2026 23:33 UTC)

Alex: "'Human' is one of any races defined by the system - they are 'an alien' rather than the norm. Just to make sure - maybe multiple drop downs - 'shirt sleeves' may not be right." So nothing in this design treats humans as the default, and wherever sections 4 to 12 say "habitable for humans" or "shirt-sleeve" read it as below.

- **The goal sentence has two drop-downs.** "Make [world] a home for [species] [how protected]". The first lists every species the campaign's packs define, humans among them on the same footing. The second is how they live there: living in the open, with breathing gear, in sealed suits. Each pair is a requirement profile (ED10a) that the species' own data supplies; "shirt sleeves" is retired as a term.
- **Classes named for a species are made per species.** The catalogue and the class map carry "Open-air home for [species]" for each species defined, drawn from that species' open profile. None is built in.
- **A species brings its own liquid and air.** A methane-sea people ask for methane and ethane as the open liquid and no oxygen (section 2D); the planner and tricks are unchanged.
- **Zones are named for what they measure.** The strip's green stretch is the liquid-water zone, as SSE3 measured its Goldilocks zone "for water-and-sunlight life". With a species chosen, the strip can also mark that species' own comfortable stretch; that is a follow-on, not in the mock-up.
- **"Who does the work"** in terraforming is likewise any people of the campaign at their level (section 2A), never assumed human.

The mock-up (version 9) shows three species: Humans, and two invented for it, the Kell (cold, heavy-world people) and the Thol (methane-sea people).

## 2G. For the builder (Alex, 1 Dec 2026 23:36 UTC)

Alex: "This is looking good - i think we can pass to a build agent - this is the 'edit screen' at the system level. We will need something for constructs too - so placeholder that in the UI. tell the build agent to not slavishly follow this design but adapt to be fast and efficient and better in line with the existing UI. Remember a user can also DRAG a planet in orbit and hand type on the object - so this is good for initial population and adding new things and getting them close enough."

What that means for the build:

1. **What this is.** The edit screen at system level: the place to populate a system and add new things, and to get them close enough. It is not the fine editor. Dragging a world along its orbit and typing figures on the object already exist and stay the way to place and tune exactly; this screen hands over to them and never duplicates them.
2. **Adapt, do not copy.** The mock-up shows the flow and the ideas, not the layout. Fit the existing interface (`handover/interface-style.md`, `handover/design/SSE4-top-level-ui-and-onboarding.md`, the Edit desk, the editing design's boxes and "Could be…", the existing diagrammatic system view and place line) and prefer what is fast and cheap over what the mock-up happens to draw. Where the app already has a piece (the system diagram, zone figures, the giant gallery of parity P4, requirement profiles, world pictures), use it; a second copy is a fault.
3. **What to keep from the mock-up**, because Alex asked for each by name: guide first and inform after (2D); a picture for every kind and watching a route happen (2D); natural and built kept apart (2A, 2D); any liquid, any species (2D, 2F); the system strip that fills as things are added, with selection giving the other ways in (2E); the star on its own page with the HR diagram and age (2E); zone lines as ticks with a compact key that follows the current distance (2E); standing facts as tags, said once; dynamic minimalism throughout.
4. **Constructs.** The strip has an "Add a construct" entry beside "Add a world". It is a placeholder: build the entry and an empty page that says so. Constructs (stations, habitats, ships left in orbit, megastructures) will be added the same way as worlds and will come from the megastructures design and add-by-hand (parity P5a); do not design them here.
5. **Order.** Start with what needs nothing new from the kernel: the strip over an existing system, selection, zone ticks and key, New world from the catalogue with the distance slider (WH8), and the constructs placeholder. The star editor's first step (WH10) next. The goal sentence, routes and the planner (WH3, WH4, WH6) need the kernel asks of section 13 and wait for them; say what is missing, never fake a route. Paired stars wait on the generator growing them.
6. **Numbers.** Every figure in the mock-up is from a stand-in model. Nothing in it is a source: durations, zone distances, class bands and the star's path on the diagram all come from the kernel and the packs.

## 3. What exists today, and what this adds

| Thing | Where | State | What this design does with it |
|---|---|---|---|
| "Could be…" recipes: steps worked out by Reach it, each optional, Pin it as the way out | editing design 11C; ED10 part 1 built | Recipes change inputs "as it has always been" | Adds a second kind of step: an event at a date. Same line on the card, same grammar |
| Requirement profiles (Humans, the ammonia-breathing counter-example) as survivability bands | editing design 11C; ED10a and kernel K11, K14 queued | Not built | The goal's target. Needed first |
| Class atlas: classes as regions per reading, with a fit per reading | `packs/base-atlas`, `atlas.fit` | Built | The other kind of target, and the whole class map |
| Reverse placement: Placed, Closest here, Needs a helping hand, Forced | classification design 4; `crates/sse-place` | Built for placing a new world | "Needs a helping hand" is this design: the helping hand becomes a worked-out route of events instead of one opaque intervention |
| "From this date" on any handle | editing design question 6; `SetAuthored` with `occurred_at_s` | Built in the kernel | The simplest authored event: a dated change of an input |
| Event kind `authored.event` | `crates/sse-chronicle/src/event.rs` | Reserved, unused; no op places a physical event | The kind every step in a route is written as |
| Built things with components (mirror, intercept, gas, push, enclose, field) and terraforming gear | megastructures design 5 and 7.3 | Accepted, part built | The builders' tricks. A trick's cost and time are that design's books |
| Capability carried by a civilisation, dated, never "no" | future tech design 5 and 7 | Accepted | "Who does it". Short of the level the trick still runs, slower and bigger, and says so |
| Air as an amount per gas with dated sources and losses | air-that-ages design (track AG) | Proposed | The store most tricks act on. This design needs AG1 to AG3 |
| Seeding life at a date | life-from-energy LE7 | Queued | The life tricks |
| Placing things at the mouse | parity audit P5a | Deliberately parked | Not assumed. Every piece here opens from a world that already exists |

So the new parts are small: the catalogue (data), the planner (one op), the event op (one op), and six interface pieces.

## 4. The goal

One sentence with three parts, each a control:

> Make **[world]** **[what]** using **[who]**, **[when]**.

- **What:** a requirement profile ("home to humans in shirt sleeves", "with a breather", "in suits", any species' profile a pack or 4.1 brings) or an atlas class ("a temperate ocean world"). Both are ranges per reading with a comfortable core and a bearable fringe, so one test serves both.
- **Who and when** is one choice between the two jobs of section 2A: "the natural way, written back so it is right today", or "by" a named civilisation in the campaign (its level on the setting's ladder at that date) with a date: starting now, ready by now, or any date on the ruler. A third choice, "if nobody does anything", shows what nature does left alone.

Fill in the detail applies: pressing "Could be home to humans" on a card fills the sentence with "the natural way, written back" (the commonest wish when building a setting), and the answer is already on screen. Nothing has to be chosen before something useful shows.

## 5. The gap list

One row per reading the target cares about: its name, a strip with the bearable and comfortable ranges and the world's mark, the value in words then figures ("6 mbar, too thin"), and one verdict:

| Verdict | Meaning |
|---|---|
| Fine as it is / Bearable as it is | Inside the range now |
| Within reach | The chosen people have a route that brings it in |
| Needs *who* | They do not; the least capable people who do are named |
| Never by events | Nobody does. Section 9 |

After events are written, each strip carries a second mark in authored ink: where the reading ends up.

The readings are the atlas's own axes (temperature, pressure, the gases, gravity, dose at the ground, open liquid, and so on), so a pack that adds an axis adds a row with no code.

## 6. The catalogue of tricks

A trick is one record in a pack:

| Field | Meaning |
|---|---|
| name, one line of what it is | For people |
| what it becomes | The event it writes: a built thing with named components, a dated source or sink on a store, a seeded-life introduction, a push, an impact, an eruption |
| pushes | Which readings it is *for*, and which way. A hint for the planner's search. It is never used to work out the effect |
| a size, with its range | The one number the planner solves for (how much sunlight, how many oceans of ice) |
| who | The advances it leans on, read from its parts as the future tech design does, so nothing is typed twice |
| needs first | A test over the world's state ("open water exists") |
| nature's version | Where nature can do the same thing (a late bombardment, great eruptions, a close stellar pass, life learning to make oxygen): its name and nature's own pace |

The base pack's first list, each already described somewhere:

| Group | Trick | Is | Nature's version |
|---|---|---|---|
| Air | Bring in nitrogen | ice mover (megastructures 7.3) | |
| Air | Atmosphere processors | gas source and sink | |
| Air | Lock carbon into rock | albedo farms and seas; needs open water | weathering (air-that-ages) |
| Air | Skim the air away | world megastructure, move mass | a giant impact strips the air |
| Heat | Greenhouse-gas factories | gas source, reject heat | |
| Heat | Darken the frost | change ground | |
| Heat | Great eruptions | | the eruption stream (air-that-ages AG3b) |
| Light | Orbiting mirrors, a sunshade | mirror, intercept | |
| Orbit | Move the world | push | a close pass, a migrating giant |
| Spin | Change the day | spin | a giant impact |
| Water | A rain of comets | ice mover | a late bombardment |
| Life | Seed oxygen-makers, seed soil-makers | seeded life (LE7; evolution design's soil) | life gets there itself |
| Shelter | A magnetic shield | field | |
| Shelter | Roof it over, a home that spins | enclose, spin | |
| Any | Change a figure from this date | `SetAuthored` at a date | |
| Birth (back-writing only) | Form it on a different orbit; form it with more or less water; with more or less air | a changed birth input, history grown again | these *are* nature's |

A game pack adds its own (a fictional "stasis field", Traveller's terraforming rules) as records; a fictional advance carries the fictional mark as it does on a ship.

**Rule:** a trick is never a switch that sets a class or a "terraformed" flag (megastructures ruling 5). It adds or removes something real at a date and the world answers.

## 7. The planner

One kernel op, `plan_route`: a world, a target, a who, a when, a style. Fixed work, keyed to nothing random.

1. **Read the gap** with `atlas.fit` or K14.
2. **Mark what no event can move** (section 9) and leave those readings out.
3. **Take the readings in a fixed order, causes before results:** gravity and star first (never moved), then the amount of air, the heat, the liquid, the gases life makes, the poisons, the dose. The order is data on the atlas's axes.
4. **For a reading out of range, rank the tricks that push it the right way** and that the chosen job allows and whose "needs first" is met. For terraforming, three rankings give the three routes: by time, by scale of the works, by closeness to what nature does. For back-writing the ranking is section 2A's order (orbit at birth, then makeup at birth, then natural events), run twice, with and without the birth fixes.
5. **Size the best one by bisection** on its one number, a fixed count of steps, against the *quick* answer for that reading (the same quick rules reverse placement uses for its bounds). If it cannot get all the way, keep it at full and take the next.
6. **After every pass, size each step again with the others in place**, so side effects are absorbed (thicker air warms the world, so the mirror shrinks). At most three passes.
7. **Order the steps in time:** a step with a "needs first" waits for what it needs; a step that remakes the whole air or the orbit goes before the rest; everything else runs side by side.
8. **Run the real thing once per route:** the route's events are written to a scratch what-if and the world's histories (air, heat, life) are marched once. The route card shows *that* answer, not the quick one. If the real run misses, the card says "closest it gets" and names what is still out.

Cost: the search uses quick rules (microseconds each, a few thousand calls). The expensive part is step 8, three marches of a few milliseconds each under the air-that-ages budget. That is inside "practical in a browser".

**What you would live with.** A route's card ends with plain consequences read off the end state, never a refusal: "No magnetic field: the new air leaks, half gone in 80 million years", "Oxygen with nothing alive making it", "Needs keeping: if the builders leave, the world drifts back". These are the story hooks of editing design 11C. Each is a test record in a pack, like "could be".

**Three ways to use it,** matching Alex's "tweak x" or "do x then y" or "do it for them":

- *Make it so*: one press writes the whole route.
- *Step by step*: every step on a route has its own button, as in "Could be…". Do one and not the others.
- *By hand*: add any trick from the catalogue at any date and drag its size. The gap list and the traces follow. The planner is not involved.

## 8. Events in the history

**One op, `author_event`:** a world, a kind from the catalogue, a date, a size, and who did it. It writes a chronicle event of kind `authored.event` whose payload names the trick, and the stores read it as a dated source, sink or change exactly as they read nature's.

- **Add.** A new event at a date. Everything after is worked out again; everything before is untouched. Players' deeds and other authored things stay (edits-reach ruling).
- **Replace.** One of nature's own events (a drawn eruption, an impact) is struck out and yours runs in its place. The struck one stays in the record, shown struck through, and can be put back.
- **Pin an outcome.** "Seas by this date", with nothing said about how. It is the existing Pin it, at a date, with the impossible mark where the physics disagrees.
- **Effects run forward only.**
- **Honesty marks set themselves:** authored for anything inside the physics, rare for a natural event the GM chose that has long odds (the capture), impossible for a pinned result the physics contradicts, fictional from a pack's fictional advance.
- **A hand-made eruption draws from the world's lava budget where it can, and is marked "extra, by hand" where it cannot** (Alex, 1 Dec 2026 13:37 UTC: "Agree").
- **Postcards** (Alex, 1 Dec 2026 13:43 UTC): a postcard of a hand-tuned world cannot be sent as a link. It travels with the save file, which holds the events it needs.

**Events or the birth?** Two different edits, and the interface always says which:

| | Changes | Means | Undo |
|---|---|---|---|
| A dated event | the world from that date on | something happened | one step |
| A change at birth (today's Build edit, "as it has always been") | the whole history | it formed differently | one step; offered as a what-if first |

## 9. "Never, unless it formed differently"

A reading is **never by events** when no trick in the stack's catalogue, at any capability, brings it into the bearable range. Typical cases: gravity (set by mass), a sub-Neptune's deep hydrogen air, the star's own colour and life, a world too young to have cooled. The reason is given in one sentence, from the block that owns the reading.

The panel always offers ways out, the first one that applies leading:

1. **Change how it formed.** Opens a what-if with the birth input moved to where the reading fits (Reach it on mass, makeup or orbit), history grown again. The world stays wholly physical.
2. **Ask for less.** The nearest profile on the same ladder that this world can meet (shirt sleeves, filter mask, breather, suit, sealed habitat: the atlas's habitability scheme).
3. **Build a home instead.** Enclose and spin: the world stays as it is.
4. **Wait,** where time alone does it, with the date.
5. **Capture an older world** (section 10).
6. **Just say so.** Pinned, marked impossible, nothing worked out. Never silent.

"Suggest, never refuse": the panel is advice and the last button always works.

## 10. Moving a world, and the new-sun case

**Moving** is an event like any other: a push with a start, an end and a change of orbit. Three makers: builders (the megastructure push, with its energy and time from the books), nature by the GM's hand (a close stellar pass or a migrating giant, dated, marked rare where it is), or a plain "From this date" on the Orbit handle, which shows the energy it implies and carries the authored mark. In every case the orbit stability verdict (ST1) runs on the new arrangement and neighbours are checked.

**A habitable world round a brand-new star** cannot have grown there: there has not been time. The planner sees it as "never by events" on temperature (still molten) and offers: wait, choose an older star, or **capture**. Capture replaces the world in that slot with a wanderer whose history happened elsewhere. The wanderer is grown as a rogue world (the atlas has `physical/rogue` and `physical/captured`), its history ends at the capture date, and from then it ages under the new star. The event is authored and marked rare, with the odds stated where the dynamics blocks can give them. This needs the three-body capture block that Add a moon's "captured" recipe already asks for.

## 11. The class map ("mod table")

A chart of the atlas's classes laid out by two of its axes (colder to hotter, drier to wetter by default; the axes can be chosen). Press one class, then another: a line is drawn and a table reads what changes, by which tricks, and how long it takes for the chosen people.

- It is `plan_route` from the first class's example world (every class has one in the atlas) to the second class's region. Nothing is stored.
- "A few aeons" falls out: with nobody doing the work the times are nature's; with builders they are centuries to millennia.
- Where no line can be drawn it says why: "No trick in the catalogue removes an ocean. A pack can add one, or change how the world formed."
- On a world's own card the same map opens with the world pinned where it sits, so "what could this become" is one look.

It is also a check on the catalogue: a class nothing leads to or from shows as an island.

## 12. The interface, as separate pieces

Alex plans a large rearrangement of the interface near feature complete, so these are six pieces with no fixed home. Each reads the kernel through the ui-contract and none knows about the others.

| Piece | Shows | Opens from |
|---|---|---|
| Goal line | the sentence of section 4 | "Could be…" on a card; the class line on a card |
| Gap list | section 5 | the goal line |
| Route cards | up to three routes, steps, what you live with, Make it so | the gap list |
| History strip | nature's events and yours on the one time ruler; the steps as bars; each reading as a trace walking into its range | a world's card (it is the body timeline, grown) |
| Event card | one event: what it is, its size, dates, who, the mark, Leave it out, Remove, Replace | any event on the strip |
| Class map | section 11 | a class name anywhere; the Sizes instrument's Lab |

Interface style rules kept: words before numbers, authored things in the one accent ink, one ruler for time, things open from what they describe. If it earns a screen of its own it takes a `rail` entry, never a tab. Common things one press away (Make it so), rare ones in the event's menu (Replace, Pin an outcome).

Desks: Explore opens every route as a what-if at once (as TM4 does for handles); Edit writes it; Play shows the history strip read-only, with a civilisation's own works visible to its players.

## 13. What it asks of others

| Ask | Of | Why |
|---|---|---|
| K11 and K14, requirement profiles and the test of a place against one | kernel, editing track | the main target |
| AG1 to AG3 (air per gas, loss, volcanoes) and the dated-source hook | air-that-ages | most tricks act on the store |
| LE7, seed life at a date | life track | the life tricks |
| Megastructure components that change a world (mirror, intercept, gas, push, field) reading the same stores | megastructures | the builders' tricks; their books give cost and time |
| A capture block | dynamics | section 10; also wanted by Add a moon |
| An axis order ("causes before results") on the atlas's axes | atlas | step 3 of the planner |

None of these is new work invented here; each is already planned by its owner.

## 14. Parity and beyond

SSE3 had none of this. It had dated edits and a terraformed tag. So all of it is **beyond parity**, and by Alex's rule it waits behind the parity packages. Two parts are cheap and stand on things already built, and could go early if wanted: WH1 (events by hand) and WH5 (the class map, which needs only the atlas and quick rules).

## 15. Packages (track WH), once accepted

| Package | What | Stands on |
|---|---|---|
| WH0 | Read the sources for the catalogue's rates and costs; rows on the data sheet, fudge rows where a figure is a guess | megastructures 7.3's unverified list |
| WH1 | `author_event`: add, replace, strike and restore, on the history strip; the event card; marks | chronicle, `SetAuthored` |
| WH2 | The catalogue as pack data; "by hand" use: add a trick, drag its size, traces follow | WH1, AG1 to AG3 |
| WH3 | The gap list and goal line over profiles and classes | K14, atlas |
| WH4 | `plan_route`, route cards, Make it so, what you live with | WH2, WH3 |
| WH5 | The class map | atlas; WH4 for times |
| WH6 | Never, and the ways out; change-the-birth what-if; capture | WH4, the capture block |
| WH7 | Civilisations as "who": capability at a date, immature tricks slower | future tech FT packages |
| WH8 | The wizard's New world way in: the catalogue with a distance slider, bands, groups, search | `sse-place` quick bounds, atlas |
| WH9 | Fine-tune's pin rule and its three ways on; the giant gallery and one-cause colour sliders as fine-tune steps | editing handles; parity P2 to P4 |

Checks to write with them: a route's real run matches its card; the same request gives the same route on every device; a struck event put back restores the history bit for bit; no trick writes a class; the class map has no island the catalogue could bridge.

## 16. What could be wrong

- **The quick rules and the real march disagree,** so a route's promise misses. Step 8 exists for this: the card shows the real run, and "closest it gets" is an honest outcome. If it happens often the quick rules are too crude and get fixed, never the card.
- **Worlds with two stable states** (frozen or open sea at the same sunlight). Bisection can land on the wrong side. The planner aims a quarter of the way into the range, not at its edge, and the real run decides.
- **Greedy is not best.** The planner takes readings in order and does not search all combinations. It will sometimes miss a cleverer route. Three rankings and hand editing cover this; a full search is not practical in a browser and is not proposed.
- **The catalogue's rates are order-of-magnitude** and unverified today. WH0 reads them; until then every time on a card is marked as an estimate.
- **Long routes meet a changing star.** A two-billion-year natural route must age the star as it goes. The real march does; the quick rules do not, so long routes lean harder on step 8.

## 17. Questions for Alex

1. **Is the goal sentence the way in: "Make [world] [what] using [who], [when]", opened from "Could be…" on a world's card?** Recommended: yes. It is one sentence, it fills itself in, and it reuses a line people already know.
2. **Up to three routes (fastest, lightest touch, closest to nature), with "Make it so" as one undo step, and every step also pressable alone?** Recommended: yes.
3. **A trick beyond a people's level still runs, ten times slower per level short and marked a stretch, as ships already do?** Recommended: yes. It is the future tech rule and it keeps "never refuse".
4. **Back-writing uses natural causes only, at nature's pace, and tries the birth orbit first, then what the world was built from, then natural events in its past; anything faster needs builders or a pin?** Recommended: yes. Alex set the two jobs apart on 1 Dec 22:03 UTC (section 2A); this question is only the order of the cheap fixes and showing a second route that leaves the birth untouched.
5. **The class map is worked out live from the atlas and the catalogue, never a typed table?** Recommended: yes. A typed table would drift the first time a block changed.
6. **Capture is the offered answer for an old world round a young star, marked rare with its odds?** Recommended: yes.
7. **Order: behind the parity packages, except WH1 (events by hand) and WH5 (class map), which could go early?** Recommended: yes, WH1 early because the Earth acceptance test for air-that-ages needs hand-written events anyway.
8. **The wizard's four ways in (section 2B): new world from the catalogue with a distance slider, change its history, terraform it, fine-tune; with a hand-set result called a pin and offered "explain it naturally", "explain it with terraforming" or "just say so"?** Recommended: yes.
9. **The star may be edited under the eight rules of section 2C?** Recommended: yes.
10. **Which further one-cause colour sliders (section 2B) are wanted, and is haze a second slider on ice giants if the research supports it?** Recommended: decide per slider when the colour research (parity P2) reports.

## 18. Routine choices, for the coordinator

- Track code WH, status file `handover/status/world-histories.md`.
- The catalogue lives in a new base pack beside the atlas, so a game pack can replace or extend it.
- The mock-up's stand-in model is not a starting point for kernel code. Its planner (about sixty lines) is a fair sketch of `plan_route`.
