// A giant's stirred still (track WS, package WS5; design SSE4-stirred-clouds-design.md 3.6, 6 and 11A).
//
// Every pixel of today's face is carried back along the kernel's winds (stirred-gpu.ts, or its processor twin
// stirred-carry.ts) to where each of its two generations of cloud was made, and takes the unstirred face's colour
// there, the two weighed as the kernel weighs them. Where the backward map has drawn the cloud finer than a pixel,
// the colour is read from a coarser level of the face, by how far the map stretches there: cloud stirred finer than
// the picture shows comes out as its local mean, as the eye would see it. The colours are the face's own; stirring
// only moves them.
//
// The face is equirectangular, row 0 at the south pole, lat = (j + ½)/h · 180 − 90, lon = (i + ½)/w · 360 − 180.

import type { TrueTexture } from "./true-look.ts";
import { readsOf, wrap, type CarryTable } from "./stirred-carry.ts";
import { oldTaps } from "./stirred-folds.ts";

/** The places of a `width` × `height` face's pixel centres, lat and lon in degrees, row by row from the south. */
export function placesFor(width: number, height: number): Float32Array {
  const out = new Float32Array(width * height * 2);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) out.set([((j + 0.5) / height) * 180 - 90, ((i + 0.5) / width) * 360 - 180], (j * width + i) * 2);
  return out;
}

type Level = { width: number; height: number; data: Float32Array };

/** A level halved east-west (wrapped). */
function halveLon(a: Level): Level {
  const w = a.width >> 1;
  const d = new Float32Array(w * a.height * 4);
  for (let j = 0; j < a.height; j++)
    for (let i = 0; i < w; i++)
      for (let c = 0; c < 4; c++) d[(j * w + i) * 4 + c] = (a.data[(j * a.width + 2 * i) * 4 + c]! + a.data[(j * a.width + 2 * i + 1) * 4 + c]!) / 2;
  return { width: w, height: a.height, data: d };
}
/** A level halved north-south. */
function halveLat(a: Level): Level {
  const h = a.height >> 1;
  const d = new Float32Array(a.width * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < a.width; i++)
      for (let c = 0; c < 4; c++) d[(j * a.width + i) * 4 + c] = (a.data[(2 * j * a.width + i) * 4 + c]! + a.data[((2 * j + 1) * a.width + i) * 4 + c]!) / 2;
  return { width: a.width, height: h, data: d };
}

/**
 * The face as float levels halved east-west and north-south apart (RGBA 0..255): `[ns][ew]`, down to four pixels wide
 * and two tall. Halving the two ways apart lets cloud sheared along its band be averaged along the band alone: the
 * jets drag a pixel's neighbours a hundred pixels east or west of each other and barely north or south, and averaging
 * both ways alike wiped Jupiter's bands into a plain disc (AC-ProArt, 28 Nov).
 */
export function levelsOf(face: TrueTexture): Level[][] {
  const out: Level[][] = [];
  let base: Level = { width: face.width, height: face.height, data: Float32Array.from(face.data) };
  for (;;) {
    const row = [base];
    while (row[row.length - 1]!.width >= 8) row.push(halveLon(row[row.length - 1]!));
    out.push(row);
    if (base.height < 4) break;
    base = halveLat(base);
  }
  return out;
}

/** The face's levels (`levelsOf`) on one sheet twice its size, for the GPU: each level below and right of the one twice its size, in whole numbers. */
export interface LevelSheet {
  data: Uint8Array;
  /** The coarsest level east-west and north-south. */
  top: [number, number];
}
export function levelSheet(face: TrueTexture): LevelSheet {
  const { width, height } = face;
  if ([width, height].some((n) => n < 4 || (n & (n - 1)) !== 0)) throw new Error(`a ${width} × ${height} face does not halve evenly`);
  const data = new Uint8Array(width * height * 16);
  const levels = levelsOf(face);
  for (const row of levels)
    for (const l of row) {
      const o = (2 * (height - l.height) * 2 * width + 2 * (width - l.width)) * 4;
      for (let j = 0; j < l.height; j++) for (let i = 0; i < l.width * 4; i++) data[o + j * width * 8 + i] = Math.round(l.data[j * l.width * 4 + i]!);
    }
  return { data, top: [levels[0]!.length - 1, levels.length - 1] };
}

