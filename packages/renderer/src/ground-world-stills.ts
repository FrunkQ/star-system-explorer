// A world as it hangs in another world's sky: the very body the system view draws (true-body.ts `trueLook`: its own
// ground, clouds, air, rings, lit from its star and shaded by what stands before it), drawn once on the shared layer
// for stills from where the site is, and then laid on the sky by gpu-ground-worlds.ts. It is drawn again only when its
// phase, its turn or its look has moved enough to see. Presentation only.
import { trueLook, type TrueBody } from "./true-body.ts";
import { withStills } from "./stage/stills.ts";
import { STAR_LIGHT } from "./star-light.ts";
import type { Shade } from "./eclipse.ts";

type V3 = [number, number, number];

export interface WorldStill {
  key: string;
  /** Square, straight alpha, sRGB, row 0 at the top. */
  width: number;
  data: Uint8ClampedArray;
  /** The tangent of half the angle the square spans. */
  tan: number;
  /** The square's right and up, in the system's frame. */
  right: V3;
  up: V3;
}

export interface WorldStillAsk {
  key: string;
  body: TrueBody;
  /** Its own axes in the system's frame (x to longitude 0, y, z its pole), when it has any. */
  frame?: [V3, V3, V3];
  /** From the site to it, one long, and half the angle its globe spans, radians: the system's frame. */
  dir: V3;
  half: number;
  /** From it to its star. */
  to_star: V3;
  shade?: Shade | null;
  /** How many pixels its globe spans where it is shown. */
  disc_px: number;
}

/** A still's pixel over this is its light per unit of starlight on it (the lamp shines STAR_LIGHT: star-light.ts). */
export const STILL_LIGHT = 1 / STAR_LIGHT;
const SMALLEST = 32;
const LARGEST = 1024;

const unit = (v: readonly number[]): V3 => {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1;
  return [v[0]! / l, v[1]! / l, v[2]! / l];
};
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];

/** Pixels across for a globe this wide on the screen: the next size up, so a slow zoom does not draw it at every step. */
export function stillSize(disc_px: number, extent: number): number {
  return Math.max(SMALLEST, Math.min(LARGEST, 2 ** Math.ceil(Math.log2(Math.max(1, disc_px * extent)))));
}

/** Draw it; null where this device has no GPU for True. */
export async function drawWorldStill(o: WorldStillAsk): Promise<WorldStill | null> {
  const look = trueLook(o.body);
  // Its rings reach out past it, and its air a little.
  const extent = Math.max(1.05, (look.rings?.outer ?? 0) * 1.02);
  const dir = unit(o.dir);
  const right = unit(cross(dir, Math.abs(dir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const up = cross(right, dir);
  const back = 1 / Math.sin(o.half);
  const tan = Math.tan(Math.asin(Math.min(0.985, extent / back)));
  const width = stillSize(o.disc_px, extent);
  const scene = {
    items: [{ id: o.body.key, rel: [dir[0] * back, dir[1] * back, dir[2] * back] as V3, radius: 1, ...look, ...(o.frame ? { frame: o.frame } : {}), ...(o.shade ? { shade: o.shade } : {}) }],
    rings: [],
    ground: "black",
    clear: true,
    light: { from: o.to_star },
  };
  const camera = { forward: dir, up, fovY: 2 * Math.atan(tan), near: Math.max(back * 1e-3, back - extent - 0.2), far: back + extent + 0.2 };
  // Shaders compile on the first draws, which draw nothing: it counts once its middle is there, lit or dark.
  const shows = (g: CanvasRenderingContext2D) => g.getImageData(width >> 1, width >> 1, 1, 1).data[3]! > 128;
  const got = await withStills((paint) => paint(scene, camera, { width, height: width, frames: 4, budget_ms: 400, shows, warm_ms: 15000 }));
  if (!got?.lit) return null;
  const data = got.canvas.getContext("2d")!.getImageData(0, 0, width, width).data;
  return { key: o.key, width, data, tan, right, up };
}
