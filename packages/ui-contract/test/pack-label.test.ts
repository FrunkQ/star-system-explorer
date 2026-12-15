// SP1 and SP3: the app reads a pack's kinds and its `about` exactly as the kernel does (crates/sse-pack label_tests.rs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { aboutOf, contentsKeys, isNeutralKey, labelFrom, labelOf, whatOfKey } from "../src/pack-label.ts";
import { packSummary } from "../src/packs-edit.ts";

const root = new URL("../../../", import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(new URL(p, root), "utf8"));

test("the shared cases hold in the app as in the kernel", () => {
  const { cases } = json("crates/sse-pack/pack-kind-cases.json");
  assert.ok(cases.length >= 9);
  for (const c of cases) {
    const l = labelFrom(c.written, c.keys, c.shelf);
    assert.deepEqual(l.kinds, c.kinds, `${c.name}: kinds`);
    assert.deepEqual(l.added, c.added, `${c.name}: added`);
    assert.deepEqual(l.what, c.what, `${c.name}: what`);
    assert.deepEqual(l.shelves, c.shelves, `${c.name}: shelves`);
  }
});

const shipped = ["packs", "store-packs"].flatMap((d) =>
  readdirSync(new URL(d, root)).sort().filter((n) => existsSync(new URL(`${d}/${n}/pack.json`, root))).map((n) => [n, json(`${d}/${n}/pack.json`)] as const),
);
const get = (n: string) => shipped.find(([x]) => x === n)![1];

test("every key a shipped pack carries is named in the table", () => {
  const missing = shipped.flatMap(([n, p]) => contentsKeys(p).filter((k) => !whatOfKey(k) && !isNeutralKey(k)).map((k) => `${n}: ${k}`));
  assert.deepEqual(missing, []);
});

test("shipped packs read their titles, credits and notices", () => {
  const sol = aboutOf(get("sol-today"));
  assert.equal(sol.title, "History of spaceflight");
  assert.ok(sol.summary!.startsWith("Real spaceflight from 1957"));
  assert.ok(sol.credits.length > 0);
  const t = aboutOf(get("traveller"));
  assert.ok(t.summary!.startsWith("The Traveller pack"));
  assert.ok(t.notice!.text.includes("Mongoose"));
  assert.ok(t.credits.some((c) => c.url));
});

test("the Traveller pack is also physics, Sol today is not, and the card says so", () => {
  const t = labelOf(get("traveller"));
  assert.ok(t.kinds.includes("physics") && t.added.includes("physics") && t.physics_from.includes("gas_mixes"));
  const s = labelOf(get("sol-today"));
  assert.ok(!s.kinds.includes("physics"));
  const card = packSummary(get("traveller"));
  assert.ok(card.lines.includes("Changes physics. Everything it touches is marked."));
  assert.equal(packSummary(get("sol-today")).title, "History of spaceflight");
});

test("a new top-level about block wins over the old spelling, field by field", () => {
  const p = {
    format: "sse.pack/2", id: "acme.yards", version: "1.0.0", kind: ["universe"], kernel_range: "^0.1", licence: "CC-BY-4.0",
    about: { title: "Acme yards", maker: { name: "Acme", handle: "acme" }, changes: "1.0.0: first" },
    provides: { other: { about: { label: "Old name", text: "Ships." }, ships: [] } },
  };
  const a = aboutOf(p);
  assert.equal(a.title, "Acme yards");
  assert.equal(a.summary, "Ships.");
  assert.equal(a.maker!.handle, "acme");
  assert.equal(a.changes, "1.0.0: first");
});
