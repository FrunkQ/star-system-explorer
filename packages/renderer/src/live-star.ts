// A living star (V10c): the star as the kernel says it is at a moment, turning on its own spin, its spots where the
// cycle puts them and its flares rising and fading on their own clock. The Body screen's star disc and the system
// view's True star both read the star this way, so a star looks the same from the system as close up.
//
// Nothing here is invented: spin, spot coverage, cycle phase, X-ray power and the flare list (times, rise, decay,
// peak power, energy, drawn from the light track's flare-frequency law) all come from `read_activity` (O10). This
// file only places them on the disc at a time and draws them with star.ts.
import { BLACK_HOLE, constant, lightLeftOf, PRESENT_S, readPlaceWeather, weatherDay, type Json, type LightLeft, type PlaceWeatherReads, type StarStorm, type StarThen, type SystemScene } from "../../ui-contract/src/index.ts";
import type { Prominence } from "./star-prominences.ts";
import { spotsFromRegions, type Regions } from "./star-regions.ts";
import { pulseFrom, type Pulse } from "./star-pulse.ts";
import { coronaScaleHeight, drawStar, granulesFor, granulesShow, spotsFor, type Convection, type Spot, type StarDraw } from "./star.ts";


export interface Flare {
  at_s: number;
  rise_s: number;
  decay_s: number;
  peak_w: number;
  energy_j: number;
  /** The flare's light at its peak (sse-light LightDescription): a `thermal` part gives its white-light patch. */
  light?: { parts?: Json[] };
  /** A mass ejection with the flare: speed, mass, direction (unit vector, z the spin axis) and cone half-width. */
  ejection?: { speed_m_s: number; mass_kg: number; direction: [number, number, number]; half_width_rad: number };
  /** Where it goes off (SG7): its active region, in the star's own frame at its peak. */
  site?: { region: string; lat_deg: number; lon_deg: number };
}

export interface LiveStar {
  address: string;
  teff: number;
  /** What its own air lets out of its glow (ui-contract `LightLeft`), where that is not all of it. */
  left?: LightLeft;
  mass: number;
  radius: number;
  lum: number;
  /**
   * The moment its clock starts from: the star's present, the system's age. In a look ahead, LOOK_AHEAD_MOMENT_S for
   * every age.
   */
  age_s: number;
  activity: Record<string, Json>;
  moment: Record<string, Json>;
  /** Flares above 10²⁴ J from two days before the present to a year after. */
  flares: Flare[];
  /** Prominences standing from the present to PROMINENCE_WINDOW_S after (SG6), and the field and corona that hold them. */
  prominences?: Prominence[];
  corona?: Record<string, Json>;
  /** The active regions alive over the same span (SG7): the spots, and where flares and prominences sit. */
  regions?: Regions;
  /** It pulsates (XO19, read_light_curve): its modes, periods from its own density, swing and shape. */
  pulse?: Pulse;
  /** Its activity is still being read: drawn as the bare star (its temperature's limb darkening, no spots, flares or prominences) meanwhile. */
  reading?: true;
}

/**
 * The star as it is drawn while its activity is read (`readLiveStar` can take seconds on a busy kernel): the same
 * disc from the facts the scene already has, limb-darkened by its own temperature, with nothing on it yet. Null
 * without all three numbers.
 */
export function readingStar(address: string, given: GivenStar, age_s?: number): LiveStar | null {
  const teff = Number(given.teff_k);
  const mass = Number(given.mass_sun) * constant("M_sun");
  const radius = Number(given.radius_sun) * constant("R_sun");
  if (given.phase === BLACK_HOLE || !(teff > 0 && mass > 0 && radius > 0)) return null;
  const lum = 4 * Math.PI * radius * radius * constant("sigma_SB") * teff ** 4;
  return { address, teff, ...leftOf(given.light_left), mass, radius, lum, age_s: age_s !== undefined && Number(age_s) >= 0 ? Number(age_s) : 4.6e9 * constant("yr_julian"), activity: {}, moment: {}, flares: [], prominences: [], reading: true };
}

