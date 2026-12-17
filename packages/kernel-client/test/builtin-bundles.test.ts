// KS1: the start-up built-in files travel as a few bundles (scripts/build-builtin.mjs), and the kernel client reads
// every file back byte for byte from them, each bundle fetched once.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { readBuiltin } from "../src/builtin.ts";

const root = join(import.meta.dirname, "..", "..", "..");
const listed = (file: string) =>
  readFileSync(join(root, "crates/sse-builtin", file), "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));

test("every start-up file reads back from four bundles; on-demand files keep their own", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sse-builtin-"));
  try {
    execFileSync(process.execPath, [join(root, "scripts/build-builtin.mjs"), dir]);
    const bundles = readdirSync(join(dir, "builtin/files")).filter((f) => /-(physics|sol|reference|rest)\.json$/.test(f));
    assert.equal(bundles.length, 4);
    const b = await readBuiltin(pathToFileURL(join(dir, "sse_wasm.js")).href);
    const paths = listed("files.txt");
    assert.equal(b.texts.size, paths.length);
    for (const p of paths) assert.equal(b.texts.get(p), readFileSync(join(root, p), "utf8"), p);
    assert.equal(b.onDemand.size, listed("on-demand.txt").length);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
