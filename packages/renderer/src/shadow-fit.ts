// Where a craft's shadow picture should look: at the part of the craft in view, not all of it. One picture stretched over a
// 160 m ship has a texel as wide as a hand, and close to its shadows come out in steps (two blind critics, 27 Dec 2026).
import { Frustum, Matrix4, Sphere, Vector3, type Box3, type Camera } from "three";

type V3 = readonly [number, number, number];
/** Cells to a craft's radius: how finely what is in view is told from what is not. */
const CELLS = 20;
/** The closest a shadow picture looks: this share of the craft's radius. */
const LEAST = 1 / 16;

/** What a craft fills, as the middles of cells `cell_m` wide, in the frame its boxes are in. */
export interface Filled {
  at: Float32Array;
  cell_m: number;
}
export function filledBy(boxes: readonly Box3[], radius_m: number): Filled {
  const cell = radius_m / CELLS;
  const seen = new Set<string>();
  const at: number[] = [];
  for (const b of boxes) {
    const inCell = (p: Vector3): V3 => p.clone().divideScalar(cell).floor().toArray();
    const [a, z] = [inCell(b.min), inCell(b.max)];
    for (let i = a[0]; i <= z[0]; i++)
      for (let j = a[1]; j <= z[1]; j++)
        for (let k = a[2]; k <= z[2]; k++) {
          const key = `${i},${j},${k}`;
          if (seen.has(key)) continue;
          seen.add(key);
          at.push((i + 0.5) * cell, (j + 0.5) * cell, (k + 0.5) * cell);
        }
  }
  return { at: new Float32Array(at), cell_m: cell };
}

const [frustum, view, ball] = [new Frustum(), new Matrix4(), new Sphere()];
const [x, y, z, from] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];

/**
 * How far off the craft's middle, across the light, the picture's middle goes, and its half width, in the drawing's units.
 * `stand` puts the craft's frame in the drawing, `per` units to its metre; `mid` and `R` are the ball round it there. The
 * width goes by steps and the middle by whole texels, so a shadow's edge stays still while the camera moves.
 */
export function shadowFit(f: Filled, stand: Matrix4, per: number, mid: Vector3, R: number, sun: Vector3, camera: Camera, px: number): { off: Vector3; half: number } {
  camera.updateMatrixWorld();
  frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
  // Its four sides: near and far tell nothing the ball does not.
  const sides = frustum.planes.slice(0, 4);
  z.copy(sun).normalize();
  // The shadow camera's own right and up (three's lookAt), so whole texels are its texels.
  x.set(0, 1, 0).cross(z);
  if (x.lengthSq() < 1e-8) x.set(1, 0, 0);
  y.crossVectors(z, x.normalize());
  ball.radius = 0.87 * f.cell_m * per;
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < f.at.length; i += 3) {
    ball.center.set(f.at[i]!, f.at[i + 1]!, f.at[i + 2]!).applyMatrix4(stand);
    if (sides.some((p) => p.distanceToPoint(ball.center) < -ball.radius)) continue;
    from.subVectors(ball.center, mid);
    const [a, b] = [from.dot(x), from.dot(y)];
    [x0, x1, y0, y1] = [Math.min(x0, a), Math.max(x1, a), Math.min(y0, b), Math.max(y1, b)];
  }
  const off = new Vector3();
  if (!(x1 >= x0)) return { off, half: R };
  const need = Math.max(x1 - x0, y1 - y0) / 2 + ball.radius;
  const steps = Math.floor(2 * Math.log2(R / Math.max(need * 1.02, LEAST * R)));
  if (steps <= 0) return { off, half: R };
  const half = R * 2 ** (-steps / 2);
  const texel = (2 * half) / px;
  const whole = (v: number) => Math.round(v / texel) * texel;
  return { off: off.addScaledVector(x, whole((x0 + x1) / 2)).addScaledVector(y, whole((y0 + y1) / 2)), half };
}
