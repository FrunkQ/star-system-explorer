# CB2: the climate's stages as code blocks, and Orac's code-block requests

Track: physics debt (`status/physics-debt.md`). Alex 17 Dec 2026 14:07: per-step laws stay kernel code but show in
the chain as code blocks, changed only in a PR or a fork; 15:09 (card) the sandbox is "PR or fork only, plus
side-by-side" (CB3); 15:26 and 15:27: when Orac needs something more it raises a request through its existing
mechanism, "and we get an issue and can roll in a PR".

## What changed

- **The climate in stages.** `climate::orbit` now runs six stage functions in order, and each is a code block
  (`crates/sse-climate/src/stages.rs`, class `code`): `sse.climate.energy_balance` (seasons and the exchange),
  `sse.climate.circulation`, `sse.climate.ocean_gyres` (gyres and the overturning's sinks), `sse.climate.year`
  (means, ranges, rain in m/yr, why), `sse.climate.lasting_ice`, `sse.climate.ground_wind`. One writing: the block
  runs the same function the kernel calls. Ports carry kernel records (`Val::from_serde` / `Val::to_serde`, every
  number's bits kept, -0.0 included). Each block names its source function and its papers.
- **The chain.** `crates/sse-climate/flows/world-climate.json` (`sse.base.world-climate`) wires the stages in the
  kernel's order. `stages_tests::world_climate_flow_is_the_kernel` runs it and holds the result to `climate::orbit`
  bit for bit on Earth, Mars, Titan and Venus (seen red with a stage broken). It is not in the base pack yet: a pack
  flow can publish only numbers, and the record kinds would need declaring there; the flow editor showing it is the
  next step.
- **Code blocks from any crate.** `BlockClass::Code` is new. The kernel adds the climate stages to its library
  (`kernel_blocks`, used for the library in force and for compiling new workings). The CB1 lock now covers them: a
  pack giving `sse.climate.energy_balance` a new working is refused with "block ...'s working is kernel code: change it
  in a PR or a fork" (`working_tests::a_climate_stage_keeps_its_working`, seen red without the lock).
- **The `atoms` op** marks every code block `"code": true` (the 18 Rust atoms and the stages); `AtomInfo` gains
  `code` and `class`.
- **The Rust-laws gate** takes `// code block: <id>`: a law inside a registered code block (a Rust atom of sse-atoms,
  or a `stage("...")` in a file declaring `BlockClass::Code`) counts as paid; a mark naming any other id is an error.
  Marked: the stage engines only (EBM grid, season diagnosis, moisture, circulation and its pattern wind, lasting ice
  and its temperatures, the ten-metre wind pattern and drag scale, the year). Cold laws called from them (saturation
  pressure, insolation, the day's skin swing, land-sea coupling, the exchange's vapour curve) stay owed as formula
  blocks. Ledger 1,049 to 1,039.
- **Orac.** An atom issue may say `"code": true`: a block that must be kernel code (it loops over map cells or time
  steps, or changes a block marked [code block]). It goes through Suggest an idea as before, but titled
  `Code block: ...` with the line `Request: code block` first in its body, so the first pass can label it and roll it
  into a PR. Orac's catalogue shows code blocks as `[code block: read-only, ...]` in each flow.

No recorded answer moved: the climate is the same bits (the core golden `tests/golden/contract.jsonl` and every climate test unchanged). The area golden `tests/golden/reach/` gains one file per new block (six), each `G cannot_follow`, the default for a block not declared in `sse-atoms/src/reach.rs`. The stages read G only through their conditions record, built upstream with G in force, so declaring their reach is follow-up work.

## Left

- The per-place stages (sea field, rain march) need the map as an input: a map flow, later.
- The flow editor showing `sse.base.world-climate` and "Made in code" on a code block's page.
- The first pass (a scheduled task, not in the repo) needs one line to label `Code block:` issues; the coordinator has
  it.
- Pre-existing: Orac's box form says "need atom:<id>", but the catalogue has no `atom:` entries.
