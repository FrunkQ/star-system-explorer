// Which browser tests a change can affect, from what each one used when last recorded (`used-map.mjs`).
//   git diff --name-only --no-renames BASE...HEAD | node tests/ui/pick.mjs used-map.json
// TRIAL ONLY (Alex, 30 Dec 2026, "Yes, both steps"): it prints what it would have run and nothing is skipped. It is
// switched on only after at least three days in which it would have missed no real failure.
// Unsure means every test: the engine, packs, styles, a file the recording never saw, a helper the tests share.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Run on every change: opening the app, the main walk, the run-through, saves, and what players are sent. */
export const CORE = ["shell", "start", "walk", "run-through", "saves", "campaign-file", "players", "placed-secret"];

/**
 * `tests`: every browser test there is. `map`: { files, tests } from used-map.mjs. `read(path)`: a file's text now, or "" when
 * it is gone. `importers(path)`: the source files that import it. Returns { all: why } or { tests }.
 */
export function pick(files, { tests, map, read, importers }) {
  const place = new Map(map.files.map((f, i) => [f, i]));
  const run = new Set(CORE.filter((t) => tests.includes(t)));
  for (const t of tests) if (!map.tests[t]) run.add(t); // never recorded, or failed when it was
  const using = (file) => Object.entries(map.tests).filter(([, used]) => used.includes(place.get(file))).map(([t]) => t);
  for (const file of files) {
    if (/^(docs|handover)\/|\.md$/.test(file) || /^packages\/.*\/test\/|^tests\/ui\/[^/]+\.test\.ts$/.test(file)) continue; // unit tests always run
    const own = /^tests\/ui\/([^/]+)\.e2e\.mjs$/.exec(file)?.[1];
    if (own) {
      if (tests.includes(own)) run.add(own);
      continue;
    }
    if (/^scripts\/(trailer|pc)\//.test(file)) continue;
    // A file that only passes on what others export does nothing by itself; whoever defines or uses the thing is changed too.
    const text = read(file).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
    if (file.endsWith(".ts") && text.trim() && !text.replace(/export (type )?(\*( as \w+)?|\{[^}]*\}) from "[^"]*";/g, "").trim()) continue;
    if (!place.has(file)) return { all: file };
    using(file).forEach((t) => run.add(t));
    // A table or number a file exports is read without calling anything in it, so whoever imports the file counts too.
    if (/^export (const|let) \w+[^=\n]*= *(?!\(|async\b|function\b|<|\w+ *=>)/m.test(text)) {
      for (const by of importers(file)) {
        if (!place.has(by)) return { all: `${by}, which imports ${file}` };
        using(by).forEach((t) => run.add(t));
      }
    }
  }
  return { tests: tests.filter((t) => run.has(t)) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(import.meta.dirname, "../..");
  const map = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const whole = new Set(JSON.parse(readFileSync(join(import.meta.dirname, "pc-true.json"), "utf8")).whole);
  const tests = readdirSync(import.meta.dirname).filter((f) => f.endsWith(".e2e.mjs")).map((f) => f.slice(0, -8)).filter((t) => !whole.has(t)).sort();
  const read = (f) => (existsSync(join(root, f)) ? readFileSync(join(root, f), "utf8") : "");
  const importers = (file) => {
    const stem = basename(file).replace(/\.(ts|js|svelte)$/, "");
    const says = new RegExp(`(from|import)\\s*\\(?\\s*["'][^"'\\n]*/${stem.replace(/[.$]/g, "\\$&")}(\\.(ts|js|svelte))?["']`);
    return map.files.filter((f) => f !== file && says.test(read(f)));
  };
  const files = readFileSync(0, "utf8").split("\n").filter(Boolean);
  const got = pick(files, { tests, map, read, importers });
  const some = got.tests ?? tests;
  console.log(`PICK ${JSON.stringify({ of: tests.length, run: some.length, all: got.all ?? null, recorded: map.commit.slice(0, 9), tests: got.all ? "every one" : some })}`);
}