/**
 * The moment every age of a look ahead is read and drawn at, on the star's own clock. An age in a look ahead stands
 * for millions of years, over which every cell, spot and loop has come and gone countless times: which of those moments
 * the picture shows is a choice, and nothing in the age says it. Taking the same one for every age means the kernel
 * answers from the same draws, so from one age to the next the surface shows what the age changed (how many cells,
 * how large, how many loops, how high) and nothing else. Zero, so a turn or a cycle of another length starts from the
 * same place.
 */
export const LOOK_AHEAD_MOMENT_S = 0;

/** How unlike the star just drawn a star may be and still wear its surface while its own is read: over its radius, and its temperature. */
const CARRY_LIKE = { radius: 2, teff: 1.25 };

/**
 * The star at a new age while its activity is read, wearing the surface of the one just drawn: its own size, colour
 * and light at once, the cells, spots and loops of an age beside it until its own come. Bare (`readingStar`) when the
 * two are too unlike for that (a giant, then a white dwarf).
 */
export function carriedStar(before: LiveStar | null, address: string, given: GivenStar): LiveStar | null {
  const bare = readingStar(address, given, given.at_age_s === undefined ? undefined : LOOK_AHEAD_MOMENT_S);
  if (!bare || !before || before.address !== address || given.at_age_s === undefined || before.age_s !== bare.age_s) return bare;
  const ratio = (a: number, b: number) => Math.max(a / b, b / a);
  if (ratio(before.radius, bare.radius) > CARRY_LIKE.radius || ratio(before.teff, bare.teff) > CARRY_LIKE.teff) return bare;
  const { left: _then, ...worn } = before;
  return { ...worn, teff: bare.teff, ...leftOf(bare.left), mass: bare.mass, radius: bare.radius, lum: bare.lum, reading: true };
}

/** How much of the star's time the drawn star keeps prominences for: about six minutes on the True view's star clock. */
export const PROMINENCE_WINDOW_S = 90 * constant("day");

/** What a session needs to read a star (session.ts `resolvedSystem` and `readActivity`). */
export interface StarReader {
  resolvedSystem(system: string): Promise<{ ok: true; result: { facts: Record<string, Record<string, Json>> } } | { ok: false; message: string }>;
  readActivity(ask: { stars: Json[]; at_s?: number; window?: { from_s: number; to_s: number; min_energy_j?: number }; prominences?: { from_s: number; to_s: number } }, o?: { background?: boolean }): Promise<{ ok: true; stars: Json[] } | { ok: false; message: string }>;
  /** Whether the star pulsates (XO19); a reader without it draws every star steady. */
  readLightCurve?(ask: { stars: Json[]; at_s?: number }): Promise<{ ok: true; stars: Json[] } | { ok: false; message: string }>;
}

/** A star's own numbers from its scene facts (teff_k, mass_sun, radius_sun), for a system the kernel did not resolve. */
export interface GivenStar {
  teff_k?: number;
  light_left?: LightLeft | undefined;
  mass_sun?: number;
  radius_sun?: number;
  /** The star's age these numbers are for, seconds, when that is not its present (a look ahead): they are then the star itself, and the kernel's present facts never stand in for them. */
  at_age_s?: number;
  /** What it is at that age, in the ageing model's words. */
  phase?: string;
}

const leftOf = (left: LightLeft | undefined) => (left ? { left } : {});

const givenThen = (then: StarThen): GivenStar => ({ teff_k: then.teff_k, light_left: then.light_left, mass_sun: then.mass_sun, radius_sun: then.radius_sun, at_age_s: then.age_myr * 1e6 * constant("yr_julian"), phase: then.phase });

/** The star at `address` as the scene shows it: in a look ahead the ageing model's star at that date, else its facts. */
export function starGiven(scene: Pick<SystemScene, "subjects" | "star_then">, address: string): GivenStar {
  const then = scene.star_then;
  if (then?.address === address) return givenThen(then);
  const subject = scene.subjects.find((s) => s.address === address);
  const facts = subject?.facts ?? [];
  const num = (k: string) => Number(facts.find((x) => x.field === k)?.value);
  return { teff_k: num("teff_k"), light_left: subject?.light_left, mass_sun: num("mass_sun"), radius_sun: num("radius_sun") };
}

