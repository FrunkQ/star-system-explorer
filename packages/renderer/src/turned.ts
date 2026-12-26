// Turning about the z axis: a disc turned as it goes round, or the eye and its ways turned into the disc's own axes.

export type Turnable = [number, number, number];

/** A place or a direction turned about the z axis, radians. */
export function turnedBy(v: Turnable, by: number): Turnable {
  if (!by) return v;
  const [c, s] = [Math.cos(by), Math.sin(by)];
  return [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]];
}
