// The windows of a craft or a base standing on a world's ground, lit by the rooms behind them (IL1): the same windows and
// the same rooms as in space (hull-windows.ts, materials/rooms.ts), in the ground's own paint. A thing on the ground is
// drawn from its pieces (ship-mesh.ts), so its panes are laid over it as one more mesh.
import { BufferAttribute, BufferGeometry, Mesh, Vector3 } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { attribute, select, uniform, vec3 } from "three/tsl";
import { partShapes, ROOM_M } from "./builder-shapes.ts";
import { hullWindows, lookedInto, windowed, windowPieces } from "./hull-windows.ts";
import { roomBehind } from "./materials/rooms.ts";
import { formOf } from "./part-form.ts";
import { isRoom } from "./room-pieces.ts";
import { indoorLights, roomsLit } from "./running-lights.ts";
import type { BuildRecipe, PlacedPart } from "./ship-build.ts";
import type { Piece } from "./ship-design.ts";
import { shipMesh } from "./ship-mesh.ts";
import type { LanderPaint } from "./surface-lander.ts";

/** How bright the brightest wall of a lit room is, candela per square metre: a well lit office's (fudge register, IL1-indoor-lights). */
export const ROOM_NITS = 150;
/** The same of a cabin whose crew fly in the dark, its lights down so they can see out: a dimmed instrument panel's (fudge register, TV22-night-flight). */
export const CABIN_NIGHT_NITS = 0.5;
/** A flying craft's rooms, cd/m²: turned down as its star goes down where it flies (`star_z`: the sine of its height), full by day. */
export function cabinNits(star_z: number): number {
  const day = Math.min(1, Math.max(0, (star_z + 0.1) / 0.2));
  return CABIN_NIGHT_NITS * (ROOM_NITS / CABIN_NIGHT_NITS) ** day;
}
/** How far a lit pane stands off the one it is laid over, m. */
const PROUD_M = 0.02;
const DARK_PANE = [0.025, 0.028, 0.03] as const;
const FRAME = [0.16, 0.155, 0.145] as const;

/** The panes of a build and the frames round them, in its own frame, metres. */
export interface LitRooms {
  positions: Float32Array;
  normals: Float32Array;
  /** Where on its wall each point is, metres, one room to a pane; which way along it that runs; and 1 on a pane, 0 on a frame. */
  uvs: Float32Array;
  tangents: Float32Array;
  panes: Float32Array;
  /** The part each point is on. */
  keys: { key: string; from: number; to: number }[];
  /** How lit it is, 0 to 1. */
  indoor: number;
  /** The floor each point is on, where the build has more than one (ground-levels.ts). */
  of?: Uint16Array;
}

/** What is lit from inside of a build on the ground; null for one with no lights, or no windows. `pieces`: what a
 * base's walls are drawn from. `o.whole`: the build these parts are some of. `o.on`: the floor a part is on. */
export function litRooms(recipe: BuildRecipe, placed: readonly PlacedPart[], pieces: readonly Piece[] = [], o: { whole?: readonly PlacedPart[]; on?: ((key: string) => number) | null } = {}): LitRooms | null {
  const indoor = indoorLights(recipe);
  if (!(indoor > 0)) return null;
  const to = { p: [] as number[], n: [] as number[], uv: [] as number[], t: [] as number[], on: [] as number[] };
  const keys: LitRooms["keys"] = [];
  const add = (key: string, g: BufferGeometry, pane: boolean, proud = 0) => {
    const flat = g.index ? g.toNonIndexed() : g;
    const [p, n, uv, t] = ["position", "normal", "uv", "tangent"].map((a) => flat.attributes[a]);
    const from = to.on.length;
    for (let i = 0; i < p!.count; i++) {
      to.p.push(p!.getX(i) + proud * n!.getX(i), p!.getY(i) + proud * n!.getY(i), p!.getZ(i) + proud * n!.getZ(i));
      to.n.push(n!.getX(i), n!.getY(i), n!.getZ(i));
      to.uv.push(uv?.getX(i) ?? 0, uv?.getY(i) ?? 0);
      to.t.push(t?.getX(i) ?? 1, t?.getY(i) ?? 0, t?.getZ(i) ?? 0, 1);
      to.on.push(pane ? 1 : 0);
    }
    keys.push({ key, from, to: to.on.length });
    if (flat !== g) flat.dispose();
    g.dispose();
  };
  const dark = new Set(placed.filter((q) => q.built.unlit).map((q) => q.key));
  const here = new Set(placed.map((q) => q.key));
  if (windowed(recipe)) for (const [key, list] of windowPieces(hullWindows(o.whole ?? placed).filter((w) => here.has(w.key)))) for (const s of list) add(key, s.geometry, s.finish === "window");
  // A cockpit's glass and a can's own ports, in what somebody rides in.
  for (const q of placed) {
    if (dark.has(q.key) || isRoom(q.part.shape) || !(formOf(q.part) || ["habitat", "pod"].includes(q.part.kind))) continue;
    for (const s of lookedInto(partShapes(q, 28))) if (s.finish === "window" && s.geometry.attributes["tangent"]) add(q.key, s.geometry, true, PROUD_M);
      else s.geometry.dispose();
  }
  // A base's rooms: the outer face of each window in their walls, a room to each.
  let room = 0;
  for (const p of pieces) {
    if (!p.pane || dark.has(p.part ?? "")) continue;
    for (const b of Object.values(shipMesh({ pieces: [p] }, { segments: 4, panel_m: 1 }).surfaces)) add(p.part ?? "", wallPane(b, room++), true);
  }
  if (!to.on.length) return null;
  const f = (v: number[]) => new Float32Array(v);
  const of = o.on ? Uint16Array.from(keys.flatMap((k) => new Array<number>(k.to - k.from).fill(o.on!(k.key)))) : null;
  return { ...(of ? { of } : {}), positions: f(to.p), normals: f(to.n), uvs: f(to.uv), tangents: f(to.t), panes: f(to.on), keys, indoor };
}

