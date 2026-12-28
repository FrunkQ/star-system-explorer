// A sky read's directions run along the observer's own sky axes: x toward the galaxy's centre in its plane (l 0, b 0), y the
// way the disc turns (l 90), z the north galactic pole, the side it turns clockwise seen from, which is the galaxy's own -z. Places in the galaxy (parsecs from its centre, the satellites' paths, the web) run along the galaxy's
// own axes, turned from those about the pole by where the observer stands.

type V3 = [number, number, number];

/** The turn from the sky axes at a place in the galaxy to the galaxy's own, as three rows (the kernel's `sky::axes`, turned over). */
export function skyToGalaxy(at_pc: readonly number[]): [V3, V3, V3] {
  const r = Math.hypot(at_pc[0]!, at_pc[1]!);
  const [cx, cy] = r > 0 ? [-at_pc[0]! / r, -at_pc[1]! / r] : [1, 0];
  return [
    [cx, cy, 0],
    [cy, -cx, 0],
    [0, 0, -1],
  ];
}

/** A direction or a place by such a turn. */
export const turnBy = (m: readonly (readonly number[])[], v: readonly number[]): V3 => [0, 1, 2].map((i) => m[i]![0]! * v[0]! + m[i]![1]! * v[1]! + m[i]![2]! * v[2]!) as V3;

/** One turn after another: `b` first, then `a`. */
export const turnThen = (a: readonly (readonly number[])[], b: readonly (readonly number[])[]): [V3, V3, V3] => [0, 1, 2].map((i) => [0, 1, 2].map((j) => a[i]![0]! * b[0]![j]! + a[i]![1]! * b[1]![j]! + a[i]![2]! * b[2]![j]!)) as [V3, V3, V3];
