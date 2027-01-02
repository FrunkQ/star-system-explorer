// Something floating in a giant's air, drawn into the view from inside it (BM4; "From here", from-here.ts): lit by the
// kernel's own light at its level (the beam through the air above, the sky's light from over it, what comes up from under
// it), and fading into the air between it and the eye by what that air takes out of light. No graphics card: the way
// down's picture is painted a pixel at a time, and this goes over it with a depth buffer of its own.
import { beamAt, deckAround, facing, levelAt, longExposure, shown, type FromHere, type InsideView, type Rgb } from "./from-here.ts";
import type { BuiltModel } from "./ground-built.ts";
import { glareOf, glarePicture } from "./lamp-glare.ts";
import { lampRgb } from "./lights.ts";
import type { NameInk } from "./name-paint.ts";
import { beatAt, shownFrom } from "./running-lights.ts";

/** A model afloat: how far its foot is from the eye, east, north and up, m. Its own long axis stands up. */
export interface Hung {
  model: Pick<BuiltModel, "positions" | "normals" | "colours" | "indices" | "bounds"> & Partial<Pick<BuiltModel, "lamps">>;
  /** Its name on its envelope. */
  name?: NameInk | null;
  at: readonly [number, number, number];
  /** Not upright (HL1, held-picture.ts): which way its x, y and z point, east, north and up, about the place `about` in it, which is what stands at `at`. */
  turned?: { axes: readonly [Rgb, Rgb, Rgb]; about: Rgb };
}

/** Where the points of something afloat are from the eye: `place` a point of its model, `point` a direction in it. */
function placed({ model: m, at, turned }: Hung): { place: (x: number, y: number, z: number) => Rgb; point: (x: number, y: number, z: number) => Rgb } {
  // Upright: the build's x stands up, its y goes east and its z north.
  const [X, Y, Z] = turned?.axes ?? [
    [0, 0, 1],
    [1, 0, 0],
    [0, 1, 0],
  ];
  const [ax, ay, az] = turned?.about ?? [m.bounds[0][0], 0, 0];
  const point = (x: number, y: number, z: number): Rgb => [x * X[0]! + y * Y[0]! + z * Z[0]!, x * X[1]! + y * Y[1]! + z * Z[1]!, x * X[2]! + y * Y[2]! + z * Z[2]!];
  return {
    point,
    place: (x, y, z) => {
      const p = point(x - ax, y - ay, z - az);
      return [p[0] + at[0], p[1] + at[1], p[2] + at[2]];
    },
  };
}

/** Nothing nearer than this is drawn, m. */
const NEAR_M = 1;

/** How far down the eye looks at what floats, radians: from over it, so the cloud and the world under it are its background (Alex, 27 Dec 2026: "face closer to planet to get some colour or contrast"). */
export const LOOK_DOWN = 0.2;

/** Where its foot is from someone who has come to look at it: this many of its heights north of them, and they
 * over it, looking down by `LOOK_DOWN`. */
export function standOff(model: Pick<BuiltModel, "bounds">, away = 1.35): [number, number, number] {
  const tall = model.bounds[1][0] - model.bounds[0][0];
  return [0, away * tall, -0.42 * tall - away * tall * Math.tan(LOOK_DOWN)];
}

/** A lamp the eye can see: where on the picture, how much of its light the air lets through, and the lamp. */
export interface SeenLamp {
  x: number;
  y: number;
  through: number;
  /** How tall the picture is where the lamp hangs, m. */
  tall_m: number;
  lamp: BuiltModel["lamps"][number];
}

