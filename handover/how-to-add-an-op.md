# How to add (or change) a kernel op

Since OT1 (6 Dec 2026) every kernel op is declared once, on its `Request` variant, and
`#[derive(OpTable)]` (crate `sse-op-table`) makes the rest: the op table `Request::TABLE`,
the op's wire name, `hello`'s op list, its date (`Request::at_s`), its argument struct
(`args::<Variant>`) and the routing to its handler. Tests then write the TypeScript op table
and hold every row to the contract. Nobody edits a list of ops by hand any more.

## Adding an op: five steps

1. **Declare it** in `crates/sse-kernel/src/protocol.rs`: a variant of `Request`, with its doc
   comment, its fields (serde and ts attributes as before) and one `#[op(...)]` line:

   ```rust
   /// What it does, in a sentence a GM would understand.
   #[op(light, reads, answers = "tide_read", edge = "one block per body")]
   TideAt {
       body: String,
       #[serde(default)]
       #[ts(optional)]
       at_s: Option<i64>,
   },
   ```

   - one cost class: `trivial`, `light`, `medium` or `heavy`;
   - the doc comment is required (a missing one is a compile error): its first paragraph is
     the op's line in `hello` and in `packages/contracts/src/generated/commands.md`. Each
     field's own `///` comment becomes that argument's description. The browser kernel reads both from
     `packages/contracts/src/generated/op-notes.json`, which the kernel's tests write: commit it with the rest of
     that folder;
   - `reads` if it changes nothing a later call can see (the stack, the chronicle, the record,
     branches, look-aheads, jobs), else `writes`. An op whose write depends on an argument
     (`apply: true`) is `writes`, with `writes_when = "apply"` naming that field (without it
     the op is a preview the session may send raw);
   - a write names its door: `door = "shared"` (travels to every player as a logged write
     intent: anything that changes the universe), `door = "local"` (this machine only:
     branches, jobs, held drawings) or `door = "opening"` (starts a universe: a stack, an
     open, an import). The UI's write lists (`packages/ui-contract/src/writes.ts`) are made
     from this; a read must not have one;
   - `needs = "gm" | "seat" | "<role>"`: who may ask it (the one permission check, `sse_core::access`
     and ui-contract `access.ts`). Left out: `gm` for a write, `seat` for a read. (The old `gm`
     flag is gone: a reading op only the GM may ask says `needs = "gm"`);
   - `answers = "type"` or `answers("a", "b")`: the response `type`s it gives besides `error`;
   - `edge = "..."`: what a device below the cost class gets, or a note on the cost. Left out:
     "runs on every device".

   - `stability = "settled" | "settling" | "internal"` (left out: settling): whether outside
     callers may rely on it. An op with a `serde_json::Value` argument cannot be settled;
   - `dates = "**.epoch_s"`: names that are universe dates anywhere inside its arguments.

   Give each argument a real type, not `serde_json::Value`: the door then parses it and refuses a
   bad one with the argument's name (`ship: missing field ...`). On a field, `#[arg(...)]` may say
   `code = "bad_pair"` (the refusal code, default `bad_request`), `date = "universe" |
   "from_parent" | "none"` (a top-level `at_s`, `from_s`, `to_s`, `when_s`, `depart_s` is a
   universe date by default), `dates = "from_s to_s"` (paths inside it that are dates) and
   `api = "address"` (the type as callers read it, where the Rust type and unit suffix do not say it).

   The wire name is the variant in snake case (`TideAt` is `tide_at`). A missing `#[op]`, cost,
   `reads`/`writes` or `answers` is a compile error.

2. **Answer it**: if it needs a new response, add a variant to `Response` (its `type` is the
   variant in snake case) and name it in `answers`.

3. **Handle it**: one method on `Kernel`, named as the op, taking its argument struct:

   ```rust
   pub(crate) fn tide_at(
       &mut self,
       args::TideAt { body, at_s }: args::TideAt,
   ) -> Result<Response, Response> {
       ...
       Ok(Response::TideRead { .. })
   }
   ```

   Put it in `crates/sse-kernel/src/ops/<family>.rs` (door, chronicle, systems, light, stars,
   small, ground, record, known, constructs, flight, maps, names), or in the op's own domain
   module when one exists (as `known.rs`, `names.rs`, `atmos.rs` and `reference.rs` do). A file
   outside `ops/` needs `use crate::protocol::args;`. The compiler names a missing handler.

