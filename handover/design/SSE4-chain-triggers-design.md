# SSE4: what starts a physics chain (track CT)

Status: ACCEPTED in outline. Alex, 23 Dec 2026 21:16 UTC, to six questions: "Yes to all now. Maybe also have an
open. When one or more values pass a threshold (Boolean logic) eg mass > x kg and atmosphere oxygen level < 25% then
trigger flow that may update data driving the simulation. And it recalcs dynamically". Sections 1 to 5 are his yes.
Section 6 (the threshold start) is his ask, shaped here; its three open choices are in section 9.

The builder copies this file to `handover/design/SSE4-chain-triggers-design.md` in the first code PR. No
documents-only PR.

## 1. What was found (main c3f3cad, 23 Dec)

- 13 flows in the base packs. A flow's `hook` is a publishing label (one publisher per hook and kind, `sse-pack`).
  It starts nothing. Only `sse-light/src/emit.rs` finds its flow by hook.
- Started by the screen: star-main-sequence, planet-bulk, orbit-basics, planet-climate (`deriveScene`, from
  `packages/shell/src/documents/derivations.base.json`); body-shape and body-tidal-shape
  (`packages/renderer/src/true-shape.ts`).
- Started by the kernel: planet-heat (`sse-formation/src/pipeline.rs`), body-emission (the light model),
  star-main-sequence, planet-climate and planet-bulk (`sse-place/src/model.rs`).
- Run by nothing as flows: world-climate (a mirror of `climate::orbit`, held bit for bit by
  `world_climate_flow_is_the_kernel`), body-magnetism, moon-tides, planetesimal-water, ship-tank-wall (the kernel
  runs their blocks one by one).
- The flow editor shows id, version and pack. No start, no last run, no Run.
- A user's flow cannot be attached: `ChangeItem::Attach` is refused in `block_maker.rs` ("not built yet (BE5)").

## 2. One list of start points

A **start point** is a named place where the kernel or the screen runs flows. One table in the kernel, each row:
id, plain words, the kind of thing it runs for, and what the flow is given there.

| Id | Words on screen | Runs for | Real caller today |
|---|---|---|---|
| `system.formed` | When a system is formed | each solid world | formation pipeline |
| `world.placed` | When a world is placed | each star and planet | place model |
| `world.resolved` | When a world's facts are worked out | each body | resolve (new: this is where attached flows run, block editing design 5.2) |
| `light.asked` | When a world's light is asked for | each body | light model |
| `page.built` | Each time a system's page is built | each star and planet | `deriveScene` |
| `picture.drawn` | When True draws this world | each drawn body | `true-shape.ts` |
| `asked` | Runs only here | the world on the bench | flow editor |

The list is closed and owned by the kernel. A new row is added only with its caller, in the same PR.

## 3. The flow says where it starts

- `FlowDoc` gains `starts: [<start point id>, ...]`. Absent means `asked`.
- The base flows declare theirs. The four unwired flows and world-climate declare none and so read "Runs only here".
  world-climate also says "The kernel runs these same steps directly".
- A test, absolute: for every shipped flow and every declared start point, the named caller really runs that flow
  (the caller registers the flows it ran in a test build); and every flow a caller runs declares that point. Seen
  red with one declaration removed and with one wrong.
- Callers stop naming flows by id where they can and ask the stack for "the flows that start at X". That is the one
  mechanism shipped and user flows share. `derivations.base.json`'s flow names become start declarations plus the
  bindings it already holds.
- Cost: the field is pack data, so the base packs' content hash moves and the stack hash lines of the core golden
  move once. Numbers do not move. One core golden slot.

## 4. On the screen

In the flow editor's header, beside "v1 · from base-physics":

- A **Starts when** tag with the words from the table. Several points: several tags. Said once in the header, never
  on each node (the say-it-once rule).
- **Last ran** for the bench world: when (campaign date), time taken, and "kept until" once kept results carry
  their timeframe relevance. Until then it shows date and time taken only. Never an invented figure.
- **Run now for this world**: runs the flow fresh through `derive` with the kept result bypassed, shows values and
  the time taken. It changes nothing. Any seat that can open the screen.
- **Redo this world** (second step, GM, Edit desk): drops that world's kept results in the kernel store and the
  screen stores so the engines work it out again. Shows the wait lines. One confirm, since Sol's first tiles are
  tens of seconds.
- On a user's own flow (`local.*`) in Edit, the Starts when tag is a pick list of the table's rows, saved as an
  `attach` item of the change set.

## 5. A user's flow on an existing start point (BE5's attach, built here)

- `attach` items are accepted: {flow, starts, kind of thing}. At that start point the flow runs for each thing of
  the kind, after the kernel's own flows there, in id order.
- It may read any fact of the thing. Its published values join the thing's facts and show on its card under "From
  your physics", marked with the flow.
- First rule kept: an attached flow publishes only new kinds. Replacing a kind the kernel works out stays "Change
  this block". Section 6 is the one stated exception.
