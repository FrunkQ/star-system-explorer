# FL3: the voyage drawn on Voyages' map

Status: fixed 9 Dec 2026, thread "Make flights one planner and one clock", from a fault the trailer thread found on Alex's PC (live site, Voyages, "Mars is picked", data-legs=1, no leg line).

## Cause
Voyages' place picker (TV20) shows the system chart in pick mode by default ("Map"). Only the other picture, "Orbits in a line", drew the voyage's legs (its schematic arcs). The map drew no course at all. In True or 3D, a press on a world also framed it (stepped in to its moons), so even a drawn course in the star's frame would have left the picture. The trailer's runner pressed `[data-place]`, which only exists on the orbit line, so its press found nothing.

## Fix
- The map draws the course the flight computer shows: the course opened "In full", else the recommended one. It uses the kernel's own track (`plan_route` candidate `track`, star frame, metres) and is drawn in the accent whatever the HUD shows. Flat chart: `path.course` on the ships' log-radial scale. True and 3D: a line in the star's frame (`System3D` prop `course`, `data-course` gives its point count).
- On the pick map, a press picks without framing (`SystemChart` prop `pressFrames`, false from `PickMap`). A double press, or "Moons of", still steps in to pick a moon.
- Places at the picked world were listed in every cloud run (Sol, Mars: ten rows after a few seconds). They sit under the map, so a window-height frame can miss them.

## Checks
- `tests/ui/voyage.e2e.mjs`: the flat map draws the course. In True, a world pressed on the map is picked, the frame stays on the star, and the new course draws. Seen red on main's screens (no `path.course`).
- ui:check, ui:test green. Screen: `sse4/handover-screens/FL3-screens/fl3-course-on-the-map.png`.

## Left
- Svelte logs `derived_inert` warnings (about 130 in a Sol visit to Voyages). Unrelated to this fix, owner unknown.
