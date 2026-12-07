# AC1: one permission check for who may see and do (6 Dec 2026)

Thread "Build one permission check" (architecture review row 14). Alex: "Yes to all" (6 Dec 18:56 UTC) to the
coordinator's item 7. Map of what was there: project file `sse4/audits/permission-map-2026-12-06.md`.

## What was wrong (all read in the code, the room ones run)
- Who you are was claimed, never checked. The kernel took `audience`, `seat`, `writer` and `by` from the request;
  seven reads treated a missing audience as the GM's. The GM's room host checked a player's request against the seat
  the request named, so any screen could name a more trusted seat.
- GM notes reached every player: each applied `add_note` went to the whole room in the event log, and only the
  opening export was cleaned.
- Any screen in the room could feed players events, seats and data views; a screen joining without a seat was sent
  every seat's set-up.
- Seeing was decided in about fourteen places with five word sets (`gm`, `all`, `everyone`, `*`, `gm-only`); two copies
  of the approval rule disagreed (the screen refused reveals, the kernel queued them); holdings and links hard-coded
  the tier `obvious`; the op table's `gm` mark was enforced nowhere.

## What is built
- **One check, twice, run against the same cases.** `crates/sse-core/src/access.rs` and its TypeScript twin
  `packages/ui-contract/src/access.ts`: `Caller` (seat, authority, audience, roles), `holds`/`may` (an op's need),
  `audience_for` (a player sees only as themselves; none named never means the GM), `writer_for`, `audience_name`,
  `seat_audience`, `rule_applies`, `sees`. Both run `tests/access/cases.json` (53 cases).
- **One vocabulary.** The GM's seat sees as `gm` (was `all`); the tag-grant wildcard is `players`, which never covers
  the GM (was `*`, which did); a player seat may never take `gm` or `players`; grants and reveals refuse `gm`, empty and
  dotted audiences (`crew.default` collided with the default-view field).
- **Who may ask each op is in the op table.** `#[op(..., needs = "...")]`: `gm`, `seat` or a role (crew roles later
  are new values, never new checks). Left out: `gm` for a write or a `gm` op, else `seat`. A test,
  `every_op_says_who_may_ask_it`, names the fourteen writes a player's machine may make (its opening, its own seat, branches, jobs,
  held flights, intents, replays); any other write needs the GM. The TypeScript table carries `needs` (`needsOf`).
- **The kernel door.** `Kernel::admit` (`crates/sse-kernel/src/caller.rs`) runs before every op: refuses a need the
  caller lacks, sets a read's audience from the caller, checks a granted audience, records a player's writes under
  their own seat, lets a player send intents only as itself, and refuses a player's draft disclosure in `scene`.
  `set_caller` lowers a kernel once (it needs the GM, so it never goes back up); a player's `Session.open` does it.
  `replay` runs one logged change as the GM's: the player's screen replaying the GM's log.
- **The session asks the same table** in `#call` before anything reaches the kernel.
- **Intent gates as data.** `GATES` in `crates/sse-trigger/src/intents.rs` (seat, ask, gm, with the reason) and
  `GM_FIELDS`; the screen's `decide` reads the copy written from them
  (`packages/contracts/src/generated/intent-gates.ts`). Reveals are now refused for players in both.
- **The room.** The GM's machine decides each screen's seat once, at its hello: the link's seat when the link's key
  (`GmHost.seatKey`, carried by `joinLink`) holds, else the table. Requests are judged against that seat. A manifest
  and a `state` carry only the screen's own seat (`you` says which). A note, holding or link a seat may not see goes
  to it as a stub (`withheld`): live, on a late join and on a resync. The campaign record is outside the universe's
  state hash, so the screen skips the stub and stays in step. Players take changes only from peer `gm`; every hub
  stamps `from` as the relay does, and honours `to`.

