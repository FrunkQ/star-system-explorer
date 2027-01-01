// The camera on the ground as someone holds it (Alex, 30 Dec 2026: "the screen looks frozen as teh ship appears from the
// cloud as the zoom and tracking is too perfect... show it emerging frm clouds as it appears and a zpppm back to see the
// edge of teh trees to watch it come in"; "a bit of camera wobble from a distance"). Before, the lens opened just as fast as
// the craft neared and never left its middle, so against plain cloud nothing on the screen moved for eight seconds.
//
// Now a long lens finds it a moment late and holds its width, so it grows; one pull back by hand, a little too far and
// then settled, puts it small over the edge of whatever stands there; then it is followed a little behind. Everything
// here goes by the film's own second and not by the frames drawn, so a film stepped picture by picture repeats itself.
type V3 = [number, number, number];

export interface Hand {
  /** The film's second, for the wobble. */
  at_s: number;
  /** Seconds since this camera came on, and since it began to pull back (below 0: not yet). */
  since_s: number;
  pull_s: number;
  /** How far off the craft was when it came on, metres: how long a lens it starts with. */
  found_m: number;
  /** Where the craft's middle was to a hand that is a little behind it. */
  behind: V3;
  /** A blast close by, 0 to 1. */
  kick: number;
  /** Where motion is reduced: no wobble, no kick. */
  still?: boolean;
}

const RAD = Math.PI / 180;
/** The longest lens, degrees; and it starts with the craft about an eighth of the picture high. */
const LONGEST_DEG = 6;
const STARTS = 8;
/** It pulls back to this while the craft is far off, and closes to `NEAR_DEG` as it comes within a few of its own sizes. */
const WIDE_DEG = 76;
const NEAR_DEG = 60;
/** While the craft is high up the picture's foot is kept this low over the level, degrees, so that the edge of what stands
 * there shows; but the craft is never put more than this share of the picture over its middle. */
const FOOT_DEG = 7;
const OVER = 0.35;
/** Where it is first looked for, shares of the picture right and up of it. */
const MISSED: readonly [number, number] = [0.27, -0.2];
/** The furthest a hand falls behind, a share of the picture. */
const MOST_BEHIND = 0.14;
/** The wobble, a share of the picture (root mean square), with the long lens and with the wide one. */
const WOBBLE = [0.02, 0.007] as const;
/** It pulls back when the craft is this many of its own sizes up. */
export const PULLS_AT = 26;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** From 0 to 1 as a hand does it: from rest, a little past, and back. `quick`: per second. */
const reach = (t: number, quick: number): number => (t <= 0 ? 0 : 1 - Math.exp(-quick * t) * (Math.cos(0.9 * quick * t) + Math.sin(0.9 * quick * t) / 0.9));
/** An uneven sway about nothing, its root mean square 1. */
const sway = (x: number, ph: number) => Math.sqrt(2 / 3) * (Math.sin(x + ph) + Math.sin(0.618 * x + 2.4 * ph) + Math.sin(1.414 * x + 4.1 * ph));

/** How hard a last blast that began at `from_s` shakes the ground at `t_s`, 0 to 1: at once, then dying away. */
export const blastKick = (from_s: number | null, t_s: number): number => (from_s === null || t_s < from_s ? 0 : Math.exp((from_s - t_s) / 0.45) * smooth(from_s, from_s + 0.06, t_s));

/** The view from `stand` of a craft whose middle is at `mid`, `size_m` across. No hand: a steady long lens on its middle. */
export function handHeld(stand: V3, mid: V3, size_m: number, hand?: Hand): { eye: V3; forward: V3; up: V3; fov_deg: number } {
  const to = (p: V3): V3 => [p[0] - stand[0], p[1] - stand[1], p[2] - stand[2]];
  const now = to(mid);
  const d = Math.max(1e-3, Math.hypot(...now));
  const long = clamp((2 * Math.atan((STARTS * size_m) / 2 / Math.max(hand?.found_m ?? d, 1)) * 180) / Math.PI, LONGEST_DEG, 40);
  const out = hand ? reach(hand.pull_s, 3.7) : 0;
  const wide = NEAR_DEG + (WIDE_DEG - NEAR_DEG) * smooth(1.5, 4.5, d / size_m);
  const fov_deg = clamp(Math.exp(Math.log(long) + (Math.log(wide) - Math.log(long)) * out), 3, 80);
  const fov = fov_deg * RAD;
  const level = Math.hypot(now[0], now[1]);
  const at = Math.atan2(now[2], level);
  // Round and up from the craft, radians: measured along the sky, so near overhead a small turn stays small.
  let [round, raise] = [0, 0];
  if (hand) {
    const was = to(hand.behind);
    const flat = level > 1e-3 ? [now[0] / level, now[1] / level] : [1, 0];
    const side = (was[0] * flat[1]! - was[1] * flat[0]!) / Math.max(1e-3, Math.hypot(...was));
    const most = MOST_BEHIND * fov;
    round += clamp(side, -most, most);
    raise += clamp(Math.atan2(was[2], was[0] * flat[0]! + was[1] * flat[1]!) - at, -most, most);
    raise -= clamp(at - fov / 2 - FOOT_DEG * RAD, 0, OVER * fov) * clamp(out, 0, 1);
    const missed = 1 - reach(hand.since_s - 0.35, 2.3);
    // Coming on already pulled back, it is looking the right way.
    const look = missed * (1 - clamp(out, 0, 1));
    (round += MISSED[0] * fov * look), (raise += MISSED[1] * fov * look);
    if (!hand.still) {
      const w = 2 * Math.PI * hand.at_s;
      const a = (WOBBLE[0] + (WOBBLE[1] - WOBBLE[0]) * clamp(out, 0, 1)) * fov;
      const k = 0.011 * hand.kick;
      round += a * (0.95 * sway(0.42 * w, 0.7) + 0.22 * sway(1.7 * w, 2.2)) + k * Math.sin(6.3 * w);
      raise += a * (0.95 * sway(0.37 * w, 2.9) + 0.22 * sway(1.9 * w, 0.4)) + k * Math.sin(7.9 * w + 1);
    }
  }
  const unit = (v: V3): V3 => {
    const l = Math.hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const flat: V3 = level > 1e-3 ? [now[0] / level, now[1] / level, 0] : [1, 0, 0];
  const right: V3 = [flat[1], -flat[0], 0];
  const e = at + raise;
  const ahead: V3 = [flat[0] * Math.cos(e), flat[1] * Math.cos(e), Math.sin(e)];
  const forward = unit([0, 1, 2].map((k) => ahead[k]! + right[k]! * Math.tan(round)) as V3);
  // Up as the head tips back: never undefined, even straight overhead. A held camera is never quite level.
  const over: V3 = [-flat[0] * Math.sin(e), -flat[1] * Math.sin(e), Math.cos(e)];
  const lean = hand && !hand.still ? 0.011 * sway(2 * Math.PI * 0.23 * hand.at_s, 1.6) : 0;
  return { eye: stand, forward, up: unit([0, 1, 2].map((k) => over[k]! + right[k]! * lean) as V3), fov_deg };
}
