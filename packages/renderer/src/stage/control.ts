// One camera controller for every stage (world stage design, section 3; step E, one view port): turn, tilt, zoom,
// slide, look around and fly, with one set of constants. Before it, the same drag (0.008 radians a pixel, wheel ×1.12,
// the same clamps and key steps) was copied into each 3D view, and System 3D kept a second, richer copy of its own.
// The camera record is the free camera's (ui-contract free-camera.ts): an orbit round a point on the frame's plane, or
// an eye held still with the head turned (Look around, Fly), a field of view and a roll. Pure and DOM-free so it is
// tested in node; `bindCam` attaches it to an element. Presentation only: a camera, never anything piloted, and
// nothing here reaches the kernel.
import { HEAD_PITCH_MAX, headOf, lookOfHead, orbitOfEye, rollFor, upOfRoll } from "../../../ui-contract/src/index.ts";
import type { Vec3 } from "../frames.ts";

/** Radians the camera turns for a pixel dragged. */
export const TURN_PER_PX = 0.008;
/** The wheel's zoom step, a factor per notch. */
export const WHEEL_STEP = 1.12;
/** A mouse notch in pixels of wheel delta (Chrome and Edge on Windows send 100 a notch, Firefox 3 lines). */
export const WHEEL_NOTCH_PX = 100;
/** One wheel event never moves more than this many notches (a flung trackpad or a page-mode wheel). */
export const WHEEL_MAX_NOTCHES = 3;

/**
 * How many notches one wheel event is worth, signed (down, positive, is farther). A mouse notch is one; a trackpad
 * or a pinch sends many small events, each a share of a notch, so the zoom follows the fingers instead of jumping a
 * whole notch on every event (13 Dec 2026: a 1.2-notch move sent as 171 small events zoomed the lens 1.12^171).
 * Chrome on macOS sends a mouse notch as a multiple of 4.000244140625 pixels; that is counted as one notch, as
 * Mapbox GL tells a mouse from a trackpad.
 */
export function wheelNotches(e: Pick<WheelEvent, "deltaY" | "deltaMode">): number {
  const d = e.deltaY;
  if (!d || !Number.isFinite(d)) return 0;
  let n: number;
  if (e.deltaMode === 1) n = d / 3;
  else if (e.deltaMode === 2) n = d;
  else if (d % 4.000244140625 === 0) n = Math.sign(d);
  else n = d / WHEEL_NOTCH_PX;
  return clamp(n, -WHEEL_MAX_NOTCHES, WHEEL_MAX_NOTCHES);
}
/** Arrow keys: a turn, a tilt (radians) and a zoom step (a factor) per press. */
export const KEY_TURN = 0.12;
export const KEY_TILT = 0.1;
export const KEY_ZOOM = 1.25;
/** Looking around, an arrow turns the head this share of the field of view. */
export const KEY_LOOK_SHARE = 0.1;
/** A drag counts as one (not a press) past this many pixels, summed across both axes. */
export const DRAG_SLOP_PX = 3;
/** Walking (Land): a pixel of drag turns the head this far, radians, the head following the hand. */
export const WALK_TURN_PER_PX = 0.004;
/** The keys a walker holds: arrows and W A S D walk and turn, Shift hurries. */
export const WALK_KEYS: readonly string[] = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d", "Shift"];
/** Fly's keys (free camera design 4.2; the space-sim layout, 10 Dec 2026): forward, right and up in the camera's own
 * frame, its roll included. W and S forward and back, A and D sideways, R and F up and down the picture. */
export const FLY_KEYS: Readonly<Record<string, readonly [number, number, number]>> = { w: [1, 0, 0], s: [-1, 0, 0], d: [0, 1, 0], a: [0, -1, 0], r: [0, 0, 1], f: [0, 0, -1] };
/** Fly's roll keys: Q rolls left (the picture turns clockwise), E rolls right; radians a second. */
export const FLY_ROLL_KEYS: Readonly<Record<string, number>> = { q: 1, e: -1 };
export const FLY_ROLL_PER_S = 1.2;
/** Fly's wheel: a notch moves the eye this many seconds of flight at the speed where it is, forward or back. */
export const FLY_WHEEL_S = 0.25;
/** The frame's pole, the up an orbit and a look around turn about away from any world. */
export const POLE: Vec3 = [0, 0, 1];

/** The head's turn: yaw about the frame's pole, pitch above its plane (free-camera.ts `headOf`). */
export interface Head {
  yaw: number;
  pitch: number;
}

/**
 * A camera: circling a centre (its turn and tilt in radians, distance in display units, slide across the plane), or,
 * while `held`, standing at an eye with the head turned (Look around; Fly moves the eye). `fov` and `roll` are the
 * field of view across the height and the turn about the line of sight (radians); absent, the view's own.
 */
