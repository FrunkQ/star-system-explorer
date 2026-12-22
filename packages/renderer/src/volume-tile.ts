// The detail inside every soft volume (one render engine design 28.8, 28.9): one block of cloudy, wispy noise that
// repeats in every direction, made once and shared by every level. Its mean is 1, so laying it over a volume moves
// what is there and adds nothing. Written for this file: value noise, its finer octaves folded to crests, and an
// exponential of the sum, so a little of the volume holds much of the gas. A picture's stand-in, not a flow worked out.
export const VOLUME_TILE = {
  /** Dots on a side (a byte each: a quarter of a mebibyte in all). */
  size: 64,
  /** Lattice cells along a side at the coarsest, each octave twice as many. */
  cells: 4,
  octaves: 4,
  /** The spread of the log of the density. */
  spread: 0.9,
  /** 255 stands for this many times the mean. */
  top: 6,
} as const;

let made: { bytes: Uint8Array; size: number; top: number } | null = null;

export function volumeTile(): { bytes: Uint8Array; size: number; top: number } {
  if (made) return made;
  const { size: n, cells, octaves, spread, top } = VOLUME_TILE;
  const f = new Float32Array(n * n * n);
  for (let o = 0; o < octaves; o++) {
    const c = cells << o;
    const lattice = new Float32Array(c * c * c);
    for (let i = 0; i < lattice.length; i++) {
      let v = Math.imul(i + 1, 374761393) ^ Math.imul(o + 1, 668265263);
      v = Math.imul(v ^ (v >>> 13), 1274126177);
      v = Math.imul(v ^ (v >>> 15), 2654435761);
      lattice[i] = ((v ^ (v >>> 16)) >>> 0) / 4294967296;
    }
    // Where each dot falls between lattice points, the same along every axis.
    const lo = new Int32Array(n);
    const hi = new Int32Array(n);
    const t = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) * c) / n;
      lo[i] = Math.floor(u) % c;
      hi[i] = (lo[i]! + 1) % c;
      const w = u - Math.floor(u);
      t[i] = w * w * (3 - 2 * w);
    }
    const a = 0.5 ** o;
    for (let z = 0, k = 0; z < n; z++)
      for (let y = 0; y < n; y++) {
        const [p, q, r, s] = [c * (c * lo[z]! + lo[y]!), c * (c * lo[z]! + hi[y]!), c * (c * hi[z]! + lo[y]!), c * (c * hi[z]! + hi[y]!)];
        const ty = t[y]!;
        const tz = t[z]!;
        for (let x = 0; x < n; x++, k++) {
          const tx = t[x]!;
          const row = (b: number) => lattice[b + lo[x]!]! * (1 - tx) + lattice[b + hi[x]!]! * tx;
          const v = (row(p) * (1 - ty) + row(q) * ty) * (1 - tz) + (row(r) * (1 - ty) + row(s) * ty) * tz;
          // The coarsest as it is, the finer ones folded, so masses are edged with crests.
          f[k]! += a * (o === 0 ? v : 1 - Math.abs(2 * v - 1));
        }
      }
  }
  let m = 0;
  for (const v of f) m += v / f.length;
  let s2 = 0;
  for (const v of f) s2 += (v - m) ** 2 / f.length;
  const k = spread / Math.sqrt(s2);
  // The mean as kept in bytes, tops cut and all, is 1.
  let lift = 1;
  for (let pass = 0; pass < 4; pass++) {
    let sum = 0;
    for (const v of f) sum += Math.min(top, lift * Math.exp(k * (v - m))) / f.length;
    lift /= sum;
  }
  const bytes = new Uint8Array(f.length);
  for (let i = 0; i < f.length; i++) bytes[i] = Math.round((255 / top) * Math.min(top, lift * Math.exp(k * (f[i]! - m))));
  made = { bytes, size: n, top };
  return made;
}
