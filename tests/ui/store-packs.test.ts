// SP9: every store pack folder makes one file the store would list, with nothing named and missing. The same rules
// `node scripts/pack.mjs check` runs (packages/ui-contract/src/pack-check.ts); that script also resolves each pack
// with the kernel and prints both fingerprints.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { checkIntroduction } from "../../packages/ui-contract/src/pack-intro.ts";
import { checkPack, listingOf, packFile } from "../../packages/ui-contract/src/pack-check.ts";

const root = new URL("../../", import.meta.url).pathname;

function folderFile(folder: string) {
  const readJson = (p: string) => {
    try {
      return JSON.parse(readFileSync(join(folder, p), "utf8"));
    } catch {
      return null;
    }
  };
  const walk = (dir: string): string[] =>
    readdirSync(join(folder, dir)).flatMap((n) => {
      const full = join(folder, dir, n);
      return statSync(full).isDirectory() ? walk(relative(folder, full)) : n.endsWith(".json") ? [relative(folder, full).split(sep).join("/")] : [];
    });
  return packFile(readFileSync(join(folder, "pack.json"), "utf8"), readJson, (d) => {
    try {
      return walk(d.replace(/\/$/, ""));
    } catch {
      return [];
    }
  });
}

const folders = readdirSync(join(root, "store-packs")).filter((n) => existsSync(join(root, "store-packs", n, "pack.json"))).sort();

test("every store pack folder makes a file the store would list", () => {
  assert.ok(folders.length >= 3);
  for (const n of folders) {
    const f = folderFile(join(root, "store-packs", n));
    assert.deepEqual(f.problems, [], n);
    assert.deepEqual(checkPack(f.pack).problems, [], n);
    const l = listingOf(f.pack, f.text);
    assert.ok(l.title && l.title !== l.id, `${n} has a title`);
    assert.ok(l.shelves.length && l.label.lines.length, `${n} says what it touches`);
    assert.ok(l.bytes > 0);
  }
});

test("every store pack's introduction is one the front page shows: a bad one is left out without a word", () => {
  const intros = folders.flatMap((n) => {
    const i = JSON.parse(readFileSync(join(root, "store-packs", n, "pack.json"), "utf8")).provides?.other?.introduction;
    return i === undefined ? [] : [{ n, i }];
  });
  assert.ok(intros.length >= 2, "some packs introduce themselves");
  assert.deepEqual(intros.flatMap(({ n, i }) => checkIntroduction(i).map((w) => `${n}: ${w}`)), []);
});

test("a folder with a missing file fails, and says which", () => {
  const d = mkdtempSync(join(tmpdir(), "sp9-"));
  try {
    mkdirSync(join(d, "data"));
    const pack = {
      format: "sse.pack/2", id: "acme.yards", version: "1.0.0", kind: ["universe"], kernel_range: "^0.1", licence: "CC-BY-4.0",
      about: { title: "Acme yards" },
      provides: { other: { files: { crews: "crews.json", craft: "data/" } } },
    };
    writeFileSync(join(d, "pack.json"), JSON.stringify(pack));
    writeFileSync(join(d, "data", "a.json"), "[]");
    const f = folderFile(d);
    assert.deepEqual(f.problems, ["crews.json: missing, or not JSON"]);
    writeFileSync(join(d, "crews.json"), "[]");
    assert.deepEqual(folderFile(d).problems, []);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});

test("a pack the store would refuse is refused here in words", () => {
  const c = checkPack({ format: "sse.pack/2", id: "Acme", version: "1", kind: [], kernel_range: "", licence: "" });
  // Format, id, version, kind and licence; kernel_range is an optional label since sse.pack/2.
  assert.equal(c.problems.length, 4);
  assert.ok(c.problems.some((p) => p.includes("not a pack id")));
});
