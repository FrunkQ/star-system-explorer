// Wireframe looks, one module (WF1; design section 13's check): edges counted on a cube (12, no diagonals); Flat and
// Flat lit fill the faces under the edges (so a back edge is hidden); Vector puts its dots on the edge ends and adds
// light; the SVG form gives the same four looks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AdditiveBlending, BoxGeometry, LineSegments, Mesh, MeshLambertMaterial, Points, SphereGeometry } from "three";
import { wireEdges, wireLines, wireMesh, wireSvg, wireGround, VECTOR_GROUND, WIRE_KEEP } from "../src/wire-look.ts";

const parts = (g: { children: unknown[] }) => ({
  fills: g.children.filter((c) => c instanceof Mesh) as Mesh[],
  lines: g.children.filter((c) => c instanceof LineSegments) as LineSegments[],
  dots: g.children.filter((c) => c instanceof Points) as Points[],
});

test("a cube's edges are its twelve, never the faces' diagonals, and are built once", () => {
  const cube = new BoxGeometry(1, 1, 1);
  const e = wireEdges(cube);
  assert.equal(e.getAttribute("position").count / 2, 12);
  assert.equal(wireEdges(cube), e, "cached per shape");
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
  assert.equal(p.dots[0]!.geometry.getAttribute("position").count, 24, "two ends for each of 12 edges: three dots a corner");
  assert.equal((p.lines[0]!.material as { blending: number }).blending, AdditiveBlending);
  assert.equal(wireGround("vector", "#f4efe4"), VECTOR_GROUND);
  assert.equal(wireGround("flat", "#f4efe4"), "#f4efe4");
});

test("polylines: closed orbits close; Vector dots only a short shape's corners, never a smooth orbit's steps", () => {
  const sq = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]] as [number, number, number][];
  const g = wireLines([sq], "vector", "#ffffff", "#000000", true);
  assert.equal(parts(g).lines[0]!.geometry.getAttribute("position").count, 8);
  assert.equal(parts(g).dots.length, 1);
  const orbit = Array.from({ length: 64 }, (_, i) => [Math.cos(i / 10), Math.sin(i / 10), 0] as [number, number, number]);
  assert.equal(parts(wireLines([orbit], "vector", "#ffffff", "#000000", true)).dots.length, 0);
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
