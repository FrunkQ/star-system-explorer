// Rocks drawn as shapes near the eye (GU5, ground design 3.3 and 7): a shared set of generated rock shapes, drawn once
// per placed rock by instancing, sat on the rock's own stamp in the baked ground (ground-rocks.ts), so far off the
// rock is a bump in the ground and near it is a shape with a silhouette, and the two agree where they hand over.
//
// The shapes: ROCK_SHAPES small meshes made once at start, each the solid inside a handful of keyed planes that touch
// the rock profile's superellipse (power 6 angular, 4 slabby, 2 round, the same powers as the stamp): flat broken
// faces with worn edges, and the ground's own fine grain on them (gpu-relief.ts). Each is a unit rock: half-axes 1 and 1 across, 1 high, with a
// buried foot. A placed rock scales it to its axes and height, turns it to its facing, and sits it on the ground.
//
// Light: the surface view's own (GroundLight), so a rock is lit like the ground. Its colour is the bare rock's
// at its kernel sample (ground-relief.ts coverContrast; the ground's where the two cannot be told apart; the rock's own
// mineral colour waits on rock columns, S9), with the ground's mantle lying on what faces up, by the mantle's share. Its sunlight share is worked on the processor when the rock is placed: whether the drawn ground's
// own horizon toward the sun stands over the rock's top. Its sky share is the open half-space over its face.
//
// Cost: rocks are placed one size class a frame (the class the eye has moved furthest within), so placing never stalls
// a frame (a class is a few milliseconds at most on the ultra tier). The tier's cap (GROUND_MARCH.rocks) bounds the
// instances; none on the basic tier and phones, where rocks are bumps in the ground only.
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedInterleavedBuffer, InstancedMesh, Matrix4, Vector3 } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, dot, float, instancedDynamicBufferAttribute, int, length, max, mix, normalWorld, normalize, positionLocal, positionWorld, select, smoothstep, uniform, vec2, vec3, vec4 } from "three/tsl";
import type { Node } from "three/webgpu";
import { bounceOf, MID_VARY, sunVisOf, type GroundLight } from "./gpu-ground.ts";
import { FACE_HURST, FACE_PIXELS, FACE_SLOPE, groundCover, type Relief } from "./gpu-relief.ts";
import type { GroundClipmap, NearRock } from "./ground-clipmap.ts";
import { STRUCTURE } from "./ground-materials.ts";
import { ROCK_SHAPES } from "./ground-rocks.ts";
import { mix32, unit24 } from "./place-noise.ts";
import { inHole } from "./ground-solids.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** A rock shape is drawn this much larger than its stamp, so the shape hides the bump it stands on. */
export const SHAPE_OVER_STAMP = 1.05;
/** How far a unit rock's foot reaches below the ground, as a share of its height (buried, so it never floats). */
export const ROCK_FOOT = 0.35;
/** Rocks narrower than this are not drawn as shapes, m (they stay bumps in the ground). */
export const SHAPE_FROM_M = 0.1;
/** A rock is drawn as a shape out to this many times its width from the eye. */
export const SHAPE_REACH = 240;
/** Past this many times its width it is drawn with fewer triangles (it is under some ten pixels wide). */
const PLAIN_FROM = 70;
/** Steps of the march toward the sun from each rock (2.2 times longer each: out past a kilometre from a 5 cm rock). */
const SUN_MARCH = 14;
/** A class is placed again once the eye has moved this share of its reach. */
export const REPLACE_AFTER = 0.08;
/** How much farther rocks are looked for than the last one drawn. */
const SPARE = 1.15;

/** Planes round a rock of shape group 0 (angular), 1 (slabby), 2 (round): broken along few, or worn by many. */
const FACES = [13, 11, 40] as const;
/** How sharply two faces meet (a power mean over the planes): a broken edge a few hundredths of the rock wide, or a worn round one. */
const EDGE = [26, 20, 9] as const;
/** Triangle rows along each edge of the icosahedron, less one: enough to carry the edges between the faces. */
const ROCK_DETAIL = 3;
/** The same, for a rock far off. */
const PLAIN_DETAIL = 1;
/** How much of the sky a standing face sees at its foot, where the ground and the rocks beside it hide the rest. */
const FOOT_SKY = 0.5;

