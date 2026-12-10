// Rocks drawn as shapes near the eye (GU5, ground design 3.3 and 7): a shared set of generated rock shapes, drawn once
// per placed rock by instancing, sat on the rock's own stamp in the baked ground (ground-rocks.ts), so far off the
// rock is a bump in the ground and near it is a shape with a silhouette, and the two agree where they hand over.
//
// The shapes: ROCK_SHAPES small meshes made once at start from a subdivided icosahedron, pushed out to the rock
// profile's superellipse (power 6 angular, 4 slabby, 2 round, the same powers as the stamp), roughened by a few
// keyed lumps, the angular and slabby ones drawn faceted. Each is a unit rock: half-axes 1 and 1 across, 1 high, with a
// buried foot. A placed rock scales it to its axes and height, turns it to its facing, and sits it on the ground.
//
// Light: the surface view's own (GroundLight), so a rock is lit like the ground. Its colour is the kernel's ground
// colour at its kernel sample (the same reflectance the ground under it draws; the rock's own mineral colour waits on
// rock columns, S9). Its sunlight share is worked on the processor when the rock is placed: whether the drawn ground's
// own horizon toward the sun stands over the rock's top. Its sky share is the open half-space over its face.
//
// Cost: rocks are placed one size class a frame (the class the eye has moved furthest within), so placing never stalls
// a frame (a class is a few milliseconds at most on the ultra tier). The tier's cap (GROUND_MARCH.rocks) bounds the
// instances; none on the basic tier and phones, where rocks are bumps in the ground only.
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedInterleavedBuffer, InstancedMesh, Matrix4 } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, float, instancedDynamicBufferAttribute, int, max, mix, normalWorld, normalize, positionWorld, vec4 } from "three/tsl";
import type { Node } from "three/webgpu";
import { bounceOf, sunVisOf, type GroundLight } from "./gpu-ground.ts";
import type { GroundClipmap, NearRock } from "./ground-clipmap.ts";
import { STRUCTURE } from "./ground-materials.ts";
import { ROCK_SHAPES } from "./ground-rocks.ts";
import { mix32, unit24 } from "./place-noise.ts";
import { inHole } from "./ground-solids.ts";

/** A rock shape is drawn this much larger than its stamp, so the shape hides the bump it stands on. */
export const SHAPE_OVER_STAMP = 1.05;
/** How far a unit rock's foot reaches below the ground, as a share of its height (buried, so it never floats). */
export const ROCK_FOOT = 0.35;
/** Rocks narrower than this are not drawn as shapes, m (they stay bumps in the ground). */
export const SHAPE_FROM_M = 0.1;
/** A rock is drawn as a shape out to this many times its width from the eye. */
export const SHAPE_REACH = 120;
/** Steps of the march toward the sun from each rock (2.2 times longer each: out past a kilometre from a 5 cm rock). */
const SUN_MARCH = 14;
/** A class is placed again once the eye has moved this share of its reach. */
export const REPLACE_AFTER = 0.08;

/** The unit rock shapes: positions (x, y, z) and the triangles, per shape (non-indexed, so angular ones are faceted). */
export function rockShapes(detail = 2): Float32Array[] {
  const out: Float32Array[] = [];
  for (let s = 0; s < ROCK_SHAPES; s++) {
    const group = Math.floor(s / 4);
    const p = group === 2 ? 2 : group === 1 ? 4 : 6;
    const ico = new IcosahedronGeometry(1, detail).toNonIndexed();
    const pos = ico.getAttribute("position") as BufferAttribute;
    const arr = new Float32Array(pos.count * 3);
    // A few keyed lumps per shape: directions and strengths from the shape's number (presentation only).
    const lumps: [number, number, number, number][] = [];
    for (let l = 0; l < 7; l++) {
      const h = mix32((0x51ed27 ^ (s * 977 + l * 131)) >>> 0);
      const z = 2 * unit24(h) - 1;
      const t = 2 * Math.PI * unit24(mix32(h ^ 0x9e37));
      const r = Math.sqrt(1 - z * z);
      lumps.push([r * Math.cos(t), r * Math.sin(t), z, (group === 2 ? 0.08 : 0.14) * (0.5 + unit24(mix32(h ^ 0x7f4a)))]);
    }
    for (let v = 0; v < pos.count; v++) {
      let x = pos.getX(v);
      let y = pos.getY(v);
      let z = pos.getZ(v);
      const l = Math.hypot(x, y, z) || 1;
      ((x /= l), (y /= l), (z /= l));
      // The superellipse across (as the stamp's profile), and the same power up the side.
      const rxy = Math.hypot(x, y);
      if (rxy > 1e-9) {
        const c = Math.abs(x / rxy);
        const sn = Math.abs(y / rxy);
        const rho = Math.pow(Math.pow(c, p) + Math.pow(sn, p), -1 / p);
        x *= rho;
        y *= rho;
      }
      if (z > 0) z = Math.pow(z, 2 / p);
      let bump = 1;
      for (const [lx, ly, lz, a] of lumps) bump += a * Math.max(0, x * lx + y * ly + z * lz - 0.55);
      ((x *= bump), (y *= bump), (z *= bump));
      // The foot: below the ground the shape tapers and stops (buried).
      if (z < 0) z = Math.max(-ROCK_FOOT, z * ROCK_FOOT);
      arr.set([x, y, z], v * 3);
    }
    ico.dispose();
    out.push(arr);
  }
  return out;
}

