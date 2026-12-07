// One body's True face as a still (V14i, the class gallery's pictures): the face from the one door every True view
// uses (true-body.ts `trueLook`), drawn alone off screen on the stage's shared still layer (stage/stills.ts), straight
// on and lit from the upper left as the size comparison lights it, through the shared finish (VP1), its running mean of
// jittered frames sharpening the edges. Presentation only: it never touches the kernel or the state hash.
import { trueLook, type TrueBody } from "./true-body.ts";
import { globeFrame } from "./lineup-3d.ts";
import { withStills, type StillScene } from "./stage/stills.ts";
import type { StageCamera } from "./stage/project.ts";

export interface TrueStill {
  canvas: HTMLCanvasElement;
  backend: "webgpu" | "webgl2";
  frames: number;
  ms: number;
  /** Whether its lit side showed (false: it stayed dark through `warm_ms`, so the picture is no use). */
  lit: boolean;
}

const nextFrame = () => new Promise<void>((r) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));

/** The body alone, `radius` pixels in a square `size` across, turned `turn` about its pole: scene and straight-on camera. */
function alone(b: Omit<TrueBody, "pole">, size: number, radius: number, back: number, tilt_rad: number | undefined, turn: number): { scene: StillScene; camera: StageCamera } {
  const f = globeFrame(tilt_rad, { elevation: 0.3, yaw: 0 }, turn);
  const item = { id: b.key, rel: [0, 0, -back] as [number, number, number], radius, frame: f, ...trueLook({ ...b, pole: f[2] }) };
  return {
    scene: { items: [item], rings: [], ground: "black", light: { from: [-0.75, 0.45, 0.6] }, finish: { glare: false } },
    camera: { forward: [0, 0, -1], up: [0, 1, 0], fovY: 0.5, ortho: { width: size, height: size, near: 1, far: 2 * back } },
  };
}

/** Shaders compile on the first draws, which draw nothing: a still counts once its lit side shows. */
const showsAt = (x: number, y: number) => (g: CanvasRenderingContext2D) => {
  const px = g.getImageData(x, y, 1, 1).data;
  return px[0]! + px[1]! + px[2]! > 6;
};

/**
 * Draw `b` alone, `size` pixels square: the globe nine tenths across, tipped by its tilt and seen from a little above
 * its equator. Null where this device has no GPU for True.
 */
export async function trueStill(b: Omit<TrueBody, "pole">, o: { size: number; tilt_rad?: number; frames?: number; budget_ms?: number; warm_ms?: number }): Promise<TrueStill | null> {
  // Pushed back past its own radius (and its air's), so nothing crosses the near plane; straight on, depth leaves its size alone.
  const radius = o.size * 0.45;
  const { scene, camera } = alone(b, o.size, radius, 2 * radius + 10, o.tilt_rad, 0.6);
  const c = Math.round(o.size * 0.4);
  const got = await withStills((paint) => paint(scene, camera, { width: o.size, height: o.size, frames: Math.max(1, Math.min(32, Math.round(o.frames ?? 8))), budget_ms: o.budget_ms ?? 3000, shows: showsAt(c, c), warm_ms: o.warm_ms ?? 15000 }));
  return got ? { canvas: got.canvas, backend: got.backend, frames: got.frames, ms: got.ms, lit: got.lit } : null;
}

export interface TrueTurn {
  /** One turn as `frames` squares side by side, `size` pixels each, frame 0 on the left. */
  sheet: HTMLCanvasElement;
  frames: number;
  size: number;
  backend: "webgpu" | "webgl2";
  ms: number;
  lit: boolean;
}

/**
 * One turn of `b` on its own axis as a strip of stills (V14i part 2, the class gallery's turning globes): drawn once,
 * then any number of tiles turn it by stepping through the strip, with no GPU of their own. Lit and framed as
 * `trueStill`; `spin` is +1 for a world turning prograde, -1 for retrograde. Each frame takes `passes` jittered draws.
 * Null where this device has no GPU for True.
 */
export async function trueTurn(b: Omit<TrueBody, "pole">, o: { size: number; frames: number; tilt_rad?: number; spin?: 1 | -1; passes?: number; warm_ms?: number; fill?: number }): Promise<TrueTurn | null> {
  const t0 = performance.now();
  const size = o.size;
  const frames = Math.max(1, Math.min(96, Math.round(o.frames)));
  const passes = Math.max(1, Math.min(8, Math.round(o.passes ?? 2)));
  const sheet = document.createElement("canvas");
  sheet.width = size * frames;
  sheet.height = size;
  // `fill`: the body's radius as a share of the square (0.45 when left out); a long lump is given less so it fits.
  const radius = size * (o.fill ?? 0.45);
  const back = 4 * size + 10;
  const dir = o.spin ?? 1;
  const c = Math.round(size * 0.4);
  return withStills(async (paint, backend) => {
    for (let i = 0; i < frames; i++) {
      const { scene, camera } = alone(b, size, radius, back, o.tilt_rad, (dir * 2 * Math.PI * i) / frames);
      const got = await paint(scene, camera, { width: size, height: size, frames: passes, breathe: false, into: { canvas: sheet, x: i * size, y: 0 }, ...(i === 0 ? { shows: showsAt(c, c), warm_ms: o.warm_ms ?? 15000 } : {}) });
      if (!got.lit) return { sheet, frames: 1, size, backend, ms: performance.now() - t0, lit: false };
      // Let the page breathe between frames: the gallery stays live while a strip draws.
      if (i % 4 === 3) await nextFrame();
    }
    return { sheet, frames, size, backend, ms: performance.now() - t0, lit: true };
  });
}
