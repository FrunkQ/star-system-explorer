// Wireframe looks, one module (WF1; design section 13's check): edges counted on a cube (12, no diagonals); Flat and
// Flat lit fill the faces under the edges (so a back edge is hidden); Vector puts its dots on the edge ends and adds
// light; the SVG form gives the same four looks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AdditiveBlending, BoxGeometry, LineSegments, Mesh, MeshLambertMaterial, Points, SphereGeometry, Sprite } from "three";
import { cellsOf, coarserGrid, wireEdges, wireQuadEdges, wireLines, wireMesh, wireSvg, wireGround, VECTOR_GROUND, WIRE_KEEP } from "../src/wire-look.ts";

const parts = (g: { children: unknown[] }) => ({
  fills: g.children.filter((c) => c instanceof Mesh) as Mesh[],
  lines: g.children.filter((c) => c instanceof LineSegments) as LineSegments[],
  dots: g.children.filter((c) => c instanceof Points || (c instanceof Sprite && c.userData.wireSpots)) as (Points | Sprite)[],
});
/** How many places a set of dots marks: a Points' vertices, or the spots a sprite is drawn at. */
const marks = (d: Points | Sprite) => (d instanceof Sprite ? d.count : d.geometry.getAttribute("position").count);

test("a cube's edges are its twelve, never the faces' diagonals, and are built once", () => {
  const cube = new BoxGeometry(1, 1, 1);
  const e = wireEdges(cube);
  assert.equal(e.getAttribute("position").count / 2, 12);
  assert.equal(wireEdges(cube), e, "cached per shape");
});

test("a grid drawn with fewer cells covers the same ground, keeps a hole's edge where it was, and has no diagonals", () => {
  const n = 8; // seven cells a side, so the last block of two is one wide
  const index: number[] = [];
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      if (i === 2 && j === 2) continue;
      const a = j * n + i;
      index.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
    }
  const area = (t: ArrayLike<number>) => {
    let sum = 0;
    for (let k = 0; k < t.length; k += 3) {
      const p = [t[k]!, t[k + 1]!, t[k + 2]!].map((v) => [v % n, Math.floor(v / n)]);
      const two = (p[1]![0]! - p[0]![0]!) * (p[2]![1]! - p[0]![1]!) - (p[2]![0]! - p[0]![0]!) * (p[1]![1]! - p[0]![1]!);
      assert.ok(two > 0, "every face looks up");
      sum += two / 2;
    }
    return sum;
  };
  const g = coarserGrid(index, n, 2);
  assert.equal(area(g.faces), 48);
  // Fifteen whole blocks of two halves, and the three cells left of the one with the hole.
  assert.equal(g.faces.length / 3, 2 * (15 + 3));
  for (let k = 0; k < g.rows.length; k += 2) {
    const [a, b] = [g.rows[k]!, g.rows[k + 1]!];
    assert.ok(a % n === b % n || Math.floor(a / n) === Math.floor(b / n), "a row or a column");
  }
  assert.equal(area(coarserGrid(index, n, 1).faces), 48);
});

test("a grid knows how far apart its lines lie at each corner, fine where it is fine and coarse where it is coarse", () => {
  // Three columns, the second four times as wide as the first.
  const xs = [0, 1, 5];
  const positions = [0, 1].flatMap((y) => xs.flatMap((x) => [x, y, 0]));
  const index = [0, 1, 3, 1, 4, 3, 1, 2, 4, 2, 5, 4];
  const c = cellsOf(positions, wireQuadEdges(positions, index));
  assert.deepEqual([...c].map((v) => Math.round(v * 100) / 100), [1, 2, 2.5, 1, 2, 2.5]);
});

test("a sphere keeps its rows and columns but drops the quads' diagonals", () => {
  const s = new SphereGeometry(1, 12, 6);
  const n = wireEdges(s).getAttribute("position").count / 2;
  // 12 meridians of 6 segments, 5 parallels of 12: 72 + 60 edges; with diagonals it would be ~48 more.
  assert.equal(n, 12 * 6 + 5 * 12);
});

test("Lines: edges only, see-through", () => {
  const p = parts(wireMesh(new BoxGeometry(), "lines", "#336699", "#f4efe4"));
  assert.equal(p.fills.length, 0);
  assert.equal(p.lines.length, 1);
  assert.equal(p.dots.length, 0);
  assert.ok(p.lines[0]!.userData[WIRE_KEEP], "a view's per-frame clean-up leaves the cached edges alone");
});

test("Flat and Flat lit: faces under the edges hide what is behind; Flat lit shades each face flat", () => {
  const f = parts(wireMesh(new BoxGeometry(), "flat", "#336699", "#f4efe4"));
  assert.equal(f.fills.length, 1);
  assert.equal(f.lines.length, 1);
  const fm = f.fills[0]!.material as { color: { getHexString(): string }; polygonOffset: boolean };
  assert.equal(`#${fm.color.getHexString()}`, "#f4efe4", "Flat fills in the ground's colour");
  assert.ok(fm.polygonOffset, "faces sit behind their own edges");
  const l = parts(wireMesh(new BoxGeometry(), "flat-lit", "#336699", "#f4efe4"));
  assert.ok(l.fills[0]!.material instanceof MeshLambertMaterial);
  assert.ok((l.fills[0]!.material as MeshLambertMaterial).flatShading, "one tone per face");
});

