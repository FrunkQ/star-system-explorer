import type { FloatAsk, FloatRest, FloatSettling, Hull } from "./floating.ts";
import { siteLaunchOf, type LandingTime, type Place } from "./place.ts";
import type { Json } from "./json.ts";
import { constant } from "./sheet.ts";

// Getting down to a world and walking about (SL1; surfaces design 4.1, Alex 23 Nov 2026). The kernel's three
// pieces, as plain data: the world's landmarks (its named landscape, `survey_surface`'s register), a descent
// planned to any site (`plan_descent`: the site judged on the one height map, then NAV flies a lander down), and
// the ground at the fact floor round the site (`resolved_system` tiles). Any point is a valid site: a rough or wet
// one is offered with its dangers, never refused (danger is drama).

/** A named feature of a world's landscape (sse-surface `NamedFeature`), the usual way to choose where to land. */
export interface Landmark {
  id: string;
  address: string;
  /** ocean, continent, island, range, peak, deep, crater, basin, plain, volcano, ... */
  kind: string;
  lat_deg: number;
  lon_deg: number;
  extent_km: number;
  height_m?: number | null;
  cause: string;
  original_name: string;
  name?: string;
  remarkable: string[];
  authored?: boolean;
}

/** The site as the kernel judged it (sse-surface `SiteReport`). */
export interface LandingSite {
  lat_deg: number;
  lon_deg: number;
  level: number;
  spacing_m: number;
  height_m: number;
  slope_deg: number;
  local_slope_deg: number;
  roughness_m: number;
  relief_m: number;
  under_liquid?: string | null;
  /** How high that liquid stands from the datum, m: 0 for a sea, a lake's own level. */
  liquid_level_m?: number;
  ok: boolean;
  why: string[];
}

export interface DescentHazard {
  kind: string;
  /** ok, caution or danger. */
  level: string;
  source: string;
  why: string;
}

/** One telemetry sample of the kernel's descent (sse-nav `Telemetry`); altitude above the site's ground. */
export interface DescentSample {
  t_s: number;
  altitude_m: number;
  speed_m_s: number;
  vertical_m_s: number;
  downrange_km: number;
  decel_g: number;
  heat_w_cm2: number;
  phase: string;
  thrust: number;
  /** How far a winged craft's nose is above the wind it meets (LA3). */
  nose_up_deg?: number;
}

/** Rough air between two heights above the site, 0 still to 1 the worst: the weather column's bands. */
export interface RoughAir {
  from_m: number;
  to_m: number;
  turbulence: number;
}

/** How the craft rides at one telemetry line: how far it usually rocks either way, how long a swing takes, how hard it is jolted (root mean squares). */
export interface RideSample {
  gust_m_s: number;
  rock_deg: number;
  swing_s: number;
  jolt_g: number;
  /** Share of the craft's own limits it bears, 1 at its rating, and what a usual jolt adds to it either way: its hull creaks with these. */
  load: number;
  load_jolt: number;
}

/** The weather column's bands (`want: "column"`, km above the ground) as the rough air a descent is asked with; still bands left out. */
export function roughAir(levels: readonly { from_km: number; to_km: number; turbulence: number }[]): RoughAir[] {
  return levels.filter((l) => l.turbulence > 0).map((l) => ({ from_m: Math.min(l.from_km, l.to_km) * 1000, to_m: Math.max(l.from_km, l.to_km) * 1000, turbulence: l.turbulence }));
}

export interface DescentEvent {
  t_s: number;
  kind: string;
  text: string;
}

