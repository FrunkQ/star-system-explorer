// Reports sent through Explorers (feedback loop FB4): send, read back, answer, and fold into My reports.
import { test } from "node:test";
import assert from "node:assert/strict";
import { answerThroughExplorers, explorersRefresher, followsOf, mergeExplorers, readThroughExplorers, sendFileThroughExplorers, sendThroughExplorers, type ExplorersReport } from "../../packages/shell/src/report/through-explorers.ts";
import { checkReports, moved, type KeptReport } from "../../packages/shell/src/report/my-reports.ts";
import { pairDevice } from "../../packages/ui-contract/src/push.ts";

type Call = { url: string; init: RequestInit };
function fake(answers: (c: Call) => { status: number; body?: unknown }) {
  const calls: Call[] = [];
  const get = (async (url: string, init: RequestInit = {}) => {
    const c = { url: String(url), init };
    calls.push(c);
    const a = answers(c);
    return new Response(a.body === undefined ? null : JSON.stringify(a.body), { status: a.status });
  }) as typeof fetch;
  return { get, calls };
}

const draft = { kind: "broken" as const, title: "Rings came in as moons", what: "Rings came in as moons.", expected: "Rings.", context: "- Build: Beta build abc\n- Follows: #1236 (https://github.com/x), still broken after the fix\n- Report code: r-7f3k2ab" };
const shown = (over: Partial<ExplorersReport> = {}): ExplorersReport => ({ code: "r-7f3k2ab", title: "Rings came in as moons", state: "queued", bin: null, sent: "2026-12-18T19:00:00Z", number: null, url: null, notes: [], ...over });

test("a report goes to Explorers with the device's key, naming the issue it follows", async () => {
  const { get, calls } = fake(() => ({ status: 200, body: { ok: true, report: shown() } }));
  const got = await sendThroughExplorers("k".repeat(64), draft, "r-7f3k2ab", get);
  assert.equal(got.ok, true);
  assert.equal(calls[0]!.url, "https://explorers.starsystemx.com/api/v4/feedback");
  assert.equal((calls[0]!.init.headers as Record<string, string>).authorization, `Bearer ${"k".repeat(64)}`);
  const body = JSON.parse(String(calls[0]!.init.body));
  assert.deepEqual([body.product, body.kind, body.code, body.follows], ["sse4", "broken", "r-7f3k2ab", 1236]);
  assert.equal(followsOf("no line"), null);
});

test("Explorers' refusals come back in its own words; a forgotten device says connect again", async () => {
  const limit = await sendThroughExplorers("k", draft, "r-7f3k2ab", fake(() => ({ status: 429, body: { ok: false, message: "That is today's 3 reports from this account." } })).get);
  assert.deepEqual(limit, { ok: false, status: 429, why: "That is today's 3 reports from this account." });
  const lost = await readThroughExplorers("k", fake(() => ({ status: 401, body: { ok: false } })).get);
  assert.equal(lost.ok === false && lost.status, 401);
  assert.match(lost.ok === false ? lost.why : "", /connect again/);
  const off = await answerThroughExplorers("k", "r-7f3k2ab", "More", (async () => { throw new Error("offline"); }) as typeof fetch);
  assert.match(off.ok === false ? off.why : "", /could not be reached/);
});

test("an answer goes under its own report", async () => {
  const { get, calls } = fake(() => ({ status: 200, body: { ok: true } }));
  assert.equal((await answerThroughExplorers("k", "r-7f3k2ab", "Still broken on Firefox", get)).ok, true);
  assert.equal(calls[0]!.url, "https://explorers.starsystemx.com/api/v4/feedback/r-7f3k2ab/note");
  assert.deepEqual(JSON.parse(String(calls[0]!.init.body)), { body: "Still broken on Firefox" });
});

test("what Explorers says folds into My reports: state, issue, Tars's reply as the reason, other devices' reports", () => {
  const kept: KeptReport[] = [
    { code: "r-7f3k2ab", title: "Rings came in as moons", sent: "2026-12-18T19:00:00Z", state: "queued", seen: "queued", via: "explorers" },
    { code: "r-gh00001", title: "Sent on GitHub", sent: "2026-12-17T10:00:00Z", state: "received", seen: "received", number: 1240 },
  ];
  const tars = { from: "tars" as const, body: "Confirmed: your rings arrived as moons. The importer read the width as a radius.\n\n— Tars, Star System Explorer's support AI", at: "2026-12-18T21:00:00Z", carried: true };
  const merged = mergeExplorers(kept, [
    shown({ state: "confirmed", number: 1250, url: "https://github.com/FrunkQ/star-system-explorer/issues/1250", notes: [tars] }),
    shown({ code: "r-site0001", title: "From the site", sent: "2026-12-18T20:00:00Z", state: "received", notes: [tars] }),
  ]);
  const ring = merged.find((r) => r.code === "r-7f3k2ab")!;
  assert.deepEqual([ring.state, ring.number, ring.via], ["confirmed", 1250, "explorers"]);
  assert.equal(ring.why, "Confirmed: your rings arrived as moons. The importer read the width as a radius.");
  assert.equal(merged.find((r) => r.code === "r-gh00001")!.via, undefined);
  const site = merged.find((r) => r.code === "r-site0001")!;
  assert.equal(site.via, "explorers");
  // Moved: the ring report (new state and a reply). Not the one first seen now from another device.
  assert.deepEqual(moved(merged).map((r) => r.code), ["r-7f3k2ab"]);
  // A new reply alone, with no change of state, is a move too.
  const heard = { ...ring, seen: ring.state, heard: 1 };
  assert.deepEqual(moved([heard]), []);
  assert.deepEqual(moved([{ ...heard, notes: [...(heard.notes ?? []), tars] }]).length, 1);
});