export interface OrbitCam {
  yaw: number;
  pitch: number;
  dist: number;
  /** Slide along the plane (display units), the centre the camera circles moved by this much; and how far that centre is
   * above the plane, for a body drawn off it (absent: on it). */
  pan: [number, number, number?];
  /** Look around and Fly: the eye held here and the head turned this way. Absent or null: it orbits. */
  held?: { eye: Vec3; head: Head } | null;
  fov?: number;
  roll?: number;
}

export interface CamLimits {
  /** Highest tilt either way, radians (1.5 in most views; the system view 1.45, so the pole never flips the picture). */
  pitch: number;
  /** Nearest and farthest distance. */
  near: number;
  far: number;
  /** Narrowest and widest field of view, radians (the Zoom's range); absent, the wheel never changes the field. */
  fov?: [number, number];
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** `v` turned by `a` radians about the unit axis `k` (right-handed). */
function rot(v: Vec3, k: Vec3, a: number): Vec3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const kv = cross(k, v);
  const d = dot(k, v) * (1 - c);
  return [v[0] * c + kv[0] * s + k[0] * d, v[1] * c + kv[1] * s + k[1] * d, v[2] * c + kv[2] * s + k[2] * d];
}
/** The roll as kept: left out when there is none and there was none, so an untouched camera reads the same. */
const withRoll = (o: OrbitCam, roll: number): OrbitCam => (o.roll === undefined && Math.abs(roll) < 1e-12 ? o : { ...o, roll });

/** The camera's own axes: where it looks (`f`), the picture's up (`u`, roll included) and right (`r`). */
export function camAxes(o: OrbitCam): { f: Vec3; u: Vec3; r: Vec3 } {
  const f = orbitCamSight(o);
  const u = unit(upOfRoll(f, o.roll ?? 0));
  return { f, u, r: unit(cross(f, u)) };
}

/**
 * Turn and tilt by a drag of `dx`, `dy` pixels from where the drag began (`from`). Where the limits allow a tilt of a
 * right angle or more, the orbit goes on over the poles with no stop (Alex, 10 Dec 2026: "I always approach on the same
 * plane"): a turntable whose tilt carries on over the top, the picture never flipping (the roll takes the half turn)
 * and a drag sideways still turning the way the hand goes when the camera is upside down. Otherwise the tilt stops at
 * the limit, as the views without a roll need.
 */
export function turnCam(from: OrbitCam, dx: number, dy: number, lim: Pick<CamLimits, "pitch">): OrbitCam {
  if (lim.pitch < Math.PI / 2) {
    // A picture leaning over turns the way the hand goes across it all the same.
    const [c, s] = from.roll ? [Math.cos(from.roll), Math.sin(from.roll)] : [1, 0];
    return { ...from, yaw: from.yaw - (dx * c + dy * s) * TURN_PER_PX, pitch: clamp(from.pitch + (dy * c - dx * s) * TURN_PER_PX, -lim.pitch, lim.pitch) };
  }
  const n0: Vec3 = [Math.cos(from.pitch) * Math.cos(from.yaw), Math.cos(from.pitch) * Math.sin(from.yaw), Math.sin(from.pitch)];
  let f: Vec3 = [-n0[0], -n0[1], -n0[2]];
  let u = unit(upOfRoll(f, from.roll ?? 0));
  // Sideways: about the pole the picture's up leans toward (upside down, the other end), so the hand's way holds.
  const v: Vec3 = u[2] < 0 ? [0, 0, -1] : POLE;
  const yawBy = -dx * TURN_PER_PX;
  f = rot(f, v, yawBy);
  u = rot(u, v, yawBy);
  // Up and down: about the picture's right, so the eye goes over the top and carries on.
  const r = unit(cross(f, u));
  const tilt = -dy * TURN_PER_PX;
  f = unit(rot(f, r, tilt));
  u = unit(rot(u, r, tilt));
  const n: Vec3 = [-f[0], -f[1], -f[2]];
  const flat = Math.hypot(n[0], n[1]);
  const yaw = flat > 1e-12 ? Math.atan2(n[1], n[0]) : from.yaw + yawBy;
  return withRoll({ ...from, yaw, pitch: Math.asin(clamp(n[2], -1, 1)) }, rollFor(f, u));
}

/** Slide across the plane by a drag of `dx`, `dy` pixels, at the scale the view's height shows (`dist / height_px`). */
export function slideCam(from: OrbitCam, dx: number, dy: number, height_px: number): OrbitCam {
  const k = from.dist / Math.max(1, height_px);
  const c = Math.cos(from.yaw);
  const s = Math.sin(from.yaw);
  return { ...from, pan: [from.pan[0] + (dx * s + dy * c) * k, from.pan[1] + (-dx * c + dy * s) * k, from.pan[2] ?? 0] };
}

