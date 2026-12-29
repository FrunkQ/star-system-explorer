# PP0 every store pack says what it is and how it is used

Thread "Design introductions for store packs". Alex, 28 Dec 2026 15:58 UTC (cmsg_01GfHXPYo5jriztTyorb19BHDSFMd5ao1TENaY3vAqVBC4): "Make sure all new packs have something in. Even just an intro and a how to use"; and (cmsg_01GfHXPYo5jriztTyorb19BHS4B7jZAUC9deU5h5s4hzMp) "And existing ones".

## What changed
- Eleven store packs that had no `provides.other.introduction` have one, in today's format (`what`, `how` of at most six lines; `packages/ui-contract/src/pack-intro.ts`): Blake's 7, The Expanse, For All Mankind parts, Longburn fleet, Mothership ships, Paper spacecraft, Space centres, Space quotes, Spaceflight history parts, Starship parts, Starship to Mars craft. Corona carriers has its own commit on its own branch.
- The words live in each pack's build script as `INTRODUCTION`. Space quotes and Spaceflight history parts keep their `pack.json` by hand, so theirs are in the file.
- Versions: each published pack takes a patch bump, since a published version never changes. Starship to Mars craft is new and stays 0.1.0.
- Starship to Mars had eight `how` lines. The limit is six, and an introduction that fails `checkIntroduction` is left off the front page without a word, so nobody saw it. Cut to six. The colony planner's branch replaces it with a version that opens Mission scenarios.
- `tests/ui/store-packs.test.ts`, "every store pack introduces itself": each folder under `store-packs/` has an introduction that passes `checkIntroduction` and has at least one `how` line. Seen red with Blake's 7 and Starship to Mars put back as they were.

## Not done
- The packs built into the app (`packs/`) are not checked. Whether the ones a person chooses (Traveller and the settings) need one is a question with Alex.
- A broken introduction is still dropped whole by the front page; the test now stops one reaching main. The proposed design (project file `sse4/designs/SSE4-pack-pages-design.md`, not yet accepted) leaves out only the faulty part.
- No walk was written for any of these packs.
- Control names in the words were taken from introductions already on main, each pack's README and the code (`Example ships`, `Put a ship or station here`, `Here on this day`, `Voyage to here`). None was tried in a browser.
