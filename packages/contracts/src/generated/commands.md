<!-- This file was generated from the kernel's op table (Request::TABLE, crates/sse-kernel). Do not edit it. -->

# Kernel commands

Every command the kernel answers, in declaration order, from its one declaration on its `Request` variant (`handover/how-to-add-an-op.md`). Send one as JSON with its name in `op`, for example `{"op": "hello"}`; the answer's `type` is one of those listed, or `error`.

- **Cost**: trivial, light, medium or heavy; a device below the class gets the edge note instead.
- **Reads** changes nothing a later call can see. A **write** names its door: `shared` changes the universe everyone shares and travels only as a logged write intent; `local` changes this machine's working state only; `opening` starts a universe. It names the scopes of state it **touches** (system, clock, sky, flights, stack, record, known, branches, jobs, session): a screen re-reads only when a write touches one of its scopes.
- **Needs**: who may ask it: `gm` (the game master), `seat` (anyone at the table) or a role.
- **Stability**: `settled` names and shapes outside callers may rely on; `settling` may still change; `internal` is the app's own.
- **Dates** on the wire are whole seconds from the universe's origin (`date (universe seconds)`); an offset from its parent's date says so.

## `hello`

The kernel's facts: its version, protocol, harness and draw algorithm, every op with its cost class, description and arguments (the op table), and the device tiers. Safe to send first, before any stack or universe.

- trivial, reads; needs seat; settling
- Answers: `hello`
- Edge: runs on every device

## `load_stack`

Load the pack stack every later call runs on: `packs` bottom to top, as `sse.pack/2` documents. Gives the stack's id and physics hash, or why it was refused.

- light, writes (opening); touches stack, system, sky, flights, known, record, clock; needs seat; settling
- Answers: `stack_loaded`, `stack_rejected`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `packs` | list of any JSON | required |  |

## `pack_fingerprint`

The one pack fingerprint (pack contract `sse.pack/2` section 5, `id@version#hex` of the canonical content hash) of each pack given, or of the loaded stack's packs, bottom first, when none are given. Saves key pack stubs on it; the store records it on publish.

- trivial, reads; needs seat; settling
- Answers: `pack_fingerprints`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `packs` | list of any JSON | optional |  |

## `plan_push`

Plan a push to the store (push to the store PS2, design section 4): from what was picked, follow every id the key table's `refers_to` rows name, and place each thing by its pack: in a pack that ships with the app it is used and never copied (`standard`); in a pack on Explorers it is named as a need at the version in use (`needs`); yours and unpublished, it comes along (`comes`); someone else's from a file, or nowhere, it stays, with why (`stays`). A picked key with no row goes only as a whole pack (`whole_only`). Looks in the stack's built-in packs, the packs given, and the campaign's own designs. With `make`, also makes the one `sse.pack/2` pack that would go, its fingerprint, and the old-to-new ids of a first push. Sends nothing.

- light, reads; needs seat; settling
- Answers: `push_planned`
- Edge: reads the stack's built-in packs that carry a key it follows

| argument | type | | what |
|---|---|---|---|
| `pick` | list of text | required | What was picked: things as `family/id` (`designs/alex.wayfarer`, `palette/parts/alex.ring`) or a whole pack as `pack:<id>`. |
| `packs` | list of any JSON | optional | Packs to look in besides the built-in ones, bottom first: each `{pack, place?}`, `pack` an `sse.pack/2` document and `place` one of `app`, `store`, `mine`, `file` (left out: read from its id: `sse.` app, `local.` and `campaign.` mine, else file). |
| `make` | any JSON | optional | Make the pack too: `{id, version, title?, summary?, licence?, maker?, fan_setting?, changes?, built_on?, figures?}`. |

## `open_universe`

Open a new, empty universe named `id` (its root address) from `seed` (any text), on the stack in force. Everything later in it is drawn from the seed and the authored chronicle, so the same seed and the same edits give the same universe on every device.

- trivial, writes (opening); touches stack, system, sky, flights, known, record, clock, branches, jobs, session; needs seat; settling
- Answers: `universe_opened`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `id` | text | required |  |
| `seed` | text | required |  |

## `set_caller`

Who asks from here on (the one permission check, `sse_core::access`): a seat `{seat, authority, audience, roles?}`. A kernel starts as the game master's; a player's session lowers it after opening, and it never goes back up: once lowered, only the same seat may be set again.

- trivial, writes (local); touches session, system, sky, flights, stack, record, known, branches, jobs, clock; needs seat; settling
- Answers: `caller_set`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `caller` | any JSON | required |  |
| `rules` | any JSON | optional | What this seat may send and what applies without asking (`may_send`, `auto_approve`, as the seat plan's seat), so `send_intent` judges the caller's own intents by the one rule. Absent: the GM sends anything, a player nothing. |

## `replay`

Apply one change the game master's machine already decided and logged (a player's screen replaying the GM's log, p2p.ts): `request` runs as the GM's. On a player's own machine this is a trust point the room guards (changes are taken from the GM's machine only); it gives no more than that machine could already do to itself.

- trivial, writes (local); touches system, clock, sky, flights, stack, record, known, branches, jobs, session; needs seat; settling
- Answers: `authored`
- Edge: the request's own cost

| argument | type | | what |
|---|---|---|---|
| `request` | Request | required |  |

## `set_authored`

Set one authored fact (`edit`: an address, a field, a value and the date it holds from), chronicled as one `authored.set` event. A tag set on keeps its exclusive group and joins the campaign's tags.

- trivial, writes (shared); touches system, record; needs gm; settling
- Answers: `authored`
- Edge: players send intents

| argument | type | | what |
|---|---|---|---|
| `edit` | AuthoredEdit | required |  |

## `set_authored_batch`

Many authored edits at one time, chronicled as ONE `authored.set` event (a paste on the Build desk is one undo step). The whole batch is refused if any address is outside the universe or any value is malformed. Impossible and possible edits go in separate batches. `evidence` is `authored` (the default) or `catalogued`, for facts entered from a published catalogue (the start sheet's Sol); a catalogued batch may hold no impossible edit. `source` is the citation, kept on the event and shown in `resolved_system`'s evidence.

- light, writes (shared); touches system, record; needs gm; settling
- Answers: `authored`
- Edge: one event for the whole batch

| argument | type | | what |
|---|---|---|---|
| `edits` | list of BatchEdit | required |  |
| `occurred_at_s` | date (universe seconds) | required |  |
| `evidence` | text | optional |  |
| `source` | text | optional |  |

## `withdraw`

Withdraw a subject and everything under it from `at_s` on (Undo of a paste, or removing a body): it drops out of scene, resolved_system and systems. Nothing is deleted; the history keeps the event. What went round it (K13, editing design 10A): `leave` them round its own host (the default, Alex 24 Nov 2026), `take` them too ("remove them too"), or `hand` them to `to`, keeping their motion (`keep`, default `motion`) or a tidy orbit. One event, so one step.

- trivial, writes (shared); touches system, record; needs gm; settling
- Answers: `authored`
- Edge: one authored event, nothing deleted

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `at_s` | date (universe seconds) | required |  |
| `others` | text | optional |  |
| `to` | text | optional |  |
| `keep` | Keep | optional |  |

## `restore`

Bring a withdrawn subject back from `at_s` on (Redo), with every fact it had.

- trivial, writes (shared); touches system, record; needs gm; settling
- Answers: `authored`
- Edge: one authored event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `at_s` | date (universe seconds) | required |  |

## `history`

Every chronicled event about the subject at `address` or anything under it, in order: id, kind, date, evidence and subjects.

- trivial, reads; needs seat; settling
- Answers: `history`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `changes` | true or false | optional | Also give each event's fact changes at exactly this address (the ship's Log names what a refit changed). Off by default, so the plain answer is unchanged. |

## `state_hash`

The hash of the universe's state at `at_s`, whole or for the subjects at or under `scope`: two devices agree on a state exactly when their hashes do.

- light, reads; needs seat; settling
- Answers: `state_hash`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `scope` | address | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `derive`

Run the stack's flow `flow` on `inputs` (each a value with an optional unit) and give every quantity it publishes, with the pack it came from.

- light, reads; needs seat; settling
- Answers: `derived`
- Edge: per flow: the flow's highest atom cost class applies

