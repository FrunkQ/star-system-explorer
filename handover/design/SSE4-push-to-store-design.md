# SSE4: one push to the store

8 Dec 2026. Design only, no code. Thread "Design one push to the store" (Fable). **ACCEPTED by Alex 9 Dec 2026 12:01 UTC ("yes to all then", cmsg_01GfHXPYo5jriztTyorb19BHEas3tBbdzWV2rt8MWUhSQF): all nine questions of section 14 answered yes as recommended, with section 3.1 on physics chains.** Builders may take the packages of section 13. Track code **PS**, a code only, never shown in the product. This file rides into the repo with the first code that builds it.

Asked for by Alex, 8 Dec 15:24 UTC, while answering the Shipyard's question 18: "'published' is ready to use in SSE4 - this is 'in their save' BUT can be published to the store too. They may put in a single worked ship (with its parts - unless in by default already). Users can export a ship, a set of ships, a whole set into the store. That work - a separate 'push to store' which we will need for LOTS of other stuff. So probably a separate wider design exercise around store exports."

Read with: `SSE4-store-packs-design.md` (accepted 27 Nov; this note replaces its SP8 and widens its SP7 and SP11, and changes nothing else in it), `SSE4-parts-yard-design.md` (the Shipyard; this replaces its YD8), `SSE4-pack-contract.md` (ids, `sse.pack/2`, the one fingerprint), `SSE4-block-editing-design.md` section 8.5, `SSE4-expanse-pack-plan.md` section 6A, and on the store side Explorers decisions D-98 to D-108.

Checked against app main `327bc50d` and Explorers main `b9ce25c` (0.75.1) on 8 Dec. Nothing was run; section 2 is from reading.

## 1. The short answer

1. **Everything that goes to the store is a pack or a campaign.** No third kind of file. A single ship, a set, a postcard set, a guided walk, a ship role, a physics change: each is content under a pack key that already exists or is already planned. So "push to store" is not a new format. It is one sheet that turns a pick into the right pack, and sends it.
2. **One rule decides what travels.** For each thing the picked item rests on: if it ships in the app or is already on the store, it is **named** and not copied; if it is yours and not yet published, it **comes along**; if it is someone else's and not on the store, it **stays** and the sheet says what to do about it. One walker does this for every kind of content, reading one table, with no code per kind.
3. **A thing has one home.** A ship pushed from a set goes out as a small first version of that set. Pushing more later grows the same pack by a version. Nothing is ever published twice under two names.
4. **What leaves is an allow list.** The push is built from the things on a "goes" list, never by deleting from the save. Anything new the save gains later stays at home until someone adds it to the list. The store runs the same list again as a second line.
5. **Several files go as one act.** A set and the campaign that shows it off (the Expanse case) go up together, are checked together and appear together, or not at all.
6. **The store gains a page per pack.** Today every version is its own unrelated item. A page that holds all versions is what makes "update" mean something, and it is where pictures, credit and later a price hang. That needs one database change, run by Alex.
7. **One tick and one press** in the common case. Everything on the sheet is filled in and can be changed.

## 2. What exists today (verified by reading)

| Need | Today | Gap |
|---|---|---|
| A way to sign the app in | Device pairing on Explorers (`/api/device/start`, `poll`); the token identifies a creator to publish as, and the site already accepts it as a bearer token | The app never uses it. `/api/v4/upload` is same-origin only, so the app cannot call it |
| Upload | One file per upload through the web form at `/upload/v4`: a pack (`sse.pack/1`) or a campaign save (`/1` or `/2`, gzipped). Goes straight to public | No app route, no several-files-at-once, no private look before public (the `draft` state of migration 0045 is not wired) |
| Ownership | Pack ids reserved for ever, versions never reused, a published pack never changes (migration 0046, run 8 Dec). `sse.*` admin only; `local.*` and `campaign.*` refused | Good. Keep |
| Stripping | The store strips the GM record (unless `record_public: true`), undo and redo, the seat plan, and logos with no credit. Whole packs already on the store become pins | It deletes from whatever arrives. A new section of the save would pass straight through |
| A store page | One row per file (`v4_items`). A pack's slug is `id-version`. No "pack" above its versions; a campaign has no versions at all, so publishing it twice makes two unrelated items | The gap of point 6 above |
| Pictures on a listing | None for V4 items | Sets and ships need them |
| Licence | Free text on a pack. Always empty on a campaign | No list, nothing a program can act on |
| Credit | `about.credits` in a pack; `workspace.credits` and per-picture credit in a campaign; the store serves a one-step credit chain (the maker) | Nothing records "built from that pack" in a way the store can check |
| Make a pack, Publish from the app (SP7, SP8) | Accepted 27 Nov, not started | This note is their design |
| Formats | `sse.pack/2` in a PR not yet merged; `sse.part/1`, `sse.design/1` in PR 1097; the pack fingerprint (`pack_fingerprint`) with the contract PR | Push waits on these, not the other way round |

