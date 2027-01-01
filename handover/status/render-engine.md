# Status: one render engine (track UR)

Design: `design/SSE4-one-render-engine-design.md` (accepted by Alex 18 Dec 2026). Packages are built by several
threads; each updates its own row in the same pull request. Index and standing rules: `handover/START-HERE.md`.

| Package | State | Log |
|---|---|---|
| UR1 Light finished (shaped emitters, the web's glow shaped by its matter) | done (PR 1245); also in `cosmic-web.md` | packages/UR1.md |
| UR2a the galaxy on Light: kernel `scene_node` (E1, galaxy part) with light by ring, bulge and remains in SI; Galaxy 3D True as one metered light cloud showing its history; Galaxies nearby faces from the same light | done (PR 1249, 19 Dec) | packages/UR2.md |
| UR2b part 1: the galaxy's arms, bar and infrared mended after the PC's pictures; the dwarfs still whole round a galaxy in its light; `sheets` removed | done (PR 1254) | packages/UR2.md |
| UR2b part 2: the line glow block; a galaxy's star-forming knots glow pink in hydrogen; one line colour in the renderer; comas, stream hot spots and winds on Light; star halos on the star's own item; `glows` removed. Belt haze and a star's own nebula wait (see log) | done (PR 1258) | packages/UR2.md |
| UR3 one node store and one want list for the levels from the web to a galaxy, private caches deleted; a galaxy's dust as dark lanes and clouds in front of its light; the `dark` part on the galaxy `scene_node` for the dark matter lens | done (PR 1279) | packages/UR3.md |
| UR3b a galaxy as Hubble shows one: threads in the dust, blue clusters, pink hydrogen knots; the Telescope lens, a galaxy's default, the eye one press away | done (this PR) | packages/UR3b.md |
| UR3c soft volumes with a level of detail: clouds that split and sharpen as the camera nears them, with nebulae passing by; one drawer for every level, first used by the galaxy | merged with UR3b (PR 1287) | packages/UR3c.md |
| UR3d what the first film on a real card showed, mended: the meter sees dust, smaller stars, no weave, no fur, no hard square at the fade; steady brightness with no flashes; the HUD on by default, kept by level | merged (PR 1288) | packages/UR3d.md |
| UR3e a galaxy's core, its edge-on look and its speed: the core printed as telescope pictures are, light and dust falling off with height, each cloud drawn about once instead of twice, and the drawing size following the card's own time | merged (PRs 1291 and 1292) | packages/UR3e.md |
| UR3f the bulge edge on: a thin disc and a faint thick one in the kernel's own share, not one slab of their mean height | done (this PR) | packages/UR3f.md |
| UR3g Multi-exposure, a camera mode for the galaxy: the galaxy, its dwarf galaxies and its streams each at an exposure of their own, listed in a box on the camera bar | done (this PR) | packages/UR3g.md |
| UR3h the bar read from the kernel, so a barred galaxy with no arms keeps it | done (this PR) | packages/UR3h.md |
| GA2 bars as long as measured ones with their dust lanes, no dust in galaxies whose gas is gone, smooth bulges | done (this PR) | packages/GA2-bars-and-spent-discs.md |
| GE3b collision marks close up: rings drawn and as rare as the hit is hard; torn dwarfs and shells as strewn stars in True and Chart; dwarfs orbit and come apart as time plays in True | done | packages/GE3b-collision-rings.md, packages/GE3b-torn-dwarfs.md, packages/GE3b-time-plays.md |
| GE7 far galaxies drawn with their own collisions: rings, starbursts, lopsided remnants, torn dwarfs and shells; tails, bridges and the dwarfs that form in them, close up and played too; heavy companions as discs, colours by date, the host's old look faded into its new, turning as time plays, its tails leaving from where they were; pairs after GW3 | in progress | packages/GE7-far-marks.md, packages/GE7-far-torn.md, packages/GE3b-tails.md |
| GH2b (kernel) dwarf galaxies lose mass as fast as in simulations, so many more are torn into streams | done (this PR) | packages/GH2b-dwarfs-lose-mass-as-simulated.md |
| UR4 to UR7 one continuous picture from the web down to the ground, with no change of screen between levels, on the GM's and the players' screens | **started 31 Dec 2026** (Alex: "Start now..."; the rule and the two axes' ends are section 0 of the design). It was held from 30 Dec for the films. The top three levels first: **UR4a** (log `handover/packages/UR4a-grand-zoom-in-one-picture.md`) draws the Grand Zoom's web, galaxies nearby, our galaxy and its stars in one picture, and no picture there waits for the kernel. **UR4b** (log `handover/packages/UR4b-one-picture-behind-the-levels.md`) keeps one picture open behind those levels' own True screens, with the wheel going across them both ways. Next in UR4: Chart and Wireframe across the joins, and players' screens. Local stars' joins to the galaxy and to a system belong here (today a further push of the wheel changes the screen, GZ18) | |
| UR8 and UR9 | not started | |
