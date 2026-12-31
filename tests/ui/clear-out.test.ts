// What the kernel bucket could do without (worker/clear-out.js): the rule, the hourly look at what the site serves, and
// that the report cannot delete.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
// @ts-expect-error plain JS Worker module
import { hourly, look, removable, report } from "../../worker/clear-out.js";
// @ts-expect-error plain JS Worker module
import worker from "../../worker/index.js";

const DAY = 86400_000;
const T0 = Date.UTC(2027, 0, 1, 3, 17);
const sha = (n: number) => n.toString(16).padStart(40, "0");
const listKey = (n: number, at: number, channel = "beta") =>
  `builds/${channel}/${new Date(at).toISOString().replace(/[-:.]/g, "")}-${sha(n)}.json`;

/** A bucket that pages its listing two at a time and throws on delete. */
function bucket(clock: () => number) {
  const m = new Map<string, { body: string; uploaded: Date }>();
  return {
    m,
    cut: false,
    async put(k: string, body: string) { m.set(k, { body, uploaded: new Date(clock()) }); },
    async get(k: string) { const o = m.get(k); return o ? { text: async () => o.body } : null; },
    async head(k: string) { return m.has(k) ? {} : null; },
    async delete() { throw new Error("deleted something"); },
    async list({ prefix = "", cursor }: { prefix?: string; cursor?: string }) {
      const keys = [...m.keys()].filter((k) => k.startsWith(prefix)).sort();
      const from = Number(cursor ?? 0);
      const objects = keys.slice(from, from + 2).map((key) => ({ key, size: m.get(key)!.body.length, uploaded: m.get(key)!.uploaded }));
      const truncated = from + 2 < keys.length;
      return { objects, truncated, cursor: truncated && !this.cut ? String(from + 2) : undefined };
    },
  };
}

/** A site whose builds can be made, put live and looked at on a clock. */
function site(channel = "beta") {
  const s = { now: T0, live: 0, channel };
  const KERNELS = bucket(() => s.now);
  const env = { KERNELS, ASSETS: { fetch: async () => new Response(JSON.stringify({ channel: s.channel, commit: sha(s.live) })) } };
  return {
    s, env, KERNELS,
    async build(n: number, files: string[], { live = true, list = true } = {}) {
      if (list) await KERNELS.put(listKey(n, s.now, channel), JSON.stringify({ files }));
      for (const f of files) await KERNELS.put(f, "x".repeat(10));
      if (live) s.live = n;
      s.now += 1000;
      await look(env, s.now);
    },
    async after(days: number) { s.now += days * DAY; await look(env, s.now); },
    async would() { return (await report(env, s.now)).would_remove as { stopped: string | null; names: string[] }; },
  };
}

test("a file goes only once every build that lists it has been gone its days", async () => {
  const x = site();
  await x.build(1, ["1.wasm", "assets/both.js", "assets/one.js"]);
  await x.build(2, ["2.wasm", "assets/both.js"]);
  for (const n of [3, 4, 5]) await x.build(n, [`${n}.wasm`]);
  await x.after(13);
  assert.deepEqual((await x.would()).names, [], "13 days: all stay");
  await x.after(3);
  assert.deepEqual((await x.would()).names, ["1.wasm", "2.wasm", "assets/both.js", "assets/one.js"], "the newest three builds stay");
});

test("the clock starts when a build stops being served, not when it was made", async () => {
  const x = site();
  await x.build(1, ["1.wasm"]);
  await x.after(60);
  for (const n of [2, 3, 4]) await x.build(n, [`${n}.wasm`]);
  await x.after(13);
  assert.deepEqual((await x.would()).names, []);
  await x.after(3);
  assert.deepEqual((await x.would()).names, ["1.wasm"]);
});

test("a rollback puts an old build in use again, whatever was made since", async () => {
  const x = site();
  for (const n of [1, 2, 3, 4, 5]) await x.build(n, [`${n}.wasm`]);
  await x.after(10);
  x.s.live = 1;
  await x.after(20);
  assert.deepEqual((await x.would()).names, ["2.wasm"], "1 is live, 3 to 5 are the newest");
  x.s.live = 5;
  await x.after(1);
  assert.deepEqual((await x.would()).names, ["2.wasm"], "1 has only just gone");
});

test("a build that never went live leaves the live one alone", async () => {
  const x = site();
  await x.build(1, ["1.wasm"]);
  for (const n of [2, 3, 4, 5]) await x.build(n, [`${n}.wasm`], { live: false });
  await x.after(40);
  assert.deepEqual((await x.would()).names, ["2.wasm"]);
});

test("a file on no list stays ninety days from its upload", async () => {
  const x = site();
  await x.KERNELS.put("old.wasm", "x");
  await x.build(1, ["1.wasm"]);
  await x.after(89);
  assert.deepEqual((await x.would()).names, []);
  await x.after(2);
  assert.deepEqual((await x.would()).names, ["old.wasm"]);
});

test("a served build whose list never arrived stops everything until its days have passed", async () => {
  const x = site();
  for (const n of [1, 2, 3, 4]) await x.build(n, [`${n}.wasm`]);
  await x.after(20);
  await x.build(5, ["1.wasm"], { list: false });
  assert.match((await x.would()).stopped!, /has no list/);
  await x.build(6, ["6.wasm"]);
  await x.after(13);
  assert.match((await x.would()).stopped!, /lately served/);
  await x.after(3);
  const w = await x.would();
  assert.equal(w.stopped, null);
  assert.deepEqual(w.names, ["1.wasm", "2.wasm"]);
});

