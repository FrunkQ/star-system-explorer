// The lander on the ground (landing run-through LR6): the ship that came down, standing where it touched down, in
// frame from the walk and drone views on Land, with its lamps lit at night. The surface's own GPU path draws it
// (gpu-surface.ts `setLander`); this file builds the shape and places it. The light on it is the surface's: the hull is
// lit by the same sun, sky and exposure as the ground through the `paint` hooks, so nothing here tone-maps or picks a
// display colour. The lamps are emitters whose radiance comes in the surface's own units (the star's light at the
// top of the air is 1), so the eye's adaptation shows them faint by day and bright at night.
//
// The stock shape is a generic lander: a squat body on four splayed legs with pads, a cabin and a beacon on top,
// sized from its height alone. Where the lander is the party's own ship (LR6b), the caller passes the ship's model
// (ship-mesh.ts `shipMesh`, from its design) and its style's albedos as `ship`: it stands on its tail, its drive
// down, at its own length, its lamps on its sides near the ground.
import { roomPanes, type LitRooms } from "./lit-rooms.ts";
import { createWireShapes, wireAskKey, type WireAsk, type WirePaint } from "./gpu-wire-shapes.ts";
import type { SurfaceLook } from "./materials/gpu-material.ts";
import { flashAt, hueOf, chartMaterials, movedBy, outline } from "./ground-built.ts";
import type { ShipLamp } from "./running-lights.ts";
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Group, LatheGeometry, type LineSegments, Matrix4, Mesh, Quaternion, SphereGeometry, Vector2, Vector3, DoubleSide, type Material } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { attribute, clamp, dot, exp, float, mix, positionLocal, step, fract, uniform, uv, vec3, vec4 } from "three/tsl";
import { streaming } from "./streaming.ts";
import { disposeWireEdges } from "./wire-look.ts";
import { LAMP_DISC, LAMP_SPILL, LANDER_HULL_ALBEDO } from "../../ui-contract/src/index.ts";
import type { ShipMesh, Surface } from "./ship-mesh.ts";
import type { BuiltModel, Moving } from "./ground-built.ts";
import { STOCK_LEG } from "./lander-rest.ts";
import type { RollGear } from "./roll-gear.ts";
import type { BellyShip, Cover, Livery, PosedShip } from "./belly-lander.ts";
import { materialLook } from "./materials/gpu-material.ts";
import { bareMetal, liveryPaint, standardLivery, type LiveryPaint } from "./livery.ts";
import { hexToLinear, type Library } from "./materials/library.ts";
import { CALM, type FacePose } from "./faces/face-look.ts";
import { FACE_IRIS, FACE_LID, faceSheet, type FacePlace, type FaceWear } from "./faces/face-patch.ts";
import { FACE_SHOWN, faceUniforms, sheetGeometry, type FaceUniforms } from "./faces/gpu-face.ts";

/** The smallest a ship's own lit lamp draws, its radius over its distance from the eye (a picture choice, fudge MS3-glare). */
export const LAMP_DOT = 0.0015;

/** A ship's own model for the ground: its mesh (x along the ship from the stern, metres) and each surface's albedo. */
export interface LanderShip {
  mesh: ShipMesh;
  albedo: Partial<Record<Surface, readonly [number, number, number]>>;
  /** Its parts drawn to a form of their own (ground-built.ts `formedParts`), which `mesh` then leaves out but for its size. */
  formed?: BuiltModel["formed"];
  /** It comes down belly first and stands on its feet: drawn from this in place of `mesh`, its height feet to top, its nose east. */
  belly?: BellyShip;
  /** Where its own legs stand, (y, z) in its build, when it lands on its tail on them (lander-rest.ts `tailFeet`). */
  feet?: readonly (readonly [number, number])[];
  /** Those legs' soles: how wide, and how long the leg over them, metres (LB1). */
  sole_m?: { width: number; leg: number };
  /** It falls on its belly (its own down side) and turns onto its tail to land: that side is lit by the heat of it. */
  falls_on_belly?: boolean;
  /** The wheels it folds out to land on a runway (roll-gear.ts). */
  wheels?: RollGear;
  /** Engines high up its sides that it changes over to for the last stretch (the kernel's `sets_down_on`), metres over its feet and out from its middle. */
  high_engines?: { n: number; up_m: number; out_m: number; mouth_m: number };
  /** How it is painted (livery.ts `standardLivery` with its design's `look` over it; absent: plain), and the library its materials are read from. */
  livery?: Livery;
  library?: Library;
  /** Whose hull it is: the same name wears the same panels everywhere. */
  name?: string;
  /** Its open nozzles when it stands on its tail (a belly lander names its own), in its build's frame, metres. */
  nozzles?: { exit: [number, number, number]; r_m: number }[];
  /** Its own lamps when it stands on its tail (a belly lander names its own): added to the stock ones, in its build's frame. */
  lamps?: ShipLamp[];
  /** Its windows when it stands on its tail (a belly lander has its own), lit from inside, in its build's frame. */
  rooms?: LitRooms;
}

/** Where the lander stands and how it looks, in the site's frame (the same metres as the surface's meshes). */
export interface LanderPose {
  /** East and north of the site, metres. */
  at_m: [number, number];
  /** Its pads' plane's height there, metres, on the drawn ground (lander-rest.ts `settle`; so it neither floats nor sinks). */
  ground_m: number;
  /** That plane's rise per metre east and north (its tilt on the slope; absent: level). */
  slope?: [number, number];
  /** Afloat (FL4): which way its top points, unit, site frame, in place of `slope`; `ground_m` is then its foot's height. */
  up?: readonly [number, number, number];
  /** Each stock leg's pad below the lander's own plane, metres (+ let out downhill, − pushed in; lander-rest.ts `legs_m`). */
  legs_m?: number[];
  /** Which way its front faces, degrees from north toward east. */
  heading_deg: number;
  /** Its height from pads to top, metres. */
  height_m: number;
  /** The party's ship's own model (LR6b), stood on its tail and scaled to `height_m` (its length); absent or null: the stock shape. */
  ship?: LanderShip | null;
  /** The stock shape's paint, when it came down through air: the livery every craft that does so wears. */
  dress?: { library: Library; name: string } | null;
  /** The lamps' radius, metres; absent: the stock shape's (LAMP_DISC of its height). A ship's own model keeps lamps the size its mass gives the stock shape. */
  lamp_m?: number;
  /** The light of a lit room's brightest wall behind its windows, day or night (lit-rooms.ts `ROOM_NITS`). */
  room?: readonly number[];
  /** Lamps on. */
  lights: boolean;
  /** The lamps' radiance in the surface's units (the star's top-of-air light is 1), linear RGB; absent: 0. */
  lamp?: [number, number, number];
  /** The face it wears (SF1), the same object while it is the same face; absent or null: none. */
  face?: LanderFace | null;
  /** How far it is into what it does next once it stands (belly-lander.ts `next`), 0 to 1; absent: not at all. */
  next?: number;
  /** In the air (TV12): how it flies. Absent: standing on the ground. */
  flight?: LanderFlight;
}

/** A parachute line's radius as drawn, metres: a bundle of its cords, so it still shows. */
const LINE_M = 0.025;
/** Black heat tiles' albedo, linear RGB. */
const BELLY_TILE = [0.035, 0.035, 0.04] as const;
/** A craft's face: how it is worn, and for a ship's own model where, in its build's frame (face-patch.ts `facePlaces`). */
export interface LanderFace {
  wear: FaceWear;
  places?: readonly FacePlace[];
}

