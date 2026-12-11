# DR2: typed arguments, and the table says what callers need

Thread "Build one op table at the kernel door", after DR1 (`DR1-op-table-columns.md`). Design:
`sse4/designs/SSE4-drive-api-design.md` sections 6.3 and 7 (project files), as changed after "Review
what locks in at launch". Alex said yes to the design's questions on 7 Dec at 15:00.

## The door names a bad argument

`#[derive(OpTable)]` now makes `Request::arg_error(&json)`. When a request will not parse, the
kernel tries each argument of the asked op on its own, in declaration order, and refuses with:

- the argument's own error code (`#[arg(code = "bad_pair")]` on the field; `bad_request` if none);
- serde's reason, prefixed with the argument's name (`node: unknown variant ...`), which is the
  wording the handlers used before.

A missing argument reads `missing field `ship``, as before. An unknown op keeps serde's text.

## Typed so far (about 60 of 126)

These arguments are now typed:

- inline NAV systems `nav` (`sse_nav::NavSystem`, 17 ops; `set_link`'s `nav` is a link part and stays as it was);
- ships (`nav::ShipArg`: a template id or a whole ship, 9 ops, plus `rescue`). The second copy of the
  template lookup, in voyage.rs, is gone;
- survey `options` (`SurveyOptions`, 5 ground ops);
- descent `entry`;
- light and sensing inputs (`airs`, `items`, `asks`, `bodies`, `sensors`, `range_bands`, `radar`, hazard
  `asks` and `ship`);
- nebula inputs (6 lists);
- pair `node` and `planets`;
- `read_world_stack`'s `stack`.

Each handler's own refusal code is kept on its field. Each `from_value` it replaced is gone. `Request`
no longer derives `PartialEq`, because nothing compared requests.

Still untyped: the rest of the 126 (weather, formation pins, record and flight pieces, packs and
exports, which must stay raw for their content hashes). They are DR2b.

## New columns

- `stability` on each op: `settled`, `settling` or `internal` (default `settling`). An op with an
  untyped argument cannot be marked settled. Nothing is settled before the renames (DR9a).
- `date` on each argument: `universe` (whole seconds from the origin) or `from_parent` (seconds from
  its parent's date). These top-level names are universe dates unless marked otherwise: `at_s`, `from_s`,
  `to_s`, `when_s`, `depart_s`, `occurred_at_s`, `arrives_at_s` and `true_on_s`.
- `dates` on an argument lists the paths inside it that are dates. A log `piece`, a log `event` and
  `commit_flight`'s `legs` carry `at_s from_s to_s`.
- `dates` on an op lists names that are dates at any depth (`**.epoch_s` ...). The 16 flight ops carry
  the time pipeline's list. This replaces PR 1027's `FLIGHT_OPS`, `ALWAYS_DATES` and `SCOPED_DATES`,
  which were agreed with that thread.
- `api` on each argument: the type as a caller reads it, for example `date (universe seconds)`,
  `number (metres)`, `address`, `list of text`, `NavSystem` or `ship (a template id, or a Ship)`. It is
  built from the Rust type, the unit suffix and the name, and `#[arg(api = "...")]` can override it.
  `hello` and `commands.md` show `api` where they showed the Rust type.

`ops.ts` rows now carry `stability`, `dates` and `args` as objects (`{ name, optional?, date?, dates? }`).

## Errors: kind, op, arg

Every `Response::Error` gains three fields:

- `kind`: one of `bad_argument`, `not_found`, `needs_setup`, `conflict`, `refused` or `failed`, from
  `error_kind(code)`. The test `every_error_code_has_a_kind` reads every `err("...")` code in the
  kernel's source and fails on one with no kind;
- `op`: set for every answered request;
- `arg`: set when the door found the argument at fault.

Codes stay as they were, so screens that branch on a code (MakeSystem's `already_adopted`) still
work. They should branch on `kind` from now on.

**Golden change, on purpose (core lane):** 182 error lines gain `kind` and `op` (and `arg` where
known), in `tests/golden/contract.jsonl` and 26 area files. This was re-blessed on 10 Dec at this PR's
turn, after merging main: the V3 importer, the touches column, fly, part checks, and the permission
check's `not_permitted`. No message changed wording, and nothing else moved. A script checked this
line by line, comparing each line with the three fields removed. New codes from main got their kinds:
`not_permitted`, `cannot_fly` refused; `already_imported` conflict; `needs_files` needs_setup;
`record` failed.

Typed on the way in from main: `fly`'s `ship` (a `ShipArg`) and `nav`. A kept design's ship reads
through `nav::made`, so `ship_sums`, `keep_design` and the part checks name a bad ship record the same
way.

## `gm` gives way to `needs` (agreed with "Build one permission check")

PR 1052 added `needs` (who may ask an op), and both were kept until whichever merged second dropped
`gm`. That is this PR. The `#[op]` key `gm` is now a compile error that points to `needs = "gm"`.
`needs` defaults to `gm` for a write and `seat` for a read, so a reading op that only the GM may ask
says `needs = "gm"`. Every op's `needs` is the same as before. The `gm` field is gone from `OpDef`, from
`ops.ts` rows, and from `hello`'s `OpInfo`, which now carries `needs` instead. Edges no longer start
"GM machine only", because commands.md shows `needs` on each command. send_intent's door and its own
`gm` belong to PR 1105 (the one intent system).

## Checks

- `a_bad_argument_is_named_at_the_door` checks three things: the code and prefix come from the
  argument, a missing argument keeps serde's words, and an unknown op keeps serde's text.
- `dates_are_declared_on_the_table` checks universe dates, the flight ops' deep names, the piece and
  leg paths, and that every argument has an `api` and every op a stability.
- `every_error_code_has_a_kind`.

## DR2b: more loose arguments typed (10 Dec)

A first batch, chosen because it moves no golden. `read_white_dwarf`'s `belt` and `read_neutron_star`'s
`glitches` and `bursts` are now typed (their own codes, `bad_belt` and `bad_neutron_star`, are kept with
`#[arg(code)]`), and so is the flight computer's `dials` on `plan_route` and `places_for`. The handlers'
own re-parsing is gone. `jump_map`'s `rule` stays untyped for now: typing it adds `arg` to one
core-golden error line, so it waits for a core lane turn. The rest of the list (weather, formation pins,
flight pieces and the local `In` structs) is still open.
