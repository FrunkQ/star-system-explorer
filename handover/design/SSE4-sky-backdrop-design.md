# SSE4 sky backdrop: the real starfield behind every world

Written 2 Dec 2026 at Alex's request (1 Dec 23:53 UTC, looking at Callisto in True against black: "at some point we need that REAL starfield behind this.... so it is possible to see local stars and galaxies - we have a plan for creating new ones we have not explicitly created"). Status: **accepted 2 Dec 2026** (Alex: "go on the starfields - we worked it out"); building in "Build the shared starfield backdrop", progress in `status/sky-backdrop.md`. It is a status report and a build order, not a new design: the design is the night sky note (`SSE4-night-sky-design.md`, accepted 21 Nov, track Y), and this note says where that stands, what is missing between it and a sky behind every world, and the smallest packages that close the gap. Where the two differ the night sky note wins, except section 3 here, which is new.

Read from the code and the status files on main at `74a5fe27`. Timings in the tables are quoted from package logs and dated; section 2A was measured for this note on 2 Dec.

---

## 1. Short answer

Most of the hard part is built. The kernel already answers "what is in the sky from here, on this date" with the generated stars nobody created, the Milky Way's glow and the other galaxies, each one the same object a map would show and a ship could fly to. What is missing is on the picture side: one shared sky that every True view draws, instead of five views each fetching and converting their own copy, with the globe view drawing none at all.

The stars in it are generated ones. Around Sol that means the right number of stars at the right brightnesses, but not Sirius or Orion: the real catalogue claims (RW11, RW12) are not started and wait on the star field being settled (CC6).

---

## 2. Where it stands

### Designed and accepted
| What | Where | Bears on the backdrop |
|---|---|---|
| The night sky (track Y) | `SSE4-night-sky-design.md` | the whole thing: fill stars by a count tree, the glow, galaxies, instruments, catalogue to resolve, real-sky pack |
| Real catalogues (track RW) | `SSE4-real-catalogues-design.md` | real stars as claims on generated slots (RW11), the real sky pack (RW12), Detail on star budgets (RW15) |
| Grand zoom (track GZ) | `SSE4-grand-zoom-design.md` | the Local stars rung (GZ7): the map of the same stars |
| Conserved chain (track CC) | `SSE4-conserved-chain-design.md` | CC6 redraws every unlooked star once; Alex ruled the star field is anchored at the campaign date |
| Transient flashes (track TF) | decisions row 2026-11-29 | a supernova as a new star in the sky (TF4) |
| One lens (track LN) | `SSE4-one-lens-design.md` | LN6: ground and sky take the lens; Exposure stops |
| Light door (track LD) | megastructures design 9, 10 | no new code works out light at a place for itself |

### Built, on main
| What | Where | Honest limits |
|---|---|---|
| Generated stars as one count tree, so a bright far star is the same star from any distance (Y1), promoted stars keep their description (Y7a) | `sse-cosmos` | will change once more at CC6 |
| The sky list: stars to a limit from a place and date, with address, direction, band magnitudes, reddening, light time (Y2) | op `sky_from_here` | a 6.5 sky took 12.6 s in a test build on 22 Nov (was 28 s) |
| The glow of every star not drawn, as a 12,000-pixel map per band, adding up with the list to the whole sky (Y3 parts 1, 2) | op `sky_glow`, crate `sse-sky` | no cache per vantage yet; no far infrared or radio |
| Other galaxies and our own satellites in the same reply (Y4 parts 1, 2), one place per galaxy at every level (GZ15), kept between reads (GZ15c) | `sky_from_here` | none below 10¹⁰ M☉ or past 12 Mpc (Y4 part 3); the read took 8.7 s on desktop and 37.5 s on a phone on 26 Nov |
| Every system has a star slot and a frame in the galaxy (GZ13, `frame`) | kernel | |
| Supernovae and bursts by region and date (TF1 to TF3) | ops `read_galaxy_events`, `read_cell_events` | nothing draws them (TF4 held) |
| Stars behind the system's True, with Long exposure and Eye (VP2) | `stars-behind.ts`, `GpuStars` | stars only: no glow, no galaxies, no press |
| The Window's "Stars behind" and its "Sky from here" panel with stars and glow (Y5 part 1) | `sky.ts`, `SkyBeyond.svelte` | its own canvas picture, limit 5 |
| The night sky on Land, and behind a black hole | `night-sky.ts`, `hole-sky.ts` | each its own read |

