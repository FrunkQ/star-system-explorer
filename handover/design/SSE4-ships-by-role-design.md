# SSE4: ship roles, ships that fly themselves (track RO)

Status: **ACCEPTED by Alex 9 Dec 2026 12:49 UTC** (cmsg_01GfHXPYo5jriztTyorb19BHG6zRL1F9yAkwbihS4m6waF: "A.9 - that does not mean it is public knowledge ... Yes to all otherwise"). Questions 1 to 8 are yes as recommended; question 9 is yes with his correction, written into 4.11 and section 8. Proposed 8 Dec 2026. Written by the thread "Design ships that fly by role" (now "Design ship roles and autopilot") from Alex's words of 8 Dec 10:06 to 10:09 UTC. Checked against main at `386f04a0`. Nothing is built yet. It rides into the repo with the first build PR (RO1).

Alex's words:
- "in SSE3 we had a tardiness - for how long a ship will hang around when it does not need to... military ships and 'bobs mining co' do run differently - that is a good thing to bring into the 'standing beat' rule."
- "the 'flying themselves' is a flight plan with various aims... the bones should be in there already"
- "a miner acts differently to an explorer acts differently to a patrol or pirate. Not sure if it is all in place yet"
- "v3 compatibility is not necessary - But that old system was driven by tags. It knew the tags it was looking for, it knew the tags it needed to go to drop off goods. I'm not sure where we are with tags and whether we can use that mechanism here"

## 1. The short answer

1. **The bones are there, the join is not.** Tags, programs (J6 part 1), itineraries with aims, `can_fly` and the one flight door are all on main. Nothing connects them: a program cannot order a flight, nothing runs a program as the clock passes, and no ship role exists as pack data.
2. **The tag mechanism can carry what V3's did, and better.** A program already picks among things it has sensed by a condition that can test tags. What V3 kept as a number hidden inside a tag (richness, tardiness) V4 already holds as real values. What is missing sits around the tags, not in them (section 3). There are six small gaps.
3. **One mechanism.** A ship role is a program. A program's only way to move is one new command, `fly`, which plans an itinerary and commits it through the one flight door. A ship carries standing orders (stops, repeat, how far ahead to plan). The kernel wakes a ship only at its own next mark. A plain patrol loop and a pirate are the same machinery with a different program.
4. **No new kind of flight.** No `beat` piece. Every leg a ship flies by itself is an ordinary committed leg, so the chart, the HUD, fuel, change and cancel all work unchanged. This replaces Option B in the Expanse pack plan, section 6.
5. **The long pole is shorter than the status page says.** `status/ship-flight.md` has TV8 and TV9 waiting on TP6, CM3, CM5 and CM6. They need none of them for single ships (section 9).
6. **A ship role is written in the same blocks and flows as the physics** (Alex, 8 Dec 12:39: "can we make these the same flows and blocks as the physics or a similar parallel system - this is effectively a simple prog language"). Yes, the same system, not a parallel one. Section 4.8.
7. **Size.** Two kernel packages (about three builder days) make the Expanse pack's patrols and haulers fly. Miners and explorers are one more package. Pirates and patrols that chase are a later, bigger package, and this design does not fake them.

## 2. What is on main today

Verified by reading the code at `386f04a0`.

| Piece | State | Where |
|---|---|---|
| Tags: declared, derived by rule, authored, GM overrules, tiers | built (TG1 to TG5) | `sse-sift`, `sse-kernel/src/tags.rs` |
| Tags never reach physics | built as a load check (TG2) | a physics flow reading a tag is refused |
| Resource amounts in kilograms, `extracted` and `stock` kept per place, `resource.*` labels read off what is held | built (TG11, TG8 part 2) | `sse-kernel/src/inventory.rs`, `packs/base-resources` (4 labels) |
| `access.*` labels (gas skimming, ice mining, water) | built | `packs/base-hooks` |
| `ship.discipline` and `ship.readiness` kept values with template defaults | built (TG9), but only the Traveller pack declares them and nothing reads discipline | `packs/traveller` |
| Programs: states, a pick among sensed subjects, an act that sends an intent, transitions | built (J6 part 1) | `sse-trigger/src/programs.rs`, `programs_step` in `ops/record.rs` |
| Itinerary: `Stop {to, aim}`, aims hold, dock, land, fly past; `can_fly` judges every stop | built (TV14) | `sse-nav/src/canfly.rs` |
| One flight door, `commit_flight`, with `change_flight` | built (FL1) | `ops/flight.rs`, `flights.rs` |