const glares = new Map<string, HTMLCanvasElement>();
/** Draw the glares of the lamps lit at this moment (null: all, steadily) over the picture; how long until one changes is returned, s. */
export function drawGlares(g: CanvasRenderingContext2D, lamps: readonly SeenLamp[], h: number, t_s: number | null): number {
  let left = Infinity;
  g.save();
  g.globalCompositeOperation = "lighter";
  for (const { x, y, through, tall_m, lamp: l } of lamps) {
    const b = beatAt(l, t_s);
    left = Math.min(left, b.left_s);
    if (!b.on) continue;
    const id = `${l.colour_nm ?? ""}|${l.colour_k ?? ""}`;
    let pic = glares.get(id);
    if (!pic) glares.set(id, (pic = glarePicture(lampRgb(l.colour_k, l.colour_nm))));
    const { share, light } = glareOf(l.flux_lm, tall_m);
    const size = h * share;
    g.globalAlpha = through * light;
    g.drawImage(pic, x - size / 2, y - size / 2, size, size);
  }
  g.restore();
  return left;
}

/** The light at a station, for what is drawn over its air. */
export function lightAt(fh: FromHere, p_bar: number, mu0: number, view: Pick<InsideView, "exposure">) {
  const l = levelAt(fh, p_bar);
  const day = Math.max(0, mu0);
  const sum = (light: Rgb, glow: Rgb) => light.map((x, k) => (x - glow[k]!) * day + glow[k]!) as Rgb;
  const cloud = deckAround(fh, p_bar);
  return {
    beam: beamAt(fh, l, mu0),
    exposure: view.exposure === "as-lit" ? 1 : longExposure(fh, p_bar, mu0),
    over: sum(l.sky_rgb, l.glow_down_rgb),
    under: sum(l.below_rgb, l.glow_up_rgb),
    // What a metre of the air here takes out of light, its cloud at the cover it has.
    takes: l.gas_per_m.map((g, k) => Math.max(0, g) + (cloud ? Math.max(0, cloud.per_m[k]!) * cloud.cover : 0)) as Rgb,
  };
}

/** A line drawn over the view: its points east, north and up of the eye, m. How wide a pixel can show it is how solid it is drawn. */
export function drawLine(g: CanvasRenderingContext2D, fh: FromHere, p_bar: number, mu0: number, view: InsideView, line: { points: readonly Rgb[]; radius_m: number; colour: Rgb }, w: number, h: number, behind?: Uint8ClampedArray): void {
  const { beam, exposure, over, under, takes } = lightAt(fh, p_bar, mu0, view);
  const [fwd, right, up] = facing(view);
  const f = h / 2 / Math.tan(view.fov / 2);
  const on = (p: Rgb, a: Rgb) => p[0] * a[0] + p[1] * a[1] + p[2] * a[2];
  g.save();
  g.lineCap = "round";
  for (let i = 0; i + 1 < line.points.length; i++) {
    let [a, b] = [line.points[i]!, line.points[i + 1]!];
    const [za, zb] = [on(a, fwd), on(b, fwd)];
    if (za < NEAR_M && zb < NEAR_M) continue;
    // Cut where it comes nearer than anything is drawn.
    const cut = (p: Rgb, q: Rgb, zp: number, zq: number) => p.map((x, k) => x + ((q[k]! - x) * (NEAR_M - zp)) / (zq - zp)) as Rgb;
    if (za < NEAR_M) a = cut(a, b, za, zb);
    else if (zb < NEAR_M) b = cut(b, a, zb, za);
    const [da, db] = [Math.max(NEAR_M, za), Math.max(NEAR_M, zb)];
    const [xa, ya, xb, yb] = [w / 2 + (f * on(a, right)) / da, h / 2 - (f * on(a, up)) / da, w / 2 + (f * on(b, right)) / db, h / 2 - (f * on(b, up)) / db];
    const far = Math.hypot(...a.map((x, k) => (x + b[k]!) / 2));
    const wide = (2 * line.radius_m * f) / Math.sqrt(da * db);
    // A round line shows each side of itself: half the star's light on average where the star is square to it.
    const long = Math.hypot(...a.map((x, k) => b[k]! - x)) || 1;
    const down = a.reduce((s, x, k) => s + ((b[k]! - x) / long) * view.sun[k]!, 0);
    const lit = Math.sqrt(Math.max(0, 1 - down * down)) / 2;
    const rgb = [0, 1, 2].map((k) => Math.round(shown((line.colour[k]! / Math.PI) * (beam[k]! * lit + (over[k]! + under[k]!) / 2), exposure)));
    const share = Math.min(1, wide) * Math.exp((-far * (takes[0] + takes[1] + takes[2])) / 3);
    // A line thinner than a point of the picture shares that point's light with the air behind it: shared as light is,
    // not as the picture's numbers are, or a pale line on a dark ground all but goes out.
    const [mx, my] = [Math.round((xa + xb) / 2), Math.round((ya + yb) / 2)];
    const at = behind && mx >= 0 && my >= 0 && mx < w && my < h ? (my * w + mx) * 4 : -1;
    g.globalAlpha = at < 0 ? share ** (1 / 2.2) : 1;
    g.strokeStyle = `rgb(${(at < 0 ? rgb : rgb.map((v, k) => Math.round(255 * mixed(v / 255, behind![at + k]! / 255, share)))).join()})`;
    g.lineWidth = Math.max(1, wide);
    g.beginPath();
    g.moveTo(xa, ya);
    g.lineTo(xb, yb);
    g.stroke();
  }
  g.restore();
}

