// HL1: a craft held low over a world on her engines, with a line let down into its air (kernel `hang_line`,
// crates/sse-nav/src/hang.rs). The kernel works out how she flies, how the line lies and what shakes them.

type V3 = [number, number, number];

export interface LetDown {
  length_m: number;
  radius_m: number;
  density_kg_m3: number;
  strength_j_kg: number;
  end_mass_kg: number;
  end_radius_m?: number;
}

export interface HullShape {
  length_m: number;
  width_m: number;
  /** Where the line is made fast: ahead of her centre of mass, and out from it on the side away from where she flies. */
  fast_at_m?: [number, number];
}

/** How the flight log says a craft is held there (`aloft` state's `held`). */
export interface HeldThere {
  lean_deg: number;
  /** Which way she flies, degrees clockwise from north. */
  heading_deg?: number;
  state?: string;
  propellant_t?: number;
  hull: HullShape;
  line: LetDown;
  /** The pressure the line's end hangs at. */
  end_bar: number;
}

export interface HangLineAsk {
  world: string;
  lat?: number;
  sun_height_deg?: number;
  end_bar?: number;
  design: string;
  state?: string;
  aboard?: { propellant_t?: number };
  hull: HullShape;
  line: LetDown;
  lean_deg: number;
  run_s?: number;
  draw?: number;
}

/** One moment of the shaking: her rock from her lean (nose forward, nose to her left), the jolt over steady flight, the line's pull. */
export interface HangMoment {
  rock_deg: [number, number];
  jolt_g: V3;
  pull_n: number;
  /** Which way what hangs on the line's end is turned: from its middle to where it is made fast. */
  end_way: V3;
}

/** Places are x the way she flies, y to her left, z up, from where the line is made fast, metres. */
export interface HangRun {
  step_s: number;
  moments: HangMoment[];
  shape_step_s: number;
  shapes: V3[][];
  rock_deg: number;
  rock_most_deg: number;
  jolt_g: number;
  jolt_most_g: number;
  pull_most_n: number;
  pull_least_n: number;
}

export interface LineHangs {
  ship: { mass_t: number; speed_m_s: number; mach: number; lean_deg: number; thrust_n: number; thrust_share: number; felt_g: number; above_end_m: number; ahead_m: number; p_bar: number; t_k: number; z_m: number; density_kg_m3: number; can: boolean; hull_load: number; hull_jolt: number };
  line: { pull_n: number; parts_at_n: number; share: number; from_down_deg: number; end_from_down_deg: number; clear_deg: number; swing_s: number; shape_m: V3[] };
  end: { p_bar: number; t_k: number; z_m: number; density_kg_m3: number; molar_kg: number; wind_m_s: number };
  air: { living: { name: string; at_bar: number; from_bar: number; to_bar: number; keeps_w_m2: number }[]; keeps_w_m2: number; sun_height_deg: number; within_w_m2: number; rising_m_s: number; gust_m_s: number; sound_m_s: number };
  run: HangRun | null;
}