/** What a read star is kept by: the star and the numbers it was read for, so another age or an edit is another read. */
export const starKey = (system: string, address: string, given: GivenStar): string => [system, address, given.teff_k, given.light_left ?? "", given.mass_sun, given.radius_sun, given.at_age_s ?? "present"].join("|");

/** What a body that gives off no light is drawn as in True (a black hole): dark. */
export const NO_LIGHT = "#000000";

/** How long the date must rest in a look ahead before its star is read, ms: a drag along the slider passes many ages. */
export const STAR_SETTLE_MS = 200;

/**
 * Read a star's facts and activity from the kernel: a LiveStar, or why there is none. A star the resolved system
 * does not describe (an authored system) is taken from its scene facts when they give all three numbers. A star given
 * at another age (`at_age_s`, a look ahead) is read as it is then.
 */
/** A world the kernel checks each mass ejection against (read_activity's targets: a circular orbit in the star's equator). */
export interface ActivityTarget {
  address: string;
  distance_m: number;
  period_s?: number;
  /** Angle round the star at age zero, radians. */
  phase_rad: number;
}

/**
 * The worlds circling `star`, as read_activity's targets, from the resolved system's own orbit facts (the same facts
 * the system views place planets by): distance the semi-major axis, period the kernel's (or Kepler's from the host's
 * mass), and the angle at age zero wound back from the mean anomaly at the orbit's epoch.
 */
export function targetsFromFacts(facts: Record<string, Record<string, Json> | undefined>, star: string): ActivityTarget[] {
  const out: ActivityTarget[] = [];
  const hostMass = Number(facts[star]?.["body.mass"]);
  for (const [address, f] of Object.entries(facts)) {
    if (!f || address === star || f["orbit.host"] !== star) continue;
    const a = Number(f["orbit.semi_major_axis"]);
    if (!(a > 0)) continue;
    const given = Number(f["orbit.period"] ?? f["orbit.period"]);
    const period = given > 0 ? given : hostMass > 0 ? 2 * Math.PI * Math.sqrt(a ** 3 / (constant("G") * hostMass)) : NaN;
    const m = Number(f["orbit.mean_anomaly_at_epoch"] ?? 0) || 0;
    const epoch = Number(f["orbit.epoch"] ?? 0) || 0;
    const turn = 2 * Math.PI;
    const phase = period > 0 ? m - (turn * (epoch % period)) / period : m;
    out.push({ address, distance_m: a, ...(period > 0 ? { period_s: period } : {}), phase_rad: ((phase % turn) + turn) % turn });
  }
  return out;
}

type Facts = Record<string, Record<string, Json>>;

