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
// Cost: rocks are placed one size class at a time (the class the eye has moved furthest within), and that work is spread
// over frames, PLACE_MS in each: a class done in one go took 15 to 54 ms, and the RTX 4070 fell to its basic tier, which
// draws no rocks at all (26 Dec 2026). The rocks last placed stay on screen until the new ones are ready, and go to the
// graphics card only then. The tier's cap (GROUND_MARCH.rocks) bounds the instances; none on the basic tier and phones,
// where rocks are bumps in the ground only.
import { BufferAttribute, BufferGeometry, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Vector3 } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, attribute, dot, float, fract, int, max, mix, normalWorld, normalize, positionGeometry, positionWorld, select, sin, smoothstep, uniform, vec2, vec3, vec4 } from "three/tsl";
import type { Node } from "three/webgpu";
import { bounceOf, MID_VARY, standVisOf, type GroundLight } from "./gpu-ground.ts";
import { FACE_HURST, FACE_PIXELS, FACE_SLOPE, groundCover, wallAlong, type Relief } from "./gpu-relief.ts";
import type { GroundClipmap, NearRock } from "./ground-clipmap.ts";
import { STRUCTURE } from "./ground-materials.ts";
import { CELL_HI, CELL_LO, PEBBLE_MIN_M, ROCK_SHAPES } from "./ground-rocks.ts";
import { mix32, unit24 } from "./place-noise.ts";
import { inHole } from "./ground-solids.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** A rock shape is drawn this much larger than its stamp, so the shape hides the bump it stands on. */
export const SHAPE_OVER_STAMP = 1.05;
/** How far a unit rock's foot reaches below its middle's ground, as a share of its height (buried; a flat rock on a steep slope needs it all, or its downhill side floats). */
export const ROCK_FOOT = 1.5;
/** Rocks narrower than this are not drawn as shapes, m (they stay bumps in the ground). */
export const SHAPE_FROM_M = 0.1;
/** A rock is drawn as a shape out to this many times its width from the eye. */
export const SHAPE_REACH = 240;
/** A rock under SHAPE_FROM_M, and a pebble, counts as this much farther off: drawn from half as many of its widths, so that they seldom take a boulder's place in the count, and few enough to place as the eye moves. */
const SMALL_FARTHER = 2;
/** Past this many times its width it is drawn with fewer triangles (it is under some ten pixels wide). */
const PLAIN_FROM = 70;
/** Steps of the march toward the sun from each rock (2.2 times longer each: out past a kilometre from a 5 cm rock). */
const SUN_MARCH = 14;
/** A class is placed again once the eye has moved this share of its reach. */
export const REPLACE_AFTER = 0.08;
/** Time a frame gives to placing rocks, ms, and the share of the last frame's time where frames are slow anyway (a GPU in
 * software takes seconds a frame: the same few milliseconds in each would leave the ground bare for minutes). */
const PLACE_MS = 2.5;
const PLACE_SHARE = 0.15;
/** Matrices that fit the smallest uniform buffer WebGPU promises (64 KiB of 64 bytes each). */
const UNIFORM_MATRICES = 1024;
/** Rocks go one by one from the reach over this down to it (`thinned`). */
const THIN_MOST = 1.65;
/** Numbers kept for a placed rock: its matrix, its own colour, the mantle's colour and share. */
const KEPT = 16 + 3 + 4;
/** How finely rocks are told apart by their rank (distance over width) when the nearest for their size are drawn first. */
const RANKS = 4096;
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
      const dz = pos.getZ(v) / l;
      const flat = Math.hypot(pos.getX(v), pos.getY(v));
      // Under the ground's level the sides go straight down from the outline there to the foot, closed underneath.
      const under = dz < 0 && flat > 0;
      const by = under ? flat : l;
      const d = [pos.getX(v) / by, pos.getY(v) / by, under ? 0 : dz] as const;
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
      const close = under ? Math.min(1, (1 + dz) * 4) : 1;
      out1.push(d[0] * r * close, d[1] * r * close, under ? Math.max(-ROCK_FOOT, dz * 2 * ROCK_FOOT) : d[2] * r);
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
      // A side under the ground's level stands upright, however the face over it leans (kept leaning, it was coloured and
      // grained as a top: brown, with streaks down it, where a slope leaves it bare).
      if (under) n[2] = 0;
      const nl = Math.hypot(n[0]!, n[1]!, n[2]!);
      normals.set(nl > 0 ? [n[0]! / nl, n[1]! / nl, n[2]! / nl] : [0, 0, -1], v * 3);
    }
    for (let c = 0; c < out1.length; c++) positions[c] = c % 3 === 2 ? Math.max(-ROCK_FOOT, out1[c]! * grow) : out1[c]! * grow;
    ico.dispose();
    out.push({ positions, normals });
  }
  return out;
}