### 2A. Measured, 2 Dec 2026

Native release build of the kernel on a 4-core cloud machine, universe `g3`, from the default place, bands B and V. A browser runs the same code as wasm and is slower; that is not measured here (Y5b does it).

| Read | First | Again | Reply |
|---|---|---|---|
| Stars to magnitude 4 (282 stars) | 1.5 s | 0.6 s | 0.24 MB |
| Stars to 5 (918) | 1.2 s | | 0.77 MB |
| Stars to 6.5 (5,059), galaxies off | 4.0 s | 4.2 s | 4.2 MB |
| Stars to 6.5 with galaxies, as the system's True asks today | 11.4 s | 5.5 s | 4.2 MB |
| Glow, 768 pixels (nside 8) | 1.9 s | | 0.07 MB |
| Glow, 12,288 pixels (nside 32) | 6.0 s | | 1.2 MB |

What it says: the star walk is not kept (a second read costs the same 4 s); the galaxies are 7 s of the first 11 s and the system's True draws none of them; a reply carries about 830 bytes a star as JSON where the picture needs about 30.

### Missing
1. **The globe draws no stars.** `packages/views/body` never asks for the sky (renderer status, VP2 row: "next the Body globe"). This is the likeliest black Alex saw.
2. **Five private copies.** The system chart, System 3D, the Window, its sky panel, Land and the black hole each call `sky_from_here` themselves, at different limits (5 and 6.5), and each turns the answer into picture data itself. Nothing is shared or kept, so every view pays the 12 seconds again.
3. **The system's True waits and overpays.** It asks for the sky only after every world's surface has been read, and it does not switch the galaxies off, so by my reading it pays for the galaxy walk and throws it away. To be measured in the first package.
4. **Two places work out starlight for themselves.** `stars-behind.ts` and `night-sky.ts` divide luminosity by distance squared in TypeScript, bolometric, when the kernel already sends magnitudes per band through dust. That is the pattern the light door rule ends.
5. **No band, no galaxies, no nebulae behind a world.** The glow and the galaxy list exist as facts and are drawn only in the Window's side panel.
6. **Pressing a star does nothing in True.** The address is in the reply; no view uses it. The catalogue intent (Y7) is not built.
7. **No map of the same stars.** The Local galaxy step shows only the home 10 pc cell's stars; the real Local stars rung (GZ7) is held on CC6.
8. **No real stars.** RW11 and RW12 not started (need CC6). Licences read (RW1, `docs/citations/real-catalogues.md`).
9. **Nothing moves or flashes.** Y9 (stars drift over deep time) and TF4 (flash layer) not started.

"Sky positions from a third world" (unowned in the systems audit) is a different job: it is the Window's table of where this system's own planets sit in another world's sky. True already draws those as real bodies in their real places, so the backdrop does not need it.

---

## 3. One sky: what the same stars on the maps and behind a world needs

One rule: **a sky is read once per place and date, kept, and every view draws from that one copy.** Four pieces.

