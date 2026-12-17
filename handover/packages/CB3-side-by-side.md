# CB3: the side-by-side runner

Track: physics debt (`status/physics-debt.md`). Alex 17 Dec 2026 15:09 (card "Which sandbox should code blocks get, if
any?"): "PR or fork only, plus side-by-side". Code blocks change only in a PR or a fork; this is how a reviewer, or
Alex, sees what a change moved before it merges. It is also the before-and-after for Kestrel Reach rebuilt by
physics, once the block moves are done.

## How to use it

```
scripts/side-by-side.sh                       # the working tree against origin/main, every request file
scripts/side-by-side.sh --base <ref> tests/contract/areas/climate.json
```

It builds `sse` (release) at the base in its own git worktree (`$TMPDIR/sse-side-by-side-base`) and target directory
(`target/side-by-side-base`), and at the working tree, runs the same request files through both, and prints a
Markdown report; the answers and the report go to a fresh directory outside the repo (`--out` to choose one). The
first run is two release builds; later runs reuse them.

## What changed

- `sse ask <requests.json> [packs-dir]`: runs a contract request file on a fresh kernel exactly as the contract test
  does (`sse_kernel::contract::run`) and prints one answer per line, build id and generator epoch masked. It gives
  the recorded area answers byte for byte (checked on `areas/climate.json`).
- `scripts/side-by-side-diff.py`: compares two builds' answers line by line and reports each number that moved
  (base, head, relative change, largest first), each other value that changed, and answers that appeared or went. A
  report, not a gate: it never fails a build. Tests: `scripts/test-side-by-side-diff.py` (seen red with number
  changes ignored).
- `scripts/side-by-side.sh`: the runner.

First real run (17 Dec): the sea's mixed layer 50 m to 60 m against HEAD moved 5 of 35 request files (core: 5 of 380
answers, mostly the aerostat survey and a weather read; landforms, light, the kernel's own and a baked table's physics
hash), and nothing else. A list that reorders moves every entry, so the report also groups changes by field with list
positions folded. Full report: project files `sse4/physics-debt/CB3/mixed-layer-60m-report.md`. Two release builds took
about 25 minutes on a cloud session; reruns reuse them.

Numbers and records only. Pictures need a real GPU, so a picture side by side waits for the PC (START-HERE, "The PC
GPU check").

No recorded answer moved; no CI change (the differ's tests are run by hand, as wiring them into `check.sh` would be a
CI change and Alex's call).