test("a fresh upload stays, even when no list says why", async () => {
  const x = site();
  for (const n of [1, 2, 3, 4, 5]) await x.build(n, [`${n}.wasm`]);
  await x.after(20);
  await x.KERNELS.put("1.wasm", "x");
  assert.deepEqual((await x.would()).names, ["2.wasm"]);
});

test("the release's files stay thirty days, and each channel needs its own notes", async () => {
  const x = site("release");
  for (const n of [1, 2, 3, 4]) await x.build(n, [`${n}.wasm`]);
  await x.after(29);
  assert.deepEqual((await x.would()).names, []);
  await x.after(3);
  assert.deepEqual((await x.would()).names, ["1.wasm"]);
  await x.KERNELS.put(listKey(9, x.s.now, "beta"), JSON.stringify({ files: ["9.wasm"] }));
  assert.match((await x.would()).stopped!, /no notes yet on what beta serves/);
});

test("a broken list, old notes, half a listing or no list at all remove nothing", async () => {
  const x = site();
  assert.match((await x.would()).stopped!, /no build has a list/);
  for (const n of [1, 2, 3, 4, 5]) await x.build(n, [`${n}.wasm`]);
  await x.after(40);
  assert.equal((await x.would()).names.length, 2);
  const key = [...x.KERNELS.m.keys()].find((k) => k.endsWith(`${sha(3)}.json`))!;
  const good = x.KERNELS.m.get(key)!.body;
  for (const bad of ["{", "null", '{"files":[]}', '{"files":"1.wasm"}']) {
    x.KERNELS.m.get(key)!.body = bad;
    assert.match((await x.would()).stopped!, /does not read/, bad);
  }
  x.KERNELS.m.get(key)!.body = good;
  x.s.now += 3 * DAY;
  assert.match((await x.would()).stopped!, /notes on beta are old/);
  x.KERNELS.cut = true;
  await assert.rejects(report(x.env, x.s.now), /would not list all/);
});

test("the timer reports on the beta alone, once a day, and a site that cannot say what it is changes nothing", async () => {
  const x = site();
  await x.build(1, ["1.wasm"]);
  const at = () => JSON.parse(x.KERNELS.m.get("clear-out/report.json")!.body).at;
  await worker.scheduled({ scheduledTime: T0 + 5 * 3600_000 }, x.env);
  assert.equal(at(), new Date(T0 + 5 * 3600_000).toISOString(), "the first look reports at once");
  await hourly(x.env, T0 + 6 * 3600_000);
  assert.equal(at(), new Date(T0 + 5 * 3600_000).toISOString());
  await hourly(x.env, T0 + DAY);
  assert.equal(at(), new Date(T0 + DAY).toISOString());
  x.s.channel = "local";
  await assert.rejects(hourly(x.env, T0 + 2 * DAY), /not a beta or release build/);
  const r = site("release");
  await r.build(1, ["1.wasm"]);
  await hourly(r.env, T0 + DAY);
  assert.equal(r.KERNELS.m.has("clear-out/report.json"), false);
  await hourly({}, T0);
});

test("nothing in the Worker can delete from the bucket", () => {
  for (const f of ["index.js", "clear-out.js"]) {
    const code = readFileSync(new URL(`../../worker/${f}`, import.meta.url), "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
    assert.doesNotMatch(code, /KERNELS\s*\.\s*delete|bucket\s*\.\s*delete|\[\s*["'`]delete/, f);
  }
  assert.equal(typeof removable, "function");
});

test("a build stores its list first, and the list names every file it uploads", () => {
  const dir = mkdtempSync(join(tmpdir(), "keep-kernel-"));
  const dist = join(dir, "dist");
  const wasm = `${"ab".repeat(32)}`;
  for (const [f, body] of Object.entries({
    "kernel/builtin/index.json": JSON.stringify({ kernel: { sha256: wasm, wasm: `wasm/${wasm}.wasm`, glue: `wasm/${wasm}.js` } }),
    [`kernel/wasm/${wasm}.wasm`]: "w", [`kernel/wasm/${wasm}.js`]: "j",
    "kernel/builtin/files/00b3f735a1b2a548-venus-L1.srg": "v",
    "assets/app-12345678.js": "a", "assets/app-12345678.css": "c", "assets/font-12345678.woff2": "f",
    "build.json": JSON.stringify({ channel: "beta", commit: sha(7), tag: null }),
  })) {
    mkdirSync(join(dist, f, ".."), { recursive: true });
    writeFileSync(join(dist, f), body);
  }
  // A stand-in for npx that writes down what it was asked to put, and a list's text.
  const log = join(dir, "log");
  writeFileSync(join(dir, "npx"), `#!/bin/sh\necho "$5" >> "${log}"\ncase "$5" in */builds/*) cp "$7" "${dir}/list";; esac\n`);
  chmodSync(join(dir, "npx"), 0o755);
  const root = fileURLToPath(new URL("../..", import.meta.url));
  execFileSync(process.execPath, ["scripts/keep-kernel.mjs", dist], { cwd: root, env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, WORKERS_CI: "1", WORKERS_CI_BRANCH: "main" } });
  const [first, ...rest] = readFileSync(log, "utf8").trim().split("\n").map((l) => l.replace("sse4-kernels/", ""));
  assert.match(first!, new RegExp(`^builds/beta/\\d{8}T\\d{9}Z-${sha(7)}\\.json$`));
  assert.equal(rest.length, 5);
  const list = JSON.parse(readFileSync(join(dir, "list"), "utf8"));
  assert.deepEqual([...list.files].sort(), rest.sort());
  assert.ok(list.files.includes("builtin/00b3f735a1b2a548-venus-L1.srg"));
  assert.equal(list.commit, sha(7));
});
