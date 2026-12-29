// SF1: from a face to the flow behind it (`whyFace`), and the pack's own walk and introduction.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkIntroduction, facesHere, packIntros, spellOn, strongest, whyFace, type FlowDoc } from "../src/index.ts";

const pack = JSON.parse(readFileSync(new URL("../../../store-packs/ships-with-faces/pack.json", import.meta.url), "utf8"));
const flow = pack.provides.flows[0] as FlowDoc;
const faces = facesHere([pack])!;
const k = { flows: () => [flow.id], flowDoc: (id: string) => (id === flow.id ? { doc: flow } : undefined) };
const hot = { "craft.heating": 8e5, "craft.height": 6e4, "craft.falling_speed": 300, "craft.felt_g": 4, "craft.propellant_left": 1, "craft.arrived": 0, "craft.damage": 0 };

test("a face opens its flow at the rule its strongest feeling comes from, with that moment's readings", () => {
  const why = whyFace(k, faces, "terrified", hot)!;
  assert.equal(why.flow, flow.id);
  assert.equal(why.node, "fright");
  assert.equal(why.ref.start, "craft.drawn");
  assert.deepEqual(why.ref.inputs.heating, { value: 8e5, unit: "w_m2" });
  assert.deepEqual(Object.keys(why.ref.inputs).sort(), flow.inputs.map((i) => i.name).sort());
  assert.equal(whyFace(k, faces, null, hot)!.flow, flow.id, "a calm face opens it too");
  assert.equal(whyFace({ flows: () => [], flowDoc: () => undefined }, faces, "terrified", hot), null);
});

test("the strongest feeling is named with its face, and a face is known by the moment it began", () => {
  assert.deepEqual(strongest({ "feeling.fright": 1, "feeling.strain": 0.42 }, faces), { feeling: "feeling.fright", level: 1, face: "terrified" });
  assert.deepEqual(spellOn([{ from_s: 0, face: "asleep" }, { from_s: 60, face: "terrified" }], 90), { from_s: 60, face: "terrified" });
});

test("the pack introduces itself with a walk, and every number of its rules is on the flow", () => {
  assert.deepEqual(checkIntroduction(pack.provides.other.introduction), []);
  assert.equal(packIntros([pack], new Set(["sol"]))[0]!.walk?.id, "why-this-face");
  for (const n of flow.nodes) {
    const b = pack.provides.formulas[0].atoms.find((a: { id: string }) => a.id === n.atom);
    assert.deepEqual(n.params ?? {}, Object.fromEntries(b.params.map((p: { param: string; default: number }) => [p.param, p.default])), n.id);
  }
});
