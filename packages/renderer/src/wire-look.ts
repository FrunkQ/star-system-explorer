// Wireframe looks, one module (WF1, megastructures design section 13, accepted by Alex 29 Nov 2026: "It should be
// universal"). Every view that draws Wireframe hands its shapes here instead of setting three's `wireframe` flag
// itself, so a ship, a world, a galaxy and the ground all change look together:
//
//   Lines     feature edges only (edges at an angle threshold, so a quad's diagonal is gone), see-through.
//   Vector    the same edges added as light on a dark screen, with a soft bright spot on every edge end (a round core
//             near white with a halo in the ink): where edges meet the spots add up, so apexes glow as on a vector
//             display (the megastructures mock-up's look).
//   Flat      hidden lines removed: faces filled in the ground's colour, edges on top.
//   Flat lit  faces shaded by one light, one tone per face (flat shading), edges on top.
//
// Presentation only: Wireframe is illustrative and carries no lens (Alex, 1 Dec 2026). The look itself is the
// viewer's device preference (ui-contract wire-look.ts). The three.js parts (wireMesh, wireLines, wireDots,
// wireLights) serve every three.js scene; wireSvg gives the same looks to a view drawn in SVG.
import { AdditiveBlending, AmbientLight, BufferGeometry, Color, DataTexture, DirectionalLight, LinearFilter, RGBAFormat, DoubleSide, EdgesGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshLambertMaterial, Points, PointsMaterial, type Material, type Object3D } from "three";
import { InstancedBufferAttribute, Sprite } from "three";
import { PointsNodeMaterial } from "three/webgpu";
import { attribute } from "three/tsl";
import type { WireLook } from "../../ui-contract/src/index.ts";
import type { Vec3 } from "./frames.ts";

export type { WireLook };

/** What a view hands with its look: its ground (the chart's paper), its own line ink, and where Flat lit's one light
 * comes from in the scene's frame (left out: from over the viewer's shoulder, up and to the left). */
export interface WireInk {
  ground: string;
  line: string;
  light?: Vec3;
}

/** The angle between two faces' normals, in degrees, above which their shared edge is drawn. One degree keeps every
 * row of a sphere or a cylinder (a wireframe should show its facets) and drops a flat quad's diagonal. */
export const WIRE_EDGE_DEG = 1;
/** The same for each step of WIRE_DETAILS, few to every one. A round thing keeps the long lines of its sides at
 * all of them (the roundest built, a lamp's mast, turns 11 degrees a side), or it would be ends with nothing between. */
export const WIRE_EDGE_STEPS = [10, 10, 10, 4, WIRE_EDGE_DEG] as const;
/** Vector's screen: near black whatever the theme, as the look is light added to darkness. */
export const VECTOR_GROUND = "#04080a";
/** Flat lit: the share of light from everywhere, so a face turned away is dark but never black. */
export const FLAT_LIT_AMBIENT = 0.35;
/** Flat lit: the default light, in the scene's frame, when the view names none. */
export const FLAT_LIT_FROM: Vec3 = [-0.5, 0.7, 0.6];

/** The ground the look is drawn on: Vector's dark screen, else the view's own. */
export function wireGround(look: WireLook, ground: string): string {
  return look === "vector" ? VECTOR_GROUND : ground;
}

/** An ink as the look draws it: on Vector's dark screen it is lifted toward white so dim chart inks still glow. */
export function wireColour(look: WireLook, colour: string): string {
  if (look !== "vector") return colour;
  const c = new Color(colour);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  return `#${c.setHSL(hsl.h, Math.min(1, hsl.s * 0.9 + 0.1), Math.max(0.62, hsl.l)).getHexString()}`;
}

/** Vector's apex spot: its size on screen in pixels (core and halo together) and how far its colour is lifted from the
 * ink toward white (a vector screen's beam dwells at a corner, so the spot burns hotter than the stroke). */
export const VECTOR_SPOT_PX = 9;
export const VECTOR_SPOT_WHITE = 0.6;
/** A globe smaller than this on screen (radius, pixels) draws its strokes without spots: its corners are too close. */
export const VECTOR_SPOTS_FROM_PX = 40;

