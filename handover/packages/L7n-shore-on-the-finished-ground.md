# L7n: the finished ground draws the sea's edge

30 Dec 2026. Core lane.

**Seen.** From 3 km over Ixora's coast (6.97 S, 65.70 E, midday) the near sand carried a net of thin orange lines, ending
at a straight edge, with grey sand and a stepped shore beyond.

**Cause.** On a generated world a tile's cover was made water where the plate history's ground lay below the datum. The
generated detail, craters and landforms came after, so they lifted a shallow sea's floor out of the water (up to 57 m
there) and dipped low shores under it, and the cover stayed as it was. The renderer then drew sand and sea over one
another. Old: it came with the plate history (S2), not with the coasts' wander (L7k).

**Mend.** `Atlas::under_sea` asks the finished ground, in the tile build and in a point's reading. Ground below the sea is
wet where the plate history's ground stands no higher than the detail does; a pit or valley cut in higher land keeps the
sea out. Heights do not move. The climate's coarse grid and the weather read ground without detail, so they do not move.

**Check.** `the_sea_ends_where_the_ground_rises` (128 tiles): no sea over ground above the datum, no dry ground below it
beside the sea. Without the mend, 91 samples of sea stand high. `lakes_fill_their_basins_to_their_level` drops its
exception for water away from a lake.

**Stored answers.** Core line 161 and `landforms` line 14: a generated Earth's seas change by 5 cells of 318,521.
`ground` line 12: a fixture point 61 m up, once "under a liquid", is ground to stand on. `surface-cover`: one tile.

**Left.** A coarse tile carries less detail, so its shore differs a little from a finer tile's, as its heights do.

## The step where two faces of the grid meet

**Seen.** A thin dark line at a cube corner on Samsa VI, where heights stepped about 70 m.

**Cause.** Between plate cells the ground is read from the four cells round a place. Past its own edge a face looked for
the cell nearest to where its next one would lie. The grid's rows bend at the edge, so near a corner of the cube that was
a row off, and the two faces read different cells for the same place: up to 253 m apart on a generated Earth.

**Mend.** `corners_near` takes the cell just over the edge in the same row. At a cube's corner three faces meet and no
fourth cell exists; all three take the same one of theirs again. `faces_meet_without_a_step` holds it under 1 cm
(12 edges, 2,000 places each). The plate history, the wear and which cells are neighbours do not change.

**Stored answers.** Core line 161 again (one move for both), `landforms` lines 6, 8, 10, 12 and 14, `surface-cover`,
`surface-plates` and `surface-wear`.
