// The galaxy chart (U6) and the foam map (V9): the pure parts. The kernel's
// `galaxy_chart` and `web_slice` (G1 to G4) grow the galaxy and the web from
// the universe's seed; this file only shapes their numbers for a chart. No
// physics here: radii, abundances, rates, arm crests and green bands are the
// kernel's own.

import { secondsToYears } from "./intent.ts";
import { sayNumber, drawn } from "./figures.ts";

export interface GalaxyAsk {
  /** A named halo, or (with `cell`) one of that cell's catalogued haloes, `halo:N`. */
  halo?: string;
  /** A halo cell's index, from `halo_cell` (V9's cluster map). */
  cell?: [number, number, number];
  mass_msun?: number;
  at_gyr?: number;
  place_kpc?: number;
  place_phi?: number;
  /** History edits to preview (G6), applied from their own times on; absent, the chart reads the edits in the record. */
  edits?: GalaxyEdit[];
}

/**
 * The authored field on a catalogued halo that holds its history edits (G6, kernel `cosmos::GALAXY_EDITS`): one fact,
 * written with set_value like any edit, read by every view of that galaxy. Null or an empty list is the galaxy as grown.
 */
export const GALAXY_EDITS = "galaxy.history_edits";

/** An authored change to a galaxy's history (galaxy design 11, kernel G6). */
export type GalaxyEdit =
  | { kind: "merger"; t_gyr: number; ratio: number }
  | { kind: "remove_merger"; index: number }
  | { kind: "starburst"; t_gyr: number; gas_fraction: number }
  | { kind: "quiet_nucleus"; from_gyr: number; to_gyr: number };

/** A galaxy-wide event (G6): mergers, inked starbursts, nucleus episodes. */
export interface GalaxyEventMark { kind: string; id: string; t_myr: number; grid_pc: [number, number, number] }

export interface HistoryCompare {
  first_change_gyr: number | null;
  morphology: [string, string];
  curves: { name: string; t_gyr: number[]; before: number[]; after: number[]; max_change: number }[];
}

export interface GalaxyState {
  t_gyr: number;
  z: number;
  halo: number;
  gas: number;
  stars: number;
  bulge: number;
  sfr: number;
  z_gas: number;
  black_hole: number;
  quenched: boolean;
  v_c: number;
  disc_kpc: number;
}

export type Group = "alpha" | "fe" | "cn" | "s" | "r" | "k40";

export interface GalaxyRing {
  inner_kpc: number;
  outer_kpc: number;
  radius_kpc: number;
  gas: number;
  stars: number;
  /** [X/H] in dex, by element group. */
  abundances: Record<Group, number>;
  deaths: { core_collapse: number; type_ia: number; neutron_star_mergers: number; agb_returned: number };
  cc_per_century: number;
  ia_per_century: number;
}

export interface CosmicEpoch { id: string; name: string; log10_yr: number; z?: number | null; speculative: boolean; why: string }

export interface PlaceLocal {
  place: { r_kpc: number; phi: number; z_pc: number; t_gyr: number };
  gas_pc3: number;
  stars_pc3: number;
  systems_pc3: number;
  feh: number;
  alpha_fe: number;
  c_o: number;
  r_fe: number;
  k40_fe: number;
  sfr_gyr_pc3: number;
  cc_gyr_pc3: number;
  ia_gyr_pc3: number;
  arm: number;
  texture: number;
  sterilising_per_gyr: number;
  encounters_per_myr: number;
  grb_per_gyr: number;
  agn_dose: number;
  rocky_for_gyr?: number | null;
}

export interface PlaceGreen {
  metals_enough: boolean;
  metals_not_too_many: boolean;
  few_supernovae: boolean;
  few_passages: boolean;
  few_bursts: boolean;
  nucleus_quiet: boolean;
  quiet_long_enough: boolean;
  habitable: boolean;
  complex: boolean;
}

export interface GalaxyChart {
  halo: string;
  key: string;
  halo_mass_msun: number;
  morphology: string;
  barred: boolean;
  t_start_gyr: number;
  now_gyr: number;
  at_gyr: number;
  now: GalaxyState;
  history: GalaxyState[];
  active_nuclei: [number, number][];
  sun_radius_kpc: number;
  disc_kpc: number;
  /** The galaxy's own spiral arms at `at_gyr` (GA1), each a crest line of [r kpc, azimuth]; empty in a disc that makes
   *  none (no cold gas, or stars too restless). */
  arms: [number, number][][];
  /** The contrast of the set each arm belongs to: the disc's own arms first, then those a passing companion raised
   *  (GE3b). Together the sets have `arm_contrast`. */
  arm_strengths?: number[];
  /** Gas and new stars go as 1 + this x cos(phase) round the disc: 0 with no arms, up to about 0.7. */
  arm_contrast: number;
  /** How open the arms are, degrees; 0 with no arms. */
  arm_pitch_deg?: number;
  /** Half the bar's length and which way it points, or null when the galaxy has no bar. */
  bar_half_kpc?: number | null;
  bar_angle_deg?: number | null;
  rings: GalaxyRing[];
  core_collapse_per_century: number;
  ia_per_century: number;
  green_bands: { t_gyr: number; habitable: [number, number] | null; complex: [number, number] | null }[];
  epochs: CosmicEpoch[];
  place: { local: PlaceLocal; green: PlaceGreen; ring: number } | null;
  /** GZ12: set when the charted galaxy is the universe's home (kernel `home_galaxy`), else null. */
  home?: HomeGalaxy | null;
  /** The halo's own mergers, with whether an edit took each out. */
  mergers: { index: number; t_gyr: number; ratio: number; removed: boolean }[];
  events: GalaxyEventMark[];
  edits: GalaxyEdit[];
  /** Before and after, when history is inked. */
  compare: HistoryCompare | null;
  /** What other galaxies brought (GH3): present when the galaxy is fed by its own assembly tree. */
  assembly?: GalaxyAssembly | null;
  model: string[];
  /** UR2: the galaxy's light as a scene node with its parts (kernel `scene_node`, detail 1), read with the chart. */
  light?: GalaxyLight | null;
}