/** The apex spot's colour: the ink lifted toward white. */
export function vectorSpotColour(colour: string): string {
  return `#${new Color(wireColour("vector", colour)).lerp(new Color("#ffffff"), VECTOR_SPOT_WHITE).getHexString()}`;
}

/** Vector's spot as a texture: a bright round core falling off into a soft halo (alpha by distance from the centre),
 * made once from numbers, so it needs no canvas. */
let spotTexture: DataTexture | null = null;
export function vectorSpot(): DataTexture {
  if (spotTexture) return spotTexture;
  const n = 32;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2);
      // A core a quarter of the spot across, then a halo falling as the square of the distance left.
      const a = r >= 1 ? 0 : r < 0.25 ? 1 : 0.55 * (1 - (r - 0.25) / 0.75) ** 2;
      const k = (y * n + x) * 4;
      data[k] = data[k + 1] = data[k + 2] = 255;
      data[k + 3] = Math.round(255 * a);
    }
  spotTexture = new DataTexture(data, n, n, RGBAFormat);
  spotTexture.magFilter = spotTexture.minFilter = LinearFilter;
  spotTexture.needsUpdate = true;
  return spotTexture;
}

/** Flat lit's face colour: the ink washed toward the ground, so the shading reads as tone and the edges stay clear. */
export function flatLitFill(colour: string, ground: string): string {
  return `#${new Color(colour).lerp(new Color(ground), 0.45).getHexString()}`;
}

// ---- three.js ----

/** Marks an object the module owns: a view that disposes its per-frame line geometry must leave these alone. */
export const WIRE_KEEP = "wireKeep";
const edgeCache = new WeakMap<BufferGeometry, Map<number, EdgesGeometry>>();
/** A shape's feature edges, built once per geometry and threshold. */
export function wireEdges(geo: BufferGeometry, deg = WIRE_EDGE_DEG): EdgesGeometry {
  let byDeg = edgeCache.get(geo);
  if (!byDeg) edgeCache.set(geo, (byDeg = new Map()));
  let e = byDeg.get(deg);
  if (!e) byDeg.set(deg, (e = new EdgesGeometry(geo, deg)));
  return e;
}
/** Lets go of a shape's cached edges (call when the shape itself is disposed). */
export function disposeWireEdges(geo: BufferGeometry): void {
  edgeCache.get(geo)?.forEach((e) => e.dispose());
  edgeCache.delete(geo);
}

/** Vector: a line that turns by more than this at a joint has an apex there (a smooth orbit's steps never do). */
export const VECTOR_APEX_DEG = 20;

/**
 * Vector's apexes in a set of line segments (pairs of points): every point where a line ends, where lines meet (any
 * count but two), or where one line turns by more than `deg`. Points that coincide (to a millionth of the shape's
 * size) are one joint, so segments in any order are read as the lines they make.
 */
export function wireApexes(seg: ArrayLike<number>, deg = VECTOR_APEX_DEG): Float32Array {
  let span = 0;
  for (let i = 0; i < seg.length; i++) span = Math.max(span, Math.abs(seg[i]!));
  const q = (span || 1) * 1e-6;
  const joints = new Map<string, { at: [number, number, number]; dirs: [number, number, number][] }>();
  const add = (k: number, o: number) => {
    const at: [number, number, number] = [seg[k]!, seg[k + 1]!, seg[k + 2]!];
    const d: [number, number, number] = [seg[o]! - at[0], seg[o + 1]! - at[1], seg[o + 2]! - at[2]];
    const l = Math.hypot(d[0], d[1], d[2]);
    if (l === 0) return;
    const key = `${Math.round(at[0] / q)},${Math.round(at[1] / q)},${Math.round(at[2] / q)}`;
    let j = joints.get(key);
    if (!j) joints.set(key, (j = { at, dirs: [] }));
    j.dirs.push([d[0] / l, d[1] / l, d[2] / l]);
  };
  for (let k = 0; k + 5 < seg.length; k += 6) (add(k, k + 3), add(k + 3, k));
  // Two directions out of a joint: straight on is -1 apart; a turn of `deg` leaves them cos(180 - deg) apart.
  const straight = -Math.cos((deg * Math.PI) / 180);
  const out: number[] = [];
  for (const j of joints.values()) {
    const [a, b] = j.dirs;
    const apex = j.dirs.length !== 2 || a![0] * b![0] + a![1] * b![1] + a![2] * b![2] > straight;
    if (apex) out.push(...j.at);
  }
  return new Float32Array(out);
}
const apexCache = new WeakMap<BufferGeometry, Float32Array>();
/** The apexes of an edges geometry, found once per geometry. */
function apexesOf(edges: BufferGeometry): Float32Array {
  let a = apexCache.get(edges);
  if (!a) apexCache.set(edges, (a = wireApexes(edges.getAttribute("position").array)));
  return a;
}

