// Engines burning in space, drawn (TV12): drive-light.ts says what shines and how brightly; this puts it on a ship's
// bells, behind them, and on the hulls near them. gpu-space-built.ts holds one of these for each ship it draws.
import { NormalBlending, BackSide, BufferAttribute, BufferGeometry, CircleGeometry, CylinderGeometry, DoubleSide, Group, LatheGeometry, Matrix4, Mesh, PlaneGeometry, PointLight, Quaternion, Vector2, Vector3, type PerspectiveCamera } from "three";
import { ADDED } from "./added-light.ts";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { acos, attribute, dot, exp, float, Fn, frontFacing, length, Loop, max, min, normalize, positionLocal, positionWorld, select, uniform, uv, vec3, vec4 } from "three/tsl";
import { bellHeat, burnLight, BY_EYE, inInfrared, luminance, JET_AT, jetWidths, PLUME_SPREAD, starGrey, engineHeat, towards, type JetInAir, type BurnLamp, type BurnLight, type Burner } from "./drive-light.ts";
import { heatColour, heatCounted, heatLooks, heatRef } from "./heat-ramp-gpu.ts";
import { hgPhase, type Rgb } from "./lights.ts";
import { STAR_LIGHT } from "./star-light.ts";

type V3 = [number, number, number];

/** Round a bell. */
const SIDES = 32;
const RINGS = 12;
/** How long a plume is drawn, in its exit's radii: past it, it is thinner than any screen shows. */
const PLUME_LONG = 60;
/** Its edge, where the middle's light is 1: an even plume of the exit's width looked across gives the same. */
const PLUME_EDGE = 1.875;
/** Samples each way from where the sight passes nearest the exit. */
const STEPS = 24;
/** Grains a wavelength or so across throw light mostly onward (Henyey-Greenstein's g; fudge register, F-TV12-grain-light). */
const GRAIN_G = 0.6;
/** Under this many pixels across, an engine is drawn as the point it is. */
const POINT_PX = 3;
/** A point's own size on the screen, pixels: enough to keep still as it moves. */
const DOT_PX = 3;
/** What the picture's light can hold (half floats stop at 65,504). */
const MOST = 6e4;

/** Light adds to what is behind it; a mapped colour stands in its place. */
const glowing = (colorNode: Node, side: typeof BackSide | typeof DoubleSide = DoubleSide, mapped = false) => {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, ...(mapped ? { blending: NormalBlending } : ADDED), side });
  m.colorNode = colorNode as never;
  return m;
};
const held = (c: Readonly<Rgb>, k: number): V3 => {
  const top = Math.max(...c) * k;
  const s = top > MOST ? (MOST / top) * k : k;
  return [c[0] * s, c[1] * s, c[2] * s];
};

/** One engine's drawing: its own frame has the exit's middle at 0 and its exhaust going along +z, metres. */
interface Fire {
  b: Burner;
  group: Group;
  bell: Mesh<LatheGeometry>;
  bellGain: { value: number };
  throat: { value: Vector3 };
  face: { value: Vector3 };
  faceMesh: Mesh;
  throatMesh: Mesh;
  plume: Mesh;
  glow: { value: Vector3 };
  fade: { value: number };
  meets: { value: number };
  thrown: { value: number };
  eye: { value: Vector3 };
  /** The jet's widths in air, where `held` is 1. */
  widths: { value: Vector2 }[];
  held: { value: number };
  dot: Mesh;
  dotRgb: { value: Vector3 };
  /** In false colour: how many times its star's its middle is, coloured once its edge has softened it. */
  dotShare: { value: number };
  light: BurnLight;
}

/** What a frame tells a ship's engines. */
export interface BurnFrame {
  throttle: number;
  /** The build's place, turn and size in the picture. */
  stand: Matrix4;
  /** Drawing units in a metre, as it is drawn. */
  per_m: number;
  /** From the eye to its middle as it is, metres: a point's light goes by the true distance. */
  away_m: number;
  lux: number;
  /** The share of its star's light it stands in, and the way to it. */
  star: number;
  sun: V3;
  px_per_rad: number;
  /** In air: each engine's jet, by its part's key. */
  air?: ReadonlyMap<string, JetInAir> | undefined;
}

export interface DriveLight {
  readonly group: Group;
  place(camera: PerspectiveCamera, f: BurnFrame): void;
  dark(): void;
  dispose(): void;
}

