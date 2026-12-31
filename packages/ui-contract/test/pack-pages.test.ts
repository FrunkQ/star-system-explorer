import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { PAGE_LIMITS, blockFaults, checkPages, httpsHost, introAsPage, pageHolds, packPages, plainPage, type PackHolds } from "../src/index.ts";

const guide = { schema: "sse.guide/1", id: "see-it", title: "See it", steps: [{ caption: "Look." }] };
const pack = {
  id: "fan.test",
  provides: {
    other: {
      about: { label: "Test pack" },
      designs: { a: {}, b: {}, c: {} },
      scenarios: [{ schema: "sse.scenario/1", id: "first-twelve" }],
      walks: [guide],
      postcard_sets: [{ id: "fan.test.cards", cards: [{ bookmark: { id: "launch" } }, { bookmark: { id: "secret", gm_only: true } }] }],
    },
  },
};
const holds: PackHolds = pageHolds(pack, new Set(["shipyard", "postcards"]));
const page = (blocks: unknown[], id = "intro") => ({ schema: "sse.page/1", id, title: "Test pack", blocks });
const good = [{ block: "lead", words: "What it is." }, { block: "steps", steps: ["Do this."] }];
const words = (pages: unknown) => checkPages(pages, holds).map((f) => `${f.at}: ${f.words}`);

test("what a pack holds: its told postcards, sets, walks, scenarios and counts; never a GM-only card", () => {
  assert.deepEqual([...holds.postcards], ["launch"]);
  assert.deepEqual([...holds.sets], ["fan.test.cards"]);
  assert.deepEqual([...holds.walks.keys()], ["see-it"]);
  assert.deepEqual([...holds.scenarios], ["first-twelve"]);
  assert.deepEqual(Object.fromEntries(holds.counts), { designs: 3, postcards: 1, scenarios: 1 });
});

test("a well formed page of every block passes", () => {
  const all = [
    { block: "lead", words: "What it is.", picture: { postcard: "launch" } },
    { block: "heading", words: "Inside" },
    { block: "words", words: ["Plain, ", { b: "bold" }, " and ", { mut: "quiet" }, "."] },
    { block: "steps", title: "How to use it", steps: ["Do this.", { words: "Then that.", opens: { screen: "shipyard" } }] },
    { block: "figures", figures: [{ count: "designs" }, { value: "193", of: "launches", mark: "our guess" }] },
    { block: "postcard", id: "launch" },
    { block: "postcards", set: "fan.test.cards" },
    { block: "moments", moments: [{ date: "1969-07-20", words: "The landing." }] },
    { block: "walk", walk: "see-it" },
    { block: "open", words: "Open the Shipyard", opens: { screen: "shipyard" } },
    { block: "scenario", id: "first-twelve" },
    { block: "table", columns: ["Ship", "Mass"], rows: [["A", "1 t"]] },
    { block: "link", href: "https://example.org/rules", words: "The rules" },
  ];
  assert.deepEqual(words([page(all)]), []);
});

test("a pack brings data only: no block of its own, no markup key, no picture from an address, no script link", () => {
  const f = (b: unknown) => blockFaults(b, holds).join(" | ");
  assert.match(f({ block: "html", html: "<script>" }), /no block called html/);
  assert.match(f({ block: "words", words: "x", html: "<b>" }), /words has no html/);
  assert.match(f({ block: "lead", words: "x", picture: { src: "https://x/y.png" } }), /never loads one from an address/);
  assert.match(f({ block: "lead", words: "x", picture: { postcard: "secret" } }), /no postcard secret/);
  assert.match(f({ block: "words", words: [{ b: "x", onclick: "y" }] }), /needs words/);
  for (const href of ["javascript:alert(1)", "http://example.org", "data:text/html,x", "https://me:pw@example.org", "//example.org"]) assert.match(f({ block: "link", words: "x", href }), /plain https address/, href);
  assert.equal(httpsHost("https://example.org/a?b"), "example.org");
});

test("a page opens only the app's own screens and the Explore or Edit desk", () => {
  const f = (opens: unknown) => blockFaults({ block: "open", words: "Go", opens }, holds).join(" | ");
  assert.equal(f({ screen: "shipyard" }), "");
  assert.equal(f({ desk: "build" }), "");
  assert.match(f({ screen: "nowhere" }), /no screen called nowhere/);
  assert.match(f({ desk: "run" }), /Explore or Edit desk only/);
  for (const o of [{ link: "https://x" }, { dialog: "orac" }, { door: "sol" }, { control: "x" }, { screen: "shipyard", link: "https://x" }]) assert.match(f(o), /a screen or a desk, nothing else/, JSON.stringify(o));
  // With no list of screens (the store), a plainly named screen passes and anything else does not.
  const store = pageHolds(pack);
  assert.deepEqual(blockFaults({ block: "open", words: "Go", opens: { screen: "anything-plain" } }, store), []);
  assert.match(blockFaults({ block: "open", words: "Go", opens: { screen: "../x" } }, store).join(), /lower case words/);
});

