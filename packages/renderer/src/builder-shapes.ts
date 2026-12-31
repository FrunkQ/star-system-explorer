// The builder's parts as shapes (CM14c, to the mock-up Alex accepted: sse4/handover-screens/CM-builder-mockup/): each
// placed part drawn as what it is, from its kind and its shape hint, at its own length and radius. A tank has domed
// ends, a habitat is a ribbed can with windows, an engine is a bell, a truss is a lattice, a panel is a flat wing
// reaching out from where it clips on, a dish is a bowl on a stalk. Geometry only: the sizes are the part's (its
// palette entry stretched by the recipe), the looks are the style's skin through the material library (texture
// coordinates in metres, `metreUVs`), and nothing here works out a figure.
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, LatheGeometry, Matrix4, Quaternion, SphereGeometry, TorusGeometry, Vector2, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { formOf, formPieces } from "./part-form.ts";
import { roomPieces } from "./room-pieces.ts";
import { solidPieces, standingShape } from "./solid-pieces.ts";
import { isEnvelope, leanOf, roomAt, type PlacedPart } from "./ship-build.ts";
import { shipMesh, type Surface } from "./ship-mesh.ts";

/** Which look a piece of a part takes: a surface of the style's skin, or one of the few the skin has no entry for yet. */
export type Finish = Surface | "cells" | "window" | "dark" | "rock";

export interface ShapePiece {
  geometry: BufferGeometry;
  finish: Finish;
  /** What a form says this piece is made of: a library material, a colour over it. Without one it takes its finish. */
  material?: string;
  colour?: string;
  /** Its glass, dark until there are lights on behind it (hull-windows.ts `lookedInto`). */
  pane?: boolean;
}

const V2 = (r: number, x: number) => new Vector2(Math.max(r, 1e-4), x);
/** A lathe about the x axis: points are (radius, x), x from -L/2 (stern) to +L/2 (nose). */
const lathe = (pts: Vector2[], seg: number) => new LatheGeometry(pts, seg).rotateZ(-Math.PI / 2);
/** Outline points with every sharp corner doubled, so a lathe's light breaks there and stays smooth elsewhere. */
const crisp = (pts: Vector2[]) =>
  pts.flatMap((p, i) => {
    const [a, b] = [pts[i - 1], pts[i + 1]];
    if (!a || !b) return [p];
    const turn = Math.abs(p.clone().sub(a).angle() - b.clone().sub(p).angle());
    return Math.min(turn, 2 * Math.PI - turn) > 0.35 ? [p, p.clone()] : [p];
  });
/** A frustum along x, centred, radius r0 at the stern and r1 at the nose. */
const cylX = (r0: number, r1: number, L: number, seg: number, open = false) => new CylinderGeometry(r1, r0, L, seg, 1, open).rotateZ(-Math.PI / 2);
const merge = (gs: BufferGeometry[]) => {
  const g = mergeGeometries(gs.map(metreUVs), false)!;
  for (const x of gs) x.dispose();
  g.userData.metres = true;
  return g;
};

/** How far along its outline each vertex of a turned shape is, and how far round its widest, metres; null: it is not one. */
function turned(g: BufferGeometry): ((i: number, uv: BufferAttribute) => [number, number]) | null {
  if (g instanceof LatheGeometry) {
    const pts = g.parameters.points;
    const along = [0];
    for (let j = 1; j < pts.length; j++) along.push(along[j - 1]! + pts[j]!.distanceTo(pts[j - 1]!));
    const wide = 2 * Math.PI * Math.max(...pts.map((p) => p.x));
    return (i, uv) => [along[i % pts.length]!, uv.getX(i) * wide];
  }
  if (g instanceof SphereGeometry) {
    const { radius: r, phiLength, thetaLength } = g.parameters;
    return (i, uv) => [uv.getY(i) * thetaLength * r, uv.getX(i) * phiLength * r];
  }
  if (g instanceof TorusGeometry) {
    const { radius: r, tube } = g.parameters;
    return (i, uv) => [uv.getY(i) * 2 * Math.PI * tube, uv.getX(i) * 2 * Math.PI * r];
  }
  return null;
}

/**
 * Texture coordinates in metres on a part's own shape (its axis along x, before it is moved into place), so the
 * material library's textures keep their real size on every part whatever it is stretched to (YD9). A turned piece runs
 * along its outline and round its widest, so plates on a dome or a ball narrow to its pole as real gores do; a can runs
 * along its axis and round it; the flat ends of both, and every flat piece, take the plane their face lies in.
 */
export function metreUVs(g: BufferGeometry): BufferGeometry {
  if (g.userData.metres) return g;
  const pos = g.getAttribute("position");
  const nrm = g.getAttribute("normal");
  const uv = g.getAttribute("uv") as BufferAttribute;
  const run = uv ? turned(g) : null;
  const can = g instanceof CylinderGeometry ? 2 * Math.PI * Math.max(g.parameters.radiusTop, g.parameters.radiusBottom) : 0;
  if (!run && !can && nrm) return byFacet(g);
  const out = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const [nx, ny, nz] = nrm ? [Math.abs(nrm.getX(i)), Math.abs(nrm.getY(i)), Math.abs(nrm.getZ(i))] : [0, 0, 1];
    let at: [number, number];
    if (run) at = run(i, uv);
    else if (can && nx < 0.9) at = [x, uv.getX(i) * can];
    else if (nx >= ny && nx >= nz) at = [y, z];
    else if (ny >= nz) at = [x, z];
    else at = [x, y];
    out.set(at, 2 * i);
  }
  g.setAttribute("uv", new BufferAttribute(out, 2));
  if (g instanceof LatheGeometry) flatEnds(g);
  g.userData.metres = true;
  return g;
}

/**
 * Metres for a flat-sided piece, each facet in the one plane it lies nearest. Asked corner by corner, a facet half way between
 * two planes is torn across both by rounding, and its plating with it (the Rock Hopper's claw). A corner two facets share in
 * different planes is doubled.
 */
