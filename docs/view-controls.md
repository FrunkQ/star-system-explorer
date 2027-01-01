# The view controls at every scale

Made from the screens' own control specs by `tests/ui/view-controls-page.ts`; do not edit by hand (`node tests/ui/view-controls-page.ts --write`).

## What each switch means, everywhere

- **View style** says how a place is drawn. **Chart** is the diagram: readable marks, names and lines on the chart room's paper; **Chart 2D** is flat, from straight above; press Chart again for **Chart 3D**, the same chart turned in space, and again to lay it flat. A level with only one of them keeps it. **True** draws what is really there in light: surfaces, stars, gas, dust, against black space. **Wireframe** is coming with the view styles.
- **Seen from** sets where the camera sits in a view that turns: **Above**, **Tilted**, **Edge-on**, or **Free** (drag to turn, as you like). A view drawn flat is always seen from above.
- **Scale** is **Readable** (sizes and distances squeezed so everything can be read at once) or **Real** (everything in true proportion, so small worlds become points and gaps become huge).
- **HUD** lays names, orbit lines, rings and outlines over the picture: one layer, the same over every style a view draws (one render engine design 19). **Off** leaves a photograph; **Names**, **Names and lines** or the pick-list choose what shows, from one list of elements in one order, each offered at the levels where it means something. A view that draws its elements one by one lists them below; the others still draw their HUD as one piece. Pack overlays (a hex grid, territory) draw only with HUD on.
- **Band** is the light the place is seen in: **Visible**, **Infrared**, **Ultraviolet**, **X-ray**, **Radio**, or **Mag** (the magnetic field), and last **Composite**: several bands laid into one picture, as observatory press images are, chosen from a tick list with presets (each band scaled to its own brightest; the legend lists every layer and its colour). A band other than Visible is mapped (it has no colour to see) and says how. A player's seat only gets the bands its ship's sensors carry, in Composite too; a phone lays at most two bands at once.

The rule (Alex, 23 Nov 2026): one set of controls, and similar levels of drawing at every scale, from the cosmic web to a lava tube. Where a switch is not offered yet, the app says why on the switch itself, and the same words are below.

## What each screen offers today

✓ is offered. —n is not offered yet, for reason n below. Seen from, Scale and Band are as offered in the screen's turning style (Chart 3D or True) where it has one.

| Scale | Screen | Chart 2D | Chart 3D | True | Wireframe | Seen from | Scale | HUD (every style) | Visible | Infrared | Ultraviolet | X-ray | Radio | Mag | Composite |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Web and Filament | Cosmic web | ✓ | ✓ | ✓ | ✓ | Above, Tilted, Edge-on, Free | Readable, Real | Grid and scale rings, Structures, Life | ✓ | —1 | —2 | —3 | —4 | —5 | —6 |
| Galaxies nearby | Galaxies nearby | ✓ | ✓ | ✓ | ✓ | Above, Tilted, Edge-on, Free | Readable, Real | Names, Grid and scale rings, Paths of motion | ✓ | —1 | —2 | —3 | —4 | —5 | —6 |
| Galaxies nearby | Halo cells | ✓ | —7 | —8 | —9 | Above | Readable | always labelled | ✓ | —1 | —2 | —3 | —4 | —5 | —6 |
| Galaxy | Galaxy chart | ✓ | ✓ | ✓ | ✓ | Above, Tilted, Edge-on, Free | Readable | Names, Grid and scale rings, Paths of motion | ✓ | ✓ | ✓ | ✓ | ✓ | —10 | ✓ |
| Local stars | Sector map | ✓ | —11 | —12 | —13 | Above | Readable | as one piece | ✓ | —1 | —2 | —3 | —4 | —5 | —6 |
| Between stars | Voyages | ✓ | —14 | —12 | —13 | Above | Readable, Real | always labelled | ✓ | —1 | —2 | —3 | —4 | —5 | —6 |
| System | System chart | ✓ | ✓ | ✓ | ✓ | Above, Tilted, Edge-on, Free | Readable, Real | Names, Grid and scale rings, Paths of motion, Unsurveyed, Tracks, Flight, Why? | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Sky from a world | Window | —15 | —15 | ✓ | —13 | Above, Tilted, Edge-on, Free | Readable | as one piece | ✓ | ✓ | —2 | —3 | —4 | —5 | —16 |
| World | Body (globe) | —17 | ✓ | ✓ | ✓ | Above, Tilted, Edge-on, Free | Readable, Real | Grid and scale rings | ✓ | —18 | —18 | —18 | —18 | ✓ | ✓ |
| On the ground | Land (surface) | —17 | ✓ | ✓ | ✓ | Free | Real | Names, Grid and scale rings, Trajectory, Horizon, Landing, Outside, Depth | ✓ | —19 | —19 | —19 | —19 | —20 | —6 |
| Inside a world | Cutaway | ✓ | —21 | —12 | —13 | Above | Readable, Real | as one piece | ✓ | —1 | —2 | —3 | —4 | —5 | —6 |
| Side by side | Size comparison | ✓ | ✓ | ✓ | ✓ | Above, Tilted, Edge-on, Free | Readable, Real | always labelled | ✓ | —1 | —2 | —3 | —4 | —5 | —6 |
| Down a lava tube | Caves | not built yet: the kernel's lava tubes (survey_caves) drawn underground come after the walk |

### Why a switch is not offered

1. Infrared (heat light) is not drawn here yet.
2. Ultraviolet is not drawn here yet.
3. X-ray is not drawn here yet.
4. Radio is not drawn here yet.
5. Mag (magnetic field) is not drawn here yet.
6. Composite needs two bands drawn here.
7. Galaxies nearby turns the galaxies round home.
8. Galaxies nearby draws them in True.
9. Galaxies nearby draws them in Wireframe.
10. The galaxy's magnetic field is not drawn yet.
11. The sector map is a flat hex grid.
12. True is coming: the photoreal views are held for now.
13. Wireframe is coming with the view styles.
14. Voyages are charted flat for now.
15. The window shows the real sky: True draws it.
16. Composite is coming to this view: it draws one band at a time for now.
17. No flat chart here yet: its chart is always turned.
18. The globe is drawn in visible light for now.
19. The ground is drawn in visible light for now.
20. The field at the ground is not drawn yet: the Globe's Mag shows the world's field.
21. The cutaway is a slice: it is drawn flat.