function fire(b: Burner, mapped: boolean, coloured_k: number | null): Fire {
  const group = new Group();
  const [R, rt, L] = [b.r_m, b.throat_m, b.bell_m];
  // Both faces of the wall, a hair off the hull's own so neither flickers through the other.
  const wall = (k: number) =>
    b.rings ? b.rings.map(([ahead, r]) => new Vector2(r * k, -ahead)) : Array.from({ length: RINGS + 1 }, (_, i) => new Vector2((rt + (R - rt) * (1 - i / RINGS) ** 1.6) * k, -(i / RINGS) * L));
  const sides = b.flat?.sides ?? SIDES;
  // How far a flat side's middle is from the axis, as a share of its corners' distance.
  const within = b.flat ? Math.cos(Math.PI / sides) : 1;
  const bellGeom = new LatheGeometry([...wall(1.02), ...wall(0.975).reverse()], sides).rotateX(Math.PI / 2);
  bellGeom.setAttribute("heat", new BufferAttribute(new Float32Array(bellGeom.attributes.position!.count * 3), 3));
  const bellGain = uniform(0);
  const bell = new Mesh(bellGeom, glowing(vec4(min(attribute<"vec3">("heat", "vec3").mul(bellGain), float(MOST)), 1), DoubleSide, mapped));
  const throat = uniform(new Vector3());
  const throatMesh = new Mesh(new CircleGeometry(rt * 0.97 * within, SIDES).translate(0, 0, -L * 0.98), glowing(vec4(throat, 1), DoubleSide, mapped));
  const face = uniform(new Vector3());
  const faceMesh = new Mesh(new CircleGeometry(R * 0.97 * within, SIDES), glowing(vec4(face, 1), DoubleSide, mapped));

  // The plume, in its exit's radii: light along the sight, summed close together near the exit and further apart away from it.
  const [glow, fade, meets, thrown, eye] = [uniform(new Vector3()), uniform(1), uniform(1), uniform(0), uniform(new Vector3())];
  const widths = Array.from({ length: JET_AT }, (_, i) => uniform(new Vector2(i, 1)));
  const gripped = uniform(0);
  /** How wide it is `z` behind the exit: spreading freely, or as the air lets it. */
  const across = (z: Node<"float">) => {
    const inAir = float(widths[0]!.y).toVar();
    for (let i = 1; i < JET_AT; i++) {
      const [a, b] = [widths[i - 1]!, widths[i]!];
      const t = z.sub(a.x).div(max(b.x.sub(a.x), 1e-4)).max(0);
      // Past the last of them it goes on as it was.
      inAir.addAssign(b.y.sub(a.y).mul(i === JET_AT - 1 ? t : t.min(1)));
    }
    return select(gripped.greaterThan(0.5), inAir, z.mul(PLUME_SPREAD).add(1));
  };
  const long = PLUME_LONG;
  const cone = new CylinderGeometry(PLUME_EDGE * (1 + PLUME_SPREAD * long), PLUME_EDGE, long, SIDES).translate(0, long / 2, 0).rotateX(Math.PI / 2);
  const lit = Fn(() => {
    const d = normalize(positionLocal.sub(eye));
    const t0 = max(dot(eye, d).negate(), 0).toVar();
    const near = eye.add(d.mul(t0));
    const h = max(length(near), 1).mul(0.3).toVar();
    const du = float(Math.log(1 + 40 / 0.3) / STEPS);
    const sum = vec3(0).toVar();
    Loop(STEPS * 2, ({ i }: { i: Node<"int"> }) => {
      const n = float(i).sub(STEPS - 0.5);
      const g = exp(n.abs().mul(du));
      const t = t0.add(n.sign().mul(h).mul(g.sub(1)));
      const p = eye.add(d.mul(t));
      // Before the exit there is no plume, and its falling-off would climb without end.
      const back = max(p.z, 0);
      const wide = across(back).toVar();
      const off = dot(p.xy, p.xy).div(wide.mul(wide).mul(PLUME_EDGE * PLUME_EDGE));
      const inside = max(float(1).sub(off), 0);
      const thin = float(1).div(wide.mul(wide));
      const end = max(float(1).sub(p.z.div(long)), 0);
      const here = inside.mul(inside).mul(end).mul(h.mul(g).mul(du)).mul(p.z.greaterThan(0).and(t.greaterThan(0)).select(1, 0));
      sum.addAssign(glow.mul(thin.pow(meets)).mul(exp(back.div(fade).negate())).add(thrown.mul(thin)).mul(here));
    });
    return vec4(min(sum, float(MOST)), 1);
  });
  const plume = new Mesh(cone, glowing(lit(), BackSide));
  plume.scale.setScalar(R);

  const dotRgb = uniform(new Vector3());
  const dotShare = uniform(0);
  const round = uv().sub(0.5).length().mul(2);
  const soft = max(float(1).sub(round.mul(round)), 0);
  const dotHeat = (t: Node<"float">) => heatColour(t).mul(heatCounted(t));
  const spot = new Mesh(new PlaneGeometry(1, 1), coloured_k === null ? glowing(vec4(dotRgb.mul(soft), 1)) : glowing(vec4(dotHeat(heatLooks(dotShare.mul(soft), float(heatRef(coloured_k)))), float(1).sub(round).mul(DOT_PX / 2).clamp(0, 1)), DoubleSide, true));
  group.add(bell, throatMesh, faceMesh, plume, spot);
  for (const m of group.children) (m.frustumCulled = false), (m.renderOrder = 1040);
  return { b, group, bell, bellGain, throat, face, faceMesh, throatMesh, plume, glow, fade, meets, thrown, eye, widths, held: gripped, dot: spot, dotRgb, dotShare, light: burnLight(b, 0) };
}

