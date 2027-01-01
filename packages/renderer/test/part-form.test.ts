// Parts with a shape of their own (sse.form/1, HC10). Checks: the shared format cases (tests/formats/sse.form-1.json); every
// form a pack ships is well made, names only surfaces the library has, stays within its budget of triangles and near its
// part's own size; a stretched part keeps its surfaces' metres; a wing keeps its top up on both sides; and the ground view
// hands a formed part over by material, without drawing it twice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Box3, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { checkForm, formOf, formPieces, type PartForm } from "../src/part-form.ts";
import { glyph } from "../src/block-letters.ts";
import { partShapes } from "../src/builder-shapes.ts";
import { builtModel } from "../src/ground-built.ts";
import { Library, readLooks } from "../src/materials/library.ts";
import { placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import type { Part, PartsPalette } from "../../ui-contract/src/index.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
const LIB = new Library(readLooks(json("packs/base-ships/pack.json").provides.other));
const BUILDS = "store-packs/spaceflight-parts/builds";
const PARTS = ["parts", "craft-parts", "rockets"].flatMap((f) => json(`${BUILDS}/${f}.json`).parts as Part[]);
const FORMED = PARTS.filter((p) => formOf(p));
/** The For All Mankind ships' parts: its own, and its dressed copies of the parts packs' (FAM1). */
const FAN = (json("store-packs/for-all-mankind-parts/pack.json").provides.other.palette.parts as Part[]).filter((p) => formOf(p));
/** The Blake's 7 ships' own parts. */
const BLAKES = (json("store-packs/blakes-7/pack.json").provides.other.palette.parts as Part[]).filter((p) => formOf(p));
/** The Paper spacecraft engines and their stores. */
const PAPER = (json("store-packs/paper-spacecraft/pack.json").provides.other.palette.parts as Part[]).filter((p) => formOf(p));
const PALETTE = { parts: PARTS } as PartsPalette;
/** Seen close, on a desktop: what one part of a real craft may cost. */
const MOST_TRIANGLES = 9000;

test("the shared format cases for forms", () => {
  const c = json("tests/formats/sse.form-1.json") as { base: Record<string, unknown>; cases: { name: string; set: Record<string, unknown>; ok?: boolean; error?: string }[] };
  for (const k of c.cases) {
    const f: Record<string, unknown> = structuredClone(c.base);
    for (const [n, v] of Object.entries(k.set)) v === null ? delete f[n] : (f[n] = v);
    const why = checkForm(f);
    if (k.ok) assert.deepEqual(why, [], k.name);
    else assert.ok(why.some((w) => w.includes(k.error!)), `${k.name}: wanted "${k.error}", got ${JSON.stringify(why)}`);
  }
});

test("every shipped form is well made, in the library's surfaces, within its budget and about its part's size", () => {
  assert.ok(FORMED.length >= 100, `${FORMED.length} parts have a form`);
  assert.ok(FAN.length >= 150, `${FAN.length} For All Mankind parts have a form`);
  assert.ok(PAPER.length >= 16, `${PAPER.length} Paper spacecraft parts have a form`);
  for (const p of [...FORMED, ...FAN, ...PAPER, ...BLAKES]) {
    const f = formOf(p)!;
    assert.deepEqual(checkForm(f), [], p.id);
    const pieces = formPieces(f, p.shape, 36);
    const box = new Box3();
    let corners = 0;
    for (const q of pieces) {
      if (q.material) assert.ok(LIB.material(q.material), `${p.id}: no material ${q.material}`);
      const at = q.geometry.attributes.position!;
      corners += at.count;
      for (const a of Object.values(q.geometry.attributes)) for (const v of a.array) if (!Number.isFinite(v)) assert.fail(`${p.id}: a corner is nowhere`);
      q.geometry.computeBoundingBox();
      box.union(q.geometry.boundingBox!);
    }
    assert.ok(corners > 0 && corners / 3 <= MOST_TRIANGLES, `${p.id}: ${corners / 3} triangles`);
    // Its length is the part's, give or take what sticks out (a bell, a boom): never much shorter, but for an engine sunk in its carrier.
    if (p.kind !== "engine") assert.ok(box.max.x - box.min.x > 0.85 * p.shape.length_m, `${p.id}: ${box.max.x - box.min.x} m drawn of ${p.shape.length_m}`);
  }
});

const BOX: PartForm = { format: "sse.form/1", size: { length_m: 1, radius_m: 0.05 }, flat: true, bodies: [{ family: "panel", outline: [[0, 0], [1, 0], [1, 1], [0, 1]], thick_m: 0.004 }] };
test("a form stretched with its part keeps its surface in metres", () => {
  const most = (f: PartForm, size: { length_m: number; radius_m: number }, a: "getX" | "getY") => Math.max(...formPieces(f, size, 12).flatMap((q) => Array.from({ length: q.geometry.attributes.uv!.count }, (_, i) => Math.abs(q.geometry.attributes.uv![a](i)))));
  assert.ok(Math.abs(most(BOX, { length_m: 1, radius_m: 0.05 }, "getY") - 1) < 1e-6);
  assert.ok(Math.abs(most(BOX, { length_m: 3, radius_m: 0.4 }, "getX") - 3) < 1e-6, "three metres along");
  assert.ok(Math.abs(most(BOX, { length_m: 3, radius_m: 0.4 }, "getY") - 8) < 1e-6, "eight metres out");
});

test("a pair of wings keeps the same face up, and a wing across the axis faces along it", () => {
  const wing = { ...PARTS.find((p) => p.id === "sf-panel")!, form: { ...BOX, bodies: [{ ...BOX.bodies[0]!, material: "solar-cells", back: { material: "paint-smooth" } }] } } as Part;
  const parts = [PARTS.find((p) => p.id === "sf-cyl")!, wing, { ...wing, id: "across", shape: { ...wing.shape, look: "flat" } } as Part];
  const facing = (part: string, clock_deg: number) => {
    const { placed } = placeBuild({ format: "sse.build/1", name: "x", parts: [{ key: "b", part: "sf-cyl" }, { key: "w", part, on: "b", place: "hull", along: 0.5, clock_deg, length_m: 2, radius_m: 0.2 }] } as BuildRecipe, { parts } as PartsPalette);
    const n = partShapes(placed.find((q) => q.key === "w")!, 12).find((p) => p.material === "solar-cells")!.geometry.attributes.normal!;
    const sum = [0, 0, 0];
    for (let i = 0; i < n.count; i++) (sum[0]! += n.getX(i)), (sum[1]! += n.getY(i)), (sum[2]! += n.getZ(i));
    return sum.map((v) => Math.round(v / Math.hypot(...sum)) + 0);
  };
  assert.deepEqual(facing("sf-panel", 90), facing("sf-panel", 270));
  assert.deepEqual(facing("sf-panel", 0), facing("sf-panel", 180));
  assert.equal(Math.abs(facing("across", 45)[0]!), 1);
  assert.deepEqual(facing("across", 45), facing("across", 225));
});

test("a formed part keeps its own top facing out wherever it is clocked on a hull", () => {
  const [can, pod] = [PARTS.find((p) => p.id === "cap-dragon2")!, PARTS.find((p) => p.id === "sc-engine-superdraco")!];
  const placed = placeBuild({ format: "sse.build/1", name: "t", parts: [{ key: "can", part: can.id }, ...[0, 45, 135, 270].map((clock_deg) => ({ key: `e${clock_deg}`, part: pod.id, on: "can", place: "hull" as const, along: 0.08, clock_deg }))] } as BuildRecipe, { parts: [can, pod] } as PartsPalette).placed;
  for (const q of placed.filter((x) => x.key !== "can")) {
    const box = new Box3();
    for (const p of partShapes(q, 12)) {
      p.geometry.computeBoundingBox();
      box.union(p.geometry.boundingBox!);
    }
    const [y, z] = [(box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2];
    // Its mouth is set 0.4 m in from the part's middle, which stands on the hull: 2.2 m out, so 1.8 m.
    assert.ok(Math.abs(Math.hypot(y, z) - 1.8) < 0.03, `${q.key} sits ${Math.hypot(y, z).toFixed(2)} m out`);
    assert.ok(Math.abs(Math.sin(Math.atan2(y, z) - (q.built.clock_deg! * Math.PI) / 180)) < 0.02, `${q.key} is on its clock`);
  }
});

test("the ground view gives a formed part once, by material, inside the part's own bounds", () => {
  const build = { format: "sse.build/1", name: "Capsule", parts: [{ key: "c", part: "cap-mercury" }] } as BuildRecipe;
  const plain = builtModel(build, PALETTE)!;
  const made = builtModel(build, PALETTE, {}, 28, { forms: LIB })!;
  assert.ok(plain.indices.length > 0 && !plain.formed, "with no library it is drawn plain");
  assert.equal(made.indices.length, 0, "a formed part is not in the plain mesh too");
  assert.ok(made.formed!.length >= 2);
  assert.equal(new Set(made.formed!.map((f) => f.material)).size, made.formed!.length, "one mesh a material");
  for (const f of made.formed!) for (const v of [f.normals.length, f.colours.length, (f.uvs.length / 2) * 3]) assert.equal(v, f.positions.length);
});

test("block letters: every letter and figure the craft wear is drawn", () => {
  const worn = new Set(FORMED.flatMap((p) => (formOf(p)!.details ?? []).flatMap((d) => (d.kind === "letters" ? [...d.text] : []))));
  assert.ok(worn.size > 8);
  for (const c of worn) if (c !== " ") assert.ok(glyph(c).length > 0, c);
});

test("nothing of the hull shows through a window: a hoop stops at its frame, and a round skin does not bulge through flat glass", () => {
  const f: PartForm = {
    format: "sse.form/1", size: { length_m: 10, radius_m: 5 },
    bodies: [{ family: "hull", stations: [{ x: 0, r: 5 }, { x: 10, r: 5 }] }],
    details: [{ kind: "rib", on: 0, from: 5.3, to: 5.3, n: 1, high_m: 0.06, wide_m: 0.2 }, { kind: "window", on: 0, at: [5, 0], wide_m: 2, high_m: 2.4, frame_m: 0.06, n: 8, step_deg: 45 }],
  };
  const skin = new MeshBasicMaterial({ side: DoubleSide });
  const all = formPieces(f, { length_m: 10, radius_m: 5 }, 96).map((p) => Object.assign(new Mesh(p.geometry, skin), { name: p.material ?? "hull" }));
  const seen = (x: number, deg: number) => {
    const out = new Vector3(0, Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180));
    return new Raycaster(out.clone().multiplyScalar(9).setX(x), out.clone().negate()).intersectObjects(all)[0]!.object.name;
  };
  for (let k = 0; k < 8; k++) for (const x of [-0.8, -0.3, 0.3, 0.6]) for (const c of [-9, -4, 0, 4, 9]) assert.equal(seen(x, k * 45 + c), "glass-dark", `${x} m, clock ${k * 45 + c}`);
  // Between two windows the hoop is still there.
  const hoop = new Raycaster(new Vector3(0.3, 9 * Math.sin(Math.PI / 8), 9 * Math.cos(Math.PI / 8)), new Vector3(0, -Math.sin(Math.PI / 8), -Math.cos(Math.PI / 8))).intersectObjects(all)[0]!;
  assert.ok(Math.hypot(hoop.point.y, hoop.point.z) > 5.04);
});
