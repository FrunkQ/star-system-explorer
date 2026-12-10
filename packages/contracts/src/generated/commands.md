<!-- This file was generated from the kernel's op table (Request::TABLE, crates/sse-kernel). Do not edit it. -->

# Kernel commands

Every command the kernel answers, in declaration order, from its one declaration on its `Request` variant (`handover/how-to-add-an-op.md`). Send one as JSON with its name in `op`, for example `{"op": "hello"}`; the answer's `type` is one of those listed, or `error`.

- **Cost**: trivial, light, medium or heavy; a device below the class gets the edge note instead.
- **Reads** changes nothing a later call can see. A **write** names its door: `shared` changes the universe everyone shares and travels only as a logged write intent; `local` changes this machine's working state only; `opening` starts a universe. It names the scopes of state it **touches** (system, clock, sky, flights, stack, record, known, branches, jobs, session): a screen re-reads only when a write touches one of its scopes.
- **GM**: only the game master's machine sends it.

## `hello`

The kernel's facts: its version, protocol, harness and draw algorithm, every op with its cost class, description and arguments (the op table), and the device tiers. Safe to send first, before any stack or universe.

- trivial, reads
- Answers: `hello`
- Edge: runs on every device

## `load_stack`

Load the pack stack every later call runs on: `packs` bottom to top, as `sse.pack/2` documents. Gives the stack's id and physics hash, or why it was refused.

- light, writes (opening); touches stack, system, sky, flights, known, record, clock
- Answers: `stack_loaded`, `stack_rejected`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `packs` | `Vec<serde_json::Value>` | required |  |

## `pack_fingerprint`

The one pack fingerprint (pack contract `sse.pack/2` section 5, `id@version#hex` of the canonical content hash) of each pack given, or of the loaded stack's packs, bottom first, when none are given. Saves key pack stubs on it; the store records it on publish.

- trivial, reads
- Answers: `pack_fingerprints`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `packs` | `Vec<serde_json::Value>` | optional |  |

## `plan_push`

Plan a push to the store (push to the store PS2, design section 4): from what was picked, follow every id the key table's `refers_to` rows name, and place each thing by its pack: in a pack that ships with the app it is used and never copied (`standard`); in a pack on Explorers it is named as a need at the version in use (`needs`); yours and unpublished, it comes along (`comes`); someone else's from a file, or nowhere, it stays, with why (`stays`). A picked key with no row goes only as a whole pack (`whole_only`). Looks in the stack's built-in packs, the packs given, and the campaign's own designs. With `make`, also makes the one `sse.pack/2` pack that would go, its fingerprint, and the old-to-new ids of a first push. Sends nothing.

- light, reads
- Answers: `push_planned`
- Edge: reads the stack's built-in packs that carry a key it follows

| argument | type | | what |
|---|---|---|---|
| `pick` | `Vec<String>` | required | What was picked: things as `family/id` (`designs/alex.wayfarer`, `palette/parts/alex.ring`) or a whole pack as `pack:<id>`. |
| `packs` | `Vec<serde_json::Value>` | optional | Packs to look in besides the built-in ones, bottom first: each `{pack, place?}`, `pack` an `sse.pack/2` document and `place` one of `app`, `store`, `mine`, `file` (left out: read from its id: `sse.` app, `local.` and `campaign.` mine, else file). |
| `make` | `Option<serde_json::Value>` | optional | Make the pack too: `{id, version, title?, summary?, licence?, maker?, fan_setting?, changes?, built_on?, figures?}`. |

## `open_universe`

Open a new, empty universe named `id` (its root address) from `seed` (any text), on the stack in force. Everything later in it is drawn from the seed and the authored chronicle, so the same seed and the same edits give the same universe on every device.

- trivial, writes (opening); touches stack, system, sky, flights, known, record, clock, branches, jobs, session
- Answers: `universe_opened`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `id` | `String` | required |  |
| `seed` | `String` | required |  |

## `set_caller`

Who asks from here on (the one permission check, `sse_core::access`): a seat `{seat, authority, audience, roles?}`. A kernel starts as the game master's; a player's session lowers it after opening, and it never goes back up: once lowered, only the same seat may be set again.

- trivial, writes (local); touches session, system, sky, flights, stack, record, known, branches, jobs, clock
- Answers: `caller_set`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `caller` | `serde_json::Value` | required |  |

## `replay`

Apply one change the game master's machine already decided and logged (a player's screen replaying the GM's log, p2p.ts): `request` runs as the GM's. On a player's own machine this is a trust point the room guards (changes are taken from the GM's machine only); it gives no more than that machine could already do to itself.

- trivial, writes (local); touches system, clock, sky, flights, stack, record, known, branches, jobs, session
- Answers: `authored`
- Edge: the request's own cost

| argument | type | | what |
|---|---|---|---|
| `request` | `Box<Request>` | required |  |

## `set_authored`

Set one authored fact (`edit`: an address, a field, a value and the date it holds from), chronicled as one `authored.set` event. A tag set on keeps its exclusive group and joins the campaign's tags.

- trivial, writes (shared); touches system, record, GM only
- Answers: `authored`
- Edge: GM machine only; players send intents

| argument | type | | what |
|---|---|---|---|
| `edit` | `AuthoredEdit` | required |  |

## `set_authored_batch`

Many authored edits at one time, chronicled as ONE `authored.set` event (a paste on the Build desk is one undo step). The whole batch is refused if any address is outside the universe or any value is malformed. Impossible and possible edits go in separate batches. `evidence` is `authored` (the default) or `catalogued`, for facts entered from a published catalogue (the start sheet's Sol); a catalogued batch may hold no impossible edit. `source` is the citation, kept on the event and shown in `resolved_system`'s evidence.

- light, writes (shared); touches system, record, GM only
- Answers: `authored`
- Edge: GM machine only; one event for the whole batch

| argument | type | | what |
|---|---|---|---|
| `edits` | `Vec<BatchEdit>` | required |  |
| `occurred_at_s` | `i64` | required |  |
| `evidence` | `Option<String>` | optional |  |
| `source` | `Option<String>` | optional |  |

## `withdraw`

Withdraw a subject and everything under it from `at_s` on (Undo of a paste, or removing a body): it drops out of scene, resolved_system and systems. Nothing is deleted; the history keeps the event. What went round it (K13, editing design 10A): `leave` them round its own host (the default, Alex 24 Nov 2026), `take` them too ("remove them too"), or `hand` them to `to`, keeping their motion (`keep`, default `motion`) or a tidy orbit. One event, so one step.

- trivial, writes (shared); touches system, record, GM only
- Answers: `authored`
- Edge: GM machine only; one authored event, nothing deleted

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `at_s` | `i64` | required |  |
| `others` | `Option<String>` | optional |  |
| `to` | `Option<String>` | optional |  |
| `keep` | `Option<crate::orbits::Keep>` | optional |  |

## `restore`

Bring a withdrawn subject back from `at_s` on (Redo), with every fact it had.

- trivial, writes (shared); touches system, record, GM only
- Answers: `authored`
- Edge: GM machine only; one authored event

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `at_s` | `i64` | required |  |

## `history`

Every chronicled event about the subject at `address` or anything under it, in order: id, kind, date, evidence and subjects.

- trivial, reads
- Answers: `history`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `changes` | `Option<bool>` | optional | Also give each event's fact changes at exactly this address (the ship's Log names what a refit changed). Off by default, so the plain answer is unchanged. |

## `state_hash`

The hash of the universe's state at `at_s`, whole or for the subjects at or under `scope`: two devices agree on a state exactly when their hashes do.

- light, reads
- Answers: `state_hash`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `scope` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |

## `derive`

Run the stack's flow `flow` on `inputs` (each a value with an optional unit) and give every quantity it publishes, with the pack it came from.

- light, reads
- Answers: `derived`
- Edge: per flow: the flow's highest atom cost class applies

| argument | type | | what |
|---|---|---|---|
| `flow` | `String` | required |  |
| `inputs` | `BTreeMap<String,InputSpec>` | required |  |
| `at_s` | `Option<i64>` | optional | DM6: the campaign date the blocks are asked at (seconds on the campaign clock). A constant with a history on the sheet is read at that date; with none, the date changes nothing. Left out, the campaign's now. |

## `explain`

How the stack's flow `flow` arrives at the quantity `kind` for `inputs`: the steps, the blocks and the values on the way, in words.

- light, reads
- Answers: `explanation`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `flow` | `String` | required |  |
| `inputs` | `BTreeMap<String,InputSpec>` | required |  |
| `kind` | `String` | required |  |
| `at_s` | `Option<i64>` | optional | DM6: as `derive`. |

## `draw`

One deterministic draw: number `counter` of the named `stream` at `address`, from the universe's seed, as 16 hex digits and a fraction in [0, 1). The same call gives the same draw on every device.

- trivial, reads
- Answers: `drawn`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `stream` | `String` | required |  |
| `counter` | `u32` | required |  |

## `branch`

Open a what-if branch of the universe named `label`, from the chronicle as it stands; edits on it (`branch_set`) change nothing else until it is committed or discarded. Gives the branch's id.

- trivial, writes (local); touches branches
- Answers: `branch_opened`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `label` | `String` | required |  |

## `branch_set`

Set one authored fact on the what-if branch `branch` (as `set_authored` on the main universe).

- trivial, writes (local); touches branches
- Answers: `authored`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `branch` | `String` | required |  |
| `edit` | `AuthoredEdit` | required |  |

## `branch_state_hash`

The hash of the what-if branch `branch`'s state at `at_s` (as `state_hash`).

- light, reads
- Answers: `state_hash`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `branch` | `String` | required |  |
| `at_s` | `i64` | required |  |

## `commit`

Keep the what-if branch `branch`: its edits join the universe's chronicle as of `at_s`, and the branch closes.

- trivial, writes (shared); touches system, record, branches, GM only
- Answers: `committed`
- Edge: GM machine only

| argument | type | | what |
|---|---|---|---|
| `branch` | `String` | required |  |
| `at_s` | `i64` | required |  |

## `discard`

Throw away the what-if branch `branch` and everything on it.

- trivial, writes (local); touches branches
- Answers: `discarded`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `branch` | `String` | required |  |

## `start_job`

Start a long job (`job`: a benchmark or a sweep), to run in budgeted steps with `step_job`. Gives the job's id and its total work units.

- trivial, writes (local); touches jobs
- Answers: `job_started`
- Edge: the job itself has a cost class by size

| argument | type | | what |
|---|---|---|---|
| `job` | `JobSpec` | required |  |

## `step_job`

Run up to `budget` work units of a job.

- light, writes (local); touches jobs
- Answers: `job_done`, `job_progress`
- Edge: budget bounds the work per call, so a step never blocks for long

| argument | type | | what |
|---|---|---|---|
| `job` | `u32` | required |  |
| `budget` | `u32` | required |  |

## `cancel_job`

Stop the job `job` and drop its work.

- trivial, writes (local); touches jobs
- Answers: `job_cancelled`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `job` | `u32` | required |  |

## `manifest`

The open universe's run manifest as it stands now (H5.6): the stack it runs on and the authored chronicle hash.

- trivial, reads
- Answers: `manifest`
- Edge: runs on every device

## `scene`

A scene (H6.7, H8.1): what `audience` has been shown of everything at or under `scope` at `at_s`, after the campaign's data views. `gm` is the GM seat. `data_view` shows every subject through that one view (a lens or a preview) instead of the grants.

- light, reads
- Answers: `scene`
- Edge: linear in the facts within the scope; any device builds its own scenes

| argument | type | | what |
|---|---|---|---|
| `audience` | `String` | required |  |
| `scope` | `String` | required |  |
| `data_view` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |
| `observe` | `Option<serde_json::Value>` | optional | A draft `provides.other.observe` setup to build with instead of the stack's (a preview before Apply). Nothing is recorded. |

## `atoms`

Describe the registered atoms (ports with quantity kinds, dimensions and valid ranges, parameters with defaults, ranges and descriptions, cost class, references, explain text), for editors and Orac. All of them, or only `ids`.

- trivial, reads
- Answers: `atoms`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `ids` | `Option<Vec<String>>` | optional |  |

## `scan_toggle`

The Scanned button: flip `address` between the campaign's before and after views for `audience`. Chronicled; pressing again undoes. GM only.

- trivial, writes (shared); touches known, record, GM only
- Answers: `scan_toggled`
- Edge: GM machine only

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `audience` | `String` | required |  |
| `at_s` | `i64` | required |  |

## `grant`

Grant `audience` the data view `view` of `address` and everything under it, or with no `view` take the grant back. With `default`, `address` is the universe root and the view is the audience's starting view. One `observe.grant` event. GM only.

- trivial, writes (shared); touches known, record, GM only
- Answers: `granted`
- Edge: GM machine only

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `audience` | `String` | required |  |
| `view` | `Option<String>` | optional |  |
| `default` | `Option<bool>` | optional |  |
| `at_s` | `i64` | required |  |

## `known_to`

SV1: what each audience knows of `address` at `at_s` (absent: now): per audience the rung (the data view in force), the landmark (`gm_only`, `heard_of`, `known`), the thing's one-field exceptions, cover stories (SV5) and a future-dated change still waiting. With `field`, each landmark is that field's. GM only.

- trivial, reads, GM only
- Answers: `known_to`
- Edge: GM machine only; one scene of one address per audience

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `field` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |

## `set_known`

SV1: set what `audience` knows: a thing's landmark (`landmark` null takes its own grant back) or, with `field`, one field's exception (null drops it). `scope` is `this` (the default), `children` (the thing and everything under it that has its own setting) or `{list: [addresses]}`. `from_s` is when the news reaches them (later waits on the campaign clock; earlier: known since). ONE `observe.grant` event, so one undo. GM only.

- trivial, writes (shared); touches known, record, GM only
- Answers: `known_set`
- Edge: GM machine only; one grant event over the scope's addresses

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `audience` | `String` | required |  |
| `landmark` | `Option<String>` | optional |  |
| `field` | `Option<String>` | optional |  |
| `scope` | `Option<serde_json::Value>` | optional |  |
| `from_s` | `Option<i64>` | optional |  |
| `at_s` | `i64` | required |  |

## `undo_known`

SV1: put back what one `set_known` changed (its `undo` id), as one more dated event. GM only.

- trivial, writes (shared); touches known, record, GM only
- Answers: `known_set`
- Edge: GM machine only; one grant event

| argument | type | | what |
|---|---|---|---|
| `undo` | `String` | required |  |
| `at_s` | `i64` | required |  |

## `known_in`

SV1: for each audience, how many things at or under `bounds` stand at each landmark at `at_s` (absent: now), counted only over what the GM's scene holds (the table ledger, SV4). GM only.

- light, reads, GM only
- Answers: `known_counted`
- Edge: GM machine only; one scene of the bounds per audience

| argument | type | | what |
|---|---|---|---|
| `bounds` | `String` | required |  |
| `at_s` | `Option<i64>` | optional |  |

## `look_ahead`

