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

/** Draw them over a view already painted by `drawInside` at the station `p_bar`. How many pixels they took is returned, and the lamps in sight. */
export function drawHung(fh: FromHere, p_bar: number, mu0: number, view: InsideView, things: readonly Hung[], w: number, h: number, out: Uint8ClampedArray): { pixels: number; lamps: SeenLamp[] } {
  const l = levelAt(fh, p_bar);
  const day = Math.max(0, mu0);
  const beam = beamAt(fh, l, mu0);
  const exposure = view.exposure === "as-lit" ? 1 : longExposure(fh, p_bar, mu0);
  const sum = (light: Rgb, glow: Rgb) => light.map((x, k) => (x - glow[k]!) * day + glow[k]!) as Rgb;
  const [over, under] = [sum(l.sky_rgb, l.glow_down_rgb), sum(l.below_rgb, l.glow_up_rgb)];
  const cloud = deckAround(fh, p_bar);
  // What a metre of the air here takes out of light, its cloud at the cover it has.
  const takes = l.gas_per_m.map((g, k) => Math.max(0, g) + (cloud ? Math.max(0, cloud.per_m[k]!) * cloud.cover : 0));
  const [fwd, right, up] = facing(view);
  const f = h / 2 / Math.tan(view.fov / 2);
  /** One over the distance of what is drawn so far; the air behind it as it was painted. */
  const depth = new Float32Array(w * h);
  const air = out.slice();
  let took = 0;
  for (const { model: m, at, name } of things) {
    const n = m.positions.length / 3;
    const seen = new Float32Array(n * 3);
    const foot = m.bounds[0][0];
    for (let i = 0; i < n; i++) {
      // The build's x stands up, its y goes east and its z north.
      const [e, no, z] = [m.positions[3 * i + 1]! + at[0], m.positions[3 * i + 2]! + at[1], m.positions[3 * i]! - foot + at[2]];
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
          let [ne, nn, nu] = [mix(m.normals, 1), mix(m.normals, 2), mix(m.normals, 0)];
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
            out[4 * i + k] = shown(light, exposure) * through + air[4 * i + k]! * (1 - through);
          }
        }
    }
  }
  const lamps: SeenLamp[] = [];
  for (const { model: m, at } of things)
    for (const lamp of m.lamps ?? []) {
      const [e, no, z] = [lamp.at[1] + at[0], lamp.at[2] + at[1], lamp.at[0] - m.bounds[0][0] + at[2]];
      const on = (a: Rgb) => e * a[0] + no * a[1] + z * a[2];
      const far = on(fwd);
      if (far < NEAR_M) continue;
      const [x, y] = [w / 2 + (f * on(right)) / far, h / 2 - (f * on(up)) / far];
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      // It is fixed on the skin, so only what is clearly nearer hides it.
      if (depth[Math.floor(y) * w + Math.floor(x)]! > 1.01 / far) continue;
      // Its own axes: the build's x stands up here, and its y points east.
      const seen = shownFrom(lamp, [-z, -e]);
      if (seen > 0) lamps.push({ x, y, through: seen * Math.exp((-far * (takes[0]! + takes[1]! + takes[2]!)) / 3), tall_m: (far * h) / f, lamp });
    }
  return { pixels: took, lamps };
}