4. **Give it a contract case** in your area's `tests/contract/areas/<area>.json` (never the
   closed core `requests.json`), then bless: `SSE_BLESS=1 cargo test -p sse-kernel contract`.
   Keep the response small (a golden line is the whole response text).

5. **Run `cargo test -p sse-kernel` once and commit what it writes** under
   `packages/contracts/src/generated/`: `Request.ts` and `Response.ts` (ts-rs) and `ops.ts`
   (the op table), and `commands.md` (the commands reference: every op's doc, cost, access,
   answers and arguments). CI fails if they are stale.

## What the tests check for you

- `every_op_is_covered_by_the_contract`: step 4 was done.
- `every_op_answers_as_declared_and_reading_ops_change_nothing`: every contract response of the
  op is in its `answers` (or an error), and a `reads` op left the stack, chronicle, record,
  branches, look-aheads and jobs as they were.
- `the_table_is_well_formed`: every `answers` entry is a real response type.
- TP4 (`every_dated_op_is_declared_or_on_the_ledger`): a field that names a date (`at_s`,
  `from_s`, `t_myr`, `age_myr`, ...) needs the op listed in a process declaration's `ops` in
  `packs/base-time` (time design section 10).
- The reach gate (ER1b): an op that reads no physics needs a `quiet <op> # why` line in
  `handover/packages/ER-reach-ledger.txt`; one that reads physics must follow a nudged stack.

## On the TypeScript side

- `client.ask({ op: "tide_at", body })` is typed: the answer is `Answer<"tide_at">`, one of the
  declared response types or an error, so narrow on `type` instead of casting. Write no
  hand-made result type for a new op; use `Answer<"op">` (or `Extract<Answer<"op">, {type: ...}>`).
- Whether an op writes is `readsOnly(op)` (from `OPS`); the session's kept reads follow it.
  There is no hand list to update.
- Which door a write goes through (`doorFor`, `SHARED_WRITE_OPS`, `LOCAL_WRITE_OPS`,
  `OPENING_OPS`) is read from the op's `door` and `writesWhen` in `OPS`. A shared write the
  session sends raw fails `tests/ui/writes.test.ts`; send it through the intent path.
- `hello` lists each op's `doc`, `door`, `writes_when` and `args` (name, Rust type, optional,
  doc), so a driver (an agent, a script) can read what to send from the kernel itself.

## Errors

`err(code, message)` fills `kind` from `error_kind(code)`. A new code should follow a naming rule
(`bad_...`, `unknown_...`, `no_...`, `..._refused`, `..._failed`) or be given its kind in
`error_kind`; `every_error_code_has_a_kind` fails otherwise. Screens branch on `kind`, not `code`.

## Shared helpers for a handler

Use these rather than writing the steps again (each was copied five to twenty times before):

- `u.ensure_run(&system, &a)?`: the formation run of an adopted system, made once and cached.
- `self.world_ask(fixture, system, body, at_s)?` then `self.world_from(&w)`: a ground op's
  subject (a fixture, or a body of a system in the open universe), as a `survey::From`.
- `NavAsk::need(self.universe.as_mut(), fixture, nav, system, at_s)?` then
  `w.source(self.universe.as_ref(), ports, air)`: a NAV op's system (fixture, inline or
  universe). `NavAsk::resolve` when no source is allowed.
- `pick_sheet(&self.codes, sheet, sector)` (ops/maps.rs): the code sheet a codes op uses.
- `author::seal(author_event(kind, at, stamp, set, publisher))`: an authored event; change
  the body (evidence, causes, data, unset) before sealing when you need more.

## Changing an op

Change the variant, its `#[op]` line and its handler together; the wire name follows the
variant's name, so renaming a variant renames the op (and moves golden lines). A new field on
a variant is a new field on `args::<Variant>`: the handler's pattern must name it or end with `..`.

## A branch from before OT1

If your branch added an arm to the old `dispatch` match in `lib.rs`: move the arm's body into
a handler (step 3), add the `#[op]` line (step 1) and drop your edits to `Request::op`,
`ops()` and `READ_ONLY_OPS` (all gone).

## Bulky answers (the binary lane)

An answer with a large block of numbers (a tile channel, a grid) holds it packed as little-endian
bytes and writes the field with `crate::lane::bytes(dtype, bytes)`. Off the lane that is base64
text (goldens and the command line see that); asked through `callRaw(request, lanes)` the bytes
travel beside the text and `parseLane` hands the reader a typed array. Never write base64 by hand.
See `handover/packages/OT2-binary-lane.md`.
