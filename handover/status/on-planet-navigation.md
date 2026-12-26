# Status: on-planet navigation by map (NAV)

Owner thread: "Build on-planet navigation by map" (Opus, from 7 Dec 2026), which edits this file. Alex 7 Dec 2026: the
zoom to the ground is "great on a GM view... for GMs 'scouting for locations'", players "need to land"; "we need PoIs
being generated and... once on the surface... showing the surface map you can click on the map to visit that area/the
poi. Just 'on planet navigation' - see if it keeps up"; then "earth will likely take longer to return than a moon -
that is fine - be honest and show progress bars if needed. don't LOCK the UI. once it has been generated it can be
saved alongside - pois are worth saving for fast access again. And any metadata that will allow quick surface gen again."

| Package | State | Log |
|---|---|---|
| NAV1 points of interest, the map on the ground, the jump, and the hop times | merged (PR 1079, 8 Dec) | packages/NAV1-on-planet-navigation.md |
| NAV2 the jump stands you there with no descent | built in the same PR, on the way down's ground arrival (`Place.site.arrive`, `groundPlace`, `ctx.goPlace`, `mayScout`; thread "Build the way down from orbit"), merged first (PR 1060) | packages/NAV1-on-planet-navigation.md |
| NAV4 hop time on a real GPU (Alex's PC) | to do: headless software WebGL makes a hop 8 to 9 s against 2 to 3 s of kernel work | |
| NAV3 points kept across reloads | waits on the kept-results store: region scans and cave surveys become kept stages (`ground.region`, `surface.caves`), saved in local saves by KR3; nothing to build here. Kept stages landed (`ground.site`, `surface.caves`, PR 1071), so a return visit is a store lookup; KR3 not started | |
| NAV5 places a GM marks by hand (V3 gaps 3 and 9) | built (this PR), on the collapse engine's R0b `make_thing` | packages/NAV5-named-places.md |
| FP1 "Find a place": every kind of land a world has, in place of "Find a jungle" (thread "Find a place of any biome") | built, 26 Dec 2026 | packages/FP1-find-a-place.md |

## Boundaries
- No new point-of-interest generator: every point is a feature the kernel already labelled (GU3d labels, the survey
  register, region scans, rivers, cave openings). Discovery (what a party has found) is the collapse engine's keep op.
- The map press is the one "go to this place" command (the way down's entry), never a private path into Land.
- Who may jump is the one permission check's "scout" role (GM by default).
- DN8 (Chart on the way down, one zooming map) may absorb the map later; until then it is an overlay on Land.
