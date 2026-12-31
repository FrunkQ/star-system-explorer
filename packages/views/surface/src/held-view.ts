// The picture of a craft held over a world with a line let down (HL1), painted over the standing view from inside its
// air: from beside her, from on her hull looking down the line, or from beside what hangs on its end. The air is
// painted once, a little wider than the picture, and moved under her as she rocks; she and the line are drawn afresh.
import { drawInside, drawHung, drawLine, facing, heldAxes, smoothLine, toEast, type HeldParts, type FromHere, type HeldMotion, type HeldNow, type InsideView, type SkyTable } from "../../../renderer/src/index.ts";
import type { LetDown } from "../../../ui-contract/src/index.ts";

type V3 = [number, number, number];
export type HeldSeat = "beside" | "aboard" | "end";

export interface HeldThing extends HeldParts {
  heading_deg: number;
  line: LetDown;
  motion: HeldMotion;
}

/** Wider than the picture by this, so the air can move under it. */
const MARGIN = 0.12;
/** The line's own colour: pale, as strong fibre is (ours). */
const LINE_RGB: V3 = [0.78, 0.72, 0.6];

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
  const eye = toEast([1, -7.5, 1.2], x.heading_deg);
  return { eye, yaw: h - Math.PI / 2, pitch: -0.02 };
}

/** The air behind, as it was last painted, and what it was painted for. */
export interface HeldAir {
  key: string;
  canvas: HTMLCanvasElement;
  data: ImageData;
}

export function paintHeld(g: CanvasRenderingContext2D, a: { fh: FromHere; table: SkyTable; mu0: number; view: InsideView; station: number; x: HeldThing; seat: HeldSeat; now: HeldNow; air: HeldAir | null; layer: HTMLCanvasElement }, w: number, h: number): { air: HeldAir; pixels: number } {
  const { fh, table, mu0, view, station, x, seat, now } = a;
  // The air.
  const [W, H] = [Math.round(w * (1 + 2 * MARGIN)), Math.round(h * (1 + 2 * MARGIN))];
  const key = JSON.stringify([station, mu0, view, W, H]);
  let air = a.air;
  if (air?.key !== key) {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [W, H];
    const c = canvas.getContext("2d")!;
    const data = c.createImageData(W, H);
    drawInside(fh, table, { ...view, fov: 2 * Math.atan((Math.tan(view.fov / 2) * H) / h) }, W, H, data.data);
    c.putImageData(data, 0, 0);
    air = { key, canvas, data };
  }
  const { eye } = heldEye(x, seat);
  const steady = x.motion.at(null);
  const [axes, was] = [heldAxes(now, x.heading_deg, x.clock), heldAxes(steady, x.heading_deg, x.clock)];
  const f = h / 2 / Math.tan(view.fov / 2);
  let [turn, dx, dy] = [0, 0, 0];
  let seen = view;
  let from = eye;
  if (seat === "aboard") {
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
  g.drawImage(air.canvas, -W / 2 + dx, -H / 2 + dy);
  g.restore();
  // The part of the air behind the picture, for what lies between her and the eye.
  const behind = new Uint8ClampedArray(w * h * 4);
  const [ox, oy] = [(W - w) >> 1, (H - h) >> 1];
  for (let y = 0; y < h; y++) behind.set(air.data.data.subarray(((y + oy) * W + ox) * 4, ((y + oy) * W + ox + w) * 4), y * w * 4);

  const n = now.line.length - 1;
  const last = now.line[n]!;
  // Beside the line's end, the eye goes along with it.
  const origin = seat === "end" ? last : ([0, 0, 0] as V3);
  const top = seat === "end" ? add([0, 0, 0], last, -1) : now.at;
  const place = (p: V3): V3 => add(toEast(p, x.heading_deg), from, -1);
  const points = smoothLine(now.line, 12).map((p, i, all) => {
    // Its top end goes with her: the throw fades out along the first length.
    const k = Math.max(0, 1 - i / 12);
    return i === all.length - 1 && seat === "end" ? add(place([0, 0, 0]), toEast(unit(add(now.line[n - 1]!, last, -1)), x.heading_deg), 0.5) : place(seat === "end" ? add(p, origin, -1) : add(p, now.at, k));
  });
  g.save();
  g.translate(w / 2, h / 2);
  g.rotate(-turn);
  g.translate(-w / 2, -h / 2);
  const wire = { points, radius_m: x.line.radius_m, colour: LINE_RGB };
  if (seat !== "aboard") drawLine(g, fh, station, mu0, seen, wire, w, h, behind);
  const things = [];
  if (seat !== "end") things.push({ model: x.ship, at: place(top), turned: { axes, about: x.fast } });
  else if (x.end) {
    const b = x.end.bounds;
    // It hangs by its nose, along the line's last stretch.
    const up = unit(add(now.line[n - 1]!, last, -1));
    const side = unit([up[2], 0, -up[0]]);
    const third: V3 = [up[1] * side[2] - up[2] * side[1], up[2] * side[0] - up[0] * side[2], up[0] * side[1] - up[1] * side[0]];
    things.push({ model: x.end, at: place([0, 0, 0]), turned: { axes: [toEast(up, x.heading_deg), toEast(side, x.heading_deg), toEast(third, x.heading_deg)] as [V3, V3, V3], about: [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2, (b[0][2] + b[1][2]) / 2] as V3 } });
  }
  const c = a.layer.getContext("2d")!;
  if (a.layer.width !== w || a.layer.height !== h) [a.layer.width, a.layer.height] = [w, h];
  const img = c.createImageData(w, h);
  const drawn = drawHung(fh, station, mu0, seen, things, w, h, img.data, behind);
  c.putImageData(img, 0, 0);
  g.drawImage(a.layer, 0, 0);
  if (seat === "aboard") drawLine(g, fh, station, mu0, seen, wire, w, h, behind);
  g.restore();
  return { air, pixels: drawn.pixels };
}
