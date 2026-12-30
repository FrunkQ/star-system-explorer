# SV8: each audience holds its own copy of the campaign

Alex, 29 Dec 2026, 23:58 UTC, asked whether to close the gap that let a determined player dig the GM's secrets out of
their browser: "yes on the digger :)". On the seed, 30 Dec: "the universe will be the vanilla one with no user edits"
(his words tidied), so a player's screen keeps the seed, and the copy may show no trace of an edit they have not been told
of, not even that there is one.

## Before and after

Before, an ordinary player's screen was sent every change the GM made, replayed it, and hid what its audience might not
see. The secret was on the device. Now the GM's kernel makes each audience a campaign of its own out of what that audience
has been told, and that is the only thing about the campaign their screen is ever sent. Its kernel has nothing to hide.
A screen with full control is a GM's: it still gets the campaign and replays it. Sealed seats are unchanged: they get
finished scenes, made by the same code that decides what goes in a copy.

## The two ops

- `audience_copy {audience, lens?, grounds?, since?}` (GM only, reads): the copy, or with `since` (the head of the copy the
  screen holds) only what changed. `take_copy {copy}` opens it on a player's screen or takes the change.
- A copy is a set of parts, each named by the hash of what it says; its head is the hash of the set. A change is the parts
  to put in and the ones to take out. Lost, repeated, reordered or damaged, it does not add up to its head, and the screen
  asks for the whole (`copy_behind`, `copy_differs`).
- Parts are numbered only within one thing and one date. No number says that something was left out.

## What goes in

Everything is withheld unless a line in `crates/sse-kernel/src/copy.rs` lets it through; a new kind of fact, event or
record stays with the GM (test: `a_new_kind_of_fact_or_record_is_kept_back`).

- A fact goes when the audience's own scene shows it now, as it is shown there. Only its history since it was last changed
  unseen goes with it.
- A value shown that no event holds goes as a plain fact as old as the thing: what one of the campaign's own chains set,
  and what is told instead of the truth (SV5, which writes into the scene).
- A record item goes when its kind is listed, it is for that audience, and no address or name in it is of a thing they do
  not know. It is written again without who wrote it, why, or what it was made for.
- A ship on its way to, held at or sent off from a hidden thing is told as `ships_at` tells it: a course keeps the numbers
  it is flown by and loses its end; a berth becomes an orbit.