export interface DescentPlan {
  body: string;
  label: string;
  lander: { name: string; mass_kg: number; engine?: { propellant_kg: number; [k: string]: unknown } | null; [k: string]: unknown };
  entry: { altitude_m: number; speed_m_s: number; flight_path_deg: number };
  site: LandingSite;
  air_at_site: { density_kg_m3: number; sound_m_s: number; gas: string | null };
  gravity_m_s2: number;
  hazards: DescentHazard[];
  /** Only for a craft judged from its own parts: whether it can land here, in plain words, and the most propellant it can bring down. */
  can_land?: { can: "yes" | "no" | "unknown"; words: string; fails?: { asks: string; why: string }[]; propellant_kg: number; /** The one part of its build that comes down, where the rest is left behind. */ only?: string };
  /** Only for a craft with a gas bag (LA5): whether the bag holds it up over this spot, and where. */
  held_up?: { words: string; held: { is: "floats" | "too_heavy" | "too_hot"; [k: string]: unknown } };
  /** The deck it was asked to come down on, as asked. */
  deck?: LandingDeck;
  /** landed, landed-on-a-bad-site, hard-landing, crash, burned-up, out-of-fuel, still-descending; on open liquid splashed-down, sinks or broken-by-the-splash. */
  verdict: string;
  /** It came down on open liquid, on its own hull: how hard that hit, how it lies, and how it came to lie so. */
  splash?: { liquid: { name: string; density_kg_m3: number; depth_m?: number }; hull: Hull; hit: { peak_g: number; speed_m_s: number }; afloat: { result: string; rests: FloatRest[]; why: string[] }; rest: FloatRest | null; settling: FloatSettling[] };
  descent: {
    /** `roll`: it came down on wings and wheels (LA3), and `touchdown_m_s` is how fast it sank. */
    outcome: { result: string; touchdown_m_s: number; duration_s: number; peak_g: number; peak_heat_w_cm2: number; propellant_used_kg: number; downrange_km: number; method: string; needs_engines: boolean; why: string[]; chute_terminal_m_s?: number; roll?: { speed_m_s: number; distance_m: number; seconds: number; approach_m_s: number; approach_deg: number; slowest_m_s: number; wheels_speed_m_s: number } };
    events: DescentEvent[];
    telemetry: DescentSample[];
  };
  /** Only when asked with `rough`: one line for each of the telemetry's. */
  ride?: RideSample[];
  at_s?: number;
  /** Only when asked with `blast`: what the landing does to open ground; null on a deck, on a liquid, or when no engine set it down. */
  blast?: LandingScar | null;
}

/** A ship's nozzles and feet, for what its landing does to the ground (kernel `plan_descent` `blast`). */
export interface LandingBlast {
  /** Width of one engine's mouth, how many burn, how far they stand from the middle, and how high over the feet, m. */
  exit_width_m: number;
  engines: number;
  engine_ring_m: number;
  nozzle_height_m: number;
  /** Its feet, how wide each is, and how far its legs give, m; absent where it has none. */
  feet?: { count: number; width_m: number; give_m: number };
}

/** What a landing does to the ground: dishes deepest at the middle, m. */
export interface LandingScar {
  swept: { depth_m: number; radius_m: number } | null;
  pit: { depth_m: number; radius_m: number } | null;
  /** Down to the bare rock. */
  to_rock: boolean;
  stones: { stone_m: number; out_m: number } | null;
  /** How far out dust is still lifted. */
  dust_m: number;
  foot_m: number | null;
  /** The dust it raises on the way down, in time order: feet over the ground, ground carried off a second, how far out it is lifted, and the gas's speed there. */
  blowing: { height_m: number; kg_s: number; out_m: number; gas_m_s: number }[];
  /** Size of its grains, m. */
  grain_m: number;
  soil_kg: number;
  /** Hardest the jet pressed, and what the ground bears of it, Pa. */
  jet_pa: number;
  bears_pa: number;
}

/** The app's own designs (base-parts) a landing starts with when nobody has picked a craft: an open one where there is no air, and one that flies on its belly where there is. */
export const DEFAULT_LANDERS = { airless: "turnstone", air: "kittiwake" } as const;

/** The design a world's air suggests: air under a ten-thousandth of a bar neither slows a craft nor heats it. Only a first suggestion: the GM can pick any. */
export function suggestLander(pressure_bar: number): string {
  return pressure_bar > 1e-4 ? DEFAULT_LANDERS.air : DEFAULT_LANDERS.airless;
}

/** A value written the same way whatever order its keys came in. */
const written = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));

/** Whether a craft is of a design that can be flown down: it names it, or is built as it is. */
export function flownAs(design: { id: string; made: object }, craft: { design?: string; build?: unknown }): boolean {
  return design.id === craft.design || (!!craft.build && "build" in design.made && written(design.made.build) === written(craft.build));
}

/**
 * The craft waiting overhead that can fly the drop, suggested before the app's own: the first in orbit here that
 * names a design with `lander` figures or is built as one, else the first such design in the set the place was found
 * for. Null where neither has one. Only a suggestion, as `suggestLander` is.
 */
export function landerOverhead<D extends { id: string; made: object }>(flown: readonly D[], above: readonly { design?: string; build?: unknown }[], set: readonly { design: string; height_km?: number }[]): D | null {
  for (const a of above) {
    const d = flown.find((x) => flownAs(x, a));
    if (d) return d;
  }
  for (const t of set) {
    const d = (t.height_km ?? 0) > 0 ? flown.find((x) => x.id === t.design) : undefined;
    if (d) return d;
  }
  return null;
}

