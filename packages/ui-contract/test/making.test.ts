// Making and editing by hand (track MK): a draft changes only by the desk's moves, nothing extra is written into the
// document, a broken part stops Save and nothing else, and a save is one change with one Undo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkArgs, describeCommands, driveCommand, draftsFrom, pencilOf, fieldText, keptAt, MakingDesk, partRows, readField, readYmd, redoEdit, setAt, setField, undoEdit, yoursIn, YOURS_PACK, SCREEN_COMMANDS, type AppliedEdit, type FieldRow, type PackDoc, type ScreenSeat, type ViewSession, type Workspace } from "../src/index.ts";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { nodeKernel } from "./node-kernel.ts";
import { RECIPE } from "../../../tests/ui/making/recipe-kind.ts";

const fan = { format: "sse.pack/2", id: "fan.cook", version: "1.2.0", kind: ["universe"], licence: "CC-BY-NC-4.0", provides: { other: { worlds: ["Mars", "Moon"], recipes: [{ id: "soup", title: "Soup", blocks: [{ block: "words", words: "In today's fast-paced galaxy, soup matters." }, { block: "steps", steps: ["Boil", "Eat"] }] }] } } } as unknown as PackDoc;

function table(o: { refuse?: string } = {}) {
  let added: PackDoc[] = [structuredClone(fan)];
  let n = 0;
  const session = {
    seat: { authority: "gm" },
    stack: () => ({ base: structuredClone(added), added: structuredClone(added), campaign: null, hash: "" }),
    async send(i: { kind: string; packs: PackDoc[] }) {
      if (o.refuse) return { status: "refused", reason: o.refuse };
      assert.equal(i.kind, "stack_packs");
      added = structuredClone(i.packs);
      return { status: "applied", event_id: `e${++n}` };
    },
  } as unknown as ViewSession;
  const ws = {
    undo: [] as AppliedEdit[],
    redo: [] as AppliedEdit[],
    revision: 0,
    notePhysics() {},
    noteApplied(e: AppliedEdit, as: "edit" | "undo" | "redo" = "edit") {
      if (as === "undo") ws.redo.push(e);
      else {
        ws.undo.push(e);
        if (as === "edit") ws.redo = [];
      }
    },
  } as unknown as Workspace & { undo: AppliedEdit[]; redo: AppliedEdit[] };
  const desk = new MakingDesk(() => session, ws, [RECIPE]);
  const ids = () => yoursIn(session.stack().added as PackDoc[], "recipes").map((x) => x.id);
  return { session, ws, desk, ids, added: () => added };
}

test("words started from someone else's are typed over and saved as yours, theirs untouched and credited", async () => {
  const { desk, ws, session, added } = table();
  assert.equal(desk.startFrom("recipe", "fan.cook/soup"), undefined);
  const [words] = desk.front!.parts;
  assert.equal(desk.set(words!.id, "words", "Soup."), undefined);
  assert.equal(await desk.save(), undefined);
  assert.equal(ws.drafts!.length, 0);
  assert.deepEqual(yoursIn(session.stack().added as PackDoc[], "recipes"), [{ id: "recipe-1", title: "Soup", blocks: [{ block: "words", words: "Soup." }, { block: "steps", steps: ["Boil", "Eat"] }] }], "no draft id is written into the document");
  assert.deepEqual(added()[0], fan);
  const mine = added().find((p) => p.id === YOURS_PACK)! as unknown as { about: { built_on: { pack: string; licence: string }[] } };
  assert.deepEqual(mine.about.built_on.map((b) => [b.pack, b.licence]), [["fan.cook", "CC-BY-NC-4.0"]]);
  assert.equal(ws.undo.length, 1);
  await undoEdit(session, ws);
  assert.equal(added().length, 1, "one Undo takes it out, and the empty pack with it");
  await redoEdit(session, ws);
  assert.equal(keptAt(added(), "recipes", "recipe-1")!.doc.title, "Soup");
});

test("a broken part stops Save, says what to do and keeps the draft; a warning does not", async () => {
  const { desk, ids } = table();
  desk.make("recipe");
  assert.equal(await desk.save(), "Put this right first: It needs a title");
  desk.set(null, "title", "Stew");
  desk.add({ kind: "words" });
  assert.equal(await desk.save(), "Put this right first: These words are empty");
  assert.equal(desk.drafts.length, 1);
  desk.remove(desk.front!.parts[0]!.id);
  desk.add({ kind: "steps" });
  const f = desk.faults(desk.front!);
  assert.deepEqual(f, [{ level: "warned", words: "Step 1 is empty", part: `${desk.front!.parts[0]!.id}/${desk.front!.parts[0]!.items[0]}`, field: "" }]);
  assert.equal(partRows(RECIPE, desk.front!, f)[0]!.faults.length, 1, "an item's fault marks its part");
  assert.equal(await desk.save(), undefined);
  assert.deepEqual(ids(), ["recipe-1"]);
});

