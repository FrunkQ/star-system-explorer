// Built things in the same picture as their world, on the GPU (UR8): space-built.ts says where each is drawn and what
// lights it; this keeps their meshes and puts them in the world layer's scene. The parts and the paint are the
// Shipyard's own (builder-shapes.ts, the material library), so a station seen from outside is the one that was built.
//
// Each has lights of its own, held by its materials alone: the star at the share it gets here, casting the thing's own
// shadows on itself, and its world's light from below. The scene's star lamp has no shadows and would light it in its
// world's shadow too.
import { BufferGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, Matrix4, Mesh, PointLight, Quaternion, Vector3, type PerspectiveCamera } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { WebGPURenderer } from "three/webgpu";
import { lights, positionWorld, uniform } from "three/tsl";
import { CALM, type FacePose } from "./faces/face-look.ts";
import { hullFace, type HullFace } from "./faces/gpu-face.ts";
import { partShapes, type ShapePiece } from "./builder-shapes.ts";
import { bayLight, inBay, litBays, type Bay, type BayLight } from "./bay-light.ts";
import type { PlacedPart } from "./ship-build.ts";
import { hullWindows, lookedInto, windowPieces } from "./hull-windows.ts";
import { lampGlares, type LampGlares } from "./lamp-glare.ts";
import { dressFor, wornBy, type Coat, type Dress } from "./dress.ts";
import { Library } from "./materials/library.ts";
import type { Material } from "./materials/material.ts";
import { sidesFor } from "./ship-mesh.ts";
import { materialMaker, type MaterialMaker, surround, type Surround } from "./materials/gpu-material.ts";
import { filledBy, shadowFit, type Filled } from "./shadow-fit.ts";
import { tentShadow } from "./shadow-soft.ts";
import { burners, burning, litMost, luminance } from "./drive-light.ts";
import { BURNS_NEAR, burnLamps, driveLight, type BurnLamps, type DriveLight } from "./gpu-drive-light.ts";
import { heatSkin, soaksOf, wearHeat, type BuiltHeat } from "./gpu-space-heat.ts";
import { formOf } from "./part-form.ts";
import { breakupCloud, type BreakupCloud } from "./gpu-breakup.ts";
import type { BrokenDrawn } from "./space-broken.ts";
import { drawnShares, type SpaceLight, type SpaceModel } from "./space-built.ts";
import { lampCandela, lampRgb } from "./lights.ts";
import { beatAt, type ShipLamp } from "./running-lights.ts";
import { sectionTurns, steadyTurns } from "./ship-states.ts";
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
  face?: { pose: FacePose; look?: readonly [number, number] } | undefined;
  /** The moment its lamps are drawn at, seconds; null: all lit, steadily. */
  t_s: number | null;
  /** How long the picture has run, seconds: what its turning sections go round by. */
  turned_s: number;
  /** Broken up (DS1): where each of its pieces is, the debris and the flash. Its `model` is then a `brokenModel`. */
  broken?: BrokenDrawn | undefined;
  /** On one line with another (AT2): alike for both, so they are drawn at one scale. */
  tie?: string | undefined;
  /** The line it hangs on, from its own door to the other's, metres from its middle in its own build's frame. */
  line?: { from: V3; to: V3 } | undefined;
  /** How hard its engines burn, as a share of their full thrust; absent or 0: it coasts (TV12). */
  burn?: number | undefined;
  /** In True's infrared: what it is warmed by. Absent: as the eye sees it. */
  heat?: BuiltHeat | undefined;
}

/** How thick a line is drawn, metres: a real one is a few centimetres, and would not be seen. */
const LINE_M = 0.2;

/** Round pieces' sides: they are seen from close. */
const SEGMENTS = 40;
/** A part with a form of its own is looked at closer than its size says: its outline must read as round. */
const FORM_SEGMENTS = 36;
/** The shadow picture's side, texels. */
const SHADOW_PX = 2048;

/** Lamps whose light falls on the hull round them, the brightest first; the rest are a glare alone. */
const LIT_BY = { webgpu: 8, webgl2: 4 };
/** How far off the skin a lamp's light is taken to come from, m: its lens stands on a bracket. */
const STANDOFF_M = 1.2;