/** The craft on its way down. Radiances are linear RGB in the surface's units, as the lamps' are. */
export interface LanderFlight {
  /** Which way its top points, unit, site frame (landing-film.ts `craftUp`); `ground_m` is then its base's height. */
  up: readonly [number, number, number];
  /** Its legs are out. */
  legs_out: boolean;
  /** How far its `wheels` are out, 0 to 1. Absent: folded away. */
  wheels_out?: number;
  /** It lies across the wind on its own side (a craft with a `flip`): that side is hot, not its base. */
  on_belly?: boolean;
  /** How far down a belly lander's engines have swung, and its feet with them, 0 to 1 (none: they are down only once it stands). */
  engines_down?: number;
  /** Its blades have its weight and turn. */
  blades_turn?: boolean;
  /** It has changed over to its `high_engines`: they burn, not those at its base. */
  on_high?: boolean;
  /** The open parachute's radius, metres; 0: none. */
  chute_m: number;
  /** The hot face's own glow, the glowing air round it and the engine's flame; all zeros: dark. */
  face: readonly [number, number, number];
  /** Its temperature where it is hottest, K: what the fall of heat from a belly's nose to its stern is worked from. Absent: all as hot. */
  face_k?: number;
  sheath: readonly [number, number, number];
  flame: readonly [number, number, number];
  /** How much longer the flame is than its usual length. Absent: 1. */
  flame_long?: number;
  /** The picture's second, for the flicker: a flight shown faster than it flies would make its streaks jump, not stream. */
  t_s: number;
}

/** How the surface paints: a lit surface of an albedo, an emitter of a radiance, and the diagram looks' ink. */
export interface LanderPaint {
  /** `look`: how it shines and which way it faces at the pixel, where it is more than plain paint. */
  lit(albedo: Node<"vec3">, look?: SurfaceLook): Node<"vec4">;
  /** Light it gives out itself, to add to what it sends back. */
  glow(radiance: Node<"vec3">): Node<"vec4">;
  /** The share of a thing seen straight, past the weather between: a flame hides no more of the cloud in front than that. */
  seen?(): Node<"float">;
  /** The whole of a lamp's own face. */
  lamp(radiance: Node<"vec3">): Node<"vec4">;
  ink: Node<"vec4">;
  /** The diagram's paper: what fills a thing drawn as an outline there. */
  paper: Node<"vec4">;
  /** The Wireframe looks' (gpu-wire-shapes.ts). */
  wire: WirePaint;
  /** What a clear pane sends back, its share as the opacity. */
  glass?: Node<"vec4">;
  /** A cloud of an albedo at a point of its face, hiding this share of what is behind it: light goes round it and through it. */
  cloud?(albedo: Node<"vec3">, normal: Node<"vec3">, hides: Node<"float">): Node<"vec4">;
}

export interface LanderOnGround {
  readonly group: Group;
  set(pose: LanderPose | null): void;
  /** Its face's expression from here on, where it wears one. */
  feel(pose: FacePose): void;
  /** Its engines' bells from here on: what they glow with, and how hot they are, K (0: cold). */
  bells(glow: readonly [number, number, number], k: number): void;
  /**
   * Each frame: the scene is drawn about the eye, so the lander is placed relative to it; the look picks the paint.
   * Seen from `aboard`, its own bow wave and flames are the window's to draw (gpu-window.ts), and a screen that draws
   * the ground in lines draws none of the ship round the eye.
   */
  /** `wire`: which Wireframe look, in that style. */
  place(eye: readonly [number, number, number], look: "true" | "3d" | "wireframe", t_s?: number | null, aboard?: boolean, wire?: WireAsk): void;
  /** The lamps' places in the site's frame, for tests and marks: a tail lander's five stock ones, then its own. */
  lamps(): [number, number, number][];
  /** Its base in the site's metres: the middle of the face its engines are on, and how wide. */
  base(): { at: [number, number, number]; r_m: number } | null;
  dispose(): void;
}

/** The stock shape's parts, in units of its height (pads at z 0, top at z 1). */
const BODY = { r: 0.32, z0: 0.3, z1: 0.62 };
const CABIN = { r: 0.2, z0: 0.62, z1: 0.88 };
const LEG = STOCK_LEG;
const LAMP_Z = 0.36;
// The lamps' size and their light back on the hull are the landing's numbers (ui-contract landing.ts).
const SPILL = LAMP_SPILL;
const BEACON_Z = 0.94;
/** A parachute's lines, in its radii (about its laid-out width; fudge register, FILM-craft). */
const CHUTE_LINES = 2.2;

/** The stock shape's faces: on its body, one to each side it is watched from on the way down. */
const STOCK_FACES: readonly FacePlace[] = [-1, 1].map((s): FacePlace => ({ at: [s * BODY.r, 0, 0.47], out: [s, 0, 0], up: [0, 0, 1], unit_m: 0.17 }));
/**
 * Falling base first its face is on the shield instead, in the fire, where it is watched from. In radii of the base, about
 * the shield's dome, which is round, so it is turned to stay the right way up (`showFace`).
 */
const SHIELD_FACE = { deep: 0.22, unit: 0.7 };
/** The same on a belly lander's belly: how far forward of its middle, in half its length, and its unit in half its width. */
const BELLY_FACE = { along: 0.35, unit: 0.42 };

/** What a ship's surface wears when it is painted. */
const COVER_OF: Record<Surface, Cover> = { hull: "plate", tanks: "plate", shield: "tiles", drive: "frames", spine: "frames", radiators: "frames" };

/**
 * A long belly is hottest at its nose. Along a plate behind a blunt nose a smooth flow heats as one over the root of the
 * way it has come, and a face glowing that heat away is as hot as its fourth root: an eighth root in all. The nose's own
 * share of the length is a picture choice (fudge register, FILM-craft).
 */
export const BELLY_NOSE = 0.2;
/** Wien's law: light of a wavelength (nm) from a glowing face goes as exp(-this / (wavelength × temperature)). */
const WIEN_NM_K = 1.4388e7;
/** Red, green and blue as the eye's three primaries stand, nm. */
const SEEN_NM = [610, 550, 465] as const;
const fallsAt = (k: number) => SEEN_NM.map((nm) => (k > 0 ? WIEN_NM_K / (nm * k) : 0)) as [number, number, number];
/** How hot a belly is some way back from its nose (a share of its length), as a share of the nose's. */
export const bellyShare = (back: number): number => (1 + back / BELLY_NOSE) ** (-1 / 8);
/** The mean of a belly's glow over its length, as a share of its nose's, for the meter. */
export function bellyMean(face_k: number): number {
  if (!(face_k > 0)) return 1;
  let s = 0;
  for (let i = 0; i < 16; i++) s += Math.exp((WIEN_NM_K / (SEEN_NM[1] * face_k)) * (1 - (1 + (i + 0.5) / 16 / BELLY_NOSE) ** (1 / 8)));
  return s / 16;
}

const NONE: readonly [number, number, number] = [0, 0, 0];