/** One part's light (kernel galaxy_light.rs): W as the eye weighs it (× 683 for lumens), colour, and each band. */
export interface LightPart {
  seen_w: number;
  /** Linear sRGB, brightest channel 1. */
  linear_srgb: [number, number, number];
  /** visible: W as the eye weighs it; infrared, ultraviolet: λL_λ at Ks and U, W; xray: W; radio: W in the 21 cm line. */
  bands: { visible: number; infrared: number; ultraviolet: number; xray: number; radio: number };
  /** Stars formed each second now (the young population's rate), kg/s. */
  star_formation_kg_s: number;
  stars_msun: number;
  gas_msun: number;
}

/**
 * Glowing gas through the one line glow block (sse_light line_glow, UR2b part 2): each line's power, its power as the
 * eye weighs it (× 683 lumens) and its colour (linear sRGB of unit luminance, so seen_w × rgb is its light), the totals
 * and the mix (brightest channel 1). A galaxy's rings: hydrogen from their young stars' ionising light, after dust.
 */
export interface GasGlow {
  ionising_per_s: number;
  power_w: number;
  seen_w: number;
  linear_srgb: [number, number, number];
  lines: { line: string; power_w: number; seen_w: number; rgb_linear: [number, number, number] }[];
}

export type GalaxyLightPart =
  | { part: "ring"; index: number; inner_kpc: number; outer_kpc: number; tau_v: number; metal_ratio: number; young: LightPart; old: LightPart; glow?: GasGlow }
  | { part: "bulge"; half_kpc: number; light: LightPart }
  /** What a torn satellite lost, one part for each kind of shape it is in now: its light per M☉, and blobs `[x, y, z, cxx,
   * cyy, czz, cxy, cxz, cyz, stars, strand, along]` (kpc, kpc², M☉). GH4b: blobs with the same `strand` follow one another
   * along it, each stretched towards the next, from the leading end (`along` −2) past the satellite (0) to the trailing end
   * (2); the cloud of mixed remains has `strand` −1. */
  | { part: "remains"; from: string; kind: "stream" | "shell" | "mixed remains"; stars_msun: number; per_msun: LightPart; blobs: number[][]; shells?: GalaxyShell[] }
  /** UR2b: a dwarf galaxy still whole round its host, where it was then (kpc, the host's frame), its stars' half-light
   * radius and its light; its address is its own place. */
  | { part: "satellite"; address: string; at_kpc: [number, number, number]; half_kpc: number; light: LightPart; dark_msun: number;
      /** The axis its own disc turns about, right-handed, in the host's frame: every picture of it is tilted by this. */
      spin?: [number, number, number];
      /** GH4b: how fast it goes (km/s, the host's frame) and the share of the stars it brought that it still holds. */
      velocity_kms: [number, number, number]; stars_kept: number }
  /** UR3: a dark halo still whole round its host with too few stars to light it: its place and its dark matter, M☉. */
  | { part: "dark_satellite"; address: string; at_kpc: [number, number, number]; dark_msun: number };

/** GH4b: where one lap of a plunging strand turns back: a cap facing `dir` from the host's centre, `radius_kpc` out,
 * `thick_kpc` through (its middle 80 percent), `half_angle_deg` from its middle to its edge as the centre sees it. */
export interface GalaxyShell {
  strand: number;
  dir: [number, number, number];
  radius_kpc: number;
  thick_kpc: number;
  half_angle_deg: number;
  stars_msun: number;
}

/** GH4b: a satellite's path while it was whole, for playing time (`scene_node` with `paths_from_s` or `paths_to_s`): times
 * (whole seconds from the origin), places (kpc, the host's frame) and the share of its stars it still held. */
export interface SatelliteTrack {
  address: string;
  fate: "survives" | "torn apart" | "merged";
  fell_s: number;
  ends_s: number;
  half_kpc: number;
  /** Stars it had formed, M☉. */
  stars_msun: number;
  at_s: number[];
  at_kpc: [number, number, number][];
  stars_kept: number[];
}

type Six = [number, number, number, number, number, number];
/** GE3b: how a galaxy's satellites and torn stars move, for all its time (kernel `galaxy_motion`): dates in whole seconds
 * from the origin, lengths in kpc, speeds in kpc a second, in the host's frame. */
export interface GalaxyMotion {
  address: string;
  /** Each satellite while it was whole: rows of date, place and speed, and the share of its stars it still held. */
  satellites: { address: string; fate: "survives" | "torn apart" | "merged"; fell_s: number; ends_s: number; half_kpc: number; spin?: [number, number, number]; stars_msun: number; path: [number, Six, number][] }[];
  strands: MotionStrand[];
  /** No strand is narrower than this spread. */
  least_kpc: number;
  /** How the disc's pattern turns: rows of date, radians from where it is today, and radians a second; between two the
   * speed changes evenly. Empty for a galaxy whose growth is not told. */
  turns: [number, number, number][];
}
/** One strand of stars lost together. A star on it keeps its offset q, and goes round the strand's orbit `lam` times as
 * far out and as slowly: at `lam` times the place the orbit has `since / lam` after the strand left. */
export interface MotionStrand {
  from: string;
  strand: number;
  kind: "stream" | "shell";
  leaves_s: number;
  period_s: number;
  /** The orbit's axis, and how far round it each lap is from the last, radians. */
  axis: [number, number, number];
  turn: number;
  /** The first lap at even steps: place and speed. */
  lap: Six[];
  /** Where the satellite was before the strand left it. */
  before: [number, [number, number, number]][];
  /** From the leading end to the trailing one: q, lam, and the share of the stars with a lesser q. */
  stars_by: [number, number, number][];
  /** By date: stars on it (M☉), its spread across over its distance out, and its depth over that spread. */
  then: [number, [number, number, number]][];
}

