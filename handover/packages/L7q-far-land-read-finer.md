# L7q: the land out to the horizon read finer

31 Dec 2026, thread "Fix speckled clouds and flat land from space". From the takeoff film at about 90 km up off Cape
Canaveral: far coasts ran in long straight edges, and a flat green triangle stood in the sea where the Bahamas are.

Past the far ground (120 km from the site) the ground view laid the world's own map, a sample every 40 km on Earth, whatever
height the eye was at. It still does, at once; then it reads the same land at a level that suits the grid (7 km from 90 km
up, 12 tiles or so), on a grid twice as fine, and puts that one mesh in the map's place (`readWide` in `Surface.svelte`).
Nothing waits for it. A part that can't be read leaves the map as it was. Only flights, takeoffs and high peaks see so far.

Seen: the film's own view at 94 km before and after, in software drawing at the simplest quality (project files,
`sse4/handover-screens/L7q-screens/`). The triangle is an island with shallows round it. No test holds this. Not timed:
reading the tiles, and laying the finer mesh (one piece of work on the page).
