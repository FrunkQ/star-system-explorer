// A lit room behind a window: which of its walls each ray of sight meets, worked out per pixel, so a pane has depth and its
// room slides past the frame as the eye moves, with no room built. (Two pairs of blind critics, 27 Dec 2026: windows read as
// flat cream discs.) Rooms lie in a grid over the material's own metres; each is lit or dark, warm or cool, by its place.
import { abs, clamp, cross, dot, float, floor, fract, length, max, min, mix, normalViewGeometry, positionView, pow, smoothstep, step, tangentView, uv, vec2, vec3, sin } from "three/tsl";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** How much of a room's light a pane too small to look into sends out, against its brightest wall. */
const MEAN = 0.5;
const hash = (cell: N, k: number): N => fract(sin(dot(cell, vec2(12.9898, 78.233)).add(k)).mul(43758.5453));

/** 1 on a joint, 0 off it: joints one apart, each `wide` across, with an edge as soft as the `pixel` (both in shares of the gap). */
const joint = (along: N, wide: number, pixel: N): N => {
  const w = clamp(pixel, 1e-4, 0.5);
  const off = float(0.5).sub(abs(fract(along).sub(0.5)));
  return mix(smoothstep(w, w.negate(), off.sub(wide / 2)), float(wide), smoothstep(0.25, 0.5, w));
};

/** What a window sends out at this pixel, 0 to about 1 and its tint, for rooms `[wide, high, deep]` metres, `share` of them with a light on. */
export function roomBehind([wide, high, deep]: readonly [number, number, number], share: N): N {
  const at: N = uv();
  // The surface's own directions in the view, from how its place and its metres change across the screen.
  const [px, py]: [N, N] = [positionView.dFdx(), positionView.dFdy()];
  const [ux, uy]: [N, N] = [at.dFdx(), at.dFdy()];
  const n: N = normalViewGeometry;
  const [a, b]: [N, N] = [cross(py, n), cross(n, px)];
  // Close up, a pixel's step is so small beside the distance that rounding makes these tremble, and every joint in the room
  // with them: they say only which way round, and the pane's own tangent (`paneUVs`) says the direction.
  const flat: N = tangentView.sub(n.mul(dot(n, tangentView))).normalize();
  const t: N = flat.mul(dot(a.mul(ux.x).add(b.mul(uy.x)), flat).greaterThan(0).select(1, -1));
  const up: N = cross(n, t);
  const s: N = up.mul(dot(a.mul(ux.y).add(b.mul(uy.y)), up).greaterThan(0).select(1, -1));
  const eye: N = positionView.normalize();
  const inward = max(dot(eye, n).negate(), 0.08);
  const way: N = vec2(dot(eye, t), dot(eye, s));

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
  // How wide a pixel is on the glass, m; on a side wall it is stretched along the way in.
  const px_m: N = max(max(length(vec2(ux.x, uy.x)), length(vec2(ux.y, uy.y))), 1e-5).mul(0.7);
  const side: N = max(mix(abs(go.y), abs(go.x), step(far.x, far.y)), 1e-3);
  const [qw, rw] = [px_m.div(wide), px_m.div(high)];
  const door = smoothstep(qw, qw.negate(), abs(q.sub(mix(float(0.3), float(0.7), hash(cell, 3)))).sub(0.13)).mul(smoothstep(rw, rw.negate(), r.sub(0.74)));
  const locker = float(1).sub(joint(q.mul(5), 0.08, qw.mul(5))).mul(float(1).sub(joint(r.mul(3), 0.05, rw.mul(3)))).mul(0.3).add(0.7);
  const rib = float(1).sub(joint(on.div(0.45), 0.1, px_m.div(side).div(0.45))).mul(0.25).add(0.75);
  const wall = mix(rib, mix(locker, float(0.22), door), back);
  const seen = clamp(lit.mul(wall), 0.02, 1.3);
  // What is too small to look into shows its mean.
  const foot = length(abs(ux).add(abs(uy)));
  const inside = mix(seen, float(MEAN), clamp(foot.div(min(wide, high)).mul(3).sub(0.5), 0, 1));
  const [who, tone] = [hash(cell, 1), hash(cell, 2)];
  // A room once lit stays lit as more are; a dark one has a little light from the next, and none where the whole craft is dark.
  const any = step(1e-4, share);
  const on_ = mix(step(float(1).sub(share), who).mul(any).mul(who.mul(0.5).add(0.6)).add(any.mul(0.03)), share.mul(0.89), clamp(foot.div(min(wide, high)).sub(0.7), 0, 1));
  // Glass turns light away the more the flatter it is looked along.
  const through = float(1).sub(pow(float(1).sub(clamp(inward, 0, 1)), 5));
  return mix(vec3(1, 1, 1), vec3(0.8, 1.05, 1.5), step(0.72, tone)).mul(inside.mul(on_).mul(through));
}
