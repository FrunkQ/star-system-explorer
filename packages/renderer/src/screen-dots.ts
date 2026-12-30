// Dots and lines a set number of pixels across. A three.js `Points` or `Line` is one pixel across on the WebGPU renderer
// whatever its size (the renderer the world stage uses, on WebGPU and on WebGL2 alike). So a view drawn at more pixels a
// point at rest (stage/sharp.ts) showed its stars a quarter of the area and its orbit lines half as wide the moment it
// stopped moving. Drawn here as squares and ribbons sized in points of the page, they keep their size and their light.
import { BufferGeometry, Float32BufferAttribute, InstancedBufferAttribute, Sprite, Vector3 } from "three";
import type { PointsNodeMaterial } from "three/webgpu";
import { dot, exp, float, mix, uniform, uv } from "three/tsl";

/** How many drawn pixels across a dot one point of the page wide is, at `ratio` pixels a point and a tier's render
 * scale. Never under one: a square smaller than a pixel can fall between them and show nothing. */
export const dotPx = (ratio: number, render_scale = 1): number => Math.max(1, ratio * render_scale);

/** The angle such a dot spans, one pixel of the view being `pixel` across: a star's light is spread over its square. */
export const dotAngle = (pixel: number, ratio: number, render_scale = 1): number => (pixel / render_scale) * dotPx(ratio, render_scale);

/** A spot's square, in dots across, when it is drawn round: its light has fallen to a thousandth at the edge. */
const ROUND_ACROSS = 3;
/**
 * A star of more than two drawn pixels, as only a film's is (stage/sharp.ts `FILM_RATIO`), is a soft round spot: drawn as
 * a flat square it was seen for one. The light is the square's own: exp(-πr²), r in dots, sums to one dot. `fall` goes on
 * the material's light, and `size` sets the drawn pixels across a dot.
 */
export function roundDots(material: PointsNodeMaterial) {
  const round = uniform(0);
  const p = uv().sub(0.5).mul(ROUND_ACROSS);
  return {
    fall: mix(float(1), exp(dot(p, p).mul(-Math.PI)), round),
    size(px: number): void {
      round.value = px > 2 ? 1 : 0;
      material.size = px > 2 ? px * ROUND_ACROSS : px;
    },
  };
}

/**
 * One sprite drawn once per place: a square of the material's `size` pixels at each. `each` holds what differs from one
 * to the next, three numbers each; the material reads them by name (`attribute("dotAt", "vec3")` as its position).
 * `had` gives a sprite kept from the frame before (kept-shapes.ts) to draw it with.
 */
export function dotSprite(each: Readonly<Record<string, Float32Array>>, material: PointsNodeMaterial, had?: (geo: BufferGeometry) => Sprite): Sprite {
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geo.setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const s = had?.(geo) ?? new Sprite(material as unknown as ConstructorParameters<typeof Sprite>[0]);
  s.geometry = geo;
  setDots(s, each);
  s.frustumCulled = false;
  s.userData.dots = true;
  return s;
}

/** Give a dot sprite new places (or one of its other lists). */
export function setDots(s: Sprite, each: Readonly<Record<string, Float32Array>>): void {
  for (const [name, a] of Object.entries(each)) {
    s.geometry.setAttribute(name, new InstancedBufferAttribute(a, 3));
    s.count = a.length / 3;
  }
}

type P3 = readonly [number, number, number];
const far = (p: P3) => Math.hypot(p[0], p[1], p[2]);
/** Cut a line where it passes much nearer the eye than its ends, so its width can follow its distance. */
function cut(a: P3, b: P3, out: P3[], left: number): void {
  const d: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  const t = len2 > 0 ? Math.max(0, Math.min(1, -(a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) / len2)) : 0;
  const near: P3 = [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
  if (left > 0 && far(near) < 0.7 * Math.max(far(a), far(b))) {
    // At the nearest place, or in the middle where that is an end.
    const m: P3 = t > 0.05 && t < 0.95 ? near : [a[0] + d[0] / 2, a[1] + d[1] / 2, a[2] + d[2] / 2];
    cut(a, m, out, left - 1);
    cut(m, b, out, left - 1);
  } else out.push(b);
}

/**
 * A line as a flat ribbon facing the eye (the origin of its points): `angle` wide as the eye sees it (one pixel's angle
 * times the pixels across), or `angle` in the points' own unit where the picture has no perspective (`along`: the way
 * the eye then looks).
 */
export function ribbon(points: readonly P3[], angle: number, along?: P3): BufferGeometry {
  const line: P3[] = points.length ? [points[0]!] : [];
  for (let i = 1; i < points.length; i++) {
    if (along) line.push(points[i]!);
    else cut(points[i - 1]!, points[i]!, line, 8);
  }
  const at = new Float32Array(6 * line.length);
  const index: number[] = [];
  const t = new Vector3();
  const eye = new Vector3();
  for (let i = 0; i < line.length; i++) {
    const p = line[i]!;
    const q = line[Math.min(line.length - 1, i + 1)]!;
    const r = line[Math.max(0, i - 1)]!;
    t.set(q[0] - r[0], q[1] - r[1], q[2] - r[2]);
    if (along) eye.set(along[0], along[1], along[2]);
    else eye.set(p[0], p[1], p[2]);
    t.cross(eye);
    if (t.lengthSq() > 0) t.setLength((angle * (along ? 1 : far(p))) / 2);
    at.set([p[0] + t.x, p[1] + t.y, p[2] + t.z, p[0] - t.x, p[1] - t.y, p[2] - t.z], 6 * i);
    if (i > 0) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(at, 3));
  g.setIndex(index);
  return g;
}
