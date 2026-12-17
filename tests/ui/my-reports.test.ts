// My reports (feedback loop FB3): the report code, where an issue stands from its public data, Tars's reason, and the
// no-key reads that find and follow a report.
import { test } from "node:test";
import assert from "node:assert/strict";
import { canSayStillBroken, followsLine, stillBrokenTitle, checkReports, moved, newReportCode, reasonOf, searchUrls, stateOf, knownProblems, type IssueData, type KeptReport } from "../../packages/shell/src/report/my-reports.ts";

const issue = (over: Partial<IssueData>): IssueData => ({ number: 7, html_url: "https://github.com/FrunkQ/star-system-explorer/issues/7", state: "open", labels: [], milestone: null, ...over });

test("a report code is short, readable and not guessable by accident", () => {
  let k = 0;
  const seq = () => [0.01, 0.5, 0.99, 0.3, 0.7, 0.2, 0.9][k++ % 7]!;
  const c = newReportCode(seq);
  assert.match(c, /^r-[2-9a-hjkmnp-z]{7}$/);
  assert.notEqual(newReportCode(), newReportCode());
});

test("an issue's state reads from its labels, bin and whether it is closed", () => {
  assert.equal(stateOf(issue({ labels: [{ name: "new" }] })), "received");
  assert.equal(stateOf(issue({ labels: [{ name: "needs info" }] })), "needs-info");
  assert.equal(stateOf(issue({ labels: [{ name: "bug" }, { name: "waiting for Alex" }] })), "waiting");
  assert.equal(stateOf(issue({ labels: [{ name: "idea" }], milestone: { title: "4.1" } })), "planned");
  assert.equal(stateOf(issue({ labels: [{ name: "bug" }], milestone: { title: "Now" } })), "being-fixed");
  assert.equal(stateOf(issue({ state: "closed", labels: [{ name: "bug" }, { name: "fixed in beta" }] })), "fixed-in-beta");
  assert.equal(stateOf(issue({ state: "closed", labels: [{ name: "bug" }] })), "released");
  assert.equal(stateOf(issue({ state: "closed", labels: ["user issue"] })), "answered");
  assert.equal(stateOf(issue({ state: "closed", state_reason: "not_planned", labels: [{ name: "idea" }] })), "not-planned");
  assert.equal(stateOf(issue({ state: "closed", labels: [{ name: "duplicate" }] })), "duplicate");
});

test("the reason is the start of Tars's latest comment, without his signature", () => {
  const why = reasonOf([
    { body: "Thanks, a person." },
    { body: "Confirmed: your rings arrived as moons. The importer read the width as a radius. Fix is on beta.\n\n> — Tars, Star System Explorer's support AI." },
    { body: "+1 from someone" },
  ]);
  assert.equal(why, "Confirmed: your rings arrived as moons. The importer read the width as a radius.");
  assert.equal(reasonOf([{ body: "no robot here" }]), undefined);
});

test("codes are searched five to a query", () => {
  const urls = searchUrls(["r-a", "r-b", "r-c", "r-d", "r-e", "r-f"]);
  assert.equal(urls.length, 2);
  assert.match(decodeURIComponent(urls[0]!), /repo:FrunkQ\/star-system-explorer is:issue in:body "r-a" OR "r-b" OR "r-c" OR "r-d" OR "r-e"/);
});

test("a kept report is found by its code, then followed by number; a move shows as a dot", async () => {
  const kept: KeptReport[] = [
    { code: "r-abc2345", title: "Rings", sent: "2026-12-16T00:00:00Z", state: "sent", seen: "sent" },
    { code: "r-old0000", title: "Old", sent: "2026-01-01T00:00:00Z", state: "sent", seen: "sent" },
  ];
  const asked: string[] = [];
  const reply = (body: unknown) => ({ ok: true, json: async () => body }) as Response;
  const get = (async (url: string) => {
    asked.push(url);
    if (url.includes("/search/issues")) return reply({ items: [issue({ number: 42, html_url: "u42", body: "...\n- Report code: r-abc2345 (lets...)" })] });
    if (url.endsWith("/issues/42")) return reply(issue({ number: 42, labels: [{ name: "bug" }, { name: "confirmed" }] }));
    if (url.includes("/issues/42/comments")) return reply([{ body: "Confirmed: it is real. Fixing.\n> — Tars, ..." }]);
    return { ok: false, json: async () => null } as Response;
  }) as typeof fetch;
  const out = await checkReports(kept, new Date("2026-12-17T00:00:00Z"), get);
  assert.equal(out[0]!.number, 42);
  assert.equal(out[0]!.state, "confirmed");
  assert.equal(out[0]!.why, "Confirmed: it is real. Fixing.");
  assert.deepEqual(moved(out).map((r) => r.code), ["r-abc2345"]);
  assert.ok(!asked.some((u) => decodeURIComponent(u).includes("r-old0000")), "a report never found is not searched for after 120 days");
  const again = await checkReports(out.map((r) => ({ ...r, seen: r.state })), new Date("2026-12-18T00:00:00Z"), get);
  assert.equal(moved(again).length, 0, "nothing moved, no dot");
});

test("a failed read keeps what was kept", async () => {
  const kept: KeptReport[] = [{ code: "r-x", title: "t", sent: "2026-12-16T00:00:00Z", number: 3, state: "received", seen: "received" }];
  const out = await checkReports(kept, new Date("2026-12-16T01:00:00Z"), (async () => { throw new Error("offline"); }) as unknown as typeof fetch);
  assert.deepEqual(out, kept);
});

test("known problems are the open confirmed issues, pull requests left out", () => {
  assert.deepEqual(knownProblems([{ number: 1, title: "Black worlds", html_url: "u1" }, { number: 2, title: "PR", html_url: "u2", pull_request: {} }]), [{ number: 1, title: "Black worlds", url: "u1" }]);
  assert.deepEqual(knownProblems({ message: "rate limited" }), []);
});

test("a fixed report can be said to be still broken, and the new one names the one it follows", () => {
  const base = { code: "r-abc1234", title: "Rings came in as moons", sent: "2026-12-16T00:00:00Z", number: 12, url: "https://github.com/FrunkQ/star-system-explorer/issues/12" };
  for (const state of ["fixed-in-beta", "released", "answered", "closed"] as const) assert.ok(canSayStillBroken({ ...base, state }), state);
  for (const state of ["sent", "received", "being-fixed", "confirmed"] as const) assert.ok(!canSayStillBroken({ ...base, state }), state);
  assert.ok(!canSayStillBroken({ ...base, number: undefined, state: "closed" }), "not found on GitHub yet");
  assert.equal(followsLine({ ...base, state: "released" }), "- Follows: #12 (https://github.com/FrunkQ/star-system-explorer/issues/12), still broken after the fix");
  assert.equal(stillBrokenTitle({ ...base, state: "released" }), "Still broken: Rings came in as moons");
});
