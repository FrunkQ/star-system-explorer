import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { checkGuide, guideShown, guideSteps, nameMatches, stepDone, walkedList, withWalked, type GuideDoc, type GuideSeen, type GuideStep } from "../src/guide.ts";

const dir = new URL("../../shell/src/documents/walks/", import.meta.url);
const shipped = readdirSync(dir)
  .filter((f) => f.endsWith(".walk.json"))
  .map((f) => [f, JSON.parse(readFileSync(new URL(f, dir), "utf8"))] as const);

test("every shipped walk is well formed, named after its file, and listed in walks.ts", () => {
  assert.ok(shipped.length >= 1);
  const index = readFileSync(new URL("../../shell/src/guide/walks.ts", import.meta.url), "utf8");
  for (const [f, d] of shipped) {
    assert.deepEqual(checkGuide(d), [], f);
    assert.equal(`${d.id}.walk.json`, f, "the file is named after the walk");
    assert.ok(index.includes(`documents/walks/${f}`), `${f} is listed in walks.ts`);
  }
});

const walk = (steps: Partial<GuideStep>[], extra: Partial<GuideDoc> = {}): GuideDoc => ({ schema: "sse.guide/1", id: "w", title: "W", steps: steps.map((s, i) => ({ id: `s${i}`, caption: "Press it.", ...s })), ...extra });

test("a malformed walk says what is wrong", () => {
  assert.deepEqual(checkGuide(walk([{ caption: "One. Two. Three." }])), ["step 1 (s0): a caption is one or two sentences"]);
  assert.ok(checkGuide(walk([{ gesture: "press" }])).some((e) => /needs a target/.test(e)));
  assert.ok(checkGuide(walk([{ target: { css: "x" }, gesture: "drag" }])).some((e) => /\[dx, dy\]/.test(e)));
  assert.ok(checkGuide(walk([{ done: { pressed: true } }])).some((e) => /"pressed" needs a target/.test(e)));
  assert.ok(checkGuide(walk([{ done: { desk: "edit" } as never }])).some((e) => /unknown desk/.test(e)));
  assert.ok(checkGuide(walk([{ done: { flown: true } as never }])).some((e) => /unknown done condition/.test(e)));
  assert.ok(checkGuide(walk([{ target: {} }])).some((e) => /a name or a css/.test(e)));
  assert.ok(checkGuide({ ...walk([{}]), steps: [] }).some((e) => /at least one step/.test(e)));
  assert.ok(checkGuide(walk([{ id: "a" }, { id: "a" }] as never)).some((e) => /used twice/.test(e)));
  assert.deepEqual(checkGuide(walk([{ caption: "Press Out. It goes up a level." }])), []);
});

test("a walk or step that needs something not built is held back or left out", () => {
  const w = walk([{ id: "a" }, { id: "b", needs: ["globe-bands"] }] as never, { needs: ["sol"] });
  assert.equal(guideShown(w, new Set()), false);
  assert.equal(guideShown(w, new Set(["sol"])), true);
  assert.deepEqual(guideSteps(w, new Set(["sol"])).map((s) => s.id), ["a"]);
  assert.deepEqual(guideSteps(w, new Set(["sol", "globe-bands"])).map((s) => s.id), ["a", "b"]);
  assert.equal(guideShown(walk([{ needs: ["x"] }]), new Set()), false, "no step left: held back");
});

const seen = (o: Partial<GuideSeen> = {}): GuideSeen => ({ screen: "system", desk: "explore", scale: "system", selected: null, branch: false, time: "0:0", ...o });

test("a step is done when every condition holds", () => {
  const none = () => false;
  const s = (done: GuideStep["done"]): GuideStep => ({ id: "s", caption: "c", target: { css: "x" }, done });
  assert.equal(stepDone(s(undefined), seen(), seen(), true, none), false, "no condition: Next moves on");
  assert.equal(stepDone(s({ screen: "route" }), seen({ screen: "route" }), seen(), false, none), true);
  assert.equal(stepDone(s({ screen: "route", desk: "run" }), seen({ screen: "route" }), seen(), false, none), false);
  assert.equal(stepDone(s({ pressed: true }), seen(), seen(), false, none), false);
  assert.equal(stepDone(s({ pressed: true }), seen(), seen(), true, none), true);
  assert.equal(stepDone(s({ selected: true }), seen({ selected: "u:1/b:2" }), seen(), false, none), true);
  assert.equal(stepDone(s({ selected: false }), seen({ selected: "u:1/b:2" }), seen(), false, none), false);
  assert.equal(stepDone(s({ branch: true }), seen({ branch: true }), seen(), false, none), true);
  assert.equal(stepDone(s({ moved: true }), seen({ time: "5:5" }), seen({ time: "5:5" }), false, none), false);
  assert.equal(stepDone(s({ moved: true }), seen({ time: "5:9" }), seen({ time: "5:5" }), false, none), true);
  assert.equal(stepDone(s({ shows: "dialog[open]" }), seen(), seen(), false, (c) => c === "dialog[open]"), true);
  assert.equal(stepDone(s({ scale: "galaxy" }), seen({ scale: "galaxy" }), seen(), false, none), true);
});

test("a control is found by its words, or the first words of them, without case", () => {
  assert.ok(nameMatches("Route", "Route"));
  assert.ok(nameMatches("route", "Route · courses"));
  assert.ok(nameMatches("Out to the galaxy", "Out to the galaxy ›"));
  assert.ok(!nameMatches("Out", "Outline"), "a word, not a prefix of one");
  assert.ok(!nameMatches("Run", "Route"));
  assert.ok(nameMatches("/^Look ahead\\b/", "Look ahead ▸"));
  assert.ok(!nameMatches("/[/", "anything"), "a broken expression matches nothing");
});

test("walked walks are remembered once each", () => {
  assert.deepEqual(walkedList(null), []);
  assert.deepEqual(walkedList("not json"), []);
  const a = withWalked(null, "zoom-out");
  assert.deepEqual(walkedList(withWalked(a, "zoom-out")), ["zoom-out"]);
  assert.deepEqual(walkedList(withWalked(a, "plan-a-trip")), ["zoom-out", "plan-a-trip"]);
});

test("a step can be for a phone or a wider screen only (GW6)", () => {
  const doc = { schema: "sse.guide/1", id: "w", title: "W", steps: [{ id: "a", caption: "A." }, { id: "p", caption: "P.", size: "phone" }, { id: "d", caption: "D.", size: "wide" }] } as const;
  assert.deepEqual(checkGuide(doc), []);
  assert.deepEqual(guideSteps(doc as never, new Set(), true).map((s) => s.id), ["a", "p"]);
  assert.deepEqual(guideSteps(doc as never, new Set(), false).map((s) => s.id), ["a", "d"]);
  assert.deepEqual(guideSteps(doc as never, new Set()).map((s) => s.id), ["a", "p", "d"]);
  assert.ok(checkGuide({ ...doc, steps: [{ id: "x", caption: "X.", size: "tablet" }] }).some((m) => m.includes("size")));
});
