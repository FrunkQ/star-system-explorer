# GW7 packs introduce themselves on the front page (guided walks, part 7)

Track GW (`status/guided-walks.md`). Thread "Let packs introduce themselves on the front page". Alex, 15 Dec 2026 22:41 UTC (cmsg_01GfHXPYo5jriztTyorb19BHJhEveVE9VavSY2BPiToCje): "When the history pack is loaded it should offer itself on the First page - at the top; about what it is and how it is used. Entry to a page that intros them using the guide tool we have and how they can manipulate the clock and see the ships"; "The 'help' is part of advanced definition in some packs (editor can follow later) - just leave it to orac (add to his instruction set)".

## What changed
- One general mechanism for any pack: an optional `provides.other.introduction` (`packages/ui-contract/src/pack-intro.ts`): `what` (one or two sentences), `how` (up to six short lines), optional `headline`, `opens` (a start sheet action for "Open it", never a link), `needs`, and `walk`, an `sse.guide/1` document like the app's own walks. `checkIntroduction` says what is wrong; `packIntros` reads the added packs, top of the stack first, keeps well-formed ones whose needs are built, and drops a walk (not the introduction) that cannot be played here or that takes an app walk's id.
- `introduction` is a row of the key table and a neutral key in `crates/sse-pack/pack-contents.json` (rule whole, physics false, read by screens): it never counts in the physics hash and is never reported as physics on load. No golden moves.
- The start sheet offers every added pack that introduces itself at the top, under the title and above the alpha notice: "Added to this campaign", the headline, what it is, how it is used, "Show me how" (its walk; "Walk me through it again" once walked) and "Open it". The `walk` command and `?walk=` find a pack's walk as well as the app's. Packs stay optional: nothing shows until a pack is added by hand.
- History of spaceflight (`sse.sol-today`) 0.7.0 carries the first introduction and a seven-step walk: open Roll call, step the campaign's date by event, press the date to type one, press a craft on the chart to follow it, Play and Pause on the ruler. A new version on Explorers is Alex's upload.
- Orac's handbook has a passage "pack-introductions" on how to write one (fields, walk rules, the checks); an editor for introductions can follow.
- `tests/ui/pack-intro.e2e.mjs`: a fresh start sheet offers no pack; after adding the parts pack and History of spaceflight as files through Campaign…, the reopened start sheet offers it at the top with its words, and the walk plays to its end on the build. `packages/ui-contract/test/pack-intro.test.ts` checks the shipped introduction and the reader.

## Not done
- An editor for introductions (Alex: "editor can follow later").
- The walk is checked on a wide screen only; the phone run waits on the Roll call rail entry being reachable on a phone in a walk.