/** Slide across the screen (a model's camera, whose `pan` is in framed radii across the picture, scaled by the zoom
 * where it is drawn): the picture follows the hand, a framed radius for half the view's height. */
export function screenSlideCam(from: OrbitCam, dx: number, dy: number, height_px: number): OrbitCam {
  const k = 2 / Math.max(1, height_px);
  return { ...from, pan: [from.pan[0] - dx * k, from.pan[1] + dy * k] };
}

/** Slide a page seen from straight above, north up: it follows the hand, a pixel for a pixel. */
export function pageSlideCam(from: OrbitCam, dx: number, dy: number, fovY: number, height_px: number): OrbitCam {
  const k = (2 * from.dist * Math.tan(fovY / 2)) / Math.max(1, height_px);
  return { ...from, pan: [from.pan[0] - dx * k, from.pan[1] + dy * k] };
}

/** Look around: the picture follows the hand, a pixel of drag a pixel of view (the field across the height). */
export function lookCam(from: OrbitCam, dx: number, dy: number, fovY: number, height_px: number, vert: Vec3 = POLE): OrbitCam {
  const k = fovY / Math.max(1, height_px);
  return turnHead(from, dx * k, dy * k, vert);
}

/**
 * Turn a held head by these angles, as a tripod head turns (Look around): round the vertical `vert` (the frame's pole,
 * or near a world its local vertical, so its horizon stays level as the head swings) and up toward it, never over it.
 * Whatever lean the picture had against that vertical is kept. With the pole as the vertical this is the head's own
 * yaw and pitch exactly. An orbiting camera is held where it stands first.
 */
export function turnHead(from: OrbitCam, dyaw: number, dpitch: number, vert: Vec3 = POLE): OrbitCam {
  const o = from.held ? from : holdCam(from);
  const h = o.held!.head;
  const V = unit(vert);
  if (V[0] === 0 && V[1] === 0 && V[2] > 0) return { ...o, held: { eye: o.held!.eye, head: { yaw: h.yaw + dyaw, pitch: clamp(h.pitch + dpitch, -HEAD_PITCH_MAX, HEAD_PITCH_MAX) } } };
  const f0 = lookOfHead(h);
  const lean = (o.roll ?? 0) - rollFor(f0, V);
  const f1 = rot(f0, V, dyaw);
  const up = dot(f1, V);
  let across: Vec3 = [f1[0] - V[0] * up, f1[1] - V[1] * up, f1[2] - V[2] * up];
  // Straight along the vertical: the picture's up says which way is ahead.
  if (Math.hypot(...across) < 1e-9) across = upOfRoll(f0, o.roll ?? 0).map((x) => -x * Math.sign(up || 1)) as Vec3;
  const a = unit(across);
  const e = clamp(Math.asin(clamp(up, -1, 1)) + dpitch, -HEAD_PITCH_MAX, HEAD_PITCH_MAX);
  const f: Vec3 = [a[0] * Math.cos(e) + V[0] * Math.sin(e), a[1] * Math.cos(e) + V[1] * Math.sin(e), a[2] * Math.cos(e) + V[2] * Math.sin(e)];
  return withRoll({ ...o, held: { eye: o.held!.eye, head: headOf(f) } }, rollFor(f, V) + lean);
}

/**
 * Fly's steering (Alex, 10 Dec 2026: "roll, pitch... more like a flight control"): the camera turned in its own frame,
 * as a craft turns, with no pole to stop at. `dyaw` turns left (positive) about the picture's up, `dpitch` looks up
 * about its right, `droll` turns the picture clockwise about the line of sight. It loops and rolls freely; the record
 * keeps the head and the roll. An orbiting camera is held where it stands first.
 */
export function steerCam(from: OrbitCam, dyaw: number, dpitch: number, droll: number): OrbitCam {
  const o = holdCam(from);
  let { f, u } = camAxes(o);
  if (dyaw) f = unit(rot(f, u, dyaw));
  if (dpitch) {
    const r = unit(cross(f, u));
    f = unit(rot(f, r, dpitch));
    u = unit(rot(u, r, dpitch));
  }
  if (droll) u = unit(rot(u, f, -droll));
  // Keep the up square to the sight after the turns.
  u = unit(cross(unit(cross(f, u)), f));
  return withRoll({ ...o, held: { eye: o.held!.eye, head: headOf(f) } }, rollFor(f, u));
}

/** Fly's drag: the head follows the hand (drag right looks right, as in a flight or space sim), a pixel of drag a
 * pixel of view. */
export function steerByDrag(from: OrbitCam, dx: number, dy: number, fovY: number, height_px: number): OrbitCam {
  const k = fovY / Math.max(1, height_px);
  return steerCam(from, -dx * k, -dy * k, 0);
}

/** Fly's pan (the right button, or two fingers): the eye slides across the picture, the scene following the hand;
 * `per_px` display units a pixel. */