/** The two broad faces of a window's thin block, a hair proud of it, measured along the wall and up it. */
function wallPane(b: { positions: Float32Array; indices: Uint32Array }, room: number): BufferGeometry {
  const at = (i: number) => new Vector3().fromArray(b.positions, 3 * b.indices[i]!);
  const faces: { v: Vector3[]; n: Vector3; area: number }[] = [];
  for (let i = 0; i + 2 < b.indices.length; i += 3) {
    const v = [at(i), at(i + 1), at(i + 2)];
    const n = v[1]!.clone().sub(v[0]!).cross(v[2]!.clone().sub(v[0]!));
    const area = n.length();
    if (area > 0 && Math.abs(n.x) < 0.7 * area) faces.push({ v, n: n.divideScalar(area), area });
  }
  const most = Math.max(...faces.map((x) => x.area));
  const broad = faces.filter((x) => x.area > 0.6 * most);
  const mid = broad.flatMap((x) => x.v).reduce((s, v) => s.add(v), new Vector3()).divideScalar(3 * broad.length || 1);
  const [p, n, uv, t] = [[], [], [], []] as number[][] as [number[], number[], number[], number[]];
  for (const x of broad) {
    const along = new Vector3(0, -x.n.z, x.n.y).normalize();
    for (const v of x.v) {
      p.push(...v.clone().addScaledVector(x.n, PROUD_M).toArray());
      n.push(...x.n.toArray());
      const off = v.clone().sub(mid);
      uv.push((room + 0.5) * ROOM_M + along.dot(off), 0.5 * ROOM_M + off.x);
      t.push(...along.toArray(), 1);
    }
  }
  const g = new BufferGeometry();
  for (const [name, a, k] of [["position", p, 3], ["normal", n, 3], ["uv", uv, 2], ["tangent", t, 4]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(a), k));
  return g;
}

/** What draws them on the ground: one material however many craft, each as lit as its own lights say. */
export function roomPanes(paint: LanderPaint) {
  const uLight = uniform(new Vector3(0, 0, 0));
  const uShare = uniform(0).onObjectUpdate(({ object }) => (object?.userData["rooms"] as number | undefined) ?? 0);
  const mat = new MeshBasicNodeMaterial();
  const pane = attribute<"float">("pane", "float");
  const shell = select(pane.greaterThan(0.5), vec3(...DARK_PANE), vec3(...FRAME)) as Node<"vec3">;
  mat.colorNode = paint.lit(shell).add(paint.glow(uLight.mul(roomBehind([ROOM_M, ROOM_M, 1.4], uShare)).mul(pane) as Node<"vec3">)) as Node<"vec4">;
  return {
    /** The light of a room's brightest wall, in the picture's units. */
    light(rgb: readonly number[] | undefined) {
      uLight.value.set(rgb?.[0] ?? 0, rgb?.[1] ?? 0, rgb?.[2] ?? 0);
    },
    /** A mesh of them. `positions` and `normals`: where they stand here, if not as they are in the build. */
    mesh(r: LitRooms, positions = r.positions, normals = r.normals): Mesh {
      const g = new BufferGeometry();
      for (const [name, a, k] of [["position", positions, 3], ["normal", normals, 3], ["uv", r.uvs, 2], ["tangent", r.tangents, 4], ["pane", r.panes, 1]] as const) g.setAttribute(name, new BufferAttribute(a, k));
      const m = new Mesh(g, mat);
      m.frustumCulled = false;
      m.userData["rooms"] = roomsLit(r.indoor);
      // They lie on the hull, which casts their shadow for them.
      m.userData["glows"] = true;
      return m;
    },
    dispose: () => mat.dispose(),
  };
}
