// The transform every sound here is shaped with. Alone in its file, so the sound thread (flight-worklet.ts) loads nothing else.
/** The turns of a transform of each length, worked out once. */
const TURNS = new Map<number, { cos: Float64Array; sin: Float64Array }>();
function turns(n: number): { cos: Float64Array; sin: Float64Array } {
  let t = TURNS.get(n);
  if (!t) {
    const half = n >> 1;
    t = { cos: new Float64Array(half), sin: new Float64Array(half) };
    for (let k = 0; k < half; k++) {
      t.cos[k] = Math.cos((2 * Math.PI * k) / n);
      t.sin[k] = Math.sin((2 * Math.PI * k) / n);
    }
    TURNS.set(n, t);
  }
  return t;
}

/** In-place radix-2 FFT; length a power of two. `back` undoes it, scaled. */
export function fft(re: Float64Array, im: Float64Array, back = false): void {
  const n = re.length;
  const { cos, sin } = turns(n);
  const way = back ? 1 : -1;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const every = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const a = i + k;
        const b = a + half;
        const c = cos[k * every]!;
        const s = way * sin[k * every]!;
        const xr = re[b]! * c - im[b]! * s;
        const xi = re[b]! * s + im[b]! * c;
        re[b] = re[a]! - xr;
        im[b] = im[a]! - xi;
        re[a] = re[a]! + xr;
        im[a] = im[a]! + xi;
      }
    }
  }
  if (back) {
    for (let i = 0; i < n; i++) {
      re[i] = re[i]! / n;
      im[i] = im[i]! / n;
    }
  }
}