/** How a verdict reads. */
export const DESCENT_VERDICT_WORDS: Record<string, string> = {
  landed: "Lands safely",
  "landed-on-a-bad-site": "Gets down, onto bad ground",
  "splashed-down": "Comes down on the liquid here and floats",
  sinks: "Comes down on the liquid here and sinks",
  "broken-by-the-splash": "Hits the liquid here too hard",
  "hard-landing": "Lands hard",
  crash: "Crashes",
  "burned-up": "Burns up on the way in",
  "out-of-fuel": "Runs out of fuel",
  "still-descending": "Cannot get down: this lander has no way to stop",
};

/** How a flown landing ends for the craft: it stands there, it is still up there, or nothing whole is left of it. */
export type LandingEnd = "stands" | "up" | "lost";
export function landingEnd(p: Pick<DescentPlan, "verdict" | "descent">): LandingEnd {
  if (p.descent.outcome.result === "still-descending") return "up";
  return ["crash", "burned-up", "broken-by-the-splash"].includes(p.verdict) ? "lost" : "stands";
}
/** What to say once there is no craft standing there; null where there is one. `height` and `speed` put a figure in the table's own units. */
export function landingEndWords(p: Pick<DescentPlan, "verdict" | "descent" | "lander">, height: (m: number) => string, speed: (m_s: number) => string): string | null {
  const end = landingEnd(p);
  if (end === "stands") return null;
  const { name } = p.lander;
  if (end === "up") {
    const last = p.descent.telemetry[p.descent.telemetry.length - 1];
    return last ? `${name} did not come down. It passed over here ${height(last.altitude_m)} up at ${speed(last.speed_m_s)} and is still up there.` : `${name} did not come down. It is still up there.`;
  }
  if (p.verdict === "burned-up") return `${name} burned up on the way in. Nothing whole reached the ground.`;
  return `${name} hit at ${speed(p.descent.outcome.touchdown_m_s)}. Nothing whole is left of it.`;
}

/** Landmarks worth offering first: the remarkable, then the named landscape and the climate's extremes by size, then craters by size. */
export function landmarkOrder(list: readonly Landmark[]): Landmark[] {
  // The climate's extremes (`climate@<role>`) are marked remarkable so the kernel's short lists keep them, but they
  // are places in the weather, not the landscape: they come after its remarkable features, among the named ones.
  const tier = (l: Landmark) => (l.id.startsWith("climate@") ? 1 : l.remarkable.length ? 0 : l.kind !== "crater" ? 1 : 2);
  return [...list].sort((a, b) => tier(a) - tier(b) || b.extent_km - a.extent_km || a.id.localeCompare(b.id));
}

// ── What the table watches (the landing run-through, 23 Nov) ─────────────────────────────────────────────────────
// The GM's Land screen keeps a LandingShow up to date (`ws.sendLanding`); "Send this view" carries it to the table
// (p2p `Shown.landing`). An ordinary player seat replays it on its own kernel: the same tiles, the same descent
// planned from the same site and lander, so nothing heavy crosses the wire. Only what the GM's own reads found
// about the world (its size, its air's optics, its star) travels with it, so a seat never reads the world's record.

/** The world as the Land screen draws it: plain numbers, the same on every seat. */
export interface LandingWorld {
  radius_m: number;
  pressure_bar: number;
  t_k: number;
  /** The air's optics (renderer `Air`) as the GM's kernel read them; null when the world has none. */
  air: { rayleigh_m: [number, number, number]; scale_height_m: number; density_m3: number; mean_molar_mass: number; zenith_depth: [number, number, number]; unknown_gases: string[]; unknown_share: number } | null;
  star_k: number;
  /** What the star's own air lets out of its glow, where that is not all of it. */
  star_left?: import("./light.ts").LightLeft;
  /** The star's angular radius from the world, in radians. */
  sun_radius: number;
  tilt_deg: number;
  /** Surface gravity, m/s² (the sea's waves run on it). */
  gravity_m_s2?: number;
  /** RW16a: a body below the round size, its lump (kernel `small_shape` as the GM's chart read it): Land's ground lies on it. */
  figure?: import("./small-shape.ts").SmallShape;
}

