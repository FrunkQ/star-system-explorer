import { strict as assert } from "node:assert";
import { test } from "node:test";
import { BufferGeometry, Mesh, MeshBasicMaterial, Object3D } from "three";
import { farFirst, keepShapes, nearFirst } from "../src/kept-shapes.ts";

const gone = (x: Object3D) => {
  let n = 0;
  (x as unknown as { addEventListener(t: string, f: () => void): void }).addEventListener("dispose", () => n++);
  return () => n;
};

test("a shape drawn again with its material is the same one, standing where it is put", () => {
  const kept = keepShapes();
  const [a, b] = [new BufferGeometry(), new BufferGeometry()];
  const mat = new MeshBasicMaterial();
  const first = kept.mesh(a, mat);
  first.position.set(1, 2, 3);
  first.scale.setScalar(4);
  first.renderOrder = 2;
  first.visible = false;
  first.material = new MeshBasicMaterial();
  first.userData.dots = true;
  first.add(new Object3D());
  kept.drawn();
  const next = kept.mesh(b, mat);
  assert.equal(next, first);
  assert.equal(next.geometry, b);
  assert.equal(next.material, mat);
  assert.deepEqual([next.position.length(), next.scale.x, next.renderOrder, next.visible, next.children.length, next.userData.dots], [0, 1, 0, true, 0, undefined]);
  assert.notEqual(kept.mesh(a, mat), first, "two at once are two");
});

test("what a frame did not use is let go, but for one a material, and all of it with the material", () => {
  const kept = keepShapes();
  const mat = new MeshBasicMaterial();
  const g = new BufferGeometry();
  const [one, two] = [kept.mesh(g, mat), kept.mesh(g, mat)];
  const [oneGone, twoGone] = [gone(one), gone(two)];
  kept.drawn();
  assert.equal(kept.size, 2);
  kept.drawn();
  assert.deepEqual([kept.size, oneGone(), twoGone()], [1, 0, 1]);
  mat.dispose();
  assert.deepEqual([kept.size, oneGone()], [0, 1]);
});

test("a mesh, a line and a sprite of one material are kept apart", () => {
  const kept = keepShapes();
  const mat = new MeshBasicMaterial();
  const g = new BufferGeometry();
  const had = [kept.mesh(g, mat), kept.line(g, mat), kept.sprite(mat)];
  kept.drawn();
  assert.deepEqual([kept.line(g, mat), kept.sprite(mat), kept.mesh(g, mat)], [had[1], had[2], had[0]]);
});

test("two at one place are drawn in the order they were put there, however old each is", () => {
  const kept = keepShapes();
  const [air, clouds] = [new MeshBasicMaterial(), new MeshBasicMaterial()];
  const g = new BufferGeometry();
  // The air is there first; the clouds arrive a frame later and are put in before it.
  kept.mesh(g, air);
  kept.drawn();
  const c = kept.mesh(g, clouds);
  const a = kept.mesh(g, air);
  const at = (object: Mesh, z = 1) => ({ groupOrder: 0, renderOrder: 1, z, id: object.id, object });
  assert.ok(a.id < c.id);
  for (const by of [nearFirst, farFirst]) assert.deepEqual([at(a), at(c)].sort(by).map((x) => x.object), [c, a]);
  assert.deepEqual([at(c, 1), at(a, 2)].sort(farFirst).map((x) => x.object), [a, c]);
});