test("parts and items keep their ids as they move, and limits hold", () => {
  const { desk } = table();
  desk.startFrom("recipe", "soup");
  const [a, b] = desk.front!.parts.map((p) => p.id);
  assert.equal(desk.move(b!, -1), undefined);
  assert.deepEqual(desk.front!.parts.map((p) => p.id), [b, a]);
  assert.equal((desk.front!.doc.blocks as { block: string }[])[0]!.block, "steps");
  assert.equal(desk.move(b!, -1), "It is first already");
  const [boil, eat] = desk.front!.parts[0]!.items;
  desk.move(`${b}/${eat}`, -1);
  assert.deepEqual((desk.front!.doc.blocks as { steps: string[] }[])[0]!.steps, ["Eat", "Boil"]);
  desk.set(`${b}/${boil}`, "", "Boil it");
  assert.deepEqual((desk.front!.doc.blocks as { steps: string[] }[])[0]!.steps, ["Eat", "Boil it"]);
  desk.add({ inside: b! });
  assert.equal(desk.add({ inside: b! }), "At most 3: step");
  assert.equal(desk.part, b, "the part an item went in is the one open");
  desk.add({ kind: "words", after: b! });
  assert.equal(desk.front!.parts[1]!.id, desk.part, "a new part goes after the one named, and opens");
  desk.add({ kind: "words" });
  assert.equal(desk.add({ kind: "words" }), "At most 4: Blocks");
  assert.match(desk.add({ kind: "script" }) as string, /no part called script/);
});

test("undo inside a draft takes typing in one field back as one step", () => {
  const { desk } = table();
  desk.startFrom("recipe", "soup");
  const id = desk.front!.parts[0]!.id;
  for (const w of ["S", "So", "Sou"]) desk.set(id, "words", w);
  desk.set(null, "title", "Broth");
  desk.undo();
  assert.equal(desk.front!.doc.title, "Soup");
  desk.undo();
  assert.match((desk.front!.doc.blocks as { words: string }[])[0]!.words, /^In today/);
  assert.equal(desk.undo(), "Nothing to undo in this draft");
});

test("what a field takes: only its type, only what the sheet names, and a cell of a table drawn its own way", () => {
  const doc = { id: "x", title: "T", blocks: [{ block: "load" }, { block: "table", rows: [["a", "b"]] }] };
  const d = pencilOf(RECIPE, doc);
  const [load, table_] = d.parts.map((p) => p.id);
  const why = (part: string | null, field: string, value: never) => {
    const r = setField(RECIPE, d, part, field, value);
    return r.ok ? null : r.why;
  };
  assert.equal(why(load!, "count", 99 as never), "How many is at most 40");
  assert.equal(why(load!, "when", "soon" as never), "Date is written year-month-day");
  assert.equal(why(load!, "how", "sideways" as never), "How is one of fast, slow");
  assert.equal(why(load!, "block", "words" as never), "It has no field called block");
  assert.equal(why(null, "blocks.0", "words" as never), "It has no field called blocks.0");
  assert.equal(why(null, "__proto__.x", "words" as never), "It has no field called __proto__.x");
  const set = setField(RECIPE, d, load!, "to.world", "Mars");
  assert.ok(set.ok);
  assert.deepEqual((set.draft.doc.blocks as object[])[0], { block: "load", to: { world: "Mars" } });
  const cell = setField(RECIPE, d, table_!, "rows.0.1", "c");
  assert.ok(cell.ok && JSON.stringify(cell.draft.doc).includes('["a","c"]'));
  assert.equal(setAt({ a: { b: 1 }, c: 2 }, "a.b", undefined) && JSON.stringify(setAt({ a: { b: 1 }, c: 2 }, "a.b", undefined)), '{"c":2}');
});

test("yours are moved, changed and removed, each one Undo, and an undone removal never loses a newer one", async () => {
  const { desk, ids, session, ws } = table();
  for (const t of ["One", "Two", "Three"]) {
    desk.make("recipe");
    desk.set(null, "title", t);
    assert.equal(await desk.save(), undefined);
  }
  assert.equal(await desk.moveYours("recipe", "recipe-3", -2), undefined);
  assert.deepEqual(ids(), ["recipe-3", "recipe-1", "recipe-2"]);
  await undoEdit(session, ws);
  assert.deepEqual(ids(), ["recipe-1", "recipe-2", "recipe-3"]);
  assert.equal(await desk.removeYours("recipe", "recipe-1"), undefined);
  desk.make("recipe");
  assert.equal(desk.front!.doc.id, "recipe-1");
  desk.set(null, "title", "Four");
  await undoEdit(session, ws);
  assert.deepEqual(ids(), ["recipe-1", "recipe-2", "recipe-3"], "back at its old place");
  assert.equal(await desk.save(), undefined);
  assert.deepEqual(ids(), ["recipe-1", "recipe-2", "recipe-3", "recipe-4"]);
  assert.equal(desk.edit("recipe", "soup"), "soup is not yours to change; start from it instead");
  desk.edit("recipe", "recipe-2");
  desk.set(null, "title", "Deux");
  await desk.save();
  assert.equal(keptAt(session.stack().added as PackDoc[], "recipes", "recipe-2")!.at, 1, "a change keeps its place");
});