/** UR2: a galaxy as a node of the one scene (one render engine design section 2). */
export interface GalaxyLight {
  address: string;
  kind: "galaxy";
  home: boolean;
  /** When, whole seconds from the origin on the one time axis. */
  at_s: number;
  extent_kpc: number;
  /** The sum of the parts' starlight. */
  summary: LightPart;
  /** The rings' gas glow, summed (UR2b part 2). */
  glow?: GasGlow;
  /** Dust's optical depth over its V depth, in the screen's red, green and blue and at U and Ks (UR3); the rings carry
   * their own V depth (`tau_v`). */
  dust?: { visible: [number, number, number]; infrared: number; ultraviolet: number };
  /**
   * Its dark matter (UR3; the dark matter lens draws it, UR4): the whole inside r200, how much of that sits in
   * satellites still whole (each says its own `dark_msun`), and the profile: density `at_scale_msun_kpc3` at
   * `scale_kpc`, falling as (r/s)^-gamma (1 + (r/s)^alpha)^((gamma - beta)/alpha).
   */
  dark?: { dark_msun: number; in_satellites_msun: number; r200_kpc: number; profile: { alpha: number; beta: number; gamma: number; scale_kpc: number; at_scale_msun_kpc3: number } };
  shape_kpc: { disc_scale: number; outer: number; bulge_half: number };
  /** The parts' starlight before dust over the galaxy's own history's (section 6's closure). */
  closure: { parts_v: number; galaxy_v: number; share: number; says: string };
  units: string;
  references: string[];
  children?: GalaxyLightPart[];
}

/** One scar on a galaxy (GH3, galaxy histories design 9.4): the renderer draws these and nothing else. */
export interface GalaxyMark {
  kind: "warp" | "ripples" | "tilt" | "thick_disc" | "driven_arms" | "ring" | "burst_knots" | "lopsided" | "gas_trail" | "warm_side" | "fresh_gas" | string;
  /** The progenitor that made it (an address). */
  caused_by: string;
  began_gyr: number;
  /** 0 to 1 when it began. */
  strength: number;
  /** It falls by a factor e over this; null lasts for good. */
  fades_gyr: number | null;
  /** A few numbers for its shape: r_kpc (closest approach), prograde (-1 to 1), speed_kms, and
   * deg, the angle a warp or tilt tipped the disc by. */
  shape: Record<string, number>;
}

/** GE7: what is left of one companion, as far as it shows from afar. `share`: how thick its stars lie at their thickest over
 * the host's middle, from above. `blobs`: a centre (kpc, the host's frame), a covariance (kpc²: xx yy zz xy xz yz), and its
 * stars over the host's. */
export interface FarTorn {
  from: string;
  kind: "shell" | "stream" | "tail" | "bridge";
  share: number;
  blobs: number[][];
}

/** GH6: one disc a heavy companion pulled apart, as a sheet of rings and spokes. Corner `ring * spokes + spoke` and cell
 * `ring * spokes + spoke` count alike; a cell lies between its ring and the next, its spoke and the next (the last joins
 * the first). The disc outside `rings_kpc[0]` is all on the sheet while it lasts, and lies flat in its disc at `from_s`. */
export interface TailDisc {
  of: "host" | "arriving";
  spin: [number, number, number];
  /** The pass's sense against the disc's turning: 1 forward, -1 backward. */
  prograde: number;
  from_s: number;
  to_s: number;
  tick_s: number;
  rings_kpc: number[];
  spokes: number;
  depth_kpc: number;
  /** Stars and gas, solar masses: the whole disc's, the sheet's, and one cell's for each ring. */
  disc_msun: [number, number];
  holds_msun: [number, number];
  thrown_msun: number;
  each_msun: [number, number][];
  /** 1 for each cell thrown out. */
  thrown: (0 | 1)[];
  /** Each corner's own path: ticks from `from_s`, place, speed; a cubic between rows. */
  paths: [number, number, number, number, number, number, number][][];
  /** An arriving galaxy only: date, then over all its stars what is still in its body and what comes off the host's
   * count, with between them the part still to draw of each strand in `strands` (as `galaxy_motion` names them). */
  shares?: [number, number, number, number][];
  strands?: number[];
  /** Small galaxies that formed from its thrown gas, first to form first; left out where there are none. */
  dwarfs?: TidalDwarf[];
}

/** GH6: a tidal dwarf, with no dark matter. It forms from the gas of cells of its sheet and goes its own way from
 * `from_s`, past the sheet's end, until it is pulled apart (`torn`) or to now. */
export interface TidalDwarf {
  from_s: number;
  to_s: number;
  torn: boolean;
  /** Gas and the disc's own old stars as it forms. The gas falls to 1/e in `uses_gas_s`, and what goes is new stars. */
  gas_msun: number;
  stars_msun: number;
  uses_gas_s: number;
  /** How far its gas reaches. */
  reach_kpc: number;
  /** Cell, and the shares of its stars and of its gas that are the dwarf's from `from_s` on: take them off the sheet. */
  takes: [number, number, number][];
  /** Date, place, speed; a cubic between rows, as for the sheet. */
  path: [number, number, number, number, number, number, number][];
}

/** GH6: the tails and bridges of a galaxy's heavy companions, for all its time (kernel `galaxy_tails`): dates in whole
 * seconds from the origin, lengths in kpc, speeds in kpc a second, in the host's frame. */
export interface GalaxyTails {
  address: string;
  /** `passes`: date, distance, sense. */
  meetings: { with: string; fate: "survives" | "torn apart" | "merged"; ends_s: number; stars_msun: number; passes: [number, number, number][]; discs: TailDisc[] }[];
}

/** AM1: a galaxy's books of turning, for all its time (kernel `galaxy_spin`). Sizes are of each part's angular momentum,
 * solar masses x kpc x km/s; axes are the way it points, in the halo's frame, absent where nothing turns. */
export interface GalaxySpin {
  address: string;
  /** Dates in order, the last one now. */
  history: {
    at_s: number;
    /** The halo's turning over about what would hold it up by turning alone. */
    halo_spin?: number;
    /** The disc size the stars' turning would hold open; no disc is drawn from it yet. */
    disc_kpc?: number;
    /** Share of the disc turning against the rest of it. */
    against?: number;
    halo_axis: [number, number, number] | null;
    disc_axis: [number, number, number] | null;
    turning: Record<"halo" | "hot" | "gas" | "disc" | "bulge" | "remains" | "out" | "orbits", number>;
  }[];
  /** The heavy ones, 3% of the host or more: mass over the host's, turning brought in, and what of it reached the middle. */
  companions: { from: string; fell_s: number; share: number; brought: number; arrived: number; axis: [number, number, number] | null }[];
}

