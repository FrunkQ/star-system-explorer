# Dark matter lens: what the galaxies really hold, and the design

**ACCEPTED by Alex, 22 December 2026 07:51 UTC ("Yes to both", cmsg_01GfHXPYo5jriztTyorb19BHHfHTShBD5eP6kjoMoUtu8g).** Pieces A to C ride with UR3 and UR4; piece D follows GW1 (section 5).

22 December 2026. A check and a design only. Nothing here is built and no repo file changed. It belongs to the one render engine track (UR) and enters the repo with its first code. Read from main at bf833bb.

## 1. Short answer

- **Do galaxies vary in dark matter?** Yes where you would look, inside the visible galaxy: from about 4% to 84% dark, middle 71%. No in total: every galaxy is handed the same 84% dark mix when it forms.
- **Very dark galaxies?** Yes, plenty. Most small satellites hold over 1,000 times more dark matter than stars, and about half of all surviving satellites have next to no stars at all.
- **Galaxies almost without dark matter?** None. Zero out of 2,604 satellites checked. Real ones are known, and simulations make them. Two pieces of physics are missing (section 3).
- **The lens:** one "Dark matter" entry in the Lens list, True only, from Web down to Galaxy, gone below that. It is a rule on the light drawing we already have, not a second renderer.

## 2. What is built

| Package | State |
|---|---|
| DM1 dark matter rows on the data sheet, marked "theoretical" | built |
| DM2 dark energy | built |
| DM3 where the matter is (`matter_budget`) | kernel built, **no screen shows it** |
| DM4 halo profile and rotation curve | kernel built; no screen found that uses the dark part |
| DM5 warm, self-interacting and fuzzy dark matter | **not built**: the rows exist, nothing reads them |
| DM6 constants with a history | built |
| GH1, GH2, GH4 merger tree, satellite orbits and stripping, remains | built |

What you remember is probably the DM track plus the galaxy histories design. That design's section 4 also promised a "dark share" number on galaxy cards, and DM3 left a dark matter layer for the web and cluster maps to a later thread. Neither was made. This lens is that layer.

## 3. The spread, measured

Kernel run natively at today's date with the shipped settings, two test universes.

### 3.1 Galaxies on their own (14,378 haloes over 10^10 Suns)

Dark share inside the visible galaxy (3.2 disc scale lengths, about where the disc fades out):

| Halo mass (Suns) | Middle | Usual range (16th to 84th percentile) | Halo mass per star mass, middle |
|---|---|---|---|
| 10^10 to 10^10.5 | 83% | 80 to 84% | 1,501 |
| 10^10.5 to 10^11 | 78% | 64 to 82% | 316 |
| 10^11 to 10^11.5 | 65% | 44 to 75% | 62 |
| 10^11.5 to 10^12 | 57% | 39 to 68% | 26 |
| 10^12 to 10^12.5 (Milky Way size) | 65% | 45 to 74% | 46 |
| 10^12.5 to 10^13 (67 galaxies) | 74% | 52 to 80% | 115 |
| 10^13 to 10^14 (16 galaxies) | 72% | 46 to 79% | 156 |