/** The sea at a landing site (kernel weather report `data.sea`, `sse.ocean.wind_waves`), with the tide now. */
export interface LandingSea {
  liquid?: string | null;
  /** Significant wave height, m, and peak period, s. */
  wave_m: number;
  period_s: number;
  /** Wind toward the east, m/s (negative: toward the west). */
  wind_m_s: number;
  fetch_km?: number;
  /** The tide's height now above mean sea level, m. */
  tide_m: number;
  /** The kernel's line about it. */
  line?: string;
  /**
   * The liquid's own numbers for drawing it (W-sea2 to W-sea4: colour, wave trains, froth), as the kernel sent them;
   * the renderer's `readSeaOptics` reads them. Absent until the kernel sends any.
   */
  optics?: Record<string, unknown>;
}

/** The keys of the weather report's `data.sea` that describe the liquid for drawing (handover/status/surface-timelapse.md). */
export const SEA_OPTICS_KEYS = ["bands_nm", "absorb_per_m", "backscatter_per_m", "refractive_index", "deep_rgb", "trains", "ripple_cutoff_m", "superfluid", "liquid_note", "whitecap_fraction", "foam_albedo", "streak_dir_deg"] as const;

/** Where the GM is looking on the ground: metres east and north of the site, facing, and whether flying the drone. */
export interface LandingPose {
  x_m: number;
  y_m: number;
  yaw: number;
  pitch: number;
  drone: boolean;
  /** How far under the ground the feet are, m, in a cave or a dug hollow; absent: on the ground. */
  below_m?: number;
  /** The lander's lamps switched on (LR6); absent: off. */
  lamps?: boolean;
  /** GV2: the vehicle being driven, where it is and how it leans (metres from the site, radians clockwise from north, rise per metre east and north), and whether it is seen from its seat. */
  drive?: { id: string; at: [number, number, number]; heading: number; slope: [number, number]; seat?: boolean };
}

/** A thing's own model as a seat rebuilds it: a ship's numbers and needs with its design's style, or its build. */
export interface BuiltFrom {
  ship?: Json;
  needs?: Json;
  style?: string;
  seed?: number;
  overrides?: Json;
  build?: Json;
  /** The parts it is made of that a pack of the campaign's brings (or lays over a base part): a seat reads no packs. */
  parts?: Json[];
}

/** Something built that stands on the ground near the site (GC1): a base, a pad, a parked ship or a wreck. */
export interface LandingBuilt {
  id: string;
  name: string;
  lat_deg: number;
  lon_deg: number;
  /** What brought it down, when it lies there a wreck. */
  wrecked?: string;
  /** Which way it is turned, degrees clockwise from north, and how much of a wreck is in the ground (0 to 1). */
  faces_deg?: number;
  buried?: number;
  /** A vehicle: how far it has been driven, m. */
  driven_m?: number;
  /** Only the game master knows of it: never sent to a seat. */
  gm_only?: boolean;
  model: BuiltFrom;
}

/** The deck a craft comes down on in place of the bare ground (GC2, kernel `plan_descent` `deck`). */
export interface LandingDeck {
  name: string;
  rated_kg: number;
  radius_m: number;
  /** A runway's length; `radius_m` is then half its width. */
  length_m?: number;
  height_m: number;
  /** It takes hold of what comes down (a tower's arms): the craft needs nothing of its own to stand on. */
  catches?: boolean;
  /** It floats: what holds it up, and the waves going by. `height_m` is then above that hull's own line. */
  afloat?: { hull: Hull; waves?: NonNullable<FloatAsk["waves"]> };
}

/** A rocket on its pad at the site, or leaving it (LP3): what a seat needs to draw and fly the same one. */
export interface LaunchShow {
  /** Which of the packs' rockets it is, as the launch panel lists it. */
  id?: string;
  name: string;
  /** Its build, and the parts of it the app's own parts pack does not have. */
  build: Json;
  parts?: Json[];
  /** Which pad it stands on (renderer launch-pad.ts). */
  look: string;
  /** The way it goes, degrees from north; missing: east, with the world's own spin. */
  heading_deg?: number;
  /** A stage of it that flies back to the pad's arms: worked out on the game master's screen. */
  home?: import("./launching.ts").StageHome;
  /** Leaving: how far through the film, how it is watched and how fast. Absent: it stands on the pad. */
  fly?: { u: number; camera: string; pace: number };
  /** It has gone. */
  gone?: boolean;
}

