# HC13: low wings on the Shuttle and its kin

Asked by Alex, 30 Dec 2026 13:30: "space shuttle wings are in line with its under hull. You have them placed like a plane".

The wings were clipped at 90 and 270 degrees round the hull, which is halfway up it. `low_wing` in `scripts/spaceflight/form_kit.py` now works out where a level wing sits so its underside meets the belly, in the terms the Shipyard already has (`clock_deg`, `out_m`, `turn_deg`), so nothing new was needed in the build format. A rocket's `extras` may now carry `out_m` and `turn_deg` too.

Changed: the Space Shuttle orbiter, Buran, the Shuttle on its tank, Energia with Buran, and in For All Mankind the Pathfinder and third generation shuttles and the Polaris spaceplane (black tiles beneath, so it comes home belly first as well). The wings' roots run further into the hull, so their ends stay inside it where it rounds under. Looks only: no mass or figure changed.

Left alone: BOR-4 (its real wings stand up from the belly's edges, and it is drawn with plain plates), and every invented ship.

Packs: spaceflight-parts 0.1.6, for-all-mankind-parts 0.1.5. Alex uploads them, spaceflight-parts first.

Check: `packages/renderer/test/rockets.test.ts` measures the drawn wings' underside against the belly. Pictures: project files `sse4/handover-screens/HC13-screens/`.