| argument | type | | what |
|---|---|---|---|
| `flow` | text | required |  |
| `inputs` | map | required |  |
| `world` | FlowWorld | optional | RB7: the world a flow that reads a climate is asked for. Its inputs of kind `climate.conditions` and `climate.key` are filled from it, so `inputs` holds only the flow's numbers. A number left out of `inputs` is the world's own fact, where the kernel knows it. |
| `at_s` | date (universe seconds) | optional | DM6: the campaign date the blocks are asked at (seconds on the campaign clock). A constant with a history on the sheet is read at that date; with none, the date changes nothing. Left out, the campaign's now. |
| `start` | text | optional | CT1: the start point (`flow_starts`) this run is made for, such as `page.built`. The flow must declare it. Left out: it only runs here, because somebody asked. |
| `thing` | text | optional | CT1: the address of the thing the run is for, so `flow_starts` can say when the flow last ran for it. |
| `facts` | map | optional | CT1: with `start`, what is known of the thing, by fact name (a number with its unit, a flag or a text; `parent.` for its host's). The flow's own condition is asked of these and of the inputs, and a value whose condition does not hold is left out and said in `held`. |

## `flow_starts`

What starts each physics flow: the list of start points, in words, and for each flow of the stack the ones it starts at. A flow that starts at none runs only when somebody asks. With `thing` (an address), also when each flow last ran for it under the physics in force.

- light, reads; needs seat; settling
- Answers: `flow_starts`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `flow` | text | optional | One flow; left out, all of them. |
| `thing` | text | optional | The address of the star or world to say the last run for. |

## `own_chains`

Runs the campaign's own physics chains that start at `start`, for every star and world of their kind, after the kernel's own work there. Gives the quantities they publish and, where one does not start, why. Reads a system, or the `things` given with their facts; changes neither.

- medium, reads; needs seat; settling
- Answers: `own_chains`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `start` | text | required | A start point (see `flow_starts`). |
| `system` | address | optional | The system to read. |
| `things` | list of OwnThing | optional | The things themselves, for a system the kernel holds no record of. |
| `thing` | address | optional | Only this star or world. |
| `at_s` | date (universe seconds) | optional | The date to read the system at; left out, its present. |

## `starts_preview`

Before a chain's start is changed: which stars and worlds it would start for with `starts` in place of the ones it has now, and which it starts for today, with the difference in words. Asks the conditions only; nothing is run and nothing is changed.

- medium, reads; needs seat; settling
- Answers: `starts_previewed`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `flow` | text | required | A flow of the stack, or the id of a chain not made yet. |
| `starts` | list of any JSON | required | The starts to try, as a flow document writes them: a start point's id, or `{"at", "when", "gives"}`. |
| `to` | text | optional | For a chain of one's own, the kind of thing it is to run for; left out, the kind it has, or any. |
| `sets` | list of text | optional | The facts it is to set, to say on how many things. |
| `system` | address | optional | The system to read. |
| `things` | list of OwnThing | optional | The things themselves, for a system the kernel holds no record of. |
| `at_s` | date (universe seconds) | optional | The date to read the system at; left out, its present. |

## `redo_world`

Works a star or world out from the start again (CT4): every result the kernel keeps to save time is dropped, so the next read of it runs the whole of its physics, and so does the next read of any other. The facts and the record stay as they are, so the same physics gives the same world.

- light, reads; needs gm; settling
- Answers: `world_redone`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `world` | text | required | The star or world. |

## `explain`

How the stack's flow `flow` arrives at the quantity `kind` for `inputs`: the steps, the blocks and the values on the way, in words.

- light, reads; needs seat; settling
- Answers: `explanation`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `flow` | text | required |  |
| `inputs` | map | required |  |
| `kind` | text | required |  |
| `world` | FlowWorld | optional | RB7: as `derive`. |
| `at_s` | date (universe seconds) | optional | DM6: as `derive`. |

## `draw`

One deterministic draw: number `counter` of the named `stream` at `address`, from the universe's seed, as 16 hex digits and a fraction in [0, 1). The same call gives the same draw on every device.

- trivial, reads; needs seat; settling
- Answers: `drawn`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `stream` | text | required |  |
| `counter` | integer | required |  |

## `branch`

Open a what-if branch of the universe named `label`, from the chronicle as it stands; edits on it (`branch_set`) change nothing else until it is committed or discarded. Gives the branch's id.

- trivial, writes (local); touches branches; needs seat; settling
- Answers: `branch_opened`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `label` | text | required |  |

## `branch_set`

Set one authored fact on the what-if branch `branch` (as `set_authored` on the main universe).

- trivial, writes (local); touches branches; needs seat; settling
- Answers: `authored`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `branch` | text | required |  |
| `edit` | AuthoredEdit | required |  |

## `branch_state_hash`

The hash of the what-if branch `branch`'s state at `at_s` (as `state_hash`).

- light, reads; needs seat; settling
- Answers: `state_hash`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `branch` | text | required |  |
| `at_s` | date (universe seconds) | required |  |

## `commit`

Keep the what-if branch `branch`: its edits join the universe's chronicle as of `at_s`, and the branch closes.

- trivial, writes (shared); touches system, record, branches; needs gm; settling
- Answers: `committed`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `branch` | text | required |  |
| `at_s` | date (universe seconds) | required |  |

## `discard`

Throw away the what-if branch `branch` and everything on it.

- trivial, writes (local); touches branches; needs seat; settling
- Answers: `discarded`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `branch` | text | required |  |

## `start_job`

Start a long job (`job`: a benchmark or a sweep), to run in budgeted steps with `step_job`. Gives the job's id and its total work units.

- trivial, writes (local); touches jobs; needs seat; settling
- Answers: `job_started`
- Edge: the job itself has a cost class by size

| argument | type | | what |
|---|---|---|---|
| `job` | JobSpec | required |  |

## `step_job`

Run up to `budget` work units of a job.

- light, writes (local); touches jobs; needs seat; settling
- Answers: `job_done`, `job_progress`
- Edge: budget bounds the work per call, so a step never blocks for long

| argument | type | | what |
|---|---|---|---|
| `job` | integer | required |  |
| `budget` | integer | required |  |

## `cancel_job`

Stop the job `job` and drop its work.

- trivial, writes (local); touches jobs; needs seat; settling
- Answers: `job_cancelled`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `job` | integer | required |  |

## `manifest`

The open universe's run manifest as it stands now (H5.6): the stack it runs on and the authored chronicle hash.

- trivial, reads; needs seat; settling
- Answers: `manifest`
- Edge: runs on every device

## `scene`

A scene (H6.7, H8.1): what `audience` has been shown of everything at or under `scope` at `at_s`, after the campaign's data views. `gm` is the GM seat. `data_view` shows every subject through that one view (a lens or a preview) instead of the grants.

- light, reads; needs seat; settling
- Answers: `scene`
- Edge: linear in the facts within the scope; any device builds its own scenes

| argument | type | | what |
|---|---|---|---|
| `audience` | text | required |  |
| `scope` | address | required |  |
| `data_view` | text | optional |  |
| `at_s` | date (universe seconds) | required |  |
| `observe` | any JSON | optional | A draft `provides.other.observe` setup to build with instead of the stack's (a preview before Apply). Nothing is recorded. |

## `atoms`

Describe the registered atoms (ports with quantity kinds, dimensions and valid ranges, parameters with defaults, ranges and descriptions, cost class, references, explain text), for editors and Orac. All of them, or only `ids`.

- trivial, reads; needs seat; settling
- Answers: `atoms`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `ids` | list of text | optional |  |

## `scan_toggle`

The Scanned button: flip `address` between the campaign's before and after views for `audience`. Chronicled; pressing again undoes. GM only.

- trivial, writes (shared); touches known, record; needs gm; settling
- Answers: `scan_toggled`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `audience` | text | required |  |
| `at_s` | date (universe seconds) | required |  |

## `grant`

Grant `audience` the data view `view` of `address` and everything under it, or with no `view` take the grant back. With `default`, `address` is the universe root and the view is the audience's starting view. One `observe.grant` event. GM only.

- trivial, writes (shared); touches known, record; needs gm; settling
- Answers: `granted`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `audience` | text | required |  |
| `view` | text | optional |  |
| `default` | true or false | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `known_to`

SV1: what each audience knows of `address` at `at_s` (absent: now): per audience the rung (the data view in force), the landmark (`gm_only`, `heard_of`, `known`), the thing's one-field exceptions, cover stories (SV5) and a future-dated change still waiting. With `field`, each landmark is that field's. `roles` are the audiences of roles the table has now; each gets a row after the record's own seats. GM only.

- trivial, reads; needs gm; settling
- Answers: `known_to`
- Edge: one scene of one address per audience

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `field` | text | optional |  |
| `roles` | list of RoleAudience | optional |  |
| `at_s` | date (universe seconds) | optional |  |

## `set_known`

SV1: set what `audience` knows: a thing's landmark (`landmark` null takes its own grant back) or, with `field`, one field's exception (null drops it). `scope` is `this` (the default), `children` (the thing and everything under it that has its own setting) or `{list: [addresses]}`. `from_s` is when the news reaches them (later waits on the campaign clock; earlier: known since). `told` with a `field` is a cover story (SV5): they are told its `value` in place of the true one, unmarked, until the field is next set or, with `until`, they hear of the thing at that address. What the table (`everyone`) is told, every seat with no setting of its own is told. ONE `observe.grant` event, so one undo. GM only.

- trivial, writes (shared); touches known, record; needs gm; settling
- Answers: `known_set`
- Edge: one grant event over the scope's addresses

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `audience` | text | required |  |
| `landmark` | text | optional |  |
| `field` | text | optional |  |
| `scope` | any JSON | optional |  |
| `told` | ToldInstead | optional |  |
| `from_s` | date (universe seconds) | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `undo_known`

SV1: put back what one `set_known` changed (its `undo` id), as one more dated event. GM only.

- trivial, writes (shared); touches known, record; needs gm; settling
- Answers: `known_set`
- Edge: one grant event

| argument | type | | what |
|---|---|---|---|
| `undo` | text | required |  |
| `at_s` | date (universe seconds) | required |  |

## `known_in`

SV1: for each audience, how many things at or under `bounds` stand at each landmark at `at_s` (absent: now), counted only over what the GM's scene holds (the table ledger, SV4). GM only.

- light, reads; needs gm; settling
- Answers: `known_counted`
- Edge: one scene of the bounds per audience

| argument | type | | what |
|---|---|---|---|
| `bounds` | text | required |  |
| `at_s` | date (universe seconds) | optional |  |

## `look_ahead`

Look ahead (T2): age a system to `target_myr` (the star's age, Myr) on a new chronicle branch and return its fate: dated transitions with their reasons, and the star and planets at every step. `system` is an `sse-time` SystemSpec (`tests/fixtures/time/solar-system.json` is one); its `system` address must be in the open universe. Settings come from the stack's `provides.other.time` unless `settings` is given. Nothing touches the main chronicle until `commit_look_ahead`; `discard` and `branch_state_hash` take the returned branch as for any branch.

- medium, writes (shared); touches branches; needs gm; settling
- Answers: `looked_ahead`
- Edge: GM edit: a Solar System run to a cold white dwarf is about 0.2 M work units; weak devices ask the GM machine

| argument | type | | what |
|---|---|---|---|
| `system` | any JSON | required |  |
| `target_myr` | number (million years) | required |  |
| `settings` | any JSON | optional |  |

## `set_system_age`

"Make this system this old, today" (top-level design 12.2 and 17.1): the campaign's now stays put and this system's star is made `age_myr` old at it (older or younger), by an authored `system.age_shift`. The kernel then works back one plausible birthplace and path for the star in the galaxy (a `system.origin` event, evidence resolved), unless the GM has pinned one (`origin.pinned`). `composition`: `follow` (default: its [Fe/H] becomes the gas of that birthplace, written as `star.metallicity_z`; the planets are not re-derived yet) or `keep` (birthplaces weighed by it, marked unusual when no birthplace of that age explains it). IMPOSSIBLE (allowed, stamped with why) only when no origin fits. GM machine only.

- medium, writes (shared); touches system, record; needs gm; settling
- Answers: `system_age_set`
- Edge: the campaign's galaxy grown once (about a second native) and a few hundred ring reads

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `age_myr` | number (million years) | required |  |
| `composition` | text | optional |  |

## `commit_look_ahead`

Commit a look-ahead branch (top-level design 12.2). `accept` names what accepting means, at star age `move_now_myr` (default the look-ahead's target): - `campaign_now`: "make this the campaign's now". The one campaign clock moves on by the years between, so every system is that much older; the branch is kept as this system's future. - `system_age`: "make this system this old, today". The clock stays; this star's birth moves earlier instead (the look-ahead is run again from the earlier birth, so its events fall before today), with a reconstructed origin as `set_system_age`. The default when only `move_now_myr` is given.

With neither, the branch is kept as history and nothing moves. (T2's per-system `system.now_year` is no longer written.)

- trivial, writes (shared); touches system, clock, flights, record, branches; needs gm; settling
- Answers: `committed`
- Edge: with accept system_age, the look-ahead again plus set_system_age

| argument | type | | what |
|---|---|---|---|
| `branch` | text | required |  |
| `accept` | text | optional |  |
| `composition` | text | optional | For `system_age`: `follow` (default) or `keep`, as `set_system_age`. |
| `move_now_myr` | number (million years) | optional |  |
| `write_back` | true or false | optional | Also write the aged state as facts under the usual field names (`orbit.semi_major_axis`, `orbit.eccentricity`, `orbit.inclination`, `body.engulfed`, the star's `body.mass`, `body.radius`, `star.effective_temperature`, `star.luminosity`, `star.phase`; SI), dated at the snapshot at or before `move_now_myr`, else the last. |

## `import_v3`

Import an SSE 3 save (the text of its `starmap.json` or `system.json`): the imported universe's facts and the difference report. With `reconstruct` (candidate histories to search, F9), each known system also gains a formation history solved around its planets, labelled reconstructed. Nothing is recorded in an open universe.

- light, reads; needs seat; settling
- Answers: `v3_imported`
- Edge: linear in the save; with reconstruct, heavy (a formation run per candidate history per system)

| argument | type | | what |
|---|---|---|---|
| `save` | text | required |  |
| `universe_id` | text | optional |  |
| `reconstruct` | integer | optional |  |

## `run_formation`

Generate one system through the single formation pipeline (F0 to F6, heat, F9 pins) and give every world its surface envelope (S0). The galaxy inheritance is either a cosmos `birth` (G0, read at `now_gyr`) or a patch `envelope`; neither means the stand-in solar neighbourhood. Nothing is recorded in an open universe.

- medium, writes (shared) when `from_star` is given; otherwise reads; touches system, sky, record; needs seat; settling
- Answers: `formation_ran`
- Edge: one formation pipeline run; with pins, one per candidate history

| argument | type | | what |
|---|---|---|---|
| `seed` | text | required |  |
| `system` | address | optional | Address of the system; default `u:generated/sys:0`. |
| `block` | text | optional | `modern` (default), `classic` or `classic-corrected`. |
| `birth` | any JSON | optional |  |
| `now_gyr` | number (billion years) | optional |  |
| `envelope` | any JSON | optional |  |
| `inherit_pins` | any JSON | optional |  |
| `star_pins` | any JSON | optional |  |
| `pins` | any JSON | optional | F9 `Pins`: worlds to honour, candidate histories to search. |
| `from_star` | text | optional | A drawn star of the campaign's galaxy (its system address, as `star_cell` lists it) to grow this system from: the kernel promotes it if it is not yet, the system's address becomes the star's, and the formation inherits the star's birth (`Stars::birth`: population, mass, age, metals) with `now_gyr` the galaxy's now plus campaign time elapsed, unless given. Not with `birth` or `envelope`. |

## `read_world_stack`

A body's world stack (`sse.world-stack/1`: shells, regions, features) with its depth ladder and physics notes, built from the body's own results for any world on the chart; a given `stack` is checked instead.

- light, reads; needs seat; settling
- Answers: `world_stack_read`
- Edge: one world's stack from its conditions, climate and core history, then validation, the depth ladder and a few atom evaluations

| argument | type | | what |
|---|---|---|---|
| `body` | text | optional |  |
| `stack` | WorldStack | optional |  |
| `branch` | text | optional | A what-if branch to read the world on instead of the main line, as in `resolved_system`. |

## `weather`

Weather from the rule-based weather block (weather track): `want` is `climate`, `systems`, `field` (a cube-sphere `tile` [face, level, x, y], `n` × `n` cells), `report`, `glint` (the sun's glint off the seas: slope variance and reflectance, EC2), `column` (descent hazards), `sound` or `place` (the weather card: now, the sea, outside, what is coming and the usual year), at `day` (days since the campaign epoch) and `lat`/`lon` where a place is needed. The world is a weather fixture by `world` label, given `conditions`, or a `body` of an adopted `system` (read at `at_s`, like `survey_surface`), whose conditions are built by the same function the surface's wear and cover use (W7a, one climate); `pins` are recorded or GM-authored systems to honour.

- light, reads; needs seat; settling
- Answers: `weather_read`
- Edge: rules and keyed draws only: a 16 x 16 field tile or a report is milliseconds on any device

| argument | type | | what |
|---|---|---|---|
| `want` | text | required |  |
| `world` | text | optional |  |
| `system` | address | optional |  |
| `body` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `conditions` | any JSON | optional |  |
| `day` | number | optional |  |
| `tile` | list of integer | optional |  |
| `n` | integer | optional |  |
| `lat` | number | optional |  |
| `lon` | number | optional |  |
| `half_km` | number (kilometres) | optional | `want: "patch"`: half the patch's width, km, round `lat`, `lon`. |
| `span_days` | number (days) | optional | `want: "flow"`: the span of days from `day` the table covers (0 to 60). |
| `pins` | list of any JSON | optional |  |
| `sources` | any JSON | optional | Smoke, ash and smog sources (volcanoes, eruptions, impacts, fires, industry), `sse_weather::aerosols::Sources`. |
| `block` | any JSON | optional | Which weather block, `{id, version, level}`; default the rule block. |
| `colour` | true or false | optional | `want: "field"` or `"patch"` on a giant: each cell also carries `seen_rgb`, its colour seen from above (linear sRGB as a reflectance, 0 to 1), worked out layer by layer from the gas mix, the decks and the hazes (picture quality P2). |
| `light_t_k` | number (kelvin) | optional | The light's black-body temperature for `colour`, K; default the Sun's. |
| `height_m` | number (metres) | optional | `want: "place"`: the height pressed on above the datum, m, and whether it is under the sea. Neither given: the band's own mix. |
| `sea` | true or false | optional |  |
| `ice` | true or false | optional | `want: "place"`: whether ice covers it. Ice below the datum of a world with a sea is that sea frozen over: the weather is on the ice, not at `height_m`, which is the sea's floor. |
| `branch` | text | optional | A what-if branch to read the world on instead of the main line, as in `resolved_system`. |

## `read_light`

Light from bodies (O2): each body's spectrum (own glow, reflected light, auroral radio, discs, coronae, radiators, transmitters, lamps) and its power in every band, from conditions (`sse_light::emit::Conditions`, keyed on conditions, never on kind). `fixture: "solar-system"` serves the Solar System; given `bodies` are described instead.

- light, reads; needs seat; settling
- Answers: `light_read`
- Edge: per body: one small flow run and about 2,000 Planck evaluations

| argument | type | | what |
|---|---|---|---|
| `fixture` | text | optional |  |
| `bodies` | list of Conditions | optional |  |

## `bake`

ER11a: bake a table for the renderer (`sse.table/1`, edits-reach design section 11) from the physics in force: `table` is its id (`"sse.light.disc"`), `subject` what it is baked for, and `tier` the renderer's quality tier, which picks its size. Kept by id, subject, size and physics hash. An unknown id lists the known ones. With `values: false` the numbers are left out (the hash still names them).

- light, reads; needs seat; settling
- Answers: `baked`
- Edge: per table: one block evaluation per node (about 34,000 at the medium size), kept by subject, size and physics hash

| argument | type | | what |
|---|---|---|---|
| `table` | text | required |  |
| `subject` | any JSON | optional |  |
| `tier` | text | optional |  |
| `values` | true or false | optional |  |

## `read_light_paths`

Light near a mass (XO2, XO3; exotic objects design 3.5): for each body and its far viewer, which bender applies, the sizes from the gravity blocks, the bend table's hash and layout, the feed (what falls onto it, through which flow, where its disc ends), the disc traced point by point as that viewer sees it, its light by band, and the viewer's clock rate and tide. Each of `bodies` is `sse_light::paths::PathsAsk`; `fixture: "black-holes"` reads design 3.4's three (a 10 Sun hole fed by a companion, a quasar, a starved galactic centre). `table: true` adds the bend table itself (fetch it once, keyed by its hash).

- light, reads; needs seat; settling
- Answers: `light_paths_read`
- Edge: per body: about 100,000 rays, each a bend-table read and one formula block, then band integrals; the bend table is worked out once per process

| argument | type | | what |
|---|---|---|---|
| `fixture` | text | optional |  |
| `bodies` | list of PathsAsk | optional |  |
| `table` | true or false | optional |  |

## `detect`

Sensing (O9): for each target (light given as `conditions` or a ready `light`, distance, dust as A_V, bright neighbours with their sky separation) and each sensor (band, aperture, noise, stare, threshold), whether it is detected, S/N, the stare needed and the range at which it would be. With `radar`, how far a radar sees by its echo against how far its pulse is heard.

- light, reads; needs seat; settling
- Answers: `detected`
- Edge: per target and sensor: two band integrals and closed-form noise

| argument | type | | what |
|---|---|---|---|
| `targets` | list of any JSON | required |  |
| `sensors` | list of Sensor | required |  |
| `radar` | Radar | optional |  |
| `range_bands` | list of RangeBand | optional | The setting's range bands (a measure, RK11): each detection's distance and range are labelled with them. |

## `read_air_optics`

Air optics (light track, for the renderer's sky): for each air (gas fractions by number, surface pressure, temperature, gravity), Rayleigh cross-section, scattering per metre and optical depth at `wavelengths_m` (default 680, 550 and 440 nm) and across the visible slices, with scale height and surface density.

- trivial, reads; needs seat; settling
- Answers: `air_optics_read`
- Edge: per air and wavelength: a few closed-form blocks

| argument | type | | what |
|---|---|---|---|
| `airs` | list of Air | required |  |
| `wavelengths_m` | list of number (metres) | optional |  |

## `light_through_gas`

Light through gas (ND2): each passage is a light (`light`, a light description, or `t_k`, a black body) and the gas it crosses (`layers` of temperature, depth and number density per sheet gas, and a `path_factor`: 1 for a glow seen straight on, 2 for light down to a cloud deck and back). Each gas's absorption (measured bands, pressure-widened lines, colliding pairs) comes from its row on the data sheet. Returns the light that comes out at `wavelengths_m` (default: the eye's), what each feature did, and the colour to the eye before and after.

- light, reads; needs seat; settling
- Answers: `gas_passed`
- Edge: per passage: a few formula blocks per wavelength per absorption feature, at the eye's 81 wavelengths and any asked for

| argument | type | | what |
|---|---|---|---|
| `passages` | list of any JSON | required |  |

## `read_bows`

Rainbows and halos (VP-L4): each of `items` is `{id, n | substance (+ wavelength_m), kind}` with `kind` "drop" (rain of a liquid of refractive index `n`: its bows) or "crystal" (ice-like crystals: their 22° and 46° style halos).

- trivial, reads; needs seat; settling
- Answers: `bows_read`
- Edge: per item: one or two formula blocks

| argument | type | | what |
|---|---|---|---|
| `items` | list of any JSON | required |  |

## `age_pair`

A pair of stars aged together (BX1): `node` is a star `{node: "star", address, mass_msun}` or a pair `{node: "pair", a, b, separation_au, eccentricity}` of nodes; the answer is its dated line from birth to `to_myr` (each star's phase, mass, radius and lobe fill; the orbit; the transfer; common envelopes, mergers, strippings, supernovae; what each planet in `planets` `{address, host, semi_major_axis_au}` ends up doing).

- light, reads; needs seat; settling
- Answers: `pair_aged`
- Edge: per pair: up to a few thousand steps of both life lines, a few formula blocks each

| argument | type | | what |
|---|---|---|---|
| `node` | Node | required |  |
| `to_myr` | number (million years) | required |  |
| `z` | number | optional |  |
| `planets` | list of PlanetIn | optional |  |
| `seed` | text | optional | BX2: keys where on the orbit a death falls and its kick ("sse4" if left out). |

## `read_novae`

BX4: the novae of a pair between two of its ages (Myr since its birth): `node`, `z` and `seed` as for `age_pair`, aged to `to_myr`; the answer is every span of novae with its recurrence and peak (absolute magnitude, light, days to fade three magnitudes), the first `limit` novae dated (100 if left out) and how many go off in all.

- light, reads; needs seat; settling
- Answers: `novae_read`
- Edge: per pair: its line aged as age_pair, then one pass over its rows

| argument | type | | what |
|---|---|---|---|
| `node` | Node | required |  |
| `from_myr` | number (million years) | required |  |
| `to_myr` | number (million years) | required |  |
| `z` | number | optional |  |
| `seed` | text | optional |  |
| `limit` | integer | optional |  |

## `pair_flow`

BX5: the flow between the stars of a pair at one of its ages (Myr since its birth): `node`, `z` and `seed` as for `age_pair`. For each pair in the tree, its lobe fills and inner Lagrange point; where one star is passing gas, the stream's path from L1, where it would settle into a ring, the disc (or the fed star's surface) it strikes, the hot spot there, and what the fed star does with the gas (BX4).

- light, reads; needs seat; settling
- Answers: `pair_flowed`
- Edge: per pair: its line aged as age_pair, then a few thousand steps of one stream and the feed's blocks

| argument | type | | what |
|---|---|---|---|
| `node` | Node | required |  |
| `age_myr` | number (million years) | required |  |
| `z` | number | optional |  |
| `seed` | text | optional |  |

## `pair_now`

GP5: the flow between the stars of pairs as they are now, from their facts and nothing else (no history): any pair, a hand-placed one included. Each star's lobe fill comes from its radius against its Roche lobe at periastron; a star overfilling its lobe passes gas at its `transfer_msun_yr` (the facts' `star.transfer_rate`) or, without one, the overflow block's rate. Answers as `pair_flow`, each star's surface drawn out by its partner in `shapes`.

- light, reads; needs seat; settling
- Answers: `pair_flowed`
- Edge: per pair: two lobe blocks, a surface of 1,200 directions, one stream and the feed's blocks

| argument | type | | what |
|---|---|---|---|
| `pairs` | list of PairNow | required |  |

## `read_white_dwarf`

B3a: a white dwarf's surface at its ages (Myr from the star's birth): the star's birth `mass_msun`, `z` (the kernel's default when left out), its `address` (its draws are keyed by it) and an optional `belt` `{mass_me, onset_myr?}` scattered onto it. The answer is `sse_time::white_dwarf::WhiteDwarfRead`: its hydrogen layer and lineage, then per age the gas on top, the traces (rubble, dredged carbon, mixed hydrogen), the pressure and density where the light leaves and the class read off those facts.

- light, reads; needs seat; settling
- Answers: `white_dwarf_read`
- Edge: per star: its life line, then a few formula blocks per age asked (64 at most)

| argument | type | | what |
|---|---|---|---|
| `mass_msun` | number | required |  |
| `z` | number | optional |  |
| `ages_myr` | list of number (million years) | required |  |
| `address` | address | required |  |
| `belt` | BeltIn | optional |  |
| `seed` | text | optional |  |

## `read_neutron_star`

B3c: a neutron star's spin and field at its ages (Myr from the star's birth): the star's birth `mass_msun`, `z`, its `address` (its birth spin and field are drawn keyed by it) and `seed`. The answer is `sse_time::neutron_star::NeutronStarRead`: radius, moment of inertia, birth period and field, then per age P, Pdot, spin-down power, characteristic age, light cylinder and whether it is still a radio pulsar. With `glitches {from_myr, years}` (at most 1000 years) it also lists the glitches in that window, each a dated jump in spin; with `bursts {from_myr, years, min_energy_j}` (at most 1000 years) the bursts and giant flares its decaying field gives out.

- light, reads; needs seat; settling
- Answers: `neutron_star_read`
- Edge: per star: its life line, then three formula blocks per age asked (64 at most)

| argument | type | | what |
|---|---|---|---|
| `mass_msun` | number | required |  |
| `z` | number | optional |  |
| `ages_myr` | list of number (million years) | required |  |
| `address` | address | required |  |
| `glitches` | GlitchWindowIn | optional |  |
| `bursts` | BurstWindowIn | optional |  |
| `seed` | text | optional |  |

## `read_scattering`

Phase tables per kind of particle (K-e): each of `items` is `sse_light::scatter::Particle` `{id, radius_m, wavelength_m, n and k | substance (+ phase), medium_n?, spread?, angles_deg?}`, worked by Mie theory.

- light, reads; needs seat; settling
- Answers: `scattering_read`
- Edge: per item: the Mie series, about x + 4x^(1/3) terms for each angle and each of up to nine sizes

| argument | type | | what |
|---|---|---|---|
| `items` | list of Particle | required |  |

## `read_shadow_light`

The colour of light inside a world's shadow (VP-L3): each of `items` is `sse_light::shadow::ShadowAsk` `{id, air {address, gases [{gas, fraction}], surface_pressure_pa, surface_temperature_k, gravity_m_s2}, radius_m, distance_m, star {teff_k, radius_m, distance_m}}`: starlight bent through the limb into the shadow.

- light, reads; needs seat; settling
- Answers: `shadow_light_read`
- Edge: per item: up to 128 grazing heights, each a gas passage on the eye's wavelengths

| argument | type | | what |
|---|---|---|---|
| `items` | list of ShadowAsk | required |  |

## `read_eclipse`

An eclipse seen from a place on the ground: each of `items` is `sse_light::eclipse::EclipseAsk` `{id, star {at_m, radius_m}, bodies [{at_m, radius_m, umbra?}], world_radius_m, air? {scale_height_m, tau}}`, places in metres east, north and up. It says how much of the star is hidden, the light left, and the sky's light left each way.

- light, reads; needs seat; settling
- Answers: `eclipse_read`
- Edge: per item: 96 looks of 12 pieces of air each, one flow run a piece and body

| argument | type | | what |
|---|---|---|---|
| `items` | list of EclipseAsk | required |  |

## `formation_record`

How a system in the open universe was made (the Formation screen, F10): a grown system's formation request, re-run through the same pure pipeline as `run_formation`. Read-only; an imported or authored system answers with no record and why.

- medium, reads; needs seat; settling
- Answers: `formation_record`
- Edge: one formation pipeline run for a grown system (as run_formation); none for an imported or authored one

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |

## `describe_star`

One star from the life line formation draws (K18, editing design section 9): `mass_msun` (0.0124 to 100), `age_yr` from birth and optional `feh` ([Fe/H], default 0). Read-only, no system, no events.

- trivial, reads; needs seat; settling
- Answers: `star_described`
- Edge: one star's life line: closed-form fits

| argument | type | | what |
|---|---|---|---|
| `mass_msun` | number | required |  |
| `age_yr` | number (years) | required |  |
| `feh` | number | optional |  |

## `star_zones`

The lines round one star (world histories design 2E, the system edit screen's strip): where its present light gives each of formation's condensation temperatures (rock, soot, water, CO2, CO), and the liquid-water zone's two edges. `luminosity_w` and `teff_k` are the star's now. Read-only, no system, no events. `offered` is a `water_zone` block the caller offers for a stack that has none (the shell offers the base climate pack's, as it offers the base atlas and names); a stacked pack's block always wins over it.

- trivial, reads; needs seat; settling
- Answers: `zones_read`
- Edge: seven distances, each a fixed bisection through two formula blocks and the light door

| argument | type | | what |
|---|---|---|---|
| `luminosity_w` | number (watts) | required |  |
| `teff_k` | number (kelvin) | required |  |
| `offered` | any JSON | optional |  |

## `fog_of_war`

Fog of war from sensors (RK14, Atomic Rockets plan section 17), the sums: each seat gives `seat`, its instruments (`sensors`, or `fit` `{tech, hull_length_m}` for the free default set), optionally `own` (its craft, for the "noticed out to here" ring) and `contacts` (`sse_sense::fog::Contact`: a craft read from its power flow, its distance, and when it was last seen). Each contact comes back `ink`, `dotted` or `unseen`; writing the marks as `observe.grant` events is the caller's.

- light, reads; needs seat; settling
- Answers: `fog_read`
- Edge: per seat, contact and instrument: one light description and one detection

| argument | type | | what |
|---|---|---|---|
| `seats` | list of any JSON | required |  |

## `read_limb`

The limb law (ND2 part 2b): how each disc's brightness and colour change from centre (`mu` 1) to edge (`mu` 0). A glowing disc gives `teff_k` (Eddington-Barbier in a grey atmosphere: the layer seen, its temperature, brightness per wavelength against the centre and the colour to the eye); a lit disc gives `minnaert_k` (one, or one per wavelength) and `mu0`, the sunlight's cosine.

- trivial, reads; needs seat; settling
- Answers: `limb_read`
- Edge: per disc and point: one formula block and a Planck sum at the eye's 81 wavelengths

| argument | type | | what |
|---|---|---|---|
| `discs` | list of any JSON | required |  |

## `effect_at_range`

Effect at range (RK12, Atomic Rockets plan section 13): each of `asks` is `sse_sense::reach::Ask`, a weapon (beam, burst or projectile), a target (its skin as a sheet material or a typed figure, its size and how hard it can dodge) and a distance. Returns what arrives, what the skin can take, the reading (in range, marginal, out of range), the chance of a hit from light lag, the distances where the reading changes for a ring, and a beam's load on the power ledger. Nothing is fired.

- light, reads; needs seat; settling
- Answers: `effects_at_range`
- Edge: per ask: a few formula blocks, and four bisections of about eighty steps for the rings

| argument | type | | what |
|---|---|---|---|
| `asks` | list of Ask | required |  |

## `hazard_map`

The Hazard map's reading (exotic objects design 3.8, XO18): how close a ship can go round a dangerous body, along a stated line ("equator", the magnetic equator's plane, or "poles"). Rows in three tones (heat, trapped belts, air, climbing out), safe bands, the Park and Dive marks with the hazard that set each, the totals for a pass, the belts' dose beside each moon, fixed marks. Each of `asks` is `sse_hazard::Ask` (body, its belts from `read_field`, ship, line); or `fixture: "solar-system"` with `body` ("jupiter" or "sol/jupiter") reads a measured Solar System body. With no ship, the stated stock ship stands in.

- light, reads; needs seat; settling
- Answers: `hazard_maps`
- Edge: per ask: a 400-point line of a few blocks each, and up to 400 passes of 2000 steps for the Dive

| argument | type | | what |
|---|---|---|---|
| `asks` | list of Ask | optional |  |
| `fixture` | text | optional |  |
| `body` | text | optional |  |
| `ship` | Ship | optional |  |
| `line` | text | optional |  |

## `read_spectrum`

Spectrum as it reaches an observer (O12): each target is one or more components (`conditions` as for `read_light`, or a ready `light` description), each with a line-of-sight speed; the observer gives the wavelength ranges its instruments cover (none: everything) and a resolving power. Returns flux samples with coverage, band fluxes, emission and absorption lines where they arrive, and readings (temperature from the peak, speeds, doubled lines) with Why.

- light, reads; needs seat; settling
- Answers: `spectrum_read`
- Edge: per target: the grid, band integrals and a 400-point peak scan per covered range

| argument | type | | what |
|---|---|---|---|
| `targets` | list of any JSON | required |  |
| `observer` | any JSON | optional |  |

## `read_activity`

Stellar activity (O10): for each star (conditions: mass, radius, power, temperature, age, and spin or a close companion's orbit), its activity level, cycle, spots and coronal X-rays, the state at `at_s` (default: the star's age), and, with `window`, its flares and mass ejections as keyed events, each ejection hitting or missing the star's `targets` by geometry. With `prominences` ({from_s, to_s}), each star's field and corona and the prominences alive in that window (SG6): cool gas held in its loops, or slung round a fast spinner.

- light, reads; needs seat; settling
- Answers: `activity_read`
- Edge: per star: a few block evaluations; flares are one draw per time bin per energy decade, capped at 2000 listed

| argument | type | | what |
|---|---|---|---|
| `stars` | list of any JSON | required |  |
| `seed` | text | optional |  |
| `at_s` | date (universe seconds) | optional | A date in seconds: a whole number is read exactly (TP1). |
| `window` | any JSON | optional |  |
| `prominences` | any JSON | optional |  |

## `read_light_curve`

A star's light now and its light curve (XO19, exotic objects design 15.2 to 15.5): for each of `stars` (`read_activity`'s star conditions plus `metallicity_z`, the Sun's when left out), whether a heat valve works in it (helium, iron or the slow iron valve, read off its temperature, light and metals), the modes it rings in with periods from its own mean density, their swing and shape, the star at `at_s` (default its age), its light now with every modulator, and with `from_s`, `to_s` and `samples` that many samples between. Each mode's phase at a date t is the fraction part of t / period + phase_offset (0 at its greatest heat); `light_curve` carries the first mode's period, swing and a date of phase 0 for readers that only draw.

- light, reads; needs seat; settling
- Answers: `light_curve_read`
- Edge: per star: about 700 formula block runs and 128 visible-band integrals to settle each mode, then one block run per mode and one band integral per sample (at most 4096)

| argument | type | | what |
|---|---|---|---|
| `stars` | list of any JSON | required |  |
| `seed` | text | optional |  |
| `at_s` | date (universe seconds) | optional | A date in seconds: a whole number is read exactly (TP1). |
| `from_s` | date (universe seconds) | optional |  |
| `to_s` | date (universe seconds) | optional |  |
| `samples` | integer | optional |  |

## `read_field`

What stops the wind at each body (MF6 part 1): for each of `bodies` (radius, dipole moment, air, the star's wind there, the host for a moon, conducting layers), the obstacle (own field, air or bare surface), the bubble's flaring, whether a moon sits inside, outside or crosses its host's bubble, and each layer's induced field. Conditions are handed in until MF2 publishes each world's field as facts, when `system` and `body` addressing joins. `fixture: "solar-system"` reads the Solar System's six magnetised planets as measured (`packs/base-sol`, `tests/fixtures/magnetic/measured-fields.json`, `crates/sse-field/data/sol-field.json`) and adds each one's `name` and `field` (reference radius, Gauss coefficients g10, g11, h11 in T, tilt, offset, polarity, grade and sources).

- trivial, reads; needs seat; settling
- Answers: `field_read`
- Edge: per body: a few closed-form blocks

| argument | type | | what |
|---|---|---|---|
| `bodies` | list of any JSON | optional |  |
| `fixture` | text | optional |  |
| `system` | address | optional | An adopted system: every planet read from its facts, each with a `glance` (what holds off the wind, bubble size, shielded or not, the ground's dose as a share of open space, belt extent, and whether the field is measured, computed, none or unresolved). |
| `at_s` | date (universe seconds) | optional |  |
| `storms` | list of StormAt | optional | Of an adopted system: the star's ejections that have reached its worlds (`read_activity` says which and when). While one blows past, its wind stands in for the everyday one, so the world's bubble shrinks and its aurora brightens and spreads; that world's answer carries the `storm`, with how long it lasts. |
| `branch` | text | optional | A what-if branch to read the world on instead of the main line, as in `resolved_system`. |

## `read_composition`

A body's elements (MP6): every element's kilograms, worked out on a click from the body's materials and the sheet (each element rides in the material it condenses with). `level` "orbit" (default) gives totals; "survey" also says where each is (core, mantle, crust, sea, air), with the same totals. `body` picks one world of `system`; left out, every world. No surface stage runs.

- trivial, reads; needs seat; settling
- Answers: `composition_read`
- Edge: per body: a few hundred multiplications over the sheet's elements

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `body` | text | optional |  |
| `level` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |

## `small_body`

SB2: one member of a system's belt, ring or cloud resolved into a definite body (makeup, type, rubble pile or monolith, single, contact or separated pair, spin, figure, weathering, history, and facts for the resource books, and its `place` on its orbit). Give `member` (`<cloud>/obj:<k>`), or `cloud` and `rank`; give neither for the bodies formation made before anyone looked (a shattered world's bared core). Nothing is stored.

- trivial, reads; needs seat; settling
- Answers: `small_body_is`
- Edge: one member: a few dozen draws and closed-form relations (the system's formation run is made once if missing)

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `member` | text | optional |  |
| `cloud` | text | optional |  |
| `rank` | integer | optional |  |
| `r_au` | number (AU) | optional | SB4: distance from the star for an icy body's activity, AU (where its orbit puts it, the answer's `place`, when left out). |

## `comet_light`

SB5: what an icy body looks like at a date: whether its ice is awake and what it gives off, and its coma, dust tail and gas tail as soft clouds of light. Any body with ice, a size, a mass and an orbit, round any star: a world of the record or a belt member by its address, or a body not in the record by giving its `facts`. Nothing is stored.

- light, reads; needs seat; settling
- Answers: `comet_lit`
- Edge: one body: the comet chain at fourteen moments of its past and a few hundred steps of falling dust

| argument | type | | what |
|---|---|---|---|
| `system` | address | required | The system it is in. |
| `body` | text | required | The body: a world's address, or a belt member's (`<cloud>/obj:<k>`). |
| `at_s` | date (universe seconds) | optional | The date (the campaign's now when left out). |
| `facts` | map | optional | Facts of a body that is not in the record, by name. With no date for its orbit it is at its closest to the star. |

## `belt_members`

R4: some of the bodies of a belt, disc or far cloud, the largest first, each worked out from its address alone (as `small_body`), and how much of the cloud's matter is still nobody's in particular. Name one (`rename`) or keep it (`keep_thing`) and it is a body of its system from then on, its mass out of the cloud. Nothing is stored here.

- light, reads; needs seat; settling
- Answers: `belt_members`
- Edge: up to a hundred members, a few dozen draws each (the system's formation run is made once if missing)

| argument | type | | what |
|---|---|---|---|
| `system` | address | required | The system it is in. |
| `cloud` | text | required | The belt's or cloud's address. |
| `from` | integer | optional | The first member wanted, counted from the largest (1 when left out). |
| `count` | integer | optional | How many (12 when left out, 100 at most). |

## `comets_near`

R4: the comets near their star at a date, and those due soon, without anyone having picked them; how many come, and from where; and the passing stars that send them. From the system's own far cloud, disc and planets, the galaxy's pull where it is, and the stars that go by (flow `sse.base.comet-supply`). Each is an address in its cloud, the same on every device: name it and it is real. Nothing is stored here.

- light, reads; needs seat; settling
- Answers: `comets_near`
- Edge: draws every comet alive at the date, a few thousand at most (the system's formation run and the home galaxy are made once if missing)

| argument | type | | what |
|---|---|---|---|
| `system` | address | required | The system. |
| `at_s` | date (universe seconds) | optional | The date (the campaign's now when left out). |
| `ahead_s` | integer (seconds) | optional | How far ahead one still to come counts, seconds (a year when left out, a century at most). |
| `most` | integer | optional | Most listed of each kind, near the star and still to come (3 when left out, 20 at most). |

## `ring_structure`

VP-R3: one ring, whole (sse-small ring.rs): its zones, the marks its moons leave (edges, gaps, density-wave trains), optical depth across it and its grains' colour from what they are made of. Give `ask` (sse-small `RingAsk` {key, variant, host {mass_kg, radius_m, j2?, flattening?, rotation_period_s?}, sculptors [{id, name, a_m, mass_kg}], ring {inner_m, outer_m, mass_kg?, makeup?, grain_radius_m?, contaminant?, zones [{name?, inner_m, outer_m, tau?, tau_range?, albedo?, share?, makeup?, contaminant?, contaminant_grain_m?, source?}]}, samples?, window?}); or `system` and `cloud` for a ring formation made (the kernel builds the ask from the run). `variant` 0 is the generator's pick; others are other plausible rings from the same inputs. Nothing is stored.

- trivial, reads; needs seat; settling
- Answers: `ring_structure_is`
- Edge: one ring: a few hundred resonance solves and four samples per profile pixel (4,096 by default)

| argument | type | | what |
|---|---|---|---|
| `system` | address | optional |  |
| `cloud` | text | optional |  |
| `ask` | any JSON | optional |  |
| `variant` | integer | optional |  |
| `samples` | integer | optional |  |
| `window` | list of number | optional |  |
| `branch` | text | optional | A what-if branch to read the world on instead of the main line, as in `resolved_system`. |

## `make_small_body`

SB2: a small body a GM adds by hand (the Add list), made of the system's own nearest cloud: `kind` asteroid, comet-nucleus, contact-binary or binary-pair, a `diameter_km` or `mass_kg`, at `a_au` (optional eccentricity `e`), living at `address`.

- trivial, reads; needs seat; settling
- Answers: `small_body_is`
- Edge: one body: the same as small_body on a one-member field

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `address` | address | required |  |
| `kind` | text | required |  |
| `diameter_km` | number (kilometres) | optional |  |
| `mass_kg` | number (kilograms) | optional |  |
| `a_au` | number (AU) | required |  |
| `e` | number | optional |  |
| `pair` | text | optional | RW16a, the small-body designer's pins (each optional; left out, the field decides): `pair` single, contact or separated; `makeup` mass shares of metal, rock, carbon and ice; `structure` rubble-pile, monolith or relaxed; one turn in `spin_hours`; `battered` 0 to 1 within its structure's relief range; a pair's `size_ratio`. A pin is never refused: the answer's `takes` says what an implausible one would need. In a system with no formation record the body is made of a designed field. |
| `makeup` | list of number | optional |  |
| `structure` | text | optional |  |
| `spin_hours` | number | optional |  |
| `battered` | number | optional |  |
| `size_ratio` | number | optional |  |

## `small_shape`

RW16a: the shape of any body below the size at which it pulls itself round (a small moon, an imported or catalogued asteroid), from its address, so it is the same lump on every device and in every view. Give what is known: `diameter_km`, `mass_kg` (with both, the makeup follows the bulk density), an `ice` share, `spin_hours`, `a_au`. The answer is the body as `make_small_body` makes it (single, never a pair) with `round` and `round_km`. Needs no formation record.

- trivial, reads; needs seat; settling
- Answers: `small_body_is`
- Edge: one body: the same as make_small_body, no formation run needed

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `address` | address | required |  |
| `diameter_km` | number (kilometres) | optional |  |
| `mass_kg` | number (kilograms) | optional |  |
| `ice` | number | optional |  |
| `spin_hours` | number | optional |  |
| `a_au` | number (AU) | optional |  |

## `read_inventory`

Natural resource inventory (TG11, MP8b): for each world of `system` (or `body`), the kilograms of each resource kind in `kinds` (pack kinds from `provides.other.resources`, or any element id or `h2o` straight from the sheet; left out, every pack kind) within the kind's reach (crust, sea, air, surface or whole), read off `read_composition` at Survey. No dice; no surface stage runs. With a `ship` (RF2), each world also says whether it could fill its tanks there (`refuel`: answer, how or why not, the most aboard in kg).

- trivial, reads; needs seat; settling
- Answers: `inventory_read`
- Edge: per body: read_composition at Survey, then one sum per kind

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `body` | text | optional |  |
| `kinds` | list of text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `ship` | ship (a template id, or a Ship) | optional |  |

## `read_photometry`

Magnitudes in photometric bands (night sky Y2, light side): for each of `stars` (a photosphere: `temperature_k` with `radius_m` or `luminosity_w`, and a sight line: `distance_m`, dust `a_v` and `r_v`), AB and Vega magnitudes per band, the dust's dimming per band, and colours with their dust excess. `bands` picks bands by id (U, B, V, R, I, J, H, Ks); empty means all. The sky draw uses the same path.

- trivial, reads; needs seat; settling
- Answers: `photometry_read`
- Edge: per star: one Planck evaluation and one extinction block per band

| argument | type | | what |
|---|---|---|---|
| `stars` | list of any JSON | required |  |
| `bands` | list of text | optional |  |

## `survey_planets`

Planet finding from afar (O13): one star, its planets, an observer (direction and distance), an instrument and a watch time. Returns what each method (transit, wobble, position wobble, direct imaging, timing) finds, with what players would measure and why. Mass from a wobble is the minimum mass, as in reality. GM-side: the planets are the truth the survey is run against.

- light, reads; needs seat; settling
- Answers: `planets_surveyed`
- Edge: per planet and method: closed-form signal and noise, no integration

| argument | type | | what |
|---|---|---|---|
| `survey` | any JSON | required |  |

## `read_nebulae`

Nebulae at a date (O3): planetary nebulae from stars' deaths (or given inputs), supernova remnants and star-forming glows, each a descriptor (shells, lobes, surroundings, lighting stars, light, decoration seed). Nebulae not yet born or already faded are listed in `absent`.

- light, reads; needs seat; settling
- Answers: `nebulae_read`
- Edge: per nebula: a few block evaluations; a remnant's fading date is a 200-step bisection

| argument | type | | what |
|---|---|---|---|
| `at_s` | date (universe seconds) | required |  |
| `seed` | text | optional |  |
| `deaths` | list of Death | optional |  |
| `planetary` | list of PnInput | optional |  |
| `remnants` | list of SnrInput | optional |  |
| `glows` | list of GlowInput | optional |  |
| `giants` | list of GiantInput | optional | Cool giants losing mass (`sse_nebula::outflow::GiantInput`): their dusty shells (O3b). |
| `young` | list of YoungStarInput | optional | Young stars still accreting (`sse_nebula::outflow::YoungStarInput`): their jets (O3b). |

## `adopt`

Bring a system into the open universe as facts: an SSE 3 save (`import_v3`, its text) or a formation run (`formation`, the same fields as `run_formation`; its `system` must be in the universe). The kernel runs the import or the pipeline itself, so the facts are the ones those ops return. One event per evidence class (an import mixes authored, catalogued and authored-impossible facts); the first carries the report (import) or the request and run summary (formation) and the others cite it. Dated `occurred_at_s` (default the universe origin).

- medium, writes (shared); touches system, sky, record; needs gm; settling
- Answers: `adopted`
- Edge: an import or one formation run, then one event per evidence class

| argument | type | | what |
|---|---|---|---|
| `import_v3` | text | optional |  |
| `formation` | FormationRequest | optional |  |
| `occurred_at_s` | date (universe seconds) | optional |  |

## `resolved_system`

One system as resolved now (or at `at_s`): its facts, a `SystemSpec` for `look_ahead`, an S0 surface envelope per world, and any S1 tiles asked for (GM machine: down to the fact floor). Formation-adopted systems use their run; imported or authored ones build the worlds from facts.

- medium, reads; needs seat; settling
- Answers: `system_resolved`
- Edge: a formation re-run for formation-adopted systems (cached), plus about 0.1 s per 256-sample tile; at most 24 tiles

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `at_s` | date (universe seconds) | optional |  |
| `tiles` | list of TileRequest | optional |  |
| `branch` | text | optional | A what-if branch (from `branch`) to resolve instead of the main line: the line it was cut from plus its own edits. Nothing is committed (editing design ED1: the exact answer on a pause). |
| `tiles_only` | true or false | optional | PQ0: answer with the tiles (and refusals) alone: no facts, evidence or surface records, and only the asked worlds' envelopes built. The tiles are the same as in the full answer. |
| `packed` | true or false | optional | KR5 (the kernel side of WP5): each tile's channels as packed numbers instead of JSON arrays. The tile then carries no channel arrays and a `packed` object instead: per channel, base64 of its values little-endian at its width (`elevation_dm` and `surface_age_myr` 4-byte signed and unsigned, `colour` 4-byte unsigned, `slope_ddeg` and `albedo` 2-byte unsigned, the rest one byte). The same numbers, about a fifth of the text, and no JSON arrays to parse. |
| `core_steps` | true or false | optional | Each surface record's core history step by step (`core.steps`), left out unless this is true: it was 93% of a system's answer and the Energy flow card reads it from `survey_surface` instead. |
| `picture_keys` | true or false | optional | KR2c: each surface record carries `kept.picture`, the key of what the world's picture is drawn from (its Orbit atlas's store key, its surface record, its facts and its hosts'). A screen keeps a world's picture until this key moves. Left out unless asked, so a plain read's answer is unchanged. |

## `body_result`

One world's result from a system read, by its key in the surface record (`locked`, `core.dynamo_now`, `t_surface_now_k`): the value `resolved_system` gives there, on the main line or a what-if `branch`, working out only what that key needs (a key its heat history never changes skips the history). Reach it asks one at every try.

- light, reads; needs seat; settling
- Answers: `body_result`
- Edge: the world's heat history only for a key that reads it; a key outside its envelope reads the whole system

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `body` | text | required |  |
| `key` | text | required |  |
| `branch` | text | optional |  |

## `reference_tiles`

A catalogued Solar System body's surface tiles without a campaign: `body` is its base-sol id (`mars`, `moon`, ...). The Solar System is entered from `packs/base-sol` into a private reference universe, never the campaign's, and read as `resolved_system` reads tiles.

- medium, reads; needs seat; settling
- Answers: `reference_tiles`
- Edge: the reference body resolved once (cached), then about 0.1 s per 256-sample tile

| argument | type | | what |
|---|---|---|---|
| `body` | text | required |  |
| `tiles` | list of ReferenceTile | required |  |

## `classify_preview`

Preview a class atlas scheme over the open campaign (GM machine): label every body in `scope` (default the whole universe) at `at_s` (default the latest state) with `scheme`, from the atlas of the candidate stack `packs` (bottom to top, as `load_stack`). Nothing is loaded or written: the stack in use is unchanged. Also reports any class example the candidate atlas gets wrong.

- light, reads; needs gm; settling
- Answers: `classify_previewed`
- Edge: one atlas load plus one label per body in scope (a campaign of a few systems: milliseconds)

| argument | type | | what |
|---|---|---|---|
| `packs` | list of any JSON | required |  |
| `scheme` | text | required |  |
| `scope` | address | optional |  |
| `at_s` | date (universe seconds) | optional |  |

## `elements_in`

K17 (editing design 10B, F4): orbital elements typed in another convention, converted to the kernel's (the system's own plane, or for a moon the plane its orbit keeps to, about the host, with the orbit's own epoch). `measured_from` is `system` (the default), `host` (that plane already) or a plane `{pole_lon_rad, pole_lat_rad, zero_lon_rad?}` in the system's frame (Earth's equator in an ecliptic frame: pole at longitude 90°, latitude 90° less the obliquity, zero 0). `centred_on` is `parent` (the default) or `shared`, the pair's shared centre, which needs the masses (read from the record, or `mass_kg`). `true_on_s` is the elements' date, kept as the orbit's epoch. Nothing is written: the reply holds the edits to send (`set_authored_batch`).

- trivial, reads; needs seat; settling
- Answers: `elements_converted`
- Edge: a few rotations; no resolve

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `semi_major_axis_m` | number (metres) | required |  |
| `eccentricity` | number | required |  |
| `inclination_rad` | number (radians) | required |  |
| `ascending_node_rad` | number (radians) | required |  |
| `argument_of_periapsis_rad` | number (radians) | required |  |
| `mean_anomaly_at_epoch_rad` | number (radians) | optional |  |
| `measured_from` | any JSON | optional |  |
| `centred_on` | text | optional |  |
| `host` | address | optional |  |
| `mass_kg` | number (kilograms) | optional |  |
| `true_on_s` | date (universe seconds) | optional |  |

## `expects`

K2 (editing design 15): "what the science expects" for fields that are set: each field left out on a what-if branch that is thrown away, the system resolved, and the result read where the kernel works it out (`body.radius` from the mass and makeup, `planet.surface_temperature` from the starlight and the air, `body.surface_gravity` from both). A field the kernel does not work out yet answers null, with why.

- light, reads; needs gm; settling
- Answers: `expected`
- Edge: per field one branch edit and one system resolve

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `address` | address | required |  |
| `fields` | list of text | required |  |
| `at_s` | date (universe seconds) | optional |  |

## `class_sample`

A sample world for each class (the class gallery's pictures, V3 gaps item 35): from the atlas of `packs` (as `classify_preview`), the class's own `in` example that sits most centrally in its bands is hand-set on a new what-if branch, one system per class round a Sun-like star, and resolved. Only the example's inputs are set (mass, radius, makeup, orbit, spin, air); everything else is worked out, and `fit` is the class's fit on the resolved world, so a sample that the physics carries out of its class says so. Nothing on the main line changes: read a sample with `resolved_system {system, branch}`.

- light, writes (local); touches branches; needs gm; settling
- Answers: `class_sampled`
- Edge: one atlas load, then per class a few dozen branch edits and one system resolve (a handful of classes: well under a second)

| argument | type | | what |
|---|---|---|---|
| `packs` | list of any JSON | required |  |
| `classes` | list of text | required |  |

## `lab_giants`

The giant lab (SSE3 parity P4, row A7): giants made from dials alone on a base giant from the weather's worlds (`base`, default Jupiter), each returned as the conditions `weather` takes, so a view draws it through the same door as any giant. A cell is `{label, gases, t_k?, at_bar?, age_myr?, own_heat_w_m2?}`: the mix by volume; a temperature at a depth (default 1 bar), carried to 1 bar along the mix's adiabat, the starlight then what gives it; or an age, the base's own heat scaled by the cooling law from `base_age_myr`. Nothing in the universe moves.

- light, reads; needs seat; settling
- Answers: `lab_giants`
- Edge: per cell one adiabat, one halving on the energy balance block (80 steps) and one deck layout (a row of six: milliseconds)

| argument | type | | what |
|---|---|---|---|
| `base` | text | optional |  |
| `base_age_myr` | number (million years) | optional |  |
| `cells` | list of any JSON | required |  |

## `plan_route`

NAV (T3): candidate courses between two places, or the ways out for a drifting ship (no `to`). The system is a NAV `fixture` (`sol`), an inline `nav` system, or an adopted `system` read at `at_s` (its planets; `ports` names bodies with ports for rescue). `ship` is a template id from the base-nav pack or a ship object; `from` and `to` are a body address or name, or `{r_m, v_m_s}` around the star; `prefer` is `fastest`, `save-fuel` or `balanced`.

- medium, reads; needs seat; settling
- Answers: `route_planned`
- Edge: about a thousand Lambert solves on the departure and flight-time grid plus torch flights; drift asks plan once per body and port (about 0.1 to 1 s native)

| argument | type | | what |
|---|---|---|---|
| `fixture` | text | optional |  |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `ports` | list of text | optional |  |
| `ship` | ship (a template id, or a Ship) | required |  |
| `from` | any JSON | required |  |
| `to` | any JSON | optional |  |
| `depart_s` | date (universe seconds) | optional |  |
| `window_days` | number (days) | optional |  |
| `prefer` | text | optional |  |
| `rescue` | ship (a template id, or a Ship) | optional |  |
| `aim` | text | optional | The flight computer (TV15): what to do on arrival (`hold`, `dock`, `land`, `fly_past`) and the dials (`push_g`, `fuel_share` of the tank, `risk` safe\|some\|any, `by_s`). Either one adds `computer` to the reply: the named course families, each with its real name, four facts, ends, strip and what it breaks, the recommendation and which wish decided it, and the push slider's marks. |
| `dials` | Dials | optional |  |

## `ship_at_world`

A ship at each of some worlds (aerobraking and landing on the physics): aerocapture, entry and landing, runway landing, powered landing and take-off, each with its figures, dangers (figure against limit, level, rough chance, what happens if it goes wrong, effects on kept ship state), what would make it safe, and why. Nothing is refused and nothing rolled: the GM judges. The system is a NAV `fixture` (`sol`), an inline `nav` system (bodies may carry `air`), or an adopted `system` read at `at_s`; `ship` is a template id or a ship object (optional `shield`, `aero`, `landing`, `crew`, `structure_g`); `worlds` are body names or addresses; `v_inf_m_s` is the speed arriving from far away (default: a Hohmann transfer from the next body in).

- light, reads; needs seat; settling
- Answers: `ship_at_world_read`
- Edge: per world closed-form passes and burns, plus one descent at 0.1 s steps where there is ground and air (tens of ms native)

| argument | type | | what |
|---|---|---|---|
| `fixture` | text | optional |  |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `ship` | ship (a template id, or a Ship) | required |  |
| `worlds` | list of text | required |  |
| `v_inf_m_s` | number (m/s) | optional |  |

## `jump_map`

Where an FTL leg may begin (or end, `end: true`) in a system at `at_s` under a pack's FTL `rule` (example packs 4A: clear of bodies by a multiple of their size, gravity below or above a level, Lagrange points, the star's poles, gates, anywhere): spheres to be clear of, points, gates asked for, gravity levels and the rule in words, for the chart's HUD layer and the voyage finder. Same sources as `ship_at_world`.

- light, reads; needs seat; settling
- Answers: `jump_mapped`
- Edge: closed form per body: a shell, five points or a gravity level each

| argument | type | | what |
|---|---|---|---|
| `fixture` | text | optional |  |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `rule` | any JSON | required |  |
| `end` | true or false | optional |  |

## `sift`

The story finder (U8) and the agents' sift: run sifters over every address at or under `scope` (default the universe) at `at_s` (default now). `sifters` holds names of the stack's sifters (`provides.other.sifters`) and inline sifter objects: with no names, every stack sifter runs, plus the inline ones; with names, only those named, plus the inline ones. With `audience`, only what that audience's scene shows is sifted and event patterns are skipped (players never see the chronicle). Hits come best first, each with its evidence and significance. GM machine only.

- light, reads; needs gm; settling
- Answers: `sifted`
- Edge: linear in addresses x sifters within the scope (a campaign of a few systems: milliseconds), plus one scene for an audience

| argument | type | | what |
|---|---|---|---|
| `scope` | address | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `sifters` | list of any JSON | optional |  |
| `audience` | text | optional |  |

## `window_view`

The Window (V8): what a `sensor` (`eye`, `binoculars`, `telescope` in base-nav) picks up at `at_s` from beside body `from`, or from the point `at_au` around the star, or `offset_au` from body `from` (a moon's place), in a NAV `fixture` or inline `nav` system: each object's sky position, size, brightness, phase, whether it is seen and whether its disc shows. Read only.

- light, reads; needs seat; settling
- Answers: `window_viewed`
- Edge: one Kepler solve and one brightness per body (microseconds)

| argument | type | | what |
|---|---|---|---|
| `fixture` | text | optional |  |
| `nav` | NavSystem | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `from` | text | optional |  |
| `at_au` | list of number (AU) | optional |  |
| `offset_au` | list of number (AU) | optional | With `from`: stand this far from the body's centre (au, the ecliptic frame) instead of just beside it, so the body is seen: a moon's place round its planet (NAV carries no moons). |
| `sensor` | text | optional |  |
| `system` | address | optional | The system an inline `nav` is, so the view's `frame` can be keyed (needs an open universe); the Sol fixture's is measured. |

## `galaxy_chart`

G1 to G4 for the galaxy chart (U6): one galaxy grown from the open universe's seed, a named `halo` (`dwarf`, `milky-way-like`, `group`) or a halo `mass_msun`; its history curves, rings now (abundances, deaths, rates), green band through time, the cosmic epochs, and the conditions at `place_kpc` (and `place_phi`, radians) at `at_gyr`. Read only.

- medium, reads; needs seat; settling
- Answers: `galaxy_charted`
- Edge: one galaxy grown over cosmic time plus 24 rings of chemical evolution and a green band every half Gyr (about 0.1 to 0.5 s native)

| argument | type | | what |
|---|---|---|---|
| `halo` | text | optional |  |
| `mass_msun` | number | optional |  |
| `at_gyr` | number (billion years) | optional |  |
| `place_kpc` | number | optional |  |
| `place_phi` | number | optional |  |
| `edits` | list of any JSON | optional | History edits to preview (galaxy design 11, G6): `{kind: "merger", t_gyr, ratio}`, `{kind: "remove_merger", index}`, `{kind: "starburst", t_gyr, gas_fraction}`, `{kind: "quiet_nucleus", from_gyr, to_gyr}`. |
| `cell` | list of integer | optional | A halo cell's index (from `halo_cell`): `halo` is then one of its catalogued haloes (`halo:3` or its full address), with its own history. |

## `galaxy_aftermath`

GE7: what a far galaxy's last collisions left on it, for a small picture drawn by rule: a label (`ring`, `tails`, `starburst`, `shells`, `torn dwarf`, `merger remnant` or `quiet`), and the marks to draw, the one that names it first, each dated, so a picture of older light fades them to its own time; and the companions it tore apart whose stars show from afar, and the tails and bridges heavy ones have pulled out, as soft blobs. It follows only the heavy members of the galaxy's own merger tree, so it is quicker than its chart and says the same. Read only.

- medium, reads; needs seat; settling
- Answers: `galaxy_aftermath_read`
- Edge: one galaxy's heavy companions followed on their orbits (about 0.05 s native)

| argument | type | | what |
|---|---|---|---|
| `address` | address | required | `home`, or a galaxy's halo address. |

## `galaxy_motion`

GE3b: how the small galaxies round a galaxy move and come apart, for all its time in one read, so a picture can play it at any pace: every satellite's path while it was whole, and for every strand of torn stars the orbit its stars keep, how they spread along it, and how many are on it as it ages. It needs only the galaxy's growth, so it is quicker than `scene_node`. Read only.

- medium, reads; needs seat; settling
- Answers: `galaxy_motion_read`
- Edge: the galaxy's growth as its chart has it, kept once grown, then a table for each strand

| argument | type | | what |
|---|---|---|---|
| `address` | address | required | `home`, or a galaxy's halo address. |
| `over_msun` | number | optional | Leave out satellites and strands that never held more stars than this, solar masses. |
| `edits` | list of any JSON | optional | History edits to preview, as `galaxy_chart` takes them. |

## `galaxy_tails`

GH6: the tails and bridges a galaxy's heavy companions pulled out of its disc and their own, for all its time in one read. Each disc is a sheet of rings and spokes whose corners each go their own way from before the close pass, so a picture can play it at any pace: the stars and gas between four corners stay between them. For an arriving galaxy it says, date by date, what of its stars is still to be drawn as its body and as its strands (`galaxy_motion`). Read only.

- medium, reads; needs seat; settling
- Answers: `galaxy_tails_read`
- Edge: the galaxy's growth as its chart has it, kept once grown, then a few hundred test orbits for each heavy companion (about 0.4 s native)

| argument | type | | what |
|---|---|---|---|
| `address` | address | required | `home`, or a galaxy's halo address. |
| `over_msun` | number | optional | Leave out discs that threw out no more stars than this, solar masses. |
| `edits` | list of any JSON | optional | History edits to preview, as `galaxy_chart` takes them. |

## `galaxy_spin`

AM1 (angular momentum account design): a galaxy's books of turning, for all its time: how its angular momentum is shared between its dark halo, hot gas, cold gas, disc, bulge, torn-off remains, the gas it threw out and the companions still on their orbits, with how fast its halo turns and how wide a disc that turning would hold open. Every line has two ends, so the shares always add up to what fell in. `companions` lists the heavy ones, the turning each came in with and where it went. The figures only say what is there: no galaxy is drawn from them yet. Read only.

- medium, reads; needs seat; settling
- Answers: `galaxy_spin_read`
- Edge: the galaxy's growth as its chart has it, kept once grown, then one short flow for each date told

| argument | type | | what |
|---|---|---|---|
| `address` | address | required | `home`, or a galaxy's halo address. |
| `edits` | list of any JSON | optional | History edits to preview, as `galaxy_chart` takes them. |

## `scene_node`

UR2 (one render engine design, section 6): one node of the one scene, for the picture. Today a galaxy (`home`, or a halo address from `halo_cell` or a named halo): its light in physical units as the sum of its parts, each part its own stars' history through the sky's simple stellar population, behind its own dust; at `detail` 1 the parts too (rings young and old, the bulge, the streams, shells and mixed remains of what it tore apart), with the check that the parts close on the galaxy's own history. `dust` says how much more or less of each screen channel and band a depth in V takes, so a picture can lay the rings' dust in front of their light; `dark` is its dark matter: the whole, the share in satellites and the smooth halo's profile. At `at_s` (default now), with `edits` previewed as the chart does. Read only.

- medium, reads; needs seat; settling
- Answers: `scene_noded`
- Edge: the galaxy's growth as its chart has it plus a spectrum per part (about 50 parts at about 95 wavelengths)

| argument | type | | what |
|---|---|---|---|
| `address` | address | required | The node's address: `home`, or a galaxy's halo address. |
| `detail` | integer | optional | 0: the summary alone; 1: its parts as well. |
| `at_s` | date (universe seconds) | optional | When, in whole seconds from the origin on the one time axis (default now). |
| `paths_from_s` | integer (seconds) | optional | GH4b: also give `paths`: every satellite's path between this time and `paths_to_s` (whole seconds from the origin; the other end defaults to the galaxy's start or to now), whatever `detail` is. |
| `paths_to_s` | integer (seconds) | optional |  |
| `edits` | list of any JSON | optional | History edits to preview, as `galaxy_chart` takes them. |

## `web_slice`

G1 for the foam and cluster maps (V9): a square slice of the cosmic web from the open universe's seed, `n` samples a side over `extent_mpc` around `centre` (Mpc, default the origin), at redshift `z` or cosmic time `t_gyr` (default now). With `cube: true` it is a cube for the 3D view instead: n^3 parcels (n 4 to 48) moved by the truncated Zel'dovich approximation, each with its environment, its starting density and the room it takes today. With `haloes: true` as well it gives the same cube's `galaxies` instead (V9w): G2's haloes from the pack's web light floor up that started inside it, moved by the same step, each with its G3 galaxy's stars and star formation then; ask for the parcels and the galaxies apart so the parcels show first. With `strands: true` the cube keeps every strand its parcels can show (V9w6): n 8 to 128, places and crowding packed as bytes, and the gas's temperature and pressure mark tabled; with `haloes` too, the galaxies are moved onto those strands. Read only.

- medium, reads; needs seat; settling
- Answers: `web_sliced`
- Edge: n by n web samples at four octaves (n = 128: about 0.2 s native); a cube is (n + 2)^3 potentials (n = 32: about 0.3 s native)

| argument | type | | what |
|---|---|---|---|
| `cube` | true or false | optional |  |
| `haloes` | true or false | optional |  |
| `strands` | true or false | optional |  |
| `galaxy_floor_msun` | number | optional | With `haloes`: the smallest halo drawn, solar masses (never below the pack's floor), so a bigger cube can keep to the brighter ones. |
| `z` | number | optional |  |
| `t_gyr` | number (billion years) | optional |  |
| `centre` | list of number | optional |  |
| `extent_mpc` | number | required |  |
| `n` | integer | required |  |

## `surface_frames`

Time-lapse frames: a world's surface (a `fixture`, or a `body` of an adopted `system` at `at_s`) as keyframes on the S2 plate grid at its plate snapshot dates, from its first plates to the epoch, with dated events. `detail` is `orbit` (the coarse grid, default) or `survey`; `frames_max` thins the frames evenly (the last always kept). Read only.

- heavy, reads; needs seat; settling
- Answers: `frames_made`
- Edge: the plate run recorded at every snapshot, the impacts, and one climate per frame: about 1 to 2 s native at the Orbit level; the Survey grid is four times the cells

| argument | type | | what |
|---|---|---|---|
| `system` | address | optional |  |
| `body` | text | optional |  |
| `fixture` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `options` | SurveyOptions | optional |  |
| `detail` | text | optional |  |
| `frames_max` | integer | optional | At most this many frames, evenly spaced, always ending on the epoch. |
| `branch` | text | optional | A what-if branch to read the world on instead of the main line, as in `resolved_system`. |

## `record_caves`

The caves a world is known for (its deepest), found by searching the whole world once: where each is, how deep, its pits, halls and passages, and why it is there. An empty list where no ground suits one.

- heavy, reads; needs seat; settling
- Answers: `record_caves_found`
- Edge: a survey as survey_surface, then one search of the whole world (a few seconds), kept for the world

| argument | type | | what |
|---|---|---|---|
| `system` | address | optional |  |
| `body` | text | optional |  |
| `fixture` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `quick` | true or false | optional |  |
| `lat_deg` | number (degrees) | optional | The site the parts' places (`x_m` east, `y_m` north) are measured from; left out, each cave's own way in. |
| `lon_deg` | number (degrees) | optional |  |
| `branch` | text | optional | A what-if branch to read the world on instead of the main line, as in `resolved_system`. |

## `read_eruptions`

VE1: what a world's volcanoes are doing at a date: the plumes standing over it then, each with where it is, how high and wide, how long its grains fly and how much light its dust turns aside, and every lava floor with the bare lava that glows on it. All of it is the flows `sse.base.eruption` and `sse.base.eruption-spell` on the heat its inside erupts. A world that erupts nothing says why.

- medium, reads; needs seat; settling
- Answers: `eruptions_read`
- Edge: the world's one ground, as `survey_surface` with quick: free when its globe was drawn first

| argument | type | | what |
|---|---|---|---|
| `system` | address | optional |  |
| `body` | text | optional |  |
| `fixture` | text | optional |  |
| `at_s` | date (universe seconds) | optional | The date. Left out: the universe's present, as the ground is then. |

## `survey_caves`

S14a's cave survey (Site level): survey a world as `survey_surface` does (a `fixture`, or a `body` of an adopted `system` at `at_s`) and place the lava-tube passages within `radius_km` (default 5, at most the pack's window) of `lat_deg`, `lon_deg`. The same tube is the same from any site. Read only.

- heavy, reads; needs seat; settling
- Answers: `caves_surveyed`
- Edge: a survey as survey_surface (cached for the same world), then up to 40 steps of 5 height reads per passage near the site (tens of ms native)

| argument | type | | what |
|---|---|---|---|
| `system` | address | optional |  |
| `body` | text | optional |  |
| `fixture` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `options` | SurveyOptions | optional |  |
| `quick` | true or false | optional |  |
| `lat_deg` | number (degrees) | required |  |
| `lon_deg` | number (degrees) | required |  |
| `radius_km` | number (kilometres) | optional |  |
| `branch` | text | optional | A what-if branch to read the world on instead of the main line, as in `resolved_system`. |

## `read_living_cover`

VG2's living cover: what grows on a world's ground, from the life its own history left it and the climate at each place. For a `body` of an adopted `system` at `at_s` (or a surface `fixture`): whether land life lives here, its lineages' colours and the kinds of plant it grows (`look`), and for each of `tiles` every sample's closure, ground cover, moisture and canopy height (packed unless `packed` is false), and for each of `points` (`[lat_deg, lon_deg]`) the numbers with their reasons. A world with no land life answers so at once, with no tiles, before any survey. `suppose` true asks what would grow if life had reached the land (a what-if, marked as one; a fixture has no history, so it answers only so). `starlight`, `sea_left`, `air_left` and `steam_pa` ask for another date of its star's life: the same plants under that light and sky, with the world's temperature there (`then`). Read only.

- heavy, reads; needs seat; settling
- Answers: `living_read`
- Edge: a world's life as life_view (kept), then where land life lives a survey as survey_surface (kept) and one closed sum per kind of place on each tile (samples at the same height, wetness and latitude share one)

| argument | type | | what |
|---|---|---|---|
| `system` | address | optional |  |
| `body` | text | optional |  |
| `fixture` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `tiles` | list of SurfaceTile | optional |  |
| `packed` | true or false | optional |  |
| `points` | list of list of number | optional |  |
| `suppose` | true or false | optional |  |
| `starlight` | number | optional | The star's light on the world at the date shown over its light now (its luminosity over the square of the orbit, then over now). Left out: as now. |
| `sea_left` | number | optional | The share of the world's sea still there at that date, 0 to 1. With none left no rain falls and nothing grows. Left out: all. |
| `air_left` | number | optional | The share of its air still there at that date, 0 to 1, steam not counted. Left out: all. |
| `steam_pa` | number | optional | The weight of the steam overhead at that date, Pa. Left out: none. |
| `branch` | text | optional | A what-if branch to read the world on instead of the main line, as in `resolved_system`. |

## `read_ground_character`

GU3's ground character (Site level): survey a world as `survey_surface` does (a `fixture`, or a `body` of an adopted `system` at `at_s`) and read what its ground is like below the fact floor: for each of `tiles` (fact-floor keys or coarser), every sample's numbers (packed like `resolved_system`'s tiles unless `packed` is false); for each of `points` (`[lat_deg, lon_deg]`), the numbers in the read's own names with the tile sample they came from; and with `site`, the landform table's features placed below the fact floor within `radius_m` (default 2000) of it, from `min_size_m` (default 5) up. Read only.

- heavy, reads; needs seat; settling
- Answers: `ground_read`
- Edge: a survey as survey_surface (cached for the same world), then one fact-floor tile built per tile, point or window cell's tile (about 0.2 s each), a few closed sums per sample, and one hash per landform cell (thousands in a 2 km window)

| argument | type | | what |
|---|---|---|---|
| `system` | address | optional |  |
| `body` | text | optional |  |
| `fixture` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `options` | SurveyOptions | optional |  |
| `quick` | true or false | optional |  |
| `tiles` | list of SurfaceTile | optional |  |
| `packed` | true or false | optional |  |
| `points` | list of list of number | optional |  |
| `site` | GroundSite | optional |  |
| `branch` | text | optional | A what-if branch to read the world on instead of the main line, as in `resolved_system`. |

## `read_dams`

DM1: walls across river valleys and the lakes they hold, on the ground as it stands (what was dug out or filled in by `at_s` included, other dams left out). The world as `read_ground_character` takes it. With `wall` (its line, `[lat_deg, lon_deg]` each, and `crest_m` on the world's datum): the lake it holds. With `through` (`[lat_deg, lon_deg]`): the shortest wall `height_m` high through there, and its lake. With neither: the places on the world whose river valleys hold a wall that high best, up to `most` (default 6), each with its lake; `near` (places, `[lat_deg, lon_deg]` each) keeps that to valleys within `within_m` (default 30 km) of one of them. The water stands `freeboard_m` (default 3) under the wall's top, or at the lowest gap it can leave by. With `storm`: what that rain sends over the wall and how deep it stands down the valley, and the same if the wall gives way (`flood`). Read only.

- heavy, reads; needs seat; settling
- Answers: `dams_read`
- Edge: a survey as survey_surface (cached for the same world), then a flood of at most 40,000 ground cells a lake, up to four times on coarser cells, and for a search 160 valleys' cross-sections (a second or two)

| argument | type | | what |
|---|---|---|---|
| `system` | address | optional |  |
| `body` | text | optional |  |
| `fixture` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `quick` | true or false | optional |  |
| `wall` | list of list of number | optional |  |
| `crest_m` | number (metres) | optional |  |
| `through` | list of number | optional |  |
| `height_m` | number (metres) | optional |  |
| `freeboard_m` | number (metres) | optional |  |
| `most` | integer | optional |  |
| `near` | list of list of number | optional |  |
| `within_m` | number (metres) | optional |  |
| `storm` | DamStorm | optional |  |

## `plan_descent`

S5's descent scene: survey a world as `survey_surface` does (a `fixture`, or a `body` of an adopted `system` at `at_s`), judge the landing site at `lat_deg`, `lon_deg` (slope, roughness, liquid) and fly `lander` (a base-nav template id, a lander object, or `{ship}`: a ship id or nav ship landed on its own numbers) down to it from `entry` (`{altitude_m, speed_m_s, flight_path_deg}`; default the top of the air at orbital speed, or a low orbit on an airless world).

- heavy, reads; needs seat; settling
- Answers: `descent_planned`
- Edge: a survey as survey_surface (cached for the same world), one site read of about 30 heights, and a descent at 0.1 s steps (well under 0.1 s native)

| argument | type | | what |
|---|---|---|---|
| `system` | address | optional |  |
| `body` | text | optional |  |
| `fixture` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `options` | SurveyOptions | optional |  |
| `quick` | true or false | optional |  |
| `lander` | any JSON | required |  |
| `lat_deg` | number (degrees) | required |  |
| `lon_deg` | number (degrees) | required |  |
| `entry` | EntryState | optional |  |
| `deck` | Deck | optional | GC2: a built deck at the site, judged in place of the bare ground. With `length_m` it is a runway, `radius_m` half its width: what rolls to a stop must do it in that length. |
| `rough` | list of RoughAir | optional | The rough air on the way down (the weather column's bands, metres above the site): the answer then has `ride`, how far the craft rocks and how hard it is jolted at each telemetry line. |
| `blast` | Blaster | optional | LB1: the ship's nozzles (each one's mouth and their number, how far from the middle they stand, their height above the feet) and its feet: the answer then has `blast`, what the landing does to open ground (a swept dish, a pit, the widest stone rolled away, how far the feet sink), or null where it leaves no mark (a deck, a liquid, no engine, not landed). |
| `splash` | Splash | optional | FL1: the hull that meets the liquid, where the site is a sea, a lake or a river, and how far it hangs from upright: the answer then has `splash` (how hard it is stopped, whether it floats, which way up, and how it bobs until it lies still) and a verdict of splashed-down, sinks or broken-by-the-splash. Left out: a site under a liquid is no place to land. |
| `loads` | Ask | optional | FU1: fly it at a range of fuel loads instead of once. The answer then has `fuelling` in place of the flight: each load with what it burns and what it leaves, and the loads worth naming (`least`, `fill` with the reserve left, `most_left`, `heaviest`). With `flights` it stops early; give `flown` back to go on. |
| `branch` | text | optional | A what-if branch to read the world on instead of the main line, as in `resolved_system`. |

## `plan_visit`

LA10: a whole visit to a place on a world: down from orbit with its cargo, and back up again. `craft` is `{design}` or `{build}`, judged on its own parts, or a lander as in `plan_descent`. It comes down with `propellant_kg` aboard (absent: what its maker has it land with, else full tanks) and `cargo_down_kg`, may be given `refuel_kg` there, and goes up with `cargo_up_kg`. `up` is the rocket it goes up as, where part of it stays behind (stages as in `plan_ascent`; absent: the whole craft, on the engines that hold it up). `deck` is the pad or runway there. It leaves and comes back to one round orbit, `orbit_m` over the mean radius (absent: where trips between worlds park, raised clear of the air), and the burn out of it is counted. The answer has `can` (yes, no or unknown) and `words`, what is left at each step, and where it cannot get back on what it has, `needs_kg`: the least it must be given there to do it.

- heavy, reads; needs seat; settling
- Answers: `visit_planned`
- Edge: a plan_descent and up to six plan_ascents of the same surveyed world (a few seconds native, longer out of air as deep as Titan's)

| argument | type | | what |
|---|---|---|---|
| `system` | address | optional |  |
| `body` | text | optional |  |
| `fixture` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `options` | SurveyOptions | optional |  |
| `quick` | true or false | optional |  |
| `craft` | any JSON | required |  |
| `lat_deg` | number (degrees) | required |  |
| `lon_deg` | number (degrees) | required |  |
| `propellant_kg` | number (kilograms) | optional |  |
| `cargo_down_kg` | number (kilograms) | optional |  |
| `cargo_up_kg` | number (kilograms) | optional |  |
| `refuel_kg` | number (kilograms) | optional |  |
| `up` | any JSON | optional |  |
| `deck` | Deck | optional |  |
| `heading_deg` | number (degrees) | optional |  |
| `orbit_m` | number (metres) | optional |  |
| `branch` | text | optional | A what-if branch to read the world on instead of the main line, as in `resolved_system`. |

## `float_craft`

How any craft, boat, dock or base floats at a place on a world, in the liquid that is there: how deep it sits, every way up it can rest, whether it sinks, how long it bobs and rocks, and how much ballast would stand it on end. `hull` is its outline from foot to tip (`{mass_kg, mass_at_m, mass_up_m?, spread_m?, square?, stations: [{at_m, width_m, depth_m?, up_m?}]}`). With `waves` (the sea report's trains) it says how each lifts and leans it; with `speed_m_s`, how hard the liquid hits it coming down at `lean_deg` from upright and how it settles after.

- medium, reads; needs seat; settling
- Answers: `craft_floated`
- Edge: a survey as survey_surface (cached for the same world), one site read, and sums over 60 slices of the hull at 46 leans

| argument | type | | what |
|---|---|---|---|
| `system` | address | optional |  |
| `body` | text | optional |  |
| `fixture` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `options` | SurveyOptions | optional |  |
| `quick` | true or false | optional |  |
| `hull` | Hull | required |  |
| `lat_deg` | number (degrees) | required |  |
| `lon_deg` | number (degrees) | required |  |
| `lean_deg` | number (degrees) | optional | How far it leans from upright: 0 on its foot, 90 level with its deck up, 180 on its nose (default the firmest way it can rest). |
| `speed_m_s` | number (m/s) | optional | How fast it comes down on the liquid, m/s. |
| `waves` | list of Passing | optional | The waves going by, and how far each one's way is from the hull's own heading, degrees. |
| `branch` | text | optional | A what-if branch to read the world on instead of the main line, as in `resolved_system`. |

## `plan_ascent`

LP1's climb, the landing's mirror: survey a world as `plan_descent` does, stand `rocket` on a pad at `lat_deg`, `lon_deg` and fly it to orbit through the world's own air. `rocket` is its stages in the order they burn (`{stages, payload_kg, length_m, width_m, tapers}`), or `{ship}`: a ship id or nav ship, flown as one stage on its own numbers. The answer says whether it leaves the pad, whether it reaches orbit and with what left, and holds the climb moment by moment and each dropped stage's way down.

- heavy, reads; needs seat; settling
- Answers: `ascent_planned`
- Edge: a survey as survey_surface (cached for the same world), one site read, and about 230 trial climbs at 0.25 s steps (about a second native)

| argument | type | | what |
|---|---|---|---|
| `system` | address | optional |  |
| `body` | text | optional |  |
| `fixture` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `options` | SurveyOptions | optional |  |
| `quick` | true or false | optional |  |
| `rocket` | any JSON | required |  |
| `lat_deg` | number (degrees) | required |  |
| `lon_deg` | number (degrees) | required |  |
| `heading_deg` | number (degrees) | optional | The way it heads, degrees east of north (default 90, east). |
| `orbit_m` | number (metres) | optional | The orbit's height above the world's mean radius, m (default the lowest clear of the air). |
| `pad_height_m` | number (metres) | optional | Height of the pad's table above the ground, m. |
| `afloat` | true or false | optional | FL2: it stands in the liquid at the place in place of a pad, on ballast if it needs it to stay upright, lets the ballast go and lights its engines under the surface. The answer then has `afloat`. |
| `loads` | Ask | optional | FU1: fly it at a range of fuel loads instead of once. The answer then has `fuelling` in place of the flight: each load with what it burns and what it leaves, and the loads worth naming (`least`, `fill` with the reserve left, `most_left`, `heaviest`). With `flights` it stops early; give `flown` back to go on. |
| `aloft` | any JSON | optional | LA5: it leaves from the air in place of a pad, let go by what held it up: `{height_m}` over the ground, or a craft as `plan_descent`'s `lander` gives one (`{design}`, `{build}`), from where its own gas bag holds it. The answer then has `aloft`. |
| `branch` | text | optional | A what-if branch to read the world on instead of the main line, as in `resolved_system`. |

## `plan_hop`

Fly a landed craft from one place on a world to another: up, over and down on its own engines, through the world's own air and over the ground between. The answer says whether it gets there, how much propellant to put in for the trip, and holds the flight moment by moment; with no place to go to it says how far the craft could go on what is aboard.

- heavy, reads; needs seat; settling
- Answers: `hop_planned`
- Edge: a survey as survey_surface (cached for the same world), two site reads and 240 heights, and some hundreds of trial hops at 0.25 s steps (about a second native; longer for a trip far round the world)

| argument | type | | what |
|---|---|---|---|
| `system` | address | optional |  |
| `body` | text | optional |  |
| `fixture` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `options` | SurveyOptions | optional |  |
| `quick` | true or false | optional |  |
| `craft` | any JSON | required | The craft, as `plan_descent` takes a lander: a template's id, `{ship}` on its own numbers, or the numbers themselves. |
| `burn` | list of Engines | optional | The engines it leaves on, where they are not the ones it lands on. |
| `land` | list of Slows | optional | The engines it lands on, lot by lot: each but the last hands over at its `to_m_s`. |
| `least_thrust` | number | optional | Least share of its full thrust an engine can be held to. |
| `arms` | Arms | optional | Arms that take it at the end, in place of the ground there: `{rail_m, fitting_m, within_m}`. |
| `cargo_kg` | number (kilograms) | optional | Cargo added to what the craft weighs, kg (default none). |
| `propellant_kg` | number (kilograms) | optional | Propellant aboard now, kg (default the craft's own tanks full). |
| `lat_deg` | number (degrees) | required | Where it stands. |
| `lon_deg` | number (degrees) | required |  |
| `to_lat_deg` | number (degrees) | optional | Where it goes. Both left out: how far it could go. |
| `to_lon_deg` | number (degrees) | optional |  |
| `start` | Start | optional | Already flying, over the place it leaves from: a dropped booster on its way home (`altitude_m`, `level_m_s` toward the target, `vertical_m_s`, `pitch_deg`, `wait_s` before its engines light, and `takes_s` where it is to be there by a set time). |
| `reserve` | number | optional | Share of what is put in that is meant to be left at the end (default the pack's, a tenth). |
| `back_cargo_kg` | number (kilograms) | optional | It comes back too, with this much cargo in it, kg (zero: empty). The trip back is flown on what the trip out leaves, and the reserve is meant to be left at the end of both. |
| `branch` | text | optional | A what-if branch to read the world on instead of the main line, as in `resolved_system`. |

## `survey_surface`

S2 to S7 in order for one world: a surface `fixture` (`Earth`, `Moon`, ...; no universe needed) or a `body` of an adopted `system` at `at_s`. `options` is sse-surface's `SurveyOptions` (rotation_hours, obliquity_deg, life, settle, reshape, names, renames, wind_m_s); `tiles` are S1 tiles of this world with S7's layers; `quick` is the Orbit detail level (S16): the world's one ground atlas, the same one its globe is drawn from (track GA), the coarse plate run a full survey refines. `limit` caps the features and deposits listed (default 200, 0 for all): remarkable features first, then the named landscape, then craters by size; deposits by size. Totals are always given. `register` false leaves the feature register out (track GA2: the climate and heat panels read none, and a world's first register reads its six whole faces at the year's mean, about 1 s).

- heavy, reads; needs seat; settling
- Answers: `surface_surveyed`
- Edge: every surface stage for one world: about 1 to 5 s native at pack defaults (plates, wear, register), about 1 to 2 s with quick, free when the world's globe was drawn first; plus about 0.2 s per tile, at most 24

| argument | type | | what |
|---|---|---|---|
| `system` | address | optional |  |
| `body` | text | optional |  |
| `fixture` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `options` | SurveyOptions | optional |  |
| `tiles` | list of SurfaceTile | optional |  |
| `quick` | true or false | optional |  |
| `limit` | integer | optional |  |
| `register` | true or false | optional |  |
| `starlight` | number | optional | The climate (its zones, winds and warmth) as it is at another date of its star's life; the four are `read_living_cover`'s. The ground is today's, a dried sea's floor bare. Left out: as now. |
| `sea_left` | number | optional |  |
| `air_left` | number | optional |  |
| `steam_pa` | number | optional |  |
| `branch` | text | optional | A what-if branch to read the world on instead of the main line, as in `resolved_system`. |

## `systems`

The open universe's systems: every `<root>/sys:*` with facts, where it came from (`v3`, `formation` or `facts`), its name and adopt event.

- light, reads; needs seat; settling
- Answers: `systems_listed`
- Edge: linear in the universe's facts

## `life_view`

L1d's `LifeView` (biosphere view and life timeline) for a fixture world (`earth`, `earth-archean`, `europa`, `red-dwarf-desert`, `dead-earth`), or for a `body` of any system on the chart (L3): its habitats built from the climate, air, water, ice and heat the surface suites resolve for it, at the system's now.

- light, reads; needs seat; settling
- Answers: `life_viewed`
- Edge: one fixture's signatures, epochs and hooks

| argument | type | | what |
|---|---|---|---|
| `body` | text | optional |  |
| `fixture` | text | optional |  |
| `branch` | text | optional | A what-if branch to read the world on instead of the main line, as in `resolved_system`. |

## `export_chronicle`

The open universe as a saveable log: root, seed text, manifest and stack ids, and every event body in order with its id.

- light, reads; needs gm; settling
- Answers: `chronicle_exported`
- Edge: linear in the events

## `import_chronicle`

Reopen a universe from `export_chronicle`'s output: opens it, replays every event, checks each id and the head, returns the state hash.

- light, writes (opening); touches stack, system, sky, flights, known, record, clock, branches, jobs, session; needs seat; settling
- Answers: `chronicle_imported`
- Edge: linear in the events; replaces the open universe

| argument | type | | what |
|---|---|---|---|
| `export` | any JSON | required |  |

## `audience_copy`

SV8: the campaign as one player audience may hold it: only what they have been told, made on the GM's machine and the only thing about the campaign their screen is sent. `lens` is the data view the GM has put on that screen; `grounds` the worlds whose ground it may draw. With `since` (the head of the copy the screen holds) the answer is what changed, if that copy is still remembered, else the whole of it.

- light, reads; needs gm; settling
- Answers: `copy_made`
- Edge: one scene of the universe, and one of each system the campaign's own chains set facts in; linear in the events

| argument | type | | what |
|---|---|---|---|
| `audience` | text | required |  |
| `lens` | text | optional |  |
| `grounds` | list of text | optional |  |
| `since` | text | optional |  |

## `take_copy`

SV8: open the copy `audience_copy` made, or take a change to the one held. Its head is worked out here from what arrived and must be the one it was sent with: `copy_behind` and `copy_differs` say to ask for the whole of it.

- light, writes (opening); touches stack, system, sky, flights, known, record, clock, branches, jobs, session; needs seat; settling
- Answers: `copy_taken`
- Edge: linear in the parts; replaces the open universe

| argument | type | | what |
|---|---|---|---|
| `copy` | any JSON | required |  |

## `add_note`

The record (J1): write a note at `address`, linked to `links`. The audience is `"everyone"`, `"gm"` (the default) or a list of audience ids; with `tier` it shows only where the audience's view shows that tier. `supersedes` corrects an earlier note (empty `text` withdraws it). Notes never change state; send the event only to the seats the response's `audience` includes.

- light, writes (shared); touches record; needs gm; settling
- Answers: `note_added`
- Edge: one event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `links` | list of text | optional |  |
| `text` | text | required |  |
| `tags` | list of text | optional |  |
| `by` | text | optional | The writing seat (default `gm`). |
| `audience` | any JSON | optional |  |
| `tier` | text | optional |  |
| `supersedes` | text | optional |  |
| `narrative` | true or false | optional | Written by an agent: evidence `narrative`. |
| `at_s` | date (universe seconds) | required |  |
| `arrives_at_s` | date (universe seconds) | optional | When the news reaches its audience (default `at_s`); not shown or disclosed before then. |

## `set_kept`

The record: change a kept value (`provides.other.record.kept`, or `misc.<name>` for the GM). `value` null clears it. Refused unless `writer` (default `gm`) is one of the kind's writers.

- light, writes (shared); touches system, record; needs gm; settling
- Answers: `kept_set`
- Edge: one fold and one event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `kind` | text | required |  |
| `value` | any JSON | required |  |
| `writer` | text | optional |  |
| `reason` | text | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `transfer`

The record (X3j, record-logic design 2.4): move `kg` of resource `kind` from one address to another in one decision. The source loses what the destination gains: its stock first, then its natural amount (raising `resource.<kind>.extracted`); the destination's stock rises. Refused when the source holds less. Nothing is made from nothing.

- light, writes (shared); touches system, record; needs gm; settling
- Answers: `transferred`
- Edge: two reads of the natural amount at Survey, two kept changes

| argument | type | | what |
|---|---|---|---|
| `kind` | text | required |  |
| `from` | text | required |  |
| `to` | text | required |  |
| `kg` | number | required |  |
| `writer` | text | optional |  |
| `reason` | text | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `mine`

The record (X3k): a ship mines `hours` of resource `kind` from a body at its `mining.rate` fact, capped by what the body holds, by `transfer`. Refused when the ship has no rate or the body none left.

- light, writes (shared); touches system, record; needs gm; settling
- Answers: `transferred`
- Edge: one fact, then a transfer

| argument | type | | what |
|---|---|---|---|
| `ship` | text | required |  |
| `body` | text | required |  |
| `kind` | text | required |  |
| `hours` | number | required |  |
| `writer` | text | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `add_actor`

The record: an actor (empire, guild, noble, party, crew) at `<root>/actor:<id>` or under `parent`.

- light, writes (shared); touches system, record; needs gm; settling
- Answers: `actor_added`
- Edge: one fold and one event

| argument | type | | what |
|---|---|---|---|
| `id` | text | required |  |
| `parent` | address | optional |  |
| `name` | text | required |  |
| `kind` | text | required |  |
| `at_s` | date (universe seconds) | required |  |

## `record`

The record at `address` as of `at_s` (absent: latest), for the GM: live notes at or linked to it, kept values with their history, and actors under it. Never send this to a seat; seats get `disclosures`.

- light, reads; needs gm; settling
- Answers: `record_read`
- Edge: linear in the record events

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `at_s` | date (universe seconds) | optional |  |

## `hold`

OV3: a holding on a map layer, one dated record event. `status` is `holds` (one holder per place per layer), `claims` (by `by`) or `influences` (with `strength` 0 to 1). `extent` is `{reach: {value, unit}}`, `{band: [q, q]}` or `{outline: [[x, y]...], frame}`. `withdraw` ends the holding in that slot. The layer is a pack's area layer or a GM's own `misc.*` one.

- trivial, writes (shared); touches system, record; needs gm; settling
- Answers: `held`
- Edge: one record event

| argument | type | | what |
|---|---|---|---|
| `place` | text | required |  |
| `layer` | text | required |  |
| `key` | text | required |  |
| `status` | text | required |  |
| `strength` | number | optional |  |
| `extent` | any JSON | optional |  |
| `by` | text | optional |  |
| `tier` | text | optional |  |
| `audience` | any JSON | optional |  |
| `writer` | text | optional |  |
| `reason` | text | optional |  |
| `source` | text | optional |  |
| `withdraw` | true or false | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `holdings`

OV3, one command for the holdings of a layer (DR9a: `who_holds` and `holdings_in` merged). Without `inside`: who holds `place` (or a `point` drawn on it, `{frame, xy}` in `body-latlon` or `galaxy-plane-pc`), as one answer, or none for bare paper. With `inside`: the answers for `place` and every place held, claimed or influenced inside it. Each answer has `via` (held, inherited, rolled-up, rule), `divided` below a 0.6 share, the claims and influences there (`also`) and `why`. At `at_s` (absent: latest), seen by `audience` (absent: the GM), drawn as `according_to` (an actor whose claims read as held). With `history`, also every holding there that started by `at_s`, with `until_s` on those that ended (the ruler's border changes).

- light, reads; needs seat; settling
- Answers: `holdings_listed`
- Edge: one place, or every place held inside it, on one layer: linear in the layer's holdings (with history, every dated change)

| argument | type | | what |
|---|---|---|---|
| `place` | text | required |  |
| `layer` | text | required |  |
| `inside` | true or false | optional |  |
| `point` | HoldPoint | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `audience` | text | optional |  |
| `according_to` | text | optional |  |
| `history` | true or false | optional |  |

## `set_link`

Space highways: a link between two places in the universe, one dated record event. `nav` is the travel part in sse-nav's `Link` shape (each end's `place` conditions as `{a: {place}, b: {place}}`, an optional `rule` of its own, `counted` measures); without a rule the link is a charted lane. `withdraw` ends it.

- trivial, writes (shared); touches system, record; needs gm; settling
- Answers: `link_set`
- Edge: one record event

| argument | type | | what |
|---|---|---|---|
| `id` | text | required |  |
| `a` | address | required |  |
| `b` | address | required |  |
| `name` | text | optional |  |
| `kind` | text | optional |  |
| `one_way` | true or false | optional |  |
| `nav` | any JSON | optional |  |
| `tier` | text | optional |  |
| `audience` | any JSON | optional |  |
| `writer` | text | optional |  |
| `reason` | text | optional |  |
| `source` | text | optional |  |
| `withdraw` | true or false | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `links_in`

Space highways: the links in force at `at_s` (absent: latest) that `audience` knows (absent: the GM), with an end inside `bounds` (absent: the whole universe); with `history`, every one by date.

- light, reads; needs seat; settling
- Answers: `links_listed`
- Edge: every link inside the bounds on one layer, linear in the layer's links

| argument | type | | what |
|---|---|---|---|
| `bounds` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `audience` | text | optional |  |
| `history` | true or false | optional |  |

## `keep_design`

SD1: keep a ship design in the campaign (`sse.design/1`: what it is made from: a build recipe, a ship record or a pack ship id), one dated universe event (a public fact about ships: it travels with a published campaign, unlike the GM's record) at `u:<id>/design:<design.id>`. A later keep replaces it; `withdraw` (with `id`) ends it. Refused unless the design sums. A craft points at it by `construct.design` `{design: <id>}`.

- trivial, writes (shared); touches system, record; needs gm; settling
- Answers: `design_kept`
- Edge: one record event and one ship sum

| argument | type | | what |
|---|---|---|---|
| `design` | any JSON | optional |  |
| `id` | text | optional | The design to withdraw (with `withdraw`). |
| `withdraw` | true or false | optional |  |
| `writer` | text | optional |  |
| `reason` | text | optional |  |
| `source` | text | optional | The import or pack it comes from, for "Why?". |
| `at_s` | date (universe seconds) | required |  |

## `designs`

SD1: the campaign's ship designs in force at `at_s` (absent: all kept); with `history`, every one by date.

- light, reads; needs seat; settling
- Answers: `designs_listed`
- Edge: every design event, linear

| argument | type | | what |
|---|---|---|---|
| `at_s` | date (universe seconds) | optional |  |
| `history` | true or false | optional |  |

## `set_light`

Lights (track LT, one light design): a light someone placed, one dated record event. It hangs off `parent` (a world, a generated feature, a construct, a site) as `<parent>/light:<id>`. `at` is `{lat_deg, lon_deg, up_m}` on a world's ground or `{x_m, y_m, z_m}` in the parent's own frame; `aim` `{az_deg, el_deg}`. `flux_lm` is the light given out (lumens), `beam_deg` the beam's half-angle (180 all round), `colour_k` its colour temperature (absent: white), `spread_m` how wide many lamps rolled into one spread (a city). A later call for the same light replaces it (`on` false switches it off); `withdraw` takes it away.

- trivial, writes (shared); touches system, record; needs gm; settling
- Answers: `light_set`
- Edge: one record event

| argument | type | | what |
|---|---|---|---|
| `parent` | address | required |  |
| `id` | text | required |  |
| `kind` | text | optional |  |
| `name` | text | optional |  |
| `flux_lm` | number | required |  |
| `beam_deg` | number (degrees) | optional |  |
| `colour_k` | number (kelvin) | optional |  |
| `spread_m` | number (metres) | optional |  |
| `at` | any JSON | required |  |
| `aim` | any JSON | optional |  |
| `on` | true or false | optional |  |
| `audience` | any JSON | optional |  |
| `writer` | text | optional |  |
| `reason` | text | optional |  |
| `source` | text | optional |  |
| `withdraw` | true or false | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `lights_in`

Lights: the placed lights standing at `at_s` (absent: latest), on or off, hung under `bounds` (absent: the whole universe), that `audience` (absent: the GM) was told of; with `history`, every one by date.

- light, reads; needs seat; settling
- Answers: `lights_listed`
- Edge: every placed light inside the bounds, linear in the record's lights

| argument | type | | what |
|---|---|---|---|
| `bounds` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `audience` | text | optional |  |
| `history` | true or false | optional |  |

## `set_groundwork`

Groundworks: dig out or fill in ground on `world`, one dated record event at `<world>/groundwork:<id>`. `shape` is a line of points `[lat_deg, lon_deg]` (one: a round spot), the half width that gets the whole change, the side it fades over, and either `by_m` (metres added, below 0 taken) or `to_m` (the level the ground is brought to, m on the world's datum: one, or one a point), with `only` to dig or to fill alone. The world's own ground is never changed: works are laid over it in the order made. `natural` (a name, or "") has players told it is a natural feature. `kind` says what it is in words ("mine pit", "spoil tip"). `made_for` is the address of the thing it was made for: an audience that does not know of that thing is not told of the work, and has the ground as it was. Left out, a work changed keeps the one it had; null clears it. A shape with `freeboard_m` is a dam: a wall that holds a lake back (`read_dams`). One with `ruts_m` is a vehicle's tracks: a pair of ruts that far apart, one each side of the line. A shape with `under` is a hollow under the ground, `high_m` from its floor (`to_m`) to its roof: a passage along a line, a round chamber at one point, or a shaft (`open` to the sky). It leaves the ground over it as it was, and a cave is all the hollows that overlap, natural or cut. A later call for the same id replaces it in its place in the order; `withdraw` takes it away.

- trivial, writes (shared); touches system, record; needs gm; settling
- Answers: `groundwork_set`
- Edge: one record event

| argument | type | | what |
|---|---|---|---|
| `world` | text | required |  |
| `id` | text | required |  |
| `shape` | any JSON | optional |  |
| `name` | text | optional |  |
| `made_by` | text | optional |  |
| `kind` | text | optional |  |
| `made_for` | TextOrNull | optional |  |
| `natural` | text | optional |  |
| `writer` | text | optional |  |
| `reason` | text | optional |  |
| `source` | text | optional |  |
| `withdraw` | true or false | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `groundworks_on`

Groundworks: what was dug out or filled in on `world` by `at_s` (absent: latest), in the order it is laid, as `audience` (absent: the GM) is told of it.

- light, reads; needs seat; settling
- Answers: `groundworks_listed`
- Edge: every groundwork on the world, linear in the record's groundworks

| argument | type | | what |
|---|---|---|---|
| `world` | text | required |  |
| `at_s` | date (universe seconds) | optional |  |
| `audience` | text | optional |  |

## `set_tech`

FT2: a civilisation's technology, one dated record event on an actor (or on the universe root, for the whole setting): a `level` on the setting's ladder, advances gained early (`gain`, "Develop it") or never taken up (`lose`). Plain data; nothing grows on its own.

- trivial, writes (shared); touches system, record; needs gm; settling
- Answers: `tech_set`
- Edge: one record event

| argument | type | | what |
|---|---|---|---|
| `holder` | text | required |  |
| `level` | integer | optional |  |
| `gain` | list of text | optional |  |
| `lose` | list of text | optional |  |
| `writer` | text | optional |  |
| `reason` | text | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `tech_of`

FT2: a civilisation's technology at `at_s` (absent: latest), with what it inherits from its parents and the setting: level, gained and lost advances (each with who said it, and when), and every advance it holds.

- trivial, reads; needs seat; settling
- Answers: `tech_read`
- Edge: one civilisation's ladder level with its parents' and the setting's, linear in their tech events

| argument | type | | what |
|---|---|---|---|
| `holder` | text | required |  |
| `at_s` | date (universe seconds) | optional |  |

## `tech_reading`

FT2: the availability reading of a design through a civilisation: `parts` are `{part, needs: {figure: value}}`. Per need: `can build`, `short` (levels short and the prototype's size) or `past known`, with `fictional` naming the law where a need passes a ceiling; overall the worst, the parts' size factors and the advances it leans on.

- light, reads; needs seat; settling
- Answers: `tech_availability`
- Edge: one design's parts against one civilisation's ladder, linear in parts x needs

| argument | type | | what |
|---|---|---|---|
| `holder` | text | required |  |
| `parts` | list of any JSON | required |  |
| `at_s` | date (universe seconds) | optional |  |

## `check_part`

YD1: judge one part (`sse.part/1`) against the setting's technology: every figure's source (geometry, worked out, stated), each stated figure against its cited marks (Real, Plausible, Fictional), the balance checks on its own quantities, its year against the eras and its volume and area against its shape. Nothing is refused.

- light, reads; needs seat; settling
- Answers: `part_checked`
- Edge: one part: its figures against their marks and a handful of balance blocks

| argument | type | | what |
|---|---|---|---|
| `part` | any JSON | required |  |
| `year` | integer | optional | The year to read it at (else the part's own). |

## `check_set`

YD1: judge a whole set (a pack's parts and designs): every part as `check_part`, each design summed with the set's parts on the stack in force, verdict counts, the Fictional physics badge, and format problems (names outside the maker's segment, caps).

- medium, reads; needs seat; settling
- Answers: `set_checked`
- Edge: linear in the set's parts and designs (at most 5,000 and 500)

| argument | type | | what |
|---|---|---|---|
| `pack` | any JSON | required |  |

## `disclosures`

What one audience may be sent of the record at `at_s` (record design 8A): per subject, the notes it may see (already arrived) and the kept values its view shows, at that view's precision. No event ids, no causes; note ids (`n1`, `n2`, ...) mean something only in this stream. Built on the GM machine; send each seat its own.

- light, reads; needs seat; settling
- Answers: `disclosed`
- Edge: one scene for the audience plus the record's notes

| argument | type | | what |
|---|---|---|---|
| `audience` | text | required |  |
| `at_s` | date (universe seconds) | required |  |

## `rules_step`

Step the stack's trigger rules (J4, `provides.other.triggers`) to a time boundary: fire what is due, pass each firing's effects through the gate under its approval policy, and run further passes for what they set off (up to the pass limit, then the chain is reported). Boundaries run forwards. GM machine only: never run on a seat.

- light, writes (shared); touches system, flights, known, record, session; needs gm; settling
- Answers: `rules_stepped`
- Edge: one fold per pass, conditions linear in watched subjects (pairs: subjects x observers)

| argument | type | | what |
|---|---|---|---|
| `at_s` | date (universe seconds) | required |  |

## `rules_pending`

Proposals waiting for the GM (`ask` and `ask_if` effects).

- trivial, reads; needs gm; settling
- Answers: `rules_pending`
- Edge: runs on every device

## `rules_decide`

The GM answers a proposal; yes applies its effects at `at_s` (default: the proposal's time).

- light, writes (shared); touches system, flights, known, record, session; needs gm; settling
- Answers: `rules_decided`
- Edge: one fold and the proposal's effects

| argument | type | | what |
|---|---|---|---|
| `proposal` | text | required |  |
| `approve` | true or false | required |  |
| `at_s` | date (universe seconds) | optional |  |

## `rules_policy`

Change a rule's approval policy without editing its pack: `{"policy":"auto"}`, `{"policy":"ask"}` or `{"policy":"ask_if","condition":{..}}`.

- trivial, writes (shared); touches record, session; needs gm; settling
- Answers: `rules_policy_set`
- Edge: one record event

| argument | type | | what |
|---|---|---|---|
| `rule` | text | required |  |
| `approval` | any JSON | required |  |
| `at_s` | date (universe seconds) | required |  |

## `rules`

The loaded rules with their effective policies, and the record's `rules.*` trail (GM only).

- light, reads; needs gm; settling
- Answers: `rules_listed`
- Edge: linear in the record events

## `orbits_at`

Bodies at or under `system` placed on their orbits at each time (universe seconds, at most 64): position relative to the host in metres, longitude in degrees, period. Reads the universe's facts, or `bodies` (`[{address, facts}]`) when given. A body with no dated phase takes a keyed draw (`phase_source: resolved`); one missing anything else comes back unplaced with `missing` named, never guessed. With `audience` (absent: the GM), only the bodies whose orbits its scene of the system shows at the first time, and nothing said of the rest.

- light, reads; needs seat; settling
- Answers: `orbits_placed`
- Edge: linear in bodies x times (at most 64 times); 16 Newton steps each

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `at_s` | list of date (universe seconds) | required |  |
| `bodies` | list of any JSON | optional |  |
| `also` | list of any JSON | optional | Bodies to place among those on record, for this reading only (a comet of `comets_near`): as `bodies`. One on record stands as recorded. |
| `audience` | text | optional |  |

## `ship_power`

RK9: a ship's power books (the four-bus ledger, `sse-nav` power): what its sources make at `flux_w_m2` (default 1361, the Earth's) and `at_s` (default 0), what its loads and engines take, heat by the temperature it leaves at, what came from nowhere with why, and one balance shaped like `tech_reading`'s. Fitted engines set `accel_g` and `exhaust_km_s`. `ship` is a template id or a ship in full.

- trivial, reads; needs seat; settling
- Answers: `ship_power_is`
- Edge: linear in the ship's parts

| argument | type | | what |
|---|---|---|---|
| `ship` | ship (a template id, or a Ship) | required |  |
| `flux_w_m2` | number (W/m²) | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `radiator` | any JSON | optional | The radiator panels (base-ships `ship_design.radiator`: `{emissivity, two_sided}`). Given, the answer's `radiators` sizes each temperature's panels through `sse.ship.radiator_area`. |

## `fleet_plan`

MS2: a fleet filled in orbit. For each of `fleets` (ships alike): what one must take on before it leaves, worked back from its landing. With `stores`, the tanker flights that keep the tanks in orbit from ever running dry, what boils away, and more stores when these would run over. Days count from the plan's own first day. Nothing is recorded.

- light, reads; needs seat; settling
- Answers: `fleet_planned`
- Edge: one small run of blocks per tanker flight

| argument | type | | what |
|---|---|---|---|
| `fleets` | list of Fleet | required | The ships, by kind: weights in tonnes, pushes and exhaust in km/s. |
| `stores` | Stores | optional | The tanks in orbit and their tankers; absent, ships are filled where they stand. |
| `days` | true or false | optional | MS4: also answer `days`: every tanker flight and every ship's filling with its store and day, and what each store lost. |

## `ship_sums`

SS1: the one set of ship sums. Give `ship` (a stock id or a record) or `build` (a builder recipe, `sse.build/1`, summed from the parts palette in force; `year` picks the truss alloy, default 2026). The answer is the ship `record` every flight reads, its `needs` (drive at full tanks, tanks, crew and cargo room, waste heat, radiators, shield over `shell_m2` or the build's crew rooms), a build's `totals`, and with `legs` the propellant for them (`refuel`, `reserve`: default the ship's). Every figure is its block's.

- trivial, reads; needs seat; settling
- Answers: `ship_sums_are`
- Edge: linear in the build's parts

| argument | type | | what |
|---|---|---|---|
| `ship` | ship (a template id, or a Ship) | optional |  |
| `build` | any JSON | optional |  |
| `year` | number | optional |  |
| `shell_m2` | number (m²) | optional |  |
| `waste_per_jet` | number | optional |  |
| `legs` | list of Leg | optional |  |
| `refuel` | true or false | optional |  |
| `reserve` | number | optional |  |
| `engine_n` | number | optional | One engine's thrust, N: with `legs`, the answer gives each engine's thrust-to-weight at the start of the first leg. |
| `design` | text | optional | SD1: a design the campaign keeps, by id (in place of `ship` or `build`), as in force at `at_s` (absent: now kept). |
| `at_s` | date (universe seconds) | optional |  |
| `aboard` | Aboard | optional | What the craft has aboard now: crew, cargo, propellant. |
| `states` | list of State | optional | YD19: named states given beside a `build` that is not kept yet, each summed as a design's are. |
| `state` | text | optional | YD19: the state it is in: the sums are of the build as it stands there, with what it let go gone. |

## `tow_line`

HL1: one craft towing another, or a lump of stated mass, on a line in empty space: the snatch as slack is taken up, the pull while she burns, and what she tows coming on after her once she stops, until it meets her, the line parts or `run_s` is out.

- light, reads; needs seat; settling
- Answers: `line_tows`
- Edge: a string of weights between two craft stepped through run_s

| argument | type | | what |
|---|---|---|---|
| `design` | text | required | The one that pulls, a kept or a pack's design, and the state she is in. |
| `state` | text | optional |  |
| `aboard` | Aboard | optional | What she has aboard now. |
| `at_s` | date (universe seconds) | optional |  |
| `load` | TowLoad | required | What is towed: a design as it stands, or a mass. |
| `line` | Line | required | The line; what is on its end is `load`'s. |
| `throttle` | number | optional | Share of her engines' most, 0 to 1; absent, all of it. |
| `burn_s` | number (seconds) | required |  |
| `slack_m` | number (metres) | optional | Line lying loose between them at the start, m. |
| `aside_m` | number (metres) | optional | How far off her line of flight what she tows starts, m. |
| `brakes_n` | number | optional | How hard what she tows holds itself back once she stops, N. |
| `meet_m` | number (metres) | optional | How near the line's two ends may come before the craft touch, m. |
| `run_s` | number (seconds) | required |  |

## `plan_dive`

DV1: a dive from a craft's parking orbit to a level in a world's air, a stop there, and the climb back: whether it can, in words, with the fuel and time each way, how its hull stands the pressure and the warmth, and what it gains by filling up. Any craft, any world with air. Too deep is told, never refused.

- heavy, reads; needs seat; settling
- Answers: `dive_planned`
- Edge: the world's own conditions, one way down and up to three climbs (a second native)

| argument | type | | what |
|---|---|---|---|
| `world` | text | required | The world: its address, or a weather fixture's name. |
| `lat` | number | optional |  |
| `bar` | number | optional | How deep: the pressure of the level. Absent: where `station` floats, or where `ship` is in the air. |
| `station` | text | optional | The station it goes to, by address: its level, and where over the world it is as the craft gets there. |
| `ship` | text | optional | The craft's own address: it leaves and comes back to the orbit it goes round in, and in the air already (or docked to something there) only the climb is planned. |
| `ahead` | true or false | optional | It comes from a parking orbit it is not in yet, on a journey planned ahead: where the record has it is not asked. |
| `lon` | number | optional | Over what longitude it is to get to its level (default 0). |
| `start_s` | integer (seconds) | optional | When it starts down, or up (default `at_s`). |
| `craft` | any JSON | required | The craft, as `plan_descent`'s `lander` gives one. |
| `aboard_t` | number (tonnes) | optional | What it has aboard in its parking orbit, t (default full). |
| `docked` | true or false | optional | It hangs on a station there, its engines at rest; else they hold it up. |
| `takes_t` | number (tonnes) | optional | The most propellant it can take on there, t (default none). |
| `stays_s` | number (seconds) | optional |  |
| `parking_radii` | number | optional | The parking orbit, in the world's radii from its middle (default the one `ship` is in, else the planner's). |
| `at_s` | date (universe seconds) | optional |  |
| `true_limit` | true or false | optional | Tell where its hull really gives way too: the GM's alone, refused to any other seat. Without it only its makers' rating is told. |

## `hang_line`

HL1: a ship held low over a world on her engines, leaning the way she flies, with a line let down into its air: the speed her lean goes with, how the line lies and how hard it pulls, what stirs the air there, and with `run_s` that many seconds of how they shake (moments of rock, jolt and pull, and the line's shapes).

- light, reads; needs seat; settling
- Answers: `line_hangs`
- Edge: a string of weights stepped through run_s; without it a few blocks

| argument | type | | what |
|---|---|---|---|
| `world` | text | required | The world whose air it is let down into: its address, or a weather fixture's name. |
| `lat` | number | optional |  |
| `sun_height_deg` | number (degrees) | optional | How high its star stands; absent, as at noon in mid year. |
| `end_bar` | number | optional | The pressure the line's end hangs at; absent, the middle of the world's deepest living layer. |
| `design` | text | required | The ship, a kept or a pack's design, and the state she is in. |
| `state` | text | optional |  |
| `aboard` | Aboard | optional | What she has aboard now. |
| `at_s` | date (universe seconds) | optional |  |
| `hull` | HullShape | required | Her length and width, and where the line is made fast: ahead of her centre of mass, and out from it. |
| `line` | Line | required |  |
| `lean_deg` | number (degrees) | required | How far she leans from upright, the way she flies. |
| `run_s` | number (seconds) | optional |  |
| `draw` | integer | optional | Which of many equally likely runs. |

## `station_sums`

SS2: the one set of station sums. Ask once with the record's figures for what a shape is sized from (`volume_m3`, `spin_min_radius_m`, `power_w`, `solar_m2`, `radiator_m2`, `mass_kg`), then again with the `frame` the shape drew (`{spin_radius_m?, height_m?, pyramid?, reach_m, size_m}`) for its `spin`, `strength` (a megastructure when present), `escape_m_s` and `docks`. Every figure is its block's.

- trivial, reads; needs seat; settling
- Answers: `station_sums_are`
- Edge: a few blocks

| argument | type | | what |
|---|---|---|---|
| `population` | number | required |  |
| `living` | text | optional |  |
| `gravity_g` | number (g) | optional |  |
| `power_w` | number (watts) | optional |  |
| `mass_kg` | number (kilograms) | optional |  |
| `port` | true or false | optional | A port (shipyard, dock, refined fuel): the rules' bonus berths. |
| `berths` | number | optional |  |
| `flux_w_m2` | number (W/m²) | optional |  |
| `frame` | Frame | optional |  |

## `built_forms`

MG1: the megastructures of a system, worked out: each one's parts in metres where they stand, its figures, what it needs to hold together, what stands in its way and what it does to its world's warmth. With `try_at` and `try_form` one that is not built yet is worked out too, and nothing is kept. An `audience` (absent: the GM) is given what it has been told of, and tries nothing.

- light, reads; needs seat; settling
- Answers: `built_forms_are`
- Edge: a few blocks per structure

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `audience` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `try_at` | text | optional | The star or world to try one at. |
| `try_form` | Form | optional | The one to try: its kind and the figures set. |
| `instead_of` | text | optional | The structure standing there that the one tried takes the place of. |

## `built_ground`

MG16: the ground people live on, on a structure that has any: a ringworld's floor, the strip round a spun Dyson sphere, the top of a Birch planet. For one that stands (`address`) or one tried (`try_at` with `try_form`), it gives how it lies, each belt's climate, what grows where, how many people its farms feed, and a map of one stretch of it, which is repeated all the way round. An `audience` (absent: the GM) is given what it has been told of, and tries nothing.

- light, reads; needs seat; settling
- Answers: `built_ground_is`
- Edge: a map of 131,072 cells laid out

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `audience` | text | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `address` | address | optional | The structure whose ground is wanted. |
| `try_at` | text | optional | The star to try one at. |
| `try_form` | Form | optional | The one to try: its kind and the figures set. |

## `warm_to`

MG1: the mirror or the sunshade that makes a world a chosen warmth, sized by asking the world's own climate. Where none can, it says why. Nothing is built: `create` with the form it gives builds it.

- light, reads; needs gm; settling
- Answers: `warmed_to`
- Edge: a hundred reads of one world's temperature

| argument | type | | what |
|---|---|---|---|
| `world` | text | required |  |
| `t_k` | number (kelvin) | required | The mean surface temperature wanted, K. |
| `at_s` | date (universe seconds) | optional |  |
| `instead_of` | text | optional | A mirror or shade already there that this one takes the place of. |
| `form` | Form | optional | Figures to keep as set (its distance, what it reflects). |

## `settings_in_force`

SD5: settings blocks by key as the packs in force have them (a pack's `provides.other.<key>`): the topmost loaded pack's, else the built-in one, so a campaign's pack reaches the screens. A key no pack carries is left out of the answer. With `every` each key answers with a list instead, the built-in block and then each pack's, bottom first, for what packs add to rather than replace (a tech ladder's advances).

- trivial, reads; needs seat; settling
- Answers: `settings_are`
- Edge: copies the named blocks out of the loaded packs

| argument | type | | what |
|---|---|---|---|
| `keys` | list of text | required |  |
| `every` | true or false | optional |  |

## `base_sums`

BM1: what a base on the ground needs of its people and its spot: the wall that holds its air, soil over the roof against radiation, power (sun or a reactor, and why), panels, night store, radiators and the wind's push. Ask once with the spot's figures, then again with `shell_m2`, the walls the layout drew, for the heat they lose. Give the `world` and what is not said of the spot is read from it; what is still not known is left out, and so is what needs it.

- trivial, reads; needs seat; settling
- Answers: `base_sums_are`
- Edge: a few blocks; with a world, one world's conditions and its system's field read

| argument | type | | what |
|---|---|---|---|
| `population` | number | required |  |
| `world` | text | optional | The world it stands on: its air, warmth, sunlight, day and radiation in the open are read from it wherever they are not given below. |
| `people` | text | optional | A row of the rules' `people`; default the first. |
| `pressure_pa` | number | optional |  |
| `temperature_k` | number (kelvin) | optional |  |
| `dose_sv_s` | number (seconds) | optional | Radiation in the open, Sv a second. |
| `insolation_w_m2` | number (W/m²) | optional | Starlight at the top of the air, W/m2. |
| `latitude_deg` | number (degrees) | optional |  |
| `solar_day_s` | number (seconds) | optional | The day under the star; left out where one face keeps to it. |
| `gust_m_s` | number (m/s) | optional |  |
| `air_molar_mass_kg_mol` | number | optional |  |
| `shell_m2` | number (m²) | optional | The outer walls the layout drew, m2. |
| `loads` | map | optional | How many there are of each room or thing beside it that draws power of its own (the rules' `loads`), by id. |
| `power` | list of text | optional | What it is to run on: "solar", "fission", "fusion", or solar and one of the others. Left out, what suits the spot. |
| `ships_fuelled` | number | optional | How many ships it can fill from its own tanks. |
| `wares` | list of text | optional | Which of the rules' `stores.wares` its people work at, by id: what a gas field, a refinery or a mine keeps till a ship takes it. |
| `aloft_bar` | number | optional | It floats in the world's air (BM4) at this pressure, bar; 0 asks for the level as warm as its people keep it. The air there stands in for the ground's, and the answer's `aloft` says what it is. |
| `fill` | text | optional | What its envelope is filled with, one of the rules' `float.fills`; left out, the first that lifts enough. |
| `hangs_t` | number (tonnes) | optional | Something already made that hangs under the envelope (DV2), t: a station or a ship given one; with no people asked for, that alone. |
| `docks_t` | number (tonnes) | optional | What craft may weigh, docked to it at once, t: its envelope holds them up as well. |
| `links` | list of text | optional | What its dishes are for (BM7), ids of the rules' `radio.links`: who it talks to and what it listens for. The answer's `links` say how many dishes each takes and how wide; one whose distance is a share of the world's own from its star needs the `world`. |

## `log_flight`

V8 flight log: write one entry of a construct's log on the record, written at `at_s` (the campaign clock). Give one of `piece` (sse-nav `Piece`: `{from_s, to_s?, state, mark, src?, why?}`), `event` (`LogEvent`: `{at_s, kind, mark, ...}`), `name` and `about`, or `withdraw` (an earlier entry's id). A `split` event starts each new construct's log in the state its parent was in then; a `join` docks the construct it names to this one.

- trivial, writes (shared); touches flights, record; needs gm; settling
- Answers: `flight_logged`
- Edge: one record event, and one for each construct a split or join touches

| argument | type | | what |
|---|---|---|---|
| `construct` | address | required |  |
| `piece` | any JSON | optional |  |
| `event` | any JSON | optional |  |
| `name` | text | optional |  |
| `about` | text | optional |  |
| `withdraw` | text | optional |  |
| `writer` | text | optional |  |
| `reason` | text | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `flight_log`

V8 flight log: a construct's log as written by `at_s` (absent: all of it), and with `where_at` and a system (a NAV `fixture`, an inline `nav` system or an adopted universe `system`), where the craft was then.

- light, reads; needs seat; settling
- Answers: `flight_log_is`
- Edge: linear in the record events; with where_at, one Kepler or Lambert solve

| argument | type | | what |
|---|---|---|---|
| `construct` | address | required |  |
| `at_s` | date (universe seconds) | optional |  |
| `where_at` | integer | optional |  |
| `fixture` | text | optional |  |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |

## `solve_flight`

TV1: a planned flight-log piece (a course whose `course` is a voyage leg: `from`, `to`, `course`, `wait_days`) solved into the pieces that place the ship at any second of it: the wait in the planner's parking orbit, then a coast with its own elements, a torch flight or a spiral, each ending on the world it meets (checked in metres). Writes nothing: the screens write the pieces with `log_flight`, so the plan's numbers are kept and never solved again. With a NAV `fixture`, an inline `nav` system or a universe `system`; `accel_g` is the ship's own thrust for a torch flight (absent: the least that crosses in time).

- light, reads; needs seat; settling
- Answers: `flight_solved`
- Edge: one Lambert solve per planned leg

| argument | type | | what |
|---|---|---|---|
| `piece` | any JSON | required |  |
| `accel_g` | number (g) | optional |  |
| `fixture` | text | optional |  |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |

## `flight_track`

TV3: a construct's track for drawing, read at `at_s` (the date the screen shows): each travelling piece as points, in ink behind the date and pencil ahead, stretches with words only as "not recorded" joins, marks (burns, flybys, turnover, stops) with their places, and ticks at even steps of time. By default the voyage under way (or the last) and the one before, with the plan ahead; `from_s` and `to_s`, or `all`, widen it. The construct's log on the record, or one held with `hold_flights`. Writes nothing.

- light, reads; needs seat; settling
- Answers: `flight_track_is`
- Edge: the log assembled and solved once, then points closed-form

| argument | type | | what |
|---|---|---|---|
| `construct` | address | required |  |
| `at_s` | date (universe seconds) | required |  |
| `from_s` | date (universe seconds) | optional |  |
| `to_s` | date (universe seconds) | optional |  |
| `all` | true or false | optional |  |
| `points` | integer | optional |  |
| `fixture` | text | optional |  |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |

## `can_fly`

TV14: can this ship fly this itinerary? The same planner the flight computer flies and the same checks a ship at a world gets, stop by stop from `from` with the tanks carried on: `{can: yes|cost|no, words, stops: [{to, name, aim, can, words, days?, refuels?, propellant_left_t?, dv_left_m_s?, checks}], fails: [{stop, what, words, would_pass}] worst first, missing: [words], dv_full_m_s}`. `stops` are `{to, aim: hold|dock|land|fly_past}`; `cargo_t` replaces the cargo aboard. The builder's "What can it do?" and the place picker ask this and nothing else. Read only.

- medium, reads; needs seat; settling
- Answers: `fly_verdict`
- Edge: one in-system voyage search per stop, and the world checks where it lands

| argument | type | | what |
|---|---|---|---|
| `ship` | ship (a template id, or a Ship) | required |  |
| `from` | text | required |  |
| `stops` | list of Stop | required |  |
| `cargo_t` | number (tonnes) | optional |  |
| `depart_s` | date (universe seconds) | optional |  |
| `window_days` | number (days) | optional | The longest each stop may wait for its window, days (default: the pack's in-system window). A shorter wait is a narrower, quicker search. |
| `direct` | true or false | optional | Judge each stop as one leg straight there, with no refuelling stops between (as `fly` commits them); a much smaller search. |
| `fixture` | text | optional |  |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |
| `at_s` | date (universe seconds) | optional |  |

## `places_for`

TV20: the places of one world a ship might go to (the place picker's list and map draw from this alone): `{body, name, from, places: [{kind: low_orbit|sync_orbit|high_orbit|l_point|construct|site|ground|dive|point, name, target {body, r_m?, l_point?, id?}, default_aim, figures, verdict {can: yes|cost|no, words, way_out}, notes}]}`. Every kind is listed, reachable or not, with the reason. `known` lists the constructs and sites the asking seat knows of there (`{kind: construct|site, id, name, r_m?}`). Read only.

- medium, reads; needs seat; settling
- Answers: `places_found`
- Edge: up to four in-system voyage searches (hold, dock, land, pass) and the world checks

| argument | type | | what |
|---|---|---|---|
| `ship` | ship (a template id, or a Ship) | required |  |
| `from` | text | required |  |
| `body` | text | required |  |
| `known` | list of Known | optional |  |
| `cargo_t` | number (tonnes) | optional |  |
| `depart_s` | date (universe seconds) | optional |  |
| `fixture` | text | optional |  |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `dials` | Dials | optional | The course list's dials and window (as `plan_route`), so each place is worded from the course the list recommends. |
| `window_days` | number (days) | optional |  |

## `commit_flight`

TV10: planned legs (flight-log pieces whose course is a voyage leg, as `plan_voyage` gives them) solved and written to the construct's log in one go, tagged with one flight id, with depart and arrive stops. The planned pieces and events already ahead of the ship from the first leg's start are withdrawn first (a new plan replaces the old). `accel_g` is the ship's thrust for torch legs. With a NAV `fixture`, an inline `nav` system or a universe `system`.

- light, writes (shared); touches flights, system, record; needs gm; settling
- Answers: `flight_committed`
- Edge: one solve per leg, then one record event per piece

| argument | type | | what |
|---|---|---|---|
| `construct` | address | required |  |
| `legs` | list of any JSON | required |  |
| `accel_g` | number (g) | optional |  |
| `writer` | text | optional |  |
| `at_s` | date (universe seconds) | required |  |
| `fixture` | text | optional |  |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |

## `fly`

RO1 (ship roles design 4.2): fly a construct through `stops` in one step. Each leg is planned as `plan_route` plans it (the drive's course from the planner's candidates), the whole itinerary is judged by `can_fly`, and the legs are written by the same code as `commit_flight`, back to back: a stop's hold is its `hold_days` stretched by the ship's slack (1 less `ship.discipline`, from the ship, else its `ship.owner`, else 0.5) times a keyed draw on the universe seed, the ship's address and its stop count. Only stopped time stretches. A stop with `do: "refuel"` (RF3) fills the tanks (to `amount_t` tonnes, else full) and makes up the stores aboard from what the world there holds and the ship has the gear to use, over the pack's refuelling days; the world's own amounts go down by what was used. Where it cannot, that is a no (`refuel_if_can`: it goes on without). A no from `can_fly`, or a leg longer than `max_leg_days`, flies nothing and says why. The answer is `commit_flight`'s flight, the verdict and each stop's hold.

- medium, writes (shared); touches flights, system, record; needs gm; settling
- Answers: `flown`
- Edge: one route plan and one can_fly search per stop, then commit_flight's solves and events

| argument | type | | what |
|---|---|---|---|
| `construct` | address | required |  |
| `ship` | ship (a template id, or a Ship) | optional | A ship template id or a ship record, as `can_fly` takes it (the GM's own numbers). Absent: the construct's own ship, from its `construct.design` (summed as `ship_sums` sums it) or its `construct.nav_ship` template. |
| `from` | text | required | Where it starts (a body address or name). |
| `stops` | list of any JSON | required | The stops in order: `{to, aim?, hold_days?}` (aim hold, dock, land or fly_past; a fly-past never holds). |
| `drive` | text | optional | `fastest`, `balanced` (the default) or `thrifty`: the planner's course for each leg. |
| `max_leg_days` | number (days) | optional | The longest leg it takes, waiting included, days. |
| `depart_s` | date (universe seconds) | required | When it is free to leave the first place (universe seconds). |
| `accel_g` | number (g) | optional | The thrust for torch legs, g (as `commit_flight`). |
| `writer` | text | optional |  |
| `at_s` | date (universe seconds) | required |  |
| `fixture` | text | optional |  |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |

## `change_flight`

TV10: change a construct's flight at `when_s` (design section 10): `cancel` drops the plan ahead and keeps the path it is on (in orbit, on the ground or docked it simply stays; on its way it drifts on the conic it was on), replying what that does and its risk; `put_back` (GM) withdraws the flight under way as if it had not flown; `move` (GM) puts it at once in the state `to` gives (an orbit, landed or docked piece state). Each writes a dated line saying so. Delay and a new course are a cancel and a new `commit_flight`.

- light, writes (shared); touches flights, system, record; needs gm; settling
- Answers: `flight_changed`
- Edge: the log solved once, then a few record events

| argument | type | | what |
|---|---|---|---|
| `construct` | address | required |  |
| `change` | text | required |  |
| `when_s` | date (universe seconds) | required |  |
| `to` | any JSON | optional |  |
| `dry_run` | true or false | optional | Say what the change would do (for cancel: `does` and `risk`) and write nothing. |
| `ship` | ship (a template id, or a Ship) | optional | The ship as held when the flight began (a NAV ship or template, as `flight_figures` takes): a cancel under way keeps what its burns have used, by the rocket law at its exhaust speed, and `tanks` in the reply says what is left. Without it the split is even by change of speed, and a tank the record never set is left alone. |
| `writer` | text | optional |  |
| `at_s` | date (universe seconds) | required |  |
| `fixture` | text | optional |  |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |

## `flight_figures`

TV6: the Flight HUD's figures for a construct at `at_s` (ship flight design section 9.1), from its log on the record and `ship` (a NAV ship or template, as held when the voyage under way began): `{figures: [{id, label, value, unit, words, why}], target?, light?, voyage?, notes}`. Figures: `dv_tanks`, `dv_needed`, `next_burn`, `speed_target`, `range_target`, `braking` (with `committed`), `g_now`, `g_peak`; each `why` names the block that made it (`sse.flight.*`, `sse.ship.stage_dv`) and its inputs. `light` is the delay to `light_to`, or to the log's first place (the construct's home) when absent. Writes nothing.

- light, reads; needs seat; settling
- Answers: `flight_figures_are`
- Edge: the construct's log solved once (cached), its voyage's marks, and a few block runs

| argument | type | | what |
|---|---|---|---|
| `construct` | address | required |  |
| `at_s` | date (universe seconds) | required |  |
| `ship` | ship (a template id, or a Ship) | optional |  |
| `light_to` | text | optional |  |
| `fixture` | text | optional |  |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |

## `flight_now`

TV2: where a construct is in its flights at `at_s`, read from its flight log on the record (the one record of where a ship is; the screens' `party.at` reads this): `{stage, at?, with?, kind, r_m?, v_m_s?, words, mark, arrive_s?, departs_s?, next_mark?}`. `stage` is parked, landed, docked, mounted, coasting, burning, before_capture, between_stars, gone, or before (its log has not begun); `at` is the place's address while parked, landed, docked or mounted; `cancel` `{does, risk}` says what cancelling would do at that second. With a NAV `fixture`, an inline `nav` system or a universe `system`. Writes nothing.

- light, reads; needs seat; settling
- Answers: `flight_now_is`
- Edge: the construct's log solved once (cached), then one closed-form read

| argument | type | | what |
|---|---|---|---|
| `construct` | address | required |  |
| `at_s` | date (universe seconds) | required |  |
| `fixture` | text | optional |  |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |

## `ships_at`

TV3: every ship in a system at `at_s` (ship flight design section 7): each construct with a flight log on the record, and each log held with `hold_flights`, placed by one closed-form read of its log. A read only: nothing about a ship depends on whether it was asked for. With `audience` (absent: the GM), players get the constructs their scene of the system shows, and held logs marked public. `follow` names a craft of the held logs to be listed by itself where it is, with its place beside its world, and not counted among those gathered there.

- light, reads; needs seat; settling
- Answers: `ships_are`
- Edge: one closed-form read per logged ship; held logs solved once per system

| argument | type | | what |
|---|---|---|---|
| `at_s` | date (universe seconds) | required |  |
| `audience` | text | optional |  |
| `fixture` | text | optional |  |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |
| `follow` | text | optional |  |

## `hold_flights`

TV3: hold flight logs for drawing, beside the record (a pack's recorded flights, such as Sol today's): kept in the open universe's memory under `source`, never in the record, read by `ships_at` and `flight_track`. The same source again replaces its logs; an empty list lets them go. `public` (default true): every audience may see them, as published history. With `system`, the logs are read only in that system (a pack's logs name its own copy of the Solar System's worlds); absent, in any.

- light, writes (local); touches flights; needs seat; settling
- Answers: `flights_held`
- Edge: parses the logs; solved on the first read in each system

| argument | type | | what |
|---|---|---|---|
| `source` | text | required |  |
| `system` | address | optional |  |
| `logs` | list of any JSON | required |  |
| `public` | true or false | optional |  |
| `count_from` | text | optional | What the logs' dates count from: `"origin"` (default, universe seconds) or `"present"` (seconds from the universe's present, as a pack's `dates.count_from` declares; Sol today's do). |

## `orbit_stability`

ST1: whether the orbits at or under `system` last (Hill spacing, angular momentum deficit, moon limits, Kozai-Lidov swings, binary limits), each check a formula block shown with its numbers. Reads the universe's facts at `at_s` (absent: all of them), or `bodies` (`[{address, facts}]`); `add` (same shape) is laid over them, and then only the checks that concern the added bodies come back (the card's verdict on add).

- light, reads; needs seat; settling
- Answers: `orbit_stability_is`
- Edge: linear in bodies, plus the outer bodies of each (Kozai); 16 Newton steps per neighbour pair

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `bodies` | list of any JSON | optional |  |
| `add` | list of any JSON | optional |  |
| `at_s` | date (universe seconds) | optional |  |

## `set_campaign_now`

Set the campaign's now (`campaign.now` on the universe root, a `time.campaign_now` event). It moves forwards or back. Moving it forwards runs every program due by the new now (RO2: a `wake_s` at or before it), in order of time then address, each at its own wake second; a tick may wake again inside the span and is taken in turn. At most the stack's tick budget per move; `left` says what remains.

- light, writes (shared); touches clock, record, flights; needs gm; settling
- Answers: `campaign_now_is`
- Edge: one universe event, then one tick per due program (each a fly's plans and solves), at most the tick budget

| argument | type | | what |
|---|---|---|---|
| `at_s` | date (universe seconds) | required |  |

## `campaign_now`

The campaign's now (absent if never set).

- trivial, reads; needs seat; settling
- Answers: `campaign_now_is`
- Edge: a scan of the universe events

## `calendar`

The calendar the screens show: the campaign's own shown calendar (`set_calendars`), else the top pack's (`provides.other.calendar`), checked at load. With the campaign's whole list when it has one.

- trivial, reads; needs seat; settling
- Answers: `calendar_is`
- Edge: read at load, or a scan of the universe events

## `set_calendars`

Write the campaign's own calendars (a GM's, or a V3 import's): each in a pack calendar's shape (`epoch_s` whole seconds from the universe's present), and the name of the one shown (the first when absent). It replaces the list; an empty list clears it, and the pack's shows again.

- trivial, writes (shared); touches record; needs gm; settling
- Answers: `calendar_is`
- Edge: one universe event

| argument | type | | what |
|---|---|---|---|
| `calendars` | list of any JSON | required |  |
| `shown` | text | optional |  |

## `intents`

The intent registry (J5): built-in kinds and the stack's (`provides.other.intents`), with their fields, who applies them and whether they ever apply without the GM; the seat plan in force; and intents waiting for the GM. GM machine only.

- light, reads; needs gm; settling
- Answers: `intents_listed`
- Edge: linear in the record events

## `set_seats`

Store the seat plan (as the chart room's `SeatPlan.seats`, plus `program` for a program-driven seat). A GM seat is always present.

- trivial, writes (shared); touches session, record; needs gm; settling
- Answers: `seats_set`
- Edge: one record event

| argument | type | | what |
|---|---|---|---|
| `seats` | list of any JSON | required |  |
| `at_s` | date (universe seconds) | required |  |

## `send_intent`

A seat sends an intent (`{kind, ...fields}`): the one intent system. The kernel checks it against the registry and the seat, then applies it, queues it for the GM, or refuses it (the one rule, `decide`). `check_only` decides and writes nothing. A player sends only as its own seat; the GM's machine judges a player's request by naming the seat it bound that screen to (`for_seat`, the seat plan's seat, GM only). It is the intent door itself (like `replay`): the session logs the intent it carries and sends it to every screen, so it is never wrapped in a `write`.

- light, writes (local); touches session, record; needs seat; settling
- Answers: `intent_sent`
- Edge: one fold for a validity condition, then the intent's own request

| argument | type | | what |
|---|---|---|---|
| `seat` | text | required |  |
| `intent` | any JSON | required |  |
| `at_s` | date (universe seconds) | required |  |
| `check_only` | true or false | optional |  |
| `for_seat` | any JSON | optional |  |

## `templates`

The stack's templates (J7, `provides.other.templates`).

- trivial, reads; needs seat; settling
- Answers: `templates_listed`
- Edge: read at load

## `create`

Make an authored object from a template under `under` (`<under>/<kind>:<key>`, the next free number when no key): its facts, tags and programs in one universe event, its kept values in the record. GM machine only. In place of a template, `design` makes one built to a design (`construct.design`), so a stack with no game pack can place what its Shipyard holds.

- light, writes (shared); touches system, flights, record; needs gm; settling
- Answers: `created`
- Edge: one universe event and one record event per kept value

| argument | type | | what |
|---|---|---|---|
| `template` | text | optional |  |
| `design` | BuiltTo | optional |  |
| `under` | text | required |  |
| `key` | text | optional |  |
| `name` | text | optional |  |
| `known` | text | optional | Who knows of it from its first moment: `gm_only`, and no player does until they are shown it; or the address of a thing already there, and it is as known as that. Left out, as what it is under. |
| `at_s` | date (universe seconds) | required |  |

## `retire`

Take an object made from a template out of play (`retired`). Nothing is deleted.

- trivial, writes (shared); touches system, flights, record; needs gm; settling
- Answers: `retired`
- Edge: one universe event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `reason` | text | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `rehost`

K13 (editing design 10A, R4): put `address`, with everything round it, round `to` from `at_s`, keeping a tidy round orbit at its present distance (`tidy`, the default) or its present position and motion (`motion`; refused, by name, if that is not bound to `to`). Worked out in the barycentre hierarchy; one authored edit, so one Undo.

- light, writes (shared); touches system, flights, record; needs gm; settling
- Answers: `authored`
- Edge: the system's orbits at one time, one universe event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `to` | text | required |  |
| `keep` | Keep | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `preview_tree`

K13 (editing design 10A, R1): the system's family tree before and after `edits` (requests such as `set_authored_batch`, `rehost`, `withdraw`), with each body's host, pair label and verdict, and the bodies whose place or verdict changed. Nothing is written.

- light, reads; needs seat; settling
- Answers: `tree_previewed`
- Edge: a copy of the universe, the edits, the orbits and stability checks twice

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `at_s` | date (universe seconds) | required |  |
| `edits` | list of any JSON | required |  |

## `split_construct`

RS4: split a construct at `at_s`. The named parts (`part.<id>.*` facts) and `mass_kg` more move to a new construct of the same kind beside it (`key`, else the next free number; `name`, else the old name and the first part), which carries `split.from`. `construct.mass` drops by what moved.

- trivial, writes (shared); touches system, flights, record; needs gm; settling
- Answers: `construct_split`
- Edge: one universe event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `key` | text | optional |  |
| `name` | text | optional |  |
| `parts` | list of text | optional |  |
| `mass_kg` | number (kilograms) | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `join_constructs`

RS4: join `with` to `address` at `at_s`: `dock` (the default; `with` carries `docked.to`), `undock`, or `merge` (its parts and mass move across and it is retired with `joined.into`).

- trivial, writes (shared); touches system, flights, record; needs gm; settling
- Answers: `constructs_joined`
- Edge: one universe event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `with` | text | required |  |
| `how` | How | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `mount_construct`

CM1: capture. `address` is mounted on `on` at `at_s`, at one of the five places (`front`, `behind`, `inside`, `hull`, `outside`), at the carrier's `port` and its own `own_port` if named, in `bay` for inside, at `along_m` and `clock_deg` on the hull or outside (and `stand_off_m` for outside), held by `bond` (default: fixed on the axis, rest in a bay, latch on the hull or outside), passing `lines` (propellant, power, air, people). Nothing moves between the two.

- trivial, writes (shared); touches system, flights, record; needs gm; settling
- Answers: `construct_mounted`
- Edge: one universe event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `on` | text | required |  |
| `place` | Place | required |  |
| `port` | text | optional |  |
| `own_port` | text | optional |  |
| `bay` | text | optional |  |
| `along_m` | number (metres) | optional |  |
| `clock_deg` | number (degrees) | optional |  |
| `stand_off_m` | number (metres) | optional |  |
| `bond` | Bond | optional |  |
| `lines` | list of text | optional |  |
| `push_m_s` | number (m/s) | optional |  |
| `berth` | Berth | optional | Where it sits on the carrier, measured from the two builds: its middle from the carrier's middle (`at_m`) and its axes `x`, `y` in the carrier's frame, and the way `out`. It is drawn there, and leaves from there. With `come` it is not there at once (AT3): it comes in over `over_s` from where it stood, in the carrier's frame as that stood then, lines up `clear_m` before the port and goes straight in, and takes up the carrier's own `turn` on the way. |
| `heading` | Heading | optional | The heading the compound's root takes if it holds none, or if this one turns and its own does not. |
| `ends` | Ends | optional | AT3: how both are built and what a line between them would be made of (as `line_construct` takes them). With these, one held by a carrier that turns joins its turn: from the second it is there the two go round the mass they share, with the turning they brought. |
| `made` | Made | optional |  |
| `authored` | true or false | optional | CM2: write it `authored` when the flight logs have the two craft further apart than a capture allows (it is then made, with a note). |
| `fixture` | text | optional | CM2: the system the flight logs are read in (a NAV `fixture`, an inline `nav` system or an adopted universe `system`), to check the capture's reach; without one it is not checked. |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `release_construct`

CM1: release. `address` leaves what carries it at `at_s` (`from`, when named, must be its carrier); `push_m_s` overrides the mount's separation push. Nothing moves; a dock (`docked.to`) is released the same way.

- trivial, writes (shared); touches system, flights, record; needs gm; settling
- Answers: `construct_released`
- Edge: one universe event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `from` | text | optional |  |
| `push_m_s` | number (m/s) | optional |  |
| `fixture` | text | optional | CM2: the system the released construct's first flight-log piece is worked out in (as for `mount_construct`); without one the carrier's orbit is copied and the push only noted. |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `point_construct`

AT3: which way a free craft points, and how it turns. With `heading` it points so, and does not turn unless `rpm` says; without it the craft goes on from how it stands. `rpm` has it turning that fast `over_s` seconds after `at_s`, about the line it turns about already, or `axis` in its own frame, or else what is its orbit's pole as it stands; `from_rpm` is what it turns at now where the record does not say (a state of its design that turns).

- trivial, writes (shared); touches system, flights, record; needs gm; settling
- Answers: `construct_pointed`
- Edge: one universe event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `heading` | Heading | optional |  |
| `rpm` | number | optional |  |
| `from_rpm` | number | optional |  |
| `axis` | list of number | optional |  |
| `over_s` | number (seconds) | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `craft_limits`

DS1: how near a craft's hull is to coming apart: every joint between two parts, what it carries under a push of `push_m_s2` from outside along the ship (absent: its own engines at full), what it breaks at, and the pushes the whole is built for and breaks at. `at_m` says where the middle of each part is on the build as drawn, by its key. The game master's alone: nothing breaks by itself, and what a hull can really take is not told to players.

- light, reads; needs gm; settling
- Answers: `craft_limits_are`
- Edge: one pass over the ship's parts a joint

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `at_m` | map | optional |  |
| `push_m_s2` | number (m/s²) | optional |  |
| `outside_pa` | number | optional | The pressure round it, Pa; absent: none, in space. |
| `at_s` | date (universe seconds) | required |  |

## `doors_of`

DK2: a craft's or a building's doors that another can go through, as they stand at `at_s`: open, shut or moving, and whether each opens by itself for a visitor. With `visitor`, how that craft goes behind each, from the sizes kept on the two designs; `fit` is null where either is not known yet, which is never a no. Who is inside now is not counted here.

- light, reads; needs seat; settling
- Answers: `doors_are`
- Edge: one pass over a build's parts, and a door's walls each way round

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `visitor` | text | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `ask_door`

DK2: ask one door to open or shut, nothing else on the craft moving. It takes its own time; `there_s` is when it is done. By hand it stays as it is left. For a craft that comes or goes (`visitor`, its address) it opens, and shuts by itself from `through_s`, or from the last one's with several; with no `through_s` it stays open until that craft asks again, with one or with `open: false`. A door open already, by hand or by the craft's state, is left alone. One the game master keeps shut answers `granted: false` with the reason in words, and nothing is written.

- light, writes (shared); touches system, flights, record; needs gm; settling
- Answers: `door_asked`
- Edge: one universe event, and one for each later ask of its doors already written

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `door` | text | required | The key of the part it is in. |
| `open` | true or false | required |  |
| `visitor` | text | optional |  |
| `through_s` | integer (seconds) | optional | When that craft is through the door. |
| `at_s` | date (universe seconds) | required |  |

## `destroy_craft`

DS1: the game master destroys a craft at `at_s`. `cause` is how: `hull` (it gives way at its weakest joint, under `push_m_s2` or as if pushed just that far), `self_destruct` (charges on its tanks and joints). What it holds goes off where fuel and what burns it both spill. Craft attached to it are let go first. The break is worked out once and written as one fact, the same for everybody; players see the craft as they last knew it until `told`. `amend_break` takes it back.

- light, writes (shared); touches system, flights, record; needs gm; settling
- Answers: `craft_broken`
- Edge: one universe event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `cause` | text | required |  |
| `at_m` | map | optional |  |
| `push_m_s2` | number (m/s²) | optional |  |
| `outside_pa` | number | optional |  |
| `heading` | Heading | optional | Which way it points, where the record does not say. |
| `told` | true or false | optional |  |
| `fixture` | text | optional |  |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `amend_break`

DS1: tell players of a craft's break (`told`), or keep it from them; with no `told`, take the break back, and the craft is whole again.

- trivial, writes (shared); touches system, flights, record; needs gm; settling
- Answers: `break_amended`
- Edge: one universe event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `told` | true or false | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `line_construct`

AT2: a word to the line between `address` and what carries it: `let_out_m` of line out, or turning together at `rpm`, `over_s` seconds after `at_s`. The two turn about the centre of mass they share, about the pole of their orbit, and line let out while they turn slows them (`sse.ship.pair_inertia` and its neighbours). `ends` gives both craft as their builds have them, and is needed the first time; masses kept on the record win over it. `made` is the line itself.

- trivial, writes (shared); touches system, flights, record; needs gm; settling
- Answers: `line_worked`
- Edge: one universe event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `let_out_m` | number (metres) | optional |  |
| `rpm` | number | optional |  |
| `over_s` | number (seconds) | optional |  |
| `ends` | Ends | optional |  |
| `made` | Made | optional |  |
| `fixture` | text | optional |  |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `transfer_propellant`

CM3: move `t` tonnes of propellant from `from` to `to` at `at_s`, across mounts that carry a `propellant` line (the two in one compound at that second). Moves the kept `fuel.propellant` (or `fuel.jump` with `tank: "jump"`) on both and, where both have one, their `construct.mass`. Each tank needs a kept level, or `from_held_t`/`to_held_t`: a level never set reads "full", which the kernel cannot put a number on by itself.

- trivial, writes (shared); touches system, flights, record; needs gm; settling
- Answers: `propellant_transferred`
- Edge: one record event

| argument | type | | what |
|---|---|---|---|
| `from` | text | required |  |
| `to` | text | required |  |
| `t` | number | required |  |
| `tank` | text | optional |  |
| `writer` | text | optional |  |
| `reason` | text | optional |  |
| `from_held_t` | number (tonnes) | optional | What `from` holds, in tonnes, where its record keeps no level yet (a tank never set is full, and only its build says how much that is). |
| `to_held_t` | number (tonnes) | optional | The same for `to`. |
| `authored` | true or false | optional | The game master's word that a hose was run (AT3): the two must be held together, but a mount on the way need not name the line. |
| `at_s` | date (universe seconds) | required |  |

## `staging_dv`

CM5 part 2: the delta-v of a stack that drops each stage as it empties (design 6.5). `stages` in the order they burn, each a `construct` (its whole mass and kept `fuel.propellant` at `at_s`) or `dry_kg` and `propellant_kg`, with its `exhaust_m_s` and whether it `drops` when spent (default true). `payload` constructs or `payload_kg` ride on top. Each stage runs `sse.ship.stage_dv`. A stage's `beside` boosters light with it and drop as they empty (parallel staging, CM5 part 3): each engine then gives `thrust_n`, and each phase burns at the blended exhaust speed of the engines firing (`sse.ship.blended_exhaust`), listed in the stage's `phases`.

- light, reads; needs seat; settling
- Answers: `staging_worked`
- Edge: one rocket sum per stage, linear in the stages' parts

| argument | type | | what |
|---|---|---|---|
| `stages` | list of StageIn | required |  |
| `payload` | list of text | optional |  |
| `payload_kg` | number (kilograms) | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `intent_decide`

The GM answers a queued intent; yes applies it at `at_s` (default: when it was sent).

- light, writes (shared); touches system, flights, known, record, session; needs gm; settling
- Answers: `intent_decided`
- Edge: the intent's own request

| argument | type | | what |
|---|---|---|---|
| `proposal` | text | required |  |
| `approve` | true or false | required |  |
| `at_s` | date (universe seconds) | optional |  |

## `programs`

The stack's programs (`provides.other.programs`, J6), the campaign's limit and the programs running at `at_s` (default: latest).

- trivial, reads; needs seat; settling
- Answers: `programs_listed`
- Edge: read at load, plus a fold of the record

| argument | type | | what |
|---|---|---|---|
| `at_s` | date (universe seconds) | optional |  |

## `attach_program`

Start `program` on `address` (an object whose template lists it), driving `seat` (a program seat naming that program). A program that only flies standing orders needs no `seat`, and runs on anything whose `orders.ship_role` names it (RF3). GM machine only.

- trivial, writes (shared); touches system, record; needs gm; settling
- Answers: `program_attached`
- Edge: one record event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `program` | text | required |  |
| `seat` | text | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `detach_program`

Stop the program on `address`. GM machine only.

- trivial, writes (shared); touches system, record; needs gm; settling
- Answers: `program_detached`
- Edge: one record event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `at_s` | date (universe seconds) | required |  |

## `programs_step`

One tick for every running program at `at_s`: follow transitions, then sense through the seat's audience, pick and send the state's intent; then run the rules so its effects land. GM machine only.

- light, writes (shared); touches system, flights, known, record, session; needs gm; settling
- Answers: `programs_stepped`
- Edge: per running program (at most the campaign's limit) one scene, a few conditions and one intent, then a rules step

| argument | type | | what |
|---|---|---|---|
| `at_s` | date (universe seconds) | required |  |

## `codes`

Game-system codes (handoff 7A part 1) for every body at or under `scope` at `at_s`, read by a pack's code sheet (`sheet`, or the first one in the stack): each digit with its why, the lines (a UWP), and the rule groups (trade codes, zones). Count digits count bodies in the same system. Read-only; GM machine (it reads every fact).

- light, reads; needs gm; settling
- Answers: `codes`
- Edge: one classification per digit per body, rules per body, linear in the system

| argument | type | | what |
|---|---|---|---|
| `scope` | address | required |  |
| `sheet` | text | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `import_sector`

Import a community sector file (handoff 7A part 4) into the open universe through a code sheet: UWP lines, legacy SEC or T5 tab-delimited text (`format`: `t5_tab`, `sec`, `uwp_lines`; detected when left out). Without `apply` it is a preview and changes nothing; with it every world becomes authored events at `at_s` (one for its facts, one more for any impossible ones, kept and marked), so the import can be undone and replayed.

- light, writes (shared) when `apply` is given; otherwise reads; touches sky, system, record; needs gm; settling
- Answers: `sector_import`
- Edge: one code-sheet plan per world line; with grow, up to 6 pinned formation runs per world (heavy for a whole sector)

| argument | type | | what |
|---|---|---|---|
| `text` | text | required |  |
| `format` | text | optional |  |
| `sheet` | text | optional |  |
| `apply` | true or false | optional |  |
| `grow` | true or false | optional | With `apply`: grow each world's whole system first (formation pinned to the coded main world, giant and belt counts searched), adopt it, and write the coded facts on the grown main world. |
| `metadata` | text | optional | The sector's metadata XML (name, subsectors, routes). Its routes between two imported worlds become links (`set_link`, kind the route's type, source "import_sector"); routes reaching another sector, or a hex with no world, are listed as left out. |
| `route_audience` | any JSON | optional | Who knows the imported routes (as `set_link`'s `audience`; absent: the GM only, until the GM tells the players). |
| `route_tier` | text | optional | The routes' "Known to" rung (as `set_link`'s `tier`). |
| `at_s` | date (universe seconds) | required |  |

## `roll_profile`

A pack's rolled profile (WBH part 2, `provides.other.rolls`) for one world: each step's dice, drawn from the universe's seed (the same on every device), read against the world's codes on the program's sheet. A code set by hand is kept unless `reroll`. Without `apply` it is a preview; with it the results become one authored event at `at_s`, each code beside a `roll.<program>.<step>` fact saying how it was rolled. GM machine only.

- light, writes (shared) when `apply` is given; otherwise reads; touches system, record; needs gm; settling
- Answers: `profile_rolled`
- Edge: one code reading of one world, then a few dice

| argument | type | | what |
|---|---|---|---|
| `program` | text | required |  |
| `body` | text | required |  |
| `reroll` | true or false | optional |  |
| `apply` | true or false | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `export_sector`

Write a campaign's mapped systems (those with `map.hex`) at or under `scope` as a sector file (`format`: `t5_tab`, `sec`, `uwp_lines`): each system's main world (the body carrying `provenance.code`, or tagged `main_world`) read through the code sheet at `at_s`.

- light, reads; needs gm; settling
- Answers: `sector_export`
- Edge: one code reading per mapped system

| argument | type | | what |
|---|---|---|---|
| `scope` | address | required |  |
| `format` | text | required |  |
| `sheet` | text | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `sector_map`

The hex map's worlds (handoff 7A part 4): each mapped system (`map.hex`) at or under `scope`, its main world read through the code sheet (`sheet`, or the first in the stack) at `at_s`. Read only; GM machine.

- light, reads; needs gm; settling
- Answers: `sector_mapped`
- Edge: one code reading per mapped system

| argument | type | | what |
|---|---|---|---|
| `scope` | address | required |  |
| `sheet` | text | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `home_galaxy`

GZ12: the universe's home galaxy, one of the web's own catalogued haloes: the GM's choice (`set_home`) if made, else the halo that best fits the cosmology pack's home wish, searched cell by cell outward from the origin cell. Worked out once per universe; read only. With `route` (V9w7): also `route`, the way along the web's strands from the remembered entry place to home, 8 to 40 comoving `[x, y, z]` in Mpc where the strands are drawn today; null with no entry place, or one within 15 Mpc of home.

- medium, reads; needs seat; settling
- Answers: `home_galaxy`
- Edge: the first time per universe, searches the halo cells round the origin for the best fit to the home wish (1 to 125 cells of big haloes, about 0.005 to 0.4 s native), then kept; `route` adds about 0.1 s; read only

| argument | type | | what |
|---|---|---|---|
| `route` | true or false | optional |  |

## `set_home`

GZ12 "Make this home": choose another catalogued halo (`…/cell:x.y.z/halo:n`) as the universe's home, written as one record event; `halo` absent or null returns to the web's own choice. `entry` (V9w7): the place on the web the Grand Zoom sets out from, comoving Mpc, kept with the choice; absent, the one kept stays. Every op that reads the campaign's galaxy follows it. GM machine only.

- medium, writes (shared); touches sky, system, record; needs gm; settling
- Answers: `home_set`
- Edge: reads the chosen halo's cell to check it, then one record event

| argument | type | | what |
|---|---|---|---|
| `halo` | text | optional |  |
| `entry` | list of number | optional |  |

## `star_slot`

GZ13: a system's star slot, the drawn star of the home galaxy it stands for (given at adoption, or the GM's move), with where it is, what of it is authored over the drawn star, and advice where the authored star is unusual for that birthplace. Read only.

- medium, reads; needs seat; settling
- Answers: `star_slot`
- Edge: reads the home galaxy's stars (kept per universe) and one origin reconstruction; read only

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |

## `set_star_slot`

GZ13 "Move it": give a system another drawn star as its slot (`…/halo:n/cell:x_y_z/sys:f<frame>k<slot>`), or with `star` absent look again as at adoption. The old slot's star goes back to the fill. GM machine only.

- medium, writes (shared); touches sky, system, record; needs gm; settling
- Answers: `star_slot_set`
- Edge: draws the chosen star (or searches up to 343 cells of 10 pc round the Sun's place), then two to three record events

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `star` | text | optional |  |

## `site_history`

GZ13: what a system's star slot has lived through, from its birth (or `from_myr`) to now (or `to_myr`), galaxy time in Myr: supernovae, kilonovae, gamma-ray bursts, nucleus episodes, close passes of other stars and spiral-arm crossings on the star's own path (G6). Read only.

- heavy, reads; needs seat; settling
- Answers: `site_history`
- Edge: the event layer along the slot star's path over the window: every cell the path passes within reach of, per time bin; read only

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `from_myr` | number (million years) | optional |  |
| `to_myr` | number (million years) | optional |  |

## `read_galaxy_events`

TF2: the home galaxy's supernovae, kilonovae and gamma-ray bursts between `from_myr` and `to_myr` (galaxy time, Myr), in a sphere of `radius_pc` round `centre_pc` (the galaxy's frame at the window's middle, pc) or, with no centre, the whole disc. Each burst names the charted worlds its jets point at. More than `limit` expected events (default 20,000) returns the expected counts alone, for a glow by rate. `kinds` narrows it to some of core_collapse, type_ia, kilonova, gamma_ray_burst (bursts alone skip the supernova draw, so a long window is cheap). Read only.

- heavy, reads; needs seat; settling
- Answers: `galaxy_events_read`
- Edge: the nested event draw over the window and region: a whole disc's first read about a fifth of a second natively, then about a tenth per read of up to 100,000 years (space weights kept per galaxy); refuses windows that run backwards; past `limit` expected events, counts only

| argument | type | | what |
|---|---|---|---|
| `from_myr` | number (million years) | required |  |
| `to_myr` | number (million years) | required |  |
| `centre_pc` | list of number (parsecs) | optional |  |
| `radius_pc` | number (parsecs) | optional |  |
| `limit` | integer | optional |  |
| `kinds` | list of text | optional |  |

## `place_chain`

GZ2: one read for the whole chain of places, from the cosmic web down to `address` (a system, a body in it, or with `lat_deg` and `lon_deg` a site on a body) at campaign time `at_s` (default the campaign's now): each rung's target with its position, velocity, natural size and orientation in its parent's frame, and honesty marks. Read only.

- medium, reads; needs seat; settling
- Answers: `place_chain`
- Edge: reads the home galaxy (kept per universe), the slot star's orbit and the system's orbits at three times; read only

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `at_s` | date (universe seconds) | optional |  |
| `lat_deg` | number (degrees) | optional |  |
| `lon_deg` | number (degrees) | optional |  |

## `halo_cell`

G2 for V9's cluster map: one halo cell (8 Mpc a side at pack defaults) of the open universe, its haloes biggest first down to `min_mass_msun` (default 1e10, the catalogue floor), at most `limit` (default 300), with the mass function they were drawn from. Read only.

- medium, reads; needs seat; settling
- Answers: `halo_celled`
- Edge: one cell's haloes drawn from the mass function, each placed on the web and given a growth history and mergers (about 0.1 to 1 s native)

| argument | type | | what |
|---|---|---|---|
| `cell` | list of integer | optional |  |
| `min_mass_msun` | number | optional |  |
| `limit` | integer | optional |  |

## `read_cell_events`

TF3: one halo cell's galaxies' supernovae, kilonovae and gamma-ray bursts between `from_myr` and `to_myr` (universe time, Myr), the biggest `galaxies` (default 300) above `min_mass_msun` (default 1e10), each from its own history. A burst is a burst only when home lies in one of its jets. More than `limit` expected events (default 20,000) returns the counts and rates alone, for a glow by rate. The home galaxy is named and left to `read_galaxy_events`. Read only.

- heavy, reads; needs seat; settling
- Answers: `cell_events_read`
- Edge: one halo cell's galaxies grown (kept per world) and each one's events drawn over the window by halves of time; past `limit` expected events, counts and rates only

| argument | type | | what |
|---|---|---|---|
| `cell` | list of integer | optional |  |
| `from_myr` | number (million years) | required |  |
| `to_myr` | number (million years) | required |  |
| `min_mass_msun` | number | optional |  |
| `galaxies` | integer | optional |  |
| `limit` | integer | optional |  |
| `kinds` | list of text | optional |  |

## `matter_budget`

DM3: one halo cell's matter ledger today: dark matter in catalogued haloes, in haloes below the catalogue floor and never collapsed; ordinary matter as stars, cold gas, hot halo gas, thrown-out gas, black holes and gas between galaxies; and the cell's volume and matter by web environment. Read only.

- medium, reads; needs seat; settling
- Answers: `matter_budgeted`
- Edge: one cell's haloes, G3 once per half dex of halo mass, the mass function below the catalogue floor and the cell's environments (about 0.1 to 1 s native)

| argument | type | | what |
|---|---|---|---|
| `cell` | list of integer | optional |  |

## `star_cell`

G5 through the kernel (night sky design, Y7a): one 10 pc star cell of the campaign's galaxy at `t_myr` (default the campaign's now), its fill as today's rules draw it and the campaign's promoted stars read back as stored. With no `cell`, the cell at the Sun's radius. Read only.

- medium, reads; needs seat; settling
- Answers: `star_celled`
- Edge: grows the campaign's galaxy, then draws one 10 pc cell (tens of systems) with its pins; read only

| argument | type | | what |
|---|---|---|---|
| `cell` | list of integer | optional |  |
| `t_myr` | number (million years) | optional |  |
| `own` | true or false | optional | Also the campaign's own systems that have a place among the stars, wherever they are: `own: [{system, name, star, xyz_pc}]`. |

## `local_stars`

LG1 (the Local galaxy map, parity F1): every star system within `radius_pc` (default 15, at most 50) of a centre at `t_myr` (default the campaign's now), where it is from the centre and its velocity against the centre (km/s), from each star's own orbit in closed form. The centre is a campaign system (at its star slot), a star's address, a galactic position, or (none) the Sun's radius. The campaign systems in `systems` are placed at their star slots. Nearest first, at most `limit` (default 5,000). With `stream_s`, also who enters the reach, who leaves and how close each comes in the time from then on, and the close passes among them. Read only.

- medium, reads; needs seat; settling
- Answers: `local_stars_read`
- Edge: grows the campaign's galaxy, then walks the count tree out to the reach (about 1,500 systems at 15 pc near the Sun), each with its orbit's velocity; read only

| argument | type | | what |
|---|---|---|---|
| `centre` | text | optional |  |
| `position_pc` | list of number (parsecs) | optional |  |
| `radius_pc` | number (parsecs) | optional |  |
| `t_myr` | number (million years) | optional |  |
| `systems` | list of text | optional |  |
| `limit` | integer | optional |  |
| `stream_s` | number (seconds) | optional | How long to follow the stars through the reach, seconds from the date (at most a million years). |

## `star_engines`

What the engines on a system's star do: each engine's push and dates, where the star goes with them and without, over `span_s` (default ten million years, at most two billion) from the campaign's now, the stars it ends up beside either way, how far out its worlds go with it, and what is left of the star. `try_form` reads an engine that is not in the record, or is there with other settings (name its `address`), and writes nothing. Read only.

- medium, reads; needs seat; settling
- Answers: `star_engines_read`
- Edge: grows the campaign's galaxy, ages the star once under its engines and steps its path at half a million years a step; both are kept, so a second read is cheap

| argument | type | | what |
|---|---|---|---|
| `system` | address | required | The system whose star is pushed. |
| `span_s` | integer (seconds) | optional | How far ahead to follow the star, seconds. |
| `points` | integer | optional | Places on each path (default 60, at most 400). |
| `try_form` | TryEngine | optional | An engine to try without writing it. |

## `sky_from_here`

Y2 (night sky design 4.3): the stars seen from a place at a time down to a limiting magnitude. The observer is a star system's address (a campaign system sees from the star it was put at), or a galactic position in pc, or (neither) the Sun's radius. Each luminosity class is walked through the count tree inside the distance where its brightest member reaches the limit; each star found gets band magnitudes through its own dust column and is kept when it reaches the limit in `band` (default V). `cone` narrows the sky to a field. Read only.

- medium, reads; needs seat; settling
- Answers: `sky`
- Edge: grows the campaign's galaxy, walks the count tree inside each class's visibility radius and gives each star found its magnitudes through dust; read only

| argument | type | | what |
|---|---|---|---|
| `observer` | text | optional |  |
| `position_pc` | list of number (parsecs) | optional |  |
| `t_myr` | number (million years) | optional |  |
| `limit_mag` | number | optional |  |
| `band` | text | optional |  |
| `bands` | list of text | optional |  |
| `cone` | SkyCone | optional |  |
| `max_stars` | integer | optional | Most stars listed, brightest first (default 20,000, the phone tier of ruling 12; desktops ask 200,000). A cut list says `truncated` and gives `kept_to_mag`, the faintest star kept: ask `sky_glow` with that limit and the stars cut off are in the glow. |
| `galaxies` | true or false | optional | Y4: the other galaxies too (default true). |
| `stars` | true or false | optional | The stars (default true); false gives galaxies only. |
| `satellite_paths` | true or false | optional | GZ6: with the galaxies, every one of home's satellites' paths since infall, in `galaxy_walk.satellites.paths`, and the group's edge in `galaxy_walk.group_edge` (default false). |
| `galaxy_light` | true or false | optional | GZ15b: the galaxies' light (default true). False lists every galaxy in reach nearest first with its place, drift, type and masses only: no magnitudes, colours or dust, and no `limit_mag` cut. The coarse picture of Galaxies nearby. |
| `min_halo_msun` | number | optional | GZ15b: galaxies in haloes lighter than this (solar masses) are left out before they are grown (default none). |
| `galaxy_reach_mpc` | number | optional | GZ15b: list galaxies out to this distance from home (Mpc), at most the sky's own reach (the default). Fewer halo cells are read, which is most of a first read's cost. |
| `points` | true or false | optional | Y5b: the stars as columns for drawing (default false): `points` in place of `stars`, each column one number a star (address, galactic direction, distance, light time, temperature, luminosity, double or not, Vega magnitude per band), about a tenth of the bytes; with `sun_mag`, the Sun at 1 au in each band (the exposure's white), and `system_frame` when the observer is a system. |
| `nebulae` | true or false | optional | Y5n1: the glowing regions round hot young stars too (default false), in `nebulae`, brightest first, with `nebula_walk`. Each is made from the stars that light it (sky nebulae design): where it is, how far, its glow and its blue haze as an eye magnitude and a linear colour, angular radii of the glow and of its dusty shell, the shell's V extinction, and why. |
| `part` | integer | optional | One eighth of the stars, and of the `nebulae` (0 to 7, default all): those whose 10 pc cell's centre lies in octant `part` round the observer (bit 0 x, bit 1 y, bit 2 z at or past the observer's, in the star grid). The eight parts together list exactly the stars one ask lists, each in one part, so a long picture read is asked as eight short ones and a click or an edit never waits long behind it. A glowing region goes with its stars' cell, a death drawn from rates with its 200 pc block. Not with `galaxies`; `counts`, `max_stars` and `nebula_walk` apply to the part. |

## `sky_glow`

Y3: the glow of every star the sky draw does not show, as a HEALPix map (RING order, galactic l and b from the observer) per passband: each class's light beyond the distance it is drawn to, plus the stars inside it too faint for the limit, dimmed by the dust in front. Ask it with the same `limit_mag` and `band` as `sky_from_here` and the two add up to the whole sky. `nside` a power of two up to 64 (default 32). Read only.

- medium, reads; needs seat; settling
- Answers: `sky_glowed`
- Edge: integrates the light of the undrawn stars and the dust in front along every HEALPix pixel of the sky (nside 32: 12,288 lines of 96 steps); read only

| argument | type | | what |
|---|---|---|---|
| `position_pc` | list of number (parsecs) | optional |  |
| `t_myr` | number (million years) | optional |  |
| `limit_mag` | number | optional |  |
| `band` | text | optional |  |
| `bands` | list of text | optional |  |
| `nside` | integer | optional |  |
| `part` | integer | optional | One eighth of the map (0 to 7, default all): `mag_arcsec2`, `intensity` and `a_v` hold that run of the pixels in RING order, so a long picture read is asked as eight short ones and laid end to end. The whole-sky figures are the part's. |
| `strands_apart` | true or false | optional | For a picture that adds the strands of torn galaxies up itself: the map without them, and `strands` with what they would add (default false: the whole glow). |

## `plan_voyage`

Voyages between stars (V8 part 3): the cheapest chain of legs for one ship from a star system `from` to `to`, or with no `to` the nearest system not in `visited` (ties go to the shorter path, then to the one farther from `home`). Legs are jumps (the ship's jump drive, a pack rule) or flights there for real (special relativity). `known_fuel` maps system addresses to the fuel the crew knows of there; `surveyed` lists systems known to be dry; `sensed_fuel` gives the odds (0 to 1) of fuel where the ship's sensors have looked (else the star's own giant-planet odds); `gambles` lets a plan hope for fuel in unsurveyed systems at odds above the pack's floor. `minimise` is `home_time`, `ship_time`, `fuel` or `legs`. Inside one system (a `fixture`, `nav` or `system` given) the places are its bodies and belts and the legs are NAV's courses with their windows. Read only; refusals come back in words.

- medium, reads; needs seat; settling
- Answers: `voyage_planned`
- Edge: between stars: draws the star cells around the start and the destination (up to 125), then searches legs with fuel carried; in a system: one NAV course plan per place per step (about 0.1 to 2 s native); read only

| argument | type | | what |
|---|---|---|---|
| `from` | text | required |  |
| `drift` | StarDrift | optional | Between the stars only: the ship drifts here (`{at_pc, v_km_s}`, as `flight_now` gives them) and starts from there instead of `from`, which is then the star the search is centred on. It stops, turns and goes, or carries on where it already heads for the star; the first leg's `from` is empty and it keeps `leaves`. |
| `to` | text | optional |  |
| `home` | text | optional |  |
| `ship` | ship (a template id, or a Ship) | required |  |
| `minimise` | text | optional |  |
| `visited` | list of text | optional |  |
| `known_fuel` | map | optional |  |
| `sensed_fuel` | map | optional |  |
| `surveyed` | list of text | optional |  |
| `gambles` | true or false | optional |  |
| `fixture` | text | optional | In-system voyages (part 3b): give one of a NAV `fixture`, an inline `nav` system or an adopted `system` (read at `at_s`, with `ports`), and `from` and `to` are bodies (or `belt:<name>`). |
| `nav` | NavSystem | optional |  |
| `system` | address | optional |  |
| `at_s` | date (universe seconds) | optional |  |
| `ports` | list of text | optional |  |
| `depart_s` | date (universe seconds) | optional |  |
| `links` | list of any JSON | optional | Links the crew may use beyond the record's (sse-nav `Link`s), and whether every leg must run along one. The record's links come in as `audience` knows them (absent: the GM). |
| `only_links` | true or false | optional |  |
| `audience` | text | optional |  |

## `promote_star`

Make a fill star permanent: its whole drawn description (address, cell, frame and slot, birth, mass, companions, abundances, orbit) is written to the record, so no later change to the fill rules can move or change it (Y7a). Promoting a pinned star again writes nothing. GM machine only.

- medium, writes (shared); touches sky, system, record; needs gm; settling
- Answers: `star_promoted`
- Edge: draws the star once and stores its whole description in the record

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |

## `keep_thing`

Keep a stub through the one collapse engine (R0): it is written to the record once, as one record shape at every level, and read back from then on, never redrawn. The address says the level: a system's star, or a world's feature by the kind in its key (`feature:crater@12`, a landform, a cave, a vent, a rock), or a body of a belt or cloud (`<cloud>/obj:<k>`, or a comet of `comets_near`). `reason` is why: `look` (only where the level keeps on a look, as stars do), `name`, `visit`, `scan`, `edit`. Keeping again for a reason already held writes nothing.

- medium, writes (shared); touches sky, system, record; needs gm; settling
- Answers: `thing_kept`
- Edge: draws the stub once and stores it as one engine record; again for a held reason writes nothing

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `reason` | text | required |  |

## `keep_scan`

Keep what a region scan of a world finds (R3), for the reason `scan`: the landforms, craters and caves round `site` that stand out and are not already on the world's charts, each one engine record, all in one event (the biggest 64). The same window as `read_ground_character`'s region scan, so a map that has just read it pays little. Scanning a place again writes only what is new.

- heavy, writes (shared); touches system, record; needs gm; settling
- Answers: `scan_kept`
- Edge: a region scan and a cave survey (both kept for the same place), then one event

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `body` | text | required |  |
| `site` | GroundSite | required |  |

## `enter_sheet`

Enter a catalogued system's sheet (a pack's `provides.other.systems`, such as the Solar System) as facts, every row at its own id (`<system>/body:earth/body:moon`), in one event. Entering it again brings the system up to date: only what the sheet has changed is written, and what the table has changed since stays as it is. Without `apply` it only counts what would be written.

- light, writes (shared) when `apply` is given; otherwise reads; touches system, record; needs gm; settling
- Answers: `sheet_entered`
- Edge: writes one event; nothing is drawn

| argument | type | | what |
|---|---|---|---|
| `system` | address | required |  |
| `title` | text | required | What the system is called on the chart's list. |
| `pack` | text | required | The pack the sheet came from, by id. |
| `id` | text | required | The sheet's own id in that pack. |
| `sheet` | any JSON | optional | The sheet itself (`sse.pack/2`, a system). Left out, the Solar System as built in. |
| `evidence` | text | optional | `catalogued` (the default: measured) or `authored` (made up). |
| `apply` | true or false | optional |  |

## `make_thing`

Make a thing by hand on an authored level (R0b): one engine record, how `authored`, kept by the edit that makes it. `address` ends in an authored key (`<body>/feature:@<slug>`: lower-case letters, digits and `-`, at most 48 characters); `level` names an authored level row (`place`); `facts` maps each fact under the row's prefixes to its value. A thing already there is refused: change it with `set_values`.

- light, writes (shared); touches system, record; needs gm; settling
- Answers: `thing_kept`
- Edge: writes one engine record; nothing is drawn

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `level` | text | required |  |
| `facts` | any JSON | required |  |
| `known` | text | optional | Who knows of it from its first moment: `gm_only`, and no player does until they are shown it; or the address of a thing already there, and it is as known as that. Left out, as what it is under. |

## `campaign_tags`

The campaign's own tag declarations (TG1), in the shape of a pack's `provides.other.tags`: tags the GM typed freely join it on first use.

- light, reads; needs seat; settling
- Answers: `campaign_tags_listed`
- Edge: reads the campaign's own tag declarations from the record

## `tags_in`

TG10: every tag on every thing at or under `scope` (all of the universe without one), as the last word on it: what put it there (a pack's rule with the facts it read, a flow's tag block with the value it went by, or the GM), what the GM holds off, who knows it, and every tag the stack or the campaign declares, with its label, group and colour. GM only.

- light, reads; needs gm; settling
- Answers: `tags_read`
- Edge: linear in things x tag rules within the scope

| argument | type | | what |
|---|---|---|---|
| `scope` | address | optional |  |
| `at_s` | date (universe seconds) | optional | The date the tags that flows put on are read at; the campaign's now where left out. |

## `edit_tag`

TG10: name, describe, colour or group one of the campaign's own tags; what is left out stays as it is. `group` is a group's id, and with `group_label` a new one is made (an empty id takes the tag out of its group). `gone` takes the tag off the list of tags on offer: a thing still carrying it keeps it. `carries` is what it carries besides a colour (`image`); an empty text, or colour, goes back to its group's. A pack's own tag is the pack's to change, all but what it wears.

- trivial, writes (shared); touches record; needs gm; settling
- Answers: `tag_edited`
- Edge: one or two record events

| argument | type | | what |
|---|---|---|---|
| `id` | text | required |  |
| `label` | text | optional |  |
| `about` | text | optional |  |
| `colour` | text | optional |  |
| `carries` | map | optional |  |
| `group` | text | optional |  |
| `group_label` | text | optional |  |
| `gone` | true or false | optional |  |

## `edit_tag_group`

TG16: the colour a tag group gives its tags, and whatever else it gives them to carry (`image`: `asset:<id>` or `builtin:<id>`), where a tag has none of its own. Any group, a pack's too; what is left out stays, and an empty text takes one away.

- trivial, writes (shared); touches record; needs gm; settling
- Answers: `tag_group_edited`
- Edge: one record event

| argument | type | | what |
|---|---|---|---|
| `id` | text | required |  |
| `colour` | text | optional |  |
| `carries` | map | optional |  |

## `read_matter`

The master data sheet (MP1, `provides.reference`): with `table` and `id`, one row with its sources, the packs that set it and its worked-out values; with `id` alone, the first table holding it; with neither, every table's row ids. Read-only, any seat.

- light, reads; needs seat; settling
- Answers: `matter`
- Edge: reads the master data sheet loaded with the stack; nothing is worked out but molar mass

| argument | type | | what |
|---|---|---|---|
| `table` | text | optional |  |
| `id` | text | optional |  |

## `phase_at`

The phase of a substance at a pressure and temperature (MP17, matter pack design section 4.3A), with the phase's row: read from the substance's phase table, or from its triple point and vapour curve when it has none. Read-only, any seat.

- light, reads; needs seat; settling
- Answers: `matter`
- Edge: one lookup in a table built at pack-build time (or the familiar three phases)

| argument | type | | what |
|---|---|---|---|
| `substance` | text | required |  |
| `p_pa` | number | required |  |
| `t_k` | number (kelvin) | required |  |

## `read_reach`

The reach report for a changed constant (MP1c, design section 7A.3): every block in exactly one of three groups. `follows` (a formula that reads the constant from the one handle), `estimated` (a table rescaled by a cited law) and `cannot_follow` (computed with the real constants). `value`, when given, is shown beside the stack's value. Read-only, any seat.

- light, reads; needs seat; settling
- Answers: `reach`
- Edge: reads the blocks' declared reach; nothing is computed

| argument | type | | what |
|---|---|---|---|
| `constant` | text | required |  |
| `value` | number | optional |  |

## `dressing`

Dressing candidates (TG12, `provides.other.dressing`) for every world at or under `scope` at `at_s` (default now): what the stack's universe packs would place, each with its rule, template, where, explanation and the facts its condition read. Stored nowhere; held-off and adopted ones are left out. `orphans` lists placed objects whose pack or rule left the stack. GM machine only.

- light, reads; needs gm; settling
- Answers: `dressed`
- Edge: one condition per rule per world in the scope (a system: well under a millisecond each)

| argument | type | | what |
|---|---|---|---|
| `scope` | address | required |  |
| `at_s` | date (universe seconds) | optional |  |

## `adopt_dressing`

Adopt one dressing candidate: an authored object from its template under the world, marked with the pack, rule and candidate. GM only.

- light, writes (shared); touches system, record; needs gm; settling
- Answers: `created`
- Edge: one template creation

| argument | type | | what |
|---|---|---|---|
| `candidate` | text | required |  |
| `name` | text | optional |  |
| `known` | text | optional | Who knows of it from its first moment: `gm_only`, and no player does until they are shown it; or the address of a thing already there, and it is as known as that. Left out, as what it is under. |
| `at_s` | date (universe seconds) | required |  |

## `hold_dressing`

Hold a dressing candidate off for its world (`held` false lets it back). Kept in the record. GM only.

- trivial, writes (shared); touches system, record; needs gm; settling
- Answers: `dressing_held`
- Edge: one record fact

| argument | type | | what |
|---|---|---|---|
| `candidate` | text | required |  |
| `held` | true or false | optional |  |

## `name_sample`

Sample names from a scheme on the stack (NM1, naming design 4.12): up to 10,000 names for one kind at sample addresses from `start`, the first twelve with their faces and parts, and a digest of them all (the same on every device). Read-only, any seat; names never feed physics.

- light, reads; needs seat; settling
- Answers: `names`
- Edge: up to 10,000 keyed draws from one name scheme, each a few table picks; read only

| argument | type | | what |
|---|---|---|---|
| `scheme` | text | required |  |
| `kind` | text | required |  |
| `layer` | text | optional |  |
| `count` | integer | optional |  |
| `start` | integer | optional |  |
| `seed` | text | optional |  |
| `parent` | address | optional | The parent's name, for forms that follow it. |
| `facts` | map | optional | Facts as words, for forms that read them (`colour`: `red`). |

## `read_names`

The names at `address` (NM2, naming design 4.2): every layer's shown name with where it came from (`typed`, `fixed`, `drawn`), the scheme in force, its parts and faces, and under a typed name the one it would have otherwise. With `audience`, only the layers that audience's data view discloses there (a name is disclosed like any fact, as the field `name.<layer>`). Read-only.

- light, reads; needs seat; settling
- Answers: `names`
- Edge: one address's names, drawing its sibling group once per layer; read only

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `at_s` | date (universe seconds) | optional |  |
| `audience` | text | optional |  |
| `kinds` | list of text | optional | Also every typed common name on a thing of these kinds (the address's own kind: `halo`, `prog`) at `address` or beneath, as `typed`: the galaxies' given names in one ask (GZM1). The game master's only. |

## `set_naming`

Set the scheme that names `layer` at `address` and beneath (only things of `kind`, when given), from `at_s` on (design 4.3). No `scheme` takes the setting away; an empty one means no names here. Names not yet fixed change at once. With `rename_fixed`, fixed names beneath that the new scheme now governs are renamed from it in the same event, dated `at_s` (the history keeps the old ones). GM only.

- light, writes (shared); touches system, record; needs gm; settling
- Answers: `authored`
- Edge: one authored event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `layer` | text | required |  |
| `scheme` | text | optional |  |
| `kind` | text | optional |  |
| `at_s` | date (universe seconds) | required |  |
| `rename_fixed` | true or false | optional |  |

## `rename`

Type a name for `address` in `layer` (default `common`) from `at_s` on: plain text that always wins and never follows its parent. No `text` takes the typed name away, so the drawn or fixed name shows again ("follow the parent again"). GM only.

- trivial, writes (shared); touches system, record; needs gm; settling
- Answers: `authored`
- Edge: one authored event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `layer` | text | optional |  |
| `text` | text | optional |  |
| `at_s` | date (universe seconds) | required |  |

## `fix_names`

Fix the drawn names at `address` and beneath from `at_s` on (design 4.4): their forms and parts are stored, so no later scheme version can change them. A name that clashes with one already fixed in the same system moves to its next draw. GM only.

- light, writes (shared); touches system, record; needs gm; settling
- Answers: `authored`
- Edge: draws the names under one address, one event

| argument | type | | what |
|---|---|---|---|
| `address` | address | required |  |
| `at_s` | date (universe seconds) | required |  |

## `pack_reports`

ND6 (new-physics demo 2.5): each pack's sources, fudge list (declared, plus every fitted or assumed Model number its flows and boxes hold) and reproduction report (published numbers beside the pack's, worked out when the stack loaded), for the stack in force or one pack of it. Read in a trial, it shows them before the pack is added. Read-only.

- trivial, reads; needs seat; settling
- Answers: `pack_reports`
- Edge: reads reports worked out when the stack loaded; read only

| argument | type | | what |
|---|---|---|---|
| `pack` | text | optional |  |

## `figures`

The figures a person can tweak: every number in the packs' settings and in the physics blocks, each with what it is in words, its value now and as shipped, and whether a change reaches anything. With nothing asked, the families they come in. A change set's `set` item changes one.

- medium, reads; needs seat; settling
- Answers: `figures`
- Edge: runs on every device

| argument | type | | what |
|---|---|---|---|
| `find` | text | optional | Plain words ("how often dust storms"): the nearest figures, best first. |
| `under` | text | optional | Only ids that start with this (`weather_formations/`, `block:sse.tides.`). |
| `ids` | list of text | optional | These figures, by id. |

## `form_of_block`

A shipped block as a form a person can change (block editing design 10): its formula, every letter with the line it comes in on, the ports it keeps, and what the form cannot carry, in words. A block written in Rust has no form and says so. `box` is the id the edited working will take (default `local.<block's last word>`). Read-only: the edited form goes into a change set as `make block` then `fill`.

- light, reads; needs seat; settling
- Answers: `block_form`
- Edge: reads one block's formula entry; read only

| argument | type | | what |
|---|---|---|---|
| `block` | text | required |  |
| `r#box` | text | optional |  |

## `check_block`

Draft one physics block from a form and check it (the block creator; drive API design 4.7). `form` is one Equation: its worded name, its formula, and every letter with the line it comes in on (an input of the block, a Look up on the data sheet, or a Model number with its grade and source). The kernel turns it into an `sse.box/1` box and checks it against the stack in force exactly as a load would: units through the formula, every letter wired, the worked examples, the box's own tests. `doc` checks a box written by hand (or by Orac) the same way. Its id is `local.<name>`: `sse.`, `campaign.`, another maker's first word and an id already in the stack are refused, with a free name offered. Every problem is answered in words. Read-only: the box goes into a change set (`try_changes`).

- light, reads; needs seat; settling
- Answers: `block_checked`
- Edge: compiles one box and runs its worked examples; read only

| argument | type | | what |
|---|---|---|---|
| `form` | BlockForm | optional |  |
| `doc` | any JSON | optional |  |

## `edit_flow`

Add, remove and rewire the nodes of a physics flow, publish a kind from it, or set a node's value (the physics creator; drive API design 4.7). The edits apply in order to the flow in force (a list of edits, never a whole copy of the flow); `boxes` are drafted boxes not yet in the stack, so a new node can use one. The answer is the edited flow, every problem in words (an unwired port, a unit that does not match, an unknown block, a kind two flows would publish), each change said in words, every node's ports with which are wired, each of the flow's own checks that no longer holds (with what it expected and what it now gives; never re-based silently) and, given `inputs`, each published value before and after with whether the world's own fact follows. Tests whose kinds the flow no longer publishes are dropped and named. Read-only.

- light, reads; needs seat; settling
- Answers: `flow_edited`
- Edge: compiles one flow and, given inputs, runs it twice; read only

| argument | type | | what |
|---|---|---|---|
| `flow` | text | required |  |
| `edits` | list of FlowEdit | required |  |
| `boxes` | list of any JSON | optional |  |
| `inputs` | map | optional |  |
| `world` | FlowWorld | optional | RB7: as `derive`, read at the campaign's now. |

## `try_changes`

Check a whole change to the physics (`sse.changes/1` sets; block editing design 7.1). `adopted` are the sets already accepted, in order; `draft` is the one being written. The kernel builds `campaign.physics` from the packs below it plus the sets, one after another, exactly as a load will: each set's blocks and flow edits, then every drafted box and edited flow compiled, its examples and checks run, and one publisher per kind. Each set is answered in words. A set that does not apply (a problem, or one of the flow's own checks no longer holding) is reported and left out of the pack, never dropped from the list. `inputs` (by flow) give each published value before any set and after them all (the draft counted, applying or not, so the values preview it), with whether the world's own fact follows. A `fill` item gives a block a new working (a box keeping its contract): every flow is then checked against the library as the set leaves it. Read-only: the pack in the answer is what adopting would load.

- light, reads; needs seat; settling
- Answers: `changes_tried`
- Edge: compiles each touched flow and box once per set and runs their checks; read only

| argument | type | | what |
|---|---|---|---|
| `adopted` | list of ChangeSet | optional |  |
| `draft` | ChangeSet | optional |  |
| `inputs` | map | optional |  |
| `world` | FlowWorld | optional | RB7: as `derive`, read at the campaign's now. |
| `campaign` | any JSON | optional | The campaign's own pack as saved (`local.c-<campaign>`): the sets' physics is built into it. Absent: a pack `local.campaign`. |

## `atmosphere_advice`

ATMOS: advice on a world's air (editing design 11A). What the rock gives off from the mantle's redox ("the science expects"), how the hand-set air differs from it, the pairs in it that do not go together (E8) and how long they last, and one `set_authored_batch` for "Suggest an atmosphere". Reads the body's facts at `at_s` (absent: all of them); `facts` is laid over them (a draft mix). Advice only: nothing is written or refused. Read-only.

- light, reads; needs seat; settling
- Answers: `atmosphere_advised`
- Edge: two formula blocks and one equilibrium search (about 60 sweeps of 5 reactions); read only

| argument | type | | what |
|---|---|---|---|
| `body` | text | required |  |
| `at_s` | date (universe seconds) | optional |  |
| `facts` | any JSON | optional |  |

## `read_catalogue`

RW3: read a catalogue (`sse.catalogue/1`, format spec `handover/design/SSE4-catalogue-format.md`) and preview it, before anything is applied: what it is, every source's credit in full, the price rule, the rows at each step, what the cut read, the first `limit` rows (default 20, at most 200) with each value's grade and source, and the rows it cannot place. Give `text` (the text form) or `packed_b64` (the packed form, base64). The cut is `min_size` (the catalogue's size unit: rows at or above it), or `rank` (the first `rank` rows), or neither (all). A packed file is read only to the cut. A catalogue with no credit, out of size order or with a value whose source is unknown is refused (code `catalogue_<reason>`). Read-only; needs no universe.

- light, reads; needs seat; settling
- Answers: `catalogue_read`
- Edge: linear in the rows above the cut (a packed file is decoded only to the cut); one SHA-256 per block read; read only

| argument | type | | what |
|---|---|---|---|
| `text` | text | optional |  |
| `packed_b64` | text | optional |  |
| `min_size` | number | optional |  |
| `rank` | integer | optional |  |
| `limit` | integer | optional |  |

## `pace_ladder`

TP4 (time design sections 6 and 9): the pace ladder. Every process the stack declares (`provides.other.processes`, base-time) with its shape (line, stream, march), anchor, own time `tau_s` worked out at each reference subject from its block or Equation and the sheet in force (a march driven by another process follows its driver's; the campaign's record is paced by its own marks and has none), the marks it can publish, a march's grid, and the ops that read it; ordered fastest first. Declarations whose form is wrong are listed under `refused` with why. Read-only; needs no universe.

- trivial, reads; needs seat; settling
- Answers: `pace_ladder`
- Edge: one block or Equation run per declared subject; read only
