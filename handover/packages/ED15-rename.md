# ED15: anything placed can be renamed on its card

Thread "Rename worlds after placing them", 29 Dec 2026. Alex: "we cant edit a worlds name after placement?" Reported by Keizer, a tester, together with a typed mass or radius that jumps back.

## The cause

The card's Name line was only typed over in the built-in sample. A world read back from the campaign (added by hand, grown,
imported, or real) had a Name line with no field to write to, so it was shown and could not be changed. At Curious depth
it was not among the four facts a card leads with either.

## What changed

1. On the Edit desk the name stands first on a star's, world's, moon's or belt's card, at every depth and lens, and is
   typed over (`NameField.svelte`, `renameThing` in `ui-contract/src/rename.ts`). One Undo step. A new world's page on the
   system edit screen has it too, with the system's own name at the top of the strip.
2. A thing nobody has named has no name to go back to: Undo takes the name away (`unset`), so "World 1" is never written down.
3. The app and the kernel read a name in one order: `name.common`, `name`, `v3.name` (`heldName`, `names::typed_common`).
   Before, a name given by the `rename` command (Orac) did not reach the chart, the systems list or a flight's words.
4. A card reads its world again soon after it opens. The field then put the held value back over what was half typed, and
   Enter did nothing (a name, a mass or a radius alike). A value read back never
   takes the place of what is being typed (ED16).
5. The systems list and the place line follow a system's new name, and its Undo.

## What points at a name

Ships, routes, notes, known-to rows and postcards hold a thing by its address, so nothing is retold. A postcard's own title
is what was written on it and stays. A real world's new name is a line in the campaign's record; the pack is not touched,
and bringing the catalogue up to date leaves a changed value alone.

## Secrets

The name is written to the field it is held in, so who may read it does not change. A landing's words are held back when
they name a thing that audience does not know; they are now also checked against the names it had before (from the undo and
redo lists). Still open, and not new: an ordinary player's screen replays the campaign's changes, so a secret's name, old
or new, is in its data though never shown (`SV-placed-secrets.md`).

## Not in this

Ships and stations: their flight log carries its own copy of the name, so renaming one is two writes and wants one command.

## Checked

`packages/ui-contract/test/rename.test.ts` (the real Solar System through the kernel) and `tests/ui/rename.e2e.mjs` (a real
browser, with a reload; in CI).

A docked ship's card waited on a read of its system behind the background ones, and on CI once ran past 15 s
(`players-ships.e2e.mjs`, not reproduced here). The read is now asked with `urgently`: its rows showed in 0.1 to 2.0 s on two
cores, 1.5 to 4.0 s before.

31 Dec: `rename.e2e.mjs` failed now and then on main, the last names missing after its reload. A change is kept in the
browser 0.6 s after it settles plus the time the engine and the packing take (0.4 to 2.1 s in all here), and the test
reloaded after a fixed wait. The page now marks a change that is not kept yet (`data-keeping` beside `data-kept`), and the
test waits for that. With the save slowed by 4 s the old test fails the same way and the new one passes. While
a change is not kept the browser asks before the page is closed or reloaded (`beforeunload`; the coordinator's call), never
when the app reloads itself. "Reset settings" now keeps the campaign first.

Found on the way: with the clock running every tick put the autosave off again, so nothing was kept until the clock
stopped. A change someone made now has a count of its own (App.svelte `autosave`); the clock's own place is kept once it rests.