/** GE7: what a far galaxy's last collisions left on it (kernel `galaxy_aftermath`), without its whole history. */
export interface GalaxyAftermath {
  address: string;
  label: "ring" | "tails" | "starburst" | "shells" | "torn dwarf" | "merger remnant" | "quiet";
  /** Each with its own date; the one that names the galaxy first. */
  marks: GalaxyMark[];
  /** Companions torn apart whose stars show from afar, the plainest first; left out when there are none. */
  torn?: FarTorn[];
  /** GH6: tails and bridges heavy companions pulled out, in the same form; `from` is `host` for its own disc's. */
  tails?: FarTorn[];
}

/** GH3's tally of what the galaxy's assembly tree delivered. */
export interface GalaxyAssembly {
  exsitu_msun: number;
  stellar_halo_msun: number;
  stellar_halo_z: number;
  exsitu_z: number;
  thick_disc_msun: number;
  biggest: string;
  biggest_share: number;
  merged: number;
  torn_apart: number;
  members: number;
  marks: GalaxyMark[];
}

export interface SliceAsk {
  z?: number;
  t_gyr?: number;
  centre?: [number, number, number];
  extent_mpc: number;
  n: number;
  /** With the cube's galaxies: the smallest halo drawn, solar masses (never below the pack's floor). */
  galaxy_floor_msun?: number;
  /** With the cube's galaxies: moved onto the fine strands of a cube of the same `n` (V9w6). */
  strands?: boolean;
}

export interface WebSlice {
  t_gyr: number;
  z: number;
  now_gyr: number;
  slice: {
    scale_factor: number;
    growth: number;
    centre: [number, number, number];
    extent: number;
    n: number;
    octaves: number;
    density: number[];
    environment: ("void" | "sheet" | "filament" | "knot" | string)[];
    displaced: [number, number][];
  };
  model: string[];
}

/** A cube of the cosmic web for the 3D view (kernel `web_slice` with `cube`, sse-cosmos `Volume`). */
export interface WebCube {
  t_gyr: number;
  z: number;
  now_gyr: number;
  volume: {
    scale_factor: number;
    growth: number;
    centre: [number, number, number];
    extent: number;
    n: number;
    /** The octave the motion and environments are read at (truncated Zel'dovich) and its spacing, Mpc. */
    smoothing_octave: number;
    smoothing_mpc: number;
    /** Where each parcel is now, comoving Mpc, x y z per parcel, x fastest over the grid it started on. */
    position: number[];
    /** Density where it started, in units of the mean. */
    density: number[];
    environment: ("void" | "sheet" | "filament" | "knot" | string)[];
    /** The room each parcel takes today as a share of the room it started in: over 1 in voids. */
    room: number[];
  };
  model: string[];
}

/**
 * The galaxies in a cube of the web (kernel `web_slice` with `cube` and `haloes`, V9w light from haloes): G2's haloes
 * from the pack's floor up whose matter started inside the cube, moved by the cube's own step, each with its G3
 * galaxy's stars and star formation then.
 */
export interface WebGalaxies {
  t_gyr: number;
  z: number;
  now_gyr: number;
  centre: [number, number, number];
  extent: number;
  /** `safe_share`: how many of its habitable planets supernovae leave alone (block `sse.web.safe_share`); `address`: its
   * catalogued halo, by which `setHome` takes it. */
  galaxies: { position: [number, number, number]; halo_msun: number; stars_msun: number; sfr_msun_yr: number; quenched: boolean; safe_share: number; address: string }[];
  /** Smallest halo drawn, solar masses (pack `web_light.floor_msun`). */
  galaxy_floor_msun: number;
  model: string[];
}

/** A property of gas tabled evenly in the logarithm (base 10) of what it depends on (sse-cosmos strands.rs). */
export interface GasTable {
  from: number;
  step: number;
  temperature_k: number[];
  /** Square metres of pressure mark for each solar mass of gas. */
  mark_m2: number[];
}

/** A cube of the web with every strand its parcels can show (kernel `web_slice` with `cube` and `strands`, V9w6). */
export interface WebStrands {
  t_gyr: number;
  z: number;
  now_gyr: number;
  centre: [number, number, number];
  extent: number;
  n: number;
  scale_factor: number;
  /** Spacing of the finest noise the strands are made with, Mpc. */
  finest_mpc: number;
  parcel_msun: number;
  /** Gas as a share of all matter. */
  gas_share: number;
  /** x y z per parcel, 0..65535 over `place_span_mpc` about the centre. */
  place: Uint16Array;
  place_span_mpc: number;
  /** Density now over the mean: 0 for a parcel carried out, else 1..65535 over `crowding_log10` (from, decades). */
  crowding: Uint16Array;
  crowding_log10: [number, number];
  /** By density over the mean; by a halo's mass in Suns. */
  thin_gas: GasTable;
  halo_gas: GasTable;
  model: string[];
}

/** Shares of space (by each parcel's room) and of matter (by count) in each environment of a cube. */
export function cubeShares(v: WebCube["volume"]): Record<"void" | "sheet" | "filament" | "knot", { space: number; matter: number }> {
  const out = { void: { space: 0, matter: 0 }, sheet: { space: 0, matter: 0 }, filament: { space: 0, matter: 0 }, knot: { space: 0, matter: 0 } };
  let room = 0;
  const n = v.environment.length;
  v.environment.forEach((e, i) => {
    const r = v.room[i] ?? 1;
    room += r;
    const k = out[e as keyof typeof out];
    if (!k) return;
    k.space += r;
    k.matter += 1;
  });
  for (const k of Object.values(out)) {
    k.space /= Math.max(1e-300, room);
    k.matter /= Math.max(1, n);
  }
  return out;
}

