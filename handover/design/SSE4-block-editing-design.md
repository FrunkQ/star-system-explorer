# SSE4: editing physics blocks and flows by hand (track BE)

Status: **ACCEPTED by Alex, 8 Dec 2026 01:00 UTC** ("Yes to all recs": all ten questions of section 13 as recommended; cmsg_01GfHXPYo5jriztTyorb19BHR7PfDS4MSuLSRYVMbbT4rP). Design only. Written by the Fable thread "Design editing physics
blocks by hand" for Alex's ask of 7 Dec 15:28 UTC. BE is a code only, never shown in the product. This file is in
project files and enters the repo with the first code that builds it.

Alex's words: "we don't actually have a means of editing block flows and physics blocks and actually being able to
add new blocks by hand. For instance, a physicist may decide to have a lookup table block where they look up data and
inject it into an equation where they've added a factor. By doing that, it should then ripple through our entire
system. Does that make sense? Is that possible?"

Mock-up of the screen (three artboards: desk, the table sheet, phone; numbers and the source are made up): https://claude.ai/artifact/FkvqUo913VR7RhZG87t6n9

Read with: `handover/design/SSE4-equation-block-design.md` (the Equation, accepted 22 Nov),
`handover/design/SSE4-edits-reach-design.md` (track ER, accepted 26 Nov),
`handover/status/equation-blocks-audit-2026-11-29.md` (accepted 29 Nov), `sse4/designs/SSE4-kept-results-design.md`,
`sse4/designs/SSE4-drive-api-design.md`, `sse4/audits/what-locks-in-at-launch-2026-12-07.md`.

What this was checked against: main at `862b0d7b` (7 Dec) and the builder's branch `claude/project-thread-xdlibu`.
Five read reports with file and line for every claim here are in `sse4/audits/block-editing-reads/`:
`blocks-and-flows-today.md`, `ripple-and-caches.md`, `hard-coded-physics.md`, `saving-identity-tests.md`,
`screens-and-style.md`. Where this file says "today", the evidence is there.

---

## 1. The short answer

1. **It makes sense and it is possible.** The parts Alex's example needs are mostly designed and partly built: the
   Equation block with a line to every letter, Model numbers, Look up, boxes, flows, the campaign's own pack on top
   of the stack, a physics hash that every kept result is keyed on, and a check that runs when a stack loads.
2. **Making and checking is close.** The builder thread "Build the physics block creator" has, today, a Table block
   (`sse.model.table`, built to this design's shape), a command that checks a drafted block and a command that edits
   a flow. Alex's own example runs end to end in its test: a table feeds an Equation with an added factor, the pack
   loads, and the shown value moves.
3. **The ripple is where it does not hold today, and the reason is one thing.** The kernel's own working (resolve,
   climate, formation, light, weather) never reads a pack's flow. It calls single blocks by id, with numbers in a
   fixed order, from a block library that is compiled into the app. So today:
   - a changed **number** (a block setting, a data sheet row) does ripple, through 241 of the 342 formula blocks;
   - a changed **formula**, a new block or a rewired flow changes the workings shown under "why?" and nothing the
     kernel computes from them;
   - most of the ten relations a physicist would try first (section 9.3) are not what the app actually runs for a
     world. Equilibrium temperature is written seven times in Rust beside its block.
4. **The fix is already ruled, and is one mechanism.** ER3, accepted on 26 and 29 Nov and never built: the block
   library loads from the stack, a block's working can be replaced while its inputs and outputs stay fixed, and
   callers pass facts by name. This design makes that the centre (section 5) and adds what the earlier designs left
   out: the things a person makes, the change set they are saved as, the checks in words, the preview on a real
   world with an honest "reaches / does not reach yet", undo, sharing, and the screen.
5. **The shape, in one line.** Three ways a change gets in (change a number, change a block's working, add
   something new), one document they are saved as (a change set in the campaign), one door they come out of (the
   physics in force, asked by contract), and one honest report of what moved.
6. **First slice.** The builder's current PR, re-scoped: Table block, drafts as one set, saved, checked through the
   real path, with reach stated. Then ER3 as the next package, with one slot in the core golden queue. Order in
   section 12.

---

## 2. What exists today, counted

