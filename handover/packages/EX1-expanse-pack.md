# EX1: the Expanse fan pack, first part (tables, designs, factions)

Thread "Build an Expanse fan pack" (8 Dec 2026). Plan `handover/design/SSE4-expanse-pack-plan.md`. Ruling row 2026-12-08-expanse-fan-pack.

## What it adds
- `store-packs/expanse-sol` (`fan.expanse-sol` 0.1.0): 112 named ships as `sse.design/1` stated designs (ids `fan.expanse.<ship>`), 67 places in Sol, 37 factions with SSE3-style tardiness, 33 traffic lanes, an `expanse.faction` tag group, a fan notice and credits.
- `scripts/build-expanse-pack.py` builds the pack from `src/`.
- `crates/sse-kernel/tests/expanse_pack.rs`: the set loads over base-reference and base-tech, `check_set` sums every design with no problem, the Rocinante's delta-v is 3.40 to 3.47 Mm/s (absolute), and the tables agree (faction, home port, one row per design, the Tachi and the Rocinante never both flying).

## Choices
- Sources in Alex's order: RPG, novels, TV. Clashes keep the RPG figure and list the others (`clash`), e.g. the Donnager at 500 m (Core p.164) against 700 m (AB p.34) and 475 m (TV).
- Mass from Core p.115 (500 t corvette, 5,000 t freighter): length cubed through the 45 m frigate meets both within ten per cent.
- Epstein exhaust 5,000 km/s and a mass ratio of 2 are ours (no source gives either). Marked authored.
- Seven ship names from a fan list of TV ships with no other source were left out.

- `crates/sse-pack/pack-contents.json`: `designs` joins the "constructs" row of the pack-kind table (PR 1097 added the key but no label row), so a pack carrying designs is labelled Constructs and parts. Found by `packages/ui-contract/test/pack-label.test.ts` (red on this pack, green with the row).

## Not yet
- Placing places and ships in a universe (plan 6A: a campaign file published with the pack, question 6 to Alex).
- Flying: standing orders and role programs (design "Ships that fly by role", RO1 and RO2, awaiting Alex).
- Parts and shapes in the Yard (EX3), the canon timeline (EX4).

## Gates
- `cargo test -p sse-kernel --test expanse_pack`. Seen red: with the Epstein exhaust set to 6,000 km/s the Rocinante gate failed (4.16 Mm/s); with ship homes `mars` and `earth` (not place ids) the tables gate failed until they named real places.
- `node scripts/pack.mjs check store-packs/expanse-sol`: ok.
- No golden moved.

## EX3a: the Expanse-only parts (pack 0.2.0, 9 Dec)
- `palette.parts`: Epstein drive (engine, mix `deuterium` carrying `water`, thrust 1.2e8 N for the 1,000 t frigate at 12 g, exhaust 5,000 km/s, 3e9 W/kg, rules couches past 3 g (Core p.120) and keep away from the plume, the four `where` answers), PDC, keel rail gun (1 kg slug, Core p.121) and torpedo tube (1 kt burst). Unsourced figures are ours, marked authored.
- `check_set` verdict: the Epstein drive is **Plausible**, not Fictional. Base-tech has no ceiling for exhaust speed at 5,000 km/s or for power per kilogram, and before PR 1114 the energy, jet-power and momentum balances stayed unchecked. The drive now states `fuel_j_per_kg` 1.32e13 J/kg (15 per cent deuterium by mass thrown with water, our ratio), so the energy-pays-exhaust balance can run. The weapons read Real with every figure unjudged, because no mark judges weapon figures. Both were passed to the Yard formats thread; the pack does not fake a verdict.
- Gate `the_expanse_parts_are_judged`: four parts, the Epstein drive's exhaust and power per kilogram judged, its fuel deuterium. Seen red with the power figure renamed.
- Ship builds from these parts (the Yard, EX3b) are next.
