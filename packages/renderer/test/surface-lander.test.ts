// LR7: the lander drawn (surface-lander.ts) puts its pads where its rest (lander-rest.ts) says: on the drawn ground,
// turned to its plane, each leg let out or in to its pad. Its own three.js turn, checked against the ground.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3, type CylinderGeometry, type LineSegments, type Material, type Mesh } from "three";
import { vec4 } from "three/tsl";
import { readFileSync } from "node:fs";
import { createLander } from "../src/surface-lander.ts";
import { standardLivery } from "../src/livery.ts";
import { Library, readLooks } from "../src/materials/library.ts";
import { settle, STOCK_FOOTING, STOCK_LEG } from "../src/lander-rest.ts";

/** A plain hull 20 m tall and 6 m wide on its tail, as triangles. */
const drum = () => {
  const [positions, normals, indices]: [number[], number[], number[]] = [[], [], []];
  for (let k = 0; k <= 24; k++) {
    const [y, z] = [Math.cos((k * Math.PI) / 12), Math.sin((k * Math.PI) / 12)];
    for (const x of [0, 20]) positions.push(x, 3 * y, 3 * z), normals.push(0, y, z);
    if (k) indices.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k, 2 * k - 1, 2 * k + 1);
  }
  return { positions, normals, indices };
};

test("any craft that comes down through air wears armour, tiles, soot, a stripe and a number that fit it", () => {
  const l = standardLivery("Kestrel", drum(), "tail");
  assert.equal(l.plate, "armour-plate");
  assert.equal(l.tiles, "armour-tiles");
  assert.ok(Math.abs(l.soot_m! - 6) < 1e-9, "30% of 20 m");
  assert.match(l.number!.digits, /^[0-9]{2}$/);
  const [x, high] = [l.number!.at[0], l.number!.high_m];
  assert.ok(x - high / 2 > 0 && x + high / 2 < 20 && high <= 0.75 * 3, "on its side");
  for (const b of l.bands!) assert.ok(b.x![0] > x + high / 2 && b.x![1] <= 20, "the bands clear the number");
  assert.deepEqual(standardLivery("Kestrel", drum(), "tail"), l, "it keeps its number");
  assert.notDeepEqual(standardLivery("Merlin", drum(), "tail").number, l.number);
});

test("a design's own look wins over the standard one, field by field", () => {
  const own = standardLivery("Kestrel", drum(), "tail", { soot_m: 0, bands: [] });
  assert.equal(own.soot_m, 0);
  assert.deepEqual(own.bands, []);
  assert.equal(own.plate, "armour-plate");
  assert.ok(own.number);
});

test("the stock lander puts the livery on after coming through air, and takes it off again", () => {
  const pack = JSON.parse(readFileSync(new URL("../../../packs/base-ships/pack.json", import.meta.url), "utf8"));
  const library = new Library(readLooks(pack.provides.other));
  const lander = createLander({ lit: (a) => vec4(a, 1), glow: (r) => vec4(r, 1), lamp: (r) => vec4(r, 1), ink: vec4(0, 0, 0, 1), wire: { ink: vec4(0, 0, 0, 1), flat: vec4(1, 1, 1, 1), lit: vec4(1, 1, 1, 1) } });
  const wearing = () => {
    let n = 0;
    lander.group.traverse((o) => void (n += (o as Mesh).geometry?.attributes["facing"] && (o as Mesh).material !== plain ? 1 : 0));
    return n;
  };
  const pose = { at_m: [0, 0] as [number, number], ground_m: 0, heading_deg: 0, height_m: 4, lights: false };
  lander.set(pose);
  lander.place([0, 0, 0], "true");
  const plain = ((lander.group.children[0] as { children: unknown[] }).children[0] as Mesh).material;
  assert.equal(wearing(), 0);
  lander.set({ ...pose, dress: { library, name: "Crew capsule" } });
  lander.place([0, 0, 0], "true");
  assert.equal(wearing(), 2);
  lander.set(pose);
  lander.place([0, 0, 0], "true");
  assert.equal(wearing(), 0);
  lander.dispose();
});

test("the drawn lander's pads sit on the ground it settled on, at any heading", () => {
  const lander = createLander({ lit: (a) => vec4(a, 1), glow: (r) => vec4(r, 1), lamp: (r) => vec4(r, 1), ink: vec4(0, 0, 0, 1), wire: { ink: vec4(0, 0, 0, 1), flat: vec4(1, 1, 1, 1), lit: vec4(1, 1, 1, 1) } });
  // A 19 degree slope falling to the south-east, with ripples a pad's width across.
  const ground = (x: number, y: number) => 5 + Math.tan(0.33) * (0.8 * x - 0.6 * y) + 0.08 * Math.sin(1.7 * x + 0.4 * y);
  for (const heading of [0, 72]) {
    const H = 4;
    const r = settle(STOCK_FOOTING, H, heading, [1, 2], ground);
    lander.set({ at_m: r.at_m, ground_m: r.base_m, slope: r.slope, legs_m: r.legs_m, heading_deg: heading, height_m: H, lights: false });
    lander.place([0, 0, 0], "true");
    lander.group.updateMatrixWorld(true);
    const pads: Vector3[] = [];
    lander.group.traverse((o) => {
      const g = (o as Mesh).geometry as CylinderGeometry | undefined;
      // A pad's underside centre: half its thickness below its middle, along its own axis (y before its turn upright).
      if (g?.parameters?.radiusTop === STOCK_LEG.pad) pads.push(new Vector3(0, (-STOCK_LEG.pad * 0.3) / 2, 0).applyMatrix4(o.matrixWorld));
    });
    assert.equal(pads.length, 4);
    for (const p of pads) assert.ok(Math.abs(p.z - ground(p.x, p.y)) < 0.01, `heading ${heading}: pad at ${p.z.toFixed(3)} m over ground ${ground(p.x, p.y).toFixed(3)} m`);
  }
  lander.dispose();
});

