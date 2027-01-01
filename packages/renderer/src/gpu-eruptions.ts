// A world's eruptions on the GPU (VE1): eruptions.ts says where a plume's dust hangs and how bright its lava looks;
// this looks through each plume at every pixel it covers, and lays a small soft spot over every lava floor. Everything
// is in the world's own frame and its radius, as the world's drawn, so it turns and stretches with its ground.
import { BackSide, BufferAttribute, BufferGeometry, FrontSide, Group, Matrix4, Mesh, NormalBlending, SphereGeometry, Vector3 } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { abs, attribute, cross, dot, exp, float, Fn, length, Loop, max, min, normalize, positionLocal, sin, smoothstep, sqrt, uniform, vec3, vec4 } from "three/tsl";
import { ADDED } from "./added-light.ts";
import { hgPhase } from "./lights.ts";
import { PLUME_CONE_DEG, PLUME_GRAIN_G, PLUME_MOUTH, PLUME_PUFFS, PLUME_SPREAD_SHARE, spotHeat, spotLight, type EruptionDraw } from "./eruptions.ts";
import { STAR_LIGHT } from "./star-light.ts";

/** Looks along each sight line through a plume, closer together where it passes nearest the vent. */
const STEPS = 40;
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
  outside: Mesh;
  inside: Mesh;
  u: { dir: { value: Vector3 }; height: { value: number }; wide: { value: number }; reach: { value: number }; depth: { value: Vector3 }; light: { value: Vector3 }; eye: { value: Vector3 }; sun: { value: Vector3 }; now: { value: number }; puffs: { value: number } };
}

