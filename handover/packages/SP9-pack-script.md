# SP9: one script for our own store packs

Track SP (store packs design 9.4). Built 29 Nov 2026 by the thread "Build store packs in the app".

## What it does

- `node scripts/pack.mjs check [folder ...]` (default: every folder in `store-packs/`), `bundle <folder> <out>` and
  `listing <folder>`. A folder that names files under `provides.other.files` is bundled (CM0's rule); one that names
  none is uploaded as its own `pack.json`. Prints the store's fingerprint (sha256 of the exact bytes) and the kernel's
  (content hash, what a campaign pins). Writes nothing into the repo; nothing publishes.
- The rules are `packages/ui-contract/src/pack-check.ts`: `packFile` (the one file), `checkPack` (the manifest shape the
  kernel and the store refuse: format, id, version, kind, kernel range, licence, requirements; notes for no title, no
  summary, kinds the contents add) and `listingOf` (title, summary, maker, the card's lines, shelves in words, what it
  carries, needs, suggests, credits, size).
- `sse pack-info <pack.json> [lower.json ...]` (new in `sse-cli`): content hash, the kernel's label and `about`, and
  whether the pack resolves over the lower packs. `pack.mjs` gives it the shell's base stack
  (`packages/shell/src/documents/stack.json`).

## Checks

- `tests/ui/store-packs.test.ts` (runs in `npm run ui:test`, so in CI with no CI change): every folder in
  `store-packs/` makes a file with nothing named and missing, passes the shape check, and has a title and a line for
  what it touches; a folder with a missing named file fails and names the file (seen red, then green once the file is
  there); a pack the store would refuse is refused in words.
- `node scripts/pack.mjs check`: all three store packs ok (paper-spacecraft notes that its tours make it also a looks
  pack). With `crews.json` removed from a copy of Sol today: "NOT OK, crews.json: missing, or not JSON", exit 1.

## Not done

- The design also asks CI to run `pack.mjs check` itself (the kernel resolve). That is a CI workflow change, so it waits
  for Alex; the test above already runs the same file and shape checks in CI.
- Starter-set pins: there is no starter set now (Sol today is optional since PR 743), so there is nothing to confirm.
- `scripts/bundle-pack.mjs` stays (the Roll call test calls it); it is the same bundling rule, no kernel step.

## CI (1 Dec 2026)

Alex agreed on 30 Nov (01:21 UTC, "And the CI pack. Good to check.") that CI also runs the whole check with the kernel
resolve: one step on the Linux Rust job, `node scripts/pack.mjs check`, using the release `sse` binary the harness step
already built and only Node (no npm install). About 2 seconds over the three store packs.
