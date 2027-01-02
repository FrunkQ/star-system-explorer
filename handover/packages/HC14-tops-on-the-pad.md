# HC14: a rocket on its pad has its top

Asked by Alex, 1 Jan 2027 11:06, of two store covers: "show the Saturn V, but it's missing its top sections". The covers were redrawn (Explorers PR 51). The same gap stood in the takeoff list: 170 of the 565 launchers list no fairing in the launch record (GCAT), so most of those stood with an open top.

- `withTop` (`packages/renderer/src/rockets.ts`) is the one place a rocket gets a nose cone its record leaves out. Its size is Falcon 9's for its width, and it is weighed by its area as a recorded one is. The takeoff list and a craft drawn from a `rocket:` id both use it; the second had its own copy, now gone. A craft's drawn fairing therefore changed a little in shape.
- The takeoff panel says so: "Its nose cone is worked out from its top stage."
- None is added where the rocket flew with none (`no_fairing`, with the reason: capsules in the open, Buran, Jupiter-C), nor where the top stage is already a nose. Starship V1 and V2 got a rounded nose in their own hull.
- `whole` names the design that is the same rocket with what it carried. The bare Saturn V gives way to "Saturn V with Apollo" in the takeoff list.
- The Shipyard's rocket list still gives the bare stages, so a craft can be built on top.

Pack: spaceflight-parts 0.1.11 (0.1.10 is PR 1555's).

The launch tables are not in the repo, so `builds/rockets.json` was changed directly, the same way `build_rockets.py` now writes it; the next full rebuild should give the same rows.

Checks: `packages/renderer/test/rockets.test.ts` fails on any rocket in the pack that would stand on a pad with no top and no reason. Pictures: project files `sse4/handover-screens/HC14-screens/`.
