// Every browser test, one after another (npm run ui:e2e): the list is the folder, so it cannot fall behind CI's as
// the old hand-kept list in package.json did (85 of 107 on 7 Dec 2026). Arguments go to each test (engine names,
// --screens <dir>); `--only a,b` runs just those. Exits 1 naming every file that failed.
import { readdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const oi = args.indexOf("--only");
const only = oi >= 0 ? new Set(args.splice(oi, 2)[1].split(",")) : null;
// With SSE_TRUE=off (as the cloud runs) the tests about True are left out.
const skip = new Set(process.env.SSE_TRUE === "off" ? JSON.parse(readFileSync(new URL("./pc-true.json", import.meta.url), "utf8")).whole : []);
const tests = readdirSync(new URL(".", import.meta.url))
  .filter((f) => f.endsWith(".e2e.mjs"))
  .map((f) => f.slice(0, -".e2e.mjs".length))
  .filter((t) => !skip.has(t) && (!only || only.has(t)))
  .sort();
const failed = [];
for (const t of tests) {
  console.log(`--- ${t}`);
  const r = spawnSync(process.execPath, [`tests/ui/${t}.e2e.mjs`, ...args], { stdio: "inherit" });
  if (r.status !== 0) failed.push(t);
}
console.log(failed.length ? `failed (${failed.length} of ${tests.length}): ${failed.join(" ")}` : `all ${tests.length} browser tests passed`);
process.exit(failed.length ? 1 : 0);
