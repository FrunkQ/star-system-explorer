// Packs kept on this device and the app's list of files (OF1): what is suggested, what comes with a pick, what is newest.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { newestOf, readItem, readShelves, suggested, withNeeds, type ShelfItem } from "../../packages/shell/src/device/shelf.ts";

const item = (id: string, version: string, licence = "CC-BY-4.0", requires: ShelfItem["requires"] = []): ShelfItem => ({ slug: `${id}-${version}`, id, version, title: id, summary: "", maker: "Acme", licence, sha256: "a".repeat(64), bytes: 10, requires, metaUrl: `https://explorers.starsystemx.com/api/v4/${id}-${version}` });

test("only our own packs and openly licensed ones are suggested", () => {
  assert.ok(suggested(item("sse.sol-today", "1.0.0", "anything")));
  for (const l of ["CC-BY-4.0", "CC-BY-SA-4.0", "CC-BY-NC-4.0", "CC0-1.0", "MIT", "CC-BY-4.0 AND CC0-1.0"]) assert.ok(suggested(item("acme.a", "1.0.0", l)), l);
  for (const l of ["", "Fan work. Names belong to their owners.", "CC-BY-4.0, except the pictures", "CC-BY-ND-4.0", "CC-BY-4.0 AND all rights reserved"]) assert.ok(!suggested(item("fan.a", "1.0.0", l)), l);
  assert.ok(!suggested({ id: "fan.a", licence: null }));
});

test("a pick brings what it needs, needs first, and says what nobody lists", () => {
  const shelf = [item("a.hull", "1.0.0", "MIT", [{ id: "a.parts", range: "^1" }, { id: "sse.base-sol", range: "^0.1" }]), item("a.parts", "1.3.0", "MIT", [{ id: "a.hull", range: "*" }]), item("a.old", "1.0.0", "MIT", [{ id: "a.parts", range: "^2" }])];
  assert.deepEqual(withNeeds(["a.hull"], shelf).items.map((i) => i.id), ["a.parts", "a.hull"]);
  assert.deepEqual(withNeeds(["a.hull"], shelf).missing, []);
  assert.deepEqual(withNeeds(["a.old"], shelf).missing, ["a.parts ^2"]);
});

test("the newest version of each pack, and nothing that is not a pack", async () => {
  assert.deepEqual(newestOf([item("b", "1.9.0"), item("b", "1.10.0"), item("a", "1.0.0")]).map((i) => i.slug), ["a-1.0.0", "b-1.10.0"]);
  assert.equal(readItem({ slug: "x", title: "no file" }), null);
  const r = await readShelves((async () => new Response(JSON.stringify({ items: [{}, { slug: "a-1", pack_id: "a", pack_version: "1.0.0", sha256: "f", metaUrl: "m", licence: " ", creator: { name: "Ann" } }] }))) as typeof fetch);
  assert.ok(r.ok && r.items.length === 1 && r.items[0]!.licence === null && r.items[0]!.maker === "Ann");
  const gone = await readShelves((async () => Promise.reject(new Error("no"))) as typeof fetch);
  assert.ok(!gone.ok && /could not be reached/.test(gone.why));
});

test("the list names every file of a build by its hash, and the worker changes with it", () => {
  const dir = mkdtempSync(join(tmpdir(), "sse-list-"));
  try {
    for (const d of ["assets", "harness"]) mkdirSync(join(dir, d));
    for (const f of ["index.html", "assets/a.js", "harness/index.html", "_headers", "build.json", "assets/a.js.map"]) writeFileSync(join(dir, f), `this is ${f}`);
    const make = () => (execFileSync(process.execPath, ["scripts/build-offline.mjs", dir], { stdio: "pipe" }), [readFileSync(join(dir, "offline.json")), readFileSync(join(dir, "sw.js"), "utf8")] as const);
    const [list, worker] = make();
    const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
    const files = JSON.parse(String(list)).files as { path: string; sha256: string }[];
    assert.deepEqual(files.map((f) => [f.path, f.sha256]), ["assets/a.js", "index.html"].map((p) => [p, sha(`this is ${p}`)]));
    assert.ok(worker.includes(`const LIST = "${sha(list)}"`));
    assert.equal(make()[1], worker, "the same build, the same worker: nobody is offered what they have");
    writeFileSync(join(dir, "assets/a.js"), "changed");
    assert.notEqual(make()[1], worker);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
