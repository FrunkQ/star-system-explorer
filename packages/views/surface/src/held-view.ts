// The picture of a craft held over a world with a line let down (HL1), painted over the standing view from inside its
// air: from beside her, from on her hull looking down the line, or from beside what hangs on its end. The air is
// painted once, a little wider than the picture, and moved under her as she rocks; she and the line are drawn afresh.
import { drawInside, drawWisps, levelAt, drawHung, drawLine, facing, heldAxes, rideDown, smoothLine, toEast, type HeldParts, type FromHere, type HeldMotion, type HeldNow, type InsideView, type SkyTable } from "../../../renderer/src/index.ts";
import type { LetDown } from "../../../ui-contract/src/index.ts";

type V3 = [number, number, number];
export type HeldSeat = "beside" | "aboard" | "end";

export interface HeldThing extends HeldParts {
  heading_deg: number;
  line: LetDown;
  speed_m_s: number;
  motion: HeldMotion;
}

/** Wider than the picture by this, so the air can move under it. */
const MARGIN = 0.12;
/** The line's own colour: pale, as strong fibre is (ours). */
const LINE_RGB: V3 = [0.78, 0.72, 0.6];

/** Where the eye is from what hangs on the line's end, in her own directions, m. */
const END_EYE: V3 = [1, -7.5, 1.2];

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const unit = (a: V3): V3 => {
  const n = Math.hypot(...a) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};

/** Where the eye is from the line's top end, and which way it first looks. */
export function heldEye(x: HeldThing, seat: HeldSeat): { eye: V3; yaw: number; pitch: number } {
  const h = (x.heading_deg * Math.PI) / 180;
  if (seat === "beside") {
    // Off to her right and behind her, so the line runs down past the eye and the layer it goes into lies under them.
    const tall = x.ship.bounds[1][0] - x.ship.bounds[0][0];
    const eye = toEast([-0.62 * tall, -0.95 * tall, 0.1 * tall], x.heading_deg);
    const to = unit(add(toEast([-0.12 * tall, 0, 0.08 * tall], x.heading_deg), eye, -1));
    return { eye, yaw: Math.atan2(to[0], to[1]), pitch: Math.asin(to[2]) };
  }
  if (seat === "aboard") {
    // Standing off her hull by a hand rail's reach, looking down the line.
    const now = x.motion.at(null);
    const [X, Y, Z] = heldAxes(now, x.heading_deg, x.clock);
    const out = add([Y[0] * x.clock[0], Y[1] * x.clock[0], Y[2] * x.clock[0]], Z, x.clock[1]);
    const side = toEast([0, -1, 0], x.heading_deg);
    const eye = add(add(add([0, 0, 0], out, 2.4), X, 7), side, 0.8);
    const to = unit(add(toEast(now.line[1]!, x.heading_deg), eye, -1));
    return { eye, yaw: Math.atan2(to[0], to[1]), pitch: Math.asin(to[2]) - 0.24 };
  }
  const eye = toEast(END_EYE, x.heading_deg);
  return { eye, yaw: h - Math.PI / 2, pitch: -0.02 };
}

/** Seconds a ride down the line takes, and how much coarser its air is painted, which changes with every picture. */
export const RIDE_S = 16;
const RIDE_COARSE = 4;
/** Nothing farther than this is worth drawing on a ride: it is under a point of the picture across. */
const RIDE_SEES_M = 4000;

/** On a ride down the line, `u` of the way (0 to 1): from beside her to beside its end. Where the eye is from the line's steady top, which way it looks, and how high it is over that top, m. */
export function rideEye(x: HeldThing, now: HeldNow, u: number): { eye: V3; yaw: number; pitch: number; along: number } {
  const tall = x.ship.bounds[1][0] - x.ship.bounds[0][0];
  const last = now.line[now.line.length - 1]!;
  const from: V3 = [-0.62 * tall, -0.95 * tall, 0.1 * tall];
  const r = rideDown(now.line, u, from, add([-0.12 * tall, 0, 0.08 * tall], from, -1), add(last, END_EYE), add([0, 0, 0], END_EYE, -1));
  const to = toEast(r.look, x.heading_deg);
  return { eye: toEast(r.eye, x.heading_deg), yaw: Math.atan2(to[0], to[1]), pitch: Math.asin(Math.max(-1, Math.min(1, to[2]))), along: r.along };
}