/** `star_k`: in True's infrared, by its star's brightness, in false colour or `grey`; none, as the eye sees it. */
export function driveLight(burners: readonly Burner[], star_k: number | null = null, grey = false): DriveLight {
  const by = star_k === null ? BY_EYE : inInfrared(star_k);
  const mapped = star_k !== null;
  const shown = (c: Readonly<Rgb>, k: number): V3 => (star_k === null ? held(c, k) : grey ? [starGrey(c[0]), starGrey(c[1]), starGrey(c[2])] : engineHeat(c[0], star_k));
  const group = new Group();
  const fires = burners.map((b) => fire(b, mapped, grey ? null : star_k));
  for (const f of fires) group.add(f.group);
  group.visible = false;
  let at = 0;
  const set = (throttle: number) => {
    if (throttle === at) return;
    at = throttle;
    for (const f of fires) {
      f.light = burnLight(f.b, throttle, by);
      // The heat of the wall, ring by ring.
      const heat = f.bell.geometry.attributes.heat as BufferAttribute;
      const pos = f.bell.geometry.attributes.position!;
      const wall = (f.b.jet.wall_k ?? 0) * throttle ** 0.25;
      for (let i = 0; i < pos.count; i++) heat.setXYZ(i, ...(wall > 0 ? shown(by.heat(bellHeat(wall, Math.hypot(pos.getX(i), pos.getY(i)), f.b.throat_m, f.b.r_m), 1), 1) : ([0, 0, 0] as Rgb)));
      heat.needsUpdate = true;
    }
  };
  const [own, exit, to, turn, size, away] = [new Matrix4(), new Vector3(), new Vector3(), new Quaternion(), new Vector3(), new Vector3()];
  const Z = new Vector3(0, 0, 1);
  return {
    group,
    place(camera, o) {
      set(o.throttle);
      group.visible = o.throttle > 0 && o.lux > 0 && fires.length > 0;
      if (!group.visible) return;
      // cd/m² in the picture's light: a white face in this star's full light is STAR_LIGHT / π.
      const unit = STAR_LIGHT / o.lux;
      for (const f of fires) {
        const { b, light: l } = f;
        turn.setFromUnitVectors(Z, to.set(...b.out));
        if (b.flat) {
          // The turned shape starts at its own −y: its corners go where the nozzle's are.
          const down = away.set(...b.flat.corner).negate();
          turn.setFromRotationMatrix(own.makeBasis(size.crossVectors(down, to), down, to));
        }
        own.compose(exit.set(...b.exit), turn, size.setScalar(1)).premultiply(o.stand);
        f.group.matrixAutoUpdate = false;
        f.group.matrix.copy(own);
        f.group.matrixWorldNeedsUpdate = true;
        // The eye in the engine's own frame, metres.
        away.copy(camera.position).applyMatrix4(own.invert());
        const d = away.length();
        const v = away.toArray().map((x) => x / (d || 1)) as V3;
        const px = ((2 * b.r_m) / d) * o.px_per_rad;
        const far = px < POINT_PX;
        const cd = towards(l, [0, 0, 1], v);
        f.dot.visible = far && luminance(cd) > 0;
        f.bell.visible = !far && !!b.jet.wall_k;
        f.throatMesh.visible = !far && !!(b.jet.throat || b.jet.wall_k);
        f.faceMesh.visible = !far && !!b.jet.beam;
        f.plume.visible = !far && !!l.plume;
        f.bellGain.value = mapped ? 1 : unit;
        f.throat.value.set(...shown(l.throat, unit));
        if (l.beam_rad > 0) {
          const c = Math.max(-1, Math.min(1, v[2]));
          const k = c > 0 ? Math.exp(-((Math.acos(c) / l.beam_rad) ** 2)) : 0;
          f.face.value.set(...shown([l.face[0] + l.beam[0] * k, l.face[1] + l.beam[1] * k, l.face[2] + l.beam[2] * k], unit));
          f.faceMesh.visible &&= c > 0;
        }
        if (l.plume) {
          f.glow.value.set(...held(l.plume.glow, unit * b.r_m));
          const air = o.air?.get(b.jet.key);
          const wide = jetWidths(air, b.r_m);
          f.held.value = wide ? 1 : 0;
          wide?.forEach(([z, r], i) => f.widths[i]!.value.set(z, r));
          f.fade.value = Math.min(1e6, (wide && air ? air.fade_m : l.plume.fade_m) / b.r_m);
          f.meets.value = l.plume.meets;
          // The star's light thrown on toward the eye, by the angle it turns through.
          to.set(...o.sun).normalize();
          const on = away.copy(camera.position).sub(exit.setFromMatrixPosition(f.group.matrix)).normalize();
          f.thrown.value = STAR_LIGHT * o.star * l.plume.scatter * b.r_m * hgPhase(GRAIN_G, -to.dot(on));
          f.eye.value.set(...(v.map((x) => (x * d) / b.r_m) as V3));
        }
        if (f.dot.visible) {
          // A point: all its light within its few pixels, half of them once its edge is softened.
          const rad = DOT_PX / o.px_per_rad;
          const w = rad * d;
          f.dot.quaternion.setFromUnitVectors(Z, away.set(...v));
          f.dot.scale.setScalar(w);
          f.dot.position.set(...(v.map((x) => x * b.r_m * 0.5) as V3));
          const solid = (Math.PI / 8) * rad * rad;
          const thin = 1 / (o.away_m * o.away_m * solid);
          if (mapped) f.dotShare.value = cd[0] * thin;
          f.dotRgb.value.set(...shown([cd[0] * thin, cd[1] * thin, cd[2] * thin], unit));
        }
      }
    },
    dark() {
      group.visible = false;
    },
    dispose() {
      for (const f of fires)
        for (const m of f.group.children as Mesh<BufferGeometry, MeshBasicNodeMaterial>[]) m.geometry.dispose(), m.material.dispose();
      group.clear();
    },
  };
}

