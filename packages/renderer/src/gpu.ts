// The GPU path: three.js WebGPURenderer (one shader source; WebGL2 when the
// device has no WebGPU). It is handed camera-relative positions only, already
// narrowed from f64 (frames.ts), and draws with the camera at the origin, so
// no large number ever reaches the GPU (rendering rule 3).
import { HEAT_COUNTS, type Grade } from "../../ui-contract/src/index.ts";
import { limbSegments } from "./limb.ts";
import type { StageLight } from "./lights.ts";
import { BackSide, DataUtils, HalfFloatType, RepeatWrapping, AmbientLight, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, SrcColorFactor, ZeroFactor, BufferGeometry, DoubleSide, Quaternion, RingGeometry, Color, DataTexture, DirectionalLight, Float32BufferAttribute, FrontSide, Line, LineBasicMaterial, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, type Object3D, OrthographicCamera, PerspectiveCamera, PointLight, Points, RGBAFormat, Scene, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, Vector3 } from "three";
import { ADDED } from "./added-light.ts";
import { farFirst, keepShapes, letGo, nearFirst } from "./kept-shapes.ts";
import { dotAngle, dotPx, dotSprite, ribbon, roundDots, setDots } from "./screen-dots.ts";
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, PointsNodeMaterial, SpriteNodeMaterial } from "three/webgpu";
import { attribute, clamp, dot, float, Fn, fwidth, length, materialColor, max, min, normalize, normalView, positionView, select, sqrt, texture as textureNode, sRGBTransferEOTF, uniform, uv as uvNode, vec2, vec3, vec4, vertexColor } from "three/tsl";
import type { Vec3 } from "./frames.ts";
import type { TrueTexture } from "./true-look.ts";
import { ringLight, RING_LOOK_SCALE, type RingLookData } from "./rings.ts";
import { ringLookNode } from "./ring-look-gpu.ts";
import { cardClock, type CardClock } from "./card-time.ts";
import { EDGE_LOOKS } from "./stage/sharp.ts";
import { startFinish, type Finish } from "./finish.ts";
import { liesAs, makeLightClouds, type LightCloud } from "./gpu-light-cloud.ts";
import { openDevice, type Device } from "./stage/device.ts";
import type { AirLuts, AirShape } from "./air-luts.ts";
import { flattenScale, towardBasis } from "./true-shape.ts";
import { makeAirShell, type AirShell } from "./gpu-air-shell.ts";
import { BAKE_BUDGET, faceSize, faceWithin, levelFor } from "./texture-ladder.ts";
import { cardNow } from "./device.ts";
import { noteGroundWant } from "./ground-wants.ts";
import { createTextureBaker } from "./texture-ladder-gpu.ts";
import { makeShade, type ShadeState } from "./gpu-shade.ts";
import { starLightAt, type Shade } from "./eclipse.ts";
import { makeAurora, type AuroraGpu, auroraTurn } from "./gpu-aurora.ts";
import { turnAuroraGrain } from "./gpu-aurora-march.ts";
import { makeDeckMaterial, overGround, type DeckMaterial, type DeckTime } from "./gpu-cloud-decks.ts";
import { makeFaceRoll, type FaceRoll } from "./gpu-face-roll.ts";
import type { FlowStorm } from "./true-air.ts";
import type { CloudDecks } from "./cloud-cover.ts";
import { STAR_LIGHT, toneChoice } from "./star-light.ts";
import type { AuroraDraw } from "./aurora.ts";
import { makeEruptions, type EruptionGpu } from "./gpu-eruptions.ts";
import type { EruptionDraw } from "./eruptions.ts";
import { disposeWireEdges, VECTOR_SPOTS_FROM_PX, type WireSpots, wireDots, wireGround, wireLights, wireLines, wireMesh, WIRE_KEEP, type WireLook } from "./wire-look.ts";

/** Clouds are drawn this far out (over the radius) until the weather op gives their height: a hair, so they do not fight the ground. */
const CLOUD_LIFT = 1.002;

export interface GpuItem {
  id: string;
  /** Camera-relative centre (float32 values). */
  rel: Vec3;
  radius: number;
  colour: string;
  ring?: boolean;
  /** True: a star's halo picture round its disc (GpuHalo). */
  halo?: GpuHalo;
  selected?: boolean;
  /**
   * True look: the world's own surface (true-look.ts), keyed so it is uploaded once. A new `version` uploads its
   * pixels again (a giant's face carried by its winds, true-air.ts `flowFace`; a new picture, true-body.ts).
   */
  surface?: {
    key: string;
    texture: TrueTexture;
    version?: number | string;
    /** A giant's face rolled by its jets (gpu-face-roll.ts, JB7): seconds since its date, its radius and rows' winds. */
    roll?: { since_s: number; radius_m: number; rowEast: Float64Array; storms?: readonly FlowStorm[] };
  };
  /** True look: a star, drawn by its own light (not lit). */
  shines?: boolean;
  /**
   * True look: the star's face, a square of RGBA pixels drawn for this moment (live-star.ts), row 0 at the top, the
   * disc filling `disc` of the square. It faces the camera, so the limb darkening drawn into it is the true one.
   * A new `version` uploads new pixels.
   */
  face?: { key: string; version: number; width: number; data: Uint8ClampedArray; disc: number; round?: boolean; /** Turned on the screen, radians counter-clockwise, so the drawn pole points where the star's pole lies (star-view.ts `roll_rad`). */ roll?: number };
  /**
   * GP5 (pair-look.ts): a star drawn out by its partner. Its surface in its own frame (`frame`: x toward its partner,
   * z its orbit's pole), in units of `radius`, each vertex's light over the face's own in red, green and blue (`bright`, three a vertex: its pull and any warming); it wears
   * `face` as seen straight on, so its limb darkening and its spots are the face's. Keyed: built once.
   */
  roche?: { key: string; positions: Float32Array; normals: Float32Array; index: Uint32Array; bright: Float32Array };
  /** True look in a band other than visible: the body's own light as a mapped grey, 0..1 (0 is dark), or a mapped colour (linear), not lit. */
  emit?: number | readonly [number, number, number];
  /**
   * True look: the world's rings (rings.ts `ringProfile`), lit by the star: edges in units of the world's drawn
   * radius, the ring plane's normal, and the profile's row of RGBA pixels from the inner edge out. Keyed: uploaded once.
   */
  rings?: { key: string; inner: number; outer: number; normal: Vec3; width: number; data: Uint8ClampedArray; /** Per pixel, what the light reads (rings.ts `ringLook`, VP-R2): with it, each pixel is lit by its own depth. */ look?: RingLookData };
  /**
   * The globe's own axes (x, y, and z its north pole) in camera space: it is drawn turned and tilted to them, so a
   * surface or a graticule turns with it (the size comparison's spinning globes). Left out: pole on z, unturned.
   */
  frame?: [Vec3, Vec3, Vec3];
  /**
   * True look: the world's own visible light by its heat (hot-glow.ts), linear sRGB in units of a white surface in
   * its daylight; added over the lit globe as light, so a night side glows and a day side gains it.
   */
  glow?: [number, number, number];
  /**
   * True look: the world's air as a shell round it, lit by the star (gpu-air-shell.ts, VP-A3): its shape in its own
   * radius and its look-up tables (air-luts.ts), keyed so they are uploaded once.
   */
  air?: { key: string; shape: AirShape; luts: AirLuts };
  /**
   * True look: the world's clouds and haze alone (true-air.ts `AirLook.clouds`: premultiplied colour, alpha their
   * reflectance), drawn lit over the surface a hair above it until the weather op gives each deck's height (VP-A4).
   */
  clouds?: {
    key: string;
    texture: TrueTexture;
    /** PQ-CL2: the kernel's next picture of the decks (`texture.decks` is the last), rolled toward while the clock runs. */
    next?: CloudDecks | null;
    /** PQ-CL2: where the clock stands between the two pictures this frame (absent: the decks as read, unrolled). */
    time?: DeckTime;
  };
  /**
   * True look: the body's own shape instead of a sphere (small-body.ts `smallBodyMesh`: an asteroid's figure, two lobes
   * of a contact binary), in units of `radius`, its long axis on x and spin axis on z. Keyed: built once.
   */
  mesh?: { key: string; positions: Float32Array; normals: Float32Array; index: Uint32Array; uvs?: Float32Array };
  /**
   * A chart globe (the survey looks: relief, time lapse, weather): `mesh` carries the prepared surface's own colours
   * (`colours`, 0..1 RGB per vertex in display values) and its relief normals, shaded in display values by a lamp
   * fixed to the view as the canvas tier shades them (surface.ts `lit`): 1 - shade + shade (ambient + (1 - ambient)
   * max(0, n·lamp)). Unlit by the star and drawn without the finish, so a chart matches its canvas form. Keyed: the
   * mesh is built once a key, and the last key's dropped when a new one comes.
   */
  chart?: { key: string; colours: Float32Array; lamp: Vec3; shade: number; ambient: number };
  /** True look: how much the world's spin flattens it (true-shape.ts, TA6), drawn along its pole, volume kept. */
  flatten?: number;
  /** The world's north pole in camera space, for `flatten` when no `frame` is given. */
  pole?: Vec3;
  /**
   * True look, P10b: a locked moon's three semi-axes over its mean radius on its own x (toward its host), y and z (its
   * pole), from true-shape.ts. With a `frame` they lie on the frame's axes; without one, on `pole` and `toward`.
   */
  stretch?: [number, number, number];
  /** Toward the body's host in camera space, for `stretch` when no `frame` is given. */
  toward?: Vec3;
  /**
   * True look: the world's aurora shells (aurora.ts `exposeAurora`, drawn by gpu-aurora.ts as on the Body globe), keyed
   * by world; `pole` its spin pole in the drawing's frame (the plan's magnetic axis is in the globe's own frame, z the pole).
   */
  aurora?: { key: string; draw: AuroraDraw; pole: Vec3 };
  /** True look: its volcanoes' plumes and glowing lava (eruptions.ts, drawn by gpu-eruptions.ts), in its own frame; `heat`, as a heat camera sees them. */
  eruptions?: { draw: EruptionDraw; heat?: "colour" | "grey" };
  /**
   * True look: the bodies that may shadow this world, where they really are, in its drawn radii (eclipse.ts
   * `shadeFor`), and its star's angular radius. Its rings' shadow and its own on its rings need nothing more.
   */
  shade?: Shade;
  /** True look: the sun's glint off its liquid ground: the waves' mean square slope and the liquid's reflectance straight
   * back, the kernel's (`sse.light.sea_glint`, the weather op's `glint`); stand-ins when left out (eclipse.ts). */
  glint?: { slope_variance?: number; normal_reflectance?: number };
}