| Thing | State on main, 7 Dec |
|---|---|
| Equation block (`sse.math.equation`) | Built. Units worked through the formula, a letter with no declaration refused, an unused input refused, bare numbers only small whole ones, at most 64 operations, examples run at load, compiled at load |
| Model number (`sse.model.number`) | Built: value, unit, range, grade, source. Fitted and assumed ones are listed as the pack's fudges automatically |
| Look up (`sse.reference.lookup`) | Built for data sheet rows. A pack can add or replace rows in eight fixed tables. G and c cannot be edited yet (ER4) |
| A table that interpolates | **Not on main.** Built on the builder's branch today as `sse.model.table` |
| Box (`sse.box/1`) | Built: a block made of blocks, nests 8 deep, cannot contain itself |
| Flow | Built: nodes, lines, published kinds. A cycle is refused. Solve nodes exist; no shipped pack uses one |
| Block library | 342 formula blocks and 18 Rust blocks, compiled into the app. 241 are run by kernel code through the door, 67 are shown while a Rust copy runs, 23 run nowhere |
| A pack replacing a block | Settings only (`provides.blocks`). A new id is refused. No screen writes even the settings |
| A pack replacing a flow | Yes, with `replaces`. But flows are run only by `derive` and `explain` (the "why?" workings). Three pipelines (placement, formation heat, light) run built-in copies of base flows |
| How kernel code calls a block | `sse_physics::run(id, &[numbers])`, by position, 72 call sites in 16 crates. A changed list of inputs would give a wrong number or a crash |
| The campaign's pack | `campaign.physics`, top of the stack, saved whole. It holds whole edited copies of base flows. Orac's other work sits in about nine other `campaign.*` packs |
| Change requests | Draft, trial on a scratch kernel, Adopt, Withdraw. **Not saved**: after a reload the list is gone and (inferred) a new adoption drops the earlier edits |
| Physics hash | Built. Covers the sheet, units, kinds, the stack's flows and boxes, settings and block edits. The kernel's kept-results store keys every result on it |
| What the screen does after a stack change | Bumps one counter. 23 views listen, 20 do not. The Body globe, the True store, finer tiles, giant decks, aurora, sky and ground colours keep what they first drew until a reload |
| Which edit a result rests on (`rests_on`, ER8) | Not built. Always empty |
| An editor | Flow editor: numeric settings of a node only. The builder's branch adds Add block, wiring, Remove and a New block form |

---

## 3. What a person can make

Four things, all blocks, all usable on any flow and inside any box. Each is plain data in a pack; none is code.

| Thing | On screen | What it holds | Required | Checked at once |
|---|---|---|---|---|
| **Equation** | "Equation" | A worded name, a formula, each letter with its worded name, kind and unit, the outputs, a source, a plain sentence, examples | name, formula, units, one example | units through the formula; every letter has a line; no typed constants; 64 operations; examples give their answers |
| **Table** | "Table" | A worded name, one input column (kind, unit, linear or log scale), one or more output columns, the rows, how to read between rows (straight line or step), what to do outside the rows (hold the end value, or carry the end slope on), a grade and a source saying where in the paper | name, units, two rows, one example between rows | input column strictly rising; at most 4096 rows; units; examples |
| **Number** (Model number) | "Number" | A value, unit, allowed range, grade (measured, fitted, derived, assumed), source | value, unit, grade | value inside its own range |
| **Box** | "Box" | Blocks and lines drawn round, with the inputs and outputs it shows outside | a name | its inner blocks' checks; no box inside itself |

Rules that hold for all four:

- **A Table is the sibling of a Number**: a model's own data, not nature's. Nature's constants and materials stay on
  the data sheet and come in by Look up. Fitted and assumed Tables and Numbers go on the pack's fudge list by
  themselves, which is Alex's rule that a published table is a cited, editable fallback in the fudge register.
- **Every letter has a line from a source** (accepted 22 Nov). An Equation holds only its formula. A factor is a
  Number block on a line into it. A table is a Table block on a line into it. Nothing is typed inside.
- **Names say what happens in the world** (accepted 22 Nov). Ids are for the machine.
- **Values outside a range still give an answer**, labelled extrapolated, and the label travels downstream. Never an
  error.
- **Limits are fixed and small** so a stranger's pack is safe and quick: 64 operations an Equation, 4096 rows a
  Table, boxes 8 deep. Section 8.3 adds limits per flow and per pack.
