# Turns on the PC

Alex's PC draws True on a real graphics card for every thread, one job at a time. `turns.mjs` decides who is next; the
working copy lives beside the PC's other tools in `C:\Development\sse4-local`, and this is the copy to change first.

- `node with-lock.mjs "<what>" <command> [args...]` waits in line, then runs the command. No loop round it is needed.
- Say who asks and how long it should take: `--who NAME --minutes N` before `<what>`, or `SSE4_WHO` and `SSE4_MINUTES`.
  Without a name it says the git branch it was started in.
- `--merge` (or `SSE4_HOLDS_MERGE=1`): a merge waits for this job, so it goes before the others.
- `node turns.mjs` lists who has the turn and who waits. `node turns.mjs first PID` puts a waiter first.
- `SSE4_NO_WAIT=1` gives up at once with exit code 2 when it would have to wait; `SSE4_WAIT_MIN` after that many minutes.
- A long job is kinder in parts: each part takes its own turn. A turn under ten seconds keeps the place for the next ask.
- `lock` in the PC's `lib.mjs` is this one. The 15-minute "PC GPU" check waits in the same line and picks what to test once
  it has its turn, so commits that landed while it waited are tested once, as the newest.

Checked by `tests/ui/pc-turns.test.ts`, with the old lock running beside it.
