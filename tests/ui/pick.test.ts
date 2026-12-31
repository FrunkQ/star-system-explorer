// The rule that picks browser tests by what a change touches (pick.mjs; trial only until it has missed nothing).
import { test } from "node:test";
import assert from "node:assert/strict";
import { pick } from "./pick.mjs";

const map = {
  files: ["packages/shell/src/App.svelte", "packages/views/a/A.svelte", "packages/views/b/B.svelte", "packages/views/b/table.ts"],
  tests: { walk: [0], a: [0, 1], b: [0, 2], other: [0] },
};
const tests = ["a", "b", "new", "other", "walk"];
const texts: Record<string, string> = { "packages/views/b/table.ts": "export const ROWS = [1, 2];\n", "packages/views/b/index.ts": "// all of it\nexport * from \"./table.ts\";\nexport { a, b } from \"./b.ts\";\n", "packages/views/a/A.svelte": "export const f = (x) => x;\n" };
const say = (...files: string[]) => pick(files, { tests, map, read: (f: string) => texts[f] ?? "", importers: (f: string) => (f.endsWith("table.ts") ? ["packages/views/b/B.svelte"] : []) });

test("a file runs the tests that used it, the core, and any test never recorded", () => {
  assert.deepEqual(say("packages/views/a/A.svelte"), { tests: ["a", "new", "walk"] });
  assert.deepEqual(say("packages/shell/src/App.svelte"), { tests });
});
test("a file of numbers runs the tests of whoever imports it", () => {
  assert.deepEqual(say("packages/views/b/table.ts"), { tests: ["b", "new", "walk"] });
});
test("a file that only passes others' exports on adds nothing, unless it does something of its own", () => {
  assert.deepEqual(say("packages/views/b/index.ts"), { tests: ["new", "walk"] });
  texts["packages/views/b/index.ts"] += "start();\n";
  assert.deepEqual(say("packages/views/b/index.ts"), { all: "packages/views/b/index.ts" });
});
test("a changed test runs itself; documents and unit tests add nothing", () => {
  assert.deepEqual(say("tests/ui/other.e2e.mjs"), { tests: ["new", "other", "walk"] });
  assert.deepEqual(say("docs/x.md", "packages/renderer/test/x.test.ts", "tests/ui/pick.test.ts"), { tests: ["new", "walk"] });
});
test("anything else runs every test", () => {
  for (const f of ["crates/sse-nav/src/lib.rs", "packs/base-sol/pack.json", "store-packs/x/pack.json", "packages/shell/src/app.css", "packages/views/b/new.ts", "tests/ui/harness.mjs", "tests/ui/nav.mjs", "package-lock.json", "scripts/build-shell.sh", ".github/workflows/ci.yml"])
    assert.deepEqual(say("packages/views/a/A.svelte", f), { all: f });
});
