// A page made by hand (track PP, PP2): the kinds table's row for a page. Every block the app has can be added, filled
// in through the shared editor's own moves and saved; what it saves is a page the reader shows whole; and what the
// reader would leave out stops Save.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addPart, BLOCK_KEYS, blockFaults, draftFaults, packPages, pageKind, pencilOf, setField, typedWords, wordsTyped, type Draft, type MakeKind, type PackDoc, type PageKindHolds } from "../src/index.ts";

const K = pageKind([{ value: "ship-builder", word: "Shipyard" }]);
const yours = (other: Record<string, unknown>) => ({ format: "sse.pack/2", id: "campaign.yours", version: "0.0.1", kind: ["universe"], licence: "CC-BY-4.0", provides: { other } }) as unknown as PackDoc;
const holds = (other: Record<string, unknown> = {}) => K.holds!([yours(other)]) as PageKindHolds;
const must = (k: MakeKind, d: Draft, part: string | null, field: string, value: string | number | undefined): Draft => {
  const r = setField(k, d, part, field, value);
  assert.ok(r.ok, r.ok ? "" : `${field}: ${r.why}`);
  return r.draft;
};
const add = (d: Draft, o: { kind?: string; inside?: string }) => {
  const r = addPart(K, d, o);
  assert.ok(r.ok, r.ok ? "" : r.why);
  return r;
};

test("the table offers every block the app has, and each blank is that block", () => {
  assert.deepEqual(K.parts.kinds.map((k) => k.kind).sort(), Object.keys(BLOCK_KEYS).sort());
  for (const k of K.parts.kinds) assert.equal((k.blank() as { block: string }).block, k.kind);
});

test("typed words: bold and quiet marks become the record's parts and come back as typed", () => {
  assert.equal(typedWords("Plain words, 2 * 3 * 4 and ~5."), "Plain words, 2 * 3 * 4 and ~5.");
  const w = typedWords("A **bold** word and a ~~quiet~~ one.");
  assert.deepEqual(w, ["A ", { b: "bold" }, " word and a ", { mut: "quiet" }, " one."]);
  assert.equal(wordsTyped(w), "A **bold** word and a ~~quiet~~ one.");
});

test("a new page is broken until it has a title and words, and then the reader shows it whole", () => {
  let d = pencilOf(K, { ...K.blank(), id: "page-1" });
  const h = holds();
  assert.deepEqual(draftFaults(K, d, h).map((f) => [f.level, f.words, f.part ?? null]), [["broken", "It needs a title", null], ["broken", "Needs words", d.parts[0]!.id]]);
  d = must(K, d, null, "title", "How we play");
  d = must(K, d, d.parts[0]!.id, "words", "Read **this** first.");
  assert.deepEqual(draftFaults(K, d, h), []);
  assert.deepEqual(d.doc.blocks, [{ block: "words", words: ["Read ", { b: "this" }, " first."] }]);
});