/** The lamps a hull keeps ready for burning engines, its own or another ship's near by. */
export interface BurnLamps {
  readonly lights: PointLight[];
  /** The strongest first. `at` in the picture and `lamp`'s light at 1 lux to a unit of `unit`. */
  set(lit: readonly { lamp: BurnLamp; at: Vector3; out: Vector3 }[], per_m: number, unit: number): void;
}

/** How many of them: each is worked out on every pixel of the hull. */
export const BURNS_NEAR = { webgpu: 3, webgl2: 2 };

export function burnLamps(n: number): BurnLamps {
  const slots = Array.from({ length: n }, () => {
    const u = { place: uniform(new Vector3()), out: uniform(new Vector3(0, 0, 1)), aft: uniform(new Vector3()), round: uniform(new Vector3()), beam: uniform(new Vector3()), half: uniform(1), soft: uniform(1), per_m: uniform(1) };
    const light = new PointLight(0xffffff, 1, 0, 0) as PointLight & { colorNode?: unknown };
    const off = positionWorld.sub(u.place);
    const far = max(length(off), 1e-12);
    const c = dot(off, u.out).div(far);
    const m = far.div(u.per_m);
    const angle = acos(c.clamp(-1, 1)).div(u.half);
    // The far side of a closed hull, showing by a hair at its edge, is not what this light falls on.
    light.colorNode = select(frontFacing, float(1), float(0)).mul(min(u.aft.mul(max(c, 0)).add(u.round).add(u.beam.mul(exp(angle.mul(angle).negate()))).div(max(m.mul(m), u.soft.mul(u.soft))), float(MOST)));
    return { u, light };
  });
  return {
    lights: slots.map((s) => s.light),
    set(lit, per_m, unit) {
      slots.forEach(({ u, light }, i) => {
        const l = lit[i];
        if (!l) {
          for (const x of [u.aft, u.round, u.beam]) x.value.set(0, 0, 0);
          return;
        }
        u.place.value.copy(l.at);
        light.position.copy(l.at);
        light.updateMatrixWorld();
        u.out.value.copy(l.out);
        u.aft.value.set(...l.lamp.aft).multiplyScalar(unit);
        u.round.value.set(...l.lamp.round).multiplyScalar(unit);
        u.beam.value.set(...l.lamp.beam).multiplyScalar(unit);
        u.half.value = l.lamp.beam_rad || 1;
        u.soft.value = l.lamp.soft_m;
        u.per_m.value = per_m;
      });
    },
  };
}
