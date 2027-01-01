// What the kernel bucket could do without (worker/clear-out.js): the rule, the hourly look at what the site serves, and
// that the report cannot delete.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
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

/** Runs scripts/keep-kernel.mjs as Cloudflare's build does, with a stand-in for npx that keeps a folder as the bucket. */
function keepKernel({ kernel = "w", branch = "main", broken = "" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "keep-kernel-"));
  const dist = join(dir, "dist");
  const hash = createHash("sha256").update(kernel).digest("hex");
  for (const [f, body] of Object.entries({
    "kernel/builtin/index.json": JSON.stringify({ kernel: { sha256: hash, wasm: `wasm/${hash}.wasm`, glue: `wasm/${hash}.js` } }),
    [`kernel/wasm/${hash}.wasm`]: kernel, [`kernel/wasm/${hash}.js`]: "j",
    "kernel/builtin/files/00b3f735a1b2a548-venus-L1.srg": "v",
    "assets/app-12345678.js": "a", "assets/app-12345678.css": "c", "assets/font-12345678.woff2": "f",
    "build.json": JSON.stringify({ channel: "beta", commit: sha(7), tag: null }),
  })) {
    mkdirSync(join(dist, f, ".."), { recursive: true });
    writeFileSync(join(dist, f), body);
  }
  const log = join(dir, "log");
  writeFileSync(log, "");
  // wrangler r2 object <put|get> <bucket>/<key> --file <file> …
  writeFileSync(join(dir, "npx"), `#!/bin/sh
f="${dir}/r2/$5"
echo "$4 \${5#sse4-kernels/}" >> "${log}"
${broken}
if [ "$4" = put ]; then mkdir -p "$(dirname "$f")" && cp "$7" "$f"; else cp "$f" "$7"; fi
`);
  chmodSync(join(dir, "npx"), 0o755);
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const ran = spawnSync(process.execPath, ["scripts/keep-kernel.mjs", dist], { cwd: root, encoding: "utf8", env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, WORKERS_CI: "1", WORKERS_CI_BRANCH: branch } });
  const asked = readFileSync(log, "utf8").trim().split("\n").filter(Boolean);
  const bucket = join(dir, "r2/sse4-kernels");
  return { ...ran, hash, asked, bucket, inSite: existsSync(join(dist, `kernel/wasm/${hash}.wasm`)), glueInSite: existsSync(join(dist, `kernel/wasm/${hash}.js`)) };
}
const listOf = (r: { bucket: string; asked: string[] }) =>
  JSON.parse(readFileSync(join(r.bucket, r.asked.find((a) => a.startsWith("put builds/"))!.slice(4)), "utf8"));

test("a build stores its list first, and the list names every file it uploads", () => {
  const r = keepKernel();
  assert.equal(r.status, 0, r.stderr);
  const [first, ...rest] = r.asked;
  assert.match(first!, new RegExp(`^put builds/beta/\\d{8}T\\d{9}Z-${sha(7)}\\.json$`));
  assert.equal(rest.length, 5);
  const list = listOf(r);
  assert.deepEqual(list.files.map((f: string) => `put ${f}`).sort(), rest.sort());
  assert.ok(list.files.includes("builtin/00b3f735a1b2a548-venus-L1.srg"));
  assert.equal(list.commit, sha(7));
  assert.ok(r.inSite, "a kernel that fits stays a site file");
});

const TOO_BIG = "k".repeat(25 * 1024 * 1024 + 1);

test("a kernel over Cloudflare's limit leaves the site only once the bucket is seen to hold it whole", () => {
  assert.ok(keepKernel({ kernel: TOO_BIG.slice(1) }).inSite, "25 MiB exactly still fits");
  const r = keepKernel({ kernel: TOO_BIG });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.asked.slice(0, 2), [`put ${r.hash}.wasm`, `get ${r.hash}.wasm`]);
  assert.equal(r.asked.filter((a) => a.includes(".wasm")).length, 2, "and is not uploaded twice");
  assert.equal(r.inSite, false);
  assert.ok(r.glueInSite, "its glue is small and stays");
  assert.ok(listOf(r).files.includes(`${r.hash}.wasm`), "the clear-out must know this build needs it");
});

test("if it does not get there, the build fails and the kernel stays where it was", () => {
  for (const [broken, why] of [
    ["exit 1", /did not get there/],
    ['if [ "$4" = put ]; then exit 0; else echo short > "$7"; exit 0; fi', /came back as/],
  ] as const) {
    const r = keepKernel({ kernel: TOO_BIG, broken });
    assert.equal(r.status, 1);
    assert.match(r.stderr, why);
    assert.ok(r.inSite);
    assert.equal(r.asked.filter((a) => a.startsWith("put")).length, 3, "tried three times, and nothing else uploaded");
  }
  // One bad try is not the end of it.
  const once = keepKernel({ kernel: TOO_BIG, broken: 'if [ ! -f "$0.tried" ]; then touch "$0.tried"; exit 1; fi' });
  assert.equal(once.status, 0, once.stderr);
  assert.equal(once.inSite, false);
});

test("a preview over the limit puts its kernel in the bucket too, and nothing else", () => {
  const r = keepKernel({ kernel: TOO_BIG, branch: "some-branch" });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.asked, [`put ${r.hash}.wasm`, `get ${r.hash}.wasm`]);
  assert.equal(r.inSite, false);
  assert.deepEqual(keepKernel({ branch: "some-branch" }).asked, []);
});

test("the size check lets the kernel alone past the limit", () => {
  const f = join(mkdtempSync(join(tmpdir(), "size-")), "x.wasm");
  writeFileSync(f, TOO_BIG);
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const check = (...what: string[]) => spawnSync("bash", ["scripts/check-kernel-size.sh", f, ...what], { cwd: root, encoding: "utf8" });
  assert.equal(check().status, 0);
  assert.match(check().stdout, /::warning.*from the bucket/);
  assert.equal(check("device check").status, 1);
});