Look ahead (T2): age a system to `target_myr` (the star's age, Myr) on a new chronicle branch and return its fate: dated transitions with their reasons, and the star and planets at every step. `system` is an `sse-time` SystemSpec (`tests/fixtures/time/solar-system.json` is one); its `system` address must be in the open universe. Settings come from the stack's `provides.other.time` unless `settings` is given. Nothing touches the main chronicle until `commit_look_ahead`; `discard` and `branch_state_hash` take the returned branch as for any branch.

- medium, writes (shared); touches branches
- Answers: `looked_ahead`
- Edge: GM edit: a Solar System run to a cold white dwarf is about 0.2 M work units; weak devices ask the GM machine

| argument | type | | what |
|---|---|---|---|
| `system` | `serde_json::Value` | required |  |
| `target_myr` | `f64` | required |  |
| `settings` | `Option<serde_json::Value>` | optional |  |

## `set_system_age`

"Make this system this old, today" (top-level design 12.2 and 17.1): the campaign's now stays put and this system's star is made `age_myr` old at it (older or younger), by an authored `system.age_shift_myr`. The kernel then works back one plausible birthplace and path for the star in the galaxy (a `system.origin` event, evidence resolved), unless the GM has pinned one (`origin.pinned`). `composition`: `follow` (default: its [Fe/H] becomes the gas of that birthplace, written as `star.metallicity_z`; the planets are not re-derived yet) or `keep` (birthplaces weighed by it, marked unusual when no birthplace of that age explains it). IMPOSSIBLE (allowed, stamped with why) only when no origin fits. GM machine only.

- medium, writes (shared); touches system, record, GM only
- Answers: `system_age_set`
- Edge: GM machine only; the campaign's galaxy grown once (about a second native) and a few hundred ring reads

| argument | type | | what |
|---|---|---|---|
| `system` | `String` | required |  |
| `age_myr` | `f64` | required |  |
| `composition` | `Option<String>` | optional |  |

## `commit_look_ahead`

Commit a look-ahead branch (top-level design 12.2). `accept` names what accepting means, at star age `move_now_myr` (default the look-ahead's target): - `campaign_now`: "make this the campaign's now". The one campaign clock moves on by the years between, so every system is that much older; the branch is kept as this system's future. - `system_age`: "make this system this old, today". The clock stays; this star's birth moves earlier instead (the look-ahead is run again from the earlier birth, so its events fall before today), with a reconstructed origin as `set_system_age`. The default when only `move_now_myr` is given.

With neither, the branch is kept as history and nothing moves. (T2's per-system `system.now_year` is no longer written.)

- trivial, writes (shared); touches system, record, branches, GM only
- Answers: `committed`
- Edge: GM machine only; with accept system_age, the look-ahead again plus set_system_age

| argument | type | | what |
|---|---|---|---|
| `branch` | `String` | required |  |
| `accept` | `Option<String>` | optional |  |
| `composition` | `Option<String>` | optional | For `system_age`: `follow` (default) or `keep`, as `set_system_age`. |
| `move_now_myr` | `Option<f64>` | optional |  |
| `write_back` | `Option<bool>` | optional | Also write the aged state as facts under the usual field names (`orbit.semi_major_axis`, `orbit.eccentricity`, `orbit.inclination`, `body.engulfed`, the star's `body.mass`, `body.radius`, `star.effective_temperature`, `star.luminosity`, `star.phase`; SI), dated at the snapshot at or before `move_now_myr`, else the last. |

## `import_v3`

Import an SSE 3 save (the text of its `starmap.json` or `system.json`): the imported universe's facts and the difference report. With `reconstruct` (candidate histories to search, F9), each known system also gains a formation history solved around its planets, labelled reconstructed. Nothing is recorded in an open universe.

- light, reads
- Answers: `v3_imported`
- Edge: linear in the save; with reconstruct, heavy (a formation run per candidate history per system)

| argument | type | | what |
|---|---|---|---|
| `save` | `String` | required |  |
| `universe_id` | `Option<String>` | optional |  |
| `reconstruct` | `Option<u32>` | optional |  |

## `run_formation`

Generate one system through the single formation pipeline (F0 to F6, heat, F9 pins) and give every world its surface envelope (S0). The galaxy inheritance is either a cosmos `birth` (G0, read at `now_gyr`) or a patch `envelope`; neither means the stand-in solar neighbourhood. Nothing is recorded in an open universe.

- medium, writes (shared) when `from_star` is given; otherwise reads; touches system, sky, record
- Answers: `formation_ran`
- Edge: one formation pipeline run; with pins, one per candidate history

| argument | type | | what |
|---|---|---|---|
| `seed` | `String` | required |  |
| `system` | `Option<String>` | optional | Address of the system; default `u:generated/sys:0`. |
| `block` | `Option<String>` | optional | `modern` (default), `classic` or `classic-corrected`. |
| `birth` | `Option<serde_json::Value>` | optional |  |
| `now_gyr` | `Option<f64>` | optional |  |
| `envelope` | `Option<serde_json::Value>` | optional |  |
| `inherit_pins` | `Option<serde_json::Value>` | optional |  |
| `star_pins` | `Option<serde_json::Value>` | optional |  |
| `pins` | `Option<serde_json::Value>` | optional | F9 `Pins`: worlds to honour, candidate histories to search. |
| `from_star` | `Option<String>` | optional | A drawn star of the campaign's galaxy (its system address, as `star_cell` lists it) to grow this system from: the kernel promotes it if it is not yet, the system's address becomes the star's, and the formation inherits the star's birth (`Stars::birth`: population, mass, age, metals) with `now_gyr` the galaxy's now plus campaign time elapsed, unless given. Not with `birth` or `envelope`. |

## `read_world_stack`

A body's world stack (`sse.world-stack/1`: shells, regions, features) with its depth ladder and physics notes, built from the body's own results for any world on the chart; a given `stack` is checked instead.

- light, reads
- Answers: `world_stack_read`
- Edge: one world's stack from its conditions, climate and core history, then validation, the depth ladder and a few atom evaluations

| argument | type | | what |
|---|---|---|---|
| `body` | `Option<String>` | optional |  |
| `stack` | `Option<serde_json::Value>` | optional |  |

## `weather`

Weather from the rule-based weather block (weather track): `want` is `climate`, `systems`, `field` (a cube-sphere `tile` [face, level, x, y], `n` × `n` cells), `report`, `glint` (the sun's glint off the seas: slope variance and reflectance, EC2), `column` (descent hazards) or `sound`, at `day` (days since the campaign epoch) and `lat`/`lon` where a place is needed. The world is a weather fixture by `world` label, given `conditions`, or a `body` of an adopted `system` (read at `at_s`, like `survey_surface`), whose conditions are built by the same function the surface's wear and cover use (W7a, one climate); `pins` are recorded or GM-authored systems to honour.

- light, reads
- Answers: `weather_read`
- Edge: rules and keyed draws only: a 16 x 16 field tile or a report is milliseconds on any device

| argument | type | | what |
|---|---|---|---|
| `want` | `String` | required |  |
| `world` | `Option<String>` | optional |  |
| `system` | `Option<String>` | optional |  |
| `body` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |
| `conditions` | `Option<serde_json::Value>` | optional |  |
| `day` | `Option<f64>` | optional |  |
| `tile` | `Option<[u32;4]>` | optional |  |
| `n` | `Option<u32>` | optional |  |
| `lat` | `Option<f64>` | optional |  |
| `lon` | `Option<f64>` | optional |  |
| `half_km` | `Option<f64>` | optional | `want: "patch"`: half the patch's width, km, round `lat`, `lon`. |
| `span_days` | `Option<f64>` | optional | `want: "flow"`: the span of days from `day` the table covers (0 to 60). |
| `pins` | `Option<Vec<serde_json::Value>>` | optional |  |
| `sources` | `Option<serde_json::Value>` | optional | Smoke, ash and smog sources (volcanoes, eruptions, impacts, fires, industry), `sse_weather::aerosols::Sources`. |
| `block` | `Option<serde_json::Value>` | optional | Which weather block, `{id, version, level}`; default the rule block. |
| `colour` | `Option<bool>` | optional | `want: "field"` or `"patch"` on a giant: each cell also carries `seen_rgb`, its colour seen from above (linear sRGB as a reflectance, 0 to 1), worked out layer by layer from the gas mix, the decks and the hazes (picture quality P2). |
| `light_t_k` | `Option<f64>` | optional | The light's black-body temperature for `colour`, K; default the Sun's. |

## `read_light`

Light from bodies (O2): each body's spectrum (own glow, reflected light, auroral radio, discs, coronae, radiators, transmitters, lamps) and its power in every band, from conditions (`sse_light::emit::Conditions`, keyed on conditions, never on kind). `fixture: "solar-system"` serves the Solar System; given `bodies` are described instead.

- light, reads
- Answers: `light_read`
- Edge: per body: one small flow run and about 2,000 Planck evaluations

| argument | type | | what |
|---|---|---|---|
| `fixture` | `Option<String>` | optional |  |
| `bodies` | `Option<Vec<serde_json::Value>>` | optional |  |

## `bake`

ER11a: bake a table for the renderer (`sse.table/1`, edits-reach design section 11) from the physics in force: `table` is its id (`"sse.light.disc"`), `subject` what it is baked for, and `tier` the renderer's quality tier, which picks its size. Kept by id, subject, size and physics hash. An unknown id lists the known ones. With `values: false` the numbers are left out (the hash still names them).

- light, reads
- Answers: `baked`
- Edge: per table: one block evaluation per node (about 34,000 at the medium size), kept by subject, size and physics hash

| argument | type | | what |
|---|---|---|---|
| `table` | `String` | required |  |
| `subject` | `Option<serde_json::Value>` | optional |  |
| `tier` | `Option<String>` | optional |  |
| `values` | `Option<bool>` | optional |  |

## `read_light_paths`

Light near a mass (XO2, XO3; exotic objects design 3.5): for each body and its far viewer, which bender applies, the sizes from the gravity blocks, the bend table's hash and layout, the feed (what falls onto it, through which flow, where its disc ends), the disc traced point by point as that viewer sees it, its light by band, and the viewer's clock rate and tide. Each of `bodies` is `sse_light::paths::PathsAsk`; `fixture: "black-holes"` reads design 3.4's three (a 10 Sun hole fed by a companion, a quasar, a starved galactic centre). `table: true` adds the bend table itself (fetch it once, keyed by its hash).

- light, reads
- Answers: `light_paths_read`
- Edge: per body: about 100,000 rays, each a bend-table read and one formula block, then band integrals; the bend table is worked out once per process

| argument | type | | what |
|---|---|---|---|
| `fixture` | `Option<String>` | optional |  |
| `bodies` | `Option<Vec<serde_json::Value>>` | optional |  |
| `table` | `Option<bool>` | optional |  |

## `detect`

Sensing (O9): for each target (light given as `conditions` or a ready `light`, distance, dust as A_V, bright neighbours with their sky separation) and each sensor (band, aperture, noise, stare, threshold), whether it is detected, S/N, the stare needed and the range at which it would be. With `radar`, how far a radar sees by its echo against how far its pulse is heard.

- light, reads
- Answers: `detected`
- Edge: per target and sensor: two band integrals and closed-form noise

| argument | type | | what |
|---|---|---|---|
| `targets` | `Vec<serde_json::Value>` | required |  |
| `sensors` | `Vec<serde_json::Value>` | required |  |
| `radar` | `Option<serde_json::Value>` | optional |  |
| `range_bands` | `Option<Vec<serde_json::Value>>` | optional | The setting's range bands (a measure, RK11): each detection's distance and range are labelled with them. |

## `read_air_optics`

Air optics (light track, for the renderer's sky): for each air (gas fractions by number, surface pressure, temperature, gravity), Rayleigh cross-section, scattering per metre and optical depth at `wavelengths_m` (default 680, 550 and 440 nm) and across the visible slices, with scale height and surface density.

- trivial, reads
- Answers: `air_optics_read`
- Edge: per air and wavelength: a few closed-form blocks

| argument | type | | what |
|---|---|---|---|
| `airs` | `Vec<serde_json::Value>` | required |  |
| `wavelengths_m` | `Option<Vec<f64>>` | optional |  |

## `light_through_gas`

Light through gas (ND2): each passage is a light (`light`, a light description, or `t_k`, a black body) and the gas it crosses (`layers` of temperature, depth and number density per sheet gas, and a `path_factor`: 1 for a glow seen straight on, 2 for light down to a cloud deck and back). Each gas's absorption (measured bands, pressure-widened lines, colliding pairs) comes from its row on the data sheet. Returns the light that comes out at `wavelengths_m` (default: the eye's), what each feature did, and the colour to the eye before and after.

- light, reads
- Answers: `gas_passed`
- Edge: per passage: a few formula blocks per wavelength per absorption feature, at the eye's 81 wavelengths and any asked for

| argument | type | | what |
|---|---|---|---|
| `passages` | `Vec<serde_json::Value>` | required |  |

## `read_bows`

Rainbows and halos (VP-L4): each of `items` is `{id, n | substance (+ wavelength_m), kind}` with `kind` "drop" (rain of a liquid of refractive index `n`: its bows) or "crystal" (ice-like crystals: their 22° and 46° style halos).

- trivial, reads
- Answers: `bows_read`
- Edge: per item: one or two formula blocks

| argument | type | | what |
|---|---|---|---|
| `items` | `Vec<serde_json::Value>` | required |  |

## `age_pair`

A pair of stars aged together (BX1): `node` is a star `{node: "star", address, mass_msun}` or a pair `{node: "pair", a, b, separation_au, eccentricity}` of nodes; the answer is its dated line from birth to `to_myr` (each star's phase, mass, radius and lobe fill; the orbit; the transfer; common envelopes, mergers, strippings, supernovae; what each planet in `planets` `{address, host, semi_major_axis_au}` ends up doing).

- light, reads
- Answers: `pair_aged`
- Edge: per pair: up to a few thousand steps of both life lines, a few formula blocks each

| argument | type | | what |
|---|---|---|---|
| `node` | `serde_json::Value` | required |  |
| `to_myr` | `f64` | required |  |
| `z` | `Option<f64>` | optional |  |
| `planets` | `Option<Vec<serde_json::Value>>` | optional |  |
| `seed` | `Option<String>` | optional | BX2: keys where on the orbit a death falls and its kick ("sse4" if left out). |

## `read_novae`

BX4: the novae of a pair between two of its ages (Myr since its birth): `node`, `z` and `seed` as for `age_pair`, aged to `to_myr`; the answer is every span of novae with its recurrence and peak (absolute magnitude, light, days to fade three magnitudes), the first `limit` novae dated (100 if left out) and how many go off in all.

- light, reads
- Answers: `novae_read`
- Edge: per pair: its line aged as age_pair, then one pass over its rows

| argument | type | | what |
|---|---|---|---|
| `node` | `serde_json::Value` | required |  |
| `from_myr` | `f64` | required |  |
| `to_myr` | `f64` | required |  |
| `z` | `Option<f64>` | optional |  |
| `seed` | `Option<String>` | optional |  |
| `limit` | `Option<u32>` | optional |  |

## `pair_flow`

BX5: the flow between the stars of a pair at one of its ages (Myr since its birth): `node`, `z` and `seed` as for `age_pair`. For each pair in the tree, its lobe fills and inner Lagrange point; where one star is passing gas, the stream's path from L1, where it would settle into a ring, the disc (or the fed star's surface) it strikes, the hot spot there, and what the fed star does with the gas (BX4).

- light, reads
- Answers: `pair_flowed`
- Edge: per pair: its line aged as age_pair, then a few thousand steps of one stream and the feed's blocks

| argument | type | | what |
|---|---|---|---|
| `node` | `serde_json::Value` | required |  |
| `age_myr` | `f64` | required |  |
| `z` | `Option<f64>` | optional |  |
| `seed` | `Option<String>` | optional |  |

## `read_white_dwarf`

B3a: a white dwarf's surface at its ages (Myr from the star's birth): the star's birth `mass_msun`, `z` (the kernel's default when left out), its `address` (its draws are keyed by it) and an optional `belt` `{mass_me, onset_myr?}` scattered onto it. The answer is `sse_time::white_dwarf::WhiteDwarfRead`: its hydrogen layer and lineage, then per age the gas on top, the traces (rubble, dredged carbon, mixed hydrogen), the pressure and density where the light leaves and the class read off those facts.

- light, reads
- Answers: `white_dwarf_read`
- Edge: per star: its life line, then a few formula blocks per age asked (64 at most)

| argument | type | | what |
|---|---|---|---|
| `mass_msun` | `f64` | required |  |
| `z` | `Option<f64>` | optional |  |
| `ages_myr` | `Vec<f64>` | required |  |
| `address` | `String` | required |  |
| `belt` | `Option<serde_json::Value>` | optional |  |
| `seed` | `Option<String>` | optional |  |

## `read_neutron_star`

B3c: a neutron star's spin and field at its ages (Myr from the star's birth): the star's birth `mass_msun`, `z`, its `address` (its birth spin and field are drawn keyed by it) and `seed`. The answer is `sse_time::neutron_star::NeutronStarRead`: radius, moment of inertia, birth period and field, then per age P, Pdot, spin-down power, characteristic age, light cylinder and whether it is still a radio pulsar. With `glitches {from_myr, years}` (at most 1000 years) it also lists the glitches in that window, each a dated jump in spin; with `bursts {from_myr, years, min_energy_j}` (at most 1000 years) the bursts and giant flares its decaying field gives out.

- light, reads
- Answers: `neutron_star_read`
- Edge: per star: its life line, then three formula blocks per age asked (64 at most)

| argument | type | | what |
|---|---|---|---|
| `mass_msun` | `f64` | required |  |
| `z` | `Option<f64>` | optional |  |
| `ages_myr` | `Vec<f64>` | required |  |
| `address` | `String` | required |  |
| `glitches` | `Option<serde_json::Value>` | optional |  |
| `bursts` | `Option<serde_json::Value>` | optional |  |
| `seed` | `Option<String>` | optional |  |

## `read_scattering`

Phase tables per kind of particle (K-e): each of `items` is `sse_light::scatter::Particle` `{id, radius_m, wavelength_m, n and k | substance (+ phase), medium_n?, spread?, angles_deg?}`, worked by Mie theory.

- light, reads
- Answers: `scattering_read`
- Edge: per item: the Mie series, about x + 4x^(1/3) terms for each angle and each of up to nine sizes

| argument | type | | what |
|---|---|---|---|
| `items` | `Vec<serde_json::Value>` | required |  |

## `read_shadow_light`

The colour of light inside a world's shadow (VP-L3): each of `items` is `sse_light::shadow::ShadowAsk` `{id, air {address, gases [{gas, fraction}], surface_pressure_pa, surface_temperature_k, gravity_m_s2}, radius_m, distance_m, star {teff_k, radius_m, distance_m}}`: starlight bent through the limb into the shadow.

- light, reads
- Answers: `shadow_light_read`
- Edge: per item: up to 128 grazing heights, each a gas passage on the eye's wavelengths

| argument | type | | what |
|---|---|---|---|
| `items` | `Vec<serde_json::Value>` | required |  |

## `formation_record`

How a system in the open universe was made (the Formation screen, F10): a grown system's formation request, re-run through the same pure pipeline as `run_formation`. Read-only; an imported or authored system answers with no record and why.

- medium, reads
- Answers: `formation_record`
- Edge: one formation pipeline run for a grown system (as run_formation); none for an imported or authored one

| argument | type | | what |
|---|---|---|---|
| `system` | `String` | required |  |

## `describe_star`

One star from the life line formation draws (K18, editing design section 9): `mass_msun` (0.0124 to 100), `age_yr` from birth and optional `feh` ([Fe/H], default 0). Read-only, no system, no events.

- trivial, reads
- Answers: `star_described`
- Edge: one star's life line: closed-form fits

| argument | type | | what |
|---|---|---|---|
| `mass_msun` | `f64` | required |  |
| `age_yr` | `f64` | required |  |
| `feh` | `Option<f64>` | optional |  |

## `star_zones`

The lines round one star (world histories design 2E, the system edit screen's strip): where its present light gives each of formation's condensation temperatures (rock, soot, water, CO2, CO), and the liquid-water zone's two edges. `luminosity_w` and `teff_k` are the star's now. Read-only, no system, no events. `offered` is a `water_zone` block the caller offers for a stack that has none (the shell offers the base climate pack's, as it offers the base atlas and names); a stacked pack's block always wins over it.

- trivial, reads
- Answers: `zones_read`
- Edge: seven distances, each a fixed bisection through two formula blocks and the light door

| argument | type | | what |
|---|---|---|---|
| `luminosity_w` | `f64` | required |  |
| `teff_k` | `f64` | required |  |
| `offered` | `Option<serde_json::Value>` | optional |  |

## `fog_of_war`

Fog of war from sensors (RK14, Atomic Rockets plan section 17), the sums: each seat gives `seat`, its instruments (`sensors`, or `fit` `{tech, hull_length_m}` for the free default set), optionally `own` (its craft, for the "noticed out to here" ring) and `contacts` (`sse_sense::fog::Contact`: a craft read from its power flow, its distance, and when it was last seen). Each contact comes back `ink`, `dotted` or `unseen`; writing the marks as `observe.grant` events is the caller's.

- light, reads
- Answers: `fog_read`
- Edge: per seat, contact and instrument: one light description and one detection

| argument | type | | what |
|---|---|---|---|
| `seats` | `Vec<serde_json::Value>` | required |  |

## `read_limb`

The limb law (ND2 part 2b): how each disc's brightness and colour change from centre (`mu` 1) to edge (`mu` 0). A glowing disc gives `teff_k` (Eddington-Barbier in a grey atmosphere: the layer seen, its temperature, brightness per wavelength against the centre and the colour to the eye); a lit disc gives `minnaert_k` (one, or one per wavelength) and `mu0`, the sunlight's cosine.

- trivial, reads
- Answers: `limb_read`
- Edge: per disc and point: one formula block and a Planck sum at the eye's 81 wavelengths

| argument | type | | what |
|---|---|---|---|
| `discs` | `Vec<serde_json::Value>` | required |  |

## `effect_at_range`

Effect at range (RK12, Atomic Rockets plan section 13): each of `asks` is `sse_sense::reach::Ask`, a weapon (beam, burst or projectile), a target (its skin as a sheet material or a typed figure, its size and how hard it can dodge) and a distance. Returns what arrives, what the skin can take, the reading (in range, marginal, out of range), the chance of a hit from light lag, the distances where the reading changes for a ring, and a beam's load on the power ledger. Nothing is fired.

- light, reads
- Answers: `effects_at_range`
- Edge: per ask: a few formula blocks, and four bisections of about eighty steps for the rings

| argument | type | | what |
|---|---|---|---|
| `asks` | `Vec<serde_json::Value>` | required |  |

## `hazard_map`

The Hazard map's reading (exotic objects design 3.8, XO18): how close a ship can go round a dangerous body, along a stated line ("equator", the magnetic equator's plane, or "poles"). Rows in three tones (heat, trapped belts, air, climbing out), safe bands, the Park and Dive marks with the hazard that set each, the totals for a pass, the belts' dose beside each moon, fixed marks. Each of `asks` is `sse_hazard::Ask` (body, its belts from `read_field`, ship, line); or `fixture: "solar-system"` with `body` ("jupiter" or "sol/jupiter") reads a measured Solar System body. With no ship, the stated stock ship stands in.

- light, reads
- Answers: `hazard_maps`
- Edge: per ask: a 400-point line of a few blocks each, and up to 400 passes of 2000 steps for the Dive

| argument | type | | what |
|---|---|---|---|
| `asks` | `Vec<serde_json::Value>` | optional |  |
| `fixture` | `Option<String>` | optional |  |
| `body` | `Option<String>` | optional |  |
| `ship` | `Option<serde_json::Value>` | optional |  |
| `line` | `Option<String>` | optional |  |

## `read_spectrum`

Spectrum as it reaches an observer (O12): each target is one or more components (`conditions` as for `read_light`, or a ready `light` description), each with a line-of-sight speed; the observer gives the wavelength ranges its instruments cover (none: everything) and a resolving power. Returns flux samples with coverage, band fluxes, emission and absorption lines where they arrive, and readings (temperature from the peak, speeds, doubled lines) with Why.

- light, reads
- Answers: `spectrum_read`
- Edge: per target: the grid, band integrals and a 400-point peak scan per covered range

| argument | type | | what |
|---|---|---|---|
| `targets` | `Vec<serde_json::Value>` | required |  |
| `observer` | `Option<serde_json::Value>` | optional |  |

## `read_activity`

Stellar activity (O10): for each star (conditions: mass, radius, power, temperature, age, and spin or a close companion's orbit), its activity level, cycle, spots and coronal X-rays, the state at `at_s` (default: the star's age), and, with `window`, its flares and mass ejections as keyed events, each ejection hitting or missing the star's `targets` by geometry. With `prominences` ({from_s, to_s}), each star's field and corona and the prominences alive in that window (SG6): cool gas held in its loops, or slung round a fast spinner.

- light, reads
- Answers: `activity_read`
- Edge: per star: a few block evaluations; flares are one draw per time bin per energy decade, capped at 2000 listed

| argument | type | | what |
|---|---|---|---|
| `stars` | `Vec<serde_json::Value>` | required |  |
| `seed` | `Option<String>` | optional |  |
| `at_s` | `Option<sse_core::time::Seconds>` | optional | A date in seconds: a whole number is read exactly (TP1). |
| `window` | `Option<serde_json::Value>` | optional |  |
| `prominences` | `Option<serde_json::Value>` | optional |  |

## `read_light_curve`

A star's light now and its light curve (XO19, exotic objects design 15.2 to 15.5): for each of `stars` (`read_activity`'s star conditions plus `metallicity_z`, the Sun's when left out), whether a heat valve works in it (helium, iron or the slow iron valve, read off its temperature, light and metals), the modes it rings in with periods from its own mean density, their swing and shape, the star at `at_s` (default its age), its light now with every modulator, and with `from_s`, `to_s` and `samples` that many samples between. Each mode's phase at a date t is the fraction part of t / period + phase_offset (0 at its greatest heat); `light_curve` carries the first mode's period, swing and a date of phase 0 for readers that only draw.

- light, reads
- Answers: `light_curve_read`
- Edge: per star: about 700 formula block runs and 128 visible-band integrals to settle each mode, then one block run per mode and one band integral per sample (at most 4096)

| argument | type | | what |
|---|---|---|---|
| `stars` | `Vec<serde_json::Value>` | required |  |
| `seed` | `Option<String>` | optional |  |
| `at_s` | `Option<sse_core::time::Seconds>` | optional | A date in seconds: a whole number is read exactly (TP1). |
| `from_s` | `Option<sse_core::time::Seconds>` | optional |  |
| `to_s` | `Option<sse_core::time::Seconds>` | optional |  |
| `samples` | `Option<usize>` | optional |  |

## `read_field`

What stops the wind at each body (MF6 part 1): for each of `bodies` (radius, dipole moment, air, the star's wind there, the host for a moon, conducting layers), the obstacle (own field, air or bare surface), the bubble's flaring, whether a moon sits inside, outside or crosses its host's bubble, and each layer's induced field. Conditions are handed in until MF2 publishes each world's field as facts, when `system` and `body` addressing joins. `fixture: "solar-system"` reads the Solar System's six magnetised planets as measured (`packs/base-sol`, `tests/fixtures/magnetic/measured-fields.json`, `crates/sse-field/data/sol-field.json`) and adds each one's `name` and `field` (reference radius, Gauss coefficients g10, g11, h11 in T, tilt, offset, polarity, grade and sources).

- trivial, reads
- Answers: `field_read`
- Edge: per body: a few closed-form blocks

| argument | type | | what |
|---|---|---|---|
| `bodies` | `Vec<serde_json::Value>` | optional |  |
| `fixture` | `Option<String>` | optional |  |
| `system` | `Option<String>` | optional | An adopted system: every planet read from its facts, each with a `glance` (what holds off the wind, bubble size, shielded or not, the ground's dose as a share of open space, belt extent, and whether the field is measured, computed, none or unresolved). |
| `at_s` | `Option<i64>` | optional |  |

## `read_composition`

A body's elements (MP6): every element's kilograms, worked out on a click from the body's materials and the sheet (each element rides in the material it condenses with). `level` "orbit" (default) gives totals; "survey" also says where each is (core, mantle, crust, sea, air), with the same totals. `body` picks one world of `system`; left out, every world. No surface stage runs.

- trivial, reads
- Answers: `composition_read`
- Edge: per body: a few hundred multiplications over the sheet's elements

| argument | type | | what |
|---|---|---|---|
| `system` | `String` | required |  |
| `body` | `Option<String>` | optional |  |
| `level` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |

## `small_body`

SB2: one member of a system's belt, ring or cloud resolved into a definite body (makeup, type, rubble pile or monolith, single, contact or separated pair, spin, figure, weathering, history, and facts for the resource books). Give `member` (`<cloud>/obj:<k>`), or `cloud` and `rank`; give neither for the bodies formation made before anyone looked (a shattered world's bared core). Nothing is stored.

- trivial, reads
- Answers: `small_body_is`
- Edge: one member: a few dozen draws and closed-form relations (the system's formation run is made once if missing)

| argument | type | | what |
|---|---|---|---|
| `system` | `String` | required |  |
| `member` | `Option<String>` | optional |  |
| `cloud` | `Option<String>` | optional |  |
| `rank` | `Option<u64>` | optional |  |
| `r_au` | `Option<f64>` | optional | SB4: distance from the star for an icy body's activity, AU (perihelion when left out). |

## `ring_structure`

VP-R3: one ring, whole (sse-small ring.rs): its zones, the marks its moons leave (edges, gaps, density-wave trains), optical depth across it and its grains' colour from what they are made of. Give `ask` (sse-small `RingAsk` {key, variant, host {mass_kg, radius_m, j2?, flattening?, rotation_period_s?}, sculptors [{id, name, a_m, mass_kg}], ring {inner_m, outer_m, mass_kg?, makeup?, grain_radius_m?, contaminant?, zones [{name?, inner_m, outer_m, tau?, tau_range?, albedo?, share?, makeup?, contaminant?, contaminant_grain_m?, source?}]}, samples?, window?}); or `system` and `cloud` for a ring formation made (the kernel builds the ask from the run). `variant` 0 is the generator's pick; others are other plausible rings from the same inputs. Nothing is stored.

- trivial, reads
- Answers: `ring_structure_is`
- Edge: one ring: a few hundred resonance solves and four samples per profile pixel (4,096 by default)

| argument | type | | what |
|---|---|---|---|
| `system` | `Option<String>` | optional |  |
| `cloud` | `Option<String>` | optional |  |
| `ask` | `Option<serde_json::Value>` | optional |  |
| `variant` | `Option<u64>` | optional |  |
| `samples` | `Option<u32>` | optional |  |
| `window` | `Option<[f64;2]>` | optional |  |

## `make_small_body`

SB2: a small body a GM adds by hand (the Add list), made of the system's own nearest cloud: `kind` asteroid, comet-nucleus, contact-binary or binary-pair, a `diameter_km` or `mass_kg`, at `a_au` (optional eccentricity `e`), living at `address`.

- trivial, reads
- Answers: `small_body_is`
- Edge: one body: the same as small_body on a one-member field

| argument | type | | what |
|---|---|---|---|
| `system` | `String` | required |  |
| `address` | `String` | required |  |
| `kind` | `String` | required |  |
| `diameter_km` | `Option<f64>` | optional |  |
| `mass_kg` | `Option<f64>` | optional |  |
| `a_au` | `f64` | required |  |
| `e` | `Option<f64>` | optional |  |
| `pair` | `Option<String>` | optional | RW16a, the small-body designer's pins (each optional; left out, the field decides): `pair` single, contact or separated; `makeup` mass shares of metal, rock, carbon and ice; `structure` rubble-pile, monolith or relaxed; one turn in `spin_hours`; `battered` 0 to 1 within its structure's relief range; a pair's `size_ratio`. A pin is never refused: the answer's `takes` says what an implausible one would need. In a system with no formation record the body is made of a designed field. |
| `makeup` | `Option<Vec<f64>>` | optional |  |
| `structure` | `Option<String>` | optional |  |
| `spin_hours` | `Option<f64>` | optional |  |
| `battered` | `Option<f64>` | optional |  |
| `size_ratio` | `Option<f64>` | optional |  |

## `small_shape`

RW16a: the shape of any body below the size at which it pulls itself round (a small moon, an imported or catalogued asteroid), from its address, so it is the same lump on every device and in every view. Give what is known: `diameter_km`, `mass_kg` (with both, the makeup follows the bulk density), an `ice` share, `spin_hours`, `a_au`. The answer is the body as `make_small_body` makes it (single, never a pair) with `round` and `round_km`. Needs no formation record.

- trivial, reads
- Answers: `small_body_is`
- Edge: one body: the same as make_small_body, no formation run needed

| argument | type | | what |
|---|---|---|---|
| `system` | `String` | required |  |
| `address` | `String` | required |  |
| `diameter_km` | `Option<f64>` | optional |  |
| `mass_kg` | `Option<f64>` | optional |  |
| `ice` | `Option<f64>` | optional |  |
| `spin_hours` | `Option<f64>` | optional |  |
| `a_au` | `Option<f64>` | optional |  |

## `read_inventory`

Natural resource inventory (TG11, MP8b): for each world of `system` (or `body`), the kilograms of each resource kind in `kinds` (pack kinds from `provides.other.resources`, or any element id or `h2o` straight from the sheet; left out, every pack kind) within the kind's reach (crust, sea, air, surface or whole), read off `read_composition` at Survey. No dice; no surface stage runs.

- trivial, reads
- Answers: `inventory_read`
- Edge: per body: read_composition at Survey, then one sum per kind

| argument | type | | what |
|---|---|---|---|
| `system` | `String` | required |  |
| `body` | `Option<String>` | optional |  |
| `kinds` | `Option<Vec<String>>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |

## `read_photometry`

Magnitudes in photometric bands (night sky Y2, light side): for each of `stars` (a photosphere: `temperature_k` with `radius_m` or `luminosity_w`, and a sight line: `distance_m`, dust `a_v` and `r_v`), AB and Vega magnitudes per band, the dust's dimming per band, and colours with their dust excess. `bands` picks bands by id (U, B, V, R, I, J, H, Ks); empty means all. The sky draw uses the same path.

- trivial, reads
- Answers: `photometry_read`
- Edge: per star: one Planck evaluation and one extinction block per band

| argument | type | | what |
|---|---|---|---|
| `stars` | `Vec<serde_json::Value>` | required |  |
| `bands` | `Option<Vec<String>>` | optional |  |

## `survey_planets`

Planet finding from afar (O13): one star, its planets, an observer (direction and distance), an instrument and a watch time. Returns what each method (transit, wobble, position wobble, direct imaging, timing) finds, with what players would measure and why. Mass from a wobble is the minimum mass, as in reality. GM-side: the planets are the truth the survey is run against.

- light, reads
- Answers: `planets_surveyed`
- Edge: per planet and method: closed-form signal and noise, no integration

| argument | type | | what |
|---|---|---|---|
| `survey` | `serde_json::Value` | required |  |

## `read_nebulae`

Nebulae at a date (O3): planetary nebulae from stars' deaths (or given inputs), supernova remnants and star-forming glows, each a descriptor (shells, lobes, surroundings, lighting stars, light, decoration seed). Nebulae not yet born or already faded are listed in `absent`.

- light, reads
- Answers: `nebulae_read`
- Edge: per nebula: a few block evaluations; a remnant's fading date is a 200-step bisection

| argument | type | | what |
|---|---|---|---|
| `at_s` | `f64` | required |  |
| `seed` | `Option<String>` | optional |  |
| `deaths` | `Option<Vec<serde_json::Value>>` | optional |  |
| `planetary` | `Option<Vec<serde_json::Value>>` | optional |  |
| `remnants` | `Option<Vec<serde_json::Value>>` | optional |  |
| `glows` | `Option<Vec<serde_json::Value>>` | optional |  |
| `giants` | `Option<Vec<serde_json::Value>>` | optional | Cool giants losing mass (`sse_nebula::outflow::GiantInput`): their dusty shells (O3b). |
| `young` | `Option<Vec<serde_json::Value>>` | optional | Young stars still accreting (`sse_nebula::outflow::YoungStarInput`): their jets (O3b). |

## `adopt`

Bring a system into the open universe as facts: an SSE 3 save (`import_v3`, its text) or a formation run (`formation`, the same fields as `run_formation`; its `system` must be in the universe). The kernel runs the import or the pipeline itself, so the facts are the ones those ops return. One event per evidence class (an import mixes authored, catalogued and authored-impossible facts); the first carries the report (import) or the request and run summary (formation) and the others cite it. Dated `occurred_at_s` (default the universe origin).

- medium, writes (shared); touches system, sky, record, GM only
- Answers: `adopted`
- Edge: GM machine only; an import or one formation run, then one event per evidence class

| argument | type | | what |
|---|---|---|---|
| `import_v3` | `Option<String>` | optional |  |
| `formation` | `Option<FormationRequest>` | optional |  |
| `occurred_at_s` | `Option<i64>` | optional |  |

## `resolved_system`

One system as resolved now (or at `at_s`): its facts, a `SystemSpec` for `look_ahead`, an S0 surface envelope per world, and any S1 tiles asked for (GM machine: down to the fact floor). Formation-adopted systems use their run; imported or authored ones build the worlds from facts.

- medium, reads
- Answers: `system_resolved`
- Edge: a formation re-run for formation-adopted systems (cached), plus about 0.1 s per 256-sample tile; at most 24 tiles

| argument | type | | what |
|---|---|---|---|
| `system` | `String` | required |  |
| `at_s` | `Option<i64>` | optional |  |
| `tiles` | `Option<Vec<TileRequest>>` | optional |  |
| `branch` | `Option<String>` | optional | A what-if branch (from `branch`) to resolve instead of the main line: the line it was cut from plus its own edits. Nothing is committed (editing design ED1: the exact answer on a pause). |
| `tiles_only` | `Option<bool>` | optional | PQ0: answer with the tiles (and refusals) alone: no facts, evidence or surface records, and only the asked worlds' envelopes built. The tiles are the same as in the full answer. |
| `packed` | `Option<bool>` | optional | KR5 (the kernel side of WP5): each tile's channels as packed numbers instead of JSON arrays. The tile then carries no channel arrays and a `packed` object instead: per channel, base64 of its values little-endian at its width (`elevation_dm` and `surface_age_myr` 4-byte signed and unsigned, `colour` 4-byte unsigned, `slope_ddeg` and `albedo` 2-byte unsigned, the rest one byte). The same numbers, about a fifth of the text, and no JSON arrays to parse. |
| `core_steps` | `Option<bool>` | optional | Each surface record's core history step by step (`core.steps`), left out unless this is true: it was 93% of a system's answer and the Energy flow card reads it from `survey_surface` instead. |
| `picture_keys` | `Option<bool>` | optional | KR2c: each surface record carries `kept.picture`, the key of what the world's picture is drawn from (its Orbit atlas's store key, its surface record, its facts and its hosts'). A screen keeps a world's picture until this key moves. Left out unless asked, so a plain read's answer is unchanged. |

## `body_result`

One world's result from a system read, by its key in the surface record (`locked`, `core.dynamo_now`, `t_surface_now_k`): the value `resolved_system` gives there, on the main line or a what-if `branch`, working out only what that key needs (a key its heat history never changes skips the history). Reach it asks one at every try.

- light, reads
- Answers: `body_result`
- Edge: the world's heat history only for a key that reads it; a key outside its envelope reads the whole system

| argument | type | | what |
|---|---|---|---|
| `system` | `String` | required |  |
| `body` | `String` | required |  |
| `key` | `String` | required |  |
| `branch` | `Option<String>` | optional |  |

## `reference_tiles`

A catalogued Solar System body's surface tiles without a campaign: `body` is its base-sol id (`mars`, `moon`, ...). The Solar System is entered from `packs/base-sol` into a private reference universe, never the campaign's, and read as `resolved_system` reads tiles.

- medium, reads
- Answers: `reference_tiles`
- Edge: the reference body resolved once (cached), then about 0.1 s per 256-sample tile

| argument | type | | what |
|---|---|---|---|
| `body` | `String` | required |  |
| `tiles` | `Vec<ReferenceTile>` | required |  |

## `classify_preview`

Preview a class atlas scheme over the open campaign (GM machine): label every body in `scope` (default the whole universe) at `at_s` (default the latest state) with `scheme`, from the atlas of the candidate stack `packs` (bottom to top, as `load_stack`). Nothing is loaded or written: the stack in use is unchanged. Also reports any class example the candidate atlas gets wrong.

- light, reads, GM only
- Answers: `classify_previewed`
- Edge: GM machine only; one atlas load plus one label per body in scope (a campaign of a few systems: milliseconds)

| argument | type | | what |
|---|---|---|---|
| `packs` | `Vec<serde_json::Value>` | required |  |
| `scheme` | `String` | required |  |
| `scope` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |

## `elements_in`

K17 (editing design 10B, F4): orbital elements typed in another convention, converted to the kernel's (the system's own plane, about the host, with the orbit's own epoch). `measured_from` is `system` (the default) or a plane `{pole_lon_rad, pole_lat_rad, zero_lon_rad?}` in the system's frame (Earth's equator in an ecliptic frame: pole at longitude 90°, latitude 90° less the obliquity, zero 0). `centred_on` is `parent` (the default) or `shared`, the pair's shared centre, which needs the masses (read from the record, or `mass_kg`). `true_on_s` is the elements' date, kept as the orbit's epoch. Nothing is written: the reply holds the edits to send (`set_authored_batch`).

- trivial, reads
- Answers: `elements_converted`
- Edge: a few rotations; no resolve

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `semi_major_axis_m` | `f64` | required |  |
| `eccentricity` | `f64` | required |  |
| `inclination_rad` | `f64` | required |  |
| `ascending_node_rad` | `f64` | required |  |
| `argument_of_periapsis_rad` | `f64` | required |  |
| `mean_anomaly_at_epoch_rad` | `Option<f64>` | optional |  |
| `measured_from` | `Option<serde_json::Value>` | optional |  |
| `centred_on` | `Option<String>` | optional |  |
| `host` | `Option<String>` | optional |  |
| `mass_kg` | `Option<f64>` | optional |  |
| `true_on_s` | `Option<i64>` | optional |  |

## `expects`

K2 (editing design 15): "what the science expects" for fields that are set: each field left out on a what-if branch that is thrown away, the system resolved, and the result read where the kernel works it out (`body.radius` from the mass and makeup, `planet.surface_temperature` from the starlight and the air, `body.surface_gravity` from both). A field the kernel does not work out yet answers null, with why.

- light, reads, GM only
- Answers: `expected`
- Edge: GM machine only; per field one branch edit and one system resolve

| argument | type | | what |
|---|---|---|---|
| `system` | `String` | required |  |
| `address` | `String` | required |  |
| `fields` | `Vec<String>` | required |  |
| `at_s` | `Option<i64>` | optional |  |

## `class_sample`

A sample world for each class (the class gallery's pictures, V3 gaps item 35): from the atlas of `packs` (as `classify_preview`), the class's own `in` example that sits most centrally in its bands is hand-set on a new what-if branch, one system per class round a Sun-like star, and resolved. Only the example's inputs are set (mass, radius, makeup, orbit, spin, air); everything else is worked out, and `fit` is the class's fit on the resolved world, so a sample that the physics carries out of its class says so. Nothing on the main line changes: read a sample with `resolved_system {system, branch}`.

- light, writes (local); touches branches, GM only
- Answers: `class_sampled`
- Edge: GM machine only; one atlas load, then per class a few dozen branch edits and one system resolve (a handful of classes: well under a second)

| argument | type | | what |
|---|---|---|---|
| `packs` | `Vec<serde_json::Value>` | required |  |
| `classes` | `Vec<String>` | required |  |

## `lab_giants`

The giant lab (SSE3 parity P4, row A7): giants made from dials alone on a base giant from the weather's worlds (`base`, default Jupiter), each returned as the conditions `weather` takes, so a view draws it through the same door as any giant. A cell is `{label, gases, t_k?, at_bar?, age_myr?, own_heat_w_m2?}`: the mix by volume; a temperature at a depth (default 1 bar), carried to 1 bar along the mix's adiabat, the starlight then what gives it; or an age, the base's own heat scaled by the cooling law from `base_age_myr`. Nothing in the universe moves.

- light, reads
- Answers: `lab_giants`
- Edge: per cell one adiabat, one halving on the energy balance block (80 steps) and one deck layout (a row of six: milliseconds)

| argument | type | | what |
|---|---|---|---|
| `base` | `Option<String>` | optional |  |
| `base_age_myr` | `Option<f64>` | optional |  |
| `cells` | `Vec<serde_json::Value>` | required |  |

## `plan_route`

NAV (T3): candidate courses between two places, or the ways out for a drifting ship (no `to`). The system is a NAV `fixture` (`sol`), an inline `nav` system, or an adopted `system` read at `at_s` (its planets; `ports` names bodies with ports for rescue). `ship` is a template id from the base-nav pack or a ship object; `from` and `to` are a body address or name, or `{r_m, v_m_s}` around the star; `prefer` is `fastest`, `save-fuel` or `balanced`.

- medium, reads
- Answers: `route_planned`
- Edge: about a thousand Lambert solves on the departure and flight-time grid plus torch flights; drift asks plan once per body and port (about 0.1 to 1 s native)

| argument | type | | what |
|---|---|---|---|
| `fixture` | `Option<String>` | optional |  |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `system` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |
| `ports` | `Option<Vec<String>>` | optional |  |
| `ship` | `serde_json::Value` | required |  |
| `from` | `serde_json::Value` | required |  |
| `to` | `Option<serde_json::Value>` | optional |  |
| `depart_s` | `Option<f64>` | optional |  |
| `window_days` | `Option<f64>` | optional |  |
| `prefer` | `Option<String>` | optional |  |
| `rescue` | `Option<serde_json::Value>` | optional |  |
| `aim` | `Option<String>` | optional | The flight computer (TV15): what to do on arrival (`hold`, `dock`, `land`, `fly_past`) and the dials (`push_g`, `fuel_share` of the tank, `risk` safe\|some\|any, `by_s`). Either one adds `computer` to the reply: the named course families, each with its real name, four facts, ends, strip and what it breaks, the recommendation and which wish decided it, and the push slider's marks. |
| `dials` | `Option<serde_json::Value>` | optional |  |

## `ship_at_world`

A ship at each of some worlds (aerobraking and landing on the physics): aerocapture, entry and landing, runway landing, powered landing and take-off, each with its figures, dangers (figure against limit, level, rough chance, what happens if it goes wrong, effects on kept ship state), what would make it safe, and why. Nothing is refused and nothing rolled: the GM judges. The system is a NAV `fixture` (`sol`), an inline `nav` system (bodies may carry `air`), or an adopted `system` read at `at_s`; `ship` is a template id or a ship object (optional `shield`, `aero`, `landing`, `crew`, `structure_g`); `worlds` are body names or addresses; `v_inf_m_s` is the speed arriving from far away (default: a Hohmann transfer from the next body in).

- light, reads
- Answers: `ship_at_world_read`
- Edge: per world closed-form passes and burns, plus one descent at 0.1 s steps where there is ground and air (tens of ms native)

| argument | type | | what |
|---|---|---|---|
| `fixture` | `Option<String>` | optional |  |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `system` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |
| `ship` | `serde_json::Value` | required |  |
| `worlds` | `Vec<String>` | required |  |
| `v_inf_m_s` | `Option<f64>` | optional |  |

## `jump_map`

Where an FTL leg may begin (or end, `end: true`) in a system at `at_s` under a pack's FTL `rule` (example packs 4A: clear of bodies by a multiple of their size, gravity below or above a level, Lagrange points, the star's poles, gates, anywhere): spheres to be clear of, points, gates asked for, gravity levels and the rule in words, for the chart's HUD layer and the voyage finder. Same sources as `ship_at_world`.

- light, reads
- Answers: `jump_mapped`
- Edge: closed form per body: a shell, five points or a gravity level each

| argument | type | | what |
|---|---|---|---|
| `fixture` | `Option<String>` | optional |  |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `system` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |
| `rule` | `serde_json::Value` | required |  |
| `end` | `Option<bool>` | optional |  |

## `sift`

The story finder (U8) and the agents' sift: run sifters over every address at or under `scope` (default the universe) at `at_s` (default now). `sifters` holds names of the stack's sifters (`provides.other.sifters`) and inline sifter objects: with no names, every stack sifter runs, plus the inline ones; with names, only those named, plus the inline ones. With `audience`, only what that audience's scene shows is sifted and event patterns are skipped (players never see the chronicle). Hits come best first, each with its evidence and significance. GM machine only.

- light, reads, GM only
- Answers: `sifted`
- Edge: GM machine only; linear in addresses x sifters within the scope (a campaign of a few systems: milliseconds), plus one scene for an audience

| argument | type | | what |
|---|---|---|---|
| `scope` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |
| `sifters` | `Option<Vec<serde_json::Value>>` | optional |  |
| `audience` | `Option<String>` | optional |  |

## `window_view`

The Window (V8): what a `sensor` (`eye`, `binoculars`, `telescope` in base-nav) picks up at `at_s` from beside body `from`, or from the point `at_au` around the star, or `offset_au` from body `from` (a moon's place), in a NAV `fixture` or inline `nav` system: each object's sky position, size, brightness, phase, whether it is seen and whether its disc shows. Read only.

- light, reads
- Answers: `window_viewed`
- Edge: one Kepler solve and one brightness per body (microseconds)

| argument | type | | what |
|---|---|---|---|
| `fixture` | `Option<String>` | optional |  |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `at_s` | `Option<f64>` | optional |  |
| `from` | `Option<String>` | optional |  |
| `at_au` | `Option<[f64;3]>` | optional |  |
| `offset_au` | `Option<[f64;3]>` | optional | With `from`: stand this far from the body's centre (au, the ecliptic frame) instead of just beside it, so the body is seen: a moon's place round its planet (NAV carries no moons). |
| `sensor` | `Option<String>` | optional |  |
| `system` | `Option<String>` | optional | The system an inline `nav` is, so the view's `frame` can be keyed (needs an open universe); the Sol fixture's is measured. |

## `galaxy_chart`

G1 to G4 for the galaxy chart (U6): one galaxy grown from the open universe's seed, a named `halo` (`dwarf`, `milky-way-like`, `group`) or a halo `mass_msun`; its history curves, rings now (abundances, deaths, rates), green band through time, the cosmic epochs, and the conditions at `place_kpc` (and `place_phi`, radians) at `at_gyr`. Read only.

- medium, reads
- Answers: `galaxy_charted`
- Edge: one galaxy grown over cosmic time plus 24 rings of chemical evolution and a green band every half Gyr (about 0.1 to 0.5 s native)

| argument | type | | what |
|---|---|---|---|
| `halo` | `Option<String>` | optional |  |
| `mass_msun` | `Option<f64>` | optional |  |
| `at_gyr` | `Option<f64>` | optional |  |
| `place_kpc` | `Option<f64>` | optional |  |
| `place_phi` | `Option<f64>` | optional |  |
| `edits` | `Option<Vec<serde_json::Value>>` | optional | History edits to preview (galaxy design 11, G6): `{kind: "merger", t_gyr, ratio}`, `{kind: "remove_merger", index}`, `{kind: "starburst", t_gyr, gas_fraction}`, `{kind: "quiet_nucleus", from_gyr, to_gyr}`. |
| `cell` | `Option<[i64;3]>` | optional | A halo cell's index (from `halo_cell`): `halo` is then one of its catalogued haloes (`halo:3` or its full address), with its own history. |

## `web_slice`

G1 for the foam and cluster maps (V9): a square slice of the cosmic web from the open universe's seed, `n` samples a side over `extent_mpc` around `centre` (Mpc, default the origin), at redshift `z` or cosmic time `t_gyr` (default now). With `cube: true` it is a cube for the 3D view instead: n^3 parcels (n 4 to 48) moved by the truncated Zel'dovich approximation, each with its environment, its starting density and the room it takes today. With `haloes: true` as well it gives the same cube's `galaxies` instead (V9w): G2's haloes from the pack's web light floor up that started inside it, moved by the same step, each with its G3 galaxy's stars and star formation then; ask for the parcels and the galaxies apart so the parcels show first. Read only.

- medium, reads
- Answers: `web_sliced`
- Edge: n by n web samples at four octaves (n = 128: about 0.2 s native); a cube is (n + 2)^3 potentials (n = 32: about 0.3 s native)

| argument | type | | what |
|---|---|---|---|
| `cube` | `Option<bool>` | optional |  |
| `haloes` | `Option<bool>` | optional |  |
| `galaxy_floor_msun` | `Option<f64>` | optional | With `haloes`: the smallest halo drawn, solar masses (never below the pack's floor), so a bigger cube can keep to the brighter ones. |
| `z` | `Option<f64>` | optional |  |
| `t_gyr` | `Option<f64>` | optional |  |
| `centre` | `Option<[f64;3]>` | optional |  |
| `extent_mpc` | `f64` | required |  |
| `n` | `u32` | required |  |

## `surface_frames`

Time-lapse frames: a world's surface (a `fixture`, or a `body` of an adopted `system` at `at_s`) as keyframes on the S2 plate grid at its plate snapshot dates, from its first plates to the epoch, with dated events. `detail` is `orbit` (the coarse grid, default) or `survey`; `frames_max` thins the frames evenly (the last always kept). Read only.

- heavy, reads
- Answers: `frames_made`
- Edge: the plate run recorded at every snapshot, the impacts, and one climate per frame: about 1 to 2 s native at the Orbit level; the Survey grid is four times the cells

| argument | type | | what |
|---|---|---|---|
| `system` | `Option<String>` | optional |  |
| `body` | `Option<String>` | optional |  |
| `fixture` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |
| `options` | `Option<serde_json::Value>` | optional |  |
| `detail` | `Option<String>` | optional |  |
| `frames_max` | `Option<u32>` | optional | At most this many frames, evenly spaced, always ending on the epoch. |

## `survey_caves`

S14a's cave survey (Site level): survey a world as `survey_surface` does (a `fixture`, or a `body` of an adopted `system` at `at_s`) and place the lava-tube passages within `radius_km` (default 5, at most the pack's window) of `lat_deg`, `lon_deg`. The same tube is the same from any site. Read only.

- heavy, reads
- Answers: `caves_surveyed`
- Edge: a survey as survey_surface (cached for the same world), then up to 40 steps of 5 height reads per passage near the site (tens of ms native)

| argument | type | | what |
|---|---|---|---|
| `system` | `Option<String>` | optional |  |
| `body` | `Option<String>` | optional |  |
| `fixture` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |
| `options` | `Option<serde_json::Value>` | optional |  |
| `quick` | `Option<bool>` | optional |  |
| `lat_deg` | `f64` | required |  |
| `lon_deg` | `f64` | required |  |
| `radius_km` | `Option<f64>` | optional |  |

## `read_ground_character`

GU3's ground character (Site level): survey a world as `survey_surface` does (a `fixture`, or a `body` of an adopted `system` at `at_s`) and read what its ground is like below the fact floor: for each of `tiles` (fact-floor keys or coarser), every sample's numbers (packed like `resolved_system`'s tiles unless `packed` is false); for each of `points` (`[lat_deg, lon_deg]`), the numbers in the read's own names with the tile sample they came from; and with `site`, the landform table's features placed below the fact floor within `radius_m` (default 2000) of it, from `min_size_m` (default 5) up. Read only.

- heavy, reads
- Answers: `ground_read`
- Edge: a survey as survey_surface (cached for the same world), then one fact-floor tile built per tile, point or window cell's tile (about 0.2 s each), a few closed sums per sample, and one hash per landform cell (thousands in a 2 km window)

| argument | type | | what |
|---|---|---|---|
| `system` | `Option<String>` | optional |  |
| `body` | `Option<String>` | optional |  |
| `fixture` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |
| `options` | `Option<serde_json::Value>` | optional |  |
| `quick` | `Option<bool>` | optional |  |
| `tiles` | `Option<Vec<SurfaceTile>>` | optional |  |
| `packed` | `Option<bool>` | optional |  |
| `points` | `Option<Vec<[f64;2]>>` | optional |  |
| `site` | `Option<GroundSite>` | optional |  |

## `plan_descent`

S5's descent scene: survey a world as `survey_surface` does (a `fixture`, or a `body` of an adopted `system` at `at_s`), judge the landing site at `lat_deg`, `lon_deg` (slope, roughness, liquid) and fly `lander` (a base-nav template id, a lander object, or `{ship}`: a ship id or nav ship landed on its own numbers) down to it from `entry` (`{altitude_m, speed_m_s, flight_path_deg}`; default the top of the air at orbital speed, or a low orbit on an airless world).

- heavy, reads
- Answers: `descent_planned`
- Edge: a survey as survey_surface (cached for the same world), one site read of about 30 heights, and a descent at 0.1 s steps (well under 0.1 s native)

| argument | type | | what |
|---|---|---|---|
| `system` | `Option<String>` | optional |  |
| `body` | `Option<String>` | optional |  |
| `fixture` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |
| `options` | `Option<serde_json::Value>` | optional |  |
| `quick` | `Option<bool>` | optional |  |
| `lander` | `serde_json::Value` | required |  |
| `lat_deg` | `f64` | required |  |
| `lon_deg` | `f64` | required |  |
| `entry` | `Option<serde_json::Value>` | optional |  |

## `survey_surface`

S2 to S7 in order for one world: a surface `fixture` (`Earth`, `Moon`, ...; no universe needed) or a `body` of an adopted `system` at `at_s`. `options` is sse-surface's `SurveyOptions` (rotation_hours, obliquity_deg, life, settle, reshape, names, renames, wind_m_s); `tiles` are S1 tiles of this world with S7's layers; `quick` is the Orbit detail level (S16): the world's one ground atlas, the same one its globe is drawn from (track GA), the coarse plate run a full survey refines. `limit` caps the features and deposits listed (default 200, 0 for all): remarkable features first, then the named landscape, then craters by size; deposits by size. Totals are always given. `register` false leaves the feature register out (track GA2: the climate and heat panels read none, and a world's first register reads its six whole faces at the year's mean, about 1 s).

- heavy, reads
- Answers: `surface_surveyed`
- Edge: every surface stage for one world: about 1 to 5 s native at pack defaults (plates, wear, register), about 1 to 2 s with quick, free when the world's globe was drawn first; plus about 0.2 s per tile, at most 24

| argument | type | | what |
|---|---|---|---|
| `system` | `Option<String>` | optional |  |
| `body` | `Option<String>` | optional |  |
| `fixture` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |
| `options` | `Option<serde_json::Value>` | optional |  |
| `tiles` | `Option<Vec<SurfaceTile>>` | optional |  |
| `quick` | `Option<bool>` | optional |  |
| `limit` | `Option<u32>` | optional |  |
| `register` | `Option<bool>` | optional |  |

## `systems`

The open universe's systems: every `<root>/sys:*` with facts, where it came from (`v3`, `formation` or `facts`), its name and adopt event.

- light, reads
- Answers: `systems_listed`
- Edge: linear in the universe's facts

## `life_view`

L1d's `LifeView` (biosphere view and life timeline) for a fixture world (`earth`, `earth-archean`, `europa`, `red-dwarf-desert`, `dead-earth`), or for a `body` of any system on the chart (L3): its habitats built from the climate, air, water, ice and heat the surface suites resolve for it, at the system's now.

- light, reads
- Answers: `life_viewed`
- Edge: one fixture's signatures, epochs and hooks

| argument | type | | what |
|---|---|---|---|
| `body` | `Option<String>` | optional |  |
| `fixture` | `Option<String>` | optional |  |

## `export_chronicle`

The open universe as a saveable log: root, seed text, manifest and stack ids, and every event body in order with its id.

- light, reads
- Answers: `chronicle_exported`
- Edge: linear in the events

## `import_chronicle`

Reopen a universe from `export_chronicle`'s output: opens it, replays every event, checks each id and the head, returns the state hash.

- light, writes (opening); touches stack, system, sky, flights, known, record, clock, branches, jobs, session
- Answers: `chronicle_imported`
- Edge: linear in the events; replaces the open universe

| argument | type | | what |
|---|---|---|---|
| `export` | `serde_json::Value` | required |  |

## `add_note`

The record (J1): write a note at `address`, linked to `links`. The audience is `"everyone"`, `"gm"` (the default) or a list of audience ids; with `tier` it shows only where the audience's view shows that tier. `supersedes` corrects an earlier note (empty `text` withdraws it). Notes never change state; send the event only to the seats the response's `audience` includes.

- light, writes (shared); touches record
- Answers: `note_added`
- Edge: one event

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `links` | `Option<Vec<String>>` | optional |  |
| `text` | `String` | required |  |
| `tags` | `Option<Vec<String>>` | optional |  |
| `by` | `Option<String>` | optional | The writing seat (default `gm`). |
| `audience` | `Option<serde_json::Value>` | optional |  |
| `tier` | `Option<String>` | optional |  |
| `supersedes` | `Option<String>` | optional |  |
| `narrative` | `Option<bool>` | optional | Written by an agent: evidence `narrative`. |
| `at_s` | `i64` | required |  |
| `arrives_at_s` | `Option<i64>` | optional | When the news reaches its audience (default `at_s`); not shown or disclosed before then. |

## `set_kept`

The record: change a kept value (`provides.other.record.kept`, or `misc.<name>` for the GM). `value` null clears it. Refused unless `writer` (default `gm`) is one of the kind's writers.

- light, writes (shared); touches system, record
- Answers: `kept_set`
- Edge: one fold and one event

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `kind` | `String` | required |  |
| `value` | `serde_json::Value` | required |  |
| `writer` | `Option<String>` | optional |  |
| `reason` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |

## `transfer`

The record (X3j, record-logic design 2.4): move `kg` of resource `kind` from one address to another in one decision. The source loses what the destination gains: its stock first, then its natural amount (raising `resource.<kind>.extracted`); the destination's stock rises. Refused when the source holds less. Nothing is made from nothing.

- light, writes (shared); touches system, record
- Answers: `transferred`
- Edge: two reads of the natural amount at Survey, two kept changes

| argument | type | | what |
|---|---|---|---|
| `kind` | `String` | required |  |
| `from` | `String` | required |  |
| `to` | `String` | required |  |
| `kg` | `f64` | required |  |
| `writer` | `Option<String>` | optional |  |
| `reason` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |

## `mine`

The record (X3k): a ship mines `hours` of resource `kind` from a body at its `mining.rate_kg_h` fact, capped by what the body holds, by `transfer`. Refused when the ship has no rate or the body none left.

- light, writes (shared); touches system, record
- Answers: `transferred`
- Edge: one fact, then a transfer

| argument | type | | what |
|---|---|---|---|
| `ship` | `String` | required |  |
| `body` | `String` | required |  |
| `kind` | `String` | required |  |
| `hours` | `f64` | required |  |
| `writer` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |

## `add_actor`

The record: an actor (empire, guild, noble, party, crew) at `<root>/actor:<id>` or under `parent`.

- light, writes (shared); touches system, record
- Answers: `actor_added`
- Edge: one fold and one event

| argument | type | | what |
|---|---|---|---|
| `id` | `String` | required |  |
| `parent` | `Option<String>` | optional |  |
| `name` | `String` | required |  |
| `kind` | `String` | required |  |
| `at_s` | `i64` | required |  |

## `record`

The record at `address` as of `at_s` (absent: latest), for the GM: live notes at or linked to it, kept values with their history, and actors under it. Never send this to a seat; seats get `disclosures`.

- light, reads
- Answers: `record_read`
- Edge: linear in the record events

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `at_s` | `Option<i64>` | optional |  |

## `hold`

OV3: a holding on a map layer, one dated record event. `status` is `holds` (one holder per place per layer), `claims` (by `by`) or `influences` (with `strength` 0 to 1). `extent` is `{reach: {value, unit}}`, `{band: [q, q]}` or `{outline: [[x, y]...], frame}`. `withdraw` ends the holding in that slot. The layer is a pack's area layer or a GM's own `misc.*` one.

- trivial, writes (shared); touches system, record, GM only
- Answers: `held`
- Edge: GM machine only; one record event

| argument | type | | what |
|---|---|---|---|
| `place` | `String` | required |  |
| `layer` | `String` | required |  |
| `key` | `String` | required |  |
| `status` | `String` | required |  |
| `strength` | `Option<f64>` | optional |  |
| `extent` | `Option<serde_json::Value>` | optional |  |
| `by` | `Option<String>` | optional |  |
| `tier` | `Option<String>` | optional |  |
| `audience` | `Option<serde_json::Value>` | optional |  |
| `writer` | `Option<String>` | optional |  |
| `reason` | `Option<String>` | optional |  |
| `source` | `Option<String>` | optional |  |
| `withdraw` | `Option<bool>` | optional |  |
| `at_s` | `i64` | required |  |

## `who_holds`

OV3: who holds a place (or a point drawn on a place: `point` is `{frame, xy}`, in `body-latlon` or `galaxy-plane-pc`) on a layer at `at_s` (absent: latest), seen by `audience` (absent: the GM), drawn as `according_to` (an actor whose claims read as held). The answer has `via` (held, inherited, rolled-up, rule), `divided` below a 0.6 share, the claims and influences there (`also`) and `why`.

- light, reads
- Answers: `who_held`
- Edge: one place on one layer: its holdings, inherited and rolled up, linear in the layer's holdings

| argument | type | | what |
|---|---|---|---|
| `place` | `String` | required |  |
| `layer` | `String` | required |  |
| `point` | `Option<HoldPoint>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |
| `audience` | `Option<String>` | optional |  |
| `according_to` | `Option<String>` | optional |  |

## `holdings_in`

OV3: the answers for `bounds` and every place held, claimed or influenced inside it on a layer, as `who_holds` gives them; with `history`, also every holding there that started by `at_s`, with `until_s` on those that ended (the ruler's border changes).

- light, reads
- Answers: `holdings_listed`
- Edge: every place held inside the bounds on one layer, linear in the layer's holdings (with history, every dated change)

| argument | type | | what |
|---|---|---|---|
| `bounds` | `String` | required |  |
| `layer` | `String` | required |  |
| `at_s` | `Option<i64>` | optional |  |
| `audience` | `Option<String>` | optional |  |
| `according_to` | `Option<String>` | optional |  |
| `history` | `Option<bool>` | optional |  |

## `set_link`

Space highways: a link between two places in the universe, one dated record event. `nav` is the travel part in sse-nav's `Link` shape (each end's `place` conditions as `{a: {place}, b: {place}}`, an optional `rule` of its own, `counted` measures); without a rule the link is a charted lane. `withdraw` ends it.

- trivial, writes (shared); touches system, record, GM only
- Answers: `link_set`
- Edge: GM machine only; one record event

| argument | type | | what |
|---|---|---|---|
| `id` | `String` | required |  |
| `a` | `String` | required |  |
| `b` | `String` | required |  |
| `name` | `Option<String>` | optional |  |
| `kind` | `Option<String>` | optional |  |
| `one_way` | `Option<bool>` | optional |  |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `tier` | `Option<String>` | optional |  |
| `audience` | `Option<serde_json::Value>` | optional |  |
| `writer` | `Option<String>` | optional |  |
| `reason` | `Option<String>` | optional |  |
| `source` | `Option<String>` | optional |  |
| `withdraw` | `Option<bool>` | optional |  |
| `at_s` | `i64` | required |  |

## `links_in`

Space highways: the links in force at `at_s` (absent: latest) that `audience` knows (absent: the GM), with an end inside `bounds` (absent: the whole universe); with `history`, every one by date.

- light, reads
- Answers: `links_listed`
- Edge: every link inside the bounds on one layer, linear in the layer's links

| argument | type | | what |
|---|---|---|---|
| `bounds` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |
| `audience` | `Option<String>` | optional |  |
| `history` | `Option<bool>` | optional |  |

## `keep_design`

SD1: keep a ship design in the campaign (`sse.design/1`: what it is made from: a build recipe, a ship record or a pack ship id), one dated universe event (a public fact about ships: it travels with a published campaign, unlike the GM's record) at `u:<id>/design:<design.id>`. A later keep replaces it; `withdraw` (with `id`) ends it. Refused unless the design sums. A craft points at it by `construct.design` `{design: <id>}`.

- trivial, writes (shared); touches system, record, GM only
- Answers: `design_kept`
- Edge: GM machine only; one record event and one ship sum

| argument | type | | what |
|---|---|---|---|
| `design` | `Option<serde_json::Value>` | optional |  |
| `id` | `Option<String>` | optional | The design to withdraw (with `withdraw`). |
| `withdraw` | `Option<bool>` | optional |  |
| `writer` | `Option<String>` | optional |  |
| `reason` | `Option<String>` | optional |  |
| `source` | `Option<String>` | optional | The import or pack it comes from, for "Why?". |
| `at_s` | `i64` | required |  |

## `designs`

SD1: the campaign's ship designs in force at `at_s` (absent: all kept); with `history`, every one by date.

- light, reads
- Answers: `designs_listed`
- Edge: every design event, linear

| argument | type | | what |
|---|---|---|---|
| `at_s` | `Option<i64>` | optional |  |
| `history` | `Option<bool>` | optional |  |

## `set_light`

Lights (track LT, one light design): a light someone placed, one dated record event. It hangs off `parent` (a world, a generated feature, a construct, a site) as `<parent>/light:<id>`. `at` is `{lat_deg, lon_deg, up_m}` on a world's ground or `{x_m, y_m, z_m}` in the parent's own frame; `aim` `{az_deg, el_deg}`. `flux_lm` is the light given out (lumens), `beam_deg` the beam's half-angle (180 all round), `colour_k` its colour temperature (absent: white), `spread_m` how wide many lamps rolled into one spread (a city). A later call for the same light replaces it (`on` false switches it off); `withdraw` takes it away.

- trivial, writes (shared); touches system, record, GM only
- Answers: `light_set`
- Edge: GM machine only; one record event

| argument | type | | what |
|---|---|---|---|
| `parent` | `String` | required |  |
| `id` | `String` | required |  |
| `kind` | `Option<String>` | optional |  |
| `name` | `Option<String>` | optional |  |
| `flux_lm` | `f64` | required |  |
| `beam_deg` | `Option<f64>` | optional |  |
| `colour_k` | `Option<f64>` | optional |  |
| `spread_m` | `Option<f64>` | optional |  |
| `at` | `serde_json::Value` | required |  |
| `aim` | `Option<serde_json::Value>` | optional |  |
| `on` | `Option<bool>` | optional |  |
| `audience` | `Option<serde_json::Value>` | optional |  |
| `writer` | `Option<String>` | optional |  |
| `reason` | `Option<String>` | optional |  |
| `source` | `Option<String>` | optional |  |
| `withdraw` | `Option<bool>` | optional |  |
| `at_s` | `i64` | required |  |

## `lights_in`

Lights: the placed lights standing at `at_s` (absent: latest), on or off, hung under `bounds` (absent: the whole universe), that `audience` (absent: the GM) was told of; with `history`, every one by date.

- light, reads
- Answers: `lights_listed`
- Edge: every placed light inside the bounds, linear in the record's lights

| argument | type | | what |
|---|---|---|---|
| `bounds` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |
| `audience` | `Option<String>` | optional |  |
| `history` | `Option<bool>` | optional |  |

## `set_tech`

FT2: a civilisation's technology, one dated record event on an actor (or on the universe root, for the whole setting): a `level` on the setting's ladder, advances gained early (`gain`, "Develop it") or never taken up (`lose`). Plain data; nothing grows on its own.

- trivial, writes (shared); touches system, record, GM only
- Answers: `tech_set`
- Edge: GM machine only; one record event

| argument | type | | what |
|---|---|---|---|
| `holder` | `String` | required |  |
| `level` | `Option<i64>` | optional |  |
| `gain` | `Option<Vec<String>>` | optional |  |
| `lose` | `Option<Vec<String>>` | optional |  |
| `writer` | `Option<String>` | optional |  |
| `reason` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |

## `tech_of`

FT2: a civilisation's technology at `at_s` (absent: latest), with what it inherits from its parents and the setting: level, gained and lost advances (each with who said it, and when), and every advance it holds.

- trivial, reads
- Answers: `tech_read`
- Edge: one civilisation's ladder level with its parents' and the setting's, linear in their tech events

| argument | type | | what |
|---|---|---|---|
| `holder` | `String` | required |  |
| `at_s` | `Option<i64>` | optional |  |

## `tech_reading`

FT2: the availability reading of a design through a civilisation: `parts` are `{part, needs: {figure: value}}`. Per need: `can build`, `short` (levels short and the prototype's size) or `past known`, with `fictional` naming the law where a need passes a ceiling; overall the worst, the parts' size factors and the advances it leans on.

- light, reads
- Answers: `tech_availability`
- Edge: one design's parts against one civilisation's ladder, linear in parts x needs

| argument | type | | what |
|---|---|---|---|
| `holder` | `String` | required |  |
| `parts` | `Vec<serde_json::Value>` | required |  |
| `at_s` | `Option<i64>` | optional |  |

## `check_part`

YD1: judge one part (`sse.part/1`) against the setting's technology: every figure's source (geometry, worked out, stated), each stated figure against its cited marks (Real, Plausible, Fictional), the balance checks on its own quantities, its year against the eras and its volume and area against its shape. Nothing is refused.

- light, reads
- Answers: `part_checked`
- Edge: one part: its figures against their marks and a handful of balance blocks

| argument | type | | what |
|---|---|---|---|
| `part` | `serde_json::Value` | required |  |
| `year` | `Option<i64>` | optional | The year to read it at (else the part's own). |

## `check_set`

YD1: judge a whole set (a pack's parts and designs): every part as `check_part`, each design summed with the set's parts on the stack in force, verdict counts, the Fictional physics badge, and format problems (names outside the maker's segment, caps).

- medium, reads
- Answers: `set_checked`
- Edge: linear in the set's parts and designs (at most 5,000 and 500)

| argument | type | | what |
|---|---|---|---|
| `pack` | `serde_json::Value` | required |  |

## `disclosures`

What one audience may be sent of the record at `at_s` (record design 8A): per subject, the notes it may see (already arrived) and the kept values its view shows, at that view's precision. No event ids, no causes; note ids (`n1`, `n2`, ...) mean something only in this stream. Built on the GM machine; send each seat its own.

- light, reads
- Answers: `disclosed`
- Edge: one scene for the audience plus the record's notes

| argument | type | | what |
|---|---|---|---|
| `audience` | `String` | required |  |
| `at_s` | `i64` | required |  |

## `rules_step`

Step the stack's trigger rules (J4, `provides.other.triggers`) to a time boundary: fire what is due, pass each firing's effects through the gate under its approval policy, and run further passes for what they set off (up to the pass limit, then the chain is reported). Boundaries run forwards. GM machine only: never run on a seat.

- light, writes (shared); touches system, flights, known, record, session, GM only
- Answers: `rules_stepped`
- Edge: GM machine only; one fold per pass, conditions linear in watched subjects (pairs: subjects x observers)

| argument | type | | what |
|---|---|---|---|
| `at_s` | `i64` | required |  |

## `rules_pending`

Proposals waiting for the GM (`ask` and `ask_if` effects).

- trivial, reads, GM only
- Answers: `rules_pending`
- Edge: GM machine only

## `rules_decide`

The GM answers a proposal; yes applies its effects at `at_s` (default: the proposal's time).

- light, writes (shared); touches system, flights, known, record, session, GM only
- Answers: `rules_decided`
- Edge: GM machine only; one fold and the proposal's effects

| argument | type | | what |
|---|---|---|---|
| `proposal` | `String` | required |  |
| `approve` | `bool` | required |  |
| `at_s` | `Option<i64>` | optional |  |

## `rules_policy`

Change a rule's approval policy without editing its pack: `{"policy":"auto"}`, `{"policy":"ask"}` or `{"policy":"ask_if","condition":{..}}`.

- trivial, writes (shared); touches record, session, GM only
- Answers: `rules_policy_set`
- Edge: GM machine only; one record event

| argument | type | | what |
|---|---|---|---|
| `rule` | `String` | required |  |
| `approval` | `serde_json::Value` | required |  |
| `at_s` | `i64` | required |  |

## `rules`

The loaded rules with their effective policies, and the record's `rules.*` trail (GM only).

- light, reads, GM only
- Answers: `rules_listed`
- Edge: GM machine only; linear in the record events

## `orbits_at`

Bodies at or under `system` placed on their orbits at each time (universe seconds, at most 64): position relative to the host in metres, longitude in degrees, period. Reads the universe's facts, or `bodies` (`[{address, facts}]`) when given. A body with no dated phase takes a keyed draw (`phase_source: resolved`); one missing anything else comes back unplaced with `missing` named, never guessed.

- light, reads
- Answers: `orbits_placed`
- Edge: linear in bodies x times (at most 64 times); 16 Newton steps each

| argument | type | | what |
|---|---|---|---|
| `system` | `String` | required |  |
| `at_s` | `Vec<i64>` | required |  |
| `bodies` | `Option<Vec<serde_json::Value>>` | optional |  |

## `ship_power`

RK9: a ship's power books (the four-bus ledger, `sse-nav` power): what its sources make at `flux_w_m2` (default 1361, the Earth's) and `at_s` (default 0), what its loads and engines take, heat by the temperature it leaves at, what came from nowhere with why, and one balance shaped like `tech_reading`'s. Fitted engines set `accel_g` and `exhaust_km_s`. `ship` is a template id or a ship in full.

- trivial, reads
- Answers: `ship_power_is`
- Edge: linear in the ship's parts

| argument | type | | what |
|---|---|---|---|
| `ship` | `serde_json::Value` | required |  |
| `flux_w_m2` | `Option<f64>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |
| `radiator` | `Option<serde_json::Value>` | optional | The radiator panels (base-ships `ship_design.radiator`: `{emissivity, two_sided}`). Given, the answer's `radiators` sizes each temperature's panels through `sse.ship.radiator_area`. |

## `ship_sums`

SS1: the one set of ship sums. Give `ship` (a stock id or a record) or `build` (a builder recipe, `sse.build/1`, summed from the parts palette in force; `year` picks the truss alloy, default 2026). The answer is the ship `record` every flight reads, its `needs` (drive at full tanks, tanks, crew and cargo room, waste heat, radiators, shield over `shell_m2` or the build's crew rooms), a build's `totals`, and with `legs` the propellant for them (`refuel`, `reserve`: default the ship's). Every figure is its block's.

- trivial, reads
- Answers: `ship_sums_are`
- Edge: linear in the build's parts

| argument | type | | what |
|---|---|---|---|
| `ship` | `Option<serde_json::Value>` | optional |  |
| `build` | `Option<serde_json::Value>` | optional |  |
| `year` | `Option<f64>` | optional |  |
| `shell_m2` | `Option<f64>` | optional |  |
| `waste_per_jet` | `Option<f64>` | optional |  |
| `legs` | `Option<Vec<sse_nav::sums::Leg>>` | optional |  |
| `refuel` | `Option<bool>` | optional |  |
| `reserve` | `Option<f64>` | optional |  |
| `engine_n` | `Option<f64>` | optional | One engine's thrust, N: with `legs`, the answer gives each engine's thrust-to-weight at the start of the first leg. |
| `design` | `Option<String>` | optional | SD1: a design the campaign keeps, by id (in place of `ship` or `build`), as in force at `at_s` (absent: now kept). |
| `at_s` | `Option<i64>` | optional |  |
| `aboard` | `Option<sse_nav::design::Aboard>` | optional | What the craft has aboard now: crew, cargo, propellant. |

## `station_sums`

SS2: the one set of station sums. Ask once with the record's figures for what a shape is sized from (`volume_m3`, `spin_min_radius_m`, `power_w`, `solar_m2`, `radiator_m2`, `mass_kg`), then again with the `frame` the shape drew (`{spin_radius_m?, height_m?, pyramid?, reach_m, size_m}`) for its `spin`, `strength` (a megastructure when present), `escape_m_s` and `docks`. Every figure is its block's.

- trivial, reads
- Answers: `station_sums_are`
- Edge: a few blocks

| argument | type | | what |
|---|---|---|---|
| `population` | `f64` | required |  |
| `living` | `Option<String>` | optional |  |
| `gravity_g` | `Option<f64>` | optional |  |
| `power_w` | `Option<f64>` | optional |  |
| `mass_kg` | `Option<f64>` | optional |  |
| `port` | `Option<bool>` | optional | A port (shipyard, dock, refined fuel): the rules' bonus berths. |
| `berths` | `Option<f64>` | optional |  |
| `flux_w_m2` | `Option<f64>` | optional |  |
| `frame` | `Option<sse_nav::station::Frame>` | optional |  |

## `log_flight`

V8 flight log: write one entry of a construct's log on the record, written at `at_s` (the campaign clock). Give one of `piece` (sse-nav `Piece`: `{from_s, to_s?, state, mark, src?, why?}`), `event` (`LogEvent`: `{at_s, kind, mark, ...}`), `name` and `about`, or `withdraw` (an earlier entry's id). A `split` event starts each new construct's log in the state its parent was in then; a `join` docks the construct it names to this one.

- trivial, writes (shared); touches flights, record
- Answers: `flight_logged`
- Edge: one record event, and one for each construct a split or join touches

| argument | type | | what |
|---|---|---|---|
| `construct` | `String` | required |  |
| `piece` | `Option<serde_json::Value>` | optional |  |
| `event` | `Option<serde_json::Value>` | optional |  |
| `name` | `Option<String>` | optional |  |
| `about` | `Option<String>` | optional |  |
| `withdraw` | `Option<String>` | optional |  |
| `writer` | `Option<String>` | optional |  |
| `reason` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |

## `flight_log`

V8 flight log: a construct's log as written by `at_s` (absent: all of it), and with `where_at` and a system (a NAV `fixture`, an inline `nav` system or an adopted universe `system`), where the craft was then.

- light, reads
- Answers: `flight_log_is`
- Edge: linear in the record events; with where_at, one Kepler or Lambert solve

| argument | type | | what |
|---|---|---|---|
| `construct` | `String` | required |  |
| `at_s` | `Option<i64>` | optional |  |
| `where_at` | `Option<i64>` | optional |  |
| `fixture` | `Option<String>` | optional |  |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `system` | `Option<String>` | optional |  |

## `solve_flight`

TV1: a planned flight-log piece (a course whose `course` is a voyage leg: `from`, `to`, `course`, `wait_days`) solved into the pieces that place the ship at any second of it: the wait in the planner's parking orbit, then a coast with its own elements, a torch flight or a spiral, each ending on the world it meets (checked in metres). Writes nothing: the screens write the pieces with `log_flight`, so the plan's numbers are kept and never solved again. With a NAV `fixture`, an inline `nav` system or a universe `system`; `accel_g` is the ship's own thrust for a torch flight (absent: the least that crosses in time).

- light, reads
- Answers: `flight_solved`
- Edge: one Lambert solve per planned leg

| argument | type | | what |
|---|---|---|---|
| `piece` | `serde_json::Value` | required |  |
| `accel_g` | `Option<f64>` | optional |  |
| `fixture` | `Option<String>` | optional |  |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `system` | `Option<String>` | optional |  |

## `flight_track`

TV3: a construct's track for drawing, read at `at_s` (the date the screen shows): each travelling piece as points, in ink behind the date and pencil ahead, stretches with words only as "not recorded" joins, marks (burns, flybys, turnover, stops) with their places, and ticks at even steps of time. By default the voyage under way (or the last) and the one before, with the plan ahead; `from_s` and `to_s`, or `all`, widen it. The construct's log on the record, or one held with `hold_flights`. Writes nothing.

- light, reads
- Answers: `flight_track_is`
- Edge: the log assembled and solved once, then points closed-form

| argument | type | | what |
|---|---|---|---|
| `construct` | `String` | required |  |
| `at_s` | `i64` | required |  |
| `from_s` | `Option<i64>` | optional |  |
| `to_s` | `Option<i64>` | optional |  |
| `all` | `Option<bool>` | optional |  |
| `points` | `Option<u32>` | optional |  |
| `fixture` | `Option<String>` | optional |  |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `system` | `Option<String>` | optional |  |

## `can_fly`

TV14: can this ship fly this itinerary? The same planner the flight computer flies and the same checks a ship at a world gets, stop by stop from `from` with the tanks carried on: `{can: yes|cost|no, words, stops: [{to, name, aim, can, words, days?, refuels?, propellant_left_t?, dv_left_m_s?, checks}], fails: [{stop, what, words, would_pass}] worst first, missing: [words], dv_full_m_s}`. `stops` are `{to, aim: hold|dock|land|fly_past}`; `cargo_t` replaces the cargo aboard. The builder's "What can it do?" and the place picker ask this and nothing else. Read only.

- medium, reads
- Answers: `fly_verdict`
- Edge: one in-system voyage search per stop, and the world checks where it lands

| argument | type | | what |
|---|---|---|---|
| `ship` | `serde_json::Value` | required |  |
| `from` | `String` | required |  |
| `stops` | `Vec<sse_nav::canfly::Stop>` | required |  |
| `cargo_t` | `Option<f64>` | optional |  |
| `depart_s` | `Option<f64>` | optional |  |
| `window_days` | `Option<f64>` | optional | The longest each stop may wait for its window, days (default: the pack's in-system window). A shorter wait is a narrower, quicker search. |
| `direct` | `Option<bool>` | optional | Judge each stop as one leg straight there, with no refuelling stops between (as `fly` commits them); a much smaller search. |
| `fixture` | `Option<String>` | optional |  |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `system` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |

## `places_for`

TV20: the places of one world a ship might go to (the place picker's list and map draw from this alone): `{body, name, from, places: [{kind: low_orbit|sync_orbit|high_orbit|l_point|construct|site|ground|dive|point, name, target {body, r_m?, l_point?, id?}, default_aim, figures, verdict {can: yes|cost|no, words, way_out}, notes}]}`. Every kind is listed, reachable or not, with the reason. `known` lists the constructs and sites the asking seat knows of there (`{kind: construct|site, id, name, r_m?}`). Read only.

- medium, reads
- Answers: `places_found`
- Edge: up to four in-system voyage searches (hold, dock, land, pass) and the world checks

| argument | type | | what |
|---|---|---|---|
| `ship` | `serde_json::Value` | required |  |
| `from` | `String` | required |  |
| `body` | `String` | required |  |
| `known` | `Option<Vec<sse_nav::places::Known>>` | optional |  |
| `cargo_t` | `Option<f64>` | optional |  |
| `depart_s` | `Option<f64>` | optional |  |
| `fixture` | `Option<String>` | optional |  |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `system` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |
| `dials` | `Option<serde_json::Value>` | optional | The course list's dials and window (as `plan_route`), so each place is worded from the course the list recommends. |
| `window_days` | `Option<f64>` | optional |  |

## `commit_flight`

TV10: planned legs (flight-log pieces whose course is a voyage leg, as `plan_voyage` gives them) solved and written to the construct's log in one go, tagged with one flight id, with depart and arrive stops. The planned pieces and events already ahead of the ship from the first leg's start are withdrawn first (a new plan replaces the old). `accel_g` is the ship's thrust for torch legs. With a NAV `fixture`, an inline `nav` system or a universe `system`.

- light, writes (shared); touches flights, system, record
- Answers: `flight_committed`
- Edge: one solve per leg, then one record event per piece

| argument | type | | what |
|---|---|---|---|
| `construct` | `String` | required |  |
| `legs` | `Vec<serde_json::Value>` | required |  |
| `accel_g` | `Option<f64>` | optional |  |
| `writer` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |
| `fixture` | `Option<String>` | optional |  |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `system` | `Option<String>` | optional |  |

## `fly`

RO1 (ship roles design 4.2): fly a construct through `stops` in one step. Each leg is planned as `plan_route` plans it (the drive's course from the planner's candidates), the whole itinerary is judged by `can_fly`, and the legs are written by the same code as `commit_flight`, back to back: a stop's hold is its `hold_days` stretched by the ship's slack (1 less `ship.discipline`, from the ship, else its `ship.owner`, else 0.5) times a keyed draw on the universe seed, the ship's address and its stop count. Only stopped time stretches. A no from `can_fly`, or a leg longer than `max_leg_days`, flies nothing and says why. The answer is `commit_flight`'s flight, the verdict and each stop's hold.

- medium, writes (shared); touches flights, system, record, GM only
- Answers: `flown`
- Edge: GM machine only; one route plan and one can_fly search per stop, then commit_flight's solves and events

| argument | type | | what |
|---|---|---|---|
| `construct` | `String` | required |  |
| `ship` | `Option<serde_json::Value>` | optional | A ship template id or a ship record, as `can_fly` takes it (the GM's own numbers). Absent: the construct's own ship, from its `construct.design` (summed as `ship_sums` sums it) or its `construct.nav_ship` template. |
| `from` | `String` | required | Where it starts (a body address or name). |
| `stops` | `Vec<serde_json::Value>` | required | The stops in order: `{to, aim?, hold_days?}` (aim hold, dock, land or fly_past; a fly-past never holds). |
| `drive` | `Option<String>` | optional | `fastest`, `balanced` (the default) or `thrifty`: the planner's course for each leg. |
| `max_leg_days` | `Option<f64>` | optional | The longest leg it takes, waiting included, days. |
| `depart_s` | `i64` | required | When it is free to leave the first place (universe seconds). |
| `accel_g` | `Option<f64>` | optional | The thrust for torch legs, g (as `commit_flight`). |
| `writer` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |
| `fixture` | `Option<String>` | optional |  |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `system` | `Option<String>` | optional |  |

## `change_flight`

TV10: change a construct's flight at `when_s` (design section 10): `cancel` drops the plan ahead and keeps the path it is on (in orbit, on the ground or docked it simply stays; on its way it drifts on the conic it was on), replying what that does and its risk; `put_back` (GM) withdraws the flight under way as if it had not flown; `move` (GM) puts it at once in the state `to` gives (an orbit, landed or docked piece state). Each writes a dated line saying so. Delay and a new course are a cancel and a new `commit_flight`.

- light, writes (shared); touches flights, system, record
- Answers: `flight_changed`
- Edge: the log solved once, then a few record events

| argument | type | | what |
|---|---|---|---|
| `construct` | `String` | required |  |
| `change` | `String` | required |  |
| `when_s` | `i64` | required |  |
| `to` | `Option<serde_json::Value>` | optional |  |
| `dry_run` | `Option<bool>` | optional | Say what the change would do (for cancel: `does` and `risk`) and write nothing. |
| `writer` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |
| `fixture` | `Option<String>` | optional |  |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `system` | `Option<String>` | optional |  |

## `flight_figures`

TV6: the Flight HUD's figures for a construct at `at_s` (ship flight design section 9.1), from its log on the record and `ship` (a NAV ship or template, as held when the voyage under way began): `{figures: [{id, label, value, unit, words, why}], target?, light?, voyage?, notes}`. Figures: `dv_tanks`, `dv_needed`, `next_burn`, `speed_target`, `range_target`, `braking` (with `committed`), `g_now`, `g_peak`; each `why` names the block that made it (`sse.flight.*`, `sse.ship.stage_dv`) and its inputs. `light` is the delay to `light_to`, or to the log's first place (the construct's home) when absent. Writes nothing.

- light, reads
- Answers: `flight_figures_are`
- Edge: the construct's log solved once (cached), its voyage's marks, and a few block runs

| argument | type | | what |
|---|---|---|---|
| `construct` | `String` | required |  |
| `at_s` | `i64` | required |  |
| `ship` | `Option<serde_json::Value>` | optional |  |
| `light_to` | `Option<String>` | optional |  |
| `fixture` | `Option<String>` | optional |  |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `system` | `Option<String>` | optional |  |

## `flight_now`

TV2: where a construct is in its flights at `at_s`, read from its flight log on the record (the one record of where a ship is; the screens' `party.at` reads this): `{stage, at?, with?, kind, r_m?, v_m_s?, words, mark, arrive_s?, departs_s?, next_mark?}`. `stage` is parked, landed, docked, mounted, coasting, burning, before_capture, between_stars, gone, or before (its log has not begun); `at` is the place's address while parked, landed, docked or mounted; `cancel` `{does, risk}` says what cancelling would do at that second. With a NAV `fixture`, an inline `nav` system or a universe `system`. Writes nothing.

- light, reads
- Answers: `flight_now_is`
- Edge: the construct's log solved once (cached), then one closed-form read

| argument | type | | what |
|---|---|---|---|
| `construct` | `String` | required |  |
| `at_s` | `i64` | required |  |
| `fixture` | `Option<String>` | optional |  |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `system` | `Option<String>` | optional |  |

## `ships_at`

TV3: every ship in a system at `at_s` (ship flight design section 7): each construct with a flight log on the record, and each log held with `hold_flights`, placed by one closed-form read of its log. A read only: nothing about a ship depends on whether it was asked for. With `audience` (absent: the GM), players get the constructs their scene of the system shows, and held logs marked public.

- light, reads
- Answers: `ships_are`
- Edge: one closed-form read per logged ship; held logs solved once per system

| argument | type | | what |
|---|---|---|---|
| `at_s` | `i64` | required |  |
| `audience` | `Option<String>` | optional |  |
| `fixture` | `Option<String>` | optional |  |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `system` | `Option<String>` | optional |  |

## `hold_flights`

TV3: hold flight logs for drawing, beside the record (a pack's recorded flights, such as Sol today's): kept in the open universe's memory under `source`, never in the record, read by `ships_at` and `flight_track`. The same source again replaces its logs; an empty list lets them go. `public` (default true): every audience may see them, as published history. With `system`, the logs are read only in that system (a pack's logs name its own copy of the Solar System's worlds); absent, in any.

- light, writes (local); touches flights
- Answers: `flights_held`
- Edge: parses the logs; solved on the first read in each system

| argument | type | | what |
|---|---|---|---|
| `source` | `String` | required |  |
| `system` | `Option<String>` | optional |  |
| `logs` | `Vec<serde_json::Value>` | required |  |
| `public` | `Option<bool>` | optional |  |

## `orbit_stability`

ST1: whether the orbits at or under `system` last (Hill spacing, angular momentum deficit, moon limits, Kozai-Lidov swings, binary limits), each check a formula block shown with its numbers. Reads the universe's facts at `at_s` (absent: all of them), or `bodies` (`[{address, facts}]`); `add` (same shape) is laid over them, and then only the checks that concern the added bodies come back (the card's verdict on add).

- light, reads
- Answers: `orbit_stability_is`
- Edge: linear in bodies, plus the outer bodies of each (Kozai); 16 Newton steps per neighbour pair

| argument | type | | what |
|---|---|---|---|
| `system` | `String` | required |  |
| `bodies` | `Option<Vec<serde_json::Value>>` | optional |  |
| `add` | `Option<Vec<serde_json::Value>>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |

## `set_campaign_now`

Set the campaign's now (`campaign.now_s` on the universe root, a `time.campaign_now` event). It moves forwards or back. Moving it forwards runs every program due by the new now (RO2: a `wake_s` at or before it), in order of time then address, each at its own wake second; a tick may wake again inside the span and is taken in turn. At most the stack's tick budget per move; `left` says what remains.

- light, writes (shared); touches clock, record, flights
- Answers: `campaign_now_is`
- Edge: one universe event, then one tick per due program (each a fly's plans and solves), at most the tick budget

| argument | type | | what |
|---|---|---|---|
| `at_s` | `i64` | required |  |

## `campaign_now`

The campaign's now (absent if never set).

- trivial, reads
- Answers: `campaign_now_is`
- Edge: a scan of the universe events

## `calendar`

The top pack's calendar (`provides.other.calendar`), checked at load.

- trivial, reads
- Answers: `calendar_is`
- Edge: read at load

## `intents`

The intent registry (J5): built-in kinds and the stack's (`provides.other.intents`), with their fields, who applies them and whether they ever apply without the GM; the seat plan in force; and intents waiting for the GM. GM machine only.

- light, reads, GM only
- Answers: `intents_listed`
- Edge: GM machine only; linear in the record events

## `set_seats`

Store the seat plan (as the chart room's `SeatPlan.seats`, plus `program` for a program-driven seat). A GM seat is always present.

- trivial, writes (shared); touches session, record, GM only
- Answers: `seats_set`
- Edge: GM machine only; one record event

| argument | type | | what |
|---|---|---|---|
| `seats` | `Vec<serde_json::Value>` | required |  |
| `at_s` | `i64` | required |  |

## `send_intent`

A seat sends an intent (`{kind, ...fields}`). The kernel checks it against the registry and the seat, then applies it, queues it for the GM, or refuses it, as the chart room's `decide`. `check_only` decides and writes nothing.

- light, writes (shared); touches session, record, GM only
- Answers: `intent_sent`
- Edge: GM machine only; one fold for a validity condition, then the intent's own request

| argument | type | | what |
|---|---|---|---|
| `seat` | `String` | required |  |
| `intent` | `serde_json::Value` | required |  |
| `at_s` | `i64` | required |  |
| `check_only` | `Option<bool>` | optional |  |

## `templates`

The stack's templates (J7, `provides.other.templates`).

- trivial, reads
- Answers: `templates_listed`
- Edge: read at load

## `create`

Make an authored object from a template under `under` (`<under>/<kind>:<key>`, the next free number when no key): its facts, tags and programs in one universe event, its kept values in the record. GM machine only.

- light, writes (shared); touches system, flights, record, GM only
- Answers: `created`
- Edge: GM machine only; one universe event and one record event per kept value

| argument | type | | what |
|---|---|---|---|
| `template` | `String` | required |  |
| `under` | `String` | required |  |
| `key` | `Option<String>` | optional |  |
| `name` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |

## `retire`

Take an object made from a template out of play (`retired`). Nothing is deleted.

- trivial, writes (shared); touches system, flights, record, GM only
- Answers: `retired`
- Edge: GM machine only; one universe event

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `reason` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |

## `rehost`

K13 (editing design 10A, R4): put `address`, with everything round it, round `to` from `at_s`, keeping a tidy round orbit at its present distance (`tidy`, the default) or its present position and motion (`motion`; refused, by name, if that is not bound to `to`). Worked out in the barycentre hierarchy; one authored edit, so one Undo.

- light, writes (shared); touches system, flights, record, GM only
- Answers: `authored`
- Edge: GM machine only; the system's orbits at one time, one universe event

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `to` | `String` | required |  |
| `keep` | `Option<crate::orbits::Keep>` | optional |  |
| `at_s` | `i64` | required |  |

## `preview_tree`

K13 (editing design 10A, R1): the system's family tree before and after `edits` (requests such as `set_authored_batch`, `rehost`, `withdraw`), with each body's host, pair label and verdict, and the bodies whose place or verdict changed. Nothing is written.

- light, reads
- Answers: `tree_previewed`
- Edge: a copy of the universe, the edits, the orbits and stability checks twice

| argument | type | | what |
|---|---|---|---|
| `system` | `String` | required |  |
| `at_s` | `i64` | required |  |
| `edits` | `Vec<serde_json::Value>` | required |  |

## `split_construct`

RS4: split a construct at `at_s`. The named parts (`part.<id>.*` facts) and `mass_kg` more move to a new construct of the same kind beside it (`key`, else the next free number; `name`, else the old name and the first part), which carries `split.from`. `construct.mass_kg` drops by what moved.

- trivial, writes (shared); touches system, flights, record, GM only
- Answers: `construct_split`
- Edge: GM machine only; one universe event

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `key` | `Option<String>` | optional |  |
| `name` | `Option<String>` | optional |  |
| `parts` | `Option<Vec<String>>` | optional |  |
| `mass_kg` | `Option<f64>` | optional |  |
| `at_s` | `i64` | required |  |

## `join_constructs`

RS4: join `with` to `address` at `at_s`: `dock` (the default; `with` carries `docked.to`), `undock`, or `merge` (its parts and mass move across and it is retired with `joined.into`).

- trivial, writes (shared); touches system, flights, record, GM only
- Answers: `constructs_joined`
- Edge: GM machine only; one universe event

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `with` | `String` | required |  |
| `how` | `Option<sse_trigger::split::How>` | optional |  |
| `at_s` | `i64` | required |  |

## `mount_construct`

CM1: capture. `address` is mounted on `on` at `at_s`, at one of the five places (`front`, `behind`, `inside`, `hull`, `outside`), at the carrier's `port` and its own `own_port` if named, in `bay` for inside, at `along_m` and `clock_deg` on the hull or outside (and `stand_off_m` for outside), held by `bond` (default: fixed on the axis, rest in a bay, latch on the hull or outside), passing `lines` (propellant, power, air, people). Nothing moves between the two.

- trivial, writes (shared); touches system, flights, record, GM only
- Answers: `construct_mounted`
- Edge: GM machine only; one universe event

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `on` | `String` | required |  |
| `place` | `sse_trigger::mount::Place` | required |  |
| `port` | `Option<String>` | optional |  |
| `own_port` | `Option<String>` | optional |  |
| `bay` | `Option<String>` | optional |  |
| `along_m` | `Option<f64>` | optional |  |
| `clock_deg` | `Option<f64>` | optional |  |
| `stand_off_m` | `Option<f64>` | optional |  |
| `bond` | `Option<sse_trigger::mount::Bond>` | optional |  |
| `lines` | `Option<Vec<String>>` | optional |  |
| `push_m_s` | `Option<f64>` | optional |  |
| `authored` | `Option<bool>` | optional | CM2: write it `authored` when the flight logs have the two craft further apart than a capture allows (it is then made, with a note). |
| `fixture` | `Option<String>` | optional | CM2: the system the flight logs are read in (a NAV `fixture`, an inline `nav` system or an adopted universe `system`), to check the capture's reach; without one it is not checked. |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `system` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |

## `release_construct`

CM1: release. `address` leaves what carries it at `at_s` (`from`, when named, must be its carrier); `push_m_s` overrides the mount's separation push. Nothing moves; a dock (`docked.to`) is released the same way.

- trivial, writes (shared); touches system, flights, record, GM only
- Answers: `construct_released`
- Edge: GM machine only; one universe event

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `from` | `Option<String>` | optional |  |
| `push_m_s` | `Option<f64>` | optional |  |
| `fixture` | `Option<String>` | optional | CM2: the system the released construct's first flight-log piece is worked out in (as for `mount_construct`); without one the carrier's orbit is copied and the push only noted. |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `system` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |

## `transfer_propellant`

CM3: move `t` tonnes of propellant from `from` to `to` at `at_s`, across mounts that carry a `propellant` line (the two in one compound at that second). Moves the kept `fuel.propellant_t` (or `fuel.jump_t` with `tank: "jump"`) on both and, where both have one, their `construct.mass_kg`. Both tanks must have a kept level: a level never set reads "full", which the kernel cannot put a number on.

- trivial, writes (shared); touches system, flights, record, GM only
- Answers: `propellant_transferred`
- Edge: GM machine only; one record event

| argument | type | | what |
|---|---|---|---|
| `from` | `String` | required |  |
| `to` | `String` | required |  |
| `t` | `f64` | required |  |
| `tank` | `Option<String>` | optional |  |
| `writer` | `Option<String>` | optional |  |
| `reason` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |

## `staging_dv`

CM5 part 2: the delta-v of a stack that drops each stage as it empties (design 6.5). `stages` in the order they burn, each a `construct` (its whole mass and kept `fuel.propellant_t` at `at_s`) or `dry_kg` and `propellant_kg`, with its `exhaust_m_s` and whether it `drops` when spent (default true). `payload` constructs or `payload_kg` ride on top. Each stage runs `sse.ship.stage_dv`. A stage's `beside` boosters light with it and drop as they empty (parallel staging, CM5 part 3): each engine then gives `thrust_n`, and each phase burns at the blended exhaust speed of the engines firing (`sse.ship.blended_exhaust`), listed in the stage's `phases`.

- light, reads
- Answers: `staging_worked`
- Edge: one rocket sum per stage, linear in the stages' parts

| argument | type | | what |
|---|---|---|---|
| `stages` | `Vec<crate::budgets::StageIn>` | required |  |
| `payload` | `Option<Vec<String>>` | optional |  |
| `payload_kg` | `Option<f64>` | optional |  |
| `at_s` | `i64` | required |  |

## `intent_decide`

The GM answers a queued intent; yes applies it at `at_s` (default: when it was sent).

- light, writes (shared); touches system, flights, known, record, session, GM only
- Answers: `intent_decided`
- Edge: GM machine only; the intent's own request

| argument | type | | what |
|---|---|---|---|
| `proposal` | `String` | required |  |
| `approve` | `bool` | required |  |
| `at_s` | `Option<i64>` | optional |  |

## `programs`

The stack's programs (`provides.other.programs`, J6), the campaign's limit and the programs running at `at_s` (default: latest).

- trivial, reads
- Answers: `programs_listed`
- Edge: read at load, plus a fold of the record

| argument | type | | what |
|---|---|---|---|
| `at_s` | `Option<i64>` | optional |  |

## `attach_program`

Start `program` on `address` (an object whose template lists it), driving `seat` (a program seat naming that program). GM machine only.

- trivial, writes (shared); touches system, record, GM only
- Answers: `program_attached`
- Edge: GM machine only; one record event

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `program` | `String` | required |  |
| `seat` | `String` | required |  |
| `at_s` | `i64` | required |  |

## `detach_program`

Stop the program on `address`. GM machine only.

- trivial, writes (shared); touches system, record, GM only
- Answers: `program_detached`
- Edge: GM machine only; one record event

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `at_s` | `i64` | required |  |

## `programs_step`

One tick for every running program at `at_s`: follow transitions, then sense through the seat's audience, pick and send the state's intent; then run the rules so its effects land. GM machine only.

- light, writes (shared); touches system, flights, known, record, session, GM only
- Answers: `programs_stepped`
- Edge: GM machine only; per running program (at most the campaign's limit) one scene, a few conditions and one intent, then a rules step

| argument | type | | what |
|---|---|---|---|
| `at_s` | `i64` | required |  |

## `codes`

Game-system codes (handoff 7A part 1) for every body at or under `scope` at `at_s`, read by a pack's code sheet (`sheet`, or the first one in the stack): each digit with its why, the lines (a UWP), and the rule groups (trade codes, zones). Count digits count bodies in the same system. Read-only; GM machine (it reads every fact).

- light, reads, GM only
- Answers: `codes`
- Edge: GM machine only; one classification per digit per body, rules per body, linear in the system

| argument | type | | what |
|---|---|---|---|
| `scope` | `String` | required |  |
| `sheet` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |

## `import_sector`

Import a community sector file (handoff 7A part 4) into the open universe through a code sheet: UWP lines, legacy SEC or T5 tab-delimited text (`format`: `t5_tab`, `sec`, `uwp_lines`; detected when left out). Without `apply` it is a preview and changes nothing; with it every world becomes authored events at `at_s` (one for its facts, one more for any impossible ones, kept and marked), so the import can be undone and replayed.

- light, writes (shared) when `apply` is given; otherwise reads; touches sky, system, record, GM only
- Answers: `sector_import`
- Edge: GM machine only; one code-sheet plan per world line; with grow, up to 6 pinned formation runs per world (heavy for a whole sector)

| argument | type | | what |
|---|---|---|---|
| `text` | `String` | required |  |
| `format` | `Option<String>` | optional |  |
| `sheet` | `Option<String>` | optional |  |
| `apply` | `bool` | optional |  |
| `grow` | `bool` | optional | With `apply`: grow each world's whole system first (formation pinned to the coded main world, giant and belt counts searched), adopt it, and write the coded facts on the grown main world. |
| `metadata` | `Option<String>` | optional | The sector's metadata XML (name, subsectors, routes). Its routes between two imported worlds become links (`set_link`, kind the route's type, source "import_sector"); routes reaching another sector, or a hex with no world, are listed as left out. |
| `route_audience` | `Option<serde_json::Value>` | optional | Who knows the imported routes (as `set_link`'s `audience`; absent: the GM only, until the GM tells the players). |
| `route_tier` | `Option<String>` | optional | The routes' "Known to" rung (as `set_link`'s `tier`). |
| `at_s` | `i64` | required |  |

## `roll_profile`

A pack's rolled profile (WBH part 2, `provides.other.rolls`) for one world: each step's dice, drawn from the universe's seed (the same on every device), read against the world's codes on the program's sheet. A code set by hand is kept unless `reroll`. Without `apply` it is a preview; with it the results become one authored event at `at_s`, each code beside a `roll.<program>.<step>` fact saying how it was rolled. GM machine only.

- light, writes (shared) when `apply` is given; otherwise reads; touches system, record, GM only
- Answers: `profile_rolled`
- Edge: GM machine only; one code reading of one world, then a few dice

| argument | type | | what |
|---|---|---|---|
| `program` | `String` | required |  |
| `body` | `String` | required |  |
| `reroll` | `bool` | optional |  |
| `apply` | `bool` | optional |  |
| `at_s` | `i64` | required |  |

## `export_sector`

Write a campaign's mapped systems (those with `map.hex`) at or under `scope` as a sector file (`format`: `t5_tab`, `sec`, `uwp_lines`): each system's main world (the body carrying `provenance.code`, or tagged `main_world`) read through the code sheet at `at_s`.

- light, reads, GM only
- Answers: `sector_export`
- Edge: GM machine only; one code reading per mapped system

| argument | type | | what |
|---|---|---|---|
| `scope` | `String` | required |  |
| `format` | `String` | required |  |
| `sheet` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |

## `sector_map`

The hex map's worlds (handoff 7A part 4): each mapped system (`map.hex`) at or under `scope`, its main world read through the code sheet (`sheet`, or the first in the stack) at `at_s`. Read only; GM machine.

- light, reads, GM only
- Answers: `sector_mapped`
- Edge: GM machine only; one code reading per mapped system

| argument | type | | what |
|---|---|---|---|
| `scope` | `String` | required |  |
| `sheet` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |

## `home_galaxy`

GZ12: the universe's home galaxy, one of the web's own catalogued haloes: the GM's choice (`set_home`) if made, else the halo that best fits the cosmology pack's home wish, searched cell by cell outward from the origin cell. Worked out once per universe; read only.

- medium, reads
- Answers: `home_galaxy`
- Edge: the first time per universe, searches the halo cells round the origin for the best fit to the home wish (1 to 125 cells of big haloes, about 0.005 to 0.4 s native), then kept; read only

## `set_home`

GZ12 "Make this home": choose another catalogued halo (`…/cell:x.y.z/halo:n`) as the universe's home, written as one record event; `halo` absent or null returns to the web's own choice. Every op that reads the campaign's galaxy follows it. GM machine only.

- medium, writes (shared); touches sky, system, record, GM only
- Answers: `home_set`
- Edge: GM machine only; reads the chosen halo's cell to check it, then one record event

| argument | type | | what |
|---|---|---|---|
| `halo` | `Option<String>` | optional |  |

## `star_slot`

GZ13: a system's star slot, the drawn star of the home galaxy it stands for (given at adoption, or the GM's move), with where it is, what of it is authored over the drawn star, and advice where the authored star is unusual for that birthplace. Read only.

- medium, reads
- Answers: `star_slot`
- Edge: reads the home galaxy's stars (kept per universe) and one origin reconstruction; read only

| argument | type | | what |
|---|---|---|---|
| `system` | `String` | required |  |

## `set_star_slot`

GZ13 "Move it": give a system another drawn star as its slot (`…/halo:n/cell:x_y_z/sys:f<frame>k<slot>`), or with `star` absent look again as at adoption. The old slot's star goes back to the fill. GM machine only.

- medium, writes (shared); touches sky, system, record, GM only
- Answers: `star_slot_set`
- Edge: GM machine only; draws the chosen star (or searches up to 343 cells of 10 pc round the Sun's place), then two to three record events

| argument | type | | what |
|---|---|---|---|
| `system` | `String` | required |  |
| `star` | `Option<String>` | optional |  |

## `site_history`

GZ13: what a system's star slot has lived through, from its birth (or `from_myr`) to now (or `to_myr`), galaxy time in Myr: supernovae, kilonovae, gamma-ray bursts, nucleus episodes, close passes of other stars and spiral-arm crossings on the star's own path (G6). Read only.

- heavy, reads
- Answers: `site_history`
- Edge: the event layer along the slot star's path over the window: every cell the path passes within reach of, per time bin; read only

| argument | type | | what |
|---|---|---|---|
| `system` | `String` | required |  |
| `from_myr` | `Option<f64>` | optional |  |
| `to_myr` | `Option<f64>` | optional |  |

## `read_galaxy_events`

TF2: the home galaxy's supernovae, kilonovae and gamma-ray bursts between `from_myr` and `to_myr` (galaxy time, Myr), in a sphere of `radius_pc` round `centre_pc` (the galaxy's frame at the window's middle, pc) or, with no centre, the whole disc. Each burst names the charted worlds its jets point at. More than `limit` expected events (default 20,000) returns the expected counts alone, for a glow by rate. `kinds` narrows it to some of core_collapse, type_ia, kilonova, gamma_ray_burst (bursts alone skip the supernova draw, so a long window is cheap). Read only.

- heavy, reads
- Answers: `galaxy_events_read`
- Edge: the nested event draw over the window and region: a whole disc's first read about a fifth of a second natively, then about a tenth per read of up to 100,000 years (space weights kept per galaxy); refuses windows that run backwards; past `limit` expected events, counts only

| argument | type | | what |
|---|---|---|---|
| `from_myr` | `f64` | required |  |
| `to_myr` | `f64` | required |  |
| `centre_pc` | `Option<[f64;3]>` | optional |  |
| `radius_pc` | `Option<f64>` | optional |  |
| `limit` | `Option<u64>` | optional |  |
| `kinds` | `Option<Vec<String>>` | optional |  |

## `place_chain`

GZ2: one read for the whole chain of places, from the cosmic web down to `address` (a system, a body in it, or with `lat_deg` and `lon_deg` a site on a body) at campaign time `at_s` (default the campaign's now): each rung's target with its position, velocity, natural size and orientation in its parent's frame, and honesty marks. Read only.

- medium, reads
- Answers: `place_chain`
- Edge: reads the home galaxy (kept per universe), the slot star's orbit and the system's orbits at three times; read only

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `at_s` | `Option<i64>` | optional |  |
| `lat_deg` | `Option<f64>` | optional |  |
| `lon_deg` | `Option<f64>` | optional |  |

## `halo_cell`

G2 for V9's cluster map: one halo cell (8 Mpc a side at pack defaults) of the open universe, its haloes biggest first down to `min_mass_msun` (default 1e10, the catalogue floor), at most `limit` (default 300), with the mass function they were drawn from. Read only.

- medium, reads
- Answers: `halo_celled`
- Edge: one cell's haloes drawn from the mass function, each placed on the web and given a growth history and mergers (about 0.1 to 1 s native)

| argument | type | | what |
|---|---|---|---|
| `cell` | `Option<[i64;3]>` | optional |  |
| `min_mass_msun` | `Option<f64>` | optional |  |
| `limit` | `Option<u32>` | optional |  |

## `read_cell_events`

TF3: one halo cell's galaxies' supernovae, kilonovae and gamma-ray bursts between `from_myr` and `to_myr` (universe time, Myr), the biggest `galaxies` (default 300) above `min_mass_msun` (default 1e10), each from its own history. A burst is a burst only when home lies in one of its jets. More than `limit` expected events (default 20,000) returns the counts and rates alone, for a glow by rate. The home galaxy is named and left to `read_galaxy_events`. Read only.

- heavy, reads
- Answers: `cell_events_read`
- Edge: one halo cell's galaxies grown (kept per world) and each one's events drawn over the window by halves of time; past `limit` expected events, counts and rates only

| argument | type | | what |
|---|---|---|---|
| `cell` | `Option<[i64;3]>` | optional |  |
| `from_myr` | `f64` | required |  |
| `to_myr` | `f64` | required |  |
| `min_mass_msun` | `Option<f64>` | optional |  |
| `galaxies` | `Option<u32>` | optional |  |
| `limit` | `Option<u64>` | optional |  |
| `kinds` | `Option<Vec<String>>` | optional |  |

## `matter_budget`

DM3: one halo cell's matter ledger today: dark matter in catalogued haloes, in haloes below the catalogue floor and never collapsed; ordinary matter as stars, cold gas, hot halo gas, thrown-out gas, black holes and gas between galaxies; and the cell's volume and matter by web environment. Read only.

- medium, reads
- Answers: `matter_budgeted`
- Edge: one cell's haloes, G3 once per half dex of halo mass, the mass function below the catalogue floor and the cell's environments (about 0.1 to 1 s native)

| argument | type | | what |
|---|---|---|---|
| `cell` | `Option<[i64;3]>` | optional |  |

## `star_cell`

G5 through the kernel (night sky design, Y7a): one 10 pc star cell of the campaign's galaxy at `t_myr` (default the campaign's now), its fill as today's rules draw it and the campaign's promoted stars read back as stored. With no `cell`, the cell at the Sun's radius. Read only.

- medium, reads
- Answers: `star_celled`
- Edge: grows the campaign's galaxy, then draws one 10 pc cell (tens of systems) with its pins; read only

| argument | type | | what |
|---|---|---|---|
| `cell` | `Option<[i64;3]>` | optional |  |
| `t_myr` | `Option<f64>` | optional |  |

## `local_stars`

LG1 (the Local galaxy map, parity F1): every star system within `radius_pc` (default 15, at most 50) of a centre at `t_myr` (default the campaign's now), where it is from the centre and its velocity against the centre (km/s), from each star's own orbit in closed form. The centre is a campaign system (at its star slot), a star's address, a galactic position, or (none) the Sun's radius. The campaign systems in `systems` are placed at their star slots. Nearest first, at most `limit` (default 5,000). Read only.

- medium, reads
- Answers: `local_stars_read`
- Edge: grows the campaign's galaxy, then walks the count tree out to the reach (about 1,500 systems at 15 pc near the Sun), each with its orbit's velocity; read only

| argument | type | | what |
|---|---|---|---|
| `centre` | `Option<String>` | optional |  |
| `position_pc` | `Option<[f64;3]>` | optional |  |
| `radius_pc` | `Option<f64>` | optional |  |
| `t_myr` | `Option<f64>` | optional |  |
| `systems` | `Option<Vec<String>>` | optional |  |
| `limit` | `Option<u32>` | optional |  |

## `sky_from_here`

Y2 (night sky design 4.3): the stars seen from a place at a time down to a limiting magnitude. The observer is a star system's address, or a galactic position in pc, or (neither) the Sun's radius. Each luminosity class is walked through the count tree inside the distance where its brightest member reaches the limit; each star found gets band magnitudes through its own dust column and is kept when it reaches the limit in `band` (default V). `cone` narrows the sky to a field. Read only.

- medium, reads
- Answers: `sky`
- Edge: grows the campaign's galaxy, walks the count tree inside each class's visibility radius and gives each star found its magnitudes through dust; read only

| argument | type | | what |
|---|---|---|---|
| `observer` | `Option<String>` | optional |  |
| `position_pc` | `Option<[f64;3]>` | optional |  |
| `t_myr` | `Option<f64>` | optional |  |
| `limit_mag` | `Option<f64>` | optional |  |
| `band` | `Option<String>` | optional |  |
| `bands` | `Option<Vec<String>>` | optional |  |
| `cone` | `Option<SkyCone>` | optional |  |
| `max_stars` | `Option<u32>` | optional | Most stars listed, brightest first (default 20,000, the phone tier of ruling 12; desktops ask 200,000). A cut list says `truncated` and gives `kept_to_mag`, the faintest star kept: ask `sky_glow` with that limit and the stars cut off are in the glow. |
| `galaxies` | `Option<bool>` | optional | Y4: the other galaxies too (default true). |
| `stars` | `Option<bool>` | optional | The stars (default true); false gives galaxies only. |
| `satellite_paths` | `Option<bool>` | optional | GZ6: with the galaxies, every one of home's satellites' paths since infall, in `galaxy_walk.satellites.paths`, and the group's edge in `galaxy_walk.group_edge` (default false). |
| `galaxy_light` | `Option<bool>` | optional | GZ15b: the galaxies' light (default true). False lists every galaxy in reach nearest first with its place, drift, type and masses only: no magnitudes, colours or dust, and no `limit_mag` cut. The coarse picture of Galaxies nearby. |
| `min_halo_msun` | `Option<f64>` | optional | GZ15b: galaxies in haloes lighter than this (solar masses) are left out before they are grown (default none). |
| `galaxy_reach_mpc` | `Option<f64>` | optional | GZ15b: list galaxies out to this distance from home (Mpc), at most the sky's own reach (the default). Fewer halo cells are read, which is most of a first read's cost. |
| `points` | `Option<bool>` | optional | Y5b: the stars as columns for drawing (default false): `points` in place of `stars`, each column one number a star (address, galactic direction, distance, light time, temperature, luminosity, double or not, Vega magnitude per band), about a tenth of the bytes; with `sun_mag`, the Sun at 1 au in each band (the exposure's white), and `system_frame` when the observer is a system. |
| `nebulae` | `Option<bool>` | optional | Y5n1: the glowing regions round hot young stars too (default false), in `nebulae`, brightest first, with `nebula_walk`. Each is made from the stars that light it (sky nebulae design): where it is, how far, its glow and its blue haze as an eye magnitude and a linear colour, angular radii of the glow and of its dusty shell, the shell's V extinction, and why. |
| `part` | `Option<u8>` | optional | One eighth of the stars (0 to 7, default all): those whose 10 pc cell's centre lies in octant `part` round the observer (bit 0 x, bit 1 y, bit 2 z at or past the observer's, in the star grid). The eight parts together list exactly the stars one ask lists, each in one part, so a long picture read is asked as eight short ones and a click or an edit never waits long behind it. Stars only: not with `galaxies` or `nebulae`; `counts` and `max_stars` apply to the part. |

## `sky_glow`

Y3: the glow of every star the sky draw does not show, as a HEALPix map (RING order, galactic l and b from the observer) per passband: each class's light beyond the distance it is drawn to, plus the stars inside it too faint for the limit, dimmed by the dust in front. Ask it with the same `limit_mag` and `band` as `sky_from_here` and the two add up to the whole sky. `nside` a power of two up to 64 (default 32). Read only.

- medium, reads
- Answers: `sky_glowed`
- Edge: integrates the light of the undrawn stars and the dust in front along every HEALPix pixel of the sky (nside 32: 12,288 lines of 96 steps); read only

| argument | type | | what |
|---|---|---|---|
| `position_pc` | `Option<[f64;3]>` | optional |  |
| `t_myr` | `Option<f64>` | optional |  |
| `limit_mag` | `Option<f64>` | optional |  |
| `band` | `Option<String>` | optional |  |
| `bands` | `Option<Vec<String>>` | optional |  |
| `nside` | `Option<u64>` | optional |  |

## `plan_voyage`

Voyages between stars (V8 part 3): the cheapest chain of legs for one ship from a star system `from` to `to`, or with no `to` the nearest system not in `visited` (ties go to the shorter path, then to the one farther from `home`). Legs are jumps (the ship's jump drive, a pack rule) or flights there for real (special relativity). `known_fuel` maps system addresses to the fuel the crew knows of there; `surveyed` lists systems known to be dry; `sensed_fuel` gives the odds (0 to 1) of fuel where the ship's sensors have looked (else the star's own giant-planet odds); `gambles` lets a plan hope for fuel in unsurveyed systems at odds above the pack's floor. `minimise` is `home_time`, `ship_time`, `fuel` or `legs`. Inside one system (a `fixture`, `nav` or `system` given) the places are its bodies and belts and the legs are NAV's courses with their windows. Read only; refusals come back in words.

- medium, reads
- Answers: `voyage_planned`
- Edge: between stars: draws the star cells around the start and the destination (up to 125), then searches legs with fuel carried; in a system: one NAV course plan per place per step (about 0.1 to 2 s native); read only

| argument | type | | what |
|---|---|---|---|
| `from` | `String` | required |  |
| `to` | `Option<String>` | optional |  |
| `home` | `Option<String>` | optional |  |
| `ship` | `serde_json::Value` | required |  |
| `minimise` | `Option<String>` | optional |  |
| `visited` | `Option<Vec<String>>` | optional |  |
| `known_fuel` | `Option<std::collections::BTreeMap<String,Vec<String>>>` | optional |  |
| `sensed_fuel` | `Option<std::collections::BTreeMap<String,f64>>` | optional |  |
| `surveyed` | `Option<Vec<String>>` | optional |  |
| `gambles` | `Option<bool>` | optional |  |
| `fixture` | `Option<String>` | optional | In-system voyages (part 3b): give one of a NAV `fixture`, an inline `nav` system or an adopted `system` (read at `at_s`, with `ports`), and `from` and `to` are bodies (or `belt:<name>`). |
| `nav` | `Option<serde_json::Value>` | optional |  |
| `system` | `Option<String>` | optional |  |
| `at_s` | `Option<i64>` | optional |  |
| `ports` | `Option<Vec<String>>` | optional |  |
| `depart_s` | `Option<f64>` | optional |  |
| `links` | `Option<Vec<serde_json::Value>>` | optional | Links the crew may use beyond the record's (sse-nav `Link`s), and whether every leg must run along one. The record's links come in as `audience` knows them (absent: the GM). |
| `only_links` | `Option<bool>` | optional |  |
| `audience` | `Option<String>` | optional |  |

## `promote_star`

Make a fill star permanent: its whole drawn description (address, cell, frame and slot, birth, mass, companions, abundances, orbit) is written to the record, so no later change to the fill rules can move or change it (Y7a). Promoting a pinned star again writes nothing. GM machine only.

- medium, writes (shared); touches sky, system, record, GM only
- Answers: `star_promoted`
- Edge: GM machine only; draws the star once and stores its whole description in the record

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |

## `keep_thing`

Keep a stub through the one collapse engine (R0): it is written to the record once, as one record shape at every level, and read back from then on, never redrawn. `reason` is why: `look` (only where the level keeps on a look, as stars do), `name`, `visit`, `scan`, `edit`. Keeping again for a reason already held writes nothing. Stars only so far.

- medium, writes (shared); touches sky, system, record, GM only
- Answers: `thing_kept`
- Edge: GM machine only; draws the stub once and stores it as one engine record; again for a held reason writes nothing

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `reason` | `String` | required |  |

## `campaign_tags`

The campaign's own tag declarations (TG1), in the shape of a pack's `provides.other.tags`: tags the GM typed freely join it on first use.

- light, reads
- Answers: `campaign_tags_listed`
- Edge: reads the campaign's own tag declarations from the record

## `read_matter`

The master data sheet (MP1, `provides.reference`): with `table` and `id`, one row with its sources, the packs that set it and its worked-out values; with `id` alone, the first table holding it; with neither, every table's row ids. Read-only, any seat.

- light, reads
- Answers: `matter`
- Edge: reads the master data sheet loaded with the stack; nothing is worked out but molar mass

| argument | type | | what |
|---|---|---|---|
| `table` | `Option<String>` | optional |  |
| `id` | `Option<String>` | optional |  |

## `phase_at`

The phase of a substance at a pressure and temperature (MP17, matter pack design section 4.3A), with the phase's row: read from the substance's phase table, or from its triple point and vapour curve when it has none. Read-only, any seat.

- light, reads
- Answers: `matter`
- Edge: one lookup in a table built at pack-build time (or the familiar three phases)

| argument | type | | what |
|---|---|---|---|
| `substance` | `String` | required |  |
| `p_pa` | `f64` | required |  |
| `t_k` | `f64` | required |  |

## `read_reach`

The reach report for a changed constant (MP1c, design section 7A.3): every block in exactly one of three groups. `follows` (a formula that reads the constant from the one handle), `estimated` (a table rescaled by a cited law) and `cannot_follow` (computed with the real constants). `value`, when given, is shown beside the stack's value. Read-only, any seat.

- light, reads
- Answers: `reach`
- Edge: reads the blocks' declared reach; nothing is computed

| argument | type | | what |
|---|---|---|---|
| `constant` | `String` | required |  |
| `value` | `Option<f64>` | optional |  |

## `dressing`

Dressing candidates (TG12, `provides.other.dressing`) for every world at or under `scope` at `at_s` (default now): what the stack's universe packs would place, each with its rule, template, where, explanation and the facts its condition read. Stored nowhere; held-off and adopted ones are left out. `orphans` lists placed objects whose pack or rule left the stack. GM machine only.

- light, reads, GM only
- Answers: `dressed`
- Edge: GM machine only; one condition per rule per world in the scope (a system: well under a millisecond each)

| argument | type | | what |
|---|---|---|---|
| `scope` | `String` | required |  |
| `at_s` | `Option<i64>` | optional |  |

## `adopt_dressing`

Adopt one dressing candidate: an authored object from its template under the world, marked with the pack, rule and candidate. GM only.

- light, writes (shared); touches system, record, GM only
- Answers: `created`
- Edge: GM machine only; one template creation

| argument | type | | what |
|---|---|---|---|
| `candidate` | `String` | required |  |
| `name` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |

## `hold_dressing`

Hold a dressing candidate off for its world (`held` false lets it back). Kept in the record. GM only.

- trivial, writes (shared); touches system, record, GM only
- Answers: `dressing_held`
- Edge: GM machine only; one record fact

| argument | type | | what |
|---|---|---|---|
| `candidate` | `String` | required |  |
| `held` | `Option<bool>` | optional |  |

## `name_sample`

Sample names from a scheme on the stack (NM1, naming design 4.12): up to 10,000 names for one kind at sample addresses from `start`, the first twelve with their faces and parts, and a digest of them all (the same on every device). Read-only, any seat; names never feed physics.

- light, reads
- Answers: `names`
- Edge: up to 10,000 keyed draws from one name scheme, each a few table picks; read only

| argument | type | | what |
|---|---|---|---|
| `scheme` | `String` | required |  |
| `kind` | `String` | required |  |
| `layer` | `Option<String>` | optional |  |
| `count` | `Option<u32>` | optional |  |
| `start` | `Option<u32>` | optional |  |
| `seed` | `Option<String>` | optional |  |
| `parent` | `Option<String>` | optional | The parent's name, for forms that follow it. |
| `facts` | `Option<BTreeMap<String,String>>` | optional | Facts as words, for forms that read them (`colour`: `red`). |

## `read_names`

The names at `address` (NM2, naming design 4.2): every layer's shown name with where it came from (`typed`, `fixed`, `drawn`), the scheme in force, its parts and faces, and under a typed name the one it would have otherwise. With `audience`, only the layers that audience's data view discloses there (a name is disclosed like any fact, as the field `name.<layer>`). Read-only.

- light, reads
- Answers: `names`
- Edge: one address's names, drawing its sibling group once per layer; read only

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `at_s` | `Option<i64>` | optional |  |
| `audience` | `Option<String>` | optional |  |

## `set_naming`

Set the scheme that names `layer` at `address` and beneath (only things of `kind`, when given), from `at_s` on (design 4.3). No `scheme` takes the setting away; an empty one means no names here. Names not yet fixed change at once. With `rename_fixed`, fixed names beneath that the new scheme now governs are renamed from it in the same event, dated `at_s` (the history keeps the old ones). GM only.

- light, writes (shared); touches system, record, GM only
- Answers: `authored`
- Edge: GM machine only; one authored event

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `layer` | `String` | required |  |
| `scheme` | `Option<String>` | optional |  |
| `kind` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |
| `rename_fixed` | `Option<bool>` | optional |  |

## `rename`

Type a name for `address` in `layer` (default `common`) from `at_s` on: plain text that always wins and never follows its parent. No `text` takes the typed name away, so the drawn or fixed name shows again ("follow the parent again"). GM only.

- trivial, writes (shared); touches system, record, GM only
- Answers: `authored`
- Edge: GM machine only; one authored event

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `layer` | `Option<String>` | optional |  |
| `text` | `Option<String>` | optional |  |
| `at_s` | `i64` | required |  |

## `fix_names`

Fix the drawn names at `address` and beneath from `at_s` on (design 4.4): their forms and parts are stored, so no later scheme version can change them. A name that clashes with one already fixed in the same system moves to its next draw. GM only.

- light, writes (shared); touches system, record, GM only
- Answers: `authored`
- Edge: GM machine only; draws the names under one address, one event

| argument | type | | what |
|---|---|---|---|
| `address` | `String` | required |  |
| `at_s` | `i64` | required |  |

## `pack_reports`

ND6 (new-physics demo 2.5): each pack's sources, fudge list (declared, plus every fitted or assumed Model number its flows and boxes hold) and reproduction report (published numbers beside the pack's, worked out when the stack loaded), for the stack in force or one pack of it. Read in a trial, it shows them before the pack is added. Read-only.

- trivial, reads
- Answers: `pack_reports`
- Edge: reads reports worked out when the stack loaded; read only

| argument | type | | what |
|---|---|---|---|
| `pack` | `Option<String>` | optional |  |

## `form_of_block`

A shipped block as a form a person can change (block editing design 10): its formula, every letter with the line it comes in on, the ports it keeps, and what the form cannot carry, in words. A block written in Rust has no form and says so. `box` is the id the edited working will take (default `local.<block's last word>`). Read-only: the edited form goes into a change set as `make block` then `fill`.

- light, reads
- Answers: `block_form`
- Edge: reads one block's formula entry; read only

| argument | type | | what |
|---|---|---|---|
| `block` | `String` | required |  |
| `r#box` | `Option<String>` | optional |  |

## `check_block`

Draft one physics block from a form and check it (the block creator; drive API design 4.7). `form` is one Equation: its worded name, its formula, and every letter with the line it comes in on (an input of the block, a Look up on the data sheet, or a Model number with its grade and source). The kernel turns it into an `sse.box/1` box and checks it against the stack in force exactly as a load would: units through the formula, every letter wired, the worked examples, the box's own tests. `doc` checks a box written by hand (or by Orac) the same way. Its id is `local.<name>`: `sse.`, `campaign.`, another maker's first word and an id already in the stack are refused, with a free name offered. Every problem is answered in words. Read-only: the box goes into a change set (`try_changes`).

- light, reads
- Answers: `block_checked`
- Edge: compiles one box and runs its worked examples; read only

| argument | type | | what |
|---|---|---|---|
| `form` | `Option<crate::block_maker::BlockForm>` | optional |  |
| `doc` | `Option<serde_json::Value>` | optional |  |

## `edit_flow`

Add, remove and rewire the nodes of a physics flow, publish a kind from it, or set a node's value (the physics creator; drive API design 4.7). The edits apply in order to the flow in force (a list of edits, never a whole copy of the flow); `boxes` are drafted boxes not yet in the stack, so a new node can use one. The answer is the edited flow, every problem in words (an unwired port, a unit that does not match, an unknown block, a kind two flows would publish), each change said in words, every node's ports with which are wired, each of the flow's own checks that no longer holds (with what it expected and what it now gives; never re-based silently) and, given `inputs`, each published value before and after with whether the world's own fact follows. Tests whose kinds the flow no longer publishes are dropped and named. Read-only.

- light, reads
- Answers: `flow_edited`
- Edge: compiles one flow and, given inputs, runs it twice; read only

| argument | type | | what |
|---|---|---|---|
| `flow` | `String` | required |  |
| `edits` | `Vec<crate::block_maker::FlowEdit>` | required |  |
| `boxes` | `Option<Vec<serde_json::Value>>` | optional |  |
| `inputs` | `Option<BTreeMap<String,InputSpec>>` | optional |  |

## `try_changes`

Check a whole change to the physics (`sse.changes/1` sets; block editing design 7.1). `adopted` are the sets already accepted, in order; `draft` is the one being written. The kernel builds `campaign.physics` from the packs below it plus the sets, one after another, exactly as a load will: each set's blocks and flow edits, then every drafted box and edited flow compiled, its examples and checks run, and one publisher per kind. Each set is answered in words. A set that does not apply (a problem, or one of the flow's own checks no longer holding) is reported and left out of the pack, never dropped from the list. `inputs` (by flow) give each published value before any set and after them all (the draft counted, applying or not, so the values preview it), with whether the world's own fact follows. A `fill` item gives a block a new working (a box keeping its contract): every flow is then checked against the library as the set leaves it. Read-only: the pack in the answer is what adopting would load.

- light, reads
- Answers: `changes_tried`
- Edge: compiles each touched flow and box once per set and runs their checks; read only

| argument | type | | what |
|---|---|---|---|
| `adopted` | `Vec<crate::block_maker::ChangeSet>` | optional |  |
| `draft` | `Option<crate::block_maker::ChangeSet>` | optional |  |
| `inputs` | `Option<BTreeMap<String,BTreeMap<String,InputSpec>>>` | optional |  |
| `campaign` | `Option<serde_json::Value>` | optional | The campaign's own pack as saved (`local.c-<campaign>`): the sets' physics is built into it. Absent: a pack `local.campaign`. |

## `atmosphere_advice`

ATMOS: advice on a world's air (editing design 11A). What the rock gives off from the mantle's redox ("the science expects"), how the hand-set air differs from it, the pairs in it that do not go together (E8) and how long they last, and one `set_authored_batch` for "Suggest an atmosphere". Reads the body's facts at `at_s` (absent: all of them); `facts` is laid over them (a draft mix). Advice only: nothing is written or refused. Read-only.

- light, reads
- Answers: `atmosphere_advised`
- Edge: two formula blocks and one equilibrium search (about 60 sweeps of 5 reactions); read only

| argument | type | | what |
|---|---|---|---|
| `body` | `String` | required |  |
| `at_s` | `Option<i64>` | optional |  |
| `facts` | `Option<serde_json::Value>` | optional |  |

## `read_catalogue`

RW3: read a catalogue (`sse.catalogue/1`, format spec `handover/design/SSE4-catalogue-format.md`) and preview it, before anything is applied: what it is, every source's credit in full, the price rule, the rows at each step, what the cut read, the first `limit` rows (default 20, at most 200) with each value's grade and source, and the rows it cannot place. Give `text` (the text form) or `packed_b64` (the packed form, base64). The cut is `min_size` (the catalogue's size unit: rows at or above it), or `rank` (the first `rank` rows), or neither (all). A packed file is read only to the cut. A catalogue with no credit, out of size order or with a value whose source is unknown is refused (code `catalogue_<reason>`). Read-only; needs no universe.

- light, reads
- Answers: `catalogue_read`
- Edge: linear in the rows above the cut (a packed file is decoded only to the cut); one SHA-256 per block read; read only

| argument | type | | what |
|---|---|---|---|
| `text` | `Option<String>` | optional |  |
| `packed_b64` | `Option<String>` | optional |  |
| `min_size` | `Option<f64>` | optional |  |
| `rank` | `Option<u64>` | optional |  |
| `limit` | `Option<u32>` | optional |  |

## `pace_ladder`

TP4 (time design sections 6 and 9): the pace ladder. Every process the stack declares (`provides.other.processes`, base-time) with its shape (line, stream, march), anchor, own time `tau_s` worked out at each reference subject from its block or Equation and the sheet in force (a march driven by another process follows its driver's; the campaign's record is paced by its own marks and has none), the marks it can publish, a march's grid, and the ops that read it; ordered fastest first. Declarations whose form is wrong are listed under `refused` with why. Read-only; needs no universe.

- trivial, reads
- Answers: `pace_ladder`
- Edge: one block or Equation run per declared subject; read only
