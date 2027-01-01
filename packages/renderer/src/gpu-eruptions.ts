// A world's eruptions on the GPU (VE1): eruptions.ts says where a plume's dust hangs and how bright its lava looks;
// this looks through each plume at every pixel it covers, and lays a small soft spot over every lava floor. Everything
// is in the world's own frame and its radius, as the world's drawn, so it turns and stretches with its ground.
import { BackSide, BufferAttribute, BufferGeometry, FrontSide, Group, Matrix4, Mesh, NormalBlending, SphereGeometry, Vector3 } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { abs, attribute, cross, dot, exp, float, Fn, length, Loop, max, min, normalize, positionLocal, sin, smoothstep, sqrt, uniform, vec3, vec4 } from "three/tsl";
import { ADDED, VEILED } from "./added-light.ts";
import { hgPhase } from "./lights.ts";
import { COLUMN_FOOT, JET_FADE, PLUME_CONE_DEG, PLUME_MOUTH, PLUME_PUFFS, PLUME_SPREAD_SHARE, spotHeat, spotLight, TRAIL, type EruptionDraw, type PlumeShape } from "./eruptions.ts";
import { STAR_LIGHT } from "./star-light.ts";

/** Looks along each sight line through a plume, closer together where it passes nearest the vent. */
const STEPS = 40;
/** The same through a jet or a column, which are narrow. */
const NARROW_STEPS = 20;
/** A lava floor smaller than this on the screen is drawn this wide, pixels each way from its middle, its light shared over it. */
const SPOT_PX = 1.5;
/** What the picture's light can hold (half floats stop at 65,504). */
const MOST = 6e4;
/** A plume's puffs come round again after this many flights, in waves that each fit a whole number of times. */
const ROUND = 16;
const PUFFS: readonly (readonly [n: number, around: number, phase: number])[] = [[37, 2.3, 0], [61, -4.1, 1.7], [103, 6.7, 4.2]];

export interface EruptionFrame {
  /** From the world's own frame and radius to the picture. */
  stand: Matrix4;
  /** The eye and the star in the picture (the star's as a way, not a place). */
  eye: Vector3;
  toStar: Vector3;
  /** The share of its star's light, in each colour, that falls at a place on the world (its radius): an eclipse. */
  lit: (at: readonly [number, number, number]) => readonly [number, number, number];
  /** Pixels in a radian. */
  px_per_rad: number;
  /** In infrared: false colour, or a composite's grey. Absent: as the eye sees it. */
  heat?: "colour" | "grey";
}

export interface EruptionGpu {
  readonly group: Group;
  set(d: EruptionDraw, f: EruptionFrame): void;
  dispose(): void;
}

const ball = new SphereGeometry(1, 24, 16);

interface Column {
  shape: PlumeShape;
  outside: Mesh;
  inside: Mesh;
  u: { dir: { value: Vector3 }; height: { value: number }; wide: { value: number }; reach: { value: number }; depth: { value: Vector3 }; light: { value: Vector3 }; eye: { value: Vector3 }; sun: { value: Vector3 }; now: { value: number }; puffs: { value: number }; base: { value: number }; way: { value: Vector3 }; length: { value: number }; trail: { value: number } };
}

