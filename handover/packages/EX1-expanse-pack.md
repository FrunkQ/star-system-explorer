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
- Freighter, shuttle and odd-hull builds (wait for the Yard's freighter parts), the canon timeline (EX4).

## Gates
- `cargo test -p sse-kernel --test expanse_pack`. Seen red: with the Epstein exhaust set to 6,000 km/s the Rocinante gate failed (4.16 Mm/s); with ship homes `mars` and `earth` (not place ids) the tables gate failed until they named real places.
- `node scripts/pack.mjs check store-packs/expanse-sol`: ok.
- No golden moved.

## EX3a: the Expanse-only parts (pack 0.2.0, 9 Dec)
- `palette.parts`: Epstein drive (engine, mix `deuterium` carrying `water`, thrust 1.2e8 N for the 1,000 t frigate at 12 g, exhaust 5,000 km/s, 3e9 W/kg, rules couches past 3 g (Core p.120) and keep away from the plume, the four `where` answers), PDC, keel rail gun (1 kg slug, Core p.121) and torpedo tube (1 kt burst). Unsourced figures are ours, marked authored.
- `check_set` verdict: the Epstein drive is **Plausible**, not Fictional. Base-tech has no ceiling for exhaust speed at 5,000 km/s or for power per kilogram, and before PR 1114 the energy, jet-power and momentum balances stayed unchecked. The drive now states `fuel_j_per_kg` 1.32e13 J/kg (15 per cent deuterium by mass thrown with water, our ratio), so the energy-pays-exhaust balance can run. The weapons read Real with every figure unjudged, because no mark judges weapon figures. Both were passed to the Yard formats thread; the pack does not fake a verdict.
- Gate `the_expanse_parts_are_judged`: four parts, the Epstein drive's exhaust and power per kilogram judged, its fuel deuterium. Seen red with the power figure renamed.
- Part masses (ours, authored): drive 100 t at its 8 m size (scales with volume, as thrust does), PDC 3 t, rail gun 30 t, torpedo tube with four torpedoes 4 t. The weapons' round masses are `slug_kg` figures: the sums read a part's `mass_kg` as the part's own mass, so a 50 g round had been the PDC's whole mass.

## EX3b: warships and ice haulers built from parts (9 Dec)
- 62 designs become `made.build` recipes (`hull()` in the script): every frigate, destroyer, cruiser and battleship, and every ice hauler. The other 50 (freighters, shuttles, odd hulls) stay stated until the Yard's sets bring freighter parts.
- Warship plan: base palette `habitat-10m` crew decks (0.45 of the length, radius length/13) with a docking port, a `tank-10m` of water holding the ship's own dry mass, the Epstein drive sized for the class push, and its guns on the hull (PDC count, tubes, one spinal or two turret rail guns from the roster). Crew decks carry 50 g/cm2 of shield (armour, ours).
- Ice hauler plan: small crew decks, a truss spine, a tank of ice a little over half the length and a twelfth of it across (cargo and reaction mass both), the drive sized for 0.5 g with the tank full; 10 g/cm2 shield.
- The script solves dry mass, water and drive size from an estimate of the kernel's sums. Checked: the kernel lands within 0.1 per cent (Rocinante 490 t dry, 980 t wet, 12.0 g; Donnager 176 kt dry; Canterbury 2.1 kt dry, 189 kt full of ice at 0.5 g).
- After PR 1114 (stores) every build also carries a liquid deuterium tank, since the drive's mix needs one (`no_store` gap otherwise): 15 per cent of the mass thrown, as `fuel_j_per_kg` states, at the sheet's 163.5 kg/m3. A hauler carries enough to throw a fifth of its ice.
- `structure_t` is not used: on a build it stands in for the kind-massed structure (habitat, tank walls, truss), so armour put there replaced the hull instead of adding to it.
- Gates: `the_rocinante_flies_on_the_packs_figures` now reads the build (dry 450 to 550 t, wet over dry 1.95 to 2.05, 11.5 to 12.5 g, delta-v 3.40 to 3.47 Mm/s); `the_warships_and_haulers_are_built_from_parts`: 62 builds, no gaps, each within 2 per cent of its class push. Both seen red with the drive sized 30 per cent too big. The stack gains base-parts (the builds use its palette).
