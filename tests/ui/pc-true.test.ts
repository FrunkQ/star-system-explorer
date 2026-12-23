// True is tested on Alex's PC only (22 Dec 2026). The PC's list, the tests and ci.yml agree, so a test about True can
// neither slip back into the cloud nor fall between the two and run nowhere. Text only, no browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const HERE = new URL(".", import.meta.url);
const pc = JSON.parse(readFileSync(new URL("pc-true.json", HERE), "utf8")) as { whole: string[]; part: string[] };
const yml = readFileSync(new URL("../../.github/workflows/ci.yml", HERE), "utf8");
const source = new Map(readdirSync(HERE).filter((f) => f.endsWith(".e2e.mjs")).map((f) => [f.slice(0, -".e2e.mjs".length), readFileSync(new URL(f, HERE), "utf8")]));

const cloud = new Set([
  ...[...yml.matchAll(/tests\/ui\/([\w-]+)\.e2e\.mjs/g)].map((m) => m[1]!),
  ...[...yml.matchAll(/^\s*tests: ([\w -]+)$/gm)].flatMap((m) => m[1]!.trim().split(/\s+/)),
  ...[...yml.matchAll(/^\s*expected: "([^"]+)"$/gm)].flatMap((m) => m[1]!.split(";").map((e) => e.split("|")[0]!)),
]);

/** In neither list before this rule, and still run by hand (npm run ui:e2e). May only shrink. */
const BY_HAND = ["historic-craft", "stand-over"];

test("the PC's list names every test that uses the True switch, and no other", () => {
  const using = (re: RegExp) => [...source].filter(([, s]) => re.test(s)).map(([t]) => t).sort();
  assert.deepEqual([...pc.whole].sort(), using(/^trueOnly\(\);$/m));
  assert.deepEqual([...pc.part].sort(), using(/^import \{ TRUE \} from "\.\/true\.mjs";$/m));
});

test("a test about True is not in ci.yml; one with a True part is", () => {
  assert.deepEqual(pc.whole.filter((t) => cloud.has(t)), []);
  assert.deepEqual(pc.part.filter((t) => !cloud.has(t)), []);
});

test("every browser test runs somewhere", () => {
  assert.deepEqual([...source.keys()].filter((t) => !cloud.has(t) && !pc.whole.includes(t)).sort(), BY_HAND);
});

test("every cloud job that runs browser tests has True off", () => {
  // Split at each job's own line, so a new job cannot forget the switch.
  const jobs = yml.slice(yml.indexOf("\njobs:")).split(/^(?=  [\w-]+:$)/m).filter((j) => /tests\/ui\/\S+\.e2e\.mjs/.test(j));
  assert.ok(jobs.length >= 3, `read ${jobs.length} browser jobs`);
  for (const j of jobs) assert.match(j, /^    env: \{ SSE_TRUE: "off" \}$/m, j.split("\n")[0]);
});
