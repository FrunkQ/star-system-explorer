# CC1: Discord Special, corona carriers

Alex, 27 Dec 2026: "design this persons ships for a store pack as a Discord Special ... side job. content we can do while core systems work". Inspired by a talk on Discord; the pictures that came with it were taken for mood only, and no miniature is copied. The person is not named here or in the pack until they have said yes through Alex.

Pack: `store-packs/corona-carriers/` (its README has the ships and the sums). General parts went to `sse.starship-parts`: antimatter flask, square stellarator engine, heat slab. Data only: no kernel or renderer change, no core golden.

## Checked

- Kernel: every ship summed with no gaps. Push with full tanks: 1.0 g and 1.5 g (carriers), 1.2 (lighter), 1.6 (frigate), 1.1 (tender). Each carrier's antimatter lasts 64 days with the projector on, and its blades cover the need at 1,500 K.
- Renderer: every ship lays out with no notes.
- Looked at with `scripts/trailer/craft.mjs` (with the hull detail of PR 1402) on black, without a graphics card.
- Opened in the real Shipyard, all five, from the built app with PR 1402's hulls: no warnings, craft in their bays, every state stands. It showed one fault: two of the racked carrier's slabs folded back over the engines. Mended, with a test that fails without the mend.
- After taking main in (PRs 1397, 1402 and 1400 joined): opened in the Shipyard again, all five, no warnings; both carriers fold the right way.
- The star drive is a rule of its own (YD16's `ftl_rules`), and the two carriers are `nav_ships`. The kernel test plans a crossing of 2 parsecs: 58 days, 55.4 of them at 43 times light and the rest falling to the star; past their flasks they have only the slow way. It also holds the planner's weights and push to what the parts add up to.

## Critics

Two blind critics, nine stills. Both: long carrier awe 6, interest 7; racked carrier 5, 7; lighter 3 to 4; frigate 3; tender 4. Neither found a copy; one felt a loose kinship between the racked carrier and ships in The Expanse and Homeworld.

| Both named | Done |
|---|---|
| Lighter's windscreen a blank slab; black box on its side | three panes in a frame, cabin windows, a flush door |
| Heat panels plain strips; sterns lost in the dark | ribbed slabs on arms; engines paler, bells painted with dark throats |
| Plating reads as stone tiles | plates three times the size on the carriers |
| Frigate's windows stuck-on bars | small ones in a row down each side |
| Red running lights too big and too even | the app's own, mended by YD12a since |

No critic has seen the mends.

## Left

- A cost that climbs with speed waits for cost laws as blocks (YD16, "Left honest").
- Lighters and frigates leave all at once by a state; one by one is "Attach and detach ships".
- The frigate is still the plainest of the five.
