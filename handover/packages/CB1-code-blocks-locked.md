# CB1: code blocks keep their working

Track: physics debt (`status/physics-debt.md`). Alex 17 Dec 2026 14:07: the per-step laws stay kernel code but show in
the chain as special "code blocks", with inputs and outputs visible, "only created by me on a PR or by anyone else
branching or forking it". Plan: project doc "Code blocks for kernel physics" (CB1 the kind, CB2 the climate stages and
their chain, CB3 a side-by-side runner if Alex picks it).

## What changed

- A block worked in kernel code (every block not written as a formula: 18 today, such as `sse.star.ms_luminosity`
  and `sse.orbit.kepler_position`) is a **code block**. Its working is locked: a pack's `provides.blocks` working, or
  a change set's, is refused with "block <id>'s working is kernel code: change it in a PR or a fork". Its settings
  stay editable and still reach the answer.
- `Blocks::is_code(id)` says which blocks are code blocks, for the block page to show "Made in code".
- `handover/packages/block-contracts.txt` names them `code` (was `rust`), never replaceable.
- Test: `working_tests::a_code_block_keeps_its_working`.

No recorded answer moved.

## Next (CB2)

The climate stages as code blocks need their faces (ports, sources, words) declared low in the crate graph, since
`sse-climate` sits above `sse-physics`, with each working bound at kernel start by the crate that owns it, so a base
flow can name them and a kernel test can hold the flow to the kernel bit for bit.