1. **One sky store** beside the world pictures store, with the same manners (kept for the session, oldest place dropped first, counted in the same memory budget). Key: the system (or a free position), the date's frame, the band set. It fills in steps, brightest first, so there is a picture at once: stars to magnitude 4 (a few hundred), then to 6.5, then the glow, then the galaxies. Each step is a kernel fact; the order is only which fact is asked for first. On desktop the reads go to the second kernel the world pictures design already adds, so the sky never queues behind surfaces.
2. **One conversion.** The store turns the kernel's band magnitudes into linear light once. The TypeScript inverse-square sums go, and their fudge row with them. A star behind a world, on Land and on the Window is then the same number by construction, and the night sky note's principle 1 ("one object, two looks") gets its test.
3. **One backdrop picture, two parts, shared by every True view.**
   - *Points:* the stars brighter than the limit as GPU points (today's `GpuStars`), so they stay sharp at any zoom. A few thousand on phones, the Y ruling's budgets above that.
   - *Dome:* everything too faint or too wide to be a point, baked once per place into one small cube map: the glow map, the galaxies as smudges of the right size, tilt, colour and brightness, nebulae from `read_nebulae`. About 13 MB at 512 pixels a face in half-float on desktop and 3 MB at 256 on phones **[arithmetic, to be measured]**. Soft is right here: the facts are in the list, the dome is how they look.
   Exposure stays as it is (Long exposure by default, Eye honest) until LN6 hands it to the lens.
4. **The map reads the same tree.** The Local galaxy map asks the same count tree by distance instead of by brightness, and pins come first in both. So a dot on the map and a point in the sky share an address, and a press on either opens the same card. Nothing in the store or the picture names a particular generated star, so when CC6 redraws the field, and later when real catalogues claim slots, the backdrop changes by itself with no code change.

Fading in (Alex, 2 Dec: "the stars will effectively 'fade in' as you work brightest to lightest like eyes adjusting?"): yes. The store's steps arrive brightest first, and each step eases in through the visual flourish system instead of popping, so loading reads as an eye adjusting; the band comes last. It is presentation only, and it shares one adaptation rule with Land's night eye (`night-sky.ts`) rather than growing a second. A place already in the store shows its whole sky at once.

Determinism: positions and brightness for a date are facts and come from the kernel on every device. The dome's fine texture, twinkle and point spread are presentation.

---

## 4. Packages, in order

The first four are the unbuilt half of Y5, split so each is one pull request. The rest already exist under their own tracks.

| Package | What | Needs | Golden |
|---|---|---|---|
| **Y5b** measure, then the sky store | Time each read on AC-ProArt and a phone (stars to 4, 5 and 6.5; glow; galaxies with and without light). Then the store of section 3 item 1, and the five views read from it. Galaxies off where nothing draws them; the sky no longer waits for surfaces. | nothing | none |
| **Y5c** stars behind every True view | The globe, stills and postcards draw the store's points. Flux from the kernel's band magnitudes; the two TypeScript sums retired (light door ledger shrinks by two). Test: one star's brightness is equal in system True, the globe, Land and the Window. | Y5b; a word with the lens builder (Exposure) | none |
| **Y5d** the dome: band, galaxies, nebulae | The cube map of section 3 item 3, shared; Y3's vantage cache folded in. Tests: no light counted twice (total equal at limits 4 and 6.5 within a stated tolerance); the band lies on the galactic plane; a satellite galaxy sits where Galaxies nearby puts it. | Y5b, Y3, Y4 parts 1, 2 | none |
| **Y5e** press a star | A press on a point or a smudge opens its card (distance, light time, "seen as it was"), with Catalogue and Go there. This is the GM half of Y7. | Y5c, `promote_star` | none (record entries only) |
| **GZ7** Local galaxy map from the same stars | As designed; reads the store's tree by distance. | **CC3, CC6** (held), Y5b | core, with CC6 |
| **RW11, RW12** real stars for Sol | As designed: catalogue stars claim slots, the bright and named set ships. | CC6, GZ13 (done), RW3 (done), question 2 | core |
| **TF4, Y9, Y6, Y4 part 3** | Flashes, stars that drift, instruments, far and faint galaxies. Each draws into the same store and dome, so none needs a new backdrop. | as their own tracks say | |

Y5b to Y5e touch no golden and wait on nobody, so one builder can start now. The order that matters to Alex's ask: after Y5c there are stars behind Callisto; after Y5d the Milky Way and the galaxies.

---

## 5. Open questions

1. **Start Y5b to Y5e now, with generated stars, before the star field is settled?** Recommended: yes. The backdrop holds no particular star, so CC6 and the real catalogues arrive later with no rework. Until then Sol's sky has the right counts and the wrong constellations, and the view should say "generated sky" in its note.
2. **Licence for shipping real bright stars (flag only).** Hipparcos and Gaia are CC BY-NC 3.0 IGO; the Yale Bright Star Catalogue has no clear licence. Alex ruled on 26 Nov that such data may be used and given away, never sold. Still open: whether the store's 20% take on *other* packs counts as "indirectly generates a financial gain" for an app that ships Hipparcos rows free. Recommended: ask ESA before RW12 ships; it blocks nothing in Y5.
3. **A stopgap of real bright stars painted on, for Sol only, before RW11?** Recommended: no. It would be a second mechanism, the dot would not be a place you can go, and it would be thrown away.
4. **The dome's memory comes out of the world pictures budget** (about 13 MB desktop, 3 MB phone, one dome kept per place, a few places kept). Recommended: yes, one budget.
5. **Who builds.** Recommended: one new builder thread, "Draw the sky behind every world" (Opus), owning Y5b to Y5e, working with the renderer and lens builders.