/** One star as the kernel is asked about it: its own numbers, or why there are none to ask with. */
function askOf(facts: Facts, system: string, address: string, given: GivenStar, targets?: ActivityTarget[] | "system"): { star: Pick<LiveStar, "address" | "teff" | "left" | "mass" | "radius" | "lum" | "age_s">; ask: Json; z: number } | string {
  const ahead = given.at_age_s !== undefined;
  const f = facts[address] ?? {};
  if (ahead && given.phase === BLACK_HOLE) return "At this date it is a black hole, which gives off no light of its own, so its place is dark. The light it bends is not drawn here.";
  // A look ahead brings the star's own numbers, so the kernel's present facts never stand in for them.
  const pick = (k: number, g: number | undefined) => (k > 0 && !ahead ? k : Number(g) > 0 ? Number(g) : NaN);
  const teff = pick(Number(f["star.effective_temperature"]), given.teff_k);
  const mass = pick(Number(f["body.mass"]), given.mass_sun === undefined ? undefined : given.mass_sun * constant("M_sun"));
  const radius = pick(Number(f["body.radius"]), given.radius_sun === undefined ? undefined : given.radius_sun * constant("R_sun"));
  const age = given.at_age_s ?? Number(facts[system]?.["system.age"] ?? 0);
  if (!(teff > 0 && mass > 0 && radius > 0)) return "The kernel has no temperature, mass and radius for this star yet, so there is nothing true to draw.";
  const lum = 4 * Math.PI * radius * radius * constant("sigma_SB") * teff ** 4;
  const aged_s = age > 0 ? age : 4.6e9 * constant("yr_julian");
  // Orbits in the facts are today's, so in a look ahead there is nothing true to aim ejections at.
  const aim = ahead ? undefined : targets === "system" ? targetsFromFacts(facts, address) : targets;
  // Its nearest partner star, if it has one: the kernel holds its spin to their orbit by tides when they are close.
  const partner = partnerOf(facts, address);
  const ask = { address, mass_kg: mass, radius_m: radius, luminosity_w: lum, teff_k: teff, age_s: aged_s, ...(aim?.length ? { targets: aim as unknown as Json[] } : {}), ...(partner ? { partner } : {}) };
  return { star: { address, teff, ...leftOf(ahead ? given.light_left : (lightLeftOf(f) ?? given.light_left)), mass, radius, lum, age_s: ahead ? LOOK_AHEAD_MOMENT_S : aged_s }, ask: ask as unknown as Json, z: Number(f["star.metallicity_z"]) };
}

/** Ask the kernel about stars that share a moment (`at`): their activity and whether each pulsates, in the order asked. */
async function askStars(session: StarReader, stars: Exclude<ReturnType<typeof askOf>, string>[], at: number, background = false): Promise<LiveStar[] | string> {
  // Whether each pulsates (XO19): asked beside its activity, from the same facts and its metal content.
  const curve = ({ ask, z }: (typeof stars)[number]) => {
    const { targets: _t, partner: _p, ...own } = ask as unknown as Record<string, Json>;
    return { ...own, ...(z >= 0 && Number.isFinite(z) ? { metallicity_z: z } : {}) } as Json;
  };
  const lc = session.readLightCurve ? session.readLightCurve({ stars: stars.map(curve), at_s: at }) : null;
  const r = await session.readActivity({ stars: stars.map((s) => s.ask), at_s: at, window: { from_s: at - 2 * constant("day"), to_s: at + constant("yr_julian"), min_energy_j: 1e24 }, prominences: { from_s: at, to_s: at + PROMINENCE_WINDOW_S } }, ...(background ? [{ background }] : []));
  if (!r.ok) return r.message;
  const lr = lc ? await lc : null;
  return stars.map(({ star }, i) => {
    const pulse = lr?.ok ? pulseFrom(lr.stars[i]) : undefined;
    const one = r.stars[i] as unknown as { activity: Record<string, Json>; moment: Record<string, Json>; flares?: { flares?: Flare[] }; prominences?: { prominences?: Prominence[]; corona?: Record<string, Json> | null }; regions?: Regions };
    return { ...star, activity: one.activity, moment: one.moment, flares: one.flares?.flares ?? [], prominences: one.prominences?.prominences ?? [], ...(one.prominences?.corona ? { corona: one.prominences.corona } : {}), ...(one.regions ? { regions: one.regions } : {}), ...(pulse ? { pulse } : {}) };
  });
}

/** `targets`: worlds to check each ejection against (hits and misses); "system" fills them from the system's own orbits. */
export async function readLiveStar(session: StarReader, system: string, address: string, given: GivenStar = {}, targets?: ActivityTarget[] | "system"): Promise<LiveStar | string> {
  const rs = await session.resolvedSystem(system);
  // A look ahead brings the star's own numbers, so a system the universe does not hold can still be looked ahead on.
  if (!rs.ok && given.at_age_s === undefined) return rs.message;
  const s = askOf(rs.ok ? (rs.result.facts as Facts) : {}, system, address, given, targets);
  if (typeof s === "string") return s;
  const got = await askStars(session, [s], s.star.age_s);
  return typeof got === "string" ? got : got[0]!;
}

