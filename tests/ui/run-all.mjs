// Every browser test (npm run ui:e2e): the list is the folder, so it cannot fall behind CI's as
// the old hand-kept list in package.json did (85 of 107 on 7 Dec 2026). Arguments go to each test (engine names,
// --screens <dir>); `--only a,b` runs just those, `--lanes n` that many at once, `--share 2/5`
// every fifth from the second. Exits 1 naming every file that failed.
import { closeSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { availableParallelism, tmpdir, totalmem } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { lanesFor, watchFree } from "./lanes.mjs";

const args = process.argv.slice(2);
const take = (flag) => (args.includes(flag) ? args.splice(args.indexOf(flag), 2)[1] : undefined);
const list = take("--only");
const only = list === undefined ? null : new Set(list.split(","));
const [share, shares] = (take("--share") ?? "1/1").split("/").map(Number);
const asked = Math.floor(Number(take("--lanes"))); // as many as that, whatever the machine
const lanes = asked > 0 ? asked : lanesFor(availableParallelism(), totalmem() / 2 ** 30);
// With SSE_TRUE=off (as the cloud runs) the tests about True are left out.
const skip = new Set(process.env.SSE_TRUE === "off" ? JSON.parse(readFileSync(new URL("./pc-true.json", import.meta.url), "utf8")).whole : []);
const tests = readdirSync(new URL(".", import.meta.url))
  .filter((f) => f.endsWith(".e2e.mjs"))
  .map((f) => f.slice(0, -".e2e.mjs".length))
  .filter((t) => !skip.has(t) && (!only || only.has(t)))
  .sort()
  .filter((_, i) => i % shares === share - 1);
// Side by side as far as the machine has room (lanes.mjs), so a small one takes them one at a time.
// What a test says goes to a file and is shown whole when it ends: a pipe would wait for a server a failed test left.
const said = mkdtempSync(join(tmpdir(), "sse-e2e-"));
const queue = [...tests];
const failed = [];
const free = watchFree();
let running = 0;
await Promise.all(Array.from({ length: lanes }, async () => {
  for (let t; ; ) {
    while (!(asked > 0) && running && queue.length && !free.room()) await wait(1000);
    if (!(t = queue.shift())) break;
    running++;
    const out = openSync(join(said, t), "w");
    const [code] = await once(spawn(process.execPath, [`tests/ui/${t}.e2e.mjs`, ...args], { stdio: ["ignore", out, out] }), "exit");
    running--;
    closeSync(out);
    process.stdout.write(`--- ${t}\n${readFileSync(join(said, t), "utf8")}`);
    if (code !== 0) failed.push(t);
  }
}));
rmSync(said, { recursive: true });
failed.sort();
console.log(failed.length ? `failed (${failed.length} of ${tests.length}): ${failed.join(" ")}` : `all ${tests.length} browser tests passed`);
process.exit(failed.length ? 1 : 0);