/** The other worlds over a landing site and an eclipse's light there, in the site's frame (x east, y north, z up). */
export interface GroundSky {
  worlds: {
    /** Toward its middle, and half the angle it spans, radians. */
    dir: [number, number, number];
    half: number;
    /** From it toward its star, and how strongly the star lights it over how strongly it lights the site. */
    to_star: [number, number, number];
    sunlit: number;
    /** The share of its light it sends back, per colour. */
    albedo: [number, number, number];
  }[];
  /** What is left of the star's light and the sky's (renderer ground-worlds.ts `EclipseLight`); null with nothing before the star. */
  eclipse: {
    light: [number, number, number];
    ground: [number, number, number];
    total: boolean;
    up: number[];
    mean: [number, number, number][];
    east: [number, number, number][];
    north: [number, number, number][];
    corona: [number, number][];
  } | null;
}

/** The tower a craft comes down to be caught by: its pad is sized for the rocket that craft flew up on. */
export interface CatchShow extends Pick<LaunchShow, "name" | "build" | "parts" | "look"> {
  /** How far up the craft the arms take it, over its lowest point, metres. */
  held_m: number;
}

/** One landing as the table watches it. */
export interface LandingShow {
  system: string;
  body: string;
  /** The world's name as the table knows it. */
  label: string;
  site: { lat_deg: number; lon_deg: number; label: string };
  /** A kernel template's id, or a lander object such as `{ ship }` (party.ts `partyLander`). */
  lander: string | Record<string, unknown>;
  /** The design it is flown as, by id, so the landing's link names it. */
  design?: string;
  /** choose (a site picked, not yet landing), flying (the descent playing) or down (on the ground). */
  phase: "choose" | "flying" | "down";
  /** How long the flown descent takes to play, and how far into it the GM is (0..1). */
  flight_s: number;
  fly_u?: number;
  /** TV13: the camera the game master has on the way down (the film's own cuts, or one held) and the Play speed, 0 still to 1 the film's own. */
  film?: { camera: string; pace: number; /** The game master called a red alert on the ship's own screen, or called it off; absent: its instruments decide. */ alert?: boolean; /** TV22: which take of the film it is (absent: the one cut by hand) and the kinds of picture left out of it. */ take?: number; without?: string[] };
  pose?: LandingPose;
  launch?: LaunchShow;
  /** Arms wait for it here. */
  arms?: CatchShow;
  /**
   * Where the lander set down, metres east and north of the site (LR7: off the aim when the aimed spot was too steep
   * or rough for it), so every seat stands it on the same spot; each seat settles it on its own drawn ground there.
   */
  rest?: [number, number];
  /** It has been told to do what it does next once down: its ramp is let down, its knees bent (renderer belly-lander.ts `next`). */
  next?: true;
  /** The sun's hour angle in degrees (the Land screen's time of day). */
  hour_deg: number;
  /** The star's declination in the world's sky, in degrees (from its tilt and season). */
  decl_deg?: number;
  /** The sea at the site, when it has one. */
  sea?: LandingSea | null;
  /**
   * GU1: the dust and haze in the air over the site today (renderer ground-air.ts `hazeAt`, from the GM's weather
   * read): depth, albedo per colour, grey asymmetry and the grains' two-lobe phase. Absent: clear air.
   */
  /** The rough air over the site today: every seat's craft rocks as far. Absent: its own wake alone shakes it. */
  rough?: RoughAir[];
  haze?: { tau: number; albedo: [number, number, number]; g: number; phase?: { fd: [number, number, number]; gd: [number, number, number]; gb: number } } | null;
  /**
   * WX0: the weather at the site today, as the party there feels it: what it is like and whether it is safe outside;
   * the forecast and the year only when the game master shows them (place-weather.ts `placeWeatherForPlayers`).
   */
  weather?: import("./place-weather.ts").PlaceWeather | null;
  /** How the air there carries sound (`weather { want: "sound" }`), so every screen hears the same. */
  sound_air?: import("./sound-air.ts").SoundAir;
  /** How the GM's screen draws the ground (true, 3d or wireframe); a seat draws the same. */
  look?: "true" | "3d" | "wireframe";
  /** The plants the GM's world is set to (VG7), as one text: a seat reads what grows again when it changes. */
  plants?: string;
  world: LandingWorld;
  /** The other worlds in the sky wide enough that nobody there could miss them, unnamed, and an eclipse's light: each seat draws the same. */
  sky?: GroundSky | null;
  /** GD1: the date the GM looks ahead to, as this world sees its star and has its sea then (world-then.ts). Absent: today. */
  then?: import("./world-then.ts").WorldAtDate | null;
  /** GD2: what the GM's screen read of the ground's air at that date (renderer ground-then.ts `ThenAir`): its warmth, pressure and optics, and whether its plants burn. */
  then_air?: { t_k: number; pressure_bar: number; air: LandingWorld["air"]; burning: boolean } | null;
  /** What stands on the ground round the site, for each seat to draw. */
  built?: LandingBuilt[];
  /** What was dug out or filled in here, in the order made, as players are told of it. */
  works?: import("./groundworks.ts").Groundwork[];
  /** The date they were read at, s: what each role is told of them is read again for that date when it is sent. */
  works_at_s?: number;
  /** The dams among them with their lakes, by the work's id. */
  dams?: Record<string, import("./groundworks.ts").Dam>;
  /** The vehicle under her deck (GV6), and whether she has let it down; once it is on the ground in its own right it is one of `built`. */
  cargo?: { id: string; name: string; model: LandingBuilt["model"]; let_down?: true };
  /** She has taken off again and left the landing place. */
  left?: true;
  /**
   * The party's ship's own model on the ground (LR6b), when it is the lander: its numbers, the kernel's `ship_sums`
   * needs of it (SS1, asked by the GM, since a seat does not read the data sheet) and the design kept with the
   * construct (`construct.design`: its base-ships style, remix seed and overrides, or its build), with the
   * parts that build uses from a pack. A seat draws the
   * same ship from these.
   */
  ship_model?: { ship: Json; needs: Json; style: string; seed?: number; overrides?: Json; build?: Json; states?: Json; look?: Json; parts?: Json };
  /** The face its craft wears and what it does on the way down (SF1), worked out once by the GM's screen: how it is worn, each expression's numbers, and from when each is on. */
  face?: LandingFace | null;
}

