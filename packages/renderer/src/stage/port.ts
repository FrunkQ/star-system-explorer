// The one camera record and an orbit camera (step E, one view port): a view's `OrbitCam` (display units, in the frame
// it draws, its centre at the origin) said as a pose (ui-contract pose.ts: metres about what the view is about) and
// back. One pair of sums for every orbiting view, so System 3D, the galaxy, the web and the ship plans read and write
// the same record, and a bookmark, postcard or journey made in one comes back the same in it. Pure: tested in node.
import { headOf, orbitOfEye, rollFor, sameDirection, upOfRoll } from "../../../ui-contract/src/index.ts";
import { KEEP_ALL, type Pose, type PoseExposure, type Vec3 } from "../../../ui-contract/src/index.ts";
import { orbitCamEye, orbitCamSight, type CamLimits, type OrbitCam } from "./control.ts";

const RAD = Math.PI / 180;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

export interface OrbitFrame {
  /** What the view's frame is about (the centred world, the galaxy, the web's scope): the pose's `about`. */
  about: string;
  /** Metres a display unit is, in this frame. */
  m_per_unit: number;
  /** The view's own field of view across the height, radians, where the camera does not carry one. */
  fovY: number;
  /** The exposure the view draws with now. */
  exposure?: PoseExposure;
  /** Whether the camera rides with the ground ("turning", a globe) or stands still while it turns ("still"). */
  frame?: Pose["frame"];
}

/** An orbit camera as a pose. Looking at the centre leaves `look` out (as every pose before FC2); a slide or a held
 * head says the direction; a level camera keeps the frame's pole up, a rolled one its own up. */
export function poseOfOrbit(c: OrbitCam, f: OrbitFrame): Pose | null {
  const eye = orbitCamEye(c);
  const r = Math.hypot(eye[0], eye[1], eye[2]);
  if (!(r > 0) || !(f.m_per_unit > 0)) return null;
  const dir = unit(eye);
  const sight = orbitCamSight(c);
  const towardCentre = sameDirection(sight, [-dir[0], -dir[1], -dir[2]]);
  const roll = c.roll ?? 0;
  // Up: the frame's pole for a level camera, unless the line of sight runs along it (then the roll's own up).
  const poleUp: Vec3 = [0, 0, 1];
  const up = Math.abs(roll) > 1e-9 || Math.abs(sight[2]) > 0.998 ? upOfRoll(sight, roll) : poleUp;
  return {
    about: f.about,
    eye_dir: dir,
    eye_m: r * f.m_per_unit,
    up,
    fov_deg: (c.fov ?? f.fovY) / RAD,
    exposure: f.exposure ?? { mode: "long", ev: 0 },
    keep: [...KEEP_ALL],
    ...(towardCentre ? {} : { look: { dir: sight } }),
    ...(f.frame ? { frame: f.frame } : {}),
  };
}

export interface OrbitAsk {
  /** Where an object the pose looks `at` is drawn in this frame (display units); null when it is not drawn here. */
  placeOf?(address: string): Vec3 | null;
  /** The view can slide its centre across the plane (System 3D); false: it always looks at its centre, so a pose looking
   * elsewhere is held (where `hold`), or refused. */
  slide?: boolean;
  /** The view can hold the eye and turn the head (Look around). */
  hold?: boolean;
  /** The view's field range (the Zoom); absent, the camera keeps the view's own field. */
  fov?: [number, number];
}

/**
 * The orbit camera for a pose in this frame, or why not. A pose looking at the centre is an orbit; one looking
 * elsewhere slides where the line of sight meets the plane (exactly, as FC2 did), else holds the eye and turns the
 * head. Distance is kept within the limits only for an orbit (a held eye stands where the pose says).
 */
export function orbitOfPose(p: Pose, f: OrbitFrame, lim: CamLimits, ask: OrbitAsk = {}): OrbitCam | string {
  if (p.about !== f.about) return `this view's camera is about ${f.about}, not ${p.about}`;
  if (!(f.m_per_unit > 0)) return "this view has no scale yet";
  const d = unit(p.eye_dir);
  const r = p.eye_m / f.m_per_unit;
  const eye: Vec3 = [d[0] * r, d[1] * r, d[2] * r];
  let sight: Vec3 | null = null;
  if (p.look && "dir" in p.look) sight = unit(p.look.dir);
  else if (p.look && "at" in p.look) {
    const at = ask.placeOf?.(p.look.at) ?? null;
    if (!at) return `${p.look.at} is not drawn in this view`;
    sight = unit([at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]]);
  }
  const fov = ask.fov && p.fov_deg > 0 ? clamp(p.fov_deg * RAD, ask.fov[0], ask.fov[1]) : undefined;
  const base = { ...(fov !== undefined ? { fov } : {}) };
  let c: OrbitCam;
  if (!sight || sameDirection(sight, [-d[0], -d[1], -d[2]])) {
    c = { ...base, yaw: Math.atan2(d[1], d[0]), pitch: clamp(Math.asin(clamp(d[2], -1, 1)), -lim.pitch, lim.pitch), dist: clamp(r, lim.near, lim.far), pan: [0, 0] };
  } else {
    const slide = ask.slide ? orbitOfEye(eye, sight) : null;
    if (slide && Math.abs(slide.pitch) <= lim.pitch) c = { ...base, yaw: slide.yaw, pitch: slide.pitch, dist: slide.dist, pan: slide.pan };
    else if (ask.hold) c = { ...base, yaw: Math.atan2(d[1], d[0]), pitch: clamp(Math.asin(clamp(d[2], -1, 1)), -lim.pitch, lim.pitch), dist: clamp(r, lim.near, lim.far), pan: [0, 0], held: { eye, head: headOf(sight) } };
    else return "this view always looks at its centre";
  }
  // The kept up back as a roll about the line of sight (0 for the pole up).
  const s = orbitCamSight(c);
  const roll = rollFor(s, unit(p.up));
  if (Math.abs(roll) > 1e-6) c.roll = roll;
  return c;
}
