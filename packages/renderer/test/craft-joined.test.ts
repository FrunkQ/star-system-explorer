// The packs' craft as they are drawn (HC12): nothing on one hangs in space beside it, and nothing covers a window.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { partShapes } from "../src/builder-shapes.ts";
import { formOf, formPieces } from "../src/part-form.ts";
import { packDesigns } from "../src/index.ts";
import { placeBuild } from "../src/ship-build.ts";
import type { Part, PartsPalette } from "../../ui-contract/src/index.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
const SPACE_OPERA = json("packs/space-opera/pack.json");
const PACKS = ["packs/base-parts", "store-packs/spaceflight-parts", "store-packs/starship-parts", "store-packs/for-all-mankind-parts", "store-packs/paper-spacecraft"].map((p) => json(`${p}/pack.json`));
const HELD = ["craft-parts", "parts", "rockets"].flatMap((f) => json(`store-packs/spaceflight-parts/builds/${f}.json`).parts as Part[]);
const PALETTE = { ...PACKS[0].provides.other.palette, parts: [...[...PACKS, SPACE_OPERA].flatMap((p) => p.provides?.other?.palette?.parts ?? []), ...HELD] } as PartsPalette;

type P3 = [number, number, number];
/** The pieces of a craft that touch no other: each run of joined triangles is put in cells, and cells that touch are one. */
function loose(design: ReturnType<typeof packDesigns>[number]): string[] {
  const runs: { part: string; tris: [P3, P3, P3][] }[] = [];
  let reach = 0;
  const root = (of: number[], a: number) => {
    while (of[a] !== a) a = of[a] = of[of[a]!]!;
    return a;
  };
  for (const q of placeBuild(design.build, PALETTE).placed)
    for (const { geometry: g } of partShapes(q, 16)) {
      const [p, ix] = [g.attributes.position!, g.index];
      const [ids, of, tris] = [new Map<string, number>(), [] as number[], [] as { c: [P3, P3, P3]; k: number }[]];
      for (let t = 0; t < (ix ? ix.count : p.count); t += 3) {
        const c = [0, 1, 2].map((k) => (ix ? ix.getX(t + k) : t + k)).map((i): P3 => [p.getX(i), p.getY(i), p.getZ(i)]) as [P3, P3, P3];
        const ks = c.map((v) => {
          const k = v.map((x) => Math.round(x * 2000)).join();
          if (!ids.has(k)) ids.set(k, of.length), of.push(of.length);
          return ids.get(k)!;
        });
        of[root(of, ks[0]!)] = root(of, ks[1]!);
        of[root(of, ks[1]!)] = root(of, ks[2]!);
        tris.push({ c, k: ks[0]! });
        for (const v of c) reach = Math.max(reach, Math.hypot(...v));
      }
      const by = new Map<number, [P3, P3, P3][]>();
      for (const { c, k } of tris) by.set(root(of, k), [...(by.get(root(of, k)) ?? []), c]);
      for (const ts of by.values()) runs.push({ part: q.key, tris: ts });
    }
  const cell = Math.max(0.03, reach / 200);
  const cells = new Map<number, number>();
  const of = runs.map((_, i) => i);
  const [Y, X] = [8192, 8192 * 8192];
  runs.forEach(({ tris }, i) => {
    for (const [a, b, c] of tris) {
      const long = Math.max(...[[a, b], [a, c], [b, c]].map(([p, q]) => Math.hypot(p![0] - q![0], p![1] - q![1], p![2] - q![2])));
      const n = Math.min(400, Math.max(1, Math.ceil((1.2 * long) / cell)));
      for (let u = 0; u <= n; u++)
        for (let w = 0; w <= n - u; w++) {
          const [x, y, z] = [0, 1, 2].map((k) => Math.floor((a[k]! + ((b[k]! - a[k]!) * u + (c[k]! - a[k]!) * w) / n) / cell) + 4096);
          const k = x! * X + y! * Y + z!;
          const had = cells.get(k);
          if (had === undefined) cells.set(k, i);
          else of[root(of, i)] = root(of, had);
        }
    }
  });
  for (const [k, i] of cells) for (const d of [1, Y, X]) if (cells.has(k + d)) of[root(of, i)] = root(of, cells.get(k + d)!);
  const groups = new Map<number, { parts: Set<string>; tris: number }>();
  runs.forEach((r, i) => {
    const g = groups.get(root(of, i)) ?? { parts: new Set(), tris: 0 };
    groups.set(root(of, i), g);
    g.parts.add(r.part);
    g.tris += r.tris.length;
  });
  return [...groups.values()].sort((a, b) => b.tris - a.tris).slice(1).map((g) => [...g.parts].join("+"));
}

