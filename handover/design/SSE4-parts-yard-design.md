# SSE4: the Yard, where people make parts, sets and ships for the store (track YD)

7 Dec 2026. Design only, no code. Thread "Design a ship parts creator site" (Fable). **ACCEPTED by Alex 8 Dec 2026 01:00 UTC ("Yes to all recs", cmsg_01GfHXPYo5jriztTyorb19BHR7PfDS4MSuLSRYVMbbT4rP): all eight questions of section 14 answered yes as recommended.** Builders may take the packages of section 13 in order, starting with YD0 and YD1. **Section 10 (the look) and questions 9 to 20 ACCEPTED by Alex 8 Dec 2026 15:24 to 15:33 UTC ("YEs to all", cmsg_01GfHXPYo5jriztTyorb19BHQ4e9E1b5SntQk3uTxePx1R); answers in section 14C, package changes in 13A. Question 21 (landing and take-off, 10.8) answered "Perfect" 15:39 UTC. **Sections 16 to 21 and questions 22 to 30 ACCEPTED by Alex 9 Dec 2026 00:09 to 00:10 UTC ("yes...", then "all looks good - we need to upgrade our ship builder i guess", cmsg_01GfHXPYo5jriztTyorb19BHJPcUKTq4SkKqEGYykPo9hh), all as recommended; build order in 13B.** The repo copy at `handover/design/SSE4-parts-yard-design.md` (PR 1097) is the one builders follow; it carries the builder's corrections (pack-contract ids, `sse.design/1` with `made.stated`, `does.sense`, sets as `sse.pack/2`). **Section 10 (what a part looks like) was rewritten on 8 Dec from Alex's words of 12:58 to 13:03 UTC and is proposed; its questions are 14B.**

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

**The seam, and why it stays one program** (Alex, 8 Dec 15:26 UTC: "The Yard lets you design and build ships - SSE4 main lets you fly them. We could cleanly break this into 2 programs at this seam. Worthwhile or are we happy with it as a subprogram within the main repo. Lazily loaded I guess"). Recommended, question 19: one program, one repo, the Shipyard loaded only when opened, with the seam kept clean enough that a split would be cheap later.

- Why not two programs: both need the same kernel (about 18 MiB), the same renderer and pattern library, and the same save, since kept designs live in the save. Two programs would ship those twice or need a shared store between them, and could drift apart in version so a ship's sums differ between where it was built and where it flies. "Refit in the Shipyard and come back", trying a ship in flight, and downloading the app to run offline all work without effort only when it is one app.
- What keeps the seam honest: the Shipyard is its own lazily loaded part of the interface. The flying side and the Shipyard talk only through records and kernel ops: `sse.part/1`, `sse.design/1`, sets as packs, `ship_sums`, `check_part`. Neither imports the other's screens. A test in the repo refuses an import across the seam, the same way other gates work.
- What a user who never builds pays: nothing. The Shipyard's code and its editor are not downloaded until the Shipyard is opened; drawing a ship in flight needs only the shared renderer and the pattern library.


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

**One pick and place, the one SSE4 already has** (Alex, 8 Dec 15:22 UTC: "we need to use the pick and place of what we have in SSE4... so this is just more clarity AROUND what we have"). The Shipyard adds no second way of handling things. The ship builder's existing interaction (pick from the palette, it clips at connection points, turn it, stretch by the wheel, budgets counting down, the blueprint behind) is kept exactly and is the only one. The new work reuses it: bodies of a form are picked and placed on a part the same way parts are placed on a ship; decals are picked and placed on a surface the same way; skins and looks are picked from the same palette. What the Shipyard adds is order round it: sets as the home, the place line, the two sides of a part, the steps, and the checks. A builder of this track changes the existing builder's code only to give it those new things to place, never to replace how placing works.

**And it lives only in the Shipyard** (Alex, 8 Dec 15:25 UTC: "The SSE4 pick and place comes INTO the shipyard... not elsewhere or duplicated"). The ship builder and its pick and place move into the Shipyard and exist nowhere else in SSE4: one copy of the code, one entry (Workshop, Shipyard). No other desk or screen carries a builder or a cut-down copy of one; they carry the ship picker and "Refit in the Shipyard" (question 18).


**The flow, in one line: a set, then its parts, then its ships, then prove, then publish** (Alex, 8 Dec 15:16 UTC: "mockup needs to join things together... shape and look needs to refer to a set... 'skin a ship' skins which ship? The bench is for what? We need the 'user flow' reflected"). Nothing in the Shipyard is done in the air; every screen says what it is working on and what comes next.

- **All sets** is the start: open one, copy one, or start a new one.
- **The set** is home. It shows the set's parts and ships, its completeness, and the four steps.
- **Parts**: open one part of this set (or make a new one by saying what it is). A part has two sides on one screen with a switch: *what it looks like* (shape, textures, materials; section 10) and *what it does* (figures and their marks; this was "the bench"). The header always reads "Part in <set>: <name>", with Back to the set and Next: clip it on a ship.
- **Ships**: open one ship of this set. Two steps with a switch: *build it from parts* (the one ship builder) and *skin, paint and decals* for that same ship. The header reads "Ship in <set>: <name>", with Next: proving flights.
- **Prove**, then **Publish**, act on the whole set.
- A place line at the top ("Shipyard › Inner system › Parts › Habitat module") is the app's ordinary place line, so the Shipyard needs no navigation of its own.


1. **Sets** (the front door). The maker's sets as cards, each with its parts and ships counted, its worked-out marks, and its state: draft, published, update ready. "New set" asks a name, a year or era and a licence, nothing else. "Start from" offers the generic tin cans and, where the licence allows, any set from the shelf.
   **View a set, and copy it** (Alex, 8 Dec 15:04 UTC: "sets should have the option to 'view a set' and the ships made in it... see all the parts. Allow a copy to clone and make your own by editing an old one (best way to learn)"). Any set, yours, an official one or one from the shelf, opens as a page: its ships and stations as pictures, and every part by use with its mark. Any ship opens in the builder to be taken apart; any part opens to show its shape, surface and figures. **Copy to make your own** makes a whole draft copy under the maker's own id, on their device, free to edit. The credit to the original is kept automatically and travels with the copy. A copy is offered where the licence allows (the default CC BY 4.0 does, and all official sets do) and never for a paid set (answer 7). Single parts and ships can be copied the same way.
   **Parts are shown as the parts themselves** (Alex, 8 Dec 15:13 UTC: "the parts view should show the parts - a 2d snapshot - but I imagine the 3d shapes are simple enough to show with no speed reduction due to size"). Every tile in a set's page, in the palette and on a store listing shows the part's real shape with its look, never a stand-in icon. Because a form is a few numbers, the tiles are live 3D where there is a GPU: all tiles are drawn by the one renderer in one drawing surface (one view per tile, not one canvas each), each part fitted to its tile whatever its true size, with a scale bar or size caption so a 3 m tank and a 40 km truss are not mistaken for each other. A tile under the pointer turns; the rest stand still and are only redrawn when they change. Tiles off the screen are not drawn. Where there is no GPU, or for the store's listing pages, the same view is drawn once and kept as a small picture (draw once, shared store). This is soft: if a very large set ever makes the page slow, still tiles become kept pictures first.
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

**Sizes from a hand's width to thousands of kilometres** (Alex, 8 Dec 15:07 UTC: "users creating their own bay shapes and trusses is the best way. NB: we need scales that can go to km. eg: a cooling array. Or a truss section to put a black hole at the end of - so think of the 'most used' sizes AND the 'out there ones' that will inevitably be needed. So a slider for one is unsuitable for the other"). Makers draw their own bay shapes and truss sections; these are first-class forms, not presets. Size is never a plain slider:

- **Type it, with a unit.** Every length is a number box that takes mm, m, km (and any unit the app knows). This is the exact tool and has no upper limit set by the control.
- **Common sizes as steps.** Beside the box, a short row of the sizes most used for that kind at the set's date (a tank at 2, 5, 10, 20 m; a truss bay at 5, 10, 50 m), from the default block. One press each.
- **A ratio control for the rest.** Dragging changes size by proportion, not by metres (each notch is the same percentage), with times ten and divide by ten keys, so the same control is as usable at 3 m as at 300 km.
- **Long things repeat, they do not stretch.** A form marks which body is the repeating unit (a truss bay, a radiator panel, a ring segment). Making it longer adds units, so a 40 km truss is 4,000 good bays, not one bay pulled like toffee. The count is a figure of the part; the renderer draws repeats as instances and thins far ones to lines, so a huge part costs little.
- **A size family states its range** (question 16) from smallest to largest, and the kernel works the figures out at each size. Very large sizes are not refused: the strength, buckling and heat blocks judge them like any stated figure, so a truss holding a black hole reads Real, Plausible or Fictional with the reason, as section 4.
- **The stage keeps up.** The bench and builder view fit the part, show a scale bar, and draw a known thing for scale that changes with size (a person, a 100 m ship, a 10 km city, a small moon).

