// The one Chart camera (CF1): Chart 2D is Chart 3D locked from straight above, so pressing Chart tips the same picture
// over, and back, instead of changing it for another. This is the movement between the two, for every level.
import type { OrbitCam } from "./control.ts";

/** How long the chart takes to tip over, or to lie flat (fudge CF1-tip: long enough to follow, short enough to press through). */
export const TIP_MS = 600;
/** Straight above, by a hair less, so the camera still knows which way is up the page. */
export const ABOVE = Math.PI / 2 - 1e-3;
/** A page's own turn: north up. */
export const PAGE_YAW = -Math.PI / 2;

const ease = (u: number) => u * u * (3 - 2 * u);
/** An angle brought within half a turn of another. */
const near = (a: number, to: number) => to + Math.atan2(Math.sin(a - to), Math.cos(a - to));

/** The camera part way from one to the other, `u` from 0 to 1: the short way round, as much nearer each moment. */
export function between(a: OrbitCam, b: OrbitCam, u: number): OrbitCam {
  if (u >= 1) return b;
  const k = ease(Math.max(0, u));
  const mix = (x: number, y: number) => x + (y - x) * k;
  const roll = a.roll || b.roll ? { roll: mix(near(a.roll ?? 0, b.roll ?? 0), b.roll ?? 0) } : {};
  return { ...b, ...roll, yaw: mix(near(a.yaw, b.yaw), b.yaw), pitch: mix(a.pitch, b.pitch), dist: a.dist > 0 && b.dist > 0 ? a.dist * (b.dist / a.dist) ** k : mix(a.dist, b.dist), pan: [mix(a.pan[0], b.pan[0]), mix(a.pan[1], b.pan[1]), ...(a.pan[2] || b.pan[2] ? [mix(a.pan[2] ?? 0, b.pan[2] ?? 0)] : [])] as OrbitCam["pan"] };
}

/** Whether anything else has moved the camera since it was put there. */
export function movedOff(a: OrbitCam, b: OrbitCam): boolean {
  const off = (x: number, y: number, by: number) => Math.abs(x - y) > 1e-6 * Math.max(1e-12, by);
  return !!a.held || off(near(a.yaw, b.yaw), b.yaw, 1) || off(a.pitch, b.pitch, 1) || off(a.dist, b.dist, b.dist) || off(a.pan[0], b.pan[0], b.dist) || off(a.pan[1], b.pan[1], b.dist);
}

/** Run `step` with 0 to 1 over the tip's time, a frame at a time, then `done`. Returns the stop, after which neither is called. */
export function overTip(step: (u: number) => void, done: () => void = () => {}, ms = TIP_MS): () => void {
  let on = true;
  let began: number | null = null;
  const next = (now: number) => {
    if (!on) return;
    began ??= now;
    const u = ms > 0 ? Math.min(1, (now - began) / ms) : 1;
    step(u);
    if (!on) return;
    if (u < 1) return void requestAnimationFrame(next);
    on = false;
    done();
  };
  requestAnimationFrame(next);
  return () => void (on = false);
}

/** Tip a camera to another, until something else moves it. `done` comes either way, told whether it got there. */
export function tipCamera(o: { get(): OrbitCam; set(c: OrbitCam): void; to: OrbitCam; ms?: number; done?(there: boolean): void }): () => void {
  const from = o.get();
  let last = from;
  const stop = overTip(
    (u) => {
      if (movedOff(o.get(), last)) return void (stop(), o.done?.(false));
      o.set(between(from, o.to, u));
      last = o.get();
    },
    () => o.done?.(true),
    o.ms,
  );
  return stop;
}