/** One class's rocks as placed: where the eye was, then for each rock what its instance is written from. */
interface Placed {
  x: number;
  y: number;
  up: number;
  widths: number;
  /** Levels of ground then filled, up to the one its smallest rock stands on. */
  deep: number;
  count: number;
  kept: Float32Array;
  key: Float64Array;
  rank: Float32Array;
  shape: Uint8Array;
  /** Where its sunlight is worked: level-0 node numbers, the height of its middle, the march's first step. */
  at: Float64Array;
  /** Its sunlight share (NaN: not worked yet, as it has not been drawn). */
  sun: Float32Array;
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
  // Over 1,024 always: three.js keeps fewer matrices than that in a uniform buffer and sends them again every frame.
  const perShape = Math.max(UNIFORM_MATRICES + 1, Math.ceil((cap * 2) / ROCK_SHAPES));
  const shapes = [...rockShapes(), ...rockShapes(PLAIN_DETAIL)];
  const meshes: InstancedMesh[] = [];
  // Per-rock colour, and its middle with its sunlight share: attributes of each mesh's own geometry, read by name, so one
  // material serves every mesh and what is written in them reaches the GPU.
  const albs: InstancedBufferAttribute[] = [];
  const suns: InstancedBufferAttribute[] = [];
  const mantles: InstancedBufferAttribute[] = [];
  const uEye = uniform(new Vector3(0, 0, 0));
  // One material for each of the three rock structures, shared by its shapes: with one a shape the same shader's text was
  // written 24 times over, 0.6 s of the page in one go (Chrome, RTX 4070, 30 Dec 2026).
  const mats: MeshBasicNodeMaterial[] = [];
  const matOf = (of: number): MeshBasicNodeMaterial => {
    if (mats[of]) return mats[of];
    const m = new MeshBasicNodeMaterial();
    m.colorNode = Fn(() => {
      const own: N = attribute("own", "vec3");
      const over: N = attribute("mantle", "vec4");
      const placed: N = attribute("placed", "vec4");
      const shade = placed.w as Node<"float">;
      const face: N = normalize(normalWorld);
      // The grain on the face, measured from the rock's own middle, each rock on its own part of the picture: laid flat on
      // what faces up, upright on what stands, along the nearest of a few fixed directions. Axes that lie in the face
      // itself turn as it curves and keep the place on them near 0 all the way round, which stretched one line of the
      // picture into bent bands (RTX 4070, 27 Dec 2026). The change from one to the next is a wavy line.
      const at = positionWorld.add(uEye.sub(placed.xyz));
      const part: N = fract(placed.xy.mul(vec2(0.618034, 0.754878))).mul(64);
      const wave: N = sin(dot(at, vec3(5.1, 3.7, 8.3)).add(part.x)).add(sin(dot(at, vec3(-11.3, 13.9, 17.1)).add(part.y))).mul(0.3);
      const up = face.z.add(wave.mul(0.1)).greaterThan(0.6);
      const along = wallAlong(face.xy, wave);
      const ax = select(up, vec3(1, 0, 0), vec3(along.x, along.y, 0));
      const ay = select(up, vec3(0, 1, 0), vec3(0, 0, 1));
      const near = relief.pixel();
      const px = { ...near, foot: near.foot.mul(FACE_PIXELS) };
      const grain: N = relief.at(vec2(dot(at, ax), dot(at, ay)).add(part), ax, ay, px, float(FACE_SLOPE), float(FACE_HURST));
      const nrm: N = normalize(face.sub(ax.mul(grain.slope.x).add(ay.mul(grain.slope.y))));
      // What lies on the ground lies on the rock's top too, never on its sides.
      const lies = groundCover(over.w.mul(smoothstep(float(0.45), float(0.9), face.z)), grain.rank, float(0.2), px.foot);
      const a: N = mix(own, over.xyz, lies).mul(float(1).add(grain.rank.sub(0.5).mul(2 * MID_VARY)));
      // The open sky over the face: all of it facing up, half of it facing sideways, a little facing down.
      const sky = mix(float(0.15), float(1), max(nrm.z.mul(0.5).add(0.5), float(0))).mul(grain.open).mul(mix(mix(float(FOOT_SKY), float(1), smoothstep(float(0), float(0.6), positionGeometry.z)), float(1), max(face.z, float(0))));
      const p = positionWorld;
      const kind = int(ROCK_STRUCTURE[of] ?? ROCK_STRUCTURE[0]);
      const lit = light.lit(sunReflect(kind, a, nrm, p), nrm, p, shade.mul(standVisOf(light, p, nrm)), float(0)).add(light.lit(a, nrm, p, float(0), sky)).add(bounceOf(light, a, p, nrm));
      return vec4(light.seen(lit, p), 1);
    })();
    return (mats[of] = m);
  };
  for (let s = 0; s < shapes.length; s++) {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(shapes[s]!.positions, 3));
    g.setAttribute("normal", new BufferAttribute(shapes[s]!.normals, 3));
    const mantle = new InstancedBufferAttribute(new Float32Array(perShape * 4), 4);
    const alb = new InstancedBufferAttribute(new Float32Array(perShape * 3), 3);
    const sun = new InstancedBufferAttribute(new Float32Array(perShape * 4), 4);
    g.setAttribute("mantle", mantle);
    g.setAttribute("own", alb);
    g.setAttribute("placed", sun);
    const mesh = new InstancedMesh(g, matOf(Math.floor((s % ROCK_SHAPES) / 4)), perShape);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 40;
    meshes.push(mesh);
    albs.push(alb);
    suns.push(sun);
    mantles.push(mantle);
    group.add(mesh);
  }

  // Each class's rocks as last placed, and where the eye was then.
  const byClass = new Map<number, Placed>();
  let lastMap: GroundClipmap | null = null;
  let lastVersion = -1;
  // Classes placed before level 0 last moved: kept on screen until their turn comes again.
  const stale = new Set<number>();
  // The sun the rocks' sunlight shares were worked for: a move of more than about a degree works them again.
  let lastSun: [number, number, number] = [0, 0, 0];
  /**
   * How much of the sun clears the drawn ground's own horizon from a rock's middle, by the ground's own rule
   * (gpu-ground.ts vShade): a march toward the sun in steps growing 2.2 times, out past a kilometre, the world's curve
   * taken off each sample, and the sun's disc (`sun_radius`) as the soft edge. A sun under the world's horizon lights
   * no rock, as it lights no ground.
   */
  const sunShare = (c: GroundClipmap, at: Float64Array, q: number, sun: [number, number, number], sunR: number, perNode: readonly [number, number, number, number]): number => {
    if (sun[2] < -0.05) return 0;
    const flat = Math.hypot(sun[0], sun[1]) || 1e-6;
    const R = c.s.radius_m;
    const [px, py, mid, first] = [at[q]!, at[q + 1]!, at[q + 2]!, at[q + 3]!];
    // Along the sun's heading in nodes a metre: straight over the few kilometres of the march.
    const [xi, xj, yi, yj] = perNode;
    const det = xi * yj - xj * yi;
    const di = (yj * (sun[0] / flat) - xj * (sun[1] / flat)) / det;
    const dj = (xi * (sun[1] / flat) - yi * (sun[0] / flat)) / det;
    let best = -10;
    for (let s = 0, d = first; s < SUN_MARCH; s++, d *= 2.2) {
      const z = c.heightAtNode(px + di * d, py + dj * d);
      if (Number.isFinite(z)) best = Math.max(best, (z - d * d / (2 * R) - mid) / d);
    }
    const horizon = Math.atan(best);
    const up = Math.asin(Math.max(-1, Math.min(1, sun[2])));
    const t = Math.max(0, Math.min(1, (up - horizon + sunR) / (2 * sunR)));
    return t * t * (3 - 2 * t);
  };

  /** A rock of one class as a number: its cell (whole numbers under 2^26 a side on the largest worlds' finest class). */
  const rockKey = (r: NearRock): number => (r.rock.i % 2 ** 26) * 2 ** 26 + (r.rock.j % 2 ** 26);

  /** Rocks leave the drawing one by one over the last two fifths of the reach, so no patch of them ends on a line. */
  const thinned = (r: NearRock): number => 1 + (THIN_MOST - 1) * ((Math.imul(Math.imul(r.rock.i, 0x9e3779b1) ^ r.rock.j, 0x85ebca6b) >>> 8) / 2 ** 24);
  /** How many of its widths off a rock is looked for now. */
  let widths = SHAPE_REACH;
  let version = 0;

  /** The widest rock class k holds, m. */
  const widestOf = (c: GroundClipmap, k: number): number => (c.s.spacing_m / 2 ** k) * CELL_HI;
  /** The classes with a rock near enough to draw from `up` metres over the ground. */
  const seenFrom = (c: GroundClipmap, up: number): number[] =>
    [...c.rockClasses, ...c.pebbleClasses].filter((k) => widestOf(c, k) > SHAPE_FROM_M || (widestOf(c, k) * SHAPE_REACH) / SMALL_FARTHER > up * 1.05);

  /** The levels filled now that class k's rocks stand on: when more are, they have moved a little. */
  const deepFor = (c: GroundClipmap, k: number): number => Math.min(c.filledLevels, c.footLevel((c.s.spacing_m / 2 ** k) * CELL_LO) + 1);

  /** The rocks of class k round the eye, then every class's nearest for their size into the buffers. Stops at each `yield`. */
  function* placing(c: GroundClipmap, k: number, eye: readonly [number, number], up: number, sun: [number, number, number], sun_radius: number): Generator<void, void, void> {
    // Sunlight worked for a rock holds until the sun or the ground moves.
    const was = stale.has(k) ? undefined : byClass.get(k);
    const known = new Map<number, number>();
    if (was) for (let q = 0; q < was.count; q++) if (!Number.isNaN(was.sun[q]!)) known.set(was.key[q]!, was.sun[q]!);
    stale.delete(k);
    const [version0, sun0] = [c.levels[0]!.version, lastSun];
    const deep = deepFor(c, k);
    const R = c.s.radius_m;
    // No rock over a hole a true 3D piece cuts in the ground (a cave's opening, ground-solids.ts): it would float.
    const holes = c.s.holes ?? [];
    const kept: number[] = [];
    const key: number[] = [];
    const rank: number[] = [];
    const shape: number[] = [];
    const at: number[] = [];
    const lit: number[] = [];
    for (const row of c.rocksNearRows(k, eye[0], eye[1], PEBBLE_MIN_M, widestOf(c, k) <= SHAPE_FROM_M ? widths / SMALL_FARTHER : widths, up)) {
      for (const r of row) {
        const farther = r.rock.d < SHAPE_FROM_M ? SMALL_FARTHER : 1;
        if (r.rank * farther > widths) continue;
        if (holes.length && holes.some((h) => inHole(h, r.x, r.y))) continue;
        const d2 = r.x * r.x + r.y * r.y;
        const drop = d2 / (2 * R) + (d2 * d2) / (8 * R * R * R);
        const ax = (r.rock.a / 2) * SHAPE_OVER_STAMP;
        const bx = (r.rock.b / 2) * SHAPE_OVER_STAMP;
        const hz = r.rock.h * SHAPE_OVER_STAMP;
        const cs = r.rock.cos;
        const sn = r.rock.sin;
        kept.push(cs * ax, sn * ax, 0, 0, -sn * bx, cs * bx, 0, 0, 0, 0, hz, 0, r.x, r.y, r.z - drop, 1);
        const share = c.recipe0[r.q0 * 4 + 3]! / 255;
        const back = share > 0.02 ? (1 - share) / share : 0;
        for (let b = 0; b < 3; b++) kept.push(Math.max(0.003, c.look[r.q0 * 4 + b]! + c.grain[r.q0 * 4 + b]!));
        for (let b = 0; b < 3; b++) kept.push(Math.max(0.003, c.look[r.q0 * 4 + b]! - c.grain[r.q0 * 4 + b]! * back));
        kept.push(share);
        key.push(rockKey(r));
        rank.push(r.rank * farther * thinned(r));
        shape.push(r.rock.shape + (r.rank > PLAIN_FROM ? ROCK_SHAPES : 0));
        // What its sunlight is worked from, once it is known to be drawn.
        at.push(r.rock.px, r.rock.py, r.z + r.rock.h / 2, Math.max(0.6 * r.rock.a, 0.05));
        lit.push(known.get(rockKey(r)) ?? Number.NaN);
      }
      yield;
    }
    byClass.set(k, { x: eye[0], y: eye[1], up, widths, deep, count: key.length, kept: Float32Array.from(kept), key: Float64Array.from(key), rank: Float32Array.from(rank), shape: Uint8Array.from(shape), at: Float64Array.from(at), sun: Float32Array.from(lit) });
    // The ground or the sun moved on meanwhile: this class takes its turn again.
    if (c.levels[0]!.version !== version0 || lastSun !== sun0) stale.add(k);
    yield;

    // Every class's rocks, nearest for their size first, up to the cap: counted into RANKS steps of rank, not sorted.
    const classes = [...byClass.values()];
    const starts = new Uint32Array(RANKS + 1);
    const step = (r: number) => Math.min(RANKS - 1, Math.floor((r / (SHAPE_REACH * THIN_MOST)) * RANKS));
    let total = 0;
    for (const e of classes) {
      total += e.count;
      for (let q = 0; q < e.count; q++) starts[step(e.rank[q]!) + 1]!++;
    }
    for (let i = 0; i < RANKS; i++) starts[i + 1]! += starts[i]!;
    yield;
    const whose = new Uint8Array(total);
    const which = new Uint32Array(total);
    for (let e = 0; e < classes.length; e++)
      for (let q = 0; q < classes[e]!.count; q++) {
        const o = starts[step(classes[e]!.rank[q]!)]!++;
        whose[o] = e;
        which[o] = q;
      }
    // Where the count ends is as far as rocks are looked for next time, with some to spare: from the ground far more are
    // within reach than are ever drawn, and looking for them all cost frames (the RTX 4070 fell to its basic tier).
    const last = total > cap ? classes[whose[cap]!]!.rank[which[cap]!]! : SHAPE_REACH;
    widths = Math.min(SHAPE_REACH, Math.max(last * SPARE, 40));
    yield;
    const perNode = c.metresPerNode(...c.nodeOfLocal(eye[0], eye[1]));
    const counts = new Array<number>(meshes.length).fill(0);
    const slot = new Uint32Array(Math.min(total, cap));
    let drawn = 0;
    for (let o = 0; o < total && drawn < cap; o++) {
      const e = classes[whose[o]!]!;
      const q = which[o]!;
      const m = e.shape[q]!;
      if (counts[m]! >= perShape) continue;
      counts[m]!++;
      slot[drawn++] = o;
      if (Number.isNaN(e.sun[q]!)) e.sun[q] = sunShare(c, e.at, q * 4, sun, sun_radius, perNode);
      if (o % 32 === 31) yield;
    }
    yield;

    // All at once, so no frame shows half of the old rocks and half of the new.
    counts.fill(0);
    for (let d = 0; d < drawn; d++) {
      const e = classes[whose[slot[d]!]!]!;
      const q = which[slot[d]!]!;
      const m = e.shape[q]!;
      const i = counts[m]!++;
      const o = q * KEPT;
      const [matrix, alb, mantle] = [meshes[m]!.instanceMatrix.array, albs[m]!.array, mantles[m]!.array];
      for (let b = 0; b < 16; b++) matrix[i * 16 + b] = e.kept[o + b]!;
      for (let b = 0; b < 3; b++) alb[i * 3 + b] = e.kept[o + 16 + b]!;
      for (let b = 0; b < 4; b++) mantle[i * 4 + b] = e.kept[o + 19 + b]!;
      for (let b = 0; b < 3; b++) suns[m]!.array[i * 4 + b] = e.kept[o + 12 + b]!;
      suns[m]!.array[i * 4 + 3] = e.sun[q]!;
    }
    version++;
    for (let m = 0; m < meshes.length; m++) {
      meshes[m]!.count = counts[m]!;
      if (!counts[m]) continue;
      for (const [buffer, size] of [[meshes[m]!.instanceMatrix, 16], [albs[m]!, 3], [mantles[m]!, 4], [suns[m]!, 4]] as const) {
        buffer.clearUpdateRanges();
        buffer.addUpdateRange(0, counts[m]! * size);
        buffer.needsUpdate = true;
      }
    }
  }

  let busy = false;
  let job: Generator<void, void, void> | null = null;
  let lastCall = Number.NaN;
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
        job = null;
        busy = false;
        return 0;
      }
      if (c !== lastMap) ((widths = SHAPE_REACH), byClass.clear(), stale.clear(), (job = null), (lastMap = c), (lastVersion = -1), meshes.forEach((m) => (m.count = 0)));
      const v0 = c.levels[0]!.version;
      if (sun[0] * lastSun[0] + sun[1] * lastSun[1] + sun[2] * lastSun[2] < 0.99985) {
        lastSun = [sun[0], sun[1], sun[2]];
        for (const k of byClass.keys()) stale.add(k);
      }
      if (v0 !== lastVersion) {
        lastVersion = v0;
        for (const k of byClass.keys()) stale.add(k);
      }
      // From high up only rocks big enough to be seen are looked for, so the count goes to those.
      const under = c.heightAt(eye[0], eye[1]);
      const up = Number.isFinite(under) ? Math.max(0, eye[2] - under) : 0;
      const seen = seenFrom(c, up);
      // Too small to see from here now: its place in the count goes to the others.
      for (const k of byClass.keys()) if (!seen.includes(k)) (byClass.delete(k), stale.delete(k));
      // The class the eye has moved furthest within, as a share of its reach (new ground: all of them, in turn), or -1.
      const next = (): number => {
        let pick = -1;
        let worst = REPLACE_AFTER;
        for (const k of seen) {
          const reach = (widestOf(c, k) > SHAPE_FROM_M ? widths : widths / SMALL_FARTHER) * widestOf(c, k);
          const was = byClass.get(k);
          const moved = !was ? Infinity : stale.has(k) ? 1e9 : was.widths < widths * 0.8 || was.deep < deepFor(c, k) ? 1 : Math.hypot(eye[0] - was.x, eye[1] - was.y, up - was.up) / reach;
          if (moved > worst) ((worst = moved), (pick = k));
        }
        return pick;
      };
      const t0 = performance.now();
      const until = t0 + Math.max(PLACE_MS, PLACE_SHARE * (t0 - lastCall || 0));
      lastCall = t0;
      do {
        if (!job) {
          const pick = next();
          if (pick < 0) break;
          job = placing(c, pick, [eye[0], eye[1]], up, [sun[0], sun[1], sun[2]], sun_radius);
        }
        if (job.next().done) job = null;
      } while (performance.now() < until);
      // The rocks sit in the site's frame; the eye is at the origin.
      group.position.set(-eye[0], -eye[1], -eye[2]);
      uEye.value.set(eye[0], eye[1], eye[2]);
      // Still to do: a class on its way, or one whose turn would come next. Asked of the same rule that picks it: a list
      // of reasons of its own once left out the eye's own move, and a slow machine stopped with pebbles still to place.
      busy = job !== null || next() >= 0;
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
