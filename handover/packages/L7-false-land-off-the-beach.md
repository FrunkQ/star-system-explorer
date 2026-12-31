# L7: false land off the beach at Starbase and Cape Canaveral

30 Dec 2026, thread "Fix speckled clouds and flat land from space". Seen from 2 km up at Starbase on the PC: a long thin
orange sliver lying on the sea.

**Cause.** The laser surveys (Texas 2006, Florida 2007) flew on past the beach and measured the waves: patches 0 to 0.25 m
high over water 2 to 7 m deep. `build-real-detail.py` keeps every place on its own side of sea level when it rounds to
whole metres, so those patches became land 1 m high: a spit 1.2 km long 3 km north of Starbase, and a saw edge along the
whole of Cape Canaveral's beach (about 10 km2 in the source).

**Mend.** `waves_off`: near sea level, within a kilometre of open deep water, no beach between, is the sea's surface. The
bed is carried from the nearest measured bed up to the shore. Open water is deep water wider than a channel, so lagoons,
marshes and the ship channels keep what they had. Both coasts are packed again from the same source tiles; before the
change the script gives the old Starbase files byte for byte.

**At 76 m:** 244 samples of false land gone at Starbase, 1,108 at the Cape. No sample went from sea to land, and none that
stood 2 m or more was lost. Gate: `a_world_holds_more_than_one_patch` (red on the old files).

**Left.** The Laguna Madre behind South Padre Island is a chequer of straight bars, 1 m up and 1 m down: its coarse source
wavers a few centimetres about sea level. Water that shallow needs a real chart of its bed.
