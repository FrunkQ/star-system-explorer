# OT1 One op table at the kernel door

Thread "Build one op table at the kernel door" (6 Dec 2026), row 2 of the architecture review
(`sse4/audits/duplicated-systems-2026-12-06.md` in project files). Alex 6 Dec: "Always do a major
refactor to fix core capability than work around it"; code that goes public "needs to be
architecturally clean". Recipe for builders: `handover/how-to-add-an-op.md`.

## Before
187 request ops, each declared by hand in about twelve places: the `Request` variant, its name in
`Request::op`, its cost row in `ops()`, the `Response`, an arm of one 5,781-line `dispatch` match
in `lib.rs`, the TypeScript request (generated), a session method, a hand-written result type,
the read-only list in `session.ts`, a contract case and a time declaration. They had drifted: five
ops had no cost row (`links_in`, `reference_tiles`, `set_link`, `staging_dv`,
`transfer_propellant`), so three had no contract case and none was in `hello`; "read-only" was
known only to TypeScript and was wrong for `class_sample` (it leaves its sample branch open) and
`roll_profile` (`apply: true` writes). TP4 found dated ops by parsing `protocol.rs` text, and every
call whose stack had a dated constant serialised its whole request to JSON to find `at_s`.

## After
- **One declaration.** Each `Request` variant carries `#[op(cost, reads | writes, [gm],
  answers = ..., [edge = ...])]`. `#[derive(OpTable)]` (new proc-macro crate `crates/sse-op-table`)
  makes `Request::TABLE` (one `OpDef` per op: name, cost, reads, gm, edge, answers, field names),
  `Request::op`, `Request::def`, `Request::at_s` (through the `DateField` trait: i64, f64,
  `Seconds`, options; `Vec<i64>` has no single date), one plain `args::<Variant>` struct per op,
  and `Request::route`, which hands each request to the `Kernel` method of the op's name.
  A missing `#[op]`, cost, access or answers is a compile error; a missing handler is too.
- **Dispatch split.** The match is gone: 187 handlers, one per op, in 13 family files under
  `crates/sse-kernel/src/ops/` (door, chronicle, systems, light, stars, small, ground, record,
  known, constructs, flight, maps, names), or in the op's domain module where a helper of the
  same name already did the work (`known.rs`, `names.rs`, `atmos.rs`, `reference.rs`: the helper
  now takes the args struct). Six helpers that were not handlers were renamed (`chain_at`,
  `slot_of`, `history_of_site`, `galaxy_events`, `age_system`, `promote`). `lib.rs` is 3,330 lines
  (was 9,885). Two handlers stay in `lib.rs` because ledgers are kept by file: `ship_power`
  (two side doors on the ER ledger for `lib.rs`) and `jump_map` (two dates as doubles on the
  TP1 ledger for `lib.rs`); each moves to `ops/` when its lines are gone.
- **hello** lists each op with `reads`, `gm` and `answers` too (masked in the golden).
- **TypeScript.** The kernel's tests write `packages/contracts/src/generated/ops.ts` from the
  table: `OPS`, `Op`, `Ask<O>`, `Answer<O>`, `readsOnly(op)`. `KernelClient.ask(request)` is typed
  by it. `session.ts`'s `READ_ONLY_OPS` is gone; the kept system reads follow `readsOnly`.
- **Checks derived from the table** (`crates/sse-kernel/src/op_table_tests.rs`): every contract
  response is one of its op's declared answers or an error; a `reads` op leaves the stack,
  chronicle, record, branches, look-aheads and jobs as they were; every answer is a real response
  type; the TypeScript table is current (CI's generated-files diff). TP4 reads the table's field
  names instead of the source text, and `pace::is_op` reads the table.
- **Fault list.** The five ops have cost rows; `set_link` and `links_in` have a kernel-area case,
  `reference_tiles` a ground-area case (no tiles asked: one tile is 2.7 MB of golden text until
  the binary lane). Reach ledger: `quiet set_link`, `quiet links_in`; `still reference_tiles` (its
  tiles do not follow a nudged stack: a real side door, found because the op is now in the table);
  `untested transfer_propellant` (its area cases need the compound-budgets fixture's kept kind,
  which the gate's shipped stack lacks).

## Evidence
- Goldens: core unchanged. Areas: `kernel.jsonl` gains the two link lines and the next line's
  record hash moves (the link is in the record); `ground.jsonl` gains the reference line.
- The new checks were seen red: the reading check failed on `class_sample` before it was marked
  `writes`; the answers check failed on every `weather` case with `weather`'s answers set wrong;
  TP4's red test feeds a fake table row with a date and no declaration.
- Ledgers (side doors, light door, band lists, block copies, float dates) unchanged.
- Found on the way: `scripts/audit-matter.py` treats everything after a file's first
  `#[cfg(test)]` as test code, and `lib.rs` has one on line 5, so the MP22 audit never read the
  dispatch. Moved into `ops/`, it found one typed copy (`31_557_600` in `set_campaign_now`), now
  `sheet::YR_JULIAN`. The audit's test-skipping rule itself is left for its owner.

## Next (OT2, the binary lane)
Bulky results (surface tiles, sky columns and glow, weather fields, time-lapse frames) cross the
worker boundary as transferable buffers in one envelope with a small header and named segments,
instead of base64 or number arrays inside JSON. The architecture review's second pass (section
5.3) found no golden holding base64 tile text and about 55 lines of number arrays, so the golden
keeps a canonical text form. After that, look-alike ops merge by family (one `surface` read, one
`read` per subject, one `cell` by scale, one `events` by scope), one family at a time.