/** GZ12: the universe's home galaxy (kernel `home_galaxy`): one of the web's catalogued haloes. */
export interface HomeGalaxy {
  halo: string;
  key: string;
  cell: [number, number, number];
  mass_msun: number;
  /** Where the halo is today: its matter carried by the web's Zel'dovich step (GZ15), as in the web cube and the sky. */
  position_mpc: [number, number, number];
  /** GZ15: where its matter started (the catalogue's key). */
  start_mpc?: [number, number, number];
  /** GZ15: its drift (peculiar velocity), km/s. */
  drift_kms?: [number, number, number];
  /** V9w7: the place on the web the Grand Zoom sets out from, kept with the campaign; comoving Mpc. */
  entry_mpc?: [number, number, number];
  /** V9w7, where asked for: the way along the strands from the entry place to home, where they are drawn today. Null: no
   * entry place, or too near to travel. */
  route?: [number, number, number][] | null;
  /** "fixed": the pack's own, the same in every universe (the Milky Way); "web": the kernel's best fit to the home
   * wish, where the pack fixes none; "gm": chosen with "Make this home". */
  by: "fixed" | "web" | "gm";
  fits_wish: boolean;
  why: string[];
  /** From `home_galaxy` (not the chart's copy): size (R_200) and circular speed (V_200) today, and the redshift it had half its mass by. */
  r200_kpc?: number;
  v200_kms?: number;
  half_mass_z?: number;
}

// GZ12: "home" is the universe's own home galaxy, one of the web's catalogued haloes chosen by the kernel (or the GM);
// the other three are reference galaxies, the median halo of their mass.
export const NAMED_HALOES: readonly { key: "home" | "dwarf" | "milky-way-like" | "group"; label: string }[] = [
  { key: "home", label: "Our galaxy" },
  { key: "dwarf", label: "A dwarf galaxy" },
  { key: "milky-way-like", label: "A Milky-Way-like galaxy" },
  { key: "group", label: "A galaxy group's central" },
];

/** What a galaxy's picture names (the HUD's Names): its centre, and how far out its stars and dust are most like
 * the Sun's surroundings, marked along the disc's first axis as the face-on chart marks it. */
export const discNames = (sun_radius_kpc: number): { id: "centre" | "sun"; name: string; kpc: number }[] => [
  { id: "centre", name: "Centre", kpc: 0 },
  ...(sun_radius_kpc > 0 ? [{ id: "sun" as const, name: "The Sun's distance out", kpc: sun_radius_kpc }] : []),
];

export const MORPHOLOGY_WORDS: Record<string, string> = {
  dwarf: "dwarf",
  irregular: "irregular",
  disc: "spiral disc",
  barred: "barred spiral",
  lenticular: "lenticular (disc without arms)",
  elliptical: "elliptical",
};

export const GROUP_WORDS: Record<Group, string> = {
  alpha: "Rock-formers (O, Mg, Si)",
  fe: "Iron",
  cn: "Carbon and nitrogen",
  s: "Slow-process metals (barium, lead)",
  r: "Rapid-process metals (gold, uranium, thorium)",
  k40: "Potassium-40 (heat in rocks)",
};

/** The share of a galaxy's stars that may lie outside a picture of it. */
const STARS_LEFT_OUT = 0.001;

/** How far out a picture of a galaxy goes, kpc: the ring that all but the last thousandth of its stars lie inside. Its
 *  thinnest gas lies a good deal further out, and shows nothing. */
export function discEdge(rings: readonly Pick<GalaxyRing, "outer_kpc" | "stars">[]): number | undefined {
  let spare = STARS_LEFT_OUT * rings.reduce((a, g) => a + g.stars, 0);
  let i = rings.length - 1;
  while (i > 0 && (spare -= rings[i]!.stars) >= 0) i--;
  return rings[i]?.outer_kpc;
}

/** The face-on chart frame: centre, pixels per kpc, out to the edge of the stars. */
export interface DiscFrame { cx: number; cy: number; k: number; outer_kpc: number }

export function discFrame(w: number, h: number, chart: Pick<GalaxyChart, "rings">, pad = 16): DiscFrame {
  const outer = discEdge(chart.rings) ?? 1;
  return { cx: w / 2, cy: h / 2, k: (Math.min(w, h) / 2 - pad) / outer, outer_kpc: outer };
}

/** An arm crest as an SVG path in the frame (phi counter-clockwise from +x, y up). */
export function armPath(arm: readonly [number, number][], f: DiscFrame): string {
  return arm.map(([r, phi], i) => `${i ? "L" : "M"}${drawn(f.cx + r * f.k * Math.cos(phi))} ${drawn(f.cy - r * f.k * Math.sin(phi))}`).join(" ");
}

/** The ring that holds radius r (the kernel's rings tile the disc). */
export function ringAt(rings: readonly GalaxyRing[], r_kpc: number): number {
  const i = rings.findIndex((g) => r_kpc >= g.inner_kpc && r_kpc < g.outer_kpc);
  return i >= 0 ? i : r_kpc < (rings[0]?.inner_kpc ?? 0) ? 0 : rings.length - 1;
}

/** A shade from 0 (light) to 1 (dark) for a ring layer, scaled over the rings shown. */
export type RingLayer = "metals" | "stars" | "supernovae" | "heavy";
export function ringShades(rings: readonly GalaxyRing[], layer: RingLayer): number[] {
  const v = rings.map((g) =>
    layer === "metals" ? g.abundances.fe : layer === "heavy" ? g.abundances.r : layer === "stars" ? Math.log10(Math.max(1, g.stars) / Math.max(1e-30, Math.PI * (g.outer_kpc ** 2 - g.inner_kpc ** 2))) : Math.log10(Math.max(1e-12, g.cc_per_century + g.ia_per_century)),
  );
  const fin = v.filter(Number.isFinite);
  const lo = Math.min(...fin);
  const hi = Math.max(...fin);
  return v.map((x) => (Number.isFinite(x) && hi > lo ? (x - lo) / (hi - lo) : 0));
}

export const LAYER_WORDS: Record<RingLayer, { label: string; legend: string }> = {
  metals: { label: "Metals", legend: "darker: more iron in the gas ([Fe/H])" },
  heavy: { label: "Uranium, thorium, gold", legend: "darker: more rapid-process metals from neutron-star mergers" },
  stars: { label: "Stars", legend: "darker: more stars per square kiloparsec (log)" },
  supernovae: { label: "Supernovae", legend: "darker: more supernovae per century (log)" },
};

/** The green band at a time (nearest half-Gyr row at or before it). */
export function greenAt(chart: Pick<GalaxyChart, "green_bands">, t_gyr: number): { habitable: [number, number] | null; complex: [number, number] | null; t_gyr: number } | null {
  let best: GalaxyChart["green_bands"][number] | null = null;
  for (const b of chart.green_bands) if (b.t_gyr <= t_gyr + 1e-9) best = b;
  return best ?? chart.green_bands[0] ?? null;
}