/** Two of the picture's numbers mixed as light, `k` of the first. */
const mixed = (a: number, b: number, k: number): number => (k * a ** 2.2 + (1 - k) * b ** 2.2) ** (1 / 2.2);

/** Draw them over a view already painted by `drawInside` at the station `p_bar`, or on a clear layer of their own to go over it (`behind`: the view as painted). How many pixels they took is returned, and the lamps in sight. */
export function drawHung(fh: FromHere, p_bar: number, mu0: number, view: InsideView, things: readonly Hung[], w: number, h: number, out: Uint8ClampedArray, behind?: Uint8ClampedArray): { pixels: number; lamps: SeenLamp[] } {
  const { beam, exposure, over, under, takes } = lightAt(fh, p_bar, mu0, view);
  const [fwd, right, up] = facing(view);
  const f = h / 2 / Math.tan(view.fov / 2);
  /** One over the distance of what is drawn so far; the air behind it as it was painted. */
  const depth = new Float32Array(w * h);
  const air = behind ?? out.slice();
  let took = 0;
  for (const thing of things) {
    const { model: m, name } = thing;
    const { place, point } = placed(thing);
    const n = m.positions.length / 3;
    const seen = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const [e, no, z] = place(m.positions[3 * i]!, m.positions[3 * i + 1]!, m.positions[3 * i + 2]!);
      const on = (a: Rgb) => e * a[0] + no * a[1] + z * a[2];
      seen[3 * i] = on(right);
      seen[3 * i + 1] = on(up);
      seen[3 * i + 2] = on(fwd);
    }
    for (let t = 0; t < m.indices.length; t += 3) {
      const [i0, i1, i2] = [m.indices[t]! * 3, m.indices[t + 1]! * 3, m.indices[t + 2]! * 3];
      const [za, zb, zc] = [seen[i0 + 2]!, seen[i1 + 2]!, seen[i2 + 2]!];
      if (za < NEAR_M || zb < NEAR_M || zc < NEAR_M) continue;
      const [ax, bx, cx] = [w / 2 + (f * seen[i0]!) / za, w / 2 + (f * seen[i1]!) / zb, w / 2 + (f * seen[i2]!) / zc];
      const [ay, by, cy] = [h / 2 - (f * seen[i0 + 1]!) / za, h / 2 - (f * seen[i1 + 1]!) / zb, h / 2 - (f * seen[i2 + 1]!) / zc];
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 1e-9) continue;
      const [x0, x1] = [Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5))];
      const [y0, y1] = [Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5))];
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const [qx, qy] = [x + 0.5, y + 0.5];
          const a = ((bx - qx) * (cy - qy) - (by - qy) * (cx - qx)) / area;
          const b = ((cx - qx) * (ay - qy) - (cy - qy) * (ax - qx)) / area;
          const c = 1 - a - b;
          if (a < 0 || b < 0 || c < 0) continue;
          // One over the distance is what runs evenly across the screen.
          const near = a / za + b / zb + c / zc;
          const i = y * w + x;
          if (near <= depth[i]!) continue;
          if (depth[i] === 0) took++;
          depth[i] = near;
          const [wa, wb, wc] = [a / za / near, b / zb / near, c / zc / near];
          const mix = (from: ArrayLike<number>, k: number) => wa * from[i0 + k]! + wb * from[i1 + k]! + wc * from[i2 + k]!;
          let [ne, nn, nu] = point(mix(m.normals, 0), mix(m.normals, 1), mix(m.normals, 2));
          const [rx, ry] = [(qx - w / 2) / f, (h / 2 - qy) / f];
          // A thin sheet is lit on whichever face is seen.
          const facingAway = ne * (fwd[0] + right[0] * rx + up[0] * ry) + nn * (fwd[1] + right[1] * rx + up[1] * ry) + nu * (fwd[2] + right[2] * rx + up[2] * ry) > 0;
          const turn = (facingAway ? -1 : 1) / (Math.hypot(ne, nn, nu) || 1);
          ((ne *= turn), (nn *= turn), (nu *= turn));
          const sun = Math.max(0, ne * view.sun[0] + nn * view.sun[1] + nu * view.sun[2]);
          const far = Math.hypot(rx, ry, 1) / near;
          const inked = name ? name.at(mix(m.positions, 0), mix(m.positions, 1), mix(m.positions, 2)) : 0;
          for (let k = 0; k < 3; k++) {
            const light = ((mix(m.colours, k) * (1 - inked) + (name?.ink[k] ?? 0) * inked) / Math.PI) * (beam[k]! * sun + over[k]! * (0.5 + 0.5 * nu) + under[k]! * (0.5 - 0.5 * nu));
            const through = Math.exp(-takes[k]! * far);
            // What the air takes from it, the air that lay behind it stands in for.
            out[4 * i + k] = air[4 * i + 3] ? shown(light, exposure) * through + air[4 * i + k]! * (1 - through) : shown(light, exposure);
          }
          // On a clear layer it is as solid as what the air lets through of it.
          out[4 * i + 3] = air[4 * i + 3] ? 255 : (255 * (Math.exp(-takes[0] * far) + Math.exp(-takes[1] * far) + Math.exp(-takes[2] * far))) / 3;
        }
    }
  }
  const lamps: SeenLamp[] = [];
  for (const thing of things)
    for (const lamp of thing.model.lamps ?? []) {
      const { place, point } = placed(thing);
      const [e, no, z] = place(...lamp.at);
      const on = (a: Rgb) => e * a[0] + no * a[1] + z * a[2];
      const far = on(fwd);
      if (far < NEAR_M) continue;
      const [x, y] = [w / 2 + (f * on(right)) / far, h / 2 - (f * on(up)) / far];
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      // It is fixed on the skin, so only what is clearly nearer hides it.
      if (depth[Math.floor(y) * w + Math.floor(x)]! > 1.01 / far) continue;
      // Which way the eye is from it, along its own x and y.
      const [X, Y] = [point(1, 0, 0), point(0, 1, 0)];
      const seen = shownFrom(lamp, [-(e * X[0] + no * X[1] + z * X[2]), -(e * Y[0] + no * Y[1] + z * Y[2])]);
      if (seen > 0) lamps.push({ x, y, through: seen * Math.exp((-far * (takes[0]! + takes[1]! + takes[2]!)) / 3), tall_m: (far * h) / f, lamp });
    }
  return { pixels: took, lamps };
}
