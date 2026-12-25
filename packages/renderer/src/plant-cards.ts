// Far pictures of the plants that are not trees (VG6). A tree far off is a crown's outline filled with leaves, which the
// card shader works as it draws (gpu-plants.ts). A great spiral or a ring of dishes has no such outline, so its own shape is
// drawn once here, small, from eight ways round and from above, and a card shows the one nearest the way it is looked at.
// What a texel holds is the shape's, not a lit colour: the star may stand anywhere when the card is drawn.
import type { PlantKind } from "../../ui-contract/src/index.ts";
import { PART, plantShape } from "./plant-shapes.ts";

export const PICTURE_W = 64;
export const PICTURE_H = 96;
/** Ways round a plant is drawn from; the layer after them is from above. */
export const PICTURE_WAYS = 8;
export const PICTURE_LAYERS = PICTURE_WAYS + 1;

export interface PlantPictures {
  /** RGBA bytes: the face's way across the card, its way up (both 0..255 for -1..1), its leaf (0 wood, else its own shade), and whether anything is there. */
  data: Uint8Array;
  layers: number;
  /** Per kind: its first layer, or -1 where the card works its own outline. */
  first: number[];
}

/** Whether a kind's far card is a picture of its shape. */
export const pictured = (k: PlantKind): boolean => k.part === "tall" && !!k.plan && k.plan !== "branches";

export function plantPictures(kinds: readonly PlantKind[]): PlantPictures {
  let layers = 0;
  const first = kinds.map((k) => (pictured(k) ? (layers += PICTURE_LAYERS) - PICTURE_LAYERS : -1));
  const data = new Uint8Array(PICTURE_W * PICTURE_H * 4 * layers);
  kinds.forEach((k, i) => {
    if (first[i]! < 0) return;
    const s = plantShape(k, 0, 1);
    for (let w = 0; w < PICTURE_LAYERS; w++) picture(s.position, s.normal, s.look, k.width, w, data, (first[i]! + w) * PICTURE_W * PICTURE_H * 4);
  });
  return { data, layers, first };
}

/** One view, nearest surface kept: across the card by its right, up it by height (from above, by the way away from the eye). */
function picture(pos: Float32Array, nor: Float32Array, look: Float32Array, width: number, way: number, out: Uint8Array, at: number) {
  const depth = new Float32Array(PICTURE_W * PICTURE_H).fill(-Infinity);
  const above = way === PICTURE_WAYS;
  const a = (2 * Math.PI * way) / PICTURE_WAYS;
  const [ex, ey] = [Math.cos(a), Math.sin(a)];
  const P = [0, 1, 2].map(() => [0, 0, 0]);
  for (let t = 0; t < pos.length; t += 9) {
    for (let v = 0; v < 3; v++) {
      const [x, y, z] = [pos[t + 3 * v]!, pos[t + 3 * v + 1]!, pos[t + 3 * v + 2]!];
      P[v]![0] = ((above ? y : -ey * x + ex * y) + 0.5) * PICTURE_W;
      P[v]![1] = (above ? 0.5 - x : z) * PICTURE_H;
      P[v]![2] = above ? z : (ex * x + ey * y) * width;
    }
    const [A, B, C] = P as [number[], number[], number[]];
    const area = (B[0]! - A[0]!) * (C[1]! - A[1]!) - (C[0]! - A[0]!) * (B[1]! - A[1]!);
    if (Math.abs(area) < 1e-9) continue;
    const i0 = Math.max(0, Math.ceil(Math.min(A[0]!, B[0]!, C[0]!) - 0.5));
    const i1 = Math.min(PICTURE_W - 1, Math.floor(Math.max(A[0]!, B[0]!, C[0]!) - 0.5));
    const j0 = Math.max(0, Math.ceil(Math.min(A[1]!, B[1]!, C[1]!) - 0.5));
    const j1 = Math.min(PICTURE_H - 1, Math.floor(Math.max(A[1]!, B[1]!, C[1]!) - 0.5));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const [x, y] = [i + 0.5, j + 0.5];
        const b = ((x - A[0]!) * (C[1]! - A[1]!) - (C[0]! - A[0]!) * (y - A[1]!)) / area;
        const c = ((B[0]! - A[0]!) * (y - A[1]!) - (x - A[0]!) * (B[1]! - A[1]!)) / area;
        if (b < 0 || c < 0 || b + c > 1) continue;
        const d = A[2]! + b * (B[2]! - A[2]!) + c * (C[2]! - A[2]!);
        const q = j * PICTURE_W + i;
        if (d <= depth[q]!) continue;
        depth[q] = d;
        const e = 1 - b - c;
        const nx = e * nor[t]! + b * nor[t + 3]! + c * nor[t + 6]!;
        const ny = e * nor[t + 1]! + b * nor[t + 4]! + c * nor[t + 7]!;
        const nz = e * nor[t + 2]! + b * nor[t + 5]! + c * nor[t + 8]!;
        // Turned to the eye, whichever side of a leaf it sees.
        const to = (above ? nz : ex * nx + ey * ny) < 0 ? -1 : 1;
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        const across = (to * (above ? ny : -ey * nx + ex * ny)) / l;
        const up = (to * nz) / l;
        const o = at + 4 * q;
        out[o] = 127.5 + 127.5 * across;
        out[o + 1] = 127.5 + 127.5 * up;
        out[o + 2] = look[t] === PART.stem ? 0 : 80 + 175 * Math.min(1, Math.max(0, 0.5 + 0.5 * look[t + 2]!));
        out[o + 3] = 255;
      }
  }
  // Empty texels take their neighbours' way and colour, so a blend at an edge is not with black.
  for (let j = 0; j < PICTURE_H; j++)
    for (let i = 0; i < PICTURE_W; i++) {
      const q = at + 4 * (j * PICTURE_W + i);
      if (out[q + 3]) continue;
      out.set([127, 190, 160], q);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const [x, y] = [i + di, j + dj];
        if (x < 0 || y < 0 || x >= PICTURE_W || y >= PICTURE_H || depth[y * PICTURE_W + x] === -Infinity) continue;
        const o = at + 4 * (y * PICTURE_W + x);
        out.set([out[o]!, out[o + 1]!, out[o + 2]!], q);
        break;
      }
    }
}