function byFacet(g: BufferGeometry): BufferGeometry {
  const [pos, nrm] = [g.getAttribute("position"), g.getAttribute("normal")];
  const ids = g.index ? Array.from(g.index.array) : Array.from({ length: pos.count }, (_, i) => i);
  const plane = new Int8Array(pos.count).fill(-1);
  const uv = new Array<number>(2 * pos.count).fill(0);
  const from: number[] = [];
  const twin = new Map<string, number>();
  for (let f = 0; f + 2 < ids.length; f += 3) {
    const n = [0, 0, 0];
    for (let k = f; k < f + 3; k++) for (const a of [0, 1, 2]) n[a]! += nrm.getComponent(ids[k]!, a);
    const [nx, ny, nz] = n.map(Math.abs) as [number, number, number];
    const way = nx >= ny && nx >= nz ? 0 : ny >= nz ? 1 : 2;
    for (let k = f; k < f + 3; k++) {
      const i = ids[k]!;
      let to = i;
      if (plane[i] === -1) plane[i] = way;
      else if (plane[i] !== way) {
        const key = `${i}|${way}`;
        to = twin.get(key) ?? pos.count + from.length;
        if (!twin.has(key)) twin.set(key, to), from.push(i);
        ids[k] = to;
      }
      uv[2 * to] = way === 0 ? pos.getY(i) : pos.getX(i);
      uv[2 * to + 1] = way === 2 ? pos.getY(i) : pos.getZ(i);
    }
  }
  if (from.length) {
    for (const [name, a] of Object.entries(g.attributes)) {
      if (name === "uv") continue;
      const list = Array.from(a.array);
      for (const i of from) for (let c = 0; c < a.itemSize; c++) list.push(a.getComponent(i, c));
      g.setAttribute(name, new BufferAttribute(new Float32Array(list), a.itemSize));
    }
    g.setIndex(ids);
  }
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.userData.metres = true;
  return g;
}

/** How wide the rooms behind windows are, m: `rooms_m` of the pack's "window-lit". A pane no wider than so many of them looks into one. */
export const ROOM_M = 1.8;
const ONE_ROOM = 2.5;

/**
 * Where each pane looks into its room (rooms.ts): from the middle of one of its own, which grows to the pane if it must; a
 * long strip looks into a row of them. Laid by the build's metres alone, a cockpit's glass would fall across the corner of four.
 */
export function paneUVs(g: BufferGeometry): BufferGeometry {
  const [pos, nrm] = [g.getAttribute("position"), g.getAttribute("normal")];
  const n = pos.count;
  // Corners in one place that face one way are one, and so are the panes they join.
  const head = Array.from({ length: n }, (_, i) => i);
  const top = (i: number): number => (head[i] === i ? i : (head[i] = top(head[i]!)));
  const seen = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const key = [pos, nrm].flatMap((a) => [a.getX(i), a.getY(i), a.getZ(i)].map((v) => Math.round(v * 1e3))).join();
    if (!seen.has(key)) seen.set(key, i);
    head[i] = seen.get(key)!;
  }
  const at = (k: number) => (g.index ? g.index.getX(k) : k);
  for (let f = 0; f + 2 < (g.index?.count ?? n); f += 3) for (const k of [1, 2]) head[top(at(f + k))] = top(at(f));
  const panes = new Map<number, number[]>();
  for (let i = 0; i < n; i++) panes.set(top(i), [...(panes.get(top(i)) ?? []), i]);
  const [uv, along] = [new Float32Array(2 * n), new Float32Array(4 * n)];
  let room = 0;
  for (const mine of panes.values()) {
    const way = new Vector3();
    for (const i of mine) way.add(new Vector3(Math.abs(nrm.getX(i)), Math.abs(nrm.getY(i)), Math.abs(nrm.getZ(i))));
    const axes = way.x >= way.y && way.x >= way.z ? [1, 2] : way.y >= way.z ? [0, 2] : [0, 1];
    axes.forEach((axis, c) => {
      const all = mine.map((i) => pos.getComponent(i, axis));
      const [lo, hi] = [Math.min(...all), Math.max(...all)];
      const wide = hi - lo;
      const k = wide > ROOM_M && (c === 1 || wide <= ONE_ROOM * ROOM_M) ? ROOM_M / wide : 1;
      const from = (room + 0.5) * ROOM_M - (wide * k > ROOM_M ? ROOM_M / 2 : (wide * k) / 2);
      mine.forEach((i, m) => (uv[2 * i + c] = from + (all[m]! - lo) * k));
    });
    for (const i of mine) (along[4 * i + axes[0]!] = 1), (along[4 * i + 3] = 1);
    room++;
  }
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  // Which way its rooms run, which no pixel can tell finely enough from its neighbours.
  g.setAttribute("tangent", new BufferAttribute(along, 4));
  g.userData.metres = true;
  return g;
}

/** A ring of a turned piece that rises less than this for its run is its end: plated across, where gores would crowd to a point. */
const END_SLOPE = 0.35;

/** The way out of a facet, from its corners; null: it has no area. */
function facing(pos: readonly number[], i: number, j: number, k: number): [number, number, number] | null {
  const at = (n: number) => new Vector3(pos[3 * n], pos[3 * n + 1], pos[3 * n + 2]);
  const n = at(j).sub(at(i)).cross(at(k).sub(at(i)));
  return n.lengthSq() > 1e-16 ? n.normalize().toArray() : null;
}

