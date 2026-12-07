// One camera controller for every stage (world stage design, section 3): turn, tilt, zoom, slide and look around,
// with one set of constants. Before it, the same drag (0.008 radians a pixel, wheel ×1.12, the same clamps and key
// steps) was copied into each 3D view. Pure and DOM-free so it is tested in node; `bindCam` attaches it to an
// element. Presentation only: a camera, never anything piloted, and nothing here reaches the kernel.
import type { Vec3 } from "../frames.ts";

/** Radians the camera turns for a pixel dragged. */
export const TURN_PER_PX = 0.008;
/** The wheel's zoom step, a factor per notch. */
export const WHEEL_STEP = 1.12;
/** Arrow keys: a turn, a tilt (radians) and a zoom step (a factor) per press. */
export const KEY_TURN = 0.12;
export const KEY_TILT = 0.1;
export const KEY_ZOOM = 1.25;
/** A drag counts as one (not a press) past this many pixels, summed across both axes. */
export const DRAG_SLOP_PX = 3;

/** A camera circling a centre: its turn and tilt (radians), distance (display units), slide across the plane and field. */
export interface OrbitCam {
  yaw: number;
  pitch: number;
  dist: number;
  /** Slide along the plane (display units), the centre the camera circles moved by this much. */
  pan: [number, number];
  /** Look around: the eye held and the head turned this much from looking at the centre; absent, it looks at the centre. */
  head?: { yaw: number; pitch: number } | null;
}