/** History curves on a cosmic-time axis: x from t, y on a log axis over the series' range. */
export interface CurveAxis { x(t: number): number; t0: number; t1: number; w: number }
export function cosmicAxis(t0: number, t1: number, w: number, pad = 8): CurveAxis {
  return { t0, t1, w, x: (t) => pad + ((t - t0) / (t1 - t0)) * (w - 2 * pad) };
}

export function logCurve(points: readonly { t: number; v: number }[], ax: CurveAxis, top: number, h: number, fix?: { lo: number; hi: number }): { d: string; lo: number; hi: number } {
  const ok = points.filter((p) => p.v > 0 && Number.isFinite(p.v));
  if (!ok.length) return { d: "", lo: 0, hi: 0 };
  const ls = ok.map((p) => Math.log10(p.v));
  const hi = fix ? fix.hi : Math.ceil(Math.max(...ls));
  const lo = fix ? fix.lo : Math.max(Math.floor(Math.min(...ls)), hi - 3);
  const y = (l: number) => top + h - ((Math.max(lo, l) - lo) / Math.max(1e-9, hi - lo)) * h;
  return { d: ok.map((p, i) => `${i ? "L" : "M"}${drawn(ax.x(p.t))} ${drawn(y(Math.log10(p.v)))}`).join(" "), lo, hi };
}

export function sci(x: number, digits = 2): string {
  if (!Number.isFinite(x)) return "–";
  if (x === 0) return "0";
  const a = Math.abs(x);
  if (a >= 1e4 || a < 1e-2) {
    const e = Math.floor(Math.log10(a));
    const m = x / 10 ** e;
    return `${sayNumber(m, 0, { decimals: digits - 1 })} × 10^${e}`;
  }
  return sayNumber(x, digits + 1);
}

/** "1.6 × the Sun" from an [X/H] in dex. */
export function timesSun(dex: number): string {
  const f = 10 ** dex;
  return f >= 0.95 && f <= 1.05 ? "about the Sun's" : `${f < 10 ? sayNumber(f, 0, { decimals: f < 1 ? 2 : 1 }) : sayNumber(Math.round(f), 0, { decimals: 0 })} × the Sun's`;
}

export function dex(x: number): string {
  return `${x >= 0 ? "+" : "−"}${sayNumber(Math.abs(x), 0, { decimals: 2 })} dex`;
}

/** Cosmic epochs placed on a Gyr axis (only those after `t0`). */
export function epochTicks(epochs: readonly CosmicEpoch[], ax: CurveAxis): { x: number; e: CosmicEpoch }[] {
  return epochs.map((e) => ({ e, t: 10 ** e.log10_yr / 1e9 })).filter((x) => x.t >= ax.t0 && x.t <= ax.t1).map((x) => ({ x: ax.x(x.t), e: x.e }));
}

/** The foam slice as cells: density in units of the mean, drawn as darker ink where denser (log). */
export function foamCells(s: WebSlice["slice"]): { i: number; j: number; shade: number; env: string }[] {
  const out: { i: number; j: number; shade: number; env: string }[] = [];
  for (let j = 0; j < s.n; j++)
    for (let i = 0; i < s.n; i++) {
      const d = s.density[j * s.n + i] ?? 1;
      const shade = Math.max(0, Math.min(1, (Math.log10(Math.max(1e-3, d)) + 1) / 2.5));
      out.push({ i, j, shade, env: String(s.environment[j * s.n + i] ?? "") });
    }
  return out;
}

/** An edit in words, for the inked-history list. */
export function editWords(e: GalaxyEdit, mergers: readonly { index: number; t_gyr: number }[] = []): string {
  const g = (t: number) => `${sayNumber(t, 0, { decimals: 1 })} Gyr`;
  switch (e.kind) {
    case "merger":
      return `${e.ratio >= 0.25 ? "Major" : "Minor"} merger at ${g(e.t_gyr)} (1 : ${Math.round(1 / e.ratio)})`;
    case "remove_merger": {
      const m = mergers.find((x) => x.index === e.index);
      return `Took out the merger at ${m ? g(m.t_gyr) : `#${e.index}`}`;
    }
    case "starburst":
      return `Starburst at ${g(e.t_gyr)}: ${Math.round(e.gas_fraction * 100)}% of the gas into stars`;
    case "quiet_nucleus":
      return `Quiet nucleus from ${g(e.from_gyr)} to ${g(e.to_gyr)}`;
  }
}

/** Toggle taking out one of the halo's own mergers. */
export function toggleRemoval(edits: readonly GalaxyEdit[], index: number): GalaxyEdit[] {
  const has = edits.some((e) => e.kind === "remove_merger" && e.index === index);
  return has ? edits.filter((e) => !(e.kind === "remove_merger" && e.index === index)) : [...edits, { kind: "remove_merger", index }];
}

// ---- V9 cluster map: one halo cell (kernel `halo_cell`, G2) ----

export interface HaloCellAsk {
  cell?: [number, number, number];
  min_mass_msun?: number;
  limit?: number;
}

export interface CellHalo {
  address: string;
  key: string;
  mass_msun: number;
  /** Where the halo is today: its matter carried by the web's Zel'dovich step (GZ15), as in the web cube and the sky. */
  position_mpc: [number, number, number];
  /** GZ15: where its matter started (the catalogue's key). */
  start_mpc?: [number, number, number];
  /** GZ15: its drift (peculiar velocity), km/s. */
  drift_kms?: [number, number, number];
  half_mass_gyr: number;
  /** GW1: when the web stops feeding it (whole seconds from the origin); null: it never does. */
  fed_until_s?: number | null;
  /** GW1: matter within 7 Mpc/h of it, over the universe's average. */
  surroundings?: number | null;
  spin: number;
  mergers: number;
  major_mergers: number;
  last_major_gyr: number | null;
  neighbour: { address: string; distance_mpc: number; bound: boolean; approach_gyr: number | null } | null;
  /** GW3: when it falls into a bigger neighbour, and when the two are one (whole seconds from the origin). */
  falls?: { into: string; t_s: number; merged_s: number } | null;
}

