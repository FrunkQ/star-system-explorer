# GW2 the walks as data (guided walks, part 2)

Track GW (`status/guided-walks.md`). Thread "Build guided walks for the front page", 29 Nov 2026.

## What it is
One walk per option of the new front page, and Grow a new system, in `packages/shell/src/documents/walks/`, listed in `guide/walks.ts` in the front page's order. Each step was pressed on the build before it went in, and `tests/ui/walks.e2e.mjs` (added to CI) plays every walk to its end by doing what each step asks, so a walk that the app cannot finish fails the checks.

| Walk | Steps | Notes |
|---|---|---|
| Build a ship | Workshop, Ship builder, Build it for me, where she goes, Draw her up, What can it do? | The end says flying on the clock is not built. |
| Build a world | Build desk, pick Mars, How far out, drag the strip, Undo | Changes the open campaign and undoes it; no example branch yet (design section 9 is unbuilt). |
| Run a game | Run desk, + 1 day, the players' screen | The players' screen opens in its own tab, so the walk stops at opening it. |
| Plan a trip | Route, destination, Keep us safe | No "keep as a voyage" on Route today, so the walk leaves it out. |
| Age the Sun | Look ahead, +20 Gyr, run, drag the slider, a why?, Throw away | Says the worlds' temperatures do not follow in a look-ahead yet (TP11 part 2). |
| Send a postcard | Earth, Open, Globe, (light step held), photograph, Keep as postcard, Postcards, open it, Send, link or file | The light step `needs: ["globe-bands"]` and is left out until the globe draws other bands. An Earth postcard carries its world, too much for a link ("send it as a file"), so the step offers the link or the file. |
| Zoom all the way out | from GW1 | |
| Ask why | Earth, a why?, Science depth, Ask, Tars, a question | Without a linked model Tars answers from SSE's own pages; the end says so. |
| Land on a world | right-click Mars, Land on Mars, a landmark, Dusk, Land | Stops at Land: walking about wants a look on a real GPU first. |
| Grow a new system | seed, Grow it, How it formed, Add to the campaign | Some seeds grow no worlds and say why; the step counts either result. |
| Find tonight's story | held, not shipped | See faults. |

## Guide system changes found by writing the walks
- A modal dialog makes the rest of the page inert, so the walk's layer moves into the open modal dialog and back (Ask, Make a system). The component's own node stays put; the layer is removed by hand at the end.
- A control scrolled out of its panel is scrolled into view (the editing strip sits below the card's fold).
- Gesture `menu` (right-click, or press and hold on touch) for object menus.
- The walk marks the control it points at with `data-walk-target`, which the browser test presses.
- A walk that opens the Solar System starts once the Solar System is on the chart, so a quick first press is not undone by the door.
- The walk's class is `guide-walk` (the landing screen's walk pad already uses `.walk`).

## Faults found on the way (told to the coordinator, not fixed here)
1. **Stories in the Solar System shows the sample campaign's stories.** Story finder in the Solar System lists "A garden world", "Ruins of someone who came before" and "Danger where people live" on `body:3` (Mars's address in Sol), from authored tags "set by event ..." that belong to Kestrel's facts. So Find tonight's story is held: a walk there would teach something false. (Fixed 22 Dec 2026, `U8.md`; the walk ships as `find-a-story`.)
2. **Land on Mars shows an invented landscape.** Mars's landmarks are generated names ("Thuis Crater", "Mount Telhalpeak"), not Olympus Mons or Valles Marineris. The walk lands on Mars because Land works, but a visitor may take the names as real.
3. **Route has no way to keep a course as a voyage** (the proposal's walk assumed one).

## Checks
- `node tests/ui/walks.e2e.mjs`: all ten walks finished on the build, Done ends each (inside a dialog too); `node tests/ui/guide.e2e.mjs` still passes; `node --test packages/ui-contract/test/guide.test.ts` (every walk well formed and listed); `npm run ui:check` clean.
- Screenshots of every step: project files `sse4/handover-screens/GW2-screens/`.
- Not pressed yet: the phone for walks other than Zoom, and the live site on a real GPU (Land's ground view, True).
