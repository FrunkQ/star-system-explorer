// The one safe path for untrusted text (safe-text.ts): packs, saves, rooms and typed names are shown as words and
// only ever linked over http(s). Each test here fails on the code before the fix.
import { test } from "node:test";
import assert from "node:assert/strict";
import { escapeHtml, safeHref, wordsText } from "../src/safe-text.ts";
import { sourceLink } from "../src/packs-edit.ts";
import { inMemory } from "../src/inmemory.ts";
import { itemFromReference, type ReferenceObject } from "../src/compare.ts";
import { atlasHtml } from "../src/atlas/text.ts";
import type { AtlasPage } from "../src/atlas/page.ts";

const MARKUP = `<img src=x onerror="globalThis.hit=1">`;
const BAD_LINKS = ["javascript:alert(1)", " JavaScript:alert(1)", "data:text/html,<b>x</b>", "vbscript:x", "file:///etc/passwd", "not a link", ""];

test("safeHref keeps http(s) and refuses every other scheme", () => {
  assert.equal(safeHref("https://example.org/a b"), "https://example.org/a%20b");
  assert.equal(safeHref("http://example.org/"), "http://example.org/");
  for (const u of BAD_LINKS) assert.equal(safeHref(u), null, u);
  assert.equal(safeHref(undefined), null);
});

test("escapeHtml leaves no markup and no way out of a quoted attribute", () => {
  const e = escapeHtml(`${MARKUP}'"&`);
  assert.ok(!/[<>"']/.test(e), e);
  assert.equal(e, "&lt;img src=x onerror=&quot;globalThis.hit=1&quot;&gt;&#39;&quot;&amp;");
});

test("Words keeps its words as words", () => {
  assert.equal(wordsText(["Placing ", { b: MARKUP }, " · ", { mut: "root" }]), `Placing ${MARKUP} · root`);
});

test("a pack's source link is only ever http(s)", () => {
  for (const url of BAD_LINKS) assert.equal(sourceLink({ url }), null, url);
  assert.equal(sourceLink({ url: "https://example.org/paper" }), "https://example.org/paper");
  assert.equal(sourceLink({ doi: "10.1000/xyz" }), "https://doi.org/10.1000/xyz");
});

test("an In memory pack's source links are only ever http(s)", () => {
  const doc = { losses: [{ id: "a", at_s: 0, during: "ground_work", names: [{ name: "A. Person" }], sources: [{ text: "bad", url: "javascript:alert(1)" }, { text: "good", url: "https://example.org/" }] }] };
  const srcs = inMemory(doc, null).parts.flatMap((p) => p.losses).flatMap((l) => l.sources);
  assert.deepEqual(srcs, [{ text: "bad" }, { text: "good", url: "https://example.org/" }]);
});

test("a reference pack's link is dropped unless it is http(s)", () => {
  const o = { id: "x", group: "g", label: "X", type: "t", kind: "planet", tags: [], radius_km: 1 } as ReferenceObject;
  assert.equal(itemFromReference({ ...o, ref: { cite: "c", url: "javascript:alert(1)" } } as ReferenceObject).ref, undefined);
  assert.deepEqual(itemFromReference({ ...o, ref: { cite: "c", url: "https://example.org/" } } as ReferenceObject).ref, { cite: "c", url: "https://example.org/" });
});

test("the Atlas's saved page shows names as text, logos cannot leave their quotes", () => {
  const page = {
    address: "a",
    title: MARKUP,
    number: 1,
    blocks: [
      { type: "title", text: MARKUP, subtitle: "s" },
      { type: "letterhead", name: MARKUP, logo: `x') ; background:url('https://example.org/`, logoMono: true, lines: [] },
    ],
  } as unknown as AtlasPage;
  const html = atlasHtml([page], { title: MARKUP });
  assert.ok(!html.includes("<img src=x"), "a name became markup");
  assert.ok(html.includes("&lt;img src=x onerror="));
  assert.ok(!html.includes("x') ;"), "a logo address left its quotes");
});
