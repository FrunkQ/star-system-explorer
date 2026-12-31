// Framing a flight for a postcard's front: from which side to look at its route so that the whole of it fills the
// picture, its stops stand apart, and one corner is left for the craft. Pure sums on places the kernel gave; nothing
// here says where anything is.
export type V3 = [number, number, number];
export type P2 = [number, number];
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RouteCamera {
  /** Unit vectors in the route's own frame: across the picture, up it, and towards the eye. */
  right: V3;
  up: V3;
  back: V3;
  /** A place on the picture, in pixels, and how far it is from the eye over the distance of the middle. */
  put(p: V3): { x: number; y: number; far: number };
  /** Where the eye is. */
  eye: V3;
  /** Pixels for each metre at the middle of the route. */
  per_m: number;
}
export interface Framing {
  camera: RouteCamera;
  craft: Box;
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The camera looking at `points` from `az` round and `el` above the plane (radians), its picture scaled to put them all in `into`. */
export function cameraFor(points: readonly V3[], az: number, el: number, into: Box): RouteCamera {
  const back: V3 = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
  const right: V3 = [-Math.sin(az), Math.cos(az), 0];
  const up: V3 = [-Math.sin(el) * Math.cos(az), -Math.sin(el) * Math.sin(az), Math.cos(el)];
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of points)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k]!, p[k]!);
      hi[k] = Math.max(hi[k]!, p[k]!);
    }
  const mid = lo.map((v, k) => (v + hi[k]!) / 2) as V3;
  const reach = Math.max(1, ...points.map((p) => Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2])));
  const eye = reach * 3;
  const flat = (p: V3) => {
    const q: V3 = [p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]];
    const far = Math.max(0.05, 1 - dot(q, back) / eye);
    return { x: dot(q, right) / far, y: -dot(q, up) / far, far };
  };
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const p of points) {
    const f = flat(p);
    x0 = Math.min(x0, f.x);
    x1 = Math.max(x1, f.x);
    y0 = Math.min(y0, f.y);
    y1 = Math.max(y1, f.y);
  }
  const k = Math.min(into.w / Math.max(1, x1 - x0), into.h / Math.max(1, y1 - y0));
  const [dx, dy] = [into.x + into.w / 2 - (k * (x0 + x1)) / 2, into.y + into.h / 2 - (k * (y0 + y1)) / 2];
  return {
    right,
    up,
    back,
    eye: [mid[0] + back[0] * eye, mid[1] + back[1] * eye, mid[2] + back[2] * eye],
    per_m: k,
    put: (p) => {
      const f = flat(p);
      return { x: dx + f.x * k, y: dy + f.y * k, far: f.far };
    },
  };
}

const TURNS = 24;
const HEIGHTS = [28, 38, 50].map((d) => (d * Math.PI) / 180);

/** A ball in front of the eye: how wide it is seen, and whether it stands before a place. */
export function ballSeen(eye: V3, middle: V3, radius: number): { /** Its edge, as the sine of its angle from its middle. */ sine: number; hides(p: V3): boolean } {
  const m: V3 = [middle[0] - eye[0], middle[1] - eye[1], middle[2] - eye[2]];
  const far2 = dot(m, m);
  return {
    sine: Math.min(1, radius / Math.sqrt(far2)),
    hides(p) {
      const d: V3 = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
      const l = Math.sqrt(dot(d, d));
      const along = dot(d, m) / l;
      const off2 = far2 - along * along;
      return along > 0 && off2 < radius * radius && l > along - Math.sqrt(radius * radius - off2);
    },
  };
}

/**
 * The best side to see the route from. `stops` are places along it that carry a world and its name. `about`: the world
 * the whole route is round, when it is large in the picture: the way to its star from it, so it is seen from its day side.
 */
