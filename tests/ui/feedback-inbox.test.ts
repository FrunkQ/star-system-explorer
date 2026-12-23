// The first pass's limits (feedback loop FB2): how many reports a run reads, per reporter per day, new accounts
// parked, quiet "needs info" reports closed, and away mode.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AUTO_AWAY_NOTICE, LIMITS, awayState, isUnread, loopChecks, pickForRun, quietToClose } from "../../scripts/feedback/inbox-lib.mjs";

const NOW = "2026-12-20T12:00:00Z";
const OLD = "2020-01-01T00:00:00Z";
let n = 0;
const r = (user: string, created_at: string, repo = "FrunkQ/star-system-explorer") => ({ repo, number: ++n, title: `r${n}`, user, created_at, updated_at: created_at, labels: ["new"], url: "" });

test("one reporter gets three reports read a day, a trusted one ten, and the rest wait", () => {
  const today = Array.from({ length: 12 }, (_, i) => `2026-12-20T0${Math.floor(i / 10)}:${String(i % 10).padStart(2, "0")}:00Z`);
  const reports = [...today.map((t) => r("mallory", t)), ...today.map((t) => r("FrunkQ", t, "FrunkQ/star-system-generator"))];
  const out = pickForRun({ reports, accounts: { mallory: OLD, FrunkQ: OLD }, trusted: ["FrunkQ"], now: NOW });
  assert.equal(out.take.filter((x: { user: string }) => x.user === "mallory").length, 3);
  assert.equal(out.take.filter((x: { user: string }) => x.user === "FrunkQ").length, 10);
  assert.equal(out.wait.length, 11);
});

test("a run reads at most twenty, oldest first", () => {
  const reports = Array.from({ length: 30 }, (_, i) => r(`user${i}`, `2026-12-1${i % 9}T00:00:${String(i).padStart(2, "0")}Z`));
  const accounts = Object.fromEntries(reports.map((x) => [x.user, OLD]));
  const out = pickForRun({ reports, accounts, trusted: [], now: NOW });
  assert.equal(out.take.length, LIMITS.RUN_MAX);
  assert.equal(out.wait.length, 10);
  const times = out.take.map((x: { created_at: string }) => Date.parse(x.created_at));
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
});

test("reports from before today are not held by the daily limit", () => {
  const reports = [1, 2, 3, 4, 5].map((d) => r("pat", `2026-12-1${d}T09:00:00Z`));
  assert.equal(pickForRun({ reports, accounts: { pat: OLD }, trusted: [], now: NOW }).take.length, 5);
});

test("a very new account, or one GitHub cannot describe, is parked for Alex", () => {
  const out = pickForRun({ reports: [r("fresh", "2026-12-20T01:00:00Z"), r("ghost", "2026-12-20T01:00:00Z")], accounts: { fresh: "2026-12-18T00:00:00Z" }, trusted: [], now: NOW });
  assert.equal(out.take.length, 0);
  assert.deepEqual(out.park.map((x: { why: string }) => x.why), ["a GitHub account under a week old", "an account GitHub could not describe"]);
});

test("needs info closes after fourteen quiet days, not before", () => {
  const quiet = quietToClose([{ ...r("a", OLD), updated_at: "2026-12-06T11:00:00Z" }, { ...r("b", OLD), updated_at: "2026-12-07T13:00:00Z" }], NOW);
  assert.deepEqual(quiet.map((x: { user: string }) => x.user), ["a"]);
});

test("away mode: Alex's own notice, or on by itself after a week of unanswered digests", () => {
  assert.deepEqual(awayState({ awayIssue: { title: "Away until 5 January", number: 9 }, oldestUnanswered: null, now: NOW }), { away: true, notice: "Away until 5 January", issue: 9, auto: false });
  assert.equal(awayState({ awayIssue: null, oldestUnanswered: "2026-12-14T12:00:00Z", now: NOW }).away, false);
  assert.deepEqual(awayState({ awayIssue: null, oldestUnanswered: "2026-12-13T12:00:00Z", now: NOW }), { away: true, notice: AUTO_AWAY_NOTICE, issue: null, auto: true });
  assert.equal(awayState({ awayIssue: null, oldestUnanswered: null, now: NOW }).away, false);
});

// Closing the loop (issue 1236, 18 Dec 2026): the reporter answered "still broken" on a closed report and no run saw it,
// because GitHub had hidden his account; the issue answered 404 and only Tars's comments were listed.
const BOT = "tars-starsystemx[bot]";
const said = (user: string, created_at: string, body = "") => ({ user, created_at, body });

test("a report GitHub no longer shows is flagged, and flagged again when it moves", () => {
  const gone = { repo: "FrunkQ/star-system-explorer", number: 1236, status: 404, total: 4, updated_at: "2026-12-18T06:28:19Z", comments: [said(BOT, "2026-12-18T00:54:04Z"), said(BOT, "2026-12-18T04:53:23Z")] };
  const first = loopChecks({ tracked: [gone], bot: BOT });
  assert.equal(first.vanished.length, 1);
  assert.equal(first.vanished[0].new, true);
  assert.equal(first.vanished[0].unseen_comments, 2);
  assert.equal(loopChecks({ tracked: [gone], bot: BOT, told: [first.vanished[0].mark] }).vanished[0].new, false);
  const moved = { ...gone, updated_at: "2026-12-19T09:00:00Z" };
  assert.equal(loopChecks({ tracked: [moved], bot: BOT, told: [first.vanished[0].mark] }).vanished[0].new, true);
});

test("a reply after Tars's last word on a closed report is handed to the run", () => {
  const closed = { repo: "r", number: 7, status: 200, state: "closed", total: 3, updated_at: "2026-12-18T06:28:19Z", labels: ["fixed in beta"], title: "t", comments: [said(BOT, "2026-12-18T00:54:04Z"), said(BOT, "2026-12-18T04:53:23Z"), said("TheRealBeef1213", "2026-12-18T06:28:19Z", "still there in Firefox")] };
  const out = loopChecks({ tracked: [closed], bot: BOT });
  assert.equal(out.replies.length, 1);
  assert.equal(out.replies[0].closed, true);
  assert.deepEqual(out.replies[0].from, ["TheRealBeef1213"]);
  assert.deepEqual(out.replies[0].words, ["still there in Firefox"]);
});

test("comments GitHub counts but hides, after Tars's last word, still count as a reply", () => {
  const t = { repo: "r", number: 8, status: 200, state: "closed", total: 3, updated_at: "2026-12-18T06:28:19Z", comments: [said(BOT, "2026-12-18T00:54:04Z"), said(BOT, "2026-12-18T04:53:23Z")] };
  const out = loopChecks({ tracked: [t], bot: BOT });
  assert.equal(out.replies.length, 1);
  assert.equal(out.replies[0].hidden, 1);
});

test("nothing after Tars's last word is quiet", () => {
  const t = { repo: "r", number: 9, status: 200, state: "closed", total: 2, updated_at: "2026-12-18T04:53:25Z", comments: [said("someone", "2026-12-17T00:00:00Z"), said(BOT, "2026-12-18T04:53:23Z")] };
  assert.deepEqual(loopChecks({ tracked: [t], bot: BOT }), { vanished: [], replies: [] });
});

test("a report opened without the form, and so without a label, is still read", () => {
  assert.equal(isUnread([]), true);
  assert.equal(isUnread(["new", "bug"]), true);
  assert.equal(isUnread(["bug", "waiting for Alex"]), false);
  assert.equal(isUnread(["away"]), false);
});
