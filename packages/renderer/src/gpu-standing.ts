// Standing rock drawn in the ground's own material (GU13b): hoodoos, towers, stacks, buttes, fins and their arches, and
// cliff faces (ground-standing.ts), lit and textured as the baked ground's walls are, so rock that stands up out of the
// ground and the ground's own steep walls are one material.
//
// The structure: the rock face (ground-materials.ts CLIFF_OF, through the ground's reflectance table) of the ground
// structure at each vertex's place — beds in sediment, columns in young lava, a fractured face in bedrock — read from
// the shared kit with hex tiling at the face's own repeat width; on a face along it and up it, on a top from above, the
// switch ragged as the ground's is. Its relief tilts the normal and its texels' horizons shade it under a low sun.
//
// The light: the ground's (GroundLight and the one reflectance model `sunReflect`), the sun through the one lighting
// system's shadow picture (the rock casts there too), the sky over each face's open half-space, and light bounced
// off the sunlit ground round it, so a shaded side is lit by what it faces rather than going black.
//
// Colour: the kernel's ground reflectance at the vertex's place (the rock's own mineral colour waits on rock columns,
// S9), as the scattered rocks (gpu-rocks.ts) take theirs.
import { corner } from "./corner.ts";
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, Mesh } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, If, abs, attribute, float, floor, fwidth, int, length, max, mix, normalWorld, normalize, positionWorld, select, smoothstep, vec2, vec3, vec4 } from "three/tsl";
import { bounceOf, KIT_FADE, standVisOf, WALL_NZ, type GroundLight } from "./gpu-ground.ts";
import { FACE_HURST, FACE_SLOPE, wallAlong, type Relief } from "./gpu-relief.ts";
import { FADE_TEXELS } from "./ground-materials.ts";
import { castShadows } from "./gpu-shadow.ts";
import { followApply, followRead, followTops, readersOf } from "./ground-solids.ts";

// TSL nodes as the ground shader types them (gpu-ground.ts): swizzles and maths read untyped.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The shared reads of the ground's material (gpu-ground.ts), handed over so the rock draws with the same kit. */
export interface KitReads {
  kit(uv: N, layer: N): N;
  /** The grain finer than any mesh (gpu-relief.ts). */
  relief: Relief;
  hexKitH(uv: N, layer: N, az?: N): { t: N; h: N };
  sunHeading(axX: N, axY: N, cd: N, sd: N): N;
  texelLitOf(h: N, nrm: N, near: N): N;
  /** The reflectance table (ground-materials.ts reflectanceTable): texel kind·3+2 holds the face structure and its width. */
  /** One of the three texels that say what a structure reflects (gpu-ground.ts). */
  reflects: (kind: N, i: 0 | 1 | 2) => N;
  /** The eye in the site's frame (uniforms the ground keeps). */
  eyeXY: N;
  eyeZ: N;
}

/** The standing rock to draw: the site-frame mesh (ground-standing.ts landformSolids), its colour and ground structure per vertex. */
export interface StandingMesh {
  positions: Float32Array;
  indices: Uint32Array;
  albedo: Float32Array;
  /** The ground structure (ground-materials.ts STRUCTURES index) at each vertex's place; below 0 not yet known. */
  kind: Float32Array;
  /**
   * Per vertex (sun, daylight): whether the direct sun can reach it at all (0 under a cave's roof) and its share of
   * the sky and bounced light (a roofed cave's scattered share, ground-solids.ts). Absent: (1, 1), open rock. A sun
   * of -1 is none, on something thin that light comes through (falling water).
   */
  under?: Float32Array;
  /**
   * Per vertex: the ground height it was built on (ground-solids.ts, no curve drop) and how far it follows the ground
   * drawn there instead (`follow`, 0 to 1). Absent: it stays where it was built.
   */
  ground?: Float32Array;
  pin?: Float32Array;
}

