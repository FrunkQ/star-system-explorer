# BC1: the block copies ledger (equation blocks audit, ruling 1)

Thread "Check equation blocks are truly editable", 29 Nov 2026. Ruling: `decisions/0020-rulings-during-the-build/2026-11-29-equation-blocks.md`.

A copy is Rust that works out a formula block's number itself and names the block only for its references, "Why?"
or an equality test; an edit to the formula never reaches it. `scripts/audit-block-copies.py` lists every
(block, file) pair where non-test Rust names a formula block that no file runs. The ledger
`handover/packages/block-copies.txt` starts at 95 pairs over 68 blocks (the audit counted 67 blocks by hand) and may
only shrink: `scripts/check.sh` and CI (rust job, Ubuntu) run `--check --base origin/main`.

## How to fix a red check

- **NEW COPY**: run the block through `sse_physics::run(id, inputs)` (or a flow) instead of Rust maths. If a helper of
  yours does run it under another name, add the helper to `RUNNERS` in the script with a comment saying why.
- **CONVERTED**: good. Run `python3 scripts/audit-block-copies.py --shrink` and commit the ledger.
- **LEDGER GREW**: a line was added by hand. Never add a line.

## Blind spots

A copy that never names its block is not seen; nor is a second Rust writing of a block the kernel does run (the
Roche lobe is written three more times). Review catches those.

## Seen red

`scripts/test-audit-block-copies.py` builds small trees: green for a block run directly, through a `const`, or only
pointed at; red for a new copy, for `--shrink` adding one, for a converted copy left in the ledger and for a ledger
grown against the base. With the run test removed from the scan (every block counted as run), three cases go red.