test("limits are said in plain words with where the fault is", () => {
  const long = "x".repeat(PAGE_LIMITS.words + 1);
  assert.deepEqual(words([page([...good, { block: "words", words: long }])]), ["Page 1, block 3 (words): at most 600 characters a paragraph"]);
  assert.deepEqual(words([page([{ block: "lead", words: "What." }, { block: "steps", steps: Array(9).fill("Do.") }])]).slice(0, 1), ["Page 1, block 2 (steps): at most 8 steps; a walk shows the rest"]);
  assert.ok(words(Array.from({ length: 9 }, (_, i) => page(good, i ? `p${i}` : "intro"))).includes("pages: at most 8 pages"));
  assert.ok(words([page(good), page(good)]).includes("Page 2: id intro is used twice"));
  assert.ok(words([page([...good, ...Array(7).fill({ block: "link", href: "https://example.org", words: "x" })])]).includes("Page 1: at most 6 links a page"));
  assert.ok(words([{ ...page(good), script: "x" }]).includes("Page 1: a page has no script"));
  const fat = Array.from({ length: 8 }, (_, i) => page([...good, ...Array(38).fill({ block: "words", words: "y".repeat(590) })], i ? `p${i}` : "intro"));
  assert.ok(words(fat).some((w) => /^pages: all pages together are at most 64 KB/.test(w)));
  assert.ok(words([page([{ block: "moments", moments: [{ date: "1969-13-40", words: "x" }] }, ...good])]).includes("Page 1, block 1 (moments): date 1 is written year-month-day"));
});

test("every pack owes a what and a how, and is told which is missing", () => {
  const need = (pages: unknown) => checkPages(pages, holds).filter((f) => f.need).map((f) => f.words);
  assert.deepEqual(need([page(good, "about")]), ["it does not introduce itself: one page has the id intro"]);
  assert.deepEqual(need([page([good[0]])]), ["its introduction does not say how it is used (a steps block)"]);
  assert.deepEqual(need([page([good[1]])]), ["its introduction does not say what it is (a lead block)"]);
  assert.deepEqual(need([page([{ block: "lead", words: "" }, good[1]])]), ["its introduction does not say what it is (a lead block)"]);
  assert.deepEqual(need([page(good)]), []);
});

test("a fault never hides the pack: the faulty block is left out, the rest is shown", () => {
  const p = { ...pack, provides: { other: { ...pack.provides.other, pages: [page([...good, { block: "postcard", id: "gone" }, { block: "evil" }]), page([{ block: "evil" }], "empty")] } } };
  const got = packPages(p);
  assert.deepEqual(got.pages.map((x) => [x.id, x.blocks.map((b) => b.block)]), [["intro", ["lead", "steps"]]]);
  assert.equal(got.faults.length, 3);
});

test("today's introduction is read as the intro page, and nothing a page can hold is lost", () => {
  const i = { headline: "Fly it", what: "What it is.", how: ["One.", "Two."], opens: { screen: "shipyard" }, walk: guide };
  const p = introAsPage(i as never, "Test pack");
  assert.deepEqual(p, { schema: "sse.page/1", id: "intro", title: "Fly it", blocks: [{ block: "lead", words: "What it is." }, { block: "steps", title: "How to use it", steps: ["One.", "Two."] }, { block: "open", words: "Open it", opens: { screen: "shipyard" } }, { block: "walk", walk: "see-it" }] });
  // A door or a link is not something a page opens: the button is left out, not smuggled through.
  assert.deepEqual(introAsPage({ what: "W.", opens: { link: "https://x" } } as never, "T").blocks.map((b) => b.block), ["lead"]);
});

test("a pack with an introduction and further pages has both, the introduction first and written once", () => {
  const more = { schema: "sse.page/1", id: "plans", title: "Mission plans", blocks: [{ block: "scenario", id: "first-twelve" }] };
  const p = { ...pack, provides: { other: { ...pack.provides.other, introduction: { what: "What it is.", how: ["Do this."] }, pages: [more] } } };
  const got = packPages(p);
  assert.deepEqual(got.pages.map((x) => x.id), ["intro", "plans"]);
  assert.deepEqual(got.faults, []);
  // Its own intro page wins over the introduction.
  const own = packPages({ ...p, provides: { other: { ...p.provides.other, pages: [page(good), more] } } });
  assert.deepEqual(own.pages.map((x) => [x.id, x.title]), [["intro", "Test pack"], ["plans", "Mission plans"]]);
});

test("every store pack shows an introduction page with no fault", () => {
  const dir = new URL("../../../store-packs/", import.meta.url);
  let n = 0;
  for (const d of readdirSync(dir)) {
    const f = new URL(`${d}/pack.json`, dir);
    if (!existsSync(f)) continue;
    const got = packPages(JSON.parse(readFileSync(f, "utf8")));
    assert.deepEqual(got.faults.map((x) => `${x.at}: ${x.words}`), [], d);
    assert.equal(got.pages[0]?.id, "intro", d);
    n++;
  }
  assert.ok(n >= 18, `${n} packs read`);
});

test("an added pack that wrote no page still says what it is and lists its labels", () => {
  for (const id of ["world-hooks", "base-hooks", "intrigue", "base-resources"]) {
    const p = JSON.parse(readFileSync(new URL(`../../../packs/${id}/pack.json`, import.meta.url), "utf8"));
    assert.deepEqual(packPages(p).pages, [], `${id} wrote none`);
    const got = plainPage(p);
    assert.ok(got, id);
    const table = got.blocks.find((b) => b.block === "table");
    assert.ok(table && table.block === "table" && table.rows.length === p.provides.other.tags.tags.length, `${id}: every label is listed`);
    assert.ok(table.rows.every((r) => r.length === 3 && r.every((c) => c.trim())), `${id}: each with its group and what it says`);
  }
  // A tag in no group only names a kind of thing for the pack's rules, so it is not listed; nothing to say is no page.
  const kinds = { id: "a.b", version: "1.0.0", provides: { other: { tags: { groups: [], tags: [{ id: "ship", label: "ship" }] } } } };
  assert.equal(plainPage(kinds as never), null);
});