## 3. What can be pushed

Three sizes of pick, as Alex listed them, for every kind of content:

- **One thing** with what it rests on: one ship, one part, one walk, one ship role.
- **A group**: several ships, a handful of postcards, three flows.
- **A whole set or pack**, or a **whole campaign**.

Where each kind lives when it goes:

| What the user picks | Goes as | Pack key | State |
|---|---|---|---|
| Ship, station or land structure | pack | `designs` | key in PR 1097 |
| Parts, eras, looks, patterns, decals | pack | `palette`, `looks` | `palette` on main; `looks` reserved |
| A set (parts and what is built from them) | pack | all of the above | Shipyard design section 6 |
| Physics changes from block editing | pack | flows, boxes, blocks, reference, with sources | the campaign pack, renamed on push (block editing 8.5) |
| Ship roles | pack | `programs` | on main |
| Guided walks | pack | `tours` | on main |
| Postcards | pack | `postcard_sets` | on main |
| Lenses, map styles, composed screens | pack | `lenses`, `views` | on main |
| Places, factions, templates, calendars, names, game codes | pack | their existing keys | on main |
| A system or a world someone authored | pack | `systems` | **to verify**: the key is being renamed by the contract PR, and the builder must confirm it can hold an authored system with its history. If not, a system travels only inside a campaign until it can, and the sheet says so |
| A campaign | campaign file | | on main |
| A pack and a campaign that uses it | both, as one push | | the Expanse plan's option b |

Three things in a save have no pack key today: bookmarks, the Playbook and symbologies. They travel only inside a campaign until someone gives them a key. The sheet says so plainly and offers the campaign instead.

### 3.1 Physics chains (added 9 Dec, from Alex's question of 11:59 UTC)

"What about physics chains... only 'universe' packs for them or a method of teasing them out, eg the coloured white dwarf work... How would that be saved for others to use?"

- **Not a universe pack.** A pack's kind is read from its contents (ruled 27 Nov). A pack that carries flows, blocks, tables or reference data is a **Physics** pack, on the Physics shelf with the warning-colour badge. It may carry other things too and then shows both.
- **Teasing a chain out is the walker of section 4.** Everything a GM or Orac adds lands in the campaign's own pack as adopted change sets (block editing 7.2). The pick is one change set, or one block, or one new fact. The walker follows what it reads and what reads it: the blocks, the tables they look up, the new kinds of fact they publish, their sources, examples and fudge rows, and any agreed departures from the base checks. That chain goes into its own pack under the maker's name. The rest of the campaign's physics stays behind.
- **What it needs is named, not copied.** A chain that reads white dwarf atmosphere facts needs the base pack that provides them, at a version. A chain that replaces a base block says so with an explicit `replaces`, and the card lists it.
- **To leave the device, every block needs a source and at least one worked example** (block editing 8.5). The examples run again on every device that adds the pack, so a chain that no longer gives its own numbers says so on load.
- **The white dwarf demo, end to end:** Orac reads the paper and drafts the blocks as one change set; the GM adopts it; "Publish to Explorers" on that set makes `<handle>.white-dwarf-colours 1.0.0`, a Physics pack, CC BY 4.0, with the paper as its credit and source; anyone adds it from the Physics shelf, sees what it would change before Add, and can remove it again.
- **Honest state:** packs can already carry block workings that keep a block's contract (PR 1088). Edits to flows do not reach the kernel's own working yet, saving change sets and "Save as a pack" are not built, and the white dwarf atmosphere facts the demo reads are not built. The push adds no physics machinery of its own; it sends whatever the campaign pack can hold.

## 4. The one rule: named, comes along, or stays

The walker starts at what was picked and follows every reference. Each thing it reaches is in exactly one of four places:

| Where the thing is | What happens | Words on the sheet |
|---|---|---|
| In the app as it ships (the default blocks, official floor packs) | Named as a need. Not copied | not shown, or one line: "Uses the standard parts" |
| In a pack that is on Explorers | Named as a need, with the version in use. Not copied, ever. This holds for paid packs and for packs with real catalogue data, which is what keeps both from being re-published inside someone else's work | "Needs Kestrel Yards 1.2 by (maker)" |
| Yours, not published (a draft set, the campaign's own pack) | Comes along | "Comes with it: 14 parts, 2 eras" |
| Someone else's, from a file, not on Explorers | Stays. Nobody else could fetch it, so the push would not open for them | "Rests on 'Old Fleet' from a file, which is not on Explorers." Then the choices below |

For the last row the sheet suggests and never refuses outright: leave those things out and send the rest; or, where that pack's licence allows copying, take a copy with its credit kept (section 6); or save the file instead.

**How the walker knows what refers to what.** The pack key table (`crates/sse-pack/pack-contents.json`, owned by the settings door thread) gains one field per key: which of its fields hold ids, and of which key. A design names parts; a part names an era and a look; a program names tags and templates; a walk names places and lenses. The walker reads only that table. A key with no entry can still be pushed, but only as a whole pack, and the sheet says why. This is the same table the kernel, the app and the store already share, so a new kind of content becomes pushable by adding its row.

**Pictures and other bytes** follow the same rule. A decal on a ship comes with the ship. A picture is carried once however often it is used.

## 5. A thing has one home

Ids in packs are under the maker's own name (`alex.kestrel`, pack contract), not under the pack's. So a thing keeps its id wherever it sits, and the question is only which pack it is published in.

- **The home of a thing is the set or pack it is kept in.** Pushing one ship from the set "Frontier Yards" publishes `alex.frontier-yards 0.1.0` holding that ship and the parts it uses. Pushing two more ships later publishes `0.2.0` with all three. Pushing the whole set publishes the rest. The store page is the same page throughout.
- **A thing kept in no named set** (a ship built in a campaign from standard parts, kept in the catch-all "My ships") becomes its own small pack, named after it. This is the commonest case and needs no choice from the user.
- **Once published, a thing stays in the pack it first went out in.** A later pack of the same maker that uses it names that pack as a need. The app records, on each kept thing, the pack and version it was published in.
- The sheet shows the home as a filled-in choice ("Publish in: Frontier Yards"), and "as its own pack" is one press away for someone who wants a ship listed by itself. Then its unpublished parts go out in their home set in the same push, as a second file.

This is what makes "a single worked ship (with its parts)" and "a whole set" the same operation at different sizes.

## 6. Credit and licence

### 6.1 Licence

One short list, the same in the app and on the store, kept in the shared table. The store keeps its text column and adds the id.

| Licence | Others may | Notes |
|---|---|---|
| **CC BY 4.0** (the default, already ruled) | use, copy and change, with credit | |
| CC BY-SA 4.0 | the same, and copies must carry this licence | |
| CC BY-NC 4.0 | the same, never for sale | anything built on real catalogue data or Traveller rules starts here |
| CC0 | anything | |
| All rights reserved | use it in their games; not copy or change it | the only choice for a priced pack |

A campaign gets a licence too (today it has none). A part or picture may carry its own where it differs from the pack's, as the Shipyard design already says. A licence in a hand-written file that is not on the list is shown as written and treated as "all rights reserved" by every program.

A published version's licence never changes. A new version may carry a different one.

### 6.2 Credit that travels by itself

Two kinds, both filled in by the app, neither typed:

- **Needs** are credit already: the store page says "Needs Kestrel Yards by (maker)" with a link.
- **Built on.** When someone copies a thing (the Shipyard's "Copy to make your own", a pasted system, an imported V3 world), the copy carries `built_on`: the pack id, version and maker it came from, its licence, and that source's own `built_on` list. The list only grows. The app never offers to remove an entry.

On push the store checks each `built_on` entry that names an Explorers pack against its own records: the pack exists, its licence allowed the copy, and the new licence honours it (a copy of share-alike work is share-alike; a copy of non-commercial work is never priced). A copy of an "all rights reserved" or paid pack is refused in words. The page then shows "Built on (title) by (maker)" as a link, and the original's page can show what was built on it.

Honest limit: someone who edits the file by hand can delete `built_on`. The app cannot stop that. The store's report and takedown routes are the answer, as for any copied work.

### 6.3 Uploaded pictures

A picture taken in the app is the GM's own. An uploaded picture with no credit is not sent; the sheet lists them with "Mine" as a one-press answer and a credit field for anything else. This is the store's existing rule for logos, widened to every uploaded picture.

### 6.4 Fan content

Unchanged from the rulings of 27 Nov and 8 Dec. The sheet has the fan setting field; a filled field makes the listing Fan-made, free for ever and never featured. The app checks no names. Official packs (`sse.*`) and anything we feature carry no named ship from film, TV or games.

## 7. What never leaves

The push is assembled from a **goes list**. Each section of the save and each pack key has one of three answers in one shared table: **goes**, **asks** (a tick on the sheet, off by default), **stays**. A section the table does not know **stays**. The store holds a copy of the table and refuses or strips anything outside it, so a hand-built or older-app upload gets the same treatment.

| Thing | Answer |
|---|---|
| The picked things and what comes along (section 4) | goes |
| Whole copies of packs that are on the store | stays; a pin goes instead |
| Paid pack content; values from real catalogues | stays; named by reference (PK1) |
| GM notes and the campaign record | asks ("Include GM notes", already ruled) |
| Undo and redo history | stays |
| The seat plan, seat keys, who the players are | stays |
| Live shared-play state: sends, grants, what each player has been shown | stays |
| The party's own ship and position, bookmarks, the Playbook | asks, in a campaign push; never in a pack push |
| Postcards and photographs | asks, in a campaign push |
| Uploaded pictures with no credit | stays, and the sheet says which (6.3) |
| Things made in other campaigns on this device | stays |
| Unpublished packs in the campaign that are not the user's own | stays (section 4, last row) |
| Agent keys, AI provider settings, device preferences | stays. These are not in the save today; the check is there so they never can be |
| Kept results, picture stores, any cache | stays |
| Links a pack stub carries to anywhere but Explorers | stays (the store already drops them) |

In a **pack** push, nothing of the campaign goes at all: only the picked content and what comes along. That is the safe case and the common one.

**The test that guards this:** a campaign seeded with a marked string in every stays and asks place (a note, a seat name, an undo entry, a key) is pushed with every tick off, and the bytes are searched. The test is seen to fail first with one strip removed. The store runs the same file.

## 8. Ids and versions

- **Id.** `<handle>.<name>`, filled in from the Explorers handle and the set's name. A draft is `local.<name>` and a campaign's own pack is `campaign.<id>`; both are renamed at the first push, with every id inside rewritten to the maker's name. The campaign keeps a small old-to-new list so things already placed keep working. The id is fixed from then on, even if the handle later changes.
- **Version.** The app proposes it by comparing with the last published version: only values changed is a patch; things added is a minor; things removed or renamed is a major. The user can raise it, not lower it. First push of a part-finished set starts at `0.1.0`; a whole set starts at `1.0.0`.
- **A campaign has revisions, not versions.** Each push of the same campaign (the save's own campaign id) is revision 1, 2, 3 on one store page. Every revision stays fetchable at its exact address.
- **Fingerprint.** The one pack fingerprint from the contract (`id@version#hex`), reported by the app; the store keeps it beside its own SHA-256 of the bytes, as already agreed. The app works it out again after any download and refuses a mismatch.
- **Official packs** go the same way. Alex, connected as the owner, is the only one who can push `sse.*`. No agent and nothing in CI publishes.

## 9. Size

The store's limits stay (50 MB a file, 200 MB for supporters). Under them, the sheet shows one meter with what is taking the room. Proposed budgets, all pack values so they can be changed without code:

| Thing | Budget |
|---|---|
| A pack's own data, without pictures | 5 MB |
| Decals and pictures in a set | 512 pixels a side, about 200 KB each, 2 MB a set (Shipyard design) |
| A campaign's uploaded pictures | 1,600 pixels a side, about 400 KB each after the app re-makes them, 20 MB in all |
| A 3D model, when those come | 5 MB each, counted in the 20 MB |
| Listing pictures (not part of the file) | one cover and up to 12 more, 1,200 pixels wide, about 250 KB each |
| One push | up to 8 files and 64 MB in all |

Over budget is a suggestion with a fix beside it ("Leave out the 9 largest pictures", "Make them smaller"), not a refusal, until the store's own limit is reached.

Every picture is decoded and encoded again by the app before it goes, so only pixels survive. The store checks type, size and dimensions, and can decode a picture itself (it already does for V3 covers).

## 10. What the user sees

**One door.** "Publish to Explorers" on the menu of anything that can be picked, on a set in the Shipyard, on a pack on the Packs screen, and in the Campaign dialog. They all open the same sheet with a different pick.

**One sheet, four short parts, all filled in:**

1. **What goes.** The picked things, ticked. Below, "Comes with it" (ticked and locked, each with its reason), "Needs" (named, not copied), and "Stays here" (with the reason, and the asks as ticks). Unticking a ship removes what only it needed.
2. **The listing.** Title, summary, cover and pictures (drawn by the app from the things themselves), licence, fan setting, and for an update the one-line "what changed". Shown as the store will show it, with its worked-out badges.
3. **Checks.** Anything that would stop it, each with a fix button. Anything merely worth knowing (a part marked Fictional, a flow with no source) as a quiet line.
4. **One statement to tick, and Publish.** The rights statement the store already uses, and one line said once: "Published versions stay available to campaigns that use them. You can take a listing off the shelf at any time."

**Not connected:** the same sheet ends in "Connect to Explorers" (a short code approved in the browser, once per device) and "Save the file" beside it. The saved file is exactly what would have been sent, and the web upload page takes it.

**After:** the store's link, a "Yours" mark on the card, and from then on the card says when the kept copy has moved on from what is published.

**The store's own look first.** Pressing Publish sends the files to the store privately. The store runs its checks, the single authority, and answers with the page as it will appear. A second press releases it. In the common case with no problems the app does both on the one press; the private stage is there for when the store finds something the app did not, and for anyone who wants to look before the world does. A staged push that is never released is dropped after seven days and reserves nothing.

## 11. Updates

- **The same button.** On something already published it reads "Publish update". The sheet shows the difference in words ("1 ship added, 3 parts changed"), the proposed version and the "what changed" line.
- **A published version never changes** and is never deleted by its maker. Campaigns that pinned it keep it. Others are offered the new one and choose (store packs section 8).
- **The listing is not the file.** Title, summary, cover, pictures and fan setting can be edited at any time without a new version (the store already allows the first three).
- **Off the shelf.** The maker can withdraw a listing and put it back; withdrawn files are still served to campaigns that name them. Removing anything outright stays Alex's alone. The card offers "Ask for removal", which files a request to him.
- **A major update** lists, before it is sent, which ids are going, because other people's campaigns may point at them.

## 12. What the store must accept

1. **A push route the app can call**: bearer token from device pairing, allowed from the app's own addresses only (production and beta), every existing gate applied (account state, new-account wait, daily allowance, size). One push counts once against the allowance.
2. **Stage, then release.** `POST /api/v4/push` takes up to 8 files, checks them together in need order, stores the bytes by hash, and answers with the listing preview and any problems. `POST /api/v4/push/<id>/release` makes every file public in one database transaction, or none. Ids and versions are reserved only at release.
3. **A page per pack and per campaign** (a listing), holding every version or revision, the pictures, the licence id, the built-on list and the newest version's contents. Old `id-version` addresses keep working unchanged.
4. **`sse.pack/2`** and the keys `designs`, `palette`, `looks`, read from its copy of the key table; the app-reported fingerprint column (already promised to the pack contract thread).
5. **A contents index.** From a pack the store keeps names, kinds and counts of what is inside (it already keeps a summary), plus the per-item figures "as published" for ships and parts, so a set's page can show its ships and a search can find one ship inside a set.
6. **Listing pictures** for V4 items, keyed by item where they show one ship or part.
7. **The goes list** (section 7) applied to every campaign that arrives, and unknown sections stripped.
8. **Licence ids and the built-on check** (section 6).
9. **The same check file as the app**, so the two cannot disagree (as `scripts/pack.mjs check` already does for packs).

Not in this design: prices. A price will hang on the listing of point 3 when paid packs are built; nothing here adds one.

## 13. Packages

App side, one builder thread, in order. Each lands on its own.

| Id | Package | Needs | Check |
|---|---|---|---|
| **PS1** | The goes list as a shared table with its cases; the push assembled from it; the marked-string test (section 7) | none | the test seen red with one strip removed, then green |
| **PS2** | The walker: "refers to" rows in the key table, and one function from a pick to a plan (goes, comes along, needs, stays). No screen | settings door thread for the table; PR 1097 for `designs` | a ship from a draft set gives its parts as "comes along" and standard parts as needs; a key with no row is whole-pack only |
| **PS3** | Keep in a pack (SP7, narrowed): any pick into a local pack, home recorded on each thing, rename on first push with the old-to-new list | PS2 | a ship saved, pushed to a file and reopened is the same ship by fingerprint |
| **PS4** | The sheet, Connect, Save the file, stage and release (replaces SP8) | PS1 to PS3; PH2 | round trip on a test account that stages and never releases |
| **PS5** | Updates: difference in words, proposed version, card state, listing edit, withdraw, ask for removal | PS4; PH3 | a patch, a minor and a major each proposed correctly from fixtures |
| **PS6** | `built_on` written on every copy path (Shipyard copy, paste, V3 import) and licence carried forward | PS3 | a copy of a share-alike set cannot be given CC BY on the sheet |
| **PS7** | The door on each kind: Shipyard (replaces YD8), campaign with pins (takes in SP11), block edits, ship roles, walks, postcards, looks. Each is a pick and a menu entry, no new mechanism | PS4 | one push of each kind in the browser test |

Explorers side, the existing Explorers builder thread.

| Id | Package | Needs | Check |
|---|---|---|---|
| **PH1** | Migration (below), listings filled from the items that exist, the pack and campaign pages reading them | Alex runs the migration | every existing item is on a listing and every old address still answers |
| **PH2** | Push and release routes with the token and the allowed origins; staged pushes dropped after seven days | PH1 | two files where the second is bad: nothing is published |
| **PH3** | `sse.pack/2`, the new keys, contents index, listing pictures, fingerprint column | pack contract PR merged | a set's page shows its ships |
| **PH4** | The goes list on campaigns; licence ids; the built-on check | PS1's table | the app's marked-string file passes through with no mark left |
| **PH5** | Campaign revisions under one listing; "Ask for removal" queue for the owner | PH1 | pushing a campaign twice gives one page with two revisions |

**The database change Alex would run** (one migration, the next free number; it adds only):

- a table of **listings**: one row per pack id and per published campaign, with owner, title, summary, cover, licence id, fan setting, state and newest version;
- a table of **staged pushes**: who, which files by hash, when, released or not;
- on `v4_items`, new empty columns: listing, revision number, licence id, built-on list, app fingerprint, push;
- a function that releases a staged push in one transaction;
- a fill-in step that creates a listing for each item that exists and writes its listing into the new column.

The fill-in step writes to rows of published items, but only to the new column: no file, hash, id, version, title or state changes, and the 0046 trigger that guards published packs is not touched. It is safe to run twice. Nothing is deleted. The builder shows Alex the SQL and a count of rows it will touch before he runs it.

**Waits on:** the pack contract PR (`sse.pack/2`, fingerprint), PR 1097 (`sse.part/1`, `sse.design/1`), and the Shipyard's sets (YD3) for the Shipyard door. PS1 and PS2 and PH1 and PH2 can start now.

## 14. Questions for Alex, each with a recommendation

1. **One home: a single ship goes out as a small first version of its set, and later pushes grow that same pack?** Recommended: yes, with "as its own pack" one press away. It is what stops the same part being published twice.
2. **A store page per pack that holds all its versions, and per campaign that holds its revisions?** It needs the one database change in section 13, run by you. Recommended: yes. Without it an update is just another unrelated item.
3. **Stage, then release: files go to the store privately, it shows the page, a second press makes it public?** This replaces the unused "draft" state. Recommended: yes.
4. **The licence list of 6.1 (CC BY 4.0 default, BY-SA, BY-NC, CC0, all rights reserved), and a licence on campaigns too?** Recommended: yes.
5. **Copies keep a "built on" list by themselves, the store checks it, share-alike and non-commercial carry forward, and a copy of an all-rights-reserved or paid pack is refused?** Recommended: yes.
6. **The goes list: anything the table does not name stays at home, in the app and again on the store?** Recommended: yes. It is the one rule that keeps a future save section from leaking.
7. **The size budgets of section 9, as changeable pack values?** Recommended: yes as a start; they are guesses until real sets exist.
8. **A maker can withdraw but never delete; "Ask for removal" sends the request to you?** Recommended: yes. It is your existing rule with a button on it.
9. **Builders: one new Opus thread for PS1 to PS7, the Explorers thread for PH1 to PH5, and SP8 and YD8 closed in favour of these?** Recommended: yes.

### 14A. Alex's answer, 9 Dec 2026 12:01 UTC

"yes to all then". Questions 1 to 9 stand as recommended. The database change of section 13 is still shown to him and run by him.

## 15. Not in this design

- Prices, Stripe Connect, the sale scanner (paid packs design; a price hangs on the listing later).
- The consumer side: the "this needs" sheet, pins and update offers (store packs SP4, SP5), which exist or are owned.
- 3D model upload (Shipyard design section 10), beyond a size line.
- Any change to what is already published on Explorers.
- A key for bookmarks, the Playbook and symbologies.