export interface HaloCell {
  address: string;
  index: [number, number, number];
  side_mpc: number;
  origin_mpc: [number, number, number];
  delta_l: number;
  mass_msun: number;
  halo_mass_msun: number;
  total: number;
  above_min: number;
  min_mass_msun: number;
  haloes: CellHalo[];
  bins: { log10_mass: number; expected: number; drawn: number }[];
  now_gyr: number;
  model: string[];
}

/** A catalogued halo's address split into its cell and key, or null for a named halo. */
export function cellHalo(address: string | null | undefined): { cell: [number, number, number]; halo: string; key: string } | null {
  const m = /\/cell:(-?\d+)\.(-?\d+)\.(-?\d+)\/halo:(\d+|[a-z][a-z0-9-]*)$/.exec(address ?? "");
  return m ? { cell: [Number(m[1]), Number(m[2]), Number(m[3])], halo: `halo:${m[4]}`, key: m[4]! } : null;
}

/** When the web's feeding stops, in words: it has, it will, or it never does. */
export function fedWords(fed_until_s: number | null, now_gyr: number): string {
  if (fed_until_s === null) return "always will be";
  const t = secondsToYears(fed_until_s) / 1e9;
  const gyr = `${sayNumber(t, 3, { decimals: t < 1 ? 2 : 1 })} Gyr`;
  return t <= now_gyr ? `until ${gyr} after the Big Bang` : `still, until about ${gyr}`;
}

/** What becomes of a galaxy its bigger neighbour catches, in words: `into` is that one's name. */
export function fallWords(falls: { t_s: number; merged_s: number }, into: string, now_gyr: number): string {
  const [t, merged] = [falls.t_s, falls.merged_s].map((s) => secondsToYears(s) / 1e9) as [number, number];
  const gyr = (t: number) => `${sayNumber(Math.abs(t - now_gyr), 3, { decimals: 1 })} Gyr`;
  const joins = merged <= now_gyr ? "now part of it" : `one with it in about ${gyr(merged)}`;
  return t <= now_gyr ? `fell into ${into} ${gyr(t)} ago, ${joins}` : `falls into ${into} in about ${gyr(t)}, ${joins}`;
}

/** Where a galaxy's turning is at a time, in words: `where` it sits, and how the disc `leans` against its dark halo. */
export function spinWords(spin: GalaxySpin, at_s: number): { where: string; leans: string; halo: number | null } | null {
  const r = spin.history.filter((h) => h.at_s <= at_s).at(-1) ?? spin.history[0];
  if (!r) return null;
  const t = r.turning;
  const all = Object.values(t).reduce((n, x) => n + x, 0);
  if (!(all > 0)) return null;
  const part = (x: number) => (x / all < 0.001 ? "under 0.1%" : `${sayNumber((100 * x) / all, 2, { decimals: x / all < 0.01 ? 1 : 0 })}%`);
  const where = `${part(t.halo + t.hot)} in its dark halo and hot gas, ${part(t.disc + t.gas + t.bulge)} in its stars and cold gas${t.orbits / all >= 0.01 ? `, ${part(t.orbits)} in galaxies still circling it` : ""}`;
  const [a, b] = [r.halo_axis, r.disc_axis];
  const angle = a && b ? Math.round((180 / Math.PI) * Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])))) : null;
  const leans = angle === null ? "" : angle > 90 ? `against its halo, ${180 - angle}° from straight against` : `with its halo, ${angle}° apart`;
  return { where, leans, halo: r.halo_spin ?? null };
}

/** Which two axes a map shows, and the one it looks along. */
export type Projection = "xy" | "xz" | "yz";
export function projectHalo(p: readonly [number, number, number], origin: readonly [number, number, number], side: number, proj: Projection, size: number, pad = 12): { x: number; y: number } {
  const [a, b] = proj === "xy" ? [0, 1] : proj === "xz" ? [0, 2] : [1, 2];
  const k = (size - 2 * pad) / side;
  return { x: pad + (p[a]! - origin[a]!) * k, y: size - pad - (p[b]! - origin[b]!) * k };
}

/** A dot's radius for a halo: by the cube root of mass (its size), 2 px at the catalogue floor. */
export function haloRadius(mass: number, floor = 1e10): number {
  return 2 + 2.2 * (Math.cbrt(Math.max(1, mass / floor)) - 1);
}

/** The cell's overdensity in words. */
export function overdensityWords(delta_l: number): string {
  const p = Math.round(Math.abs(delta_l) * 100);
  if (Math.abs(delta_l) < 0.15) return "about as dense as the universe on average";
  return delta_l > 0 ? `denser than average (linear overdensity +${p}%)` : `emptier than average (linear underdensity ${p}%)`;
}

/**
 * GH8 (galaxy histories design 9.4, Alex 24 Nov 2026): the leading arm in words. Arms trail as a result of the disc's
 * differential rotation; a leading arm is only ever the mark of a recent pass or merger on a backwards orbit, and it
 * fades as the rotation winds it back. The chart names the latest one made by `t_gyr`: "A leading arm, from a
 * backwards pass 300 Myr ago". `strengthAt` is the renderer's own fade (markStrengthAt), passed in so this stays
 * pure; `showing` is the chart's floor for a mark still visible. Rarity is the kernel's (GH3 draws it from history;
 * the yardstick, at most about 1 in 100 spirals, is a pack parameter), never decided here.
 */
export interface LeadingArmWords {
  /** How many leading arms the history made by this time. */
  made: number;
  /** The latest, in a sentence. */
  line: string;
  /** Whether that one still shows at this time. */
  live: boolean;
  /** Its strength now (0 to 1). */
  strength: number;
}
/**
 * The strength at which a leading arm counts as seen: the kernel's `LeadingArmParams.seen_strength` (GH3, its
 * yardstick against Iye, Tadaki and Fukumoto 2019), not on the wire, so kept in step here.
 */
export const LEADING_ARM_SEEN = 0.25;