/** True look: the star's light. `at` a camera-relative point (the star is in the frame), else `from` a direction. */
export interface GpuLight {
  at?: Vec3;
  from?: Vec3;
  /**
   * A fill lamp, light from everywhere as a share of the star's. None when left out: in True a night side gets only the
   * light that is really there (PQ14), so it is black until reflected light from a neighbour (planetshine, the light
   * door's SH3) is added. An illustrative view names its own fill (the 3D chart style's shaded globes).
   */
  ambient?: number;
  /** Keep the chart's ground behind instead of black space (3D style: shaded, but a chart). */
  ground?: boolean;
  /** MG1: the share of the star's light left by sunshades (default all of it), and what mirrors send, each from its own
   * way as a share of the star's (forms.ts `formLight`). */
  left?: number;
  mirrors?: { from: Vec3; share: number }[];
}

export interface GpuRing {
  /** Camera-relative points of the orbit (float32 values), closed. */
  points: Vec3[];
  colour: string;
  /** Drawn over everything, not hidden behind (lines already trimmed to what faces the viewer: a globe's graticule). */
  over?: boolean;
  /** How much the line covers, 0..1 (1 when left out): a chart globe's graticule at its recipe's opacity. */
  opacity?: number;
}

/** A chart's plain tint between two loops of as many points each, camera-relative (CF1): a belt, a zone, a ring of a galaxy's
 * disc. Laid on the ground under everything else, in the order given: `tints` are inks laid one over the other on the
 * ground, each covering a share of it, mixed as the page mixes them. */
export interface GpuWash {
  inner: readonly Vec3[];
  outer: readonly Vec3[];
  tints: readonly (readonly [colour: string, share: number])[];
}

/** A haze of single-pixel points (a shell such as the Oort cloud), camera-relative like everything else. */
export interface GpuDots {
  points: Vec3[];
  colour: string;
  /** Added as light at this strength, 0..1 (the cosmic web in True: crowded matter glows brighter); left out, opaque. */
  glow?: number;
  /** Points of the page across, in the Vector look (wire-look.ts); every other look draws them one across. */
  size?: number;
}

/** A camera-facing glow added as light (a galaxy's bulge): a square picture `radius` from centre to edge. */
/**
 * A star's halo (SG1, star-glow.ts): the picture of its corona and the eye's glare round its disc, drawn with its face
 * as part of the star's own Body item (one render engine design section 5: a star's disc is the Body item shining by
 * its own light), centred on the item. It goes to the finish's glare once stars are drawn at their real brightness.
 */
export interface GpuHalo {
  key: string;
  version: number;
  texture: { width: number; data: Uint8ClampedArray };
  /** Half-width of the picture, display units. */
  radius: number;
  /** Turned on the screen, radians counter-clockwise (a star's halo turns with its face: star-view.ts `roll_rad`). */
  roll?: number;
}

/**
 * The sky's stars behind a True view (VP2): unit directions in the drawing's frame, and each star's flux at the eye as
 * a share of the flux that lights the exposure's white surface, per colour channel. Each is drawn as one pixel whose
 * light is π · share / Ω_pixel (a point's flux in one pixel against a white Lambert surface's radiance), times `gain`
 * (1 as the eye sees; a long exposure lifts it). A new `key` uploads the directions and shares.
 */
export interface GpuStars {
  key: string;
  dirs: Float32Array;
  share: Float32Array;
  gain?: number;
  /**
   * Each star's weight while the eye adapts (Y5c, stars-behind.ts `adaptingWeights`), 0 to 1 a star; absent, all 1.
   * `version` changes with it, so the colours are rewritten only when a weight has moved.
   */
  weight?: Float32Array;
  version?: string;
  /**
   * Y5d: the dome behind the stars (sky-dome.ts): the glow and the galaxies as one equirectangular picture in the
   * same units, drawn on a sphere round the eye at the stars' gain, times `dome_weight` while it eases in.
   */
  dome?: { key: string; width: number; height: number; data: Float32Array };
  dome_weight?: number;
  /** The dome's own gain at a long exposure (sky-dome.ts `domeGain`); absent, the stars' `gain`. */
  dome_gain?: number;
  /** That gain gives the dome's level on the screen: what the tone curve's toe takes is put back (sky-dome.ts `domeFor`). */
  dome_shown?: boolean;
  /** How the directions' axes lie in the scene's, as three rows, where they are not the same (stage/shared.ts). */
  lies?: readonly (readonly number[])[];
}

import { createForms, type FormsLayer, type GpuForm } from "./gpu-forms.ts";
import { hullsOf } from "./form-hull.ts";
import { createHulls, type GpuHull, type HullDrawer } from "./gpu-hull.ts";
import { createSpaceBuilt, type GpuBuilt, type SpaceBuilt } from "./gpu-space-built.ts";
import { nearUnderAir } from "./space-built.ts";
import { LONG_CLIP } from "./stars-behind.ts";
export { LONG_CLIP };
import { buildsOf, type Builds } from "./stage/builds.ts";

/** Wireframe in the shared Gpu: the look, the ink for what has no colour of its own, Flat lit's light. */
export interface WireDraw {
  look: WireLook;
  line: string;
  light?: Vec3;
  /** Shapes that know their own lines (a galaxy's bent disc, whose flat middle has no edge an angle could find):
   * faces for Flat and Flat lit, and the lines drawn in every look. */
  shapes?: WireShape[];
  /** Many lines in one ink, drawn as one set (a cosmic web's threads): camera-relative, like the rings. */
  /** Line sets, and where Vector spots them (wire-look.ts `WireSpots`; default at every corner). */
  lines?: { lines: readonly (readonly Vec3[])[]; colour: string; spots?: WireSpots }[];
}
/** A shape for Wireframe alone: its faces and its own lines in its own frame, placed at `at` (camera-relative).
 * Built once per key and version. */
export interface WireShape {
  key: string;
  version: number | string;
  at: Vec3;
  positions: Float32Array;
  index: Uint32Array;
  lines: readonly (readonly Vec3[])[];
  colour: string;
}
/** A tint's strip: its two loops joined, point by point. */
function washShape(w: GpuWash): BufferGeometry {
  const n = Math.min(w.inner.length, w.outer.length);
  const at = new Float32Array(6 * n);
  const index: number[] = [];
  for (let i = 0; i < n; i++) {
    at.set([...w.inner[i]!, ...w.outer[i]!], 6 * i);
    if (i > 0) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(at, 3));
  g.setIndex(index);
  return g;
}

/** One frame for the world layer: the scene, the camera at the origin and the picture's size in drawing pixels. */
export type GpuDraw = { items: GpuItem[]; /** UR8 (space-built.ts): stations and ships in the same picture as their world, and the world that may hide them. */ builts?: { things: readonly GpuBuilt[]; world: { rel: Vec3; radius: number } | null }; /** MG1 (gpu-forms.ts): megastructures' whole shapes. */ forms?: readonly GpuForm[]; rings: GpuRing[]; /** A chart's tints, under everything. */ washes?: readonly GpuWash[]; dots?: GpuDots[]; forward: Vec3; up: Vec3; fovY: number; width: number; height: number; /** Pixels drawn for each point of the page (stage/sharp.ts); absent, 1. */ ratio?: number; ground: string; /** True look: worlds lit by their star against black space. */ light?: GpuLight; /** Black space with no light (a galaxy in True). */ space?: boolean; /** Nothing behind: empty space is clear, so the page shows through (a globe over its card; a photograph). Needs a canvas made with `alpha`. */ clear?: boolean; /** Seen straight on, sizes kept whatever the distance (the size comparison): the view's width and height in display units round the forward axis. */ ortho?: { width: number; height: number; near: number; far: number }; /** True: draw through the shared finish (finish.ts): high range, the eye's glare, exposure, PBR Neutral, dither. */ finish?: { exposure?: number; /** The camera's contrast and filter (grade.ts). */ grade?: Grade; /** Colours that are a key's (finish.ts). */ mapped?: boolean; /** A long exposure's stretch, and how much of the picture is one (finish.ts). */ stretch?: number; print?: number; /** A soft camera's blur (finish.ts). */ soft?: number; /** With `clear`: the plain colour behind (finish.ts). */ behind?: readonly [number, number, number]; glare?: boolean; /** The tier's glare knobs and render scale, and the running mean's frame index at rest (finish.ts FinishFrame). */ rungs?: number; glare_scale?: number; render_scale?: number; accumulate?: number; /** One look a pixel at a craft's edges, not several (true-run.ts `plainEdges`). */ plain_edges?: boolean }; /** True: segments round each globe (the recipe's `true-bodies` sphere_detail; default 64). */ sphere_detail?: number; /** Sharpen at rest: shift the picture by this much of a pixel (still.ts restJitter), x right and y up. */ jitter?: [number, number]; /** Where the line of sight meets the picture, shares of width and height from the top left (stage/project.ts `centre`); absent, the middle. */ centre?: readonly [number, number]; /** True: the sky's stars behind everything (VP2, stars-behind.ts). */ stars?: GpuStars; /** Perspective near and far planes, display units (default 1e-3 and 1e4): a close-up brings the near plane down under its height. */ near?: number; far?: number; /** Wireframe (WF1, wire-look.ts): everything drawn in the viewer's look instead: worlds as faceted globes, orbits and dots as lines and points. `line` inks what has no colour of its own; `light` is Flat lit's light in the drawing's frame. Lights, textures, stars and the finish are not drawn. */ wire?: WireDraw; /** The one light system (lights.ts): lamps and stars the world stage carries; the ground draws lamps today (gpu-surface.ts), the world layer's city lights wait for LT3. */ lights?: StageLight[]; /** GP5 (pair-look.ts): gas streaming between the stars of a pair, linear colour added as light. */ flows?: { points: Vec3[]; colour: [number, number, number]; /** Its width, display units: drawn as one band facing the eye, its light across it as the depth through a round column (`normal`, its orbit's pole, used only when the eye looks straight along it); 0 draws a line. */ width?: number; normal?: Vec3 }[]; /** GP5: discs fed by a partner, rings of linear colour from the inner edge out, added as light. */ discs?: { rel: Vec3; normal: Vec3; inner: number; outer: number; colours: Float32Array }[]; /** Light clouds (gpu-light-cloud.ts): many soft emitters and point sources added as light in real units, built once per key (the cosmic web's light first). */ lightClouds?: LightCloud[] };

export interface Gpu {
  readonly backend: "webgpu" | "webgl2";
  /**
   * The GPU's own time for the last frames drawn, ms, when the view asked for timing and the device has timestamp
   * queries (VP4: the governor's signal); null otherwise, and the view times its own work instead.
   */
  readonly gpuMs: number | null;
  /**
   * Draw a frame. `late`: a picture through the finish builds its shaders in the background (stage/builds.ts), so no
   * tab waits on them. "stand-in": a world whose own are not ready is a plain ball of its colour, and other things are
   * left out until they are. "whole": nothing is put in their place (a still, which draws again until all is there).
   * Absent: built in line. Says what came of it: all "drawn"; "bare", all but what worlds wear (their
   * clouds and air), which is long in the building and leaves a picture whole enough to sharpen; "part" of it; or "held"
   * (the canvas left as it was).
   */
  draw(o: GpuDraw, late?: "stand-in" | "whole"): "drawn" | "bare" | "part" | "held";
  /** Shaders being built in the background. */
  readonly builds: Builds;
  dispose(): void;
}