/**
 * Vector's spots. A three.js `Points` is one pixel across on the WebGPU renderer whatever its size (the renderer the
 * world stage uses, on WebGPU and on WebGL2 alike), so a spot is a sprite drawn once per apex instead: a square of
 * `size` pixels at each place, wearing the soft round spot (vectorSpot) in the spot colour, added as light.
 */
const spotMats = new Map<string, PointsNodeMaterial>();
function spotMaterial(colour: string, size: number): PointsNodeMaterial {
  const key = `${colour}|${size}`;
  let m = spotMats.get(key);
  if (!m) {
    m = new PointsNodeMaterial({ color: new Color(vectorSpotColour(colour)), map: vectorSpot(), size, sizeAttenuation: false, transparent: true, blending: AdditiveBlending, depthWrite: false });
    m.positionNode = attribute("spotAt", "vec3");
    spotMats.set(key, m);
  }
  return m;
}
/** Spots at `at` (x, y, z each) in a spot material: one sprite drawn once per place. */
export function wireSpots(at: Float32Array, material: PointsNodeMaterial): Sprite {
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geo.setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute("spotAt", new InstancedBufferAttribute(at, 3));
  const s = new Sprite(material as unknown as ConstructorParameters<typeof Sprite>[0]);
  s.geometry = geo;
  s.count = at.length / 3;
  s.frustumCulled = false;
  s.userData.wireSpots = true;
  return s;
}

/**
 * A grid's own lines from its triangles (index pairs into the same vertices), for a mesh whose vertices move on the
 * GPU or whose rows must stay (a ground's grid): every triangle edge except a quad's diagonal, found as the edge that
 * is the longest side of both triangles that share it (in any rectangle the diagonal is longer than either side).
 * An edge on one triangle only (the mesh's rim) is kept.
 */
export function wireQuadEdges(positions: ArrayLike<number>, index: ArrayLike<number>): Uint32Array {
  const len2 = (a: number, b: number) => (positions[3 * a]! - positions[3 * b]!) ** 2 + (positions[3 * a + 1]! - positions[3 * b + 1]!) ** 2 + (positions[3 * a + 2]! - positions[3 * b + 2]!) ** 2;
  // Each edge (low vertex, high vertex) with how many of its triangles call it their longest side, and its count.
  const seen = new Map<number, { a: number; b: number; tris: number; longest: number }>();
  const n = index.length - (index.length % 3);
  let maxV = 0;
  for (let i = 0; i < index.length; i++) maxV = Math.max(maxV, index[i]!);
  const span = maxV + 1;
  for (let t = 0; t < n; t += 3) {
    const v = [index[t]!, index[t + 1]!, index[t + 2]!];
    const e = [[v[0]!, v[1]!], [v[1]!, v[2]!], [v[2]!, v[0]!]] as const;
    const l = e.map(([a, b]) => len2(a, b));
    const top = l.indexOf(Math.max(...l));
    e.forEach(([a, b], k) => {
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      if (lo === hi) return;
      const key = lo * span + hi;
      let r = seen.get(key);
      if (!r) seen.set(key, (r = { a: lo, b: hi, tris: 0, longest: 0 }));
      r.tris++;
      if (k === top) r.longest++;
    });
  }
  const out: number[] = [];
  for (const r of seen.values()) if (!(r.tris === 2 && r.longest === 2)) out.push(r.a, r.b);
  return new Uint32Array(out);
}