/** The air behind, as it was last painted, and what it was painted for. */
export interface HeldAir {
  key: string;
  canvas: HTMLCanvasElement;
  data: ImageData;
}

export function paintHeld(g: CanvasRenderingContext2D, a: { fh: FromHere; table: SkyTable; mu0: number; view: InsideView; station: number; x: HeldThing; seat: HeldSeat; now: HeldNow; air: HeldAir | null; layer: HTMLCanvasElement; /** On a ride down the line: where the eye is from its steady top, east, north and up. */ riding?: V3; /** Seconds the air has gone by for. */ t_s?: number; /** The air as the card draws it, where it does (inside-picture.ts), and which of a resting picture's looks this is. */ sky?: (view: InsideView, w: number, h: number) => HTMLCanvasElement | null; look?: number; /** On a ride, how many times coarser than the picture the air is drawn. */ coarse?: number | undefined }, w: number, h: number): { air: HeldAir; pixels: number } {
  const { fh, table, mu0, view, station, x, seat, now } = a;
  // The air.
  const { riding } = a;
  const coarse = riding ? (a.coarse ?? RIDE_COARSE) : 1;
  const [W, H] = [w, h].map((v) => Math.round((v * (1 + 2 * MARGIN)) / coarse)) as [number, number];
  const key = JSON.stringify([station, mu0, view, W, H, a.look ?? 0]);
  let air = a.air;
  if (air?.key !== key) {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [W, H];
    const c = canvas.getContext("2d")!;
    const wide = { ...view, fov: 2 * Math.atan((Math.tan(view.fov / 2) * H * coarse) / h) };
    const card = a.sky?.(wide, W, H);
    if (card) c.drawImage(card, 0, 0);
    const data = card ? c.getImageData(0, 0, W, H) : c.createImageData(W, H);
    if (!card) (drawInside(fh, table, wide, W, H, data.data), c.putImageData(data, 0, 0));
    air = { key, canvas, data };
  }
  const eye = riding ?? heldEye(x, seat).eye;
  const steady = x.motion.at(null);
  const [axes, was] = [heldAxes(now, x.heading_deg, x.clock), heldAxes(steady, x.heading_deg, x.clock)];
  const f = h / 2 / Math.tan(view.fov / 2);
  let [turn, dx, dy] = [0, 0, 0];
  let seen = view;
  let from = eye;
  if (seat === "aboard" && !riding) {
    // The eye is fixed to her hull: what the hull has turned by, the view has.
    const moved = (p: V3): V3 => {
      const k = [0, 1, 2].map((i) => p[0] * was[i]![0] + p[1] * was[i]![1] + p[2] * was[i]![2]);
      return [0, 1, 2].map((i) => k[0]! * axes[0][i]! + k[1]! * axes[1][i]! + k[2]! * axes[2][i]!) as V3;
    };
    const [fwd, , up] = facing(view) as [V3, V3, V3];
    const [F, U] = [moved(fwd), moved(up)];
    seen = { ...view, yaw: Math.atan2(F[0], F[1]), pitch: Math.asin(Math.max(-1, Math.min(1, F[2]))) };
    const [, R0, U0] = facing(seen);
    turn = Math.atan2(U[0] * R0[0] + U[1] * R0[1] + U[2] * R0[2], U[0] * U0[0] + U[1] * U0[1] + U[2] * U0[2]);
    const yawed = Math.atan2(Math.sin(seen.yaw - view.yaw), Math.cos(seen.yaw - view.yaw));
    [dx, dy] = [-f * yawed * Math.cos(view.pitch), f * (seen.pitch - view.pitch)];
    from = add(moved(eye), toEast(now.at, x.heading_deg));
  }
  g.save();
  g.translate(w / 2, h / 2);
  g.rotate(-turn);
  g.drawImage(air.canvas, (-W * coarse) / 2 + dx, (-H * coarse) / 2 + dy, W * coarse, H * coarse);
  g.restore();
  // What is thicker in the layers goes by as fast as she flies through them.
  const by = toEast([x.speed_m_s * (a.t_s ?? 0), 0, 0], x.heading_deg);
  const where = riding ?? (seat === "end" ? toEast(steady.line[steady.line.length - 1]!, x.heading_deg) : ([0, 0, 0] as V3));
  const wisps = drawWisps(g, fh, station, mu0, seen, [by[0] + where[0], by[1] + where[1], levelAt(fh, station).z_m], w, h);
  // The part of the air behind the picture, for what lies between her and the eye.
  const behind = riding || wisps ? g.getImageData(0, 0, w, h).data : new Uint8ClampedArray(w * h * 4);
  const [ox, oy] = [(W - w) >> 1, (H - h) >> 1];
  if (!riding && !wisps) for (let y = 0; y < h; y++) behind.set(air.data.data.subarray(((y + oy) * W + ox) * 4, ((y + oy) * W + ox + w) * 4), y * w * 4);

  const n = now.line.length - 1;
  const last = now.line[n]!;
  // Beside the line's end, the eye goes along with it.
  const byEnd = seat === "end" && !riding;
  const origin = byEnd ? last : ([0, 0, 0] as V3);
  const top = byEnd ? add([0, 0, 0], last, -1) : now.at;
  const place = (p: V3): V3 => add(toEast(p, x.heading_deg), from, -1);
  const points = smoothLine(now.line, 12).map((p, i, all) => {
    // Its top end goes with her: the throw fades out along the first length.
    const k = Math.max(0, 1 - i / 12);
    // Its other end is made fast to the rim of what hangs there, which swings on it.
    return i === all.length - 1 && (byEnd || riding) ? place(add(add(last, origin, -1), now.end_way, 0.5)) : place(byEnd ? add(p, origin, -1) : add(p, now.at, k));
  });
  // Close by the eye it is drawn in short lengths, or its width goes in steps.
  const fine = points.flatMap((p, i) => {
    const q = points[i + 1];
    const parts = q && Math.min(Math.hypot(...p), Math.hypot(...q)) < 40 ? 12 : 1;
    return Array.from({ length: parts }, (_, j) => (j ? add(p, add(q!, p, -1), j / parts) : p));
  });
  g.save();
  g.translate(w / 2, h / 2);
  g.rotate(-turn);
  g.translate(-w / 2, -h / 2);
  const wire = { points: fine, radius_m: x.line.radius_m, colour: LINE_RGB };
  if (seat !== "aboard" || riding) drawLine(g, fh, station, mu0, seen, wire, w, h, behind);
  const things = [];
  const near = (p: V3) => !riding || Math.hypot(...add(p, riding, -1)) < RIDE_SEES_M;
  if (!byEnd && near([0, 0, 0])) things.push({ model: x.ship, at: place(top), turned: { axes, about: x.fast } });
  if (x.end && (byEnd || (riding && near(toEast(last, x.heading_deg))))) {
    const b = x.end.bounds;
    // It hangs by its nose, and swings as the kernel has it swing.
    const up = now.end_way;
    const side = unit([up[2], 0, -up[0]]);
    const third: V3 = [up[1] * side[2] - up[2] * side[1], up[2] * side[0] - up[0] * side[2], up[0] * side[1] - up[1] * side[0]];
    things.push({ model: x.end, at: place(add(last, origin, -1)), turned: { axes: [toEast(up, x.heading_deg), toEast(side, x.heading_deg), toEast(third, x.heading_deg)] as [V3, V3, V3], about: [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2, (b[0][2] + b[1][2]) / 2] as V3 } });
  }
  const c = a.layer.getContext("2d")!;
  if (a.layer.width !== w || a.layer.height !== h) [a.layer.width, a.layer.height] = [w, h];
  const img = c.createImageData(w, h);
  const drawn = drawHung(fh, station, mu0, seen, things, w, h, img.data, behind);
  c.putImageData(img, 0, 0);
  g.drawImage(a.layer, 0, 0);
  if (seat === "aboard" && !riding) drawLine(g, fh, station, mu0, seen, wire, w, h, behind);
  g.restore();
  return { air, pixels: drawn.pixels };
}
