// A takeoff drawn (LP3): the pad and the rocket's pieces in the built things' own paint, posed each frame; its flame as a
// glowing volume the eye's ray is followed through, so it is right from beside, from under it and from its own hull; and
// the cloud as soft balls lit by the sun, the sky and the flame. What each looks like at a second is launch-fire.ts's and
// launch-scene.ts's; nothing here remembers a frame.
import { BackSide, BoxGeometry, CustomBlending, DoubleSide, DynamicDrawUsage, FrontSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Vector3 } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { attribute, clamp, cross, dot, exp, float, Fn, fract, If, length, Loop, max, min, mix, normalize, positionGeometry, positionWorld, screenCoordinate, sin, smoothstep, uniform, varying, vec2, vec3, vec4 } from "three/tsl";
import { createBuilt, type BuiltOnGround, type BuiltStand, type BuiltThing } from "./ground-built.ts";
import type { Library } from "./materials/library.ts";
import type { WireAsk } from "./gpu-wire-shapes.ts";
import { MOST_JETS, PUFFS, type RocketFlame, type Puff } from "./launch-fire.ts";
import type { LanderPaint } from "./surface-lander.ts";

type V3 = readonly [number, number, number];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** A flame placed: where its jets' plane is, the way it runs and the two ways across it (site frame), and its light. */
export interface PlacedFlame {
  flame: RocketFlame;
  at: V3;
  along: V3;
  east: V3;
  north: V3;
  /** Linear radiance of its bright middle, in the drawing's units. */
  bright: number;
  /** Cut short here, metres: what it runs into. */
  cut_m?: number;
}
export interface LaunchFrame {
  stands: readonly BuiltStand[];
  flames: readonly PlacedFlame[];
  puffs: readonly Puff[];
  /** The ground's height at the pad, for the cloud to lie on. */
  ground_z: number;
  t_s: number;
}
export interface LaunchOnGround {
  readonly group: Group;
  set(things: readonly { thing: BuiltThing; stand: BuiltStand }[], lamp: Parameters<BuiltOnGround["set"]>[1], soil?: [number, number, number] | null, library?: Library | null): void;
  frame(f: LaunchFrame | null): void;
  place(eye: V3, look: "true" | "3d" | "wireframe", t_s?: number | null, wire?: WireAsk): void;
  dispose(): void;
}
/** The rocket's own flame, and one out of each end of a trench. */
export const MOST_FLAMES = 3;
const STEPS = 26;

/** Fire's own unevenness: folds within folds, cheap enough for every step of a ray. */
const folds = (p: N): N => {
  const q = p.add(vec3(sin(p.y.mul(1.7).add(p.z)), sin(p.z.mul(1.3).add(p.x.mul(1.1))), sin(p.x.mul(1.9).sub(p.y))).mul(0.55));
  const r = q.mul(2.13).add(vec3(sin(q.y.mul(1.9)), sin(q.z.mul(2.3)), sin(q.x.mul(2.1))).mul(0.5));
  return sin(q.x).mul(sin(q.y)).mul(sin(q.z.mul(1.1))).mul(0.6).add(sin(r.x).mul(sin(r.y)).mul(sin(r.z)).mul(0.4));
};

