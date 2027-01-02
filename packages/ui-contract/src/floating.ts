// Floating (FL1): how the kernel says anything lies in the liquid at a place (`float_craft`), and what the waves going by
// do to it. A ship, a boat, a dock or a base is only its outline, its mass and where that mass is.

/** An outline from foot to tip, metres along it from its own zero (a rocket's: its engines' mouths). */
export interface Hull {
  name?: string;
  mass_kg: number;
  mass_at_m: number;
  mass_up_m?: number;
  spread_m?: number;
  square?: boolean;
  stations: { at_m: number; width_m: number; depth_m?: number; up_m?: number }[];
}
/** A way it can lie at rest. */
export interface FloatRest {
  lean_deg: number;
  /** upright, nose-down, level, upside-down, or leaning. */
  way: string;
  under_m: number;
  over_m: number;
  mass_over_m: number;
  bob_s: number;
  rock_s: number;
  roll_s: number;
  from_deg: [number, number];
}
/** What one wave train does to it: how far it rises and leans, each so many radians behind the crest. */
export interface FloatRide {
  rise_m: number;
  rise_lag: number;
  lean_deg: number;
  lean_lag: number;
  roll_deg: number;
  roll_lag: number;
}
export interface FloatAsk {
  branch?: string;
  system: string;
  body: string;
  hull: Hull;
  lat_deg: number;
  lon_deg: number;
  lean_deg?: number;
  speed_m_s?: number;
  waves?: { wavelength_m: number; amplitude_m: number; period_s: number; along_deg?: number }[];
}
export interface FloatPlan {
  liquid: { name: string; density_kg_m3: number; depth_m?: number };
  level_m: number;
  afloat: { result: string; density_kg_m3: number; rests: FloatRest[]; why: string[] };
  rest: FloatRest | null;
  rides?: FloatRide[];
}
/** One moment after it comes down on a liquid: down, up again and over until it lies still. `t_s` from the first touch. */
export interface FloatSettling {
  t_s: number;
  mass_over_m: number;
  lean_deg: number;
}
