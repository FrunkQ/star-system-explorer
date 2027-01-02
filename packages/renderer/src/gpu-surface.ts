// The ground at eye height on the GPU (SL1): the kernel's terrain round a landing site as meshes in the site's
// frame (metres, x east, y north, z up), a sky dome, sunlight dimmed by the air, and aerial perspective (the air
// between the eye and far ground scatters light in and dims the ground behind it). GU1: all three read the shared sky
// tables (air-luts.ts, Hillaire 2020) with the dust and haze in the air at the site (ground-air.ts, whose processor
// twin of this march the tests hold to the kernel's air); the closed form of surface-sky.ts stays for the canvas tier. One TSL source: WGSL on WebGPU, GLSL on WebGL2. The camera sits at the
// origin and the meshes are moved by −eye, so the GPU only sees numbers within the patch (rendering rule 3).
//
// Three looks: "true" (the light as it is, tone-mapped), "3d" (the same ground as a diagram: shaded relief in the
// chart's colours with contour lines), "wireframe" (the mesh's edges on the chart's ground).
//
// A layer of the world stage (step D): the stage makes the canvas's renderer (with a logarithmic depth buffer, which
// holds a pebble at 5 cm and the far ring 300 km off in one frame), sizes it, runs the frames, places the quality and
// sharpens at rest; this is the ground's scene on it.
import { corner, faceDepth, placeOnFace, pulledDepth } from "./corner.ts";
import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, CubeCamera, Group, Matrix4, LineSegments, LinearSRGBColorSpace, Mesh, NoToneMapping, PerspectiveCamera, Scene, SphereGeometry, SRGBColorSpace, Vector3, Vector4, ClampToEdgeWrapping, RepeatWrapping, InterleavedBuffer, InterleavedBufferAttribute, DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, type Object3D, type Sprite, Vector2 } from "three";
import { startFinish, type Finish } from "./finish.ts";
import { dotAngle, dotPx, dotSprite, roundDots, setDots } from "./screen-dots.ts";
import { createGroundWorlds, MOST_WORLDS, type DrawnWorld } from "./gpu-ground-worlds.ts";
import { ECLIPSE_ROWS, type EclipseLight } from "./ground-worlds.ts";
import { CubeRenderTarget, LineBasicNodeMaterial, MeshBasicNodeMaterial, PointsNodeMaterial, type Node } from "three/webgpu";
import type { StageDevice } from "./stage/stage.ts";
import { coarserGrid, vectorSpotColour, VECTOR_SPOT_PX, flatLitFill, FLAT_LIT_AMBIENT, wireColour, cellsOf, WIRE_COVERS, wireGround, wireQuadEdges, type WireLook } from "./wire-look.ts";
import { inSlices, pictureTime, wireStride, type Grade } from "../../ui-contract/src/index.ts";
import { createSeaSky, nearly } from "./gpu-sea-sky.ts";
import { GLINT_FALLBACK } from "./eclipse.ts";
import { makeAuroraSky, type AuroraSkyGpu } from "./gpu-aurora-sky.ts";
import { auroraInAir, toSite, type AuroraSky } from "./aurora.ts";
import { makeEruptions, type EruptionGpu } from "./gpu-eruptions.ts";
import type { EruptionDraw } from "./eruptions.ts";
import { STAR_LIGHT } from "./star-light.ts";
import { turnAuroraGrain } from "./gpu-aurora-march.ts";
import type { SkyDome } from "./sky-dome.ts";
import { fresnelNode, glitterNode, ripplesNode, seaGlintNode, waveShows } from "./sea-node.ts";
import type { SurfaceLook } from "./materials/gpu-material.ts";
import { createLander, type LanderPaint, type LanderPose } from "./surface-lander.ts";
import type { FacePose } from "./faces/face-look.ts";
import { createBuilt, type BuiltOnGround } from "./ground-built.ts";
import type { PlantsDrawn } from "./gpu-plants.ts";
import { createGroundGpu, KIT_ANISOTROPY, MID_VARY, type GroundGpu, type GroundMarch } from "./gpu-ground.ts";
import { sunReflectOf } from "./gpu-reflect.ts";
import { MATT } from "./ground-materials.ts";
import { coverTint, createRelief, groundCover } from "./gpu-relief.ts";
import { createFarLand, type FarLandTable } from "./gpu-far-land.ts";
import { NO_SLOPE } from "./ground-relief.ts";
import { skyLean } from "./ground-sky.ts";
import type { StandingMesh } from "./gpu-standing.ts";
import { eyeLevel, RUNS_ON, type Swell } from "./surface-patch.ts";
import { createTube, TUBE_LINES, type Tube, type TubeFrame } from "./gpu-tube.ts";
import { createWindow, type WindowFrame } from "./gpu-window.ts";
import { createAirTables, tableUv, type AirTable } from "./air-tables.ts";
import { castShadows, createSunShadow } from "./gpu-shadow.ts";
import { GROUND_MARCH, type GroundClipmap } from "./ground-clipmap.ts";
import type { Library } from "./materials/library.ts";
import { createLaunch, type LaunchFrame, type LaunchOnGround } from "./gpu-launch.ts";
import { discSlopes, frothToDraw, MAX_TRAINS, RIPPLES, ripplesLeft, SHOAL, trainsToDraw, type SeaOptics, type TrainDraw } from "./sea.ts";
import { Discard, Fn, If, abs, attribute, cos, cross, dFdx, dFdy, dot, exp, float, fract, fwidth, length, log, max, min, mix, normalize, normalWorld, modelWorldMatrix, positionLocal, positionWorld, pow, select, sin, smoothstep, sqrt, uniform, uniformArray, vec2, vec3, vec4, acos, atan, clamp, sign, texture, uv, varying, cubeTexture, cameraProjectionMatrix, positionView, neutralToneMapping } from "three/tsl";
import { createLampNodes } from "./gpu-lights.ts";
import { airHere, NO_AIR, type StageLight } from "./lights.ts";
import { VOLUME_TIERS } from "./gpu-cloud-volume.ts";
import { createWeather, type WeatherFrame } from "./gpu-weather.ts";
import { createFire, type Flame } from "./gpu-fire.ts";
import { createLandingDust } from "./gpu-landing-dust.ts";
import type { LandingDust } from "./landing-dust.ts";
import { makeLightClouds, type LightClouds } from "./gpu-light-cloud.ts";
import { SHELL_CUBE, type ShellSky } from "./star-nebula.ts";
import { airUnderDeck, lightAt, pastDrops, type GroundWeather } from "./ground-weather.ts";
import { discRadiance, trueDisc, faceDim, fewColours, groundAir, IRR_TOP_H, sunThrough, viewTables, VT_AZ, VT_EL, VT_SL, VT_W, type GroundAir, skyFromTables, skyRow, viewTableRows, type ViewTables } from "./ground-air.ts";

/** Time a frame gives to the view tables of a view that moved a little, ms, and the share of the last frame's time where
 * frames are slow anyway. */
const VIEW_MS = 2;
const VIEW_SHARE = 0.1;
/** Moved a little: by less than this share of a scale height, and this much of the sun's zenith cosine (about 1°). */
const VIEW_NEAR_H = 0.05;
const VIEW_NEAR_SUN = 0.02;
/** The height (sine) of the lowest row of the view tables that is all sky. */
const SKY_LEVEL = 1 / (VT_EL - 1) ** 2;

export interface SurfaceMesh {
  key: string;
  /** x, y, z per vertex, metres in the site's frame. */
  positions: Float32Array;
  /** Linear reflectance, r, g, b per vertex (true look). */
  albedo: Float32Array;
  /** Display colour, r, g, b per vertex, 0..1 (diagram looks). */
  chart: Float32Array;
  /** The kernel's height per vertex before anything finer is drawn, metres (contour lines follow it). */
  kernel_z: Float32Array;
  /** 1 where a liquid covers the ground (its sea surface), else 0. Absent: all dry. */
  wet?: Float32Array;
  /** Depth of the liquid over the ground, m (0 where dry). Absent: taken as deep. */
  depth?: Float32Array;
  /** The ground's own reflectance under the liquid (the kernel's tile albedo). Absent: as `albedo`. */
  floor?: Float32Array;
  /** A river's water (ground-rivers.ts): downstream unit x, y and speed, m/s, per vertex. Absent: still water. */
  flow?: Float32Array;
  /** A river's froth share per vertex (by its Froude number). Absent: none beyond the sea's own. */
  froth?: Float32Array;
  /**
   * Rock in true 3D at the ground (ground-solids.ts), 4 per vertex: across offset from the middle of its piece (m), the
   * piece's half-width (m), depth below the rim (m), and the share of daylight that reaches it scattered (0..1).
   * Absent: open ground, lit as usual.
   */
  cave?: Float32Array;
  /** With `cave`, 3 per vertex: the piece's side unit vector x, y, and 1 where open to the sky, 2 where roofed. */
  caveSide?: Float32Array;
  indices: Uint32Array;
  /** Drawn over lower layers where they overlap (a finer ring inside a coarser one). */
  layer: number;
  /** A sheet of open ground that carries on past the baked ground (the near, middle or far ring): it gives way to the baked ground where that lies, and shows the same grain finer than its cells. The value is its cell, m. */
  sheet?: number;
  /** Its points a side where it is a square grid (groundMesh), so Wireframe can draw fewer cells of it. */
  grid?: number;
  /** The looks this mesh is drawn in (absent: all). The baked ground replaces the near ground in True (GU2). */
  looks?: SurfaceFrame["look"][];
  /** Water cut fine enough to rise and fall in waves (`swellSea`): where, and how fine. */
  swell?: Swell;
  /** How many of its indices True draws, the rest being drawn there by a finer piece. Absent: all. */
  true_count?: number;
}

/** A body over the site as a light (SurfaceFrame.sky_lights). */
export interface SkyLight {
  dir: readonly [number, number, number];
  light: readonly [number, number, number];
  half: number;
}
/** The most of them mirrored at once, the brightest. */
const SKY_LIGHTS = 4;
/** With its star this high (sine), nothing of the night sky shows on water, and no light under this share of the day's. */
const DAY_SINE = 0.1;
/** What the night sky in the water is of, to a hundredth of a turn and a tenth of a light: finer moves show in no wave. */
function skyOf(f: SurfaceFrame): string {
  const way = (v: readonly number[]) => v.map((x) => Math.round(x * 100)).join();
  const d = f.skyDome;
  const s = f.shell;
  const a = f.aurora;
  return [way(f.sun), nearly(f.eye[2] + 100), d ? `${d.dome.key}|${d.turn.map(way).join()}|${nearly(d.gain)}` : "", s ? `${s.sky.cloud.key}|${s.turn.map(way).join()}` : "", a ? `${way(a.axis)}|${a.layers.map((l) => l.rgb.map(nearly).join()).join()}` : ""].join("/");
}
const DAY_LEAST = 1e-4;

export interface SurfaceFrame {
  look: "true" | "3d" | "wireframe";
  /** Wireframe's look (WF1, wire-look.ts): Lines when left out. The ground's grid is drawn row by row (no diagonals);
   * Flat fills under it in the ground's colour, Flat lit shades each face by the real sun, Vector adds its light. */
  wire?: WireLook;
  /** How many of the ground's cells Wireframe draws, a step of WIRE_DETAILS (the usual one when absent). */
  wire_detail?: number;
  /** The eye in the site's frame, metres. */
  eye: [number, number, number];
  forward: [number, number, number];
  up: [number, number, number];
  fovY: number;
  width: number;
  height: number;
  /** Drawn pixels for each point of the page (1 unless given): the stars keep their size in points. */
  ratio?: number;
  /** Toward the sun, unit, site frame. */
  sun: [number, number, number];
  /** The star's colour (linear), its light at the top of the air taken as 1 in its brightest channel. */
  sunRgb: [number, number, number];
  /** Optical depth straight up at red, green, blue; 0 with no air. */
  tau: [number, number, number];
  /**
   * GU1: the world's air and today's dust and haze at the site as the shared sky tables (ground-air.ts `groundAir`),
   * uploaded once per key. Absent: no air (sunlight unchanged, black sky).
   */
  air?: GroundAir;
  scale_height_m: number;
  radius_m: number;
  /** Angular radius of the star's disc, radians. */
  sun_radius: number;
  /** The lowest ground round the site, m from the datum, where it lies below it: the star's disc sets that much below the level line (0 when absent). */
  low_m?: number;
  /**
   * GD1: the star's own live face (star-now.ts `liveFace`: its cells, spots and darker limb), drawn on its disc where
   * that is wide enough to see; uploaded once per key and version. Absent: a plain disc darker at its limb.
   */
  star_face?: { key: string; width: number; data: Uint8ClampedArray; disc: number; /** Its edge is a plain circle; a giant's is lifted and dropped by its cells, and is the face's own. */ round?: boolean } | null;
  /** The site's direction to the sky's pole, which the star's own pole is drawn along. */
  star_up?: [number, number, number];
  /** GD1: the ground's own light, linear radiance in the drawing's units: hot enough, it glows (hot-glow.ts). Absent: none. */
  ground_glow?: [number, number, number] | null;
  /**
   * How much of the star's disc the eye sees past the ground (0 to 1; `sunSeenFrom`, ground-horizon.ts); 1 when absent.
   * The grains' narrow forward lobe in the air before a surface is lit only as far as the star is seen: a ray seen
   * within a few degrees of the star runs along the eye's own line to it, so where a ridge hides the star from the eye
   * it hides it from that air too, and the ridge stays dark under the hidden star instead of glowing like its disc.
   */
  sun_seen?: number;
  exposure: number;
  /** Diagram looks: background, ink and contour interval (metres). */
  ground: string;
  ink: string;
  /** Every fifth contour line's colour, as on a printed map (Alex, 1 Jan 2027: the lines black, every fifth brown). Left out: the ink. */
  index_ink?: string;
  contour_m: number;
  /** The ship's screen (RG1): the lowest and highest ground round the site, m. Its filled ground is brighter the higher it stands and carries contour lines, so hills show from above. */
  relief?: [number, number];
  /**
   * The sea at the site, when there is one (the kernel's weather report, `sse.ocean.wind_waves`): significant wave
   * height and peak period, the way the wind blows them (radians from east), the world's gravity, the tide's height
   * now above mean sea level, and the clock the waves run on (seconds).
   */
  sea?: { wave_m: number; period_s: number; dir_rad: number; gravity_m_s2: number; tide_m: number; time_s: number; optics?: SeaOptics };
  /** The world's liquid optics (liquid-optics.ts), colouring its rivers and lakes where no sea at the site sent its own. */
  liquid?: SeaOptics;
  /**
   * True look: the stars over the site (night-sky.ts `starsOverSite`), keyed so they are uploaded once a moment:
   * unit directions in the site's frame, and each star's light as a share of the home star's, times its colour.
   */
  stars?: { key: string; dirs: Float32Array; light: Float32Array };
  /**
   * True look: the sky's dome over the site (sky-dome.ts: the band, the galaxies and the nebulae), in the dome's own
   * frame. `turn` takes a direction in that frame to the site's (night-sky.ts `siteSkyTurn`), `gain` its radiance to
   * this drawing's units (the home star's light at the top of the air is 1), eased in with the stars.
   */
  skyDome?: { dome: Pick<SkyDome, "key" | "width" | "height" | "data">; turn: readonly (readonly [number, number, number])[]; gain: number };
  /**
   * True look: what a dying star threw off, as the world inside or beside it sees it (star-nebula.ts `shellOver`): the
   * space view's own shell, drawn once a moment round the eye and read behind the air as the dome is, by the dome's turn.
   */
  shell?: { sky: ShellSky; turn: readonly (readonly [number, number, number])[] } | null;
  /** True look: the other worlds over the site that are wide enough to be pictures (ground-world-stills.ts), widest first. */
  worlds?: readonly (DrawnWorld & { half: number })[];
  /**
   * True look: every other body of the system over the horizon as a light the water mirrors (its glint is the star's own law,
   * sea.ts `seaGlint`): toward it, its light at the top of the air per unit of the home star's, and half the angle it spans.
   */
  sky_lights?: readonly SkyLight[];
  /** The mean square slope of the waves on the world's liquids (the kernel's `sse.light.sea_glint`); its answer for water under a fair wind when absent. */
  wave_slopes?: number;
  /** True look: what a body before the star leaves of the light here (ground-worlds.ts `eclipseLight`). Absent: no eclipse. */
  eclipse?: EclipseLight | null;
  /** How round the star's corona is, 0 to 1 (star-corona.ts `cycleActivity`); round when absent. */
  corona_round?: number;
  /** True look: how many times over the stars are drawn, for an eye held down by a corona alone (fudge register, EC3-camera-holds). 1 when absent. */
  star_lift?: number;
  /** True look: the night sky's light on level ground per unit sunlight, red, green, blue (night-sky.ts `nightSkyOnGround`). */
  starSky?: [number, number, number];
  /** True look: what the air itself glows with of that light, per unit sunlight and steradian, at night-air.ts `NIGHT_KNOTS` up the sky. */
  nightGlow?: readonly (readonly [number, number, number])[];
  /** True look: the ground's mean reflectance round the site, for the light it bounces into shadows (LT2); absent: 0.18. */
  groundAlbedo?: number;
  /**
   * True look, from the view's quality controller (true-run.ts, recipe land-true): the glare ladder's rungs and size,
   * the drawing size, and at rest the running mean's frame index and the sub-pixel shift (VP4 part 2b, VP5).
   */
  quality?: { /** Looks at each pixel's edges (finish.ts `samples`). */ samples?: number; rungs?: number; glare_scale?: number; render_scale?: number; accumulate?: number; jitter?: [number, number]; /** How far the clouds are given depth (gpu-cloud-volume.ts): 3 whole and as sharp in motion, 2 whole, 1 fewer steps, 0 or absent flat. */ clouds?: number };
  /** True look: the camera's contrast and filter (grade.ts). */
  grade?: Grade;
  /** True look: the aurora over the site (aurora.ts `auroraSky`, VP-AU7), drawn by gpu-aurora-sky.ts. */
  aurora?: AuroraSky | null;
  /** True look: the world's volcanoes at work (eruptions.ts), their plumes seen from this site, drawn as from space by gpu-eruptions.ts. */
  eruptions?: { draw: EruptionDraw; site: { lat_deg: number; lon_deg: number } } | null;
  /**
   * The scene's lights (lights.ts, one light system): placed lamps, the ship's, the walker's own; positions in site
   * metres. Drawn in True only, with `lux_per_unit` the star's lux at the top of the air over the drawing's unit there
   * (lights.ts `starLuxAtTop`); without it no lamp is drawn.
   */
  lights?: readonly StageLight[];
  lux_per_unit?: number;
  /** The clock rivers' ripples are carried on, seconds (wraps like the sea's). Absent: still. */
  flow_time_s?: number;
  /**
   * WX1: the cloud over the site and what falls from it (ground-weather.ts `groundWeather`), on the clock `time_s`
   * (seconds, wraps like the sea's); `ground_z` the drawn ground's height, for the splashes. Null or absent: clear and dry.
   */
  weather?: { here: GroundWeather; time_s: number; gravity_m_s2: number; ground_z?: (x: number, y: number) => number; lightning?: WeatherFrame["lightning"]; eye_m_s?: readonly [number, number, number] } | null;
  /** The eye is in a cave from which no sky is seen: the land and the sky are left out of a True picture. */
  sealed?: boolean;
  /** GD2: plants burning on the ground, and their flames' light in the drawing's units (gpu-fire.ts). Absent: none. */
  fire?: { flames: readonly Flame[]; light: readonly [number, number, number]; time_s: number } | null;
  /** LB1: the dust a landing raises (landing-dust.ts), and the ground's own colour it is of. Absent: none. */
  dust?: { now: LandingDust; albedo: readonly [number, number, number]; time_s: number } | null;
  /** The lamps' clock, seconds: marker lamps flash by it. Absent (reduced motion): they burn steadily. */
  lamp_time_s?: number;
  /** The eye is under a cave's roof: no lit air or weather hangs between it and the rock round it. */
  roofed?: boolean;
  /** Seen from aboard (WX7, gpu-window.ts): the window round the view, what runs on it and what glows past it. Absent: none. */
  window?: Omit<WindowFrame, "daylight"> | null;
  /** Shown on the ship's own screen (gpu-tube.ts): not in True. Absent: as it is drawn. */
  tube?: TubeFrame;
}

