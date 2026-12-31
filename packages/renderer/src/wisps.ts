// Wisps in a layer of haze the eye is in or close to (HL1): the layer is told as even, and air that gusts is not, so here
// and there it is drawn thicker. How much a wisp hides and what colour it is are the layer's own figures; where each one is
// comes from a repeatable hash, fixed in the air, so they go by as fast as the air does. Drawn detail (fudge register
// HL1-wisps): nothing is read from them.
import { billow, facing, shown, type FromHere, type InsideView, type Rgb } from "./from-here.ts";
import { lightAt } from "./afloat-picture.ts";

/** One place for a wisp in every box this wide, and the share of boxes that hold one. */
const BOX_M = 170;
const HOLDS = 0.45;
/** How many times as thick as its layer a wisp is at its middle. */
const THICKER = 5;
/** None is drawn farther off than this. */
const SEES_M = 850;

/** How many shapes they are drawn in. */
const SHAPES = 4;

/** 0 to 1: the same for the same box (no Math.random). */
function dice(x: number, y: number, z: number, salt: number): number {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export interface Wisp {
  /** East, north and up of the eye, and how far across half of it is, m. */
  at: Rgb;
  half_m: number;
  /** Which layer it is in, and which of the drawn shapes it has. */
  deck: number;
  shape: number;
}

/** The wisps about an eye `at` (east, north, and height in the column, m) in air that has gone by it by nothing: farthest first. */
export function wispsAbout(fh: Pick<FromHere, "decks">, at: Readonly<Rgb>): Wisp[] {
  const out: Wisp[] = [];
  const cell = at.map((v) => Math.floor(v / BOX_M));
  const n = Math.ceil(SEES_M / BOX_M);
  fh.decks.forEach((d, deck) => {
    if (!d.haze || at[2]! > d.top_z_m + SEES_M || at[2]! < d.base_z_m - SEES_M) return;
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++)
        for (let k = -n; k <= n; k++) {
          const [x, y, z] = [cell[0]! + i, cell[1]! + j, cell[2]! + k];
          if (dice(x, y, z, 7 + deck) > HOLDS) continue;
          const p = [x, y, z].map((c, q) => (c + dice(x, y, z, 17 + 5 * q + 31 * deck)) * BOX_M) as Rgb;
          if (p[2]! > d.top_z_m || p[2]! < d.base_z_m) continue;
          const to = p.map((v, q) => v - at[q]!) as Rgb;
          if (Math.hypot(...to) < SEES_M) out.push({ at: to, half_m: 35 + 75 * dice(x, y, z, 97 + deck), deck, shape: Math.floor(SHAPES * dice(x, y, z, 131)) });
        }
  });
  return out.sort((a, b) => Math.hypot(...b.at) - Math.hypot(...a.at));
}

const puffs = new Map<string, HTMLCanvasElement[]>();
const PUFF_PX = 96;
/** Ragged shapes of one colour, thick in the middle and torn towards the rim. */
function puff(rgb: readonly number[]): HTMLCanvasElement[] {
  const colour = rgb.map((v) => Math.round(v / 4) * 4);
  const key = colour.join();
  const had = puffs.get(key);
  if (had) return had;
  if (puffs.size > 60) puffs.clear();
  const made = Array.from({ length: SHAPES }, (_, n) => {
    const c = document.createElement("canvas");
    c.width = c.height = PUFF_PX;
    const g = c.getContext("2d")!;
    const img = g.createImageData(PUFF_PX, PUFF_PX);
    for (let y = 0; y < PUFF_PX; y++)
      for (let x = 0; x < PUFF_PX; x++) {
        const [u, v] = [(2 * x + 1) / PUFF_PX - 1, (2 * y + 1) / PUFF_PX - 1];
        const rim = Math.max(0, 1 - Math.hypot(u, v));
        const torn = billow(2.6 * u + 13 * n + 40, 2.6 * v + 7 * n + 40);
        const a = Math.max(0, Math.min(1, 2.2 * rim + 1.3 * (torn - 0.75))) * Math.min(1, 3 * rim);
        img.data.set([...colour, 255 * a * a * (3 - 2 * a)], 4 * (y * PUFF_PX + x));
      }
    g.putImageData(img, 0, 0);
    return c;
  });
  puffs.set(key, made);
  return made;
}

/** Draw them over the air as painted. `at` as for `wispsAbout`. How many were drawn. */
export function drawWisps(g: CanvasRenderingContext2D, fh: FromHere, p_bar: number, mu0: number, view: InsideView, at: Readonly<Rgb>, w: number, h: number): number {
  const all = wispsAbout(fh, at);
  if (!all.length) return 0;
  const { beam, exposure, over, under, takes } = lightAt(fh, p_bar, mu0, view);
  const [fwd, right, up] = facing(view);
  const f = h / 2 / Math.tan(view.fov / 2);
  const on = (p: Rgb, a: Rgb) => p[0] * a[0] + p[1] * a[1] + p[2] * a[2];
  const thin = (takes[0] + takes[1] + takes[2]) / 3;
  // The light a thick piece of the layer sends on: what falls on it from all round, times what it does not keep.
  const looks = fh.decks.map((d) => puff([0, 1, 2].map((k) => shown(d.albedo[k]! * (beam[k]! / (4 * Math.PI) + (over[k]! + under[k]!) / (2 * Math.PI)), exposure))));
  let drawn = 0;
  g.save();
  for (const { at: p, half_m, deck, shape } of all) {
    const z = on(p, fwd);
    if (z < 5) continue;
    const far = Math.hypot(...p);
    const size = (half_m * f) / z;
    const [x, y] = [w / 2 + (f * on(p, right)) / z, h / 2 - (f * on(p, up)) / z];
    if (x + 1.9 * size < 0 || x - 1.9 * size > w || y + 1.3 * size < 0 || y - 1.3 * size > h) continue;
    const per = fh.decks[deck]!.per_m.reduce((s, v) => s + v, 0) / 3;
    const hides = 1 - Math.exp(-per * (THICKER - 1) * 2 * half_m);
    // It thins away as the eye comes into it, and at the edge of what is drawn.
    const seen = hides * Math.exp(-thin * far) * Math.min(1, Math.max(0, (far - 0.4 * half_m) / half_m)) * Math.min(1, (SEES_M - far) / 200);
    if (seen < 0.01) continue;
    g.globalAlpha = Math.min(1, seen);
    g.drawImage(looks[deck]![shape]!, x - 1.9 * size, y - 1.3 * size, 3.8 * size, 2.6 * size);
    drawn++;
  }
  g.restore();
  return drawn;
}