function flatEnds(g: LatheGeometry): void {
  const { points, segments, phiStart, phiLength } = g.parameters;
  const flat = points.map((p, j) => {
    const q = points[j + 1];
    return q !== undefined && Math.abs(q.y - p.y) < END_SLOPE * Math.abs(q.x - p.x);
  });
  if (!flat.includes(true)) return;
  const index = Array.from(g.index!.array);
  const [pos, nrm, uv] = (["position", "normal", "uv"] as const).map((k) => Array.from(g.getAttribute(k).array)) as [number[], number[], number[]];
  // The corners an end shares with the side are doubled, one for each way of plating.
  const own = new Map<number, number>();
  for (let f = 0; f < index.length; f += 3) {
    const ring = Math.min(...[0, 1, 2].map((k) => index[f + k]! % points.length));
    if (!flat[ring]) continue;
    const level = Math.abs(points[ring + 1]!.y - points[ring]!.y) < 1e-6 ? facing(pos, index[f]!, index[f + 1]!, index[f + 2]!) : null;
    for (let k = f; k < f + 3; k++) {
      const i = index[k]!;
      let to = own.get(i);
      if (to === undefined) {
        own.set(i, (to = pos.length / 3));
        for (const list of [pos, nrm]) list.push(list[3 * i]!, list[3 * i + 1]!, list[3 * i + 2]!);
        const phi = phiStart + (Math.floor(i / points.length) / segments) * phiLength;
        const out = points[i % points.length]!.x;
        uv.push(out * Math.cos(phi), out * Math.sin(phi));
      }
      // A truly flat end faces one way all over, not half round its rim's corner. A facet with no area, at the middle, can't say.
      if (level) for (const a of [0, 1, 2]) nrm[3 * to + a] = level[a]!;
      index[k] = to;
    }
  }
  g.setIndex(index);
  for (const [k, list, n] of [["position", pos, 3], ["normal", nrm, 3], ["uv", uv, 2]] as const) g.setAttribute(k, new BufferAttribute(new Float32Array(list), n));
}

/** Each part's own stretch of the plating: two of one kind on a ship are not panelled alike. A pane's goes by whole rooms (`step`), or it would look into the corner of four. */
function ownPanels(g: BufferGeometry, key: string, step = 0): void {
  let h = 2166136261;
  for (const ch of key) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619) >>> 0;
  const uv = g.getAttribute("uv") as BufferAttribute | undefined;
  if (!uv) return;
  const [u, v] = step ? [(h % 97) * step, ((h >>> 9) % 97) * step] : [(h % 97) * 1.37, ((h >>> 9) % 97) * 1.13];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + u, uv.getY(i) + v);
}

