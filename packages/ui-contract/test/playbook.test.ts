// The Playbook (PB3): chapters, pages, sections and presets; fire, and press again to go back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { addChapter, addPage, addPreset, addSection, emptyPlaybook, findPage, findPreset, fire, isUp, keepTable, movePreset, movePresetToPage, playbookFrom, presetWords, presetsInView, removePart, removePreset, rename, updatePreset, type Preset } from "../src/playbook.ts";
import { emptyBoard, resolve, send, type Board } from "../src/board.ts";
import { sendOf } from "../src/seat.ts";
import { makeCard, makePlaceCard } from "../src/bookmark.ts";

const bm = [makeCard([], { scope: "u:k/sys:tarn", now_yr: 1, instrument: "sse.workspace.gm.body", selected: "u:k/sys:tarn/iv" }, "Tarn IV", "Globe")];
const title = (b: Board, role: string) => {
  const r = resolve(b, role);
  return r.held ? "held" : "off" in r.shown ? "off" : r.shown.title;
};

test("a new playbook has one chapter, page and section; parts are added with fresh ids", () => {
  let pb = emptyPlaybook();
  assert.equal(findPage(pb, null)?.page.id, "p1");
  const c = addChapter(pb, "Arrival at Tarn");
  pb = c.pb;
  const p = addPage(pb, "c2", "The beacon");
  pb = p.pb;
  const s = addSection(pb, p.page, "Approach");
  pb = s.pb;
  assert.deepEqual([c.page, p.page, s.section], ["p2", "p3", "s4"]);
  pb = rename(pb, "s4", "  Going down ");
  assert.equal(findPage(pb, "p3")?.page.sections[1]?.title, "Going down");
  assert.equal(rename(pb, "s4", " ").chapters[1]!.pages[1]!.sections[1]!.title, "Going down");
  pb = removePart(pb, "c2");
  assert.equal(pb.chapters.length, 1);
  assert.equal(removePart(emptyPlaybook(), "c1").chapters.length, 1, "never empty");
});

test("presets: add, change, move between sections and pages, remove; keys count only unfolded sections", () => {
  let pb = addSection(emptyPlaybook(), "p1", "Approach").pb;
  const a = addPreset(pb, "s1", { title: "Tarn IV close up", to: "telescope", steps: [{ show: { bookmark: "b1" } }] });
  pb = a.pb;
  const b = addPreset(pb, "s2", { title: "Screens dark", to: "everyone", steps: [{ hold: { card: "blank" } }] });
  pb = b.pb;
  assert.deepEqual([a.id, b.id], ["k1", "k2"]);
  pb = updatePreset(pb, "k1", { to: "bridge", note: "wait for them to ask" });
  assert.equal(findPreset(pb, "k1")?.preset.to, "bridge");
  pb = movePreset(pb, "k1", "s2", 0);
  assert.deepEqual(findPage(pb, "p1")!.page.sections.map((s) => s.presets.map((k) => k.id)), [[], ["k1", "k2"]]);
  assert.deepEqual(presetsInView(findPage(pb, "p1")!.page, new Set(["s2"])).length, 0);
  const p2 = addPage(pb, "c1", "Later");
  pb = movePresetToPage(p2.pb, "k2", p2.page);
  assert.equal(findPreset(pb, "k2")?.page.id, p2.page);
  pb = removePreset(pb, "k2");
  assert.equal(findPreset(pb, "k2"), null);
});

test("fire a Show at a role, and press again to go back", () => {
  const p: Preset = { id: "k1", title: "Tarn IV close up", to: "telescope", steps: [{ show: { bookmark: "b1" } }] };
  let b = emptyBoard({ scope: "u:k/sys:kestrel", title: "Kestrel" });
  b = fire(b, p, bm);
  assert.equal(title(b, "telescope"), "Tarn IV close up");
  assert.equal(title(b, "bridge"), "Kestrel");
  assert.ok(isUp(b, p));
  b = fire(b, p, bm);
  assert.equal(title(b, "telescope"), "Kestrel");
  assert.ok(!isUp(b, p));
});