**Dock points: add, remove, move, and say what crosses** (Alex, 8 Dec 15:29 UTC: "In the existing modules there are TOO many clip on points I think (maybe they exist for a reason). So we need 'dock points' and 'what is transferred' on that connection (fuel, air, etc) as on the current designer. We will need a means of adding/removing/moving attach points in this editor").

What exists (base parts as read 8 Dec): 68 parts carry 124 points; most parts have one, and the busiest (habitats, the node, the truss) have six, two ends and four side ports. Each point already has a place (front, behind, port, hull, bay), a port size, a position, a facing, and its lines: power, propellant, air, people. So the data is not crowded; the crowding is in how the builder shows it, every point of every part lit at once.

- **A dock point is edited on the part like anything else placed on it**, with the one pick and place: pick "dock point", press the surface, and it sits there facing outward. Drag to move it (it slides on the surface and snaps to the axis ends, the quarter lines and the middle), turn it to change its facing, press delete to remove it. "Mirror" and "repeat round the axis" place a matched set in one go.
- **Each point says what crosses it**: a port size, and a tick list of lines. Today's four (power, propellant, air, people) plus heat (coolant), data, and load (it only holds, nothing flows). The list is the pack's, so a setting can add its own. A part with no load path to the rest of the ship, or a tank with no propellant line out, is said in the part's check, never refused.
- **Few points by default.** The default block of each kind carries only what its job needs (a tank: two ends; an engine: one; a node: six). "Say what it is" gives a new part that same few. More are the maker's choice.
- **A mounting surface for things that go anywhere.** For small things that clip on the outside (sensors, thrusters, decals of equipment, radiators), a part marks an area of its skin as "things may mount here", with what it can feed. That replaces rows of single points on a hull.
- **The builder shows only what matters.** While a part is carried, only the points that can take it light up (right place, port size that fits, lines it needs); the rest are hidden. With nothing carried, points show only on the part under the pointer. This is a change to how the existing builder draws points, not to how placing works.
- Stretching or repeating a part (sizes, above) keeps end points on the ends and says whether side points repeat with each section or stay as placed.
- First job for the builder thread: look at why the current builder feels over-full of points before removing any from the base parts, since some exist so stations and frames can be built.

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

A logo is a decal (below), re-made on the way in (section 9).

**The words, settled** (Alex, 8 Dec 15:09 UTC: "WE do textures using our simple procgen textures (simple, efficient, compact, fast)... we call user uploaded stuff 'stickers' that have various placement options. And can be resized and dragged around the ship surface. That lets users add detail"). Two words, two things, used the same way on every screen and in the formats:

- **Texture** means a procedural pattern from the one library (above): made by the app or by a maker's recipe in the texturizer, costing no file. There are no uploaded textures.
- **Decal** means any picture a person uploads (Alex, 8 Dec 15:10 UTC: "call them stickers or decals... probably decals is more 'in universe'"; decal is the word on every screen). It is how users add their own detail. (This replaces the "small picture textures" wording of earlier the same day, from Alex's 14:59 and 15:08 notes: "we do let people upload 'textures' that can be put on flat panels or wrapped", "allowing someone to load their OWN texture or 'stickers' onto a skin or module is needed". What those asked for is kept, as placement options of a decal.)

**Decals.** A badge, a hazard stripe, a registry number plate, nose art, a window row, a panel of greebles.

- **Placing.** Drag the picture onto the model. It sticks to the surface under the pointer and follows its curve, on a module or across a skin, and can be dragged anywhere over the ship's surface afterwards. Handles move, turn and size it (in metres).
- **Placement options.** Spot (one place, the default); Mirror (the same on the other side); Repeat along (a row at a set spacing, for windows and stripes); Band (wrapped once round the hull); Cover (fills one flat panel or one face, repeating in real metres if smaller than it). Cover and Band are what the earlier "laid on a flat panel or wrapped" meant.
- **It takes the surface's finish.** A decal has see-through edges and by default is paint: it picks up the roughness and shine of what it is on. It can be set to glow (lit signs, windows at night) or to be bare metal.
- **Where it is kept.** A decal on a module travels with that module's look. A decal on a ship (the usual case: badge, numbers, art) is kept with the ship's design, so the same hull can fly for two navies. Up to 32 decals a ship and 8 a module, as pack values.
- **Words are not pictures.** The ship's name and numbers are typed text drawn by the app in a chosen lettering, so they stay sharp at any size and cost no file.
- **Small files.** Each picture is decoded and encoded again by the app, so only pixels survive; at most 512 pixels a side and about 200 KB each, about 2 MB of pictures in a set, as pack values; stored once however often used, drawn from one shared sheet on the GPU. The Shipyard shows the set's size as decals are added, and offers a texture when a decal is being used to cover large areas (a texture costs nothing).
- **Whose picture.** The usual licence rule applies: a set with a picture that is not the maker's to share is not theirs to publish. The store's rule on trademarks in official and priced sets applies to decals as to any picture; free fan sets are the maker's responsibility as already settled.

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

**Part-skinned ships, and the skeleton as the sculpting tool** (Alex, 8 Dec 15:30 UTC: "free mesh sculpting is allowed NOW - you just have to build the skeleton of the ship in the right shape. The skin should be 'skippable' over some components to expose them UNDERneath the skin. Or a part has an option to NOT skin - so the skin just goes around it. So you can have ships partially skinned and other parts not. More versatile").

- **Free shapes come from the skeleton.** There is no separate mesh sculptor to wait for: the maker clips the working parts into the outline they want and the skin follows it, so any hull shape can be made now by shaping what is underneath. (This is how question 9 is read; see 14B.)
- **Every part on a ship has a skin choice**, set in the builder with one press on the part: *Under the skin* (the default: covered, hidden), *Skin goes round it* (the part is left out of the fit, the skin closes against it with a lip and the part stands outside, bare), or *Shows through* (the part stays inside the fit and the skin has a fitted opening over it, so it is seen in a recess). A part's own record can state a default, so radiators, sensors, engines and docks start as not skinned.
- **More than one skin on a ship.** A skin covers a chosen group of parts, not always the whole ship. A ship may have a skinned crew section, a bare spine and tanks, and a skinned engine block, each skin with its own style and paint, or one paint scheme across them.
- **Bare parts keep their own look.** A part outside a skin shows its own materials and textures; a ship's paint scheme can be told to carry over them so the whole ship reads as one.
- The sums are unchanged in kind: each skin's area gives its mass at the date, bare parts are exposed to sunlight and to space for the heat sums, skinned ones are not.

**What the built skin must get right** (from faults Alex saw in the mock-up's stand-in drawing, 8 Dec 14:55 and 15:14 UTC; he does not need the mock-up fixed "as long as they are fixed in production"). These are acceptance points for YD12:

- A skin is a closed surface. It is open only at declared openings, each cut to fit the thing that needs it (an engine bell, a dock, a radiator, a sensor), with a lip. There is never a bare open end showing the inside.
- The stern closes round the engines: the bells stand in fitted openings, they do not float in a hole.
- Seen from outside, a solid skin hides everything inside it from every angle. No inner part shows through and the far wall is never drawn in front of the near one.
- Edges do not curl or flare where the skin ends or changes section; ends are capped or lipped.
- The name and decals lie on the surface, follow its curve, keep their shape from every angle, and are hidden when the surface they are on faces away.
- Patterns keep their real size in metres across the whole skin, without bunching at the nose and tail.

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
- **The date is what keeps new shapes and sizes plausible** (Alex, 8 Dec 15:11 UTC: "remember tech/date bring in physics tweaks that keep it plausible"). Everything added in this section is judged at the part's date, by the same blocks with that date's figures, never by a special rule: a kilometres-long truss or cooling array (10.2) against that date's strength for weight and radiator temperature; a size family at each of its sizes; a shaped room (10.6) by that date's wall material; a skin by its area and that date's panel mass; a default block (7.2) by taking all its figures from the date. So the same drawing reads Fictional in 2030, Plausible in 2200 and Real once it sits inside what that date can build, and the verdict names the figure that decides it and the first date it would pass ("Plausible from 2140: needs strength for weight of ..."). Moving the date changes the physics inputs; a look never does.
- **Worked example, the radiator** (Alex, 8 Dec 15:11 UTC: "eg: a radiator being 10 m2 instead of km2"). Radiator area is waste heat divided by what a square metre can shed, and that goes with the fourth power of its temperature. Two dated figures shrink it: a hotter radiator, and a drive that wastes less heat. Twice as hot is one sixteenth the area; the step from a square kilometre to ten square metres at the same heat needs a surface about eighteen times hotter, which no material in the ladder reaches, so that last step is honest only with far less waste heat as well, or it is marked Fictional (the heat sink that sends heat nowhere). The bench shows this as the part shrinking while the year is dragged, with the mark changing where a ceiling is passed.
- This is the unbuilt CM15 (era and trend). It is brought into this track so the Yard and the main builder read one timeline.

### 10.8 Aero hulls: skins that fly in air (added 8 Dec 2026 15:33 UTC, proposed)

Alex: "Skins can also be 'Aero hulls' - so maybe need some extra physics to put tiles on heatward sides and understand how it can land and take off. So the aero design can be made compatible for subsets of planets and not 'just assume earth'."

An aero hull is a skin with one more choice, "this skin meets air", and the sums that follow. Nothing in it knows about Earth.

**Where it sits in the flow** (Alex, 8 Dec 15:34 UTC: "aero design may require its OWN section AFTER skinning or part of it"). Recommended: its own step, third for a ship, after the skin: *Build it from parts*, then *Skin, paint and decals*, then *Aero: where it can fly*. The step is offered only when a skin is ticked "meets air", so ships that never touch air never see it. It is separate because it asks different things (which worlds, which way up, how fast) and answers with a table, while skinning is about shape and paint; and because its result can send the maker back to change the skin, which is easier to follow as two steps with a switch than as one crowded screen. The heat map and the fitted shield are drawn on the same skin, so nothing is modelled twice.

- **What the shape gives, measured from the form**: the area facing the flow, how blunt the nose and leading edges are, the wetted area, and a lift-to-drag figure for the attitude the maker sets (nose first, belly first, base first). The maker picks the entry attitude by turning the ship against an arrow; that decides which side is heatward.
- **What the world gives, read from the world itself**: its gravity, the air's density with height and its gas mix (already kernel facts for every body with air), its rotation, and the speed the ship arrives at from the flight plan.
- **Entry** (new cited blocks): mass over drag area; peak heating at the nose and across the heatward side from speed, air density and bluntness, with the constant taken from the gas mix; peak load in g; total heat soaked. From those and the date's shield materials the kernel gives the shield needed per square metre.
- **Tiles go where the heat is.** The Shipyard paints the heat map on the skin for the chosen world and attitude, and "Fit the shield" lays shield material only where the block says it is needed, at the thickness needed, adding its mass. The maker may add margin or accept less; the check says what that costs. The shield is a real material row, so it shows as tiles, ablator or hot metal by date.
- **Landing and taking off** (new cited blocks): terminal speed; whether a chute, wings (stall speed from wing area, air density and gravity), or engines alone can set it down, and what each needs; and for leaving, the speed to orbit, the drag and gravity losses through that air, against what the ship's engines can give from the ground there.
- **"Where can it go" is an answer, not an assumption.** A table of worlds for the ship, any worlds in the open universe plus the proving set: for each, Enter / Land / Take off, each yes, marginal or no with the reason ("air too thin for these wings: needs 4 times the area or 290 m/s at touchdown", "shield 30% short for entry at 11 km/s", "cannot lift off: thrust below weight"). A design may be fitted for one world, a named few, or "any world like these" by ranges of gravity and air. The store listing shows the table.
- **Heat shield design, on kernel physics** (Alex, 8 Dec 15:35 UTC: "heat shield design - which will need kernel physics. Hull temps for various common atmospheres and what the hull protection currently offers (strength and heat shedding, etc)"). The Aero step has a shield panel with two halves side by side:
  - *What the air does to this hull.* A table of hull temperatures (nose, leading edges, heatward side, lee side), peak load and time at heat, for a row of common kinds of air and for any real world picked: thin carbon dioxide, thick carbon dioxide, nitrogen and oxygen, nitrogen and methane, hydrogen and helium at a giant, each at a slow, an orbital and an interplanetary arrival. The kinds are examples drawn from the kernel's own air facts, never fixed constants; a real world always uses its own air.
  - *What the protection offers now.* For each shield material at the set's date: the hottest it can run, its strength hot and cold, how well it sheds heat by glowing (its emissivity and so the heat it can throw off at its limit), how it conducts to the structure behind, whether it burns away and how fast, its mass per square metre at each thickness, and how many uses it lasts. These are rows in the tech pack with built, allowed and ceiling values like every other figure, so they improve with date.
  - The two meet in one line per place on the hull: needed against offered, with the margin, and "Fit the shield" chooses material and thickness to close it at least mass. Where nothing at this date closes it, the check says by how much and from what date it would.
  - New cited kernel blocks, in the core golden lane with the kernel owner: stagnation and distributed heating (convective and, at high speed, radiative), wall temperature in balance between heating and glow, soak-through to the structure, ablation loss, and hot strength. One read-only op answers the whole table for a design, a world and an arrival.
- **A simple model, broadly right** (Alex, 8 Dec 15:36 UTC: "It is not a full flow sim, but a simple version suitable to 'get it broadly right'"). No flow is simulated. Each patch of the hull gets its heating and pressure from its angle to the flow and how blunt it is (the classic impact-angle rules), scaled by the entry sums for that air and speed. It is quick enough to answer as the ship is turned. Soft edges are accepted; it is marked estimated in the fudge register with its sources.
- **The test chamber** (Alex, 15:35 UTC: "great if you could 'show the ship' in a hypersonic chamber with the heat showing on a heatmap"; 15:37 UTC: "click speed and atmospheres (each colour coded on ability) - should be easy to see where it overheats - or breaks up structurally (the 2 big issues - the latter one needs to cope with Max-Q) too"). The ship stands in a dark chamber with the flow streaming past and can be turned. Three views of the same hull: **Heat** (temperature map), **Air pressure** (the load at the hardest moment of the flight, max Q, against what the structure holds at that temperature), and **Fitted shield**. The kinds of air and the arrival speeds are buttons, each with a green, amber or red mark for this ship: fine, needs a shield or is close, fails. Pressing one shows on the hull where it overheats or where it breaks. The two failures are always named separately: "overheats by ...", "breaks up: ... times what it can take". Max Q is worked for both directions, coming down and climbing out.
- **The step is the whole of getting on and off a world, not only air** (Alex, 15:37 UTC: "so aero has the whole on/off planet capability. Even an open frame ship can land on a small airless planet - this is where you get a feel for that capability"). The step is named **On and off worlds** and every ship has it, skinned or bare. With no air it is thrust against weight, legs, and the fuel to set down and lift again, so an open frame ship gets a plain yes on a small airless moon. With air, the chamber, shield, chute and wings come in. The "where can it go" table covers both. (This replaces "offered only when a skin meets air" above.)
- **It is the Landing and take-off step, and the best facing is found for you** (Alex, 8 Dec 15:39 UTC: "Perfect - Can you determine the optimum angle from cross profile? So even a ship with NO skin or NO aero will still have SOME landing capability - maybe even take off if some thrusters fitted. So that whole arrow section is actually a landing takeoff section, which clearly details the ship's capability and allows you to go back in the drawing board to adapt it to its campaign needs"). The step's name is **Landing and take-off** (replacing "On and off worlds").
  - *Best facing.* Because the model is cheap, the kernel tries every facing for the chosen air and speed and reports the one that needs the least shield mass while staying inside the load limit, from the ship's own outline: its area and bluntness seen from each direction. It must also be a facing the ship can hold: the centre of the air's push has to sit behind the centre of mass, both known from the form and the parts, so an unstable best is passed over and said ("would tumble at 60 degrees; best it can hold is 35"). "Find the best facing" sets it; the maker may still choose another.
  - *Every ship has an answer.* Bare frame, part skinned or aero hull, the step always states what the ship can do on each kind of world: come in, land, take off, each yes, marginal or no with the reason and the number that decides it. A ship with no skin still lands where there is no air or little, and lifts again if its thrust beats its weight there.
  - *Back to the drawing board.* Each "no" or "marginal" names what would change it (more thrust, legs, a shield here, a blunter nose, a wing of this area, a lighter ship) and links to the place in the Shipyard where that is changed, on this same design. The maker fits the ship to what the campaign needs and comes back to see the table change.
- **Stress points and the ship's operating limits** (Alex, 8 Dec 15:41 UTC: "great if that pic showed the mechanical stress points. Basically this determines the max operating parameters - eg a ship may be able to go 6g but fall apart at 2g accel - and so is an effective 'hard limit' unless the players wanna risk it. So that type of knowledge can come out of this process too. Stress and aerodynamics is more accurate"). The step's name is **Stress and aerodynamics** (replacing "Landing and take-off", which is now one of its answers).
  - *Stress view.* The same ship, seen through its skin, with every joint between parts marked and coloured: green holds, amber close, red gives way, each labelled with the g it holds. A slider pushes the ship harder and the joints change as it moves. The weakest joint is named.
  - *How it is worked out, simply.* A ship is its parts and the dock points joining them. Under thrust each joint carries the weight of everything ahead of it; under a sideways push (air, turning, a hard landing) it carries the bending of everything hanging off it. What a joint holds comes from its port size and the structure material at the date, hot or cold. No finite element model: a beam-and-joint sum per load case, in cited kernel blocks, beside the station strength blocks that exist. Estimated, in the fudge register.
  - *Load cases:* thrust along the axis; sideways g; the air's push at max Q coming in and going up, taken from the chamber; landing shock on the legs; spin, for ships that spin for gravity.
  - *What comes out is kept on the design:* rated g along and across, rated air pressure, rated skin temperature, rated landing gravity, each with the joint or surface that sets it. These are the ship's **operating limits**, part of the design record's worked-out answer, shown on its card and store listing ("engines 6 g, rated 2 g").
  - *Used as hard limits in flight.* The planner never plans past a rated limit: it throttles to the rated g even when the engines could give more, and it refuses an entry the hull cannot take. **Unless the crew choose to risk it**: an order may go past a limit as a declared risk; the kernel says by how much and which joint or surface goes first, and what then happens is the game pack's to rule. Nothing is hidden and nothing fails silently.
  - *Two numbers for every limit: the manual's and the real one* (Alex, 8 Dec 15:42 UTC: "give great opportunity to find good RPG hooks... The manual says never go above 2G... GM knows 2.76G is where things start falling apart - the players can decide to 'risk it'"). The kernel works out the real point where the first joint or surface gives. The rated figure is that divided by a safety margin, which belongs to whoever built the ship: a set states its builder's habit (a cautious agency 1.5, a cut-price yard 1.1), and a design may override it. The **manual** carries the rated figures and is what players see: on the ship's card, at their stations, in the planner's refusals. The **real** figures, and the order in which things give beyond them (which joint first, then what it takes with it), are GM knowledge, shown on the GM's side only and never in a player view or a public export unless the GM shares them. When players order past the manual, the GM sees exactly how close to the real line that is. What a failure does is the game pack's to rule; the kernel supplies the facts. The same pairing holds for heat, air pressure and landing gravity.
  - *Soft facts, fixed at design time* (Alex, 8 Dec 15:43 UTC: "And these are 'soft facts' at design time... nice"). The limits are worked out once, when the design is kept, and stored with it as estimated facts with their margin; flight and play read them and never re-run the stress or chamber sums. They are worked out again only when the design changes (a refit) or the date's materials do. They are soft: broadly right, marked estimated, and the GM may overrule any of them for a particular hull (an old ship, a bad weld) as an ordinary edit to that craft.
  - *Back to the drawing board* applies here most of all: a red joint offers a bigger port, a second joint beside it, a truss brace, or moving the heavy part aft, each one press in the builder.
- **Ships that change shape: together and apart** (Alex, 8 Dec 15:48 UTC: "need to also 'square the circle' on ships that change their design - drop ships, stages, shuttles, etc. This view will be able to show 'each stage/section/part' as together or apart"). A compound ship (the accepted compound ships design: mounts, and the rules for how things separate and rejoin) is not one shape, so it does not have one set of limits.
  - *Configurations come from the mounts, never from a hand-made list.* Every state the separation rules allow is a configuration: the whole stack; the stack after each stage drops; the carrier with and without its craft; each lander, shuttle or drop ship on its own. The step has a **Together / Apart** control: Together shows the configuration picked from a short list; Apart pulls the sections away from each other along their mounts so each is seen whole, and pressing one makes it the subject.
  - *Each configuration gets the whole step.* Its own stress view (a mount is a joint like any other, with what it holds), its own chamber, its own best facing, its own "what it can do" answers, its own manual and real limits. A lander is judged as a lander; the stack is judged with the lander on top.
  - *Each section that flies alone is its own design* with its own record, skin choices and limits, held inside the parent's design. So a shuttle is built once and carried by many ships, and its limits travel with it.
  - *Skins follow the same rule.* A skin belongs to a section, or to a configuration when it covers several (a launch fairing over the whole stack, shed at a named separation). What is under another section's skin while joined is treated as covered for heat and air.
  - *The table grows a side.* "What it can do" lists configurations down and worlds across, so one look shows that the stack can leave the home world, the transfer ship cannot land anywhere, and its lander can set down on four of the six worlds and lift from three.
  - *In flight, the limits in force are those of the configuration the ship is in at that moment.* The planner reads the separation events it already plans and switches limits with them; a separation it cannot make safely (the lander's entry is too hot from this approach) is refused at planning time with the reason.
- No air at all is the plain case: no aero hull needed, engines only, and the table says so.
- Marks as everywhere: a shield lighter than the date's materials allow reads Plausible or Fictional with the reason; nothing is refused.
- Players never hand-pilot; entry and ascent are flown by the planner. This section only gives the planner honest limits. The flying itself (the unbuilt ascent and descent packages of the flight track) stays with that track; this needs its blocks or supplies them.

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

## 13A. Package changes after the rulings of 8 Dec 2026

The table above was written before the Shipyard ruling (7.0) and the look answers. Read it with these changes:

- There is no `packages/yard/` shell. "Yard" in the table means the Shipyard inside SSE4's Workshop, loaded only when opened, with a tested seam (section 7, answer 19). The existing ship builder and its pick and place move into it and exist nowhere else.
- YD2 is "the part editor: what it does" and YD11 "the part editor: what it looks like": two sides of one part screen, under the flow of 7.2 (sets as home, place line, steps). YD2 also carries: say what it is, default blocks per job, the completeness line, size by typed value, common steps and ratio, repeating sections, size families, dock point editing and mounting surfaces, the builder lighting only points that fit, and live 3D tiles.
- YD3 also carries View a set, Copy to make your own, and the ship picker plus "Refit in the Shipyard" for the rest of SSE4.
- YD8 (Publish) is replaced by what the separate design "Design one push to the store" asks of the Shipyard. Kept in the save means ready to use.
- YD9 also carries the texturizer and "Restyle the defaults"; YD9 starts now (answer 14).
- YD12 also carries decals (placing, the five placements, limits), the per-part skin choice, several skins on a ship, and the acceptance points of 10.5.
- YD15 (new, if question 21 is yes): aero hulls, 10.8: entry, shield fitting, landing and take-off blocks and the worlds table; kernel blocks in the core golden lane, with the flight track.

## 13B. Upgrading the ship builder: packages added by sections 16 to 21 (accepted 9 Dec 2026)

In build order. Each kernel package goes through the core golden lane one at a time; the screens follow their kernel package.

- **YD17a, reactant mixes (matter pack track owns; section 19).** One table in base reference grown from `reactions` and the `fuel-` mixtures, the ideal energy block, the comprehensive list with SSE3 parity, burners carrying efficiency, "none means 1" removed. First, because stores, lines and FTL all name a mix.
- **YD18, stores, running parts and named lines (formats; 18.4 fixes 1 to 4).** A tank holds a named substance with a keeping rule; any part may run on something; propellant lines name their substance; the checklist takes lines from the fitted parts; kinds `drive` and `store`. Needs YD17a.
- **YD19, states (section 21; 18.4 fixes 6 and 9).** One list of states per ship on the design record: mounts joined, released or let out; one stated motion per moving part with poses along it; spin; change times; sums per state; the states strip; changes played out by the renderer on the picture clock. Folds in the existing staging records and the Together and Apart view.
- **YD15, stress and aerodynamics (10.8)**, now also with the radiant heat case from a star, part-by-part shade and each part's own limit (18.4 fix 5), worked per state.
- **YD16, FTL on the drive (section 17)**, with the drive asking for the figures its rule leaves open (18.4 fix 10). Needs YD17a and YD18.
- **YD20, pick and place additions (18.4 fixes 7 and 8).** A plate skin over part of the girth; repeat a placement along a line. With YD12.
- **YD21, every build step a command (section 20).** The pick and place, the broker and any later generator call the same commands through the one driving API. No generator is built.
- YD17 as first written (the reading side of mixes in the Shipyard: mix picker, worked efficiency, "New mix" into the set) rides with YD18.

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
   *Answer, Alex 8 Dec 15:30 UTC:* "free mesh sculpting is allowed NOW - you just have to build the skeleton of the ship in the right shape." Read as: yes to bodies and handles for a part, and free-form hulls are made today by shaping the skeleton and letting the skin follow, with no separate sculptor (10.5). If Alex meant a true mesh sculptor in the first build, this answer changes.
10. **One material and pattern library in the renderer for every built thing in the main program, with users' own patterns as bounded recipes and never shader code?** Recommended: yes.
11. **May a pack bring new looks for another pack's parts, with the figures untouched?** Recommended: yes. It is how a module becomes universe specific without a second copy of its physics.
12. **Are shaped rooms allowed at any date and simply heavier by the block, with no tech switch?** Recommended: yes.
13. **Does each set own a timeline (figures by date), defaulting to the base ladder, read by both the Yard and the main builder?** Recommended: yes.
14. **Start a second builder now for the material and pattern library (YD9), beside the formats and the check?** Recommended: yes. It is renderer work in its own files and the main program gains from it at once.

15. **Is the completeness checklist a list of jobs a ship needs done (push, propellant, power, shed heat, hold crew, structure, dock, sense, comms), read from what each part does, not a fixed list of part names?** Recommended: yes. A part that does two jobs then counts for both, a new kind of part needs no new checklist, and it is the same list `ship_sums` already answers as a ship's needs. (Offered 8 Dec 15:06 after Alex's "Any better suggestions?")
16. **Can one design be a size family (one shape with a stated range it may stretch or scale over, figures worked out again at each size), so separate designs are only for a different shape or specification?** Recommended: yes. Base parts already carry a scale; it saves makers drawing five tanks that differ only in length.
17. **"Restyle the defaults": one press applies a look (materials, pattern, detail rules, corner style) across every default block, giving a complete look to refine part by part?** Recommended: yes. It is the fastest route to a complete set and uses the look swap of 10.2.

18. **Does all ship creation live in the Shipyard, with the rest of SSE4 only picking finished designs?** (Alex, 8 Dec 15:21 UTC: "we would bring all the ship creation stuff in here? The main interface will just pick 'published' designs".) Recommended: yes, with "published" meaning **kept**, not "on the store". A design is pickable everywhere once it is kept in a set and its sums work, whether that set is a draft on your own device, an installed pack or an official set; a GM never has to publish to Explorers to fly their own ship. So: the Workshop's ship builder entry becomes the Shipyard; Edit, Play and the flight screens show a ship picker (kept designs, by set, with the 3D tile and what it can do) and never a builder; every ship in play has "Refit in the Shipyard", which opens that design there and returns to where the GM was; a refit is a new dated design for that craft, so its history stays true.

**Answer to 18, Alex 8 Dec 15:24 UTC: yes.** "I agree 'published' is ready to use in SSE4 - this is 'in their save' BUT can be published to the store too. They may put in a single worked ship (with its parts - unless in by default already). Users can export a ship, a set of ships, a whole set into the store. That work - a separate 'push to store' which we will need for LOTS of other stuff. So probably a separate wider design exercise around store exports." So:

- A kept design lives in the person's save and is ready to use everywhere in SSE4. That is all the Shipyard itself has to do.
- Sending to the store is one general "push to store" shared by everything SSE4 can share, designed in its own wider exercise, not here. This track's Publish step (7.2 item 5, section 9, package YD8) is reduced to what that exercise will need from the Shipyard: what can be picked to send, and what must travel with it.
- What can be sent from the Shipyard: one ship; several ships; a whole set. A ship travels with the parts it uses, except parts already in everyone's app (the default blocks and official sets), which are named as needs and not copied.

19. **Keep the Shipyard as a lazily loaded part of SSE4 in the one repo, with a tested seam (records and kernel ops only), and not a second program?** Recommended: yes (section 7, "The seam"). (Alex asked 8 Dec 15:26 UTC.)

20. **Decal and picture limits: 512 pixels a side and about 200 KB a picture, about 2 MB a set, 32 decals a ship and 8 a part, as pack values?** Recommended: yes.

### 14C. Alex's answers on 9 to 20, 8 Dec 2026

- 9: 15:30 UTC, see under question 9 (free form comes from the skeleton and skin; parts are bodies and handles).
- 18: 15:24 UTC, yes; see under question 18.
- 10 to 17, 19 and 20: 15:33 UTC, "10 - decals can add detail - so yes. YEs to all" (cmsg_01GfHXPYo5jriztTyorb19BHQ4e9E1b5SntQk3uTxePx1R). All as recommended.

### 14D. Answered after 14C

21. **Aero hulls (10.8): add entry heating, shield fitting, landing and take-off as cited kernel blocks judged per world, with a "where can it go" table, as package YD15; the flying itself stays with the flight track?** Recommended: yes.

    *Answer, Alex 8 Dec 15:39 UTC:* "Perfect", with the additions recorded in 10.8 (best facing from the outline, every ship has some landing answer, the step is Landing and take-off). Taken as yes; package YD15.

## 15. Not in this design

- The economy, build time and yards as places in a setting (4.1).
- Damage, break-up and combat rules beyond the weapon reach terms that exist.
- Traveller's ship rules (held until the base is built, ruling 14B.2).
- Changes to how flights work. Players never hand-pilot; nothing here changes that.
- Any change to what is already published on Explorers.

## 16. Review for gaps, 8 Dec 2026 15:53 UTC

Alex: "take a minute to review - see if we have missed anything. Look at SSE3 (know how we are bringing constructs over - they were simpler - one way is easier). And anything we forgot here (like stages I almost omitted)."

Read for this: SSE3 at f42da24 (`src/lib/types.ts` construct fields, `src/lib/constructs/`), the V3 import mapping (`sse4/designs/SSE4-v3-import-mapping.md`), the compound ships status file (what the builder already does), and this design. Not re-read: the megastructures design in full, and compound ships packages CM17 and CM18.

### 16.1 Added to the design by this review (no ruling needed)

1. **The crew is a third limit.** The builder's Fit out tab already knows couches (seat, reclined, liquid; 10 g on a liquid couch). So a ship has three ceilings on acceleration: what the engines give, what the frame holds, and what the crew can take on the couches fitted, by species. The operating limits (10.8) carry all three and the rated figure is the lowest that applies; an uncrewed ship has no crew ceiling.
2. **Limits at every load.** A ship full of propellant and cargo and the same ship empty load their joints differently and balance differently. Stress, best facing and stability are worked at full, empty and landed-with-cargo, and the worst is the rated figure, with the state that set it named.
3. **Standing structures.** Stations, land bases and anything that never moves use the same step with their own load cases: weight under the world's gravity, wind from the world's own weather facts, the pressure of the air inside against outside, and spin. A dome on a windy world gets a rated wind.
4. **Jobs: needed and optional.** The completeness list (question 15) is split. Needed to work: push, propellant, power, shed heat, structure, comms, and for crewed ships hold crew, which includes air and stores (how many person-days) and radiation cover. Optional, shown as "also covers": carry cargo, dock, sense, land (legs), fight. An uncrewed design is not told it lacks a crew room.
5. **What the builder already has stays visible in the flow.** Fit out (crew, couches, radiation cover, weapons), the cutaway, the shopping list of budgets, and the broker ("Build it for me") are part of the *Build it from parts* step. The broker draws from the open set, and its "where can she land" answer comes from the 10.8 sums so there is one answer. "See inside" on a skin and the cutaway are one control.
6. **Stages line up with what exists.** The configurations of 10.8 are the same records the staging sums and mounts already use (stage by stage delta-v, boosters beside a core, propellant across mounts). New line kinds on a dock point (heat, data, load) are added to the mount's existing list, never a second list.
7. **Proving flights include getting down and back up**, and are flown inside the rated limits, so a set's listing cannot claim a landing the stress step says the ship cannot make.
8. **A design is a class; a craft is one hull.** The design says where the name and number go; each craft carries its own. The crew, cargo aboard, propellant level and stores are the craft's, never the design's (as in SSE3, where they sat beside the hardware).
9. **Purpose on the design, owner on the craft.** SSE3 let the GM tag a construct with an owner and purposes, used by traffic. A design carries its purposes ("courier", "tanker"), so the picker can filter and background traffic can choose sensibly; the owner belongs to each craft.
10. **A map mark for every design**, made from its own outline, so ships are told apart on maps and in lists without anyone drawing an icon.
11. **Coming from SSE3, one way.** Each V3 construct becomes a `stated` design (section 5): its mass, size, cargo, power, stores, engines, tanks, sensors and spin carried as stated figures marked imported. Its aerobraking (yes or no, protection type, speed limit) becomes stated entry limits; V3's "magnetic" and "forcefield" protection map to shield rows in the Past the limits set and read Fictional. Its faster-than-light kind (gate, jump, hyperdrive, warp) comes from the drive part, as V3 took it from the engine. A stated design has no parts, so the stress and chamber views say "stated, not worked out" and show the stated limits; rebuilding it from parts in the Shipyard replaces them with worked ones.

### 16.2 Needs Alex (each recommended yes)

22. **May an imported design wear a 3D model as its look now?** SSE3 let a GM upload a model (and shipped six real spacecraft models); the importer already carries them over as pictures-with-depth. Recommended: yes, as a look only on a `stated` design: drawn, turned, painted with one material, never measured, so no stress or chamber answers come from it. Uploading new models in the Shipyard stays later as agreed.
23. **Several liveries on one design?** A design holds named paint-and-decal schemes (two navies, a merchant line); each craft picks one and adds its own name and number. Recommended: yes. It is the look swap of 10.2 applied to whole ships.
24. **Are megastructure pieces made in the Shipyard?** SSE3 had the space elevator, torus, ringworld, the Dyson kinds, the soletta and the star thruster as their own construct types. Recommended: yes for the built thing (shape, look, size to thousands of kilometres, strength check), using sizes and repeats of 10.2; what the structure does to a world or a star stays with the megastructures design, which names the piece as its hardware.

## 17. Faster than light in the Shipyard (added 8 Dec 2026 17:00 UTC, proposed)

Alex, 8 Dec 16:57 UTC, after telling a user that V4 lets you set your universe's FTL rules (must you start and end somewhere special; an effective speed, fixed time or fixed speed, which is time for the crew; then relativity where crew time and outside time differ): "This true - and we need this in the ship designer too.. ensuring it dovetails with your systems."

### 17.1 What exists (main at 617dc5ec)

- **One rule shape for every setting** (`crates/sse-nav/src/ftl.rs`): where a leg may start and end (clear of a body by a multiple of its size or its Hill sphere; Lagrange points; gravity below or above a level; over the star's poles; at a gate construct; anywhere), how long it takes (instant; a fixed time; days per parsec; a speed in light speeds from the drive's rating), crew time as a share of home time, cost and risks in words, how messages travel, and a fictional mark. Op `jump_map` shows where a leg may begin. Real flights already keep both clocks by special relativity.
- **But only standing links read the whole rule** (a gate pair or corridor in the campaign record). **A ship's own drive is a narrower record** (`JumpDrive`): a rating in parsecs, fuel per parsec, a fixed number of days per jump, a limit in star diameters. So a ship's own drive cannot be a fixed speed, cannot use the other start and end places, and its crew time always equals home time.
- No shipped pack carries a rule. Cost is words plus fuel per parsec; no law ties cost to speed.

### 17.2 The design: the universe owns the rule, the drive carries its numbers

1. **Rules belong to the universe.** A pack lists its FTL rules under one key, in the shape that exists. A campaign has the rules of the packs it uses, and several may be in force at once (the future tech design already says so). Nothing about a rule is physics; it is marked fictional and sits at a level on the tech ladder like any advance.
2. **A drive part names a rule and carries only its own numbers.** Under "what it does" a drive says `ftl`: which rule, and the figures that rule asks of a drive: its rating, and by family a longest jump, a top speed, fuel or energy per use, the tank it draws on, and a warm-up time. The part editor lists the rules in force and shows only the fields the chosen rule needs. A part never restates where it may start or how long a leg takes; those are the rule's, so changing the universe's rule changes every ship at once.
3. **A practical speed limit is part of the rule's cost law.** The rule gains a cost law as an editable block in the pack (the same blocks as everything else): what a leg costs in fuel or energy from distance, speed and ship mass. Three starter forms cover most fiction: so much per parsec; so much per jump whatever the length; and a wall, where cost climbs so steeply with speed that going faster stops being worth it, with an optional hard cap. The planner picks the fastest speed the ship's power and tanks can pay for, so the cap shows up as behaviour, not as a refused order.
4. **One new kind of place: near a star.** "Within so many radii of the star" (and its opposite), beside the places that exist, for drives that must be triggered or discharged close in.
5. **The ship's own legs read the rule.** The narrow jump record is replaced by "this ship's FTL: rule and numbers", and the voyage finder times and places the ship's own legs by the rule exactly as it does for links: every start and end place, every duration family, and crew time as a share of home time. (No V4 saves to keep; the importer writes the new shape.)

### 17.3 How it dovetails with the rest of this design

- **Start and end conditions become things the ship must survive or reach.** A rule that starts near a star hands the stress and heat step (10.8) a load case: the heat at that distance from that star, through the one light door, against the hull's rated skin temperature. The ship's card then says which stars it may start from ("stars up to 1.4 times the Sun's light, with this shield"). A rule that needs clear space gives the time under the ship's own thrust to reach it, inside its rated g. A gate has an opening: the ship's width is checked against it.
- **Operating limits gain an FTL line**: top speed, longest leg, legs per tank, home days and crew days per parsec, and the conditions in words. The manual and real pair (10.8) applies where a rule gives a risk: the manual says 40, the GM knows where it fails.
- **Capability is worked out with the rest.** `ship_sums` answers the FTL line for a design; "what it can do" and the proving flights include a leg between stars for sets whose universe has a rule.
- **The planner reads one thing**: the design's FTL line and the universe's rule. It plans only legs whose start and end the rule allows, shows where to go to start (the jump map), refuses with the reason, and marks the leg fictional.
- **Sets and universes.** A set may ship a rule with its drives (a set is a pack). In a universe where that rule is not in force the drive is inert and says so; it is never refused. The official Past the limits set carries one plain rule of each family as examples.
- **Mass and size follow the ladder**: an FTL drive a level short of its rule's home level is ten times the mass and volume, as the future tech design has it.

### 17.4 The user's case, worked

A drive that is set off by diving through a star's corona behind an antimatter stream, then runs like a bubble at about 43 times light because energy use climbs too steeply to go faster: the rule starts "near a star, inside 3 radii", ends "anywhere", has the speed family with a wall cost law capped at 43, and crew time equal to home time. The drive part carries its antimatter per start and its power. The Shipyard then shows the catch the fiction implies: the ship needs a skin rated for the corona, and which stars it can use depends on that shield.

(Superseded 8 Dec 19:00 by the carrier of section 18, which replaced this example in the mock-up and corrected its straight shadow.) Alex, 8 Dec 16:58 UTC: "maybe create that ship :)". It is in the mock-up as a worked example (All sets, "A corona-dive starship"; not shipped content): a star mirror at the nose, a projector spike ahead of it, the hull and three field pods in the mirror's shadow, an engine astern. In the test chamber with "A star's corona" picked, the mirror runs at about 3,300 K and everything behind it stays cool; turn the ship off its line and the hull lights up, which is the hook for the crew. Its card carries the FTL line. Stand-in sums.

### 17.5 Smallest package: YD16, FTL on the drive

Kernel, in the core golden lane with the flights owner: the pack key for rules; the ship's FTL as rule plus numbers replacing the jump record; own legs timed and placed by the rule; the near-a-star place; the cost law block with its three starter forms. Formats: `ftl` under a part's "what it does" in `sse.part/1`, and the FTL line in a design's worked answer. Shipyard: the drive fields, the FTL line on the card, the corona load case. It depends on nothing else in this track but the formats (YD0).

25. **Build FTL this way (17.2, package YD16)?** Recommended: yes.

## 18. End-to-end test: a corona-dive carrier (added 8 Dec 2026 19:00 UTC)

Alex, 8 Dec 18:39 UTC: "can we create a proper one with carrier capability and this drive and it be able to survice - a great test case. Even better if it can "look close" with the partyial skinning. No aero 🙂 Would be cool to see its stats". 18:40: "And could anyone put this together in teh editor - or did it require "special knowledge" from yourself?". 18:42: "Its great to get some "real world" testing to run the end-to-end flow out and see if it is complete. This involves creating FTL drives and stuff. And new "magneitc containmenet" vessesl? What does it "run on"? and is our solution lfexible enouygh to cope with it?"

The first corona ship (17.4, the wide mirror) was judged "not quite" by the user who owns the idea: theirs is slim, a huge carrier, plated in front, an antimatter projector that runs about two months between stars at the 43 times light cap, and a modest engine. The carrier in the mock-up replaces it (All sets, "A corona-dive carrier"). It is an original shape and carries no names from any game.

### 18.1 The ship

900 m long, 83 m high, 60 m wide with its vanes folded. A dark frame down the middle. A pointed star-mirror nose plate, taller than it is wide. A long pale plate above and one below, covering the two galleries where 28 craft ride; the sides are left open, so it is a part-skinned ship. Nine pale shade ribs cross the open sides, each with a pair of field emitters tucked behind it. A projector lance ahead of the nose. Four long field vanes astern that fold behind the hull for the corona start and spread under way, where they are also the radiators. A cowled engine.

### 18.2 What it runs on, in our terms

- **The consumable** is antimatter (antihydrogen), met with an equal mass of ordinary matter. It is a reactant mix like any other (section 19), with the ideal energy of all of the mass.
- **The store** is a magnetic containment vessel: a tank part that holds a named substance by mass and needs power all the time to keep it. Lose the power and the whole store goes at once.
- **The projector** is a part that runs continuously while the drive is on. It draws the mix at a rate, and the share it does not use becomes heat to shed.
- **The figures.** The universe's rule gives two numbers: the 43 times light cap and about two months of running. Nothing in the rule fixes the projector's power, so the maker must state it. With a stand-in of 1 TW: 61 days is 5.3 x 10^18 J, which is 29.3 kg of antimatter and 29.3 kg of matter. With a stand-in loss of one part in a hundred, 10 GW of heat, which needs 38,700 m2 of radiator at 1,500 K; the four vanes as drawn give 41,800 m2. Containment power 20 MW is a stand-in. A full store failing is 1,260 megatons. Longest leg 7.18 light years; 4.2 light years in 35.7 days.
- The stat card in the mock-up marks every row worked, given or stand-in. Those are the format's own marks (derived, cited, authored, estimated), so the real ship card can show them the same way with no new field.

### 18.3 What the test chamber found

The start is a heat case, and the chamber failed the ship three times before it passed. That is the loop working as meant, and each failure taught a rule the kernel must own.

1. A star seen from 3 radii is not a point. It is a disc 39 degrees across, so a plate casts a short cone of shade: the 84 m nose plate shades only about 120 m of a 900 m ship. The side of the ship sees the edge of the star and sits near 1,730 K with no air at all. The first diver example (17.4) used a straight shadow and was wrong about this.
2. So everything showing through the open sides must be rated for 1,730 K (the frame is a hot frame, good to 2,300 K), or sit in the short shade of something plated. The emitters first reached 3,250 K; they now sit behind shade ribs. The engine bell faced the star and reached 2,210 K; it now has a cowl. Rounded vane tips reached 3,250 K; they are now pointed away.
3. Vanes spread at the start reach 2,680 K and fail; folded they pass. In a flare arch (a stand-in of 1.22 times hotter) the folded ship passes "with care": frame 2,115 of 2,300 K, plating 4,065 of 4,200 K.
4. Stress: with vanes folded the weakest joint holds 1.4 g and the engine gives 1.2 g, so the engine sets the limit and the manual says 0.8 g. With vanes spread the vane roots hold 0.9 g, so the manual says 0.6 g and a full burn breaks all four. "Fold the vanes before a hard burn" is a line for the crew's manual that came out of the sums.

### 18.4 Could a user have built it? The honest list

Not yet, as the design stood this morning. The mock-up has no pick and place of its own, so the carrier was typed in as shape numbers (56 bodies from 8 distinct shapes); that part is only the mock-up. The following needed knowledge or tools a user would not have, and each is a gap with a general fix. None is a special case for this ship.

1. **A store holds a named thing and may need keeping.** Tanks today state volume and pressure only. Fix: a tank states what it holds (a substance from base data) and how much by mass, and may carry a keeping rule: power needed, loss per day without it, and what happens then. Boil-off of cold propellant and loss of antimatter containment are the same record with different numbers.
2. **Any part may run on something.** Only engines consume today. Fix: one "runs on" record for any part: the mix or substance, the rate at full, the electric draw, the heat left over, and when it runs (always, under thrust, under FTL, on call). Engines, reactors, life support and the projector all read it, and endurance (store over rate) is worked for all of them. SSE3's life support person-days is this same sum.
3. **Lines carry a named substance.** The propellant line is one anonymous kind. Fix: a propellant line names what flows in it, and the builder checks that each reactant an engine or device needs reaches it from a store that holds it (section 19).
4. **The checklist follows the parts.** The completeness list is a fixed set of jobs. Fix: fitted parts add their own lines ("this projector needs antihydrogen: no store reaches it"; "10 GW to shed: radiators give 4"). Kinds gain `drive` and `store` as labels.
5. **Heat from a star is light, not flow.** Fix in the stress and aerodynamics step: a radiant heat case that treats the star as a disc, shades part by part along lines of sight, and holds each part to its own material's limit. A part set to "shows through" the skin is checked at its own limit.
6. **Parts that move.** Folding vanes, legs, wings and doors. Fix: a part may have named poses; each load case names the pose; limits are worked per pose and the manual says which pose each limit belongs to.
7. **A skin over part of the girth.** Skins wrap all the way round. Fix: a plate skin covers a stated side or arc and leaves the rest open, with the same materials, decals and heat rating.
8. **Repeat a placement along a line.** Nine ribs, eighteen emitters and 28 berths were placed by a loop. Fix: "repeat along" in the pick and place for any placed part, as long parts already repeat a unit.
9. **Carried craft.** Fix: a gallery or bay lists the designs it carries and its berth pitch; the count is worked from the length, and each carried craft is a configuration of the Together and Apart view (10.8).
10. **What the fiction must state.** The rule did not fix the projector's power, and everything about antimatter mass, heat and radiators hangs on it. Fix: the FTL drive part lists the figures its rule leaves open and asks the maker for each, marked as the maker's claim.

With these ten, a user needs no physics: they place parts, the chamber shows what cooks or breaks and names the part, and they change the ship.

26. **Take the ten fixes of 18.4 into the design as written, built in the packages they touch (formats, the stress and aerodynamics step, pick and place, FTL)?** Recommended: yes.

## 19. Reactant mixes and power in base data (added 8 Dec 2026 19:00 UTC, proposed)

Alex, 8 Dec 18:45 UTC: "we had antimatter as a fuel in SSE3 - so it will be a defualt fuel... and defining fuels needs to be in here I guess... Maybe fuel can have its own section like elements - just have fuels - i think we can have every real world fule defined there and every SDF one... and a way to create power as well (fusion, etc) - some ships work from energy rather than chemicals. Users can add to these lists but we can have a pretty comprehensive one so most ship designs will "just work". And since some elemenets and compounds CAN be fuels - having them ina silimar area to define makes sense. "Base eleem,enmts and compounds and constants" that make this universe run." 18:46: "stick "the things that burn things" are constructs parts... fuels are all baseline physics explinations. This is actually better because before we had engines assuming full efficiency, but I guess this means we can have the perfect amount of power that could be extracted from these fuels or fuel mixers. And then when engines are defined, they can have an efficiency, which basically just manages the fuel mix." 18:50: "cities can do this too i guess... and we shoiuld have propellent products too so we can track pollution at some point (v4.1). So perhaps we need reactant mixes rather than fuels... that defines the number of "tank" connections needed on teh engine, etc"

### 19.1 What exists (main at f25b1989)

- `packs/base-reference` already holds the matter: 118 elements, 42 isotopes, 60 substances (hydrogen, oxygen, methane, hydrazine, MMH, UDMH, N2O4, xenon, argon, ethanol, water and more), 79 mixtures and 4 reactions (the fusion ones: D-T, both D-D branches, D-He3, each with its energy and neutron share).
- Fuels are in three places that do not point at each other. Four `fuel-` rows among the mixtures (hydrogen, hydrogen and oxygen, deuterium, helium-3), each a recipe of substances by mass. A `fuels` list of substance ids on each engine part, which `check_part` matches to a `fuel-` row by its exact recipe. Free words on ship kinds and ports in `base-nav`, where "antimatter" appears with no row behind it. Some ids the parts use (RP-1, the solid mixes) have no substance row at all.
- An engine states its exhaust speed directly. Its `efficiency` is optional and the code says "none: taken as 1". `base-tech` holds marks for the best built, the allowed and the ceiling by fuel, and the energy ceiling of "matter with antimatter, all of the mass".
- Power sources already have laws (constant, from fuel, from sunlight, from decay) in `crates/sse-nav/src/power.rs`, and an engine's energy comes from fuel, the electric bus, a beam or sunlight.
- SSE3 shipped 13 fuels and 12 engines. Fuels: hypergolics, methalox, hydrogen, water, xenon, argon, enriched uranium, pulse units, D-T ice, helium-3, metallic hydrogen, antihydrogen, exotic matter, each with a density and where it can be had (common, manufactured, exotic). Of the 13, SSE4 has a fuel row for 2.

### 19.2 The design

1. **One list of reactant mixes, in base reference, grown from what is there.** The `reactions` table and the `fuel-` mixtures become one table of mixes. A mix has: its reactants, each an element, isotope or substance already in base data, with its share; its products the same way; its kind (chemical, fission, fusion, decay, annihilation, fictional); and where it can be had (SSE3's three words, which the refuelling rules already need). It does not repeat anything the substance row holds, such as density or boiling point.
2. **The ideal energy is worked, not typed.** A block gives each mix the most energy it could release per kilogram: for chemical mixes from the heats of formation of products less reactants (a figure each substance gains), for nuclear ones from the masses already in the isotope table, for annihilation from c squared. The ideal exhaust speed follows from it. A fictional mix states its energy and is marked fictional.
3. **Things that burn things are parts.** An engine, a reactor, a fuel cell or a city's power plant names its mix and carries an efficiency against the ideal. The rest is heat to shed. "None means 1" goes: an engine that states an exhaust speed has its efficiency worked from it and shown; one that claims more than the ideal is judged fictional by `check_part`. The cited engines in base parts keep their cited exhaust speeds, so no ship sum changes; they gain a worked efficiency.
4. **The engine manages the mix.** An engine may run its own ratio (hydrogen and oxygen at 6 to 1, not the ideal 7.9) and may carry a reactant that only gets thrown, not burned (hydrogen through a fission core, water as reaction mass). The mix says which reactants react; the engine says its ratio; the block works the energy for that ratio.
5. **Reactants set the connections.** Each reactant stored apart needs its own named line to the engine (18.4 fixes 1 and 3). A solid mix needs none. The builder lights the missing ones.
6. **Products are recorded now, used later.** Every mix lists what comes out. Nothing reads it in 4.0; pollution in 4.1 can.
7. **A city is a construct.** Alex, 18:50: "cities are just megaconstructs or constructs themselves. a space station stuck on teh ground :)". So there is no city case: a city's power plant is the same part, naming the same mix, with the same sums and the same recorded products.
7a. **Power without burning stays where it is.** Sunlight, beams and decay sources keep their laws. A reactor or fuel cell is a power source whose law is "from a mix".
8. **Anyone can add.** Mixes are pack data in the reference key, edited beside elements, compounds and constants in the same place as the physics blocks. A user's or a pack's new mix works in every engine that names it.
9. **Shipped comprehensive.** Real: hydrogen and oxygen, methane and oxygen, kerosene and oxygen, ethanol and oxygen, hydrogen and fluorine, the hypergolic pairs, hydrazine and peroxide alone, the solid mixes, fission of uranium-235 and plutonium-239, decay of plutonium-238, fusion D-T, D-D, D-He3 and proton-boron. Reaction mass alone: hydrogen, water, xenon, argon, krypton, iodine. Not yet built: metallic hydrogen, pulse units, antihydrogen with hydrogen. Fictional: exotic matter. That covers all 13 SSE3 fuels.

### 19.3 Who builds it

The rows and the energy block belong to the matter pack track (the owner of `base-reference`), in the core golden lane, not to the Shipyard. The Shipyard and `check_part` read them. Package YD17 here is only the reading side: the mix picker on an engine or device, the worked efficiency on the bench, and the named lines.

27. **Reactant mixes as one table in base reference, replacing the three fuel lists, with ideal energy worked by a block (19.2 points 1, 2, 6, 8, 9)?** Recommended: yes.
28. **Engines and other burners carry an efficiency against the ideal, worked from the cited exhaust speed where one is stated, and "none means 1" is removed (points 3 and 4)?** Recommended: yes.
29. **The matter pack track owns the table and block; the Shipyard only reads (19.3)?** Recommended: yes.

Alex, 8 Dec 19:13 UTC, on question 29: "the ship yard should be able to create its own that stay "in pack" and used alongside or replace teh kernel ones... or a better way?" Answer, taken into the design: yes, and it needs no new mechanism. The matter pack track owns the shipped table and the energy block. A set made in the Shipyard is a pack, and a pack may already carry reference rows, so a set carries its own mixes (and any substance they need) in its own reference key. The Shipyard gets a "New mix" action on the engine bench and a Mixes list on the set's home, both writing into the set, never into the base. Ids follow the pack contract, so a set's mix sits alongside the shipped ones under the maker's name. To replace a shipped mix, the set gives a row with the shipped id; the pack stack already decides which wins, and the list shows it as "Yours" over "Shipped" with one press to go back, the same switch the block editor uses. A mix a GM makes for one campaign only goes in the campaign's own pack the same way. The energy block works the ideal for a set's mix exactly as for a shipped one, and marks it fictional where the maker states an energy the physics does not give.

## 20. Built by hand or by a generator: no hand-only steps (added 8 Dec 2026 19:05 UTC, design note)

Alex, 8 Dec 18:53 UTC: "ship builder MAY require the ability to do "random" stuff... i.e. building a city may be made using a procgen process (doing teh calcs as it goes)... so have the system extensible."

No generator is built now. The rule this adds to the design:

1. **Every build step is a command.** Place a part, mount it, repeat it along a line, set a pose, add a skin or a plate, choose a material, add a decal, ask for the sums, ask for the checks, run a load case. Each is a named command with plain data in and out, going through the same door as the screen (the one driving API). The screen's pick and place calls the same commands and holds nothing a command cannot reach.
2. **The sums answer step by step.** After any command the caller can ask what the build now needs and lacks (the completeness lines of 18.4 fix 4, the limits, the heat and stress verdicts), so a generator can do the sums as it goes and steer by them, as a person does by eye.
3. **Deterministic from a seed.** A generator is given a seed and draws only from it. The same seed, parts and rules give the same build on any machine. What is kept is the finished design record, as for a hand-built one, with the generator's name and seed as its provenance, so it never has to run again to load.
4. **A generator is data plus commands, not code in a pack.** A pack may carry a recipe (rules for what to place where, as the ship broker's "Build it for me" already does); the program that runs recipes is the app's. This keeps the rule that pack content is never code.
5. **Cities are the first case, not a special one.** A city is a construct (19.2 point 7), so a city generator is the same thing as a ship one with different recipes and load cases (weight, wind, inside pressure).

The ship broker is the existing proof of this shape and should be moved onto these commands, not kept as its own path. The carrier test supports the rule from the other side: its ribs, emitters and berths were placed by a loop, which is what "repeat along" and a recipe both are.

## 21. One list of states for a ship: stages, stowing, bays and spin (added 8 Dec 2026 19:15 UTC, proposed)

Alex, 8 Dec 19:11 UTC: "We have the ability to change the topology of the ship as you need it for "stages" anyway. And reusing it to stow radiators in a hard burn, have a shuttle, carrier bays and get a working Hail Mary lab. On that note (like SSE3) you should be able to "spin" the ship for simulated G - and that topology chnages can help here too... doable - and "editabvle" for a user?"

Yes to both. Stages (10.8 Together and Apart), poses (18.4 fix 6), carried craft (18.4 fix 9) and spin become one thing: a ship has a short list of named **states**.

1. **What a state is.** For each mount: joined, released, or let out to a length (a boom or a cable is a mount with a length that changes). For each part that moves: its pose. And a spin rate about a stated axis, which may be zero. Nothing else. "Stack", "upper stage alone", "radiators stowed for a burn", "shuttle away", "bays open", "split and spinning on cables" are all states of the same kind.
2. **How a user edits it.** A strip of states on the ship step. Add one, name it, then click the things that differ from the state before: a mount to release it or let it out, a part to change its pose, a dial for spin. The picture shows the ship in that state. No state is typed as numbers unless the user wants exact figures.
3. **What the kernel works per state.** Everything the stress and aerodynamics step already works, per state: mass and balance, rated push, heat, radiator area in use, what can dock. For a spinning state it adds the felt gravity at every deck (from the spin rate and the deck's distance from the axis, shown in g and coloured by comfort, with the spin rate people can stand as an editable limit), the pull in each cable or boom as a stress joint, and whether the spin is balanced about the axis. Spin is already one of the stress load cases (10.8); this gives it a place to be set.
4. **Moving between states.** Each state says which states it can go to and how long the change takes. The limits that hold during a change are the worse of the two. The manual gets its lines from this: "stow the radiators before any burn over 0.6 g", "no thrust while spun out".
5. **The rest of SSE4 reads the state.** The flight planner picks a state per leg (burn, coast, FTL, in port) and applies that state's limits; crew aboard read the felt gravity of the state they are in. A separation is a change of state that cannot be undone.
6. **Parity.** SSE3's spin radius on a construct becomes a spinning state with that radius. Its figures carry over through the importer as a stated design with one spinning state.

A lab ship that splits in two, lets its crew end out on cables and spins for one g is the proof case for this: two bodies, one cable mount, three states (together under thrust, let out, spinning). It needs nothing beyond points 1 to 4, and is in the mock-up (All sets, "A split-and-spin lab ship"; the carrier of section 18 shows the same strip with its vanes). As a test of the tool only; a ship of that name is not shipped content.

30. **One list of states per ship, covering stages, poses, carried craft and spin, replacing the separate Together and Apart switch and the poses of 18.4?** Recommended: yes.

Alex, 9 Dec 00:09 UTC: "yes... does this mean we can have working x-wings - will it manage to animate between staes over a few seconds?" Question 30 is taken as yes. Added to the states design:

7. **A moving part states how it moves.** A pose is not a second shape; it is a position along one stated motion: a hinge (axis and angle), a slide (direction and length) or a reel (a cable's length). Split wings that open are two hinged parts with two poses, "closed" and "open". The motion is set in the pick and place by choosing the hinge line on a dock point and dragging the part to each pose.
8. **Changes play out on screen.** Each change between states has its time (a few seconds for wings, minutes for vanes, hours to spin up). The renderer moves every part along its motion over that time, in the builder and everywhere the ship is drawn, on the one picture clock so it steps and records like any other motion. This is presentation; the facts are the two states and the change time, and during the change the limits are the worse of the two (point 4).
9. A ship named from a film stays fan content under the standing ruling; the tools make no difference between it and any other ship with hinged wings.

