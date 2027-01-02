# Status: the sky backdrop (the unbuilt half of Y5)

Owner thread: "Build the shared starfield backdrop" (Opus builder, from 2 Dec 2026; Alex: "go on the starfields - we worked it out"). The note was written by "Put the real starfield behind worlds" (Fable, design only).
Design: `design/SSE4-sky-backdrop-design.md`, **accepted 2 Dec 2026** (Alex's go-ahead to build it). It stands on the night sky note (`design/SSE4-night-sky-design.md`, accepted 21 Nov), which wins where they differ.

What it is, in one line: the kernel already knows the sky from any place and date (generated stars, glow, galaxies); this track gives every True view one shared copy of it, read once per place, as sharp points for bright stars and one small cube map for the rest.

Y5b built, the first half of Y5c (log `packages/Y5b.md`, merged in PR 925), and Y5d's band and galaxies (log `packages/Y5d.md`).

| Package | State | Needs |
|---|---|---|
| Y5b measure the sky reads, then one sky store that every view reads | built (log `packages/Y5b.md`); AC-ProArt and phone timings owed | nothing |
| Y5c stars behind every True view (the globe, stills, postcards); flux from the kernel's band magnitudes, two TypeScript sums retired | half built: one conversion from the kernel's magnitudes, the fade, the system frame; system True, Land, Window, black hole on the store. The globe screens and postcards wait on Alex (they draw on paper, not black space) | Y5b |
| Y5d the dome: the band, galaxies and nebulae in one shared picture | built for the band and galaxies (log `packages/Y5d.md`): an equirectangular dome in the stars' units, faded in last, its own gain at a long exposure; nebulae from hot young stars built in Y5n1 (log `packages/Y5n1.md`); star deaths in Y5n3 (log `packages/Y5n3.md`); quiet dark clouds (Y5n4) not yet; Y3's vantage cache not yet | Y5b |
| Y5n1 and Y5n2 glowing regions round hot young stars, in the dome (Alex 3 Dec: "do them right") | built (log `packages/Y5n1.md`, design `design/SSE4-sky-nebulae-design.md`): each region from the stars that light it, birth cloud, Spitzer expansion, dusty shell; about 4.5 s native from the Sun's place, behind the scenes | Y5d |
| Y5n3 star deaths: remnants of massive stars from the stars, planetary nebulae and Ia remnants from death rates, drawn as shells | built (log `packages/Y5n3.md`, design section 3): remnant light from its radiative shock (new block `sse.nebula.shock_hbeta`); every nebula wider than a degree must beat the band per square degree (regions from the Sun's place 723 to 35); about 0.7 s native | Y5n1 |
| Y5q nebulae in every starfield, and the starfield always there (Alex 22 Dec: "starfield shoudl always contain nebulae") | built (log `packages/Y5q.md`): the band and nebulae on the ground's night sky, in the Window and behind black holes; globes and postcards wait for them; Auto lifts the sky behind sunlit worlds (`SkyLight`), Human eye and Manual keep its real brightness; glow and nebulae read in eighths | Y5n3 |
| Y5r the sky read no slower for a galaxy with many torn dwarfs (PC GPU red on main, 25 Dec) | done (this PR) | `packages/Y5r-sky-speed.md` |
| Y5s the lifted band in its own faint colour, not a brown fill (PC look, 1 Jan 2027) | built (log `packages/Y5s-glow-and-mercurys-sun.md`): the tone curve's toe undone for it, one level at any picture size; a look on the PC owed | Y5q |
| Y5t the first stars ahead of the world pictures; the long shutter's refused drawing (1 Jan 2027) | built (log `packages/Y5t-first-stars-and-long-shutter.md`); a look on the PC owed; the first sky read's 31 s of kernel left | Y5r |
| Y5u starlight in the air, and twilight on the ground read by logarithms (2 Jan 2027) | built (log `packages/Y5u-starlit-haze.md`); a look on the PC owed; moonlight in the air left | Y5t |
| Y5v a ground picture is at rest only once its haze, weather and clouds are in (2 Jan 2027) | built (log `packages/Y5v-at-rest-with-its-sky.md`); the PC's True turn owed; faint stars and auroras still come later | Y5u |
| Y5n4 quiet dark clouds, with the stars behind dimmed to match | not started; core golden lane | Y5n1 |
| Y5e press a star or galaxy: card, Catalogue, Go there | built (log `packages/Y5e.md`): the card in the system's True, Catalogue and Go there on the GM's seat; a galaxy has no Go there yet | Y5c |
| Y5j press a star or a world from the ground; EC3 the system's worlds and eclipses over any ground | built (logs `packages/Y5j.md`, `packages/EC3.md`) | Y5e |
| Y5i the backdrop cheap to turn | built (log `packages/Y5i.md`): first band picture 774 → about 150 ms in the page; small pictures while turning | Y5h |
| Y5h each world's own sky behind its globe, with the band | built (log `packages/Y5h.md`): the world's axes turn its sky; True's dome behind the stars | Y5g |
| Y5g black space with stars behind the Body screen, side globe and postcards | built (log `packages/Y5g.md`): Alex's "1 yes", 2 Dec; the rest of Y5c. World's tilt and spin, and the dome, not yet behind a globe | Y5c |
| Y5f Alex's look, 2 Dec: subtler long exposure, a target on the pressed star | built (log `packages/Y5f.md`): the sky's even level taken off at Long, the band's core at 0.04 of white, the 150th star fills its pixel; a target follows the pressed star | Y5d, Y5e |

Held elsewhere and drawn into the same store when they land: GZ7 (Local stars, waits on CC6), RW11 and RW12 (real stars, wait on CC6), TF4, Y9, Y6, Y4 part 3.
