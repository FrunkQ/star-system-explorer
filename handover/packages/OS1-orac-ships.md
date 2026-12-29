# OS1: Orac designs whole ships, and one page on building them

28 Dec 2026, thread "Let Orac design whole ships". Alex, on the Bradford's spinning crew wheels: "need to show people how
to do this in some help file. and make sure orac can so they can just ask an llm to use it to design a ship".

## What was built

- **Orac's kind `ship`** (`packages/agents/src/orac-ship.ts`). He writes a short document: a job for the ship broker
  (`trip`, two worlds or a delta-v), or a `design` to start from, then parts to add, change or remove, a crew `wheel`,
  fit-out and states. He never writes a mass, a push or a spin gravity.
- **The Shipyard's own code does the rest.** `drawUp` sizes tanks and engines from the planner and `ship_sums`;
  `addCrewWheel` clips the wheel on; `placeBuild`, `withFloors`, `movingHits` and `comfortWords` say what is wrong.
  Accept keeps the design through `keep_design`, and Undo withdraws it or puts back what was there.
- **`drawUp` takes `dress`**: what the GM asked for beyond the broker's ship is aboard in every pass of the sizing, so
  the tanks and engines carry it. `brokerDoors` is the one link from the broker to a session, used by the Shipyard too.
- **Problems and warnings.** Sent back to Orac: a part that does not exist, two parts at one end, a loose part, no known
  mass, too little room for the crew, a `must` figure not met, a job the broker cannot do (with its ways out). Shown to
  the GM: comfort, things that would be hit, parts not flown by the year, tech advances, a setting that was brought into
  range, and that changing a design changes every craft built to it.
- **Look-ups** (`shipLookup`): parts by kind, id or plain words, and designs with every part. Read when asked, because a
  history pack alone holds over a thousand stages.
- **Legs that follow from the ship** (`legs`, `packages/renderer/src/landing-legs.ts`, coordinator's ask 28 Dec). Her weight
  where she lands sets how many, her engines how long, her height how far out, by the Apollo lunar module's proportions
  (`palette.legs`, F-OS1-leg-rule). The leg is the For All Mankind landers' braced one, now a base part (`splayed-leg`).
  Apollo's own gear is one fixed piece for its own stage, and the Turnstone's foot is for a craft that lands on its belly,
  so neither fits a ship of any size. A part on a hull with a point called `hang` is held there, not at its middle, so
  this leg can reach below a short tank. `landing-leg` has none and is unchanged: store packs carry their own copy of it.
- **In the Shipyard**: Ask Orac writes in which design is open; Accept opens the ship there (`Workspace.yardAsk`).
- **One help page**: `packages/agents/src/ship-help.json`. Help's "Build a ship" page shows it, and each section is a
  passage on Tars's shelf. Change the words there and both change.

## Checked

- `packages/agents/test/orac-ship.test.ts` (eleven tests, on the real kernel), `orac-handbook.test.ts`, `tars.test.ts`.
- `tests/ui/orac-ship.e2e.mjs`: the whole path in the built app, with a stand-in for the AI. Pictures in project files,
  `sse4/handover-screens/OS1-screens/`.
- **No real AI model has designed a ship yet.** Every test answers as a stand-in, with documents written by hand; the help
  page says so too. The key is Alex's; the first real run should be read for how many look-ups he
  spends before drafting (three a run).

- Four plain requests tried in the built app, answered by the stand-in: a cargo tug, a Mars ship for six with a crew
  wheel, a Moon lander, and a hundred people to Neptune and back with no refuelling. The first three are drawn; the last
  is turned down with the reason and the ways out. What they found, all fixed: two engines stood lopsided or clear of a
  slim tank (now side by side on a tank wide enough for both); the broker's engine was too big for small ships (Orac may
  name one, `trip.engine`); the crew-room rule stopped a lander (`short_stay` makes it a warning).
- **The ship rests while a dialog covers the yard** (`covered` in `ShipBuilder.svelte`). With a turning wheel behind it,
  Orac's draft had not finished after 20 s or more on the cloud's software graphics; at rest it takes about 16 s there,
  for four tries. Not measured on a real graphics card, and no test of its own.

## Left

- Each leg weighs what an Apollo leg did, whatever it holds (F-CM14e-leg-mass). Past eight legs' worth of weight the GM is told.
- Legs that size themselves are Orac's only: by hand, the Shipyard offers the part and the GM sets its sizes.

- Trips are between worlds that go round the chart's star, as the planner flies them: for a moon, Orac is told to ask
  for a delta-v instead.
- The broker fits only engines that have flown with every figure known. A ship with a tech advance's drive is built from
  parts, with `must` to hold it to a delta-v.
- A build that is not kept yet is not visible to Orac: keep it as a design first.
