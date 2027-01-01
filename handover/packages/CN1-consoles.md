# CN1: consoles, presets of every screen, and the big screen from anywhere

Thread "Design what each player sees", 1 January 2027. First of seven steps (CO1 to CO7 in project files `sse4/designs/SSE4-player-folders-design.md`; the track is CN in code, since CO is co-orbitals). Mock-up accepted by Alex at 02:43 ("It seems good and you really have to see it in action"). While it was built he added three things, and they decided its shape: keep the real one simple (02:44); have one set-up example somewhere, to fire imaginations (02:45); and "Probably 90% of the setups here will just be the GM using this to change what people see on the big screen behind him. So this screen needs to be accessible from anywhere quickly" (02:58).

## What
- **Big screen** (`run/BigScreen.svelte`, command `big_screen`, key S, a button in the top bar on Play and on every desk while shared). A small panel over the view the GM is in, which stays where it is: show this view (Enter), hide it (H), go back one, the open Playbook page's presets (1 to 9), keep this view as a preset. With no screen open, the main button opens one.
- **Consoles** (`ui-contract/src/console.ts`, `ws.consoles`, kept with the campaign). A console is what stays on a role's screen as tabs: a postcard, or everything with a tag. Putting a thing there marks it new and turns nothing; "Show now" turns the screen to it. Everyone's console reaches every role, less the roles ticked "Not for". Set on the Switchboard (`run/ConsoleRow.svelte`), or dragged there.
- **Secrets**: a console never tells. Each entry goes through `forAudience` for each role. What a role has not been told of stays on the GM's machine and waits by name ("1 waiting", "Tell them", which is `set_known`). A tag with nothing a role knows has no tab at all, since its name alone would say something is there. This is issue 1565 (a tag sent to a role).
- **Players** (`players/ConsoleTabs.svelte`, `ConsoleList.svelte`): "Now showing" and a tab each. A send brings "Now showing" to the front, also when the same place is sent again (`Seat.turn`). Sealed seats are sent no console.
- **A preset can set every screen** (`{ table: { lines } }` in `playbook.ts`): "Keep this set-up" makes one; its number turns every screen at once; again goes back. Roles it does not name go with Everyone.
- **The example table** (`run/example-table.ts`): three players, three tags, a secret one of them knows, three presets, on the system in view. One press sets it up, one takes exactly that away, after a reload too. Offered only while the table is bare.

## Settled here
- "Waiting" is worked out from what the kernel says each audience's scene holds, not from tags: who knows stays one thing in one place.
- The on-air chip still opens the Switchboard; the Big screen button is beside it.
- In a narrow bar the button is a picture of a screen, and the on-air chip only its light and words, so the place line keeps clear of Find.

## Traps
- The Kestrel fixture draws worlds its record does not hold (bodies 1, 2 and 5). `set_known` on one is applied and changes nothing, so the example uses only worlds in the GM's own scene.
- A preset fired twice is a toggle; "the same place sent twice" is not a change in the picture, so a seat needs `turn` to know of it.

## Checks
- `packages/ui-contract/test/console.test.ts` (6), two more in `playbook.test.ts`, the key in `screen-commands.test.ts`.
- `tests/ui/big-screen.e2e.mjs`: S and Enter from the chart, another world, hide, back, a preset kept and fired by number, tablet and phone; the GM's view never moves.
- `tests/ui/consoles.e2e.mjs`: reads every message that leaves the GM's window; the waiting thing's address and name are in none of them until told. Presets, keep, everyone but one, reload, clear.
- Screenshots: project files `sse4/handover-screens/CN1-screens/`.

## Not done
- Books, reports and Play screens on a console (CO2, with the book styles), routing by default tags, course choosing, players passing things on, one place for a universe's styling, carrying a set-up to another campaign (CO2 to CO7).
- A tag's list holds 200 things, then says how many more.
- PV3 (stations) in `status/run-desk.md` is replaced by this and CO5; its owner thread has the file.
- Two machines over the internet not tried. True not looked at: no renderer code is touched.