test("Vector: edges added as light, with a dot on every edge end (so corners, where three meet, glow brightest)", () => {
  const cube = new BoxGeometry();
  const p = parts(wireMesh(cube, "vector", "#336699", "#f4efe4"));
  assert.equal(p.dots.length, 1);
  assert.equal(marks(p.dots[0]!), 8, "one spot at each of the cube's 8 corners, where three edges meet");
  assert.equal((p.lines[0]!.material as { blending: number }).blending, AdditiveBlending);
  assert.equal(wireGround("vector", "#f4efe4"), VECTOR_GROUND);
  assert.equal(wireGround("flat", "#f4efe4"), "#f4efe4");
});

test("Vector's apexes glow (Alex 7 Dec: the mock-up's bright spots): a soft round spot, hotter than the stroke", async () => {
  const { LineBasicMaterial } = await import("three");
  const p = parts(wireMesh(new BoxGeometry(), "vector", "#336699", "#f4efe4"));
  const spot = p.dots[0]!.material as unknown as { size: number; map: { image: unknown } | null; color: { r: number; g: number; b: number }; blending: number };
  assert.ok(p.dots[0] instanceof Sprite, "a sprite per apex: the WebGPU renderer draws a Points one pixel across whatever its size");
  const line = p.lines[0]!.material as InstanceType<typeof LineBasicMaterial>;
  assert.ok(spot.size >= 8, `a spot is a glow, not a pixel: ${spot.size} px`);
  assert.ok(spot.map, "the spot has its soft round shape");
  const img = spot.map!.image as { data: Uint8Array; width: number };
  const n = img.width;
  const alpha = (x: number, y: number) => img.data[(y * n + x) * 4 + 3]!;
  assert.equal(alpha(n / 2, n / 2), 255, "a full bright core");
  assert.equal(alpha(0, 0), 0, "nothing past the halo: round, not square");
  assert.ok(alpha(n / 2, n / 2) > alpha(Math.round(n * 0.8), n / 2) && alpha(Math.round(n * 0.8), n / 2) > 0, "a halo that falls off");
  const lum = (c: { r: number; g: number; b: number }) => c.r + c.g + c.b;
  assert.ok(lum(spot.color) > lum(line.color) + 0.3, "the spot burns hotter than its stroke");
  assert.equal(spot.blending, AdditiveBlending, "spots add up where edges meet");
  const v = wireSvg("vector", { ground: "#f4efe4", line: "#336699" });
  assert.match(v.dot.filter ?? "", /drop-shadow/, "SVG views glow their spots too");
  assert.equal(wireSvg("lines", { ground: "#f4efe4", line: "#336699" }).dot.filter, undefined);
});

test("polylines: closed orbits close; Vector dots only a short shape's corners, never a smooth orbit's steps", () => {
  const sq = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]] as [number, number, number][];
  const g = wireLines([sq], "vector", "#ffffff", "#000000", true);
  assert.equal(parts(g).lines[0]!.geometry.getAttribute("position").count, 8);
  assert.equal(parts(g).dots.length, 1);
  const orbit = Array.from({ length: 64 }, (_, i) => [Math.cos((i / 64) * 2 * Math.PI), Math.sin((i / 64) * 2 * Math.PI), 0] as [number, number, number]);
  assert.equal(parts(wireLines([orbit], "vector", "#ffffff", "#000000", true)).dots.length, 0);
  assert.equal(marks(parts(g).dots[0]!), 4, "a square's four corners");
  // An open line: its two ends; a smooth arc between them has no apex.
  const arc = Array.from({ length: 30 }, (_, i) => [Math.cos(i / 20), Math.sin(i / 20), 0] as [number, number, number]);
  assert.equal(marks(parts(wireLines([arc], "vector", "#ffffff", "#000000")).dots[0]!), 2);
});

test("the SVG form: no fill for Lines and Vector, ground for Flat, shaded tone for Flat lit; Vector screens", () => {
  const ink = { ground: "#f4efe4", line: "#336699" };
  assert.equal(wireSvg("lines", ink).face().fill, "none");
  assert.equal(wireSvg("flat", ink).face().fill, "#f4efe4");
  const lit = wireSvg("flat-lit", ink);
  assert.notEqual(lit.face(0).fill, lit.face(1).fill, "a face turned away is darker");
  const v = wireSvg("vector", ink);
  assert.equal(v.blend, "screen");
  assert.equal(v.ground, VECTOR_GROUND);
  assert.ok(v.dot.r > wireSvg("lines", ink).dot.r);
});

test("a grid's own lines: rows and columns kept, each quad's diagonal dropped, the rim kept", async () => {
  const { wireQuadEdges } = await import("../src/wire-look.ts");
  // A 3 by 3 grid of vertices (2 by 2 quads), cells 1 by 2 (not square: the diagonal is still the longest side).
  const pos: number[] = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) pos.push(i, 2 * j, 0);
  const idx: number[] = [];
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const a = j * 3 + i;
    idx.push(a, a + 1, a + 4, a, a + 4, a + 3);
  }
  const e = wireQuadEdges(pos, idx);
  assert.equal(e.length / 2, 12, "3 rows of 2 and 3 columns of 2: 12 edges, no diagonals");
});