function column(ground: boolean, shape: PlumeShape): Column {
  const u = { dir: uniform(new Vector3(0, 0, 1)), height: uniform(0.05), wide: uniform(1), reach: uniform(0.1), depth: uniform(new Vector3()), light: uniform(new Vector3()), eye: uniform(new Vector3()), sun: uniform(new Vector3(0, 0, 1)), now: uniform(0), puffs: uniform(0), base: uniform(1), way: uniform(new Vector3(1, 0, 0)), length: uniform(0), trail: uniform(0) };
  const cone = Math.cos((PLUME_CONE_DEG * Math.PI) / 180);
  const steps = shape === "umbrella" ? STEPS : NARROW_STEPS;
  // eruptions.ts `dustWidth`.
  const width = (h: Node<"float">) => (shape === "jet" ? max(h, 0).mul(u.wide).div(Math.SQRT2).add(PLUME_MOUTH) : min(max(h, 0), 1).mul(1 - COLUMN_FOOT).add(COLUMN_FOOT).mul(u.wide).div(Math.SQRT2)) as Node<"float">;
  // In the world's own shadow it is dark.
  const day = (p: Node<"vec3">) => {
    const s = dot(p, u.sun);
    return s.greaterThan(0).select(float(1), smoothstep(0.995, 1.005, length(p.sub(u.sun.mul(s)))));
  };
  const puffed = (left: Node<"float">, around: Node<"float">) => {
    const puff = PUFFS.map(([n, k, c]) => sin(left.mul((2 * Math.PI * n) / ROUND).add(around.mul(k)).add(c))).reduce((x, y) => x.add(y)) as Node<"float">;
    return float(1).add(u.puffs.mul(puff).div(PUFFS.length));
  };
  const seen = Fn(() => {
    // The mesh is a unit ball round the vent: its own place from the vent, in the world's frame. Everything is reckoned
    // from there and not from the eye, which may be hundreds of radii away.
    const off = positionLocal.mul(u.reach).toVar();
    const foot = u.dir.mul(u.base).toVar();
    const at = off.add(foot).toVar();
    const way = normalize(at.sub(u.eye)).toVar();
    const eyeAt = length(at.sub(u.eye)).negate().toVar();
    const closest = dot(off, way).negate().toVar();
    const miss = cross(off, way);
    const near2 = dot(miss, miss).toVar();
    const half = sqrt(max(u.reach.mul(u.reach).sub(near2), 0)).toVar();
    const from = max(closest.sub(half), eyeAt).toVar();
    // Where the sight meets the ground.
    const g = dot(at, way);
    const clear = cross(at, way);
    const ground = u.base.mul(u.base).sub(dot(clear, clear));
    const hit = g.negate().sub(sqrt(max(ground, 0)));
    const to = closest.add(half).toVar();
    to.assign(ground.greaterThan(0).and(hit.greaterThan(eyeAt)).select(min(to, hit), to));
    // Places along it spread as sinh from its nearest to the vent, or to a narrow plume's own line.
    const mid = closest.toVar();
    const a = max(sqrt(near2), u.height.mul(0.04)).toVar();
    if (shape !== "umbrella") {
      const lean = dot(way, u.dir);
      const across = max(float(1).sub(lean.mul(lean)), 1e-4).toVar();
      const t = lean.mul(dot(off, u.dir)).add(closest).div(across);
      mid.assign(min(max(t, from), to));
      const h = dot(off.add(way.mul(mid)), u.dir).div(u.height);
      a.assign(width(h).mul(u.height).div(sqrt(across)));
    }
    const asinh = (x: Node<"float">) => x.sign().mul(abs(x).add(sqrt(x.mul(x).add(1))).log());
    const u0 = asinh(from.sub(mid).div(a)).toVar();
    const du = max(asinh(to.sub(mid).div(a)).sub(u0), 0).div(steps).toVar();
    // Two ways along the ground at the vent, for the puffs' own sides.
    const e1 = normalize(cross(u.dir, abs(u.dir.z).lessThan(0.9).select(vec3(0, 0, 1), vec3(1, 0, 0)))).toVar();
    const sum = float(0).toVar();
    Loop(steps, ({ i }: { i: Node<"int"> }) => {
      const q = exp(u0.add(du.mul(float(i).add(0.5)))).toVar();
      const t = mid.add(a.mul(0.5).mul(q.sub(float(1).div(q))));
      const ds = a.mul(0.5).mul(q.add(float(1).div(q))).mul(du);
      const o = off.add(way.mul(t)).toVar();
      const p = o.add(foot).toVar();
      const far = length(p).toVar();
      // In the plume's heights, kept sharp however low the plume.
      const h = dot(o, foot).mul(2).add(dot(o, o)).div(far.add(u.base)).div(u.height).toVar();
      const shown = h.greaterThan(0).select(float(1), float(0)).mul(day(p)).mul(ds).div(u.height);
      if (shape === "umbrella") {
        // eruptions.ts `plumeDust`.
        const side = p.div(far).sub(u.dir).toVar();
        const r = length(side).div(u.height.mul(u.wide)).toVar();
        const d = float(4).sub(h.mul(4)).sub(r.mul(r)).toVar();
        const w = max(float(8).sub(h.mul(4)).mul(PLUME_SPREAD_SHARE), 0.02).toVar();
        const edge = smoothstep(w.mul(-1.5), w, d).div(sqrt(sqrt(d.mul(d).add(w.mul(w)))));
        // (Far over the canopy no grain ever comes: kept above nothing, or its root is no number.)
        const late = max(float(2).sub(h).add(sqrt(max(d, 0))).mul(2), 1e-3).toVar();
        const early = r.mul(r).add(h.mul(h)).add(PLUME_MOUTH * PLUME_MOUTH).mul(4).div(late).toVar();
        const around = dot(side, e1).div(max(length(side), 1e-6)).toVar();
        const flight = (t2: Node<"float">) => {
          const t1 = sqrt(t2);
          const up = smoothstep(cone - 0.05, cone + 0.05, h.add(t2.mul(0.5)).div(t1.mul(Math.SQRT2)));
          // When it left the vent, in flights: thicker where more was being thrown then.
          return up.div(t2).mul(puffed(u.now.sub(t1.div(2 * Math.SQRT2)), around));
        };
        sum.addAssign(edge.mul(flight(early).add(flight(late))).div(Math.SQRT2).mul(shown));
      } else {
        const side = o.sub(u.dir.mul(dot(o, u.dir))).div(u.height).toVar();
        const s = width(h).toVar();
        const thin = exp(dot(side, side).div(s.mul(s)).negate()).div(s.mul(s).mul(Math.PI));
        const up = shape === "jet" ? exp(h.negate().div(JET_FADE)) : float(1).sub(smoothstep(0.95, 1.05, h));
        sum.addAssign(thin.mul(up).mul(puffed(u.now.sub(min(h, 1).mul(0.5)), dot(side, e1).div(s))).mul(shown));
      }
    });
    if (shape === "column") {
      // The cloud the wind trails from its top is long and thin: looked through at one place, where the sight passes
      // nearest its line, by the sum across it. Found in a few steps, since its line bends round the world.
      const aside = cross(u.dir, u.way).toVar();
      const t = dot(off.sub(u.dir.mul(u.height)).sub(u.way.mul(u.length.mul(u.height).mul(0.5))), way).negate().div(u.height).toVar();
      const [x, y, z] = [float(0).toVar(), float(0).toVar(), float(0).toVar()];
      const [sy, sz, A] = [float(0).toVar(), float(0).toVar(), float(0).toVar()];
      const half = max(u.length.mul(0.5), 0.5);
      const p = vec3(0).toVar();
      const look = () => {
        const o = off.add(way.mul(t.mul(u.height))).toVar();
        p.assign(o.add(foot));
        const far = length(p).toVar();
        x.assign(dot(p, u.way).div(far).div(u.height));
        y.assign(dot(p, aside).div(far).div(u.height));
        z.assign(dot(o, foot).mul(2).add(dot(o, o)).div(far.add(u.base)).div(u.height).sub(1));
        const gone = min(max(x, 0), u.length).toVar();
        sy.assign(u.wide.div(Math.SQRT2).add(gone.mul(TRAIL.side)));
        sz.assign(gone.mul(TRAIL.grow).add(TRAIL.thick));
        const [dx, dy, dz] = [dot(way, u.way).div(half), dot(way, aside).div(sy), dot(way, p.div(far)).div(sz)] as const;
        A.assign(dx.mul(dx).add(dy.mul(dy)).add(dz.mul(dz)));
        return dx.mul(x.div(half).sub(1)).add(dy.mul(y).div(sy)).add(dz.mul(z).div(sz)).div(A);
      };
      for (let n = 0; n < 5; n++) t.subAssign(look());
      look();
      const sharp = sqrt(A).toVar();
      const clearOf = smoothstep(-1, 1, t.sub(eyeAt.div(u.height)).mul(sharp)).mul(smoothstep(-1, 1, to.div(u.height).sub(t).mul(sharp)));
      const ends = smoothstep(-0.1, 0.3, x).mul(float(1).sub(smoothstep(u.length.mul(0.5), u.length, x)));
      const across = exp(y.mul(y).div(sy.mul(sy)).add(z.mul(z).div(sz.mul(sz))).negate()).div(sy.mul(sz).mul(Math.PI)).mul(Math.sqrt(Math.PI)).div(sharp);
      sum.addAssign(u.trail.mul(across).mul(ends).mul(clearOf).mul(day(p)));
    }
    const turned = vec3(1).sub(exp(u.depth.mul(sum).negate())).toVar();
    return vec4(min(u.light.mul(turned), float(MOST)), dot(turned, vec3(1 / 3)));
  });
  const made = (inside: boolean) => {
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: !inside || ground, side: inside ? BackSide : FrontSide, ...VEILED });
    m.colorNode = seen() as never;
    const mesh = new Mesh(ball, m);
    mesh.frustumCulled = false;
    // Over the world's air and clouds: a plume stands above them (air thick enough to matter stifles it, in the chain).
    // Over the ground view's sky too, with its aurora (gpu-aurora-sky.ts).
    mesh.renderOrder = ground ? 998 : 2;
    return mesh;
  };
  return { shape, outside: made(false), inside: made(true), u };
}