/** A level's colour at a place, bilinear, wrapped east-west and held at the poles. */
function sample(l: Level, lat: number, lon: number, out: Float32Array, k: number, wgt: number) {
  const fx = ((wrap(lon) + 180) / 360) * l.width - 0.5;
  const fy = Math.min(Math.max(((lat + 90) / 180) * l.height - 0.5, 0), l.height - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.min(Math.floor(fy), l.height - 2 < 0 ? 0 : l.height - 2);
  const tx = fx - x0;
  const ty = l.height > 1 ? fy - y0 : 0;
  const xa = ((x0 % l.width) + l.width) % l.width;
  const xb = (xa + 1) % l.width;
  const ya = y0;
  const yb = Math.min(y0 + 1, l.height - 1);
  for (let c = 0; c < 4; c++) {
    const v = (x: number, y: number) => l.data[(y * l.width + x) * 4 + c]!;
    out[k + c]! += wgt * ((v(xa, ya) * (1 - tx) + v(xb, ya) * tx) * (1 - ty) + (v(xa, yb) * (1 - tx) + v(xb, yb) * tx) * ty);
  }
}

/**
 * The map's slopes at pixel (i, j) for read age `gen` (each pixel holding `reads` read places), in the face's pixels per
 * picture pixel: east, then north. `fw` × `fh` is the face the places are on (the read grid's own size by default).
 */
function slopes(read: Float32Array, width: number, height: number, i: number, j: number, gen: number, reads = 2, fw = width, fh = height): [[number, number], [number, number]] {
  const at = (x: number, y: number): [number, number] => {
    const k = ((y * width + ((x + width) % width)) * reads + gen) * 2;
    return [read[k]!, read[k + 1]!];
  };
  const d = (a: [number, number], b: [number, number], n: number): [number, number] => [
    ((wrap(b[1] - a[1]) / 360) * fw) / n,
    (((b[0] - a[0]) / 180) * fh) / n,
  ];
  return [d(at(i - 1, j), at(i + 1, j), 2), d(at(i, Math.max(j - 1, 0)), at(i, Math.min(j + 1, height - 1)), j === 0 || j === height - 1 ? 1 : 2)];
}

/**
 * How far the backward map stretches cloud at pixel (i, j) for read age `gen`, in the face's pixels per picture pixel:
 * the larger spread of the map's slopes, from the read places of the pixels either side (one side at a pole row).
 */
export function stretchAt(read: Float32Array, width: number, height: number, i: number, j: number, gen: number, reads = 2): number {
  const [ex, ny] = slopes(read, width, height, i, j, gen, reads);
  // The larger singular value of [[ex₀, ny₀], [ex₁, ny₁]].
  const a = ex[0] * ex[0] + ex[1] * ex[1];
  const b = ex[0] * ny[0] + ex[1] * ny[1];
  const c = ny[0] * ny[0] + ny[1] * ny[1];
  return Math.sqrt((a + c) / 2 + Math.sqrt(((a - c) / 2) ** 2 + b * b));
}

/** How much of the face one picture pixel covers, east-west and north-south, in the face's pixels (at least one). */
export function footprintAt(read: Float32Array, width: number, height: number, i: number, j: number, gen: number, reads = 2, fw = width, fh = height): [number, number] {
  const [ex, ny] = slopes(read, width, height, i, j, gen, reads, fw, fh);
  const f = fw / width;
  // On a coarser read grid each of its pixels spans f of the picture's: the footprint is per picture pixel.
  return [Math.max((Math.abs(ex[0]) + Math.abs(ny[0])) / f, 1), Math.max((Math.abs(ex[1]) + Math.abs(ny[1])) / f, 1)];
}

/**
 * Today's stirred face from the unstirred one and where each pixel's cloud is read at each read age (stirred-gpu.ts
 * `carryOnGpu`: per pixel, each age's lat and lon in turn), weighed by the age's share of the cloud on show
 * (stirred-carry.ts `readsOf`). The share older than every read age (JB3) is read from `mixed`, the face's old-cloud
 * picture (the mixed face), at the last read place. The read places may be on a coarser grid than the face (`path`,
 * the face's size halved, as the design's 512-wide path grid): each picture pixel then takes its place's offset
 * between the grid's four nearest, and its footprint from the grid's slopes.
 * The views' stills are laid by the GPU (giant-picture-gpu.ts `stillPicture`), which is held to this.
 */
export function composeStill(face: TrueTexture, t: CarryTable, read: Float32Array, opts: { mixed?: TrueTexture; path?: { width: number; height: number } } = {}): TrueTexture {
  const { width, height } = face;
  const pw = opts.path?.width ?? width;
  const ph = opts.path?.height ?? height;
  const reads = readsOf(t, 0).ages.length;
  if (read.length !== pw * ph * reads * 2) throw new Error(`read places for ${read.length / (reads * 2)} pixels; the path grid has ${pw * ph}`);
  const levels = levelsOf(face);
  const mixed = opts.mixed ? levelsOf(opts.mixed)[0]![0]! : null;
  const topNs = levels.length - 1;
  const acc = new Float32Array(width * height * 4);
  const fine = pw === width && ph === height;
  // The oldest age's places alone.
  const oldest = new Float64Array(fine ? width * height * 2 : 0);
  for (let i = 0; i < oldest.length; i += 2) oldest.set(read.subarray((i / 2) * reads * 2 + (reads - 1) * 2, (i / 2 + 1) * reads * 2), i);
  // Where picture pixel (i, j) reads age `gen`: its own read place, or on a coarser grid its offset from its own place
  // taken between the grid's four nearest pixels' offsets from theirs.
  const placeOf = (i: number, j: number, gen: number, lat: number, lon: number): [number, number] => {
    if (fine) {
      const k = ((j * width + i) * reads + gen) * 2;
      return [read[k]!, read[k + 1]!];
    }
    const fx = ((i + 0.5) / width) * pw - 0.5;
    const fy = Math.min(Math.max(((j + 0.5) / height) * ph - 0.5, 0), ph - 1);
    const x0 = Math.floor(fx);
    const y0 = Math.min(Math.floor(fy), Math.max(ph - 2, 0));
    const tx = fx - x0;
    const ty = ph > 1 ? fy - y0 : 0;
    let dla = 0;
    let dlo = 0;
    for (const [x, y, w] of [[x0, y0, (1 - tx) * (1 - ty)], [x0 + 1, y0, tx * (1 - ty)], [x0, y0 + 1, (1 - tx) * ty], [x0 + 1, y0 + 1, tx * ty]] as const) {
      if (w <= 0) continue;
      const xx = ((x % pw) + pw) % pw;
      const yy = Math.min(y, ph - 1);
      const k = ((yy * pw + xx) * reads + gen) * 2;
      dla += w * (read[k]! - (((yy + 0.5) / ph) * 180 - 90));
      dlo += w * wrap(read[k + 1]! - (((xx + 0.5) / pw) * 360 - 180));
    }
    return [lat + dla, wrap(lon + dlo)];
  };
  for (let j = 0; j < height; j++) {
    const lat = ((j + 0.5) / height) * 180 - 90;
    const r = readsOf(t, lat);
    const gj = fine ? j : Math.min(Math.floor(((j + 0.5) / height) * ph), ph - 1);
    for (let i = 0; i < width; i++) {
      const k = (j * width + i) * 4;
      const lon = ((i + 0.5) / width) * 360 - 180;
      const gi = fine ? i : Math.min(Math.floor(((i + 0.5) / width) * pw), pw - 1);
      let la = lat;
      let lo = lon;
      for (let gen = 0; gen < reads; gen++) {
        const wgt = r.weights[gen]!;
        [la, lo] = placeOf(i, j, gen, lat, lon);
        if (wgt <= 0) continue;
        // The pixel's footprint on the face, east-west and north-south apart: a level per doubling each way, read
        // between the two either side of each.
        const [fe, fn] = footprintAt(read, pw, ph, gi, gj, gen, reads, width, height);
        const ln = Math.min(Math.log2(fn), topNs);
        const n0 = Math.floor(ln);
        const nf = ln - n0;
        for (const [n, wn] of [[n0, 1 - nf], [Math.min(n0 + 1, topNs), nf]] as const) {
          if (wn <= 0) continue;
          const row = levels[n]!;
          const le = Math.min(Math.log2(fe), row.length - 1);
          const e0 = Math.floor(le);
          const ef = le - e0;
          sample(row[e0]!, la, lo, acc, k, wgt * wn * (1 - ef));
          if (ef > 0) sample(row[Math.min(e0 + 1, row.length - 1)]!, la, lo, acc, k, wgt * wn * ef);
        }
      }
      // Cloud older than the horizon: the mixed face's, where the path's last read place is.
      if (r.old <= 0) continue;
      const from = mixed ?? levels[0]![0]!;
      // Over the whole pixel, as a fold thinner than one would else show as beads; on a coarser read grid its places are
      // already smooth from pixel to pixel.
      if (!fine) {
        sample(from, la, lo, acc, k, r.old);
        continue;
      }
      const me = j * width + i;
      const taps = oldTaps(oldest, me, j * width + ((i + width - 1) % width), j * width + ((i + 1) % width), j > 0 ? me - width : me, j < height - 1 ? me + width : me);
      for (const [a, b] of taps) sample(from, a, b, acc, k, r.old / taps.length);
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let k = 0; k < data.length; k++) data[k] = Math.min(255, Math.max(0, Math.round(acc[k]!)));
  // Stirring moves the colours and makes none, so the disc's mean colour is the face's own.
  return { width, height, data, mean: [...face.mean] as [number, number, number] };
}
