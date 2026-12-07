// Wireframe looks, one module (WF1, megastructures design section 13, accepted by Alex 29 Nov 2026: "It should be
// universal"). Every view that draws Wireframe hands its shapes here instead of setting three's `wireframe` flag
// itself, so a ship, a world, a galaxy and the ground all change look together:
//
//   Lines     feature edges only (edges at an angle threshold, so a quad's diagonal is gone), see-through.
//   Vector    the same edges added as light on a dark screen, with a dot on every edge end: where edges meet the dots
//             add up, so corners glow as on a vector display.
//   Flat      hidden lines removed: faces filled in the ground's colour, edges on top.
//   Flat lit  faces shaded by one light, one tone per face (flat shading), edges on top.
//
// Presentation only: Wireframe is illustrative and carries no lens (Alex, 1 Dec 2026). The look itself is the
// viewer's device preference (ui-contract wire-look.ts). The three.js parts (wireMesh, wireLines, wireDots,
// wireLights) serve every three.js scene; wireSvg gives the same looks to a view drawn in SVG.
import { AdditiveBlending, AmbientLight, BufferGeometry, Color, DirectionalLight, DoubleSide, EdgesGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshLambertMaterial, Points, PointsMaterial, type Material, type Object3D } from "three";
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

export interface WireMaterials {
  line: LineBasicMaterial;
  /** Vector: the dots on every edge end. */
  points?: PointsMaterial;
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
      points: new PointsMaterial({ color: ink, size: 3, sizeAttenuation: false, transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false }),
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
export function wireMesh(geo: BufferGeometry, look: WireLook, colour: string, ground: string, opts: { edges?: BufferGeometry; deg?: number } = {}): Group {
  const m = wireMaterials(look, colour, ground);
  const edges = opts.edges ?? wireEdges(geo, opts.deg);
  const g = new Group();
  if (m.fill) g.add(keep(new Mesh(geo, m.fill)));
  g.add(keep(new LineSegments(edges, m.line)));
  if (m.points) g.add(keep(new Points(edges, m.points)));
  return g;
}

/** Polylines (orbits, a cube's edges, a graticule) in a look: lines are lines in every look; Vector adds its dots. */
export function wireLines(lines: readonly (readonly Vec3[])[], look: WireLook, colour: string, ground: string, closed = false): Group {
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
  // Vector: a dot at each corner only (not every step of a smooth orbit, which would bead it).
  if (m.points && lines.length && lines.every((l) => l.length <= 8)) g.add(new Points(geo, m.points));
  return g;
}

/** Points (stars, parcels of matter) in a look: Vector draws them as bright glowing dots, the rest as plain dots. */
export function wireDots(points: readonly Vec3[] | Float32Array, look: WireLook, colour: string, size = 1): Points {
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(points instanceof Float32Array ? points : points.flat(), 3));
  const ink = new Color(wireColour(look, colour));
  const key = `dots|${look}|${ink.getHexString()}|${size}`;
  let m = dotCache.get(key);
  if (!m) {
    m = look === "vector" ? new PointsMaterial({ color: ink, size: size + 1, sizeAttenuation: false, transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false }) : new PointsMaterial({ color: ink, size, sizeAttenuation: false });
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
  /** A dot where edges meet (Vector) or a point mark: its fill and radius in pixels. */
  dot: { fill: string; r: number; fillOpacity: number };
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
    dot: { fill: stroke, r: look === "vector" ? 1.6 : 1, fillOpacity: look === "vector" ? 0.9 : 1 },
    blend: look === "vector" ? "screen" : "normal",
  };
}
