// What True is likely to need next, drawn small and off screen so its shaders are built before anyone asks (Alex 23 Dec
// 2026: "can we anticipate it may be pressed and these can be worked out when nothing else is happening in a quiet side
// buffer"). A browser keeps built shaders by their source and shares them between a page's devices, so a scene that asks
// for the same source here leaves the real view with nothing to wait for. The scenes are stand-ins, one of each kind of
// thing True draws: a shader's source depends on what a world has (decks, air, a baked face), never on its numbers, and
// an eye may never see these. What the live views still ask for in vain is measured with tests/ui/tab-stall.mjs.
// Presentation only.
import type { GpuDraw, GpuItem } from "../gpu.ts";
import { airLuts, type AirShape } from "../air-luts.ts";
import { CLIPMAP_TIERS, GROUND_MARCH, GroundClipmap, type ClipmapTier } from "../ground-clipmap.ts";
import { EDGE_LOOKS } from "./sharp.ts";
import { groundAir } from "../ground-air.ts";
import type { SurfaceFrame, SurfaceMesh } from "../gpu-surface.ts";
import type { StandingMesh } from "../gpu-standing.ts";
import type { LanderPose } from "../surface-lander.ts";
import type { TrueTexture } from "../true-look.ts";

/** The picture's side, pixels: enough for a world to be given a baked face, no more. */
export const WARM_PX = 192;

/** An Earth-like air (Rayleigh and a thin haze): any air's shell has the same shader. */
const AIR: AirShape = { beta: [0.037, 0.086, 0.21], scale_height: 1.3e-3, haze: { tau: 0.1, albedo: [0.9, 0.9, 0.9], g: 0.7 }, above: { step_m: 8000, share: [1, 0.35, 0.1, 0.03] } };

const flat = (n: number, v = 128): Uint8Array => new Uint8Array(n * 4).fill(v);
const map = (): TrueTexture => ({ width: 4, height: 2, data: flat(8), mean: [128, 128, 128] });

function clouds(): NonNullable<GpuItem["clouds"]> {
  return {
    key: "warm|clouds",
    texture: { ...map(), filter: flat(8, 200), decks: { width: 4, height: 2, layers: [flat(8), flat(8), flat(8)], freq: 8, offsets: [[0, 0, 0], [1, 2, 3], [4, 5, 6]], zonal: new Float32Array(8) } },
  };
}

/** One of each kind of world, and a star: `kind` keeps the keys of two scenes apart. */
function items(kind: string): GpuItem[] {
  const faces = {
    faces: Array.from({ length: 6 }, () => ({ n: 2, rgb: new Uint8Array(12).fill(128), height_m: new Float32Array(4), liquid: new Uint8Array(4), level: 0 })),
    signature: "warm",
    radius_m: 6e6,
    tiles: [],
  };
  const n = 8;
  return [
    {
      id: `${kind}|star`,
      rel: [-1.6, 1.2, -6],
      radius: 0.3,
      colour: "#ffffff",
      shines: true,
      face: { key: "warm|face", version: 0, width: 4, data: new Uint8ClampedArray(64).fill(255), disc: 0.8, round: true },
      halo: { key: "warm|halo", version: 0, texture: { width: 4, data: new Uint8ClampedArray(64).fill(9) }, radius: 1 },
    },
    {
      id: `${kind}|world`,
      rel: [0, 0, -4],
      radius: 1,
      colour: "#808080",
      surface: { key: `${kind}|world`, texture: { ...map(), faces } },
      clouds: clouds(),
      air: { key: "warm|air", shape: AIR, luts: airLuts(AIR) },
      glint: {},
      glow: [0.01, 0.01, 0.01],
      rings: { key: `${kind}|rings`, inner: 1.3, outer: 1.9, normal: [0, 0.6, 0.8], width: n, data: new Uint8ClampedArray(n * 4).fill(128), look: { tau: new Float32Array(n).fill(0.5), rgb: new Float32Array(n * 3).fill(0.5), dust: new Float32Array(n), phase: { back_g: -0.3, forward_g: 0.6, surge_b0: 1, surge_width_deg: 1 } } },
    },
    // A face with no height (a giant's), one rolled by its jets, and one of a plain colour.
    { id: `${kind}|giant`, rel: [1.6, 1.2, -6], radius: 0.5, colour: "#808080", surface: { key: `${kind}|giant`, texture: map() } },
    { id: `${kind}|rolled`, rel: [1.6, -1.2, -6], radius: 0.5, colour: "#808080", surface: { key: `${kind}|rolled`, texture: map(), roll: { since_s: 0, radius_m: 7e7, rowEast: new Float64Array(2) } } },
    { id: `${kind}|plain`, rel: [-1.6, -1.2, -6], radius: 0.5, colour: "#808080" },
  ];
}

