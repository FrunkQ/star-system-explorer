# TS1: seas and lakes that are landforms stand level

31 Dec 2026. No stored golden answer moves; one is added, the new block's own reach line.

**Seen.** Putting docks on Titan (WC1): the methane was drawn at the datum, while the land at its edge lay 290 to 640 m
under it, or 345 m over it with no depth of liquid at all. No beach, and nowhere for a dock.

**Cause.** A lake of the hydrocarbon regime (`regime_features` in base-surface) and a carbon world's tar sea are round
regime landforms whose cover is a liquid. The cover was painted over the disc on whatever ground was there. Nothing said
where the liquid stood, so the tile's `lake_dm` was empty and the renderer took the sea's level, the datum.

**Mend.** `crates/sse-surface/src/pools.rs`. Any round regime landform whose cover is water, magma or hydrocarbon is a
pool, on any world:
- Its level is the lowest broad ground on its rim, where it would run out. Pools near enough for their banks to meet are
  one body at one level. Titan's real seas share a level while smaller lakes stand hundreds of metres higher (Hayes et al.
  2017), so each body has its own.
- The ground is settled last, after craters, stamps and valleys: a bowl under the level, the land as it was at 1.6 half
  widths, a bank between (code block `sse.landform.shore_profile`). The GM's own pins and ranges stay as laid.
- It is wet where the finished ground is under the level, so the ground draws the shore: bays, headlands, islands.
- `lake_dm` holds the depth to that level, exact to the decimetre, so every reader of lakes has it with no change.
- Every reader of heights (tiles, paths, stamps) goes through the one `TileLandforms::settled`.
- A tar sea had no depth (0 m). It now has Titan's range, 50 to 200 m: a fudge, row TS1-pool-shores.

**Check.** `a_pool_meets_its_shore_at_its_own_level`: on Titan (both survey levels) and a carbon world, at two scales, all
liquid stands at a pool's level, neighbours in liquid agree, and no land beside it is lower. Titan: 15 pools in 11 bodies,
0.80% of the world, no bank steeper than 0.03. Carbon world: 96 pools in 83 bodies, 3.2%.

**Left.** The climate and the weather still read Titan as having no sea: their coarse ground never knew these lakes.
A generated world whose lakes come from the quick sketch alone (no survey) is unchanged.