/** The part's own shape, centred on its own axis along x, from -L/2 to +L/2 (panels and dishes reach along +y). */
function local(q: PlacedPart, seg: number, cut: boolean): ShapePiece[] {
  const s = q.part.shape;
  const L = s.length_m;
  const R = s.radius_m;
  const out: ShapePiece[] = [];
  // A part with a form is drawn as it says; cut open, a cabin is still the plain can with its deck.
  const form = cut && q.part.kind === "habitat" ? null : formOf(q.part);
  if (form) return formPieces(form, s, seg).map(({ geometry, material, colour, pane }) => ({ geometry, finish: "hull", ...(pane ? { pane } : {}), ...(material ? { material } : {}), ...(colour ? { colour } : {}) }));
  const add = (geometry: BufferGeometry, finish: Finish) => out.push({ geometry: finish === "window" ? paneUVs(geometry) : metreUVs(geometry), finish });
  const domed = (dome: number, finish: Finish) => {
    const d = Math.min(R * 0.9, L * 0.45, dome);
    const pts: Vector2[] = [];
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * (Math.PI / 2);
      pts.push(V2(R * Math.sin(a), -L / 2 + d * (1 - Math.cos(a))));
    }
    for (let i = 10; i >= 0; i--) {
      const a = (i / 10) * (Math.PI / 2);
      pts.push(V2(R * Math.sin(a), L / 2 - d * (1 - Math.cos(a))));
    }
    add(lathe(pts, seg), finish);
  };
  // The radius at a point along (x from -L/2): the profile's, so bands sit on a taper or a nose cone.
  const radiusAt = (x: number) => {
    const prof = s.profile && s.profile.length > 1 ? s.profile : null;
    if (!prof) return R;
    const a = (x + L / 2) / L;
    for (let i = 1; i < prof.length; i++) {
      const [a0, r0] = prof[i - 1]!;
      const [a1, r1] = prof[i]!;
      if (a <= a1) return R * (a1 > a0 ? r0 + ((r1 - r0) * (a - a0)) / (a1 - a0) : r1);
    }
    return R * prof[prof.length - 1]![1];
  };
  const bands = (xs: number[], finish: Finish) => {
    const gs = xs.map((x) => new TorusGeometry(radiusAt(x) * 1.005, Math.max(0.03, R * 0.025), 6, seg).rotateY(Math.PI / 2).translate(x, 0, 0));
    if (gs.length) add(merge(gs), finish);
  };
  if (s.look === "room" || s.solids) {
    // The same pieces the ground draws, this part by itself, about its own middle.
    const all = s.solids ? solidPieces({ key: q.key, shape: standingShape(q), x0: -L / 2, y: 0, z: 0, engine: q.part.kind === "engine" }, "crew", q.part.name) : roomPieces({ ...roomAt(q), x0: -L / 2, y: 0, z: 0 }, [], "crew", q.part.name);
    const own: Finish = q.part.kind === "shield" ? "shield" : q.part.kind === "tank" ? "tanks" : "hull";
    for (const [tone, finish] of [[undefined, own], ["trim", q.part.kind === "engine" ? "drive" : "spine"], ["dark", "window"], ["glass", "window"], ["light", own], ["soil", s.roof === "rock" ? "rock" : own]] as const) {
      const m = Object.values(shipMesh({ pieces: all.filter((p) => p.tone === tone) }, { segments: seg, panel_m: 1 }).surfaces)[0];
      if (!m) continue;
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(m.positions, 3));
      g.setAttribute("normal", new BufferAttribute(m.normals, 3));
      g.setAttribute("uv", new BufferAttribute(m.uvs, 2));
      g.setIndex(new BufferAttribute(m.indices, 1));
      g.userData.metres = true;
      out.push({ geometry: finish === "window" ? paneUVs(g) : g, finish });
    }
    return out;
  }
  if (s.look === "capsule") {
    // A crew capsule: a blunt cone from its heat-shield end, a dark band of tiles at the base, two windows.
    const prof = s.profile && s.profile.length > 1 ? s.profile : ([[0, 1], [0.1, 1], [0.9, 0.36], [1, 0.3]] as [number, number][]);
    add(lathe([V2(0, -L / 2), ...prof.map(([a, r]) => V2(r * R, -L / 2 + a * L)), V2(0, L / 2)], seg), "hull");
    add(lathe([V2(0, -L / 2 - R * 0.04), V2(R * 1.01, -L / 2 - R * 0.01), V2(R * 1.01, -L / 2 + L * 0.03), V2(0, -L / 2 + L * 0.03)], seg), "dark");
    add(merge([1, -1].map((side) => new BoxGeometry(R * 0.16, R * 0.11, R * 0.04).translate(-0.05 * L, side * R * 0.7, R * 0.2))), "window");
    return out;
  }
  if (s.look === "rods" || s.look === "lattice") {
    const span = s.span_m ?? Math.max(4 * R, L);
    const gs: BufferGeometry[] = [];
    if (s.look === "rods") {
      // A rack of rods lying along the ship, one above another out to its span: the longest nearest its root, each
      // shorter in a curve down to the tip's share of the length, and set a little fore or aft of its neighbour.
      const n = Math.max(6, Math.min(40, Math.round(span / Math.max(4 * R, 0.4))));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const tip = s.taper ?? 1;
        const long = L * (tip + (1 - tip) * (1 - t ** 1.7)) * (1 - 0.18 * ((i * 0.618034) % 1));
        gs.push(new BoxGeometry(long, 2 * R, 2 * R).translate((((i * 0.754878) % 1) - 0.5) * 0.16 * L, t * span, (((i * 0.56984) % 1) - 0.5) * 0.1 * span));
      }
    } else {
      // An open plate: a frame filled with a diamond lattice.
      const [x, bar] = [L / 2, 2 * R];
      gs.push(new BoxGeometry(L, bar, bar).translate(0, bar / 2, 0), new BoxGeometry(L, bar, bar).translate(0, span - bar / 2, 0), new BoxGeometry(bar, span, bar).translate(-x + bar / 2, span / 2, 0), new BoxGeometry(bar, span, bar).translate(x - bar / 2, span / 2, 0));
      const nx = Math.max(2, Math.min(14, Math.round(L / Math.max(8 * bar, 0.5))));
      const ny = Math.max(2, Math.min(14, Math.round((span * nx) / L)));
      const [dx, dy] = [L / nx, span / ny];
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < ny; j++) gs.push(new BoxGeometry(Math.hypot(dx, dy), bar * 0.45, bar * 0.45).rotateZ(((i + j) % 2 ? 1 : -1) * Math.atan2(dy, dx)).translate(-x + (i + 0.5) * dx, (j + 0.5) * dy, 0));
    }
    add(merge(gs), "hull");
    return out;
  }
  if (q.part.kind === "wing" || (q.part.kind === "shell" && s.hint === "panel")) {
    // A wing or a strut: a slab reaching out (+y) from its root, its chord along the ship, the tip narrowed by its taper and its
    // leading edge set back by its sweep. Its thickness is twice its radius.
    const span = s.span_m ?? Math.max(4 * R, L);
    const g = new BoxGeometry(L, span, Math.max(0.04, 2 * R)).translate(0, span / 2, 0);
    const pos = g.attributes.position!;
    const taper = s.taper ?? 1;
    const back = s.sweep_m ?? 0;
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) / span;
      // The leading edge (+x) comes back by the sweep towards the tip; the tip's chord is the taper's share.
      pos.setX(i, pos.getX(i) > 0 ? L / 2 - t * back : -L / 2 + t * (L - back - taper * L));
    }
    g.computeVertexNormals();
    add(g, q.part.kind === "wing" ? "shield" : "hull");
    return out;
  }
  if (s.look === "port") {
    add(cylX(R, R, L, seg), "drive");
    add(new TorusGeometry(R * 0.95, R * 0.12, 8, seg).rotateY(Math.PI / 2).translate(L / 2, 0, 0), "hull");
    return out;
  }
  if (s.look === "petals") {
    // A shroud of three petals round what sits inside it: whole at its nose, each petal narrowing towards the stern so
    // the gaps between them open out.
    const prof = s.profile && s.profile.length > 1 ? s.profile : ([[0, 1], [1, 1]] as [number, number][]);
    const [n, across] = [3, 10];
    // A narrow band over the stern half, then flaring to meet its neighbours.
    const share = (a: number) => 0.16 + 0.84 * Math.min(1, Math.max(0, (a - 0.48) / 0.3)) ** 1.6;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let k = 0; k < n; k++)
      for (const [i, [a, r]] of prof.entries()) {
        // The gaps face up and to either side, where three parts clip round a hull.
        const half = (Math.PI / n) * share(a);
        for (let j = 0; j <= across; j++) {
          const t = ((k + 0.5) * 2 * Math.PI) / n + half * ((2 * j) / across - 1);
          pos.push(-L / 2 + a * L, r * R * Math.sin(t), r * R * Math.cos(t));
          uv.push(a * L, r * R * t);
          if (i && j) {
            const v = (k * prof.length + i) * (across + 1) + j;
            idx.push(v, v - 1, v - across - 2, v, v - across - 2, v - across - 1);
          }
        }
      }
    // Seen from inside as well, through the gaps.
    const faces = [idx, idx.map((_, i) => idx[i - (i % 3) + (2 - (i % 3))]!)].map((face) => {
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
      g.setIndex(face);
      g.computeVertexNormals();
      g.userData.metres = true;
      return g;
    });
    add(merge(faces), "hull");
    // Dark ribs across the gaps: rings about the middle of each petal, meeting halfway to the next, a little under the
    // petals so that they show only between them.
    const rAt = (x: number) => {
      const a = Math.min(1, Math.max(0, x / L + 0.5));
      const i = Math.max(1, prof.findIndex(([b]) => b >= a));
      const [[a0, r0], [a1, r1]] = [prof[i - 1]!, prof[i]!];
      return (r0 + ((r1 - r0) * (a - a0)) / Math.max(1e-9, a1 - a0)) * R;
    };
    const [rings, steps, wide] = [11, 72, 0.02];
    const ribs = new BufferGeometry();
    const rp: number[] = [];
    const ri: number[] = [];
    for (let k = 0; k < n; k++)
      for (let j = 0; j < rings; j++) {
        const rho = 0.2 + (j * 1.35) / (rings - 1);
        let joined = false;
        for (let i = 0; i <= steps; i++) {
          const w = (i * 2 * Math.PI) / steps;
          const at = [rho - wide, rho + wide].map((d) => {
            const x = Math.sin(d) * Math.cos(w);
            const t = Math.atan2(Math.sin(d) * Math.sin(w), Math.cos(d));
            return { x: (x * L) / 2, t };
          });
          // Past the halfway line the next petal's rings take over; ahead of the gap the petals are closed.
          const here = at.every((p) => Math.abs(p.t) <= Math.PI / n && p.x < 0.3 * L);
          if (here)
            for (const p of at) {
              const t = p.t + ((k + 0.5) * 2 * Math.PI) / n;
              const r = 0.975 * rAt(p.x);
              rp.push(p.x, r * Math.sin(t), r * Math.cos(t));
            }
          const v = rp.length / 3;
          if (here && joined) ri.push(v - 4, v - 2, v - 3, v - 3, v - 2, v - 1, v - 4, v - 3, v - 2, v - 3, v - 1, v - 2);
          joined = here;
        }
      }
    ribs.setAttribute("position", new BufferAttribute(new Float32Array(rp), 3));
    ribs.setIndex(ri);
    // Out from the middle, so both faces are lit as the ball under them is.
    ribs.setAttribute("normal", new BufferAttribute(new Float32Array(rp.map((c, i) => c / Math.hypot(...rp.slice(i - (i % 3), i - (i % 3) + 3)))), 3));
    add(ribs, "dark");
    return out;
  }
  if (s.look === "outline" || s.look === "wheel") {
    // Drawn as its outline says, whatever kind of part it is (a round tank, a drive that is a ball, a wheel, which is no leg).
    const prof = s.profile && s.profile.length > 1 ? s.profile : ([[0, 1], [1, 1]] as [number, number][]);
    add(lathe([V2(0, -L / 2), ...prof.map(([a, r]) => V2(r * R, -L / 2 + a * L)), V2(0, L / 2)], seg), q.part.kind === "tank" ? "tanks" : "hull");
    return out;
  }
  if (s.look === "fluted") {
    // A fluted section: raised ribs along it with dark grooves between, narrowing with it, as many as fit one every
    // half metre or so round its widest.
    const prof = s.profile && s.profile.length > 1 ? s.profile : ([[0, 1], [1, 1]] as [number, number][]);
    const n = Math.max(8, Math.min(48, Math.round((2 * Math.PI * R) / 0.6)));
    const staves = (from: number, share: number, k: number) => {
      const step = (2 * Math.PI) / n;
      return merge(Array.from({ length: n }, (_, i) => {
        const g = new LatheGeometry([V2(0, -L / 2), ...prof.map(([a, r]) => V2(k * r * R, -L / 2 + a * L)), V2(0, L / 2)], 1, (i + from) * step, share * step);
        // The share round of the whole body, so textures run on from one rib to the next.
        const uv = g.getAttribute("uv") as BufferAttribute;
        for (let j = 0; j < uv.count; j++) uv.setX(j, (i + from + share * uv.getX(j)) / n);
        return metreUVs(g).rotateZ(-Math.PI / 2);
      }));
    };
    add(staves(0, 0.6, 1), "hull");
    add(staves(0.6, 0.4, 0.95), "dark");
    return out;
  }
  switch (q.part.kind) {
    case "tank":
      domed(R * 0.7, "tanks");
      break;
    case "stage": {
      // A stage with its own profile (a real stage: flush ends, a taper or a nose cone) follows it; one without has
      // the mock-up's domed ends.
      if (s.profile && s.profile.length > 1) add(lathe([V2(0, -L / 2), ...s.profile.map(([a, r]) => V2(r * R, -L / 2 + a * L)), V2(0, L / 2)], seg), "tanks");
      else domed(R * 0.5, "tanks");
      const n = Math.max(1, Math.min(6, Math.round(L / (4 * R))));
      bands(Array.from({ length: n + 1 }, (_, i) => -L / 2 + R * 0.5 + (i * (L - R)) / n), "spine");
      break;
    }
    case "habitat": {
      if (cut) {
        // Cut away on the viewer's side (-y): the shell open from a little above the middle line to below it, its
        // ends and a deck inside showing.
        const open = 2.1;
        add(new CylinderGeometry(R, R, L, seg, 1, true, Math.PI / 2 + open / 2, Math.PI * 2 - open).rotateZ(-Math.PI / 2), "hull");
        add(merge([-L / 2, L / 2].map((x) => cylX(R, R, Math.max(0.02, L * 0.01), seg).translate(x, 0, 0))), "hull");
        add(new BoxGeometry(L * 0.96, R * 1.7, Math.max(0.04, R * 0.04)).translate(0, 0, -R * 0.45), "spine");
        break;
      }
      // A can: rounded shoulders, a raised rib every few metres, two rows of windows.
      const pts = [V2(0, -L / 2), V2(R * 0.86, -L / 2), V2(R, -L / 2 + Math.min(0.3, L * 0.08))];
      const rib = Math.max(1.6, R * 1.3);
      for (let x = -L / 2 + rib; x < L / 2 - rib * 0.5; x += rib) pts.push(V2(R, x - R * 0.06), V2(R * 1.025, x - R * 0.03), V2(R * 1.025, x + R * 0.03), V2(R, x + R * 0.06));
      pts.push(V2(R, L / 2 - Math.min(0.3, L * 0.08)), V2(R * 0.86, L / 2), V2(0, L / 2));
      add(lathe(pts, seg), "hull");
      const [w, frames]: [BufferGeometry[], BufferGeometry[]] = [[], []];
      const step = Math.max(0.9, R * 0.9);
      // Each a pane let into a rounded frame, facing straight out of the wall.
      const [port, tilt] = [Math.min(0.32, R * 0.11), Math.asin(0.25)];
      for (let x = -L / 2 + step; x < L / 2 - step * 0.6; x += step)
        for (const side of [1, -1]) {
          const out = (g: BufferGeometry, off: number) => g.scale(1.3, 1, 1).translate(0, off, 0).rotateX(side > 0 ? tilt : Math.PI - tilt).translate(x, 0, 0);
          // It stands clear of the ribs, on a collar.
          const pane = new CylinderGeometry(port, port, 0.02, 20);
          const collar = metreUVs(new CylinderGeometry(port * 1.12, port * 1.12, R * 0.06, 20, 1, true));
          const frame = metreUVs(new TorusGeometry(port * 1.12, port * 0.16, 6, 20).rotateX(Math.PI / 2));
          w.push(out(pane, R * 1.03));
          frames.push(out(frame, R * 1.03), out(collar, R));
        }
      if (w.length) add(merge(w), "window"), add(merge(frames), "spine");
      break;
    }
    case "pod": {
      const h = (s.span_m ?? 2 * R) / 2;
      add(new BoxGeometry(L, 2 * h, 2 * h), "hull");
      const gs: BufferGeometry[] = [];
      for (let x = -L / 2 + L * 0.12; x < L / 2; x += Math.max(0.6, L / 4)) gs.push(new BoxGeometry(Math.max(0.05, L * 0.03), 2 * h * 1.04, 2 * h * 1.04).translate(x, 0, 0));
      add(merge(gs), "spine");
      break;
    }
    case "node": {
      add(new SphereGeometry(R * 0.92, seg, Math.max(8, seg / 2)), "hull");
      const ports = [0, 90, 180, 270].map((c) => cylX(R * 0.42, R * 0.42, R * 0.5, seg).rotateZ(Math.PI / 2).translate(0, R * 0.95, 0).rotateX((c * Math.PI) / 180));
      add(merge([...ports, cylX(R * 0.45, R * 0.45, L, seg)]), "drive");
      break;
    }
    case "truss": {
      const a = Math.max(R * 0.7, 0.05);
      const bar = Math.max(0.02, a * 0.16);
      if (s.sides && s.sides !== 4) {
        // A frame of three, six or more spars: a ring at each bay's end and a cross-tie on every face.
        const m = s.sides;
        const gs: BufferGeometry[] = [];
        const at = (k: number) => [R * Math.cos((2 * Math.PI * k) / m), R * Math.sin((2 * Math.PI * k) / m)] as const;
        const thin = Math.max(0.02, Math.min(R, (Math.PI * R) / m) * 0.08);
        const rod = (p: Vector3, q: Vector3, r: number) => {
          const d = q.clone().sub(p);
          return new CylinderGeometry(r, r, d.length(), 6).applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.clone().normalize())).translate(...(p.clone().add(q).multiplyScalar(0.5).toArray() as [number, number, number]));
        };
        const n = Math.max(1, Math.min(24, Math.round(L / (1.6 * R))));
        for (let k = 0; k < m; k++) {
          const [y, z] = at(k);
          const [y1, z1] = at(k + 1);
          gs.push(rod(new Vector3(-L / 2, y, z), new Vector3(L / 2, y, z), thin));
          for (let i = 0; i <= n; i++) {
            const x = -L / 2 + (i * L) / n;
            gs.push(rod(new Vector3(x, y, z), new Vector3(x, y1, z1), thin * 0.8));
            if (i < n) gs.push(rod(new Vector3(x, (i + k) % 2 ? y : y1, (i + k) % 2 ? z : z1), new Vector3(x + L / n, (i + k) % 2 ? y1 : y, (i + k) % 2 ? z1 : z), thin * 0.4));
          }
        }
        add(merge(gs), "spine");
        break;
      }
      const gs: BufferGeometry[] = [];
      for (const [y, z] of [[a, a], [a, -a], [-a, a], [-a, -a]] as const) gs.push(new BoxGeometry(L, bar, bar).translate(0, y, z));
      const n = Math.max(1, Math.min(60, Math.round(L / (2 * a))));
      for (let i = 0; i <= n; i++) {
        const x = -L / 2 + (i * L) / n;
        gs.push(new BoxGeometry(bar * 0.8, 2 * a, bar * 0.8).translate(x, 0, a), new BoxGeometry(bar * 0.8, 2 * a, bar * 0.8).translate(x, 0, -a), new BoxGeometry(bar * 0.8, bar * 0.8, 2 * a).translate(x, a, 0), new BoxGeometry(bar * 0.8, bar * 0.8, 2 * a).translate(x, -a, 0));
      }
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + ((i + 0.5) * L) / n;
        const len = Math.hypot(L / n, 2 * a);
        for (const z of [a, -a]) gs.push(new BoxGeometry(len, bar * 0.5, bar * 0.5).rotateZ(Math.atan2(2 * a, L / n) * (i % 2 ? 1 : -1)).translate(x, 0, z));
      }
      add(merge(gs), "spine");
      break;
    }
    case "solar":
    case "radiator": {
      // A wing reaching out (+y) from its root, its width along the ship; a short boom where it meets the carrier.
      const span = s.span_m ?? Math.max(4 * R, L);
      const t = Math.max(0.04, Math.min(0.12, L * 0.02));
      const boom = Math.min(0.3, span * 0.03);
      const wing = new BoxGeometry(L, span - boom, t).translate(0, (span + boom) / 2, 0);
      if (s.taper !== undefined || s.sweep_m) {
        // One that narrows to its tip (the same taper and sweep a strut plate has).
        const pos = wing.attributes.position!;
        const [tip, back] = [s.taper ?? 1, s.sweep_m ?? 0];
        for (let i = 0; i < pos.count; i++) {
          const out = (pos.getY(i) - boom) / (span - boom);
          pos.setX(i, pos.getX(i) > 0 ? L / 2 - out * back : -L / 2 + out * (L - back - tip * L));
        }
        wing.computeVertexNormals();
      }
      add(wing, q.part.kind === "solar" ? "cells" : "radiators");
      add(cylX(t, t, boom * 1.2, 8).rotateZ(Math.PI / 2).translate(0, boom / 2, 0), "spine");
      break;
    }
    case "dish": {
      // A bowl facing out (+y) on a stalk.
      const pts: Vector2[] = [];
      const depth = Math.max(L * 0.6, R * 0.25);
      for (let i = 0; i <= 10; i++) {
        const r = (R * i) / 10;
        pts.push(V2(r, depth * 0.3 + ((r * r) / (R * R)) * depth * 0.7));
      }
      add(new LatheGeometry(pts, seg), "hull");
      add(new CylinderGeometry(Math.max(0.03, R * 0.04), Math.max(0.03, R * 0.04), depth * 0.6, 8).translate(0, depth * 0.3, 0), "spine");
      break;
    }
    case "engine": {
      // A bell: wide at the stern, a throat, a chamber and its mount ahead (the profile's radii, as shares of R).
      const prof = s.profile && s.profile.length > 1 ? s.profile : ([[0, 1], [0.7, 0.45], [1, 0.35]] as [number, number][]);
      const [ta, tr] = prof.length > 2 ? prof[prof.length - 2]! : [0.7, 0.4];
      const pts: Vector2[] = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        pts.push(V2(R * (tr * 0.75 + (1 - tr * 0.75) * (1 - t) ** 1.6), -L / 2 + t * ta * L));
      }
      const top = prof[prof.length - 1]![1] * R;
      pts.push(V2(top, -L / 2 + ta * L + L * 0.05), V2(top, L / 2), V2(0, L / 2));
      add(lathe(pts, seg), "drive");
      break;
    }
    case "power": {
      add(cylX(R, R, L * 0.75, seg).translate(-L * 0.08, 0, 0), "hull");
      const fins: BufferGeometry[] = [];
      for (let i = 0; i < 6; i++) fins.push(new BoxGeometry(L * 0.6, Math.max(0.02, R * 0.06), R * 0.55).translate(-L * 0.08, 0, R * 1.2).rotateX((i * Math.PI) / 3));
      add(merge(fins), "radiators");
      add(cylX(R * 0.5, R * 0.5, L * 0.25, seg).translate(L * 0.375, 0, 0), "spine");
      break;
    }
    case "bay": {
      // An open bay: a shell with a gap along its top, a ring at each end, a back wall.
      const gap = (80 * Math.PI) / 180;
      // Turned onto x, angle 0 is straight up (+z): the gap is centred there.
      // Cut away, it is open on the viewer's side (-y, angle 90 degrees) as well, so what it holds shows.
      const from = cut ? Math.PI / 2 + 0.7 : gap / 2;
      add(new CylinderGeometry(R, R, L, seg, 1, true, from, Math.PI * 2 - gap / 2 - from).rotateZ(-Math.PI / 2), "hull");
      add(merge([-L / 2, L / 2].map((x) => new TorusGeometry(R, Math.max(0.04, R * 0.06), 6, seg).rotateY(Math.PI / 2).translate(x, 0, 0))), "spine");
      add(cylX(R * 0.98, R * 0.98, Math.max(0.02, L * 0.01), seg).translate(-L / 2, 0, 0), "dark");
      break;
    }
    case "sensor": {
      add(new BoxGeometry(L, 1.6 * R, 1.6 * R), "hull");
      add(merge([[-0.25, 0.35], [0.1, -0.35], [0.3, 0.3]].map(([x, z]) => new SphereGeometry(R * 0.3, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(x! * L, 0.8 * R, z! * R))), "hull");
      add(cylX(R * 0.25, R * 0.25, R * 0.3, 12).translate(L / 2 + R * 0.15, 0, 0), "dark");
      break;
    }
    case "shield":
      if (s.profile && s.profile.length > 1) {
        // A shadow shield: a cone, wide towards the crew.
        add(lathe([V2(0, -L / 2), ...s.profile.map(([a, r]) => V2(r * R, -L / 2 + a * L)), V2(0, L / 2)], seg), "spine");
        break;
      }
      add(lathe([V2(0, -L / 2 - R * 0.05), V2(R * 0.7, -L / 2), V2(R, -L / 2 + 0.3 * L), V2(R, L / 2), V2(0, L / 2)], seg), "shield");
      break;
    case "weapon": {
      // A mount on the hull and a barrel along the ship; a beam's barrel ends in its mirror, as wide as its aperture.
      add(cylX(R, R, L * 0.25, seg).translate(-L * 0.375, 0, 0), "hull");
      add(cylX(R * 0.3, R * 0.3, L * 0.75, 12).translate(L * 0.125, 0, 0), "dark");
      if (q.part.weapon?.kind === "beam") add(cylX(R * 0.9, R * 0.9, Math.max(0.05, L * 0.04), seg).translate(L / 2, 0, 0), "drive");
      break;
    }
    case "legs":
      // A strut with its foot pad at the stern end (a lander stands on its tail).
      add(merge([cylX(R, R, L, 10), cylX(R * 4.5, R * 4.5, Math.max(0.05, L * 0.05), 16).translate(-L / 2, 0, 0)]), "spine");
      break;
    default: {
      // Any other lathe follows its own profile; without one, a can.
      const prof = s.profile && s.profile.length > 1 ? s.profile : ([[0, 1], [1, 1]] as [number, number][]);
      add(lathe(crisp([V2(0, -L / 2), ...prof.map(([a, r]) => V2(r * R, -L / 2 + a * L)), V2(0, L / 2)]), seg), "hull");
    }
  }
  return out;
}