/** Every lava floor of a world as one mesh: a soft square facing the eye for each, `mapped` in infrared's colours. */
function spots(n: number, mapped: boolean) {
  const g = new BufferGeometry();
  const [at, corner, look] = [new Float32Array(n * 12), new Float32Array(n * 8), new Float32Array(n * 16)];
  const index = new Uint32Array(n * 6);
  for (let i = 0; i < n; i++) {
    corner.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8);
    index.set([0, 1, 2, 0, 2, 3].map((k) => k + i * 4), i * 6);
  }
  g.setAttribute("position", new BufferAttribute(at, 3));
  g.setAttribute("corner", new BufferAttribute(corner, 2));
  g.setAttribute("look", new BufferAttribute(look, 4));
  g.setIndex(new BufferAttribute(index, 1));
  const c = attribute<"vec2">("corner", "vec2").toVarying();
  const off = float(1).sub(dot(c, c));
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, ...(mapped ? { blending: NormalBlending } : ADDED) });
  const l = attribute<"vec4">("look", "vec4").toVarying();
  m.colorNode = (mapped ? vec4(l.xyz, smoothstep(0, 0.4, off).mul(l.w)) : vec4(l.xyz.mul(max(off, 0)), 1)) as never;
  const mesh = new Mesh(g, m);
  mesh.frustumCulled = false;
  // Under the clouds, which hide the ground's glow.
  mesh.renderOrder = 0.1;
  return { mesh, n, mapped, at, look };
}