- The physics wall (TG2) stays: no tags, kept values or holdings.
- Reach is honest: a start point the preview world never reaches says "Does not start for this world".

## 6. The open start: when values pass a threshold

Alex's ask. It fits one of his own rules: "a process runs where the physical state makes it matter, never by class
name". A condition on facts is that rule made editable.

### 6.1 Shape

- One more start point kind, `when`: a condition plus a flow. The condition is the existing boolean language
  (`sse_sift::predicate::Predicate`: all, any, not, has, range, is, compare, with margins for hysteresis). The same
  one story rules use, so there is one condition editor and one evaluator. Nothing new to learn or to keep.
- Example: `all: [range mass min x, range atmosphere.o2_fraction max 0.25]` starts `local.rust-the-surface`.
- It is physics, not a story rule: it reads facts only, never tags or the record, and it needs no GM approval gate.
  Story rules (`sse-trigger`) stay as they are for "when X, do Y" in play.

### 6.2 Updating data that drives the simulation

- A `when` flow may publish a kind the kernel already has. This is the exception to section 5's first rule, and it
  is safe because of three things:
  1. **One writer.** For a thing and a kind, at most one flow may write. A second is refused at adopt, naming both
     (the rule the stack already has for hook and kind).
  2. **Marked.** The fact shows "Set by your chain <name>, because <condition in words>" and its "why?" opens the
     flow. Withdrawing the change set returns the kernel's own value, bit for bit.
  3. **It enters as a given.** The value is given to the engines exactly as an authored edit is (the edits-reach
     path), so everything downstream follows by the mechanism already built. No second ripple path.

### 6.3 When the condition is checked

- At `world.resolved`: each time a world's facts are worked out for a date, after the kernel's own facts and
  attached flows. Conditions are evaluated in id order.
- It is checked at the dates the kernel works a world out, not continuously. Time here is a calculated epoch and a
  roll forward, so a threshold is noticed at the next worked-out date. The world's history can then be asked "when
  did this first hold?" by the bisection the timeline already uses for events (a follow-up, not the first build).
- Loops: a flow's write can trip another condition. Passes repeat until nothing changes, at most 8 (the story
  gate's limit). At the limit it stops, keeps the last settled values and reports the chain of flows by name. Margins
  stop a value sitting on a threshold from flapping.
- Deterministic: order is by id, passes are counted, nothing reads a clock.

### 6.4 "It recalcs dynamically"

- True, by the path edits already use: the changed value is part of that world's state, kept results keyed on it
  stop matching, and the world's climate, surface and pictures are worked out again when next asked.
- Honest cost: only the worlds whose condition holds are redone, but each redo is a full one for whatever depends
  on the changed value. A changed oxygen level redoes air and sky quickly; a changed mass redoes nearly everything
  (ground tiles are tens of seconds). The screen shows the wait lines; Play is never blocked (stand-in first).
- Narrow redo (only what read the value) is BE7 and makes this cheap later. Not needed to ship.
- A condition that holds for many worlds at once costs one flow run per world at resolve. Flows are cheap (about 0.2
  microseconds a block through the door). The cost is the redo, not the check.

### 6.5 Class and tags in a user's condition (Alex, 23 Dec 22:09)

Alex: "The never as a class name was a principle established to stop logic hanging off it for everything, but it
makes sense for users and mods to be able to trigger off these things, so can be relaxed for the users. We just
didn't want to use it internally as a shortcut."

- A condition written by a user or a mod (`local.*` and any pack that is not a base pack) may read a thing's class
  and its tags, beside its facts: "is a gas giant", "has tag tidally-locked". The condition editor offers class and
  tags in the same pick list as facts. `Predicate` already has `is` and `has`; class and tags are offered to it as
  fields.
- Base packs (`sse.*`) may not. A stack check refuses a base pack's `when` that names class or a tag, in words. This
  is the internal shortcut the rule exists to stop.
- The physics wall (TG2) is unchanged for what is inside a flow: no node reads tags, kept values or holdings. The
  start condition is the one marked place where a label may decide that a user's physics runs. The header shows it
  in words, so it is never hidden.
- Class and tags are worked out from the physics before conditions are checked. If a chain's write changes a
  world's class, the next pass sees the new class; the 8 pass limit covers a loop.
- Story tags a GM puts on a thing by hand count too. That lets a GM switch a chain on for chosen worlds by tagging
  them, which is the simplest "kick start" of all.

### 6.6 True or false states as conditions: "is tidally locked" (Alex, 23 Dec 22:10)

Alex: "Is tidally locked true is a good start condition as well as combined with others".

- Yes, and it is physics, not a label: the kernel works locking out from the locking time against the world's age.
  So shipped chains may use it as well as users.
- Today it exists only as flags inside engines (`locked` in the surface record, `star_locked` in the climate's
  conditions) and is not a named fact a condition can read. CT3 publishes it as a fact of the world, with what it is
  locked to (its star or its host), through the fact name registry. One writing: the engines keep their flag and
  the fact is read from the same source.
