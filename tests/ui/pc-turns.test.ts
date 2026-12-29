// Turns on the PC (scripts/pc): one job at a time, the longest waiter first, with short dummy jobs of our own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const WITH = fileURLToPath(new URL("../../scripts/pc/with-lock.mjs", import.meta.url));
const TURNS = fileURLToPath(new URL("../../scripts/pc/turns.mjs", import.meta.url));
const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The lock as it was before turns: it gives up when the PC is busy, and its callers ask again and again. */
const OLD = `import { existsSync, readFileSync, writeFileSync, rmSync } from "node:fs"; import { spawnSync } from "node:child_process";
const LOCK = process.env.SSE4_TURNS_DIR + "/busy.lock"; const [what, cmd, ...args] = process.argv.slice(2);
if (existsSync(LOCK)) { const l = JSON.parse(readFileSync(LOCK, "utf8")); let alive = true; try { process.kill(l.pid, 0); } catch { alive = false; } if (alive) process.exit(2); rmSync(LOCK); }
writeFileSync(LOCK, JSON.stringify({ pid: process.pid, what, since: new Date().toISOString() }), { flag: "wx" });
process.on("exit", () => rmSync(LOCK, { force: true })); process.exit(spawnSync(cmd, args, { stdio: "inherit" }).status ?? 1);`;

function bench() {
  const dir = mkdtempSync(join(tmpdir(), "turns-"));
  const log = join(dir, "log.txt");
  writeFileSync(log, "");
  writeFileSync(join(dir, "old.mjs"), OLD);
  const env = { ...process.env, SSE4_TURNS_DIR: dir, SSE4_WHO: "a test" };
  /** A job that says when it starts and ends, and stays `ms`. */
  const work = (name: string, ms: number) => ["-e", `const f=require("fs");f.appendFileSync(${JSON.stringify(log)},"+${name}\\n");setTimeout(()=>f.appendFileSync(${JSON.stringify(log)},"-${name}\\n"),${ms})`];
  const jobs: ChildProcess[] = [];
  const run = (args: string[], more: Record<string, string> = {}) => {
    const c = spawn(process.execPath, args, { env: { ...env, ...more }, stdio: "ignore" });
    jobs.push(c);
    return Object.assign(c, { ended: new Promise<number | null>((r) => c.on("exit", (code) => r(code))) });
  };
  return {
    dir,
    run,
    job: (name: string, ms: number, flags: string[] = []) => run([WITH, ...flags, name, process.execPath, ...work(name, ms)]),
    old: (name: string, ms: number) => run([join(dir, "old.mjs"), name, process.execPath, ...work(name, ms)]),
    lines: () => readFileSync(log, "utf8").split("\n").filter(Boolean),
    starts: () => readFileSync(log, "utf8").split("\n").filter((l) => l.startsWith("+")).map((l) => l.slice(1)),
    async until(f: () => boolean, what: string) {
      for (let i = 0; i < 300; i++) {
        if (f()) return;
        await rest(100);
      }
      assert.fail(`never: ${what}`);
    },
    waiting: () => (existsSync(join(dir, "turns")) ? readdirSync(join(dir, "turns")).filter((f) => f.endsWith(".json")).length : 0),
    say: (text: string) => appendFileSync(log, `${text}\n`),
    done: () => (jobs.forEach((j) => j.exitCode === null && j.kill("SIGKILL")), rmSync(dir, { recursive: true, force: true })),
  };
}
/** Never two at once: every start is followed by its own end. */
const oneAtATime = (lines: string[]) => {
  for (let i = 0; i < lines.length; i += 2) assert.equal(lines[i + 1], `-${lines[i]!.slice(1)}`, lines.join(" "));
};

test("the longest waiter goes first, and one that holds up a merge goes before it", async () => {
  const b = bench();
  try {
    const all = [b.job("holds", 4000)];
    await b.until(() => b.starts().length === 1, "the first job starts");
    for (const [name, flags] of [["a", []], ["b", []], ["merge", ["--merge", "--minutes", "5"]], ["c", []]] as const) {
      const n = b.waiting();
      all.push(b.job(name, 100, [...flags]));
      await b.until(() => b.waiting() === n + 1, `${name} is in line`);
    }
    await Promise.all(all.map((j) => j.ended));
    assert.deepEqual(b.starts(), ["holds", "merge", "a", "b", "c"]);
    oneAtATime(b.lines());
    assert.equal(b.waiting(), 0);
    assert.ok(!existsSync(join(b.dir, "busy.lock")));
  } finally {
    b.done();
  }
});

test("a waiter that has died is passed over, and a holder that has died is taken over from", async () => {
  const b = bench();
  try {
    const first = b.job("dies", 60000);
    await b.until(() => b.starts().length === 1, "the first job starts");
    const gone = b.job("gone", 100);
    await b.until(() => b.waiting() === 1, "the second waits");
    const next = b.job("next", 100);
    await b.until(() => b.waiting() === 2, "the third waits");
    gone.kill("SIGKILL");
    await gone.ended;
    first.kill("SIGKILL");
    await first.ended;
    assert.equal(await next.ended, 0);
    assert.deepEqual(b.starts(), ["dies", "next"]);
  } finally {
    b.done();
  }
});

