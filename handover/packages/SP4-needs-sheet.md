# SP4 app side: the "this needs" sheet

Track SP (store packs design section 5). Built 30 Nov 2026 by the thread "Build store packs in the app". The store
half (Explorers `GET /api/v4/resolve`, D-105, contract C-09) landed in Explorers 0.74.0.

## What was wrong

A pack that needed another pack the stack lacked was simply refused by the kernel ("requires X, which is not lower in
the stack"), and the GM had to find X on Explorers, open it, add it, and try again, once per need, in the right order.

## What it does

- `packages/ui-contract/src/pack-needs.ts`: `unmetNeeds(pack, stack)` (its `requires` and `suggests` that nothing in
  the stack meets, by id); `askPlan(needs)` asks Explorers' resolve route once and keeps only packs whose `metaUrl` is
  an Explorers V4 listing (`explorersUrl`, the same rule as any Explorers link); `fetchPlanned(plan, stack)` fetches
  each planned pack not already in the stack, bottom first, through `fetchExplorers` (listing sha, header sha, our own
  digest) and also checks it is the file the plan named (same sha256, same id and version). The first that fails
  stops it and is named. `sheetWords` gives "Kestrel needs 2 more packs, 5.2 MB".
- The Open door (`App.svelte`): opening a pack with unmet needs shows the sheet above the kernel's check: each pack it
  would fetch with maker, licence, price, size and "withdrawn from Explorers by its maker" when not listed; what nobody
  has published, by name and reason; that the plan was cut at Explorers' limits; the suggestions, named but not
  fetched. "Fetch them and check" fetches them all, then runs the existing preview over the whole lot; Add then adds
  the fetched packs below the one that needed them ("Add it and the 2 it needs").
- Suggest, never refuse: Explorers down or a missing need is said in words; nothing here blocks the pack beyond what
  the kernel already refuses.

## Checks

`packages/ui-contract/test/pack-needs.test.ts` (injected fetch): a ship pack brings its parts pack; a link off
Explorers is never kept; a file whose sha differs from the plan, from its own listing, or that is another version
stops there and says which; Explorers down or answering nonsense is said in words. Seen red with the Explorers-only
filter and the plan-sha comparison removed (2 of 4 fail), green with them back.

No goldens move; no kernel change.

## Not done here

Price is always "free" until paid packs (SP10). Ticking suggestions to fetch them too is left for SP6's Packs screen.