test("in Wireframe the lander shows its edges, filled where the look hides what is behind, and True puts its paint back", () => {
  const lander = createLander({ lit: (a) => vec4(a, 1), glow: (r) => vec4(r, 1), lamp: (r) => vec4(r, 1), ink: vec4(0, 0, 0, 1), wire: { ink: vec4(0, 0, 0, 1), flat: vec4(1, 1, 1, 1), lit: vec4(1, 1, 1, 1) } });
  lander.set({ at_m: [0, 0], ground_m: 0, heading_deg: 0, height_m: 5, lamp_m: 0, lamp_rgb: [0, 0, 0] } as unknown as Parameters<typeof lander.set>[0]);
  const shown = () => {
    const out = { lines: 0, faces: 0 };
    lander.group.traverseVisible((o) => {
      const m = (o as Mesh).material as Material | undefined;
      if ((o as LineSegments).isLineSegments) out.lines++;
      else if ((o as Mesh).isMesh && m!.visible) out.faces++;
    });
    return out;
  };
  lander.place([0, 0, 0], "true");
  const before = shown();
  assert.equal(before.lines, 0);
  lander.place([0, 0, 0], "wireframe", null, false, { look: "lines" });
  assert.deepEqual([shown().faces, shown().lines > 0], [0, true]);
  lander.place([0, 0, 0], "wireframe", null, false, { look: "flat", detail: 0 });
  assert.ok(shown().faces > 0 && shown().lines > 0);
  lander.place([0, 0, 0], "true");
  assert.deepEqual(shown(), before);
  lander.dispose();
});

test("a lander wears the face it is given, in True alone, and takes it off again", () => {
  const paint = { lit: (a: never) => vec4(a, 1), glow: (r: never) => vec4(r, 1), lamp: (r: never) => vec4(r, 1), ink: vec4(0, 0, 0, 1), wire: { ink: vec4(0, 0, 0, 1), flat: vec4(1, 1, 1, 1), lit: vec4(1, 1, 1, 1) } } as unknown as Parameters<typeof createLander>[0];
  const l = createLander(paint);
  const sheets = () => l.group.children.filter((o) => (o as Mesh).geometry?.getAttribute("face"));
  const stood = { at_m: [0, 0] as [number, number], ground_m: 0, heading_deg: 0, height_m: 4, lights: false };
  l.set(stood);
  assert.equal(sheets().length, 0);
  const face = { wear: { style: "cartoon" as const } };
  l.set({ ...stood, face });
  assert.equal(sheets().length, 3, "one to each side it is watched from, and one on the shield it falls on");
  assert.ok(sheets().every((o) => o.userData["glows"]), "paint throws no shadow");
  const first = sheets()[0];
  l.set({ ...stood, face });
  assert.equal(sheets()[0], first, "the same face is not made again");
  l.place([0, 0, 0], "wireframe");
  assert.ok(sheets().every((o) => !o.visible));
  l.place([0, 0, 0], "true");
  const seen = () => sheets().map((o) => o.visible);
  assert.deepEqual(seen(), [true, true, false]);
  // Falling base first its face is in the fire; under its parachute it is back on its sides.
  const flight = { up: [0, 0, 1] as [number, number, number], legs_out: false, chute_m: 0, face: [1, 0.3, 0.1] as [number, number, number], sheath: [1, 0.3, 0.1] as [number, number, number], flame: [0, 0, 0] as [number, number, number], t_s: 1 };
  l.set({ ...stood, face, flight });
  assert.deepEqual(seen(), [false, false, true]);
  // Whichever way it heads, its brow is towards the sky.
  for (const heading_deg of [0, 70, 200]) {
    l.set({ ...stood, heading_deg, face, flight: { ...flight, up: [-0.8, 0.5, 0.33] } });
    const brow = new Vector3(0, 1, 0).applyQuaternion(sheets()[2]!.quaternion).applyQuaternion(l.group.quaternion);
    const side = new Vector3(1, 0, 0).applyQuaternion(sheets()[2]!.quaternion).applyQuaternion(l.group.quaternion);
    assert.ok(brow.z > 0.9 && Math.abs(side.z) < 1e-6, `at ${heading_deg}: ${brow.z} ${side.z}`);
  }
  l.set({ ...stood, face, flight: { ...flight, chute_m: 9 } });
  assert.deepEqual(seen(), [true, true, false]);
  l.set(stood);
  assert.equal(sheets().length, 0);
  l.dispose();
});
