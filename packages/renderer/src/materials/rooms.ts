// A lit room behind a window: which of its walls each ray of sight meets, worked out per pixel, so a pane has depth and its
// room slides past the frame as the eye moves, with no room built. (Two pairs of blind critics, 27 Dec 2026: windows read as
// flat cream discs.) Rooms lie in a grid over the material's own metres; each is lit or dark, warm or cool, by its place.
import { abs, clamp, cross, dot, float, floor, fract, length, max, min, mix, normalView, positionView, pow, step, uv, vec2, vec3, sin } from "three/tsl";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** How much of a room's light a pane too small to look into sends out, against its brightest wall. */
const MEAN = 0.5;
/** The share of rooms with nobody in them. */
const DARK = 0.16;

const hash = (cell: N, k: number): N => fract(sin(dot(cell, vec2(12.9898, 78.233)).add(k)).mul(43758.5453));

/** What a window sends out at this pixel, 0 to about 1 and its tint, for rooms `[wide, high, deep]` metres. */
export function roomBehind([wide, high, deep]: readonly [number, number, number]): N {
  const at: N = uv();
  // The surface's own directions in the view, from how its place and its metres change across the screen.
  const [px, py]: [N, N] = [positionView.dFdx(), positionView.dFdy()];
  const [ux, uy]: [N, N] = [at.dFdx(), at.dFdy()];
  const n: N = normalView;
  const [a, b]: [N, N] = [cross(py, n), cross(n, px)];
  // Of a length, whatever the drawing's units: only their direction is wanted.
  const [t, s]: [N, N] = [a.mul(ux.x).add(b.mul(uy.x)), a.mul(ux.y).add(b.mul(uy.y))];
  const big = max(length(t), length(s)).max(1e-20);
  const eye: N = positionView.normalize();
  const inward = max(dot(eye, n).negate(), 0.08);
  const way: N = vec2(dot(eye, t.div(big)), dot(eye, s.div(big)));

  const size = vec2(wide, high);
  const cell = floor(at.div(size));
  const p: N = at.sub(cell.mul(size));
  // How far along the ray each wall is, in rooms' depths of going in.
  const go: N = way.div(inward);
  const far: N = step(vec2(0, 0), go).mul(size).sub(p).div(mix(vec2(-1e-5, -1e-5), vec2(1e-5, 1e-5), step(vec2(0, 0), go)).add(go));
  const on = min(min(far.x, far.y), float(deep));
  const hit: N = p.add(go.mul(on));
  const back = step(deep - 1e-3, on);
  // A lamp in the middle of the ceiling: near walls bright, the floor and the far corners dim.
  const lamp = vec3(wide / 2, high, deep * 0.45);
  const off = length(vec3(hit, on).sub(lamp));
  const lit = float(1).div(off.mul(off).mul(0.9).add(0.55));
  // On the back wall, lockers and a doorway; on the others, their joints.
  const [q, r] = [hit.x.div(wide), hit.y.div(high)];
  const door = step(abs(q.sub(mix(float(0.3), float(0.7), hash(cell, 3)))), 0.13).mul(step(r, 0.74));
  const locker = step(0.08, fract(q.mul(5))).mul(step(0.05, fract(r.mul(3)))).mul(0.3).add(0.7);
  const rib = step(0.1, fract(on.div(0.45))).mul(0.25).add(0.75);
  const wall = mix(rib, mix(locker, float(0.22), door), back);
  const seen = clamp(lit.mul(wall), 0.02, 1.3);
  // What is too small to look into shows its mean.
  const foot = length(abs(ux).add(abs(uy)));
  const inside = mix(seen, float(MEAN), clamp(foot.div(min(wide, high)).mul(3).sub(0.5), 0, 1));
  const [who, tone] = [hash(cell, 1), hash(cell, 2)];
  const on_ = mix(step(DARK, who).mul(who.mul(0.5).add(0.6)).add(0.03), float(0.75), clamp(foot.div(min(wide, high)).sub(0.7), 0, 1));
  // Glass turns light away the more the flatter it is looked along.
  const through = float(1).sub(pow(float(1).sub(clamp(inward, 0, 1)), 5));
  return mix(vec3(1, 1, 1), vec3(0.8, 1.05, 1.5), step(0.72, tone)).mul(inside.mul(on_).mul(through));
}
