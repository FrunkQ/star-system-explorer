# FA1 Find anything in the campaign

Thread "Find any planet or construct anywhere". Alex, 31 Dec 2026 (00:31 UTC): SSE3 "had the ability to find any planet or any construct from the rail at the side anywhere, we should definitely have that capability. Within the new version, perhaps packaged differently, but I'll leave that to you."

## What changed
- Find is the last of the rail's fixed group, at every level and desk (key `/`), and opens the one Picker beside the button. The level line's "Find…" opens the same list. No second search.
- `packages/ui-contract/src/find-index.ts`: the whole campaign by system, from one scene read at the universe's root and one `ships_at`. It holds stars, planets, moons, belts, ships and stations with what each is doing now ("orbiting Mars"), places on the ground, what is between the stars, and the worlds of systems that packs carry and nobody has opened (from their sheets).
- Browsing: the system in view first, then the others folded with everything in them. Typing searches all of it, exact names first. The kind chips count all of it. `#` tags are offered for the whole campaign.
- A press goes straight there (`goToThing` in App.svelte, command `go_to_thing`): a world to its own level; a craft in space to the picture beside it; a craft or place on the ground to standing 60 m from it; a pack's world by opening its system, then going to it.
- Players' screens: the same Picker on the bar and the rail from Look up, listing only the seat's own scene. A press selects it on their screen. Nothing on Watch or stand-by.
- Fixed on the way (`player-system.ts`): a ship the GM added in orbit counted as a planet of unknown place on players' screens, so its name stood in "Position not known" and choosing it opened its world's frame, where 3D draws no ships. Rings, belts and moons of unknown place now have their right kind.

## Settled here
- The fixed group grew from three to four (design 17.10 said it never changes); Alex asked for the rail by name.
- A base and the ground place made for it, with the same name on the same world, are one entry.
- Where the craft are is asked of the first system that can answer: one with no star mass or age refuses `ships_at`.
- Picking a kind chip lasts until the list closes, so an old choice never hides what is looked for next.

- The rail is one Tab stop with the arrows along it (`chart-grammar/src/one-stop.ts`), the toolbar pattern the card's tags use. The fourth tool had made Mass one Tab press too far from a world in Firefox (`shell.e2e.mjs` allows 36).

## Not done
- A player at Roam cannot step from Find to another system: their screen holds only the system sent.
- True pictures were drawn on the cloud's software renderer; not looked at on Alex's PC.

## Checks
`tests/ui/find-anywhere.e2e.mjs` (all of the above on the built app), `players-ships.e2e.mjs` (a ship not told of cannot be found), `find-index`, `picker` and `player-system` unit tests. Pictures: project files `sse4/handover-screens/FA1-screens/`.
