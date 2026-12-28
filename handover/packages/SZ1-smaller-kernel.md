# SZ1: a smaller kernel, built once per CI run

Thread "Shrink the engine file", from the size review of 27 Dec 2026 (project files
`sse4/audits/size-review-2026-12-27.md`), rows 1 and 4 and its question 5. Alex, 27 Dec 21:41 UTC, on the review's six
recommendations: "sounds like a plan".

## What changed

1. **The test harness is its own wasm.** `harness_run`, `engines_run` and the 51 golden scenarios moved from
   `crates/sse-wasm` to `crates/sse-harness-wasm`. Players never download them. The check page (`/harness/`), the Node
   harness and the bench load that file for the hashes and the scenarios. The kernel contract on the page still runs on
   the players' own kernel: on the site `/harness/` reads `/kernel/`, so the second copy of the kernel there is gone.
   The size check runs on both files.
2. **A bad argument is found while the request is read.** The op table made two readers for every argument, one to read
   it and one to say which was wrong. Now `Request::read` does both through `op_read::read_arg`, one copy per type.
   Every refusal says what it said before, down to the renamed argument (`form_of_block`'s `box`), which is still refused
   in serde's own words.
3. **Descriptions are read from a file.** The ops' descriptions (for `hello`) and the quantity kinds' are left out of the
   browser kernel. Tests write them, from the Rust that stays their one source, to
   `packages/contracts/src/generated/op-notes.json` and `kind-notes.json`, two more built-in files. CI's existing check on
   that folder fails when one is stale. Native builds still compile them in.
4. **Seven more crates are built for size**: place, hazard, survey, sense, observe, world, reference.
5. **CI builds the kernel once.** A `kernel` job builds both wasm files, checks their size and hands them to `wasm`, `ui`,
   `ui two` and the three `ui more` jobs, which each built it for themselves. Every test, check and limit is as it was.
   `build-harness.sh` and `build-shell.sh` take `--prebuilt` for that, and fail if a file is missing.

## Measured

On main 05fde056, the same tools and flags for both.

| | Before | After |
|---|---|---|
| Players' kernel | 24,424,787 bytes, 23.29 MiB | 22,146,685 bytes, 21.12 MiB |
| Device check | (in the kernel) | 8.7 MiB, its own file |
| Kernel builds per CI run | 6 | 1 |

- **Answers.** All 380 core requests and every area file give the golden answers from both kernels, byte for byte. The
  hash harness and all 51 scenarios pass on the new file in Node and in Chromium. No golden or pack changed.
- **Speed.** The whole contract, summed over every request, one core each: 187.5 and 183.2 s before, 189.5 and 183.4 s
  after. `run_formation` looked 7 to 12% slower there. It is not: with the cores free, the first build takes 2.08 to
  2.13 s before and 2.04 to 2.05 s after, and a warm one 1.05 to 1.10 s before and 1.04 to 1.10 s after. Pinned to one
  core, the browser engine's own compiler takes its turns with the kernel, and its first call pays. `weather` and
  `read_neutron_star` are level too. **Time a kernel warm, or with more than one core, before calling a change slower.**
- Building `sse-observe` and `sse-reference` for speed again adds 0.16 MiB and gains nothing measurable, so they stay.
- Joined with the ship work (PR 1397, 28 Dec) the kernel is 21.47 MiB, with every worker answer as its goldens have it.

## For the next person

- After adding an op, an argument's comment or a quantity kind, run the crate's tests and commit the two notes files.
- The kernel's size line ("kernel is X MiB") is in the `kernel` job's log now, not `wasm`'s.
- A quantity kind is described once. Three had two rows (`body.magnetic_moment`, `layer.thickness`,
  `light.incidence_cosine`): the packs already carried the later one, so that one stays, and the test now fails on a second.
- Next, in the review's order: the kernel named by its hash with R2 behind it; `wasm-split` tried in browsers; then the one
  small sort and the JSON reads built for size, after the open kernel pull requests are in.