export interface CamLimits {
  /** Highest tilt either way, radians (1.5 in most views; the system view 1.45, so the pole never flips the picture). */
  pitch: number;
  /** Nearest and farthest distance. */
  near: number;
  far: number;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Turn and tilt by a drag of `dx`, `dy` pixels from where the drag began (`from`). */
export function turnCam(from: OrbitCam, dx: number, dy: number, lim: Pick<CamLimits, "pitch">): OrbitCam {
  return { ...from, yaw: from.yaw - dx * TURN_PER_PX, pitch: clamp(from.pitch + dy * TURN_PER_PX, -lim.pitch, lim.pitch) };
}

/** Slide across the plane by a drag of `dx`, `dy` pixels, at the scale the view's height shows (`dist / height_px`). */
export function slideCam(from: OrbitCam, dx: number, dy: number, height_px: number): OrbitCam {
  const k = from.dist / Math.max(1, height_px);
  const c = Math.cos(from.yaw);
  const s = Math.sin(from.yaw);
  return { ...from, pan: [from.pan[0] + (dx * s + dy * c) * k, from.pan[1] + (-dx * c + dy * s) * k] };
}

/** Look around: the head follows the hand, a pixel of drag a pixel of view (the field across the height). */
export function lookCam(from: OrbitCam, dx: number, dy: number, fovY: number, height_px: number): OrbitCam {
  const k = fovY / Math.max(1, height_px);
  const h = from.head ?? { yaw: 0, pitch: 0 };
  return { ...from, head: { yaw: h.yaw - dx * k, pitch: clamp(h.pitch + dy * k, -1.5, 1.5) } };
}

/** Closer (factor under 1) or farther, kept within the limits. */
export function zoomCam(o: OrbitCam, factor: number, lim: Pick<CamLimits, "near" | "far">): OrbitCam {
  return { ...o, dist: clamp(o.dist * factor, lim.near, lim.far) };
}

/** A wheel notch: down (positive delta) goes farther. */
export function wheelCam(o: OrbitCam, deltaY: number, lim: Pick<CamLimits, "near" | "far">): OrbitCam {
  return zoomCam(o, deltaY > 0 ? WHEEL_STEP : 1 / WHEEL_STEP, lim);
}

/** What a key does to the orbit; null for a key the controller does not take (the view may). */
export function keyCam(o: OrbitCam, key: string, lim: CamLimits): OrbitCam | null {
  if (key === "ArrowLeft") return { ...o, yaw: o.yaw - KEY_TURN };
  if (key === "ArrowRight") return { ...o, yaw: o.yaw + KEY_TURN };
  if (key === "ArrowUp") return { ...o, pitch: Math.min(lim.pitch, o.pitch + KEY_TILT) };
  if (key === "ArrowDown") return { ...o, pitch: Math.max(-lim.pitch, o.pitch - KEY_TILT) };
  if (key === "+" || key === "=") return zoomCam(o, 1 / KEY_ZOOM, lim);
  if (key === "-") return zoomCam(o, KEY_ZOOM, lim);
  return null;
}

/** Where the eye stands round the (slid) centre, z up: x toward yaw 0 on the plane. */
export function orbitCamEye(o: Pick<OrbitCam, "yaw" | "pitch" | "dist" | "pan">): Vec3 {
  return [o.pan[0] + o.dist * Math.cos(o.pitch) * Math.cos(o.yaw), o.pan[1] + o.dist * Math.cos(o.pitch) * Math.sin(o.yaw), o.dist * Math.sin(o.pitch)];
}

/** The point the camera looks at: the slid centre, or ahead of the turned head. */
export function orbitCamLook(o: OrbitCam): Vec3 {
  const c: Vec3 = [o.pan[0], o.pan[1], 0];
  if (!o.head || (o.head.yaw === 0 && o.head.pitch === 0)) return c;
  const e = orbitCamEye(o);
  // The head's turn is about the eye: yaw about z, pitch about the eye's own right.
  const f0: Vec3 = [c[0] - e[0], c[1] - e[1], c[2] - e[2]];
  const l = Math.hypot(...f0) || 1;
  const yaw0 = Math.atan2(f0[1], f0[0]) + o.head.yaw;
  const pitch0 = clamp(Math.asin(clamp(f0[2] / l, -1, 1)) + o.head.pitch, -1.55, 1.55);
  return [e[0] + l * Math.cos(pitch0) * Math.cos(yaw0), e[1] + l * Math.cos(pitch0) * Math.sin(yaw0), e[2] + l * Math.sin(pitch0)];
}

export interface CamInput {
  get(): OrbitCam;
  set(o: OrbitCam): void;
  limits(): CamLimits;
  /** The view's height in CSS pixels (slide and look-around scale with it) and field of view. */
  height(): number;
  fovY(): number;
  /** Touch turns only when this says so (a fixed "Seen from" lets one finger scroll the page instead). */
  touchTurns?(): boolean;
  /** Look around instead of orbit while this is true. */
  lookingAround?(): boolean;
  /** The hand turned the camera past the slop: a fixed framing becomes Free. */
  onturned?(): void;
  /** A press that did not move (under the slop): where it fell, in client pixels. */
  onpress?(e: PointerEvent): void;
  /** Elements a drag never starts on (buttons, notes, menus over the picture). */
  ignore?: string;
}

/**
 * Attach the controller to an element: drag turns (Shift or two fingers slide), wheel zooms, arrows and +/- step.
 * Returns the detach function. The element should be focusable for the keys.
 */
export function bindCam(el: HTMLElement, io: CamInput): () => void {
  let from: { x: number; y: number; o: OrbitCam; slide: boolean; moved: boolean } | null = null;
  const touches = new Map<number, { x: number; y: number }>();
  const down = (e: PointerEvent) => {
    if (e.button === 2) return;
    if (io.ignore && (e.target as HTMLElement | null)?.closest?.(io.ignore)) return;
    if (e.pointerType === "touch") {
      if (io.touchTurns && !io.touchTurns()) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    from = { x: e.clientX, y: e.clientY, o: io.get(), slide: e.shiftKey || touches.size >= 2, moved: false };
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // A synthetic event has no live pointer; the drag works without capture.
    }
  };
  const move = (e: PointerEvent) => {
    if (!from) return;
    const dx = e.clientX - from.x;
    const dy = e.clientY - from.y;
    if (!from.moved && Math.abs(dx) + Math.abs(dy) > DRAG_SLOP_PX) {
      from.moved = true;
      io.onturned?.();
    }
    if (io.lookingAround?.()) return io.set(lookCam(from.o, dx, dy, io.fovY(), io.height()));
    if (from.slide || touches.size >= 2) return io.set(slideCam(from.o, dx, dy, io.height()));
    io.set(turnCam(from.o, dx, dy, io.limits()));
  };
  const up = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    const f = from;
    from = null;
    if (f && !f.moved && e.type === "pointerup") io.onpress?.(e);
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    io.set(wheelCam(io.get(), e.deltaY, io.limits()));
  };
  const key = (e: KeyboardEvent) => {
    const next = keyCam(io.get(), e.key, io.limits());
    if (!next) return;
    if (e.key.startsWith("Arrow")) io.onturned?.();
    io.set(next);
    e.preventDefault();
  };
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("wheel", wheel, { passive: false });
  el.addEventListener("keydown", key);
  return () => {
    el.removeEventListener("pointerdown", down);
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
    el.removeEventListener("wheel", wheel);
    el.removeEventListener("keydown", key);
  };
}