/**
 * The ripples on a river's water: two short trains either side of the flow, carried downstream at the flow's speed,
 * each tilting the surface by up to this slope. A picture choice (fudge register "Baked ground: river ripples"): the
 * kernel gives the flow, not the surface's roughness.
 */
export const RIVER_RIPPLES = [
  { wavelength_m: 1.6, turn_rad: 0.45, slope: 0.06 },
  { wavelength_m: 0.55, turn_rad: -0.35, slope: 0.05 },
] as const;
/** Froth on a river where no sea sends the liquid's own froth reflectance (sea foam's, about 0.6; a stand-in). */
const RIVER_FOAM_ALBEDO = 0.6;

/**
 * The wind-sea drawn on the water (V10k): a few long-crested deep-water wave trains round the wind's direction, each
 * with its own wavelength and the deep-water dispersion ω² = g k, scaled so their combined variance is the kernel's
 * significant height (Hs = 4σ). Wavelength ratio to the peak, angle from the wind (radians), share of amplitude and
 * phase. A stand-in for a full spectrum (fudge register).
 */
export const WAVE_TRAINS: readonly (readonly [number, number, number, number])[] = [
  [1, 0, 0.6, 0],
  [0.62, 0.45, 0.4, 1.7],
  [1.5, -0.35, 0.45, 4.1],
  [0.4, -0.8, 0.25, 2.9],
];
/** The peak train's amplitude for a significant height: Σ (A·share)²/2 = (Hs/4)². */
export function waveAmplitude(wave_m: number): number {
  const sum = WAVE_TRAINS.reduce((t, w) => t + w[2] * w[2], 0);
  return (Math.max(0, wave_m) / 4) * Math.sqrt(2 / sum);
}

/** The stand-in trains for a significant height and peak period (V10k), in the form the shader draws. */
export function standInTrains(wave_m: number, period_s: number, dir_rad: number, gravity_m_s2: number): TrainDraw[] {
  if (!(wave_m > 0 && period_s > 0)) return [];
  const kPeak = (4 * Math.PI * Math.PI) / (gravity_m_s2 * period_s * period_s);
  const a = waveAmplitude(wave_m);
  return WAVE_TRAINS.map(([len, ang, share, ph]) => {
    const k = kPeak / len;
    return { k, a: a * share, w: Math.sqrt(gravity_m_s2 * k), dir: dir_rad + ang, phase: ph };
  });
}

/**
 * The mean share of a foam cell its soft streak covers: an ellipse fading from 0.35 to 0.95 of the cell's half-size,
 * jittered by up to a fifth (∫ over the cell of 1 − smoothstep(0.35, 0.95, r), taken numerically: 0.35). Shares
 * above it saturate at it (whitecaps rarely cover more than a tenth of a sea).
 */
/** How much of the baked ground's square the coarser sheets give way in, from its middle: the strip left at its rim hides the join. */
const SHEET_GIVES_WAY = 0.9;
/** A line whose look goes this far under the world's round is past the horizon, whatever valleys lie between, m. */
const UNDER_ROUND_M = 12000;
/** How far a sheet dips under the baked ground's rim, as a share of its cell. */
const SHEET_DIP = 0.1;
export const FOAM_FILL = 0.35;

/** Distances the corona's brightness is kept at. */
const CORONA_STEPS = 10;
/** The brightest a point of light is drawn: half floats end at 65504, and one as bright as the Moon at night went past it and came out black. */
const STAR_POINT_MOST = 3e4; // not-sheet: a display buffer's range, not physics

/** The light of the brightest of the night's stars over the horizon, green, per unit of the home star's. */
const brightestOf = new WeakMap<object, number>();
function brightest(stars: { dirs: ArrayLike<number>; light: ArrayLike<number> }): number {
  let most = brightestOf.get(stars);
  if (most === undefined) {
    most = 0;
    for (let i = 0; i + 2 < stars.dirs.length; i += 3) if (stars.dirs[i + 2]! > 0) most = Math.max(most, stars.light[i + 1]!);
    brightestOf.set(stars, most);
  }
  return most;
}

/** A live face as linear half floats (one that brings its own edge fades to nothing over it), and what brings its disc's mean to 1 in each colour: the star's colour and light are the drawing's own. */
export function starFaceTexels(face: { width: number; data: Uint8ClampedArray; disc: number; round?: boolean }): { texels: Uint16Array<ArrayBuffer>; over_mean: [number, number, number] } {
  const { width: w, data } = face;
  const texels = new Uint16Array(w * w * 4);
  const sum = [0, 0, 0];
  let n = 0;
  const lin = Array.from({ length: 256 }, (_, i) => ((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))(i / 255));
  const half = lin.map((v) => DataUtils.toHalfFloat(v));
  const R = (face.disc * w) / 2;
  for (let y = 0; y < w; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const on = Math.hypot(x + 0.5 - w / 2, y + 0.5 - w / 2) < R - 1;
      const there = face.round === false ? data[i + 3]! / 255 : 1;
      for (let c = 0; c < 3; c++) {
        texels[i + c] = there === 1 ? half[data[i + c]!]! : DataUtils.toHalfFloat(lin[data[i + c]!]! * there);
        if (on) sum[c]! += lin[data[i + c]!]! * there;
      }
      texels[i + 3] = half[255]!;
      if (on) n += there;
    }
  return { texels, over_mean: sum.map((v) => (v > 0 ? n / v : 1)) as [number, number, number] };
}

export interface SurfaceGpu {
  readonly backend: "webgpu" | "webgl2";
  setMeshes(meshes: SurfaceMesh[]): void;
  /** Put these meshes in place of the ones of the same keys (one with no cells: taken away), leaving the rest alone. */
  swapMeshes(meshes: SurfaceMesh[]): void;
  /** The lander standing on the ground (LR6, surface-lander.ts); null: none. */
  setLander(l: LanderPose | null): void;
  /** The expression on its face from here on, where it wears one (SF1). */
  feelLander(f: FacePose): void;
  /** How its engines' bells glow. */
  heatBells(glow: readonly [number, number, number], k: number): void;
  /** What else is built here (GC1, ground-built.ts): bases, pads, parked ships and wrecks, each as it stands on the drawn ground. */
  setBuilt: BuiltOnGround["set"];
  /** A rocket and its pad (LP3), each piece a thing of its own; null: none. Posed and burning by `launchFrame`. */
  setLaunch(things: Parameters<LaunchOnGround["set"]>[0] | null, lamp?: Parameters<LaunchOnGround["set"]>[1], soil?: [number, number, number] | null, library?: Library | null): void;
  launchFrame(f: LaunchFrame | null): void;
  /** One of them moved (a vehicle being driven); its shadow goes with it. */
  moveBuilt: BuiltOnGround["move"];
  /** Its rotors and wings at a moment of its flight. */
  flyBuilt: BuiltOnGround["fly"];
  /** The lander's lamps in the site's frame (metres), so the page can light the ground from them (lights.ts). */
  landerLamps(): [number, number, number][];
  /** The lander's base, where its flame comes out (surface-lander.ts). */
  landerBase(): { at: [number, number, number]; r_m: number } | null;
  /**
   * The baked ground below the fact floor (GU2, ground-clipmap.ts), drawn in True and Wireframe round the eye;
   * null: none. `march` is the tier's shadow work (gpu-ground.ts GROUND_MARCH).
   */
  setGround(c: GroundClipmap | null, march?: GroundMarch): void;
  /** The heights of the land round the site, for the shadows of what stands far off (null: none cast). */
  setLand(t: FarLandTable | null): void;
  /** The standing rock to draw in the ground's own material (gpu-standing.ts), after `setGround`; null: none. */
  setStanding(m: StandingMesh | null): void;
  /** What the baked ground drew last frame: levels, the finest level's spacing, triangles, nodes baked, rocks drawn as shapes and whether rocks are still being placed (for the HUD and measuring). */
  groundStats(): { levels: number; finest_m: number; triangles: number; baked: number; rocks: number; plants: PlantsDrawn; busy: boolean } | null;
  /** Draw on the stage's renderer, already sized `f.width` by `f.height`. */
  /**
   * Draw a frame. True's shaders are built in the background (stage/builds.ts), so no tab waits on them: "held" leaves
   * the last picture on the canvas until the first True picture is whole, and while a piece of the ground is not ready
   * (with none there yet, plain ground stands in: "part");
   * "part" leaves out only what else is new.
   */
  draw(f: SurfaceFrame): "drawn" | "part" | "held";
  dispose(): void;
}

/** A point's bearing from the site, `m` metres out along the ground. */
function along([x, y]: readonly number[], m: number): [number, number] {
  const d = Math.hypot(x!, y!);
  return [(x! / d) * m, (y! / d) * m];
}

/** Where the picture's depths begin, metres, and how high the eye must be for them to begin farther off. */
const NEAR_M = 0.05;
const HIGH_M = 2000;

/** The ship's screen's contour lines: every so many metres, and how much ink. Each set goes where its lines would crowd, so from orbit only the widest are left. */
const RELIEF_LINES: readonly [number, number][] = [[10, 0.5], [50, 0.7], [250, 1], [1250, 1]];

