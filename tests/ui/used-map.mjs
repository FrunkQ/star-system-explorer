// One list out of what `used.mjs` wrote: node tests/ui/used-map.mjs <dir with the tests' files> <built site> <out.json>
// The site must be the one the tests ran on, built with SSE_SOURCEMAP=1, and in the folder it was built in, since its
// source maps name the sources from there (31 Dec 2026: from another folder it listed no test, and passed). Out:
// { commit, files, tests }, where `files` is every source file with a function in the built site and `tests` gives each
// test that passed the places of its files there.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, relative, resolve } from "node:path";
import { LEAST_UPPER_BOUND, TraceMap, eachMapping, originalPositionFor } from "@jridgewell/trace-mapping";

const [from, dist, out] = process.argv.slice(2);
const root = resolve(import.meta.dirname, "../..");
/** @type {Map<string, { source: (start: number, end: number) => string | null }>} */
const built = new Map();
const files = new Set();
const ours = (dir, source) => {
  const path = source && relative(root, resolve(dir, source)).replaceAll("\\", "/");
  return path?.startsWith("packages/") ? path : null;
};
for (const name of readdirSync(join(dist, "assets")).filter((f) => f.endsWith(".js.map"))) {
  const dir = join(dist, "assets");
  const map = new TraceMap(readFileSync(join(dir, name), "utf8"));
  const text = readFileSync(join(dir, name.slice(0, -4)), "utf8");
  const lines = [0];
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) lines.push(i + 1);
  eachMapping(map, (m) => void (ours(dir, m.source) && files.add(ours(dir, m.source))));
  built.set(`assets/${name.slice(0, -4)}`, {
    // The first mapped place inside the function: its own start may have none, and the one before belongs to a neighbour.
    source(start, end) {
      let lo = 0;
      for (let hi = lines.length - 1; lo < hi; ) {
        const mid = (lo + hi + 1) >> 1;
        if (lines[mid] <= start) lo = mid;
        else hi = mid - 1;
      }
      const at = originalPositionFor(map, { line: lo + 1, column: start - lines[lo], bias: LEAST_UPPER_BOUND });
      return at.source === null || start > end ? null : ours(dir, at.source);
    },
  });
}
const list = [...files].sort();
const place = new Map(list.map((f, i) => [f, i]));
const tests = {};
for (const name of readdirSync(from).filter((f) => f.endsWith(".json"))) {
  const { test, passed, ran } = JSON.parse(readFileSync(join(from, name), "utf8"));
  const used = new Set();
  for (const [file, at] of Object.entries(ran)) for (const [start, end] of at) used.add(place.get(built.get(file)?.source(start, end)));
  used.delete(undefined);
  // A test that failed stopped part way, and one with no page of the app says nothing: neither is listed, so both always run.
  if (passed && used.size) tests[test] = [...used].sort((a, b) => a - b);
}
const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
writeFileSync(out, JSON.stringify({ commit, files: list, tests }));
console.log(`${Object.keys(tests).length} tests, ${list.length} source files`);
if (!Object.keys(tests).length) {
  console.error("no test could be matched to a source file: is the site in the folder it was built in?");
  process.exit(1);
}