test("reports sent through Explorers are never searched for on GitHub", async () => {
  const { get, calls } = fake(() => ({ status: 200, body: { items: [] } }));
  await checkReports([{ code: "r-7f3k2ab", title: "x", sent: new Date().toISOString(), state: "queued", via: "explorers", number: 1250 }], new Date(), get);
  assert.equal(calls.length, 0);
});

test("the refresher keeps what it had when Explorers cannot be read", async () => {
  const kept: KeptReport[] = [{ code: "r-7f3k2ab", title: "x", sent: "2026-12-18T19:00:00Z", state: "queued", via: "explorers" }];
  assert.deepEqual(await explorersRefresher("k", fake(() => ({ status: 500 })).get)(kept), kept);
});

test("pairing: shows the code once, polls at the store's pace, keeps the key", async () => {
  let polls = 0;
  const { get } = fake((c) => {
    if (c.url.endsWith("/api/device/start")) return { status: 200, body: { device_code: "d", user_code: "ABCD-EFGH", verification_url: "https://explorers.starsystemx.com/link", expires_in: 600, interval: 5 } };
    polls++;
    return polls < 3 ? { status: 202, body: { status: "pending" } } : { status: 200, body: { status: "ready", token: "t".repeat(64), handle: "ann" } };
  });
  const kept = new Map<string, string>();
  const codes: string[] = [];
  const waits: number[] = [];
  let t = 0;
  const got = await pairDevice({ get, onCode: (p) => codes.push(p.user_code), sleep: async (ms) => void waits.push(ms), now: () => (t += 1000), store: { setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) } });
  assert.deepEqual(got, { ok: true, connected: { token: "t".repeat(64), handle: "ann" } });
  assert.deepEqual(codes, ["ABCD-EFGH"]);
  assert.deepEqual(waits, [5000, 5000, 5000]);
  assert.equal(JSON.parse(kept.get("sse.explorers.device")!).handle, "ann");
  const stopped = await pairDevice({ get, onCode: () => undefined, wanted: () => false, sleep: async () => undefined, store: null });
  assert.equal(stopped.ok, false);
});

test("a file goes privately to Explorers as raw bytes on the report's code, and comes back as a name", async () => {
  const { get, calls } = fake(() => ({ status: 200, body: { ok: true, file: { id: "f1", name: "rings.sse", size: 3 } } }));
  const got = await sendFileThroughExplorers("k", "r-7f3k2ab", { name: "rings.sse", bytes: new Uint8Array([1, 2, 3]) }, "froze", get);
  assert.equal(got.ok && got.file.name, "rings.sse");
  const u = new URL(calls[0]!.url);
  assert.equal(u.origin + u.pathname, "https://explorers.starsystemx.com/api/v4/feedback/file");
  assert.deepEqual([u.searchParams.get("name"), u.searchParams.get("code"), u.searchParams.get("note")], ["rings.sse", "r-7f3k2ab", "froze"]);
  assert.equal((calls[0]!.init.headers as Record<string, string>)["content-type"], "application/octet-stream");
  assert.deepEqual([...(calls[0]!.init.body as Uint8Array)], [1, 2, 3]);
  const big = await sendFileThroughExplorers("k", "r-7f3k2ab", { name: "x", bytes: new Uint8Array(1) }, "", fake(() => ({ status: 413, body: { ok: false, message: "That file is larger than the 25 MB you may send." } })).get);
  assert.deepEqual(big, { ok: false, status: 413, why: "That file is larger than the 25 MB you may send." });
  const old = await sendFileThroughExplorers("k", "r-7f3k2ab", { name: "x", bytes: new Uint8Array(1) }, "", fake(() => ({ status: 404 })).get);
  assert.match(old.ok === false ? old.why : "", /not taking files yet/);
  const merged = mergeExplorers([], [shown({ files: [{ name: "rings.sse", size: 3, at: "2026-12-21T10:00:00Z" }] })]);
  assert.deepEqual(merged[0]!.files, ["rings.sse"]);
  assert.equal(mergeExplorers([], [shown()])[0]!.files, undefined);
});