/** A lamp's light on the hull. three.js fades a point light by no less than a tenth of a unit, which here is a world's radius, so the fall-off is worked in metres. */
interface HullLamp {
  l: ShipLamp;
  /** The section it goes round with. */
  section: number | undefined;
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
  round: Surround;
  per_m: { value: number };
  lamps: LampGlares;
  glow: HullLamp[];
  /** Its own engines' light, and the lamps that put burning engines' light, its own and its neighbours', on its hull. */
  drive: DriveLight;
  heat: ReturnType<typeof heatSkin> | null;
  /** The light behind its own open doors, then that of the room it is held in. */
  bays: BayLight | null;
  burns: BurnLamps;
  geoms: BufferGeometry[];
  /** What turns by itself on it, by its section. */
  sections: Map<number, Group>;
  /** The line it hangs on, put between the doors each frame. */
  line: Mesh | null;
  lineOf: () => Mesh;
  worn: Dress;
  face: HullFace | null;
  filled: Filled;
  /** Its debris, ice and flash, while it is broken up. */
  cloud: BreakupCloud | null;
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

  function make(model: SpaceModel, key: string, by_heat: BuiltHeat | null, rooms: readonly Bay[]): Held {
    const star_k = by_heat?.star_k ?? null;
    const g = new Group();
    const per_m = uniform(1);
    const round = surround();
    const bays = rooms.length && !by_heat ? bayLight(rooms.map((b) => b.room)) : null;
    const maker = materialMaker(new Library(...model.looks), { backend, white: STAR_LIGHT / Math.PI, per_m, surround: round, ...(bays ? { extraLight: bays.falls } : {}) });
    const star = new DirectionalLight(0xffffff, STAR_LIGHT);
    star.castShadow = true;
    star.shadow.mapSize.set(SHADOW_PX, SHADOW_PX);
    (star.shadow as unknown as { filterNode: unknown }).filterNode = tentShadow;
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
        return { l, section: model.pose?.turnsWith.get(l.key), light, at: (stood ? lens.applyMatrix4(stood) : lens).toArray() as V3, cd, place };
      });
    const drive = driveLight(burners(model.placed, model.jets ?? [], model.pose), star_k, by_heat?.grey);
    const heat = by_heat ? heatSkin(by_heat.grey) : null;
    const burns = burnLamps(BURNS_NEAR[backend]);
    const own = lights([star, world, ...glow.map((x) => x.light), ...burns.lights]);
    const skins = new Map((model.skins ?? []).map((x) => [x.key, x]));
    const soaks = (m: Material) => {
      const x = maker.library.resolve(m);
      return soaksOf(x.colour, x.metallic);
    };
    const spine = () => soaks(wornBy(maker, model.skin, { finish: "spine" }, undefined).m);
    const worn = dressFor(maker, { name: model.name, placed: model.placed, livery: model.livery });
    // One mesh to a material: a big works is hundreds of parts in a dozen paints.
    const by = new Map<string, { of: Pick<ShapePiece, "finish" | "material" | "colour">; paint: string | undefined; section?: number | undefined; coat: Coat | null; geoms: BufferGeometry[] }>();
    const { moved, cables } = model.pose ?? { moved: new Map<string, Matrix4>(), cables: [] };
    const inside = (q: PlacedPart, ps: ShapePiece[]) => ((model.indoor ?? 0) > 0 && !q.built.unlit ? lookedInto(ps) : ps);
    const windows = model.windows ? windowPieces(hullWindows(model.placed)) : null;
    for (const q of model.placed)
      for (const p of [...inside(q, partShapes(q, formOf(q.part) ? FORM_SEGMENTS : sidesFor(SEGMENTS, q.part.shape.radius_m))), ...(windows?.get(q.key) ?? [])]) {
        const paint = p.finish === "hull" || p.finish === "tanks" || p.finish === "rock" ? model.paints[q.key] : undefined;
        const section = model.pose?.turnsWith.get(q.key);
        const plain = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry;
        for (const name of Object.keys(plain.attributes)) if (name !== "position" && name !== "normal" && name !== "uv" && !(name === "tangent" && p.finish === "window")) plain.deleteAttribute(name);
        const coat = p.material ? null : worn.coat(plain, p.finish, paint);
        if (heat) {
          const tint = plain.attributes.tint;
          wearHeat(plain, coat && tint ? (i) => soaksOf([tint.getX(i), tint.getY(i), tint.getZ(i)], maker.library.resolve(coat.m).metallic) : soaks(wornBy(maker, model.skin, p, paint).m), skins.get(q.key));
        }
        const stood = moved.get(q.key);
        if (stood) plain.applyMatrix4(stood);
        // A livery's colours are in the geometry, so all it covers is one mesh.
        const k = `${coat ? `livery|${coat.cover}` : `${p.finish}|${p.material ?? ""}|${p.colour ?? ""}|${paint ?? ""}`}${section === undefined ? "" : `|${section}`}`;
        const had = by.get(k) ?? { of: { finish: p.finish, ...(p.material ? { material: p.material } : {}), ...(p.colour ? { colour: p.colour } : {}) }, paint, section, coat, geoms: [] };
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
      const had = by.get("spine|||") ?? { of: { finish: "spine" as const }, paint: undefined, coat: null, geoms: [] };
      by.set("spine|||", had);
      const one = rod.toNonIndexed();
      if (heat) wearHeat(one, spine());
      had.geoms.push(one);
      rod.dispose();
    }
    const geoms: BufferGeometry[] = [];
    const sections = new Map<number, Group>();
    const groupOf = (i: number | undefined): Group => {
      if (i === undefined) return g;
      let x = sections.get(i);
      if (!x) {
        sections.set(i, (x = new Group()));
        x.matrixAutoUpdate = false;
        g.add(x);
      }
      return x;
    };
    for (const { of, paint, section, coat, geoms: gs } of by.values()) {
      if (!gs.every((x) => x.attributes.tangent)) for (const x of gs) x.deleteAttribute("tangent");
      const one = mergeGeometries(gs, false);
      for (const x of gs) x.dispose();
      if (!one) continue;
      geoms.push(one);
      const plain = wornBy(maker, model.skin, of, paint);
      const m = heat?.material ?? (coat ? maker.make(coat.m, { side: "double", ...worn.painted(coat.cover) }) : maker.make(plain.m, { side: plain.side })).material;
      m.lightsNode = own;
      m.shadowSide = DoubleSide;
      const mesh = new Mesh(one, m);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      groupOf(section).add(mesh);
    }
    // Infrared sees how warm a hull is, not what is painted on it.
    const face = model.face && !heat ? hullFace(model.placed, model.face, geoms.map((x) => x.attributes.position!.array), STAR_LIGHT / Math.PI, moved) : null;
    for (const { mesh } of face?.sheets ?? []) (mesh.material.lightsNode = own), g.add(mesh);
    const lamps = lampGlares();
    lamps.set(model.lamps);
    // Made when it is first on one, in the bare metal the cables of a ship are.
    const lineOf = () => {
      const rod = new CylinderGeometry(1, 1, 1, 8, 1, true);
      geoms.push(rod);
      if (heat) wearHeat(rod, spine());
      const m = heat?.material ?? maker.make(wornBy(maker, model.skin, { finish: "spine" }, undefined).m, { side: "double" }).material;
      m.lightsNode = own;
      const mesh = new Mesh(rod, m);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      g.add(mesh);
      return mesh;
    };
    return { key, group: g, maker, star, world, round, per_m, lamps, glow, drive, heat, bays, burns, geoms, worn, face, filled: filledBy(model.boxes, model.radius_m), sections, line: null, lineOf, cloud: null };
  }
  const drop = (h: Held) => {
    h.maker.dispose();
    h.worn.dispose();
    h.lamps.dispose();
    h.drive.dispose();
    h.heat?.material.dispose();
    h.cloud?.dispose();
    h.star.dispose();
    for (const x of h.geoms) x.dispose();
    h.face?.dispose();
  };
  /** The lit rooms of each model with an open door. */
  const roomsOf = new WeakMap<SpaceModel, Bay[]>();
  const baysOf = (m: SpaceModel): Bay[] => {
    if (!((m.indoor ?? 0) > 0)) return [];
    let had = roomsOf.get(m);
    if (!had) roomsOf.set(m, (had = litBays(m.placed, m.pose)));
    return had;
  };
  /** Where a lit room is, from its own metres to the picture's, on a craft drawn `k` times as near and as small. */
  const bayAt = (t: GpuBuilt, b: Bay, k: number): Matrix4 => {
    const [per, [x, y, z]] = [t.per_m * k, t.axes];
    const stand = new Matrix4().makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z)).setPosition(t.rel[0] * k, t.rel[1] * k, t.rel[2] * k).scale(new Vector3(per, per, per)).multiply(new Matrix4().makeTranslation(...(t.model.centre_m.map((v) => -v) as V3)));
    const turns = b.section === undefined || !t.model.pose ? undefined : sectionTurns(t.model.pose, (x) => steadyTurns(x, t.turned_s))[b.section];
    if (turns) stand.multiply(turns);
    return stand.multiply(b.to);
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
      const lit = burning(things, things.some((t) => t.heat) ? "heat" : "eye");
      const shares = drawnShares(things.map((t) => ({ rel: t.rel, radius: t.model.radius_m * t.per_m, tie: t.tie })), near, world);
      // Whose room each craft is held in, if any that is lit.
      const open = things.flatMap((t) => baysOf(t.model).map((b) => ({ t, b, into: bayAt(t, b, 1).invert() })));
      const hostOf = (t: GpuBuilt) => open.find((x) => x.t !== t && inBay(x.b.room, at.set(...t.rel).applyMatrix4(x.into)));
      for (const [i, t] of things.entries()) {
        const r = t.model.radius_m * t.per_m;
        const d = Math.hypot(...t.rel);
        // Under a pixel or two across it is its mark, and its shapes would only shimmer; its engines still show while they burn.
        const small = ((2 * Math.max(r, (t.broken?.reach_m ?? 0) * t.per_m)) / d) * px_per_rad < 1.5;
        if (!(d > 0) || (small && !(t.burn! > 0 && t.model.jets?.length))) continue;
        const k = shares[i] ?? null;
        if (k === null) continue;
        let h = held.get(t.id);
        const host = t.heat ? undefined : hostOf(t);
        const own_bays = baysOf(t.model);
        const key = `${t.model.key}|${t.heat?.star_k ?? ""}|${t.heat?.grey ? "grey" : ""}|${t.model.windows ? "windows" : ""}${(t.model.indoor ?? 0) > 0 ? "lit" : ""}|${host ? `${host.t.model.key}/${host.b.key}` : ""}`;
        if (h && h.key !== key) (drop(h), (h = undefined));
        if (!h) held.set(t.id, (h = make(t.model, key, t.heat ?? null, host ? [...own_bays, host.b] : own_bays)));
        if (t.heat) h.heat?.set(t.heat, t.burn ?? 0);
        // One lux, or one watt a square metre, in the picture's light.
        const unit = t.heat ? (t.heat.full_w_m2 > 0 ? STAR_LIGHT / t.heat.full_w_m2 : 0) : t.lux > 0 ? STAR_LIGHT / t.lux : 0;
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
        h.maker.setLights(t.model.indoor ?? 0);
        own_bays.forEach((b, n) => h.bays?.set(n, bayAt(t, b, k), t.model.indoor ?? 0, STAR_LIGHT / Math.PI));
        if (host) h.bays?.set(own_bays.length, bayAt(host.t, host.b, k), host.t.model.indoor ?? 0, STAR_LIGHT / Math.PI);
        const pose = t.model.pose;
        const round = t.broken ? t.broken.pieces : pose?.sections.length ? sectionTurns(pose, (x) => steadyTurns(x, t.turned_s)) : [];
        for (const [n, x] of h.sections) if (round[n]) x.matrix.copy(round[n]!), (x.matrixWorldNeedsUpdate = true);
        if (t.line) {
          h.line ??= h.lineOf();
          const [a, b] = [from.set(...t.line.from), s.set(...t.line.to)];
          const long = a.distanceTo(b);
          h.line.visible = long > 0.01;
          if (h.line.visible) {
            const mid = a.clone().add(b).multiplyScalar(0.5).add(size.set(...t.model.centre_m));
            h.line.matrix.compose(mid, turn.setFromUnitVectors(size.set(0, 1, 0), b.sub(a).divideScalar(long)), size.set(LINE_M / 2, long, LINE_M / 2));
            h.line.matrixWorldNeedsUpdate = true;
          }
        } else if (h.line) h.line.visible = false;
        // Its star, near enough that the shadow picture holds the ball round it from front to back, and what is in view from side to side.
        const R = r * k;
        s.set(...t.sun).normalize();
        const { off, half } = shadowFit(h.filled, stand, per, at, R, s, camera, SHADOW_PX);
        h.star.target.position.copy(at).add(off);
        h.star.position.copy(h.star.target.position).addScaledVector(s, 2 * R);
        h.star.updateMatrixWorld();
        h.star.target.updateMatrixWorld();
        h.star.intensity = STAR_LIGHT * t.light.star;
        const c = h.star.shadow.camera;
        [c.left, c.right, c.top, c.bottom, c.near, c.far] = [-half, half, half, -half, R * 0.5, R * 3.5];
        c.updateProjectionMatrix();
        h.star.shadow.normalBias = (6 * half) / SHADOW_PX;
        h.star.shadow.bias = -5e-4 * Math.max(0.1, half / R);
        h.world.position.set(...t.down);
        h.world.updateMatrixWorld();
        const w = t.light.world;
        // By its heat the star is red and a world's own heat blue (gpu-space-heat.ts).
        const by: V3 = t.heat ? [luminance(w), 0, t.heat.world] : w;
        const top = Math.max(...by);
        h.star.color.setRGB(1, t.heat ? 0 : 1, t.heat ? 0 : 1);
        h.world.intensity = STAR_LIGHT * top;
        if (top > 0) h.world.color.setRGB(by[0] / top, by[1] / top, by[2] / top);
        // Its world as bright metal shows it: a disc as wide as it is from here, and as bright as lights the craft as it does.
        const wide = world ? Math.min(1, world.radius / Math.max(1e-30, Math.hypot(...world.rel.map((v, i) => v - t.rel[i]!)))) : 0;
        h.round.cos.value = wide > 0 ? Math.sqrt(1 - wide * wide) : 2;
        h.round.down.value.set(...t.down).normalize();
        h.round.light.value.setRGB(...(w.map((v) => (wide > 0 ? (STAR_LIGHT * v) / (Math.PI * wide * wide) : 0)) as V3));
        for (const g of h.glow) {
          g.place.value.set(...g.at);
          if (g.section !== undefined && round[g.section]) g.place.value.applyMatrix4(round[g.section]!);
          g.place.value.applyMatrix4(stand);
          g.light.position.copy(g.place.value);
          g.light.updateMatrixWorld();
          g.cd.value = !t.heat && t.lux > 0 && beatAt(g.l, t.t_s).on ? (STAR_LIGHT * lampCandela(g.l)) / t.lux : 0;
        }
        h.face?.set(t.face?.pose ?? CALM, t.face?.look);
        h.lamps.beat(t.t_s);
        h.lamps.place(camera, (key) => {
          const [c, m] = [round[pose?.turnsWith.get(key) ?? -1], pose?.moved.get(key)];
          if (!c && !m) return stand;
          lamp.copy(stand);
          if (c) lamp.multiply(c);
          return m ? lamp.multiply(m) : lamp;
        });
        const burn = t.burn ?? 0;
        h.drive.place(camera, { throttle: burn, stand, per_m: per, away_m: d / t.per_m, lux: t.lux, star: t.light.star, sun: t.sun, px_per_rad });
        h.burns.set(litMost(lit, t).map((l) => ({ lamp: l.lamp, at: new Vector3(...l.at).multiplyScalar(k), out: new Vector3(...l.out) })), per, unit);
        h.group.visible = !small;
        // Its lamps are cold lights, and give next to none of this.
        h.lamps.group.visible = !small && !t.heat;
        group.add(h.group, h.lamps.group, h.drive.group);
        if (t.broken) {
          h.cloud ??= breakupCloud(t.broken);
          h.cloud.set(t.broken, stand, camera, px_per_rad, t.light.star, t.sun as V3);
          group.add(h.cloud.group);
        }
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
