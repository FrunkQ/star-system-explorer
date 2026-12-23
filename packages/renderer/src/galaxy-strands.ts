// The fine grain of a galaxy's dust (Alex, 22 Dec 2026, with Hubble's NGC 4414 and M51 beside it: "was hoping for more
// like these"): threads, feathers and gaps far smaller than the dark clouds that hold the dust. One tile of threads,
// made once, that repeats without a seam, laid over the disc along its arms: the clouds' depth is multiplied by it, dot
// by dot, in the drawing. Its mean is exactly 1, so it moves dust inside a cloud and never makes it. The tile is laid
// again and again, finer each time, so there is always more to see on the way in.
//
// The tile's axes are the disc's own: one runs round the disc, the other counts from arm crest to arm crest, so a
// thread lies along the arms at every radius and shrinks with the disc towards the centre, as the real ones do (La Vigne
// et al. 2006: feathers' spacing grows outward).

/** The tile is this many dots on a side. */
export const STRAND_SIZE = 512;
/** Stand-in shapes (fudge register "True galaxy shapes"). */
export const STRANDS = {
  /** How many tiles fit round the disc, and how many between one crest's turn and its next (whole numbers, so the tile
   * meets itself): together they set how drawn out the threads are. */
  round: 7,
  across: 3,
  /** Each finer laying is this many times smaller than the one before (whole), and how many layings there are. */
  finer: 5,
  layings: 2,
  /** Threads this many to a tile at the coarsest, and octaves of halving below it. */
  coarse: 6,
  octaves: 6,
  /** How far the threads are bent by slower noise (share of a tile), and how sharply dust gathers into them. */
  bend: 0.17,
  gather: 1.25,
  /** The thickest thread over the mean (what 255 stands for in the tile's bytes). */
  top: 8,
} as const;

const hash = (i: number, j: number, seed: number) => {
  let v = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed, 2246822519);
  v = Math.imul(v ^ (v >>> 13), 1274126177);
  v = Math.imul(v ^ (v >>> 15), 2654435761);
  return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
};

/** Smooth noise, about -1 to 1, that repeats every `n` cells: gradients on a lattice (Perlin 2002's fade), drawn once. */
function tiled(n: number, seed: number): (x: number, y: number) => number {
  const gx = new Float32Array(n * n);
  const gy = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const t = 2 * Math.PI * hash(i, j, seed);
      gx[j * n + i] = Math.cos(t);
      gy[j * n + i] = Math.sin(t);
    }
  return (x, y) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = x - i;
    const w = y - j;
    const i0 = ((i % n) + n) % n;
    const j0 = (((j % n) + n) % n) * n;
    const i1 = i0 + 1 === n ? 0 : i0 + 1;
    const j1 = j0 + n === n * n ? 0 : j0 + n;
    const fu = u * u * u * (u * (u * 6 - 15) + 10);
    const fw = w * w * w * (w * (w * 6 - 15) + 10);
    const a = gx[j0 + i0]! * u + gy[j0 + i0]! * w;
    const b = gx[j0 + i1]! * (u - 1) + gy[j0 + i1]! * w;
    const c = gx[j1 + i0]! * u + gy[j1 + i0]! * (w - 1);
    const d = gx[j1 + i1]! * (u - 1) + gy[j1 + i1]! * (w - 1);
    const top = a + (b - a) * fu;
    return 1.5 * (top + (c + (d - c) * fu - top) * fw);
  };
}

export interface StrandTile {
  /** One byte a dot, `STRANDS.top`/255 to a step; the mean is 1. */
  bytes: Uint8Array;
  /** The tile's values from least to most in 16 even shares: how much light gets through a cloud on average needs them. */
  spread: readonly number[];
}