export async function createGpu(canvas: HTMLCanvasElement, opts: { timing?: boolean; /** The canvas can be clear where nothing is drawn (GpuDraw `clear`). */ alpha?: boolean } = {}): Promise<Gpu | null> {
  const device = await openDevice(canvas, { alpha: !!opts.alpha, timing: !!opts.timing });
  if (!device) return null;
  const gpu = worldsOn(device, cardClock(device.renderer));
  return { ...gpu, get gpuMs() { return gpu.gpuMs; }, dispose: () => (gpu.dispose(), device.renderer.dispose()) };
}

/** The world layer on a device that is another's, which outlives it. `card`: that device's one clock (card-time.ts). */
export function worldsOn({ renderer, backend }: Device, card: CardClock): Gpu {
  const canvas = renderer.domElement as HTMLCanvasElement;
  const builds = buildsOf(renderer);
  // A world whose shaders are still being built: a plain ball of its colour in the scene's own light.
  const plains = new Map<string, MeshLambertMaterial>();
  const plain = (c: string) => plains.get(c) ?? (plains.set(c, new MeshLambertMaterial({ color: new Color(c) })), plains.get(c)!);
  const worlds = new Map<Object3D, string>();
  // What each world wears over its ground: its cloud decks, their shadow and its air.
  const dress = new Map<Object3D, { of: Mesh; what: "clouds" | "shadow" | "air" }>();
  /** How far off each world's air starts this frame, straight down (space-built.ts `nearUnderAir`). */
  const airGaps: number[] = [];
  // Whether anything has been drawn on this canvas yet.
  let pictured = false;
  // The shared finish, made on first use (a view that never asks for it never builds its passes).
  let finish: Finish | null = null;
  // Light clouds, kept across frames by key (gpu-light-cloud.ts).
  const clouds = makeLightClouds();
  const scene = new Scene();
  // The shapes of a frame, kept for the next (kept-shapes.ts), and the order that stands by when each was put in.
  const kept = keepShapes();
  let wired: Object3D[] = [];
  renderer.setOpaqueSort(nearFirst);
  renderer.setTransparentSort(farFirst);
  // The sky's stars: one geometry per sky, its colours rewritten when the pixel's size or the gain changes.
  const starMat = new PointsNodeMaterial({ size: 1, sizeAttenuation: false, ...ADDED, depthWrite: false, transparent: true });
  starMat.positionNode = attribute("dotAt", "vec3");
  const starDot = roundDots(starMat);
  starMat.colorNode = vec4(attribute("light", "vec3").mul(starDot.fall), 1);
  const starPoints = dotSprite({ dotAt: new Float32Array(3), light: new Float32Array(3) }, starMat);
  starPoints.renderOrder = -1;
  let starSig = "";
  // The sky's dome (Y5d): one sphere, its texture replaced when the dome's key changes. Half floats hold the dome
  // over its brightest texel; that scale rides on the material's colour with the gain.
  const domeMat = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, depthTest: false });
  // A lifted sky's gain gives its level on the screen, so what the tone curve's toe will take is put back first
  // (star-light.ts `toeTakes`, the same sum). 0: nothing put back; else the finish's exposure.
  const uDomeToe = uniform(0);
  domeMat.colorNode = Fn(() => {
    const c = vec3(materialColor as unknown as ReturnType<typeof vec3>).toVar();
    const least = min(c.r, min(c.g, c.b)).mul(uDomeToe);
    const back = select(least.lessThan(0.04), sqrt(max(least, 0).div(6.25)).sub(least), float(0.04));
    return vec4(c.add(select(uDomeToe.greaterThan(0), back.div(max(uDomeToe, 1e-9)), float(0))), 1);
  })();
  const domeMesh = new Mesh(new SphereGeometry(8e3, 64, 32), domeMat);
  domeMesh.renderOrder = -2;
  domeMesh.frustumCulled = false;
  let domeKey = "";
  let domeScale = 0;
  const camera = new PerspectiveCamera(50, 1, 1e-3, 1e4);
  const flat = new OrthographicCamera(-1, 1, 1, -1, 1e-3, 1e4);
  const turned = new Matrix4();
  const sphere = new SphereGeometry(1, 32, 16);
  // True look: a finer sphere with its poles on z, as the globe's (true-look.ts `equirect`).
  let globe = new SphereGeometry(1, 64, 32).rotateX(Math.PI / 2);
  let globeDetail = 64;
  // Close-up: a globe that fills the screen many times over shows its limb's facets at 64 segments, so it takes a finer one.
  const fineGlobe = new SphereGeometry(1, 512, 256).rotateX(Math.PI / 2);
  // A globe round at its limb whatever the recipe's segments (the governor may take them down to 16 on a slow frame):
  // one big on screen takes the next finer sphere whose facets bulge under half a pixel (limbSegments). Before, the
  // card's 220 px globe was drawn at 16 segments, its limb visibly polygonal (trailer frames of 9 Dec 2026).
  const roundGlobes = new Map<number, SphereGeometry>();
  const globeFor = (disc_px: number, dist: number, radius: number): SphereGeometry => {
    if (dist < 1.5 * radius) return fineGlobe;
    const need = limbSegments(disc_px);
    if (need <= globeDetail) return globe;
    const step = Math.max(32, 2 ** Math.ceil(Math.log2(need)));
    if (step >= 512) return fineGlobe;
    let g = roundGlobes.get(step);
    if (!g) roundGlobes.set(step, (g = new SphereGeometry(1, step, step >> 1).rotateX(Math.PI / 2)));
    return g;
  };
  const textures = new Map<string, DataTexture>();
  const shells = new Map<string, AirShell>();
  // Aurora shells, one set per world (each holds its own light and centre).
  const auroras = new Map<string, AuroraGpu>();
  const eruptions = new Map<string, EruptionGpu>();
  // Clouds over a surface: lit like the ground, premultiplied, so the ground shows through where they are thin.
  const cloudMats = new Map<string, MeshStandardNodeMaterial>();
  const cloudMat = (c: NonNullable<GpuItem["clouds"]>, id: string) => {
    const hit = cloudMats.get(c.key);
    if (hit) return hit;
    const map = new DataTexture(c.texture.data.slice(), c.texture.width, c.texture.height, RGBAFormat);
    map.colorSpace = SRGBColorSpace;
    map.magFilter = LinearFilter;
    map.minFilter = LinearFilter;
    map.needsUpdate = true;
    textures.set(c.key, map);
    const m = new MeshStandardNodeMaterial({ color: 0xffffff, map, roughness: 1, metalness: 0, transparent: true, depthWrite: false });
    // Clouds lie in the same shadows as the ground under them, and never lose to that ground in the depth test.
    shadeOf(id).veil(m);
    overGround(m);
    // The texture is premultiplied already: add its light, dim what is behind by its alpha.
    m.blending = CustomBlending;
    m.blendSrc = OneFactor;
    m.blendDst = OneMinusSrcAlphaFactor;
    m.blendSrcAlpha = OneFactor;
    m.blendDstAlpha = OneMinusSrcAlphaFactor;
    cloudMats.set(c.key, m);
    return m;
  };
  // PQ-CL1: the cloud decks as cover (gpu-cloud-decks.ts), one material per world, new decks laid into it.
  const deckMats = new Map<string, { m: DeckMaterial; n: number; shell: AirShell | null }>();
  const deckMat = (key: string, d: CloudDecks, next: CloudDecks | null, time: DeckTime | undefined, id: string, air: { shape: AirShape; shell: AirShell } | null) => {
    let e = deckMats.get(key);
    if (e && (e.shell !== (air?.shell ?? null) || e.n !== d.layers.length || (next && next.layers.length !== d.layers.length))) (e.m.dispose(), deckMats.delete(key), (e = undefined));
    if (!e) {
      e = { m: makeDeckMaterial(d, air), n: d.layers.length, shell: air?.shell ?? null };
      // Render-mining item 1: the tops' own light (relief, lit past the ground's terminator, thin cloud's forward glow).
      shadeOf(id).wear(e.m.material, undefined, e.m.cloud);
      deckMats.set(key, e);
    }
    // Uploads only a picture that changed (the material keeps which it holds).
    e.m.set(d, next);
    e.m.time(time ?? { since_a_s: 0, since_b_s: 0, b_share: 0, radius_m: 1 });
    return e.m.material;
  };
  // PQ4: what the air lets through to the ground, colour by colour (true-look.ts `filter`): the ground behind is
  // multiplied by it, unlit, before the clouds layer is laid on, so the ground under an orange haze is lit orange.
  const filterMats = new Map<string, MeshBasicNodeMaterial>();
  const filterMat = (c: NonNullable<GpuItem["clouds"]>, filter: Uint8Array) => {
    const key = `${c.key}|filter`;
    const hit = filterMats.get(key);
    if (hit) return hit;
    const map = new DataTexture(filter.slice(), c.texture.width, c.texture.height, RGBAFormat);
    map.magFilter = LinearFilter;
    map.minFilter = LinearFilter;
    map.needsUpdate = true;
    textures.set(key, map);
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    m.colorNode = textureNode(map);
    overGround(m);
    m.blending = CustomBlending;
    m.blendSrc = ZeroFactor;
    m.blendDst = SrcColorFactor;
    m.blendSrcAlpha = ZeroFactor;
    m.blendDstAlpha = OneFactor;
    filterMats.set(key, m);
    return m;
  };
  const meshGeoms = new Map<string, BufferGeometry>();
  const meshGeom = (mesh: NonNullable<GpuItem["mesh"]>) => {
    let g = meshGeoms.get(mesh.key);
    if (!g) {
      g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(mesh.positions, 3));
      g.setAttribute("normal", new Float32BufferAttribute(mesh.normals, 3));
      if (mesh.uvs) g.setAttribute("uv", new Float32BufferAttribute(mesh.uvs, 2));
      g.setIndex(Array.from(mesh.index));
      meshGeoms.set(mesh.key, g);
    }
    return g;
  };
  // Chart globes (GpuItem.chart): one geometry per item id, rebuilt when its key changes (a time lapse recolours often).
  const chartGeoms = new Map<string, { key: string; g: BufferGeometry }>();
  const chartGeom = (id: string, mesh: NonNullable<GpuItem["mesh"]>, chart: NonNullable<GpuItem["chart"]>) => {
    const k = `${mesh.key}|${chart.key}`;
    const hit = chartGeoms.get(id);
    if (hit && hit.key === k) return hit.g;
    hit?.g.dispose();
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(mesh.positions, 3));
    g.setAttribute("normal", new Float32BufferAttribute(mesh.normals, 3));
    g.setAttribute("color", new Float32BufferAttribute(chart.colours, 3));
    g.setIndex(Array.from(mesh.index));
    chartGeoms.set(id, { key: k, g });
    return g;
  };
  const chartMats = new Map<string, { m: MeshBasicNodeMaterial; lamp: { value: Vector3 }; shade: { value: number }; amb: { value: number } }>();
  const chartMat = (id: string, c: NonNullable<GpuItem["chart"]>) => {
    let e = chartMats.get(id);
    if (!e) {
      const lamp = uniform(new Vector3(0, 0, 1));
      const shade = uniform(0.8);
      const amb = uniform(0.16);
      const m = new MeshBasicNodeMaterial();
      const ndl = max(float(0), dot(normalView, lamp));
      // Shaded in display values as the canvas tier shades them, then decoded to linear for the sRGB output.
      const shaded = clamp(vertexColor().rgb.mul(float(1).sub(shade).add(shade.mul(amb.add(float(1).sub(amb).mul(ndl))))), 0, 1);
      m.colorNode = sRGBTransferEOTF(vec4(shaded, 1)) as ReturnType<typeof vec4>;
      chartMats.set(id, (e = { m, lamp, shade, amb }));
    }
    e.lamp.value.set(c.lamp[0], c.lamp[1], c.lamp[2]);
    e.shade.value = c.shade;
    e.amb.value = c.ambient;
    return e.m;
  };
  const versions = new Map<string, number | string>();
  // Each world's shadow uniforms (gpu-shade.ts), shared by its surface, cloud and ring materials; set every frame.
  const shades = new Map<string, ShadeState>();
  const shadeOf = (id: string) => shades.get(id) ?? (shades.set(id, makeShade()), shades.get(id)!);
  const worn = new WeakSet<object>();
  const litMats = new Map<string, MeshStandardNodeMaterial>();
  // VP3: a world with cube face pictures wears a bake sized to its disc on screen (texture-ladder.ts), with relief.
  const baker = createTextureBaker(renderer);
  const bakedSize = new Map<string, number>();
  const ladderTier = backend === "webgpu" ? "gpu-high" : "gpu-basic";
  const bakedMat = (it: GpuItem, disc_px: number) => {
    const c = it.surface?.texture.faces;
    if (!c || !c.radius_m || !it.surface) return null;
    const finest = Math.max(...c.faces.map((f) => f?.n ?? 0));
    if (!finest) return null;
    // No finer than four texels a tile sample (beyond that the bake adds nothing the sampler does not).
    const want = Math.min(faceSize(disc_px, ladderTier), Math.max(64, 4 * finest), faceWithin(cardNow().bakes));
    if (want <= 0) return null;
    // Keep a bake within a factor of two of what is wanted, so a world drifting on screen is not baked again.
    const had = bakedSize.get(it.surface.key);
    const size = had && had >= want / 2 && had <= Math.min(want * 2, faceWithin(cardNow().bakes)) ? had : want;
    bakedSize.set(it.surface.key, size);
    const b = baker.get(it.surface.key, c, size, c.radius_m);
    b.setStack(it.surface.texture.stack ?? null);
    // Shadows and the glint (gpu-shade.ts): the bake's colour cube carries where the ground is liquid in its alpha.
    if (!worn.has(b.material)) {
      worn.add(b.material);
      shadeOf(it.id).wear(b.material, b.wet);
    }
    return b.material;
  };
  const rolls = new Map<string, FaceRoll>();
  const surfaceTexture = (t: TrueTexture): DataTexture => {
    const map = new DataTexture(t.data.slice(), t.width, t.height, RGBAFormat);
    map.colorSpace = SRGBColorSpace;
    map.magFilter = LinearFilter;
    map.minFilter = LinearFilter;
    map.needsUpdate = true;
    return map;
  };
  const litMat = (it: GpuItem) => {
    // One material per world: its shadows are its own.
    const roll = it.surface?.roll;
    // A rolled face has a material of its own (its colour read through the roll), so a face rolled and still differ.
    const key = it.surface ? `${it.surface.key}${roll ? "|roll" : ""}` : `plain:${it.colour}:${it.id}`;
    const hit = litMats.get(key);
    if (hit) {
      if (roll) rolls.get(key)?.set(roll.since_s, roll.radius_m, roll.rowEast, roll.storms);
      const map = textures.get(key);
      const v = it.surface?.version ?? 0;
      if (map && it.surface && versions.get(key) !== v) {
        const t = it.surface.texture;
        if (map.image.width === t.width && map.image.height === t.height) {
          (map.image.data as Uint8Array).set(t.data);
          map.needsUpdate = true;
        } else {
          // A picture of another size: a texture of its own, the old one let go.
          const next = surfaceTexture(t);
          map.dispose();
          textures.set(key, next);
          hit.map = next;
          const r = rolls.get(key);
          if (r && roll) {
            r.dispose();
            const nr = makeFaceRoll(next, roll.rowEast);
            nr.set(roll.since_s, roll.radius_m, roll.rowEast, roll.storms);
            rolls.set(key, nr);
            hit.colorNode = nr.colorNode;
          }
          hit.needsUpdate = true;
        }
        versions.set(key, v);
      }
      return hit;
    }
    let map: DataTexture | null = null;
    if (it.surface) {
      map = surfaceTexture(it.surface.texture);
      textures.set(key, map);
      versions.set(key, it.surface.version ?? 0);
    }
    const m = new MeshStandardNodeMaterial({ color: map ? 0xffffff : new Color(it.colour), map, roughness: 1, metalness: 0 });
    if (map && roll) {
      const r = makeFaceRoll(map, roll.rowEast);
      r.set(roll.since_s, roll.radius_m, roll.rowEast, roll.storms);
      rolls.set(key, r);
      m.colorNode = r.colorNode;
    }
    shadeOf(it.id).wear(m);
    litMats.set(key, m);
    return m;
  };
  // A star's face: one texture and material per star, its pixels replaced when the moment drawn changes.
  // Stations and ships beside their world (UR8), made with the first of them.
  let spaceBuilt: SpaceBuilt | null = null;
  // Megastructures' whole shapes (MG1), made with the first of them; and a lamp for each mirror's light.
  let forms: FormsLayer | null = null;
  /** Megastructures' hulls, and whether every block in view is worked out. */
  let hulls: HullDrawer | null = null;
  const mirrorLamps: DirectionalLight[] = [];
  const lamps = { point: new PointLight(0xffffff, STAR_LIGHT, 0, 0), sun: new DirectionalLight(0xffffff, STAR_LIGHT), ambient: new AmbientLight(0xffffff, 0) };
  const faces = new Map<string, { tex: DataTexture; mat: SpriteMaterial | SpriteNodeMaterial; version: number; width: number; round: boolean; roll: { value: number } }>();
  // A round limb is cut on the screen, not in the picture: its edge is as sharp and smooth as the screen's pixels at
  // any zoom, however few texels the face has (the GPU check of 28 Nov 2026 found the texture's edge stepped).
  const roundFace = (tex: DataTexture, disc: number, roll: ReturnType<typeof uniform>) => {
    const m = new SpriteNodeMaterial({ transparent: true, depthWrite: false });
    m.rotationNode = roll;
    const r = length(uvNode().sub(vec2(0.5, 0.5))).mul(float(2 / disc));
    m.colorNode = vec4(textureNode(tex).rgb, float(1));
    m.opacityNode = clamp(float(1).sub(r).div(fwidth(r).max(1e-6)).add(0.5), 0, 1);
    return m;
  };
  const faceMat = (f: NonNullable<GpuItem["face"]>) => {
    let e = faces.get(f.key);
    if (e && (e.width !== f.width || e.round !== !!f.round)) {
      e.tex.dispose();
      e.mat.dispose();
      faces.delete(f.key);
      e = undefined;
    }
    if (!e) {
      const tex = new DataTexture(new Uint8Array(f.width * f.width * 4), f.width, f.width, RGBAFormat);
      tex.colorSpace = SRGBColorSpace;
      tex.magFilter = LinearFilter;
      tex.minFilter = LinearFilter;
      const roll = uniform(0);
      e = { tex, mat: f.round ? roundFace(tex, f.disc, roll) : new SpriteMaterial({ map: tex, transparent: true, depthWrite: false }), version: -1, width: f.width, round: !!f.round, roll };
      faces.set(f.key, e);
    }
    // The face's pole turned to where the star's pole lies on the screen (star-view.ts).
    if (e.mat instanceof SpriteMaterial) e.mat.rotation = f.roll ?? 0;
    else e.roll.value = f.roll ?? 0;
    if (e.version !== f.version) {
      // Rows turned over: the face is drawn top row first, a texture's row 0 is the bottom.
      const n = f.width;
      const dst = e.tex.image.data as Uint8Array;
      for (let j = 0; j < n; j++) dst.set(f.data.subarray((n - 1 - j) * n * 4, (n - j) * n * 4), j * n * 4);
      e.tex.needsUpdate = true;
      e.version = f.version;
    }
    return e.mat;
  };
  // GP5: a star drawn out by its partner wears its face as seen straight on: each point takes the face's pixel where its
  // normal, seen from the camera, points (centre face-on, the limb at the edge), so the face's limb darkening and spots
  // carry over, times its own gravity darkening (pair-look.ts).
  const rocheGeoms = new Map<string, BufferGeometry>();
  const rocheGeom = (r: NonNullable<GpuItem["roche"]>) => {
    let g = rocheGeoms.get(r.key);
    if (!g) {
      if (rocheGeoms.size > 16) {
        for (const x of rocheGeoms.values()) x.dispose();
        rocheGeoms.clear();
      }
      g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(r.positions, 3));
      g.setAttribute("normal", new Float32BufferAttribute(r.normals, 3));
      // Each vertex's light over the face's own, red, green and blue (pair-look.ts rocheMesh).
      g.setAttribute("color", new Float32BufferAttribute(r.bright, 3));
      g.setIndex(Array.from(r.index));
      rocheGeoms.set(r.key, g);
    }
    return g;
  };
  const rocheMats = new Map<string, { mat: MeshBasicNodeMaterial; tex: DataTexture }>();
  const rocheMat = (f: NonNullable<GpuItem["face"]>) => {
    faceMat(f);
    const e = faces.get(f.key)!;
    // Made again when the face's texture is (a new width): the material reads that texture and its texel size.
    let held = rocheMats.get(f.key);
    if (held && held.tex !== e.tex) {
      held.mat.dispose();
      held = undefined;
    }
    let m = held?.mat;
    if (!m) {
      // The outline is cut on the screen, as a round face's is (roundFace): the star's own edge, where the surface
      // turns away from the eye, fades over one screen pixel, so it is smooth however the scene is sampled. The face
      // is read a texel and a half inside its limb, never on the texels its limb cuts.
      m = new MeshBasicNodeMaterial({ transparent: true });
      const n = normalize(normalView);
      const facing = dot(n, normalize(positionView).negate());
      const at = vec2(0.5, 0.5).add(vec2(n.x, n.y).mul(float(Math.max(0, 0.5 * f.disc - 1.5 / f.width))));
      m.colorNode = vec4(textureNode(e.tex, at).rgb.mul(vertexColor().rgb), float(1));
      m.opacityNode = clamp(facing.div(fwidth(facing).max(1e-6)).add(0.5), 0, 1);
      rocheMats.set(f.key, { mat: m, tex: e.tex });
    }
    return m;
  };
  // GP5: flows between stars and the discs they feed, added as light.
  const flowMats = new Map<string, LineBasicMaterial>();
  const flowMat = (c: [number, number, number]) => {
    const k = c.map((v) => Math.round(v * 256)).join(",");
    let m = flowMats.get(k);
    if (!m) flowMats.set(k, (m = new LineBasicMaterial({ color: new Color(c[0], c[1], c[2]), transparent: true, ...ADDED, depthWrite: false })));
    return m;
  };
  const discMat = new MeshBasicMaterial({ vertexColors: true, transparent: true, ...ADDED, depthWrite: false, side: DoubleSide });
  // A body's own light in a mapped band, as grey (linear, so the steps of the log scale read evenly once encoded).
  // `counts`: a star in a key's colours is drawn many times over its own, as an engine is (ui-contract heat-ramp.ts).
  const greys = new Map<string, MeshBasicMaterial>();
  const greyMat = (v: number | readonly [number, number, number], counts = 1) => {
    const c = typeof v === "number" ? new Color().setScalar(Math.round(Math.max(0, Math.min(1, v)) * 64) / 64) : new Color().setRGB(v[0], v[1], v[2]);
    const k = `${c.getHex()}|${counts}`;
    return greys.get(k) ?? (greys.set(k, new MeshBasicMaterial({ color: c.multiplyScalar(counts) })), greys.get(k)!);
  };
  // Pictures added as light (a star's halo): a texture per key, remade when its version changes; rows turned over.
  const pics = new Map<string, { tex: DataTexture; version: number; width: number }>();
  const picture = (key: string, version: number, t: { width: number; data: Uint8ClampedArray }) => {
    let e = pics.get(key);
    if (e && e.width !== t.width) (e.tex.dispose(), pics.delete(key), (e = undefined));
    if (!e) {
      const tex = new DataTexture(new Uint8Array(t.width * t.width * 4), t.width, t.width, RGBAFormat);
      tex.colorSpace = SRGBColorSpace;
      tex.magFilter = LinearFilter;
      tex.minFilter = LinearFilter;
      e = { tex, version: -1, width: t.width };
      pics.set(key, e);
    }
    if (e.version !== version) {
      const n = t.width;
      const dst = e.tex.image.data as Uint8Array;
      for (let j = 0; j < n; j++) dst.set(t.data.subarray((n - 1 - j) * n * 4, (n - j) * n * 4), j * n * 4);
      e.tex.needsUpdate = true;
      e.version = version;
    }
    return e.tex;
  };
  const glowMats = new Map<string, SpriteMaterial>();
  const torus = new TorusGeometry(1.8, 0.08, 6, 48);
  // A world's rings: an annulus in units of its radius, its texture's u running from the inner edge out.
  // `tex` is the profile (face-on cover in alpha, what the ring shadow reads); a ring the kernel describes is shown
  // through `look`, its pixels lit by their own depth for this sun and eye (ring-look-gpu.ts, VP-R2).
  type RingSet = { geom: RingGeometry; tex: DataTexture; mat: MeshBasicNodeMaterial; look?: ReturnType<typeof ringLookNode> };
  const ringSets = new Map<string, RingSet>();
  const zAxis = new Vector3(0, 0, 1);
  const ringSet = (r: NonNullable<GpuItem["rings"]>, id: string) => {
    const hit = ringSets.get(r.key);
    if (hit) return hit;
    const geom = new RingGeometry(r.inner, r.outer, 256, 1);
    const pos = geom.getAttribute("position");
    const uv = geom.getAttribute("uv");
    for (let v = 0; v < pos.count; v++) uv.setXY(v, (Math.hypot(pos.getX(v), pos.getY(v)) - r.inner) / (r.outer - r.inner), 0.5);
    uv.needsUpdate = true;
    const tex = new DataTexture(new Uint8Array(r.data), r.width, 1, RGBAFormat);
    tex.colorSpace = SRGBColorSpace;
    tex.magFilter = LinearFilter;
    tex.minFilter = LinearFilter;
    tex.needsUpdate = true;
    const look = r.look && ringLookNode(r.look);
    // Lit by hand (ringLight or ringLook in rings.ts), not by the scene's lights: a ring is a layer of particles, not a surface.
    // The world's shadow lies across it (gpu-shade.ts), soft at its edge by the star's disc. A kernel ring's pixels are
    // premultiplied, so the shadow darkens their colour and leaves their cover.
    const mat = new MeshBasicNodeMaterial({ transparent: true, side: DoubleSide, depthWrite: false, premultipliedAlpha: !!look });
    const t = look?.node ?? textureNode(tex, uvNode());
    mat.colorNode = vec4(t.xyz.mul(vec3(shadeOf(id).ringLight())), t.w);
    const e: RingSet = { geom, tex, mat, ...(look ? { look } : {}) };
    ringSets.set(r.key, e);
    return e;
  };
  const mats = new Map<string, MeshBasicMaterial>();
  const lineMats = new Map<string, LineBasicMaterial>();
  const mat = (c: string) => mats.get(c) ?? (mats.set(c, new MeshBasicMaterial({ color: new Color(c) })), mats.get(c)!);
  const dotMats = new Map<string, PointsNodeMaterial>();
  const dotMat = (d: GpuDots) => {
    const key = `${d.colour}|${d.glow ?? ""}`;
    const hit = dotMats.get(key);
    if (hit) return hit;
    const m = new PointsNodeMaterial({ color: new Color(d.colour), size: 1, sizeAttenuation: false });
    m.positionNode = attribute("dotAt", "vec3");
    if (d.glow !== undefined) {
      m.transparent = true;
      m.opacity = d.glow;
      Object.assign(m, ADDED);
      m.depthWrite = false;
    }
    dotMats.set(key, m);
    return m;
  };
  // Hot glow: light added to what is behind, cached by colour in steps of 1/1024.
  const addMats = new Map<string, MeshBasicMaterial>();
  const glowMat = (c: [number, number, number], both = false) => {
    const q = c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 1024));
    const k = `g|${both}|${q.join(",")}`;
    let m = addMats.get(k);
    if (!m) addMats.set(k, (m = new MeshBasicMaterial({ color: new Color(q[0]! / 1024, q[1]! / 1024, q[2]! / 1024), transparent: true, ...ADDED, depthWrite: false, side: both ? DoubleSide : FrontSide })));
    return m;
  };
  // A line at more pixels a point (screen-dots.ts `ribbon`): the same ink as `lineMat`, on a mesh.
  const ribbonMats = new Map<string, MeshBasicMaterial>();
  const ribbonMat = (c: string, over = false, opacity = 1) => {
    const key = `${c}|${over}|${opacity}`;
    return ribbonMats.get(key) ?? (ribbonMats.set(key, new MeshBasicMaterial({ color: new Color(c), side: DoubleSide, depthTest: !over, ...(opacity < 1 ? { transparent: true, opacity, depthWrite: false } : {}) })), ribbonMats.get(key)!);
  };
  const thin = (points: Vec3[]) => new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points.flat(), 3));
  const lineMat = (c: string, over = false, opacity = 1) => {
    const key = `${c}|${over}|${opacity}`;
    return lineMats.get(key) ?? (lineMats.set(key, new LineBasicMaterial({ color: new Color(c), depthTest: !over, ...(opacity < 1 ? { transparent: true, opacity, depthWrite: false } : {}) })), lineMats.get(key)!);
  };
  const washMats = new Map<string, MeshBasicMaterial>();
  const washMat = (w: GpuWash, ground: string) => {
    const key = `${ground}|${w.tints.map(([c, k]) => `${c}:${Math.round(k * 1000)}`).join("|")}`;
    const hit = washMats.get(key);
    if (hit) return hit;
    // Mixed in the page's own colours, as the flat chart's see-through inks are.
    const c = new Color(ground).convertLinearToSRGB();
    for (const [ink, share] of w.tints) c.lerp(new Color(ink).convertLinearToSRGB(), share);
    const m = new MeshBasicMaterial({ color: c.convertSRGBToLinear(), side: DoubleSide, depthWrite: false });
    if (washMats.size > 400) (washMats.forEach((x) => x.dispose()), washMats.clear());
    washMats.set(key, m);
    return m;
  };
  // Wireframe (WF1): one faceted globe (poles on z, as the true globe), its edges cached by the shared module, and
  // Flat lit's lamps made once (three keys compiled materials by its lights, so new lamps each frame rebuild them).
  const eruptEye = new Vector3(0, 0, 0);
  const wireGlobe = new SphereGeometry(1, 24, 12).rotateX(Math.PI / 2);
  let wireLamps: { at: string; lamps: ReturnType<typeof wireLights> } | null = null;
  const wireShapes = new Map<string, { version: number | string; geo: BufferGeometry; edges: BufferGeometry }>();
  type DrawArgs = Parameters<Gpu["draw"]>[0];
  const drawWire = (o: DrawArgs, w: WireDraw) => {
    const ground = o.ground;
    if (w.look === "flat-lit") {
      const at = String(w.light ?? "");
      if (!wireLamps || wireLamps.at !== at) wireLamps = { at, lamps: wireLights(w.light) };
      for (const l of wireLamps.lamps) scene.add(l);
    }
    // A globe's size on screen in pixels (Vector spots its corners only where they read apart: about 40 pixels across).
    const px = (it: GpuItem) => (o.ortho ? (it.radius * o.height) / o.ortho.height : (it.radius / Math.max(1e-9, Math.hypot(it.rel[0], it.rel[1], it.rel[2]))) * (o.height / 2 / Math.tan(o.fovY / 2)));
    for (const it of o.items) {
      const g = wireMesh(it.mesh ? meshGeom(it.mesh) : wireGlobe, w.look, it.colour, ground, { spots: px(it) >= VECTOR_SPOTS_FROM_PX });
      g.position.set(it.rel[0], it.rel[1], it.rel[2]);
      g.scale.setScalar(it.radius);
      if (it.frame) {
        const [x, y, z] = it.frame;
        g.quaternion.setFromRotationMatrix(turned.makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z)));
      } else if (it.pole) g.quaternion.setFromUnitVectors(zAxis, new Vector3(...it.pole).normalize());
      if (it.stretch) g.scale.set(it.radius * it.stretch[0], it.radius * it.stretch[1], it.radius * it.stretch[2]);
      else if (it.flatten) {
        const f = flattenScale(it.flatten);
        g.scale.set(it.radius * f.equator, it.radius * f.equator, it.radius * f.pole);
      }
      scene.add(g);
      // Rings: their edges, two circles in the ring plane (the chart's torus where the kernel gives no profile).
      if (it.rings || it.ring) {
        const n = it.rings?.normal ?? it.pole ?? [0, 0, 1];
        const edges = it.rings ? [it.rings.inner, it.rings.outer] : [1.4, 1.9];
        const q = new Quaternion().setFromUnitVectors(zAxis, new Vector3(n[0], n[1], n[2]).normalize());
        const circle = (r: number): Vec3[] => Array.from({ length: 96 }, (_, i) => {
          const v = new Vector3(Math.cos((i / 96) * 2 * Math.PI) * r, Math.sin((i / 96) * 2 * Math.PI) * r, 0).applyQuaternion(q);
          return [it.rel[0] + v.x * it.radius, it.rel[1] + v.y * it.radius, it.rel[2] + v.z * it.radius];
        });
        scene.add(wireLines(edges.map(circle), w.look, it.colour, ground, true));
      }
    }
    for (const sh of w.shapes ?? []) {
      let e = wireShapes.get(sh.key);
      if (!e || e.version !== sh.version) {
        if (e) (disposeWireEdges(e.geo), e.geo.dispose(), e.edges.dispose());
        const geo = new BufferGeometry();
        geo.setAttribute("position", new Float32BufferAttribute(sh.positions, 3));
        geo.setIndex(Array.from(sh.index));
        geo.computeVertexNormals();
        const seg: number[] = [];
        for (const l of sh.lines) for (let i = 0; i + 1 < l.length; i++) seg.push(...l[i]!, ...l[i + 1]!);
        const edges = new BufferGeometry();
        edges.setAttribute("position", new Float32BufferAttribute(seg, 3));
        wireShapes.set(sh.key, (e = { version: sh.version, geo, edges }));
      }
      const g = wireMesh(e.geo, w.look, sh.colour, ground, { edges: e.edges });
      g.position.set(sh.at[0], sh.at[1], sh.at[2]);
      scene.add(g);
    }
    for (const ring of o.rings) scene.add(wireLines([ring.points], w.look, ring.colour, ground));
    for (const set of w.lines ?? []) if (set.lines.length) scene.add(wireLines(set.lines, w.look, set.colour, ground, false, set.spots));
    for (const d of o.dots ?? []) scene.add(wireDots(d.points, w.look, d.colour, d.size ?? 1));
  };
  return {
    backend,
    get gpuMs() {
      return card.ms;
    },
    builds,
    draw(o, late) {
      const detail = Math.max(16, Math.min(256, Math.round(o.sphere_detail ?? 64)));
      if (detail !== globeDetail) {
        globe.dispose();
        globe = new SphereGeometry(1, detail, Math.max(8, detail >> 1)).rotateX(Math.PI / 2);
        globeDetail = detail;
      }
      scene.clear();
      // Space is black in the true look: a physical choice, not a theme colour.
      // A clear backdrop (a globe over the page) draws on nothing; the canvas must have been made with `alpha`.
      scene.background = o.clear && !o.wire ? null : new Color(o.wire ? wireGround(o.wire.look, o.ground) : (o.light && !o.light.ground) || o.space ? 0x000000 : o.ground);
      if (o.clear && !o.wire) renderer.setClearColor(0x000000, 0);
      // Dots and lines one point of the page across, whatever the picture is drawn at: a dot's size in drawn pixels, and
      // a line's width as the eye sees it (0: one drawn pixel is a point, and a plain line is that wide).
      const dot_px = dotPx(o.ratio ?? 1, Math.max(0.25, Math.min(1, o.finish?.render_scale ?? 1)));
      const wide = (o.ratio ?? 1) > 1 ? (o.ratio! * (o.ortho ? o.ortho.height : 2 * Math.tan(o.fovY / 2))) / Math.max(1, o.height) : 0;
      if (o.wire) drawWire(o, o.wire);
      else {
      if (o.light) {
        // The star lights its worlds with no fall-off across the frame (the distances are drawn on a log scale);
        // no fill unless the view names one (an illustrative style): True's night sides are as dark as they are.
        // The same light objects every draw: three keys its compiled materials by the lights' ids, so new lights
        // each frame rebuilt every lit material on every frame.
        if (o.light.at) {
          lamps.point.position.set(o.light.at[0], o.light.at[1], o.light.at[2]);
          scene.add(lamps.point);
        } else if (o.light.from) {
          lamps.sun.position.set(o.light.from[0], o.light.from[1], o.light.from[2]);
          lamps.sun.intensity = STAR_LIGHT * (o.light.left ?? 1);
          (o.light.mirrors ?? []).forEach((m, i) => {
            const lamp = (mirrorLamps[i] ??= new DirectionalLight(0xffffff, 0));
            lamp.position.set(m.from[0], m.from[1], m.from[2]);
            lamp.intensity = STAR_LIGHT * m.share;
            scene.add(lamp);
          });
          scene.add(lamps.sun);
        }
        if (o.light.ambient) {
          lamps.ambient.intensity = o.light.ambient;
          scene.add(lamps.ambient);
        }
      }
      for (const it of o.items) {
        if (o.light && it.face && it.roche) {
          const rm = kept.mesh(rocheGeom(it.roche), rocheMat(it.face));
          rm.position.set(it.rel[0], it.rel[1], it.rel[2]);
          rm.scale.setScalar(it.radius);
          if (it.frame) {
            const [x, y, z] = it.frame;
            rm.quaternion.setFromRotationMatrix(turned.makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z)));
          }
          scene.add(rm);
          continue;
        }
        if (o.light && it.face) {
          const sp = kept.sprite(faceMat(it.face));
          sp.position.set(it.rel[0], it.rel[1], it.rel[2]);
          sp.scale.setScalar((2 * it.radius) / it.face.disc);
          scene.add(sp);
          continue;
        }
        const lit = !!o.light && !it.shines && it.emit === undefined;
        // On screen: the disc's width in pixels (perspective; the ortho view's from its width).
        const dist = Math.hypot(it.rel[0], it.rel[1], it.rel[2]);
        const disc_px = o.ortho ? (2 * it.radius * o.width) / o.ortho.width : dist > it.radius ? (it.radius / dist / Math.tan(o.fovY / 2)) * o.height : o.height;
        const toStarOf = (): Vec3 => (o.light!.at ? [o.light!.at[0] - it.rel[0], o.light!.at[1] - it.rel[1], o.light!.at[2] - it.rel[2]] : (o.light!.from ?? [0, 0, 1]));
        if (lit) {
          const rs = it.rings ? ringSet(it.rings, it.id) : null;
          shadeOf(it.id).set({ rel: it.rel, radius: it.radius, toStar: toStarOf(), ...(it.shade ? { shade: it.shade } : {}), rings: rs && it.rings ? { normal: it.rings.normal, inner: it.rings.inner, outer: it.rings.outer, tex: rs.tex } : null, glint: it.glint ?? null });
        }
        // What a world wears is made for its size in points: a picture drawn sharper at rest never bakes or reads its
        // ground again, only draws it on more pixels.
        const disc_pt = disc_px / Math.max(1, o.ratio ?? 1);
        const surfaceMat = lit && it.surface?.texture.faces ? bakedMat(it, disc_pt) : null;
        const m =
          it.chart && it.mesh
            ? kept.mesh(chartGeom(it.id, it.mesh, it.chart), chartMat(it.id, it.chart))
            : kept.mesh(it.mesh ? meshGeom(it.mesh) : o.light || it.frame ? globeFor(disc_px, dist, it.radius) : limbSegments(disc_px) <= 32 ? sphere : globeFor(disc_px, dist, it.radius), it.emit !== undefined ? greyMat(it.emit, o.finish?.mapped && it.shines ? HEAT_COUNTS : 1) : lit ? (surfaceMat ?? litMat(it)) : mat(it.colour));
        m.position.set(it.rel[0], it.rel[1], it.rel[2]);
        m.scale.setScalar(it.radius);
        if (it.frame) {
          const [x, y, z] = it.frame;
          m.quaternion.setFromRotationMatrix(turned.makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z)));
        } else if (it.flatten && it.pole) m.quaternion.setFromUnitVectors(zAxis, new Vector3(...it.pole).normalize());
        if (it.stretch) {
          // A locked moon (P10b): longest toward its host on its own x, shortest along its pole on z, the volume kept.
          if (!it.frame && it.pole && it.toward) {
            const [x, y, z] = towardBasis(it.pole, it.toward);
            m.quaternion.setFromRotationMatrix(turned.makeBasis(new Vector3(...x), new Vector3(...y), new Vector3(...z)));
          }
          m.scale.set(it.radius * it.stretch[0], it.radius * it.stretch[1], it.radius * it.stretch[2]);
        } else if (it.flatten) {
          // The globe's poles are on its own z: shorter along it, wider round it, the volume kept.
          const s = flattenScale(it.flatten);
          m.scale.set(it.radius * s.equator, it.radius * s.equator, it.radius * s.pole);
        }
        scene.add(m);
        if (lit) worlds.set(m, it.colour);
        // PQ0: what ground this world wants at its size on screen, and which way it is seen from, in its own frame
        // (the face pictures turn with the mesh), for the finer-ground reader.
        // A lit world with no faces yet is noted too (have -1), so its first face is read in order of size.
        const fc = surfaceMat ? it.surface?.texture.faces : undefined;
        if (lit && !it.mesh && dist > 0) {
          const t = new Vector3(-it.rel[0] / dist, -it.rel[1] / dist, -it.rel[2] / dist).applyQuaternion(m.quaternion.clone().invert());
          const have = fc ? Math.max(0, ...fc.faces.map((f) => f?.level ?? 0)) : -1;
          noteGroundWant({ id: it.id, disc_px: disc_pt, level: levelFor(faceSize(disc_pt, ladderTier)), have, toward: [t.x, t.y, t.z], at: performance.now() });
        }
        // A hot world's own light: a second skin added over the globe (hot-glow.ts).
        if (o.light && it.glow && Math.max(...it.glow) > 0) {
          const gm = kept.mesh(m.geometry, glowMat(it.glow));
          gm.scale.setScalar(1.0005);
          m.add(gm);
        }
        // OB1: the decks stand in the air at their own height, so they are drawn after its shell and lay over themselves
        // only the air above them; where a haze hangs over them (no `above`), or there is no air, they go under it all.
        const airOver = o.light && it.air && !it.shines && it.emit === undefined ? it.air : null;
        if (airOver && !shells.has(airOver.key)) shells.set(airOver.key, makeAirShell(airOver.shape, airOver.luts));
        if (lit && it.clouds?.texture.decks) {
          const stands = airOver?.shape.above ? { shape: airOver.shape, shell: shells.get(airOver.key)! } : null;
          const dm = kept.mesh(globeFor(disc_px, dist, it.radius), deckMat(`${it.clouds.key}|decks`, it.clouds.texture.decks, it.clouds.next ?? null, it.clouds.time, it.id, stands));
          dm.position.copy(m.position);
          dm.quaternion.copy(m.quaternion);
          dm.scale.copy(m.scale).multiplyScalar(CLOUD_LIFT);
          dm.renderOrder = stands ? 1.25 : 0.25;
          scene.add(dm);
          dress.set(dm, { of: m, what: "clouds" });
        }
        if (lit && it.clouds?.texture.filter) {
          const fm = kept.mesh(globeFor(disc_px, dist, it.radius), filterMat(it.clouds, it.clouds.texture.filter));
          fm.position.copy(m.position);
          fm.quaternion.copy(m.quaternion);
          fm.scale.copy(m.scale).multiplyScalar(CLOUD_LIFT);
          fm.renderOrder = 0.5;
          scene.add(fm);
          dress.set(fm, { of: m, what: "shadow" });
        }
        if (lit && it.clouds) {
          const cm = kept.mesh(globeFor(disc_px, dist, it.radius), cloudMat(it.clouds, it.id));
          cm.position.copy(m.position);
          cm.quaternion.copy(m.quaternion);
          cm.scale.copy(m.scale).multiplyScalar(CLOUD_LIFT);
          cm.renderOrder = 1;
          scene.add(cm);
          dress.set(cm, { of: m, what: "clouds" });
        }
        if (o.light && airOver) {
          const sh = shells.get(airOver.key)!;
          const toStar: Vec3 = o.light.at ? [o.light.at[0] - it.rel[0], o.light.at[1] - it.rel[1], o.light.at[2] - it.rel[2]] : (o.light.from ?? [0, 0, 1]);
          // The point light's strength (3), as the lit globe gets.
          // The shell wears the globe's turn and stretch (a giant's flattening, a locked moon's stretch): a round shell
          // left a giant's bulging equator poking through its air (issue 1236, second pass).
          // Under an orthographic camera (the Body screen, the card) every ray runs along the view, not out from the origin.
          sh.set(it.rel, it.radius, toStar, STAR_LIGHT, m.quaternion, [m.scale.x / it.radius, m.scale.y / it.radius, m.scale.z / it.radius], o.ortho ? o.forward : null);
          const am = kept.mesh(globeFor(disc_px, dist, it.radius), sh.material);
          am.position.copy(m.position);
          am.quaternion.copy(m.quaternion);
          am.scale.copy(m.scale).multiplyScalar(sh.top);
          airGaps.push(dist - Math.max(am.scale.x, am.scale.y, am.scale.z));
          am.renderOrder = 1;
          scene.add(am);
          dress.set(am, { of: m, what: "air" });
        }
        if (o.light && it.aurora && !it.shines && it.emit === undefined) {
          let au = auroras.get(it.aurora.key);
          if (!au) auroras.set(it.aurora.key, (au = makeAurora()));
          const t = o.light.at ? [o.light.at[0] - it.rel[0], o.light.at[1] - it.rel[1], o.light.at[2] - it.rel[2]] : (o.light.from ?? [0, 0, 1]);
          const tl = Math.hypot(t[0]!, t[1]!, t[2]!) || 1;
          au.set(it.aurora.draw, [t[0]! / tl, t[1]! / tl, t[2]! / tl], auroraTurn(it, it.aurora.pole), it.rel);
          scene.add(au.group);
        }
        if (o.light && it.eruptions && !it.shines) {
          let er = eruptions.get(it.id);
          if (!er) eruptions.set(it.id, (er = makeEruptions()));
          const t = toStarOf();
          const shade = it.shade;
          m.updateMatrix();
          er.set(it.eruptions.draw, {
            stand: m.matrix,
            // Under an orthographic camera the eye stands far back along the view.
            eye: o.ortho ? new Vector3(...o.forward).multiplyScalar(-1e3 * it.radius).add(m.position) : eruptEye,
            toStar: new Vector3(...t),
            lit: shade ? (at) => starLightAt(new Vector3(...at).applyQuaternion(m.quaternion).toArray(), t, shade) : () => [1, 1, 1],
            px_per_rad: o.ortho ? (1e3 * it.radius * o.height) / o.ortho.height : o.height / 2 / Math.tan(o.fovY / 2),
            ...(it.eruptions.heat ? { heat: it.eruptions.heat } : {}),
          });
          scene.add(er.group);
        }
        if (o.light && it.rings) {
          const rs = ringSet(it.rings, it.id);
          const n = it.rings.normal;
          const toLight: Vec3 = o.light.at ? [o.light.at[0] - it.rel[0], o.light.at[1] - it.rel[1], o.light.at[2] - it.rel[2]] : (o.light.from ?? [0, 0, 1]);
          const toEye: Vec3 = [-it.rel[0], -it.rel[1], -it.rel[2]];
          // The point light's strength (3) over π, as a lit world's diffuse surface gets.
          if (rs.look) {
            rs.look.set(n, toLight, toEye);
            shadeOf(it.id).uRingScale.value = (3 / Math.PI) * RING_LOOK_SCALE;
          } else shadeOf(it.id).uRingScale.value = (3 / Math.PI) * ringLight(n, toLight, toEye);
          const rm = kept.mesh(rs.geom, rs.mat);
          rm.position.copy(m.position);
          rm.scale.setScalar(it.radius);
          rm.quaternion.copy(new Quaternion().setFromUnitVectors(zAxis, new Vector3(it.rings.normal[0], it.rings.normal[1], it.rings.normal[2]).normalize()));
          scene.add(rm);
        }
        if (it.ring && !(o.light && it.rings)) {
          const r = kept.mesh(torus, mat(it.colour));
          r.position.copy(m.position);
          r.scale.setScalar(it.radius);
          scene.add(r);
        }
      }
      // Once a frame, when every world in it has asked for its own: trimmed as each one asked, a small world threw out
      // the large one drawn beside it, which was then made again, 400 MB, every frame.
      baker.trim(Math.min(BAKE_BUDGET[ladderTier], cardNow().bakes));
      for (const [i, w] of (o.washes ?? []).entries()) {
        const m = kept.mesh(washShape(w), washMat(w, o.ground));
        m.userData.dots = true;
        m.renderOrder = i - 1e4;
        scene.add(m);
      }
      for (const ring of o.rings) {
        const line = wide ? kept.mesh(ribbon(ring.points, wide, o.ortho ? o.forward : undefined), ribbonMat(ring.colour, ring.over, ring.opacity ?? 1)) : kept.line(thin(ring.points), lineMat(ring.colour, ring.over, ring.opacity ?? 1));
        line.userData.dots = true;
        if (ring.over) line.renderOrder = 1;
        scene.add(line);
      }
      for (const it of o.items) {
        const g = it.halo;
        if (!g) continue;
        const tex = picture(g.key, g.version, g.texture);
        let m = glowMats.get(g.key);
        if (!m) glowMats.set(g.key, (m = new SpriteMaterial({ map: tex, transparent: true, ...ADDED, depthWrite: false })));
        m.map = tex;
        m.rotation = g.roll ?? 0;
        const sp = kept.sprite(m);
        sp.position.set(it.rel[0], it.rel[1], it.rel[2]);
        sp.scale.setScalar(2 * g.radius);
        scene.add(sp);
      }
      for (const c of clouds.objects(o.lightClouds ?? [], dot_px)) scene.add(c);
      for (const d of o.dots ?? []) {
        const dm = dotMat(d);
        dm.size = dot_px;
        scene.add(dotSprite({ dotAt: Float32Array.from(d.points.flat()) }, dm, (g) => kept.sprite(dm, g)));
      }
      for (const fl of o.flows ?? []) {
        if (!fl.width || !fl.normal || fl.points.length < 2) {
          const l = wide ? kept.mesh(ribbon(fl.points, wide, o.ortho ? o.forward : undefined), glowMat(fl.colour, true)) : kept.line(thin(fl.points), flowMat(fl.colour));
          l.userData.dots = true;
          scene.add(l);
          continue;
        }
        const g = new BufferGeometry();
        // One band facing the eye (the camera at the origin of these points), as wide as the stream, its light across it
        // as the depth of gas the eye looks through a round column: sqrt(1 - x²) of its middle's, fading to nothing at
        // its edges. Seen end-on it shortens to its own width, as a tube would.
        const h = fl.width / 2;
        const ACROSS = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
        const pos: number[] = [];
        const col: number[] = [];
        const idx: number[] = [];
        const m = ACROSS.length;
        for (let i = 0; i < fl.points.length; i++) {
          const p = fl.points[i]!;
          const q = fl.points[Math.min(fl.points.length - 1, i + 1)]!;
          const r = fl.points[Math.max(0, i - 1)]!;
          const t = new Vector3(q[0] - r[0], q[1] - r[1], q[2] - r[2]).normalize();
          const toEye = new Vector3(-p[0], -p[1], -p[2]).normalize();
          let side = new Vector3().crossVectors(t, toEye);
          if (side.lengthSq() < 1e-12) side = new Vector3(...fl.normal);
          side.normalize();
          for (const x of ACROSS) {
            pos.push(p[0] + side.x * h * x, p[1] + side.y * h * x, p[2] + side.z * h * x);
            const depth = Math.sqrt(Math.max(0, 1 - x * x));
            col.push(fl.colour[0] * depth, fl.colour[1] * depth, fl.colour[2] * depth);
          }
          if (i < fl.points.length - 1) {
            for (let k = 0; k < m - 1; k++) {
              const a = i * m + k;
              idx.push(a, a + m, a + 1, a + 1, a + m, a + m + 1);
            }
          }
        }
        g.setAttribute("position", new Float32BufferAttribute(pos, 3));
        g.setAttribute("color", new Float32BufferAttribute(col, 3));
        g.setIndex(idx);
        const band = kept.mesh(g, discMat);
        band.userData.dots = true;
        scene.add(band);
      }
      for (const dc of o.discs ?? []) {
        // Rings from the inner edge out, each its own colour; the annulus in the orbit's plane.
        const n = dc.colours.length / 3;
        const seg = 96;
        const pos: number[] = [];
        const col: number[] = [];
        const idx: number[] = [];
        const z = new Vector3(...dc.normal).normalize();
        const u = new Vector3().crossVectors(z, Math.abs(z.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).normalize();
        const v = new Vector3().crossVectors(z, u);
        for (let i = 0; i <= n; i++) {
          const r = dc.inner * (dc.outer / Math.max(dc.inner, 1e-12)) ** (i / n);
          const ci = Math.min(n - 1, i);
          for (let j = 0; j < seg; j++) {
            const a = (j / seg) * 2 * Math.PI;
            pos.push(dc.rel[0] + (u.x * Math.cos(a) + v.x * Math.sin(a)) * r, dc.rel[1] + (u.y * Math.cos(a) + v.y * Math.sin(a)) * r, dc.rel[2] + (u.z * Math.cos(a) + v.z * Math.sin(a)) * r);
            col.push(dc.colours[3 * ci]!, dc.colours[3 * ci + 1]!, dc.colours[3 * ci + 2]!);
            if (i < n) {
              const p = i * seg + j;
              const q = i * seg + ((j + 1) % seg);
              idx.push(p, p + seg, q, q, p + seg, q + seg);
            }
          }
        }
        const g = new BufferGeometry();
        g.setAttribute("position", new Float32BufferAttribute(pos, 3));
        g.setAttribute("color", new Float32BufferAttribute(col, 3));
        g.setIndex(idx);
        const band = kept.mesh(g, discMat);
        band.userData.dots = true;
        scene.add(band);
      }
      if (o.stars && !o.ortho) {
        // One drawn pixel's angle: drawn smaller than the view (the tier's render scale), each spans more sky.
        // Drawn at more pixels a point of the page, a star stays that point across and as bright.
        starDot.size(dot_px);
        const pixel = dotAngle(o.fovY / Math.max(1, o.height), o.ratio ?? 1, Math.max(0.25, Math.min(1, o.finish?.render_scale ?? 1)));
        const k = (Math.PI / (pixel * pixel)) * (o.stars.gain ?? 1);
        const sig = `${o.stars.key}|${k}|${o.stars.version ?? ""}`;
        if (sig !== starSig) {
          if (!starSig.startsWith(`${o.stars.key}|`)) {
            // Far out along each direction, inside the camera's far plane: behind every body, never in front.
            const pos = new Float32Array(o.stars.dirs.length);
            for (let i = 0; i < pos.length; i++) pos[i] = o.stars.dirs[i]! * 9e3;
            setDots(starPoints, { dotAt: pos });
          }
          const col = new Float32Array(o.stars.share.length);
          // A long exposure clips each star at a few times white, as a photograph's sensor fills: lifted, the nearest
          // bright stars would otherwise outshine the system's own star and glare over it.
          const cap = (o.stars.gain ?? 1) > 1 ? LONG_CLIP : Infinity;
          const wt = o.stars.weight;
          for (let i = 0; i < col.length; i++) col[i] = Math.min(cap, o.stars.share[i]! * k) * (wt ? (wt[(i / 3) | 0] ?? 1) : 1);
          setDots(starPoints, { light: col });
          starSig = sig;
        }
        for (const m of [starPoints, domeMesh]) o.stars.lies ? liesAs(m.quaternion, o.stars.lies) : m.quaternion.identity();
        scene.add(starPoints);
        const dome = o.stars.dome;
        if (dome) {
          if (dome.key !== domeKey) {
            let max = 0;
            for (let i = 0; i < dome.data.length; i++) if ((i & 3) !== 3 && dome.data[i]! > max) max = dome.data[i]!;
            domeScale = max > 0 ? max : 1;
            const half = new Uint16Array(dome.data.length);
            for (let i = 0; i < half.length; i++) half[i] = DataUtils.toHalfFloat((i & 3) === 3 ? 1 : dome.data[i]! / domeScale);
            const tex = new DataTexture(half, dome.width, dome.height, RGBAFormat, HalfFloatType);
            tex.magFilter = LinearFilter;
            tex.minFilter = LinearFilter;
            tex.wrapS = RepeatWrapping;
            tex.needsUpdate = true;
            domeMat.map?.dispose();
            domeMat.map = tex;
            domeMat.needsUpdate = true;
            domeKey = dome.key;
          }
          domeMat.color.setScalar(domeScale * (o.stars.dome_gain ?? o.stars.gain ?? 1) * (o.stars.dome_weight ?? 1));
          uDomeToe.value = o.stars.dome_shown && o.finish && !o.finish.stretch && toneChoice() === "neutral" ? (o.finish.exposure ?? 1) : 0;
          scene.add(domeMesh);
        }
      }
      }
      const cam = o.ortho ? flat : camera;
      if (o.ortho) {
        flat.left = -o.ortho.width / 2;
        flat.right = o.ortho.width / 2;
        flat.top = o.ortho.height / 2;
        flat.bottom = -o.ortho.height / 2;
        flat.near = o.ortho.near;
        flat.far = o.ortho.far;
      } else {
        camera.fov = (o.fovY * 180) / Math.PI;
        camera.near = o.builts && !o.wire ? nearUnderAir(o.near ?? 1e-3, airGaps) : (o.near ?? 1e-3);
        camera.far = o.far ?? 1e4;
        camera.aspect = o.width / Math.max(1, o.height);
      }
      cam.position.set(0, 0, 0);
      cam.up.set(o.up[0], o.up[1], o.up[2]);
      cam.lookAt(new Vector3(o.forward[0], o.forward[1], o.forward[2]));
      // A sub-pixel shift of the projection for the running mean at rest; cleared otherwise.
      // The line of sight moved off the middle (stage/project.ts `centre`): the picture slides, the field stays.
      const jx = (o.jitter?.[0] ?? 0) + ((o.centre?.[0] ?? 0.5) - 0.5) * o.width;
      const jy = (o.jitter?.[1] ?? 0) - ((o.centre?.[1] ?? 0.5) - 0.5) * o.height;
      if (jx !== 0 || jy !== 0) cam.setViewOffset(o.width, o.height, -jx, jy, o.width, o.height);
      else cam.clearViewOffset();
      cam.updateProjectionMatrix();
      let short = false;
      if (o.forms?.length && !o.wire && !o.ortho) {
        const near: GpuHull[] = [];
        const plain = o.forms.map((f) => {
          const h = hullsOf(f);
          near.push(...h.hulls);
          return h.instead.length ? { ...f, instead: h.instead } : f;
        });
        (forms ??= createForms()).add(scene, plain);
        const tables = o.forms.find((f) => f.hull)?.hull?.tables;
        if (near.length && tables) {
          camera.updateMatrixWorld();
          (hulls ??= createHulls(tables, backend)).set(near, o.height / 2 / Math.tan(o.fovY / 2), camera);
          scene.add(hulls.group);
          short = hulls.counts.short;
        } else if (hulls) (hulls.dispose(), (hulls = null));
      } else {
        if (forms) (forms.dispose(), (forms = null));
        if (hulls) (hulls.dispose(), (hulls = null));
      }
      let crafts = false;
      if (o.builts && !o.wire && !o.ortho) {
        camera.updateMatrixWorld();
        const b = (spaceBuilt ??= createSpaceBuilt(renderer, backend));
        if (b.set(o.builts.things, camera.near, o.height / 2 / Math.tan(o.fovY / 2), camera, o.builts.world)) (scene.add(b.group), (crafts = true));
      } else if (spaceBuilt) (spaceBuilt.dispose(), (spaceBuilt = null));
      // Only when it changes: setting a canvas's size, even to what it is, has the browser make its pictures anew.
      const [w, h] = [Math.floor(o.width * renderer.getPixelRatio()), Math.floor(o.height * renderer.getPixelRatio())];
      if (canvas.width !== w || canvas.height !== h) renderer.setSize(o.width, o.height, false);
      let came = "drawn" as "drawn" | "bare" | "part" | "held";
      const standIn = (missed: ReadonlySet<Object3D>) => {
        came = [...missed].every((x) => dress.has(x)) ? "bare" : "part";
        let put = false;
        if (late === "stand-in")
          for (const x of missed) {
            const c = worlds.get(x);
            const on = dress.get(x);
            // A world whose ground is not ready is a plain ball, bare; one whose clouds are not ready yet is drawn
            // without their shadow too, which alone would darken its ground.
            if (c !== undefined) (x as Mesh).material = plain(c);
            else if (on?.what !== "clouds") continue;
            const of = on?.of ?? x;
            for (const [part, d] of dress) if (d.of === of && (c !== undefined || d.what === "shadow")) part.visible = false;
            put = true;
          }
        return put ? ("again" as const) : ("show" as const);
      };
      if (o.finish && !o.wire) {
        turnAuroraGrain(o.finish.accumulate);
        const shown = (finish ??= startFinish(renderer)).render(scene, cam, { ...(late ? { late: standIn } : {}), ...(o.clear ? { clear: true } : {}), exposure: o.finish.exposure ?? 1, stretch: o.finish.stretch, ...(o.finish.print !== undefined ? { print: o.finish.print } : {}), ...(o.finish.grade ? { grade: o.finish.grade } : {}), ...(o.finish.soft ? { soft: o.finish.soft } : {}), ...(o.finish.mapped ? { mapped: true } : {}), ...(o.finish.behind ? { behind: o.finish.behind } : {}), pixel_deg: o.ortho ? 0 : (o.fovY * 180) / Math.PI / Math.max(1, o.height), glare: !o.ortho && o.finish.glare !== false, rungs: o.finish.rungs, glare_scale: o.finish.glare_scale, render_scale: o.finish.render_scale, samples: crafts && !o.finish.plain_edges ? EDGE_LOOKS : 1, accumulate: o.finish.accumulate });
        if (!shown) came = "held";
        // A canvas with nothing on it yet has no last picture to keep: plain balls stand there until the finish is built.
        if (!shown && !pictured && late === "stand-in" && worlds.size) {
          const hidden: Object3D[] = [];
          scene.traverse((x) => {
            const c = worlds.get(x);
            if (c !== undefined) (x as Mesh).material = plain(c);
            else if (x.visible && (x instanceof Mesh || x instanceof Line || x instanceof Points || x instanceof Sprite)) hidden.push(x);
          });
          for (const x of hidden) x.visible = false;
          renderer.render(scene, cam);
          for (const x of hidden) x.visible = true;
          came = "part";
        }
      } else renderer.render(scene, cam);
      // More of a hull's blocks are still to be worked out: ask for another frame.
      if (short && came === "drawn") came = "part";
      if (came !== "held") pictured = true;
      card.drawn();
      // Lines, dots and Vector's spots are built each frame: let their geometry go (the shapes the module keeps stay).
      scene.traverse((x) => (x instanceof Line || x instanceof Points || ((x instanceof Sprite || x instanceof Mesh) && (x.userData.wireSpots || x.userData.dots))) && x !== starPoints && !x.userData[WIRE_KEEP] && !x.userData.lightCloud && x.geometry.dispose());
      // The wireframe's shapes are its own, new each frame: those of the frame before go once this one has been drawn, so
      // that what they share with it is never made again.
      if (o.wire) {
        for (const x of wired) letGo(x);
        wired = [];
        scene.traverse((x) => (x instanceof Line || x instanceof Points || x instanceof Sprite || x instanceof Mesh) && wired.push(x));
      }
      kept.drawn();
      worlds.clear();
      dress.clear();
      airGaps.length = 0;
      return came;
    },
    dispose() {
      kept.dispose();
      for (const x of wired) letGo(x);
      plains.forEach((m) => m.dispose());
      spaceBuilt?.dispose();
      forms?.dispose();
      hulls?.dispose();
      sphere.dispose();
      wireGlobe.dispose();
      wireShapes.forEach((e) => (e.geo.dispose(), e.edges.dispose()));
      globe.dispose();
      fineGlobe.dispose();
      torus.dispose();
      textures.forEach((t) => t.dispose());
      shells.forEach((x) => x.dispose());
      auroras.forEach((x) => x.dispose());
      eruptions.forEach((x) => x.dispose());
      cloudMats.forEach((m) => m.dispose());
      filterMats.forEach((m) => m.dispose());
      deckMats.forEach((e) => e.m.dispose());
      meshGeoms.forEach((g) => g.dispose());
      chartGeoms.forEach((e) => e.g.dispose());
      chartMats.forEach((e) => e.m.dispose());
      faces.forEach((e) => (e.tex.dispose(), e.mat.dispose()));
      litMats.forEach((m) => m.dispose());
      rolls.forEach((r) => r.dispose());
      baker.dispose();
      mats.forEach((m) => m.dispose());
      greys.forEach((m) => m.dispose());
      pics.forEach((e) => e.tex.dispose());
      glowMats.forEach((m) => m.dispose());
      ringSets.forEach((e) => (e.geom.dispose(), e.tex.dispose(), e.look?.dispose(), e.mat.dispose()));
      lineMats.forEach((m) => m.dispose());
      washMats.forEach((m) => m.dispose());
      ribbonMats.forEach((m) => m.dispose());
      dotMats.forEach((m) => m.dispose());
      addMats.forEach((m) => m.dispose());
      finish?.dispose();
      clouds.dispose();
      starPoints.geometry.dispose();
      starMat.dispose();
      domeMat.map?.dispose();
      domeMat.dispose();
      domeMesh.geometry.dispose();
    },
  };
}
