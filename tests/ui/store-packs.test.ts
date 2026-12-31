// SP9: every store pack folder makes one file the store would list, with nothing named and missing. The same rules
// `node scripts/pack.mjs check` runs (packages/ui-contract/src/pack-check.ts); that script also resolves each pack
// with the kernel and prints both fingerprints.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { checkPack, listingOf, packFile } from "../../packages/ui-contract/src/pack-check.ts";
import { checkIntroduction } from "../../packages/ui-contract/src/pack-intro.ts";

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

// Alex, 28 Dec 2026: "Make sure all new packs have something in. Even just an intro and a how to use", and "existing
// ones". A store pack says what it is and gives at least one line on how it is used, in words the front page shows:
// an introduction that does not pass `checkIntroduction` is left out there without a word.
export function introductionOwed(pack: unknown): string[] {
  const i = (pack as { provides?: { other?: { introduction?: { how?: unknown } } } } | null)?.provides?.other?.introduction;
  if (i === undefined) return ["it does not introduce itself (provides.other.introduction: what it is, and how it is used)"];
  const out = checkIntroduction(i);
  if (!Array.isArray(i.how) || !i.how.length) out.push("an introduction has at least one line on how the pack is used (how)");
  return out;
}

test("every store pack introduces itself: what it is, and how it is used", () => {
  const owed = folders.flatMap((n) => introductionOwed(JSON.parse(readFileSync(join(root, "store-packs", n, "pack.json"), "utf8"))).map((w) => `${n}: ${w}`));
  assert.deepEqual(owed, []);
  // The check itself: a pack with nothing, with no how, and with too many lines each fail.
  assert.equal(introductionOwed({ provides: { other: {} } }).length, 1);
  assert.equal(introductionOwed({ provides: { other: { introduction: { what: "A fleet." } } } }).length, 1);
  assert.equal(introductionOwed({ provides: { other: { introduction: { what: "A fleet.", how: [] } } } }).length, 1);
  assert.equal(introductionOwed({ provides: { other: { introduction: { what: "A fleet.", how: Array(7).fill("Open it.") } } } }).length, 1);
  assert.deepEqual(introductionOwed({ provides: { other: { introduction: { what: "A fleet.", how: ["Open it."] } } } }), []);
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

// A store pack is read by strangers: its listing, its pages and the file itself. Notes meant for us (who ruled what
// and when, a track or package, a path in our own folders, a message id) stay in the build scripts and the package
// logs. Found on the store on 30 Dec 2026 in the Space quotes pack's description.
const OURS_ONLY: [RegExp, string][] = [
  [/cmsg_/, "a message id"],
  [/\(Alex\b|\bAlex's\b|\bAlex,? \d{1,2} [A-Z][a-z]{2}\b|\b(?:by|to) Alex\b|\bAlex (?:ruled|said|chose)\b/, "who ruled it"],
  [/\b[Tt]rack [A-Z]{2,3}\d{0,2}\b|\b[Pp]ackage [A-Z]{2,3}\d|\b[A-Z]{2,3}\d{1,2}[a-z]?: /, "a track or package"],
  [/handover\/|\bsse4\/|\btests\/fixtures\//, "a path in our own folders"],
  [/\bruling \d|\bdesign, question \d|\bfudge: /, "a design reference"],
  [/\bthe \w+ thread\b|\bcoordinator\b|\btest log\b/, "how the work was done"]
];

function wordsOf(v: unknown, at: string, out: [string, string][]) {
  if (typeof v === "string") out.push([at, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => wordsOf(x, `${at}[${i}]`, out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) wordsOf(x, `${at}.${k}`, out);
}

function jsonFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const full = join(dir, n);
    return statSync(full).isDirectory() ? jsonFiles(full) : n.endsWith(".json") ? [full] : [];
  });
}

test("no store pack carries a note meant only for us", () => {
  const found: string[] = [];
  for (const n of folders) {
    for (const file of jsonFiles(join(root, "store-packs", n))) {
      const words: [string, string][] = [];
      wordsOf(JSON.parse(readFileSync(file, "utf8")), "", words);
      for (const [at, text] of words)
        for (const [re, what] of OURS_ONLY) {
          const m = re.exec(text);
          if (m) found.push(`${relative(root, file)} ${at}: ${what}, "${text.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30)}"`);
        }
    }
  }
  assert.deepEqual(found, []);
});