function column(ground: boolean): Column {
  const u = { dir: uniform(new Vector3(0, 0, 1)), height: uniform(0.05), wide: uniform(1), reach: uniform(0.1), depth: uniform(new Vector3()), light: uniform(new Vector3()), eye: uniform(new Vector3()), sun: uniform(new Vector3(0, 0, 1)), now: uniform(0), puffs: uniform(0) };
  const cone = Math.cos((PLUME_CONE_DEG * Math.PI) / 180);
  const seen = Fn(() => {
    // The mesh is a unit ball round the vent: its own place in the world's frame.
    const at = positionLocal.mul(u.reach).add(u.dir);
    const way = normalize(at.sub(u.eye));
    const off = u.eye.sub(u.dir);
    const b = dot(off, way);
    // By the cross product, which keeps its figures when the eye is hundreds of radii away.
    const miss = cross(off, way);
    const near2 = dot(miss, miss);
    const half = sqrt(max(u.reach.mul(u.reach).sub(near2), 0));
    const closest = b.negate();
    const from = max(closest.sub(half), 0).toVar();
    // Where the sight meets the ground.
    const g = dot(u.eye, way);
    const clear = cross(u.eye, way);
    const ground = float(1).sub(dot(clear, clear));
    const hit = g.negate().sub(sqrt(max(ground, 0)));
    const to = closest.add(half).toVar();
    to.assign(ground.greaterThan(0).and(hit.greaterThan(0)).select(min(to, hit), to));
    // Places along it spread as sinh from its nearest to the vent.
    const a = max(sqrt(near2), u.height.mul(0.04)).toVar();
    const asinh = (x: Node<"float">) => x.sign().mul(abs(x).add(sqrt(x.mul(x).add(1))).log());
    const u0 = asinh(from.sub(closest).div(a)).toVar();
    const du = asinh(to.sub(closest).div(a)).sub(u0).div(STEPS).toVar();
    // Two ways along the ground at the vent, for the puffs' own sides.
    const e1 = normalize(cross(u.dir, abs(u.dir.z).lessThan(0.9).select(vec3(0, 0, 1), vec3(1, 0, 0)))).toVar();
    const sum = float(0).toVar();
    Loop(STEPS, ({ i }: { i: Node<"int"> }) => {
      const q = exp(u0.add(du.mul(float(i).add(0.5)))).toVar();
      const t = closest.add(a.mul(0.5).mul(q.sub(float(1).div(q))));
      const ds = a.mul(0.5).mul(q.add(float(1).div(q))).mul(du);
      const p = u.eye.add(way.mul(t)).toVar();
      const far = length(p).toVar();
      const side = p.div(far).sub(u.dir).toVar();
      // eruptions.ts `plumeDust`, in the plume's heights.
      const h = far.sub(1).div(u.height).toVar();
      const r = length(side).div(u.height.mul(u.wide)).toVar();
      const d = float(4).sub(h.mul(4)).sub(r.mul(r)).toVar();
      const w = max(float(8).sub(h.mul(4)).mul(PLUME_SPREAD_SHARE), 0.02).toVar();
      const edge = smoothstep(w.mul(-1.5), w, d).div(sqrt(sqrt(d.mul(d).add(w.mul(w)))));
      // (Far over the canopy no grain ever comes: kept above nothing, or its root is no number.)
      const late = max(float(2).sub(h).add(sqrt(max(d, 0))).mul(2), 1e-3).toVar();
      const early = r.mul(r).add(h.mul(h)).add(PLUME_MOUTH * PLUME_MOUTH).mul(4).div(late).toVar();
      const around = dot(side, e1).div(max(length(side), 1e-6));
      const flight = (t2: Node<"float">) => {
        const t1 = sqrt(t2);
        const up = smoothstep(cone - 0.05, cone + 0.05, h.add(t2.mul(0.5)).div(t1.mul(Math.SQRT2)));
        // When it left the vent, in flights: thicker where more was being thrown then.
        const left = u.now.sub(t1.div(2 * Math.SQRT2));
        const puff = PUFFS.map(([n, k, c]) => sin(left.mul((2 * Math.PI * n) / ROUND).add(around.mul(k)).add(c))).reduce((x, y) => x.add(y)) as Node<"float">;
        return up.div(t2).mul(float(1).add(u.puffs.mul(puff).div(PUFFS.length)));
      };
      // In the world's own shadow it is dark.
      const s = dot(p, u.sun);
      const aside = length(p.sub(u.sun.mul(s)));
      const day = s.greaterThan(0).select(float(1), smoothstep(0.995, 1.005, aside));
      sum.addAssign(edge.mul(flight(early).add(flight(late))).div(Math.SQRT2).mul(h.greaterThan(0).select(1, 0)).mul(day).mul(ds).div(u.height));
    });
    const turned = vec3(1).sub(exp(u.depth.mul(sum).negate()));
    return vec4(min(u.light.mul(turned), float(MOST)), 1);
  });
  const made = (inside: boolean) => {
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: !inside || ground, side: inside ? BackSide : FrontSide, ...ADDED });
    m.colorNode = seen() as never;
    const mesh = new Mesh(ball, m);
    mesh.frustumCulled = false;
    // Over the world's air and clouds: a plume stands above them (air thick enough to matter stifles it, in the chain).
    // Over the ground view's sky too, with its aurora (gpu-aurora-sky.ts).
    mesh.renderOrder = ground ? 998 : 2;
    return mesh;
  };
  return { outside: made(false), inside: made(true), u };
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
      while (columns.length < shown.length) {
        const c = column(ground);
        columns.push(c);
        group.add(c.outside, c.inside);
      }
      columns.forEach((c, i) => {
        const pl = shown[i];
        c.outside.visible = c.inside.visible = false;
        if (!pl) return;
        const { u } = c;
        u.dir.value.set(...pl.dir);
        u.height.value = pl.height;
        u.wide.value = pl.ring / (2 * pl.height);
        const reach = 1.1 * Math.max(pl.ring, 1.1 * pl.height);
        u.reach.value = reach;
        u.depth.value.set(...pl.depth);
        u.eye.value.copy(eye);
        u.sun.value.copy(sun);
        u.now.value = (d.at_s / pl.flight_s) % ROUND;
        u.puffs.value = PLUME_PUFFS * Math.max(0, 1 - (8 * gone) / pl.flight_s);
        v.copy(u.dir.value).sub(eye);
        const away = v.length();
        // The star's light thrown on toward the eye, by the angle it turns through.
        const k = STAR_LIGHT * hgPhase(PLUME_GRAIN_G, sun.dot(v) / (away || 1));
        const lit = f.lit([pl.dir[0] * (1 + pl.height / 2), pl.dir[1] * (1 + pl.height / 2), pl.dir[2] * (1 + pl.height / 2)]);
        u.light.value.set(k * lit[0], k * lit[1], k * lit[2]);
        const m = away > reach * 1.02 ? c.outside : c.inside;
        m.visible = k * Math.max(...lit) > 0;
        m.position.copy(u.dir.value);
        m.scale.setScalar(reach);
      });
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