test("every block can be filled in by the editor's own moves; the saved page shows every block", () => {
  const other = {
    postcard_sets: [{ id: "trip", cards: [{ bookmark: { id: "card-1" } }] }],
    walks: [{ schema: "sse.guide/1", id: "first-walk", title: "A first walk", steps: [] }],
    scenarios: [{ id: "mars" }],
    designs: { a: {}, b: {} },
  };
  const h = holds(other);
  assert.ok(h.counts.has("designs"), "the app counts what your pack holds");
  let d = pencilOf(K, { ...K.blank(), id: "page-1", title: "Everything", blocks: [] });
  const put = (kind: string) => {
    const r = add(d, { kind });
    d = r.draft;
    return d.parts.at(-1)!.id;
  };
  let p = put("lead");
  d = must(K, d, p, "words", "What this is.");
  d = must(K, d, p, "picture", "card-1");
  p = put("heading");
  d = must(K, d, p, "words", "A heading");
  p = put("steps");
  d = must(K, d, `${p}/${d.parts.at(-1)!.items[0]}`, "", "Open the **Shipyard**.");
  d = must(K, d, `${p}/${d.parts.at(-1)!.items[0]}`, "opens", "screen:ship-builder");
  d = add(d, { inside: p }).draft;
  d = must(K, d, `${p}/${d.parts.at(-1)!.items[1]}`, "", "Then look round.");
  p = put("figures");
  d = must(K, d, `${p}/${d.parts.at(-1)!.items[0]}`, "count", "designs");
  d = add(d, { inside: p }).draft;
  d = must(K, d, `${p}/${d.parts.at(-1)!.items[1]}`, "value", "193");
  d = must(K, d, `${p}/${d.parts.at(-1)!.items[1]}`, "of", "launches");
  d = must(K, d, `${p}/${d.parts.at(-1)!.items[1]}`, "mark", "announced");
  p = put("table");
  d = must(K, d, p, "#columns", 3);
  d = must(K, d, p, "#rows", 2);
  for (const [i, c] of ["Name", "Kind", "Crew"].entries()) d = must(K, d, p, `columns.${i}`, c);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) d = must(K, d, p, `rows.${r}.${c}`, `r${r}c${c}`);
  p = put("open");
  d = must(K, d, p, "words", "Open the Shipyard");
  d = must(K, d, p, "opens", "screen:ship-builder");
  p = put("link");
  d = must(K, d, p, "words", "The rules");
  d = must(K, d, p, "href", "https://example.org/rules");
  p = put("walk");
  d = must(K, d, p, "walk", "first-walk");
  p = put("scenario");
  d = must(K, d, p, "id", "mars");
  p = put("postcard");
  d = must(K, d, p, "id", "card-1");
  p = put("postcards");
  d = must(K, d, p, "set", "trip");
  p = put("moments");
  d = must(K, d, `${p}/${d.parts.at(-1)!.items[0]}`, "date", "2031-04-02");
  d = must(K, d, `${p}/${d.parts.at(-1)!.items[0]}`, "words", "They landed.");
  p = put("words");
  d = must(K, d, p, "words", "The end.");

  assert.deepEqual(draftFaults(K, d, h), []);
  const blocks = d.doc.blocks as { block: string }[];
  assert.deepEqual(blocks.map((b) => b.block).sort(), Object.keys(BLOCK_KEYS).sort(), "one of each");
  for (const b of blocks) assert.deepEqual(blockFaults(b, h), [], b.block);
  assert.deepEqual(blocks[2], { block: "steps", title: "How to use it", steps: [{ words: ["Open the ", { b: "Shipyard" }, "."], opens: { screen: "ship-builder" } }, "Then look round."] });
  assert.deepEqual(blocks[3], { block: "figures", figures: [{ count: "designs" }, { value: "193", of: "launches", mark: "announced" }] });
  assert.deepEqual(blocks[4], { block: "table", columns: ["Name", "Kind", "Crew"], rows: [["r0c0", "r0c1", "r0c2"], ["r1c0", "r1c1", "r1c2"]] });
  // As the reader has it once saved: nothing left out, and nothing said to be wrong but the two things only a
  // published pack owes.
  const got = packPages(yours({ ...other, pages: [d.doc] }), new Set(["ship-builder"]));
  assert.equal(got.pages[0]!.blocks.length, blocks.length);
  assert.deepEqual(got.faults.filter((f) => !f.need), []);

  // A step that opens nothing again is the plain sentence; a table made narrower loses the column from every row.
  const steps = d.parts[2]!;
  d = must(K, d, `${steps.id}/${steps.items[0]}`, "opens", undefined);
  assert.deepEqual((d.doc.blocks as { steps: unknown[] }[])[2]!.steps[0], ["Open the ", { b: "Shipyard" }, "."]);
  d = must(K, d, d.parts[4]!.id, "#columns", 2);
  assert.deepEqual((d.doc.blocks as unknown[])[4], { block: "table", columns: ["Name", "Kind"], rows: [["r0c0", "r0c1"], ["r1c0", "r1c1"]] });
});

test("what the reader would leave out stops Save, and is said on the part or the item it is on", () => {
  const h = holds();
  const d = pencilOf(K, {
    schema: "sse.page/1",
    id: "page-1",
    title: "Faults",
    blocks: [
      { block: "steps", steps: ["One.", ""] },
      { block: "postcard", id: "gone" },
      { block: "open", words: "Go", opens: { screen: "no-such-screen" } },
      { block: "link", words: "Out", href: "http://example.org" },
      { block: "html", html: "<b>x</b>" },
    ],
  });
  const f = draftFaults(K, d, h);
  assert.ok(f.every((x) => x.level === "broken"));
  assert.deepEqual(
    f.map((x) => [x.words, x.part]),
    [
      ["Step 2 needs words", `${d.parts[0]!.id}/${d.parts[0]!.items[1]}`],
      ["You have no postcard gone", d.parts[1]!.id],
      ["There is no screen called no-such-screen", d.parts[2]!.id],
      ["A link is a plain https address", d.parts[3]!.id],
      ["The app has no block called html; a pack cannot bring its own", d.parts[4]!.id],
    ],
  );
});

test("a ninth page is refused; changing one of the eight is not", () => {
  const pages = Array.from({ length: 8 }, (_, i) => ({ schema: "sse.page/1", id: `page-${i + 1}`, title: `Page ${i + 1}`, blocks: [{ block: "words", words: "x" }] }));
  const h = holds({ pages });
  assert.deepEqual(draftFaults(K, pencilOf(K, pages[3]!, { saved: true }), h), []);
  assert.match(draftFaults(K, pencilOf(K, { ...pages[3]!, id: "page-9" }), h)[0]!.words, /You have 8 pages/);
});
