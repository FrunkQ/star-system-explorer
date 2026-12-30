// ED15: anything already placed is renamed on its own card. Through the kernel, on the real Solar System: a world, a
// moon, the star and the system, one Undo each; the pack's own copy untouched; a thing never named goes back to no name.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { editedAt, redoEdit, undoEdit } from "../src/edit.ts";
import { applyEdits } from "../src/derivation.ts";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { enterSol, SOL_TITLE } from "../src/sol.ts";
import { cloudSubjects, heldName, listedTitle, nameFact, sceneFromResolved, type ListedSystem } from "../src/make.ts";
import { formerNames, readName, renameThing, typedName } from "../src/rename.ts";
import { forAudience } from "../src/players-see.ts";
import { systemFromPlayer } from "../src/player-system.ts";
import type { PlayerScene } from "../src/player-scene.ts";
import type { Shown } from "../src/seat.ts";
import { nodeKernel } from "./node-kernel.ts";
import { plainWorkspace } from "./workspace.ts";

const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../../packs/${p}/pack.json`, import.meta.url), "utf8"));

test("a name is tidied, and one that is empty or too long says why", () => {
  assert.deepEqual(readName("  New \n Terra\u202e "), { ok: true, name: "New Terra" });
  assert.ok(!readName("   ").ok);
  assert.ok(readName("x".repeat(64)).ok && !readName("x".repeat(65)).ok);
});

test("a typed common name wins over the thing's own, as in the kernel, and is the one typed over", () => {
  assert.equal(heldName({ "v3.name": "Old", name: "Own", "name.common": "Said" }), "Said");
  assert.equal(nameFact({ name: "Own", "name.common": "Said" }, "Said").kernel!.field, "name.common");
  assert.equal(nameFact({ name: "Own" }, "Own").kernel!.unset, undefined);
  assert.equal(nameFact({ "v3.name": "Old" }, "Old").kernel!.unset, true);
});

test("a grown system's belt takes a name; the comets' cloud stays one cloud when it has one", () => {
  const clouds = [
    { address: "u/sys:1/cloud:belt", kind: "asteroid-belt", around: null, a_min_au: 2, a_max_au: 3 },
    { address: "u/sys:1/cloud:oort", kind: "oort", around: null, a_min_au: 2000, a_max_au: 9000 },
    { address: "u/sys:1/cloud:oort2", kind: "oort", around: null, a_min_au: 9000, a_max_au: 20000 },
  ];
  const out = cloudSubjects(clouds, "u/sys:1/star:0", { "u/sys:1/cloud:belt": { name: "The Gravel" }, "u/sys:1/cloud:oort": { name: "The Dark" } });
  assert.deepEqual(out.map((x) => x.label), ["The Gravel", "The Dark"]);
  assert.ok(out.every((x) => x.facts[0]!.editable));
  assert.ok(cloudSubjects(clouds, "s").every((x) => !x.facts[0]!.editable), "a preview's cannot be named yet");
});

test("a belt's name never makes it a world out of its place on the players' chart", () => {
  const scene = { audience: "everyone", scope: "u:k/sys:1", subjects: [{ address: "u:k/sys:1/cloud:belt", view: "v", tags: [], facts: [{ field: "name", value: "The Gravel" }] }] } as unknown as PlayerScene;
  assert.deepEqual(systemFromPlayer(scene)!.subjects, []);
});

test("a landing that still says a hidden thing's old name is sent without it", () => {
  const land = "u:k/sys:1/body:1";
  const gm = { audience: "gm", scope: land, subjects: [{ address: land, view: "", tags: [], facts: [] }, { address: `${land}/feature:@a`, view: "", tags: [], facts: [{ field: "name.common", value: "Quiet Hill" }] }] };
  const own = { ...gm, audience: "everyone", subjects: gm.subjects.slice(0, 1) };
  const look = (a: string) => (a === "gm" ? gm : own) as unknown as PlayerScene;
  const shown = { scope: land, title: "At Sallow Wreck", landing: { body: land, site: { label: "Sallow Wreck", lat_deg: 0, lon_deg: 0 } } } as unknown as Shown;
  const label = (s: Shown | null) => (s as unknown as { landing: { site: { label: string } } }).landing.site.label;
  assert.equal(label(forAudience(shown, "everyone", look, () => [])), "Sallow Wreck", "nothing links the words to it");
  const former = (a: string) => (a.endsWith("@a") ? ["Sallow Wreck"] : []);
  const got = forAudience(shown, "everyone", look, () => [], former);
  assert.equal(label(got), "");
  assert.doesNotMatch(JSON.stringify(got), /Sallow/);
});

test("a real world, its moon, its star and the system are renamed, undone and done again", async () => {
  const k = nodeKernel();
  try {
    const sol = pack("base-sol");
    const before = JSON.stringify(sol);
    const s = await Session.open(k.client, gmSeat(), { id: "k", seed: "k" }, [pack("base-physics"), pack("base-time"), sol]);
    const ws = plainWorkspace();
    const sys = "u:k/sys:sol";
    await enterSol(s, sys);
    const raw = async () => {
      const r = await s.resolvedSystem(sys);
      assert.ok(r.ok);
      return r.result;
    };
    const scene = async () => sceneFromResolved(await raw());
    const first = await scene();
    const physics = async () => Object.fromEntries(Object.entries((await raw()).facts).map(([a, f]) => [a, Object.fromEntries(Object.entries(f).filter(([x]) => x !== "name"))]));
    const was = await physics();
    for (const [label, name] of [["Mars", "Barsoom"], ["Moon", "Luna"], ["Sun", "Sol"], ["Jupiter", "Barsoom"]] as const) {
      const x = first.subjects.find((y) => y.label === label)!;
      const line = x.facts.find((f) => f.field === "name")!;
      assert.ok(line.editable, label);
      const n = ws.undo.length;
      assert.equal(await renameThing(s, ws, x.address, line, name), null);
      assert.equal(ws.undo.length, n + 1, "one Undo step");
      assert.equal((await scene()).subjects.find((y) => y.address === x.address)!.label, name);
      await undoEdit(s, ws);
      assert.equal((await scene()).subjects.find((y) => y.address === x.address)!.label, label);
      await redoEdit(s, ws);
      assert.equal((await scene()).subjects.find((y) => y.address === x.address)!.label, name);
      assert.ok(formerNames(ws, x.address).includes(label));
    }
    assert.deepEqual(await physics(), was, "a name changes nothing else of any body");
    assert.equal(await renameThing(s, ws, sys, nameFact((await raw()).facts[sys], first.title), "Home"), null);
    const listed = async () => {
      const r = await s.listSystems();
      assert.ok(r.ok);
      return listedTitle(r.systems.find((x) => x.system === sys) as ListedSystem);
    };
    assert.equal(await listed(), "Home");
    assert.equal(typedName(ws.applied, sys), "Home");
    await undoEdit(s, ws);
    assert.equal(await listed(), SOL_TITLE);
    // Named the other way (Orac's `rename` types a common name), every reader agrees and the card types over that one.
    const mars = first.subjects.find((y) => y.label === "Mars")!.address;
    assert.equal((await s.send({ kind: "rename", address: mars, layer: "common", text: "Ares", at_yr: editedAt(ws) })).status, "applied");
    assert.equal((await s.send({ kind: "rename", address: sys, layer: "common", text: "Hearth", at_yr: editedAt(ws) })).status, "applied");
    assert.equal(await listed(), "Hearth");
    const line = (await scene()).subjects.find((y) => y.address === mars)!.facts[0]!;
    assert.equal(line.value, "Ares");
    assert.equal(await renameThing(s, ws, mars, line, "Red Hills"), null);
    assert.equal((await scene()).subjects.find((y) => y.address === mars)!.label, "Red Hills");
    // A thing nobody named: Undo takes the name away again.
    const own = "u:k/sys:9/body:1";
    for (const [field, value] of [["body.mass", 6e24], ["orbit.semi_major_axis", 1.5e11]] as const) assert.equal((await s.send({ kind: "set_value", address: own, field, value, at_yr: editedAt(ws) })).status, "applied");
    const nine = async () => {
      const r = await s.resolvedSystem("u:k/sys:9");
      assert.ok(r.ok);
      return sceneFromResolved(r.result);
    };
    const plain = await nine();
    const x = plain.subjects.find((y) => y.address === own)!;
    assert.equal(x.label, "World 1");
    assert.equal(await renameThing(s, ws, own, x.facts[0]!, "Thistle"), null);
    assert.equal((await nine()).subjects.find((y) => y.address === own)!.label, "Thistle");
    await undoEdit(s, ws);
    const back = await nine();
    assert.equal(back.subjects.find((y) => y.address === own)!.label, "World 1");
    assert.equal(applyEdits(back, ws.applied).subjects.find((y) => y.address === own)!.label, "World 1");
    assert.equal(JSON.stringify(sol), before, "the pack is as it was");
  } finally {
    await k.close();
  }
});
