// A press on the sky (Y5e, sky backdrop design section 4): the one rule every view that draws the sky's lights uses to
// say which light a press meant. The brightest drawn light within reach of the press wins, so a press beside a bright
// star takes it over a fainter one nearer the finger; the card then opens at the light itself, not where the press
// fell. Each view brings only its own projection (a direction to a point on its canvas, or null when behind the eye
// or hidden) and its own drawn light; nothing here reads the kernel or keeps anything.

type V3 = readonly [number, number, number];

/** How far from a drawn light a press still takes it, in CSS pixels (a fingertip on a phone is about this). */
export const SKY_PRESS_REACH_PX = 8;

/** The light a press meant: its index in the view's list and where it is drawn. */
export interface SkyPress {
  i: number;
  x: number;
  y: number;
}

/**
 * The brightest light within `reach` of (x, y). `dirs` and `light` are the view's drawn lists, three numbers a light
 * (a direction, and its light per colour channel as the view draws it); `project` puts a direction on the canvas.
 */
export function pressSky(dirs: ArrayLike<number>, light: ArrayLike<number>, project: (d: V3) => { x: number; y: number } | null, x: number, y: number, reach = SKY_PRESS_REACH_PX): SkyPress | null {
  let best: SkyPress | null = null;
  let lit = 0;
  const n = Math.min(dirs.length, light.length) / 3;
  for (let i = 0; i < n; i++) {
    const l = light[i * 3]! + light[i * 3 + 1]! + light[i * 3 + 2]!;
    if (!(l > lit)) continue;
    const p = project([dirs[i * 3]!, dirs[i * 3 + 1]!, dirs[i * 3 + 2]!]);
    if (!p || Math.hypot(p.x - x, p.y - y) > reach) continue;
    lit = l;
    best = { i, x: p.x, y: p.y };
  }
  return best;
}

/**
 * A pinhole camera's projection: `forward` and `up` in the same frame as the directions, `fovY` the vertical field in
 * radians, `width` and `height` the canvas in CSS pixels. Directions behind the eye give null.
 */
export function lookProjection(o: { forward: V3; up: V3; fovY: number; width: number; height: number }): (d: V3) => { x: number; y: number } | null {
  const f = norm(o.forward);
  const r = norm(cross(f, o.up));
  const u = cross(r, f);
  const k = o.height / 2 / Math.tan(o.fovY / 2);
  const cx = o.width / 2;
  const cy = o.height / 2;
  return (d) => {
    const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
    if (!(z > 0)) return null;
    return { x: cx + ((d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) * k) / z, y: cy - ((d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) * k) / z };
  };
}

function cross(a: V3, b: V3): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function norm(a: V3): [number, number, number] {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
