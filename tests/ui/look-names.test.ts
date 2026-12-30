// Every token a screen asks for is one the looks define. Four warning colours nobody had defined (`--sse-warn`,
// `--sse-danger`, `--sse-caution`, `--sse-alert`) were asked for in 38 places, so warnings fell back to the plain accent and nothing said so (30 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { TOKENS } from "../../packages/skins/chart-room/src/index.ts";

const root = new URL("../../", import.meta.url);

test("no screen asks for a warning colour by a name no look defines", () => {
  const known = new Set(TOKENS.map((t) => t.name));
  for (const n of ["alert", "target"]) assert.ok(known.has(n), n);
  const files = execSync("git ls-files packages", { cwd: root, encoding: "utf8" }).split("\n").filter((f) => /\.(svelte|ts|css)$/.test(f) && !/\/test\//.test(f));
  assert.ok(files.length > 500, "the whole tree is read");
  const wrong: string[] = [];
  for (const f of files) {
    let body: string;
    try {
      body = readFileSync(new URL(f, root), "utf8");
    } catch {
      continue; // removed, not yet committed
    }
    for (const m of body.matchAll(/var\(--sse-(warn(?:ing)?|danger|caution|alarm|error|bad|alert|target)\b/g)) if (!known.has(m[1]!)) wrong.push(`${f}: --sse-${m[1]}`);
  }
  assert.deepEqual(wrong, []);
});
