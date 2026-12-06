// Whole-number place noise (ground up close, GU2; design SSE4-ground-up-close-design.md section 3): every drawn
// detail below the kernel's fact floor is seeded from the body and its own node number on the cube face at its level,
// hashed with 32-bit integer arithmetic only (wrapping multiply, xor and shift). The same key gives the same number in
// every browser, on every device, from whichever direction the eye walked up, today and tomorrow. Nothing here uses a
// transcendental function, so the processor's numbers are exact and repeatable bit for bit.
//
// The mixer is "lowbias32" (Chris Wellons, 2018, "Prospecting for hash functions", public domain), chosen for its
// low bias with two multiplies. The kernel's ground character read (GU3) folds keys the same way, so a rock or a
// landform drawn here and repeated there falls in the same place (test vectors in test/ground-clipmap.test.ts).

export const PLACE_NOISE_REFERENCES = [{ text: "Wellons, C. (2018). Prospecting for hash functions (lowbias32: x ^= x >> 16; x *= 0x7feb352d; x ^= x >> 15; x *= 0x846ca68b; x ^= x >> 16). Public domain.", url: "https://nullprogram.com/blog/2018/07/31/" }];

/** One round of lowbias32 on an unsigned 32-bit whole number. */
export function mix32(x: number): number {
  x = (x ^ (x >>> 16)) >>> 0;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x = (x ^ (x >>> 15)) >>> 0;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

/** Fold whole numbers into a seed: h = mix(seed ^ 0x9e3779b9), then h = mix(h ^ n) for each n (taken mod 2^32). */
export function placeHash(seed: number, ...keys: number[]): number {
  let h = mix32((seed ^ 0x9e3779b9) >>> 0);
  for (const n of keys) h = mix32((h ^ low32(n)) >>> 0);
  return h;
}

/** A whole number's low 32 bits as unsigned, for numbers past 2^31 too (exact up to 2^53). */
export function low32(n: number): number {
  const m = n % 4294967296;
  return (m < 0 ? m + 4294967296 : m) >>> 0;
}

/** FNV-1a, 32 bits, over a string's UTF-16 code units: a body's address as a seed. */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h >>> 0;
}

/** A hash as a number in [0, 1). */
export const unit = (h: number): number => h / 4294967296;
/** A hash as a number in [0, 1) with 24 bits, exact in a 32-bit float (the kernel's and a shader's form, GU3). */
export const unit24 = (h: number): number => (h >>> 8) / 16777216;

/**
 * A zero-mean bump from a hash, in [-1, 1]: the sum of two uniform draws less one (a triangle shape, standard deviation
 * 1/√6). Zero mean is what keeps drawn detail from moving a fact: averaged over many nodes it adds nothing.
 */
export function bump(h: number): number {
  // Two 16-bit draws, each at its cell's centre, so the mean over all hashes is exactly zero.
  return ((h >>> 16) + 0.5 + (h & 0xffff) + 0.5) / 65536 - 1;
}

/** Standard deviation of `bump` (a triangle on [-1, 1]). */
export const BUMP_SD = 1 / Math.sqrt(6);