/** A lander's face for one descent (craft-mood.ts), whole in itself, so a seat that holds no pack draws the same. */
export interface LandingFace {
  wear: Record<string, Json>;
  poses: Record<string, Json>;
  spells: import("./craft-mood.ts").FaceSpell[];
}

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** A LandingShow from what came over the wire, or null when it is not one. */
export function landingShowOf(x: unknown): LandingShow | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const s = x as Partial<LandingShow>;
  if (typeof s.system !== "string" || typeof s.body !== "string" || !s.site || !isNum(s.site.lat_deg) || !isNum(s.site.lon_deg)) return null;
  if (s.phase !== "choose" && s.phase !== "flying" && s.phase !== "down") return null;
  if (typeof s.lander !== "string" && (!s.lander || typeof s.lander !== "object")) return null;
  const w = s.world;
  if (!w || !isNum(w.radius_m) || w.radius_m <= 0 || !isNum(w.star_k) || !isNum(w.sun_radius)) return null;
  return s as LandingShow;
}

/** The pose rounded for the wire: centimetres and milliradians are far finer than a screen shows. */
export function roundPose(p: LandingPose): LandingPose {
  const r = (v: number, k: number) => Math.round(v * k) / k;
  return { x_m: r(p.x_m, 100), y_m: r(p.y_m, 100), yaw: r(p.yaw, 1000), pitch: r(p.pitch, 1000), drone: p.drone, ...(p.lamps ? { lamps: true } : {}), ...(p.below_m ? { below_m: r(p.below_m, 10) } : {}), ...(p.drive ? { drive: { ...p.drive, at: p.drive.at.map((v) => r(v, 100)) as [number, number, number], heading: r(p.drive.heading, 1000), slope: p.drive.slope.map((v) => r(v, 1000)) as [number, number] } } : {}) };
}

/** What a player seat may read of one world while the table watches its landing (its own kernel, granted for that body only). */
export interface LandingGround {
  surfaceTiles: import("./session.ts").ViewSession["surfaceTiles"];
  surfaceTilesAt: import("./session.ts").ViewSession["surfaceTilesAt"];
  planDescent: import("./session.ts").ViewSession["planDescent"];
  planAscent?: import("./session.ts").ViewSession["planAscent"];
  floatCraft?: import("./session.ts").ViewSession["floatCraft"];
  planHop?: import("./session.ts").ViewSession["planHop"];
  fuelLoads?: import("./session.ts").ViewSession["fuelLoads"];
  surveyCaves?: import("./session.ts").ViewSession["surveyCaves"];
  recordCaves?: import("./session.ts").ViewSession["recordCaves"];
  groundCharacter?: import("./session.ts").ViewSession["groundCharacter"];
  livingCover?: import("./session.ts").ViewSession["livingCover"];
}

