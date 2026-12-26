import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { addressSlug, isAuthored, isWithin, keyOf, kindOf, lastOf, parentAddress, readAddress, rootOf, systemOf } from "../src/index.ts";

interface Vectors {
  good: { text: string; segments: [string, string][]; authored: boolean; parent: string | null; system: string | null }[];
  bad: string[];
  slugs: [string, string][];
}
const v = JSON.parse(readFileSync(new URL("../../../tests/contract/addresses.json", import.meta.url), "utf8")) as Vectors;

test("an address reads as the kernel reads it", () => {
  for (const g of v.good) {
    assert.deepEqual(readAddress(g.text)?.map((s) => [s.kind, s.key]), g.segments, g.text);
    const [kind, key] = g.segments.at(-1)!;
    assert.equal(kindOf(g.text), kind);
    assert.equal(keyOf(g.text), key);
    assert.equal(lastOf(g.text), `${kind}:${key}`);
    assert.equal(isAuthored(g.text), g.authored);
    assert.equal(parentAddress(g.text), g.parent ?? "");
    assert.equal(systemOf(g.text), g.system);
    assert.equal(rootOf(g.text), `u:${g.segments[0]![1]}`);
  }
  for (const b of v.bad) assert.equal(readAddress(b), null, `${JSON.stringify(b)} was read`);
});

test("a key made from a text is the kernel's", () => {
  for (const [text, slug] of v.slugs) assert.equal(addressSlug(text), slug, text);
});

test("within is by whole segments", () => {
  assert.ok(isWithin("u:a/sys:1/body:3", "u:a/sys:1"));
  assert.ok(isWithin("u:a/sys:1", "u:a/sys:1"));
  assert.ok(!isWithin("u:a/sys:12", "u:a/sys:1"));
});