test("an Everyone preset over a set-up is a layer; pressed again it lifts", () => {
  const p: Preset = { id: "k1", title: "Look at this", to: "everyone", steps: [{ show: { bookmark: "b1" } }] };
  let b = send(emptyBoard({ scope: "k", title: "Kestrel" }), "role:bridge", { scope: "k", title: "Bridge view" });
  b = fire(b, p, bm);
  assert.equal(title(b, "bridge"), "Look at this");
  b = fire(b, p, bm);
  assert.equal(title(b, "bridge"), "Bridge view");
});

test("a hold preset holds and releases; words only send nothing; a gone bookmark sends nothing", () => {
  const h: Preset = { id: "k2", title: "Signal lost", to: "bridge", steps: [{ hold: { card: "plain" } }] };
  let b = fire(emptyBoard({ scope: "k", title: "Kestrel" }), h, bm, ["bridge"]);
  assert.equal(title(b, "bridge"), "held");
  b = fire(b, h, bm, ["bridge"]);
  assert.equal(title(b, "bridge"), "Kestrel");
  const say: Preset = { id: "k3", title: "The beacon", to: "everyone", steps: [{ say: { text: "It repeats every ninety seconds." } }] };
  assert.deepEqual(fire(b, say, bm), b);
  const gone: Preset = { id: "k4", title: "Gone", to: "bridge", steps: [{ show: { bookmark: "b9" } }] };
  assert.deepEqual(fire(b, gone, bm), b);
  assert.equal(presetWords(gone, bm), "Show a postcard that has gone");
  assert.equal(presetWords(h, bm), "Hold: awaiting transmission");
});

test("read back from a save: bad steps and presets are dropped; nothing usable gives a fresh playbook", () => {
  const pb = addPreset(emptyPlaybook(), "s1", { title: "Tarn", to: "everyone", steps: [{ show: { bookmark: "b1" } }, { say: { text: "Hello" } }] }).pb;
  assert.deepEqual(playbookFrom(JSON.parse(JSON.stringify(pb))), pb);
  const odd = JSON.parse(JSON.stringify(pb));
  odd.chapters[0].pages[0].sections[0].presets.push({ id: "k9", title: "x", to: "everyone", steps: [{ explode: true }] });
  odd.chapters[0].pages[0].sections[0].presets[0].steps.push({ hold: { card: "sparkles" } });
  assert.deepEqual(playbookFrom(odd), pb);
  assert.deepEqual(playbookFrom(null), emptyPlaybook());
  assert.deepEqual(playbookFrom({ schema: "sse.playbook/1", chapters: [] }), emptyPlaybook());
});

test("a Reveal step: words, read back, never on the board", async () => {
  const { reveals, revealsOf } = await import("../src/playbook.ts");
  const p: Preset = { id: "k5", title: "The wreck", to: "bridge", steps: [{ reveal: { address: "u:k/sys:1/body:4", landmark: "known", name: "the wreck" } }] };
  assert.equal(presetWords(p, bm), "Reveal the wreck");
  assert.ok(reveals(p));
  assert.deepEqual(revealsOf(p), [{ address: "u:k/sys:1/body:4", landmark: "known" }]);
  const b = emptyBoard({ scope: "k", title: "Kestrel" });
  assert.deepEqual(fire(b, p, bm), b);
  assert.ok(!isUp(b, p));
  const pb = addPreset(emptyPlaybook(), "s1", { title: p.title, to: p.to, steps: p.steps }).pb;
  assert.deepEqual(playbookFrom(JSON.parse(JSON.stringify(pb))), pb);
});