export function panFly(from: OrbitCam, dx: number, dy: number, per_px: number, keep?: (eye: Vec3) => Vec3): OrbitCam {
  const o = holdCam(from);
  const { u, r } = camAxes(o);
  const e = o.held!.eye;
  const next: Vec3 = [e[0] + (-r[0] * dx + u[0] * dy) * per_px, e[1] + (-r[1] * dx + u[1] * dy) * per_px, e[2] + (-r[2] * dx + u[2] * dy) * per_px];
  return { ...o, held: { eye: keep ? keep(next) : next, head: o.held!.head } };
}

/** Closer (factor under 1) or farther, kept within the limits. */
export function zoomCam(o: OrbitCam, factor: number, lim: Pick<CamLimits, "near" | "far">): OrbitCam {
  return { ...o, dist: clamp(o.dist * factor, lim.near, lim.far) };
}

/** A narrower (factor under 1) or wider field, kept within the Zoom's range. */
export function fovCam(o: OrbitCam, factor: number, fovY: number, range: [number, number]): OrbitCam {
  return { ...o, fov: clamp((o.fov ?? fovY) * factor, range[0], range[1]) };
}

/** A wheel event (pixels of delta, `wheelNotches`): down (positive delta) goes farther. */
export function wheelCam(o: OrbitCam, deltaY: number, lim: Pick<CamLimits, "near" | "far">): OrbitCam {
  return zoomCam(o, WHEEL_STEP ** wheelNotches({ deltaY, deltaMode: 0 }), lim);
}

/** What a key does to the camera; null for a key the controller does not take (the view may). Looking around, the
 * arrows turn the head by a tenth of the field (`fovY`); +/- are the zoom (`zoomOf`). */
export function keyCam(o: OrbitCam, key: string, lim: CamLimits, fovY = 0.8, vert: Vec3 = POLE, flying = false): OrbitCam | null {
  if (o.held) {
    const t = (o.fov ?? fovY) * KEY_LOOK_SHARE;
    // Flying, the arrows steer in the camera's own frame; looking around, they turn the tripod head.
    const turn = flying ? (a: number, b: number) => steerCam(o, a, b, 0) : (a: number, b: number) => turnHead(o, a, b, vert);
    if (key === "ArrowLeft") return turn(t, 0);
    if (key === "ArrowRight") return turn(-t, 0);
    if (key === "ArrowUp") return turn(0, t);
    if (key === "ArrowDown") return turn(0, -t);
  } else {
    // The same as a drag of KEY_TURN or KEY_TILT worth of pixels, so the keys go over the poles where a drag does.
    if (key === "ArrowLeft") return turnCam(o, KEY_TURN / TURN_PER_PX, 0, lim);
    if (key === "ArrowRight") return turnCam(o, -KEY_TURN / TURN_PER_PX, 0, lim);
    if (key === "ArrowUp") return turnCam(o, 0, KEY_TILT / TURN_PER_PX, lim);
    if (key === "ArrowDown") return turnCam(o, 0, -KEY_TILT / TURN_PER_PX, lim);
  }
  if (key === "+" || key === "=") return zoomOf(o, 1 / KEY_ZOOM, lim, fovY);
  if (key === "-") return zoomOf(o, KEY_ZOOM, lim, fovY);
  return null;
}

/** The zoom a wheel notch or +/- makes: the distance while orbiting; looking around the eye stays put, so the field
 * (design 4.2), where the view has a Zoom range. */
export function zoomOf(o: OrbitCam, factor: number, lim: CamLimits, fovY = 0.8): OrbitCam {
  if (o.held) return lim.fov ? fovCam(o, factor, fovY, lim.fov) : o;
  return zoomCam(o, factor, lim);
}

/** Where the orbiting eye stands round the (slid) centre, z up: x toward yaw 0 on the plane. */
function orbitEye(o: Pick<OrbitCam, "yaw" | "pitch" | "dist" | "pan">): Vec3 {
  return [o.pan[0] + o.dist * Math.cos(o.pitch) * Math.cos(o.yaw), o.pan[1] + o.dist * Math.cos(o.pitch) * Math.sin(o.yaw), (o.pan[2] ?? 0) + o.dist * Math.sin(o.pitch)];
}

/** Where the eye is: held, or round the slid centre. */
export function orbitCamEye(o: Pick<OrbitCam, "yaw" | "pitch" | "dist" | "pan" | "held">): Vec3 {
  return o.held ? [...o.held.eye] : orbitEye(o);
}

/** The unit direction the camera looks along. */
export function orbitCamSight(o: OrbitCam): Vec3 {
  if (o.held) return lookOfHead(o.held.head);
  const e = orbitEye(o);
  return unit([o.pan[0] - e[0], o.pan[1] - e[1], (o.pan[2] ?? 0) - e[2]]);
}

