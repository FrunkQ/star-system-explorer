# FAM1: the For All Mankind fan packs

`store-packs/for-all-mankind-parts` and `store-packs/for-all-mankind`, written by `scripts/for-all-mankind/`. Ruling: `handover/decisions/0020-rulings-during-the-build/2026-12-26-for-all-mankind-fan-pack.md`. What is the show's, ours or left out: the packs' READMEs.

## General, for any pack

- **What a pack's flight logs have on the ground now stands there** (`packages/views/surface/src/held-here.ts`): a base, a lander or a rocket on its pad, with its model as it was on the day in view. It works for any pack with logs counted from the present and craft designs. Worlds are matched by the last key of their address, as the kernel's flights match them: a campaign's Mars has another universe's root in front of it.
- **"Here on this day"** on the landing card lists them, and lands beside the one chosen, facing it. They are on the ground map too.
- A built thing sent to the surface carries the parts of its own that the app's parts pack lacks, so players without the pack see it.
- **Parts on a hub with 8 or 12 ports were drawn sheared**: `facingAxes` (`ship-build.ts`) now squares a part's up to the way its port faces.
- **A winged craft by itself lies on its belly on the ground**; on a rocket it stands (`ground-built.ts`).
- **Domes and tanks among a base's rooms** have their feet carried down on a slope as the rooms have (`roundSkirts`, `ground-built.ts`), so the base stands level.

## Traps

- A log's burn needs `dv_m_s`, `wrecked` is text, and `craft-designs.json` names an assembly by its bare slug.
- The course finder always goes round the Sun the forward way. A date that asks for more than half a turn the short way sends the ship through the Sun; the kernel test refuses any course inside 0.6 AU.

## Golden

- `tests/golden/areas/living.jsonl`, one line: main's own merge skew, not this package. PR 1364 blessed the line before PR 1363's physics was in; both merged on 26 December and main's answer no longer matched. The kernel's answer on the two together is kept (the same line as in PRs 1366, 1367, 1372 and 1374).

## Owed

- Goldilocks is our own hand-made rock. Alex, 26 December: use the app's generated asteroids, mined out, and nothing goes on the store until then. Waits for the digging tools (DG1) and for parts that wear a generated figure (the base maker's thread).
- True on a real graphics card.
- A pack's base stands where its log says, on whatever ground the campaign draws there: at Happy Valley the same spot sloped 40, 29 and 2 degrees in three campaigns. It has a foundation, but the ground is not levelled round it as the base maker's is.
- On the store the parts pack goes up first.
