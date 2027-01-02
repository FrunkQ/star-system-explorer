// Getting off a world (LP1): a climb planned by the kernel (`plan_ascent`) from a rocket's own numbers and the world's
// own ground, gravity, spin and air. The pictures (renderer takeoff-film.ts) only play what it answers.
import type { FloatRest, Hull } from "./floating.ts";
import type { DescentHazard, LandingSite } from "./landing.ts";

export interface RocketEngines {
  count: number;
  /** As quoted in one atmosphere, and with no air round it. */
  thrust_n?: number;
  isp_s?: number;
  vacuum_thrust_n?: number;
  vacuum_isp_s?: number;
  exit_width_m: number;
  stop_s?: number;
  ease?: { after_s: number; share: number; vacuum_isp_s: number };
}
export interface RocketShed {
  name: string;
  mass_kg: number;
  /** Seconds after its stage lights; missing: once the air no longer heats what it covers. */
  after_s?: number;
}
export interface RocketBurn {
  name: string;
  dry_kg: number;
  propellant_kg: number;
  /** Of that, kept back on the way up by a stage that flies home. */
  keep_kg?: number;
  engines: RocketEngines[];
  /** It burns beside the next and is dropped alone (a strap-on). */
  beside?: boolean;
  length_m: number;
  width_m: number;
  sheds?: RocketShed[];
  gap_s?: number;
}
/** A rocket as the kernel flies it: its stages in the order they burn. */
export interface FlownRocket {
  name: string;
  stages: RocketBurn[];
  payload_kg: number;
  length_m: number;
  width_m: number;
  tapers?: { from_m: number; to_m: number; length_m: number }[];
  g_limit?: number;
}

/** How a stage was moving as it was let go: where its own flight starts. Speeds are over the ground, forward along the
 * climb's heading and up. */
export interface LetGo {
  altitude_m: number;
  downrange_km: number;
  level_m_s: number;
  vertical_m_s: number;
  /** Where its nose points above level. */
  pitch_deg: number;
  /** All that fell away, and how much of that is propellant. */
  mass_kg: number;
  propellant_kg: number;
}

/** One moment of the climb. Seconds from its letting go of the pad, negative while it is held. */
export interface AscentSample {
  t_s: number;
  altitude_m: number;
  speed_m_s: number;
  vertical_m_s: number;
  downrange_km: number;
  orbit_speed_m_s: number;
  accel_g: number;
  pitch_deg: number;
  mass_kg: number;
  q_pa: number;
  mach: number;
  air_pa: number;
  stage: number;
  engines: number;
  thrust: number;
  jet_m: number;
  jet_deg: number;
  phase: string;
}
export interface AscentEvent {
  t_s: number;
  /** ignition, release, clear, mach-1, max-q, engine-out, steer, staging, lit, shed, drift, orbit, dry, holds, crash. */
  kind: string;
  text: string;
}
export interface AscentPlan {
  body: string;
  label: string;
  rocket: FlownRocket;
  mass_kg: number;
  site: LandingSite;
  air_at_pad: { density_kg_m3: number; pressure_pa: number; sound_m_s: number };
  gravity_m_s2: number;
  radius_m: number;
  spin_m_s: number;
  heading_deg: number;
  hazards: DescentHazard[];
  /** orbit, short-of-orbit, stays-on-the-pad, or stays-afloat. */
  verdict: string;
  /** It leaves the liquid here: how it stands in it with its engines' mouths so far under, and what hung under it to stand it so. */
  afloat?: { liquid: { name: string; density_kg_m3: number; depth_m?: number }; rest: FloatRest; mouth_m: number; ballast_kg: number; ballasted: Hull };
  ascent: {
    outcome: { result: string; duration_s: number; thrust_to_weight: number; max_q_pa: number; max_q_s: number; peak_g: number; lowest_m: number; highest_m: number; orbit_speed_m_s: number; propellant_left_kg: number; mass_in_orbit_kg: number; downrange_km: number; why: string[]; [k: string]: unknown };
    events: AscentEvent[];
    telemetry: AscentSample[];
    dropped: { stage: number; name: string; t_s: number; let_go: LetGo; track: [number, number, number][]; impact?: [number, number, number] }[];
  };
}
export interface AscentAsk {
  /** A what-if to read the world on (ED17); left out, the campaign. */
  branch?: string;
  system: string;
  body: string;
  rocket: FlownRocket;
  lat_deg: number;
  lon_deg: number;
  heading_deg?: number;
  orbit_m?: number;
  pad_height_m?: number;
  /** From the liquid here, floating on its own hull. */
  afloat?: boolean;
}

/** It never left where it stood, on a pad or afloat. */
export const stayed = (p: AscentPlan): boolean => p.verdict === "stays-on-the-pad" || p.verdict === "stays-afloat";

/** A stage's way back to its pad (`plan_hop`), kept small: what every seat needs to draw the same one. Seconds are from the
 * rocket's letting go of the pad, but for the path's own, which are from the stage's. */
export interface StageHome {
  stage: number;
  /** When the climb let it go. */
  from_s: number;
  /** From under where it was let go to the pad, metres. */
  far_m: number;
  /** [s, m over where it is held, km gone, m/s, m/s up, nose over level toward the pad in degrees, engines lit, their thrust's share]. */
  path: number[][];
  events: AscentEvent[];
}

export const ASCENT_WORDS: Record<string, string> = {
  orbit: "It reaches orbit",
  "short-of-orbit": "It falls short of orbit",
  "stays-on-the-pad": "It cannot leave the pad",
  "stays-afloat": "It cannot leave the liquid it floats in",
};
