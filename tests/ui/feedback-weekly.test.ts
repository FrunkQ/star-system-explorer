// The weekly digest (first-pass.md section 7): when it is owed, what it is written from, and the shape it must have.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_POST, SIGN_OFF, behindTheScenes, checkPost, closes, greenLit, lastMonday, newSections, plainBody, weekWindow } from "../../scripts/feedback/weekly-lib.mjs";

test("the week turns at Monday 08:00 in London, winter and summer", () => {
  assert.equal(lastMonday("2026-12-22T08:59:00Z"), "2026-12-21T08:00:00.000Z");
  assert.equal(lastMonday("2026-12-21T07:59:00Z"), "2026-12-14T08:00:00.000Z");
  assert.equal(lastMonday("2026-12-20T23:00:00Z"), "2026-12-14T08:00:00.000Z");
  assert.equal(lastMonday("2026-07-06T07:00:00Z"), "2026-07-06T07:00:00.000Z");
  assert.equal(lastMonday("2026-07-06T06:59:00Z"), "2026-06-29T07:00:00.000Z");
});

test("a missed Monday is caught up, once, and nothing between two digests is lost", () => {
  const first = weekWindow({ now: "2026-12-22T12:52:00Z" });
  assert.deepEqual(first, { due: true, since: "2026-12-15T12:52:00.000Z", until: "2026-12-22T12:52:00Z" });
  assert.equal(weekWindow({ now: "2026-12-22T16:52:00Z", last: "2026-12-22T12:52:00Z" }).due, false);
  const next = weekWindow({ now: "2026-12-28T08:52:00Z", last: "2026-12-22T12:52:00Z" });
  assert.equal(next.due, true);
  assert.equal(next.since, "2026-12-22T12:52:00Z");
});

test("a pull request is behind the scenes only when none of its files reach a user", () => {
  assert.equal(behindTheScenes(["tests/ui/a.test.ts", "handover/status/x.md", ".github/workflows/ci.yml", "crates/sse-core/tests/a.rs"]), true);
  assert.equal(behindTheScenes(["handover/status/x.md", "packages/shell/src/App.svelte"]), false);
  assert.equal(behindTheScenes(["packs/base-sol/pack.json"]), false);
  assert.equal(behindTheScenes(["scripts/feedback/inbox.mjs"]), true);
  assert.equal(behindTheScenes(["scripts/build-missions-set.mjs"]), false);
  assert.equal(behindTheScenes([]), false);
});

test("a pull request's words come without its attribution, and its reports are found", () => {
  const body = "<!-- claude-projects-attribution: {} -->\n_Requested by **Alex** · [project thread](https://claude.ai/x)_\n\nRings show.\n\nFixes FrunkQ/star-system-explorer#12, closes #7\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n\nhttps://claude.ai/code/session_1";
  assert.equal(plainBody(body), "Rings show.\n\nFixes FrunkQ/star-system-explorer#12, closes #7");
  assert.equal(plainBody("abcdef", 3), "abc …");
  assert.deepEqual(closes(body, "FrunkQ/x"), ["FrunkQ/star-system-explorer#12", "FrunkQ/x#7"]);
});

test("a changelog gives only the versions the branch gained, whatever its line ends", () => {
  const old = "# Changelog\r\n\r\n## v1 - Monday\r\n\r\nOne.\r\n";
  assert.deepEqual(newSections(old, "# Changelog\n\n## v2 - Tuesday\n\nTwo.\n\n### Part\n\n## v1 - Monday\n\nOne, reworded.\n"), [{ version: "v2 - Tuesday", text: "Two.\n\n### Part" }]);
  assert.deepEqual(newSections(old, old), []);
});

test("green-lit reports carry the bin they ended the week in", () => {
  const e = (event: string, number: number, bin: string, day: number) => ({ event, created_at: `2026-12-${day}T09:00:00Z`, milestone: { title: bin }, issue: { number, title: `t${number}` } });
  const events = [e("milestoned", 1, "4.1", 16), e("demilestoned", 1, "4.1", 17), e("milestoned", 1, "Later", 17), e("milestoned", 2, "Now", 16), { ...e("closed", 2, "", 18) }, e("milestoned", 3, "4.2", 10), e("milestoned", 4, "4.2", 16), e("demilestoned", 4, "4.2", 18)];
  assert.deepEqual(greenLit(events, "2026-12-15T00:00:00Z", "2026-12-22T00:00:00Z"), [{ number: 1, title: "t1", bin: "Later" }]);
});

test("a digest leads with what is new, keeps its order, fits Discord and is signed", () => {
  const good = `# This week in StarSystemX: 15 to 22 December 2026\n\n## What's new\n- **A thing.** It does this.\n\n## Fixed\n- That. Thanks @someone.\n\n${SIGN_OFF}`;
  assert.deepEqual(checkPost(good), []);
  assert.equal(checkPost(good.replace("## What's new", "## Coming up")).length, 2);
  assert.equal(checkPost(good.replace("## Fixed", "## Refactors")).length, 1);
  assert.equal(checkPost(good.replace(SIGN_OFF, "")).length, 1);
  assert.equal(checkPost(good.replace("It does this.", "x".repeat(MAX_POST))).length, 1);
});