const VIEW = { forward: [0, 0, -1], up: [0, 1, 0], fovY: 0.8, width: WARM_PX, height: WARM_PX, ground: "#000000", finish: { glare: true } } as const satisfies Partial<GpuDraw>;

/** The system seen in True: its star in the picture, orbits, the sky behind. */
export function systemScene(): GpuDraw {
  const dirs = new Float32Array([0, 0, -1, 0.1, 0, -1]);
  return {
    ...VIEW,
    items: items("system"),
    rings: [{ points: [[-2, 0, -5], [2, 0, -5], [0, 1, -5]], colour: "#808080", opacity: 0.5 }],
    dots: [{ points: [[0, 1, -5]], colour: "#808080", glow: 0.5 }],
    light: { at: [-1.6, 1.2, -6] },
    stars: { key: "warm", dirs, share: new Float32Array(6).fill(1e-9), dome: { key: "warm", width: 2, height: 1, data: new Float32Array(8).fill(1e-6) } },
  };
}

/** One world close by, lit from a star out of the picture: the way down to it and the side card's globe (`flat`: the Globe). */
export function worldScene(flatView: boolean): GpuDraw {
  return { ...VIEW, items: items(flatView ? "globe" : "world"), rings: [], light: { from: [0.5, 0.3, 0.8] }, ...(flatView ? { ortho: { width: 4, height: 4, near: 0.01, far: 100 } } : {}) };
}

/** Standing on the ground in True, as the device's tier draws it (its shaders are written for the tier). */
export function groundScene(tier: ClipmapTier): { clip: GroundClipmap; march: (typeof GROUND_MARCH)[ClipmapTier]; meshes: SurfaceMesh[]; standing: StandingMesh; lander: LanderPose; frame: SurfaceFrame } {
  const R = 6e6;
  const clip = new GroundClipmap({ seed: 1, tiles: [], level: 12, samples: 32, spacing_m: 70, radius_m: R, site: { lat: 0, lon: 0 }, n: CLIPMAP_TIERS[tier].n, levels: 2, beyond: () => ({ z: 0, cover: 0, material: 0, albedo: 0.2 }), detail: { roughness_m: 1 }, air: true });
  const three = (v: number) => new Float32Array(9).fill(v);
  return {
    clip,
    march: GROUND_MARCH[tier],
    meshes: [{ key: "far", positions: new Float32Array([-1e4, 1e4, -5, 1e4, 1e4, -5, 0, 2e4, -5]), albedo: three(0.2), chart: three(0.2), kernel_z: new Float32Array(3), indices: new Uint32Array([0, 1, 2]), layer: 0 }],
    // The rock of a cave or an arch: one near most places worth a landing.
    standing: { positions: new Float32Array([-2, 10, 0, 2, 10, 0, 0, 10, 3]), indices: new Uint32Array([0, 1, 2]), albedo: three(0.2), kind: new Float32Array(3) },
    lander: { at_m: [0, 20], ground_m: 0, heading_deg: 0, height_m: 5, ship: null, lights: false },
    frame: {
      look: "true",
      eye: [0, 0, 2],
      forward: [0, 1, 0],
      up: [0, 0, 1],
      fovY: 1,
      width: WARM_PX,
      height: WARM_PX,
      sun: [0, 0.6, 0.8],
      sunRgb: [1, 1, 1],
      tau: [0.05, 0.1, 0.24],
      air: groundAir(AIR, R),
      scale_height_m: 8000,
      radius_m: R,
      sun_radius: 0.0047,
      exposure: 6,
      ground: "#000000",
      ink: "#ffffff",
      contour_m: 50,
      stars: { key: "warm", dirs: new Float32Array([0, 1, 0.2]), light: new Float32Array(3).fill(1e-9) },
      quality: { samples: EDGE_LOOKS },
      // Cloud and rain, so the drops' own shaders are ready for the first wet place.
      weather: {
        here: { deck: { cover: 1, base_m: 1000, top_m: 3000, lift_m: 1000, optical_depth: 20 }, falls: { kind: "rain", of: "water", rate_mm_h: 5, width_m: 0.002, largest_m: 0.006, fall_m_s: 6, count_m3: 50, extinction_m: 3e-4, splash: 3, splash_height_m: 0.02, density_kg_m3: 1000, viscosity_pa_s: 1e-3 }, wind: [2, 0] },
        time_s: 1,
        gravity_m_s2: 10,
        ground_z: () => 0,
      },
    },
  };
}