/**
 * The star's ejections on their way to a world `day` days past the present, up to a year ahead, soonest first (the
 * star weather of a world with no air, place-weather.ts): the flares its own picture shows, and the kernel's own say
 * on which of their ejections meet the world. A moon's are its planet's. Null where there is no star to read.
 */
export async function starStorms(session: StarReader, system: string, world: string, day: number): Promise<StarStorm[] | null> {
  const rs = await session.resolvedSystem(system);
  if (!rs.ok) return null;
  const facts = rs.result.facts as Facts;
  const hostOf = (a: string) => facts[a]?.["orbit.host"];
  // Up from the world to the one that circles the star itself.
  let round = world;
  let star = hostOf(round);
  for (let i = 0; i < 4 && typeof star === "string" && !(Number(facts[star]?.["star.effective_temperature"]) > 0); i++) [round, star] = [star, hostOf(star)];
  if (typeof star !== "string") return null;
  const s = askOf(facts, system, star, {}, targetsFromFacts(facts, star).filter((t) => t.address === round));
  if (typeof s === "string") return null;
  const day_s = constant("day");
  const now = s.star.age_s + day * day_s;
  // One thrown off up to a fortnight ago may still be on its way.
  const r = await session.readActivity({ stars: [s.ask], at_s: now, window: { from_s: now - 14 * day_s, to_s: now + constant("yr_julian"), min_energy_j: 1e24 } });
  if (!r.ok) return null;
  type Thrown = Flare & { ejection?: { hits?: { target: string; arrives_s: number; warning_s: number }[] } };
  const flares = (r.stars[0] as unknown as { flares?: { flares?: Thrown[] } }).flares?.flares ?? [];
  return flares
    .flatMap((f) => (f.ejection?.hits ?? []).map((h) => ({ in_days: (h.arrives_s - now) / day_s, speed_m_s: f.ejection!.speed_m_s, warning_s: h.warning_s, flare_j: f.energy_j })))
    // The day it strikes counts as here.
    .filter((x) => x.in_days > -1)
    .sort((a, b) => a.in_days - b.in_days);
}

/** An ejection that meets a world, as the aurora's field read takes it: the day it strikes, days past the present. */
export interface StormHit {
  world: string;
  arrives_day: number;
  speed_m_s: number;
  mass_kg: number;
  half_width_rad: number;
}
/** Days read at a time, and how long before them an ejection may have struck and still be blowing past. */
export const STORM_BLOCK_DAYS = 30;
const STORM_BACK_DAYS = 14;
const stormsKept = new Map<string, Promise<StormHit[]>>();

/**
 * Every ejection of a system's stars that meets one of its worlds in the 30 days round `day` (days past the present),
 * from the same flares the stars' own pictures show. Read once for each 30 days; none where no star can be read.
 */
export function stormsRound(session: Pick<StarReader, "resolvedSystem" | "readActivity">, system: string, day: number): Promise<StormHit[]> {
  const block = Math.floor(day / STORM_BLOCK_DAYS);
  const key = `${system}|${block}`;
  const had = stormsKept.get(key);
  if (had) return had;
  const read = (async () => {
    const rs = await session.resolvedSystem(system);
    if (!rs.ok) return [];
    const facts = rs.result.facts as Facts;
    const day_s = constant("day");
    const stars = Object.keys(facts).filter((a) => Number(facts[a]?.["star.effective_temperature"]) > 0);
    const asks = stars.map((a) => askOf(facts, system, a, {}, "system")).filter((x) => typeof x !== "string").filter((x) => (x.ask as { targets?: unknown }).targets);
    if (!asks.length) return [];
    const now = asks[0]!.star.age_s;
    const from = now + block * STORM_BLOCK_DAYS * day_s;
    // One that strikes early in these days left the star before them.
    const r = await session.readActivity({ stars: asks.map((x) => x.ask), at_s: from, window: { from_s: from - 2 * STORM_BACK_DAYS * day_s, to_s: from + STORM_BLOCK_DAYS * day_s, min_energy_j: 1e24 } });
    if (!r.ok) return [];
    type Thrown = Flare & { ejection?: { hits?: { target: string; arrives_s: number }[] } };
    return (r.stars as unknown as { flares?: { flares?: Thrown[] } }[])
      .flatMap((s) => s.flares?.flares ?? [])
      .flatMap((f) => (f.ejection?.hits ?? []).map((h) => ({ world: h.target, arrives_day: (h.arrives_s - now) / day_s, speed_m_s: f.ejection!.speed_m_s, mass_kg: f.ejection!.mass_kg, half_width_rad: f.ejection!.half_width_rad })))
      .sort((a, b) => a.arrives_day - b.arrives_day);
  })().catch(() => []);
  stormsKept.set(key, read);
  if (stormsKept.size > 64) stormsKept.delete(stormsKept.keys().next().value!);
  return read;
}