export function frameRoute(path: readonly V3[], stops: readonly V3[], size: { width: number; height: number }, about?: { radius: number; sun: V3 }): Framing {
  const { width: w, height: h } = size;
  const u = Math.min(w, h);
  const [mx, my] = [u * 0.11, u * 0.1];
  const into: Box = { x: mx, y: my, w: w - 2 * mx, h: h - 2 * my };
  const c = u * 0.46;
  const corners: Box[] = [
    { x: u * 0.02, y: h - c - u * 0.02, w: c, h: c },
    { x: w - c - u * 0.02, y: h - c - u * 0.02, w: c, h: c },
    { x: u * 0.02, y: u * 0.02, w: c, h: c },
    { x: w - c - u * 0.02, y: u * 0.02, w: c, h: c },
  ];
  const R = about?.radius ?? 0;
  const ball: V3[] = R ? [[R, 0, 0], [-R, 0, 0], [0, R, 0], [0, -R, 0], [0, 0, R], [0, 0, -R]] : [];
  const all = [...path, ...stops, ...ball];
  let best: { score: number; framing: Framing } | null = null;
  for (const el of about ? [...HEIGHTS, ...HEIGHTS.map((x) => -x)] : HEIGHTS)
    for (let i = 0; i < TURNS; i++) {
      const camera = cameraFor(all, (2 * Math.PI * i) / TURNS, el, into);
      const at = stops.map((p) => camera.put(p));
      const line = path.map((p) => camera.put(p));
      let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const p of [...line, ...at]) {
        x0 = Math.min(x0, p.x);
        x1 = Math.max(x1, p.x);
        y0 = Math.min(y0, p.y);
        y1 = Math.max(y1, p.y);
      }
      const fill = ((x1 - x0) * (y1 - y0)) / (into.w * into.h);
      // How far apart the stops stand, each from its nearest, up to a world's width.
      const apart = at.length < 2 ? 1 : at.reduce((t, a, k) => t + Math.min(1, Math.min(...at.filter((_, j) => j !== k).map((b) => Math.hypot(a.x - b.x, a.y - b.y))) / (u * 0.2)), 0) / at.length;
      // Round a world: from its day side, and with as much of the route before it, and as long across, as there is.
      let lit = 0;
      if (about) {
        const ball = ballSeen(camera.eye, [0, 0, 0], R);
        const front = line.filter((_, j) => !ball.hides(path[j]!));
        let across = 0;
        for (const p of front) across = Math.max(across, Math.hypot(p.x - front[0]!.x, p.y - front[0]!.y));
        lit = Math.min(0.7, dot(camera.back, about.sun)) * 2 + front.length / line.length + Math.min(1, across / (u * 0.4));
      }
      corners.forEach((box, k) => {
        const inside = (p: { x: number; y: number }, grow: number) => Math.hypot((p.x - box.x - box.w / 2) / (box.w / 2 + grow), (p.y - box.y - box.h / 2) / (box.h / 2 + grow)) < 1;
        const hidden = line.filter((p) => inside(p, 0)).length / Math.max(1, line.length);
        const covered = at.filter((p) => inside(p, u * 0.05)).length;
        // A craft low in the picture stands in front of the map; high in it, it hangs over it.
        const score = fill * 0.8 + apart - hidden * 1.6 - covered * 0.8 - (k > 1 ? 0.12 : 0) + lit;
        if (!best || score > best.score + 1e-9) best = { score, framing: { camera, craft: box } };
      });
    }
  return best!.framing;
}

/** The ellipse a world goes round once every `lap_s`, from where it is about its star and how it moves; null when it does not come round. */
export function orbitPath(r: V3, v: V3, lap_s: number, points = 180): V3[] | null {
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const h = cross(r, v);
  const [rl, hh] = [Math.sqrt(dot(r, r)), dot(h, h)];
  if (!(rl > 0) || !(hh > 0) || !(lap_s > 0)) return null;
  // The pull that gives this lap to this place and speed: v^2 = mu (2 / r - 1 / a) with a^3 = mu (lap / 2 pi)^2.
  const n = (lap_s / (2 * Math.PI)) ** 2;
  let mu = dot(v, v) * rl;
  for (let i = 0; i < 40; i++) mu = (dot(v, v) + mu / Math.cbrt(mu * n)) / (2 / rl);
  const vh = cross(v, h);
  const e = r.map((x, k) => vh[k]! / mu - x / rl) as V3;
  const el = Math.sqrt(dot(e, e));
  if (!(el < 1)) return null;
  const p = (el > 1e-6 ? e.map((x) => x / el) : r.map((x) => x / rl)) as V3;
  const q = cross(h.map((x) => x / Math.sqrt(hh)) as V3, p);
  const semi = hh / mu;
  return Array.from({ length: points + 1 }, (_, i) => {
    const t = (2 * Math.PI * i) / points;
    const d = semi / (1 + el * Math.cos(t));
    return [0, 1, 2].map((k) => d * (p[k]! * Math.cos(t) + q[k]! * Math.sin(t))) as V3;
  });
}

/** The way round the star from one place to another at a steady turn, its distance changing evenly: the short way. */
export function roundTo(a: V3, b: V3, n = 48): V3[] {
  const [ra, rb] = [Math.hypot(...a), Math.hypot(...b)];
  const ua = a.map((x) => x / ra) as V3;
  const ub = b.map((x) => x / rb) as V3;
  const turn = Math.acos(Math.max(-1, Math.min(1, ua[0] * ub[0] + ua[1] * ub[1] + ua[2] * ub[2])));
  const s = Math.sin(turn);
  return Array.from({ length: n + 1 }, (_, i) => {
    const f = i / n;
    const [p, q] = s < 1e-6 ? [1 - f, f] : [Math.sin((1 - f) * turn) / s, Math.sin(f * turn) / s];
    const r = ra + (rb - ra) * f;
    return [0, 1, 2].map((k) => (ua[k]! * p + ub[k]! * q) * r) as V3;
  });
}