/** The point the camera looks at: the slid centre, or `dist` ahead of the held head. */
export function orbitCamLook(o: OrbitCam): Vec3 {
  if (!o.held) return [o.pan[0], o.pan[1], o.pan[2] ?? 0];
  const d = lookOfHead(o.held.head);
  const k = Math.max(1e-9, o.dist);
  return [o.held.eye[0] + d[0] * k, o.held.eye[1] + d[1] * k, o.held.eye[2] + d[2] * k];
}

/** Look around from where the camera stands now: the eye held, the head along the line of sight. */
export function holdCam(o: OrbitCam): OrbitCam {
  if (o.held) return o;
  return { ...o, held: { eye: orbitEye(o), head: headOf(orbitCamSight(o)) } };
}

/** Back to orbiting: round the point the held eye looks at on the plane, or (looking level or away) round the
 * centre from where the eye is, within the limits. */
export function releaseCam(o: OrbitCam, lim: CamLimits): OrbitCam {
  if (!o.held) return o;
  const eye = o.held.eye;
  const slide = orbitOfEye(eye, lookOfHead(o.held.head));
  const { held: _held, ...rest } = o;
  if (slide && Math.abs(slide.pitch) <= lim.pitch) return { ...rest, yaw: slide.yaw, pitch: slide.pitch, dist: slide.dist, pan: slide.pan };
  const r = Math.hypot(eye[0], eye[1], eye[2]) || o.dist;
  return { ...rest, yaw: Math.atan2(eye[1], eye[0]), pitch: clamp(Math.asin(clamp(eye[2] / r, -1, 1)), -lim.pitch, lim.pitch), dist: clamp(r, lim.near, lim.far), pan: [0, 0] };
}

/** Fly (design 4.2): the held eye moved by `move` (forward, right, up in the head's frame, any length) times `step`
 * display units; `keep` puts it back outside anything it must not enter. An orbiting camera is held first. */
export function flyCam(from: OrbitCam, move: readonly [number, number, number], step: number, keep?: (eye: Vec3) => Vec3): OrbitCam {
  const o = holdCam(from);
  const m = Math.hypot(move[0], move[1], move[2]);
  if (!(m > 0) || !(step > 0)) return o;
  // Forward, right and up are the picture's own (its roll included), as a craft moves.
  const { f, u, r } = camAxes(o);
  const k = step / Math.max(1, m);
  const e = o.held!.eye;
  const at = (i: 0 | 1 | 2) => e[i] + (f[i] * move[0] + r[i] * move[1] + u[i] * move[2]) * k;
  const next: Vec3 = [at(0), at(1), at(2)];
  return { ...o, held: { eye: keep ? keep(next) : next, head: o.held!.head } };
}

/** Between two cameras, `u` from 0 to 1: the turn the short way round, distance and field in proportion (so a rush
 * feels even from far out to close in), slide, eye and roll straight across. A held camera and an orbiting one meet
 * as held. For the port's travel. */