test("Read aloud on screens (PB6): words over what the role shows, or with the preset's picture; pressed again they go", async () => {
  const { sayOf, wordsOnly } = await import("../src/playbook.ts");
  const quiet: Preset = { id: "k6", title: "The beacon", to: "bridge", steps: [{ say: { text: "It repeats." } }] };
  const loud: Preset = { id: "k7", title: "The beacon", to: "bridge", steps: [{ say: { text: " It repeats every ninety seconds. ", on_screens: true } }] };
  assert.ok(wordsOnly(quiet) && !wordsOnly(loud));
  assert.equal(sayOf(loud), "It repeats every ninety seconds.");
  assert.equal(presetWords(loud, bm), "Read aloud, on screens");
  let b = send(emptyBoard({ scope: "k", title: "Kestrel" }), "role:bridge", { scope: "k", title: "Bridge view" });
  b = fire(b, loud, bm);
  const r = resolve(b, "bridge").shown;
  assert.deepEqual(r, { scope: "k", title: "Bridge view", say: "It repeats every ninety seconds." }, "the place stays; the words go over it");
  assert.ok(isUp(b, loud));
  b = fire(b, loud, bm);
  assert.deepEqual(resolve(b, "bridge").shown, { scope: "k", title: "Bridge view" });
  // With a Show step, the words ride on the bookmark's picture.
  const both: Preset = { id: "k8", title: "Tarn IV", to: "everyone", steps: [{ show: { bookmark: "b1" } }, { say: { text: "Look.", on_screens: true } }] };
  const e = fire(emptyBoard({ scope: "k" }), both, bm);
  assert.equal("say" in resolve(e, "bridge").shown ? (resolve(e, "bridge").shown as { say?: string }).say : null, "Look.");
  assert.deepEqual(playbookFrom(JSON.parse(JSON.stringify(addPreset(emptyPlaybook(), "s1", loud).pb))).chapters[0]!.pages[0]!.sections[0]!.presets[0]!.steps, loud.steps);
});

test("one preset sets every screen, and pressing it again puts back what was there", () => {
  const cards = [...bm, makePlaceCard(bm, { scope: "u:k/sys:tarn", instrument: "sse.workspace.gm", selected: null }, "Tarn")];
  const p: Preset = { id: "k9", title: "Approach", to: "everyone", steps: [{ table: { lines: { everyone: { bookmark: "b2" }, telescope: { bookmark: "b1" }, helm: { hold: "plain" } } } }] };
  let b = send(emptyBoard({ scope: "u:k/sys:kestrel", title: "Kestrel" }), "role:bridge", { scope: "u:k/sys:kestrel", title: "Bridge" });
  b = send(b, "everyone", { scope: "u:k/sys:kestrel", title: "A layer" });
  const was = b;
  b = fire(b, p, cards);
  assert.deepEqual(["telescope", "bridge", "helm", ""].map((r) => title(b, r)), ["Tarn IV, Globe", "Tarn", "held", "Tarn"], "a role not named goes with Everyone");
  assert.ok(isUp(b, p));
  const other: Preset = { ...p, id: "k10", steps: [{ table: { lines: { everyone: { bookmark: "b1" } } } }] };
  const c = fire(b, other, cards);
  assert.ok(isUp(c, other) && !isUp(c, p));
  assert.deepEqual(fire(c, other, cards), b, "from one to the next and back");
  assert.deepEqual(fire(b, p, cards), was);
  // A send since: the preset is no longer up, so its key sets the table again.
  const moved = send(b, "role:telescope", { scope: "u:k/sys:kestrel", title: "Elsewhere" });
  assert.ok(!isUp(moved, p));
  assert.equal(title(fire(moved, p, cards), "telescope"), "Tarn IV, Globe");
  assert.deepEqual(playbookFrom(JSON.parse(JSON.stringify(addPreset(emptyPlaybook(), "s1", p).pb))), addPreset(emptyPlaybook(), "s1", p).pb);
});

test("keep what is on every screen now, and fire it back", () => {
  let b = emptyBoard({ scope: "u:k/sys:tarn", title: "Tarn", instrument: "sse.workspace.gm", selected: null });
  b = send(b, "role:telescope", { ...sendOf(bm[0]!), title: "Tarn IV, Globe" });
  const k = keepTable(b, ["table", "telescope"], bm)!;
  assert.deepEqual(Object.keys(k.step.table.lines), ["everyone", "telescope"]);
  assert.deepEqual(k.step.table.lines.telescope, { bookmark: "b1" }, "a postcard already kept is used again");
  assert.equal(k.bookmarks.length, 2);
  const p: Preset = { id: "k1", title: "Now", to: "everyone", steps: [k.step] };
  const later = fire(emptyBoard({ scope: "u:k/sys:kestrel" }), p, k.bookmarks);
  for (const r of ["", "telescope"]) assert.equal(title(later, r), title(b, r));
});
