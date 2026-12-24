# CT3, CT3b and CT4: a chain that starts on a threshold, changing what starts a shipped one, and redoing a world

Asked by Alex, 23 Dec 2026: "When one or more values pass a threshold (Boolean logic) eg mass > x kg and atmosphere oxygen
level < 25% then trigger flow that may update data driving the simulation. And it recalcs dynamically", "it lets users
adjust triggering", and "Is tidally locked true is a good start condition". Design:
`handover/design/SSE4-chain-triggers-design.md`, sections 6, 6.5, 6.6, 6A and 9.

## What there is now

- **A chain of one's own may set a fact of the world it runs for** (`attach` with `sets`, only at `world.resolved`). Its
  condition is asked when a world is worked out for a date; where it holds, the value goes in as an authored edit would,
  and all that follows from it is worked out from it: climate, sea, rivers, pictures (`world_chains.rs`). Nothing is
  written to the record. Withdraw the chain and the kernel's own value is back, to the last bit.
- **One chain for each world and fact.** Two that would set the same fact of the same kind of thing are refused in the
  draft, by name. A chain never reads what it set itself. Chains that feed each other stop at 8 passes, and the card
  names them.
- **Conditions** may ask of any number fact, of a class or a tag, and of the states the kernel now says as facts:
  `spin.star_locked`, `spin.host_locked`, `spin.locked_to`, `surface.present`, `surface.has_sea`, `field.present`. The
  flow editor writes them as rows, in the reader's units, and says for how many worlds here the chain would start
  (`starts_preview`). Physics that ships may still not read a class or a tag: a base pack that tries does not load.
- **A GM may change what starts a shipped flow** (`set` with `starts`). The header says "Changed. Shipped was ...", and
  withdrawing gives the shipped starts back. A start the flow cannot have is greyed, with why.
- **Redo this world** (`redo_world`, GM, one question first) drops what the kernel and the page kept, and asks again.
- **Run now** works for any star or world of a real system: an input left out is the world's own fact, under the name a
  chain attached there reads it by. Before, only the sample system filled a flow's inputs.
- **One door.** The form, `start_chain`, `change_starts` and Orac's `chain` and `starts` targets write the same items.

## Judgements

- **Tidally locked** is what the turning says where it is known (within 2% of the orbit), and the time locking takes only
  where it is not. By time alone Mercury was locked, and it is not. The climate's own reading of Mercury still goes by
  the time alone; that is older than this work and is not changed here.
- Redo drops every kept result, not one world's: kept results are filed by what went into them, not by address. The
  other worlds are worked out again when they are next opened. The question says so.
- In the sample Kestrel system a set value is shown and not applied, because its facts are the page's, not the kernel's.
- A star's age and metals are its system's facts, and the Sun's metals where the system has none, as its light reads them.

## Not built

The four flows the kernel runs as code of its own (design 8, CT4's second half) still do. Started by a GM they are "Shown
only", and say so. Each wiring moves the core golden, one at a time, so it waits for its own turn.

## Checks

- `world_chains_tests.rs`, on the real Solar System: Alex's example marks Earth and its climate follows; Venus is the same
  to the last bit; withdrawn, so is Earth. A loop of two stops at 8 and names both. A class, a hand-put tag and "is locked"
  each start one; a shipped flow on a class is refused; a flow runs for Earth and the Sun on what is known of them.
- Nine safeguards were each taken out in turn, and each turned a test red.
- `chains.e2e.mjs`: the condition typed in the form, the mark on Earth's card, withdrawn, a shipped start changed and given
  back, and a world redone, in a browser.

## Goldens

No core golden moved and no answer in an older area case moved. `physics-creator` gains seven answers. `time.json` moved in
its manifest hash alone, because the time pack now names `starts_preview` (epoch note `2026-12-24-chain-starts-time-declaration`).

## Found on the way

"Last ran" gave a date billions of years ago. The "Known to" eye asked who knows a thing at the viewed star's age in
seconds, which as a date falls long before the system formed. The body card, the switchboard, the arrival slip and Orac did
so; the ships page did not. All five now ask through one function, `knownAt`.

`picker.e2e` timed out once in CI on a phone's tap on Find. Each scene read put the phone's place line back to the middle,
so a line scrolled to reach Find snapped back 75 px within a second, under the tap. It now moves only when the level in
view changes; the test holds Find where it was scrolled to (red on the old page).