export function betweenCams(a: OrbitCam, b: OrbitCam, u: number): OrbitCam {
  const t = clamp(u, 0, 1);
  if (t >= 1) return b;
  const lerp = (x: number, y: number) => x + (y - x) * t;
  const ratio = (x: number, y: number) => (x > 0 && y > 0 ? x * (y / x) ** t : lerp(x, y));
  const turn = (x: number, y: number) => x + (((((y - x) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * t;
  const out: OrbitCam = {
    yaw: turn(a.yaw, b.yaw),
    pitch: lerp(a.pitch, b.pitch),
    dist: ratio(a.dist, b.dist),
    pan: [lerp(a.pan[0], b.pan[0]), lerp(a.pan[1], b.pan[1]), lerp(a.pan[2] ?? 0, b.pan[2] ?? 0)],
  };
  if (a.fov !== undefined || b.fov !== undefined) out.fov = ratio(a.fov ?? b.fov!, b.fov ?? a.fov!);
  if (a.roll !== undefined || b.roll !== undefined) out.roll = lerp(a.roll ?? 0, b.roll ?? 0);
  if (a.held || b.held) {
    const ha = (a.held ? a : holdCam(a)).held!;
    const hb = (b.held ? b : holdCam(b)).held!;
    out.held = { eye: [lerp(ha.eye[0], hb.eye[0]), lerp(ha.eye[1], hb.eye[1]), lerp(ha.eye[2], hb.eye[2])], head: { yaw: turn(ha.head.yaw, hb.head.yaw), pitch: lerp(ha.head.pitch, hb.head.pitch) } };
  }
  return out;
}

export interface CamInput {
  get(): OrbitCam;
  /** The camera the hand made (drag, wheel, keys, Fly). */
  set(o: OrbitCam): void;
  limits(): CamLimits;
  /** The view's height in CSS pixels (slide and look-around scale with it) and its field of view now. */
  height(): number;
  fovY(): number;
  /** Touch turns only when this says so (a fixed "Seen from" lets one finger scroll the page instead). */
  touchTurns?(): boolean;
  /** The hand turned the camera past the slop: a fixed framing becomes Free. */
  onturned?(): void;
  /** A press that did not move (under the slop): where it fell, in client pixels. */
  onpress?(e: PointerEvent): void;
  /** Elements a drag never starts on (buttons, notes, menus over the picture). */
  ignore?: string;
  /** False: the wheel is the page's (a view with no zoom, so it never traps a scroll). */
  wheel?: boolean;
  /** How a slide moves the camera: across the frame's plane (an orbit view), or across the screen (a model). */
  slide?: "plane" | "screen";
  /** A page seen from straight above: any drag slides it, none turns it. */
  flat?(): boolean;
  /** Elements over the picture that scroll themselves: the wheel passes them by (it still zooms over a pin). */
  scrolls?: string;
  /** The hand may move the camera now (false while a journey or the port carries it): drag, wheel and keys pass by. */
  enabled?(): boolean;
  /**
   * The view's own zoom for a wheel notch or +/- (a close-up that slows near the ground, a zoom past the limits that
   * enters or leaves a world, a hand-over to the ground): the camera to take, null to take the controller's, or
   * undefined when the view handled it itself.
   */
  zoom?(o: OrbitCam, factor: number): OrbitCam | null | undefined;
  /** Fly (design 4.2): keys move the held eye while this says so; speed in display units a second, and where an eye
   * may not go (inside a world) put back outside. */
  fly?: { on(): boolean; speed(o: OrbitCam, fast: boolean): number; keep?(eye: Vec3): Vec3 };
  /** Look around's vertical from an eye (a unit vector): near a world its local vertical, so its horizon stays level as
   * the head turns; absent, the frame's pole. */
  vertical?(eye: Vec3): Vec3;
  /**
   * Walk (Land, a person on the ground): while this says so, a drag turns the held head the way a walker's does, the
   * head following the hand (drag right looks right, drag down looks down), `turnPerPx` radians a pixel; and the walk
   * keys are held here for the view, which steps the walker over its own ground each frame (`held()`). `onkeys` hears
   * each change, so the view can draw. `now` is the clock the presses are timed by, ms (the page's own if absent).
   */
  walk?: { on(): boolean; turnPerPx?: number; onkeys?(held: ReadonlySet<string>): void; now?(): number };
}

/** The controller on an element: detach it, the stick (phones, anyone without keys) for Fly, and a key as if pressed. */
export interface CamControl {
  detach(): void;
  /** The stick's push, -1 to 1 across (right) and down (back); null when let go. */
  stick(v: [number, number] | null): void;
  /** A key handled as if pressed on the element (arrows with nothing focused); true when taken. */
  key(e: KeyboardEvent): boolean;
  /** Walk: the walk keys held now (keyboard and the on-screen pad). */
  held(): ReadonlySet<string>;
  /**
   * Walk: how long each walk key was down since this was last asked, seconds, a key pressed and let go between two
   * frames among them. The view walks by this, so a slow picture walks as far as a quick one.
   */
  walked(): ReadonlyMap<string, number>;
  /** Walk: an on-screen button pressed or let go, as its key. */
  press(key: string, on: boolean): void;
}

/**
 * Attach the controller to an element: drag turns (Shift or two fingers slide; held, the head turns), wheel zooms,
 * arrows and +/- step, and while Fly is on W A S D R F move, Q E roll, the right button pans and the wheel moves. The element should be focusable for the keys.
 */
export function bindCam(el: HTMLElement, io: CamInput): CamControl {
  let from: { x: number; y: number; o: OrbitCam; slide: boolean; moved: boolean; right?: boolean } | null = null;
  const touches = new Map<number, { x: number; y: number }>();
  // A right-button drag (Fly's pan) is not a press for the menu: the menu it would open is held back once.
  let eatMenu = false;
  const vert = (o: OrbitCam) => io.vertical?.(orbitCamEye(o)) ?? POLE;
  const zoom = (o: OrbitCam, factor: number) => {
    // Flying, the wheel and a pinch move the eye forward and back (a space sim's wheel); the Zoom stays on + and −.
    if (flying() && factor !== 1) {
      const s = io.fly!.speed(o, false) * FLY_WHEEL_S * (Math.abs(Math.log(factor)) / Math.log(WHEEL_STEP));
      io.set(flyCam(o, [factor < 1 ? 1 : -1, 0, 0], s, io.fly!.keep));
      io.onturned?.();
      return;
    }
    if (io.zoom) {
      const own = io.zoom(o, factor);
      if (own === undefined) return;
      if (own) return io.set(own);
    }
    io.set(zoomOf(o, factor, io.limits(), io.fovY()));
  };
  // Fly's loop: the keys held and the stick, moving the eye each frame while either is in use.
  const held = new Set<string>();
  let fast = false;
  let push: [number, number] | null = null;
  let raf = 0;
  let last = 0;
  const flying = () => !!io.fly?.on() && !!io.get().held;
  // Walk: the keys the walker holds (the view reads them each frame).
  const walkHeld = new Set<string>();
  // Since when each has counted, and what is counted and not yet asked for.
  const walkSince = new Map<string, number>();
  let walkSpent = new Map<string, number>();
  const walkNow = () => io.walk?.now?.() ?? performance.now();
  const countKey = (k: string, now: number) => {
    walkSpent.set(k, (walkSpent.get(k) ?? 0) + Math.max(0, now - (walkSince.get(k) ?? now)) / 1000);
    walkSince.set(k, now);
  };
  const walking = () => !!io.walk?.on();
  const walkKey = (k: string, on: boolean) => {
    if (!WALK_KEYS.includes(k)) return false;
    if (on === walkHeld.has(k)) return true;
    if (on) (walkHeld.add(k), walkSince.set(k, walkNow()));
    else (countKey(k, walkNow()), walkHeld.delete(k), walkSince.delete(k));
    io.walk?.onkeys?.(walkHeld);
    return true;
  };
  const stopFly = () => {
    held.clear();
    push = null;
    if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  };
  const flyStep = (now: number) => {
    raf = 0;
    if (!flying()) return stopFly();
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    const m: [number, number, number] = [0, 0, 0];
    let spin = 0;
    for (const k of held) {
      if (FLY_KEYS[k]) for (let i = 0; i < 3; i++) m[i] = m[i]! + FLY_KEYS[k]![i]!;
      spin += FLY_ROLL_KEYS[k] ?? 0;
    }
    if (push) ((m[0] -= push[1]), (m[1] += push[0]));
    if ((Math.hypot(...m) > 0 || spin) && dt > 0) {
      let o = io.get();
      if (spin) o = steerCam(o, 0, 0, spin * FLY_ROLL_PER_S * dt);
      if (Math.hypot(...m) > 0) o = flyCam(o, m, io.fly!.speed(o, fast) * dt, io.fly!.keep);
      io.set(o);
      io.onturned?.();
    }
    if (held.size || push) raf = requestAnimationFrame(flyStep);
    else last = 0;
  };
  const kickFly = () => {
    if (!raf && typeof requestAnimationFrame === "function") ((last = 0), (raf = requestAnimationFrame(flyStep)));
  };
  const off = () => !!io.enabled && !io.enabled();
  const down = (e: PointerEvent) => {
    if (off()) return;
    // The right button drags only in Fly, where it pans (a press with it still opens the menu).
    if (e.button === 2 && !flying()) return;
    if (io.ignore && (e.target as HTMLElement | null)?.closest?.(io.ignore)) return;
    if (e.pointerType === "touch") {
      if (io.touchTurns && !io.touchTurns()) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    // Shift, two fingers or the middle button slide.
    from = { x: e.clientX, y: e.clientY, o: io.get(), slide: !!io.flat?.() || e.shiftKey || e.button === 1 || touches.size >= 2, moved: false, right: e.button === 2 };
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // A synthetic event has no live pointer; the drag works without capture.
    }
  };
  const span = () => {
    const p = [...touches.values()];
    return p.length === 2 ? Math.hypot(p[0]!.x - p[1]!.x, p[0]!.y - p[1]!.y) : 0;
  };
  // Two fingers turning about each other roll the camera in Fly (the angle between them, screen-clockwise positive).
  const angle = () => {
    const p = [...touches.values()];
    return p.length === 2 ? Math.atan2(p[1]!.y - p[0]!.y, p[1]!.x - p[0]!.x) : null;
  };
  const move = (e: PointerEvent) => {
    // Two fingers apart or together zoom (and slide, below, as they move together).
    if (e.pointerType === "touch" && touches.has(e.pointerId)) {
      const before = span();
      const a0 = angle();
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const after = span();
      const a1 = angle();
      if (flying() && a0 !== null && a1 !== null) {
        const d = ((((a1 - a0) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
        if (Math.abs(d) > 1e-4) {
          io.set(steerCam(io.get(), 0, 0, d));
          if (from) from = { ...from, o: { ...from.o, roll: io.get().roll ?? 0, held: io.get().held ?? null } };
        }
      }
      if (from && before > 0 && after > 0 && before !== after) {
        const o = io.get();
        zoom(o, before / after);
        from = { ...from, o: { ...from.o, dist: io.get().dist, ...(io.get().fov !== undefined ? { fov: io.get().fov } : {}) } };
        if (e.pointerId !== [...touches.keys()][0]) return;
      }
    }
    if (!from) return;
    const dx = e.clientX - from.x;
    const dy = e.clientY - from.y;
    if (!from.moved && Math.abs(dx) + Math.abs(dy) > DRAG_SLOP_PX) {
      from.moved = true;
      io.onturned?.();
    }
    if (!from.moved) return;
    if (walking()) {
      const k = io.walk!.turnPerPx ?? WALK_TURN_PER_PX;
      return io.set(turnHead(from.o, -dx * k, -dy * k));
    }
    if (from.right) eatMenu = true;
    if (flying() && from.o.held) {
      // Fly: one button (or finger) steers, the head following the hand; the right button, Shift or two fingers pan.
      if (from.right || from.slide || touches.size >= 2) {
        const per = (io.fly!.speed(from.o, false) * 1) / Math.max(1, io.height());
        return io.set(panFly(from.o, dx, dy, per, io.fly!.keep));
      }
      return io.set(steerByDrag(from.o, dx, dy, io.fovY(), io.height()));
    }
    if (from.o.held) return io.set(lookCam(from.o, dx, dy, io.fovY(), io.height(), vert(from.o)));
    if (io.flat?.()) return io.set(pageSlideCam(from.o, dx, dy, io.fovY(), io.height()));
    if (from.slide || touches.size >= 2) return io.set((io.slide === "screen" ? screenSlideCam : slideCam)(from.o, dx, dy, io.height()));
    io.set(turnCam(from.o, dx, dy, io.limits()));
  };
  const up = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    const f = from;
    from = null;
    if (f && !f.moved && !f.right && e.type === "pointerup") io.onpress?.(e);
  };
  const wheel = (e: WheelEvent) => {
    // A notes panel over the picture scrolls itself.
    if (off() || io.wheel === false || (io.scrolls && (e.target as HTMLElement | null)?.closest?.(io.scrolls))) return;
    e.preventDefault();
    const n = wheelNotches(e);
    if (n) zoom(io.get(), WHEEL_STEP ** n);
  };
  const key = (e: KeyboardEvent): boolean => {
    if (off()) return false;
    // Typing in a box over the picture (the camera's typed distance) is typing, never a camera key.
    if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]")) return false;
    // Walk: the walk keys are held for the view; nothing else the keyboard does moves a walker.
    if (walking() && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (!walkKey(e.key.length === 1 ? e.key.toLowerCase() : e.key, true)) return false;
      if (e.key !== "Shift") e.preventDefault();
      return true;
    }
    const k = e.key.toLowerCase();
    // Fly: only while the picture has the keyboard, and kept from the page's own one-letter keys.
    if (flying() && (FLY_KEYS[k] || FLY_ROLL_KEYS[k]) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      held.add(k);
      fast = e.shiftKey;
      kickFly();
      e.preventDefault();
      e.stopPropagation();
      return true;
    }
    if (e.key === "+" || e.key === "=" || e.key === "-") {
      zoom(io.get(), e.key === "-" ? KEY_ZOOM : 1 / KEY_ZOOM);
      e.preventDefault();
      return true;
    }
    const next = keyCam(io.get(), e.key, io.limits(), io.fovY(), vert(io.get()), flying());
    if (!next) return false;
    if (e.key.startsWith("Arrow")) io.onturned?.();
    io.set(next);
    e.preventDefault();
    return true;
  };
  const keyUp = (e: KeyboardEvent) => {
    walkKey(e.key.length === 1 ? e.key.toLowerCase() : e.key, false);
    fast = e.shiftKey;
    if (held.delete(e.key.toLowerCase()) && flying()) e.stopPropagation();
  };
  const onKey = (e: KeyboardEvent) => void key(e);
  const menu = (e: MouseEvent) => {
    if (!eatMenu) return;
    eatMenu = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  // Keys let go elsewhere never arrive: losing the keyboard lets go of them all.
  const blur = () => {
    held.clear();
    fast = false;
    if (walkHeld.size) {
      for (const k of walkHeld) countKey(k, walkNow());
      (walkHeld.clear(), walkSince.clear(), io.walk?.onkeys?.(walkHeld));
    }
  };
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("wheel", wheel, { passive: false });
  el.addEventListener("keydown", onKey);
  el.addEventListener("keyup", keyUp);
  el.addEventListener("blur", blur);
  el.addEventListener("contextmenu", menu, true);
  return {
    detach() {
      stopFly();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("keydown", onKey);
      el.removeEventListener("keyup", keyUp);
      el.removeEventListener("blur", blur);
      el.removeEventListener("contextmenu", menu, true);
    },
    stick(v) {
      push = v;
      if (v) kickFly();
    },
    key,
    held: () => walkHeld,
    walked() {
      const now = walkNow();
      for (const k of walkHeld) countKey(k, now);
      const spent = walkSpent;
      walkSpent = new Map();
      return spent;
    },
    press: (k, on) => void walkKey(k, on),
  };
}