export interface RocksGpu {
  readonly group: Group;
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
export function createRocksGpu(light: GroundLight, cap: number, sunReflect: (kind: Node, alb: Node, nrm: Node, p: Node) => Node): RocksGpu {
  const group = new Group();
  group.frustumCulled = false;
  const perShape = Math.max(1, Math.ceil((cap * 2) / ROCK_SHAPES));
  const shapes = rockShapes();
  const meshes: InstancedMesh[] = [];
  // Per-rock colour and sunlight share. Given to the shader as the buffers themselves: a BufferAttribute handed to
  // instancedDynamicBufferAttribute is copied into a buffer of the node's own, and its needsUpdate never reaches the
  // GPU (the first values would stay for good: midday sunlight on rocks after sunset).
  const albs: InstancedInterleavedBuffer[] = [];
  const suns: InstancedInterleavedBuffer[] = [];
  const mats: MeshBasicNodeMaterial[] = [];
  for (let s = 0; s < ROCK_SHAPES; s++) {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(shapes[s]!, 3));
    g.computeVertexNormals();
    const alb = new InstancedInterleavedBuffer(new Float32Array(perShape * 3), 3);
    const sun = new InstancedInterleavedBuffer(new Float32Array(perShape), 1);
    alb.setUsage(DynamicDrawUsage);
    sun.setUsage(DynamicDrawUsage);
    const m = new MeshBasicNodeMaterial();
    m.colorNode = Fn(() => {
      const a = instancedDynamicBufferAttribute(alb, "vec3");
      const shade = instancedDynamicBufferAttribute(sun, "float") as unknown as Node<"float">;
      const nrm = normalize(normalWorld);
      // The open sky over the face: all of it facing up, half of it facing sideways, a little facing down.
      const sky = mix(float(0.15), float(1), max(nrm.z.mul(0.5).add(0.5), float(0)));
      const p = positionWorld;
      const kind = int(ROCK_STRUCTURE[Math.floor(s / 4)] ?? ROCK_STRUCTURE[0]);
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
    mats.push(m);
    group.add(mesh);
  }

  // Each class's rocks as last placed, and where the eye was then.
  const byClass = new Map<number, { x: number; y: number; rocks: NearRock[]; sun: Float32Array }>();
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
  const sunShare = (c: GroundClipmap, r: NearRock, sun: [number, number, number], sunR: number): number => {
    if (sun[2] < -0.05) return 0;
    const flat = Math.hypot(sun[0], sun[1]) || 1e-6;
    const R = c.s.radius_m;
    const mid = r.z + r.rock.h / 2;
    let best = -10;
    for (let s = 0, d = Math.max(0.6 * r.rock.a, 0.05); s < SUN_MARCH; s++, d *= 2.2) {
      const z = c.heightAt(r.x + (sun[0] / flat) * d, r.y + (sun[1] / flat) * d);
      if (Number.isFinite(z)) best = Math.max(best, (z - d * d / (2 * R) - mid) / d);
    }
    const horizon = Math.atan(best);
    const up = Math.asin(Math.max(-1, Math.min(1, sun[2])));
    const t = Math.max(0, Math.min(1, (up - horizon + sunR) / (2 * sunR)));
    return t * t * (3 - 2 * t);
  };

  let busy = false;
  return {
    group,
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
      if (c !== lastMap) (byClass.clear(), stale.clear(), (lastMap = c), (lastVersion = -1));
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
      for (const k of c.rockClasses) {
        const reach = SHAPE_REACH * (c.s.spacing_m / 2 ** k) / 3;
        if (reach < SHAPE_FROM_M * SHAPE_REACH) continue;
        const was = byClass.get(k);
        const moved = !was ? Infinity : stale.has(k) ? 1e9 : Math.hypot(eye[0] - was.x, eye[1] - was.y) / reach;
        if (moved > worst) ((worst = moved), (pick = k));
      }
      if (pick >= 0) {
        stale.delete(pick);
        const rocks = c.rocksNearIn(pick, eye[0], eye[1], SHAPE_FROM_M, SHAPE_REACH);
        const s = new Float32Array(rocks.length);
        rocks.forEach((r, i) => (s[i] = sunShare(c, r, sun, sun_radius)));
        byClass.set(pick, { x: eye[0], y: eye[1], rocks, sun: s });
        // Pack every class's rocks into the shapes' instances, nearest for their size first, up to the cap.
        const all: { r: NearRock; s: number }[] = [];
        for (const e of byClass.values()) e.rocks.forEach((r, i) => all.push({ r, s: e.sun[i]! }));
        all.sort((a, b) => a.r.rank - b.r.rank);
        const counts = new Array<number>(ROCK_SHAPES).fill(0);
        const R = c.s.radius_m;
        let drawn = 0;
        // No rock over a hole a true 3D piece cuts in the ground (a cave's opening, ground-solids.ts): it would float.
        const holes = c.s.holes ?? [];
        for (const { r, s: sh } of all) {
          if (drawn >= cap) break;
          if (holes.length && holes.some((h) => inHole(h, r.x, r.y))) continue;
          const k = r.rock.shape;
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
          albs[k]!.array.set([L[r.q0 * 4]!, L[r.q0 * 4 + 1]!, L[r.q0 * 4 + 2]!], i * 3);
          suns[k]!.array[i] = sh;
        }
        for (let k = 0; k < ROCK_SHAPES; k++) {
          meshes[k]!.count = counts[k]!;
          meshes[k]!.instanceMatrix.needsUpdate = true;
          albs[k]!.needsUpdate = true;
          suns[k]!.needsUpdate = true;
        }
      }
      // The rocks sit in the site's frame; the eye is at the origin.
      group.position.set(-eye[0], -eye[1], -eye[2]);
      // Still to do: a class marked stale (the sun moved, the ground changed) or never placed.
      busy = stale.size > 0 || c.rockClasses.some((k) => SHAPE_REACH * (c.s.spacing_m / 2 ** k) / 3 >= SHAPE_FROM_M * SHAPE_REACH && !byClass.has(k));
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
