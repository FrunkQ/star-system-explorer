# RB4: every block that looks editable is what the engine runs

Asked by Alex, 22 Dec 2026: "yes fix - lets get tyhe foundations right"; what stays in Rust for speed is an "uneditable"
block with a plain explanation; "Have a small padlock icon at the corner of teh non-editable?"; blocks "suitably described
for reuse", "and understanding".

## Done

- **Copies: 76 pairs over 57 blocks to 0.** Star pairs (`sse-time`), star activity, dynamos and cores, rock and ores,
  ground ice, weathering, shielding, belts and air optics run their blocks. Eleven files left `sse-atoms/src`. Where a
  settings struct repeated a block's own number (core conductivity, shield constants, ore depths, magnetic braking), the
  mirror is deleted from Rust and the pack, so the block's number is the only one.
- **Proof that an edit reaches.** `sse_physics::probe::scaled(id, by, f)` runs `f` with one block's answer multiplied;
  `block_reach_tests` in `sse-time`, `sse-activity`, `sse-surface` and tests in `sse-field` and `sse-light` ask that the
  world moves.
- **Five Rust blocks are formulas**, as speed was not why they were Rust: `sse.aurora.footprint`,
  `sse.aurora.hill_distance`, `sse.magnetic.dynamo_field`, `sse.planet.radius_from_mass`,
  `sse.heat.al26_planetesimal_heating`. Twelve Rust atoms stay (`ND3b-rust-atoms.txt` says why each), and the climate's
  six stages.
- **The padlock.** `Padlock` (chart-grammar) in the corner of a code block's node in the flow editor, on its explain
  panel, on its own page (`CodeBlock.svelte`) and in the body card's "why?". The words are the kernel's
  (`CODE_BLOCK_NOTE`), sent by `atoms` (`note`, and `says` on each port) and `form_of_block`. A test holds every code
  block to a description, a source and words for every port.
- **Ledgers**: Rust laws 1,019 to 981; side doors and old shapes shrunk.

## Found

- `sse.dynamo.convected_flux` showed a core conductivity of 130 W/m/K while the engine used 75 (HF7: Pozzo et al. 2022,
  Hsieh et al. 2025). The block says 75 now; no world moves.
- Counted by id in the kernel and the shipped flows: of 424 formula blocks 400 run in the kernel, 8 in shipped flows and
  16 nowhere yet (nebula sizes, two chemistry sums, core share and radius, a few others). They work in a flow; editing
  them moves no world. Before this package 70 ran nowhere.

## Goldens

Last digits only: `contract.jsonl` 3.5e-14 at most, `areas/landforms.jsonl` 1.3e-13, `areas/stars.jsonl` 1.4e-15;
`surface.json` and `time.json` are hashes. Cause: a block multiplies in another order than its copy.

## Climate stages in other flows (proposed as RB7)

The kernel can already compile any flow that wires the six stages (typed ports; `stages_tests`). A pack or the editor
cannot, for four reasons: a pack's kinds hold numbers only, so the stages' records are unknown to it; a flow publishes
numbers only; nothing hands a flow a world's climate conditions; and the editor draws numbers only. RB7: the record kinds
join the stack, a world's conditions become an input any flow may name, a "read a number from a climate" block, and
`sse.base.world-climate` shown in the editor with its padlocks.