/**
 * A grid's lines lie closer than a pixel far off or seen edge-on, and would run together into a solid patch: where they
 * cover more than this share of the picture they fade, faster than they crowd, so ground far off is dimmer and never
 * solid. A cell of `cell` pixels by `cell` times the steepness of the look is covered 1/across + 1/along by its two rows.
 */
export const WIRE_COVERS = 0.3;

/** How far apart a grid's lines lie at each of its vertices: the mean length of the edges that meet there. */
export function cellsOf(positions: ArrayLike<number>, rows: ArrayLike<number>): Float32Array {
  const n = positions.length / 3;
  const sum = new Float32Array(n);
  const count = new Uint16Array(n);
  for (let i = 0; i + 1 < rows.length; i += 2) {
    const [a, b] = [rows[i]!, rows[i + 1]!];
    const l = Math.hypot(positions[3 * a]! - positions[3 * b]!, positions[3 * a + 1]! - positions[3 * b + 1]!, positions[3 * a + 2]! - positions[3 * b + 2]!);
    for (const v of [a, b]) ((sum[v] = sum[v]! + l), (count[v] = count[v]! + 1));
  }
  return sum.map((s, i) => (count[i] ? s / count[i]! : 0));
}

/**
 * A grid of `n` by `n` points (groundMesh's cells: a, a + 1, a + n and a + 1, a + n + 1, a + n) with `s` by `s` of its
 * cells drawn as one: its faces, and its rows without diagonals. Where some of a block's cells are not there (a hole, a
 * shore) the ones that are stay as they were, so its edge does not move.
 */
export function coarserGrid(index: ArrayLike<number>, n: number, s: number): { faces: Uint32Array; rows: Uint32Array } {
  const there = new Uint8Array(n * n);
  for (let t = 0; t + 2 < index.length; t += 3) {
    // A cell's two halves are told apart by the first's lowest corner; half a cell counts only as itself, below.
    const a = Math.min(index[t]!, index[t + 1]!, index[t + 2]!);
    const upper = index[t + 1]! - index[t]! === n;
    there[upper ? a - 1 : a]! |= upper ? 2 : 1;
  }
  const faces: number[] = [];
  const rows: number[] = [];
  const seen = new Set<number>();
  const row = (a: number, b: number) => {
    const k = a * n * n + b;
    if (!seen.has(k)) (seen.add(k), rows.push(a, b));
  };
  for (let j = 0; j < n - 1; j += s)
    for (let i = 0; i < n - 1; i += s) {
      const [w, h] = [Math.min(s, n - 1 - i), Math.min(s, n - 1 - j)];
      let whole = true;
      for (let y = 0; y < h && whole; y++) for (let x = 0; x < w && whole; x++) whole = there[(j + y) * n + i + x] === 3;
      const cell = (a: number, w: number, h: number, half: number) => {
        const [b, c, d] = [a + w, a + h * n, a + h * n + w];
        if (half & 1) (faces.push(a, b, c), row(a, b), row(a, c));
        if (half & 2) (faces.push(b, d, c), row(b, d), row(c, d));
      };
      if (whole) cell(j * n + i, w, h, 3);
      else for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cell((j + y) * n + i + x, 1, 1, there[(j + y) * n + i + x]!);
    }
  return { faces: new Uint32Array(faces), rows: new Uint32Array(rows) };
}