export function createLaunch(paint: LanderPaint): LaunchOnGround {
  const group = new Group();
  const built = createBuilt(paint);
  group.add(built.group);
  let last: LaunchFrame | null = null;
  let eyeAt: V3 = [0, 0, 0];

  // ── The flame ──────────────────────────────────────────────────────────────────────────────
  const box = new BoxGeometry(2, 2, 1).translate(0, 0, 0.5);
  const oneFlame = () => {
    const u = {
      o: uniform(new Vector3()), x: uniform(new Vector3(1, 0, 0)), y: uniform(new Vector3(0, 1, 0)), z: uniform(new Vector3(0, 0, 1)),
      half: uniform(1), len: uniform(1), cut: uniform(1), r: uniform(1), open: uniform(0.1), wide: uniform(1), thick: uniform(1), bright: uniform(0), soot: uniform(1), t: uniform(0), n: uniform(1),
      jets: Array.from({ length: MOST_JETS }, () => uniform(new Vector3(0, 0, 1))),
    };
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: FrontSide, blending: CustomBlending });
    m.blendSrc = m.blendSrcAlpha = OneFactor;
    m.blendDst = m.blendDstAlpha = OneMinusSrcAlphaFactor;
    m.outputNode = Fn(() => {
      const d = normalize(positionWorld);
      const back = u.o.negate();
      const o = vec3(dot(back, u.x), dot(back, u.y), dot(back, u.z));
      const w = vec3(dot(d, u.x), dot(d, u.y), dot(d, u.z)).toVar();
      // Never quite along a face, or the slab's sums are nothing over nothing.
      w.assign(w.add(vec3(1e-5, 1.3e-5, 0.7e-5)));
      const lo = vec3(u.half.negate(), u.half.negate(), 0);
      const hi = vec3(u.half, u.half, u.cut);
      const a = lo.sub(o).div(w);
      const b = hi.sub(o).div(w);
      const near = min(a, b);
      const far = max(a, b);
      const t0 = max(max(max(near.x, near.y), near.z), 0).toVar();
      const t1 = min(min(far.x, far.y), far.z);
      // Most of a wide flame's light is close to its nozzles, so the steps are laid by angle seen from there: small where
      // the ray passes near them, long far off (equiangular sampling; Kulla and Fajardo 2012).
      const mid = o.negate().add(vec3(0, 0, u.r)).dot(w);
      const by = max(length(o.add(w.mul(mid)).sub(vec3(0, 0, u.r))), u.r.mul(1.5)).toVar();
      const from = t0.sub(mid).div(by).atan();
      const turn = max(max(t1, t0).sub(mid).div(by).atan().sub(from), 0).div(STEPS);
      const grain = fract(sin(dot(screenCoordinate.xy, vec2(12.9898, 78.233))).mul(43758.5453));
      const seen = float(1).toVar();
      const light = vec3(0, 0, 0).toVar();
      Loop(STEPS, ({ i }: { i: N }) => {
        const off = by.mul(from.add(turn.mul(float(i).add(grain))).tan()).toVar();
        const step = turn.mul(by.add(off.mul(off).div(by)));
        const q = o.add(w.mul(mid.add(off)));
        const s = max(q.z, 0);
        // Each jet's own radius: its mouth's, out along its first slope to the width the air lets it have.
        const more = max(u.wide.sub(u.r), 0);
        const grown = more.mul(float(1).sub(exp(s.mul(u.open).negate().div(max(more, 1e-3)))));
        const R = u.r.mul(0.92).add(grown).add(s.mul(0.045));
        const fold = folds(vec3(q.x.div(R).mul(1.5), q.y.div(R).mul(1.5), s.div(R.mul(1.7)).sub(u.t.mul(9))));
        const core = float(0).toVar();
        for (let k = 0; k < MOST_JETS; k++)
          If(u.n.greaterThan(k + 0.5), () => {
            const j = u.jets[k]!;
            const v = q.xy.sub(j.xy) as N;
            core.addAssign(exp(dot(v, v).div(R.mul(R)).mul(-1.9)));
          });
        const down = s.div(u.len);
        // Torn from its edge in, more the further it has run.
        // Its last two thirds go from the edge in, so it ends in rags and not at a line. Five jets lie over one another in
        // the middle: counted as more than one full flame there, no tearing would ever reach it.
        const ends = smoothstep(0.35, 1, down).mul(fold.mul(1.1).add(1.35));
        const torn = clamp(min(core, 1.7).sub(fold.mul(0.42).add(0.16).mul(smoothstep(0, 0.45, down))).sub(ends), 0, 1.6).mul(smoothstep(0.03, 0.22, core));
        const thin = u.r.div(R);
        const dense = torn.mul(thin.mul(thin)).mul(u.thick).div(u.r).mul(exp(down.mul(down).mul(-2.2))).mul(smoothstep(1, 0.72, down));
        const take = float(1).sub(exp(dense.mul(step).negate()));
        // Hottest where it leaves and in its middle; its edge is where the soot has cooled.
        const heat = clamp(torn.mul(0.75).add(0.35).sub(down.mul(0.55)), 0.06, 1);
        // Let out into thin air it cools as it spreads. The colours are luminance one: soot's from near white to a dull
        // orange, hydrogen's pale blue.
        const cooled = thin.pow(0.8);
        const colour = mix(vec3(0.72, 0.97, 2.1), mix(vec3(2.35, 0.68, 0.06), vec3(1.42, 0.93, 0.42), smoothstep(0.25, 1, heat)), u.soot);
        light.addAssign(colour.mul(u.bright).mul(heat.mul(heat).mul(heat)).mul(cooled).mul(take).mul(seen));
        seen.mulAssign(float(1).sub(take));
      });
      // What it hides is behind it, and past a cloud between only as much of it shows as of its light: hiding all of it
      // there cut a dark streak through the cloud (30 Dec 2026).
      return vec4(paint.glow(light).xyz, float(1).sub(seen).mul(u.soot).mul(paint.seen ? paint.seen() : 1));
    })();
    const mesh = new Mesh(box, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1050;
    mesh.visible = false;
    mesh.matrixAutoUpdate = false;
    mesh.userData["glows"] = true;
    group.add(mesh);
    return { mesh, m, u };
  };
  const flames = Array.from({ length: MOST_FLAMES }, oneFlame);

  // ── The cloud ──────────────────────────────────────────────────────────────────────────────
  const quad = new PlaneGeometry(2, 2);
  const puffs = new InstancedBufferGeometry();
  puffs.setIndex(quad.getIndex());
  puffs.setAttribute("position", quad.getAttribute("position"));
  const where = new InstancedBufferAttribute(new Float32Array(4 * PUFFS), 4).setUsage(DynamicDrawUsage);
  const what = new InstancedBufferAttribute(new Float32Array(4 * PUFFS), 4).setUsage(DynamicDrawUsage);
  puffs.setAttribute("puff_at", where);
  puffs.setAttribute("puff_is", what);
  puffs.instanceCount = 0;
  const uGround = uniform(0);
  const uTime = uniform(0);
  const cloudMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  {
    const at = attribute("puff_at", "vec4") as N;
    const is = attribute("puff_is", "vec4") as N;
    // Each faces the eye, which is where the scene is drawn from.
    const facing: N = normalize(at.xyz.negate());
    const right: N = normalize(cross(vec3(0, 0, 1), facing).add(vec3(1e-4, 0, 0)));
    const over: N = cross(facing, right);
    const p = positionGeometry as unknown as N;
    cloudMat.positionNode = at.xyz.add(right.mul(p.x.mul(at.w))).add(over.mul(p.y.mul(at.w)));
    const vF = varying(facing) as N;
    const vR = varying(right) as N;
    const vO = varying(over) as N;
    const vP = varying(p.xy as N) as N;
    const vIs = varying(is) as N;
    const vR_m = varying(at.w) as N;
    cloudMat.outputNode = Fn(() => {
      const c = vP;
      const s = vIs.y.mul(40);
      const roll = uTime.mul(0.32);
      const f1 = folds(vec3(c.x.mul(2.6).add(s), c.y.mul(2.6).sub(s.mul(1.7)), roll.add(s)));
      const f2 = folds(vec3(c.x.mul(6.3).sub(s.mul(2.3)), c.y.mul(6.3).add(s), roll.mul(1.6).sub(s)));
      const lump = f1.mul(0.24).add(f2.mul(0.13));
      const rr = length(c).add(lump);
      // Its lumps reach past its own disc, and must be gone before the square it is drawn on ends.
      const body = smoothstep(1, 0.42, rr).mul(smoothstep(1, 0.82, length(c)));
      const up = clamp(float(1).sub(dot(c, c)), 0, 1);
      // A ball's own roundness, broken by the same lumps that break its edge.
      const n: N = normalize(vR.mul(c.x.add(f1.mul(0.5)).add(f2.mul(0.35))).add(vO.mul(c.y.add(f1.mul(0.35)).sub(f2.mul(0.5)))).add(vF.mul(up.sqrt().add(0.12))));
      const lie = smoothstep(0, 0.3, positionWorld.z.sub(uGround).div(max(vR_m, 0.1)));
      const alb = mix(vec3(0.5, 0.48, 0.45), vec3(0.96, 0.96, 0.95), vIs.z).mul(lump.mul(0.35).add(0.95));
      return paint.cloud!(alb as N, n as N, body.mul(vIs.x).mul(lie) as N) as N;
    })();
  }
  const cloud = new Mesh(puffs, cloudMat);
  cloud.frustumCulled = false;
  cloud.renderOrder = 1045;
  cloud.visible = false;
  cloud.userData["glows"] = true;
  if (paint.cloud) group.add(cloud);

  const lay = () => {
    const f = last;
    const on = !!f;
    for (const [i, one] of flames.entries()) {
      const p = f?.flames[i];
      one.mesh.visible = on && !!p && look === "true";
      if (!p || !one.mesh.visible) continue;
      const { u } = one;
      const at: V3 = [p.at[0] - eyeAt[0], p.at[1] - eyeAt[1], p.at[2] - eyeAt[2]];
      const reach = Math.max(...p.flame.jets.map(([y, z, r]) => Math.max(Math.abs(y), Math.abs(z)) + r));
      const cut = Math.min(p.flame.length_m, p.cut_m ?? Infinity);
      const r = p.flame.jets[0]![2];
      const more = Math.max(0, p.flame.wide_m - r);
      const end = r + more * (1 - Math.exp((-cut * p.flame.open) / Math.max(1e-3, more))) + 0.045 * cut;
      const half = reach - r + 1.45 * Math.max(r, end);
      u.o.value.set(...at), u.x.value.set(...p.east), u.y.value.set(...p.north), u.z.value.set(...p.along);
      (u.half.value = half), (u.len.value = p.flame.length_m), (u.cut.value = cut), (u.r.value = r), (u.open.value = p.flame.open), (u.wide.value = p.flame.wide_m);
      (u.thick.value = p.flame.thick), (u.soot.value = p.flame.exhaust === "sooty" ? 1 : 0), (u.t.value = f.t_s % 600), (u.n.value = p.flame.jets.length);
      u.bright.value = p.bright;
      p.flame.jets.forEach((j, k) => u.jets[k]!.value.set(...j));
      const e = [-at[0], -at[1], -at[2]] as const;
      const [ex, ey, ez] = [p.east, p.north, p.along].map((v) => v[0] * e[0] + v[1] * e[1] + v[2] * e[2]) as [number, number, number];
      // From inside it only its far faces are ahead of the eye.
      const inside = Math.abs(ex) < half * 1.01 && Math.abs(ey) < half * 1.01 && ez > -0.5 && ez < cut + 0.5;
      const side = inside ? BackSide : FrontSide;
      if (one.m.side !== side) (one.m.side = side), (one.m.depthTest = !inside), (one.m.needsUpdate = true);
      const M = one.mesh.matrix.elements;
      const put = (c: number, v: V3, k: number) => ((M[c] = v[0] * k), (M[c + 1] = v[1] * k), (M[c + 2] = v[2] * k));
      // Standing, the nozzles' mouths are level with the deck, and the box's top fought it for every pixel round the hole
      // (31 Dec 2026). The box only says where to look and the sums above still begin at the mouths, so it starts a little
      // below them: further from far off, where depths a hand apart read the same.
      const under = Math.min(0.2 * cut, Math.max(0.15, 0.002 * Math.hypot(...at)));
      const top: V3 = [at[0] + p.along[0] * under, at[1] + p.along[1] * under, at[2] + p.along[2] * under];
      put(0, p.east, half), put(4, p.north, half), put(8, p.along, cut - under), put(12, top, 1);
      one.mesh.matrixWorldNeedsUpdate = true;
    }
    const list = look === "true" && f ? f.puffs.map((p) => ({ p, d: Math.hypot(p.at[0] - eyeAt[0], p.at[1] - eyeAt[1], p.at[2] - eyeAt[2]) })) : [];
    // Far to near, as see-through things must be; one the eye is in thins out rather than filling the picture.
    list.sort((a, b) => b.d - a.d);
    list.slice(-PUFFS).forEach(({ p, d }, i) => {
      where.setXYZW(i, p.at[0] - eyeAt[0], p.at[1] - eyeAt[1], p.at[2] - eyeAt[2], p.r_m);
      what.setXYZW(i, p.hides * Math.min(1, Math.max(0, d / p.r_m - 0.25)), p.seed, p.white, 0);
    });
    puffs.instanceCount = Math.min(PUFFS, list.length);
    cloud.visible = list.length > 0;
    where.needsUpdate = what.needsUpdate = true;
    if (f) (uGround.value = f.ground_z - eyeAt[2]), (uTime.value = f.t_s % 600);
  };
  let look = "true";
  return {
    group,
    set: (things, lamp, soil, library) => built.set(things, lamp, soil, library),
    frame(f) {
      last = f;
      if (f) built.repose(f.stands);
    },
    place(eye, l, t_s, wire) {
      eyeAt = eye;
      look = l;
      built.place([eye[0], eye[1], eye[2]], l, t_s, wire);
      lay();
    },
    dispose() {
      built.dispose();
      for (const f of flames) f.m.dispose();
      for (const g of [box, quad, puffs]) g.dispose();
      cloudMat.dispose();
    },
  };
}