/** A shape turned over, z for -z: its corners, the way they face, and the order its faces go round in. */
function mirrored(g: BufferGeometry): void {
  g.scale(1, 1, -1);
  for (const a of Object.values(g.attributes)) {
    // Not indexed: three corners to a face, the last two changed over.
    const v = a.array;
    const k = a.itemSize;
    for (let i = 0; i + 2 < a.count; i += 3) for (let j = 0; j < k; j++) [v[(i + 1) * k + j], v[(i + 2) * k + j]] = [v[(i + 2) * k + j]!, v[(i + 1) * k + j]!];
  }
}

/** A placed part's shapes in the build's frame (x along the ship from the stern, z up): the part's own shape moved to
 * where it sits, flat parts turned to reach out along their clock, hull parts facing out. `cut` opens bays and habitats on
 * the viewer's side (the mock-up's Cutaway), so what they hold shows. */
export function partShapes(q: PlacedPart, seg: number, o: { cut?: boolean } = {}): ShapePiece[] {
  const L = q.part.shape.length_m;
  // A flat-sided part's corners are the build's own (y across, z up), wherever it is clipped: it is not turned to its clock.
  const form = formOf(q.part);
  const formed = form !== null;
  const flat = formed ? form.flat === true : !q.part.shape.solids && (q.part.kind === "solar" || q.part.kind === "radiator" || q.part.kind === "dish" || q.part.kind === "wing" || (q.part.kind === "shell" && q.part.shape.hint === "panel"));
  // A many-sided body (an octagonal probe bus) is drawn with that many sides round.
  const drawn = local(q, (!formed && q.part.shape.hint !== "truss" && q.part.shape.sides) || seg, o.cut === true);
  // Makers with no use for light cut no windows; a part drawn as solids, or in its own form, keeps the piece, dark.
  const pieces = !q.built.unlit ? drawn : formed || q.part.shape.solids ? drawn.map((p) => (p.finish === "window" ? { ...p, finish: "dark" as const } : p)) : drawn.filter((p) => p.finish !== "window" || (p.geometry.dispose(), false));
  // A turned part (at a port, flipped, on a turned carrier): its own axes, as columns, set on the shape about its centre.
  const m = q.m && !q.m.every((v, i) => v === [1, 0, 0, 0, 1, 0, 0, 0, 1][i]) ? q.m : null;
  const turn = m ? new Matrix4().set(m[0], m[3], m[6], 0, m[1], m[4], m[7], 0, m[2], m[5], m[8], 0, 0, 0, 0, 1) : null;
  const c = q.c ?? [q.x0 + L / 2, q.y, q.z];
  // Leaning in: each slice moved over by its share, from the stern end's lean to the nose end's.
  const by = leanOf(q);
  const over = by ? new Matrix4().set(1, 0, 0, 0, (by.nose[0] - by.stern[0]) / L, 1, 0, (by.stern[0] + by.nose[0]) / 2, (by.nose[1] - by.stern[1]) / L, 0, 1, (by.stern[1] + by.nose[1]) / 2, 0, 0, 0, 1) : null;
  // Flat sides are lit flat: each face its own light, with an edge between.
  if (!formed && q.part.shape.sides && q.part.shape.hint !== "truss")
    for (const p of pieces) {
      const g = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry;
      g.computeVertexNormals();
      g.userData.metres = true;
      p.geometry = g;
    }
  for (const p of pieces) {
    // A wing that lies flat across the ship's axis, its face along it (the four-wing X of ATV and Skylab's telescope).
    if (q.part.shape.look === "flat") p.geometry.rotateY(Math.PI / 2);
    if (flat) {
      // One that is not the same above and below keeps its top up on the far side too.
      if (formed && ((q.roll_deg % 360) + 360) % 360 >= 180) mirrored(p.geometry);
      // Reach out along the clock: +y turned onto (sin c, cos c) in (y, z). On the axis a dish faces forward.
      if (q.part.kind === "dish" && q.built.place !== "hull" && q.built.place !== "port") p.geometry.rotateZ(-Math.PI / 2);
      else p.geometry.rotateX(((90 - q.roll_deg) * Math.PI) / 180);
    } else if (formed && q.built.place === "hull") {
      // A shaped part on a hull keeps its own top (+z) facing out wherever it is clocked, so an engine's mouth meets its fairing.
      p.geometry.rotateX((-q.roll_deg * Math.PI) / 180);
    }
    if (over) p.geometry.applyMatrix4(over);
    if (turn) p.geometry.applyMatrix4(turn);
    p.geometry.translate(c[0], c[1], c[2]);
    ownPanels(p.geometry, q.key, p.finish === "window" ? ROOM_M : 0);
  }
  return pieces;
}

