# The view controls at every scale

Made from the screens' own control specs by `tests/ui/view-controls-page.ts`; do not edit by hand (`node tests/ui/view-controls-page.ts --write`).

## What each switch means, everywhere

- **View style** says how a place is drawn. **Chart** is the diagram: readable marks, names and lines on the chart room's paper. **3D** turns the same diagram so you can look at it from any side. **True** draws what is really there in light: surfaces, stars, gas, dust, against black space. **Wireframe** is coming with the view styles.
- **Seen from** sets where the camera sits in a view that turns: **Above**, **Tilted**, **Edge-on**, or **Free** (drag to turn, as you like). A view drawn flat is always seen from above.
- **Scale** is **Readable** (sizes and distances squeezed so everything can be read at once) or **Real** (everything in true proportion, so small worlds become points and gaps become huge).
- **HUD** lays names, orbit lines, rings and outlines over the picture: one layer, the same over every style a view draws (one render engine design 19). **Off** leaves a photograph; **Names**, **Names and lines** or the pick-list choose what shows, from one list of elements in one order, each offered at the levels where it means something. A view that draws its elements one by one lists them below; the others still draw their HUD as one piece. Pack overlays (a hex grid, territory) draw only with HUD on.
- **Band** is the light the place is seen in: **Visible**, **Infrared**, **Ultraviolet**, **X-ray**, **Radio**, or **Mag** (the magnetic field), and last **Composite**: several bands laid into one picture, as observatory press images are, chosen from a tick list with presets (each band scaled to its own brightest; the legend lists every layer and its colour). A band other than Visible is mapped (it has no colour to see) and says how. A player's seat only gets the bands its ship's sensors carry, in Composite too; a phone lays at most two bands at once.

The rule (Alex, 23 Nov 2026): one set of controls, and similar levels of drawing at every scale, from the cosmic web to a lava tube. Where a switch is not offered yet, the app says why on the switch itself, and the same words are below.

## What each screen offers today

✓ is offered. —n is not offered yet, for reason n below. Seen from, Scale and Band are as offered in the screen's turning style (3D or True) where it has one.

| Scale | Screen | Chart | 3D | True | Wireframe | Seen from | Scale | HUD (every style) | Visible | Infrared | Ultraviolet | X-ray | Radio | Mag | Composite |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Cosmic web | Cosmic web (foam) | ✓ | ✓ | ✓ | ✓ | Above, Tilted, Edge-on, Free | Readable, Real | Structures, Life | ✓ | —1 | —2 | —3 | —4 | —5 | —6 |
| Galaxies nearby | Galaxies nearby | ✓ | ✓ | ✓ | ✓ | Above, Tilted, Edge-on, Free | Readable, Real | as one piece | ✓ | —1 | —2 | —3 | —4 | —5 | —6 |
| Galaxy | Galaxy chart | ✓ | ✓ | ✓ | ✓ | Above, Tilted, Edge-on, Free | Readable | Grid and scale rings, Paths of motion | ✓ | ✓ | ✓ | ✓ | ✓ | —7 | ✓ |
| Local stars | Sector map | ✓ | —8 | —9 | —10 | Above | Readable | as one piece | ✓ | —1 | —2 | —3 | —4 | —5 | —6 |
| Between stars | Voyages | ✓ | —11 | —9 | —10 | Above | Readable, Real | always labelled | ✓ | —1 | —2 | —3 | —4 | —5 | —6 |
| System | System chart | ✓ | ✓ | ✓ | ✓ | Above, Tilted, Edge-on, Free | Readable, Real | Names, Grid and scale rings, Paths of motion, Unsurveyed, Tracks, Flight, Why? | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Sky from a world | Window | —12 | —12 | ✓ | —10 | Above, Tilted, Edge-on, Free | Readable | as one piece | ✓ | ✓ | —2 | —3 | —4 | —5 | —13 |
| World | Body (globe) | ✓ | —14 | ✓ | ✓ | Above, Tilted, Edge-on, Free | Readable, Real | as one piece | ✓ | —15 | —15 | —15 | —15 | ✓ | ✓ |
| On the ground | Land (surface) | ✓ | ✓ | ✓ | ✓ | Free | Real | as one piece | ✓ | —16 | —16 | —16 | —16 | —17 | —6 |
| Inside a world | Cutaway | ✓ | —18 | —9 | —10 | Above | Readable, Real | as one piece | ✓ | —1 | —2 | —3 | —4 | —5 | —6 |
| Side by side | Size comparison | ✓ | ✓ | ✓ | ✓ | Above, Tilted, Edge-on, Free | Readable, Real | always labelled | ✓ | —1 | —2 | —3 | —4 | —5 | —6 |
| Down a lava tube | Caves | not built yet: the kernel's lava tubes (survey_caves) drawn underground come after the walk |

### Why a switch is not offered

1. Infrared (heat light) is not drawn here yet.
2. Ultraviolet is not drawn here yet.
3. X-ray is not drawn here yet.
4. Radio is not drawn here yet.
5. Mag (magnetic field) is not drawn here yet.
6. Composite needs two bands drawn here.
7. The galaxy's magnetic field is not drawn yet.
8. The sector map is a flat hex grid.
9. True is coming: the photoreal views are held for now.
10. Wireframe is coming with the view styles.
11. Voyages are charted flat for now.
12. The window shows the real sky: True draws it.
13. Composite is coming to this view: it draws one band at a time for now.
14. The globe is already 3D: Chart draws it.
15. The globe is drawn in visible light for now.
16. The ground is drawn in visible light for now.
17. The field at the ground is not drawn yet: the Globe's Mag shows the world's field.
18. The cutaway is a slice: it is drawn flat.