/** A unit rock: positions and outward normals (x, y, z), indexed the same, no index buffer. */
export interface RockShape {
  positions: Float32Array;
  normals: Float32Array;
}

/**
 * The unit rock shapes. A rock is what is left of a block after it broke along a few planes, so each shape is the solid
 * inside a handful of keyed planes, every one just touching the rock's own stamp in the ground (its superellipse,
 * `rockProfile`): the shape always covers the bump it stands on. The normals are the planes' own, turning from one to
 * the next over the edge, so a face is one flat face however many triangles draw it.
 */
export function rockShapes(detail = ROCK_DETAIL): RockShape[] {
  const out: RockShape[] = [];
  for (let s = 0; s < ROCK_SHAPES; s++) {
    const group = Math.floor(s / 4);
    const p = group === 2 ? 2 : group === 1 ? 4 : 6;
    // The stamp's surface as points, for how far out a plane must stand to touch it.
    const stamp: [number, number, number][] = [];
    for (let a = 0; a < 48; a++)
      for (let l = 0; l <= 8; l++) {
        const t = (a / 48) * 2 * Math.PI;
        const c = Math.cos(t);
        const sn = Math.sin(t);
        const rho = (Math.pow(Math.abs(c), p) + Math.pow(Math.abs(sn), p)) ** (-1 / p) * (l / 8);
        stamp.push([c * rho, sn * rho, Math.sqrt(Math.max(0, 1 - (l / 8) ** p))]);
      }
    const planes: [number, number, number, number][] = [];
    const count = FACES[group]!;
    const turn = 2 * Math.PI * unit24(mix32((0x51ed27 ^ (s * 977)) >>> 0));
    for (let f = 0; f < count; f++) {
      const h = mix32((0x2b5f1d ^ (s * 977 + f * 131)) >>> 0);
      // Spread evenly over the upper half and a little under it (a golden-angle spiral), each knocked off its place.
      const z = Math.max(-0.15, Math.min(1, 1 - ((f + 0.5) / count) * 1.12 + (unit24(h) - 0.5) * 0.3));
      const t = turn + f * 2.399963 + (unit24(mix32(h ^ 0x9e37)) - 0.5) * 0.9;
      const r = Math.sqrt(1 - z * z);
      const n: [number, number, number] = [r * Math.cos(t), r * Math.sin(t), z];
      let off = 0;
      for (const q of stamp) off = Math.max(off, n[0] * q[0] + n[1] * q[1] + n[2] * q[2]);
      planes.push([...n, off]);
    }
    const ico = new IcosahedronGeometry(1, detail);
    const pos = ico.getAttribute("position") as BufferAttribute;
    const positions = new Float32Array(pos.count * 3);
    const normals = new Float32Array(pos.count * 3);
    const k = EDGE[group]!;
    const out1: number[] = [];
    // Worn edges cut a little inside the planes: how much larger the whole must be to hide its bump again.
    let grow = 1;
    for (let v = 0; v < pos.count; v++) {
      const l = Math.hypot(pos.getX(v), pos.getY(v), pos.getZ(v)) || 1;
      const d = [pos.getX(v) / l, pos.getY(v) / l, pos.getZ(v) / l] as const;
      // Out along d to the nearest plane, the planes blended by a power mean where two are about as near.
      let sum = 0;
      const n = [0, 0, 0];
      for (const [nx, ny, nz, off] of planes) {
        const near = Math.max(0, nx * d[0] + ny * d[1] + nz * d[2]) / off;
        const w = near ** (k - 1) / off;
        sum += near ** k;
        ((n[0] = n[0]! + w * nx), (n[1] = n[1]! + w * ny), (n[2] = n[2]! + w * nz));
      }
      // Below every plane (straight down) the foot closes it.
      const r = Math.min(1.6, sum > 0 ? sum ** (-1 / k) : 1.6);
      out1.push(d[0] * r, d[1] * r, d[2] * r);
      if (d[2] > 0) {
        const across = Math.abs(d[0]) ** p + Math.abs(d[1]) ** p;
        let [lo, hi] = [0, 2];
        for (let it = 0; it < 24; it++) {
          const at = (lo + hi) / 2;
          if (across * at ** p + (d[2] * at) ** 2 < 1) lo = at;
          else hi = at;
        }
        grow = Math.max(grow, lo / r);
      }
      const nl = Math.hypot(n[0]!, n[1]!, n[2]!);
      normals.set(nl > 0 ? [n[0]! / nl, n[1]! / nl, n[2]! / nl] : [0, 0, -1], v * 3);
    }
    for (let c = 0; c < out1.length; c++) positions[c] = c % 3 === 2 ? Math.max(-ROCK_FOOT, out1[c]! * grow) : out1[c]! * grow;
    ico.dispose();
    out.push({ positions, normals });
  }
  return out;
}

