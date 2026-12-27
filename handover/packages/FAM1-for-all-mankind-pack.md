# FAM1: the For All Mankind fan packs

`store-packs/for-all-mankind-parts` and `store-packs/for-all-mankind`, written by `scripts/for-all-mankind/`. Ruling: `handover/decisions/0020-rulings-during-the-build/2026-12-26-for-all-mankind-fan-pack.md`. What is the show's, ours or left out: the packs' READMEs.

## General, for any pack

- **What a pack's flight logs have on the ground now stands there** (`packages/views/surface/src/held-here.ts`): a base, a lander or a rocket on its pad, with its model as it was on the day in view. It works for any pack with logs counted from the present and craft designs. Worlds are matched by the last key of their address, as the kernel's flights match them: a campaign's Mars has another universe's root in front of it.
- **"Here on this day"** on the landing card lists them, and lands beside the one chosen, facing it. They are on the ground map too.
- A built thing sent to the surface carries the parts of its own that the app's parts pack lacks, so players without the pack see it.
- **Parts on a hub with 8 or 12 ports were drawn sheared**: `facingAxes` (`ship-build.ts`) now squares a part's up to the way its port faces.
- **A winged craft by itself lies on its belly on the ground**; on a rocket it stands (`ground-built.ts`).
- **Domes, tanks and masts among a base's rooms** each stand on their own made ground on a slope, as the rooms do since BM1's stepped floors (`looseFeet`, `ground-built.ts`; a chunk of their own in `ground-levels.ts`).

- **Its ships have real shapes and surfaces** (parts pack 0.1.1, HC10): `scripts/for-all-mankind/forms_fam.py`, looks only.

- **The wheels turn**: the Polaris hotel (3.5 rpm, 0.92 g), Phoenix (2.25 rpm, 0.38 g) and the space port (2.68 rpm, 0.38 g) stand in a "turning" state (YD19b). Phoenix's and the port's rates are ours. The sums give every crew room the wheel's radius, so the lounge at the hub reads too heavy.

## Traps

- A log's burn needs `dv_m_s`, `wrecked` is text, and `craft-designs.json` names an assembly by its bare slug.
- The course finder always goes round the Sun the forward way. A date that asks for more than half a turn the short way sends the ship through the Sun; the kernel test refuses any course inside 0.6 AU.

## Owed

- USS Bradford's crew wheels turn while its hull does not: add this once the attach thread's spinning sections are in main (its words, tried on the Bradford): `{"id":"turning","name":"Crew wheels turning","sections":[{"parts":["arm-1-1","arm-1-5"],"spin":{"felt_g":0.38,"axis":[1,0,0]}},{"parts":["arm-2-3","arm-2-7"],"spin":{"felt_g":0.38,"axis":[-1,0,0]}}]}` and a "still" state. Then drop `radius_m` from Phoenix, Polaris and the port: each room's own floor is measured.
- A grown craft (`sse.assembly/1`) carries no states, so the history pack's own pictures of Phoenix and the port do not turn.
- Goldilocks is our own hand-made rock. Alex, 26 December: use the app's generated asteroids, mined out, and nothing goes on the store until then. Waits for the digging tools (DG1) and for parts that wear a generated figure (the base maker's thread).
- True on a real graphics card.
- A pack's base stands where its log says, on whatever ground the campaign draws there: at Happy Valley the same spot sloped 40, 29 and 2 degrees in three campaigns. It has a foundation, but the ground is not levelled round it as the base maker's is.
- On the store the parts pack goes up first.