/** `readPlaceWeather`, and where the world has no air the star's storms on their way to it. */
export async function readPlaceAndStar(session: StarReader & PlaceWeatherReads, at: Parameters<typeof readPlaceWeather>[1]): ReturnType<typeof readPlaceWeather> {
  const r = await readPlaceWeather(session, at);
  if (!r.ok || !r.weather.airless) return r;
  // The weather counts days from the universe's start, the star's clock from its present.
  const storms = await starStorms(session, at.system, at.body, at.day - weatherDay(PRESENT_S)).catch(() => null);
  return storms ? { ok: true, weather: { ...r.weather, airless: { ...r.weather.airless, storms } } } : r;
}

/** Stars read this session, by `starKey`: every age of a look ahead (a few hundred) and the systems beside it. */
const kept = new Map<string, LiveStar | string>();
const STARS_KEPT = 512;
export function keepStar(key: string, r: LiveStar | string): void {
  kept.delete(key);
  kept.set(key, r);
  while (kept.size > STARS_KEPT) kept.delete(kept.keys().next().value!);
}
/** The star read for `key` (`starKey`), why there is none to draw, or undefined when it has not been read. */
export const keptStar = (key: string): LiveStar | string | undefined => kept.get(key);

/** Ages asked for in one read: enough to be quick, few enough that a person's own ask never waits long behind one. */
const AGES_A_READ = 8;

/**
 * Read a look ahead's star at every age it can show, before they are asked for (background reads, kept by `starKey`):
 * from the age in view on, then the ones before it. Dragging or running through the ages then draws each with its own
 * surface from its first picture. `onread` is called as each few come; `stop` ends it.
 */
export async function readStarAges(session: StarReader, system: string, ages: readonly StarThen[], from_myr: number, onread: () => void, stop: () => boolean): Promise<void> {
  const address = ages[0]?.address;
  if (!address) return;
  const rs = await session.resolvedSystem(system);
  const facts = rs.ok ? (rs.result.facts as Facts) : {};
  const start = Math.max(0, ages.findIndex((a) => a.age_myr >= from_myr));
  const due = [...ages.slice(start), ...ages.slice(0, start).reverse()].map((a) => givenThen(a)).filter((g) => !kept.has(starKey(system, address, g)));
  for (let i = 0; i < due.length && !stop(); i += AGES_A_READ) {
    const some = due.slice(i, i + AGES_A_READ).flatMap((g) => {
      const s = askOf(facts, system, address, g);
      if (typeof s === "string") keepStar(starKey(system, address, g), s);
      return typeof s === "string" ? [] : [{ g, s }];
    });
    const got = some.length ? await askStars(session, some.map((x) => x.s), LOOK_AHEAD_MOMENT_S, true) : [];
    // A read that failed is left for the age's own read to say why.
    if (typeof got !== "string") got.forEach((r, k) => keepStar(starKey(system, address, some[k]!.g), r));
    if (!stop()) onread();
  }
}

/**
 * A star's nearest partner star in the system's facts (GP5): the star it orbits (`orbit.host`) or a star orbiting it,
 * whichever is closest, with their separation and the partner's mass. Null for a star alone.
 */
