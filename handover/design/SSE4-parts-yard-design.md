# SSE4: the Yard, where people make parts, sets and ships for the store (track YD)

7 Dec 2026. Design only, no code. Thread "Design a ship parts creator site" (Fable). **ACCEPTED by Alex 8 Dec 2026 01:00 UTC ("Yes to all recs", cmsg_01GfHXPYo5jriztTyorb19BHR7PfDS4MSuLSRYVMbbT4rP): all eight questions of section 14 answered yes as recommended.** Builders may take the packages of section 13 in order, starting with YD0 and YD1. The repo copy at `handover/design/SSE4-parts-yard-design.md` (PR 1097) is the one builders follow; it carries the builder's corrections (pack-contract ids, `sse.design/1` with `made.stated`, `does.sense`, sets as `sse.pack/2`). **Section 10 (what a part looks like) was rewritten on 8 Dec from Alex's words of 12:58 to 13:03 UTC and is proposed; its questions are 14B.**

*Repo copy, corrected by the YD0 and YD1 builder (8 Dec 2026, thread "Build the Yard's part and design formats") to match what was agreed with the settings door, V3 importer, design record and SN1 threads: part ids follow the pack contract (bare inside an `sse.*` pack, `<maker>.` prefixed otherwise; not `maker.set/part`); the design record is `sse.design/1` and its no-parts form is `made.stated`; a part's function lives under `does` (a sensor is `does.sense`); a set is an `sse.pack/2`. `sse.part/1` already reserves the optional `form`, `materials` and `looks` fields of section 10, read as opaque objects until YD9 and YD10 give them their formats.*

Mock-up to click through: https://claude.ai/artifact/VCYH2kZTQKLyPh1qJ33Wqf (its source is kept in project files at `sse4/mockups/parts-yard-mockup.dc.html`). Its bench sums are simple stand-ins for the kernel's blocks.

Alex, 7 Dec 2026 15:26 UTC: "build a few generic sets to reflect future generations and put them in Explorer's site... build a parallel creation tool on the side to allow people to build new block designs for ships... design the effective ship blocks and give them their specs... ship entire sets of ship parts, and obviously ships clipped together using those ship parts, so they can have all their favourite science fiction homages, and also we can just use them for tin cans in space." 15:27 UTC: "to test the site, build those new generic future generation catalogs in the new generation site. So do it in that order, a parallel project."

Read for this: main at 862b0d7b (`packs/base-parts`, `packs/base-tech`, `packs/base-nav`, `crates/sse-nav/src/build.rs` and `sums.rs`, `packages/renderer/src/ship-build.ts`, `packages/views/ship/src/ShipBuilder.svelte`), the compound ships design (sections 8A, 8B, 14A), the store packs design (sections 3, 6, 9, 11, 13A), the future tech design, the ship flight design, package logs SS1 and SS2, the launch lock-in review and its pack contract notes, the V3 import mapping, the builder mock-up and CM14 screens, Explorers at 0.75.0 (`src/lib/server/v4.ts`, `/api/v4/upload`), and V3's construct types.

## 1. The short answer

1. **Most of this already exists in pieces.** There is one part format with 68 parts on main, a builder that clips them, a kernel op that does every ship sum from cited blocks, a tech pack that says how far each limit has been pushed, eras as pack data, a store that takes packs, and a design (27 Nov, section 8B) that already asked for a part editor. What is missing is the tool that makes a part, the record that holds a ship, and the road from a draft to the shelf.
2. **The Yard is the SSE4 ship builder with a bench added, behind its own front door.** Same renderer, same kernel, same part format, in the SSE4 repo, at its own address. Not a second codebase and not a section of Explorers. Explorers stays the store: it receives, checks, lists and sells.
3. **A part cannot lie, because it states very little.** Its shape gives its volume and area. The kernel's blocks give its walls, structure, heat and power. What is left (an engine's thrust and exhaust speed, a reactor's output) is the maker's claim, and the kernel puts that claim against the limits and marks the part **Real**, **Plausible** or **Fictional**. The mark is worked out, never typed, and nothing is refused.
4. **A set is one ordinary pack**: parts, eras, the ships and stations built from them, and any tech advances it needs. One id, one version, one fingerprint, published through Explorers like any other pack.
5. **The three future sets are built in the Yard as its test**, by us, and published by Alex. A fourth, separate set holds the things past the limits (jump drives, gravity plates), so the first three stay honest.
6. **It runs beside the architecture work.** It needs three things from SSE4 that the lock-in review already says must be settled now (the part format frozen, one ship design record, the pack contract). Everything else is in its own files.

## 2. What exists, and what is missing

| Thing | State on main | Where |
|---|---|---|
| One part format: id, name, kind, figures (each with value, unit, source, mark), connection points (place, size, lines, position, facing), shape hint, scaling law, year, maker, fuels | built, 68 parts | `packs/base-parts/pack.json` `palette.parts`; read by `crates/sse-nav/src/build.rs` |
| Eras as pack data (seven, three future) and port sizes | built | `palette.eras`, `palette.port_sizes` |
| A build recipe (`sse.build/1`): parts clipped on parts, by place, clock angle, how far along, stretched size | built | `packages/renderer/src/ship-build.ts`, `crates/sse-nav/src/build.rs` |
| Every ship and station sum in the kernel's cited blocks; one op `ship_sums` | built (PRs 1030, 1057) | `packs/base-physics/formulas/ship.json`, `station.json` |
| Limits, figures with built / allowed / ceiling marks, the ladder, advances, balance checks | built as data (FT1) | `packs/base-tech/pack.json` |
| The builder, to the accepted mock-up | built for single constructs (CM14a to g) | `ShipBuilder.svelte` |
| Store upload, pack ids reserved for ever, `sse.*` for admin, badges, "this needs" | built | Explorers 0.75.0 |
| **A part editor** | not built (compound ships design 8B.2, package CM17) | |
| **One ship design record** | missing (lock-in review; V3 mapping gap 2; 104 shipped V3 ships wait on it) | |
| Parts ids under the pack's own id; a pack contract version; one fingerprint | in flight (thread "Build one settings door for packs") | |
| Predicted figures for future parts from a trend (CM15) | not built; the ladder's own maturity rules exist | |
| Any-angle parts, shells and skins (CM16 later) | not built | |
| Make a pack, Connect and Publish from the app (SP7, SP8) | not built; the web upload page works today | |
| A cover picture on a V4 store item | not built | |