export interface RocksGpu {
  readonly group: Group;
  /** Moves whenever the rocks drawn change, for what is drawn from them (their shadows). */
  readonly version: number;
  /** Place the rocks round the eye (one size class a call), and move them with it. Returns the rocks drawn. */
  place(c: GroundClipmap, eye: [number, number, number], sun: [number, number, number], visible: boolean, sun_radius?: number): number;
  /** Whether a size class still waits to be placed or lit again (one is done a call): the view should draw again. */
  readonly busy: boolean;
  dispose(): void;
}

/** The structure whose reflectance numbers a rock of shape group 0 (angular), 1 (slabby), 2 (round) is lit by. */
const ROCK_STRUCTURE = [STRUCTURE["angular rubble"]!, STRUCTURE["jointed bedrock"]!, STRUCTURE["gravel lag"]!] as const;

/**
 * `sunReflect` is the ground's own reflectance model (gpu-ground.ts): a rock is lit by the same law as the ground it
 * stands on, with a rock structure's numbers, so the two differ only where their faces and reflectance differ.
 */
export function createRocksGpu(light: GroundLight, cap: number, sunReflect: (kind: Node, alb: Node, nrm: Node, p: Node) => Node, relief: Relief): RocksGpu {
  const group = new Group();
  group.frustumCulled = false;
  const perShape = Math.max(1, Math.ceil((cap * 2) / ROCK_SHAPES));
  const shapes = [...rockShapes(), ...rockShapes(PLAIN_DETAIL)];
  const meshes: InstancedMesh[] = [];
  // Per-rock colour and sunlight share. Given to the shader as the buffers themselves: a BufferAttribute handed to
  // instancedDynamicBufferAttribute is copied into a buffer of the node's own, and its needsUpdate never reaches the
  // GPU (the first values would stay for good: midday sunlight on rocks after sunset).
  const albs: InstancedInterleavedBuffer[] = [];
  const suns: InstancedInterleavedBuffer[] = [];
  const mantles: InstancedInterleavedBuffer[] = [];
  const uEye = uniform(new Vector3(0, 0, 0));
  const mats: MeshBasicNodeMaterial[] = [];
  for (let s = 0; s < shapes.length; s++) {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(shapes[s]!.positions, 3));
    g.setAttribute("normal", new BufferAttribute(shapes[s]!.normals, 3));
    const mantle = new InstancedInterleavedBuffer(new Float32Array(perShape * 4), 4);
    mantle.setUsage(DynamicDrawUsage);
    const alb = new InstancedInterleavedBuffer(new Float32Array(perShape * 3), 3);
    const sun = new InstancedInterleavedBuffer(new Float32Array(perShape), 1);
    alb.setUsage(DynamicDrawUsage);
    sun.setUsage(DynamicDrawUsage);
    const m = new MeshBasicNodeMaterial();
    m.colorNode = Fn(() => {
      const own: N = instancedDynamicBufferAttribute(alb, "vec3");
      const over: N = instancedDynamicBufferAttribute(mantle, "vec4");
      const shade = instancedDynamicBufferAttribute(sun, "float") as unknown as Node<"float">;
      const face: N = normalize(normalWorld);
      // The grain on the face: laid flat on what faces up, along and up what stands (fixed to the place, as the ground's).
      const up = face.z.greaterThan(0.6);
      const across = vec2(face.y.negate(), face.x).div(max(length(face.xy), float(1e-4)));
      const ax = select(up, vec3(1, 0, 0), vec3(across.x, across.y, 0));
      const ay = select(up, vec3(0, 1, 0), normalize(vec3(0, 0, 1).sub(face.mul(face.z))));
      const at = positionWorld.add(uEye);
      const near = relief.pixel();
      const px = { ...near, foot: near.foot.mul(FACE_PIXELS) };
      const grain: N = relief.at(vec2(dot(at, ax), dot(at, ay)), ax, ay, px, float(FACE_SLOPE), float(FACE_HURST));
      const nrm: N = normalize(face.sub(ax.mul(grain.slope.x).add(ay.mul(grain.slope.y))));
      // What lies on the ground lies on the rock's top too, never on its sides.
      const lies = groundCover(over.w.mul(smoothstep(float(0.45), float(0.9), face.z)), grain.rank, float(0.2), px.foot);
      const a: N = mix(own, over.xyz, lies).mul(float(1).add(grain.rank.sub(0.5).mul(2 * MID_VARY)));
      // The open sky over the face: all of it facing up, half of it facing sideways, a little facing down.
      const sky = mix(float(0.15), float(1), max(nrm.z.mul(0.5).add(0.5), float(0))).mul(grain.open).mul(mix(mix(float(FOOT_SKY), float(1), smoothstep(float(0), float(0.6), positionLocal.z)), float(1), max(face.z, float(0))));
      const p = positionWorld;
      const kind = int(ROCK_STRUCTURE[Math.floor((s % ROCK_SHAPES) / 4)] ?? ROCK_STRUCTURE[0]);
      const lit = light.lit(sunReflect(kind, a, nrm, p), nrm, p, shade.mul(sunVisOf(light, p, nrm)), float(0)).add(light.lit(a, nrm, p, float(0), sky)).add(bounceOf(light, a, p, nrm));
      return vec4(light.seen(lit, p), 1);
    })();
    const mesh = new InstancedMesh(g, m, perShape);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 40;
    meshes.push(mesh);
    albs.push(alb);
    suns.push(sun);
    mantles.push(mantle);
    mats.push(m);
    group.add(mesh);
  }

  // Each class's rocks as last placed, and where the eye was then.
  const byClass = new Map<number, { x: number; y: number; up: number; widths: number; rocks: NearRock[]; sun: Map<number, number> }>();
  let lastMap: GroundClipmap | null = null;
  let lastVersion = -1;
  // Classes placed before level 0 last moved: kept on screen until their turn comes again.
  const stale = new Set<number>();
  // The sun the rocks' sunlight shares were worked for: a move of more than about a degree works them again.
  let lastSun: [number, number, number] = [0, 0, 0];
  const M = new Matrix4();

  /**
   * How much of the sun clears the drawn ground's own horizon from a rock's middle, by the ground's own rule
   * (gpu-ground.ts vShade): a march toward the sun in steps growing 2.2 times, out past a kilometre, the world's curve
   * taken off each sample, and the sun's disc (`sun_radius`) as the soft edge. A sun under the world's horizon lights
   * no rock, as it lights no ground.
   */
  const sunShare = (c: GroundClipmap, r: NearRock, sun: [number, number, number], sunR: number, perNode: readonly [number, number, number, number]): number => {
    if (sun[2] < -0.05) return 0;
    const flat = Math.hypot(sun[0], sun[1]) || 1e-6;
    const R = c.s.radius_m;
    const mid = r.z + r.rock.h / 2;
    // Along the sun's heading in nodes a metre: straight over the few kilometres of the march.
    const [xi, xj, yi, yj] = perNode;
    const det = xi * yj - xj * yi;
    const di = (yj * (sun[0] / flat) - xj * (sun[1] / flat)) / det;
    const dj = (xi * (sun[1] / flat) - yi * (sun[0] / flat)) / det;
    let best = -10;
    for (let s = 0, d = Math.max(0.6 * r.rock.a, 0.05); s < SUN_MARCH; s++, d *= 2.2) {
      const z = c.heightAtNode(r.rock.px + di * d, r.rock.py + dj * d);
      if (Number.isFinite(z)) best = Math.max(best, (z - d * d / (2 * R) - mid) / d);
    }
    const horizon = Math.atan(best);
    const up = Math.asin(Math.max(-1, Math.min(1, sun[2])));
    const t = Math.max(0, Math.min(1, (up - horizon + sunR) / (2 * sunR)));
    return t * t * (3 - 2 * t);
  };

  /** A rock of one class as a number: its cell (whole numbers under 2^26 a side on the largest worlds' finest class). */
  const rockKey = (r: NearRock): number => r.rock.i * 2 ** 26 + r.rock.j;

  /** Rocks leave the drawing one by one over the last two fifths of the reach, so no patch of them ends on a line. */
  const thinned = (r: NearRock): number => 1 + 0.65 * ((Math.imul(Math.imul(r.rock.i, 0x9e3779b1) ^ r.rock.j, 0x85ebca6b) >>> 8) / 2 ** 24);
  /** How many of its widths off a rock is looked for now. */
  let widths = SHAPE_REACH;
  let version = 0;

  let busy = false;
  return {
    group,
    get version() {
      return version;
    },
    get busy() {
      return busy;
    },
    place(c, eye, sun, visible, sun_radius = 0.0047) {
      group.visible = visible && cap > 0;
      if (cap <= 0 || !c.rockClasses.length) {
        for (const m of meshes) m.count = 0;
        busy = false;
        return 0;
      }
      if (c !== lastMap) ((widths = SHAPE_REACH), byClass.clear(), stale.clear(), (lastMap = c), (lastVersion = -1));
      const v0 = c.levels[0]!.version;
      if (sun[0] * lastSun[0] + sun[1] * lastSun[1] + sun[2] * lastSun[2] < 0.99985) {
        lastSun = [sun[0], sun[1], sun[2]];
        for (const k of byClass.keys()) stale.add(k);
      }
      if (v0 !== lastVersion) {
        lastVersion = v0;
        for (const k of byClass.keys()) stale.add(k);
      }
      // The class the eye has moved furthest within, as a share of its reach (new ground: all of them, one a call).
      let pick = -1;
      let worst = REPLACE_AFTER;
      // From high up only rocks big enough to be seen are looked for, so the count goes to those.
      const under = c.heightAt(eye[0], eye[1]);
      const up = Number.isFinite(under) ? Math.max(0, eye[2] - under) : 0;
      for (const k of c.rockClasses) {
        const reach = widths * (c.s.spacing_m / 2 ** k) / 3;
        if (reach < SHAPE_FROM_M * widths) continue;
        const was = byClass.get(k);
        const moved = !was ? Infinity : stale.has(k) ? 1e9 : was.widths < widths * 0.8 ? 1 : Math.hypot(eye[0] - was.x, eye[1] - was.y, up - was.up) / reach;
        if (moved > worst) ((worst = moved), (pick = k));
      }
      if (pick >= 0) {
        // Sunlight worked for a rock holds until the sun or the ground moves.
        const known = stale.has(pick) ? undefined : byClass.get(pick)?.sun;
        stale.delete(pick);
        const rocks = c.rocksNearIn(pick, eye[0], eye[1], SHAPE_FROM_M, widths, up);
        const s = new Map<number, number>();
        if (known) for (const r of rocks) { const was = known.get(rockKey(r)); if (was !== undefined) s.set(rockKey(r), was); }
        byClass.set(pick, { x: eye[0], y: eye[1], up, widths, rocks, sun: s });
        // Pack every class's rocks into the shapes' instances, nearest for their size first, up to the cap.
        const all: { r: NearRock; sun: Map<number, number>; rank: number }[] = [];
        for (const e of byClass.values()) for (const r of e.rocks) all.push({ r, sun: e.sun, rank: r.rank * thinned(r) });
        all.sort((a, b) => a.rank - b.rank);
        // Where the count ends is as far as rocks are looked for next time, with some to spare: from the ground far more are
        // within reach than are ever drawn, and looking for them all cost frames (the RTX 4070 fell to its basic tier).
        const last = all.length > cap ? all[cap]!.rank : SHAPE_REACH;
        widths = Math.min(SHAPE_REACH, Math.max(last * SPARE, 40));
        const perNode = c.metresPerNode(...c.nodeOfLocal(eye[0], eye[1]));
        version++;
        const counts = new Array<number>(meshes.length).fill(0);
        const R = c.s.radius_m;
        let drawn = 0;
        // No rock over a hole a true 3D piece cuts in the ground (a cave's opening, ground-solids.ts): it would float.
        const holes = c.s.holes ?? [];
        for (const { r, sun: shares } of all) {
          if (drawn >= cap) break;
          if (holes.length && holes.some((h) => inHole(h, r.x, r.y))) continue;
          const k = r.rock.shape + (r.rank > PLAIN_FROM ? ROCK_SHAPES : 0);
          const i = counts[k]!;
          if (i >= perShape) continue;
          counts[k] = i + 1;
          drawn++;
          const d2 = r.x * r.x + r.y * r.y;
          const drop = d2 / (2 * R) + (d2 * d2) / (8 * R * R * R);
          const ax = (r.rock.a / 2) * SHAPE_OVER_STAMP;
          const bx = (r.rock.b / 2) * SHAPE_OVER_STAMP;
          const hz = r.rock.h * SHAPE_OVER_STAMP;
          const cs = r.rock.cos;
          const sn = r.rock.sin;
          M.set(cs * ax, -sn * bx, 0, r.x, sn * ax, cs * bx, 0, r.y, 0, 0, hz, r.z - drop, 0, 0, 0, 1);
          meshes[k]!.setMatrixAt(i, M);
          const L = c.look;
          const C = c.grain;
          const share = c.recipe0[r.q0 * 4 + 3]! / 255;
          const back = share > 0.02 ? (1 - share) / share : 0;
          for (let b = 0; b < 3; b++) {
            const [mean, more] = [L[r.q0 * 4 + b]!, C[r.q0 * 4 + b]!];
            albs[k]!.array[i * 3 + b] = Math.max(0.003, mean + more);
            mantles[k]!.array[i * 4 + b] = Math.max(0.003, mean - more * back);
          }
          mantles[k]!.array[i * 4 + 3] = share;
          let share_sun = shares.get(rockKey(r));
          if (share_sun === undefined) shares.set(rockKey(r), (share_sun = sunShare(c, r, sun, sun_radius, perNode)));
          suns[k]!.array[i] = share_sun;
        }
        for (let k = 0; k < meshes.length; k++) {
          meshes[k]!.count = counts[k]!;
          meshes[k]!.instanceMatrix.needsUpdate = true;
          albs[k]!.needsUpdate = true;
          suns[k]!.needsUpdate = true;
          mantles[k]!.needsUpdate = true;
        }
      }
      // The rocks sit in the site's frame; the eye is at the origin.
      group.position.set(-eye[0], -eye[1], -eye[2]);
      uEye.value.set(eye[0], eye[1], eye[2]);
      // Still to do: a class marked stale (the sun moved, the ground changed) or never placed.
      busy = stale.size > 0 || c.rockClasses.some((k) => c.s.spacing_m / 2 ** k / 3 >= SHAPE_FROM_M && !byClass.has(k));
      let n = 0;
      for (const m of meshes) n += m.count;
      return n;
    },
    dispose() {
      for (const m of meshes) m.geometry.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