export function partnerOf(facts: Record<string, Record<string, Json>>, address: string): { semi_major_axis_m: number; mass_kg: number } | null {
  // A star of any phase, a white dwarf, neutron star or black hole included (all written as `body.kind` star).
  const isStar = (row: Record<string, Json> | undefined) => !!row && (row["body.kind"] === "star" || Number(row["star.effective_temperature"]) > 0);
  const me = facts[address];
  let best: { semi_major_axis_m: number; mass_kg: number } | null = null;
  const take = (other: string, a: number) => {
    const row = facts[other];
    const m = Number(row?.["body.mass"]);
    if (isStar(row) && a > 0 && m > 0 && (!best || a < best.semi_major_axis_m)) best = { semi_major_axis_m: a, mass_kg: m };
  };
  const host = me?.["orbit.host"];
  if (typeof host === "string") take(host, Number(me?.["orbit.semi_major_axis"]));
  for (const [k, row] of Object.entries(facts)) if (k !== address && row["orbit.host"] === address) take(k, Number(row["orbit.semi_major_axis"]));
  return best;
}

/** Where the star is in its cycle: progress from minimum and the cycle's number, or null with no clean cycle. */
export function cycleOf(s: LiveStar): { phase: number; number: number } | null {
  const ph = s.moment.cycle_phase;
  const c = s.activity.cycle as { period_s?: number } | undefined;
  if (typeof ph !== "number" || !c?.period_s) return null;
  // The activity factor is 1 + A sin(2 pi phase), lowest at phase 0.75.
  const p = (((ph - 0.75) % 1) + 1) % 1;
  return { phase: p, number: Math.floor(s.age_s / c.period_s + 0.25) };
}

/**
 * The star's spots at its present: its active regions' spots when the kernel gave them (SG7); without them (a star
 * read without a span) a stand-in scatter at the kernel's coverage.
 */
export const spotsOf = (s: LiveStar): Spot[] => (s.regions ? spotsFromRegions(s.regions, s.age_s) : spotsFor(s.address, Number(s.moment.spot_coverage ?? 0), cycleOf(s)));

/**
 * A flare's power at time t over its peak: a straight rise over `rise_s` then an exponential fall with e-folding
 * time `decay_s` (the classic impulsive-gradual light curve, Benz 2017; the kernel gives the two times). Zero before
 * it starts and once it has fallen to a fiftieth.
 */
export function flareProfile(f: Flare, t: number): number {
  const start = f.at_s - f.rise_s;
  if (t < start) return 0;
  if (t <= f.at_s) return f.rise_s > 0 ? (t - start) / f.rise_s : 1;
  const k = Math.exp(-(t - f.at_s) / Math.max(1, f.decay_s));
  return k < 0.02 ? 0 : k;
}

/**
 * Flares going on at time t, each with its strength now (power over the star's X-ray power) and its place. With a
 * `span`, the brightest moment within the span before t: a picture drawn every `span` seconds of star time then shows
 * every flare that peaked between two pictures, however brief.
 */
export function flaresAt(s: LiveStar, spots: Spot[], t: number, span = 0): { lat_deg: number; lon_deg: number; strength: number; flare: Flare }[] {
  const xr = Math.max(1, Number(s.moment.xray_w));
  const out: { lat_deg: number; lon_deg: number; strength: number; flare: Flare }[] = [];
  s.flares.forEach((f, i) => {
    // The light curve has one peak, so its brightest within the span is the peak or one end.
    const k = span > 0 && f.at_s <= t && f.at_s >= t - span ? 1 : Math.max(flareProfile(f, t), span > 0 ? flareProfile(f, t - span) : 0);
    if (k <= 0) return;
    // A flare goes off in its active region (the kernel's site, SG7); one without a site under where its ejection
    // leaves, or over a spot taken in turn.
    const at = f.site ?? flarePlace(s, f);
    const sp = spots[i % Math.max(1, spots.length)];
    out.push({ lat_deg: at?.lat_deg ?? sp?.lat_deg ?? 15, lon_deg: at?.lon_deg ?? sp?.lon_deg ?? 0, strength: (k * f.peak_w) / xr, flare: f });
  });
  return out;
}

