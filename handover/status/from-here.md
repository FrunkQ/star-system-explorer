# Status: views and sounds from inside worlds (track FH, "From here")

Owner thread: "Design views and sounds from inside worlds" (Fable, design only, 25 Nov 2026) for the note. **The builder thread is not yet opened. Opening it is the first thing to do on the new account** (question 14, Alex's yes): "Build views and sounds from inside worlds" (Opus), owning FH8, FH10, FH11 and the join-up. It starts with the first slice: FH5, FH6 (card rows only), FH8 on the existing sky, FH11 and FH12. Until one exists, each package below belongs to the thread named in its row, and that thread records it in its own status file too.
Design: `design/SSE4-from-here-design.md`, **ACCEPTED by Alex 25 Nov 2026 12:15 UTC** (yes to all 14 questions, with three steers). Read its sections 1 and 17A first; 17A (his rulings in his own words) wins where the rest differs. Builders may take the packages below. Mockups in project files at `sse4/handover-screens/FH-screens/` (13 screens and `from-here-mockup.html`; how to open it is in the note's section 18).

What it is, in one line: the standing view (Land, SL1) gains a station that can be anywhere in a fluid (so it works down through a gas giant), a third Exposure stop "As lit", and four Aids, off by default, folded under the HUD chip and remembered: Range markers (posts, buoys, floaters), a Colour card held in a glove, a Light meter, and Listen (a clip played as that air would carry it; silence in a vacuum).

First cut built (thread "Build the views from inside a giant", Dec 2026): FH1 to FH3 done; FH8 and FH9 in a first form, the "Go down" view a giant's Surface opens. Log: `packages/FH1-FH3.md`. FH is a code only, never shown in the product.

| Package | State | Owner |
|---|---|---|
| FH1 the column continued down, real deck tops and bases, checked ranges | done (giants; ground worlds not yet) | Build the views from inside a giant |
| FH2 light down the column (two-stream by wavelength, glow by Kirchhoff) | done: `sse_light::descent`, blocks `sse.light.layer_glow`, `beam_through` | Build the views from inside a giant |
| FH3 op `read_from_here`, named levels, limits (golden-changing) | done as weather want `from_here` (area golden `from-here`) | Build the views from inside a giant |
| FH4 how far a thing shows, the lost-because reasons, lamp reach | next | light and nebulae |
| FH5 the eye: `sse.eye.*` blocks, observer row, patch-pair distances | next; needs nothing | light and nebulae |
| FH6 sheet rows: card substances, gas relaxation rows, the standard lamp | next; needs nothing | data sheet |
| FH7 sound in a gas: `sse.sound.*` blocks, reach of a shout (AS2 in the audioscope design) | done, log `packages/AS2.md`; FH13 can read `air` from `weather {want: "sound"}` | Build sound in a gas |
| FH8 standing view at any height, fog term by colour, As lit, Eye with settling | first cut: giants only, As lit and Long exposure; Eye (needs FH5) not yet | Build the views from inside a giant |
| FH9 decks from inside: volumes, shafts, towers, thick-air sky, glow | first cut: decks as billowed layers, thick-air sky, glow; GPU volumes, shafts, towers next | Build the views from inside a giant |
| FH10 range markers as constructs, floater sizing block, labels | next | renderer |
| FH11 the colour card and glove, home corners, ties, Lamp | next | renderer |
| FH12 Aids in the shared view controls, light meter, sounding line, Go down | next; can start on fixtures | chart room, with landing run-through |
| FH13 Listen panel (sound stage N4 delivered here) | done, log `packages/FH13.md`; range markers (FH10), live descent and the Playbook's sounds wait for theirs | Build the Listen panel |
| FS2 every True view heard: takeoffs, landings, films; on by default | built, log `packages/FS2-every-true-view-heard.md`; its laws as kernel blocks are owed | Give every True shot its sound |
| FH14 players' page and a Playbook preset "as heard here" | next | Run desk |
| FH15 postcard pose fields for station, exposure and aids | next | postcards |
| FH16 Orac knows the aids and blocks | next | agents |
| FH17 checks against Venera, Huygens, Pluto, Mars colour targets, the Galileo probe, Perseverance's microphone | next | each builder for its part |

First slice (note section 12): FH5, FH6 (card rows), FH8 on the existing sky, FH11, FH12: the card, the meter and both exposures on Mars, Luna and Titan, before any deep column exists.

Sources in the note's section 16 are from memory and unverified: the citations thread's check applies before any goes into a pack.