export interface StandingGpu {
  readonly group: Group;
  /** Draw these (null: none). */
  set(m: StandingMesh | null): void;
  /** The ground structure at each vertex again (the kernel's recipe once it is baked); `kindAt` gives it at a site point, < 0 unknown. */
  refine(kindAt: (x: number, y: number) => number): boolean;
  /**
   * Move the rock that follows the ground (a cave's rim and walls) onto the ground as drawn now, `heightAt` giving its
   * height at a site point (NaN: none drawn there, the rock stays as built). `restart`: the drawn ground changed, read
   * it again from the start. A call reads at most `FOLLOW_READS` points, so a big cave is followed over a few frames,
   * never in one long one. True while readings remain (call again next frame).
   */
  follow(heightAt: (x: number, y: number) => number, restart: boolean): boolean;
  /** The site box round the rock that follows the ground, [x0, y0, x1, y1] (null: none). */
  readonly followBox: readonly [number, number, number, number] | null;
  /** Re-centre on the eye; `show` false hides it (other looks). `coming`: there may be rock once the ground is read, so its shader is built meanwhile. */
  place(eye: readonly [number, number, number], show: boolean, coming?: boolean): void;
  /** How many triangles are drawn (0: none). */
  readonly triangles: number;
  dispose(): void;
}

/** Points read from the drawn ground per frame when rock follows it (about 2 ms in a software-drawn browser). */
const FOLLOW_READS = 16384;
/** Sides darker than this share of the sky see only what lies below them (the floor of the open half-space). */
const SKY_FLOOR = 0.15;
/** The share of the light on the far side of falling water that comes through it (fudge register GU10-cave-water). */
const THROUGH = 0.7;