export interface WireMaterials {
  line: LineBasicMaterial;
  /** Vector: the spots on every apex (wireSpots). */
  points?: PointsNodeMaterial;
  /** Flat and Flat lit: the faces under the edges. */
  fill?: Material;
}
const matCache = new Map<string, WireMaterials>();
/** The materials a look draws an ink with, made once per look, ink and ground. */
export function wireMaterials(look: WireLook, colour: string, ground: string): WireMaterials {
  const key = `${look}|${colour}|${ground}`;
  const hit = matCache.get(key);
  if (hit) return hit;
  const ink = new Color(wireColour(look, colour));
  let m: WireMaterials;
  if (look === "vector") {
    m = {
      line: new LineBasicMaterial({ color: ink, transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false }),
      points: spotMaterial(colour, VECTOR_SPOT_PX),
    };
  } else if (look === "flat" || look === "flat-lit") {
    // The faces sit a hair behind their edges (polygon offset), so the edges are never half hidden by their own face.
    const common = { side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
    m = {
      line: new LineBasicMaterial({ color: ink }),
      fill: look === "flat" ? new MeshBasicMaterial({ color: new Color(ground), ...common }) : new MeshLambertMaterial({ color: new Color(flatLitFill(colour, ground)), flatShading: true, ...common }),
    };
  } else {
    m = { line: new LineBasicMaterial({ color: ink }) };
  }
  matCache.set(key, m);
  return m;
}

/**
 * A mesh in a look: its edges (cached), plus its faces for Flat and Flat lit and its edge-end dots for Vector. `edges`
 * replaces the angle-threshold edges where a shape knows its own lines better (a globe's grid, a ground's rows).
 */
export function wireMesh(geo: BufferGeometry, look: WireLook, colour: string, ground: string, opts: { edges?: BufferGeometry; deg?: number; spots?: boolean } = {}): Group {
  const m = wireMaterials(look, colour, ground);
  const edges = opts.edges ?? wireEdges(geo, opts.deg);
  const g = new Group();
  if (m.fill) g.add(keep(new Mesh(geo, m.fill)));
  g.add(keep(new LineSegments(edges, m.line)));
  // A shape too small on screen for its corners to read apart draws its strokes alone (its spots would merge to a blob).
  if (m.points && opts.spots !== false) {
    const at = apexesOf(edges);
    if (at.length) g.add(wireSpots(at, m.points));
  }
  return g;
}

/** Polylines (orbits, a cube's edges, a graticule) in a look: lines are lines in every look; Vector adds its dots. */
/** Where Vector spots polylines: "corners" (ends, meetings and turns), "joins" (ends and meetings only: a coast traced
 * cell by cell turns at nearly every step, and would be beaded) or "none" (a dense mesh of threads, marked otherwise). */
export type WireSpots = "corners" | "joins" | "none";
export function wireLines(lines: readonly (readonly Vec3[])[], look: WireLook, colour: string, ground: string, closed = false, spots: WireSpots = "corners"): Group {
  const seg: number[] = [];
  for (const l of lines) {
    const n = l.length;
    for (let i = 0; i + 1 < n + (closed && n > 2 ? 1 : 0); i++) {
      const a = l[i]!;
      const b = l[(i + 1) % n]!;
      seg.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(seg, 3));
  const m = wireMaterials(look, colour, ground);
  const g = new Group();
  g.add(new LineSegments(geo, m.line));
  // Vector: a spot at each apex only (ends, meetings, turns), never every step of a smooth orbit, which would bead it.
  if (m.points && spots !== "none") {
    const apexes = wireApexes(seg, spots === "corners" ? VECTOR_APEX_DEG : 180);
    if (apexes.length) g.add(wireSpots(apexes, m.points));
  }
  return g;
}

/** Points (stars, parcels of matter) in a look: Vector draws them as bright glowing dots, the rest as plain dots. */
export function wireDots(points: readonly Vec3[] | Float32Array, look: WireLook, colour: string, size = 1): Points | Sprite {
  const flat = points instanceof Float32Array ? points : new Float32Array(points.flat());
  // Vector: each point a soft bright spot, its halo a few pixels past the point, so it glows as the apexes do.
  if (look === "vector") return wireSpots(flat, spotMaterial(colour, size + 3));
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(flat, 3));
  const ink = new Color(wireColour(look, colour));
  const key = `dots|${look}|${ink.getHexString()}|${size}`;
  let m = dotCache.get(key);
  if (!m) {
    m = new PointsMaterial({ color: ink, size, sizeAttenuation: false });
    dotCache.set(key, m);
  }
  return new Points(geo, m);
}
const dotCache = new Map<string, PointsMaterial>();

/** Flat lit's one light and its fill, for a scene that has no lights of its own (other looks need none). */
export function wireLights(light: Vec3 = FLAT_LIT_FROM): Object3D[] {
  const sun = new DirectionalLight(0xffffff, 1 - FLAT_LIT_AMBIENT);
  sun.position.set(light[0], light[1], light[2]);
  return [sun, new AmbientLight(0xffffff, FLAT_LIT_AMBIENT)];
}

/**
 * A model's meshes with a Wireframe twin (station plans, a ship's plans): `show(look)` hides the solid meshes and
 * draws their twin in the look, built once per look and ink; `show(null)` puts the solid model back.
 */
export function wireTwin(meshes: readonly Mesh[], parent: Object3D): { show(look: WireLook | null, line: string, ground: string): void; dispose(): void } {
  let twin: { key: string; group: Group } | null = null;
  let lamps: Object3D[] | null = null;
  return {
    show(look, line, ground) {
      for (const m of meshes) m.visible = !look;
      const key = look ? `${look}|${line}|${ground}` : "";
      if (twin && twin.key !== key) (parent.remove(twin.group), (twin = null));
      if (!look) return;
      if (!twin) {
        const group = new Group();
        for (const m of meshes) {
          const w = wireMesh(m.geometry, look, line, ground);
          w.position.copy(m.position);
          w.quaternion.copy(m.quaternion);
          w.scale.copy(m.scale);
          group.add(w);
        }
        // Flat lit brings its own light only where the model has none of its own.
        let lit = false;
        parent.traverse((o) => void ((o as { isLight?: boolean }).isLight && (lit = true)));
        if (look === "flat-lit" && !lit) group.add(...(lamps ??= wireLights()));
        parent.add(group);
        twin = { key, group };
      }
    },
    dispose() {
      if (twin) parent.remove(twin.group);
      for (const m of meshes) disposeWireEdges(m.geometry);
    },
  };
}

function keep<T extends Object3D>(o: T): T {
  o.userData[WIRE_KEEP] = true;
  return o;
}

// ---- SVG ----

export interface WireSvg {
  /** The ground to draw on (Vector's dark screen, else the view's own). */
  ground: string;
  line: { stroke: string; strokeWidth: number; strokeOpacity: number };
  /** A face, shaded 0 (turned away from the light) to 1 (facing it); only Flat lit reads the shade. Lines and Vector: no fill. */
  face: (shade?: number) => { fill: string; fillOpacity: number };
  /** A dot where edges meet (Vector) or a point mark: its fill and radius in pixels; Vector adds a glow (a CSS filter
   * for the mark, its halo in the ink), as the three.js spot does. */
  dot: { fill: string; r: number; fillOpacity: number; filter?: string };
  /** How the marks lay over each other: Vector adds light ("screen" blending), the others paint over. */
  blend: "normal" | "screen";
}

/** The same four looks for a view drawn in SVG: line, face and dot styles for one ink. */
export function wireSvg(look: WireLook, ink: WireInk): WireSvg {
  const ground = wireGround(look, ink.ground);
  const stroke = wireColour(look, ink.line);
  const lit = flatLitFill(ink.line, ink.ground);
  return {
    ground,
    line: { stroke, strokeWidth: look === "vector" ? 1.2 : 1, strokeOpacity: look === "vector" ? 0.85 : 1 },
    face: (shade = 1) => {
      if (look === "flat") return { fill: ink.ground, fillOpacity: 1 };
      if (look === "flat-lit") {
        const k = FLAT_LIT_AMBIENT + (1 - FLAT_LIT_AMBIENT) * Math.max(0, Math.min(1, shade));
        return { fill: `#${new Color(lit).multiplyScalar(k).getHexString()}`, fillOpacity: 1 };
      }
      return { fill: "none", fillOpacity: 0 };
    },
    dot: look === "vector" ? { fill: vectorSpotColour(ink.line), r: 1.8, fillOpacity: 1, filter: `drop-shadow(0 0 2px ${stroke}) drop-shadow(0 0 4px ${stroke})` } : { fill: stroke, r: 1, fillOpacity: 1 },
    blend: look === "vector" ? "screen" : "normal",
  };
}