- For the 4,382 with more than 10^8 Suns of stars: middle 71%, full range 4 to 84%, and 3.6% are under 30%.
- The low ones are compact discs in loosely packed haloes. They sit in a normal halo; they do not lack dark matter.
- The total is 84.26% for every galaxy **by construction** (`structure.rs`: dark is always halo mass times the universe's mix, and missing gas is counted as hot gas round the galaxy). If gas blown right out were not counted, it would run from 84 to 93%.
- One outside check: a study of 28 spiral and S0 galaxies found a middle value of 49% inside the optical radius [1], close to the radius used here. Ours is 57 to 65% at similar masses. Same range, a little high. The samples are not matched, so this is a sanity check, not a test passed.

### 3.2 Satellites (120 Milky Way size hosts, 12 groups)

- Of 6,503 satellites round the Milky Way size hosts, 4,670 are still whole. The middle one keeps 84% of its dark matter, 19% have lost over half, and 5% keep under a tenth.
- 2,458 of the 4,670 have under 100,000 Suns of stars: dark haloes with nearly nothing lit in them.
- The 2,212 with more stars than that hold about 3,900 times more dark matter than stars (middle).
- **Dark-poor: none.** Across both sets, 2,604 satellites have enough stars to judge. The lowest has 12 times more dark matter than stars. A galaxy like the two famous "missing dark matter" dwarfs (DF2 and DF4) would need about one or less.

Simulations by others do make them: in one, 10% of dwarfs had halo mass under ten times their stars, through tidal stripping [2]; another expects about 30% of massive central galaxies to have at least one dark-poor satellite [3]. So zero in 2,604 is a gap, not a finding.

Why ours cannot (read from `infall.rs`):
1. Satellites are stripped as if their centres were dense. The softer centre that stellar explosions carve out is worked out for a galaxy's own rotation curve but not used in stripping. Stars and dark matter therefore leave together, or the galaxy breaks up first.
2. Galaxies born from the torn-off tails of mergers, which start with almost no dark matter, are designed (galaxy histories 7.7) but not built.

### 3.3 The web

- Dark matter today: 39% in listed haloes, 17% in smaller ones, 44% never collapsed.
- Filaments are 0.9% of the volume and 9.5% of the matter. Knots are 0.02% and 0.8%. Voids are 78% and 46%.
- Seen through the full 200 Mpc the picture is flat: bright lines of sight hold about 3 times what dim ones do. Through 20 Mpc the strands stand out far more. The lens needs a thinner slice or a depth fade, or it will look like fog.

### 3.4 A side finding

Halo compactness spreads 0.19 to 0.22 dex at a given mass. The galaxy histories design quotes 0.11 as the published figure (I did not confirm that number at its source). Up to 5% of haloes also hit the upper limit of 40. Some of the spread in 3.1 is therefore probably too wide. The accepted "galaxies fed by the web" work (GW1) replaces those dice, so do not tune it here; measure again after GW1.

## 4. The lens

### 4.1 Where it lives

- The one Lens list, True only, beside Structures and Life. Offered at Web, Filament, Galaxies nearby and Galaxy.
- Below Galaxy it is not listed and the picture returns to the eye. Going back up restores the choice.
- Structures and Life sit in the **HUD** list today, although the accepted frame design (14.11) puts them in the Lens list. Move them in the same change so there is one place to look.
- One lens at a time, as now. Wireframe and Chart do not offer it.

### 4.2 What it draws

**Brightness is dark mass along the line of sight** (Suns per square parsec), in one colour. That is also what gravitational lensing measures, so the picture has a real counterpart.

To reuse the light drawing and the camera as they are, dark mass is treated as if it shone at one fixed rate everywhere: the universe's average, 268 Suns of dark matter per Sun of light (3.33 x 10^10 Suns of dark matter per cubic Mpc over the 1.24 x 10^8 Suns of light already used in `web-light.ts`). Work it out from the data sheet row; do not type it in.

- The web as a whole keeps its brightness, so the camera does not jump when the lens goes on.
- One rate at every level, so nothing steps in brightness during the zoom.
- Galaxies trade places. A Milky Way size galaxy comes out about 3 times **dimmer** than in starlight, and a small one about 9 times **brighter** (middle values, taking 2 Suns of stars per Sun of light). So the lens shows at a glance which galaxies are rich or poor in dark matter for their light. Camera Auto handles the change.

Dark mass through a halo, for setting the range:

| Halo (Suns) | Edge (r200) | At 1% of the edge | At 10% | At the edge |
|---|---|---|---|---|
| 10^10 | 45 kpc | 108 | 15 | 0.3 |
| 10^12 | 211 kpc | 356 | 65 | 1.9 |
| 10^14 | 979 kpc | 1,038 | 258 | 11 |
| 10^15 | 2,110 kpc | 1,738 | 503 | 26 |

(Suns per square parsec. An average 100 Mpc sight line holds 3.3.) About 1,000 to 1 across one halo, so it needs the soft-shoulder stretch, not a straight one.

### 4.3 Level by level

| Level | Picture | Data |
|---|---|---|
| Web, Filament | Strands of dark matter; a round glow at each listed halo, replacing the pink group marks | Already on the wire: parcels in `web_slice`, `halo_msun` per galaxy |
| Galaxies nearby | Same haloes, now resolved, each galaxy's light faint inside | Same list, once UR4 makes this level real 3D. Until then its outline rings stay |
| Galaxy | A round halo far bigger than the disc, small haloes of satellites (many with no galaxy in them), the galaxy's own light faint in the middle | One new kernel field |
| Local stars and below | Not offered. Dark matter is close to even across a few light years; there is nothing to see | none |

Rules for the builder:
- **Count nothing twice.** Take listed haloes' mass out of the parcels they sit in. Take satellites' bound dark matter out of the host's smooth halo.
- **Same halo, same emitter** at every level: a few nested soft balls fitted to the halo's profile, so a spot in the web grows into the halo with no swap.
- **Cap the peak** by the drawing's own width, never by changing the mass.
- **Slice depth**: use the existing 100 and 50 Mpc slices first at Filament; add a depth fade at Web.
- **Framing**: a halo reaches about 200 kpc, far past the disc. Turning the lens on does not move the camera. The words line says "the halo reaches 211 kpc, wider than this picture", and Home frames the halo while the lens is on.
- **The galaxy's light stays**, faint and in its natural colour, so you can see how small it is inside its halo.

### 4.4 What it says

Words line: "Dark matter. It gives no light: brightness is its mass. Mapped." Dark matter carries the data sheet's "theoretical" mark, and the lens note repeats it.

### 4.5 Kernel need

`scene_node` for a galaxy gains one `dark` part: mass, r200, and the profile's numbers, plus bound dark mass on each satellite, including those with too few stars to be sent today. Both are already worked out (`Structure` in `galaxy_light_of`; `Fate.dark_kept` in stripping). This moves the scene golden once and should not move the core one; the builder confirms.

### 4.6 Numbers on the card

Small, and useful even without the lens:
- Galaxy: dark share inside the visible galaxy, dark share overall, halo mass per star mass.
- Satellite: how much of its dark matter it has lost.
- Web: a "where the matter is" bar from `matter_budget`, finally giving DM3 a screen.

## 5. Order of work

No new thread now. Each piece rides with work already planned.

| Piece | Rides with | Size |
|---|---|---|
| A. `dark` part on `scene_node` | UR3 (node store) | small, kernel |
| B. Lens at Web, Filament, Nearby and Galaxy; Structures and Life move to the Lens list | UR4 (one stage for the top levels) | medium, drawing only |
| C. Card numbers and the matter bar | B | small |
| D. Dark-poor galaxies: soft centres in stripping, then galaxies from merger tails | its own package after GW1 | medium, kernel, core golden |

Checks for B: total drawn mass matches the ledger within 1%; with the lens on, the web's meter moves under a tenth of a stop; follow one halo from Filament to Galaxy with no jump; a starless satellite shows with the lens and not without it. Pictures judged on the PC.

Check for D: the share of satellites under ten times dark to stars, set against [2] and [3], reported and never tuned to fit.

## 6. Questions for Alex (both answered yes, 22 December 2026)

1. **Is the lens right: one "Dark matter" entry, Web down to Galaxy, True only, brightness is dark mass?** Recommended: yes, built with UR4. **Answer: yes.**
2. **Add the missing physics so dark-poor galaxies can happen (piece D)?** Recommended: yes, after GW1, since GW1 changes the haloes it works on. **Answer: yes.**

## 7. Limits of this check

- Today's date only, two universes, and haloes over 10^10 Suns.
- No repo tests were run and no picture was made.
- Papers below were read as abstracts and search extracts, not in full.

## References

1. [Kinematic constraints on the stellar and dark matter content of spiral and S0 galaxies](https://consensus.app/papers/details/w:c799079d-ed70-44de-ab1a-64ba27c8006e/?utm_source=claude_desktop), Williams, Bureau and Cappellari 2009, MNRAS, doi:10.1111/j.1365-2966.2009.15582.x
2. [Dark matter-deficient dwarf galaxies form via tidal stripping of dark matter in interactions with massive companions](https://consensus.app/papers/details/w:2a52538c-66ed-4d90-aebb-3d43398560b1/?utm_source=claude_desktop), Jackson et al. 2021, MNRAS, doi:10.1093/mnras/stab093
3. [Galaxies lacking dark matter produced by close encounters in a cosmological simulation](https://consensus.app/papers/details/w:bb4bfa4d-78bd-4631-8d32-207f8e56ec6f/?utm_source=claude_desktop), Moreno et al. 2022, Nature Astronomy, doi:10.1038/s41550-021-01598-4