/**
 * Where a flare with an ejection goes off, in the star's own turning frame: under the ejection's direction at the
 * flare's peak. The ejection's direction is fixed in space (the kernel aims it for hits and misses), and the star turns
 * the way its planets go round (sse-activity `space_lon_deg`: the direction in space is the place plus the turn), so
 * the place on the star is that direction less the star's turn at the peak. Null without an ejection.
 */
export function flarePlace(s: LiveStar, f: Flare): { lat_deg: number; lon_deg: number } | null {
  const e = f.ejection;
  if (!e) return null;
  const [dx, dy, dz] = e.direction;
  const lon = (Math.atan2(dy, dx) * 180) / Math.PI - turnAt(s, f.at_s);
  return { lat_deg: (Math.asin(Math.max(-1, Math.min(1, dz))) * 180) / Math.PI, lon_deg: ((lon % 360) + 360) % 360 };
}

/**
 * The star's turn at time t, degrees (its own spin from the kernel): its frame turns once a spin from age zero, the
 * frame the kernel places regions, flares and prominences in.
 */
export function turnAt(s: LiveStar, t: number): number {
  const p = Number(s.activity.rotation_period_s ?? 0);
  if (!(p > 0)) return 0;
  const f = (t / p) % 1;
  return (((f < 0 ? f + 1 : f) * 360) % 360 + 360) % 360;
}

/**
 * The star drawn at time t into a square of RGBA pixels: turned by its spin, spots carried round with it, flares at
 * their strength now, granules when the disc resolves them. `disc` is the share of the square the disc fills.
 */
export function drawLiveStar(out: { width: number; data: Uint8ClampedArray }, s: LiveStar, t: number, light: StarDraw["light"] = "visible", disc = 0.92, lat_deg = 7, span = 0): void {
  const spots = spotsOf(s);
  const conv = (s.activity.convection ?? null) as unknown as Convection | null;
  const discPx = out.width * disc;
  const granules = conv && light === "visible" && granulesShow(conv.granules_across, discPx) ? granulesFor(s.address, conv.granules_across, Math.floor(t / Math.max(1, conv.granule_lifetime_s))) : null;
  drawStar(out, { teff_k: s.teff, left: s.left, spots, lon_deg: -turnAt(s, t), lat_deg, light, corona_h: coronaScaleHeight(s.mass, s.radius), flares: flaresAt(s, spots, t, span).map(({ lat_deg, lon_deg, strength }) => ({ lat_deg, lon_deg, strength })), granules }, disc);
}


/**
 * Differential rotation (VP-S4): a star's surface turns faster at its equator than near its poles. The Sun's rate is
 * ω(φ) = A + B sin²φ + C sin⁴φ with A = 14.713, B = −2.396, C = −1.787 degrees a day (Snodgrass and Ulrich 1990, from
 * Doppler shifts). Other stars take the same shape, scaled to their own spin (a stand-in: Barnes et al. 2005 find the
 * shear depends weakly on temperature): the share of the equator's rate at latitude φ.
 */
export const DIFFERENTIAL_ROTATION = { a: 14.713, b: -2.396, c: -1.787 };
export function rateShare(lat_deg: number): number {
  const s2 = Math.sin((lat_deg * Math.PI) / 180) ** 2;
  const { a, b, c } = DIFFERENTIAL_ROTATION;
  return (a + b * s2 + c * s2 * s2) / a;
}

/**
 * The star's spots at time t, each carried round at its own latitude's rate: placed at the star's present (the
 * kernel's moment), they drift against the equator's turn (which `turnAt` follows) by the difference in rate, so a
 * high-latitude spot falls behind over the days. Without a known spin they stay put.
 */
export function spotsAt(s: LiveStar, t: number): Spot[] {
  if (s.regions) return spotsFromRegions(s.regions, t);
  const p = Number(s.activity.rotation_period_s ?? 0);
  const spots = spotsOf(s);
  if (!(p > 0)) return spots;
  const turns = (t - s.age_s) / p;
  return spots.map((sp) => ({ ...sp, lon_deg: ((((sp.lon_deg + (rateShare(sp.lat_deg) - 1) * 360 * turns) % 360) + 360) % 360) }));
}