So the Yard is the missing CM17 and SP7 joined into one tool, plus the design record everyone is waiting for.

## 3. What a part is

The record on main stays. It becomes `sse.part/1`, a named, strict format, with five additions. Nothing in it is new physics.

| Piece | Holds | Who fills it |
|---|---|---|
| **Id and name** | an id by the pack contract's rule (`<maker>.` in front for a maker's pack, bare inside `sse.*`); a plain name | the maker |
| **Kind** | what it is for: tank, engine, habitat, power, radiator, solar, dish, sensor, truss, node, bay, pod, shield, legs, weapon, shell, and `decoration` | the maker picks; a part with no figures is a decoration and says so |
| **Shape** | built from shape hints: a lathe profile, box, wedge, panel, truss, dish. Later an uploaded model (section 10) | drawn on the bench |
| **Connection points** | each with its place (front, behind, hull, port, bay mouth), size from the port size list, the lines it carries (propellant, power, air, people), position and facing | placed on the shape |
| **Figures** | the numbers physics reads, each with unit, source and mark | see section 4: most are worked out |
| **Scaling** | fixed, by volume or by area, and which figures follow | the maker picks; the default follows the kind |
| **Year, era, advance** | the year it first exists; the era it sits in; the tech advance it carries, if any (a fusion torch, a better alloy) | the maker; the advance comes from `base-tech` or the set's own |
| **Part rules** (new) | what the part demands of the ship: keep crew so many metres away, a shadow cone, a clear field of view, a pusher plate behind | the maker; the builder warns, never refuses (ruling 14A.5) |
| **What it does** (new, for parts with a function), under `does` | `does.sense`: a sensor's band, aperture and method; a dish's link; a weapon's reach terms; a fitting's couch or berth | the maker; the same shapes the light and flight designs already read, so a sensor on a ship really senses |
| **Surface** (new) | paint areas, a finish, where the name and a logo may go | painted on the bench |
| **Cost** (new, optional) | a figure with a named unit of account, marked authored | the maker; shown, never summed by physics (question 6) |
| **Licence and credit** | overrides the pack's where it differs | the maker |