/** The tide's height at a time from the kernel's tide raisers (each a range and a period), all in phase at time 0 (the phase is not on record; fudge register). */
export function tideNow(by: readonly { range_m?: number; period_h?: number }[], t_s: number): number {
  let z = 0;
  for (const b of by) {
    const r = Number(b.range_m ?? 0);
    const p = Number(b.period_h ?? 0) * 3600;
    if (r > 0 && p > 0) z += (r / 2) * Math.cos((2 * Math.PI * (t_s % p)) / p);
  }
  return z;
}

/** The sea from a weather report's `data`, with the tide at `t_s`; null when the site has no sea. */
function opticsOf(sea: Record<string, unknown>): { optics?: Record<string, unknown> } {
  const o: Record<string, unknown> = {};
  for (const k of SEA_OPTICS_KEYS) if (sea[k] !== undefined && sea[k] !== null) o[k] = sea[k];
  return Object.keys(o).length ? { optics: o } : {};
}

export function landingSeaOf(data: unknown, t_s: number): LandingSea | null {
  const sea = (data as { sea?: Record<string, unknown> } | null)?.sea;
  if (!sea || typeof sea !== "object") return null;
  const wave_m = Number(sea.wave_m);
  const period_s = Number(sea.period_s);
  if (!Number.isFinite(wave_m) || !Number.isFinite(period_s)) return null;
  const by = ((sea.tides as { by?: { range_m?: number; period_h?: number }[] } | undefined)?.by ?? []).filter((x) => x && typeof x === "object");
  return {
    liquid: typeof sea.liquid === "string" ? sea.liquid : null,
    wave_m,
    period_s,
    wind_m_s: Number(sea.wind_m_s ?? 0) || 0,
    ...(Number.isFinite(Number(sea.fetch_km)) ? { fetch_km: Number(sea.fetch_km) } : {}),
    tide_m: Math.round(tideNow(by, t_s) * 100) / 100,
    ...(typeof sea.line === "string" ? { line: sea.line } : {}),
    ...opticsOf(sea),
  };
}

/** The quick hour a landing is at (Dawn 06:30, Midday 12:00, Dusk 17:30, Night 00:00 local), within half an hour; else null. */
export function landingTimeOf(hour_deg: number): LandingTime | null {
  const local = (((hour_deg / 15 + 12) % 24) + 24) % 24;
  const at: [LandingTime, number][] = [["dawn", 6.5], ["midday", 12], ["dusk", 17.5], ["night", 0]];
  return at.find(([, h]) => Math.min(Math.abs(local - h), 24 - Math.abs(local - h)) < 0.5)?.[0] ?? null;
}

/**
 * The site part of the Land screen's own link (LR5b): where the GM is landing, at which quick hour, in which lander
 * ("party" for the party's ship, else its design's id), so the address bar, a bookmark or a kept beat brings the
 * whole landing back. Null when the landing is not one.
 */
export function landingLinkSite(show: unknown): Place["site"] | null {
  const s = landingShowOf(show);
  if (!s) return null;
  const time = landingTimeOf(s.hour_deg);
  const lander = typeof s.lander === "object" && "ship" in s.lander ? "party" : typeof s.design === "string" ? s.design : null;
  const launch = siteLaunchOf({ rocket: s.launch?.id, pad: s.launch?.look, heading_deg: s.launch?.heading_deg });
  const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
  return { lat_deg: r4(s.site.lat_deg), lon_deg: r4(s.site.lon_deg), ...(time ? { time } : {}), ...(lander ? { lander } : {}), ...(launch ? { launch } : {}) };
}

/** A landing as the table and the Playbook name it: "Mars, landing at Dribeque Planitia, midday". */
export function landingTitle(show: unknown, world?: string | null): string {
  const s = landingShowOf(show);
  if (!s) return world ? `${world}, landing` : "Landing";
  const time = landingTimeOf(s.hour_deg);
  const deg = (x: number) => Math.round(Math.abs(x) * 10) / 10;
  const where = s.site.label || `${deg(s.site.lat_deg)}° ${s.site.lat_deg >= 0 ? "N" : "S"}, ${deg(s.site.lon_deg)}° ${s.site.lon_deg >= 0 ? "E" : "W"}`;
  return `${world || s.label}, landing at ${where}${time ? `, ${time}` : ""}`;
}

