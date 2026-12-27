// Built things in the same picture as their world, on the GPU (UR8): space-built.ts says where each is drawn and what
// lights it; this keeps their meshes and puts them in the world layer's scene. The parts and the paint are the
// Shipyard's own (builder-shapes.ts, the material library), so a station seen from outside is the one that was built.
//
// Each has lights of its own, held by its materials alone: the star at the share it gets here, casting the thing's own
// shadows on itself, and its world's light from below. The scene's star lamp has no shadows and would light it in its
// world's shadow too.
import { BufferGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, Matrix4, Mesh, PointLight, Quaternion, Vector3, type Material, type PerspectiveCamera } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { WebGPURenderer } from "three/webgpu";
import { lights, positionWorld, uniform } from "three/tsl";
import { partShapes, type Finish } from "./builder-shapes.ts";
import { CALM, type FacePose } from "./faces/face-look.ts";
import { FACE_IRIS, FACE_LID, facePlaces, faceSheet } from "./faces/face-patch.ts";
import { faceMaterial, faceUniforms, sheetGeometry, type FaceUniforms } from "./faces/gpu-face.ts";
import { lampGlares, type LampGlares } from "./lamp-glare.ts";
import { dressFor, finishOf, type Coat, type Dress } from "./dress.ts";
import { Library } from "./materials/library.ts";
import { sidesFor } from "./ship-mesh.ts";
import { materialMaker, type MaterialMaker } from "./materials/gpu-material.ts";
import { drawnShares, type SpaceLight, type SpaceModel } from "./space-built.ts";
import { lampCandela, lampRgb } from "./lights.ts";
import { beatAt, type ShipLamp } from "./running-lights.ts";
import { STAR_LIGHT } from "./star-light.ts";

type V3 = [number, number, number];

/** One built thing in a frame. */
export interface GpuBuilt {
  id: string;
  model: SpaceModel;
  /** From the eye to its middle, in the drawing's units: whole precision, since it may be metres off. */
  rel: V3;
  /** The drawing's units in a metre. */
  per_m: number;
  /** The build's x, y and z in the drawing's frame. */
  axes: [V3, V3, V3];
  light: SpaceLight;
  /** Its star's light out here before anything stands in the way, lux: what its lamps are weighed against. 0: not known, and they light nothing. */
  lux: number;
  /** The way to its star. */
  sun: V3;
  /** The way to its world. */
  down: V3;
  /** Its face's expression now, and where it looks (absent: where the expression does); one with a face and none given is calm. */
  face?: { pose: FacePose; look?: readonly [number, number] };
  /** The moment its lamps are drawn at, seconds; null: all lit, steadily. */
  t_s: number | null;
}

/** Round pieces' sides: they are seen from close. */
const SEGMENTS = 24;
/** The shadow picture's side, texels. */
const SHADOW_PX = 2048;

/** Lamps whose light falls on the hull round them, the brightest first; the rest are a glare alone. */
const LIT_BY = { webgpu: 8, webgl2: 4 };
/** How far off the skin a lamp's light is taken to come from, m: its lens stands on a bracket. */
const STANDOFF_M = 1.2;

/** A lamp's light on the hull. three.js fades a point light by no less than a tenth of a unit, which here is a world's radius, so the fall-off is worked in metres. */
interface HullLamp {
  l: ShipLamp;
  light: PointLight;
  at: V3;
  cd: { value: number };
  place: { value: Vector3 };
}

interface Held {
  key: string;
  group: Group;
  maker: MaterialMaker;
  star: DirectionalLight;
  world: HemisphereLight;
  per_m: { value: number };
  lamps: LampGlares;
  glow: HullLamp[];
  geoms: BufferGeometry[];
  worn: Dress;
  face: FaceUniforms | null;
  faces: Material[];
}

export interface SpaceBuilt {
  readonly group: Group;
  /** Put these in the picture and let go of any other. `near` is the camera's near plane; `world`, what may hide them. */
  set(things: readonly GpuBuilt[], near: number, px_per_rad: number, camera: PerspectiveCamera, world: { rel: V3; radius: number } | null): number;
  dispose(): void;
}