- Later, in the format now but not built first: a second input column on a Table, and a Table chosen by a category
  (the audit's "read by temperature and gas"; `by` is reserved and refused in words today).

What a person does **not** make here: loops, code, anything that reads or writes outside the kernel. An engine with
no single formula (n-body, the Kepler solver, tiles, the formation pipeline) stays fixed Rust; section 5.4 says how
a block still plugs into it.

---

## 4. Three ways a change gets in

Every edit a person or Orac can make is one of these. The screen (section 10) offers them in this order.

### 4.1 Change a number

Set a Number, a Table's rows, a block's setting, or a data sheet row. This is the common case and the one that
already ripples: 241 blocks run through the door with their settings in force.

Gaps to close: no screen writes a block's setting or a Number today (the builder adds the edit kind); formula blocks
follow only G, c, σ and k_B from the sheet, and their built-in model numbers are frozen (ER4 and ER3 close this).

### 4.2 Change a block's working

Replace what a block does while keeping what it is: **same id, same inputs offered, same outputs with the same
kinds and units.** That fixed outside is the block's **contract** (Alex, 29 Nov: some blocks "will be inputs and
outputs to core SSE4, effectively acting as an API").

The replacement is either an edited formula or a **box with the same contract**. The box is the general case, and it
is Alex's example exactly:

```
"How warm a bare world would be"          (contract unchanged: S, A in; T_eq out)
  ┌──────────────────────────────────────────────────────────────┐
  │  S ──────────────────────────────┐                           │
  │  A ──────────────────────────────┤  Equation                 │
  │  [Number] spread of heat  f ─────┤  T = (k f S (1 - A) / σ)^¼ ├── T_eq
  │  [Look up] σ ────────────────────┤                           │
  │  S ── [Table] correction by ─ k ─┘                           │
  │        starlight (Smith 2031, table 2)                       │
  └──────────────────────────────────────────────────────────────┘
```

A new letter can be fed by anything already inside the contract (an input the block has), a Number, a Table or a
Look up, with no change to any caller. That covers "add a factor" and "inject a lookup table".

A new letter that needs a **fact about this world the block was never given** (its metallicity, say) needs callers
to pass facts by name (section 5.2). Until that is built the check says so in words: "This block would now need the
star's metallicity, which nothing passes to it yet."

A replacement records the fingerprint of the working it started from, so a later version of SSE4 that improves the
same block can say "the base moved under your change" (section 8.4).

### 4.3 Add something new

- **A new block** that other blocks of yours use. No limit beyond the checks.
- **A new node on a flow, a new line, a removed node, a newly published kind.** The flow edits the builder has:
  add, remove, line, unline, publish, unpublish, set.
- **A new fact on a kind of thing.** A flow attached to planets, stars, moons or ships whose published values
  become facts of each such thing, shown on its card and usable by other blocks. This is the audit's missing piece
  "a flow's results shown on an object" and what Orac's white dwarf test needs. First rule, so it is safe without
  more machinery: an attached flow may read any fact and publish only **new** kinds. Replacing a kind the kernel
  already works out is 4.2, not this.

---

## 5. One door out: how the change ripples

### 5.1 The rule

**Compiled code asks the physics in force for a block by its contract. It never holds a copy.** The physics in
force is built once when a stack loads (ER1, built) and cannot change during a call. Everything worked out and kept
is keyed on its hash. This is the edits-reach design; what follows is what is still needed to make it true, in the
order that gives the most reach soonest.

### 5.2 What must be built (ER3, in three parts, already ruled)

| Part | What | Reaches |
|---|---|---|
| **a. The library loads from the stack** | The 342 formulas become the base pack's data. `provides.blocks` may carry a replacement working (formula or box) beside settings, and may add a new block id. The library's hash becomes part of the stack's physics hash instead of one fixed value for the whole app | A changed working reaches every place that block runs: 241 blocks today |
| **b. Callers pass facts by name** | `run(id, facts)` where the caller offers what it knows about the subject, by kind. The block takes what its letters name. Position calls remain for the hot loops, resolved to handles once per stack (this is also the audit's speed item 9, "blocks as handles") | A new letter naming a fact the caller has wires itself. One the caller lacks is refused in words |
| **c. Contracts are declared** | Each block the kernel runs has its contract listed in one table: inputs offered, outputs, kinds, units. A replacement that breaks one is refused, naming it | Makes (a) safe, and is the published list of what a pack can really override at 4.0, which the lock-in review asks for |

And two that go with them:

- **Base flows run by compiled code come from the stack**: placement, formation heat and the light model run
  built-in copies today, compiled without Equation, Look up or Number blocks.
- **Attached flows** (4.3): at resolve, after the kernel's own facts, each attached flow runs for each thing of its
  kind and its published values join that thing's facts.

Part (a) moves the base pack's content hash, so the stack and manifest hash lines in the core golden move once.
Numbers do not move. That is one slot in the core golden queue, as the edits-reach design said.

### 5.3 How kept results and the screen know

- **The kernel store needs nothing new for correctness.** Every key includes the physics hash, so after an edit old
  results simply stop matching and age out. Undoing the edit returns to the old keys, and the old results are still
  there. Nothing is "invalidated".
- **Kernel keeps outside the store are the fault.** Formation runs (`Universe.runs`, keyed by address, never
  cleared), solved flights, held look-aheads and five cosmos tables outlive a stack load. Each moves into the store
  or takes the physics hash in its key. This is the unbuilt rest of ER7.
- **The screen is the larger fault.** It has its own picture stores keyed without the physics. The cure is already
  agreed between builders: every answer carries a stamp, the `stack` scope is what a stack load touches, and the
  one screen store (KR2c, thread "Build the one kept-results store") drops or re-keys on it. This design adds no
  second mechanism; it needs KR2c to cover the Body surface cache, the True store, finer tiles, decks, aurora, the
  sky store and ground optics.
- **A test that does not exist yet.** Edit a block setting, read Mars, compare with a fresh kernel on the same
  stack; then the same through the browser. Seen red first. Today's test covers a fact edit only.

### 5.4 Narrow ripple, later: the door records what was read

One whole-universe hash is correct and simple, and it is the first step. Its cost: one edited weather number makes
every world's ground cold again (Sol's first tiles alone are 37 s).

The cure is one mechanism with three uses, and it is ER8's: **the door records which blocks, rows and settings each
piece of work read.**

1. A kept stage's key carries the hash of only what it read, so an edit leaves untouched work warm. This is
   "save the middle work" for physics edits.
2. A figure can say "rests on your change to..." (ER9's mark and the "Physics changed here" list).
3. The reach of an edit is observed, not hand-listed.

Build it once, after ER3. It is not needed for the first slices; section 6 gets an honest reach report a cheaper
way.

### 5.5 Fixed engines

An engine's method stays Rust. Its boundary is declared like a block's contract: facts in, facts out. Blocks plug in
at the boundary. None is declared today. The cheapest first two are the climate's `Conditions` and the surface's
`Body`, which every reader already shares. An engine's face on the flow says: "Built in. Its working is fixed. These
numbers and these blocks feed it."

---

## 6. Checked and explained before it is accepted

### 6.1 The checks

Hard checks stop Adopt. Soft checks say what they found and offer a fix. Suggest, never refuse, wherever the
physics would still be sound.

| Check | Hard or soft | In words, at the fault | Fix offered |
|---|---|---|---|
| Units through a formula | hard | "The left side is a temperature. The right side works out as watts per square metre: `S (1 - A)` is missing a division by σ." | "Add σ from the data sheet" |
| Units across a line | hard | "This line carries kelvin; the block expects degrees Celsius." | "Convert here" (a unit is a definition, so this is exact) |
| A letter with no line | hard | "`k` has no source." | "Give it a Number", "Read it from a Table", "Look it up", "Take it from an input" |
| A typed constant | hard | "5.67e-8 is typed in the formula. That is the Stefan-Boltzmann constant." | "Replace with σ from the data sheet" |
| An input nothing passes | hard | "This block would now need the star's metallicity, which nothing passes to it yet." | "Use a Number for now" |
| Contract broken | hard | "Other parts of SSE4 read T_eq in kelvin from this block. Your version gives no T_eq." | "Keep the output; add yours beside it" |
| A cycle | hard | "A feeds B feeds C feeds A. Nothing can be worked out first." (lists the loop) | "Remove this line", or "Solve it by repeated steps" where a Solve node fits |
| Two blocks publish one kind | hard | "Surface gravity would come from two places." | "Replace the first" (writes the `replaces`) |
| A name already taken, or `sse.` | hard | "That id belongs to SSE4." | a free name |
| Not a number | hard | "For Mercury this gives the logarithm of a negative number." | shows the inputs |
| Over a limit | hard | "71 operations; the limit is 64." | "Split into a box" |
| An example no longer holds | hard for your own examples | "Your example says 0.03; this gives 0.04." | "Update the example" |
| A published check no longer holds | soft, and never silent (6.3) | "The base pack checks that Earth is 255 K here. With your change it is 262 K." | "That is what I mean" |
| Outside a valid range | soft | "Venus's pressure is beyond this table's last row; the end value is held." | "Carry the slope on", "Add rows" |
| No source | soft in your own campaign, hard to share (8.5) | "No source given. It will be listed as assumed." | source fields |
| A name that is only a symbol | soft | "Names are for people: say what happens in the world." | Orac may suggest one |

Today most refusals exist as words in the kernel already (the read report lists each). What is new: showing them at
the fault, with a fix; the contract check; the not-a-number sweep; the range sweep over real worlds.

**The sweep.** A draft is run over the proving worlds and the system in view, not only its examples. That is what
finds "negative temperature on Mercury" and "Venus is off the end of your table" before Adopt.

### 6.2 Before and after on a real world, with reach

The preview answers one question: **what would change for this world, and what would not that you might expect?**

- The draft is loaded on a scratch kernel (this exists: about 0.2 s on the cloud machine, less on a PC). The chosen
  world is resolved on both, and **every fact is compared**, not only the edited flow's. The world is the one you
  came from; any other is a pick away.
- Each value that depends on the edit is marked **Follows** (with before and after) or **Does not reach yet**, with
  the reason in words: "A built-in copy works this out" or "The kernel's own working does not read this flow".
  Until ER8, "depends on" is the flow's own downstream kinds plus the copies ledger; after ER8 it is observed.
- A count for the rest: "Would change 14 values on Mars, 212 across this system. 3 worlds you have kept are among
  them." (Section 7.)
- Pictures: the preview shows numbers first. A before and after picture of the world in view comes with the
  "Shipped | Yours" switch (section 7.4), because it needs both sets of kept results warm, which the hash keying
  gives for free.

Snappy: one flow for one world on each keystroke; the full world read when typing stops; load checks only for what
the draft touches (the kernel already knows which flows use a block). Nothing here waits on tiles.

### 6.3 Tests are never quietly re-based

Today an edited flow's tests are rewritten to their new values before adoption, so they always pass and no longer
check the paper. Rule: an inherited check is never rewritten silently. Each one that stops holding is listed with
before and after, and adopting records "departs from the base pack's check of X" in the change set, on the fudge
list. A person's own examples are theirs to update.

---

## 7. Saved, undone, kept

### 7.1 One draft, one change set

Everything in sections 3 and 4 is drafted in **one document** and adopted as **one set** with one Undo (ND5's "one
job as a set", never built). A set is what Orac drafts and what a person makes on the screen; they are the same
thing.

```json
{ "format": "sse.changes/1",
  "said": "Correct bare-world warmth by starlight (Smith 2031)",
  "by": "gm",
  "items": [
    { "make": "table",    "id": "local.warmth_correction", "…": "…" },
    { "make": "number",   "id": "local.warmth_scale", "value": 1.05, "grade": "assumed" },
    { "fill": "sse.climate.equilibrium_temperature", "from": "<fingerprint of the working it started from>",
      "with": { "box": "…" } },
    { "flow": "sse.base.planet-climate", "edits": [ { "add_node": "…" }, { "wire": "…" } ] },
    { "set": "sse.surface.albedo_default", "value": 0.29 },
    { "departs": { "flow": "sse.base.planet-climate", "test": "earth", "kind": "planet.equilibrium_temperature" },
      "was": 255.0, "now": 262.1, "because": "Smith 2031 corrects for dim starlight" }
  ] }
```

- Flow edits are a **list of edits**, never a whole copy of the flow. A whole copy hides every later improvement to
  that base flow, and on the builder's branch a snapshot silently overrode earlier requests.
- `said` is the words on the list. `by` is gm, orac or a seat (a player's draft becomes "ask the GM", as now).

### 7.2 Where it lives

- **The campaign file holds the ordered list of adopted sets.** This is the record, and it fixes "change requests
  are not saved".
- **One campaign pack** (ruled in this thread, 7 Dec 22:00 UTC, with the settings door thread). The stack sees a
  single pack for the campaign, the GM pack `local.c-<uuid>`, top of the stack; the name `campaign.physics`
  retires. The result of the sets is built into that pack's physics entries whenever the stack loads and is never
  saved a second time. Physics entries enter the pack only through sets. Boxes, tables and sheet rows that Orac
  makes today in separate `campaign.*` packs move into it: one home.
- **Departures** (same ruling). One `departs` item per test and kind. `try_changes` answers with each check that
  would move as a ready-made item. An item applies only if the value under the whole set equals its `now` within
  the test's own tolerance; otherwise the set does not apply and says "the departure you agreed gave X; it now
  gives Y". The new expectation lives only in the built pack; Withdraw restores the base check.
- **Ids.** Everything a person makes is `local.<name>`. `sse.` is SSE4's, `campaign.` is the app's. All three are
  reserved (to the pack contract being frozen by "Build one settings door for packs"). New kinds of fact a person's
  block publishes are `local.<name>` too, declared with their dimension in the pack, and shown on a card under
  "From your physics" with no further work, so a new fact is never invisible.
- **Fact names** follow the registry being built ("Build the fact name registry"): `domain.quantity`, SI, no unit in
  the name. A user kind is declared the same way under its own prefix.

### 7.3 Undo, withdraw, remove

- **Undo** takes off the last set. The pack is rebuilt, the stack loads, the physics hash returns to what it was
  and the old kept results are hit again. It joins the one Undo stack (architecture review row 9).
- **Withdraw** takes off any earlier set. If a later set uses something it made, the screen lists the dependants
  first and offers "withdraw these too" or "keep" (never a bare refusal).
- **"Shipped physics"** withdraws nothing: see 7.4.
- **Removing an installed physics pack** is the same act for a pack: list what depends on it (facts only it
  produced, your blocks that read its blocks), then remove. A fact only that pack produced disappears from cards;
  nothing else changes. This is the clean uninstall Orac's white dwarf test needs.

### 7.4 The "Shipped | Yours" switch

One switch on the place line while the campaign has physics changes: look at anything under shipped physics or
yours. It loads the stack without the campaign pack and back. Because results are keyed on the physics hash, both
sides stay warm, so it is an instant before and after for every screen and picture, not only the preview. It changes
no record. GM only.

### 7.5 What an edit does to things already made

Ruled on 26 Nov: an edit to physics is timeless; everything generated is worked out again, with a preview first;
what a person authored and what players did is never touched. Ruled on 7 Dec (the three-tier promise): held things
(visited, kept, grown, catalogued) never change on their own with a new version; the app asks.

Nobody has said which applies to **the GM's own edit on a held, generated thing** (a visited world, a kept star, a
grown system). Proposal (question 4):

- The GM's own edit is a deliberate act, so it **updates everything generated, held or not**, and the preview is
  the asking: it lists the held things that would change.
- Each listed thing has **"Keep as it was"**, which pins its present values as authored facts. That is the existing
  mechanism (authored facts are never touched), not a new one.
- A thing's **identity never moves** with a physics edit: which stars exist, where, their names and addresses come
  from the collapse draw, not from physics blocks.
- A grown system is the awkward case: its headline facts are stored and its worlds are re-run on read. Until the
  "one body view" work makes that one record, the preview names grown systems separately and recommends "Keep as it
  was" for them.

---

## 8. Determinism, shared play, versions, sharing

### 8.1 Determinism

- A person's Equation, Table or box runs on the same evaluator and `sse_core::math` as a shipped one, in the order
  written. Same bits on every device. A Table's read between rows is fixed arithmetic in a fixed order.
- An edit lives in a pack with a content hash; the stack hash names it; the campaign's record holds the adoption.
  Two tables with the same sets get the same universe. With ER3a the block library joins that hash; today it is a
  fixed value outside it.
- Nothing a person makes can loop, draw at random, or read the clock.

### 8.2 The three-tier promise

| Tier | With a person's physics |
|---|---|
| **Held** | Unchanged by this design. A new SSE4 version never changes held things on its own. The GM's own edit asks through the preview (7.5) |
| **Agreed** | Holds. Every seat loads the same stack; the adoption is in the state hash seats compare; user blocks give the same bits. The fault to fix is the screen stores (5.3), which can show a seat an old picture |
| **Free** | Pictures and detail below the fact floor redraw from the new facts when the screen store learns of the stack change |

The generator epoch ("Give builds and campaigns an identity") is about SSE4's own physics changing. A person's
physics does not raise it. The campaign records the epoch, the build and the physics hash it was last saved under.

### 8.3 Shared play

- Only the GM seat adopts. A player's draft is "ask the GM", as now. Marks and the switch are GM only.
- Adopting with players connected reloads the stack on every seat and makes their worlds redraw. The Adopt button
  says so ("3 players are connected; their worlds will redraw"). It does not refuse.
- **Budgets**, because every seat runs every pack check at join with no limit today: nodes in a flow, flows and
  blocks in a pack, pack size, and a time budget for loading, reported in words when passed. Numbers to be set with
  the settings door thread; the lock-in review already lists "size and step budgets".
- A pack from a stranger stays safe: data walked by the evaluator, bounded, never code.

### 8.4 A campaign with changes meets a newer SSE4

- On open, the sets are applied again to the new base. Each item either applies, or is listed: "The base moved
  under this: SSE4 now works out bare-world warmth differently. Keep yours, or take the new base."
- Today a campaign pack that fails to load on reopen is ignored and the campaign opens on base physics with one
  vague sentence. That becomes a shown list. Never silently drop a person's physics.

### 8.5 Sharing

- **Save as a pack** (ND7 and SP7, accepted, not started): writes the built pack with its own id, `local.` ids
  rewritten to the pack's id throughout, needs worked out, sources and fudge list included. To share or publish,
  every physics block needs a source and at least one example; in your own campaign an unsourced block is allowed
  and listed as assumed.
- A postcard from an edited universe carries the edits (ruled 26 Nov, ER10 not built).

---

## 9. What must be fixed for the ripple to be true

### 9.1 In order

| # | Fix | Why it is needed | Owner today |
|---|---|---|---|
| 1 | Settings door, first package (typed settings at load, base packs as the declared floor, floor in the hash) | Without it the physics hash is not honest and most ops cannot see a pack's settings | "Build one settings door for packs" |
| 2 | ER3: library and base flows from the stack, contracts, facts by name, attached flows | Without it only numbers ripple | **None active.** Proposed: this track's builder, next |
| 3 | Kernel keeps that outlive a stack load: formation runs, solved flights, cosmos tables; a failed adopt on reopen shown | Stale answers after an edit | none (rest of ER7); formation runs belong with "one body view" and the collapse engine |
| 4 | Screen store with the stack stamp (KR2c) over every picture store | The kernel can be right and the globe still wrong | "Build the one kept-results store" |
| 5 | A stack-edit test, kernel and browser, seen red first | "Ripples" is a claim until it is a test | this track |
| 6 | The sweeps as owned packages, not "as touched": 265 sheet reads in 76 files, 43 settings reads in 31 files, 48 Rust defaults | The ledgers moved by four and five sites in eleven days | each area; needs Alex's word to change the "as touched" rule (question 8) |
| 7 | The reach gate as a hard check: 111 of 143 ops have never been run against a changed stack; 16 are known not to follow | Finds side doors nobody counted | kernel |
| 8 | The door records reads (ER8), then marks and the list (ER9) | Says where an edit reached; gives narrow keys | none |
| 9 | Screen physics onto baked tables or kernel asks | The renderer and interface hold laws of their own | each renderer thread |
| 10 | One body view | A grown world is answered from its run alone and ignores hand edits | architecture review row 4 |

Named faults from the reviews, as they stand today: "weather ignores the stack" is half fixed (blocks and sheet
follow, settings do not); "settings rebuilt per ask" is fixed for weather, still true for cosmos and nav; "blocks
looked up by name per call" is still true and is cured by handles in ER3b; an Equation used inside a flow re-parses
its formula on every call; a bad formula file crashes instead of refusing.

Items 1 to 5 make the sentence true for the worlds a GM is looking at. Items 6 to 10 make it true of everything.

### 9.2 Where physics is still outside blocks

Full list with file and line: `sse4/audits/block-editing-reads/hard-coded-physics.md`. In short:

| Where | What is hard-coded | Bin |
|---|---|---|
| 67 blocks with a Rust copy (94 pairs): all of stellar activity, air (Rayleigh), composition, convection, dynamo, magnetic shielding; pair and nova physics; 13 in the surface | The block is shown; the copy runs | convert to a call through the door |
| A block that runs, written again elsewhere: Roche lobe (4 writings), Hill radius, escape speed (5), scale height (5) | Second writings the copies ledger cannot see | one call |
| Rust that names no block: a world's temperature (7 writings, `278.6` typed three times), a flat 30 K greenhouse, locking time and tidal heating in the surface, rocky radius and envelope loss in formation, three different mass-luminosity laws | One-formula physics nobody can see or edit; about 56 short cited functions as a floor | must become blocks |
| Fits typed in code: Hurley and Tout stellar coefficients, Sheth-Tormen, Kroupa, crater and river fits, 20 violent-phase constants, white dwarf tables | Published numbers | Tables in a pack, cited, on the fudge list |
| Fixed engines: n-body, Kepler, Mie, tiles, plates, formation pipeline, energy balance solve, stirred clouds | Method | stay Rust; declare the boundary (5.5) |
| Settings read from a shipped pack instead of the stack: 43 sites, 26 in the kernel crate; 48 Rust `Default` settings no pack holds | A pack's number changes nothing | settings door |
| The sheet as compiled constants: 265 reads in 76 files; G and c cannot be edited | Does not follow a sheet edit | ER4, then the sweep |
| TypeScript: about 15 galaxy light constants, limb darkening, a typed hydrogen mass, Planck, three Kepler solvers, heat-shield temperature, starlight at a place three times; 88 files read the shipped sheet copy; one baked table exists | Laws and numbers on the screen side | baked tables or kernel asks |
| Two real constants the typed-constants check misses (the Sun's radius and the Chandrasekhar mass in the nebula crate, a hydrogen mass in the star renderer) | | fix; widen the check |

Rough size: about 2,930 maths calls outside the block crates, about 1,400 without geometry.

### 9.3 The ten places a physicist will try first

Would an edit to the block show on a real world today? Equilibrium temperature: no. Greenhouse: no. Scale height:
no. Star luminosity from mass: no. Planet radius from mass: no. Tides: partly. Escape and loss: partly. Roche lobe,
Hill radius, period: partly. Albedo: a setting only. Habitable zone: a setting only, and it does follow.
**None is a plain yes.**

So ER3 alone is not enough for the demonstration Alex described. These ten need converting on purpose (question 8),
starting with a world's temperature, where one block would replace seven writings. That is "fix the cause".

---

## 10. The screen

It is the existing Physics screen and its flow drawing, grown. No new tab. Reached as now from "why?" on any figure
("Open the flow") and from Workshop; a new entry on the "why?" popup, **Change this**, for the GM.

**Simple first: three actions, one press each, on a selected block.**

1. **Change a number.** The block's numbers are underlined figures on its face. Press, type, done.
2. **Add a factor.** Adds a letter to the formula, multiplied in, fed by a new Number set to 1 so nothing changes
   until you say what it is. Asks for its name, unit, grade and source.
3. **Feed from a table.** Pick a letter; its line is replaced by a Table read by an input the block already has.
   Paste rows from a spreadsheet; give units and the source. A small plot shows the rows, the read between them,
   and the held or extended ends.

Alex's example is action 3 then action 2.

**The Draft card** (right, where Change requests is now) is the one place a draft lives:

- "What you have changed", each line in words, each removable.
- "Before it can be adopted": hard problems, each also shown at its fault on the drawing with its fix as a button.
- "On Mars" (a pick): Before, With it, Change, and **Follows** or **Does not reach yet** with the reason.
- "Would change 14 values on Mars, 212 in this system. 3 kept worlds: see them."
- Checks that no longer hold, each with "That is what I mean".
- **Adopt** (the one solid button), **Discard**. Below: adopted sets, newest first, each with Undo or Withdraw.

**Rare things, in the block's menu** (right press, long press on a phone): edit the formula as text; new Equation,
Table, Number or box from nothing; draw or remove a line (press an output, then an input); remove a block; publish a
kind; attach the flow to a kind of thing; make a box of the selection; Solve; save as a pack; ask Orac.

**Drawing.** As today: boxes in columns, curved lines. Added: the formula typeset on an Equation's face, a small
plot on a Table's face, the value on a Number's face; sources drawn as smaller blocks so a flow still reads top to
bottom by its names; a block whose working is yours carries the authored mark; an engine is drawn as one fixed
block with its boundary.

**Words.** block, flow, line, Equation, Table, Number, Look up, box, the data sheet, the campaign pack, draft,
Adopt, Withdraw, in force, shipped. The screen says "wire" today and Alex says "line"; this design uses "line".
"Adopt", never "Accept".

**Style.** The chart room theme as it is: square corners, serif names, mono values, underlined figures for editable
values, one solid button. The theme has no pass or fail colour; states are said in words and stamps, as now.

**Phone.** One column. The flow is a list of block names read top to bottom, lines shown as "from" and "to" under
each. The three actions and the Draft card work as sheets from the foot. Free drawing of lines is a desk task.

**Against the builder's current form** (17 points in the screens report): it shows about 25 fields at once, asks
for engine ids as free text, shows problems away from the fault, cannot remove a line, and makes only an Equation.
It is the right "rare path" once it picks kinds and units from lists and opens beside what was pressed.

---

## 11. Orac and the driving API

Orac uses exactly what the screen uses, with no code of its own:

| Command | Reads or writes | What it does |
|---|---|---|
| `check_block` | reads | One drafted block, checked as a load would. Built on the branch |
| `edit_flow` | reads | Edits to a flow, answered with the edited flow, problems, changes in words. Built on the branch |
| `try_changes` | reads | A whole set against a chosen world: every check, before and after through the real path, reach, what would move. New; the other two are its fine grain |
| adopt, withdraw | writes, GM only | The existing logged stack adoption, taking a set |

These are the driving API's `draft_block` and `wire_flow` under the names the builder used; settle the names when
the command table's renames go through. Orac drafts a set; the GM adopts it once. "Accept" in Orac's panel today
means two different things for physics and for boxes; it becomes one: file a draft.

Orac's white dwarf test stays unblocked and gets closer: it needs the Table block (here), a Table chosen by a
category (reserved), attached flows (4.3), and two general blocks this design does not cover and leaves with their
owners: a star's history at a date, and a draw from the universe's seed.

---

## 12. Order of building

| Package | What | Needs | Golden |
|---|---|---|---|
| **BE1** (the builder's open PR, re-scoped) | Table block; `check_block`, `edit_flow`, `try_changes`; one set, saved in the campaign; `local.` ids; one home for boxes; inherited checks never re-based silently; preview through the real path with reach | nothing | area only |
| **BE2** | The screen of section 10: three actions, Draft card, problems at the fault | BE1; Alex's view of the mock-up | none |
| **BE3** | ER3a and ER3c: library from the stack, replacement workings, contracts table, library in the physics hash | BE1; one core golden slot | core hash lines move once |
| **BE4** | Stack-edit test seen red; kernel keeps outside the store; failed adopt on reopen shown | BE3; with the kept-results thread for the screen store | none |
| **BE5** | ER3b facts by name and block handles; base flows from the stack for placement, formation heat and light; attached flows and "From your physics" on cards | BE3 | area |
| **BE6** | A world's temperature as one block run everywhere, then the rest of the ten in 9.3 | BE3; each area's thread | core, one at a time |
| **BE7** | The door records reads: marks, "Physics changed here", observed reach, narrow keys | BE3, ER4 | none |
| **BE8** | Save as a pack; the "Shipped \| Yours" switch; budgets | BE1; settings door thread | none |

BE1 and BE2 are useful at once but must say plainly, on the Draft card, what does not reach yet. BE3 is the package
that makes Alex's sentence true for changed workings. BE6 is what makes it true for the relations people will try.

Acceptance for the track, absolute and not a ratio: with Alex's example adopted (a Table and a factor on bare-world
warmth), Mars's shown temperature, its climate, its picture's ice line and its "why?" all rest on the new value;
a world that depends on none of it is the same to the last bit; Undo returns every one of them, bit for bit.

---

## 13. Questions for Alex: all answered yes, 8 Dec

Alex, 8 Dec 01:00 UTC: "Yes to all recs". Each recommendation below stands as the ruling.

1. **The shape**: three ways in (a number, a block's working, something new), one change set saved in the campaign,
   one door out, honest reach in the preview? Recommended: yes.
2. **Ship the editor before the ripple is whole?** BE1 and BE2 would let a GM make blocks and see workings change,
   with "Does not reach yet" shown wherever the kernel still ignores it. Recommended: yes, in Workshop, GM only,
   because it says so plainly and it is how we find the gaps. The alternative is to hold the screen until BE3.
3. **Give ER3 an owner and a core golden slot now?** It was accepted on 26 and 29 Nov and nobody is building it.
   Recommended: yes, the block creator's builder carries on into BE3 after BE1.
4. **Your own physics edit and held things**: it updates everything generated, including worlds you have visited,
   kept or grown; the preview lists those and each has "Keep as it was" (pins today's values as authored)?
   Recommended: yes. A thing's existence, place and name never move.
5. **A source**: required to share or publish, optional in your own campaign (listed as "assumed, no source")?
   Recommended: yes. Suggest, never refuse.
6. **A base pack's check that your change breaks**: listed, and adopting records it as a departure on the fudge
   list; never rewritten silently? Recommended: yes.
7. **New facts from your blocks** appear by themselves on a world's card under "From your physics"? Recommended:
   yes.
8. **Convert the ten headline relations on purpose**, as owned packages starting with a world's temperature, in
   place of "as each area is touched"? Recommended: yes. The ledgers moved by a handful of sites in eleven days, so
   "as touched" is not closing them.
9. **Ids**: everything you make is `local.<name>`, rewritten to the pack's id on "Save as a pack"; `sse.`,
   `campaign.` and `local.` reserved in the pack contract now? Recommended: yes.
10. **The word on screen**: "line" (yours) in place of "wire" (the screen's)? Recommended: line.