export function leadingArmWords(marks: readonly GalaxyMark[], t_gyr: number, strengthAt: (m: GalaxyMark, t: number) => number, showing = LEADING_ARM_SEEN): LeadingArmWords | null {
  // Only arms strong enough to be seen count: weaker ones stay in the history list with the other marks.
  const made = marks.filter((m) => m.kind === "leading_arm" && m.began_gyr <= t_gyr && m.strength >= showing);
  if (!made.length) return null;
  const last = made.reduce((a, b) => (b.began_gyr > a.began_gyr ? b : a));
  const ago = t_gyr - last.began_gyr;
  const strength = strengthAt(last, t_gyr);
  const live = strength >= showing;
  // Once wound back, the line stays for one fading time, then the history list alone keeps it.
  if (!live && ago > (last.fades_gyr ?? 0.9) + Math.log(last.strength / showing) * (last.fades_gyr ?? 0.9)) return null;
  const when = ago < 0.001 ? "just now" : ago < 1 ? `${Math.round(ago * 1000)} Myr ago` : `${sayNumber(ago, 2, { decimals: 1 })} Gyr ago`;
  const pass = typeof last.shape.r_kpc === "number" ? `a backwards pass ${sayNumber(last.shape.r_kpc, 2, { decimals: 0 })} kpc out` : "a backwards merger";
  const line = `A leading arm, from ${pass} ${when}: ${live ? "it still winds against the spin" : "the rotation has wound it back into the trailing sense"}.`;
  return { made: made.length, line, live, strength };
}

/**
 * Where to look for home before the kernel's `home_galaxy` has answered: the middle cell. Since GZ12 home is one of the
 * web's own haloes, within two cells of it; pass `HomeGalaxy.cell` to `cellName` once it is read.
 */
export const HOME_CELL: readonly [number, number, number] = [0, 0, 0];

const NAME_START = ["Ar", "Bel", "Cor", "Dra", "El", "Fen", "Gal", "Hal", "Ir", "Kel", "Lor", "Mor", "Ner", "Or", "Pel", "Quor", "Ras", "Sel", "Tor", "Ul", "Vel", "Wyr", "Xan", "Zer"] as const;
const NAME_MID = ["a", "e", "i", "o", "u", "ae", "ia", "on", "en", "ar"] as const;
const NAME_END = ["dis", "mar", "nor", "thas", "rin", "vex", "lune", "dor", "ris", "nae", "thil", "ra"] as const;

/**
 * A stand-in name for a galaxy nobody has named yet (Alex, 26 Nov: "until something is named we can use a random
 * one"). Keyed on the halo's address, so the same galaxy always gets the same name in the same universe. A given
 * name (galaxy-names.ts) replaces it.
 */
export function placeholderGalaxyName(address: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < address.length; i++) h = Math.imul(h ^ address.charCodeAt(i), 0x01000193) >>> 0;
  const a = NAME_START[h % NAME_START.length]!;
  const b = NAME_MID[Math.floor(h / NAME_START.length) % NAME_MID.length]!;
  const c = NAME_END[Math.floor(h / (NAME_START.length * NAME_MID.length)) % NAME_END.length]!;
  return a + b + c;
}

/**
 * A cell is named after the most important galaxy in it: ours where we live (`homeCell`, the kernel's home galaxy's
 * cell; "Milky Way neighbourhood", or by the name the GM gave `home`), otherwise its
 * biggest halo's galaxy, by its given name (`names`, galaxy-names.ts) or its stand-in name until it has one. A cell
 * with no halo drawn keeps its number.
 */
export function cellName(index: readonly [number, number, number], biggestAddress: string | null | undefined, homeCell: readonly [number, number, number] | null = HOME_CELL, names: Readonly<Record<string, string>> = {}, home: string | null = null): string {
  if (homeCell && index.every((v, i) => v === homeCell[i])) return `${(home && names[home]) || "Milky Way"} neighbourhood`;
  return biggestAddress ? `${names[biggestAddress] ?? placeholderGalaxyName(biggestAddress)} neighbourhood` : `Cell ${index.join(" · ")}`;
}

/** GZ13: a system's star slot (kernel `star_slot`): the drawn star of the home galaxy it stands for. */
export interface StarSlot {
  system: string;
  /** Null when the system has no slot yet. */
  star: string | null;
  /** "drawn" (grown from it), "map" (its V3 map position), "fit" (nearest fitting star) or "gm" (moved). */
  by?: "drawn" | "map" | "fit" | "gm";
  fits?: boolean;
  galaxy?: string;
  in_home?: boolean;
  cell?: [number, number, number];
  xyz_pc?: [number, number, number];
  r_kpc?: number;
  phi_deg?: number;
  /** What of the drawn star the system's authored star replaced. */
  authored_over?: string[];
  /** The drawn star as the place made it. */
  drawn?: { mass_msun: number; birth_gyr: number; feh: number; companions: { mass_msun: number; a_au: number }[] } | null;
  origin?: { feh_gas: number; feh: number; birth_r_kpc: number; unusual: string | null; impossible: string | null };
  /** "unusual for its birthplace: …", as advice; null when nothing is unusual. */
  advice?: string | null;
  why?: string[];
  model?: string[];
}

/** GZ13: what a system's slot has lived through (kernel `site_history`, G6 hits). */
export interface SiteHistory {
  system: string;
  star: string;
  from_myr: number;
  to_myr: number;
  now_myr: number;
  counts: Record<string, number>;
  harmful: number;
  showers: number;
  hits: { kind: string; id: string; occurred_myr: number; activated_myr: number; until_myr: number; distance_pc: number; harmful: boolean; remnant: boolean; shower: boolean; dose: number; passage?: [number, number, number]; why: string }[];
  model: string[];
}

/** GZ2: one rung of the chain of places (kernel `place_chain`). */
export interface PlaceRung {
  rung: "web" | "cluster" | "galaxy" | "stars" | "system" | "world";
  target: string;
  parent: string;
  frame: string;
  position: { value: [number, number, number]; unit: string };
  velocity: { value: [number, number, number] | null; unit: "km/s" };
  size: { value: number | null; unit: string; is: string };
  orientation: { pole: [number, number, number] | null; is: string };
  /** Wherever a number is authored, chosen, found by a search, drawn by a key, a shortcut, or not modelled. */
  marks: { on: string; mark: string; why: string }[];
}

/** GZ2: the whole chain from the cosmic web down to a system, a body or a site. */
export interface PlaceChain {
  address: string;
  system: string;
  at_s: number;
  t_galaxy_myr: number;
  rungs: PlaceRung[];
  marks: { on: string; mark: string; why: string }[];
  model: string[];
}