export function createStandingGpu(light: GroundLight, sunReflect: (kind: N, alb: N, nrm: N, p: N) => N, r: KitReads): StandingGpu {
  const group = new Group();
  group.frustumCulled = false;
  const mat = new MeshBasicNodeMaterial();
  mat.colorNode = Fn(() => {
    const alb: N = corner("albedo", "vec3") as N;
    const kind0: N = int(floor((attribute("kind", "float") as N).add(0.5)));
    const nMesh: N = normalize(normalWorld) as N;
    const p: N = positionWorld as N;
    const site: N = vec2(p.x.add(r.eyeXY.x), p.y.add(r.eyeXY.y));
    const z: N = p.z.add(r.eyeZ);
    // The rock face of the ground's structure here, and its repeat width (the reflectance table's third texel).
    const rc: N = r.reflects(kind0, 2);
    const ka: N = int(rc.x.add(0.5));
    const width: N = max(rc.y, float(0.05));
    // Faces take their picture along and up the face; tops from above. The switch is ragged (the dust picture as
    // noise), as on the ground, so it is never one straight seam.
    const jitter: N = r.kit(site.div(23.7), int(0)).x.sub(0.5).mul(1.2);
    const nh: N = vec2(nMesh.x, nMesh.y);
    const tW: N = wallAlong(nh, jitter);
    const wall: N = abs(nMesh.z).add(jitter.mul(0.08)).lessThan(float(WALL_NZ));
    const plane: N = select(wall, vec2(site.x.mul(tW.x).add(site.y.mul(tW.y)), z), site);
    const uA: N = plane.div(width);
    // The structure at its own size alone, giving way to the fine grain every ground here shares (gpu-relief.ts).
    const px = r.relief.pixel();
    const wNear: N = float(1).sub(smoothstep(float(KIT_FADE[0]), float(KIT_FADE[1]), px.foot.div(width).mul(FADE_TEXELS)));
    const upW: N = normalize(vec3(0, 0, 1).sub(nMesh.mul(nMesh.z)));
    const axX: N = select(wall, vec3(tW.x, tW.y, 0), vec3(1, 0, 0));
    const axY: N = select(wall, upW, vec3(0, 1, 0));
    const one: N = float(1);
    const zero: N = float(0);
    const nearH: N = r.hexKitH(uA, ka, r.sunHeading(axX, axY, one, zero));
    const aN: N = nearH.t;
    const slope = (t: N): N => t.yz.sub(0.5).mul(2);
    const rough = r.relief.at(plane, axX, axY, px, float(FACE_SLOPE), float(FACE_HURST));
    const sl: N = slope(aN).mul(wNear).add(rough.slope);
    const tilt: N = select(wall, vec3(tW.x, tW.y, 0).mul(sl.x).add(upW.mul(sl.y)), vec3(sl.x, sl.y, 0));
    const nrm: N = normalize(nMesh.sub(tilt));
    const openTex: N = mix(float(1), aN.w, wNear).mul(rough.open);
    // The open sky over the face: all of it facing up, half facing sideways, the floor facing down.
    const sky: N = mix(float(SKY_FLOOR), float(1), max(nrm.z.mul(0.5).add(0.5), float(0))).mul(openTex);
    const texelLit: N = r.texelLitOf(nearH.h, nMesh, wNear);
    // Rock under a cave's roof: no sun, and only its share of the daylight scattered in (fudge GU10-cave-daylight).
    const under: N = corner("under", "vec2") as N;
    const sunPart: N = light.sunned(sunReflect(ka, alb, nrm, p), nrm, p, standVisOf(light, p, nrm).mul(texelLit).mul(max(under.x, float(0))));
    const skyPart: N = light.lit(alb, nrm, p, float(0), sky.mul(under.y)).toVar();
    // Falling water lets most of the light on its far side through.
    If(under.x.lessThan(-0.5), () => {
      skyPart.addAssign(light.lit(alb, nrm.negate(), p, float(0), float(0)).mul(THROUGH));
    });
    // Under a roof that light comes off the walls all round, so a floor has it as the roof does (the ground's own bounce
    // reaches only what faces down, which left every cave floor on an airless world black).
    const thrown: N = mix(vec3(0, 0, -1), nrm, under.x);
    return vec4(light.seen(sunPart.add(skyPart).add(bounceOf(light, alb, p, thrown).mul(openTex).mul(under.y)), p, under.y), 1);
  })();
  // A mesh with nothing in it, in the scene while the ground's own read is awaited, so that the rock's shader is built with
  // the land's (gpu-plants.ts `standBy` does the same): asked for only with the first cave face, the first whole picture of
  // the ground waited 7 s for it alone (WebGL2, RTX 4070, 2 Jan 2027). Its geometry has a rock's own parts.
  const none = new BufferGeometry();
  for (const [name, size] of [["position", 3], ["albedo", 3], ["under", 2], ["kind", 1], ["normal", 3]] as const) none.setAttribute(name, new BufferAttribute(new Float32Array(3 * size), size));
  none.setIndex([0, 1, 2]);
  const standBy = new Mesh(none, mat);
  standBy.count = 0;
  standBy.visible = false;
  standBy.frustumCulled = false;
  castShadows(standBy);
  group.add(standBy);
  let mesh: Mesh | null = null;
  let tris = 0;
  let kinds: BufferAttribute | null = null;
  let pos: Float32Array | null = null;
  // Which vertices' structure is known (given, or read from the baked recipe under them).
  let known: Uint8Array | null = null;
  // The heights as built, the ground they were built on, and how far each follows the drawn ground.
  let built: Float32Array | null = null;
  let gnd: Float32Array | null = null;
  let pin: Float32Array | null = null;
  let top: Int32Array | null = null;
  let readers: Int32Array | null = null;
  // Where the reading of the drawn ground has got to, and whether any reading so far moved.
  let cursor = 0;
  let changed = false;
  let dz: Float32Array | null = null;
  let box: [number, number, number, number] | null = null;
  return {
    group,
    get triangles() {
      return tris;
    },
    set(m) {
      if (mesh) (group.remove(mesh), mesh.geometry.dispose(), (mesh = null));
      tris = 0;
      kinds = null;
      pos = null;
      known = null;
      built = gnd = pin = dz = null;
      top = readers = null;
      ((cursor = 0), (changed = false));
      box = null;
      if (!m || !m.indices.length) return;
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(m.positions, 3));
      g.setAttribute("albedo", new BufferAttribute(m.albedo, 3));
      g.setAttribute("under", new BufferAttribute(m.under ?? new Float32Array((m.positions.length / 3) * 2).fill(1), 2));
      known = new Uint8Array(m.kind.length);
      const k0 = m.kind.slice();
      for (let i = 0; i < k0.length; i++) ((known[i] = k0[i]! >= 0 ? 1 : 0), (k0[i] = Math.max(0, k0[i]!)));
      kinds = new BufferAttribute(k0, 1);
      kinds.setUsage(DynamicDrawUsage);
      g.setAttribute("kind", kinds);
      g.setIndex(new BufferAttribute(m.indices, 1));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      mesh = new Mesh(g, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 41;
      // It casts the sun's shadow too (the one lighting system's shadow picture), on the ground and on itself.
      castShadows(mesh);
      group.add(mesh);
      tris = m.indices.length / 3;
      pos = m.positions;
      if (m.ground && m.pin && m.pin.some((w) => w > 0)) {
        gnd = m.ground;
        pin = m.pin;
        top = followTops(m.positions, m.pin);
        readers = readersOf(top);
        built = new Float32Array(m.positions.length / 3);
        const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
        for (let i = 0; i < built.length; i++) {
          built[i] = m.positions[i * 3 + 2]!;
          if (!(pin[i]! >= 1)) continue;
          const [x, y] = [m.positions[i * 3]!, m.positions[i * 3 + 1]!];
          ((b[0] = Math.min(b[0], x)), (b[1] = Math.min(b[1], y)), (b[2] = Math.max(b[2], x)), (b[3] = Math.max(b[3], y)));
        }
        box = b[0] <= b[2] ? b : null;
        dz = new Float32Array(built.length);
      }
    },
    get followBox() {
      return box;
    },
    follow(heightAt, restart) {
      if (!mesh || !pos || !built || !gnd || !pin || !top || !dz || !readers) return false;
      if (restart) ((cursor = 0), (changed = false));
      if (cursor >= readers.length) return false;
      const to = Math.min(readers.length, cursor + FOLLOW_READS);
      if (followRead(pos, gnd, readers, cursor, to, dz, heightAt)) changed = true;
      cursor = to;
      if (cursor < readers.length) return true;
      // The normals stay as built: the rim moves as a whole, and the walls stretch by a few per cent at most.
      if (changed && followApply(pos, built, pin, top, dz)) mesh.geometry.getAttribute("position").needsUpdate = true;
      return false;
    },
    refine(kindAt) {
      if (!kinds || !pos || !known) return false;
      const a = kinds.array as Float32Array;
      let changed = false;
      // Rock beyond the finest baked ground (whose recipe alone says its structure) takes the structure most read
      // nearer the eye meanwhile, so a far wall does not change its face when the finest ground reaches it.
      const count = new Map<number, number>();
      const unknown: number[] = [];
      for (let i = 0; i < a.length; i++) {
        const k = kindAt(pos[i * 3]!, pos[i * 3 + 1]!);
        if (k >= 0) {
          known[i] = 1;
          count.set(k, (count.get(k) ?? 0) + 1);
          if (k !== a[i]) ((a[i] = k), (changed = true));
        } else if (!known[i]) unknown.push(i);
      }
      let most = -1;
      let n = 0;
      for (const [k, c] of [...count].sort((x, y) => x[0] - y[0])) if (c > n) ((most = k), (n = c));
      if (most >= 0) for (const i of unknown) if (a[i] !== most) ((a[i] = most), (changed = true));
      if (changed) kinds.needsUpdate = true;
      return changed;
    },
    place(eye, show, coming = false) {
      group.position.set(-eye[0], -eye[1], -eye[2]);
      standBy.visible = coming && tris === 0;
      group.visible = show && (tris > 0 || coming);
    },
    dispose() {
      if (mesh) mesh.geometry.dispose();
      none.dispose();
      mat.dispose();
    },
  };
}