- How each thing is shown (the data view, a rounded value's words, "not yet scanned") goes as a row, since a player's kernel
  can't work it out from facts it was never sent.
- The physical facts of a world whose ground is open to them (the landing they are sent), or whose face is, go unseen, as
  the universe made them: never a value the GM set and has not told. Hidden diggings show the natural ground. The one
  exception is what the GM says grows there: players put on a world see its plants, so they are sent then.
- Of what the campaign says of itself, its date and its calendars. A tag the GM made up goes with the first thing they are
  told has it.
- A world's face is drawn only for those who know all it shows. The GM's kernel says which (`faces`), as the screen can no
  longer compare.

## On the wire (`ui-contract/src/p2p.ts`)

- Every message names the one screen it is for. The campaign's own hash and count of changes are never sent to a player:
  a change they may not know of sends nothing.
- Copies are made one at a time behind the GM's work, changes within a tenth of a second share one, and screens with the
  same audience, lens and ground share one. Where copies are slow the wait grows to twice what one took, two seconds at
  most.
- Every screen is told the campaign's old-screen look (`old_screens`, TB1): colours, a level and a kind, nothing else.
- A screen is told only its own seat, only the layouts it may be asked to wear, and the party's ship as its audience may
  have it (`partyFor`: a place they do not know is told as the nearest one round it that they do).
- Packs stacked on a campaign go without the parts that say what is coming (groups, scenarios, designs, postcards, pages),
  what they mark `gm_only`, and the chains the GM attached to things (`players-packs.ts`). Which parts go is a list; a new
  kind stays behind. The app's own packs go whole.
- Why the campaign would not take an approved request is no longer passed on: it could name a secret. The player hears that
  the game master's campaign could not take it.
- The players' page has no save, export or diagnostic. What it can make, it makes from its own copy.

## What it costs

In the browser's kernel, run in Node on a cloud machine:

| Campaign | Make | Make a change | Open | Sent whole | Sent for one change |
|---|---|---|---|---|---|
| a small system out of the Solar System | 1 to 15 ms | 2 to 3 ms | 5 ms | 5.5 KB | 0.8 KB |
| a sector of 6,000 worlds entered by hand | 0.9 to 1.0 s | 0.9 s | 0.5 s | 6.7 MB | 0.8 KB |

The sector's second is the kernel's, and a press that lands inside it waits for it to end.

## Honest limits

- The seed: anyone willing to run the generator can find the worlds it makes. What the GM made, changed or wrote is not
  there to find.
- While players stand on a world their device has that ground's physical facts, even ones their card leaves out, and for a
  world the GM made by hand those are the facts the GM gave it. One kept back by hand is not sent.
- Worked ground they are told of is marked as worked.
- "Not yet scanned" is itself told, by the campaign's own design: a data view that says so says there is something to scan.
- The physics a GM changed still goes, since their kernel draws by it. So do the parts and rules of a stacked pack.
- A chain's published figures no longer appear on players' cards. They used to run on every screen, told or not.
- A thing hidden again leaves the device. A player who looked has seen it.

## Checks

- `copy_tests.rs`: a campaign with a secret in every kind of record, searched byte by byte; the scene from the copy equal to
  the GM's for that audience; ships, orbits, courses, chains, faces; changes lost, repeated and damaged; a reveal to come.
- `tests/contract/areas/players-copy.json`: a hidden moon, absent from the bytes until it is revealed.
- `tests/ui/permission-room.test.ts`, `placed-secret.test.ts` and `placed-secret.e2e.mjs` read every message whole, packed
  parts opened. `players-packs.test.ts`, `players-see.test.ts`: packs and the party's ship.

Found by the browser tests, 30 Dec: a screen was told to look before the change it was to look at had been copied (a
world's new plants never showed). The word to look now waits for any copy still being made. And a ship bound for a world
the table has not scanned was "on its way to" an address: such a world has no orbit on a player's machine, so the
flight words took no name from it. A world with no orbit now goes by its name.

Joined to the lakes and coasts (PR 1475) and the landing display (PR 1488), 30 Dec: neither needed anything let through by
name. Earth's heights, coasts and colours on a player's machine are the GM's to the last sample (a test keeps it so);
which rock lies there differs in places, since a table's meteors come only off the worlds it knows. No world with a lake
came up in the ones tried, so lakes were not compared sample by sample: they are worked out from the same heights and
climate.

A world heard of but never scanned has no orbit in the copy, so a course planned to one could not be worked out on a
player's machine and the ship was gone from their screens once clear of the world it left (found by the thread of the
ship's display in all flight). Such a course now goes as the numbers it is flown by, as one to a secret world does, with
the world's name kept; the last stretch, flown round that world, goes as a coast round the star. `Knows::unplaced` in
copy.rs picks them, `told_pieces` writes them.

Joined to the seasons, coasts, currents and galaxy gas (PR 1495) and to renaming (PR 1483), 30 Dec. The currents, coasts,
heights and colours of Earth are the same on a player's machine, and nothing had to be let through by name. Its ice ages
are not: they come of the pull of the other planets, which a table may not have been told of, so that figure stays empty
there (only the GM's climate page reads it). Renaming opened a leak: a secret thing renamed at a later date than it was
placed, then revealed, still had its old name in its history in the copy. A thing now goes by the name its audience is
told at every date. So a player who looks back sees the present name, where the GM sees the one it had.

After the merge (PR 1491), 30 Dec. A known system's place among the galaxy's stars was not in the copy, so a player's
machine had no stars round a system away from home (found by the megastructures' thread, who wrote the mend): the slot
goes now, with the star drawn there laid over only by what they are told. And a player could read how the slot was
picked ("gm") and that it did not suit the star. Such facts say only what the GM did, so no audience is shown them,
whatever a data view says (`THE_GMS_DOING` in sse-observe's scene.rs). That the GM called a value impossible goes only as
the mark on a value they are shown.

A player's screen beside the GM's in True on Alex's PC (main 967e77825), 30 Dec. A base only the GM knew of was on neither
the player's picture nor their page, seen from orbit or stood beside, until it was revealed; then it stood there and was
named. Two things looked different and were not faults of the copy: the players' In orbit screen (LR4) turns by itself
and has never drawn clouds, and a player follows the GM's place on the ground a few seconds late.

Found on the way: beside a building, a landed craft and the GM's view could hop between two spots for ever. Choosing the
craft's spot moves the eye, the eye sharpens the ground, sharper ground sets the building again, and setting it again
wiped the choice. A kept spot now stays kept unless something that came since stands on it (`spotClear`, lander-rest.ts).

"And what is inside it" (30 Dec, reported by a user, Mr. Wagyu). Hiding a star with what is inside it left its planets on
players' screens, and hiding a planet left its moons: the kernel looked only under the thing's address, and a planet's
address is beside its star's. `set_known` with scope `children` now reaches what goes round the thing at any depth, by the
one rule for hosts (`goes_round`, known.rs), as one change with one Undo; showing works the same way. A world added to the
star later is as known as its system, not as its star. In the popup, picking how far it reaches after what it is set to
now sends it; before, that second press did nothing.
