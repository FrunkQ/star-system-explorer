// Tars's Explorers sync (FB4): the issue a report becomes, its labels, which replies go back, and how the first pass
// reads a report Tars filed for an explorer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { explorersReporter, issueBody, labelsFor, newFiles, NOTE_MARK, tarsReplies } from "../../scripts/feedback/explorers-lib.mjs";
import { loopChecks, pickForRun } from "../../scripts/feedback/inbox-lib.mjs";

const BOT = "tars-starsystemx[bot]";
const report = { kind: "import", code: "r-7f3k2ab", what: "Rings came in as moons.", expected: "", context: "- Build: Beta build abc\n- Report code: r-7f3k2ab (lets the app that sent this follow it)", follows: null, reporter: { handle: "ann", trusted: false } };

test("a report from Explorers reads like a form issue, names its sender and keeps its code", () => {
  const body = issueBody(report);
  assert.match(body, /^_Sent through Explorers by \*\*ann\*\*/);
  assert.match(body, /### What went wrong with the import\?\n\nRings came in as moons\./);
  assert.match(body, /### What did you expect to see\?\n\n_No response_/);
  assert.equal(body.split("r-7f3k2ab").length - 1, 1);
  assert.equal(explorersReporter(body), "explorers:ann");
  assert.equal(explorersReporter("### What happened?\nhello"), null);
  const site = issueBody({ ...report, kind: "broken", context: "", follows: 1236 });
  assert.match(site, /- Follows: #1236/);
  assert.match(site, /- Report code: r-7f3k2ab/);
  assert.deepEqual([labelsFor("broken"), labelsFor("import"), labelsFor("idea")], [["new"], ["new", "area: import"], ["new", "idea"]]);
});

test("only Tars's own new replies go back to Explorers, oldest first", () => {
  const comments = [
    { id: 3, user: { login: BOT }, body: "Fixed in beta.", created_at: "2026-12-19T03:00:00Z" },
    { id: 1, user: { login: BOT }, body: "Confirmed.", created_at: "2026-12-18T21:00:00Z" },
    { id: 2, user: { login: BOT }, body: `**ann** answered in the app:\n\n> More\n\n${NOTE_MARK}n1 -->`, created_at: "2026-12-18T22:00:00Z" },
    { id: 4, user: { login: "FrunkQ" }, body: "Thanks", created_at: "2026-12-19T04:00:00Z" },
  ];
  assert.deepEqual(tarsReplies(comments, BOT, []).map((c) => c.id), [1, 3]);
  assert.deepEqual(tarsReplies(comments, BOT, [1]).map((c) => c.id), [3]);
});

test("the first pass never parks an Explorers report and counts it at the trusted cap", () => {
  const now = "2026-12-18T20:00:00Z";
  const r = (n: number) => ({ repo: "FrunkQ/star-system-explorer", number: n, title: "t", user: "explorers:ann", via: "explorers", created_at: `2026-12-18T1${n}:00:00Z`, updated_at: now, labels: ["new"], url: "" });
  const got = pickForRun({ reports: [1, 2, 3, 4, 5].map(r), accounts: {}, trusted: [], now });
  assert.equal(got.park.length, 0);
  assert.equal(got.take.length, 5);
  // An ordinary unknown GitHub account is still parked.
  assert.equal(pickForRun({ reports: [{ ...r(1), user: "stranger", via: undefined }], accounts: {}, trusted: [], now }).park.length, 1);
});

test("an explorer's answer carried by Tars counts as the reporter replying", () => {
  const tracked = [{
    repo: "FrunkQ/star-system-explorer", number: 1250, status: 200, state: "closed", title: "Rings", labels: ["bug"],
    comments: [
      { user: BOT, created_at: "2026-12-18T21:00:00Z", body: "Fixed and released. — Tars" },
      { user: BOT, created_at: "2026-12-19T09:00:00Z", body: `**ann** answered in the app:\n\n> Still broken\n\n${NOTE_MARK}n2 -->` },
    ],
  }];
  const { replies } = loopChecks({ tracked, bot: BOT });
  assert.equal(replies.length, 1);
  assert.deepEqual(replies[0]!.from, ["ann (through Explorers)"]);
  assert.equal(replies[0]!.closed, true);
});

test("private files: the issue says how many and nothing more; the run gets the new ones, fast-tracked first", () => {
  const files = [{ id: "a", name: "my secret campaign.sse", size: 10, at: "2026-12-21T10:00:00Z", note: null, fast_tracked: false }];
  const body = issueBody({ ...report, files });
  assert.match(body, /- Private files with it: 1 \(on Explorers; only Alex and Tars can open them\)/);
  assert.doesNotMatch(body, /secret/);
  assert.doesNotMatch(issueBody(report), /Private files/);
  const q = {
    file: [{ code: "r-aaaaaaa", reporter: { handle: "ann" }, files }],
    follow: [{ code: "r-bbbbbbb", repo: "FrunkQ/star-system-explorer", number: 1300, files: [
      { id: "b", name: "old.sse", size: 1, at: "2026-12-20T10:00:00Z", note: null, fast_tracked: true },
      { id: "c", name: "trusted.sse", size: 1, at: "2026-12-21T11:00:00Z", note: "froze", fast_tracked: true },
    ] }],
  };
  assert.deepEqual(newFiles(q, "2026-12-21T00:00:00Z").map((f) => [f.id, f.code, f.issue]), [["c", "r-bbbbbbb", "FrunkQ/star-system-explorer#1300"], ["a", "r-aaaaaaa", null]]);
  assert.equal(newFiles(q).length, 3);
  assert.deepEqual(newFiles({ file: [], follow: [] }), []);
});