/** What the table is on, with its landing moved on to `show`: the title says where that is, not where the first one was. */
export function landingMoved<S extends { title?: string; site?: unknown; landing?: unknown }>(shown: S, show: unknown): S {
  const l = landingShowOf(show);
  return { ...shown, title: landingTitle(show), ...(shown.site && l ? { site: { lat_deg: l.site.lat_deg, lon_deg: l.site.lon_deg } } : {}), landing: show };
}

/** The players' "In orbit" screen (LR4): the world the GM's send names, turning below, on the seat's own kernel. */
export const ORBIT_SCREEN = "players.orbit.screen.json";

/** An orbit as the table and the Playbook name it: "Beowulf in orbit of Mars" when the party's ship is there, else "In orbit of Mars". */
export function orbitTitle(world: string, party?: { name: string; at: string } | null, address?: string | null): string {
  return party && address && party.at === address ? `${party.name} in orbit of ${world}` : `In orbit of ${world}`;
}

/**
 * The world a seat may read the map of for what it is shown (LR4): a landing's world, or the world an "In orbit"
 * send names, when that world is one the table already knows (in the seat's scene). Null: none.
 */
export function groundGrant(shown: { scope: string; screen?: string; selected?: string | null; landing?: unknown } | null | undefined, known: (address: string) => boolean): { system: string; body: string } | null {
  if (!shown) return null;
  const l = landingShowOf(shown.landing);
  if (l) return { system: l.system, body: l.body };
  if (shown.screen === ORBIT_SCREEN && shown.selected && known(shown.selected)) return { system: shown.scope, body: shown.selected };
  return null;
}

/**
 * A lander's height from its mass (LR6): a body of a ship's bulk density, its height that of a cube of that volume,
 * so a 15 t crew lander stands about 7 m and a 840 t far trader about 25 m. A picture choice for a ship with no model
 * of its own (fudge register, "The lander on the ground"): the size, never the physics, comes from it.
 */
export const LANDER_BULK_KG_M3 = 50;
export function landerHeightOf(mass_kg: number): number {
  return mass_kg > 0 ? Math.max(2, Math.cbrt(mass_kg / LANDER_BULK_KG_M3)) : 0;
}

/**
 * A lander's floodlamp, drawn as a glowing disc of radius a twenty-fifth of its height (renderer surface-lander.ts `LAMP_DISC`): the radiance of a lamp putting out
 * `LAMP_W` of light (radiant) from that disc into a hemisphere (L = Φ / (π A)), in the surface's units, where the
 * star's light at the top of the air is 1 (its irradiance there, L★ / 4π a²). Zero for an unknown star or orbit.
 */
export const LAMP_W = 500;
/** A lamp's disc radius, in the lander's heights. */
export const LAMP_DISC = 0.04;
/**
 * The lamps' light falling back on the hull and legs, as an irradiance over a lamp's radiance: a disc of radiance L
 * and radius r puts out P = π² r² L, spread over a hemisphere at about a quarter of the height, E = P / (2π d²)
 * (fudge register, "The lander on the ground": one spill for the whole ship, not each lamp's cone).
 */
export const LAMP_SPILL = (Math.PI * LAMP_DISC * LAMP_DISC) / (2 * 0.25 * 0.25);
/**
 * What an automatic touchdown lands on (LR7, renderer lander-rest.ts `touchdown`): no steeper than this share of the
 * craft's own static tip angle (the stock lander tips at 39°, so 16°; Apollo's LM was built for 12°, Phoenix and
 * InSight for 15° to 16°), the rest kept for touchdown motion; and a divert of up to this many of its own heights from
 * the aim to find such ground (fudge register, "The lander settles on the ground").
 */
export const TOUCHDOWN = { tilt_share: 0.4, reach_heights: 8 } as const;
/** The hull's albedo (a light thermal finish), for the eye adapting to the lit hull. */
export const LANDER_HULL_ALBEDO = 0.6;
export function lampRadiance(height_m: number, host_lsun: number, orbit_m: number): number {
  if (!(height_m > 0 && host_lsun > 0 && orbit_m > 0)) return 0;
  const r = LAMP_DISC * height_m;
  const L = LAMP_W / (Math.PI * Math.PI * r * r);
  const E = (host_lsun * constant("L_sun")) / (4 * Math.PI * orbit_m * orbit_m);
  return L / E;
}