export function createSpaceBuilt(renderer: WebGPURenderer, backend: "webgpu" | "webgl2"): SpaceBuilt {
  const group = new Group();
  const held = new Map<string, Held>();

  function make(model: SpaceModel): Held {
    const g = new Group();
    const per_m = uniform(1);
    const maker = materialMaker(new Library(...model.looks), { backend, white: STAR_LIGHT / Math.PI, per_m });
    const star = new DirectionalLight(0xffffff, STAR_LIGHT);
    star.castShadow = true;
    star.shadow.mapSize.set(SHADOW_PX, SHADOW_PX);
    const world = new HemisphereLight(0xffffff, 0x000000, 0);
    const glow = [...model.lamps]
      .sort((a, b) => b.flux_lm - a.flux_lm)
      .slice(0, LIT_BY[backend])
      .map((l): HullLamp => {
        const [cd, place] = [uniform(0), uniform(new Vector3())];
        const off_m = positionWorld.sub(place).length().div(per_m);
        const light = new PointLight(0xffffff, 1, 0, 0) as PointLight & { colorNode?: unknown };
        light.colorNode = uniform(new Color(...lampRgb(l.colour_k, l.colour_nm))).mul(cd).div(off_m.mul(off_m).max(0.25));
        const out = Math.hypot(l.at[1], l.at[2]);
        const k = out > 0.1 ? STANDOFF_M / out : 0;
        const lens = new Vector3(...(k ? ([l.at[0], l.at[1] * (1 + k), l.at[2] * (1 + k)] as V3) : ([l.at[0] + STANDOFF_M, l.at[1], l.at[2]] as V3)));
        const stood = model.pose?.moved.get(l.key);
        return { l, light, at: (stood ? lens.applyMatrix4(stood) : lens).toArray() as V3, cd, place };
      });
    const own = lights([star, world, ...glow.map((x) => x.light)]);
    const worn = dressFor(maker, { name: model.name, placed: model.placed, livery: model.livery });
    // One mesh to a material: a big works is hundreds of parts in a dozen paints.
    const by = new Map<string, { f: Finish; paint: string | undefined; coat: Coat | null; geoms: BufferGeometry[] }>();
    const { moved, cables } = model.pose ?? { moved: new Map<string, Matrix4>(), cables: [] };
    for (const q of model.placed)
      for (const p of partShapes(q, sidesFor(SEGMENTS, q.part.shape.radius_m))) {
        const paint = p.finish === "hull" || p.finish === "tanks" || p.finish === "rock" ? model.paints[q.key] : undefined;
        const plain = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry;
        for (const name of Object.keys(plain.attributes)) if (name !== "position" && name !== "normal" && name !== "uv") plain.deleteAttribute(name);
        const coat = worn.coat(plain, p.finish, paint);
        const stood = moved.get(q.key);
        if (stood) plain.applyMatrix4(stood);
        // A livery's colours are in the geometry, so all it covers is one mesh.
        const k = coat ? `livery|${coat.cover}` : `${p.finish}|${paint ?? ""}`;
        const had = by.get(k) ?? { f: p.finish, paint, coat, geoms: [] };
        by.set(k, had);
        had.geoms.push(plain);
        if (plain !== p.geometry) p.geometry.dispose();
      }
    // The cables it is let out on, in the bare metal its trusses are.
    for (const c of cables) {
      const [a, b] = [new Vector3(...c.from), new Vector3(...c.to)];
      const long = a.distanceTo(b);
      if (!(long > 0)) continue;
      const rod = new CylinderGeometry(c.radius_m, c.radius_m, long, 8, 1, true);
      rod.applyMatrix4(new Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), b.sub(a).divideScalar(long)), new Vector3(1, 1, 1)));
      const had = by.get("spine|") ?? { f: "spine" as Finish, paint: undefined, coat: null, geoms: [] };
      by.set("spine|", had);
      had.geoms.push(rod.toNonIndexed());
      rod.dispose();
    }
    const geoms: BufferGeometry[] = [];
    const faces: Material[] = [];
    for (const { f, paint, coat, geoms: gs } of by.values()) {
      const one = mergeGeometries(gs, false);
      for (const x of gs) x.dispose();
      if (!one) continue;
      geoms.push(one);
      const plain = finishOf(maker, model.skin, f, paint);
      const m = (coat ? maker.make(coat.m, { side: "double", ...worn.painted(coat.cover) }) : maker.make(plain.m, { side: plain.side })).material;
      m.lightsNode = own;
      m.shadowSide = DoubleSide;
      const mesh = new Mesh(one, m);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    let face: FaceUniforms | null = null;
    if (model.face) {
      const w = model.face;
      const hull = geoms.map((x) => x.attributes.position!.array);
      face = faceUniforms(w.style ?? "cartoon", { iris: w.iris ?? FACE_IRIS, lid: w.lid ?? FACE_LID });
      for (const at of facePlaces(model.placed, w) ?? []) {
        const sheet = faceSheet(at, hull);
        if (!sheet) continue;
        const one = sheetGeometry(sheet);
        const m = faceMaterial(face, sheet, STAR_LIGHT / Math.PI);
        m.lightsNode = own;
        const mesh = new Mesh(one, m);
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
        geoms.push(one);
        faces.push(m);
        g.add(mesh);
      }
      face.set(CALM);
    }
    const lamps = lampGlares();
    lamps.set(model.lamps);
    return { key: model.key, group: g, maker, star, world, per_m, lamps, glow, geoms, worn, face, faces };
  }
  const drop = (h: Held) => {
    h.maker.dispose();
    h.worn.dispose();
    h.lamps.dispose();
    h.star.dispose();
    for (const x of h.geoms) x.dispose();
    for (const x of h.faces) x.dispose();
  };
  const [at, turn, size, s, from] = [new Vector3(), new Quaternion(), new Vector3(), new Vector3(), new Vector3()];
  const [basis, stand, lamp] = [new Matrix4(), new Matrix4(), new Matrix4()];
  return {
    group,
    set(things, near, px_per_rad, camera, world) {
      group.clear();
      const ids = new Set(things.map((t) => t.id));
      for (const [id, h] of held) if (!ids.has(id)) (drop(h), held.delete(id));
      let drawn = 0;
      const shares = drawnShares(things.map((t) => ({ rel: t.rel, radius: t.model.radius_m * t.per_m })), near, world);
      for (const [i, t] of things.entries()) {
        const r = t.model.radius_m * t.per_m;
        const d = Math.hypot(...t.rel);
        // Under a pixel or two across it is its mark, and its shapes would only shimmer.
        if (!(d > 0) || ((2 * r) / d) * px_per_rad < 1.5) continue;
        const k = shares[i] ?? null;
        if (k === null) continue;
        let h = held.get(t.id);
        if (h && h.key !== t.model.key) (drop(h), (h = undefined));
        if (!h) held.set(t.id, (h = make(t.model)));
        const per = t.per_m * k;
        const [x, y, z] = t.axes;
        at.set(t.rel[0] * k, t.rel[1] * k, t.rel[2] * k);
        basis.makeBasis(from.set(...x), size.set(...y), s.set(...z));
        turn.setFromRotationMatrix(basis);
        // Its middle at `at`: the build's own origin is off by its middle, turned and sized.
        s.set(...t.model.centre_m).multiplyScalar(-per).applyQuaternion(turn).add(at);
        stand.compose(s, turn, size.setScalar(per));
        h.group.matrixAutoUpdate = false;
        h.group.matrix.copy(stand);
        h.group.matrixWorldNeedsUpdate = true;
        h.per_m.value = per;
        // Its star, near enough that the shadow picture just holds the ball round it.
        const R = r * k;
        s.set(...t.sun).normalize();
        h.star.position.copy(at).addScaledVector(s, 2 * R);
        h.star.target.position.copy(at);
        h.star.updateMatrixWorld();
        h.star.target.updateMatrixWorld();
        h.star.intensity = STAR_LIGHT * t.light.star;
        const c = h.star.shadow.camera;
        [c.left, c.right, c.top, c.bottom, c.near, c.far] = [-R, R, R, -R, R * 0.5, R * 3.5];
        c.updateProjectionMatrix();
        h.star.shadow.normalBias = (2.5 * R) / SHADOW_PX;
        h.star.shadow.bias = -5e-4;
        h.world.position.set(...t.down);
        h.world.updateMatrixWorld();
        const w = t.light.world;
        const top = Math.max(...w);
        h.world.intensity = STAR_LIGHT * top;
        if (top > 0) h.world.color.setRGB(w[0] / top, w[1] / top, w[2] / top);
        for (const g of h.glow) {
          g.place.value.set(...g.at).applyMatrix4(stand);
          g.light.position.copy(g.place.value);
          g.light.updateMatrixWorld();
          g.cd.value = t.lux > 0 && beatAt(g.l, t.t_s).on ? (STAR_LIGHT * lampCandela(g.l)) / t.lux : 0;
        }
        h.face?.set(t.face?.pose ?? CALM, t.face?.look);
        h.lamps.beat(t.t_s);
        const stood = t.model.pose?.moved;
        h.lamps.place(camera, (key) => {
          const m = stood?.get(key);
          return m ? lamp.multiplyMatrices(stand, m) : stand;
        });
        group.add(h.group, h.lamps.group);
        drawn++;
      }
      renderer.shadowMap.enabled = drawn > 0 || renderer.shadowMap.enabled;
      return drawn;
    },
    dispose() {
      group.clear();
      for (const h of held.values()) drop(h);
      held.clear();
    },
  };
}