- General rule from this: every true or false state the kernel already works out and an engine branches on becomes
  a named fact as it is found (locked, has a surface, has a magnetic field, has liquid on the surface, solid). The
  condition editor lists them first, since they are what people will reach for, and they combine with thresholds by
  the same all, any, not.

## 6A. Shipped chains on the same mechanism (Alex, 23 Dec 21:40)

Alex: "Can any of the existing physics chains be trigger d using this new mechanism. We should enable it if true as
it lets users adjust triggering. A useful and valuable tool". Yes. Every shipped chain already has a start and a
condition; today both are written in code where nobody can see or change them.

| Chain | Condition hidden in code today | Where |
|---|---|---|
| planet-heat | only solid worlds | `sse-formation/src/pipeline.rs` |
| body-tidal-shape | only a moon locked to its host | `renderer/src/true-shape.ts` |
| body-shape | mass, radius, spin and inertia all known and above zero | `renderer/src/true-shape.ts` |
| planet-climate (surface temperature) | not on a gas giant, by class tag | `derivations.base.json` `except_tags` |
| body-emission (radio outputs) | magnetic moment above zero and lit by a star | `sse-light/src/emit.rs` |

Rule: **a shipped chain's `starts` carries its start point and its `when` condition as pack data, in the same
boolean language, and the caller asks instead of deciding.** So:

- The header reads, for example, "Starts when a system is formed, for worlds that are solid". The condition is shown
  in words and opens in the same condition editor as a user's own.
- In Edit a GM may change a shipped chain's condition or move it to another start point. It is a `set` item of the
  change set: previewed ("Stops for 2 worlds, starts for 1"), marked "Changed, shipped was...", one Undo. This is
  the "Shipped | Yours" switch applied to triggering.
- Moving is limited honestly: a start point gives certain facts, so the pick list offers only points that can feed
  every input of the chain and greys the rest with the missing input named.
- When a shipped chain's condition is false for a world, its values are absent there. Each caller already copes
  with that (they return "none" today); the test in section 3 adds a case per caller with the condition forced false.
- The class tag on planet-climate must become a physical condition (the world has a surface whose temperature can
  be read), because shipped chains never start by class name (6.5: that is relaxed for users and mods only). It may change which edge
  worlds show a surface temperature on the page; the builder lists any that change in the package log.
- The five chains nothing runs can be given a start point at once (`world.resolved`) and will run and show their
  values. Until CT4 wires them, the kernel's own block calls still give the numbers that drive the simulation, and
  the header says so: "Shown only; the kernel works this out directly."
- world-climate's real start is inside the climate engine. Its condition becomes adjustable when the engine's
  boundary is declared (block editing design 5.5), not in this track.

Cost: the conditions are small moves from code to data and ride in CT1's one core golden slot (pack hash lines). No
number moves except any edge world found under the planet-climate bullet.

Orac's coloured white dwarf test needs nothing more: it is a user chain attached at `world.resolved` with a `when`
condition (section 6), publishing a new colour fact.

## 7. What it does not do

- No user code. Conditions are data in the closed boolean language; flows are blocks.
- No hidden effect: every value a flow sets is marked on the fact and listed in the change set's preview ("Starts
  for 3 worlds in this system; sets oxygen on 1").
- Players never get this; it is the GM's physics, saved in the campaign's change set and carried by its pack.

## 8. Order of building

| Package | What | Golden |
|---|---|---|
| **CT1** | Start point table; `starts` on flows with their `when` condition (6A: the five hidden conditions moved from code to pack data, read-only on screen); base flows declared; the both-ways test seen red; header tags, Last ran, Run now | core hash lines once (pack data) |
| **CT3b** | With CT3: a GM changes a shipped chain's condition or start point as a `set` item (6A); pick list limited by inputs; preview counts | area |
| **CT2** | Callers ask the stack for flows by start point; `attach` accepted (BE5's attached flows); "From your physics" on cards; pick list on `local.*` flows | area |
| **CT3** | `when` conditions at `world.resolved`: evaluator reuse, one-writer check, marks, pass limit, preview counts | area; core only if a base pack ships one (none planned) |
| **CT4** | Redo this world; wiring the four unwired flows so the kernel runs them as flows | none, then core one at a time |

CT1 and CT2 can share one PR if the core slot allows (fewer PRs). CT3 is its own PR. Tests for each: red first, one
absolute assertion. Acceptance, absolute: Alex's example adopted on a system with one world that meets it and one that
does not; the first world's fact is marked and its climate follows; the second is the same to the last bit; withdraw
returns the first, bit for bit; a two-flow loop stops at 8 passes and names both.

## 9. Three choices in the threshold start, built to the recommendation unless Alex says otherwise

1. A `when` flow may overwrite a value the kernel works out, with one writer and a visible mark. Recommended: yes
   (it is what he asked for).
2. Checked when a world is worked out, not continuously. Recommended: yes; "when did it first hold?" follows later.
3. Loops stop at 8 passes and name the chain. Recommended: yes.
