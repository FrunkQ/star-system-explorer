# DR1: the op table describes itself, and the handlers share their resolvers

Thread "Build one op table at the kernel door", after OT1 (`OT1-op-table.md`) and OT2
(`OT2-binary-lane.md`). Asked for by the design thread "Design one API to drive the app"
(`sse4/designs/SSE4-drive-api-design.md` sections 4.1, 6.3 and 7 in project files; its reads in
`sse4/audits/drive-api-reads/`). No golden moves: `hello`'s op list is masked in the core golden.

## What the table now carries

Each `Request` variant's `#[op(...)]` line, read by `crates/sse-op-table`:

- **doc**: the variant's `///` comment. Required: an op with no doc does not compile. Fifteen ops
  had none (hello, open_universe, set_authored, history, state_hash, derive, explain, draw,
  branch, branch_set, branch_state_hash, commit, discard, start_job, cancel_job); they have one now.
- **args**: each field's name, Rust type text, whether it is optional (`Option` or
  `#[serde(default)]`) and its own `///` doc.
- **door** on every write: `shared` (54 ops: anything that changes the universe; travels to the
  players as a logged write intent), `local` (branch, branch_set, discard, start_job, step_job,
  cancel_job, hold_flights, class_sample) or `opening` (load_stack, open_universe,
  import_chronicle). A read may not have one; a write must.
- **writes_when**: the field that makes a conditional writer write (import_sector and
  roll_profile `apply`, run_formation `from_star`); without it the op is a preview.

`import_v3` is now `reads`: its handler is stateless (the reading check holds it to that).

## Where it shows

- `hello`: each `OpInfo` adds `doc`, `door`, `writes_when` and `args`.
- `packages/contracts/src/generated/ops.ts`: `door`, `writesWhen`, `args` per row, and `Door`.
- `packages/contracts/src/generated/commands.md`: a commands reference, one section per op, written
  by `cargo test -p sse-kernel` like the other generated files.
- `packages/ui-contract/src/writes.ts`: `SHARED_WRITE_OPS`, `WriteOp`, `WRITE_WHEN_APPLIED`,
  `LOCAL_WRITE_OPS` and `OPENING_OPS` are made from the table. There were 38 writes in no list,
  which `doorFor` treated as reads; every write is now classified. `run_formation` from the
  session goes through `#readOrWrite`.

## Shared resolvers (no wire change)

- `Universe::ensure_run`: the cached formation run, 23 copies replaced.
- `WorldAsk` / `Kernel::world_ask` + `world_from` (ops/ground.rs): the five ground ops' subject.
- `NavAsk` (lib.rs): the NAV "fixture, inline or universe system" rule, nine copies (plan_route,
  ship_at_world, plan_voyage, can_fly, places_for, jump_map, flight_log, `ephemeris`,
  `flight_nav`). Replaces `with_nav_source`.
- `pick_sheet` (ops/maps.rs): four copies. Fixes a fault: `export_sector` with a named sheet that
  has no sector-file hints stopped the kernel (`expect`); it is now refused as `bad_sheet`
  (checked in `tests::a_sector_imports_as_grown_systems`).
- `author::author_event` + `seal` + `evidence` (new `author.rs`): every kernel-written authored
  event (eleven copies).

One order changed: a malformed address with no universe open now answers `no_universe` before
`bad_address` in the ground and NAV ops (it was the other way). No golden holds that case.

`jump_map` reads its fixture date in one place now: the TP1 ledger line for lib.rs drops 2 -> 1.

## Left for later (agreed order)

- Typed arguments for the 126 untyped `serde_json::Value` fields (80 ops), then op merges that
  rename (core golden lane, one at a time).
- `op`, `arg` and `kind` on `Response::Error`: filling `op` on every error moves every error line
  in the goldens, so it goes with the typed arguments, not here.
- Whether `gm` stays beside PR 1052's `needs`: to agree with that thread.
- `commit` is marked `shared` but cannot replay on players until branches are shared; no screen
  sends it today.