/** `ground`: seen by someone standing on the world, so hills and craft nearer than the plume hide it, even from inside it. */
export function makeEruptions(ground = false): EruptionGpu {
  const group = new Group();
  group.matrixAutoUpdate = false;
  const columns: Column[] = [];
  let lava: ReturnType<typeof spots> | null = null;
  const clear = () => {
    if (!lava) return;
    group.remove(lava.mesh);
    lava.mesh.geometry.dispose();
    (lava.mesh.material as MeshBasicNodeMaterial).dispose();
    lava = null;
  };
  const back = new Matrix4();
  const [eye, sun, p, v, x, y, up] = Array.from({ length: 7 }, () => new Vector3()) as [Vector3, Vector3, Vector3, Vector3, Vector3, Vector3, Vector3];
  let was_s: number | null = null;
  return {
    group,
    set(d, f) {
      group.matrix.copy(f.stand);
      group.matrixWorldNeedsUpdate = true;
      back.copy(f.stand).invert();
      eye.copy(f.eye).applyMatrix4(back);
      sun.copy(f.toStar).transformDirection(back);
      // How much of a flight passes between two pictures: a clock run fast blurs its puffs away.
      const gone = was_s === null ? 0 : Math.abs(d.at_s - was_s);
      was_s = d.at_s;
      const shown = f.heat ? [] : d.plumes;
      for (const c of columns) c.outside.visible = c.inside.visible = false;
      const spare = [...columns];
      for (const pl of shown) {
        const free = spare.findIndex((c) => c.shape === pl.shape);
        const c = free < 0 ? column(ground, pl.shape) : spare.splice(free, 1)[0]!;
        if (free < 0) {
          columns.push(c);
          group.add(c.outside, c.inside);
        }
        const { u } = c;
        u.dir.value.set(...pl.dir);
        u.base.value = 1 + (ground ? pl.ground : 0);
        u.height.value = pl.height;
        u.wide.value = pl.wide;
        const trail = pl.trail?.length ?? 0;
        const reach = pl.shape === "umbrella" ? 1.1 * Math.max(pl.ring, 1.1 * pl.height) : pl.shape === "jet" ? 3 * pl.height : Math.hypot(1.2, trail + 1) * pl.height;
        if (pl.trail) u.way.value.set(...pl.trail.way);
        u.length.value = trail;
        u.trail.value = pl.trail?.dust ?? 0;
        u.reach.value = reach;
        u.depth.value.set(...pl.depth);
        u.eye.value.copy(eye);
        u.sun.value.copy(sun);
        u.now.value = (d.at_s / pl.flight_s) % ROUND;
        u.puffs.value = PLUME_PUFFS * Math.max(0, 1 - (8 * gone) / pl.flight_s);
        v.copy(u.dir.value).multiplyScalar(u.base.value).sub(eye);
        const away = v.length();
        // The star's light thrown on toward the eye, by the angle it turns through.
        const k = STAR_LIGHT * pl.whiteness * hgPhase(pl.onward, sun.dot(v) / (away || 1));
        const lit = f.lit([pl.dir[0] * (1 + pl.height / 2), pl.dir[1] * (1 + pl.height / 2), pl.dir[2] * (1 + pl.height / 2)]);
        u.light.value.set(k * lit[0], k * lit[1], k * lit[2]);
        const m = away > reach * 1.02 ? c.outside : c.inside;
        // Lit or not, it dims what is behind it.
        m.visible = true;
        m.position.copy(u.dir.value).multiplyScalar(u.base.value);
        m.scale.setScalar(reach);
      }
      const mapped = !!f.heat;
      const n = mapped ? (d.heat ? d.spots.length : 0) : Math.max(...d.lava) > 0 ? d.spots.length : 0;
      if (lava && (lava.n !== n || lava.mapped !== mapped)) clear();
      if (!n) return;
      if (!lava) group.add((lava = spots(n, mapped)).mesh);
      const { at, look } = lava;
      d.spots.forEach((s, i) => {
        p.set(...s.dir);
        v.copy(eye).sub(p);
        const away = v.length() || 1;
        v.divideScalar(away);
        const facing = v.dot(p);
        const half = Math.max(s.radius, (SPOT_PX * away) / f.px_per_rad);
        const c = facing > 0 ? (mapped ? spotHeat(d, s, half, f.heat === "grey") : spotLight(d, s.glow * facing, half)) : null;
        const size = c ? half : 0;
        // Clear of the ground it stands on, toward the eye.
        p.addScaledVector(v, Math.min(size * 1.5, away / 2));
        up.set(0, 0, Math.abs(v.z) < 0.9 ? 1 : 0).setX(Math.abs(v.z) < 0.9 ? 0 : 1);
        x.crossVectors(up, v).normalize().multiplyScalar(size);
        y.crossVectors(v, x);
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => {
          const o = i * 12 + k * 3;
          at[o] = p.x + x.x * a! + y.x * b!;
          at[o + 1] = p.y + x.y * a! + y.y * b!;
          at[o + 2] = p.z + x.z * a! + y.z * b!;
          look.set(c ? [Math.min(c[0], MOST), Math.min(c[1], MOST), Math.min(c[2], MOST), 1] : [0, 0, 0, 0], i * 16 + k * 4);
        });
      });
      lava.mesh.geometry.attributes.position!.needsUpdate = true;
      lava.mesh.geometry.attributes.look!.needsUpdate = true;
    },
    dispose() {
      clear();
      for (const c of columns) for (const m of [c.outside, c.inside]) (m.material as MeshBasicNodeMaterial).dispose();
      columns.length = 0;
      group.clear();
    },
  };
}