test("a waiter whose own ticket another program holds open keeps waiting, and keeps its place", async () => {
  const b = bench();
  try {
    // Windows' refusal, for everything done to a ticket of this process between its 1st and 9th second.
    writeFileSync(join(b.dir, "held.mjs"), `import fs from "node:fs"; import { syncBuiltinESMExports } from "node:module";
const t0 = Date.now(); const mine = "/turns/" + process.pid + ".json";
for (const k of ["renameSync", "utimesSync", "readFileSync"]) { const real = fs[k]; fs[k] = (...a) => { const s = (Date.now() - t0) / 1000;
  if (s > 1 && s < 9 && a.some((x) => String(x).replaceAll("\\\\", "/").endsWith(mine))) { fs.appendFileSync(${JSON.stringify(join(b.dir, "refused.txt"))}, k + "\\n"); throw Object.assign(new Error("EPERM"), { code: "EPERM" }); }
  return real(...a); }; } syncBuiltinESMExports();`);
    const first = b.job("holds", 11000);
    await b.until(() => b.starts().length === 1, "the first job starts");
    const held = b.run(["--import", join(b.dir, "held.mjs"), WITH, "held", process.execPath, "-e", `require("fs").appendFileSync(${JSON.stringify(join(b.dir, "log.txt"))}, "+held\\n-held\\n")`]);
    await b.until(() => b.waiting() === 1, "the second waits");
    const next = b.job("next", 100);
    assert.deepEqual(await Promise.all([first.ended, held.ended, next.ended]), [0, 0, 0]);
    const refused = readFileSync(join(b.dir, "refused.txt"), "utf8");
    assert.ok(refused.includes("renameSync") && refused.includes("readFileSync"), "the ticket was refused");
    assert.deepEqual(b.starts(), ["holds", "held", "next"]);
    assert.equal(b.waiting(), 0);
  } finally {
    b.done();
  }
});

test("jobs with the old lock and the new never hold the PC at once", async () => {
  const b = bench();
  try {
    let left = 0;
    const olds = ["o1", "o2", "o3"].map(async (name) => {
      left++;
      for (let i = 0; i < 400 && (await b.old(name, 150).ended) !== 0; i++) await rest(30);
      left--;
    });
    const news = ["n1", "n2", "n3", "n4", "n5"].map((name) => b.job(name, 150).ended);
    await Promise.all([...olds, ...news]);
    assert.equal(left, 0);
    assert.equal(b.starts().length, 8, b.lines().join(" "));
    oneAtATime(b.lines());
  } finally {
    b.done();
  }
});

test("a job inside a turn is part of it; one told not to wait gives up; a test of the lock keeps its place", async () => {
  const b = bench();
  try {
    // A turn that starts another job with the lock does not wait for itself.
    assert.equal(await b.run([WITH, "outer", process.execPath, WITH, "inner", process.execPath, "-e", "0"]).ended, 0);
    const holds = b.job("holds", 5000);
    await b.until(() => b.starts().includes("holds"), "it starts");
    assert.equal(await b.run([WITH, "hasty", process.execPath, "-e", "0"], { SSE4_NO_WAIT: "1" }).ended, 2);
    // Its own script asks twice: an empty command to see that the PC is free, then the job.
    const twice = b.run(["-e", `const {spawnSync:s}=require("child_process");const n=process.execPath;s(n,[${JSON.stringify(WITH)},"probe",n,"-e","0"]);s(n,[${JSON.stringify(WITH)},"real",n,"-e",${JSON.stringify(`require("fs").appendFileSync(${JSON.stringify(join(b.dir, "log.txt"))},"+real\\n-real\\n")`)}])`]);
    await b.until(() => b.waiting() === 1, "the probe waits");
    const later = [b.job("later", 1500), b.job("last", 100)];
    await b.until(() => b.waiting() === 3, "two more wait");
    await Promise.all([holds.ended, twice.ended, ...later.map((j) => j.ended)]);
    const s = b.starts();
    assert.equal(s.length, 4, s.join(" "));
    assert.ok(s.indexOf("real") <= 2, `the job is not sent to the back: ${s.join(" ")}`);
    oneAtATime(b.lines());
  } finally {
    b.done();
  }
});

test("a waiter can be put first from outside, and the list says who has the turn", async () => {
  const b = bench();
  try {
    const holds = b.job("holds", 3500);
    await b.until(() => b.starts().length === 1, "it starts");
    const a = b.job("a", 50);
    await b.until(() => b.waiting() === 1, "a waits");
    const c = b.job("c", 50);
    await b.until(() => b.waiting() === 2, "c waits");
    assert.equal(await b.run([TURNS, "first", String(c.pid)]).ended, 0);
    await Promise.all([holds.ended, a.ended, c.ended]);
    assert.deepEqual(b.starts(), ["holds", "c", "a"]);
  } finally {
    b.done();
  }
});

for (const [how, lose] of [
  ["gone", (path: string) => rmSync(path)],
  ["too old to count", (path: string) => utimesSync(path, new Date(0), new Date(0))],
] as const)
  test(`a waiter put first stays first when its ticket is ${how} and it writes it again`, async () => {
    const b = bench();
    try {
      const holds = b.job("holds", 6000);
      await b.until(() => b.starts().length === 1, "the first job starts");
      const a = b.job("a", 100);
      await b.until(() => b.waiting() === 1, "a waits");
      const c = b.job("c", 100);
      await b.until(() => b.waiting() === 2, "c waits");
      assert.equal(await b.run([TURNS, "first", String(c.pid)]).ended, 0);
      const path = join(b.dir, "turns", `${c.pid}.json`);
      await rest(1200);
      lose(path);
      await b.until(() => existsSync(path) && Date.now() - statSync(path).mtimeMs < 60_000, "c writes its ticket again");
      assert.equal(JSON.parse(readFileSync(path, "utf8")).merge, true);
      await Promise.all([holds, a, c].map((j) => j.ended));
      assert.deepEqual(b.starts(), ["holds", "c", "a"]);
    } finally {
      b.done();
    }
  });