let made: StrandTile | null = null;
/** The one tile, made on first use. */
export function strandTile(): StrandTile {
  if (made) return made;
  const N = STRAND_SIZE;
  const S = STRANDS;
  const v = new Float32Array(N * N);
  let sum = 0;
  const [b1, b2, b3, b4, slow] = [tiled(4, 1), tiled(9, 2), tiled(4, 3), tiled(9, 4), tiled(3, 31)] as const;
  const octaves = Array.from({ length: S.octaves }, (_, o) => tiled(S.coarse * 2 ** o, 11 + o));
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = i / N;
      const y = j / N;
      const bx = x + S.bend * (b1(x * 4, y * 4) + 0.5 * b2(x * 9, y * 9));
      const by = y + S.bend * (b3(x * 4, y * 4) + 0.5 * b4(x * 9, y * 9));
      // Threads: the creases of the noise, each octave strongest where the one above it already gathered dust.
      let t = 0;
      let a = 1;
      let held = 1;
      let n: number = S.coarse;
      for (let o = 0; o < S.octaves; o++) {
        const crease = Math.max(0, 1 - 1.7 * Math.abs(octaves[o]!(bx * n, by * n)));
        const c = crease * crease * held;
        t += a * c;
        held = Math.min(1, 0.55 + 0.9 * c);
        a *= 0.74;
        n *= 2;
      }
      const e = Math.exp(S.gather * (t + 0.7 * slow(x * 3, y * 3)));
      v[j * N + i] = e;
      sum += e;
    }
  // Scaled to a mean of 1 with the thickest cut at `top`: a few passes, as cutting lowers the mean.
  let k = (N * N) / sum;
  for (let p = 0; p < 6; p++) {
    let m = 0;
    for (const e of v) m += Math.min(S.top, e * k);
    k *= (N * N) / m;
  }
  const bytes = new Uint8Array(N * N);
  // Rounding carried from dot to dot, so the bytes keep the mean.
  let carry = 0;
  for (let i = 0; i < v.length; i++) {
    const want = (Math.min(S.top, v[i]! * k) * 255) / S.top + carry;
    bytes[i] = Math.max(0, Math.min(255, Math.round(want)));
    carry = want - bytes[i]!;
  }
  const sorted = Float32Array.from(bytes).sort();
  const spread = Array.from({ length: 16 }, (_, q) => {
    const w = sorted.length / 16;
    let s = 0;
    for (let i = q * w; i < (q + 1) * w; i++) s += sorted[i]!;
    return ((s / w) * S.top) / 255;
  });
  made = { bytes, spread };
  return made;
}

/** The share of light through a cloud of this mean depth, once its dust is gathered into threads. */
export function throughStrands(depth: number): number {
  let s = 0;
  const { spread } = strandTile();
  for (const v of spread) s += Math.exp(-depth * v);
  return s / spread.length;
}

/** Where a place on the disc falls on the tile (first laying): turns round the disc, and crest to crest. */
export function strandAt(x: number, y: number, pitch: number): [number, number] {
  const phi = Math.atan2(y, x) / (2 * Math.PI);
  const l = Math.log(Math.max(1e-6, Math.hypot(x, y))) / (2 * Math.PI * pitch);
  return [STRANDS.round * phi, STRANDS.across * (l - phi)];
}

/** The threads' thickness over the mean at a place (one laying, nearest dots blended): the drawing's own sum on a CPU. */
export function strandsAt(x: number, y: number, pitch: number): number {
  const { bytes } = strandTile();
  const N = STRAND_SIZE;
  const [u, v] = strandAt(x, y, pitch);
  const a = (u - Math.floor(u)) * N;
  const b = (v - Math.floor(v)) * N;
  const i = Math.floor(a);
  const j = Math.floor(b);
  const at = (p: number, q: number) => bytes[((j + q) % N) * N + ((i + p) % N)]!;
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * (a - i);
  const low = at(0, 1) + (at(1, 1) - at(0, 1)) * (a - i);
  return ((top + (low - top) * (b - j)) * STRANDS.top) / 255;
}
