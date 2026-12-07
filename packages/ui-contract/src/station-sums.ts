// SS2: the kernel's station sums (`station_sums`, crates/sse-nav/src/station.rs), every figure from its editable block
// in packs/base-physics/formulas/station.json (spin, strength, solar panels) or the ship and planet blocks (room,
// radiators, mass, escape speed). The station builder (renderer station-design.ts) arranges the shape and says the
// words; it works out none of these.

/** The frame a station's shape drew, for the second ask. */
export interface StationFrame {
  /** A spun hull's radius, m. */
  spin_radius_m?: number;
  /** A standing structure's height, m. */
  height_m?: number;
  pyramid?: boolean;
  /** From the middle to the edge of what holds the mass, m. */
  reach_m: number;
  /** Widest extent, m: which berth classes fit. */
  size_m: number;
}

export interface StationSumsAsk {
  population: number;
  living?: string;
  gravity_g?: number;
  power_w?: number;
  mass_kg?: number;
  port?: boolean;
  berths?: number;
  flux_w_m2?: number;
  frame?: StationFrame;
}

export interface StationStrengthMark {
  mark: string;
  v: number;
  what: string;
}

export interface StationSums {
  population: number;
  living: string;
  volume_m3: number;
  gravity_g: number;
  spin_min_radius_m: number;
  spin_rpm_limit: number;
  power_w: number;
  solar_m2: number;
  radiator_m2: number;
  radiator_k: number;
  mass_kg: number;
  mass_given: boolean;
  rule_kg_per_m3: number;
  /** With a frame that spun: its turns a minute at its radius. */
  spin?: { g: number; rpm: number; radius_m: number };
  /** Past the ladder's ordinary material: what it needs, and the first rung that carries it (none: fictional). */
  strength?: { what: "hoop" | "tower"; need_j_kg: number; ordinary: StationStrengthMark; needs: StationStrengthMark | null };
  /** With a frame. */
  escape_m_s?: number;
  self_gravity: boolean;
  self_gravity_m_s: number;
  berths: number;
  docks: { id: string; name: string; max_ship_m: number; count: number }[];
  /** Each figure's block id. */
  blocks: Record<string, string>;
}