/** The ground's scene for a layer stage asking a logarithmic depth buffer (`stage.setLayer(surfaceLayer)`). */
export function surfaceLayer({ renderer, backend }: StageDevice): SurfaceGpu {
  renderer.outputColorSpace = LinearSRGBColorSpace;
  let finish: Finish | null = null;
  let tube: Tube | null = null;
  // Whether True has been drawn whole once here: until then the canvas keeps the picture before it. After that it keeps
  // it only while a piece of the ground itself is not ready (a hole to look through); a rock or the lander may come late.
  let trueWhole = false;
  // The canvas's size when a picture was last drawn on it; another size has cleared it, and none has been drawn yet.
  let picturedAt = "";
  const canvasSize = () => `${renderer.domElement.width}x${renderer.domElement.height}`;
  const scene = new Scene();
  // Everything fixed to the site's axes: turned as one when the eye is far from the site (surface-patch.ts `eyeLevel`).
  const site = new Group();
  scene.add(site);
  // A logarithmic depth buffer holds a pebble at 5 cm and the far ring 300 km off in one frame.
  const camera = new PerspectiveCamera(60, 1, NEAR_M, 4e6);
  camera.up.set(0, 0, 1);

  // Shared uniforms.
  const uSun = uniform(new Vector3(0, 0, 1));
  const uSunRgb = uniform(new Vector3(1, 1, 1));
  // The night sky's light on level ground per unit sunlight (GpuDraw.starSky): a moonless night's light.
  const uStarSky = uniform(new Vector3(0, 0, 0));
  // The aurora's light where the eye is, the mean over every way it comes: what thick air before a look sends on in place of what it stops.
  const uAurora = uniform(new Vector3(0, 0, 0));
  // The starlight the air scatters (GpuDraw.nightGlow, night-air.ts), at four heights up the sky from the horizon.
  const uNightGlow = [0, 1, 2, 3].map(() => uniform(new Vector3(0, 0, 0)));
  const nightGlow = (up: Node<"float">): Node<"vec3"> => {
    const u = sqrt(clamp(up, 0, 1)).mul(3).toVar();
    return uNightGlow.slice(1).reduce<Node<"vec3">>((a, k, i) => mix(a, k, clamp(u.sub(i), 0, 1)), uNightGlow[0]!);
  };
  // An eclipse (GpuDraw.eclipse, ground-worlds.ts): the star's colour as it lights the air, before what stands in front
  // takes its share (uSunRgb has it taken); the sky's share left on level ground, and along a look: each row's logarithm
  // and how it leans east and north. And the corona round the hidden star, as logarithms: distance, brightness.
  const uSkyRgb = uniform(new Vector3(1, 1, 1));
  const uEclipse = uniform(0);
  const uEclipsed = uniform(1); // the star's own light left, green
  const uSkyLeft = uniform(new Vector3(1, 1, 1));
  const rowsOf = (n: number) => uniformArray(Array.from({ length: n }, () => new Vector4(0, 0, 0, 0)), "vec4");
  const rowAt = (rows: ReturnType<typeof rowsOf>, i: number) => rows.element(i) as unknown as Node<"vec4">;
  const uLeftMean = rowsOf(ECLIPSE_ROWS); // w: the sine of the row's height
  const uLeftEast = rowsOf(ECLIPSE_ROWS);
  const uLeftNorth = rowsOf(ECLIPSE_ROWS);
  const uCorona = uniform(new Vector2(0, 1)); // its light, and how round it is
  const uCoronaAt = rowsOf(CORONA_STEPS);
  // The worlds over the site that hide stars: where each is, and the cosine of its half angle.
  const uHides = Array.from({ length: MOST_WORLDS }, () => uniform(new Vector4(0, 0, 1, 2)));
  // The eye's height above the site's datum, m.
  const uEyeZ = uniform(0);
  const uExp = uniform(1);
  const uSunR = uniform(0.0047);
  const uSunWide = uniform(0); // what its width adds to the slopes that spread its glint
  // The star's disc as drawn: the sine of its radius (never under a pixel's), its radiance, its edge's softness.
  const uDiscS = uniform(0.0047);
  const uDiscL = uniform(discRadiance(0.0047));
  const uDiscE = uniform(0.2);
  // Its live face: the picture, how much of it the disc takes, and the way the star's pole points.
  const uFaceOn = uniform(0);
  const uFaceDisc = uniform(0.9);
  const uFaceRound = uniform(1); // 1: the star's edge is a circle; 0: the face brings its own
  const uFaceK = uniform(new Vector3(1, 1, 1));
  const uFaceUp = uniform(new Vector3(0, 0, 1));
  const uFaceSide = uniform(new Vector3(1, 0, 0));
  const uGlow = uniform(new Vector3(0, 0, 0));
  // How much of the star's disc the eye sees past the ground (GpuDraw.sun_seen).
  const uSunSeen = uniform(1);
  // The sea (V10k): the eye in the site's frame (the waves are fixed to the ground), the peak wavenumber, amplitude
  // and direction, gravity, time and the tide.
  const uEyeXY = uniform(new Vector3(0, 0, 0));
  // Six wave trains (sea.ts trainsToDraw): per train (k, a, ω, heading) and its phase; the kernel's own when sent.
  const uTrain = Array.from({ length: MAX_TRAINS }, () => uniform(new Vector4(0, 0, 0, 0)));
  const uTrainPh = Array.from({ length: MAX_TRAINS }, () => uniform(0));
  // Froth (W-sea4): the share of the surface white, its reflectance, the streaks' heading; cover 0 draws none.
  const uFoamCover = uniform(0);
  const uFoamAlb = uniform(0);
  const uFoamDir = uniform(0);
  const uTime = uniform(0);
  const uTide = uniform(0);
  const uFlowTime = uniform(0);
  // The water that stands in waves (`swellSea`): its middle, its reach and its least cell.
  const uSwell = uniform(new Vector4(0, 0, 0, 1));
  // The liquid's own optics when the kernel sends them (W-sea2): deep-water reflectance, absorption per metre, and
  // refractive index. uHasBody is 0 until the colour numbers come; then the water's body is the kernel's.
  const uDeep = uniform(new Vector3(0, 0, 0));
  const uAbsorb = uniform(new Vector3(0, 0, 0));
  const uHasBody = uniform(0);
  const uN = uniform(0);
  // The cloud overhead, falling drops and wet ground (WX1, gpu-weather.ts).
  const tables = createAirTables();
  const weather = createWeather(uEyeZ, uSun, tables, (d, dist) => airTo(d, dist));
  scene.add(weather.group);
  let fire: ReturnType<typeof createFire> | null = null;
  let dust: ReturnType<typeof createLandingDust> | null = null;

  // GU1: the shared sky tables (air-luts.ts) and the sky's light on level ground (ground-air.ts), as half floats.
  const lutTex = (data: Float32Array, w: number, h: number) => {
    const half = new Uint16Array(data.length);
    for (let i = 0; i < data.length; i++) half[i] = DataUtils.toHalfFloat(data[i]!);
    const t = new DataTexture(half, w, h, RGBAFormat, HalfFloatType);
    t.magFilter = LinearFilter;
    t.minFilter = LinearFilter;
    t.wrapS = ClampToEdgeWrapping;
    t.wrapT = ClampToEdgeWrapping;
    t.needsUpdate = true;
    return t;
  };
  const noAir = groundAir(null, 1);
  const noView = viewTables(noAir, 0, 1);
  tables.put("trans", noAir.luts.transmittance);
  tables.put("sky", noAir.irradiance);
  // The view tables (ground-air.ts `viewTables`): the air's march from the eye, per direction, worked out on the
  // processor when the eye's height or the sun's moves, so no pixel marches the air.
  // The four view tables one above another in one texture: a stage on WebGPU may read 16, and cloud seen from above asks
  // for all four at every pixel. Each is read between its own rows' middles, so none runs into the next.
  const VIEWS = ["gas", "grain", "multi", "depth"] as const;
  type ViewTable = (typeof VIEWS)[number];
  const viewTex = lutTex(new Float32Array(VT_W * VT_EL * 4 * VIEWS.length), VT_W, VT_EL * VIEWS.length);
  const putViews = (vt: ViewTables) => {
    const a = viewTex.image.data as Uint16Array;
    VIEWS.forEach((name, k) => {
      const from = vt[name];
      for (let i = 0, o = k * from.length; i < from.length; i++) a[o + i] = DataUtils.toHalfFloat(from[i]!);
    });
    viewTex.needsUpdate = true;
  };
  putViews(noView);
  let airKey = noAir.key;
  let viewKey = "";
  // The tables on their way for a view that moved a little, a few rows a frame.
  let viewJob: { rows: Generator<void, ViewTables, void>; key: string; z: number; sun: number } | null = null;
  let viewShown = { air: "", z: 0, sun: 0 };
  let viewCall = Number.NaN;
  const uR = uniform(1); // the world's radius, m
  const uRound = uniform(1e9); // the same where there is no air to speak of
  const uTop = uniform(0.01); // the top of the air over the radius, less 1
  const uHs = uniform(8000); // scale height, m
  const uFd = uniform(new Vector3(0, 0, 0)); // share of the aerosols' scattered light in the diffraction lobe, per colour
  const uGd = uniform(new Vector3(0.7, 0.7, 0.7)); // that lobe's asymmetry per colour
  const uGb = uniform(0.7); // the broad lobe's asymmetry
  const uIrrTop = uniform(1); // the sky-light table's top height, m
  const uSkyLean = uniform(new Vector3(0, 0, 0)); // how far the sky's light leans toward the sun, per colour (skyLean)
  const uSunFlat = uniform(new Vector2(1, 0)); // the sun's heading along the ground
  const uLook = uniform(new Vector4(0, 0, 0.5, 0)); // the view tables' eye height and first step's height, m, one over their steps' power, and their horizon (ViewTables.look)
  const uRate = uniform(0); // the slices are kept over this extinction, per m (ViewTables.rate)
  const uSkyK = uniform(0); // and the sky over this
  const uSkyLevel = uniform(SKY_LEVEL); // the lowest row of the sky table that is all sky, for an eye at this height
  const uSkyLow = uniform(-0.01); // the sine of the lowest line anything in the sky shows on
  // The land's far edge stands below the level line (the world curves away), so the sky reaches down to it: cut at the
  // level line, the stars and a dying star's cloud left a dark strip along the horizon.
  const overLand = (d: Node<"vec3">): Node<"float"> => select(d.z.lessThan(uSkyLow), float(0), float(1));
  const uPeak = uniform(new Vector3(1, 1, 1)); // and each light table over its largest entry (gas, grain, many times)
  /** A shared table (air-tables.ts) read at a share, 0 to 1, across and up it. */
  const tableAt = (t: AirTable, x: Node<"float">, y: Node<"float">) => {
    const { scale, offset } = tableUv(t);
    return texture(tables.texture, vec2(clamp(x, 0, 1).mul(scale[0]).add(offset[0]), clamp(y, 0, 1).mul(scale[1]).add(offset[1]))).xyz;
  };
  /** Sunlight reaching height h (m) with the sun at zenith cosine mu, per unit at the top of the air. */
  const transAt = (h: Node<"float">, mu: Node<"float">) => tableAt("trans", mu.add(1).mul(0.5), h.div(uR.mul(uTop)));
  const hgN = (g: Node<"float">, nu: Node<"float">) => {
    const b = max(float(1).add(g.mul(g)).sub(g.mul(nu).mul(2)), 1e-4);
    return float(1).sub(g.mul(g)).div(b.mul(sqrt(b)).mul(4 * Math.PI));
  };
  /**
   * Where a unit direction d sits in the view tables (ground-air.ts `readView`): its row from the zenith cosine and
   * its column within a block from its bearing off the sun; and the phases put back: Rayleigh's and the aerosols'.
   */
  const viewAt = (d: Node<"vec3">, lobe: Node<"float"> = float(1)) => {
    const nu = dot(d, uSun);
    const off = d.z.sub(uLook.w);
    const x = sign(off).mul(sqrt(min(abs(off).div(select(off.greaterThan(0), float(1).sub(uLook.w), float(1).add(uLook.w))), 1)));
    const v = x.add(1).mul(0.5).mul((VT_EL - 1) / VT_EL).add(0.5 / VT_EL);
    const dh = vec2(d.x, d.y);
    const sh = vec2(uSun.x, uSun.y);
    const c = dot(dh, sh).div(max(length(dh).mul(length(sh)), 1e-6));
    const col = acos(clamp(c, -1, 1)).mul((VT_AZ - 1) / Math.PI).add(0.5);
    const ray = float(3 / (16 * Math.PI)).mul(nu.mul(nu).add(1));
    const ph = vec3(
      mix(hgN(uGb, nu), hgN(uGd.x, nu).mul(lobe), uFd.x),
      mix(hgN(uGb, nu), hgN(uGd.y, nu).mul(lobe), uFd.y),
      mix(hgN(uGb, nu), hgN(uGd.z, nu).mul(lobe), uFd.z),
    );
    const read = (t: ViewTable, block: Node<"float">) =>
      texture(viewTex, vec2(block.mul(VT_AZ).add(col).div(VT_W), v.add(VIEWS.indexOf(t)).div(VIEWS.length))).level(float(0)).xyz;
    return { ray, ph, read };
  };
  /** The share of the sky's light an eclipse leaves along d (ground-worlds.ts `skyLeftAlong`). */
  const skyLeft = (d: Node<"vec3">) =>
    Fn(() => {
      const v = vec3(0, 0, 0).toVar();
      If(uEclipse.greaterThan(0), () => {
        const flat = vec2(d.x, d.y).div(max(length(vec2(d.x, d.y)), 1e-5)).toVar();
        const row = (i: number) => rowAt(uLeftMean, i).xyz.add(rowAt(uLeftEast, i).xyz.mul(flat.x)).add(rowAt(uLeftNorth, i).xyz.mul(flat.y));
        let below = row(0).toVar();
        v.assign(below);
        for (let i = 1; i < ECLIPSE_ROWS; i++) {
          const here = row(i).toVar();
          const [a, b] = [rowAt(uLeftMean, i - 1).w, rowAt(uLeftMean, i).w];
          v.addAssign(here.sub(below).mul(clamp(d.z.sub(a).div(b.sub(a)), 0, 1)));
          below = here;
        }
      });
      return min(exp(v), vec3(1, 1, 1));
    })();
  /** The sky's light along a unit direction d (to the top of the air, or the ground), the star's colour in. */
  const skyAlong = (d: Node<"vec3">) => {
    const { ray, ph, read } = viewAt(d);
    const sky = float(VT_SL + 1);
    // In a shadow the air is lit by the lit air round it, from every side, so nothing is left of the bright ring round
    // the star: only what is still direct light keeps its own way of scattering.
    const left = skyLeft(d).toVar();
    const own = clamp(uEclipsed.div(max(left.y, 1e-9)), 0, 1).toVar();
    const even = float(1 / (4 * Math.PI));
    return uSkyRgb.mul(left).mul(read("gas", sky).mul(uPeak.x).mul(mix(min(ray, even), ray, own)).add(read("grain", sky).mul(uPeak.y).mul(mix(min(ph, vec3(even)), ph, own))).add(read("multi", sky).mul(uPeak.z)).mul(uSkyK)).add(nightGlow(d.z));
  };
  /** Sunlight at a point (camera-relative position p; the eye when absent), through the air. */
  const sunT = (p?: Node<"vec3">) => transAt(p ? max(uEyeZ.add(p.z), 0) : uEyeZ, uSun.z);
  /** The sun's light on a surface of normal n at camera-relative position p, through the air. */
  const sunLightOn = (n: Node<"vec3">, p?: Node<"vec3">) => uSunRgb.mul(sunT(p)).mul(max(dot(n, uSun), float(0))).mul(weather.sunShare(p ?? vec3(0, 0, 0)));
  /**
   * The sky's light on a surface of normal n at camera-relative position p: the table's light on level ground at
   * that height (ground-air.ts), a tilted surface seeing less of the sky by (1 + n_z) / 2, and the part of it it faces.
   */
  const skyLightOn = (n: Node<"vec3">, p?: Node<"vec3">) => {
    const h = p ? max(uEyeZ.add(p.z), 0) : uEyeZ;
    const sky = exp(tableAt("sky", min(uSun.z, 0).add(sqrt(max(uSun.z, 0)).mul(0.5)).add(0.5), h.div(uIrrTop)));
    // The clear sky is brighter toward the sun, so ground tilted that way takes more of it (ground-sky.ts skyLean).
    const lean = max(float(1).add(uSkyLean.mul(dot(vec2(n.x, n.y), uSunFlat))), float(0));
    return weather.skyUnder(uSkyRgb.mul(uSkyLeft).mul(sky).mul(lean).add(uStarSky), h).mul(n.z.mul(0.5).add(0.5));
  };
  /** The air between the eye and a point `dist` along unit direction d, from the view tables' two slices round it (ground-air.ts `airFromTables`). */
  const airTo = (d: Node<"vec3">, dist: Node<"float">): { light: Node<"vec3">; trans: Node<"vec3"> } => {
    // The grains' narrow forward lobe only as far as the eye sees the star (GpuDraw.sun_seen).
    const { ray, ph, read } = viewAt(d, uSunSeen);
    // Where the look's steps start and how far they go (ground-air.ts `lookSpan`), over 10 km to keep a float's digits.
    const [r, z0, z1] = [uR.div(1e4), uLook.x.div(1e4), uLook.y.div(1e4)];
    const down = min(d.z, 0).mul(r.add(z0));
    const in2 = max(down.mul(down).sub(z0.sub(z1).mul(r.mul(2).add(z0).add(z1))), 0).toVar();
    const half = sqrt(in2).toVar();
    const q = in2.sub(z1.add(1).mul(r.mul(2).add(z1).sub(1)));
    const soft = r.mul(0.8);
    const from = max(down.negate().sub(half), 0);
    const span = max(half.sub(q.div(sqrt(length(vec2(q, soft))))), 2);
    const sc = pow(clamp(dist.div(1e4).sub(from).div(span), 0, 1), uLook.z).mul(VT_SL).toVar();
    // (sc − fract(sc), not floor(): the sea mesh has an attribute named "floor", which hides the function in GLSL.)
    const k0 = min(sc.sub(fract(sc)), float(VT_SL - 1));
    const f = sc.sub(k0);
    const k1 = k0.add(1);
    const k = dist.mul(uRate);
    const pick = (t: ViewTable) => mix(read(t, k0), read(t, k1), f).mul(k);
    // Near air stands in the same shade as the ground.
    const light = uSkyRgb.mul(uSkyLeft).mul(pick("gas").mul(uPeak.x).mul(ray).add(pick("grain").mul(uPeak.y).mul(ph)).add(pick("multi").mul(uPeak.z)));
    const trans = exp(pick("depth").negate()).toVar();
    return { light: light.add(uAurora.add(uNightGlow[0]!).mul(float(1).sub(trans))), trans };
  };
  /**
   * What the eye sees of light `lit` leaving the point at camera-relative position p: dimmed by the air between and
   * with the light that air scatters toward the eye added, `airTo`. Worked out at the mesh's corners and carried across its faces (the air changes
   * slowly over a face, and eight table reads per pixel cost a software-drawn page a third of its frames), so p must
   * be the mesh's own position (positionWorld, camera-relative).
   */
  /** 1 while the eye is under a cave's roof (GpuDraw `roofed`): the air on the way to rock in there is as dark as the rock. */
  const uRoofed = uniform(0);
  /** `share`: how much of the daylight reaches the surface seen, under a cave's roof. */
  const throughAir = (lit: Node<"vec3">, p: Node<"vec3">, share?: Node<"float">) => {
    const dist = length(p);
    const d = p.div(max(dist, 1e-3));
    const air = airTo(d, dist);
    const trans = varying(air.trans);
    const open = weather.through(lit.mul(trans).add(weather.airGlow(varying(air.light), trans)), d, dist);
    return share ? mix(lit.mul(trans).add(varying(air.light).mul(share)), open, max(share, float(1).sub(uRoofed))) : open;
  };

  // The lamps (lights.ts, gpu-lights.ts): their light on every surface here, and their beams in the air.
  const lamps = createLampNodes();
  /** Their glow in the air before a point, as the weather between leaves it. */
  const lampGlow = (p: Node<"vec3">) => {
    const dist = length(p);
    return lamps.glowAlong(p).mul(weather.lampsClear(p.div(max(dist, 1e-3)), dist));
  };

  // The sky: a dome round the eye.
  /** Below this sine of elevation every ray ends on the near ground (3 degrees down meets it within 20 eye heights). */
  const DOME_GLOW_BELOW = -0.05;
  // The band, the galaxies and the nebulae behind the air (GpuDraw.skyDome): one picture, read in its own frame, dimmed
  // by the air along the line of sight as the stars are. Half floats hold it as a share of its brightest texel.
  // The blank one is blended as the real one is: WebGPU keeps the sampler of the first picture bound, and a data texture's
  // own is unblended, which drew every texel of the sky as a hard square there (seen on the PC, 22 Dec 2026).
  const blended = (t: DataTexture) => {
    t.magFilter = t.minFilter = LinearFilter;
    t.wrapS = RepeatWrapping;
    t.wrapT = ClampToEdgeWrapping;
    t.needsUpdate = true;
  };
  const blankDome = () => {
    const t = new DataTexture(new Uint16Array(4), 1, 1, RGBAFormat, HalfFloatType);
    blended(t);
    return t;
  };
  let farTex = blankDome();
  let farKey = "";
  let farScale = 1;
  const farNode = texture(farTex);
  const uFarK = uniform(0);
  const uFarX = uniform(new Vector3(1, 0, 0));
  const uFarY = uniform(new Vector3(0, 1, 0));
  const uFarZ = uniform(new Vector3(0, 0, 1));
  /** None of what lies beyond the star is seen where its own disc stands (a giant fills a third of the sky). */
  const pastStar = (d: Node<"vec3">): Node<"float"> => select(dot(d, uSun).greaterThan(sqrt(max(float(1).sub(uDiscS.mul(uDiscS)), float(0)))), float(0), float(1));
  const farSky = (d: Node<"vec3">): Node<"vec3"> => {
    const x = dot(uFarX, d);
    const y = dot(uFarY, d);
    const z = dot(uFarZ, d);
    // As three.js's sphere lays its UVs (sky-dome.ts `domeDir`).
    const uv = vec2(fract(atan(z, x.negate()).div(2 * Math.PI)), float(1).sub(acos(clamp(y, -1, 1)).div(Math.PI)));
    const T = transAt(uEyeZ, max(d.z, float(0.02)));
    return farNode.sample(uv).level(float(0)).xyz.mul(T).mul(uFarK).mul(overLand(d));
  };
  // The shell a dying star threw off (GpuDraw.shell): the Light mechanism's own picture of it, taken from where the world
  // stands into two cubes, in the space view's frame.
  const shellInto = (dots: number) => new CubeRenderTarget(dots, { type: HalfFloatType, magFilter: LinearFilter, minFilter: LinearFilter });
  const shellCubes = [0, 1].map(() => ({
    into: shellInto(SHELL_CUBE),
    /** Each shader's reading of it: the dome's, and the sea's picture of the sky. */
    seen: [] as ReturnType<typeof cubeTexture>[],
    // The cube's axes, over the site.
    axes: [uniform(new Vector3(1, 0, 0)), uniform(new Vector3(0, 1, 0)), uniform(new Vector3(0, 0, 1))] as const,
  }));
  let shellLight: LightClouds | null = null;
  let shellKey = "";
  const uShellK = uniform(0);
  const drawShell = (s: ShellSky) => {
    shellLight ??= makeLightClouds();
    const round = new Scene();
    for (const o of shellLight.objects([s.cloud])) round.add(o);
    const [tone, space] = [renderer.toneMapping, renderer.outputColorSpace];
    renderer.toneMapping = NoToneMapping;
    renderer.outputColorSpace = LinearSRGBColorSpace;
    shellCubes.forEach((cube, i) => {
      if (cube.into.width !== s.dots) {
        cube.into.dispose();
        cube.into = shellInto(s.dots);
        for (const t of cube.seen) t.value = cube.into.texture;
      }
      const cam = new CubeCamera(1e-4, 1e4, cube.into);
      const [x, y, z] = s.cubes[i]!.map((a) => new Vector3(...a)) as [Vector3, Vector3, Vector3];
      cam.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
      cam.update(renderer, round);
    });
    renderer.toneMapping = tone;
    renderer.outputColorSpace = space;
  };
  const shellSky = (d: Node<"vec3">): Node<"vec3"> => {
    const seen = shellCubes.map((cube) => {
      const [x, y, z] = cube.axes;
      const at = vec3(dot(x, d), dot(y, d), dot(z, d)).toVar();
      // How far from the nearest edge between two sides, 0 on it.
      const a = at.abs().toVar();
      const most = max(a.x, max(a.y, a.z));
      const least = min(a.x, min(a.y, a.z));
      const next = a.x.add(a.y).add(a.z).sub(most).sub(least);
      const t = cubeTexture(cube.into.texture, at);
      cube.seen.push(t);
      return { light: t.xyz, weight: smoothstep(float(0), float(0.3), most.sub(next)).add(1e-4).toVar() };
    });
    const [p, q] = [seen[0]!, seen[1]!];
    const T = transAt(uEyeZ, max(d.z, float(0.02)));
    return p.light.mul(p.weight).add(q.light.mul(q.weight)).div(p.weight.add(q.weight)).mul(T).mul(uShellK).mul(overLand(d));
  };
  const blankFace = () => {
    const t = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, RGBAFormat);
    t.magFilter = t.minFilter = LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  let faceTex = blankFace();
  let faceKey = "";
  const faceNode = texture(faceTex);
  const skyMat = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false });
  /** What the eye sees along d with `behind` past the air: the sky's own light before it, the weather and the lamps' glow. */
  const seenPast = (d: Node<"vec3">, behind: Node<"vec3">): Node<"vec3"> => {
    // An eye above the ground's edge (or a sea that has sunk) sees past level ground and still sees sky: the table's
    // rows under the horizon are rays that end on the ground, darker, and drew a line along it. (Held at the level line itself,
    // the sky seen down past it from high up had a step across it instead.)
    const level = select(d.z.lessThan(uSkyLow), d.z, max(d.z, uSkyLevel));
    const sky = skyAlong(vec3(d.x, d.y, level));
    // Below the horizon of a flat eye the dome is ground the meshes did not reach: the last light of the air.
    // The lamps' glow in the air: rays well below the horizon end on the near ground, which adds the same glow in its
    // own shading (the log depth buffer shades the dome under it too), so the dome adds it only above that.
    return weather.through(select(level.lessThan(0), weather.airGlow(sky, transAt(uEyeZ, float(0))), sky).add(behind), weather.farEdge(d), float(1e7)).add(lamps.glowAlong(positionWorld, d.z.greaterThan(DOME_GLOW_BELOW))).mul(uExp);
  };
  /** The corona round the star's hidden face (the kernel's `sse.shadow.corona_brightness`), `off` from its middle in its radii. */
  const coronaAt = (off: Node<"vec3">, d: Node<"vec3">): Node<"float"> =>
    Fn(() => {
      const v = float(0).toVar();
      If(uCorona.x.greaterThan(0).and(dot(d, uSun).greaterThan(0)), () => {
        const r2 = max(dot(off, off), 1).toVar();
        const x = log(r2).mul(0.5).toVar();
        const y = rowAt(uCoronaAt, 0).y.toVar();
        for (let i = 1; i < CORONA_STEPS; i++) {
          const [p, q] = [rowAt(uCoronaAt, i - 1), rowAt(uCoronaAt, i)];
          y.addAssign(q.y.sub(p.y).mul(clamp(x.sub(p.x).div(q.x.sub(p.x)), 0, 1)));
        }
        // Past the last of the kernel's distances it falls on as it was falling.
        const [p, q] = [rowAt(uCoronaAt, CORONA_STEPS - 2), rowAt(uCoronaAt, CORONA_STEPS - 1)];
        y.addAssign(max(x.sub(q.x), 0).mul(q.y.sub(p.y).div(q.x.sub(p.x))));
        // Streamers along its equator at a quiet point of its cycle (star-corona.ts `coronaShape`).
        const along = dot(off, uFaceUp);
        const shape = float(1).sub(float(0.8).mul(float(1).sub(uCorona.y)).mul(along.mul(along).div(r2)));
        v.assign(exp(y).mul(pow(shape, min(sqrt(r2), 3))).mul(uCorona.x));
      });
      return v;
    })();
  skyMat.colorNode = Fn(() => {
    const d = normalize(positionWorld);
    // The star's disc, seen through the air along the eye's own line to it.
    // Dimmed by the air on its way to the eye, its edge soft over a pixel or two. How far out on the disc a ray lands
    // is the sine of its angle from the middle over the disc's own, which holds for a giant that fills the sky too.
    const off = d.sub(uSun.mul(dot(d, uSun))).div(uDiscS);
    const out2 = dot(off, off);
    const disc = mix(float(1), smoothstep(float(1).add(uDiscE), float(1).sub(uDiscE), out2), uFaceRound).mul(select(dot(d, uSun).greaterThan(0), float(1), float(0))).mul(overLand(d));
    // Darker toward its limb (Eddington's grey law over its mean), or its own live face.
    const limb = float(2).add(sqrt(max(float(1).sub(out2), float(0))).mul(3)).div(4);
    const faceAt = vec2(dot(off, uFaceSide), dot(off, uFaceUp).negate()).mul(uFaceDisc).mul(0.5).add(0.5);
    const look = mix(vec3(limb), faceNode.sample(faceAt).level(float(0)).xyz.mul(uFaceK), uFaceOn);
    const sunL = uSkyRgb.mul(transAt(uEyeZ, d.z)).mul(disc.mul(uDiscL).mul(look).add(coronaAt(off, d)));
    const c = seenPast(d, sunL.add(farSky(d).mul(pastStar(d))).add(shellSky(d)));
    return vec4(c, 1);
  })();
  const dome = new Mesh(new SphereGeometry(3e6, 64, 32), skyMat);
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  scene.add(dome);

  // The other worlds over the site (GpuDraw.worlds).
  const worlds = createGroundWorlds(seenPast, (d) => transAt(uEyeZ, max(d.z, float(0.02))), overLand);
  scene.add(worlds.group);
  /** None of the stars show through a world in front of them. */
  const pastWorlds = (d: Node<"vec3">): Node<"float"> => uHides.reduce<Node<"float">>((v, u) => v.mul(select(dot(d, u.xyz).greaterThan(u.w), float(0), float(1))), float(1));

  // The stars (True): points on the dome, each its light over its dot's solid angle, dimmed by the air along its
  // line of sight, added to the sky so a lit sky hides them and a dark one shows them.
  const uStarScale = uniform(1);
  const starMat = new PointsNodeMaterial({ size: 1, transparent: true, blending: AdditiveBlending, depthWrite: false, sizeAttenuation: false });
  const starAt = attribute("dotAt", "vec3");
  starMat.positionNode = starAt;
  const starDot = roundDots(starMat);
  starMat.colorNode = Fn(() => {
    const d = normalize(varying(modelWorldMatrix.mul(vec4(starAt, 0)).xyz));
    const T = transAt(uEyeZ, max(d.z, float(0.02)));
    const c = attribute("light", "vec3").mul(T).mul(uStarScale).mul(uExp).mul(weather.clearAlong(d)).mul(pastStar(d)).mul(pastWorlds(d)).mul(overLand(d)).mul(starDot.fall);
    return vec4(min(c, vec3(STAR_POINT_MOST)), 1);
  })();
  const stars = dotSprite({ dotAt: new Float32Array(3), light: new Float32Array(3) }, starMat);
  stars.renderOrder = 1000;
  stars.visible = false;
  site.add(stars);
  let starKey = "";
  let auroraSky: AuroraSkyGpu | null = null;
  let eruptions: EruptionGpu | null = null;
  const [eruptStand, eruptEye, eruptSun] = [new Matrix4(), new Vector3(), new Vector3()];

  // What water mirrors of the night: the sky beyond the air as one small picture, and the system's other bodies as lights.
  const seaSky = createSeaSky((d) => farSky(d).add(shellSky(d)), (d) => transAt(uEyeZ, max(d.z, float(0.02))));
  const uLightN = uniform(0);
  const uLightAt = Array.from({ length: SKY_LIGHTS }, () => uniform(new Vector4(0, 0, 1, 0))); // w: what its width adds to the waves' slopes
  const uLightRgb = Array.from({ length: SKY_LIGHTS }, () => uniform(new Vector3(0, 0, 0))); // through the clear air, at the water
  /** The mean square slope of the waves finer than the trains. */
  const uRipples = uniform(GLINT_FALLBACK.slope_variance);
  const uWind = uniform(0);
  const uGravity = uniform(9.8);

  // The land's own shadow, for the coarser sheets, the baked ground and what stands on it (gpu-far-land.ts).
  const farLand = createFarLand();
  const relief = createRelief(backend === "webgpu" ? KIT_ANISOTROPY : 1, backend === "webgpu");
  const uSheet = uniform(0).onObjectUpdate(({ object }) => ((object?.userData as { sheet?: number } | undefined)?.sheet ?? 0));
  // The baked ground's square: its middle on the site (x, y), its half width in its own nodes (z;
  // negative: none), and the turn from site metres to its nodes.
  const uBaked = uniform(new Vector4(0, 0, -1, 0));
  const uBakedInv = uniform(new Vector4(1, 0, 0, 1));
  // Its mean grain: bare rock's colour over the ground's, less 1, and the slope at a metre; its Hurst exponent and share mantled.
  const uGrain = uniform(new Vector4(0, 0, 0, NO_SLOPE));
  const uGrainH = uniform(new Vector2(0.8, 0));
  /** How its structures give back the sun as a whole (`reflectanceTable`'s rows; matt until the ground is baked). */
  const uShineP = uniform(new Vector4(...MATT.slice(0, 4)));
  const uShineQ = uniform(new Vector4(...MATT.slice(4)));
  const sunReflect = sunReflectOf(uSun);
  const uGrit = uniform(0); // and its stones and clods, as the tangent of their roughness angle
  /** How far a point of the site (m) lies from the middle of the baked ground's square along its longer way, in its nodes. */
  const outOnBaked = (at: Node<"vec2">) => {
    const off = at.sub(uBaked.xy);
    return max(abs(uBakedInv.x.mul(off.x).add(uBakedInv.y.mul(off.y))), abs(uBakedInv.z.mul(off.x).add(uBakedInv.w.mul(off.y))));
  };
  // Where the sheet meets the baked ground it dips under it, by more than its cells' chords stand off the true ground,
  // so no line of sight slips between the two (a pale sliver on a far slope, RTX 4070, 26 Dec 2026).
  const sheetDip = Fn(() => {
    const out = outOnBaked(positionLocal.xy).div(max(uBaked.z, float(1)));
    return select(uBaked.z.greaterThan(0), uSheet.mul(SHEET_DIP).mul(float(1).sub(smoothstep(float(1), float(1.3), out))), float(0));
  })();
  const landShade = farLand.clear(positionLocal.xy, positionLocal.z, uSunR);
  // For what stands on the ground: placed about the eye, in the site's frame unless the view is levelled far along a flight.
  const uLevelled = uniform(0);
  const landVis = max(farLand.clear(positionWorld.xy.add(uEyeXY.xy), positionWorld.z.add(uEyeZ), uSunR), uLevelled) as Node<"float">;

  // The ground, true look: albedo lit by the sun through the air and by the sky, seen through the air.
  const trueNode = Fn(() => {
    // Where this look is: on the face, or the far edge of the sea stood beyond the horizon in specks. `positionWorld` itself
    // only where its rate of change is taken.
    const at = placeOnFace;
    const wet = corner("wet", "float");
    const onSheet = uSheet.greaterThan(0).and(wet.lessThan(0.01));
    const here = varying(positionLocal.xy);
    // The coarse sheet gives way to the baked ground inside its square, but for a strip at the rim that hides the join.
    // (Its cells chord across valleys, so where both were drawn it stood through the baked ground in hard-edged pieces.)
    Discard(onSheet.and(outOnBaked(here).lessThan(uBaked.z.mul(SHEET_GIVES_WAY))));
    // The near water runs on under the shore, for the baked ground to cut its edge. Past that ground's square nothing covers
    // it, and it lay over the coarse sheet's land in a hard grey band round every lake, a cell wide (Starbase from 2 km up,
    // RTX 4070, 31 Dec 2026). There it ends half way to the first dry sample.
    Discard(wet.greaterThan((1 + RUNS_ON) / 2).and(uBaked.z.greaterThan(0)).and(outOnBaked(here).greaterThan(uBaked.z)));
    // The ground finer than the sheet's cells: the same picture the baked ground draws (gpu-relief.ts), with its mean
    // roughness and its mean shares of bare rock and mantle.
    const nMesh = normalize(normalWorld);
    const px = relief.pixel();
    const rough = relief.at(here, vec3(1, 0, 0), vec3(0, 1, 0), px, uGrain.w, uGrainH.x, uGrit);
    const lies = max(float(1).div(float(1).add(dot(nMesh.xy, nMesh.xy).div(max(nMesh.z.mul(nMesh.z), float(1e-3))).mul(3))), float(0.35));
    const onIt = select(uSheet.greaterThan(0).and(wet.lessThanEqual(0.5)), float(1), float(0)); // to the very shore, where the water begins
    const n = normalize(nMesh.sub(vec3(rough.slope.x, rough.slope.y, 0).mul(lies).mul(onIt)));
    const mantled = groundCover(uGrainH.y, rough.rank, float(0.2), px.foot);
    const alb = corner("albedo", "vec3").mul(max(vec3(1, 1, 1).add(coverTint(uGrain.xyz, uGrainH.y, mantled).add(rough.rank.sub(0.5).mul(2 * MID_VARY)).mul(onIt)), vec3(0.05)));
    const sunLight = sunLightOn(n, at).mul(mix(float(1), landShade, onIt));
    const skyLight = skyLightOn(n, at).mul(mix(float(1), rough.open, onIt));
    const lampLight = lamps.lightOn(n, at);
    // Rock in true 3D (ground-solids.ts): no sun under a roof; in an open cut the sun reaches a point only if its ray
    // leaves through the opening (the cut's cross-section, its rim at the depth given); the rest is light scattered in
    // off the sunlit ground outside, at the vertex's share of daylight (fudge register, GU10-cave-daylight).
    const cave = corner("cave", "vec4");
    const caveSide = corner("caveSide", "vec3");
    const isCave = caveSide.z.greaterThan(0.5);
    const reach = cave.x.add(cave.z.mul(dot(vec2(uSun.x, uSun.y), vec2(caveSide.x, caveSide.y))).div(max(uSun.z, float(0.001))));
    const outOfCut = float(1).sub(smoothstep(cave.y, cave.y.add(max(float(0.3), cave.y.mul(0.02))), abs(reach))).mul(select(uSun.z.greaterThan(0), float(1), float(0)));
    const sunShare = select(isCave, select(caveSide.z.greaterThan(1.5), float(0), outOfCut), float(1));
    const scattered = select(isCave, alb.mul(uSunRgb.mul(sunT(at)).mul(max(uSun.z, float(0)))).mul(cave.w), vec3(0, 0, 0));
    // The sun off open ground by the baked ground's own law, or its square stands out where the eye looks along the ground.
    const sunAlb = select(onIt.greaterThan(0.5), sunReflect(uShineP, uShineQ, alb, n, at), alb);
    const land = weather.wetted(sunAlb).mul(sunLight.mul(sunShare)).add(weather.wetted(alb).mul(skyLight.mul(select(isCave, cave.w, float(1))).add(lampLight).add(scattered))).div(Math.PI).add(weather.sheen(n, at).mul(select(isCave, float(0), float(1)))).add(uGlow);
    // The sea: wave slopes on the water's normal, the sky mirrored in it by Fresnel's law and the sun's glint.
    const site = vec2(positionWorld.x.add(uEyeXY.x), positionWorld.y.add(uEyeXY.y));
    let sx: Node<"float"> = float(0);
    let sy: Node<"float"> = float(0);
    // The slopes too fine to show here: each train where it fades, and the ripples under them. They spread what the water mirrors.
    let unseen: Node<"float"> = float(0);
    for (let i = 0; i < MAX_TRAINS; i++) {
      const t = uTrain[i]!;
      const k = t.x;
      const dx = cos(t.w);
      const dy = cos(t.w.sub(Math.PI / 2));
      const phase = k.mul(site.x.mul(dx).add(site.y.mul(dy)));
      // A train finer than a pixel averages out: faded where its phase turns faster than once a few pixels.
      const fade = waveShows(fwidth(phase));
      const steep = t.y.mul(k);
      const slope = steep.mul(cos(phase.sub(t.z.mul(uTime)).add(uTrainPh[i]!))).mul(fade);
      unseen = unseen.add(steep.mul(steep).mul(float(1).sub(fade.mul(fade))).mul(0.5));
      sx = sx.add(slope.mul(dx));
      sy = sy.add(slope.mul(dy));
    }
    // A river's water: its ripples carried downstream at the flow's speed (none on still water).
    const flow = corner("flow", "vec3");
    const moving = select(flow.z.greaterThan(0), float(1), float(0));
    const carried = site.sub(vec2(flow.x, flow.y).mul(flow.z.mul(uFlowTime)));
    for (const rp of RIVER_RIPPLES) {
      const c = Math.cos(rp.turn_rad);
      const sn = Math.sin(rp.turn_rad);
      const dx = flow.x.mul(c).sub(flow.y.mul(sn));
      const dy = flow.x.mul(sn).add(flow.y.mul(c));
      const phase = carried.x.mul(dx).add(carried.y.mul(dy)).mul((2 * Math.PI) / rp.wavelength_m);
      const fade = waveShows(fwidth(phase));
      const slope = cos(phase).mul(rp.slope).mul(fade).mul(moving);
      unseen = unseen.add(float(1).sub(fade.mul(fade)).mul(moving).mul(rp.slope ** 2 / 2));
      sx = sx.add(slope.mul(dx));
      sy = sy.add(slope.mul(dy));
    }
    const [siteX, siteY] = [dFdx(site).toVar(), dFdy(site).toVar()];
    const fine = unseen.toVar();
    const tip = vec2(sx, sy).toVar();
    const glitter = vec2(0, 0).toVar();
    If(wet.greaterThan(0.5), () => {
      const r = ripplesNode(site, siteX, siteY, uRipples, uWind, uTime, uGravity);
      tip.addAssign(r.slope);
      fine.addAssign(r.unseen);
      glitter.assign(glitterNode(site, siteX, siteY, fine, uTime, uGravity));
      fine.mulAssign(1 - RIPPLES.glitter);
    });
    const nw = normalize(vec3(tip.x.negate(), tip.y.negate(), 1)).toVar();
    /** The same with the glitter's own slopes, for what shines on it from one place. */
    const nFine = normalize(vec3(tip.add(glitter).negate(), 1)).toVar();
    const view = normalize(at);
    const cosV = max(dot(view.negate(), nw), float(0));
    // Fresnel: the exact unpolarised split at the liquid's own index when the kernel sends it; Schlick's water-like
    // curve until then (fudge register).
    const mirrors = (c: Node<"float">) => select(uN.greaterThan(1), fresnelNode(max(uN, 1), c), float(0.02).add(float(0.98).mul(pow(max(float(1).sub(c), 0), 5))));
    const fres = mirrors(cosV).toVar();
    const refl = view.sub(nw.mul(dot(view, nw).mul(2)));
    // Never from under level: a slope turned that way mirrors the next wave. The least is the sky's own lowest row, as a
    // higher one gave all the far water one look at the sky, and a gap in the cloud there stood on it as a square.
    const up = vec3(refl.x, refl.y, max(refl.z, float(SKY_LEVEL)));
    const night = vec3(0, 0, 0).toVar();
    If(seaSky.uOn.greaterThan(0).and(wet.greaterThan(0.5)), () => night.assign(seaSky.mirrored(view, nFine, fine, mirrors)));
    const mirrored = weather.through(skyAlong(up).add(night), up, float(1e7), true);
    // The star's disc mirrored, and every other body's: one law (sea.ts `seaGlint`), the wave slopes too fine to draw spreading each into a path.
    const glintOf = (to: Node<"vec3">, wider: Node<"float">) => seaGlintNode(nFine, to, view.negate(), fine.add(wider), mirrors);
    const glint = uSunRgb.mul(sunT(at)).mul(weather.sunShare(at)).mul(glintOf(uSun, uSunWide)).toVar();
    If(uLightN.greaterThan(0).and(wet.greaterThan(0.5)), () => {
      for (let i = 0; i < SKY_LIGHTS; i++)
        If(uLightN.greaterThan(i), () => {
          const to = uLightAt[i]!.xyz;
          glint.addAssign(uLightRgb[i]!.mul(glintOf(to, uLightAt[i]!.w)).mul(weather.clearAlong(to)));
        });
    });
    // The water's body: light that went in, came back up from the liquid itself (the kernel's deep reflectance) or from
    // the floor seen through it, faded by the round trip, exp(−2 a z) (Beer–Lambert). Until the kernel sends the
    // liquid's numbers, the ground colour under the sea as before.
    const depth = corner("depth", "float");
    const floorAlb = vec3(corner("floor", "float"));
    const through = exp(uAbsorb.mul(depth.mul(-2)));
    const own = uDeep.mul(vec3(1, 1, 1).sub(through)).add(floorAlb.mul(through));
    const seaAlb = select(uHasBody.greaterThan(0.5), own, alb);
    const body = seaAlb.mul(uSunRgb.mul(sunT(at)).mul(max(dot(nw, uSun), float(0))).add(skyLight).add(lampLight)).div(Math.PI);
    const clear = body.mul(float(1).sub(fres)).add(mirrored.mul(fres)).add(glint);
    // Froth (W-sea4): streaks along the wind, cells 1 m across and 6 m along it; a cell is white when its hash falls
    // under the kernel's whitecap share, so the white area is that share on average (fudge register: where the froth
    // lies is a picture choice; how much is the kernel's). Lit like the ground, at the froth's own reflectance.
    // On a river the streaks lie along the flow and are carried with it.
    const fdx = mix(cos(uFoamDir), flow.x, moving);
    const fdy = mix(cos(uFoamDir.sub(Math.PI / 2)), flow.y, moving);
    const fsite = mix(site, carried, moving);
    const along = fsite.x.mul(fdx).add(fsite.y.mul(fdy)).div(6);
    const across = fsite.y.mul(fdx).sub(fsite.x.mul(fdy));
    const cover = max(uFoamCover, corner("froth", "float"));
    // Each cell holds at most one soft streak, an ellipse filling FOAM_FILL of the cell on average; a cell carries one
    // when its hash falls under cover / FOAM_FILL, so the white area is the kernel's share. The streak sits at a random
    // spot in its cell so the pattern does not read as a grid.
    const cell = vec2(along.floor(), across.floor());
    const hash = fract(sin(dot(cell, vec2(12.9898, 78.233))).mul(43758.5453));
    const jx = fract(hash.mul(17.0)).sub(0.5).mul(0.4);
    const jy = fract(hash.mul(131.0)).sub(0.5).mul(0.4);
    const fu = fract(along).sub(0.5).sub(jx).mul(2);
    const fv = fract(across).sub(0.5).sub(jy).mul(2);
    const fr = sqrt(fu.mul(fu).add(fv.mul(fv)));
    const blob = float(1).sub(smoothstep(float(0.35), float(0.95), fr));
    const carries = select(hash.lessThan(cover.div(FOAM_FILL)), float(1), float(0));
    // Too far off to make a streak out, across it or along it, the water is as white all over as they make it on average.
    const lost = smoothstep(float(0.25), float(0.75), max(fwidth(across), fwidth(along)));
    const foamy = mix(carries.mul(blob), min(cover, float(FOAM_FILL)), lost);
    const foamLit = vec3(max(uFoamAlb, moving.mul(RIVER_FOAM_ALBEDO))).mul(uSunRgb.mul(sunT(at)).mul(max(uSun.z, float(0))).add(skyLight)).div(Math.PI);
    const water = mix(clear, foamLit, foamy);
    const lit = mix(land, water, select(wet.greaterThan(0.5), float(1), float(0)));
    // Aerial perspective: the eye is at the origin, the point at `at` (camera-relative).
    const c = throughAir(lit, at).add(lampGlow(at)).mul(uExp);
    return vec4(c, 1);
  })();

  // Diagram looks: the chart colours, shaded, with contour lines every uC metres.
  const uInk = uniform(new Vector3(0.13, 0.13, 0.13));
  const uIndexInk = uniform(new Vector3(0.13, 0.13, 0.13));
  const uPaper = uniform(new Vector3(0.9, 0.9, 0.9));
  const uC = uniform(50);
  const uLow = uniform(0);
  const chartNode = Fn(() => {
    const col = attribute("chart", "vec3");
    const n = normalize(normalWorld);
    const shade = float(0.55).add(float(0.45).mul(max(dot(n, normalize(vec3(-0.5, 0.5, 0.8))), float(0))));
    const z = attribute("kernel_z", "float").sub(uLow);
    // Contours at three intervals (the chosen one, five and twenty-five times it), each faded out where its lines
    // would crowd closer than a few pixels on screen: a slope seen edge-on far off keeps only the index lines, so
    // the ground reads as a diagram at every distance instead of a field of aliased lines.
    // As on a printed map, every fifth line is the index colour, at every distance: where the finest lines have faded out
    // the next set is the finest left, so it takes the ink and every fifth of those the index colour.
    const room = (every: Node<"float">) => float(1).sub(smoothstep(float(0.12), float(0.3), fwidth(z.div(every))));
    const contour = (every: Node<"float">, ink: number, wide = 1.2) => {
      const u = z.div(every);
      const f = fract(u);
      const w = fwidth(u);
      const line = float(1).sub(smoothstep(float(0), max(w, float(1e-6)).mul(wide), min(f, float(1).sub(f))));
      // Level ground (a sea at its datum, a flat plain on a contour's level) has no lines at all: without this the
      // contour sits exactly on the surface and every pixel flickers on and off it.
      const fade = smoothstep(float(1e-5), float(1e-4), w).mul(room(every));
      return line.mul(fade).mul(ink);
    };
    // A faint ground grid every five contour intervals, east and north in the site's frame, so level ground (a plain
    // with no contour crossing it) still reads as ground running away to the horizon.
    const gridLine = (u: Node<"float">) => {
      const f = fract(u);
      const w = fwidth(u);
      const line = float(1).sub(smoothstep(float(0), max(w, float(1e-6)).mul(1.2), min(f, float(1).sub(f))));
      return line.mul(float(1).sub(smoothstep(float(0.12), float(0.3), w))).mul(0.14);
    };
    const gx = positionWorld.x.add(uEyeXY.x).div(uC.mul(5));
    const gy = positionWorld.y.add(uEyeXY.y).div(uC.mul(5));
    const lines = max(contour(uC, 0.65), max(gridLine(gx), gridLine(gy)));
    const fifth = mix(vec3(uInk), vec3(uIndexInk), room(uC));
    const c = mix(mix(mix(col.mul(shade), vec3(uInk), lines), fifth, contour(uC.mul(5), 0.9, 1.6)), vec3(uIndexInk), contour(uC.mul(25), 0.95, 1.6));
    return vec4(c, 1);
  })();
  const wireNode = vec4(vec3(uInk), 1);
  // Wireframe looks (WF1): the lines' ink, the ground's colour for Flat's fill and Flat lit's washed tone.
  const uWireInk = uniform(new Vector3(0.13, 0.13, 0.13));
  const uWireGround = uniform(new Vector3(1, 1, 1));
  const uWireFill = uniform(new Vector3(0.6, 0.6, 0.6));
  const uPixel = uniform(1e-3); // one pixel's angle, radians
  const uBeam = uniform(0); // 1 on a vector screen
  const uSpotInk = uniform(new Vector3(1, 1, 1)); // Vector's bright points
  const uSpotEye = uniform(new Vector3()); // the eye, where the grids' own points are measured from
  // The ship's screen's relief: the world's middle from the eye, and the heights its tone runs between (equal: none).
  const uMiddle = uniform(new Vector3(0, 0, -1));
  const uAbove = uniform(0); // the eye over the datum
  const uRelief = uniform(new Vector2(0, 0));
  /** Height over the datum at a place from the eye, as the difference of two near-equal lengths without losing it. */
  const datumHeight = (p: Node<"vec3">): Node<"float"> => {
    const [m, up] = [length(uMiddle), length(p.sub(uMiddle))];
    return dot(p, p.sub(uMiddle.mul(2))).div(up.add(m)).add(uAbove) as Node<"float">;
  };
  /** One height's lines (every `every` m), a pixel or so wide, gone where they would crowd and on level ground. */
  const reliefLine = (z: Node<"float">, every: Node<"float">): Node<"float"> => {
    const u = z.div(every);
    const w = fwidth(u);
    const f = fract(u);
    return float(1).sub(smoothstep(float(0), max(w, float(1e-6)).mul(1.3), min(f, float(1).sub(f)))).mul(smoothstep(float(1e-5), float(1e-4), w)).mul(float(1).sub(smoothstep(float(0.1), float(0.25), w))) as Node<"float">;
  };
  /**
   * Flat lit's ground (rgb): its shaded tone, and on the ship's screen brighter with height and ruled with contours. A coarse
   * sheet brings its corners' heights: its cells are so wide that their flat faces cut under the world's curve, and heights read
   * from where they lie would draw that as hills.
   */
  const litGround = (sheet: boolean) => Fn(() => {
    // A vector screen's beam draws lines and nothing between them, so its ground keeps its contours and has no tone.
    const flat = mix(vec3(uWireFill).mul(flatShade()), vec3(uWireGround), uBeam);
    const z = sheet ? (attribute("kernel_z", "float") as Node<"float">) : datumHeight(positionWorld);
    const high = clamp(z.sub(uRelief.x).div(max(uRelief.y.sub(uRelief.x), float(1))), 0, 1);
    const lines = RELIEF_LINES.map(([every, ink]) => reliefLine(z, float(every)).mul(ink)).reduce((a, b) => max(a, b) as Node<"float">);
    return select(uRelief.y.greaterThan(uRelief.x), mix(flat.mul(high.mul(1.1).add(0.65)), vec3(uWireInk), lines), flat);
  })();
  const wireShows = (p: Node<"vec3">, n: Node<"vec3">, cell_m: Node<"float">) => {
    const far = max(length(p), float(1e-3));
    const across = cell_m.div(far.mul(uPixel));
    const along = across.mul(max(abs(dot(p, n)).div(far), float(1e-3)));
    // Where contours say the heights, the grid is only the ground they lie on.
    return select(uRelief.y.greaterThan(uRelief.x), float(0.28), float(1)).mul(pow(min(float(WIRE_COVERS).div(float(1).div(across).add(float(1).div(along))), float(1)), float(1.5)));
  };
  /** One of Vector's bright points on the ground, brighter than its lines, which are as strong as `shows`: a round core in a soft halo (wire-look.ts vectorSpot). */
  const spotLight = (shows: Node<"float">) => {
    const r = length(uv().sub(0.5)).mul(2);
    return vec4(vec3(uSpotInk), select(r.lessThan(0.25), float(1), pow(max(float(1).sub(r.sub(0.25).div(0.75)), float(0)), float(2)).mul(0.55)).mul(clamp(shows.mul(3), 0, 1)));
  };
  /** Its place from the eye, nearer along the same look, so the slope it stands on (normal `n`) does not cut it in half. */
  const spotNear = (p: Node<"vec3">, n: Node<"vec3">): Node<"vec3"> => {
    const far = max(length(p), float(1e-3));
    return p.mul(float(1).sub(min(uPixel.mul(8).div(max(abs(dot(p, n)).div(far), float(1e-3))), float(0.05)))) as Node<"vec3">;
  };
  /**
   * A line's place on the page. No card pulls a line as it pulls a face, so its layer's pull is done here: nearer along
   * the same look, by as many pixels' worth of the ground's slope, and most of one more, since a drawn line strays from
   * its own place (not a whole one: the finer ring's faces must still hide it). Without it half of each line sank in
   * the ground.
   */
  const linePull = (n: Node<"vec3">, layer: number) => {
    const far = max(length(positionWorld), float(1e-3));
    return min(uPixel.mul(2 * layer + 0.9).div(max(abs(dot(positionWorld, n)).div(far), float(1e-3))), float(0.05)) as Node<"float">;
  };
  const lineAt = (n: Node<"vec3">, layer: number): Node<"vec4"> => cameraProjectionMatrix.mul(vec4(positionView.mul(float(1).sub(linePull(n, layer))), 1)) as Node<"vec4">;
  const lineDepth = (n: Node<"vec3">, layer: number) => pulledDepth(linePull(n, layer));
  /**
   * A coarse sheet is not drawn in Wireframe where the baked ground is, as in True: its lines are laid otherwise, and through the
   * baked ground's, whose faces stand back from their own lines, they showed as rows of dots. Its faces run on under the rim, as in True, to
   * hide the join; its lines stop there. (`within`: how much of the baked square is given up.)
   * Nor are lines past the horizon drawn, whose look goes well under the world's round: the widest ground runs on round it for a
   * flight that starts high, and its far edge showed as a band of dots through the hills (RTX 4070, 29 Dec 2026).
   */
  const underRound = (p: Node<"vec3">) => {
    const [d, eyeUp] = [length(p), uRound.add(uEyeZ)];
    const near = clamp(p.z.negate().div(max(d, float(1))).mul(eyeUp), float(0), d);
    // How far under the eye's own level the look's nearest place to the world's middle lies, less its height: kept to small numbers.
    const low = near.mul(near).negate().sub(near.mul(p.z).div(max(d, float(1))).mul(2).mul(eyeUp)).div(eyeUp.mul(2));
    return low.sub(uEyeZ).greaterThan(UNDER_ROUND_M);
  };
  const givesWay = (c: Node<"vec4">, within: number): ReturnType<typeof vec4> =>
    Fn(() => {
      Discard(uSheet.greaterThan(0).and(attribute("wet", "float").lessThan(0.01)).and(outOnBaked(varying(positionLocal.xy)).lessThan(uBaked.z.mul(within))));
      return c;
    })() as unknown as ReturnType<typeof vec4>;
  // The ground's faces look up; a thing standing on it has walls and undersides, so its faces look at the eye.
  const shadeOf = (stands: boolean) => Fn(() => {
    const nw = normalize(cross(dFdx(positionWorld), dFdy(positionWorld)));
    const out = select((stands ? dot(nw, positionWorld).negate() : nw.z).lessThan(0), nw.negate(), nw);
    return float(FLAT_LIT_AMBIENT).add(float(1 - FLAT_LIT_AMBIENT).mul(max(dot(out, uSun), float(0))));
  });
  const flatShade = shadeOf(false);
  // What stands on an empty canvas while True's shaders are built: the ground in its own colour under the light and the air of
  // the world it is on, in a few numbers worked out by the processor (ground-air.ts `fewColours`), at True's own exposure.
  const [uFewLow, uFewHigh, uFewGround, uFewPer] = [uniform(new Vector3()), uniform(new Vector3()), uniform(new Vector3()), uniform(new Vector3())];
  const printed = (light: Node<"vec3">) => neutralToneMapping(light, float(1)) as Node<"vec3">;
  const plainNode = Fn(() => {
    const keeps = exp(uFewPer.mul(length(positionWorld)).negate());
    const own = attribute("albedo", "vec3").mul(uFewGround).mul(flatShade()).div(Math.PI);
    return vec4(printed(own.mul(keeps).add(uFewLow.mul(vec3(1, 1, 1).sub(keeps)))), 1);
  })();
  const plainSkyMat = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false });
  plainSkyMat.colorNode = Fn(() => vec4(printed(mix(uFewLow, uFewHigh, pow(clamp(normalize(positionWorld).z, 0, 1), 0.5))), 1))();
  // How far the waves lift the cut water at a corner of it: the very trains the surface's slopes are drawn from, as
  // `swellAt` and `swellShare` have it for whatever floats there.
  const swellRise = Fn(() => {
    const p = positionLocal.xy;
    const far = max(abs(p.x.sub(uSwell.x)), abs(p.y.sub(uSwell.y)));
    const cell = max(uSwell.w, far.div(32));
    const inside = float(1).sub(smoothstep(float(0.7), float(0.97), far.div(max(uSwell.z, float(1)))));
    let rise: Node<"float"> = float(0);
    let most: Node<"float"> = float(0);
    for (let i = 0; i < MAX_TRAINS; i++) {
      const t = uTrain[i]!;
      const at = t.x.mul(p.x.mul(cos(t.w)).add(p.y.mul(cos(t.w.sub(Math.PI / 2))))).sub(t.z.mul(uTime)).add(uTrainPh[i]!);
      const share = smoothstep(float(4), float(8), float(2 * Math.PI).div(max(t.x, float(1e-6))).div(cell));
      rise = rise.add(t.y.mul(share).mul(cos(at.sub(Math.PI / 2))));
      most = most.add(t.y);
    }
    return rise.mul(inside).mul(min(float(1), attribute("depth", "float").mul(SHOAL).div(max(most, float(1e-3))))).mul(attribute("wet", "float"));
  });
  // One set of materials per layer: a finer ring is pulled toward the eye where it overlaps a coarser one.
  const layers = new Map<number, { true: MeshBasicNodeMaterial; waves: MeshBasicNodeMaterial; plain: MeshBasicNodeMaterial; chart: MeshBasicNodeMaterial; wire: MeshBasicNodeMaterial; line: LineBasicNodeMaterial; lineAdd: LineBasicNodeMaterial; fill: MeshBasicNodeMaterial; fillLit: MeshBasicNodeMaterial }>();
  const matsFor = (layer: number) => {
    let e = layers.get(layer);
    if (!e) {
      const make = (node: typeof wireNode, wireframe = false, dip = false, waves = false) => {
        const m = new MeshBasicNodeMaterial({ wireframe });
        m.colorNode = node;
        if (layer > 0) ((m.polygonOffset = true), (m.polygonOffsetFactor = -2 * layer), (m.polygonOffsetUnits = -4 * layer));
        // The tide raises and lowers the sea surface (wet vertices) about mean sea level.
        const tide = attribute("wet", "float").mul(uTide);
        const up = waves ? tide.add(swellRise()) : tide;
        m.positionNode = positionLocal.add(vec3(0, 0, dip ? up.sub(sheetDip) : up));
        m.depthNode = faceDepth();
        return m;
      };
      // Wireframe's lines (the grid's rows, wireQuadEdges) and fills, the sea's tide on them as on the ground.
      const line = (add: boolean) => {
        const m = new LineBasicNodeMaterial({ transparent: true, depthWrite: false, ...(add ? { blending: AdditiveBlending } : {}) });
        m.colorNode = givesWay(vec4(vec3(uWireInk), select(underRound(positionWorld), float(0), float(1)).mul(wireShows(positionWorld, normalWorld, attribute("cell", "float") as Node<"float">)).mul(add ? 0.85 : 1)), 1);
        m.positionNode = positionLocal.add(vec3(0, 0, attribute("wet", "float").mul(uTide).sub(sheetDip)));
        m.vertexNode = lineAt(normalWorld, layer);
        m.depthNode = lineDepth(normalWorld, layer);
        return m;
      };
      const fill = make(givesWay(vec4(vec3(uWireGround), 1), SHEET_GIVES_WAY), false, true);
      const fillLit = make(givesWay(vec4(litGround(true), 1), SHEET_GIVES_WAY), false, true);
      // Faces a hair behind their own lines, on top of the layer's own pull toward the eye.
      for (const m of [fill, fillLit]) ((m.polygonOffset = true), (m.polygonOffsetFactor = (m.polygonOffsetFactor || 0) + 1), (m.polygonOffsetUnits = (m.polygonOffsetUnits || 0) + 2));
      e = { true: make(trueNode, false, true), waves: make(trueNode, false, true, true), plain: make(plainNode), chart: make(chartNode), wire: make(wireNode, true), line: line(false), lineAdd: line(true), fill, fillLit };
      layers.set(layer, e);
    }
    return e;
  };
  /**
   * Plain ground on a canvas with nothing on it: no last picture to keep, and in WebGL2 True's shaders were 19 s in the
   * building over an empty page (RTX 4070, 30 Dec 2026). The tiles' own ground, which every look has, in a small shader.
   */
  const drawPlain = (f: SurfaceFrame) => {
    const few = f.air ? fewColours(f.air, f.eye[2], f.forward, f.sun) : { low: [0, 0, 0], high: [0, 0, 0], ground: [1, 1, 1].map(() => Math.max(0, f.sun[2])), per_m: [0, 0, 0] };
    for (const [u, v] of [[uFewLow, few.low], [uFewHigh, few.high], [uFewGround, few.ground]] as const) u.value.set(...(v.map((x, c) => x * f.sunRgb[c]! * f.exposure) as [number, number, number]));
    uFewPer.value.set(...(few.per_m as [number, number, number]));
    const shown: Object3D[] = [];
    for (const x of [...scene.children, ...site.children]) if (x !== site && x.visible) ((x.visible = false), shown.push(x));
    const worn = order.filter((s) => !s.looks || s.looks.includes("3d")).map((s) => {
      const m = meshes.get(s.key)!;
      const was = m.material;
      m.material = matsFor(s.layer).plain;
      m.visible = true;
      return { m, was };
    });
    dome.material = plainSkyMat;
    dome.visible = true;
    renderer.render(scene, camera);
    dome.material = skyMat;
    dome.visible = false;
    for (const { m, was } of worn) ((m.material = was), (m.visible = false));
    for (const x of shown) x.visible = true;
    return worn.length > 0;
  };
  const allMats = () => [skyMat, plainSkyMat, ...worlds.materials(), ...[...layers.values()].flatMap((e) => [e.true, e.plain, e.chart, e.wire, e.line, e.lineAdd, e.fill, e.fillLit])];

  // The sun's shadows from what stands on the ground (LT2, gpu-shadow.ts): the rocks and the lander cast onto the
  // ground, the rocks and the lander; sunlight bounced once off the ground lights what faces it (cliffs, a rock's flank,
  // the hull's underside): a surface of normal n sees the ground below by (1 − n_z) / 2, lit by the sun on level ground.
  const shadow = createSunShadow();
  let landerKey = "";
  let keyShip: unknown = null;
  let shipN = 0;
  /** How tightly a dome's pane throws the sun: about 3 degrees across (fudge register, BM2-town). */
  const GLASS_TIGHT = 900;
  // The ground's reflectance round the site for the bounce (GpuDraw.groundAlbedo; fudge row LT2-bounce-albedo).
  const uGroundAlb = uniform(new Vector3(0.18, 0.18, 0.18));
  const bounce = (p: Node<"vec3">, n: Node<"vec3">) => uGroundAlb.mul(sunLightOn(vec3(0, 0, 1), p)).mul(float(1).sub(n.z).mul(0.5));
  // The lander on the ground (LR6): lit as the ground is, by the sun through the air and by the sky; its lamps glow.
  /** A surface that shines: paint's scattered light as below, and a mirror's share of the sun, the sky and the lit ground where
   * the look bounces to them (Cook and Torrance's form with GGX and Schlick's Fresnel, as three.js's own lights have it). */
  const shining = (alb: Node<"vec3">, s: SurfaceLook, n: Node<"vec3">, p: Node<"vec3">): Node<"vec3"> => {
    const [metal, rough] = [s.metal as Node<"float">, clamp(s.rough as Node<"float">, 0.08, 1)];
    const look = normalize(p);
    const sun = sunLightOn(n).mul(shadow.sunVis(p, n)).mul(landVis);
    const scattered = weather.wetted(alb).mul(float(1).sub(metal)).mul(sun.add(skyLightOn(n)).add(bounce(p, n)).add(lamps.lightOn(n, p))).div(Math.PI);
    const f0 = mix(vec3(0.04), alb, metal);
    const nv = clamp(dot(n, look).negate(), 0.02, 1);
    const half = normalize(uSun.sub(look));
    const nh = clamp(dot(n, half), 0, 1);
    const a2 = pow(rough, 4);
    const d = nh.mul(nh).mul(a2.sub(1)).add(1);
    const nl = max(dot(n, uSun), 0.02);
    const hides = float(0.5).div(max(mix(nl.mul(nv).mul(2), nl.add(nv), rough.mul(rough)), 1e-3));
    const glint = sun.mul(a2.div(d.mul(d).mul(Math.PI))).mul(hides).mul(f0.add(vec3(1).sub(f0).mul(pow(float(1).sub(clamp(dot(half, look).negate(), 0, 1)), 5))));
    const way = look.sub(n.mul(dot(n, look).mul(2)));
    const soft = rough.mul(rough).add(0.03);
    const sky = skyLightOn(vec3(0, 0, 1)).div(Math.PI);
    const land = uGroundAlb.mul(sunLightOn(vec3(0, 0, 1)).add(skyLightOn(vec3(0, 0, 1)))).div(Math.PI);
    const back = mix(land, sky, smoothstep(soft.negate(), soft, way.z)).mul(f0.add(vec3(1).sub(f0).mul(pow(float(1).sub(nv), 5)).mul(float(1).sub(rough))));
    return scattered.add(glint).add(back).add(weather.sheen(n, p)) as Node<"vec3">;
  };
  /** A thing's own light as it reaches the eye, straight through the weather between. */
  const shines = (radiance: Node<"vec3">) => radiance.mul(weather.straight(normalize(positionWorld), length(positionWorld))).mul(uExp);
  const hullPaint: LanderPaint = {
    lit: (alb, look) =>
      Fn(() => {
        const n = (look ? look.normal : normalize(normalWorld)) as Node<"vec3">;
        const p = positionWorld;
        if (look) return vec4(weather.through(shining(alb, look, n, p), normalize(p), length(p)).mul(uExp), 1);
        const lit = weather.wetted(alb).mul(sunLightOn(n).mul(shadow.sunVis(p, n)).mul(landVis).add(skyLightOn(n)).add(bounce(p, n)).add(lamps.lightOn(n, p))).div(Math.PI).add(weather.sheen(n, p));
        return vec4(weather.through(lit, normalize(p), length(p)).mul(uExp), 1);
      })(),
    glow: (radiance) => vec4(shines(radiance), 1),
    seen: () => weather.straight(normalize(positionWorld), length(positionWorld)),
    // A lamp's own face hides what is behind it, so what the weather between sends back shows over it.
    // In a function of its own, or what the weather keeps for both sides of its choice is written into each (gpu-weather.ts `through`).
    lamp: (radiance) => Fn(() => vec4(weather.through(vec3(0, 0, 0), normalize(positionWorld), length(positionWorld)).mul(uExp).add(shines(radiance)), 1))(),
    ink: vec4(vec3(uInk), 1),
    // A drawing's own shade: the less a face looks up, the more ink in it.
    paper: vec4(mix(vec3(uPaper), vec3(uInk), float(1).sub(clamp(normalize(normalWorld).z, 0, 1)).mul(0.22)), 1),
    wire: { ink: vec4(vec3(uWireInk), 1), flat: vec4(vec3(uWireGround), 1), lit: vec4(vec3(uWireFill).mul(shadeOf(true)()), 1) },
    // Clear panes (Schlick's fit to Fresnel's law for glass of index 1.5, both faces): the sky along the mirrored look, and
    // the sun where the pane throws it at the eye, spread as a pane that is not quite flat spreads it.
    glass: Fn(() => {
      const look = normalize(positionWorld);
      const out = normalize(normalWorld);
      const n = out.mul(select(dot(out, look).greaterThan(0), float(-1), float(1)));
      const share = float(0.04).add(float(0.96).mul(pow(float(1).sub(clamp(dot(n, look).negate(), 0, 1)), 5)));
      const back = share.mul(2).div(share.add(1));
      const way = look.sub(n.mul(dot(n, look).mul(2)));
      const sky = skyLightOn(vec3(0, 0, 1)).div(Math.PI).mul(smoothstep(-0.1, 0.15, way.z));
      const glint = sunLightOn(uSun).mul(pow(max(dot(way, uSun), 0), GLASS_TIGHT)).mul((GLASS_TIGHT + 1) / (2 * Math.PI));
      return vec4(weather.through(sky.add(glint), look, length(positionWorld)).mul(uExp), back);
    })(),
  };
  // Light goes far into a cloud and out again: its lit side turns slowly to its dark one, and a flame behind it shows.
  hullPaint.cloud = (alb, n, hides) => {
    const p = positionWorld;
    const round = max(dot(n, uSun).mul(0.55).add(0.45), 0.06);
    const lit = alb.mul(sunLightOn(uSun).mul(round).add(skyLightOn(normalize(n.add(vec3(0, 0, 0.7))))).add(bounce(p, n)).add(lamps.lightOn(n, p)).add(lamps.lightOn(n.negate(), p).mul(0.45))).div(Math.PI);
    return vec4(weather.through(lit, normalize(p), length(p)).mul(uExp), hides);
  };
  const lander = createLander(hullPaint);
  site.add(lander.group);
  castShadows(lander.group);
  // Built things (GC1), in the same paint, casting onto the ground and each other.
  const builtHere = createBuilt(hullPaint);
  site.add(builtHere.group);
  let builtN = 0;
  // A rocket on its pad or leaving it (LP3), made when one is first asked for.
  let launch: LaunchOnGround | null = null;
  let launchKey = "";
  const pane = createWindow(uWireInk, uWireGround);
  scene.add(pane.mesh);

  // The baked ground (GU2): lit by the same sun and sky, and seen through the same air (GU1's shared tables).
  let ground: GroundGpu | null = null;
  let groundMap: GroundClipmap | null = null;
  /** What `ground` was made for: its size, its levels and how hard it works the card. */
  let groundMade: unknown[] = [];
  let bakedKey = "";
  let groundLast: ReturnType<GroundGpu["place"]> | null = null;
  const groundLight = {
    lit: (alb: Node<"vec3">, n: Node<"vec3">, p: Node<"vec3">, shadow: Node<"float">, sky: Node<"float">) => weather.wetted(alb).mul(sunLightOn(n, p).mul(shadow).add(skyLightOn(n, p).mul(sky)).add(lamps.lightOn(n, p))).div(Math.PI).add(weather.sheen(n, p).mul(sky)),
    sunned: (alb: Node<"vec3">, n: Node<"vec3">, p: Node<"vec3">, shadow: Node<"float">) => weather.wetted(alb).mul(sunLightOn(n, p).mul(shadow)).div(Math.PI),
    seen: (c: Node<"vec3">, p: Node<"vec3">, share?: Node<"float">) => throughAir(c.add(uGlow), p, share).add(lampGlow(p)).mul(uExp),
    sunVis: (p: Node<"vec3">, n: Node<"vec3">) => shadow.sunVis(p, n),
    landVis,
    bounce,
    wet: weather.wet,
    // The near ground's Wireframe lines are drawn only in Wireframe: in the look's ink (wire-look.ts).
    ink: vec3(uWireInk),
    wireShows,
    lineAt: (n: Node<"vec3">) => lineAt(n, 0),
    lineDepth: (n: Node<"vec3">) => lineDepth(n, 0),
    spotLight,
    spotNear,
    faces: { flat: () => vec4(vec3(uWireGround), 1), "flat-lit": () => vec4(litGround(false), 1) },
  };

  const meshes = new Map<string, Mesh>();
  /** What the last frame left out for an eye shut in a cave (`sealed`), to be shown again. */
  const shutOut: Object3D[] = [];
  // Each mesh's grid lines for Wireframe (`linesOf`): the same vertices (so the tide moves them too), their own index.
  const edges = new Map<string, LineSegments>();
  /** Grids with fewer cells for Wireframe, made when first drawn so: how many cells go into one, its rows and its faces. */
  const coarse = new Map<string, { s: number; rows: LineSegments; faces: Mesh }>();
  let order: SurfaceMesh[] = [];
  /** Whether a piece has any water on it, looked for once. */
  const waters = new WeakMap<SurfaceMesh, boolean>();
  const watery = (m: SurfaceMesh): boolean => {
    let has = waters.get(m);
    if (has === undefined) waters.set(m, (has = !!m.wet?.some((w) => w > 0.5)));
    return has;
  };
  /** Vector's bright points: one where each grid's rows cross, made when first drawn so, for the rows it was made from. */
  const spots = new Map<string, Sprite>();
  const spotMat = new PointsNodeMaterial({ sizeAttenuation: false, transparent: true, blending: AdditiveBlending, depthWrite: false });
  {
    const at = attribute("spotAt", "vec3") as Node<"vec3">;
    const up = attribute("spotUp", "vec3") as Node<"vec3">;
    const how = attribute("spotHow", "vec3") as Node<"vec3">; // its cell's size, its share of the tide, unused
    const stands = at.add(vec3(0, 0, how.y.mul(uTide)));
    const seen = stands.sub(uSpotEye);
    spotMat.positionNode = spotNear(seen, up).add(uSpotEye);
    // Hidden where its lines are: a coarse sheet gives way to the baked ground.
    const hidden = uSheet.greaterThan(0).and(how.y.lessThan(0.01)).and(outOnBaked(at.xy).lessThan(uBaked.z));
    spotMat.colorNode = spotLight(varying(select(hidden, float(0), wireShows(seen, up, how.x))));
  }
  const spotsOf = (key: string, rows: LineSegments): Sprite => {
    const had = spots.get(key);
    if (had?.userData.rows === rows.geometry) return had;
    if (had) (site.remove(had), had.geometry.dispose());
    const g = rows.geometry;
    const used = [...new Set(g.getIndex()!.array)];
    const list = (of: (i: number) => readonly [number, number, number]) => Float32Array.from(used.flatMap(of));
    const [p, n, wet, cell] = ["position", "normal", "wet", "cell"].map((k) => g.getAttribute(k)) as [BufferAttribute, BufferAttribute, BufferAttribute, BufferAttribute];
    const made = dotSprite({ spotAt: list((i) => [p.getX(i), p.getY(i), p.getZ(i)]), spotUp: list((i) => [n.getX(i), n.getY(i), n.getZ(i)]), spotHow: list((i) => [cell.getX(i), wet.getX(i), 0]) }, spotMat);
    made.userData.rows = g;
    made.userData.sheet = rows.userData.sheet;
    made.renderOrder = rows.renderOrder + 1;
    spots.set(key, made);
    site.add(made);
    return made;
  };
  const drop = (key: string) => {
    const dots = spots.get(key);
    if (dots) (site.remove(dots), dots.geometry.dispose(), spots.delete(key));
    for (const m of [meshes.get(key), edges.get(key), coarse.get(key)?.rows, coarse.get(key)?.faces]) if (m) (site.remove(m), m.geometry.dispose());
    meshes.delete(key);
    edges.delete(key);
    coarse.delete(key);
  };
  const dropAll = () => [...meshes.keys()].forEach(drop);
  const addMeshes = (list: readonly SurfaceMesh[]) => {
    for (const s of list) {
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(s.positions, 3));
      // Everything but the position (and the normals made from it) rides in ONE interleaved buffer: WebGPU allows 8
      // vertex buffers a pipeline, and one buffer an attribute here made 12, so the land's pipeline failed and
      // nothing drew on WebGPU (found on the RTX 4070, 11 Dec 2026). WebGL2 never minded.
      const nv = s.kernel_z.length;
      const parts: [string, number, ArrayLike<number> | null, number][] = [
        ["albedo", 3, s.albedo, 0],
        ["chart", 3, s.chart, 0],
        ["kernel_z", 1, s.kernel_z, 0],
        ["wet", 1, s.wet ?? null, 0],
        ["depth", 1, s.depth ?? null, 1e4],
        ["floor", 1, s.floor ?? null, Number.NaN],
        ["flow", 3, s.flow ?? null, 0],
        ["froth", 1, s.froth ?? null, 0],
        ["cave", 4, s.cave ?? null, 0],
        ["caveSide", 3, s.caveSide ?? null, 0],
      ];
      const stride = parts.reduce((a, p) => a + p[1], 0);
      const packed = new Float32Array(nv * stride);
      const ib = new InterleavedBuffer(packed, stride);
      let off = 0;
      for (const [name, size, src, fill] of parts) {
        for (let i = 0; i < nv; i++)
          for (let k = 0; k < size; k++) {
            // A missing floor reads the albedo's green, as before.
            const v = src ? src[i * size + k]! : Number.isNaN(fill) ? s.albedo[i * 3 + 1]! : fill;
            packed[i * stride + off + k] = v;
          }
        g.setAttribute(name, new InterleavedBufferAttribute(ib, size, off));
        off += size;
      }
      g.setIndex(new BufferAttribute(s.indices, 1));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      if (s.swell) uSwell.value.set(s.swell.x, s.swell.y, s.swell.reach_m, s.swell.cell_m);
      const m = new Mesh(g, s.swell ? matsFor(s.layer).waves : matsFor(s.layer).true);
      m.frustumCulled = false;
      m.renderOrder = s.layer;
      m.userData.sheet = s.sheet ?? 0;
      meshes.set(s.key, m);
      site.add(m);
    }
  };
  /** Mesh `s`'s grid lines, made when Wireframe first draws them: True never does, and finding them took as long as the ground itself. */
  const linesOf = (s: SurfaceMesh) => {
    const had = edges.get(s.key);
    if (had) return had;
    const g = meshes.get(s.key)!.geometry;
    const eg = new BufferGeometry();
    for (const name of ["position", "normal", "wet"]) eg.setAttribute(name, g.getAttribute(name));
    const rows = wireQuadEdges(s.positions, s.indices);
    eg.setIndex(new BufferAttribute(rows, 1));
    eg.setAttribute("cell", new BufferAttribute(cellsOf(s.positions, rows), 1));
    eg.boundingSphere = g.boundingSphere;
    const ls = new LineSegments(eg, matsFor(s.layer).line);
    ls.frustumCulled = false;
    ls.renderOrder = s.layer;
    ls.userData.sheet = s.sheet ?? 0;
    edges.set(s.key, ls);
    site.add(ls);
    return ls;
  };
  /** Mesh `s` with `step` by `step` of its cells drawn as one, sharing its points. */
  const coarserOf = (s: SurfaceMesh, step: number) => {
    const had = coarse.get(s.key);
    if (had?.s === step) return had;
    if (had) for (const o of [had.rows, had.faces]) (site.remove(o), o.geometry.dispose());
    const g = meshes.get(s.key)!.geometry;
    const cut = coarserGrid(s.indices, s.grid!, step);
    const part = (index: Uint32Array) => {
      const to = new BufferGeometry();
      for (const name of ["position", "normal", "wet", "kernel_z"]) to.setAttribute(name, g.getAttribute(name));
      to.setIndex(new BufferAttribute(index, 1));
      to.boundingSphere = g.boundingSphere;
      return to;
    };
    const lines = part(cut.rows);
    lines.setAttribute("cell", new BufferAttribute(cellsOf(s.positions, cut.rows), 1));
    const made = { s: step, rows: new LineSegments(lines, matsFor(s.layer).line), faces: new Mesh(part(cut.faces), matsFor(s.layer).fill) };
    for (const o of [made.rows, made.faces]) ((o.userData.sheet = s.sheet ?? 0), (o.frustumCulled = false), (o.renderOrder = s.layer), site.add(o));
    coarse.set(s.key, made);
    return made;
  };
  const bg = new Color();
  const ink = new Color();
  let lastLook = "";
  const tiltAxis = new Vector3();
  /** A turn whose columns are the dome's axes in the site's frame, each turned again. */
  const turnedRows = (t: readonly (readonly [number, number, number])[], by: (v: readonly [number, number, number]) => [number, number, number]): [number, number, number][] => {
    const cols = [0, 1, 2].map((c) => by([t[0]![c]!, t[1]![c]!, t[2]![c]!]));
    return [0, 1, 2].map((r) => [cols[0]![r]!, cols[1]![r]!, cols[2]![r]!]);
  };
  return {
    backend,
    setMeshes(list) {
      dropAll();
      order = list;
      addMeshes(list);
    },
    swapMeshes(list) {
      const now = new Map(list.map((s) => [s.key, s]));
      for (const k of now.keys()) drop(k);
      const drawn = list.filter((s) => s.indices.length);
      order = [...order.filter((s) => !now.has(s.key)), ...drawn];
      addMeshes(drawn);
    },
    heatBells: (glow, k) => lander.bells(glow, k),
    feelLander(f) {
      lander.feel(f);
    },
    setLander(l) {
      lander.set(l);
      // The shadow pass's key: where it stands and how it is set (it re-settles as the drawn ground under it sharpens);
      // the ship's model only by its identity, never its mesh's numbers.
      if (l?.ship && l.ship !== keyShip) (keyShip = l.ship), shipN++;
      landerKey = l ? `${l.at_m}|${Math.round(l.ground_m * 1000)}|${l.slope?.map((v) => Math.round(v * 1e4)) ?? ""}|${l.legs_m?.map((v) => Math.round(v * 1000)) ?? ""}|${l.height_m}|${l.ship ? shipN : 0}|${l.heading_deg}|${Math.round((l.next ?? 0) * 200)}|${l.flight ? `${l.flight.up.map((v) => Math.round(v * 1e3))}|${l.flight.legs_out}|${l.flight.chute_m > 0}` : ""}` : "";
    },
    setBuilt(things, lamp, soil, library) {
      builtHere.set(things, lamp, soil, library);
      castShadows(builtHere.group);
      builtN++;
    },
    setLaunch(things, lamp, soil, library) {
      if (!things) {
        if (launch) site.remove(launch.group), launch.dispose(), (launch = null);
        launchKey = "";
        return;
      }
      if (!launch) site.add((launch = createLaunch(hullPaint)).group);
      launch.set(things, lamp!, soil, library);
      castShadows(launch.group);
      builtN++;
    },
    launchFrame(f) {
      launch?.frame(f);
      // Shadows follow what has moved a hand's breadth.
      launchKey = f ? f.stands.map((s) => `${s.origin.map((v) => Math.round(v * 10))},${s.axes[0].map((v) => Math.round(v * 500))},${s.axes[1].map((v) => Math.round(v * 500))}`).join("|") : "";
    },
    moveBuilt(id, stand) {
      builtHere.move(id, stand);
      builtN++;
    },
    flyBuilt(id, t_s) {
      builtHere.fly(id, t_s);
      builtN++;
    },
    landerBase() {
      return lander.base();
    },
    landerLamps() {
      return lander.lamps();
    },
    setStanding(m) {
      ground?.setStanding(m);
    },
    setLand(t) {
      farLand.set(t);
    },
    setGround(c, march = GROUND_MARCH.ultra) {
      // The ground's shaders are written for its size alone, and writing them out takes a page about two seconds (Chrome on
      // the RTX 4070, 30 Dec 2026). The ground is laid again as its caves and character come in: those keep them.
      const made = c ? [c.s.n, c.levels.length, march] : [];
      const same = !!ground && !!c && made.every((v, i) => v === groundMade[i]);
      if (ground && !same) (site.remove(ground.group), ground.dispose(), (ground = null));
      groundMade = made;
      groundMap = c;
      groundLast = null;
      uBaked.value.z = -1;
      uGrain.value.w = NO_SLOPE;
      uShineP.value.fromArray(MATT);
      uShineQ.value.fromArray(MATT, 4);
      bakedKey = "";
      if (!c || same) return;
      ground = createGroundGpu(c.s.n, c.levels.length, groundLight, march, backend === "webgpu" ? KIT_ANISOTROPY : 1, relief, farLand);
      site.add(ground.group);
      castShadows(ground.casters);
    },
    groundStats() {
      if (!groundMap || !groundLast || groundLast.finest < 0) return null;
      return { levels: groundLast.drawn, finest_m: groundMap.spacing(groundLast.finest), triangles: groundLast.triangles, baked: groundLast.baked, rocks: groundLast.rocks, plants: groundLast.plants, busy: groundLast.busy || viewJob !== null || farLand.busy() };
    },
    draw(asked) {
      for (const x of shutOut.splice(0)) x.visible = true;
      // The eye's own height and level, wherever along the flight it is.
      const over = eyeLevel(asked.eye, asked.radius_m);
      const far0 = asked.skyDome;
      const shell0 = asked.shell;
      const f: SurfaceFrame = over
        ? {
            ...asked,
            eye: [asked.eye[0], asked.eye[1], over.height_m],
            forward: over.turn(asked.forward),
            up: over.turn(asked.up),
            sun: over.turn(asked.sun),
            ...(asked.sky_lights ? { sky_lights: asked.sky_lights.map((x) => ({ ...x, dir: over.turn([...x.dir]) })) } : {}),
            ...(far0 ? { skyDome: { ...far0, turn: turnedRows(far0.turn, over.turn) } } : {}),
            // The magnetic axis too: the aurora is the one over the eye, not over the site it is bound for.
            ...(asked.aurora ? { aurora: { ...asked.aurora, axis: over.turn(asked.aurora.axis), ...(asked.aurora.globe ? { globe: asked.aurora.globe.map(over.turn) as NonNullable<typeof asked.aurora.globe> } : {}) } } : {}),
            ...(shell0 ? { shell: { ...shell0, turn: turnedRows(shell0.turn, over.turn) } } : {}),
          }
        : asked;
      if (over) site.quaternion.setFromAxisAngle(tiltAxis.set(...over.axis), over.angle);
      else site.quaternion.identity();
      camera.aspect = f.width / Math.max(1, f.height);
      camera.fov = (f.fovY * 180) / Math.PI;
      const j = f.quality?.jitter;
      if (j && (j[0] !== 0 || j[1] !== 0)) camera.setViewOffset(f.width, f.height, -j[0], j[1], f.width, f.height);
      else camera.clearViewOffset();
      // From high up with nothing close by, the depths begin farther off: begun a hand's width away they are too coarse
      // 50 km off to tell a line from the ground it lies on, and half of each grid line went missing.
      const high = f.eye[2] - Math.max(0, f.weather?.ground_z?.(f.eye[0], f.eye[1]) ?? 0);
      camera.near = f.look !== "true" && (f.tube || !landerKey) && high > HIGH_M ? high / 20 : NEAR_M;
      camera.updateProjectionMatrix();
      camera.position.set(0, 0, 0);
      camera.up.set(f.up[0], f.up[1], f.up[2]);
      camera.lookAt(f.forward[0], f.forward[1], f.forward[2]);
      const isTrue = f.look === "true";
      uSun.value.set(f.sun[0], f.sun[1], f.sun[2]);
      const flat = Math.hypot(f.sun[0], f.sun[1]);
      uSunFlat.value.set(flat > 1e-6 ? f.sun[0] / flat : 1, flat > 1e-6 ? f.sun[1] / flat : 0);
      farLand.sun(asked.sun[0], asked.sun[1], asked.sun[2]);
      uLevelled.value = over ? 1 : 0;
      const ecl = isTrue ? (f.eclipse ?? null) : null;
      const left = ecl?.light ?? ([1, 1, 1] as const);
      uSkyRgb.value.set(f.sunRgb[0], f.sunRgb[1], f.sunRgb[2]);
      uSunRgb.value.set(f.sunRgb[0] * left[0], f.sunRgb[1] * left[1], f.sunRgb[2] * left[2]);
      uEclipse.value = ecl ? 1 : 0;
      uEclipsed.value = left[1];
      uSkyLeft.value.set(...(ecl?.ground ?? ([1, 1, 1] as const)));
      if (ecl) {
        const row = (a: { array: unknown[] }, i: number, v: readonly number[], w: number) => (a.array[i] as Vector4).set(v[0]!, v[1]!, v[2]!, w);
        for (let i = 0; i < ECLIPSE_ROWS; i++) (row(uLeftMean, i, ecl.mean[i]!, ecl.up[i]!), row(uLeftEast, i, ecl.east[i]!, 0), row(uLeftNorth, i, ecl.north[i]!, 0));
        for (let i = 0; i < CORONA_STEPS; i++) {
          const [r, b] = ecl.corona[Math.min(i, ecl.corona.length - 1)] ?? [1, 0];
          // Distances that only ever grow, so no step between two is empty.
          row(uCoronaAt, i, [Math.log(r) + Math.max(0, i - ecl.corona.length + 1), Math.log(Math.max(b, 1e-30)), 0], 0);
        }
      }
      uCorona.value.set(ecl ? trueDisc(f.sun_radius) : 0, f.corona_round ?? 1);
      worlds.set(isTrue ? (f.worlds ?? []) : []);
      uHides.forEach((u, i) => {
        const w = isTrue ? f.worlds?.[i] : undefined;
        if (w) u.value.set(w.dir[0], w.dir[1], w.dir[2], Math.cos(w.half));
        else u.value.set(0, 0, 1, 2);
      });
      const thin = Math.exp(-Math.max(0, f.eye[2]) / Math.max(1, f.scale_height_m));
      uEyeZ.value = f.eye[2];
      uExp.value = f.exposure;
      const ga = f.air ?? noAir;
      if (ga.key !== airKey) {
        airKey = ga.key;
        tables.put("trans", ga.luts.transmittance);
        tables.put("sky", ga.irradiance);
      }
      uGroundAlb.value.setScalar(f.groundAlbedo ?? 0.18);
      uR.value = ga.radius_m;
      uRound.value = Math.max(1, asked.radius_m);
      uRoofed.value = f.roofed ? 1 : 0;
      lamps.set(isTrue ? (f.lights ?? []) : [], f.eye, f.lux_per_unit ?? 0, f.air ? airHere(ga.shape, ga.radius_m, f.eye[2]) : NO_AIR, f.exposure, (at) =>
        pastDrops(f.weather?.here ?? null, f.eye[2], at[2], Math.hypot(at[0] - f.eye[0], at[1] - f.eye[1], at[2] - f.eye[2])),
      );
      uTop.value = ga.luts.top - 1;
      uHs.value = Math.max(1, ga.shape.scale_height * ga.radius_m);
      // The view tables, again only when the eye's height moves by a two-hundredth of a scale height or the sun's
      // height by 0.03° (True looks only). All of them take tens of milliseconds, a dropped frame at every such step of
      // a descent, so a view that moved a little keeps the last ones while the next are worked out over some frames.
      const zq = Math.max(0, Math.round(f.eye[2] / (uHs.value / 200)) * (uHs.value / 200));
      const sq = Math.round(f.sun[2] / 5e-4) * 5e-4;
      const low = Math.min(0, f.low_m ?? 0);
      // How far under the level line the sky shows: to the horizon over the lowest ground.
      uSkyLow.value = -0.01 - Math.sqrt((2 * -low) / ga.radius_m);
      const show = (vt: ViewTables, key: string, z: number, sun: number) => {
        viewKey = key;
        viewShown = { air: ga.key, z, sun };
        putViews(vt);
        uSkyLevel.value = skyRow(ga.radius_m, z);
        uLook.value.set(vt.z0, vt.look.start_m, 1 / vt.look.power, vt.look.horizon);
        uRate.value = vt.rate;
        uSkyK.value = vt.rate * ga.shape.scale_height * ga.radius_m;
        uPeak.value.set(vt.peak.gas, vt.peak.grain, vt.peak.multi);
        uSkyLean.value.set(...skyLean((d, at, out) => skyFromTables(ga, vt, d, at, out), sun));
      };
      const vk = isTrue ? [ga.key, zq, sq].join("|") : viewKey;
      const t0 = performance.now();
      const since = t0 - viewCall || 0;
      viewCall = t0;
      if (vk === viewKey) viewJob = null;
      else if (viewShown.air !== ga.key || Math.abs(zq - viewShown.z) > uHs.value * VIEW_NEAR_H || Math.abs(sq - viewShown.sun) > VIEW_NEAR_SUN) {
        viewJob = null;
        show(viewTables(ga, zq, sq), vk, zq, sq);
      } else {
        // One on its way is finished first, whatever the view has done since: begun again at every step, none would be.
        viewJob ??= { rows: viewTableRows(ga, zq, sq), key: vk, z: zq, sun: sq };
        const until = t0 + Math.max(VIEW_MS, VIEW_SHARE * since);
        do {
          const r = viewJob.rows.next();
          if (!r.done) continue;
          show(r.value, viewJob.key, viewJob.z, viewJob.sun);
          viewJob = null;
        } while (viewJob && performance.now() < until);
      }
      uFd.value.set(...ga.phase.fd);
      uGd.value.set(...ga.phase.gd);
      uGb.value = ga.phase.gb;
      uIrrTop.value = IRR_TOP_H * uHs.value;
      uSunR.value = f.sun_radius;
      uSunWide.value = discSlopes(f.sun_radius);
      {
        const pixel = f.fovY / Math.max(1, f.height * (f.quality?.render_scale ?? 1));
        const drawn = Math.min(Math.PI / 2 - 0.01, Math.max(f.sun_radius, 0.7 * pixel));
        uDiscS.value = Math.sin(drawn);
        const L = discRadiance(f.sun_radius, drawn, isTrue && f.stars ? brightest(f.stars) : 0);
        const through = [0, 0, 0];
        sunThrough(ga, Math.max(0, f.eye[2]), Math.max(0, f.sun[2]), through);
        uDiscL.value = L * (isTrue ? faceDim(f.exposure * L * Math.max(...through.map((T, c) => T * f.sunRgb[c]!)), drawn) : 1) * (ecl?.total ? 0 : 1);
        uDiscE.value = Math.max(0.002, Math.min(0.2, (2 * pixel) / drawn));
        const face = isTrue ? f.star_face : null;
        uFaceOn.value = face ? 1 : 0;
        uFaceRound.value = face?.round === false ? 0 : 1;
        if (face && face.key !== faceKey) {
          faceKey = face.key;
          faceTex.dispose();
          const put = starFaceTexels(face);
          faceTex = new DataTexture(put.texels, face.width, face.width, RGBAFormat, HalfFloatType);
          faceTex.magFilter = faceTex.minFilter = LinearFilter;
          faceTex.needsUpdate = true;
          faceNode.value = faceTex;
          uFaceDisc.value = face.disc;
          uFaceK.value.set(...put.over_mean);
        }
        // The star's pole and its right hand, square to the line of sight.
        const up = f.star_up ?? [0, 0, 1];
        const along = up[0] * f.sun[0] + up[1] * f.sun[1] + up[2] * f.sun[2];
        const v = new Vector3(up[0] - along * f.sun[0], up[1] - along * f.sun[1], up[2] - along * f.sun[2]);
        if (v.lengthSq() < 1e-6) v.set(1, 0, 0);
        v.normalize();
        uFaceUp.value.copy(v);
        uFaceSide.value.set(f.sun[0], f.sun[1], f.sun[2]).cross(v).normalize();
        const g = isTrue ? f.ground_glow : null;
        uGlow.value.set(g?.[0] ?? 0, g?.[1] ?? 0, g?.[2] ?? 0);
      }
      uSunSeen.value = Math.max(0, Math.min(1, f.sun_seen ?? 1));
      uC.value = Math.max(1, f.contour_m);
      // Turned to its own level (`over`), the eye stands straight over the world's middle.
      uMiddle.value.set(over ? 0 : -f.eye[0], over ? 0 : -f.eye[1], -(f.radius_m + f.eye[2]));
      uAbove.value = over ? f.eye[2] : Math.hypot(f.eye[0], f.eye[1], f.radius_m + f.eye[2]) - f.radius_m;
      uRelief.value.set(...(f.relief ?? [0, 0]));
      uBeam.value = f.tube?.vector ? 1 : 0;
      uLow.value = 0;
      const sea = f.sea;
      uEyeXY.value.set(f.eye[0], f.eye[1], 0);
      const { trains } = trainsToDraw(sea?.optics ?? {}, sea ? standInTrains(sea.wave_m, sea.period_s, sea.dir_rad, sea.gravity_m_s2) : []);
      uRipples.value = ripplesLeft(f.wave_slopes ?? GLINT_FALLBACK.slope_variance, trains);
      uWind.value = trains[0]?.dir ?? 0;
      uGravity.value = sea?.gravity_m_s2 ?? f.weather?.gravity_m_s2 ?? 9.8;
      const sunUp = f.sun[2] > DAY_SINE && !ecl?.total;
      const bodies = isTrue ? (f.sky_lights ?? []).filter((x) => x.dir[2] > 0 && Math.max(...x.light) > (sunUp ? DAY_LEAST : 0)).sort((a, b) => b.light[1] - a.light[1]).slice(0, SKY_LIGHTS) : [];
      uLightN.value = bodies.length;
      bodies.forEach((x, i) => {
        const T = [1, 1, 1];
        if (f.air) sunThrough(f.air, 0, x.dir[2], T);
        uLightAt[i]!.value.set(...x.dir, discSlopes(x.half));
        uLightRgb[i]!.value.set(x.light[0] * T[0]!, x.light[1] * T[1]!, x.light[2] * T[2]!);
      });
      trains.forEach((t, i) => (uTrain[i]!.value.set(t.k, t.a, t.w, t.dir), (uTrainPh[i]!.value = t.phase)));
      const froth = sea?.optics ? frothToDraw(sea.optics, sea.dir_rad) : null;
      uFoamCover.value = froth?.cover ?? 0;
      uFoamAlb.value = froth?.albedo ?? 0;
      uFoamDir.value = froth?.dir ?? 0;
      uTime.value = sea?.time_s ?? 0;
      uTide.value = sea?.tide_m ?? 0;
      uFlowTime.value = f.flow_time_s ?? 0;
      const op = sea?.optics ?? f.liquid;
      const hasBody = !!(op?.deep_rgb && op.absorb_per_m);
      uHasBody.value = hasBody ? 1 : 0;
      if (hasBody) (uDeep.value.set(...op!.deep_rgb!), uAbsorb.value.set(...op!.absorb_per_m!));
      uN.value = op?.refractive_index ?? 0;
      // Diagram looks pass the theme's display colours straight through; True is light, tone-mapped and encoded.
      const wl = f.look === "wireframe" ? (f.wire ?? "lines") : null;
      bg.setStyle(wl ? wireGround(wl, f.ground) : f.ground, LinearSRGBColorSpace);
      ink.setStyle(f.ink, LinearSRGBColorSpace);
      uInk.value.set(ink.r, ink.g, ink.b);
      ink.setStyle(f.index_ink ?? f.ink, LinearSRGBColorSpace);
      uIndexInk.value.set(ink.r, ink.g, ink.b);
      uPaper.value.set(bg.r, bg.g, bg.b);
      if (wl) {
        const wc = new Color().setStyle(wireColour(wl, f.ink), LinearSRGBColorSpace);
        uWireInk.value.set(wc.r, wc.g, wc.b);
        const gc = new Color().setStyle(f.ground, LinearSRGBColorSpace);
        uWireGround.value.set(gc.r, gc.g, gc.b);
        const fc = new Color().setStyle(flatLitFill(f.ink, f.ground), LinearSRGBColorSpace);
        uWireFill.value.set(fc.r, fc.g, fc.b);
      }
      if (f.look !== lastLook) {
        lastLook = f.look;
        // True's tone mapping is the shared finish's (PBR Neutral, finish.ts); the diagram looks are drawn straight.
        renderer.toneMapping = NoToneMapping;
        renderer.outputColorSpace = isTrue ? SRGBColorSpace : LinearSRGBColorSpace;
        for (const m of allMats()) m.needsUpdate = true;
      }
      dome.visible = isTrue;
      if (f.stars && f.stars.key !== starKey) {
        starKey = f.stars.key;
        const pos = new Float32Array(f.stars.dirs.length);
        for (let i = 0; i < pos.length; i++) pos[i] = f.stars.dirs[i]! * 2.9e6;
        setDots(stars, { dotAt: pos, light: f.stars.light });
      }
      const far = isTrue ? f.skyDome : undefined;
      if (far && far.dome.key !== farKey) {
        farKey = far.dome.key;
        const { data, width, height } = far.dome;
        let top = 0;
        for (let i = 0; i < data.length; i++) if ((i & 3) !== 3 && data[i]! > top) top = data[i]!;
        farScale = top > 0 ? top : 1;
        const half = new Uint16Array(data.length);
        for (let i = 0; i < half.length; i++) half[i] = DataUtils.toHalfFloat((i & 3) === 3 ? 1 : data[i]! / farScale);
        farTex.dispose();
        farTex = new DataTexture(half, width, height, RGBAFormat, HalfFloatType);
        blended(farTex);
        farNode.value = farTex;
      }
      uFarK.value = far ? far.gain * farScale : 0;
      if (far) {
        // Site to dome: the turn's transpose, one row a dome axis.
        const t = far.turn;
        [uFarX, uFarY, uFarZ].forEach((u, c) => u.value.set(t[0]![c]!, t[1]![c]!, t[2]![c]!));
      }
      const shed = isTrue ? f.shell : null;
      uShellK.value = shed ? shed.sky.gain : 0;
      if (shed) {
        const t = shed.turn;
        shellCubes.forEach(({ axes }, i) =>
          axes.forEach((u, c) => {
            const [a, b, e] = shed.sky.cubes[i]![c]!;
            u.value.set(...([0, 1, 2].map((r) => t[r]![0] * a + t[r]![1] * b + t[r]![2] * e) as [number, number, number]));
          }),
        );
        if (shellKey !== shed.sky.cloud.key) ((shellKey = shed.sky.cloud.key), drawShell(shed.sky));
      }
      const sg = isTrue && f.starSky ? f.starSky : [0, 0, 0];
      uStarSky.value.set(sg[0]!, sg[1]!, sg[2]!);
      uNightGlow.forEach((u, i) => u.value.set(...((isTrue && f.nightGlow?.[i]) || ([0, 0, 0] as const))));
      stars.visible = isTrue && !!f.stars;
      // The aurora (VP-AU7): shells seen from inside, over the site, in the sky's units.
      if (isTrue && f.aurora && !auroraSky) {
        auroraSky = makeAuroraSky(weather);
        scene.add(auroraSky.mesh);
      }
      turnAuroraGrain(f.quality?.accumulate);
      const glow = auroraInAir((isTrue && f.aurora) || null, f.sun, f.groundAlbedo ?? 0.18);
      uAurora.value.set(...glow);
      auroraSky?.set(isTrue ? (f.aurora ?? null) : null, { eye: 1 + Math.max(0, f.eye[2]) / Math.max(1, f.radius_m), sun: f.sun, tauEye: [f.tau[0] * thin, f.tau[1] * thin, f.tau[2] * thin], k: f.radius_m / Math.max(1, f.scale_height_m), radius_m: Math.max(1, f.radius_m), exposure: f.exposure, air: glow });
      const pxAngle = f.fovY / Math.max(1, f.height);
      const plumes = isTrue && f.eruptions?.draw.plumes.length ? f.eruptions : null;
      if (plumes && !eruptions) scene.add((eruptions = makeEruptions(true)).group);
      if (eruptions) eruptions.group.visible = !!plumes;
      if (plumes && eruptions) {
        const { draw, site } = plumes;
        const R = f.radius_m;
        const of = (v: readonly number[]) => toSite(v, site.lat_deg, site.lon_deg);
        const [x, y, z] = [of([1, 0, 0]), of([0, 1, 0]), of([0, 0, 1])];
        // From the world's own frame and radius to the picture, whose middle is the eye: the world's own lies R under the site.
        eruptStand.set(x[0] * R, y[0] * R, z[0] * R, -f.eye[0], x[1] * R, y[1] * R, z[1] * R, -f.eye[1], x[2] * R, y[2] * R, z[2] * R, -R - f.eye[2], 0, 0, 0, 1);
        const k = R / Math.max(1, f.scale_height_m);
        eruptions.set(
          { ...draw, spots: [] },
          {
            stand: eruptStand,
            eye: eruptEye,
            toStar: eruptSun.set(...f.sun),
            // The drawing's units here are the star's light itself, and what air there is dims what comes through it.
            lit: (at) => {
              const p = of(at);
              const d = [p[0] * R - f.eye[0], p[1] * R - f.eye[1], (p[2] - 1) * R - f.eye[2]];
              const mu = Math.max(0.02, d[2]! / (Math.hypot(...d) || 1));
              const mass = Math.sqrt((k * mu) ** 2 + 2 * k + 1) - k * mu;
              return [0, 1, 2].map((i) => ((f.sunRgb[i]! * f.exposure) / STAR_LIGHT) * Math.exp(-f.tau[i]! * thin * mass)) as [number, number, number];
            },
            px_per_rad: 1 / pxAngle,
          },
        );
      }
      const rs = isTrue ? Math.max(0.25, Math.min(1, f.quality?.render_scale ?? 1)) : 1;
      // The weather: the light on level ground under a clear sky is what the deck soaks and the murk scatters.
      // Taken at the deck's top, above the haze that reddens the light lower down.
      const day = isTrue && (f.weather || f.window) && f.air ? lightAt(ga, f.sun[2], Math.max(0, f.eye[2], f.weather?.here.deck?.top_m ?? 0)) : isTrue && f.window ? [0, 1, 2].map(() => Math.max(0, f.sun[2])) : [0, 0, 0];
      // In an eclipse, the star's own part of that and the sky's each keep their own share.
      const leftOf = (all: readonly number[], z: number): [number, number, number] => {
        if (!ecl) return [1, 1, 1];
        const T = [0, 0, 0];
        sunThrough(ga, z, Math.max(0, f.sun[2]), T);
        return [0, 1, 2].map((c) => {
          const own = all[c]! > 0 ? Math.min(1, (T[c]! * Math.max(0, f.sun[2])) / all[c]!) : 1;
          return own * ecl.light[c]! + (1 - own) * ecl.ground[c]!;
        }) as [number, number, number];
      };
      const dayLeft = leftOf(day, Math.max(0, f.eye[2], f.weather?.here.deck?.top_m ?? 0));
      const daylight = [0, 1, 2].map((i) => f.sunRgb[i]! * day[i]! * dayLeft[i]! + (f.starSky?.[i] ?? 0)) as [number, number, number];
      camera.updateMatrixWorld();
      // Aboard, under the deck: what soaks through it.
      const roof = f.weather?.here.deck;
      const under = isTrue && roof ? airUnderDeck(ga, roof, f.eye[2]) : null;
      const dim = (c: number) => (roof && under && f.eye[2] < roof.base_m ? 1 - roof.cover + roof.cover * under.ground[c]! : 1);
      pane.set(f.window && !f.tube ? { ...f.window, daylight: daylight.map((v, c) => v * dim(c)) as [number, number, number] } : null, camera, f.look, f.exposure);
      if (f.fire && isTrue && !fire) ((fire = createFire()), site.add(fire.mesh));
      fire?.set(isTrue ? (f.fire ?? null) : null, { eye: asked.eye, exposure: f.exposure, time_s: f.fire?.time_s ?? 0 });
      if (f.dust && isTrue && !dust) ((dust = createLandingDust()), site.add(dust.group));
      if (dust) {
        // Loose grains catch the sun from any side, so with no air they are as bright at sunrise as at noon.
        const shone = f.dust && f.air ? lightAt(ga, f.sun[2], Math.max(0, f.eye[2])) : [1, 1, 1].map((v) => (f.sun[2] > 0 ? v : 0));
        const shoneLeft = leftOf(shone, Math.max(0, f.eye[2]));
        const light = [0, 1, 2].map((c) => (f.sunRgb[c]! * shone[c]! * shoneLeft[c]! + (f.starSky?.[c] ?? 0)) * dim(c)) as [number, number, number];
        dust.set(isTrue ? (f.dust?.now ?? null) : null, { eye: asked.eye, exposure: f.exposure, daylight: light, sun: f.sun, albedo: f.dust?.albedo ?? [0, 0, 0], time_s: f.dust?.time_s ?? 0 });
      }
      weather.set(
        {
          weather: f.weather?.here ?? null,
          look: f.look,
          eye: f.eye,
          ...(over ? { over: along(asked.eye, over.angle * asked.radius_m) } : {}),
          gravity_m_s2: f.weather?.gravity_m_s2 ?? 1,
          radius_m: asked.radius_m,
          time_s: f.weather?.time_s ?? 0,
          pixel: pxAngle / rs,
          exposure: f.exposure,
          daylight,
          aurora: isTrue && f.aurora ? { sky: f.aurora, sun: f.sun } : null,
          under,
          ground_albedo: f.groundAlbedo ?? 0.18,
          ...(f.ground_glow ? { ground_glow: f.ground_glow } : {}),
          ...(f.weather?.lightning ? { lightning: f.weather.lightning } : {}),
          ...(f.weather?.eye_m_s ? { eye_m_s: f.weather.eye_m_s } : {}),
          ...(f.weather?.ground_z ? { ground_z: f.weather.ground_z } : {}),
        },
        uInk.value,
      );
      // Drawn smaller than the view (the tier's render scale), each pixel spans more sky: a star's light spreads over it.
      // The ship's own screen has its tube's lines, however fine the page.
      uPixel.value = (pxAngle / rs) * (!isTrue && f.tube && !f.tube.vector ? Math.max(1, f.height / TUBE_LINES) : 1);
      // Drawn at more pixels a point of the page, a star stays that point across and as bright.
      const dot_px = dotPx(f.ratio ?? 1, rs);
      starDot.size(dot_px);
      spotMat.size = VECTOR_SPOT_PX * dot_px * (f.tube?.vector ? Math.max(1, f.height / TUBE_LINES) : 1);
      const dotInk = new Color(vectorSpotColour(f.ink));
      uSpotInk.value.set(dotInk.r, dotInk.g, dotInk.b);
      uSpotEye.value.set(asked.eye[0], asked.eye[1], asked.eye[2]);
      uStarScale.value = (f.star_lift ?? 1) / dotAngle(pxAngle, f.ratio ?? 1, rs) ** 2;
      stars.position.set(0, 0, 0);
      renderer.setClearColor(isTrue ? 0x000000 : bg, 1);
      for (const s of order) {
        const m = meshes.get(s.key)!;
        m.position.set(-asked.eye[0], -asked.eye[1], -asked.eye[2]);
        const ms = matsFor(s.layer);
        const wl = f.look === "wireframe" ? (f.wire ?? "lines") : null;
        if (s.true_count !== undefined) m.geometry.setDrawRange(0, isTrue ? s.true_count : Infinity);
        m.material = isTrue ? (s.swell ? ms.waves : ms.true) : wl === "flat" ? ms.fill : wl === "flat-lit" ? ms.fillLit : wl ? ms.wire : ms.chart;
        const shown = !s.looks || s.looks.includes(f.look);
        m.visible = shown && (wl === null || wl === "flat" || wl === "flat-lit");
        const lined = wl !== null && shown;
        const step = lined && s.grid ? wireStride(s.grid - 1, f.wire_detail) : 1;
        const beam = wl === "vector" || (wl !== null && !!f.tube?.vector);
        const line = beam ? ms.lineAdd : ms.line;
        const e = lined && step === 1 ? linesOf(s) : edges.get(s.key);
        if (e) (e.position.copy(m.position), (e.material = line), (e.visible = lined && step === 1));
        const few = step > 1 ? coarserOf(s, step) : coarse.get(s.key);
        if (few) {
          for (const o of [few.rows, few.faces]) o.position.copy(m.position);
          few.rows.material = line;
          few.faces.material = m.material;
          few.rows.visible = step > 1;
          few.faces.visible = step > 1 && m.visible;
          if (step > 1) m.visible = false;
        }
        const had = spots.get(s.key);
        if (had) had.visible = false;
        const rows = step > 1 ? few!.rows : e;
        if (beam && lined && rows) {
          const dots = spotsOf(s.key, rows);
          dots.position.copy(m.position);
          dots.visible = true;
        }
      }
      const wire = { look: f.wire ?? "lines", ...(f.wire_detail !== undefined ? { detail: f.wire_detail } : {}) } as const;
      lander.place(asked.eye, f.look, f.lamp_time_s ?? null, !!f.window, wire);
      builtHere.place(asked.eye, f.look, f.lamp_time_s ?? null, wire);
      launch?.place(asked.eye, f.look, f.lamp_time_s ?? null, wire);
      if (ground && groundMap) {
        groundLast = ground.place(groundMap, { look: f.look, ...(f.wire === "vector" || f.tube?.vector ? { spots_px: spotMat.size } : {}), ...(f.wire ? { wire: f.wire } : {}), ...(f.wire_detail !== undefined ? { wire_detail: f.wire_detail } : {}), eye: asked.eye, sun: asked.sun, sun_radius: f.sun_radius, radius_m: f.radius_m });
        ground.group.visible = f.look !== "3d";
        // Where the baked ground lies now, for the sheets that give way to it.
        const L0 = groundMap.levels[0]!;
        const key = L0.filled ? `${L0.version}` : "";
        if (key !== bakedKey) {
          bakedKey = key;
          const at = groundMap.square();
          uBaked.value.set(at.x, at.y, L0.filled ? at.half : -1, 0);
          uBakedInv.value.set(...at.inv);
          const g = groundMap.meanGrain();
          uGrain.value.set(...g.contrast, g.log2_slope);
          uGrainH.value.set(g.hurst, g.over);
          uGrit.value = g.grit;
          uShineP.value.fromArray(g.numbers);
          uShineQ.value.fromArray(g.numbers, 4);
        }
      }
      // The sun's shadow picture, drawn again only when the eye, the sun or the casters moved (True only).
      if (isTrue) {
        castShadows(lander.group);
        const under = groundMap && ground ? groundMap.heightAt(f.eye[0], f.eye[1]) : Number.NaN;
        shadow.update(renderer, scene, f.eye, f.sun, f.sun_radius, `${groundLast?.rocks ?? 0}|${groundLast?.rocks_version ?? 0}|${groundLast?.standing ?? 0}|${groundLast?.plants.version ?? 0}|${landerKey}|${builtN}|${launchKey}`, Number.isFinite(under) ? under : undefined);
      }
      // The night sky for the water, once the aurora and the band are set for this frame.
      const skyForSea = seaSky.draw(renderer, {
        on: isTrue && !sunUp && order.some(watery),
        exposure: f.exposure,
        // A resting picture is a mean of many looks, each with the aurora's grain laid elsewhere: every one is drawn.
        of: f.quality?.accumulate === undefined ? skyOf(f) : undefined,
        ...(f.stars ? { stars: f.stars } : {}),
        lift: f.star_lift ?? 1,
        skip: bodies.map((x) => x.dir),
        aurora: auroraSky && isTrue && f.aurora ? auroraSky.light : null,
      });
      // Deep in a cave nothing outside is drawn: it would be seen only through a hair's gap between two faces, where a
      // sunlit field at a cave's exposure is a bright spark.
      if (isTrue && f.sealed) {
        for (const x of [dome, stars, worlds.group, auroraSky?.mesh, ...meshes.values(), ...(ground?.sealed() ?? [])]) if (x?.visible) ((x.visible = false), shutOut.push(x));
      }
      // True through the shared finish (VP1): half-float light, the eye's glare (the sun's disc and glint bloom by
      // the CIE curve), PBR Neutral and dither; the exposure is already in the materials (`uExp`).
      // A film is taken frame by frame (the picture time is held), so nothing of it need be made smaller for speed.
      // WebGPU alone: WebGL2 through Direct3D draws the march wrongly (handover/packages/CD1-clouds-with-depth.md).
      const depth = isTrue && backend === "webgpu" && f.weather?.here?.deck ? (f.quality?.clouds ?? 0) : 0;
      weather.volume.show(depth >= 2 && pictureTime.held() ? VOLUME_TIERS.film : depth >= 3 ? { ...VOLUME_TIERS.full, most: Infinity } : depth >= 2 ? VOLUME_TIERS.full : depth >= 1 ? VOLUME_TIERS.some : null);
      let missing = false;
      if (depth > 0) {
        const rs = Math.max(0.25, Math.min(1, f.quality?.render_scale ?? 1));
        missing = !weather.volume.draw(renderer, camera, f.width * rs, f.height * rs, pxAngle / rs, f.quality?.accumulate);
      }
      const late = (missed: ReadonlySet<Object3D>) => {
        missing = true;
        let hole = !trueWhole;
        for (const x of missed) if (x.parent === ground?.group || (x.parent === site && order.some((s) => meshes.get(s.key) === x))) hole = true;
        return hole ? ("hold" as const) : ("show" as const);
      };
      if (!isTrue && f.tube) (tube ??= createTube(renderer)).render(scene, camera, f.tube);
      else if (!isTrue) renderer.render(scene, camera);
      else if (!(finish ??= startFinish(renderer)).render(scene, camera, { exposure: 1, pixel_deg: (pxAngle * 180) / Math.PI, late, ...(f.grade ? { grade: f.grade } : {}), ...(f.quality ?? {}) })) {
        // Asked for again as the shaders come, so what stands in follows the eye. Nothing of it is kept as a picture.
        if (picturedAt === canvasSize() || !drawPlain(f)) return "held";
        return "part";
      } else if (!missing) trueWhole = true;
      picturedAt = canvasSize();
      return missing || !skyForSea ? "part" : "drawn";
    },
    dispose() {
      finish?.dispose();
      tube?.dispose();
      ground?.dispose();
      relief.dispose();
      farLand.dispose();
      dropAll();
      lander.dispose();
      builtHere.dispose();
      launch?.dispose();
      pane.dispose();
      shadow.dispose();
      dome.geometry.dispose();
      for (const t of [farTex, tables.texture, viewTex]) t.dispose();
      stars.geometry.dispose();
      auroraSky?.dispose();
      seaSky.dispose();
      eruptions?.dispose();
      shellLight?.dispose();
      for (const c of shellCubes) c.into.dispose();
      weather.dispose();
      worlds.dispose();
      fire?.dispose();
      dust?.dispose();
      starMat.dispose();
      spotMat.dispose();
      for (const m of allMats()) m.dispose();
    },
  };
}
