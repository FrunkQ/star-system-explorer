# Generator epochs

The generator epoch is the one number that says "which universe the generator
makes from a seed". Every save, room and pack is stamped with it, and a
campaign that meets a newer epoch is offered "keep as it was, or update"
(the determinism promise, `docs/determinism.md`).

It is the count of the entry files in this folder (this README excluded),
read by `crates/sse-core/build.rs`. Raise it by ADDING one file, never by
editing or deleting one, so two pull requests that raise it in parallel never
conflict on a line: after both merge the epoch is simply two higher.

The rule CI enforces (`scripts/check-epoch.sh`, Alex 7 Dec 2026): a pull
request that changes or removes any existing line under `tests/golden/` must
add a file here. Adding new golden cases alone (new lines, new files) does not
need one, because no existing answer moved.

Name the file `<YYYY-MM-DD>-<short-slug>.md` and write one or two sentences:
what moved, and why.