test("a refused save keeps the draft, and a what-if open says so", async () => {
  const { desk, ws } = table({ refuse: "not now" });
  desk.startFrom("recipe", "soup");
  assert.equal(await desk.save(), "not now");
  assert.equal(desk.drafts.length, 1);
  (ws as { branch?: unknown }).branch = { id: "b" };
  assert.match((await desk.save()) as string, /what-if/);
});

test("drafts reopen from a campaign file; what this app cannot read is left out", () => {
  const { desk, ws } = table();
  desk.startFrom("recipe", "soup");
  const kept = JSON.parse(JSON.stringify(ws.drafts));
  const back = draftsFrom([...kept, { kind: "poem", doc: { id: "p" } }, { kind: "recipe" }, 7], [RECIPE]);
  assert.equal(back.length, 1);
  assert.equal(back[0]!.from, "fan.cook/soup");
  assert.deepEqual(back[0]!.doc, desk.front!.doc);
  assert.deepEqual(draftsFrom(undefined, [RECIPE]), []);
});

test("typed figures, dates and words", () => {
  const mass = { at: "m", word: "Mass", kind: "figure", figure: "mass", unit: "t", least: 0 } as FieldRow;
  assert.deepEqual(readField(mass, "1,200"), { value: 1200 });
  assert.deepEqual(readField(mass, "2500 kg"), { value: 2.5 });
  assert.ok("why" in readField(mass, "3 days"));
  assert.deepEqual(readField({ at: "t", word: "T", kind: "figure", figure: "temperature", unit: "degc" }, "300 K"), { value: 26.85 });
  assert.deepEqual(readField(mass, "-1"), { why: "At least 0" });
  assert.deepEqual(readField(mass, ""), { value: undefined });
  assert.equal(fieldText(mass, 14203), "14,203");
  for (const t of ["14 Aug 2031", "Aug 14, 2031", "14/8/2031", "2031-8-14", "14th August 2031"]) assert.equal(readYmd(t), "2031-08-14", t);
  for (const t of ["soon", "31 Feb 2031", "14 Foo 2031"]) assert.equal(readYmd(t), null, t);
  assert.equal(fieldText({ at: "d", word: "Date", kind: "date" }, "2031-08-14"), "14 Aug 2031");
  assert.deepEqual(readField({ at: "w", word: "W", kind: "words", optional: true }, ""), { value: undefined });
});

test("the commands: Edit desk only, and a value is words, a number or yes or no", async () => {
  const { desk } = table();
  const seat = (d: string) => ({ state: () => ({ desk: d }), making: desk }) as unknown as ScreenSeat;
  assert.deepEqual(await driveCommand(seat("explore"), "make_new", { kind: "recipe" }), { status: "refused", why: "Go to the Edit desk first" });
  assert.deepEqual(await driveCommand(seat("build"), "make_new", { kind: "recipe" }), { status: "done" });
  assert.deepEqual(await driveCommand(seat("build"), "draft_set", { field: "title", value: "Pie" }), { status: "done" });
  assert.deepEqual(await driveCommand(seat("build"), "draft_save"), { status: "done" });
  const set = SCREEN_COMMANDS.find((c) => c.id === "draft_set")!;
  assert.equal(checkArgs(set, { field: "title", value: { a: 1 } as never })?.arg, "value");
  assert.ok(describeCommands().some((c) => c.id === "draft_set"));
});

test("the kernel takes the pack a save makes, and gives it back", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "t", seed: "t" }, [JSON.parse(readFileSync(new URL("../../../packs/base-physics/pack.json", import.meta.url), "utf8"))], k.scratch);
    const { ws } = table();
    const desk = new MakingDesk(() => s, ws, [RECIPE]);
    desk.make("recipe");
    desk.set(null, "title", "Stew");
    assert.equal(await desk.save(), undefined);
    assert.deepEqual(yoursIn(s.stack().base as PackDoc[], "recipes").map((x) => x.title), ["Stew"]);
    await undoEdit(s, ws);
    assert.equal(s.stack().added.length, 0);
  } finally {
    await k.close();
  }
});