Two things a part never holds: a ready-made total (wet mass of a ship, a delta-v) and a range typed by hand (a sensor's "sees 50,000 km"). Those are sums, and the kernel does them.

Crew parts read the campaign's species. A couch, a berth or a habitat's room per person is sized from the species data, so a set built for one kind of crew fits another without a second set, and nothing in a part says "human".

## 4. What stops a part lying

The rule in one line: **a part states inputs, the kernel works out the rest, and the kernel labels what is left.**

### 4.1 Three kinds of figure

| Kind of figure | Examples | Where it comes from | Can the maker type it? |
|---|---|---|---|
| **Geometry** | volume, area, length, aperture | the shape, by `shape_volume` and `shape_area` | No. Change the shape and it follows |
| **Worked out by a block** | tank wall mass, truss mass, mass by kind per square or cubic metre, radiator heat shed, array watts at the ship's sunlight, dish gain, shield mass | the cited blocks in `base-physics`, run by the kernel | No. The card shows the block and its inputs |
| **Stated** | an engine's thrust and exhaust speed, a plant's watts per kilogram, a stage's dry mass, a weapon's beam power | the maker | Yes, and this is the only place a part can be wrong |

### 4.2 What happens to a stated figure

A new read-only kernel op, `check_part` (and `check_set` for a whole pack), takes a part and answers, for every figure: the value, where it came from, the block or mark that judges it, and a verdict. It reuses what `base-tech` already holds:

- **Against the marks.** Each figure has cited marks: built, allowed, ceiling. At or inside "built" for its year is **Real**. Past built and inside allowed is **Plausible** (no known law forbids it, nobody has built it). Past the ceiling is **Fictional**.
- **Against the balances.** The books must close: the fuel's energy must pay for the exhaust's speed; thrust times exhaust speed needs that much jet power from somewhere; waste heat must leave. A chemical fuel with a torch's exhaust fails "energy pays for the exhaust" and is Fictional by arithmetic, with the sentence the balance already carries ("the exhaust is 9 times as fast as its fuel's energy can make it").
- **Against its year.** A figure better than its advance gives at that year is "ahead of its year". The Yard offers the two honest ways out: move the year, or keep the year and let the maturity rule make the part bigger, which is the existing prototype rule.
- **Against its own shape.** A tank drawn too small for its stated propellant, a bell too small for its thrust, a habitat smaller than its berths: a warning naming the number that disagrees, with a press to resize the shape or the figure (design 8B.2).
- **Fictional parts say where things go.** A Fictional part is asked the four questions `base-tech` already lists (what it gives off, where the heat ends up, what it pushes on, where the energy comes from), so the heat, light and momentum books still close in play.

Nothing is refused. A reactionless drive is a fine part. It carries the Fictional mark and the name of the law it steps past, its set shows the store's existing **Fictional physics** badge, and a ship built with it says so on its card.

### 4.3 Why the label cannot be faked

- The label is not stored as truth. The Yard shows it, the pack may carry it as a hint, and **SSE4 works it out again when the pack loads**, the same way pack kinds are already worked out from contents (store packs ruling, 27 Nov 12:05).
- A source on a figure is the maker's word. In a user's pack "cited" reads as "the maker cites (source)". Only the official `sse.*` packs go through the master citation list.
- New physics is never hidden inside a part. A part can name an advance; an advance moves figures for one builder's constructs and is plain pack data. A changed formula block is a physics change, named with an explicit `replaces`, and the pack is then also labelled Physics on its card and shelf (existing rule).

## 5. One ship design record

The lock-in review and the V3 importer both found there is no single record for a ship design. The Yard needs it to put ships in a set. One record, `sse.design/1`, under `construct.design` and in a pack's `designs` list:

| Field | Holds |
|---|---|
| `id`, `name`, `about` | under the pack's own id |
| `year`, `ladder`, `level` | the year its parts were read at, so a design never changes figures when reopened with a different slider (lock-in finding) |
| `parts_from` | the packs its parts come from, each pinned by id, version and fingerprint |
| `build` | the `sse.build/1` recipe: parts clipped on parts |
| `fit_out` | crew count, fittings by count, shielding |
| `compound` | for a ship of ships or a station of modules: the member designs and their mounts (CM templates) |
| `paint` | colours, finishes, the name's place, a logo |
| `stated` (`made.stated`) | for a design with no parts yet: the plain ship figures (wet and dry mass, exhaust speed, push, crew, cargo, sensors by kind), each marked authored or imported |

- **Sums are never stored in it.** `ship_sums` reads the build at the design's year. A listing on the store may show figures "as published", stamped with the kernel build that worked them out.
- **Old ships are the `stated` form.** V3's 104 shipped ships, Alex's real ones, and the six stock ships in `base-nav` become designs with stated figures and no parts. They fly at once, since flights read the ship record `ship_sums` gives. Each offers "Draw it up from parts", which hands the stated figures to the broker as the job ("Build it for me") and gives back a real build to adjust. V3 sensors become sensor parts with real function where V3's definition maps to a band and aperture, and stay a stated line where it does not.
- **A station and a land structure are the same record** (ruling 14A.1): whether it moves is read from its parts.
- This record is core SSE4 and is wanted by the importer today, so it should be built there, not in the Yard (section 12).

## 6. A set, as a pack

A set is one `sse.pack/2`, labelled `universe` by its contents, on the **Constructs and parts** shelf.

```
maker.set-name  1.0.0
  about          title, summary, maker, shelf, credits, fan_setting, changes
  requires       sse.base-parts ^1 (the port sizes); any other set its ships use
  palette.eras   only eras it adds
  palette.parts  its parts (sse.part/1)
  designs        its ships, stations and land structures (sse.design/1)
  tech.advances  any advance its parts carry that base-tech lacks
  shapes         profiles and, later, models and textures, as data inside the pack
```

- **Parts and ships may travel together or apart.** A ship pack `requires` the parts sets it is built from and never copies their parts (store packs 3.1). The Yard works the `requires` out; nobody types it.
- **Versions.** Semver. A published version never changes. Fixing a figure is a new version with a one-line `changes`. Campaigns pin the version they adopted and are offered the update.
- **Fingerprint.** One, the kernel's content hash, as the settings door thread is settling it. The design record pins by it.
- **Ids.** Everything under the pack's own id. A draft is `local.<name>` and is renamed on first publish; Explorers already refuses `local.*` and reserves `sse.*`.
- **Free or paid.** As already ruled: uploads are suggested free; selling is by invitation through Stripe Connect with Alex keeping 20%; a priced pack is scanned and its first version seen by a moderator; a set with a named setting is Fan-made and is never offered a price box; a set holding downloaded data is Free only. A paid ship pack may require a free parts set.
- **Fan homages** are settled (27 Nov 12:04) and not asked again here: users may publish them free under the disclaimer; nothing we ship or feature carries a named ship from film, TV or games. The Yard's own examples and the official sets follow that. The Yard does not check names.
- **Building on others' work.** Requiring someone's parts is always allowed. Opening a published set in the Yard to make a variant is offered only where its licence allows (the default CC BY 4.0 does), keeps the credit chain by itself, and is never offered for a paid set (question 7).

## 7. The Yard itself

### 7.0 Ruling, 8 Dec 2026 14:55 UTC: one Shipyard inside SSE4, no second program

Alex: "should we build this all into SSE as the 'new bit' is quite small. keep it as 'the ship yard' within SSE... this seems like that 'extra bit' is not worth a whole new program"; and 14:56: "This was just to model 'the blocks' used to build the ships - but no point in duping 'building ships' from these between apps."

So this wins over 7.1 and answer 1 of 14A where they differ:

- **There is no separate front door, address or shell.** The Shipyard is one place in SSE4's Workshop. It holds the ship builder that exists (the only place ships are built), and adds the block modeller (the bench, Shape and look, Skins) and Sets and Publish.
- **Ships are never built anywhere else**, and SSE4 keeps seeing the parts, since flights, staging, mounts, power, sensors and the cutaway read them.
- A link (from the store's "Open in the Shipyard", or shared) opens the app straight into it. Its screens load only when opened.
- "The Yard" in this note now reads "the Shipyard". `packages/yard/` is not a second shell: the new screens live with the builder's views.

### 7.1 What it is and where it lives

**Recommended: the SSE4 builder opened in a maker mode, behind its own front door.**

| Option | For | Against |
|---|---|---|
| A new site with its own code | free to look different | a second renderer and a second set of sums, which is exactly what the 6 Dec review and PR 1030 removed |
| A section of Explorers | one account, next to the shelf | Explorers is a store (SvelteKit and Supabase) with no kernel and no 3D; the kernel is about 18 MiB of wasm and cannot run in its Worker |
| **The builder in maker mode, own front door** | one renderer, one kernel, one part format; a part looks and sums in the Yard exactly as it will in play; "try it in SSE4" is one press | shares the app's build, so it follows the app's UI overhaul later (which is wanted) |

So: a small second shell in the SSE4 repo (`packages/yard/`), served by the same deploy at its own address, and also reached from the Workshop rail as "Parts yard". It reuses the builder's scene, the blueprint stage, the kernel client and the tokens. To a visitor it is a site of its own; underneath there is no second implementation. It signs in to Explorers by the device pairing that already exists.

It should sit on the same origin as the app, so a draft set is in the app's own library the moment it is saved and no file has to be carried across.

### 7.2 Its five places

1. **Sets** (the front door). The maker's sets as cards, each with its parts and ships counted, its worked-out marks, and its state: draft, published, update ready. "New set" asks a name, a year or era and a licence, nothing else. "Start from" offers the generic tin cans and, where the licence allows, any set from the shelf.
   **View a set, and copy it** (Alex, 8 Dec 15:04 UTC: "sets should have the option to 'view a set' and the ships made in it... see all the parts. Allow a copy to clone and make your own by editing an old one (best way to learn)"). Any set, yours, an official one or one from the shelf, opens as a page: its ships and stations as pictures, and every part by use with its mark. Any ship opens in the builder to be taken apart; any part opens to show its shape, surface and figures. **Copy to make your own** makes a whole draft copy under the maker's own id, on their device, free to edit. The credit to the original is kept automatically and travels with the copy. A copy is offered where the licence allows (the default CC BY 4.0 does, and all official sets do) and never for a paid set (answer 7). Single parts and ships can be copied the same way.
   **Default blocks, and many designs of one kind** (Alex, 8 Dec 15:05 UTC: "We can have a set of 'default blocks' - simplest they can be for every basic component - a sensor array, a fuel tank. A user can make MULTIPLE fuel tank designs to use on their ship"). One plain default block exists for every basic kind of part: a tank, an engine, a radiator, a sensor array, a crew room, a truss, a dock, and so on. Each is the simplest shape that does the job, with a plain surface and figures straight from the blocks at the set's date. They are the base parts the builder already ships with, kept complete so that no kind is missing; they are always in the palette, and a set never has to restate them. "New part: say what it is" (section 10.2) starts from the default block of that kind. A kind is not a slot: a set holds as many designs of one kind as the maker wants (a long tank, a drop tank, a tank shaped to sit under a skin), each with its own id, name, shape, look and figures, and a ship may use any mix of them. In the palette, designs of one kind sit together under that kind, the default first.
   **The default blocks are also the checklist** (Alex, 8 Dec 15:05 UTC: "That means the user KNOWS what they need (as a minimum) to actually WORK in SSE. They can always pick blocks from other packs - but this is a 'completeness' for a particular 'look'. Also a user may create several 'tanks' - each with different specs"). The list of default blocks is the list of kinds a working ship needs. A set's page shows it as a completeness line for its look: "Your look covers 9 of 14 basic kinds", with the missing kinds named and one press to start each from its default block. Completeness is advice, never a gate: a set that covers three kinds is a valid set, its ships simply use default blocks or another pack's parts for the rest, and the listing says which. A set that covers every kind earns a "Complete look" line on its listing. Several designs of one kind may differ in specification as well as shape (a small light tank and a big cold one); each is judged on its own by `check_part`.
2. **The bench** (one part). The blueprint stage with the part on it. Left: the shape, drawn as a profile with handles, and the connection points, placed by pressing the shape. Right: the figures, in three groups as section 4.1, each saying where it came from, with the verdict live beside each stated figure. A year slider shows how the part reads across eras. Paint and name areas are a tab. "Clip it on a test rig" puts it on a standard test ship in one press.
3. **Ships** (the builder, unchanged). The palette is the set's parts plus what it requires. "Keep in this set" saves a design record. Stations and land structures are built here too.
4. **Proving flights.** A fixed list of plain jobs in Sol, each the spec sentence ("carry 20 tonnes from Earth orbit to Mars orbit and back with 2060 technology"), run for every ship in the set by `ship_sums` with legs, and where built, by `can_fly`. One table: which ship does which job, with what to spare, and what it cannot do and why. This is the maker's test, and it is also what the store listing shows.
5. **Publish.** The listing exactly as the store will show it, the checks of section 9 run in the page first, the worked-out badges, then Save the file or, when connected, Publish.

### 7.3 Testing a part in SSE4 before publishing

Three rungs, each a press:

- **On the bench:** the verdict, live, as figures and shape change.
- **On a rig and on the proving flights:** the part on a real build, summed by the same op the game uses.
- **In SSE4:** "Try it in SSE4" adds the draft set, as `local.<name>`, to a scratch campaign through the app's own library and opens the builder there with the set on the palette. Flights, the Power card, sensors and the landing verdict all read it as they would a published pack. Saving again in the Yard replaces the draft. Nothing is uploaded. A draft never leaves the device until Publish.

The Explorers draft state (migration 0045) is then for a maker who wants to see their own listing before it goes on the shelf.

## 8. Catalogues on Explorers

- The **Constructs and parts** shelf leads with the official sets: Sol today (the historic craft, on the store already) and the future sets of section 11.
- A set's page shows its parts as a grid by use and its ships with a picture each, the era it covers, its marks and badges, its proving flights table, and what it needs. Pictures are drawn by the Yard at Publish and sent as listing pictures, so the store needs no 3D.
- Buttons: **Open in SSE4** (adds it through the "this needs" sheet) and **Open in the Yard** (to build with it, or to vary it where the licence allows).
- This needs covers on V4 items, which the store does not have yet (section 12).

## 9. Uploads are untrusted

A pack is data, never code (store packs section 6). For parts and designs that means:

1. **Strict shapes.** `sse.part/1` and `sse.design/1` refuse unknown fields. Every list has a cap: 500 parts and 200 designs in a set, 64 connection points and 64 profile points on a part, 2,000 parts in a design. Numbers must be finite and within stated bounds; a shape with no size is refused.
2. **Words are plain text.** Names, notes and credits have length limits and are drawn only through the app's safe-text path (PR 1067; the gate `tests/ui/no-raw-html.test.ts` refuses raw HTML on pack data). A link is text until pressed, and only http and https.
3. **Nothing is fetched for a pack.** Shapes, pictures and textures are data inside the pack, of listed types.
4. **Pictures and logos are re-made.** Decoded and encoded again by the app at a capped size, as the GM's own pictures already are, so nothing but pixels survives.
5. **The same checks in three places.** One checker and one file of test cases, shared by the Yard (before Publish), Explorers (on upload) and the app (on load), as `scripts/pack.mjs check` already does for packs. The store never trusts that the Yard ran it.
6. **Physics labels are the app's.** Explorers cannot run the kernel, so on the store a set's Real, Plausible and Fictional counts are "as worked out when published". SSE4 works them out again on load and shows its own. A small checker the store can run itself is a later option.
7. **Limits on work.** Loading a set runs `check_set` once, within the kernel's existing budgets. A set that would take too long says so and loads without its marks, shown as unchecked.
8. **Reports, holds and withdrawals** work as for any item. Removing anything published stays Alex's alone.
9. **Uploaded 3D models, when they come** (section 10): one binary file type, parsed in a worker with no script, no outside addresses, a short list of allowed extensions, caps on triangles and texture size, textures re-made, stripped to geometry, materials and textures.

## 10. What a part looks like: shapes, materials, skins (added 8 Dec 2026, proposed)

Alex, 8 Dec 2026, 12:58 to 13:03 UTC, after reading the first version: "i envisaged more of a 3d editor to 'create the shapes' - so a 'module' can be made universe specific. Also a means of simply texturing - using some simple procedural textures. All GPU friendly. Stuff you have now is very much about giving it its capability rather than what it looks like." Then: "ensure all those proc textures are available in teh main prog. And yes users should be able to add their own using this designer." Then: "shimerijg, metallic.... all teh matreials properties a modern GPU can provide... even transpatrent... The user will clip together the skeleton... and then the skinning can put a nice shell around all the raw tanks... even a spaceship built homogenously... will in fact look like a load of docked parts inside, because you will want to have bulkheads and areas to pressure off. But they may not be constrained by our nice, simple spheres. High-end technology means probably bulkheads can be made any shape... once you put the skin over the top, it can look like a sleek spaceship that can be painted and have its name put on." And: "bring in some of the stuff we've been playing around with in the main program around technology levels, effectively removing physics limits and getting smaller over time, like radiator capability... very closely associated with the date."

This section replaces the first version's "shapes drawn from profiles". It is proposed; its questions are in 14B. The mock-up's "Shape and look" and "Skin a ship" screens show it.

### 10.1 A part has two halves

| Half | Holds | Who reads it |
|---|---|---|
| **What it does** | figures, connection points, year, rules (sections 3 and 4) | the kernel |
| **What it looks like** | a form, materials, where a name may go (fields `form`, `materials`, `looks`, already reserved in `sse.part/1`) | the renderer |

They meet in one place: **the room inside and the skin area are measured from the form**, by one piece of code, so a look can never claim room it does not have.

**A look can be swapped without touching the figures.** A part may carry several looks, and a pack may bring looks for another pack's parts. That is how a module is made universe specific: the same 6-berth habitat with the same figures, drawn as a ribbed white can in one setting and a six-sided plated slab in another. The Yard's "hold the room" keeps the inside volume fixed while the shape changes (the length follows), which is Alex's "you got the volume, that is all that matters". A look that changes the room by more than a small tolerance is a new part, and the Yard says so.

### 10.2 The form: a 3D editor made of a few numbers

A form (`sse.form/1`) is built from up to eight **bodies**, each of one family:

| Family | Made of | For |
|---|---|---|
| **Hull** | stations along a spine. Each station has a size, a cross-section (how squared off, how many flat sides, how flattened), an offset and a twist | tanks, cans, wedges, raked and swept hulls, pods, bells, nacelles |
| **Panel** | an outline and a thickness | wings, radiators, arrays, fins, doors |
| **Lattice** | a path and a bay rule | trusses, spines, booms, gantries |
| **Ring** | a hull bent round a circle | spin habitats, hoops |
| **Dish** | an aperture and a depth | antennas, mirrors, sails |

Plus **details**, which are rules and not models: ribs every so many metres, bands, rows of windows, hatches, blocks of fittings, each repeated or mirrored by the renderer. And **mirror** and **array** on any body.

The editor is the blueprint stage. Stations are dragged on the fixed side and top walls or by handles on the 3D model; the cross-section is picked or pulled; details are switched on and spaced. It is not a mesh sculptor, on purpose:

- **GPU friendly.** A form is a few dozen numbers. The renderer builds its triangles at the detail the view needs (three levels), draws identical parts as instances, and merges a ship by material. Budgets: 24 stations a body, 8 bodies and 8 detail rules a part, about 4,000 triangles a part up close and a few hundred far away.
- **Physics can read it.** Volume and area come from the stations exactly, by the code that today reads `shape_volume` and `shape_area`.
- **Safe.** Numbers only, each with bounds.
- **One mechanism.** The shapes the builder draws from a part's kind today (`builder-shapes.ts`: domed tanks, ribbed cans, bells) become default forms written as data, and the 68 parts on main get theirs from it.

**Where a shape starts** (Alex, 8 Dec 15:02 UTC: "How do you create the initial shape?"). Nobody starts from an empty stage. There are five ways in, and all end in the same editable form:

1. **From what it is.** Say the kind and one size ("a tank for 85 m3", "a habitat for 6", "an engine with a 2 m bell"). The Shipyard gives the set's usual shape for that kind, already the right size, in the set's style. This is the default.
2. **From a starter shape:** can, ball, box, wedge, cone, ring, panel, truss, dish.
3. **By drawing its outline.** Press points on the blueprint's side wall to draw the profile; the Shipyard spins it into a hull. Draw on the top wall as well and it becomes flattened, waisted or swept to match.
4. **From a part that exists:** copy one from this set or any set whose licence allows, and change it.
5. **A skin starts by fitting itself** round the parts chosen for it (10.5).

After that it is refined the same way whichever door was used: drag a station, press the outline to add one, change a cross-section, switch details on.

**Smooth in True, polygons in Wireframe** (Alex, 8 Dec 15:01 UTC: "the real renderer should have smoothing to make these look less polygonal (in true) - use the polys in wireframe"). Because a form is a curve and not a mesh, the renderer knows the true surface:

- In **True**, surface directions come from the form itself, so a round hull shades as round however few triangles it has, and the outline gets more segments as it fills the screen so the edge is never visibly stepped. An edge is hard only where the form says so: a flat side, a chine, a step. A six-sided hull keeps six crisp edges; a round one has none.
- In **Wireframe** (all four looks: Lines, Vector, Flat, Flat lit) the same form is drawn as its stations and section lines, coarse on purpose, which is also what the editor's handles sit on.
- The mock-up is faceted only because it is drawn without the real renderer.

Uploaded models stay later, and are needed less.

### 10.3 Materials: everything the graphics card offers

A material (`sse.material/1`) is data:

- **Surface:** colour, metallic, roughness, clear coat, sheen, shimmer (thin-film colour that shifts with angle), brushed direction, see-through (clear or tinted, with thickness), glow, and cut-out for meshes and grilles.
- **Up to four pattern layers** on top (10.4).
- **A coating**, picked from the data sheet's coating rows. This is the one part of a material that physics reads: sunlight absorbed and heat shed. Everything else is looks, and looks never fake a fact.

Glow follows the power ledger where it is a light (windows dark when the ship is dark). Anything that moves in a material runs on the campaign's clock. A see-through wall is weighed as what it is made of, so a glass dome has glass's shielding. On a phone (WebGL2) see-through falls back to plain transparency and shimmer to a tint; nothing else changes.

### 10.4 Patterns: one library for the whole app, and people can add their own

**One pattern library in the renderer, used everywhere a built thing is drawn**: ships, stations, megastructures, land structures, cities, and the builder's Paint tab in the main program. It replaces the single panel texture ships have today. The list ships as pack data in a base pack, so it is on every palette without the Yard.

- **The shipped patterns:** panels, staggered plating, hex plating, tiles, bands and chevrons, ribs and corrugation, ridged foil, rivets, weld seams, brushed streaks, wear and grime, solar cells, mesh, window rows, blotch camouflage.
- **Worked out by the graphics card, in real metres**, on the surface of the form, so a stretched part keeps one-metre panels and never smears. No picture files. Edges are filtered so nothing shimmers at a distance, and far away a material folds to its average colour.
- **One shared shader** with a small table of material rows, so a whole ship is a handful of draw calls.

**People make their own in the Yard.** A user's pattern is a **recipe**, not shader code: up to 16 steps chosen from a fixed list of pieces (cells, stripes, rings, dots, bricks, hexes, noise) and ways to join them (mix, mask, multiply, bend, repeat). The app turns the recipe into the shader. It is bounded and it is data, so it is safe to publish, and it travels in the set as a Looks item that anyone who adds the set can use anywhere in SSE4. **The texturizer is the front of the pattern maker** (Alex, 8 Dec 14:59 UTC: "even better offer a procgen texturizer - a few parameters that can make interesting textures themselves"). Nobody has to assemble a recipe step by step. The maker picks a family (plating, hull tiles, grown, woven, crystal, corroded, circuit, cloth) and moves a few sliders: size in metres, how regular, contrast, depth of relief, edge wear, colour spread, and a seed, with a "surprise me" press. Each setting writes a recipe, shown live on the part, and the recipe can be opened and edited by anyone who wants more. It is offered before a picture upload, because it costs no file size and never smears.

A logo or decal is still a picture, re-made on the way in (section 9).

**Small picture textures are allowed too** (Alex, 8 Dec 14:59 UTC: "we do let people upload 'textures' that can be put on flat panels or wrapped... encourage small files"). A picture can be laid on a flat panel or wrapped round a hull as one more layer of a material, tiled in real metres. To keep them small and safe:

- each is decoded and encoded again by the app, so only pixels survive, and is stored once in the set however many parts use it;
- at most 512 pixels a side and about 200 KB each, and about 2 MB of pictures in a set, as pack values; the Shipyard shows the set's size as pictures are added and says what a procedural pattern would cost instead (nothing);
- the usual licence rule applies: a set with a picture that is not the maker's to share is not theirs to publish.

### 10.5 Skins: a hull over the working parts

A skin is the shell of ruling 14A.3, made to work across any skeleton.

1. **Clip the skeleton together** from working parts, as now. It can look blocky; that is fine, and a tin can may stay bare.
2. **Pick the parts a skin should cover.** The Yard measures them along the ship's axis, takes the outline that clears them all by a chosen gap, smooths it, and lofts a hull through it. A skin is therefore just a form (10.2) that fitted itself.
3. **Give it a style:** sleek, faceted or slab, nose and tail, chines; then pull any station by hand. Styles are the set's, so a universe has its own hull language.
4. **Several skins, joined.** A ship with pods on pylons gets a skin for each group and fairings between them, so swept and many-hulled silhouettes are made from the same tool.
5. **Paint it and name it.** A skin takes materials like any form, and carries the ship's name and logo.

What physics does with it:

- Its mass is its area times its material's areal mass. An aero skin writes the ship's entry and landing figures; a heat shield face writes the shield.
- **Things that must see space stay outside or get an opening**, cut automatically: engine bells, radiators, sensors and dishes, ports, bay doors. A radiator left inside a skin sheds nothing, and the builder says so. A hull that is itself the radiator is an advance, with a date.
- The parts inside keep working and show through "See inside" and the cutaway.

The same tool makes a station's hull or a dome over a surface base.

### 10.6 Shaped rooms: bulkheads of any shape

Inside a skin, the tanks, holds and cabins need not be balls and cans. A **shaped room** is a part whose form is a slice of the skin between two bulkheads (and decks). It is still a tank, a hold or a habitat on the bench, with the same figures and lines; its volume is the slice's.

- No switch turns this on at a tech level. A pressure wall that is not round carries its load by bending and weighs more, by a cited block that reads the wall material's strength. With early materials a shaped tank is absurdly heavy and the Yard shows it; as the date advances and materials improve it becomes the sensible choice, with almost no wasted room. This is the future tech rule: an advance moves a figure, the block still runs.
- So a sleek ship built as one piece still reads inside as a row of docked parts, which is what Alex described, and compartments still close off under damage rules later.

### 10.7 The date drives the size

The tech pack already holds, for each figure (radiator temperature, waste heat, exhaust speed, strength for weight, power per kilogram), what was built, what is allowed and where the ceiling is, and how an immature version is worse. The Yard makes the date the main control:

- **Every set has a timeline**: its eras, the level each sits at, and from those each figure's value by date. The default is the base ladder. A set may bend it (fusion in 2050 in this universe), and the bend is marked on every part it touches.
- **A part names its advance and its date, and the figures follow.** Drag the year on the bench and the same drive needs fewer radiators, thinner walls, a shorter spine. The mock-up's bench shows the radiators shrinking with the year.
- **Past a ceiling is Fictional by arithmetic** (section 4), which is how "removing a physics limit" is said honestly: the heat sink that sends heat nowhere is a part with a date and a mark.
- A **tech sheet** screen in the Yard shows a set's figures as lines across its dates, each point marked built, allowed, ceiling or past it.
- This is the unbuilt CM15 (era and trend). It is brought into this track so the Yard and the main builder read one timeline.

## 11. The official future sets, built in the Yard

Built by us in the Yard as its test, prepared as files, published by Alex on the official account (`sse.*` ids are admin only). No named ships, no trademarks, drives under their physics names only (the Atomic Rockets naming is still parked). Each set is about 40 to 60 parts, 10 to 12 ships, two or three stations and one or two land structures, and each passes its own proving flights.

Almost every part in them names an advance and a year and states nothing else, so the figures come from `base-tech` and move if the limits are edited.

| Set | Era | Marks | Parts it brings | Ships and constructs |
|---|---|---|---|---|
| **Inner system** `sse.parts-inner-system` | 2030 to 2079 | Real and Plausible | nuclear thermal rocket, big solar-electric and reactor-electric drives, space reactors, depot tanks with boil-off control, inflatable and spun habitats, aerobrake shells, landing gear for low-gravity worlds, ice and regolith processors, standard pods, long booms for sensors | orbital tug, Moon ferry, Mars transfer ship, cycler, depot, ice hauler, lander, frame freighter, survey probe, surface base modules and a rover garage |
| **Fusion** `sse.parts-fusion` | 2080 to 2199 | Plausible | fusion torch, magnetic nozzle, hot radiators, shadow shields and long spines, liquid couches, closed-loop habitat rings, big light sails and the beam station that pushes them, gas-giant skimmers | torch liner, courier, outer-system tanker, sail freighter, patrol cutter, drone miner, spin station, a moon base |
| **Interstellar** `sse.parts-interstellar` | 2200 on | Plausible, near the ceilings | relativistic drives, kilometre spines, dust shields, sleeper berths, braking sails, very large radiators | relativistic probe, sleeper ship, generation ship, beam station, a seed lander |
| **Past the limits** `sse.parts-beyond` | any | Fictional, every part saying which law and where things go | a jump drive as a rule with a rating, gravity plates, a heat sink, a reactionless drive, a force screen | a small starship, a liner and a freighter that need no radiators or tanks, to show what the limits were costing |

The generic "tin cans" of today (tanks, cans, nodes, trusses, panels) stay in `sse.base-parts`.

The fourth set is separate on purpose: the first three never carry the Fictional physics badge, and a GM who wants a harder setting simply leaves the fourth out. It is also the honest base for most homages and for the Traveller pack's ships later.

## 12. What it needs from SSE4, and when

| Need | Owner today | State | The Yard can build on it |
|---|---|---|---|
| Ship and station sums in kernel blocks, one op | "Move ship and station sums into the kernel" | done (PRs 1030, 1057) | now |
| `base-tech` limits, marks, balances, advances | FT1 | done as data | now |
| The part format frozen as `sse.part/1`, strict, ids under the pack's id | builder thread with "Build one settings door for packs" | the format exists; the rename and freeze are part of the contract work in flight | once the contract version lands; the bench can start on today's shape and follow the rename |
| Pack contract version, one fingerprint, `sse.` reserved | "Build one settings door for packs" | in flight | needed for Publish, not for the bench |
| `sse.design/1`, one ship design record | nobody (review row 15; V3 mapping gap 2) | missing | needed for "Keep in this set"; recommended as its own small SSE4 package now, shared with the V3 importer |
| `check_part` and `check_set` | new, this track | a new kernel file and one op table row; its own area golden; no core golden move | first Yard package |
| A seam in the builder: take a palette from a draft set; "Edit this part" | builder thread | small | agreed with the builder thread before the bench is built |
| Trend-predicted figures (CM15) | not started | the ladder's maturity rules cover the sets for now | not blocking |
| Any-angle parts, shells and skins (CM16 later) | builder thread, not started | | sleek homages wait on it; tin cans and spines do not |
| Covers on V4 items; the store's checker reading parts and designs | Explorers | not built | needed for the set pages of section 8, not for publishing a file |
| Connect and Publish from the app (SP8) | "Build store packs in the app", not started | the web upload page works | Publish is "Save the file" until then |

Where it does not compete: the Yard's own code is a new package and a new kernel file. It asks for no slot in the core golden lane. It leaves the builder's layout alone, so the UI overhaul restyles both at once.

## 13. Packages and the first slice

In the order Alex gave: the site first, then the sets made in it.

| Package | What | Where | When |
|---|---|---|---|
| YD0 | `sse.part/1` and `sse.design/1` written down as strict formats with shared test cases; old ships as `stated` designs; a kept build records its packs and year | SSE4 core, with the settings door, builder and importer threads | now: this is architecture, and others wait on it |
| YD1 | `check_part` and `check_set`: every figure's source, block and verdict, from the marks and balances | kernel, new file | now, beside YD0 |
| YD2 | The Yard's shell and the bench: draw a shape, place points, state figures, see the verdict; plain looks | `packages/yard/` | after YD1 |
| YD3 | Sets: the pack sheet, the builder on a draft set's palette, Keep in this set, Save the file | Yard | after YD0 and YD2 |
| YD4 | Proving flights, and Try it in SSE4 | Yard | after YD3 |
| YD5 | **The Inner system set, built in the Yard**; what was awkward goes back into YD2 to YD4 | content, ours | after YD4; published by Alex |
| YD6 | Fusion, Interstellar and Past the limits sets | content | after YD5 |
| YD7 | Explorers: checker reads parts and designs, covers, the set page, Open in the Yard | Explorers | any time after YD0 |
| YD8 | Connect and Publish from the Yard | with SP8 | when SP8 lands |
| YD9 | One material and pattern library: `sse.material/1`, the shipped patterns, one shared shader, ships and stations drawn through it, on the builder's Paint tab (10.3, 10.4) | renderer, own files | now, in parallel (question 14) |
| YD10 | Forms: `sse.form/1`, the mesher at three levels of detail, volume and area from stations, default forms for today's parts (10.2) | renderer and the kernel's part reader | after YD0 |
| YD11 | The shape studio in the Yard: stations, sections, details, looks and "hold the room"; the pattern maker (10.1, 10.2, 10.4) | Yard | with YD2, after YD9 and YD10 |
| YD12 | Skins: fit to a skeleton, styles, openings, fairings, name and logo (10.5); with the builder thread's CM16 | builder and Yard | after YD10 |
| YD13 | Shaped rooms and the bent-wall block (10.6) | kernel block and Yard | after YD12; core golden lane for the block |
| YD14 | The set's timeline and the tech sheet (10.7, was CM15) | kernel read and Yard | after YD1 |
| Later | uploaded models; sensor fields of view; a store-side physics checker; paid sets | | after the polish round |

**YD0 keeps a place for the look**: `sse.part/1` reserves `form`, `materials` and `looks`, so section 10 adds to the format and never changes it.

**First slice: YD0 to YD2.** It finishes two pieces of architecture the review already asked for, adds one read-only op, and gives a bench where one honest part can be made and judged. It touches no screen that the UI overhaul will move.

## 14. Questions for Alex, each with a recommendation

1. **Is the Yard the SSE4 builder in a maker mode behind its own front door, in the SSE4 repo, and not a separate codebase or a section of Explorers?** Recommended: yes. One renderer and one kernel, so a part reads the same in the Yard and in play.
2. **Is "the Yard" the name?** Recommended: yes, as "Parts yard" on the Workshop rail; it covers stations and land structures, where "shipyard" does not. Any name of yours wins.
3. **First version draws shapes from profiles and has no 3D model upload; uploads come later?** Recommended: yes. It is safe, small, and physics can read the shape.
4. **Every part is marked Real, Plausible or Fictional by the kernel, worked out again when a pack loads, and nothing is refused?** Recommended: yes.
5. **Four official sets: Inner system, Fusion, Interstellar, and a separate Past the limits set for jump drives and gravity plates?** Recommended: yes, with the fourth kept apart so the first three stay free of fictional physics.
6. **Cost: an optional figure on a part in a named unit, shown but not used by any sum, until the 4.1 economy?** Recommended: yes. Game packs can price parts their own way later.
7. **May a maker open someone else's published set in the Yard to make a variant, where its licence allows, with the credit kept automatically, and never for a paid set?** Recommended: yes.
8. **Start now with YD0 (the part and ship design formats, in SSE4) and YD1 (the check op), on Opus, beside the architecture work?** Recommended: yes. The V3 importer and the lock-in review both wait on YD0.

### 14A. Alex's answer, 8 Dec 2026 01:00 UTC

"Yes to all recs", in the project chat, to the eight questions above listed as all recommended yes. So:

1. The Yard is the SSE4 builder in a maker mode behind its own front door, in the SSE4 repo.
2. The name is "the Yard" ("Parts yard" on the Workshop rail).
3. The first version draws shapes from profiles; uploaded 3D models come later.
4. Every part is marked Real, Plausible or Fictional by the kernel, worked out again on load; nothing is refused.
5. Four official sets: Inner system, Fusion, Interstellar, and a separate Past the limits set.
6. Cost is an optional figure, shown and never summed, until the 4.1 economy.
7. A maker may vary someone else's free published set where its licence allows, credit kept automatically; never a paid set.
8. YD0 and YD1 start now, on Opus, beside the architecture work.

### 14B. Questions on section 10 (the look), 8 Dec 2026, each with a recommendation

Answer 3 above ("shapes from profiles") is replaced by question 9.

9. **Is the 3D editor built from bodies, stations and detail rules (10.2), not free mesh sculpting, with uploaded models still later?** Recommended: yes. It is GPU friendly, safe, and physics can measure it.
10. **One material and pattern library in the renderer for every built thing in the main program, with users' own patterns as bounded recipes and never shader code?** Recommended: yes.
11. **May a pack bring new looks for another pack's parts, with the figures untouched?** Recommended: yes. It is how a module becomes universe specific without a second copy of its physics.
12. **Are shaped rooms allowed at any date and simply heavier by the block, with no tech switch?** Recommended: yes.
13. **Does each set own a timeline (figures by date), defaulting to the base ladder, read by both the Yard and the main builder?** Recommended: yes.
14. **Start a second builder now for the material and pattern library (YD9), beside the formats and the check?** Recommended: yes. It is renderer work in its own files and the main program gains from it at once.

## 15. Not in this design

- The economy, build time and yards as places in a setting (4.1).
- Damage, break-up and combat rules beyond the weapon reach terms that exist.
- Traveller's ship rules (held until the base is built, ruling 14B.2).
- Changes to how flights work. Players never hand-pilot; nothing here changes that.
- Any change to what is already published on Explorers.
