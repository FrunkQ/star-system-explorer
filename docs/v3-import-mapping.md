# V3 import: everything a save holds, and where it lives in SSE4

7 Dec 2026, thread "Make the V3 importer carry GM content". Read from V3 `src/lib/types.ts` (f42da24), V3's 14 shipped
saves (12 systems, 2 starmaps, 715 objects) and Alex's 3 real saves (counts only, nothing copied). The field classes
(authored, catalogued, derived) stay in `docs/v3-save-fields.md`; this page says where each kind of content lands.

Status words: **live** (written by the importer and read by SSE4 now), **with** (the home is being built by the named
thread; the importer writes onto its settled shape or counts it until it lands), **gap** (no home yet; section 4).
Nothing is dropped silently: every kind without a home is counted in the import report under `not_carried` and its raw
V3 value parked as `v3.<field>`.

Where content goes:
- Text every reader may see (V3 `description`, and `notes` on things players can see) is a fact in the universe's
  chronicle: `description`, `description.notes`. It travels in published and downloaded campaigns.
- GM-only text (V3 `gmNotes`, hidden descriptions, "V3 override: ..." notes) is a campaign record note with audience
  GM. The record is the GM-only side and is left out of every published or downloaded campaign (`publicExport`).
- Names are the typed `name` fact; V3 ids are kept as `import.v3.id`, the file as `import.v3.source` (SHA-256 of the
  file's bytes).
- Fact names follow the fact name registry (`crates/sse-record/fact-table.json` once it lands).

## 1. What is in the saves (how many, in how many files)

| Content | 14 shipped saves | 3 real saves |
|---|---|---|
| Objects (bodies, barycentres, constructs) | 715 in 14 | 430 in 3 |
| Names | 715 | 430 |
| Descriptions (player-facing text) | 619 in 12 | 405 |
| GM notes | 56 in 7 (55 on ships) | 20 |
| Hidden from players (object or its description) | 6 in 1 | 0 |
| Tags | 0 | 1,491 (none marked by origin: V3.0) |
| Class labels | 270 | 147 |
| Constructs (ships, stations) with engines, tanks, crew, cargo | 104 in 7 | 29 |
| Pictures (all V3's own `/images/...` art) | 225 | 132 |
| 3D models (all V3's bundled NASA models) | 3 | 2 |
| Systems | 96 (84 in two starmaps) | 85 |
| System credits (author, contact, created, version) | 84 | 84 |
| Map positions | 84 | 84 |
| Calendars and the campaign clock | 2 | 2 |
| Pack overrides (engines, fuels, gas physics, liquids) | 1 | 0 |
| Tag categories the GM changed | 0 | 2 |
| Routes, journeys, adrift ships, player screens, uploaded art, map background, credits for pasted content, Traveller sectors, pinned values, areas, autopilot | 0 | 0 (routes list present, empty) |
| Traveller world data | 1 | 0 |
| Life (biosphere) | 10 | 2 |

So the shipped saves test names, text, notes, hiding, classes, ships, pictures, systems, credits, positions, clock and
overrides. Tags come only from the real saves. Routes, journeys, presets, uploaded art, pins and areas appear in neither,
so each gets a small hand-made fixture beside the 14.

Found on the way: **the importer today keeps all 1,491 real-save tags as if the GM wrote them.** V3.0 wrote no `origin`;
V3 works it out from the tag's flags and namespace (`tagOrigin`), and nearly all of them are physics or rule tags
(`orbit/tidally-locked`, `resource/... source rule:d1`). Fixed in this PR: same rule, as data.

## 2. Campaign (a V3 starmap)

| V3 | SSE4 home | Status |
|---|---|---|
| `id`, `name`, `description` | The campaign's own title and about (only when the campaign is new; a second file adds systems and keeps the title) | with "Give builds and campaigns an identity" |
| `gmNotes` | A record note on the universe, audience GM | live |
| `systems[]` | Systems; several files into one campaign (section 5) | wire, keys with "Build the one collapse engine" |
| `routes[]` (two systems, name, line style) | Record links (`set_link`, kind `route`), distance worked out from positions; line style as a link fact | wire |
| `activeJourneys[]` (ship between systems, departure, duration, outcome) | A voyage on the one flight door | wire if the door takes an interstellar leg, else gap |
| `adriftConstructs[]` (ship stranded between systems, drift velocity) | A craft at a place between systems | **gap** |
| `temporal.displayTimeSec` | Campaign now (`set_campaign_now`), V3's big-bang seconds turned into universe seconds | wire |
| `temporal.temporal_registry`, `activeCalendarKey` (the GM's own calendars) | A calendar the campaign owns | **gap** (calendars come only from packs) |
| `rulePackOverrides` (engines, fuels, sensors, gas physics, liquids, life pigments) | The GM's own pack in the campaign | **gap** (no campaign-made pack yet) |
| `coiCategories` (tag categories: label, colours, single choice, tags) | Campaign tag declarations (`tag.declared`) | wire |
| `poiPacks`, `reasonsConfig` | Points of interest and reasons to visit: nearest is the hooks and dressing packs | **gap** for GM-made points of interest |
| `travellerMetadata.importedSubsectors` | Sector in each imported Traveller system's address | with collapse engine (addresses) |
| `distanceUnit`, `mapMode`, `scale`, `unitIsPrefix` | Map facts on the universe (today `v3.distanceUnit` etc., read by the star slot) | live, renamed with "Build the fact name registry" |
| `ignoreZForDistances`, `systemEdgeAu`, `measurementUnits`, `temperatureUnit`, `unitPrefs`, `mapGrid`, `invertDisplay` | Campaign settings | wire into the campaign file (with saves thread) |
| `playerPresets` (player screens: cover, views, theme, filters) | The seat plan and player screens | **gap** (seat plan saved nowhere) |
| `playerAssets`, `mapBackground`, `coverAssetId` | Assets in the campaign file (`sse.assets/1`, kinds art, map-picture, logo); background placing as facts | with "Fix lost writes in saves and shared play" (agreed 7 Dec) |
| `contentCredits` (whose pasted work is in the map, with lineage) | A credits list in the campaign file | **gap** (asked of the saves thread) |
| `appVersion`, `bundleFormat`, `broadcastId`, `gridCenterId`, `baseMap*`, `keptCopyForVersion`, `generationEngine`, `exportMode`, `revision` | Report header or dropped | live |

## 3. Systems and objects

| V3 | SSE4 home | Status |
|---|---|---|
| System and node `id` | Stable address key (`sys:@<key>`, `body:@<key>`), the V3 id kept as provenance | with collapse engine |
| `name` (system, body, craft) | Typed name (`name`), not `v3.name`; readers switched | live |
| `isNameUserDefined: false` on a system | The system's name follows its primary star (naming scheme), not typed | wire |
| `description` | The `description` fact (a GM record note if the object or description is hidden) | live |
| `gmNotes` | A record note, audience GM (withheld from players, PR 1052) | live |
| `notes` | The `description.notes` fact (a GM note on a hidden object) | live |
| `object_playerhidden` | GM only for everyone (`observe.grant`) | wire |
| `tags`, GM-made (authored, manual, CoI) and rule hooks (`frontier/`, `science/`, `intrigue/`) | `tag.<id>` facts, labels only, through the TG6 mapping table (tags design 6, `v3-tags.json` in the sse3-classic pack); hooks kept as authored per ruling 3 | wire (this is TG6) |
| `tags`, physics, runtime or inherited (or inferred so); rule `resource/` on worlds | Not imported, counted; SSE4 derives them | wire (fix) |
| a hand-added tag in a physics namespace (V3's override) | A pin where SSE4 has the fact, else a GM note "V3 override: ..." | wire |
| tag `secret` / `disclosure: hidden` | That tag GM only | wire |
| tag `disclosure: anonymous` ("something here, not saying what") | | **gap** |
| `classes` | A class label the GM chose, only when `autoClassify` is off; else SSE4 labels it | with registry (pin field name) |
| `kind`, `roleHint` | `body.kind`, segment kind | live |
| `massKg`, `radiusKm`, ring and belt radii, `rotation_period_hours`, `axial_tilt_deg`, orbit elements, `parentId`, `hostId` | Physical facts | live, renamed with registry |
| A ring (`roleHint: ring`) | SSE4's ring, as the Solar System's own: `belt:@<id>`, `body.kind` ring, `orbit.host` its world, `body.radius_inner`/`outer`, `belt.shape` disc. V3's figures for it as a world (`massKg`, a zero `radiusKm`, an `orbit` inside its planet, air and water) are never read as a body's: mass and orbit kept as `v3.*`, the rest dropped | live (15 Dec 2026; they read as moons before). A ring with no world or no edges (V3's hand-written Andor and Calpamos rings) is left out and named on the report |
| `figureSources` / `typicalForClass` (a figure V3 filled from the class band, not measured) | Left free for SSE4 to fill, not held as authored | wire (fix: today held as authored) |
| `makeup`, `atmosphere` (mix, pressure), `hydrosphere` | Physical facts (`atmosphere.composition.*`, pressure, oceans) | live, the raw objects still also parked |
| `biosphere` (coverage, chemistry, energy, layers with colours) | Life facts | with life track (no kernel home seen) |
| `overrides` (GM-pinned albedo, surface temperature, pressure, density, field, star temperature) and their stated reasons | `held.<registered name>` with reason, secret, by | with collapse engine (written now) |
| `evolveAtmosphere`, `atmosphere0` | Air that ages baseline | with air-ages track |
| `stellarType` (MK class as parts) | Star spectral type, catalogued | with registry |
| `coOrbital` / `placement` L4, L5 | Co-orbital (Trojans track) | wire |
| `placement: Surface`, `surface_anchor`, `areas` (cities, sites, biomes on a world) | A place on a world's surface | **gap** |
| `attachedTo` (docked to a station) | `mount_construct` | wire |
| `image` | Asset kind art with its subject (V3's own `/images` art: not carried, counted) | with saves thread |
| `model` (uploaded GLB) and its dressing | Asset kind model; orientation, nozzles, finish, accent as craft facts | with saves thread |
| `traveller` (UWP and codes) | Traveller code-sheet facts, through the same reader `import_sector` uses | wire |
| `formationTimeGyr`, `lobes`, `megaType`, `megaParams` | Body age, shape, megastructure | with registry and megastructures |
| AI prompt notes (`seedText`, `style`, `lastPrompt`) | A GM note tagged for Minerva | wire |
| `icon_color`, `color`, `icon_type` | The campaign's symbology (SSE4 already reads V3 colours in Symbols) | wire |
| System `credits` (author, contact, created, version) | A credits entry in the campaign file | **gap** (asked of saves thread) |
| System `age_Gyr`, `ageEstimated` | `system.age`; an estimated age left free | live / wire |
| Derived values (temperatures, radiation, habitability, colours) | Recomputed and compared in the report | live |

In this PR: `description`, `notes`, `gmNotes`, names, ids, hidden objects, tags (TG6), estimated figures left free,
pins and credits are **live**; the rows below that still say wire are counted until their home lands.

Constructs (104 shipped, 29 real):

**Left out until ship import is built (15 Dec 2026).** A real user's save showed every ship arriving as a moon of
what it orbited: V3's role `ship` had no SSE4 kind, so the screens read a craft round a planet as a world round a
planet. Until ship import lands, the importer writes nothing for a construct and names each one on the report
(`report.left_out`: kind, name, system, why), which the import screen shows as "Not brought across". GM notes,
descriptions and pictures on ships leave with them (55 of the 56 GM notes in V3's shipped saves are on ships). Ship
import (next) brings each back as a stated Shipyard design (`sse.design/1` `made.stated`, marked imported) built
from its own figures, placed where it was and pointing at that design; the rows below are its plan.

| V3 | SSE4 home | Status |
|---|---|---|
| A placed ship or station | A craft (template create), with kept values | wire |
| `crew`, `current_cargo_tonnes`, `cargoDescription`, `fuel_tanks.current_units` | Kept values (crew, cargo, propellant) | wire |
| `physical_parameters`, `systems` (power, life support, modules), `engines`, `fuel_tanks` capacity, `sensors` | **One ship design record** | **gap** (lock-in "no record for a hand-built ship"; audit row 15 unowned) |
| `IsTemplate` (a design, not a placed ship) | The campaign's ship designs | **gap**, same record |
| `flight_state`, `vector_*`, `scheduled_journeys`, `flight_log`, `autopilot` | Flights (one door, flight log) | wire for the log; autopilot **gap** |

## 4. Data model gaps (SSE4 has no home)

Each gap was handed to the thread that owns its home on 7 Dec, with the V3 shapes. Open until the importer writes onto
the landed home.

| # | Gap | Owner | State |
|---|---|---|---|
| 1 | Pinned worked-out values | Collapse engine (`held.<registered name>`, `.reason`, `.secret`, `.by`) | importer writes the pins; read once the engine's pins land |
| 2 | One ship design record | "Give ships one design record" (`sse.ship.design/1`, `keep_design`) | shape agreed; each V3 ship becomes a design (palette build, or `made.ship` for fictional drives), drops reported; open |
| 3 | A place on a world's surface | On-planet navigation (`<body>/feature:@<slug>`, `place.lat`, `place.lon`, `place.at`) | open |
| 4 | A craft between systems | Flights (one planner, one clock) | open |
| 5 | A calendar the campaign owns | Time pipeline (after PR 1027) | open |
| 6 | The GM's own pack in the campaign | Settings door (`local.<campaign>`) | open |
| 7 | Seat plan and player screens | Saves (`seats`, `workspace.layouts`) | open |
| 8 | Content and system credits | Saves (`workspace.credits`) | importer carries them in its result; written to the file when the saves PR lands |
| 9 | GM-made points of interest | On-planet navigation | open |
| 10 | Anonymous disclosure | Permission check (`presence`) | imported GM only and counted; open |


1. **Pinned worked-out values.** A GM's pinned temperature, pressure, albedo, density, field or star temperature, with
   its stated reason. Without it a V3 world's authored character is lost (Venus 300 K, Io at Jupiter's temperature).
2. **One ship design record.** Hull, mass, dimensions, cargo capacity, power, life support, modules, engines, tanks,
   sensors, aerobraking; and designs that are not placed (V3 templates). 104 of the shipped constructs carry this.
3. **A place on a world's surface.** Landed ships, surface stations, and GM areas (cities, sites, biomes with metrics).
4. **A craft between systems.** Stranded or drifting ships off any system.
5. **A calendar the campaign owns.** The GM's own calendars and which one is shown.
6. **The GM's own pack in the campaign.** Changed engines, fuels, sensors, gas physics, liquids, life pigments.
7. **Player screens / seat plan saved with the campaign** (V3 presets: cover page, views, theme, filters).
8. **Content credits and system credits in the campaign file** (asked of the saves thread with the assets).
9. **GM-made points of interest** (V3 POI packs).
10. **"Anonymous" disclosure**: players see that something is there, not what.

## 5. Several V3 files in one campaign

- Each system's key comes from its V3 id, made unique in the campaign (`sol-2030` and `sol-expanse` both say
  `solar-system`: the second becomes `solar-system-2`). Bodies are keyed by their V3 node id inside their system, so a
  key never depends on list order and survives re-formation.
- Each import stores which file and which V3 system it came from. Importing the same file twice says "already in this
  campaign" and offers a copy instead.
- Routes, journeys and the clock from a second starmap join the campaign; a second file never replaces the campaign's
  title, calendar or settings, and the report says what it did not take.

Built: keys from V3 ids (`keys.rs`), the campaign's taken system keys passed into the importer, the same file twice
refused (`already_imported`), a later file never overwrites facts already on the universe.

## 6. Example campaigns (Alex, 7 Dec)

No saves are kept in the app or kernel. V3's 14 examples are converted, enriched and published on Explorers as V4
campaigns by Alex. Loading one of the old example files then opens the V4 campaign instead: a table in the app maps the
file's SHA-256 (then its V3 id and name) to `https://explorers.starsystemx.com/api/v4/<slug>`, opened through
`fetchExplorers`; offline or not yet published falls back to ordinary import. Packs the campaigns use are published
first.

## 7. Tests (one per content kind, over the 14 shipped saves)

Names, descriptions, GM notes stay GM only, hidden objects, tags (labels only; engine tags not imported), classes,
constructs and their kept values, pictures counted, map positions, clock, system credits, two files in one campaign
with no collision, the same file twice refused. Hand-made fixtures for routes, journeys, pins, areas, presets,
uploaded art. Every gap kind is counted in the report under "not carried yet", never dropped silently.