test("nothing on a named craft hangs in space beside it", () => {
  // The bases stand on the ground, not on each other; the small satellites (craft-d...) are plain stand-ins with no shape of their own.
  const land = /base|site|valley|zvezda|jamestown|goldilocks|kuznetsov|bravo|elevator|chollima|korolev/;
  // Left: plain parts not yet given a shape (the LK's frame, BOR-4's fin), a magazine inside its hull, a truss that touches only at its corners, and engines inside a skirt.
  const known: Record<string, string[]> = { lk: ["frame", "engine"], "bor-4": ["p4"], "sse.starship-parts.dunlin": ["magazine"], "starship-v3": ["ship-sea"], "fan.for-all-mankind-parts.phoenix-1994": ["tanks"], "fan.for-all-mankind-parts.hermes-lander": ["camera"] };
  let seen = 0;
  const wrong: string[] = [];
  for (const d of packDesigns(PACKS.slice(1))) {
    if (land.test(d.id) || d.id.startsWith("craft-d")) continue;
    seen++;
    for (const g of loose(d)) if (!known[d.id]?.some((k) => g.split("+").some((x) => x.startsWith(k)))) wrong.push(`${d.id}: ${g}`);
  }
  assert.ok(seen >= 60, `${seen} craft looked at`);
  assert.deepEqual(wrong, []);
});

test("nor anything on the vehicles bases park (GV5)", () => {
  const own = new Set([PACKS[0], SPACE_OPERA].flatMap((p) => p.provides.other.base_vehicles.map((v: { id: string }) => v.id)));
  const wrong = packDesigns([PACKS[0], SPACE_OPERA]).filter((d) => own.has(d.id)).flatMap((d) => loose(d).map((g) => `${d.id}: ${g}`));
  assert.ok(own.size > 15);
  assert.deepEqual(wrong, []);
});

test("no hull comes through a window: from outside, its glass is seen first", () => {
  const parts = [...HELD, ...(PACKS[3].provides.other.palette.parts as Part[])].filter((p) => formOf(p)?.details?.some((d) => d.kind === "window") && formOf(p)!.bodies.some((b) => b.outline || b.sides));
  assert.ok(parts.length >= 4, `${parts.length} many-sided hulls with windows`);
  const covered: string[] = [];
  for (const p of parts) {
    const f = formOf(p)!;
    f.details!.forEach((d, i) => {
      const hull = f.bodies[d.on]!;
      if (d.kind !== "window" || !(hull.outline || hull.sides)) return;
      // The hull and this window alone, its glass a material of its own.
      const pieces = formPieces({ ...f, bodies: [hull], details: [...f.details!.filter((x, k) => k !== i && x.on === d.on && x.kind === "band").map((x) => ({ ...x, on: 0 })), { ...d, on: 0, material: "test-glass" }] }, p.shape, 36);
      const meshes = pieces.map((q) => Object.assign(new Mesh(q.geometry, new MeshBasicMaterial({ side: DoubleSide })), { name: q.material ?? "" }));
      const g = pieces.find((q) => q.material === "test-glass")!.geometry.attributes;
      for (let t = 0; t < g.position!.count; t += 3) {
        const at = new Vector3();
        for (let k = 0; k < 3; k++) at.add(new Vector3().fromBufferAttribute(g.position! as never, t + k));
        at.divideScalar(3);
        const n = new Vector3().fromBufferAttribute(g.normal! as never, t);
        const first = new Raycaster(at.clone().addScaledVector(n, 0.5), n.clone().negate()).intersectObjects(meshes)[0];
        if (first?.object.name !== "test-glass") return void covered.push(`${p.id}: window ${i + 1}, by ${(0.5 - (first?.distance ?? 0)).toFixed(3)} m`);
      }
    });
  }
  assert.deepEqual(covered, []);
});