- **GM room key (Alex 6 Dec, "Yes to these").** The relay room (`worker/index.js`) refuses a `gm` peer without a key;
  the first GM claims the room and the room keeps only the key's SHA-256 (cleared by an alarm a week on). A later
  `gm` with another key is refused (403), also while a live GM socket holds the claim. The GM's hub makes a fresh key
  per room (`gmRoomKey`, `relayHub(..., { key })`). Rooms are fresh per share, so nothing carries over.
- **No screen takes over another's place in the room** (a lead from the thread "Design one API to drive the app",
  tried and found real). A player screen's relay id is seen by everyone, and the relay let a new socket under an id
  replace the old one, so a screen could reconnect as another and inherit the seat the GM bound to that id. And a
  hello, which carries the seat's key, went to every screen, so a rival could read the crew's key. Now every screen
  joins the relay with a key of its own (`relayHub` makes one per hub); the first claims its id and a later join
  under it must bring the same key (403 otherwise). Hellos, requests and snapshot asks go `to` the GM's machine only.
- **Screens kept on this computer (Alex 6 Dec: target local screens as well as network ones, the user defining them
  and placing the window).** Opening a window from "On this computer" also keeps it (`sse4.screens.kept`, per
  computer, never with the campaign): the display it sat on, its seat and split. "Open my screens" (on the Switchboard
  header and in the panel) reopens them all in place at a press, finding a display by label and place, else label,
  else size and place, else opening a window to drag; Forget drops one. Local windows join as their seat with its key,
  through the same check as a remote link. Pure parts in `ui-contract/src/displays.ts` (`keptScreensFrom`,
  `keepScreen`, `placeKept`), tested; the run through the browser is in `switchboard.e2e.mjs`.

- **Full control roles (Alex 6 Dec: "the GM screen is just the screen that has everything available... potentially
  other screens where everything is available, effectively a GM").** A role card's "Full control" makes a role GM
  authority (audience `gm`, every intent); its screens join with their key like any role and are judged by that
  authority, so they get GM notes and every audience's. The relay's `gm` peer and its key name the machine holding
  the master record (the host), not who may see everything. Never the table or a sealed role; unticked, the role
  goes back to its own audience, sending nothing until the card says so.

## Honest limits
- A normal player's machine still holds the universe's physics (it replays the log): hidden by the check, not secret.
  The sealed seat stays the choice for a strict table. GM notes and other audiences' notes are now truly kept back.
- The same-browser channel (BroadcastChannel, for windows on the GM's own computer) carries no key: anything running
  in the GM's own browser is the GM's.
- About forty session methods still return their own early "GM only" refusals before `#call`; they are now
  redundant with the one check and can go in a later tidy.
- Holdings and links read with no data view are shown at the lowest rung (`sse_record::LOWEST_TIER`); passing the
  view's own tiers needs the kernel's ladder at those call sites.
- `set_known` writes to the universe (it is in the state hash), so a reveal for one audience still travels to all
  screens in the log; what it reveals is the GM's choice to reveal anyway.

## Golden
- Core `tests/golden/contract.jsonl`: one line, the default GM seat's audience `all` to `gm` (deliberate, the
  vocabulary change). New area golden `tests/golden/areas/access.jsonl`: a player seat refused the GM's truth, a
  direct write, another audience and another seat's intent; a replayed change applied; `set_caller` refused once
  lowered.

## Gates seen red with the fix removed
- `tests/ui/permission-room.test.ts`: with `entryShown` always true, both tests fail; with the joined-seat binding and
  the GM-only receive removed, the room test fails.
- `tests/golden/areas/access.jsonl` holds the door's refusals as absolute lines.
- `tests/ui/permission-room.test.ts`: with full-control roles barred from joining, the second GM screen joins as the table and the test fails.
- `tests/ui/worker.test.ts` "the relay room has one GM, and no screen can take another's id": with the claim check
  removed (or GM-only), a second key joins under the same id and it fails.
- `tests/ui/permission-room.test.ts`: with the hello sent to everyone, the rival hears the crew's key and it fails.