/** The part a ship's name is lettered on: its biggest crew or tank part, one on the axis or the viewer's side first;
 * or the hull round it, when it is inside one. What floats has it on the envelope that holds it up. */
export function nameCarrier(placed: readonly PlacedPart[]): PlacedPart | null {
  const held = placed.find(isEnvelope);
  if (held) return held;
  let best: PlacedPart | null = null;
  let score = 0;
  for (const q of placed) {
    if (!["habitat", "tank", "stage", "bay"].includes(q.part.kind)) continue;
    // The lettering runs along x, so it goes on a part that does.
    if (q.m && Math.abs(q.m[0]) < 0.99) continue;
    const near = q.y <= 1e-6 ? 1 : 0.4;
    const a = q.part.shape.length_m * q.part.shape.radius_m * (q.part.kind === "habitat" ? 3 : 1) * near;
    if (a > score) (score = a), (best = q);
  }
  return best && (hullOver(best, placed) ?? best);
}

/** The hull that hides a part: a closed shell wider than it, on the same line, over its middle. */
function hullOver(q: PlacedPart, placed: readonly PlacedPart[]): PlacedPart | undefined {
  const { length_m: L, radius_m: R } = q.part.shape;
  const mid = q.x0 + L / 2;
  return placed.find((h) => {
    const s = h.part.shape;
    if (h.part.kind !== "shell" || s.hint !== "lathe" || s.radius_m <= R || s.length_m < 0.6 * L) return false;
    return h.x0 < mid && h.x0 + s.length_m > mid && Math.hypot(h.y - q.y, h.z - q.z) < 0.1 * R;
  });
}