What is not there:

- **No intent can fly.** The built-in intents are `set_value`, `scan_toggle`, `grant`, `set_known`, `add_note`, `set_campaign_now` and three more. The J6 fixture's `go` arrives at once by setting a value.
- **Nothing ticks programs.** `programs_step` runs only when called, and no screen calls it. `set_campaign_now` writes one event and runs nothing.
- **No shipped program.** No pack in `packs/` has a `programs` block. The only programs are in a test fixture.
- **No standing orders.** No repeat, no planning horizon, no hold time on a stop, no slack.
- **A tick is heavy.** Each tick builds a scene of the whole universe for each program. With 100 ships that is the wrong shape.
- **The limit is 16 running programs** per campaign by default.
- **A pick scores by one number.** It cannot weigh how far away a candidate is.

## 3. Can tags carry what V3's autopilot did?

Yes for the mechanism. The ruling's own text allows it: the tags design, section 4, lists what may read a tag, and names "conditions in ... programs" and "the finder (nearest world carrying `fuel.skimmable`)". What a tag may never do is feed physics or carry a number. A ship role reading a tag to choose where to go is behaviour. The course to that place is then solved from facts only. No clash with the ruling.

| What V3's autopilot read from tags | V4 today | Gap |
|---|---|---|
| `resource/*` to find something to mine | `resource.*` labels, derived from the real amount a place holds; a mined-out rock loses its label by itself | none in the tags |
| Richness, a number hidden in the tag | the real held amount, a fact beside the label | none |
| Refuel tags for self-fuelling | `access.gas-skimming`, `access.ice-mining`, `access.water`, and port tags in game packs | none |
| `owner/*` setting tardiness | `ship.discipline`, a kept value; owner tags set nothing by design | the default from the owner is not wired (gap 5) |
| Where to drop goods off | any declared tag works in a pick, and a station with stock already carries the `resource.*` label of what it holds | no tag says "this place takes deliveries" (gap 4) |
| Avoid list | a condition (`not has tag`, or an address list) | none |

The six gaps, all around the tags:

1. **A pick needs a score, not one number.** V3 weighed richness, closeness and a refuel bonus. Add a `score`: a weighted sum over sensed facts plus two the planner supplies, `trip.days` and `trip.fuel_share`. To keep it cheap the planner quotes only the best few candidates by straight-line distance (a pack number, default 6).
2. **"Not yet visited" is not a fact.** Add `visited.by_me`, read from the stops in the ship's own flight log. This is what makes an explorer sweep outward.
3. **Work at a stop does nothing real yet.** Mining, loading and unloading exist only in the test fixture. They need to write the `extracted` and `stock` kept values that the inventory already reads, and a cargo value on the ship.
4. **No drop-off vocabulary.** The ship roles pack declares a small authored tag group, `depot.*` (`depot.ore`, `depot.ice`, `depot.fuel`, `depot.any`). A setting pack adds its own. The 4.1 economy pack later replaces "takes deliveries" with real demand, without changing the programs.
5. **Discipline's default chain.** Ship, then template, then owner. The owner is a faction object the ship links to, and the faction carries the number. It is never read from a tag.
6. **A ship knows only what its owner has been shown.** This is by design (a drone acts on what its operators know, never on the GM's truth). So a pack that places a mining fleet must also give that fleet's owner the surveyed view of its home system, or the miners sit still. This is set-up data in the campaign file, not new mechanism. The ship card says so plainly when it is the reason a ship waits.

## 4. The design in one idea

**Orders are the state. A ship role decides the next stop. `fly` is the only way to move. A ship sleeps until its own next mark.**

Three layers, each already half built:

| Layer | What it is | New here |
|---|---|---|
| Standing orders | Data on the ship: its stops, whether they repeat, how far ahead it commits, how it drives | the whole record |
| The ship role | A program from a pack. It fills the next stops, from the orders or from a pick | the `fly` act, the score, three starter programs |
| The flight | Ordinary committed legs through the one door | nothing |

### 4.1 Standing orders

A kept value `orders` on a construct, written by the GM (ship card), by a campaign file, or by Orac:

```
orders {
  ship_role:    program id            "route", "miner", "explorer", ...
  stops:        [Stop]                may be empty for ship roles that pick everything
  repeat:       "loop" | "once"
  horizon:      1..8                  stops committed ahead (default 2)
  drive:        "fastest" | "balanced" | "thrifty"     the planner's existing choice
  max_leg_days: number?               a leg longer than this, wait included, is not taken
  avoid:        [address | tag]       a pick never chooses these; a named stop still may
  home:         address?              where "return" means
}
Stop { to: address   or   pick: pick id,
       aim: hold | dock | land | fly_past,        the existing aims
       hold_days: number,                         0 with fly_past is a flyby
       do: none | load | unload | mine | refuel | survey,
       what: resource kind?, amount_t: number? }
```

V3's five verbs fall out of this with no verb list in the kernel:

| V3 verb | Here |
|---|---|
| Transport | two named stops, `do: load` then `do: unload` |
| Patrol | named stops with `hold_days`; 0 is a flyby |
| Mine | a `pick` stop with `do: mine`, then a named or picked `depot.*` stop with `do: unload` |
| Explore | a `pick` stop where `visited.by_me` is false, `do: survey` |
| Escort | a stop whose `to` is a ship; this needs the intercept leg and waits for RO5 |

### 4.2 The `fly` command

```
fly { construct, stops: [Stop], drive?, max_leg_days?, depart_s }
```

It does three things in the kernel, in one step:

1. Plans each leg with the planner `can_fly` already uses (the in-system finder, or the voyage finder between stars).
2. Judges the result with `can_fly` itself, tanks carried stop to stop.
3. Commits through the same code as `commit_flight`. A hold is the parked, docked or landed piece that exists today, with its end time.

Rules:

- **One door.** `fly` adds no piece kind and no second writer. A test holds it to that: `fly` must leave the same record as planning and calling `commit_flight` by hand.
- **It is a command through the judged door.** The drive API design (4.2, 4.7) already says an intent is a command judged at the kernel door: allow, ask the GM, or refuse. `fly` is one more row. A program seat is auto-approved to fly its own construct and nothing else. A player seat sending `fly` gets the GM's approval rules. So players still never hand-pilot: they ask the ship's computer for an aim.
- **A no parks the ship and says why.** If `can_fly` says no (no fuel, over the leg cap, no route), a program does not fly. It writes one "stuck" line with `can_fly`'s own words and what would make it pass. The GM's card offers "Send anyway", which is the GM using the same door. Nothing is refused to the GM.

### 4.3 Tardiness

Alex's word is tardiness. V4 already stores the same thing the other way up as `ship.discipline` (1 is prompt, 0 is Bob). Keep one number, do not add a second: slack is `1 - discipline`. The V3 importer already writes discipline from V3's tardiness.

- A stop's time is `hold_days × (1 + slack × draw × max_slack)`.
- `draw` is a keyed number from 0 to 1 on the table secret, the ship's address and the count of stops it has made (stream `orders.slack.v1`). A replay gives the same lateness.
- `max_slack` is a pack number (default 1, so Bob at worst doubles his stay).
- Only stopped time stretches. A burn is physics and is never padded. A flyby never stops, so it is never late.
- Default chain: the ship's own value, else its template's, else its owner's, else 0.5.
- The card shows words, not a number: "On time", "Relaxed", "Bob's time".

### 4.4 The clock: waking a ship only when needed

Each running program keeps one value, `program.wake_s`: the next second it wants to think.

- `fly` sets it. With horizon N, the ship wakes when it has one committed stop left, plans the next, and sleeps again. So the chart always shows one to N stops of true plan ahead of the ship.
- **Moving the campaign's now runs what is due.** When the clock moves from A to B, the kernel takes every program with `wake_s` in that span, in order of time then address, and ticks each once. A tick may set a new wake inside the span, which is then taken in its turn.
- **Nothing else wakes a ship.** Not a picture, not a scrub of the ruler, not being on screen. This is record design 6.2 rule 8 and flight design section 7, unchanged.
- **A ship with nothing due costs nothing.** Its position at any second is a look-up on its committed legs, as today.
- **Sensing is scoped and shared.** A state with no pick senses nothing (a plain route never builds a scene). A state with a pick senses the ship's own system only, and programs with the same audience in the same system at the same second share one scene.
- **Budget.** A clock move has a budget of ticks. Inside it the move is exact. Past it the dialog says what is left and carries on with progress shown, which can be cancelled. The estimated long jump (measure a few cycles and scale, decided 21 Nov) is RO6 and is not needed for play at days and months.
- **The limit of 16** becomes a pack number with a default of 256, shown with its cost. Sleeping ships are cheap, so the old reason for 16 is gone.

The check, seen red first: one fixture fleet run three ways (every ship watched, none watched, the clock jumped in one go) gives the same record head. The red run puts a deliberate "only if on screen" dependence in.

Rough cost, not measured: 100 ships at about 30 stops a year is about 3,000 ticks a year, each one or two leg solves. RO2 adds a bench row so this is a number, not a guess.

### 4.5 Ship roles as programs

A program state gains one thing: its act may be `fly`, with stops that use the fillers `{orders.next}` (the next of the ship's own stops), `{pick}` and `{home}`.

Starter ship roles, in a new pack `base-ship-roles`:

| Ship role | States | Reads |
|---|---|---|
| `route` (patrol, hauler, courier, liner) | one: fly the next of my stops | nothing sensed |
| `miner` | seek (pick the best source), work, deliver, back to seek | `resource.*` label, held amount, `trip.days`, `access.*` for self-fuelling, `depot.*` |
| `explorer` | seek (pick somewhere not visited), survey, refuel when low | `visited.by_me`, any `resource.*`, `access.*` |
| `trader` | first cut: a `route` with load and unload. Picking by price waits for the pack price table (voyages design 5.1) and the 4.1 economy | later |
| `patrol` that chases, `pirate`, `escort` | reactive, RO5 | contacts on its sensors |

Every knob is a program parameter with a default in the pack, editable by the GM or Orac. There is no slider panel per verb.

### 4.6 Reactive ship roles (RO5, later)

Pirates and chasing patrols need three things the routes do not:

1. **A wake when something happens nearby.** Not polling. When a flight is committed that touches a system, programs in a watching state in that system get a wake at that flight's marks there.
2. **A leg to a moving ship.** CM2's capture gives a planned rendezvous. Whether the planner can solve an intercept on another ship's committed plan was not checked in depth here and is the main unknown of RO5.
3. **The engagement rule** of record design 6.1 (a trigger and a box, with GM approval when a player ship is involved).

Sizing these honestly: bigger than RO1 to RO4 together. The Expanse pack should ship its patrols as fixed circuits first and gain chasing when RO5 lands.

### 4.7 What the GM sees

No new screen and no tab. On the ship's card, an **Orders** section:

- The ship role, the stops as a strip (the plan strip the flight design already has), repeat, and the slack word.
- The next step and when: "Arrives Ceres in 3 days, holds 2, then Pallas".
- One honest state: green (running or finished), orange (needs your decision), red (stuck, with the exact reason and "Send anyway").
- Edit stops through the existing place picker. "End orders" offers finish this leg, or stop now (the existing cancel, with its risk shown).

A wait is shown in universe: a ship planning its next leg reads "Nav computer plotting".

### 4.8 A ship role is blocks and flows, the same as the physics (added 8 Dec 12:39 after Alex's question)

Alex: "can we make these the same flows and blocks as the physics or a similar parallel system - this is effectively a simple prog language".

The same system. A parallel one would be a second language to learn, edit, explain and test, which is the fault the 6 Dec architecture review was about.

**What is built for it today:**

- 35 logic blocks in `sse-logic` (compare, combine, select, switch, table lookup, numbers, filter, sort, take, first match), drawn differently from physics in the editor and needing no citation.
- One condition language. A rule's condition and the same condition as blocks give the same answer and the same evidence (J2).
- Boxes: blocks made of blocks, with their own tests, replaceable by a pack (J3).
- Engine blocks: a heavy engine with a block face. `engine.classify` and `engine.place` exist.
- Dice as a keyed draw on the table secret.
- Block editing by hand (track BE): change a number, replace a block's working keeping its contract, add your own under `local.`.

**What is not joined up:**

- Programs do not use any of it. `sse-trigger` evaluates the compact condition form directly and never calls the flow engine. A pick is one condition and one number.
- The "World" blocks of record design 3.2 (has tag, read a kept value, things within range, distance between) were not found in the built block list.
- Flight planning has no block face. Record design 3.5 names it as a future engine block and it was never wrapped.

**The design:**

1. **A program is one box, run once per wake.**
   - In: the ship's own facts and kept values, its orders, its current state, and the list of what it has sensed.
   - Out: the next state, and at most one command (`fly`, `add_note`, and so on).
   - The program's state lives in the record, as now. The box itself holds no memory, so it replays.
2. **Blocks compute, commands act.** This is the same split the physics has: a flow works a value out and never writes. A ship role's flow decides; `fly` through the judged door is the only thing that changes the world. So a ship role can never do what a seat could not.
3. **The states table is shorthand, not a second language.** The compact form (states, pick, transitions) stays because Orac writes it well and a table of states reads better as a table. At load it expands into blocks, exactly as a compact condition already does. One evaluator, one "Why?". The flow editor can open any ship role as blocks.
4. **No loops, as the block rules already say.** A ship role repeats because it is woken again, not because a flow loops. That keeps every tick a bounded, costed piece of work.
5. **Three new block faces on engines that exist:**
   - `engine.trip`: from here to a place with this ship and drive setting, giving days, fuel share and whether it can be flown. It is the planner and `can_fly`, wrapped, not copied.
   - `world.sensed`: the list of what this ship's owner has been shown in its system, each with its facts and tags.
   - `ship.visited`: the places in this ship's own log.
6. **The pick and its score become a box.** "Worth mining" is a box a GM, a physicist or Orac can open, change a weight in, or replace with one of the same inputs and outputs. The miner program does not change when the box does.
7. **Editing is track BE's, unchanged.** A change to a ship role is a change set with one Undo, ids under `local.`, shipped or yours. A ship role block is tested by its own golden cases like any box.
8. **The wall stays one way.** A ship role flow may read physics facts. A physics flow may not read a tag, a kept value or anything a ship role wrote (the TG2 load check already refuses it).
9. **"Why?" works on behaviour.** "Why did the Canterbury go to Saturn?" opens the same trace as "why is this world 288 K": the candidates, each score, the trip quote, the weights.

10. **The editor is the physics block editor, whole** (Alex, 8 Dec 12:40: "borrow its whole UI and editing interface - lets folks build their own more complex flows - branching, etc"). No ship role editor is designed or built. A ship role opens in the same screen as a physics flow (block editing design section 10), with the same three actions (change a number, change a block's working, add something new), the same Draft card, the same one Undo, and "Shipped | Yours".
    - **Branching** is the blocks that exist: `select` (if, then, else), `switch` on a choice, `first match`, and table lookup. A ship role's states are a `switch` on its state, so a new branch or a new state is a block added and wired, not a new feature.
    - **Building your own**: copy a shipped ship role to `local.<name>`, or start from an empty box with the ship role's inputs and outputs already on it. A box with those ports is a ship role, whatever is inside.
    - **Try before adopting**: the editor's preview runs the draft ship role on a real ship for its next few wakes on a look-ahead branch and shows where it would go and why. Nothing is committed until the change set is adopted.
    - **Honest state**: that screen (BE2) is not on main. A thread, "Build the physics block editing screen", is working on it (seen 8 Dec 14:19; its state was not read). Ship roles add no screen work to it beyond the ship role's port shapes and the preview, which is RO4c.

Cost: flows are compiled at load, so a tick is one compiled evaluation plus its trip quotes. Not measured for ship roles; the RO2 bench row covers it.

### 4.9 Naming, and what sets a ship role's blocks running (added 8 Dec 12:47)

Alex: "roles is not a great description - it needs 'ship role'... could get confusing. What 'triggers' flows of blocks for this?... when something happens, like they finish their last activity or a clock cycle goes, then it does a reassessment of what they do"

**The name.** Always "ship role", never "role" alone, so it cannot be confused with crew roles (pilot, navigator, sensors). The pack is `base-ship-roles`, the orders field is `ship_role`.

**What sets it running.** A ship role's box runs once per wake and reassesses: carry on, move, or do something else. There are five causes of a wake and no others:

| Cause | Examples |
|---|---|
| Its last activity finished | arrived; the hold time ran out; the hold is full; the tank is full; the source ran out; the processing batch is done |
| A clock cycle it asked for | "reassess every 10 days", a number on the ship role, off by default, with a floor of a quarter day so it cannot become a hidden per-frame loop |
| Something was done to it | the GM changed its orders; its flight was changed or cancelled; a status was set on it (damaged); it was released from "stuck" |
| It learned something | a scan it made came in; its owner's charts changed (4.11) |
| Something happened near it | a ship arrived in its system. This is the reactive wake and comes with RO5 |

Each wake carries its cause as an input to the box (`wake.why`), so a branch can say "if my hold is full" or "if my orders changed". All five go into the one wake list of 4.4, in order of time then address, so nothing is new in how the clock runs them.

### 4.10 Ship functions: mining, processing, carrying (added 8 Dec 12:47)

Alex: "We will need additional ship functions to be built, like when you have mining or processing. There must be a rate. And what A becomes after it's processed. These are actually quite nicely seeable as programming blocks."

Today: places hold real amounts in kilograms, `extracted` and `stock` are kept per place, and a transfer conserves what it moves. No part can mine or process, there is no rate anywhere, and nothing says what one thing becomes. Checked in `base-parts`, `base-ships` and `base-resources`.

**A ship can do only what its parts can do.** Three new functions on parts, in the Yard's `does` block beside sensing and weapons:

| Function | What the part states | Example |
|---|---|---|
| `does.extract` | what it can take, from which reach (crust, sea, air, envelope), tonnes a day at full grade, power drawn | a drill rig; a gas scoop; an ice cutter |
| `does.process` | a recipe: what goes in, what comes out, the yield, tonnes a day, power drawn | water into hydrogen and oxygen; ore into metal with slag left over |
| `does.hold` | what kind of cargo and how many tonnes | ore hold; cryogenic tank; pressurised bay |

**The sums are blocks.** Small, editable, in the same flows as everything else:

- `work.extract_rate`: tonnes a day = the rig's rate × the grade of what is really there, capped by power and by room left in the hold. A poor rock fills the hold slowly because it is poor, not because of a tag.
- `work.process`: output = input × yield per recipe line. Mass is conserved: what does not become product is a named leftover, never lost.
- `work.time_to_fill`: how long until the hold is full or the source is worked out, whichever is first. That time is the wake.

**Recipes are pack data** beside resource kinds: `{in: [{kind, share}], out: [{kind, share}], explain}`. A setting adds its own (Expanse: ice to reaction mass). A recipe a physicist would accept carries its citation; a game one is marked as such.

**Work is a stop's activity, not a tick loop.** "Mine here" writes one dated result when it ends: so many tonnes off the place's `extracted`, onto the ship's hold. Between the start and the end the amount at any second is read off the rate, as a ship's position is read off its leg. Nothing runs while a ship works.

**Capability gates the choice.** A ship role's pick only offers what this ship can take: a ship with a scoop and no drill is never offered a rock. The ship card says "cannot mine iron: no rig for crust" instead of sitting silent.

The reason to keep `resource.*` labels shrinks to what they are good at: a word on the map and a quick filter. A ship role reads the real amount and grade its owner has scanned (Alex: "The old system was very much run by tags, but I think we have the real information now. Real scans can reveal real resources that a ship can really pick up").

### 4.11 What a ship knows (added 8 Dec 12:47)

Alex: "we also need is a knowledge for each vessel. It's going to know its own scans, plus those chartered scans. And officially, I think we can say chartered scans as anything the players know, but an NPC ship may be working with less information. Not quite sure how to roll that into this interface."

What exists: every fact sits at a disclosure tier, and an audience has been shown each thing to some tier (seen, scanned, surveyed). A scene is built for one audience. Programs already sense through one audience. So the machinery is there; a ship just needs more than one source.

**A ship's knowledge is a short list of sources, best view wins:**

| Source | What it is | Who writes it |
|---|---|---|
| Its own scans | an audience of its own, `ship:<id>` | the ship, when it surveys or its sensors pick something up |
| The charts | what is officially known. By default this is what the players know | the GM and the players' own scans. A ship's filed survey does not land here by itself |
| Its owner's files | what its faction has been shown and not published | the faction's ships when they file a survey, the GM |

**One setting per ship, "Works from":**

- **Charts and its own scans** (the default).
- **Its own scans only** (a lost ship, a first-in scout, a crew that trusts nobody).
- **Its owner's files too** (a navy or a company with private surveys).
- **Everything** (GM truth, for a ship the GM wants to be simply competent). Marked on the card so it is never mistaken for honest knowledge.

So an NPC ship working with less is one setting, and a company that knows of a rich rock the players do not is one grant to its faction.

**Where it shows in the interface:**

- **On the ship card**: a "Knows" line with the setting, and "as this ship sees it" on the system map, which is the existing "as players see it" switch pointed at the ship.
- **In the block editor**: `world.sensed` is the block that brings knowledge in, with "Works from" as its one setting. In the preview, candidates the ship does not know of are listed greyed with the reason ("not scanned by this ship or on the charts"), so the author sees both what it chose and what it could not see.
- **In "Why?"**: "went to Pallas, not the richer Hygiea: Hygiea is not on its charts".

**Scans become knowledge by the ordinary route.** A survey stop grants the ship's own audience the surveyed view of that place (the `grant` command exists). Until it files, only the ship knows.

**Filing is not publishing** (Alex, 9 Dec: "that does not mean it is public knowledge"). Filing at a port is one more command at a dock stop, and it passes the survey to the ship's owner, and to whoever it is filed with if the ship role names one (a port authority, a buyer). It never reaches the charts by default. A survey becomes public knowledge only by a separate, deliberate step: the owner publishes it, someone sells or leaks it, or the GM puts it on the charts. Each is an ordinary grant with a date and a cause, so "who knew about the rock, and since when" always has an answer.

Honest gaps: a scene is built for one audience today, so "best view across a list" is new kernel work. A ship's sensors filling its own audience as it flies is the sensors work in the thread "Give ships one design record" (SN1) and the held crew-roles design; this design only needs the survey stop to do it.

### 4.12 Agreed with the permission thread (8 Dec 14:18, after PR 1052 merged)

- A program's command goes through the same kernel door as anyone's. Its caller is the program's seat, narrowed by `acts_for: <construct address>`. A command whose subject is not that construct falls back to the seat's ordinary judgement. `fly` is one op-table row with needs = seat.
- A program's command is logged with `by: program:<seat>`. Replay applies it as recorded and never re-ticks the program. A look-ahead branch does tick, because it is new time.
- Seeing takes a short ordered list, `sees_as: [ship:<id>, charts, owner...]`, best view wins. "Works from" (4.11) sets that list, so there is one visibility path. "Everything" is the GM audience, marked. The charts are the table's player audience unless a campaign names another.

### 4.13 Shapes found while building RO1 (agreed with the builder, 9 Dec 12:53)

- Kept values have no record shape, so `orders` is a family of kept kinds, each with its own history: `orders.ship_role`, `orders.stops`, `orders.repeat`, `orders.horizon`, `orders.drive`, `orders.max_leg_days`, `orders.avoid`, `orders.home`, and `orders.stops_made` (the stop cursor and the slack draw's counter).
- The owner link is a kept `ship.owner`, a ref to an actor, at a disclosure tier like any kept value.
- `ship.discipline` moves to `base-manifest`. Kept writers gain one general rule: a writer ending `.*` matches by prefix at a dot.
- `fly` may take ship numbers from the GM. For a program or a player seat the kernel works the ship out from the construct, never from the caller.

## 5. Rules this design keeps

- One general mechanism: a plain loop and a pirate differ only in program data.
- One flight door, one planner, one judge.
- Players never hand-pilot.
- Tags are labels. No program reads a number from a tag (the TG9 check stays). No tag reaches the course.
- Deterministic: order is time then address, chance is keyed, no wall clock.
- Nothing depends on being on screen.
- Suggest, never refuse: a no says why and offers the fix.

## 6. Packages

Each is one PR an Opus builder can take. Design docs ride with RO1.

| Id | Package | Needs | Size | Golden |
|---|---|---|---|---|
| **RO1** | `fly` (plan, judge, commit through the one door; holds with `hold_days`); `orders` kept kind and stop cursor; tardiness draw; discipline default chain with the owner link; `fly` as a judged command for seats. Gate: `fly` equals plan plus `commit_flight`, seen red | agree shapes with the flights thread, the drive API thread and the permission thread | about 1.5 days | area `flying` |
| **RO2** | Wakes: `program.wake_s`, due programs run when the campaign's now moves, tick budget, scoped and shared sensing, limit 256; the `fly` act and `{orders.next}`; program `route` in `base-ship-roles`; three-ways check seen red; bench row for 100 and 200 ships | RO1; tell the time pipeline thread | about 1.5 days | area `kernel`; core line 1 only if op lists are not masked |
| **RO3** | Orders on the ship card: show, edit, end, the three states; "what is due" feed | RO1 shapes (can start beside RO2) | about 1 day | none; screenshots desktop and phone |
| **RO4a** | Ship roles on blocks (4.8): a program compiles to one box per wake; block faces `engine.trip`, `world.sensed`, `ship.visited`; the compact states table expands to blocks; gate that a program in compact form and the same as blocks give the same record head, seen red; "Why?" trace on a decision | RO2; agree with the block editing thread (BE) | about 2 days | area `kernel` |
| **RO4k** | What a ship knows (4.11): `ship:<id>` audience, "Works from" setting, best view across a list of audiences, `world.sensed` reading it, a survey stop granting the ship's own view, "as this ship sees it" | RO4a; tell the permission thread and the sensors thread | about 1.5 days | area `kernel` |
| **RO4w** | Ship functions (4.10): `does.extract`, `does.process`, `does.hold` on parts; recipes as pack data; blocks `work.extract_rate`, `work.process`, `work.time_to_fill`; work at a stop writing `extracted`, `stock` and the hold, conserved (gate against the CM4 conservation check); capability gating a pick | RO4a; agree `does` shapes with the Yard formats thread and ship sums | about 2 days | area `kernel`, `flying` |
| **RO4b** | The `depot.*` tags; the score box "worth going to"; the other wake causes of 4.9; ship roles `miner` and `explorer`, written as blocks from the start | RO4k, RO4w | about 1.5 days | area `kernel`, `flying` |
| **RO4c** | Ship roles in the block editor: a ship role opens, edits and saves through the BE2 screen and change sets; copy a shipped ship role to `local.`; the look-ahead preview on a real ship | RO4a, BE2 (not built) | about 1 day on top of BE2 | none; screenshots |
| **RO5** | Reactive: watcher wakes, intercept leg, `escort`, chasing `patrol`, `pirate`, engagement fixture run for a year | RO4b; intercept check first | 3 days or more | to be said in its own short note |
| **RO6** | Long jumps: measure a few cycles and scale; service life (record design 6.2) | RO2 | about 2 days | fudge register row |

Order: RO1, RO2 (with RO3 beside), then RO4a, then RO4k and RO4w side by side, then RO4b. RO2's `route` program has one state and no decision, so it is valid in both forms and does not wait for RO4a. No ship role with a real decision is written before RO4a, so none is ever written the old way. After RO2 the Expanse pack has moving patrols and haulers. RO5 and RO6 when there is room.

Mapping to the old ids: TV8 is RO1, RO2 and the wake part of RO5. TV9 is the `base-ship-roles` pack across RO2, RO4b and RO5. J6 part 2 is RO1, RO2, the decide box in RO4a, and RO5.

## 7. What this changes in other documents

- Expanse pack plan section 6: Option B (`beat` piece) is withdrawn. The pack writes `orders` with ship role `route` on each ship in its campaign file. Its tardiness table becomes discipline on each faction object.
- Flight design section 11: TV8 and TV9 rows point here. Their "needs" column drops TP6, CM3, CM5 and CM6 for single ships (section 9 below).
- Record design section 6: "Travel through NAV" in J6 part 2 is the `fly` act. `plan_route` as an intent is not built; `fly` replaces it.
- Tags design section 5.3: the `owner/*` row gains the owner link as the source of the default.

## 8. Questions for Alex (all answered 9 Dec: 1 to 8 yes, 9 yes with a correction)

1. **One number for punctuality.** Keep the stored value as `ship.discipline` (already in packs and written by the V3 importer) and show it as your tardiness words on the card. Recommended: yes.
2. **Reactive ship roles later.** Ship fixed-circuit patrols, haulers, miners and explorers first. Pirates and patrols that chase come as RO5. Recommended: yes.
3. **A ship acts only on what its owner knows.** A miner cannot head for ore nobody has surveyed for its owner. A pack fleet starts by knowing its home system. Recommended: yes, it is what makes them foolable and it is already how programs sense.
4. **Drop-off by tag.** A small `depot.*` tag group now; real demand from the economy pack in 4.1. Recommended: yes.
5. **Long jumps.** Until RO6, a jump of years runs every ship exactly with progress shown, instead of estimating. Recommended: yes.

6. **Ship roles on blocks before any ship role that decides.** Patrols and haulers fly first on the simple form (RO2). The blocks join (RO4a) lands before miners and explorers are written. Recommended: yes.

7. **Three ship functions on parts** (extract, process, hold), with recipes as pack data and mass always conserved. Recommended: yes.
8. **"Works from" defaults to charts plus the ship's own scans**, where the charts are what the players know. Recommended: yes.
9. **A ship that surveys keeps the result to itself until it files it at a port.** Recommended: yes, because it makes "the scout that never came back" and "the company that knows more than you" fall out for free. **Alex, 9 Dec: yes, and filing "does not mean it is public knowledge".** Filing goes to the owner and whoever it is filed with; the charts change only by a separate step (4.11).

## 9. Why the old dependencies fall away

- **TP6 (`happenings`).** The wake list is one kept value per program, read by the kernel when now moves. When TP6 is built it lists those wakes as marks. Nothing waits on it.
- **CM3, CM5, CM6.** These are for compound ships (propellant across mounts, staging, compounds travelling). A single ship flies through `commit_flight` today with its tanks kept. A compound flying by ship role comes when CM6 does, through the same `fly`.

## 10. Not in this design

- Ships meeting by chance in deep space (flight design question 4, already decided no for 4.0).
- Prices and trade by margin (4.1).
- Hand-flown combat, out of scope everywhere.
- A player's screen for watching another ship's orders (flight design 9.4, still proposed).
- Fleets as one actor. A faction program that hands orders to ships is the same language one level up and needs nothing here to change.