export function createLander(paint: LanderPaint): LanderOnGround {
  const group = new Group();
  group.visible = false;
  // Painted hull (a light thermal finish), darker legs and pads; albedos, not display colours.
  const uLamp = uniform(new Vector3(0, 0, 0));
  const uSpill = uniform(new Vector3(0, 0, 0));
  const finish = (alb: Node<"vec3">, look?: SurfaceLook) => paint.lit(alb, look).add(paint.glow(alb.mul(uSpill).div(Math.PI)).mul(vec4(1, 1, 1, 0)));
  const hullTrue = new MeshBasicNodeMaterial();
  hullTrue.colorNode = finish(vec3(LANDER_HULL_ALBEDO, LANDER_HULL_ALBEDO * 0.97, LANDER_HULL_ALBEDO * 0.9));
  const legTrue = new MeshBasicNodeMaterial();
  legTrue.colorNode = finish(vec3(0.28, 0.27, 0.26));
  const lampMat = new MeshBasicNodeMaterial();
  lampMat.colorNode = paint.lamp(uLamp);
  const inkMat = new MeshBasicNodeMaterial({ wireframe: false });
  inkMat.colorNode = paint.ink;
  const inkWire = new MeshBasicNodeMaterial({ wireframe: true });
  inkWire.colorNode = paint.ink;
  const { paper, inkLine } = chartMaterials(paint);

  const geoms: BufferGeometry[] = [];
  const parts: { mesh: Mesh; lit: Material; lamp?: boolean; dressed?: Material; line?: LineSegments }[] = [];
  const stock = new Group();
  const add = (g: BufferGeometry, lit: Material, at: [number, number, number], rot?: [number, number, number], lamp = false) => {
    geoms.push(g);
    const m = new Mesh(g, lit);
    m.position.set(...at);
    if (rot) m.rotation.set(...rot);
    m.frustumCulled = false;
    stock.add(m);
    parts.push({ mesh: m, lit, lamp });
  };
  // Cylinders stand along y in three.js; turned to stand along z (up in the site's frame).
  const up: [number, number, number] = [Math.PI / 2, 0, 0];
  add(new CylinderGeometry(BODY.r, BODY.r * 1.08, BODY.z1 - BODY.z0, 16), hullTrue, [0, 0, (BODY.z0 + BODY.z1) / 2], up);
  add(new CylinderGeometry(CABIN.r * 0.7, CABIN.r, CABIN.z1 - CABIN.z0, 12), hullTrue, [0, 0, (CABIN.z0 + CABIN.z1) / 2], up);
  add(new BoxGeometry(0.16, 0.05, 0.12), legTrue, [0, CABIN.r * 0.85, (CABIN.z0 + CABIN.z1) / 2]);
  const lampPlaces: [number, number, number][] = [];
  // Each leg and its pad, to let the leg out or in so its pad meets the ground (lander-rest.ts).
  const legs: { leg: Mesh; pad: Mesh; top: Vector3; foot: Vector3; len: number }[] = [];
  const setLegs = (give: readonly number[] | undefined, s: number) => {
    legs.forEach((l, i) => {
      const d = (give?.[i] ?? 0) / s;
      const foot = l.foot.clone().setZ(l.foot.z - d);
      const v = foot.clone().sub(l.top);
      const len = v.length();
      l.leg.position.copy(l.top).add(foot).multiplyScalar(0.5);
      l.leg.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), v.normalize());
      l.leg.scale.set(1, len / l.len, 1);
      l.pad.position.set(foot.x, foot.y, LEG.pad * 0.15 - d);
    });
  };
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    // A leg from the body's rim down and out to its pad.
    const top = new Vector3(c * BODY.r * 0.9, s * BODY.r * 0.9, BODY.z0 + 0.05);
    const foot = new Vector3(c * LEG.foot, s * LEG.foot, LEG.pad * 0.3);
    const mid = top.clone().add(foot).multiplyScalar(0.5);
    const len = top.distanceTo(foot);
    const leg = new CylinderGeometry(LEG.r, LEG.r, len, 6);
    const dir = foot.clone().sub(top).normalize();
    const m = new Mesh(leg, legTrue);
    m.position.copy(mid);
    m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir);
    m.frustumCulled = false;
    geoms.push(leg);
    stock.add(m);
    parts.push({ mesh: m, lit: legTrue });
    add(new CylinderGeometry(LEG.pad, LEG.pad, LEG.pad * 0.3, 10), legTrue, [foot.x, foot.y, LEG.pad * 0.15], up);
    legs.push({ leg: m, pad: parts[parts.length - 1]!.mesh, top, foot, len });
    // A floodlamp on the body between each pair of legs, looking down and out.
    const b = a + Math.PI / 4;
    const lp: [number, number, number] = [Math.cos(b) * BODY.r * 1.09, Math.sin(b) * BODY.r * 1.09, LAMP_Z];
    lampPlaces.push(lp);
    add(new SphereGeometry(LAMP_DISC, 24, 16), lampMat, lp, undefined, true);
  }
  lampPlaces.push([0, 0, BEACON_Z]);
  add(new SphereGeometry(LAMP_DISC, 24, 16), lampMat, [0, 0, BEACON_Z], undefined, true);
  group.add(stock);

  // In flight (TV12): the face it falls on, the glowing air streaming off it, the engine's flame and the parachute. All
  // in units of the base's radius, but for the parachute, which has its own size.
  const flight = new Group();
  const canopy = new Group();
  const flames = new Group();
  group.add(flight, canopy, flames);
  const uFace = uniform(new Vector3(0, 0, 0));
  /** 1 while it falls on its own side: the skin that faces the wind glows, in place of its base. */
  const uBelly = uniform(0);
  /** How fast each colour of its glow falls as the skin cools, and where a belly lander's nose is along it and how long it is. */
  const uFalls = uniform(new Vector3(0, 0, 0));
  /** Its engines' bells: their mean's glow, and how fast each colour of it goes with the heat of the wall. */
  const uBell = uniform(new Vector3(0, 0, 0));
  const uBellFalls = uniform(new Vector3(0, 0, 0));
  const uNose = uniform(1);
  const uLong = uniform(1);
  const sternward = (along: Node<"float">) => exp(uFalls.mul(float(1).sub(uNose.sub(along).max(0).div(uLong.mul(BELLY_NOSE)).add(1).pow(1 / 8)))) as Node<"vec3">;
  const uSheath = uniform(new Vector3(0, 0, 0));
  const uFlame = uniform(new Vector3(0, 0, 0));
  const uFlicker = uniform(0);
  const faceMat = new MeshBasicNodeMaterial({ side: DoubleSide });
  /** The base's radius, metres: its tiles keep their size on any craft. */
  const uBase_m = uniform(1);
  const faceWears = (l: LiveryPaint | null) => {
    const bare = vec3(0.12, 0.1, 0.09);
    const on = positionLocal.xy.mul(uBase_m);
    faceMat.colorNode = finish(l ? l.tiles(bare, on) : bare).add(paint.glow(l ? uFace.mul(l.hot(on)) : uFace).mul(vec4(1, 1, 1, 0)));
    faceMat.needsUpdate = true;
  };
  faceWears(null);
  const sheathMat = streaming(uSheath, 3.2, 0.5, uFlicker, paint.glow, true);
  const flameMat = streaming(uFlame, 2.2, 0.25, uFlicker, paint.glow);
  const lathe = (n: number, at: (t: number) => [number, number]) => new LatheGeometry(Array.from({ length: n + 1 }, (_, i) => new Vector2(...at(i / n))), 96);
  const face = new Mesh(new SphereGeometry(1, 24, 10).scale(1, 1, 0.22), faceMat);
  // The bow wave stands a seventh of a nose radius off and wraps back past the hull (ship-abilities.ts `passGlow`).
  const sheath = new Mesh(lathe(40, (t) => [Math.sqrt(Math.min(1, 3 * t)) * 1.3 + 0.5 * t, -0.42 + 11 * t * t]).rotateX(Math.PI / 2), sheathMat);
  const flame = new Mesh(lathe(14, (t) => [0.3 + 0.35 * Math.sqrt(t) - 0.2 * t, -0.1 - 4.5 * t]).rotateX(Math.PI / 2), flameMat);
  for (const m of [sheath, flame]) (m.renderOrder = 1040), (m.userData["glows"] = true);
  flight.add(face, sheath);
  flames.add(flame);
  /** One more flame for each more nozzle, all of one shape. */
  const jetFlames = [flame];
  const flameTo = (jets: readonly { at: readonly [number, number, number]; r: number }[], long = 1) => {
    while (jetFlames.length < jets.length) {
      const m = new Mesh(flame.geometry, flame.material);
      (m.renderOrder = flame.renderOrder), (m.userData["glows"] = true), (m.frustumCulled = false);
      flames.add(m);
      jetFlames.push(m);
      flown.push({ mesh: m, lit: flameMat, glows: true });
    }
    jetFlames.forEach((m, i) => {
      const j = jets[i];
      m.visible = !!j;
      if (j) m.position.set(...j.at), m.scale.set(j.r, j.r, j.r * long);
    });
  };
  // The parachute: a dome of gores, its lines down to the craft's top.
  const clothMat = new MeshBasicNodeMaterial({ side: DoubleSide });
  clothMat.colorNode = finish(mix(vec3(0.75, 0.75, 0.72), vec3(0.7, 0.16, 0.04), step(float(0.5), fract(uv().x.mul(8)))));
  const cloth = new Mesh(new SphereGeometry(1, 32, 8, 0, 2 * Math.PI, 0.12, Math.PI / 2 - 0.12).scale(1, 0.75, 1).rotateX(Math.PI / 2).translate(0, 0, CHUTE_LINES), clothMat);
  canopy.add(cloth);
  const lines: Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rim = new Vector3(Math.cos(a), Math.sin(a), CHUTE_LINES);
    const line = new Mesh(new CylinderGeometry(0.004, 0.004, rim.length(), 4), legTrue);
    line.position.copy(rim).multiplyScalar(0.5);
    line.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), rim.clone().normalize());
    canopy.add(line);
    lines.push(line);
  }
  const flown = [face, sheath, flame, ...(canopy.children as Mesh[])].map((mesh) => ({ mesh, lit: mesh.material as Material, glows: mesh === sheath || mesh === flame }));
  for (const f of flown) (f.mesh.frustumCulled = false), geoms.push(f.mesh.geometry);
  /** The base's radius and height, and the top's, in units of the craft's height. */
  type Base = { r: number; z: number; long?: number; jets?: { at: [number, number, number]; r: number }[]; high?: { at: [number, number, number]; r: number }[] };
  let base: Base = { r: BODY.r * 1.08, z: BODY.z0 };

  // The ship's own model, when set: built once per ship, its parts painted like the stock shape's.
  const own = new Group();
  group.add(own);
  let ownParts: { mesh: Mesh; lit: Material; lamp?: number; small?: boolean; line?: LineSegments }[] = [];
  let ownLamps: { at: [number, number, number]; l?: ShipLamp }[] = [];
  /** The materials of its coloured and flashing lamps, one for each way of burning. */
  const burns = new Map<string, { mat: MeshBasicNodeMaterial; on: { value: number }; l: ShipLamp }>();
  const burnOf = (l: ShipLamp | undefined) => {
    if (!l || (!l.flash_s && !l.colour_nm)) return lampMat;
    const id = `${l.flash_s ?? 0}|${l.lit ?? ""}|${l.colour_nm ?? ""}`;
    let b = burns.get(id);
    if (!b) {
      const on = uniform(1);
      const mat = new MeshBasicNodeMaterial();
      mat.colorNode = paint.lamp(uLamp.mul(vec3(...hueOf(l))).mul(on) as Node<"vec3">);
      burns.set(id, (b = { mat, on, l }));
    }
    return b.mat;
  };
  /** A lit lamp's radius in the lander's own units, 0 while they are out. */
  let lampR = 0;
  let ownOf: LanderShip | null = null;
  let ownBase: Base = base;
  let ownPaint: LiveryPaint | null = null;
  const panesLit = roomPanes(paint);
  let ownRooms: Mesh | null = null;
  /** Its windows, their places and the ways they face taken from the build's frame into the lander's own. */
  const roomsOn = (r: LitRooms | undefined, at: (x: number, y: number, z: number) => [number, number, number], way: (x: number, y: number, z: number) => [number, number, number]) => {
    if (!r) return;
    const turned = (a: Float32Array, n: number, by: typeof at) => {
      const out = a.slice();
      for (let i = 0; i < a.length; i += n) out.set(by(a[i]!, a[i + 1]!, a[i + 2]!), i);
      return out;
    };
    ownRooms = panesLit.mesh({ ...r, tangents: turned(r.tangents, 4, way) }, turned(r.positions, 3, at), turned(r.normals, 3, way));
    own.add(ownRooms);
  };
  /** A belly lander's two models: engines astern in the air, down for the ground. */
  let ownStates: { entry: Group; landed: Group; stand(k: number, give?: readonly number[], next?: number): void } | null = null;
  /** Its folding wheels' legs, each turning about its hinge. */
  let wheelLegs: Group[] = [];
  /** Its rotors, each about its own shaft. */
  let turning: { mesh: Mesh; moves: Moving; at: Vector3; about: Vector3 }[] = [];
  const dropOwn = () => {
    for (const p of ownParts) {
      disposeWireEdges(p.mesh.geometry);
      p.mesh.geometry.dispose();
      if (!p.lamp) p.lit.dispose();
      p.mesh.removeFromParent();
    }
    ownRooms?.geometry.dispose();
    ownRooms = null;
    own.clear();
    ownPaint?.dispose();
    ownPaint = null;
    ownParts = [];
    wheelLegs = [];
    turning = [];
    ownLamps = [];
    ownStates = null;
  };
  const lampsOn = () => {
    for (const lp of ownLamps) {
      const g = new SphereGeometry(1, 24, 16);
      const lit = burnOf(lp.l);
      const m = new Mesh(g, lit);
      m.position.set(...lp.at);
      m.frustumCulled = false;
      own.add(m);
      // A small lamp is a smaller disc than a floodlight.
      ownParts.push({ mesh: m, lit, lamp: lp.l ? Math.min(1, Math.max(0.35, Math.sqrt(lp.l.flux_lm / 20000))) : 1, small: !!lp.l });
    }
  };
  // The stock shape's own livery: its body and cabin measured in metres at its height, so its plates are as big as any ship's.
  const bodies = parts.slice(0, 2);
  let stockPaint: LiveryPaint | null = null;
  let stockOf: { library: Library; name: string; height_m: number } | null = null;
  /** What the hot face's own tiles are read from. */
  let faceWorn: LiveryPaint | null = null;
  const dressStock = (d: LanderPose["dress"], height_m: number) => {
    if (d?.library === stockOf?.library && d?.name === stockOf?.name && (!d || height_m === stockOf?.height_m)) return;
    for (const b of bodies) b.dressed?.dispose(), delete b.dressed;
    stockPaint?.dispose();
    stockPaint = null;
    stockOf = d ? { ...d, height_m } : null;
    look = "";
    if (!d) return;
    const plate = { positions: [] as number[], normals: [] as number[], indices: [] as number[], albedo: LANDER_HULL_ALBEDO };
    for (const { mesh } of bodies) {
      const { position, normal, uv: round } = mesh.geometry.attributes as Record<string, BufferAttribute>;
      const [first, n] = [plate.positions.length / 3, position!.count];
      const { radiusBottom, height } = (mesh.geometry as CylinderGeometry).parameters;
      const coord = new Float32Array(2 * n);
      for (let i = 0; i < n; i++) {
        // The cylinder stands along its own y: up the craft is the livery's x, as on a ship on its tail.
        plate.positions.push((mesh.position.z + position!.getY(i)) * height_m, position!.getX(i) * height_m, -position!.getZ(i) * height_m);
        plate.normals.push(normal!.getY(i), normal!.getX(i), -normal!.getZ(i));
        coord.set([round!.getY(i) * height * height_m, round!.getX(i) * 2 * Math.PI * radiusBottom * height_m], 2 * i);
      }
      for (const i of mesh.geometry.index!.array) plate.indices.push(first + i);
      const own = (a: number[]) => new BufferAttribute(new Float32Array(a.slice(3 * first)), 3);
      mesh.geometry.setAttribute("coord", new BufferAttribute(coord, 2));
      mesh.geometry.setAttribute("place", own(plate.positions));
      mesh.geometry.setAttribute("facing", own(plate.normals));
      mesh.geometry.setAttribute("tint", new BufferAttribute(new Float32Array(3 * n).map((_, i) => LANDER_HULL_ALBEDO * [1, 0.97, 0.9][i % 3]!), 3));
    }
    stockPaint = liveryPaint(d.library, standardLivery(d.name, plate, "tail"), BODY.z0 * height_m, { stance: "tail", name: d.name });
    const lit = new MeshBasicNodeMaterial();
    lit.colorNode = finish(stockPaint.albedo("plate"));
    for (const b of bodies) b.dressed = lit;
  };
  const buildBelly = (sh: LanderShip, b: BellyShip) => {
    // Its own frame is the ground's (nose east, up up): only moved to its middle and its soles, in units of its height.
    const [lo, hi] = b.landed.bounds;
    const H = hi[2] - lo[2];
    const mid = b.feet.reduce((a, f) => a + f[0] / b.feet.length, 0);
    const own01 = (p: readonly number[]): [number, number, number] => [(p[0]! - mid) / H, p[1]! / H, (p[2]! - lo[2]) / H];
    ownPaint = liveryPaint(sh.library, sh.livery ?? {}, b.hull[0][2], { name: sh.name ?? "" });
    const painted = (cover: Cover) => {
      const lit = new MeshBasicNodeMaterial({ side: DoubleSide });
      const seen = finish(ownPaint!.albedo(cover));
      lit.colorNode = cover === "tiles" ? seen.add(paint.glow(uFace.mul(sternward(positionLocal.x)).mul(ownPaint!.hot())).mul(vec4(1, 1, 1, 0))) : seen;
      return lit;
    };
    // Bare frames are one flat colour and glass its own: given to the points, one material draws both, a shader fewer to wait for.
    const plain = painted("glass");
    // Bells are bare too: each part of the wall glows at its own heat.
    const wall = attribute<"float">("bell", "float");
    plain.colorNode = (plain.colorNode as Node<"vec4">).add(paint.glow(uBell.mul(exp(uBellFalls.mul(float(1).sub(float(1).div(wall.max(0.05)))))).mul(step(float(0.05), wall)) as Node<"vec3">).mul(vec4(1, 1, 1, 0)));
    const lits = { plate: painted("plate"), tiles: painted("tiles"), frames: plain, glass: plain };
    const frames = sh.livery?.frames ? hexToLinear(sh.livery.frames) : null;
    const mesh = (s: PosedShip) => {
      const pos = new Float32Array(s.positions.length);
      for (let i = 0; i < pos.length; i += 3) pos.set(own01(s.positions.subarray(i, i + 3) as unknown as number[]), i);
      const tint = frames ? s.colours.slice() : s.colours;
      if (frames) for (const i of s.faces.frames) tint.set(frames, 3 * i);
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(pos, 3));
      g.setAttribute("normal", new BufferAttribute(s.normals, 3));
      g.setAttribute("facing", new BufferAttribute(s.normals, 3));
      g.setAttribute("tint", new BufferAttribute(tint, 3));
      g.setAttribute("coord", new BufferAttribute(s.coords, 2));
      g.setAttribute("place", new BufferAttribute(s.places, 3));
      g.setAttribute("bell", new BufferAttribute(s.bells, 1));
      const hull = new Group();
      for (const cover of ["plate", "tiles", "frames", "glass"] as const) {
        // A cover it has none of (an open lander's tiles) would still cost the first picture a shader.
        if (!s.faces[cover].length) continue;
        const part = new BufferGeometry();
        for (const [k, a] of Object.entries(g.attributes)) part.setAttribute(k, a);
        part.setIndex(new BufferAttribute(s.faces[cover], 1));
        const m = new Mesh(part, lits[cover]);
        m.frustumCulled = false;
        hull.add(m);
        ownParts.push({ mesh: m, lit: lits[cover] });
      }
      own.add(hull);
      return hull;
    };
    const landed = mesh(b.landed);
    const down = (landed.children[0] as Mesh).geometry.attributes as Record<string, BufferAttribute>;
    const [homeAt, homeN] = [down["position"]!.array.slice(), b.landed.normals.slice()];
    // The model's units and middle, and back: its parts turn in the build's own metres.
    const units = new Matrix4().makeScale(1 / H, 1 / H, 1 / H).multiply(new Matrix4().makeTranslation(-mid, 0, -lo[2]));
    const metres = units.clone().invert();
    const v = new Vector3();
    let stood = "1";
    /** Its engines and feet part of the way down: those parts' own points are moved, on the model that has them down. */
    const stand = (k: number, give?: readonly number[], next = 0) => {
      const as = `${next ? `${next}+` : ""}${k}|${give?.map((d) => Math.round(d * 1000)) ?? ""}`.replace(/\|$/, "");
      if (as === stood) return;
      stood = as;
      const now = new Map(b.next && next > 0 ? b.next.onTheWay(next) : b.onTheWay(k));
      // Each leg reaches down, or draws up, to the ground under its own foot.
      b.legs?.keys.forEach((key, i) => now.set(key, new Matrix4().makeTranslation(0, 0, -(give?.[i] ?? 0)).multiply((next > 0 ? undefined : now.get(key)) ?? new Matrix4())));
      for (const { key, from, to } of b.landed.moves) {
        const m = now.get(key);
        if (!m) continue;
        const here = units.clone().multiply(m).multiply(metres);
        for (let i = 3 * from; i < 3 * to; i += 3) {
          v.fromArray(homeAt, i).applyMatrix4(here).toArray(down["position"]!.array, i);
          v.fromArray(homeN, i).transformDirection(m).toArray(b.landed.normals, i);
        }
      }
      for (const a of ["position", "normal", "facing"]) down[a]!.needsUpdate = true;
    };
    ownStates = { entry: mesh(b.entry), landed, stand };
    const [hlo, hhi] = [own01(b.hull[0]), own01(b.hull[1])];
    (uNose.value = hhi[0]), (uLong.value = hhi[0] - hlo[0]);
    ownBase = { r: (hhi[1] - hlo[1]) / 2, long: (hhi[0] - hlo[0]) / 2, z: hlo[2], jets: b.jets.map((j) => ({ at: own01(j.at), r: j.r_m / H })) };
    ownLamps = b.lamps.map((l) => ({ at: own01(l.at), l }));
    roomsOn(b.rooms, (x, y, z) => own01([x, y, z]), (x, y, z) => [x, y, z]);
    lampsOn();
  };
  const buildOwn = (sh: LanderShip) => {
    if (sh.belly) return buildBelly(sh, sh.belly);
    const [lo, hi] = sh.mesh.bounds;
    const len = hi[0] - lo[0];
    if (!(len > 0)) return;
    if (sh.library && sh.livery) ownPaint = liveryPaint(sh.library, sh.livery, sh.mesh.hull_bounds[0][0], { stance: "tail", name: sh.name ?? "" });
    // Ship x (stern to bow) becomes up; its y and z the ground's east and north: a turn of the axes, so faces keep their winding.
    for (const [surface, b] of Object.entries(sh.mesh.surfaces) as [Surface, NonNullable<ShipMesh["surfaces"][Surface]>][]) {
      const n = b.positions.length / 3;
      const pos = new Float32Array(n * 3);
      const nor = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        pos[3 * i] = b.positions[3 * i + 1]! / len;
        pos[3 * i + 1] = b.positions[3 * i + 2]! / len;
        pos[3 * i + 2] = (b.positions[3 * i]! - lo[0]) / len;
        nor[3 * i] = b.normals[3 * i + 1]!;
        nor[3 * i + 1] = b.normals[3 * i + 2]!;
        nor[3 * i + 2] = b.normals[3 * i]!;
      }
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(pos, 3));
      g.setAttribute("normal", new BufferAttribute(nor, 3));
      g.setIndex(new BufferAttribute(b.indices, 1));
      const bare = COVER_OF[surface] === "plate" ? bareMetal(sh.library, sh.livery) : null;
      const a = (bare && sh.library?.resolve(bare).colour) || sh.albedo[surface] || [LANDER_HULL_ALBEDO, LANDER_HULL_ALBEDO, LANDER_HULL_ALBEDO];
      const lit = new MeshBasicNodeMaterial({ side: DoubleSide });
      if (ownPaint) {
        g.setAttribute("coord", new BufferAttribute(b.uvs, 2));
        g.setAttribute("place", new BufferAttribute(b.positions, 3));
        g.setAttribute("facing", new BufferAttribute(b.normals, 3));
        g.setAttribute("tint", new BufferAttribute(new Float32Array(3 * n).map((_, i) => a[i % 3]!), 3));
        const metal = ownPaint.metal(COVER_OF[surface]);
        lit.colorNode = metal ? finish(metal.colour, metal) : finish(ownPaint.albedo(COVER_OF[surface]));
      } else lit.colorNode = finish(vec3(a[0], a[1], a[2]));
      // Its south side is its belly (its own down). It wears the dark tiles, and they glow where they face the wind square
      // on: heating falls off round the side, and what the eye sees of a glow falls about as its fourth power.
      if (sh.falls_on_belly) {
        const down = attribute<"vec3">("normal", "vec3").y.negate();
        const tiled = ownPaint ? (ownPaint.tiles(vec3(...BELLY_TILE), attribute<"vec2">("coord", "vec2")) as Node<"vec3">) : vec3(...BELLY_TILE);
        const seams = ownPaint ? (ownPaint.hot() as Node<"float">) : float(1);
        lit.colorNode = mix(lit.colorNode as Node<"vec4">, finish(tiled), step(float(0), down)).add(paint.glow(uFace.mul(uBelly).mul(sternward(positionLocal.z)).mul(seams).mul(clamp(down, 0, 1).pow(4))).mul(vec4(1, 1, 1, 0)));
      }
      const m = new Mesh(g, lit);
      m.frustumCulled = false;
      own.add(m);
      ownParts.push({ mesh: m, lit });
    }
    for (const f of sh.formed ?? []) {
      const n = f.positions.length / 3;
      const turned = (v: Float32Array, at: (x: number, y: number, z: number) => [number, number, number]) => {
        const o = new Float32Array(3 * n);
        for (let i = 0; i < n; i++) o.set(at(v[3 * i]!, v[3 * i + 1]!, v[3 * i + 2]!), 3 * i);
        return new BufferAttribute(o, 3);
      };
      const g = new BufferGeometry();
      g.setAttribute("position", turned(f.positions, (x, y, z) => [y / len, z / len, (x - lo[0]) / len]));
      g.setAttribute("normal", turned(f.normals, (x, y, z) => [y, z, x]));
      g.setAttribute("albedo", new BufferAttribute(f.colours, 3));
      g.setAttribute("uv", new BufferAttribute(f.uvs, 2));
      const lit = new MeshBasicNodeMaterial({ side: DoubleSide });
      const authored = attribute<"vec3">("albedo", "vec3");
      const dressed = f.material && sh.library?.material(f.material) ? materialLook(sh.library, f.material, authored, attribute<"vec2">("uv", "vec2")) : null;
      lit.colorNode = dressed ? finish(dressed.colour, dressed) : finish(authored);
      if (sh.falls_on_belly) lit.colorNode = (lit.colorNode as Node<"vec4">).add(paint.glow(uFace.mul(uBelly).mul(sternward(positionLocal.z)).mul(clamp(attribute<"vec3">("normal", "vec3").y.negate(), 0, 1).pow(4))).mul(vec4(1, 1, 1, 0)));
      const m = new Mesh(g, lit);
      m.frustumCulled = false;
      own.add(m);
      ownParts.push({ mesh: m, lit });
      if (f.moves) turning.push({ mesh: m, moves: f.moves, at: new Vector3(f.moves.at[1] / len, f.moves.at[2] / len, (f.moves.at[0] - lo[0]) / len), about: new Vector3(f.moves.about[1], f.moves.about[2], f.moves.about[0]).normalize() });
    }
    const strut = new MeshBasicNodeMaterial();
    strut.colorNode = legTrue.colorNode;
    for (const l of sh.wheels?.legs ?? []) {
      const g = sh.wheels!;
      const swing = new Group();
      swing.position.set(l.hinge[1] / len, l.hinge[2] / len, (l.hinge[0] - lo[0]) / len);
      const put = (geo: BufferGeometry, x: number, y: number) => {
        const m = new Mesh(geo, strut);
        m.position.set(x, y, 0);
        m.frustumCulled = false;
        swing.add(m);
        ownParts.push({ mesh: m, lit: strut });
        return m;
      };
      const [leg, r] = [g.leg_m / len, g.tyre_m / len];
      put(new CylinderGeometry(r / 3, r / 3, leg - r, 10), 0, -(leg - r) / 2);
      for (let i = 0; i < l.tyres; i++) put(new CylinderGeometry(r, r, 0.7 * r, 20), (i - (l.tyres - 1) / 2) * 1.3 * r, r - leg).rotation.z = Math.PI / 2;
      own.add(swing);
      wheelLegs.push(swing);
    }
    // Lamps on the hull's sides a little above the drive, looking out, and a beacon on the bow.
    const [hlo, hhi] = sh.mesh.hull_bounds;
    const r = Math.max(hhi[1] - hlo[1], hhi[2] - hlo[2]) / 2 / len;
    const ring = sh.high_engines;
    const high = ring && Array.from({ length: ring.n }, (_, i): { at: [number, number, number]; r: number } => {
      const a = (2 * Math.PI * (i + 0.5)) / ring.n;
      return { at: [(Math.cos(a) * ring.out_m) / len, (Math.sin(a) * ring.out_m) / len, ring.up_m / len], r: ring.mouth_m / len };
    });
    (uNose.value = (hhi[0] - lo[0]) / len), (uLong.value = (hhi[0] - hlo[0]) / len);
    ownBase = { r, z: (hlo[0] - lo[0]) / len, ...(high ? { high } : {}) };
    const z = Math.min(0.5, (hlo[0] - lo[0]) / len + 0.06);
    for (let i = 0; i < 4; i++) {
      const b = Math.PI / 2 + (i * Math.PI) / 2;
      ownLamps.push({ at: [Math.cos(b) * r * 1.05, Math.sin(b) * r * 1.05, z] });
    }
    ownLamps.push({ at: [0, 0, (hhi[0] - lo[0]) / len] });
    for (const l of sh.lamps ?? []) ownLamps.push({ at: [l.at[1] / len, l.at[2] / len, (l.at[0] - lo[0]) / len], l });
    roomsOn(sh.rooms, (x, y, z) => [y / len, z / len, (x - lo[0]) / len], (x, y, z) => [y, z, x]);
    lampsOn();
  };

  // The face (SF1): the sheets laid over whichever craft this is, in its own frame, lit as its hull is.
  let faceOf: LanderFace | null = null;
  let faceNumbers: FaceUniforms | null = null;
  let sheets: Mesh[] = [];
  let shieldSheet: Mesh | null = null;
  const dropFace = () => {
    for (const m of sheets) m.geometry.dispose(), (m.material as Material).dispose(), m.removeFromParent();
    sheets = [];
    shieldSheet = null;
    faceNumbers = null;
  };
  /** The hull's triangles in the lander's own frame: a belly lander's as it flies, since its hull is the same down. */
  const hullHere = (): ArrayLike<number>[] => {
    const meshes = ownStates ? (ownStates.entry.children as Mesh[]) : ownParts.length ? ownParts.filter((q) => q.lamp === undefined).map((q) => q.mesh) : bodies.map((b) => b.mesh);
    return meshes.map((m) => trianglesOf(m));
  };
  const trianglesOf = (m: Mesh, by?: Matrix4): Float32Array => {
    m.updateMatrix();
    const matrix = by ?? m.matrix;
    const { position } = m.geometry.attributes as Record<string, BufferAttribute>;
    const at = m.geometry.index;
    const [n, v] = [at?.count ?? position!.count, new Vector3()];
    const out = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) v.fromBufferAttribute(position!, at ? at.getX(i) : i).applyMatrix4(matrix).toArray(out, 3 * i);
    return out;
  };
  /** A face's place in the build's frame, in the lander's own. */
  const placeHere = (p: FacePlace): FacePlace => {
    const sh = ownOf!;
    if (sh.belly) {
      const [lo, hi] = sh.belly.landed.bounds;
      const H = hi[2] - lo[2];
      const mid = sh.belly.feet.reduce((a, f) => a + f[0] / sh.belly!.feet.length, 0);
      return { ...p, at: [(p.at[0] - mid) / H, p.at[1] / H, (p.at[2] - lo[2]) / H], unit_m: p.unit_m / H };
    }
    const [lo, hi] = sh.mesh.bounds;
    const len = hi[0] - lo[0];
    const turned = (v: readonly number[]): [number, number, number] => [v[1]!, v[2]!, v[0]!];
    return { at: [p.at[1] / len, p.at[2] / len, (p.at[0] - lo[0]) / len], out: turned(p.out), up: turned(p.up), unit_m: p.unit_m / len };
  };
  const wearFace = (f: LanderFace) => {
    const w = f.wear;
    const u = faceUniforms(w.style ?? "cartoon", { iris: w.iris ?? FACE_IRIS, lid: w.lid ?? FACE_LID });
    faceNumbers = u;
    u.set(CALM);
    const places = ownParts.length ? (f.places ?? []).map(placeHere) : STOCK_FACES;
    const hull = hullHere();
    const lay = (p: FacePlace, on_: readonly ArrayLike<number>[], shown: number): Mesh | null => {
      const sheet = faceSheet(p, on_);
      if (!sheet) return null;
      const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const on = u.paint(sheet);
      mat.colorNode = vec4(finish(on.colour).xyz.add(on.colour.mul(shown)), on.cover);
      const m = new Mesh(sheetGeometry(sheet), mat);
      m.frustumCulled = false;
      // Paint casts no shadow of its own.
      m.userData["glows"] = true;
      group.add(m);
      sheets.push(m);
      return m;
    };
    for (const p of places) lay(p, hull, FACE_SHOWN.hull);
    const { r, z } = base;
    // A belly lander falls on the whole of its belly: its face is on the fore half of that, its brow to the nose.
    if (ownStates) {
      shieldSheet = lay({ at: [BELLY_FACE.along * base.long!, 0, z], out: [0, 0, -1], up: [1, 0, 0], unit_m: BELLY_FACE.unit * r }, hull, FACE_SHOWN.shield);
      if (shieldSheet) shieldSheet.renderOrder = sheath.renderOrder + 1;
      return;
    }
    const dome = trianglesOf(face, new Matrix4().compose(new Vector3(0, 0, z), new Quaternion(), new Vector3(r, r, r)));
    shieldSheet = lay({ at: [0, 0, z - SHIELD_FACE.deep * r], out: [0, 0, -1], up: [0, 1, 0], unit_m: SHIELD_FACE.unit * r }, [dome], FACE_SHOWN.shield);
    // Over the glowing air, which would wash it out.
    if (shieldSheet) shieldSheet.renderOrder = sheath.renderOrder + 1;
  };

  let pose: LanderPose | null = null;
  let flaming = false;
  let look = "";
  /** The glowing air, turned from under a craft's base to under its belly: its long way up the craft, its way out south. */
  const ACROSS = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(0, 0, 1), new Vector3(1, 0, 0), new Vector3(0, 1, 0)));
  const tilt = new Quaternion();
  /** The lander's own frame in the site's metres (for its lamps' places). */
  const frame = new Matrix4();
  const wires = createWireShapes(paint.wire);
  const paintFor = (l: string, wire: WireAsk) => {
    const wear = (mesh: Mesh, other: Material, glows = false) => (l === "wireframe" ? wires.show(mesh, wire, glows) : wires.leave(mesh, other));
    for (const p of [...parts, ...ownParts]) {
      if (!p.lamp) outline(p, inkLine, l === "3d");
      wear(p.mesh, l !== "true" ? (p.lamp ? inkMat : paper) : (("dressed" in p ? p.dressed : undefined) ?? p.lit));
    }
    if (ownRooms) ownRooms.visible = l === "true";
    for (const p of flown) wear(p.mesh, l === "true" ? p.lit : p.glows ? inkWire : inkMat, p.glows);
    showFace();
  };
  /** One face at a time: on the shield while it falls on it, before its legs or its parachute are out (a belly lander: while its belly glows), else where it is worn. */
  const showFace = () => {
    const fl = pose?.flight;
    const falling = !!shieldSheet && !!fl && !fl.legs_out && !(fl.chute_m > 0) && (!ownStates || (!fl.engines_down && Math.max(...fl.face) > 0));
    for (const m of sheets) m.visible = look === "true" && (m === shieldSheet) === falling;
    if (!falling || ownStates) return;
    const skyward = new Vector3(0, 0, 1).applyQuaternion(group.quaternion.clone().invert());
    // Falling straight down no way is up: it stays as it was.
    if (Math.hypot(skyward.x, skyward.y) > 0.02) shieldSheet!.rotation.z = Math.atan2(-skyward.x, skyward.y);
  };
  return {
    group,
    set(p) {
      pose = p;
      const sh = p?.ship ?? null;
      const wants = p?.face ?? null;
      const other = sh !== ownOf;
      if (other) {
        dropOwn();
        ownOf = sh;
        if (sh) buildOwn(sh);
        look = "";
      }
      if (p) dressStock(sh ? null : p.dress, p.height_m);
      base = ownParts.length ? ownBase : { r: BODY.r * 1.08, z: BODY.z0 };
      if (p && (other || wants !== faceOf)) {
        dropFace();
        if ((faceOf = wants)) wearFace(wants);
        look = "";
      }
      const worn = ownPaint ?? stockPaint;
      if (worn !== faceWorn) faceWears((faceWorn = worn));
      stock.visible = !ownParts.length;
      own.visible = !!ownParts.length;
      group.visible = !!p && p.height_m > 0;
      if (!p) return;
      const s = p.height_m;
      group.scale.set(s, s, s);
      // Heading from north toward east; the shape's front (the hatch) faces +y, north, at heading 0; then tilted
      // by the shortest turn from straight up to its plane's normal, as it settled (lander-rest.ts).
      const [bx, by] = p.slope ?? [0, 0];
      tilt.setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(-bx, -by, 1).normalize());
      group.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), (-p.heading_deg * Math.PI) / 180).premultiply(tilt);
      setLegs(p.legs_m, s);
      const fl = p.flight;
      const top = fl?.up ?? p.up;
      if (top) group.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), (-p.heading_deg * Math.PI) / 180).premultiply(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(...top).normalize()));
      for (const l of legs) l.leg.visible = l.pad.visible = !fl || fl.legs_out;
      for (const b of turning) {
        b.mesh.quaternion.setFromAxisAngle(b.about, fl?.blades_turn ? movedBy(b.moves, fl.t_s) : 0);
        b.mesh.position.copy(b.at).sub(b.at.clone().applyQuaternion(b.mesh.quaternion));
      }
      // They fold forward, under the nose, and are out of sight in their bays once they are up.
      for (const w of wheelLegs) (w.visible = !fl || !!fl.wheels_out), (w.rotation.x = (1 - (fl ? (fl.wheels_out ?? 0) : 1)) * (-Math.PI / 2));
      if (ownStates) (ownStates.entry.visible = !!fl && !fl.engines_down), (ownStates.landed.visible = !ownStates.entry.visible), ownStates.stand(look === "true" && fl?.engines_down ? Math.min(1, fl.engines_down) : 1, fl ? undefined : p.legs_m, fl ? 0 : p.next);
      showFace();
      const across = !!fl?.on_belly && !ownStates;
      if (across) flight.scale.set(0.5, base.r, base.r), flight.quaternion.copy(ACROSS);
      else flight.scale.set(base.long ?? base.r, base.r, base.r), flight.quaternion.identity();
      // A belly lander's own tiles glow; the air stands off them as it does off any face.
      face.visible = !ownStates && !across;
      uBelly.value = across ? 1 : 0;
      flameTo((fl?.on_high && base.high) || base.jets || [{ at: [0, 0, base.z], r: base.r }], fl?.flame_long);
      if (across) flight.position.set(0, -base.r, 0.5);
      else flight.position.set(0, 0, base.z);
      uBase_m.value = base.r * s;
      canopy.visible = !!fl && fl.chute_m > 0;
      canopy.scale.setScalar(Math.max(1e-6, (fl?.chute_m ?? 0) / s));
      canopy.position.set(0, 0, 0.9);
      // Its lines stay rope, however wide the cloth over them.
      const rope = Math.min(1, LINE_M / (0.004 * Math.max(1e-6, fl?.chute_m ?? 0)));
      for (const l of lines) l.scale.set(rope, 1, rope);
      const bright = (v: readonly [number, number, number] | undefined) => !!v && Math.max(...v) > 0;
      sheath.visible = bright(fl?.sheath);
      flaming = bright(fl?.flame);
      uFace.value.set(...(fl?.face ?? NONE));
      uFalls.value.set(...fallsAt(fl?.face_k ?? 0));
      uSheath.value.set(...(fl?.sheath ?? NONE));
      uFlame.value.set(...(fl?.flame ?? NONE));
      // Wrapped to whole turns of both waves (2π), so 32-bit floats keep it smooth.
      uFlicker.value = (fl?.t_s ?? 0) % (2 * Math.PI);
      frame.compose(new Vector3(p.at_m[0], p.at_m[1], p.ground_m), group.quaternion, new Vector3(s, s, s));
      const on = p.lights && !!p.lamp;
      panesLit.light(p.room);
      uLamp.value.set(on ? p.lamp![0] : 0, on ? p.lamp![1] : 0, on ? p.lamp![2] : 0);
      // A ship's lamps keep their own size in metres, whatever the ship's length; on a hull longer than the stock
      // shape the same lamps light less of it (the spill falls as their size over the hull's, squared).
      const lr = (p.lamp_m ?? LAMP_DISC * s) / s;
      uSpill.value.copy(uLamp.value).multiplyScalar(SPILL * Math.min(1, (lr / LAMP_DISC) ** 2));
      // Unlit lamps shrink to nothing rather than hide: they are drawn every frame, so their glow's pipeline is built
      // with the lander's first frame and the first lit frame (slow on software GL) builds nothing new.
      for (const q of parts) if (q.lamp) q.mesh.scale.setScalar(on ? 1 : 0);
      lampR = on ? lr : 0;
      for (const q of ownParts) if (q.lamp) q.mesh.scale.setScalar(lampR * q.lamp);
    },
    feel(f) {
      faceNumbers?.set(f);
    },
    bells(glow, k) {
      uBell.value.set(...(k > 0 ? glow : NONE));
      uBellFalls.value.set(...fallsAt(k));
    },
    place(eye, l, t_s = null, aboard = false, wire = { look: "lines" }) {
      if (!pose) return;
      group.visible = pose.height_m > 0 && !(aboard && l !== "true");
      flight.visible = !!pose.flight && !aboard;
      flames.visible = flaming && !aboard;
      for (const b of burns.values()) b.on.value = flashAt(b.l.flash_s, t_s, b.l.lit);
      group.position.set(pose.at_m[0] - eye[0], pose.at_m[1] - eye[1], pose.ground_m - eye[2]);
      // A running light is seen from far past where its glass is wider than a dot, so it never draws smaller than one.
      if (lampR > 0) {
        const dot = (LAMP_DOT * group.position.length()) / group.scale.x;
        for (const q of ownParts) if (q.lamp && q.small) q.mesh.scale.setScalar(Math.max(lampR * q.lamp, dot));
      }
      const now = l === "wireframe" ? `${l}|${wireAskKey(wire)}` : l;
      if (now !== look) ((look = now), paintFor(l, wire));
    },
    lamps() {
      if (!pose) return [];
      return (ownParts.length ? ownLamps.map((l) => l.at) : lampPlaces).map(([x, y, z]) => new Vector3(x, y, z).applyMatrix4(frame).toArray() as [number, number, number]);
    },
    base() {
      // Several nozzles give the light of one as wide as all of them, from their middle.
      const jets = (pose?.flight?.on_high && base.high) || base.jets;
      const r = jets ? Math.hypot(...jets.map((j) => j.r)) : base.r;
      const z = jets ? jets.reduce((a, j) => a + j.at[2] / jets.length, 0) : base.z;
      return pose ? { at: new Vector3(0, 0, z).applyMatrix4(frame).toArray() as [number, number, number], r_m: r * pose.height_m } : null;
    },
    dispose() {
      dropFace();
      dropOwn();
      panesLit.dispose();
      for (const b of burns.values()) b.mat.dispose();
      for (const b of bodies) b.dressed?.dispose();
      stockPaint?.dispose();
      for (const g of geoms) (disposeWireEdges(g), g.dispose());
      wires.dispose();
      for (const m of [hullTrue, legTrue, lampMat, inkMat, inkWire, paper, inkLine, faceMat, sheathMat, flameMat, clothMat]) m.dispose();
    },
  };
}
